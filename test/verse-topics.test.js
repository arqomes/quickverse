// Assuntos dos versículos: a classificação gerada e as consultas sobre ela
const test = require('node:test');
const assert = require('node:assert/strict');
const VerseTopics = require('../src/shared/utils/verse-topics');
const DATA = require('../src/shared/data/verse-topics.json');
const BOOKS = require('../src/shared/data/book-catalog');
const { parseRefs, compact } = require('../scripts/build-verse-topics');

const index = VerseTopics.create(DATA);

test('10 temas gerais e as 28 crenças, cada um com cor da paleta e nome nas três línguas', () => {
  assert.equal(index.topics.filter((t) => t.group === 'tema').length, 10);
  assert.deepEqual(index.topics.filter((t) => t.group === 'crenca').map((t) => t.number), Array.from({ length: 28 }, (_, i) => i + 1));
  index.topics.forEach((topic) => {
    assert.ok(VerseTopics.HIGHLIGHT_COLORS.includes(topic.color), topic.id);
    ['pt', 'en', 'es'].forEach((lang) => assert.ok(topic.name[lang], `${topic.id} ${lang}`));
    assert.ok(topic.count > 0, topic.id);
  });
});

test('todos os livros citados existem no catálogo', () => {
  const ids = new Set(BOOKS.map((book) => book.id));
  DATA.topics.forEach((topic) => Object.keys(topic.verses).forEach((bookId) => assert.ok(ids.has(bookId), `${topic.id}: ${bookId}`)));
});

test('assuntos de um versículo', () => {
  assert.deepEqual(index.ofVerse('salmos', 23, 1), ['promessa']);
  assert.ok(index.ofVerse('exodo', 20, 8).includes('crenca-20'));
  assert.ok(index.ofVerse('joao', 3, 16).includes('amor'));
  assert.deepEqual(index.ofVerse('joao', 1, 6), []);
});

test('passagens de um assunto vêm em intervalos, na ordem da Bíblia', () => {
  const passages = index.passages('crenca-20');
  assert.deepEqual(passages[0], { bookId: 'genesis', chapter: 2, from: 1, to: 3 });
  assert.equal(passages.reduce((sum, p) => sum + p.to - p.from + 1, 0), index.get('crenca-20').count);
});

test('cor do assunto: a escolhida, senão a sugerida', () => {
  assert.equal(index.colorOf('promessa'), 'yellow');
  assert.equal(index.colorOf('promessa', { promessa: 'gray' }), 'gray');
  assert.equal(index.colorOf('promessa', { promessa: 'cor-que-nao-existe' }), 'yellow');
  assert.deepEqual(index.cleanColors({ promessa: 'gray', amor: 'pink', outro: 'red', fe: 'nada' }), { promessa: 'gray' });
});

test('leitura das referências no estilo do documento oficial', () => {
  const sizes = { salmos: Object.assign(Array(150).fill(176), { 116: 2 }), '2-corintios': [24, 17, 18, 18, 21, 18, 16], judas: [25] };
  const keys = (text) => parseRefs(text, sizes, 'teste').map((v) => `${v.bookId} ${v.chapter}:${v.verse}`);
  assert.deepEqual(keys('Ps. 119:105; 30:5, 6'), ['salmos 119:105', 'salmos 30:5', 'salmos 30:6']);
  assert.deepEqual(keys('Ps. 117'), ['salmos 117:1', 'salmos 117:2']);
  assert.deepEqual(keys('2 Cor. 6:17-7:1'), ['2-corintios 6:17', '2-corintios 6:18', '2-corintios 7:1']);
  assert.deepEqual(keys('Jude 3, 14'), ['judas 1:3', 'judas 1:14']);
  assert.throws(() => keys('Ps. 117:3'));
  assert.equal(compact([16, 17, 18, 20]), '16-18,20');
});
