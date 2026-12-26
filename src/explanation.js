import { AUDIENCES, audienceId } from './settings.js';

const guidance = {
  grade3: 'Объясняй короткими предложениями и простыми словами. Начни с близкой ребёнку ситуации из дома, школы или игры. Новые слова объясняй сразу.',
  grade8: 'Опирайся на школьные знания. Объясняй новые понятия простыми словами и показывай причинно-следственные связи на живых примерах.',
  freshman: 'Введи основные термины и свяжи их с базовыми знаниями первого курса. Пошагово разбери один практический пример.',
  postgraduate: 'Раскрой механизм и методологию. Отдели выводы от предположений, укажи ограничения и открытые исследовательские вопросы.',
  associateProfessor: 'Дай глубокий разбор для преподавателя вуза. Сопоставь подходы, покажи тонкости аргументации и разберись, где возможны ошибки в понимании.',
  academician: 'Дай сжатый экспертный анализ. Выдели научную значимость, оцени обоснованность выводов и границы их применимости, укажи связи с другими направлениями исследований.',
};

export function explanationPrompt(text, audience) {
  const id = audienceId(audience);
  if (id === 'original') return null;
  return `Ты гуру текущей темы, доктор наук, профессор. Напиши пост о тексте "${text}". Аудитория — ${AUDIENCES[id].toLowerCase()}. ${guidance[id]} Раскрой суть текста на понятных этой аудитории примерах из повседневной жизни, физики, философии, литературы или математики. Тон — дружеский.`;
}

export function helperError(response, fallback) {
  const message = response?.error || fallback;
  // A helper started before the extension update still sends provider names and no error code.
  const legacy = /dark\s*api|speechkit/iu.test(message);
  const error = new Error(legacy ? `${fallback} Перезапустите локальный помощник, чтобы обновить его.` : message);
  error.code = response?.code;
  if (!error.code && /speechkit отклонил ключ/iu.test(message)) error.code = 'SPEECH_KEY_REJECTED';
  return error;
}

export async function requestExplanation(prompt) {
  if (!globalThis.chrome?.runtime?.id) {
    throw new Error('Для объяснения откройте Словолупу как расширение Chrome.');
  }
  const response = await chrome.runtime.sendMessage({ type: 'explain-selection', prompt });
  if (!response?.text) throw helperError(response, 'Не удалось получить объяснение.');
  return response.text;
}
