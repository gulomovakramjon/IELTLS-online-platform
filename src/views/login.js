import { supabase } from '../lib/supabaseClient.js';
import { esc, qs, nav } from '../lib/ui.js';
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
    <div class="relative min-h-screen overflow-x-clip bg-bg text-ink">
      <!-- Subtle decorative orbital arcs matching Figma layout -->
      <div class="orbit-ring absolute -left-24 top-28 h-80 w-80 opacity-60"></div>
      <div class="orbit-ring absolute -right-20 top-72 h-96 w-96 opacity-50"></div>

      <!-- Top Navbar -->
      <header class="relative z-10 mx-auto flex max-w-6xl items-center justify-between px-6 py-5">
        <a href="#/login" class="flex items-center gap-2.5 font-display text-lg font-extrabold tracking-tight text-white">
          <span class="grid h-8 w-8 place-items-center rounded-md bg-primary text-sm font-extrabold text-on-primary shadow-card">◆</span>
          <span>IELTS Practice Hub</span>
        </a>
        <nav class="flex items-center gap-5 text-sm font-medium text-white/90">
          <a href="#skills-section" class="hidden hover:text-primary sm:inline">Skills</a>
          <a href="#how-it-works" class="hidden hover:text-primary sm:inline">How it works</a>
          <button type="button" id="nav-login" class="hover:text-primary">Log in</button>
          ${allowSignup ? `<button type="button" id="nav-signup" class="btn btn-primary px-4 py-1.5 text-xs">Sign up</button>` : ''}
        </nav>
      </header>

      <!-- Hero Section: Left Value Prop + Right Glass Auth Card -->
      <section class="relative z-10 mx-auto grid max-w-6xl items-center gap-12 px-6 pb-20 pt-8 lg:grid-cols-12">
        <div class="lg:col-span-7">
          <span class="inline-flex items-center gap-2 rounded-full border border-white/30 bg-white/15 px-3.5 py-1 text-xs font-semibold uppercase tracking-wider text-white">
            <span class="h-2 w-2 rounded-full bg-primary"></span>
            Featured CDI Platform
          </span>
          <h1 class="mt-5 font-display text-4xl font-extrabold leading-[1.1] tracking-tight text-white sm:text-5xl lg:text-6xl">
            Master Computer-Delivered IELTS
          </h1>
          <p class="mt-5 max-w-xl text-base leading-relaxed text-white/80 sm:text-lg">
            Practise Reading, Listening, Writing, and Speaking in a real CDI exam environment — with instant band scoring, evidence-highlighted reviews, and direct teacher feedback.
          </p>

          <div class="mt-7 flex flex-wrap items-center gap-4">
            <button type="button" id="hero-cta" class="btn btn-primary px-6 py-3 text-sm font-bold">
              ${allowSignup ? 'Start practising for free' : 'Sign in to start practising'}
            </button>
            <div class="flex items-center gap-2.5 text-sm font-medium text-white/90">
              <span class="flex -space-x-2">
                <span class="grid h-7 w-7 place-items-center rounded-full border-2 border-bg bg-primary text-xs font-bold text-on-primary">A</span>
                <span class="grid h-7 w-7 place-items-center rounded-full border-2 border-bg bg-surface-deep text-xs font-bold text-white">Y</span>
                <span class="grid h-7 w-7 place-items-center rounded-full border-2 border-bg bg-white text-xs font-bold text-on-primary">M</span>
              </span>
              <span>Join students targeting Band 7.0+</span>
            </div>
          </div>

          <div class="mt-8 grid max-w-lg grid-cols-3 gap-3 text-xs">
            <div class="rounded-lg border border-white/25 bg-black/15 p-3">
              <p class="font-bold text-primary">4 CDI Skills</p>
              <p class="mt-0.5 text-white/75">Authentic exam UI</p>
            </div>
            <div class="rounded-lg border border-white/25 bg-black/15 p-3">
              <p class="font-bold text-primary">Auto-Grading</p>
              <p class="mt-0.5 text-white/75">Instant Band &amp; traps</p>
            </div>
            <div class="rounded-lg border border-white/25 bg-black/15 p-3">
              <p class="font-bold text-primary">Daily Tracker</p>
              <p class="mt-0.5 text-white/75">Synced to teacher</p>
            </div>
          </div>
        </div>

        <!-- Right Glass Auth Card (styled like Figma preview window) -->
        <div class="lg:col-span-5" id="auth-card">
          <div class="card overflow-hidden border-white/40 bg-black/20">
            <div class="flex items-center justify-between border-b border-white/20 bg-white/10 px-5 py-3">
              <div class="flex items-center gap-1.5">
                <span class="h-2.5 w-2.5 rounded-full bg-danger"></span>
                <span class="h-2.5 w-2.5 rounded-full bg-primary"></span>
                <span class="h-2.5 w-2.5 rounded-full bg-success"></span>
              </div>
              <span class="text-xs font-semibold uppercase tracking-wider text-white/75">Student &amp; Teacher Portal</span>
            </div>
            <form id="f" class="p-6" novalidate>
              <h2 class="font-display text-2xl font-bold text-white">${mode === 'in' ? 'Sign in' : 'Create student account'}</h2>
              <p class="mt-1 text-xs text-white/70">${mode === 'in' ? 'Welcome back — enter your credentials to open your dashboard.' : 'Create your free account to access CDI practice tests.'}</p>

              ${mode === 'up' ? `<div class="mt-5"><label class="label" for="name">Full name</label><input id="name" class="input" placeholder="Your full name" autocomplete="name" required></div>` : ''}
              <div class="mt-4"><label class="label" for="email">Email</label><input id="email" type="email" class="input" placeholder="you@example.com" autocomplete="email" required></div>
              <div class="mt-4"><label class="label" for="pw">Password</label><input id="pw" type="password" class="input" placeholder="••••••••" autocomplete="${mode === 'in' ? 'current-password' : 'new-password'}" minlength="6" required></div>

              <p id="msg" class="mt-3 min-h-[1.25rem] text-xs font-medium ${kind === 'error' ? 'text-danger' : 'text-success'}" role="alert">${esc(msg)}</p>

              <button class="btn btn-primary mt-2 w-full py-2.5 text-sm font-bold" type="submit">
                ${mode === 'in' ? 'Sign in →' : 'Create account →'}
              </button>

              ${allowSignup
                ? `<button class="btn btn-quiet mt-3 w-full text-xs" type="button" id="toggle">${mode === 'in' ? 'New student? Create an account' : 'Already have an account? Sign in'}</button>`
                : `<p class="mt-3 text-center text-xs text-white/70">Public registration is closed. Ask your teacher for an account.</p>`}
            </form>
          </div>
        </div>
      </section>

      <!-- Skills Showcase Section (Replicating Figma "New courses" Watermark + Glass Cards) -->
      <section id="skills-section" class="relative z-10 mx-auto max-w-6xl px-6 pb-24 pt-6">
        <p class="watermark-heading text-center text-5xl sm:text-7xl lg:text-8xl">CDI IELTS Skills</p>
        <div class="-mt-4 grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
          <div class="card flex flex-col justify-between p-6 transition-transform hover:-translate-y-1">
            <div>
              <span class="grid h-11 w-11 place-items-center rounded-lg bg-primary text-base font-extrabold text-on-primary">L</span>
              <h3 class="mt-4 font-display text-xl font-bold text-white">Listening</h3>
              <p class="mt-2 text-sm text-white/75">Synchronized MP3 player, live highlighting, and evidence-linked interactive transcripts.</p>
            </div>
            <p class="mt-5 text-xs font-semibold text-primary">Parts 1–4 · Auto-graded →</p>
          </div>

          <div class="card flex flex-col justify-between p-6 transition-transform hover:-translate-y-1">
            <div>
              <span class="grid h-11 w-11 place-items-center rounded-lg bg-primary text-base font-extrabold text-on-primary">R</span>
              <h3 class="mt-4 font-display text-xl font-bold text-white">Reading</h3>
              <p class="mt-2 text-sm text-white/75">Split-screen passages with yellow highlighter, sticky notes, TFNG, MCQ, and gap-fill.</p>
            </div>
            <p class="mt-5 text-xs font-semibold text-primary">Academic &amp; General →</p>
          </div>

          <div class="card flex flex-col justify-between p-6 transition-transform hover:-translate-y-1">
            <div>
              <span class="grid h-11 w-11 place-items-center rounded-lg bg-primary text-base font-extrabold text-on-primary">W</span>
              <h3 class="mt-4 font-display text-xl font-bold text-white">Writing</h3>
              <p class="mt-2 text-sm text-white/75">Timed Task 1 charts and Task 2 essays with live word counters and 4-criteria teacher grading.</p>
            </div>
            <p class="mt-5 text-xs font-semibold text-primary">TA · CC · LR · GRA →</p>
          </div>

          <div class="card flex flex-col justify-between p-6 transition-transform hover:-translate-y-1">
            <div>
              <span class="grid h-11 w-11 place-items-center rounded-lg bg-primary text-base font-extrabold text-on-primary">S</span>
              <h3 class="mt-4 font-display text-xl font-bold text-white">Speaking</h3>
              <p class="mt-2 text-sm text-white/75">Parts 1–3 cue cards with browser audio recording and personal voice-note feedback.</p>
            </div>
            <p class="mt-5 text-xs font-semibold text-primary">Voice feedback included →</p>
          </div>
        </div>
      </section>

      <!-- How It Works Section -->
      <section id="how-it-works" class="relative z-10 mx-auto max-w-6xl px-6 pb-20">
        <div class="grid gap-5 md:grid-cols-3">
          <div class="card p-6">
            <p class="text-xs font-bold uppercase tracking-wider text-primary">01 · Practise</p>
            <h3 class="mt-2 font-display text-lg font-bold">Take real CDI mock tests</h3>
            <p class="mt-2 text-sm text-white/75">Work through your weekly plan or open free practice tests with authentic timers and question navigators.</p>
          </div>
          <div class="card p-6">
            <p class="text-xs font-bold uppercase tracking-wider text-primary">02 · Analyse</p>
            <h3 class="mt-2 font-display text-lg font-bold">Track every mistake &amp; habit</h3>
            <p class="mt-2 text-sm text-white/75">Review evidence sentences, log your Daily Study Tracker, and spot recurring distractors in your Mistake Vault.</p>
          </div>
          <div class="card p-6">
            <p class="text-xs font-bold uppercase tracking-wider text-primary">03 · Improve</p>
            <h3 class="mt-2 font-display text-lg font-bold">Get direct teacher feedback</h3>
            <p class="mt-2 text-sm text-white/75">Your teacher reviews your Writing &amp; Speaking, tracks your live progress, and guides you to your target band.</p>
          </div>
        </div>
      </section>

      <!-- Deep Violet Footer (#4C34A4) with Oversized Watermark -->
      <footer class="relative overflow-hidden border-t border-white/20 bg-surface-deep px-6 py-14">
        <div class="relative z-10 mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-6">
          <div>
            <p class="font-display text-xl font-extrabold text-white">IELTS Practice Hub</p>
            <p class="mt-1 text-sm text-white/70">Computer-delivered IELTS practice platform by Akramjon's Blog.</p>
          </div>
          <div class="flex flex-wrap items-center gap-4 text-xs font-medium text-white/75">
            <a href="#skills-section" class="hover:text-primary">Skills</a>
            <a href="#how-it-works" class="hover:text-primary">How it works</a>
            <a href="#auth-card" class="hover:text-primary">Sign in</a>
          </div>
        </div>
        <p class="watermark-heading mt-8 text-center text-6xl sm:text-8xl">&lt;/IELTS&gt;</p>
      </footer>
    </div>`;

    const focusAuth = (nextMode) => {
      if (nextMode && (nextMode === 'in' || allowSignup)) {
        if (mode !== nextMode) { mode = nextMode; draw(); }
      }
      qs('#auth-card', root)?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      setTimeout(() => qs('#email', root)?.focus(), 300);
    };

    qs('#nav-login', root).onclick = () => focusAuth('in');
    const navUp = qs('#nav-signup', root);
    if (navUp) navUp.onclick = () => focusAuth('up');
    qs('#hero-cta', root).onclick = () => focusAuth(allowSignup ? 'up' : 'in');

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
        if (data.session) { await logActivity('login', { email, signup: true }); nav('/'); }
        else { mode = 'in'; draw('Account created. Check your email to confirm it, then sign in.', 'ok'); }
      }
    };
  };
  draw();
}
