'use server';

import { headers } from 'next/headers';
import { createClient } from '@/lib/supabase/server';

export interface LoginState {
  sentTo?: string;
  error?: string;
}

export async function sendMagicLink(_: LoginState, form: FormData): Promise<LoginState> {
  const email = String(form.get('email') ?? '')
    .trim()
    .toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return { error: 'Escribe un correo válido.' };

  const origin = (await headers()).get('origin') ?? 'http://localhost:3000';
  const supabase = await createClient();
  const { error } = await supabase.auth.signInWithOtp({
    email,
    options: { shouldCreateUser: false, emailRedirectTo: `${origin}/auth/callback` },
  });

  if (error?.status === 429) return { error: 'Espera un minuto antes de pedir otro enlace.' };
  if (error && error.status !== 422 && error.code !== 'otp_disabled') {
    console.error('Magic link failed', error);
    return { error: 'No pudimos enviar el enlace. Inténtalo de nuevo.' };
  }
  return { sentTo: email };
}
