import { supabase } from '../lib/supabaseClient.js';
import { esc, qs, qsa, loading, pageHeader, errorCard, emptyCard, fmtDate, toast, statusChip, skillChip } from '../lib/ui.js';

let chosen = null;

export async function plannerView(root) {
  loading(root, 'table');
  const [s, t] = await Promise.all([
    supabase.from('profiles').select('id,full_name').eq('role', 'student').order('full_name'),
    supabase.from('tests').select('id,title,skill,duration_minutes').order('skill').order('title'),
  ]);
  if (s.error || t.error) { root.innerHTML = errorCard(s.error || t.error); return; }
  if (!s.data.length) { root.innerHTML = pageHeader('Assignments') + emptyCard('No students yet.'); return; }
  if (!s.data.find((x) => x.id === chosen)) chosen = s.data[0].id;

  root.innerHTML = pageHeader('Assignments', 'Assign a test or a custom study task to a student, with a due date.') + `
    <section class="card mb-8 p-5"><form id="f" class="grid gap-4 md:grid-cols-2">
      <div><label class="label" for="st">Student</label><select id="st" class="input">${s.data.map((x) => `<option value="${x.id}" ${x.id === chosen ? 'selected' : ''}>${esc(x.full_name || 'Unnamed student')}</option>`).join('')}</select></div>
      <div><label class="label" for="ts">Test</label><select id="ts" class="input"><option value="">Custom task (no test)</option>${t.data.map((x) => `<option value="${x.id}" data-title="${esc(x.title)}">${esc(x.skill)} · ${esc(x.title)} (${x.duration_minutes} min)</option>`).join('')}</select></div>
      <div><label class="label" for="ti">Title</label><input id="ti" class="input" placeholder="e.g. Podcast analysis: BBC 6 Minute English" required></div>
      <div><label class="label" for="du">Due date</label><input id="du" type="date" class="input"></div>
      <div class="md:col-span-2"><label class="label" for="in">Instructions</label><textarea id="in" class="input" rows="3" placeholder="What the student should do, and how you want it handed in"></textarea></div>
      <div><button class="btn btn-primary" type="submit">Assign</button></div></form></section>
    <section><h2 class="mb-3 font-display text-xl">Schedule</h2><div id="list"></div></section>`;

  const ts = qs('#ts', root);
  ts.onchange = () => { const o = ts.selectedOptions[0]; if (o.value && !qs('#ti', root).value) qs('#ti', root).value = o.dataset.title; };
  qs('#st', root).onchange = (e) => { chosen = e.target.value; list(); };
  qs('#f', root).onsubmit = async (e) => {
    e.preventDefault();
    const title = qs('#ti', root).value.trim();
    if (!title) return;
    const { error } = await supabase.from('assignments').insert({
      student_id: qs('#st', root).value, test_id: ts.value || null, title,
      instructions: qs('#in', root).value.trim() || null, due_date: qs('#du', root).value || null,
    }).select();
    if (error) return toast(error.message, 'error');
    toast('Assigned');
    qs('#ti', root).value = ''; qs('#in', root).value = ''; qs('#du', root).value = '';
    list();
  };
  list();

  async function list() {
    const box = qs('#list', root);
    loading(box, 'list');
    const { data, error } = await supabase.from('assignments').select('id,title,due_date,status,tests(skill)')
      .eq('student_id', qs('#st', root).value).order('due_date', { ascending: true, nullsFirst: false });
    if (error) { box.innerHTML = errorCard(error); return; }
    box.innerHTML = data.length ? `<ul class="space-y-2">${data.map((a) => `<li class="card flex flex-wrap items-center gap-3 p-4">
      <span class="min-w-0 flex-1 font-medium">${esc(a.title)}</span>${a.tests ? skillChip(a.tests.skill) : ''}
      <span class="text-sm text-muted">${a.due_date ? 'Due ' + fmtDate(a.due_date) : 'No due date'}</span>${statusChip(a.status)}
      <button class="btn btn-danger px-3 py-1.5" data-del="${a.id}">Remove</button></li>`).join('')}</ul>` : emptyCard('Nothing assigned yet.');
    qsa('[data-del]', box).forEach((b) => b.onclick = async () => {
      if (!confirm('Remove this assignment?')) return;
      const { error: e } = await supabase.from('assignments').delete().eq('id', b.dataset.del);
      if (e) toast(e.message, 'error'); else list();
    });
  }
}
