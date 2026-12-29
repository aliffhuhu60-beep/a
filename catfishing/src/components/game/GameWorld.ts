import * as THREE from 'three';
import { CatActor } from '../characters/CatActor';
import { CameraRig } from '../camera/CameraRig';
import { CATS } from '../characters/catalog';
import { text } from '../../i18n';
import type { CreekAssets } from '../environment/assets';
import { buildCreek, DRY_LAYER, type Creek } from '../environment/buildCreek';
import { Splash } from '../environment/Splash';
import { fx } from '../environment/sunFx';
import { Water } from '../environment/Water';
import { FishSchool, type FishAssets } from '../fish/FishSchool';
import { Labels } from '../fish/Labels';
import { SPECIES_IDS } from '../fish/species';
import { CatPlayer, type SoundCue, type World } from '../../systems/animation/CatPlayer';
import { findStations } from '../../systems/animation/stations';
import type { Seq } from '../../systems/animation/timeline';
import { TurnDirector } from '../../systems/animation/TurnDirector';
import { FISH_IN_VIEW, remaining, useGame, type GameState } from '../../store/game';
import { useSettings } from '../../store/settings';
import type { CatId, Quality } from '../../types';
import { displayNames } from '../../utils/names';

const DEMO = Array.from({ length: 9 }, (_, i) => ({ participantId: `demo-${i}`, species: SPECIES_IDS[i % 4] }));

/** Owns the 3D world and plays what the store decides. The store never asks it who was picked. */
export class GameWorld {
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(40, 1.6, 0.06, 80);
  readonly rig = new CameraRig(this.camera);
  readonly school: FishSchool;
  readonly water: Water;
  readonly creek: Creek;
  readonly splash: Splash;
  onSound: (cue: SoundCue, strength: number, cat: CatId) => void = () => {};
  /** Set once the chosen cat is standing in the creek. */
  catReady = false;
  private cats = new Map<CatId, Promise<CatPlayer>>();
  private cat: CatPlayer | null = null;
  private wanted: CatId | null = null;
  private director: TurnDirector | null = null;
  private seq: Seq | null = null;
  private seqPlan = '';
  private released = true;
  private quality: Quality = 'medium';
  private stage: string[] = [];
  private names: { key: unknown; map: Map<string, string> } = { key: null, map: new Map() };
  private stageClock = 0;
  private idleClock = 3;
  private idleGaze = new THREE.Vector3(0, -0.1, 0.6);
  private body = [new THREE.Vector3(), new THREE.Vector3()];
  private started = false;
  private labels: Labels;
  private readonly api: World;
  private readonly stations;

  constructor(creek: CreekAssets, fish: FishAssets, labelRoot: HTMLElement) {
    this.creek = buildCreek(creek);
    this.water = new Water(creek.backdrop);
    this.splash = new Splash((x, z, s) => this.water.ripple(x, z, s));
    this.school = new FishSchool(fish);
    this.labels = new Labels(labelRoot);
    this.scene.add(this.creek.group, this.water.mesh, this.splash.mesh, this.school.group);
    this.scene.environment = creek.hdr;
    this.scene.environmentIntensity = 0.45;
    this.scene.environmentRotation.y = 1.587;
    this.scene.fog = new THREE.FogExp2(0x9aa878, 0.028);
    this.camera.layers.enable(DRY_LAYER);
    this.stations = findStations(this.creek.standing);
    this.api = {
      standing: this.creek.standing,
      splash: (x, z, s, dx, dz) => this.splash.burst(x, z, s, dx, dz),
      ripple: (x, z, s) => this.water.ripple(x, z, s),
      spray: (at, n, v) => this.splash.spray(at, n, v),
      sound: (cue, s = 1) => this.onSound(cue, s, this.cat?.actor.id ?? 'oyen'),
    };
    this.school.onSplash = (x, z, s) => { this.splash.burst(x, z, s); this.api.sound('splash', s * 0.7); };
    this.school.sync(DEMO);
  }

  setQuality(q: Quality) {
    this.quality = q;
    this.creek.setQuality(q);
    this.water.setQuality(q);
    this.splash.budget = { low: 0.45, medium: 0.8, high: 1 }[q];
    for (const c of this.cats.values()) void c.then((p) => p.actor.setQuality(q));
  }

  /** Loads a cat once. Rejects if its files cannot be read; asking again retries. */
  loadCat(id: CatId): Promise<CatPlayer> {
    let p = this.cats.get(id);
    if (!p) {
      p = CatActor.create(id, this.quality).then((a) => { a.uniforms.uSun.value.copy(fx.uSunDir.value); return new CatPlayer(a, this.api); });
      p.catch(() => this.cats.delete(id));
      this.cats.set(id, p);
    }
    return p;
  }
  private async useCat(id: CatId) {
    if (this.wanted === id) return;
    this.wanted = id;
    this.catReady = false;
    try {
      const next = await this.loadCat(id);
      if (this.wanted !== id) return;
      this.stop();
      if (this.cat) this.scene.remove(this.cat.actor.root);
      this.cat = next;
      this.scene.add(next.actor.root);
      this.director = new TurnDirector(next, this.school, this.rig, this.api, this.stations, {
        beat: (b, who) => useGame.getState().onBeat(b, who),
        miss: (who) => useGame.getState().onMiss(who),
        caught: (i, who) => useGame.getState().onCaught(i, who),
        released: () => this.released,
      });
      next.actor.wet = 0;
      this.director.home();
      this.catReady = true;
    } catch (e) {
      this.wanted = null;
      if (useGame.getState().screen === 'game') useGame.getState().fail(text().hud.errorCat(CATS[id].name));
      console.warn(e);
    }
  }
  private stop() {
    if (!this.seq) return;
    this.seq = null;
    this.seqPlan = '';
    this.director?.abort();
    this.director?.home();
  }

  private syncStage(s: GameState) {
    const ses = s.session;
    if (s.screen !== 'game' || !ses) { this.stage = []; this.school.sync(DEMO); return; }
    const pool = new Set(remaining(ses).map((p) => p.id)), need = s.plan?.attempts.map((a) => a.participantId) ?? [], cap = Math.max(FISH_IN_VIEW[this.quality], need.length);
    // The fish just caught stays until it has swum away; planned fish always have a place.
    const keep = [...new Set([...need, ...this.stage.filter((id) => pool.has(id))])].slice(0, cap);
    for (const p of ses.people) { if (keep.length >= cap) break; if (pool.has(p.id) && !keep.includes(p.id)) keep.push(p.id); }
    this.stage = keep;
    this.school.sync(keep.map((id) => ({ participantId: id, species: s.species[id] ?? 'koi' })));
  }

  update(dt: number, width: number, height: number) {
    const s = useGame.getState(), set = useSettings.getState(), paused = s.overlay === 'pause' || (s.screen === 'game' && s.overlay !== null), step = paused ? 0 : dt;
    void this.useCat(s.cat);
    this.rig.calm = set.reducedMotion;
    const wide = width / height > 1.05;
    this.rig.inset = s.screen === 'game' && s.phase === 'reveal' ? (wide ? { x: 0.42, y: 0 } : { x: 0, y: 0.4 }) : s.screen === 'cats' ? (wide ? { x: -0.5, y: 0 } : { x: 0, y: 0.52 }) : s.screen === 'menu' ? (wide ? { x: -0.12, y: 0 } : { x: 0, y: 0 }) : { x: 0, y: 0 };
    this.stageClock -= dt;
    if (this.stageClock < 0) { this.stageClock = 0.25; this.syncStage(s); }

    if (this.cat && this.director) {
      this.director.pace = set.pace;
      this.released = s.phase !== 'reveal';
      if (s.screen !== 'game') { if (this.seq && s.screen === 'menu') this.stop(); }
      else if (s.phase === 'hunt' && s.plan && this.seqPlan !== s.plan.id && !this.seq) {
        this.syncStage(s);
        this.seqPlan = s.plan.id;
        this.seq = this.director.round(s.plan);
        this.seq.next();
      }
      if (this.seq && step > 0) {
        try { if (this.seq.next(step).done) this.seq = null; } catch (e) {
          console.error(e);
          this.stop();
          useGame.getState().fail(text().hud.errorRound);
        }
      }
      if (!this.seq) this.idle(step, s);
    }
    this.creek.update(step);
    this.school.update(step);
    this.splash.update(step, this.creek.standing);
    if (this.cat) { this.cat.update(step); this.director?.carry(fx.uTime.value); }

    const c = this.cat, head = c?.actor.bones.head.getWorldPosition(new THREE.Vector3()) ?? new THREE.Vector3(0, 0.4, 0);
    this.rig.update(s.overlay === 'pause' ? 0 : dt, { cat: c?.pos ?? new THREE.Vector3(-0.55, 0.13, 0.22), head, yaw: c?.yaw ?? 0, focus: this.seq ? this.director?.focus ?? null : null, standing: this.creek.standing }, width / height, !this.started);
    this.started = true;
    this.camera.updateMatrixWorld();
    const ses = s.session;
    if (ses && this.names.key !== ses.people) this.names = { key: ses.people, map: displayNames(ses.people) };
    this.labels.update(dt, this.school.fish.values(), this.names.map, s.target, this.camera, width, height, s.screen === 'game' && set.labels, this.rig.shot, c ? ['chest', 'hip'].map((_, i) => this.body[i].set(c.pos.x + Math.sin(c.yaw) * (i ? -0.12 : 0.1), c.pos.y + 0.17, c.pos.z + Math.cos(c.yaw) * (i ? -0.12 : 0.1))) : []);
  }

  /** Between turns and behind menus the cat simply lives there. */
  private idle(dt: number, s: GameState) {
    const cat = this.cat!, clip = s.screen === 'cats' ? 'sit' : cat.profile.behaviour.restClip === 'sit' ? 'sit' : 'idle';
    cat.rate = 1;
    if (cat.actor.current !== clip) cat.play(clip, 0.6);
    this.rig.to(s.screen === 'menu' || s.screen === 'setup' ? 'menu' : s.screen === 'cats' ? 'portrait' : 'rest');
    if ((this.idleClock -= dt) < 0) {
      this.idleClock = 2.2 + Math.random() * 3;
      const f = [...this.school.fish.values()];
      if (s.screen === 'cats' && Math.random() < 0.7) this.idleGaze.copy(this.camera.position);
      else if (f.length) this.idleGaze.copy(f[Math.floor(Math.random() * f.length)].pos);
    }
    cat.look(this.idleGaze, 0.75);
  }

  dispose() {
    this.labels.clear();
    this.school.clear();
    for (const c of this.cats.values()) void c.then((p) => p.actor.dispose()).catch(() => {});
    this.creek.dispose();
    this.water.dispose();
    this.splash.dispose();
  }
}
