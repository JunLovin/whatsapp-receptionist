import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { demoEnabled } from '@/lib/demo';
import { DemoChat } from './demo-chat';

export const metadata: Metadata = {
  title: 'Demo · Clínica Dental Sonríe',
  description:
    'Conversa con la recepcionista IA de una clínica dental de ejemplo: pregunta precios, horarios o agenda una cita.',
};

export default function DemoPage() {
  if (!demoEnabled) notFound();
  return (
    <main className="flex min-h-dvh justify-center bg-stone-200 sm:py-6">
      <DemoChat />
    </main>
  );
}
