import type { Metadata } from 'next';
import { requireMember } from '@/lib/member';
import { createClient } from '@/lib/supabase/server';
import { ActionForm } from '../_components/action-form';
import { Card, Field, inputClass, PageHeader } from '../_components/ui';
import { saveSettings } from './actions';

export const metadata: Metadata = { title: 'Ajustes' };

export default async function SettingsPage() {
  const member = await requireMember();
  const supabase = await createClient();
  const { data: tenant } = await supabase
    .from('tenants')
    .select(
      'name, personality_prompt, welcome_message, whatsapp_phone_number_id, min_notice_minutes',
    )
    .eq('id', member.tenant.id)
    .single();
  const isOwner = member.role === 'owner';

  return (
    <>
      <PageHeader title="Ajustes" description="Cómo se presenta y habla tu recepcionista." />
      {!isOwner && (
        <p className="mb-4 rounded-lg bg-amber-50 p-3 text-sm text-amber-900 ring-1 ring-amber-200">
          Solo el dueño del negocio puede cambiar los ajustes.
        </p>
      )}
      <Card>
        <ActionForm
          action={saveSettings}
          submitLabel="Guardar ajustes"
          disabled={!isOwner}
          className="grid gap-4"
        >
          <Field label="Nombre del negocio" htmlFor="name">
            <input
              id="name"
              name="name"
              required
              maxLength={120}
              defaultValue={tenant?.name}
              className={inputClass}
            />
          </Field>
          <Field
            label="Tono del bot"
            htmlFor="personality"
            hint="Por ejemplo: cercano y profesional, tutea al cliente, mensajes cortos."
          >
            <textarea
              id="personality"
              name="personality"
              rows={3}
              maxLength={2000}
              defaultValue={tenant?.personality_prompt}
              className={inputClass}
            />
          </Field>
          <Field
            label="Mensaje de bienvenida"
            htmlFor="welcome"
            hint="El bot lo usa al saludar a un cliente nuevo. Déjalo vacío para un saludo natural."
          >
            <textarea
              id="welcome"
              name="welcome"
              rows={2}
              maxLength={500}
              defaultValue={tenant?.welcome_message}
              className={inputClass}
            />
          </Field>
          <Field
            label="Anticipación mínima (minutos)"
            htmlFor="minNotice"
            hint="El bot no ofrece citas que empiecen antes de este margen. Por ejemplo, 60 = desde dentro de una hora."
          >
            <input
              id="minNotice"
              name="minNotice"
              type="number"
              required
              min={0}
              max={10080}
              step={1}
              defaultValue={tenant?.min_notice_minutes ?? 60}
              className={inputClass}
            />
          </Field>
          <Field
            label="ID del número de WhatsApp"
            htmlFor="phoneNumberId"
            hint="Está en Meta for Developers → WhatsApp → Configuración de la API."
          >
            <input
              id="phoneNumberId"
              name="phoneNumberId"
              inputMode="numeric"
              defaultValue={tenant?.whatsapp_phone_number_id ?? ''}
              className={inputClass}
            />
          </Field>
        </ActionForm>
      </Card>
    </>
  );
}
