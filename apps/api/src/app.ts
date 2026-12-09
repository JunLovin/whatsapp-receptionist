import { Hono } from 'hono';
import { cors } from 'hono/cors';
import { type DemoDependencies, demoRoutes } from './http/demo.ts';

export interface AppDependencies {
  webOrigin: string;
  demo: DemoDependencies;
}

export function createApp({ webOrigin, demo }: AppDependencies) {
  return new Hono()
    .get('/health', (c) => c.json({ status: 'ok' }))
    .use('/demo/*', cors({ origin: webOrigin, allowMethods: ['POST'] }))
    .route('/demo', demoRoutes(demo));
}
