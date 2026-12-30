export const AUDIENCES = Object.freeze({
  grade3: 'Ученик 3-го класса',
  grade8: 'Ученик 8-го класса',
  freshman: 'Студент 1-го курса',
  postgraduate: 'Аспирант',
  associateProfessor: 'Доцент',
  academician: 'Академик',
  original: 'Оригинал',
});

export const EXAMPLE_AREAS = Object.freeze({
  everyday: 'Повседневная жизнь',
  philosophy: 'Философия',
  literature: 'Литература',
  mathematics: 'Математика',
  physics: 'Физика',
  biology: 'Биология',
  sociology: 'Социология',
});

export const DEFAULTS = Object.freeze({
  enabled: true, highlightWater: false, hideBookOriginal: false, audience: 'grade8',
  includeExamples: true, exampleAreas: Object.freeze(Object.keys(EXAMPLE_AREAS)),
});

export function validExampleAreas(value) {
  if (!Array.isArray(value)) return [...DEFAULTS.exampleAreas];
  return Object.keys(EXAMPLE_AREAS).filter((key) => value.includes(key));
}

export function audienceId(value) {
  return typeof value === 'string' && Object.hasOwn(AUDIENCES, value) ? value : DEFAULTS.audience;
}

export function sanitize(value = {}) {
  return {
    enabled: typeof value.enabled === 'boolean' ? value.enabled : DEFAULTS.enabled,
    highlightWater: typeof value.highlightWater === 'boolean' ? value.highlightWater : DEFAULTS.highlightWater,
    hideBookOriginal: typeof value.hideBookOriginal === 'boolean' ? value.hideBookOriginal : DEFAULTS.hideBookOriginal,
    audience: audienceId(value.audience),
    includeExamples: typeof value.includeExamples === 'boolean' ? value.includeExamples : DEFAULTS.includeExamples,
    exampleAreas: validExampleAreas(value.exampleAreas),
  };
}
export async function readSettings() {
  try { return sanitize(await chrome.storage.local.get(DEFAULTS)); }
  catch { return { ...DEFAULTS }; }
}
