import { supabase } from '../lib/supabaseClient.js';
import { esc, qs, qsa, loading, pageHeader, toast } from '../lib/ui.js';
import { icon } from '../lib/icons.js';
import { neuProgressHtml } from '../lib/neu.js';
import { fmtBand } from '../lib/bands.js';
import { isAppInstalled, triggerAppInstall } from '../lib/pwa.js';
import {
  avatarHtml,
  uploadUserAvatar,
  removeUserAvatar,
  getRankTier,
  fetchLeaderboardAndMyRank,
  openProfileInspectorModal,
} from '../lib/profile-utils.js';
import { formatPracticeHours } from '../lib/practice-tracker.js';
import { analyticsView } from './student.js';

export async function profileView(root, { profile, query, initialTab } = {}) {
  loading(root, 'profile');
  const tabParam = initialTab || query?.get('tab') || 'overview';
  let activeTab = ['overview', 'analytics', 'settings'].includes(tabParam) ? tabParam : 'overview';
  let rankData = await fetchLeaderboardAndMyRank(profile);
  let uploadingAvatar = false;

  async function draw() {
    const me = rankData.me;
    const tierInfo = me.tierInfo;
    const leaderboard = rankData.leaderboard || [];

    root.innerHTML = `
      <div class="mx-auto max-w-5xl space-y-6">
        ${pageHeader('Overall Profile', 'Your avatar, IELTS student ranking, Band Analytics, and account settings in one place.')}

        <!-- Clean 3-Tab Segmented Control (Mobile-safe short labels, Full labels on sm+) -->
        <div class="bp-enter flex flex-wrap items-center justify-between gap-3">
          <div class="neu-inset grid w-full grid-cols-3 gap-1 rounded-2xl p-1 sm:inline-flex sm:w-auto" role="tablist" aria-label="Overall Profile sections">
            ${[
              ['overview', 'Overall', 'Overall Profile', 'trophy'],
              ['analytics', 'Analytics', 'Band Analytics', 'progress'],
              ['settings', 'Settings', 'Settings', 'sliders'],
            ].map(([id, shortLabel, fullLabel, ic]) => `
              <button type="button" data-prof-tab="${id}"
                class="inline-flex items-center justify-center gap-1.5 rounded-xl px-2.5 py-2.5 text-xs font-semibold transition-all sm:px-4 sm:py-2 cursor-pointer ${activeTab === id ? 'neu-lime-pill' : 'text-[var(--bp-ink-secondary)] hover:text-[var(--bp-ink-primary)]'}">
                ${icon(ic, 'h-3.5 w-3.5 shrink-0')}
                <span class="sm:hidden">${shortLabel}</span>
                <span class="hidden sm:inline">${fullLabel}</span>
              </button>`).join('')}
          </div>
        </div>

        ${activeTab === 'overview' ? `
          <!-- Identity & Rank Summary Hero -->
          <section class="bp-enter bp-delay-1 neu-raised flex flex-col gap-5 rounded-[28px] p-5 sm:flex-row sm:items-center sm:justify-between sm:p-7">
            <div class="flex items-center gap-4">
              <div class="relative">
                ${avatarHtml(profile, 'h-20 w-20', 'text-2xl')}
                <button type="button" id="prof-quick-photo"
                  class="neu-raised-sm absolute -bottom-1 -right-1 grid h-8 w-8 place-items-center rounded-full text-[var(--bp-lime-start)] cursor-pointer"
                  title="Change profile photo" aria-label="Change profile photo">
                  ${icon('camera', 'h-3.5 w-3.5')}
                </button>
              </div>
              <div class="min-w-0 space-y-1">
                <h2 class="truncate font-display text-2xl font-bold uppercase tracking-tight text-[var(--bp-ink-primary)]">${esc(profile.full_name || 'Candidate')}</h2>
                <p class="truncate font-mono text-xs text-[var(--bp-ink-muted)]">${esc(profile.email || '')}</p>
                <div class="flex flex-wrap items-center gap-1.5 pt-1">
                  <span class="chip neu-inset-sm font-mono text-[10px] uppercase">${esc(profile.exam_type || 'academic')}</span>
                  <span class="chip neu-pressed font-mono text-[10px] font-bold text-[var(--bp-lime-start)]">Target ${fmtBand(profile.target_band)}</span>
                </div>
              </div>
            </div>

            <div class="grid grid-cols-3 gap-2 sm:flex sm:items-center sm:gap-3 sm:justify-end">
              <div class="neu-inset rounded-2xl px-3 py-2.5 text-center sm:px-4 sm:py-3">
                <p class="font-mono text-[10px] font-bold uppercase tracking-wider text-[var(--bp-ink-muted)]">Rank</p>
                <p class="mt-0.5 font-display text-2xl font-bold bp-lime-text sm:text-3xl">${me.points > 0 ? `#${me.rank}` : '–'}</p>
              </div>
              <div class="neu-inset rounded-2xl px-3 py-2.5 text-center sm:px-4 sm:py-3">
                <p class="font-mono text-[10px] font-bold uppercase tracking-wider text-[var(--bp-ink-muted)]">Points</p>
                <p class="mt-0.5 font-display text-2xl font-bold text-[var(--bp-ink-primary)] sm:text-3xl">${me.points}</p>
              </div>
              <div class="neu-inset rounded-2xl px-3 py-2.5 text-center sm:px-4 sm:py-3">
                <p class="font-mono text-[10px] font-bold uppercase tracking-wider text-[var(--bp-ink-muted)]">Practiced</p>
                <p class="mt-0.5 font-display text-xl font-bold text-[var(--bp-ink-primary)] sm:text-2xl">${esc(formatPracticeHours(me.practice_seconds || profile.practice_seconds))}</p>
              </div>
            </div>
          </section>

          ${me.tasks_total > 0 && me.tasks_completed < me.tasks_total ? `
            <!-- Mandatory 100% Daily Tasks Gate Banner -->
            <section class="bp-enter bp-delay-2 neu-raised flex flex-col gap-3 rounded-[24px] border border-[var(--bp-amber)]/45 p-5 sm:flex-row sm:items-center sm:justify-between">
              <div class="flex items-start gap-3">
                <span class="neu-raised-sm grid h-10 w-10 shrink-0 place-items-center rounded-2xl text-[var(--bp-amber)]">${icon('lock', 'h-5 w-5')}</span>
                <div>
                  <p class="font-display text-base font-bold uppercase text-[var(--bp-ink-primary)]">Rank Points Locked Until All Daily Tasks Are Verified</p>
                  <p class="mt-0.5 text-xs text-[var(--bp-ink-secondary)]">
                    <strong>${me.tasks_completed} of ${me.tasks_total}</strong> assigned daily tasks completed — finish all tasks to unlock your rank points.
                  </p>
                </div>
              </div>
              <a href="#/student/daily-todo" class="btn btn-primary min-h-[44px] shrink-0 px-4 py-2 text-xs">Finish Daily Tasks →</a>
            </section>` : ''}

          <!-- Student Ranking Progression Card -->
          <section class="bp-enter bp-delay-2 neu-raised space-y-4 rounded-[24px] p-5 sm:p-6">
            <div class="flex flex-wrap items-center justify-between gap-2">
              <div class="flex items-center gap-2.5">
                <span class="neu-raised-sm grid h-10 w-10 place-items-center rounded-2xl text-[var(--bp-lime-start)]">${icon('trophy', 'h-5 w-5')}</span>
                <div>
                  <div class="flex items-center gap-2">
                    <h3 class="font-display text-xl font-bold uppercase text-[var(--bp-ink-primary)]">${esc(tierInfo.tier)}</h3>
                    <span class="chip ${tierInfo.badgeBg} font-mono text-[10px] font-bold uppercase">Current Tier</span>
                  </div>
                  <p class="text-xs text-[var(--bp-ink-secondary)]">
                    ${tierInfo.nextTier
                      ? (me.points === 0
                        ? 'Complete 100% of assigned daily tasks or a graded CDI mock to unlock Bronze tier'
                        : `${tierInfo.pointsToNext} more verified points to reach ${esc(tierInfo.nextTier)}`)
                      : 'Maximum BandPilot Rank achieved — Band 8+ Club!'}
                  </p>
                </div>
              </div>
              <span class="font-mono text-sm font-bold text-[var(--bp-lime-start)]">${tierInfo.pct}%</span>
            </div>

            ${neuProgressHtml(tierInfo.pct, 100)}

            <div class="grid grid-cols-1 gap-2 text-xs sm:grid-cols-3">
              <div class="neu-inset-sm rounded-2xl px-3.5 py-2.5">
                <p class="font-mono text-[10px] uppercase text-[var(--bp-ink-muted)]">100% Daily Tasks Gate</p>
                <p class="mt-0.5 font-semibold text-[var(--bp-ink-primary)]">+20 on-time · +5 overdue · +25 bonus</p>
              </div>
              <div class="neu-inset-sm rounded-2xl px-3.5 py-2.5">
                <p class="font-mono text-[10px] uppercase text-[var(--bp-ink-muted)]">CDI Test Quality</p>
                <p class="mt-0.5 font-semibold text-[var(--bp-ink-primary)]">Band score × 15 verified pts</p>
              </div>
              <div class="neu-inset-sm rounded-2xl px-3.5 py-2.5">
                <p class="font-mono text-[10px] uppercase text-[var(--bp-ink-muted)]">Tie-Breakers</p>
                <p class="mt-0.5 font-semibold text-[var(--bp-ink-primary)]">Avg Band → Hours → On-Time → Speed</p>
              </div>
            </div>
          </section>

          <!-- Clickable Class Leaderboard with User Profile Inspector -->
          <section class="bp-enter bp-delay-3 neu-raised space-y-4 rounded-[24px] p-5 sm:p-6">
            <div class="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 class="font-display text-xl font-bold uppercase text-[var(--bp-ink-primary)]">Class Leaderboard</h3>
                <p class="text-xs text-[var(--bp-ink-muted)]">Tap any candidate to inspect their verified stats, tier &amp; Hours Practiced</p>
              </div>
              <span class="chip neu-inset-sm font-mono text-[11px]">${leaderboard.length} candidate${leaderboard.length === 1 ? '' : 's'}</span>
            </div>

            <ul class="space-y-2.5">
              ${leaderboard.map((row) => {
                const isMe = row.id === profile.id;
                const t = row.tierInfo || getRankTier(row.points, row.avg_band);
                const rankBadgeCls = row.points > 0 && Number(row.rank) === 1
                  ? 'neu-lime-pill'
                  : row.points > 0 && Number(row.rank) <= 3
                    ? 'neu-pressed text-[var(--bp-amber)]'
                    : 'neu-inset-sm text-[var(--bp-ink-secondary)]';
                return `
                  <li>
                    <button type="button" data-inspect-uid="${row.id}"
                      class="${isMe ? 'neu-pressed border border-[var(--bp-lime-start)]/45' : 'neu-inset-sm hover:neu-raised-sm'} flex w-full items-center justify-between gap-3 rounded-2xl px-3.5 py-3 text-left transition-all duration-150 active:scale-[0.99] cursor-pointer">
                      <div class="flex min-w-0 items-center gap-3">
                        <span class="${rankBadgeCls} grid h-8 w-8 shrink-0 place-items-center rounded-xl font-mono text-xs font-bold">${row.points > 0 ? `#${row.rank}` : '–'}</span>
                        ${avatarHtml(row, 'h-9 w-9', 'text-xs')}
                        <div class="min-w-0">
                          <p class="truncate text-sm font-bold text-[var(--bp-ink-primary)]">
                            ${esc(row.full_name || 'Candidate')}${isMe ? ' <span class="font-mono text-[10px] uppercase text-[var(--bp-lime-start)]">(You)</span>' : ''}
                          </p>
                          <div class="mt-0.5 flex flex-wrap items-center gap-1.5">
                            <span class="font-mono text-[10px] font-semibold text-[var(--bp-ink-muted)]">${esc(t.tier)}</span>
                            <span class="font-mono text-[10px] text-[var(--bp-ink-muted)]">· ${esc(formatPracticeHours(row.practice_seconds))}</span>
                            ${row.avg_band != null ? `<span class="font-mono text-[10px] text-[var(--bp-ink-muted)]">· Band ${fmtBand(row.avg_band)}</span>` : ''}
                          </div>
                        </div>
                      </div>
                      <span class="shrink-0 font-mono text-sm font-bold text-[var(--bp-ink-primary)]">${Number(row.points) || 0} <span class="text-[10px] font-normal text-[var(--bp-ink-muted)]">pts</span></span>
                    </button>
                  </li>`;
              }).join('')}
            </ul>
          </section>
        ` : activeTab === 'analytics' ? `
          <div id="prof-analytics-slot"></div>
        ` : `
          <!-- Settings Tab: Profile Picture Uploader + Account Preferences + PWA Install -->
          <div class="bp-enter bp-delay-1 grid grid-cols-1 gap-5 lg:grid-cols-12">
            <!-- Profile Picture Card -->
            <section class="neu-raised flex flex-col items-center gap-4 rounded-[24px] p-6 text-center lg:col-span-5">
              <div id="prof-settings-avatar">${avatarHtml(profile, 'h-28 w-28', 'text-3xl')}</div>
              <div>
                <h3 class="font-display text-lg font-bold uppercase text-[var(--bp-ink-primary)]">Profile Picture</h3>
                <p class="mt-1 text-xs text-[var(--bp-ink-secondary)]">Automatically square-cropped &amp; compressed under 250 KB.</p>
              </div>
              <input id="prof-avatar-input" type="file" accept="image/jpeg,image/png,image/webp" class="hidden">
              <div class="flex w-full flex-col gap-2">
                <button type="button" id="prof-upload-btn" class="btn btn-primary w-full py-2.5 text-xs" ${uploadingAvatar ? 'disabled' : ''}>
                  ${icon('camera', 'h-4 w-4')}<span>${uploadingAvatar ? 'Compressing & Uploading…' : 'Upload New Photo'}</span>
                </button>
                ${profile.avatar_url ? `
                  <button type="button" id="prof-remove-btn" class="btn btn-secondary w-full py-2 text-xs text-[var(--bp-danger)]" ${uploadingAvatar ? 'disabled' : ''}>
                    ${icon('trash', 'h-3.5 w-3.5')}<span>Remove Photo / Use Default</span>
                  </button>` : ''}
              </div>
            </section>

            <!-- Account Preferences Form -->
            <section class="neu-raised space-y-4 rounded-[24px] p-6 lg:col-span-7">
              <h3 class="font-display text-lg font-bold uppercase text-[var(--bp-ink-primary)]">Candidate Details</h3>
              <form id="prof-details-form" class="space-y-4">
                <div>
                  <label class="label" for="prof-name">Display Name</label>
                  <input id="prof-name" class="input text-sm" value="${esc(profile.full_name || '')}" required maxlength="80">
                </div>
                <div class="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div>
                    <label class="label" for="prof-band">Target Band</label>
                    <select id="prof-band" class="input text-sm">
                      ${[5.5, 6.0, 6.5, 7.0, 7.5, 8.0, 8.5, 9.0].map((b) => `<option value="${b.toFixed(1)}" ${Number(profile.target_band || 7.5) === b ? 'selected' : ''}>Band ${b.toFixed(1)}</option>`).join('')}
                    </select>
                  </div>
                  <div>
                    <label class="label" for="prof-exam-type">IELTS Module</label>
                    <select id="prof-exam-type" class="input text-sm">
                      <option value="academic" ${(profile.exam_type || 'academic') === 'academic' ? 'selected' : ''}>Academic</option>
                      <option value="general" ${profile.exam_type === 'general' ? 'selected' : ''}>General Training</option>
                    </select>
                  </div>
                </div>
                <div class="flex justify-end pt-1">
                  <button type="submit" id="prof-save-btn" class="btn btn-primary px-5 py-2 text-xs">Save Changes</button>
                </div>
              </form>

              ${!isAppInstalled() ? `
                <div class="neu-inset-sm mt-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl p-4">
                  <div>
                    <p class="text-xs font-bold text-[var(--bp-ink-primary)]">Install BandPilot App</p>
                    <p class="text-[11px] text-[var(--bp-ink-secondary)]">Launch full-screen directly from your home screen.</p>
                  </div>
                  <button type="button" id="prof-install-btn" class="btn btn-secondary px-3.5 py-2 text-xs">
                    ${icon('download', 'h-3.5 w-3.5')}<span>Install App</span>
                  </button>
                </div>` : ''}
            </section>
          </div>
        `}
      </div>`;

    qsa('[data-prof-tab]', root).forEach((b) => {
      b.onclick = () => {
        activeTab = b.dataset.profTab;
        draw();
      };
    });

    if (activeTab === 'overview') {
      qs('#prof-quick-photo', root)?.addEventListener('click', () => {
        activeTab = 'settings';
        draw();
      });
      qsa('[data-inspect-uid]', root).forEach((b) => {
        b.onclick = () => {
          const target = leaderboard.find((r) => r.id === b.dataset.inspectUid);
          if (target) openProfileInspectorModal(target, { isMe: target.id === profile.id });
        };
      });
    }

    if (activeTab === 'analytics') {
      const slot = qs('#prof-analytics-slot', root);
      if (slot) await analyticsView(slot, { profile, query, embedded: true });
    }

    if (activeTab === 'settings') {
      const fileInput = qs('#prof-avatar-input', root);
      qs('#prof-upload-btn', root)?.addEventListener('click', () => fileInput?.click());
      fileInput?.addEventListener('change', async (e) => {
        const file = e.target.files?.[0];
        fileInput.value = '';
        if (!file) return;
        uploadingAvatar = true;
        draw();
        try {
          await uploadUserAvatar(profile, file);
          rankData = await fetchLeaderboardAndMyRank(profile);
          toast('Profile photo updated!');
        } catch (err) {
          toast(err?.message || 'Failed to upload photo', 'error');
        } finally {
          uploadingAvatar = false;
          draw();
        }
      });

      qs('#prof-remove-btn', root)?.addEventListener('click', async () => {
        uploadingAvatar = true;
        draw();
        try {
          await removeUserAvatar(profile);
          rankData = await fetchLeaderboardAndMyRank(profile);
          toast('Reverted to default avatar');
        } catch (err) {
          toast(err?.message || 'Could not remove photo', 'error');
        } finally {
          uploadingAvatar = false;
          draw();
        }
      });

      qs('#prof-details-form', root)?.addEventListener('submit', async (e) => {
        e.preventDefault();
        const fullName = qs('#prof-name', root).value.trim();
        const targetBand = Number(qs('#prof-band', root).value);
        const examType = qs('#prof-exam-type', root).value;
        if (!fullName) return;
        const btn = qs('#prof-save-btn', root);
        btn.disabled = true;
        const { error } = await supabase
          .from('profiles')
          .update({ full_name: fullName, target_band: targetBand, exam_type: examType })
          .eq('id', profile.id);
        btn.disabled = false;
        if (error) return toast(error.message, 'error');
        profile.full_name = fullName;
        profile.target_band = targetBand;
        profile.exam_type = examType;
        window.dispatchEvent(new CustomEvent('bp:profile-updated', { detail: { profile } }));
        rankData = await fetchLeaderboardAndMyRank(profile);
        toast('Profile settings saved!');
        draw();
      });

      qs('#prof-install-btn', root)?.addEventListener('click', () => triggerAppInstall());
    }
  }

  await draw();
}
