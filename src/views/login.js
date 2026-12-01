import { supabase } from '../lib/supabaseClient.js';
import { esc, qs, nav } from '../lib/ui.js';
import { logActivity } from '../lib/presence.js';

export async function loginView(root) {
  let mode = 'in';
  let allowSignup = true;
  try {
    const { data } = await supabase.from('platform_settings').select('allow_public_signup').eq('id', 1).maybeSingle();
    if (data && data.allow_public_signup === false) allowSignup = false;
  } catch { /* fallback to default */ }

  const draw = (msg = '', kind = 'error') => {
    if (!allowSignup) mode = 'in';
    root.innerHTML = `
    <div class="mx-auto grid min-h-screen max-w-5xl items-center gap-10 px-6 py-10 md:grid-cols-2">
      <div>
        <p class="text-sm font-medium text-primary">IELTS Practice Hub</p>
        <h1 class="mt-2 font-display text-4xl leading-tight">Practise the way the real test feels.</h1>
        <p class="mt-4 max-w-md text-muted">Computer-delivered IELTS practice for all four skills, with your teacher's feedback and your progress in one place.</p>
      </div>
      <form id="f" class="card p-6" novalidate>
        <h2 class="font-display text-2xl">${mode === 'in' ? 'Sign in' : 'Create student account'}</h2>
        ${mode === 'up' ? `<div class="mt-5"><label class="label" for="name">Full name</label><input id="name" class="input" autocomplete="name" required></div>` : ''}
        <div class="mt-4"><label class="label" for="email">Email</label><input id="email" type="email" class="input" autocomplete="email" required></div>
        <div class="mt-4"><label class="label" for="pw">Password</label><input id="pw" type="password" class="input" autocomplete="${mode === 'in' ? 'current-password' : 'new-password'}" minlength="6" required></div>
        <p id="msg" class="mt-4 min-h-[1.25rem] text-sm ${kind === 'error' ? 'text-danger' : 'text-success'}" role="alert">${esc(msg)}</p>
        <button class="btn btn-primary mt-2 w-full" type="submit">${mode === 'in' ? 'Sign in' : 'Create account'}</button>
        ${allowSignup ? `<button class="btn btn-quiet mt-3 w-full" type="button" id="toggle">${mode === 'in' ? 'New student? Create an account' : 'Have an account? Sign in'}</button>`
          : `<p class="mt-3 text-center text-xs text-muted">Public registration is closed. Ask your teacher for an account.</p>`}
      </form>
    </div>`;
    const tog = qs('#toggle', root);
    if (tog) tog.onclick = () => { mode = mode === 'in' ? 'up' : 'in'; draw(); };
    qs('#f', root).onsubmit = async (e) => {
      e.preventDefault();
      const email = qs('#email', root).value.trim();
      const password = qs('#pw', root).value;
      const name = qs('#name', root)?.value.trim();
      const btn = qs('button[type=submit]', root);
      if (!email || password.length < 6 || (mode === 'up' && !name)) { qs('#msg', root).textContent = 'Fill in every field (password: 6+ characters).'; return; }
      btn.disabled = true;
      if (mode === 'in') {
        const { error } = await supabase.auth.signInWithPassword({ email, password });
        if (error) { btn.disabled = false; return draw(error.message); }
        await logActivity('login', { email });
        nav('/');
      } else {
        const { data, error } = await supabase.auth.signUp({ email, password, options: { data: { full_name: name } } });
        if (error) { btn.disabled = false; return draw(error.message); }
        if (data.session) { await logActivity('login', { email, signup: true }); nav('/'); }
        else { mode = 'in'; draw('Account created. Check your email to confirm it, then sign in.', 'ok'); }
      }
    };
  };
  draw();
}
