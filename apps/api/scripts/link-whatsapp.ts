import { connect } from '../src/adapters/postgres/database.ts';
import { parseCommand } from '../src/cli.ts';
import { loadConfig } from '../src/config.ts';

const config = loadConfig();
const { positionals, tenantId } = parseCommand(process.argv.slice(2), config.demoTenantId);
const phoneNumberId = positionals[0];
if (!phoneNumberId || !/^\d+$/.test(phoneNumberId)) {
  console.error('Usage: pnpm whatsapp:link <phone_number_id> [--tenant <id>]');
  process.exit(1);
}

const sql = connect(config.databaseUrl);
const [tenant] = await sql<{ name: string }[]>`
  update public.tenants set whatsapp_phone_number_id = ${phoneNumberId}
  where id = ${tenantId}
  returning name
`;
await sql.end();

if (!tenant) {
  console.error(`No tenant with id ${tenantId}.`);
  process.exit(1);
}
console.log(`${tenant.name} now answers on WhatsApp number ${phoneNumberId}.`);
