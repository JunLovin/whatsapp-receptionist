'use client';

import { useRouter } from 'next/navigation';
import { type FormEvent, useState } from 'react';
import { createClient } from '@/lib/supabase/browser';
import { buttonClass, inputClass } from '../../_components/ui';

const API_URL = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:3001';

export function ReplyBox({
  conversationId,
  closedReason,
}: {
  conversationId: string;
  closedReason?: string;
}) {
  const router = useRouter();
  const [text, setText] = useState('');
  const [error, setError] = useState<string>();
  const [sending, setSending] = useState(false);

  async function send(event: FormEvent) {
    event.preventDefault();
    const body = text.trim();
    if (!body || sending) return;
    setSending(true);
    setError(undefined);
    try {
      const {
        data: { session },
      } = await createClient().auth.getSession();
      const response = await fetch(`${API_URL}/panel/conversations/${conversationId}/messages`, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          authorization: `Bearer ${session?.access_token ?? ''}`,
        },
        body: JSON.stringify({ text: body }),
      });
      if (!response.ok) {
        const data = (await response.json().catch(() => ({}))) as { error?: string };
        setError(data.error ?? 'No se pudo enviar el mensaje.');
        return;
      }
      setText('');
      router.refresh();
    } catch {
      setError('No hay conexión con el servidor. Inténtalo de nuevo.');
    } finally {
      setSending(false);
    }
  }

  if (closedReason) {
    return <p className="rounded-lg bg-stone-100 p-3 text-sm text-stone-600">{closedReason}</p>;
  }

  return (
    <form onSubmit={send} className="flex flex-col gap-2">
      <label htmlFor="reply" className="sr-only">
        Responder al cliente
      </label>
      <div className="flex items-end gap-2">
        <textarea
          id="reply"
          rows={2}
          maxLength={4096}
          value={text}
          onChange={(event) => setText(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Enter' && !event.shiftKey) send(event);
          }}
          placeholder="Escribe tu respuesta…"
          aria-describedby={error ? 'reply-error' : 'reply-hint'}
          className={`${inputClass} resize-none`}
        />
        <button type="submit" disabled={sending || !text.trim()} className={buttonClass.primary}>
          {sending ? 'Enviando…' : 'Enviar'}
        </button>
      </div>
      {error ? (
        <p id="reply-error" role="alert" className="text-sm text-red-700">
          {error}
        </p>
      ) : (
        <p id="reply-hint" className="text-xs text-stone-500">
          Al responder, tomas la conversación y el bot deja de contestar.
        </p>
      )}
    </form>
  );
}
