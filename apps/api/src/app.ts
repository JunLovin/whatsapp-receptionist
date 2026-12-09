import { Hono } from 'hono';
import { cors } from 'hono/cors';
import { type DemoDependencies, demoRoutes } from './http/demo.ts';
import { type WhatsAppDependencies, whatsappRoutes } from './whatsapp/webhook.ts';

export interface AppDependencies {
  webOrigin: string;
  demo: DemoDependencies;
  whatsapp?: WhatsAppDependencies | null;
}

export function createApp({ webOrigin, demo, whatsapp }: AppDependencies) {
  const app = new Hono()
    .get('/health', (c) => c.json({ status: 'ok' }))
    .use('/demo/*', cors({ origin: webOrigin, allowMethods: ['POST'] }))
    .route('/demo', demoRoutes(demo));
  if (whatsapp) app.route('/webhooks/whatsapp', whatsappRoutes(whatsapp));
  return app;
}
