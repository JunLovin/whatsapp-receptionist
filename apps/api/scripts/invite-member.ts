import { postgresBusiness } from '../src/adapters/postgres/business.ts';
import { connect } from '../src/adapters/postgres/database.ts';
import { supabaseAuth } from '../src/adapters/supabase-auth.ts';
import { parseCommand } from '../src/cli.ts';
import { loadConfig } from '../src/config.ts';

const config = loadConfig();
const { positionals, tenantId } = parseCommand(process.argv.slice(2), config.demoTenantId);
const [email, role = 'owner'] = positionals;
if (!email?.includes('@') || (role !== 'owner' && role !== 'staff')) {
  console.error('Usage: pnpm panel:invite <email> [owner|staff] [--tenant <id>]');
  process.exit(1);
}

if (!config.supabase) {
  console.error('Set SUPABASE_URL and SUPABASE_SECRET_KEY in apps/api/.env first.');
  process.exit(1);
}

const sql = connect(config.databaseUrl);
const [tenant] = await sql<
  { name: string }[]
>`select name from public.tenants where id = ${tenantId}`;
if (!tenant) {
  console.error(`No tenant with id ${tenantId}.`);
  await sql.end();
  process.exit(1);
}

const userId = await supabaseAuth(config.supabase).findOrCreateUser(email);
await postgresBusiness(sql).addMember(tenantId, userId, role);
await sql.end();

console.log(`${email} is now ${role} of ${tenant.name}. Sign in at ${config.webOrigin}/login.`);
