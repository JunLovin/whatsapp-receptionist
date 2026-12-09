'use client';

import Link from 'next/link';
import { useState } from 'react';
import { ActionForm } from '../_components/action-form';
import { buttonClass, Card, Field, inputClass } from '../_components/ui';
import type { AppointmentState } from './actions';

interface Option {
  id: string;
  label: string;
}

export interface AppointmentFormProps {
  action: (state: AppointmentState, form: FormData) => Promise<AppointmentState>;
  title: string;
  cancelHref: string;
  services: Option[];
  contacts?: Option[];
  initial?: { serviceId: string; date: string; time: string; contactLabel: string };
}

export function AppointmentForm({
  action,
  title,
  cancelHref,
  services,
  contacts,
  initial,
}: AppointmentFormProps) {
  const [contact, setContact] = useState(contacts?.[0]?.id ?? 'new');

  return (
    <Card className="mb-6">
      <h2 className="mb-4 text-lg font-semibold">{title}</h2>
      <ActionForm
        action={action}
        submitLabel="Guardar cita"
        className="grid gap-4 sm:grid-cols-2"
        secondary={
          <Link href={cancelHref} className={buttonClass.secondary}>
            Cancelar
          </Link>
        }
      >
        {contacts ? (
          <Field label="Cliente" htmlFor="contactId">
            <select
              id="contactId"
              name="contactId"
              value={contact}
              onChange={(event) => setContact(event.target.value)}
              className={inputClass}
            >
              <option value="new">Nuevo cliente…</option>
              {contacts.map((option) => (
                <option key={option.id} value={option.id}>
                  {option.label}
                </option>
              ))}
            </select>
          </Field>
        ) : (
          <Field label="Cliente" htmlFor="contact">
            <input
              id="contact"
              value={initial?.contactLabel ?? ''}
              disabled
              className={inputClass}
            />
          </Field>
        )}
        <Field label="Servicio" htmlFor="serviceId">
          <select
            id="serviceId"
            name="serviceId"
            defaultValue={initial?.serviceId}
            required
            className={inputClass}
          >
            {services.map((option) => (
              <option key={option.id} value={option.id}>
                {option.label}
              </option>
            ))}
          </select>
        </Field>
        {contacts && contact === 'new' && (
          <>
            <Field label="Nombre" htmlFor="name">
              <input id="name" name="name" required autoComplete="off" className={inputClass} />
            </Field>
            <Field
              label="Teléfono"
              htmlFor="phone"
              hint="Con código de país, por ejemplo 593991234567."
            >
              <input
                id="phone"
                name="phone"
                type="tel"
                required
                inputMode="tel"
                className={inputClass}
              />
            </Field>
          </>
        )}
        <Field label="Fecha" htmlFor="date">
          <input
            id="date"
            name="date"
            type="date"
            required
            defaultValue={initial?.date}
            className={inputClass}
          />
        </Field>
        <Field label="Hora" htmlFor="time">
          <input
            id="time"
            name="time"
            type="time"
            step={900}
            required
            defaultValue={initial?.time}
            className={inputClass}
          />
        </Field>
      </ActionForm>
    </Card>
  );
}
