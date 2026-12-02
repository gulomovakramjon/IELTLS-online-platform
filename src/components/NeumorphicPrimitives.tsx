// src/components/NeumorphicPrimitives.tsx
import React from 'react';

export function NeuCard({
  children,
  className = '',
}: {
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <div className={`neu-raised rounded-[24px] p-5 sm:p-6 ${className}`}>
      {children}
    </div>
  );
}

export function NeuButton({
  children,
  variant = 'raised',
  active = false,
  onClick,
  className = '',
  type = 'button',
}: {
  children: React.ReactNode;
  variant?: 'raised' | 'lime' | 'ghost';
  active?: boolean;
  onClick?: () => void;
  className?: string;
  type?: 'button' | 'submit';
}) {
  const base =
    variant === 'lime'
      ? 'neu-lime-pill'
      : active
      ? 'neu-pressed text-[var(--bp-lime-start)]'
      : 'neu-raised-sm text-[var(--bp-ink-primary)]';

  return (
    <button
      type={type}
      onClick={onClick}
      className={`${base} inline-flex items-center justify-center gap-2 rounded-2xl px-4 py-2.5 text-sm font-semibold cursor-pointer select-none ${className}`}
    >
      {children}
    </button>
  );
}

export function NeuToggle({
  checked,
  onChange,
  label,
}: {
  checked: boolean;
  onChange: (val: boolean) => void;
  label?: string;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label || 'Toggle'}
      onClick={() => onChange(!checked)}
      className="neu-inset relative h-9 w-16 rounded-full p-1 transition-colors cursor-pointer shrink-0"
    >
      <span
        className={`block h-7 w-7 rounded-full transition-transform duration-200 ${
          checked
            ? 'translate-x-7 neu-lime-pill'
            : 'translate-x-0 neu-raised-sm'
        }`}
      />
    </button>
  );
}

export function NeuProgress({
  value,
  max = 100,
  className = '',
}: {
  value: number;
  max?: number;
  className?: string;
}) {
  const pct = Math.min(100, Math.max(0, (value / max) * 100));
  return (
    <div className={`neu-inset-sm h-2.5 w-full rounded-full overflow-hidden ${className}`}>
      <div
        className="h-full rounded-full transition-all duration-300"
        style={{
          width: `${pct}%`,
          background: 'linear-gradient(90deg, var(--bp-lime-start), var(--bp-lime-end))',
        }}
      />
    </div>
  );
}

export function NeuBandDial({
  band,
  onStep,
}: {
  band: number;
  onStep: () => void;
}) {
  // Maps band 5.0 -> 9.0 across -135deg to +135deg
  const angle = ((band - 5.0) / 4.0) * 270 - 135;
  return (
    <div className="flex flex-col items-center">
      <div className="w-44 h-44 rounded-full border border-dashed border-[var(--bp-ink-muted)]/50 flex items-center justify-center relative">
        <span className="w-2 h-2 rounded-full bg-[var(--bp-lime-start)] absolute -top-1 left-1/2 -translate-x-1/2" />
        <button
          type="button"
          onClick={onStep}
          title="Click to adjust target band"
          className="neu-dial-ring w-36 h-36 rounded-full flex items-center justify-center cursor-pointer"
        >
          <div
            className="neu-dial-knob w-24 h-24 rounded-full relative flex flex-col items-center justify-center transition-transform duration-300"
            style={{ transform: `rotate(${angle}deg)` }}
          >
            <span className="w-2.5 h-2.5 rounded-full bg-[var(--bp-lime-start)] absolute top-2.5 left-1/2 -translate-x-1/2 shadow-sm" />
          </div>
          <div className="pointer-events-none absolute flex flex-col items-center">
            <span className="text-[10px] font-bold tracking-widest uppercase text-[var(--bp-ink-muted)]">
              TARGET
            </span>
            <span className="font-display text-3xl font-bold text-[var(--bp-ink-primary)] leading-none">
              {band.toFixed(1)}
            </span>
          </div>
        </button>
      </div>
    </div>
  );
}
