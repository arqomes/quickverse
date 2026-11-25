// Localizar e substituir: a expressão da procura (a parte que não precisa de DOM)
const test = require('node:test');
const assert = require('node:assert/strict');
const { buildPattern, findInText } = require('../src/shared/utils/text-find');

const count = (text, query, options) => findInText(text, buildPattern(query, options)).length;
const TEXT = 'A graça basta. Desgraça, GRAÇA; a.b (1+1)';

test('procura sem diferenciar maiúsculas, em qualquer parte da palavra', () => {
  assert.equal(count(TEXT, 'graça'), 3);
});

test('palavra inteira não apanha "Desgraça"', () => {
  assert.equal(count(TEXT, 'graça', { wholeWord: true }), 2);
});

test('diferenciar maiúsculas', () => {
  assert.equal(count(TEXT, 'graça', { matchCase: true }), 2);
  assert.equal(count(TEXT, 'GRAÇA', { matchCase: true }), 1);
});

test('caracteres especiais são literais', () => {
  assert.equal(count(TEXT, '.'), 2);
  assert.equal(count(TEXT, 'a.b'), 1);
  assert.equal(count(TEXT, '(1+1)'), 1);
});

test('o espaço da procura também apanha o espaço fixo', () => {
  assert.equal(count(TEXT, 'graça basta'), 1);
});

test('procura vazia não encontra nada', () => {
  assert.equal(buildPattern(''), null);
  assert.equal(count(TEXT, ''), 0);
});

test('devolve as posições de cada ocorrência', () => {
  assert.deepEqual(findInText('ab ab', buildPattern('ab')), [{ start: 0, end: 2 }, { start: 3, end: 5 }]);
});
