import { supabase } from '../lib/supabaseClient.js';
import { esc, qs, qsa, loading, pageHeader, errorCard, toast } from '../lib/ui.js';
import { icon } from '../lib/icons.js';
import { neuProgressHtml } from '../lib/neu.js';
import { logActivity } from '../lib/presence.js';

const ROUTINE_TASKS = [
  {
    key: 'listening_podcast_status',
    noteKey: 'listening_podcast_source',
    section: 'Listening',
    title: 'Curated podcast / video listening',
    sub: 'TED-Ed, Big Think, or BBC 6 Minute English — note which episode & topic you listened to',
    presets: ['TED-Ed', 'Big Think', 'BBC 6 Minute English'],
    placeholder: 'e.g., BBC 6 Minute English — Urban Farming',
  },
  {
    key: 'listening_section_analysis_status',
    noteKey: 'l_analysis_note',
    section: 'Listening',
    title: 'Complete 1 Listening section & deep analysis',
    sub: 'Transcript breakdown, collocations, distractor check, and shadowing',
    placeholder: 'e.g., Cambridge 19 Test 1 Part 3 — 8/10, shadowed distractors',
  },
  {
    key: 'listening_native_immersion_status',
    noteKey: 'l_immersion_note',
    section: 'Listening',
    title: 'Passive / commute immersion',
    sub: 'Listen to native speaker conversations during daily routines or commute',
    placeholder: 'e.g., 25 min commute interview podcast',
  },
  {
    key: 'reading_sequential_passage_status',
    noteKey: 'reading_passage_ref',
    section: 'Reading',
    title: 'Sequential CDI Reading passage (1 per day in order)',
    sub: 'Record the passage reference and your score',
    placeholder: 'e.g., Cambridge 19 Test 2 Passage 1 — 11/13',
  },
  {
    key: 'reading_assigned_article_status',
    noteKey: 'r_article_note',
    section: 'Reading',
    title: 'Teacher-assigned / curated article analysis',
    sub: 'Read at least one article sent by your teacher and note the title',
    placeholder: 'e.g., The Economist — Future of Remote Work',
  },
];

const STATUS_META = {
  completed: { label: 'Completed', bg: '#dcfce7', color: '#166534' },
  in_process: { label: 'In Process', bg: '#fef9c3', color: '#854d0e' },
  not_completed: { label: 'Not Completed', bg: '#fee2e2', color: '#991b1b' },
};

const normStatus = (s) => (s === 'in_progress' ? 'in_process' : STATUS_META[s] ? s : 'not_completed');

function calcStreak(dates) {
  if (!dates.length) return 0;
  const set = new Set(dates);
  let streak = 0;
  const d = new Date();
  const iso = (dt) => dt.toISOString().slice(0, 10);
  if (!set.has(iso(d))) d.setDate(d.getDate() - 1);
  while (set.has(iso(d))) { streak += 1; d.setDate(d.getDate() - 1); }
  return streak;
}

export async function dailyTrackerView(root, { profile }) {
  let reportDate = new Date().toISOString().slice(0, 10);
  let streak = 0;
  let saveTimer = null;
  let state = defaultState();

  function defaultState() {
    return {
      listening_podcast_status: 'not_completed',
      listening_podcast_source: '',
      listening_section_analysis_status: 'not_completed',
      listening_native_immersion_status: 'not_completed',
      reading_sequential_passage_status: 'not_completed',
      reading_passage_ref: '',
      reading_assigned_article_status: 'not_completed',
      notes: { l_analysis_note: '', l_immersion_note: '', r_article_note: '' },
      mined_vocabulary: [],
      mined_grammar: [],
      writing_speaking_application: '',
      submitted_to_teacher: false,
    };
  }

  function counts() {
    let completed = 0, inProcess = 0, notCompleted = 0;
    ROUTINE_TASKS.forEach((t) => {
      const st = normStatus(state[t.key]);
      if (st === 'completed') completed += 1;
      else if (st === 'in_process') inProcess += 1;
      else notCompleted += 1;
    });
    return { completed, inProcess, notCompleted, pct: Math.round((completed / ROUTINE_TASKS.length) * 100) };
  }

  async function persist(submitted = false) {
    const c = counts();
    if (submitted) state.submitted_to_teacher = true;
    const { error } = await supabase.from('daily_tracker_logs').upsert({
      user_id: profile.id,
      report_date: reportDate,
      completed_count: c.completed,
      in_progress_count: c.inProcess,
      not_completed_count: c.notCompleted,
      tasks_json: state.notes,
      listening_podcast_status: state.listening_podcast_status,
      listening_podcast_source: state.listening_podcast_source || null,
      listening_section_analysis_status: state.listening_section_analysis_status,
      listening_native_immersion_status: state.listening_native_immersion_status,
      reading_sequential_passage_status: state.reading_sequential_passage_status,
      reading_passage_ref: state.reading_passage_ref || null,
      reading_assigned_article_status: state.reading_assigned_article_status,
      mined_vocabulary: state.mined_vocabulary,
      mined_grammar: state.mined_grammar,
      writing_speaking_application: state.writing_speaking_application || null,
      submitted_to_teacher: state.submitted_to_teacher,
      updated_at: new Date().toISOString(),
    }, { onConflict: 'user_id,report_date' });

    const badge = qs('#dt-save-state', root);
    if (error) {
      if (badge) badge.textContent = 'Save failed';
      toast(error.message, 'error');
      return false;
    }
    if (badge) badge.textContent = submitted ? 'Submitted to teacher' : 'Synced to cloud';
    if (submitted) {
      await logActivity('tracker_submitted', {
        report_date: reportDate, completed: c.completed, in_progress: c.inProcess, not_completed: c.notCompleted,
        vocab_count: state.mined_vocabulary.length, grammar_count: state.mined_grammar.length,
      });
    }
    return true;
  }

  function scheduleSave() {
    const badge = qs('#dt-save-state', root);
    if (badge) badge.textContent = 'Saving…';
    clearTimeout(saveTimer);
    saveTimer = setTimeout(() => persist(false), 500);
  }

  async function loadDate() {
    loading(root);
    const [rowRes, histRes] = await Promise.all([
      supabase.from('daily_tracker_logs').select('*').eq('user_id', profile.id).eq('report_date', reportDate).maybeSingle(),
      supabase.from('daily_tracker_logs').select('report_date').eq('user_id', profile.id).gt('completed_count', 0).order('report_date', { ascending: false }).limit(60),
    ]);
    if (rowRes.error) { root.innerHTML = errorCard(rowRes.error); return; }
    streak = calcStreak((histRes.data || []).map((x) => x.report_date));
    const r = rowRes.data;
    state = defaultState();
    if (r) {
      state.listening_podcast_status = normStatus(r.listening_podcast_status);
      state.listening_podcast_source = r.listening_podcast_source || '';
      state.listening_section_analysis_status = normStatus(r.listening_section_analysis_status);
      state.listening_native_immersion_status = normStatus(r.listening_native_immersion_status);
      state.reading_sequential_passage_status = normStatus(r.reading_sequential_passage_status);
      state.reading_passage_ref = r.reading_passage_ref || '';
      state.reading_assigned_article_status = normStatus(r.reading_assigned_article_status);
      state.notes = { ...state.notes, ...(r.tasks_json || {}) };
      state.mined_vocabulary = Array.isArray(r.mined_vocabulary) ? r.mined_vocabulary : [];
      state.mined_grammar = Array.isArray(r.mined_grammar) ? r.mined_grammar : [];
      state.writing_speaking_application = r.writing_speaking_application || '';
      state.submitted_to_teacher = Boolean(r.submitted_to_teacher);
    }
    draw();
  }

  const getNote = (t) => t.noteKey === 'listening_podcast_source' ? state.listening_podcast_source : t.noteKey === 'reading_passage_ref' ? state.reading_passage_ref : (state.notes[t.noteKey] || '');
  const setNote = (t, val) => {
    if (t.noteKey === 'listening_podcast_source') state.listening_podcast_source = val;
    else if (t.noteKey === 'reading_passage_ref') state.reading_passage_ref = val;
    else state.notes[t.noteKey] = val;
  };

  function buildPlainSummary() {
    const c = counts();
    const lines = [`Daily IELTS Study Report (${reportDate})`, `Student: ${profile.full_name || 'Student'} | Completion: ${c.pct}% (${c.completed}/${ROUTINE_TASKS.length}) | Streak: ${streak}d`, ''];
    ['Listening', 'Reading'].forEach((sec) => {
      lines.push(`*${sec}*`);
      ROUTINE_TASKS.filter((t) => t.section === sec).forEach((t) => {
        const meta = STATUS_META[normStatus(state[t.key])];
        const note = getNote(t).trim();
        lines.push(`- ${t.title}: [${meta.label}]${note ? ' — ' + note : ''}`);
      });
      lines.push('');
    });
    if (state.mined_vocabulary.length) {
      lines.push(`*Mined Vocabulary (${state.mined_vocabulary.length})*`);
      state.mined_vocabulary.forEach((v) => lines.push(`- ${v.word}: ${v.definition}${v.example ? ` ("${v.example}")` : ''}`));
      lines.push('');
    }
    if (state.mined_grammar.length) {
      lines.push(`*Mined Grammar (${state.mined_grammar.length})*`);
      state.mined_grammar.forEach((g) => lines.push(`- ${g.structure}${g.example ? `: ${g.example}` : ''}`));
      lines.push('');
    }
    if (state.writing_speaking_application.trim()) lines.push('*Active Application*', state.writing_speaking_application.trim());
    return lines.join('\n');
  }

  function downloadWordReport() {
    const c = counts();
    const rows = ROUTINE_TASKS.map((t) => {
      const meta = STATUS_META[normStatus(state[t.key])];
      const note = getNote(t).trim();
      return `<tr style="background:${meta.bg};"><td style="border:1px solid #cbd5e1;padding:8px;font-weight:bold;">${t.section}</td>
        <td style="border:1px solid #cbd5e1;padding:8px;">${esc(t.title)}${note ? `<br><em style="color:#475569;font-size:12px;">Note: ${esc(note)}</em>` : ''}</td>
        <td style="border:1px solid #cbd5e1;padding:8px;font-weight:bold;color:${meta.color};">${meta.label}</td></tr>`;
    }).join('');
    const html = `<html xmlns:o='urn:schemas-microsoft-com:office:office' xmlns:w='urn:schemas-microsoft-com:office:word' xmlns='http://www.w3.org/TR/REC-html40'>
      <head><meta charset='utf-8'><title>Daily IELTS Report - ${esc(reportDate)}</title></head>
      <body style="font-family:Arial,sans-serif;color:#0f172a;padding:20px;">
        <h2>BandPilot Daily IELTS Report</h2>
        <p style="font-size:14px;color:#475569;"><strong>Student:</strong> ${esc(profile.full_name || 'Student')} | <strong>Date:</strong> ${esc(reportDate)} | <strong>Completion:</strong> ${c.pct}% | <strong>Teacher:</strong> @gulomjonov_akramjon</p>
        <table style="width:100%;border-collapse:collapse;font-size:14px;margin-top:12px;">
          <thead><tr style="background:#f1f5f9;"><th style="border:1px solid #cbd5e1;padding:8px;text-align:left;">Section</th><th style="border:1px solid #cbd5e1;padding:8px;text-align:left;">Task &amp; Notes</th><th style="border:1px solid #cbd5e1;padding:8px;text-align:left;">Status</th></tr></thead>
          <tbody>${rows}</tbody>
        </table>
      </body></html>`;
    const blob = new Blob(['\ufeff', html], { type: 'application/msword' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `BandPilot_Daily_Report_${(profile.full_name || 'Student').replace(/[^a-z0-9]/gi, '_')}_${reportDate}.doc`;
    document.body.appendChild(a); a.click(); document.body.removeChild(a);
    URL.revokeObjectURL(url);
  }

  function draw() {
    const c = counts();
    const renderSection = (sec, ic) => `
      <section class="mb-6">
        <h2 class="mb-4 flex items-center gap-2.5 font-display text-2xl font-bold uppercase tracking-wide text-[var(--bp-ink-primary)]">
          <span class="neu-raised-sm grid h-9 w-9 place-items-center rounded-full text-[var(--bp-lime-start)]">${icon(ic, 'h-4 w-4')}</span>
          <span>${sec} Routine</span>
        </h2>
        <div class="space-y-4">
          ${ROUTINE_TASKS.filter((t) => t.section === sec).map((t) => {
            const st = normStatus(state[t.key]);
            return `<div class="neu-raised rounded-[24px] p-5">
              <div class="flex flex-wrap items-start justify-between gap-3">
                <div class="min-w-0 flex-1">
                  <p class="font-semibold text-[var(--bp-ink-primary)]">${esc(t.title)}</p>
                  <p class="mt-0.5 text-xs text-[var(--bp-ink-secondary)]">${esc(t.sub)}</p>
                </div>
                <div class="flex flex-wrap gap-2" role="group" aria-label="${esc(t.title)} status">
                  ${[
                    ['not_completed', 'Not Completed', 'x', st === 'not_completed' ? 'neu-pressed text-[var(--bp-danger)]' : 'neu-raised-sm text-[var(--bp-ink-secondary)]'],
                    ['in_process', 'In Process', 'clock', st === 'in_process' ? 'neu-pressed text-[var(--bp-amber)]' : 'neu-raised-sm text-[var(--bp-ink-secondary)]'],
                    ['completed', 'Completed', 'check', st === 'completed' ? 'neu-lime-pill' : 'neu-raised-sm text-[var(--bp-ink-secondary)]'],
                  ].map(([val, lbl, bIc, cls]) => `<button type="button" data-st-key="${t.key}" data-st-val="${val}" class="${cls} inline-flex items-center gap-1.5 rounded-2xl px-3 py-1.5 text-xs font-semibold cursor-pointer transition-all">${icon(bIc, 'h-3.5 w-3.5')}<span>${lbl}</span></button>`).join('')}
                </div>
              </div>
              ${t.presets ? `<div class="mt-3 flex flex-wrap gap-2">${t.presets.map((p) => `<button type="button" data-preset="${esc(p)}" data-target-key="${t.key}" class="neu-raised-sm rounded-full px-3 py-1 text-xs font-semibold text-[var(--bp-ink-secondary)] hover:text-[var(--bp-ink-primary)] cursor-pointer">${esc(p)}</button>`).join('')}</div>` : ''}
              <input type="text" data-note-key="${t.key}" class="input mt-3 text-sm" placeholder="${esc(t.placeholder)}" value="${esc(getNote(t))}">
            </div>`;
          }).join('')}
        </div>
      </section>`;

    root.innerHTML = pageHeader('Daily Study Tracker', 'Tactile 3-state routine tracker synced directly to Supabase PostgreSQL.') + `
      <section class="neu-raised mb-6 rounded-[24px] p-5">
        <div class="flex flex-wrap items-center justify-between gap-4">
          <div class="flex flex-wrap items-center gap-4">
            <div>
              <label class="label" for="dt-date">Study Date</label>
              <input id="dt-date" type="date" class="input w-auto font-mono text-sm" value="${reportDate}">
            </div>
            <div class="neu-inset flex items-center gap-2.5 rounded-2xl px-4 py-2.5">
              ${icon('flame', 'h-5 w-5 text-[var(--bp-amber)]')}
              <div>
                <p class="font-display text-xl font-bold leading-none">${streak} DAY${streak === 1 ? '' : 'S'}</p>
                <p class="text-[11px] text-[var(--bp-ink-muted)]">Active streak</p>
              </div>
            </div>
          </div>

          <div class="min-w-[240px] flex-1 max-w-md">
            <div class="mb-1.5 flex items-center justify-between text-xs font-bold">
              <span class="uppercase tracking-wider text-[var(--bp-ink-muted)]">Daily Completion</span>
              <span class="font-mono text-[var(--bp-ink-primary)]">${c.pct}% (${c.completed}/${ROUTINE_TASKS.length})</span>
            </div>
            ${neuProgressHtml(c.pct, 100)}
            <div class="mt-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
              <div class="flex flex-wrap gap-1.5">
                <span class="chip neu-lime-pill">Done: ${c.completed}</span>
                <span class="chip neu-pressed text-[var(--bp-amber)]">In Process: ${c.inProcess}</span>
                <span class="chip neu-raised-sm text-[var(--bp-ink-secondary)]">Pending: ${c.notCompleted}</span>
              </div>
              <span id="dt-save-state" class="font-mono text-[11px] text-[var(--bp-ink-muted)]">${state.submitted_to_teacher ? 'Submitted' : 'Cloud synced'}</span>
            </div>
          </div>
        </div>
      </section>

      ${renderSection('Listening', 'listening')}
      ${renderSection('Reading', 'reading')}

      <section class="neu-raised mb-6 rounded-[24px] p-6">
        <h2 class="mb-4 flex items-center gap-2.5 font-display text-2xl font-bold uppercase tracking-wide">
          <span class="neu-raised-sm grid h-9 w-9 place-items-center rounded-full text-[var(--bp-lime-start)]">${icon('sparkles', 'h-4 w-4')}</span>
          <span>Active Output &amp; Lexical Mining</span>
        </h2>

        <div class="mb-6">
          <p class="label">Mined Vocabulary (${state.mined_vocabulary.length})</p>
          <div class="grid gap-2.5 sm:grid-cols-4">
            <input id="mv-word" class="input" placeholder="Word / collocation *">
            <input id="mv-def" class="input" placeholder="Definition *">
            <input id="mv-ex" class="input" placeholder="Example sentence">
            <button type="button" id="mv-add" class="btn btn-secondary">${icon('plus', 'h-4 w-4')}<span>Add word</span></button>
          </div>
          ${state.mined_vocabulary.length ? `<ul class="mt-3 space-y-2">${state.mined_vocabulary.map((v, i) => `
            <li class="neu-inset-sm flex flex-wrap items-center gap-3 rounded-2xl px-4 py-2.5 text-sm">
              <strong class="font-mono text-[var(--bp-lime-start)]">${esc(v.word)}</strong>
              <span class="min-w-0 flex-1 text-[var(--bp-ink-secondary)]">${esc(v.definition)}${v.example ? ` — <em>"${esc(v.example)}"</em>` : ''}</span>
              <button type="button" data-del-v="${i}" class="btn btn-quiet p-1 text-[var(--bp-danger)]">${icon('trash', 'h-4 w-4')}</button>
            </li>`).join('')}</ul>` : ''}
        </div>

        <div class="mb-6">
          <p class="label">Mined Grammar &amp; Band 7+ Structures (${state.mined_grammar.length})</p>
          <div class="grid gap-2.5 sm:grid-cols-3">
            <input id="mg-str" class="input" placeholder="Structure (e.g. Not only did...) *">
            <input id="mg-ex" class="input" placeholder="Example sentence">
            <button type="button" id="mg-add" class="btn btn-secondary">${icon('plus', 'h-4 w-4')}<span>Add structure</span></button>
          </div>
          ${state.mined_grammar.length ? `<ul class="mt-3 space-y-2">${state.mined_grammar.map((g, i) => `
            <li class="neu-inset-sm flex flex-wrap items-center gap-3 rounded-2xl px-4 py-2.5 text-sm">
              <strong class="text-[var(--bp-ink-primary)]">${esc(g.structure)}</strong>
              <span class="min-w-0 flex-1 text-[var(--bp-ink-secondary)]">${esc(g.example || '')}</span>
              <button type="button" data-del-g="${i}" class="btn btn-quiet p-1 text-[var(--bp-danger)]">${icon('trash', 'h-4 w-4')}</button>
            </li>`).join('')}</ul>` : ''}
        </div>

        <div>
          <label class="label" for="dt-apply">Active Application in Writing &amp; Speaking</label>
          <textarea id="dt-apply" class="input" rows="3" placeholder="How did you apply today's vocabulary &amp; grammar in Writing or Speaking?">${esc(state.writing_speaking_application)}</textarea>
        </div>
      </section>

      <section class="neu-raised rounded-[24px] p-5">
        <div class="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h3 class="font-display text-lg font-bold uppercase">Submit &amp; Export Report</h3>
            <p class="text-xs text-[var(--bp-ink-secondary)]">Saves straight to your Tutor Studio &amp; copies formatted summary for Telegram @gulomjonov_akramjon.</p>
          </div>
          <div class="flex flex-wrap gap-2.5">
            <button type="button" id="dt-submit" class="btn btn-primary">${icon('check', 'h-4 w-4')}<span>Submit Daily Report / Copy for Telegram</span></button>
            <button type="button" id="dt-doc" class="btn btn-secondary">${icon('download', 'h-4 w-4')}<span>Word (.doc)</span></button>
            <a id="dt-tg" href="https://t.me/gulomjonov_akramjon" target="_blank" rel="noopener" class="btn btn-secondary">${icon('send', 'h-4 w-4')}<span>Telegram</span></a>
          </div>
        </div>
      </section>`;

    qs('#dt-date', root).onchange = (e) => { reportDate = e.target.value; loadDate(); };
    qsa('[data-st-key]', root).forEach((b) => { b.onclick = () => { state[b.dataset.stKey] = b.dataset.stVal; draw(); scheduleSave(); }; });
    qsa('[data-preset]', root).forEach((b) => {
      b.onclick = () => {
        const t = ROUTINE_TASKS.find((x) => x.key === b.dataset.targetKey);
        if (!t) return;
        setNote(t, b.dataset.preset + (getNote(t) ? ' — ' + getNote(t) : ''));
        draw(); scheduleSave();
      };
    });
    qsa('[data-note-key]', root).forEach((inp) => {
      inp.oninput = () => { const t = ROUTINE_TASKS.find((x) => x.key === inp.dataset.noteKey); if (t) { setNote(t, inp.value); scheduleSave(); } };
    });
    qs('#mv-add', root).onclick = () => {
      const word = qs('#mv-word', root).value.trim(), definition = qs('#mv-def', root).value.trim(), example = qs('#mv-ex', root).value.trim();
      if (!word || !definition) return toast('Enter word and definition.', 'error');
      state.mined_vocabulary.push({ word, definition, example }); draw(); scheduleSave();
    };
    qsa('[data-del-v]', root).forEach((b) => { b.onclick = () => { state.mined_vocabulary.splice(Number(b.dataset.delV), 1); draw(); scheduleSave(); }; });
    qs('#mg-add', root).onclick = () => {
      const structure = qs('#mg-str', root).value.trim(), example = qs('#mg-ex', root).value.trim();
      if (!structure) return toast('Enter a grammar structure.', 'error');
      state.mined_grammar.push({ structure, example }); draw(); scheduleSave();
    };
    qsa('[data-del-g]', root).forEach((b) => { b.onclick = () => { state.mined_grammar.splice(Number(b.dataset.delG), 1); draw(); scheduleSave(); }; });
    qs('#dt-apply', root).oninput = (e) => { state.writing_speaking_application = e.target.value; scheduleSave(); };

    const updateTg = () => { const tg = qs('#dt-tg', root); if (tg) tg.href = 'https://t.me/gulomjonov_akramjon?text=' + encodeURIComponent(buildPlainSummary()); };
    updateTg();

    qs('#dt-submit', root).onclick = async (e) => {
      e.target.disabled = true;
      const ok = await persist(true);
      e.target.disabled = false;
      if (ok) {
        updateTg();
        try { await navigator.clipboard?.writeText(buildPlainSummary()); } catch { /* ignore */ }
        toast('Submitted to teacher & summary copied for Telegram!');
        draw();
      }
    };
    qs('#dt-doc', root).onclick = () => { downloadWordReport(); toast('Word report (.doc) downloaded'); };
  }

  await loadDate();
  return () => clearTimeout(saveTimer);
}
