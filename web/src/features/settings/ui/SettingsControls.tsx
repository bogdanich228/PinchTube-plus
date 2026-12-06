import type { ReactNode } from 'react';

import { Select } from '../../../shared/ui/Common';
import { colourOf, isCustomColour, type ColourPreset } from '../../../shared/theme/accent';

/** One setting: its name and explanation on the left, the control on the right. */
export function Row({
  label,
  hint,
  children,
  disabled = false,
}: {
  label: string;
  hint?: string;
  children: ReactNode;
  disabled?: boolean;
}) {
  return (
    <div className={disabled ? 'settings-row is-disabled' : 'settings-row'}>
      <div className="grow">
        <div className="label">{label}</div>
        {hint ? <div className="hint">{hint}</div> : null}
      </div>
      <div style={{ flexShrink: 0 }}>{children}</div>
    </div>
  );
}

export function Toggle({
  checked,
  onChange,
  disabled = false,
}: {
  checked: boolean;
  onChange: (value: boolean) => void;
  disabled?: boolean;
}) {
  return (
    <label className={disabled ? 'switch is-disabled' : 'switch'}>
      <input type="checkbox" checked={checked} disabled={disabled} onChange={(event) => onChange(event.target.checked)} />
      <span className="track" />
    </label>
  );
}

export function NumberField({
  value,
  onChange,
  min,
  max,
  step = 1,
  suffix,
}: {
  value: number;
  onChange: (value: number) => void;
  min?: number;
  max?: number;
  step?: number;
  suffix?: string;
}) {
  return (
    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
      <input
        className="input"
        type="number"
        value={value}
        min={min}
        max={max}
        step={step}
        style={{ width: 110, height: 38 }}
        onChange={(event) => {
          const parsed = Number(event.target.value);
          if (Number.isFinite(parsed)) onChange(parsed);
        }}
      />
      {suffix ? <span className="muted" style={{ fontSize: 13 }}>{suffix}</span> : null}
    </span>
  );
}

export function Choice<T extends string>({
  value,
  onChange,
  options,
  width = 230,
}: {
  value: T;
  onChange: (value: T) => void;
  options: { value: T; label: string }[];
  width?: number;
}) {
  return (
    <Select
      className="select"
      style={{ width, height: 38 }}
      wrapStyle={{ maxWidth: '100%' }}
      value={value}
      options={options}
      onChange={(next) => {
        const option = options.find(({ value }) => value === next);
        if (option) onChange(option.value);
      }}
    />
  );
}

export function ColourPicker({
  value,
  onChange,
  presets,
  fallback,
  label,
}: {
  value: string;
  onChange: (value: string) => void;
  presets: ColourPreset[];
  fallback: string;
  label: string;
}) {
  const custom = isCustomColour(value);
  return (
    <div className="accent-picker" role="radiogroup" aria-label={label}>
      {presets.map((preset) => (
        <button key={preset.id} type="button" role="radio" aria-checked={value === preset.id} aria-label={preset.label} title={preset.label} className={value === preset.id ? 'accent-swatch is-selected' : 'accent-swatch'} style={{ background: preset.color }} onClick={() => onChange(preset.id)} />
      ))}
      <label className={custom ? 'accent-swatch accent-custom is-selected' : 'accent-swatch accent-custom'} title="Custom colour" style={custom ? { background: value } : undefined}>
        <input type="color" aria-label="Custom colour" value={colourOf(presets, value, fallback)} onChange={(event) => onChange(event.target.value)} />
      </label>
    </div>
  );
}
