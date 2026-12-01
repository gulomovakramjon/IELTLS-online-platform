import { SKILL_LABEL } from './bands.js';

const STYLE = {
  listening: { color: '--primary', dash: '' },
  reading: { color: '--accent', dash: '7 4' },
  writing: { color: '--success', dash: '2 4' },
  speaking: { color: '--ink', dash: '10 4 2 4' },
};

/** points: [{skill, band, at}] -> inline SVG line chart + text legend. */
export function lineChart(points) {
  const pts = points
    .filter((p) => p.band != null)
    .sort((a, b) => new Date(a.at) - new Date(b.at));
  if (!pts.length) return '<p class="text-muted">No graded attempts yet.</p>';

  const W = 640, H = 240, L = 34, R = 14, T = 12, B = 26;
  const lo = Math.max(0, Math.floor(Math.min(...pts.map((p) => p.band)) - 1));
  const hi = Math.min(9, Math.ceil(Math.max(...pts.map((p) => p.band)) + 0.5));
  const n = pts.length;
  const x = (i) => (n === 1 ? (L + W - R) / 2 : L + (i * (W - L - R)) / (n - 1));
  const y = (v) => T + (H - T - B) * (1 - (v - lo) / (hi - lo || 1));

  let grid = '';
  for (let v = lo; v <= hi; v++) {
    grid += `<line x1="${L}" x2="${W - R}" y1="${y(v)}" y2="${y(v)}" style="stroke:rgb(var(--line))"/>` +
      `<text x="${L - 8}" y="${y(v) + 4}" text-anchor="end" font-size="11" style="fill:rgb(var(--muted))">${v}</text>`;
  }
  const skills = [...new Set(pts.map((p) => p.skill))];
  let lines = '';
  for (const s of skills) {
    const st = STYLE[s] || STYLE.listening;
    const idx = pts.map((p, i) => (p.skill === s ? i : -1)).filter((i) => i >= 0);
    const d = idx.map((i, k) => `${k ? 'L' : 'M'}${x(i)},${y(pts[i].band)}`).join(' ');
    lines += `<path d="${d}" fill="none" stroke-width="2" stroke-dasharray="${st.dash}" style="stroke:rgb(var(${st.color}))"/>`;
    lines += idx.map((i) =>
      `<circle cx="${x(i)}" cy="${y(pts[i].band)}" r="3.5" style="fill:rgb(var(${st.color}))"><title>${SKILL_LABEL[s] || s}: ${Number(pts[i].band).toFixed(1)} (${new Date(pts[i].at).toLocaleDateString()})</title></circle>`
    ).join('');
  }
  const fmt = (d) => new Date(d).toLocaleDateString(undefined, { day: 'numeric', month: 'short' });
  const axis = `<text x="${L}" y="${H - 6}" font-size="11" style="fill:rgb(var(--muted))">${fmt(pts[0].at)}</text>` +
    (n > 1 ? `<text x="${W - R}" y="${H - 6}" text-anchor="end" font-size="11" style="fill:rgb(var(--muted))">${fmt(pts[n - 1].at)}</text>` : '');
  const legend = skills.map((s) => {
    const st = STYLE[s] || STYLE.listening;
    return `<span class="inline-flex items-center gap-2"><svg width="28" height="8" aria-hidden="true"><line x1="0" x2="28" y1="4" y2="4" stroke-width="2" stroke-dasharray="${st.dash}" style="stroke:rgb(var(${st.color}))"/></svg>${SKILL_LABEL[s] || s}</span>`;
  }).join('');

  return `<svg viewBox="0 0 ${W} ${H}" class="w-full" role="img" aria-label="Band score progression over time">${grid}${lines}${axis}</svg>
    <div class="mt-2 flex flex-wrap gap-x-5 gap-y-1 text-sm text-muted">${legend}</div>`;
}

/** Horizontal accuracy bar (value 0..1). */
export const accuracyBar = (v) => {
  const pct = Math.round(v * 100);
  const tone = pct >= 75 ? '--success' : pct >= 60 ? '--accent' : '--danger';
  return `<div class="flex items-center gap-3"><div class="h-2 w-32 overflow-hidden rounded-full bg-line" aria-hidden="true"><div class="h-full" style="width:${pct}%;background:rgb(var(${tone}))"></div></div><span class="w-10 text-right text-sm tabular-nums">${pct}%</span></div>`;
};
