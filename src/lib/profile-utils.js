import { supabase } from './supabaseClient.js';
import { esc } from './ui.js';
import { icon } from './icons.js';
import { neuProgressHtml } from './neu.js';
import { fmtBand } from './bands.js';
import { formatPracticeHours } from './practice-tracker.js';

const AVATAR_BUCKET = 'avatars';
const MAX_AVATAR_BYTES = 250 * 1024; // 250 KB target

export function getInitials(name) {
  const parts = String(name || 'BP').trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return 'BP';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

export function avatarHtml(user, sizeCls = 'h-9 w-9', textCls = 'text-xs') {
  const name = user?.full_name || 'Candidate';
  const initials = esc(getInitials(name));
  const url = user?.avatar_url;
  const fallbackSpan = `<span class="bp-avatar-fallback grid h-full w-full place-items-center rounded-full bg-gradient-to-br from-[var(--bp-lime-start)] to-[var(--bp-lime-end)] font-display font-bold tracking-wide text-[#0f172a] ${textCls}">${initials}</span>`;

  if (url) {
    return `
      <span class="relative inline-flex ${sizeCls} shrink-0 overflow-hidden rounded-full ring-2 ring-[var(--bp-lime-start)]/45 shadow-sm bg-[var(--bp-surface)]" data-avatar-box>
        <img src="${esc(url)}" alt="${esc(name)}" class="h-full w-full object-cover" loading="lazy"
          onerror="this.style.display='none'; if(this.nextElementSibling) this.nextElementSibling.style.display='grid';">
        <span style="display:none" class="grid h-full w-full place-items-center rounded-full bg-gradient-to-br from-[var(--bp-lime-start)] to-[var(--bp-lime-end)] font-display font-bold tracking-wide text-[#0f172a] ${textCls}">${initials}</span>
      </span>`;
  }

  return `
    <span class="relative inline-flex ${sizeCls} shrink-0 overflow-hidden rounded-full ring-2 ring-[var(--bp-lime-start)]/45 shadow-sm" data-avatar-box>
      ${fallbackSpan}
    </span>`;
}

export async function cropAndCompressAvatar(file) {
  const bitmap = await new Promise((resolve, reject) => {
    const img = new Image();
    const objUrl = URL.createObjectURL(file);
    img.onload = () => { URL.revokeObjectURL(objUrl); resolve(img); };
    img.onerror = () => { URL.revokeObjectURL(objUrl); reject(new Error('Could not read image file.')); };
    img.src = objUrl;
  });

  const side = Math.min(bitmap.naturalWidth || bitmap.width, bitmap.naturalHeight || bitmap.height);
  const sx = Math.floor(((bitmap.naturalWidth || bitmap.width) - side) / 2);
  const sy = Math.floor(((bitmap.naturalHeight || bitmap.height) - side) / 2);

  const canvas = document.createElement('canvas');
  canvas.width = 384;
  canvas.height = 384;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#e6ebf0';
  ctx.fillRect(0, 0, 384, 384);
  ctx.drawImage(bitmap, sx, sy, side, side, 0, 0, 384, 384);

  const toBlob = (q) => new Promise((res) => canvas.toBlob(res, 'image/jpeg', q));
  let quality = 0.86;
  let blob = await toBlob(quality);
  while (blob && blob.size > MAX_AVATAR_BYTES && quality > 0.35) {
    quality -= 0.1;
    blob = await toBlob(quality);
  }
  if (!blob) throw new Error('Image compression failed.');
  return blob;
}

export async function uploadUserAvatar(profile, file) {
  if (!file || !/^image\/(jpeg|png|webp|gif)$/i.test(file.type || '')) {
    throw new Error('Please choose a JPG, PNG, or WebP image.');
  }
  const blob = await cropAndCompressAvatar(file);
  const path = `${profile.id}/avatar.jpg`;

  const { error: upErr } = await supabase.storage
    .from(AVATAR_BUCKET)
    .upload(path, blob, { contentType: 'image/jpeg', upsert: true, cacheControl: '3600' });
  if (upErr) throw upErr;

  const { data: pub } = supabase.storage.from(AVATAR_BUCKET).getPublicUrl(path);
  const bustedUrl = `${pub.publicUrl}?v=${Date.now()}`;

  const { error: dbErr } = await supabase
    .from('profiles')
    .update({ avatar_url: bustedUrl })
    .eq('id', profile.id);
  if (dbErr) throw dbErr;

  profile.avatar_url = bustedUrl;
  window.dispatchEvent(new CustomEvent('bp:profile-updated', { detail: { profile } }));
  return bustedUrl;
}

export async function removeUserAvatar(profile) {
  const path = `${profile.id}/avatar.jpg`;
  try { await supabase.storage.from(AVATAR_BUCKET).remove([path]); } catch { /* ignore */ }
  const { error } = await supabase
    .from('profiles')
    .update({ avatar_url: null })
    .eq('id', profile.id);
  if (error) throw error;
  profile.avatar_url = null;
  window.dispatchEvent(new CustomEvent('bp:profile-updated', { detail: { profile } }));
}

/* ---------- Fair Zero-Base Student Ranking System ---------- */
export const RANK_TIERS = [
  { name: 'Unranked', min: 0, max: 1, accent: '#94a3b8', badgeBg: 'neu-inset-sm text-[var(--bp-ink-muted)]' },
  { name: 'Bronze', min: 1, max: 150, accent: '#b45309', badgeBg: 'bg-amber-600/15 text-amber-700 dark:text-amber-400' },
  { name: 'Silver', min: 150, max: 350, accent: '#64748b', badgeBg: 'bg-slate-400/20 text-slate-600 dark:text-slate-300' },
  { name: 'Gold', min: 350, max: 650, accent: '#ca8a04', badgeBg: 'bg-yellow-500/20 text-yellow-700 dark:text-yellow-300' },
  { name: 'Platinum', min: 650, max: 1100, accent: '#0d9488', badgeBg: 'bg-teal-500/20 text-teal-700 dark:text-teal-300' },
  { name: 'Band 8+ Club', min: 1100, max: null, accent: '#84cc16', badgeBg: 'neu-lime-pill' },
];

export function getRankTier(points = 0, avgBand = null) {
  const pts = Math.max(0, Number(points) || 0);
  if (pts === 0) {
    const unranked = RANK_TIERS[0];
    return { tier: unranked.name, nextTier: 'Bronze', pct: 0, pointsToNext: 1, accent: unranked.accent, badgeBg: unranked.badgeBg };
  }
  if (avgBand != null && Number(avgBand) >= 8.0) {
    const top = RANK_TIERS[RANK_TIERS.length - 1];
    return { tier: top.name, nextTier: null, pct: 100, pointsToNext: 0, accent: top.accent, badgeBg: top.badgeBg };
  }
  let idx = 1;
  for (let i = 1; i < RANK_TIERS.length; i += 1) {
    if (pts >= RANK_TIERS[i].min) idx = i;
  }
  const cur = RANK_TIERS[idx];
  const next = RANK_TIERS[idx + 1] || null;
  if (!next) {
    return { tier: cur.name, nextTier: null, pct: 100, pointsToNext: 0, accent: cur.accent, badgeBg: cur.badgeBg };
  }
  const span = Math.max(1, next.min - cur.min);
  const pct = Math.min(100, Math.round(((pts - cur.min) / span) * 100));
  return {
    tier: cur.name,
    nextTier: next.name,
    pct,
    pointsToNext: Math.max(0, next.min - pts),
    accent: cur.accent,
    badgeBg: cur.badgeBg,
  };
}

function normalizeRow(row, fallbackProfile = null) {
  const points = Math.max(0, Number(row?.points) || 0);
  const avgBand = row?.avg_band != null ? Number(row.avg_band) : null;
  const tasksTotal = Math.max(0, Number(row?.tasks_total) || 0);
  const tasksCompleted = Math.max(0, Number(row?.tasks_completed) || 0);
  const practiceSeconds = Math.max(0, Number(row?.practice_seconds ?? fallbackProfile?.practice_seconds) || 0);
  const ontimeRate = Number(row?.ontime_rate) || 0;
  const cycleUnlocked = Boolean(row?.cycle_unlocked);
  return {
    rank: Number(row?.rank) || 1,
    id: row?.id || fallbackProfile?.id || '',
    full_name: row?.full_name || fallbackProfile?.full_name || 'Candidate',
    avatar_url: row?.avatar_url ?? fallbackProfile?.avatar_url ?? null,
    target_band: row?.target_band ?? fallbackProfile?.target_band ?? null,
    exam_type: row?.exam_type || fallbackProfile?.exam_type || 'academic',
    points,
    avg_band: avgBand,
    practice_seconds: practiceSeconds,
    tasks_completed: tasksCompleted,
    tasks_total: tasksTotal,
    ontime_rate: ontimeRate,
    cycle_unlocked: cycleUnlocked,
    last_completed_at: row?.last_completed_at || null,
    tierInfo: getRankTier(points, avgBand),
  };
}

/**
 * Loads the deterministic, zero-base fair leaderboard via Supabase RPC `get_leaderboard()`.
 */
export async function fetchLeaderboardAndMyRank(profile) {
  try {
    const { data, error } = await supabase.rpc('get_leaderboard');
    if (!error && Array.isArray(data)) {
      const normalized = data.map((r) => normalizeRow(r));
      const found = normalized.find((r) => r.id === profile.id);
      const me = found || normalizeRow({ rank: normalized.length + 1, points: 0 }, profile);
      return {
        leaderboard: normalized,
        me,
        totalRanked: Math.max(normalized.length, 1),
      };
    }
  } catch { /* graceful zero-base fallback */ }

  const me = normalizeRow({ rank: 1, points: 0 }, profile);
  return { leaderboard: [me], me, totalRanked: 1 };
}

/**
 * Opens a privacy-safe Public User Profile Inspector modal/bottom-sheet
 * for any ranked student clicked in the leaderboard.
 */
export function openProfileInspectorModal(row, { isMe = false } = {}) {
  document.getElementById('bp-profile-inspector')?.remove();
  const r = row.tierInfo ? row : normalizeRow(row);
  const t = r.tierInfo;

  const wrap = document.createElement('div');
  wrap.id = 'bp-profile-inspector';
  wrap.className = 'fixed inset-0 z-[75] flex items-end justify-center bg-black/50 backdrop-blur-[2px] md:items-center md:p-4';
  wrap.innerHTML = `
    <div class="bp-enter neu-raised flex max-h-[85vh] w-full flex-col overflow-hidden rounded-t-3xl border-t border-[var(--bp-border)] md:max-w-md md:rounded-[28px] md:border" role="dialog" aria-modal="true" aria-label="${esc(r.full_name)} profile">
      <!-- Mobile Drag Handle -->
      <div class="flex justify-center pt-2.5 pb-1 md:hidden">
        <span class="h-1.5 w-10 rounded-full bg-[var(--bp-border)]"></span>
      </div>

      <div class="flex items-center justify-between gap-2 border-b border-[var(--bp-border)] px-5 py-3.5">
        <span class="font-mono text-[11px] font-bold uppercase tracking-widest text-[var(--bp-lime-start)]">Candidate Profile</span>
        <button type="button" id="pi-close" class="neu-raised-sm grid h-8 w-8 place-items-center rounded-xl text-[var(--bp-ink-secondary)] hover:text-[var(--bp-ink-primary)] cursor-pointer" aria-label="Close profile inspector">
          ${icon('x', 'h-4 w-4')}
        </button>
      </div>

      <div class="flex-1 space-y-5 overflow-y-auto p-5 pb-safe">
        <!-- Identity Header (Zero private contact info or notes) -->
        <div class="flex items-center gap-4">
          ${avatarHtml(r, 'h-16 w-16', 'text-xl')}
          <div class="min-w-0 flex-1">
            <h3 class="truncate font-display text-2xl font-bold uppercase text-[var(--bp-ink-primary)]">
              ${esc(r.full_name)}${isMe ? ' <span class="font-mono text-xs text-[var(--bp-lime-start)]">(You)</span>' : ''}
            </h3>
            <div class="mt-1.5 flex flex-wrap items-center gap-1.5">
              <span class="chip neu-pressed font-mono text-[10px] font-bold text-[var(--bp-lime-start)]">Rank #${r.rank}</span>
              <span class="chip ${t.badgeBg} font-mono text-[10px] font-bold uppercase">${esc(t.tier)}</span>
              <span class="chip neu-inset-sm font-mono text-[10px] uppercase">${esc(r.exam_type)}</span>
            </div>
          </div>
        </div>

        <!-- Verified Rank Points & Progress to Next Tier -->
        <div class="neu-inset space-y-2.5 rounded-2xl p-4">
          <div class="flex items-center justify-between text-xs">
            <span class="font-mono font-bold uppercase tracking-wider text-[var(--bp-ink-muted)]">Verified Rank Points</span>
            <span class="font-display text-xl font-bold text-[var(--bp-ink-primary)]">${r.points} pts</span>
          </div>
          ${neuProgressHtml(t.pct, 100)}
          <p class="font-mono text-[11px] text-[var(--bp-ink-secondary)]">
            ${t.nextTier
              ? (r.points === 0
                ? 'Complete a graded IELTS CDI test to unlock Bronze tier'
                : `${t.pointsToNext} pts to reach ${esc(t.nextTier)}`)
              : 'Top IELTS tier unlocked — Band 8+ Club!'}
          </p>
        </div>

        <!-- Verified Study Metrics Grid -->
        <div class="grid grid-cols-2 gap-3">
          <div class="neu-inset-sm rounded-2xl p-3.5">
            <p class="font-mono text-[10px] font-bold uppercase tracking-wider text-[var(--bp-ink-muted)]">Hours Practiced</p>
            <p class="mt-1 font-display text-2xl font-bold text-[var(--bp-ink-primary)]">${esc(formatPracticeHours(r.practice_seconds))}</p>
          </div>
          <div class="neu-inset-sm rounded-2xl p-3.5">
            <p class="font-mono text-[10px] font-bold uppercase tracking-wider text-[var(--bp-ink-muted)]">Avg / Target Band</p>
            <p class="mt-1 font-display text-2xl font-bold text-[var(--bp-ink-primary)]">${fmtBand(r.avg_band)} <span class="text-sm font-normal text-[var(--bp-lime-start)]">/ ${fmtBand(r.target_band)}</span></p>
          </div>
          <div class="neu-inset-sm rounded-2xl p-3.5">
            <p class="font-mono text-[10px] font-bold uppercase tracking-wider text-[var(--bp-ink-muted)]">Tasks Completed</p>
            <p class="mt-1 font-display text-2xl font-bold text-[var(--bp-ink-primary)]">${r.tasks_completed}${r.tasks_total ? `<span class="text-sm font-normal text-[var(--bp-ink-muted)]"> / ${r.tasks_total}</span>` : ''}</p>
          </div>
          <div class="neu-inset-sm rounded-2xl p-3.5">
            <p class="font-mono text-[10px] font-bold uppercase tracking-wider text-[var(--bp-ink-muted)]">On-Time Rate</p>
            <p class="mt-1 font-display text-2xl font-bold text-[var(--bp-lime-start)]">${r.tasks_completed ? `${Math.round(r.ontime_rate)}%` : '–'}</p>
          </div>
        </div>
      </div>
    </div>`;

  document.body.appendChild(wrap);
  const prevOverflow = document.body.style.overflow;
  document.body.style.overflow = 'hidden';

  const close = () => {
    document.body.style.overflow = prevOverflow;
    document.removeEventListener('keydown', onKey);
    wrap.remove();
  };
  const onKey = (e) => { if (e.key === 'Escape') close(); };
  document.addEventListener('keydown', onKey);
  wrap.addEventListener('click', (e) => { if (e.target === wrap) close(); });
  wrap.querySelector('#pi-close')?.addEventListener('click', close);
}
