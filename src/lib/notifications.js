import { supabase } from './supabaseClient.js';
import { esc, qs, qsa, toast } from './ui.js';
import { icon } from './icons.js';

function timeAgo(iso) {
  if (!iso) return '';
  const sec = Math.max(0, Math.floor((Date.now() - new Date(iso).getTime()) / 1000));
  if (sec < 60) return 'just now';
  const min = Math.floor(sec / 60);
  if (min < 60) return `${min}m ago`;
  const hr = Math.floor(min / 60);
  if (hr < 24) return `${hr}h ago`;
  return `${Math.floor(hr / 24)}d ago`;
}

function kindIcon(kind) {
  if (kind === 'assignment') return icon('grading', 'h-4 w-4 text-[var(--bp-lime-start)]');
  if (kind === 'message') return icon('feedback', 'h-4 w-4 text-[var(--bp-lime-start)]');
  if (kind === 'news') return icon('megaphone', 'h-4 w-4 text-[var(--bp-amber)]');
  return icon('bell', 'h-4 w-4 text-[var(--bp-ink-secondary)]');
}

export function notificationBellHtml() {
  return `
    <div class="relative" id="bp-notif-wrap">
      <button type="button" id="bp-notif-btn"
        class="neu-raised-sm relative inline-flex h-10 w-10 items-center justify-center rounded-2xl text-[var(--bp-ink-primary)] transition-transform duration-150 active:scale-[0.98] cursor-pointer"
        aria-haspopup="true" aria-expanded="false" title="Notifications">
        ${icon('bell', 'h-4 w-4')}
        <span id="bp-notif-badge" class="hidden absolute -right-1 -top-1 min-w-[18px] rounded-full bg-[var(--bp-danger)] px-1 text-center font-mono text-[10px] font-bold leading-[18px] text-white">0</span>
      </button>
      <div id="bp-notif-pop"
        class="neu-raised hidden absolute right-0 top-12 z-40 w-80 max-w-[calc(100vw-1.5rem)] overflow-hidden rounded-[22px] p-4 sm:w-96"
        role="dialog" aria-label="Notifications">
        <div id="bp-notif-body" class="space-y-3">
          <p class="py-4 text-center text-xs text-[var(--bp-ink-muted)]">Loading notifications…</p>
        </div>
      </div>
    </div>`;
}

export function initNotificationCenter(profile) {
  const wrap = qs('#bp-notif-wrap');
  const btn = qs('#bp-notif-btn');
  const pop = qs('#bp-notif-pop');
  const body = qs('#bp-notif-body');
  const badge = qs('#bp-notif-badge');
  if (!wrap || !btn || !pop || !body) return () => {};

  const isStaff = profile.role === 'teacher' || profile.role === 'admin';
  let items = [];
  let showNewsForm = false;

  const updateBadge = () => {
    const unread = items.filter((x) => !x.is_read).length;
    if (!badge) return;
    if (unread > 0) {
      badge.textContent = unread > 9 ? '9+' : String(unread);
      badge.classList.remove('hidden');
    } else {
      badge.classList.add('hidden');
    }
  };

  const render = () => {
    updateBadge();
    const unread = items.filter((x) => !x.is_read).length;
    const canWebNotif = 'Notification' in window && Notification.permission === 'default';

    body.innerHTML = `
      <div class="flex items-center justify-between gap-2 border-b border-[var(--bp-border)] pb-2.5">
        <div class="flex items-center gap-2">
          <h3 class="font-display text-base font-bold uppercase tracking-wide text-[var(--bp-ink-primary)]">Notifications</h3>
          ${unread ? `<span class="chip neu-lime-pill font-mono text-[10px]">${unread} new</span>` : ''}
        </div>
        <div class="flex items-center gap-1.5">
          ${isStaff ? `<button type="button" id="bp-news-toggle" class="neu-raised-sm rounded-xl px-2 py-1 text-[11px] font-semibold text-[var(--bp-lime-start)] cursor-pointer">${showNewsForm ? 'Close' : '+ News'}</button>` : ''}
          ${unread ? `<button type="button" id="bp-notif-readall" class="text-[11px] font-semibold text-[var(--bp-ink-secondary)] hover:text-[var(--bp-ink-primary)] cursor-pointer">Mark read</button>` : ''}
        </div>
      </div>

      ${canWebNotif ? `
        <div class="neu-inset-sm flex items-center justify-between gap-2 rounded-xl px-3 py-2 text-[11px]">
          <span class="text-[var(--bp-ink-secondary)]">Enable device alerts for new tasks &amp; messages</span>
          <button type="button" id="bp-enable-push" class="neu-raised-sm shrink-0 rounded-lg px-2 py-1 font-bold text-[var(--bp-lime-start)] cursor-pointer">Allow</button>
        </div>` : ''}

      ${isStaff && showNewsForm ? `
        <form id="bp-news-form" class="neu-inset space-y-2 rounded-2xl p-3">
          <p class="font-mono text-[10px] font-bold uppercase tracking-wider text-[var(--bp-ink-muted)]">Broadcast News to All Students</p>
          <input id="bp-news-title" class="input py-1.5 text-xs" placeholder="Headline (e.g. New Mock Test Uploaded!)" required>
          <textarea id="bp-news-body" class="input py-1.5 text-xs" rows="2" placeholder="Short details…"></textarea>
          <button type="submit" class="btn btn-primary w-full py-1.5 text-xs">Send to All Students</button>
        </form>` : ''}

      <div class="max-h-80 space-y-2 overflow-y-auto pr-0.5">
        ${items.length ? items.map((n) => `
          <a href="${esc(n.link || '#/student/dashboard')}" data-notif-id="${n.id}"
            class="${n.is_read ? 'neu-inset-sm opacity-75' : 'neu-raised-sm'} flex items-start gap-2.5 rounded-2xl p-3 transition-transform duration-150 active:scale-[0.99]">
            <span class="mt-0.5 shrink-0">${kindIcon(n.kind)}</span>
            <div class="min-w-0 flex-1">
              <div class="flex items-start justify-between gap-2">
                <p class="text-xs font-bold text-[var(--bp-ink-primary)]">${esc(n.title)}</p>
                ${!n.is_read ? '<span class="mt-1 h-2 w-2 shrink-0 rounded-full bg-[var(--bp-lime-start)]"></span>' : ''}
              </div>
              ${n.body ? `<p class="mt-0.5 line-clamp-2 text-[11px] text-[var(--bp-ink-secondary)]">${esc(n.body)}</p>` : ''}
              <p class="mt-1 font-mono text-[10px] text-[var(--bp-ink-muted)]">${timeAgo(n.created_at)}</p>
            </div>
          </a>`).join('')
          : `<p class="py-6 text-center text-xs text-[var(--bp-ink-muted)]">You're all caught up! New assignments, messages, and platform news will appear here.</p>`}
      </div>

      <div class="flex items-center justify-between border-t border-[var(--bp-border)] pt-2.5 text-xs">
        <a href="#${isStaff ? '/teacher/messages' : '/student/messages'}" id="bp-notif-msg-link" class="font-semibold text-[var(--bp-lime-start)] hover:underline">Open Messages →</a>
      </div>`;

    qs('#bp-news-toggle', body)?.addEventListener('click', () => { showNewsForm = !showNewsForm; render(); });
    qs('#bp-enable-push', body)?.addEventListener('click', async () => {
      try {
        const res = await Notification.requestPermission();
        if (res === 'granted') toast('Device notifications enabled!');
        render();
      } catch { /* ignore */ }
    });
    qs('#bp-notif-readall', body)?.addEventListener('click', async () => {
      items.forEach((x) => { x.is_read = true; });
      render();
      await supabase.from('notifications').update({ is_read: true }).eq('user_id', profile.id).eq('is_read', false);
    });
    qs('#bp-news-form', body)?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const title = qs('#bp-news-title', body).value.trim();
      const msgBody = qs('#bp-news-body', body).value.trim();
      if (!title) return;
      const { data: students, error: sErr } = await supabase.from('profiles').select('id').eq('role', 'student');
      if (sErr) return toast(sErr.message, 'error');
      if (!students?.length) return toast('No students found to notify.', 'error');
      const rows = students.map((s) => ({
        user_id: s.id,
        kind: 'news',
        title,
        body: msgBody || null,
        link: '#/student/dashboard',
      }));
      const { error } = await supabase.from('notifications').insert(rows);
      if (error) return toast(error.message, 'error');
      showNewsForm = false;
      toast(`News sent to ${rows.length} student${rows.length === 1 ? '' : 's'}!`);
      render();
    });
    qsa('[data-notif-id]', body).forEach((a) => {
      a.onclick = () => {
        const id = a.dataset.notifId;
        const item = items.find((x) => x.id === id);
        if (item && !item.is_read) {
          item.is_read = true;
          updateBadge();
          supabase.from('notifications').update({ is_read: true }).eq('id', id);
        }
        pop.classList.add('hidden');
        btn.setAttribute('aria-expanded', 'false');
      };
    });
    qs('#bp-notif-msg-link', body)?.addEventListener('click', () => {
      pop.classList.add('hidden');
      btn.setAttribute('aria-expanded', 'false');
    });
  };

  async function fetchNotifications() {
    const { data, error } = await supabase
      .from('notifications')
      .select('id,kind,title,body,link,is_read,created_at')
      .eq('user_id', profile.id)
      .order('created_at', { ascending: false })
      .limit(25);
    if (!error && data) {
      items = data;
      render();
    }
  }

  btn.onclick = (e) => {
    e.stopPropagation();
    const isHidden = pop.classList.toggle('hidden');
    btn.setAttribute('aria-expanded', String(!isHidden));
    if (!isHidden) fetchNotifications();
  };

  const onDocClick = (e) => {
    if (!wrap.contains(e.target) && !pop.classList.contains('hidden')) {
      pop.classList.add('hidden');
      btn.setAttribute('aria-expanded', 'false');
    }
  };
  const onDocKey = (e) => {
    if (e.key === 'Escape' && !pop.classList.contains('hidden')) {
      pop.classList.add('hidden');
      btn.setAttribute('aria-expanded', 'false');
    }
  };
  document.addEventListener('click', onDocClick);
  document.addEventListener('keydown', onDocKey);

  // Realtime subscription for instant new assignments, messages, and news
  const channel = supabase
    .channel(`bp-notifs-${profile.id}`)
    .on(
      'postgres_changes',
      { event: 'INSERT', schema: 'public', table: 'notifications', filter: `user_id=eq.${profile.id}` },
      (payload) => {
        const n = payload.new;
        if (!n) return;
        items = [n, ...items.filter((x) => x.id !== n.id)].slice(0, 25);
        render();
        toast(n.title);
        if ('Notification' in window && Notification.permission === 'granted') {
          try { new Notification(n.title, { body: n.body || 'Open BandPilot to view', icon: './brand/logo-dark.jpg' }); } catch { /* ignore */ }
        }
      }
    )
    .subscribe();

  fetchNotifications();

  return () => {
    document.removeEventListener('click', onDocClick);
    document.removeEventListener('keydown', onDocKey);
    try { supabase.removeChannel(channel); } catch { /* ignore */ }
  };
}
