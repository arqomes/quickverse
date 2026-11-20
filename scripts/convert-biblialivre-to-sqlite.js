// scripts/convert-biblialivre-to-sqlite.js
/**
 * Converte o arquivo biblialivre.json em um banco SQLite chamado biblia.sqlite
 * compatível com o Estudo Bíblico Assistido.
 *
 * Compatível com formatos comuns do dataset “Bíblia Livre”.
 */

const fs = require('fs');
const path = require('path');
const sqlite3 = require('sqlite3').verbose();

/* Configurações principais */
const PROJECT_ROOT = path.resolve(__dirname, '..');
const INPUT_JSON = path.join(PROJECT_ROOT, 'biblialivre.json');
const OUTPUT_DIR = path.join(PROJECT_ROOT, 'database');
const OUTPUT_DB = path.join(OUTPUT_DIR, 'biblia.sqlite');

async function main() {
  console.log('📚 Conversão biblialivre.json → biblia.sqlite');
  console.log('───────────────────────────────────────────');

  if (!fs.existsSync(INPUT_JSON)) {
    console.error(`❌ Arquivo de entrada não encontrado: ${INPUT_JSON}`);
    process.exit(1);
  }

  if (!fs.existsSync(OUTPUT_DIR)) {
    fs.mkdirSync(OUTPUT_DIR, { recursive: true });
  }

  if (fs.existsSync(OUTPUT_DB)) {
    const backup = `${OUTPUT_DB}.${Date.now()}.bak`;
    fs.copyFileSync(OUTPUT_DB, backup);
    console.log(`⚠️  Backup criado para o banco existente: ${backup}`);
    fs.unlinkSync(OUTPUT_DB);
  }

  const rawJson = fs.readFileSync(INPUT_JSON, 'utf-8');
  let payload;
  try {
    payload = JSON.parse(rawJson);
  } catch (error) {
    console.error('❌ Não foi possível interpretar biblialivre.json:', error.message);
    process.exit(1);
  }

  const entries = flattenBibleJson(payload);

  console.log(`📖 Total de versículos identificados: ${entries.length}`);
  if (!entries.length) {
    console.error('❌ Nenhum versículo encontrado na estrutura informada.');
    process.exit(1);
  }

  await insertIntoDatabase(entries);

  console.log(`✅ Banco salvo em: ${OUTPUT_DB}`);
  console.log('Conversão concluída.');
}

/**
 * Normaliza a estrutura do JSON para um array plano de versículos.
 * Aceita formatos:
 *  A) { books: [ { name, chapters: [ [ "verso1", "verso2" ], ... ] } ] }
 *  B) [ { book, chapters: [ { number, verses: [ { number, text } ] } ] } ]
 *  C) [ { abbrev, name, chapters: [ [ "verso1", ... ] ] } ]
 */
function flattenBibleJson(payload) {
  const books = detectBooksArray(payload);
  if (!Array.isArray(books)) {
    throw new Error('Estrutura não reconhecida: não encontrei array de livros.');
  }

  const output = [];
  let globalId = 1;

  books.forEach((bookObj, bookIndex) => {
    const bookName =
      bookObj?.name ||
      bookObj?.book ||
      bookObj?.title ||
      bookObj?.nome ||
      bookObj?.abbrev ||
      `Livro ${bookIndex + 1}`;

    const chapters = detectChaptersArray(bookObj);
    if (!Array.isArray(chapters)) {
      console.warn(`⚠️  Livro "${bookName}" ignorado: capítulos ausentes ou inválidos.`);
      return;
    }

    chapters.forEach((chapterEntry, chapterIdx) => {
      const chapterNumber = inferChapterNumber(chapterEntry, chapterIdx);

      const verses = detectVersesArray(chapterEntry);
      if (!Array.isArray(verses)) {
        console.warn(
          `⚠️  Livro "${bookName}" capítulo ${chapterNumber}: versos ausentes ou inválidos.`
        );
        return;
      }

      verses.forEach((verseEntry, verseIdx) => {
        const { number: verseNumber, text } = normalizeVerse(verseEntry, verseIdx);

        if (!text) {
          console.warn(
            `⚠️  Livro "${bookName}" capítulo ${chapterNumber}, verso ${verseNumber}: texto vazio.`
          );
          return;
        }

        output.push({
          id: globalId,
          livro: bookName.trim(),
          capitulo: chapterNumber,
          versiculo: verseNumber,
          texto: text.trim()
        });

        globalId += 1;
      });
    });
  });

  return output;
}

function detectBooksArray(payload) {
  if (Array.isArray(payload)) {
    return payload;
  }
  if (Array.isArray(payload?.books)) {
    return payload.books;
  }
  if (Array.isArray(payload?.livros)) {
    return payload.livros;
  }
  return null;
}

function detectChaptersArray(bookObj) {
  if (Array.isArray(bookObj?.chapters)) return bookObj.chapters;
  if (Array.isArray(bookObj?.capitulos)) return bookObj.capitulos;
  if (Array.isArray(bookObj?.chapter)) return bookObj.chapter;
  return null;
}

function inferChapterNumber(chapterEntry, chapterIdx) {
  if (chapterEntry && typeof chapterEntry.number === 'number') {
    return chapterEntry.number;
  }
  if (chapterEntry && typeof chapterEntry.chapter === 'number') {
    return chapterEntry.chapter;
  }
  return chapterIdx + 1;
}

function detectVersesArray(chapterEntry) {
  if (Array.isArray(chapterEntry?.verses)) {
    return chapterEntry.verses;
  }
  if (Array.isArray(chapterEntry?.versiculos)) {
    return chapterEntry.versiculos;
  }
  if (Array.isArray(chapterEntry)) {
    return chapterEntry;
  }
  return null;
}

function normalizeVerse(verseEntry, verseIdx) {
  if (typeof verseEntry === 'string') {
    return { number: verseIdx + 1, text: verseEntry };
  }
  if (typeof verseEntry === 'object' && verseEntry !== null) {
    const number =
      verseEntry?.number ||
      verseEntry?.versiculo ||
      verseEntry?.verse ||
      verseEntry?.id ||
      verseIdx + 1;
    const text =
      verseEntry?.text ||
      verseEntry?.texto ||
      verseEntry?.content ||
      verseEntry?.descricao ||
      '';
    return { number, text };
  }
  return { number: verseIdx + 1, text: String(verseEntry || '') };
}

function insertIntoDatabase(entries) {
  return new Promise((resolve, reject) => {
    const db = new sqlite3.Database(OUTPUT_DB, (err) => {
      if (err) return reject(err);
    });

    db.serialize(() => {
      db.run('PRAGMA journal_mode = WAL;');
      db.run('PRAGMA synchronous = NORMAL;');

      db.run(`DROP TABLE IF EXISTS versiculos;`);
      db.run(
        `CREATE TABLE versiculos (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          livro TEXT NOT NULL,
          capitulo INTEGER NOT NULL,
          versiculo INTEGER NOT NULL,
          texto TEXT NOT NULL
        );`
      );
      db.run(
        `CREATE UNIQUE INDEX idx_versiculos_ref
           ON versiculos (livro, capitulo, versiculo);`
      );

      const stmt = db.prepare(
        `INSERT INTO versiculos (id, livro, capitulo, versiculo, texto)
           VALUES (?, ?, ?, ?, ?);`
      );

      db.run('BEGIN TRANSACTION;');

      for (const entry of entries) {
        stmt.run(
          entry.id,
          entry.livro,
          entry.capitulo,
          entry.versiculo,
          entry.texto,
          (err) => {
            if (err) {
              console.error(`❌ Falha ao inserir ${entry.livro} ${entry.capitulo}:${entry.versiculo}`);
              console.error(err.message);
            }
          }
        );
      }

      stmt.finalize((err) => {
        if (err) {
          db.run('ROLLBACK;');
          db.close();
          return reject(err);
        }

        db.run('COMMIT;', (commitErr) => {
          db.close();
          if (commitErr) return reject(commitErr);
          resolve();
        });
      });
    });
  });
}

main().catch((error) => {
  console.error('❌ Conversão interrompida:', error);
  process.exit(1);
});