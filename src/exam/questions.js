import { esc } from '../lib/ui.js';
import { wordCount } from '../lib/bands.js';

export const optVal = (o) => String(o).split('.')[0].trim();
const TF = { TFNG: ['TRUE', 'FALSE', 'NOT GIVEN'], YNNG: ['YES', 'NO', 'NOT GIVEN'] };

function control(q, v, review) {
  const n = q.n;
  const dis = review ? 'disabled' : '';
  if (TF[q.type] || q.type === 'MCQ') {
    const opts = TF[q.type] ? TF[q.type].map((x) => [x, x]) : (q.options || []).map((o) => [optVal(o), o]);
    return `<div class="mt-3 grid gap-2" role="radiogroup" aria-label="Question ${n}">${opts.map(([val, label]) => `
      <label class="flex cursor-pointer items-start gap-3 rounded-md border border-line px-3 py-2 hover:bg-primary-soft has-[:checked]:border-primary has-[:checked]:bg-primary-soft">
        <input type="radio" class="mt-1 accent-primary" name="q${n}" value="${esc(val)}" ${v === val ? 'checked' : ''} ${dis}>
        <span>${esc(label)}</span></label>`).join('')}</div>`;
  }
  if (q.type === 'gap_fill') {
    const limit = q.word_limit;
    const wc = wordCount(v);
    return `<div class="mt-3 flex flex-wrap items-center gap-3">
      <input type="text" class="input max-w-xs" name="q${n}" value="${esc(v || '')}" data-gap data-limit="${limit || ''}"
        spellcheck="false" autocomplete="off" autocorrect="off" autocapitalize="off" aria-label="Answer for question ${n}" ${dis}>
      ${limit ? `<span class="text-sm ${wc > limit ? 'text-danger' : 'text-muted'}" data-wc="${n}">No more than ${limit} word${limit > 1 ? 's' : ''} (${wc})</span>` : ''}
    </div>`;
  }
  // matching_headings, map_labeling, or any other "pick from a list"
  return `<select class="input mt-3 max-w-md" name="q${n}" aria-label="Answer for question ${n}" ${dis}>
    <option value="">Select…</option>
    ${(q.options || []).map((o) => `<option value="${esc(optVal(o))}" ${v === optVal(o) ? 'selected' : ''}>${esc(o)}</option>`).join('')}
  </select>`;
}

export function renderQuestions(questions, { answers = {}, flags = new Set(), results = null } = {}) {
  let lastGroup = null;
  const byN = results ? Object.fromEntries(results.map((r) => [r.n, r])) : null;
  return questions.map((q) => {
    let group = '';
    if (q.group && q.group !== lastGroup) {
      group = `<div class="mb-3 mt-6 rounded-md bg-primary-soft px-4 py-3 text-sm first:mt-0">${esc(q.group)}</div>`;
      lastGroup = q.group;
    }
    const r = byN?.[q.n];
    const flagged = flags.has(q.n);
    const flagBtn = results ? '' :
      `<button type="button" data-flag="${q.n}" class="btn btn-quiet px-2 py-1 text-xs" aria-pressed="${flagged}">${flagged ? 'Flagged' : 'Flag'}</button>`;
    const verdict = r ? `<p class="mt-3 text-sm font-medium ${r.correct ? 'text-success' : 'text-danger'}">
        ${r.correct ? 'Correct' : `Incorrect — your answer: ${esc(r.given || '(blank)')}. Correct answer: <span class="text-ink">${esc(r.answer)}</span>`}
        ${r.category ? `<span class="chip ml-1 border border-line text-muted">${esc(String(r.category).replace('_', ' '))}</span>` : ''}
      </p>` : '';
    return `${group}<section id="q-${q.n}" data-q="${q.n}" class="card mb-3 scroll-mt-4 p-4 ${r ? 'cursor-pointer' : ''}">
      <div class="flex items-start gap-3">
        <span class="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-primary text-sm font-semibold text-on-primary">${q.n}</span>
        <p class="min-w-0 flex-1 pt-1">${esc(q.prompt || '')}</p>${flagBtn}
      </div>${control(q, answers[q.n], !!results)}${verdict}</section>`;
  }).join('');
}

export function bindQuestions(container, { answers, flags, onChange }) {
  container.addEventListener('input', (e) => {
    const t = e.target;
    const m = /^q(\d+)$/.exec(t.name || '');
    if (!m) return;
    const n = Number(m[1]);
    answers[n] = t.value;
    if (t.hasAttribute('data-gap') && t.dataset.limit) {
      const lim = Number(t.dataset.limit);
      const wc = wordCount(t.value);
      const el = container.querySelector(`[data-wc="${n}"]`);
      if (el) {
        el.textContent = `No more than ${lim} word${lim > 1 ? 's' : ''} (${wc})`;
        el.classList.toggle('text-danger', wc > lim);
        el.classList.toggle('text-muted', wc <= lim);
      }
    }
    onChange(n);
  });
  container.addEventListener('click', (e) => {
    const f = e.target.closest('[data-flag]');
    if (!f) return;
    const n = Number(f.dataset.flag);
    if (flags.has(n)) flags.delete(n); else flags.add(n);
    f.textContent = flags.has(n) ? 'Flagged' : 'Flag';
    f.setAttribute('aria-pressed', String(flags.has(n)));
    onChange(n);
  });
}

export function bindReview(container, onSelect) {
  container.addEventListener('click', (e) => {
    const s = e.target.closest('[data-q]');
    if (s) onSelect(Number(s.dataset.q));
  });
}

export const isAnswered = (v) => String(v ?? '').trim() !== '';

export function navItems(questions, answers, flags, current) {
  return questions.map((q) => ({
    id: q.n,
    label: String(q.n),
    state: flags.has(q.n) ? 'flagged' : isAnswered(answers[q.n]) ? 'answered' : 'none',
    current: q.n === current,
  }));
}

export function reviewNavItems(results) {
  return results.map((r) => ({ id: r.n, label: String(r.n), state: r.correct ? 'correct' : 'wrong' }));
}

export function goTo(container, n) {
  container.querySelector(`#q-${n}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
}

export function summaryCard(result) {
  return `<div class="card mb-4 p-5">
    <p class="text-sm text-muted">Result</p>
    <p class="mt-1 font-display text-3xl">${result.correct} / ${result.total} correct · Band ${result.band_score != null ? Number(result.band_score).toFixed(1) : '–'}</p>
    <p class="mt-1 text-sm text-muted">Raw score scaled to 40: ${result.raw_score}. Select any question to see the evidence.</p>
  </div>`;
}
