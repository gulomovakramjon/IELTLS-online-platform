import { esc } from './ui.js';
import { icon } from './icons.js';

export function brandLogoImg(sizeCls = 'h-10 w-10') {
  return `<span class="neu-raised-sm inline-flex ${sizeCls} shrink-0 overflow-hidden rounded-full">
    <img src="./brand/logo-light.jpg" alt="BandPilot IELTS CDI" class="bp-logo-light h-full w-full scale-110 object-cover">
    <img src="./brand/logo-dark.jpg" alt="BandPilot IELTS CDI" class="bp-logo-dark h-full w-full scale-110 object-cover">
  </span>`;
}

export function brandWordmark(sizeCls = 'text-xl') {
  return `<span class="inline-flex items-center gap-2.5 select-none">
    ${brandLogoImg('h-10 w-10')}
    <span class="font-display ${sizeCls} font-bold uppercase tracking-wide leading-none">
      <span class="text-[var(--bp-ink-primary)]">Band</span><span class="bp-lime-text">Pilot</span>
      <span class="ml-1.5 align-middle font-mono text-[10px] font-bold tracking-widest text-[var(--bp-ink-muted)]">CDI</span>
    </span>
  </span>`;
}

export function neuToggleHtml({ id, checked = false, label = 'Toggle' }) {
  return `<button type="button" id="${esc(id)}" role="switch" aria-checked="${checked}" aria-label="${esc(label)}"
    class="neu-inset relative h-8 w-14 shrink-0 cursor-pointer rounded-full p-1 transition-colors">
    <span class="block h-6 w-6 rounded-full transition-transform duration-200 ${checked ? 'translate-x-6 neu-lime-pill' : 'translate-x-0 neu-raised-sm'}"></span>
  </button>`;
}

export function neuProgressHtml(value, max = 100, cls = '') {
  const pct = Math.min(100, Math.max(0, (Number(value || 0) / max) * 100));
  return `<div class="neu-inset-sm h-2.5 w-full overflow-hidden rounded-full ${cls}">
    <div class="h-full rounded-full transition-all duration-300" style="width:${pct}%;background:linear-gradient(90deg,var(--bp-lime-start),var(--bp-lime-end))"></div>
  </div>`;
}

export function neuBandDialHtml(band, id = 'bp-band-dial') {
  const safe = Math.min(9.0, Math.max(5.0, Number(band || 7.0)));
  const angle = ((safe - 5.0) / 4.0) * 270 - 135;
  return `<div class="flex flex-col items-center">
    <div class="relative flex h-44 w-44 items-center justify-center rounded-full border border-dashed border-muted/45">
      <span class="absolute -top-1 left-1/2 h-2 w-2 -translate-x-1/2 rounded-full bg-[var(--bp-lime-start)]"></span>
      <button type="button" id="${esc(id)}" title="Click to adjust target band (5.0 – 9.0)"
        class="neu-dial-ring relative flex h-36 w-36 cursor-pointer items-center justify-center rounded-full">
        <div data-dial-knob class="neu-dial-knob relative flex h-24 w-24 items-center justify-center rounded-full transition-transform duration-300"
          style="transform:rotate(${angle}deg)">
          <span class="absolute left-1/2 top-2.5 h-2.5 w-2.5 -translate-x-1/2 rounded-full bg-[var(--bp-lime-start)] shadow-sm"></span>
        </div>
        <div class="pointer-events-none absolute flex flex-col items-center">
          <span class="text-[10px] font-bold uppercase tracking-widest text-[var(--bp-ink-muted)]">TARGET</span>
          <span data-dial-val class="font-display text-3xl font-bold leading-none text-[var(--bp-ink-primary)]">${safe.toFixed(1)}</span>
        </div>
      </button>
    </div>
  </div>`;
}
