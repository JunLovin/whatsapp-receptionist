import { describe, expect, it } from 'vitest';
import { loadConfig } from './config.ts';

const base = { DATABASE_URL: 'postgresql://localhost/test' };

describe('demoEnabled', () => {
  it('is on in development', () => {
    expect(loadConfig(base).demoEnabled).toBe(true);
  });

  it('is off in production without Gemini, so the demo never spends Claude credits', () => {
    expect(loadConfig({ ...base, NODE_ENV: 'production' }).demoEnabled).toBe(false);
  });

  it('is on in production with Gemini', () => {
    expect(loadConfig({ ...base, NODE_ENV: 'production', GEMINI_API_KEY: 'k' }).demoEnabled).toBe(
      true,
    );
  });
});
