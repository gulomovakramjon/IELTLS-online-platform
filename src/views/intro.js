import { qs, nav } from '../lib/ui.js';

const PENDING_KEY = 'bandpilot_pending_intro';
const seenKey = (userId) => `bandpilot_intro_seen:${userId}`;

const LOGO_SVG = `
<svg viewBox="0 0 120 120" class="w-full h-full block" role="img" aria-label="BandPilot IELTS CDI Logo">
  <defs>
    <path id="introTopArc" d="M 22,60 A 38,38 0 1,1 98,60" />
    <path id="introBottomArc" d="M 20,62 A 40,40 0 0,0 100,62" />
  </defs>
  <circle cx="60" cy="60" r="58" class="logo-badge-bg" />
  <circle cx="60" cy="60" r="52" fill="none" stroke="#8ee42c" stroke-width="1.5" stroke-opacity="0.35" />
  <text fill="#9be83b" font-size="9.5" font-weight="800" letter-spacing="2.4">
    <textPath href="#introTopArc" startOffset="50%" text-anchor="middle">BANDPILOT</textPath>
  </text>
  <text fill="#8ee42c" fill-opacity="0.85" font-size="8.2" font-weight="700" letter-spacing="2.2">
    <textPath href="#introBottomArc" startOffset="50%" text-anchor="middle">IELTS CDI</textPath>
  </text>
  <g transform="translate(60, 60)">
    <line x1="-18" y1="11" x2="-9" y2="5" stroke="#8ee42c" stroke-width="2" stroke-linecap="round" stroke-opacity="0.45" />
    <line x1="-15" y1="16" x2="-5" y2="10" stroke="#8ee42c" stroke-width="2" stroke-linecap="round" stroke-opacity="0.7" />
    <path d="M 16,-15 L -16,-3 L -4,2 L 16,-15 Z M 16,-15 L 4,15 L -4,2 L 16,-15 Z"
      fill="none" stroke="#8ee42c" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" />
    <path d="M -4,2 L -3,11 L 2,6"
      fill="none" stroke="#8ee42c" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" />
  </g>
</svg>`;

const SUN_SVG = `<svg class="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41"/></svg>`;
const MOON_SVG = `<svg class="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z"/></svg>`;
const PLAY_SVG = `<svg class="w-4 h-4" viewBox="0 0 24 24" fill="currentColor"><path d="M8 5.14v14l11-7-11-7z"/></svg>`;
const PAUSE_SVG = `<svg class="w-4 h-4" viewBox="0 0 24 24" fill="currentColor"><rect x="6" y="4" width="4" height="16" rx="1"/><rect x="14" y="4" width="4" height="16" rx="1"/></svg>`;
const VOL_ON_SVG = `<svg class="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><path d="M15.54 8.46a5 5 0 0 1 0 7.07"/><path d="M19.07 4.93a10 10 0 0 1 0 14.14"/></svg>`;
const VOL_OFF_SVG = `<svg class="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><line x1="23" y1="9" x2="17" y2="15"/><line x1="17" y1="9" x2="23" y2="15"/></svg>`;
const REPLAY_SVG = `<svg class="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 12a9 9 0 1 0 3-6.7L3 8"/><path d="M3 3v5h5"/></svg>`;
const EXPAND_SVG = `<svg class="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M15 3h6v6M9 21H3v-6M21 3l-7 7M3 21l7-7"/></svg>`;
const ARROW_SVG = `<svg class="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12h14"/><path d="m12 5 7 7-7 7"/></svg>`;

export function markIntroPending() {
  try {
    sessionStorage.setItem(PENDING_KEY, '1');
  } catch { /* ignore */ }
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
  } catch { /* ignore */ }
  return false;
}

export function markIntroSeen(userId) {
  try {
    sessionStorage.removeItem(PENDING_KEY);
    if (userId) localStorage.setItem(seenKey(userId), '1');
  } catch { /* ignore */ }
}

function fmtTime(sec) {
  if (!Number.isFinite(sec) || sec < 0) return '0:00';
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${m}:${String(s).padStart(2, '0')}`;
}

export async function introView(root, { profile } = {}) {
  const isLoggedIn = Boolean(profile?.id);
  const firstName = (profile?.full_name || '').trim().split(/\s+/)[0] || '';
  const isDarkInit = document.documentElement.dataset.theme === 'dark';

  const enterDestination = () => {
    if (profile?.id) markIntroSeen(profile.id);
    else markIntroSeen(null);
    nav(isLoggedIn ? '/' : '/login');
  };

  root.innerHTML = `
  <div class="bp-auth-page relative min-h-screen overflow-x-hidden px-4 py-6 sm:px-8 sm:py-8">
    <!-- Ambient Neumorphic Lime Orbs -->
    <div class="orb w-72 h-72 -top-24 -left-24"></div>
    <div class="orb w-44 h-44 top-1/3 -right-14" style="animation-delay: 2s;"></div>
    <div class="orb w-64 h-64 -bottom-24 left-1/4" style="animation-delay: 4s;"></div>

    <div class="relative z-10 mx-auto flex min-h-[calc(100vh-4rem)] w-full max-w-5xl flex-col justify-between gap-7">
      <!-- Top Bar -->
      <header class="bp-enter flex items-center justify-between gap-3">
        <div class="flex items-center gap-3">
          <div class="neu-logo-ring h-12 w-12 shrink-0 rounded-full p-1">
            <div class="h-full w-full overflow-hidden rounded-full">${LOGO_SVG}</div>
          </div>
          <div>
            <p class="font-display text-sm font-extrabold tracking-tight" style="color: var(--text-main);">BandPilot</p>
            <p class="text-[10px] font-bold uppercase tracking-[0.2em]" style="color: var(--text-muted);">IELTS CDI Showcase</p>
          </div>
        </div>

        <div class="flex items-center gap-2.5">
          <button id="introThemeToggle" type="button" aria-label="Toggle Day and Night Theme"
            class="neu-pill-toggle flex items-center gap-2 rounded-full px-3.5 py-2 text-xs font-bold tracking-wide cursor-pointer">
            <span id="introThemeIcon" class="text-[#7ed321]">${isDarkInit ? MOON_SVG : SUN_SVG}</span>
            <span id="introThemeLabel" class="hidden sm:inline">${isDarkInit ? 'Night' : 'Day'}</span>
          </button>

          <button id="introSkipTop" type="button"
            class="neu-pill-toggle flex items-center gap-1.5 rounded-full px-4 py-2 text-xs font-bold tracking-wide cursor-pointer"
            style="color: var(--text-main);">
            <span>${isLoggedIn ? 'Skip to Portal' : 'Sign In'}</span>
            ${ARROW_SVG}
          </button>
        </div>
      </header>

      <!-- Hero Title + Cinematic Video Showcase Frame -->
      <main class="flex flex-col items-center gap-6">
        <div class="bp-enter bp-delay-1 text-center max-w-2xl">
          <span class="neu-raised-sm inline-flex items-center gap-2 rounded-full px-3.5 py-1 text-[11px] font-bold uppercase tracking-[0.18em]" style="color: var(--text-muted);">
            <span class="h-2 w-2 rounded-full bg-[#8ee42c] shadow-[0_0_10px_#8ee42c]"></span>
            ${firstName ? `Welcome aboard, ${firstName}` : 'Welcome to BandPilot'}
          </span>
          <h1 class="mt-3.5 font-display text-3xl font-extrabold leading-tight tracking-tight sm:text-5xl" style="color: var(--text-main);">
            Experience the real <span style="color: #7ed321;">CDI IELTS</span> workspace.
          </h1>
          <p class="mt-2.5 text-sm font-medium sm:text-base" style="color: var(--text-muted);">
            Take a quick visual tour before launching into your calm, exam-accurate practice hub.
          </p>
        </div>

        <!-- Neumorphic Cinema Frame -->
        <section class="bp-enter bp-delay-2 neu-card w-full rounded-[32px] p-2.5 sm:p-4">
          <div id="introStage" class="group relative aspect-video w-full overflow-hidden rounded-[22px] bg-[#0b100d] shadow-inner">
            <video
              id="introVideo"
              src="./intro.mp4"
              class="h-full w-full object-cover cursor-pointer"
              autoplay
              playsinline
              preload="auto"
            ></video>

            <!-- Tap-for-sound pill (shown only when browser blocks unmuted autoplay) -->
            <button id="introUnmutePill" type="button"
              class="hidden absolute top-4 left-4 z-20 flex items-center gap-2 rounded-full border border-[#8ee42c]/40 bg-black/65 px-4 py-2 text-xs font-bold text-white backdrop-blur-md transition hover:bg-black/80 cursor-pointer">
              <span class="text-[#9be83b]">${VOL_OFF_SVG}</span>
              <span>Tap for sound</span>
            </button>

            <!-- Replay / Ready overlay when video ends -->
            <div id="introEndedOverlay" class="hidden absolute inset-0 z-20 flex flex-col items-center justify-center gap-4 bg-black/65 backdrop-blur-sm p-6 text-center">
              <p class="font-display text-xl font-extrabold text-white sm:text-2xl">Ready to hit your target band?</p>
              <div class="flex flex-wrap items-center justify-center gap-3">
                <button id="introReplayCenter" type="button"
                  class="flex items-center gap-2 rounded-full border border-white/25 bg-white/10 px-5 py-2.5 text-xs font-bold text-white backdrop-blur-md transition hover:bg-white/20 cursor-pointer">
                  ${REPLAY_SVG}
                  <span>Watch Again</span>
                </button>
                <button id="introEnterCenter" type="button"
                  class="neu-lime-pill flex items-center gap-2 rounded-full px-6 py-2.5 text-xs font-extrabold cursor-pointer">
                  <span>${isLoggedIn ? 'Enter My Portal' : 'Continue to Sign In'}</span>
                  ${ARROW_SVG}
                </button>
              </div>
            </div>

            <!-- Floating Glass Controls Bar -->
            <div class="absolute inset-x-0 bottom-0 z-10 flex flex-col gap-2 bg-gradient-to-t from-black/85 via-black/45 to-transparent px-4 pt-8 pb-3.5 transition-opacity">
              <!-- Lime Scrubber -->
              <div id="introSeekTrack" class="relative h-1.5 w-full cursor-pointer rounded-full bg-white/20 overflow-hidden">
                <div id="introSeekFill" class="h-full w-0 rounded-full bg-gradient-to-r from-[#7ed321] to-[#b8f556] transition-[width] duration-100"></div>
              </div>

              <div class="flex items-center justify-between gap-3 text-white">
                <div class="flex items-center gap-2">
                  <button id="introPlayBtn" type="button" aria-label="Play or pause"
                    class="grid h-8 w-8 place-items-center rounded-full bg-white/15 hover:bg-white/25 transition cursor-pointer">
                    ${PAUSE_SVG}
                  </button>
                  <button id="introMuteBtn" type="button" aria-label="Mute or unmute"
                    class="grid h-8 w-8 place-items-center rounded-full bg-white/15 hover:bg-white/25 transition cursor-pointer">
                    ${VOL_ON_SVG}
                  </button>
                  <span id="introTime" class="ml-1 font-mono text-[11px] font-semibold text-white/80">0:00 / 0:00</span>
                </div>

                <div class="flex items-center gap-2">
                  <button id="introReplayBtn" type="button" aria-label="Replay intro"
                    class="grid h-8 w-8 place-items-center rounded-full bg-white/15 hover:bg-white/25 transition cursor-pointer">
                    ${REPLAY_SVG}
                  </button>
                  <button id="introFsBtn" type="button" aria-label="Fullscreen"
                    class="grid h-8 w-8 place-items-center rounded-full bg-white/15 hover:bg-white/25 transition cursor-pointer">
                    ${EXPAND_SVG}
                  </button>
                </div>
              </div>
            </div>
          </div>
        </section>

        <!-- 4 Showcase Capability Pills -->
        <section class="bp-enter bp-delay-3 grid w-full grid-cols-2 gap-3 sm:grid-cols-4">
          ${[
            ['Listening', 'Synced audio & evidence transcripts'],
            ['Reading', 'Authentic CDI split-screen & notes'],
            ['Writing', 'Timed tasks & 4-criteria rubric'],
            ['Speaking', 'Cue cards & personal voice feedback'],
          ].map(([title, desc]) => `
            <div class="neu-raised-sm rounded-[22px] px-4 py-3.5">
              <p class="text-xs font-extrabold tracking-tight" style="color: var(--text-main);">
                <span class="mr-1.5 inline-block h-1.5 w-1.5 rounded-full bg-[#8ee42c] align-middle"></span>${title}
              </p>
              <p class="mt-1 text-[11px] leading-snug" style="color: var(--text-muted);">${desc}</p>
            </div>
          `).join('')}
        </section>

        <!-- Primary CTA -->
        <div class="bp-enter bp-delay-4 flex flex-wrap items-center justify-center gap-3 pt-1">
          <button id="introEnterMain" type="button"
            class="neu-lime-pill flex items-center gap-2.5 rounded-2xl px-8 py-3.5 text-sm font-extrabold tracking-wide cursor-pointer">
            <span>${isLoggedIn ? 'Launch My BandPilot Workspace' : 'Get Started with BandPilot'}</span>
            ${ARROW_SVG}
          </button>
        </div>
      </main>

      <!-- Subtle Footer -->
      <footer class="text-center text-[11px] font-medium" style="color: var(--text-muted);">
        BandPilot · Computer-Delivered IELTS Practice Platform
      </footer>
    </div>
  </div>`;

  const video = qs('#introVideo', root);
  const stage = qs('#introStage', root);
  const playBtn = qs('#introPlayBtn', root);
  const muteBtn = qs('#introMuteBtn', root);
  const unmutePill = qs('#introUnmutePill', root);
  const replayBtn = qs('#introReplayBtn', root);
  const replayCenter = qs('#introReplayCenter', root);
  const fsBtn = qs('#introFsBtn', root);
  const seekTrack = qs('#introSeekTrack', root);
  const seekFill = qs('#introSeekFill', root);
  const timeEl = qs('#introTime', root);
  const endedOverlay = qs('#introEndedOverlay', root);
  const themeToggle = qs('#introThemeToggle', root);
  const themeIcon = qs('#introThemeIcon', root);
  const themeLabel = qs('#introThemeLabel', root);

  const syncPlay = () => {
    playBtn.innerHTML = video.paused ? PLAY_SVG : PAUSE_SVG;
  };
  const syncMute = () => {
    muteBtn.innerHTML = video.muted ? VOL_OFF_SVG : VOL_ON_SVG;
    if (!video.muted) unmutePill.classList.add('hidden');
  };
  const syncTime = () => {
    const dur = video.duration || 0;
    const cur = video.currentTime || 0;
    timeEl.textContent = `${fmtTime(cur)} / ${fmtTime(dur)}`;
    seekFill.style.width = dur > 0 ? `${Math.min(100, (cur / dur) * 100)}%` : '0%';
  };

  // Attempt unmuted autoplay; fall back cleanly to muted autoplay + glowing unmute pill
  video.muted = false;
  syncMute();
  video.play().then(syncPlay).catch(() => {
    video.muted = true;
    syncMute();
    unmutePill.classList.remove('hidden');
    video.play().then(syncPlay).catch(syncPlay);
  });

  const togglePlay = () => {
    endedOverlay.classList.add('hidden');
    if (video.paused) video.play().catch(() => {});
    else video.pause();
  };

  const replay = () => {
    endedOverlay.classList.add('hidden');
    video.currentTime = 0;
    video.play().catch(() => {});
  };

  video.onclick = () => {
    if (video.muted && !unmutePill.classList.contains('hidden')) {
      video.muted = false;
      syncMute();
    } else {
      togglePlay();
    }
  };
  playBtn.onclick = togglePlay;
  unmutePill.onclick = () => { video.muted = false; syncMute(); };
  muteBtn.onclick = () => { video.muted = !video.muted; syncMute(); };
  replayBtn.onclick = replay;
  replayCenter.onclick = replay;

  fsBtn.onclick = () => {
    if (document.fullscreenElement) document.exitFullscreen?.();
    else (stage.requestFullscreen || video.webkitEnterFullscreen)?.call(stage.requestFullscreen ? stage : video);
  };

  seekTrack.onclick = (e) => {
    const rect = seekTrack.getBoundingClientRect();
    const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    if (Number.isFinite(video.duration)) video.currentTime = ratio * video.duration;
  };

  video.onplay = syncPlay;
  video.onpause = syncPlay;
  video.ontimeupdate = syncTime;
  video.onloadedmetadata = syncTime;
  video.onended = () => {
    syncPlay();
    endedOverlay.classList.remove('hidden');
  };

  // Theme toggle synced with BandPilot's ielts-theme storage
  themeToggle.onclick = () => {
    const nextDark = document.documentElement.dataset.theme !== 'dark';
    localStorage.setItem('ielts-theme', nextDark ? 'dark' : 'light');
    if (nextDark) document.documentElement.dataset.theme = 'dark';
    else delete document.documentElement.dataset.theme;
    themeIcon.innerHTML = nextDark ? MOON_SVG : SUN_SVG;
    themeLabel.textContent = nextDark ? 'Night' : 'Day';
  };

  qs('#introSkipTop', root).onclick = enterDestination;
  qs('#introEnterMain', root).onclick = enterDestination;
  qs('#introEnterCenter', root).onclick = enterDestination;

  return () => {
    try { video.pause(); } catch { /* ignore */ }
  };
}
