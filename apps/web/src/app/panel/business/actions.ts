'use server';

import type { PostgrestError } from '@supabase/supabase-js';
import { revalidatePath } from 'next/cache';
import { isDate, isTime } from '@/lib/dates';
import { requireMember } from '@/lib/member';
import { createClient } from '@/lib/supabase/server';
import type { FormState } from '../_components/action-form';

const SAVED: FormState = { success: 'Guardado.' };

function text(form: FormData, name: string) {
  return String(form.get(name) ?? '').trim();
}

function done(error: PostgrestError | null, messages: Record<string, string> = {}): FormState {
  if (error && messages[error.code]) return { error: messages[error.code] };
  if (error) throw error;
  revalidatePath('/panel/business');
  return SAVED;
}

async function client() {
  const [member, supabase] = await Promise.all([requireMember(), createClient()]);
  return { tenantId: member.tenant.id, supabase };
}

function readService(form: FormData) {
  const name = text(form, 'name');
  const duration = Number(text(form, 'duration'));
  const price = Number(text(form, 'price').replace(',', '.'));
  if (!name) return { error: 'Escribe el nombre del servicio.' };
  if (!Number.isInteger(duration) || duration < 5 || duration > 480) {
    return { error: 'La duración va de 5 a 480 minutos.' };
  }
  if (!Number.isFinite(price) || price < 0) return { error: 'Escribe un precio válido.' };
  return {
    values: {
      name,
      duration_minutes: duration,
      price_cents: Math.round(price * 100),
      active: form.get('active') !== null,
    },
  };
}

const SERVICE_EXISTS = { '23505': 'Ya existe un servicio con ese nombre.' };

export async function saveService(id: string | null, _: FormState, form: FormData) {
  const service = readService(form);
  if (service.error || !service.values) return { error: service.error };
  const { tenantId, supabase } = await client();
  const { error } = id
    ? await supabase.from('services').update(service.values).eq('id', id)
    : await supabase.from('services').insert({ ...service.values, tenant_id: tenantId });
  return done(error, SERVICE_EXISTS);
}

export async function deleteService(id: string) {
  const supabase = await createClient();
  const { error } = await supabase.from('services').delete().eq('id', id);
  if (error?.code === '23503') {
    await supabase.from('services').update({ active: false }).eq('id', id);
  } else if (error) {
    throw error;
  }
  revalidatePath('/panel/business');
}

export async function saveOpeningHours(id: string | null, _: FormState, form: FormData) {
  const weekday = Number(text(form, 'weekday'));
  const start = text(form, 'start');
  const end = text(form, 'end');
  if (!Number.isInteger(weekday) || weekday < 0 || weekday > 6) return { error: 'Elige un día.' };
  if (!isTime(start) || !isTime(end) || start >= end) {
    return { error: 'La hora de cierre debe ser después de la de apertura.' };
  }
  const values = { weekday, start_time: start, end_time: end };
  const { tenantId, supabase } = await client();
  const { error } = id
    ? await supabase.from('availability_rules').update(values).eq('id', id)
    : await supabase.from('availability_rules').insert({ ...values, tenant_id: tenantId });
  return done(error);
}

export async function saveClosedDays(id: string | null, _: FormState, form: FormData) {
  const startsOn = text(form, 'startsOn');
  const endsOn = text(form, 'endsOn') || startsOn;
  if (!isDate(startsOn) || !isDate(endsOn) || startsOn > endsOn) {
    return { error: 'Revisa las fechas: el último día no puede ser antes del primero.' };
  }
  const values = { starts_on: startsOn, ends_on: endsOn, reason: text(form, 'reason') };
  const { tenantId, supabase } = await client();
  const { error } = id
    ? await supabase.from('availability_exceptions').update(values).eq('id', id)
    : await supabase.from('availability_exceptions').insert({ ...values, tenant_id: tenantId });
  return done(error);
}

export async function saveKnowledgeItem(id: string | null, _: FormState, form: FormData) {
  const title = text(form, 'title');
  const content = text(form, 'content');
  if (!title || !content) return { error: 'Escribe el tema y la respuesta.' };
  const { tenantId, supabase } = await client();
  const { error } = id
    ? await supabase.from('knowledge_items').update({ title, content }).eq('id', id)
    : await supabase.from('knowledge_items').insert({ title, content, tenant_id: tenantId });
  return done(error);
}

const DELETABLE = ['availability_rules', 'availability_exceptions', 'knowledge_items'] as const;

export async function deleteRow(table: (typeof DELETABLE)[number], id: string) {
  if (!DELETABLE.includes(table)) throw new Error(`Cannot delete from ${table}.`);
  const supabase = await createClient();
  const { error } = await supabase.from(table).delete().eq('id', id);
  if (error) throw error;
  revalidatePath('/panel/business');
}
