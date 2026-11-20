// src/modules/quickword/pdf-import.js - Texto de um PDF para o editor do QuickWord
//
// Usa o pdf.js (Mozilla, pdfjs-dist) para tirar o texto de cada página e
// reconstrói parágrafos e títulos a partir da posição e do tamanho das linhas.
// O resultado é HTML simples (h2, p), que o editor limpa outra vez antes de mostrar.

const fs = require('fs');
const path = require('path');

const MAX_BYTES = 80 * 1024 * 1024;
const MAX_PAGES = 600;

let pdfjsPromise = null;
function loadPdfjs() {
  // pdf.js 4 é um módulo ES; a versão "legacy" funciona no Node/Electron
  if (!pdfjsPromise) pdfjsPromise = import('pdfjs-dist/legacy/build/pdf.mjs');
  return pdfjsPromise;
}

const escapeHtml = (text) => String(text)
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

const median = (values) => {
  if (!values.length) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.floor(sorted.length / 2)];
};

/** Linhas de uma página: { text, y, size } (y cresce para cima, como no PDF) */
function pageLines(items) {
  const lines = [];
  let current = null;
  items.forEach((item) => {
    if (typeof item.str !== 'string') return;
    const y = item.transform ? item.transform[5] : 0;
    const size = Math.abs(item.height || (item.transform ? item.transform[3] : 0)) || 0;
    // Nova linha quando a posição vertical muda (ou o pdf.js a marca como fim de linha)
    if (!current || Math.abs(y - current.y) > Math.max(2, size * 0.5)) {
      current = { text: '', y, size: 0 };
      lines.push(current);
    }
    current.text += item.str;
    current.size = Math.max(current.size, size);
    if (item.hasEOL) current = null;
  });
  return lines
    .map((line) => ({ ...line, text: line.text.replace(/\s+/g, ' ').trim() }))
    .filter((line) => line.text);
}

/** Junta as linhas em parágrafos e títulos */
function linesToBlocks(pages) {
  const all = pages.flat();
  const bodySize = median(all.map((l) => l.size).filter(Boolean)) || 10;
  const gaps = [];
  pages.forEach((lines) => {
    for (let i = 1; i < lines.length; i += 1) {
      const gap = lines[i - 1].y - lines[i].y;
      if (gap > 0 && gap < bodySize * 4) gaps.push(gap);
    }
  });
  const lineGap = median(gaps) || bodySize * 1.2;

  // Cabeçalhos/rodapés repetidos e números de página: linhas iguais em muitas páginas
  const counts = new Map();
  pages.forEach((lines) => {
    new Set([...lines.slice(0, 2), ...lines.slice(-2)].map((l) => l.text)).forEach((text) => counts.set(text, (counts.get(text) || 0) + 1));
  });
  const repeated = (text) => pages.length >= 4 && (counts.get(text) || 0) >= Math.max(3, pages.length * 0.5);

  const blocks = [];
  let para = null;
  const close = () => { if (para) { blocks.push(para); para = null; } };

  pages.forEach((lines) => {
    lines.forEach((line, index) => {
      const edge = index < 2 || index >= lines.length - 2;
      if (edge && (/^\d{1,4}$/.test(line.text) || repeated(line.text))) return;
      const heading = line.size > bodySize * 1.25 && line.text.length < 160;
      const prev = lines[index - 1];
      const gap = prev ? prev.y - line.y : Infinity;
      if (heading) {
        // Títulos seguidos (em duas linhas) ficam juntos
        if (para && para.type === 'h' && gap < line.size * 2) { para.text += ` ${line.text}`; return; }
        close();
        para = { type: 'h', text: line.text };
        return;
      }
      const newParagraph = !para || para.type === 'h' || gap > lineGap * 1.45 || gap < 0;
      if (newParagraph) {
        // Mudança de página a meio de uma frase: continua o mesmo parágrafo
        const continues = para && para.type === 'p' && gap < 0 && !/[.!?:"”»)]$/.test(para.text);
        if (!continues) { close(); para = { type: 'p', text: line.text }; return; }
      }
      // Palavra partida com hífen no fim da linha
      if (/[A-Za-zÀ-ÿ]-$/.test(para.text) && /^[a-zà-ÿ]/.test(line.text)) para.text = para.text.slice(0, -1) + line.text;
      else para.text += ` ${line.text}`;
    });
  });
  close();
  return blocks;
}

/**
 * Lê um PDF e devolve { title, html, pages, chars }.
 * Lança { code: 'too-big' | 'no-text' | 'encrypted' | 'invalid' }.
 */
async function pdfToHtml(filePath) {
  const stat = fs.statSync(filePath);
  if (stat.size > MAX_BYTES) throw Object.assign(new Error('too-big'), { code: 'too-big' });
  const data = new Uint8Array(fs.readFileSync(filePath));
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
    const count = Math.min(doc.numPages, MAX_PAGES);
    for (let n = 1; n <= count; n += 1) {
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
      title = String(meta?.info?.Title || '').trim();
    } catch { /* sem metadados */ }
    if (!title || /^(untitled|microsoft word|document)/i.test(title)) title = path.basename(filePath).replace(/\.pdf$/i, '');

    const html = blocks.map((b) => (b.type === 'h' ? `<h2>${escapeHtml(b.text)}</h2>` : `<p>${escapeHtml(b.text)}</p>`)).join('');
    return { title: title.slice(0, 200), html, pages: doc.numPages, chars };
  } finally {
    doc.destroy();
  }
}

module.exports = { pdfToHtml, linesToBlocks, pageLines };
