import { fishCanBe, PERCHES } from '../../components/environment/layout';

/** A place to strike from: which stone, which way to face, where its edge is and where the fish should be. */
export interface Station { perch: number; yaw: number; edge: number; leap: { x: number; z: number }; swat: { x: number; z: number } }

/** Finds every workable station once, using the real stone outlines. */
export function findStations(standing: (x: number, z: number) => number): Station[] {
  const out: Station[] = [];
  PERCHES.forEach((p, perch) => {
    for (let a = 0; a < 24; a++) {
      const yaw = (a / 24) * Math.PI * 2, dx = Math.sin(yaw), dz = Math.cos(yaw);
      let edge = 0.12;
      while (edge < 0.8 && standing(p.x + dx * edge, p.z + dz * edge) > 0.03) edge += 0.02;
      const at = (d: number) => ({ x: p.x + dx * (edge + d), z: p.z + dz * (edge + d) });
      const leap = at(0.36), swat = at(0.15);
      // The strike and a little beyond must be open water, and the back of the creek is hard to film.
      if (edge > 0.26 && edge < 0.75 && fishCanBe(leap.x, leap.z, 0.05) && fishCanBe(at(0.5).x, at(0.5).z, 0.02) && dz > -0.55) out.push({ perch, yaw, edge, leap, swat });
    }
  });
  return out;
}

/** The station closest to the fish, with some preference for not walking far and for variety. */
export function chooseStation(stations: readonly Station[], fish: { x: number; z: number }, currentPerch: number, last: Station | null, random: () => number = Math.random): Station {
  let best = stations[0], score = Infinity;
  for (const s of stations) {
    const v = Math.hypot(s.leap.x - fish.x, s.leap.z - fish.z) + 0.55 * Math.abs(s.perch - currentPerch) + (last && last.perch === s.perch && Math.abs(last.yaw - s.yaw) < 0.8 ? 0.9 : 0) - 0.25 * Math.cos(s.yaw) + 0.35 * random();
    if (v < score) { score = v; best = s; }
  }
  return best;
}
