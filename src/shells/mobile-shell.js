import { icon } from '../lib/icons.js';
import { brandWordmark } from '../lib/neu.js';
import { notificationBellHtml } from '../lib/notifications.js';
import { messagesButtonHtml } from '../lib/header-messages.js';
import { avatarHtml } from '../lib/profile-utils.js';
import {
  isAdmin,
  isStaff,
  home,
  defaultTeacherHome,
  getFilteredNavGroups,
  headerClockPillHtml,
  themeToggleButtonHtml,
  wireSharedShellBehaviors,
} from './shared-shell.js';

/**
 * Dedicated Mobile & Tablet Layout Shell (< 1024px).
 * - Spacious Top Bar: BandPilot wordmark gets generous breathing room (no duplicate avatar or crowded install button).
 * - Bottom Navigation Dock: Profile tab uses the clean live circular user avatar directly in the dock.
 */
export function mountMobileShell(app, { profile, portal, studentFocus = false }) {
  const teacherFlatNav = getFilteredNavGroups('teacher', profile).flatMap((g) => g.items);
  const dockItems = portal === 'admin'
    ? [
        ['/admin', 'Command', 'admin'],
        ['/teacher/tasks', 'Tasks', 'drills'],
        ['/teacher/students', 'Roster', 'students'],
        ['/teacher/grading', 'Grading', 'grading'],
        ['/student/profile', 'Profile', '__avatar__'],
      ]
    : portal === 'student'
      ? [
          ['/student/dashboard', 'Home', 'home'],
          ['/student/daily-todo', 'To-do', 'tracker'],
          ['/student/skills', 'Practice', 'grid'],
          ['/student/profile?tab=overview&section=leaderboard', 'Rank', 'trophy'],
          ['/student/profile', 'Profile', '__avatar__'],
        ]
      : [
          ...teacherFlatNav.slice(0, 4),
          ['/student/profile', 'Profile', '__avatar__'],
        ];

  const mobileRoleSwitcher = isStaff(profile.role) && !studentFocus ? `
    <div class="neu-inset mb-4 grid ${isAdmin(profile.role) ? 'grid-cols-3' : 'grid-cols-2'} gap-1 rounded-2xl p-1" role="navigation" aria-label="Role Workspace Switcher">
      <a href="#/student/dashboard" class="flex h-8 items-center justify-center rounded-xl px-2 text-[11px] font-semibold transition-all ${portal === 'student' ? 'neu-lime-pill' : 'text-[var(--bp-ink-secondary)]'}">Student</a>
      <a href="#${defaultTeacherHome(profile)}" class="flex h-8 items-center justify-center rounded-xl px-2 text-[11px] font-semibold transition-all ${portal === 'teacher' ? 'neu-pressed text-[var(--bp-teacher)]' : 'text-[var(--bp-ink-secondary)]'}">Tutor</a>
      ${isAdmin(profile.role) ? `<a href="#/admin" class="flex h-8 items-center justify-center rounded-xl px-2 text-[11px] font-semibold transition-all ${portal === 'admin' ? 'neu-pressed text-[var(--bp-admin)]' : 'text-[var(--bp-ink-secondary)]'}">Admin</a>` : ''}
    </div>` : '';

  app.innerHTML = `
  <div class="bp-mobile-shell min-h-[100dvh] w-full overflow-x-clip">
    <!-- Spacious Mobile Scroll-Adaptive Top Bar (safe-area-inset-top aware) -->
    <header id="bp-top-header" data-scrolled="false" data-nav-compact="false" class="bp-mobile-header fixed inset-x-0 top-0 z-30 border-b border-[var(--bp-border)] bg-bg/95 backdrop-blur-md">
      <div class="mx-auto flex h-16 w-full items-center justify-between gap-1.5 px-2.5 sm:gap-3 sm:px-5">
        <div class="flex min-w-0 shrink items-center gap-1.5 overflow-hidden">
          ${studentFocus
            ? `<a href="#/student/dashboard" class="bp-nav-icon-btn neu-raised-sm inline-flex h-9 items-center gap-1 rounded-xl px-2.5 text-xs font-semibold text-[var(--bp-ink-primary)] transition-transform duration-150 active:scale-[0.98]">${icon('arrowLeft', 'h-4 w-4')}<span class="bp-nav-label">Back</span></a>`
            : `<a href="#${home(profile)}" class="bp-nav-icon-btn bp-mobile-brand inline-flex min-w-0 items-center rounded-xl py-1 focus:outline-none">${brandWordmark('text-[15px] sm:text-lg', { compact: true })}</a>`
          }
        </div>

        <div class="flex shrink-0 items-center gap-1 sm:gap-2">
          ${headerClockPillHtml({ compact: true })}
          ${messagesButtonHtml(portal)}
          ${notificationBellHtml()}
          ${themeToggleButtonHtml({ compact: true })}
          <button type="button" id="signout" class="bp-nav-icon-btn neu-raised-sm inline-flex h-9 w-9 items-center justify-center rounded-xl text-[var(--bp-ink-primary)] transition-transform duration-150 active:scale-[0.98] motion-reduce:transition-none cursor-pointer sm:h-10 sm:w-10 sm:rounded-2xl" title="Sign out" aria-label="Sign out">
            ${icon('logout', 'h-4 w-4')}
          </button>
        </div>
      </div>
    </header>

    <!-- Mobile Workspace (clears fixed top header + safe area + bottom dock) -->
    <div class="bp-mobile-workspace mx-auto w-full px-3.5 ${studentFocus ? 'pb-12' : 'pb-32'} sm:px-5">
      ${mobileRoleSwitcher}
      <main id="view" class="min-w-0 w-full">
        <div id="view-inner" class="space-y-5"></div>
      </main>
    </div>

    ${studentFocus ? '' : `
    <!-- Mobile Scroll-Adaptive Fixed Bottom Navigation Dock (with live circular Profile Avatar) -->
    <nav id="bp-mobile-dock" data-nav-compact="false" class="mobile-bottom-dock bp-mobile-dock pb-safe neu-raised fixed inset-x-2 bottom-2 z-30 flex items-center justify-between gap-0.5 rounded-[26px] border border-[var(--bp-border)] bg-bg/95 px-1.5 pt-1.5 backdrop-blur-md" aria-label="Mobile navigation">
      ${dockItems.map(([p, l, ic]) => {
        const isAvatar = ic === '__avatar__';
        return `
          <a href="#${p}" data-nav="${p}" class="flex min-h-[52px] min-w-0 flex-1 flex-col items-center justify-center gap-0.5 rounded-2xl px-0.5 py-1 text-[10px] font-bold text-[var(--bp-ink-secondary)] transition-all duration-150 active:scale-[0.96] motion-reduce:transition-none">
            ${isAvatar
              ? `<span id="bp-dock-profile-avatar" class="bp-dock-icon bp-dock-avatar grid h-8 w-8 place-items-center rounded-full">${avatarHtml(profile, 'h-7 w-7', 'text-[10px]')}</span>`
              : `<span class="bp-dock-icon grid h-8 w-8 place-items-center rounded-full">${icon(ic, 'h-[18px] w-[18px]')}</span>`
            }
            <span class="bp-dock-label max-w-full truncate leading-none">${l}</span>
          </a>`;
      }).join('')}
    </nav>`}
  </div>`;

  return wireSharedShellBehaviors({ profile, studentFocus });
}
