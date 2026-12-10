import { connect } from '../src/adapters/postgres/database.ts';
import { parseCommand } from '../src/cli.ts';
import { loadConfig } from '../src/config.ts';

const config = loadConfig();
const { positionals, timeZone } = parseCommand(process.argv.slice(2), config.demoTenantId);
const name = positionals[0]?.trim();
if (!name) {
  console.error('Usage: pnpm tenant:create "<business name>" [--time-zone America/Guayaquil]');
  process.exit(1);
}

const sql = connect(config.databaseUrl);
const [tenant] = await sql<{ id: string }[]>`
  insert into public.tenants (name, time_zone) values (${name}, ${timeZone}) returning id
`;
await sql.end();

console.log(`Created ${name} (${timeZone}).`);
console.log(`Tenant id: ${tenant?.id}`);
console.log(
  'Next: pnpm whatsapp:link <phone_number_id> --tenant <id>, then pnpm panel:invite <email> owner --tenant <id>.',
);
