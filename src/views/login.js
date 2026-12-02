import { supabase } from '../lib/supabaseClient.js';
import { esc, qs, nav } from '../lib/ui.js';
import { icon } from '../lib/icons.js';
import { brandWordmark, neuBandDialHtml } from '../lib/neu.js';
import { logActivity } from '../lib/presence.js';

export async function loginView(root) {
  let mode = 'in';
  let allowSignup = true;
  try {
    const { data } = await supabase.from('platform_settings').select('allow_public_signup').eq('id', 1).maybeSingle();
    if (data && data.allow_public_signup === false) allowSignup = false;
  } catch { /* fallback to default */ }

  const draw = (msg = '', kind = 'error') => {
    if (!allowSignup) mode = 'in';
    root.innerHTML = `
    <div class="min-h-screen overflow-x-hidden px-4 py-6 lg:px-8">
      <header class="neu-raised mx-auto flex max-w-6xl items-center justify-between rounded-[24px] px-5 py-3.5">
        <a href="#/login">${brandWordmark('text-xl')}</a>
        <div class="flex items-center gap-2.5">
          <button type="button" id="nav-login" class="btn btn-secondary px-3.5 py-2 text-xs">Sign in</button>
          ${allowSignup ? `<button type="button" id="nav-signup" class="btn btn-primary px-4 py-2 text-xs">Start Free</button>` : ''}
        </div>
      </header>

      <section class="mx-auto mt-10 grid max-w-6xl items-center gap-10 lg:grid-cols-12">
        <div class="lg:col-span-7">
          <span class="chip neu-pressed font-mono text-[11px] uppercase tracking-widest text-[var(--bp-lime-start)]">NEUMORPHISM DAY 08 · CDI IELTS</span>
          <h1 class="mt-4 font-display text-4xl font-bold uppercase leading-[1.06] text-[var(--bp-ink-primary)] sm:text-6xl">
            SOFT LIGHT. <span class="bp-lime-text">SHARP BAND SCORE.</span>
          </h1>
          <p class="mt-4 max-w-xl text-base leading-relaxed text-[var(--bp-ink-secondary)]">
            A calm, tactile Computer-Delivered IELTS workspace for Reading, Listening, Writing, Speaking, Daily Drills, and cloud-synced study tracking.
          </p>

          <div class="mt-7 grid max-w-lg grid-cols-1 gap-4 sm:grid-cols-2">
            <div class="neu-raised flex items-center justify-center rounded-[24px] p-5">
              ${neuBandDialHtml(8.0, 'preview-dial')}
            </div>
            <div class="grid grid-cols-2 gap-3">
              ${[
                ['01', 'Listening', 'listening'],
                ['02', 'Reading', 'reading'],
                ['03', 'Writing', 'writing'],
                ['04', 'Speaking', 'speaking'],
              ].map(([n, l, ic]) => `<div class="neu-raised flex flex-col justify-between rounded-[20px] p-3.5">
                <div class="flex items-center justify-between">
                  <span class="font-mono text-[10px] font-bold text-[var(--bp-ink-muted)]">${n}</span>
                  <span class="neu-raised-sm grid h-8 w-8 place-items-center rounded-full text-[var(--bp-lime-start)]">${icon(ic, 'h-4 w-4')}</span>
                </div>
                <p class="mt-3 font-display text-base font-bold uppercase">${l}</p>
              </div>`).join('')}
            </div>
          </div>
        </div>

        <div class="lg:col-span-5" id="auth-card">
          <form id="f" class="neu-raised rounded-[28px] p-6 sm:p-8" novalidate>
            <h2 class="font-display text-3xl font-bold uppercase">${mode === 'in' ? 'Sign In' : 'Create Account'}</h2>
            <p class="mt-1 text-xs text-[var(--bp-ink-secondary)]">${mode === 'in' ? 'Enter your credentials to open your BandPilot portal.' : 'Join BandPilot to access CDI mock exams & Daily Drills.'}</p>

            ${mode === 'up' ? `<div class="mt-5"><label class="label" for="name">Full name</label><input id="name" class="input" placeholder="Your full name" autocomplete="name" required></div>` : ''}
            <div class="mt-4"><label class="label" for="email">Email</label><input id="email" type="email" class="input" placeholder="you@example.com" autocomplete="email" required></div>
            <div class="mt-4"><label class="label" for="pw">Password</label><input id="pw" type="password" class="input" placeholder="••••••••" autocomplete="${mode === 'in' ? 'current-password' : 'new-password'}" minlength="6" required></div>

            <p id="msg" class="mt-3 min-h-[1.25rem] text-xs font-semibold ${kind === 'error' ? 'text-[var(--bp-danger)]' : 'text-[var(--bp-lime-start)]'}" role="alert">${esc(msg)}</p>

            <button class="btn btn-primary mt-2 w-full py-3" type="submit">
              <span>${mode === 'in' ? 'Enter BandPilot' : 'Create Candidate Account'}</span>
              ${icon('arrowRight', 'h-4 w-4')}
            </button>

            ${allowSignup
              ? `<button class="btn btn-quiet mt-3 w-full text-xs" type="button" id="toggle">${mode === 'in' ? 'New candidate? Create an account' : 'Already have an account? Sign in'}</button>`
              : `<p class="mt-3 text-center text-xs text-[var(--bp-ink-muted)]">Public registration is closed. Ask your instructor for an account.</p>`}
          </form>
        </div>
      </section>
    </div>`;

    const focusAuth = (nextMode) => {
      if (nextMode && (nextMode === 'in' || allowSignup) && mode !== nextMode) { mode = nextMode; draw(); }
      qs('#auth-card', root)?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      setTimeout(() => qs('#email', root)?.focus(), 250);
    };
    qs('#nav-login', root).onclick = () => focusAuth('in');
    qs('#nav-signup', root)?.addEventListener('click', () => focusAuth('up'));
    qs('#toggle', root)?.addEventListener('click', () => { mode = mode === 'in' ? 'up' : 'in'; draw(); });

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
