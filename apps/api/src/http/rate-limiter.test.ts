import { describe, expect, it } from 'vitest';
import { createRateLimiter } from './rate-limiter.ts';

describe('createRateLimiter', () => {
  it('enforces every limit per key and frees hits as windows pass', () => {
    let now = 0;
    const allow = createRateLimiter(
      [
        { max: 2, windowMs: 1_000 },
        { max: 3, windowMs: 10_000 },
      ],
      () => now,
    );

    expect([allow('a'), allow('a'), allow('a')]).toEqual([true, true, false]);
    expect(allow('b')).toBe(true);

    now = 1_000;
    expect(allow('a')).toBe(true);

    now = 2_000;
    expect(allow('a')).toBe(false);

    now = 10_000;
    expect(allow('a')).toBe(true);
  });
});
