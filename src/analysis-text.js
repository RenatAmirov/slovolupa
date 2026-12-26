export const HEADING = 'h1,h2,h3,h4,h5,h6,[role="heading"]';
export const CELL = 'td,th,[role="cell"],[role="gridcell"],[role="columnheader"],[role="rowheader"]';

export function needsHeadingPeriod(text) {
  return /[\p{L}\p{N}]/u.test(text) && !/[.!?…:;,。！？][»”’"')\]}]*\s*$/u.test(text);
}

export function paragraphText(element) {
  const range = document.createRange();
  range.selectNodeContents(element);
  return analysisText(range, element.innerText ?? element.textContent);
}

const compact = (value) => value.replace(/\s/gu, '');

// Selection.toString() includes visible line breaks that Range.toString() omits.
// Locate headings and cells independently because a heading can be inside a cell.
function elementEnds(root, range, visible, selector) {
  const descendants = root.querySelectorAll(selector);
  const parent = root.closest(selector);
  const elements = descendants.length || !parent ? descendants : [parent];
  const prefix = range.cloneRange();
  const ends = new Set();
  let cursor = 0;
  for (const element of elements) {
    if (!range.intersectsNode(element) || !element.getClientRects().length) continue;
    if (selector === CELL && element.querySelector(CELL)) continue;
    const part = document.createRange();
    part.selectNodeContents(element);
    if (element.contains(range.startContainer)) part.setStart(range.startContainer, range.startOffset);
    const endsInside = element.contains(range.endContainer);
    if (endsInside) part.setEnd(range.endContainer, range.endOffset);
    const selected = part.toString().trim();
    const complete = selected === element.textContent.trim();
    // Keep a separator when dragging from the middle of one cell into the next.
    // A word selected within a single cell gets no extra punctuation.
    if (!complete && (selector === HEADING || endsInside)) continue;
    const value = compact(complete ? element.innerText ?? element.textContent : selected);
    if (!value) continue;
    prefix.setEnd(part.startContainer, part.startOffset);
    const expected = cursor + compact(prefix.toString()).length;
    const start = visible.startsWith(value, expected) ? expected : visible.indexOf(value, cursor);
    if (start < 0) continue;
    cursor = start + value.length;
    if (selector === CELL || needsHeadingPeriod(value)) ends.add(cursor);
    prefix.setStart(part.endContainer, part.endOffset);
  }
  return ends;
}

export function analysisText(range, text) {
  const common = range.commonAncestorContainer;
  const root = common.nodeType === Node.ELEMENT_NODE ? common : common.parentElement;
  if (!root) return text;
  const visible = compact(text);
  const headings = elementEnds(root, range, visible, HEADING);
  const cells = elementEnds(root, range, visible, CELL);
  if (!headings.size && !cells.size) return text;
  let offset = 0;
  return text.replace(/\S[ \t]*/g, (chunk, index) => {
    offset++;
    const dot = headings.has(offset) && !/[.!?…:;,。！？]/u.test(text[index + 1] || '') ? '.' : '';
    if (cells.has(offset)) {
      const next = text[index + chunk.length];
      // Repeated tabs represent empty columns between two populated cells.
      const count = Math.max(1, chunk.split('\t').length - 1);
      const existing = chunk[0] === '|' || next === '|';
      const pipes = ' |'.repeat(existing ? count - 1 : count);
      return chunk[0] + dot + pipes + (next && !/\s/u.test(next) ? ' ' : '');
    }
    if (!dot) return chunk;
    const space = chunk.length === 1 && index + 1 < text.length && !/\s/u.test(text[index + 1]);
    return chunk[0] + dot + (space ? ' ' : chunk.slice(1));
  });
}
