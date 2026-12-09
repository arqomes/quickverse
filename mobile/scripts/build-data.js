// mobile/scripts/build-data.js - Converte as Bíblias e os comentários do desktop
// em ficheiros JSON pequenos que o app mobile lê com fetch().
//
//   www/data/bibles/<VERSÃO>/index.json     { books: { joao: [51, 25, ...] } }  (versículos por capítulo)
//   www/data/bibles/<VERSÃO>/<livro>.json   [ [ [1, "texto"], [2, "texto"] ], ... ]  (um array por capítulo)
//   www/data/commentaries.json              comentários verso a verso + Comentário Positivo (57 estudos)
//   www/data/alerts.json                    alertas (❗) de correção de entendimentos comuns (quickword-signs.json)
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
  const positiveFile = path.join(ROOT, 'src/shared/data/quickword-positive-commentary.json');
  const positiveRaw = fs.existsSync(positiveFile) ? JSON.parse(fs.readFileSync(positiveFile, 'utf8')) : null;
  const positive = positiveRaw
    ? {
      title: positiveRaw.title || '',
      version: positiveRaw.version || '',
      credit: positiveRaw.credit || '',
      studies: positiveRaw.studies || {},
      entries: (positiveRaw.entries || []).filter((e) => e && known.has(e.book))
    }
    : null;
  fs.writeFileSync(path.join(OUT, 'commentaries.json'), JSON.stringify({ version: raw.version || '', commentaries, positive }));
  const parts = commentaries.map((c) => `${c.book} (${Object.keys(c.chapters).length} cap.)`);
  if (positive) parts.push(`Comentário Positivo (${Object.keys(positive.studies).length} estudos, ${positive.entries.length} passagens)`);
  return parts.join(', ');
}

function buildAlerts() {
  const known = new Set(BOOKS.map((book) => book.id));
  const signsFile = path.join(ROOT, 'src/shared/data/quickword-signs.json');
  const signsData = fs.existsSync(signsFile) ? JSON.parse(fs.readFileSync(signsFile, 'utf8')) : { signs: [] };
  const alerts = (signsData.signs || []).filter((s) => s && s.type === 'alert' && known.has(s.book));
  fs.writeFileSync(path.join(OUT, 'alerts.json'), JSON.stringify({ signs: alerts }));
  return `${alerts.length} alertas de correção`;
}

/**
 * Referências cruzadas (OpenBible.info, CC BY): database/crossrefs.sqlite do desktop,
 * um ficheiro por livro em www/data/xrefs/<livro>.json:
 * { capítulo: { versículo: [[livro, cap, vers, capFim, versFim], ...] } }, pela ordem de relevância.
 * Os livros vão pelo número de ordem (1 = Gênesis … 66 = Apocalipse).
 */
function buildCrossrefs() {
  const file = path.join(ROOT, 'database', 'crossrefs.sqlite');
  if (!fs.existsSync(file)) return 'sem crossrefs.sqlite';
  const db = new DatabaseSync(file, { readOnly: true });
  const byOrder = new Map(BOOKS.map((book) => [book.order, book.id]));
  const dir = path.join(OUT, 'xrefs');
  fs.rmSync(dir, { recursive: true, force: true });
  fs.mkdirSync(dir, { recursive: true });
  const rows = db.prepare('SELECT book, chapter, verse, to_book, to_chapter, to_verse, to_end_chapter, to_end_verse, votes FROM xref ORDER BY book, chapter, verse, rank').all();
  const books = new Map();
  // Pontuação de "versículo marcante" (devocional): votos das passagens que apontam para ele,
  // mais um quarto dos votos das que ele cita. João 3:16, Salmo 23:1 e Romanos 8:28 ficam no topo.
  const score = new Map();
  const addScore = (order, chapter, verse, value) => {
    const key = `${order}|${chapter}|${verse}`;
    score.set(key, (score.get(key) || 0) + value);
  };
  rows.forEach((r) => {
    const weight = Math.max(0, r.votes || 0);
    addScore(r.book, r.chapter, r.verse, weight / 4);
    const endChapter = r.to_end_chapter || r.to_chapter;
    const endVerse = endChapter === r.to_chapter ? Math.min(r.to_end_verse || r.to_verse, r.to_verse + 5) : r.to_verse;
    for (let v = r.to_verse; v <= endVerse; v += 1) addScore(r.to_book, r.to_chapter, v, weight);
  });
  rows.forEach((r) => {
    const id = byOrder.get(r.book);
    if (!id || !byOrder.has(r.to_book)) return;
    const book = books.get(id) || books.set(id, {}).get(id);
    const chapter = book[r.chapter] || (book[r.chapter] = {});
    const list = chapter[r.verse] || (chapter[r.verse] = []);
    const entry = [r.to_book, r.to_chapter, r.to_verse];
    const endChapter = r.to_end_chapter || r.to_chapter;
    const endVerse = r.to_end_verse || r.to_verse;
    if (endChapter !== r.to_chapter || endVerse !== r.to_verse) entry.push(endChapter, endVerse);
    list.push(entry);
  });
  db.close();
  // "s": { capítulo: { versículo: pontuação } }
  score.forEach((value, key) => {
    const [order, chapter, verse] = key.split('|').map(Number);
    const id = byOrder.get(order);
    if (!id || value < 1) return;
    const book = books.get(id) || books.set(id, {}).get(id);
    const s = book.s || (book.s = {});
    (s[chapter] || (s[chapter] = {}))[verse] = Math.round(value);
  });
  let bytes = 0;
  books.forEach((data, id) => {
    const json = JSON.stringify(data);
    bytes += json.length;
    fs.writeFileSync(path.join(dir, `${id}.json`), json);
  });
  return `${rows.length} referências, ${books.size} livros, ${(bytes / 1048576).toFixed(1)} MB`;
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
  console.log(`Alertas: ${buildAlerts()}`);
  console.log(`Referências cruzadas: ${buildCrossrefs()}`);
}

main();
