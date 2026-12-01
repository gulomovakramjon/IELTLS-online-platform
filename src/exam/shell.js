import { esc, qs, fmtClock, nav } from '../lib/ui.js';

const FONT_SIZES = [15, 17, 19, 22];

/**
 * Fixed top bar (timer, text size, volume, submit) + fixed bottom navigator.
 * Returns an API; `main` is the area exam content is rendered into.
 */
export function createShell(root, { title, audio = false, submit = true, exitTo = '/s/plan' }) {
  root.dataset.shell = '';
  root.innerHTML = `
  <div class="flex h-screen flex-col" id="x-root">
    <header class="flex flex-wrap items-center gap-3 border-b border-line bg-surface px-4 py-2">
      <button class="btn btn-quiet" data-x="exit">Exit</button>
      <h1 class="min-w-0 flex-1 truncate font-display text-lg">${esc(title)}</h1>
      <div id="x-timer" class="min-w-[6rem] text-right text-lg font-semibold tabular-nums" aria-label="Time">--:--</div>
      <div class="flex items-center gap-1" role="group" aria-label="Text size">
        <button class="btn btn-secondary px-2.5" data-x="fs-" aria-label="Smaller text">A−</button>
        <button class="btn btn-secondary px-2.5" data-x="fs+" aria-label="Larger text">A+</button>
      </div>
      ${audio ? `<label class="flex items-center gap-2 text-sm text-muted">Volume <input id="x-vol" type="range" min="0" max="1" step="0.05" value="0.8" class="w-24 accent-primary"></label>` : ''}
      ${submit ? `<button class="btn btn-primary" id="x-submit" data-x="submit">Submit</button>` : ''}
    </header>
    <main id="x-main" class="min-h-0 flex-1 overflow-hidden" style="font-size:${FONT_SIZES[1]}px"></main>
    <footer class="border-t border-line bg-surface px-4 py-2">
      <nav id="x-nav" class="flex flex-wrap items-center gap-1.5" aria-label="Question navigator"></nav>
      <p class="mt-1.5 flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted">
        <span><b class="inline-block h-2.5 w-2.5 rounded-sm bg-primary align-middle"></b> Answered</span>
        <span><b class="inline-block h-2.5 w-2.5 rounded-sm border border-line align-middle"></b> Unanswered</span>
        <span><b class="inline-block h-2.5 w-2.5 rounded-sm border border-accent bg-accent/30 align-middle"></b> Flagged</span>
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
      t.classList.toggle('text-danger', urgent);
    },
    setSubmit({ label, disabled } = {}) {
      const b = qs('#x-submit', el);
      if (!b) return;
      if (label != null) b.textContent = label;
      if (disabled != null) b.disabled = disabled;
    },
    /** items: [{id, label, state: 'answered'|'flagged'|'correct'|'wrong'|'none', current?}] */
    setNav(items) {
      const cls = {
        answered: 'border-primary bg-primary text-on-primary',
        flagged: 'border-accent bg-accent/30 text-ink',
        correct: 'border-success text-success',
        wrong: 'border-danger text-danger',
        none: 'border-line bg-surface text-ink',
      };
      qs('#x-nav', el).innerHTML = items.map((i) => `
        <button data-x="nav" data-id="${esc(i.id)}" class="h-9 min-w-[2.25rem] rounded-md border px-2 text-sm font-medium tabular-nums hover:opacity-80 ${cls[i.state || 'none']} ${i.current ? 'ring-2 ring-primary ring-offset-1 ring-offset-surface' : ''}"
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
