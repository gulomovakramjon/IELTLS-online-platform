import { supabase } from '../lib/supabaseClient.js';
import { esc, qs, qsa, loading, pageHeader, errorCard, emptyCard, fmtDate, toast, skillChip } from '../lib/ui.js';

const Q = `[
    {"n":1,"type":"TFNG","group":"Questions 1-2: Do the statements agree with the information in the passage?","prompt":"Statement one."},
    {"n":2,"type":"TFNG","prompt":"Statement two."},
    {"n":3,"type":"gap_fill","word_limit":2,"group":"Questions 3-4: Complete the sentences. Write NO MORE THAN TWO WORDS.","prompt":"The museum opened in ____ ."},
    {"n":4,"type":"MCQ","group":"Question 4: Choose the correct letter.","prompt":"What is the main idea?","options":["A. First","B. Second","C. Third","D. Fourth"]}
  ]`;
const KEYS = `{"1":{"answer":"TRUE","evidence":"Exact sentence from the passage or transcript."},
 "2":{"answer":"NOT GIVEN"},
 "3":{"answer":"1995","alt":["nineteen ninety-five"],"evidence":"..."},
 "4":{"answer":"B","evidence":"..."}}`;
const TEMPLATES = {
  reading: { content: `{"passages":[{"title":"Passage title","text":"First paragraph.\\n\\nSecond paragraph."}],"questions":${Q}}`, keys: KEYS },
  listening: { content: `{"audio_path":"","transcript":[{"t":0,"text":"First line of the recording."}],"questions":${Q}}`, keys: KEYS },
  writing: { content: `{"task1":{"prompt":"The chart shows... Summarise the information.","chart_path":""},"task2":{"prompt":"Some people think... Discuss both views and give your opinion."}}`, keys: '' },
  speaking: { content: `{"part1":["What is your hometown like?","Do you work or study?"],"part2":{"topic":"Describe a book you enjoyed.","bullets":["what it was","when you read it","why you liked it"]},"part3":["Why do people read less today?"]}`, keys: '' },
};
const pretty = (s) => { try { return JSON.stringify(JSON.parse(s), null, 2); } catch { return s; } };

export async function testsView(root) {
  let editing = null; // test row or null
  const load = async () => {
    loading(root, 'table');
    const { data, error } = await supabase.from('tests').select('id,title,skill,exam_type,duration_minutes,created_at').order('created_at', { ascending: false });
    if (error) { root.innerHTML = errorCard(error); return; }
    root.innerHTML = pageHeader('Test library', 'Create tests for all four skills. Answer keys are stored separately and never sent to students.') + `
      <section class="card mb-8 overflow-x-auto">${data.length ? `<table class="w-full text-sm"><thead class="text-left text-muted"><tr><th class="p-3 font-medium">Title</th><th class="p-3 font-medium">Skill</th><th class="p-3 font-medium">Minutes</th><th class="p-3 font-medium">Created</th><th class="p-3"></th></tr></thead><tbody>
        ${data.map((t) => `<tr class="border-t border-line"><td class="p-3 font-medium">${esc(t.title)}</td><td class="p-3">${skillChip(t.skill)}</td><td class="p-3 tabular-nums">${t.duration_minutes}</td><td class="p-3 text-muted">${fmtDate(t.created_at)}</td>
          <td class="p-3 text-right"><a class="btn btn-quiet px-3 py-1.5" href="#/s/test/${t.id}">Preview</a> <button class="btn btn-secondary px-3 py-1.5" data-edit="${t.id}">Edit</button> <button class="btn btn-danger px-3 py-1.5" data-del="${t.id}">Delete</button></td></tr>`).join('')}</tbody></table>` : '<p class="p-6 text-muted">No tests yet. Create one below.</p>'}</section>
      <section class="card p-5" id="editor"></section>`;
    qsa('[data-edit]', root).forEach((b) => b.onclick = async () => { editing = await fetchTest(b.dataset.edit); form(); qs('#editor', root).scrollIntoView({ behavior: 'smooth' }); });
    qsa('[data-del]', root).forEach((b) => b.onclick = async () => {
      if (!confirm('Delete this test? Attempts and assignments that use it will be affected.')) return;
      const { error: e } = await supabase.from('tests').delete().eq('id', b.dataset.del);
      if (e) toast(e.message, 'error'); else { toast('Deleted'); editing = null; load(); }
    });
    form();
  };

  async function fetchTest(id) {
    const [t, k] = await Promise.all([
      supabase.from('tests').select('*').eq('id', id).single(),
      supabase.from('test_answer_keys').select('keys_json').eq('test_id', id).maybeSingle(),
    ]);
    if (t.error) { toast(t.error.message, 'error'); return null; }
    return { ...t.data, keys: k.data?.keys_json ?? null };
  }

  function form() {
    const t = editing;
    const box = qs('#editor', root);
    const skill = t?.skill || 'reading';
    box.innerHTML = `
      <h2 class="font-display text-xl">${t ? 'Edit test' : 'New test'}</h2>
      <div class="mt-4 grid gap-4 md:grid-cols-4">
        <div class="md:col-span-2"><label class="label" for="ti">Title</label><input id="ti" class="input" value="${esc(t?.title || '')}"></div>
        <div><label class="label" for="sk">Skill</label><select id="sk" class="input">${['listening', 'reading', 'writing', 'speaking'].map((s) => `<option value="${s}" ${s === skill ? 'selected' : ''}>${s[0].toUpperCase() + s.slice(1)}</option>`).join('')}</select></div>
        <div><label class="label" for="du">Minutes</label><input id="du" type="number" min="1" class="input" value="${t?.duration_minutes || 60}"></div>
        <div><label class="label" for="ex">Exam type</label><select id="ex" class="input"><option value="">Both</option><option value="academic" ${t?.exam_type === 'academic' ? 'selected' : ''}>Academic</option><option value="general" ${t?.exam_type === 'general' ? 'selected' : ''}>General Training</option></select></div>
      </div>
      <div class="mt-4 flex flex-wrap items-center gap-3">
        <button class="btn btn-secondary" id="tpl">Load template for this skill</button>
        <label class="btn btn-secondary cursor-pointer">Import JSON file<input id="imp" type="file" accept="application/json,.json" hidden></label>
        <span id="up" class="contents"></span></div>
      <label class="label mt-4" for="cj">Test content (JSON)</label>
      <textarea id="cj" class="input font-mono text-sm" rows="14" spellcheck="false">${esc(t ? JSON.stringify(t.content_json, null, 2) : '')}</textarea>
      <div id="keybox"><label class="label mt-4" for="kj">Answer keys (JSON) — Reading and Listening only</label>
      <textarea id="kj" class="input font-mono text-sm" rows="8" spellcheck="false">${esc(t?.keys ? JSON.stringify(t.keys, null, 2) : '')}</textarea></div>
      <div class="mt-5 flex gap-3"><button class="btn btn-primary" id="save">${t ? 'Save changes' : 'Create test'}</button>${t ? '<button class="btn btn-quiet" id="new">Start a new test instead</button>' : ''}</div>`;

    const uploadUi = () => {
      const s = qs('#sk', box).value;
      qs('#keybox', box).hidden = !['reading', 'listening'].includes(s);
      qs('#up', box).innerHTML = s === 'listening' ? `<label class="btn btn-secondary cursor-pointer">Upload MP3<input id="f-mp3" type="file" accept="audio/mpeg,.mp3" hidden></label>`
        : s === 'writing' ? `<label class="btn btn-secondary cursor-pointer">Upload Task 1 image<input id="f-img" type="file" accept="image/png,image/jpeg,image/webp" hidden></label>` : '';
      qs('#f-mp3', box)?.addEventListener('change', (e) => upload(e, 'listening-audio', 'mp3', (c, p) => { c.audio_path = p; }));
      qs('#f-img', box)?.addEventListener('change', (e) => upload(e, 'writing-charts', null, (c, p) => { c.task1 = { ...(c.task1 || {}), chart_path: p }; }));
    };
    async function upload(e, bucket, forcedExt, apply) {
      const file = e.target.files[0];
      if (!file) return;
      let content;
      try { content = JSON.parse(qs('#cj', box).value || '{}'); } catch { return toast('Fix the content JSON first, then upload.', 'error'); }
      const ext = forcedExt || (file.name.split('.').pop() || 'png').toLowerCase();
      const path = `${crypto.randomUUID()}.${ext}`;
      toast('Uploading…');
      const { error } = await supabase.storage.from(bucket).upload(path, file, { contentType: file.type, upsert: false });
      if (error) return toast(error.message, 'error');
      apply(content, path);
      qs('#cj', box).value = JSON.stringify(content, null, 2);
      toast('Uploaded and linked in the content JSON. Save the test to keep it.');
    }
    qs('#sk', box).onchange = uploadUi;
    uploadUi();
    qs('#tpl', box).onclick = () => {
      const tp = TEMPLATES[qs('#sk', box).value];
      qs('#cj', box).value = pretty(tp.content);
      qs('#kj', box).value = tp.keys ? pretty(tp.keys) : '';
    };
    qs('#imp', box).onchange = async (e) => {
      try {
        const j = JSON.parse(await e.target.files[0].text());
        if (j.title) qs('#ti', box).value = j.title;
        if (j.skill) qs('#sk', box).value = j.skill;
        if (j.duration_minutes) qs('#du', box).value = j.duration_minutes;
        if (j.exam_type !== undefined) qs('#ex', box).value = j.exam_type || '';
        qs('#cj', box).value = JSON.stringify(j.content_json ?? {}, null, 2);
        qs('#kj', box).value = j.answer_keys ? JSON.stringify(j.answer_keys, null, 2) : '';
        uploadUi();
        toast('Imported. Review it, then save.');
      } catch { toast('That file is not valid JSON.', 'error'); }
    };
    qs('#new', box)?.addEventListener('click', () => { editing = null; form(); });
    qs('#save', box).onclick = async (e) => {
      const s = qs('#sk', box).value;
      let content, keys = null;
      try { content = JSON.parse(qs('#cj', box).value || '{}'); } catch { return toast('Test content is not valid JSON.', 'error'); }
      if (['reading', 'listening'].includes(s)) {
        try { keys = JSON.parse(qs('#kj', box).value || '{}'); } catch { return toast('Answer keys are not valid JSON.', 'error'); }
        const missing = (content.questions || []).filter((q) => !keys[q.n]).map((q) => q.n);
        if (!(content.questions || []).length) return toast('Add at least one question.', 'error');
        if (missing.length && !confirm(`No answer key for question(s) ${missing.join(', ')}. Save anyway? They will be marked wrong.`)) return;
      }
      const title = qs('#ti', box).value.trim();
      if (!title) return toast('Give the test a title.', 'error');
      const row = { title, skill: s, exam_type: qs('#ex', box).value || null, duration_minutes: Number(qs('#du', box).value) || 60, content_json: content };
      e.target.disabled = true;
      const res = t ? await supabase.from('tests').update(row).eq('id', t.id).select().single() : await supabase.from('tests').insert(row).select().single();
      if (res.error) { e.target.disabled = false; return toast(res.error.message, 'error'); }
      if (keys) {
        const k = await supabase.from('test_answer_keys').upsert({ test_id: res.data.id, keys_json: keys, updated_at: new Date().toISOString() });
        if (k.error) { e.target.disabled = false; return toast('Test saved but keys failed: ' + k.error.message, 'error'); }
      }
      toast('Saved');
      editing = null;
      load();
    };
  }
  await load();
}
