import { NotFoundError } from '@receptionist/core';
import { describe, expect, it, vi } from 'vitest';
import { createApp } from '../app.ts';
import { PANEL_ERRORS, type PanelDependencies } from './panel.ts';

const CONVERSATION = '3f2b8c1e-5d4a-4b6f-9e7d-1a2b3c4d5e6f';
const TENANT = 'tenant-1';
const WEB_ORIGIN = 'http://localhost:3000';

function setup(
  contact = { phone: '593990000001', windowOpen: true },
  overrides: Partial<PanelDependencies> = {},
) {
  const stored: string[] = [];
  const deps: PanelDependencies = {
    userId: vi.fn(async (token: string) => (token === 'valid' ? 'user-1' : null)),
    tenantOfConversation: vi.fn(async (_user: string, id: string) =>
      id === CONVERSATION ? TENANT : null,
    ),
    replyAsHuman: vi.fn(async (_tenant, _id, text, deliver) => {
      await deliver(contact);
      stored.push(text);
    }),
    sendWhatsApp: vi.fn(async () => true),
    log: vi.fn(),
    ...overrides,
  };
  const app = createApp({
    webOrigin: WEB_ORIGIN,
    demo: {
      tenantId: 'demo',
      dailyMessageLimit: 1,
      handleIncomingMessage: vi.fn(),
      messagesToday: async () => 0,
      allow: () => true,
      clientIp: () => 'ip',
    },
    panel: deps,
  });
  const reply = (body: unknown, token = 'valid', id = CONVERSATION) =>
    app.request(`/panel/conversations/${id}/messages`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` },
      body: JSON.stringify(body),
    });
  return { app, deps, reply, stored };
}

describe('POST /panel/conversations/:id/messages', () => {
  it('sends the reply on WhatsApp and stores it', async () => {
    const { reply, deps, stored } = setup();

    const res = await reply({ text: '  Hola, te atiendo yo  ' });

    expect(res.status).toBe(201);
    expect(deps.sendWhatsApp).toHaveBeenCalledWith(TENANT, '593990000001', 'Hola, te atiendo yo');
    expect(stored).toEqual(['Hola, te atiendo yo']);
  });

  it('stores a reply to a demo visitor without sending it', async () => {
    const { reply, deps, stored } = setup({ phone: 'demo:abc', windowOpen: false });

    expect((await reply({ text: 'Hola' })).status).toBe(201);
    expect(deps.sendWhatsApp).not.toHaveBeenCalled();
    expect(stored).toEqual(['Hola']);
  });

  it('rejects a missing or invalid session', async () => {
    const { reply, app, deps } = setup();

    expect((await reply({ text: 'Hola' }, 'expired')).status).toBe(401);
    const unsigned = await app.request(`/panel/conversations/${CONVERSATION}/messages`, {
      method: 'POST',
      body: '{"text":"Hola"}',
    });
    expect(unsigned.status).toBe(401);
    expect(deps.replyAsHuman).not.toHaveBeenCalled();
  });

  it("hides conversations outside the user's tenant", async () => {
    const { reply, deps } = setup();

    const other = await reply({ text: 'Hola' }, 'valid', '00000000-0000-4000-8000-000000000999');
    const malformed = await reply({ text: 'Hola' }, 'valid', 'not-a-uuid');

    expect(other.status).toBe(404);
    expect(await other.json()).toEqual({ error: PANEL_ERRORS.notFound });
    expect(malformed.status).toBe(404);
    expect(deps.replyAsHuman).not.toHaveBeenCalled();
  });

  it.each([{}, { text: '   ' }, { text: 'x'.repeat(4097) }])(
    'rejects the body %#',
    async (body) => {
      expect((await setup().reply(body)).status).toBe(400);
    },
  );

  it('refuses to write after the 24-hour window closed', async () => {
    const { reply, deps, stored } = setup({ phone: '593990000001', windowOpen: false });

    const res = await reply({ text: 'Hola' });

    expect(res.status).toBe(409);
    expect(await res.json()).toEqual({ error: PANEL_ERRORS.windowClosed });
    expect(deps.sendWhatsApp).not.toHaveBeenCalled();
    expect(stored).toEqual([]);
  });

  it('says so when WhatsApp is not connected', async () => {
    const off = await setup(undefined, { sendWhatsApp: null }).reply({ text: 'Hola' });
    const unlinked = await setup(undefined, { sendWhatsApp: async () => false }).reply({
      text: 'Hola',
    });

    expect(await off.json()).toEqual({ error: PANEL_ERRORS.notConnected });
    expect(unlinked.status).toBe(409);
  });

  it('reports a failed send without storing the message', async () => {
    const { reply, stored, deps } = setup(undefined, {
      sendWhatsApp: async () => {
        throw new Error('Meta is down');
      },
    });

    const res = await reply({ text: 'Hola' });

    expect(res.status).toBe(502);
    expect(stored).toEqual([]);
    expect(deps.log).toHaveBeenCalled();
  });

  it('maps a conversation that disappeared to 404', async () => {
    const res = await setup(undefined, {
      replyAsHuman: async () => {
        throw new NotFoundError('gone');
      },
    }).reply({ text: 'Hola' });

    expect(res.status).toBe(404);
  });

  it('allows the panel origin only', async () => {
    const { app } = setup();
    const preflight = (origin: string) =>
      app.request(`/panel/conversations/${CONVERSATION}/messages`, {
        method: 'OPTIONS',
        headers: {
          origin,
          'access-control-request-method': 'POST',
          'access-control-request-headers': 'authorization',
        },
      });

    expect((await preflight(WEB_ORIGIN)).headers.get('access-control-allow-origin')).toBe(
      WEB_ORIGIN,
    );
    expect(
      (await preflight('https://evil.test')).headers.get('access-control-allow-origin'),
    ).toBeNull();
  });
});
