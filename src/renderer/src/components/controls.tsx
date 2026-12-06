import type { NumericSettingField } from "../lib/view";
import { clampSetting } from "../lib/view";

interface ToggleProps {
  checked: boolean;
  onChange: (next: boolean) => void;
  label: string;
}

export function Toggle({ checked, onChange, label }: ToggleProps) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      onClick={() => onChange(!checked)}
      className={`no-drag relative flex h-5 w-9 shrink-0 items-center rounded-full border px-0.5 transition-colors duration-200 ${
        checked
          ? "border-accent bg-accent"
          : "border-line-strong bg-input hover:border-faint"
      }`}
    >
      <span
        className={`block h-3.5 w-3.5 rounded-full transition-transform duration-200 ${
          checked ? "bg-on-accent" : "bg-muted"
        }`}
        style={{ transform: checked ? "translateX(16px)" : "translateX(0)" }}
      />
    </button>
  );
}

interface StepperProps {
  field: NumericSettingField;
  value: number;
  onChange: (next: number) => void;
  label: string;
}

export function Stepper({ field, value, onChange, label }: StepperProps) {
  const commit = (next: number): void => {
    const clamped = clampSetting(field, next);
    if (clamped !== null) onChange(clamped);
  };

  return (
    <div
      className="no-drag flex h-7 items-center overflow-hidden rounded-[10px] border border-line bg-input"
      role="group"
      aria-label={label}
    >
      <button
        type="button"
        aria-label={`Decrease ${label}`}
        onClick={() => commit(value - 1)}
        className="flex h-full w-7 items-center justify-center text-muted transition-colors duration-200 hover:bg-elevated hover:text-ink"
      >
        <span aria-hidden="true" className="text-[15px] leading-none">
          −
        </span>
      </button>
      <input
        type="number"
        inputMode="numeric"
        aria-label={label}
        value={Number.isFinite(value) ? value : ""}
        min={1}
        onChange={(event) => {
          const parsed = Number(event.target.value);
          if (Number.isFinite(parsed) && event.target.value !== "") commit(parsed);
        }}
        onBlur={(event) => {
          const parsed = Number(event.target.value);
          const clamped = clampSetting(field, parsed);
          if (clamped !== null) commit(clamped);
          else event.currentTarget.value = String(value);
        }}
        className="tabular h-full w-[38px] border-x border-line bg-transparent text-center text-[12px] text-ink"
      />
      <button
        type="button"
        aria-label={`Increase ${label}`}
        onClick={() => commit(value + 1)}
        className="flex h-full w-7 items-center justify-center text-muted transition-colors duration-200 hover:bg-elevated hover:text-ink"
      >
        <span aria-hidden="true" className="text-[15px] leading-none">
          +
        </span>
      </button>
    </div>
  );
}
