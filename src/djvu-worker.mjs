import DjVuDocument from 'djvujs-dist/library/src/DjVuDocument.js';

let document;

function getTextBlocks(page) {
  const text = page.getText();
  if (!text.trim()) return [];
  const bytes = new TextEncoder().encode(text);
  const offsets = new Set([0, bytes.length]);
  const headingEnds = new Set();
  const columns = new Map();
  let previousLine, lineStart, lastColumnX;

  // DjVu text zones store UTF-8 byte offsets. Use explicit paragraphs when
  // present and large vertical gaps when the file only has line zones.
  function visit(zone) {
    if (zone.type === 4) offsets.add(zone.textStart);
    if (zone.type === 5) {
      if (!previousLine) lineStart = zone.textStart;
      else {
        const gap = Math.abs(zone.y - previousLine.y);
        const height = Math.max(zone.height, previousLine.height);
        // A DjVu line can be several zones on the same baseline. Only compare
        // heights across lines, allowing for the smaller subheading sizes.
        const smaller = Math.min(zone.height, previousLine.height);
        const sizeChange = gap > height / 2 && smaller > 0 && height >= 1.1 * smaller;
        if (gap > 1.35 * height || sizeChange) offsets.add(zone.textStart);
        if (sizeChange && previousLine.height > zone.height) headingEnds.add(zone.textStart);
        if (gap > height / 2) {
          // A wrapped line aligned with the last column still belongs to that cell.
          const continuation = columns.has(lineStart) && Math.abs(zone.x - lastColumnX) < height / 2
            && !offsets.has(zone.textStart);
          if (!continuation) {
            if (columns.has(lineStart)) offsets.add(zone.textStart);
            lineStart = zone.textStart;
          }
        } else if (zone.x - previousLine.x - previousLine.width >= 1.2 * Math.max(height, 1)) {
          // A wide horizontal gap between zones on the same line separates cells.
          offsets.add(lineStart);
          offsets.delete(zone.textStart);
          if (!columns.has(lineStart)) columns.set(lineStart, []);
          columns.get(lineStart).push(zone.textStart);
          lastColumnX = zone.x;
        }
      }
      previousLine = zone;
    } else if (zone.type < 5) {
      zone.children?.forEach(visit);
    }
  }
  const root = page.getPageTextZone();
  if (root) visit(root);

  const boundaries = [...offsets].filter((offset) => offset >= 0 && offset <= bytes.length).sort((a, b) => a - b);
  const decoder = new TextDecoder();
  return boundaries.slice(1).flatMap((end, index) => {
    const start = boundaries[index];
    if (columns.has(start)) {
      const positions = [start, ...columns.get(start), end];
      return { cells: positions.slice(1).map((stop, i) =>
        decoder.decode(bytes.subarray(positions[i], stop)).replace(/\0+$/u, '').trim().replace(/\r?\n/g, ' ')) };
    }
    const blocks = decoder.decode(bytes.subarray(start, end))
      .split(/(?:\r?\n[ \t]*){2,}|[\f\x1d-\x1f]/u)
      .map((block) => block.trim().replace(/\r?\n/g, ' ')).filter(Boolean);
    return blocks.map((text, i) => ({ text, larger: i === blocks.length - 1 && headingEnds.has(end) }));
  });
}

self.onmessage = async ({ data: { id, operation, data } }) => {
  try {
    let result;
    if (operation === 'open') {
      document = new DjVuDocument(data);
      if (!document.isBundled()) {
        throw new Error('Для многофайлового DjVu нужна копия, объединённая в один файл.');
      }
      result = document.getPagesQuantity();
      if (!result) throw new Error('В документе нет страниц.');
    } else {
      const page = await document.getPage(data.number);
      if (operation === 'page') {
        const width = page.getWidth();
        const height = page.getHeight();
        const rotated = page.getRotation() % 180 !== 0;
        result = {
          width: rotated ? height : width,
          height: rotated ? width : height,
          blocks: getTextBlocks(page),
        };
      } else {
        if (page.getWidth() * page.getHeight() > 64_000_000) {
          throw new Error('Страница слишком велика для отображения.');
        }
        const image = page.getImageData();
        result = await createImageBitmap(image, {
          resizeWidth: data.width,
          resizeHeight: data.height,
          resizeQuality: 'high',
        });
      }
    }
    self.postMessage({ id, result }, result instanceof ImageBitmap ? [result] : []);
  } catch (error) {
    self.postMessage({ id, error: error.message || String(error) });
  }
};
