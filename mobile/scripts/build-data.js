// mobile/scripts/build-data.js - Converte as Bíblias e os comentários do desktop
// em ficheiros JSON pequenos que o app mobile lê com fetch().
//
//   www/data/bibles/<VERSÃO>/index.json     { books: { joao: [51, 25, ...] } }  (versículos por capítulo)
//   www/data/bibles/<VERSÃO>/<livro>.json   [ [ [1, "texto"], [2, "texto"] ], ... ]  (um array por capítulo)
//   www/data/commentaries.json              cópia de src/shared/data/quickword-commentaries.json
//
// Um ficheiro por livro: o leitor e a comparação só carregam o livro aberto,
// em vez de uma Bíblia inteira por versão. Precisa de Node 22+ (node:sqlite).

const fs = require('fs');
const path = require('path');
const { DatabaseSync } = require('node:sqlite');

const ROOT = path.resolve(__dirname, '..', '..');
const OUT = path.resolve(__dirname, '..', 'www', 'data');
const { BIBLE_VERSIONS } = require(path.join(ROOT, 'src/shared/data/bible-versions'));
const BOOKS = require(path.join(ROOT, 'src/shared/data/book-catalog'));
const { bookIdFromDbName } = require(path.join(ROOT, 'src/shared/utils/book-ids'));

const ORDER = new Map(BOOKS.map((book) => [book.id, book.order]));

function readRows(file) {
  const db = new DatabaseSync(file, { readOnly: true });
  try {
    const names = db.prepare("SELECT name FROM sqlite_master WHERE type IN ('table','view')").all().map((r) => r.name);
    // Bases antigas (KJA) têm verse + book em vez da tabela "versiculos"
    const sql = names.includes('versiculos')
      ? 'SELECT livro, capitulo, versiculo, texto FROM versiculos ORDER BY id'
      : 'SELECT b.name AS livro, v.chapter AS capitulo, v.verse AS versiculo, v.text AS texto FROM verse v JOIN book b ON v.book_id = b.id ORDER BY v.id';
    return db.prepare(sql).all();
  } finally {
    db.close();
  }
}

function buildVersion(version) {
  const file = path.join(ROOT, 'database', version.file);
  if (!fs.existsSync(file)) {
    console.warn(`  ! ${version.id}: ${version.file} não encontrado, ignorado`);
    return null;
  }
  const books = new Map();          // bookId -> Map(capítulo -> [[v, texto]])
  const unknown = new Set();
  const nameCache = new Map();
  for (const row of readRows(file)) {
    let bookId = nameCache.get(row.livro);
    if (bookId === undefined) {
      bookId = bookIdFromDbName(row.livro);
      nameCache.set(row.livro, bookId);
    }
    if (!bookId) { unknown.add(row.livro); continue; }
    const chapter = Number(row.capitulo);
    const verse = Number(row.versiculo);
    const text = String(row.texto || '').replace(/<[^>]*>/g, '').replace(/\s+/g, ' ').trim();
    if (!chapter || !verse || !text) continue;
    if (!books.has(bookId)) books.set(bookId, new Map());
    const chapters = books.get(bookId);
    if (!chapters.has(chapter)) chapters.set(chapter, []);
    chapters.get(chapter).push([verse, text]);
  }
  if (unknown.size) console.warn(`  ! ${version.id}: livros não reconhecidos: ${[...unknown].join(', ')}`);

  const dir = path.join(OUT, 'bibles', version.id);
  fs.rmSync(dir, { recursive: true, force: true });
  fs.mkdirSync(dir, { recursive: true });

  const index = {};
  let bytes = 0;
  [...books.keys()].sort((a, b) => ORDER.get(a) - ORDER.get(b)).forEach((bookId) => {
    const chapters = books.get(bookId);
    const last = Math.max(...chapters.keys());
    const list = [];
    for (let c = 1; c <= last; c += 1) {
      const verses = (chapters.get(c) || []).sort((a, b) => a[0] - b[0]);
      list.push(verses);
    }
    index[bookId] = list.map((verses) => verses.length);
    const json = JSON.stringify(list);
    bytes += json.length;
    fs.writeFileSync(path.join(dir, `${bookId}.json`), json);
  });
  fs.writeFileSync(path.join(dir, 'index.json'), JSON.stringify({ id: version.id, books: index }));
  return { id: version.id, books: Object.keys(index).length, mb: (bytes / 1048576).toFixed(1) };
}

function buildCommentaries() {
  const source = path.join(ROOT, 'src/shared/data/quickword-commentaries.json');
  const raw = JSON.parse(fs.readFileSync(source, 'utf8'));
  const known = new Set(BOOKS.map((book) => book.id));
  const commentaries = (raw.commentaries || []).filter((c) => known.has(c.book)).map((c) => ({
    book: c.book,
    name: c.name || '',
    description: c.description || '',
    chapters: c.chapters || {}
  }));
  fs.writeFileSync(path.join(OUT, 'commentaries.json'), JSON.stringify({ version: raw.version || '', commentaries }));
  return commentaries.map((c) => `${c.book} (${Object.keys(c.chapters).length} cap.)`).join(', ');
}

function main() {
  const only = process.argv.slice(2).filter((arg) => !arg.startsWith('-'));
  fs.mkdirSync(OUT, { recursive: true });
  console.log('Bíblias:');
  BIBLE_VERSIONS.filter((v) => !only.length || only.includes(v.id)).forEach((version) => {
    const result = buildVersion(version);
    if (result) console.log(`  ${result.id}: ${result.books} livros, ${result.mb} MB`);
  });
  console.log(`Comentários: ${buildCommentaries()}`);
}

main();
