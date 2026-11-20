// scripts/diagnose-db.js
/* Diagnóstico de caminhos do banco de dados */
const fs = require('fs');
const os = require('os');
const path = require('path');
const sqlite3 = require('sqlite3').verbose();

/* -------- Configurações -------- */
const DEFAULT_DB_NAME = 'biblia.sqlite';
const FALLBACK_DB_NAME = 'biblia.db';
const ENV_DB_PATH = 'ESTUDO_BIBLICO_DB_PATH';

const CLI_DB_PATH = process.argv
  .slice(2)
  .find((arg) => arg.startsWith('--db='))?.split('=')[1];

const KNOWN_CONFIG_PATHS = [
  path.join(os.homedir(), '.estudo-biblico-assistido', 'config.json'),
  path.join(
    os.homedir(),
    'AppData',
    'Roaming',
    'EstudoBiblicoAssistido',
    'config.json'
  )
];

/* -------- Coleta de candidatos -------- */
function gatherCandidates() {
  const candidates = new Set();

  // 0. Caminho passado pela CLI
  if (CLI_DB_PATH) {
    candidates.add(CLI_DB_PATH);
  }

  // 1. Variável de ambiente
  if (process.env[ENV_DB_PATH]) {
    candidates.add(process.env[ENV_DB_PATH]);
  }

  // 2. Config files conhecidos
  for (const configPath of KNOWN_CONFIG_PATHS) {
    const dbFromConfig = loadDbFromConfig(configPath);
    if (dbFromConfig) {
      candidates.add(dbFromConfig);
    }
  }

  // 3. Caminho absoluto hardcoded (sua instalação)
  candidates.add('C:/estudo-biblico-assistido/database/biblia.sqlite');
  candidates.add('C:/estudo-biblico-assistido/database/biblia.db');

  // 4. Home padrão
  candidates.add(
    path.join(os.homedir(), '.estudo-biblico-assistido', DEFAULT_DB_NAME)
  );
  candidates.add(
    path.join(os.homedir(), '.estudo-biblico-assistido', FALLBACK_DB_NAME)
  );

  // 5. Diretório do projeto /database
  const projectRoot = path.resolve(__dirname, '..');
  candidates.add(path.join(projectRoot, 'database', DEFAULT_DB_NAME));
  candidates.add(path.join(projectRoot, 'database', FALLBACK_DB_NAME));

  // 6. Mesmo diretório deste script
  candidates.add(path.join(__dirname, DEFAULT_DB_NAME));
  candidates.add(path.join(__dirname, FALLBACK_DB_NAME));

  return Array.from(candidates)
    .filter(Boolean)
    .map(normalizeCandidate)
    .filter(Boolean);
}

/* -------- Utilidades -------- */
function loadDbFromConfig(configPath) {
  try {
    if (!fs.existsSync(configPath)) return null;
    const raw = fs.readFileSync(configPath, 'utf-8');
    const json = JSON.parse(raw);

    const dbPath =
      json?.database?.path ||
      json?.databasePath ||
      json?.dbPath ||
      json?.path;

    if (dbPath) {
      console.log(`🔎 Config detectada em: ${configPath}`);
      return dbPath;
    }
  } catch (error) {
    console.warn(`⚠️  Não foi possível ler "${configPath}": ${error.message}`);
  }
  return null;
}

function normalizeCandidate(candidate) {
  const trimmed = candidate.trim();
  if (!trimmed) return null;

  const sanitized = trimmed.replace(/\\/g, '/');

  if (path.isAbsolute(sanitized)) {
    return path.normalize(sanitized);
  }

  return path.normalize(path.join(process.cwd(), sanitized));
}

function inspectCandidate(candidate) {
  const result = {
    path: candidate,
    exists: false,
    isFile: false,
    size: null,
    canOpen: false,
    error: null,
    tables: []
  };

  try {
    if (!fs.existsSync(candidate)) {
      result.error = 'Arquivo não encontrado';
      return result;
    }
    result.exists = true;

    const stats = fs.statSync(candidate);
    result.isFile = stats.isFile();
    result.size = stats.size;

    if (!result.isFile) {
      result.error = 'Não é um arquivo regular';
      return result;
    }

    const db = new sqlite3.Database(candidate, sqlite3.OPEN_READONLY, (err) => {
      if (err) {
        result.error = `Falha ao abrir: ${err.message}`;
      }
    });

    return new Promise((resolve) => {
      if (result.error) return resolve(result);

      db.all(
        "SELECT name FROM sqlite_master WHERE type='table' ORDER BY name LIMIT 10",
        (err, rows) => {
          if (err) {
            result.error = `SELECT sqlite_master falhou: ${err.message}`;
          } else {
            result.canOpen = true;
            result.tables = rows?.map((row) => row.name) || [];
          }
          db.close();
          resolve(result);
        }
      );
    });
  } catch (error) {
    result.error = error.message;
    return result;
  }
}

/* -------- Execução -------- */
(async () => {
  console.log('🛠️  Diagnóstico de banco de dados');
  console.log('─────────────────────────────────────\n');

  const candidates = gatherCandidates();

  if (!candidates.length) {
    console.log('Nenhum candidato encontrado.');
    process.exit(1);
  }

  const inspections = await Promise.all(
    candidates.map((candidate) => inspectCandidate(candidate))
  );

  for (const info of inspections) {
    console.log(`📁 Caminho: ${info.path}`);
    console.log(`   • Existe?          ${info.exists ? 'Sim' : 'Não'}`);
    console.log(`   • É arquivo?       ${info.isFile ? 'Sim' : 'Não'}`);
    if (info.size !== null) {
      console.log(`   • Tamanho:         ${info.size.toLocaleString()} bytes`);
    }
    console.log(`   • Abre com sqlite? ${info.canOpen ? 'Sim' : 'Não'}`);
    if (info.tables?.length) {
      console.log(`   • Tabelas:         ${info.tables.join(', ')}`);
    }
    if (info.error) {
      console.log(`   • Erro:            ${info.error}`);
    }
    console.log('');
  }

  const usable = inspections.filter((info) => info.canOpen);
  if (usable.length) {
    console.log('✅ Bancos prontos para uso:');
    usable.forEach((info) => console.log(`   → ${info.path}`));
  } else {
    console.log('❌ Nenhum banco válido encontrado.');
  }

  console.log('\nDiagnóstico concluído.');
})();