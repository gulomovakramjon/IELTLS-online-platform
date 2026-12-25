import { supabase } from '../lib/supabaseClient.js';
import { esc, qs, nav } from '../lib/ui.js';
import { icon } from '../lib/icons.js';
import { logActivity } from '../lib/presence.js';
import { markIntroPending } from './intro.js';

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
    <div class="min-h-screen bg-bg text-ink">
      <!-- Top Navbar -->
      <header class="border-b border-line bg-surface">
        <div class="mx-auto flex max-w-6xl items-center justify-between px-6 py-4">
          <a href="#/login" class="flex items-center gap-2.5 font-display text-base font-extrabold tracking-tight text-ink">
            <span class="grid h-8 w-8 place-items-center rounded-lg bg-primary text-on-primary shadow-sm">${icon('brand', 'h-4 w-4')}</span>
            <span>IELTS Practice Hub</span>
          </a>
          <nav class="flex items-center gap-4 text-sm font-medium text-muted">
            <a href="#skills-section" class="hidden hover:text-ink sm:inline">4 CDI Skills</a>
            <button type="button" id="nav-login" class="hover:text-ink">Sign in</button>
            ${allowSignup ? `<button type="button" id="nav-signup" class="btn btn-primary px-4 py-1.5 text-xs">Create account</button>` : ''}
          </nav>
        </div>
      </header>

      <!-- Clean High-Contrast Hero + Sign-In Card -->
      <section class="mx-auto grid max-w-6xl items-center gap-12 px-6 py-14 lg:grid-cols-12 lg:py-20">
        <div class="lg:col-span-7">
          <span class="inline-flex items-center gap-2 rounded-full border border-primary/20 bg-primary-soft px-3 py-1 text-xs font-semibold text-primary">
            ${icon('sparkles', 'h-3.5 w-3.5')}
            Computer-Delivered IELTS Platform
          </span>
          <h1 class="mt-5 font-display text-4xl font-extrabold leading-[1.1] tracking-tight sm:text-5xl">
            Practise the way the real CDI IELTS exam feels.
          </h1>
          <p class="mt-4 max-w-xl text-base leading-relaxed text-muted sm:text-lg">
            Authentic split-screen Reading, synchronized Listening with interactive transcripts, timed Writing, Speaking voice recordings, and your Daily Study Tracker — all in one calm workspace.
          </p>

          <div class="mt-7 grid max-w-lg grid-cols-3 gap-3 text-xs">
            <div class="card p-3.5">
              <p class="font-display font-bold text-primary">4 CDI Skills</p>
              <p class="mt-0.5 text-muted">Real exam layout</p>
            </div>
            <div class="card p-3.5">
              <p class="font-display font-bold text-primary">Daily Tracker</p>
              <p class="mt-0.5 text-muted">Cloud-synced streaks</p>
            </div>
            <div class="card p-3.5">
              <p class="font-display font-bold text-primary">Band Analytics</p>
              <p class="mt-0.5 text-muted">Mistake &amp; trap logs</p>
            </div>
          </div>
        </div>

        <div class="lg:col-span-5" id="auth-card">
          <form id="f" class="card p-6 sm:p-7" novalidate>
            <h2 class="font-display text-2xl font-bold">${mode === 'in' ? 'Sign in' : 'Create student account'}</h2>
            <p class="mt-1 text-xs text-muted">${mode === 'in' ? 'Enter your email and password to open your portal.' : 'Create your free account to start practising CDI tests.'}</p>

            ${mode === 'up' ? `<div class="mt-5"><label class="label" for="name">Full name</label><input id="name" class="input" placeholder="Your full name" autocomplete="name" required></div>` : ''}
            <div class="mt-4"><label class="label" for="email">Email</label><input id="email" type="email" class="input" placeholder="you@example.com" autocomplete="email" required></div>
            <div class="mt-4"><label class="label" for="pw">Password</label><input id="pw" type="password" class="input" placeholder="••••••••" autocomplete="${mode === 'in' ? 'current-password' : 'new-password'}" minlength="6" required></div>

            <p id="msg" class="mt-3 min-h-[1.25rem] text-xs font-medium ${kind === 'error' ? 'text-danger' : 'text-success'}" role="alert">${esc(msg)}</p>

            <button class="btn btn-primary mt-2 w-full py-2.5" type="submit">
              <span>${mode === 'in' ? 'Sign in' : 'Create account'}</span>
              ${icon('arrowRight', 'h-4 w-4')}
            </button>

            ${allowSignup
              ? `<button class="btn btn-quiet mt-3 w-full text-xs" type="button" id="toggle">${mode === 'in' ? 'New student? Create an account' : 'Already have an account? Sign in'}</button>`
              : `<p class="mt-3 text-center text-xs text-muted">Public registration is closed. Ask your teacher for an account.</p>`}
          </form>
        </div>
      </section>

      <!-- 4 CDI Skills Grid with Crisp Lucide SVG Icons -->
      <section id="skills-section" class="border-t border-line bg-surface/60 px-6 py-16">
        <div class="mx-auto max-w-6xl">
          <h2 class="font-display text-2xl font-bold">Built for every IELTS skill</h2>
          <p class="mt-1 text-sm text-muted">Calm, distraction-free exam rooms with Light, Dark, and High-Contrast accessibility modes.</p>
          <div class="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            ${[
              ['listening', 'Listening', 'Synchronized audio player, live highlighting, and evidence-linked transcripts.'],
              ['reading', 'Reading', 'Split-pane passages with highlighter, sticky notes, TFNG, MCQ, and gap-fill.'],
              ['writing', 'Writing', 'Timed Task 1 charts &amp; Task 2 essays with word counter and 4-criteria rubric.'],
              ['speaking', 'Speaking', 'Parts 1–3 cue cards with browser recording and personal teacher voice notes.'],
            ].map(([ic, title, desc]) => `
              <div class="card p-5">
                <span class="grid h-10 w-10 place-items-center rounded-lg bg-primary-soft text-primary">${icon(ic, 'h-5 w-5')}</span>
                <h3 class="mt-4 font-display text-base font-bold">${title}</h3>
                <p class="mt-1.5 text-sm text-muted">${desc}</p>
              </div>`).join('')}
          </div>
        </div>
      </section>

      <footer class="border-t border-line bg-surface px-6 py-6 text-center text-xs text-muted">
        IELTS Practice Hub · Computer-Delivered IELTS LMS by Akramjon's Blog
      </footer>
    </div>`;

    const focusAuth = (nextMode) => {
      if (nextMode && (nextMode === 'in' || allowSignup) && mode !== nextMode) { mode = nextMode; draw(); }
      qs('#auth-card', root)?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      setTimeout(() => qs('#email', root)?.focus(), 250);
    };

    qs('#nav-login', root).onclick = () => focusAuth('in');
    const navUp = qs('#nav-signup', root);
    if (navUp) navUp.onclick = () => focusAuth('up');
    const tog = qs('#toggle', root);
    if (tog) tog.onclick = () => { mode = mode === 'in' ? 'up' : 'in'; draw(); };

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
