import './style.css';
import { supabase, getSession, getMyProfile } from './lib/supabaseClient.js';
import { qs, qsa, esc, nav, errorCard } from './lib/ui.js';
import { icon } from './lib/icons.js';
import { initPresence, trackPath, stopPresence } from './lib/presence.js';
import { loginView } from './views/login.js';
import { shouldPlayIntro, showIntroOverlay } from './views/intro.js';
import { planView, progressView, feedbackView, mistakesView } from './views/student.js';
import { dailyTrackerView } from './views/daily-tracker.js';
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

/* ---------- Theme Engine (Light / Dark / High-Contrast) ---------- */
const THEMES = [
  ['light', 'Light', 'sun'],
  ['dark', 'Dark', 'moon'],
  ['contrast', 'Contrast', 'contrast'],
];
function getTheme() {
  return localStorage.getItem('ielts-theme') || 'light';
}
function applyTheme(t) {
  const safe = ['light', 'dark', 'contrast'].includes(t) ? t : 'light';
  localStorage.setItem('ielts-theme', safe);
  if (safe === 'light') delete document.documentElement.dataset.theme;
  else document.documentElement.dataset.theme = safe;
  qsa('[data-set-theme]').forEach((b) => {
    const active = b.dataset.setTheme === safe;
    b.classList.toggle('bg-primary', active);
    b.classList.toggle('text-on-primary', active);
    b.classList.toggle('text-white/70', !active);
  });
}
applyTheme(getTheme());

/* ---------- 3-Portal Routing ---------- */
const routes = [
  { re: /^\/login$/, view: loginView, roles: null, portal: 'student', shell: false },

  // Platform Admin Portal (Indigo #4F46E5)
  { re: /^\/admin$/, view: adminPanelView, roles: ['admin', 'teacher'], portal: 'admin', shell: true },

  // Teacher Studio Portal (Teal #0D9488)
  { re: /^\/teacher\/students$/, view: studentsView, roles: ['admin', 'teacher'], portal: 'teacher', shell: true },
  { re: /^\/teacher\/grading$/, view: gradingListView, roles: ['admin', 'teacher'], portal: 'teacher', shell: true },
  { re: /^\/teacher\/grading\/([\w-]+)$/, view: graderView, roles: ['admin', 'teacher'], portal: 'teacher', shell: true },
  { re: /^\/teacher\/tests$/, view: testsView, roles: ['admin', 'teacher'], portal: 'teacher', shell: true },
  { re: /^\/teacher\/planner$/, view: plannerView, roles: ['admin', 'teacher'], portal: 'teacher', shell: true },
  { re: /^\/teacher\/daily-tracker$/, view: dailyTrackerView, roles: ['admin', 'teacher'], portal: 'teacher', shell: true },

  // Student Portal (Blue #2563EB + Amber #D97706)
  { re: /^\/student\/plan$/, view: planView, roles: ['student'], portal: 'student', shell: true },
  { re: /^\/student\/daily-tracker$/, view: dailyTrackerView, roles: ['student'], portal: 'student', shell: true },
  { re: /^\/student\/progress$/, view: progressView, roles: ['student'], portal: 'student', shell: true },
  { re: /^\/student\/feedback$/, view: feedbackView, roles: ['student'], portal: 'student', shell: true },
  { re: /^\/student\/mistakes$/, view: mistakesView, roles: ['student'], portal: 'student', shell: true },
  { re: /^\/student\/exam\/([\w-]+)$/, view: (r, c) => examView(r, { ...c, byTest: false }), roles: ['student'], portal: 'student', shell: false },
  { re: /^\/student\/test\/([\w-]+)$/, view: (r, c) => examView(r, { ...c, byTest: true }), roles: null, portal: 'student', shell: false },
  { re: /^\/student\/review\/([\w-]+)$/, view: reviewView, roles: ['student'], portal: 'student', shell: false },
];

const NAV = {
  admin: [
    ['/admin', 'Admin Control Center', 'admin'],
  ],
  teacher: [
    ['/teacher/students', 'Student progress', 'students'],
    ['/teacher/grading', 'Grading inbox', 'grading'],
    ['/teacher/tests', 'Test library', 'tests'],
    ['/teacher/planner', 'Weekly planner', 'planner'],
    ['/teacher/daily-tracker', 'Daily tracker', 'tracker'],
  ],
  student: [
    ['/student/plan', 'My plan', 'planner'],
    ['/student/daily-tracker', 'Daily tracker', 'tracker'],
    ['/student/progress', 'My progress', 'progress'],
    ['/student/feedback', 'Feedback & graded', 'feedback'],
    ['/student/mistakes', 'Mistake vault', 'mistakes'],
  ],
};

const isStaff = (role) => role === 'admin' || role === 'teacher';
const home = (role) => (isStaff(role) ? '/admin' : '/student/plan');

function normalizeLegacyPath(path) {
  if (path === '/t/admin') return '/admin';
  if (path === '/t/tracker') return '/teacher/daily-tracker';
  if (path.startsWith('/t/')) return '/teacher/' + path.slice(3);
  if (path === '/s/tracker') return '/student/daily-tracker';
  if (path === '/s/dashboard') return '/student/plan';
  if (path.startsWith('/s/')) return '/student/' + path.slice(3);
  if (path === '/student/dashboard') return '/student/plan';
  if (path === '/teacher') return '/teacher/students';
  if (path === '/student') return '/student/plan';
  return path;
}

function ensureShell(portal) {
  const key = `${portal}:${profile.role}`;
  if (app.dataset.shell !== key) {
    app.dataset.shell = key;
    const portalLabel = portal === 'admin' ? 'Platform Admin' : portal === 'teacher' ? 'Teacher Studio' : 'Student Portal';
    const switcher = isStaff(profile.role) ? `
      <div class="mt-3 grid grid-cols-2 gap-1 rounded-lg border border-white/10 bg-white/5 p-1">
        <a href="#/admin" class="flex items-center justify-center gap-1.5 rounded-md px-2 py-1.5 text-xs font-semibold transition-colors ${portal === 'admin' ? 'bg-[#4F46E5] text-white shadow-sm' : 'text-white/70 hover:text-white'}">${icon('admin', 'h-3.5 w-3.5')}<span>Admin</span></a>
        <a href="#/teacher/students" class="flex items-center justify-center gap-1.5 rounded-md px-2 py-1.5 text-xs font-semibold transition-colors ${portal === 'teacher' ? 'bg-[#0D9488] text-white shadow-sm' : 'text-white/70 hover:text-white'}">${icon('tests', 'h-3.5 w-3.5')}<span>Teacher</span></a>
      </div>` : '';

    app.innerHTML = `
    <div class="min-h-screen md:flex">
      <aside class="border-b border-white/10 bg-surface-deep p-3 text-white md:sticky md:top-0 md:flex md:h-screen md:w-64 md:flex-col md:border-b-0 md:border-r md:p-5">
        <div class="flex items-center justify-between gap-2 px-1 py-1">
          <div class="flex min-w-0 items-center gap-2.5">
            <span class="grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-primary text-on-primary shadow-sm">${icon('brand', 'h-4 w-4')}</span>
            <div class="min-w-0">
              <p class="truncate font-display text-sm font-extrabold tracking-tight text-white">IELTS Practice Hub</p>
              <p class="text-[11px] font-medium text-white/60">${portalLabel}</p>
            </div>
          </div>
        </div>
        ${switcher}
        <nav class="mt-3 flex gap-1 overflow-x-auto md:mt-5 md:flex-col" aria-label="Main">
          ${NAV[portal].map(([p, l, ic]) => `<a class="nav-link whitespace-nowrap" href="#${p}" data-nav="${p}">${icon(ic, 'h-4 w-4 shrink-0')}<span>${l}</span></a>`).join('')}
        </nav>
        <div class="mt-4 space-y-3 border-t border-white/10 pt-3 md:mt-auto">
          <div class="grid grid-cols-3 gap-1 rounded-lg border border-white/10 bg-white/5 p-1" role="group" aria-label="Theme mode">
            ${THEMES.map(([id, lbl, ic]) => `<button type="button" data-set-theme="${id}" title="${lbl} mode" class="flex items-center justify-center gap-1 rounded-md py-1 text-[11px] font-semibold transition-colors">${icon(ic, 'h-3.5 w-3.5')}<span>${lbl}</span></button>`).join('')}
          </div>
          <div class="flex items-center gap-2">
            <div class="min-w-0 flex-1 px-1 text-sm"><p class="truncate font-semibold text-white">${esc(profile.full_name || 'Account')}</p><p class="text-xs text-white/60">${isStaff(profile.role) ? 'Admin &amp; Teacher' : 'Student'}</p></div>
            <button class="inline-flex items-center gap-1.5 rounded-md border border-white/20 bg-white/10 px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-white/20" id="signout">${icon('logout', 'h-3.5 w-3.5')}<span>Exit</span></button>
          </div>
        </div>
      </aside>
      <main id="view" class="min-w-0 flex-1 p-5 md:p-8 lg:p-10"><div class="mx-auto max-w-6xl" id="view-inner"></div></main>
    </div>`;

    qs('#signout').onclick = () => supabase.auth.signOut();
    qsa('[data-set-theme]').forEach((b) => { b.onclick = () => applyTheme(b.dataset.setTheme); });
    applyTheme(getTheme());
  }
  return qs('#view-inner');
}

function setActive(path) {
  qsa('[data-nav]').forEach((a) => {
    if (path === a.dataset.nav || path.startsWith(a.dataset.nav + '/')) a.setAttribute('aria-current', 'page');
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
      app.innerHTML = `<div class="mx-auto max-w-md p-8"><div class="card p-6"><h1 class="font-display text-2xl font-bold text-danger">Account suspended</h1><p class="mt-2 text-sm text-muted">Your account has been paused by your teacher. Please contact your instructor for access.</p><button class="btn btn-secondary mt-4" id="susp-out">Sign out</button></div></div>`;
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
