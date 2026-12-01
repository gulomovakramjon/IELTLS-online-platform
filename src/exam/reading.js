import { esc, qs, toast } from '../lib/ui.js';
import { createShell, countdown, clock } from './shell.js';
import { introScreen, submitObjective } from './common.js';
import { renderQuestions, bindQuestions, bindReview, navItems, reviewNavItems, goTo, summaryCard, isAnswered } from './questions.js';
import { attachHighlighter, markText, clearMarks } from './highlighter.js';

function passageHtml(c) {
  const passages = c.passages || (c.passage ? [{ title: '', text: c.passage }] : []);
  return passages.map((p) => `
    <article class="passage mb-10">
      ${p.title ? `<h2 class="mb-4 font-display text-2xl">${esc(p.title)}</h2>` : ''}
      ${String(p.text || '').split(/\n{2,}/).map((para) => `<p>${esc(para)}</p>`).join('')}
    </article>`).join('') || '<p class="text-muted">This test has no passage.</p>';
}

const layout = (c, rightHtml) => `
  <div class="grid h-full grid-cols-1 md:grid-cols-2">
    <section id="pane-p" class="min-h-0 overflow-y-auto border-line p-6 md:border-r" aria-label="Reading passage">${passageHtml(c)}</section>
    <section id="pane-q" class="min-h-0 overflow-y-auto p-6" aria-label="Questions">${rightHtml}</section>
  </div>`;

export async function runReading(root, { test, assignmentId }) {
  const c = test.content_json || {};
  const questions = c.questions || [];
  const shell = createShell(root, { title: test.title });
  const answers = {};
  const flags = new Set();
  let timer = null;
  let stopHl = null;
  let startedAt = 0;
  let done = false;

  shell.setTimer(clock(test.duration_minutes * 60));
  shell.setNav([]);
  shell.onSubmit(() => submit(false));

  introScreen(shell.main, {
    test,
    lines: [
      `You have ${test.duration_minutes} minutes. The timer starts when you press Begin.`,
      'Select text in the passage to highlight it or add a sticky note.',
      'Flag questions you want to come back to; the bar at the bottom shows your progress.',
    ],
    onBegin: begin,
  });

  function begin() {
    startedAt = Date.now();
    shell.main.innerHTML = layout(c, renderQuestions(questions, { answers, flags }));
    stopHl = attachHighlighter(qs('#pane-p', shell.main));
    const pq = qs('#pane-q', shell.main);
    const refresh = (n) => shell.setNav(navItems(questions, answers, flags, n));
    bindQuestions(pq, { answers, flags, onChange: refresh });
    shell.onNav((n) => { goTo(pq, n); });
    refresh();
    timer = countdown(test.duration_minutes * 60, {
      onTick: (s) => shell.setTimer(clock(s), s <= 300),
      onEnd: () => submit(true),
    });
    timer.start();
  }

  async function submit(force) {
    if (done) return;
    const blank = questions.filter((q) => !isAnswered(answers[q.n])).length;
    if (!force && !confirm(blank ? `${blank} question(s) are unanswered. Submit anyway?` : 'Submit your answers?')) return;
    done = true;
    timer?.stop();
    shell.setSubmit({ disabled: true, label: 'Grading…' });
    try {
      const result = await submitObjective({ test, assignmentId, answers, startedAt });
      stopHl?.();
      stopHl = null;
      reviewReading(root, { test, answers, result });
    } catch (e) {
      done = false;
      shell.setSubmit({ disabled: false, label: 'Submit' });
      toast(e.message || 'Could not submit. Try again.', 'error');
      if (force) { timer = null; }
    }
  }

  return () => { timer?.stop(); stopHl?.(); };
}

/** Review mode: answers, correct answers, and evidence highlighted in the passage. */
export function reviewReading(root, { test, answers, result }) {
  const c = test.content_json || {};
  const questions = c.questions || [];
  const shell = createShell(root, { title: `Review · ${test.title}`, submit: false });
  shell.onExit(() => true);
  shell.setTimer('Review');
  shell.main.innerHTML = layout(c, summaryCard(result) + renderQuestions(questions, { answers, results: result.results }));
  const pp = qs('#pane-p', shell.main);
  const pq = qs('#pane-q', shell.main);
  shell.setNav(reviewNavItems(result.results));

  const select = (n) => {
    clearMarks(pp, 'evidence');
    const r = result.results.find((x) => x.n === n);
    if (!r?.evidence) { toast('No evidence sentence was saved for this question.'); return; }
    const marks = markText(pp, r.evidence);
    if (marks[0]) marks[0].scrollIntoView({ behavior: 'smooth', block: 'center' });
    else toast('Could not find the evidence in the passage.');
  };
  bindReview(pq, select);
  shell.onNav((n) => { goTo(pq, n); select(Number(n)); });
  return () => {};
}
