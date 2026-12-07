import { supabase } from '../lib/supabaseClient.js';
import { esc, qs, qsa, loading, pageHeader, errorCard, emptyCard, toast } from '../lib/ui.js';
import { icon } from '../lib/icons.js';
import { avatarHtml } from '../lib/profile-utils.js';

function fmtTime(iso) {
  if (!iso) return '';
  const d = new Date(iso);
  return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

export async function messagesView(root, { profile }) {
  loading(root, 'messages');
  const isStaff = profile.role === 'teacher' || profile.role === 'admin';

  async function loadContacts() {
    const q = isStaff
      ? supabase.from('profiles').select('id,full_name,role,target_band,avatar_url').eq('role', 'student').order('full_name')
      : supabase.from('profiles').select('id,full_name,role,avatar_url').in('role', ['teacher', 'admin']).order('full_name');
    const res = await q;
    if (res.error && /avatar_url/i.test(res.error.message || '')) {
      return isStaff
        ? supabase.from('profiles').select('id,full_name,role,target_band').eq('role', 'student').order('full_name')
        : supabase.from('profiles').select('id,full_name,role').in('role', ['teacher', 'admin']).order('full_name');
    }
    return res;
  }

  const [cRes, mRes] = await Promise.all([
    loadContacts(),
    supabase.from('messages')
      .select('id,sender_id,recipient_id,body,is_read,created_at')
      .or(`sender_id.eq.${profile.id},recipient_id.eq.${profile.id}`)
      .order('created_at', { ascending: true }),
  ]);

  if (cRes.error || mRes.error) { root.innerHTML = errorCard(cRes.error || mRes.error); return; }

  const contacts = (cRes.data || []).filter((c) => c.id !== profile.id);
  let messages = mRes.data || [];
  let activeId = contacts[0]?.id || null;
  let mobileChatOpen = !isStaff && contacts.length === 1;

  async function markThreadRead(partnerId) {
    const unreadIds = messages
      .filter((m) => m.sender_id === partnerId && m.recipient_id === profile.id && !m.is_read)
      .map((m) => m.id);
    if (!unreadIds.length) return;
    messages.forEach((m) => { if (unreadIds.includes(m.id)) m.is_read = true; });
    const nowIso = new Date().toISOString();
    const { error } = await supabase.from('messages').update({ is_read: true, read_at: nowIso }).in('id', unreadIds);
    if (error && /read_at/i.test(error.message || '')) {
      await supabase.from('messages').update({ is_read: true }).in('id', unreadIds);
    }
    window.dispatchEvent(new CustomEvent('bp:messages-read'));
  }

  function draw() {
    const activeContact = contacts.find((c) => c.id === activeId) || null;
    const thread = activeId
      ? messages.filter((m) =>
          (m.sender_id === profile.id && m.recipient_id === activeId) ||
          (m.sender_id === activeId && m.recipient_id === profile.id)
        )
      : [];

    const unreadBy = (cid) => messages.filter((m) => m.sender_id === cid && m.recipient_id === profile.id && !m.is_read).length;
    const lastWith = (cid) => {
      const list = messages.filter((m) => m.sender_id === cid || m.recipient_id === cid);
      return list.length ? list[list.length - 1] : null;
    };

    root.innerHTML = `
      <div class="mx-auto max-w-5xl space-y-5">
        ${pageHeader('Messages', isStaff ? 'Direct messages with your students. Unread messages appear on their header Messages badge.' : 'Message your IELTS instructor directly for help, feedback, or questions.')}

        ${!contacts.length ? emptyCard(isStaff ? 'No students registered yet.' : 'No instructor profile found yet.') : `
        <div class="bp-enter grid grid-cols-1 gap-4 lg:grid-cols-12">
          <!-- Contact List -->
          <aside class="${mobileChatOpen ? 'hidden lg:block' : 'block'} neu-raised rounded-[24px] p-4 lg:col-span-4">
            <p class="mb-3 px-1 font-mono text-[11px] font-bold uppercase tracking-wider text-[var(--bp-ink-muted)]">
              ${isStaff ? `Students (${contacts.length})` : 'Your Instructor'}
            </p>
            <ul class="space-y-2">
              ${contacts.map((c) => {
                const u = unreadBy(c.id);
                const last = lastWith(c.id);
                const active = c.id === activeId;
                return `
                  <li>
                    <button type="button" data-contact="${c.id}"
                      class="${active ? 'neu-pressed' : 'neu-raised-sm'} flex w-full items-center justify-between gap-3 rounded-2xl p-3 text-left transition-transform duration-150 active:scale-[0.98] cursor-pointer">
                      <div class="flex min-w-0 flex-1 items-center gap-2.5">
                        ${avatarHtml(c, 'h-9 w-9', 'text-xs')}
                        <div class="min-w-0 flex-1">
                          <p class="truncate text-sm font-bold text-[var(--bp-ink-primary)]">${esc(c.full_name || 'User')}</p>
                          <p class="mt-0.5 truncate text-xs text-[var(--bp-ink-muted)]">${last ? esc(last.body) : 'Start a conversation'}</p>
                        </div>
                      </div>
                      ${u ? `<span class="chip neu-lime-pill shrink-0 font-mono text-[10px]">${u}</span>` : ''}
                    </button>
                  </li>`;
              }).join('')}
            </ul>
          </aside>

          <!-- Chat Thread -->
          <section class="${mobileChatOpen ? 'flex' : 'hidden lg:flex'} neu-raised min-h-[460px] flex-col justify-between rounded-[24px] p-4 sm:p-5 lg:col-span-8">
            ${activeContact ? `
              <!-- Chat Header -->
              <div class="flex items-center justify-between gap-3 border-b border-[var(--bp-border)] pb-3">
                <div class="flex items-center gap-2.5">
                  <button type="button" id="msg-back" class="neu-raised-sm grid h-9 w-9 place-items-center rounded-xl text-[var(--bp-ink-primary)] lg:hidden cursor-pointer" aria-label="Back to contacts">
                    ${icon('arrowLeft', 'h-4 w-4')}
                  </button>
                  ${avatarHtml(activeContact, 'h-10 w-10', 'text-xs')}
                  <div>
                    <h2 class="font-display text-lg font-bold uppercase text-[var(--bp-ink-primary)]">${esc(activeContact.full_name || 'User')}</h2>
                    <p class="font-mono text-[10px] uppercase tracking-wider text-[var(--bp-ink-muted)]">${esc(activeContact.role)}</p>
                  </div>
                </div>
              </div>

              <!-- Messages Feed -->
              <div id="msg-feed" class="my-4 flex max-h-[380px] flex-1 flex-col gap-2.5 overflow-y-auto pr-1">
                ${thread.length ? thread.map((m) => {
                  const mine = m.sender_id === profile.id;
                  return `
                    <div class="flex ${mine ? 'justify-end' : 'justify-start'}">
                      <div class="${mine ? 'neu-lime-pill' : 'neu-inset-sm text-[var(--bp-ink-primary)]'} max-w-[82%] rounded-2xl px-3.5 py-2.5 text-sm leading-relaxed">
                        <p class="whitespace-pre-wrap break-words">${esc(m.body)}</p>
                        <p class="mt-1 text-right font-mono text-[10px] opacity-70">${fmtTime(m.created_at)}</p>
                      </div>
                    </div>`;
                }).join('') : `<p class="my-auto text-center text-xs text-[var(--bp-ink-muted)]">No messages yet. Say hello!</p>`}
              </div>

              <!-- Composer -->
              <form id="msg-form" class="flex items-end gap-2 border-t border-[var(--bp-border)] pt-3">
                <textarea id="msg-input" rows="1" class="input min-h-[44px] flex-1 resize-none py-2.5 text-sm" placeholder="Write a message…" maxlength="4000" required></textarea>
                <button type="submit" id="msg-send" class="btn btn-primary h-11 shrink-0 px-4 text-xs">
                  ${icon('send', 'h-4 w-4')}<span class="hidden sm:inline">Send</span>
                </button>
              </form>
            ` : `<p class="my-auto text-center text-xs text-[var(--bp-ink-muted)]">Select a conversation to start messaging.</p>`}
          </section>
        </div>`}
      </div>`;

    const feed = qs('#msg-feed', root);
    if (feed) feed.scrollTop = feed.scrollHeight;

    qsa('[data-contact]', root).forEach((b) => {
      b.onclick = async () => {
        activeId = b.dataset.contact;
        mobileChatOpen = true;
        await markThreadRead(activeId);
        draw();
      };
    });

    qs('#msg-back', root)?.addEventListener('click', () => {
      mobileChatOpen = false;
      draw();
    });

    const input = qs('#msg-input', root);
    if (input) {
      input.onkeydown = (e) => {
        if (e.key === 'Enter' && !e.shiftKey) {
          e.preventDefault();
          qs('#msg-form', root)?.requestSubmit();
        }
      };
    }

    qs('#msg-form', root)?.addEventListener('submit', async (e) => {
      e.preventDefault();
      if (!activeId) return;
      const text = input.value.trim();
      if (!text) return;
      const sendBtn = qs('#msg-send', root);
      sendBtn.disabled = true;
      const { data, error } = await supabase
        .from('messages')
        .insert({ sender_id: profile.id, recipient_id: activeId, body: text })
        .select('id,sender_id,recipient_id,body,is_read,created_at')
        .single();
      sendBtn.disabled = false;
      if (error) return toast(error.message, 'error');
      if (data && !messages.some((x) => x.id === data.id)) messages.push(data);
      draw();
      qs('#msg-input', root)?.focus();
    });
  }

  if (activeId) await markThreadRead(activeId);
  draw();

  // Live incoming message updates via Supabase Realtime
  const channel = supabase
    .channel(`bp-msgs-${profile.id}`)
    .on(
      'postgres_changes',
      { event: 'INSERT', schema: 'public', table: 'messages', filter: `recipient_id=eq.${profile.id}` },
      async (payload) => {
        const m = payload.new;
        if (!m || messages.some((x) => x.id === m.id)) return;
        messages.push(m);
        if (m.sender_id === activeId) await markThreadRead(activeId);
        draw();
      }
    )
    .subscribe();

  return () => {
    try { supabase.removeChannel(channel); } catch { /* ignore */ }
  };
}
