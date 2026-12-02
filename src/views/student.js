import { supabase, getSignedUrl } from '../lib/supabaseClient.js';
import { esc, qs, qsa, loading, pageHeader, errorCard, emptyCard, fmtDate, statusChip, skillChip, toast } from '../lib/ui.js';
import { icon } from '../lib/icons.js';
import { SKILLS, SKILL_LABEL, average, overallBand, fmtBand, WRITING_CRITERIA, SPEAKING_CRITERIA } from '../lib/bands.js';
import { lineChart } from '../lib/chart.js';

/* ---------- My Weekly Plan ---------- */
export async function planView(root, { profile }) {
  loading(root);
  async function draw() {
    const today = new Date().toISOString().slice(0, 10);
    const [a, t, trk] = await Promise.all([
      supabase.from('assignments').select('id,title,instructions,due_date,status,test_id,tests(title,skill,duration_minutes)')
        .eq('student_id', profile.id).order('due_date', { ascending: true, nullsFirst: false }),
      supabase.from('tests').select('id,title,skill,duration_minutes').order('created_at', { ascending: false }),
      supabase.from('daily_tracker_logs').select('completed_count,in_progress_count,not_completed_count,submitted_to_teacher,mined_vocabulary,mined_grammar').eq('user_id', profile.id).eq('report_date', today).maybeSingle(),
    ]);
    if (a.error || t.error) { root.innerHTML = errorCard(a.error || t.error); return; }
    const td = trk.data;
    const doneTasks = td?.completed_count ?? 0;
    const pct = Math.min(100, Math.round((doneTasks / 5) * 100));
    const trackerWidget = `
      <section class="card mb-8 flex flex-wrap items-center justify-between gap-4 border-l-4 border-l-primary p-5">
        <div class="min-w-0 flex-1">
          <p class="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-primary">${icon('tracker', 'h-4 w-4')}<span>Today's Daily Study Tracker (${today})</span></p>
          <p class="mt-1 font-display text-lg font-bold">${doneTasks} / 5 routine tasks completed (${pct}%)${td?.submitted_to_teacher ? ' · <span class="text-success">Submitted ✓</span>' : ''}</p>
          <div class="mt-2 h-2 max-w-md overflow-hidden rounded-full bg-line"><div class="h-full rounded-full bg-primary" style="width:${pct}%"></div></div>
          <p class="mt-1.5 text-xs text-muted">Mined today: ${(td?.mined_vocabulary || []).length} vocabulary · ${(td?.mined_grammar || []).length} grammar structures</p>
        </div>
        <a class="btn btn-primary" href="#/student/daily-tracker">Open Daily Tracker ${icon('arrowRight', 'h-4 w-4')}</a>
      </section>`;
    const groups = [
      ['To do', (x) => x.status === 'pending' || x.status === 'in_progress'],
      ['Submitted', (x) => x.status === 'submitted'],
      ['Reviewed', (x) => x.status === 'reviewed'],
    ];
    const card = (x) => {
      const overdue = x.due_date && x.due_date < today && ['pending', 'in_progress'].includes(x.status);
      const action = ['pending', 'in_progress'].includes(x.status)
        ? (x.test_id ? `<a class="btn btn-primary" href="#/s/exam/${x.id}">${x.status === 'in_progress' ? 'Continue' : 'Start Practice'}</a>`
          : `<button class="btn btn-secondary" data-done="${x.id}">Mark as done</button>`)
        : x.status === 'reviewed' && x.test_id ? '<a class="btn btn-secondary" href="#/s/feedback">View feedback</a>' : '';
      return `<li class="card flex flex-wrap items-center gap-4 p-4">
        <div class="min-w-0 flex-1"><p class="font-medium">${esc(x.title)}</p>
          <p class="mt-1 flex flex-wrap items-center gap-2 text-sm text-muted">${x.tests ? skillChip(x.tests.skill) : '<span class="chip border border-line">Custom task</span>'}
            <span class="${overdue ? 'font-medium text-danger' : ''}">${x.due_date ? (overdue ? 'Overdue · ' : 'Due ') + fmtDate(x.due_date) : 'No due date'}</span></p>
          ${x.instructions ? `<p class="mt-2 whitespace-pre-line text-sm">${esc(x.instructions)}</p>` : ''}</div>
        ${statusChip(x.status)}${action}</li>`;
    };
    root.innerHTML = pageHeader('My weekly plan', `Hello, ${profile.full_name || 'student'}. Here is what your teacher has set for you.`) + trackerWidget +
      (a.data.length ? groups.map(([title, f]) => {
        const items = a.data.filter(f);
        return `<section class="mb-8"><h2 class="mb-3 font-display text-xl">${title} <span class="text-base text-muted">(${items.length})</span></h2>
          ${items.length ? `<ul class="space-y-3">${items.map(card).join('')}</ul>` : emptyCard('Nothing here.')}</section>`;
      }).join('') : emptyCard('No tasks yet. Your teacher will add them here, or try a practice test below.')) +
      `<section class="mt-10"><h2 class="mb-1 font-display text-xl">Free practice</h2>
        <p class="mb-3 text-sm text-muted">Extra tests from the library. These do not count toward a task.</p>
        ${t.data.length ? `<ul class="grid gap-3 md:grid-cols-2">${t.data.map((x) => `<li class="card flex items-center gap-3 p-4">
          <div class="min-w-0 flex-1"><p class="truncate font-medium">${esc(x.title)}</p><p class="mt-1 text-sm text-muted">${skillChip(x.skill)} ${x.duration_minutes} min</p></div>
          <a class="btn btn-secondary" href="#/s/test/${x.id}">Practise</a></li>`).join('')}</ul>` : emptyCard('The test library is empty.')}</section>`;
    qsa('[data-done]', root).forEach((b) => b.onclick = async () => {
      const { error } = await supabase.from('assignments').update({ status: 'submitted' }).eq('id', b.dataset.done);
      if (error) toast(error.message, 'error'); else draw();
    });
  }
  await draw();
}

/* ---------- My Progress ---------- */
export async function progressView(root, { profile }) {
  loading(root);
  const { data, error } = await supabase.from('attempts').select('band_score,completed_at,tests(skill)')
    .eq('user_id', profile.id).not('band_score', 'is', null).order('completed_at');
  if (error) { root.innerHTML = errorCard(error); return; }
  const by = Object.fromEntries(SKILLS.map((s) => [s, data.filter((x) => x.tests?.skill === s).map((x) => Number(x.band_score))]));
  const avgs = Object.fromEntries(SKILLS.map((s) => [s, average(by[s])]));
  const overall = overallBand(avgs);
  root.innerHTML = pageHeader('My progress', 'Band scores from your graded work.') + `
    <section class="mb-8 grid gap-4 md:grid-cols-3">
      <div class="stat"><p class="text-sm text-muted">Estimated overall band</p><p class="mt-1 font-display text-5xl">${fmtBand(overall)}</p></div>
      <div class="stat"><p class="text-sm text-muted">Target band</p><p class="mt-1 font-display text-5xl">${fmtBand(profile.target_band)}</p></div>
      <div class="stat"><p class="text-sm text-muted">Gap to target</p><p class="mt-1 font-display text-5xl">${overall != null && profile.target_band != null ? Math.max(0, profile.target_band - overall).toFixed(1) : '–'}</p></div>
    </section>
    <section class="mb-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">${SKILLS.map((s) => `
      <div class="stat"><p class="text-sm text-muted">${SKILL_LABEL[s]}</p>
        <p class="mt-1 font-display text-4xl">${fmtBand(by[s].length ? by[s][by[s].length - 1] : null)}</p>
        <p class="mt-1 text-sm text-muted">${by[s].length ? `Latest · average ${fmtBand(avgs[s])} · ${by[s].length} graded` : 'No graded work yet'}</p></div>`).join('')}
    </section>
    <section class="card p-5"><h2 class="mb-3 font-display text-xl">Band score over time</h2>
      ${lineChart(data.map((x) => ({ skill: x.tests?.skill, band: x.band_score, at: x.completed_at })))}</section>`;
}

/* ---------- Feedback & Graded Work ---------- */
export async function feedbackView(root, { profile }) {
  loading(root);
  const { data, error } = await supabase.from('attempts')
    .select('id,status,band_score,raw_score,criteria_scores,teacher_feedback,teacher_audio_path,answers_json,completed_at,tests(title,skill,content_json)')
    .eq('user_id', profile.id).order('completed_at', { ascending: false });
  if (error) { root.innerHTML = errorCard(error); return; }
  const pending = data.filter((x) => x.status === 'pending_review');
  const done = data.filter((x) => x.status !== 'pending_review');
  const crit = (x) => (x.tests?.skill === 'speaking' ? SPEAKING_CRITERIA : WRITING_CRITERIA);

  const item = (x) => {
    const sk = x.tests?.skill;
    const head = `<div class="flex flex-wrap items-center gap-3"><div class="min-w-0 flex-1"><p class="font-medium">${esc(x.tests?.title)}</p>
      <p class="mt-1 flex items-center gap-2 text-sm text-muted">${skillChip(sk)} ${fmtDate(x.completed_at)}</p></div>
      <p class="font-display text-3xl">${fmtBand(x.band_score)}</p></div>`;
    if (['reading', 'listening'].includes(sk)) {
      return `<li class="card p-4">${head}<p class="mt-2 text-sm text-muted">${x.answers_json?.correct ?? '–'} / ${x.answers_json?.total ?? '–'} correct</p>
        <a class="btn btn-secondary mt-3" href="#/s/review/${x.id}">Review answers</a></li>`;
    }
    const scores = x.criteria_scores || {};
    const essays = sk === 'writing' ? ['task1', 'task2'].filter((k) => x.answers_json?.[k]).map((k) => `
      <details class="mt-3"><summary class="cursor-pointer text-sm font-medium">Your ${k === 'task1' ? 'Task 1' : 'Task 2'} (${x.answers_json.word_counts?.[k] ?? ''} words)</summary>
      <p class="mt-2 whitespace-pre-line rounded-md bg-bg p-3 text-sm">${esc(x.answers_json[k])}</p></details>`).join('') : '';
    return `<li class="card p-4" data-attempt="${x.id}">${head}
      <dl class="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4">${crit(x).map((c) => `<div class="rounded-md bg-bg p-3"><dt class="text-xs text-muted">${c.label}</dt><dd class="font-display text-2xl">${fmtBand(scores[c.key])}</dd></div>`).join('')}</dl>
      ${x.teacher_feedback ? `<div class="mt-3"><p class="text-sm font-medium">Teacher comments</p><p class="mt-1 whitespace-pre-line text-sm">${esc(x.teacher_feedback)}</p></div>` : ''}
      ${essays}
      ${sk === 'speaking' ? `<div class="mt-3 space-y-2" data-audio><button class="btn btn-secondary" data-load="${x.id}">Load my recordings${x.teacher_audio_path ? ' and teacher voice note' : ''}</button></div>` : ''}</li>`;
  };

  root.innerHTML = pageHeader('Feedback & graded work', 'Teacher feedback on Writing and Speaking, plus answer reviews for Reading and Listening.') +
    (pending.length ? `<section class="mb-8"><h2 class="mb-3 font-display text-xl">Waiting for your teacher</h2><ul class="space-y-2">${pending.map((x) =>
      `<li class="card flex items-center gap-3 p-4"><span class="min-w-0 flex-1">${esc(x.tests?.title)} · ${fmtDate(x.completed_at)}</span>${statusChip('pending_review')}</li>`).join('')}</ul></section>` : '') +
    `<section><h2 class="mb-3 font-display text-xl">Graded</h2>${done.length ? `<ul class="space-y-3">${done.map(item).join('')}</ul>` : emptyCard('Nothing graded yet.')}</section>`;

  qsa('[data-load]', root).forEach((b) => b.onclick = async () => {
    const x = data.find((d) => d.id === b.dataset.load);
    b.disabled = true; b.textContent = 'Loading…';
    try {
      const parts = Object.entries(x.answers_json?.paths || {});
      const urls = await Promise.all(parts.map(([, p]) => getSignedUrl('speaking-recordings', p)));
      const tv = x.teacher_audio_path ? await getSignedUrl('speaking-recordings', x.teacher_audio_path) : null;
      b.closest('[data-audio]').innerHTML = parts.map(([n], i) => `<div><p class="text-sm text-muted">Your Part ${n}</p><audio controls class="w-full" src="${urls[i]}"></audio></div>`).join('') +
        (tv ? `<div><p class="text-sm font-medium">Teacher voice note</p><audio controls class="w-full" src="${tv}"></audio></div>` : '');
    } catch (e) { toast(e.message, 'error'); b.disabled = false; b.textContent = 'Try again'; }
  });
}

/* ---------- Mistake Vault ---------- */
export async function mistakesView(root, { profile }) {
  loading(root);
  const { data, error } = await supabase.from('mistake_logs')
    .select('id,attempt_id,skill,question_type,error_category,created_at,attempts(completed_at,tests(title))')
    .eq('user_id', profile.id).order('created_at', { ascending: false });
  if (error) { root.innerHTML = errorCard(error); return; }
  let skill = 'all';
  let type = 'all';
  const draw = () => {
    const list = data.filter((m) => (skill === 'all' || m.skill === skill) && (type === 'all' || m.question_type === type));
    const types = [...new Set(data.filter((m) => skill === 'all' || m.skill === skill).map((m) => m.question_type))].sort();
    const grouped = {};
    list.forEach((m) => (grouped[m.question_type] ||= []).push(m));
    const chip = (v, cur, attr) => `<button class="btn ${v === cur ? 'btn-primary' : 'btn-secondary'} px-3 py-1.5" ${attr}="${esc(v)}">${esc(v === 'all' ? 'All' : (SKILL_LABEL[v] || v))}</button>`;
    root.innerHTML = pageHeader('Mistake vault', 'Every Reading and Listening question you missed, grouped by question type, so you can spot the traps before your next test.') +
      `<div class="mb-3 flex flex-wrap gap-2">${['all', 'listening', 'reading'].map((v) => chip(v, skill, 'data-skill')).join('')}</div>
       <div class="mb-6 flex flex-wrap gap-2">${['all', ...types].map((v) => chip(v, type, 'data-type')).join('')}</div>` +
      (Object.keys(grouped).length ? Object.entries(grouped).sort((a, b) => b[1].length - a[1].length).map(([qt, items]) => {
        const cats = {};
        items.forEach((m) => { cats[m.error_category] = (cats[m.error_category] || 0) + 1; });
        return `<section class="card mb-4 p-5"><div class="flex flex-wrap items-center gap-3"><h2 class="font-display text-xl">${esc(qt)}</h2>
          <span class="chip bg-danger/10 text-danger">${items.length} missed</span>
          ${Object.entries(cats).map(([c, n]) => `<span class="chip border border-line text-muted">${esc(c.replace('_', ' '))} · ${n}</span>`).join('')}</div>
          <ul class="mt-3 divide-y divide-line">${items.slice(0, 15).map((m) => `<li class="flex flex-wrap items-center gap-3 py-2 text-sm">
            <span class="min-w-0 flex-1">${esc(m.attempts?.tests?.title || 'Test')} · ${fmtDate(m.attempts?.completed_at || m.created_at)}</span>
            <span class="text-muted">${esc(m.error_category.replace('_', ' '))}</span>
            <a class="btn btn-quiet px-2 py-1" href="#/s/review/${m.attempt_id}">Review</a></li>`).join('')}</ul></section>`;
      }).join('') : emptyCard('No mistakes logged yet. Finish a Reading or Listening test and they will appear here.'));
    qsa('[data-skill]', root).forEach((b) => b.onclick = () => { skill = b.dataset.skill; type = 'all'; draw(); });
    qsa('[data-type]', root).forEach((b) => b.onclick = () => { type = b.dataset.type; draw(); });
  };
  draw();
}
