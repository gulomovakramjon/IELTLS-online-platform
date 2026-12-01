import { esc, qs, toast } from '../lib/ui.js';
import { getSignedUrl } from '../lib/supabaseClient.js';
import { createShell, countdown, clock } from './shell.js';
import { introScreen, submitObjective } from './common.js';
import { renderQuestions, bindQuestions, bindReview, navItems, reviewNavItems, goTo, summaryCard, isAnswered } from './questions.js';

const REVIEW_SECONDS = 120;

export async function runListening(root, { test, assignmentId }) {
  const c = test.content_json || {};
  const questions = c.questions || [];
  const shell = createShell(root, { title: test.title, audio: true });
  const answers = {};
  const flags = new Set();
  let audio = null;
  let timer = null;
  let phase = 'intro';
  let lastTime = 0;
  let startedAt = 0;
  let done = false;

  shell.setTimer('Ready');
  shell.setNav([]);
  shell.onSubmit(() => submit(false));

  introScreen(shell.main, {
    test,
    button: 'Start recording',
    lines: [
      'The recording plays once from start to finish. You cannot pause, rewind or replay it.',
      `When it ends you get ${REVIEW_SECONDS / 60} minutes to check your answers, then the test submits automatically.`,
      'Check your volume now. Spelling counts and word limits are enforced.',
    ],
    onBegin: begin,
  });

  async function begin() {
    if (!c.audio_path) { toast('This test has no audio file yet. Ask your teacher to upload it.', 'error'); return; }
    let url;
    try { url = await getSignedUrl('listening-audio', c.audio_path, 7200); }
    catch (e) { toast('Could not load the audio: ' + e.message, 'error'); return; }

    shell.main.innerHTML = `
      <div class="mx-auto h-full max-w-3xl overflow-y-auto px-6 py-6" id="pane-q" aria-label="Questions">
        <p class="mb-4 text-sm text-muted" id="status" aria-live="polite">Audio is playing. Answer as you listen.</p>
        ${renderQuestions(questions, { answers, flags })}
      </div>`;
    const pq = qs('#pane-q', shell.main);
    const refresh = (n) => shell.setNav(navItems(questions, answers, flags, n));
    bindQuestions(pq, { answers, flags, onChange: refresh });
    shell.onNav((n) => goTo(pq, n));
    refresh();

    audio = new Audio(url);
    audio.volume = 0.8;
    shell.onVolume((v) => { audio.volume = v; });
    audio.addEventListener('pause', () => { if (phase === 'audio' && !audio.ended) audio.play().catch(() => {}); });
    audio.addEventListener('seeking', () => { if (phase === 'audio' && Math.abs(audio.currentTime - lastTime) > 1) audio.currentTime = lastTime; });
    audio.addEventListener('timeupdate', () => {
      lastTime = audio.currentTime;
      if (phase === 'audio' && isFinite(audio.duration)) shell.setTimer('Audio ' + clock(audio.duration - audio.currentTime));
    });
    audio.addEventListener('ended', () => {
      phase = 'review';
      qs('#status', shell.main).textContent = 'The recording has finished. Check your answers.';
      timer = countdown(REVIEW_SECONDS, {
        onTick: (s) => shell.setTimer('Check ' + clock(s), s <= 30),
        onEnd: () => submit(true),
      });
      timer.start();
    });
    try {
      startedAt = Date.now();
      phase = 'audio';
      await audio.play();
    } catch (e) {
      phase = 'intro';
      toast('The browser blocked audio playback. Press Start again.', 'error');
    }
  }

  async function submit(force) {
    if (done) return;
    const blank = questions.filter((q) => !isAnswered(answers[q.n])).length;
    const msg = phase === 'audio' ? 'The recording is still playing. Submit now and end the test?' :
      blank ? `${blank} question(s) are unanswered. Submit anyway?` : 'Submit your answers?';
    if (!force && !confirm(msg)) return;
    done = true;
    phase = 'done';
    timer?.stop();
    audio?.pause();
    shell.setSubmit({ disabled: true, label: 'Grading…' });
    try {
      const result = await submitObjective({ test, assignmentId, answers, startedAt: startedAt || Date.now() });
      reviewListening(root, { test, answers, result });
    } catch (e) {
      done = false;
      phase = 'review';
      shell.setSubmit({ disabled: false, label: 'Submit' });
      toast(e.message || 'Could not submit. Try again.', 'error');
    }
  }

  return () => { phase = 'done'; timer?.stop(); if (audio) { audio.pause(); audio.src = ''; } };
}

/** Review mode: unlocked audio with scrubbing and an interactive transcript. */
export async function reviewListening(root, { test, answers, result }) {
  const c = test.content_json || {};
  const questions = c.questions || [];
  const transcript = c.transcript || [];
  const shell = createShell(root, { title: `Review · ${test.title}`, submit: false });
  shell.onExit(() => true);
  shell.setTimer('Review');
  shell.main.innerHTML = `
    <div class="grid h-full grid-cols-1 md:grid-cols-5">
      <section class="min-h-0 overflow-y-auto border-line p-6 md:col-span-2 md:border-r" aria-label="Audio and transcript">
        <audio id="rv-audio" controls class="w-full"></audio>
        <ol id="rv-lines" class="mt-5 space-y-1">${transcript.map((l, i) => `
          <li><button class="w-full rounded-md px-3 py-2 text-left hover:bg-primary-soft" data-line="${i}">
            <span class="mr-2 text-xs tabular-nums text-muted">${clock(l.t || 0)}</span>${esc(l.text)}</button></li>`).join('') || '<li class="text-muted">No transcript was added for this test.</li>'}
        </ol>
      </section>
      <section id="pane-q" class="min-h-0 overflow-y-auto p-6 md:col-span-3" aria-label="Questions">
        ${summaryCard(result)}${renderQuestions(questions, { answers, results: result.results })}
      </section>
    </div>`;
  const audio = qs('#rv-audio', shell.main);
  const lines = qs('#rv-lines', shell.main);
  const pq = qs('#pane-q', shell.main);
  shell.setNav(reviewNavItems(result.results));
  if (c.audio_path) getSignedUrl('listening-audio', c.audio_path, 7200).then((u) => { audio.src = u; }).catch((e) => toast(e.message, 'error'));

  const seek = (i) => {
    const l = transcript[i];
    if (!l) return;
    audio.currentTime = l.t || 0;
    audio.play().catch(() => {});
  };
  lines.addEventListener('click', (e) => {
    const b = e.target.closest('[data-line]');
    if (b) seek(Number(b.dataset.line));
  });
  const mark = (i) => {
    lines.querySelectorAll('button').forEach((b, k) => b.classList.toggle('line-hl', k === i));
  };
  audio.addEventListener('timeupdate', () => {
    let cur = -1;
    transcript.forEach((l, i) => { if ((l.t || 0) <= audio.currentTime) cur = i; });
    mark(cur);
  });
  const select = (n) => {
    const r = result.results.find((x) => x.n === n);
    const ev = String(r?.evidence || '').toLowerCase();
    const i = ev ? transcript.findIndex((l) => String(l.text).toLowerCase().includes(ev) || ev.includes(String(l.text).toLowerCase())) : -1;
    if (i < 0) { toast(r?.evidence ? `Evidence: ${r.evidence}` : 'No evidence was saved for this question.'); return; }
    mark(i);
    lines.querySelectorAll('button')[i]?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    seek(i);
  };
  bindReview(pq, select);
  shell.onNav((n) => { goTo(pq, n); select(Number(n)); });
  return () => { audio.pause(); audio.src = ''; };
}
