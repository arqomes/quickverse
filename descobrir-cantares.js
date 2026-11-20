// Script para Descobrir Como Cantares Está no Banco

const sqlite3 = require('sqlite3').verbose();
const path = require('path');

const dbPath = path.join(
  process.env.APPDATA,
  'estudo-biblico-assistido',
  'biblia.db'
);

console.log('🔍 Buscando "Cantares" no banco...\n');

const db = new sqlite3.Database(dbPath, (err) => {
  if (err) {
    console.error('❌ Erro ao abrir banco:', err);
    return;
  }
  
  // Buscar por "Cant"
  db.all(
    "SELECT DISTINCT livro FROM versiculos WHERE livro LIKE '%Cant%' ORDER BY livro",
    (err, rows) => {
      console.log('📚 Livros com "Cant" no nome:');
      if (rows && rows.length > 0) {
        rows.forEach(row => console.log(`   ✅ "${row.livro}"`));
      } else {
        console.log('   ❌ Nenhum encontrado');
      }
      console.log('');
      
      // Buscar por "Song"
      db.all(
        "SELECT DISTINCT livro FROM versiculos WHERE livro LIKE '%Song%' ORDER BY livro",
        (err2, rows2) => {
          console.log('📚 Livros com "Song" no nome:');
          if (rows2 && rows2.length > 0) {
            rows2.forEach(row => console.log(`   ✅ "${row.livro}"`));
          } else {
            console.log('   ❌ Nenhum encontrado');
          }
          console.log('');
          
          // Buscar por "Solomon"
          db.all(
            "SELECT DISTINCT livro FROM versiculos WHERE livro LIKE '%Solomon%' ORDER BY livro",
            (err3, rows3) => {
              console.log('📚 Livros com "Solomon" no nome:');
              if (rows3 && rows3.length > 0) {
                rows3.forEach(row => console.log(`   ✅ "${row.livro}"`));
              } else {
                console.log('   ❌ Nenhum encontrado');
              }
              console.log('');
              
              // Listar livros entre Eclesiastes e Isaías
              db.all(
                "SELECT DISTINCT livro FROM versiculos ORDER BY ROWID",
                (err4, rows4) => {
                  console.log('📚 TODOS OS LIVROS DO AT (livros 20-25):');
                  if (rows4 && rows4.length > 0) {
                    rows4.slice(19, 25).forEach((row, index) => {
                      console.log(`   ${20 + index}. "${row.livro}"`);
                    });
                  }
                  console.log('');
                  
                  db.close();
                }
              );
            }
          );
        }
      );
    }
  );
});