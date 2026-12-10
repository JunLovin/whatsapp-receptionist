import { NotFoundError } from '@receptionist/core';
import { Hono } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import { DEMO_CONTACT_PREFIX } from './demo.ts';

const MAX_TEXT_LENGTH = 4096;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const PANEL_ERRORS = {
  unauthorized: 'Tu sesión terminó. Vuelve a iniciar sesión.',
  notFound: 'No encontramos esa conversación.',
  invalid: 'Escribe un mensaje de hasta 4096 caracteres.',
  windowClosed:
    'Pasaron más de 24 horas desde el último mensaje del cliente; no se le puede escribir hasta que vuelva a escribir.',
  notConnected: 'WhatsApp no está conectado para este negocio.',
  failed: 'No se pudo enviar el mensaje. Inténtalo de nuevo.',
} as const;

class ReplyRefused extends Error {
  readonly reason: 'windowClosed' | 'notConnected';

  constructor(reason: 'windowClosed' | 'notConnected') {
    super(reason);
    this.reason = reason;
  }
}

interface Contact {
  phone: string;
  windowOpen: boolean;
}

export interface PanelDependencies {
  userId(accessToken: string): Promise<string | null>;
  tenantOfConversation(userId: string, conversationId: string): Promise<string | null>;
  replyAsHuman(
    tenantId: string,
    conversationId: string,
    text: string,
    deliver: (contact: Contact) => Promise<boolean>,
  ): Promise<void>;
  sendWhatsApp: ((tenantId: string, phone: string, text: string) => Promise<boolean>) | null;
  log(message: string, details?: unknown): void;
}

export function panelRoutes(deps: PanelDependencies) {
  return new Hono().post(
    '/conversations/:id/messages',
    bodyLimit({ maxSize: 32 * 1024, onError: (c) => c.json({ error: PANEL_ERRORS.invalid }, 413) }),
    async (c) => {
      const token = c.req.header('authorization')?.match(/^Bearer (.+)$/)?.[1];
      const userId = token ? await deps.userId(token) : null;
      if (!userId) return c.json({ error: PANEL_ERRORS.unauthorized }, 401);

      const conversationId = c.req.param('id');
      const tenantId = UUID.test(conversationId)
        ? await deps.tenantOfConversation(userId, conversationId)
        : null;
      if (!tenantId) return c.json({ error: PANEL_ERRORS.notFound }, 404);

      const body = (await c.req.json().catch(() => null)) as { text?: unknown } | null;
      const text = typeof body?.text === 'string' ? body.text.trim() : '';
      if (!text || text.length > MAX_TEXT_LENGTH) {
        return c.json({ error: PANEL_ERRORS.invalid }, 400);
      }

      try {
        await deps.replyAsHuman(tenantId, conversationId, text, async ({ phone, windowOpen }) => {
          if (phone.startsWith(DEMO_CONTACT_PREFIX)) return false;
          if (!windowOpen) throw new ReplyRefused('windowClosed');
          const sent = await deps.sendWhatsApp?.(tenantId, phone, text);
          if (!sent) throw new ReplyRefused('notConnected');
          return true;
        });
        return c.json({ sent: true }, 201);
      } catch (error) {
        if (error instanceof ReplyRefused)
          return c.json({ error: PANEL_ERRORS[error.reason] }, 409);
        if (error instanceof NotFoundError) return c.json({ error: PANEL_ERRORS.notFound }, 404);
        deps.log('A reply from the panel failed.', error);
        return c.json({ error: PANEL_ERRORS.failed }, 502);
      }
    },
  );
}
