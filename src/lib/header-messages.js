import { supabase } from './supabaseClient.js';
import { qs, toast } from './ui.js';
import { icon } from './icons.js';

export function messagesButtonHtml(portal = 'student') {
  const href = portal === 'student' ? '#/student/messages' : '#/teacher/messages';
  return `
    <a href="${href}" id="bp-msg-btn"
      class="bp-nav-icon-btn neu-raised-sm relative inline-flex h-10 w-10 items-center justify-center rounded-2xl text-[var(--bp-ink-primary)] transition-transform duration-150 active:scale-[0.98]"
      title="Messages" aria-label="Messages">
      ${icon('feedback', 'h-4 w-4')}
      <span id="bp-msg-badge"
        class="hidden absolute -right-1 -top-1 min-w-[18px] rounded-full bg-[var(--bp-lime-start)] px-1 text-center font-mono text-[10px] font-bold leading-[18px] text-[#0f172a] shadow-sm ring-2 ring-[var(--bp-surface)]">0</span>
    </a>`;
}

export function initHeaderMessages(profile) {
  const badge = qs('#bp-msg-badge');
  if (!badge || !profile?.id) return () => {};

  let unreadCount = 0;

  const paintBadge = () => {
    if (unreadCount > 0) {
      badge.textContent = unreadCount > 9 ? '9+' : String(unreadCount);
      badge.classList.remove('hidden');
    } else {
      badge.classList.add('hidden');
    }
  };

  async function refreshUnreadCount() {
    try {
      const { count, error } = await supabase
        .from('messages')
        .select('id', { count: 'exact', head: true })
        .eq('recipient_id', profile.id)
        .eq('is_read', false);
      if (!error && typeof count === 'number') {
        unreadCount = count;
        paintBadge();
      }
    } catch { /* ignore */ }
  }

  const onReadSync = () => { refreshUnreadCount(); };
  window.addEventListener('bp:messages-read', onReadSync);

  const channel = supabase
    .channel(`bp-header-msgs-${profile.id}`)
    .on(
      'postgres_changes',
      { event: 'INSERT', schema: 'public', table: 'messages', filter: `recipient_id=eq.${profile.id}` },
      (payload) => {
        const msg = payload.new;
        if (!msg) return;
        const onMessagesRoute = location.hash.includes('/messages');
        if (!onMessagesRoute) {
          unreadCount += 1;
          paintBadge();
          toast('New direct message received');
        } else {
          refreshUnreadCount();
        }
      }
    )
    .on(
      'postgres_changes',
      { event: 'UPDATE', schema: 'public', table: 'messages', filter: `recipient_id=eq.${profile.id}` },
      () => {
        refreshUnreadCount();
      }
    )
    .subscribe();

  refreshUnreadCount();

  return () => {
    window.removeEventListener('bp:messages-read', onReadSync);
    try { supabase.removeChannel(channel); } catch { /* ignore */ }
  };
}
