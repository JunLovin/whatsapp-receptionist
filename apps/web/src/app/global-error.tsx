'use client';

import * as Sentry from '@sentry/nextjs';
import { useEffect } from 'react';
import './globals.css';

export default function GlobalError({ error }: { error: Error & { digest?: string } }) {
  useEffect(() => {
    Sentry.captureException(error);
  }, [error]);

  return (
    <html lang="es">
      <body className="grid min-h-dvh place-items-center bg-stone-100 p-6 text-center font-sans">
        <div>
          <h1 className="text-lg font-semibold">Algo salió mal</h1>
          <p className="mt-1 text-sm text-stone-600">
            Ya nos avisaron del error. Intenta de nuevo en un momento.
          </p>
        </div>
      </body>
    </html>
  );
}
