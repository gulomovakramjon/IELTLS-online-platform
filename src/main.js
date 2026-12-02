import './style.css';
import { supabase, getSession, getMyProfile } from './lib/supabaseClient.js';
import { qs, qsa, esc, nav, errorCard, toast } from './lib/ui.js';
import { initPresence, trackPath, stopPresence, logActivity } from './lib/presence.js';
import { loginView } from './views/login.js';
import { planView, progressView, feedbackView, mistakesView } from './views/student.js';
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

const trackerView = (root, { profile: p }) => {
  root.innerHTML = `
    <div class="mb-4 flex flex-wrap items-center justify-between gap-3">
      <div>
        <h1 class="font-display text-3xl">Daily IELTS Study Tracker</h1>
        <p class="mt-1 text-muted">Track your daily Listening & Reading tasks, export your highlighted .doc report, and send it on Telegram. Progress syncs automatically to your teacher.</p>
      </div>
      <a class="btn btn-secondary" href="./apps/daily-tracker.html" target="_blank" rel="noopener">Open full screen ↗</a>
    </div>
    <div class="card overflow-hidden">
      <iframe src="./apps/daily-tracker.html" title="Daily IELTS Study Tracker" class="h-[82vh] w-full border-0 bg-white" allow="clipboard-write"></iframe>
    </div>`;

  const onMsg = async (e) => {
    if (e.data?.type !== 'ielts-daily-tracker-sync' || !p?.id) return;
    const d = e.data;
    const { error } = await supabase.from('daily_tracker_logs').upsert({
      user_id: p.id,
      report_date: d.report_date,
      completed_count: Number(d.completed) || 0,
      in_progress_count: Number(d.in_progress) || 0,
      not_completed_count: Number(d.not_completed) || 0,
      tasks_json: d.tasks || {},
      updated_at: new Date().toISOString(),
    }, { onConflict: 'user_id,report_date' });
    if (!error && d.submitted) {
      logActivity('tracker_submitted', {
        report_date: d.report_date,
        completed: d.completed,
        in_progress: d.in_progress,
        not_completed: d.not_completed,
      });
      toast('Daily Tracker synced to your teacher');
    }
  };
  window.addEventListener('message', onMsg);
  return () => window.removeEventListener('message', onMsg);
};

const routes = [
  { re: /^\/login$/, view: loginView, role: null, shell: false },
  { re: /^\/s\/plan$/, view: planView, role: 'student', shell: true },
  { re: /^\/s\/tracker$/, view: trackerView, role: 'student', shell: true },
  { re: /^\/s\/progress$/, view: progressView, role: 'student', shell: true },
  { re: /^\/s\/feedback$/, view: feedbackView, role: 'student', shell: true },
  { re: /^\/s\/mistakes$/, view: mistakesView, role: 'student', shell: true },
  { re: /^\/s\/exam\/([\w-]+)$/, view: (r, c) => examView(r, { ...c, byTest: false }), role: 'student', shell: false },
  { re: /^\/s\/test\/([\w-]+)$/, view: (r, c) => examView(r, { ...c, byTest: true }), role: null, shell: false },
  { re: /^\/s\/review\/([\w-]+)$/, view: reviewView, role: 'student', shell: false },
  { re: /^\/t\/admin$/, view: adminPanelView, role: 'teacher', shell: true },
  { re: /^\/t\/students$/, view: studentsView, role: 'teacher', shell: true },
  { re: /^\/t\/grading$/, view: gradingListView, role: 'teacher', shell: true },
  { re: /^\/t\/grading\/([\w-]+)$/, view: graderView, role: 'teacher', shell: true },
  { re: /^\/t\/tests$/, view: testsView, role: 'teacher', shell: true },
  { re: /^\/t\/planner$/, view: plannerView, role: 'teacher', shell: true },
  { re: /^\/t\/tracker$/, view: trackerView, role: 'teacher', shell: true },
];

const NAV = {
  student: [['/s/plan', 'My plan'], ['/s/tracker', 'Daily tracker'], ['/s/progress', 'My progress'], ['/s/feedback', 'Feedback & graded work'], ['/s/mistakes', 'Mistake vault']],
  teacher: [['/t/admin', 'Admin Center'], ['/t/students', 'Student progress'], ['/t/grading', 'Grading inbox'], ['/t/tests', 'Test library'], ['/t/planner', 'Weekly planner'], ['/t/tracker', 'Daily tracker']],
};
const home = (role) => (role === 'teacher' ? '/t/admin' : '/s/plan');

function ensureShell(role) {
  if (app.dataset.shell !== role) {
    app.dataset.shell = role;
    app.innerHTML = `
    <div class="min-h-screen md:flex">
      <aside class="border-b border-white/20 bg-surface-deep/95 p-3 backdrop-blur-md md:sticky md:top-0 md:flex md:h-screen md:w-64 md:flex-col md:border-b-0 md:border-r md:p-5">
        <p class="flex items-center gap-2.5 px-2 py-2 font-display text-base font-extrabold tracking-tight text-white">
          <span class="grid h-7 w-7 shrink-0 place-items-center rounded-md bg-primary text-xs font-extrabold text-on-primary">◆</span>
          <span class="truncate">IELTS Practice Hub</span>
        </p>
        <nav class="flex gap-1 overflow-x-auto md:mt-5 md:flex-col" aria-label="Main">
          ${NAV[role].map(([p, l]) => `<a class="nav-link whitespace-nowrap" href="#${p}" data-nav="${p}">${l}</a>`).join('')}
        </nav>
        <div class="mt-3 flex items-center gap-2 border-t border-white/20 pt-3 md:mt-auto">
          <div class="min-w-0 flex-1 px-2 text-sm"><p class="truncate font-semibold text-white">${esc(profile.full_name || 'Account')}</p><p class="text-xs text-muted">${role === 'teacher' ? 'Teacher · Admin' : 'Student'}</p></div>
          <button class="btn btn-secondary px-3 py-1.5 text-xs" id="signout">Sign out</button>
        </div>
      </aside>
      <main id="view" class="min-w-0 flex-1 p-5 md:p-10"><div class="mx-auto max-w-6xl" id="view-inner"></div></main>
    </div>`;
    qs('#signout').onclick = () => supabase.auth.signOut();
  }
  return qs('#view-inner');
}

function setActive(path) {
  qsa('[data-nav]').forEach((a) => {
    if (path.startsWith(a.dataset.nav)) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
  });
}

async function route() {
  const my = ++token;
  if (cleanup) { try { await cleanup(); } catch { /* ignore */ } cleanup = null; }
  const path = location.hash.replace(/^#/, '') || '/';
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
    if (profile.is_suspended && profile.role !== 'teacher') {
      app.dataset.shell = '';
      app.innerHTML = `<div class="mx-auto max-w-md p-8"><div class="card p-6"><h1 class="font-display text-2xl text-danger">Account suspended</h1><p class="mt-2 text-sm text-muted">Your account has been paused by your teacher. Please contact your instructor for access.</p><button class="btn btn-secondary mt-4" id="susp-out">Sign out</button></div></div>`;
      qs('#susp-out').onclick = () => supabase.auth.signOut();
      return;
    }
    trackPath(path);
    if (path === '/' || path === '/login') return nav(home(profile.role));
  }

  let params = [];
  const r = routes.find((x) => { const m = x.re.exec(path); if (m) params = m.slice(1); return !!m; });
  if (!r) return nav(session ? home(profile.role) : '/login');
  if (r.role && profile?.role !== r.role) return nav(home(profile.role));

  let target;
  if (r.shell) { target = ensureShell(profile.role); setActive(path); }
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
