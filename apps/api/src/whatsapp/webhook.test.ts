import { createHmac } from 'node:crypto';
import type { HandledMessage, ReplyOptions } from '@receptionist/core';
import { describe, expect, it, vi } from 'vitest';
import { createApp } from '../app.ts';
import type { WhatsAppClient } from './cloud-api.ts';
import { type WhatsAppDependencies, whatsappReplier } from './webhook.ts';

const SECRET = 'app-secret';
const PHONE_NUMBER_ID = '106540352242922';
const TENANT = 'tenant-1';
const DEMO = {
  tenantId: 'demo',
  dailyMessageLimit: 1,
  handleIncomingMessage: vi.fn(),
  messagesToday: async () => 0,
  allow: () => true,
  clientIp: () => 'ip',
};

function setup(overrides: Partial<WhatsAppDependencies> = {}) {
  const seen = new Set<string>();
  const deps = {
    appSecret: SECRET,
    verifyToken: 'verify-me',
    tenantIdByPhoneNumberId: vi.fn(async (id: string) => (id === PHONE_NUMBER_ID ? TENANT : null)),
    recordIncomingMessage: vi.fn(async (_tenantId: string, message: { externalId?: string }) => {
      const recorded = !seen.has(message.externalId ?? '');
      seen.add(message.externalId ?? '');
      return { recorded };
    }),
    scheduleReply: vi.fn(),
    log: vi.fn(),
    ...overrides,
  };
  const app = createApp({
    webOrigin: 'http://localhost:3000',
    demo: DEMO,
    whatsapp: deps,
  });
  const post = (payload: unknown, signature = sign(JSON.stringify(payload))) =>
    app.request('/webhooks/whatsapp', {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-hub-signature-256': signature },
      body: JSON.stringify(payload),
    });
  return { app, post, deps };
}

function sign(body: string, secret = SECRET) {
  return `sha256=${createHmac('sha256', secret).update(body).digest('hex')}`;
}

function webhook(value: object) {
  return {
    object: 'whatsapp_business_account',
    entry: [{ id: 'waba', changes: [{ field: 'messages', value }] }],
  };
}

function textMessage(id: string, body: string, from: object = { from: '593990000001' }) {
  return webhook({
    messaging_product: 'whatsapp',
    metadata: { display_phone_number: '15550000000', phone_number_id: PHONE_NUMBER_ID },
    contacts: [{ profile: { name: 'Ana' }, wa_id: '593990000001' }],
    messages: [{ ...from, id, timestamp: '1796844192', type: 'text', text: { body } }],
  });
}

describe('GET /webhooks/whatsapp', () => {
  it('answers the challenge when the verify token matches', async () => {
    const { app } = setup();

    const ok = await app.request(
      '/webhooks/whatsapp?hub.mode=subscribe&hub.verify_token=verify-me&hub.challenge=1158201444',
    );
    const wrong = await app.request(
      '/webhooks/whatsapp?hub.mode=subscribe&hub.verify_token=nope&hub.challenge=1158201444',
    );

    expect(ok.status).toBe(200);
    expect(await ok.text()).toBe('1158201444');
    expect(wrong.status).toBe(403);
  });

  it('is not mounted without WhatsApp settings', async () => {
    const app = createApp({ webOrigin: '', demo: DEMO });

    expect((await app.request('/webhooks/whatsapp')).status).toBe(404);
  });
});

describe('POST /webhooks/whatsapp', () => {
  it('rejects a request that is unsigned or signed with another secret', async () => {
    const { post, deps } = setup();
    const payload = textMessage('wamid.1', 'Hola');

    expect((await post(payload, '')).status).toBe(401);
    expect((await post(payload, sign(JSON.stringify(payload), 'other'))).status).toBe(401);
    expect((await post(payload, 'sha256=abc')).status).toBe(401);
    expect(deps.recordIncomingMessage).not.toHaveBeenCalled();
  });

  it('records a text message and schedules a reply', async () => {
    const { post, deps } = setup();

    const res = await post(textMessage('wamid.1', 'Hola'));

    expect(res.status).toBe(200);
    expect(deps.recordIncomingMessage).toHaveBeenCalledWith(TENANT, {
      phone: '593990000001',
      text: 'Hola',
      externalId: 'wamid.1',
    });
    expect(deps.scheduleReply).toHaveBeenCalledWith({
      tenantId: TENANT,
      phoneNumberId: PHONE_NUMBER_ID,
      contact: '593990000001',
      messageId: 'wamid.1',
    });
  });

  it('does not reply twice to a delivery Meta retries', async () => {
    const { post, deps } = setup();

    await post(textMessage('wamid.1', 'Hola'));
    const retry = await post(textMessage('wamid.1', 'Hola'));

    expect(retry.status).toBe(200);
    expect(deps.scheduleReply).toHaveBeenCalledTimes(1);
  });

  it('identifies a customer known only by a BSUID', async () => {
    const { post, deps } = setup();

    await post(textMessage('wamid.1', 'Hola', { from_user_id: 'EC.13491208655302741918' }));

    expect(deps.scheduleReply).toHaveBeenCalledWith(
      expect.objectContaining({ contact: 'bsuid:EC.13491208655302741918' }),
    );
  });

  it('records other message types by their type', async () => {
    const { post, deps } = setup();
    const payload = textMessage('wamid.1', '');
    const value = payload.entry[0]?.changes[0]?.value as { messages: object[] };
    value.messages = [{ from: '593990000001', id: 'wamid.1', type: 'audio', audio: { id: 'm' } }];

    await post(payload);

    expect(deps.recordIncomingMessage).toHaveBeenCalledWith(
      TENANT,
      expect.objectContaining({ text: '[audio]' }),
    );
    expect(deps.scheduleReply).toHaveBeenCalled();
  });

  it('records a tap on a template button as its text', async () => {
    const { post, deps } = setup();
    const payload = textMessage('wamid.1', '');
    const value = payload.entry[0]?.changes[0]?.value as { messages: object[] };
    value.messages = [
      {
        from: '593990000001',
        id: 'wamid.1',
        type: 'button',
        button: { payload: 'Confirmar', text: 'Confirmar' },
      },
    ];

    await post(payload);

    expect(deps.recordIncomingMessage).toHaveBeenCalledWith(
      TENANT,
      expect.objectContaining({ text: 'Confirmar' }),
    );
  });

  it('skips numbers that belong to no tenant', async () => {
    const { post, deps } = setup({ tenantIdByPhoneNumberId: async () => null });

    const res = await post(textMessage('wamid.1', 'Hola'));

    expect(res.status).toBe(200);
    expect(deps.recordIncomingMessage).not.toHaveBeenCalled();
  });

  it('acknowledges status updates without replying', async () => {
    const { post, deps } = setup();

    const res = await post(
      webhook({
        metadata: { phone_number_id: PHONE_NUMBER_ID },
        statuses: [{ id: 'wamid.9', status: 'failed', errors: [{ code: 131047 }] }],
      }),
    );

    expect(res.status).toBe(200);
    expect(deps.recordIncomingMessage).not.toHaveBeenCalled();
    expect(deps.log).toHaveBeenCalledWith(
      'WhatsApp could not deliver a message.',
      expect.anything(),
    );
  });

  it('asks Meta to retry when the message cannot be recorded', async () => {
    const { post, deps } = setup({
      recordIncomingMessage: async () => {
        throw new Error('database down');
      },
    });

    const res = await post(textMessage('wamid.1', 'Hola'));

    expect(res.status).toBe(500);
    expect(deps.scheduleReply).not.toHaveBeenCalled();
  });
});

describe('whatsappReplier', () => {
  function replierSetup(result: HandledMessage, typing = async () => {}) {
    const client: WhatsAppClient = {
      sendText: vi.fn(async () => {}),
      sendTemplate: vi.fn(async () => {}),
      markReadAndTyping: vi.fn(typing),
    };
    const replyToContact = vi.fn(
      async (_tenantId: string, _phone: string, options: ReplyOptions) => {
        if (result.reply) await options.deliver?.(result.reply);
        return result;
      },
    );
    const reply = whatsappReplier({ client, replyToContact, log: vi.fn() });
    const job = {
      tenantId: TENANT,
      phoneNumberId: PHONE_NUMBER_ID,
      contact: '593990000001',
      messageId: 'wamid.3',
    };
    return { client, replyToContact, reply, job };
  }

  it('shows the typing indicator, then sends the agent reply as a service message', async () => {
    const { client, replyToContact, reply, job } = replierSetup({
      reply: 'Hola',
      handedOff: false,
    });

    await reply(job);

    expect(client.markReadAndTyping).toHaveBeenCalledWith(PHONE_NUMBER_ID, 'wamid.3');
    expect(replyToContact).toHaveBeenCalledWith(TENANT, '593990000001', {
      category: 'service',
      deliver: expect.any(Function),
    });
    expect(client.sendText).toHaveBeenCalledWith(PHONE_NUMBER_ID, '593990000001', 'Hola');
  });

  it('still replies when the typing indicator fails', async () => {
    const { client, reply, job } = replierSetup({ reply: 'Hola', handedOff: false }, async () => {
      throw new Error('typing failed');
    });

    await reply(job);

    expect(client.sendText).toHaveBeenCalled();
  });

  it('sends nothing when a person handles the conversation', async () => {
    const { client, reply, job } = replierSetup({ reply: null, handedOff: true });

    await reply(job);

    expect(client.sendText).not.toHaveBeenCalled();
  });
});
