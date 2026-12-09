'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { isDate, isTime, localToUtc, mondayOf } from '@/lib/dates';
import { requireMember } from '@/lib/member';
import { createClient } from '@/lib/supabase/server';

export interface AppointmentState {
  error?: string;
}

const TAKEN = 'Ese horario ya está ocupado. Elige otra hora.';

function field(form: FormData, name: string) {
  return String(form.get(name) ?? '').trim();
}

async function schedule(form: FormData) {
  const member = await requireMember();
  const supabase = await createClient();
  const date = field(form, 'date');
  const time = field(form, 'time');
  if (!isDate(date) || !isTime(time))
    return { error: 'Elige una fecha y una hora válidas.' } as const;

  const { data: service } = await supabase
    .from('services')
    .select('id, duration_minutes')
    .eq('id', field(form, 'serviceId'))
    .maybeSingle();
  if (!service) return { error: 'Elige un servicio.' } as const;

  const start = localToUtc(date, time, member.tenant.timeZone);
  const end = new Date(start.getTime() + service.duration_minutes * 60_000);
  return {
    member,
    supabase,
    date,
    values: { service_id: service.id, starts_at: start.toISOString(), ends_at: end.toISOString() },
  } as const;
}

async function contactId(form: FormData, tenantId: string): Promise<string | { error: string }> {
  const supabase = await createClient();
  const existing = field(form, 'contactId');
  if (existing && existing !== 'new') return existing;

  const name = field(form, 'name');
  const phone = field(form, 'phone').replace(/[\s()+-]/g, '');
  if (!name) return { error: 'Escribe el nombre del cliente.' };
  if (!/^\d{8,15}$/.test(phone)) {
    return { error: 'Escribe el teléfono con código de país, por ejemplo 593991234567.' };
  }
  const { data, error } = await supabase
    .from('contacts')
    .upsert({ tenant_id: tenantId, phone, name }, { onConflict: 'tenant_id,phone' })
    .select('id')
    .single();
  if (error) throw error;
  return data.id;
}

export async function createAppointment(
  _: AppointmentState,
  form: FormData,
): Promise<AppointmentState> {
  const scheduled = await schedule(form);
  if ('error' in scheduled) return { error: scheduled.error };
  const { member, supabase, date, values } = scheduled;

  const contact = await contactId(form, member.tenant.id);
  if (typeof contact !== 'string') return contact;

  const { error } = await supabase.from('appointments').insert({
    ...values,
    tenant_id: member.tenant.id,
    contact_id: contact,
    created_by: 'human',
  });
  if (error?.code === '23P01') return { error: TAKEN };
  if (error) throw error;

  revalidatePath('/panel/appointments');
  redirect(`/panel/appointments?week=${mondayOf(date)}`);
}

export async function updateAppointment(
  appointmentId: string,
  _: AppointmentState,
  form: FormData,
): Promise<AppointmentState> {
  const scheduled = await schedule(form);
  if ('error' in scheduled) return { error: scheduled.error };
  const { supabase, date, values } = scheduled;

  const { error } = await supabase
    .from('appointments')
    .update(values)
    .eq('id', appointmentId)
    .eq('status', 'booked');
  if (error?.code === '23P01') return { error: TAKEN };
  if (error) throw error;

  revalidatePath('/panel/appointments');
  redirect(`/panel/appointments?week=${mondayOf(date)}`);
}

export async function cancelAppointment(appointmentId: string, week: string) {
  const supabase = await createClient();
  const { error } = await supabase
    .from('appointments')
    .update({ status: 'cancelled' })
    .eq('id', appointmentId);
  if (error) throw error;
  revalidatePath('/panel/appointments');
  redirect(`/panel/appointments?week=${week}`);
}
