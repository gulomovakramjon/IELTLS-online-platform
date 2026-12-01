import { supabase } from '../lib/supabaseClient.js';
import { markInProgress } from './common.js';
import { runReading, reviewReading } from './reading.js';
import { runListening, reviewListening } from './listening.js';
import { runWriting } from './writing.js';
import { runSpeaking } from './speaking.js';

const RUN = { reading: runReading, listening: runListening, writing: runWriting, speaking: runSpeaking };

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
  const run = RUN[test.skill];
  if (!run) throw new Error('Unknown test type: ' + test.skill);
  return run(root, { test, profile, assignmentId });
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
