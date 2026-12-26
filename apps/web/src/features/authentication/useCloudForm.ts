'use client';

import { useEffect, useRef, useState } from 'react';
import { ApiError, apiErrorMessage } from '@/lib/api';

/** The part of a shared Zod schema that a form needs. */
interface Schema<Output> {
  safeParse(input: unknown):
    | { success: true; data: Output }
    | {
        success: false;
        error: { issues: readonly { path: PropertyKey[]; message: string }[] };
      };
}

interface CloudFormOptions<Name extends string, Output> {
  schema: Schema<Output>;
  initial: Record<Name, string>;
  /** Rejects with an ApiError to show it in the form. */
  submit: (input: Output) => Promise<void>;
  /** Error codes that are about one field, for example a taken username. */
  codeFields?: Partial<Record<ApiError['code'], NoInfer<Name>>>;
}

export interface FieldProps {
  name: string;
  value: string;
  onChange: (value: string) => void;
  error: string | undefined;
}

/**
 * Form state for one API write: checks with the shared schema first, shows errors at
 * their fields and moves focus to the first field that needs attention.
 */
export function useCloudForm<Name extends string, Output>({
  schema,
  initial,
  submit,
  codeFields = {},
}: CloudFormOptions<Name, Output>) {
  const names = Object.keys(initial) as Name[];
  const [values, setValues] = useState(initial);
  const [errors, setErrors] = useState<Partial<Record<Name, string>>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [focusRequest, setFocusRequest] = useState<{ name: Name } | null>(null);
  const formRef = useRef<HTMLFormElement>(null);
  const running = useRef(false);

  // After rendering, so that the field is announced together with its error.
  useEffect(() => {
    if (!focusRequest) return;
    const field = formRef.current?.elements.namedItem(focusRequest.name);
    if (field instanceof HTMLElement) field.focus();
  }, [focusRequest]);

  function showFieldErrors(found: Partial<Record<Name, string>>): boolean {
    const first = names.find((name) => found[name] !== undefined);
    if (!first) return false;
    setErrors(found);
    setFocusRequest({ name: first });
    return true;
  }

  function showFailure(error: unknown): void {
    if (error instanceof ApiError) {
      const field = codeFields[error.code];
      const found = field
        ? ({ [field]: apiErrorMessage(error) } as Partial<Record<Name, string>>)
        : (error.fields as Partial<Record<Name, string>>);
      if (showFieldErrors(found)) return;
    }
    setFormError(apiErrorMessage(error));
  }

  async function onSubmit(event: React.FormEvent) {
    event.preventDefault();
    if (running.current) return;
    setFormError(null);
    setErrors({});

    const parsed = schema.safeParse(values);
    if (!parsed.success) {
      const found: Partial<Record<Name, string>> = {};
      for (const { path, message } of parsed.error.issues) {
        found[path[0] as Name] ??= message;
      }
      showFieldErrors(found);
      return;
    }

    running.current = true;
    setBusy(true);
    try {
      await submit(parsed.data);
    } catch (error) {
      showFailure(error);
    } finally {
      running.current = false;
      setBusy(false);
    }
  }

  function field(name: Name): FieldProps {
    return {
      name,
      value: values[name],
      error: errors[name],
      onChange: (value) => {
        setValues((current) => ({ ...current, [name]: value }));
        setErrors((current) => ({ ...current, [name]: undefined }));
      },
    };
  }

  return {
    field,
    formError,
    busy,
    formProps: { ref: formRef, onSubmit, noValidate: true },
    reset: (next: Record<Name, string> = initial) => {
      setValues(next);
      setErrors({});
      setFormError(null);
    },
  };
}
