const DEMO_CLINIC_ID = '00000000-0000-4000-8000-000000000001';

export function loadConfig(env = process.env) {
  const databaseUrl = env.DATABASE_URL;
  if (!databaseUrl) throw new Error('DATABASE_URL is not set. Copy apps/api/.env.example to .env.');

  const dailyMessageLimit = Number(env.DEMO_DAILY_MESSAGE_LIMIT ?? 1000);
  if (!Number.isInteger(dailyMessageLimit) || dailyMessageLimit < 0) {
    throw new Error('DEMO_DAILY_MESSAGE_LIMIT must be a whole number.');
  }

  const { WHATSAPP_ACCESS_TOKEN, WHATSAPP_APP_SECRET, WHATSAPP_VERIFY_TOKEN } = env;
  const whatsapp =
    WHATSAPP_ACCESS_TOKEN && WHATSAPP_APP_SECRET && WHATSAPP_VERIFY_TOKEN
      ? {
          accessToken: WHATSAPP_ACCESS_TOKEN,
          appSecret: WHATSAPP_APP_SECRET,
          verifyToken: WHATSAPP_VERIFY_TOKEN,
          graphVersion: env.WHATSAPP_GRAPH_VERSION ?? 'v27.0',
          reminderTemplate: env.WHATSAPP_REMINDER_TEMPLATE || null,
          reminderLanguage: env.WHATSAPP_REMINDER_LANGUAGE || 'es',
        }
      : null;

  const supabase =
    env.SUPABASE_URL && env.SUPABASE_SECRET_KEY
      ? { url: env.SUPABASE_URL, secretKey: env.SUPABASE_SECRET_KEY }
      : null;

  const gemini = env.GEMINI_API_KEY
    ? { apiKey: env.GEMINI_API_KEY, model: env.GEMINI_MODEL || undefined }
    : null;

  return {
    port: Number(env.PORT ?? 3001),
    databaseUrl,
    webOrigin: env.WEB_ORIGIN ?? 'http://localhost:3000',
    clientIpHeader: env.CLIENT_IP_HEADER?.toLowerCase() || null,
    demoEnabled: env.NODE_ENV !== 'production' || gemini !== null,
    demoTenantId: env.DEMO_TENANT_ID ?? DEMO_CLINIC_ID,
    demoDailyMessageLimit: dailyMessageLimit,
    whatsapp,
    supabase,
    gemini,
  };
}
