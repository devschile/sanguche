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
  /** Message shown when the user enters a value above `max`. */
  maxMessage?: string;
  /** Message shown when the user enters a value below `min`. */
  minMessage?: string;
  /** Message shown when the user enters non-numeric text or leaves the field empty. */
  invalidMessage?: string;
  disabled?: boolean;
  'data-testid'?: string;
  onValueChange: (next: number) => void;
}

function parseIntStrict(raw: string): number | null {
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
  maxMessage,
  minMessage,
  invalidMessage,
  disabled = false,
  'data-testid': testId,
  onValueChange,
}: DaysNumberInputProps): ReactNode {
  const generatedId = useId();
  const inputId = id ?? `${name}-${generatedId}`;
  const hintId = hint ? `${inputId}-hint` : undefined;

  // Draft holds whatever the user is typing. Invalid/out-of-range drafts are
  // committed on blur/Enter so the field never fights the cursor, while valid
  // in-range integers propagate immediately for live KPI feedback.
  const [draft, setDraft] = useState<string>(() => String(value));
  const [prevValue, setPrevValue] = useState<number>(value);
  const [message, setMessage] = useState<string | null>(null);
  const [selfCommittedValue, setSelfCommittedValue] = useState<number | null>(null);

  if (prevValue !== value) {
    setPrevValue(value);
    setDraft(String(value));
    if (selfCommittedValue === value) {
      setSelfCommittedValue(null);
    } else {
      setMessage(null);
      setSelfCommittedValue(null);
    }
  }

  const messageId = message ? `${inputId}-message` : undefined;
  const describedBy = [hintId, messageId].filter(Boolean).join(' ') || undefined;

  const maxMessageText =
    maxMessage ?? `El máximo es ${max} ${max === 1 ? 'día' : 'días'}. Se ajustó a ${max}.`;
  const minMessageText =
    minMessage ?? `El mínimo es ${min} ${min === 1 ? 'día' : 'días'}. Se ajustó a ${min}.`;
  const invalidText =
    invalidMessage ?? `Ingresa un número entero entre ${min} y ${max}. Se mantuvo ${value}.`;

  const commit = (raw: string): void => {
    const parsed = parseIntStrict(raw);
    if (parsed === null) {
      setDraft(String(value));
      setMessage(invalidText);
      return;
    }
    if (parsed > max) {
      setDraft(String(max));
      setMessage(maxMessageText);
      if (max !== value) {
        setSelfCommittedValue(max);
        onValueChange(max);
      }
      return;
    }
    if (parsed < min) {
      setDraft(String(min));
      setMessage(minMessageText);
      if (min !== value) {
        setSelfCommittedValue(min);
        onValueChange(min);
      }
      return;
    }
    setDraft(String(parsed));
    setMessage(null);
    if (parsed !== value) {
      onValueChange(parsed);
    }
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLInputElement>): void => {
    if (event.ctrlKey || event.metaKey || event.altKey) {
      return;
    }

    if (event.key === 'ArrowUp') {
      event.preventDefault();
      const base = parseIntStrict(draft) ?? value;
      const next = Math.max(min, Math.min(max, base + 1));
      setDraft(String(next));
      setMessage(null);
      if (next !== value) {
        onValueChange(next);
      }
      return;
    }

    if (event.key === 'ArrowDown') {
      event.preventDefault();
      const base = parseIntStrict(draft) ?? value;
      const next = Math.max(min, Math.min(max, base - 1));
      setDraft(String(next));
      setMessage(null);
      if (next !== value) {
        onValueChange(next);
      }
      return;
    }

    if (event.key === 'Enter') {
      commit(draft);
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
      setMessage(invalidText);
      return;
    }
    const inputEl = event.currentTarget;
    const start = inputEl.selectionStart ?? draft.length;
    const end = inputEl.selectionEnd ?? draft.length;
    const candidate = `${draft.slice(0, start)}${pasted}${draft.slice(end)}`;
    const parsed = parseIntStrict(candidate);
    if (parsed === null) {
      setMessage(invalidText);
      return;
    }
    if (parsed < min) {
      setMessage(minMessageText);
      return;
    }
    if (parsed > max) {
      setDraft(String(max));
      setMessage(maxMessageText);
      if (max !== value) {
        setSelfCommittedValue(max);
        onValueChange(max);
      }
      return;
    }
    setDraft(String(parsed));
    setMessage(null);
    if (parsed !== value) {
      onValueChange(parsed);
    }
  };

  const handleDrop = (event: DragEvent<HTMLInputElement>): void => {
    event.preventDefault();
  };

  const handleChange = (event: ChangeEvent<HTMLInputElement>): void => {
    const raw = event.target.value;
    setDraft(raw);
    const parsed = parseIntStrict(raw);
    if (parsed !== null && parsed >= min && parsed <= max) {
      setMessage(null);
      if (parsed !== value) {
        onValueChange(parsed);
      }
    }
  };

  const handleBlur = (): void => {
    if (draft === String(value)) {
      setMessage(null);
      return;
    }
    commit(draft);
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
        aria-describedby={describedBy}
        aria-invalid={message ? 'true' : undefined}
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
      {message ? (
        <p
          id={messageId}
          role="alert"
          className="ch-field-hint"
          style={{ color: 'var(--color-status-warning)' }}
          data-testid={testId ? `${testId}-message` : undefined}
        >
          {message}
        </p>
      ) : null}
    </div>
  );
}
