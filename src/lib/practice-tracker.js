import { supabase } from './supabaseClient.js';

const IDLE_LIMIT_MS = 3 * 60 * 1000; // 3 minutes anti-idle threshold
const FLUSH_INTERVAL_SEC = 30;       // Persist every 30 active seconds

/**
 * Formats cumulative practice seconds cleanly (e.g. "0.0 hrs", "25m", "14h 35m").
 */
export function formatPracticeHours(seconds) {
  const sec = Math.max(0, Math.floor(Number(seconds) || 0));
  if (sec < 60) return '0.0 hrs';
  const totalMins = Math.floor(sec / 60);
  const hrs = Math.floor(totalMins / 60);
  const mins = totalMins % 60;
  if (hrs === 0) return `${mins}m`;
  return mins > 0 ? `${hrs}h ${mins}m` : `${hrs}h 0m`;
}

function hasActiveMediaPlaying() {
  try {
    const els = document.querySelectorAll('audio, video');
    for (const el of els) {
      if (!el.paused && !el.ended && el.readyState > 2) return true;
    }
  } catch { /* ignore */ }
  return false;
}

/**
 * Starts an anti-idle active practice timer for the signed-in user.
 * Automatically pauses when tab is hidden or after 3 minutes of inactivity.
 * Returns a stop() function that flushes any remaining active seconds.
 */
export function startPracticeSession(profile, { onTick } = {}) {
  if (!profile?.id) return () => {};

  let lastActivityAt = Date.now();
  let bufferedSec = 0;
  let sessionSec = 0;
  let stopped = false;
  let flushing = false;

  const markActive = () => {
    lastActivityAt = Date.now();
  };

  const events = ['pointerdown', 'keydown', 'input', 'touchstart', 'scroll'];
  events.forEach((ev) => window.addEventListener(ev, markActive, { passive: true }));

  const onVisibility = () => {
    if (document.visibilityState === 'visible') {
      markActive();
    } else {
      flush();
    }
  };
  document.addEventListener('visibilitychange', onVisibility);

  async function flush() {
    if (flushing || bufferedSec < 5) return;
    const toSend = Math.min(600, Math.floor(bufferedSec));
    bufferedSec -= toSend;
    flushing = true;
    try {
      const { data, error } = await supabase.rpc('add_practice_seconds', { p_seconds: toSend });
      if (!error && data != null) {
        profile.practice_seconds = Number(data);
        window.dispatchEvent(new CustomEvent('bp:practice-updated', { detail: { practice_seconds: profile.practice_seconds } }));
      }
    } catch {
      // Restore buffered seconds on transient network drop
      bufferedSec += toSend;
    } finally {
      flushing = false;
    }
  }

  const onPageHide = () => { flush(); };
  window.addEventListener('pagehide', onPageHide);

  const timer = window.setInterval(() => {
    if (stopped) return;
    if (document.visibilityState === 'hidden') return;
    const idleMs = Date.now() - lastActivityAt;
    if (idleMs > IDLE_LIMIT_MS && !hasActiveMediaPlaying()) return;

    bufferedSec += 1;
    sessionSec += 1;
    if (typeof onTick === 'function') onTick(sessionSec);
    if (bufferedSec >= FLUSH_INTERVAL_SEC) {
      flush();
    }
  }, 1000);

  return () => {
    if (stopped) return;
    stopped = true;
    window.clearInterval(timer);
    events.forEach((ev) => window.removeEventListener(ev, markActive));
    document.removeEventListener('visibilitychange', onVisibility);
    window.removeEventListener('pagehide', onPageHide);
    flush();
  };
}
