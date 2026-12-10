'use server';

import { revalidatePath } from 'next/cache';
import { requireMember } from '@/lib/member';
import { createClient } from '@/lib/supabase/server';
import type { FormState } from '../_components/action-form';

function text(form: FormData, name: string) {
  return String(form.get(name) ?? '').trim();
}

export async function saveSettings(_: FormState, form: FormData): Promise<FormState> {
  const member = await requireMember();
  if (member.role !== 'owner') return { error: 'Solo el dueño puede cambiar los ajustes.' };

  const name = text(form, 'name');
  const phoneNumberId = text(form, 'phoneNumberId');
  const minNotice = Number(text(form, 'minNotice'));
  if (!name) return { error: 'Escribe el nombre del negocio.' };
  if (!Number.isInteger(minNotice) || minNotice < 0 || minNotice > 10080) {
    return { error: 'La anticipación mínima va de 0 a 10080 minutos (7 días).' };
  }
  if (phoneNumberId && !/^\d{5,20}$/.test(phoneNumberId)) {
    return { error: 'El ID del número de WhatsApp solo tiene dígitos.' };
  }

  const supabase = await createClient();
  const { data, error } = await supabase
    .from('tenants')
    .update({
      name,
      personality_prompt: text(form, 'personality').slice(0, 2000),
      welcome_message: text(form, 'welcome').slice(0, 500),
      whatsapp_phone_number_id: phoneNumberId || null,
      min_notice_minutes: minNotice,
    })
    .eq('id', member.tenant.id)
    .select('id');
  if (error?.code === '23505')
    return { error: 'Ese número de WhatsApp ya está conectado a otro negocio.' };
  if (error) throw error;
  if (data.length === 0) return { error: 'No tienes permiso para cambiar los ajustes.' };

  revalidatePath('/panel', 'layout');
  return { success: 'Ajustes guardados.' };
}
