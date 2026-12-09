const DEMO_CLINIC_ID = '00000000-0000-4000-8000-000000000001';

export function loadConfig(env = process.env) {
  const databaseUrl = env.DATABASE_URL;
  if (!databaseUrl) throw new Error('DATABASE_URL is not set. Copy apps/api/.env.example to .env.');

  const dailyMessageLimit = Number(env.DEMO_DAILY_MESSAGE_LIMIT ?? 1000);
  if (!Number.isInteger(dailyMessageLimit) || dailyMessageLimit < 0) {
    throw new Error('DEMO_DAILY_MESSAGE_LIMIT must be a whole number.');
  }

  return {
    port: Number(env.PORT ?? 3001),
    databaseUrl,
    webOrigin: env.WEB_ORIGIN ?? 'http://localhost:3000',
    demoTenantId: env.DEMO_TENANT_ID ?? DEMO_CLINIC_ID,
    demoDailyMessageLimit: dailyMessageLimit,
  };
}
