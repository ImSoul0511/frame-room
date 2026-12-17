import { useId, useState } from 'react';
import { useLanguage } from '../lib/i18n';

const formats = {
  vi: new Intl.NumberFormat('vi-VN'),
  en: new Intl.NumberFormat('en-US'),
};

export function MoneyField({
  label,
  value,
  onChange,
  required = false,
}: {
  label: string;
  value: number | string;
  onChange: (digits: string) => void;
  required?: boolean;
}) {
  const id = useId();
  const { language } = useLanguage();
  const format = formats[language];
  // Numeric form models store zero when cleared. Keep an empty field distinct from an explicit 0.
  const [cleared, setCleared] = useState(false);
  const display = value === '' || (cleared && value === 0) ? '' : format.format(Number(value));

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
      <input
        id={id}
        type="text"
        inputMode="numeric"
        required={required}
        value={display}
        onPaste={(event) => {
          const pasted = event.clipboardData.getData('text').trim();
          // Reject negative and fractional amounts instead of silently changing their magnitude.
          if (!/^(?:VND\s*|₫\s*)?(?:\d+|\d{1,3}(?:[.,\s]\d{3})+)(?:\s*(?:VND|₫|đ))?$/i.test(pasted))
            event.preventDefault();
        }}
        onChange={(event) => {
          const input = event.currentTarget;
          const raw = input.value;
          const caret = input.selectionStart ?? raw.length;
          let digits = raw.replace(/\D/g, '');
          let after = raw.slice(caret).replace(/\D/g, '').length;
          const action = (event.nativeEvent as InputEvent).inputType;
          // Deleting a grouping separator should remove the adjacent digit in one keystroke.
          if (raw.length === display.length - 1 && digits === display.replace(/\D/g, '')) {
            const backward = action === 'deleteContentBackward';
            if (backward || action === 'deleteContentForward') {
              const index = digits.length - after - Number(backward);
              digits = digits.slice(0, index) + digits.slice(index + 1);
              if (!backward) after--;
            }
          }
          if (!Number.isSafeInteger(Number(digits))) return;
          const formatted = digits ? format.format(Number(digits)) : '';
          input.value = formatted;
          // Count digits from the right so adding a separator does not move the caret to the end.
          let position = formatted.length;
          while (position && after > 0) {
            if (/\d/.test(formatted[--position])) after--;
          }
          input.setSelectionRange(position, position);
          setCleared(!digits);
          onChange(digits ? String(Number(digits)) : '');
        }}
      />
    </div>
  );
}
