import type { Metadata } from 'next';
import Link from 'next/link';
import { formatPrice } from '@/lib/format';
import { requireMember } from '@/lib/member';
import { createClient } from '@/lib/supabase/server';
import { ActionForm } from '../_components/action-form';
import { buttonClass, Card, EmptyState, Field, inputClass, PageHeader } from '../_components/ui';
import {
  deleteRow,
  deleteService,
  saveClosedDays,
  saveKnowledgeItem,
  saveOpeningHours,
  saveService,
} from './actions';

export const metadata: Metadata = { title: 'Negocio' };

const TABS = [
  { id: 'services', label: 'Servicios' },
  { id: 'hours', label: 'Horario' },
  { id: 'closed', label: 'Días cerrados' },
  { id: 'info', label: 'Información' },
] as const;

const WEEKDAYS = ['Domingo', 'Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado'];

const grid = 'grid gap-3 sm:grid-cols-2 lg:grid-cols-4';
const serviceGrid = 'grid gap-3 sm:grid-cols-2 lg:grid-cols-[2fr_1fr_1fr_auto]';

function DeleteButton({
  action,
  label = 'Eliminar',
}: {
  action: () => Promise<void>;
  label?: string;
}) {
  return (
    <button type="submit" formAction={action} formNoValidate className={buttonClass.danger}>
      {label}
    </button>
  );
}

export default async function BusinessPage({ searchParams }: PageProps<'/panel/business'>) {
  await requireMember();
  const { tab: requested } = await searchParams;
  const tab = TABS.find((t) => t.id === requested)?.id ?? 'services';

  return (
    <>
      <PageHeader
        title="Tu negocio"
        description="Lo que el bot sabe y usa para responder y agendar."
      />
      <nav
        aria-label="Secciones"
        className="-mx-4 mb-5 flex gap-1 overflow-x-auto border-b border-stone-200 px-4"
      >
        {TABS.map((t) => (
          <Link
            key={t.id}
            href={`/panel/business?tab=${t.id}`}
            aria-current={tab === t.id ? 'page' : undefined}
            className={`shrink-0 border-b-2 px-3 py-2 text-sm font-medium ${
              tab === t.id
                ? 'border-emerald-700 text-emerald-800'
                : 'border-transparent text-stone-600 hover:text-stone-900'
            }`}
          >
            {t.label}
          </Link>
        ))}
      </nav>
      {tab === 'services' && <Services />}
      {tab === 'hours' && <OpeningHours />}
      {tab === 'closed' && <ClosedDays />}
      {tab === 'info' && <Knowledge />}
    </>
  );
}

async function Services() {
  const supabase = await createClient();
  const { data: services } = await supabase
    .from('services')
    .select('id, name, duration_minutes, price_cents, active')
    .order('active', { ascending: false })
    .order('name');

  const fields = (service?: NonNullable<typeof services>[number]) => {
    const key = service?.id ?? 'new';
    return (
      <>
        <Field label="Nombre" htmlFor={`name-${key}`}>
          <input
            id={`name-${key}`}
            name="name"
            required
            defaultValue={service?.name}
            className={inputClass}
          />
        </Field>
        <Field label="Duración (min)" htmlFor={`duration-${key}`}>
          <input
            id={`duration-${key}`}
            name="duration"
            type="number"
            min={5}
            max={480}
            step={5}
            required
            defaultValue={service?.duration_minutes ?? 30}
            className={inputClass}
          />
        </Field>
        <Field label="Precio (USD)" htmlFor={`price-${key}`}>
          <input
            id={`price-${key}`}
            name="price"
            inputMode="decimal"
            required
            defaultValue={service ? (service.price_cents / 100).toFixed(2) : ''}
            className={inputClass}
          />
        </Field>
        <label className="flex items-center gap-2 self-end pb-2 text-sm">
          <input
            type="checkbox"
            name="active"
            defaultChecked={service?.active ?? true}
            className="size-4 accent-emerald-700"
          />
          El bot lo ofrece
        </label>
      </>
    );
  };

  return (
    <div className="flex flex-col gap-4">
      <Card>
        <h2 className="mb-3 font-semibold">Agregar servicio</h2>
        <ActionForm
          action={saveService.bind(null, null)}
          submitLabel="Agregar"
          className={serviceGrid}
        >
          {fields()}
        </ActionForm>
      </Card>
      {services?.length === 0 && <EmptyState title="Aún no hay servicios" />}
      {services?.map((service) => (
        <Card key={service.id} className={service.active ? '' : 'opacity-75'}>
          <p className="mb-3 text-sm text-stone-600">
            {service.active ? 'Activo' : 'Inactivo'} · {formatPrice(service.price_cents)}
          </p>
          <ActionForm
            action={saveService.bind(null, service.id)}
            submitLabel="Guardar"
            className={serviceGrid}
            secondary={<DeleteButton action={deleteService.bind(null, service.id)} />}
          >
            {fields(service)}
          </ActionForm>
        </Card>
      ))}
      <p className="text-xs text-stone-500">
        Un servicio con citas no se borra: queda inactivo y el bot deja de ofrecerlo.
      </p>
    </div>
  );
}

async function OpeningHours() {
  const supabase = await createClient();
  const { data: rules } = await supabase
    .from('availability_rules')
    .select('id, weekday, start_time, end_time')
    .order('weekday')
    .order('start_time');

  const fields = (rule?: NonNullable<typeof rules>[number]) => {
    const key = rule?.id ?? 'new';
    return (
      <>
        <Field label="Día" htmlFor={`weekday-${key}`}>
          <select
            id={`weekday-${key}`}
            name="weekday"
            defaultValue={rule?.weekday ?? 1}
            className={inputClass}
          >
            {WEEKDAYS.map((day, index) => (
              <option key={day} value={index}>
                {day}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Abre" htmlFor={`start-${key}`}>
          <input
            id={`start-${key}`}
            name="start"
            type="time"
            required
            defaultValue={rule?.start_time.slice(0, 5) ?? '09:00'}
            className={inputClass}
          />
        </Field>
        <Field label="Cierra" htmlFor={`end-${key}`}>
          <input
            id={`end-${key}`}
            name="end"
            type="time"
            required
            defaultValue={rule?.end_time.slice(0, 5) ?? '13:00'}
            className={inputClass}
          />
        </Field>
      </>
    );
  };

  return (
    <div className="flex flex-col gap-4">
      <Card>
        <h2 className="mb-1 font-semibold">Agregar horario</h2>
        <p className="mb-3 text-sm text-stone-600">
          Para un horario partido, agrega dos franjas el mismo día.
        </p>
        <ActionForm
          action={saveOpeningHours.bind(null, null)}
          submitLabel="Agregar"
          className={grid}
        >
          {fields()}
        </ActionForm>
      </Card>
      {rules?.length === 0 && (
        <EmptyState title="Sin horario">
          El bot no ofrecerá citas hasta que agregues uno.
        </EmptyState>
      )}
      {rules?.map((rule) => (
        <Card key={rule.id}>
          <ActionForm
            action={saveOpeningHours.bind(null, rule.id)}
            submitLabel="Guardar"
            className={grid}
            secondary={
              <DeleteButton action={deleteRow.bind(null, 'availability_rules', rule.id)} />
            }
          >
            {fields(rule)}
          </ActionForm>
        </Card>
      ))}
    </div>
  );
}

async function ClosedDays() {
  const supabase = await createClient();
  const { data: closed } = await supabase
    .from('availability_exceptions')
    .select('id, starts_on, ends_on, reason')
    .order('starts_on', { ascending: false });

  const fields = (day?: NonNullable<typeof closed>[number]) => {
    const key = day?.id ?? 'new';
    return (
      <>
        <Field label="Desde" htmlFor={`startsOn-${key}`}>
          <input
            id={`startsOn-${key}`}
            name="startsOn"
            type="date"
            required
            defaultValue={day?.starts_on}
            className={inputClass}
          />
        </Field>
        <Field label="Hasta" htmlFor={`endsOn-${key}`} hint="Vacío si es un solo día.">
          <input
            id={`endsOn-${key}`}
            name="endsOn"
            type="date"
            defaultValue={day?.ends_on}
            className={inputClass}
          />
        </Field>
        <Field label="Motivo" htmlFor={`reason-${key}`}>
          <input
            id={`reason-${key}`}
            name="reason"
            defaultValue={day?.reason}
            placeholder="Feriado, vacaciones…"
            className={inputClass}
          />
        </Field>
      </>
    );
  };

  return (
    <div className="flex flex-col gap-4">
      <Card>
        <h2 className="mb-3 font-semibold">Agregar días cerrados</h2>
        <ActionForm action={saveClosedDays.bind(null, null)} submitLabel="Agregar" className={grid}>
          {fields()}
        </ActionForm>
      </Card>
      {closed?.map((day) => (
        <Card key={day.id}>
          <ActionForm
            action={saveClosedDays.bind(null, day.id)}
            submitLabel="Guardar"
            className={grid}
            secondary={
              <DeleteButton action={deleteRow.bind(null, 'availability_exceptions', day.id)} />
            }
          >
            {fields(day)}
          </ActionForm>
        </Card>
      ))}
    </div>
  );
}

async function Knowledge() {
  const supabase = await createClient();
  const { data: items } = await supabase
    .from('knowledge_items')
    .select('id, title, content')
    .order('title');

  const fields = (item?: NonNullable<typeof items>[number]) => {
    const key = item?.id ?? 'new';
    return (
      <>
        <Field label="Tema" htmlFor={`title-${key}`}>
          <input
            id={`title-${key}`}
            name="title"
            required
            defaultValue={item?.title}
            placeholder="Formas de pago"
            className={inputClass}
          />
        </Field>
        <Field label="Respuesta" htmlFor={`content-${key}`}>
          <textarea
            id={`content-${key}`}
            name="content"
            required
            rows={3}
            defaultValue={item?.content}
            className={inputClass}
          />
        </Field>
      </>
    );
  };

  return (
    <div className="flex flex-col gap-4">
      <Card>
        <h2 className="mb-1 font-semibold">Agregar información</h2>
        <p className="mb-3 text-sm text-stone-600">
          Dirección, parqueo, formas de pago, políticas… El bot solo responde con lo que está aquí.
        </p>
        <ActionForm
          action={saveKnowledgeItem.bind(null, null)}
          submitLabel="Agregar"
          className="grid gap-3"
        >
          {fields()}
        </ActionForm>
      </Card>
      {items?.map((item) => (
        <Card key={item.id}>
          <ActionForm
            action={saveKnowledgeItem.bind(null, item.id)}
            submitLabel="Guardar"
            className="grid gap-3"
            secondary={<DeleteButton action={deleteRow.bind(null, 'knowledge_items', item.id)} />}
          >
            {fields(item)}
          </ActionForm>
        </Card>
      ))}
    </div>
  );
}
