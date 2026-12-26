/** Kici-Shooter 67 - a phone played with a gamepad sees no touches and would dim the screen in the middle of a match. */
let want = false;
let lock: WakeLockSentinel | null = null;
let asking = false;
let retryAt = 0;

/** Call every frame; asks the browser only when something changes (it takes the lock away in the background). */
export function keepAwake(on: boolean): void {
  want = on;
  if (!on) {
    if (lock) void lock.release().catch(() => undefined);
    lock = null;
    return;
  }
  if (lock || asking || document.hidden || !navigator.wakeLock || performance.now() < retryAt) return;
  asking = true;
  navigator.wakeLock
    .request('screen')
    .then((l) => {
      if (!want) return l.release();
      lock = l;
      l.addEventListener('release', () => {
        if (lock === l) lock = null;
      });
    })
    .catch(() => {
      retryAt = performance.now() + 10_000; // low battery mode says no
    })
    .finally(() => (asking = false));
}
