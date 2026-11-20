// scripts/convert-biblialivre-to-sqlite.js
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

/