import { describe, expect, it, vi } from 'vitest';
import { cloudApiClient, WhatsAppApiError } from './cloud-api.ts';

function metaError(status: number, code: number) {
  return new Response(JSON.stringify({ error: { code, message: 'nope' } }), { status });
}

function setup(...responses: (Response | Error)[]) {
  const calls: { url: string; init: RequestInit }[] = [];
  const fetch = vi.fn(async (url: string | URL | Request, init?: RequestInit) => {
    calls.push({ url: String(url), init: init ?? {} });
    const next = responses.shift() ?? new Response('{}');
    if (next instanceof Error) throw next;
    return next;
  });
  const sleep = vi.fn(async () => {});
  const client = cloudApiClient({ accessToken: 'token', graphVersion: 'v27.0', fetch, sleep });
  const bodies = () => calls.map((call) => JSON.parse(String(call.init.body)));
  return { client, calls, bodies, sleep };
}

describe('cloudApiClient', () => {
  it('sends a text message', async () => {
    const { client, calls, bodies } = setup();

    await client.sendText('123', '593990000001', 'Hola');

    expect(calls[0]?.url).toBe('https://graph.facebook.com/v27.0/123/messages');
    expect(calls[0]?.init.headers).toMatchObject({ authorization: 'Bearer token' });
    expect(bodies()).toEqual([
      {
        messaging_product: 'whatsapp',
        recipient_type: 'individual',
        to: '593990000001',
        type: 'text',
        text: { preview_url: false, body: 'Hola' },
      },
    ]);
  });

  it('sends a template with its body parameters', async () => {
    const { client, bodies } = setup();

    await client.sendTemplate('123', '593990000001', {
      name: 'appointment_reminder',
      language: 'es',
      parameters: ['Ana', 'Limpieza dental'],
    });

    expect(bodies()).toEqual([
      {
        messaging_product: 'whatsapp',
        recipient_type: 'individual',
        to: '593990000001',
        type: 'template',
        template: {
          name: 'appointment_reminder',
          language: { code: 'es' },
          components: [
            {
              type: 'body',
              parameters: [
                { type: 'text', text: 'Ana' },
                { type: 'text', text: 'Limpieza dental' },
              ],
            },
          ],
        },
      },
    ]);
  });

  it('addresses a contact known only by its BSUID and caps the body length', async () => {
    const { client, bodies } = setup();

    await client.sendText('123', 'bsuid:EC.abc', 'x'.repeat(5000));

    expect(bodies()[0]).toMatchObject({ recipient: 'EC.abc' });
    expect(bodies()[0]).not.toHaveProperty('to');
    expect(bodies()[0].text.body).toHaveLength(4096);
  });

  it('marks a message as read and shows the typing indicator', async () => {
    const { client, bodies } = setup();

    await client.markReadAndTyping('123', 'wamid.1');

    expect(bodies()).toEqual([
      {
        messaging_product: 'whatsapp',
        status: 'read',
        message_id: 'wamid.1',
        typing_indicator: { type: 'text' },
      },
    ]);
  });

  it('retries transient failures and then succeeds', async () => {
    const { client, calls, sleep } = setup(
      new Response('', { status: 500 }),
      metaError(400, 130429),
    );

    await client.sendText('123', '593990000001', 'Hola');

    expect(calls).toHaveLength(3);
    expect(sleep).toHaveBeenCalledTimes(2);
  });

  it('retries network errors and rate limits', async () => {
    const { client, calls } = setup(new TypeError('fetch failed'), metaError(429, 4));

    await client.sendText('123', '593990000001', 'Hola');

    expect(calls).toHaveLength(3);
  });

  it('does not retry errors on the customer side', async () => {
    const { client, calls } = setup(metaError(400, 131047));

    await expect(client.sendText('123', '593990000001', 'Hola')).rejects.toMatchObject({
      code: 131047,
    });
    expect(calls).toHaveLength(1);
  });

  it('gives up after three attempts', async () => {
    const { client, calls } = setup(
      metaError(500, 2),
      metaError(500, 2),
      metaError(500, 2),
      new Response('{}'),
    );

    await expect(client.sendText('123', '593990000001', 'Hola')).rejects.toBeInstanceOf(
      WhatsAppApiError,
    );
    expect(calls).toHaveLength(3);
  });
});
