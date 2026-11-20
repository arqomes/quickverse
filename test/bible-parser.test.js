// Testes do parser de referências (node --test). Cada linha: texto -> livro, capítulo, versículos.
const test = require('node:test');
const assert = require('node:assert');
const { parseReference, parseDetachedReference, normalizeBookName, formatReference } = require('../src/shared/utils/bible-parser');
const BOOKS = require('../src/shared/data/book-catalog');

/** "João 3:16-18,20" -> forma curta para comparar */
function short(text) {
  const r = parseReference(text);
  if (!r) return null;
  const verses = r.segments.map((s) => (s.start === s.end ? `${s.start}` : `${s.start}-${s.end}`)).join(',');
  return `${r.book} ${r.chapter}${verses ? ':' + verses : ''}`;
}

function table(name, cases) {
  test(name, () => {
    cases.forEach(([input, expected]) => assert.strictEqual(short(input), expected, `"${input}"`));
  });
}

table('nome completo, sem acento, maiúsculas e espaços a mais', [
  ['João 3:16', 'João 3:16'],
  ['joao 3:16', 'João 3:16'],
  ['JOÃO 3:16', 'João 3:16'],
  ['  joão   3 : 16  ', 'João 3:16'],
  ['Êxodo 20', 'Êxodo 20'],
  ['Romanos8:28', 'Romanos 8:28'],
  ['Gn1:1', 'Gênesis 1:1']
]);

table('separadores entre capítulo e versículo', [
  ['Jo 3:16', 'João 3:16'],
  ['Jo 3.16', 'João 3:16'],
  ['Mateus 5, 3', 'Mateus 5:3']
]);

table('João, Jó e Jonas não se confundem', [
  ['Jo 3:16', 'João 3:16'],
  ['jo 3', 'João 3'],
  ['Jó 3:16', 'Jó 3:16'],
  ['John 3:16', 'João 3:16'],
  ['Juan 3:16', 'João 3:16'],
  ['Jn 2:9', 'Jonas 2:9']
]);

table('livros numerados: algarismo, ordinal, por extenso e romano', [
  ['1 Jo 3:16-18', '1 João 3:16-18'],
  ['1Jo 3:16', '1 João 3:16'],
  ['1ª João 2:1', '1 João 2:1'],
  ['Primeira João 2:1', '1 João 2:1'],
  ['I João 2:1', '1 João 2:1'],
  ['II Cor 5:17', '2 Coríntios 5:17'],
  ['IICor 5:17', '2 Coríntios 5:17'],
  ['2Co 5.17', '2 Coríntios 5:17'],
  ['1 Ts 5:17', '1 Tessalonicenses 5:17'],
  ['2 Tm 3:16', '2 Timóteo 3:16'],
  ['2Pe 3:9', '2 Pedro 3:9']
]);

table('"Isa" é Isaías, não "I Sa" (1 Samuel)', [
  ['Isa 53:5', 'Isaías 53:5'],
  ['Is 53:5', 'Isaías 53:5'],
  ['1Sa 3:10', '1 Samuel 3:10'],
  ['I Sa 3:10', '1 Samuel 3:10']
]);

table('intervalos e listas de versículos', [
  ['Sl 23', 'Salmos 23'],
  ['Salmos 23:1-3,6', 'Salmos 23:1-3,6'],
  ['Gn 1:1–3', 'Gênesis 1:1-3'],          // travessão
  ['Gn 1:1,3,5-7', 'Gênesis 1:1,3,5-7'],
  ['Gn 1:1;3', 'Gênesis 1:1,3'],
  ['Gn 1:3,1', 'Gênesis 1:1,3'],          // fica por ordem
  ['Gn 1:1-3,2-5', 'Gênesis 1:1-5'],      // intervalos sobrepostos juntam-se
  ['Gn 1:1,2,3', 'Gênesis 1:1-3'],        // versículos seguidos juntam-se
  ['Mt 5:3-12', 'Mateus 5:3-12']
]);

table('livros de um só capítulo: o número é o versículo', [
  ['Judas 3', 'Judas 1:3'],
  ['Jd 1:3', 'Judas 1:3'],
  ['Fm 10', 'Filemom 1:10'],
  ['Obadias 4', 'Obadias 1:4'],
  ['2 João 5', '2 João 1:5'],
  ['3 Jo 4', '3 João 1:4'],
  ['Filemom 1', 'Filemom 1']               // "1" continua a ser o capítulo inteiro
]);

table('nomes alternativos, inglês e espanhol', [
  ['Cantares 2:1', 'Cânticos 2:1'],
  ['Ct 2:1', 'Cânticos 2:1'],
  ['Ps 23:1', 'Salmos 23:1'],
  ['Rev 1:1', 'Apocalipse 1:1'],
  ['Ap 22:21', 'Apocalipse 22:21']
]);

table('abreviaturas comuns em português', [
  ['Gn 1:1', 'Gênesis 1:1'], ['Ex 20:3', 'Êxodo 20:3'], ['Nm 6:24', 'Números 6:24'], ['Dt 6:4', 'Deuteronômio 6:4'],
  ['Jz 6:12', 'Juízes 6:12'], ['Rt 1:16', 'Rute 1:16'], ['Ne 8:10', 'Neemias 8:10'], ['Et 4:14', 'Ester 4:14'],
  ['Sl 119:105', 'Salmos 119:105'], ['Pv 3:5', 'Provérbios 3:5'], ['Ec 3:1', 'Eclesiastes 3:1'],
  ['Is 40:31', 'Isaías 40:31'], ['Jr 29:11', 'Jeremias 29:11'], ['Lm 3:22', 'Lamentações 3:22'],
  ['Ez 36:26', 'Ezequiel 36:26'], ['Dn 2:44', 'Daniel 2:44'], ['Os 6:6', 'Oséias 6:6'], ['Jl 2:28', 'Joel 2:28'],
  ['Am 3:7', 'Amós 3:7'], ['Mq 6:8', 'Miquéias 6:8'], ['Na 1:7', 'Naum 1:7'], ['Hc 2:4', 'Habacuque 2:4'],
  ['Sf 3:17', 'Sofonias 3:17'], ['Ag 2:9', 'Ageu 2:9'], ['Zc 4:6', 'Zacarias 4:6'], ['Ml 3:10', 'Malaquias 3:10'],
  ['Mt 5:3', 'Mateus 5:3'], ['Mc 16:15', 'Marcos 16:15'], ['Lc 2:11', 'Lucas 2:11'], ['At 2:38', 'Atos 2:38'],
  ['Rm 8:28', 'Romanos 8:28'], ['Gl 5:22', 'Gálatas 5:22'], ['Ef 2:8', 'Efésios 2:8'], ['Fp 4:13', 'Filipenses 4:13'],
  ['Cl 3:23', 'Colossenses 3:23'], ['Tt 2:11', 'Tito 2:11'], ['Hb 11:1', 'Hebreus 11:1'], ['Tg 1:5', 'Tiago 1:5'],
  ['1 Pe 5:7', '1 Pedro 5:7']
]);

table('o que não é referência devolve null', [
  ['', null],
  ['3:16', null],
  ['João', null],
  ['João abc', null],
  ['Xyz 1:1', null]
]);

test('entradas que não são texto devolvem null', () => {
  [null, undefined, 42, {}].forEach((value) => assert.strictEqual(parseReference(value), null));
});

test('tipo da referência', () => {
  assert.strictEqual(parseReference('Sl 23').type, 'chapter');
  assert.strictEqual(parseReference('Sl 23:1').type, 'verse');
  assert.strictEqual(parseReference('Sl 23:1-3').type, 'range');
  assert.strictEqual(parseReference('Sl 23:1-3,6').type, 'multi');
});

test('formatReference mantém o nome como foi escrito', () => {
  assert.strictEqual(formatReference(parseReference('jo 3.16-18')), 'jo 3:16-18');
  assert.strictEqual(formatReference(parseReference('Sl 23')), 'Sl 23');
  assert.strictEqual(formatReference(null), '');
});

test('todos os 66 livros: nome em pt, en, es e cada abreviatura do catálogo', () => {
  assert.strictEqual(BOOKS.length, 66);
  BOOKS.forEach((book) => {
    [book.pt, book.en, book.es].filter(Boolean).forEach((name) => {
      assert.strictEqual(normalizeBookName(name), book.pt, `nome "${name}"`);
      assert.strictEqual(parseReference(`${name} 1:1`)?.book, book.pt, `referência "${name} 1:1"`);
    });
  });
});

test('abreviaturas do catálogo não apontam para dois livros', () => {
  const owner = new Map();
  const clashes = [];
  BOOKS.forEach((book) => (book.abbr || []).forEach((abbr) => {
    const resolved = normalizeBookName(abbr);
    if (resolved !== book.pt) clashes.push(`${abbr}: catálogo diz ${book.pt}, parser diz ${resolved}`);
    owner.set(abbr, book.pt);
  }));
  // "jo" é tratado à parte (João por omissão, Jó com acento)
  assert.deepStrictEqual(clashes.filter((line) => !line.startsWith('jo:')), []);
});

test('referência solta (só capítulo e versículos)', () => {
  assert.deepStrictEqual(parseDetachedReference('3:16'), { chapter: 3, segments: [{ start: 16, end: 16 }] });
  assert.deepStrictEqual(parseDetachedReference('3'), { chapter: 3, segments: [] });
  assert.deepStrictEqual(parseDetachedReference('3.16-18'), { chapter: 3, segments: [{ start: 16, end: 18 }] });
  assert.strictEqual(parseDetachedReference('3:abc'), null);
  assert.strictEqual(parseDetachedReference('abc'), null);
});
