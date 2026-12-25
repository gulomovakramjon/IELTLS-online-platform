import { qs, nav } from '../lib/ui.js';

const PENDING_KEY = 'bandpilot_pending_intro';
const SESSION_SEEN_KEY = 'bandpilot_intro_seen_session';
const seenKey = (userId) => `bandpilot_intro_seen:${userId}`;

export function shouldShowLandingIntro() {
  try {
    return sessionStorage.getItem(SESSION_SEEN_KEY) !== '1';
  } catch {
    return true;
  }
}

export function markLandingIntroSeen() {
  try {
    sessionStorage.setItem(SESSION_SEEN_KEY, '1');
  } catch { /* ignore */ }
}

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

const ARROW_SVG = `<svg class="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12h14"/><path d="m12 5 7 7-7 7"/></svg>`;
const REPLAY_SVG = `<svg class="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 12a9 9 0 1 0 3-6.7L3 8"/><path d="M3 3v5h5"/></svg>`;

/**
 * Pure-code SVG + Canvas recreation of the BandPilot IELTS CDI intro animation.
 * Plays automatically at 60fps with zero video files or play buttons.
 */
export async function introView(root, { profile } = {}) {
  const isLoggedIn = Boolean(profile?.id);
  const firstName = (profile?.full_name || '').trim().split(/\s+/)[0] || '';

  const enterDestination = () => {
    markLandingIntroSeen();
    markIntroSeen(profile?.id || null);
    nav(isLoggedIn ? '/' : '/login');
  };

  root.innerHTML = `
  <style>
    .bp-intro-root {
      position: relative;
      min-height: 100vh;
      width: 100%;
      overflow: hidden;
      background:
        radial-gradient(circle at 50% 46%, rgba(42, 92, 34, 0.34) 0%, rgba(11, 22, 14, 0.92) 48%, #040806 100%);
      color: #eef5ef;
      user-select: none;
    }

    /* Subtle rotating volumetric light beams behind the emblem */
    .bp-rays {
      position: absolute;
      inset: -40%;
      background:
        conic-gradient(
          from 20deg at 50% 50%,
          transparent 0deg,
          rgba(118, 228, 52, 0.08) 18deg,
          transparent 44deg,
          rgba(78, 162, 214, 0.06) 82deg,
          transparent 118deg,
          rgba(142, 228, 44, 0.10) 156deg,
          transparent 192deg,
          rgba(82, 178, 212, 0.05) 235deg,
          transparent 280deg,
          rgba(142, 228, 44, 0.09) 322deg,
          transparent 360deg
        );
      filter: blur(28px);
      animation: bp-rays-spin 28s linear infinite;
      pointer-events: none;
    }

    @keyframes bp-rays-spin {
      from { transform: rotate(0deg) scale(1); }
      50%  { transform: rotate(180deg) scale(1.06); }
      to   { transform: rotate(360deg) scale(1); }
    }

    /* Emblem entrance & breathing glow */
    .bp-emblem-wrap {
      position: relative;
      width: min(76vw, 430px);
      height: min(76vw, 430px);
      display: grid;
      place-items: center;
      opacity: 0;
      transform: scale(0.86);
      animation: bp-emblem-in 0.75s cubic-bezier(0.16, 1, 0.3, 1) 0.05s forwards;
    }

    @keyframes bp-emblem-in {
      0%   { opacity: 0; transform: scale(0.84); filter: brightness(0.45); }
      60%  { opacity: 1; transform: scale(1.02); filter: brightness(1.08); }
      100% { opacity: 1; transform: scale(1);    filter: brightness(1); }
    }

    .bp-emblem-glow {
      position: absolute;
      inset: 8%;
      border-radius: 9999px;
      background: radial-gradient(circle, rgba(142, 228, 44, 0.28) 0%, rgba(142, 228, 44, 0.06) 52%, transparent 74%);
      filter: blur(22px);
      opacity: 0;
      animation: bp-glow-ignite 0.9s ease-out 0.3s forwards, bp-glow-pulse 2.8s ease-in-out 1.2s infinite;
      pointer-events: none;
    }

    @keyframes bp-glow-ignite {
      from { opacity: 0; transform: scale(0.85); }
      to   { opacity: 1; transform: scale(1); }
    }
    @keyframes bp-glow-pulse {
      0%, 100% { opacity: 0.72; transform: scale(1); }
      50%      { opacity: 1;    transform: scale(1.08); }
    }

    /* Soundwave arcs pulsing out from headphones */
    .bp-wave {
      opacity: 0;
      transform-box: fill-box;
      transform-origin: center;
      animation: bp-wave-pulse 2.2s ease-out infinite;
    }
    .bp-wave-1 { animation-delay: 0.45s; }
    .bp-wave-2 { animation-delay: 0.72s; }
    .bp-wave-3 { animation-delay: 0.98s; }

    @keyframes bp-wave-pulse {
      0%   { opacity: 0;   transform: scale(0.92); }
      25%  { opacity: 0.95; }
      75%  { opacity: 0.35; }
      100% { opacity: 0;   transform: scale(1.1); }
    }

    /* Typography & CTA staged reveals */
    .bp-reveal {
      opacity: 0;
      transform: translateY(14px);
      transition: opacity 0.8s cubic-bezier(0.16, 1, 0.3, 1), transform 0.8s cubic-bezier(0.16, 1, 0.3, 1);
    }
    .bp-reveal.is-visible {
      opacity: 1;
      transform: translateY(0);
    }

    .bp-cta-btn {
      background: linear-gradient(135deg, #8ee42c 0%, #5ec71a 100%);
      color: #071306;
      box-shadow:
        0 0 28px rgba(142, 228, 44, 0.42),
        0 10px 26px rgba(0, 0, 0, 0.45),
        inset 0 1px 1px rgba(255, 255, 255, 0.55);
      transition: transform 0.18s ease, box-shadow 0.2s ease, filter 0.2s ease;
    }
    .bp-cta-btn:hover {
      transform: translateY(-2px) scale(1.02);
      box-shadow:
        0 0 38px rgba(142, 228, 44, 0.62),
        0 14px 32px rgba(0, 0, 0, 0.55),
        inset 0 1px 2px rgba(255, 255, 255, 0.7);
      filter: brightness(1.05);
    }
    .bp-cta-btn:active {
      transform: scale(0.98);
    }

    .bp-glass-btn {
      background: rgba(255, 255, 255, 0.06);
      border: 1px solid rgba(142, 228, 44, 0.24);
      color: rgba(238, 245, 239, 0.9);
      backdrop-filter: blur(10px);
      transition: background 0.18s ease, border-color 0.18s ease, transform 0.15s ease;
    }
    .bp-glass-btn:hover {
      background: rgba(142, 228, 44, 0.14);
      border-color: rgba(142, 228, 44, 0.55);
    }
  </style>

  <div class="bp-intro-root flex flex-col justify-between px-5 py-6 sm:px-8 sm:py-7">
    <!-- Volumetric background rays -->
    <div class="bp-rays"></div>

    <!-- Full-viewport 60fps Canvas: bokeh dust, neon jet, plasma ribbon & stardust sparks -->
    <canvas id="bpIntroCanvas" class="pointer-events-none fixed inset-0 z-20 h-full w-full"></canvas>

    <!-- Top Utility Bar -->
    <header class="relative z-30 mx-auto flex w-full max-w-5xl items-center justify-between">
      <div class="flex items-center gap-2.5">
        <span class="h-2.5 w-2.5 rounded-full bg-[#8ee42c] shadow-[0_0_12px_#8ee42c]"></span>
        <span class="font-mono text-[11px] font-semibold uppercase tracking-[0.24em] text-white/65">
          BandPilot · CDI Engine
        </span>
      </div>

      <div class="flex items-center gap-2">
        <button id="bpIntroReplay" type="button"
          class="bp-glass-btn flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-semibold cursor-pointer">
          ${REPLAY_SVG}
          <span class="hidden sm:inline">Replay</span>
        </button>
        <button id="bpIntroSkip" type="button"
          class="bp-glass-btn flex items-center gap-1.5 rounded-full px-4 py-1.5 text-xs font-semibold cursor-pointer">
          <span>${isLoggedIn ? 'Skip' : 'Sign In'}</span>
          ${ARROW_SVG}
        </button>
      </div>
    </header>

    <!-- Centerpiece Animated Metallic Emblem -->
    <main class="relative z-10 flex flex-1 flex-col items-center justify-center gap-6 py-4">
      <div id="bpEmblemAnchor" class="bp-emblem-wrap">
        <div class="bp-emblem-glow"></div>

        <!-- Crisp Vector Emblem SVG -->
        <svg id="bpEmblemSvg" viewBox="0 0 520 520" class="relative z-10 h-full w-full drop-shadow-[0_24px_50px_rgba(0,0,0,0.85)]" role="img" aria-label="BandPilot IELTS CDI Animated Emblem">
          <defs>
            <!-- Brushed dark metal gradients -->
            <radialGradient id="metalOuter" cx="38%" cy="28%" r="72%">
              <stop offset="0%" stop-color="#333e38" />
              <stop offset="45%" stop-color="#1a221e" />
              <stop offset="100%" stop-color="#0b100d" />
            </radialGradient>
            <radialGradient id="metalInner" cx="50%" cy="35%" r="65%">
              <stop offset="0%" stop-color="#202a24" />
              <stop offset="70%" stop-color="#101713" />
              <stop offset="100%" stop-color="#070c09" />
            </radialGradient>
            <linearGradient id="rimShine" x1="15%" y1="10%" x2="85%" y2="90%">
              <stop offset="0%" stop-color="#6b8072" stop-opacity="0.7" />
              <stop offset="38%" stop-color="#26312b" stop-opacity="0.3" />
              <stop offset="72%" stop-color="#8ee42c" stop-opacity="0.35" />
              <stop offset="100%" stop-color="#141c17" stop-opacity="0.8" />
            </linearGradient>
            <linearGradient id="brandTextGrad" x1="0%" y1="0%" x2="100%" y2="0%">
              <stop offset="0%" stop-color="#e9f2ec" />
              <stop offset="52%" stop-color="#d2ebd9" />
              <stop offset="100%" stop-color="#9be83b" />
            </linearGradient>
            <linearGradient id="limeGlowGrad" x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stop-color="#b8ff54" />
              <stop offset="100%" stop-color="#58c718" />
            </linearGradient>
            <linearGradient id="screenBg" x1="0%" y1="0%" x2="0%" y2="100%">
              <stop offset="0%" stop-color="#0d1b12" />
              <stop offset="100%" stop-color="#060e08" />
            </linearGradient>
            <filter id="neonBloom" x="-40%" y="-40%" width="180%" height="180%">
              <feGaussianBlur stdDeviation="4" result="blur" />
              <feMerge>
                <feMergeNode in="blur" />
                <feMergeNode in="SourceGraphic" />
              </feMerge>
            </filter>

            <!-- Curved text paths -->
            <path id="bpTopArc" d="M 118,262 A 142,142 0 1,1 402,262" />
            <path id="bpBotArc" d="M 102,272 A 158,158 0 0,0 418,272" />
          </defs>

          <!-- Outer Sound Waves (Left & Right) -->
          <g fill="none" stroke="#8ee42c" stroke-linecap="round" filter="url(#neonBloom)">
            <!-- Left arcs -->
            <path class="bp-wave bp-wave-1" d="M 76,222 A 54,54 0 0,0 76,298" stroke-width="3.5" />
            <path class="bp-wave bp-wave-2" d="M 52,202 A 76,76 0 0,0 52,318" stroke-width="3" />
            <path class="bp-wave bp-wave-3" d="M 28,184 A 98,98 0 0,0 28,336" stroke-width="2.5" />
            <!-- Right arcs -->
            <path class="bp-wave bp-wave-1" d="M 444,222 A 54,54 0 0,1 444,298" stroke-width="3.5" />
            <path class="bp-wave bp-wave-2" d="M 468,202 A 76,76 0 0,1 468,318" stroke-width="3" />
            <path class="bp-wave bp-wave-3" d="M 492,184 A 98,98 0 0,1 492,336" stroke-width="2.5" />
          </g>

          <!-- Metallic Bezel Rings -->
          <circle cx="260" cy="260" r="204" fill="url(#metalOuter)" stroke="url(#rimShine)" stroke-width="4" />
          <circle cx="260" cy="260" r="186" fill="none" stroke="#080c0a" stroke-width="6" />
          <circle cx="260" cy="260" r="180" fill="url(#metalInner)" stroke="#2d3a33" stroke-width="1.5" />
          <circle cx="260" cy="260" r="118" fill="none" stroke="#223027" stroke-width="2" />

          <!-- Curved Typography: BANDPILOT & IELTS CDI -->
          <text fill="url(#brandTextGrad)" font-family="'Plus Jakarta Sans', 'Inter', sans-serif" font-size="35" font-weight="800" letter-spacing="6.5">
            <textPath href="#bpTopArc" startOffset="50%" text-anchor="middle">BANDPILOT</textPath>
          </text>
          <text fill="#8ee42c" font-family="'Plus Jakarta Sans', 'Inter', sans-serif" font-size="30" font-weight="800" letter-spacing="8" filter="url(#neonBloom)">
            <textPath href="#bpBotArc" startOffset="50%" text-anchor="middle">IELTS CDI</textPath>
          </text>

          <!-- Headphones (Left & Right Earcups) -->
          <g>
            <!-- Headband inner arc -->
            <path d="M 142,248 A 118,118 0 0,1 378,248" fill="none" stroke="#2d3832" stroke-width="10" stroke-linecap="round" />
            <path d="M 144,248 A 116,116 0 0,1 376,248" fill="none" stroke="#8ee42c" stroke-opacity="0.3" stroke-width="2" stroke-linecap="round" />

            <!-- Left Earcup -->
            <rect x="116" y="218" width="24" height="84" rx="12" fill="#18201c" stroke="#394840" stroke-width="2" />
            <rect x="136" y="226" width="12" height="68" rx="6" fill="#0d1310" />
            <rect x="122" y="232" width="4" height="56" rx="2" fill="#8ee42c" filter="url(#neonBloom)" />

            <!-- Right Earcup -->
            <rect x="380" y="218" width="24" height="84" rx="12" fill="#18201c" stroke="#394840" stroke-width="2" />
            <rect x="372" y="226" width="12" height="68" rx="6" fill="#0d1310" />
            <rect x="394" y="232" width="4" height="56" rx="2" fill="#8ee42c" filter="url(#neonBloom)" />
          </g>

          <!-- Center CDI Monitor Frame -->
          <g>
            <rect x="174" y="196" width="172" height="114" rx="12" fill="url(#screenBg)" stroke="#3b4d42" stroke-width="3" />
            <rect x="180" y="202" width="160" height="102" rx="8" fill="none" stroke="#8ee42c" stroke-opacity="0.22" stroke-width="1" />
            <!-- Monitor stand -->
            <path d="M 244,310 L 276,310 L 284,322 L 236,322 Z" fill="#222d27" />
            <rect x="220" y="322" width="80" height="5" rx="2.5" fill="#324038" />

            <!-- Live 9-Column Segmented LED Equalizer (driven at 60fps in JS) -->
            <g id="bpEqBars" filter="url(#neonBloom)"></g>
          </g>

          <!-- Live Oscilloscope Audio Waveform (driven at 60fps in JS) -->
          <path id="bpWaveform" d="" fill="none" stroke="#9ef53d" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" filter="url(#neonBloom)" />
        </svg>
      </div>

      <!-- Staged Headline + Enter CTA (reveals smoothly during the finale) -->
      <div id="bpIntroCopy" class="bp-reveal relative z-30 flex flex-col items-center text-center max-w-lg px-2">
        <p class="font-mono text-[11px] font-bold uppercase tracking-[0.26em] text-[#9be83b]">
          ${firstName ? `Welcome aboard, ${firstName}` : 'Computer-Delivered IELTS'}
        </p>
        <h1 class="mt-2 font-display text-2xl font-extrabold tracking-tight text-white sm:text-3xl">
          Precision practice. Real exam feel.
        </h1>
        <p class="mt-1.5 text-xs text-white/60 sm:text-sm">
          Listening · Reading · Writing · Speaking — synchronized in one focused cockpit.
        </p>

        <button id="bpIntroEnter" type="button"
          class="bp-cta-btn mt-5 flex items-center gap-2.5 rounded-full px-8 py-3.5 text-sm font-extrabold tracking-wide cursor-pointer">
          <span>${isLoggedIn ? 'Enter My Portal' : 'Launch BandPilot'}</span>
          ${ARROW_SVG}
        </button>
      </div>
    </main>

    <!-- Bottom Progress Line -->
    <footer class="relative z-30 mx-auto flex w-full max-w-md flex-col items-center gap-2">
      <div class="h-1 w-full overflow-hidden rounded-full bg-white/10">
        <div id="bpIntroProgress" class="h-full w-0 rounded-full bg-gradient-to-r from-[#58c718] via-[#9be83b] to-[#d9ff9e]"></div>
      </div>
      <span class="font-mono text-[10px] tracking-[0.2em] uppercase text-white/40">BandPilot IELTS CDI</span>
    </footer>
  </div>`;

  const canvas = qs('#bpIntroCanvas', root);
  const ctx = canvas.getContext('2d');
  const eqGroup = qs('#bpEqBars', root);
  const wavePath = qs('#bpWaveform', root);
  const emblemAnchor = qs('#bpEmblemAnchor', root);
  const copyEl = qs('#bpIntroCopy', root);
  const progressBar = qs('#bpIntroProgress', root);

  // Build 9 LED EQ columns x 10 segments inside the SVG screen
  const COLS = 9;
  const ROWS = 10;
  const colSegments = [];
  const ns = 'http://www.w3.org/2000/svg';
  for (let c = 0; c < COLS; c++) {
    const segs = [];
    const x = 191 + c * 15.6;
    for (let r = 0; r < ROWS; r++) {
      const rect = document.createElementNS(ns, 'rect');
      const y = 290 - r * 8.4;
      rect.setAttribute('x', x.toFixed(1));
      rect.setAttribute('y', y.toFixed(1));
      rect.setAttribute('width', '11.5');
      rect.setAttribute('height', '5.8');
      rect.setAttribute('rx', '1.6');
      rect.setAttribute('fill', r >= 8 ? '#d4ff8a' : r >= 5 ? '#9be83b' : '#4ade50');
      rect.setAttribute('opacity', '0.12');
      eqGroup.appendChild(rect);
      segs.push(rect);
    }
    colSegments.push(segs);
  }

  // Resize canvas cleanly to devicePixelRatio
  let W = 0;
  let H = 0;
  let cx = 0;
  let cy = 0;
  let radius = 180;

  const resize = () => {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    W = window.innerWidth;
    H = window.innerHeight;
    canvas.width = Math.floor(W * dpr);
    canvas.height = Math.floor(H * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const rect = emblemAnchor.getBoundingClientRect();
    cx = rect.left + rect.width / 2;
    cy = rect.top + rect.height / 2;
    radius = rect.width * 0.48;
  };
  resize();
  window.addEventListener('resize', resize);

  // Ambient floating bokeh particles
  const bokeh = Array.from({ length: 48 }, () => ({
    x: Math.random() * window.innerWidth,
    y: Math.random() * window.innerHeight,
    r: 1.2 + Math.random() * 3.8,
    vx: (Math.random() - 0.5) * 0.25,
    vy: -0.15 - Math.random() * 0.35,
    alpha: 0.12 + Math.random() * 0.35,
    lime: Math.random() > 0.45,
  }));

  // Jet ribbon trail & wingtip sparks
  let trail = [];
  let sparks = [];
  let startTime = performance.now();
  let revealedCopy = false;
  let autoEntered = false;
  let manualReplay = false;
  let rafId = 0;
  const INTRO_DURATION = 4.0; // Crisp 4-second hero sequence

  const resetSequence = () => {
    startTime = performance.now();
    trail = [];
    sparks = [];
    revealedCopy = false;
    autoEntered = false;
    manualReplay = true;
    copyEl.classList.remove('is-visible');
  };

  // Compute the 4-second jet flight path that swoops around the emblem and docks in place
  function getJetState(t) {
    const restX = cx + radius * 0.42;
    const restY = cy - radius * 0.34;
    const restAngle = -0.66; // Iconic BandPilot upward-right diagonal heading

    if (t < 0.42) return null;
    const f = t - 0.42;

    // Phase 1 (0.42s -> 2.75s): Fast, sweeping orbital loop around the emblem
    if (f < 2.33) {
      const p = f / 2.33;
      const angle = Math.PI * 0.78 - p * Math.PI * 2.05;
      const rx = radius * (1.24 - 0.14 * p);
      const ry = radius * (0.96 - 0.1 * p);
      const x = cx + Math.cos(angle) * rx;
      const y = cy + Math.sin(angle) * ry;
      const scale = 0.88 + 0.18 * Math.sin(p * Math.PI);
      return { x, y, scale, alpha: Math.min(1, f * 5), docked: false };
    }

    // Phase 2 (2.75s -> 3.45s): Smoothly swoop inward and dock onto its BandPilot spot
    if (f < 3.03) {
      const p = (f - 2.33) / 0.7;
      const ease = 1 - Math.pow(1 - p, 3);
      const startAngle = Math.PI * 0.78 - Math.PI * 2.05;
      const sx = cx + Math.cos(startAngle) * radius * 1.1;
      const sy = cy + Math.sin(startAngle) * radius * 0.86;
      const x = sx + (restX - sx) * ease;
      const y = sy + (restY - sy) * ease;
      return { x, y, scale: 0.92 + 0.08 * ease, alpha: 1, docked: false, targetAngle: restAngle, blend: ease };
    }

    // Phase 3 (3.45s+): Docked cleanly in place on the BandPilot emblem
    return { x: restX, y: restY, scale: 1, alpha: 1, docked: true, fixedAngle: restAngle };
  }

  // Draw sleek vector jet directly on canvas at (x, y) oriented along heading angle
  function drawJet(x, y, angle, scale, alpha) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(angle);
    ctx.scale(scale, scale);
    ctx.globalAlpha = alpha;

    // Outer neon aura
    ctx.shadowColor = '#8ee42c';
    ctx.shadowBlur = 22;

    // Fuselage & swept delta wings
    ctx.fillStyle = '#e8ffd0';
    ctx.beginPath();
    ctx.moveTo(22, 0);          // nose
    ctx.lineTo(6, -4.5);
    ctx.lineTo(-6, -20);        // left wingtip
    ctx.lineTo(-11, -18);
    ctx.lineTo(-4, -4.5);
    ctx.lineTo(-16, -3);
    ctx.lineTo(-21, -9);        // left tailfin
    ctx.lineTo(-23, -8);
    ctx.lineTo(-19, 0);         // tail
    ctx.lineTo(-23, 8);         // right tailfin
    ctx.lineTo(-21, 9);
    ctx.lineTo(-16, 3);
    ctx.lineTo(-4, 4.5);
    ctx.lineTo(-11, 18);
    ctx.lineTo(-6, 20);         // right wingtip
    ctx.lineTo(6, 4.5);
    ctx.closePath();
    ctx.fill();

    // Electric lime edge highlight
    ctx.strokeStyle = '#9be83b';
    ctx.lineWidth = 1.4;
    ctx.stroke();

    // Bright thruster core
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(-19, 0, 3.2, 0, Math.PI * 2);
    ctx.fill();

    ctx.restore();
  }

  function tick(now) {
    const t = (now - startTime) / 1000;

    // Reveal the headline + Enter CTA cleanly around 1.2s
    if (!revealedCopy && t >= 1.2) {
      revealedCopy = true;
      copyEl.classList.add('is-visible');
    }

    // Update bottom progress bar
    progressBar.style.width = `${Math.min(100, (t / INTRO_DURATION) * 100)}%`;

    // On first automatic landing, smoothly transition to Sign In right after the 4s intro completes
    if (!isLoggedIn && !manualReplay && !autoEntered && t >= INTRO_DURATION + 0.15) {
      autoEntered = true;
      const rootEl = qs('.bp-intro-root', root);
      if (rootEl) {
        rootEl.style.transition = 'opacity 0.4s ease';
        rootEl.style.opacity = '0';
      }
      setTimeout(enterDestination, 400);
      return;
    }

    // 1. Animate 9-column LED Equalizer bars inside the emblem
    const eqIntensity = Math.min(1, Math.max(0, (t - 0.18) / 0.55));
    for (let c = 0; c < COLS; c++) {
      const wave =
        0.5 +
        0.28 * Math.sin(t * 5.2 + c * 0.85) +
        0.22 * Math.cos(t * 8.4 - c * 1.3);
      const activeRows = Math.round(wave * ROWS * eqIntensity);
      for (let r = 0; r < ROWS; r++) {
        colSegments[c][r].setAttribute('opacity', r < activeRows ? '0.95' : '0.1');
      }
    }

    // 2. Animate Oscilloscope Waveform across the center of the emblem
    const pts = [];
    const samples = 42;
    const xStart = 132;
    const xEnd = 388;
    const yMid = 312;
    for (let i = 0; i <= samples; i++) {
      const u = i / samples;
      const x = xStart + u * (xEnd - xStart);
      const envelope = Math.sin(u * Math.PI);
      const spike =
        Math.sin(u * 26 - t * 11) * 14 +
        Math.sin(u * 54 + t * 16) * 8 +
        Math.cos(u * 12 - t * 6) * 5;
      const y = yMid + spike * envelope * envelope * eqIntensity;
      pts.push(`${i === 0 ? 'M' : 'L'} ${x.toFixed(1)},${y.toFixed(1)}`);
    }
    wavePath.setAttribute('d', pts.join(' '));

    // 3. Render Canvas layer (bokeh, glowing ribbon trail, stardust sparks, jet)
    ctx.clearRect(0, 0, W, H);

    // Bokeh dust
    for (const b of bokeh) {
      b.x += b.vx;
      b.y += b.vy;
      if (b.y < -10) { b.y = H + 10; b.x = Math.random() * W; }
      if (b.x < -10) b.x = W + 10;
      if (b.x > W + 10) b.x = -10;
      ctx.beginPath();
      ctx.arc(b.x, b.y, b.r, 0, Math.PI * 2);
      ctx.fillStyle = b.lime
        ? `rgba(155, 232, 59, ${b.alpha})`
        : `rgba(210, 235, 225, ${b.alpha * 0.65})`;
      ctx.fill();
    }

    // Update & render jet + luminous plasma ribbon
    const jet = getJetState(t);
    if (jet) {
      const prev = trail[trail.length - 1];
      let angle = jet.fixedAngle ?? (prev ? Math.atan2(jet.y - prev.y, jet.x - prev.x) : -0.66);
      if (jet.blend != null && jet.targetAngle != null) {
        let diff = jet.targetAngle - angle;
        while (diff > Math.PI) diff -= Math.PI * 2;
        while (diff < -Math.PI) diff += Math.PI * 2;
        angle += diff * jet.blend;
      }

      if (!jet.docked) {
        trail.push({ x: jet.x, y: jet.y });
        if (trail.length > 40) trail.shift();

        // Emit glowing emerald-lime sparks while flying
        for (let k = 0; k < 3; k++) {
          sparks.push({
            x: jet.x + (Math.random() - 0.5) * 9,
            y: jet.y + (Math.random() - 0.5) * 9,
            vx: (Math.random() - 0.5) * 1.8 - Math.cos(angle) * 0.9,
            vy: (Math.random() - 0.5) * 1.8 - Math.sin(angle) * 0.9,
            r: 1 + Math.random() * 2.2,
            life: 1,
            decay: 0.02 + Math.random() * 0.02,
          });
        }
      } else if (trail.length > 0) {
        // Taper the ribbon smoothly once the jet docks in place
        trail.shift();
        if (trail.length > 0) trail.shift();
      }

      // Draw additive neon plasma ribbon
      if (trail.length > 1) {
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        for (let i = 1; i < trail.length; i++) {
          const p0 = trail[i - 1];
          const p1 = trail[i];
          const ratio = i / trail.length;
          ctx.beginPath();
          ctx.moveTo(p0.x, p0.y);
          ctx.lineTo(p1.x, p1.y);
          ctx.strokeStyle = `rgba(142, 228, 44, ${ratio * 0.72})`;
          ctx.lineWidth = ratio * 9.0;
          ctx.lineCap = 'round';
          ctx.stroke();

          ctx.beginPath();
          ctx.moveTo(p0.x, p0.y);
          ctx.lineTo(p1.x, p1.y);
          ctx.strokeStyle = `rgba(235, 255, 200, ${ratio * 0.85})`;
          ctx.lineWidth = ratio * 2.8;
          ctx.lineCap = 'round';
          ctx.stroke();
        }
        ctx.restore();
      }

      // Draw jet on top of ribbon (stays docked cleanly in its spot once landed)
      drawJet(jet.x, jet.y, angle, jet.scale, jet.alpha);
    }

    // Update & render stardust sparks
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (let i = sparks.length - 1; i >= 0; i--) {
      const s = sparks[i];
      s.x += s.vx;
      s.y += s.vy;
      s.vx *= 0.985;
      s.vy *= 0.985;
      s.life -= s.decay;
      if (s.life <= 0) { sparks.splice(i, 1); continue; }
      ctx.beginPath();
      ctx.arc(s.x, s.y, s.r * s.life, 0, Math.PI * 2);
      ctx.fillStyle = `rgba(174, 255, 92, ${s.life * 0.9})`;
      ctx.fill();
    }
    ctx.restore();

    rafId = requestAnimationFrame(tick);
  }

  rafId = requestAnimationFrame(tick);

  qs('#bpIntroSkip', root).onclick = enterDestination;
  qs('#bpIntroEnter', root).onclick = enterDestination;
  qs('#bpIntroReplay', root).onclick = resetSequence;

  return () => {
    cancelAnimationFrame(rafId);
    window.removeEventListener('resize', resize);
  };
}
