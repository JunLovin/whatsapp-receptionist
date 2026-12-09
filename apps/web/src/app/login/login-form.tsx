'use client';

import { useActionState } from 'react';
import { type LoginState, sendMagicLink } from './actions';

export function LoginForm({ linkFailed }: { linkFailed: boolean }) {
  const [state, action, pending] = useActionState<LoginState, FormData>(sendMagicLink, {});

  if (state.sentTo) {
    return (
      <p role="status" className="rounded-lg bg-emerald-50 p-4 text-sm text-emerald-900">
        Si <strong>{state.sentTo}</strong> tiene acceso al panel, te llegará un enlace para entrar.
        Revisa tu correo.
      </p>
    );
  }

  const error =
    state.error ?? (linkFailed ? 'El enlace expiró o ya se usó. Pide uno nuevo.' : undefined);

  return (
    <form action={action} className="flex flex-col gap-3">
      <label htmlFor="email" className="text-sm font-medium text-stone-700">
        Correo
      </label>
      <input
        id="email"
        name="email"
        type="email"
        autoComplete="email"
        required
        aria-invalid={Boolean(error)}
        aria-describedby={error ? 'login-error' : undefined}
        className="rounded-lg border border-stone-300 px-3 py-2.5 text-base focus:border-emerald-600 focus:outline-2 focus:outline-emerald-600/30"
      />
      {error && (
        <p id="login-error" role="alert" className="text-sm text-red-700">
          {error}
        </p>
      )}
      <button
        type="submit"
        disabled={pending}
        className="rounded-lg bg-emerald-700 px-4 py-2.5 font-medium text-white hover:bg-emerald-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-700 disabled:opacity-60"
      >
        {pending ? 'Enviando…' : 'Enviarme un enlace'}
      </button>
    </form>
  );
}
