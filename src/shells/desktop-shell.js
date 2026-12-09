import { esc } from '../lib/ui.js';
import { icon } from '../lib/icons.js';
import { brandWordmark } from '../lib/neu.js';
import { notificationBellHtml } from '../lib/notifications.js';
import { messagesButtonHtml } from '../lib/header-messages.js';
import { avatarHtml } from '../lib/profile-utils.js';
import { formatPracticeHours } from '../lib/practice-tracker.js';
import { isAppInstalled } from '../lib/pwa.js';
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
 * Dedicated Desktop Layout Shell (>= 1024px).
 * Independent from Mobile so desktop polish never breaks mobile and vice versa.
 */
export function mountDesktopShell(app, { profile, portal, studentFocus = false }) {
  const sidebarSwitcher = isStaff(profile.role) ? `
    <div class="neu-inset mb-4 grid grid-cols-1 gap-1 rounded-2xl p-1" role="navigation" aria-label="Role Workspace Switcher">
      <a href="#/student/dashboard" class="flex h-9 items-center justify-between rounded-xl px-3 text-xs font-semibold transition-all duration-150 active:scale-[0.98] motion-reduce:transition-none ${portal === 'student' ? 'neu-lime-pill' : 'text-[var(--bp-ink-secondary)] hover:text-[var(--bp-ink-primary)]'}"><span>Candidate Hub</span></a>
      <a href="#${defaultTeacherHome(profile)}" class="flex h-9 items-center justify-between rounded-xl px-3 text-xs font-semibold transition-all duration-150 active:scale-[0.98] motion-reduce:transition-none ${portal === 'teacher' ? 'neu-pressed text-[var(--bp-teacher)]' : 'text-[var(--bp-ink-secondary)] hover:text-[var(--bp-ink-primary)]'}"><span>Tutor Studio</span></a>
      ${isAdmin(profile.role) ? `<a href="#/admin" class="flex h-9 items-center justify-between rounded-xl px-3 text-xs font-semibold transition-all duration-150 active:scale-[0.98] motion-reduce:transition-none ${portal === 'admin' ? 'neu-pressed text-[var(--bp-admin)]' : 'text-[var(--bp-ink-secondary)] hover:text-[var(--bp-ink-primary)]'}"><span>Command Center</span></a>` : ''}
    </div>` : '';

  const groupedNavHtml = getFilteredNavGroups(portal, profile).map((group) => `
    <div class="nav-grp flex flex-col gap-1">
      ${group.label ? `<p class="nav-section-label">${group.label}</p>` : ''}
      ${group.items.map(([p, l, ic]) => `<a class="nav-link" href="#${p}" data-nav="${p}">${icon(ic, 'h-4 w-4 shrink-0')}<span class="truncate">${l}</span></a>`).join('')}
    </div>`).join('');

  const showTopInstall = !isAppInstalled() && !studentFocus;

  app.innerHTML = `
  <div class="bp-desktop-shell min-h-[100dvh] w-full overflow-x-hidden">
    <!-- Desktop Fixed Top Utility Bar (z-40 with clean clearance above sidebar) -->
    <header id="bp-top-header" data-scrolled="false" data-nav-compact="false" class="bp-desktop-header fixed inset-x-0 top-0 z-40 h-16 border-b border-[var(--bp-border)] bg-bg/95 backdrop-blur-md">
      <div class="mx-auto flex h-full max-w-[1400px] items-center justify-between gap-4 px-6 lg:px-8">
        <div class="flex min-w-0 items-center gap-3">
          ${studentFocus
            ? `<a href="#/student/dashboard" class="bp-nav-icon-btn neu-raised-sm inline-flex h-10 items-center gap-1.5 rounded-2xl px-3 text-xs font-semibold text-[var(--bp-ink-primary)] transition-transform duration-150 active:scale-[0.98]">${icon('arrowLeft', 'h-4 w-4')}<span class="bp-nav-label">Exit to Dashboard</span></a>`
            : ''
          }
          <a href="#${home(profile)}" class="bp-nav-icon-btn inline-flex items-center rounded-2xl px-2 py-1 focus:outline-none">${brandWordmark('text-xl')}</a>
        </div>

        <div class="flex shrink-0 items-center gap-2.5">
          ${showTopInstall ? `
            <button type="button" id="bp-top-install" class="bp-nav-icon-btn btn btn-primary h-10 whitespace-nowrap px-4 text-xs font-bold text-[#0f172a]" title="Download BandPilot App">
              ${icon('download', 'h-4 w-4 shrink-0')}<span>Download App</span>
            </button>` : ''}
          ${headerClockPillHtml({ compact: false })}
          ${messagesButtonHtml(portal)}
          ${notificationBellHtml()}
          ${themeToggleButtonHtml({ compact: false })}
          <button type="button" id="signout" class="bp-nav-icon-btn neu-raised-sm inline-flex h-10 items-center justify-center gap-1.5 rounded-2xl px-3 text-xs font-semibold text-[var(--bp-ink-primary)] transition-transform duration-150 active:scale-[0.98] motion-reduce:transition-none cursor-pointer" title="Sign out" aria-label="Sign out">
            ${icon('logout', 'h-4 w-4')}<span class="bp-nav-label">Exit</span>
          </button>
        </div>
      </div>
    </header>

    <!-- Desktop Main Workspace (pt-24 + sticky top-24 prevents logo overlapping sidebar) -->
    <div class="mx-auto flex max-w-[1400px] items-start gap-6 px-6 pt-24 pb-12 lg:px-8">
      ${studentFocus ? '' : `
      <aside class="w-60 shrink-0">
        <div class="neu-raised sticky top-24 flex flex-col rounded-[28px] p-4">
          ${sidebarSwitcher}
          <nav class="flex flex-col gap-2" aria-label="Desktop portal navigation">
            ${groupedNavHtml}
            <div class="mt-2 flex flex-col gap-2.5 border-t border-[var(--line)] pt-3">
              <div class="neu-inset-sm flex items-center justify-between rounded-2xl px-3.5 py-2.5">
                <div class="flex items-center gap-2 text-[var(--bp-ink-secondary)]">
                  ${icon('clock', 'h-3.5 w-3.5 text-[var(--lime-ink)]')}
                  <span class="text-[11px] font-semibold">Study time</span>
                </div>
                <span id="bp-side-timer" class="font-mono text-xs font-bold text-[var(--bp-ink-primary)]">${esc(formatPracticeHours(profile.practice_seconds || 0))}</span>
              </div>
              <a href="#/student/profile" data-nav="/student/profile" id="bp-sidebar-profile"
                class="nav-profile-card neu-raised-sm flex items-center gap-2.5 rounded-2xl px-3 py-2.5 transition-all duration-150 active:scale-[0.98]">
                <span id="bp-sidebar-avatar" class="shrink-0">${avatarHtml(profile, 'h-9 w-9', 'text-xs')}</span>
                <div class="min-w-0 flex-1">
                  <p id="bp-sidebar-name" class="truncate text-xs font-bold text-[var(--bp-ink-primary)]">${esc(profile.full_name || 'Candidate')}</p>
                  <p class="mt-0.5 truncate font-mono text-[10px] uppercase tracking-wider text-[var(--bp-ink-muted)]">${esc(profile.exam_type || 'academic')} · Rank &amp; Stats</p>
                </div>
              </a>
            </div>
          </nav>
        </div>
      </aside>`}

      <main id="view" class="min-w-0 flex-1">
        <div id="view-inner" class="space-y-6"></div>
      </main>
    </div>
  </div>`;

  return wireSharedShellBehaviors({ profile, studentFocus });
}
