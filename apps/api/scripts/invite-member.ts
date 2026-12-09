import { postgresBusiness } from '../src/adapters/postgres/business.ts';
import { connect } from '../src/adapters/postgres/database.ts';
import { supabaseAuth } from '../src/adapters/supabase-auth.ts';
import { loadConfig } from '../src/config.ts';

const [email, role = 'owner'] = process.argv.slice(2);
if (!email?.includes('@') || (role !== 'owner' && role !== 'staff')) {
  console.error('Usage: pnpm panel:invite <email> [owner|staff]');
  process.exit(1);
}

const config = loadConfig();
if (!config.supabase) {
  console.error('Set SUPABASE_URL and SUPABASE_SECRET_KEY in apps/api/.env first.');
  process.exit(1);
}

const userId = await supabaseAuth(config.supabase).findOrCreateUser(email);
const sql = connect(config.databaseUrl);
await postgresBusiness(sql).addMember(config.demoTenantId, userId, role);
await sql.end();

console.log(`${email} is now ${role} of the demo clinic. Sign in at ${config.webOrigin}/login.`);
