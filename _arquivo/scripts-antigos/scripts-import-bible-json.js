// scripts-import-bible-json.js
//
// Converte o arquivo biblialivre.json em um SQLite (biblia.db).
// Execute com:  node scripts-import-bible-json.js

const fs = require('fs');
const path = require('path');
const sqlite3 = require('sqlite3').verbose();

// Ajuste o nome do arquivo JSON aqui, se necessário
const jsonPath = path.resolve(__dirname, 'biblialivre.json');
const outputDir = path.resolve(__dirname, 'temp');
const dbPath = path.join(outputDir, 'biblia.db');

if (!fs.existsSync(jsonPath)) {
  console.error(`[IMPORT] Arquivo JSON não encontrado em ${jsonPath}`);
  process.exit(1);
}

fs.mkdirSync(outputDir, { recursive: true });

console.log('[IMPORT] Lendo JSON...');
const rawData = fs.readFileSync(jsonPath, 'utf8');
const json = JSON.parse(rawData);

// Remove o objeto inicial de metadados (sem capítulos)
const books = json.filter(
  item => item && Array.isArray(item.capitulos) && item.nome
);

if (books.length === 0) {
  console.error('[IMPORT] Nenhum livro com capítulos encontrado no JSON.');
  process.exit(1);
}

console.log(`[IMPORT] Total de livros detectados: ${books.length}`);

const db = new sqlite3.Database(dbPath);

db.serialize(() => {
  console.log('[IMPORT] Criando tabela versiculos...');
  db.run('DROP TABLE IF EXISTS versiculos');
  db.run(`
    CREATE TABLE versiculos (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      livro TEXT NOT NULL,
      capitulo INTEGER NOT NULL,
      versiculo INTEGER NOT NULL,
      texto TEXT NOT NULL
    )
  `);

  const insert = db.prepare(
    'INSERT INTO versiculos (livro, capitulo, versiculo, texto) VALUES (?, ?, ?, ?)'
  );

  let totalVerses = 0;

  books.forEach(book => {
    const bookName = book.nome.trim();
    if (!bookName) return;

    book.capitulos.forEach((versesArray, chapterIdx) => {
      if (!Array.isArray(versesArray)) return;

      const chapterNumber = chapterIdx + 1;

      versesArray.forEach((verseText, verseIdx) => {
        if (typeof verseText !== 'string') return;

        const verseNumber = verseIdx + 1;
        const normalizedText = verseText.trim();

        insert.run(bookName, chapterNumber, verseNumber, normalizedText);
        totalVerses += 1;
      });
    });
  });

  insert.finalize();
  console.log(`[IMPORT] Total de versículos inseridos: ${totalVerses}`);
});

db.close(err => {
  if (err) {
    console.error('[IMPORT] Erro ao fechar o banco:', err);
  } else {
    console.log('[IMPORT] Importação concluída!');
    console.log(`[IMPORT] Banco gerado em: ${dbPath}`);
    console.log('--------------------------------------------------');
    console.log('COPIE este arquivo para substituir o banco do app:\n');
    console.log('  %APPDATA%\\estudo-biblico-assistido\\biblia.db\n');
    console.log('Faça backup do arquivo antigo antes de sobrescrever.');
  }
});