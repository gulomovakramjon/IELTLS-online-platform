import { supabase, getSignedUrl } from '../lib/supabaseClient.js';
import { esc, qs, qsa, loading, pageHeader, errorCard, emptyCard, fmtDate, statusChip, skillChip, toast } from '../lib/ui.js';
import { icon } from '../lib/icons.js';
import { neuProgressHtml } from '../lib/neu.js';
import { SKILLS, SKILL_LABEL, average, overallBand, fmtBand, WRITING_CRITERIA, SPEAKING_CRITERIA } from '../lib/bands.js';
import { lineChart } from '../lib/chart.js';

const DAILY_ROUTINE_ORDER = [
  ['listening_podcast_status', 'Curated podcast / video listening'],
  ['listening_section_analysis_status', '1 Listening section & deep analysis'],
  ['listening_native_immersion_status', 'Passive / commute native immersion'],
  ['reading_sequential_passage_status', 'Sequential CDI Reading passage'],
  ['reading_assigned_article_status', 'Curated / teacher-assigned article'],
];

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

function getExamDaysLeft(userId) {
  const saved = localStorage.getItem(`bp-exam-date-${userId}`);
  if (!saved) return { saved: '', days: null };
  const diff = Math.ceil((new Date(saved + 'T00:00:00') - new Date().setHours(0, 0, 0, 0)) / 86400000);
  return { saved, days: Math.max(0, diff) };
}

function getGreeting() {
  const h = new Date().getHours();
  if (h < 12) return 'Good morning';
  if (h < 18) return 'Good afternoon';
  return 'Good evening';
}

/* ---------- Student Home (/student/dashboard) — 3-Second Clarity ---------- */
export async function planView(root, { profile }) {
  loading(root);
  let targetBand = Number(profile.target_band || 7.5);
  let editingDate = false;

  async function draw() {
    const today = new Date().toISOString().slice(0, 10);
    const [trk, hist, att] = await Promise.all([
      supabase.from('daily_tracker_logs')
        .select('completed_count,listening_podcast_status,listening_section_analysis_status,listening_native_immersion_status,reading_sequential_passage_status,reading_assigned_article_status,submitted_to_teacher')
        .eq('user_id', profile.id).eq('report_date', today).maybeSingle(),
      supabase.from('daily_tracker_logs')
        .select('report_date').eq('user_id', profile.id).gt('completed_count', 0)
        .order('report_date', { ascending: false }).limit(60),
      supabase.from('attempts')
        .select('band_score,tests(skill)').eq('user_id', profile.id)
        .not('band_score', 'is', null).order('completed_at'),
    ]);
    if (trk.error || att.error) { root.innerHTML = errorCard(trk.error || att.error); return; }

    const bySkill = Object.fromEntries(SKILLS.map((s) => [s, (att.data || []).filter((x) => x.tests?.skill === s).map((x) => Number(x.band_score))]));
    const avgs = Object.fromEntries(SKILLS.map((s) => [s, average(bySkill[s])]));
    const estOverall = overallBand(avgs);
    const td = trk.data || {};
    const doneTasks = td.completed_count ?? 0;
    const pct = Math.min(100, Math.round((doneTasks / 5) * 100));
    const streak = calcStreak((hist.data || []).map((x) => x.report_date));
    const exam = getExamDaysLeft(profile.id);
    const firstName = (profile.full_name || 'Candidate').split(' ')[0];

    const nextTask = DAILY_ROUTINE_ORDER.find(([k]) => td[k] !== 'completed');
    const nextLabel = nextTask ? nextTask[1] : 'All 5 daily tasks complete — ready to submit';

    const skillCards = [
      ['listening', 'Listening', 'listening'],
      ['reading', 'Reading', 'reading'],
      ['writing', 'Writing', 'writing'],
      ['speaking', 'Speaking', 'speaking'],
    ];

    root.innerHTML = `
      <div class="mx-auto max-w-5xl space-y-6">
        <!-- Tier 1: Compact Header & 3-Stat Strip -->
        <section class="bp-enter flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <p class="font-mono text-xs uppercase tracking-widest text-[var(--bp-ink-muted)]">${today}</p>
            <h1 class="mt-1 font-display text-3xl font-bold uppercase tracking-tight text-[var(--bp-ink-primary)] sm:text-4xl">
              ${getGreeting()}, ${esc(firstName)}
            </h1>
          </div>

          <div class="flex flex-wrap items-center gap-2.5">
            <!-- Stat 1: Current / Target Band (clickable to step target) -->
            <button type="button" id="bp-step-target" class="neu-raised-sm inline-flex items-center gap-2 rounded-2xl px-3.5 py-2 text-xs font-semibold text-[var(--bp-ink-primary)] transition-transform duration-150 active:scale-[0.98] cursor-pointer" title="Click to adjust Target Band (+0.5)">
              ${icon('target', 'h-4 w-4 text-[var(--bp-lime-start)]')}
              <span class="text-[var(--bp-ink-secondary)]">Band</span>
              <span class="font-mono font-bold">${fmtBand(estOverall)} / <span class="text-[var(--bp-lime-start)]">${targetBand.toFixed(1)}</span></span>
            </button>

            <!-- Stat 2: Exam Countdown -->
            ${editingDate
              ? `<div class="neu-inset inline-flex items-center gap-1.5 rounded-2xl px-2.5 py-1">
                  <input id="bp-exam-input" type="date" class="bg-transparent font-mono text-xs text-[var(--bp-ink-primary)] focus:outline-none" value="${esc(exam.saved)}">
                  <button type="button" id="bp-exam-save" class="neu-raised-sm rounded-xl px-2 py-1 text-[11px] font-bold text-[var(--bp-lime-start)] cursor-pointer">Save</button>
                </div>`
              : `<button type="button" id="bp-exam-btn" class="neu-raised-sm inline-flex items-center gap-2 rounded-2xl px-3.5 py-2 text-xs font-semibold text-[var(--bp-ink-primary)] transition-transform duration-150 active:scale-[0.98] cursor-pointer" title="Set your IELTS exam date">
                  ${icon('planner', 'h-4 w-4 text-[var(--bp-ink-secondary)]')}
                  <span class="font-mono font-bold">${exam.days != null ? `${exam.days} Days` : 'Set Exam Date'}</span>
                </button>`
            }

            <!-- Stat 3: Study Streak -->
            <div class="neu-raised-sm inline-flex items-center gap-2 rounded-2xl px-3.5 py-2 text-xs font-semibold text-[var(--bp-ink-primary)]">
              ${icon('flame', 'h-4 w-4 text-[var(--bp-amber)]')}
              <span class="font-mono font-bold">${streak}d Streak</span>
            </div>
          </div>
        </section>

        <!-- Tier 2: Primary Action Hero ("Today's Study Plan") -->
        <section class="bp-enter bp-delay-1 neu-raised rounded-[28px] p-6 sm:p-8">
          <div class="flex flex-col gap-6 sm:flex-row sm:items-center sm:justify-between">
            <div class="min-w-0 flex-1 space-y-3">
              <div class="flex flex-wrap items-center gap-2.5">
                <span class="font-mono text-xs font-bold uppercase tracking-widest text-[var(--bp-lime-start)]">Today's Study Plan</span>
                <span class="chip neu-inset-sm font-mono text-xs">${doneTasks} / 5 completed</span>
              </div>

              <div class="max-w-xl">
                ${neuProgressHtml(pct, 100)}
              </div>

              <p class="text-sm text-[var(--bp-ink-secondary)]">
                <span class="font-semibold text-[var(--bp-ink-primary)]">${nextTask ? 'Next up:' : 'Status:'}</span>
                ${esc(nextLabel)}
              </p>
            </div>

            <div class="flex shrink-0 flex-col gap-2.5 sm:items-end">
              <a href="#/student/daily-tracker" class="btn btn-primary px-6 py-3 text-sm">
                <span>Continue Today's Routine</span>${icon('arrowRight', 'h-4 w-4')}
              </a>
              <a href="#/student/daily-drills" class="btn btn-secondary px-4 py-2 text-xs">
                ${icon('drills', 'h-3.5 w-3.5 text-[var(--bp-lime-start)]')}<span>Open Daily Drills</span>
              </a>
            </div>
          </div>
        </section>

        <!-- Tier 3: 4-Skill Quick Access Row -->
        <section class="bp-enter bp-delay-2 space-y-3">
          <div class="flex items-center justify-between">
            <h2 class="font-display text-lg font-bold uppercase tracking-wider text-[var(--bp-ink-secondary)]">Practice by Skill</h2>
            <a href="#/student/cdi-exam" class="text-xs font-semibold text-[var(--bp-ink-secondary)] hover:text-[var(--bp-ink-primary)]">All CDI Exams →</a>
          </div>
          <div class="grid grid-cols-2 gap-4 lg:grid-cols-4 lg:gap-6">
            ${skillCards.map(([key, lbl, ic]) => {
              const latest = bySkill[key].length ? bySkill[key][bySkill[key].length - 1] : null;
              return `
                <a href="#/student/cdi-exam?skill=${key}" class="neu-raised group flex flex-col justify-between gap-4 rounded-[24px] p-5 transition-transform duration-150 hover:-translate-y-0.5 active:scale-[0.98]">
                  <div class="flex items-center justify-between">
                    <span class="neu-raised-sm grid h-10 w-10 place-items-center rounded-full text-[var(--bp-lime-start)]">${icon(ic, 'h-5 w-5')}</span>
                    <span class="font-display text-3xl font-bold leading-none text-[var(--bp-ink-primary)]">${fmtBand(latest)}</span>
                  </div>
                  <div class="flex items-center justify-between">
                    <span class="text-sm font-bold text-[var(--bp-ink-primary)]">${lbl}</span>
                    <span class="text-[var(--bp-ink-muted)] transition-transform group-hover:translate-x-0.5">${icon('arrowRight', 'h-4 w-4')}</span>
                  </div>
                </a>`;
            }).join('')}
          </div>
        </section>
      </div>`;

    const stepBtn = qs('#bp-step-target', root);
    if (stepBtn) {
      stepBtn.onclick = async () => {
        targetBand = targetBand >= 9.0 ? 5.5 : Math.round((targetBand + 0.5) * 10) / 10;
        const { error } = await supabase.from('profiles').update({ target_band: targetBand }).eq('id', profile.id);
        if (error) toast(error.message, 'error');
        else { profile.target_band = targetBand; toast(`Target band set to ${targetBand.toFixed(1)}`); draw(); }
      };
    }

    const examBtn = qs('#bp-exam-btn', root);
    if (examBtn) {
      examBtn.onclick = () => { editingDate = true; draw(); qs('#bp-exam-input', root)?.focus(); };
    }
    const examSave = qs('#bp-exam-save', root);
    if (examSave) {
      examSave.onclick = () => {
        const val = qs('#bp-exam-input', root)?.value || '';
        if (val) localStorage.setItem(`bp-exam-date-${profile.id}`, val);
        else localStorage.removeItem(`bp-exam-date-${profile.id}`);
        editingDate = false;
        draw();
      };
    }
  }

  await draw();
}

/* ---------- CDI Exam Hub (/student/cdi-exam) ---------- */
export async function cdiExamHubView(root, { profile, query }) {
  loading(root);
  const initialSkill = query?.get('skill') || 'all';
  let skill = ['all', ...SKILLS].includes(initialSkill) ? initialSkill : 'all';

  const [tRes, aRes, attRes] = await Promise.all([
    supabase.from('tests').select('id,title,skill,duration_minutes,exam_type').order('created_at', { ascending: false }),
    supabase.from('assignments').select('id,title,due_date,status,test_id,tests(skill,duration_minutes)')
      .eq('student_id', profile.id).in('status', ['pending', 'in_progress']).order('due_date', { ascending: true, nullsFirst: false }),
    supabase.from('attempts').select('id,test_id,status,band_score,completed_at')
      .eq('user_id', profile.id).order('completed_at', { ascending: false }),
  ]);
  if (tRes.error) { root.innerHTML = errorCard(tRes.error); return; }

  const tests = tRes.data || [];
  const assignments = aRes.data || [];
  const latestByTest = new Map();
  (attRes.data || []).forEach((x) => {
    if (x.test_id && !latestByTest.has(x.test_id)) latestByTest.set(x.test_id, x);
  });

  function draw() {
    const filtered = skill === 'all' ? tests : tests.filter((t) => t.skill === skill);
    const filteredAssign = skill === 'all' ? assignments : assignments.filter((a) => a.tests?.skill === skill);

    root.innerHTML = `
      <div class="mx-auto max-w-5xl space-y-6">
        ${pageHeader('CDI Exams', 'Official computer-delivered IELTS mock tests. Entering a test automatically activates distraction-free exam mode.')}

        <!-- Skill Filter Pills -->
        <div class="bp-enter flex flex-wrap gap-2" role="tablist" aria-label="Filter exams by skill">
          ${['all', ...SKILLS].map((s) => `
            <button type="button" data-exam-skill="${s}" class="btn ${s === skill ? 'neu-lime-pill' : 'neu-raised-sm text-[var(--bp-ink-secondary)]'} px-4 py-2 text-xs">
              ${s === 'all' ? 'All Skills' : SKILL_LABEL[s]}
            </button>`).join('')}
        </div>

        ${filteredAssign.length ? `
          <section class="bp-enter bp-delay-1 space-y-3">
            <h2 class="font-display text-lg font-bold uppercase tracking-wider text-[var(--bp-ink-secondary)]">Assigned by Tutor (${filteredAssign.length})</h2>
            <div class="grid grid-cols-1 gap-4 md:grid-cols-2">
              ${filteredAssign.map((a) => `
                <article class="neu-raised flex items-center justify-between gap-4 rounded-[24px] p-5">
                  <div class="min-w-0 flex-1 space-y-1.5">
                    <p class="truncate font-semibold text-[var(--bp-ink-primary)]">${esc(a.title)}</p>
                    <div class="flex flex-wrap items-center gap-2 text-xs text-[var(--bp-ink-secondary)]">
                      ${a.tests?.skill ? skillChip(a.tests.skill) : ''}
                      ${a.due_date ? `<span class="font-mono">Due ${fmtDate(a.due_date)}</span>` : ''}
                    </div>
                  </div>
                  ${a.test_id
                    ? `<a href="#/student/cdi-exam/${a.id}" class="btn btn-primary shrink-0 px-4 py-2 text-xs">${a.status === 'in_progress' ? 'Resume' : 'Start'}</a>`
                    : statusChip(a.status)}
                </article>`).join('')}
            </div>
          </section>` : ''}

        <section class="bp-enter bp-delay-2 space-y-3">
          <h2 class="font-display text-lg font-bold uppercase tracking-wider text-[var(--bp-ink-secondary)]">Practice Library (${filtered.length})</h2>
          ${filtered.length ? `
            <div class="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
              ${filtered.map((t) => {
                const att = latestByTest.get(t.id);
                let badgeHtml = `<span class="chip neu-inset-sm text-[11px] text-[var(--bp-ink-muted)]">Not Started</span>`;
                if (att?.band_score != null) {
                  badgeHtml = `<span class="chip neu-pressed font-mono text-[11px] font-bold text-[var(--bp-lime-start)]">Band ${fmtBand(att.band_score)}</span>`;
                } else if (att?.status === 'pending_review') {
                  badgeHtml = `<span class="chip neu-inset-sm text-[11px] text-[var(--bp-amber)]">In Review</span>`;
                } else if (att) {
                  badgeHtml = `<span class="chip neu-inset-sm text-[11px] text-[var(--bp-amber)]">In Progress</span>`;
                }
                return `
                  <article class="neu-raised flex flex-col justify-between gap-4 rounded-[24px] p-5">
                    <div class="space-y-2.5">
                      <div class="flex items-center justify-between gap-2">
                        ${skillChip(t.skill)}
                        <span class="font-mono text-xs text-[var(--bp-ink-muted)]">${t.duration_minutes}m</span>
                      </div>
                      <h3 class="font-semibold leading-snug text-[var(--bp-ink-primary)]">${esc(t.title)}</h3>
                    </div>
                    <div class="flex items-center justify-between gap-2 border-t border-[var(--bp-border)] pt-3.5">
                      ${badgeHtml}
                      <div class="flex items-center gap-2">
                        ${att && ['reading', 'listening'].includes(t.skill) ? `<a href="#/student/review/${att.id}" class="btn btn-quiet px-2 py-1 text-xs">Review</a>` : ''}
                        <a href="#/student/test/${t.id}" class="btn btn-secondary px-3.5 py-1.5 text-xs">${att ? 'Retake' : 'Start'}</a>
                      </div>
                    </div>
                  </article>`;
              }).join('')}
            </div>` : emptyCard('No CDI tests available for this skill yet.')}
        </section>
      </div>`;

    qsa('[data-exam-skill]', root).forEach((b) => {
      b.onclick = () => { skill = b.dataset.examSkill; draw(); };
    });
  }

  draw();
}

/* ---------- Error Notebook (/student/error-notebook) — 2-Tab Clean List ---------- */
export async function mistakesView(root, { profile }) {
  loading(root);
  const { data, error } = await supabase.from('mistake_logs')
    .select('id,attempt_id,skill,question_type,error_category,created_at,attempts(completed_at,tests(title))')
    .eq('user_id', profile.id).order('created_at', { ascending: false });
  if (error) { root.innerHTML = errorCard(error); return; }

  const storageKey = `bp-mastered-mistakes-${profile.id}`;
  let masteredIds = new Set();
  try {
    masteredIds = new Set(JSON.parse(localStorage.getItem(storageKey) || '[]'));
  } catch { masteredIds = new Set(); }

  const saveMastered = () => {
    localStorage.setItem(storageKey, JSON.stringify([...masteredIds]));
  };

  let tab = 'review'; // 'review' | 'mastered'
  let rootCause = 'all';

  function draw() {
    const reviewItems = data.filter((m) => !masteredIds.has(m.id));
    const masteredItems = data.filter((m) => masteredIds.has(m.id));
    const baseList = tab === 'review' ? reviewItems : masteredItems;
    const causes = [...new Set(baseList.map((m) => m.error_category).filter(Boolean))].sort();
    if (rootCause !== 'all' && !causes.includes(rootCause)) rootCause = 'all';
    const list = rootCause === 'all' ? baseList : baseList.filter((m) => m.error_category === rootCause);

    root.innerHTML = `
      <div class="mx-auto max-w-5xl space-y-6">
        ${pageHeader('Error Notebook', 'Review missed Reading & Listening questions by root cause and mark them mastered once fixed.')}

        <!-- 2-Tab Segmented Control -->
        <div class="bp-enter flex flex-wrap items-center justify-between gap-3">
          <div class="neu-inset inline-flex gap-1 rounded-2xl p-1" role="tablist">
            <button type="button" data-err-tab="review" class="rounded-xl px-4 py-2 text-xs font-semibold transition-all cursor-pointer ${tab === 'review' ? 'neu-lime-pill' : 'text-[var(--bp-ink-secondary)]'}">
              Needs Review (${reviewItems.length})
            </button>
            <button type="button" data-err-tab="mastered" class="rounded-xl px-4 py-2 text-xs font-semibold transition-all cursor-pointer ${tab === 'mastered' ? 'neu-lime-pill' : 'text-[var(--bp-ink-secondary)]'}">
              Mastered (${masteredItems.length})
            </button>
          </div>
        </div>

        <!-- Root-Cause Filter Pills -->
        ${causes.length ? `
          <div class="bp-enter bp-delay-1 flex flex-wrap gap-2">
            ${['all', ...causes].map((c) => `
              <button type="button" data-cause="${esc(c)}" class="btn ${c === rootCause ? 'neu-pressed text-[var(--bp-lime-start)]' : 'neu-raised-sm text-[var(--bp-ink-secondary)]'} px-3.5 py-1.5 text-xs capitalize">
                ${c === 'all' ? 'All Causes' : esc(c.replace(/_/g, ' '))}
              </button>`).join('')}
          </div>` : ''}

        <!-- Mistake Cards -->
        ${list.length ? `
          <ul class="bp-enter bp-delay-2 space-y-3">
            ${list.map((m) => {
              const isMastered = masteredIds.has(m.id);
              return `
                <li class="neu-raised flex flex-wrap items-center justify-between gap-4 rounded-[22px] p-5">
                  <div class="min-w-0 flex-1 space-y-1.5">
                    <div class="flex flex-wrap items-center gap-2">
                      ${skillChip(m.skill)}
                      <span class="chip neu-inset-sm text-[11px] capitalize text-[var(--bp-amber)]">${esc((m.error_category || 'mistake').replace(/_/g, ' '))}</span>
                    </div>
                    <p class="font-semibold text-[var(--bp-ink-primary)]">${esc(m.question_type)} — <span class="font-normal text-[var(--bp-ink-secondary)]">${esc(m.attempts?.tests?.title || 'CDI Practice')}</span></p>
                    <p class="font-mono text-[11px] text-[var(--bp-ink-muted)]">${fmtDate(m.attempts?.completed_at || m.created_at)}</p>
                  </div>
                  <div class="flex shrink-0 items-center gap-2">
                    <button type="button" data-toggle-master="${m.id}" class="btn btn-secondary px-3 py-1.5 text-xs">
                      ${icon('check', 'h-3.5 w-3.5')}<span>${isMastered ? 'Move to Review' : 'Mastered'}</span>
                    </button>
                    <a href="#/student/review/${m.attempt_id}" class="btn btn-secondary px-3.5 py-1.5 text-xs">
                      <span>Retry Question</span>${icon('arrowRight', 'h-3.5 w-3.5')}
                    </a>
                  </div>
                </li>`;
            }).join('')}
          </ul>` : emptyCard(tab === 'review' ? 'No mistakes waiting for review. Complete a Reading or Listening test to log mistakes automatically.' : 'No mastered mistakes yet. Mark reviewed errors as mastered to track progress.')}
      </div>`;

    qsa('[data-err-tab]', root).forEach((b) => { b.onclick = () => { tab = b.dataset.errTab; rootCause = 'all'; draw(); }; });
    qsa('[data-cause]', root).forEach((b) => { b.onclick = () => { rootCause = b.dataset.cause; draw(); }; });
    qsa('[data-toggle-master]', root).forEach((b) => {
      b.onclick = () => {
        const id = b.dataset.toggleMaster;
        if (masteredIds.has(id)) masteredIds.delete(id);
        else masteredIds.add(id);
        saveMastered();
        draw();
      };
    });
  }

  draw();
}

/* ---------- Band Progress (Deep-Link View) ---------- */
export async function progressView(root, { profile }) {
  loading(root);
  const { data, error } = await supabase.from('attempts').select('band_score,completed_at,tests(skill)')
    .eq('user_id', profile.id).not('band_score', 'is', null).order('completed_at');
  if (error) { root.innerHTML = errorCard(error); return; }
  const by = Object.fromEntries(SKILLS.map((s) => [s, data.filter((x) => x.tests?.skill === s).map((x) => Number(x.band_score))]));
  const avgs = Object.fromEntries(SKILLS.map((s) => [s, average(by[s])]));
  const overall = overallBand(avgs);
  root.innerHTML = pageHeader('Band Progress', 'Track your official half-band progression across all 4 CDI skills.') + `
    <section class="mb-6 grid gap-5 md:grid-cols-3">
      <div class="stat"><p class="text-xs font-bold uppercase tracking-wider text-[var(--bp-ink-muted)]">Estimated overall band</p><p class="mt-2 font-display text-5xl font-bold">${fmtBand(overall)}</p></div>
      <div class="stat"><p class="text-xs font-bold uppercase tracking-wider text-[var(--bp-ink-muted)]">Target band</p><p class="mt-2 font-display text-5xl font-bold bp-lime-text">${fmtBand(profile.target_band)}</p></div>
      <div class="stat"><p class="text-xs font-bold uppercase tracking-wider text-[var(--bp-ink-muted)]">Gap to target</p><p class="mt-2 font-display text-5xl font-bold">${overall != null && profile.target_band != null ? Math.max(0, profile.target_band - overall).toFixed(1) : '–'}</p></div>
    </section>
    <section class="mb-6 grid gap-5 sm:grid-cols-2 lg:grid-cols-4">${SKILLS.map((s) => `
      <div class="stat"><p class="text-xs font-bold uppercase tracking-wider text-[var(--bp-ink-muted)]">${SKILL_LABEL[s]}</p>
        <p class="mt-2 font-display text-4xl font-bold">${fmtBand(by[s].length ? by[s][by[s].length - 1] : null)}</p>
        <p class="mt-1 text-xs text-[var(--bp-ink-secondary)]">${by[s].length ? `Avg ${fmtBand(avgs[s])} · ${by[s].length} graded` : 'No graded work yet'}</p></div>`).join('')}
    </section>
    <section class="card p-6"><h2 class="mb-3 font-display text-xl font-bold uppercase">Band Score Trajectory</h2>
      ${lineChart(data.map((x) => ({ skill: x.tests?.skill, band: x.band_score, at: x.completed_at })))}</section>`;
}

/* ---------- Graded Work & Feedback (Deep-Link View) ---------- */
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
    const head = `<div class="flex flex-wrap items-center gap-3"><div class="min-w-0 flex-1"><p class="font-semibold">${esc(x.tests?.title)}</p>
      <p class="mt-1 flex items-center gap-2 text-xs text-[var(--bp-ink-secondary)]">${skillChip(sk)} ${fmtDate(x.completed_at)}</p></div>
      <p class="font-display text-4xl font-bold bp-lime-text">${fmtBand(x.band_score)}</p></div>`;
    if (['reading', 'listening'].includes(sk)) {
      return `<li class="card p-5">${head}<p class="mt-2 font-mono text-xs text-[var(--bp-ink-secondary)]">${x.answers_json?.correct ?? '–'} / ${x.answers_json?.total ?? '–'} correct</p>
        ${x.answers_json?.results ? `<a class="btn btn-secondary mt-3 text-xs" href="#/student/review/${x.id}">Review answers</a>` : ''}</li>`;
    }
    const scores = x.criteria_scores || {};
    const essays = sk === 'writing' ? ['task1', 'task2'].filter((k) => x.answers_json?.[k]).map((k) => `
      <details class="mt-3"><summary class="cursor-pointer text-sm font-semibold">Your ${k === 'task1' ? 'Task 1' : 'Task 2'} (${x.answers_json.word_counts?.[k] ?? ''} words)</summary>
      <p class="reading-scale neu-inset mt-2 whitespace-pre-line rounded-2xl p-4">${esc(x.answers_json[k])}</p></details>`).join('') : '';
    return `<li class="card p-5" data-attempt="${x.id}">${head}
      <dl class="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">${crit(x).map((c) => `<div class="neu-inset rounded-2xl p-3"><dt class="text-[11px] font-bold uppercase text-[var(--bp-ink-muted)]">${c.label}</dt><dd class="font-display text-2xl font-bold">${fmtBand(scores[c.key])}</dd></div>`).join('')}</dl>
      ${x.teacher_feedback ? `<div class="neu-inset mt-4 rounded-2xl p-4"><p class="text-xs font-bold uppercase text-[var(--bp-ink-muted)]">Tutor Comments</p><p class="mt-1 whitespace-pre-line text-sm">${esc(x.teacher_feedback)}</p></div>` : ''}
      ${essays}
      ${sk === 'speaking' ? `<div class="mt-3 space-y-2" data-audio><button class="btn btn-secondary text-xs" data-load="${x.id}">Load recordings${x.teacher_audio_path ? ' &amp; tutor voice note' : ''}</button></div>` : ''}</li>`;
  };

  root.innerHTML = pageHeader('Graded Work & Feedback', 'Tutor rubrics for Writing & Speaking, plus auto-graded Reading & Listening reviews.') +
    (pending.length ? `<section class="mb-8"><h2 class="mb-3 font-display text-xl font-bold uppercase">Awaiting Tutor Review</h2><ul class="space-y-3">${pending.map((x) =>
      `<li class="card flex items-center gap-3 p-4"><span class="min-w-0 flex-1 font-medium">${esc(x.tests?.title)} · ${fmtDate(x.completed_at)}</span>${statusChip('pending_review')}</li>`).join('')}</ul></section>` : '') +
    `<section><h2 class="mb-3 font-display text-xl font-bold uppercase">Graded Attempts</h2>${done.length ? `<ul class="space-y-4">${done.map(item).join('')}</ul>` : emptyCard('No graded attempts yet.')}</section>`;

  qsa('[data-load]', root).forEach((b) => {
    b.onclick = async () => {
      const x = data.find((d) => d.id === b.dataset.load);
      b.disabled = true; b.textContent = 'Loading…';
      try {
        const parts = Object.entries(x.answers_json?.paths || {});
        const urls = await Promise.all(parts.map(([, p]) => getSignedUrl('speaking-recordings', p)));
        const tv = x.teacher_audio_path ? await getSignedUrl('speaking-recordings', x.teacher_audio_path) : null;
        b.closest('[data-audio]').innerHTML = parts.map(([n], i) => `<div><p class="text-xs font-semibold text-[var(--bp-ink-muted)]">Your Part ${n}</p><audio controls class="mt-1 w-full" src="${urls[i]}"></audio></div>`).join('') +
          (tv ? `<div><p class="text-xs font-bold text-[var(--bp-lime-start)]">Tutor Voice Note</p><audio controls class="mt-1 w-full" src="${tv}"></audio></div>` : '');
      } catch (e) { toast(e.message, 'error'); b.disabled = false; b.textContent = 'Try again'; }
    };
  });
}
