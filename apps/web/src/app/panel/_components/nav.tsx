'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';

const LINKS = [
  {
    href: '/panel/conversations',
    label: 'Conversaciones',
    short: 'Chats',
    icon: 'M4 5h16v11H8l-4 4V5z',
  },
  { href: '/panel/appointments', label: 'Citas', icon: 'M5 5h14v15H5zM5 10h14M9 3v4M15 3v4' },
  { href: '/panel/business', label: 'Negocio', icon: 'M4 20V9l8-5 8 5v11zM9 20v-6h6v6' },
  { href: '/panel/metrics', label: 'Métricas', icon: 'M5 20V11M12 20V5M19 20v-6' },
  {
    href: '/panel/settings',
    label: 'Ajustes',
    icon: 'M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM4 12h2M18 12h2M12 4v2M12 18v2',
  },
] as const;

export function Nav() {
  const pathname = usePathname();
  return (
    <ul className="grid grid-cols-5 md:flex md:flex-col md:gap-1">
      {LINKS.map((link) => {
        const { href, label, icon } = link;
        const short = 'short' in link ? link.short : label;
        const active = pathname.startsWith(href);
        return (
          <li key={href}>
            <Link
              href={href}
              aria-current={active ? 'page' : undefined}
              className={`flex flex-col items-center gap-0.5 px-1 py-2 text-[11px] font-medium md:flex-row md:gap-3 md:rounded-lg md:px-3 md:text-sm ${
                active
                  ? 'text-emerald-800 md:bg-emerald-50'
                  : 'text-stone-600 hover:text-stone-900 md:hover:bg-stone-100'
              }`}
            >
              <svg
                aria-hidden="true"
                viewBox="0 0 24 24"
                className="size-6 fill-none stroke-current stroke-[1.8] md:size-5"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <path d={icon} />
              </svg>
              <span className="md:hidden">{short}</span>
              <span className="hidden md:inline">{label}</span>
            </Link>
          </li>
        );
      })}
    </ul>
  );
}
