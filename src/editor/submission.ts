import { ApiError, type ScoreUpdate } from '../lib/api';

/** Pauses before re-sending when the connection drops mid-request. */
const RETRY_DELAYS_MS = [800, 2000];

/** Random id for one submission. Avoids crypto.randomUUID, which needs HTTPS. */
function newRequestId(): string {
  return Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, '0')).join('');
}

/**
 * Sends score updates so that each one counts exactly once. When the connection
 * drops we can't know whether the server recorded the update, so re-sending the
 * same update (automatically or by pressing the button again) reuses its id and
 * the server ignores it if it was already recorded.
 */
export function createSubmitter(delays: number[] = RETRY_DELAYS_MS) {
  let pending: { key: string; id: string } | null = null;

  return async function submit<T>(update: ScoreUpdate, send: (update: ScoreUpdate) => Promise<T>): Promise<T> {
    const key = JSON.stringify(update);
    if (pending?.key !== key) pending = { key, id: newRequestId() };
    const request = { ...update, requestId: pending.id };
    for (let attempt = 0; ; attempt++) {
      try {
        const result = await send(request);
        pending = null;
        return result;
      } catch (err) {
        const lostConnection = err instanceof ApiError && err.code === 'unavailable';
        if (!lostConnection || attempt >= delays.length) throw err;
        await new Promise((r) => setTimeout(r, delays[attempt]));
      }
    }
  };
}
