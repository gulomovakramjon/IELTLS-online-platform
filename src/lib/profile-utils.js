import { supabase } from './supabaseClient.js';
import { esc } from './ui.js';

const AVATAR_BUCKET = 'avatars';
const MAX_AVATAR_BYTES = 250 * 1024; // 250 KB target

export function getInitials(name) {
  const parts = String(name || 'BP').trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return 'BP';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

/**
 * Renders a circular user avatar (photo or crisp lime-glass initials fallback).
 */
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

/**
 * Client-side square center crop (384x384) and JPEG compression under ~250KB.
 */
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

/* ---------- Student Ranking System ---------- */
export const RANK_TIERS = [
  { name: 'Bronze', min: 0, max: 100, accent: '#b45309', badgeBg: 'bg-amber-600/15 text-amber-700 dark:text-amber-400' },
  { name: 'Silver', min: 100, max: 250, accent: '#64748b', badgeBg: 'bg-slate-400/20 text-slate-600 dark:text-slate-300' },
  { name: 'Gold', min: 250, max: 500, accent: '#ca8a04', badgeBg: 'bg-yellow-500/20 text-yellow-700 dark:text-yellow-300' },
  { name: 'Platinum', min: 500, max: 900, accent: '#0d9488', badgeBg: 'bg-teal-500/20 text-teal-700 dark:text-teal-300' },
  { name: 'Band 8+ Club', min: 900, max: null, accent: '#84cc16', badgeBg: 'neu-lime-pill' },
];

export function getRankTier(points = 0, avgBand = null) {
  const pts = Math.max(0, Number(points) || 0);
  if (avgBand != null && Number(avgBand) >= 8.0) {
    const top = RANK_TIERS[RANK_TIERS.length - 1];
    return { tier: top.name, nextTier: null, pct: 100, pointsToNext: 0, accent: top.accent, badgeBg: top.badgeBg };
  }
  let idx = 0;
  for (let i = 0; i < RANK_TIERS.length; i += 1) {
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

/**
 * Loads the class leaderboard via Supabase RPC `get_leaderboard()`,
 * falling back gracefully to computing the signed-in user's own score if the RPC is unavailable.
 */
export async function fetchLeaderboardAndMyRank(profile) {
  try {
    const { data, error } = await supabase.rpc('get_leaderboard');
    if (!error && Array.isArray(data)) {
      const me = data.find((r) => r.id === profile.id) || {
        rank: data.length + 1,
        id: profile.id,
        full_name: profile.full_name || 'Candidate',
        avatar_url: profile.avatar_url || null,
        points: 0,
        avg_band: null,
      };
      return {
        leaderboard: data,
        me: {
          ...me,
          points: Number(me.points) || 0,
          rank: Number(me.rank) || 1,
          tierInfo: getRankTier(me.points, me.avg_band),
        },
        totalRanked: Math.max(data.length, 1),
      };
    }
  } catch { /* fallback below */ }

  // Graceful local fallback if RPC hasn't been deployed yet
  const [todoRes, matRes, attRes] = await Promise.all([
    supabase.from('daily_todo_completions').select('id', { count: 'exact', head: true }).eq('student_id', profile.id).eq('completed', true),
    supabase.from('material_submissions').select('id', { count: 'exact', head: true }).eq('student_id', profile.id).eq('status', 'completed'),
    supabase.from('attempts').select('band_score').eq('user_id', profile.id).not('band_score', 'is', null),
  ]);
  const todoPts = (todoRes.count || 0) * 15;
  const matPts = (matRes.count || 0) * 25;
  const scores = (attRes.data || []).map((a) => Number(a.band_score)).filter((n) => !Number.isNaN(n));
  const attPts = scores.reduce((sum, s) => sum + 50 + Math.round(s * 10), 0);
  const avgBand = scores.length ? Math.round((scores.reduce((a, b) => a + b, 0) / scores.length) * 10) / 10 : null;
  const points = todoPts + matPts + attPts;
  const me = {
    rank: 1,
    id: profile.id,
    full_name: profile.full_name || 'Candidate',
    avatar_url: profile.avatar_url || null,
    points,
    avg_band: avgBand,
    tierInfo: getRankTier(points, avgBand),
  };
  return { leaderboard: [me], me, totalRanked: 1 };
}
