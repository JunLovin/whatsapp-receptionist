import { Hono } from 'hono';
import { describe, expect, it } from 'vitest';
import { clientIp } from './client-ip.ts';

async function seen(header: string | null, headers: Record<string, string> = {}) {
  const app = new Hono().get('/', (c) => c.text(clientIp(header, () => '10.0.0.1')(c)));
  const res = await app.request('/', { headers });
  return res.text();
}

describe('clientIp', () => {
  it('reads the configured proxy header', async () => {
    expect(await seen('x-real-ip', { 'x-real-ip': '203.0.113.7' })).toBe('203.0.113.7');
    expect(await seen('x-forwarded-for', { 'x-forwarded-for': '203.0.113.7, 10.0.0.2' })).toBe(
      '203.0.113.7',
    );
  });

  it('falls back to the socket address', async () => {
    expect(await seen(null, { 'x-real-ip': '203.0.113.7' })).toBe('10.0.0.1');
    expect(await seen('x-real-ip')).toBe('10.0.0.1');
  });
});
