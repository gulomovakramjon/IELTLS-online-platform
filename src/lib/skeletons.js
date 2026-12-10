/**
 * Layout-matched Neumorphic Loading Skeletons for BandPilot.
 * Every preset mirrors the exact container width, grid columns, cards,
 * avatars, tabs, and Mobile/Desktop responsiveness of its target view
 * for zero layout shift and polished visual continuity.
 */

const sk = (cls = '') => `<div class="neu-skeleton ${cls}"></div>`;
const headerBlock = (titleW = 'w-52 sm:w-64', subW = 'w-72 sm:w-96') => `
  <div class="mb-7 space-y-2.5">
    ${sk(`h-9 sm:h-10 ${titleW} rounded-xl`)}
    ${sk(`h-4 ${subW} max-w-full rounded-lg`)}
  </div>`;

const PRESETS = {
  /* 1. Student Home (/student/dashboard) */
  dashboard: () => `
    <div class="bp-enter mx-auto max-w-4xl space-y-6" aria-busy="true" aria-label="Loading Home dashboard">
      <!-- Pending task banner placeholder -->
      <div class="neu-raised flex items-center justify-between gap-3 rounded-[20px] px-4 py-3">
        <div class="flex items-center gap-2.5 flex-1">
          ${sk('h-4 w-4 rounded-full shrink-0')}
          ${sk('h-3.5 w-56 max-w-full rounded-lg')}
        </div>
        ${sk('h-3.5 w-24 rounded-lg hidden sm:block')}
      </div>

      <!-- Greeting + 3-Stat Pill Strip (Band · Exam Date · Rank) -->
      <div class="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div class="space-y-2">
          ${sk('h-3 w-24 rounded-md')}
          ${sk('h-9 sm:h-10 w-64 max-w-full rounded-xl')}
        </div>
        <div class="grid grid-cols-3 gap-2 sm:flex sm:items-center sm:gap-2.5">
          <div class="neu-raised-sm flex h-[42px] items-center justify-center rounded-2xl px-3 sm:w-28">${sk('h-3.5 w-16 rounded-md')}</div>
          <div class="neu-raised-sm flex h-[42px] items-center justify-center rounded-2xl px-3 sm:w-28">${sk('h-3.5 w-16 rounded-md')}</div>
          <div class="neu-raised-sm flex h-[42px] items-center justify-center rounded-2xl px-3 sm:w-28">${sk('h-3.5 w-16 rounded-md')}</div>
        </div>
      </div>

      <!-- Today's Study Progress Card -->
      <div class="neu-raised space-y-4 rounded-[24px] p-5 sm:rounded-[28px] sm:p-8">
        <div class="flex items-center justify-between gap-2">
          <div class="flex items-center gap-2.5">
            ${sk('h-3.5 w-36 rounded-md')}
            ${sk('h-6 w-28 rounded-full')}
          </div>
          ${sk('h-8 w-14 rounded-xl')}
        </div>
        ${sk('h-2.5 w-full rounded-full')}
        <div class="neu-inset-sm flex flex-wrap items-center justify-between gap-2 rounded-2xl px-4 py-3.5">
          ${sk('h-4 w-56 max-w-full rounded-lg')}
          ${sk('h-3.5 w-20 rounded-md')}
        </div>
      </div>

      <!-- Compact Ranking Snapshot Strip -->
      <div class="neu-raised flex flex-col gap-4 rounded-[24px] p-5 sm:flex-row sm:items-center sm:justify-between">
        <div class="flex items-center gap-3.5">
          ${sk('h-11 w-11 rounded-2xl shrink-0')}
          <div class="space-y-2">
            <div class="flex items-center gap-2">${sk('h-5 w-28 rounded-lg')}${sk('h-5 w-24 rounded-full')}</div>
            ${sk('h-3.5 w-48 max-w-full rounded-md')}
          </div>
        </div>
        ${sk('h-9 w-40 rounded-2xl')}
      </div>
    </div>`,

  /* 2. Daily Tasks & Practice (/student/daily-todo) */
  todo: () => `
    <div class="bp-enter mx-auto max-w-5xl space-y-5" aria-busy="true" aria-label="Loading Daily Tasks">
      ${headerBlock('w-48 sm:w-60', 'w-72 sm:w-96')}

      <!-- 2-Tab Segmented Bar -->
      <div class="neu-inset grid w-full grid-cols-2 gap-1 rounded-2xl p-1 sm:inline-flex sm:w-80">
        ${sk('h-9 w-full rounded-xl')}
        ${sk('h-9 w-full rounded-xl opacity-60')}
      </div>

      <!-- Completion Summary Progress Bar -->
      <div class="neu-raised space-y-3 rounded-[24px] p-5">
        <div class="flex items-center justify-between gap-2">
          <div class="flex items-center gap-2">${sk('h-3.5 w-32 rounded-md')}${sk('h-6 w-20 rounded-full')}</div>
          ${sk('h-3.5 w-36 rounded-md')}
        </div>
        ${sk('h-2.5 w-full rounded-full')}
      </div>

      <!-- Tutor's Assignments Checklist Card -->
      <div class="neu-raised space-y-4 rounded-[24px] p-5 sm:p-6">
        <div class="flex items-center justify-between gap-3">
          <div class="flex items-center gap-3">
            ${sk('h-9 w-9 rounded-full shrink-0')}
            <div class="space-y-1.5">${sk('h-5 w-40 rounded-lg')}${sk('h-3 w-52 rounded-md')}</div>
          </div>
          ${sk('h-4 w-10 rounded-md')}
        </div>
        <div class="space-y-2.5">
          ${[1, 2, 3, 4].map(() => `
            <div class="neu-inset-sm flex items-center justify-between gap-3 rounded-2xl p-4">
              <div class="flex flex-1 items-start gap-3">
                ${sk('h-6 w-6 rounded-lg shrink-0')}
                <div class="flex-1 space-y-2">
                  ${sk('h-4 w-3/4 max-w-xs rounded-lg')}
                  <div class="flex gap-2">${sk('h-3 w-20 rounded-md')}${sk('h-3 w-24 rounded-md')}</div>
                </div>
              </div>
              ${sk('h-8 w-20 rounded-xl hidden sm:block')}
            </div>`).join('')}
        </div>
      </div>
    </div>`,

  /* 3. Dedicated IELTS Skill Section (/student/listening | /reading | /writing | /speaking) */
  skill: ({ hasSubTabs = true } = {}) => `
    <div class="bp-enter mx-auto max-w-5xl space-y-6" aria-busy="true" aria-label="Loading IELTS skill section">
      ${headerBlock('w-40 sm:w-52', 'w-72 sm:w-96')}

      ${hasSubTabs ? `
        <div class="neu-inset grid w-full grid-cols-2 gap-1 rounded-2xl p-1 sm:inline-flex sm:w-80">
          ${sk('h-9 w-full rounded-xl')}
          ${sk('h-9 w-full rounded-xl opacity-60')}
        </div>` : ''}

      <!-- Published Materials Grid (2 cols) -->
      <div class="space-y-3">
        ${sk('h-5 w-52 rounded-lg')}
        <div class="grid grid-cols-1 gap-4 md:grid-cols-2">
          ${[1, 2].map(() => `
            <div class="neu-raised space-y-4 rounded-[24px] p-5">
              <div class="flex items-center justify-between gap-2">
                <div class="flex gap-1.5">${sk('h-6 w-20 rounded-full')}${sk('h-6 w-16 rounded-full')}</div>
                ${sk('h-6 w-20 rounded-full')}
              </div>
              <div class="space-y-2">${sk('h-5 w-4/5 rounded-lg')}${sk('h-3.5 w-2/3 rounded-md')}</div>
              <div class="space-y-3 border-t border-[var(--bp-border)] pt-3">
                <div class="grid grid-cols-3 gap-1.5">${sk('h-9 rounded-xl')}${sk('h-9 rounded-xl')}${sk('h-9 rounded-xl')}</div>
                ${sk('h-9 w-full rounded-2xl')}
              </div>
            </div>`).join('')}
        </div>
      </div>

      <!-- CDI Tests Grid (3 cols on lg) -->
      <div class="space-y-3">
        ${sk('h-5 w-44 rounded-lg')}
        <div class="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
          ${[1, 2, 3].map(() => `
            <div class="neu-raised flex flex-col justify-between gap-4 rounded-[24px] p-5">
              <div class="space-y-2.5">
                <div class="flex items-center justify-between">${sk('h-6 w-20 rounded-full')}${sk('h-4 w-10 rounded-md')}</div>
                ${sk('h-5 w-11/12 rounded-lg')}
              </div>
              <div class="flex items-center justify-between border-t border-[var(--bp-border)] pt-3.5">
                ${sk('h-6 w-20 rounded-full')}
                ${sk('h-8 w-16 rounded-xl')}
              </div>
            </div>`).join('')}
        </div>
      </div>
    </div>`,

  /* 4. Overall Profile (/student/profile) */
  profile: () => `
    <div class="bp-enter mx-auto max-w-5xl space-y-6" aria-busy="true" aria-label="Loading Overall Profile">
      ${headerBlock('w-48 sm:w-60', 'w-72 sm:w-96')}

      <!-- 3-Tab Segmented Control (Overall | Analytics | Settings) -->
      <div class="neu-inset grid w-full grid-cols-3 gap-1 rounded-2xl p-1 sm:inline-flex sm:w-96">
        ${sk('h-9 w-full rounded-xl')}
        ${sk('h-9 w-full rounded-xl opacity-60')}
        ${sk('h-9 w-full rounded-xl opacity-60')}
      </div>

      <!-- Hero Identity & Rank Summary Card -->
      <div class="neu-raised flex flex-col gap-5 rounded-[28px] p-5 sm:flex-row sm:items-center sm:justify-between sm:p-7">
        <div class="flex items-center gap-4">
          ${sk('h-20 w-20 rounded-full shrink-0')}
          <div class="space-y-2">
            ${sk('h-7 w-44 rounded-xl')}
            ${sk('h-3.5 w-48 max-w-full rounded-md')}
            <div class="flex gap-2 pt-1">${sk('h-6 w-20 rounded-full')}${sk('h-6 w-24 rounded-full')}</div>
          </div>
        </div>
        <div class="flex items-center gap-3">
          <div class="neu-inset flex h-20 w-24 flex-col items-center justify-center gap-1.5 rounded-2xl">${sk('h-2.5 w-14 rounded')}${sk('h-7 w-10 rounded-lg')}</div>
          <div class="neu-inset flex h-20 w-24 flex-col items-center justify-center gap-1.5 rounded-2xl">${sk('h-2.5 w-16 rounded')}${sk('h-7 w-12 rounded-lg')}</div>
        </div>
      </div>

      <!-- Tier Progression Card -->
      <div class="neu-raised space-y-4 rounded-[24px] p-5 sm:p-6">
        <div class="flex items-center justify-between">
          <div class="flex items-center gap-3">
            ${sk('h-10 w-10 rounded-2xl shrink-0')}
            <div class="space-y-1.5">${sk('h-5 w-36 rounded-lg')}${sk('h-3.5 w-48 rounded-md')}</div>
          </div>
          ${sk('h-5 w-10 rounded-md')}
        </div>
        ${sk('h-2.5 w-full rounded-full')}
        <div class="grid grid-cols-1 gap-2 sm:grid-cols-3">
          ${[1, 2, 3].map(() => `<div class="neu-inset-sm space-y-1.5 rounded-2xl p-3">${sk('h-2.5 w-20 rounded')}${sk('h-3.5 w-36 rounded-md')}</div>`).join('')}
        </div>
      </div>

      <!-- Class Leaderboard Card -->
      <div class="neu-raised space-y-3 rounded-[24px] p-5 sm:p-6">
        <div class="flex items-center justify-between">${sk('h-6 w-40 rounded-lg')}${sk('h-6 w-24 rounded-full')}</div>
        ${[1, 2, 3, 4].map(() => `
          <div class="neu-inset-sm flex items-center justify-between gap-3 rounded-2xl px-3.5 py-3">
            <div class="flex items-center gap-3">
              ${sk('h-8 w-8 rounded-xl shrink-0')}
              ${sk('h-9 w-9 rounded-full shrink-0')}
              <div class="space-y-1.5">${sk('h-4 w-32 rounded-md')}${sk('h-3 w-20 rounded')}</div>
            </div>
            ${sk('h-4 w-14 rounded-md')}
          </div>`).join('')}
      </div>
    </div>`,

  /* 5. Band Analytics (embedded inside Profile or standalone) */
  analytics: ({ embedded = false } = {}) => `
    <div class="bp-enter ${embedded ? 'space-y-6' : 'mx-auto max-w-5xl space-y-6'}" aria-busy="true" aria-label="Loading Band Analytics">
      ${embedded ? '' : headerBlock('w-48 sm:w-56', 'w-72 sm:w-96')}
      <div class="neu-inset grid w-full grid-cols-2 gap-1 rounded-2xl p-1 sm:inline-flex sm:w-72">
        ${sk('h-9 w-full rounded-xl')}
        ${sk('h-9 w-full rounded-xl opacity-60')}
      </div>
      <div class="grid grid-cols-3 gap-2.5 sm:gap-4">
        ${[1, 2, 3].map(() => `<div class="stat space-y-2.5 p-3.5 sm:p-5">${sk('h-3 w-14 rounded')}${sk('h-10 sm:h-12 w-16 rounded-xl')}</div>`).join('')}
      </div>
      <div class="card space-y-4 p-6">
        ${sk('h-6 w-48 rounded-lg')}
        ${sk('h-52 w-full rounded-2xl')}
      </div>
      <div class="space-y-3">
        ${sk('h-5 w-48 rounded-lg')}
        ${[1, 2].map(() => `<div class="card flex items-center justify-between gap-3 p-5"><div class="space-y-2 flex-1">${sk('h-4 w-52 max-w-full rounded-lg')}${sk('h-5 w-28 rounded-full')}</div>${sk('h-9 w-14 rounded-xl')}</div>`).join('')}
      </div>
    </div>`,

  /* 6. Direct Messages (/student/messages & /teacher/messages) */
  messages: () => `
    <div class="bp-enter mx-auto max-w-5xl space-y-5" aria-busy="true" aria-label="Loading Messages">
      ${headerBlock('w-36 sm:w-44', 'w-72 sm:w-96')}
      <div class="grid grid-cols-1 gap-4 lg:grid-cols-12">
        <!-- Contact List -->
        <div class="neu-raised space-y-3 rounded-[24px] p-4 lg:col-span-4">
          ${sk('h-3.5 w-28 rounded-md')}
          ${[1, 2, 3, 4].map(() => `
            <div class="neu-raised-sm flex items-center gap-3 rounded-2xl p-3">
              ${sk('h-9 w-9 rounded-full shrink-0')}
              <div class="flex-1 space-y-1.5">${sk('h-4 w-28 rounded-md')}${sk('h-3 w-36 rounded')}</div>
            </div>`).join('')}
        </div>
        <!-- Chat Thread (Desktop visible) -->
        <div class="hidden neu-raised min-h-[460px] flex-col justify-between rounded-[24px] p-5 lg:col-span-8 lg:flex">
          <div class="flex items-center gap-3 border-b border-[var(--bp-border)] pb-3">
            ${sk('h-10 w-10 rounded-full shrink-0')}
            <div class="space-y-1.5">${sk('h-5 w-36 rounded-lg')}${sk('h-3 w-16 rounded')}</div>
          </div>
          <div class="my-4 flex flex-1 flex-col justify-end gap-3">
            <div class="flex justify-start">${sk('h-14 w-3/5 rounded-2xl')}</div>
            <div class="flex justify-end">${sk('h-12 w-2/5 rounded-2xl')}</div>
            <div class="flex justify-start">${sk('h-16 w-1/2 rounded-2xl')}</div>
          </div>
          <div class="flex items-center gap-2 border-t border-[var(--bp-border)] pt-3">
            ${sk('h-11 flex-1 rounded-2xl')}
            ${sk('h-11 w-20 rounded-2xl')}
          </div>
        </div>
      </div>
    </div>`,

  /* 7. Staff Task Hub (/teacher/tasks) */
  tasks: () => `
    <div class="bp-enter mx-auto max-w-6xl space-y-6" aria-busy="true" aria-label="Loading Staff Task Hub">
      ${headerBlock('w-48 sm:w-56', 'w-80 sm:w-[28rem]')}
      <div class="neu-inset grid grid-cols-3 gap-1 rounded-2xl p-1 sm:inline-flex sm:w-[28rem]">
        ${sk('h-9 w-full rounded-xl')}${sk('h-9 w-full rounded-xl opacity-60')}${sk('h-9 w-full rounded-xl opacity-60')}
      </div>
      <div class="neu-raised space-y-4 rounded-[24px] p-5 sm:p-6">
        ${sk('h-6 w-44 rounded-lg')}
        <div class="neu-inset grid grid-cols-1 gap-2.5 rounded-2xl p-4 sm:grid-cols-2">
          ${sk('h-16 rounded-2xl')}${sk('h-16 rounded-2xl opacity-70')}
        </div>
        <div class="grid grid-cols-1 gap-3 sm:grid-cols-2">
          ${sk('h-11 rounded-2xl')}${sk('h-11 rounded-2xl')}
          ${sk('h-11 rounded-2xl')}${sk('h-11 rounded-2xl')}
        </div>
        <div class="flex justify-end">${sk('h-10 w-44 rounded-2xl')}</div>
      </div>
    </div>`,

  /* 8. Student Management (/teacher/students) */
  students: () => `
    <div class="bp-enter space-y-5" aria-busy="true" aria-label="Loading Student Management">
      ${headerBlock('w-48 sm:w-60', 'w-64 sm:w-80')}
      <div class="card flex flex-wrap items-center gap-3 p-4 sm:p-5">
        ${sk('h-11 flex-1 min-w-[200px] rounded-2xl')}
        ${sk('h-11 w-36 rounded-2xl')}
      </div>
      <div class="grid grid-cols-1 gap-5 lg:grid-cols-12">
        <div class="card space-y-2.5 p-4 lg:col-span-4">
          ${[1, 2, 3, 4, 5].map(() => `<div class="neu-inset-sm flex items-center gap-3 rounded-2xl p-3">${sk('h-9 w-9 rounded-full shrink-0')}<div class="flex-1 space-y-1.5">${sk('h-4 w-28 rounded')}${sk('h-3 w-20 rounded')}</div></div>`).join('')}
        </div>
        <div class="card space-y-4 p-5 lg:col-span-8">
          <div class="grid grid-cols-2 gap-3 sm:grid-cols-4">${[1, 2, 3, 4].map(() => sk('h-20 rounded-2xl')).join('')}</div>
          ${sk('h-52 w-full rounded-2xl')}
        </div>
      </div>
    </div>`,

  /* 9. Grading Inbox (/teacher/grading) */
  grading: () => `
    <div class="bp-enter space-y-5" aria-busy="true" aria-label="Loading Grading Studio">
      ${headerBlock('w-44 sm:w-56', 'w-64 sm:w-80')}
      <div class="flex gap-2">${sk('h-10 w-24 rounded-2xl')}${sk('h-10 w-24 rounded-2xl opacity-60')}</div>
      <div class="space-y-2.5">
        ${[1, 2, 3, 4].map(() => `
          <div class="card flex flex-wrap items-center justify-between gap-3 p-4">
            <div class="space-y-1.5 flex-1 min-w-[180px]">${sk('h-4 w-56 max-w-full rounded-lg')}${sk('h-3 w-36 rounded')}</div>
            <div class="flex items-center gap-2">${sk('h-6 w-20 rounded-full')}${sk('h-6 w-20 rounded-full')}</div>
          </div>`).join('')}
      </div>
    </div>`,

  /* 10. Split Grader Workspace (/teacher/grading/:id) */
  grader: () => `
    <div class="bp-enter space-y-5" aria-busy="true" aria-label="Loading submission grader">
      ${headerBlock('w-56 sm:w-72', 'w-48')}
      <div class="grid grid-cols-1 gap-5 lg:grid-cols-2">
        <div class="card space-y-3 p-5">${sk('h-5 w-40 rounded-lg')}${sk('h-4 w-full rounded')}${sk('h-4 w-11/12 rounded')}${sk('h-4 w-5/6 rounded')}${sk('h-40 w-full rounded-2xl')}</div>
        <div class="card space-y-4 p-5">
          <div class="grid grid-cols-2 gap-3">${[1, 2, 3, 4].map(() => sk('h-14 rounded-2xl')).join('')}</div>
          ${sk('h-28 w-full rounded-2xl')}
          ${sk('h-11 w-40 rounded-2xl')}
        </div>
      </div>
    </div>`,

  /* 11. Table / Library Views (/teacher/tests, /teacher/planner) */
  table: () => `
    <div class="bp-enter space-y-5" aria-busy="true" aria-label="Loading table workspace">
      ${headerBlock('w-44 sm:w-56', 'w-72 sm:w-96')}
      <div class="card space-y-3 p-5">
        <div class="grid grid-cols-4 gap-3 border-b border-[var(--bp-border)] pb-3">${sk('h-3.5 w-24 rounded')}${sk('h-3.5 w-16 rounded')}${sk('h-3.5 w-16 rounded')}${sk('h-3.5 w-20 rounded')}</div>
        ${[1, 2, 3, 4, 5].map(() => `<div class="grid grid-cols-4 items-center gap-3 py-2">${sk('h-4 w-3/4 rounded')}${sk('h-6 w-16 rounded-full')}${sk('h-4 w-12 rounded')}${sk('h-8 w-20 rounded-xl justify-self-end')}</div>`).join('')}
      </div>
    </div>`,

  /* 12. Admin Command Center Tab Body (/admin) */
  admin: () => `
    <div class="bp-enter space-y-5" aria-busy="true" aria-label="Loading Command Center">
      <div class="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
        ${[1, 2, 3, 4].map(() => `<div class="neu-raised space-y-2.5 rounded-[24px] p-4 sm:p-5">${sk('h-3 w-20 rounded')}${sk('h-9 w-16 rounded-xl')}${sk('h-3 w-24 rounded')}</div>`).join('')}
      </div>
      <div class="grid grid-cols-1 gap-5 lg:grid-cols-2">
        <div class="neu-raised space-y-3 rounded-[24px] p-5">${sk('h-5 w-40 rounded-lg')}${[1, 2, 3].map(() => sk('h-14 w-full rounded-2xl')).join('')}</div>
        <div class="neu-raised space-y-3 rounded-[24px] p-5">${sk('h-5 w-40 rounded-lg')}${[1, 2, 3].map(() => sk('h-14 w-full rounded-2xl')).join('')}</div>
      </div>
    </div>`,

  /* 13. Compact Nested List (sub-containers without a page header) */
  list: () => `
    <div class="bp-enter space-y-2.5" aria-busy="true" aria-label="Loading items">
      ${[1, 2, 3].map(() => `
        <div class="neu-inset-sm flex items-center justify-between gap-3 rounded-2xl p-4">
          <div class="space-y-1.5 flex-1">${sk('h-4 w-48 max-w-full rounded-md')}${sk('h-3 w-28 rounded')}</div>
          ${sk('h-6 w-20 rounded-full')}
        </div>`).join('')}
    </div>`,
};

export function renderSkeleton(preset = 'dashboard', opts = {}) {
  const fn = PRESETS[preset] || PRESETS.dashboard;
  return fn(opts);
}
