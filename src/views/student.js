import { supabase, getSignedUrl } from '../lib/supabaseClient.js';
import { esc, qs, qsa, loading, pageHeader, errorCard, emptyCard, fmtDate, statusChip, skillChip, toast } from '../lib/ui.js';
import { icon } from '../lib/icons.js';
import { neuProgressHtml } from '../lib/neu.js';
import { SKILLS, SKILL_LABEL, average, overallBand, fmtBand, WRITING_CRITERIA, SPEAKING_CRITERIA } from '../lib/bands.js';
import { lineChart } from '../lib/chart.js';
import { isAppInstalled, triggerAppInstall } from '../lib/pwa.js';
import { fetchSectionMaterials, renderMaterialsSection } from '../lib/course-materials.js';
import { loadAndAutoVerifyTodo, formatDueLabel } from '../lib/todo-engine.js';
import { fetchLeaderboardAndMyRank, avatarHtml } from '../lib/profile-utils.js';
import { formatPracticeHours, startPracticeSession } from '../lib/practice-tracker.js';
import { dailyDrillsView } from './daily-drills.js';
import { DRILL_MODULES } from '../lib/drillModules.js';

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

function formatLiveClock() {
  const now = new Date();
  const datePart = now.toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' }).toUpperCase();
  const timePart = now.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
  return `${datePart} • ${timePart}`;
}

function formatCutoffCountdown() {
  const now = new Date();
  const end = new Date(now);
  end.setHours(23, 59, 0, 0);
  const diffMin = Math.max(0, Math.floor((end - now) / 60000));
  const h = Math.floor(diffMin / 60);
  const m = diffMin % 60;
  return h > 0 ? `${h}h ${m}m left` : `${m}m left`;
}

function taskHref(t) {
  if (t?.linked_skill && SKILLS.includes(t.linked_skill)) return `#/student/${t.linked_skill}`;
  return '#/student/daily-todo';
}

function shortStopLabel(t, idx) {
  if (t?.linked_skill && SKILL_LABEL[t.linked_skill]) return SKILL_LABEL[t.linked_skill];
  const raw = String(t?.title || `Task ${idx + 1}`).trim();
  const word = raw.split(/\s+/)[0] || `Task ${idx + 1}`;
  return word.length > 10 ? `${word.slice(0, 9)}…` : word;
}

function orderRouteTasks(tasks, comp) {
  const completed = [];
  const incomplete = [];
  tasks.forEach((t, idx) => {
    const rec = comp.get(t.id);
    if (rec?.completed) {
      const ts = rec.completed_at ? new Date(rec.completed_at).getTime() : Number.MAX_SAFE_INTEGER;
      completed.push({ task: t, ts: Number.isNaN(ts) ? Number.MAX_SAFE_INTEGER : ts, idx });
    } else {
      incomplete.push(t);
    }
  });
  completed.sort((a, b) => (a.ts !== b.ts ? a.ts - b.ts : a.idx - b.idx));
  const completedTasks = completed.map((x) => x.task);
  return {
    orderedTasks: [...completedTasks, ...incomplete],
    completedTasks,
    incompleteTasks: incomplete,
  };
}

function calcRouteFillPct(doneCount, totalCount) {
  if (totalCount <= 0 || doneCount <= 0) return 0;
  if (doneCount >= totalCount) return 100;
  if (totalCount === 1) return 100;
  return Math.min(100, Math.max(0, ((doneCount - 0.5) / (totalCount - 1)) * 100));
}

function renderFlightTrack(orderedTasks, comp, profile) {
  if (!orderedTasks.length) return '';
  const shown = orderedTasks.slice(0, 6);
  const total = shown.length;
  const doneCount = shown.filter((t) => comp.get(t.id)?.completed).length;
  const next = shown.find((t) => !comp.get(t.id)?.completed);
  const fillPct = calcRouteFillPct(doneCount, total);
  const edgePct = total > 1 ? 100 / (2 * total) : 0;

  return `
    <div class="route" role="progressbar" aria-label="Daily tasks completed" aria-valuenow="${doneCount}" aria-valuemin="0" aria-valuemax="${total}">
      ${total > 1 ? `
        <div class="route-track" style="left:${edgePct}%;right:${edgePct}%;">
          <div class="route-fill" style="width:${fillPct}%"></div>
        </div>` : ''}
      ${shown.map((t, i) => {
        const isDone = Boolean(comp.get(t.id)?.completed);
        const isActive = Boolean(next && next.id === t.id);
        return `
          <a href="${taskHref(t)}" class="stop${isDone ? ' done' : isActive ? ' active' : ''}" title="${esc(t.title)}">
            <span class="stop-dot${isActive ? ' stop-dot-avatar' : ''} tnum">${isDone ? icon('check', 'h-3.5 w-3.5') : isActive ? avatarHtml(profile, 'h-full w-full', 'text-[11px]') : i + 1}</span>
            <span class="stop-lbl">${esc(shortStopLabel(t, i))}</span>
          </a>`;
      }).join('')}
    </div>`;
}

function renderSkillTiles(tasks, comp) {
  return `
    <div class="skills-row">
      ${SKILLS.map((s) => {
        const t = tasks.find((x) => x.linked_skill === s);
        const isDone = Boolean(t && comp.get(t.id)?.completed);
        const due = t ? formatDueLabel(t.due_at, t.task_category === 'daily_skill_reminder') : null;
        const cls = isDone ? 'ok' : due?.overdue ? 'late' : '';
        const txt = isDone ? 'Done today' : due?.overdue ? due.text : 'Task due 11:59 PM';
        return `
          <a href="#/student/${s}" class="neu-card click skill-card">
            <span class="skill-icon-well">${icon(s, 'h-5 w-5')}</span>
            <span class="min-w-0">
              <h3>${SKILL_LABEL[s]}</h3>
              <span class="skill-state ${cls}">${esc(txt)}</span>
            </span>
          </a>`;
      }).join('')}
    </div>`;
}

/* ---------- Student Home (/student/dashboard) — Distraction-Free, Live Clock, Fair 100% Gate Ranking ---------- */
export async function planView(root, { profile }) {
  loading(root, 'dashboard');
  let targetBand = Number(profile.target_band || 7.5);
  let editingDate = false;
  let clockTimer = null;

  async function draw() {
    const [todoRes, rankData, att] = await Promise.all([
      loadAndAutoVerifyTodo(profile),
      fetchLeaderboardAndMyRank(profile),
      supabase.from('attempts')
        .select('band_score,tests(skill)').eq('user_id', profile.id)
        .not('band_score', 'is', null).order('completed_at'),
    ]);
    if (att.error) { root.innerHTML = errorCard(att.error); return; }

    const bySkill = Object.fromEntries(SKILLS.map((s) => [s, (att.data || []).filter((x) => x.tests?.skill === s).map((x) => Number(x.band_score))]));
    const avgs = Object.fromEntries(SKILLS.map((s) => [s, average(bySkill[s])]));
    const estOverall = overallBand(avgs);
    const myRank = rankData.me;
    const exam = getExamDaysLeft(profile.id);
    const firstName = (profile.full_name || 'Candidate').split(' ')[0];

    const tasks = todoRes.tasks || [];
    const comp = todoRes.completions || new Map();
    const { orderedTasks, completedTasks, incompleteTasks } = orderRouteTasks(tasks, comp);
    const totalTasks = orderedTasks.length;
    const doneTasks = completedTasks.length;
    const autoCount = completedTasks.filter((t) => comp.get(t.id)?.verified_by === 'auto').length;
    const pendingTasks = incompleteTasks;
    const nextTask = incompleteTasks[0] || null;
    const nextDue = nextTask ? formatDueLabel(nextTask.due_at, nextTask.task_category === 'daily_skill_reminder') : null;

    // Show inline Download App banner ONLY on Mobile (<1024px) where header omits the install pill (zero duplication!)
    const showAppNotice = window.innerWidth < 1024 && !isAppInstalled() && localStorage.getItem('bp-app-notice-dismissed') !== '1';
    const nextSkillIcon = nextTask?.linked_skill && SKILLS.includes(nextTask.linked_skill) ? nextTask.linked_skill : 'tracker';

    root.innerHTML = `
      <div class="bp-home-wrap mx-auto max-w-5xl space-y-4 sm:space-y-6">
        ${showAppNotice ? `
          <section id="bp-app-banner" class="bp-enter neu-card flex flex-col gap-2.5 p-3.5 sm:flex-row sm:items-center sm:justify-between sm:p-4 sm:px-5">
            <div class="flex items-center gap-3">
              <span class="skill-icon-well">${icon('smartphone', 'h-5 w-5')}</span>
              <div class="min-w-0">
                <p class="text-sm font-bold text-[var(--bp-ink-primary)]">BandPilot App is available to download</p>
                <p class="text-xs text-[var(--bp-ink-secondary)]">Install it on your phone or computer for faster full-screen IELTS practice.</p>
              </div>
            </div>
            <div class="flex shrink-0 items-center gap-2">
              <button type="button" id="bp-banner-install" class="btn btn-lime btn-sm">
                ${icon('download', 'h-3.5 w-3.5')}<span>Download App</span>
              </button>
              <button type="button" id="bp-banner-close" class="neu-raised-sm grid h-9 w-9 place-items-center rounded-xl text-[var(--bp-ink-muted)] hover:text-[var(--bp-ink-primary)] cursor-pointer" aria-label="Dismiss notice">
                ${icon('x', 'h-4 w-4')}
              </button>
            </div>
          </section>` : ''}

        <!-- Page Header: Greeting + Scannable Status Bar (Date/Time moved to Top Header) -->
        <section class="page-head">
          <h1>${getGreeting()}, ${esc(firstName)}</h1>
          <div class="bp-status-bar" aria-label="Daily task status">
            <a href="#/student/daily-todo" class="pill pill-well bp-status-chip">
              <span class="${pendingTasks.length ? 'text-[var(--bp-amber)]' : 'text-[var(--bp-lime-start)]'}">${icon(pendingTasks.length ? 'tracker' : 'check', 'h-3.5 w-3.5')}</span>
              <span class="tnum">${pendingTasks.length ? `${pendingTasks.length} of ${totalTasks} left` : `All ${totalTasks} done`}</span>
            </a>
            ${pendingTasks.length ? `
              <div class="pill pill-well bp-status-chip">
                <span class="text-[var(--bp-ink-secondary)]">${icon('clock', 'h-3.5 w-3.5')}</span>
                <span>Closes 11:59 PM</span>
                <span id="bp-cutoff-cd" class="pill pill-lime bp-countdown-pill tnum">${esc(formatCutoffCountdown())}</span>
              </div>` : `
              <span class="pill pill-lime bp-status-chip">All daily tasks complete</span>`}
          </div>
        </section>

        <!-- Primary 2-Column Home Grid: Today's Route (left) + Stats (right on desktop, compact container on mobile) -->
        <div class="home-grid">
          <section class="neu-card today-card">
            <div class="today-head">
              <h2>Today's route</h2>
              <span class="m tnum">${doneTasks} of ${totalTasks} done${autoCount ? ` · ${autoCount} verified` : ''}</span>
            </div>

            ${renderFlightTrack(orderedTasks, comp, profile)}

            ${nextTask ? `
              <div class="next-up${nextDue?.overdue ? ' late' : ''}">
                <span class="skill-icon-well">${icon(nextSkillIcon, 'h-5 w-5')}</span>
                <div class="next-txt">
                  <div class="next-lbl">Up next</div>
                  <div class="next-title">${esc(nextTask.title)}</div>
                  <div class="m">
                    ${nextTask.description ? `${esc(nextTask.description)} · ` : ''}<span class="due${nextDue?.overdue ? ' late' : ''}">${esc(nextDue?.text || 'Due Today · 11:59 PM')}</span>
                  </div>
                </div>
                <a href="${taskHref(nextTask)}" class="btn btn-lime btn-sm shrink-0 next-cta">Start practice</a>
              </div>` : `
              <div class="next-up won">
                <span class="skill-icon-well">${icon('check', 'h-5 w-5')}</span>
                <div class="next-txt">
                  <div class="next-title">All tasks completed for today</div>
                  <div class="m">${myRank.points > 0 ? `${myRank.points} verified pts · Rank #${myRank.rank}` : 'Daily completion 100% — great work today!'}</div>
                </div>
                <a href="#/student/profile?tab=overview&section=leaderboard" class="btn btn-neu btn-sm shrink-0 next-cta">View rank</a>
              </div>`}
          </section>

          <section class="neu-card stats" aria-label="Your stats">
            <div class="stats-subgrid">
              ${editingDate
                ? `<div class="stat stat-sub stat-sub-edit">
                    ${icon('planner', 'h-5 w-5')}
                    <div class="stat-b">
                      <div class="stat-k">IELTS exam</div>
                      <div class="mt-1 flex items-center gap-2">
                        <input id="bp-exam-input" type="date" class="neu-inset-sm min-w-0 flex-1 rounded-xl px-2.5 py-1.5 font-mono text-xs text-[var(--bp-ink-primary)] focus:outline-none" value="${esc(exam.saved)}">
                        <button type="button" id="bp-exam-save" class="btn btn-lime btn-sm">Save</button>
                      </div>
                    </div>
                  </div>`
                : `<button type="button" id="bp-exam-btn" class="stat stat-sub" title="Set your IELTS exam date">
                    ${icon('planner', 'h-5 w-5')}
                    <div class="stat-b">
                      <div class="stat-k">IELTS exam</div>
                      <div class="stat-v tnum">${exam.days != null ? `${exam.days}d left` : 'Set date'}</div>
                    </div>
                  </button>`
              }

              <div class="stat stat-sub" title="Active Hours Practiced (auto-pauses when idle)">
                ${icon('clock', 'h-5 w-5')}
                <div class="stat-b">
                  <div class="stat-k">Practice time</div>
                  <div class="stat-v tnum" data-practice-hrs>${esc(formatPracticeHours(myRank.practice_seconds || profile.practice_seconds))}</div>
                </div>
              </div>

              <a href="#/student/profile?tab=overview&section=leaderboard" class="stat stat-sub" title="View your CDI test ranking & class leaderboard">
                ${icon('trophy', 'h-5 w-5')}
                <div class="stat-b">
                  <div class="stat-k">Rank</div>
                  <div class="stat-v">
                    <span class="stat-rank-main">${myRank.points > 0 ? `#${myRank.rank}` : esc(myRank.tierInfo.tier)}</span>
                    <small class="tnum stat-rank-sub">
                      ${myRank.points > 0
                        ? `· ${esc(myRank.tierInfo.tier)} (${myRank.points} pts)`
                        : '· CDI tests only'}
                    </small>
                  </div>
                </div>
              </a>
            </div>
          </section>
        </div>

        <!-- 4-Skill Practice Row -->
        <div class="bp-practice-sec">
          <h2 class="sec-h">Practice</h2>
          ${renderSkillTiles(tasks, comp)}
        </div>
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
  clockTimer = window.setInterval(() => {
    const el = qs('#bp-live-clock', root);
    if (el) el.textContent = formatLiveClock();
    const cd = qs('#bp-cutoff-cd', root);
    if (cd) cd.textContent = formatCutoffCountdown();
  }, 30000);
  return () => {
    if (clockTimer) window.clearInterval(clockTimer);
  };
}

/* ---------- Dedicated CDI Skill Section View (/student/listening | /reading | /writing | /speaking) ---------- */
const SKILL_META = {
  listening: {
    title: 'Listening',
    subtitle: 'Computer-Delivered IELTS Listening tests, audio packages, and curated Podcasts.',
    subTabs: [
      { id: 'tests', label: 'Listening Tests', icon: 'listening' },
      { id: 'podcasts', label: 'Podcasts', icon: 'podcast' },
    ],
  },
  reading: {
    title: 'Reading',
    subtitle: 'Computer-Delivered IELTS Reading passages, timed tests, and curated Articles.',
    subTabs: [
      { id: 'tests', label: 'Reading Tests', icon: 'reading' },
      { id: 'articles', label: 'Articles', icon: 'article' },
    ],
  },
  writing: {
    title: 'Writing',
    subtitle: 'Task 1 & Task 2 Computer-Delivered Writing practice tests and tutor handouts.',
    subTabs: null,
  },
  speaking: {
    title: 'Speaking',
    subtitle: 'Parts 1, 2, and 3 Speaking cue cards, mock interviews, and practice materials.',
    subTabs: null,
  },
};

export async function skillSectionView(root, { profile, skill = 'listening', query }) {
  const meta = SKILL_META[skill] || SKILL_META.listening;
  loading(root, 'skill', { hasSubTabs: Boolean(meta.subTabs) });
  const subParam = query?.get('sub') || '';
  let activeSub = 'tests';
  if (skill === 'listening' && subParam === 'podcasts') activeSub = 'podcasts';
  if (skill === 'reading' && subParam === 'articles') activeSub = 'articles';

  const [tRes, aRes, attRes, skillMatRes, todoMatRes] = await Promise.all([
    supabase.from('tests').select('id,title,skill,duration_minutes,exam_type').eq('skill', skill).order('created_at', { ascending: false }),
    supabase.from('assignments').select('id,title,due_date,status,test_id,tests(skill,duration_minutes)')
      .eq('student_id', profile.id).in('status', ['pending', 'in_progress']).order('due_date', { ascending: true, nullsFirst: false }),
    supabase.from('attempts').select('id,test_id,status,band_score,completed_at')
      .eq('user_id', profile.id).order('completed_at', { ascending: false }),
    fetchSectionMaterials('skills', profile),
    // Also fetch legacy youtube podcasts previously uploaded to 'todo' so nothing disappears!
    skill === 'listening' ? fetchSectionMaterials('todo', profile) : Promise.resolve({ materials: [], submissions: new Map() }),
  ]);
  if (tRes.error) { root.innerHTML = errorCard(tRes.error); return; }

  const tests = tRes.data || [];
  const assignments = (aRes.data || []).filter((a) => a.tests?.skill === skill);

  let sectionMaterials = [];
  let sectionSubmissions = new Map();

  function mergeMaterials(skMat, tdMat) {
    const map = new Map();
    (skMat.materials || []).forEach((m) => {
      if (m.module === skill) map.set(m.id, m);
    });
    if (skill === 'listening') {
      (tdMat.materials || []).forEach((m) => {
        if ((m.content_kind === 'podcast' || m.content_type === 'youtube') && !map.has(m.id)) {
          map.set(m.id, { ...m, module: 'listening', content_kind: 'podcast' });
        }
      });
    }
    sectionMaterials = Array.from(map.values()).sort((a, b) => new Date(b.created_at) - new Date(a.created_at));
    sectionSubmissions = new Map([...(tdMat.submissions || []), ...(skMat.submissions || [])]);
  }
  mergeMaterials(skillMatRes, todoMatRes);

  const latestByTest = new Map();
  (attRes.data || []).forEach((x) => {
    if (x.test_id && !latestByTest.has(x.test_id)) latestByTest.set(x.test_id, x);
  });

  async function refreshMaterials() {
    const [nextSk, nextTd] = await Promise.all([
      fetchSectionMaterials('skills', profile),
      skill === 'listening' ? fetchSectionMaterials('todo', profile) : Promise.resolve({ materials: [], submissions: new Map() }),
    ]);
    mergeMaterials(nextSk, nextTd);
    draw();
  }

  let drillsCleanup = null;
  function clearDrills() {
    if (drillsCleanup) {
      try { drillsCleanup(); } catch { /* ignore */ }
      drillsCleanup = null;
    }
  }

  async function draw() {
    clearDrills();
    const isPodcastsTab = skill === 'listening' && activeSub === 'podcasts';
    const isArticlesTab = skill === 'reading' && activeSub === 'articles';
    const isTestsTab = !isPodcastsTab && !isArticlesTab;

    const podcastDrillCount = DRILL_MODULES.filter((m) => (m.skill || 'listening') === 'listening').length;
    const articleDrillCount = DRILL_MODULES.filter((m) => m.skill === 'reading').length;

    const testMaterials = sectionMaterials.filter((m) => {
      const ck = m.content_kind || (m.content_type === 'youtube' ? 'podcast' : 'test');
      return ck === 'test';
    });
    const podcastMaterials = sectionMaterials.filter((m) => {
      const ck = m.content_kind || (m.content_type === 'youtube' ? 'podcast' : 'test');
      return ck === 'podcast';
    });
    const articleMaterials = sectionMaterials.filter((m) => m.content_kind === 'article');

    const activeMaterials = isPodcastsTab ? podcastMaterials : isArticlesTab ? articleMaterials : testMaterials;

    const tabCount = (id) => {
      if (id === 'podcasts') return podcastMaterials.length + podcastDrillCount;
      if (id === 'articles') return articleMaterials.length + articleDrillCount;
      return tests.length + testMaterials.length;
    };

    root.innerHTML = `
      <div class="mx-auto max-w-5xl space-y-6">
        ${pageHeader(meta.title, meta.subtitle)}

        ${meta.subTabs ? `
          <div class="bp-enter flex flex-wrap items-center justify-between gap-3">
            <div class="neu-inset grid w-full grid-cols-2 gap-1 rounded-2xl p-1 sm:inline-flex sm:w-auto" role="tablist" aria-label="${esc(meta.title)} sections">
              ${meta.subTabs.map((t) => `
                <button type="button" data-skill-sub="${t.id}"
                  class="inline-flex items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-xs font-semibold transition-all sm:py-2 cursor-pointer ${activeSub === t.id ? 'neu-lime-pill' : 'text-[var(--bp-ink-secondary)] hover:text-[var(--bp-ink-primary)]'}">
                  ${icon(t.icon, 'h-3.5 w-3.5')}
                  <span>${t.label} (${tabCount(t.id)})</span>
                </button>`).join('')}
            </div>
          </div>` : ''}

        <!-- Interactive Practice Sets Studio (Connected to Listening Podcasts & Reading Articles) -->
        ${(isPodcastsTab || isArticlesTab) ? '<div id="bp-skill-drills"></div>' : ''}

        <!-- Published Materials for Active Sub-Tab -->
        <div id="bp-skill-materials"></div>

        ${isTestsTab ? `
          ${assignments.length ? `
            <section class="bp-enter bp-delay-1 space-y-3">
              <h2 class="font-display text-lg font-bold uppercase tracking-wider text-[var(--bp-ink-secondary)]">Assigned ${esc(meta.title)} Exams (${assignments.length})</h2>
              <div class="grid grid-cols-1 gap-4 md:grid-cols-2">
                ${assignments.map((a) => `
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
            <h2 class="font-display text-lg font-bold uppercase tracking-wider text-[var(--bp-ink-secondary)]">CDI ${esc(meta.title)} Tests (${tests.length})</h2>
            ${tests.length ? `
              <div class="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
                ${tests.map((t) => {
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
              </div>` : (!testMaterials.length ? emptyCard(`No ${meta.title} tests published yet.`) : '')}
          </section>
        ` : ''}

        ${isPodcastsTab && !podcastMaterials.length && !podcastDrillCount ? emptyCard('No Podcasts uploaded yet. When your tutor publishes a Listening Podcast, it will appear right here.') : ''}
        ${isArticlesTab && !articleMaterials.length && !articleDrillCount ? emptyCard('No Articles uploaded yet. When your tutor publishes a Reading Article, it will appear right here.') : ''}
      </div>`;

    if (isPodcastsTab || isArticlesTab) {
      const drillsHost = qs('#bp-skill-drills', root);
      if (drillsHost) {
        drillsCleanup = await dailyDrillsView(drillsHost, {
          profile,
          skillFilter: isPodcastsTab ? 'listening' : 'reading',
        });
      }
    }

    const matHost = qs('#bp-skill-materials', root);
    if (matHost && activeMaterials.length) {
      renderMaterialsSection(matHost, {
        section: 'skills',
        moduleFilter: skill,
        customHeading: isPodcastsTab
          ? `Tutor Uploaded Podcasts (${activeMaterials.length})`
          : isArticlesTab
            ? `Tutor Uploaded Articles (${activeMaterials.length})`
            : `Uploaded ${meta.title} Practice Packages (${activeMaterials.length})`,
        embedYouTubeInline: isPodcastsTab,
        profile,
        materials: activeMaterials,
        submissions: sectionSubmissions,
        onRefresh: refreshMaterials,
      });
    } else if (matHost) {
      matHost.innerHTML = '';
    }

    qsa('[data-skill-sub]', root).forEach((b) => {
      b.onclick = () => { activeSub = b.dataset.skillSub; draw(); };
    });
  }

  await draw();
  const stopPractice = startPracticeSession(profile);
  return () => {
    clearDrills();
    stopPractice();
  };
}

/* ---------- Practice Hub (/student/skills — 4-Skill Picker for Mobile 5-Tab Bar) ---------- */
export async function skillsHubView(root, { profile, query }) {
  const s = query?.get('skill');
  if (s && SKILLS.includes(s)) {
    return skillSectionView(root, { profile, skill: s, query });
  }
  loading(root, 'skill');
  const todoRes = await loadAndAutoVerifyTodo(profile);
  const tasks = todoRes.tasks || [];
  const comp = todoRes.completions || new Map();

  root.innerHTML = `
    <div class="mx-auto max-w-5xl space-y-6">
      <section class="page-head">
        <h1>Practice</h1>
        <p class="sub">Pick an IELTS CDI skill. Each card shows where today's task stands.</p>
      </section>
      ${renderSkillTiles(tasks, comp)}
    </div>`;
}

/* ---------- IELTS Band Analytics (Embedded in Profile & Accessible at /student/analytics) ---------- */
export async function analyticsView(root, { profile, query, embedded = false } = {}) {
  loading(root, 'analytics', { embedded });
  let activeTab = (query?.get('sub') === 'mistakes' || query?.get('tab') === 'mistakes') ? 'mistakes' : 'progress';
  let mistakeModule = 'all';
  let mistakeStatus = 'review';

  const [attRes, misRes] = await Promise.all([
    supabase.from('attempts')
      .select('id,status,band_score,raw_score,criteria_scores,teacher_feedback,teacher_audio_path,answers_json,completed_at,tests(title,skill)')
      .eq('user_id', profile.id).order('completed_at', { ascending: false }),
    supabase.from('mistake_logs')
      .select('id,attempt_id,skill,question_type,error_category,created_at,attempts(completed_at,answers_json,tests(title))')
      .eq('user_id', profile.id).order('created_at', { ascending: false }),
  ]);
  if (attRes.error || misRes.error) { root.innerHTML = errorCard(attRes.error || misRes.error); return; }

  const attempts = attRes.data || [];
  const mistakes = misRes.data || [];

  const storageKey = `bp-mastered-mistakes-${profile.id}`;
  let masteredIds = new Set();
  try { masteredIds = new Set(JSON.parse(localStorage.getItem(storageKey) || '[]')); } catch { masteredIds = new Set(); }
  const saveMastered = () => localStorage.setItem(storageKey, JSON.stringify([...masteredIds]));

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

    const grouped = {};
    filteredMistakes.forEach((m) => {
      const key = `${m.skill || 'general'}::${m.question_type || 'General'}`;
      (grouped[key] ||= { skill: m.skill || 'reading', questionType: m.question_type || 'General', items: [] }).items.push(m);
    });

    root.innerHTML = `
      <div class="${embedded ? 'space-y-6' : 'mx-auto max-w-5xl space-y-6'}">
        ${embedded ? '' : pageHeader('Band Analytics', 'Track overall band progression, tutor feedback, and Mistake Review.')}

        <!-- Sub-Tabs: Band Progress | Mistake Review -->
        <div class="bp-enter flex flex-wrap items-center justify-between gap-3">
          <div class="neu-inset grid w-full grid-cols-2 gap-1 rounded-2xl p-1 sm:inline-flex sm:w-auto" role="tablist" aria-label="Analytics sections">
            <button type="button" data-an-tab="progress" class="rounded-xl px-4 py-2 text-xs font-semibold transition-all cursor-pointer ${activeTab === 'progress' ? 'neu-pressed text-[var(--bp-ink-primary)]' : 'text-[var(--bp-ink-secondary)]'}">
              Band Progress
            </button>
            <button type="button" data-an-tab="mistakes" class="rounded-xl px-4 py-2 text-xs font-semibold transition-all cursor-pointer ${activeTab === 'mistakes' ? 'neu-pressed text-[var(--bp-ink-primary)]' : 'text-[var(--bp-ink-secondary)]'}">
              Mistake Review (${reviewMistakes.length})
            </button>
          </div>
        </div>

        ${activeTab === 'progress' ? `
          <section class="bp-enter bp-delay-1 grid grid-cols-3 gap-2.5 sm:gap-4">
            <div class="stat p-3.5 sm:p-5"><p class="text-[10px] font-bold uppercase tracking-wider text-[var(--bp-ink-muted)] sm:text-xs">Overall</p><p class="mt-1.5 font-display text-3xl font-bold sm:mt-2 sm:text-5xl">${fmtBand(overall)}</p></div>
            <div class="stat p-3.5 sm:p-5"><p class="text-[10px] font-bold uppercase tracking-wider text-[var(--bp-ink-muted)] sm:text-xs">Target</p><p class="mt-1.5 font-display text-3xl font-bold bp-lime-text sm:mt-2 sm:text-5xl">${fmtBand(profile.target_band)}</p></div>
            <div class="stat p-3.5 sm:p-5"><p class="text-[10px] font-bold uppercase tracking-wider text-[var(--bp-ink-muted)] sm:text-xs">Gap</p><p class="mt-1.5 font-display text-3xl font-bold sm:mt-2 sm:text-5xl">${overall != null && profile.target_band != null ? Math.max(0, profile.target_band - overall).toFixed(1) : '–'}</p></div>
          </section>

          <section class="bp-enter bp-delay-2 card p-6">
            <h2 class="mb-3 font-display text-xl font-bold uppercase">Band Score Trajectory</h2>
            ${lineChart(graded.map((x) => ({ skill: x.tests?.skill, band: x.band_score, at: x.completed_at })))}
          </section>

          <section class="bp-enter bp-delay-3 space-y-3">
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
            }).join('')}</ul>` : emptyCard('No completed attempts yet.')}
          </section>
        ` : `
          <section class="bp-enter bp-delay-1 space-y-4">
            <div class="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div class="no-scrollbar flex flex-nowrap gap-2 overflow-x-auto pb-1 sm:flex-wrap sm:pb-0" role="group" aria-label="Filter mistakes by module">
                ${['all', ...SKILLS].map((m) => `
                  <button type="button" data-mis-mod="${m}" class="btn shrink-0 ${m === mistakeModule ? 'neu-lime-pill' : 'neu-raised-sm text-[var(--bp-ink-secondary)]'} px-3.5 py-1.5 text-xs">
                    ${m === 'all' ? 'All Modules' : SKILL_LABEL[m]}
                  </button>`).join('')}
              </div>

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
                  <a href="#/student/daily-todo?tab=practice" class="btn btn-primary px-4 py-1.5 text-xs">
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
              : emptyCard(mistakeStatus === 'review' ? 'No mistakes logged for this filter yet.' : 'No mastered mistakes yet.')}
          </section>
        `}
      </div>`;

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
