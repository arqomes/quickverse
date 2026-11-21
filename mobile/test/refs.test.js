// Testes das referências (o código do app é ESM e é empacotado com esbuild para o teste)

const test = require('node:test');
const assert = require('node:assert');
const path = require('path');
const esbuild = require('esbuild');

const { outputFiles } = esbuild.buildSync({
  entryPoints: [path.join(__dirname, '..', 'src', 'core', 'refs.js')],
  bundle: true, format: 'cjs', platform: 'node', write: false
});
const mod = { exports: {} };
new Function('module', 'exports', 'require', outputFiles[0].text)(mod, mod.exports, require);
const { parse, label, compactVerses } = mod.exports;

test('"jo 3 16" (sem dois-pontos) vira João 3:16', () => {
  const ref = parse('jo 3 16');
  assert.strictEqual(ref.bookId, 'joao');
  assert.strictEqual(ref.chapter, 3);
  assert.deepStrictEqual(ref.verses, [16]);
});

test('livro com número e intervalo com espaço', () => {
  const ref = parse('1 jo 1 9-10');
  assert.strictEqual(ref.bookId, '1-joao');
  assert.deepStrictEqual(ref.verses, [9, 10]);
});

test('formas normais continuam a funcionar', () => {
  assert.deepStrictEqual(parse('Rm 8:28-30').verses, [28, 29, 30]);
  assert.strictEqual(parse('gn 1').chapter, 1);
  assert.deepStrictEqual(parse('gn 1').verses, []);
  assert.strictEqual(parse('Jo 3.16').chapter, 3);
  assert.strictEqual(parse('Sl 23').bookId, 'salmos');
});

test('texto que não é referência', () => {
  assert.strictEqual(parse('graça e paz'), null);
  assert.strictEqual(parse(''), null);
});

test('rótulo no formato do desktop', () => {
  assert.strictEqual(compactVerses([20, 16, 17, 18]), '16-18,20');
  assert.strictEqual(label('joao', 3, [16, 17]), 'João 3:16-17');
  assert.strictEqual(label('daniel', 1), 'Daniel 1');
});

test('acha várias referências num texto livre (consulta de fora)', () => {
  const { findReferences } = mod.exports;
  const found = findReferences('Como diz Jo 3:16 e também Rm 8:28; 12:1-2, além de 1 Coríntios 13:4-7 e o Salmo 23.');
  assert.deepStrictEqual(found.map((r) => label(r.bookId, r.chapter, r.verses)), [
    'João 3:16', 'Romanos 8:28', 'Romanos 12:1-2', '1 Coríntios 13:4-7', 'Salmos 23'
  ]);
});

test('não confunde palavras comuns com livros', () => {
  const { findReferences } = mod.exports;
  assert.deepStrictEqual(findReferences('os 3 discípulos foram em 2 barcos às 10:30').map((r) => r.bookId), []);
  assert.deepStrictEqual(findReferences('capítulo 21 Romanos 3:23').map((r) => label(r.bookId, r.chapter, r.verses)), ['Romanos 3:23']);
});
