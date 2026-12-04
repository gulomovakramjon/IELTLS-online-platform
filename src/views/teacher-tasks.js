import { supabase } from '../lib/supabaseClient.js';
import { esc, qs, qsa, loading, pageHeader, errorCard, emptyCard, toast } from '../lib/ui.js';
import { icon } from '../lib/icons.js';
import { neuProgressHtml } from '../lib/neu.js';
import { DRILL_MODULES } from '../lib/drillModules.js';
import { todayIsoDate, formatDueLabel } from '../lib/todo-engine.js';
import { mountTeacherDropzone } from '../lib/course-materials.js';

function defaultEndOfDayLocal() {
  const d = new Date();
  d.setHours(23, 59, 0, 0);
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T23:59`;
}

export async function teacherTasksView(root, { profile }) {
  loading(root);
  let activeTab = 'global'; // 'global' | 'individual' | 'overview'
  let studentSearch = '';

  let students = [];
  let tasks = [];
  let todayCompletions = [];

  async function loadAll() {
    const today = todayIsoDate();
    const [stuRes, taskRes, compRes] = await Promise.all([
      supabase.from('profiles').select('id,full_name,email,exam_type').eq('role', 'student').order('full_name'),
      supabase.from('daily_todo_tasks').select('*').order('created_at', { ascending: false }),
      supabase.from('daily_todo_completions').select('*').eq('task_date', today),
    ]);
    if (stuRes.error || taskRes.error) {
      root.innerHTML = errorCard(stuRes.error || taskRes.error);
      return;
    }

    // Deduplicate student roster defensively by id and lowercased email
    const seenIds = new Set();
    const seenEmails = new Set();
    students = (stuRes.data || []).filter((s) => {
      const em = (s.email || '').trim().toLowerCase();
      if (seenIds.has(s.id) || (em && seenEmails.has(em))) return false;
      seenIds.add(s.id);
      if (em) seenEmails.add(em);
      return true;
    });
    tasks = taskRes.data || [];
    todayCompletions = compRes.data || [];
    draw();
  }

  async function uploadAttachment(file) {
    if (!file) return null;
    const path = `tasks/${crypto.randomUUID()}_${file.name.replace(/[^a-zA-Z0-9._-]+/g, '_')}`;
    const { error } = await supabase.storage.from('course-assets').upload(path, file, { upsert: true });
    if (error) throw error;
    const { data } = supabase.storage.from('course-assets').getPublicUrl(path);
    return data?.publicUrl || null;
  }

  function draw() {
    const studentById = new Map(students.map((s) => [s.id, s]));
    const globalTasks = tasks.filter((t) => t.task_scope === 'global' && t.task_category !== 'daily_skill_reminder');
    const studentTasks = tasks.filter((t) => t.task_scope === 'student');

    const q = studentSearch.trim().toLowerCase();
    const filteredStudents = students.filter((s) =>
      !q || (s.full_name || '').toLowerCase().includes(q) || (s.email || '').toLowerCase().includes(q)
    );

    const nowMs = Date.now();

    root.innerHTML = `
      <div class="mx-auto max-w-6xl space-y-6">
        ${pageHeader('Staff Task Hub', 'Dedicated Admin & Teacher workspace for publishing global daily tasks, individual student assignments, and monitoring completion.')}

        <!-- 3 Staff Tabs -->
        <div class="bp-enter neu-inset grid grid-cols-3 gap-1 rounded-2xl p-1 sm:inline-flex" role="tablist">
          <button type="button" data-st-tab="global" class="rounded-xl px-4 py-2 text-xs font-semibold cursor-pointer ${activeTab === 'global' ? 'neu-lime-pill' : 'text-[var(--bp-ink-secondary)]'}">
            Global Tasks (${globalTasks.length})
          </button>
          <button type="button" data-st-tab="individual" class="rounded-xl px-4 py-2 text-xs font-semibold cursor-pointer ${activeTab === 'individual' ? 'neu-lime-pill' : 'text-[var(--bp-ink-secondary)]'}">
            Individual Student (${studentTasks.length})
          </button>
          <button type="button" data-st-tab="overview" class="rounded-xl px-4 py-2 text-xs font-semibold cursor-pointer ${activeTab === 'overview' ? 'neu-lime-pill' : 'text-[var(--bp-ink-secondary)]'}">
            Completion Overview
          </button>
        </div>

        ${activeTab === 'global' ? `
          <div class="bp-enter bp-delay-1 space-y-6">
            <!-- Quick Global Daily Task Creator -->
            <form id="global-task-form" class="neu-raised space-y-4 rounded-[24px] p-5 sm:p-6">
              <h2 class="font-display text-xl font-bold uppercase text-[var(--bp-ink-primary)]">Create Global Daily Task (All Students)</h2>
              <div class="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label class="label" for="gt-title">Task Title *</label>
                  <input id="gt-title" class="input text-sm" placeholder="e.g. Complete Reading Passage 2 & Shadow Audio" required>
                </div>
                <div>
                  <label class="label" for="gt-due">Due Date &amp; Time (Defaults to Today 23:59)</label>
                  <input id="gt-due" type="datetime-local" class="input font-mono text-xs" value="${defaultEndOfDayLocal()}">
                </div>
                <div>
                  <label class="label" for="gt-set">Link Practice Set (optional — enables auto-check)</label>
                  <select id="gt-set" class="input text-sm">
                    <option value="">None</option>
                    ${DRILL_MODULES.map((m) => `<option value="${esc(m.id)}">${esc(m.title)}</option>`).join('')}
                  </select>
                </div>
                <div>
                  <label class="label" for="gt-file">Attach File (optional PDF / DOCX / Image)</label>
                  <input id="gt-file" type="file" class="input py-1.5 text-xs">
                </div>
              </div>
              <div>
                <label class="label" for="gt-desc">Instructions (optional)</label>
                <textarea id="gt-desc" class="input text-xs" rows="2" placeholder="Add brief instructions for all students…"></textarea>
              </div>
              <div class="flex justify-end">
                <button type="submit" id="gt-submit" class="btn btn-primary px-5 py-2.5 text-xs">Publish to All Students (${students.length})</button>
              </div>
            </form>

            <!-- Drag-and-Drop .zip / .html / YouTube Publisher -->
            <div id="staff-dropzone-todo"></div>

            <!-- Active Global Tasks List -->
            <section class="neu-raised space-y-3 rounded-[24px] p-5 sm:p-6">
              <h3 class="font-display text-lg font-bold uppercase text-[var(--bp-ink-secondary)]">Active Global Tasks (${globalTasks.length})</h3>
              ${globalTasks.length ? `<ul class="space-y-2.5">${globalTasks.map((t) => {
                const due = formatDueLabel(t.due_at, false);
                return `<li class="neu-inset-sm flex flex-wrap items-center justify-between gap-3 rounded-2xl px-4 py-3">
                  <div class="min-w-0 flex-1">
                    <p class="font-semibold text-[var(--bp-ink-primary)]">${esc(t.title)}</p>
                    <p class="mt-0.5 font-mono text-[11px] text-[var(--bp-ink-muted)]">${esc(due.text)}${t.linked_practice_set_id ? ` · Practice Set: ${esc(t.linked_practice_set_id)}` : ''}</p>
                  </div>
                  <button type="button" data-del-task="${t.id}" class="neu-raised-sm grid h-9 w-9 place-items-center rounded-xl text-[var(--bp-danger)] cursor-pointer" title="Delete task">${icon('trash', 'h-4 w-4')}</button>
                </li>`;
              }).join('')}</ul>` : emptyCard('No global tutor tasks yet.')}
            </section>
          </div>
        ` : activeTab === 'individual' ? `
          <div class="bp-enter bp-delay-1 space-y-6">
            <form id="indiv-task-form" class="neu-raised space-y-4 rounded-[24px] p-5 sm:p-6">
              <h2 class="font-display text-xl font-bold uppercase text-[var(--bp-ink-primary)]">Assign Individual Student Task</h2>
              <div class="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label class="label" for="it-search">Search Student Roster</label>
                  <input id="it-search" type="search" class="input mb-2 text-xs" placeholder="Filter by student name or email…" value="${esc(studentSearch)}">
                  <select id="it-student" class="input text-sm" required>
                    ${filteredStudents.map((s) => `<option value="${s.id}">${esc(s.full_name || 'Student')}${s.email ? ` (${esc(s.email)})` : ''}</option>`).join('')}
                  </select>
                </div>
                <div class="space-y-3">
                  <div>
                    <label class="label" for="it-title">Task Title *</label>
                    <input id="it-title" class="input text-sm" placeholder="e.g. Listening Part 3 Distractor Review" required>
                  </div>
                  <div>
                    <label class="label" for="it-due">Due Date &amp; Time (Defaults to Today 23:59)</label>
                    <input id="it-due" type="datetime-local" class="input font-mono text-xs" value="${defaultEndOfDayLocal()}">
                  </div>
                </div>
                <div>
                  <label class="label" for="it-set">Link Practice Set (optional)</label>
                  <select id="it-set" class="input text-sm">
                    <option value="">None</option>
                    ${DRILL_MODULES.map((m) => `<option value="${esc(m.id)}">${esc(m.title)}</option>`).join('')}
                  </select>
                </div>
                <div>
                  <label class="label" for="it-file">Attach Task File (optional)</label>
                  <input id="it-file" type="file" class="input py-1.5 text-xs">
                </div>
              </div>
              <div>
                <label class="label" for="it-desc">Personal Note / Instructions (optional)</label>
                <textarea id="it-desc" class="input text-xs" rows="2" placeholder="Specific guidance for this student…"></textarea>
              </div>
              <div class="flex justify-end">
                <button type="submit" id="it-submit" class="btn btn-primary px-5 py-2.5 text-xs">Assign &amp; Notify Student</button>
              </div>
            </form>

            <section class="neu-raised space-y-3 rounded-[24px] p-5 sm:p-6">
              <h3 class="font-display text-lg font-bold uppercase text-[var(--bp-ink-secondary)]">Individual Student Tasks (${studentTasks.length})</h3>
              ${studentTasks.length ? `<ul class="space-y-2.5">${studentTasks.map((t) => {
                const stu = studentById.get(t.assigned_to_user_id);
                const due = formatDueLabel(t.due_at, false);
                return `<li class="neu-inset-sm flex flex-wrap items-center justify-between gap-3 rounded-2xl px-4 py-3">
                  <div class="min-w-0 flex-1">
                    <p class="font-semibold text-[var(--bp-ink-primary)]">${esc(t.title)} <span class="chip neu-raised-sm ml-1.5 text-[10px]">${esc(stu?.full_name || 'Student')}</span></p>
                    <p class="mt-0.5 font-mono text-[11px] text-[var(--bp-ink-muted)]">${esc(due.text)}</p>
                  </div>
                  <button type="button" data-del-task="${t.id}" class="neu-raised-sm grid h-9 w-9 place-items-center rounded-xl text-[var(--bp-danger)] cursor-pointer" title="Delete task">${icon('trash', 'h-4 w-4')}</button>
                </li>`;
              }).join('')}</ul>` : emptyCard('No individual student tasks assigned yet.')}
            </section>
          </div>
        ` : `
          <!-- Task Completion Overview Table -->
          <section class="bp-enter bp-delay-1 neu-raised overflow-x-auto rounded-[24px] p-5 sm:p-6">
            <h2 class="mb-4 font-display text-xl font-bold uppercase text-[var(--bp-ink-primary)]">Today's Student Completion Overview (${students.length} Students)</h2>
            <table class="w-full min-w-[600px] text-left text-sm">
              <thead class="border-b border-[var(--bp-border)] text-[11px] font-bold uppercase tracking-wider text-[var(--bp-ink-muted)]">
                <tr>
                  <th class="pb-3">Student</th>
                  <th class="pb-3">Auto-Verified</th>
                  <th class="pb-3">Completed</th>
                  <th class="pb-3">Pending</th>
                  <th class="pb-3">Overdue</th>
                  <th class="pb-3">Progress</th>
                </tr>
              </thead>
              <tbody class="divide-y divide-[var(--bp-border)]">
                ${students.map((s) => {
                  const applicable = tasks.filter((t) => t.task_scope === 'global' || t.assigned_to_user_id === s.id);
                  const comps = new Map(todayCompletions.filter((c) => c.student_id === s.id).map((c) => [c.task_id, c]));
                  let autoDone = 0, done = 0, pending = 0, overdue = 0;
                  applicable.forEach((t) => {
                    const c = comps.get(t.id);
                    if (c?.completed) {
                      done += 1;
                      if (c.verified_by === 'auto') autoDone += 1;
                    } else {
                      pending += 1;
                      if (t.due_at && t.task_category !== 'daily_skill_reminder' && new Date(t.due_at).getTime() < nowMs) overdue += 1;
                    }
                  });
                  const pct = applicable.length ? Math.round((done / applicable.length) * 100) : 0;
                  return `
                    <tr>
                      <td class="py-3 font-semibold text-[var(--bp-ink-primary)]">
                        ${esc(s.full_name || 'Student')}
                        ${s.email ? `<span class="block font-mono text-[10px] font-normal text-[var(--bp-ink-muted)]">${esc(s.email)}</span>` : ''}
                      </td>
                      <td class="py-3 font-mono text-xs font-bold text-[var(--bp-lime-start)]">${autoDone}</td>
                      <td class="py-3 font-mono text-xs">${done}/${applicable.length}</td>
                      <td class="py-3 font-mono text-xs text-[var(--bp-amber)]">${pending}</td>
                      <td class="py-3 font-mono text-xs ${overdue ? 'font-bold text-[var(--bp-danger)]' : 'text-[var(--bp-ink-muted)]'}">${overdue}</td>
                      <td class="w-36 py-3">${neuProgressHtml(pct, 100)}</td>
                    </tr>`;
                }).join('')}
              </tbody>
            </table>
          </section>
        `}
      </div>`;

    qsa('[data-st-tab]', root).forEach((b) => { b.onclick = () => { activeTab = b.dataset.stTab; draw(); }; });

    if (activeTab === 'global') {
      mountTeacherDropzone(qs('#staff-dropzone-todo', root), { section: 'todo', profile, onPublished: loadAll });
      qs('#global-task-form', root).onsubmit = async (e) => {
        e.preventDefault();
        const title = qs('#gt-title', root).value.trim();
        const dueVal = qs('#gt-due', root).value;
        const setId = qs('#gt-set', root).value || null;
        const desc = qs('#gt-desc', root).value.trim() || null;
        const file = qs('#gt-file', root).files?.[0] || null;
        if (!title) return;
        const btn = qs('#gt-submit', root);
        btn.disabled = true;
        try {
          const attachmentUrl = await uploadAttachment(file);
          const dueIso = dueVal ? new Date(dueVal).toISOString() : new Date(defaultEndOfDayLocal()).toISOString();
          const { error } = await supabase.from('daily_todo_tasks').insert({
            title,
            description: desc,
            task_scope: 'global',
            task_category: setId ? 'practice_set' : 'tutor_assignment',
            linked_practice_set_id: setId,
            attachment_url: attachmentUrl,
            due_at: dueIso,
            created_by: profile.id,
          });
          if (error) throw error;
          if (students.length) {
            const dueLbl = formatDueLabel(dueIso, false).text;
            await supabase.from('notifications').insert(
              students.map((s) => ({
                user_id: s.id,
                kind: 'assignment',
                title: `New Global Task: ${title}`,
                body: dueLbl,
                link: '#/student/daily-todo',
              }))
            );
          }
          toast('Global daily task published to all students!');
          await loadAll();
        } catch (err) {
          btn.disabled = false;
          toast(err?.message || 'Failed to publish task', 'error');
        }
      };
    }

    if (activeTab === 'individual') {
      qs('#it-search', root)?.addEventListener('input', (e) => {
        studentSearch = e.target.value;
        const sel = qs('#it-student', root);
        const q2 = studentSearch.trim().toLowerCase();
        const list = students.filter((s) => !q2 || (s.full_name || '').toLowerCase().includes(q2) || (s.email || '').toLowerCase().includes(q2));
        sel.innerHTML = list.map((s) => `<option value="${s.id}">${esc(s.full_name || 'Student')}${s.email ? ` (${esc(s.email)})` : ''}</option>`).join('');
      });

      qs('#indiv-task-form', root).onsubmit = async (e) => {
        e.preventDefault();
        const studentId = qs('#it-student', root).value;
        const title = qs('#it-title', root).value.trim();
        const dueVal = qs('#it-due', root).value;
        const setId = qs('#it-set', root).value || null;
        const desc = qs('#it-desc', root).value.trim() || null;
        const file = qs('#it-file', root).files?.[0] || null;
        if (!studentId || !title) return;
        const btn = qs('#it-submit', root);
        btn.disabled = true;
        try {
          const attachmentUrl = await uploadAttachment(file);
          const dueIso = dueVal ? new Date(dueVal).toISOString() : new Date(defaultEndOfDayLocal()).toISOString();
          const { error } = await supabase.from('daily_todo_tasks').insert({
            title,
            description: desc,
            task_scope: 'student',
            task_category: setId ? 'practice_set' : 'tutor_assignment',
            assigned_to_user_id: studentId,
            linked_practice_set_id: setId,
            attachment_url: attachmentUrl,
            due_at: dueIso,
            created_by: profile.id,
          });
          if (error) throw error;
          await supabase.from('notifications').insert({
            user_id: studentId,
            kind: 'assignment',
            title: `New Personal Task: ${title}`,
            body: formatDueLabel(dueIso, false).text,
            link: '#/student/daily-todo',
          });
          toast('Task assigned & student notified!');
          await loadAll();
        } catch (err) {
          btn.disabled = false;
          toast(err?.message || 'Failed to assign task', 'error');
        }
      };
    }

    qsa('[data-del-task]', root).forEach((b) => {
      b.onclick = async () => {
        const { error } = await supabase.from('daily_todo_tasks').delete().eq('id', b.dataset.delTask);
        if (error) return toast(error.message, 'error');
        toast('Task deleted');
        await loadAll();
      };
    });
  }

  await loadAll();
}
