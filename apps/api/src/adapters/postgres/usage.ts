import type { Sql } from './database.ts';

export function postgresUsage(sql: Sql) {
  return {
    async contactMessagesToday(tenantId: string): Promise<number> {
      const [row] = await sql<{ count: number }[]>`
        select count(*)::int as count
        from public.messages
        join public.tenants on tenants.id = messages.tenant_id
        where messages.tenant_id = ${tenantId}
          and messages.author = 'contact'
          and messages.created_at >=
            date_trunc('day', now() at time zone tenants.time_zone) at time zone tenants.time_zone
      `;
      return row?.count ?? 0;
    },
  };
}
