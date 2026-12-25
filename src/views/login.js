import { supabase } from '../lib/supabaseClient.js';
import { esc, qs, qsa, nav } from '../lib/ui.js';
import { icon } from '../lib/icons.js';
import { brandWordmark, brandLogoImg } from '../lib/neu.js';
import { logActivity } from '../lib/presence.js';
import { markIntroPending } from './intro.js';

const THEMES = [
  ['light', 'Light', 'sun'],
  ['dark', 'Dark', 'moon'],
  ['contrast', 'CDI', 'contrast'],
];

export async function loginView(root) {
  let mode = 'in';
  let showPw = false;
  let allowSignup = true;
  try {
    const { data } = await supabase.from('platform_settings').select('allow_public_signup').eq('id', 1).maybeSingle();
    if (data && data.allow_public_signup === false) allowSignup = false;
  } catch { /* fallback to default */ }

  const curTheme = () => document.documentElement.dataset.theme || 'light';
  const setTheme = (t) => {
    localStorage.setItem('bp-theme', t);
    document.documentElement.dataset.theme = t;
    qsa('[data-login-theme]', root).forEach((b) => {
      const active = b.dataset.loginTheme === t;
      b.className = `inline-flex items-center gap-1 rounded-xl px-2.5 py-1.5 text-xs font-semibold cursor-pointer transition-all ${
        active ? 'neu-lime-pill' : 'text-[var(--bp-ink-secondary)] hover:text-[var(--bp-ink-primary)]'
      }`;
    });
  };

  const draw = (msg = '', kind = 'error') => {
    if (!allowSignup) mode = 'in';
    const activeTheme = curTheme();

    root.innerHTML = `
    <div class="relative flex min-h-screen flex-col overflow-x-hidden px-4 py-5 lg:px-8">
      <!-- Subtle concentric rings behind centered Sign-In card -->
      <div class="bp-ring-pulse pointer-events-none fixed left-1/2 top-1/2 -z-0 h-[540px] w-[540px] rounded-full border border-dashed border-muted/20"></div>
      <div class="bp-ring-pulse pointer-events-none fixed left-1/2 top-1/2 -z-0 h-[760px] w-[760px] rounded-full border border-muted/10" style="animation-delay:1.5s"></div>

      <!-- Minimal Top Bar: Brand Logo (Left) + Theme Switcher (Right) -->
      <header class="bp-enter relative z-10 mx-auto flex w-full max-w-6xl items-center justify-between gap-3">
        <a href="#/login">${brandWordmark('text-lg sm:text-xl')}</a>
        <div class="neu-inset flex items-center gap-0.5 rounded-2xl p-1" role="group" aria-label="Theme mode">
          ${THEMES.map(([id, lbl, ic]) => `<button type="button" data-login-theme="${id}" class="inline-flex items-center gap-1 rounded-xl px-2.5 py-1.5 text-xs font-semibold cursor-pointer transition-all ${activeTheme === id ? 'neu-lime-pill' : 'text-[var(--bp-ink-secondary)] hover:text-[var(--bp-ink-primary)]'}">${icon(ic, 'h-3.5 w-3.5')}<span class="hidden sm:inline">${lbl}</span></button>`).join('')}
        </div>
      </header>

      <!-- Centered Front-and-Center Sign-In / Registration Panel (Desktop + Mobile) -->
      <main class="relative z-10 mx-auto flex w-full max-w-md flex-1 flex-col items-center justify-center py-8 sm:py-10">
        <form id="f" class="bp-enter bp-delay-1 neu-raised w-full rounded-[28px] p-6 sm:p-8" novalidate>
          <div class="flex flex-col items-center text-center">
            ${brandLogoImg('h-20 w-20')}
            <h1 class="mt-4 font-display text-3xl font-bold uppercase tracking-wide text-[var(--bp-ink-primary)]">
              ${mode === 'in' ? 'Sign in with email' : 'Create your account'}
            </h1>
            <p class="mt-1.5 max-w-xs text-xs leading-relaxed text-[var(--bp-ink-secondary)] sm:text-sm">
              ${mode === 'in'
                ? 'Access your CDI IELTS mock exams, Daily Drills, and cloud-synced Study Tracker.'
                : 'Start practising Computer-Delivered IELTS with instant band scoring &amp; feedback.'}
            </p>
          </div>

          ${allowSignup ? `
          <div class="neu-inset mt-6 grid grid-cols-2 gap-1 rounded-2xl p-1">
            <button type="button" id="tab-in" class="rounded-xl py-2 text-xs font-bold cursor-pointer transition-all ${mode === 'in' ? 'neu-lime-pill' : 'text-[var(--bp-ink-secondary)]'}">Sign In</button>
            <button type="button" id="tab-up" class="rounded-xl py-2 text-xs font-bold cursor-pointer transition-all ${mode === 'up' ? 'neu-lime-pill' : 'text-[var(--bp-ink-secondary)]'}">Register</button>
          </div>` : ''}

          <div class="mt-5 space-y-3.5">
            ${mode === 'up' ? `
              <div>
                <label class="label" for="name">Full Name</label>
                <input id="name" class="input" placeholder="Enter your full name" autocomplete="name" required>
              </div>` : ''}

            <div>
              <label class="label" for="email">Email</label>
              <input id="email" type="email" class="input" placeholder="you@example.com" autocomplete="email" required>
            </div>

            <div>
              <label class="label" for="pw">Password</label>
              <div class="relative">
                <input id="pw" type="${showPw ? 'text' : 'password'}" class="input pr-11" placeholder="••••••••" autocomplete="${mode === 'in' ? 'current-password' : 'new-password'}" minlength="6" required>
                <button type="button" id="pw-eye" class="absolute right-3 top-1/2 -translate-y-1/2 text-[var(--bp-ink-muted)] hover:text-[var(--bp-ink-primary)] cursor-pointer" aria-label="Toggle password visibility">
                  ${icon(showPw ? 'eyeOff' : 'eye', 'h-4 w-4')}
                </button>
              </div>
            </div>
          </div>

          <p id="msg" class="mt-3 min-h-[1.25rem] text-center text-xs font-semibold ${kind === 'error' ? 'text-[var(--bp-danger)]' : 'text-[var(--bp-lime-start)]'}" role="alert">${esc(msg)}</p>

          <button class="btn btn-primary mt-2 w-full py-3 text-sm" type="submit">
            <span>${mode === 'in' ? 'Get Started' : 'Create Candidate Account'}</span>
            ${icon('arrowRight', 'h-4 w-4')}
          </button>

          ${!allowSignup ? `<p class="mt-4 text-center text-xs text-[var(--bp-ink-muted)]">Public registration is closed. Ask your instructor for an account.</p>` : ''}
        </form>

        <!-- Compact 4-Skill Strip Directly Below Card -->
        <div class="bp-enter bp-delay-2 mt-6 grid w-full grid-cols-4 gap-2.5">
          ${[
            ['Listening', 'listening'],
            ['Reading', 'reading'],
            ['Writing', 'writing'],
            ['Speaking', 'speaking'],
          ].map(([l, ic]) => `<div class="neu-raised-sm flex flex-col items-center gap-1.5 rounded-2xl py-3 px-2 text-center">
            <span class="text-[var(--bp-lime-start)]">${icon(ic, 'h-4 w-4')}</span>
            <span class="font-display text-[11px] font-bold uppercase tracking-wide text-[var(--bp-ink-secondary)]">${l}</span>
          </div>`).join('')}
        </div>
      </main>
    </div>`;

    qsa('[data-login-theme]', root).forEach((b) => { b.onclick = () => setTheme(b.dataset.loginTheme); });
    qs('#tab-in', root)?.addEventListener('click', () => { if (mode !== 'in') { mode = 'in'; draw(); } });
    qs('#tab-up', root)?.addEventListener('click', () => { if (mode !== 'up') { mode = 'up'; draw(); } });
    qs('#pw-eye', root).onclick = () => {
      showPw = !showPw;
      const inp = qs('#pw', root);
      inp.type = showPw ? 'text' : 'password';
      qs('#pw-eye', root).innerHTML = icon(showPw ? 'eyeOff' : 'eye', 'h-4 w-4');
    };

    qs('#f', root).onsubmit = async (e) => {
      e.preventDefault();
      const email = qs('#email', root).value.trim();
      const password = qs('#pw', root).value;
      const name = qs('#name', root)?.value.trim();
      const btn = qs('button[type=submit]', root);
      if (!email || password.length < 6 || (mode === 'up' && !name)) {
        qs('#msg', root).textContent = 'Fill in every field (password: 6+ characters).';
        return;
      }
      btn.disabled = true;
      if (mode === 'in') {
        const { error } = await supabase.auth.signInWithPassword({ email, password });
        if (error) { btn.disabled = false; return draw(error.message); }
        await logActivity('login', { email });
        nav('/');
      } else {
        const { data, error } = await supabase.auth.signUp({ email, password, options: { data: { full_name: name } } });
        if (error) { btn.disabled = false; return draw(error.message); }
        if (data.session) { markIntroPending(); await logActivity('login', { email, signup: true }); nav('/'); }
        else { markIntroPending(); mode = 'in'; draw('Account created. Check your email to confirm it, then sign in.', 'ok'); }
      }
    };
  };
  draw();
}
