// src/modules/quickword/pdf-import.js - Texto de um PDF para o editor do QuickWord
//
// Usa o pdf.js (Mozilla, pdfjs-dist) para tirar o texto de cada página e
// reconstrói parágrafos e títulos a partir da posição e do tamanho das linhas.
// O resultado é HTML simples (h2, p), que o editor limpa outra vez antes de mostrar.

const fs = require('fs');
const path = require('path');
const { pageLines, linesToBlocks } = require('../../shared/utils/pdf-blocks');
const { patchPdfWorker } = require('../../shared/utils/pdf-worker-patch');

const MAX_BYTES = 80 * 1024 * 1024;
const MAX_PAGES = 600;

let pdfjsPromise = null;
function loadPdfjs() {
  // pdf.js 4 é um módulo ES; a versão "legacy" funciona no Node/Electron
  if (!pdfjsPromise) {
    pdfjsPromise = loadWorker().then(() => import('pdfjs-dist/legacy/build/pdf.mjs'));
  }
  return pdfjsPromise;
}

// O worker corre neste mesmo processo (globalThis.pdfjsWorker), com o ajuste que mantém os
// tracinhos no texto (shared/utils/pdf-worker-patch.js). Se não se aplicar, fica o original.
async function loadWorker() {
  if (globalThis.pdfjsWorker) return;
  try {
    const file = path.join(path.dirname(require.resolve('pdfjs-dist/package.json')), 'legacy', 'build', 'pdf.worker.mjs');
    const patched = patchPdfWorker(fs.readFileSync(file, 'utf8'));
    if (!patched) { console.warn('[pdf-import] o ajuste dos tracinhos não se aplica a esta versão do pdf.js'); return; }
    globalThis.pdfjsWorker = await import(`data:text/javascript;base64,${Buffer.from(patched).toString('base64')}`);
  } catch (error) {
    console.warn('[pdf-import] worker do pdf.js sem o ajuste:', error.message);
  }
}

const escapeHtml = (text) => String(text)
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/**
 * Texto de um PDF já lido para memória: { title, blocks, pages } (title vazio se o PDF não tiver).
 * onProgress(página, total) a cada página. Lança { code: 'no-text' | 'encrypted' | 'invalid' }.
 */
async function pdfToBlocks(data, { onProgress, maxPages = MAX_PAGES } = {}) {
  const pdfjs = await loadPdfjs();
  let doc;
  try {
    doc = await pdfjs.getDocument({
      data,
      isEvalSupported: false,      // nunca executar código vindo do PDF
      disableFontFace: true,
      useSystemFonts: false,
      verbosity: 0
    }).promise;
  } catch (error) {
    const code = error?.name === 'PasswordException' ? 'encrypted' : 'invalid';
    throw Object.assign(new Error(code), { code });
  }

  try {
    const pages = [];
    const count = Math.min(doc.numPages, maxPages);
    for (let n = 1; n <= count; n += 1) {
      onProgress?.(n, count);
      const page = await doc.getPage(n);   // eslint-disable-line no-await-in-loop
      const content = await page.getTextContent();   // eslint-disable-line no-await-in-loop
      pages.push(pageLines(content.items));
      page.cleanup();
    }
    const blocks = linesToBlocks(pages);
    const chars = blocks.reduce((sum, b) => sum + b.text.length, 0);
    if (chars < 20) throw Object.assign(new Error('no-text'), { code: 'no-text' });

    let title = '';
    try {
      const meta = await doc.getMetadata();
      title = String(meta?.info?.Title || '').replace(/\s+/g, ' ').trim();
    } catch { /* sem metadados */ }
    if (/^(untitled|microsoft word|document|sem t[ií]tulo)/i.test(title)) title = '';
    return { title: title.slice(0, 200), blocks, pages: doc.numPages };
  } finally {
    doc.destroy();
  }
}

/**
 * Lê um PDF e devolve { title, html, pages, chars }.
 * Lança { code: 'too-big' | 'no-text' | 'encrypted' | 'invalid' }.
 */
async function pdfToHtml(filePath) {
  const stat = fs.statSync(filePath);
  if (stat.size > MAX_BYTES) throw Object.assign(new Error('too-big'), { code: 'too-big' });
  const result = await pdfToBlocks(new Uint8Array(fs.readFileSync(filePath)));
  const title = result.title || path.basename(filePath).replace(/\.pdf$/i, '');
  const html = result.blocks.map((b) => (b.type === 'h' ? `<h2>${escapeHtml(b.text)}</h2>` : `<p>${escapeHtml(b.text)}</p>`)).join('');
  const chars = result.blocks.reduce((sum, b) => sum + b.text.length, 0);
  return { title: title.slice(0, 200), html, pages: result.pages, chars };
}

module.exports = { pdfToHtml, pdfToBlocks, linesToBlocks, pageLines };
