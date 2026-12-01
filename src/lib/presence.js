import { supabase } from './supabaseClient.js';

let channel = null;
let currentProfile = null;
let onlineMap = new Map(); // user_id -> { user_id, full_name, role, path, online_at }
let lastPing = 0;
const listeners = new Set();

function notify() {
  listeners.forEach((fn) => {
    try { fn(onlineMap); } catch { /* ignore */ }
  });
}

function syncState() {
  if (!channel) return;
  const state = channel.presenceState();
  const next = new Map();
  Object.entries(state).forEach(([key, presences]) => {
    const latest = presences[presences.length - 1];
    if (latest) next.set(latest.user_id || key, latest);
  });
  onlineMap = next;
  notify();
}

export async function initPresence(profile) {
  if (!profile?.id) return;
  if (currentProfile?.id === profile.id && channel) return;
  await stopPresence();
  currentProfile = profile;

  channel = supabase.channel('online-users', {
    config: { presence: { key: profile.id } },
  });

  channel
    .on('presence', { event: 'sync' }, syncState)
    .on('presence', { event: 'join' }, syncState)
    .on('presence', { event: 'leave' }, syncState)
    .subscribe(async (status) => {
      if (status === 'SUBSCRIBED') {
        await trackPath(location.hash.replace(/^#/, '') || '/');
      }
    });

  touchLastSeen(true);
}

export async function trackPath(path) {
  if (!channel || !currentProfile) return;
  try {
    await channel.track({
      user_id: currentProfile.id,
      full_name: currentProfile.full_name || 'User',
      role: currentProfile.role,
      path,
      online_at: new Date().toISOString(),
    });
  } catch { /* ignore */ }
  touchLastSeen(false);
}

async function touchLastSeen(force) {
  if (!currentProfile) return;
  const now = Date.now();
  if (!force && now - lastPing < 60000) return;
  lastPing = now;
  await supabase.from('profiles').update({ last_seen_at: new Date().toISOString() }).eq('id', currentProfile.id);
}

export async function stopPresence() {
  if (channel) {
    try { await supabase.removeChannel(channel); } catch { /* ignore */ }
    channel = null;
  }
  currentProfile = null;
  onlineMap = new Map();
  notify();
}

export function getOnlineMap() {
  return onlineMap;
}

export function onPresenceChange(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

export async function logActivity(action, details = {}) {
  try {
    const { data: { session } } = await supabase.auth.getSession();
    if (!session?.user?.id) return;
    await supabase.from('activity_logs').insert({
      user_id: session.user.id,
      action,
      details,
    });
  } catch { /* non-blocking */ }
}
