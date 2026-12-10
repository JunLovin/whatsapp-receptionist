import { parseArgs } from 'node:util';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function parseCommand(argv: string[], defaultTenantId: string) {
  const { values, positionals } = parseArgs({
    args: argv,
    allowPositionals: true,
    options: { tenant: { type: 'string' }, 'time-zone': { type: 'string' } },
  });
  const tenantId = values.tenant ?? defaultTenantId;
  if (!UUID.test(tenantId)) throw new Error(`--tenant must be a tenant id, got "${tenantId}".`);
  const timeZone = values['time-zone'] ?? 'America/Guayaquil';
  try {
    new Intl.DateTimeFormat('en', { timeZone });
  } catch {
    throw new Error(`Unknown time zone "${timeZone}". Use an IANA name such as America/Guayaquil.`);
  }
  return { positionals, tenantId, timeZone };
}
