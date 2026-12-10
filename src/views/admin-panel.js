import { supabase } from '../lib/supabaseClient.js';
import { esc, qs, qsa, loading, pageHeader, errorCard, emptyCard, fmtDate, toast, statusChip, skillChip } from '../lib/ui.js';
import { icon } from '../lib/icons.js';
import { neuToggleHtml } from '../lib/neu.js';
import { getOnlineMap, onPresenceChange } from '../lib/presence.js';
import { TEACHER_PERMISSIONS, DEFAULT_TEACHER_PERMS } from '../shells/shared-shell.js';

let activeTab = 'overview';

const fmtTimeAgo = (iso) => {
  if (!iso) return 'Never';
  const sec = Math.max(0, Math.floor((Date.now() - new Date(iso).getTime()) / 1000));
  if (sec < 60) return 'Just now';
  if (sec < 3600) return `${Math.floor(sec / 60)}m ago`;
  if (sec < 86400) return `${Math.floor(sec / 3600)}h ago`;
  return fmtDate(iso);
};

async function callFn(name, body) {
  const { data, error } = await supabase.functions.invoke(name, { body });
  if (error) {
    let msg = error.message || 'Function call failed';
    try {
      const ctx = await error.context?.json?.();
      if (ctx?.error) msg = ctx.error;
    } catch { /* ignore */ }
    throw new Error(msg);
  }
  if (data?.error) throw new Error(data.error);
  return data;
}

const ACTION_LABEL = {
  login: ['Signed in', 'bg-primary-soft text-primary'],
  test_started: ['Started test', 'bg-accent/15 text-accent-ink'],
  test_completed: ['Completed test', 'bg-success/15 text-success'],
  tracker_submitted: ['Updated Daily Tracker', 'bg-primary-soft text-primary'],
  admin_action: ['Admin action', 'border border-line text-muted'],
};

const actionChip = (a) => {
  const [label, cls] = ACTION_LABEL[a] || [a, 'border border-line text-muted'];
  return `<span class="chip ${cls}">${esc(label)}</span>`;
};

const describeDetails = (action, d = {}) => {
  if (action === 'test_completed') return `${d.title || 'Test'} — ${d.correct ?? '?'}/${d.total ?? '?'} (Band ${d.band_score ?? '–'})`;
  if (action === 'test_started') return d.title || 'Opened exam';
  if (action === 'tracker_submitted') return `Date ${d.report_date || ''} · ✓ ${d.completed ?? 0} · ⏳ ${d.in_progress ?? 0} · ✗ ${d.not_completed ?? 0}`;
  if (action === 'admin_action') {
    if (d.type === 'user_created') return `Created ${d.role}: ${d.target_name || ''} (${d.target_email || ''})`;
    if (d.type === 'user_deleted') return `Deleted user ${String(d.target_user_id || '').slice(0, 8)}…`;
    if (d.type === 'user_suspended') return `Suspended user ${String(d.target_user_id || '').slice(0, 8)}…`;
    if (d.type === 'user_activated') return `Reactivated user ${String(d.target_user_id || '').slice(0, 8)}…`;
    if (d.type === 'github_redeploy') return `Triggered GitHub Pages redeploy (${d.repo || ''})`;
    if (d.type === 'test_published_github') return `Published "${d.title || ''}" to GitHub (${d.path || ''})`;
    return d.type || 'Updated settings';
  }
  return d.path || '';
};

export async function adminPanelView(root, { profile }) {
  let usersCache = [];
  let settingsCache = { allow_public_signup: true, announcement: '', github_repo: 'gulomovakramjon/IELTLS-online-platform' };
  let ghCache = null;

  const tabs = [
    ['overview', 'Overview & Live Activity', 'activity'],
    ['users', 'Users & Access', 'students'],
    ['tasks', 'Tasks & Daily Tracker', 'tracker'],
    ['github', 'GitHub & Publishing', 'github'],
  ];

  root.innerHTML = pageHeader('Admin Control Center', 'Full control over students, live presence, activity logs, tasks, and GitHub deployments.') + `
    <div class="mb-6 flex flex-wrap gap-2 border-b border-line pb-3" role="tablist" id="adm-tabs">
      ${tabs.map(([id, label, ic]) => `<button role="tab" data-tab="${id}" class="btn ${id === activeTab ? 'btn-primary' : 'btn-secondary'} px-3 py-1.5">${icon(ic, 'h-4 w-4')}<span>${label}</span></button>`).join('')}
      <button id="adm-refresh" class="btn btn-quiet ml-auto px-3 py-1.5">${icon('refresh', 'h-4 w-4')}<span>Refresh</span></button>
    </div>
    <div id="adm-body"></div>`;

  const body = qs('#adm-body', root);

  const setTab = (id) => {
    activeTab = id;
    qsa('[data-tab]', root).forEach((b) => {
      const on = b.dataset.tab === activeTab;
      b.classList.toggle('btn-primary', on);
      b.classList.toggle('btn-secondary', !on);
    });
    renderTab();
  };

  qsa('[data-tab]', root).forEach((b) => { b.onclick = () => setTab(b.dataset.tab); });
  qs('#adm-refresh', root).onclick = () => { ghCache = null; renderTab(true); };

  const unsubPresence = onPresenceChange(() => {
    if (activeTab === 'overview' || activeTab === 'users') {
      updateOnlineBadges();
    }
  });

  function updateOnlineBadges() {
    const online = getOnlineMap();
    const countEl = qs('#kpi-online', body);
    if (countEl) countEl.textContent = String(online.size);
    qsa('[data-online-uid]', body).forEach((el) => {
      const isOn = online.has(el.dataset.onlineUid);
      el.innerHTML = isOn
        ? '<span class="inline-flex items-center gap-1.5 text-xs font-medium text-success"><span class="h-2 w-2 rounded-full bg-success"></span>Online</span>'
        : '<span class="text-xs text-muted">Offline</span>';
    });
  }

  async function ensureUsers(force = false) {
    if (!force && usersCache.length) return usersCache;
    const [uRes, sRes, pRes] = await Promise.all([
      callFn('admin-users', { action: 'list' }).catch(() => null),
      supabase.from('platform_settings').select('*').eq('id', 1).maybeSingle(),
      supabase
        .from('profiles')
        .select('id,full_name,email,role,target_band,exam_type,is_suspended,created_at,teacher_permissions')
        .order('created_at', { ascending: false }),
    ]);
    const profMap = new Map((pRes.data || []).map((p) => [p.id, p]));
    if (uRes?.users) {
      usersCache = uRes.users.map((u) => ({
        ...u,
        role: profMap.get(u.id)?.role || u.role,
        teacher_permissions: profMap.get(u.id)?.teacher_permissions || DEFAULT_TEACHER_PERMS,
      }));
    } else {
      if (pRes.error) throw pRes.error;
      usersCache = (pRes.data || []).map((p) => ({
        ...p,
        teacher_permissions: p.teacher_permissions || DEFAULT_TEACHER_PERMS,
        stats: {},
      }));
    }
    if (sRes.data) settingsCache = sRes.data;
    return usersCache;
  }

  async function saveUserAccess(userId, nextRole, permissions = null) {
    const { error } = await supabase.rpc('admin_set_user_access', {
      target_user_id: userId,
      new_role: nextRole,
      new_permissions: permissions,
    });
    if (error) throw error;
  }

  async function renderTab(force = false) {
    loading(body, activeTab === 'overview' ? 'admin' : activeTab === 'tasks' ? 'tasks' : 'table');
    try {
      if (activeTab === 'overview') await renderOverview(force);
      else if (activeTab === 'users') await renderUsers(force);
      else if (activeTab === 'tasks') await renderTasks();
      else if (activeTab === 'github') await renderGitHub(force);
    } catch (e) {
      body.innerHTML = errorCard(e);
    }
  }

  /* ==================== TAB 1: OVERVIEW & LIVE ACTIVITY ==================== */
  async function renderOverview(force) {
    const today = new Date().toISOString().slice(0, 10);
    const [users, logsRes, pendingRes, trackerTodayRes] = await Promise.all([
      ensureUsers(force),
      supabase.from('activity_logs').select('id,user_id,action,details,created_at,profiles(full_name,role)').order('created_at', { ascending: false }).limit(50),
      supabase.from('attempts').select('id', { count: 'exact', head: true }).eq('status', 'pending_review'),
      supabase.from('daily_tracker_logs').select('id,completed_count').eq('report_date', today),
    ]);

    const online = getOnlineMap();
    const students = users.filter((u) => u.role === 'student');
    const trackerCount = (trackerTodayRes.data || []).length;
    const logs = logsRes.data || [];

    const onlineList = [...online.values()];

    body.innerHTML = `
      <section class="mb-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div class="stat">
          <p class="text-sm text-muted">Online right now</p>
          <p class="mt-1 flex items-center gap-2 font-display text-4xl text-success"><span class="h-3 w-3 rounded-full bg-success"></span><span id="kpi-online">${online.size}</span></p>
          <p class="mt-1 text-xs text-muted">Live via Supabase Realtime</p>
        </div>
        <div class="stat">
          <p class="text-sm text-muted">Total students</p>
          <p class="mt-1 font-display text-4xl">${students.length}</p>
          <p class="mt-1 text-xs text-muted">${users.filter((u) => u.is_suspended).length} suspended · ${users.length - students.length} admin/teacher</p>
        </div>
        <div class="stat">
          <p class="text-sm text-muted">Daily Trackers today</p>
          <p class="mt-1 font-display text-4xl">${trackerCount}</p>
          <p class="mt-1 text-xs text-muted">${students.length ? Math.round((trackerCount / students.length) * 100) : 0}% of students checked in</p>
        </div>
        <div class="stat">
          <p class="text-sm text-muted">Pending reviews</p>
          <p class="mt-1 font-display text-4xl">${pendingRes.count ?? 0}</p>
          <p class="mt-1 text-xs text-muted"><a class="text-primary underline" href="#/t/grading">Open grading inbox →</a></p>
        </div>
      </section>

      <section class="card mb-6 p-5">
        <h2 class="mb-3 font-display text-xl">Currently online</h2>
        ${onlineList.length ? `<ul class="flex flex-wrap gap-2">${onlineList.map((o) => `
          <li class="flex items-center gap-2 rounded-full border border-line bg-bg px-3 py-1.5 text-sm">
            <span class="h-2 w-2 rounded-full bg-success"></span>
            <span class="font-medium">${esc(o.full_name || 'User')}</span>
            <span class="text-xs text-muted">${esc(o.role)} · ${esc(o.path || '/')}</span>
          </li>`).join('')}</ul>` : '<p class="text-sm text-muted">Only you are active right now.</p>'}
      </section>

      <section class="card p-5">
        <div class="mb-3 flex flex-wrap items-center justify-between gap-2">
          <h2 class="font-display text-xl">Recent activity feed</h2>
          <select id="log-filter" class="input w-auto text-sm">
            <option value="all">All activities</option>
            <option value="login">Sign-ins</option>
            <option value="test_started">Tests started</option>
            <option value="test_completed">Tests completed</option>
            <option value="tracker_submitted">Daily Tracker</option>
            <option value="admin_action">Admin actions</option>
          </select>
        </div>
        <div id="log-rows"></div>
      </section>`;

    const drawLogs = (filter) => {
      const filtered = filter === 'all' ? logs : logs.filter((l) => l.action === filter);
      qs('#log-rows', body).innerHTML = filtered.length
        ? `<ul class="divide-y divide-line">${filtered.map((l) => `
          <li class="flex flex-wrap items-center gap-3 py-2.5 text-sm">
            <span class="font-medium">${esc(l.profiles?.full_name || 'User')}</span>
            ${actionChip(l.action)}
            <span class="min-w-0 flex-1 text-muted">${esc(describeDetails(l.action, l.details))}</span>
            <span class="text-xs text-muted tabular-nums">${fmtTimeAgo(l.created_at)}</span>
          </li>`).join('')}</ul>`
        : '<p class="text-sm text-muted">No activity recorded yet.</p>';
    };
    drawLogs('all');
    qs('#log-filter', body).onchange = (e) => drawLogs(e.target.value);
  }

  /* ==================== TAB 2: USERS & ACCESS ==================== */
  async function renderUsers(force) {
    const users = await ensureUsers(force);
    const online = getOnlineMap();
    let search = '';
    let filter = 'all';

    body.innerHTML = `
      <section class="card mb-6 p-5">
        <div class="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 class="font-display text-xl">Platform access settings</h2>
            <p class="text-sm text-muted">Control whether new students can self-register on the sign-in page, and set an optional banner message.</p>
          </div>
          <div class="flex items-center gap-3">
            <span class="text-xs font-bold uppercase tracking-wider text-[var(--bp-ink-muted)]">Public Sign-Up</span>
            ${neuToggleHtml({ id: 'pub-signup', checked: Boolean(settingsCache.allow_public_signup), label: 'Allow public student sign-up' })}
          </div>
        </div>
        <div class="mt-4 flex flex-wrap gap-3">
          <input id="ann-input" class="input flex-1" placeholder="Optional announcement shown to students (leave blank to hide)" value="${esc(settingsCache.announcement || '')}">
          <button class="btn btn-secondary" id="save-settings">Save settings</button>
        </div>
      </section>

      <section class="card mb-6 p-5">
        <div class="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 class="font-display text-xl">Add User or Teacher</h2>
            <p id="nu-hint" class="mt-0.5 text-xs text-muted">Email is auto-confirmed immediately — user can log in right away.</p>
          </div>
          <div class="neu-inset inline-grid grid-cols-2 gap-1 rounded-2xl p-1" role="tablist" aria-label="New account type">
            <button type="button" data-add-mode="student" class="neu-lime-pill rounded-xl px-3.5 py-1.5 text-xs font-semibold cursor-pointer">+ Add Student</button>
            <button type="button" data-add-mode="teacher" class="rounded-xl px-3.5 py-1.5 text-xs font-semibold text-[var(--bp-ink-secondary)] cursor-pointer">+ Add Teacher</button>
          </div>
        </div>
        <div id="nu-teacher-banner" class="hidden neu-inset-sm mt-3 rounded-2xl px-3.5 py-2.5 text-xs text-[var(--bp-ink-secondary)]">
          <strong class="text-[var(--bp-lime-start)]">Teacher Access Included:</strong> Full Tutor Studio permissions — Task Hub, Grading Studio, Student Management, Assignments &amp; Direct Messages.
        </div>
        <form id="add-user-form" class="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-6">
          <input id="nu-name" class="input" placeholder="Full name *" required>
          <input id="nu-email" type="email" class="input" placeholder="Email *" required>
          <input id="nu-pw" type="password" minlength="6" class="input" placeholder="Password (6+ chars) *" required>
          <select id="nu-role" class="input">
            <option value="student">Student</option>
            <option value="teacher">Teacher (Tutor Studio)</option>
            <option value="admin">Admin (Full Access)</option>
          </select>
          <select id="nu-band" class="input"><option value="">Target band…</option>${Array.from({ length: 11 }, (_, i) => 4 + i * 0.5).map((v) => `<option value="${v}">${v.toFixed(1)}</option>`).join('')}</select>
          <button id="nu-submit" class="btn btn-primary" type="submit">+ Add Student</button>
        </form>
      </section>

      <section class="card p-5">
        <div class="mb-4 flex flex-wrap items-center gap-3">
          <h2 class="font-display text-xl">All users <span class="text-base text-muted">(${users.length})</span></h2>
          <input id="u-search" class="input max-w-xs text-sm" placeholder="Search name or email…">
          <select id="u-filter" class="input w-auto text-sm">
            <option value="all">All roles</option>
            <option value="student">Students</option>
            <option value="teacher">Teachers / Admins</option>
            <option value="online">Online now</option>
            <option value="suspended">Suspended</option>
          </select>
        </div>
        <div id="u-table" class="overflow-x-auto"></div>
      </section>

      <div id="edit-modal" class="fixed inset-0 z-50 hidden items-center justify-center bg-black/50 p-4"></div>`;

    let pubSignupVal = Boolean(settingsCache.allow_public_signup);
    qs('#pub-signup', body).onclick = () => {
      pubSignupVal = !pubSignupVal;
      const sw = qs('#pub-signup', body);
      sw.setAttribute('aria-checked', String(pubSignupVal));
      const knob = sw.firstElementChild;
      knob.className = `block h-6 w-6 rounded-full transition-transform duration-200 ${pubSignupVal ? 'translate-x-6 neu-lime-pill' : 'translate-x-0 neu-raised-sm'}`;
    };

    qs('#save-settings', body).onclick = async (e) => {
      e.target.disabled = true;
      const allow = pubSignupVal;
      const ann = qs('#ann-input', body).value.trim() || null;
      const { error } = await supabase.from('platform_settings').update({
        allow_public_signup: allow,
        announcement: ann,
        updated_at: new Date().toISOString(),
      }).eq('id', 1);
      e.target.disabled = false;
      if (error) return toast(error.message, 'error');
      settingsCache.allow_public_signup = allow;
      settingsCache.announcement = ann;
      toast('Platform settings saved');
    };

    const syncAddMode = (roleVal) => {
      const isTeacherRole = roleVal === 'teacher' || roleVal === 'admin';
      qs('#nu-role', body).value = roleVal;
      qs('#nu-band', body).classList.toggle('hidden', isTeacherRole);
      qs('#nu-teacher-banner', body).classList.toggle('hidden', !isTeacherRole);
      qs('#nu-submit', body).textContent = roleVal === 'admin' ? '+ Add Admin' : isTeacherRole ? '+ Add Teacher' : '+ Add Student';
      qsa('[data-add-mode]', body).forEach((b) => {
        const active = (b.dataset.addMode === 'teacher' && isTeacherRole) || (b.dataset.addMode === 'student' && !isTeacherRole);
        b.className = `rounded-xl px-3.5 py-1.5 text-xs font-semibold cursor-pointer ${active ? 'neu-lime-pill' : 'text-[var(--bp-ink-secondary)]'}`;
      });
    };
    qsa('[data-add-mode]', body).forEach((b) => { b.onclick = () => syncAddMode(b.dataset.addMode); });
    qs('#nu-role', body).onchange = (e) => syncAddMode(e.target.value);

    qs('#add-user-form', body).onsubmit = async (e) => {
      e.preventDefault();
      const btn = qs('button[type=submit]', e.target);
      const chosenRole = qs('#nu-role', body).value;
      btn.disabled = true;
      try {
        await callFn('admin-users', {
          action: 'create',
          full_name: qs('#nu-name', body).value.trim(),
          email: qs('#nu-email', body).value.trim(),
          password: qs('#nu-pw', body).value,
          role: chosenRole,
          target_band: chosenRole === 'student' ? (qs('#nu-band', body).value || null) : null,
        });
        toast(chosenRole === 'student' ? 'Student created successfully' : `${chosenRole === 'admin' ? 'Admin' : 'Teacher'} added with full access!`);
        await renderUsers(true);
      } catch (err) {
        toast(err.message, 'error');
        btn.disabled = false;
      }
    };

    const roleLabel = (r) => (r === 'admin' ? 'Admin' : r === 'teacher' ? 'Teacher' : 'Student');
    const roleChipCls = (r) => (
      r === 'admin'
        ? 'neu-pressed text-[var(--bp-admin)] font-bold'
        : r === 'teacher'
          ? 'bg-primary-soft text-primary font-semibold'
          : 'border border-line text-muted'
    );
    const permSummary = (u) => {
      if (u.role !== 'teacher') return '';
      const perms = u.teacher_permissions || DEFAULT_TEACHER_PERMS;
      const enabled = TEACHER_PERMISSIONS.filter((p) => perms[p.key] !== false).length;
      return `<span class="ml-1 font-mono text-[10px] text-[var(--bp-ink-muted)]">${enabled}/${TEACHER_PERMISSIONS.length} perms</span>`;
    };

    const drawTable = () => {
      const q = search.toLowerCase();
      const rows = usersCache.filter((u) => {
        if (q && !`${u.full_name} ${u.email}`.toLowerCase().includes(q)) return false;
        if (filter === 'student' && u.role !== 'student') return false;
        if (filter === 'teacher' && u.role !== 'teacher' && u.role !== 'admin') return false;
        if (filter === 'online' && !online.has(u.id)) return false;
        if (filter === 'suspended' && !u.is_suspended) return false;
        return true;
      });

      const roleActionBtn = (u, isMe) => {
        if (isMe) return '';
        if (u.role === 'student') {
          return `<button type="button" class="btn btn-primary px-2.5 py-1 text-xs" data-grant-teacher="${u.id}">Grant Teacher</button>`;
        }
        if (u.role === 'teacher') {
          return `<button type="button" class="btn btn-secondary px-2.5 py-1 text-xs" data-grant-teacher="${u.id}">Permissions</button>`;
        }
        return '';
      };

      qs('#u-table', body).innerHTML = rows.length ? `
        <!-- Desktop Table (>= 768px) -->
        <div class="hidden md:block">
          <table class="w-full text-sm">
            <thead class="text-left text-muted">
              <tr>
                <th class="p-2.5 font-medium">User</th>
                <th class="p-2.5 font-medium">Status</th>
                <th class="p-2.5 font-medium">Role</th>
                <th class="p-2.5 font-medium">Progress</th>
                <th class="p-2.5 font-medium">Last seen</th>
                <th class="p-2.5 text-right font-medium">Controls</th>
              </tr>
            </thead>
            <tbody>
              ${rows.map((u) => {
                const isMe = u.id === profile.id;
                const isOn = online.has(u.id);
                return `<tr class="border-t border-line">
                  <td class="p-2.5">
                    <p class="font-medium">${esc(u.full_name || 'Unnamed')}${isMe ? ' <span class="text-xs text-primary">(You)</span>' : ''}</p>
                    <p class="text-xs text-muted">${esc(u.email)}</p>
                    ${u.admin_notes ? `<p class="mt-0.5 text-xs italic text-muted">${esc(u.admin_notes)}</p>` : ''}
                  </td>
                  <td class="p-2.5">
                    <div data-online-uid="${u.id}">${isOn ? '<span class="inline-flex items-center gap-1.5 text-xs font-medium text-success"><span class="h-2 w-2 rounded-full bg-success"></span>Online</span>' : '<span class="text-xs text-muted">Offline</span>'}</div>
                    ${u.is_suspended ? '<span class="chip mt-1 bg-danger/15 text-danger">Suspended</span>' : ''}
                  </td>
                  <td class="p-2.5"><span class="chip ${roleChipCls(u.role)}">${roleLabel(u.role)}</span>${permSummary(u)}</td>
                  <td class="p-2.5 text-xs text-muted">
                    <p>Band: <strong class="text-ink">${u.stats?.avg_band != null ? Number(u.stats.avg_band).toFixed(1) : '–'}</strong> / Target ${u.target_band != null ? Number(u.target_band).toFixed(1) : '–'}</p>
                    <p>Tasks: ${u.stats?.assignments_done ?? 0}/${u.stats?.assignments_total ?? 0} · Tests: ${u.stats?.attempts ?? 0}</p>
                  </td>
                  <td class="p-2.5 text-xs text-muted tabular-nums">${fmtTimeAgo(u.last_seen_at)}</td>
                  <td class="p-2.5 text-right whitespace-nowrap">
                    <div class="inline-flex items-center gap-1.5">
                      ${roleActionBtn(u, isMe)}
                      <button class="btn btn-secondary px-2.5 py-1 text-xs" data-edit-u="${u.id}">Edit</button>
                      ${!isMe ? `<button class="btn btn-quiet px-2.5 py-1 text-xs" data-susp-u="${u.id}">${u.is_suspended ? 'Activate' : 'Suspend'}</button>
                        <button class="btn btn-danger px-2.5 py-1 text-xs" data-del-u="${u.id}">Delete</button>` : ''}
                    </div>
                  </td>
                </tr>`;
              }).join('')}
            </tbody>
          </table>
        </div>

        <!-- Mobile User Cards (< 768px) -->
        <div class="space-y-3 md:hidden">
          ${rows.map((u) => {
            const isMe = u.id === profile.id;
            const isOn = online.has(u.id);
            return `
              <article class="neu-inset-sm space-y-3 rounded-2xl p-4">
                <div class="flex items-start justify-between gap-2">
                  <div class="min-w-0 flex-1">
                    <p class="truncate font-bold text-[var(--bp-ink-primary)]">${esc(u.full_name || 'Unnamed')}${isMe ? ' <span class="text-xs text-primary">(You)</span>' : ''}</p>
                    <p class="truncate text-xs text-muted">${esc(u.email)}</p>
                  </div>
                  <span class="chip shrink-0 ${roleChipCls(u.role)}">${roleLabel(u.role)}</span>
                </div>
                <div class="flex flex-wrap items-center gap-2 text-xs text-muted">
                  <span data-online-uid="${u.id}">${isOn ? '<span class="inline-flex items-center gap-1 font-medium text-success"><span class="h-2 w-2 rounded-full bg-success"></span>Online</span>' : 'Offline'}</span>
                  <span>·</span>
                  <span>Band ${u.stats?.avg_band != null ? Number(u.stats.avg_band).toFixed(1) : '–'}</span>
                  ${u.is_suspended ? '<span class="chip bg-danger/15 text-danger">Suspended</span>' : ''}
                </div>
                <div class="flex flex-wrap items-center gap-1.5 pt-1">
                  ${roleActionBtn(u, isMe)}
                  <button class="btn btn-secondary px-2.5 py-1 text-xs" data-edit-u="${u.id}">Edit</button>
                  ${!isMe ? `<button class="btn btn-quiet px-2.5 py-1 text-xs" data-susp-u="${u.id}">${u.is_suspended ? 'Activate' : 'Suspend'}</button>
                    <button class="btn btn-danger px-2.5 py-1 text-xs" data-del-u="${u.id}">Delete</button>` : ''}
                </div>
              </article>`;
          }).join('')}
        </div>` : '<p class="p-4 text-sm text-muted">No matching users.</p>';

      qsa('[data-grant-teacher]', body).forEach((b) => {
        b.onclick = () => {
          const u = usersCache.find((x) => x.id === b.dataset.grantTeacher);
          if (u) openEditModal(u, { presetRole: 'teacher' });
        };
      });

      qsa('[data-edit-u]', body).forEach((b) => { b.onclick = () => openEditModal(usersCache.find((u) => u.id === b.dataset.editU)); });
      qsa('[data-susp-u]', body).forEach((b) => {
        b.onclick = async () => {
          const u = usersCache.find((x) => x.id === b.dataset.suspU);
          if (!u) return;
          if (!confirm(`${u.is_suspended ? 'Reactivate' : 'Suspend'} ${u.full_name || u.email}?`)) return;
          b.disabled = true;
          try {
            await callFn('admin-users', { action: 'toggle_suspend', user_id: u.id, suspend: !u.is_suspended });
            toast(u.is_suspended ? 'User reactivated' : 'User suspended');
            await renderUsers(true);
          } catch (err) { toast(err.message, 'error'); b.disabled = false; }
        };
      });
      qsa('[data-del-u]', body).forEach((b) => {
        b.onclick = async () => {
          const u = usersCache.find((x) => x.id === b.dataset.delU);
          if (!u) return;
          if (!confirm(`Permanently delete ${u.full_name || u.email} and ALL their attempts & assignments? This cannot be undone.`)) return;
          b.disabled = true;
          try {
            await callFn('admin-users', { action: 'delete', user_id: u.id });
            toast('User deleted');
            await renderUsers(true);
          } catch (err) { toast(err.message, 'error'); b.disabled = false; }
        };
      });
    };

    const openEditModal = (u, { presetRole = null } = {}) => {
      const m = qs('#edit-modal', body);
      const initialRole = presetRole || u.role || 'student';
      const perms = { ...DEFAULT_TEACHER_PERMS, ...(u.teacher_permissions || {}) };
      m.classList.remove('hidden');
      m.classList.add('flex');
      m.innerHTML = `
        <form id="em-form" class="card max-h-[90vh] w-full max-w-lg overflow-y-auto p-5 sm:p-6">
          <div class="flex items-start justify-between gap-2">
            <div>
              <h3 class="font-display text-xl uppercase">Edit User &amp; Permissions</h3>
              <p class="text-xs text-muted">${esc(u.email)}</p>
            </div>
            <button type="button" id="em-x" class="neu-raised-sm grid h-8 w-8 place-items-center rounded-xl text-[var(--bp-ink-secondary)] cursor-pointer">${icon('x', 'h-4 w-4')}</button>
          </div>
          <div class="mt-4 space-y-3.5">
            <div><label class="label">Full name</label><input id="em-name" class="input" value="${esc(u.full_name || '')}" required></div>
            <div><label class="label">Email</label><input id="em-email" type="email" class="input" value="${esc(u.email || '')}" required></div>
            <div class="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div><label class="label">Role</label><select id="em-role" class="input" ${u.id === profile.id ? 'disabled' : ''}>
                <option value="student" ${initialRole === 'student' ? 'selected' : ''}>Student</option>
                <option value="teacher" ${initialRole === 'teacher' ? 'selected' : ''}>Teacher (Tutor Studio Only)</option>
                <option value="admin" ${initialRole === 'admin' ? 'selected' : ''}>Admin (Full Command Center)</option>
              </select></div>
              <div><label class="label">Target band</label><select id="em-band" class="input">
                <option value="">Not set</option>
                ${Array.from({ length: 11 }, (_, i) => 4 + i * 0.5).map((v) => `<option value="${v}" ${Number(u.target_band) === v ? 'selected' : ''}>${v.toFixed(1)}</option>`).join('')}
              </select></div>
            </div>

            <!-- Granular Teacher Activity Permissions (shown only when Role = Teacher) -->
            <div id="em-perms-box" class="${initialRole === 'teacher' ? '' : 'hidden'} neu-inset space-y-2.5 rounded-2xl p-4">
              <div class="flex items-center justify-between gap-2">
                <span class="label mb-0">Teacher Activity Permissions</span>
                <span class="font-mono text-[10px] text-[var(--bp-lime-start)]">No Command Center access</span>
              </div>
              <div class="space-y-2">
                ${TEACHER_PERMISSIONS.map((p) => `
                  <label class="neu-raised-sm flex cursor-pointer items-start gap-3 rounded-xl px-3 py-2.5">
                    <input type="checkbox" data-perm-key="${p.key}" class="mt-0.5 h-4 w-4 shrink-0 accent-[#84cc16]" ${perms[p.key] !== false ? 'checked' : ''}>
                    <span class="min-w-0 flex-1">
                      <span class="block text-xs font-bold text-[var(--bp-ink-primary)]">${esc(p.label)}</span>
                      <span class="block text-[11px] text-[var(--bp-ink-muted)]">${esc(p.desc)}</span>
                    </span>
                  </label>`).join('')}
              </div>
            </div>

            <div id="em-admin-note" class="${initialRole === 'admin' ? '' : 'hidden'} neu-inset-sm rounded-2xl px-3.5 py-2.5 text-xs text-[var(--bp-ink-secondary)]">
              <strong class="text-[var(--bp-admin)]">Admin Role:</strong> Full unrestricted access to Command Center, Users &amp; Access, Platform Settings, and Tutor Studio.
            </div>

            <div><label class="label">Reset password (optional, 6+ chars)</label><input id="em-pw" type="password" minlength="6" class="input" placeholder="Leave blank to keep current"></div>
            <div><label class="label">Admin notes (private)</label><textarea id="em-notes" class="input" rows="2">${esc(u.admin_notes || '')}</textarea></div>
          </div>
          <div class="mt-5 flex justify-end gap-2">
            <button type="button" class="btn btn-quiet" id="em-cancel">Cancel</button>
            <button type="submit" class="btn btn-primary">Save Role &amp; Changes</button>
          </div>
        </form>`;
      const close = () => { m.classList.add('hidden'); m.classList.remove('flex'); };
      qs('#em-cancel', m).onclick = close;
      qs('#em-x', m).onclick = close;
      qs('#em-role', m).onchange = (e) => {
        const val = e.target.value;
        qs('#em-perms-box', m).classList.toggle('hidden', val !== 'teacher');
        qs('#em-admin-note', m).classList.toggle('hidden', val !== 'admin');
      };
      qs('#em-form', m).onsubmit = async (e) => {
        e.preventDefault();
        const btn = qs('button[type=submit]', m);
        btn.disabled = true;
        const nextRole = qs('#em-role', m).value;
        const nextPerms = {};
        qsa('[data-perm-key]', m).forEach((cb) => { nextPerms[cb.dataset.permKey] = cb.checked; });
        try {
          if (u.id !== profile.id) {
            await saveUserAccess(u.id, nextRole, nextRole === 'teacher' ? nextPerms : null);
          }
          // Best-effort profile metadata update via Edge Function (or direct profiles update if Edge Function unavailable)
          const fullName = qs('#em-name', m).value.trim();
          const targetBand = qs('#em-band', m).value || null;
          await callFn('admin-users', {
            action: 'update',
            user_id: u.id,
            full_name: fullName,
            email: qs('#em-email', m).value.trim(),
            role: nextRole,
            target_band: targetBand,
            password: qs('#em-pw', m).value || undefined,
            admin_notes: qs('#em-notes', m).value,
          }).catch(async () => {
            await supabase.from('profiles').update({ full_name: fullName, target_band: targetBand }).eq('id', u.id);
          });
          toast(nextRole === 'teacher' ? 'Teacher role & permissions saved!' : 'User updated');
          close();
          await renderUsers(true);
        } catch (err) { toast(err.message, 'error'); btn.disabled = false; }
      };
    };

    qs('#u-search', body).oninput = (e) => { search = e.target.value; drawTable(); };
    qs('#u-filter', body).onchange = (e) => { filter = e.target.value; drawTable(); };
    drawTable();
  }

  /* ==================== TAB 3: TASKS & DAILY TRACKER ==================== */
  async function renderTasks() {
    let date = new Date().toISOString().slice(0, 10);
    body.innerHTML = `
      <div class="mb-4 flex flex-wrap items-center justify-between gap-3">
        <h2 class="font-display text-xl">Daily Study Tracker & Assignments</h2>
        <div class="flex items-center gap-2">
          <label class="text-sm text-muted" for="trk-date">Date:</label>
          <input id="trk-date" type="date" class="input w-auto text-sm" value="${date}">
        </div>
      </div>
      <div id="trk-content"></div>`;

    const loadDate = async () => {
      const box = qs('#trk-content', body);
      loading(box, 'list');
      const [studRes, trkRes, asgRes] = await Promise.all([
        supabase.from('profiles').select('id,full_name').eq('role', 'student').order('full_name'),
        supabase.from('daily_tracker_logs').select('*').eq('report_date', date),
        supabase.from('assignments').select('id,student_id,title,due_date,status,tests(skill)').order('due_date', { ascending: true, nullsFirst: false }),
      ]);
      if (studRes.error) { box.innerHTML = errorCard(studRes.error); return; }
      const trkByUid = new Map((trkRes.data || []).map((t) => [t.user_id, t]));
      const students = studRes.data || [];

      box.innerHTML = `
        <section class="card mb-6 overflow-x-auto p-5">
          <h3 class="mb-3 font-display text-lg">Daily Study Tracker (${date})</h3>
          ${students.length ? `<table class="w-full text-sm"><thead class="text-left text-muted"><tr>
            <th class="p-2.5 font-medium">Student</th><th class="p-2.5 font-medium">Completed</th><th class="p-2.5 font-medium">In Process</th><th class="p-2.5 font-medium">Not Done</th><th class="p-2.5 font-medium">Updated</th>
          </tr></thead><tbody>
            ${students.map((s) => {
              const t = trkByUid.get(s.id);
              return `<tr class="border-t border-line">
                <td class="p-2.5 font-medium">${esc(s.full_name || 'Unnamed')}</td>
                ${t ? `<td class="p-2.5"><span class="chip bg-success/15 text-success">✓ ${t.completed_count}</span></td>
                  <td class="p-2.5"><span class="chip bg-accent/15 text-accent-ink">⏳ ${t.in_progress_count}</span></td>
                  <td class="p-2.5"><span class="chip bg-danger/15 text-danger">✗ ${t.not_completed_count}</span></td>
                  <td class="p-2.5 text-xs text-muted">${fmtTimeAgo(t.updated_at)}</td>`
                : `<td colspan="4" class="p-2.5 text-muted">No check-in submitted for this date.</td>`}
              </tr>`;
            }).join('')}
          </tbody></table>` : emptyCard('No students yet.')}
        </section>

        <section class="card overflow-x-auto p-5">
          <div class="mb-3 flex items-center justify-between">
            <h3 class="font-display text-lg">All assigned tasks</h3>
            <a class="btn btn-secondary px-3 py-1.5 text-xs" href="#/t/planner">+ Assign task in Planner</a>
          </div>
          ${(asgRes.data || []).length ? `<table class="w-full text-sm"><thead class="text-left text-muted"><tr>
            <th class="p-2.5 font-medium">Student</th><th class="p-2.5 font-medium">Task</th><th class="p-2.5 font-medium">Skill</th><th class="p-2.5 font-medium">Due</th><th class="p-2.5 font-medium">Status</th>
          </tr></thead><tbody>
            ${(asgRes.data || []).map((a) => {
              const st = students.find((x) => x.id === a.student_id);
              return `<tr class="border-t border-line">
                <td class="p-2.5 font-medium">${esc(st?.full_name || 'Student')}</td>
                <td class="p-2.5">${esc(a.title)}</td>
                <td class="p-2.5">${a.tests ? skillChip(a.tests.skill) : '<span class="chip border border-line text-muted">Custom</span>'}</td>
                <td class="p-2.5 text-muted">${fmtDate(a.due_date)}</td>
                <td class="p-2.5">${statusChip(a.status)}</td>
              </tr>`;
            }).join('')}
          </tbody></table>` : '<p class="text-sm text-muted">No tasks assigned yet.</p>'}
        </section>`;
    };

    qs('#trk-date', body).onchange = (e) => { date = e.target.value; loadDate(); };
    await loadDate();
  }

  /* ==================== TAB 4: GITHUB & PUBLISHING ==================== */
  async function renderGitHub(force) {
    if (force || !ghCache) {
      ghCache = await callFn('admin-github', { action: 'status' });
    }
    const g = ghCache;

    body.innerHTML = `
      <section class="card mb-6 p-5">
        <div class="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 class="font-display text-xl">GitHub Repository & Live Pages</h2>
            <p class="mt-1 text-sm text-muted">Repo: <a class="text-primary underline" href="https://github.com/${esc(g.repo)}" target="_blank" rel="noopener">${esc(g.repo)}</a> · Live: <a class="text-primary underline" href="${esc(g.pagesUrl)}" target="_blank" rel="noopener">${esc(g.pagesUrl)}</a></p>
          </div>
          <div class="flex items-center gap-2">
            <span class="chip ${g.hasToken ? 'bg-success/15 text-success' : 'bg-accent/15 text-accent-ink'}">${g.hasToken ? 'GitHub Write Token Connected' : 'Read-Only Mode (Add GITHUB_TOKEN to publish)'}</span>
            <button id="gh-redeploy" class="btn btn-primary" ${g.hasToken ? '' : 'disabled'}>↻ Redeploy Site</button>
          </div>
        </div>
        ${!g.hasToken ? `<p class="mt-3 rounded-md bg-bg p-3 text-xs text-muted">To enable <strong>Redeploy Site</strong> and direct <strong>HTML CDI Test Publishing</strong> from this panel, add a GitHub Fine-Grained Token (Contents: Read/Write + Actions: Read/Write) as secret <code>GITHUB_TOKEN</code> in <strong>Supabase Dashboard → Edge Functions → Secrets</strong>.</p>` : ''}
      </section>

      <section class="card mb-6 p-5">
        <h2 class="font-display text-xl">Publish new HTML CDI test to GitHub</h2>
        <p class="mt-1 text-sm text-muted">Upload a standalone CDI HTML test — it commits to <code>public/apps/&lt;slug&gt;/index.html</code>, triggers GitHub Pages deploy, and registers automatically in your Test Library.</p>
        <form id="gh-pub-form" class="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
          <input id="gp-title" class="input lg:col-span-2" placeholder="Test title (e.g. CDI Reading Passage 1)" required>
          <select id="gp-skill" class="input"><option value="listening">Listening</option><option value="reading">Reading</option><option value="writing">Writing</option><option value="speaking">Speaking</option></select>
          <input id="gp-min" type="number" min="1" value="20" class="input" placeholder="Minutes">
          <input id="gp-file" type="file" accept=".html,text/html" class="input text-xs" required>
          <div class="sm:col-span-2 lg:col-span-5">
            <button type="submit" class="btn btn-primary" ${g.hasToken ? '' : 'disabled'}>Publish to GitHub & Test Library</button>
          </div>
        </form>
      </section>

      <div class="grid gap-6 lg:grid-cols-2">
        <section class="card p-5">
          <h3 class="mb-3 font-display text-lg">Recent GitHub Actions Deploys</h3>
          ${(g.runs || []).length ? `<ul class="divide-y divide-line">${g.runs.map((r) => `
            <li class="flex items-center gap-3 py-2.5 text-sm">
              <span class="chip ${r.conclusion === 'success' ? 'bg-success/15 text-success' : r.conclusion === 'failure' ? 'bg-danger/15 text-danger' : 'bg-accent/15 text-accent-ink'}">${esc(r.conclusion || r.status)}</span>
              <a class="min-w-0 flex-1 truncate font-medium hover:text-primary" href="${esc(r.url)}" target="_blank" rel="noopener">${esc(r.name)}</a>
              <span class="font-mono text-xs text-muted">${esc(r.sha)}</span>
              <span class="text-xs text-muted">${fmtTimeAgo(r.created_at)}</span>
            </li>`).join('')}</ul>` : '<p class="text-sm text-muted">No workflow runs found.</p>'}
        </section>

        <section class="card p-5">
          <h3 class="mb-3 font-display text-lg">Recent Commits on main</h3>
          ${(g.commits || []).length ? `<ul class="divide-y divide-line">${g.commits.map((c) => `
            <li class="flex items-center gap-3 py-2.5 text-sm">
              <a class="font-mono text-xs text-primary underline" href="${esc(c.url)}" target="_blank" rel="noopener">${esc(c.sha)}</a>
              <span class="min-w-0 flex-1 truncate">${esc(c.message)}</span>
              <span class="text-xs text-muted">${fmtTimeAgo(c.date)}</span>
            </li>`).join('')}</ul>` : '<p class="text-sm text-muted">No commits found.</p>'}
        </section>
      </div>`;

    qs('#gh-redeploy', body).onclick = async (e) => {
      e.target.disabled = true;
      try {
        await callFn('admin-github', { action: 'redeploy' });
        toast('GitHub Pages redeploy triggered! Refresh in ~30 seconds.');
      } catch (err) { toast(err.message, 'error'); }
      e.target.disabled = false;
    };

    qs('#gh-pub-form', body).onsubmit = async (e) => {
      e.preventDefault();
      const file = qs('#gp-file', body).files[0];
      if (!file) return;
      const btn = qs('button[type=submit]', e.target);
      btn.disabled = true;
      try {
        const bytes = new Uint8Array(await file.arrayBuffer());
        let bin = '';
        for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
        const html_base64 = btoa(bin);
        await callFn('admin-github', {
          action: 'publish_test',
          title: qs('#gp-title', body).value.trim(),
          skill: qs('#gp-skill', body).value,
          duration_minutes: Number(qs('#gp-min', body).value) || 20,
          html_base64,
        });
        toast('Published to GitHub & added to Test Library! Deploying now…');
        e.target.reset();
        await renderGitHub(true);
      } catch (err) { toast(err.message, 'error'); btn.disabled = false; }
    };
  }

  await renderTab(true);
  return () => { unsubPresence(); };
}
