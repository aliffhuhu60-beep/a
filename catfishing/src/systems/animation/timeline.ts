/** Small coroutine helpers: a sequence is a generator that receives the frame time and can be paused by not stepping it. */
export type Seq<R = void> = Generator<undefined, R, number>;

export function* wait(seconds: number): Seq {
  let t = 0;
  while (t < seconds) t += yield;
}
/** Runs f with eased 0..1 progress. */
export function* tween(seconds: number, f: (k: number, dt: number) => void): Seq {
  let t = 0;
  while (t < seconds) {
    const dt: number = yield;
    t = Math.min(seconds, t + dt);
    f(t / seconds, dt);
  }
}
/** Waits for a condition; gives up after max seconds and says so. */
export function* until(done: () => boolean, max = Infinity): Seq<boolean> {
  let t = 0;
  while (!done()) { if (t > max) return false; t += yield; }
  return true;
}
export const easeInOut = (k: number) => k * k * (3 - 2 * k);
export const turnBetween = (from: number, to: number) => Math.atan2(Math.sin(to - from), Math.cos(to - from));
