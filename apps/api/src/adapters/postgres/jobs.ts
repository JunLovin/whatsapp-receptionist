import type { Sql } from './database.ts';

export interface DueReminder {
  appointmentId: string;
  tenantId: string;
  phoneNumberId: string;
  timeZone: string;
  phone: string;
  contactName: string | null;
  service: string;
  startsAt: Date;
}

export function postgresJobs(sql: Sql) {
  return {
    async cleanDemo(tenantId: string): Promise<number> {
      const [row] = await sql<{ deleted: number }[]>`
        select private.clean_demo(${tenantId}) as deleted
      `;
      return row?.deleted ?? 0;
    },

    async claimDueReminders(): Promise<DueReminder[]> {
      const rows = await sql<DueReminder[]>`
        update public.appointments as appointment
        set reminder_sent_at = now(), reminder_attempts = appointment.reminder_attempts + 1
        from public.contacts as contact, public.services as service, public.tenants as tenant
        where appointment.id in (
            select due.id
            from public.appointments as due
            join public.contacts as due_contact on due_contact.id = due.contact_id
            join public.tenants as due_tenant on due_tenant.id = due.tenant_id
            where due.status = 'booked'
              and due.reminder_sent_at is null
              and due.reminder_attempts < 3
              and due.starts_at > now()
              and due.starts_at <= now() + interval '24 hours'
              and due.created_at <= due.starts_at - interval '24 hours'
              and due_contact.phone not like 'demo:%'
              and due_tenant.active
              and due_tenant.whatsapp_phone_number_id is not null
            for update of due skip locked
          )
          and contact.id = appointment.contact_id
          and service.id = appointment.service_id
          and tenant.id = appointment.tenant_id
        returning
          appointment.id as "appointmentId",
          appointment.tenant_id as "tenantId",
          tenant.whatsapp_phone_number_id as "phoneNumberId",
          tenant.time_zone as "timeZone",
          contact.phone,
          contact.name as "contactName",
          service.name as service,
          appointment.starts_at as "startsAt"
      `;
      return [...rows];
    },

    async releaseReminder(appointmentId: string): Promise<void> {
      await sql`update public.appointments set reminder_sent_at = null where id = ${appointmentId}`;
    },
  };
}
