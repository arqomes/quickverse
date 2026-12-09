require('./helpers/electron-stub');
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const BOOKS = require('../src/shared/data/book-catalog');
const POSITIVE = require('../src/shared/data/quickword-positive-commentary.json');
const SIGNS = require('../src/shared/data/quickword-signs.json');
const BibleLibrary = require('../src/database/bible-library');
const { loadSigns, chapterCommentary } = require('../src/modules/quickword/quickword-service');

const BOOK_IDS = new Set(BOOKS.map((b) => b.id));
const VERSION = 'ALM1911';
const skipBible = fs.existsSync(path.join(__dirname, '..', 'database', `${VERSION}.sqlite`)) ? false : 'base da Almeida 1911 não existe';

test('quickword-positive-commentary.json contém todos os 57 estudos completos com 5 seções', () => {
  const studies = Object.values(POSITIVE.studies || {});
  assert.equal(studies.length, 57);
  studies.forEach((study) => {
    assert.ok(study.id && study.code && study.passage && study.title, `estudo incompleto: ${study.id}`);
    assert.ok(BOOK_IDS.has(study.book), `livro inválido em ${study.id}: ${study.book}`);
    assert.equal(study.sections.length, 5, `${study.id}: esperado 5 seções, obtido ${study.sections.length}`);
    study.sections.forEach((sec) => {
      assert.ok(sec.heading.length > 0 && sec.markdown.length > 20, `seção vazia em ${study.id}`);
    });
  });
});

test('todas as âncoras do Comentário Positivo são válidas e sem duplicados', () => {
  assert.ok(POSITIVE.entries.length >= 57);
  const seen = new Set();
  const coveredStudies = new Set();
  POSITIVE.entries.forEach((entry) => {
    assert.ok(BOOK_IDS.has(entry.book), `livro desconhecido: ${entry.book}`);
    assert.ok(Number.isInteger(entry.chapter) && entry.chapter >= 1);
    assert.ok(Number.isInteger(entry.verse) && entry.verse >= 1);
    assert.ok(Number.isInteger(entry.verseEnd) && entry.verseEnd >= entry.verse);
    assert.ok(POSITIVE.studies[entry.studyId], `studyId ausente: ${entry.studyId}`);
    coveredStudies.add(entry.studyId);
    const key = `${entry.book}|${entry.chapter}|${entry.verse}`;
    assert.ok(!seen.has(key), `âncora duplicada: ${key}`);
    seen.add(key);
  });
  assert.equal(coveredStudies.size, 57, 'todos os 57 estudos devem ter pelo menos uma âncora');
});

test('quickword-signs.json traz alertas claros de correção (common + meaning) em pt/en/es', () => {
  const alerts = (SIGNS.signs || []).filter((s) => s.type === 'alert');
  assert.ok(alerts.length >= 25, `esperado ao menos 25 alertas, obtido ${alerts.length}`);
  const seen = new Set();
  alerts.forEach((a) => {
    assert.ok(BOOK_IDS.has(a.book), `livro inválido em alerta ${a.id}: ${a.book}`);
    assert.equal(a.status, 'reviewed', `alerta ${a.id} deve estar revisado`);
    ['pt', 'en', 'es'].forEach((lang) => {
      assert.ok(a.title?.[lang]?.length > 3, `falta title.${lang} em ${a.id}`);
      assert.ok(a.common?.[lang]?.length > 20, `falta common.${lang} em ${a.id}`);
      assert.ok(a.meaning?.[lang]?.length > 20, `falta meaning.${lang} em ${a.id}`);
    });
    const key = `${a.book}|${a.chapter}|${a.verse}`;
    assert.ok(!seen.has(key), `alerta duplicado no mesmo versículo: ${key}`);
    seen.add(key);
  });
});

test('todos os versículos ancorados (Comentário Positivo e Alertas) existem na Bíblia (ALM1911)', { skip: skipBible }, async () => {
  const library = new BibleLibrary();
  const cache = new Map();
  const items = [
    ...POSITIVE.entries,
    ...(SIGNS.signs || []).filter((s) => s.type === 'alert')
  ];
  for (const item of items) {
    const key = `${item.book}|${item.chapter}`;
    if (!cache.has(key)) {
      const verses = await library.getChapter(VERSION, item.book, item.chapter);
      cache.set(key, new Set(verses.map((v) => v.verse)));
    }
    const set = cache.get(key);
    assert.ok(set.has(item.verse), `versículo inexistente na ${VERSION}: ${item.book} ${item.chapter}:${item.verse}`);
    assert.ok(set.has(item.verseEnd || item.verse), `versículo final inexistente na ${VERSION}: ${item.book} ${item.chapter}:${item.verseEnd}`);
  }
});

test('desktop separa Comentário Positivo (em chapterCommentary) dos Alertas (em loadSigns)', () => {
  const signs = loadSigns();
  const alerts = signs.filter((s) => s.type === 'alert');
  assert.equal(alerts.length, (SIGNS.signs || []).filter((s) => s.type === 'alert').length);
  alerts.forEach((a) => assert.ok(a.common && a.meaning && !a.sections));

  // Livro sem comentário verso a verso (Gênesis 2): traz Comentário Positivo
  const gn2 = chapterCommentary('genesis', 2, 'pt');
  assert.ok(gn2 && gn2.positive.length === 1 && gn2.positive[0].studyId === 'pol-01');

  // Livro com comentário verso a verso (Daniel 8): traz ambos sem sobrescrever
  const dn8 = chapterCommentary('daniel', 8, 'pt');
  assert.ok(dn8 && Object.keys(dn8.verses).length > 0 && dn8.positive.length === 1 && dn8.positive[0].studyId === 'pol-09');
});

test('mobile/www/data tem Comentário Positivo em commentaries.json e Alertas de correção em alerts.json', () => {
  const commFile = path.join(__dirname, '..', 'mobile', 'www', 'data', 'commentaries.json');
  const alertFile = path.join(__dirname, '..', 'mobile', 'www', 'data', 'alerts.json');
  assert.ok(fs.existsSync(commFile), 'mobile/www/data/commentaries.json não encontrado');
  assert.ok(fs.existsSync(alertFile), 'mobile/www/data/alerts.json não encontrado');

  const comm = JSON.parse(fs.readFileSync(commFile, 'utf8'));
  const alertData = JSON.parse(fs.readFileSync(alertFile, 'utf8'));
  const expectedAlerts = (SIGNS.signs || []).filter((s) => s.type === 'alert').length;

  assert.equal(Object.keys(comm.positive?.studies || {}).length, 57);
  assert.equal((comm.positive?.entries || []).length, POSITIVE.entries.length);
  assert.equal((alertData.signs || []).length, expectedAlerts);
});
