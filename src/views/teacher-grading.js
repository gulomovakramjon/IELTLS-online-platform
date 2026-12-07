import { supabase, getSignedUrl } from '../lib/supabaseClient.js';
import { esc, qs, qsa, loading, pageHeader, errorCard, emptyCard, fmtDate, nav, toast, skillChip, statusChip } from '../lib/ui.js';
import { WRITING_CRITERIA, SPEAKING_CRITERIA, BAND_OPTIONS, criteriaBand, fmtBand, wordCount } from '../lib/bands.js';
import { getMic, makeRecorder, stopStream, extFor, baseType } from '../exam/recorder.js';

/* ---------- Inbox ---------- */
export async function gradingListView(root) {
  let tab = 'pending_review';
  const draw = async () => {
    loading(root, 'grading');
    const { data, error } = await supabase.from('attempts')
      .select('id,status,completed_at,band_score,tests(title,skill),profiles(full_name)')
      .in('status', tab === 'pending_review' ? ['pending_review'] : ['graded'])
      .order('completed_at', { ascending: tab !== 'graded' ? true : false });
    if (error) { root.innerHTML = errorCard(error); return; }
    const rows = data.filter((x) => ['writing', 'speaking'].includes(x.tests?.skill));
    root.innerHTML = pageHeader('Grading inbox', 'Writing and Speaking submissions.') +
      `<div class="mb-5 flex gap-2"><button class="btn ${tab === 'pending_review' ? 'btn-primary' : 'btn-secondary'}" data-t="pending_review">To grade</button>
        <button class="btn ${tab === 'graded' ? 'btn-primary' : 'btn-secondary'}" data-t="graded">Graded</button></div>` +
      (rows.length ? `<ul class="space-y-2">${rows.map((x) => `<li><a class="card flex flex-wrap items-center gap-3 p-4 hover:bg-primary-soft" href="#/t/grading/${x.id}">
        <span class="min-w-0 flex-1"><span class="font-medium">${esc(x.profiles?.full_name || 'Student')}</span><span class="text-muted"> · ${esc(x.tests?.title)}</span></span>
        ${skillChip(x.tests?.skill)}<span class="text-sm text-muted">${fmtDate(x.completed_at)}</span>
        ${x.band_score != null ? `<span class="font-display text-xl">${fmtBand(x.band_score)}</span>` : statusChip(x.status)}</a></li>`).join('')}</ul>`
        : emptyCard(tab === 'pending_review' ? 'Nothing waiting. All caught up.' : 'No graded work yet.'));
    qsa('[data-t]', root).forEach((b) => b.onclick = () => { tab = b.dataset.t; draw(); });
  };
  await draw();
}

/* ---------- Grader ---------- */
export async function graderView(root, { params }) {
  loading(root, 'grader');
  const { data: a, error } = await supabase.from('attempts')
    .select('*,tests(title,skill,content_json),profiles(full_name)').eq('id', params[0]).single();
  if (error) { root.innerHTML = errorCard(error); return; }
  const skill = a.tests.skill;
  const criteria = skill === 'speaking' ? SPEAKING_CRITERIA : WRITING_CRITERIA;
  const prior = a.criteria_scores || {};
  let voice = null;      // {blob}
  let mic = null;
  let rec = null;

  const left = skill === 'writing' ? await writingLeft(a) : await speakingLeft(a);

  root.innerHTML = `
    <div class="mb-5 flex flex-wrap items-center gap-3"><a class="btn btn-quiet" href="#/t/grading">← Inbox</a>
      <h1 class="font-display text-2xl">${esc(a.profiles?.full_name || 'Student')} <span class="text-muted">· ${esc(a.tests.title)}</span></h1>${statusChip(a.status)}</div>
    <div class="grid gap-6 lg:grid-cols-[1fr_22rem]">
      <section class="min-w-0">${left}</section>
      <aside class="neu-raised h-fit rounded-[24px] p-6 lg:sticky lg:top-24">
        <h2 class="font-display text-xl font-bold uppercase tracking-wide">IELTS Band Rubric</h2>
        <p class="mt-1 text-xs text-[var(--bp-ink-secondary)]">Slide each criterion (4.0 – 9.0) to compute the official half-band score.</p>
        <div class="mt-4 space-y-4">${criteria.map((c) => {
          const val = prior[c.key] != null && prior[c.key] !== '' ? Number(prior[c.key]) : 6.5;
          return `<div>
            <div class="mb-1.5 flex items-center justify-between">
              <label class="label mb-0" for="c-${c.key}">${c.label}</label>
              <span id="cv-${c.key}" class="neu-inset-sm rounded-lg px-2 py-0.5 font-mono text-xs font-bold text-[var(--bp-ink-primary)]">${val.toFixed(1)}</span>
            </div>
            <input id="c-${c.key}" data-c="${c.key}" type="range" min="4" max="9" step="0.5" value="${val}" class="neu-range">
          </div>`;
        }).join('')}</div>
        <div class="neu-inset mt-5 rounded-2xl p-4 text-center">
          <p class="text-[10px] font-bold uppercase tracking-widest text-[var(--bp-ink-muted)]">Overall Band (Nearest Half)</p>
          <p id="overall" class="mt-1 font-display text-5xl font-bold bp-lime-text">–</p>
        </div>
        <label class="label mt-5" for="fb">Comments for the student</label>
        <textarea id="fb" class="input" rows="5" placeholder="What worked, what to fix next…">${esc(a.teacher_feedback || '')}</textarea>
        ${skill === 'speaking' ? `<div class="mt-4"><p class="label">Voice note (optional)</p><div id="vn" class="flex flex-wrap items-center gap-2"></div></div>` : ''}
        <button id="pub" class="btn btn-primary mt-5 w-full">${a.status === 'graded' ? 'Update grade' : 'Publish grade'}</button></aside></div>`;

  const read = () => Object.fromEntries(criteria.map((c) => [c.key, Number(qs(`#c-${c.key}`, root).value)]));
  const upd = () => {
    criteria.forEach((c) => {
      const v = Number(qs(`#c-${c.key}`, root).value);
      const lbl = qs(`#cv-${c.key}`, root);
      if (lbl) lbl.textContent = v.toFixed(1);
    });
    qs('#overall', root).textContent = fmtBand(criteriaBand(read()));
  };
  qsa('[data-c]', root).forEach((s) => s.addEventListener('input', upd));
  upd();
  bindLeft(root, a);

  if (skill === 'speaking') voiceUi();
  function voiceUi() {
    const box = qs('#vn', root);
    const draw = (state) => {
      box.innerHTML = state === 'idle' ? '<button class="btn btn-secondary" id="vr">Record</button>' :
        state === 'rec' ? '<button class="btn btn-danger" id="vs">Stop recording</button><span class="text-sm text-muted">Recording…</span>' :
        `<audio controls class="w-full" src="${URL.createObjectURL(voice.blob)}"></audio><button class="btn btn-quiet" id="vd">Discard</button>`;
      qs('#vr', box)?.addEventListener('click', async () => {
        try { mic = await getMic(); rec = makeRecorder(mic); rec.start(); draw('rec'); } catch (e) { toast(e.message, 'error'); }
      });
      qs('#vs', box)?.addEventListener('click', async () => { voice = { blob: await rec.stop() }; stopStream(mic); draw('done'); });
      qs('#vd', box)?.addEventListener('click', () => { voice = null; draw('idle'); });
    };
    draw('idle');
  }

  qs('#pub', root).onclick = async (e) => {
    const band = criteriaBand(read());
    if (band == null) return toast('Set all four criteria first.', 'error');
    e.target.disabled = true;
    try {
      let audioPath = null;
      if (voice) {
        audioPath = `teacher-feedback/${a.id}/feedback.${extFor(voice.blob.type)}`;
        const up = await supabase.storage.from('speaking-recordings').upload(audioPath, voice.blob, { contentType: baseType(voice.blob.type), upsert: true });
        if (up.error) throw up.error;
      }
      const { error: err } = await supabase.rpc('publish_grade', {
        p_attempt_id: a.id, p_band: band, p_criteria: read(), p_feedback: qs('#fb', root).value.trim(), p_audio_path: audioPath,
      });
      if (err) throw err;
      toast('Grade published. The student can see it now.');
      nav('/t/grading');
    } catch (err) { toast(err.message, 'error'); e.target.disabled = false; }
  };
  return () => { stopStream(mic); };
}

async function writingLeft(a) {
  const c = a.tests.content_json || {};
  const tasks = [['task1', 'Task 1'], ['task2', 'Task 2']].filter(([k]) => c[k] || a.answers_json?.[k]);
  let chart = '';
  if (c.task1?.chart_path) {
    try { chart = `<img class="mt-3 max-h-80 w-auto max-w-full rounded-md border border-line bg-white" alt="Task 1 chart" src="${await getSignedUrl('writing-charts', c.task1.chart_path, 7200)}">`; } catch { chart = '<p class="text-sm text-muted">Chart could not be loaded.</p>'; }
  }
  return tasks.map(([k, label]) => {
    const text = a.answers_json?.[k] || '';
    return `<article class="card mb-5 p-5"><h2 class="font-display text-xl">${label}</h2>
      <details class="mt-2" ${k === 'task1' ? 'open' : ''}><summary class="cursor-pointer text-sm font-medium">Prompt</summary>
        <p class="mt-2 whitespace-pre-line text-sm">${esc(c[k]?.prompt || '')}</p>${k === 'task1' ? chart : ''}</details>
      <p class="mt-4 text-sm font-medium">Student's response <span class="ml-2 font-normal text-muted">${wordCount(text)} words</span></p>
      <p class="mt-2 whitespace-pre-line rounded-md bg-bg p-4 leading-relaxed">${esc(text) || '<span class="text-muted">(empty)</span>'}</p></article>`;
  }).join('');
}

async function speakingLeft(a) {
  const c = a.tests.content_json || {};
  const paths = a.answers_json?.paths || {};
  const urls = {};
  await Promise.all(Object.entries(paths).map(async ([n, p]) => { try { urls[n] = await getSignedUrl('speaking-recordings', p, 7200); } catch { /* shown below */ } }));
  const qlist = { 1: c.part1 || [], 3: c.part3 || [] };
  return [1, 2, 3].map((n) => `<article class="card mb-5 p-5"><h2 class="font-display text-xl">Part ${n}</h2>
    ${n === 2 ? `<p class="mt-2 text-sm"><b>${esc(c.part2?.topic || '')}</b></p>${a.answers_json?.scratchpad ? `<p class="mt-2 whitespace-pre-line rounded-md bg-bg p-3 text-sm"><span class="text-muted">Student notes: </span>${esc(a.answers_json.scratchpad)}</p>` : ''}`
      : `<ol class="mt-2 list-decimal space-y-1 pl-5 text-sm">${qlist[n].map((q) => `<li>${esc(q)}</li>`).join('')}</ol>`}
    ${urls[n] ? `<audio controls class="mt-4 w-full" src="${urls[n]}"></audio>` : '<p class="mt-4 text-sm text-danger">Recording missing or could not be loaded.</p>'}</article>`).join('');
}
function bindLeft() {}
