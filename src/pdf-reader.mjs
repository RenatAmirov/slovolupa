import { getDocument, GlobalWorkerOptions } from './pdfjs/pdf.min.mjs';
import { createDjvuReader } from './djvu-reader.mjs';
import { takeDiaryBook } from './diary-books.mjs';
import { DEFAULTS, readSettings } from './settings.js';
GlobalWorkerOptions.workerSrc = new URL('./pdfjs/pdf.worker.min.mjs', import.meta.url).href;
const input = document.getElementById('file');
const status = document.getElementById('status');
const output = document.getElementById('document');
const saveBookmark = document.getElementById('save-bookmark');
const openBookmark = document.getElementById('open-bookmark');
const randomWordButton = document.getElementById('random-word');
const pageNumberInput = document.getElementById('page-number');
let generation = 0;
let task;
let pageObserver;
let openedDocument;

function bookmarkFilename(filename) {
  return `${filename.replace(/\.[^.]+$/u, '') || filename}.json`;
}

function currentLocation() {
  const sections = [...output.querySelectorAll('section[data-page]')];
  const section = sections.find((node) => node.getBoundingClientRect().bottom > 0) || sections.at(-1);
  if (!section) return { page: 1, offset: 0 };
  return {
    page: Number(section.dataset.page),
    offset: Math.max(0, Math.round(-section.getBoundingClientRect().top)),
  };
}

function bookmarkData() {
  const { file, format, pages } = openedDocument;
  return {
    format: 'slovolupa-bookmark', version: 1,
    document: { name: file.name, size: file.size, lastModified: file.lastModified, type: format },
    location: currentLocation(), savedAt: new Date().toISOString(),
    pages,
  };
}

function validateBookmark(data) {
  const expected = openedDocument?.file;
  if (!data || data.format !== 'slovolupa-bookmark' || data.version !== 1 || !expected ||
      data.document?.name !== expected.name || data.document?.size !== expected.size ||
      data.document?.lastModified !== expected.lastModified || !Number.isInteger(data.location?.page) ||
      !Number.isFinite(data.location?.offset)) {
    throw new Error('Эта закладка не относится к открытому файлу. Сначала выберите соответствующий PDF или DjVu.');
  }
}

function restoreBookmark(data) {
  validateBookmark(data);
  const section = output.querySelector(`section[data-page="${data.location.page}"]`);
  if (!section) throw new Error('В закладке указана страница, которой нет в этом файле.');
  const top = window.scrollY + section.getBoundingClientRect().top + Math.max(0, data.location.offset);
  window.scrollTo({ top, behavior: 'smooth' });
  status.textContent = `Открыта закладка: страница ${data.location.page}.`;
}

saveBookmark.addEventListener('click', async () => {
  if (!openedDocument) return;
  const name = bookmarkFilename(openedDocument.file.name);
  const content = JSON.stringify(bookmarkData(), null, 2);
  try {
    if (!window.showSaveFilePicker) throw new Error('unsupported');
    const handle = await window.showSaveFilePicker({
      suggestedName: name,
      types: [{ description: 'Закладка Словолупы', accept: { 'application/json': ['.json'] } }],
    });
    const writable = await handle.createWritable();
    await writable.write(content);
    await writable.close();
    status.textContent = `Закладка сохранена как ${handle.name}. Выберите папку с исходным файлом, чтобы они лежали рядом.`;
  } catch (error) {
    if (error.name === 'AbortError') return;
    if (error.message !== 'unsupported') {
      status.textContent = 'Не удалось сохранить закладку.';
      return;
    }
    const link = document.createElement('a');
    link.href = URL.createObjectURL(new Blob([content], { type: 'application/json' }));
    link.download = name; link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 0);
    status.textContent = `Закладка скачана как ${name}. Переместите её в папку с исходным файлом.`;
  }
});

openBookmark.addEventListener('click', async () => {
  if (!openedDocument) return;
  try {
    if (!window.showOpenFilePicker) throw new Error('unsupported');
    const [handle] = await window.showOpenFilePicker({
      multiple: false,
      types: [{ description: 'Закладка Словолупы', accept: { 'application/json': ['.json'] } }],
    });
    restoreBookmark(JSON.parse(await (await handle.getFile()).text()));
  } catch (error) {
    if (error.name === 'AbortError') return;
    status.textContent = error instanceof SyntaxError ? 'Файл закладки содержит некорректный JSON.' : error.message || 'Не удалось открыть закладку.';
  }
});

function rangeForTextOffsets(element, start, end) {
  const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
  let node, offset = 0, startNode, endNode, startOffset, endOffset;
  while ((node = walker.nextNode())) {
    const nextOffset = offset + node.textContent.length;
    if (!startNode && start >= offset && start <= nextOffset) {
      startNode = node; startOffset = start - offset;
    }
    if (end >= offset && end <= nextOffset) {
      endNode = node; endOffset = end - offset;
      break;
    }
    offset = nextOffset;
  }
  if (!startNode || !endNode) return null;
  const range = document.createRange();
  range.setStart(startNode, startOffset); range.setEnd(endNode, endOffset);
  return range;
}

function jumpToRandomWord() {
  if (!openedDocument) return;
  const paragraphs = [...output.querySelectorAll('.analysis-text > p')].filter((paragraph) => /\p{L}/u.test(paragraph.textContent));
  if (!paragraphs.length) {
    status.textContent = 'В документе не найдено слов для перехода.';
    return;
  }
  const paragraph = paragraphs[Math.floor(Math.random() * paragraphs.length)];
  const words = [...paragraph.textContent.matchAll(/\p{L}+(?:[’'-]\p{L}+)*/gu)];
  const match = words[Math.floor(Math.random() * words.length)];
  const range = rangeForTextOffsets(paragraph, match.index, match.index + match[0].length);
  if (!range) return;
  paragraph.scrollIntoView({ block: 'center', inline: 'nearest', behavior: 'auto' });
  requestAnimationFrame(() => {
    const selection = getSelection();
    selection?.removeAllRanges();
    // This sequence mirrors a mouse double-click: the content script sees the
    // selection on pointerup and opens the same analysis popup as for a user.
    paragraph.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, composed: true, pointerType: 'mouse', button: 0, isPrimary: true }));
    selection?.addRange(range);
    paragraph.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, composed: true, pointerType: 'mouse', button: 0, isPrimary: true }));
    paragraph.dispatchEvent(new MouseEvent('dblclick', { bubbles: true, composed: true, button: 0, detail: 2 }));
    const page = paragraph.closest('section')?.dataset.page;
    status.textContent = `Случайное слово: «${match[0]}»${page ? ` · страница ${page}` : ''}.`;
  });
}

randomWordButton.addEventListener('click', jumpToRandomWord);
pageNumberInput.addEventListener('keydown', (event) => {
  if (event.key !== 'Enter' || !openedDocument) return;
  event.preventDefault();
  const page = pageNumberInput.valueAsNumber;
  if (!Number.isInteger(page) || page < 1 || page > openedDocument.pages) {
    pageNumberInput.setCustomValidity(`Введите целое число от 1 до ${openedDocument.pages}.`);
    pageNumberInput.reportValidity();
    return;
  }
  pageNumberInput.setCustomValidity('');
  output.querySelector(`section[data-page="${page}"]`)?.scrollIntoView({ block: 'start', behavior: 'auto' });
  status.textContent = `Открыта страница ${page} из ${openedDocument.pages}.`;
});
pageNumberInput.addEventListener('input', () => pageNumberInput.setCustomValidity(''));

function pagePreview(page, number, observer, previews) {
  const preview = document.createElement('div');
  preview.className = 'pdf-preview';
  preview.style.aspectRatio = `${page.width} / ${page.height}`;
  preview.textContent = 'Загрузка страницы…';
  previews.set(preview, { page, number, render: null });
  observer.observe(preview);
  return preview;
}

function observePreviews(previews) {
  return new IntersectionObserver((entries) => {
    for (const { target, isIntersecting } of entries) {
      const state = previews.get(target);
      if (!isIntersecting) {
        state.render?.cancel();
        state.render = null;
        target.replaceChildren('Загрузка страницы…');
        continue;
      }
      if (state.render || target.querySelector('canvas')) continue;
      const { page, number } = state;
      const scale = Math.min(1400 / page.width, 2000 / page.height, 2);
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.ceil(page.width * scale));
      canvas.height = Math.max(1, Math.ceil(page.height * scale));
      canvas.setAttribute('role', 'img');
      canvas.setAttribute('aria-label', `Оригинал страницы ${number}`);
      const render = page.render(canvas, scale);
      state.render = render;
      render.promise.then(() => {
        if (state.render === render && target.isConnected) target.replaceChildren(canvas);
      }, () => {
        if (state.render === render && target.isConnected) target.replaceChildren('Не удалось отобразить оригинал страницы.');
      }).finally(() => {
        if (state.render === render) state.render = null;
      });
    }
  }, { rootMargin: '400px 0px' });
}

// Untagged PDFs only provide glyph positions. Look for large horizontal gaps
// on one baseline. Preserve the original runs for lines without a column break.
function positionedRows(items) {
  const lines = [];
  let line, previous;
  for (const item of items) {
    if (typeof item.str !== 'string') continue;
    if (!item.str.trim()) {
      if (line) line.items.push(item);
      continue;
    }
    const [, , , , x, y] = item.transform;
    const height = Math.max(previous?.height || 0, item.height, 1);
    if (!line || Math.abs(y - line.y) > height / 2) {
      line = { x, y, height, items: [], columns: [{ x, start: 0 }] };
      lines.push(line);
    } else if (x - previous.transform[4] - previous.width >= .9 * height) {
      line.columns.push({ x, start: line.items.length });
    }
    line.items.push(item);
    line.right = x + item.width;
    previous = item;
  }

  return lines.flatMap(({ items, columns, x, y, height, right }, index) => {
    // A compact header can arrive as one run. Only split it if the words
    // correspond one-to-one to columns on a neighbouring aligned row.
    const adjacent = [lines[index - 1], lines[index + 1]].find((row) =>
      row && row.columns.length > columns.length && Math.abs(row.y - y) <= height * 1.6 &&
      Math.abs(row.x - x) <= height / 2 && Math.abs(row.right - right) <= height * 2);
    if (columns.length === 1 && !adjacent) return items;
    const cells = columns.flatMap((column, i) => {
      const runs = items.slice(column.start, columns[i + 1]?.start);
      const text = runs.map((item) => item.str).join('').trim();
      if (!adjacent) return [text];
      const end = columns[i + 1]?.x ?? right;
      const count = adjacent.columns.filter(({ x }) => x >= column.x - height / 2 && x < end - height / 2).length;
      const words = text.split(/\s+/u);
      return count === words.length ? words : [text];
    });
    return cells.length > 1 ? { cells } : items;
  });
}

// Tagged PDFs can identify a cell even when the glyphs in adjacent columns
// touch. One cell may contain several marked spans, including multiple lines.
function pdfTableRows(items, structure) {
  if (!structure) return positionedRows(items);
  const cells = new Map();
  function visit(node, row, cell) {
    if (node.role === 'TR') row = { cells: [] };
    if (row && (node.role === 'TD' || node.role === 'TH')) {
      cell = { row, index: row.cells.length };
      row.cells.push('');
    }
    if (cell && node.type === 'content') cells.set(node.id, cell);
    node.children?.forEach((child) => visit(child, row, cell));
  }
  visit(structure);
  if (!cells.size) return items;

  const result = [];
  const stack = [];
  const emitted = new Set();
  for (const item of items) {
    if (item.type === 'beginMarkedContentProps' || item.type === 'beginMarkedContent') {
      stack.push(cells.get(item.id) ?? stack.at(-1));
    } else if (item.type === 'endMarkedContent') {
      stack.pop();
    } else if (typeof item.str === 'string') {
      const cell = stack.at(-1);
      if (!cell) { result.push(item); continue; }
      const { row, index } = cell;
      if (!emitted.has(row) && item.str.trim()) {
        result.push(row);
        emitted.add(row);
      }
      row.cells[index] += item.str + (item.hasEOL ? ' ' : '');
    }
  }
  return result;
}

// PDF has positioned glyph runs rather than explicit paragraphs. Keep the
// document's extraction order. A larger line can be a heading even when
// there is no extra gap between it and the following paragraph.
function paragraphs(items) {
  const result = [];
  let text = '', previous;
  const finish = (larger = false) => {
    if (text.trim()) result.push({ text: text.trim(), larger });
    text = '';
  };
  for (const item of items) {
    if (item.cells) {
      finish();
      result.push(item);
      previous = null;
      continue;
    }
    if (typeof item.str !== 'string') continue;
    if (item.str) {
      if (previous) {
        const [, , , , x, y] = item.transform;
        const [, , , , oldX, oldY] = previous.transform;
        const height = Math.max(item.height, previous.height, 1);
        const gap = Math.abs(y - oldY);
        const smaller = Math.min(item.height, previous.height);
        const sizeChange = gap > height / 2 && smaller > 0 && height >= 1.15 * smaller;
        if (gap > 1.6 * height || sizeChange) {
          finish(sizeChange && previous.height > item.height);
        } else if (text && !/\s$/u.test(text) && !/^\s/u.test(item.str) &&
            (previous.hasEOL || gap > height / 2 || x - oldX - previous.width > height * .15)) {
          text += ' ';
        }
      }
      text += item.str;
      previous = item;
    } else if (item.hasEOL && text && !/\s$/u.test(text)) text += ' ';
  }
  finish();
  return result;
}

function isBookHeading({ text, larger }) {
  if (text.length > 180 || !/\p{L}/u.test(text)) return false;
  if (larger) return true;
  // Some text layers retain chapter labels but have a uniform font size.
  return /^(?:глава|часть|раздел|chapter|part|section)\s+(?:\d+|[IVXLCDM]+)(?:$|[\s.:])/iu.test(text)
    && !/[.!?…]\s+\p{Lu}.*[.!?…]$/u.test(text);
}

function createPdfReader(buffer) {
  const loadingTask = getDocument({
    data: new Uint8Array(buffer), isEvalSupported: false,
    cMapUrl: new URL('./pdfjs/cmaps/', import.meta.url).href, cMapPacked: true,
    standardFontDataUrl: new URL('./pdfjs/standard_fonts/', import.meta.url).href,
    wasmUrl: new URL('./pdfjs/wasm/', import.meta.url).href,
    iccUrl: new URL('./pdfjs/iccs/', import.meta.url).href,
  });
  return {
    destroy: () => loadingTask.destroy(),
    promise: loadingTask.promise.then((pdf) => ({
      numPages: pdf.numPages,
      async getPage(number) {
        const page = await pdf.getPage(number);
        const content = await page.getTextContent({ includeMarkedContent: true });
        const structure = content.items.some((item) => item.type === 'beginMarkedContentProps')
          ? await page.getStructTree().catch(() => null) : null;
        const { width, height } = page.getViewport({ scale: 1 });
        return {
          width, height, blocks: paragraphs(pdfTableRows(content.items, structure)),
          render(canvas, scale) {
            const job = page.render({ canvas, viewport: page.getViewport({ scale }) });
            return {
              cancel: () => job.cancel(),
              promise: job.promise.finally(() => page.cleanup()),
            };
          },
        };
      },
    })),
  };
}

async function openFile(file) {
  if (!file) return;
  const run = ++generation;
  const old = task;
  task = null;
  openedDocument = null;
  saveBookmark.disabled = true;
  openBookmark.disabled = true;
  randomWordButton.disabled = true;
  pageNumberInput.disabled = true;
  pageNumberInput.value = '';
  pageNumberInput.setCustomValidity('');
  pageObserver?.disconnect();
  output.replaceChildren();
  let format = /\.djvu?$/i.test(file.name) ? 'DjVu' : 'PDF';
  status.textContent = `Читаем ${format}…`;
  try {
    await old?.destroy().catch(() => {});
    const data = await file.arrayBuffer();
    if (run !== generation) return;
    if (data.byteLength >= 4 && new DataView(data).getUint32(0) === 0x41542654) format = 'DjVu';
    task = format === 'DjVu' ? createDjvuReader(data) : createPdfReader(data);
    const documentFile = await task.promise;
    if (run !== generation) return;
    const previews = new WeakMap();
    const observer = observePreviews(previews);
    pageObserver = observer;
    let pagesWithText = 0;
    for (let number = 1; number <= documentFile.numPages; number++) {
      const page = await documentFile.getPage(number);
      if (run !== generation) return;
      const { blocks } = page;
      const section = document.createElement('section');
      section.dataset.page = String(number);
      const title = document.createElement('h2');
      title.textContent = `Страница ${number}`;
      section.append(title);
      const columns = document.createElement('div');
      columns.className = 'page-columns';
      const text = document.createElement('div');
      text.className = 'analysis-text';
      const textTitle = document.createElement('h3');
      textTitle.textContent = 'Текст для анализа';
      text.append(textTitle);
      columns.append(pagePreview(page, number, observer, previews), text);
      section.append(columns);
      if (blocks.length) pagesWithText++;
      else {
        const empty = document.createElement('div');
        empty.textContent = 'На этой странице нет доступного текста.';
        text.append(empty);
      }
      for (const block of blocks) {
        const p = document.createElement('p');
        if (block.cells) {
          p.setAttribute('role', 'row');
          for (const value of block.cells) {
            const cell = document.createElement('span');
            cell.setAttribute('role', 'cell');
            cell.textContent = value.trim();
            if (p.childNodes.length) p.append('\t');
            p.append(cell);
          }
        } else {
          p.textContent = block.text;
        }
        if (!block.cells && isBookHeading(block)) {
          p.setAttribute('role', 'heading');
          p.setAttribute('aria-level', '4');
        }
        text.append(p);
      }
      output.append(section);
      status.textContent = `${file.name} · ${number} из ${documentFile.numPages} стр.`;
    }
    status.textContent = pagesWithText
      ? `${file.name} · страниц с текстом: ${pagesWithText} из ${documentFile.numPages}`
      : `${file.name} · текстовый слой не найден. Для скана потребуется OCR.`;
    openedDocument = { file, format, pages: documentFile.numPages };
    saveBookmark.disabled = false;
    openBookmark.disabled = false;
    randomWordButton.disabled = !pagesWithText;
    pageNumberInput.max = String(documentFile.numPages);
    pageNumberInput.disabled = false;
  } catch (error) {
    if (run !== generation) return;
    status.textContent = error.name === 'PasswordException'
      ? 'Этот PDF защищён паролем. Откройте копию без пароля.'
      : error.message?.startsWith('Для многофайлового DjVu')
        ? error.message
        : `Не удалось прочитать ${format}. Проверьте файл и попробуйте снова.`;
    if (!output.childElementCount) {
      pageObserver?.disconnect();
      const failed = task;
      task = null;
      await failed?.destroy().catch(() => {});
    }
  }
}

input.addEventListener('change', () => {
  const file = input.files[0];
  input.value = '';
  void openFile(file);
});

function setOriginalHidden(hidden) {
  output.classList.toggle('hide-book-original', hidden === true);
}

setOriginalHidden((await readSettings()).hideBookOriginal);
globalThis.chrome?.storage?.onChanged.addListener((changes, area) => {
  if (area === 'local' && changes.hideBookOriginal) {
    setOriginalHidden(changes.hideBookOriginal.newValue ?? DEFAULTS.hideBookOriginal);
  }
});

const diaryToken = location.hash.match(/^#diary-book=([0-9a-f-]{36})$/)?.[1];
if (diaryToken) {
  history.replaceState(null, '', location.pathname);
  status.textContent = 'Открываем книгу из Ежедневника…';
  const file = await takeDiaryBook(diaryToken).catch(() => undefined);
  if (file) void openFile(file);
  else status.textContent = 'Книга недоступна. Откройте её снова в Ежедневнике или выберите файл здесь.';
}
input.disabled = false;
