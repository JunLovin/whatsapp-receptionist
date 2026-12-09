import type { HandledMessage, IncomingMessage } from '@receptionist/core';
import { type Context, Hono } from 'hono';
import { bodyLimit } from 'hono/body-limit';

const MAX_TEXT_LENGTH = 500;

export const DEMO_CONTACT_PREFIX = 'demo:';
const MAX_BODY_BYTES = 2048;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const DEMO_ERRORS = {
  invalid: 'Mensaje no válido.',
  tooFast: 'Estás enviando mensajes muy rápido. Espera un momento.',
  dailyLimit: 'La demo alcanzó su límite de hoy, vuelve mañana.',
  unavailable: 'El asistente no está disponible en este momento.',
} as const;

export interface DemoDependencies {
  tenantId: string;
  dailyMessageLimit: number;
  handleIncomingMessage(tenantId: string, message: IncomingMessage): Promise<HandledMessage>;
  messagesToday(tenantId: string): Promise<number>;
  allow(clientIp: string): boolean;
  clientIp(c: Context): string;
}

export function demoRoutes(deps: DemoDependencies) {
  return new Hono().post(
    '/messages',
    bodyLimit({
      maxSize: MAX_BODY_BYTES,
      onError: (c) => c.json({ error: DEMO_ERRORS.invalid }, 413),
    }),
    async (c) => {
      const input = parse(await c.req.json().catch(() => null));
      if (!input) return c.json({ error: DEMO_ERRORS.invalid }, 400);
      if (!deps.allow(deps.clientIp(c))) return c.json({ error: DEMO_ERRORS.tooFast }, 429);

      try {
        if ((await deps.messagesToday(deps.tenantId)) >= deps.dailyMessageLimit) {
          return c.json({ error: DEMO_ERRORS.dailyLimit }, 429);
        }
        const result = await deps.handleIncomingMessage(deps.tenantId, {
          phone: DEMO_CONTACT_PREFIX + input.sessionId,
          text: input.text,
        });
        return c.json(result);
      } catch (error) {
        console.error('Demo message failed', error);
        return c.json({ error: DEMO_ERRORS.unavailable }, 503);
      }
    },
  );
}

function parse(body: unknown): { sessionId: string; text: string } | null {
  if (typeof body !== 'object' || body === null) return null;
  const { sessionId, text } = body as Record<string, unknown>;
  if (typeof sessionId !== 'string' || !UUID.test(sessionId) || typeof text !== 'string') {
    return null;
  }
  const trimmed = text.trim();
  if (trimmed === '' || trimmed.length > MAX_TEXT_LENGTH) return null;
  return { sessionId: sessionId.toLowerCase(), text: trimmed };
}
