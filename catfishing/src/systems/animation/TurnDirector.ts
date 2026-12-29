import * as THREE from 'three';
import type { CameraRig } from '../../components/camera/CameraRig';
import { PERCHES } from '../../components/environment/layout';
import type { Fish, FishSchool } from '../../components/fish/FishSchool';
import type { Pace } from '../../types';
import { clamp, range } from '../../utils/random';
import type { RoundPlan } from '../selection/selection';
import type { CatPlayer, World } from './CatPlayer';
import { chooseStation, type Station } from './stations';
import { turnBetween, until, wait, type Seq } from './timeline';

export type Beat = 'approach' | 'observe' | 'stalk' | 'strike' | 'missed' | 'swim' | 'caught' | 'reveal';
export interface DirectorEvents {
  beat(beat: Beat, participantId: string): void;
  /** A fish got away. Nobody is selected. */
  miss(participantId: string): void;
  /** The cat has this fish in its jaws. Must throw if it is not the planned participant. */
  caught(attempt: number, fishParticipantId: string): void;
  /** Resolves the reveal: true once the player presses Continue. */
  released(): boolean;
}

const tmp = new THREE.Vector3(), m = new THREE.Matrix4(), X = new THREE.Vector3(), Y = new THREE.Vector3(), Z = new THREE.Vector3(), q = new THREE.Quaternion(), roll = new THREE.Quaternion();

/**
 * Acts out a round that has already been decided. It is told which fish are missed and which one is
 * caught; it chooses only where, how and how long. It never draws a participant itself.
 */
export class TurnDirector {
  private perch = 0;
  private last: Station | null = null;
  private held: Fish | null = null;
  private gaze = new THREE.Vector3();
  private watch: Fish | null = null;
  pace: Pace = 'cinematic';

  constructor(private readonly cat: CatPlayer, private readonly school: FishSchool, private readonly rig: CameraRig, private readonly world: World, private readonly stations: readonly Station[], private readonly events: DirectorEvents) {}

  /** The point the camera and the cat care about right now. */
  focus: THREE.Vector3 | null = null;

  home(perch = 1, yaw = 0.35) {
    this.perch = perch;
    this.cat.place(PERCHES[perch].x, PERCHES[perch].z, yaw);
    this.cat.play('idle', 0);
  }
  private get brisk() { return this.pace === 'brisk'; }
  private pause([a, b]: [number, number]) { return range(Math.random, a, b) * (this.brisk ? 0.4 : 1); }

  *round(plan: RoundPlan): Seq {
    this.cat.rate = this.cat.profile.behaviour.tempo * (this.brisk ? 1.25 : 1);
    for (let i = 0; i < plan.attempts.length; i++) {
      const a = plan.attempts[i], fish = this.school.get(a.participantId);
      if (!fish) throw new Error('The planned fish is not in the creek');
      yield* this.hunt(fish, a.outcome === 'catch', i);
    }
  }

  private *hunt(fish: Fish, success: boolean, attempt: number): Seq {
    const { cat, rig, events } = this, b = cat.profile.behaviour, id = fish.participantId;
    const swat = Math.random() < b.swat, st = chooseStation(this.stations, fish.pos, this.perch, this.last), P = PERCHES[st.perch];
    const dx = Math.sin(st.yaw), dz = Math.cos(st.yaw), spot = swat ? st.swat : st.leap;
    this.last = st;
    this.watch = fish;
    this.focus = this.gaze.copy(fish.pos);
    cat.look(this.gaze, 0.9);
    events.beat('approach', id);
    fish.lure(spot.x, spot.z);
    rig.to('follow');
    yield* this.travel(st.perch);
    // Step to the edge of the stone, facing the water.
    const ex = P.x + dx * (st.edge - 0.19), ez = P.z + dz * (st.edge - 0.19);
    yield* cat.turnTo(Math.atan2(ex - cat.pos.x, ez - cat.pos.z) || st.yaw);
    yield* cat.walkTo(ex, ez);
    yield* cat.turnTo(st.yaw);

    if (attempt === 0 && Math.random() < b.playful) {
      cat.play('play', 0.35);
      for (let i = 0, n = this.brisk ? 1 : 3; i < n; i++) { yield* wait(0.42); this.world.ripple(ex + dx * 0.24, ez + dz * 0.24, 0.6); this.world.sound('plop', 0.4); }
      yield* wait(this.brisk ? 0.2 : 0.8);
    }
    events.beat('observe', id);
    cat.play(b.restClip === 'sit' ? 'sit' : 'idle', 0.4);
    rig.to(Math.random() < 0.55 ? 'fish' : 'face');
    yield* wait(this.pause(b.observe));
    if (!this.brisk) { rig.to(rig.shot === 'fish' ? 'face' : 'fish'); yield* wait(this.pause([1.0, 1.5])); }

    events.beat('stalk', id);
    cat.play('crouch', 0.45);
    rig.to('low');
    yield* wait(this.pause(b.crouch) + 0.35);
    yield* until(() => fish.nearGoal, 3.5);

    events.beat('strike', id);
    rig.to(swat ? 'splash' : 'side');
    if (!this.brisk) yield* wait(0.22);
    const slip = !success && Math.random() < b.slip;
    if (swat) yield* this.swat(fish, success, dx, dz);
    else yield* this.pounce(fish, success, spot, dx, dz);

    if (success) { yield* this.land(fish, attempt, st); return; }
    events.miss(id);
    events.beat('missed', id);
    this.watch = null;
    yield* this.missed(st, slip, swat);
  }

  /** Hops along the line of stones. */
  private *travel(to: number): Seq {
    const { cat } = this;
    while (this.perch !== to) {
      const next = this.perch + Math.sign(to - this.perch), N = PERCHES[next], here = PERCHES[this.perch], yaw = Math.atan2(N.x - cat.pos.x, N.z - cat.pos.z);
      yield* cat.turnTo(yaw);
      const gap = Math.hypot(N.x - here.x, N.z - here.z), ex = here.x + ((N.x - here.x) / gap) * 0.17, ez = here.z + ((N.z - here.z) / gap) * 0.17;
      yield* cat.walkTo(ex, ez);
      yield* cat.leap(N.x - ((N.x - here.x) / gap) * 0.1, N.z - ((N.z - here.z) / gap) * 0.1);
      this.perch = next;
    }
  }

  private *pounce(fish: Fish, success: boolean, spot: { x: number; z: number }, dx: number, dz: number): Seq {
    const { cat } = this, short = 0.2;
    let gone = success;
    const flight = cat.leap(spot.x - dx * short, spot.z - dz * short, 'pounce', () => { if (!gone) { gone = true; fish.flee(cat.pos.x, cat.pos.z); } });
    // A fish that gets away does so just before the paws arrive.
    let t = 0;
    const early = cat.seconds('pounce') * 0.7;
    flight.next();
    for (;;) {
      const dt: number = yield;
      t += dt;
      if (!gone && t > early) { gone = true; fish.flee(cat.pos.x, cat.pos.z); }
      if (flight.next(dt).done) break;
    }
  }
  private *swat(fish: Fish, success: boolean, dx: number, dz: number): Seq {
    const { cat, world } = this, T = cat.seconds('swat');
    cat.play('swat', 0.15);
    for (const at of [0.27, 0.6]) {
      yield* wait(T * (at === 0.27 ? 0.27 : 0.33));
      const x = cat.pos.x + dx * 0.27, z = cat.pos.z + dz * 0.27;
      world.splash(x, z, at === 0.27 ? 0.4 : 0.7, dx * 0.5, dz * 0.5);
      world.sound('splash', 0.55);
      cat.actor.wet = Math.min(1, cat.actor.wet + 0.08);
      if (!success && at === 0.27) fish.flee(cat.pos.x, cat.pos.z);
    }
    yield* wait(T * 0.12);
  }

  private *land(fish: Fish, attempt: number, st: Station): Seq {
    const { cat, rig, world, events } = this, P = PERCHES[st.perch], T = cat.seconds('catch');
    cat.play('catch', 0.16);
    rig.to('splash');
    // The fish stays under the paws until the jaws close.
    const hold = { x: cat.pos.x + Math.sin(cat.yaw) * 0.2, z: cat.pos.z + Math.cos(cat.yaw) * 0.2 };
    fish.lure(hold.x, hold.z);
    yield* wait(T * 0.3);
    events.caught(attempt, fish.participantId);
    this.held = fish;
    this.watch = null;
    fish.hold();
    world.splash(hold.x, hold.z, 0.6);
    world.sound('splash', 0.6);
    world.sound('catch');
    events.beat('caught', fish.participantId);
    yield* wait(T * 0.62);
    cat.look(null);
    if (cat.inWater()) yield* cat.leap(P.x, P.z);
    // Show the catch to the open side of the creek.
    yield* cat.turnTo(cat.yaw + clamp(turnBetween(cat.yaw, 0.35 * Math.sign(-P.x || 1)), -2.6, 2.6));
    cat.play('hold', 0.35);
    rig.to('reveal');
    yield* wait(this.brisk ? 0.35 : 0.9);
    world.sound('reveal');
    events.beat('reveal', fish.participantId);
    yield* until(() => events.released());
    yield* this.letGo(fish);
  }
  /** The fish is always put back. */
  private *letGo(fish: Fish): Seq {
    const { cat } = this;
    fish.mesh.getWorldPosition(fish.pos);
    fish.yaw = cat.yaw + 1.2;
    fish.release(new THREE.Vector3(Math.sin(cat.yaw) * 1.25, 1.0, Math.cos(cat.yaw) * 1.25));
    this.held = null;
    this.watch = fish;
    this.rig.to('rest');
    cat.look(this.gaze, 0.7);
    cat.play('victory', 0.3);
    yield* wait(cat.seconds('victory') * 0.24);
    this.world.sound('meow');
    yield* wait(cat.seconds('victory') * (this.brisk ? 0.1 : 0.6));
    this.watch = null;
    this.focus = null;
    cat.look(null);
  }

  private *missed(st: Station, slip: boolean, swat: boolean): Seq {
    const { cat, rig, world, events } = this, P = PERCHES[st.perch], dx = Math.sin(cat.yaw), dz = Math.cos(cat.yaw);
    world.sound('miss');
    if (slip && swat) {
      events.beat('swim', '');
      rig.to('recover');
      const ox = P.x + dx * (st.edge + 0.42), oz = P.z + dz * (st.edge + 0.42);
      yield* cat.dip(ox, oz, P.x + dx * 0.05, P.z + dz * 0.05, () => {});
    } else {
      cat.play('miss', 0.2);
      rig.to(this.brisk ? 'recover' : 'face');
      yield* wait(cat.seconds('miss') * (this.brisk ? 0.35 : 0.8));
      if (cat.inWater()) {
        rig.to('recover');
        if (slip) {
          // Loses its footing on the pebbles and turns it into a swim.
          events.beat('swim', '');
          yield* cat.dip(cat.pos.x + dx * 0.24, cat.pos.z + dz * 0.24, P.x + dx * 0.05, P.z + dz * 0.05, () => {});
        } else {
          yield* cat.leap(P.x + dx * 0.05, P.z + dz * 0.05);
          yield* cat.shake();
        }
      }
    }
    cat.look(null);
  }

  /** Keeps a caught fish crosswise in the jaws, tail working. Called after the cat has been posed. */
  carry(time: number) {
    if (this.watch) this.gaze.lerp(tmp.copy(this.watch.pos), 0.2);
    if (!this.held) return;
    const f = this.held, head = this.cat.actor.bones.head;
    this.cat.actor.mouth(tmp);
    m.extractRotation(head.matrixWorld);
    m.extractBasis(Z, Y, X); // head: x = its left, y = up, z = forward
    m.makeBasis(tmp.clone().crossVectors(Y, Z), Y, Z.clone());
    q.setFromRotationMatrix(m).multiply(roll.setFromEuler(new THREE.Euler(0.12 * Math.sin(time * 7), 0, 0.35)));
    f.mesh.quaternion.slerp(q, 0.5);
    f.pos.copy(tmp);
    f.mesh.position.copy(tmp).addScaledVector(Y, -f.length * 0.05).addScaledVector(Z, -f.length * 0.04);
    if (this.gaze) this.gaze.copy(tmp);
  }
  /** Drops everything, for quitting in the middle of a turn. */
  abort() { if (this.held) { this.held.release(new THREE.Vector3(0, 0.4, 0.8)); this.held = null; } this.watch = null; this.focus = null; this.cat.look(null); }
}
