import { analyze } from './analyzer.cjs';
import { translateEnglish, translateWord } from './translation.mjs';
import { explanationPrompt, helperError, requestExplanation } from './explanation.js';
import { needsHeadingPeriod } from './analysis-text.js';
import { AUDIENCES, DEFAULTS } from './settings.js';
import latinFont from '@fontsource-variable/manrope/files/manrope-latin-wght-normal.woff2';
import cyrillicFont from '@fontsource-variable/manrope/files/manrope-cyrillic-wght-normal.woff2';

let mapFontLoaded = false;
function loadMapFont() {
  if (mapFontLoaded) return;
  mapFontLoaded = true;
  for (const [data, unicodeRange] of [[latinFont, 'U+0000-00FF,U+2000-206F'], [cyrillicFont, 'U+0400-045F,U+2116']]) {
    const font = new FontFace('Slovolupa Map', data, { weight: '200 800', unicodeRange });
    font.load().then((loaded) => document.fonts.add(loaded)).catch(() => {});
  }
}

const CATEGORY_LABEL = { content: 'Значимое слово', pronoun: 'Местоимение', interjection: 'Междометие', stopword: 'Стоп-слово', short: 'Короткое слово' };
const SPEECH_VOICES = [
  ['marina', 'Marina'], ['filipp', 'Filipp'], ['ermil', 'Ermil'], ['jane', 'Jane'], ['omazh', 'Omazh'],
  ['zahar', 'Zahar'], ['dasha', 'Dasha'], ['madi_ru', 'Madi'], ['saule_ru', 'Saule'],
];
const CSS = `
:host { all: initial !important; position: fixed !important; left: var(--lens-x, 12px) !important; top: var(--lens-y, 12px) !important; display: block !important; z-index: 2147483647 !important; color-scheme: light !important; }
:host([data-mode="selection"]) .word-info { display: none !important; }
* { box-sizing: border-box; }
.panel { width: var(--available-width); height: var(--available-height); display: flex; flex-direction: column; overflow: hidden; background: #fbfcfa; border: 1px solid #d8e1db; border-radius: 18px; box-shadow: 0 18px 60px #132c2633, 0 2px 8px #132c2612; color: #193b33; font: 14px/1.5 system-ui, -apple-system, 'Segoe UI', sans-serif; text-align: left; direction: ltr; letter-spacing: normal; }
button { font: inherit; cursor: pointer; border: 0; color: inherit; }
button:focus-visible, [tabindex]:focus-visible { outline: 2px solid #3c8069; outline-offset: -3px; }
.header { display: flex; align-items: center; gap: 10px; padding: 16px 18px 10px; flex: 0 0 auto; }
.header-selection { gap: 8px; padding: 3px 12px; min-height: 36px; border-bottom: 1px solid #e4e9e3; }
.header-selection .heading { display: flex; align-items: baseline; flex-wrap: wrap; gap: 2px 8px; line-height: 1.2; }
.header-selection .logo, .header-selection .close { flex: 0 0 28px; width: 28px; height: 28px; }
.logo { width: 30px; height: 30px; display: flex; gap: 3px; align-items: end; justify-content: center; padding: 7px; background: #174b3e; border-radius: 9px; }
.logo i { display: block; width: 4px; background: #d4efd7; border-radius: 1px; height: 8px; }
.logo i:nth-child(2) { height: 17px; } .logo i:nth-child(3) { height: 12px; }
.heading { flex: 1; min-width: 0; } .heading strong { display: block; font-size: 14px; letter-spacing: -.2px; } .eyebrow { font-size: 10px; letter-spacing: 1px; text-transform: uppercase; color: #73857b; }
.close { width: 30px; height: 30px; border-radius: 8px; background: transparent; font-size: 22px; line-height: 1; color: #6f7f77; } .close:hover { background: #eaf0eb; }
.summary { display: flex; flex-wrap: wrap; gap: 6px; padding: 0 18px 12px; } .pill { padding: 3px 8px; background: #edf2ed; color: #52665b; border-radius: 5px; font-size: 11px; }
.summary-bottom { flex: 0 0 auto; padding: 5px 12px; border-top: 0; }
.tabs { padding: 0 18px; display: flex; flex-wrap: wrap; gap: 0 18px; border-bottom: 1px solid #e4e9e3; flex: 0 0 auto; } .tab { padding: 8px 0; background: transparent; font-size: 12px; border-bottom: 2px solid transparent; color: #78877d; } .tab[aria-selected=true] { border-color: #26654c; color: #20573f; font-weight: 650; }
.tabs-bottom { margin-top: auto; padding: 0 12px; border-top: 1px solid #e4e9e3; border-bottom: 0; }
.tabs-bottom + .summary-bottom { border-top: 0; }
.body { position: relative; padding: 18px; min-height: 0; overflow: auto; overscroll-behavior: contain; flex: 1 1 auto; scrollbar-width: thin; }
.legend { display: flex; flex-wrap: wrap; gap: 10px; font-size: 10px; color: #75847b; margin-bottom: 14px; align-items: center; } .legend b { font-size: 14px; color: #255c43; } .water-toggle { margin-left: auto; border-radius: 5px; background: #eaf0e9; padding: 4px 8px; font-size: 10px; } .water-toggle[aria-pressed=true] { background: #f9e9cd; color: #8b5b17; }
.legend-actions { display: flex; flex-wrap: wrap; gap: 6px; margin-left: auto; }
.legend-actions .water-toggle { margin-left: 0; }
.explain-button { border-radius: 5px; background: #dcebdc; color: #20573f; padding: 4px 8px; font-size: 10px; }
.explanation { position: fixed; z-index: 2; inset: 10px auto auto 10px; width: calc(50vw - 20px); height: calc(100dvh - 20px); max-width: none; max-height: none; margin: 0; padding: 0; border: 1px solid #d8e1db; border-radius: 14px; background: #fbfcfa; color: #193b33; font: 15px/1.65 system-ui, sans-serif; }
.explanation[open] { display: flex; flex-direction: column; }
.explanation::backdrop { background: #e7f0e980; }
.explanation .header { flex-wrap: wrap; border-bottom: 1px solid #e4e9e3; }
.explanation-heading { flex: 1; display: flex; align-items: center; flex-wrap: wrap; gap: 4px 10px; }
.explanation h2 { margin: 0; font-size: 18px; }
.explanation-actions { display: flex; align-items: center; gap: 6px; } .explanation .speak-button { border: 1px solid #b8cbbd; border-radius: 6px; padding: 5px 8px; background: #edf4ed; color: #20573f; font-size: 11px; white-space: nowrap; } .explanation .speak-button[aria-pressed=true] { background: #f9e9cd; color: #805314; } .explanation .speak-button:disabled, .speech-control:disabled { opacity: .55; cursor: not-allowed; }
.playback-controls { display: none; align-items: center; flex-wrap: wrap; gap: 4px; margin: 0 0 9px; padding: 4px 6px; border: 1px solid #d8e5da; border-radius: 7px; background: #f3f8f3; } .playback-controls.visible { display: flex; } .speech-control { display: grid; width: 26px; height: 26px; place-items: center; border: 1px solid #b8cbbd; border-radius: 50%; padding: 0; background: #fff; color: #20573f; font: 14px/1 system-ui, sans-serif; } .speech-control:hover:not(:disabled) { background: #e3efe5; } .speech-control.stop { background: #f9e9cd; color: #805314; } .speed-controls, .voice-controls { display: flex; align-items: center; gap: 3px; margin-left: 2px; padding-left: 5px; border-left: 1px solid #d8e5da; } .speed-controls input { width: 64px; accent-color: #28654c; } .speed-value { min-width: 30px; color: #356049; font-size: 10px; font-variant-numeric: tabular-nums; } .voice-controls select { max-width: 112px; height: 26px; border: 1px solid #b8cbbd; border-radius: 5px; background: #fff; color: #20573f; font: 11px system-ui, sans-serif; } .playback-controls .hint { margin: 0 0 0 3px; font-size: 10px; white-space: nowrap; }
.explanation-body { flex: 1 1 auto; min-height: 0; padding: 16px 18px; overflow-y: scroll; overflow-x: hidden; overscroll-behavior: contain; scrollbar-color: #6d9981 #edf2ed; scrollbar-width: auto; }
.explanation-body::-webkit-scrollbar { width: 12px; } .explanation-body::-webkit-scrollbar-track { background: #edf2ed; } .explanation-body::-webkit-scrollbar-thumb { min-height: 36px; border: 3px solid #edf2ed; border-radius: 8px; background: #6d9981; }
.explanation-text { overflow-wrap: anywhere; }
.explanation[data-audience="original"] .explanation-text { white-space: pre-wrap; }
.explanation-text::highlight(slovolupa-current-sentence) { background: #ffd5e0; color: #193b33; }
.explanation-text > :first-child { margin-top: 0; } .explanation-text > :last-child { margin-bottom: 0; }
.explanation-text h1, .explanation-text h2, .explanation-text h3 { line-height: 1.25; color: #174b3e; } .explanation-text h1 { font-size: 1.45em; } .explanation-text h2 { font-size: 1.22em; } .explanation-text h3 { font-size: 1.08em; }
.explanation-text p { margin: .75em 0; } .explanation-text ul, .explanation-text ol { margin: .7em 0; padding-left: 1.5em; } .explanation-text li + li { margin-top: .25em; }
.explanation-text blockquote { margin: .8em 0; padding: .25em 0 .25em .8em; border-left: 3px solid #79a992; color: #49685b; } .explanation-text pre { margin: .8em 0; padding: .75em; overflow: auto; border-radius: 7px; background: #eaf1ea; font: .88em/1.45 ui-monospace, Consolas, monospace; white-space: pre-wrap; }
.explanation-text code { padding: .08em .25em; border-radius: 3px; background: #eaf1ea; font: .9em ui-monospace, Consolas, monospace; } .explanation-text pre code { padding: 0; background: transparent; } .explanation-text a { color: #176044; text-decoration-thickness: 1px; }
.explanation .hint { margin: 0 0 10px; font-size: 12px; color: #52665b; }
.explanation details { margin-top: 16px; font-size: 12px; }
.explanation summary { cursor: pointer; color: #20573f; }
.explanation textarea { display: block; width: 100%; margin-top: 8px; padding: 8px; color: inherit; font: inherit; }
.text { margin: 0; white-space: pre-wrap; overflow-wrap: anywhere; line-height: 1.65; color: #204b37; font-size: 16px; font-family: 'Slovolupa Map', 'Segoe UI Variable', system-ui, sans-serif; }
.reading-ruler { position: fixed; z-index: 2147483646; display: none; overflow: hidden; border: 1px solid #b98b52; border-radius: 3px; background: linear-gradient(100deg, #efd9ad, #e2bd80 48%, #f2dcb0); box-shadow: 0 2px 7px #5a3a1a35, inset 0 1px #fff5dc; color: #65431d; pointer-events: none; }
.reading-ruler.visible { display: block; }
.reading-ruler svg { display: block; width: 100%; height: 100%; }
.reading-ruler line { stroke: #765020; stroke-width: 1; shape-rendering: crispEdges; opacity: .9; }
.reading-ruler text { fill: #68461f; font: 10px/1 system-ui, sans-serif; font-weight: 650; user-select: none; }
.word { border-radius: 3px; } .word:hover { background: #deebdc; } .water { color: #7e887e; } .show-water .water { background: #faecd2; color: #8e662c; }
.word.top-frequency { font-family: Georgia, 'Times New Roman', serif; font-weight: 700; }
.word-info { position: fixed; z-index: 1; display: none; max-width: min(260px, calc(100vw - 10px)); padding: 3px 5px; border: 1px solid #c7d6cc; border-radius: 5px; background: #f7fbf6; box-shadow: 0 3px 12px #132c2630; color: #294d3d; font: 9px/1.35 system-ui, -apple-system, 'Segoe UI', sans-serif; pointer-events: none; }
.word-info.visible { display: block; }
.translation { padding: 12px 15px; margin: 0 0 16px; background: #edf3ec; border-radius: 9px; }
.translation strong { display: block; margin-bottom: 4px; }
.translation-text { white-space: pre-wrap; overflow-wrap: anywhere; }
.translation-text .translation-highlight { background: #ffe052; border-radius: 3px; }
.translation-text .translation-highlight.nearby { background: #fff1a8; }
.word.original-highlight { background: #a1e4a8; color: #173e30; }
.hint { color: #849086; font-size: 10px; margin: 15px 0 0; }
.footer { display: flex; justify-content: space-between; gap: 10px; padding: 10px 18px; border-top: 1px solid #e4e9e3; color: #7c8c80; font-size: 10px; flex: 0 0 auto; } .local { color: #47735a; }
.stats { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; } .stat { padding: 12px; border-radius: 9px; background: #eff3ec; } .stat b { display: block; color: #20533e; font-size: 23px; font-weight: 550; line-height: 1.3; } .stat span { font-size: 10px; color: #738271; }
.detail { margin-top: 16px; display: grid; gap: 6px; font-size: 12px; } .detail div { display: flex; justify-content: space-between; border-bottom: 1px solid #edf0e9; padding: 4px 0; }
.note { font-size: 11px; color: #7a887c; margin: 15px 0 0; }
table { width: 100%; border-collapse: collapse; font-size: 11px; } th { text-align: right; color: #839082; font-size: 9px; font-weight: 500; padding: 0 4px 8px; } th:first-child { text-align: left; } td { padding: 8px 4px; text-align: right; border-top: 1px solid #e7ece3; } td:first-child { text-align: left; overflow-wrap: anywhere; max-width: 180px; } td strong { font-size: 13px; font-weight: 650; } .forms { display: block; color: #839082; font-size: 10px; margin-top: 2px; } .empty { padding: 20px 0; color: #7c8879; }
@media (prefers-reduced-motion: no-preference) { .panel { animation: enter 110ms ease-out; } @keyframes enter { from { opacity: 0; transform: translateY(3px); } to { opacity: 1; transform: none; } } }
`;

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}
function button(text, className, action, label) {
  const node = el('button', className, text);
  node.type = 'button';
  if (label) { node.setAttribute('aria-label', label); node.title = label; }
  node.addEventListener('click', action);
  return node;
}

// The model response is untrusted: build Markdown elements through the DOM instead
// of assigning HTML, so tags returned by a model cannot execute on the page.
function appendMarkdownInline(parent, source) {
  const pattern = /(`[^`]*`|\*\*[^*]+\*\*|__[^_]+__|~~[^~]+~~|\[[^\]]+\]\(https?:\/\/[^\s)]+\)|\*[^*]+\*|_[^_]+_)/g;
  let position = 0;
  for (const match of source.matchAll(pattern)) {
    if (match.index > position) parent.append(document.createTextNode(source.slice(position, match.index)));
    const token = match[0];
    let element;
    if (token.startsWith('`')) element = el('code', '', token.slice(1, -1));
    else if (token.startsWith('**') || token.startsWith('__')) element = el('strong', '', token.slice(2, -2));
    else if (token.startsWith('~~')) element = el('s', '', token.slice(2, -2));
    else if (token.startsWith('[')) {
      const [, label, href] = token.match(/^\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)$/) || [];
      if (label && href) {
        element = el('a', '', label); element.href = href; element.target = '_blank'; element.rel = 'noopener noreferrer';
      }
    } else element = el('em', '', token.slice(1, -1));
    parent.append(element || document.createTextNode(token));
    position = match.index + token.length;
  }
  if (position < source.length) parent.append(document.createTextNode(source.slice(position)));
}

function renderMarkdown(output, markdown) {
  const fragment = document.createDocumentFragment();
  const lines = markdown.replace(/\r\n?/g, '\n').split('\n');
  for (let index = 0; index < lines.length;) {
    const line = lines[index];
    if (!line.trim()) { index++; continue; }
    if (/^```/.test(line)) {
      const code = []; index++;
      while (index < lines.length && !/^```/.test(lines[index])) code.push(lines[index++]);
      if (index < lines.length) index++;
      const pre = el('pre'); pre.append(el('code', '', code.join('\n'))); fragment.append(pre); continue;
    }
    const heading = line.match(/^(#{1,6})\s+(\S.*)$/);
    if (heading) {
      const node = el(`h${heading[1].length}`);
      appendMarkdownInline(node, heading[2].trimEnd());
      if (needsHeadingPeriod(node.textContent)) node.append('.');
      // Speech and highlighting share textContent, which omits block boundaries.
      if (fragment.lastChild) fragment.append('\n');
      fragment.append(node, '\n');
      index++;
      continue;
    }
    if (/^\s{0,3}([-*_])(?:\s*\1){2,}\s*$/.test(line)) { fragment.append(el('hr')); index++; continue; }
    const listMatch = line.match(/^\s*([-*+])\s+(.+)$/);
    const orderedMatch = line.match(/^\s*\d+[.)]\s+(.+)$/);
    if (listMatch || orderedMatch) {
      const ordered = Boolean(orderedMatch); const list = el(ordered ? 'ol' : 'ul');
      while (index < lines.length) {
        const item = ordered ? lines[index].match(/^\s*\d+[.)]\s+(.+)$/) : lines[index].match(/^\s*[-*+]\s+(.+)$/);
        if (!item) break;
        const node = el('li'); appendMarkdownInline(node, item[1]); list.append(node); index++;
      }
      fragment.append(list); continue;
    }
    if (line.startsWith('>')) {
      const quote = el('blockquote');
      while (index < lines.length && lines[index].startsWith('>')) {
        if (quote.childNodes.length) quote.append(document.createElement('br'));
        appendMarkdownInline(quote, lines[index++].replace(/^>\s?/, ''));
      }
      fragment.append(quote); continue;
    }
    const paragraph = el('p');
    while (index < lines.length && lines[index].trim() && !/^```|^#{1,6}\s+\S|^\s*([-*+])\s+|^\s*\d+[.)]\s+|^>/.test(lines[index])) {
      if (paragraph.childNodes.length) paragraph.append(document.createElement('br'));
      appendMarkdownInline(paragraph, lines[index++]);
    }
    fragment.append(paragraph);
  }
  output.replaceChildren(fragment);
}

function speechSentenceRanges(text) {
  const ranges = [];
  // Keep the same boundaries as splitForSpeech, including headings ending in a colon.
  for (const match of text.matchAll(/[^.!?…\r\n]+(?:[.!?…]+[»”’"')\]}]*)?|[.!?…]+/gu)) {
    const source = match[0];
    const left = source.search(/\S/u);
    const right = source.search(/\s*$/u);
    if (left < 0 || right <= left) continue;
    ranges.push({ text: source.slice(left, right), start: match.index + left, end: match.index + right });
  }
  return ranges;
}

function textRangeForOffsets(root, start, end) {
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  let position = 0;
  let startPoint;
  let endPoint;
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const nextPosition = position + node.data.length;
    if (!startPoint && start >= position && start <= nextPosition) startPoint = [node, start - position];
    if (!endPoint && end >= position && end <= nextPosition) endPoint = [node, end - position];
    if (startPoint && endPoint) break;
    position = nextPosition;
  }
  if (!startPoint || !endPoint) return null;
  const range = document.createRange();
  range.setStart(...startPoint);
  range.setEnd(...endPoint);
  return range;
}

function textOffsetForNode(root, target, targetOffset) {
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  let position = 0;
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    if (node === target) return position + Math.min(targetOffset, node.data.length);
    position += node.data.length;
  }
  return -1;
}

function textOffsetAtPoint(root, x, y) {
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  let position = 0;
  let nearest = { distance: Infinity, offset: -1 };
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    for (let index = 0; index < node.data.length; index++) {
      const range = document.createRange();
      range.setStart(node, index);
      range.setEnd(node, index + 1);
      const rect = range.getBoundingClientRect();
      if (!rect.width && !rect.height) continue;
      if (x >= rect.left && x <= rect.right && y >= rect.top && y <= rect.bottom) return position + index;
      const dx = Math.max(rect.left - x, 0, x - rect.right);
      const dy = Math.max(rect.top - y, 0, y - rect.bottom);
      const distance = dx * dx + dy * dy;
      if (distance < nearest.distance) nearest = { distance, offset: position + index };
    }
    position += node.data.length;
  }
  return nearest.offset;
}

export class Lens {
  constructor({ onClose, onWaterChange, getAudience = () => DEFAULTS.audience, getExamples = () => DEFAULTS }) {
    this.onClose = onClose;
    this.onWaterChange = onWaterChange;
    this.getAudience = getAudience;
    this.getExamples = getExamples;
    this.host = el('word-lens-overlay');
    this.host.id = 'word-lens-overlay';
    this.shadow = this.host.attachShadow({ mode: 'open' });
    const style = el('style'); style.textContent = CSS;
    this.panel = el('section', 'panel');
    this.panel.setAttribute('role', 'dialog');
    this.panel.setAttribute('aria-label', 'Словолупа — анализ текста');
    this.wordInfo = el('div', 'word-info');
    this.wordInfo.setAttribute('role', 'tooltip');
    this.shadow.append(style, this.panel, this.wordInfo);
    this.tab = 'map';
    this.visible = false;
    this.onSpeechToggle = null;
    this.onExplanationKey = null;
    this.onRulerKey = null;
  }
  contains(event) { return event.composedPath().includes(this.host); }
  get explanationOpen() { return Boolean(this.explanationDialog?.open); }
  toggleSpeech() { return this.onSpeechToggle?.() || false; }
  handleExplanationKey(event) { return this.onExplanationKey?.(event) || false; }
  handleRulerKey(event) {
    if (!this.visible || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return false;
    if (event.key !== 'ArrowUp' && event.key !== 'ArrowDown') return false;
    return this.onRulerKey?.(event.key === 'ArrowUp' ? -1 : 1) || false;
  }

  showExplanation(automatic = false) {
    const audience = this.getAudience();
    const examples = this.getExamples();
    const settingsKey = JSON.stringify([audience, examples]);
    if (this.explanationOpen && this.explanationDialog.dataset.settingsKey === settingsKey) return;
    this.closeExplanation?.();
    const prompt = explanationPrompt(this.result.text, audience, examples);
    const original = prompt === null;
    const dialog = el('dialog', 'explanation');
    dialog.dataset.audience = audience;
    dialog.dataset.settingsKey = settingsKey;
    dialog.setAttribute('aria-labelledby', 'explanation-title');
    const title = el('h2', '', 'Аудитория');
    title.id = 'explanation-title';
    const heading = el('div', 'explanation-heading');
    heading.append(title, el('span', 'pill', AUDIENCES[audience]));
    const close = button('×', 'close', () => closeDialog(), original ? 'Закрыть озвучку' : 'Закрыть объяснение');
    let isSpeaking = false;
    let isPaused = false;
    let simulatedReading = false;
    let readingTimer;
    let readingStartedAt = 0;
    let remainingReadingMs = 0;
    let activeAudio;
    let playbackUrls = [];
    let audioSources = [];
    let audioRequestId = 0;
    let speechRequestId = 0;
    let speechSpeed = 1.5;
    let speechVoice = 'filipp';
    let sentenceIndex = 0;
    let requestedSentenceIndex = 0;
    let spokenText = '';
    let spokenSentences = [];
    let spokenSentenceRanges = [];
    const speechHighlightName = 'slovolupa-current-sentence';
    const playback = el('div', 'playback-controls');
    playback.setAttribute('aria-label', 'Управление озвучкой');
    const speechStatus = el('span', 'hint', '');
    const finish = () => {
      isSpeaking = false;
      isPaused = false;
      simulatedReading = false;
      clearTimeout(readingTimer);
      readingTimer = undefined;
      remainingReadingMs = 0;
      activeAudio?.pause();
      activeAudio = undefined;
      playbackUrls = [];
      for (const source of audioSources) if (source) URL.revokeObjectURL(source);
      audioSources = [];
      audioRequestId += 1;
      speechRequestId += 1;
      sentenceIndex = 0;
      requestedSentenceIndex = 0;
      spokenText = '';
      spokenSentences = [];
      spokenSentenceRanges = [];
      globalThis.CSS?.highlights?.delete(speechHighlightName);
      playback.classList.remove('visible');
      speak.textContent = 'Произнести вслух';
      speak.setAttribute('aria-pressed', 'false');
      speak.disabled = false;
      updateControls();
    };
    const updateControls = () => {
      pause.disabled = !isSpeaking || isPaused || (!simulatedReading && !activeAudio);
      resume.disabled = !isSpeaking || !isPaused || (!simulatedReading && !activeAudio);
      stop.disabled = !isSpeaking;
      const sentenceCount = simulatedReading ? spokenSentenceRanges.length : playbackUrls.length;
      previous.disabled = !isSpeaking || !sentenceCount || sentenceIndex === 0;
      next.disabled = !isSpeaking || !sentenceCount || sentenceIndex >= sentenceCount - 1;
      speechStatus.textContent = isSpeaking && sentenceCount ? `${simulatedReading ? 'Чтение без звука · ' : ''}${sentenceIndex + 1} / ${sentenceCount}` : '';
    };
    const highlightCurrentSentence = () => {
      if (!globalThis.CSS?.highlights || typeof Highlight === 'undefined') return;
      const sentence = spokenSentenceRanges[sentenceIndex];
      const rootText = result.textContent;
      const rootOffset = rootText.indexOf(spokenText);
      if (!sentence || rootOffset < 0) return;
      const range = textRangeForOffsets(result, rootOffset + sentence.start, rootOffset + sentence.end);
      if (!range) return;
      globalThis.CSS.highlights.set(speechHighlightName, new Highlight(range));
      requestAnimationFrame(() => {
        if (!isSpeaking || sentence !== spokenSentenceRanges[sentenceIndex]) return;
        const line = Array.from(range.getClientRects()).at(-1);
        const viewport = body.getBoundingClientRect();
        const safetyGap = 28;
        if (line && line.bottom > viewport.bottom - safetyGap) {
          body.scrollBy({
            top: line.bottom - viewport.bottom + safetyGap,
            behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth',
          });
        }
      });
    };
    const startAudio = (source, requestId) => {
      if (!isSpeaking || requestId !== audioRequestId) return;
      const audio = new Audio(source);
      activeAudio = audio;
      updateControls();
      audio.onended = () => {
        if (audio !== activeAudio) return;
        if (sentenceIndex + 1 < playbackUrls.length) playSentence(sentenceIndex + 1);
        else finish();
      };
      audio.onerror = () => {
        if (audio !== activeAudio) return;
        finish();
        alert('Браузер не смог воспроизвести полученный аудиофайл.');
      };
      if (isPaused) return;
      audio.play().catch(() => {
        if (audio !== activeAudio) return;
        finish();
        alert('Браузер не разрешил воспроизведение озвучки.');
      });
    };
    const simulatedSentenceDuration = (index) => {
      const words = spokenSentences[index]?.match(/[\p{L}\p{N}]+(?:[’'-][\p{L}\p{N}]+)*/gu)?.length || 1;
      return words * 2000;
    };
    const showSimulatedSentence = (index, duration = simulatedSentenceDuration(index)) => {
      if (!isSpeaking || !spokenSentenceRanges[index]) return;
      clearTimeout(readingTimer);
      activeAudio?.pause();
      activeAudio = undefined;
      simulatedReading = true;
      sentenceIndex = index;
      highlightCurrentSentence();
      remainingReadingMs = duration;
      updateControls();
      if (isPaused) return;
      readingStartedAt = Date.now();
      readingTimer = setTimeout(() => {
        if (!isSpeaking || isPaused || !simulatedReading) return;
        if (sentenceIndex + 1 < spokenSentenceRanges.length) showSimulatedSentence(sentenceIndex + 1);
        else finish();
      }, duration);
    };
    const playSentence = (nextIndex, preservePause = false) => {
      if (!isSpeaking) return;
      if (simulatedReading) {
        isPaused = preservePause;
        showSimulatedSentence(nextIndex);
        return;
      }
      if (!playbackUrls[nextIndex]) return;
      activeAudio?.pause();
      activeAudio = undefined;
      sentenceIndex = nextIndex;
      isPaused = preservePause;
      highlightCurrentSentence();
      updateControls();
      const requestId = ++audioRequestId;
      if (audioSources[sentenceIndex]) {
        startAudio(audioSources[sentenceIndex], requestId);
        return;
      }
      chrome.runtime.sendMessage({ type: 'fetch-speech-audio', url: playbackUrls[sentenceIndex] }).then((response) => {
        if (!isSpeaking || requestId !== audioRequestId) return;
        if (!response?.audio) throw helperError(response, 'Помощник не вернул аудиофайл.');
        const binary = atob(response.audio);
        const bytes = new Uint8Array(binary.length);
        for (let index = 0; index < binary.length; index++) bytes[index] = binary.charCodeAt(index);
        audioSources[sentenceIndex] = URL.createObjectURL(new Blob([bytes], { type: response.contentType || 'audio/mpeg' }));
        startAudio(audioSources[sentenceIndex], requestId);
      }).catch((error) => {
        if (!isSpeaking || requestId !== audioRequestId) return;
        if (error?.code === 'SPEECH_KEY_REJECTED') {
          playbackUrls = [];
          speak.textContent = 'Чтение без звука';
          speak.disabled = true;
          showSimulatedSentence(Math.min(sentenceIndex, Math.max(0, spokenSentenceRanges.length - 1)));
          return;
        }
        finish();
        alert(error?.message || 'Не удалось получить аудио для озвучки.');
      });
    };
    const pauseSpeech = () => {
      if (simulatedReading) {
        if (!isSpeaking || isPaused) return;
        clearTimeout(readingTimer);
        remainingReadingMs = Math.max(0, remainingReadingMs - (Date.now() - readingStartedAt));
        isPaused = true;
        updateControls();
        return;
      }
      activeAudio?.pause();
      isPaused = true;
      updateControls();
    };
    const resumeSpeech = () => {
      if (simulatedReading) {
        if (!isSpeaking || !isPaused) return;
        isPaused = false;
        showSimulatedSentence(sentenceIndex, remainingReadingMs || simulatedSentenceDuration(sentenceIndex));
        return;
      }
      if (!activeAudio) return;
      isPaused = false;
      activeAudio.play().catch(() => { isPaused = true; });
      updateControls();
    };
    const toggleSpeech = () => {
      if (!isSpeaking) return false;
      if (simulatedReading) {
        if (isPaused) resumeSpeech(); else pauseSpeech();
        return true;
      }
      // During a speed/voice change the next audio object may not exist yet.
      // Remember the requested pause so it is honoured as soon as it arrives.
      if (!activeAudio) {
        isPaused = !isPaused;
        updateControls();
        return true;
      }
      if (isPaused) resumeSpeech();
      else pauseSpeech();
      return true;
    };
    this.onSpeechToggle = toggleSpeech;
    const pause = button('⏸', 'speech-control', pauseSpeech, 'Приостановить озвучку');
    const resume = button('▶', 'speech-control', resumeSpeech, 'Продолжить озвучку');
    const stop = button('■', 'speech-control stop', finish, 'Остановить озвучку');
    const previous = button('⏮', 'speech-control', () => playSentence(Math.max(0, sentenceIndex - 1)), 'Вернуться на одно предложение назад');
    const next = button('⏭', 'speech-control', () => playSentence(sentenceIndex + 1), 'Перейти на одно предложение вперёд');
    const speedControls = el('div', 'speed-controls');
    speedControls.setAttribute('aria-label', 'Скорость произношения');
    const speedDown = button('−', 'speech-control', () => changeSpeed(speechSpeed - .1), 'Уменьшить скорость на 0.1');
    const speedSlider = el('input', '');
    speedSlider.type = 'range';
    speedSlider.min = '.5'; speedSlider.max = '2'; speedSlider.step = '.1'; speedSlider.value = String(speechSpeed);
    speedSlider.setAttribute('aria-label', 'Скорость произношения');
    speedSlider.addEventListener('input', () => changeSpeed(Number(speedSlider.value)));
    const speedUp = button('+', 'speech-control', () => changeSpeed(speechSpeed + .1), 'Увеличить скорость на 0.1');
    const speedValue = el('span', 'speed-value', `${speechSpeed.toFixed(1)}×`);
    speedControls.append(speedDown, speedSlider, speedUp, speedValue);
    const voiceControls = el('div', 'voice-controls');
    voiceControls.setAttribute('aria-label', 'Голос произношения');
    const voiceSelect = el('select', '');
    voiceSelect.setAttribute('aria-label', 'Голос произношения');
    for (const [value, label] of SPEECH_VOICES) {
      const option = el('option', '', label); option.value = value;
      voiceSelect.append(option);
    }
    voiceSelect.value = speechVoice;
    voiceSelect.addEventListener('change', () => changeVoice(voiceSelect.value));
    voiceControls.append(voiceSelect);
    playback.append(pause, resume, stop, previous, next, speedControls, voiceControls, speechStatus);
    const requestSpeech = (startAt) => {
      requestedSentenceIndex = startAt;
      const requestId = ++speechRequestId;
      const text = original ? result.textContent : spokenText;
      chrome.runtime.sendMessage({ type: 'synthesize-speech', text, speed: speechSpeed, voice: speechVoice }).then((response) => {
        if (!isSpeaking || requestId !== speechRequestId) return;
        if (!Array.isArray(response?.urls) || !response.urls.length) throw helperError(response, 'Помощник не вернул аудио.');
        playbackUrls = response.urls;
        speak.textContent = 'Произнести вслух';
        speak.disabled = false;
        playSentence(Math.min(requestedSentenceIndex, playbackUrls.length - 1), isPaused);
      }).catch((error) => {
        if (!isSpeaking || requestId !== speechRequestId) return;
        if (error?.code === 'SPEECH_KEY_REJECTED') {
          playbackUrls = [];
          speak.textContent = 'Чтение без звука';
          speak.disabled = true;
          showSimulatedSentence(Math.min(requestedSentenceIndex, Math.max(0, spokenSentenceRanges.length - 1)));
          return;
        }
        finish();
        alert(error?.message || 'Не удалось подготовить озвучку.');
      });
    };
    const startSpeaking = (startAt = 0) => {
      if (isSpeaking) return;
      spokenText = result.textContent.trim();
      if (!spokenText || result.dataset.ready !== 'true') return;
      spokenSentenceRanges = speechSentenceRanges(spokenText);
      spokenSentences = spokenSentenceRanges.map((sentence) => sentence.text);
      if (!spokenSentences.length) return;
      isSpeaking = true;
      playback.classList.add('visible');
      speak.textContent = 'Готовим озвучку…';
      speak.setAttribute('aria-pressed', 'true');
      speak.disabled = true;
      updateControls();
      requestSpeech(startAt);
    };
    const restartSpeech = (label) => {
      if (!isSpeaking) return;
      if (simulatedReading) return;
      const resumeAt = playbackUrls.length ? sentenceIndex : requestedSentenceIndex;
      activeAudio?.pause();
      activeAudio = undefined;
      for (const source of audioSources) if (source) URL.revokeObjectURL(source);
      audioSources = [];
      playbackUrls = [];
      audioRequestId += 1;
      speak.textContent = label;
      speak.disabled = true;
      updateControls();
      requestSpeech(resumeAt);
    };
    const changeSpeed = (value) => {
      const nextSpeed = Math.round(Math.min(2, Math.max(.5, value)) * 10) / 10;
      if (nextSpeed === speechSpeed) return;
      speechSpeed = nextSpeed;
      speedSlider.value = String(speechSpeed);
      speedValue.textContent = `${speechSpeed.toFixed(1)}×`;
      restartSpeech('Меняем скорость…');
    };
    const changeVoice = (voice) => {
      if (!SPEECH_VOICES.some(([value]) => value === voice) || voice === speechVoice) return;
      speechVoice = voice;
      voiceSelect.value = speechVoice;
      restartSpeech('Меняем голос…');
    };
    const speak = button('Произнести вслух', 'speak-button', () => startSpeaking(),
      original ? 'Произнести исходный текст вслух' : 'Произнести весь текст объяснения вслух');
    speak.setAttribute('aria-pressed', 'false');
    speak.disabled = true;
    const actions = el('div', 'explanation-actions');
    actions.append(speak, close);
    const header = el('div', 'header');
    header.append(heading, actions);

    const body = el('div', 'explanation-body');
    const result = el('div', 'explanation-text', original ? this.result.text : 'Готовим объяснение…');
    result.setAttribute('role', 'status');
    result.addEventListener('dblclick', (event) => {
      const selection = this.shadow.getSelection?.() || getSelection();
      const rootText = result.textContent;
      const text = rootText.trim();
      const rootOffset = rootText.indexOf(text);
      let absoluteOffset = selection?.anchorNode && result.contains(selection.anchorNode)
        ? textOffsetForNode(result, selection.anchorNode, selection.anchorOffset) : -1;
      if (absoluteOffset < 0) absoluteOffset = textOffsetAtPoint(result, event.clientX, event.clientY);
      const offset = absoluteOffset - rootOffset;
      const ranges = isSpeaking ? spokenSentenceRanges : speechSentenceRanges(text);
      const index = ranges.findIndex((sentence) => offset >= sentence.start && offset <= sentence.end);
      if (index < 0) return;
      event.preventDefault();
      if (isSpeaking && simulatedReading) playSentence(index);
      else if (isSpeaking && playbackUrls.length) playSentence(index);
      else if (isSpeaking) requestedSentenceIndex = index;
      else startSpeaking(index);
    });
    const hint = original ? 'Исходный текст отправляется только на озвучку.'
      : 'Для объяснения локальный помощник отправляет текст во внешний сервис.';
    body.append(el('p', 'hint', hint), playback, result);
    if (!original) {
      const details = el('details');
      const promptField = el('textarea');
      promptField.rows = 6;
      promptField.readOnly = true;
      promptField.value = prompt;
      promptField.setAttribute('aria-label', 'Промпт с выделенным текстом');
      details.append(el('summary', '', 'Показать промпт'), promptField);
      body.append(details);
    }
    const goToSentence = (target) => {
      if (result.dataset.ready !== 'true') return;
      const ranges = isSpeaking ? spokenSentenceRanges : speechSentenceRanges(result.textContent.trim());
      if (!ranges.length) return;
      const index = Math.max(0, Math.min(target, ranges.length - 1));
      if (isSpeaking && simulatedReading) playSentence(index);
      else if (isSpeaking && playbackUrls.length) playSentence(index);
      else if (isSpeaking) requestedSentenceIndex = index;
      else startSpeaking(index);
    };
    const explanationKey = (event) => {
      if (!dialog.open || event.altKey || event.ctrlKey || event.metaKey) return false;
      if (event.key === 'ArrowLeft') goToSentence(sentenceIndex - 1);
      else if (event.key === 'ArrowRight') goToSentence(sentenceIndex + 1);
      else if (event.key === 'Home') goToSentence(0);
      else if (event.key === 'End') goToSentence(Number.MAX_SAFE_INTEGER);
      else if (event.key === 'PageUp') body.scrollBy({ top: -body.clientHeight * .85, behavior: 'auto' });
      else if (event.key === 'PageDown') body.scrollBy({ top: body.clientHeight * .85, behavior: 'auto' });
      else if (event.key === 'ArrowUp' || event.key === 'ArrowDown') {
        const lineHeight = Number.parseFloat(getComputedStyle(body).lineHeight) || 25;
        body.scrollBy({ top: event.key === 'ArrowUp' ? -lineHeight : lineHeight, behavior: 'auto' });
      } else return false;
      return true;
    };
    this.onExplanationKey = explanationKey;
    dialog.append(header, body);
    // The native close event is delayed. Stop playback before starting a new explanation.
    const closeDialog = () => {
      dialog.removeEventListener('close', closeDialog);
      dialog.close();
      if (isSpeaking) finish();
      this.onSpeechToggle = null;
      this.onExplanationKey = null;
      this.explanationDialog = null;
      this.closeExplanation = null;
      dialog.remove();
    };
    dialog.addEventListener('close', closeDialog);

    this.closeExplanation = closeDialog;
    this.explanationDialog = dialog;
    this.shadow.append(dialog);
    dialog.show();
    if (automatic) this.shadow.activeElement?.blur();
    else close.focus();
    const startReading = () => {
      result.dataset.ready = 'true';
      speak.disabled = false;
      startSpeaking();
    };
    if (original) {
      startReading();
      return;
    }
    requestExplanation(prompt).then((text) => {
      if (!dialog.open) return;
      renderMarkdown(result, text);
      startReading();
    }, (error) => { if (dialog.open) result.textContent = error.message; });
  }

  show(result, mode, highlightWater) {
    this.closeExplanation?.();
    this.hideWordInfo();
    this.host.dataset.mode = mode;
    loadMapFont();
    this.result = result;
    this.translation = result.stats.languages.join() === 'en' ? 'Подготовка перевода…' : '';
    this.translatedTokens = null;
    this.wordTranslations = new Map();
    this.mode = mode;
    this.highlightWater = highlightWater;
    this.tab = 'map';
    this.visible = true;
    if (!this.host.isConnected) document.documentElement.append(this.host);
    this.render();
    this.position();
    this.showExplanation(true);
    if (this.translation) {
      const update = (message) => {
        if (!this.visible || this.result !== result) return;
        this.translation = message;
        const output = this.shadow.querySelector('.translation-text');
        if (output) this.renderTranslation(output);
      };
      translateEnglish(result.text, update).then((translated) => {
        if (!this.visible || this.result !== result) return;
        this.translatedTokens = analyze(translated).tokens;
        update(translated);
      }, (error) => {
        update(error.message === 'Встроенный переводчик недоступен в этой вкладке Chrome.'
          ? error.message : 'Не удалось перевести текст. Закройте окно и попробуйте снова.');
      });
    }
  }
  hide() {
    this.closeExplanation?.();
    this.hideWordInfo();
    this.visible = false;
    this.host.remove();
  }
  hideWordInfo() {
    this.wordInfo.classList.remove('visible');
    this.wordInfo.replaceChildren();
  }
  showWordInfo(word, event) {
    this.hideWordInfo();
  }
  position() {
    const viewport = window.visualViewport;
    const bounds = {
      left: viewport?.offsetLeft || 0, top: viewport?.offsetTop || 0,
      width: viewport?.width || window.innerWidth, height: viewport?.height || window.innerHeight,
    };
    const halfWidth = bounds.width / 2;
    const gap = Math.min(10, halfWidth / 4, bounds.height / 4);
    const width = Math.max(1, halfWidth - gap * 2);
    const height = Math.max(1, bounds.height - gap * 2);
    this.host.style.setProperty('--available-width', `${width}px`);
    this.host.style.setProperty('--available-height', `${height}px`);
    this.host.style.setProperty("--lens-x", `${bounds.left + halfWidth + gap}px`);
    this.host.style.setProperty("--lens-y", `${bounds.top + gap}px`);
  }
  render() {
    const { stats } = this.result;
    this.onRulerKey = null;
    this.panel.replaceChildren();
    const header = el('div', 'header');
    const logo = el('div', 'logo'); logo.setAttribute('aria-hidden', 'true');
    for (let i = 0; i < 3; i++) logo.append(el('i'));
    const heading = el('div', 'heading');
    heading.append(el('span', 'eyebrow', this.mode === 'selection' ? 'Выделенный текст' : 'Абзац'), el('strong', '', 'Словолупа'));
    header.append(logo, heading, button('×', 'close', () => this.onClose(), 'Закрыть анализ (Escape)'));
    const summary = el('div', 'summary');
    for (const label of [`${stats.words} слов`, `${stats.waterPercent}% воды`, stats.languages.length === 2 ? 'RU + EN' : stats.languages[0]?.toUpperCase() || 'Другой язык']) summary.append(el('span', 'pill', label));
    const tabs = el('div', 'tabs'); tabs.setAttribute('role', 'tablist'); tabs.setAttribute('aria-label', 'Представление анализа');
    for (const [key, label] of [['map', 'Карта текста'], ['frequency', 'Частоты'], ['stats', 'Показатели']]) {
      const tab = button(label, 'tab', () => { this.tab = key; this.render(); this.shadow.getElementById(`tab-${key}`).focus({ preventScroll: true }); });
      tab.id = `tab-${key}`;
      tab.setAttribute('role', 'tab'); tab.setAttribute('aria-selected', String(this.tab === key));
      tab.setAttribute('aria-controls', 'lens-view'); tab.tabIndex = this.tab === key ? 0 : -1;
      tab.addEventListener('keydown', (event) => {
        if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
        event.preventDefault();
        const keys = ['map', 'frequency', 'stats'];
        const index = event.key === 'Home' ? 0 : event.key === 'End' ? 2 : (keys.indexOf(key) + (event.key === 'ArrowRight' ? 1 : 2)) % 3;
        this.tab = keys[index]; this.render(); this.shadow.getElementById(`tab-${this.tab}`).focus({ preventScroll: true });
      });
      tabs.append(tab);
    }
    const body = el('div', 'body'); body.id = 'lens-view'; body.setAttribute('role', 'tabpanel'); body.setAttribute('aria-labelledby', `tab-${this.tab}`); body.tabIndex = 0;
    if (this.tab === 'map') this.renderMap(body);
    else if (this.tab === 'stats') this.renderStats(body);
    else this.renderFrequency(body);
    const footer = el('div', 'footer'); footer.append(el('span', 'local', '● Анализ на устройстве'), el('span', '', 'Snowball · RU / EN'));
    if (this.mode === 'selection') {
      header.classList.add('header-selection');
      tabs.classList.add('tabs-bottom');
      summary.classList.add('summary-bottom');
      this.panel.classList.add('selection-panel');
      this.panel.append(header, body, tabs, summary);
    } else {
      this.panel.classList.remove('selection-panel');
      this.panel.append(header, summary, tabs, body, footer);
    }
  }
  renderTranslation(output) {
    if (!this.translatedTokens) {
      output.textContent = this.translation;
      return;
    }
    const fragment = document.createDocumentFragment();
    for (const token of this.translatedTokens) {
      if (!token.isWord) {
        fragment.append(document.createTextNode(token.text));
        continue;
      }
      const word = el('span', '', token.text);
      word.dataset.root = token.root;
      word.dataset.language = token.language || '';
      fragment.append(word);
    }
    output.replaceChildren(fragment);
  }

  bindWordHighlights(source, target, sourceLanguage, targetLanguage) {
    const fromEnglish = sourceLanguage === 'en';
    const highlight = fromEnglish ? 'translation-highlight' : 'original-highlight';
    const translations = this.wordTranslations;
    let hovered;
    let highlighted = [];

    function clear() {
      for (const word of highlighted) {
        word.classList.remove(highlight, 'nearby');
        if (fromEnglish) word.removeAttribute('title');
      }
      highlighted = [];
    }

    const findMatch = async (word, sourceWords, targetWords) => {
      const original = word.textContent;
      const preservedName = word.dataset.language === 'en' && targetWords.some((candidate) =>
        candidate.dataset.language === 'en' && candidate.textContent === original
      );
      let matches;
      if (preservedName) {
        matches = targetWords.filter((candidate) => candidate.dataset.language === 'en' && candidate.textContent === original);
      } else {
        if (word.dataset.language !== sourceLanguage) return;
        const key = `${sourceLanguage}:${original}`;
        if (!translations.has(key)) {
          translations.set(key, translateWord(original, sourceLanguage, targetLanguage).then((translated) =>
            new Set(analyze(translated).tokens.filter((token) => token.language === targetLanguage).map((token) => token.root))
          ).catch(() => {
            translations.delete(key);
            return new Set();
          }));
        }
        const roots = await translations.get(key);
        matches = targetWords.filter((candidate) => candidate.dataset.language === targetLanguage && roots.has(candidate.dataset.root));
      }
      if (!matches.length) return;
      let occurrence = 0;
      for (const candidate of sourceWords) {
        if (candidate === word) break;
        if (preservedName ? candidate.textContent === original : candidate.dataset.root === word.dataset.root) occurrence++;
      }
      return matches[Math.min(occurrence, matches.length - 1)];
    };

    source.addEventListener('pointerover', async (event) => {
      const word = event.target.closest('[data-root]');
      if (!word || word === hovered || !this.translatedTokens) return;
      hovered = word;
      clear();
      const sourceWords = [...source.querySelectorAll('[data-root]')];
      const targetWords = [...target.querySelectorAll('[data-root]')];
      const isCurrent = () => hovered === word && word.isConnected && target.isConnected;
      const match = await findMatch(word, sourceWords, targetWords);
      if (!isCurrent()) return;
      if (match) {
        match.classList.add(highlight);
        highlighted = [match];
      } else if (fromEnglish) {
        const index = sourceWords.indexOf(word);
        const nearby = await Promise.all([-1, 1].map(async (direction) => {
          for (let distance = 1; distance <= 3 && isCurrent(); distance++) {
            const neighbor = sourceWords[index + direction * distance];
            if (!neighbor) break;
            const candidate = await findMatch(neighbor, sourceWords, targetWords);
            if (candidate) return candidate;
          }
        }));
        if (!isCurrent()) return;
        highlighted = [...new Set(nearby.filter(Boolean))];
        for (const candidate of highlighted) {
          candidate.classList.add(highlight, 'nearby');
          candidate.title = 'Соответствие соседнего слова';
        }
      }
    });
    source.addEventListener('pointerout', (event) => {
      if (!hovered || hovered.contains(event.relatedTarget)) return;
      hovered = null;
      clear();
    });
  }

  renderMap(body) {
    let output;
    if (this.translation) {
      const section = el('section', 'translation');
      output = el('div', 'translation-text');
      output.setAttribute('role', 'status');
      this.renderTranslation(output);
      section.append(el('strong', '', 'Перевод на русский'), output);
      body.append(section);
    }
    const legend = el('div', 'legend'); legend.append(el('span', '', 'реже'), el('b', '', 'чаще → крупнее'));
    const toggle = button('Подсветить воду', 'water-toggle', () => {
      this.highlightWater = !this.highlightWater;
      toggle.setAttribute('aria-pressed', String(this.highlightWater));
      text.classList.toggle('show-water', this.highlightWater);
      this.onWaterChange(this.highlightWater);
    });
    toggle.setAttribute('aria-pressed', String(this.highlightWater));
    const actions = el('div', 'legend-actions');
    actions.append(button('Аудитория', 'explain-button', () => this.showExplanation()), toggle);
    legend.append(actions);
    const text = el('div', `text${this.highlightWater ? ' show-water' : ''}`);
    text.setAttribute('dir', 'auto');
    if (output) {
      this.bindWordHighlights(text, output, 'en', 'ru');
      this.bindWordHighlights(output, text, 'ru', 'en');
    }
    const fragment = document.createDocumentFragment();
    for (const token of this.result.tokens) {
      if (!token.isWord) { fragment.append(document.createTextNode(token.text)); continue; }
      const span = el('span', `word${token.water ? ' water' : ''}`, token.text);
      span.style.fontSize = `${token.fontSize}px`;
      if (token.topFrequency) span.classList.add('top-frequency');
      else span.style.fontWeight = token.fontWeight;
      span.dataset.root = token.root; span.dataset.count = token.count; span.dataset.category = token.category;
      span.dataset.language = token.language || '';
      fragment.append(span);
    }
    text.append(fragment);
    this.hideWordInfo();
    if (this.mode === 'selection' || this.mode === 'paragraph') {
      const ruler = el('div', 'reading-ruler');
      let rulerLineIndex = -1;
      let scaleWidth = 0;
      let scaleHeight = 0;
      const textRange = document.createRange();
      textRange.selectNodeContents(text);
      ruler.setAttribute('aria-hidden', 'true');
      const scale = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
      ruler.append(scale);
      body.append(ruler);
      const drawRuler = (width, height) => {
        scale.replaceChildren();
        scale.setAttribute('viewBox', `0 0 ${width} ${height}`);
        // CSS pixels use 96 dpi, so 1 mm is 96 / 25.4 px. This keeps the
        // centimetre and millimetre marks proportionate when the panel scales.
        const millimetre = 96 / 25.4;
        for (let mark = 0; mark <= Math.ceil(width / millimetre); mark++) {
          const x = Math.round(mark * millimetre) + .5;
          const factor = mark % 10 === 0 ? 1 : mark % 5 === 0 ? .72 : .46;
          const line = document.createElementNS('http://www.w3.org/2000/svg', 'line');
          line.setAttribute('x1', String(x)); line.setAttribute('x2', String(x));
          line.setAttribute('y1', '0'); line.setAttribute('y2', String(Math.round(height * factor)));
          scale.append(line);
          if (mark % 10 === 0) {
            const label = document.createElementNS('http://www.w3.org/2000/svg', 'text');
            label.setAttribute('x', String(x + 3)); label.setAttribute('y', String(height - 4));
            label.textContent = String(mark / 10);
            scale.append(label);
          }
        }
      };
      const measureLines = () => {
        // Inline fragments on the same line share a baseline even when font sizes differ.
        const fragments = Array.from(textRange.getClientRects()).sort((a, b) => a.top - b.top);
        const lines = [];
        for (const { top, bottom } of fragments) {
          if (bottom <= top) continue;
          const lastLine = lines.at(-1);
          if (lastLine && top < lastLine.bottom) lastLine.bottom = Math.max(lastLine.bottom, bottom);
          else lines.push({ top, bottom });
        }
        return lines;
      };
      const positionRuler = (line, reveal = false) => {
        if (!line) {
          ruler.classList.remove('visible');
          return;
        }
        const textRect = text.getBoundingClientRect();
        const viewport = body.getBoundingClientRect();
        const visibleTop = Math.max(0, viewport.top);
        const visibleBottom = Math.min(window.innerHeight, viewport.bottom);
        const lineHeight = Number.parseFloat(getComputedStyle(text).lineHeight) || 26;
        const height = Math.max(30, Math.round(lineHeight * 2));
        const width = Math.max(1, Math.round(textRect.width));
        let lineTop = line.top;
        let top = line.bottom + 3;
        if (reveal) {
          const scrollBy = Math.max(0, Math.min(top + height - visibleBottom, lineTop - visibleTop));
          const scroll = lineTop < visibleTop ? lineTop - visibleTop : scrollBy;
          if (scroll) {
            const previousScrollTop = body.scrollTop;
            body.scrollBy({ top: scroll, behavior: 'instant' });
            const scrolled = body.scrollTop - previousScrollTop;
            lineTop -= scrolled;
            top -= scrolled;
          }
        }
        // Clip the ruler at the panel edge instead of pushing it back onto the text.
        if (top <= visibleTop || top >= visibleBottom || lineTop >= visibleBottom) {
          ruler.classList.remove('visible');
          return;
        }
        const left = Math.max(4, Math.min(textRect.left, window.innerWidth - width - 4));
        ruler.style.left = `${left}px`;
        ruler.style.top = `${top}px`;
        ruler.style.width = `${width}px`;
        ruler.style.height = `${height}px`;
        ruler.style.clipPath = `inset(0 0 ${Math.max(0, top + height - visibleBottom)}px 0)`;
        if (width !== scaleWidth || height !== scaleHeight) {
          drawRuler(width, height);
          scaleWidth = width;
          scaleHeight = height;
        }
        ruler.classList.add('visible');
      };
      const showRuler = (event) => {
        if (event.pointerType && event.pointerType !== 'mouse') return;
        const lines = measureLines();
        rulerLineIndex = lines.findIndex((line, index) => {
          const nextLine = lines[index + 1];
          return !nextLine || event.clientY < (line.bottom + nextLine.top) / 2;
        });
        positionRuler(lines[rulerLineIndex]);
      };
      text.addEventListener('pointermove', showRuler);
      text.addEventListener('pointerleave', () => {
        rulerLineIndex = -1;
        ruler.classList.remove('visible');
      });
      body.addEventListener('scroll', () => {
        if (rulerLineIndex >= 0) positionRuler(measureLines()[rulerLineIndex]);
      }, { passive: true });
      this.onRulerKey = (direction) => {
        if (rulerLineIndex < 0) return false;
        const lines = measureLines();
        if (!lines.length) return false;
        rulerLineIndex = Math.max(0, Math.min(rulerLineIndex + direction, lines.length - 1));
        positionRuler(lines[rulerLineIndex], true);
        return true;
      };
    }
    body.append(legend, text, el('p', 'hint', 'Служебные слова приглушены.'));
    if (output) body.append(el('p', 'hint', 'Жёлтая подсветка показывает соответствие в переводе, зелёная — в оригинале. Светло-жёлтым отмечены переводы соседних слов.'));
  }
  renderStats(body) {
    const s = this.result.stats;
    const cards = el('div', 'stats');
    for (const [value, label] of [[s.words, 'Всего слов'], [s.coreWords, 'Слов в ядре'], [`${s.waterPercent}%`, 'Водность'], [s.nausea.toFixed(2), 'Классическая тошнота']]) {
      const card = el('div', 'stat'); card.append(el('b', '', value), el('span', '', label)); cards.append(card);
    }
    const detail = el('div', 'detail');
    for (const [label, value] of [['Символов с пробелами', s.characters], ['Символов без пробелов', s.charactersWithoutSpaces], ['Уникальных основ', s.vocabulary], ['Уникальных основ ядра', s.coreVocabulary], ['Местоимений', s.categories.pronoun], ['Междометий', s.categories.interjection], ['Других стоп-слов', s.categories.stopword], ['Коротких слов', s.categories.short]]) {
      const row = el('div'); row.append(el('span', '', label), el('strong', '', value)); detail.append(row);
    }
    body.append(cards, detail, el('p', 'note', 'Вода = стоп-слова и слова короче 3 букв / все слова. Тошнота = √ максимальной частоты, включая стоп-слова. Основа Snowball приближает морфологический корень. Словари могут отличаться от Istio.'));
  }
  renderFrequency(body) {
    const coreGroups = this.result.frequencies.filter((group) => group.coreCount).sort((a, b) => b.coreCount - a.coreCount).slice(0, 10);
    body.append(el('div', 'legend', '10 самых частых основ ядра'));
    if (!coreGroups.length) { body.append(el('div', 'empty', 'В этом тексте только стоп-слова и короткие слова.')); return; }
    const table = el('table');
    const head = el('thead'); const headRow = el('tr');
    for (const title of ['Словоформы', 'Повторы', '% текста', '% ядра']) { const th = el('th', '', title); th.scope = 'col'; headRow.append(th); }
    head.append(headRow); table.append(head);
    const tbody = el('tbody');
    for (const group of coreGroups) {
      const row = el('tr'); const word = el('td');
      word.append(el('strong', '', group.label), el('span', 'forms', group.forms.join(' · ')));
      row.append(word, el('td', '', group.coreCount), el('td', '', group.density.toFixed(1)), el('td', '', group.coreDensity.toFixed(1)));
      tbody.append(row);
    }
    table.append(tbody); body.append(table, el('p', 'note', 'Словоформы объединены по основе Snowball. Проценты усечены до одного знака.'));
  }
}
