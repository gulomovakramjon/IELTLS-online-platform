import { supabase } from '../lib/supabaseClient.js';
import { esc, qs, qsa, loading, pageHeader, errorCard, emptyCard, skillChip, toast } from '../lib/ui.js';
import { icon } from '../lib/icons.js';
import { neuProgressHtml } from '../lib/neu.js';
import { DRILL_MODULES } from '../lib/drillModules.js';
import { todayIsoDate, formatDueLabel } from '../lib/todo-engine.js';
import { mountTeacherDropzone, parseYouTubeId, resolveStudentMaterialLink, deleteMaterial, uploadPackageOrFile } from '../lib/course-materials.js';

function defaultEndOfDayLocal() {
  const d = new Date();
  d.setHours(23, 59, 0, 0);
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T23:59`;
}

function detectFileContentType(filename) {
  const ext = (filename.split('.').pop() || '').toLowerCase();
  if (ext === 'zip') return 'zip';
  if (ext === 'html' || ext === 'htm') return 'html';
  if (ext === 'pdf') return 'pdf';
  if (ext === 'doc' || ext === 'docx') return 'docx';
  if (['png', 'jpg', 'jpeg', 'webp'].includes(ext)) return 'image';
  return 'file';
}

export async function teacherTasksView(root, { profile }) {
  loading(root, 'tasks');
  let activeTab = 'global'; // 'global' | 'individual' | 'overview'
  let studentSearch = '';

  // Mandatory Phase 4 destination routing state for Upload New Task form
  let uploadDest = 'todo'; // 'todo' | 'skills'
  let uploadSkill = 'listening'; // 'listening' | 'reading' | 'writing' | 'speaking'
  let uploadKind = 'test'; // 'test' | 'podcast' | 'article'
  let assignScope = 'all'; // 'all' | 'specific'
  let selectedStudentIds = new Set();

  let students = [];
  let tasks = [];
  let skillMaterials = [];
  let todayCompletions = [];

  async function loadAll() {
    const today = todayIsoDate();
    const [stuRes, taskRes, compRes, matRes] = await Promise.all([
      supabase.from('profiles').select('id,full_name,email,exam_type').eq('role', 'student').order('full_name'),
      supabase.from('daily_todo_tasks').select('*').order('created_at', { ascending: false }),
      supabase.from('daily_todo_completions').select('*').eq('task_date', today),
      supabase.from('course_materials').select('*').order('created_at', { ascending: false }).limit(50),
    ]);
    if (stuRes.error || taskRes.error) {
      root.innerHTML = errorCard(stuRes.error || taskRes.error);
      return;
    }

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
    skillMaterials = matRes.error ? [] : (matRes.data || []);
    todayCompletions = compRes.data || [];
    draw();
  }

  async function uploadAttachment(file) {
    if (!file) return null;
    const path = `tasks/${crypto.randomUUID()}_${file.name.replace(/[^a-zA-Z0-9._-]+/g, '_')}`;
    const { error } = await supabase.storage.from('course-assets').upload(path, file, { upsert: true });
    if (error) throw error;
    const { data } = supabase.storage.from('course-assets').getPublicUrl(path);
    return { path, url: data?.publicUrl || null };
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

    const kindOptions = uploadSkill === 'listening'
      ? [['test', 'Test / Practice Set'], ['podcast', 'Podcast']]
      : uploadSkill === 'reading'
        ? [['test', 'Test / Practice Set'], ['article', 'Article']]
        : null;

    if (uploadSkill === 'listening' && !['test', 'podcast'].includes(uploadKind)) uploadKind = 'test';
    if (uploadSkill === 'reading' && !['test', 'article'].includes(uploadKind)) uploadKind = 'test';
    if (!kindOptions) uploadKind = 'test';

    root.innerHTML = `
      <div class="mx-auto max-w-6xl space-y-6">
        ${pageHeader('Staff Task Hub', 'Publish Daily Tasks or route content directly to Listening (Tests/Podcasts), Reading (Tests/Articles), Writing, and Speaking.')}

        <!-- 3 Staff Tabs -->
        <div class="bp-enter neu-inset grid grid-cols-3 gap-1 rounded-2xl p-1 sm:inline-flex" role="tablist">
          <button type="button" data-st-tab="global" class="rounded-xl px-4 py-2 text-xs font-semibold cursor-pointer ${activeTab === 'global' ? 'neu-lime-pill' : 'text-[var(--bp-ink-secondary)]'}">
            Upload New Task (${globalTasks.length + skillMaterials.length})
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
            <!-- Upload New Task Form with Mandatory Phase 4 Destination Routing -->
            <form id="global-task-form" class="neu-raised space-y-4 rounded-[24px] p-5 sm:p-6">
              <div class="flex flex-wrap items-center justify-between gap-2">
                <h2 class="font-display text-xl font-bold uppercase text-[var(--bp-ink-primary)]">Upload New Task</h2>
                <span class="chip neu-inset-sm font-mono text-[10px] uppercase text-[var(--bp-lime-start)]">Step 1: Choose Destination</span>
              </div>

              <!-- Mandatory Two-Option Destination Selector -->
              <div class="neu-inset space-y-3 rounded-2xl p-4">
                <span class="label">Destination Section *</span>
                <div class="grid grid-cols-1 gap-2.5 sm:grid-cols-2" role="radiogroup" aria-label="Task destination">
                  <button type="button" data-up-dest="todo"
                    class="rounded-2xl px-4 py-3 text-left transition-all cursor-pointer ${uploadDest === 'todo' ? 'neu-lime-pill' : 'neu-raised-sm text-[var(--bp-ink-secondary)]'}">
                    <span class="block text-sm font-bold">Option A — Daily Tasks</span>
                    <span class="mt-0.5 block font-mono text-[11px] opacity-80">Appears in students' Daily To-Do &amp; Practice queue</span>
                  </button>
                  <button type="button" data-up-dest="skills"
                    class="rounded-2xl px-4 py-3 text-left transition-all cursor-pointer ${uploadDest === 'skills' ? 'neu-lime-pill' : 'neu-raised-sm text-[var(--bp-ink-secondary)]'}">
                    <span class="block text-sm font-bold">Option B — One of the 4 IELTS Skills</span>
                    <span class="mt-0.5 block font-mono text-[11px] opacity-80">Routes directly to Listening, Reading, Writing, or Speaking</span>
                  </button>
                </div>

                ${uploadDest === 'skills' ? `
                  <div class="grid grid-cols-1 gap-3 pt-2 sm:grid-cols-2">
                    <div>
                      <label class="label" for="gt-skill">IELTS Skill Section *</label>
                      <select id="gt-skill" class="input text-sm">
                        <option value="listening" ${uploadSkill === 'listening' ? 'selected' : ''}>Listening</option>
                        <option value="reading" ${uploadSkill === 'reading' ? 'selected' : ''}>Reading</option>
                        <option value="writing" ${uploadSkill === 'writing' ? 'selected' : ''}>Writing</option>
                        <option value="speaking" ${uploadSkill === 'speaking' ? 'selected' : ''}>Speaking</option>
                      </select>
                    </div>
                    ${kindOptions ? `
                      <div>
                        <span class="label">${uploadSkill === 'listening' ? 'Listening Content Type *' : 'Reading Content Type *'}</span>
                        <div class="grid grid-cols-2 gap-2">
                          ${kindOptions.map(([k, lbl]) => `
                            <button type="button" data-up-kind="${k}"
                              class="rounded-xl py-2.5 text-xs font-bold cursor-pointer ${uploadKind === k ? 'neu-lime-pill' : 'neu-raised-sm text-[var(--bp-ink-secondary)]'}">
                              ${lbl}
                            </button>`).join('')}
                        </div>
                      </div>` : ''}
                  </div>` : ''}
              </div>

              <!-- Recipient Targeting (Required): All Students OR Specific Student(s) -->
              <div class="neu-inset space-y-3 rounded-2xl p-4">
                <span class="label">Recipient Targeting *</span>
                <div class="grid grid-cols-2 gap-2" role="radiogroup" aria-label="Target students">
                  <button type="button" data-up-scope="all"
                    class="rounded-xl py-2 text-xs font-bold cursor-pointer ${assignScope === 'all' ? 'neu-lime-pill' : 'neu-raised-sm text-[var(--bp-ink-secondary)]'}">
                    Whole Group / All Students (${students.length})
                  </button>
                  <button type="button" data-up-scope="specific"
                    class="rounded-xl py-2 text-xs font-bold cursor-pointer ${assignScope === 'specific' ? 'neu-lime-pill' : 'neu-raised-sm text-[var(--bp-ink-secondary)]'}">
                    Specific Student(s) ${selectedStudentIds.size ? `(${selectedStudentIds.size})` : ''}
                  </button>
                </div>
                ${assignScope === 'specific' ? `
                  <div class="space-y-2 pt-1">
                    <input id="gt-stu-search" type="search" class="input py-1.5 text-xs" placeholder="Search students to select…">
                    <div id="gt-stu-list" class="max-h-40 space-y-1 overflow-y-auto rounded-xl bg-[var(--bp-surface)] p-2 text-xs">
                      ${students.length ? students.map((s) => `
                        <label data-gt-stu-row="${esc((s.full_name || 'Student').toLowerCase())}" class="flex cursor-pointer items-center gap-2.5 rounded-lg px-2 py-1.5 hover:bg-[var(--bp-bg)]">
                          <input type="checkbox" value="${s.id}" class="gt-stu-cb accent-[#84cc16]" ${selectedStudentIds.has(s.id) ? 'checked' : ''}>
                          <span class="font-medium text-[var(--bp-ink-primary)]">${esc(s.full_name || 'Student')}</span>
                          ${s.email ? `<span class="ml-auto truncate font-mono text-[10px] text-[var(--bp-ink-muted)]">${esc(s.email)}</span>` : ''}
                        </label>`).join('')
                        : `<p class="py-2 text-center text-[var(--bp-ink-muted)]">No students registered yet.</p>`}
                    </div>
                  </div>` : ''}
              </div>

              <div class="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label class="label" for="gt-title">Title *</label>
                  <input id="gt-title" class="input text-sm" placeholder="${uploadDest === 'skills' && uploadKind === 'podcast' ? 'e.g. BBC 6-Minute English — Urban Futures' : uploadDest === 'skills' && uploadKind === 'article' ? 'e.g. Economist Reading: Climate Economics' : 'e.g. Complete Reading Passage 2 & Shadow Audio'}" required>
                </div>
                <div>
                  <label class="label" for="gt-due">Due Date &amp; Time (Defaults to Today 23:59)</label>
                  <input id="gt-due" type="datetime-local" class="input font-mono text-xs" value="${defaultEndOfDayLocal()}">
                </div>

                <div>
                  <label class="label" for="gt-link">External Link or YouTube URL (optional)</label>
                  <input id="gt-link" type="url" class="input text-xs" placeholder="https://... (article, resource, or YouTube URL)">
                </div>
                <div>
                  <label class="label" for="gt-file">Upload File: .zip (Practice Test), .html, .pdf, .docx, Image</label>
                  <input id="gt-file" type="file" accept=".zip,.html,.htm,.pdf,.doc,.docx,.png,.jpg,.jpeg,.webp" class="input py-1.5 text-xs">
                </div>

                ${uploadDest === 'todo' ? `
                  <div class="sm:col-span-2">
                    <label class="label" for="gt-set">Link Built-in Practice Set (optional — enables auto-check)</label>
                    <select id="gt-set" class="input text-sm">
                      <option value="">None</option>
                      ${DRILL_MODULES.map((m) => `<option value="${esc(m.id)}">${esc(m.title)}</option>`).join('')}
                    </select>
                  </div>
                ` : ''}
              </div>

              <div>
                <label class="label" for="gt-desc">Instructions / Notes (optional)</label>
                <textarea id="gt-desc" class="input text-xs" rows="2" placeholder="Add brief instructions or focus points for students…"></textarea>
              </div>

              <div class="flex flex-wrap items-center justify-between gap-2 pt-1">
                <span class="font-mono text-[11px] text-[var(--bp-ink-muted)]">
                  Target: ${uploadDest === 'todo'
                    ? 'Daily Tasks'
                    : `${uploadSkill.charAt(0).toUpperCase() + uploadSkill.slice(1)} → ${uploadKind === 'podcast' ? 'Podcasts' : uploadKind === 'article' ? 'Articles' : 'Tests / Practice'}`}
                </span>
                <button type="submit" id="gt-submit" class="btn btn-primary px-5 py-2.5 text-xs">
                  ${assignScope === 'all' ? `Publish to All Students (${students.length})` : `Publish to Selected (${selectedStudentIds.size})`}
                </button>
              </div>
            </form>

            <!-- Drag-and-Drop .zip / .html / YouTube Publisher (also includes mandatory Destination Selector) -->
            <div id="staff-dropzone-todo"></div>

            <!-- Published Skill Content (Listening Tests/Podcasts, Reading Tests/Articles, Writing, Speaking) -->
            <section class="neu-raised space-y-3 rounded-[24px] p-5 sm:p-6">
              <h3 class="font-display text-lg font-bold uppercase text-[var(--bp-ink-secondary)]">Published Skill Materials &amp; Podcasts / Articles (${skillMaterials.length})</h3>
              ${skillMaterials.length ? `<ul class="space-y-2.5">${skillMaterials.map((m) => {
                const kindLbl = m.content_kind === 'podcast' ? 'Podcast' : m.content_kind === 'article' ? 'Article' : 'Test / Practice';
                return `<li class="neu-inset-sm flex flex-wrap items-center justify-between gap-3 rounded-2xl px-4 py-3">
                  <div class="min-w-0 flex-1 space-y-1">
                    <div class="flex flex-wrap items-center gap-1.5">
                      ${m.section === 'todo' ? '<span class="chip neu-raised-sm font-mono text-[10px]">Daily Tasks</span>' : skillChip(m.module || 'listening')}
                      <span class="chip neu-raised-sm font-mono text-[10px] text-[var(--bp-lime-start)]">${esc(kindLbl)}</span>
                    </div>
                    <p class="font-semibold text-[var(--bp-ink-primary)]">${esc(m.title)}</p>
                  </div>
                  <button type="button" data-del-mat="${m.id}" class="neu-raised-sm grid h-9 w-9 place-items-center rounded-xl text-[var(--bp-danger)] cursor-pointer" title="Delete material">${icon('trash', 'h-4 w-4')}</button>
                </li>`;
              }).join('')}</ul>` : emptyCard('No skill materials published yet.')}
            </section>

            <!-- Active Global Daily Tasks List -->
            <section class="neu-raised space-y-3 rounded-[24px] p-5 sm:p-6">
              <h3 class="font-display text-lg font-bold uppercase text-[var(--bp-ink-secondary)]">Active Global Daily Tasks (${globalTasks.length})</h3>
              ${globalTasks.length ? `<ul class="space-y-2.5">${globalTasks.map((t) => {
                const due = formatDueLabel(t.due_at, false);
                return `<li class="neu-inset-sm flex flex-wrap items-center justify-between gap-3 rounded-2xl px-4 py-3">
                  <div class="min-w-0 flex-1">
                    <p class="font-semibold text-[var(--bp-ink-primary)]">${esc(t.title)}</p>
                    <p class="mt-0.5 font-mono text-[11px] text-[var(--bp-ink-muted)]">${esc(due.text)}${t.linked_practice_set_id ? ` · Practice Set: ${esc(t.linked_practice_set_id)}` : ''}</p>
                  </div>
                  <button type="button" data-del-task="${t.id}" class="neu-raised-sm grid h-9 w-9 place-items-center rounded-xl text-[var(--bp-danger)] cursor-pointer" title="Delete task">${icon('trash', 'h-4 w-4')}</button>
                </li>`;
              }).join('')}</ul>` : emptyCard('No global daily tasks yet.')}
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
      mountTeacherDropzone(qs('#staff-dropzone-todo', root), { section: uploadDest, profile, onPublished: loadAll });

      qsa('[data-up-dest]', root).forEach((b) => {
        b.onclick = () => { uploadDest = b.dataset.upDest; draw(); };
      });
      qsa('[data-up-scope]', root).forEach((b) => {
        b.onclick = () => { assignScope = b.dataset.upScope; draw(); };
      });
      qs('#gt-stu-search', root)?.addEventListener('input', (e) => {
        const q2 = e.target.value.trim().toLowerCase();
        qsa('[data-gt-stu-row]', root).forEach((row) => {
          row.classList.toggle('hidden', q2 && !row.dataset.gtStuRow.includes(q2));
        });
      });
      qsa('.gt-stu-cb', root).forEach((cb) => {
        cb.onchange = () => {
          if (cb.checked) selectedStudentIds.add(cb.value);
          else selectedStudentIds.delete(cb.value);
          const submitBtn = qs('#gt-submit', root);
          if (submitBtn && assignScope === 'specific') {
            submitBtn.textContent = `Publish to Selected (${selectedStudentIds.size})`;
          }
        };
      });
      qs('#gt-skill', root)?.addEventListener('change', (e) => {
        uploadSkill = e.target.value;
        uploadKind = 'test';
        draw();
      });
      qsa('[data-up-kind]', root).forEach((b) => {
        b.onclick = () => { uploadKind = b.dataset.upKind; draw(); };
      });

      qs('#global-task-form', root).onsubmit = async (e) => {
        e.preventDefault();
        const title = qs('#gt-title', root).value.trim();
        const dueVal = qs('#gt-due', root).value;
        const desc = qs('#gt-desc', root).value.trim() || null;
        const file = qs('#gt-file', root)?.files?.[0] || null;
        const linkUrl = qs('#gt-link', root)?.value?.trim() || '';
        if (!title) return;

        const targetIds = assignScope === 'all' ? students.map((s) => s.id) : [...selectedStudentIds];
        if (assignScope === 'specific' && !targetIds.length) {
          return toast('Select at least one student or switch to Whole Group.', 'error');
        }
        if (linkUrl && !/^https?:\/\/.+/i.test(linkUrl)) {
          return toast('Please enter a valid https:// URL.', 'error');
        }

        const btn = qs('#gt-submit', root);
        btn.disabled = true;

        try {
          const dueIso = dueVal ? new Date(dueVal).toISOString() : new Date(defaultEndOfDayLocal()).toISOString();
          const videoId = linkUrl ? parseYouTubeId(linkUrl) : null;
          const isInteractivePkg = file && /\.(zip|html?)$/i.test(file.name);

          // Route to course_materials whenever Destination = 4 IELTS Skills OR when a .zip/.html/link material is attached
          if (uploadDest === 'skills' || isInteractivePkg || linkUrl) {
            let contentType = videoId ? 'youtube' : linkUrl ? 'link' : 'file';
            let storagePath = null;
            let entryUrl = linkUrl || null;

            if (file) {
              btn.textContent = file.name.endsWith('.zip') ? 'Unpacking ZIP…' : 'Uploading…';
              const pkg = await uploadPackageOrFile({ file, onProgress: () => {} });
              contentType = pkg.contentType;
              storagePath = pkg.storagePath;
              entryUrl = pkg.entryUrl;
            }

            const payload = {
              title,
              section: uploadDest,
              module: uploadDest === 'skills' ? uploadSkill : 'general',
              content_type: contentType,
              content_kind: uploadDest === 'skills' ? uploadKind : 'test',
              storage_path: storagePath,
              entry_url: entryUrl,
              youtube_video_id: videoId,
              notes: desc,
              assigned_to_all: assignScope === 'all',
              assigned_student_ids: assignScope === 'all' ? [] : targetIds,
              due_at: dueIso,
              created_by: profile.id,
            };
            let { error: matErr } = await supabase.from('course_materials').insert(payload);
            if (matErr && /content_kind/i.test(matErr.message || '')) {
              delete payload.content_kind;
              ({ error: matErr } = await supabase.from('course_materials').insert(payload));
            }
            if (matErr) throw matErr;

            if (targetIds.length) {
              const link = resolveStudentMaterialLink(uploadDest, payload.module, payload.content_kind);
              const kindName = uploadDest === 'todo'
                ? 'Daily Task'
                : uploadKind === 'podcast'
                  ? 'Listening Podcast'
                  : uploadKind === 'article'
                    ? 'Reading Article'
                    : `${uploadSkill.charAt(0).toUpperCase() + uploadSkill.slice(1)} Material`;
              await supabase.from('notifications').insert(
                targetIds.map((uid) => ({
                  user_id: uid,
                  kind: 'assignment',
                  title: `New ${kindName}: ${title}`,
                  body: formatDueLabel(dueIso, false).text,
                  link,
                }))
              );
            }
            toast(`Published "${title}"!`);
          } else {
            // Standard Daily To-Do task (global or per selected student)
            const uploaded = await uploadAttachment(file);
            const setId = qs('#gt-set', root)?.value || null;
            if (assignScope === 'all') {
              const { error } = await supabase.from('daily_todo_tasks').insert({
                title,
                description: desc,
                task_scope: 'global',
                task_category: setId ? 'practice_set' : 'tutor_assignment',
                linked_practice_set_id: setId,
                attachment_url: uploaded?.url || null,
                due_at: dueIso,
                created_by: profile.id,
              });
              if (error) throw error;
            } else {
              const rows = targetIds.map((uid) => ({
                title,
                description: desc,
                task_scope: 'student',
                task_category: setId ? 'practice_set' : 'tutor_assignment',
                assigned_to_user_id: uid,
                linked_practice_set_id: setId,
                attachment_url: uploaded?.url || null,
                due_at: dueIso,
                created_by: profile.id,
              }));
              const { error } = await supabase.from('daily_todo_tasks').insert(rows);
              if (error) throw error;
            }
            if (targetIds.length) {
              const dueLbl = formatDueLabel(dueIso, false).text;
              await supabase.from('notifications').insert(
                targetIds.map((uid) => ({
                  user_id: uid,
                  kind: 'assignment',
                  title: `New Daily Task: ${title}`,
                  body: dueLbl,
                  link: '#/student/daily-todo',
                }))
              );
            }
            toast('Daily task published!');
          }
          selectedStudentIds.clear();
          await loadAll();
        } catch (err) {
          btn.disabled = false;
          toast(err?.message || 'Failed to publish task', 'error');
        }
      };

      qsa('[data-del-mat]', root).forEach((b) => {
        b.onclick = async () => {
          const { error } = await deleteMaterial(b.dataset.delMat);
          if (error) return toast(error.message, 'error');
          toast('Material removed');
          await loadAll();
        };
      });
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
          const uploaded = await uploadAttachment(file);
          const dueIso = dueVal ? new Date(dueVal).toISOString() : new Date(defaultEndOfDayLocal()).toISOString();
          const { error } = await supabase.from('daily_todo_tasks').insert({
            title,
            description: desc,
            task_scope: 'student',
            task_category: setId ? 'practice_set' : 'tutor_assignment',
            assigned_to_user_id: studentId,
            linked_practice_set_id: setId,
            attachment_url: uploaded?.url || null,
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
