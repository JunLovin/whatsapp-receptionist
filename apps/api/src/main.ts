import { serve } from '@hono/node-server';
import { getConnInfo } from '@hono/node-server/conninfo';
import { createApp } from './app.ts';
import { loadConfig } from './config.ts';
import { createReceptionist } from './container.ts';
import { createRateLimiter } from './http/rate-limiter.ts';

const MINUTE = 60_000;

const config = loadConfig();
const receptionist = createReceptionist({ databaseUrl: config.databaseUrl });

const app = createApp({
  webOrigin: config.webOrigin,
  demo: {
    tenantId: config.demoTenantId,
    dailyMessageLimit: config.demoDailyMessageLimit,
    handleIncomingMessage: receptionist.handleIncomingMessage,
    messagesToday: receptionist.usage.contactMessagesToday,
    allow: createRateLimiter([
      { max: 10, windowMs: MINUTE },
      { max: 60, windowMs: 24 * 60 * MINUTE },
    ]),
    clientIp: (c) => getConnInfo(c).remote.address ?? 'unknown',
  },
});

serve({ fetch: app.fetch, port: config.port }, (info) => {
  console.log(`API listening on http://localhost:${info.port}`);
});
