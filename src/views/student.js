import { supabase, getSignedUrl } from '../lib/supabaseClient.js';
import { esc, qs, qsa, loading, pageHeader, errorCard, emptyCard, fmtDate, statusChip, skillChip, toast } from '../lib/ui.js';
import { icon } from '../lib/icons.js';
import { neuBandDialHtml, neuProgressHtml } from '../lib/neu.js';
import { SKILLS, SKILL_LABEL, average, overallBand, fmtBand, WRITING_CRITERIA, SPEAKING_CRITERIA } from '../lib/bands.js';
import { lineChart } from '../lib/chart.js';

const SHADOW_CLIPS = [
  {
    title: 'Academic Paraphrasing · Part 3',
    speaker: 'British Academic Dialogue',
    text: 'While initial urban redevelopment projects prioritised commercial density, longitudinal studies reveal that walkable green corridors significantly improve resident well-being and local economic resilience.',
  },
  {
    title: 'Signposting & Contrast · Part 4',
    speaker: 'University Lecture Excerpt',
    text: 'Contrary to popular belief, bilingual children do not experience language confusion; rather, switching between grammatical systems strengthens executive control and selective attention.',
  },
];

/* ---------- Candidate Hub 3-Column Bento Dashboard ---------- */
export async function planView(root, { profile }) {
  loading(root);
  let targetBand = Number(profile.target_band || 7.5);
  let clipIdx = 0;
  let playing = false;
  let progTimer = null;
  let progPct = 0;

  const stopSpeech = () => {
    playing = false;
    clearInterval(progTimer);
    progTimer = null;
    try { window.speechSynthesis?.cancel(); } catch { /* ignore */ }
  };

  async function draw() {
    const today = new Date().toISOString().slice(0, 10);
    const [a, t, trk, hist, att] = await Promise.all([
      supabase.from('assignments').select('id,title,instructions,due_date,status,test_id,tests(title,skill,duration_minutes)')
        .eq('student_id', profile.id).order('due_date', { ascending: true, nullsFirst: false }),
      supabase.from('tests').select('id,title,skill,duration_minutes').order('created_at', { ascending: false }),
      supabase.from('daily_tracker_logs').select('completed_count,in_progress_count,not_completed_count,submitted_to_teacher,mined_vocabulary,mined_grammar').eq('user_id', profile.id).eq('report_date', today).maybeSingle(),
      supabase.from('daily_tracker_logs').select('report_date').eq('user_id', profile.id).gt('completed_count', 0).order('report_date', { ascending: false }).limit(30),
      supabase.from('attempts').select('band_score,tests(skill)').eq('user_id', profile.id).not('band_score', 'is', null).order('completed_at'),
    ]);
    if (a.error || t.error) { root.innerHTML = errorCard(a.error || t.error); return; }

    const bySkill = Object.fromEntries(SKILLS.map((s) => [s, (att.data || []).filter((x) => x.tests?.skill === s).map((x) => Number(x.band_score))]));
    const avgs = Object.fromEntries(SKILLS.map((s) => [s, average(bySkill[s])]));
    const estOverall = overallBand(avgs);
    const td = trk.data;
    const doneTasks = td?.completed_count ?? 0;
    const pct = Math.min(100, Math.round((doneTasks / 5) * 100));
    const streak = (hist.data || []).length;
    const clip = SHADOW_CLIPS[clipIdx];

    const skillMeta = [
      ['01', 'listening', 'LISTENING', 'listening'],
      ['02', 'reading', 'READING', 'reading'],
      ['03', 'writing', 'WRITING', 'writing'],
      ['04', 'speaking', 'SPEAKING', 'speaking'],
    ];

    root.innerHTML = `
      <!-- 3-Column Neumorphism Day 08 Bento Grid -->
      <section class="mb-8 grid grid-cols-1 gap-6 lg:grid-cols-12">
        <!-- LEFT COLUMN (3 cols): Manifesto + Streak/Band + Quote -->
        <div class="bp-enter flex flex-col gap-6 lg:col-span-3">
          <div class="neu-raised rounded-[24px] p-5">
            <span class="chip neu-pressed font-mono text-[10px] uppercase tracking-widest text-[var(--bp-lime-start)]">CANDIDATE HUB</span>
            <h1 class="mt-3 font-display text-3xl font-bold uppercase leading-tight text-[var(--bp-ink-primary)]">
              SOFT FOCUS.<br><span class="bp-lime-text">SHARP BAND.</span>
            </h1>
            <p class="mt-2 text-xs leading-relaxed text-[var(--bp-ink-secondary)]">
              Welcome back, <strong>${esc(profile.full_name || 'Candidate')}</strong>. Complete your daily routine, shadow native speech, and log every trap.
            </p>
          </div>

          <div class="neu-raised rounded-[24px] p-5">
            <div class="flex items-center justify-between">
              <span class="text-[11px] font-bold uppercase tracking-widest text-[var(--bp-ink-muted)]">EST. BAND</span>
              <span class="neu-raised-sm grid h-9 w-9 place-items-center rounded-full text-[var(--bp-lime-start)]">${icon('award', 'h-4 w-4')}</span>
            </div>
            <p class="mt-2 font-display text-5xl font-bold leading-none text-[var(--bp-ink-primary)]">${fmtBand(estOverall)}</p>
            <div class="neu-inset-sm mt-4 flex items-center justify-between rounded-2xl px-3.5 py-2.5">
              <span class="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--bp-amber)]">${icon('flame', 'h-4 w-4')}Streak</span>
              <span class="font-mono text-sm font-bold text-[var(--bp-ink-primary)]">${streak}d active</span>
            </div>
          </div>

          <div class="neu-raised rounded-[24px] p-5">
            <p class="text-[11px] font-bold uppercase tracking-widest text-[var(--bp-ink-muted)]">QUICK FOCUS</p>
            <p class="mt-2 text-sm italic leading-relaxed text-[var(--bp-ink-secondary)]">
              "Paraphrase recognition wins Reading &amp; Listening. Precision wins Writing &amp; Speaking."
            </p>
          </div>
        </div>

        <!-- CENTER COLUMN (6 cols): Rotary Target Dial + 3 Quick Tiles + Focus Space + Daily Tracker -->
        <div class="bp-enter bp-delay-1 flex flex-col gap-6 lg:col-span-6">
          <div class="neu-raised grid grid-cols-1 items-center gap-6 rounded-[28px] p-6 sm:grid-cols-2">
            <div class="flex flex-col items-center">
              ${neuBandDialHtml(targetBand, 'bp-target-dial')}
              <p class="mt-3 text-center text-[11px] font-semibold text-[var(--bp-ink-muted)]">Tap dial to step Target Band (+0.5)</p>
            </div>
            <div class="grid grid-cols-3 gap-3 sm:grid-cols-1">
              <a href="#/student/daily-drills" class="neu-raised-sm flex flex-col items-center justify-center gap-1.5 rounded-2xl p-3.5 text-center sm:flex-row sm:justify-start sm:gap-3 sm:text-left">
                <span class="neu-inset-sm grid h-9 w-9 shrink-0 place-items-center rounded-xl text-[var(--bp-lime-start)]">${icon('drills', 'h-4 w-4')}</span>
                <span class="text-xs font-bold text-[var(--bp-ink-primary)]">Daily Drills</span>
              </a>
              <a href="#/student/daily-tracker" class="neu-raised-sm flex flex-col items-center justify-center gap-1.5 rounded-2xl p-3.5 text-center sm:flex-row sm:justify-start sm:gap-3 sm:text-left">
                <span class="neu-inset-sm grid h-9 w-9 shrink-0 place-items-center rounded-xl text-[var(--bp-lime-start)]">${icon('tracker', 'h-4 w-4')}</span>
                <span class="text-xs font-bold text-[var(--bp-ink-primary)]">Daily Tracker</span>
              </a>
              <a href="#/student/error-notebook" class="neu-raised-sm flex flex-col items-center justify-center gap-1.5 rounded-2xl p-3.5 text-center sm:flex-row sm:justify-start sm:gap-3 sm:text-left">
                <span class="neu-inset-sm grid h-9 w-9 shrink-0 place-items-center rounded-xl text-[var(--bp-amber)]">${icon('mistakes', 'h-4 w-4')}</span>
                <span class="text-xs font-bold text-[var(--bp-ink-primary)]">Error Notebook</span>
              </a>
            </div>
          </div>

          <!-- Focus Space: Native-Speaker Shadowing Audio Card -->
          <div class="neu-raised rounded-[24px] p-5">
            <div class="flex flex-wrap items-center justify-between gap-3">
              <div>
                <p class="text-[11px] font-bold uppercase tracking-widest text-[var(--bp-ink-muted)]">FOCUS SPACE · SHADOWING</p>
                <h2 class="mt-0.5 font-display text-xl font-bold uppercase text-[var(--bp-ink-primary)]" id="fs-title">${esc(clip.title)}</h2>
                <p class="text-xs text-[var(--bp-ink-secondary)]">${esc(clip.speaker)}</p>
              </div>
              <div class="flex items-center gap-2">
                <button type="button" id="fs-next" class="neu-raised-sm rounded-xl px-3 py-2 text-xs font-semibold text-[var(--bp-ink-secondary)] cursor-pointer">Next clip</button>
                <button type="button" id="fs-play" class="neu-raised-sm grid h-11 w-11 place-items-center rounded-full text-[var(--bp-ink-primary)] cursor-pointer" aria-label="Play shadowing audio">
                  ${icon('play', 'h-5 w-5')}
                </button>
              </div>
            </div>
            <p id="fs-text" class="reading-scale neu-inset mt-3.5 rounded-2xl p-3.5 text-[var(--bp-ink-primary)]">${esc(clip.text)}</p>
            <div class="mt-3.5 flex items-center gap-3">
              <div class="flex-1">${neuProgressHtml(0, 100, 'fs-bar-wrap')}</div>
              <span id="fs-pct" class="font-mono text-xs font-bold text-[var(--bp-ink-muted)]">0%</span>
            </div>
          </div>

          <!-- Today's Daily Tracker Summary -->
          <div class="neu-raised flex flex-wrap items-center justify-between gap-4 rounded-[24px] p-5">
            <div class="min-w-0 flex-1">
              <p class="text-[11px] font-bold uppercase tracking-widest text-[var(--bp-ink-muted)]">TODAY'S DAILY TRACKER · ${today}</p>
              <p class="mt-1 font-display text-2xl font-bold uppercase text-[var(--bp-ink-primary)]">${doneTasks} / 5 ROUTINES (${pct}%)</p>
              <div class="mt-2.5">${neuProgressHtml(pct, 100)}</div>
              <p class="mt-2 text-xs text-[var(--bp-ink-secondary)]">Mined: <strong>${(td?.mined_vocabulary || []).length}</strong> vocab · <strong>${(td?.mined_grammar || []).length}</strong> grammar${td?.submitted_to_teacher ? ' · <span class="font-bold text-[var(--bp-lime-start)]">Submitted</span>' : ''}</p>
            </div>
            <a href="#/student/daily-tracker" class="btn btn-primary">Open Tracker ${icon('arrowRight', 'h-4 w-4')}</a>
          </div>
        </div>

        <!-- RIGHT COLUMN (3 cols): 4 Numbered Skill Status Tiles -->
        <div class="bp-enter bp-delay-2 grid grid-cols-2 gap-4 lg:col-span-3 lg:grid-cols-1">
          ${skillMeta.map(([num, key, lbl, ic]) => {
            const latest = bySkill[key].length ? bySkill[key][bySkill[key].length - 1] : null;
            return `<div class="neu-raised flex items-center justify-between gap-3 rounded-[22px] p-4">
              <div>
                <p class="font-mono text-[11px] font-bold tracking-widest text-[var(--bp-ink-muted)]">${num} ${lbl}</p>
                <p class="mt-1 font-display text-3xl font-bold leading-none text-[var(--bp-ink-primary)]">${fmtBand(latest)}</p>
                <p class="mt-1 text-[11px] text-[var(--bp-ink-secondary)]">${bySkill[key].length ? `Avg ${fmtBand(avgs[key])}` : 'Ready'}</p>
              </div>
              <span class="neu-raised-sm grid h-11 w-11 shrink-0 place-items-center rounded-full text-[var(--bp-lime-start)]">${icon(ic, 'h-5 w-5')}</span>
            </div>`;
          }).join('')}
        </div>
      </section>

      <!-- Assigned Tasks & Free Practice CDI Library -->
      <section class="mb-8">
        <h2 class="mb-4 font-display text-2xl font-bold uppercase tracking-wide text-[var(--bp-ink-primary)]">Assigned Tasks <span class="font-mono text-base text-[var(--bp-ink-muted)]">(${a.data.length})</span></h2>
        ${a.data.length ? `<ul class="space-y-3">${a.data.map((x) => {
          const overdue = x.due_date && x.due_date < today && ['pending', 'in_progress'].includes(x.status);
          const action = ['pending', 'in_progress'].includes(x.status)
            ? (x.test_id ? `<a class="btn btn-primary" href="#/student/cdi-exam/${x.id}">${x.status === 'in_progress' ? 'Continue' : 'Start CDI'}</a>`
              : `<button class="btn btn-secondary" data-done="${x.id}">Mark done</button>`)
            : x.status === 'reviewed' && x.test_id ? '<a class="btn btn-secondary" href="#/student/feedback">View feedback</a>' : '';
          return `<li class="neu-raised flex flex-wrap items-center gap-4 rounded-[22px] p-4">
            <div class="min-w-0 flex-1">
              <p class="font-semibold text-[var(--bp-ink-primary)]">${esc(x.title)}</p>
              <p class="mt-1 flex flex-wrap items-center gap-2 text-xs text-[var(--bp-ink-secondary)]">
                ${x.tests ? skillChip(x.tests.skill) : '<span class="chip neu-inset-sm">Custom</span>'}
                <span class="${overdue ? 'font-bold text-[var(--bp-danger)]' : ''}">${x.due_date ? (overdue ? 'Overdue · ' : 'Due ') + fmtDate(x.due_date) : 'No due date'}</span>
              </p>
            </div>
            ${statusChip(x.status)}${action}
          </li>`;
        }).join('')}</ul>` : emptyCard('No assigned tasks yet. Explore a CDI mock test below or open Daily Drills.')}
      </section>

      <section>
        <h2 class="mb-4 font-display text-2xl font-bold uppercase tracking-wide text-[var(--bp-ink-primary)]">CDI Mock Library <span class="font-mono text-base text-[var(--bp-ink-muted)]">(${t.data.length})</span></h2>
        ${t.data.length ? `<ul class="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">${t.data.map((x) => `
          <li class="neu-raised flex items-center justify-between gap-3 rounded-[22px] p-4">
            <div class="min-w-0 flex-1">
              <p class="truncate font-semibold text-[var(--bp-ink-primary)]">${esc(x.title)}</p>
              <p class="mt-1.5 flex items-center gap-2 text-xs text-[var(--bp-ink-secondary)]">${skillChip(x.skill)} <span class="font-mono">${x.duration_minutes}m</span></p>
            </div>
            <a class="btn btn-secondary px-3.5 py-2 text-xs" href="#/student/test/${x.id}">Practise</a>
          </li>`).join('')}</ul>` : emptyCard('The CDI test library is empty.')}
      </section>`;

    // Rotary Target Band Dial interaction -> persists to Supabase profiles.target_band
    const dial = qs('#bp-target-dial', root);
    if (dial) {
      dial.onclick = async () => {
        targetBand = targetBand >= 9.0 ? 5.0 : Math.round((targetBand + 0.5) * 10) / 10;
        const angle = ((targetBand - 5.0) / 4.0) * 270 - 135;
        qs('[data-dial-knob]', dial).style.transform = `rotate(${angle}deg)`;
        qs('[data-dial-val]', dial).textContent = targetBand.toFixed(1);
        const { error } = await supabase.from('profiles').update({ target_band: targetBand }).eq('id', profile.id);
        if (error) toast(error.message, 'error');
        else { profile.target_band = targetBand; toast(`Target band updated to ${targetBand.toFixed(1)}`); }
      };
    }

    // Focus Space Shadowing Audio controls
    const playBtn = qs('#fs-play', root);
    const barFill = qs('.fs-bar-wrap > div', root);
    const pctEl = qs('#fs-pct', root);
    const updatePlayUi = () => {
      if (!playBtn) return;
      playBtn.className = `${playing ? 'neu-pressed text-[var(--bp-lime-start)]' : 'neu-raised-sm text-[var(--bp-ink-primary)]'} grid h-11 w-11 place-items-center rounded-full cursor-pointer`;
      playBtn.innerHTML = icon(playing ? 'pause' : 'play', 'h-5 w-5');
    };
    if (playBtn) {
      playBtn.onclick = () => {
        if (playing) { stopSpeech(); updatePlayUi(); return; }
        playing = true;
        progPct = 0;
        updatePlayUi();
        const c = SHADOW_CLIPS[clipIdx];
        if ('speechSynthesis' in window) {
          window.speechSynthesis.cancel();
          const u = new SpeechSynthesisUtterance(c.text);
          u.lang = 'en-GB';
          u.rate = 0.95;
          u.onend = () => { playing = false; clearInterval(progTimer); progPct = 100; if (barFill) barFill.style.width = '100%'; if (pctEl) pctEl.textContent = '100%'; updatePlayUi(); };
          window.speechSynthesis.speak(u);
        }
        progTimer = setInterval(() => {
          progPct = Math.min(96, progPct + 4);
          if (barFill) barFill.style.width = `${progPct}%`;
          if (pctEl) pctEl.textContent = `${progPct}%`;
        }, 450);
      };
    }
    const nextBtn = qs('#fs-next', root);
    if (nextBtn) {
      nextBtn.onclick = () => {
        stopSpeech();
        clipIdx = (clipIdx + 1) % SHADOW_CLIPS.length;
        const c = SHADOW_CLIPS[clipIdx];
        qs('#fs-title', root).textContent = c.title;
        qs('#fs-text', root).textContent = c.text;
        if (barFill) barFill.style.width = '0%';
        if (pctEl) pctEl.textContent = '0%';
        updatePlayUi();
      };
    }

    qsa('[data-done]', root).forEach((b) => {
      b.onclick = async () => {
        const { error } = await supabase.from('assignments').update({ status: 'submitted' }).eq('id', b.dataset.done);
        if (error) toast(error.message, 'error'); else draw();
      };
    });
  }

  await draw();
  return () => stopSpeech();
}

/* ---------- Band Progress ---------- */
export async function progressView(root, { profile }) {
  loading(root);
  const { data, error } = await supabase.from('attempts').select('band_score,completed_at,tests(skill)')
    .eq('user_id', profile.id).not('band_score', 'is', null).order('completed_at');
  if (error) { root.innerHTML = errorCard(error); return; }
  const by = Object.fromEntries(SKILLS.map((s) => [s, data.filter((x) => x.tests?.skill === s).map((x) => Number(x.band_score))]));
  const avgs = Object.fromEntries(SKILLS.map((s) => [s, average(by[s])]));
  const overall = overallBand(avgs);
  root.innerHTML = pageHeader('Band Progress', 'Track your official half-band progression across all 4 CDI skills.') + `
    <section class="mb-6 grid gap-5 md:grid-cols-3">
      <div class="stat"><p class="text-xs font-bold uppercase tracking-wider text-[var(--bp-ink-muted)]">Estimated overall band</p><p class="mt-2 font-display text-5xl font-bold">${fmtBand(overall)}</p></div>
      <div class="stat"><p class="text-xs font-bold uppercase tracking-wider text-[var(--bp-ink-muted)]">Target band</p><p class="mt-2 font-display text-5xl font-bold bp-lime-text">${fmtBand(profile.target_band)}</p></div>
      <div class="stat"><p class="text-xs font-bold uppercase tracking-wider text-[var(--bp-ink-muted)]">Gap to target</p><p class="mt-2 font-display text-5xl font-bold">${overall != null && profile.target_band != null ? Math.max(0, profile.target_band - overall).toFixed(1) : '–'}</p></div>
    </section>
    <section class="mb-6 grid gap-5 sm:grid-cols-2 lg:grid-cols-4">${SKILLS.map((s) => `
      <div class="stat"><p class="text-xs font-bold uppercase tracking-wider text-[var(--bp-ink-muted)]">${SKILL_LABEL[s]}</p>
        <p class="mt-2 font-display text-4xl font-bold">${fmtBand(by[s].length ? by[s][by[s].length - 1] : null)}</p>
        <p class="mt-1 text-xs text-[var(--bp-ink-secondary)]">${by[s].length ? `Avg ${fmtBand(avgs[s])} · ${by[s].length} graded` : 'No graded work yet'}</p></div>`).join('')}
    </section>
    <section class="card p-6"><h2 class="mb-3 font-display text-xl font-bold uppercase">Band Score Trajectory</h2>
      ${lineChart(data.map((x) => ({ skill: x.tests?.skill, band: x.band_score, at: x.completed_at })))}</section>`;
}

/* ---------- Graded Work & Feedback ---------- */
export async function feedbackView(root, { profile }) {
  loading(root);
  const { data, error } = await supabase.from('attempts')
    .select('id,status,band_score,raw_score,criteria_scores,teacher_feedback,teacher_audio_path,answers_json,completed_at,tests(title,skill,content_json)')
    .eq('user_id', profile.id).order('completed_at', { ascending: false });
  if (error) { root.innerHTML = errorCard(error); return; }
  const pending = data.filter((x) => x.status === 'pending_review');
  const done = data.filter((x) => x.status !== 'pending_review');
  const crit = (x) => (x.tests?.skill === 'speaking' ? SPEAKING_CRITERIA : WRITING_CRITERIA);

  const item = (x) => {
    const sk = x.tests?.skill;
    const head = `<div class="flex flex-wrap items-center gap-3"><div class="min-w-0 flex-1"><p class="font-semibold">${esc(x.tests?.title)}</p>
      <p class="mt-1 flex items-center gap-2 text-xs text-[var(--bp-ink-secondary)]">${skillChip(sk)} ${fmtDate(x.completed_at)}</p></div>
      <p class="font-display text-4xl font-bold bp-lime-text">${fmtBand(x.band_score)}</p></div>`;
    if (['reading', 'listening'].includes(sk)) {
      return `<li class="card p-5">${head}<p class="mt-2 font-mono text-xs text-[var(--bp-ink-secondary)]">${x.answers_json?.correct ?? '–'} / ${x.answers_json?.total ?? '–'} correct</p>
        ${x.answers_json?.results ? `<a class="btn btn-secondary mt-3 text-xs" href="#/student/review/${x.id}">Review answers</a>` : ''}</li>`;
    }
    const scores = x.criteria_scores || {};
    const essays = sk === 'writing' ? ['task1', 'task2'].filter((k) => x.answers_json?.[k]).map((k) => `
      <details class="mt-3"><summary class="cursor-pointer text-sm font-semibold">Your ${k === 'task1' ? 'Task 1' : 'Task 2'} (${x.answers_json.word_counts?.[k] ?? ''} words)</summary>
      <p class="reading-scale neu-inset mt-2 whitespace-pre-line rounded-2xl p-4">${esc(x.answers_json[k])}</p></details>`).join('') : '';
    return `<li class="card p-5" data-attempt="${x.id}">${head}
      <dl class="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">${crit(x).map((c) => `<div class="neu-inset rounded-2xl p-3"><dt class="text-[11px] font-bold uppercase text-[var(--bp-ink-muted)]">${c.label}</dt><dd class="font-display text-2xl font-bold">${fmtBand(scores[c.key])}</dd></div>`).join('')}</dl>
      ${x.teacher_feedback ? `<div class="neu-inset mt-4 rounded-2xl p-4"><p class="text-xs font-bold uppercase text-[var(--bp-ink-muted)]">Tutor Comments</p><p class="mt-1 whitespace-pre-line text-sm">${esc(x.teacher_feedback)}</p></div>` : ''}
      ${essays}
      ${sk === 'speaking' ? `<div class="mt-3 space-y-2" data-audio><button class="btn btn-secondary text-xs" data-load="${x.id}">Load recordings${x.teacher_audio_path ? ' &amp; tutor voice note' : ''}</button></div>` : ''}</li>`;
  };

  root.innerHTML = pageHeader('Graded Work & Feedback', 'Tutor rubrics for Writing & Speaking, plus auto-graded Reading & Listening reviews.') +
    (pending.length ? `<section class="mb-8"><h2 class="mb-3 font-display text-xl font-bold uppercase">Awaiting Tutor Review</h2><ul class="space-y-3">${pending.map((x) =>
      `<li class="card flex items-center gap-3 p-4"><span class="min-w-0 flex-1 font-medium">${esc(x.tests?.title)} · ${fmtDate(x.completed_at)}</span>${statusChip('pending_review')}</li>`).join('')}</ul></section>` : '') +
    `<section><h2 class="mb-3 font-display text-xl font-bold uppercase">Graded Attempts</h2>${done.length ? `<ul class="space-y-4">${done.map(item).join('')}</ul>` : emptyCard('No graded attempts yet.')}</section>`;

  qsa('[data-load]', root).forEach((b) => {
    b.onclick = async () => {
      const x = data.find((d) => d.id === b.dataset.load);
      b.disabled = true; b.textContent = 'Loading…';
      try {
        const parts = Object.entries(x.answers_json?.paths || {});
        const urls = await Promise.all(parts.map(([, p]) => getSignedUrl('speaking-recordings', p)));
        const tv = x.teacher_audio_path ? await getSignedUrl('speaking-recordings', x.teacher_audio_path) : null;
        b.closest('[data-audio]').innerHTML = parts.map(([n], i) => `<div><p class="text-xs font-semibold text-[var(--bp-ink-muted)]">Your Part ${n}</p><audio controls class="mt-1 w-full" src="${urls[i]}"></audio></div>`).join('') +
          (tv ? `<div><p class="text-xs font-bold text-[var(--bp-lime-start)]">Tutor Voice Note</p><audio controls class="mt-1 w-full" src="${tv}"></audio></div>` : '');
      } catch (e) { toast(e.message, 'error'); b.disabled = false; b.textContent = 'Try again'; }
    };
  });
}

/* ---------- Error Notebook (Mistake Vault) ---------- */
export async function mistakesView(root, { profile }) {
  loading(root);
  const { data, error } = await supabase.from('mistake_logs')
    .select('id,attempt_id,skill,question_type,error_category,created_at,attempts(completed_at,tests(title))')
    .eq('user_id', profile.id).order('created_at', { ascending: false });
  if (error) { root.innerHTML = errorCard(error); return; }
  let skill = 'all';
  let type = 'all';
  const draw = () => {
    const list = data.filter((m) => (skill === 'all' || m.skill === skill) && (type === 'all' || m.question_type === type));
    const types = [...new Set(data.filter((m) => skill === 'all' || m.skill === skill).map((m) => m.question_type))].sort();
    const grouped = {};
    list.forEach((m) => (grouped[m.question_type] ||= []).push(m));
    const pill = (v, cur, attr) => `<button class="btn ${v === cur ? 'neu-lime-pill' : 'neu-raised-sm text-[var(--bp-ink-secondary)]'} px-3.5 py-1.5 text-xs" ${attr}="${esc(v)}">${esc(v === 'all' ? 'All' : (SKILL_LABEL[v] || v))}</button>`;
    root.innerHTML = pageHeader('Error Notebook', 'Every Reading & Listening mistake grouped by question trap and root cause.') +
      `<div class="mb-3 flex flex-wrap gap-2">${['all', 'listening', 'reading'].map((v) => pill(v, skill, 'data-skill')).join('')}</div>
       <div class="mb-6 flex flex-wrap gap-2">${['all', ...types].map((v) => pill(v, type, 'data-type')).join('')}</div>` +
      (Object.keys(grouped).length ? Object.entries(grouped).sort((a, b) => b[1].length - a[1].length).map(([qt, items]) => {
        const cats = {};
        items.forEach((m) => { cats[m.error_category] = (cats[m.error_category] || 0) + 1; });
        return `<section class="card mb-5 p-5"><div class="flex flex-wrap items-center gap-2.5"><h2 class="font-display text-xl font-bold uppercase">${esc(qt)}</h2>
          <span class="chip neu-pressed text-[var(--bp-danger)]">${items.length} missed</span>
          ${Object.entries(cats).map(([c, n]) => `<span class="chip neu-raised-sm text-[var(--bp-ink-secondary)]">${esc(c.replace('_', ' '))} · ${n}</span>`).join('')}</div>
          <ul class="mt-4 space-y-2">${items.slice(0, 15).map((m) => `<li class="neu-inset-sm flex flex-wrap items-center gap-3 rounded-2xl px-4 py-2.5 text-sm">
            <span class="min-w-0 flex-1 font-medium">${esc(m.attempts?.tests?.title || 'Test')} · <span class="text-xs text-[var(--bp-ink-muted)]">${fmtDate(m.attempts?.completed_at || m.created_at)}</span></span>
            <span class="chip neu-raised-sm text-xs text-[var(--bp-amber)]">${esc(m.error_category.replace('_', ' '))}</span>
            <a class="btn btn-secondary px-3 py-1 text-xs" href="#/student/review/${m.attempt_id}">Retry / Review</a></li>`).join('')}</ul></section>`;
      }).join('') : emptyCard('No mistakes logged yet. Complete a Reading or Listening mock to populate your Error Notebook.'));
    qsa('[data-skill]', root).forEach((b) => { b.onclick = () => { skill = b.dataset.skill; type = 'all'; draw(); }; });
    qsa('[data-type]', root).forEach((b) => { b.onclick = () => { type = b.dataset.type; draw(); }; });
  };
  draw();
}
