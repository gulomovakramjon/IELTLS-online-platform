const PENDING_KEY = 'bandpilot_pending_intro';
const seenKey = (userId) => `bandpilot_intro_seen:${userId}`;

export function markIntroPending() {
  try {
    sessionStorage.setItem(PENDING_KEY, '1');
  } catch { /* ignore storage errors */ }
}

export function shouldPlayIntro(profile) {
  if (!profile?.id) return false;
  try {
    if (localStorage.getItem(seenKey(profile.id))) return false;
    if (sessionStorage.getItem(PENDING_KEY) === '1') return true;
    if (profile.created_at) {
      const ageMs = Date.now() - new Date(profile.created_at).getTime();
      if (ageMs >= 0 && ageMs < 15 * 60 * 1000) return true;
    }
  } catch { /* ignore storage errors */ }
  return false;
}

export function markIntroSeen(userId) {
  try {
    sessionStorage.removeItem(PENDING_KEY);
    if (userId) localStorage.setItem(seenKey(userId), '1');
  } catch { /* ignore storage errors */ }
}

let activeOverlay = null;

export function showIntroOverlay(userId) {
  if (activeOverlay) return;
  markIntroSeen(userId);

  const overlay = document.createElement('div');
  overlay.id = 'bandpilot-intro-overlay';
  overlay.className = 'fixed inset-0 z-50 flex items-center justify-center bg-black transition-opacity duration-500';
  overlay.innerHTML = `
    <video
      id="bandpilot-intro-video"
      src="./intro.mp4"
      class="h-full w-full object-contain"
      autoplay
      playsinline
      preload="auto"
    ></video>

    <div class="pointer-events-none absolute inset-x-0 top-0 flex items-center justify-between bg-gradient-to-b from-black/60 to-transparent px-5 py-4">
      <span class="font-display text-sm font-bold tracking-tight text-white/90">Welcome to Bandpilot</span>
      <button
        type="button"
        id="intro-skip"
        class="pointer-events-auto rounded-full border border-white/25 bg-black/40 px-4 py-1.5 text-xs font-semibold text-white backdrop-blur-sm transition hover:bg-white/20"
      >
        Skip intro →
      </button>
    </div>

    <div class="pointer-events-none absolute inset-x-0 bottom-0 flex items-center justify-between bg-gradient-to-t from-black/60 to-transparent px-5 py-4">
      <button
        type="button"
        id="intro-mute"
        class="pointer-events-auto rounded-full border border-white/25 bg-black/40 px-3.5 py-1.5 text-xs font-semibold text-white backdrop-blur-sm transition hover:bg-white/20"
      >
        Mute
      </button>
      <span id="intro-tap-hint" class="hidden rounded-full bg-black/50 px-3 py-1 text-xs text-white/80 backdrop-blur-sm">
        Tap video to unmute
      </span>
    </div>
  `;

  document.body.appendChild(overlay);
  activeOverlay = overlay;

  const video = overlay.querySelector('#bandpilot-intro-video');
  const skipBtn = overlay.querySelector('#intro-skip');
  const muteBtn = overlay.querySelector('#intro-mute');
  const tapHint = overlay.querySelector('#intro-tap-hint');

  const close = () => {
    if (!activeOverlay) return;
    activeOverlay = null;
    try { video.pause(); } catch { /* ignore */ }
    overlay.style.opacity = '0';
    setTimeout(() => overlay.remove(), 400);
  };

  const syncMuteLabel = () => {
    muteBtn.textContent = video.muted ? 'Unmute' : 'Mute';
  };

  // Try unmuted autoplay first; fall back to muted autoplay if browser blocks it.
  video.muted = false;
  syncMuteLabel();
  video.play().catch(() => {
    video.muted = true;
    syncMuteLabel();
    tapHint.classList.remove('hidden');
    video.play().catch(() => {});
  });

  muteBtn.onclick = () => {
    video.muted = !video.muted;
    tapHint.classList.add('hidden');
    syncMuteLabel();
  };

  video.onclick = () => {
    if (video.muted) {
      video.muted = false;
      tapHint.classList.add('hidden');
      syncMuteLabel();
    }
  };

  skipBtn.onclick = close;
  video.onended = close;
  video.onerror = close;
}
