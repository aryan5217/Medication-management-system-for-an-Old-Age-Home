import React from 'react';
import { Delete, RotateCcw } from 'lucide-react';

interface PinKeypadProps {
  value: string;
  onChange: (next: string) => void;
  onSubmit?: () => void;
  maxLength?: number;
  minLength?: number;
  disabled?: boolean;
  label?: string;
}

/**
 * Adapted from 21st MCP PIN Keypad Unlock (id 22111) into MedAlert tokens
 * with elderly-friendly high-contrast 60px+ circular touch targets.
 */
export const PinKeypad: React.FC<PinKeypadProps> = ({
  value,
  onChange,
  onSubmit,
  maxLength = 6,
  minLength = 4,
  disabled = false,
  label = 'Enter your PIN',
}) => {
  const digits = ['1', '2', '3', '4', '5', '6', '7', '8', '9'];

  const append = (d: string) => {
    if (disabled || value.length >= maxLength) return;
    onChange(value + d);
  };

  const backspace = () => {
    if (disabled || value.length === 0) return;
    onChange(value.slice(0, -1));
  };

  const clearAll = () => {
    if (disabled) return;
    onChange('');
  };

  return (
    <div className="space-y-5">
      <div className="text-center space-y-2">
        <p className="text-base font-semibold text-ink">{label}</p>
        <div
          className="flex justify-center gap-3 py-1"
          aria-live="polite"
          aria-label={`${value.length} of ${maxLength} PIN digits entered`}
        >
          {Array.from({ length: Math.max(minLength, Math.min(maxLength, Math.max(4, value.length))) }).map((_, idx) => {
            const filled = idx < value.length;
            return (
              <span
                key={idx}
                className={`h-4 w-4 rounded-full border-2 transition-colors duration-micro ${
                  filled ? 'bg-accent border-accent' : 'bg-surface border-muted/50'
                }`}
              />
            );
          })}
        </div>
        <label className="sr-only" htmlFor="resident-pin-keyboard-input">
          Numeric PIN
        </label>
        <input
          id="resident-pin-keyboard-input"
          type="password"
          inputMode="numeric"
          pattern="[0-9]*"
          autoComplete="one-time-code"
          disabled={disabled}
          value={value}
          onChange={(e) => onChange(e.target.value.replace(/\D/g, '').slice(0, maxLength))}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && value.length >= minLength && onSubmit) {
              e.preventDefault();
              onSubmit();
            }
          }}
          placeholder="Or type 4–6 digit PIN"
          className={`mx-auto block w-64 rounded-input border border-rule bg-surface px-4 py-2.5 text-center text-ink focus:border-accent ${
            value.length > 0 ? 'font-mono text-lg tracking-[0.28em]' : 'text-sm font-sans'
          }`}
        />
      </div>

      <div className="grid grid-cols-3 gap-3 max-w-[260px] mx-auto place-items-center">
        {digits.map((digit) => (
          <button
            key={digit}
            type="button"
            disabled={disabled}
            onClick={() => append(digit)}
            className="flex h-16 w-16 items-center justify-center rounded-full border-2 border-rule bg-surface text-2xl font-display font-bold text-ink shadow-sm hover:border-accent hover:bg-paper-2 active:scale-95 transition-[transform,background-color,border-color] duration-micro disabled:opacity-50"
          >
            {digit}
          </button>
        ))}

        <button
          type="button"
          disabled={disabled || value.length === 0}
          onClick={clearAll}
          aria-label="Clear PIN"
          title="Clear"
          className="flex h-16 w-16 items-center justify-center rounded-full border border-rule bg-paper-2 text-ink-2 hover:bg-paper-3 disabled:opacity-40 transition-colors duration-micro"
        >
          <RotateCcw className="h-5 w-5" />
        </button>

        <button
          type="button"
          disabled={disabled}
          onClick={() => append('0')}
          className="flex h-16 w-16 items-center justify-center rounded-full border-2 border-rule bg-surface text-2xl font-display font-bold text-ink shadow-sm hover:border-accent hover:bg-paper-2 active:scale-95 transition-[transform,background-color,border-color] duration-micro disabled:opacity-50"
        >
          0
        </button>

        <button
          type="button"
          disabled={disabled || value.length === 0}
          onClick={backspace}
          aria-label="Backspace digit"
          title="Backspace"
          className="flex h-16 w-16 items-center justify-center rounded-full border border-rule bg-paper-2 text-ink-2 hover:bg-paper-3 disabled:opacity-40 transition-colors duration-micro"
        >
          <Delete className="h-6 w-6" />
        </button>
      </div>
    </div>
  );
};
