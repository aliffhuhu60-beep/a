/** Returns a number in [0, 1). Injected everywhere so the rules can be tested. */
export type Rng = () => number;

/** Cryptographic randomness for anything that decides who is picked. */
export const secureRng: Rng = () => {
  const b = new Uint32Array(2);
  globalThis.crypto.getRandomValues(b);
  return (b[0] * 2 ** 21 + (b[1] >>> 11)) / 2 ** 53;
};
export const pick = <T>(items: readonly T[], rng: Rng): T => items[Math.min(items.length - 1, Math.floor(rng() * items.length))];
export function shuffle<T>(items: readonly T[], rng: Rng): T[] {
  const a = [...items];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}
