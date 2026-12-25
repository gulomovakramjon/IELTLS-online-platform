import { supabase } from '../lib/supabaseClient.js';
import { qs, nav } from '../lib/ui.js';
import { logActivity } from '../lib/presence.js';
import { markIntroPending } from './intro.js';

const LOGO_SVG = `
<svg viewBox="0 0 120 120" class="w-full h-full block" role="img" aria-label="BandPilot IELTS CDI Logo">
  <defs>
    <path id="topArc" d="M 22,60 A 38,38 0 1,1 98,60" />
    <path id="bottomArc" d="M 20,62 A 40,40 0 0,0 100,62" />
  </defs>
  <circle cx="60" cy="60" r="58" class="logo-badge-bg" />
  <circle cx="60" cy="60" r="52" fill="none" stroke="#8ee42c" stroke-width="1.5" stroke-opacity="0.35" />
  <text fill="#9be83b" font-size="9.5" font-weight="800" letter-spacing="2.4">
    <textPath href="#topArc" startOffset="50%" text-anchor="middle">BANDPILOT</textPath>
  </text>
  <text fill="#8ee42c" fill-opacity="0.85" font-size="8.2" font-weight="700" letter-spacing="2.2">
    <textPath href="#bottomArc" startOffset="50%" text-anchor="middle">IELTS CDI</textPath>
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
const ARROW_SVG = `<svg class="w-4 h-4 text-white" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12h14"/><path d="m12 5 7 7-7 7"/></svg>`;

export async function loginView(root) {
  let allowSignup = true;
  try {
    const { data } = await supabase.from('platform_settings').select('allow_public_signup').eq('id', 1).maybeSingle();
    if (data && data.allow_public_signup === false) allowSignup = false;
  } catch { /* fallback */ }

  let mode = 'in'; // 'in' | 'up' | 'reset'
  const isDarkInit = document.documentElement.dataset.theme === 'dark';

  root.innerHTML = `
  <div class="bp-auth-page flex items-center justify-center px-4 py-10">
    <!-- Ambient Neumorphic Lime Orbs -->
    <div class="orb w-60 h-60 -top-16 -left-16"></div>
    <div class="orb w-32 h-32 top-28 -right-8" style="animation-delay: 2.2s;"></div>
    <div class="orb w-52 h-52 -bottom-24 -right-12" style="animation-delay: 4.5s;"></div>

    <!-- Day / Night Mode Switcher (Top Right) -->
    <div class="fixed top-5 right-5 z-20">
      <button id="themeToggle" type="button" aria-label="Toggle Day and Night Theme"
        class="neu-pill-toggle flex items-center gap-2 px-4 py-2.5 rounded-full text-xs font-bold tracking-wide cursor-pointer">
        <span id="themeIcon" class="text-[#7ed321]">${isDarkInit ? MOON_SVG : SUN_SVG}</span>
        <span id="themeLabel">${isDarkInit ? 'Night Mode' : 'Day Mode'}</span>
      </button>
    </div>

    <!-- Main Login Card -->
    <main class="neu-card relative z-10 w-full max-w-[420px] rounded-[36px] px-7 py-9 sm:px-9">
      <!-- Circular BandPilot Emblem -->
      <div class="bp-enter flex justify-center mb-5">
        <div class="neu-logo-ring w-24 h-24 aspect-square shrink-0 rounded-full flex items-center justify-center p-2 cursor-pointer">
          <div class="w-full h-full aspect-square shrink-0 rounded-full overflow-hidden flex items-center justify-center">
            ${LOGO_SVG}
          </div>
        </div>
      </div>

      <!-- Clean Header -->
      <div class="bp-enter bp-delay-1 text-center mb-6">
        <h1 id="headingTitle" class="text-[26px] font-extrabold tracking-tight" style="color: var(--text-main);">Welcome to BandPilot</h1>
        <p id="headingSubtitle" class="text-xs font-semibold tracking-[0.2em] uppercase mt-1.5" style="color: var(--text-muted);">SIGN IN TO CONTINUE</p>
      </div>

      <!-- Login / Register / Reset Form -->
      <form id="loginForm" class="space-y-4" novalidate>
        <div id="nameGroup" class="hidden">
          <div class="neu-input-wrap flex items-center rounded-2xl px-4">
            <svg class="w-5 h-5 shrink-0 mr-3" style="color: var(--text-muted);" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
              <path d="M19 21v-2a4 4 0 0 0-4-4H9a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/>
            </svg>
            <input id="nameInput" type="text" placeholder="Full Name" autocomplete="name"
              style="color: var(--text-main);" class="w-full bg-transparent py-3.5 text-sm font-medium placeholder-[#8795a1] focus:outline-none" />
          </div>
        </div>

        <div class="bp-enter bp-delay-2">
          <div class="neu-input-wrap flex items-center rounded-2xl px-4">
            <svg class="w-5 h-5 shrink-0 mr-3" style="color: var(--text-muted);" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
              <rect width="20" height="16" x="2" y="4" rx="3"/><path d="m22 7-8.97 5.7a1.94 1.94 0 0 1-2.06 0L2 7"/>
            </svg>
            <input id="emailInput" type="email" required placeholder="Email Address" autocomplete="email"
              style="color: var(--text-main);" class="w-full bg-transparent py-3.5 text-sm font-medium placeholder-[#8795a1] focus:outline-none" />
          </div>
        </div>

        <div id="passwordGroup" class="bp-enter bp-delay-3">
          <div class="neu-input-wrap flex items-center rounded-2xl px-4">
            <svg class="w-5 h-5 shrink-0 mr-3" style="color: var(--text-muted);" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
              <rect width="18" height="11" x="3" y="11" rx="2" ry="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/>
            </svg>
            <input id="passwordInput" type="password" required placeholder="Password" autocomplete="current-password" minlength="6"
              style="color: var(--text-main);" class="w-full bg-transparent py-3.5 pr-2 text-sm font-medium placeholder-[#8795a1] focus:outline-none" />
            <button type="button" id="togglePassword" aria-label="Toggle password visibility"
              style="color: var(--text-muted);" class="hover:text-[#7ed321] transition-colors p-1.5 cursor-pointer focus:outline-none">
              <svg id="eyeIcon" class="w-5 h-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
                <path d="M9.88 9.88a3 3 0 1 0 4.24 4.24"/><path d="M10.73 5.08A10.43 10.43 0 0 1 12 5c7 0 10 7 10 7a13.16 13.16 0 0 1-1.67 2.68"/><path d="M6.61 6.61A13.526 13.526 0 0 0 2 12s3 7 10 7a9.74 9.74 0 0 0 5.39-1.61"/><line x1="2" x2="22" y1="2" y2="22"/>
              </svg>
            </button>
          </div>
        </div>

        <!-- Remember Me & Forgot Password -->
        <div id="optionsRow" class="bp-enter bp-delay-3 flex items-center justify-between text-xs pt-0.5 pb-1">
          <label class="flex items-center gap-2.5 cursor-pointer select-none font-medium" style="color: var(--text-main);">
            <input type="checkbox" id="rememberMe" checked class="neu-checkbox" />
            <span>Remember Me</span>
          </label>
          <button type="button" id="forgotBtn" class="font-semibold text-[#63b311] hover:text-[#4e910a] transition-colors cursor-pointer">
            Forgot Password?
          </button>
        </div>

        <!-- Full-Width Pill Lime Submit Button -->
        <div class="bp-enter bp-delay-4 pt-1">
          <button type="submit" id="submitBtn"
            class="btn-lime w-full py-3.5 px-5 rounded-full text-white font-bold text-base tracking-wide flex items-center justify-between cursor-pointer">
            <span class="w-8"></span>
            <span id="submitBtnText">Login</span>
            <span id="submitBtnBadge" class="btn-lime-arrow w-8 h-8 rounded-full flex items-center justify-center">${ARROW_SVG}</span>
          </button>
        </div>

        <!-- Mode Switcher Row -->
        <div id="modeSwitchRow" class="text-center pt-1 text-xs" style="color: var(--text-muted);">
          ${allowSignup ? `New to BandPilot? <button type="button" id="switchModeBtn" class="font-bold text-[#63b311] hover:underline cursor-pointer">Create Account</button>` : ''}
        </div>
        <div id="backToLoginRow" class="hidden text-center pt-1">
          <button type="button" id="backToLoginBtn" class="text-xs font-semibold text-[#63b311] hover:underline cursor-pointer">
            ← Back to Sign In
          </button>
        </div>
      </form>

      <!-- Inline Feedback Toast -->
      <div id="feedbackBanner" class="hidden mt-4 text-center text-xs font-semibold py-2.5 px-4 rounded-2xl transition-all" role="alert"></div>

      <!-- Clean Divider & Google OAuth -->
      <div id="socialSection" class="bp-enter bp-delay-5">
        <div class="flex items-center gap-3 my-6">
          <div class="h-[1px] flex-1" style="background-color: var(--divider-line);"></div>
          <span class="text-[10px] font-bold tracking-[0.18em] uppercase" style="color: var(--text-muted);">OR CONTINUE WITH</span>
          <div class="h-[1px] flex-1" style="background-color: var(--divider-line);"></div>
        </div>

        <button type="button" id="googleBtn"
          class="btn-google w-full py-3.5 px-5 rounded-2xl flex items-center justify-center gap-3 text-sm font-bold cursor-pointer">
          <svg class="w-5 h-5 shrink-0" viewBox="0 0 24 24">
            <path fill="#4285F4" d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z"/>
            <path fill="#34A853" d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24Z"/>
            <path fill="#FBBC05" d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14Z"/>
            <path fill="#EA4335" d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96Z"/>
          </svg>
          <span id="googleBtnText">Continue with Google</span>
        </button>

        <div class="mt-5 text-center">
          <a href="#/intro" class="inline-flex items-center gap-1.5 text-xs font-bold transition-colors hover:text-[#7ed321]" style="color: var(--text-muted);">
            <svg class="w-3.5 h-3.5 text-[#7ed321]" viewBox="0 0 24 24" fill="currentColor"><path d="M8 5.14v14l11-7-11-7z"/></svg>
            <span>Watch Platform Intro</span>
          </a>
        </div>
      </div>
    </main>
  </div>`;

  const themeToggle = qs('#themeToggle', root);
  const themeIcon = qs('#themeIcon', root);
  const themeLabel = qs('#themeLabel', root);
  const headingTitle = qs('#headingTitle', root);
  const headingSubtitle = qs('#headingSubtitle', root);
  const loginForm = qs('#loginForm', root);
  const nameGroup = qs('#nameGroup', root);
  const nameInput = qs('#nameInput', root);
  const emailInput = qs('#emailInput', root);
  const passwordGroup = qs('#passwordGroup', root);
  const passwordInput = qs('#passwordInput', root);
  const togglePasswordBtn = qs('#togglePassword', root);
  const eyeIcon = qs('#eyeIcon', root);
  const optionsRow = qs('#optionsRow', root);
  const forgotBtn = qs('#forgotBtn', root);
  const modeSwitchRow = qs('#modeSwitchRow', root);
  const backToLoginRow = qs('#backToLoginRow', root);
  const backToLoginBtn = qs('#backToLoginBtn', root);
  const socialSection = qs('#socialSection', root);
  const submitBtn = qs('#submitBtn', root);
  const submitBtnText = qs('#submitBtnText', root);
  const submitBtnBadge = qs('#submitBtnBadge', root);
  const googleBtn = qs('#googleBtn', root);
  const googleBtnText = qs('#googleBtnText', root);
  const feedbackBanner = qs('#feedbackBanner', root);

  const showFeedback = (message, type = 'success') => {
    feedbackBanner.textContent = message;
    feedbackBanner.classList.remove('hidden', 'bg-red-500/15', 'text-red-500', 'bg-[#7ed321]/15', 'text-[#63b311]');
    if (type === 'error') feedbackBanner.classList.add('bg-red-500/15', 'text-red-500');
    else feedbackBanner.classList.add('bg-[#7ed321]/15', 'text-[#63b311]');
  };
  const hideFeedback = () => feedbackBanner.classList.add('hidden');

  const setMode = (next) => {
    mode = next;
    hideFeedback();
    if (mode === 'reset') {
      headingTitle.textContent = 'Reset Password';
      headingSubtitle.textContent = 'ENTER YOUR REGISTERED EMAIL';
      nameGroup.classList.add('hidden');
      passwordGroup.classList.add('hidden');
      optionsRow.classList.add('hidden');
      socialSection.classList.add('hidden');
      modeSwitchRow.classList.add('hidden');
      backToLoginRow.classList.remove('hidden');
      submitBtnText.textContent = 'Send Reset Link';
    } else if (mode === 'up') {
      headingTitle.textContent = 'Create Account';
      headingSubtitle.textContent = 'JOIN BANDPILOT IELTS CDI';
      nameGroup.classList.remove('hidden');
      passwordGroup.classList.remove('hidden');
      optionsRow.classList.add('hidden');
      socialSection.classList.remove('hidden');
      modeSwitchRow.classList.add('hidden');
      backToLoginRow.classList.remove('hidden');
      submitBtnText.textContent = 'Create Account';
    } else {
      headingTitle.textContent = 'Welcome to BandPilot';
      headingSubtitle.textContent = 'SIGN IN TO CONTINUE';
      nameGroup.classList.add('hidden');
      passwordGroup.classList.remove('hidden');
      optionsRow.classList.remove('hidden');
      socialSection.classList.remove('hidden');
      modeSwitchRow.classList.remove('hidden');
      backToLoginRow.classList.add('hidden');
      submitBtnText.textContent = 'Login';
    }
  };

  // 1. Day / Night Theme Toggle (persisted to bp-theme)
  themeToggle.onclick = () => {
    const next = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
    localStorage.setItem('bp-theme', next);
    document.documentElement.dataset.theme = next;
    themeLabel.textContent = next === 'dark' ? 'Night Mode' : 'Day Mode';
    themeIcon.innerHTML = next === 'dark' ? MOON_SVG : SUN_SVG;
  };

  // 2. Password Visibility Toggle
  togglePasswordBtn.onclick = () => {
    const hidden = passwordInput.type === 'password';
    passwordInput.type = hidden ? 'text' : 'password';
    eyeIcon.innerHTML = hidden
      ? `<path d="M2 12s3-7 10-7 10 7 10 7-3 7-10 7-10-7-10-7Z"/><circle cx="12" cy="12" r="3"/>`
      : `<path d="M9.88 9.88a3 3 0 1 0 4.24 4.24"/><path d="M10.73 5.08A10.43 10.43 0 0 1 12 5c7 0 10 7 10 7a13.16 13.16 0 0 1-1.67 2.68"/><path d="M6.61 6.61A13.526 13.526 0 0 0 2 12s3 7 10 7a9.74 9.74 0 0 0 5.39-1.61"/><line x1="2" x2="22" y1="2" y2="22"/>`;
  };

  // 3. Mode Switches
  forgotBtn.onclick = () => setMode('reset');
  backToLoginBtn.onclick = () => setMode('in');
  qs('#switchModeBtn', root)?.addEventListener('click', () => setMode('up'));

  // 4. Form Submit -> Supabase Auth
  loginForm.onsubmit = async (e) => {
    e.preventDefault();
    hideFeedback();
    const email = emailInput.value.trim();
    const password = passwordInput.value;
    const fullName = nameInput.value.trim();

    if (!email) return showFeedback('Please enter your email address.', 'error');

    if (mode === 'reset') {
      submitBtn.disabled = true;
      submitBtnText.textContent = 'Sending...';
      submitBtnBadge.innerHTML = `<div class="bp-spinner"></div>`;
      const { error } = await supabase.auth.resetPasswordForEmail(email, {
        redirectTo: window.location.origin + window.location.pathname,
      });
      submitBtn.disabled = false;
      submitBtnText.textContent = 'Send Reset Link';
      submitBtnBadge.innerHTML = ARROW_SVG;
      if (error) return showFeedback(error.message, 'error');
      return showFeedback(`Password reset link sent to ${email}`);
    }

    if (password.length < 6 || (mode === 'up' && !fullName)) {
      return showFeedback('Fill in every field (password: 6+ characters).', 'error');
    }

    submitBtn.disabled = true;
    submitBtnText.textContent = mode === 'up' ? 'Creating...' : 'Signing in...';
    submitBtnBadge.innerHTML = `<div class="bp-spinner"></div>`;

    if (mode === 'in') {
      const { error } = await supabase.auth.signInWithPassword({ email, password });
      if (error) {
        submitBtn.disabled = false;
        submitBtnText.textContent = 'Login';
        submitBtnBadge.innerHTML = ARROW_SVG;
        return showFeedback(error.message, 'error');
      }
      await logActivity('login', { email });
      nav('/');
    } else {
      const { data, error } = await supabase.auth.signUp({
        email,
        password,
        options: { data: { full_name: fullName } },
      });
      if (!error) markIntroPending();
      submitBtn.disabled = false;
      submitBtnText.textContent = 'Create Account';
      submitBtnBadge.innerHTML = ARROW_SVG;
      if (error) return showFeedback(error.message, 'error');
      if (data.session) {
        await logActivity('login', { email, signup: true });
        nav('/');
      } else {
        setMode('in');
        showFeedback('Account created! Check your email to confirm, then sign in.');
      }
    }
  };

  // 5. Google OAuth -> Supabase Auth
  googleBtn.onclick = async () => {
    hideFeedback();
    googleBtn.disabled = true;
    googleBtnText.textContent = 'Connecting to Google...';
    const { error } = await supabase.auth.signInWithOAuth({
      provider: 'google',
      options: { redirectTo: window.location.origin + window.location.pathname },
    });
    if (error) {
      googleBtn.disabled = false;
      googleBtnText.textContent = 'Continue with Google';
      const msg = /provider is not enabled/i.test(error.message)
        ? 'Google Sign-In is not enabled yet in Supabase Auth Providers.'
        : error.message;
      showFeedback(msg, 'error');
    }
  };
}
