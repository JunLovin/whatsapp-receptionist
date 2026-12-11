import { Hono } from 'hono';
import { cors } from 'hono/cors';
import { type DemoDependencies, demoRoutes } from './http/demo.ts';
import { type PanelDependencies, panelRoutes } from './http/panel.ts';
import { type WhatsAppDependencies, whatsappRoutes } from './whatsapp/webhook.ts';

export interface AppDependencies {
  webOrigin: string;
  demo?: DemoDependencies | null;
  whatsapp?: WhatsAppDependencies | null;
  panel?: PanelDependencies | null;
}

export function createApp({ webOrigin, demo, whatsapp, panel }: AppDependencies) {
  const app = new Hono().get('/health', (c) => c.json({ status: 'ok' }));
  if (demo) {
    app
      .use('/demo/*', cors({ origin: webOrigin, allowMethods: ['POST'] }))
      .route('/demo', demoRoutes(demo));
  }
  if (whatsapp) app.route('/webhooks/whatsapp', whatsappRoutes(whatsapp));
  if (panel) {
    app
      .use(
        '/panel/*',
        cors({
          origin: webOrigin,
          allowMethods: ['POST'],
          allowHeaders: ['authorization', 'content-type'],
        }),
      )
      .route('/panel', panelRoutes(panel));
  }
  return app;
}
