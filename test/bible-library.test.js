// Pesquisa do QuickWord (em memória) sobre a base real da Almeida 1911.
require('./helpers/electron-stub');
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const BibleLibrary = require('../src/database/bible-library');

const VERSION = 'ALM1911';
const skip = fs.existsSync(path.join(__dirname, '..', 'database', `${VERSION}.sqlite`)) ? false : 'base da Almeida 1911 não existe';
const library = new BibleLibrary();
const search = (query, options = {}) => library.search(VERSION, { query, ...options });
const sum = (byBook) => Object.values(byBook).reduce((a, b) => a + b, 0);

test('carrega os 66 livros', { skip }, async () => {
  assert.strictEqual((await library.getAvailableBooks(VERSION)).length, 66);
  assert.strictEqual(await library.getChapterCount(VERSION, 'salmos'), 150);
  assert.strictEqual((await library.getChapter(VERSION, 'joao', 3)).length, 36);
});

test('não distingue acentos nem maiúsculas', { skip }, async () => {
  const a = await search('coracao');
  const b = await search('CORAÇÃO');
  assert.ok(a.total > 100);
  assert.strictEqual(a.total, b.total);
});

test('lista cortada no limite, mas total e contagem por livro são completos', { skip }, async () => {
  const r = await search('Deus');
  assert.strictEqual(r.results.length, 500);
  assert.ok(r.total > 3000);
  assert.strictEqual(sum(r.byBook), r.total);
  assert.ok(Object.keys(r.byBook).length > 50);
  assert.ok(r.byBook.apocalipse > 0, 'Apocalipse fica fora dos primeiros 500, mas tem de estar na contagem');
});

test('pedir um livro devolve todas as ocorrências desse livro', { skip }, async () => {
  const all = await search('Deus');
  const book = await search('Deus', { scope: 'apocalipse' });
  assert.strictEqual(book.total, all.byBook.apocalipse);
  assert.strictEqual(book.results.length, book.total);
  assert.ok(book.results.every((item) => item.bookId === 'apocalipse'));
});

test('resultados pela ordem da Bíblia', { skip }, async () => {
  const r = await search('arca');
  assert.strictEqual(r.results[0].bookId, 'genesis');
  assert.deepStrictEqual(Object.keys(r.byBook).slice(0, 2), ['genesis', 'exodo']);
});

test('modos: todas as palavras, qualquer palavra, expressão exata', { skip }, async () => {
  const all = await search('amou mundo');
  const any = await search('amou mundo', { mode: 'any' });
  const phrase = await search('amou o mundo', { mode: 'phrase' });
  assert.ok(any.total > all.total && all.total >= phrase.total && phrase.total >= 1);
  assert.ok(phrase.results.some((item) => item.bookId === 'joao' && item.chapter === 3 && item.verse === 16));
});

test('palavra inteira: "fe" não apanha "feito"', { skip }, async () => {
  const loose = await search('fe');
  const whole = await search('fe', { wholeWord: true });
  assert.ok(whole.total > 0 && whole.total < loose.total);
});

test('âmbito: Antigo e Novo Testamento somam o total', { skip }, async () => {
  const [all, ot, nt] = await Promise.all([search('graca'), search('graca', { scope: 'ot' }), search('graca', { scope: 'nt' })]);
  assert.strictEqual(ot.total + nt.total, all.total);
});

test('consulta curta demais não devolve nada', { skip }, async () => {
  assert.deepStrictEqual(await search('a'), { total: 0, results: [], terms: [], byBook: {} });
});
