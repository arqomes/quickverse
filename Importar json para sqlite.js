// scripts/import-bible-json.js
//
// Converte o arquivo JSON da Bíblia em um banco SQLite
// compatível com o aplicativo (tabela versiculos).
//
// Como usar:
//   1. Garanta que o arquivo data/biblia.json existe.
//   2. Instale a dependência (se ainda não estiver instalada):
//        npm install sqlite3
//   3. Execute:
//        node scripts/import-bible-json.js
//
//   Isso vai gerar temp/biblia.db. Copie esse arquivo para
//   %APPDATA%\estudo-biblico-assistido\biblia.db
//   sobrescrevendo o antigo (faça backup antes caso queira).

const fs = require('fs');
const path = require('path');
const sqlite3 = require('sqlite3').verbose();

// Ajuste aqui se o JSON estiver em outro local
const jsonPath = path.resolve(__dirname, '../data/biblia.json');
if (!fs.existsSync(jsonPath)) {
  console.error(`[IMPORT] Arquivo JSON não encontrado em ${jsonPath}`);
  process.exit(1);
}

// Saída: banco gerado em temp/biblia.db
const outputDir = path.resolve(__dirname, '../temp');
const dbPath = path.join(outputDir, 'biblia.db');
fs.mkdirSync(outputDir, { recursive: true });

// Carrega o JSON
console.log('[IMPORT] Lendo JSON...');
const rawData = fs.readFileSync(jsonPath, 'utf8');
const json = JSON.parse(rawData);

// Filtra apenas os objetos que possuem capítulos
const books = json.filter(
  item => item && Array.isArray(item.capitulos) && item.nome
);

console.log(`[IMPORT] Total de livros detectados: ${books.length}`);

// Abre/Cria o banco SQLite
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