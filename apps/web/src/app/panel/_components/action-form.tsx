'use client';

import { type ReactNode, useActionState, useEffect, useRef } from 'react';
import { buttonClass, FormMessage } from './ui';

export interface FormState {
  error?: string;
  success?: string;
}

type SubmittedState = FormState & { submitted?: FormData };

function restore(form: HTMLFormElement, submitted: FormData) {
  for (const element of form.elements) {
    if (
      !(element instanceof HTMLInputElement) &&
      !(element instanceof HTMLTextAreaElement) &&
      !(element instanceof HTMLSelectElement)
    ) {
      continue;
    }
    if (!element.name) continue;
    if (element instanceof HTMLInputElement && element.type === 'checkbox') {
      element.checked = submitted.has(element.name);
    } else {
      element.value = String(submitted.get(element.name) ?? '');
    }
  }
}

export function ActionForm({
  action,
  submitLabel,
  children,
  className = '',
  disabled = false,
  secondary,
}: {
  action: (state: FormState, form: FormData) => Promise<FormState>;
  submitLabel: string;
  children: ReactNode;
  className?: string;
  disabled?: boolean;
  secondary?: ReactNode;
}) {
  const formRef = useRef<HTMLFormElement>(null);
  const [state, formAction, pending] = useActionState<SubmittedState, FormData>(
    async (previous, form) => {
      const result = await action(previous, form);
      return result.error ? { ...result, submitted: form } : result;
    },
    {},
  );

  useEffect(() => {
    if (state.submitted && formRef.current) restore(formRef.current, state.submitted);
  }, [state]);

  return (
    <form ref={formRef} action={formAction} className={className}>
      <fieldset disabled={disabled} className="contents">
        {children}
      </fieldset>
      <div className="flex flex-wrap items-center gap-3 sm:col-span-full">
        {!disabled && (
          <button type="submit" disabled={pending} className={buttonClass.primary}>
            {pending ? 'Guardando…' : submitLabel}
          </button>
        )}
        {secondary}
        <FormMessage error={state.error} success={state.success} />
      </div>
    </form>
  );
}
