import { supabase } from './supabaseClient.js';
import { esc, qs, qsa, toast } from './ui.js';
import { icon } from './icons.js';
import { skillChip } from './ui.js';
import { startPracticeSession } from './practice-tracker.js';

const BUCKET = 'course-assets';
const MAX_BYTES = 50 * 1024 * 1024; // 50 MB Supabase limit
const ALLOWED_EXT = /\.(zip|html?|pdf|docx?|pptx?|txt|rtf|png|jpe?g|webp|gif|mp3|wav|m4a|ogg|mp4|webm)$/i;
const ASSET_EXT = /\.(mp3|mp4|wav|ogg|m4a|webm|png|jpe?g|gif|webp|svg|css|js|woff2?|ttf|json)$/i;

const MIME_MAP = {
  html: 'text/plain;charset=utf-8',
  htm: 'text/plain;charset=utf-8',
  mp3: 'audio/mpeg',
  mp4: 'video/mp4',
  wav: 'audio/wav',
  ogg: 'audio/ogg',
  m4a: 'audio/mp4',
  webm: 'video/webm',
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  gif: 'image/gif',
  webp: 'image/webp',
  svg: 'image/svg+xml',
  css: 'text/css;charset=utf-8',
  js: 'application/javascript;charset=utf-8',
  json: 'application/json;charset=utf-8',
  pdf: 'application/pdf',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  doc: 'application/msword',
  woff: 'font/woff',
  woff2: 'font/woff2',
  ttf: 'font/ttf',
};

function getMime(filename) {
  const ext = (filename.split('.').pop() || '').toLowerCase();
  return MIME_MAP[ext] || 'application/octet-stream';
}

function cleanFileName(name) {
  return name.replace(/[^a-zA-Z0-9._-]+/g, '_');
}

export function detectContentType(fileOrName) {
  const name = typeof fileOrName === 'string' ? fileOrName : (fileOrName?.name || '');
  const mime = typeof fileOrName === 'object' ? (fileOrName?.type || '').toLowerCase() : '';
  const cleanName = name.trim();
  const ext = cleanName.includes('.') ? cleanName.split('.').pop().toLowerCase() : '';
  if (ext === 'zip' || mime.includes('zip')) return 'zip';
  if (ext === 'html' || ext === 'htm' || mime === 'text/html') return 'html';
  if (ext === 'pdf' || mime === 'application/pdf') return 'pdf';
  if (ext === 'doc' || ext === 'docx' || mime.includes('wordprocessingml') || mime === 'application/msword') return 'docx';
  if (['png', 'jpg', 'jpeg', 'webp', 'gif'].includes(ext) || mime.startsWith('image/')) return 'image';
  return 'file';
}

export function isSupportedUploadFile(file) {
  if (!file) return false;
  const name = (file.name || '').trim();
  const mime = (file.type || '').toLowerCase();
  if (ALLOWED_EXT.test(name)) return true;
  if (/zip|html|pdf|word|image|audio|video|text\/plain/i.test(mime)) return true;
  return false;
}

export function parseYouTubeId(url) {
  const s = (url || '').trim();
  const patterns = [
    /(?:youtube\.com\/watch\?v=|youtu\.be\/|youtube\.com\/shorts\/|youtube\.com\/embed\/)([A-Za-z0-9_-]{11})/,
    /[?&]v=([A-Za-z0-9_-]{11})/,
  ];
  for (const re of patterns) {
    const m = re.exec(s);
    if (m) return m[1];
  }
  return null;
}

async function fetchYouTubeTitle(url) {
  try {
    const res = await fetch(`https://www.youtube.com/oembed?url=${encodeURIComponent(url)}&format=json`);
    if (!res.ok) return 'Daily Listening Podcast';
    const data = await res.json();
    return data?.title || 'Daily Listening Podcast';
  } catch {
    return 'Daily Listening Podcast';
  }
}

export function formatDueBadge(dueAt, isDone = false) {
  if (!dueAt) return '';
  if (isDone) {
    return `<span class="chip neu-inset-sm font-mono text-[10px] text-[var(--bp-lime-start)]">Completed</span>`;
  }
  const diffMs = new Date(dueAt).getTime() - Date.now();
  const diffHrs = Math.round(diffMs / 3600000);
  if (diffMs < 0) {
    return `<span class="chip neu-pressed font-mono text-[10px] font-bold text-[var(--bp-danger)]">Overdue</span>`;
  }
  if (diffHrs <= 24) {
    const lbl = diffHrs <= 1 ? 'Due <1h' : `Due in ${diffHrs}h`;
    return `<span class="chip neu-pressed font-mono text-[10px] font-bold text-[var(--bp-amber)]">${lbl}</span>`;
  }
  if (diffHrs <= 48) {
    return `<span class="chip neu-inset-sm font-mono text-[10px] font-bold text-[var(--bp-amber)]">Due Tomorrow</span>`;
  }
  const days = Math.ceil(diffHrs / 24);
  return `<span class="chip neu-inset-sm font-mono text-[10px] text-[var(--bp-ink-secondary)]">Due in ${days}d</span>`;
}

export function renderUrgentDeadlineBanner(materials, submissions) {
  const now = Date.now();
  const urgent = (materials || []).filter((m) => {
    if (!m.due_at) return false;
    const st = submissions.get(m.id)?.status || 'pending';
    if (st === 'completed') return false;
    const diff = new Date(m.due_at).getTime() - now;
    return diff <= 86400000; // due within 24h or overdue
  });
  if (!urgent.length) return '';
  const first = urgent[0];
  return `
    <div class="bp-enter neu-raised flex flex-wrap items-center justify-between gap-3 rounded-[20px] border border-[var(--bp-amber)]/40 px-4 py-3 text-xs">
      <div class="flex items-center gap-2.5">
        <span class="text-[var(--bp-amber)]">${icon('clock', 'h-4 w-4')}</span>
        <span class="font-semibold text-[var(--bp-ink-primary)]">
          ${urgent.length === 1
            ? `Urgent task: "${esc(first.title)}" needs attention within 24 hours.`
            : `${urgent.length} tasks are overdue or due within 24 hours.`}
        </span>
      </div>
      <span class="font-mono text-[11px] font-bold text-[var(--bp-amber)]">${formatDueBadge(first.due_at, false)}</span>
    </div>`;
}

export async function fetchSectionMaterials(section, profile) {
  try {
    const [matRes, subRes] = await Promise.all([
      supabase
        .from('course_materials')
        .select('*')
        .eq('section', section)
        .order('created_at', { ascending: false }),
      supabase
        .from('material_submissions')
        .select('material_id,status,score,completed_at')
        .eq('student_id', profile.id),
    ]);

    if (matRes.error) {
      return { materials: [], submissions: new Map(), missingTable: matRes.error.code === '42P01' || matRes.error.code === 'PGRST205' };
    }
    const subMap = new Map();
    if (!subRes.error && Array.isArray(subRes.data)) {
      subRes.data.forEach((s) => subMap.set(s.material_id, s));
    }
    const isStaff = profile?.role === 'teacher' || profile?.role === 'admin';
    const visible = (matRes.data || []).filter((m) => {
      if (isStaff) return true;
      if (m.assigned_to_all !== false) return true;
      return Array.isArray(m.assigned_student_ids) && m.assigned_student_ids.includes(profile.id);
    });
    return { materials: visible, submissions: subMap, missingTable: false };
  } catch {
    return { materials: [], submissions: new Map(), missingTable: true };
  }
}

export async function upsertMaterialStatus(materialId, studentId, status, score = null) {
  try {
    const payload = {
      material_id: materialId,
      student_id: studentId,
      status,
      completed_at: status === 'completed' ? new Date().toISOString() : null,
      updated_at: new Date().toISOString(),
    };
    if (score != null) payload.score = score;
    const { error } = await supabase.from('material_submissions').upsert(
      payload,
      { onConflict: 'material_id,student_id' }
    );
    return { error };
  } catch (e) {
    return { error: e };
  }
}

export async function deleteMaterial(materialId) {
  try {
    const { data: row } = await supabase
      .from('course_materials')
      .select('storage_path')
      .eq('id', materialId)
      .maybeSingle();
    if (row?.storage_path) {
      try { await supabase.storage.from(BUCKET).remove([row.storage_path]); } catch { /* ignore */ }
    }
    const { error } = await supabase.from('course_materials').delete().eq('id', materialId);
    return { error };
  } catch (e) {
    return { error: e };
  }
}

function rewriteHtmlAssetRefs(html, pathMap, baseMap) {
  const resolveRef = (raw) => {
    if (!raw) return raw;
    const trimmed = raw.trim();
    if (/^(https?:|data:|blob:|mailto:|tel:|#|\/\/)/i.test(trimmed)) return raw;
    const clean = trimmed.split('?')[0].split('#')[0].replace(/^\.\//, '');
    if (pathMap.has(clean)) return pathMap.get(clean);
    const decoded = decodeURIComponent(clean);
    if (pathMap.has(decoded)) return pathMap.get(decoded);
    const base = decoded.split('/').pop();
    if (base && baseMap.has(base)) return baseMap.get(base);
    return raw;
  };

  let out = html.replace(/\b(src|href|poster)=(["'])([^"']+)\2/gi, (full, attr, q, val) => {
    const next = resolveRef(val);
    return `${attr}=${q}${next}${q}`;
  });
  out = out.replace(/url\((["']?)([^"')]+)\1\)/gi, (full, q, val) => {
    const next = resolveRef(val);
    return `url(${q}${next}${q})`;
  });
  // Also rewrite quoted asset paths/filenames inside inline <script> (e.g. AUDIO_PLAYLIST = ['audiopart1.mp3', ...])
  out = out.replace(/(["'])([^"'\r\n<>]+?\.(?:mp3|wav|ogg|m4a|aac|flac|webm|mp4|png|jpe?g|gif|webp|svg)(?:[?#][^"'\r\n<>]*)?)\1/gi, (full, q, val) => {
    const next = resolveRef(val);
    return next === val ? full : `${q}${next}${q}`;
  });
  return out;
}

export async function uploadPackageOrFile({ file, onProgress = () => {} }) {
  const packageId = crypto.randomUUID();
  const cType = detectContentType(file);

  if (cType === 'zip') {
    onProgress(10, 'Loading ZIP unpacker…');
    const { default: JSZip } = await import('https://cdn.jsdelivr.net/npm/jszip@3.10.1/+esm');
    onProgress(20, 'Extracting archive…');
    const zip = await JSZip.loadAsync(file);

    const entries = Object.values(zip.files).filter((f) => {
      if (f.dir) return false;
      const p = f.name;
      if (p.includes('__MACOSX/') || p.split('/').pop().startsWith('.')) return false;
      return true;
    });

    const htmlEntries = entries.filter((f) => /\.html?$/i.test(f.name));
    if (!htmlEntries.length) {
      throw new Error('No .html entry file found inside the .zip package.');
    }
    htmlEntries.sort((a, b) => {
      const aIdx = /(^|\/)index\.html?$/i.test(a.name) ? 0 : 1;
      const bIdx = /(^|\/)index\.html?$/i.test(b.name) ? 0 : 1;
      if (aIdx !== bIdx) return aIdx - bIdx;
      return a.name.length - b.name.length;
    });
    const mainHtmlEntry = htmlEntries[0];

    const assetEntries = entries.filter((f) => f !== mainHtmlEntry && ASSET_EXT.test(f.name));
    const pathMap = new Map();
    const baseMap = new Map();

    for (let i = 0; i < assetEntries.length; i += 1) {
      const entry = assetEntries[i];
      const baseName = entry.name.split('/').pop();
      const storagePath = `${packageId}/${i}_${cleanFileName(baseName)}`;
      onProgress(25 + Math.round(((i + 1) / Math.max(1, assetEntries.length)) * 50), `Uploading asset: ${baseName}`);
      const blob = await entry.async('blob');
      const typedBlob = new Blob([blob], { type: getMime(baseName) });
      const { error: upErr } = await supabase.storage
        .from(BUCKET)
        .upload(storagePath, typedBlob, { contentType: getMime(baseName), upsert: true });
      if (upErr) throw upErr;

      const { data: pub } = supabase.storage.from(BUCKET).getPublicUrl(storagePath);
      if (pub?.publicUrl) {
        pathMap.set(entry.name.replace(/^\.\//, ''), pub.publicUrl);
        baseMap.set(baseName, pub.publicUrl);
      }
    }

    onProgress(82, 'Rewriting audio & media URLs…');
    const rawHtml = await mainHtmlEntry.async('string');
    const rewrittenHtml = rewriteHtmlAssetRefs(rawHtml, pathMap, baseMap);

    const htmlPath = `${packageId}/index.html`;
    onProgress(90, 'Uploading interactive test package…');
    const htmlBlob = new Blob([rewrittenHtml], { type: 'text/plain;charset=utf-8' });
    const { error: htmlErr } = await supabase.storage
      .from(BUCKET)
      .upload(htmlPath, htmlBlob, { contentType: 'text/plain;charset=utf-8', upsert: true });
    if (htmlErr) throw htmlErr;

    const { data: htmlPub } = supabase.storage.from(BUCKET).getPublicUrl(htmlPath);
    return { contentType: 'zip', storagePath: htmlPath, entryUrl: htmlPub?.publicUrl || null };
  }

  // Single file upload (.html, .pdf, .docx, image)
  onProgress(40, `Uploading ${file.name}…`);
  const safeName = cleanFileName(file.name);
  const storagePath = `${packageId}/${safeName}`;
  const mime = getMime(file.name);
  const { error: upErr } = await supabase.storage
    .from(BUCKET)
    .upload(storagePath, file, { contentType: mime, upsert: true });
  if (upErr) throw upErr;

  const { data: pub } = supabase.storage.from(BUCKET).getPublicUrl(storagePath);
  onProgress(90, 'Finalizing…');
  return { contentType: cType, storagePath, entryUrl: pub?.publicUrl || null };
}

function defaultDueIso(offsetDays = 0, endOfDay = true) {
  const d = new Date();
  d.setDate(d.getDate() + offsetDays);
  if (endOfDay) d.setHours(23, 59, 0, 0);
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export function resolveStudentMaterialLink(section, mod, contentKind) {
  if (section === 'todo') return '#/student/daily-todo';
  if (mod === 'listening') return contentKind === 'podcast' ? '#/student/listening?sub=podcasts' : '#/student/listening';
  if (mod === 'reading') return contentKind === 'article' ? '#/student/reading?sub=articles' : '#/student/reading';
  if (mod === 'writing') return '#/student/writing';
  if (mod === 'speaking') return '#/student/speaking';
  return '#/student/listening';
}

async function openPublishModal({ section = 'todo', profile, file = null, externalUrl = null, youtubeUrl = null, initialTitle = '', videoId = null, onPublished }) {
  document.getElementById('bp-publish-modal')?.remove();
  const linkUrl = externalUrl || youtubeUrl || null;

  let students = [];
  try {
    const { data } = await supabase
      .from('profiles')
      .select('id,full_name,role')
      .eq('role', 'student')
      .order('full_name');
    students = (data || []).filter((s) => s.id !== profile.id);
  } catch { students = []; }

  let destSection = videoId ? 'skills' : (section === 'skills' ? 'skills' : 'todo');
  let selectedSkill = videoId ? 'listening' : (linkUrl && !videoId ? 'reading' : 'listening');
  let contentKind = videoId ? 'podcast' : (linkUrl && !videoId ? 'article' : 'test');
  const fallbackTitle = initialTitle || (file ? file.name.replace(/\.[^.]+$/, '') : videoId ? 'Listening Podcast' : 'Study Resource Link');

  const modal = document.createElement('div');
  modal.id = 'bp-publish-modal';
  modal.className = 'fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-[2px]';
  modal.innerHTML = `
    <div class="bp-enter neu-raised max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-[28px] p-5 sm:p-6" role="dialog" aria-modal="true" aria-label="Upload New Task or Material">
      <div class="flex items-start justify-between gap-3 border-b border-[var(--bp-border)] pb-3">
        <div>
          <p class="font-mono text-[10px] font-bold uppercase tracking-widest text-[var(--bp-lime-start)]">BandPilot Publisher</p>
          <h3 class="font-display text-xl font-bold uppercase text-[var(--bp-ink-primary)]">Publish &amp; Route Content</h3>
        </div>
        <button type="button" id="pm-close" class="neu-raised-sm grid h-8 w-8 place-items-center rounded-xl text-[var(--bp-ink-secondary)] cursor-pointer">${icon('x', 'h-4 w-4')}</button>
      </div>

      <form id="pm-form" class="mt-4 space-y-4">
        <!-- MANDATORY DESTINATION SELECTOR (Phase 4) -->
        <div class="neu-inset space-y-3 rounded-2xl p-3.5">
          <span class="label mb-1">Where should this appear? *</span>
          <div class="grid grid-cols-2 gap-2" role="radiogroup" aria-label="Task destination">
            <button type="button" data-pm-dest="todo"
              class="rounded-xl px-3 py-2.5 text-left text-xs font-bold transition-all cursor-pointer ${destSection === 'todo' ? 'neu-lime-pill' : 'neu-raised-sm text-[var(--bp-ink-secondary)]'}">
              <span class="block">A. Daily Tasks</span>
              <span class="mt-0.5 block font-mono text-[10px] font-normal opacity-80">To-Do &amp; Practice queue</span>
            </button>
            <button type="button" data-pm-dest="skills"
              class="rounded-xl px-3 py-2.5 text-left text-xs font-bold transition-all cursor-pointer ${destSection === 'skills' ? 'neu-lime-pill' : 'neu-raised-sm text-[var(--bp-ink-secondary)]'}">
              <span class="block">B. 4 IELTS Skills</span>
              <span class="mt-0.5 block font-mono text-[10px] font-normal opacity-80">Listening, Reading, Writing, Speaking</span>
            </button>
          </div>

          <div id="pm-skill-routing" class="${destSection === 'skills' ? '' : 'hidden'} space-y-3 pt-1">
            <div>
              <label class="label" for="pm-module">Target IELTS Skill *</label>
              <select id="pm-module" class="input text-sm">
                <option value="listening" ${selectedSkill === 'listening' ? 'selected' : ''}>Listening</option>
                <option value="reading" ${selectedSkill === 'reading' ? 'selected' : ''}>Reading</option>
                <option value="writing" ${selectedSkill === 'writing' ? 'selected' : ''}>Writing</option>
                <option value="speaking" ${selectedSkill === 'speaking' ? 'selected' : ''}>Speaking</option>
              </select>
            </div>

            <div id="pm-kind-wrap" class="${['listening', 'reading'].includes(selectedSkill) ? '' : 'hidden'}">
              <span class="label">Content Sub-Type *</span>
              <div id="pm-kind-btns" class="grid grid-cols-2 gap-2"></div>
            </div>
          </div>
        </div>

        <div>
          <label class="label" for="pm-title">Title *</label>
          <input id="pm-title" class="input text-sm" value="${esc(fallbackTitle)}" required>
        </div>

        <div>
          <label class="label" for="pm-due">Due Date &amp; Time</label>
          <input id="pm-due" type="datetime-local" class="input text-xs font-mono" value="${defaultDueIso(1, true)}">
          <div class="mt-2 flex flex-wrap gap-1.5">
            <button type="button" data-quick-due="0" class="neu-raised-sm rounded-full px-3 py-1 text-[11px] font-semibold text-[var(--bp-ink-secondary)] hover:text-[var(--bp-ink-primary)] cursor-pointer">Today 23:59</button>
            <button type="button" data-quick-due="1" class="neu-raised-sm rounded-full px-3 py-1 text-[11px] font-semibold text-[var(--bp-ink-secondary)] hover:text-[var(--bp-ink-primary)] cursor-pointer">Tomorrow</button>
            <button type="button" data-quick-due="3" class="neu-raised-sm rounded-full px-3 py-1 text-[11px] font-semibold text-[var(--bp-ink-secondary)] hover:text-[var(--bp-ink-primary)] cursor-pointer">+3 Days</button>
          </div>
        </div>

        <div>
          <label class="label" for="pm-notes">Instructions / Notes (optional)</label>
          <textarea id="pm-notes" class="input text-xs" rows="2" placeholder="Add guidance or focus points for students…"></textarea>
        </div>

        <!-- Target Students Segmented Toggle -->
        <div>
          <span class="label">Assign To</span>
          <div class="neu-inset grid grid-cols-2 gap-1 rounded-2xl p-1">
            <button type="button" data-target-mode="all" class="neu-lime-pill rounded-xl py-1.5 text-xs font-semibold cursor-pointer">All Students (${students.length})</button>
            <button type="button" data-target-mode="specific" class="rounded-xl py-1.5 text-xs font-semibold text-[var(--bp-ink-secondary)] cursor-pointer">Specific Students</button>
          </div>

          <div id="pm-student-picker" class="hidden mt-3 space-y-2">
            <input id="pm-student-search" type="search" class="input py-1.5 text-xs" placeholder="Search students by name…">
            <div id="pm-student-list" class="neu-inset max-h-40 space-y-1 overflow-y-auto rounded-2xl p-2.5 text-xs">
              ${students.length ? students.map((s) => `
                <label data-stu-name="${esc((s.full_name || 'Student').toLowerCase())}" class="flex cursor-pointer items-center gap-2.5 rounded-xl px-2 py-1.5 hover:bg-[var(--bp-surface)]">
                  <input type="checkbox" value="${s.id}" class="pm-stu-cb accent-[#84cc16]">
                  <span class="font-medium text-[var(--bp-ink-primary)]">${esc(s.full_name || 'Student')}</span>
                </label>`).join('')
                : `<p class="py-2 text-center text-[var(--bp-ink-muted)]">No students found.</p>`}
            </div>
          </div>
        </div>

        <!-- Upload Progress Indicator -->
        <div id="pm-progress-wrap" class="hidden space-y-1.5">
          <div class="flex items-center justify-between text-[11px] font-mono text-[var(--bp-ink-secondary)]">
            <span id="pm-progress-label">Preparing…</span>
            <span id="pm-progress-pct">0%</span>
          </div>
          <div class="neu-inset h-2 w-full overflow-hidden rounded-full p-0.5">
            <div id="pm-progress-bar" class="h-full w-0 rounded-full bg-gradient-to-r from-[var(--bp-lime-start)] to-[var(--bp-lime-end)] transition-all duration-200"></div>
          </div>
        </div>

        <div class="flex items-center justify-end gap-2 pt-2">
          <button type="button" id="pm-cancel" class="btn btn-secondary px-4 py-2 text-xs">Cancel</button>
          <button type="submit" id="pm-submit" class="btn btn-primary px-5 py-2 text-xs">Publish &amp; Notify</button>
        </div>
      </form>
    </div>`;
  document.body.appendChild(modal);

  let assignAll = true;
  const close = () => modal.remove();
  qs('#pm-close', modal).onclick = close;
  qs('#pm-cancel', modal).onclick = close;

  const renderKindButtons = () => {
    const wrap = qs('#pm-kind-wrap', modal);
    const box = qs('#pm-kind-btns', modal);
    if (selectedSkill === 'listening') {
      wrap.classList.remove('hidden');
      if (contentKind !== 'podcast' && contentKind !== 'test') contentKind = 'test';
      box.innerHTML = [
        ['test', 'Test / Practice Set'],
        ['podcast', 'Podcast'],
      ].map(([k, lbl]) => `
        <button type="button" data-pm-kind="${k}" class="rounded-xl py-2 text-xs font-semibold cursor-pointer ${contentKind === k ? 'neu-lime-pill' : 'neu-raised-sm text-[var(--bp-ink-secondary)]'}">${lbl}</button>
      `).join('');
    } else if (selectedSkill === 'reading') {
      wrap.classList.remove('hidden');
      if (contentKind !== 'article' && contentKind !== 'test') contentKind = 'test';
      box.innerHTML = [
        ['test', 'Test / Practice Set'],
        ['article', 'Article'],
      ].map(([k, lbl]) => `
        <button type="button" data-pm-kind="${k}" class="rounded-xl py-2 text-xs font-semibold cursor-pointer ${contentKind === k ? 'neu-lime-pill' : 'neu-raised-sm text-[var(--bp-ink-secondary)]'}">${lbl}</button>
      `).join('');
    } else {
      contentKind = 'test';
      wrap.classList.add('hidden');
      box.innerHTML = '';
    }
    qsa('[data-pm-kind]', box).forEach((kb) => {
      kb.onclick = () => { contentKind = kb.dataset.pmKind; renderKindButtons(); };
    });
  };
  renderKindButtons();

  qsa('[data-pm-dest]', modal).forEach((b) => {
    b.onclick = () => {
      destSection = b.dataset.pmDest;
      qsa('[data-pm-dest]', modal).forEach((x) => {
        const on = x.dataset.pmDest === destSection;
        x.className = `rounded-xl px-3 py-2.5 text-left text-xs font-bold transition-all cursor-pointer ${on ? 'neu-lime-pill' : 'neu-raised-sm text-[var(--bp-ink-secondary)]'}`;
      });
      qs('#pm-skill-routing', modal).classList.toggle('hidden', destSection !== 'skills');
    };
  });

  qs('#pm-module', modal).onchange = (e) => {
    selectedSkill = e.target.value;
    contentKind = 'test';
    renderKindButtons();
  };

  qsa('[data-quick-due]', modal).forEach((b) => {
    b.onclick = () => { qs('#pm-due', modal).value = defaultDueIso(Number(b.dataset.quickDue), true); };
  });

  qsa('[data-target-mode]', modal).forEach((b) => {
    b.onclick = () => {
      assignAll = b.dataset.targetMode === 'all';
      qsa('[data-target-mode]', modal).forEach((x) => {
        const on = x === b;
        x.className = `rounded-xl py-1.5 text-xs font-semibold cursor-pointer ${on ? 'neu-lime-pill' : 'text-[var(--bp-ink-secondary)]'}`;
      });
      qs('#pm-student-picker', modal).classList.toggle('hidden', assignAll);
    };
  });

  qs('#pm-student-search', modal)?.addEventListener('input', (e) => {
    const q = e.target.value.trim().toLowerCase();
    qsa('[data-stu-name]', modal).forEach((row) => {
      row.classList.toggle('hidden', q && !row.dataset.stuName.includes(q));
    });
  });

  const setProgress = (pct, label) => {
    qs('#pm-progress-wrap', modal).classList.remove('hidden');
    qs('#pm-progress-bar', modal).style.width = `${pct}%`;
    qs('#pm-progress-pct', modal).textContent = `${pct}%`;
    qs('#pm-progress-label', modal).textContent = label;
  };

  qs('#pm-form', modal).onsubmit = async (e) => {
    e.preventDefault();
    const title = qs('#pm-title', modal).value.trim();
    const mod = destSection === 'skills' ? qs('#pm-module', modal).value : 'general';
    const finalKind = destSection === 'skills' ? contentKind : 'test';
    const dueVal = qs('#pm-due', modal).value;
    const notes = qs('#pm-notes', modal).value.trim();
    if (!title) return toast('Enter a title.', 'error');

    const selectedIds = assignAll
      ? []
      : qsa('.pm-stu-cb:checked', modal).map((cb) => cb.value);

    if (!assignAll && !selectedIds.length) {
      return toast('Select at least one student or switch to All Students.', 'error');
    }

    const submitBtn = qs('#pm-submit', modal);
    submitBtn.disabled = true;

    try {
      let contentType = videoId ? 'youtube' : linkUrl ? 'link' : 'file';
      let storagePath = null;
      let entryUrl = linkUrl || null;

      if (file) {
        const uploaded = await uploadPackageOrFile({ file, onProgress: setProgress });
        contentType = uploaded.contentType;
        storagePath = uploaded.storagePath;
        entryUrl = uploaded.entryUrl;
      } else {
        setProgress(60, videoId ? 'Saving playable link…' : 'Saving resource link…');
      }

      setProgress(95, 'Creating assignment & notifying students…');
      const dueIso = dueVal ? new Date(dueVal).toISOString() : null;

      const payload = {
        title,
        section: destSection,
        module: mod,
        content_type: contentType,
        content_kind: finalKind,
        storage_path: storagePath,
        entry_url: entryUrl,
        youtube_video_id: videoId,
        notes: notes || null,
        assigned_to_all: assignAll,
        assigned_student_ids: selectedIds,
        due_at: dueIso,
        created_by: profile.id,
      };
      let { error: insErr } = await supabase.from('course_materials').insert(payload);
      if (insErr && /content_kind/i.test(insErr.message || '')) {
        delete payload.content_kind;
        ({ error: insErr } = await supabase.from('course_materials').insert(payload));
      }
      if (insErr) throw insErr;

      // Batch-insert notifications linking directly to the exact student section/sub-tab
      const notifyIds = assignAll ? students.map((s) => s.id) : selectedIds;
      if (notifyIds.length) {
        const dueText = dueIso ? `Due ${new Date(dueIso).toLocaleString([], { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })}` : 'Published by your tutor';
        const sectionLink = resolveStudentMaterialLink(destSection, mod, finalKind);
        const destLabel = destSection === 'todo'
          ? 'Daily Task'
          : finalKind === 'podcast'
            ? 'Listening Podcast'
            : finalKind === 'article'
              ? 'Reading Article'
              : `${mod.charAt(0).toUpperCase() + mod.slice(1)} Practice`;
        const notifRows = notifyIds.map((uid) => ({
          user_id: uid,
          kind: 'assignment',
          title: `New ${destLabel}: ${title}`,
          body: dueText,
          link: sectionLink,
        }));
        await supabase.from('notifications').insert(notifRows);
      }

      setProgress(100, 'Done!');
      toast(`Published "${title}"!`);
      close();
      if (typeof onPublished === 'function') await onPublished();
    } catch (err) {
      submitBtn.disabled = false;
      toast(err?.message || 'Upload failed', 'error');
    }
  };
}

export function mountTeacherDropzone(container, { section, profile, onPublished }) {
  if (!container) return;
  const isStaff = profile?.role === 'teacher' || profile?.role === 'admin';
  if (!isStaff) {
    container.innerHTML = '';
    return;
  }

  container.innerHTML = `
    <section class="bp-enter neu-raised space-y-3 rounded-[24px] p-4 sm:p-5">
      <div class="flex flex-wrap items-center justify-between gap-2">
        <div class="flex items-center gap-2">
          <span class="chip neu-lime-pill font-mono text-[10px] uppercase">Teacher Publisher</span>
          <span class="text-xs font-semibold text-[var(--bp-ink-secondary)]">Drop tests, .zip audio packages, PDFs, or paste YouTube podcasts</span>
        </div>
      </div>

      <!-- Drag & Drop Zone -->
      <div id="tdz-zone-${section}" class="neu-inset flex cursor-pointer flex-col items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-transparent px-4 py-5 text-center transition-all hover:border-[var(--bp-lime-start)]/60">
        <span class="neu-raised-sm grid h-10 w-10 place-items-center rounded-full text-[var(--bp-lime-start)]">${icon('plus', 'h-5 w-5')}</span>
        <p class="text-xs font-semibold text-[var(--bp-ink-primary)]">
          Drag &amp; drop <span class="font-mono text-[var(--bp-lime-start)]">.zip, .html, .pdf, .docx, images</span> here or <span class="underline">click to browse</span>
        </p>
        <p class="font-mono text-[10px] text-[var(--bp-ink-muted)]">Max 50 MB · .zip audio paths automatically rewritten for instant CDI playback</p>
        <input id="tdz-file-${section}" type="file" accept=".zip,.html,.htm,.pdf,.doc,.docx,.png,.jpg,.jpeg,.webp" class="hidden">
      </div>

      <!-- Compact Inline External Link / YouTube URL Bar -->
      <div class="flex flex-col gap-2 sm:flex-row">
        <input id="tdz-yt-${section}" type="url" class="input flex-1 py-2 text-xs" placeholder="Paste any Web URL (article/resource) or YouTube link (https://...)">
        <button type="button" id="tdz-yt-add-${section}" class="btn btn-secondary shrink-0 px-4 py-2 text-xs">
          ${icon('link', 'h-4 w-4 text-[var(--bp-lime-start)]')}<span>Attach Link</span>
        </button>
      </div>
    </section>`;

  const zone = qs(`#tdz-zone-${section}`, container);
  const fileInp = qs(`#tdz-file-${section}`, container);
  const ytInp = qs(`#tdz-yt-${section}`, container);
  const ytAdd = qs(`#tdz-yt-add-${section}`, container);

  const handleFile = (file) => {
    if (!file) return;
    if (!isSupportedUploadFile(file)) {
      return toast('Unsupported file type. Allowed: .zip, .html, .pdf, .docx, images, audio/video.', 'error');
    }
    if (file.size > MAX_BYTES) {
      return toast('File exceeds 50 MB limit.', 'error');
    }
    openPublishModal({ section, profile, file, onPublished });
  };

  zone.onclick = () => fileInp.click();
  fileInp.onchange = (e) => {
    const f = e.target.files?.[0];
    fileInp.value = '';
    handleFile(f);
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
    handleFile(e.dataTransfer?.files?.[0]);
  };

  ytAdd.onclick = async () => {
    const url = ytInp.value.trim();
    if (!/^https?:\/\/.+/i.test(url)) return toast('Enter a valid https:// link or YouTube URL.', 'error');
    const videoId = parseYouTubeId(url);
    ytAdd.disabled = true;
    let initialTitle = '';
    if (videoId) {
      initialTitle = await fetchYouTubeTitle(url);
    } else {
      try {
        const u = new URL(url);
        initialTitle = u.hostname.replace(/^www\./, '') + (u.pathname && u.pathname !== '/' ? ` · ${u.pathname.split('/').filter(Boolean).pop()}` : '');
      } catch { initialTitle = 'External Study Resource'; }
    }
    ytAdd.disabled = false;
    ytInp.value = '';
    openPublishModal({ section, profile, externalUrl: url, videoId, initialTitle, onPublished });
  };
}

function raw40ToBand(raw40) {
  const n = Math.max(0, Math.min(40, Math.round(Number(raw40) || 0)));
  if (n >= 39) return 9.0;
  if (n >= 37) return 8.5;
  if (n >= 35) return 8.0;
  if (n >= 33) return 7.5;
  if (n >= 30) return 7.0;
  if (n >= 27) return 6.5;
  if (n >= 23) return 6.0;
  if (n >= 19) return 5.5;
  if (n >= 15) return 5.0;
  if (n >= 13) return 4.5;
  if (n >= 10) return 4.0;
  if (n >= 8) return 3.5;
  if (n >= 6) return 3.0;
  if (n >= 4) return 2.5;
  return n > 0 ? 2.0 : 0.0;
}

function normalizeBandScore(rawData, fallbackText = '') {
  if (rawData && typeof rawData === 'object') {
    const direct = rawData.band_score ?? rawData.band;
    if (direct != null && !Number.isNaN(Number(direct))) {
      return Math.min(9, Math.max(0, Math.round(Number(direct) * 2) / 2));
    }
    if (rawData.correct != null && rawData.total != null && Number(rawData.total) > 0) {
      return raw40ToBand((Number(rawData.correct) / Number(rawData.total)) * 40);
    }
    if (rawData.score != null && !Number.isNaN(Number(rawData.score))) {
      const s = Number(rawData.score);
      if (s <= 9) return Math.min(9, Math.max(0, Math.round(s * 2) / 2));
      if (rawData.total != null && Number(rawData.total) > 0) {
        return raw40ToBand((s / Number(rawData.total)) * 40);
      }
      if (s <= 40) return raw40ToBand(s);
      return raw40ToBand((s / 100) * 40);
    }
  }
  const txt = String(fallbackText || '');
  const bandMatch = txt.match(/\bBand(?:\s*Score)?\s*[:\-–]?\s*([0-9](?:\.[05])?)\b/i);
  if (bandMatch) {
    const b = Number(bandMatch[1]);
    if (b >= 0 && b <= 9) return Math.round(b * 2) / 2;
  }
  const fracMatch = txt.match(/\b(\d{1,2})\s*\/\s*(40|20|14|13|10)\b/);
  if (fracMatch) {
    const c = Number(fracMatch[1]);
    const tot = Number(fracMatch[2]);
    if (tot > 0 && c <= tot) return raw40ToBand((c / tot) * 40);
  }
  return null;
}

function sanitizeCdiHtml(html) {
  if (!html || typeof html !== 'string') return html;
  let out = html;

  // Fix premature extra </div> closing .panels-container right before #resizer in uploaded Reading CDI HTMLs
  if (out.includes('panels-container') && out.includes('id="resizer"')) {
    out = out.replace(
      /(<\/div>\s*<\/div>\s*<\/div>)\s*<\/div>(\s*(?:<!--[\s\S]*?-->\s*)?<div\b[^>]*\bid=["']resizer["'])/i,
      '$1$2'
    );
    out = out.replace(
      /(<\/div>\s*<\/div>\s*<\/div>)\s*<\/div>(\s*<!--\s*Bottom Navigation)/i,
      '$1$2'
    );

    const layoutFixCss = `<style id="bp-cdi-layout-fix">
@media (min-width: 860px) {
  .panels-container { display: flex !important; flex-direction: row !important; align-items: stretch !important; min-height: 0 !important; overflow: hidden !important; }
  .passage-panel, .questions-panel { height: 100% !important; min-height: 0 !important; overflow-y: auto !important; }
  .resizer { flex: 0 0 10px !important; position: relative !important; cursor: col-resize !important; }
}
.matching-table td { transition: background 0.15s ease; }
.matching-table td:has(.table-radio) { position: relative; cursor: pointer; }
.matching-table td:has(.table-radio):hover { background: rgba(25, 118, 210, 0.10) !important; }
.matching-table td:has(.table-radio)::after {
  content: ''; display: inline-block; width: 15px; height: 15px; border-radius: 50%;
  border: 2px solid #94a3b8; background: transparent; vertical-align: middle; transition: all 0.15s ease;
}
.matching-table td:has(.table-radio:checked)::after {
  border-color: #1976d2; background: #1976d2; box-shadow: inset 0 0 0 3px #ffffff;
}
.bottom-nav { overflow-x: auto !important; scrollbar-width: thin; }
</style>`;

    if (/<\/head>/i.test(out)) {
      out = out.replace(/<\/head>/i, `${layoutFixCss}\n</head>`);
    } else {
      out = layoutFixCss + out;
    }
  }
  return out;
}

export async function openContentViewerModal(material, { status = 'pending', profile = null, onStatusChange } = {}) {
  document.getElementById('bp-content-viewer')?.remove();

  const stopPractice = profile ? startPracticeSession(profile) : () => {};

  const modal = document.createElement('div');
  modal.id = 'bp-content-viewer';
  modal.className = 'fixed inset-0 z-50 flex h-[100dvh] flex-col bg-[var(--bp-surface-base)] text-[var(--bp-ink-primary)]';

  let curDone = status === 'completed';
  const deadlineBadge = material.section === 'todo' ? formatDueBadge(material.due_at, curDone) : '';
  let activeIframe = null;

  modal.innerHTML = `
    <!-- Slim Non-Intrusive BandPilot Runner Bar -->
    <header class="flex min-h-[56px] shrink-0 items-center justify-between gap-3 border-b border-[var(--bp-border)] bg-[var(--bp-surface)] px-4 pt-[env(safe-area-inset-top)]">
      <div class="flex min-w-0 items-center gap-3">
        <button type="button" id="cv-back" class="neu-raised-sm inline-flex h-10 items-center gap-1.5 rounded-xl px-3 text-xs font-semibold text-[var(--bp-ink-primary)] cursor-pointer">
          ${icon('arrowLeft', 'h-4 w-4')}<span>Back</span>
        </button>
        <h2 class="truncate font-display text-base font-bold uppercase text-[var(--bp-ink-primary)]">${esc(material.title)}</h2>
      </div>

      <div class="flex shrink-0 items-center gap-2">
        ${deadlineBadge}
        <button type="button" id="cv-complete" class="btn ${curDone ? 'neu-pressed text-[var(--bp-lime-start)]' : 'btn-primary'} px-3.5 py-2 text-xs">
          ${icon('check', 'h-3.5 w-3.5')}<span>${curDone ? 'Completed' : 'Finish & Submit'}</span>
        </button>
      </div>
    </header>

    <div id="cv-body" class="relative flex-1 overflow-auto bg-[var(--bp-surface-base)]">
      <div class="flex h-full items-center justify-center p-8 text-sm text-[var(--bp-ink-muted)]">Loading content…</div>
    </div>`;
  document.body.appendChild(modal);

  // Mark as in_progress automatically when student opens a pending material
  if (status === 'pending' && typeof onStatusChange === 'function') {
    onStatusChange('in_progress', null);
  }

  // Listen for interactive HTML / ZIP test submission results via postMessage
  const onIframeMsg = async (ev) => {
    const d = ev?.data;
    if (!d || typeof d !== 'object') return;
    if (d.type === 'ielts-embedded-result' || d.type === 'bandpilot-result' || d.type === 'test-complete') {
      const bandVal = normalizeBandScore(d);
      curDone = true;
      if (typeof onStatusChange === 'function') {
        await onStatusChange('completed', bandVal);
      }
      const btn = qs('#cv-complete', modal);
      if (btn) {
        btn.className = 'btn neu-pressed text-[var(--bp-lime-start)] px-3.5 py-2 text-xs';
        btn.querySelector('span').textContent = bandVal != null ? `Band ${bandVal.toFixed(1)}` : 'Completed';
      }
      toast(bandVal != null ? `Saved! Band ${bandVal.toFixed(1)} synced to ranking.` : 'Activity completed!');
    }
  };
  window.addEventListener('message', onIframeMsg);

  const closeViewer = () => {
    window.removeEventListener('message', onIframeMsg);
    stopPractice();
    modal.remove();
  };

  qs('#cv-back', modal).onclick = closeViewer;
  qs('#cv-complete', modal).onclick = async (e) => {
    if (curDone) return;
    let detectedBand = null;
    try {
      const docText = activeIframe?.contentDocument?.body?.innerText || '';
      detectedBand = normalizeBandScore(null, docText);
    } catch { /* cross-origin iframe */ }
    curDone = true;
    if (typeof onStatusChange === 'function') {
      await onStatusChange('completed', detectedBand);
    }
    const btn = e.currentTarget;
    btn.className = 'btn neu-pressed text-[var(--bp-lime-start)] px-3.5 py-2 text-xs';
    btn.querySelector('span').textContent = detectedBand != null ? `Band ${detectedBand.toFixed(1)}` : 'Completed';
    toast(detectedBand != null ? `Submitted! Band ${detectedBand.toFixed(1)} synced to ranking.` : 'Submitted & saved!');
  };

  const body = qs('#cv-body', modal);
  const cType = material.content_type;

  if (cType === 'zip' || cType === 'html') {
    try {
      let htmlText = '';
      if (material.entry_url) {
        const res = await fetch(material.entry_url);
        if (!res.ok) throw new Error(`Failed to fetch test (${res.status})`);
        htmlText = await res.text();
      } else if (material.storage_path) {
        const { data, error } = await supabase.storage.from(BUCKET).download(material.storage_path);
        if (error) throw error;
        htmlText = await data.text();
      } else {
        throw new Error('Missing HTML package path.');
      }

      // Render untouched HTML natively inside sandboxed srcdoc iframe (zero CSS/DOM interference)
      const iframe = document.createElement('iframe');
      activeIframe = iframe;
      iframe.className = 'h-full w-full border-0 bg-white';
      iframe.setAttribute('sandbox', 'allow-scripts allow-same-origin allow-forms allow-modals allow-popups');
      iframe.setAttribute('allow', 'autoplay');
      iframe.title = material.title;
      iframe.srcdoc = sanitizeCdiHtml(htmlText);
      body.innerHTML = '';
      body.appendChild(iframe);
    } catch (err) {
      body.innerHTML = `<div class="mx-auto max-w-md p-8 text-center"><p class="text-sm font-semibold text-[var(--bp-danger)]">${esc(err?.message || 'Could not load HTML test.')}</p></div>`;
    }
    return;
  }

  if (cType === 'youtube' && material.youtube_video_id) {
    body.innerHTML = `
      <div class="mx-auto max-w-4xl space-y-4 p-4 sm:p-8">
        <div class="neu-raised overflow-hidden rounded-[24px] p-2">
          <div class="aspect-video w-full overflow-hidden rounded-2xl">
            <iframe class="h-full w-full border-0"
              src="https://www.youtube-nocookie.com/embed/${esc(material.youtube_video_id)}"
              title="${esc(material.title)}"
              allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
              allowfullscreen></iframe>
          </div>
        </div>
        ${material.notes ? `<div class="neu-raised rounded-2xl p-4 text-sm text-[var(--bp-ink-secondary)]"><strong class="text-[var(--bp-ink-primary)]">Tutor Notes:</strong> ${esc(material.notes)}</div>` : ''}
        <div class="flex justify-end">
          <a href="${esc(material.entry_url || `https://www.youtube.com/watch?v=${material.youtube_video_id}`)}" target="_blank" rel="noopener noreferrer" class="btn btn-secondary text-xs">
            ${icon('youtube', 'h-4 w-4 text-[var(--bp-danger)]')}<span>Open on YouTube ↗</span>
          </a>
        </div>
      </div>`;
    return;
  }

  if (cType === 'image' && material.entry_url) {
    body.innerHTML = `
      <div class="mx-auto max-w-4xl space-y-4 p-4 sm:p-8 text-center">
        <img src="${esc(material.entry_url)}" alt="${esc(material.title)}" class="mx-auto max-h-[75vh] rounded-2xl shadow-lg">
        <a href="${esc(material.entry_url)}" download target="_blank" rel="noopener" class="btn btn-secondary inline-flex text-xs">${icon('download', 'h-4 w-4')}<span>Download Image</span></a>
      </div>`;
    return;
  }

  if (cType === 'pdf' && material.entry_url) {
    body.innerHTML = `
      <div class="flex h-full flex-col gap-3 p-4">
        <div class="flex justify-end">
          <a href="${esc(material.entry_url)}" download target="_blank" rel="noopener" class="btn btn-secondary text-xs">${icon('download', 'h-4 w-4')}<span>Download PDF</span></a>
        </div>
        <iframe src="${esc(material.entry_url)}" class="w-full flex-1 rounded-2xl border-0 bg-white" title="${esc(material.title)}"></iframe>
      </div>`;
    return;
  }

  if (cType === 'link' && material.entry_url) {
    body.innerHTML = `
      <div class="mx-auto max-w-2xl p-6 sm:p-10">
        <div class="neu-raised space-y-4 rounded-[28px] p-6 text-center">
          <span class="neu-raised-sm mx-auto grid h-14 w-14 place-items-center rounded-2xl text-[var(--bp-lime-start)]">${icon('link', 'h-6 w-6')}</span>
          <h3 class="font-display text-xl font-bold uppercase text-[var(--bp-ink-primary)]">${esc(material.title)}</h3>
          <p class="break-all font-mono text-xs text-[var(--bp-ink-muted)]">${esc(material.entry_url)}</p>
          ${material.notes ? `<div class="neu-inset-sm rounded-2xl p-4 text-left text-sm text-[var(--bp-ink-secondary)]"><strong class="text-[var(--bp-ink-primary)]">Tutor Notes:</strong> ${esc(material.notes)}</div>` : ''}
          <div class="flex flex-wrap justify-center gap-3 pt-2">
            <a href="${esc(material.entry_url)}" target="_blank" rel="noopener noreferrer" class="btn btn-primary px-6 py-2.5 text-xs">
              ${icon('link', 'h-4 w-4')}<span>Open Resource ↗</span>
            </a>
          </div>
        </div>
      </div>`;
    return;
  }

  // Word Docs (.docx) & Generic File Attachment Card
  body.innerHTML = `
    <div class="mx-auto max-w-lg p-6 sm:p-12">
      <div class="neu-raised space-y-4 rounded-[28px] p-6 text-center">
        <span class="neu-raised-sm mx-auto grid h-14 w-14 place-items-center rounded-2xl text-[var(--bp-lime-start)]">${icon('tests', 'h-6 w-6')}</span>
        <h3 class="font-display text-xl font-bold uppercase text-[var(--bp-ink-primary)]">${esc(material.title)}</h3>
        ${material.notes ? `<p class="text-sm text-[var(--bp-ink-secondary)]">${esc(material.notes)}</p>` : ''}
        ${material.entry_url ? `<a href="${esc(material.entry_url)}" download target="_blank" rel="noopener" class="btn btn-primary inline-flex px-6 py-2.5 text-xs">${icon('download', 'h-4 w-4')}<span>Download File</span></a>` : ''}
      </div>
    </div>`;
}

export function renderMaterialsSection(container, { section, moduleFilter = 'all', customHeading = '', embedYouTubeInline = false, profile, materials, submissions, onRefresh }) {
  if (!container) return;
  const isStaff = profile?.role === 'teacher' || profile?.role === 'admin';
  const filtered = moduleFilter === 'all' ? materials : materials.filter((m) => m.module === moduleFilter);

  if (!filtered.length) {
    container.innerHTML = '';
    return;
  }

  const isSkillsSection = section === 'skills';
  const urgentHtml = isSkillsSection ? '' : renderUrgentDeadlineBanner(filtered, submissions);
  const headingText = customHeading || (
    section === 'todo'
      ? `Published Daily Tasks (${filtered.length})`
      : section === 'analytics'
        ? `Uploaded Feedback & Analytics Resources (${filtered.length})`
        : `Published Course Materials (${filtered.length})`
  );

  container.innerHTML = `
    <div class="space-y-4">
      ${urgentHtml}
      <div class="flex items-center justify-between">
        <h2 class="font-display text-lg font-bold uppercase tracking-wider text-[var(--bp-ink-secondary)]">
          ${esc(headingText)}
        </h2>
      </div>

      <div class="grid grid-cols-1 gap-4 md:grid-cols-2">
        ${filtered.map((m) => {
          const subRec = submissions.get(m.id);
          const st = subRec?.status || 'pending';
          const isDone = st === 'completed';
          const typeLabel = m.content_kind === 'podcast'
            ? 'Podcast'
            : m.content_kind === 'article'
              ? 'Article'
              : m.content_type === 'zip'
                ? 'ZIP Practice Test'
                : m.content_type === 'html'
                  ? 'Interactive HTML'
                  : m.content_type === 'link'
                    ? 'External Link'
                    : m.content_type === 'youtube'
                      ? 'Video Resource'
                      : m.content_type.toUpperCase();
          return `
            <article class="neu-raised flex flex-col justify-between gap-4 rounded-[24px] p-5">
              <div class="space-y-2">
                <div class="flex flex-wrap items-center justify-between gap-2">
                  <div class="flex flex-wrap items-center gap-1.5">
                    ${m.module && m.module !== 'general' ? skillChip(m.module) : '<span class="chip neu-inset-sm text-[10px]">General</span>'}
                    <span class="chip neu-inset-sm font-mono text-[10px] text-[var(--bp-ink-muted)]">${esc(typeLabel)}</span>
                  </div>
                  ${isSkillsSection ? '' : formatDueBadge(m.due_at, isDone)}
                </div>

                <h3 class="font-semibold text-[var(--bp-ink-primary)]">${esc(m.title)}</h3>
                ${m.notes ? `<p class="line-clamp-2 text-xs text-[var(--bp-ink-secondary)]">${esc(m.notes)}</p>` : ''}

                ${m.content_type === 'youtube' && m.youtube_video_id && embedYouTubeInline ? `
                  <div class="neu-inset mt-2 overflow-hidden rounded-2xl p-1">
                    <div class="aspect-video w-full overflow-hidden rounded-xl">
                      <iframe class="h-full w-full border-0"
                        src="https://www.youtube-nocookie.com/embed/${esc(m.youtube_video_id)}"
                        title="${esc(m.title)}" loading="lazy" allowfullscreen></iframe>
                    </div>
                  </div>` : ''}
              </div>

              <div class="space-y-3 border-t border-[var(--bp-border)] pt-3">
                <div class="flex flex-wrap items-center justify-between gap-2">
                  ${(() => {
                    if (isSkillsSection) {
                      if (subRec?.score != null) {
                        const bNum = Number(subRec.score);
                        const label = bNum <= 9 ? `Band ${bNum.toFixed(1)}` : `Score ${bNum}`;
                        return `<span class="chip neu-lime-pill font-mono text-[10px] font-bold">${esc(label)}</span>`;
                      }
                      if (isDone) {
                        return `<span class="chip neu-inset-sm font-mono text-[10px] text-[var(--bp-lime-start)]">${icon('check', 'h-3 w-3')}Completed</span>`;
                      }
                      return `<span class="chip neu-inset-sm font-mono text-[10px] text-[var(--bp-ink-muted)]">Not attempted</span>`;
                    }
                    const scoreTxt = subRec?.score != null ? ` · Band ${Number(subRec.score) <= 9 ? Number(subRec.score).toFixed(1) : subRec.score}` : '';
                    const isOverdue = !isDone && m.due_at && new Date(m.due_at).getTime() < Date.now();
                    if (isDone) {
                      return `<span class="chip neu-lime-pill font-mono text-[10px]">${icon('check', 'h-3 w-3')}Completed${esc(scoreTxt)}</span>`;
                    }
                    if (isOverdue) {
                      return `<span class="chip neu-pressed font-mono text-[10px] font-bold text-[var(--bp-danger)]">Overdue</span>`;
                    }
                    if (st === 'in_progress') {
                      return `<span class="chip neu-pressed font-mono text-[10px] font-bold text-[var(--bp-amber)]">${icon('clock', 'h-3 w-3')}In Progress</span>`;
                    }
                    return `<span class="chip neu-inset-sm font-mono text-[10px] text-[var(--bp-ink-muted)]">Pending</span>`;
                  })()}
                  <div class="flex items-center gap-2">
                    <button type="button" data-mat-open="${m.id}" class="btn btn-primary min-h-[44px] px-4 py-2 text-xs">
                      ${icon(m.content_type === 'youtube' ? 'play' : m.content_type === 'link' ? 'link' : 'arrowRight', 'h-3.5 w-3.5')}
                      <span>${m.content_type === 'youtube' ? 'Watch / Listen' : m.content_kind === 'article' ? 'Read Article' : m.content_type === 'zip' ? (isDone ? 'Retake' : 'Start Test') : 'Open Material'}</span>
                    </button>
                    ${isStaff ? `<button type="button" data-mat-del="${m.id}" class="neu-raised-sm grid h-11 w-11 shrink-0 place-items-center rounded-xl text-[var(--bp-danger)] cursor-pointer" title="Delete material">${icon('trash', 'h-4 w-4')}</button>` : ''}
                  </div>
                </div>
              </div>
            </article>`;
        }).join('')}
      </div>
    </div>`;

  qsa('[data-mat-open]', container).forEach((b) => {
    b.onclick = () => {
      const m = filtered.find((x) => x.id === b.dataset.matOpen);
      if (!m) return;
      const curSt = submissions.get(m.id)?.status || 'pending';
      openContentViewerModal(m, {
        status: curSt,
        profile,
        onStatusChange: async (next, score = null) => {
          submissions.set(m.id, { material_id: m.id, status: next, score });
          renderMaterialsSection(container, { section, moduleFilter, customHeading, embedYouTubeInline, profile, materials, submissions, onRefresh });
          const { error } = await upsertMaterialStatus(m.id, profile.id, next, score);
          if (error) toast(error.message, 'error');
          if (next === 'completed' && typeof onRefresh === 'function') await onRefresh();
        },
      });
    };
  });

  qsa('[data-mat-del]', container).forEach((b) => {
    b.onclick = async () => {
      const { error } = await deleteMaterial(b.dataset.matDel);
      if (error) return toast(error.message, 'error');
      toast('Material removed');
      if (typeof onRefresh === 'function') await onRefresh();
    };
  });
}
