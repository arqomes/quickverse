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

test('número colado ao livro e outras formas que o desktop aceita', () => {
  const { findReferences } = mod.exports;
  const one = (text) => findReferences(text).map((r) => label(r.bookId, r.chapter, r.verses)).join(' | ');
  // Tudo o que o parser do desktop entende sozinho, a consulta de fora também tem de achar
  ['2Co 13:13', '2 Co 13:13', '2Co13:13', 'IICo 13:13', 'II Co 13.13', '2ª Co 13:13', '2 Cor. 13:13', '2Corintios 13:13',
    '1º Reis 5:1', 'Primeira Coríntios 13:4', '1Jo 1:9', '3Jo 4', 'Jd 3', 'Jo 3,16', 'Jo 3:16,18', 'Jo 3.16-18', 'Sl 23',
    'Ap. 12:17', 'Mt 5:3–12', 'I Pe 5:7', '1Pe5.7', 'Isaías 53:5', 'Is 53:5', '2Tm 3:16', 'Lc 1:1-4,10', '1Tes 5:17'
  ].forEach((text) => {
    const expected = parse(text);
    assert.ok(expected, text);
    assert.strictEqual(one(text), label(expected.bookId, expected.chapter, expected.verses), text);
  });
  assert.strictEqual(one('2Co.13:13'), '2 Coríntios 13:13');
  assert.strictEqual(one('2a Co 13:13'), '2 Coríntios 13:13');
  assert.strictEqual(one('Jo 3:16b-17a'), 'João 3:16-17');
  assert.strictEqual(one('Atos dos Apóstolos 2:38'), 'Atos 2:38');
  assert.strictEqual(one('Jo 3:16, 4:1'), 'João 3:16 | João 4:1');
  assert.strictEqual(one('A graça do Senhor (2Co 13:13) e também 1Jo 4:8, 2Tm 3:16-17; Ap 14:6-12.'),
    '2 Coríntios 13:13 | 1 João 4:8 | 2 Timóteo 3:16-17 | Apocalipse 14:6-12');
  assert.strictEqual(one('Leia Sl 23. 1 Pe 5:7 também ajuda.'), 'Salmos 23 | 1 Pedro 5:7');
});

test('números soltos não viram referências', () => {
  const { findReferences } = mod.exports;
  ['no dia 3 de maio de 2024 às 14.30', 'Na 2 fila, se 3 forem, as 4 saem', 'tenho 2 Corolla 2015 e 1 casa 3',
    'versão 2.1 do app', 'preço 3,50 e 2,99', 'em 2 semanas 3 dias', 'os 3', 'em 2', 'Mais 15 pessoas, total 120'
  ].forEach((text) => assert.deepStrictEqual(findReferences(text), [], text));
});

test('ligações no texto: posições certas e o texto original intacto', () => {
  const { linkReferences } = mod.exports;
  const text = 'Leia Jo 3:16 e Rm 8:28; 12:1–2. Também Salmo 23, e os 3 discípulos.';
  const parts = linkReferences(text);
  assert.strictEqual(parts.map((p) => p.text).join(''), text);
  const links = parts.filter((p) => p.ref);
  assert.deepStrictEqual(links.map((p) => p.text), ['Jo 3:16', 'Rm 8:28', '12:1–2', 'Salmo 23']);
  assert.deepStrictEqual(links.map((p) => label(p.ref.bookId, p.ref.chapter, p.ref.verses)), ['João 3:16', 'Romanos 8:28', 'Romanos 12:1-2', 'Salmos 23']);
  assert.deepStrictEqual(linkReferences('sem referências aqui'), [{ text: 'sem referências aqui' }]);
});

test('passagem de um capítulo ao seguinte ("2:13 – 3:17") abre no primeiro versículo', () => {
  const { linkReferences, findReferences } = mod.exports;
  const links = linkReferences('Em 2 Tessalonicenses 2:13 – 3:17 há quatro perícopes.').filter((p) => p.ref);
  assert.deepStrictEqual(links.map((p) => p.text), ['2 Tessalonicenses 2:13 – 3:17']);
  assert.strictEqual(label(links[0].ref.bookId, links[0].ref.chapter, links[0].ref.verses), '2 Tessalonicenses 2:13');
  assert.deepStrictEqual(findReferences('Leia Jo 3:16-4:2').map((r) => label(r.bookId, r.chapter, r.verses)), ['João 3:16']);
});
