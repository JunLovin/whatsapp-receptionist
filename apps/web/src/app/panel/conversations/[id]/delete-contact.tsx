'use client';

import { useState } from 'react';
import { buttonClass } from '../../_components/ui';
import { deleteContact } from '../actions';

export function DeleteContact({ contactId }: { contactId: string }) {
  const [confirming, setConfirming] = useState(false);

  if (!confirming) {
    return (
      <button type="button" onClick={() => setConfirming(true)} className={buttonClass.danger}>
        Eliminar datos del cliente
      </button>
    );
  }

  return (
    <div
      role="alertdialog"
      aria-labelledby="delete-title"
      className="rounded-lg bg-red-50 p-3 ring-1 ring-red-200"
    >
      <p id="delete-title" className="text-sm text-red-900">
        Se borrarán el contacto, sus conversaciones, mensajes y citas. No se puede deshacer.
      </p>
      <div className="mt-3 flex gap-2">
        <form action={deleteContact.bind(null, contactId)}>
          <button
            type="submit"
            className={`${buttonClass.danger} bg-red-700 text-white hover:bg-red-800`}
          >
            Sí, eliminar
          </button>
        </form>
        <button
          type="button"
          onClick={() => setConfirming(false)}
          className={buttonClass.secondary}
        >
          Cancelar
        </button>
      </div>
    </div>
  );
}
