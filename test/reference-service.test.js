// Do texto copiado ao versículo mostrado: parser + consulta à base real (Almeida 1911).
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const sqlite3 = require('sqlite3');
const { parseReference } = require('../src/shared/utils/bible-parser');
const { resolveReference } = require('../src/shared/utils/reference-service');

const DB_FILE = path.join(__dirname, '..', 'database', 'ALM1911.sqlite');
const skip = fs.existsSync(DB_FILE) ? false : 'database/ALM1911.sqlite não existe';

let dbManager;
test.before(() => new Promise((resolve, reject) => {
  if (skip) return resolve();
  const db = new sqlite3.Database(DB_FILE, sqlite3.OPEN_READONLY, (err) => (err ? reject(err) : resolve()));
  dbManager = { db };
}));
test.after(() => new Promise((resolve) => (dbManager ? dbManager.db.close(() => resolve()) : resolve())));

const resolve = (text) => resolveReference(dbManager, parseReference(text));
/** Números dos versículos de um texto formatado ("<b>1</b>. …<br><br><b>2</b>. …") */
const numbers = (html) => [...html.matchAll(/<b>(\d+)<\/b>\. /g)].map((m) => m[1]);

test('um versículo', { skip }, async () => {
  const r = await resolve('João 3:16');
  assert.ok(r.ok);
  assert.strictEqual(r.isChapter, false);
  assert.strictEqual(r.reference, 'João 3:16');
  assert.match(r.text, /Deus amou o mundo/);
});

test('"Jo" é o evangelho de João, não 1 João nem Jó', { skip }, async () => {
  assert.match((await resolve('Jo 1:1')).text, /No princ[ií]pio era o Verbo/);
  assert.match((await resolve('1 Jo 4:8')).text, /Deus é amor|Deus é caridade/);
  assert.match((await resolve('Jó 1:1')).text, /Uz|Hus/);
});

test('intervalo e lista de versículos vêm numerados e por ordem', { skip }, async () => {
  const range = await resolve('Sl 23:1-3');
  assert.deepStrictEqual(numbers(range.text), ['1', '2', '3']);
  const multi = await resolve('Sl 23:1,4-5');
  assert.deepStrictEqual(numbers(multi.text), ['1', '4', '5']);
});

test('capítulo inteiro', { skip }, async () => {
  const r = await resolve('Sl 117');
  assert.ok(r.ok && r.isChapter);
  assert.deepStrictEqual(numbers(r.text), ['1', '2']);
});

test('livros de um só capítulo e nomes alternativos', { skip }, async () => {
  assert.ok((await resolve('Judas 3')).ok);
  assert.ok((await resolve('Fm 10')).ok);
  assert.ok((await resolve('Cantares 2:1')).ok);
  assert.ok((await resolve('2 Co 5:17')).ok);
});

test('todos os 66 livros abrem no capítulo 1, versículo 1', { skip }, async () => {
  const BOOKS = require('../src/shared/data/book-catalog');
  const missing = [];
  for (const book of BOOKS) {
    const r = await resolve(`${book.pt} 1:1`);
    if (!r.ok) missing.push(book.pt);
  }
  assert.deepStrictEqual(missing, []);
});

test('o que não existe devolve NOT_FOUND ou INVALID', { skip }, async () => {
  assert.deepStrictEqual(await resolve('João 99:1'), { ok: false, reason: 'NOT_FOUND' });
  assert.deepStrictEqual(await resolve('João 3:999'), { ok: false, reason: 'NOT_FOUND' });
  assert.deepStrictEqual(await resolveReference(dbManager, null), { ok: false, reason: 'INVALID' });
});
