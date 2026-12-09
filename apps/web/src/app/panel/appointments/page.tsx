import type { Metadata } from 'next';
import Link from 'next/link';
import { addDays, isDate, localParts, localToUtc, mondayOf } from '@/lib/dates';
import { contactLabel, formatTime } from '@/lib/format';
import { requireMember } from '@/lib/member';
import { createClient } from '@/lib/supabase/server';
import { buttonClass, PageHeader } from '../_components/ui';
import { cancelAppointment, createAppointment, updateAppointment } from './actions';
import { AppointmentForm } from './appointment-form';

export const metadata: Metadata = { title: 'Citas' };

const dayName = new Intl.DateTimeFormat('es-EC', {
  timeZone: 'UTC',
  weekday: 'long',
  day: 'numeric',
  month: 'short',
});

export default async function AppointmentsPage({ searchParams }: PageProps<'/panel/appointments'>) {
  const member = await requireMember();
  const params = await searchParams;
  const { timeZone } = member.tenant;
  const today = localParts(new Date(), timeZone).date;
  const week = mondayOf(
    typeof params.week === 'string' && isDate(params.week) ? params.week : today,
  );
  const days = Array.from({ length: 7 }, (_, offset) => addDays(week, offset));
  const editing = typeof params.edit === 'string' ? params.edit : undefined;
  const weekHref = `/panel/appointments?week=${week}`;

  const supabase = await createClient();
  const [{ data: appointments }, { data: services }, { data: contacts }] = await Promise.all([
    supabase
      .from('appointments')
      .select(
        'id, starts_at, ends_at, status, created_by, service_id, services(name), contacts(phone, name)',
      )
      .gte('starts_at', localToUtc(week, '00:00', timeZone).toISOString())
      .lt('starts_at', localToUtc(addDays(week, 7), '00:00', timeZone).toISOString())
      .neq('status', 'cancelled')
      .order('starts_at'),
    supabase.from('services').select('id, name, duration_minutes').eq('active', true).order('name'),
    params.new === '1'
      ? supabase.from('contacts').select('id, phone, name').order('name').limit(500)
      : Promise.resolve({ data: null }),
  ]);

  const serviceOptions = (services ?? []).map((s) => ({
    id: s.id,
    label: `${s.name} (${s.duration_minutes} min)`,
  }));
  const editingAppointment = appointments?.find((a) => a.id === editing && a.status === 'booked');

  return (
    <>
      <PageHeader
        title="Citas"
        description="Las que agenda el bot y las que agregas tú."
        action={
          <Link href={`${weekHref}&new=1`} className={buttonClass.primary}>
            Nueva cita
          </Link>
        }
      />

      {params.new === '1' && (
        <AppointmentForm
          action={createAppointment}
          title="Nueva cita"
          cancelHref={weekHref}
          services={serviceOptions}
          contacts={(contacts ?? [])
            .filter((c) => !c.phone.startsWith('demo:'))
            .map((c) => ({ id: c.id, label: contactLabel(c.phone, c.name) }))}
          initial={{
            serviceId: '',
            date: week === mondayOf(today) ? today : week,
            time: '09:00',
            contactLabel: '',
          }}
        />
      )}
      {editingAppointment && (
        <AppointmentForm
          key={editingAppointment.id}
          action={updateAppointment.bind(null, editingAppointment.id)}
          title="Cambiar cita"
          cancelHref={weekHref}
          services={serviceOptions}
          initial={{
            serviceId: editingAppointment.service_id,
            ...localParts(editingAppointment.starts_at, timeZone),
            contactLabel: editingAppointment.contacts
              ? contactLabel(editingAppointment.contacts.phone, editingAppointment.contacts.name)
              : '',
          }}
        />
      )}

      <nav aria-label="Semana" className="mb-4 flex items-center justify-between gap-2">
        <Link
          href={`/panel/appointments?week=${addDays(week, -7)}`}
          className={buttonClass.secondary}
        >
          ← <span className="sr-only sm:not-sr-only">Semana anterior</span>
        </Link>
        <p className="text-sm font-medium">
          Semana del {dayName.format(new Date(`${week}T00:00:00Z`))}
        </p>
        <Link
          href={`/panel/appointments?week=${addDays(week, 7)}`}
          className={buttonClass.secondary}
        >
          <span className="sr-only sm:not-sr-only">Semana siguiente</span> →
        </Link>
      </nav>

      <ol className="grid gap-3 sm:grid-cols-2 xl:grid-cols-7 xl:gap-2">
        {days.map((day) => {
          const items = (appointments ?? []).filter(
            (a) => localParts(a.starts_at, timeZone).date === day,
          );
          return (
            <li
              key={day}
              className={`rounded-xl bg-white p-3 shadow-sm ring-1 xl:min-h-40 ${
                day === today ? 'ring-emerald-500' : 'ring-stone-200'
              }`}
            >
              <h2 className="mb-2 text-sm font-semibold first-letter:uppercase">
                {dayName.format(new Date(`${day}T00:00:00Z`))}
              </h2>
              {items.length === 0 ? (
                <p className="text-xs text-stone-400">Sin citas</p>
              ) : (
                <ul className="flex flex-col gap-2">
                  {items.map((a) => (
                    <li
                      key={a.id}
                      className="rounded-lg bg-emerald-50 p-2 text-sm ring-1 ring-emerald-100"
                    >
                      <p className="font-medium">
                        {formatTime(a.starts_at, timeZone)}–{formatTime(a.ends_at, timeZone)}
                      </p>
                      <p className="truncate">{a.services?.name}</p>
                      <p className="truncate text-xs text-stone-600">
                        {a.contacts ? contactLabel(a.contacts.phone, a.contacts.name) : ''}
                        {a.created_by === 'bot' ? ' · por el bot' : ''}
                      </p>
                      {a.status === 'booked' ? (
                        <div className="mt-2 flex gap-3 text-xs">
                          <Link
                            href={`${weekHref}&edit=${a.id}`}
                            className="font-medium text-emerald-800 hover:underline"
                          >
                            Cambiar
                          </Link>
                          <form action={cancelAppointment.bind(null, a.id, week)}>
                            <button
                              type="submit"
                              className="font-medium text-red-700 hover:underline"
                            >
                              Cancelar cita
                            </button>
                          </form>
                        </div>
                      ) : (
                        <p className="mt-1 text-xs text-stone-500">
                          {a.status === 'completed' ? 'Atendida' : 'No asistió'}
                        </p>
                      )}
                    </li>
                  ))}
                </ul>
              )}
            </li>
          );
        })}
      </ol>
    </>
  );
}
