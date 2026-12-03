import { supabase, getSignedUrl } from '../lib/supabaseClient.js';
import { esc, qs, qsa, loading, pageHeader, errorCard, emptyCard, fmtDate, statusChip, skillChip, toast } from '../lib/ui.js';
import { icon } from '../lib/icons.js';
import { neuProgressHtml } from '../lib/neu.js';
import { SKILLS, SKILL_LABEL, average, overallBand, fmtBand, WRITING_CRITERIA, SPEAKING_CRITERIA } from '../lib/bands.js';
import { lineChart } from '../lib/chart.js';
import { DRILL_MODULES } from '../lib/drillModules.js';
import { isAppInstalled, triggerAppInstall } from '../lib/pwa.js';
import { fetchSectionMaterials, mountTeacherDropzone, renderMaterialsSection } from '../lib/course-materials.js';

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

    const showAppNotice = !isAppInstalled() && localStorage.getItem('bp-app-notice-dismissed') !== '1';

    root.innerHTML = `
      <div class="mx-auto max-w-5xl space-y-6">
        ${showAppNotice ? `
          <!-- Student App Download Notice Banner -->
          <section id="bp-app-banner" class="bp-enter neu-raised flex flex-col gap-3 rounded-[22px] p-4 sm:flex-row sm:items-center sm:justify-between sm:px-5">
            <div class="flex items-center gap-3">
              <span class="neu-raised-sm grid h-10 w-10 shrink-0 place-items-center rounded-2xl text-[var(--bp-lime-start)]">${icon('smartphone', 'h-5 w-5')}</span>
              <div class="min-w-0">
                <p class="text-sm font-bold text-[var(--bp-ink-primary)]">BandPilot App is available to download</p>
                <p class="text-xs text-[var(--bp-ink-secondary)]">Install it on your phone or computer for faster full-screen IELTS practice and instant notifications.</p>
              </div>
            </div>
            <div class="flex shrink-0 items-center gap-2">
              <button type="button" id="bp-banner-install" class="btn btn-primary px-4 py-2 text-xs">
                ${icon('download', 'h-3.5 w-3.5')}<span>Download App</span>
              </button>
              <button type="button" id="bp-banner-close" class="neu-raised-sm grid h-9 w-9 place-items-center rounded-xl text-[var(--bp-ink-muted)] hover:text-[var(--bp-ink-primary)] cursor-pointer" aria-label="Dismiss notice">
                ${icon('x', 'h-4 w-4')}
              </button>
            </div>
          </section>` : ''}

        <!-- Tier 1: Compact Header & 3-Stat Strip -->
        <section class="bp-enter flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <p class="font-mono text-xs uppercase tracking-widest text-[var(--bp-ink-muted)]">${today}</p>
            <h1 class="mt-1 font-display text-3xl font-bold uppercase tracking-tight text-[var(--bp-ink-primary)] sm:text-4xl">
              ${getGreeting()}, ${esc(firstName)}
            </h1>
          </div>

          <div class="grid grid-cols-3 gap-2 sm:flex sm:flex-wrap sm:items-center sm:gap-2.5">
            <button type="button" id="bp-step-target" class="neu-raised-sm inline-flex min-h-[42px] items-center justify-center gap-1.5 rounded-2xl px-2.5 py-2 text-[11px] font-semibold text-[var(--bp-ink-primary)] transition-transform duration-150 active:scale-[0.98] sm:px-3.5 sm:text-xs cursor-pointer" title="Click to adjust Target Band (+0.5)">
              ${icon('target', 'h-3.5 w-3.5 shrink-0 text-[var(--bp-lime-start)] sm:h-4 sm:w-4')}
              <span class="hidden text-[var(--bp-ink-secondary)] sm:inline">Band</span>
              <span class="truncate font-mono font-bold">${fmtBand(estOverall)}/<span class="text-[var(--bp-lime-start)]">${targetBand.toFixed(1)}</span></span>
            </button>

            ${editingDate
              ? `<div class="neu-inset col-span-2 inline-flex items-center justify-between gap-1.5 rounded-2xl px-2.5 py-1 sm:col-span-1">
                  <input id="bp-exam-input" type="date" class="min-w-0 flex-1 bg-transparent font-mono text-xs text-[var(--bp-ink-primary)] focus:outline-none" value="${esc(exam.saved)}">
                  <button type="button" id="bp-exam-save" class="neu-raised-sm shrink-0 rounded-xl px-2 py-1 text-[11px] font-bold text-[var(--bp-lime-start)] cursor-pointer">Save</button>
                </div>`
              : `<button type="button" id="bp-exam-btn" class="neu-raised-sm inline-flex min-h-[42px] items-center justify-center gap-1.5 rounded-2xl px-2.5 py-2 text-[11px] font-semibold text-[var(--bp-ink-primary)] transition-transform duration-150 active:scale-[0.98] sm:px-3.5 sm:text-xs cursor-pointer" title="Set your IELTS exam date">
                  ${icon('planner', 'h-3.5 w-3.5 shrink-0 text-[var(--bp-ink-secondary)] sm:h-4 sm:w-4')}
                  <span class="truncate font-mono font-bold">${exam.days != null ? `${exam.days}d` : 'Exam Date'}</span>
                </button>`
            }

            <div class="neu-raised-sm inline-flex min-h-[42px] items-center justify-center gap-1.5 rounded-2xl px-2.5 py-2 text-[11px] font-semibold text-[var(--bp-ink-primary)] sm:px-3.5 sm:text-xs">
              ${icon('flame', 'h-3.5 w-3.5 shrink-0 text-[var(--bp-amber)] sm:h-4 sm:w-4')}
              <span class="truncate font-mono font-bold">${streak}d<span class="hidden sm:inline"> Streak</span></span>
            </div>
          </div>
        </section>

        <!-- Tier 2: Primary Action Hero ("Daily To-Do") -->
        <section class="bp-enter bp-delay-1 neu-raised rounded-[24px] p-5 sm:rounded-[28px] sm:p-8">
          <div class="flex flex-col gap-5 sm:flex-row sm:items-center sm:justify-between sm:gap-6">
            <div class="min-w-0 flex-1 space-y-3">
              <div class="flex flex-wrap items-center gap-2.5">
                <span class="font-mono text-xs font-bold uppercase tracking-widest text-[var(--bp-lime-start)]">Daily To-Do</span>
                <span class="chip neu-inset-sm font-mono text-xs">${doneTasks} / 5 completed</span>
              </div>
              <div class="max-w-xl">${neuProgressHtml(pct, 100)}</div>
              <p class="text-sm text-[var(--bp-ink-secondary)]">
                <span class="font-semibold text-[var(--bp-ink-primary)]">${nextTask ? 'Next up:' : 'Status:'}</span>
                ${esc(nextLabel)}
              </p>
            </div>

            <div class="flex w-full shrink-0 flex-col gap-2.5 sm:w-auto sm:items-end">
              <a href="#/student/daily-todo" class="btn btn-primary min-h-[44px] w-full px-6 py-3 text-sm sm:w-auto">
                <span>Open Daily To-Do</span>${icon('arrowRight', 'h-4 w-4')}
              </a>
              <a href="#/student/practice-sets" class="btn btn-secondary min-h-[42px] w-full px-4 py-2 text-xs sm:w-auto">
                ${icon('drills', 'h-3.5 w-3.5 text-[var(--bp-lime-start)]')}<span>Open Practice Sets</span>
              </a>
            </div>
          </div>
        </section>

        <!-- Tier 3: IELTS Skills Quick Access Row -->
        <section class="bp-enter bp-delay-2 space-y-3">
          <div class="flex items-center justify-between">
            <h2 class="font-display text-lg font-bold uppercase tracking-wider text-[var(--bp-ink-secondary)]">IELTS Skills</h2>
            <a href="#/student/skills" class="text-xs font-semibold text-[var(--bp-ink-secondary)] hover:text-[var(--bp-ink-primary)]">Unified Skills Hub →</a>
          </div>
          <div class="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4 lg:gap-6">
            ${skillCards.map(([key, lbl, ic]) => {
              const latest = bySkill[key].length ? bySkill[key][bySkill[key].length - 1] : null;
              return `
                <a href="#/student/skills?skill=${key}" class="neu-raised group flex flex-col justify-between gap-3 rounded-[22px] p-4 transition-transform duration-150 hover:-translate-y-0.5 active:scale-[0.98] sm:gap-4 sm:rounded-[24px] sm:p-5">
                  <div class="flex items-center justify-between">
                    <span class="neu-raised-sm grid h-9 w-9 place-items-center rounded-full text-[var(--bp-lime-start)] sm:h-10 sm:w-10">${icon(ic, 'h-4 w-4 sm:h-5 sm:w-5')}</span>
                    <span class="font-display text-2xl font-bold leading-none text-[var(--bp-ink-primary)] sm:text-3xl">${fmtBand(latest)}</span>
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

    qs('#bp-banner-install', root)?.addEventListener('click', () => triggerAppInstall());
    qs('#bp-banner-close', root)?.addEventListener('click', () => {
      localStorage.setItem('bp-app-notice-dismissed', '1');
      qs('#bp-app-banner', root)?.remove();
    });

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

/* ---------- IELTS Skills Unified Practice Hub (/student/skills) ---------- */
export async function skillsHubView(root, { profile, query }) {
  loading(root);
  const initialSkill = query?.get('skill') || 'all';
  let skill = ['all', ...SKILLS].includes(initialSkill) ? initialSkill : 'all';

  const [tRes, aRes, attRes, matRes] = await Promise.all([
    supabase.from('tests').select('id,title,skill,duration_minutes,exam_type').order('created_at', { ascending: false }),
    supabase.from('assignments').select('id,title,due_date,status,test_id,tests(skill,duration_minutes)')
      .eq('student_id', profile.id).in('status', ['pending', 'in_progress']).order('due_date', { ascending: true, nullsFirst: false }),
    supabase.from('attempts').select('id,test_id,status,band_score,completed_at')
      .eq('user_id', profile.id).order('completed_at', { ascending: false }),
    fetchSectionMaterials('skills', profile),
  ]);
  if (tRes.error) { root.innerHTML = errorCard(tRes.error); return; }

  const tests = tRes.data || [];
  const assignments = aRes.data || [];
  let sectionMaterials = matRes.materials;
  let sectionSubmissions = matRes.submissions;
  const latestByTest = new Map();
  (attRes.data || []).forEach((x) => {
    if (x.test_id && !latestByTest.has(x.test_id)) latestByTest.set(x.test_id, x);
  });

  async function refreshMaterials() {
    const next = await fetchSectionMaterials('skills', profile);
    sectionMaterials = next.materials;
    sectionSubmissions = next.submissions;
    draw();
  }

  function draw() {
    const filtered = skill === 'all' ? tests : tests.filter((t) => t.skill === skill);
    const filteredAssign = skill === 'all' ? assignments : assignments.filter((a) => a.tests?.skill === skill);

    root.innerHTML = `
      <div class="mx-auto max-w-5xl space-y-6">
        ${pageHeader('IELTS Skills', 'Unified CDI practice hub across Listening, Reading, Writing, Speaking, and interactive Practice Sets.')}

        <!-- Teacher Drag-and-Drop Publisher (Visible to Teachers/Admins only) -->
        <div id="bp-dropzone-skills"></div>

        <!-- Unified 4-Skill Filter Bar + Practice Sets Shortcut -->
        <div class="bp-enter flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div class="no-scrollbar flex flex-nowrap gap-2 overflow-x-auto pb-1 sm:flex-wrap sm:pb-0" role="tablist" aria-label="Filter by IELTS skill">
            ${['all', ...SKILLS].map((s) => `
              <button type="button" data-exam-skill="${s}" class="btn shrink-0 ${s === skill ? 'neu-lime-pill' : 'neu-raised-sm text-[var(--bp-ink-secondary)]'} px-3.5 py-2 text-xs sm:px-4">
                ${s === 'all' ? 'All Skills' : SKILL_LABEL[s]}
              </button>`).join('')}
          </div>
          <a href="#/student/practice-sets" class="btn btn-secondary w-full shrink-0 px-4 py-2.5 text-xs sm:w-auto sm:py-2">
            ${icon('drills', 'h-3.5 w-3.5 text-[var(--bp-lime-start)]')}<span>Open Practice Sets</span>
          </a>
        </div>

        <!-- Published Course Materials (.zip audio tests, .html, .pdf, etc.) -->
        <div id="bp-materials-skills"></div>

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
          <h2 class="font-display text-lg font-bold uppercase tracking-wider text-[var(--bp-ink-secondary)]">CDI Mock Tests (${filtered.length})</h2>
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

        <!-- Interactive Practice Sets -->
        <section class="bp-enter bp-delay-3 space-y-3">
          <h2 class="font-display text-lg font-bold uppercase tracking-wider text-[var(--bp-ink-secondary)]">Interactive Practice Sets (${DRILL_MODULES.length})</h2>
          <div class="grid grid-cols-1 gap-4 md:grid-cols-2">
            ${DRILL_MODULES.map((m, idx) => `
              <article class="neu-raised flex flex-col justify-between gap-4 rounded-[24px] p-5">
                <div class="space-y-1.5">
                  <div class="flex items-center justify-between gap-2">
                    <span class="chip neu-inset-sm font-mono text-[10px] uppercase text-[var(--bp-lime-start)]">Practice Set ${idx + 1}</span>
                    <span class="font-mono text-[11px] text-[var(--bp-ink-muted)]">${esc(m.statsLabel)}</span>
                  </div>
                  <h3 class="font-semibold text-[var(--bp-ink-primary)]">${esc(m.title)}</h3>
                  <p class="text-xs text-[var(--bp-ink-secondary)]">${esc(m.source)}</p>
                </div>
                <div class="flex items-center justify-end border-t border-[var(--bp-border)] pt-3">
                  <a href="#/student/practice-sets/${esc(m.id)}" class="btn btn-secondary px-4 py-1.5 text-xs">
                    <span>Open Practice Set</span>${icon('arrowRight', 'h-3.5 w-3.5')}
                  </a>
                </div>
              </article>`).join('')}
          </div>
        </section>
      </div>`;

    mountTeacherDropzone(qs('#bp-dropzone-skills', root), { section: 'skills', profile, onPublished: refreshMaterials });
    renderMaterialsSection(qs('#bp-materials-skills', root), {
      section: 'skills',
      moduleFilter: skill,
      profile,
      materials: sectionMaterials,
      submissions: sectionSubmissions,
      onRefresh: refreshMaterials,
    });

    qsa('[data-exam-skill]', root).forEach((b) => {
      b.onclick = () => { skill = b.dataset.examSkill; draw(); };
    });
  }

  draw();
}

/* ---------- IELTS Analytics (Band Progress + Feedback + Mistake Review) ---------- */
export async function analyticsView(root, { profile, query }) {
  loading(root);
  let activeTab = query?.get('tab') === 'mistakes' ? 'mistakes' : 'progress';
  let mistakeModule = 'all';
  let mistakeStatus = 'review'; // 'review' | 'mastered'

  const [attRes, misRes, matRes] = await Promise.all([
    supabase.from('attempts')
      .select('id,status,band_score,raw_score,criteria_scores,teacher_feedback,teacher_audio_path,answers_json,completed_at,tests(title,skill)')
      .eq('user_id', profile.id).order('completed_at', { ascending: false }),
    supabase.from('mistake_logs')
      .select('id,attempt_id,skill,question_type,error_category,created_at,attempts(completed_at,answers_json,tests(title))')
      .eq('user_id', profile.id).order('created_at', { ascending: false }),
    fetchSectionMaterials('analytics', profile),
  ]);
  if (attRes.error || misRes.error) { root.innerHTML = errorCard(attRes.error || misRes.error); return; }

  const attempts = attRes.data || [];
  const mistakes = misRes.data || [];
  let analyticsMaterials = matRes.materials;
  let analyticsSubmissions = matRes.submissions;

  async function refreshAnalyticsMaterials() {
    const next = await fetchSectionMaterials('analytics', profile);
    analyticsMaterials = next.materials;
    analyticsSubmissions = next.submissions;
    draw();
  }

  const storageKey = `bp-mastered-mistakes-${profile.id}`;
  let masteredIds = new Set();
  try { masteredIds = new Set(JSON.parse(localStorage.getItem(storageKey) || '[]')); } catch { masteredIds = new Set(); }
  const saveMastered = () => localStorage.setItem(storageKey, JSON.stringify([...masteredIds]));

  // Helper to extract student answer / correct answer / prompt if logged inside attempts.answers_json.results
  function extractMistakeDetail(m) {
    const results = m.attempts?.answers_json?.results;
    if (Array.isArray(results)) {
      const hit = results.find((r) => !r.correct && (!r.type || r.type === m.question_type));
      if (hit) {
        return {
          prompt: hit.prompt || hit.question || `${m.question_type} item`,
          yours: hit.given ?? hit.user_answer ?? '—',
          correct: hit.expected ?? hit.correct_answer ?? '—',
          explanation: hit.explanation || `Root cause: ${(m.error_category || 'review needed').replace(/_/g, ' ')}`,
        };
      }
    }
    return {
      prompt: `${m.question_type || 'Question'} · ${m.attempts?.tests?.title || 'CDI Practice'}`,
      yours: 'Logged from attempt',
      correct: 'See attempt review',
      explanation: `Root cause: ${(m.error_category || 'review needed').replace(/_/g, ' ')}`,
    };
  }

  function draw() {
    const graded = attempts.filter((x) => x.band_score != null).slice().reverse();
    const bySkill = Object.fromEntries(SKILLS.map((s) => [s, graded.filter((x) => x.tests?.skill === s).map((x) => Number(x.band_score))]));
    const avgs = Object.fromEntries(SKILLS.map((s) => [s, average(bySkill[s])]));
    const overall = overallBand(avgs);
    const crit = (x) => (x.tests?.skill === 'speaking' ? SPEAKING_CRITERIA : WRITING_CRITERIA);

    const reviewMistakes = mistakes.filter((m) => !masteredIds.has(m.id));
    const masteredMistakes = mistakes.filter((m) => masteredIds.has(m.id));
    const baseMistakes = mistakeStatus === 'review' ? reviewMistakes : masteredMistakes;
    const filteredMistakes = mistakeModule === 'all' ? baseMistakes : baseMistakes.filter((m) => m.skill === mistakeModule);

    // Group mistakes by skill + question_type so each group has a direct "Retry Practice Set" button
    const grouped = {};
    filteredMistakes.forEach((m) => {
      const key = `${m.skill || 'general'}::${m.question_type || 'General'}`;
      (grouped[key] ||= { skill: m.skill || 'reading', questionType: m.question_type || 'General', items: [] }).items.push(m);
    });

    root.innerHTML = `
      <div class="mx-auto max-w-5xl space-y-6">
        ${pageHeader('IELTS Analytics', 'Centralized band score progression, skill breakdowns, tutor feedback, and Mistake Review.')}

        <!-- Teacher Drag-and-Drop Publisher (Visible to Teachers/Admins only) -->
        <div id="bp-dropzone-analytics"></div>
        <div id="bp-materials-analytics"></div>

        <!-- Primary Analytics Tabs: Band Progress | Mistake Review -->
        <div class="bp-enter flex flex-wrap items-center justify-between gap-3">
          <div class="neu-inset grid w-full grid-cols-2 gap-1 rounded-2xl p-1 sm:inline-flex sm:w-auto" role="tablist" aria-label="Analytics sections">
            <button type="button" data-an-tab="progress" class="rounded-xl px-4 py-2.5 text-xs font-semibold transition-all sm:py-2 cursor-pointer ${activeTab === 'progress' ? 'neu-lime-pill' : 'text-[var(--bp-ink-secondary)]'}">
              Band Progress
            </button>
            <button type="button" data-an-tab="mistakes" class="rounded-xl px-4 py-2.5 text-xs font-semibold transition-all sm:py-2 cursor-pointer ${activeTab === 'mistakes' ? 'neu-lime-pill' : 'text-[var(--bp-ink-secondary)]'}">
              Mistake Review (${reviewMistakes.length})
            </button>
          </div>
        </div>

        ${activeTab === 'progress' ? `
          <!-- Band Overview & 4-Skill Breakdown -->
          <section class="bp-enter bp-delay-1 grid grid-cols-3 gap-2.5 sm:gap-4">
            <div class="stat p-3.5 sm:p-5"><p class="text-[10px] font-bold uppercase tracking-wider text-[var(--bp-ink-muted)] sm:text-xs">Overall</p><p class="mt-1.5 font-display text-3xl font-bold sm:mt-2 sm:text-5xl">${fmtBand(overall)}</p></div>
            <div class="stat p-3.5 sm:p-5"><p class="text-[10px] font-bold uppercase tracking-wider text-[var(--bp-ink-muted)] sm:text-xs">Target</p><p class="mt-1.5 font-display text-3xl font-bold bp-lime-text sm:mt-2 sm:text-5xl">${fmtBand(profile.target_band)}</p></div>
            <div class="stat p-3.5 sm:p-5"><p class="text-[10px] font-bold uppercase tracking-wider text-[var(--bp-ink-muted)] sm:text-xs">Gap</p><p class="mt-1.5 font-display text-3xl font-bold sm:mt-2 sm:text-5xl">${overall != null && profile.target_band != null ? Math.max(0, profile.target_band - overall).toFixed(1) : '–'}</p></div>
          </section>

          <section class="bp-enter bp-delay-2 grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
            ${SKILLS.map((s) => `
              <div class="stat p-4 sm:p-5">
                <p class="text-[11px] font-bold uppercase tracking-wider text-[var(--bp-ink-muted)] sm:text-xs">${SKILL_LABEL[s]}</p>
                <p class="mt-1.5 font-display text-3xl font-bold sm:mt-2 sm:text-4xl">${fmtBand(bySkill[s].length ? bySkill[s][bySkill[s].length - 1] : null)}</p>
                <p class="mt-1 text-[11px] text-[var(--bp-ink-secondary)] sm:text-xs">${bySkill[s].length ? `Avg ${fmtBand(avgs[s])} · ${bySkill[s].length}` : 'No graded work'}</p>
              </div>`).join('')}
          </section>

          <section class="bp-enter bp-delay-3 card p-6">
            <h2 class="mb-3 font-display text-xl font-bold uppercase">Band Score Trajectory</h2>
            ${lineChart(graded.map((x) => ({ skill: x.tests?.skill, band: x.band_score, at: x.completed_at })))}
          </section>

          <!-- Graded Attempts & Tutor Feedback -->
          <section class="bp-enter bp-delay-4 space-y-3">
            <h2 class="font-display text-lg font-bold uppercase tracking-wider text-[var(--bp-ink-secondary)]">Recent Attempts &amp; Feedback (${attempts.length})</h2>
            ${attempts.length ? `<ul class="space-y-3">${attempts.map((x) => {
              const sk = x.tests?.skill;
              if (x.status === 'pending_review') {
                return `<li class="card flex items-center justify-between gap-3 p-4"><span class="min-w-0 flex-1 font-medium">${esc(x.tests?.title)} · ${fmtDate(x.completed_at)}</span>${statusChip('pending_review')}</li>`;
              }
              const scores = x.criteria_scores || {};
              return `<li class="card space-y-3 p-5">
                <div class="flex flex-wrap items-center justify-between gap-3">
                  <div class="min-w-0 flex-1">
                    <p class="font-semibold text-[var(--bp-ink-primary)]">${esc(x.tests?.title)}</p>
                    <p class="mt-1 flex items-center gap-2 text-xs text-[var(--bp-ink-secondary)]">${skillChip(sk)} ${fmtDate(x.completed_at)}</p>
                  </div>
                  <p class="font-display text-3xl font-bold bp-lime-text">${fmtBand(x.band_score)}</p>
                </div>
                ${['reading', 'listening'].includes(sk)
                  ? `<div class="flex items-center justify-between gap-2 text-xs text-[var(--bp-ink-secondary)]">
                      <span class="font-mono">${x.answers_json?.correct ?? '–'} / ${x.answers_json?.total ?? '–'} correct</span>
                      ${x.answers_json?.results ? `<a class="btn btn-secondary px-3 py-1 text-xs" href="#/student/review/${x.id}">Review Answers</a>` : ''}
                    </div>`
                  : `<dl class="grid grid-cols-2 gap-2.5 sm:grid-cols-4">${crit(x).map((c) => `<div class="neu-inset rounded-xl p-2.5"><dt class="text-[10px] font-bold uppercase text-[var(--bp-ink-muted)]">${c.label}</dt><dd class="font-display text-xl font-bold">${fmtBand(scores[c.key])}</dd></div>`).join('')}</dl>
                     ${x.teacher_feedback ? `<div class="neu-inset rounded-2xl p-3.5 text-sm"><p class="text-[10px] font-bold uppercase text-[var(--bp-ink-muted)]">Tutor Feedback</p><p class="mt-1 whitespace-pre-line">${esc(x.teacher_feedback)}</p></div>` : ''}
                     ${sk === 'speaking' ? `<div data-audio><button type="button" class="btn btn-secondary px-3 py-1 text-xs" data-load="${x.id}">Load Recordings</button></div>` : ''}`}
              </li>`;
            }).join('')}</ul>` : emptyCard('No completed attempts yet. Start a CDI test under IELTS Skills.')}
          </section>
        ` : `
          <!-- Mistake Review View -->
          <section class="bp-enter bp-delay-1 space-y-4">
            <div class="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <!-- Module Filter: All, Listening, Reading, Writing, Speaking -->
              <div class="no-scrollbar flex flex-nowrap gap-2 overflow-x-auto pb-1 sm:flex-wrap sm:pb-0" role="group" aria-label="Filter mistakes by module">
                ${['all', ...SKILLS].map((m) => `
                  <button type="button" data-mis-mod="${m}" class="btn shrink-0 ${m === mistakeModule ? 'neu-lime-pill' : 'neu-raised-sm text-[var(--bp-ink-secondary)]'} px-3.5 py-1.5 text-xs">
                    ${m === 'all' ? 'All Modules' : SKILL_LABEL[m]}
                  </button>`).join('')}
              </div>

              <!-- Needs Review / Mastered Toggle -->
              <div class="neu-inset grid w-full grid-cols-2 gap-1 rounded-2xl p-1 sm:inline-flex sm:w-auto">
                <button type="button" data-mis-st="review" class="rounded-xl px-3 py-1.5 text-xs font-semibold cursor-pointer ${mistakeStatus === 'review' ? 'neu-pressed text-[var(--bp-ink-primary)]' : 'text-[var(--bp-ink-secondary)]'}">Needs Review (${reviewMistakes.length})</button>
                <button type="button" data-mis-st="mastered" class="rounded-xl px-3 py-1.5 text-xs font-semibold cursor-pointer ${mistakeStatus === 'mastered' ? 'neu-pressed text-[var(--bp-ink-primary)]' : 'text-[var(--bp-ink-secondary)]'}">Mastered (${masteredMistakes.length})</button>
              </div>
            </div>

            ${Object.keys(grouped).length ? Object.values(grouped).map((grp) => `
              <div class="neu-raised space-y-4 rounded-[24px] p-5 sm:p-6">
                <div class="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--bp-border)] pb-3.5">
                  <div class="flex flex-wrap items-center gap-2.5">
                    ${skillChip(grp.skill)}
                    <h3 class="font-display text-lg font-bold uppercase text-[var(--bp-ink-primary)]">${esc(grp.questionType)}</h3>
                    <span class="chip neu-inset-sm font-mono text-[11px] text-[var(--bp-danger)]">${grp.items.length} missed</span>
                  </div>
                  <a href="#/student/practice-sets" class="btn btn-primary px-4 py-1.5 text-xs">
                    <span>Retry Practice Set</span>${icon('arrowRight', 'h-3.5 w-3.5')}
                  </a>
                </div>

                <ul class="space-y-3">
                  ${grp.items.map((m) => {
                    const d = extractMistakeDetail(m);
                    const isMastered = masteredIds.has(m.id);
                    return `
                      <li class="neu-inset-sm space-y-2.5 rounded-2xl p-4">
                        <div class="flex flex-wrap items-start justify-between gap-3">
                          <div class="min-w-0 flex-1 space-y-1">
                            <p class="text-sm font-semibold text-[var(--bp-ink-primary)]">${esc(d.prompt)}</p>
                            <p class="font-mono text-[11px] text-[var(--bp-ink-muted)]">${esc(m.attempts?.tests?.title || 'CDI Practice')} · ${fmtDate(m.attempts?.completed_at || m.created_at)}</p>
                          </div>
                          <div class="flex shrink-0 items-center gap-2">
                            <button type="button" data-toggle-master="${m.id}" class="btn btn-secondary px-2.5 py-1 text-xs">
                              ${icon('check', 'h-3.5 w-3.5')}<span>${isMastered ? 'Unmark' : 'Mastered'}</span>
                            </button>
                            <a href="#/student/review/${m.attempt_id}" class="btn btn-quiet px-2 py-1 text-xs">Review</a>
                          </div>
                        </div>
                        <div class="grid grid-cols-1 gap-2 text-xs sm:grid-cols-3">
                          <div class="rounded-xl bg-[var(--bp-surface)] px-3 py-2">
                            <span class="block font-mono text-[10px] uppercase text-[var(--bp-ink-muted)]">Your Answer</span>
                            <span class="font-semibold text-[var(--bp-danger)]">${esc(String(d.yours))}</span>
                          </div>
                          <div class="rounded-xl bg-[var(--bp-surface)] px-3 py-2">
                            <span class="block font-mono text-[10px] uppercase text-[var(--bp-ink-muted)]">Correct Answer</span>
                            <span class="font-semibold text-[var(--bp-lime-start)]">${esc(String(d.correct))}</span>
                          </div>
                          <div class="rounded-xl bg-[var(--bp-surface)] px-3 py-2">
                            <span class="block font-mono text-[10px] uppercase text-[var(--bp-ink-muted)]">Explanation</span>
                            <span class="text-[var(--bp-ink-secondary)]">${esc(d.explanation)}</span>
                          </div>
                        </div>
                      </li>`;
                  }).join('')}
                </ul>
              </div>`).join('')
              : emptyCard(mistakeStatus === 'review' ? 'No mistakes logged for this filter yet. Complete a Reading or Listening test under IELTS Skills to populate Mistake Review.' : 'No mastered mistakes yet.')}
          </section>
        `}
      </div>`;

    mountTeacherDropzone(qs('#bp-dropzone-analytics', root), { section: 'analytics', profile, onPublished: refreshAnalyticsMaterials });
    renderMaterialsSection(qs('#bp-materials-analytics', root), {
      section: 'analytics',
      moduleFilter: 'all',
      profile,
      materials: analyticsMaterials,
      submissions: analyticsSubmissions,
      onRefresh: refreshAnalyticsMaterials,
    });

    qsa('[data-an-tab]', root).forEach((b) => { b.onclick = () => { activeTab = b.dataset.anTab; draw(); }; });
    qsa('[data-mis-mod]', root).forEach((b) => { b.onclick = () => { mistakeModule = b.dataset.misMod; draw(); }; });
    qsa('[data-mis-st]', root).forEach((b) => { b.onclick = () => { mistakeStatus = b.dataset.misSt; draw(); }; });
    qsa('[data-toggle-master]', root).forEach((b) => {
      b.onclick = () => {
        const id = b.dataset.toggleMaster;
        if (masteredIds.has(id)) masteredIds.delete(id);
        else masteredIds.add(id);
        saveMastered();
        draw();
      };
    });
    qsa('[data-load]', root).forEach((b) => {
      b.onclick = async () => {
        const x = attempts.find((d) => d.id === b.dataset.load);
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

  draw();
}
