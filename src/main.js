import './style.css';
import { supabase, getSession, getMyProfile } from './lib/supabaseClient.js';
import { qs, qsa, esc, nav, errorCard } from './lib/ui.js';
import { icon } from './lib/icons.js';
import { brandWordmark } from './lib/neu.js';
import { initPresence, trackPath, stopPresence } from './lib/presence.js';
import { loginView } from './views/login.js';
import { planView, cdiExamHubView, progressView, feedbackView, mistakesView } from './views/student.js';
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
let shellCleanup = null;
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
    b.className = `inline-flex items-center justify-center gap-1 rounded-xl px-2.5 py-1.5 text-xs font-semibold transition-all cursor-pointer ${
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
  qsa('[data-fs-label]').forEach((el) => {
    el.textContent = `${safe}px`;
  });
}
applyTheme(getTheme());
applyFontSize(getFontSize());

/* ---------- 3-Portal Routing ---------- */
const isStaff = (role) => role === 'admin' || role === 'teacher';
const home = (role) => (isStaff(role) ? '/admin' : '/student/dashboard');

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
  { re: /^\/student$/, view: planView, roles: ['student', 'teacher', 'admin'], portal: 'student', shell: true },
  { re: /^\/student\/dashboard$/, view: planView, roles: ['student', 'teacher', 'admin'], portal: 'student', shell: true },
  { re: /^\/student\/plan$/, view: planView, roles: ['student', 'teacher', 'admin'], portal: 'student', shell: true },
  { re: /^\/student\/daily-tracker$/, view: dailyTrackerView, roles: ['student', 'teacher', 'admin'], portal: 'student', shell: true },
  { re: /^\/student\/daily-drills$/, view: dailyDrillsView, roles: ['student', 'teacher', 'admin'], portal: 'student', shell: true, focus: true },
  { re: /^\/student\/daily-drills\/([\w-]+)$/, view: dailyDrillsView, roles: ['student', 'teacher', 'admin'], portal: 'student', shell: true, focus: true },
  { re: /^\/student\/cdi-exam$/, view: cdiExamHubView, roles: ['student', 'teacher', 'admin'], portal: 'student', shell: true },
  { re: /^\/student\/progress$/, view: progressView, roles: ['student', 'teacher', 'admin'], portal: 'student', shell: true },
  { re: /^\/student\/feedback$/, view: feedbackView, roles: ['student', 'teacher', 'admin'], portal: 'student', shell: true },
  { re: /^\/student\/error-notebook$/, view: mistakesView, roles: ['student', 'teacher', 'admin'], portal: 'student', shell: true },
  { re: /^\/student\/mistakes$/, view: mistakesView, roles: ['student', 'teacher', 'admin'], portal: 'student', shell: true },
  { re: /^\/student\/cdi-exam\/([\w-]+)$/, view: (r, c) => examView(r, { ...c, byTest: false }), roles: ['student', 'teacher', 'admin'], portal: 'student', shell: false },
  { re: /^\/student\/exam\/([\w-]+)$/, view: (r, c) => examView(r, { ...c, byTest: false }), roles: ['student', 'teacher', 'admin'], portal: 'student', shell: false },
  { re: /^\/student\/test\/([\w-]+)$/, view: (r, c) => examView(r, { ...c, byTest: true }), roles: null, portal: 'student', shell: false },
  { re: /^\/student\/review\/([\w-]+)$/, view: reviewView, roles: ['student', 'teacher', 'admin'], portal: 'student', shell: false },
];

const NAV_GROUPS = {
  // Minimal 5-item plain-English navigation for Student Portal
  student: [
    {
      label: '',
      items: [
        ['/student/dashboard', 'Home', 'home'],
        ['/student/daily-tracker', 'Daily Tracker', 'tracker'],
        ['/student/daily-drills', 'Drills', 'drills'],
        ['/student/cdi-exam', 'CDI Exams', 'tests'],
        ['/student/error-notebook', 'Errors', 'mistakes'],
      ],
    },
  ],
  teacher: [
    {
      label: 'OVERVIEW',
      items: [['/teacher/students', 'Student Roster', 'students']],
    },
    {
      label: 'DAILY ROUTINE',
      items: [
        ['/teacher/planner', 'Weekly Planner', 'planner'],
        ['/teacher/daily-tracker', 'My Tracker', 'tracker'],
      ],
    },
    {
      label: 'EXAM & DRILLS',
      items: [
        ['/teacher/grading', 'Grading Studio', 'grading'],
        ['/teacher/tests', 'Handout & Tests', 'tests'],
      ],
    },
  ],
  admin: [
    {
      label: 'OVERVIEW',
      items: [['/admin', 'Command Center', 'admin']],
    },
    {
      label: 'ANALYTICS',
      items: [
        ['/teacher/students', 'Student Roster', 'students'],
        ['/teacher/grading', 'Grading Studio', 'grading'],
      ],
    },
  ],
};

const NAV = Object.fromEntries(
  Object.entries(NAV_GROUPS).map(([k, groups]) => [k, groups.flatMap((g) => g.items)])
);

function normalizeLegacyPath(path) {
  if (path === '/t/admin' || path === '/admin/') return '/admin';
  if (path === '/t/tracker') return '/teacher/daily-tracker';
  if (path.startsWith('/t/')) return '/teacher/' + path.slice(3);
  if (path === '/s/tracker') return '/student/daily-tracker';
  if (path === '/s/plan' || path === '/student' || path === '/student/plan') return '/student/dashboard';
  if (path === '/s/mistakes') return '/student/error-notebook';
  if (path.startsWith('/s/')) return '/student/' + path.slice(3);
  return path;
}

function inlineDisplayControlsHtml() {
  return `
    <!-- Font-Size Scaler (A- / A / A+) -->
    <div class="neu-inset flex items-center gap-0.5 rounded-2xl p-1" role="group" aria-label="Reading font size">
      <button type="button" data-fs="dec" class="rounded-xl px-2 py-1 font-mono text-xs font-bold text-[var(--bp-ink-secondary)] hover:text-[var(--bp-ink-primary)] transition-transform duration-150 active:scale-[0.98] cursor-pointer" aria-label="Decrease reading font size">A-</button>
      <button type="button" data-fs="reset" class="rounded-xl px-2 py-1 font-mono text-xs font-bold text-[var(--bp-ink-primary)] transition-transform duration-150 active:scale-[0.98] cursor-pointer" aria-label="Reset reading font size">A</button>
      <button type="button" data-fs="inc" class="rounded-xl px-2 py-1 font-mono text-xs font-bold text-[var(--bp-ink-secondary)] hover:text-[var(--bp-ink-primary)] transition-transform duration-150 active:scale-[0.98] cursor-pointer" aria-label="Increase reading font size">A+</button>
    </div>
    <!-- 3-Way Theme Switcher -->
    <div class="neu-inset flex items-center gap-0.5 rounded-2xl p-1" role="group" aria-label="Theme mode">
      ${THEMES.map(([id, lbl, ic]) => `<button type="button" data-set-theme="${id}" title="${lbl} mode">${icon(ic, 'h-3.5 w-3.5')}<span class="hidden sm:inline">${lbl}</span></button>`).join('')}
    </div>`;
}

function displayPopoverHtml() {
  return `
    <div class="relative" id="bp-display-wrap">
      <button type="button" id="bp-display-btn" class="neu-raised-sm inline-flex items-center gap-1.5 rounded-2xl px-3 py-2 text-xs font-semibold text-[var(--bp-ink-primary)] transition-transform duration-150 active:scale-[0.98] cursor-pointer" aria-haspopup="true" aria-expanded="false" title="Display settings">
        ${icon('sliders', 'h-4 w-4')}<span class="hidden sm:inline">Display</span>
      </button>
      <div id="bp-display-pop" class="neu-raised hidden absolute right-0 top-12 z-40 w-64 space-y-4 rounded-[22px] p-4" role="dialog" aria-label="Display settings">
        <div>
          <div class="mb-2 flex items-center justify-between">
            <span class="text-[11px] font-bold uppercase tracking-wider text-[var(--bp-ink-muted)]">Theme</span>
          </div>
          <div class="neu-inset grid grid-cols-3 gap-1 rounded-2xl p-1" role="group" aria-label="Theme mode">
            ${THEMES.map(([id, lbl, ic]) => `<button type="button" data-set-theme="${id}" title="${lbl} mode">${icon(ic, 'h-3.5 w-3.5')}<span>${lbl}</span></button>`).join('')}
          </div>
        </div>
        <div>
          <div class="mb-2 flex items-center justify-between">
            <span class="text-[11px] font-bold uppercase tracking-wider text-[var(--bp-ink-muted)]">Reading Size</span>
            <span data-fs-label class="font-mono text-[11px] font-bold text-[var(--bp-ink-primary)]">${getFontSize()}px</span>
          </div>
          <div class="neu-inset grid grid-cols-3 gap-1 rounded-2xl p-1" role="group" aria-label="Reading font size">
            <button type="button" data-fs="dec" class="rounded-xl py-1.5 font-mono text-xs font-bold text-[var(--bp-ink-secondary)] hover:text-[var(--bp-ink-primary)] cursor-pointer" aria-label="Decrease reading font size">A-</button>
            <button type="button" data-fs="reset" class="rounded-xl py-1.5 font-mono text-xs font-bold text-[var(--bp-ink-primary)] cursor-pointer" aria-label="Reset reading font size">A</button>
            <button type="button" data-fs="inc" class="rounded-xl py-1.5 font-mono text-xs font-bold text-[var(--bp-ink-secondary)] hover:text-[var(--bp-ink-primary)] cursor-pointer" aria-label="Increase reading font size">A+</button>
          </div>
        </div>
      </div>
    </div>`;
}

function ensureShell(portal, focusMode = false) {
  const isStudentPortal = portal === 'student';
  const studentFocus = isStudentPortal && focusMode;
  const key = `${portal}:${profile.role}:${studentFocus ? 'focus' : 'std'}`;

  if (app.dataset.shell !== key) {
    if (shellCleanup) { try { shellCleanup(); } catch { /* ignore */ } shellCleanup = null; }
    app.dataset.shell = key;

    // Only render multi-role workspace switcher for staff/multi-role accounts
    const sidebarSwitcher = isStaff(profile.role) ? `
      <div class="neu-inset mb-4 grid grid-cols-1 gap-1 rounded-2xl p-1" role="navigation" aria-label="Role Workspace Switcher">
        <a href="#/student/dashboard" data-drawer-close class="flex h-9 items-center justify-between rounded-xl px-3 text-xs font-semibold transition-all duration-150 active:scale-[0.98] motion-reduce:transition-none ${portal === 'student' ? 'neu-lime-pill' : 'text-[var(--bp-ink-secondary)] hover:text-[var(--bp-ink-primary)]'}"><span>Candidate Hub</span></a>
        <a href="#/teacher/students" data-drawer-close class="flex h-9 items-center justify-between rounded-xl px-3 text-xs font-semibold transition-all duration-150 active:scale-[0.98] motion-reduce:transition-none ${portal === 'teacher' ? 'neu-pressed text-[var(--bp-teacher)]' : 'text-[var(--bp-ink-secondary)] hover:text-[var(--bp-ink-primary)]'}"><span>Tutor Studio</span></a>
        <a href="#/admin" data-drawer-close class="flex h-9 items-center justify-between rounded-xl px-3 text-xs font-semibold transition-all duration-150 active:scale-[0.98] motion-reduce:transition-none ${portal === 'admin' ? 'neu-pressed text-[var(--bp-admin)]' : 'text-[var(--bp-ink-secondary)] hover:text-[var(--bp-ink-primary)]'}"><span>Command Center</span></a>
      </div>` : '';

    const groupedNavHtml = (closeAttr = '') => NAV_GROUPS[portal].map((group) => `
      <div class="flex flex-col gap-1">
        ${group.label ? `<p class="nav-section-label">${group.label}</p>` : ''}
        ${group.items.map(([p, l, ic]) => `<a class="nav-link" href="#${p}" data-nav="${p}" ${closeAttr}>${icon(ic, 'h-4 w-4 shrink-0')}<span class="truncate">${l}</span></a>`).join('')}
      </div>`).join('');

    const dockItems = portal === 'admin'
      ? [['/admin', 'Command', 'admin'], ['/teacher/students', 'Roster', 'students'], ['/teacher/grading', 'Grading', 'grading'], ['/teacher/tests', 'Tests', 'tests']]
      : NAV[portal].slice(0, 5);

    const usePopoverControls = isStudentPortal && !studentFocus;

    app.innerHTML = `
    <div class="min-h-screen w-full overflow-x-hidden">
      <!-- Clean Sticky Top Utility Bar -->
      <header class="sticky top-0 z-30 h-16 border-b border-[var(--bp-border)] bg-bg/90 backdrop-blur-md">
        <div class="mx-auto flex h-full max-w-[1400px] items-center justify-between gap-3 px-4 sm:px-6 lg:px-8">
          <div class="flex items-center gap-3">
            ${studentFocus
              ? `<a href="#/student/dashboard" class="neu-raised-sm inline-flex items-center gap-1.5 rounded-2xl px-3 py-2 text-xs font-semibold text-[var(--bp-ink-primary)] transition-transform duration-150 active:scale-[0.98]">${icon('arrowLeft', 'h-4 w-4')}<span>Exit to Dashboard</span></a>`
              : `<button type="button" id="drawer-open" class="neu-raised-sm inline-flex h-10 w-10 items-center justify-center rounded-2xl text-[var(--bp-ink-primary)] transition-transform duration-150 active:scale-[0.98] motion-reduce:transition-none lg:hidden cursor-pointer" aria-label="Open navigation menu" aria-expanded="false">
                  ${icon('menu', 'h-5 w-5')}
                </button>`
            }
            <a href="#${home(profile.role)}" class="focus:outline-none ${studentFocus ? 'hidden sm:inline-flex' : ''}">${brandWordmark('text-xl')}</a>
          </div>

          <div class="flex items-center gap-2 sm:gap-3">
            ${usePopoverControls ? displayPopoverHtml() : inlineDisplayControlsHtml()}
            <button type="button" id="signout" class="neu-raised-sm inline-flex items-center gap-1.5 rounded-2xl px-3 py-2 text-xs font-semibold text-[var(--bp-ink-primary)] transition-transform duration-150 active:scale-[0.98] motion-reduce:transition-none cursor-pointer" title="Sign out">
              ${icon('logout', 'h-4 w-4')}<span class="hidden sm:inline">Exit</span>
            </button>
          </div>
        </div>
      </header>

      ${studentFocus ? '' : `
      <!-- Tablet & Mobile Slide-Over Navigation Drawer (< 1024px) -->
      <div id="nav-drawer" class="fixed inset-0 z-40 hidden lg:hidden" role="dialog" aria-modal="true" aria-label="Navigation menu">
        <div id="drawer-backdrop" class="bp-drawer-backdrop fixed inset-0 bg-black/40 opacity-0 backdrop-blur-[2px]"></div>
        <aside id="drawer-panel" class="bp-drawer-panel neu-raised fixed inset-y-0 left-0 flex w-72 max-w-[85vw] -translate-x-full flex-col overflow-y-auto rounded-r-[28px] p-5">
          <div class="mb-4 flex items-center justify-between">
            ${brandWordmark('text-lg')}
            <button type="button" id="drawer-close-btn" class="neu-raised-sm grid h-9 w-9 place-items-center rounded-xl text-[var(--bp-ink-primary)] cursor-pointer" aria-label="Close navigation menu">
              ${icon('x', 'h-4 w-4')}
            </button>
          </div>
          ${sidebarSwitcher}
          <nav class="flex flex-1 flex-col gap-1.5" aria-label="Mobile portal navigation">
            ${groupedNavHtml('data-drawer-close')}
          </nav>
          <div class="neu-inset mt-6 rounded-2xl p-3.5">
            <p class="truncate text-sm font-bold text-[var(--bp-ink-primary)]">${esc(profile.full_name || 'Candidate')}</p>
            <p class="mt-0.5 font-mono text-[11px] uppercase tracking-wider text-[var(--bp-ink-muted)]">${esc(profile.role)} · ${esc(profile.exam_type || 'academic')}</p>
          </div>
        </aside>
      </div>`}

      <!-- Main Workspace (Sidebar automatically hidden in Student Focus Mode) -->
      <div class="mx-auto flex max-w-[1400px] items-start gap-6 px-4 ${studentFocus ? 'pb-12' : 'pb-24 lg:pb-12'} pt-5 sm:px-6 lg:px-8">
        ${studentFocus ? '' : `
        <aside class="hidden w-60 shrink-0 lg:block">
          <div class="neu-raised sticky top-20 flex flex-col rounded-[28px] p-4">
            ${sidebarSwitcher}
            <nav class="flex flex-col gap-1.5" aria-label="Portal navigation">
              ${groupedNavHtml()}
            </nav>
            <div class="neu-inset mt-5 rounded-2xl px-3.5 py-2.5">
              <p class="truncate text-xs font-bold text-[var(--bp-ink-primary)]">${esc(profile.full_name || 'Candidate')}</p>
              <p class="mt-0.5 font-mono text-[10px] uppercase tracking-wider text-[var(--bp-ink-muted)]">${esc(profile.exam_type || 'academic')}</p>
            </div>
          </div>
        </aside>`}

        <main id="view" class="min-w-0 flex-1">
          <div id="view-inner" class="space-y-5 lg:space-y-6"></div>
        </main>
      </div>

      ${studentFocus ? '' : `
      <!-- Fixed Mobile Bottom Navigation Bar (< 768px) -->
      <nav class="mobile-bottom-dock pb-safe neu-raised fixed inset-x-3 bottom-2 z-30 flex items-center justify-around rounded-[24px] px-2 pt-2 md:hidden" aria-label="Mobile navigation">
        ${dockItems.map(([p, l, ic]) => `<a href="#${p}" data-nav="${p}" class="flex min-w-0 flex-1 flex-col items-center gap-1 rounded-2xl px-1.5 py-1.5 text-[10px] font-semibold text-[var(--bp-ink-secondary)] transition-all duration-150 active:scale-[0.98] motion-reduce:transition-none">${icon(ic, 'h-4 w-4')}<span class="truncate">${l === 'Daily Tracker' ? 'Tracker' : l === 'CDI Exams' ? 'Exams' : l.split(' ')[0]}</span></a>`).join('')}
      </nav>`}
    </div>`;

    // Slide-over drawer controller (220ms ease-out)
    const drawer = qs('#nav-drawer');
    const backdrop = qs('#drawer-backdrop');
    const panel = qs('#drawer-panel');
    const openBtn = qs('#drawer-open');
    const closeDrawer = () => {
      if (!drawer || drawer.classList.contains('hidden')) return;
      backdrop.classList.add('opacity-0');
      panel.classList.add('-translate-x-full');
      openBtn?.setAttribute('aria-expanded', 'false');
      setTimeout(() => drawer.classList.add('hidden'), 220);
    };
    const openDrawer = () => {
      if (!drawer) return;
      drawer.classList.remove('hidden');
      openBtn?.setAttribute('aria-expanded', 'true');
      requestAnimationFrame(() => {
        backdrop.classList.remove('opacity-0');
        panel.classList.remove('-translate-x-full');
      });
    };
    openBtn?.addEventListener('click', openDrawer);
    qs('#drawer-close-btn')?.addEventListener('click', closeDrawer);
    backdrop?.addEventListener('click', closeDrawer);
    qsa('[data-drawer-close]').forEach((el) => el.addEventListener('click', closeDrawer));

    // Display Settings popover controller (Student non-focus pages)
    const dispBtn = qs('#bp-display-btn');
    const dispPop = qs('#bp-display-pop');
    const dispWrap = qs('#bp-display-wrap');
    const closeDisplayPop = () => {
      if (!dispPop || dispPop.classList.contains('hidden')) return;
      dispPop.classList.add('hidden');
      dispBtn?.setAttribute('aria-expanded', 'false');
    };
    const onDocClick = (e) => {
      if (dispWrap && !dispWrap.contains(e.target)) closeDisplayPop();
    };
    const onDocKey = (e) => {
      if (e.key === 'Escape') { closeDisplayPop(); closeDrawer(); }
    };
    if (dispBtn && dispPop) {
      dispBtn.onclick = (e) => {
        e.stopPropagation();
        const open = dispPop.classList.toggle('hidden');
        dispBtn.setAttribute('aria-expanded', String(!open));
      };
      document.addEventListener('click', onDocClick);
    }
    document.addEventListener('keydown', onDocKey);
    shellCleanup = () => {
      document.removeEventListener('click', onDocClick);
      document.removeEventListener('keydown', onDocKey);
    };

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
    const match = path === target || (target !== '/student/dashboard' && target !== '/admin' && path.startsWith(target + '/'));
    if (match) a.setAttribute('aria-current', 'page');
    else a.removeAttribute('aria-current');
  });
}

async function route() {
  const my = ++token;
  if (cleanup) { try { await cleanup(); } catch { /* ignore */ } cleanup = null; }
  const rawHash = location.hash.replace(/^#/, '') || '/';
  const [rawPath, queryStr = ''] = rawHash.split('?');
  const path = normalizeLegacyPath(rawPath || '/');
  if (path !== rawPath) return nav(queryStr ? `${path}?${queryStr}` : path);
  const query = new URLSearchParams(queryStr);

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
  if (r.shell) { target = ensureShell(r.portal, Boolean(r.focus)); setActive(path); }
  else {
    if (shellCleanup) { try { shellCleanup(); } catch { /* ignore */ } shellCleanup = null; }
    app.dataset.shell = '';
    app.innerHTML = '';
    target = app;
  }

  try {
    const c = await r.view(target, { profile, params, query });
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
