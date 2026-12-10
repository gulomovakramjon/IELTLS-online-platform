import { supabase } from '../lib/supabaseClient.js';
import { esc, qs, qsa, loading, pageHeader, errorCard, emptyCard, skillChip, toast } from '../lib/ui.js';
import { icon } from '../lib/icons.js';
import { neuProgressHtml } from '../lib/neu.js';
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

  // Ultra-minimal persistent state (never wiped on re-render)
  let sectionChoice = 'todo'; // 'todo' | 'listening' | 'reading' | 'writing' | 'speaking'
  let subKind = 'test';       // 'test' | 'podcast' | 'article'
  let fileFormatChoice = 'both'; // 'both' | 'html' | 'zip' (Reading locks to 'html')
  let assignScope = 'all';    // 'all' | 'specific'
  let selectedStudentIds = new Set();
  let selectedFile = null;
  let draftTitle = '';
  let hasDeadline = true;
  let draftDue = defaultEndOfDayLocal();
  let draftLink = '';

  let students = [];
  let tasks = [];
  let skillMaterials = [];
  let todayCompletions = [];

  function snapshotDraftFromDom() {
    const tEl = qs('#gt-title', root);
    const dEl = qs('#gt-due', root);
    const lEl = qs('#gt-link', root);
    if (tEl) draftTitle = tEl.value;
    if (dEl) draftDue = dEl.value;
    if (lEl) draftLink = lEl.value;
  }

  function resetDraft() {
    selectedFile = null;
    draftTitle = '';
    hasDeadline = true;
    draftDue = defaultEndOfDayLocal();
    draftLink = '';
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

  function draw() {
    const activeDailyTasks = tasks.filter((t) => t.task_category !== 'daily_skill_reminder');
    const nowMs = Date.now();

    if (sectionChoice === 'listening' && !['test', 'podcast'].includes(subKind)) subKind = 'test';
    if (sectionChoice === 'reading') {
      if (!['test', 'article'].includes(subKind)) subKind = 'test';
      fileFormatChoice = 'html';
    }
    if (!['listening', 'reading'].includes(sectionChoice)) subKind = 'test';

    const acceptAttr = fileFormatChoice === 'html'
      ? '.html,.htm,text/html'
      : fileFormatChoice === 'zip'
        ? '.zip,application/zip,application/x-zip-compressed'
        : '.html,.htm,text/html,.zip,application/zip,application/x-zip-compressed';
    const dropHint = fileFormatChoice === 'html'
      ? 'Drop <span class="font-mono text-[var(--bp-lime-start)]">.html</span> file or <span class="underline">Browse</span>'
      : fileFormatChoice === 'zip'
        ? 'Drop <span class="font-mono text-[var(--bp-lime-start)]">.zip</span> package (with audio/assets) or <span class="underline">Browse</span>'
        : 'Drop <span class="font-mono text-[var(--bp-lime-start)]">.html</span> or <span class="font-mono text-[var(--bp-lime-start)]">.zip</span> (with audio) or <span class="underline">Browse</span>';

    root.innerHTML = `
      <div class="mx-auto max-w-5xl space-y-6">
        ${pageHeader('Assignments', 'Publish daily tasks, deadlines, and IELTS skill materials for students.')}

        <!-- Clean 2-Tab Switch -->
        <div class="bp-enter neu-inset grid grid-cols-2 gap-1 rounded-2xl p-1 sm:inline-flex" role="tablist">
          <button type="button" data-st-tab="upload" class="rounded-xl px-4 py-2 text-xs font-semibold cursor-pointer ${activeTab === 'upload' ? 'neu-lime-pill' : 'text-[var(--bp-ink-secondary)]'}">
            Publish (${skillMaterials.length + activeDailyTasks.length})
          </button>
          <button type="button" data-st-tab="overview" class="rounded-xl px-4 py-2 text-xs font-semibold cursor-pointer ${activeTab === 'overview' ? 'neu-lime-pill' : 'text-[var(--bp-ink-secondary)]'}">
            Completion Overview
          </button>
        </div>

        ${activeTab === 'upload' ? `
          <div class="bp-enter bp-delay-1 space-y-6">
            <!-- ULTRA-CLEAN MINIMAL UPLOAD FORM (ONLY Source + Section, Deadline, Target, Publish) -->
            <form id="global-task-form" class="neu-raised space-y-5 rounded-[26px] p-5 sm:p-6">
              <!-- 1. Content Upload / Source + Section -->
              <div class="space-y-3">
                <span class="label">1. Content &amp; Section</span>

                <div id="gt-dropzone" class="neu-inset flex cursor-pointer flex-col items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-transparent px-4 py-5 text-center transition-all hover:border-[var(--bp-lime-start)]/60">
                  ${selectedFile ? `
                    <div class="flex flex-wrap items-center justify-center gap-2.5">
                      <span class="neu-lime-pill grid h-9 w-9 place-items-center rounded-full">${icon('check', 'h-4 w-4')}</span>
                      <div class="text-left">
                        <p class="text-xs font-bold text-[var(--bp-ink-primary)]">${esc(selectedFile.name)}</p>
                        <p class="font-mono text-[10px] text-[var(--bp-lime-start)]">${esc(friendlyFileBadge(selectedFile))} · ${fmtBytes(selectedFile.size)}</p>
                      </div>
                      <button type="button" id="gt-clear-file" class="neu-raised-sm ml-1 inline-flex items-center gap-1 rounded-xl px-2.5 py-1.5 text-[11px] font-semibold text-[var(--bp-danger)] cursor-pointer">
                        ${icon('x', 'h-3.5 w-3.5')}<span>Remove</span>
                      </button>
                    </div>
                  ` : `
                    <span class="neu-raised-sm grid h-10 w-10 place-items-center rounded-full text-[var(--bp-lime-start)]">${icon('plus', 'h-5 w-5')}</span>
                    <p class="text-xs font-semibold text-[var(--bp-ink-primary)]">
                      ${dropHint}
                    </p>
                  `}
                  <input id="gt-file" type="file" accept="${acceptAttr}" class="hidden">
                </div>

                <div class="grid grid-cols-1 gap-3 sm:grid-cols-3">
                  <div>
                    <label class="label" for="gt-format">File Format</label>
                    <select id="gt-format" class="input text-sm">
                      ${sectionChoice === 'reading' ? '' : `<option value="both" ${fileFormatChoice === 'both' ? 'selected' : ''}>HTML (.html) or ZIP (.zip)</option>`}
                      <option value="html" ${fileFormatChoice === 'html' ? 'selected' : ''}>HTML File (.html)</option>
                      ${sectionChoice === 'reading' ? '' : `<option value="zip" ${fileFormatChoice === 'zip' ? 'selected' : ''}>ZIP Package (.zip with audio)</option>`}
                    </select>
                  </div>
                  <div>
                    <label class="label" for="gt-link">Or Paste Link / YouTube URL</label>
                    <input id="gt-link" type="url" class="input text-xs" value="${esc(draftLink)}" placeholder="https://...">
                  </div>
                  <div>
                    <label class="label" for="gt-title">Title *</label>
                    <input id="gt-title" class="input text-sm" value="${esc(draftTitle)}" placeholder="Auto-filled from file or enter title" required>
                  </div>
                </div>

                <div class="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div>
                    <label class="label" for="gt-section">Section *</label>
                    <select id="gt-section" class="input text-sm">
                      <option value="todo" ${sectionChoice === 'todo' ? 'selected' : ''}>Daily Tasks</option>
                      <option value="listening" ${sectionChoice === 'listening' ? 'selected' : ''}>Listening</option>
                      <option value="reading" ${sectionChoice === 'reading' ? 'selected' : ''}>Reading</option>
                      <option value="writing" ${sectionChoice === 'writing' ? 'selected' : ''}>Writing</option>
                      <option value="speaking" ${sectionChoice === 'speaking' ? 'selected' : ''}>Speaking</option>
                    </select>
                  </div>
                  ${sectionChoice === 'listening' ? `
                    <div>
                      <label class="label" for="gt-kind">Listening Type</label>
                      <select id="gt-kind" class="input text-sm">
                        <option value="test" ${subKind === 'test' ? 'selected' : ''}>Practice Test</option>
                        <option value="podcast" ${subKind === 'podcast' ? 'selected' : ''}>Podcast</option>
                      </select>
                    </div>
                  ` : sectionChoice === 'reading' ? `
                    <div>
                      <label class="label" for="gt-kind">Reading Type</label>
                      <select id="gt-kind" class="input text-sm">
                        <option value="test" ${subKind === 'test' ? 'selected' : ''}>Practice Test</option>
                        <option value="article" ${subKind === 'article' ? 'selected' : ''}>Article</option>
                      </select>
                    </div>
                  ` : `
                    <!-- 2. Submission Date & Time (Optional: Set Deadline or No Deadline) -->
                    <div>
                      <div class="mb-1.5 flex items-center justify-between gap-2">
                        <label class="label !mb-0" for="gt-due">2. Submission Date &amp; Time</label>
                        <button type="button" id="gt-toggle-due" class="rounded-full px-2.5 py-0.5 font-mono text-[10px] font-bold cursor-pointer ${hasDeadline ? 'neu-lime-pill' : 'neu-inset-sm text-[var(--bp-ink-muted)]'}">
                          ${hasDeadline ? 'Deadline: On' : 'No Deadline'}
                        </button>
                      </div>
                      ${hasDeadline
                        ? `<input id="gt-due" type="datetime-local" class="input font-mono text-xs" value="${esc(draftDue)}">`
                        : `<div class="neu-inset-sm flex h-[42px] items-center rounded-xl px-3 font-mono text-xs text-[var(--bp-ink-muted)]">No due date — open access</div>`}
                    </div>
                  `}
                </div>

                ${['listening', 'reading'].includes(sectionChoice) ? `
                  <div>
                    <div class="mb-1.5 flex items-center justify-between gap-2">
                      <label class="label !mb-0" for="gt-due">2. Submission Date &amp; Time</label>
                      <button type="button" id="gt-toggle-due" class="rounded-full px-2.5 py-0.5 font-mono text-[10px] font-bold cursor-pointer ${hasDeadline ? 'neu-lime-pill' : 'neu-inset-sm text-[var(--bp-ink-muted)]'}">
                        ${hasDeadline ? 'Deadline: On' : 'No Deadline'}
                      </button>
                    </div>
                    ${hasDeadline
                      ? `<input id="gt-due" type="datetime-local" class="input font-mono text-xs" value="${esc(draftDue)}">`
                      : `<div class="neu-inset-sm flex h-[42px] items-center rounded-xl px-3 font-mono text-xs text-[var(--bp-ink-muted)]">No due date — open access</div>`}
                  </div>
                ` : ''}
              </div>

              <!-- 3. Target ("For who?") -->
              <div class="neu-inset space-y-3 rounded-2xl p-4">
                <span class="label">3. For Who? *</span>
                <div class="grid grid-cols-2 gap-2" role="radiogroup" aria-label="Target students">
                  <button type="button" data-up-scope="all"
                    class="min-h-[44px] rounded-xl py-2 text-xs font-bold cursor-pointer ${assignScope === 'all' ? 'neu-lime-pill' : 'neu-raised-sm text-[var(--bp-ink-secondary)]'}">
                    All Students (${students.length})
                  </button>
                  <button type="button" data-up-scope="specific"
                    class="min-h-[44px] rounded-xl py-2 text-xs font-bold cursor-pointer ${assignScope === 'specific' ? 'neu-lime-pill' : 'neu-raised-sm text-[var(--bp-ink-secondary)]'}">
                    Specific Student(s)${selectedStudentIds.size ? ` (${selectedStudentIds.size})` : ''}
                  </button>
                </div>
                ${assignScope === 'specific' ? `
                  <div class="space-y-2 pt-1">
                    <input id="gt-stu-search" type="search" class="input py-2 text-xs" placeholder="Search student name or email…">
                    <div id="gt-stu-list" class="max-h-44 space-y-1 overflow-y-auto rounded-xl bg-[var(--bp-surface)] p-2 text-xs">
                      ${students.length ? students.map((s) => `
                        <label data-gt-stu-row="${esc(`${s.full_name || ''} ${s.email || ''}`.toLowerCase())}" class="flex min-h-[40px] cursor-pointer items-center gap-2.5 rounded-lg px-2 py-1.5 hover:bg-[var(--bp-bg)]">
                          <input type="checkbox" value="${s.id}" class="gt-stu-cb h-4 w-4 accent-[#84cc16]" ${selectedStudentIds.has(s.id) ? 'checked' : ''}>
                          <span class="font-medium text-[var(--bp-ink-primary)]">${esc(s.full_name || 'Student')}</span>
                          ${s.email ? `<span class="ml-auto truncate font-mono text-[10px] text-[var(--bp-ink-muted)]">${esc(s.email)}</span>` : ''}
                        </label>`).join('')
                        : `<p class="py-2 text-center text-[var(--bp-ink-muted)]">No students registered yet.</p>`}
                    </div>
                  </div>` : ''}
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

              <button type="submit" id="gt-submit" class="btn btn-primary min-h-[46px] w-full py-2.5 text-sm">
                Publish
              </button>
            </form>

            <!-- Published Items List -->
            <section class="neu-raised space-y-3 rounded-[24px] p-5 sm:p-6">
              <h3 class="font-display text-lg font-bold uppercase text-[var(--bp-ink-secondary)]">Published Content (${skillMaterials.length})</h3>
              ${skillMaterials.length ? `<ul class="space-y-2.5">${skillMaterials.map((m) => {
                const kindLbl = m.content_kind === 'podcast' ? 'Podcast' : m.content_kind === 'article' ? 'Article' : m.content_type === 'zip' ? 'ZIP Test' : m.content_type === 'html' ? 'HTML' : m.content_type === 'link' ? 'Link' : 'Material';
                const scopeLbl = m.assigned_to_all !== false ? 'All Students' : `${(m.assigned_student_ids || []).length} student(s)`;
                const dueLbl = m.due_at ? formatDueLabel(m.due_at, false).text : 'No Deadline';
                return `<li class="neu-inset-sm flex flex-wrap items-center justify-between gap-3 rounded-2xl px-4 py-3">
                  <div class="min-w-0 flex-1 space-y-1">
                    <div class="flex flex-wrap items-center gap-1.5">
                      ${m.section === 'todo' ? '<span class="chip neu-raised-sm font-mono text-[10px] text-[var(--bp-amber)]">Deadlines</span>' : ''}
                      ${m.module && m.module !== 'general' ? skillChip(m.module) : '<span class="chip neu-raised-sm font-mono text-[10px]">Daily Tasks</span>'}
                      <span class="chip neu-raised-sm font-mono text-[10px] text-[var(--bp-lime-start)]">${esc(kindLbl)}</span>
                      <span class="chip neu-inset-sm font-mono text-[10px] text-[var(--bp-ink-muted)]">${esc(scopeLbl)}</span>
                      <span class="chip neu-inset-sm font-mono text-[10px] ${m.due_at ? 'text-[var(--bp-amber)]' : 'text-[var(--bp-ink-muted)]'}">${esc(dueLbl)}</span>
                    </div>
                    <p class="font-semibold text-[var(--bp-ink-primary)]">${esc(m.title)}</p>
                  </div>
                  <button type="button" data-del-mat="${m.id}" class="neu-raised-sm grid h-10 w-10 place-items-center rounded-xl text-[var(--bp-danger)] cursor-pointer" title="Delete">${icon('trash', 'h-4 w-4')}</button>
                </li>`;
              }).join('')}</ul>` : emptyCard('No published content yet.')}
            </section>
          </div>
        ` : `
          <!-- Task Completion Overview Table -->
          <section class="bp-enter bp-delay-1 neu-raised overflow-x-auto rounded-[24px] p-5 sm:p-6">
            <h2 class="mb-4 font-display text-xl font-bold uppercase text-[var(--bp-ink-primary)]">Today's Student Completion (${students.length} Students)</h2>
            <table class="w-full min-w-[560px] text-left text-sm">
              <thead class="border-b border-[var(--bp-border)] text-[11px] font-bold uppercase tracking-wider text-[var(--bp-ink-muted)]">
                <tr>
                  <th class="pb-3">Student</th>
                  <th class="pb-3">Verified</th>
                  <th class="pb-3">Pending</th>
                  <th class="pb-3">Overdue</th>
                  <th class="pb-3">Progress</th>
                </tr>
              </thead>
              <tbody class="divide-y divide-[var(--bp-border)]">
                ${students.map((s) => {
                  const applicable = tasks.filter((t) => t.task_scope === 'global' || t.assigned_to_user_id === s.id);
                  const comps = new Map(todayCompletions.filter((c) => c.student_id === s.id).map((c) => [c.task_id, c]));
                  let done = 0, pending = 0, overdue = 0;
                  applicable.forEach((t) => {
                    const c = comps.get(t.id);
                    if (c?.completed && c.verified_by === 'auto') done += 1;
                    else {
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
                      <td class="py-3 font-mono text-xs font-bold text-[var(--bp-lime-start)]">${done}/${applicable.length}</td>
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
        const ct = detectContentType(file);
        if (fileFormatChoice === 'both' && !['html', 'zip'].includes(ct)) {
          return toast('Please choose an .html or .zip file.', 'error');
        }
        if (fileFormatChoice === 'html' && ct !== 'html') {
          return toast('Please choose an .html file for HTML File format.', 'error');
        }
        if (fileFormatChoice === 'zip' && ct !== 'zip') {
          return toast('Please choose a .zip package file for ZIP Package format.', 'error');
        }
        if (!isSupportedUploadFile(file)) {
          return toast('Unsupported file type. Allowed: .html or .zip.', 'error');
        }
        if (file.size > 50 * 1024 * 1024) {
          return toast('File exceeds 50 MB limit.', 'error');
        }
        snapshotDraftFromDom();
        selectedFile = file;
        if (!draftTitle.trim()) {
          draftTitle = file.name.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ');
        }
        toast(`Ready: ${file.name} (${friendlyFileBadge(file)})`);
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

      qs('#gt-section', root)?.addEventListener('change', (e) => {
        snapshotDraftFromDom();
        sectionChoice = e.target.value;
        subKind = 'test';
        if (sectionChoice === 'reading') {
          fileFormatChoice = 'html';
          if (selectedFile && detectContentType(selectedFile) !== 'html') selectedFile = null;
        } else if (fileFormatChoice === 'html') {
          fileFormatChoice = 'both';
        }
        draw();
      });
      qs('#gt-format', root)?.addEventListener('change', (e) => {
        snapshotDraftFromDom();
        fileFormatChoice = e.target.value;
        if (selectedFile) {
          const ct = detectContentType(selectedFile);
          if (fileFormatChoice !== 'both' && ct !== fileFormatChoice) {
            selectedFile = null;
          }
        }
        draw();
      });
      qs('#gt-kind', root)?.addEventListener('change', (e) => {
        subKind = e.target.value;
      });
      qs('#gt-toggle-due', root)?.addEventListener('click', () => {
        snapshotDraftFromDom();
        hasDeadline = !hasDeadline;
        draw();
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
          const lblBtn = qs('[data-up-scope="specific"]', root);
          if (lblBtn) lblBtn.textContent = `Specific Student(s)${selectedStudentIds.size ? ` (${selectedStudentIds.size})` : ''}`;
        };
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
        const file = selectedFile;
        const linkUrl = draftLink.trim();
        if (!title) return toast('Enter a title.', 'error');
        if (!file && !linkUrl) return toast('Please attach an .html / .zip file or paste a URL first.', 'error');

        const targetIds = assignScope === 'all' ? students.map((s) => s.id) : [...selectedStudentIds];
        if (assignScope === 'specific' && !targetIds.length) {
          return toast('Select at least one student or choose All Students.', 'error');
        }
        if (linkUrl && !/^https?:\/\/.+/i.test(linkUrl)) {
          return toast('Enter a valid https:// URL.', 'error');
        }

        const btn = qs('#gt-submit', root);
        btn.disabled = true;

        try {
          const dueIso = hasDeadline
            ? (dueVal ? new Date(dueVal).toISOString() : new Date(defaultEndOfDayLocal()).toISOString())
            : null;
          const videoId = linkUrl ? parseYouTubeId(linkUrl) : null;
          // When a deadline is set, route to Daily To-Do -> Deadlines automatically;
          // otherwise keep it permanently in the chosen Skill section.
          const destSection = dueIso ? 'todo' : (sectionChoice === 'todo' ? 'todo' : 'skills');
          const mod = sectionChoice === 'todo' ? 'general' : sectionChoice;
          const finalKind = sectionChoice === 'todo' ? 'test' : subKind;

          let contentType = videoId ? 'youtube' : linkUrl ? 'link' : 'file';
          let storagePath = null;
          let entryUrl = linkUrl || null;

          if (file) {
            const pkg = await uploadPackageOrFile({ file, onProgress: setProgress });
            contentType = pkg.contentType;
            storagePath = pkg.storagePath;
            entryUrl = pkg.entryUrl;
          } else {
            setProgress(65, 'Saving…');
          }

          setProgress(92, 'Publishing & notifying students…');
          const payload = {
            title,
            section: destSection,
            module: mod,
            content_type: contentType,
            content_kind: finalKind,
            storage_path: storagePath,
            entry_url: entryUrl,
            youtube_video_id: videoId,
            notes: null,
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
            const link = resolveStudentMaterialLink(destSection, mod, finalKind);
            await supabase.from('notifications').insert(
              targetIds.map((uid) => ({
                user_id: uid,
                kind: 'assignment',
                title: `New Task: ${title}`,
                body: dueIso ? formatDueLabel(dueIso, false).text : 'Available now · No deadline',
                link,
              }))
            );
          }

          setProgress(100, 'Published!');
          toast(`Published "${title}"!`);
          resetDraft();
          await loadAll();
        } catch (err) {
          btn.disabled = false;
          toast(err?.message || 'Publish failed', 'error');
        }
      };

      qsa('[data-del-mat]', root).forEach((b) => {
        b.onclick = async () => {
          const { error } = await deleteMaterial(b.dataset.delMat);
          if (error) return toast(error.message, 'error');
          toast('Removed');
          await loadAll();
        };
      });
    }
  }

  await loadAll();
}
