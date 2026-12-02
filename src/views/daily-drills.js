import { esc, qs, qsa, pageHeader, toast } from '../lib/ui.js';
import { icon } from '../lib/icons.js';
import { neuToggleHtml, neuProgressHtml } from '../lib/neu.js';

const DRILLS = [
  {
    id: 'ted-urban-heat',
    source: 'TED-Ed · Academic Environment',
    title: 'How Urban Forests Cool Rising Cities',
    youtubeId: 'a0B1m9Q8M7E',
    passage: [
      'Rapid urbanisation has transformed natural landscapes into heat-retaining surfaces of asphalt and concrete, creating what climatologists term the urban heat island effect.',
      'By planting dense, multi-layered canopy corridors, municipalities can mitigate peak summer temperatures by up to four degrees Celsius while simultaneously filtering airborne particulates.',
    ],
    vocab: [
      { word: 'mitigate', def: 'make less severe, harmful, or painful', answer: 'mitigate', blank: 'Green corridors help ____ extreme summer heat.' },
      { word: 'resilience', def: 'the capacity to recover quickly from difficulties', answer: 'resilience', blank: 'Diverse ecosystems build long-term urban ____ .' },
      { word: 'particulates', def: 'microscopic solid or liquid matter suspended in the air', answer: 'particulates', blank: 'Leaf canopies trap harmful airborne ____ .' },
    ],
  },
  {
    id: 'bbc-sleep-memory',
    source: 'BBC 6 Minute English · Cognitive Science',
    title: 'Why Deep Sleep Consolidates Vocabulary',
    youtubeId: '5MuIMqhT8DM',
    passage: [
      'Neuroscientists have demonstrated that newly acquired lexical items remain fragile in short-term hippocampal storage until slow-wave sleep transfers them into durable cortical networks.',
      'Consequently, spaced repetition combined with consistent rest consistently outperforms last-minute cramming before high-stakes examinations.',
    ],
    vocab: [
      { word: 'consolidates', def: 'combines or strengthens into a more solid, permanent form', answer: 'consolidates', blank: 'Deep sleep ____ new vocabulary in long-term memory.' },
      { word: 'fragile', def: 'easily broken, damaged, or forgotten', answer: 'fragile', blank: 'Freshly learned words remain ____ without review.' },
      { word: 'outperforms', def: 'performs better than an alternative method', answer: 'outperforms', blank: 'Spaced practice ____ overnight cramming.' },
    ],
  },
];

export async function dailyDrillsView(root) {
  let drillIdx = 0;
  let pinned = false;
  let blurDefs = true;
  const inputs = {};

  function draw() {
    const d = DRILLS[drillIdx];
    const matched = d.vocab.filter((v, i) => (inputs[`${d.id}-${i}`] || '').trim().toLowerCase() === v.answer.toLowerCase()).length;

    root.innerHTML = pageHeader('Daily Drills', 'Large-print 18px+ academic listening & lexical mining. Use A- / A / A+ in the top bar to scale text up to 24px.') + `
      <div class="mb-6 flex flex-wrap items-center justify-between gap-3">
        <div class="flex flex-wrap gap-2">
          ${DRILLS.map((x, idx) => `<button type="button" data-drill="${idx}" class="btn ${idx === drillIdx ? 'neu-lime-pill' : 'neu-raised-sm text-[var(--bp-ink-secondary)]'} text-xs">${icon('youtube', 'h-4 w-4')}<span>${esc(x.source)}</span></button>`).join('')}
        </div>
        <div class="flex items-center gap-3">
          <span class="text-xs font-bold uppercase tracking-wider text-[var(--bp-ink-muted)]">Self-Test Blur</span>
          ${neuToggleHtml({ id: 'dd-blur', checked: blurDefs, label: 'Blur vocabulary definitions for self-test' })}
        </div>
      </div>

      <div class="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <!-- Pinnable YouTube Player + Reading Passage -->
        <div class="flex flex-col gap-6 lg:col-span-7">
          <section class="neu-raised rounded-[24px] p-5 ${pinned ? 'lg:sticky lg:top-24 z-20' : ''}">
            <div class="mb-3 flex items-center justify-between gap-2">
              <div>
                <p class="font-mono text-[11px] font-bold uppercase tracking-widest text-[var(--bp-lime-start)]">${esc(d.source)}</p>
                <h2 class="font-display text-2xl font-bold uppercase text-[var(--bp-ink-primary)]">${esc(d.title)}</h2>
              </div>
              <button type="button" id="dd-pin" class="btn ${pinned ? 'neu-pressed text-[var(--bp-lime-start)]' : 'neu-raised-sm text-[var(--bp-ink-secondary)]'} px-3 py-1.5 text-xs">
                ${pinned ? 'Pinned' : 'Pin Video'}
              </button>
            </div>
            <div class="neu-inset overflow-hidden rounded-2xl aspect-video">
              <iframe class="h-full w-full border-0" src="https://www.youtube.com/embed/${d.youtubeId}" title="${esc(d.title)}" allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture" allowfullscreen></iframe>
            </div>
          </section>

          <section class="neu-raised rounded-[24px] p-6">
            <p class="mb-3 font-mono text-[11px] font-bold uppercase tracking-widest text-[var(--bp-ink-muted)]">LARGE-PRINT TRANSCRIPT EXCERPT</p>
            <div class="reading-scale space-y-4 text-[var(--bp-ink-primary)]">
              ${d.passage.map((p) => `<p>${esc(p)}</p>`).join('')}
            </div>
          </section>
        </div>

        <!-- Lexical Mining & Gap-Fill Cloze -->
        <div class="flex flex-col gap-6 lg:col-span-5">
          <section class="neu-raised rounded-[24px] p-6">
            <div class="mb-4 flex items-center justify-between gap-2">
              <h3 class="font-display text-xl font-bold uppercase">Vocabulary Cloze</h3>
              <span class="chip neu-lime-pill font-mono">${matched}/${d.vocab.length} MATCHED</span>
            </div>
            ${neuProgressHtml(matched, d.vocab.length, 'mb-5')}

            <div class="space-y-4">
              ${d.vocab.map((v, i) => {
                const key = `${d.id}-${i}`;
                const val = inputs[key] || '';
                const ok = val.trim().toLowerCase() === v.answer.toLowerCase();
                return `<div class="neu-raised-sm rounded-2xl p-4">
                  <div class="flex flex-wrap items-center justify-between gap-2">
                    <span class="chip ${ok ? 'neu-lime-pill' : 'neu-inset-sm text-[var(--bp-ink-primary)]'} font-mono">${esc(v.word)}</span>
                    ${ok ? `<span class="inline-flex items-center gap-1 text-xs font-bold text-[var(--bp-lime-start)]">${icon('check', 'h-3.5 w-3.5')}Matched</span>` : ''}
                  </div>
                  <p class="mt-2 text-xs text-[var(--bp-ink-secondary)] transition-all ${blurDefs && !ok ? 'blur-[4px] hover:blur-none select-none cursor-pointer' : ''}" title="Hover or toggle Self-Test Blur to reveal">${esc(v.def)}</p>
                  <p class="reading-scale mt-2.5 text-sm font-medium text-[var(--bp-ink-primary)]">${esc(v.blank)}</p>
                  <input type="text" data-cloze="${key}" class="input mt-2 font-mono text-sm" placeholder="Type exact word…" value="${esc(val)}" autocomplete="off" spellcheck="false">
                </div>`;
              }).join('')}
            </div>

            <button type="button" id="dd-check" class="btn btn-primary mt-5 w-full">Verify Drill Answers</button>
          </section>
        </div>
      </div>`;

    qsa('[data-drill]', root).forEach((b) => { b.onclick = () => { drillIdx = Number(b.dataset.drill); draw(); }; });
    qs('#dd-pin', root).onclick = () => { pinned = !pinned; draw(); };
    qs('#dd-blur', root).onclick = () => { blurDefs = !blurDefs; draw(); };
    qsa('[data-cloze]', root).forEach((inp) => {
      inp.oninput = () => {
        inputs[inp.dataset.cloze] = inp.value;
        const idx = Number(inp.dataset.cloze.split('-').pop());
        if (inp.value.trim().toLowerCase() === d.vocab[idx].answer.toLowerCase()) draw();
      };
    });
    qs('#dd-check', root).onclick = () => {
      const m = d.vocab.filter((v, i) => (inputs[`${d.id}-${i}`] || '').trim().toLowerCase() === v.answer.toLowerCase()).length;
      toast(m === d.vocab.length ? 'Perfect score! All target vocabulary matched.' : `${m} of ${d.vocab.length} matched. Keep refining!`);
    };
  }

  draw();
}
