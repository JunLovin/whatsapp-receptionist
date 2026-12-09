import type { Business, KnowledgeItem, OpeningHours, Service, Tenant } from '@receptionist/core';
import { type Sql, toDomainError } from './database.ts';

export function postgresBusiness(sql: Sql) {
  return {
    async tenantIdByPhoneNumberId(phoneNumberId: string): Promise<string | null> {
      const [tenant] = await sql<{ id: string }[]>`
        select id from public.tenants where whatsapp_phone_number_id = ${phoneNumberId} and active
      `;
      return tenant?.id ?? null;
    },

    async tenant(tenantId) {
      const [tenant] = await sql<Tenant[]>`
        select id, name, time_zone, ai_model as model, personality_prompt as personality,
          welcome_message
        from public.tenants
        where id = ${tenantId} and active
      `.catch(toDomainError);
      return tenant ?? null;
    },

    async search(tenantId, query) {
      const [matches, services, openingHours] = await Promise.all([
        sql<KnowledgeItem[]>`
          select title, content from private.search_knowledge(${tenantId}, ${query})
        `,
        sql<Service[]>`
          select id, name, duration_minutes, price_cents
          from public.services
          where tenant_id = ${tenantId} and active
          order by name
        `,
        sql<OpeningHours[]>`
          select weekday, to_char(start_time, 'HH24:MI') as opens, to_char(end_time, 'HH24:MI') as closes
          from public.availability_rules
          where tenant_id = ${tenantId}
          order by weekday, start_time
        `,
      ]).catch(toDomainError);
      return { matches: [...matches], services: [...services], openingHours: [...openingHours] };
    },
  } satisfies Business & Record<string, unknown>;
}
