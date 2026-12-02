import { SKILL_LABEL } from './bands.js';

export const esc = (s) =>
  String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const qs = (sel, root = document) => root.querySelector(sel);
export const qsa = (sel, root = document) => [...root.querySelectorAll(sel)];
export const nav = (path) => { location.hash = '#' + path; };
export const loading = (root) => { root.innerHTML = '<p class="text-muted">Loading…</p>'; };

export const fmtDate = (d) =>
  d ? new Date(d).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' }) : '—';
export const fmtClock = (s) => {
  s = Math.max(0, Math.floor(s));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
};

export function toast(message, kind = 'ok') {
  const el = document.createElement('div');
  el.setAttribute('role', 'status');
  el.className = `fixed bottom-5 left-1/2 z-50 max-w-[90vw] -translate-x-1/2 rounded-md border px-4 py-2.5 text-sm font-medium shadow-card ${
    kind === 'error' ? 'border-danger/60 bg-surface-deep text-danger' : 'border-primary/60 bg-surface-deep text-white'
  }`;
  el.textContent = message;
  document.body.appendChild(el);
  setTimeout(() => el.remove(), 4200);
}

export const pageHeader = (title, sub = '') =>
  `<header class="mb-8"><h1 class="font-display text-3xl">${esc(title)}</h1>${sub ? `<p class="mt-1 text-muted">${esc(sub)}</p>` : ''}</header>`;

export const errorCard = (err) =>
  `<div class="card border-danger/40 p-5 text-danger" role="alert">${esc(err?.message || err)}</div>`;

export const emptyCard = (text) => `<div class="card p-6 text-muted">${esc(text)}</div>`;

const CHIPS = {
  pending: ['To do', 'bg-primary-soft text-primary'],
  in_progress: ['In progress', 'bg-primary-soft text-primary'],
  submitted: ['Submitted', 'bg-accent/15 text-accent-ink'],
  reviewed: ['Reviewed', 'bg-success/15 text-success'],
  pending_review: ['Awaiting review', 'bg-accent/15 text-accent-ink'],
  graded: ['Graded', 'bg-success/15 text-success'],
  auto_graded: ['Auto-graded', 'bg-success/15 text-success'],
};
export const statusChip = (s) => {
  const [label, cls] = CHIPS[s] || [s, 'bg-bg text-muted'];
  return `<span class="chip ${cls}">${esc(label)}</span>`;
};
export const skillChip = (s) => `<span class="chip border border-line text-muted">${esc(SKILL_LABEL[s] || s)}</span>`;

export function bandSelect(name, value, { blank = 'Select…' } = {}) {
  const opts = Array.from({ length: 19 }, (_, i) => 9 - i * 0.5);
  return `<select name="${esc(name)}" class="input"><option value="">${blank}</option>${opts
    .map((v) => `<option value="${v}" ${String(value) === String(v) ? 'selected' : ''}>${v.toFixed(1)}</option>`)
    .join('')}</select>`;
}
