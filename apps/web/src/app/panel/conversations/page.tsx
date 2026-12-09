import type { Metadata } from 'next';
import Link from 'next/link';
import { contactLabel, formatDateTime } from '@/lib/format';
import { requireMember } from '@/lib/member';
import { createClient } from '@/lib/supabase/server';
import { LiveRefresh } from '../_components/live-refresh';
import { EmptyState, PageHeader, StatusBadge } from '../_components/ui';

export const metadata: Metadata = { title: 'Conversaciones' };

const FILTERS = [
  { value: undefined, label: 'Todas' },
  { value: 'human', label: 'Necesitan a una persona' },
  { value: 'bot', label: 'Con el bot' },
  { value: 'closed', label: 'Cerradas' },
] as const;

type Status = 'bot' | 'human' | 'closed';

export default async function ConversationsPage({
  searchParams,
}: PageProps<'/panel/conversations'>) {
  const member = await requireMember();
  const { status } = await searchParams;
  const filter = FILTERS.find((f) => f.value === status)?.value;

  const supabase = await createClient();
  let query = supabase
    .from('conversations')
    .select(
      'id, status, last_activity_at, contacts(phone, name), messages(body, author, created_at), handoffs(reason, resolved_at)',
    )
    .order('last_activity_at', { ascending: false })
    .order('created_at', { referencedTable: 'messages', ascending: false })
    .limit(1, { referencedTable: 'messages' })
    .limit(100);
  if (filter) query = query.eq('status', filter as Status);
  const { data: conversations, error } = await query;
  if (error) throw error;

  return (
    <>
      <LiveRefresh channel="conversations" />
      <PageHeader
        title="Conversaciones"
        description="Lo que tus clientes escriben, en tiempo real."
      />
      <nav aria-label="Filtrar" className="-mx-4 mb-4 flex gap-2 overflow-x-auto px-4 pb-1">
        {FILTERS.map((f) => (
          <Link
            key={f.label}
            href={f.value ? `/panel/conversations?status=${f.value}` : '/panel/conversations'}
            aria-current={filter === f.value ? 'page' : undefined}
            className={`shrink-0 rounded-full px-3 py-1.5 text-sm ring-1 ${
              filter === f.value
                ? 'bg-emerald-700 text-white ring-emerald-700'
                : 'bg-white text-stone-700 ring-stone-300 hover:bg-stone-50'
            }`}
          >
            {f.label}
          </Link>
        ))}
      </nav>

      {conversations.length === 0 ? (
        <EmptyState title="Sin conversaciones por ahora">
          Cuando un cliente escriba, aparecerá aquí.
        </EmptyState>
      ) : (
        <ul className="divide-y divide-stone-200 overflow-hidden rounded-xl bg-white shadow-sm ring-1 ring-stone-200">
          {conversations.map((conversation) => {
            const last = conversation.messages[0];
            const handoff = conversation.handoffs.find((h) => !h.resolved_at);
            return (
              <li key={conversation.id}>
                <Link
                  href={`/panel/conversations/${conversation.id}`}
                  className="flex flex-col gap-1 px-4 py-3 hover:bg-stone-50 focus-visible:bg-stone-50 focus-visible:outline-none"
                >
                  <div className="flex items-center justify-between gap-3">
                    <span className="truncate font-medium">
                      {conversation.contacts
                        ? contactLabel(conversation.contacts.phone, conversation.contacts.name)
                        : 'Cliente'}
                    </span>
                    <span className="flex shrink-0 items-center gap-2">
                      <StatusBadge status={conversation.status} />
                      <time
                        dateTime={conversation.last_activity_at}
                        className="text-xs text-stone-500"
                      >
                        {formatDateTime(conversation.last_activity_at, member.tenant.timeZone)}
                      </time>
                    </span>
                  </div>
                  {last && (
                    <p className="truncate text-sm text-stone-600">
                      {last.author === 'contact' ? '' : last.author === 'bot' ? 'Bot: ' : 'Tú: '}
                      {last.body}
                    </p>
                  )}
                  {handoff && (
                    <p className="text-xs text-amber-800">Pidió una persona: {handoff.reason}</p>
                  )}
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </>
  );
}
