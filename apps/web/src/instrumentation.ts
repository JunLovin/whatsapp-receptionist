import * as Sentry from '@sentry/nextjs';
import { sentryOptions } from './lib/sentry';

export function register() {
  const dsn = process.env.NEXT_PUBLIC_SENTRY_DSN;
  if (dsn) Sentry.init({ dsn, ...sentryOptions });
}

export const onRequestError = Sentry.captureRequestError;
