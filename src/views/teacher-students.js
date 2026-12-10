import { supabase } from '../lib/supabaseClient.js';
import { esc, qs, qsa, loading, pageHeader, errorCard, emptyCard, toast, fmtDate } from '../lib/ui.js';
import { SKILLS, SKILL_LABEL, average, overallBand, fmtBand } from '../lib/bands.js';
import { lineChart, accuracyBar } from '../lib/chart.js';

let selected = null;

export async function studentsView(root) {
  loading(root, 'students');
  const { data: rawStudents, error } = await supabase.from('profiles')
    .select('id,full_name,email,target_band,exam_type,created_at').eq('role', 'student').order('full_name');
  if (error) { root.innerHTML = errorCard(error); return; }
  // Deduplicate defensively by id and lowercased email
  const seenIds = new Set();
  const seenEmails = new Set();
  const students = (rawStudents || []).filter((s) => {
    const em = (s.email || '').trim().toLowerCase();
    if (seenIds.has(s.id) || (em && seenEmails.has(em))) return false;
    seenIds.add(s.id);
    if (em) seenEmails.add(em);
    return true;
  });
  if (!students.length) { root.innerHTML = pageHeader('Student Management') + emptyCard('No students yet. Students create their own account on the sign-in page and will appear here.'); return; }
  if (!students.find((s) => s.id === selected)) selected = students[0].id;

  let searchQuery = '';
  let examFilter = 'all';

  root.innerHTML = pageHeader('Student Management') + `
    <!-- Top Filter & Search Bar -->
    <section class="bp-enter card mb-4 flex flex-wrap items-center gap-3 p-4 sm:p-5 lg:mb-6">
      <div class="min-w-[200px] flex-1">
        <input id="stu-search" type="search" class="input" placeholder="Search students by name…">
      </div>
      <select id="stu-exam-filter" class="input w-auto text-sm" aria-label="Filter by exam type">
        <option value="all">All exams</option>
        <option value="academic">Academic</option>
        <option value="general">General Training</option>
      </select>
      <span id="stu-count" class="chip neu-inset-sm font-mono text-xs">${students.length} students</span>
    </section>

    <div class="grid grid-cols-1 items-start gap-4 lg:grid-cols-12 lg:gap-6">
      <nav class="bp-enter bp-delay-1 card h-fit p-3 lg:sticky lg:top-20 lg:col-span-3" aria-label="Students">
        <ul id="list" class="space-y-1"></ul>
      </nav>
      <div id="detail" class="bp-enter bp-delay-2 min-w-0 space-y-4 lg:col-span-9 lg:space-y-6"></div>
    </div>`;

  function renderRoster() {
    const q = searchQuery.trim().toLowerCase();
    const filtered = students.filter((s) => {
      const matchName = !q || (s.full_name || '').toLowerCase().includes(q);
      const matchExam = examFilter === 'all' || (s.exam_type || 'academic') === examFilter;
      return matchName && matchExam;
    });
    const countEl = qs('#stu-count', root);
    if (countEl) countEl.textContent = `${filtered.length} student${filtered.length === 1 ? '' : 's'}`;
    const listEl = qs('#list', root);
    if (!filtered.length) {
      listEl.innerHTML = '<li class="px-3 py-4 text-center text-xs text-muted">No matching students.</li>';
      return;
    }
    if (!filtered.find((s) => s.id === selected)) selected = filtered[0].id;
    listEl.innerHTML = filtered.map((s) =>
      `<li><button class="nav-link w-full justify-between text-left" data-s="${s.id}" ${s.id === selected ? 'aria-current="page"' : ''}><span class="truncate">${esc(s.full_name || 'Unnamed student')}</span><span class="font-mono text-[10px] uppercase text-muted">${esc((s.exam_type || 'ac').slice(0, 2))}</span></button></li>`
    ).join('');
    qsa('[data-s]', listEl).forEach((b) => {
      b.onclick = () => {
        selected = b.dataset.s;
        qsa('[data-s]', listEl).forEach((x) => { if (x === b) x.setAttribute('aria-current', 'page'); else x.removeAttribute('aria-current'); });
        detail(students.find((s) => s.id === selected));
      };
    });
    detail(students.find((s) => s.id === selected));
  }

  qs('#stu-search', root).oninput = (e) => { searchQuery = e.target.value; renderRoster(); };
  qs('#stu-exam-filter', root).onchange = (e) => { examFilter = e.target.value; renderRoster(); };
  renderRoster();

  async function detail(s) {
    const box = qs('#detail', root);
    loading(box, 'analytics', { embedded: true });
    const [att, asg, mis, trk] = await Promise.all([
      supabase.from('attempts').select('id,band_score,status,completed_at,answers_json,tests(skill,title)').eq('user_id', s.id).order('completed_at'),
      supabase.from('assignments').select('id,status').eq('student_id', s.id),
      supabase.from('mistake_logs').select('error_category').eq('user_id', s.id),
      supabase.from('daily_tracker_logs').select('*').eq('user_id', s.id).order('report_date', { ascending: false }).limit(7),
    ]);
    const err = att.error || asg.error || mis.error;
    if (err) { box.innerHTML = errorCard(err); return; }

    const graded = att.data.filter((a) => a.band_score != null);
    const avgs = Object.fromEntries(SKILLS.map((k) => [k, average(graded.filter((a) => a.tests?.skill === k).map((a) => a.band_score))]));
    const overall = overallBand(avgs);
    const doneCount = asg.data.filter((a) => ['submitted', 'reviewed'].includes(a.status)).length;
    const rate = asg.data.length ? Math.round((doneCount / asg.data.length) * 100) : null;

    const acc = {};
    att.data.forEach((a) => (a.answers_json?.results || []).forEach((r) => {
      const t = (acc[r.type] ||= { total: 0, ok: 0 });
      t.total += 1; if (r.correct) t.ok += 1;
    }));
    const cats = {};
    mis.data.forEach((m) => { cats[m.error_category] = (cats[m.error_category] || 0) + 1; });

    box.innerHTML = `
      <section class="card mb-6 flex flex-wrap items-end gap-4 p-5">
        <div class="min-w-0 flex-1"><h2 class="font-display text-2xl">${esc(s.full_name || 'Unnamed student')}</h2><p class="text-sm text-muted">Joined ${fmtDate(s.created_at)}</p></div>
        <div><label class="label" for="tb">Target band</label><select id="tb" class="input">${[''].concat(Array.from({ length: 11 }, (_, i) => 4 + i * 0.5)).map((v) => `<option value="${v}" ${String(s.target_band ?? '') === String(v) && v !== '' || (v === '' && s.target_band == null) ? 'selected' : ''}>${v === '' ? 'Not set' : Number(v).toFixed(1)}</option>`).join('')}</select></div>
        <div><label class="label" for="et">Exam</label><select id="et" class="input"><option value="academic" ${s.exam_type === 'academic' ? 'selected' : ''}>Academic</option><option value="general" ${s.exam_type === 'general' ? 'selected' : ''}>General Training</option></select></div>
        <button class="btn btn-secondary" id="save">Save</button></section>
      <section class="mb-6 grid gap-4 sm:grid-cols-3">
        <div class="stat"><p class="text-sm text-muted">Current overall band</p><p class="mt-1 font-display text-4xl">${fmtBand(overall)}</p><p class="text-sm text-muted">Target ${fmtBand(s.target_band)}</p></div>
        <div class="stat"><p class="text-sm text-muted">Assignments completed</p><p class="mt-1 font-display text-4xl">${rate == null ? '–' : rate + '%'}</p><p class="text-sm text-muted">${doneCount} of ${asg.data.length}</p></div>
        <div class="stat"><p class="text-sm text-muted">Graded attempts</p><p class="mt-1 font-display text-4xl">${graded.length}</p><p class="text-sm text-muted">${att.data.length - graded.length} awaiting review</p></div></section>
      <section class="mb-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">${SKILLS.map((k) =>
        `<div class="stat"><p class="text-sm text-muted">${SKILL_LABEL[k]} average</p><p class="mt-1 font-display text-3xl">${fmtBand(avgs[k])}</p></div>`).join('')}</section>
      <section class="card mb-6 p-5"><h3 class="mb-3 font-display text-xl">Band score progression</h3>
        ${lineChart(graded.map((a) => ({ skill: a.tests?.skill, band: a.band_score, at: a.completed_at })))}</section>
      <section class="grid gap-6 xl:grid-cols-2">
        <div class="card p-5"><h3 class="mb-3 font-display text-xl">Accuracy by question type</h3>
          ${Object.keys(acc).length ? `<table class="w-full text-sm"><thead class="text-left text-muted"><tr><th class="pb-2 font-medium">Type</th><th class="pb-2 font-medium">Correct</th><th class="pb-2 font-medium">Accuracy</th></tr></thead><tbody>
            ${Object.entries(acc).sort((a, b) => a[1].ok / a[1].total - b[1].ok / b[1].total).map(([t, v]) =>
              `<tr class="border-t border-line"><td class="py-2">${esc(t)}</td><td class="py-2 tabular-nums">${v.ok}/${v.total}</td><td class="py-2">${accuracyBar(v.ok / v.total)}</td></tr>`).join('')}</tbody></table>`
            : '<p class="text-muted">No Reading or Listening answers yet.</p>'}</div>
        <div class="card p-5"><h3 class="mb-3 font-display text-xl">Top error categories</h3>
          ${Object.keys(cats).length ? `<ul class="space-y-2">${Object.entries(cats).sort((a, b) => b[1] - a[1]).map(([c, n]) =>
            `<li class="flex justify-between border-t border-line pt-2 text-sm first:border-0 first:pt-0"><span>${esc(c.replace('_', ' '))}</span><span class="tabular-nums text-muted">${n}</span></li>`).join('')}</ul>`
            : '<p class="text-muted">No mistakes logged yet.</p>'}</div></section>
      <section class="card mt-6 p-5"><h3 class="mb-3 font-display text-xl">Recent Daily Study Tracker logs</h3>
        ${(trk.data || []).length ? `<div class="space-y-3">${(trk.data || []).map((d) => `
          <div class="rounded-lg border border-line bg-bg/50 p-3.5 text-sm">
            <div class="flex flex-wrap items-center justify-between gap-2">
              <span class="font-mono font-semibold">${esc(d.report_date)}</span>
              <div class="flex flex-wrap gap-1.5">
                <span class="chip bg-success/15 text-success">Completed: ${d.completed_count}</span>
                <span class="chip bg-accent/15 text-accent-ink">In Process: ${d.in_progress_count}</span>
                <span class="chip bg-danger/15 text-danger">Not Done: ${d.not_completed_count}</span>
                ${d.submitted_to_teacher ? '<span class="chip bg-primary-soft text-primary">Submitted ✓</span>' : ''}
              </div>
            </div>
            ${(d.mined_vocabulary || []).length || (d.mined_grammar || []).length ? `<p class="mt-2 text-xs text-muted">Mined: <strong>${(d.mined_vocabulary || []).length}</strong> vocab · <strong>${(d.mined_grammar || []).length}</strong> grammar</p>` : ''}
            ${d.writing_speaking_application ? `<p class="mt-1.5 text-xs text-ink"><strong>Application:</strong> ${esc(d.writing_speaking_application)}</p>` : ''}
          </div>`).join('')}</div>` : '<p class="text-sm text-muted">No Daily Tracker entries submitted yet.</p>'}</section>`;

    qs('#save', box).onclick = async () => {
      const tb = qs('#tb', box).value;
      const { error } = await supabase.from('profiles').update({ target_band: tb === '' ? null : Number(tb), exam_type: qs('#et', box).value }).eq('id', s.id).select();
      if (error) return toast(error.message, 'error');
      s.target_band = tb === '' ? null : Number(tb); s.exam_type = qs('#et', box).value;
      toast('Saved'); detail(s);
    };
  }
}
