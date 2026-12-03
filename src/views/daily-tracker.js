import { supabase } from '../lib/supabaseClient.js';
import { esc, qs, qsa, loading, errorCard, fmtDate, skillChip, toast } from '../lib/ui.js';
import { icon } from '../lib/icons.js';
import { neuProgressHtml } from '../lib/neu.js';
import { logActivity } from '../lib/presence.js';
import { fetchSectionMaterials, mountTeacherDropzone, renderMaterialsSection } from '../lib/course-materials.js';

const ROUTINE_TASKS = [
  {
    key: 'listening_podcast_status',
    noteKey: 'listening_podcast_source',
    section: 'Listening',
    title: 'Curated podcast / video listening',
    tag: 'Big Think · TED-Ed · BBC',
    presets: ['Big Think — Daniel Shapiro: How to Argue Effectively', 'TED-Ed', 'BBC 6 Minute English'],
    drillLink: '#/student/practice-sets/conflict-resolution',
    drillLabel: 'Open Practice Set',
    placeholder: 'e.g., Big Think — Daniel Shapiro: Escaping the Tribal Trap',
  },
  {
    key: 'listening_section_analysis_status',
    noteKey: 'l_analysis_note',
    section: 'Listening',
    title: '1 Listening section & deep analysis',
    tag: 'Transcript & shadowing',
    placeholder: 'e.g., Cambridge 19 Test 1 Part 3 — 8/10',
  },
  {
    key: 'listening_native_immersion_status',
    noteKey: 'l_immersion_note',
    section: 'Listening',
    title: 'Passive / commute native immersion',
    tag: 'Alex & Anna Roleplay',
    presets: ['Roleplay — Alex & Anna: Natural Small Talk'],
    drillLink: '#/student/practice-sets/natural-small-talk',
    drillLabel: 'Open Practice Set',
    placeholder: 'e.g., Shadowed Rounds 1–3 during commute',
  },
  {
    key: 'reading_sequential_passage_status',
    noteKey: 'reading_passage_ref',
    section: 'Reading',
    title: 'Sequential CDI Reading passage (1/day)',
    tag: 'In order',
    placeholder: 'e.g., Cambridge 19 Test 2 Passage 1 — 11/13',
  },
  {
    key: 'reading_assigned_article_status',
    noteKey: 'r_article_note',
    section: 'Reading',
    title: 'Curated / teacher-assigned article',
    tag: 'Article analysis',
    placeholder: 'e.g., The Economist — Future of Remote Work',
  },
];

const STATUS_META = {
  completed: { label: 'Completed', bg: '#dcfce7', color: '#166534' },
  in_process: { label: 'In Progress', bg: '#fef9c3', color: '#854d0e' },
  not_completed: { label: 'Pending', bg: '#fee2e2', color: '#991b1b' },
};

const normStatus = (s) => (s === 'in_progress' ? 'in_process' : STATUS_META[s] ? s : 'not_completed');

function calcStreak(dates) {
  if (!dates.length) return 0;
  const set = new Set(dates);
  let streak = 0;
  const d = new Date();
  const iso = (dt) => dt.toISOString().slice(0, 10);
  if (!set.has(iso(d))) d.setDate(d.getDate() - 1);
  while (set.has(iso(d))) { streak += 1; d.setDate(d.getDate() - 1); }
  return streak;
}

function getLast7Days() {
  const days = [];
  const names = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  for (let i = 6; i >= 0; i -= 1) {
    const d = new Date();
    d.setDate(d.getDate() - i);
    days.push({
      iso: d.toISOString().slice(0, 10),
      dow: names[d.getDay()],
      num: d.getDate(),
      isToday: i === 0,
    });
  }
  return days;
}

export async function dailyTrackerView(root, { profile }) {
  let reportDate = new Date().toISOString().slice(0, 10);
  let streak = 0;
  let activeTab = 'todo'; // 'todo' | 'log'
  let openNoteKey = null;
  let saveTimer = null;
  let assignments = [];
  let todoMaterials = [];
  let todoSubmissions = new Map();
  let state = defaultState();

  function defaultState() {
    return {
      listening_podcast_status: 'not_completed',
      listening_podcast_source: '',
      listening_section_analysis_status: 'not_completed',
      listening_native_immersion_status: 'not_completed',
      reading_sequential_passage_status: 'not_completed',
      reading_passage_ref: '',
      reading_assigned_article_status: 'not_completed',
      notes: { l_analysis_note: '', l_immersion_note: '', r_article_note: '' },
      mined_vocabulary: [],
      mined_grammar: [],
      writing_speaking_application: '',
      submitted_to_teacher: false,
    };
  }

  function counts() {
    let completed = 0, inProcess = 0, notCompleted = 0;
    ROUTINE_TASKS.forEach((t) => {
      const st = normStatus(state[t.key]);
      if (st === 'completed') completed += 1;
      else if (st === 'in_process') inProcess += 1;
      else notCompleted += 1;
    });
    const assignDone = assignments.filter((a) => ['submitted', 'reviewed'].includes(a.status)).length;
    const totalAll = ROUTINE_TASKS.length + assignments.length;
    const doneAll = completed + assignDone;
    return {
      completed,
      inProcess,
      notCompleted,
      assignDone,
      doneAll,
      totalAll,
      pct: totalAll ? Math.round((doneAll / totalAll) * 100) : 0,
    };
  }

  async function persist(submitted = false) {
    const c = counts();
    if (submitted) state.submitted_to_teacher = true;
    const { error } = await supabase.from('daily_tracker_logs').upsert({
      user_id: profile.id,
      report_date: reportDate,
      completed_count: c.completed,
      in_progress_count: c.inProcess,
      not_completed_count: c.notCompleted,
      tasks_json: state.notes,
      listening_podcast_status: state.listening_podcast_status,
      listening_podcast_source: state.listening_podcast_source || null,
      listening_section_analysis_status: state.listening_section_analysis_status,
      listening_native_immersion_status: state.listening_native_immersion_status,
      reading_sequential_passage_status: state.reading_sequential_passage_status,
      reading_passage_ref: state.reading_passage_ref || null,
      reading_assigned_article_status: state.reading_assigned_article_status,
      mined_vocabulary: state.mined_vocabulary,
      mined_grammar: state.mined_grammar,
      writing_speaking_application: state.writing_speaking_application || null,
      submitted_to_teacher: state.submitted_to_teacher,
      updated_at: new Date().toISOString(),
    }, { onConflict: 'user_id,report_date' });

    const badge = qs('#dt-save-state', root);
    if (error) {
      if (badge) badge.textContent = 'Save failed';
      toast(error.message, 'error');
      return false;
    }
    if (badge) badge.textContent = submitted ? 'Submitted' : 'Saved';
    if (submitted) {
      await logActivity('tracker_submitted', {
        report_date: reportDate, completed: c.completed, in_progress: c.inProcess, not_completed: c.notCompleted,
        vocab_count: state.mined_vocabulary.length, grammar_count: state.mined_grammar.length,
      });
    }
    return true;
  }

  function scheduleSave(immediate = false) {
    const badge = qs('#dt-save-state', root);
    if (badge) badge.textContent = 'Saving…';
    clearTimeout(saveTimer);
    if (immediate) persist(false);
    else saveTimer = setTimeout(() => persist(false), 400);
  }

  async function loadDate() {
    loading(root);
    const [rowRes, histRes, assignRes, matRes] = await Promise.all([
      supabase.from('daily_tracker_logs').select('*').eq('user_id', profile.id).eq('report_date', reportDate).maybeSingle(),
      supabase.from('daily_tracker_logs').select('report_date').eq('user_id', profile.id).gt('completed_count', 0).order('report_date', { ascending: false }).limit(60),
      supabase.from('assignments').select('id,title,instructions,due_date,status,test_id,tests(skill,duration_minutes)')
        .eq('student_id', profile.id).order('due_date', { ascending: true, nullsFirst: false }),
      fetchSectionMaterials('todo', profile),
    ]);
    if (rowRes.error) { root.innerHTML = errorCard(rowRes.error); return; }
    assignments = assignRes.data || [];
    todoMaterials = matRes.materials;
    todoSubmissions = matRes.submissions;
    streak = calcStreak((histRes.data || []).map((x) => x.report_date));
    const r = rowRes.data;
    state = defaultState();
    if (r) {
      state.listening_podcast_status = normStatus(r.listening_podcast_status);
      state.listening_podcast_source = r.listening_podcast_source || '';
      state.listening_section_analysis_status = normStatus(r.listening_section_analysis_status);
      state.listening_native_immersion_status = normStatus(r.listening_native_immersion_status);
      state.reading_sequential_passage_status = normStatus(r.reading_sequential_passage_status);
      state.reading_passage_ref = r.reading_passage_ref || '';
      state.reading_assigned_article_status = normStatus(r.reading_assigned_article_status);
      state.notes = { ...state.notes, ...(r.tasks_json || {}) };
      state.mined_vocabulary = Array.isArray(r.mined_vocabulary) ? r.mined_vocabulary : [];
      state.mined_grammar = Array.isArray(r.mined_grammar) ? r.mined_grammar : [];
      state.writing_speaking_application = r.writing_speaking_application || '';
      state.submitted_to_teacher = Boolean(r.submitted_to_teacher);
    }
    draw();
  }

  const getNote = (t) => t.noteKey === 'listening_podcast_source' ? state.listening_podcast_source : t.noteKey === 'reading_passage_ref' ? state.reading_passage_ref : (state.notes[t.noteKey] || '');
  const setNote = (t, val) => {
    if (t.noteKey === 'listening_podcast_source') state.listening_podcast_source = val;
    else if (t.noteKey === 'reading_passage_ref') state.reading_passage_ref = val;
    else state.notes[t.noteKey] = val;
  };

  function buildPlainSummary() {
    const c = counts();
    const lines = [`Daily IELTS To-Do Report (${reportDate})`, `Student: ${profile.full_name || 'Student'} | Completion: ${c.pct}% (${c.doneAll}/${c.totalAll}) | Streak: ${streak}d`, ''];
    if (assignments.length) {
      lines.push('*Teacher-Assigned Tasks*');
      assignments.forEach((a) => {
        const lbl = ['submitted', 'reviewed'].includes(a.status) ? 'Completed' : a.status === 'in_progress' ? 'In Progress' : 'Pending';
        lines.push(`- ${a.title}: [${lbl}]`);
      });
      lines.push('');
    }
    ['Listening', 'Reading'].forEach((sec) => {
      lines.push(`*${sec}*`);
      ROUTINE_TASKS.filter((t) => t.section === sec).forEach((t) => {
        const meta = STATUS_META[normStatus(state[t.key])];
        const note = getNote(t).trim();
        lines.push(`- ${t.title}: [${meta.label}]${note ? ' — ' + note : ''}`);
      });
      lines.push('');
    });
    if (state.mined_vocabulary.length) {
      lines.push(`*Mined Vocabulary (${state.mined_vocabulary.length})*`);
      state.mined_vocabulary.forEach((v) => lines.push(`- ${v.word}: ${v.definition}${v.example ? ` ("${v.example}")` : ''}`));
      lines.push('');
    }
    if (state.mined_grammar.length) {
      lines.push(`*Mined Grammar (${state.mined_grammar.length})*`);
      state.mined_grammar.forEach((g) => lines.push(`- ${g.structure}${g.example ? `: ${g.example}` : ''}`));
      lines.push('');
    }
    if (state.writing_speaking_application.trim()) lines.push('*Active Application*', state.writing_speaking_application.trim());
    return lines.join('\n');
  }

  function downloadWordReport() {
    const c = counts();
    const rows = ROUTINE_TASKS.map((t) => {
      const meta = STATUS_META[normStatus(state[t.key])];
      const note = getNote(t).trim();
      return `<tr style="background:${meta.bg};"><td style="border:1px solid #cbd5e1;padding:8px;font-weight:bold;">${t.section}</td>
        <td style="border:1px solid #cbd5e1;padding:8px;">${esc(t.title)}${note ? `<br><em style="color:#475569;font-size:12px;">Note: ${esc(note)}</em>` : ''}</td>
        <td style="border:1px solid #cbd5e1;padding:8px;font-weight:bold;color:${meta.color};">${meta.label}</td></tr>`;
    }).join('');
    const html = `<html xmlns:o='urn:schemas-microsoft-com:office:office' xmlns:w='urn:schemas-microsoft-com:office:word' xmlns='http://www.w3.org/TR/REC-html40'>
      <head><meta charset='utf-8'><title>Daily IELTS Report - ${esc(reportDate)}</title></head>
      <body style="font-family:Arial,sans-serif;color:#0f172a;padding:20px;">
        <h2>BandPilot Daily To-Do Report</h2>
        <p style="font-size:14px;color:#475569;"><strong>Student:</strong> ${esc(profile.full_name || 'Student')} | <strong>Date:</strong> ${esc(reportDate)} | <strong>Completion:</strong> ${c.pct}% | <strong>Teacher:</strong> @gulomjonov_akramjon</p>
        <table style="width:100%;border-collapse:collapse;font-size:14px;margin-top:12px;">
          <thead><tr style="background:#f1f5f9;"><th style="border:1px solid #cbd5e1;padding:8px;text-align:left;">Section</th><th style="border:1px solid #cbd5e1;padding:8px;text-align:left;">Task &amp; Notes</th><th style="border:1px solid #cbd5e1;padding:8px;text-align:left;">Status</th></tr></thead>
          <tbody>${rows}</tbody>
        </table>
      </body></html>`;
    const blob = new Blob(['\ufeff', html], { type: 'application/msword' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `BandPilot_Daily_ToDo_${(profile.full_name || 'Student').replace(/[^a-z0-9]/gi, '_')}_${reportDate}.doc`;
    document.body.appendChild(a); a.click(); document.body.removeChild(a);
    URL.revokeObjectURL(url);
  }

  function draw() {
    const c = counts();
    const week = getLast7Days();
    const logCount = state.mined_vocabulary.length + state.mined_grammar.length;

    const renderSection = (sec, ic) => {
      const secTasks = ROUTINE_TASKS.filter((t) => t.section === sec);
      const secDone = secTasks.filter((t) => normStatus(state[t.key]) === 'completed').length;
      return `
      <section class="neu-raised rounded-[24px] p-5 sm:p-6">
        <div class="mb-4 flex items-center justify-between gap-3">
          <div class="flex items-center gap-3">
            <span class="neu-raised-sm grid h-9 w-9 shrink-0 place-items-center rounded-full text-[var(--bp-lime-start)]">${icon(ic, 'h-4 w-4')}</span>
            <h2 class="font-display text-xl font-bold uppercase tracking-wide text-[var(--bp-ink-primary)]">${sec} Practice</h2>
          </div>
          <span class="font-mono text-xs font-bold text-[var(--bp-ink-muted)]">${secDone}/${secTasks.length}</span>
        </div>

        <div class="space-y-3">
          ${secTasks.map((t) => {
            const st = normStatus(state[t.key]);
            const note = getNote(t);
            const showNote = openNoteKey === t.key || Boolean(note.trim());
            return `
            <div class="neu-inset-sm rounded-2xl p-4">
              <div class="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <div class="min-w-0 flex-1">
                  <p class="font-semibold text-[var(--bp-ink-primary)]">${esc(t.title)}</p>
                  <div class="mt-1 flex flex-wrap items-center gap-2">
                    <span class="text-xs text-[var(--bp-ink-muted)]">${esc(t.tag)}</span>
                    ${t.drillLink ? `<a href="${t.drillLink}" class="text-xs font-semibold text-[var(--bp-lime-start)] hover:underline">${esc(t.drillLabel)} →</a>` : ''}
                    <button type="button" data-note-toggle="${t.key}" class="text-xs font-semibold text-[var(--bp-ink-secondary)] hover:text-[var(--bp-ink-primary)] cursor-pointer">
                      ${showNote ? 'Hide note' : '+ Note'}
                    </button>
                  </div>
                </div>

                <div class="grid w-full grid-cols-3 gap-1.5 sm:flex sm:w-auto sm:shrink-0" role="group" aria-label="${esc(t.title)} status">
                  ${[
                    ['not_completed', 'Pending', 'x', st === 'not_completed' ? 'neu-pressed text-[var(--bp-danger)]' : 'neu-raised-sm text-[var(--bp-ink-secondary)]'],
                    ['in_process', 'In Progress', 'clock', st === 'in_process' ? 'neu-pressed text-[var(--bp-amber)]' : 'neu-raised-sm text-[var(--bp-ink-secondary)]'],
                    ['completed', 'Completed', 'check', st === 'completed' ? 'neu-lime-pill' : 'neu-raised-sm text-[var(--bp-ink-secondary)]'],
                  ].map(([val, lbl, bIc, cls]) => `<button type="button" data-st-key="${t.key}" data-st-val="${val}" class="${cls} inline-flex min-h-[38px] items-center justify-center gap-1 rounded-xl px-2 py-1.5 text-[11px] font-semibold sm:px-2.5 sm:text-xs cursor-pointer transition-all duration-150 active:scale-[0.98]">${icon(bIc, 'h-3.5 w-3.5 shrink-0')}<span class="truncate">${lbl}</span></button>`).join('')}
                </div>
              </div>

              ${showNote ? `
                <div class="mt-3 space-y-2 border-t border-[var(--bp-border)] pt-3">
                  ${t.presets ? `<div class="flex flex-wrap gap-1.5">${t.presets.map((p) => `<button type="button" data-preset="${esc(p)}" data-target-key="${t.key}" class="neu-raised-sm rounded-full px-2.5 py-1 text-[11px] font-semibold text-[var(--bp-ink-secondary)] hover:text-[var(--bp-ink-primary)] cursor-pointer">${esc(p)}</button>`).join('')}</div>` : ''}
                  <input type="text" data-note-key="${t.key}" class="input text-xs" placeholder="${esc(t.placeholder)}" value="${esc(note)}">
                </div>` : ''}
            </div>`;
          }).join('')}
        </div>
      </section>`;
    };

    root.innerHTML = `
      <div class="mx-auto max-w-5xl space-y-5">
        <!-- Pinned Daily To-Do Summary Progress Bar & Weekly Date Strip -->
        <section class="bp-enter neu-raised sticky top-[4.25rem] z-20 space-y-3 rounded-[20px] p-3.5 sm:top-[4.5rem] sm:space-y-4 sm:rounded-[24px] sm:p-5">
          <div class="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between sm:gap-3">
            <div class="no-scrollbar flex items-center gap-1.5 overflow-x-auto pb-0.5 sm:gap-2 sm:pb-0">
              ${week.map((d) => {
                const active = d.iso === reportDate;
                return `<button type="button" data-pick-date="${d.iso}" class="${active ? 'neu-lime-pill' : 'neu-raised-sm text-[var(--bp-ink-secondary)]'} flex min-w-[44px] shrink-0 flex-col items-center rounded-2xl px-2.5 py-1.5 text-xs font-semibold transition-transform duration-150 active:scale-[0.98] sm:px-3 cursor-pointer">
                  <span class="text-[10px] uppercase opacity-80">${d.dow}</span>
                  <span class="font-mono text-sm font-bold">${d.num}</span>
                </button>`;
              }).join('')}
              <input id="dt-date" type="date" aria-label="Pick custom date" class="neu-inset ml-1 shrink-0 rounded-2xl px-2 py-2 font-mono text-xs text-[var(--bp-ink-secondary)] focus:outline-none" value="${reportDate}">
            </div>

            <div class="flex items-center justify-between gap-3 sm:justify-end">
              <span class="inline-flex items-center gap-1.5 font-mono text-xs font-bold text-[var(--bp-amber)]">${icon('flame', 'h-4 w-4')}${streak}d</span>
              <span class="font-mono text-xs font-bold text-[var(--bp-ink-primary)]">${c.doneAll}/${c.totalAll} (${c.pct}%)</span>
            </div>
          </div>

          ${neuProgressHtml(c.pct, 100)}
        </section>

        <!-- Clean 2-Tab Switcher: Daily Checklist | Vocab & Grammar Log -->
        <div class="bp-enter bp-delay-1 flex flex-wrap items-center justify-between gap-3">
          <div class="neu-inset grid w-full grid-cols-2 gap-1 rounded-2xl p-1 sm:inline-flex sm:w-auto" role="tablist">
            <button type="button" data-dt-tab="todo" class="rounded-xl px-3 py-2.5 text-xs font-semibold transition-all sm:px-4 sm:py-2 cursor-pointer ${activeTab === 'todo' ? 'neu-lime-pill' : 'text-[var(--bp-ink-secondary)]'}">
              Daily To-Do (${c.doneAll}/${c.totalAll})
            </button>
            <button type="button" data-dt-tab="log" class="rounded-xl px-3 py-2.5 text-xs font-semibold transition-all sm:px-4 sm:py-2 cursor-pointer ${activeTab === 'log' ? 'neu-lime-pill' : 'text-[var(--bp-ink-secondary)]'}">
              Vocab &amp; Grammar${logCount ? ` (${logCount})` : ''}
            </button>
          </div>
        </div>

        ${activeTab === 'todo' ? `
          <div class="bp-enter bp-delay-2 space-y-5">
            <!-- Teacher Drag-and-Drop & YouTube Podcast Publisher (Teachers/Admins only) -->
            <div id="bp-dropzone-todo"></div>

            <!-- Published Daily Tasks & Podcasts (course_materials) -->
            <div id="bp-materials-todo"></div>

            <!-- Teacher-Uploaded / Assigned Tests -->
            <section class="neu-raised rounded-[24px] p-5 sm:p-6">
              <div class="mb-4 flex items-center justify-between gap-3">
                <div class="flex items-center gap-3">
                  <span class="neu-raised-sm grid h-9 w-9 shrink-0 place-items-center rounded-full text-[var(--bp-lime-start)]">${icon('grading', 'h-4 w-4')}</span>
                  <h2 class="font-display text-xl font-bold uppercase tracking-wide text-[var(--bp-ink-primary)]">Teacher Tasks</h2>
                </div>
                <span class="font-mono text-xs font-bold text-[var(--bp-ink-muted)]">${c.assignDone}/${assignments.length}</span>
              </div>

              ${assignments.length ? `
                <div class="space-y-3">
                  ${assignments.map((a) => {
                    const isDone = ['submitted', 'reviewed'].includes(a.status);
                    const isProg = a.status === 'in_progress';
                    const isPend = !isDone && !isProg;
                    return `
                    <div class="neu-inset-sm rounded-2xl p-4">
                      <div class="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                        <div class="min-w-0 flex-1 space-y-1">
                          <p class="font-semibold text-[var(--bp-ink-primary)]">${esc(a.title)}</p>
                          <div class="flex flex-wrap items-center gap-2 text-xs text-[var(--bp-ink-secondary)]">
                            ${a.tests?.skill ? skillChip(a.tests.skill) : '<span class="chip neu-raised-sm text-[10px]">Assigned</span>'}
                            ${a.due_date ? `<span class="font-mono">Due ${fmtDate(a.due_date)}</span>` : ''}
                            ${a.test_id ? `<a href="#/student/cdi-exam/${a.id}" class="font-semibold text-[var(--bp-lime-start)] hover:underline">Start CDI →</a>` : ''}
                          </div>
                        </div>

                        <div class="grid w-full grid-cols-3 gap-1.5 sm:flex sm:w-auto sm:shrink-0" role="group" aria-label="${esc(a.title)} status">
                          ${[
                            ['pending', 'Pending', 'x', isPend ? 'neu-pressed text-[var(--bp-danger)]' : 'neu-raised-sm text-[var(--bp-ink-secondary)]'],
                            ['in_progress', 'In Progress', 'clock', isProg ? 'neu-pressed text-[var(--bp-amber)]' : 'neu-raised-sm text-[var(--bp-ink-secondary)]'],
                            ['submitted', 'Completed', 'check', isDone ? 'neu-lime-pill' : 'neu-raised-sm text-[var(--bp-ink-secondary)]'],
                          ].map(([val, lbl, bIc, cls]) => `<button type="button" data-as-id="${a.id}" data-as-val="${val}" class="${cls} inline-flex min-h-[38px] items-center justify-center gap-1 rounded-xl px-2 py-1.5 text-[11px] font-semibold sm:px-2.5 sm:text-xs cursor-pointer transition-all duration-150 active:scale-[0.98]">${icon(bIc, 'h-3.5 w-3.5 shrink-0')}<span class="truncate">${lbl}</span></button>`).join('')}
                        </div>
                      </div>
                    </div>`;
                  }).join('')}
                </div>`
                : `<p class="neu-inset-sm rounded-2xl p-4 text-xs text-[var(--bp-ink-muted)]">No teacher-assigned tasks right now. Focus on your recurring daily checklist below.</p>`}
            </section>

            <!-- Recurring Daily Practice Items -->
            ${renderSection('Listening', 'listening')}
            ${renderSection('Reading', 'reading')}
          </div>
        ` : `
          <div class="bp-enter bp-delay-2 space-y-5">
            <div class="grid grid-cols-1 gap-5 lg:grid-cols-2">
              <section class="neu-raised flex flex-col rounded-[24px] p-5 sm:p-6">
                <h2 class="mb-4 flex items-center gap-2.5 font-display text-lg font-bold uppercase tracking-wide">
                  <span class="neu-raised-sm grid h-8 w-8 place-items-center rounded-full text-[var(--bp-lime-start)]">${icon('sparkles', 'h-4 w-4')}</span>
                  <span>Mined Vocabulary (${state.mined_vocabulary.length})</span>
                </h2>
                <div class="grid gap-2.5 sm:grid-cols-2">
                  <input id="mv-word" class="input text-xs" placeholder="Word / collocation *">
                  <input id="mv-def" class="input text-xs" placeholder="Definition *">
                  <input id="mv-ex" class="input text-xs sm:col-span-2" placeholder="Example sentence (optional)">
                  <button type="button" id="mv-add" class="btn btn-secondary text-xs sm:col-span-2">${icon('plus', 'h-4 w-4')}<span>Add Vocabulary</span></button>
                </div>
                ${state.mined_vocabulary.length ? `<ul class="mt-4 space-y-2">${state.mined_vocabulary.map((v, i) => `
                  <li class="neu-inset-sm flex flex-wrap items-center gap-2.5 rounded-2xl px-3.5 py-2.5 text-xs">
                    <strong class="font-mono text-[var(--bp-lime-start)]">${esc(v.word)}</strong>
                    <span class="min-w-0 flex-1 text-[var(--bp-ink-secondary)]">${esc(v.definition)}${v.example ? ` — <em>"${esc(v.example)}"</em>` : ''}</span>
                    <button type="button" data-del-v="${i}" class="btn btn-quiet p-1 text-[var(--bp-danger)]">${icon('trash', 'h-3.5 w-3.5')}</button>
                  </li>`).join('')}</ul>` : ''}
              </section>

              <section class="neu-raised flex flex-col rounded-[24px] p-5 sm:p-6">
                <h2 class="mb-4 flex items-center gap-2.5 font-display text-lg font-bold uppercase tracking-wide">
                  <span class="neu-raised-sm grid h-8 w-8 place-items-center rounded-full text-[var(--bp-lime-start)]">${icon('writing', 'h-4 w-4')}</span>
                  <span>Mined Grammar (${state.mined_grammar.length})</span>
                </h2>
                <div class="grid gap-2.5">
                  <input id="mg-str" class="input text-xs" placeholder="Structure (e.g. Not only did...) *">
                  <input id="mg-ex" class="input text-xs" placeholder="Example sentence (optional)">
                  <button type="button" id="mg-add" class="btn btn-secondary text-xs">${icon('plus', 'h-4 w-4')}<span>Add Grammar Structure</span></button>
                </div>
                ${state.mined_grammar.length ? `<ul class="mt-4 space-y-2">${state.mined_grammar.map((g, i) => `
                  <li class="neu-inset-sm flex flex-wrap items-center gap-2.5 rounded-2xl px-3.5 py-2.5 text-xs">
                    <strong class="text-[var(--bp-ink-primary)]">${esc(g.structure)}</strong>
                    <span class="min-w-0 flex-1 text-[var(--bp-ink-secondary)]">${esc(g.example || '')}</span>
                    <button type="button" data-del-g="${i}" class="btn btn-quiet p-1 text-[var(--bp-danger)]">${icon('trash', 'h-3.5 w-3.5')}</button>
                  </li>`).join('')}</ul>` : ''}
              </section>
            </div>

            <section class="neu-raised rounded-[24px] p-5 sm:p-6">
              <label class="label" for="dt-apply">Writing &amp; Speaking Application</label>
              <textarea id="dt-apply" class="input text-sm" rows="3" placeholder="How did you use today's vocabulary or grammar in Writing or Speaking?">${esc(state.writing_speaking_application)}</textarea>
            </section>
          </div>
        `}

        <!-- Pinned Minimal Bottom Bar -->
        <section class="bp-enter bp-delay-3 neu-raised sticky bottom-[4.75rem] z-20 flex items-center justify-between gap-2 rounded-[20px] px-3.5 py-2.5 sm:rounded-[22px] sm:px-4 sm:py-3 md:bottom-4">
          <span id="dt-save-state" class="inline-flex shrink-0 items-center gap-1.5 font-mono text-xs text-[var(--bp-ink-muted)]">
            ${icon('check', 'h-3.5 w-3.5 text-[var(--bp-lime-start)]')}
            <span>${state.submitted_to_teacher ? 'Submitted' : 'Saved'}</span>
          </span>

          <div class="flex items-center gap-1.5 sm:gap-2">
            <button type="button" id="dt-doc" class="btn btn-secondary px-2.5 py-2 text-xs sm:px-3" title="Download Word report">
              ${icon('download', 'h-3.5 w-3.5')}<span class="hidden sm:inline">.doc</span>
            </button>
            <a id="dt-tg" href="https://t.me/gulomjonov_akramjon" target="_blank" rel="noopener" class="btn btn-secondary px-2.5 py-2 text-xs sm:px-3" title="Share via Telegram">
              ${icon('send', 'h-3.5 w-3.5')}<span class="hidden sm:inline">Telegram</span>
            </a>
            <button type="button" id="dt-submit" class="btn btn-primary px-3.5 py-2 text-xs sm:px-4">
              ${icon('check', 'h-4 w-4')}<span>Submit<span class="hidden sm:inline"> Daily Report</span></span>
            </button>
          </div>
        </section>
      </div>`;

    const refreshTodoMaterials = async () => {
      const next = await fetchSectionMaterials('todo', profile);
      todoMaterials = next.materials;
      todoSubmissions = next.submissions;
      draw();
    };
    mountTeacherDropzone(qs('#bp-dropzone-todo', root), { section: 'todo', profile, onPublished: refreshTodoMaterials });
    renderMaterialsSection(qs('#bp-materials-todo', root), {
      section: 'todo',
      moduleFilter: 'all',
      profile,
      materials: todoMaterials,
      submissions: todoSubmissions,
      onRefresh: refreshTodoMaterials,
    });

    qsa('[data-pick-date]', root).forEach((b) => {
      b.onclick = () => { if (b.dataset.pickDate !== reportDate) { reportDate = b.dataset.pickDate; loadDate(); } };
    });
    qs('#dt-date', root).onchange = (e) => { if (e.target.value) { reportDate = e.target.value; loadDate(); } };
    qsa('[data-dt-tab]', root).forEach((b) => { b.onclick = () => { activeTab = b.dataset.dtTab; draw(); }; });
    qsa('[data-note-toggle]', root).forEach((b) => {
      b.onclick = () => { openNoteKey = openNoteKey === b.dataset.noteToggle ? null : b.dataset.noteToggle; draw(); };
    });

    // Optimistic status updates for Teacher-Assigned Tasks -> Supabase assignments
    qsa('[data-as-id]', root).forEach((b) => {
      b.onclick = async () => {
        const id = b.dataset.asId;
        const nextStatus = b.dataset.asVal;
        const target = assignments.find((x) => x.id === id);
        if (!target || target.status === nextStatus) return;
        const prev = target.status;
        target.status = nextStatus; // optimistic update
        draw();
        const { error } = await supabase.from('assignments').update({ status: nextStatus }).eq('id', id);
        if (error) {
          target.status = prev; // rollback on failure
          toast(error.message, 'error');
          draw();
        }
      };
    });

    // Optimistic status updates for Recurring Daily Tasks -> Supabase daily_tracker_logs
    qsa('[data-st-key]', root).forEach((b) => {
      b.onclick = () => {
        state[b.dataset.stKey] = b.dataset.stVal;
        draw();
        scheduleSave(true);
      };
    });

    qsa('[data-preset]', root).forEach((b) => {
      b.onclick = () => {
        const t = ROUTINE_TASKS.find((x) => x.key === b.dataset.targetKey);
        if (!t) return;
        setNote(t, b.dataset.preset + (getNote(t) ? ' — ' + getNote(t) : ''));
        draw(); scheduleSave();
      };
    });
    qsa('[data-note-key]', root).forEach((inp) => {
      inp.oninput = () => { const t = ROUTINE_TASKS.find((x) => x.key === inp.dataset.noteKey); if (t) { setNote(t, inp.value); scheduleSave(); } };
    });

    qs('#mv-add', root)?.addEventListener('click', () => {
      const word = qs('#mv-word', root).value.trim(), definition = qs('#mv-def', root).value.trim(), example = qs('#mv-ex', root).value.trim();
      if (!word || !definition) return toast('Enter word and definition.', 'error');
      state.mined_vocabulary.push({ word, definition, example }); draw(); scheduleSave();
    });
    qsa('[data-del-v]', root).forEach((b) => { b.onclick = () => { state.mined_vocabulary.splice(Number(b.dataset.delV), 1); draw(); scheduleSave(); }; });
    qs('#mg-add', root)?.addEventListener('click', () => {
      const structure = qs('#mg-str', root).value.trim(), example = qs('#mg-ex', root).value.trim();
      if (!structure) return toast('Enter a grammar structure.', 'error');
      state.mined_grammar.push({ structure, example }); draw(); scheduleSave();
    });
    qsa('[data-del-g]', root).forEach((b) => { b.onclick = () => { state.mined_grammar.splice(Number(b.dataset.delG), 1); draw(); scheduleSave(); }; });
    qs('#dt-apply', root)?.addEventListener('input', (e) => { state.writing_speaking_application = e.target.value; scheduleSave(); });

    const updateTg = () => { const tg = qs('#dt-tg', root); if (tg) tg.href = 'https://t.me/gulomjonov_akramjon?text=' + encodeURIComponent(buildPlainSummary()); };
    updateTg();

    qs('#dt-submit', root).onclick = async (e) => {
      const btn = e.currentTarget;
      btn.disabled = true;
      const ok = await persist(true);
      btn.disabled = false;
      if (ok) {
        updateTg();
        try { await navigator.clipboard?.writeText(buildPlainSummary()); } catch { /* ignore */ }
        toast('Report submitted & copied for Telegram!');
        draw();
      }
    };
    qs('#dt-doc', root).onclick = () => { downloadWordReport(); toast('Word report (.doc) downloaded'); };
  }

  await loadDate();
  return () => clearTimeout(saveTimer);
}
