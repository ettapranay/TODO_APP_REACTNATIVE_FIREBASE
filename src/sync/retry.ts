// Retry policy for pushing local changes. Pure.
export const BACKOFF_MS = [5_000, 15_000, 60_000, 5 * 60_000, 15 * 60_000, 60 * 60_000];
/** After this many failed attempts an item is marked "failed" and only retried when the user asks (or something changes). */
export const MAX_ATTEMPTS = 8;

/** Delay before the next attempt after `attempts` failures (1 = first failure). The last step repeats. */
export const retryDelayMs = (attempts: number): number => BACKOFF_MS[Math.min(Math.max(attempts, 1), BACKOFF_MS.length) - 1];

export const nextRetryAt = (now: number, attempts: number): number => now + retryDelayMs(attempts);

/** Errors that just mean "no network / server unavailable": they must not use up the attempt budget. */
export function isTransient(e: unknown): boolean {
  const code = (e as {code?: string})?.code ?? '';
  const msg = String((e as {message?: string})?.message ?? '').toLowerCase();
  return (
    code === 'firestore/unavailable' ||
    code === 'firestore/deadline-exceeded' ||
    code === 'firestore/cancelled' ||
    code === 'sync/timeout' ||
    code === 'sync/offline' ||
    msg.includes('network') ||
    msg.includes('timed out') ||
    msg.includes('offline')
  );
}
