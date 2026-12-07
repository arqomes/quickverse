// Referências cruzadas do utilizador: leitura do texto digitado, gravação e junção de cópias
const test = require('node:test');
const assert = require('node:assert/strict');
const UserXrefs = require('../src/shared/utils/user-xrefs');
const { parseReference } = require('../src/shared/utils/bible-parser');
const BOOKS = require('../src/shared/data/book-catalog');

const BY_PT = new Map(BOOKS.map((book) => [book.pt, book]));
const parseOne = (text) => {
  const parsed = parseReference(text);
  const book = parsed && BY_PT.get(parsed.book);
  return book ? { bookId: book.id, chapter: parsed.chapter, segments: parsed.segments } : null;
};

test('várias referências separadas por ";", quebra de linha ou vírgula antes de um livro', () => {
  const { items, invalid } = UserXrefs.parseList('Rm 5:8; Is 53:5-6, 1Jo 4:9\nSl 23; xpto 3', parseOne);
  assert.deepEqual(items.map((x) => [x.bookId, x.chapter, x.verse, x.endVerse]), [
    ['romanos', 5, 8, 8],
    ['isaias', 53, 5, 6],
    ['1-joao', 4, 9, 9],
    ['salmos', 23, null, null]
  ]);
  assert.deepEqual(invalid, ['xpto 3']);
});

test('a vírgula entre versículos não separa referências', () => {
  const { items } = UserXrefs.parseList('Rm 5:1-3,8', parseOne);
  assert.deepEqual(items.map((x) => [x.verse, x.endVerse]), [[1, 3], [8, 8]]);
});

test('não repete a mesma passagem nem aceita o próprio versículo', () => {
  const data = {};
  const rm = { bookId: 'romanos', chapter: 5, verse: 8, endChapter: 5, endVerse: 8 };
  assert.equal(UserXrefs.add(data, 'joao', 3, 16, [rm, rm, { bookId: 'joao', chapter: 3, verse: 16, endChapter: 3, endVerse: 16 }]), 1);
  const chapter = UserXrefs.ofChapter(data, 'joao', 3);
  assert.equal(chapter[16].length, 1);
  assert.equal(chapter[16][0].user, true);
  UserXrefs.remove(data, 'joao', 3, 16, chapter[16][0].id);
  assert.deepEqual(data, {});
});

test('juntar cópias ignora chaves e itens inválidos e não duplica', () => {
  const data = {};
  const incoming = {
    'joao|3|16': [{ id: 'a', bookId: 'romanos', chapter: 5, verse: 8, endVerse: 8 }, { bookId: 'x', chapter: 0 }],
    'lixo': [{ id: 'b', bookId: 'romanos', chapter: 1, verse: 1 }]
  };
  assert.equal(UserXrefs.merge(data, incoming), 1);
  assert.equal(UserXrefs.merge(data, incoming), 0);
  assert.deepEqual(Object.keys(data), ['joao|3|16']);
});
