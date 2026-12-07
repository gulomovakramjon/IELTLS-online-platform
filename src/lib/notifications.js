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
  if (kind === 'news') return icon('megaphone', 'h-4 w-4 text-[var(--bp-amber)]');
  return icon('bell', 'h-4 w-4 text-[var(--bp-ink-secondary)]');
}

export function notificationBellHtml() {
  return `
    <div class="relative" id="bp-notif-wrap">
      <button type="button" id="bp-notif-btn"
        class="bp-nav-icon-btn neu-raised-sm relative inline-flex h-10 w-10 items-center justify-center rounded-2xl text-[var(--bp-ink-primary)] transition-transform duration-150 active:scale-[0.98] cursor-pointer"
        aria-haspopup="dialog" aria-expanded="false" aria-label="Notifications" title="Notifications">
        ${icon('bell', 'h-4 w-4')}
        <span id="bp-notif-badge"
          class="hidden absolute -right-1 -top-1 min-w-[18px] rounded-full bg-[var(--bp-danger)] px-1 text-center font-mono text-[10px] font-bold leading-[18px] text-white shadow-sm ring-2 ring-[var(--bp-surface)]">0</span>
      </button>
    </div>`;
}

export function initNotificationCenter(profile) {
  const btn = qs('#bp-notif-btn');
  const badge = qs('#bp-notif-badge');
  if (!btn || !profile?.id) return () => {};

  // Clean up any stale portal nodes before mounting fresh ones on document.body
  document.getElementById('bp-notif-backdrop')?.remove();
  document.getElementById('bp-notif-pop')?.remove();

  // Backdrop overlay for Mobile Bottom Sheet (< 768px)
  const backdrop = document.createElement('div');
  backdrop.id = 'bp-notif-backdrop';
  backdrop.className = 'hidden fixed inset-0 z-[65] bg-black/45 backdrop-blur-[2px] md:hidden';
  document.body.appendChild(backdrop);

  // Notification panel mounted directly on document.body so fixed positioning is never trapped by header backdrop-filter
  const pop = document.createElement('div');
  pop.id = 'bp-notif-pop';
  pop.setAttribute('role', 'dialog');
  pop.setAttribute('aria-modal', 'true');
  pop.setAttribute('aria-label', 'Notifications');
  pop.className = 'hidden fixed inset-x-0 bottom-0 z-[70] flex max-h-[82vh] flex-col overflow-hidden rounded-t-3xl border-t border-[var(--bp-border)] bg-[var(--bp-surface)] shadow-2xl md:inset-x-auto md:bottom-auto md:w-96 md:max-h-[75vh] md:rounded-[22px] md:border';
  pop.innerHTML = `<div id="bp-notif-body" class="flex min-h-0 flex-1 flex-col"></div>`;
  document.body.appendChild(pop);

  const body = qs('#bp-notif-body', pop);
  const isStaff = profile.role === 'teacher' || profile.role === 'admin';
  const isMobileViewport = () => window.innerWidth < 768;

  let items = [];
  let isOpen = false;
  let showNewsForm = false;
  let newlyOpenedIds = new Set();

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

  const positionDesktopPopover = () => {
    if (isMobileViewport()) {
      pop.style.top = '';
      pop.style.right = '';
      pop.style.left = '';
      return;
    }
    const rect = btn.getBoundingClientRect();
    const rightGap = Math.max(12, window.innerWidth - rect.right);
    pop.style.top = `${Math.round(rect.bottom + 8)}px`;
    pop.style.right = `${Math.round(rightGap)}px`;
    pop.style.left = 'auto';
  };

  async function persistMarkAllRead() {
    const nowIso = new Date().toISOString();
    const { error } = await supabase
      .from('notifications')
      .update({ is_read: true, read_at: nowIso })
      .eq('user_id', profile.id)
      .eq('is_read', false);
    if (error && /read_at/i.test(error.message || '')) {
      await supabase
        .from('notifications')
        .update({ is_read: true })
        .eq('user_id', profile.id)
        .eq('is_read', false);
    }
  }

  function markCurrentUnreadOnOpen() {
    const unreadItems = items.filter((x) => !x.is_read);
    if (!unreadItems.length) return;
    unreadItems.forEach((x) => {
      newlyOpenedIds.add(x.id);
      x.is_read = true;
    });
    updateBadge();
    persistMarkAllRead();
  }

  const closePanel = () => {
    if (!isOpen) return;
    isOpen = false;
    newlyOpenedIds.clear();
    pop.classList.add('hidden');
    backdrop.classList.add('hidden');
    btn.setAttribute('aria-expanded', 'false');
    document.body.style.overflow = '';
  };

  const openPanel = async () => {
    isOpen = true;
    positionDesktopPopover();
    pop.classList.remove('hidden');
    if (isMobileViewport()) {
      backdrop.classList.remove('hidden');
      document.body.style.overflow = 'hidden';
    }
    btn.setAttribute('aria-expanded', 'true');

    // Optimistically clear badge immediately while preserving highlight on newly opened items
    markCurrentUnreadOnOpen();
    render();

    // Sync latest notifications from Supabase and mark any freshly fetched unread rows as read too
    await fetchNotifications({ autoMarkIfOpen: true });
  };

  const render = () => {
    updateBadge();
    const canWebNotif = 'Notification' in window && Notification.permission === 'default';

    body.innerHTML = `
      <!-- Mobile Drag Handle -->
      <div class="flex justify-center pt-2.5 pb-1 md:hidden">
        <span class="h-1.5 w-10 rounded-full bg-[var(--bp-border)]"></span>
      </div>

      <!-- Sticky Header -->
      <div class="sticky top-0 z-10 flex shrink-0 items-center justify-between gap-2 border-b border-[var(--bp-border)] bg-[var(--bp-surface)] px-4 py-3">
        <div class="flex items-center gap-2">
          <h3 class="font-display text-base font-bold uppercase tracking-wide text-[var(--bp-ink-primary)]">Notifications</h3>
          ${newlyOpenedIds.size ? `<span class="chip neu-lime-pill font-mono text-[10px]">${newlyOpenedIds.size} new</span>` : ''}
        </div>
        <div class="flex items-center gap-1.5">
          ${isStaff ? `<button type="button" id="bp-news-toggle" class="neu-raised-sm rounded-xl px-2.5 py-1 text-[11px] font-semibold text-[var(--bp-lime-start)] cursor-pointer">${showNewsForm ? 'Cancel' : '+ News'}</button>` : ''}
          <button type="button" id="bp-notif-close" class="neu-raised-sm grid h-8 w-8 place-items-center rounded-xl text-[var(--bp-ink-secondary)] hover:text-[var(--bp-ink-primary)] cursor-pointer" aria-label="Close notifications">
            ${icon('x', 'h-4 w-4')}
          </button>
        </div>
      </div>

      <!-- Scrollable Content -->
      <div class="min-h-0 flex-1 space-y-3 overflow-y-auto overscroll-contain p-4">
        ${canWebNotif ? `
          <div class="neu-inset-sm flex items-center justify-between gap-2 rounded-xl px-3 py-2 text-[11px]">
            <span class="text-[var(--bp-ink-secondary)]">Enable device alerts for new tasks &amp; news</span>
            <button type="button" id="bp-enable-push" class="neu-raised-sm shrink-0 rounded-lg px-2 py-1 font-bold text-[var(--bp-lime-start)] cursor-pointer">Allow</button>
          </div>` : ''}

        ${isStaff && showNewsForm ? `
          <form id="bp-news-form" class="neu-inset space-y-2 rounded-2xl p-3">
            <p class="font-mono text-[10px] font-bold uppercase tracking-wider text-[var(--bp-ink-muted)]">Broadcast News to All Students</p>
            <input id="bp-news-title" class="input py-1.5 text-xs" placeholder="Headline (e.g. New Mock Test Uploaded!)" required>
            <textarea id="bp-news-body" class="input py-1.5 text-xs" rows="2" placeholder="Short details…"></textarea>
            <button type="submit" class="btn btn-primary w-full py-1.5 text-xs">Send to All Students</button>
          </form>` : ''}

        <div class="space-y-2">
          ${items.length ? items.map((n) => {
            const isFresh = newlyOpenedIds.has(n.id);
            return `
              <a href="${esc(n.link || '#/student/dashboard')}" data-notif-id="${n.id}"
                class="${isFresh ? 'neu-raised-sm border-l-4 border-[var(--bp-lime-start)]' : 'neu-inset-sm opacity-85'} flex items-start gap-2.5 rounded-2xl p-3 transition-transform duration-150 active:scale-[0.99]">
                <span class="mt-0.5 shrink-0">${kindIcon(n.kind)}</span>
                <div class="min-w-0 flex-1">
                  <div class="flex items-start justify-between gap-2">
                    <p class="text-xs font-bold text-[var(--bp-ink-primary)]">${esc(n.title)}</p>
                    ${isFresh ? '<span class="mt-1 h-2 w-2 shrink-0 rounded-full bg-[var(--bp-lime-start)]"></span>' : ''}
                  </div>
                  ${n.body ? `<p class="mt-0.5 line-clamp-2 text-[11px] text-[var(--bp-ink-secondary)]">${esc(n.body)}</p>` : ''}
                  <p class="mt-1 font-mono text-[10px] text-[var(--bp-ink-muted)]">${timeAgo(n.created_at)}</p>
                </div>
              </a>`;
          }).join('')
            : `<p class="py-8 text-center text-xs text-[var(--bp-ink-muted)]">You're all caught up! New assignments, deadlines, and platform announcements will appear here.</p>`}
        </div>
      </div>

      <!-- Footer -->
      <div class="pb-safe flex shrink-0 items-center justify-between border-t border-[var(--bp-border)] bg-[var(--bp-surface)] px-4 py-2.5 text-xs">
        <span class="font-mono text-[10px] text-[var(--bp-ink-muted)]">All notifications marked read</span>
        <a href="#${isStaff ? '/teacher/messages' : '/student/messages'}" id="bp-notif-msg-link" class="font-semibold text-[var(--bp-lime-start)] hover:underline">Messages →</a>
      </div>`;

    qs('#bp-notif-close', body)?.addEventListener('click', closePanel);
    qs('#bp-news-toggle', body)?.addEventListener('click', () => { showNewsForm = !showNewsForm; render(); });
    qs('#bp-enable-push', body)?.addEventListener('click', async () => {
      try {
        const res = await Notification.requestPermission();
        if (res === 'granted') toast('Device notifications enabled!');
        render();
      } catch { /* ignore */ }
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
      a.onclick = () => { closePanel(); };
    });
    qs('#bp-notif-msg-link', body)?.addEventListener('click', closePanel);
  };

  async function fetchNotifications({ autoMarkIfOpen = false } = {}) {
    const { data, error } = await supabase
      .from('notifications')
      .select('id,kind,title,body,link,is_read,created_at')
      .eq('user_id', profile.id)
      .order('created_at', { ascending: false })
      .limit(30);
    if (!error && data) {
      // Exclude message alerts from system notifications (messages have their own dedicated header button & badge)
      items = data.filter((x) => x.kind !== 'message');
      if (autoMarkIfOpen && isOpen) {
        markCurrentUnreadOnOpen();
      }
      render();
    }
  }

  btn.onclick = (e) => {
    e.stopPropagation();
    if (isOpen) closePanel();
    else openPanel();
  };

  backdrop.onclick = closePanel;

  const onDocClick = (e) => {
    if (!isOpen) return;
    if (!pop.contains(e.target) && !btn.contains(e.target)) {
      closePanel();
    }
  };
  const onDocKey = (e) => {
    if (e.key === 'Escape' && isOpen) closePanel();
  };
  const onResize = () => {
    if (!isOpen) return;
    positionDesktopPopover();
    if (isMobileViewport()) {
      backdrop.classList.remove('hidden');
      document.body.style.overflow = 'hidden';
    } else {
      backdrop.classList.add('hidden');
      document.body.style.overflow = '';
    }
  };

  document.addEventListener('click', onDocClick);
  document.addEventListener('keydown', onDocKey);
  window.addEventListener('resize', onResize, { passive: true });

  // Realtime subscription for system/task notifications (ignoring message rows)
  const channel = supabase
    .channel(`bp-notifs-${profile.id}`)
    .on(
      'postgres_changes',
      { event: 'INSERT', schema: 'public', table: 'notifications', filter: `user_id=eq.${profile.id}` },
      (payload) => {
        const n = payload.new;
        if (!n || n.kind === 'message') return;
        items = [n, ...items.filter((x) => x.id !== n.id)].slice(0, 30);
        if (isOpen) {
          markCurrentUnreadOnOpen();
        }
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
    closePanel();
    document.removeEventListener('click', onDocClick);
    document.removeEventListener('keydown', onDocKey);
    window.removeEventListener('resize', onResize);
    backdrop.remove();
    pop.remove();
    try { supabase.removeChannel(channel); } catch { /* ignore */ }
  };
}
