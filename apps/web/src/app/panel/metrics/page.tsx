import type { Metadata } from 'next';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { addMonths, localParts } from '@/lib/dates';
import { formatDuration, formatUsd } from '@/lib/format';
import { requireMember } from '@/lib/member';
import { createClient } from '@/lib/supabase/server';
import { buttonClass, Card, PageHeader } from '../_components/ui';

export const metadata: Metadata = { title: 'Métricas' };

const MONTH = /^\d{4}-(0[1-9]|1[0-2])$/;

const monthName = new Intl.DateTimeFormat('es-EC', {
  timeZone: 'UTC',
  month: 'long',
  year: 'numeric',
});

function Stat({ label, value, detail }: { label: string; value: ReactNode; detail?: ReactNode }) {
  return (
    <Card>
      <p className="text-sm text-stone-600">{label}</p>
      <p className="mt-1 text-3xl font-semibold tabular-nums">{value}</p>
      {detail && <p className="mt-1 text-sm text-stone-500">{detail}</p>}
    </Card>
  );
}

export default async function MetricsPage({ searchParams }: PageProps<'/panel/metrics'>) {
  const member = await requireMember();
  const params = await searchParams;
  const current = localParts(new Date(), member.tenant.timeZone).date.slice(0, 7);
  const month =
    typeof params.month === 'string' && MONTH.test(params.month) && params.month <= current
      ? params.month
      : current;

  const supabase = await createClient();
  const { data, error } = await supabase
    .rpc('panel_metrics', { p_tenant_id: member.tenant.id, p_month: `${month}-01` })
    .single();
  if (error) throw error;

  const empty = data.conversations === 0;
  const resolved = empty ? null : Math.round((data.resolved_by_bot / data.conversations) * 100);
  const total = data.meta_cost_usd + data.ai_cost_usd;

  return (
    <>
      <PageHeader title="Métricas" description="Cómo trabajó tu recepcionista en el mes." />

      <nav aria-label="Mes" className="mb-4 flex items-center justify-between gap-2">
        <Link
          href={`/panel/metrics?month=${addMonths(month, -1)}`}
          className={buttonClass.secondary}
        >
          ← <span className="sr-only sm:not-sr-only">Mes anterior</span>
        </Link>
        <p className="text-sm font-medium first-letter:uppercase">
          {monthName.format(new Date(`${month}-01T00:00:00Z`))}
        </p>
        {month < current ? (
          <Link
            href={`/panel/metrics?month=${addMonths(month, 1)}`}
            className={buttonClass.secondary}
          >
            <span className="sr-only sm:not-sr-only">Mes siguiente</span> →
          </Link>
        ) : (
          <span aria-hidden className="w-10 sm:w-36" />
        )}
      </nav>

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        <Stat label="Conversaciones atendidas" value={data.conversations} />
        <Stat
          label="Resueltas sin una persona"
          value={resolved === null ? '—' : `${resolved} %`}
          detail={empty ? undefined : `${data.resolved_by_bot} de ${data.conversations}`}
        />
        <Stat label="Citas agendadas por el bot" value={data.bot_appointments} />
        <Stat
          label="Tiempo de respuesta promedio"
          value={
            data.avg_response_seconds === null ? '—' : formatDuration(data.avg_response_seconds)
          }
        />
        <Stat label="Mensajes enviados" value={data.messages_sent} />
        <Stat
          label="Costo estimado"
          value={formatUsd(total)}
          detail={`WhatsApp ${formatUsd(data.meta_cost_usd)} · IA ${formatUsd(data.ai_cost_usd)}`}
        />
      </div>

      <p className="mt-4 text-xs text-stone-500">
        El costo es una estimación con las tarifas públicas de Meta y de la IA. No descuenta los
        mensajes gratuitos de Meta, así que tu factura real puede ser menor.
      </p>
    </>
  );
}
