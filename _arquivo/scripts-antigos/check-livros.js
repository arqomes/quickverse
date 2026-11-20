@"
const sqlite3 = require('sqlite3').verbose();
const path = require('path');
const db = new sqlite3.Database(path.join(process.cwd(), 'database', 'biblia.db'));

db.all("SELECT DISTINCT livro FROM versiculos ORDER BY livro", (err, rows) => {
  if (err) {
    console.error(err);
    process.exit(1);
  }
  console.table(rows);
  db.close();
});
"@ | Set-Content .\check-livros.js
