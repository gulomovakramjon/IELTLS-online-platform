import './style.css';
import { supabase, getSession, getMyProfile } from './lib/supabaseClient.js';
import { qs, qsa, esc, nav, errorCard } from './lib/ui.js';
import { icon } from './lib/icons.js';
import { brandWordmark } from './lib/neu.js';
import { initPresence, trackPath, stopPresence } from './lib/presence.js';
import { loginView } from './views/login.js';
import { planView, skillsHubView, skillSectionView } from './views/student.js';
import { profileView } from './views/profile.js';
import { dailyTrackerView } from './views/daily-tracker.js';
import { messagesView } from './views/messages.js';
import { notificationBellHtml, initNotificationCenter } from './lib/notifications.js';
import { messagesButtonHtml, initHeaderMessages } from './lib/header-messages.js';
import { avatarHtml } from './lib/profile-utils.js';
import { mountInstallCornerPopup, isAppInstalled, triggerAppInstall } from './lib/pwa.js';
import { adminPanelView } from './views/admin-panel.js';
import { studentsView } from './views/teacher-students.js';
import { gradingListView, graderView } from './views/teacher-grading.js';
import { testsView } from './views/teacher-tests.js';
import { plannerView } from './views/teacher-planner.js';
import { teacherTasksView } from './views/teacher-tasks.js';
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
  { re: /^\/teacher\/tasks$/, view: teacherTasksView, roles: ['admin', 'teacher'], portal: 'teacher', shell: true },
  { re: /^\/teacher\/daily-tracker$/, view: dailyTrackerView, roles: ['admin', 'teacher'], portal: 'teacher', shell: true },
  { re: /^\/teacher\/messages$/, view: messagesView, roles: ['admin', 'teacher'], portal: 'teacher', shell: true },

  // Candidate Hub (/student/*) — Direct 4 CDI Skill Sections + Home + Daily Tasks + Profile + Messages
  { re: /^\/student\/dashboard$/, view: planView, roles: ['student', 'teacher', 'admin'], portal: 'student', shell: true },
  { re: /^\/student\/daily-todo$/, view: dailyTrackerView, roles: ['student', 'teacher', 'admin'], portal: 'student', shell: true },
  { re: /^\/student\/listening$/, view: (r, c) => skillSectionView(r, { ...c, skill: 'listening' }), roles: ['student', 'teacher', 'admin'], portal: 'student', shell: true },
  { re: /^\/student\/reading$/, view: (r, c) => skillSectionView(r, { ...c, skill: 'reading' }), roles: ['student', 'teacher', 'admin'], portal: 'student', shell: true },
  { re: /^\/student\/writing$/, view: (r, c) => skillSectionView(r, { ...c, skill: 'writing' }), roles: ['student', 'teacher', 'admin'], portal: 'student', shell: true },
  { re: /^\/student\/speaking$/, view: (r, c) => skillSectionView(r, { ...c, skill: 'speaking' }), roles: ['student', 'teacher', 'admin'], portal: 'student', shell: true },
  { re: /^\/student\/skills$/, view: skillsHubView, roles: ['student', 'teacher', 'admin'], portal: 'student', shell: true },
  { re: /^\/student\/profile$/, view: profileView, roles: ['student', 'teacher', 'admin'], portal: 'student', shell: true },
  { re: /^\/student\/analytics$/, view: (r, c) => profileView(r, { ...c, initialTab: 'analytics' }), roles: ['student', 'teacher', 'admin'], portal: 'student', shell: true },
  { re: /^\/student\/messages$/, view: messagesView, roles: ['student', 'teacher', 'admin'], portal: 'student', shell: true },

  // Fullscreen CDI Exam & Review Shells
  { re: /^\/student\/cdi-exam\/([\w-]+)$/, view: (r, c) => examView(r, { ...c, byTest: false }), roles: ['student', 'teacher', 'admin'], portal: 'student', shell: false },
  { re: /^\/student\/exam\/([\w-]+)$/, view: (r, c) => examView(r, { ...c, byTest: false }), roles: ['student', 'teacher', 'admin'], portal: 'student', shell: false },
  { re: /^\/student\/test\/([\w-]+)$/, view: (r, c) => examView(r, { ...c, byTest: true }), roles: null, portal: 'student', shell: false },
  { re: /^\/student\/review\/([\w-]+)$/, view: reviewView, roles: ['student', 'teacher', 'admin'], portal: 'student', shell: false },
];

const NAV_GROUPS = {
  student: [
    {
      label: 'DAILY STUDY',
      items: [
        ['/student/dashboard', 'Home', 'home'],
        ['/student/daily-todo', 'Daily Tasks', 'tracker'],
      ],
    },
    {
      label: 'IELTS CDI SKILLS',
      items: [
        ['/student/listening', 'Listening', 'listening'],
        ['/student/reading', 'Reading', 'reading'],
        ['/student/writing', 'Writing', 'writing'],
        ['/student/speaking', 'Speaking', 'speaking'],
      ],
    },
    {
      label: 'ACCOUNT',
      items: [
        ['/student/profile', 'Profile & Rank', 'user'],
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
        ['/teacher/tasks', 'Task Hub', 'drills'],
        ['/teacher/planner', 'Assignments', 'planner'],
        ['/teacher/messages', 'Messages', 'feedback'],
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
      label: 'MANAGEMENT',
      items: [
        ['/teacher/tasks', 'Task Hub', 'drills'],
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
  if (path === '/s/plan' || path === '/student' || path === '/student/plan') return '/student/dashboard';
  if (path === '/s/tracker' || path === '/student/daily-tracker') return '/student/daily-todo';
  if (path === '/student/daily-drills' || path === '/student/practice-sets') return '/student/daily-todo?tab=practice';
  if (path.startsWith('/student/daily-drills/')) return '/student/daily-todo?tab=practice&set=' + path.slice('/student/daily-drills/'.length);
  if (path.startsWith('/student/practice-sets/')) return '/student/daily-todo?tab=practice&set=' + path.slice('/student/practice-sets/'.length);
  if (path === '/student/cdi-exam') return '/student/listening';
  if (path === '/s/mistakes' || path === '/student/error-notebook' || path === '/student/mistakes') return '/student/profile?tab=analytics&sub=mistakes';
  if (path === '/student/progress' || path === '/student/feedback') return '/student/profile?tab=analytics';
  if (path.startsWith('/s/')) return '/student/' + path.slice(3);
  return path;
}

function inlineDisplayControlsHtml() {
  return `
    <div class="neu-inset hidden items-center gap-0.5 rounded-2xl p-1 sm:flex" role="group" aria-label="Reading font size">
      <button type="button" data-fs="dec" class="rounded-xl px-2 py-1 font-mono text-xs font-bold text-[var(--bp-ink-secondary)] hover:text-[var(--bp-ink-primary)] transition-transform duration-150 active:scale-[0.98] cursor-pointer" aria-label="Decrease reading font size">A-</button>
      <button type="button" data-fs="reset" class="rounded-xl px-2 py-1 font-mono text-xs font-bold text-[var(--bp-ink-primary)] transition-transform duration-150 active:scale-[0.98] cursor-pointer" aria-label="Reset reading font size">A</button>
      <button type="button" data-fs="inc" class="rounded-xl px-2 py-1 font-mono text-xs font-bold text-[var(--bp-ink-secondary)] hover:text-[var(--bp-ink-primary)] transition-transform duration-150 active:scale-[0.98] cursor-pointer" aria-label="Increase reading font size">A+</button>
    </div>
    <div class="neu-inset hidden items-center gap-0.5 rounded-2xl p-1 md:flex" role="group" aria-label="Theme mode">
      ${THEMES.map(([id, lbl, ic]) => `<button type="button" data-set-theme="${id}" title="${lbl} mode">${icon(ic, 'h-3.5 w-3.5')}<span class="hidden lg:inline">${lbl}</span></button>`).join('')}
    </div>`;
}

function displayPopoverHtml() {
  return `
    <div class="relative" id="bp-display-wrap">
      <button type="button" id="bp-display-btn" class="bp-nav-icon-btn neu-raised-sm inline-flex h-10 w-10 items-center justify-center gap-1.5 rounded-2xl text-xs font-semibold text-[var(--bp-ink-primary)] transition-transform duration-150 active:scale-[0.98] sm:w-auto sm:px-3 cursor-pointer" aria-haspopup="true" aria-expanded="false" title="Display settings" aria-label="Display settings">
        ${icon('sliders', 'h-4 w-4')}<span class="bp-nav-label hidden sm:inline">Display</span>
      </button>
      <div id="bp-display-pop" class="neu-raised hidden absolute right-0 top-12 z-40 w-64 max-w-[calc(100vw-2rem)] space-y-4 rounded-[22px] p-4" role="dialog" aria-label="Display settings">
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
      ? [['/admin', 'Command', 'admin'], ['/teacher/tasks', 'Tasks', 'drills'], ['/teacher/students', 'Roster', 'students'], ['/teacher/grading', 'Grading', 'grading']]
      : portal === 'student'
        ? [
            ['/student/dashboard', 'Home', 'home'],
            ['/student/daily-todo', 'Tasks', 'tracker'],
            ['/student/listening', 'Listen', 'listening'],
            ['/student/reading', 'Read', 'reading'],
            ['/student/writing', 'Write', 'writing'],
            ['/student/speaking', 'Speak', 'speaking'],
            ['/student/profile', 'Profile', 'user'],
          ]
        : NAV[portal].slice(0, 5);

    const usePopoverControls = !studentFocus;
    const showTopInstall = !isAppInstalled() && !studentFocus;

    app.innerHTML = `
    <div class="min-h-screen w-full overflow-x-clip">
      <!-- Scroll-Adaptive Fixed Top Utility Bar (Desktop + Mobile) -->
      <header id="bp-top-header" data-scrolled="false" data-nav-compact="false" class="fixed inset-x-0 top-0 z-30 h-16 border-b border-[var(--bp-border)] bg-bg/90 backdrop-blur-md">
        <div class="mx-auto flex h-full max-w-[1400px] items-center justify-between gap-2 px-3 sm:gap-3 sm:px-6 lg:px-8">
          <div class="flex min-w-0 items-center gap-2 sm:gap-3">
            ${studentFocus
              ? `<a href="#/student/dashboard" class="bp-nav-icon-btn neu-raised-sm inline-flex h-10 items-center gap-1.5 rounded-2xl px-3 text-xs font-semibold text-[var(--bp-ink-primary)] transition-transform duration-150 active:scale-[0.98]">${icon('arrowLeft', 'h-4 w-4')}<span class="bp-nav-label hidden sm:inline">Exit to Dashboard</span><span class="bp-nav-label sm:hidden">Back</span></a>`
              : ''
            }
            <a href="#${home(profile.role)}" class="bp-nav-icon-btn inline-flex items-center rounded-2xl px-1.5 py-1 focus:outline-none ${studentFocus ? 'hidden sm:inline-flex' : ''}">${brandWordmark('text-lg sm:text-xl')}</a>
          </div>

          <div class="flex shrink-0 items-center gap-1.5 sm:gap-2.5">
            ${showTopInstall ? `
              <button type="button" id="bp-top-install" class="bp-nav-icon-btn btn btn-primary h-10 px-2.5 text-[11px] sm:px-3.5 sm:text-xs" title="Download BandPilot App">
                ${icon('download', 'h-4 w-4')}<span class="bp-nav-label hidden sm:inline">Download App</span>
              </button>` : ''}
            ${messagesButtonHtml(portal)}
            ${notificationBellHtml()}
            ${usePopoverControls ? displayPopoverHtml() : inlineDisplayControlsHtml()}
            <a href="#/student/profile" id="bp-header-avatar" class="bp-nav-icon-btn inline-flex h-10 w-10 items-center justify-center rounded-full transition-transform duration-150 active:scale-[0.96]" title="${esc(profile.full_name || 'Profile')}" aria-label="Profile">
              ${avatarHtml(profile, 'h-9 w-9', 'text-xs')}
            </a>
            <button type="button" id="signout" class="bp-nav-icon-btn neu-raised-sm ${studentFocus ? 'hidden sm:inline-flex' : 'inline-flex'} h-10 w-10 items-center justify-center gap-1.5 rounded-2xl text-xs font-semibold text-[var(--bp-ink-primary)] transition-transform duration-150 active:scale-[0.98] sm:w-auto sm:px-3 motion-reduce:transition-none cursor-pointer" title="Sign out" aria-label="Sign out">
              ${icon('logout', 'h-4 w-4')}<span class="bp-nav-label hidden sm:inline">Exit</span>
            </button>
          </div>
        </div>
      </header>

      <!-- Main Workspace (pt-20 clears fixed top header; Sidebar hidden on <1024px) -->
      <div class="mx-auto flex max-w-[1400px] items-start gap-6 px-3.5 pt-20 ${studentFocus ? 'pb-12' : 'pb-28 lg:pb-12'} sm:px-6 lg:px-8">
        ${studentFocus ? '' : `
        <aside class="hidden w-60 shrink-0 lg:block">
          <div class="neu-raised sticky top-20 flex flex-col rounded-[28px] p-4">
            ${sidebarSwitcher}
            <nav class="flex flex-col gap-2" aria-label="Portal navigation">
              ${groupedNavHtml()}
            </nav>
            <a href="#/student/profile" id="bp-sidebar-profile" class="neu-inset mt-5 flex items-center gap-2.5 rounded-2xl px-3 py-2.5 transition-transform duration-150 hover:scale-[1.01]">
              <span id="bp-sidebar-avatar">${avatarHtml(profile, 'h-9 w-9', 'text-xs')}</span>
              <div class="min-w-0 flex-1">
                <p id="bp-sidebar-name" class="truncate text-xs font-bold text-[var(--bp-ink-primary)]">${esc(profile.full_name || 'Candidate')}</p>
                <p class="mt-0.5 font-mono text-[10px] uppercase tracking-wider text-[var(--bp-ink-muted)]">${esc(profile.exam_type || 'academic')}</p>
              </div>
            </a>
          </div>
        </aside>`}

        <main id="view" class="min-w-0 flex-1">
          <div id="view-inner" class="space-y-5 lg:space-y-6"></div>
        </main>
      </div>

      ${studentFocus ? '' : `
      <!-- Scroll-Adaptive Fixed Bottom Navigation Bar (< 1024px) -->
      <nav id="bp-mobile-dock" data-nav-compact="false" class="mobile-bottom-dock pb-safe neu-raised fixed inset-x-2 bottom-2 z-30 flex items-center justify-between gap-0.5 rounded-[26px] border border-[var(--bp-border)] bg-bg/95 px-1.5 pt-1.5 backdrop-blur-md lg:hidden" aria-label="Main mobile navigation">
        ${dockItems.map(([p, l, ic]) => `
          <a href="#${p}" data-nav="${p}" class="flex min-h-[52px] min-w-0 flex-1 flex-col items-center justify-center gap-0.5 rounded-2xl px-0.5 py-1 text-[10px] font-bold text-[var(--bp-ink-secondary)] transition-all duration-150 active:scale-[0.96] motion-reduce:transition-none">
            <span class="bp-dock-icon grid h-8 w-8 place-items-center rounded-full">${icon(ic, 'h-[18px] w-[18px]')}</span>
            <span class="bp-dock-label max-w-full truncate leading-none">${l}</span>
          </a>`).join('')}
      </nav>`}
    </div>`;

    const topHeader = qs('#bp-top-header');
    const mobileDock = qs('#bp-mobile-dock');
    let lastScrollY = window.scrollY || 0;
    let rafId = null;

    const applyScrollState = () => {
      rafId = null;
      const y = Math.max(0, window.scrollY || 0);
      const scrolled = y > 10;
      const goingDown = y > lastScrollY + 4;
      const goingUp = y < lastScrollY - 4;
      let compact = topHeader?.dataset.navCompact === 'true';

      if (y <= 50) compact = false;
      else if (goingDown) compact = true;
      else if (goingUp) compact = false;

      if (topHeader) {
        topHeader.dataset.scrolled = scrolled ? 'true' : 'false';
        topHeader.dataset.navCompact = compact ? 'true' : 'false';
      }
      if (mobileDock) {
        mobileDock.dataset.navCompact = compact ? 'true' : 'false';
      }
      lastScrollY = y;
    };

    const onScroll = () => {
      if (rafId == null) rafId = window.requestAnimationFrame(applyScrollState);
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    applyScrollState();

    // Live sync header & sidebar avatar/name when updated from Profile Settings
    const onProfileUpdated = () => {
      const hAv = qs('#bp-header-avatar');
      if (hAv) hAv.innerHTML = avatarHtml(profile, 'h-9 w-9', 'text-xs');
      const sAv = qs('#bp-sidebar-avatar');
      if (sAv) sAv.innerHTML = avatarHtml(profile, 'h-9 w-9', 'text-xs');
      const sName = qs('#bp-sidebar-name');
      if (sName) sName.textContent = profile.full_name || 'Candidate';
    };
    window.addEventListener('bp:profile-updated', onProfileUpdated);

    qs('#bp-top-install')?.addEventListener('click', () => triggerAppInstall());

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
      if (e.key === 'Escape') closeDisplayPop();
    };
    if (dispBtn && dispPop) {
      dispBtn.onclick = (e) => {
        e.stopPropagation();
        const open = dispPop.classList.toggle('hidden');
        dispBtn.setAttribute('aria-expanded', String(!open));
      };
      document.addEventListener('click', onDocClick);
    }
    const stopNotifs = initNotificationCenter(profile);
    const stopHeaderMsgs = initHeaderMessages(profile);
    if (!studentFocus) {
      setTimeout(() => mountInstallCornerPopup(), 700);
    }

    document.addEventListener('keydown', onDocKey);
    shellCleanup = () => {
      if (rafId != null) cancelAnimationFrame(rafId);
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('bp:profile-updated', onProfileUpdated);
      document.removeEventListener('click', onDocClick);
      document.removeEventListener('keydown', onDocKey);
      stopNotifs();
      stopHeaderMsgs();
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

function setActive(path, queryStr = '') {
  const full = queryStr ? `${path}?${queryStr}` : path;
  qsa('[data-nav]').forEach((a) => {
    const target = a.dataset.nav;
    const match = target.includes('?')
      ? full === target
      : path === target
        || (target === '/student/profile' && path === '/student/analytics')
        || (target !== '/student/dashboard' && target !== '/admin' && path.startsWith(target + '/'));
    if (match) a.setAttribute('aria-current', 'page');
    else a.removeAttribute('aria-current');
  });
}

async function route() {
  const my = ++token;
  if (cleanup) { try { await cleanup(); } catch { /* ignore */ } cleanup = null; }

  const rawHash = location.hash.replace(/^#/, '') || '/';
  // Allow Supabase OAuth implicit hash fragments (#access_token=...) to be parsed cleanly
  const isOAuthFragment = rawHash.startsWith('access_token=') || rawHash.startsWith('refresh_token=') || rawHash.startsWith('error=');
  const [rawPath, queryStr = ''] = isOAuthFragment ? ['/', ''] : rawHash.split('?');

  let session = null;
  try { session = await getSession(); } catch (e) { app.innerHTML = `<div class="p-8">${errorCard(e)}</div>`; return; }
  if (my !== token) return;

  if (isOAuthFragment && session) {
    history.replaceState(null, '', window.location.pathname + window.location.search);
  }

  const normalized = normalizeLegacyPath(rawPath || '/');
  const [path, normQuery = ''] = normalized.split('?');
  const effectiveQueryStr = normQuery || queryStr;
  if (path !== rawPath && !isOAuthFragment) {
    return nav(effectiveQueryStr ? `${path}?${effectiveQueryStr}` : path);
  }
  const query = new URLSearchParams(effectiveQueryStr);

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
  if (r.shell) { target = ensureShell(r.portal, Boolean(r.focus)); setActive(path, effectiveQueryStr); }
  else {
    if (shellCleanup) { try { shellCleanup(); } catch { /* ignore */ } shellCleanup = null; }
    app.dataset.shell = '';
    app.innerHTML = '';
    target = app;
  }

  // Reset scroll to top on view navigation so scroll-adaptive nav starts expanded
  window.scrollTo({ top: 0, behavior: 'instant' });

  try {
    const c = await r.view(target, { profile, params, query });
    if (my !== token) { if (typeof c === 'function') c(); } else cleanup = typeof c === 'function' ? c : null;
  } catch (e) {
    console.error(e);
    target.innerHTML = `<div class="mx-auto max-w-xl p-8">${errorCard(e)}<a class="btn btn-secondary mt-4" href="#${home(profile?.role)}">Back</a></div>`;
  }
}

supabase.auth.onAuthStateChange((event) => {
  if (event === 'SIGNED_OUT') {
    profile = null;
    stopPresence();
    app.dataset.shell = '';
    setTimeout(() => nav('/login'), 0);
  } else if (event === 'SIGNED_IN') {
    profile = null;
    setTimeout(() => route(), 0);
  }
});
window.addEventListener('hashchange', route);
route();
