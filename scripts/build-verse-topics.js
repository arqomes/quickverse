// scripts/build-verse-topics.js - Gera src/shared/data/verse-topics.json
//
// Lê scripts/verse-topics-source.js, confere cada referência com o tamanho real dos
// capítulos (mobile/www/data/bibles/KJA/index.json, criado por `npm run data` em mobile/)
// e grava a classificação pronta a usar pelo desktop e pelo app Android.
//
//   node scripts/build-verse-topics.js             gera o JSON
//   node scripts/build-verse-topics.js --review f  grava também em f o texto de cada versículo
//                                                  por assunto, para revisão humana

const fs = require('fs');
const path = require('path');
const BOOKS = require('../src/shared/data/book-catalog');
const { GROUPS, SECTIONS, THEMES, BELIEFS } = require('./verse-topics-source');

const ROOT = path.resolve(__dirname, '..');
const BIBLE = path.join(ROOT, 'mobile', 'www', 'data', 'bibles', 'KJA');
const OUT = path.join(ROOT, 'src', 'shared', 'data', 'verse-topics.json');

// Abreviaturas do documento oficial -> nome inglês do catálogo
const ALIASES = {
  gen: 'Genesis', exod: 'Exodus', lev: 'Leviticus', num: 'Numbers', deut: 'Deuteronomy', josh: 'Joshua',
  '1 sam': '1 Samuel', '2 sam': '2 Samuel', '1 chron': '1 Chronicles', '2 chron': '2 Chronicles', neh: 'Nehemiah',
  ps: 'Psalms', prov: 'Proverbs', eccl: 'Ecclesiastes', song: 'Song of Songs', isa: 'Isaiah', jer: 'Jeremiah',
  lam: 'Lamentations', ezek: 'Ezekiel', dan: 'Daniel', hos: 'Hosea', obad: 'Obadiah', mic: 'Micah', nah: 'Nahum',
  hab: 'Habakkuk', zeph: 'Zephaniah', zech: 'Zechariah', mal: 'Malachi', matt: 'Matthew', rom: 'Romans',
  '1 cor': '1 Corinthians', '2 cor': '2 Corinthians', gal: 'Galatians', eph: 'Ephesians', phil: 'Philippians',
  col: 'Colossians', '1 thess': '1 Thessalonians', '2 thess': '2 Thessalonians', '1 tim': '1 Timothy',
  '2 tim': '2 Timothy', heb: 'Hebrews', rev: 'Revelation'
};
const BY_ENGLISH = new Map(BOOKS.map((book) => [book.en.toLowerCase(), book]));
const ONE_CHAPTER = new Set(['obadias', 'filemom', '2-joao', '3-joao', 'judas']);

function findBook(name) {
  const key = name.toLowerCase().replace(/\./g, '').trim();
  return BY_ENGLISH.get((ALIASES[key] || key).toLowerCase()) || null;
}

/**
 * "Ps. 119:105; Prov. 30:5, 6; 13:14; 2 Cor. 6:14-7:1; Gen. 1-2; Jude 3, 14"
 * -> [{ bookId, chapter, verse }] (capítulos inteiros expandidos com `sizes`)
 */
function parseRefs(text, sizes, where) {
  const out = [];
  let book = null;
  const fail = (message) => { throw new Error(`${where}: ${message}`); };
  const add = (chapter, from, to) => {
    const size = sizes[book.id]?.[chapter - 1];
    if (!size) fail(`${book.en} ${chapter} não existe`);
    const last = to ?? size;
    if (from < 1 || last > size || last < from) fail(`${book.en} ${chapter}:${from}-${last} fora do capítulo (${size} versículos)`);
    for (let verse = from; verse <= last; verse += 1) out.push({ bookId: book.id, chapter, verse });
  };
  String(text).split(';').map((part) => part.replace(/\s+/g, ' ').trim()).filter(Boolean).forEach((part) => {
    let rest = part;
    const named = part.match(/^((?:[1-3] )?[A-Za-z]+\.?)\s+(.*)$/);
    if (named) {
      book = findBook(named[1]);
      if (!book) fail(`livro desconhecido em "${part}"`);
      rest = named[2];
    }
    if (!book) fail(`referência sem livro: "${part}"`);
    rest = rest.replace(/\s/g, '');
    if (!rest.includes(':')) {
      // Capítulos inteiros ("1-2", "104") ou versículos de um livro de um só capítulo ("3,14")
      if (ONE_CHAPTER.has(book.id)) {
        rest.split(',').forEach((piece) => { const [a, b] = piece.split('-').map(Number); add(1, a, b || a); });
        return;
      }
      const [a, b] = rest.split('-').map(Number);
      if (!a) fail(`não entendi "${part}"`);
      for (let chapter = a; chapter <= (b || a); chapter += 1) add(chapter, 1);
      return;
    }
    const cross = rest.match(/^(\d+):(\d+)-(\d+):(\d+)$/);
    if (cross) {
      const [, c1, v1, c2, v2] = cross.map(Number);
      if (c2 !== c1 + 1) fail(`intervalo longo demais: "${part}"`);
      add(c1, v1);
      add(c2, 1, v2);
      return;
    }
    const [chapterText, versesText] = rest.split(':');
    const chapter = Number(chapterText);
    if (!chapter || !versesText) fail(`não entendi "${part}"`);
    versesText.split(',').forEach((piece) => {
      const match = piece.match(/^(\d+)(?:-(\d+))?$/);
      if (!match) fail(`não entendi "${piece}" em "${part}"`);
      add(chapter, Number(match[1]), Number(match[2] || match[1]));
    });
  });
  return out;
}

/** [16,17,18,20] -> "16-18,20" */
function compact(verses) {
  const sorted = [...new Set(verses)].sort((a, b) => a - b);
  const parts = [];
  let start = sorted[0];
  let prev = sorted[0];
  for (let i = 1; i <= sorted.length; i += 1) {
    const verse = sorted[i];
    if (verse === prev + 1) { prev = verse; continue; }
    parts.push(start === prev ? `${start}` : `${start}-${prev}`);
    start = verse;
    prev = verse;
  }
  return parts.join(',');
}

/** [{ bookId, chapter, verse }] -> { bookId: { capítulo: "16-18,20" } } na ordem da Bíblia */
function group(list) {
  const byBook = new Map();
  list.forEach(({ bookId, chapter, verse }) => {
    if (!byBook.has(bookId)) byBook.set(bookId, new Map());
    const chapters = byBook.get(bookId);
    if (!chapters.has(chapter)) chapters.set(chapter, []);
    chapters.get(chapter).push(verse);
  });
  const out = {};
  BOOKS.filter((book) => byBook.has(book.id)).forEach((book) => {
    out[book.id] = {};
    [...byBook.get(book.id).keys()].sort((a, b) => a - b).forEach((chapter) => {
      out[book.id][chapter] = compact(byBook.get(book.id).get(chapter));
    });
  });
  return out;
}

function main() {
  const indexFile = path.join(BIBLE, 'index.json');
  if (!fs.existsSync(indexFile)) {
    console.error('Falta mobile/www/data (corra "npm run data" dentro de mobile/).');
    process.exit(1);
  }
  const sizes = JSON.parse(fs.readFileSync(indexFile, 'utf8')).books;
  const sectionOf = (number) => SECTIONS.find((s) => number >= s.from && number <= s.to);

  const topics = [
    ...THEMES.map((theme) => ({
      id: theme.id, group: 'tema', name: theme.name, color: theme.color,
      list: parseRefs(theme.refs, sizes, theme.id)
    })),
    ...BELIEFS.map((belief) => {
      const id = `crenca-${String(belief.number).padStart(2, '0')}`;
      const section = sectionOf(belief.number);
      return {
        id, group: 'crenca', number: belief.number, section: section.id, name: belief.name, color: section.color,
        list: [...parseRefs(belief.official, sizes, `${id} (oficial)`), ...parseRefs(belief.extra, sizes, `${id} (extra)`)]
      };
    })
  ];

  const distinct = new Set();
  const data = {
    version: 1,
    groups: GROUPS,
    sections: SECTIONS.map(({ id, name, from, to }) => ({ id, name, from, to })),
    topics: topics.map(({ list, ...topic }) => {
      const keys = new Set(list.map((v) => `${v.bookId}|${v.chapter}|${v.verse}`));
      keys.forEach((key) => distinct.add(key));
      return { ...topic, count: keys.size, verses: group(list) };
    })
  };
  fs.writeFileSync(OUT, `${JSON.stringify(data, null, 1)}\n`, 'utf8');
  console.log(`${data.topics.length} assuntos, ${distinct.size} versículos distintos -> ${path.relative(ROOT, OUT)}`);
  data.topics.forEach((topic) => console.log(`  ${topic.id.padEnd(12)} ${String(topic.count).padStart(4)}  ${topic.name.pt}`));

  const reviewAt = process.argv.indexOf('--review');
  if (reviewAt > 0) {
    const cache = new Map();
    const textOf = (bookId, chapter, verse) => {
      if (!cache.has(bookId)) cache.set(bookId, JSON.parse(fs.readFileSync(path.join(BIBLE, `${bookId}.json`), 'utf8')));
      return (cache.get(bookId)[chapter - 1] || []).find((row) => row[0] === verse)?.[1] || '(sem texto)';
    };
    const lines = [];
    topics.forEach((topic) => {
      lines.push(`\n## ${topic.id} — ${topic.name.pt}`);
      const seen = new Set();
      topic.list.forEach(({ bookId, chapter, verse }) => {
        const key = `${bookId} ${chapter}:${verse}`;
        if (seen.has(key)) return;
        seen.add(key);
        lines.push(`${key}\t${textOf(bookId, chapter, verse).replace(/\s+/g, ' ')}`);
      });
    });
    fs.writeFileSync(process.argv[reviewAt + 1], lines.join('\n'), 'utf8');
  }
}

if (require.main === module) main();

module.exports = { parseRefs, compact };
