import { createHmac, timingSafeEqual } from 'node:crypto';
import type { HandledMessage, IncomingMessage, ReplyOptions } from '@receptionist/core';
import { Hono } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import { BSUID_PREFIX, type WhatsAppClient } from './cloud-api.ts';
import type { ReplyJob } from './dispatcher.ts';

const MAX_BODY_BYTES = 3 * 1024 * 1024;

interface WebhookMessage {
  id: string;
  from?: string;
  from_user_id?: string;
  type: string;
  text?: { body: string };
  button?: { text: string };
}

interface ChangeValue {
  metadata?: { phone_number_id?: string };
  messages?: WebhookMessage[];
  statuses?: { id: string; status: string; errors?: unknown[] }[];
}

interface WebhookPayload {
  entry?: { changes?: { value?: ChangeValue }[] }[];
}

export interface WhatsAppDependencies {
  appSecret: string;
  verifyToken: string;
  tenantIdByPhoneNumberId(phoneNumberId: string): Promise<string | null>;
  recordIncomingMessage(tenantId: string, message: IncomingMessage): Promise<{ recorded: boolean }>;
  scheduleReply(job: ReplyJob): void;
  log(message: string, details?: unknown): void;
}

export function whatsappRoutes(deps: WhatsAppDependencies) {
  return new Hono()
    .get('/', (c) => {
      const ok =
        c.req.query('hub.mode') === 'subscribe' &&
        c.req.query('hub.verify_token') === deps.verifyToken;
      return ok ? c.text(c.req.query('hub.challenge') ?? '') : c.text('Forbidden', 403);
    })
    .post('/', bodyLimit({ maxSize: MAX_BODY_BYTES }), async (c) => {
      const raw = Buffer.from(await c.req.arrayBuffer());
      if (!validSignature(raw, c.req.header('x-hub-signature-256'), deps.appSecret)) {
        return c.text('Invalid signature', 401);
      }

      let payload: WebhookPayload;
      try {
        payload = JSON.parse(raw.toString('utf8'));
      } catch {
        return c.text('Invalid payload', 400);
      }

      try {
        for (const value of (payload.entry ?? []).flatMap((e) => e.changes ?? [])) {
          await handleChange(deps, value.value ?? {});
        }
      } catch (error) {
        deps.log('Could not record a WhatsApp webhook; Meta will retry it.', error);
        return c.text('Retry later', 500);
      }
      return c.text('OK');
    });
}

async function handleChange(deps: WhatsAppDependencies, value: ChangeValue) {
  for (const status of value.statuses ?? []) {
    if (status.status === 'failed') deps.log('WhatsApp could not deliver a message.', status);
  }

  const phoneNumberId = value.metadata?.phone_number_id;
  if (!phoneNumberId || !value.messages?.length) return;
  const tenantId = await deps.tenantIdByPhoneNumberId(phoneNumberId);
  if (!tenantId) {
    deps.log(`No tenant uses the WhatsApp number ${phoneNumberId}.`);
    return;
  }

  for (const message of value.messages) {
    const contact = message.from ?? (message.from_user_id && BSUID_PREFIX + message.from_user_id);
    if (!contact) continue;
    const text =
      message.type === 'text'
        ? (message.text?.body ?? '')
        : message.type === 'button'
          ? (message.button?.text ?? '')
          : `[${message.type}]`;
    const { recorded } = await deps.recordIncomingMessage(tenantId, {
      phone: contact,
      text,
      externalId: message.id,
    });
    if (recorded) deps.scheduleReply({ tenantId, phoneNumberId, contact, messageId: message.id });
  }
}

function validSignature(body: Buffer, header: string | undefined, secret: string) {
  if (!header?.startsWith('sha256=')) return false;
  const expected = createHmac('sha256', secret).update(body).digest();
  const received = Buffer.from(header.slice('sha256='.length), 'hex');
  return received.length === expected.length && timingSafeEqual(received, expected);
}

export interface ReplierDependencies {
  client: WhatsAppClient;
  replyToContact(tenantId: string, phone: string, options: ReplyOptions): Promise<HandledMessage>;
  log(message: string, details?: unknown): void;
}

export function whatsappReplier({ client, replyToContact, log }: ReplierDependencies) {
  return async (job: ReplyJob) => {
    await client
      .markReadAndTyping(job.phoneNumberId, job.messageId)
      .catch((error) => log('Could not show the typing indicator.', error));
    const { reply } = await replyToContact(job.tenantId, job.contact, { category: 'service' });
    if (reply) await client.sendText(job.phoneNumberId, job.contact, reply);
  };
}
