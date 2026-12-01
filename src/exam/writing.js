import { esc, qs, qsa, toast } from '../lib/ui.js';
import { supabase, getSignedUrl } from '../lib/supabaseClient.js';
import { wordCount } from '../lib/bands.js';
import { createShell, countdown, clock } from './shell.js';
import { introScreen, doneScreen, markSubmitted } from './common.js';

export async function runWriting(root, { test, profile, assignmentId }) {
  const c = test.content_json || {};
  const tasks = [];
  if (c.task1) tasks.push({ id: 'task1', label: 'Task 1', min: 150, ...c.task1 });
  if (c.task2) tasks.push({ id: 'task2', label: 'Task 2', min: 250, ...c.task2 });

  const shell = createShell(root, { title: test.title });
  const draftKey = `ielts:draft:${profile.id}:${test.id}`;
  let draft = {};
  try { draft = JSON.parse(localStorage.getItem(draftKey) || '{}'); } catch { draft = {}; }
  const text = Object.fromEntries(tasks.map((t) => [t.id, draft[t.id] || '']));
  let cur = tasks[0]?.id;
  let timer = null;
  let saver = null;
  let startedAt = 0;
  let done = false;

  shell.setTimer(clock(test.duration_minutes * 60));
  shell.setNav([]);
  shell.onSubmit(() => submit(false));

  introScreen(shell.main, {
    test,
    lines: [
      `You have ${test.duration_minutes} minutes. Task 1 needs at least 150 words and Task 2 at least 250.`,
      'The editor is plain text: spellcheck and autocorrect are switched off, as in the real computer-delivered test.',
      'Your draft is saved in this browser every 15 seconds, so a refresh will not lose your work.',
    ],
    onBegin: begin,
  });

  function save() {
    try {
      localStorage.setItem(draftKey, JSON.stringify({ ...text, ts: Date.now() }));
      const el = qs('#saved', shell.main);
      if (el) el.textContent = 'Draft saved ' + new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
    } catch { /* storage full or blocked */ }
  }

  function navRefresh() {
    shell.setNav(tasks.map((t) => ({
      id: t.id,
      label: `${t.label} · ${wordCount(text[t.id])}`,
      state: wordCount(text[t.id]) >= t.min ? 'answered' : 'none',
      current: t.id === cur,
    })));
  }

  async function begin() {
    startedAt = Date.now();
    shell.main.innerHTML = `
      <div class="grid h-full grid-cols-1 md:grid-cols-2">
        <section class="min-h-0 overflow-y-auto border-line p-6 md:border-r" aria-label="Task prompt">
          <div class="mb-4 flex gap-2" role="tablist">${tasks.map((t) =>
            `<button role="tab" class="btn btn-secondary" data-tab="${t.id}">${t.label}</button>`).join('')}</div>
          <div id="prompt"></div>
        </section>
        <section class="flex min-h-0 flex-col p-6" aria-label="Your answer">
          ${tasks.map((t) => `<textarea data-task="${t.id}" class="input min-h-0 flex-1 resize-none leading-relaxed" style="font-size:inherit"
            spellcheck="false" autocorrect="off" autocomplete="off" autocapitalize="off" aria-label="${t.label} answer">${esc(text[t.id])}</textarea>`).join('')}
          <div class="mt-3 flex items-center justify-between text-sm">
            <span id="wc" class="font-medium" aria-live="polite"></span>
            <span id="saved" class="text-muted"></span>
          </div>
        </section>
      </div>`;
    const prompt = qs('#prompt', shell.main);

    async function showTask(id) {
      cur = id;
      const t = tasks.find((x) => x.id === id);
      qsa('[data-tab]', shell.main).forEach((b) => b.classList.toggle('bg-primary-soft', b.dataset.tab === id));
      qsa('textarea', shell.main).forEach((ta) => { ta.hidden = ta.dataset.task !== id; });
      prompt.innerHTML = `<p class="max-w-[68ch] whitespace-pre-line leading-relaxed">${esc(t.prompt || '')}</p>
        ${t.chart_path ? '<div id="chart" class="mt-5 text-sm text-muted">Loading chart…</div>' : ''}`;
      if (t.chart_path) {
        try {
          const url = await getSignedUrl('writing-charts', t.chart_path, 7200);
          const box = qs('#chart', shell.main);
          if (box && cur === id) box.innerHTML = `<img src="${url}" alt="Task 1 chart or diagram" class="max-h-[60vh] w-auto max-w-full rounded-md border border-line bg-white">`;
        } catch (e) {
          const box = qs('#chart', shell.main);
          if (box) box.textContent = 'The chart could not be loaded: ' + e.message;
        }
      }
      counter();
      navRefresh();
      qs(`textarea[data-task="${id}"]`, shell.main).focus();
    }
    function counter() {
      const t = tasks.find((x) => x.id === cur);
      const n = wordCount(text[cur]);
      const el = qs('#wc', shell.main);
      el.textContent = `${n} words · minimum ${t.min}${n >= t.min ? ' · minimum reached' : ''}`;
      el.className = `font-medium ${n >= t.min ? 'text-success' : n >= t.min * 0.8 ? 'text-accent-ink' : 'text-danger'}`;
    }

    shell.main.addEventListener('input', (e) => {
      const id = e.target.dataset?.task;
      if (!id) return;
      text[id] = e.target.value;
      counter();
      navRefresh();
    });
    shell.main.addEventListener('click', (e) => {
      const b = e.target.closest('[data-tab]');
      if (b) showTask(b.dataset.tab);
    });
    shell.onNav((id) => showTask(id));
    await showTask(cur);

    saver = setInterval(save, 15000);
    window.addEventListener('beforeunload', save);
    timer = countdown(test.duration_minutes * 60, {
      onTick: (s) => shell.setTimer(clock(s), s <= 300),
      onEnd: () => submit(true),
    });
    timer.start();
  }

  async function submit(force) {
    if (done) return;
    if (!force) {
      const short = tasks.filter((t) => wordCount(text[t.id]) < t.min).map((t) => `${t.label} (${wordCount(text[t.id])}/${t.min})`);
      if (!confirm(short.length ? `Under the word minimum: ${short.join(', ')}. Submit anyway?` : 'Submit your writing for marking?')) return;
    }
    done = true;
    timer?.stop();
    clearInterval(saver);
    shell.setSubmit({ disabled: true, label: 'Submitting…' });
    const { error } = await supabase.from('attempts').insert({
      assignment_id: assignmentId ?? null,
      user_id: profile.id,
      test_id: test.id,
      answers_json: { ...text, word_counts: Object.fromEntries(tasks.map((t) => [t.id, wordCount(text[t.id])])) },
      status: 'pending_review',
      time_spent_seconds: Math.round((Date.now() - startedAt) / 1000),
    }).select().single();
    if (error) {
      done = false;
      shell.setSubmit({ disabled: false, label: 'Submit' });
      toast('Could not submit: ' + error.message, 'error');
      return;
    }
    await markSubmitted(assignmentId);
    localStorage.removeItem(draftKey);
    window.removeEventListener('beforeunload', save);
    shell.setNav([]);
    shell.setTimer('Submitted');
    doneScreen(shell.main, { title: 'Submitted', text: 'Your teacher will mark your writing. The feedback will appear under Feedback & Graded Work.' });
  }

  return () => { timer?.stop(); clearInterval(saver); window.removeEventListener('beforeunload', save); };
}
