import { supabase } from '../lib/supabaseClient.js';
import { esc, qs } from '../lib/ui.js';

export async function markInProgress(assignmentId) {
  if (!assignmentId) return;
  await supabase.from('assignments').update({ status: 'in_progress' }).eq('id', assignmentId).eq('status', 'pending');
}

export async function markSubmitted(assignmentId) {
  if (!assignmentId) return;
  const { error } = await supabase.from('assignments').update({ status: 'submitted' }).eq('id', assignmentId);
  if (error) console.warn('Could not update assignment status', error.message);
}

/** Server-side grading for Reading / Listening. Returns {attempt_id, raw_score, band_score, correct, total, results}. */
export async function submitObjective({ test, assignmentId, answers, startedAt }) {
  const { data, error } = await supabase.rpc('submit_objective_attempt', {
    p_test_id: test.id,
    p_assignment_id: assignmentId ?? null,
    p_answers: answers,
    p_time_spent: Math.round((Date.now() - startedAt) / 1000),
  });
  if (error) throw error;
  return data;
}

export function introScreen(main, { test, lines, button = 'Begin', onBegin }) {
  main.innerHTML = `
  <div class="mx-auto flex h-full max-w-xl items-center px-5">
    <div class="card w-full p-8">
      <p class="text-sm text-muted">${esc(test.duration_minutes)} minutes</p>
      <h2 class="mt-1 font-display text-3xl">${esc(test.title)}</h2>
      <ul class="mt-5 list-disc space-y-2 pl-5 text-muted">${lines.map((l) => `<li>${esc(l)}</li>`).join('')}</ul>
      <button id="begin" class="btn btn-primary mt-7">${esc(button)}</button>
    </div>
  </div>`;
  qs('#begin', main).onclick = onBegin;
}

export function doneScreen(main, { title, text, to = '#/s/plan', label = 'Back to my plan' }) {
  main.innerHTML = `
  <div class="mx-auto flex h-full max-w-xl items-center px-5">
    <div class="card w-full p-8">
      <h2 class="font-display text-3xl">${esc(title)}</h2>
      <p class="mt-3 text-muted">${esc(text)}</p>
      <a href="${to}" class="btn btn-primary mt-7">${esc(label)}</a>
    </div>
  </div>`;
}
