import './style.css';
import { supabase, getSession, getMyProfile } from './lib/supabaseClient.js';
import { qs, qsa, nav, errorCard } from './lib/ui.js';
import { initPresence, trackPath, stopPresence } from './lib/presence.js';
import { loginView } from './views/login.js';
import { introView, shouldPlayIntro, shouldShowLandingIntro } from './views/intro.js';
import { planView, skillsHubView, skillSectionView } from './views/student.js';
import { profileView } from './views/profile.js';
import { dailyTrackerView } from './views/daily-tracker.js';
import { messagesView } from './views/messages.js';
import { adminPanelView } from './views/admin-panel.js';
import { studentsView } from './views/teacher-students.js';
import { gradingListView, graderView } from './views/teacher-grading.js';
import { testsView } from './views/teacher-tests.js';
import { plannerView } from './views/teacher-planner.js';
import { teacherTasksView } from './views/teacher-tasks.js';
import { examView, reviewView } from './exam/start.js';
import { getTheme, applyTheme, getFontSize, applyFontSize, isStaff, hasTeacherPerm, home } from './shells/shared-shell.js';
import { mountDesktopShell } from './shells/desktop-shell.js';
import { mountMobileShell } from './shells/mobile-shell.js';

const app = qs('#app');
let profile = null;
let cleanup = null;
let shellCleanup = null;
let token = 0;

function dismissBootSplash() {
  const splash = document.getElementById('bp-boot-splash');
  if (!splash || splash.dataset.dismissed) return;
  splash.dataset.dismissed = '1';
  requestAnimationFrame(() => {
    splash.classList.add('is-leaving');
    setTimeout(() => splash.remove(), 380);
  });
}

applyTheme(getTheme());
applyFontSize(getFontSize());

/* ---------- Viewport Mode (Desktop >= 1024px vs. Mobile < 1024px) ---------- */
const desktopMedia = window.matchMedia('(min-width: 1024px)');
const getDeviceMode = () => (desktopMedia.matches ? 'desktop' : 'mobile');

/* ---------- 3-Portal Routing ---------- */
const routes = [
  { re: /^\/login$/, view: loginView, roles: null, portal: 'student', shell: false },
  { re: /^\/intro$/, view: introView, roles: null, portal: 'student', shell: false },

  // Command Center (/admin) — Strictly Admin Only (separate from Teachers)
  { re: /^\/admin$/, view: adminPanelView, roles: ['admin'], portal: 'admin', shell: true },

  // Tutor Studio (/teacher/*) — Emerald Teal (#0d9488), permission-gated for Teachers
  { re: /^\/teacher$/, view: studentsView, roles: ['admin', 'teacher'], perm: 'view_students', portal: 'teacher', shell: true },
  { re: /^\/teacher\/students$/, view: studentsView, roles: ['admin', 'teacher'], perm: 'view_students', portal: 'teacher', shell: true },
  { re: /^\/teacher\/grading$/, view: gradingListView, roles: ['admin', 'teacher'], perm: 'grade_submissions', portal: 'teacher', shell: true },
  { re: /^\/teacher\/grading\/([\w-]+)$/, view: graderView, roles: ['admin', 'teacher'], perm: 'grade_submissions', portal: 'teacher', shell: true },
  { re: /^\/teacher\/tests$/, view: testsView, roles: ['admin', 'teacher'], perm: 'manage_assignments', portal: 'teacher', shell: true },
  { re: /^\/teacher\/handouts$/, view: testsView, roles: ['admin', 'teacher'], perm: 'manage_assignments', portal: 'teacher', shell: true },
  { re: /^\/teacher\/planner$/, view: plannerView, roles: ['admin', 'teacher'], perm: 'manage_assignments', portal: 'teacher', shell: true },
  { re: /^\/teacher\/tasks$/, view: teacherTasksView, roles: ['admin', 'teacher'], perm: 'manage_tasks', portal: 'teacher', shell: true },
  { re: /^\/teacher\/daily-tracker$/, view: dailyTrackerView, roles: ['admin', 'teacher'], perm: 'manage_tasks', portal: 'teacher', shell: true },
  { re: /^\/teacher\/messages$/, view: messagesView, roles: ['admin', 'teacher'], perm: 'message_students', portal: 'teacher', shell: true },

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

function ensureShell(portal, focusMode = false) {
  const isStudentPortal = portal === 'student';
  const studentFocus = isStudentPortal && focusMode;
  const device = getDeviceMode();
  const key = `${device}:${portal}:${profile.role}:${studentFocus ? 'focus' : 'std'}`;

  if (app.dataset.shell !== key) {
    if (shellCleanup) { try { shellCleanup(); } catch { /* ignore */ } shellCleanup = null; }
    app.dataset.shell = key;
    document.documentElement.dataset.device = device;

    shellCleanup = device === 'desktop'
      ? mountDesktopShell(app, { profile, portal, studentFocus })
      : mountMobileShell(app, { profile, portal, studentFocus });
  }
  return qs('#view-inner');
}

function setActive(path, queryStr = '') {
  const full = queryStr ? `${path}?${queryStr}` : path;
  const isLeaderboard = path === '/student/profile' && queryStr.includes('section=leaderboard');
  qsa('[data-nav]').forEach((a) => {
    const target = a.dataset.nav;
    const match = target.includes('?')
      ? full === target
      : (target === '/student/profile'
          ? (path === '/student/profile' && !isLeaderboard) || path === '/student/analytics'
          : target === '/student/skills'
            ? path === '/student/skills' || /^\/student\/(listening|reading|writing|speaking)$/.test(path)
            : path === target
              || (target !== '/student/dashboard' && target !== '/admin' && path.startsWith(target + '/')));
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
  try { session = await getSession(); } catch (e) { app.innerHTML = `<div class="p-8">${errorCard(e)}</div>`; dismissBootSplash(); return; }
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
    if (path === '/' && shouldShowLandingIntro()) return nav('/intro');
    if (path !== '/login' && path !== '/intro') return nav(shouldShowLandingIntro() ? '/intro' : '/login');
  } else {
    if (!profile || profile.id !== session.user.id) {
      try { profile = await getMyProfile(); } catch (e) { app.innerHTML = `<div class="p-8">${errorCard(e)}</div>`; dismissBootSplash(); return; }
      if (my !== token) return;
      initPresence(profile);
    }
    if (profile.is_suspended && !isStaff(profile.role)) {
      app.dataset.shell = '';
      app.innerHTML = `<div class="mx-auto max-w-md p-8"><div class="card p-6"><h1 class="font-display text-2xl font-bold uppercase text-[var(--bp-danger)]">Account suspended</h1><p class="mt-2 text-sm text-[var(--bp-ink-secondary)]">Your account has been paused by your instructor.</p><button class="btn btn-secondary mt-4" id="susp-out">Sign out</button></div></div>`;
      qs('#susp-out').onclick = () => supabase.auth.signOut();
      dismissBootSplash();
      return;
    }
    trackPath(path);
    if (path !== '/intro' && shouldPlayIntro(profile)) return nav('/intro');
    if (path === '/' || path === '/login') return nav(home(profile.role));
  }

  let params = [];
  const r = routes.find((x) => { const m = x.re.exec(path); if (m) params = m.slice(1); return !!m; });
  if (!r) return nav(session ? home(profile) : '/login');
  if (r.roles && !r.roles.includes(profile?.role)) return nav(home(profile));
  if (r.perm && !hasTeacherPerm(profile, r.perm)) return nav(home(profile));

  document.documentElement.dataset.portal = r.portal || 'student';

  let target;
  if (r.shell) { target = ensureShell(r.portal, Boolean(r.focus)); setActive(path, effectiveQueryStr); }
  else {
    if (shellCleanup) { try { shellCleanup(); } catch { /* ignore */ } shellCleanup = null; }
    app.dataset.shell = '';
    app.innerHTML = '';
    target = app;
  }

  window.scrollTo({ top: 0, behavior: 'instant' });

  try {
    const c = await r.view(target, { profile, params, query });
    if (my !== token) { if (typeof c === 'function') c(); } else cleanup = typeof c === 'function' ? c : null;
  } catch (e) {
    console.error(e);
    target.innerHTML = `<div class="mx-auto max-w-xl p-8">${errorCard(e)}<a class="btn btn-secondary mt-4" href="#${home(profile?.role)}">Back</a></div>`;
  } finally {
    dismissBootSplash();
  }
}

// Re-mount cleanly when crossing the Desktop (1024px) <-> Mobile breakpoint
desktopMedia.addEventListener('change', () => {
  if (app.dataset.shell) route();
});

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
