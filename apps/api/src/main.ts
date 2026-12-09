import { serve } from '@hono/node-server';
import { getConnInfo } from '@hono/node-server/conninfo';
import { createApp } from './app.ts';
import { loadConfig } from './config.ts';
import { createContainer } from './container.ts';
import { createRateLimiter } from './http/rate-limiter.ts';
import { cloudApiClient } from './whatsapp/cloud-api.ts';
import { createDispatcher } from './whatsapp/dispatcher.ts';
import { whatsappReplier } from './whatsapp/webhook.ts';

const MINUTE = 60_000;
const GROUPING_DELAY_MS = 3000;

const log = (message: string, details?: unknown) =>
  details === undefined ? console.error(message) : console.error(message, details);

const config = loadConfig();
const container = createContainer({ databaseUrl: config.databaseUrl });

function whatsapp(settings: NonNullable<typeof config.whatsapp>) {
  const dispatcher = createDispatcher({
    delayMs: GROUPING_DELAY_MS,
    run: whatsappReplier({
      client: cloudApiClient(settings),
      replyToContact: container.receptionist.replyToContact,
      log,
    }),
    onError: (error, job) => log(`Could not reply to ${job.contact} on WhatsApp.`, error),
  });
  return {
    appSecret: settings.appSecret,
    verifyToken: settings.verifyToken,
    tenantIdByPhoneNumberId: container.business.tenantIdByPhoneNumberId,
    recordIncomingMessage: container.receptionist.recordIncomingMessage,
    scheduleReply: dispatcher.schedule,
    log,
  };
}

if (!config.whatsapp) {
  console.warn('WhatsApp is off: set the WHATSAPP_* variables in apps/api/.env to turn it on.');
}

const app = createApp({
  webOrigin: config.webOrigin,
  demo: {
    tenantId: config.demoTenantId,
    dailyMessageLimit: config.demoDailyMessageLimit,
    handleIncomingMessage: container.receptionist.handleIncomingMessage,
    messagesToday: container.usage.contactMessagesToday,
    allow: createRateLimiter([
      { max: 10, windowMs: MINUTE },
      { max: 60, windowMs: 24 * 60 * MINUTE },
    ]),
    clientIp: (c) => getConnInfo(c).remote.address ?? 'unknown',
  },
  whatsapp: config.whatsapp && whatsapp(config.whatsapp),
});

serve({ fetch: app.fetch, port: config.port }, (info) => {
  console.log(`API listening on http://localhost:${info.port}`);
});
