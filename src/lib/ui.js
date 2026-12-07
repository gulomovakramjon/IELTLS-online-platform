import { SKILL_LABEL } from './bands.js';
import { renderSkeleton } from './skeletons.js';

export const esc = (s) =>
  String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const qs = (sel, root = document) => root.querySelector(sel);
export const qsa = (sel, root = document) => [...root.querySelectorAll(sel)];
export const nav = (path) => { location.hash = '#' + path; };
export const loading = (root, preset = 'dashboard', opts = {}) => {
  if (!root) return;
  root.innerHTML = renderSkeleton(preset, opts);
};

export const fmtDate = (d) =>
  d ? new Date(d).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' }) : '—';
export const fmtClock = (s) => {
  s = Math.max(0, Math.floor(s));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
};

export function toast(message, kind = 'ok') {
  const el = document.createElement('div');
  el.setAttribute('role', 'status');
  el.className = `neu-raised fixed bottom-20 lg:bottom-6 left-1/2 z-50 max-w-[90vw] -translate-x-1/2 rounded-2xl px-5 py-3 text-sm font-semibold ${
    kind === 'error' ? 'text-[var(--bp-danger)]' : 'text-[var(--bp-ink-primary)]'
  }`;
  el.textContent = message;
  document.body.appendChild(el);
  setTimeout(() => el.remove(), 4200);
}

export const pageHeader = (title, sub = '') =>
  `<header class="mb-7"><h1 class="font-display text-3xl font-bold uppercase tracking-wide text-[var(--bp-ink-primary)] sm:text-4xl">${esc(title)}</h1>${sub ? `<p class="mt-1.5 text-sm text-[var(--bp-ink-secondary)] sm:text-base">${esc(sub)}</p>` : ''}</header>`;

export const errorCard = (err) =>
  `<div class="neu-raised rounded-[24px] p-5 text-sm font-semibold text-[var(--bp-danger)]" role="alert">${esc(err?.message || err)}</div>`;

export const emptyCard = (text) => `<div class="neu-inset rounded-[24px] p-6 text-sm text-[var(--bp-ink-secondary)]">${esc(text)}</div>`;

const CHIPS = {
  pending: ['To do', 'neu-raised-sm text-[var(--bp-ink-secondary)]'],
  in_progress: ['In progress', 'neu-pressed text-[var(--bp-amber)]'],
  submitted: ['Submitted', 'neu-pressed text-[var(--bp-amber)]'],
  reviewed: ['Reviewed', 'neu-lime-pill'],
  pending_review: ['Awaiting review', 'neu-pressed text-[var(--bp-amber)]'],
  graded: ['Graded', 'neu-lime-pill'],
  auto_graded: ['Auto-graded', 'neu-lime-pill'],
};
export const statusChip = (s) => {
  const [label, cls] = CHIPS[s] || [s, 'neu-raised-sm text-[var(--bp-ink-secondary)]'];
  return `<span class="chip ${cls}">${esc(label)}</span>`;
};
export const skillChip = (s) => `<span class="chip neu-raised-sm text-[var(--bp-ink-primary)]">${esc(SKILL_LABEL[s] || s)}</span>`;

export function bandSelect(name, value, { blank = 'Select…' } = {}) {
  const opts = Array.from({ length: 19 }, (_, i) => 9 - i * 0.5);
  return `<select name="${esc(name)}" class="input font-mono"><option value="">${blank}</option>${opts
    .map((v) => `<option value="${v}" ${String(value) === String(v) ? 'selected' : ''}>${v.toFixed(1)}</option>`)
    .join('')}</select>`;
}
