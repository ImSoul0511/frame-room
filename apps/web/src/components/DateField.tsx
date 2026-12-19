import { useEffect, useId, useRef, useState } from 'react';
import './date-field.css';

function displayDate(value: string) {
  const match = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/.exec(value);
  return match ? `${match[3]}/${match[2]}/${match[1]} ${match[4]}:${match[5]}` : '';
}

export function parseDateInput(text: string) {
  const match = /^(\d{2})\/(\d{2})\/(\d{4})\s+(\d{2}):(\d{2})$/.exec(text.trim());
  if (!match) return '';
  const [, day, month, year, hour, minute] = match;
  const iso = `${year}-${month}-${day}T${hour}:${minute}`;
  const date = new Date(iso);
  if (
    Number(year) < 1 ||
    Number(hour) > 23 ||
    Number(minute) > 59 ||
    Number.isNaN(date.getTime()) ||
    date.getFullYear() !== Number(year) ||
    date.getMonth() + 1 !== Number(month) ||
    date.getDate() !== Number(day)
  )
    return '';
  return iso;
}

export function DateField({
  label,
  value,
  onChange,
  required = Boolean(onChange),
  error,
}: {
  label: string;
  value: string;
  onChange?: (value: string) => void;
  required?: boolean;
  error?: string;
}) {
  const id = useId();
  const [draft, setDraft] = useState(() => displayDate(value));
  const editing = useRef(false);
  const input = useRef<HTMLInputElement>(null);
  const section = useRef(0);
  const entry = useRef('');
  const ranges = [
    [0, 2],
    [3, 5],
    [6, 10],
    [11, 13],
    [14, 16],
  ] as const;
  const placeholders = ['dd', 'mm', 'yyyy', 'hh', 'mm'];
  const selectSection = (index: number) => {
    section.current = Math.max(0, Math.min(4, index));
    entry.current = '';
    const [start, end] = ranges[section.current];
    requestAnimationFrame(() => input.current?.setSelectionRange(start, end));
  };
  const commitParts = (parts: string[]) => {
    const text = parts.slice(0, 3).join('/') + ' ' + parts.slice(3).join(':');
    setDraft(text);
    onChange?.(parseDateInput(text));
  };
  const picker = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (!editing.current) setDraft(displayDate(value));
  }, [value]);
  const invalid = Boolean(draft && !parseDateInput(draft));
  return (
    <div className="native-field">
      <label htmlFor={id}>
        {label}
        {required && (
          <span className="required-marker" aria-hidden="true">
            {' '}
            *
          </span>
        )}
      </label>
      <div className="date-field-control">
        <input
          id={id}
          ref={input}
          type="text"
          inputMode="numeric"
          placeholder="dd/mm/yyyy hh:mm"
          aria-label={label}
          required={required}
          value={draft}
          readOnly={!onChange}
          disabled={!onChange}
          autoComplete="off"
          maxLength={16}
          onFocus={() => {
            editing.current = true;
            if (onChange) {
              if (!draft) setDraft('dd/mm/yyyy hh:mm');
              selectSection(0);
            }
          }}
          onClick={(e) => {
            if (!onChange) return;
            const caret = e.currentTarget.selectionStart ?? 0;
            selectSection(ranges.findIndex(([, end]) => caret <= end));
          }}
          onKeyDown={(e) => {
            if (!onChange || e.ctrlKey || e.metaKey || e.altKey) return;
            if (e.key === 'Home' || e.key === 'End') {
              e.preventDefault();
              selectSection(e.key === 'Home' ? 0 : ranges.length - 1);
              return;
            }
            const index = section.current;
            const parts = draft.match(/[a-z]+|[0-9]+/gi) ?? [...placeholders];
            while (parts.length < 5) parts.push(placeholders[parts.length]);
            if (
              e.key === 'ArrowLeft' ||
              e.key === 'ArrowRight' ||
              e.key === '/' ||
              e.key === ':' ||
              e.key === ' '
            ) {
              e.preventDefault();
              selectSection(index + (e.key === 'ArrowLeft' ? -1 : 1));
              return;
            }
            if (e.key === 'Tab' && ((e.shiftKey && index > 0) || (!e.shiftKey && index < 4))) {
              e.preventDefault();
              selectSection(index + (e.shiftKey ? -1 : 1));
              return;
            }
            if (e.key === 'Backspace' || e.key === 'Delete') {
              e.preventDefault();
              parts[index] = placeholders[index];
              commitParts(parts);
              selectSection(index);
              return;
            }
            if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
              e.preventDefault();
              const max = [31, 12, 9999, 23, 59][index],
                min = index < 3 ? 1 : 0;
              const current = Number(parts[index]);
              const next =
                (Number.isFinite(current) ? current : min) + (e.key === 'ArrowUp' ? 1 : -1);
              parts[index] = String(next > max ? min : next < min ? max : next).padStart(
                index === 2 ? 4 : 2,
                '0',
              );
              commitParts(parts);
              selectSection(index);
              return;
            }
            if (/^[0-9]$/.test(e.key)) {
              e.preventDefault();
              const digits = (entry.current + e.key).slice(-(index === 2 ? 4 : 2));
              const max = [31, 12, 9999, 23, 59][index];
              if (Number(digits) > max) {
                entry.current = '';
                return;
              }
              parts[index] = digits.padStart(index === 2 ? 4 : 2, '0');
              commitParts(parts);
              const advance =
                digits.length === (index === 2 ? 4 : 2) ||
                (index !== 2 && Number(digits) > Math.floor(max / 10));
              selectSection(advance && index < 4 ? index + 1 : index);
              if (!advance) entry.current = digits;
            }
          }}
          onPaste={
            onChange
              ? (e) => {
                  e.preventDefault();
                  const raw = e.clipboardData.getData('text').trim();
                  const digits = raw.replace(/[^0-9]/g, '');
                  const formatted =
                    digits.length === 12
                      ? digits.slice(0, 2) +
                        '/' +
                        digits.slice(2, 4) +
                        '/' +
                        digits.slice(4, 8) +
                        ' ' +
                        digits.slice(8, 10) +
                        ':' +
                        digits.slice(10, 12)
                      : raw;
                  setDraft(formatted);
                  onChange(parseDateInput(formatted));
                }
              : undefined
          }
          onBlur={(e) => {
            editing.current = false;
            const parsed = parseDateInput(e.target.value);
            if (parsed) setDraft(displayDate(parsed));
          }}
          onChange={
            onChange
              ? (e) => {
                  setDraft(e.target.value);
                  onChange(parseDateInput(e.target.value));
                }
              : undefined
          }
          aria-invalid={error || invalid ? true : undefined}
          aria-describedby={error ? `${id}-error` : undefined}
        />
        {onChange && (
          <>
            <button
              className="date-field-picker-button"
              type="button"
              aria-label={label + ' · dd/mm/yyyy'}
              onClick={() => {
                editing.current = false;
                picker.current?.showPicker();
              }}
            >
              <svg
                aria-hidden="true"
                width="20"
                height="20"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.75"
              >
                <rect x="3" y="5" width="18" height="16" rx="2" />
                <path d="M16 3v4M8 3v4M3 11h18" />
              </svg>
            </button>
            <input
              ref={picker}
              className="date-field-native"
              type="datetime-local"
              aria-hidden="true"
              tabIndex={-1}
              value={value}
              onChange={(e) => {
                setDraft(displayDate(e.target.value));
                onChange(e.target.value);
              }}
            />
          </>
        )}
      </div>
      {error && (
        <small id={`${id}-error`} role="alert">
          {error}
        </small>
      )}
    </div>
  );
}
