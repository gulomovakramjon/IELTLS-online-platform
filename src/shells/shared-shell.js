import { supabase } from '../lib/supabaseClient.js';
import { qs, qsa } from '../lib/ui.js';
import { icon } from '../lib/icons.js';
import { initNotificationCenter } from '../lib/notifications.js';
import { initHeaderMessages } from '../lib/header-messages.js';
import { avatarHtml } from '../lib/profile-utils.js';
import { formatPracticeHours } from '../lib/practice-tracker.js';
import { mountInstallCornerPopup, triggerAppInstall } from '../lib/pwa.js';

/* ---------- Theme Engine (Direct Light / Dark Toggle) & Font Scaler ---------- */
export const THEMES = [
  ['light', 'Light', 'sun'],
  ['dark', 'Dark', 'moon'],
];
export const FONT_STEPS = [16, 18, 20, 22, 24];

export function getTheme() {
  const saved = localStorage.getItem('bp-theme');
  if (saved === 'light' || saved === 'dark') return saved;
  try {
    if (window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches) return 'dark';
  } catch { /* ignore */ }
  return 'light';
}

export function applyTheme(t) {
  const safe = t === 'dark' ? 'dark' : 'light';
  localStorage.setItem('bp-theme', safe);
  document.documentElement.dataset.theme = safe;
  qsa('[data-theme-toggle]').forEach((b) => {
    const isDark = safe === 'dark';
    const icSlot = b.querySelector('[data-theme-icon]');
    if (icSlot) icSlot.innerHTML = icon(isDark ? 'moon' : 'sun', 'h-4 w-4');
    const lblSlot = b.querySelector('[data-theme-label]');
    if (lblSlot) lblSlot.textContent = isDark ? 'Dark' : 'Light';
    b.title = isDark ? 'Switch to Light mode' : 'Switch to Dark mode';
    b.setAttribute('aria-label', isDark ? 'Switch to Light mode' : 'Switch to Dark mode');
    b.setAttribute('aria-pressed', String(isDark));
  });
}

export function getFontSize() {
  const v = Number(localStorage.getItem('bp-reading-size') || 18);
  return FONT_STEPS.includes(v) ? v : 18;
}

export function applyFontSize(px) {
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

/* ---------- Shared Roles, Granular Teacher Permissions & Portal Navigation ---------- */
export const TEACHER_PERMISSIONS = [
  { key: 'manage_tasks', label: 'Task Hub (Upload Tasks & Skill Content)', desc: 'Create Daily Tasks, Listening Podcasts, Reading Articles & Skill materials' },
  { key: 'grade_submissions', label: 'Grading Studio', desc: 'Grade Writing & Speaking attempts and leave tutor feedback' },
  { key: 'view_students', label: 'Student Roster & Progress', desc: 'View student list, band progress, and study logs' },
  { key: 'manage_assignments', label: 'Assignments, Handouts & Tests', desc: 'Assign tests, manage schedules, and edit CDI test library' },
  { key: 'message_students', label: 'Direct Messages', desc: 'Send and reply to direct messages with students' },
];

export const DEFAULT_TEACHER_PERMS = Object.fromEntries(TEACHER_PERMISSIONS.map((p) => [p.key, true]));

export const isAdmin = (role) => role === 'admin';
export const isTeacher = (role) => role === 'teacher';
export const isStaff = (role) => role === 'admin' || role === 'teacher';

export function hasTeacherPerm(profile, key) {
  if (!profile) return false;
  if (profile.role === 'admin') return true;
  if (profile.role !== 'teacher') return false;
  if (!key) return true;
  const perms = profile.teacher_permissions || DEFAULT_TEACHER_PERMS;
  return perms[key] !== false;
}

export function defaultTeacherHome(profile) {
  if (hasTeacherPerm(profile, 'manage_tasks')) return '/teacher/tasks';
  if (hasTeacherPerm(profile, 'view_students')) return '/teacher/students';
  if (hasTeacherPerm(profile, 'grade_submissions')) return '/teacher/grading';
  if (hasTeacherPerm(profile, 'manage_assignments')) return '/teacher/planner';
  if (hasTeacherPerm(profile, 'message_students')) return '/teacher/messages';
  return '/student/dashboard';
}

export function home(roleOrProfile) {
  const role = typeof roleOrProfile === 'string' ? roleOrProfile : roleOrProfile?.role;
  if (role === 'admin') return '/admin';
  if (role === 'teacher') return typeof roleOrProfile === 'object' ? defaultTeacherHome(roleOrProfile) : '/teacher/tasks';
  return '/student/dashboard';
}

export const NAV_GROUPS = {
  student: [
    {
      label: '',
      items: [
        ['/student/dashboard', 'Home', 'home'],
        ['/student/daily-todo', 'Daily To-Do', 'tracker'],
      ],
    },
    {
      label: 'PRACTICE',
      items: [
        ['/student/listening', 'Listening', 'listening'],
        ['/student/reading', 'Reading', 'reading'],
        ['/student/writing', 'Writing', 'writing'],
        ['/student/speaking', 'Speaking', 'speaking'],
      ],
    },
    {
      label: 'PROGRESS',
      items: [
        ['/student/profile?tab=overview&section=leaderboard', 'Leaderboard', 'trophy'],
        ['/student/profile', 'Profile', 'user'],
      ],
    },
  ],
  teacher: [
    {
      label: 'OVERVIEW',
      items: [['/teacher/students', 'Student Roster', 'students', 'view_students']],
    },
    {
      label: 'DAILY ROUTINE',
      items: [
        ['/teacher/tasks', 'Task Hub', 'drills', 'manage_tasks'],
        ['/teacher/planner', 'Assignments', 'planner', 'manage_assignments'],
        ['/teacher/messages', 'Messages', 'feedback', 'message_students'],
      ],
    },
    {
      label: 'EXAM & DRILLS',
      items: [
        ['/teacher/grading', 'Grading Studio', 'grading', 'grade_submissions'],
        ['/teacher/tests', 'Handout & Tests', 'tests', 'manage_assignments'],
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

export function getFilteredNavGroups(portal, profile) {
  const groups = NAV_GROUPS[portal] || [];
  if (portal !== 'teacher' || profile?.role === 'admin') return groups;
  return groups
    .map((g) => ({
      ...g,
      items: g.items.filter(([, , , perm]) => !perm || hasTeacherPerm(profile, perm)),
    }))
    .filter((g) => g.items.length > 0);
}

export const NAV = Object.fromEntries(
  Object.entries(NAV_GROUPS).map(([k, groups]) => [k, groups.flatMap((g) => g.items)])
);

export function formatNumericDate(now = new Date()) {
  const pad = (n) => String(n).padStart(2, '0');
  return `${pad(now.getDate())}.${pad(now.getMonth() + 1)}.${now.getFullYear()}`;
}

export function formatNumericTime(now = new Date()) {
  const pad = (n) => String(n).padStart(2, '0');
  return `${pad(now.getHours())}:${pad(now.getMinutes())}`;
}

export function headerClockPillHtml({ compact = false } = {}) {
  const now = new Date();
  const d = formatNumericDate(now);
  const t = formatNumericTime(now);
  if (compact) {
    return `
      <div id="bp-header-clock" class="bp-nav-icon-btn bp-mobile-clock neu-inset-sm inline-flex h-9 shrink-0 flex-col items-center justify-center rounded-xl px-1.5 font-mono leading-[1.1] text-[var(--bp-ink-primary)] select-none" title="${d} ${t}" aria-label="Date and time">
        <span data-hdr-date class="text-[8.5px] font-bold tracking-tight">${d}</span>
        <span data-hdr-time class="text-[8.5px] font-semibold text-[var(--bp-ink-muted)]">${t}</span>
      </div>`;
  }
  return `
    <div id="bp-header-clock" class="bp-nav-icon-btn neu-inset-sm inline-flex h-10 shrink-0 items-center gap-1.5 rounded-2xl px-3 font-mono text-[11px] font-bold text-[var(--bp-ink-primary)] select-none" title="${d} ${t}" aria-label="Date and time">
      <span data-hdr-date>${d}</span>
      <span class="text-[var(--bp-ink-muted)]">·</span>
      <span data-hdr-time class="text-[var(--bp-ink-secondary)]">${t}</span>
    </div>`;
}

export function themeToggleButtonHtml({ compact = false } = {}) {
  const isDark = getTheme() === 'dark';
  const btnSize = compact ? 'h-10 w-10' : 'h-10 w-10 sm:w-auto sm:px-3';
  const label = isDark ? 'Dark' : 'Light';
  const title = isDark ? 'Switch to Light mode' : 'Switch to Dark mode';
  return `
    <button type="button" id="bp-theme-toggle" data-theme-toggle
      class="bp-nav-icon-btn neu-raised-sm inline-flex ${btnSize} items-center justify-center gap-1.5 rounded-2xl text-xs font-semibold text-[var(--bp-ink-primary)] transition-transform duration-150 active:scale-[0.98] motion-reduce:transition-none cursor-pointer"
      title="${title}" aria-label="${title}" aria-pressed="${isDark}">
      <span data-theme-icon class="inline-flex items-center justify-center">${icon(isDark ? 'moon' : 'sun', 'h-4 w-4')}</span>${compact ? '' : `<span data-theme-label class="bp-nav-label hidden sm:inline">${label}</span>`}
    </button>`;
}

/**
 * Shared interactive bindings used identically by both Desktop and Mobile shells.
 */
export function wireSharedShellBehaviors({ profile, studentFocus = false }) {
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

  const onProfileUpdated = () => {
    const hAv = qs('#bp-header-avatar');
    if (hAv) hAv.innerHTML = avatarHtml(profile, 'h-9 w-9', 'text-xs');
    const sAv = qs('#bp-sidebar-avatar');
    if (sAv) sAv.innerHTML = avatarHtml(profile, 'h-9 w-9', 'text-xs');
    const dAv = qs('#bp-dock-profile-avatar');
    if (dAv) dAv.innerHTML = avatarHtml(profile, 'h-7 w-7', 'text-[10px]');
    const sName = qs('#bp-sidebar-name');
    if (sName) sName.textContent = profile.full_name || 'Candidate';
  };
  window.addEventListener('bp:profile-updated', onProfileUpdated);

  const onPracticeUpdated = (ev) => {
    const secs = ev?.detail?.practice_seconds ?? profile?.practice_seconds ?? 0;
    const tEl = qs('#bp-side-timer');
    if (tEl) tEl.textContent = formatPracticeHours(secs);
  };
  window.addEventListener('bp:practice-updated', onPracticeUpdated);

  qs('#bp-top-install')?.addEventListener('click', () => triggerAppInstall());

  qsa('[data-theme-toggle]').forEach((b) => {
    b.onclick = () => {
      applyTheme(getTheme() === 'dark' ? 'light' : 'dark');
    };
  });

  const updateHeaderClock = () => {
    const now = new Date();
    const d = formatNumericDate(now);
    const t = formatNumericTime(now);
    qsa('[data-hdr-date]').forEach((el) => { el.textContent = d; });
    qsa('[data-hdr-time]').forEach((el) => { el.textContent = t; });
  };
  const headerClockTimer = window.setInterval(updateHeaderClock, 30000);

  const stopNotifs = initNotificationCenter(profile);
  const stopHeaderMsgs = initHeaderMessages(profile);
  if (!studentFocus) {
    setTimeout(() => mountInstallCornerPopup(), 700);
  }

  qs('#signout')?.addEventListener('click', () => supabase.auth.signOut());
  applyTheme(getTheme());
  applyFontSize(getFontSize());

  return () => {
    if (rafId != null) cancelAnimationFrame(rafId);
    window.clearInterval(headerClockTimer);
    window.removeEventListener('scroll', onScroll);
    window.removeEventListener('bp:profile-updated', onProfileUpdated);
    window.removeEventListener('bp:practice-updated', onPracticeUpdated);
    stopNotifs();
    stopHeaderMsgs();
  };
}
