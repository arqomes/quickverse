// scripts/make-update.js - Prepara a atualização de conteúdo (comentários)
//
// Uso:  npm run update:content
//
// Gera em dist/update/ os dois ficheiros a publicar na origem das atualizações:
//   content.json                  manifesto (versão, tamanho, SHA-256)
//   quickword-commentaries.json   os comentários
// Quem já tem o app instalado recebe-os na verificação seguinte, sem instalador.
//
// Antes, gere os comentários a partir dos .md:  npm run commentary
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const ROOT = path.join(__dirname, '..');
const SOURCE = path.join(ROOT, 'src', 'shared', 'data', 'quickword-commentaries.json');
const OUT_DIR = path.join(ROOT, 'dist', 'update');
const FILE = 'quickword-commentaries.json';

const buffer = fs.readFileSync(SOURCE);
const data = JSON.parse(buffer.toString('utf8'));
if (typeof data.version !== 'string' || !Array.isArray(data.commentaries)) {
  console.error('Os comentários não têm versão. Gere-os de novo:  npm run commentary');
  process.exit(1);
}

// minApp: versão mínima do app capaz de ler este formato. Só se muda quando o
// formato dos comentários mudar; assim os apps antigos ignoram o que não entendem.
const manifest = {
  commentaries: {
    version: data.version,
    file: FILE,
    size: buffer.length,
    sha256: crypto.createHash('sha256').update(buffer).digest('hex'),
    minApp: '1.0.0',
    books: data.commentaries.map((item) => item.book)
  }
};

fs.mkdirSync(OUT_DIR, { recursive: true });
fs.writeFileSync(path.join(OUT_DIR, FILE), buffer);
fs.writeFileSync(path.join(OUT_DIR, 'content.json'), `${JSON.stringify(manifest, null, 2)}\n`, 'utf8');

console.log(`Comentários ${data.version} (${manifest.commentaries.books.join(', ')}), ${(buffer.length / 1024).toFixed(0)} KB`);
console.log(`Publicar os dois ficheiros de: ${OUT_DIR}`);
