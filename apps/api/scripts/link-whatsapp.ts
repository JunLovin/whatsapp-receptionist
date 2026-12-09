import { connect } from '../src/adapters/postgres/database.ts';
import { loadConfig } from '../src/config.ts';

const phoneNumberId = process.argv[2];
if (!phoneNumberId || !/^\d+$/.test(phoneNumberId)) {
  console.error('Usage: pnpm whatsapp:link <phone_number_id>');
  process.exit(1);
}

const config = loadConfig();
const sql = connect(config.databaseUrl);
const [tenant] = await sql<{ name: string }[]>`
  update public.tenants set whatsapp_phone_number_id = ${phoneNumberId}
  where id = ${config.demoTenantId}
  returning name
`;
await sql.end();

if (!tenant) {
  console.error(`No tenant with id ${config.demoTenantId}. Run pnpm db:start first.`);
  process.exit(1);
}
console.log(`${tenant.name} now answers on WhatsApp number ${phoneNumberId}.`);
