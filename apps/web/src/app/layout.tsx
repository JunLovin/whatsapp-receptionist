import type { Metadata } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: 'Recepcionista IA para WhatsApp',
  description:
    'Atiende a tus clientes por WhatsApp 24/7: responde preguntas, agenda citas y te pasa la conversación cuando hace falta.',
};

export default function RootLayout({ children }: LayoutProps<'/'>) {
  return (
    <html lang="es">
      <body className="bg-white text-neutral-900 antialiased">{children}</body>
    </html>
  );
}
