import { serve } from '@hono/node-server';
import { getConnInfo } from '@hono/node-server/conninfo';
import * as Sentry from '@sentry/node';
import { supabaseAuth } from './adapters/supabase-auth.ts';
import { createApp } from './app.ts';
import { loadConfig } from './config.ts';
import { createContainer } from './container.ts';
import { clientIp } from './http/client-ip.ts';
import { createRateLimiter } from './http/rate-limiter.ts';
import { jobDependencies, runJobs, startJobs } from './jobs.ts';
import { createLog } from './log.ts';
import { cloudApiClient } from './whatsapp/cloud-api.ts';
import { createDispatcher } from './whatsapp/dispatcher.ts';
import { whatsappReplier } from './whatsapp/webhook.ts';

const MINUTE = 60_000;
const GROUPING_DELAY_MS = 3000;
const JOBS_EVERY_MS = 5 * MINUTE;
const SHUTDOWN_WAIT_MS = 20_000;

const log = createLog({
  exception: (error) => Sentry.captureException(error),
  message: (message) => Sentry.captureMessage(message, 'error'),
});

const config = loadConfig();
const container = createContainer({ databaseUrl: config.databaseUrl, gemini: config.gemini });

const dispatcher =
  config.whatsapp &&
  createDispatcher({
    delayMs: GROUPING_DELAY_MS,
    run: whatsappReplier({
      client: cloudApiClient(config.whatsapp),
      replyToContact: container.receptionist.replyToContact,
      log,
    }),
    onError: (error, job) => log(`Could not reply to ${job.contact} on WhatsApp.`, error),
  });

function whatsapp(
  settings: NonNullable<typeof config.whatsapp>,
  dispatcher: ReturnType<typeof createDispatcher>,
) {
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
const stopJobs = startJobs(() => runJobs(jobs), JOBS_EVERY_MS);

const app = createApp({
  webOrigin: config.webOrigin,
  demo: config.demoEnabled
    ? {
        tenantId: config.demoTenantId,
        dailyMessageLimit: config.demoDailyMessageLimit,
        handleIncomingMessage: container.demoReceptionist.handleIncomingMessage,
        messagesToday: container.usage.contactMessagesToday,
        allow: createRateLimiter([
          { max: 10, windowMs: MINUTE },
          { max: 60, windowMs: 24 * 60 * MINUTE },
        ]),
        clientIp: clientIp(config.clientIpHeader, (c) => getConnInfo(c).remote.address),
      }
    : null,
  whatsapp: config.whatsapp && dispatcher && whatsapp(config.whatsapp, dispatcher),
  panel: config.supabase && panel(config.supabase),
});

const server = serve({ fetch: app.fetch, port: config.port }, (info) => {
  console.log(`API listening on http://localhost:${info.port}`);
});

let stopping = false;
async function shutdown(signal: string) {
  if (stopping) return;
  stopping = true;
  console.log(`${signal}: finishing pending replies, then exiting.`);
  stopJobs();
  server.close();
  await Promise.race([
    dispatcher?.drain(),
    new Promise((resolve) => setTimeout(resolve, SHUTDOWN_WAIT_MS)),
  ]);
  await Promise.all([container.close(), Sentry.flush(2000)]);
  console.log('Stopped.');
  process.exit(0);
}

process.on('SIGTERM', () => void shutdown('SIGTERM'));
process.on('SIGINT', () => void shutdown('SIGINT'));
