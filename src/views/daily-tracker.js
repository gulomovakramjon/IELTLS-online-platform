import { supabase } from '../lib/supabaseClient.js';
import { esc, qs, qsa, loading, pageHeader, skillChip } from '../lib/ui.js';
import { icon } from '../lib/icons.js';
import { loadAndAutoVerifyTodo, formatDueLabel } from '../lib/todo-engine.js';
import { formatDueBadge, openContentViewerModal, upsertMaterialStatus } from '../lib/course-materials.js';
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
  const qTab = query?.get('tab');
  let activeTab = qTab === 'practice' ? 'practice' : qTab === 'deadlines' ? 'deadlines' : 'todo';
  let activeSetSlug = query?.get('set') || '';
  let practiceCleanup = null;

  let tasks = [];
  let completions = new Map();
  let skillResults = new Map();
  let deadlineMaterials = [];
  let deadlineSubmissions = new Map();

  async function loadAll() {
    const isStaff = profile?.role === 'teacher' || profile?.role === 'admin';
    const [todoRes, matRes, subRes] = await Promise.all([
      loadAndAutoVerifyTodo(profile),
      supabase.from('course_materials').select('*').not('due_at', 'is', null).order('due_at', { ascending: true }),
      supabase.from('material_submissions').select('material_id,status,score,completed_at').eq('student_id', profile.id),
    ]);
    tasks = todoRes.tasks || [];
    completions = todoRes.completions || new Map();
    skillResults = todoRes.skillResults || new Map();
    deadlineMaterials = (matRes.data || []).filter((m) =>
      isStaff || m.assigned_to_all !== false || (Array.isArray(m.assigned_student_ids) && m.assigned_student_ids.includes(profile.id))
    );
    deadlineSubmissions = new Map((subRes.data || []).map((s) => [s.material_id, s]));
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

        <!-- Clean 3-Tab Switcher: Daily 4-Skills Tasks | Practice Sets | Deadlines -->
        <div class="bp-enter flex flex-wrap items-center justify-between gap-3">
          <div class="neu-inset grid w-full grid-cols-3 gap-1 rounded-2xl p-1 sm:inline-flex sm:w-auto" role="tablist" aria-label="Daily To-Do tabs">
            <button type="button" data-tp-tab="todo" class="rounded-xl px-3 py-2.5 text-xs font-semibold transition-all sm:px-4 sm:py-2 cursor-pointer ${activeTab === 'todo' ? 'neu-lime-pill' : 'text-[var(--bp-ink-secondary)]'}">
              4-Skills (${doneSkill}/${skillReminders.length})
            </button>
            <button type="button" data-tp-tab="practice" class="rounded-xl px-3 py-2.5 text-xs font-semibold transition-all sm:px-4 sm:py-2 cursor-pointer ${activeTab === 'practice' ? 'neu-lime-pill' : 'text-[var(--bp-ink-secondary)]'}">
              Practice Sets
            </button>
            <button type="button" data-tp-tab="deadlines" class="rounded-xl px-3 py-2.5 text-xs font-semibold transition-all sm:px-4 sm:py-2 cursor-pointer ${activeTab === 'deadlines' ? 'neu-lime-pill' : 'text-[var(--bp-ink-secondary)]'}">
              Deadlines (${deadlineMaterials.length})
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
        ` : activeTab === 'practice' ? `
          <!-- Embedded Practice Sets Workspace -->
          <div id="bp-practice-host" class="bp-enter"></div>
        ` : `
          <!-- Deadlines Tab (All tasks/tests published with a timer/deadline) -->
          <section class="bp-enter bp-delay-1 neu-card space-y-4 p-5 sm:p-6">
            <div class="flex items-center justify-between gap-3">
              <div class="flex items-center gap-3">
                <span class="skill-icon-well">${icon('clock', 'h-4 w-4')}</span>
                <h2 class="text-lg font-bold tracking-tight text-[var(--bp-ink-primary)]">Deadlines</h2>
              </div>
              <span class="pill pill-well tnum">${deadlineMaterials.length}</span>
            </div>

            ${deadlineMaterials.length ? `
              <ul class="space-y-2.5">
                ${deadlineMaterials.map((m) => {
                  const sub = deadlineSubmissions.get(m.id);
                  const isDone = sub?.status === 'completed';
                  const due = formatDueLabel(m.due_at, false);
                  const scoreTxt = sub?.score != null ? ` · Band ${Number(sub.score) <= 9 ? Number(sub.score).toFixed(1) : sub.score}` : '';
                  const typeLbl = m.content_type === 'zip' ? 'ZIP Test' : m.content_type === 'html' ? 'HTML' : m.content_type.toUpperCase();
                  return `
                    <li class="neu-inset-sm flex flex-col gap-3 rounded-2xl px-4 py-3.5 sm:flex-row sm:items-center sm:justify-between">
                      <div class="flex min-w-0 flex-1 items-center gap-3.5">
                        <div class="status-icon ${isDone ? 'done' : due.overdue ? 'overdue' : 'pending'}">
                          ${isDone ? icon('check', 'h-4 w-4') : icon('clock', 'h-4 w-4')}
                        </div>
                        <div class="min-w-0 flex-1 space-y-1">
                          <div class="flex flex-wrap items-center gap-1.5">
                            ${m.module && m.module !== 'general' ? skillChip(m.module) : '<span class="pill pill-well text-[10px]">Daily</span>'}
                            <span class="pill pill-well font-mono text-[10px]">${esc(typeLbl)}</span>
                            ${formatDueBadge(m.due_at, isDone)}
                            ${isDone ? `<span class="pill pill-ok">${icon('check', 'h-3 w-3')}Done${esc(scoreTxt)}</span>` : ''}
                          </div>
                          <p class="truncate text-sm font-semibold text-[var(--bp-ink-primary)]">${esc(m.title)}</p>
                          <p class="font-mono text-[11px] ${isDone ? 'text-[var(--ok)]' : due.overdue ? 'text-[var(--red)]' : 'text-[var(--bp-ink-muted)]'}">
                            ${isDone ? `Completed${esc(scoreTxt)}` : esc(due.text)}
                          </p>
                        </div>
                      </div>
                      <button type="button" data-dl-open="${m.id}" class="btn ${isDone ? 'btn-neu' : 'btn-lime'} btn-sm shrink-0">
                        <span>${isDone ? 'Retake' : 'Start'}</span>${icon('arrowRight', 'h-3.5 w-3.5')}
                      </button>
                    </li>`;
                }).join('')}
              </ul>` : `<p class="py-4 text-center text-xs text-[var(--bp-ink-muted)]">No active deadlines right now.</p>`}
          </section>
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

    if (activeTab === 'deadlines') {
      qsa('[data-dl-open]', root).forEach((btn) => {
        btn.onclick = () => {
          const mat = deadlineMaterials.find((x) => x.id === btn.dataset.dlOpen);
          if (!mat) return;
          const st = deadlineSubmissions.get(mat.id)?.status || 'pending';
          openContentViewerModal(mat, {
            status: st,
            profile,
            onStatusChange: async (newStatus, score = null) => {
              await upsertMaterialStatus(mat.id, profile.id, newStatus, score);
              await loadAll();
            },
          });
        };
      });
    }
  }

  await loadAll();
  const stopPractice = startPracticeSession(profile);
  return () => {
    stopPractice();
    clearPractice();
  };
}
