import { describe, expect, it } from 'vitest';
import { ApiError, type ScoreUpdate } from '../lib/api';
import { createSubmitter } from './submission';

const add = (amount: number): ScoreUpdate => ({ mode: 'add', amount });

/** A server that records an update once per requestId and can lose its responses. */
function fakeServer(lostResponses: number) {
  const seen = new Set<string>();
  const state = { score: 0, calls: 0 };
  const send = async (u: ScoreUpdate) => {
    state.calls++;
    if (u.mode === 'add' && !seen.has(u.requestId!)) {
      seen.add(u.requestId!);
      state.score += u.amount;
    }
    if (lostResponses-- > 0) throw new ApiError('unavailable');
    return state.score;
  };
  return { state, send };
}

describe('createSubmitter', () => {
  it('counts an update once when responses are lost and it retries by itself', async () => {
    const { state, send } = fakeServer(2);
    await createSubmitter([0, 0])(add(10), send);
    expect(state).toEqual({ score: 10, calls: 3 });
  });

  it('counts an update once when the user presses the button again', async () => {
    const { state, send } = fakeServer(1);
    const submit = createSubmitter([]);
    await expect(submit(add(10), send)).rejects.toThrow('unavailable');
    await submit(add(10), send);
    expect(state.score).toBe(10);
  });

  it('counts the same amount again after a successful submission', async () => {
    const { state, send } = fakeServer(0);
    const submit = createSubmitter([]);
    await submit(add(10), send);
    await submit(add(10), send);
    expect(state.score).toBe(20);
  });

  it('does not retry when the server rejects the update', async () => {
    let calls = 0;
    const reject = async () => {
      calls++;
      throw new ApiError('below_zero', 400);
    };
    await expect(createSubmitter([0, 0])(add(-5), reject)).rejects.toThrow('below_zero');
    expect(calls).toBe(1);
  });
});
