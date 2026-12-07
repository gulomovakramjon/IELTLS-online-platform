import { supabase } from '../lib/supabaseClient.js';
import { esc, toast } from '../lib/ui.js';
import { logActivity } from '../lib/presence.js';
import { startPracticeSession } from '../lib/practice-tracker.js';
import { markInProgress } from './common.js';
import { runReading, reviewReading } from './reading.js';
import { runListening, reviewListening } from './listening.js';
import { runWriting } from './writing.js';
import { runSpeaking } from './speaking.js';

const RUN = { reading: runReading, listening: runListening, writing: runWriting, speaking: runSpeaking };

function runEmbedded(root, { test, profile, assignmentId }) {
  const url = test.content_json.embed_url;
  const back = profile?.role === 'teacher' ? '#/t/tests' : '#/s/plan';
  root.innerHTML = `
    <div class="flex h-[100dvh] flex-col bg-bg">
      <header class="flex items-center justify-between gap-3 border-b border-line bg-surface px-4 py-2">
        <a class="btn btn-secondary px-3 py-1.5" href="${back}">← Back to platform</a>
        <h1 class="min-w-0 flex-1 truncate text-center font-display text-base">${esc(test.title)}</h1>
        <a class="btn btn-quiet px-3 py-1.5" href="${esc(url)}" target="_blank" rel="noopener">Open full tab ↗</a>
      </header>
      <iframe src="${esc(url)}" title="${esc(test.title)}" class="min-h-0 w-full flex-1 border-0 bg-white" allow="autoplay; clipboard-write; microphone"></iframe>
    </div>`;

  let saved = false;
  const onMsg = async (e) => {
    if (e.data?.type !== 'ielts-embedded-result' || saved) return;
    saved = true;
    const { data, error } = await supabase.rpc('submit_embedded_attempt', {
      p_test_id: test.id,
      p_assignment_id: assignmentId || null,
      p_correct: Number(e.data.correct) || 0,
      p_total: Number(e.data.total) || 10,
      p_answers: e.data.answers || {},
    });
    if (error) {
      saved = false;
      toast('Could not sync score: ' + error.message, 'error');
    } else {
      toast(`Score saved to your progress (Band ${Number(data.band_score).toFixed(1)})`);
    }
  };
  window.addEventListener('message', onMsg);
  return () => window.removeEventListener('message', onMsg);
}

/** /s/exam/:assignmentId  or  /s/test/:testId (free practice). */
export async function examView(root, { profile, params, byTest }) {
  let test;
  let assignmentId = null;
  if (byTest) {
    const { data, error } = await supabase.from('tests').select('*').eq('id', params[0]).single();
    if (error) throw error;
    test = data;
  } else {
    const { data: a, error } = await supabase.from('assignments').select('id,test_id,student_id,status').eq('id', params[0]).single();
    if (error) throw error;
    if (!a.test_id) throw new Error('This task has no test attached.');
    const { data, error: e2 } = await supabase.from('tests').select('*').eq('id', a.test_id).single();
    if (e2) throw e2;
    test = data;
    assignmentId = a.id;
    await markInProgress(a.id);
  }
  logActivity('test_started', { test_id: test.id, title: test.title, skill: test.skill });
  const stopPractice = startPracticeSession(profile);
  const wrapCleanup = (innerCleanup) => () => {
    stopPractice();
    if (typeof innerCleanup === 'function') innerCleanup();
  };
  if (test.content_json?.embed_url) {
    return wrapCleanup(runEmbedded(root, { test, profile, assignmentId }));
  }
  const run = RUN[test.skill];
  if (!run) { stopPractice(); throw new Error('Unknown test type: ' + test.skill); }
  const resCleanup = await run(root, { test, profile, assignmentId });
  return wrapCleanup(resCleanup);
}

/** /s/review/:attemptId — Reading / Listening review from a saved attempt. */
export async function reviewView(root, { params }) {
  const { data: att, error } = await supabase
    .from('attempts').select('id,answers_json,raw_score,band_score,tests(*)').eq('id', params[0]).single();
  if (error) throw error;
  const test = att.tests;
  const aj = att.answers_json || {};
  if (!['reading', 'listening'].includes(test.skill) || !aj.results) throw new Error('This attempt has no answer review.');
  const result = { results: aj.results, correct: aj.correct, total: aj.total, raw_score: att.raw_score, band_score: att.band_score };
  const fn = test.skill === 'reading' ? reviewReading : reviewListening;
  return fn(root, { test, answers: aj.answers || {}, result });
}
