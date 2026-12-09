import { esc, qs, qsa, loading, pageHeader } from '../lib/ui.js';
import { icon } from '../lib/icons.js';
import { loadAndAutoVerifyTodo } from '../lib/todo-engine.js';
import { dailyDrillsView } from './daily-drills.js';
import { startPracticeSession } from '../lib/practice-tracker.js';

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

  async function loadAll() {
    const todoRes = await loadAndAutoVerifyTodo(profile);
    tasks = todoRes.tasks || [];
    completions = todoRes.completions || new Map();
    skillResults = todoRes.skillResults || new Map();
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

    // Daily To-Do keeps ONLY Daily 4-Skills Tasks (with due times) and Practice Sets.
    const skillReminders = tasks.filter((t) => t.task_category === 'daily_skill_reminder');
    const doneSkill = skillReminders.filter((t) => completions.get(t.id)?.completed).length;

    root.innerHTML = `
      <div class="mx-auto max-w-5xl space-y-5">
        ${pageHeader('Daily To-Do', '')}

        <!-- Clean 2-Tab Switcher: Daily 4-Skills Tasks | Practice Sets -->
        <div class="bp-enter flex flex-wrap items-center justify-between gap-3">
          <div class="neu-inset grid w-full grid-cols-2 gap-1 rounded-2xl p-1 sm:inline-flex sm:w-auto" role="tablist" aria-label="Daily To-Do tabs">
            <button type="button" data-tp-tab="todo" class="rounded-xl px-4 py-2.5 text-xs font-semibold transition-all sm:py-2 cursor-pointer ${activeTab === 'todo' ? 'neu-lime-pill' : 'text-[var(--bp-ink-secondary)]'}">
              Daily 4-Skills Tasks (${doneSkill}/${skillReminders.length})
            </button>
            <button type="button" data-tp-tab="practice" class="rounded-xl px-4 py-2.5 text-xs font-semibold transition-all sm:py-2 cursor-pointer ${activeTab === 'practice' ? 'neu-lime-pill' : 'text-[var(--bp-ink-secondary)]'}">
              Practice Sets
            </button>
          </div>
        </div>

        ${activeTab === 'todo' ? `
          <!-- Daily 4-Skills Tasks -->
          <section class="bp-enter bp-delay-1 neu-card space-y-4 p-5 sm:p-6">
            <div class="flex items-center justify-between gap-3">
              <div class="flex items-center gap-3">
                <span class="skill-icon-well">${icon('tracker', 'h-4 w-4')}</span>
                <h2 class="text-lg font-bold tracking-tight text-[var(--bp-ink-primary)]">Daily 4-Skills Tasks</h2>
              </div>
              <span class="pill pill-well tnum">${doneSkill}/${skillReminders.length}</span>
            </div>

            <ul class="space-y-2.5">
              ${skillReminders.map((t) => {
                const isDone = Boolean(completions.get(t.id)?.completed);
                const res = t.linked_skill ? skillResults.get(t.linked_skill) : null;
                const destHref = skillRouteFor(t.linked_skill);
                const statusBadge = isDone || res
                  ? `<span class="pill ${res?.status === 'submitted' ? 'pill-warn' : 'pill-ok'}">${icon('check', 'h-3 w-3')}${esc(res?.badge || 'Done')}</span>`
                  : `<span class="pill pill-well">Pending</span>`;

                return `
                <li class="neu-inset-sm flex flex-col gap-3 rounded-2xl px-4 py-3.5 sm:flex-row sm:items-center sm:justify-between">
                  <div class="flex min-w-0 flex-1 items-center gap-3.5">
                    <div class="status-icon ${isDone ? 'done' : 'pending'}">
                      ${isDone ? icon('check', 'h-4 w-4') : icon(t.linked_skill || 'tracker', 'h-4 w-4')}
                    </div>
                    <div class="min-w-0 flex-1 space-y-0.5">
                      <div class="flex flex-wrap items-center gap-2">
                        <span class="text-sm font-semibold text-[var(--bp-ink-primary)]">${esc(t.title)}</span>
                        ${statusBadge}
                      </div>
                      <p class="font-mono text-[11px] ${isDone ? 'text-[var(--ok)]' : 'text-[var(--bp-ink-muted)]'}">
                        ${isDone ? (res?.badge || 'Done today') : 'Due Today · 11:59 PM'}
                      </p>
                    </div>
                  </div>
                  <a href="${destHref}" class="btn ${isDone ? 'btn-neu' : 'btn-lime'} btn-sm shrink-0">
                    <span>${isDone ? 'View' : 'Start'}</span>${icon('arrowRight', 'h-3.5 w-3.5')}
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
  }

  await loadAll();
  const stopPractice = startPracticeSession(profile);
  return () => {
    stopPractice();
    clearPractice();
  };
}
