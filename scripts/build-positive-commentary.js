// scripts/build-positive-commentary.js - Converte o Comentário Bíblico Positivo dos 57 Textos Polêmicos
// (Acervo Prof. Azenilto G. Brito) em dados estruturados de comentário para o desktop e o mobile.
//
// Entrada: COMENTÁRIO/11 COMENTARIO POSITIVO TEXTOS POLEMICOS/01-Parte-I..04-Parte-IV.md
// Saída:   src/shared/data/quickword-positive-commentary.json
//
// Uso: node scripts/build-positive-commentary.js [pasta-dos-md]

const fs = require('fs');
const path = require('path');
const BOOKS = require('../src/shared/data/book-catalog');

const ROOT = path.join(__dirname, '..');
const DEFAULT_DIR = path.join(ROOT, 'COMENTÁRIO', '11 COMENTARIO POSITIVO TEXTOS POLEMICOS');
const OUT = path.join(ROOT, 'src', 'shared', 'data', 'quickword-positive-commentary.json');

const PART_FILES = [
  { part: 1, file: '01-Parte-I-Antigo-Testamento.md', title: 'Parte I — Antigo Testamento' },
  { part: 2, file: '02-Parte-II-Evangelhos-e-Atos.md', title: 'Parte II — Evangelhos e Atos' },
  { part: 3, file: '03-Parte-III-Epistolas-Paulinas.md', title: 'Parte III — Epístolas Paulinas' },
  { part: 4, file: '04-Parte-IV-Hebreus-Gerais-Apocalipse.md', title: 'Parte IV — Hebreus, Epístolas Gerais e Apocalipse' }
];

const SINGLE_CHAPTER_BOOKS = new Set(['obadias', 'filemom', '2-joao', '3-joao', 'judas']);

const CREDIT = 'Elaborado a partir do acervo exegético do projeto e enriquecido com estudos, análises temáticas e levantamentos fornecidos e expressamente autorizados pelo Prof. Azenilto G. Brito (Canal Sola Scriptura / Acervo Sétimo Dia).';

function normalizeBookName(name) {
  return String(name || '')
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\s+/g, ' ');
}

const BOOK_LOOKUP = new Map();
BOOKS.forEach((book) => {
  BOOK_LOOKUP.set(normalizeBookName(book.pt), book);
  BOOK_LOOKUP.set(normalizeBookName(book.en), book);
  BOOK_LOOKUP.set(normalizeBookName(book.es), book);
  (book.db || []).forEach((alias) => BOOK_LOOKUP.set(normalizeBookName(alias), book));
});

const BOOK_NAMES_SORTED = [...BOOK_LOOKUP.keys()].sort((a, b) => b.length - a.length);

function matchBookAtStart(text) {
  const norm = normalizeBookName(text);
  for (const key of BOOK_NAMES_SORTED) {
    if (norm === key || norm.startsWith(`${key} `)) {
      const book = BOOK_LOOKUP.get(key);
      const words = key.split(' ').length;
      const m = new RegExp(`^\\s*((?:\\S+\\s+){${words - 1}}\\S+)\\s*(.*)$`).exec(text);
      if (m) return { book, rest: m[2].trim() };
    }
  }
  return null;
}

function parsePassageList(passageText) {
  const anchors = [];
  const parenMatch = /^(.*?)\s*\((?:e\s+)?([^)]+)\)\s*$/.exec(passageText.trim());
  const groups = parenMatch
    ? [{ text: parenMatch[1].trim(), secondary: false }, { text: parenMatch[2].trim(), secondary: true }]
    : [{ text: passageText.trim(), secondary: false }];

  let currentBook = null;

  for (const group of groups) {
    const segments = group.text.split(/\s*;\s*|\s+e\s+/i).map((s) => s.trim()).filter(Boolean);
    let currentChapter = null;

    for (const seg of segments) {
      let rest = seg;
      const found = matchBookAtStart(rest);
      if (found) {
        currentBook = found.book;
        currentChapter = null;
        rest = found.rest;
      }
      if (!currentBook) throw new Error(`Livro não reconhecido em "${passageText}" (segmento "${seg}")`);

      const pieces = rest.split(/\s*,\s*/).map((s) => s.trim()).filter(Boolean);
      for (const piece of pieces) {
        const cross = /^(\d+)[.:](\d+)\s*[–—-]\s*(\d+)[.:](\d+)$/.exec(piece);
        if (cross) {
          const c1 = Number(cross[1]);
          const v1 = Number(cross[2]);
          const c2 = Number(cross[3]);
          const v2 = Number(cross[4]);
          if (currentBook.id === 'genesis' && c1 === 1 && c2 === 2) {
            anchors.push({ book: currentBook, chapter: 1, verse: 1, verseEnd: 5, secondary: group.secondary });
            anchors.push({ book: currentBook, chapter: 2, verse: 2, verseEnd: 3, secondary: group.secondary });
          } else {
            anchors.push({ book: currentBook, chapter: c1, verse: v1, verseEnd: v1, secondary: group.secondary });
            anchors.push({ book: currentBook, chapter: c2, verse: 1, verseEnd: v2, secondary: group.secondary });
          }
          currentChapter = c2;
          continue;
        }

        const cv = /^(\d+)[.:](\d+)(?:\s*[–—-]\s*(\d+))?$/.exec(piece);
        if (cv) {
          currentChapter = Number(cv[1]);
          const v1 = Number(cv[2]);
          const v2 = cv[3] ? Number(cv[3]) : v1;
          anchors.push({ book: currentBook, chapter: currentChapter, verse: v1, verseEnd: Math.max(v1, v2), secondary: group.secondary });
          continue;
        }

        const vOnly = /^(\d+)(?:\s*[–—-]\s*(\d+))?$/.exec(piece);
        if (vOnly) {
          if (currentChapter === null && SINGLE_CHAPTER_BOOKS.has(currentBook.id)) currentChapter = 1;
          if (currentChapter === null) throw new Error(`Capítulo ausente em "${passageText}" (parte "${piece}")`);
          const v1 = Number(vOnly[1]);
          const v2 = vOnly[2] ? Number(vOnly[2]) : v1;
          anchors.push({ book: currentBook, chapter: currentChapter, verse: v1, verseEnd: Math.max(v1, v2), secondary: group.secondary });
          continue;
        }

        throw new Error(`Referência não compreendida em "${passageText}" (parte "${piece}")`);
      }
    }
  }

  return anchors;
}

function formatRef(anchor) {
  const range = anchor.verseEnd && anchor.verseEnd !== anchor.verse
    ? `${anchor.verse}-${anchor.verseEnd}`
    : `${anchor.verse}`;
  return `${anchor.book.pt} ${anchor.chapter}:${range}`;
}

function stripInlineMarkdown(text) {
  return String(text || '')
    .replace(/\*\*\*([^*]+)\*\*\*/g, '$1')
    .replace(/\*\*([^*]+)\*\*/g, '$1')
    .replace(/\*([^*]+)\*/g, '$1')
    .trim();
}

function cleanSectionBody(text) {
  return String(text || '')
    .replace(/\r\n?/g, '\n')
    .replace(/\n---\s*$/g, '')
    .trim();
}

function parsePartFile(filePath, partMeta) {
  const raw = fs.readFileSync(filePath, 'utf8').replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n');
  const blocks = raw.split(/^## +/m).slice(1);
  if (!blocks.length) throw new Error(`${filePath}: nenhum estudo encontrado`);

  return blocks.map((block) => {
    const firstNl = block.indexOf('\n');
    const header = (firstNl >= 0 ? block.slice(0, firstNl) : block).trim();
    const rest = firstNl >= 0 ? block.slice(firstNl + 1) : '';

    const hm = /^(\d+[A-Z]?)\.\s+(.+?)\s+—\s+(.+)$/.exec(header);
    if (!hm) throw new Error(`${filePath}: título fora do padrão "## ${header}"`);

    const code = hm[1];
    const passage = hm[2].trim();
    const title = stripInlineMarkdown(hm[3]);
    const studyId = `pol-${code.toLowerCase()}`;

    const subParts = rest.split(/^### +/m).slice(1);
    if (subParts.length < 4) throw new Error(`${filePath}: estudo ${code} com poucas seções (${subParts.length})`);

    const sections = subParts.map((sub) => {
      const nl = sub.indexOf('\n');
      const heading = stripInlineMarkdown(nl >= 0 ? sub.slice(0, nl) : sub).replace(/^Comentário\s+Positivo:\s*/i, '');
      const markdown = cleanSectionBody(nl >= 0 ? sub.slice(nl + 1) : '');
      return { heading, markdown };
    }).filter((s) => s.heading && s.markdown);

    const anchors = parsePassageList(passage);
    if (!anchors.length) throw new Error(`${filePath}: estudo ${code} sem âncoras`);

    return {
      id: studyId,
      code,
      part: partMeta.part,
      partTitle: partMeta.title,
      passage,
      title,
      sections,
      anchors
    };
  });
}

function build(sourceDir) {
  const rawStudies = [];
  for (const partMeta of PART_FILES) {
    const filePath = path.join(sourceDir, partMeta.file);
    if (!fs.existsSync(filePath)) throw new Error(`Arquivo não encontrado: ${filePath}`);
    rawStudies.push(...parsePartFile(filePath, partMeta));
  }

  const primaryKeys = new Set();
  rawStudies.forEach((study) => {
    study.anchors.forEach((a) => {
      if (!a.secondary) primaryKeys.add(`${a.book.id}|${a.chapter}|${a.verse}`);
    });
  });

  const studies = {};
  const entries = [];
  const usedKeys = new Set();

  rawStudies.forEach((study) => {
    const allRefs = study.anchors.map(formatRef);
    const activeAnchors = study.anchors.filter((a) => {
      const key = `${a.book.id}|${a.chapter}|${a.verse}`;
      if (a.secondary && primaryKeys.has(key)) return false;
      if (usedKeys.has(key)) return false;
      usedKeys.add(key);
      return true;
    });

    if (!activeAnchors.length) {
      throw new Error(`Estudo ${study.code} (${study.passage}) ficou sem nenhuma âncora ativa`);
    }

    const first = activeAnchors[0];
    studies[study.id] = {
      id: study.id,
      code: study.code,
      part: study.part,
      partTitle: study.partTitle,
      passage: study.passage,
      title: study.title,
      book: first.book.id,
      chapter: first.chapter,
      verse: first.verse,
      verseEnd: first.verseEnd,
      sections: study.sections
    };

    activeAnchors.forEach((anchor, index) => {
      const selfRef = formatRef(anchor);
      const otherRefs = allRefs.filter((r) => r !== selfRef);
      entries.push({
        id: activeAnchors.length > 1 ? `${study.id}-${index + 1}` : study.id,
        studyId: study.id,
        book: anchor.book.id,
        chapter: anchor.chapter,
        verse: anchor.verse,
        verseEnd: anchor.verseEnd,
        refs: otherRefs
      });
    });
  });

  return {
    title: 'Comentário — Acervo Prof. Azenilto G. Brito',
    language: 'pt',
    version: new Date().toISOString(),
    credit: CREDIT,
    studies,
    entries
  };
}

if (require.main === module) {
  const dir = process.argv[2] || DEFAULT_DIR;
  const result = build(dir);
  const studyCount = Object.keys(result.studies).length;
  const bookCount = new Set(result.entries.map((e) => e.book)).size;
  fs.writeFileSync(OUT, `${JSON.stringify(result)}\n`, 'utf8');
  console.log(`Estudos: ${studyCount}, passagens ancoradas: ${result.entries.length}, livros: ${bookCount}`);
  console.log(`Gravado: ${OUT} (${(fs.statSync(OUT).size / 1024).toFixed(1)} KB)`);
}

module.exports = { build, parsePassageList };
