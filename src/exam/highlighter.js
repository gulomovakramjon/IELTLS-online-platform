/** Wrap every text node inside `range` with an element made by `make()`. */
export function wrapRange(range, make) {
  const c = range.commonAncestorContainer;
  const root = c.nodeType === 1 ? c : c.parentNode;
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  const nodes = [];
  while (walker.nextNode()) {
    const n = walker.currentNode;
    if (n.nodeValue.length && range.intersectsNode(n)) nodes.push(n);
  }
  const wrapped = [];
  for (const n of nodes) {
    const start = n === range.startContainer ? range.startOffset : 0;
    const end = n === range.endContainer ? range.endOffset : n.nodeValue.length;
    if (start >= end) continue;
    let target = n;
    if (end < n.nodeValue.length) target.splitText(end);
    if (start > 0) target = target.splitText(start);
    const el = make();
    target.parentNode.insertBefore(el, target);
    el.appendChild(target);
    wrapped.push(el);
  }
  return wrapped;
}

export function unwrap(el) {
  const parent = el.parentNode;
  if (!parent) return;
  while (el.firstChild) parent.insertBefore(el.firstChild, el);
  parent.removeChild(el);
  parent.normalize();
}

/** Find `needle` in the text of `root` (case-insensitive) and mark it. */
export function markText(root, needle, cls = 'evidence') {
  const target = String(needle || '').trim().toLowerCase();
  if (!target) return [];
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  const nodes = [];
  let full = '';
  while (walker.nextNode()) {
    nodes.push({ n: walker.currentNode, start: full.length });
    full += walker.currentNode.nodeValue;
  }
  const idx = full.toLowerCase().indexOf(target);
  if (idx < 0) return [];
  const locate = (pos, isEnd) => {
    for (const x of nodes) {
      const len = x.n.nodeValue.length;
      if (pos >= x.start && (pos < x.start + len || (isEnd && pos <= x.start + len))) return [x.n, pos - x.start];
    }
    return null;
  };
  const s = locate(idx, false);
  const e = locate(idx + target.length, true);
  if (!s || !e) return [];
  const r = document.createRange();
  r.setStart(s[0], s[1]);
  r.setEnd(e[0], e[1]);
  return wrapRange(r, () => { const m = document.createElement('mark'); m.className = cls; return m; });
}

export function clearMarks(root, cls) {
  root.querySelectorAll(`mark.${cls}`).forEach(unwrap);
}

/** Select text -> Highlight / Note / Clear. Click an existing highlight to edit or clear it. */
export function attachHighlighter(container) {
  const bar = document.createElement('div');
  bar.className = 'fixed z-50 hidden items-center gap-1 rounded-md border border-line bg-surface p-1 shadow-card';
  document.body.appendChild(bar);
  let range = null;
  let target = null;

  const buttons = () => {
    bar.innerHTML = `
      ${target ? '' : '<button class="btn btn-quiet px-2 py-1 text-xs" data-h="hl">Highlight</button>'}
      <button class="btn btn-quiet px-2 py-1 text-xs" data-h="note">${target?.dataset.note ? 'Edit note' : 'Note'}</button>
      <button class="btn btn-quiet px-2 py-1 text-xs" data-h="clear">Clear</button>`;
  };
  const hide = () => { bar.classList.add('hidden'); bar.classList.remove('flex'); range = null; target = null; };
  const show = (rect) => {
    buttons();
    bar.classList.remove('hidden');
    bar.classList.add('flex');
    bar.style.top = Math.max(8, rect.top - 46) + 'px';
    bar.style.left = Math.max(8, Math.min(window.innerWidth - 280, rect.left)) + 'px';
  };
  const make = (note) => {
    const m = document.createElement('mark');
    m.dataset.hl = '1';
    m.className = 'hl' + (note ? ' hl-note' : '');
    if (note) { m.dataset.note = note; m.title = note; }
    return m;
  };

  const onUp = () => setTimeout(() => {
    const sel = getSelection();
    if (sel && !sel.isCollapsed && container.contains(sel.anchorNode) && container.contains(sel.focusNode)) {
      range = sel.getRangeAt(0).cloneRange();
      target = null;
      show(range.getBoundingClientRect());
    } else if (!target) hide();
  }, 0);
  const onClick = (e) => {
    const m = e.target.closest('mark[data-hl]');
    if (m && getSelection().isCollapsed) { target = m; range = null; show(m.getBoundingClientRect()); }
  };
  const onDown = (e) => { if (!bar.contains(e.target) && !container.contains(e.target)) hide(); };
  container.addEventListener('mouseup', onUp);
  container.addEventListener('click', onClick);
  document.addEventListener('mousedown', onDown);

  bar.addEventListener('mousedown', (e) => { if (e.target.tagName !== 'TEXTAREA') e.preventDefault(); }); // keep the text selection alive
  bar.addEventListener('click', (e) => {
    const a = e.target.closest('[data-h]')?.dataset.h;
    if (!a) return;
    if (a === 'hl' && range) {
      wrapRange(range, () => make());
      getSelection().removeAllRanges();
      hide();
    } else if (a === 'clear') {
      if (target) unwrap(target);
      else if (range) container.querySelectorAll('mark[data-hl]').forEach((m) => { if (range.intersectsNode(m)) unwrap(m); });
      getSelection().removeAllRanges();
      hide();
    } else if (a === 'note') {
      const r = range;
      const t = target;
      bar.innerHTML = `<div class="w-64 p-2">
        <textarea class="input text-sm" rows="3" placeholder="Sticky note" aria-label="Sticky note">${t?.dataset.note || ''}</textarea>
        <div class="mt-2 flex justify-end gap-2"><button class="btn btn-quiet px-2 py-1 text-xs" data-n="cancel">Cancel</button><button class="btn btn-primary px-2 py-1 text-xs" data-n="save">Save</button></div></div>`;
      const ta = bar.querySelector('textarea');
      ta.focus();
      bar.onclick = (ev) => {
        const b = ev.target.closest('[data-n]')?.dataset.n;
        if (!b) return;
        bar.onclick = null;
        if (b === 'save') {
          const text = ta.value.trim();
          if (t) { if (text) { t.dataset.note = text; t.title = text; t.classList.add('hl-note'); } else { delete t.dataset.note; t.removeAttribute('title'); t.classList.remove('hl-note'); } }
          else if (r && text) { wrapRange(r, () => make(text)); getSelection().removeAllRanges(); }
        }
        hide();
      };
    }
  });

  return () => {
    container.removeEventListener('mouseup', onUp);
    container.removeEventListener('click', onClick);
    document.removeEventListener('mousedown', onDown);
    bar.remove();
  };
}
