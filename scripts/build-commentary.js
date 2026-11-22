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
//
// Traduções: "--lang en <pasta>" (ou es) lê uma pasta de capNN.md já traduzidos e guarda-os
// em translations.en do livro (o texto em português continua a ser a base e a reserva).
// As entradas a seguir a "--lang xx" são todas dessa língua; "--lang pt" volta ao português.
// Uso: node scripts/build-commentary.js --lang en "COMENTÁRIO/TRADUÇÕES/en/daniel" --lang es "COMENTÁRIO/TRADUÇÕES/es/daniel"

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

const COMMENTARY_NAME = { pt: 'Comentário verso a verso', en: 'Verse-by-verse commentary', es: 'Comentario versículo a versículo' };

function convertFolder(dir, lang = 'pt') {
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
  return { book: bookId, name: `${book[lang]} — ${COMMENTARY_NAME[lang]}`, description: '', chapters };
}

const args = process.argv.slice(2);
const inputs = [];
for (let i = 0, lang = 'pt'; i < args.length; i += 1) {
  if (args[i] === '--lang') {
    lang = args[i += 1];
    if (!COMMENTARY_NAME[lang]) { console.error(`Língua desconhecida: ${lang} (use pt, en ou es)`); process.exit(1); }
  } else inputs.push({ input: args[i], lang });
}
if (!inputs.length) {
  console.error('Uso: node scripts/build-commentary.js <pasta com capNN.md | ficheiro.qwshare> [...]');
  process.exit(1);
}

const current = fs.existsSync(OUT) ? JSON.parse(fs.readFileSync(OUT, 'utf8')).commentaries || [] : [];
const byBook = new Map(current.map((item) => [item.book, item]));
inputs.forEach(({ input, lang }) => {
  const item = fs.statSync(input).isDirectory() ? convertFolder(input, lang) : convertShare(input);
  const base = byBook.get(item.book);
  if (lang === 'pt') {
    // Voltar a gerar o português não apaga as traduções já feitas
    if (base?.translations) item.translations = base.translations;
    byBook.set(item.book, item);
  } else {
    if (!base) throw new Error(`${input}: ainda não há comentário em português de "${item.book}"`);
    // Só entra o que existe em português (mesmos capítulos e versículos)
    Object.entries(item.chapters).forEach(([chapter, data]) => {
      const original = base.chapters[chapter];
      if (!original) throw new Error(`${input}: capítulo ${chapter} não existe em português`);
      const extra = Object.keys(data.verses).filter((verse) => !original.verses[verse]);
      const missing = Object.keys(original.verses).filter((verse) => !data.verses[verse]);
      if (extra.length) throw new Error(`${input}: capítulo ${chapter}, versículos a mais: ${extra.join(', ')}`);
      if (missing.length) console.warn(`  aviso (${lang}) ${item.book} ${chapter}: sem tradução dos versículos ${missing.join(', ')}`);
    });
    base.translations = { ...(base.translations || {}), [lang]: { name: item.name, chapters: item.chapters } };
  }
  const verses = Object.values(item.chapters).reduce((sum, c) => sum + Object.keys(c.verses).length, 0);
  console.log(`${item.book} (${lang}): ${Object.keys(item.chapters).length} capítulos, ${verses} versículos`);
});
fs.writeFileSync(OUT, `${JSON.stringify({ version: new Date().toISOString(), commentaries: [...byBook.values()] }, null, 1)}\n`, 'utf8');
console.log(`Gravado: ${OUT}`);
