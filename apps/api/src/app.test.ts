import type { HandledMessage } from '@receptionist/core';
import { describe, expect, it, vi } from 'vitest';
import { createApp } from './app.ts';
import { DEMO_ERRORS, type DemoDependencies } from './http/demo.ts';

const WEB_ORIGIN = 'http://localhost:3000';
const SESSION = '3f2b8c1e-5d4a-4b6f-9e7d-1a2b3c4d5e6f';
const TENANT = 'demo-tenant';

function setup(overrides: Partial<DemoDependencies> = {}) {
  const handleIncomingMessage = vi.fn(
    async (): Promise<HandledMessage> => ({ reply: 'Hola, ¿en qué te ayudo?', handedOff: false }),
  );
  const app = createApp({
    webOrigin: WEB_ORIGIN,
    demo: {
      tenantId: TENANT,
      dailyMessageLimit: 100,
      handleIncomingMessage,
      messagesToday: async () => 0,
      allow: () => true,
      clientIp: () => '203.0.113.7',
      ...overrides,
    },
  });
  const send = (body: unknown, headers: Record<string, string> = {}) =>
    app.request('/demo/messages', {
      method: 'POST',
      headers: { 'content-type': 'application/json', ...headers },
      body: typeof body === 'string' ? body : JSON.stringify(body),
    });
  return { app, send, handleIncomingMessage };
}

describe('without the demo', () => {
  it('has no demo route', async () => {
    const app = createApp({ webOrigin: WEB_ORIGIN });

    expect((await app.request('/demo/messages', { method: 'POST' })).status).toBe(404);
  });
});

describe('GET /health', () => {
  it('reports the service is up', async () => {
    const res = await setup().app.request('/health');

    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ status: 'ok' });
  });
});

describe('POST /demo/messages', () => {
  it('passes the message to the agent as the session contact', async () => {
    const { send, handleIncomingMessage } = setup();

    const res = await send({ sessionId: SESSION, text: '  Hola  ' });

    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ reply: 'Hola, ¿en qué te ayudo?', handedOff: false });
    expect(handleIncomingMessage).toHaveBeenCalledWith(TENANT, {
      phone: `demo:${SESSION}`,
      text: 'Hola',
    });
  });

  it.each([
    ['a malformed body', 'not json'],
    ['a session id that is not a UUID', { sessionId: 'abc', text: 'Hola' }],
    ['an empty message', { sessionId: SESSION, text: '   ' }],
    ['a message over 500 characters', { sessionId: SESSION, text: 'a'.repeat(501) }],
  ])('rejects %s', async (_case, body) => {
    const { send, handleIncomingMessage } = setup();

    const res = await send(body);

    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: DEMO_ERRORS.invalid });
    expect(handleIncomingMessage).not.toHaveBeenCalled();
  });

  it('rejects a body over 2 KB', async () => {
    const res = await setup().send({ sessionId: SESSION, text: 'a'.repeat(3000) });

    expect(res.status).toBe(413);
  });

  it('limits messages per IP', async () => {
    const allow = vi.fn(() => false);
    const { send, handleIncomingMessage } = setup({ allow });

    const res = await send({ sessionId: SESSION, text: 'Hola' });

    expect(res.status).toBe(429);
    expect(await res.json()).toEqual({ error: DEMO_ERRORS.tooFast });
    expect(allow).toHaveBeenCalledWith('203.0.113.7');
    expect(handleIncomingMessage).not.toHaveBeenCalled();
  });

  it('stops at the daily message cap', async () => {
    const { send, handleIncomingMessage } = setup({ messagesToday: async () => 100 });

    const res = await send({ sessionId: SESSION, text: 'Hola' });

    expect(res.status).toBe(429);
    expect(await res.json()).toEqual({ error: DEMO_ERRORS.dailyLimit });
    expect(handleIncomingMessage).not.toHaveBeenCalled();
  });

  it('hides agent failures behind a generic message', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const { send } = setup({
      handleIncomingMessage: async () => {
        throw new Error('connect ECONNREFUSED 127.0.0.1:54322');
      },
    });

    const res = await send({ sessionId: SESSION, text: 'Hola' });

    expect(res.status).toBe(503);
    expect(await res.json()).toEqual({ error: DEMO_ERRORS.unavailable });
  });

  it('allows the web origin only', async () => {
    const { send } = setup();

    const allowed = await send({ sessionId: SESSION, text: 'Hola' }, { origin: WEB_ORIGIN });
    const other = await send({ sessionId: SESSION, text: 'Hola' }, { origin: 'https://evil.test' });

    expect(allowed.headers.get('access-control-allow-origin')).toBe(WEB_ORIGIN);
    expect(other.headers.get('access-control-allow-origin')).toBeNull();
  });
});
