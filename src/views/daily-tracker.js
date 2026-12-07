import { esc, qs, qsa, loading, pageHeader, toast } from '../lib/ui.js';
import { icon } from '../lib/icons.js';
import { neuProgressHtml } from '../lib/neu.js';
import { fetchSectionMaterials, renderMaterialsSection } from '../lib/course-materials.js';
import { loadAndAutoVerifyTodo, toggleTodoCompletion, formatDueLabel } from '../lib/todo-engine.js';
import { dailyDrillsView } from './daily-drills.js';
import { startPracticeSession } from '../lib/practice-tracker.js';

export async function dailyTrackerView(root, { profile, query }) {
  loading(root, 'todo');
  let activeTab = query?.get('tab') === 'practice' ? 'practice' : 'todo';
  let activeSetSlug = query?.get('set') || '';
  let practiceCleanup = null;

  let tasks = [];
  let completions = new Map();
  let todoMaterials = [];
  let todoSubmissions = new Map();

  async function loadAll() {
    const [todoRes, matRes] = await Promise.all([
      loadAndAutoVerifyTodo(profile),
      fetchSectionMaterials('todo', profile),
    ]);
    tasks = todoRes.tasks || [];
    completions = todoRes.completions || new Map();
    // Podcasts live inside Listening -> Podcasts and Articles live inside Reading -> Articles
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

    const tutorTasks = tasks.filter((t) => t.task_category !== 'daily_skill_reminder');
    const skillReminders = tasks.filter((t) => t.task_category === 'daily_skill_reminder');

    const doneTodo = tasks.filter((t) => completions.get(t.id)?.completed).length;
    const doneMat = todoMaterials.filter((m) => todoSubmissions.get(m.id)?.status === 'completed').length;
    const totalCount = tasks.length + todoMaterials.length;
    const doneCount = doneTodo + doneMat;
    const pct = totalCount ? Math.round((doneCount / totalCount) * 100) : 0;
    const pendingCount = Math.max(0, totalCount - doneCount);

    root.innerHTML = `
      <div class="mx-auto max-w-5xl space-y-5">
        ${pageHeader('To-Do & Practice', 'Your daily study checklist, tutor assignments, and interactive Practice Sets in one place.')}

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
          <!-- Daily Completion Summary Progress Bar -->
          <section class="bp-enter bp-delay-1 neu-raised space-y-3 rounded-[24px] p-5">
            <div class="flex flex-wrap items-center justify-between gap-2">
              <div class="flex items-center gap-2">
                <span class="font-mono text-xs font-bold uppercase tracking-wider text-[var(--bp-lime-start)]">Today's Completion</span>
                <span class="chip neu-inset-sm font-mono text-xs">${doneCount}/${totalCount} (${pct}%)</span>
              </div>
              ${pendingCount > 0
                ? `<span class="inline-flex items-center gap-1.5 font-mono text-xs font-semibold text-[var(--bp-amber)]">${icon('clock', 'h-3.5 w-3.5')}${pendingCount} pending before 11:59 PM</span>`
                : `<span class="inline-flex items-center gap-1.5 font-mono text-xs font-semibold text-[var(--bp-lime-start)]">${icon('check', 'h-3.5 w-3.5')}All tasks complete!</span>`}
            </div>
            ${neuProgressHtml(pct, 100)}
          </section>

          <!-- Group 1: Tutor's Assignments (Global + Individual Student Tasks) -->
          <section class="bp-enter bp-delay-2 neu-raised space-y-4 rounded-[24px] p-5 sm:p-6">
            <div class="flex items-center justify-between gap-3">
              <div class="flex items-center gap-3">
                <span class="neu-raised-sm grid h-9 w-9 shrink-0 place-items-center rounded-full text-[var(--bp-lime-start)]">${icon('grading', 'h-4 w-4')}</span>
                <div>
                  <h2 class="font-display text-xl font-bold uppercase tracking-wide text-[var(--bp-ink-primary)]">Tutor's Assignments</h2>
                  <p class="text-xs text-[var(--bp-ink-muted)]">Global daily tasks and assignments tailored for you</p>
                </div>
              </div>
              <span class="font-mono text-xs font-bold text-[var(--bp-ink-muted)]">${tutorTasks.filter((t) => completions.get(t.id)?.completed).length}/${tutorTasks.length}</span>
            </div>

            ${tutorTasks.length ? `
              <ul class="space-y-2.5">
                ${tutorTasks.map((t) => {
                  const rec = completions.get(t.id);
                  const isDone = Boolean(rec?.completed);
                  const isAuto = isDone && rec?.verified_by === 'auto';
                  const due = formatDueLabel(t.due_at, false);
                  return `
                  <li class="neu-inset-sm flex flex-col gap-3 rounded-2xl p-4 sm:flex-row sm:items-center sm:justify-between">
                    <div class="flex min-w-0 flex-1 items-start gap-3">
                      <button type="button" data-toggle-todo="${t.id}"
                        class="mt-0.5 grid h-6 w-6 shrink-0 place-items-center rounded-lg transition-all cursor-pointer ${isDone ? 'neu-lime-pill' : 'neu-raised-sm text-transparent'}"
                        aria-label="Toggle ${esc(t.title)}">
                        ${icon('check', 'h-3.5 w-3.5')}
                      </button>
                      <div class="min-w-0 flex-1">
                        <div class="flex flex-wrap items-center gap-2">
                          <p class="font-semibold ${isDone ? 'line-through opacity-60' : 'text-[var(--bp-ink-primary)]'}">${esc(t.title)}</p>
                          ${t.task_scope === 'student' ? '<span class="chip neu-pressed font-mono text-[10px] text-[var(--bp-lime-start)]">Personal</span>' : ''}
                          ${isAuto ? '<span class="chip neu-inset-sm font-mono text-[10px] text-[var(--bp-lime-start)]">Auto-verified ✓</span>' : ''}
                        </div>
                        ${t.description ? `<p class="mt-0.5 text-xs text-[var(--bp-ink-secondary)]">${esc(t.description)}</p>` : ''}
                        <div class="mt-1.5 flex flex-wrap items-center gap-2.5 text-[11px]">
                          <span class="font-mono font-semibold ${isDone ? 'text-[var(--bp-lime-start)]' : due.overdue ? 'text-[var(--bp-danger)]' : 'text-[var(--bp-amber)]'}">${isDone ? 'Completed' : esc(due.text)}</span>
                          ${t.linked_practice_set_id ? `<button type="button" data-open-set="${esc(t.linked_practice_set_id)}" class="font-semibold text-[var(--bp-lime-start)] hover:underline cursor-pointer">Open Practice Set →</button>` : ''}
                          ${t.attachment_url ? `<a href="${esc(t.attachment_url)}" target="_blank" rel="noopener" class="font-semibold text-[var(--bp-ink-secondary)] hover:text-[var(--bp-ink-primary)]">Download File ↗</a>` : ''}
                        </div>
                      </div>
                    </div>
                  </li>`;
                }).join('')}
              </ul>`
              : `<p class="neu-inset-sm rounded-2xl p-4 text-xs text-[var(--bp-ink-muted)]">No extra tutor assignments today. Complete your Daily 4-Skills Reminders below.</p>`}
          </section>

          <!-- Published Daily Course Materials (if any) -->
          <div id="bp-materials-todo"></div>

          <!-- Group 2: Daily 4-Skills Reminders (Clean Checklist -> Navigates to Skills Nav Tab) -->
          <section class="bp-enter bp-delay-3 neu-raised space-y-4 rounded-[24px] p-5 sm:p-6">
            <div class="flex items-center justify-between gap-3">
              <div class="flex items-center gap-3">
                <span class="neu-raised-sm grid h-9 w-9 shrink-0 place-items-center rounded-full text-[var(--bp-lime-start)]">${icon('tracker', 'h-4 w-4')}</span>
                <div>
                  <h2 class="font-display text-xl font-bold uppercase tracking-wide text-[var(--bp-ink-primary)]">Daily 4-Skills Reminders</h2>
                  <p class="text-xs text-[var(--bp-ink-muted)]">Auto-checks off when you complete a practice session in Skills today</p>
                </div>
              </div>
              <span class="font-mono text-xs font-bold text-[var(--bp-ink-muted)]">${skillReminders.filter((t) => completions.get(t.id)?.completed).length}/${skillReminders.length}</span>
            </div>

            <ul class="space-y-2.5">
              ${skillReminders.map((t) => {
                const rec = completions.get(t.id);
                const isDone = Boolean(rec?.completed);
                const isAuto = isDone && rec?.verified_by === 'auto';
                return `
                <li class="neu-inset-sm flex items-center justify-between gap-3 rounded-2xl px-4 py-3.5">
                  <div class="flex min-w-0 flex-1 items-center gap-3">
                    <button type="button" data-toggle-todo="${t.id}"
                      class="grid h-6 w-6 shrink-0 place-items-center rounded-lg transition-all cursor-pointer ${isDone ? 'neu-lime-pill' : 'neu-raised-sm text-transparent'}"
                      aria-label="Toggle ${esc(t.title)}">
                      ${icon('check', 'h-3.5 w-3.5')}
                    </button>
                    <a href="#/student/skills" class="min-w-0 flex-1 group">
                      <div class="flex flex-wrap items-center gap-2">
                        <span class="text-sm font-semibold ${isDone ? 'line-through opacity-60' : 'text-[var(--bp-ink-primary)] group-hover:text-[var(--bp-lime-start)]'}">${esc(t.title)}</span>
                        ${isAuto ? '<span class="chip neu-pressed font-mono text-[10px] text-[var(--bp-lime-start)]">Auto-verified ✓</span>' : ''}
                      </div>
                      <p class="mt-0.5 font-mono text-[11px] ${isDone ? 'text-[var(--bp-lime-start)]' : 'text-[var(--bp-ink-muted)]'}">
                        ${isDone ? 'Completed today' : 'Due Today · 11:59 PM'}
                      </p>
                    </a>
                  </div>
                  <a href="#/student/skills" class="text-[var(--bp-ink-muted)] hover:text-[var(--bp-ink-primary)]" title="Go to Skills">${icon('arrowRight', 'h-4 w-4')}</a>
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

    qsa('[data-toggle-todo]', root).forEach((b) => {
      b.onclick = async () => {
        const task = tasks.find((x) => x.id === b.dataset.toggleTodo);
        if (!task) return;
        const prev = completions.get(task.id);
        const nextCompleted = !prev?.completed;
        completions.set(task.id, { task_id: task.id, completed: nextCompleted, verified_by: 'manual' });
        draw();
        const { error } = await toggleTodoCompletion(profile, task, nextCompleted, tasks.length, doneTodo);
        if (error) {
          if (prev) completions.set(task.id, prev); else completions.delete(task.id);
          toast(error.message, 'error');
          draw();
        }
      };
    });

    renderMaterialsSection(qs('#bp-materials-todo', root), {
      section: 'todo',
      moduleFilter: 'all',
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
