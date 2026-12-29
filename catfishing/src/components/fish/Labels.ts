import * as THREE from 'three';
import type { Shot } from '../camera/CameraRig';
import type { Fish } from './FishSchool';

const p = new THREE.Vector3(), ray = new THREE.Ray(), near = new THREE.Vector3();
const BODY = 0.15;
interface Tag { el: HTMLDivElement; w: number; h: number; x: number; y: number; shown: number; name: string }

/** Name tags in plain HTML, so they stay crisp and never tilt. Decorative for screen readers: the HUD announces names. */
export class Labels {
  private tags = new Map<string, Tag>();
  constructor(readonly root: HTMLElement) {}

  update(dt: number, fish: Iterable<Fish>, names: ReadonlyMap<string, string>, target: string | null, camera: THREE.PerspectiveCamera, w: number, h: number, visible: boolean, shot: Shot, cat: readonly THREE.Vector3[] = []) {
    const alive = new Set<string>(), placed: { f: Fish; t: Tag; sx: number; sy: number; o: number }[] = [];
    const quiet = shot === 'face' || shot === 'reveal' ? 0 : shot === 'splash' || shot === 'low' ? 0.35 : shot === 'fish' ? 0.75 : 1;
    if (visible) for (const f of fish) {
      const name = names.get(f.participantId);
      if (!name) continue;
      alive.add(f.participantId);
      let t = this.tags.get(f.participantId);
      if (!t) {
        const el = document.createElement('div');
        el.className = 'fish-tag';
        this.root.append(el);
        t = { el, w: 0, h: 0, x: NaN, y: 0, shown: 0, name: '' };
        this.tags.set(f.participantId, t);
      }
      if (t.name !== name) { t.name = name; t.el.textContent = name; t.w = t.el.offsetWidth; t.h = t.el.offsetHeight; }
      const isTarget = f.participantId === target;
      if (t.el.classList.contains('is-target') !== isTarget) { t.el.classList.toggle('is-target', isTarget); t.w = t.el.offsetWidth; t.h = t.el.offsetHeight; }
      p.copy(f.pos);
      p.y = Math.max(p.y, 0) + 0.075;
      const dist = p.distanceTo(camera.position);
      ray.origin.copy(camera.position);
      ray.direction.copy(p).sub(camera.position).normalize();
      const hidden = cat.some((c) => { ray.closestPointToPoint(c, near); return near.distanceTo(c) < BODY && c.distanceTo(camera.position) < dist; });
      p.project(camera);
      const on = p.z < 1 && Math.abs(p.x) < 1.02 && Math.abs(p.y) < 1.02;
      const o = !on || f.leaving ? 0 : isTarget ? (shot === 'reveal' ? 0 : 1) : hidden ? 0 : quiet * THREE.MathUtils.clamp((6.4 - dist) / 1.4, 0, 1) * f.presence;
      placed.push({ f, t, sx: (p.x * 0.5 + 0.5) * w, sy: (0.5 - p.y * 0.5) * h, o });
    }
    for (const [id, t] of this.tags) if (!alive.has(id)) { t.shown -= dt * 4; if (t.shown <= 0) { t.el.remove(); this.tags.delete(id); } else t.el.style.opacity = String(t.shown); }
    // The target keeps its place; others step upwards until they are clear of tags already placed.
    placed.sort((a, b) => Number(b.f.participantId === target) - Number(a.f.participantId === target) || b.sy - a.sy);
    const done: { x: number; y: number; w: number; h: number }[] = [];
    for (const { t, sx, sy, o, f } of placed) {
      const x = THREE.MathUtils.clamp(sx, t.w / 2 + 6, w - t.w / 2 - 6);
      let lift = 0;
      if (o > 0.05) for (let guard = 0; guard < 6; guard++) {
        const y = sy - lift - t.h, hit = done.find((d) => Math.abs(d.x - x) < (d.w + t.w) / 2 + 4 && y < d.y + d.h + 3 && y + t.h > d.y - 3);
        if (!hit) break;
        lift += y + t.h - hit.y + 4;
      }
      f.labelLift += (lift - f.labelLift) * Math.min(1, dt * 7);
      const y = sy - f.labelLift - t.h;
      if (o > 0.05) done.push({ x, y: sy - lift - t.h, w: t.w, h: t.h });
      t.shown += (o - t.shown) * Math.min(1, dt * 6);
      t.el.style.opacity = t.shown < 0.02 ? '0' : t.shown.toFixed(2);
      t.el.style.transform = `translate3d(${(x - t.w / 2).toFixed(1)}px,${Math.max(4, y).toFixed(1)}px,0)`;
    }
  }
  clear() { for (const t of this.tags.values()) t.el.remove(); this.tags.clear(); }
}
