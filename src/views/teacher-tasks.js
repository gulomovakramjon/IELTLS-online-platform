import { supabase } from '../lib/supabaseClient.js';
import { esc, qs, qsa, loading, pageHeader, errorCard, emptyCard, skillChip, toast } from '../lib/ui.js';
import { icon } from '../lib/icons.js';
import { neuProgressHtml } from '../lib/neu.js';
import { DRILL_MODULES } from '../lib/drillModules.js';
import { todayIsoDate, formatDueLabel } from '../lib/todo-engine.js';
import {
  parseYouTubeId,
  resolveStudentMaterialLink,
  deleteMaterial,
  uploadPackageOrFile,
  detectContentType,
  isSupportedUploadFile,
} from '../lib/course-materials.js';

function defaultEndOfDayLocal() {
  const d = new Date();
  d.setHours(23, 59, 0, 0);
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T23:59`;
}

function fmtBytes(bytes) {
  if (!bytes) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function friendlyFileBadge(file) {
  const ct = detectContentType(file);
  if (ct === 'zip') return 'ZIP Practice Test';
  if (ct === 'html') return 'Interactive HTML';
  if (ct === 'pdf') return 'PDF Document';
  if (ct === 'docx') return 'Word Document';
  if (ct === 'image') return 'Image';
  return 'File Attachment';
}

export async function teacherTasksView(root, { profile }) {
  loading(root, 'tasks');
  let activeTab = 'upload'; // 'upload' | 'overview'

  // Persistent form state so toggling Destination / Skill / Students NEVER wipes the attached file or fields
  let uploadDest = 'todo'; // 'todo' | 'skills'
  let uploadSkill = 'listening'; // 'listening' | 'reading' | 'writing' | 'speaking'
  let uploadKind = 'test'; // 'test' | 'podcast' | 'article'
  let assignScope = 'all'; // 'all' | 'specific'
  let selectedStudentIds = new Set();
  let selectedFile = null;
  let draftTitle = '';
  let draftDue = defaultEndOfDayLocal();
  let draftLink = '';
  let draftDesc = '';
  let draftSet = '';

  let students = [];
  let tasks = [];
  let skillMaterials = [];
  let todayCompletions = [];

  function snapshotDraftFromDom() {
    const tEl = qs('#gt-title', root);
    const dEl = qs('#gt-due', root);
    const lEl = qs('#gt-link', root);
    const nEl = qs('#gt-desc', root);
    const sEl = qs('#gt-set', root);
    if (tEl) draftTitle = tEl.value;
    if (dEl) draftDue = dEl.value;
    if (lEl) draftLink = lEl.value;
    if (nEl) draftDesc = nEl.value;
    if (sEl) draftSet = sEl.value;
  }

  function resetDraft() {
    selectedFile = null;
    draftTitle = '';
    draftDue = defaultEndOfDayLocal();
    draftLink = '';
    draftDesc = '';
    draftSet = '';
    selectedStudentIds.clear();
  }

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

  async function uploadSimpleAttachment(file) {
    if (!file) return null;
    const path = `tasks/${crypto.randomUUID()}_${file.name.replace(/[^a-zA-Z0-9._-]+/g, '_')}`;
    const { error } = await supabase.storage.from('course-assets').upload(path, file, { upsert: true });
    if (error) throw error;
    const { data } = supabase.storage.from('course-assets').getPublicUrl(path);
    return { path, url: data?.publicUrl || null };
  }

  function draw() {
    const studentById = new Map(students.map((s) => [s.id, s]));
    const activeDailyTasks = tasks.filter((t) => t.task_category !== 'daily_skill_reminder');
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
        ${pageHeader('Staff Task Hub', 'One unified publisher for Daily Tasks, 4 IELTS Skills, HTML handouts, External Links, and ZIP practice tests.')}

        <!-- Clean 2-Tab Control (No redundant upload tabs or duplicate boxes) -->
        <div class="bp-enter neu-inset grid grid-cols-2 gap-1 rounded-2xl p-1 sm:inline-flex" role="tablist">
          <button type="button" data-st-tab="upload" class="rounded-xl px-4 py-2 text-xs font-semibold cursor-pointer ${activeTab === 'upload' ? 'neu-lime-pill' : 'text-[var(--bp-ink-secondary)]'}">
            Upload &amp; Manage (${activeDailyTasks.length + skillMaterials.length})
          </button>
          <button type="button" data-st-tab="overview" class="rounded-xl px-4 py-2 text-xs font-semibold cursor-pointer ${activeTab === 'overview' ? 'neu-lime-pill' : 'text-[var(--bp-ink-secondary)]'}">
            Completion Overview
          </button>
        </div>

        ${activeTab === 'upload' ? `
          <div class="bp-enter bp-delay-1 space-y-6">
            <!-- SINGLE UNIFIED UPLOAD FORM -->
            <form id="global-task-form" class="neu-raised space-y-4 rounded-[24px] p-5 sm:p-6">
              <div class="flex flex-wrap items-center justify-between gap-2">
                <h2 class="font-display text-xl font-bold uppercase text-[var(--bp-ink-primary)]">Upload New Task or Material</h2>
                <span class="chip neu-inset-sm font-mono text-[10px] uppercase text-[var(--bp-lime-start)]">HTML · Links · ZIP · PDF</span>
              </div>

              <!-- Step 1: Mandatory Destination Selector -->
              <div class="neu-inset space-y-3 rounded-2xl p-4">
                <span class="label">1. Destination Section *</span>
                <div class="grid grid-cols-1 gap-2.5 sm:grid-cols-2" role="radiogroup" aria-label="Task destination">
                  <button type="button" data-up-dest="todo"
                    class="rounded-2xl px-4 py-3 text-left transition-all cursor-pointer ${uploadDest === 'todo' ? 'neu-lime-pill' : 'neu-raised-sm text-[var(--bp-ink-secondary)]'}">
                    <span class="block text-sm font-bold">Option A — Daily Tasks</span>
                    <span class="mt-0.5 block font-mono text-[11px] opacity-80">Appears in students' Daily To-Do &amp; Practice queue</span>
                  </button>
                  <button type="button" data-up-dest="skills"
                    class="rounded-2xl px-4 py-3 text-left transition-all cursor-pointer ${uploadDest === 'skills' ? 'neu-lime-pill' : 'neu-raised-sm text-[var(--bp-ink-secondary)]'}">
                    <span class="block text-sm font-bold">Option B — One of the 4 IELTS Skills</span>
                    <span class="mt-0.5 block font-mono text-[11px] opacity-80">Routes to Listening, Reading, Writing, or Speaking</span>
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

              <!-- Step 2: Recipient Targeting -->
              <div class="neu-inset space-y-3 rounded-2xl p-4">
                <span class="label">2. Assign To *</span>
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
                    <input id="gt-stu-search" type="search" class="input py-1.5 text-xs" placeholder="Search students by name or email…">
                    <div id="gt-stu-list" class="max-h-40 space-y-1 overflow-y-auto rounded-xl bg-[var(--bp-surface)] p-2 text-xs">
                      ${students.length ? students.map((s) => `
                        <label data-gt-stu-row="${esc(`${s.full_name || ''} ${s.email || ''}`.toLowerCase())}" class="flex cursor-pointer items-center gap-2.5 rounded-lg px-2 py-1.5 hover:bg-[var(--bp-bg)]">
                          <input type="checkbox" value="${s.id}" class="gt-stu-cb accent-[#84cc16]" ${selectedStudentIds.has(s.id) ? 'checked' : ''}>
                          <span class="font-medium text-[var(--bp-ink-primary)]">${esc(s.full_name || 'Student')}</span>
                          ${s.email ? `<span class="ml-auto truncate font-mono text-[10px] text-[var(--bp-ink-muted)]">${esc(s.email)}</span>` : ''}
                        </label>`).join('')
                        : `<p class="py-2 text-center text-[var(--bp-ink-muted)]">No students registered yet.</p>`}
                    </div>
                  </div>` : ''}
              </div>

              <!-- Step 3: File Drag-and-Drop / Picker + External Link (Unified, Never Wiped!) -->
              <div class="space-y-3">
                <span class="label">3. Attach File or External Link (Optional)</span>
                <div id="gt-dropzone" class="neu-inset flex cursor-pointer flex-col items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-transparent px-4 py-5 text-center transition-all hover:border-[var(--bp-lime-start)]/60">
                  ${selectedFile ? `
                    <div class="flex flex-wrap items-center justify-center gap-2.5">
                      <span class="neu-lime-pill grid h-9 w-9 place-items-center rounded-full">${icon('check', 'h-4 w-4')}</span>
                      <div class="text-left">
                        <p class="text-xs font-bold text-[var(--bp-ink-primary)]">${esc(selectedFile.name)}</p>
                        <p class="font-mono text-[10px] text-[var(--bp-lime-start)]">${esc(friendlyFileBadge(selectedFile))} · ${fmtBytes(selectedFile.size)} · Ready to publish</p>
                      </div>
                      <button type="button" id="gt-clear-file" class="neu-raised-sm ml-1 inline-flex items-center gap-1 rounded-xl px-2.5 py-1 text-[11px] font-semibold text-[var(--bp-danger)] cursor-pointer">
                        ${icon('x', 'h-3.5 w-3.5')}<span>Remove</span>
                      </button>
                    </div>
                  ` : `
                    <span class="neu-raised-sm grid h-10 w-10 place-items-center rounded-full text-[var(--bp-lime-start)]">${icon('plus', 'h-5 w-5')}</span>
                    <p class="text-xs font-semibold text-[var(--bp-ink-primary)]">
                      Drag &amp; drop <span class="font-mono text-[var(--bp-lime-start)]">.zip, .html, .pdf, .docx, audio, images</span> here or <span class="underline">click to browse</span>
                    </p>
                    <p class="font-mono text-[10px] text-[var(--bp-ink-muted)]">Max 50 MB · .zip audio/media paths automatically rewritten for instant CDI playback</p>
                  `}
                  <input id="gt-file" type="file" class="hidden">
                </div>

                <div class="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div>
                    <label class="label" for="gt-title">Title *</label>
                    <input id="gt-title" class="input text-sm" value="${esc(draftTitle)}" placeholder="${uploadDest === 'skills' && uploadKind === 'podcast' ? 'e.g. BBC 6-Minute English — Urban Futures' : uploadDest === 'skills' && uploadKind === 'article' ? 'e.g. Economist Reading: Climate Economics' : 'e.g. Listening Practice Test 1'}" required>
                  </div>
                  <div>
                    <label class="label" for="gt-due">Due Date &amp; Time</label>
                    <input id="gt-due" type="datetime-local" class="input font-mono text-xs" value="${esc(draftDue)}">
                  </div>
                  <div class="${uploadDest === 'todo' ? '' : 'sm:col-span-2'}">
                    <label class="label" for="gt-link">External Link or YouTube URL (optional)</label>
                    <input id="gt-link" type="url" class="input text-xs" value="${esc(draftLink)}" placeholder="https://... (article, resource, or YouTube URL)">
                  </div>
                  ${uploadDest === 'todo' ? `
                    <div>
                      <label class="label" for="gt-set">Link Built-in Practice Set (optional)</label>
                      <select id="gt-set" class="input text-sm">
                        <option value="">None</option>
                        ${DRILL_MODULES.map((m) => `<option value="${esc(m.id)}" ${draftSet === m.id ? 'selected' : ''}>${esc(m.title)}</option>`).join('')}
                      </select>
                    </div>
                  ` : ''}
                </div>

                <div>
                  <label class="label" for="gt-desc">Instructions / Notes (optional)</label>
                  <textarea id="gt-desc" class="input text-xs" rows="2" placeholder="Add brief instructions or focus points for students…">${esc(draftDesc)}</textarea>
                </div>
              </div>

              <!-- Live Upload Progress Bar -->
              <div id="gt-progress-wrap" class="hidden space-y-1.5">
                <div class="flex items-center justify-between font-mono text-[11px] text-[var(--bp-ink-secondary)]">
                  <span id="gt-progress-label">Preparing…</span>
                  <span id="gt-progress-pct">0%</span>
                </div>
                <div class="neu-inset h-2 w-full overflow-hidden rounded-full p-0.5">
                  <div id="gt-progress-bar" class="h-full w-0 rounded-full bg-gradient-to-r from-[var(--bp-lime-start)] to-[var(--bp-lime-end)] transition-all duration-200"></div>
                </div>
              </div>

              <div class="flex flex-wrap items-center justify-between gap-2 pt-1">
                <span class="font-mono text-[11px] text-[var(--bp-ink-muted)]">
                  Route: ${uploadDest === 'todo'
                    ? 'Daily Tasks'
                    : `${uploadSkill.charAt(0).toUpperCase() + uploadSkill.slice(1)} → ${uploadKind === 'podcast' ? 'Podcasts' : uploadKind === 'article' ? 'Articles' : 'Tests / Practice'}`}
                </span>
                <button type="submit" id="gt-submit" class="btn btn-primary px-5 py-2.5 text-xs">
                  ${assignScope === 'all' ? `Publish to All Students (${students.length})` : `Publish to Selected (${selectedStudentIds.size})`}
                </button>
              </div>
            </form>

            <!-- Published Skill Content & Interactive Materials -->
            <section class="neu-raised space-y-3 rounded-[24px] p-5 sm:p-6">
              <h3 class="font-display text-lg font-bold uppercase text-[var(--bp-ink-secondary)]">Published Materials, Links &amp; ZIP Packages (${skillMaterials.length})</h3>
              ${skillMaterials.length ? `<ul class="space-y-2.5">${skillMaterials.map((m) => {
                const kindLbl = m.content_kind === 'podcast' ? 'Podcast' : m.content_kind === 'article' ? 'Article' : m.content_type === 'zip' ? 'ZIP Test' : m.content_type === 'html' ? 'HTML' : m.content_type === 'link' ? 'Link' : 'Material';
                const scopeLbl = m.assigned_to_all !== false ? 'All Students' : `${(m.assigned_student_ids || []).length} student(s)`;
                return `<li class="neu-inset-sm flex flex-wrap items-center justify-between gap-3 rounded-2xl px-4 py-3">
                  <div class="min-w-0 flex-1 space-y-1">
                    <div class="flex flex-wrap items-center gap-1.5">
                      ${m.section === 'todo' ? '<span class="chip neu-raised-sm font-mono text-[10px]">Daily Tasks</span>' : skillChip(m.module || 'listening')}
                      <span class="chip neu-raised-sm font-mono text-[10px] text-[var(--bp-lime-start)]">${esc(kindLbl)}</span>
                      <span class="chip neu-inset-sm font-mono text-[10px] text-[var(--bp-ink-muted)]">${esc(scopeLbl)}</span>
                    </div>
                    <p class="font-semibold text-[var(--bp-ink-primary)]">${esc(m.title)}</p>
                  </div>
                  <button type="button" data-del-mat="${m.id}" class="neu-raised-sm grid h-9 w-9 place-items-center rounded-xl text-[var(--bp-danger)] cursor-pointer" title="Delete material">${icon('trash', 'h-4 w-4')}</button>
                </li>`;
              }).join('')}</ul>` : emptyCard('No published materials yet.')}
            </section>

            <!-- Active Daily To-Do Tasks (Global & Individual) -->
            <section class="neu-raised space-y-3 rounded-[24px] p-5 sm:p-6">
              <h3 class="font-display text-lg font-bold uppercase text-[var(--bp-ink-secondary)]">Active Daily Tasks (${activeDailyTasks.length})</h3>
              ${activeDailyTasks.length ? `<ul class="space-y-2.5">${activeDailyTasks.map((t) => {
                const due = formatDueLabel(t.due_at, false);
                const stu = t.assigned_to_user_id ? studentById.get(t.assigned_to_user_id) : null;
                return `<li class="neu-inset-sm flex flex-wrap items-center justify-between gap-3 rounded-2xl px-4 py-3">
                  <div class="min-w-0 flex-1">
                    <p class="font-semibold text-[var(--bp-ink-primary)]">
                      ${esc(t.title)}
                      ${stu ? `<span class="chip neu-raised-sm ml-1.5 text-[10px]">${esc(stu.full_name || 'Student')}</span>` : `<span class="chip neu-inset-sm ml-1.5 text-[10px] text-[var(--bp-ink-muted)]">All Students</span>`}
                    </p>
                    <p class="mt-0.5 font-mono text-[11px] text-[var(--bp-ink-muted)]">${esc(due.text)}${t.linked_practice_set_id ? ` · Practice Set: ${esc(t.linked_practice_set_id)}` : ''}</p>
                  </div>
                  <button type="button" data-del-task="${t.id}" class="neu-raised-sm grid h-9 w-9 place-items-center rounded-xl text-[var(--bp-danger)] cursor-pointer" title="Delete task">${icon('trash', 'h-4 w-4')}</button>
                </li>`;
              }).join('')}</ul>` : emptyCard('No daily tasks published yet.')}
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

    qsa('[data-st-tab]', root).forEach((b) => {
      b.onclick = () => { snapshotDraftFromDom(); activeTab = b.dataset.stTab; draw(); };
    });

    if (activeTab === 'upload') {
      const zone = qs('#gt-dropzone', root);
      const fileInp = qs('#gt-file', root);

      const acceptPickedFile = (file) => {
        if (!file) return;
        if (!isSupportedUploadFile(file)) {
          return toast('Unsupported file type. Allowed: .zip, .html, .pdf, .docx, images, audio/video.', 'error');
        }
        if (file.size > 50 * 1024 * 1024) {
          return toast('File exceeds 50 MB limit.', 'error');
        }
        snapshotDraftFromDom();
        selectedFile = file;
        if (!draftTitle.trim()) {
          draftTitle = file.name.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ');
        }
        toast(`Recognized ${friendlyFileBadge(file)}: ${file.name}`);
        draw();
      };

      zone.onclick = (e) => {
        if (e.target.closest('#gt-clear-file')) return;
        fileInp.click();
      };
      fileInp.onchange = (e) => {
        const f = e.target.files?.[0];
        fileInp.value = '';
        acceptPickedFile(f);
      };
      zone.ondragover = (e) => {
        e.preventDefault();
        zone.classList.add('border-[var(--bp-lime-start)]', 'bg-[var(--bp-lime-start)]/5');
      };
      zone.ondragleave = () => {
        zone.classList.remove('border-[var(--bp-lime-start)]', 'bg-[var(--bp-lime-start)]/5');
      };
      zone.ondrop = (e) => {
        e.preventDefault();
        zone.classList.remove('border-[var(--bp-lime-start)]', 'bg-[var(--bp-lime-start)]/5');
        acceptPickedFile(e.dataTransfer?.files?.[0]);
      };
      qs('#gt-clear-file', root)?.addEventListener('click', (e) => {
        e.stopPropagation();
        snapshotDraftFromDom();
        selectedFile = null;
        draw();
      });

      qsa('[data-up-dest]', root).forEach((b) => {
        b.onclick = () => { snapshotDraftFromDom(); uploadDest = b.dataset.upDest; draw(); };
      });
      qsa('[data-up-scope]', root).forEach((b) => {
        b.onclick = () => { snapshotDraftFromDom(); assignScope = b.dataset.upScope; draw(); };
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
        snapshotDraftFromDom();
        uploadSkill = e.target.value;
        uploadKind = 'test';
        draw();
      });
      qsa('[data-up-kind]', root).forEach((b) => {
        b.onclick = () => { snapshotDraftFromDom(); uploadKind = b.dataset.upKind; draw(); };
      });

      const setProgress = (pct, label) => {
        qs('#gt-progress-wrap', root)?.classList.remove('hidden');
        const bar = qs('#gt-progress-bar', root);
        const pctEl = qs('#gt-progress-pct', root);
        const lblEl = qs('#gt-progress-label', root);
        if (bar) bar.style.width = `${pct}%`;
        if (pctEl) pctEl.textContent = `${pct}%`;
        if (lblEl) lblEl.textContent = label;
      };

      qs('#global-task-form', root).onsubmit = async (e) => {
        e.preventDefault();
        snapshotDraftFromDom();
        const title = draftTitle.trim();
        const dueVal = draftDue;
        const desc = draftDesc.trim() || null;
        const file = selectedFile;
        const linkUrl = draftLink.trim();
        if (!title) return toast('Enter a title.', 'error');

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
          const fileType = file ? detectContentType(file) : null;
          const isMaterialFlow = uploadDest === 'skills' || fileType === 'zip' || fileType === 'html' || Boolean(linkUrl);

          if (isMaterialFlow) {
            let contentType = videoId ? 'youtube' : linkUrl ? 'link' : 'file';
            let storagePath = null;
            let entryUrl = linkUrl || null;

            if (file) {
              const pkg = await uploadPackageOrFile({ file, onProgress: setProgress });
              contentType = pkg.contentType;
              storagePath = pkg.storagePath;
              entryUrl = pkg.entryUrl;
            } else {
              setProgress(65, 'Saving resource link…');
            }

            setProgress(92, 'Publishing & notifying students…');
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
            setProgress(100, 'Done!');
            toast(`Published "${title}"!`);
          } else {
            setProgress(40, file ? `Uploading ${file.name}…` : 'Saving daily task…');
            const uploaded = await uploadSimpleAttachment(file);
            setProgress(85, 'Notifying students…');
            const setId = draftSet || null;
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
            setProgress(100, 'Done!');
            toast('Daily task published!');
          }

          resetDraft();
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

      qsa('[data-del-task]', root).forEach((b) => {
        b.onclick = async () => {
          const { error } = await supabase.from('daily_todo_tasks').delete().eq('id', b.dataset.delTask);
          if (error) return toast(error.message, 'error');
          toast('Task deleted');
          await loadAll();
        };
      });
    }
  }

  await loadAll();
}
