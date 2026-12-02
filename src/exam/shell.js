import { esc, qs, fmtClock, nav } from '../lib/ui.js';
import { icon } from '../lib/icons.js';

const FONT_SIZES = [16, 18, 20, 22, 24];

/**
 * Clinical CDI Exam Shell: fixed top bar (timer, A-/A+, volume, submit) + recessed bottom question palette.
 * Automatically strips shadows in [data-theme="contrast"] via neumorphism.css.
 */
export function createShell(root, { title, audio = false, submit = true, exitTo = '/student' }) {
  root.dataset.shell = '';
  root.innerHTML = `
  <div class="flex h-screen flex-col bg-[var(--bp-canvas)] text-[var(--bp-ink-primary)]" id="x-root">
    <header class="neu-raised z-10 flex flex-wrap items-center gap-3 px-4 py-2.5">
      <button class="btn btn-secondary px-3 py-1.5 text-xs" data-x="exit">${icon('arrowLeft', 'h-3.5 w-3.5')}<span>Exit</span></button>
      <h1 class="min-w-0 flex-1 truncate font-display text-lg font-bold uppercase tracking-wide">${esc(title)}</h1>
      <div id="x-timer" class="neu-inset min-w-[6.5rem] rounded-xl px-3 py-1 text-center font-mono text-base font-bold tabular-nums" aria-label="Time">--:--</div>
      <div class="neu-inset flex items-center gap-0.5 rounded-xl p-1" role="group" aria-label="Text size">
        <button class="rounded-lg px-2 py-0.5 font-mono text-xs font-bold cursor-pointer" data-x="fs-" aria-label="Smaller text">A-</button>
        <button class="rounded-lg px-2 py-0.5 font-mono text-xs font-bold cursor-pointer" data-x="fs+" aria-label="Larger text">A+</button>
      </div>
      ${audio ? `<label class="flex items-center gap-2 text-xs font-semibold text-[var(--bp-ink-secondary)]">${icon('volume', 'h-4 w-4')} <input id="x-vol" type="range" min="0" max="1" step="0.05" value="0.8" class="neu-range w-24"></label>` : ''}
      ${submit ? `<button class="btn btn-primary px-4 py-1.5 text-xs" id="x-submit" data-x="submit">Submit Exam</button>` : ''}
    </header>
    <main id="x-main" class="reading-scale min-h-0 flex-1 overflow-hidden" style="font-size:var(--bp-reading-size)"></main>
    <footer class="neu-raised z-10 px-4 py-2.5">
      <nav id="x-nav" class="neu-inset flex flex-wrap items-center gap-1.5 rounded-2xl p-2" aria-label="Question navigator"></nav>
      <p class="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-[11px] font-semibold text-[var(--bp-ink-muted)]">
        <span><b class="inline-block h-2.5 w-2.5 rounded-full bg-[var(--bp-lime-start)] align-middle"></b> Answered</span>
        <span><b class="inline-block h-2.5 w-2.5 rounded-full border border-[var(--bp-ink-muted)] align-middle"></b> Unanswered</span>
        <span><b class="inline-block h-2.5 w-2.5 rounded-full bg-[var(--bp-amber)] align-middle"></b> Flagged</span>
      </p>
    </footer>
  </div>`;

  const el = qs('#x-root', root);
  const main = qs('#x-main', el);
  const handlers = {};
  let fs = 1;

  el.addEventListener('click', (e) => {
    const b = e.target.closest('[data-x]');
    if (!b) return;
    const a = b.dataset.x;
    if (a === 'fs+') { fs = Math.min(FONT_SIZES.length - 1, fs + 1); main.style.fontSize = FONT_SIZES[fs] + 'px'; }
    else if (a === 'fs-') { fs = Math.max(0, fs - 1); main.style.fontSize = FONT_SIZES[fs] + 'px'; }
    else if (a === 'exit') {
      const ok = handlers.exit ? handlers.exit() : confirm('Leave this exam? Your unsent answers will be lost.');
      if (ok) nav(exitTo);
    } else if (a === 'submit') handlers.submit?.();
    else if (a === 'nav') handlers.nav?.(b.dataset.id);
  });

  return {
    el,
    main,
    onSubmit: (fn) => { handlers.submit = fn; },
    onNav: (fn) => { handlers.nav = fn; },
    onExit: (fn) => { handlers.exit = fn; },
    onVolume(fn) { qs('#x-vol', el)?.addEventListener('input', (e) => fn(Number(e.target.value))); },
    setTimer(text, urgent = false) {
      const t = qs('#x-timer', el);
      t.textContent = text;
      t.classList.toggle('text-[var(--bp-danger)]', urgent);
    },
    setSubmit({ label, disabled } = {}) {
      const b = qs('#x-submit', el);
      if (!b) return;
      if (label != null) b.textContent = label;
      if (disabled != null) b.disabled = disabled;
    },
    setNav(items) {
      const cls = {
        answered: 'neu-lime-pill',
        flagged: 'neu-pressed text-[var(--bp-amber)]',
        correct: 'neu-lime-pill',
        wrong: 'neu-pressed text-[var(--bp-danger)]',
        none: 'neu-raised-sm text-[var(--bp-ink-primary)]',
      };
      qs('#x-nav', el).innerHTML = items.map((i) => `
        <button data-x="nav" data-id="${esc(i.id)}" class="h-9 min-w-[2.25rem] rounded-xl px-2 font-mono text-xs font-bold tabular-nums cursor-pointer ${cls[i.state || 'none']} ${i.current ? 'ring-2 ring-[var(--bp-lime-start)]' : ''}"
          aria-label="${esc(i.label)}, ${esc(i.state || 'unanswered')}">${esc(i.label)}</button>`).join('');
    },
  };
}

export function countdown(seconds, { onTick, onEnd }) {
  let left = seconds;
  let id = null;
  return {
    start() {
      onTick?.(left);
      id = setInterval(() => {
        left -= 1;
        onTick?.(left);
        if (left <= 0) { clearInterval(id); id = null; onEnd?.(); }
      }, 1000);
    },
    stop() { if (id) clearInterval(id); id = null; },
    get left() { return left; },
  };
}

export const clock = fmtClock;
