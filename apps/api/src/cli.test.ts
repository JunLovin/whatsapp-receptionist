import { describe, expect, it } from 'vitest';
import { parseCommand } from './cli.ts';

const DEMO = '00000000-0000-4000-8000-000000000001';
const OTHER = '7d0f6c2e-1b2a-4c3d-8e4f-5a6b7c8d9e0f';

describe('parseCommand', () => {
  it('defaults to the demo clinic and Quito time', () => {
    expect(parseCommand(['ana@example.com', 'owner'], DEMO)).toEqual({
      positionals: ['ana@example.com', 'owner'],
      tenantId: DEMO,
      timeZone: 'America/Guayaquil',
    });
  });

  it('reads the tenant and time zone options anywhere', () => {
    expect(
      parseCommand(['--tenant', OTHER, 'Barbería Norte', '--time-zone', 'America/Bogota'], DEMO),
    ).toMatchObject({
      positionals: ['Barbería Norte'],
      tenantId: OTHER,
      timeZone: 'America/Bogota',
    });
  });

  it('rejects a bad tenant id or time zone', () => {
    expect(() => parseCommand(['--tenant', 'clinic'], DEMO)).toThrow(
      '--tenant must be a tenant id',
    );
    expect(() => parseCommand(['--time-zone', 'Quito'], DEMO)).toThrow('Unknown time zone');
  });
});
