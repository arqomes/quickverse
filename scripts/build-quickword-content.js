// scripts/build-quickword-content.js
// Converte os ficheiros de trabalho do autor (na raiz do projeto) para os dados do QuickWord:
//   biblia_resumos.json                -> src/shared/data/quickword-chapters.json
//   expressoes_idiomaticas_biblia.json -> src/shared/data/quickword-idioms.json
// Uso: node scripts/build-quickword-content.js [resumos.json] [expressoes.json]
const fs = require('fs');
const path = require('path');
const BOOKS = require('../src/shared/data/book-catalog');

const ROOT = path.join(__dirname, '..');
const DATA = path.join(ROOT, 'src', 'shared', 'data');
const summariesFile = process.argv[2] || path.join(ROOT, 'biblia_resumos.json');
const idiomsFile = process.argv[3] || path.join(ROOT, 'expressoes_idiomaticas_biblia.json');

// Códigos USFM na ordem canónica = ordem do catálogo
const CODES = ('GEN EXO LEV NUM DEU JOS JDG RUT 1SA 2SA 1KI 2KI 1CH 2CH EZR NEH EST JOB PSA PRO ECC SNG ISA JER '
  + 'LAM EZK DAN HOS JOL AMO OBA JON MIC NAM HAB ZEP HAG ZEC MAL MAT MRK LUK JHN ACT ROM 1CO 2CO GAL EPH '
  + 'PHP COL 1TH 2TH 1TI 2TI TIT PHM HEB JAS 1PE 2PE 1JN 2JN 3JN JUD REV').split(' ');
const BOOK_BY_CODE = new Map(CODES.map((code, index) => [code, BOOKS[index]]));

const warnings = [];
const warn = (message) => warnings.push(message);
const DASH = /\s*[–—-]\s*/;

function bookOf(code) {
  const book = BOOK_BY_CODE.get(code);
  if (!book) throw new Error(`Código de livro desconhecido: ${code}`);
  return book;
}

// ---------- resumos e tópicos ----------
/** "1-5" -> [1,5]; "22" -> [22,22]; "1:1-2:3" ou outros -> null (fica só o texto) */
function parseVerseRange(text) {
  const value = String(text).trim();
  let m = value.match(/^(\d+)$/);
  if (m) return [Number(m[1]), Number(m[1])];
  m = value.match(/^(\d+)\s*[–—-]\s*(\d+)$/);
  if (m) return [Number(m[1]), Number(m[2])];
  return null;
}

function buildChapters() {
  const source = JSON.parse(fs.readFileSync(summariesFile, 'utf8'));
  const books = {};
  let chapters = 0;
  let topics = 0;
  source.livros.forEach((entry) => {
    const book = bookOf(entry.codigo);
    const out = {};
    entry.capitulos.forEach((cap) => {
      const items = (cap.topicos || []).map((topic) => {
        const range = parseVerseRange(topic.versiculos);
        if (!range) warn(`Tópico com versículos fora do padrão: ${entry.codigo} ${cap.capitulo} "${topic.versiculos}"`);
        topics += 1;
        return range ? [range[0], range[1], topic.titulo] : [null, null, topic.titulo, String(topic.versiculos)];
      });
      out[cap.capitulo] = { s: cap.resumo || '', t: items };
      chapters += 1;
    });
    books[book.id] = out;
  });
  const result = { title: source.titulo, language: 'pt', version: source.versao, books };
  fs.writeFileSync(path.join(DATA, 'quickword-chapters.json'), JSON.stringify(result));
  return { chapters, topics };
}

// ---------- expressões idiomáticas ----------
/**
 * "3:17 e 22:18" | "22:8,14" | "7:20–21, 17:4 e 18:29" | "2:8–3:3" | "2:34–35,44–45"
 * -> [{ chapter, verse, verseEnd }]
 * Um número sem ":" continua o capítulo anterior.
 */
function parseLocations(text, singleChapter) {
  const parts = String(text).split(/\s*,\s*|\s+e\s+/).filter(Boolean);
  const out = [];
  let chapter = null;
  parts.forEach((part) => {
    const [startText, endText] = part.split(DASH);
    let verse;
    if (startText.includes(':')) {
      const [c, v] = startText.split(':').map(Number);
      chapter = c;
      verse = v;
    } else if (chapter === null && singleChapter) {
      chapter = 1;
      verse = Number(startText);
    } else {
      verse = Number(startText);
    }
    let verseEnd = verse;
    if (endText) {
      if (endText.includes(':')) {
        // atravessa capítulos (ex.: 2:8–3:3): marca só o início
        verseEnd = verse;
      } else {
        verseEnd = Number(endText);
      }
    }
    if (!chapter || !verse || Number.isNaN(verse) || Number.isNaN(verseEnd)) {
      throw new Error(`Referência inválida: "${text}" (parte "${part}")`);
    }
    out.push({ chapter, verse, verseEnd: Math.max(verse, verseEnd) });
  });
  return out;
}

function buildIdioms() {
  const source = JSON.parse(fs.readFileSync(idiomsFile, 'utf8'));
  const signs = [];
  const kinds = new Set();
  let expressions = 0;
  [...source.antigo_testamento, ...source.novo_testamento].forEach(([code, , list]) => {
    const book = bookOf(code);
    const singleChapter = ['OBA', 'PHM', '2JN', '3JN', 'JUD'].includes(code);
    list.forEach(([reference, kind, expression, meaning], index) => {
      expressions += 1;
      kinds.add(kind);
      const locations = parseLocations(reference, singleChapter);
      const label = (loc) => `${book.pt} ${loc.chapter}:${loc.verse}${loc.verseEnd !== loc.verse ? '-' + loc.verseEnd : ''}`;
      locations.forEach((loc, i) => {
        signs.push({
          id: `idiom-${code}-${String(index + 1).padStart(3, '0')}${locations.length > 1 ? '-' + (i + 1) : ''}`,
          type: 'tip',
          kind,
          book: book.id,
          chapter: loc.chapter,
          verse: loc.verse,
          verseEnd: loc.verseEnd,
          status: 'reviewed',
          title: { pt: expression },
          text: { pt: meaning },
          source: `${book.pt} ${reference}`,
          refs: locations.filter((_, j) => j !== i).map(label)
        });
      });
    });
  });
  const result = {
    title: source.titulo,
    language: 'pt',
    version: source.versao,
    kinds: source.tipos,
    sources: source.fontes_consultadas,
    signs
  };
  fs.writeFileSync(path.join(DATA, 'quickword-idioms.json'), JSON.stringify(result));
  return { expressions, signs: signs.length, kinds: [...kinds] };
}

const chapters = buildChapters();
const idioms = buildIdioms();
console.log(`Capítulos: ${chapters.chapters}, tópicos: ${chapters.topics}`);
console.log(`Expressões: ${idioms.expressions}, dicas geradas: ${idioms.signs}, tipos: ${idioms.kinds.join(', ')}`);
if (warnings.length) console.log('Avisos:\n  ' + warnings.join('\n  '));
