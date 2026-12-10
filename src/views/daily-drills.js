import { esc, qs, qsa, toast } from '../lib/ui.js';
import { icon } from '../lib/icons.js';
import { neuToggleHtml, neuProgressHtml } from '../lib/neu.js';
import { DRILL_MODULES } from '../lib/drillModules.js';
import { autoVerifyPracticeSet } from '../lib/todo-engine.js';

function copyText(text) {
  if (navigator.clipboard?.writeText) {
    navigator.clipboard.writeText(text).catch(() => {});
    return;
  }
  const ta = document.createElement('textarea');
  ta.value = text;
  document.body.appendChild(ta);
  ta.select();
  document.execCommand('copy');
  document.body.removeChild(ta);
}

const STAGE_TABS = [
  ['script', '1. Script & Listen'],
  ['vocab', '2. Vocab & Idioms'],
  ['grammar', '3. Band 8+ Grammar'],
  ['drills', '4. Practice Set'],
];

export async function dailyDrillsView(root, { params = [], profile = null, skillFilter = 'all' } = {}) {
  const modules = skillFilter === 'all'
    ? DRILL_MODULES
    : DRILL_MODULES.filter((m) => (m.skill || 'listening') === skillFilter);
  const activeList = modules.length ? modules : DRILL_MODULES;
  const initialSlug = params[0] || '';
  let modIdx = Math.max(0, activeList.findIndex((m) => m.id === initialSlug));
  if (modIdx < 0) modIdx = 0;
  let showList = !initialSlug;

  const stateMap = new Map();
  function getState(mod) {
    if (!stateMap.has(mod.id)) {
      stateMap.set(mod.id, {
        activeStage: 'script',
        activeChapter: 0,
        scriptHidden: false,
        vocabQuery: '',
        activeRecall: false,
        mastered: new Set(),
        gapValues: mod.drill1.items.map(() => ''),
        gapChecked: false,
        gapScore: 0,
        answerKeyOpen: false,
        transformValues: mod.drill2.items.map(() => ''),
        modelsOpen: false,
        modelsViewed: false,
        simMode: mod.drill3.modes[0].id,
        editorText: '',
        typingStart: null,
      });
    }
    return stateMap.get(mod.id);
  }

  let timerBase = activeList[modIdx].timerDefault;
  let timerSecs = timerBase;
  let timerHandle = null;
  let isDocked = false;
  let dockedEl = null;

  const stopTimer = () => {
    if (timerHandle) { clearInterval(timerHandle); timerHandle = null; }
  };

  const cleanupDock = () => {
    if (dockedEl && dockedEl.parentNode === document.body) dockedEl.remove();
    dockedEl = null;
    isDocked = false;
  };

  function syncRecallToggle(active) {
    const tgl = qs('#dd-recall-toggle', root);
    if (!tgl) return;
    tgl.setAttribute('aria-checked', String(active));
    const knob = tgl.querySelector('span');
    if (knob) {
      knob.className = `block h-6 w-6 rounded-full transition-transform duration-200 ${
        active ? 'translate-x-6 neu-lime-pill' : 'translate-x-0 neu-raised-sm'
      }`;
    }
  }

  const onKeyDown = (e) => {
    if (e.key === 'Escape') {
      const st = getState(activeList[modIdx]);
      if (st.activeRecall) {
        st.activeRecall = false;
        syncRecallToggle(false);
        qs('#dd-vocab-wrap', root)?.classList.remove('bp-recall-active');
        qsa('[data-recall-hint]', root).forEach((el) => el.remove());
        qsa('[data-vocab-card]', root).forEach((el) => el.classList.remove('cursor-pointer', 'is-revealed'));
        toast('Self-test blur cleared');
      }
    }
  };
  document.addEventListener('keydown', onKeyDown);

  const fmtTimer = (sec) => `${String(Math.floor(sec / 60)).padStart(2, '0')}:${String(sec % 60).padStart(2, '0')}`;

  function updateTimerUi() {
    const disp = qs('#dd-timer-disp', root);
    const btn = qs('#dd-timer-toggle', root);
    if (disp) {
      disp.textContent = fmtTimer(timerSecs);
      disp.classList.toggle('text-[var(--bp-danger)]', timerSecs === 0);
      disp.classList.toggle('text-[var(--bp-amber)]', timerSecs > 0 && timerSecs <= 15);
    }
    if (btn) btn.innerHTML = icon(timerHandle ? 'pause' : 'play', 'h-3.5 w-3.5');
  }

  function startOrPauseTimer() {
    if (timerHandle) stopTimer();
    else {
      if (timerSecs === 0) timerSecs = timerBase;
      timerHandle = setInterval(() => {
        if (timerSecs > 0) { timerSecs -= 1; updateTimerUi(); }
        else { stopTimer(); updateTimerUi(); toast('Timer complete!'); }
      }, 1000);
    }
    updateTimerUi();
  }

  function applyTimerPreset(seconds, autoStart = false) {
    stopTimer();
    timerBase = seconds;
    timerSecs = seconds;
    updateTimerUi();
    if (autoStart) startOrPauseTimer();
  }

  function calcMastery(mod, st) {
    const vocabPct = (st.mastered.size / mod.vocabulary.length) * 30;
    const d1Pct = (st.gapScore / mod.drill1.items.length) * 30;
    const filledD2 = st.transformValues.filter((v) => v.trim().length > 10).length;
    const d2Pct = st.modelsViewed ? 15 : (filledD2 / mod.drill2.items.length) * 15;
    const words = st.editorText.trim() ? st.editorText.trim().split(/\s+/).length : 0;
    const modeObj = mod.drill3.modes.find((m) => m.id === st.simMode) || mod.drill3.modes[0];
    const simPct = Math.min(1, words / modeObj.targetWords) * 25;
    return Math.round(vocabPct + d1Pct + d2Pct + simPct);
  }

  function refreshMasteryUi(mod, st) {
    const pct = calcMastery(mod, st);
    const txt = qs('#dd-mastery-pct', root);
    const fill = qs('.dd-mastery-bar > div', root);
    if (txt) txt.textContent = `${pct}%`;
    if (fill) fill.style.width = `${pct}%`;
  }

  function getRadarTargets(mod) {
    const vocabTargets = mod.vocabulary.map((v) => ({ id: `v-${v.id}`, label: v.term, regex: v.regex }));
    const idiomTargets = mod.drill3.trackIdioms
      ? mod.idioms.map((i) => ({ id: `i-${i.id}`, label: i.phrase.replace(/\s*\(.*?\)/g, '').replace(/\s*\[.*?\]/g, ''), regex: i.regex }))
      : [];
    const gramTargets = mod.drill3.trackGrammar
      ? mod.grammarFrames.map((g) => ({ id: `g-${g.id}`, label: g.shortLabel, regex: g.regex }))
      : [];
    return { primary: [...vocabTargets, ...idiomTargets], grammar: gramTargets };
  }

  function draw() {
    cleanupDock();

    if (showList) {
      const listHeading = skillFilter === 'listening'
        ? 'Listening Podcasts'
        : skillFilter === 'reading'
          ? 'Reading Articles'
          : 'Practice Sets';
      const listIcon = skillFilter === 'reading' ? 'article' : 'podcast';
      root.innerHTML = `
        <section class="bp-enter neu-card space-y-4 p-4 sm:p-6">
          <div class="flex items-center justify-between gap-3">
            <div class="flex items-center gap-3">
              <span class="skill-icon-well">${icon(listIcon, 'h-4 w-4')}</span>
              <h2 class="text-lg font-bold tracking-tight text-[var(--bp-ink-primary)]">${listHeading}</h2>
            </div>
            <span class="pill pill-well tnum">${activeList.length}</span>
          </div>

          <ul class="space-y-2.5">
            ${activeList.map((m, idx) => {
              const isArt = m.skill === 'reading';
              return `
                <li>
                  <button type="button" data-open-mod="${idx}"
                    class="neu-inset-sm flex w-full flex-col gap-3 rounded-2xl p-4 text-left transition-all duration-150 hover:neu-raised-sm active:scale-[0.99] sm:flex-row sm:items-center sm:justify-between cursor-pointer">
                    <div class="flex min-w-0 flex-1 items-start gap-3.5 sm:items-center">
                      <span class="skill-icon-well shrink-0">${icon(isArt ? 'article' : 'podcast', 'h-4 w-4')}</span>
                      <div class="min-w-0 flex-1 space-y-1">
                        <div class="flex flex-wrap items-center gap-2">
                          <span class="text-sm font-bold text-[var(--bp-ink-primary)]">${esc(m.title)}</span>
                          <span class="pill pill-lime text-[10px]">${isArt ? 'Article' : 'Podcast'}</span>
                        </div>
                        <p class="line-clamp-2 text-xs text-[var(--bp-ink-secondary)]">${esc(m.description)}</p>
                        <p class="font-mono text-[10.5px] text-[var(--bp-ink-muted)]">${esc(m.statsLabel)}</p>
                      </div>
                    </div>
                    <span class="btn btn-lime btn-sm shrink-0 self-start sm:self-center">
                      <span>Open</span>${icon('arrowRight', 'h-3.5 w-3.5')}
                    </span>
                  </button>
                </li>`;
            }).join('')}
          </ul>
        </section>`;

      qsa('[data-open-mod]', root).forEach((btn) => {
        btn.onclick = () => {
          modIdx = Number(btn.dataset.openMod);
          showList = false;
          applyTimerPreset(activeList[modIdx].timerDefault, false);
          draw();
        };
      });
      return;
    }

    const mod = activeList[modIdx];
    const st = getState(mod);
    const mastery = calcMastery(mod, st);
    const modeObj = mod.drill3.modes.find((m) => m.id === st.simMode) || mod.drill3.modes[0];
    const radar = getRadarTargets(mod);
    const isReadingMod = !mod.youtubeId;
    const stageTabs = STAGE_TABS.map(([id, lbl]) => (
      id === 'script' && isReadingMod ? ['script', '1. Article & Notes'] : [id, lbl]
    ));

    root.innerHTML = `
      <div class="space-y-5">
        <!-- Compact Focus Mode Toolbar: Back to List + Switcher + Timer + Mastery -->
        <section class="bp-enter neu-raised flex flex-col gap-3 rounded-[20px] p-3.5 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between sm:rounded-[22px] sm:px-4 sm:py-3">
          <div class="no-scrollbar flex flex-nowrap items-center gap-2 overflow-x-auto pb-0.5 sm:flex-wrap sm:pb-0" role="tablist" aria-label="Practice Sets">
            <button type="button" id="dd-back-list" class="btn btn-neu shrink-0 px-3 py-1.5 text-xs">
              ${icon('arrowLeft', 'h-3.5 w-3.5')}<span>All ${skillFilter === 'listening' ? 'Podcasts' : skillFilter === 'reading' ? 'Articles' : 'Sets'}</span>
            </button>
            ${activeList.length > 1 ? activeList.map((m, idx) => `
              <button type="button" role="tab" aria-selected="${idx === modIdx}" data-mod="${idx}"
                class="btn shrink-0 ${idx === modIdx ? 'neu-lime-pill' : 'neu-raised-sm text-[var(--bp-ink-secondary)]'} px-3.5 py-2 text-xs sm:py-1.5">
                ${icon(m.skill === 'reading' ? 'article' : 'podcast', 'h-3.5 w-3.5 shrink-0')}<span>${esc(m.shortTitle)}</span>
              </button>`).join('') : ''}
          </div>

          <div class="flex items-center justify-between gap-2 sm:justify-end sm:gap-3">
            <!-- Countdown Timer -->
            <div class="neu-inset flex items-center gap-1.5 rounded-2xl px-2.5 py-1">
              <span class="font-mono text-xs font-bold tabular-nums text-[var(--bp-ink-primary)]" id="dd-timer-disp">${fmtTimer(timerSecs)}</span>
              <button type="button" id="dd-timer-toggle" class="neu-raised-sm grid h-6 w-6 place-items-center rounded-full text-[var(--bp-ink-primary)] cursor-pointer" aria-label="Start or pause timer">
                ${icon(timerHandle ? 'pause' : 'play', 'h-3.5 w-3.5')}
              </button>
              <button type="button" id="dd-timer-reset" class="neu-raised-sm grid h-6 w-6 place-items-center rounded-full text-[var(--bp-ink-secondary)] cursor-pointer" aria-label="Reset timer">
                ${icon('refresh', 'h-3.5 w-3.5')}
              </button>
              <div class="hidden items-center gap-1 border-l border-[var(--bp-border)] pl-1.5 sm:flex">
                ${mod.timerPresets.map((p) => `<button type="button" data-timer-preset="${p.seconds}" class="rounded-lg px-1.5 py-0.5 font-mono text-[10px] font-bold text-[var(--bp-ink-secondary)] hover:text-[var(--bp-ink-primary)] cursor-pointer">${p.label}</button>`).join('')}
              </div>
            </div>

            <!-- Mastery Meter -->
            <div class="flex items-center gap-2">
              <div class="w-16">${neuProgressHtml(mastery, 100, 'dd-mastery-bar')}</div>
              <span id="dd-mastery-pct" class="font-mono text-xs font-bold text-[var(--bp-ink-primary)]">${mastery}%</span>
            </div>
          </div>
        </section>

        <!-- Focus Split Workspace: Sticky Video Column (Left) + 4-Stage Tabbed Handout (Right) -->
        <div class="grid grid-cols-1 items-start gap-6 lg:grid-cols-12">
          <!-- Left Sticky Video & Chapters Column (5 cols on desktop) -->
          <aside class="bp-enter bp-delay-1 space-y-4 lg:sticky lg:top-20 lg:col-span-5">
            <div class="neu-raised space-y-3 rounded-[24px] p-4">
              <div class="flex items-center justify-between gap-2">
                <h1 class="truncate font-display text-lg font-bold uppercase text-[var(--bp-ink-primary)]">${esc(mod.title)}</h1>
                ${isReadingMod ? `<span class="chip neu-lime-pill shrink-0 font-mono text-[10px]">Article</span>` : `
                <div class="flex shrink-0 items-center gap-1.5">
                  <button type="button" id="dd-pin-video" class="neu-raised-sm rounded-xl px-2.5 py-1 text-[11px] font-semibold text-[var(--bp-ink-secondary)] hover:text-[var(--bp-ink-primary)] cursor-pointer" title="Pin floating mini-player">Pin</button>
                  <a href="${esc(mod.youtubeUrl)}" target="_blank" rel="noopener noreferrer" class="neu-raised-sm rounded-xl px-2.5 py-1 text-[11px] font-semibold text-[var(--bp-ink-secondary)] hover:text-[var(--bp-ink-primary)]">YT ↗</a>
                </div>`}
              </div>

              ${isReadingMod ? `
                <div class="neu-inset space-y-2.5 rounded-2xl p-4">
                  <p class="font-mono text-[10px] font-bold uppercase tracking-widest text-[var(--bp-lime-start)]">${esc(mod.kicker)}</p>
                  <p class="text-xs leading-relaxed text-[var(--bp-ink-secondary)]">${esc(mod.description)}</p>
                  <div class="flex flex-wrap gap-1.5 pt-1">
                    ${(mod.badges || []).map((b) => `<span class="chip neu-raised-sm font-mono text-[10px]">${esc(b)}</span>`).join('')}
                  </div>
                </div>` : `
              <!-- 16:9 YouTube Player Slot (stays mounted while switching right-hand tabs) -->
              <div id="dd-video-slot" class="neu-inset flex min-h-[190px] items-center justify-center rounded-2xl p-1">
                <div id="dd-dock-placeholder" class="hidden p-5 text-center">
                  <p class="font-mono text-xs text-[var(--bp-ink-muted)]">Video pinned to bottom-right Mini-Player.</p>
                  <button type="button" id="dd-unpin-inline" class="btn btn-secondary mt-2.5 text-xs">Return Here</button>
                </div>
                <div id="dd-video-frame" class="w-full overflow-hidden rounded-2xl bg-[var(--bp-surface)]">
                  <div id="dd-dock-bar" class="hidden items-center justify-between bg-[var(--bp-surface)] px-3 py-2 font-mono text-[11px] font-bold text-[var(--bp-ink-primary)]">
                    <span class="truncate">▶ ${esc(mod.dockLabel)}</span>
                    <button type="button" id="dd-unpin-bar" class="neu-raised-sm rounded-lg px-2 py-0.5 text-[11px] cursor-pointer">✕</button>
                  </div>
                  <div class="aspect-video w-full">
                    <iframe id="dd-yt-iframe" class="h-full w-full border-0"
                      src="https://www.youtube.com/embed/${mod.youtubeId}?enablejsapi=1&rel=0"
                      title="${esc(mod.title)}"
                      allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
                      allowfullscreen></iframe>
                  </div>
                </div>
              </div>`}

              <!-- Chapter Timestamp Buttons -->
              <div class="space-y-1.5">
                <p class="font-mono text-[10px] font-bold uppercase tracking-widest text-[var(--bp-ink-muted)]">Chapters</p>
                <div class="grid grid-cols-1 gap-1.5 sm:grid-cols-2 lg:grid-cols-1">
                  ${mod.chapters.map((ch, idx) => `
                    <button type="button" data-chapter="${idx}" data-sec="${ch.seconds}"
                      class="${idx === st.activeChapter ? 'neu-pressed' : 'neu-raised-sm'} flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left transition-all duration-150 active:scale-[0.98] cursor-pointer">
                      <span class="chip neu-lime-pill shrink-0 font-mono text-[10px]">${esc(ch.time)}</span>
                      <span class="min-w-0 flex-1 truncate text-xs font-semibold text-[var(--bp-ink-primary)]">${esc(ch.title)}</span>
                    </button>`).join('')}
                </div>
              </div>
            </div>
          </aside>

          <!-- Right 4-Stage Tabbed Handout Workspace (7 cols on desktop) -->
          <div class="bp-enter bp-delay-2 min-w-0 space-y-5 lg:col-span-7">
            <!-- 4 Clean Inner Stage Tabs -->
            <div class="neu-inset grid grid-cols-2 gap-1.5 rounded-2xl p-1.5 sm:grid-cols-4" role="tablist" aria-label="Practice Set stages">
              ${stageTabs.map(([id, lbl]) => `
                <button type="button" role="tab" data-stage-tab="${id}" aria-selected="${st.activeStage === id}"
                  class="rounded-xl px-3 py-2 text-xs font-semibold transition-all cursor-pointer ${st.activeStage === id ? 'neu-lime-pill' : 'text-[var(--bp-ink-secondary)] hover:text-[var(--bp-ink-primary)]'}">
                  ${lbl}
                </button>`).join('')}
            </div>

            <!-- STAGE 1: SCRIPT & LISTEN / ARTICLE PASSAGE -->
            <section data-stage-panel="script" class="${st.activeStage === 'script' ? '' : 'hidden'} space-y-4">
              ${!isReadingMod ? `
                <div class="neu-raised flex flex-wrap items-center justify-between gap-2 rounded-[20px] px-4 py-3">
                  <span class="font-mono text-[11px] font-bold uppercase tracking-wider text-[var(--bp-lime-start)]">${esc(mod.source)}</span>
                  <span class="font-mono text-[11px] text-[var(--bp-ink-muted)]">${esc(mod.statsLabel)}</span>
                </div>` : ''}

              ${mod.transcript ? `
                <div class="neu-raised space-y-3 rounded-[24px] p-4 sm:p-5">
                  <div class="flex flex-wrap items-center justify-between gap-2">
                    <div class="flex items-center gap-2">
                      <h2 class="font-display text-base font-bold uppercase text-[var(--bp-ink-primary)] sm:text-lg">${isReadingMod ? 'Article Passage' : 'Transcript'}</h2>
                      <span class="pill pill-well font-mono text-[10px]">${mod.transcript.length} ${isReadingMod ? 'sections' : 'lines'}</span>
                    </div>
                    ${isReadingMod ? '' : `
                      <button type="button" id="dd-toggle-script" class="btn btn-secondary px-3 py-1 text-xs">
                        ${st.scriptHidden ? 'Show Transcript' : 'Hide Transcript'}
                      </button>`}
                  </div>
                  <div id="dd-script-body" class="${st.scriptHidden ? 'hidden' : 'neu-inset max-h-[300px] overflow-y-auto rounded-2xl p-3.5 sm:max-h-[390px] sm:p-4'}">
                    ${isReadingMod
                      ? `<div class="space-y-4">
                          ${mod.transcript.map((line, pIdx) => `
                            <article data-para-idx="${pIdx}" class="space-y-1">
                              <span class="inline-block font-mono text-[10px] font-bold uppercase tracking-widest text-[var(--lime-ink)]">${esc(line.speaker)}</span>
                              <p class="text-[14.5px] leading-relaxed text-[var(--bp-ink-primary)] sm:text-[15px]">${line.html}</p>
                            </article>`).join('')}
                        </div>`
                      : `<div class="divide-y divide-[var(--line)]">
                          ${mod.transcript.map((line) => `
                            <div class="flex flex-col gap-0.5 py-2 first:pt-0 last:pb-0 sm:flex-row sm:items-baseline sm:gap-3">
                              <span class="w-12 shrink-0 font-mono text-[10px] font-bold uppercase tracking-wider ${line.role === 'alex' ? 'text-[var(--lime-ink)]' : 'text-[var(--bp-teacher)]'}">${esc(line.speaker)}</span>
                              <p class="text-[13.5px] leading-snug text-[var(--bp-ink-primary)]">${line.html}</p>
                            </div>`).join('')}
                        </div>`}
                  </div>
                </div>` : `
                <div class="neu-raised space-y-3 rounded-[24px] p-4 sm:p-5">
                  <h2 class="font-display text-base font-bold uppercase text-[var(--bp-ink-primary)]">Listening Guide</h2>
                  <div class="neu-inset max-h-[300px] space-y-2 overflow-y-auto rounded-2xl p-3.5 sm:max-h-[380px]">
                    ${mod.chapters.map((ch) => `
                      <div class="border-b border-[var(--line)] pb-2 last:border-b-0 last:pb-0">
                        <p class="font-mono text-xs font-bold text-[var(--lime-ink)]">${esc(ch.time)} · ${esc(ch.title)}</p>
                        <p class="mt-0.5 text-xs leading-relaxed text-[var(--bp-ink-secondary)]">${esc(ch.cue)}</p>
                      </div>`).join('')}
                  </div>
                </div>`}

              <div class="flex justify-end">
                <button type="button" data-go-stage="vocab" class="btn btn-primary px-5 py-2.5 text-xs">
                  <span>Next: Vocab &amp; Idioms</span>${icon('arrowRight', 'h-4 w-4')}
                </button>
              </div>
            </section>

            <!-- STAGE 2: VOCAB & IDIOMS -->
            <section data-stage-panel="vocab" class="${st.activeStage === 'vocab' ? '' : 'hidden'} space-y-5">
              <div class="neu-raised space-y-4 rounded-[24px] p-5 sm:p-6">
                <div class="flex flex-wrap items-center justify-between gap-3">
                  <h2 class="font-display text-xl font-bold uppercase text-[var(--bp-ink-primary)]">${esc(mod.vocabTitle)}</h2>
                  <div class="flex flex-wrap items-center gap-3">
                    <input id="dd-vocab-search" type="search" class="input w-44 text-xs" placeholder="Filter terms…" value="${esc(st.vocabQuery)}">
                    <div class="flex items-center gap-2">
                      <span class="text-xs font-bold uppercase tracking-wider text-[var(--bp-ink-muted)]">Self-Test Blur</span>
                      ${neuToggleHtml({ id: 'dd-recall-toggle', checked: st.activeRecall, label: 'Hide definitions for active recall' })}
                    </div>
                  </div>
                </div>
                <div id="dd-vocab-wrap" class="${st.activeRecall ? 'bp-recall-active' : ''} grid grid-cols-1 gap-4 sm:grid-cols-2"></div>
              </div>

              <div class="neu-raised space-y-4 rounded-[24px] p-5 sm:p-6">
                <h2 class="font-display text-xl font-bold uppercase text-[var(--bp-ink-primary)]">${esc(mod.idiomsTitle)}</h2>
                <div class="space-y-3">
                  ${mod.idioms.map((item) => `
                    <article class="neu-inset-sm space-y-2 rounded-2xl p-4">
                      <div class="flex flex-wrap items-center justify-between gap-2">
                        <h3 class="font-display text-lg font-bold text-[var(--bp-ink-primary)]">“${esc(item.phrase)}”</h3>
                        <span class="chip neu-raised-sm font-mono text-[10px] text-[var(--bp-amber)]">${esc(mod.idiomTag)}</span>
                      </div>
                      <p class="reading-scale text-[var(--bp-ink-secondary)]">${esc(item.meaning)}</p>
                      <p class="reading-scale rounded-xl bg-[var(--bp-surface)] p-3 text-[var(--bp-ink-primary)]"><em>"${item.ielts}"</em></p>
                    </article>`).join('')}
                </div>
              </div>

              <div class="flex justify-end">
                <button type="button" data-go-stage="grammar" class="btn btn-primary px-5 py-2.5 text-xs">
                  <span>Next: Band 8+ Grammar</span>${icon('arrowRight', 'h-4 w-4')}
                </button>
              </div>
            </section>

            <!-- STAGE 3: BAND 8+ GRAMMAR -->
            <section data-stage-panel="grammar" class="${st.activeStage === 'grammar' ? '' : 'hidden'} space-y-4">
              <div class="space-y-4">
                ${mod.grammarFrames.map((g) => `
                  <article class="neu-raised space-y-3 rounded-[24px] p-5 sm:p-6">
                    <div class="flex flex-wrap items-center justify-between gap-2">
                      <h2 class="font-display text-lg font-bold text-[var(--bp-ink-primary)]">${esc(g.title)}</h2>
                      <span class="chip neu-pressed font-mono text-[10px] text-[var(--bp-lime-start)]">GRA Band 8.0+</span>
                    </div>
                    <div class="neu-inset-sm rounded-xl px-3.5 py-2 font-mono text-xs font-bold text-[var(--bp-lime-start)]">${esc(g.formula)}</div>
                    <p class="text-sm text-[var(--bp-ink-secondary)]"><strong class="text-[var(--bp-ink-primary)]">Function:</strong> ${esc(g.func)}</p>
                    <div class="neu-inset-sm rounded-2xl p-3.5">
                      <span class="mb-1 block font-mono text-[10px] font-bold uppercase tracking-wider text-[var(--bp-lime-start)]">IELTS Band 8.0+ Model</span>
                      <p class="reading-scale text-[var(--bp-ink-primary)]">"${g.ielts}"</p>
                    </div>
                  </article>`).join('')}
              </div>

              <div class="flex justify-end">
                <button type="button" data-go-stage="drills" class="btn btn-primary px-5 py-2.5 text-xs">
                  <span>Next: Practice Set</span>${icon('arrowRight', 'h-4 w-4')}
                </button>
              </div>
            </section>

            <!-- STAGE 4: PRACTICE DRILLS -->
            <section data-stage-panel="drills" class="${st.activeStage === 'drills' ? '' : 'hidden'} space-y-5">
              <!-- Drill 1: Spelling-Sensitive Gap-Fill -->
              <div class="neu-raised space-y-4 rounded-[24px] p-5 sm:p-6">
                <div class="flex flex-wrap items-center justify-between gap-2">
                  <h2 class="font-display text-xl font-bold uppercase text-[var(--bp-ink-primary)]">Gap-Fill · ${esc(mod.drill1.title)}</h2>
                  <span id="dd-d1-score" class="chip ${st.gapChecked && st.gapScore === mod.drill1.items.length ? 'neu-lime-pill' : 'neu-inset-sm'} font-mono text-xs">
                    ${st.gapChecked ? st.gapScore : '—'} / ${mod.drill1.items.length}
                  </span>
                </div>

                <div class="neu-inset flex flex-wrap items-center gap-1.5 rounded-2xl p-3">
                  <span class="font-mono text-[10px] font-bold uppercase text-[var(--bp-ink-muted)]">Word Bank:</span>
                  ${mod.drill1.wordBank.map((w) => `<button type="button" data-copy-word="${esc(w)}" class="neu-raised-sm rounded-xl px-2.5 py-1 font-mono text-xs font-semibold text-[var(--bp-ink-primary)] cursor-pointer">${esc(w)}</button>`).join('')}
                </div>

                <div class="space-y-3">
                  ${mod.drill1.items.map((item, i) => {
                    const val = st.gapValues[i] || '';
                    const isOk = st.gapChecked && val.trim().toLowerCase() === item.answer.toLowerCase();
                    const isBad = st.gapChecked && !isOk;
                    return `
                    <div class="neu-inset-sm reading-scale rounded-2xl p-4 text-[var(--bp-ink-primary)]">
                      <span class="mr-1.5 font-mono text-xs font-bold text-[var(--bp-lime-start)]">0${i + 1}.</span>
                      <span>${esc(item.before)}</span>
                      <input type="text" data-gap-in="${i}" value="${esc(val)}" autocomplete="off" spellcheck="false" placeholder="type answer…"
                        class="input my-1.5 block w-full py-1.5 font-mono text-sm sm:mx-1 sm:my-0 sm:inline-block sm:w-40 sm:py-1 ${isOk ? 'ring-2 ring-[var(--bp-lime-start)]' : isBad ? 'ring-2 ring-[var(--bp-danger)]' : ''}">
                      <span data-gap-mark="${i}" class="mr-1 font-mono text-xs font-bold ${isOk ? 'text-[var(--bp-lime-start)]' : isBad ? 'text-[var(--bp-danger)]' : 'hidden'}">${isOk ? '✓' : isBad ? '✕' : ''}</span>
                      <span>${esc(item.after)}</span>
                    </div>`;
                  }).join('')}
                </div>

                <div id="dd-d1-key" class="${st.answerKeyOpen ? '' : 'hidden'} neu-inset rounded-2xl p-3.5 text-xs">
                  <div class="flex flex-wrap gap-x-4 gap-y-1 font-mono text-[var(--bp-ink-primary)]">
                    ${mod.drill1.items.map((it, idx) => `<span>${idx + 1}. <strong>${esc(it.answer)}</strong></span>`).join('')}
                  </div>
                </div>

                <div class="flex flex-wrap gap-2">
                  <button type="button" id="dd-d1-check" class="btn btn-primary px-4 py-2 text-xs">Check Spelling</button>
                  <button type="button" id="dd-d1-toggle-key" class="btn btn-secondary px-3 py-2 text-xs">${st.answerKeyOpen ? 'Hide Key' : 'Answer Key'}</button>
                  <button type="button" id="dd-d1-reset" class="btn btn-secondary px-3 py-2 text-xs">Reset</button>
                </div>
              </div>

              <!-- Drill 2: Band 8+ Upgrade (collapsible details to keep screen uncluttered) -->
              <details class="neu-raised rounded-[24px] p-5 sm:p-6">
                <summary class="flex cursor-pointer list-none items-center justify-between gap-2 font-display text-lg font-bold uppercase text-[var(--bp-ink-primary)]">
                  <span>Sentence Upgrade · ${esc(mod.drill2.title)}</span>
                  <span class="chip neu-inset-sm font-mono text-[10px]">Optional</span>
                </summary>
                <div class="mt-4 space-y-3">
                  ${mod.drill2.items.map((item, i) => `
                    <div class="neu-inset-sm space-y-2 rounded-2xl p-4">
                      <p class="text-sm font-medium text-[var(--bp-ink-primary)]"><span class="mr-1.5 font-mono text-xs font-bold text-[var(--bp-lime-start)]">0${i + 1}.</span>${esc(item.basic)}</p>
                      <textarea data-d2-in="${i}" rows="2" class="input text-sm" placeholder="Upgrade using ${esc(item.target)}…">${esc(st.transformValues[i] || '')}</textarea>
                      <div data-d2-model="${i}" class="${st.modelsOpen ? '' : 'hidden'} neu-raised-sm rounded-xl p-3 text-sm text-[var(--bp-ink-primary)]">
                        <p class="reading-scale">${item.model}</p>
                      </div>
                    </div>`).join('')}
                  <button type="button" id="dd-d2-toggle" class="btn btn-secondary text-xs">${st.modelsOpen ? 'Hide Models' : 'Compare with Band 8.0+ Models'}</button>
                </div>
              </details>

              <!-- Drill 3: Speaking / Writing Box with Live Keyword Tracker -->
              <div class="neu-raised space-y-4 rounded-[24px] p-5 sm:p-6">
                <div class="flex flex-wrap items-center justify-between gap-3">
                  <h2 class="font-display text-xl font-bold uppercase text-[var(--bp-ink-primary)]">${esc(mod.drill3.title)}</h2>
                  <div class="neu-inset flex flex-wrap gap-1 rounded-2xl p-1">
                    ${mod.drill3.modes.map((m) => `
                      <button type="button" data-sim-mode="${m.id}"
                        class="rounded-xl px-3 py-1 text-xs font-semibold transition-all cursor-pointer ${m.id === st.simMode ? 'neu-lime-pill' : 'text-[var(--bp-ink-secondary)]'}">${esc(m.tabLabel)}</button>`).join('')}
                  </div>
                </div>

                <div id="dd-sim-prompt" class="neu-inset space-y-2.5 rounded-2xl p-4"></div>

                <!-- Live Keyword & Grammar Tracker -->
                <div class="neu-inset space-y-2 rounded-2xl p-3.5">
                  <div class="flex items-center justify-between">
                    <span class="font-mono text-[10px] font-bold uppercase tracking-wider text-[var(--bp-ink-muted)]">Live Keyword Tracker</span>
                    <span id="dd-radar-primary-count" class="chip neu-raised-sm font-mono text-[10px]">0 / ${radar.primary.length}</span>
                  </div>
                  <div class="flex flex-wrap gap-1.5" id="dd-radar-primary">
                    ${radar.primary.map((t) => `<span data-radar-id="${t.id}" class="chip neu-raised-sm font-mono text-[11px] text-[var(--bp-ink-secondary)]">○ ${esc(t.label)}</span>`).join('')}
                  </div>
                  ${radar.grammar.length ? `
                    <div class="flex flex-wrap gap-1.5 border-t border-[var(--bp-border)] pt-2" id="dd-radar-gram">
                      ${radar.grammar.map((g) => `<span data-radar-id="${g.id}" class="chip neu-raised-sm font-mono text-[11px] text-[var(--bp-ink-secondary)]">○ ${esc(g.label)}</span>`).join('')}
                    </div>` : ''}
                </div>

                <!-- Response Editor -->
                <textarea id="dd-editor" class="input reading-scale min-h-[220px] resize-y" spellcheck="false"
                  placeholder="${esc(mod.drill3.editorPlaceholder)}">${esc(st.editorText)}</textarea>

                <div class="flex flex-wrap items-center justify-between gap-3">
                  <div class="flex items-center gap-3 font-mono text-xs text-[var(--bp-ink-secondary)]">
                    <span>Words: <strong id="dd-stat-words" class="text-[var(--bp-ink-primary)]">0</strong></span>
                    <span id="dd-goal-badge" class="chip neu-inset-sm font-mono text-[11px]">0 / ${modeObj.targetWords}w</span>
                    <div class="w-16">${neuProgressHtml(0, 100, 'dd-ed-bar')}</div>
                  </div>
                  <div class="flex items-center gap-2">
                    <button type="button" id="dd-copy-ed" class="btn btn-secondary px-3 py-1.5 text-xs">Copy</button>
                    <button type="button" id="dd-clear-ed" class="btn btn-quiet px-2 py-1.5 text-xs text-[var(--bp-danger)]">Clear</button>
                  </div>
                </div>
              </div>
            </section>
          </div>
        </div>
      </div>`;

    // Stage switching (in-place so YouTube video keeps playing seamlessly)
    function setStage(stageId) {
      st.activeStage = stageId;
      qsa('[data-stage-tab]', root).forEach((btn) => {
        const active = btn.dataset.stageTab === stageId;
        btn.setAttribute('aria-selected', String(active));
        btn.className = `rounded-xl px-3 py-2 text-xs font-semibold transition-all cursor-pointer ${
          active ? 'neu-lime-pill' : 'text-[var(--bp-ink-secondary)] hover:text-[var(--bp-ink-primary)]'
        }`;
      });
      qsa('[data-stage-panel]', root).forEach((panel) => {
        panel.classList.toggle('hidden', panel.dataset.stagePanel !== stageId);
      });
    }

    qsa('[data-stage-tab]', root).forEach((btn) => { btn.onclick = () => setStage(btn.dataset.stageTab); });
    qsa('[data-go-stage]', root).forEach((btn) => { btn.onclick = () => { setStage(btn.dataset.goStage); window.scrollTo({ top: 0, behavior: 'smooth' }); }; });

    function renderVocab() {
      const wrap = qs('#dd-vocab-wrap', root);
      if (!wrap) return;
      wrap.classList.toggle('bp-recall-active', st.activeRecall);
      const q = st.vocabQuery.trim().toLowerCase();
      const filtered = mod.vocabulary.filter((v) =>
        v.term.toLowerCase().includes(q) || v.definition.toLowerCase().includes(q) || v.pos.toLowerCase().includes(q)
      );
      if (!filtered.length) {
        wrap.innerHTML = `<div class="col-span-full neu-inset rounded-2xl p-5 text-center text-xs text-[var(--bp-ink-muted)]">No terms match "${esc(st.vocabQuery)}".</div>`;
        return;
      }
      wrap.innerHTML = filtered.map((v) => {
        const mastered = st.mastered.has(v.id);
        return `
        <article data-vocab-card="${v.id}" class="bp-vocab-card neu-inset-sm flex flex-col justify-between gap-3 rounded-2xl p-4 ${mastered ? 'ring-2 ring-[var(--bp-lime-start)]' : ''} ${st.activeRecall ? 'cursor-pointer' : ''}">
          <div>
            <div class="flex items-start justify-between gap-2">
              <h3 class="font-display text-lg font-bold text-[var(--bp-ink-primary)]">${esc(v.term)}</h3>
              <span class="chip neu-raised-sm shrink-0 font-mono text-[10px]">${esc(v.pos)}</span>
            </div>
            <div class="bp-vocab-body mt-2 space-y-2 transition-all">
              <p class="reading-scale text-[var(--bp-ink-secondary)]">${esc(v.definition)}</p>
              <p class="text-xs italic text-[var(--bp-ink-muted)]">"${v.example}"</p>
            </div>
          </div>
          <div class="flex items-center justify-between border-t border-[var(--bp-border)] pt-2.5">
            <button type="button" data-master="${v.id}" class="${mastered ? 'neu-lime-pill' : 'neu-raised-sm text-[var(--bp-ink-secondary)]'} rounded-xl px-2.5 py-1 text-[11px] font-bold cursor-pointer">
              ${mastered ? '✓ Mastered' : '○ Master'}
            </button>
            ${st.activeRecall ? '<span data-recall-hint class="font-mono text-[10px] text-[var(--bp-lime-start)]">Tap to reveal</span>' : ''}
          </div>
        </article>`;
      }).join('');

      qsa('[data-vocab-card]', wrap).forEach((card) => {
        card.onclick = () => { if (st.activeRecall) card.classList.toggle('is-revealed'); };
      });
      qsa('[data-master]', wrap).forEach((btn) => {
        btn.onclick = (e) => {
          e.stopPropagation();
          const id = btn.dataset.master;
          if (st.mastered.has(id)) st.mastered.delete(id);
          else st.mastered.add(id);
          renderVocab();
          refreshMasteryUi(mod, st);
        };
      });
    }

    function renderSimPrompt() {
      const curMode = mod.drill3.modes.find((m) => m.id === st.simMode) || mod.drill3.modes[0];
      const box = qs('#dd-sim-prompt', root);
      if (!box) return;
      box.innerHTML = `
        <div class="flex flex-wrap items-center justify-between gap-2">
          <span class="chip neu-raised-sm font-mono text-[10px] uppercase">${esc(curMode.badge)}</span>
          <div class="flex flex-wrap gap-1.5">
            ${curMode.timerButtons.map((tb) => `<button type="button" data-sim-timer="${tb.seconds}" class="neu-raised-sm rounded-xl px-2.5 py-1 font-mono text-[11px] font-bold text-[var(--bp-lime-start)] cursor-pointer">⏱ ${esc(tb.label)}</button>`).join('')}
          </div>
        </div>
        ${curMode.questions
          ? `<div class="space-y-2">${curMode.questions.map((q) => `<div class="neu-raised-sm reading-scale rounded-xl p-3 text-[var(--bp-ink-primary)]">${esc(q)}</div>`).join('')}</div>`
          : curMode.cueTitle
            ? `<div class="space-y-1.5"><p class="text-sm font-bold text-[var(--bp-ink-primary)]">${esc(curMode.cueTitle)}</p>
                <ul class="list-disc space-y-1 pl-5 text-sm text-[var(--bp-ink-secondary)]">${curMode.cueBullets.map((b) => `<li>${esc(b)}</li>`).join('')}</ul></div>`
            : `<p class="reading-scale text-[var(--bp-ink-primary)]">${esc(curMode.prompt)}</p>`}
        <p class="border-t border-[var(--bp-border)] pt-2 text-xs text-[var(--bp-ink-secondary)]"><strong class="text-[var(--bp-ink-primary)]">Target:</strong> ${esc(curMode.goal)}</p>`;
      qsa('[data-sim-timer]', box).forEach((btn) => {
        btn.onclick = () => { const s = Number(btn.dataset.simTimer); applyTimerPreset(s, true); toast(`Timer started (${fmtTimer(s)})`); };
      });
      qsa('[data-sim-mode]', root).forEach((btn) => {
        const active = btn.dataset.simMode === curMode.id;
        btn.className = `rounded-xl px-3 py-1 text-xs font-semibold transition-all cursor-pointer ${active ? 'neu-lime-pill' : 'text-[var(--bp-ink-secondary)]'}`;
      });
    }

    function updateSimulator() {
      const curMode = mod.drill3.modes.find((m) => m.id === st.simMode) || mod.drill3.modes[0];
      const text = st.editorText;
      const words = text.trim() ? text.trim().split(/\s+/).length : 0;
      const wEl = qs('#dd-stat-words', root);
      if (wEl) wEl.textContent = String(words);

      const pct = Math.min(100, Math.round((words / curMode.targetWords) * 100));
      const fill = qs('.dd-ed-bar > div', root);
      if (fill) fill.style.width = `${pct}%`;
      const gBadge = qs('#dd-goal-badge', root);
      if (gBadge) {
        gBadge.textContent = `${words} / ${curMode.targetWords}w`;
        gBadge.className = `chip ${words >= curMode.targetWords ? 'neu-lime-pill' : 'neu-inset-sm'} font-mono text-[11px]`;
      }

      let primaryHits = 0;
      radar.primary.forEach((t) => {
        const chip = qs(`[data-radar-id="${t.id}"]`, root);
        const hit = t.regex.test(text);
        if (hit) primaryHits += 1;
        if (chip) {
          chip.className = `chip font-mono text-[11px] ${hit ? 'neu-lime-pill' : 'neu-raised-sm text-[var(--bp-ink-secondary)]'}`;
          chip.textContent = `${hit ? '✓' : '○'} ${t.label}`;
        }
      });
      const pCount = qs('#dd-radar-primary-count', root);
      if (pCount) {
        pCount.textContent = `${primaryHits} / ${radar.primary.length}`;
        pCount.className = `chip font-mono text-[10px] ${primaryHits >= 3 ? 'neu-lime-pill' : 'neu-raised-sm'}`;
      }
      radar.grammar.forEach((g) => {
        const chip = qs(`[data-radar-id="${g.id}"]`, root);
        const hit = g.regex.test(text);
        if (chip) {
          chip.className = `chip font-mono text-[11px] ${hit ? 'neu-lime-pill' : 'neu-raised-sm text-[var(--bp-ink-secondary)]'}`;
          chip.textContent = `${hit ? '✓' : '○'} ${g.label}`;
        }
      });
      refreshMasteryUi(mod, st);
    }

    renderVocab();
    renderSimPrompt();
    updateSimulator();

    // Back to list button
    qs('#dd-back-list', root)?.addEventListener('click', () => {
      stopTimer();
      showList = true;
      draw();
    });

    // Module switcher
    qsa('[data-mod]', root).forEach((btn) => {
      btn.onclick = () => {
        const nextIdx = Number(btn.dataset.mod);
        if (nextIdx === modIdx) return;
        modIdx = nextIdx;
        applyTimerPreset(activeList[modIdx].timerDefault, false);
        draw();
      };
    });

    // Timer
    qs('#dd-timer-toggle', root).onclick = startOrPauseTimer;
    qs('#dd-timer-reset', root).onclick = () => applyTimerPreset(timerBase, false);
    qsa('[data-timer-preset]', root).forEach((b) => { b.onclick = () => applyTimerPreset(Number(b.dataset.timerPreset), false); });

    // Mini-player pin
    const toggleDock = () => {
      const frame = qs('#dd-video-frame') || dockedEl;
      const slot = qs('#dd-video-slot', root);
      const placeholder = qs('#dd-dock-placeholder', root);
      const dockBar = qs('#dd-dock-bar');
      const pinBtn = qs('#dd-pin-video', root);
      if (!frame || !slot) return;
      isDocked = !isDocked;
      if (isDocked) {
        dockedEl = frame;
        document.body.appendChild(frame);
        frame.classList.add('bp-video-docked', 'neu-raised');
        dockBar?.classList.remove('hidden'); dockBar?.classList.add('flex');
        placeholder?.classList.remove('hidden');
        if (pinBtn) pinBtn.textContent = 'Unpin';
      } else {
        slot.appendChild(frame);
        frame.classList.remove('bp-video-docked', 'neu-raised');
        dockBar?.classList.add('hidden'); dockBar?.classList.remove('flex');
        placeholder?.classList.add('hidden');
        if (pinBtn) pinBtn.textContent = 'Pin';
        dockedEl = null;
      }
    };
    const pinBtnEl = qs('#dd-pin-video', root);
    if (pinBtnEl) pinBtnEl.onclick = toggleDock;
    const unpinInEl = qs('#dd-unpin-inline', root);
    if (unpinInEl) unpinInEl.onclick = toggleDock;
    const unpinBarEl = qs('#dd-unpin-bar', root);
    if (unpinBarEl) unpinBarEl.onclick = toggleDock;

    // Chapters
    qsa('[data-chapter]', root).forEach((btn) => {
      btn.onclick = () => {
        st.activeChapter = Number(btn.dataset.chapter);
        const sec = Number(btn.dataset.sec);
        const iframe = qs('#dd-yt-iframe');
        if (iframe && mod.youtubeId) {
          iframe.src = `https://www.youtube.com/embed/${mod.youtubeId}?start=${sec}&autoplay=1&enablejsapi=1&rel=0`;
        } else {
          const para = qs(`[data-para-idx="${st.activeChapter}"]`, root);
          if (para) para.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
        }
        qsa('[data-chapter]', root).forEach((x) => {
          const on = x === btn;
          x.classList.toggle('neu-pressed', on);
          x.classList.toggle('neu-raised-sm', !on);
        });
      };
    });

    // Transcript toggle
    qs('#dd-toggle-script', root)?.addEventListener('click', () => {
      st.scriptHidden = !st.scriptHidden;
      const bodyEl = qs('#dd-script-body', root);
      if (bodyEl) {
        bodyEl.className = st.scriptHidden
          ? 'hidden'
          : 'neu-inset max-h-[300px] overflow-y-auto rounded-2xl p-3.5 sm:max-h-[390px] sm:p-4';
      }
      qs('#dd-toggle-script', root).textContent = st.scriptHidden ? 'Show Transcript' : 'Hide Transcript';
    });

    // Vocab search & blur
    qs('#dd-vocab-search', root).oninput = (e) => { st.vocabQuery = e.target.value; renderVocab(); };
    qs('#dd-recall-toggle', root).onclick = () => { st.activeRecall = !st.activeRecall; syncRecallToggle(st.activeRecall); renderVocab(); };

    // Drill 1
    function syncDrill1Ui() {
      mod.drill1.items.forEach((it, idx) => {
        const inp = qs(`[data-gap-in="${idx}"]`, root);
        const mark = qs(`[data-gap-mark="${idx}"]`, root);
        const val = st.gapValues[idx] || '';
        const isOk = st.gapChecked && val.trim().toLowerCase() === it.answer.toLowerCase();
        const isBad = st.gapChecked && !isOk;
        if (inp) {
          if (inp.value !== val) inp.value = val;
          inp.className = `input my-1.5 block w-full py-1.5 font-mono text-sm sm:mx-1 sm:my-0 sm:inline-block sm:w-40 sm:py-1 ${isOk ? 'ring-2 ring-[var(--bp-lime-start)]' : isBad ? 'ring-2 ring-[var(--bp-danger)]' : ''}`;
        }
        if (mark) {
          mark.textContent = isOk ? '✓' : isBad ? '✕' : '';
          mark.className = `mr-1 font-mono text-xs font-bold ${isOk ? 'text-[var(--bp-lime-start)]' : isBad ? 'text-[var(--bp-danger)]' : 'hidden'}`;
        }
      });
      const scoreEl = qs('#dd-d1-score', root);
      if (scoreEl) {
        scoreEl.textContent = `${st.gapChecked ? st.gapScore : '—'} / ${mod.drill1.items.length}`;
        scoreEl.className = `chip ${st.gapChecked && st.gapScore === mod.drill1.items.length ? 'neu-lime-pill' : 'neu-inset-sm'} font-mono text-xs`;
      }
      refreshMasteryUi(mod, st);
    }

    qsa('[data-copy-word]', root).forEach((btn) => { btn.onclick = () => { copyText(btn.dataset.copyWord); toast(`Copied "${btn.dataset.copyWord}"`); }; });
    qsa('[data-gap-in]', root).forEach((inp) => { inp.oninput = () => { st.gapValues[Number(inp.dataset.gapIn)] = inp.value; }; });
    qs('#dd-d1-check', root).onclick = () => {
      st.gapChecked = true;
      st.gapScore = mod.drill1.items.filter((it, idx) => (st.gapValues[idx] || '').trim().toLowerCase() === it.answer.toLowerCase()).length;
      syncDrill1Ui();
      if (profile && st.gapScore >= Math.ceil(mod.drill1.items.length * 0.6)) {
        autoVerifyPracticeSet(profile, mod.id);
      }
      toast(st.gapScore === mod.drill1.items.length ? 'Perfect score! Practice Set verified.' : `${st.gapScore} / ${mod.drill1.items.length} correct.`);
    };
    qs('#dd-d1-toggle-key', root).onclick = () => {
      st.answerKeyOpen = !st.answerKeyOpen;
      qs('#dd-d1-key', root).classList.toggle('hidden', !st.answerKeyOpen);
      qs('#dd-d1-toggle-key', root).textContent = st.answerKeyOpen ? 'Hide Key' : 'Answer Key';
    };
    qs('#dd-d1-reset', root).onclick = () => { st.gapValues = mod.drill1.items.map(() => ''); st.gapChecked = false; st.gapScore = 0; syncDrill1Ui(); };

    // Drill 2
    qsa('[data-d2-in]', root).forEach((ta) => { ta.oninput = () => { st.transformValues[Number(ta.dataset.d2In)] = ta.value; refreshMasteryUi(mod, st); }; });
    qs('#dd-d2-toggle', root).onclick = () => {
      st.modelsOpen = !st.modelsOpen;
      st.modelsViewed = true;
      qsa('[data-d2-model]', root).forEach((box) => box.classList.toggle('hidden', !st.modelsOpen));
      qs('#dd-d2-toggle', root).textContent = st.modelsOpen ? 'Hide Models' : 'Compare with Band 8.0+ Models';
      refreshMasteryUi(mod, st);
    };

    // Drill 3
    qsa('[data-sim-mode]', root).forEach((btn) => {
      btn.onclick = () => { if (st.simMode === btn.dataset.simMode) return; st.simMode = btn.dataset.simMode; renderSimPrompt(); updateSimulator(); };
    });
    qs('#dd-editor', root).oninput = (e) => { st.editorText = e.target.value; updateSimulator(); };
    qs('#dd-copy-ed', root).onclick = () => { if (!st.editorText.trim()) return toast('Editor is empty', 'error'); copyText(st.editorText); toast('Copied to clipboard'); };
    qs('#dd-clear-ed', root).onclick = () => { st.editorText = ''; st.typingStart = null; qs('#dd-editor', root).value = ''; updateSimulator(); };
  }

  draw();

  return () => {
    stopTimer();
    cleanupDock();
    document.removeEventListener('keydown', onKeyDown);
  };
}
