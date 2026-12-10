const MAX_ATTEMPTS = 3;
const BASE_DELAY_MS = 500;
const MAX_BODY_LENGTH = 4096;
const TRANSIENT_CODES = new Set([1, 2, 4, 80007, 130429, 131000, 131016, 131056, 133004]);

export const BSUID_PREFIX = 'bsuid:';

export class WhatsAppApiError extends Error {
  readonly status: number;
  readonly code: number | undefined;

  constructor(status: number, code: number | undefined, message: string) {
    super(`WhatsApp API ${status}${code === undefined ? '' : ` (#${code})`}: ${message}`);
    this.status = status;
    this.code = code;
  }

  get transient() {
    return this.status === 429 || this.status >= 500 || TRANSIENT_CODES.has(this.code ?? -1);
  }
}

export interface Template {
  name: string;
  language: string;
  parameters: string[];
}

export interface WhatsAppClient {
  sendText(phoneNumberId: string, contact: string, body: string): Promise<void>;
  sendTemplate(phoneNumberId: string, contact: string, template: Template): Promise<void>;
  markReadAndTyping(phoneNumberId: string, messageId: string): Promise<void>;
}

export interface CloudApiOptions {
  accessToken: string;
  graphVersion: string;
  fetch?: typeof fetch;
  sleep?: (ms: number) => Promise<void>;
}

function recipient(contact: string) {
  return contact.startsWith(BSUID_PREFIX)
    ? { recipient: contact.slice(BSUID_PREFIX.length) }
    : { to: contact };
}

export function cloudApiClient(options: CloudApiOptions): WhatsAppClient {
  const send = options.fetch ?? fetch;
  const sleep = options.sleep ?? ((ms) => new Promise((resolve) => setTimeout(resolve, ms)));

  async function attempt(phoneNumberId: string, payload: object) {
    const response = await send(
      `https://graph.facebook.com/${options.graphVersion}/${phoneNumberId}/messages`,
      {
        method: 'POST',
        headers: {
          authorization: `Bearer ${options.accessToken}`,
          'content-type': 'application/json',
        },
        body: JSON.stringify({ messaging_product: 'whatsapp', ...payload }),
      },
    );
    if (response.ok) return;
    const data = (await response.json().catch(() => ({}))) as {
      error?: { code?: number; message?: string };
    };
    throw new WhatsAppApiError(
      response.status,
      data.error?.code,
      data.error?.message ?? response.statusText,
    );
  }

  async function post(phoneNumberId: string, payload: object) {
    for (let tries = 1; ; tries++) {
      try {
        return await attempt(phoneNumberId, payload);
      } catch (error) {
        const retryable = !(error instanceof WhatsAppApiError) || error.transient;
        if (!retryable || tries >= MAX_ATTEMPTS) throw error;
        await sleep(BASE_DELAY_MS * 2 ** (tries - 1) * (0.5 + Math.random() / 2));
      }
    }
  }

  return {
    sendText: (phoneNumberId, contact, body) =>
      post(phoneNumberId, {
        recipient_type: 'individual',
        ...recipient(contact),
        type: 'text',
        text: { preview_url: false, body: body.slice(0, MAX_BODY_LENGTH) },
      }),
    sendTemplate: (phoneNumberId, contact, { name, language, parameters }) =>
      post(phoneNumberId, {
        recipient_type: 'individual',
        ...recipient(contact),
        type: 'template',
        template: {
          name,
          language: { code: language },
          components: [
            { type: 'body', parameters: parameters.map((text) => ({ type: 'text', text })) },
          ],
        },
      }),
    markReadAndTyping: (phoneNumberId, messageId) =>
      post(phoneNumberId, {
        status: 'read',
        message_id: messageId,
        typing_indicator: { type: 'text' },
      }),
  };
}
