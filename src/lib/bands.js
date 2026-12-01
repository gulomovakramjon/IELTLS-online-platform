export const SKILLS = ['listening', 'reading', 'writing', 'speaking'];
export const SKILL_LABEL = { listening: 'Listening', reading: 'Reading', writing: 'Writing', speaking: 'Speaking' };

/** IELTS rounding: average to the nearest half band (6.25 -> 6.5, 6.75 -> 7.0). */
export const roundHalf = (x) => Math.round(x * 2) / 2;

export const average = (nums) => {
  const v = nums.filter((n) => n != null && !Number.isNaN(Number(n))).map(Number);
  return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null;
};

/** Overall band from per-skill averages ({listening: 6.5, reading: null, ...}). */
export function overallBand(skillAvgs) {
  const avg = average(Object.values(skillAvgs));
  return avg == null ? null : roundHalf(avg);
}

/** Band from criterion scores ({TA_TR: 6, CC: 6.5, ...}); null until every criterion is set. */
export function criteriaBand(scores) {
  const v = Object.values(scores);
  if (!v.length || v.some((x) => x === '' || x == null)) return null;
  return roundHalf(average(v));
}

export const fmtBand = (b) => (b == null ? '–' : Number(b).toFixed(1));

export const BAND_OPTIONS = Array.from({ length: 19 }, (_, i) => (9 - i * 0.5));

export const WRITING_CRITERIA = [
  { key: 'TA_TR', label: 'Task Achievement / Response' },
  { key: 'CC', label: 'Coherence & Cohesion' },
  { key: 'LR', label: 'Lexical Resource' },
  { key: 'GRA', label: 'Grammatical Range & Accuracy' },
];
export const SPEAKING_CRITERIA = [
  { key: 'FC', label: 'Fluency & Coherence' },
  { key: 'LR', label: 'Lexical Resource' },
  { key: 'GRA', label: 'Grammatical Range & Accuracy' },
  { key: 'P', label: 'Pronunciation' },
];

export const wordCount = (s) => (String(s || '').trim().match(/\S+/g) || []).length;
