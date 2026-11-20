// scripts/build-commentary.js - Comentários verso a verso embutidos no QuickWord
//
// Gera src/shared/data/quickword-commentaries.json, que o leitor mostra no painel lateral
// e o editor abre como documento (para ouvir). Aceita dois tipos de entrada:
//
//  • Uma pasta com capNN.md (a fonte preferida). Cada ficheiro tem um título "# ...",
//    um parágrafo de apresentação (passa a ser a nota de fontes do capítulo) e uma secção
//    "## Livro C:V" por versículo. O texto pode ter *itálico* e **negrito**.
//  • Um estudo temático exportado (.qwshare, tipo "theme"), com uma referência de um só
//    versículo por nota. O último parágrafo "Fonte do capítulo: ..." passa a fonte.
//
// Uso: node scripts/build-commentary.js "COMENTÁRIO/EDIÇÃO REVISADA" "COMENTÁRIO/EDIÇÃO CONSOLIDADA"
// Um livro já existente no JSON é substituído; os restantes ficam como estão.

const fs = require('fs');
const path = require('path');
const BOOKS = require('../src/shared/data/book-catalog');

const OUT = path.join(__dirname, '..', 'src', 'shared', 'data', 'quickword-commentaries.json');
const SOURCE_MARK = '\n\nFonte do capítulo: ';

function findBook(name, origin) {
  const book = BOOKS.find((b) => [b.pt, b.en, b.es].includes(name));
  if (!book) throw new Error(`${origin}: livro desconhecido "${name}"`);
  return book;
}

/** Parágrafos separados por uma linha em branco, sem espaços a mais */
function tidy(text) {
  return String(text || '').replace(/\r\n?/g, '\n').split(/\n\s*\n/)
    .map((part) => part.replace(/\s*\n\s*/g, ' ').trim()).filter(Boolean).join('\n\n');
}

function convertShare(file) {
  const payload = JSON.parse(fs.readFileSync(file, 'utf8'));
  if (payload.format !== 'quickword-share' || payload.kind !== 'theme') throw new Error(`${file}: não é um tema .qwshare`);
  const chapters = {};
  let bookId = null;
  payload.data.refs.forEach(({ ref, note }) => {
    const match = /^(.+?)\s+(\d+):(\d+)$/.exec(String(ref).trim());
    if (!match) throw new Error(`${file}: referência não suportada "${ref}"`);
    const book = findBook(match[1], file);
    if (bookId && bookId !== book.id) throw new Error(`${file}: mais de um livro no mesmo ficheiro`);
    bookId = book.id;
    let text = String(note || '').trim();
    let source = '';
    const cut = text.lastIndexOf(SOURCE_MARK);
    if (cut >= 0) {
      source = text.slice(cut + SOURCE_MARK.length).trim();
      text = text.slice(0, cut).trim();
    }
    if (!text) return;
    const chapter = chapters[match[2]] || (chapters[match[2]] = { source: '', verses: {} });
    if (source && !chapter.source) chapter.source = source;
    chapter.verses[match[3]] = tidy(text);
  });
  if (!bookId) throw new Error(`${file}: sem referências`);
  return { book: bookId, name: payload.data.name || '', description: payload.data.description || '', chapters };
}

/** Um capNN.md: { bookId, chapter, source, verses } */
function parseChapterMarkdown(file) {
  const text = fs.readFileSync(file, 'utf8').replace(/^﻿/, '').replace(/\r\n?/g, '\n');
  const parts = text.split(/^## +(.+?) *$/m);
  const intro = tidy(parts[0].replace(/^# .*$/m, ''));
  const verses = {};
  let bookId = null;
  let chapter = null;
  for (let i = 1; i < parts.length; i += 2) {
    const match = /^(.+?)\s+(\d+):(\d+)$/.exec(parts[i].trim());
    if (!match) throw new Error(`${file}: título não suportado "## ${parts[i]}"`);
    const book = findBook(match[1], file);
    if ((bookId && bookId !== book.id) || (chapter && chapter !== match[2])) throw new Error(`${file}: mais de um capítulo no mesmo ficheiro`);
    bookId = book.id;
    chapter = match[2];
    const body = tidy(parts[i + 1]);
    if (verses[match[3]]) throw new Error(`${file}: versículo repetido "${parts[i]}"`);
    if (body) verses[match[3]] = body;
  }
  if (!bookId) throw new Error(`${file}: sem versículos`);
  return { bookId, chapter, source: intro, verses };
}

function convertFolder(dir) {
  const files = fs.readdirSync(dir).filter((name) => /^cap\d+\.md$/i.test(name)).sort();
  if (!files.length) throw new Error(`${dir}: sem ficheiros capNN.md`);
  const chapters = {};
  let bookId = null;
  files.forEach((name) => {
    const parsed = parseChapterMarkdown(path.join(dir, name));
    if (bookId && bookId !== parsed.bookId) throw new Error(`${dir}: mais de um livro na mesma pasta`);
    bookId = parsed.bookId;
    chapters[parsed.chapter] = { source: parsed.source, verses: parsed.verses };
  });
  const book = BOOKS.find((b) => b.id === bookId);
  return { book: bookId, name: `${book.pt} — Comentário verso a verso`, description: '', chapters };
}

const inputs = process.argv.slice(2);
if (!inputs.length) {
  console.error('Uso: node scripts/build-commentary.js <pasta com capNN.md | ficheiro.qwshare> [...]');
  process.exit(1);
}

const current = fs.existsSync(OUT) ? JSON.parse(fs.readFileSync(OUT, 'utf8')).commentaries || [] : [];
const byBook = new Map(current.map((item) => [item.book, item]));
inputs.forEach((input) => {
  const item = fs.statSync(input).isDirectory() ? convertFolder(input) : convertShare(input);
  byBook.set(item.book, item);
  const verses = Object.values(item.chapters).reduce((sum, c) => sum + Object.keys(c.verses).length, 0);
  console.log(`${item.book}: ${Object.keys(item.chapters).length} capítulos, ${verses} versículos`);
});
fs.writeFileSync(OUT, `${JSON.stringify({ version: new Date().toISOString(), commentaries: [...byBook.values()] }, null, 1)}\n`, 'utf8');
console.log(`Gravado: ${OUT}`);
