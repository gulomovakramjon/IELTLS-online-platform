import './style.css';
import { supabase, getSession, getMyProfile } from './lib/supabaseClient.js';
import { qs, qsa, esc, nav, errorCard } from './lib/ui.js';
import { icon } from './lib/icons.js';
import { brandWordmark } from './lib/neu.js';
import { initPresence, trackPath, stopPresence } from './lib/presence.js';
import { loginView } from './views/login.js';
import { shouldPlayIntro, showIntroOverlay } from './views/intro.js';
import { planView, progressView, feedbackView, mistakesView } from './views/student.js';
import { dailyTrackerView } from './views/daily-tracker.js';
import { dailyDrillsView } from './views/daily-drills.js';
import { adminPanelView } from './views/admin-panel.js';
import { studentsView } from './views/teacher-students.js';
import { gradingListView, graderView } from './views/teacher-grading.js';
import { testsView } from './views/teacher-tests.js';
import { plannerView } from './views/teacher-planner.js';
import { examView, reviewView } from './exam/start.js';

const app = qs('#app');
let profile = null;
let cleanup = null;
let token = 0;

/* ---------- Theme Engine (Light / Dark / Contrast) & Font Scaler (16px-24px) ---------- */
const THEMES = [
  ['light', 'Light', 'sun'],
  ['dark', 'Dark', 'moon'],
  ['contrast', 'CDI', 'contrast'],
];
const FONT_STEPS = [16, 18, 20, 22, 24];

function getTheme() {
  return localStorage.getItem('bp-theme') || 'light';
}
function applyTheme(t) {
  const safe = ['light', 'dark', 'contrast'].includes(t) ? t : 'light';
  localStorage.setItem('bp-theme', safe);
  document.documentElement.dataset.theme = safe;
  qsa('[data-set-theme]').forEach((b) => {
    const active = b.dataset.setTheme === safe;
    b.className = `inline-flex items-center gap-1 rounded-xl px-2.5 py-1.5 text-xs font-semibold transition-all cursor-pointer ${
      active ? 'neu-lime-pill' : 'text-[var(--bp-ink-secondary)] hover:text-[var(--bp-ink-primary)]'
    }`;
  });
}
function getFontSize() {
  const v = Number(localStorage.getItem('bp-reading-size') || 18);
  return FONT_STEPS.includes(v) ? v : 18;
}
function applyFontSize(px) {
  const safe = Math.min(24, Math.max(16, px));
  localStorage.setItem('bp-reading-size', String(safe));
  document.documentElement.style.setProperty('--bp-reading-size', `${safe}px`);
  qsa('[data-fs="reset"]').forEach((b) => {
    b.title = `Reading font size: ${safe}px (click to reset to 18px)`;
  });
}
applyTheme(getTheme());
applyFontSize(getFontSize());

/* ---------- 3-Portal Routing ---------- */
const isStaff = (role) => role === 'admin' || role === 'teacher';
const home = (role) => (isStaff(role) ? '/admin' : '/student');

const routes = [
  { re: /^\/login$/, view: loginView, roles: null, portal: 'student', shell: false },

  // Command Center (/admin) — Deep Slate Indigo (#4f46e5)
  { re: /^\/admin$/, view: adminPanelView, roles: ['admin', 'teacher'], portal: 'admin', shell: true },

  // Tutor Studio (/teacher/*) — Emerald Teal (#0d9488)
  { re: /^\/teacher$/, view: studentsView, roles: ['admin', 'teacher'], portal: 'teacher', shell: true },
  { re: /^\/teacher\/students$/, view: studentsView, roles: ['admin', 'teacher'], portal: 'teacher', shell: true },
  { re: /^\/teacher\/grading$/, view: gradingListView, roles: ['admin', 'teacher'], portal: 'teacher', shell: true },
  { re: /^\/teacher\/grading\/([\w-]+)$/, view: graderView, roles: ['admin', 'teacher'], portal: 'teacher', shell: true },
  { re: /^\/teacher\/tests$/, view: testsView, roles: ['admin', 'teacher'], portal: 'teacher', shell: true },
  { re: /^\/teacher\/handouts$/, view: testsView, roles: ['admin', 'teacher'], portal: 'teacher', shell: true },
  { re: /^\/teacher\/planner$/, view: plannerView, roles: ['admin', 'teacher'], portal: 'teacher', shell: true },
  { re: /^\/teacher\/daily-tracker$/, view: dailyTrackerView, roles: ['admin', 'teacher'], portal: 'teacher', shell: true },

  // Candidate Hub (/student/*) — Gradient Lime Green (#84cc16 -> #22c55e)
  // Staff can also inspect Candidate Hub via the Dual-Role Switcher!
  { re: /^\/student$/, view: planView, roles: ['student', 'teacher', 'admin'], portal: 'student', shell: true },
  { re: /^\/student\/plan$/, view: planView, roles: ['student', 'teacher', 'admin'], portal: 'student', shell: true },
  { re: /^\/student\/daily-tracker$/, view: dailyTrackerView, roles: ['student', 'teacher', 'admin'], portal: 'student', shell: true },
  { re: /^\/student\/daily-drills$/, view: dailyDrillsView, roles: ['student', 'teacher', 'admin'], portal: 'student', shell: true },
  { re: /^\/student\/progress$/, view: progressView, roles: ['student', 'teacher', 'admin'], portal: 'student', shell: true },
  { re: /^\/student\/feedback$/, view: feedbackView, roles: ['student', 'teacher', 'admin'], portal: 'student', shell: true },
  { re: /^\/student\/error-notebook$/, view: mistakesView, roles: ['student', 'teacher', 'admin'], portal: 'student', shell: true },
  { re: /^\/student\/mistakes$/, view: mistakesView, roles: ['student', 'teacher', 'admin'], portal: 'student', shell: true },
  { re: /^\/student\/cdi-exam\/([\w-]+)$/, view: (r, c) => examView(r, { ...c, byTest: false }), roles: ['student', 'teacher', 'admin'], portal: 'student', shell: false },
  { re: /^\/student\/exam\/([\w-]+)$/, view: (r, c) => examView(r, { ...c, byTest: false }), roles: ['student', 'teacher', 'admin'], portal: 'student', shell: false },
  { re: /^\/student\/test\/([\w-]+)$/, view: (r, c) => examView(r, { ...c, byTest: true }), roles: null, portal: 'student', shell: false },
  { re: /^\/student\/review\/([\w-]+)$/, view: reviewView, roles: ['student', 'teacher', 'admin'], portal: 'student', shell: false },
];

const NAV = {
  student: [
    ['/student', 'Candidate Hub', 'home'],
    ['/student/daily-tracker', 'Daily Tracker', 'tracker'],
    ['/student/daily-drills', 'Daily Drills', 'drills'],
    ['/student/progress', 'Band Progress', 'progress'],
    ['/student/feedback', 'Graded Work', 'feedback'],
    ['/student/error-notebook', 'Error Notebook', 'mistakes'],
  ],
  teacher: [
    ['/teacher/students', 'Student Roster', 'students'],
    ['/teacher/grading', 'Grading Studio', 'grading'],
    ['/teacher/tests', 'Handout & Tests', 'tests'],
    ['/teacher/planner', 'Weekly Planner', 'planner'],
    ['/teacher/daily-tracker', 'My Tracker', 'tracker'],
  ],
  admin: [
    ['/admin', 'Command Center', 'admin'],
  ],
};

function normalizeLegacyPath(path) {
  if (path === '/t/admin' || path === '/admin/') return '/admin';
  if (path === '/t/tracker') return '/teacher/daily-tracker';
  if (path.startsWith('/t/')) return '/teacher/' + path.slice(3);
  if (path === '/s/tracker') return '/student/daily-tracker';
  if (path === '/s/plan' || path === '/student/dashboard') return '/student';
  if (path === '/s/mistakes') return '/student/error-notebook';
  if (path.startsWith('/s/')) return '/student/' + path.slice(3);
  return path;
}

function ensureShell(portal) {
  const key = `${portal}:${profile.role}`;
  if (app.dataset.shell !== key) {
    app.dataset.shell = key;
    const switcher = isStaff(profile.role) ? `
      <div class="neu-inset hidden items-center gap-1 rounded-2xl p-1 md:flex" role="navigation" aria-label="Workspace switcher">
        <a href="#/student" class="rounded-xl px-3 py-1.5 text-xs font-semibold transition-all ${portal === 'student' ? 'neu-lime-pill' : 'text-[var(--bp-ink-secondary)] hover:text-[var(--bp-ink-primary)]'}">Candidate Hub</a>
        <a href="#/teacher/students" class="rounded-xl px-3 py-1.5 text-xs font-semibold transition-all ${portal === 'teacher' ? 'neu-pressed text-[var(--bp-teacher)]' : 'text-[var(--bp-ink-secondary)] hover:text-[var(--bp-ink-primary)]'}">Tutor Studio</a>
        <a href="#/admin" class="rounded-xl px-3 py-1.5 text-xs font-semibold transition-all ${portal === 'admin' ? 'neu-pressed text-[var(--bp-admin)]' : 'text-[var(--bp-ink-secondary)] hover:text-[var(--bp-ink-primary)]'}">Command Center</a>
      </div>` : `<span class="neu-inset hidden rounded-full px-3 py-1 text-xs font-semibold text-[var(--bp-ink-secondary)] sm:inline-flex">Candidate Hub</span>`;

    const mobileSwitcher = isStaff(profile.role) ? `
      <div class="neu-inset mb-4 grid grid-cols-3 gap-1 rounded-2xl p-1 md:hidden">
        <a href="#/student" class="rounded-xl py-1.5 text-center text-[11px] font-bold ${portal === 'student' ? 'neu-lime-pill' : 'text-[var(--bp-ink-secondary)]'}">Candidate</a>
        <a href="#/teacher/students" class="rounded-xl py-1.5 text-center text-[11px] font-bold ${portal === 'teacher' ? 'neu-pressed text-[var(--bp-teacher)]' : 'text-[var(--bp-ink-secondary)]'}">Tutor</a>
        <a href="#/admin" class="rounded-xl py-1.5 text-center text-[11px] font-bold ${portal === 'admin' ? 'neu-pressed text-[var(--bp-admin)]' : 'text-[var(--bp-ink-secondary)]'}">Command</a>
      </div>` : '';

    const dockItems = portal === 'admin'
      ? [['/admin', 'Command', 'admin'], ['/teacher/students', 'Roster', 'students'], ['/teacher/grading', 'Grading', 'grading'], ['/teacher/tests', 'Tests', 'tests']]
      : NAV[portal].slice(0, 5);

    app.innerHTML = `
    <div class="min-h-screen w-full overflow-x-hidden">
      <!-- Sticky Top Utility Bar -->
      <header class="sticky top-0 z-30 border-b border-[var(--bp-border)] bg-bg/90 px-4 py-3 backdrop-blur-md lg:px-8">
        <div class="mx-auto flex max-w-[1640px] flex-wrap items-center justify-between gap-3">
          <div class="flex items-center gap-4">
            <a href="#${home(profile.role)}" class="focus:outline-none">${brandWordmark('text-xl')}</a>
            ${switcher}
          </div>

          <div class="flex items-center gap-2 sm:gap-3">
            <!-- Font-Size Scaler (A- / A / A+) -->
            <div class="neu-inset flex items-center gap-0.5 rounded-2xl p-1" role="group" aria-label="Reading font size">
              <button type="button" data-fs="dec" class="rounded-xl px-2 py-1 font-mono text-xs font-bold text-[var(--bp-ink-secondary)] hover:text-[var(--bp-ink-primary)] cursor-pointer" aria-label="Decrease reading font size">A-</button>
              <button type="button" data-fs="reset" class="rounded-xl px-2 py-1 font-mono text-xs font-bold text-[var(--bp-ink-primary)] cursor-pointer" aria-label="Reset reading font size">A</button>
              <button type="button" data-fs="inc" class="rounded-xl px-2 py-1 font-mono text-xs font-bold text-[var(--bp-ink-secondary)] hover:text-[var(--bp-ink-primary)] cursor-pointer" aria-label="Increase reading font size">A+</button>
            </div>

            <!-- 3-Way Theme Switcher -->
            <div class="neu-inset flex items-center gap-0.5 rounded-2xl p-1" role="group" aria-label="Theme mode">
              ${THEMES.map(([id, lbl, ic]) => `<button type="button" data-set-theme="${id}" title="${lbl} mode">${icon(ic, 'h-3.5 w-3.5')}<span class="hidden sm:inline">${lbl}</span></button>`).join('')}
            </div>

            <button type="button" id="signout" class="neu-raised-sm inline-flex items-center gap-1.5 rounded-2xl px-3 py-2 text-xs font-semibold text-[var(--bp-ink-primary)] cursor-pointer" title="Sign out">
              ${icon('logout', 'h-4 w-4')}<span class="hidden sm:inline">Exit</span>
            </button>
          </div>
        </div>
      </header>

      <!-- Desktop Sidebar + Responsive Workspace -->
      <div class="mx-auto flex max-w-[1640px] gap-7 px-4 pb-28 pt-5 lg:px-8 lg:pb-12">
        <aside class="hidden w-[260px] shrink-0 lg:block">
          <div class="neu-raised sticky top-24 flex flex-col rounded-[28px] p-5">
            <p class="px-2 text-[11px] font-bold uppercase tracking-widest text-[var(--bp-ink-muted)]">
              ${portal === 'admin' ? 'Command Center' : portal === 'teacher' ? 'Tutor Studio' : 'Candidate Hub'}
            </p>
            <nav class="mt-3 flex flex-col gap-1.5" aria-label="Portal navigation">
              ${NAV[portal].map(([p, l, ic]) => `<a class="nav-link" href="#${p}" data-nav="${p}">${icon(ic, 'h-4 w-4 shrink-0')}<span>${l}</span></a>`).join('')}
            </nav>
            <div class="neu-inset mt-6 rounded-2xl p-3.5">
              <p class="truncate text-sm font-bold text-[var(--bp-ink-primary)]">${esc(profile.full_name || 'Candidate')}</p>
              <p class="mt-0.5 font-mono text-[11px] uppercase tracking-wider text-[var(--bp-ink-muted)]">${esc(profile.role)} · ${esc(profile.exam_type || 'academic')}</p>
            </div>
          </div>
        </aside>

        <main id="view" class="min-w-0 flex-1">
          ${mobileSwitcher}
          <div class="mx-auto max-w-[1380px]" id="view-inner"></div>
        </main>
      </div>

      <!-- Tactile Mobile Bottom Navigation Dock (< 1024px) -->
      <nav class="mobile-bottom-dock neu-raised fixed inset-x-3 bottom-3 z-30 flex items-center justify-around rounded-[24px] px-2 pt-2.5 lg:hidden" aria-label="Mobile navigation">
        ${dockItems.map(([p, l, ic]) => `<a href="#${p}" data-nav="${p}" class="flex min-w-0 flex-1 flex-col items-center gap-1 rounded-2xl px-1.5 py-1.5 text-[10px] font-semibold text-[var(--bp-ink-secondary)] transition-all">${icon(ic, 'h-4 w-4')}<span class="truncate">${l.split(' ')[0]}</span></a>`).join('')}
      </nav>
    </div>`;

    qs('#signout').onclick = () => supabase.auth.signOut();
    qsa('[data-set-theme]').forEach((b) => { b.onclick = () => applyTheme(b.dataset.setTheme); });
    qsa('[data-fs]').forEach((b) => {
      b.onclick = () => {
        const cur = getFontSize();
        const act = b.dataset.fs;
        applyFontSize(act === 'inc' ? cur + 2 : act === 'dec' ? cur - 2 : 18);
      };
    });
    applyTheme(getTheme());
    applyFontSize(getFontSize());
  }
  return qs('#view-inner');
}

function setActive(path) {
  qsa('[data-nav]').forEach((a) => {
    const target = a.dataset.nav;
    const match = path === target || (target !== '/student' && target !== '/admin' && path.startsWith(target + '/'));
    if (match) a.setAttribute('aria-current', 'page');
    else a.removeAttribute('aria-current');
  });
}

async function route() {
  const my = ++token;
  if (cleanup) { try { await cleanup(); } catch { /* ignore */ } cleanup = null; }
  const rawPath = location.hash.replace(/^#/, '') || '/';
  const path = normalizeLegacyPath(rawPath);
  if (path !== rawPath) return nav(path);

  let session = null;
  try { session = await getSession(); } catch (e) { app.innerHTML = `<div class="p-8">${errorCard(e)}</div>`; return; }
  if (my !== token) return;

  if (!session) {
    profile = null;
    stopPresence();
    if (path !== '/login') return nav('/login');
  } else {
    if (!profile || profile.id !== session.user.id) {
      try { profile = await getMyProfile(); } catch (e) { app.innerHTML = `<div class="p-8">${errorCard(e)}</div>`; return; }
      if (my !== token) return;
      initPresence(profile);
      if (shouldPlayIntro(profile)) showIntroOverlay(profile.id);
    }
    if (profile.is_suspended && !isStaff(profile.role)) {
      app.dataset.shell = '';
      app.innerHTML = `<div class="mx-auto max-w-md p-8"><div class="card p-6"><h1 class="font-display text-2xl font-bold uppercase text-[var(--bp-danger)]">Account suspended</h1><p class="mt-2 text-sm text-[var(--bp-ink-secondary)]">Your account has been paused by your instructor.</p><button class="btn btn-secondary mt-4" id="susp-out">Sign out</button></div></div>`;
      qs('#susp-out').onclick = () => supabase.auth.signOut();
      return;
    }
    trackPath(path);
    if (path === '/' || path === '/login') return nav(home(profile.role));
  }

  let params = [];
  const r = routes.find((x) => { const m = x.re.exec(path); if (m) params = m.slice(1); return !!m; });
  if (!r) return nav(session ? home(profile.role) : '/login');
  if (r.roles && !r.roles.includes(profile?.role)) return nav(home(profile.role));

  document.documentElement.dataset.portal = r.portal || 'student';

  let target;
  if (r.shell) { target = ensureShell(r.portal); setActive(path); }
  else { app.dataset.shell = ''; app.innerHTML = ''; target = app; }

  try {
    const c = await r.view(target, { profile, params });
    if (my !== token) { if (typeof c === 'function') c(); } else cleanup = typeof c === 'function' ? c : null;
  } catch (e) {
    console.error(e);
    target.innerHTML = `<div class="mx-auto max-w-xl p-8">${errorCard(e)}<a class="btn btn-secondary mt-4" href="#${home(profile?.role)}">Back</a></div>`;
  }
}

supabase.auth.onAuthStateChange((event) => {
  if (event === 'SIGNED_OUT') { profile = null; stopPresence(); app.dataset.shell = ''; setTimeout(() => nav('/login'), 0); }
});
window.addEventListener('hashchange', route);
route();
