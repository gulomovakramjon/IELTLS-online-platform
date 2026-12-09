import { esc, qs, qsa, loading, pageHeader } from '../lib/ui.js';
import { icon } from '../lib/icons.js';
import { neuProgressHtml } from '../lib/neu.js';
import { fetchSectionMaterials, renderMaterialsSection } from '../lib/course-materials.js';
import { loadAndAutoVerifyTodo, formatDueLabel } from '../lib/todo-engine.js';
import { dailyDrillsView } from './daily-drills.js';
import { startPracticeSession } from '../lib/practice-tracker.js';
import { avatarHtml } from '../lib/profile-utils.js';

function skillRouteFor(skill) {
  if (['listening', 'reading', 'writing', 'speaking'].includes(skill)) {
    return `#/student/${skill}`;
  }
  return '#/student/listening';
}

export async function dailyTrackerView(root, { profile, query }) {
  loading(root, 'todo');
  let activeTab = query?.get('tab') === 'practice' ? 'practice' : 'todo';
  let activeSetSlug = query?.get('set') || '';
  let practiceCleanup = null;

  let tasks = [];
  let completions = new Map();
  let skillResults = new Map();
  let todoMaterials = [];
  let todoSubmissions = new Map();

  async function loadAll() {
    const [todoRes, matRes] = await Promise.all([
      loadAndAutoVerifyTodo(profile),
      fetchSectionMaterials('todo', profile),
    ]);
    tasks = todoRes.tasks || [];
    completions = todoRes.completions || new Map();
    skillResults = todoRes.skillResults || new Map();
    todoMaterials = (matRes.materials || []).filter((m) => {
      const ck = m.content_kind || (m.content_type === 'youtube' ? 'podcast' : 'test');
      return ck === 'test';
    });
    todoSubmissions = matRes.submissions || new Map();
    draw();
  }

  function clearPractice() {
    if (practiceCleanup) {
      try { practiceCleanup(); } catch { /* ignore */ }
      practiceCleanup = null;
    }
  }

  async function draw() {
    clearPractice();

    // Daily To-Do displays ONLY Daily Tasks (published daily materials + daily 4-skills tasks).
    // No separate "Tutor's Assignments" section and ZERO manual checkboxes.
    const skillReminders = tasks.filter((t) => t.task_category === 'daily_skill_reminder');
    const dailyCustomTasks = tasks.filter((t) => t.task_category !== 'daily_skill_reminder');

    const doneSkill = skillReminders.filter((t) => completions.get(t.id)?.completed).length;
    const doneCustom = dailyCustomTasks.filter((t) => completions.get(t.id)?.completed).length;
    const doneMat = todoMaterials.filter((m) => todoSubmissions.get(m.id)?.status === 'completed').length;

    const totalCount = skillReminders.length + dailyCustomTasks.length + todoMaterials.length;
    const doneCount = doneSkill + doneCustom + doneMat;
    const pct = totalCount ? Math.round((doneCount / totalCount) * 100) : 0;
    const pendingCount = Math.max(0, totalCount - doneCount);

    root.innerHTML = `
      <div class="mx-auto max-w-5xl space-y-5">
        ${pageHeader('Daily To-Do', 'System-verified daily study checklist. Complete the linked test or interactive material to auto-verify.')}

        <!-- Unified Sub-Tabs: Daily To-Do | Practice Sets -->
        <div class="bp-enter flex flex-wrap items-center justify-between gap-3">
          <div class="neu-inset grid w-full grid-cols-2 gap-1 rounded-2xl p-1 sm:inline-flex sm:w-auto" role="tablist" aria-label="To-Do and Practice tabs">
            <button type="button" data-tp-tab="todo" class="rounded-xl px-4 py-2.5 text-xs font-semibold transition-all sm:py-2 cursor-pointer ${activeTab === 'todo' ? 'neu-lime-pill' : 'text-[var(--bp-ink-secondary)]'}">
              Daily To-Do (${doneCount}/${totalCount})
            </button>
            <button type="button" data-tp-tab="practice" class="rounded-xl px-4 py-2.5 text-xs font-semibold transition-all sm:py-2 cursor-pointer ${activeTab === 'practice' ? 'neu-lime-pill' : 'text-[var(--bp-ink-secondary)]'}">
              Practice Sets
            </button>
          </div>
        </div>

        ${activeTab === 'todo' ? `
          <!-- System-Verified Daily Completion Summary & Flight Track -->
          <section class="bp-enter bp-delay-1 neu-card space-y-4 p-5 sm:p-6">
            <div class="flex flex-wrap items-center justify-between gap-2">
              <div class="flex items-center gap-2">
                <span class="font-mono text-xs font-bold uppercase tracking-wider text-[var(--lime-ink)]">Today's Completion</span>
                <span class="pill pill-well tnum">${doneCount}/${totalCount} (${pct}%)</span>
              </div>
              ${pendingCount > 0
                ? `<span class="pill pill-warn">${icon('clock', 'h-3.5 w-3.5')}${pendingCount} pending · Auto-verifies on submit</span>`
                : `<span class="pill pill-ok">${icon('check', 'h-3.5 w-3.5')}All daily tasks verified!</span>`}
            </div>
            ${tasks.length ? (() => {
              const doneArr = [];
              const todoArr = [];
              tasks.forEach((t, idx) => {
                const rec = completions.get(t.id);
                if (rec?.completed) {
                  const ts = rec.completed_at ? new Date(rec.completed_at).getTime() : Number.MAX_SAFE_INTEGER;
                  doneArr.push({ t, ts: Number.isNaN(ts) ? Number.MAX_SAFE_INTEGER : ts, idx });
                } else todoArr.push(t);
              });
              doneArr.sort((a, b) => (a.ts !== b.ts ? a.ts - b.ts : a.idx - b.idx));
              const ordered = [...doneArr.map((x) => x.t), ...todoArr].slice(0, 6);
              const totalS = ordered.length;
              const doneS = ordered.filter((x) => completions.get(x.id)?.completed).length;
              const firstPending = ordered.find((x) => !completions.get(x.id)?.completed);
              const fillPct = totalS <= 0 || doneS <= 0 ? 0 : doneS >= totalS || totalS === 1 ? 100 : Math.min(100, Math.max(0, ((doneS - 0.5) / (totalS - 1)) * 100));
              const edgePct = totalS > 1 ? 100 / (2 * totalS) : 0;
              return `
                <div class="route" role="progressbar" aria-label="Daily tasks completed" aria-valuenow="${doneS}" aria-valuemin="0" aria-valuemax="${totalS}">
                  ${totalS > 1 ? `<div class="route-track" style="left:${edgePct}%;right:${edgePct}%;"><div class="route-fill" style="width:${fillPct}%"></div></div>` : ''}
                  ${ordered.map((t, i) => {
                    const isDone = Boolean(completions.get(t.id)?.completed);
                    const isActive = Boolean(firstPending && firstPending.id === t.id);
                    const lbl = t.linked_skill ? t.linked_skill.charAt(0).toUpperCase() + t.linked_skill.slice(1) : (t.title || `Task ${i + 1}`).split(/\s+/)[0].slice(0, 9);
                    return `
                      <a href="${skillRouteFor(t.linked_skill)}" class="stop${isDone ? ' done' : isActive ? ' active' : ''}" title="${esc(t.title)}">
                        <span class="stop-dot${isActive ? ' stop-dot-avatar' : ''} tnum">${isDone ? icon('check', 'h-3.5 w-3.5') : isActive ? avatarHtml(profile, 'h-full w-full', 'text-[11px]') : i + 1}</span>
                        <span class="stop-lbl">${esc(lbl)}</span>
                      </a>`;
                  }).join('')}
                </div>`;
            })() : ''}
            ${neuProgressHtml(pct, 100)}
          </section>

          <!-- Published Daily Tasks (HTML / ZIP / Links — Read-Only System Status Badges) -->
          <div id="bp-materials-todo"></div>

          ${dailyCustomTasks.length ? `
            <!-- Assigned Daily Tasks (Read-Only Status — Auto-Verified on Completion) -->
            <section class="bp-enter bp-delay-2 neu-card space-y-4 p-5 sm:p-6">
              <div class="flex items-center justify-between gap-3">
                <div class="flex items-center gap-3">
                  <span class="skill-icon-well">${icon('tracker', 'h-4 w-4')}</span>
                  <div>
                    <h2 class="text-lg font-bold tracking-tight text-[var(--bp-ink-primary)]">Assigned Daily Tasks</h2>
                    <p class="text-xs text-[var(--bp-ink-muted)]">Completes automatically once you submit the linked activity</p>
                  </div>
                </div>
                <span class="pill pill-well tnum">${doneCustom}/${dailyCustomTasks.length}</span>
              </div>

              <ul class="space-y-2.5">
                ${dailyCustomTasks.map((t) => {
                  const isDone = Boolean(completions.get(t.id)?.completed);
                  const due = formatDueLabel(t.due_at, false);
                  const statusBadge = isDone
                    ? `<span class="pill pill-ok">${icon('check', 'h-3 w-3')}Completed</span>`
                    : due.overdue
                      ? `<span class="pill pill-red">Overdue</span>`
                      : `<span class="pill pill-warn">Pending</span>`;
                  return `
                  <li class="neu-inset-sm flex flex-col gap-3 rounded-2xl p-4 sm:flex-row sm:items-center sm:justify-between">
                    <div class="flex min-w-0 flex-1 items-center gap-3.5">
                      <div class="status-icon ${isDone ? 'done' : due.overdue ? 'overdue' : 'pending'}">
                        ${isDone ? icon('check', 'h-4 w-4') : icon('tracker', 'h-4 w-4')}
                      </div>
                      <div class="min-w-0 flex-1 space-y-1">
                        <div class="flex flex-wrap items-center gap-2">
                          <p class="font-semibold ${isDone ? 'text-[var(--bp-ink-secondary)]' : 'text-[var(--bp-ink-primary)]'}">${esc(t.title)}</p>
                          ${statusBadge}
                        </div>
                        ${t.description ? `<p class="text-xs text-[var(--bp-ink-secondary)]">${esc(t.description)}</p>` : ''}
                        <p class="font-mono text-[11px] ${isDone ? 'text-[var(--ok)]' : due.overdue ? 'text-[var(--red)]' : 'text-[var(--bp-ink-muted)]'}">
                          ${isDone ? 'System-verified today' : esc(due.text)}
                        </p>
                      </div>
                    </div>
                    <div class="flex shrink-0 items-center gap-2">
                      ${t.linked_practice_set_id
                        ? `<button type="button" data-open-set="${esc(t.linked_practice_set_id)}" class="btn btn-lime btn-sm">Open Practice →</button>`
                        : t.attachment_url
                          ? `<a href="${esc(t.attachment_url)}" target="_blank" rel="noopener" class="btn btn-lime btn-sm">Open Material ↗</a>`
                          : ''}
                    </div>
                  </li>`;
                }).join('')}
              </ul>
            </section>` : ''}

          <!-- Daily 4-Skills Tasks (Read-Only System Status + Live Score / Band Display) -->
          <section class="bp-enter bp-delay-3 neu-card space-y-4 p-5 sm:p-6">
            <div class="flex items-center justify-between gap-3">
              <div class="flex items-center gap-3">
                <span class="skill-icon-well">${icon('tracker', 'h-4 w-4')}</span>
                <div>
                  <h2 class="text-lg font-bold tracking-tight text-[var(--bp-ink-primary)]">Daily 4-Skills Tasks</h2>
                  <p class="text-xs text-[var(--bp-ink-muted)]">System auto-verifies with your score &amp; Band when you submit a CDI test</p>
                </div>
              </div>
              <span class="pill pill-well tnum">${doneSkill}/${skillReminders.length}</span>
            </div>

            <ul class="space-y-2.5">
              ${skillReminders.map((t) => {
                const isDone = Boolean(completions.get(t.id)?.completed);
                const res = t.linked_skill ? skillResults.get(t.linked_skill) : null;
                const destHref = skillRouteFor(t.linked_skill);
                const statusBadge = isDone || res
                  ? `<span class="pill ${res?.status === 'submitted' ? 'pill-warn' : 'pill-ok'}">${icon('check', 'h-3 w-3')}${esc(res?.badge || 'Completed')}</span>`
                  : `<span class="pill pill-well">Pending</span>`;

                return `
                <li class="neu-inset-sm flex flex-col gap-3 rounded-2xl px-4 py-3.5 sm:flex-row sm:items-center sm:justify-between">
                  <div class="flex min-w-0 flex-1 items-center gap-3.5">
                    <div class="status-icon ${isDone ? 'done' : 'pending'}">
                      ${isDone ? icon('check', 'h-4 w-4') : icon(t.linked_skill || 'tracker', 'h-4 w-4')}
                    </div>
                    <div class="min-w-0 flex-1 space-y-1">
                      <div class="flex flex-wrap items-center gap-2">
                        <span class="text-sm font-semibold text-[var(--bp-ink-primary)]">${esc(t.title)}</span>
                        ${statusBadge}
                      </div>
                      <p class="font-mono text-[11px] ${isDone ? 'text-[var(--ok)]' : 'text-[var(--bp-ink-muted)]'}">
                        ${isDone ? (res?.badge || 'System-verified today') : 'Due Today · 11:59 PM'}
                      </p>
                    </div>
                  </div>
                  <a href="${destHref}" class="btn ${isDone ? 'btn-neu' : 'btn-lime'} btn-sm shrink-0">
                    <span>${isDone ? 'View Section' : 'Start Practice'}</span>${icon('arrowRight', 'h-3.5 w-3.5')}
                  </a>
                </li>`;
              }).join('')}
            </ul>
          </section>
        ` : `
          <!-- Embedded Practice Sets Workspace -->
          <div id="bp-practice-host" class="bp-enter"></div>
        `}
      </div>`;

    qsa('[data-tp-tab]', root).forEach((b) => {
      b.onclick = () => { activeTab = b.dataset.tpTab; draw(); };
    });

    if (activeTab === 'practice') {
      const host = qs('#bp-practice-host', root);
      practiceCleanup = await dailyDrillsView(host, { params: activeSetSlug ? [activeSetSlug] : [], profile });
      return;
    }

    qsa('[data-open-set]', root).forEach((b) => {
      b.onclick = () => { activeSetSlug = b.dataset.openSet; activeTab = 'practice'; draw(); };
    });

    renderMaterialsSection(qs('#bp-materials-todo', root), {
      section: 'todo',
      moduleFilter: 'all',
      customHeading: `Published Daily Tasks (${todoMaterials.length})`,
      profile,
      materials: todoMaterials,
      submissions: todoSubmissions,
      onRefresh: loadAll,
    });
  }

  await loadAll();
  const stopPractice = startPracticeSession(profile);
  return () => {
    stopPractice();
    clearPractice();
  };
}
