import { type Appointment, type Appointments, NotFoundError } from '@receptionist/core';
import { type Sql, toDomainError } from './database.ts';

const LOCAL_START = `'YYYY-MM-DD"T"HH24:MI'`;

export function postgresAppointments(sql: Sql): Appointments {
  return {
    async availableSlots(tenantId, serviceId, from, to) {
      const slots = await sql<{ start: string }[]>`
        select to_char(local_start, ${sql.unsafe(LOCAL_START)}) as start
        from private.available_slots(${tenantId}, ${serviceId}, ${from}, ${to})
      `.catch(toDomainError);
      return slots.map((slot) => slot.start);
    },

    async book(owner, serviceId, start) {
      const [row] = await sql<{ id: string }[]>`
        select private.book_appointment(
          ${owner.tenantId}, ${owner.contactId}, ${serviceId}, ${start}, 'bot'
        ) as id
      `.catch(toDomainError);
      if (!row) throw new NotFoundError('The appointment was not created.');
      return row.id;
    },

    async listUpcoming(owner) {
      const appointments = await sql<Appointment[]>`
        select
          appointment.id,
          service.name as service,
          to_char(appointment.starts_at at time zone tenant.time_zone, ${sql.unsafe(LOCAL_START)}) as start
        from public.appointments as appointment
        join public.services as service
          on service.tenant_id = appointment.tenant_id and service.id = appointment.service_id
        join public.tenants as tenant on tenant.id = appointment.tenant_id
        where appointment.tenant_id = ${owner.tenantId}
          and appointment.contact_id = ${owner.contactId}
          and appointment.status = 'booked'
          and appointment.starts_at > now()
        order by appointment.starts_at
      `.catch(toDomainError);
      return [...appointments];
    },

    async reschedule(owner, appointmentId, start) {
      await sql`
        select private.reschedule_appointment(
          ${owner.tenantId}, ${owner.contactId}, ${appointmentId}, ${start}
        )
      `.catch(toDomainError);
    },

    async cancel(owner, appointmentId) {
      const cancelled = await sql`
        update public.appointments
        set status = 'cancelled'
        where id = ${appointmentId}
          and tenant_id = ${owner.tenantId}
          and contact_id = ${owner.contactId}
          and status = 'booked'
          and starts_at > now()
        returning id
      `.catch(toDomainError);
      if (cancelled.count === 0) throw new NotFoundError(`Appointment ${appointmentId} not found.`);
    },
  };
}
