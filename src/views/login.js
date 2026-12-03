import { supabase } from '../lib/supabaseClient.js';
import { esc, qs, qsa, nav } from '../lib/ui.js';
import { icon } from '../lib/icons.js';
import { brandWordmark, brandLogoImg } from '../lib/neu.js';
import { logActivity } from '../lib/presence.js';

const THEMES = [
  ['light', 'Light', 'sun'],
  ['dark', 'Dark', 'moon'],
  ['contrast', 'CDI', 'contrast'],
];

const GOOGLE_SVG = `<svg viewBox="0 0 24 24" class="h-5 w-5 shrink-0" aria-hidden="true">
  <path fill="#4285F4" d="M23.745 12.27c0-.79-.07-1.54-.19-2.27h-11.3v4.51h6.47c-.29 1.48-1.14 2.73-2.4 3.58v3h3.86c2.26-2.09 3.56-5.17 3.56-8.82z"/>
  <path fill="#34A853" d="M12.255 24c3.24 0 5.95-1.08 7.93-2.91l-3.86-3c-1.08.72-2.45 1.16-4.07 1.16-3.13 0-5.78-2.11-6.73-4.96h-3.98v3.09C3.515 21.3 7.565 24 12.255 24z"/>
  <path fill="#FBBC05" d="M5.525 14.29c-.25-.72-.38-1.49-.38-2.29s.14-1.57.38-2.29V6.62h-3.98a11.86 11.86 0 0 0 0 10.76l3.98-3.09z"/>
  <path fill="#EA4335" d="M12.255 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C18.205 1.19 15.495 0 12.255 0c-4.69 0-8.74 2.7-10.71 6.62l3.98 3.09c.95-2.85 3.6-4.96 6.73-4.96z"/>
</svg>`;

const MOCK_ILLUSTRATION = `
<div class="mt-7 hidden select-none lg:block" aria-hidden="true">
  <div class="relative mx-auto max-w-[340px] lg:mx-0">
    <!-- Subtle Mock Test Paper & Checklist Wireframe -->
    <div class="neu-raised-sm relative z-10 w-52 -rotate-3 rounded-2xl p-4 opacity-90">
      <div class="mb-3 flex items-center justify-between border-b border-[var(--bp-border)] pb-2">
        <span class="font-mono text-[10px] font-bold uppercase tracking-widest text-[var(--bp-ink-muted)]">MOCK TEST</span>
        <span class="h-2 w-2 rounded-full bg-[var(--bp-lime-start)]"></span>
      </div>
      <div class="space-y-2.5">
        <div class="flex items-center gap-2.5">
          <span class="grid h-4 w-4 shrink-0 place-items-center rounded-full bg-[var(--bp-lime-start)]/20 text-[var(--bp-lime-start)]">${icon('check', 'h-3 w-3')}</span>
          <span class="h-2 flex-1 rounded-full bg-[var(--bp-ink-muted)]/20"></span>
        </div>
        <div class="flex items-center gap-2.5">
          <span class="grid h-4 w-4 shrink-0 place-items-center rounded-full bg-[var(--bp-lime-start)]/20 text-[var(--bp-lime-start)]">${icon('check', 'h-3 w-3')}</span>
          <span class="h-2 w-3/4 rounded-full bg-[var(--bp-ink-muted)]/20"></span>
        </div>
        <div class="flex items-center gap-2.5">
          <span class="grid h-4 w-4 shrink-0 place-items-center rounded-full bg-[var(--bp-lime-start)] text-white">${icon('check', 'h-3 w-3')}</span>
          <span class="h-2 w-5/6 rounded-full bg-[var(--bp-lime-start)]/35"></span>
        </div>
      </div>
    </div>

    <!-- Secondary Floating Progress Card -->
    <div class="neu-raised-sm absolute -bottom-3 right-2 z-20 w-44 rotate-2 rounded-2xl p-3 opacity-95">
      <div class="flex items-center justify-between text-[10px] font-bold text-[var(--bp-ink-secondary)]">
        <span class="font-mono uppercase tracking-wider">DAILY TO-DO</span>
        <span class="font-mono text-[var(--bp-lime-start)]">80%</span>
      </div>
      <div class="neu-inset mt-2 h-2 w-full overflow-hidden rounded-full p-0.5">
        <div class="h-full w-4/5 rounded-full bg-gradient-to-r from-[var(--bp-lime-start)] to-[var(--bp-lime-end)]"></div>
      </div>
    </div>
  </div>
</div>`;

export async function loginView(root) {
  let mode = 'in';
  let showPassword = false;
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
    <div class="relative flex min-h-screen flex-col overflow-x-hidden">
      <!-- Subtle concentric rings behind right auth card -->
      <div class="bp-ring-pulse pointer-events-none fixed left-1/2 top-1/2 -z-0 h-[520px] w-[520px] rounded-full border border-dashed border-muted/20 lg:left-[68%]"></div>
      <div class="bp-ring-pulse pointer-events-none fixed left-1/2 top-1/2 -z-0 h-[740px] w-[740px] rounded-full border border-muted/10 lg:left-[68%]" style="animation-delay:1.5s"></div>

      <!-- Minimal Top Bar: Brand Logo (Left) + Theme Switcher (Right) -->
      <header class="bp-enter relative z-10 mx-auto flex w-full max-w-6xl items-center justify-between gap-3 px-4 pt-5 lg:px-12">
        <a href="#/login">${brandWordmark('text-lg sm:text-xl')}</a>
        <div class="neu-inset flex items-center gap-0.5 rounded-2xl p-1" role="group" aria-label="Theme mode">
          ${THEMES.map(([id, lbl, ic]) => `<button type="button" data-login-theme="${id}" class="inline-flex items-center gap-1 rounded-xl px-2.5 py-1.5 text-xs font-semibold cursor-pointer transition-all ${activeTheme === id ? 'neu-lime-pill' : 'text-[var(--bp-ink-secondary)] hover:text-[var(--bp-ink-primary)]'}">${icon(ic, 'h-3.5 w-3.5')}<span class="hidden sm:inline">${lbl}</span></button>`).join('')}
        </div>
      </header>

      <!-- Horizontal 2-Column Wrapper (Desktop) / Single-Column Stacked (Mobile) -->
      <main class="relative z-10 mx-auto grid w-full max-w-6xl flex-1 grid-cols-1 items-center justify-center gap-8 px-4 py-6 lg:grid-cols-12 lg:gap-16 lg:px-12 lg:py-8">
        <!-- Left Side: Brand Intro & Subtle Wireframe Illustration -->
        <section class="bp-enter text-center lg:col-span-6 lg:text-left">
          <div class="mx-auto w-fit lg:mx-0">
            ${brandLogoImg('h-20 w-20 sm:h-24 sm:w-24')}
          </div>
          <h1 class="mt-4 font-display text-3xl font-bold uppercase tracking-wide text-[var(--bp-ink-primary)] sm:text-4xl lg:text-5xl">
            ${mode === 'in' ? 'Welcome to BandPilot' : 'Create Your Account'}
          </h1>
          <p class="mx-auto mt-2.5 max-w-md text-xs leading-relaxed text-[var(--bp-ink-secondary)] sm:text-sm lg:mx-0">
            ${mode === 'in'
              ? 'Access your CDI IELTS mock exams, Practice Sets, and cloud-synced Daily To-Do.'
              : 'Start practising Computer-Delivered IELTS with instant band scoring &amp; analytics.'}
          </p>
          ${MOCK_ILLUSTRATION}
        </section>

        <!-- Right Side: Elevated Neumorphic Auth Card -->
        <section class="bp-enter bp-delay-1 w-full lg:col-span-6">
          <form id="f" class="neu-raised mx-auto w-full max-w-md rounded-3xl p-6 md:p-8 lg:p-9" novalidate>
            <!-- Primary Google OAuth Button -->
            <button type="button" id="google-auth"
              class="neu-raised-sm flex min-h-[46px] w-full items-center justify-center gap-3 rounded-2xl px-4 py-2.5 text-sm font-semibold text-[var(--bp-ink-primary)] transition-all duration-150 hover:-translate-y-0.5 active:scale-[0.98] cursor-pointer">
              ${GOOGLE_SVG}
              <span>Continue with Google</span>
            </button>

            <!-- Soft Text Divider -->
            <div class="my-4 flex items-center gap-3">
              <div class="h-px flex-1 bg-[var(--bp-border)]"></div>
              <span class="text-[10px] font-bold uppercase tracking-widest text-[var(--bp-ink-muted)]">or sign in with email</span>
              <div class="h-px flex-1 bg-[var(--bp-border)]"></div>
            </div>

            ${allowSignup ? `
            <!-- Recessed Sliding Toggle -->
            <div class="neu-inset grid grid-cols-2 gap-1 rounded-2xl p-1">
              <button type="button" id="tab-in" class="rounded-xl py-1.5 text-xs font-bold cursor-pointer transition-all ${mode === 'in' ? 'neu-lime-pill' : 'text-[var(--bp-ink-secondary)]'}">Sign In</button>
              <button type="button" id="tab-up" class="rounded-xl py-1.5 text-xs font-bold cursor-pointer transition-all ${mode === 'up' ? 'neu-lime-pill' : 'text-[var(--bp-ink-secondary)]'}">Register</button>
            </div>` : ''}

            <div class="mt-4 space-y-3">
              ${mode === 'up' ? `
                <div>
                  <label class="label mb-1" for="name">Full Name</label>
                  <input id="name" class="input py-2" placeholder="Enter your full name" autocomplete="name" required>
                </div>` : ''}

              <div>
                <label class="label mb-1" for="email">Email</label>
                <input id="email" type="email" class="input py-2" placeholder="you@example.com" autocomplete="email" required>
              </div>

              <div>
                <label class="label mb-1" for="pw">Password</label>
                <div class="relative">
                  <input id="pw" type="${showPassword ? 'text' : 'password'}" class="input py-2 pr-11" placeholder="••••••••" autocomplete="${mode === 'in' ? 'current-password' : 'new-password'}" minlength="6" required>
                  <button type="button" id="pw-eye"
                    class="absolute right-3 top-1/2 -translate-y-1/2 rounded-lg p-1 text-[var(--bp-ink-muted)] transition-colors hover:text-[var(--bp-ink-primary)] cursor-pointer"
                    aria-label="${showPassword ? 'Hide password' : 'Show password'}"
                    aria-pressed="${showPassword}">
                    ${icon(showPassword ? 'eyeOff' : 'eye', 'h-4 w-4')}
                  </button>
                </div>
              </div>
            </div>

            <p id="msg" class="mt-2.5 min-h-[1.125rem] text-center text-xs font-semibold ${kind === 'error' ? 'text-[var(--bp-danger)]' : 'text-[var(--bp-lime-start)]'}" role="alert">${esc(msg)}</p>

            <button class="btn btn-primary mt-1.5 w-full py-2.5 text-sm" type="submit">
              <span>${mode === 'in' ? 'Sign In' : 'Create Account'}</span>
              ${icon('arrowRight', 'h-4 w-4')}
            </button>

            ${!allowSignup ? `<p class="mt-3 text-center text-xs text-[var(--bp-ink-muted)]">Public registration is closed. Ask your instructor for an account.</p>` : ''}
          </form>
        </section>
      </main>
    </div>`;

    qsa('[data-login-theme]', root).forEach((b) => { b.onclick = () => setTheme(b.dataset.loginTheme); });
    qs('#tab-in', root)?.addEventListener('click', () => { if (mode !== 'in') { mode = 'in'; draw(); } });
    qs('#tab-up', root)?.addEventListener('click', () => { if (mode !== 'up') { mode = 'up'; draw(); } });

    // Google OAuth Handler
    qs('#google-auth', root).onclick = async (e) => {
      const btn = e.currentTarget;
      btn.disabled = true;
      const redirectTo = window.location.origin + window.location.pathname;
      const { error } = await supabase.auth.signInWithOAuth({
        provider: 'google',
        options: { redirectTo },
      });
      if (error) {
        btn.disabled = false;
        const friendly = /provider is not enabled/i.test(error.message)
          ? 'Google Sign-In is not enabled yet in Supabase Auth Providers.'
          : error.message;
        draw(friendly);
      }
    };

    // Password Visibility Toggle (type="button" so Enter always submits form)
    qs('#pw-eye', root).onclick = () => {
      showPassword = !showPassword;
      const inp = qs('#pw', root);
      const eye = qs('#pw-eye', root);
      inp.type = showPassword ? 'text' : 'password';
      eye.setAttribute('aria-pressed', String(showPassword));
      eye.setAttribute('aria-label', showPassword ? 'Hide password' : 'Show password');
      eye.innerHTML = icon(showPassword ? 'eyeOff' : 'eye', 'h-4 w-4');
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
        if (data.session) { await logActivity('login', { email, signup: true }); nav('/'); }
        else { mode = 'in'; draw('Account created. Check your email to confirm it, then sign in.', 'ok'); }
      }
    };
  };
  draw();
}
