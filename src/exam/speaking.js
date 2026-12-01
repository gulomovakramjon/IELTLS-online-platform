import { esc, qs, toast } from '../lib/ui.js';
import { supabase } from '../lib/supabaseClient.js';
import { createShell, countdown, clock } from './shell.js';
import { doneScreen, markInProgress, markSubmitted } from './common.js';
import { getMic, makeRecorder, stopStream, extFor, baseType } from './recorder.js';

export async function runSpeaking(root, { test, profile, assignmentId }) {
  const c = test.content_json || {};
  const attemptId = crypto.randomUUID();
  const shell = createShell(root, { title: test.title, submit: false });
  const main = shell.main;
  const blobs = {};
  const paths = {};
  let stream = null;
  let timer = null;
  let alive = true;
  let scratch = '';
  let startedAt = 0;
  const tick = { id: null };

  const card = (inner) => {
    main.innerHTML = `<div class="mx-auto h-full max-w-2xl overflow-y-auto px-5 py-8">${inner}</div>`;
  };
  const nav = (cur) => shell.setNav([1, 2, 3].map((n) => ({
    id: n, label: `Part ${n}`, state: blobs[n] ? 'answered' : 'none', current: n === cur,
  })));
  shell.onNav(() => {});
  shell.setTimer('Speaking');
  nav(0);

  card(`
    <div class="card p-8">
      <p class="text-sm text-muted">${esc(test.duration_minutes)} minutes · 3 parts</p>
      <h2 class="mt-1 font-display text-3xl">${esc(test.title)}</h2>
      <ul class="mt-5 list-disc space-y-2 pl-5 text-muted">
        <li>Part 1 and Part 3: answer each question aloud. Press Next question when you finish an answer.</li>
        <li>Part 2: you get 1 minute to prepare, with a notes box, then speak for up to 2 minutes.</li>
        <li>Find a quiet place. Your browser will ask to use the microphone.</li>
      </ul>
      <button id="mic" class="btn btn-primary mt-7">Allow microphone and begin</button>
      <p id="mic-err" class="mt-3 text-sm text-danger" role="alert"></p>
    </div>`);
  qs('#mic', main).onclick = async () => {
    try { stream = await getMic(); }
    catch (e) { qs('#mic-err', main).textContent = e.name === 'NotAllowedError' ? 'Microphone access was blocked. Allow it in the browser address bar and try again.' : e.message; return; }
    startedAt = Date.now();
    await markInProgress(assignmentId);
    try {
      await listPart(1, c.part1 || [], 'Introduction and interview');
      if (!alive) return;
      await cueCard(c.part2 || {});
      if (!alive) return;
      await listPart(3, c.part3 || [], 'Two-way discussion');
      if (!alive) return;
      await finish();
    } catch (e) { toast(e.message, 'error'); }
  };

  function elapsed(start) {
    clearInterval(tick.id);
    const t0 = Date.now();
    tick.id = setInterval(() => shell.setTimer('● ' + clock((Date.now() - t0) / 1000)), 500);
    return () => clearInterval(tick.id);
  }

  function listPart(n, questions, heading) {
    return new Promise((resolve) => {
      nav(n);
      shell.setTimer('Ready');
      let i = 0;
      let rec = null;
      let stopTick = () => {};
      card(`<p class="text-sm text-muted">Part ${n}</p><h2 class="font-display text-3xl">${esc(heading)}</h2>
        <p class="mt-2 text-muted">${questions.length} question${questions.length === 1 ? '' : 's'}. Press record, then answer aloud.</p>
        <div id="stage" class="mt-6"></div>`);
      const stage = qs('#stage', main);
      stage.innerHTML = `<button id="rec" class="btn btn-primary">Start recording</button>`;
      const showQ = () => {
        stage.innerHTML = `<div class="card p-6"><p class="text-sm text-muted">Question ${i + 1} of ${questions.length}</p>
          <p class="mt-2 text-xl">${esc(questions[i])}</p>
          <div class="mt-6 flex gap-3">
            <button id="next" class="btn btn-primary">${i + 1 < questions.length ? 'Next question' : 'Finish part'}</button>
            ${i + 1 < questions.length ? '<button id="fin" class="btn btn-secondary">Finish part now</button>' : ''}
          </div></div>`;
        qs('#next', stage).onclick = () => { i += 1; if (i >= questions.length) end(); else showQ(); };
        qs('#fin', stage)?.addEventListener('click', end);
      };
      async function end() {
        stopTick();
        stage.innerHTML = '<p class="text-muted">Saving your recording…</p>';
        blobs[n] = await rec.stop();
        resolve();
      }
      qs('#rec', stage).onclick = () => {
        if (!questions.length) { toast('This part has no questions.', 'error'); return; }
        rec = makeRecorder(stream);
        rec.start();
        stopTick = elapsed();
        showQ();
      };
    });
  }

  function cueCard(cue) {
    return new Promise((resolve) => {
      nav(2);
      shell.setTimer('Ready');
      card(`<p class="text-sm text-muted">Part 2</p><h2 class="font-display text-3xl">Individual long turn</h2>
        <div class="card mt-5 p-6"><p class="text-xl font-medium">${esc(cue.topic || '')}</p>
          <ul class="mt-3 list-disc space-y-1 pl-5">${(cue.bullets || []).map((b) => `<li>${esc(b)}</li>`).join('')}</ul></div>
        <div id="ctl" class="mt-5"></div>
        <label class="label mt-5" for="pad">Notes (preparation scratchpad)</label>
        <textarea id="pad" class="input" rows="5" spellcheck="false" autocomplete="off"></textarea>`);
      const ctl = qs('#ctl', main);
      const pad = qs('#pad', main);
      pad.addEventListener('input', () => { scratch = pad.value; });
      let rec = null;
      ctl.innerHTML = '<button id="prep" class="btn btn-primary">Start 1-minute preparation</button>';

      const speak = () => {
        timer?.stop();
        rec = makeRecorder(stream);
        rec.start();
        ctl.innerHTML = `<p class="mb-3 font-medium">Speaking: up to 2 minutes</p><button id="fin" class="btn btn-primary">Finish</button>`;
        qs('#fin', ctl).onclick = stop;
        timer = countdown(120, { onTick: (s) => shell.setTimer('● ' + clock(s), s <= 15), onEnd: stop });
        timer.start();
      };
      let stopped = false;
      async function stop() {
        if (stopped) return;
        stopped = true;
        timer?.stop();
        ctl.innerHTML = '<p class="text-muted">Saving your recording…</p>';
        blobs[2] = await rec.stop();
        resolve();
      }
      qs('#prep', ctl).onclick = () => {
        ctl.innerHTML = `<p class="mb-3 font-medium">Preparation time</p><button id="go" class="btn btn-secondary">I am ready, start speaking</button>`;
        qs('#go', ctl).onclick = speak;
        pad.focus();
        timer = countdown(60, { onTick: (s) => shell.setTimer('Prep ' + clock(s), s <= 10), onEnd: speak });
        timer.start();
      };
    });
  }

  async function uploadAll() {
    for (const n of [1, 2, 3]) {
      if (!blobs[n] || paths[n]) continue;
      const path = `${profile.id}/${attemptId}/part_${n}.${extFor(blobs[n].type)}`;
      const { error } = await supabase.storage.from('speaking-recordings')
        .upload(path, blobs[n], { contentType: baseType(blobs[n].type), upsert: true });
      if (error) throw error;
      paths[n] = path;
    }
  }

  async function finish() {
    stopStream(stream);
    shell.setTimer('Uploading');
    nav(0);
    for (;;) {
      card('<p class="text-muted" aria-live="polite">Uploading your recordings. Please keep this page open…</p>');
      try {
        await uploadAll();
        const { error } = await supabase.from('attempts').insert({
          id: attemptId,
          assignment_id: assignmentId ?? null,
          user_id: profile.id,
          test_id: test.id,
          answers_json: { paths, scratchpad: scratch },
          status: 'pending_review',
          time_spent_seconds: Math.round((Date.now() - startedAt) / 1000),
        }).select().single();
        if (error) throw error;
        break;
      } catch (e) {
        card(`<div class="card p-6"><p class="text-danger" role="alert">Upload failed: ${esc(e.message)}</p>
          <p class="mt-2 text-muted">Your recordings are still in this tab. Keep it open and try again.</p>
          <button id="retry" class="btn btn-primary mt-4">Retry upload</button></div>`);
        await new Promise((r) => { qs('#retry', main).onclick = r; });
      }
    }
    await markSubmitted(assignmentId);
    shell.setTimer('Submitted');
    doneScreen(main, { title: 'Submitted', text: 'Your teacher will listen to your recordings and send feedback. You will see it under Feedback & Graded Work.' });
  }

  return () => { alive = false; timer?.stop(); clearInterval(tick.id); stopStream(stream); };
}
