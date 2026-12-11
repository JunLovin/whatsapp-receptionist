import Link from 'next/link';
import { demoEnabled } from '@/lib/demo';

export default function Home() {
  return (
    <main className="mx-auto flex min-h-dvh max-w-2xl flex-col justify-center gap-4 px-6">
      <h1 className="text-4xl font-semibold tracking-tight">Recepcionista IA para WhatsApp</h1>
      <p className="text-lg text-neutral-600">
        Responde preguntas frecuentes, agenda y reprograma citas, y pasa la conversación a una
        persona cuando hace falta. Disponible las 24 horas.
      </p>
      <Link
        href={
          demoEnabled ? '/demo' : 'https://github.com/JunLovin/whatsapp-receptionist#try-the-demo'
        }
        className="self-start rounded-full bg-emerald-700 px-5 py-2.5 font-medium text-white hover:bg-emerald-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-700"
      >
        {demoEnabled ? 'Probar la demo' : 'Pruébala en tu computadora'}
      </Link>
    </main>
  );
}
