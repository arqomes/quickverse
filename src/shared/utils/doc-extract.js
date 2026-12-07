// src/shared/utils/doc-extract.js - Texto de documentos para o leitor (PDF, TXT, Markdown, HTML, Word, EPUB, ODT)
//
// Tudo corre no aparelho, sem internet. O resultado é sempre o mesmo formato simples:
// { title, kind, pages, blocks: [{ type: 'h' | 'p', text, page? }] }, que o leitor mostra
// com as referências bíblicas transformadas em ligações.
//
// .docx, .epub e .odt são ficheiros ZIP: lidos com um leitor mínimo (diretório central +
// DecompressionStream). Precisa de DOMParser, TextDecoder e DecompressionStream (um navegador:
// o WebView do Android ou a janela do QuickWord). O PDF vem de fora (options.pdf), porque o
// pdf.js é carregado de maneira diferente em cada lado.
//
// Usado pelo app Android (esbuild) e pela janela do QuickWord (por <script>: window.QWDocExtract).

(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.QWDocExtract = api;
})(typeof self !== 'undefined' ? self : this, () => {
  const MAX_BYTES = 60 * 1024 * 1024;
  const LONG_PARAGRAPH = 2400;

  const KINDS = {
    pdf: 'PDF', txt: 'Texto', md: 'Markdown', html: 'Página web', docx: 'Word', epub: 'EPUB', odt: 'OpenDocument'
  };
  const ACCEPT = '.pdf,.txt,.text,.md,.markdown,.html,.htm,.xhtml,.docx,.epub,.odt,application/pdf,text/plain,text/markdown,text/html,application/epub+zip,application/vnd.openxmlformats-officedocument.wordprocessingml.document,application/vnd.oasis.opendocument.text';

  const fail = (code) => Object.assign(new Error(code), { code });

  /** Tipo pelo nome e, se preciso, pelos primeiros bytes */
  function detectKind(name, bytes) {
    const ext = String(name || '').toLowerCase().match(/\.([a-z0-9]+)$/)?.[1] || '';
    if (ext === 'pdf' || (bytes[0] === 0x25 && bytes[1] === 0x50 && bytes[2] === 0x44 && bytes[3] === 0x46)) return 'pdf';
    if (['docx', 'epub', 'odt'].includes(ext)) return ext;
    if (['md', 'markdown'].includes(ext)) return 'md';
    if (['html', 'htm', 'xhtml'].includes(ext)) return 'html';
    if (['txt', 'text', ''].includes(ext)) return 'txt';
    // ZIP sem extensão conhecida: ver o que tem dentro mais tarde; texto se não for binário
    if (bytes[0] === 0x50 && bytes[1] === 0x4b) return 'zip';
    return looksBinary(bytes) ? null : 'txt';
  }

  function looksBinary(bytes) {
    const sample = bytes.subarray(0, 4096);
    let zeros = 0;
    sample.forEach((b) => { if (b === 0) zeros += 1; });
    return zeros > sample.length * 0.01;
  }

  // --- Texto ---

  function decodeText(bytes) {
    if (bytes[0] === 0xff && bytes[1] === 0xfe) return new TextDecoder('utf-16le').decode(bytes.subarray(2));
    if (bytes[0] === 0xfe && bytes[1] === 0xff) return new TextDecoder('utf-16be').decode(bytes.subarray(2));
    try {
      return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
    } catch (error) {
      return new TextDecoder('windows-1252').decode(bytes); // ficheiros antigos do Windows (ANSI)
    }
  }

  const squash = (text) => String(text || '').replace(/[\s ​]+/g, ' ').trim();

  /** Junta linhas de um parágrafo, colando palavras partidas com hífen no fim da linha */
  function joinLines(lines) {
    return lines.reduce((out, line) => {
      if (!out) return line;
      if (/[A-Za-zÀ-ÿ]-$/.test(out) && /^[a-zà-ÿ]/.test(line)) return out.slice(0, -1) + line;
      return `${out} ${line}`;
    }, '');
  }

  /** Parágrafos muito longos (um TXT sem quebras) ficam partidos no fim de uma frase, para o leitor fluir */
  function splitLong(block) {
    if (block.text.length <= LONG_PARAGRAPH || block.type !== 'p') return [block];
    const out = [];
    let rest = block.text;
    while (rest.length > LONG_PARAGRAPH) {
      const head = rest.slice(0, LONG_PARAGRAPH);
      const cut = Math.max(head.lastIndexOf('. '), head.lastIndexOf('? '), head.lastIndexOf('! '));
      const at = cut > LONG_PARAGRAPH * 0.4 ? cut + 1 : (head.lastIndexOf(' ') > 0 ? head.lastIndexOf(' ') : LONG_PARAGRAPH);
      out.push({ ...block, text: rest.slice(0, at).trim() });
      rest = rest.slice(at).trim();
    }
    if (rest) out.push({ ...block, text: rest });
    return out;
  }

  function finish(blocks) {
    return blocks
      .map((b) => ({ ...b, text: squash(b.text) }))
      .filter((b) => b.text)
      .flatMap(splitLong);
  }

  const MD_INLINE = (text) => text
    .replace(/!\[[^\]]*\]\([^)]*\)/g, '')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/(\*\*|__)(.+?)\1/g, '$2')
    .replace(/(^|[\s(])[*_]([^*_\s][^*_]*?)[*_](?=[\s).,;:!?]|$)/g, '$1$2')
    .replace(/`([^`]+)`/g, '$1');

  /** TXT e Markdown: parágrafos separados por linha em branco (ou uma linha = um parágrafo, se não houver nenhuma) */
  function textToBlocks(text, { markdown = false } = {}) {
    const normalized = String(text || '').replace(/\r\n?/g, '\n');
    const byBlankLines = /\n[ \t]*\n/.test(normalized);
    const blocks = [];
    let lines = [];
    const flush = () => {
      if (lines.length) blocks.push({ type: 'p', text: joinLines(lines) });
      lines = [];
    };
    let fence = false;
    normalized.split('\n').forEach((raw) => {
      let line = raw.trim();
      if (markdown && /^(```|~~~)/.test(line)) { fence = !fence; flush(); return; }
      if (!line) { flush(); return; }
      if (markdown && !fence) {
        const heading = line.match(/^#{1,6}\s+(.*?)\s*#*$/);
        if (heading) { flush(); blocks.push({ type: 'h', text: MD_INLINE(heading[1]) }); return; }
        if (/^([-*_]\s*){3,}$/.test(line)) { flush(); return; }
        const item = line.match(/^(?:[-*+]|\d{1,3}[.)])\s+(.*)$/);
        if (item) { flush(); if (/^[-*+]/.test(line)) line = `• ${item[1]}`; }
        line = MD_INLINE(line.replace(/^>\s?/, ''));
      }
      if (!byBlankLines) { blocks.push({ type: 'p', text: line }); return; }
      lines.push(line);
    });
    flush();
    return finish(blocks);
  }

  // --- HTML / XHTML (páginas web e capítulos de EPUB) ---

  const BLOCK_TAGS = new Set(['p', 'div', 'li', 'ul', 'ol', 'blockquote', 'pre', 'section', 'article', 'header', 'footer', 'aside', 'main',
    'table', 'thead', 'tbody', 'tr', 'td', 'th', 'dl', 'dd', 'dt', 'figure', 'figcaption', 'hr', 'br', 'address', 'center', 'body']);
  const SKIP_TAGS = new Set(['script', 'style', 'noscript', 'head', 'svg', 'math', 'template', 'nav', 'iframe', 'object', 'button', 'select', 'form']);

  function htmlToBlocks(root) {
    const blocks = [];
    let buffer = '';
    const flush = (type = 'p') => {
      if (buffer.trim()) blocks.push({ type, text: buffer });
      buffer = '';
    };
    const walk = (node) => {
      node.childNodes.forEach((child) => {
        if (child.nodeType === 3) { buffer += child.nodeValue; return; }
        if (child.nodeType !== 1) return;
        const tag = (child.localName || child.nodeName).toLowerCase();
        if (SKIP_TAGS.has(tag) || child.getAttribute?.('hidden') != null || child.getAttribute?.('aria-hidden') === 'true') return;
        if (/^h[1-6]$/.test(tag)) { flush(); walk(child); flush('h'); return; }
        if (tag === 'li') { flush(); buffer = '• '; walk(child); flush(); return; }
        if (BLOCK_TAGS.has(tag)) { flush(); walk(child); flush(); return; }
        if (tag === 'sup' && /^\s*\d{1,3}\s*$/.test(child.textContent) && child.querySelector?.('a')) return; // chamadas de nota
        walk(child);
      });
    };
    walk(root);
    flush();
    return blocks;
  }

  function parseHtml(text, xml = false) {
    const parser = new DOMParser();
    if (xml) {
      const doc = parser.parseFromString(text, 'application/xhtml+xml');
      if (!doc.getElementsByTagName('parsererror').length) return doc;
    }
    return parser.parseFromString(text, 'text/html');
  }

  function htmlDocument(text) {
    const doc = parseHtml(text);
    const title = squash(doc.querySelector('title')?.textContent || doc.querySelector('h1')?.textContent || '');
    return { title, blocks: finish(htmlToBlocks(doc.body || doc.documentElement)) };
  }

  // --- ZIP (docx, epub, odt) ---

  const u16 = (b, i) => b[i] | (b[i + 1] << 8);
  const u32 = (b, i) => (b[i] | (b[i + 1] << 8) | (b[i + 2] << 16) | (b[i + 3] << 24)) >>> 0;

  async function inflate(data, crc, size) {
    // "deflate-raw" não existe em WebViews mais antigas; com cabeçalho gzip (o CRC e o tamanho vêm do ZIP)
    // o mesmo conteúdo descomprime com o formato "gzip", que existe desde o Chrome 80.
    const gz = new Uint8Array(data.length + 18);
    gz.set([0x1f, 0x8b, 8, 0, 0, 0, 0, 0, 0, 0xff]);
    gz.set(data, 10);
    const tail = new DataView(gz.buffer, data.length + 10, 8);
    tail.setUint32(0, crc, true);
    tail.setUint32(4, size >>> 0, true);
    const stream = new Blob([gz]).stream().pipeThrough(new DecompressionStream('gzip'));
    return new Uint8Array(await new Response(stream).arrayBuffer());
  }

  /** Abre um ZIP: { names, has(name), bytes(name), text(name) } */
  function openZip(bytes) {
    let end = -1;
    for (let i = bytes.length - 22; i >= Math.max(0, bytes.length - 65557); i -= 1) {
      if (u32(bytes, i) === 0x06054b50) { end = i; break; }
    }
    if (end < 0) throw fail('invalid');
    const count = u16(bytes, end + 10);
    let at = u32(bytes, end + 16);
    const entries = new Map();
    const utf8 = new TextDecoder('utf-8');
    for (let n = 0; n < count && at + 46 <= bytes.length; n += 1) {
      if (u32(bytes, at) !== 0x02014b50) break;
      const nameLength = u16(bytes, at + 28);
      const name = utf8.decode(bytes.subarray(at + 46, at + 46 + nameLength));
      entries.set(name, {
        method: u16(bytes, at + 10), crc: u32(bytes, at + 16), packed: u32(bytes, at + 20),
        size: u32(bytes, at + 24), offset: u32(bytes, at + 42)
      });
      at += 46 + nameLength + u16(bytes, at + 30) + u16(bytes, at + 32);
    }
    const find = (name) => entries.get(name) || entries.get(decodeURIComponent(name)) || [...entries].find(([key]) => key.toLowerCase() === name.toLowerCase())?.[1];
    const read = async (name) => {
      const entry = find(name);
      if (!entry) return null;
      const local = entry.offset;
      if (u32(bytes, local) !== 0x04034b50) throw fail('invalid');
      const start = local + 30 + u16(bytes, local + 26) + u16(bytes, local + 28);
      const data = bytes.subarray(start, start + entry.packed);
      if (entry.method === 0) return data;
      if (entry.method === 8) return inflate(data, entry.crc, entry.size);
      throw fail('invalid');
    };
    return {
      names: [...entries.keys()],
      has: (name) => !!find(name),
      bytes: read,
      text: async (name) => { const data = await read(name); return data ? decodeText(data) : null; }
    };
  }

  const parseXml = (text) => new DOMParser().parseFromString(text, 'application/xml');
  const byLocal = (root, name) => [...root.getElementsByTagName('*')].filter((node) => node.localName === name);

  // --- Word (.docx) ---

  async function docxDocument(zip) {
    const xml = await zip.text('word/document.xml');
    if (!xml) throw fail('invalid');
    const doc = parseXml(xml);
    const blocks = [];
    const textOf = (p) => {
      let out = '';
      const walk = (node) => {
        node.childNodes.forEach((child) => {
          if (child.nodeType !== 1) return;
          const name = child.localName;
          if (name === 'p' || name === 'Fallback' || name === 'pPr' || name === 'rPr' || name === 'instrText' || name === 'delText') return;
          if (name === 't') { out += child.textContent; return; }
          if (name === 'tab' || name === 'br' || name === 'cr') { out += ' '; return; }
          if (name === 'noBreakHyphen') { out += '-'; return; }
          walk(child);
        });
      };
      walk(p);
      return out;
    };
    byLocal(doc, 'p').forEach((p) => {
      const text = textOf(p);
      if (!text.trim()) return;
      const style = byLocal(p, 'pStyle')[0]?.getAttribute('w:val') || '';
      const outline = byLocal(p, 'outlineLvl').length > 0;
      const heading = outline || /^(heading|t[ií]?tulo|title|subtitle|subt[ií]?tulo|cabe)/i.test(style);
      const list = byLocal(p, 'numPr').length > 0;
      blocks.push({ type: heading && text.length < 200 ? 'h' : 'p', text: list && !heading ? `• ${text}` : text });
    });
    let title = '';
    const core = await zip.text('docProps/core.xml');
    if (core) title = squash(byLocal(parseXml(core), 'title')[0]?.textContent || '');
    return { title, blocks: finish(blocks) };
  }

  // --- OpenDocument (.odt) ---

  async function odtDocument(zip) {
    const xml = await zip.text('content.xml');
    if (!xml) throw fail('invalid');
    const doc = parseXml(xml);
    const blocks = [];
    const textOf = (node) => {
      let out = '';
      node.childNodes.forEach((child) => {
        if (child.nodeType === 3) { out += child.nodeValue; return; }
        if (child.nodeType !== 1) return;
        const name = child.localName;
        if (name === 'note' || name === 'p' || name === 'h' || name === 'annotation') return;
        if (name === 's') { out += ' '; return; }
        if (name === 'tab' || name === 'line-break') { out += ' '; return; }
        out += textOf(child);
      });
      return out;
    };
    [...doc.getElementsByTagName('*')].forEach((node) => {
      if (node.localName !== 'p' && node.localName !== 'h') return;
      if (!/opendocument:xmlns:text/.test(node.namespaceURI || '')) return;
      // Notas de rodapé e comentários ficam fora do texto (como no Word)
      for (let up = node.parentNode; up && up.nodeType === 1; up = up.parentNode) {
        if (up.localName === 'note' || up.localName === 'annotation') return;
      }
      blocks.push({ type: node.localName === 'h' ? 'h' : 'p', text: textOf(node) });
    });
    let title = '';
    const meta = await zip.text('meta.xml');
    if (meta) title = squash(byLocal(parseXml(meta), 'title')[0]?.textContent || '');
    return { title, blocks: finish(blocks) };
  }

  // --- EPUB ---

  function resolvePath(base, href) {
    const parts = base.split('/').slice(0, -1);
    decodeURIComponent(href.split('#')[0]).split('/').forEach((part) => {
      if (part === '..') parts.pop();
      else if (part && part !== '.') parts.push(part);
    });
    return parts.join('/');
  }

  async function epubDocument(zip) {
    const container = await zip.text('META-INF/container.xml');
    const opfPath = container && byLocal(parseXml(container), 'rootfile')[0]?.getAttribute('full-path');
    if (!opfPath) throw fail('invalid');
    const opf = parseXml(await zip.text(opfPath) || '');
    const manifest = new Map(byLocal(opf, 'item').map((item) => [item.getAttribute('id'), item]));
    const spine = byLocal(opf, 'itemref').map((ref) => manifest.get(ref.getAttribute('idref'))).filter(Boolean);
    const blocks = [];
    for (const item of spine) {
      const type = item.getAttribute('media-type') || '';
      if (!/html|xml/.test(type)) continue;
      const text = await zip.text(resolvePath(opfPath, item.getAttribute('href') || '')); // eslint-disable-line no-await-in-loop
      if (!text) continue;
      const doc = parseHtml(text, true);
      const body = doc.body || doc.getElementsByTagName('body')[0] || doc.documentElement;
      blocks.push(...htmlToBlocks(body));
    }
    const title = squash(byLocal(opf, 'title')[0]?.textContent || '');
    return { title, blocks: finish(blocks) };
  }

  /**
   * Texto de um ficheiro. Devolve { title, kind, pages, blocks }.
   * O PDF é lido por options.pdf(bytes, onProgress) -> { title, blocks, pages } (pdf.js, em cada lado).
   * Lança { code: 'too-big' | 'unsupported' | 'no-text' | 'encrypted' | 'invalid' }.
   */
  async function extract(name, bytes, { onProgress, pdf } = {}) {
    if (bytes.length > MAX_BYTES) throw fail('too-big');
    let kind = detectKind(name, bytes);
    if (!kind) throw fail('unsupported');
    let result;
    if (kind === 'pdf') {
      if (!pdf) throw fail('unsupported');
      const raw = await pdf(bytes, onProgress);
      result = { ...raw, blocks: finish(raw.blocks || []) };
    } else if (kind === 'txt' || kind === 'md') {
      result = { title: '', blocks: textToBlocks(decodeText(bytes), { markdown: kind === 'md' }) };
    } else if (kind === 'html') {
      result = htmlDocument(decodeText(bytes));
    } else {
      const zip = openZip(bytes);
      if (kind === 'zip') {
        kind = zip.has('word/document.xml') ? 'docx' : zip.has('META-INF/container.xml') ? 'epub' : zip.has('content.xml') ? 'odt' : null;
        if (!kind) throw fail('unsupported');
      }
      result = await ({ docx: docxDocument, epub: epubDocument, odt: odtDocument })[kind](zip);
    }
    const chars = result.blocks.reduce((sum, b) => sum + b.text.length, 0);
    if (chars < 20) throw fail('no-text');
    const fallback = String(name || 'Documento').replace(/\.[a-z0-9]{1,8}$/i, '').replace(/[_]+/g, ' ').trim();
    return { title: (result.title || fallback).slice(0, 200), kind, pages: result.pages || 0, blocks: result.blocks };
  }

  const ERRORS = {
    'too-big': 'O arquivo é grande demais (máximo de 60 MB).',
    unsupported: 'Este tipo de arquivo não é suportado. Abra PDF, Word (.docx), EPUB, ODT, TXT, Markdown ou HTML.',
    'no-text': 'Não encontrei texto neste arquivo. Se for um PDF digitalizado (só imagens), o texto não pode ser lido.',
    encrypted: 'O PDF está protegido com senha.',
    invalid: 'Não foi possível ler este arquivo; pode estar danificado.'
  };

  return { MAX_BYTES, KINDS, ACCEPT, ERRORS, detectKind, decodeText, textToBlocks, htmlToBlocks, openZip, finish, extract };
});
