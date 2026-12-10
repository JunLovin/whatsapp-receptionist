import type Anthropic from '@anthropic-ai/sdk';
import { describe, expect, it } from 'vitest';
import { costUsd } from './anthropic-language-model.ts';

const usage = (fields: Partial<Anthropic.Usage>) => ({ ...fields }) as Anthropic.Usage;

describe('costUsd', () => {
  it('prices plain, cached and output tokens', () => {
    const cost = costUsd(
      'claude-haiku-5-5',
      usage({
        input_tokens: 1_000_000,
        cache_creation_input_tokens: 1_000_000,
        cache_read_input_tokens: 1_000_000,
        output_tokens: 1_000_000,
      }),
    );
    expect(cost).toBeCloseTo(0.1 + 0.125 + 0.01 + 0.5);
  });

  it('has no cost for a model it does not know', () => {
    expect(
      costUsd('claude-unknown', usage({ input_tokens: 10, output_tokens: 5 })),
    ).toBeUndefined();
  });
});
