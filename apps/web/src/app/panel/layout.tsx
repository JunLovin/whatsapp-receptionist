import type { Metadata } from 'next';
import { currentMember } from '@/lib/member';
import { Nav } from './_components/nav';
import { buttonClass } from './_components/ui';
import { signOut } from './actions';

export const metadata: Metadata = { title: { template: '%s · Panel', default: 'Panel' } };

function SignOutButton({ className }: { className: string }) {
  return (
    <form action={signOut}>
      <button type="submit" className={className}>
        Salir
      </button>
    </form>
  );
}

export default async function PanelLayout({ children }: LayoutProps<'/panel'>) {
  const member = await currentMember();

  if (!member) {
    return (
      <main className="grid min-h-dvh place-items-center bg-stone-100 px-4">
        <div className="max-w-sm rounded-2xl bg-white p-6 text-center shadow-sm">
          <h1 className="text-lg font-semibold">Tu cuenta no tiene un negocio asignado.</h1>
          <p className="mt-2 mb-4 text-sm text-stone-600">
            Pide a quien administra el panel que te dé acceso.
          </p>
          <SignOutButton className={buttonClass.secondary} />
        </div>
      </main>
    );
  }

  return (
    <div className="min-h-dvh bg-stone-100 text-stone-900 md:flex">
      <aside className="md:sticky md:top-0 md:flex md:h-dvh md:w-60 md:shrink-0 md:flex-col md:border-r md:border-stone-200 md:bg-white md:p-4">
        <div className="flex items-center justify-between gap-2 border-b border-stone-200 bg-white px-4 py-3 md:mb-6 md:block md:border-0 md:p-0">
          <div className="min-w-0">
            <p className="truncate font-semibold">{member.tenant.name}</p>
            <p className="truncate text-xs text-stone-500">{member.email}</p>
          </div>
          <SignOutButton className="rounded-md px-2 py-1 text-sm text-stone-600 hover:bg-stone-100 md:hidden" />
        </div>
        <nav
          aria-label="Panel"
          className="fixed inset-x-0 bottom-0 z-10 border-t border-stone-200 bg-white pb-[env(safe-area-inset-bottom)] md:static md:flex-1 md:border-0 md:pb-0"
        >
          <Nav />
        </nav>
        <div className="hidden md:block">
          <SignOutButton className={`${buttonClass.secondary} w-full`} />
        </div>
      </aside>
      <main className="mx-auto w-full max-w-5xl flex-1 px-4 pt-5 pb-24 md:px-8 md:py-8">
        {children}
      </main>
    </div>
  );
}
