import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createDispatcher, type ReplyJob } from './dispatcher.ts';

const job = (contact: string, messageId: string): ReplyJob => ({
  tenantId: 'tenant',
  phoneNumberId: '123',
  contact,
  messageId,
});

function setup(run: (job: ReplyJob) => Promise<void> = async () => {}) {
  const runs: string[] = [];
  const onError = vi.fn();
  const dispatcher = createDispatcher({
    delayMs: 3000,
    run: async (j) => {
      runs.push(`${j.contact}:${j.messageId}`);
      await run(j);
    },
    onError,
  });
  return { dispatcher, runs, onError };
}

describe('createDispatcher', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('answers a burst of messages once, for the latest message', async () => {
    const { dispatcher, runs } = setup();

    dispatcher.schedule(job('a', '1'));
    await vi.advanceTimersByTimeAsync(2000);
    dispatcher.schedule(job('a', '2'));
    await vi.advanceTimersByTimeAsync(2000);
    dispatcher.schedule(job('a', '3'));
    await vi.advanceTimersByTimeAsync(3000);

    expect(runs).toEqual(['a:3']);
  });

  it('answers again when more messages arrive after a reply', async () => {
    const { dispatcher, runs } = setup();

    dispatcher.schedule(job('a', '1'));
    await vi.advanceTimersByTimeAsync(3000);
    dispatcher.schedule(job('a', '2'));
    await vi.advanceTimersByTimeAsync(3000);

    expect(runs).toEqual(['a:1', 'a:2']);
  });

  it('runs one reply at a time per contact without blocking other contacts', async () => {
    let finishSlow: () => void = () => {};
    const { dispatcher, runs } = setup((j) =>
      j.messageId === '1' ? new Promise((resolve) => (finishSlow = resolve)) : Promise.resolve(),
    );

    dispatcher.schedule(job('a', '1'));
    await vi.advanceTimersByTimeAsync(3000);
    dispatcher.schedule(job('a', '2'));
    dispatcher.schedule(job('b', '3'));
    await vi.advanceTimersByTimeAsync(3000);

    expect(runs).toEqual(['a:1', 'b:3']);
    finishSlow();
    await vi.advanceTimersByTimeAsync(0);
    expect(runs).toEqual(['a:1', 'b:3', 'a:2']);
  });

  it('reports a failed reply and keeps serving the contact', async () => {
    const { dispatcher, runs, onError } = setup(async (j) => {
      if (j.messageId === '1') throw new Error('send failed');
    });

    dispatcher.schedule(job('a', '1'));
    await vi.advanceTimersByTimeAsync(3000);
    dispatcher.schedule(job('a', '2'));
    await vi.advanceTimersByTimeAsync(3000);

    expect(onError).toHaveBeenCalledWith(expect.any(Error), job('a', '1'));
    expect(runs).toEqual(['a:1', 'a:2']);
  });
});

describe('drain', () => {
  it('sends pending replies at once and waits for running ones', async () => {
    let release = () => {};
    const { dispatcher, runs } = setup((j) =>
      j.contact === 'a' ? new Promise<void>((resolve) => (release = resolve)) : Promise.resolve(),
    );
    dispatcher.schedule(job('a', '1'));
    await new Promise((resolve) => setTimeout(resolve, 0));
    dispatcher.schedule(job('b', '1'));

    let drained = false;
    const draining = dispatcher.drain().then(() => (drained = true));
    await new Promise((resolve) => setTimeout(resolve, 0));

    expect(runs).toEqual(['a:1', 'b:1']);
    expect(drained).toBe(false);
    release();
    await draining;
    expect(drained).toBe(true);
  });
});
