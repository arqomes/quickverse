// Leitor de documentos (celular): o texto vem do módulo partilhado com o desktop
// (src/shared/utils/doc-extract.js); aqui fica só o PDF, com o pdf.js de www/vendor, que só é
// carregado ao abrir o primeiro PDF.

import DocExtract from '../../../src/shared/utils/doc-extract';
import PdfBlocks from '../../../src/shared/utils/pdf-blocks';

export const { MAX_BYTES, KINDS, ACCEPT, ERRORS, detectKind, decodeText, textToBlocks, openZip } = DocExtract;
const MAX_PDF_PAGES = 1500;
const fail = (code) => Object.assign(new Error(code), { code });

// --- PDF ---

let pdfjsPromise = null;
function loadPdfjs() {
  if (!pdfjsPromise) {
    const base = document.baseURI;
    const url = new URL('vendor/pdf.min.js', base).href;
    // Import com URL calculada: o esbuild não o junta ao app.js (só se carrega quando é preciso)
    pdfjsPromise = import(/* webpackIgnore: true */ url).then((pdfjs) => {
      pdfjs.GlobalWorkerOptions.workerSrc = new URL('vendor/pdf.worker.min.js', base).href;
      return pdfjs;
    }).catch((error) => { pdfjsPromise = null; throw error; });
  }
  return pdfjsPromise;
}

async function pdfDocument(bytes, onProgress) {
  const pdfjs = await loadPdfjs();
  let doc;
  try {
    doc = await pdfjs.getDocument({
      data: bytes,
      isEvalSupported: false, // nunca executar código vindo do PDF
      disableFontFace: true,
      useSystemFonts: false,
      verbosity: 0
    }).promise;
  } catch (error) {
    throw fail(error?.name === 'PasswordException' ? 'encrypted' : 'invalid');
  }
  try {
    const pages = [];
    const count = Math.min(doc.numPages, MAX_PDF_PAGES);
    for (let n = 1; n <= count; n += 1) {
      onProgress?.(n, count);
      const page = await doc.getPage(n); // eslint-disable-line no-await-in-loop
      const content = await page.getTextContent(); // eslint-disable-line no-await-in-loop
      pages.push(PdfBlocks.pageLines(content.items));
      page.cleanup();
    }
    const blocks = PdfBlocks.linesToBlocks(pages);
    let title = '';
    try {
      const meta = await doc.getMetadata();
      title = String(meta?.info?.Title || '').replace(/\s+/g, ' ').trim();
      if (/^(untitled|microsoft word|document|sem t[ií]tulo)/i.test(title)) title = '';
    } catch (error) {
      // sem metadados
    }
    return { title, blocks, pages: doc.numPages };
  } finally {
    doc.destroy();
  }
}

/** Texto de um arquivo: { title, kind, pages, blocks } (ver doc-extract.js) */
export const extract = (name, bytes, { onProgress } = {}) => DocExtract.extract(name, bytes, { onProgress, pdf: pdfDocument });
