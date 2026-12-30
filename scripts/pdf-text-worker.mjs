import { readFile, writeFile } from 'node:fs/promises';
import { transform } from 'esbuild';

// PDF.js infers spaces from glyph positioning. Small tracking gaps can occur
// inside Cyrillic words. Preserve explicit spaces and raise the inference threshold.
export async function buildPdfTextWorker() {
  const source = await readFile('node_modules/pdfjs-dist/legacy/build/pdf.worker.mjs', 'utf8');
  const factors = [
    ['TRACKING_SPACE_FACTOR', '0.102', '0.24'],
    ['NOT_A_SPACE_FACTOR', '0.03', '0.18'],
    ['SPACE_IN_FLOW_MIN_FACTOR', '0.102', '0.24'],
  ];
  let patched = source;
  for (const [name, before, after] of factors) {
    const declaration = `const ${name} = ${before};`;
    if (!patched.includes(declaration)) throw new Error(`PDF.js constant not found: ${name}`);
    patched = patched.replace(declaration, `const ${name} = ${after};`);
  }
  const result = await transform(patched, { minify: true, format: 'esm', legalComments: 'eof' });
  await writeFile('extension/pdfjs/pdf.worker.min.mjs', result.code);
}
