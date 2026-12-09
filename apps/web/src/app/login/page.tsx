import type { Metadata } from 'next';
import { LoginForm } from './login-form';

export const metadata: Metadata = { title: 'Entrar · Panel' };

export default async function LoginPage({ searchParams }: PageProps<'/login'>) {
  const { error } = await searchParams;
  return (
    <main className="grid min-h-dvh place-items-center bg-stone-100 px-4">
      <div className="w-full max-w-sm rounded-2xl bg-white p-6 shadow-sm">
        <h1 className="text-xl font-semibold">Panel de tu recepcionista</h1>
        <p className="mt-1 mb-5 text-sm text-stone-600">
          Te enviamos un enlace a tu correo para entrar, sin contraseña.
        </p>
        <LoginForm linkFailed={error === 'link'} />
      </div>
    </main>
  );
}
