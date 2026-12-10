import type { Context } from 'hono';

export function clientIp(header: string | null, socketAddress: (c: Context) => string | undefined) {
  return (c: Context) =>
    (header && c.req.header(header)?.split(',')[0]?.trim()) || socketAddress(c) || 'unknown';
}
