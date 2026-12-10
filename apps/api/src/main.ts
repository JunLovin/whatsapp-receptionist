import { serve } from '@hono/node-server';
import { getConnInfo } from '@hono/node-server/conninfo';
import { supabaseAuth } from './adapters/supabase-auth.ts';
import { createApp } from './app.ts';
import { loadConfig } from './config.ts';
import { createContainer } from './container.ts';
import { createRateLimiter } from './http/rate-limiter.ts';
import { jobDependencies, runJobs, startJobs } from './jobs.ts';
import { cloudApiClient } from './whatsapp/cloud-api.ts';
import { createDispatcher } from './whatsapp/dispatcher.ts';
import { whatsappReplier } from './whatsapp/webhook.ts';

const MINUTE = 60_000;
const GROUPING_DELAY_MS = 3000;
const JOBS_EVERY_MS = 5 * MINUTE;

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

function panel(settings: NonNullable<typeof config.supabase>) {
  const whatsappClient = config.whatsapp && cloudApiClient(config.whatsapp);
  return {
    userId: supabaseAuth(settings).userId,
    tenantOfConversation: container.business.tenantOfConversation,
    replyAsHuman: container.receptionist.replyAsHuman,
    sendWhatsApp:
      whatsappClient &&
      (async (tenantId: string, phone: string, text: string) => {
        const phoneNumberId = await container.business.phoneNumberIdOf(tenantId);
        if (!phoneNumberId) return false;
        await whatsappClient.sendText(phoneNumberId, phone, text);
        return true;
      }),
    log,
  };
}

if (!config.supabase) {
  console.warn('Panel replies are off: set SUPABASE_URL and SUPABASE_SECRET_KEY in apps/api/.env.');
}
if (!config.whatsapp) {
  console.warn('WhatsApp is off: set the WHATSAPP_* variables in apps/api/.env to turn it on.');
} else if (!config.whatsapp.reminderTemplate) {
  console.warn('Reminders are off: set WHATSAPP_REMINDER_TEMPLATE in apps/api/.env.');
}

const jobs = jobDependencies(config, container, log);
startJobs(() => runJobs(jobs), JOBS_EVERY_MS);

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
  panel: config.supabase && panel(config.supabase),
});

serve({ fetch: app.fetch, port: config.port }, (info) => {
  console.log(`API listening on http://localhost:${info.port}`);
});
