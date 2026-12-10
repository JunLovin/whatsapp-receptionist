import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { contactLabel, formatDateTime, formatTime } from '@/lib/format';
import { requireMember } from '@/lib/member';
import { createClient } from '@/lib/supabase/server';
import { LiveRefresh } from '../../_components/live-refresh';
import { buttonClass, StatusBadge } from '../../_components/ui';
import { returnToBot, takeOver } from '../actions';
import { DeleteContact } from './delete-contact';
import { ReplyBox } from './reply-box';

export const metadata: Metadata = { title: 'Conversación' };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MESSAGE_LIMIT = 300;

const AUTHOR = {
  contact: { label: 'Cliente', bubble: 'self-start rounded-tl-sm bg-white' },
  bot: { label: 'Bot', bubble: 'self-end rounded-tr-sm bg-emerald-100' },
  human: { label: 'Equipo', bubble: 'self-end rounded-tr-sm bg-sky-100' },
} as const;

export default async function ConversationPage({ params }: PageProps<'/panel/conversations/[id]'>) {
  const member = await requireMember();
  const { id } = await params;
  if (!UUID.test(id)) notFound();

  const supabase = await createClient();
  const [{ data: conversation }, { data: messages }] = await Promise.all([
    supabase
      .from('conversations')
      .select(
        'id, status, window_expires_at, contacts(id, phone, name), handoffs(reason, resolved_at)',
      )
      .eq('id', id)
      .maybeSingle(),
    supabase
      .from('messages')
      .select('id, author, body, created_at, delivery_failed_at')
      .eq('conversation_id', id)
      .order('created_at', { ascending: false })
      .limit(MESSAGE_LIMIT),
  ]);
  if (!conversation?.contacts) notFound();

  const { contacts: contact } = conversation;
  const handoff = conversation.handoffs.find((h) => !h.resolved_at);
  const isDemo = contact.phone.startsWith('demo:');
  const windowOpen =
    conversation.window_expires_at !== null &&
    new Date(conversation.window_expires_at) > new Date();
  const closedReason =
    conversation.status === 'closed'
      ? 'Esta conversación está cerrada.'
      : !isDemo && !windowOpen
        ? 'Pasaron más de 24 horas desde el último mensaje del cliente. Podrás responder cuando vuelva a escribir.'
        : undefined;

  return (
    <div className="flex flex-col gap-4">
      <LiveRefresh channel={`conversation-${id}`} filter={`conversation_id=eq.${id}`} />
      <Link
        href="/panel/conversations"
        className="self-start text-sm text-emerald-800 hover:underline"
      >
        ← Conversaciones
      </Link>

      <header className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <h1 className="truncate text-xl font-semibold">
            {contactLabel(contact.phone, contact.name)}
          </h1>
          <div className="mt-1 flex items-center gap-2 text-sm text-stone-600">
            <StatusBadge status={conversation.status} />
            {isDemo ? 'Demo web' : 'WhatsApp'}
          </div>
        </div>
        {conversation.status === 'bot' && (
          <form action={takeOver.bind(null, id)}>
            <button type="submit" className={buttonClass.primary}>
              Tomar conversación
            </button>
          </form>
        )}
        {conversation.status === 'human' && (
          <form action={returnToBot.bind(null, id)}>
            <button type="submit" className={buttonClass.secondary}>
              Devolver al bot
            </button>
          </form>
        )}
      </header>

      {handoff && (
        <p className="rounded-lg bg-amber-50 p-3 text-sm text-amber-900 ring-1 ring-amber-200">
          El bot pasó la conversación a una persona: {handoff.reason}
        </p>
      )}

      <section
        aria-label="Mensajes"
        className="flex min-h-64 flex-col gap-2 rounded-xl bg-[#efe7dd] p-3 sm:p-4"
      >
        {(messages ?? []).toReversed().map((message) => {
          const author = AUTHOR[message.author];
          return (
            <div
              key={message.id}
              className={`max-w-[85%] rounded-xl px-3 py-2 text-[15px] leading-snug shadow-sm ${author.bubble}`}
            >
              <p className="mb-0.5 text-[11px] font-medium text-stone-500">{author.label}</p>
              <p className="whitespace-pre-wrap break-words">{message.body}</p>
              {message.delivery_failed_at && (
                <p className="mt-1 text-[12px] font-medium text-red-700">
                  No entregado: WhatsApp rechazó el envío.
                </p>
              )}
              <time
                dateTime={message.created_at}
                title={formatDateTime(message.created_at, member.tenant.timeZone)}
                className="mt-0.5 block text-right text-[11px] text-stone-500"
              >
                {formatTime(message.created_at, member.tenant.timeZone)}
              </time>
            </div>
          );
        })}
      </section>

      <ReplyBox conversationId={id} closedReason={closedReason} />

      <div className="mt-4 border-t border-stone-200 pt-4">
        <DeleteContact contactId={contact.id} />
      </div>
    </div>
  );
}
