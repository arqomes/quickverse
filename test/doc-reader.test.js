// Leitor de documentos do QuickWord: a biblioteca (doc-reader-store) e as referências no texto (ref-scan)

const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');

const { DocReaderStore } = require('../src/modules/quickword/doc-reader-store');
const RefScan = require('../src/shared/utils/ref-scan');
const { parseReference } = require('../src/shared/utils/bible-parser');
const BOOKS = require('../src/shared/data/book-catalog');

const BY_PT = new Map(BOOKS.map((b) => [b.pt, b]));
function parse(text) {
  const parsed = parseReference(text);
  if (!parsed?.book || !BY_PT.has(parsed.book)) return null;
  const verses = [];
  (parsed.segments || []).forEach((s) => { for (let v = s.start; v <= (s.end || s.start); v += 1) verses.push(v); });
  return { bookId: BY_PT.get(parsed.book).id, chapter: Number(parsed.chapter), verses };
}
const scanner = RefScan.create(parse);

test('referências num parágrafo: posições, continuações e capítulos seguidos', () => {
  const text = 'Veja Jo 3:16 e Rm 8:28; 12:1-2. Em 2 Tesalonicenses 2:13 – 3:17 e Actos 1:8.';
  const parts = scanner.linkReferences(text);
  assert.strictEqual(parts.map((p) => p.text).join(''), text);
  const links = parts.filter((p) => p.ref);
  assert.deepStrictEqual(links.map((p) => p.text), ['Jo 3:16', 'Rm 8:28', '12:1-2', '2 Tesalonicenses 2:13 – 3:17', 'Actos 1:8']);
  assert.deepStrictEqual(links.map((p) => `${p.ref.bookId} ${p.ref.chapter}:${p.ref.verses.join(',')}`),
    ['joao 3:16', 'romanos 8:28', 'romanos 12:1,2', '2-tessalonicenses 2:13', 'atos 1:8']);
  assert.strictEqual(scanner.findReferences('os 3 discípulos foram em 2 barcos às 10:30').length, 0);
});

test('biblioteca do leitor: guardar, reabrir no mesmo sítio e tirar da lista', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'qw-reader-'));
  try {
    const store = new DocReaderStore(dir);
    const link = (text) => scanner.linkReferences(text).filter((p) => p.ref).map(() => ({ s: 0, e: 1 }));
    const raw = { name: 'estudo.pdf', size: 1234, title: 'Estudo', kind: 'pdf', pages: 2, blocks: [
      { type: 'h', text: 'Título', page: 1 }, { type: 'p', text: '  Leia Jo 3:16  e Rm 8:28. ', page: 1 }, { type: 'p', text: '' }
    ] };
    const doc = store.save(raw, link);
    assert.strictEqual(doc.blocks, 2);
    assert.strictEqual(doc.refs, 2);
    assert.strictEqual(store.get(doc.id).blocks[1].text, 'Leia Jo 3:16 e Rm 8:28.');
    store.update(doc.id, { position: 1 });
    // O mesmo arquivo outra vez: o mesmo id e a mesma posição
    const again = new DocReaderStore(dir).save(raw, link);
    assert.strictEqual(again.id, doc.id);
    assert.strictEqual(again.position, 1);
    assert.strictEqual(store.update(doc.id, { position: 99 }).position, 1); // não passa do fim
    assert.ok(new DocReaderStore(dir).remove(doc.id));
    assert.strictEqual(new DocReaderStore(dir).list().length, 0);
    assert.strictEqual(fs.existsSync(path.join(dir, `${doc.id}.json`)), false);
    assert.throws(() => store.save({ name: 'vazio.txt', blocks: [{ text: ' ' }] }, link), { code: 'no-text' });
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('PDF: o tracinho mapeado para U+00AD não desaparece das referências', async () => {
  const { patchPdfWorker } = require('../src/shared/utils/pdf-worker-patch');
  const { pageLines } = require('../src/shared/utils/pdf-blocks');
  const worker = fs.readFileSync(require.resolve('pdfjs-dist/legacy/build/pdf.worker.mjs'), 'utf8');
  const patched = patchPdfWorker(worker);
  assert.ok(patched, 'o ajuste aplica-se ao pdf.js instalado');
  assert.ok(patched.includes(String.raw`((?!\\xad)\\p{Cf})$`));
  assert.strictEqual(patchPdfWorker('sem a regex'), null);
  const lines = pageLines([{ str: 'Leitura: João 14:27­29; Apocalipse 1:1­3.', transform: [10, 0, 0, 10, 0, 700], height: 10, hasEOL: true }]);
  assert.strictEqual(lines[0].text, 'Leitura: João 14:27-29; Apocalipse 1:1-3.');
  const refs = scanner.linkReferences(lines[0].text).filter((p) => p.ref).map((p) => p.ref.verses.join(','));
  assert.deepStrictEqual(refs, ['27,28,29', '1,2,3']);
});

test('voz: referências ditas por extenso e idioma do documento', () => {
  const SpeechText = require('../src/shared/utils/speech-text');
  const names = new Map(BOOKS.map((b) => [b.id, b.pt]));
  const said = (text) => {
    let at = 0;
    const spans = [];
    scanner.linkReferences(text).forEach((p) => { if (p.ref) spans.push({ s: at, e: at + p.text.length, bookId: p.ref.bookId }); at += p.text.length; });
    return SpeechText.spokenText(text, spans, { bookName: (id) => names.get(id) });
  };
  assert.strictEqual(said('Leia Jo 14:27-29; Ap 1:1.'), 'Leia João, capítulo 14, versículos 27 a 29; Apocalipse, capítulo 1, versículo 1.');
  assert.strictEqual(said('Daniel 12:4, 8-9 e o Salmo 23.'), 'Daniel, capítulo 12, versículos 4 e 8 a 9 e o Salmo, capítulo 23.');
  assert.strictEqual(said('Em 2026-11-24.'), 'Em 2026-11-24.');
  assert.strictEqual(SpeechText.guessLanguage('In the beginning God created the heaven and the earth. And the earth was without form'), 'en');
  assert.strictEqual(SpeechText.guessLanguage('A paz vos deixo, não vo-la dou como o mundo a dá. Não se turbe o vosso coração. Você também'), 'pt');
  assert.ok(SpeechText.splitSentences('Uma frase. Outra frase.').length >= 1);
});
