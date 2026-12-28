'use client';

import {
  useId,
  useState,
  type ChangeEvent,
  type ClipboardEvent,
  type DragEvent,
  type KeyboardEvent,
  type ReactNode,
} from 'react';

export interface DaysNumberInputProps {
  id?: string;
  label: string;
  name: string;
  value: number;
  min: number;
  max: number;
  hint?: string;
  disabled?: boolean;
  'data-testid'?: string;
  onValueChange: (next: number) => void;
}

function parseDigits(raw: string): number | null {
  if (!/^\d+$/u.test(raw)) {
    return null;
  }
  const parsed = Number.parseInt(raw, 10);
  return Number.isNaN(parsed) ? null : parsed;
}

export function DaysNumberInput({
  id,
  label,
  name,
  value,
  min,
  max,
  hint,
  disabled = false,
  'data-testid': testId,
  onValueChange,
}: DaysNumberInputProps): ReactNode {
  const generatedId = useId();
  const inputId = id ?? `${name}-${generatedId}`;
  const hintId = hint ? `${inputId}-hint` : undefined;

  const [draft, setDraft] = useState<string>(() => String(value));
  const [prevValue, setPrevValue] = useState<number>(value);

  if (prevValue !== value) {
    setPrevValue(value);
    setDraft(String(value));
  }

  const commitIfValid = (raw: string): void => {
    const parsed = parseDigits(raw);
    if (parsed === null || parsed < min) {
      setDraft(String(value));
      return;
    }
    const clamped = Math.min(max, parsed);
    setDraft(String(clamped));
    if (clamped !== value) {
      onValueChange(clamped);
    }
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLInputElement>): void => {
    if (event.ctrlKey || event.metaKey || event.altKey) {
      return;
    }

    if (event.key === 'ArrowUp') {
      event.preventDefault();
      const base = parseDigits(draft) ?? value;
      const next = Math.max(min, Math.min(max, base + 1));
      setDraft(String(next));
      if (next !== value) {
        onValueChange(next);
      }
      return;
    }

    if (event.key === 'ArrowDown') {
      event.preventDefault();
      const base = parseDigits(draft) ?? value;
      const next = Math.max(min, Math.min(max, base - 1));
      setDraft(String(next));
      if (next !== value) {
        onValueChange(next);
      }
      return;
    }

    if (event.key === 'Enter') {
      commitIfValid(draft);
      return;
    }

    if (event.key.length === 1) {
      if (!/^[0-9]$/u.test(event.key)) {
        event.preventDefault();
        return;
      }
      if (min >= 1 && event.key === '0') {
        const inputEl = event.currentTarget;
        const start = inputEl.selectionStart ?? draft.length;
        const end = inputEl.selectionEnd ?? draft.length;
        const nextText = `${draft.slice(0, start)}0${draft.slice(end)}`;
        if (nextText.startsWith('0')) {
          event.preventDefault();
        }
      }
    }
  };

  const handlePaste = (event: ClipboardEvent<HTMLInputElement>): void => {
    event.preventDefault();
    const pasted = event.clipboardData.getData('text').trim();
    if (!/^\d+$/u.test(pasted)) {
      return;
    }
    const inputEl = event.currentTarget;
    const start = inputEl.selectionStart ?? draft.length;
    const end = inputEl.selectionEnd ?? draft.length;
    const candidate = `${draft.slice(0, start)}${pasted}${draft.slice(end)}`;
    const parsed = parseDigits(candidate);
    if (parsed === null || parsed < min) {
      return;
    }
    const clamped = Math.min(max, parsed);
    setDraft(String(clamped));
    if (clamped !== value) {
      onValueChange(clamped);
    }
  };

  const handleDrop = (event: DragEvent<HTMLInputElement>): void => {
    event.preventDefault();
  };

  const handleChange = (event: ChangeEvent<HTMLInputElement>): void => {
    const raw = event.target.value;
    if (raw === '') {
      setDraft('');
      return;
    }
    if (!/^\d+$/u.test(raw)) {
      return;
    }
    const parsed = parseDigits(raw);
    if (parsed === null || parsed < min) {
      return;
    }
    const clamped = Math.min(max, parsed);
    setDraft(String(clamped));
    if (clamped !== value) {
      onValueChange(clamped);
    }
  };

  const handleBlur = (): void => {
    commitIfValid(draft);
  };

  return (
    <div className="ch-field">
      <label htmlFor={inputId} className="ch-field-label">
        {label}
      </label>
      <input
        id={inputId}
        name={name}
        type="text"
        inputMode="numeric"
        pattern="[0-9]*"
        autoComplete="off"
        spellCheck={false}
        disabled={disabled}
        aria-describedby={hintId}
        data-testid={testId}
        className="ch-field-input"
        value={draft}
        onKeyDown={handleKeyDown}
        onBeforeInput={(event) => {
          const native = event.nativeEvent as Event & { data?: string | null };
          if (typeof native.data === 'string' && /[^0-9]/u.test(native.data)) {
            event.preventDefault();
          }
        }}
        onPaste={handlePaste}
        onDrop={handleDrop}
        onChange={handleChange}
        onBlur={handleBlur}
      />
      {hint ? (
        <p id={hintId} className="ch-field-hint">
          {hint}
        </p>
      ) : null}
    </div>
  );
}
