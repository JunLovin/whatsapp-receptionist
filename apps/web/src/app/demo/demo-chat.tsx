'use client';

import { type FormEvent, useEffect, useRef, useState } from 'react';

const API_URL = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:3001';
const STORAGE_KEY = 'receptionist-demo';
const MAX_LENGTH = 500;

const SUGGESTIONS = [
  '¿Dónde están ubicados?',
  '¿Cuánto cuesta un blanqueamiento?',
  'Quiero agendar una limpieza',
  'Quiero hablar con una persona',
];

const NOTICES = {
  handedOff:
    'Te comunicamos con una persona del equipo. En esta demo nadie responderá: inicia una nueva conversación.',
  offline: 'No pudimos conectar con el asistente. Intenta de nuevo en un momento.',
};

interface Message {
  id: string;
  from: 'customer' | 'bot' | 'notice';
  text: string;
  at: number;
}

interface Session {
  id: string;
  messages: Message[];
  handedOff: boolean;
}

const newSession = (): Session => ({ id: crypto.randomUUID(), messages: [], handedOff: false });
const message = (from: Message['from'], text: string): Message => ({
  id: crypto.randomUUID(),
  from,
  text,
  at: Date.now(),
});
const time = new Intl.DateTimeFormat('es-EC', { hour: '2-digit', minute: '2-digit' });

export function DemoChat() {
  const [session, setSession] = useState<Session | null>(null);
  const [draft, setDraft] = useState('');
  const [busy, setBusy] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const endRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const stored = localStorage.getItem(STORAGE_KEY);
    setSession(stored ? (JSON.parse(stored) as Session) : newSession());
  }, []);

  useEffect(() => {
    if (!session) return;
    localStorage.setItem(STORAGE_KEY, JSON.stringify(session));
    endRef.current?.scrollIntoView({ block: 'end' });
  }, [session]);

  const append = (...messages: Message[]) =>
    setSession((current) =>
      current ? { ...current, messages: [...current.messages, ...messages] } : current,
    );

  async function send(text: string) {
    const trimmed = text.trim();
    if (!session || busy || session.handedOff || trimmed === '') return;

    setDraft('');
    setBusy(true);
    append(message('customer', trimmed));
    try {
      const res = await fetch(`${API_URL}/demo/messages`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ sessionId: session.id, text: trimmed }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        reply?: string | null;
        handedOff?: boolean;
        error?: string;
      };
      if (!res.ok) {
        append(message('notice', data.error ?? NOTICES.offline));
      } else {
        if (data.reply) append(message('bot', data.reply));
        if (data.handedOff) {
          append(message('notice', NOTICES.handedOff));
          setSession((current) => (current ? { ...current, handedOff: true } : current));
        }
      }
    } catch {
      append(message('notice', NOTICES.offline));
    } finally {
      setBusy(false);
      requestAnimationFrame(() => inputRef.current?.focus());
    }
  }

  function onSubmit(event: FormEvent) {
    event.preventDefault();
    void send(draft);
  }

  function restart() {
    setSession(newSession());
    setDraft('');
    inputRef.current?.focus();
  }

  const empty = session?.messages.length === 0;
  const locked = busy || !session || session.handedOff;

  return (
    <div className="flex h-dvh w-full max-w-md flex-col overflow-hidden bg-[#efe7dd] shadow-xl sm:h-[calc(100dvh-3rem)] sm:rounded-2xl">
      <p className="bg-amber-100 px-4 py-2 text-center text-sm text-amber-950">
        Demo: así atendería tu negocio por WhatsApp.{' '}
        <a
          href="https://saidr.dev"
          className="font-semibold underline underline-offset-2 hover:text-amber-800"
        >
          ¿Lo quieres para el tuyo?
        </a>
      </p>

      <header className="flex items-center gap-3 bg-emerald-800 px-4 py-3 text-white">
        <div
          aria-hidden="true"
          className="grid size-10 place-items-center rounded-full bg-white/15 font-semibold"
        >
          DS
        </div>
        <div className="min-w-0 flex-1">
          <h1 className="truncate font-semibold">Clínica Dental Sonríe</h1>
          <p className="text-xs text-emerald-100">{busy ? 'escribiendo…' : 'en línea'}</p>
        </div>
        <button
          type="button"
          onClick={restart}
          aria-label="Nueva conversación"
          className="shrink-0 rounded-full px-3 py-1.5 text-xs font-medium text-emerald-50 ring-1 ring-white/30 hover:bg-white/10 focus-visible:outline-2 focus-visible:outline-white"
        >
          <span className="sm:hidden">Nueva</span>
          <span className="hidden sm:inline">Nueva conversación</span>
        </button>
      </header>

      <section
        aria-live="polite"
        aria-label="Conversación"
        className="flex flex-1 flex-col gap-2 overflow-y-auto px-3 py-4"
      >
        {empty && (
          <div className="mx-auto mt-6 max-w-xs rounded-xl bg-white/80 p-4 text-center text-sm text-stone-700">
            <p className="font-medium text-stone-900">Escríbele a la clínica</p>
            <p className="mt-1">
              Pregunta por precios u horarios, o agenda una cita. Es una clínica de ejemplo: no
              recibirás atención real.
            </p>
          </div>
        )}

        {session?.messages.map((item) =>
          item.from === 'notice' ? (
            <p
              key={item.id}
              className="mx-auto my-1 max-w-[85%] rounded-lg bg-sky-50 px-3 py-1.5 text-center text-xs text-sky-900"
            >
              {item.text}
            </p>
          ) : (
            <div
              key={item.id}
              className={`max-w-[85%] rounded-xl px-3 py-2 text-[15px] leading-snug shadow-sm ${
                item.from === 'customer'
                  ? 'self-end rounded-tr-sm bg-emerald-100 text-stone-900'
                  : 'self-start rounded-tl-sm bg-white text-stone-900'
              }`}
            >
              <span className="sr-only">
                {item.from === 'customer' ? 'Tú: ' : 'Clínica Dental Sonríe: '}
              </span>
              <span className="whitespace-pre-wrap break-words">{item.text}</span>
              <time className="ml-2 inline-block translate-y-1 text-[11px] text-stone-500">
                {time.format(item.at)}
              </time>
            </div>
          ),
        )}

        {busy && (
          <div className="self-start rounded-xl rounded-tl-sm bg-white px-4 py-3 shadow-sm">
            <span className="sr-only">La clínica está escribiendo</span>
            <span aria-hidden="true" className="flex gap-1">
              {[0, 150, 300].map((delay) => (
                <span
                  key={delay}
                  className="size-2 animate-bounce rounded-full bg-stone-400"
                  style={{ animationDelay: `${delay}ms` }}
                />
              ))}
            </span>
          </div>
        )}
        <div ref={endRef} />
      </section>

      {empty && (
        <div className="flex flex-wrap gap-2 px-3 pb-2">
          {SUGGESTIONS.map((suggestion) => (
            <button
              key={suggestion}
              type="button"
              disabled={locked}
              onClick={() => void send(suggestion)}
              className="rounded-full bg-white px-3 py-1.5 text-sm text-emerald-900 shadow-sm ring-1 ring-emerald-800/15 hover:bg-emerald-50 focus-visible:outline-2 focus-visible:outline-emerald-700 disabled:opacity-50"
            >
              {suggestion}
            </button>
          ))}
        </div>
      )}

      <form onSubmit={onSubmit} className="flex items-center gap-2 bg-stone-100 px-3 py-2">
        <label htmlFor="demo-message" className="sr-only">
          Mensaje
        </label>
        <input
          id="demo-message"
          ref={inputRef}
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
          maxLength={MAX_LENGTH}
          disabled={locked}
          autoComplete="off"
          placeholder={session?.handedOff ? 'Inicia una nueva conversación' : 'Escribe un mensaje'}
          className="min-w-0 flex-1 rounded-full bg-white px-4 py-2.5 text-[15px] text-stone-900 placeholder:text-stone-500 focus:outline-2 focus:outline-emerald-700 disabled:bg-stone-50"
        />
        <button
          type="submit"
          disabled={locked || draft.trim() === ''}
          aria-label="Enviar"
          className="grid size-11 shrink-0 place-items-center rounded-full bg-emerald-700 text-white hover:bg-emerald-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-700 disabled:bg-stone-400"
        >
          <svg aria-hidden="true" viewBox="0 0 24 24" className="size-5 fill-current">
            <path d="M3.4 20.4 21 12 3.4 3.6 3.3 10l12.6 2-12.6 2z" />
          </svg>
        </button>
      </form>
    </div>
  );
}
