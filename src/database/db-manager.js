// src/database/db-manager.js - Gerenciador de Banco de Dados
const sqlite3 = require('sqlite3').verbose();
const path = require('path');
const fs = require('fs');
const { app } = require('electron');

const { BIBLE_VERSIONS, getVersion } = require('../shared/data/bible-versions');

function getVariantOrder(preferred) {
  const ids = BIBLE_VERSIONS.map((version) => version.id);
  if (preferred && ids.includes(preferred)) {
    return [preferred, ...ids.filter((id) => id !== preferred)];
  }
  return ids;
}

function getSourceCandidates(filename) {
  if (!app.isPackaged) {
    return [path.join(app.getAppPath(), 'database', filename)];
  }
  return [
    path.join(process.resourcesPath, 'bibles', filename),
    path.join(process.resourcesPath, filename)
  ];
}

class DatabaseManager {
  constructor(config = {}) {
    this.db = null;
    this.dbPath = null;
    this.config = config;
    this.activeVariant = null;
  }

  /**
   * Inicializa a conexão com a versão escolhida em config.bibleVersion
   * (ou com a primeira versão disponível, se essa não existir).
   */
  async initialize() {
    try {
      const sourceInfo = this.resolveDatabaseSource();
      this.activeVariant = sourceInfo.variant;

      if (this.activeVariant.requiresCompatibilityView) {
        // Bases antigas (KJA) precisam de uma view criada na primeira utilização,
        // por isso trabalham numa cópia gravável dentro de userData.
        this.dbPath = path.join(app.getPath('userData'), sourceInfo.variant.file);
        if (!fs.existsSync(this.dbPath)) {
          fs.copyFileSync(sourceInfo.path, this.dbPath);
          console.log(`[DB] Banco "${sourceInfo.variant.name}" copiado para: ${this.dbPath}`);
        }
        await this.connect(sqlite3.OPEN_READWRITE);
        await this.ensureCompatibilityView();
      } else {
        // Bases novas já vêm prontas: abrem-se diretamente, só de leitura.
        this.dbPath = sourceInfo.path;
        await this.connect(sqlite3.OPEN_READONLY);
      }

      console.log(`[DB] Banco "${this.activeVariant.name}" conectado com sucesso.`);
    } catch (error) {
      console.error('❌ Erro ao inicializar banco de dados:', error);
      throw error;
    }
  }

  /**
   * Troca a versão bíblica ativa. Em caso de falha, volta à versão anterior.
   */
  async switchVersion(versionId) {
    if (!getVersion(versionId)) {
      throw new Error(`Versão bíblica desconhecida: ${versionId}`);
    }
    if (this.activeVariant?.id === versionId && this.db) {
      return this.activeVariant;
    }

    const previousId = this.activeVariant?.id || null;
    await this.close();
    this.config = { ...this.config, bibleVersion: versionId };

    try {
      await this.initialize();
      if (this.activeVariant.id !== versionId) {
        throw new Error(`Ficheiro da versão ${versionId} não encontrado.`);
      }
      return this.activeVariant;
    } catch (error) {
      console.error('[DB] Falha ao trocar de versão:', error.message);
      await this.close();
      this.config = { ...this.config, bibleVersion: previousId };
      await this.initialize();
      throw error;
    }
  }

  getActiveVersionId() {
    return this.activeVariant?.id || null;
  }

  resolveDatabaseSource() {
    const variantOrder = getVariantOrder(this.config?.bibleVersion);

    for (const variantId of variantOrder) {
      const variant = getVersion(variantId);
      if (!variant) continue;

      const existingPath = getSourceCandidates(variant.file).find((candidate) => fs.existsSync(candidate));
      if (existingPath) {
        return { variant, path: existingPath };
      }
    }

    throw new Error('Nenhum arquivo de banco de dados bíblico foi encontrado.');
  }

  connect(mode = sqlite3.OPEN_READWRITE) {
    return new Promise((resolve, reject) => {
      this.db = new sqlite3.Database(this.dbPath, mode, (err) => {
        if (err) {
          reject(err);
        } else {
          resolve();
        }
      });
    });
  }

  close() {
    const db = this.db;
    this.db = null;
    if (!db) {
      return Promise.resolve();
    }
    return new Promise((resolve) => {
      db.close((err) => {
        if (err) {
          console.error('[DB] Erro ao fechar banco:', err.message);
        }
        resolve();
      });
    });
  }

  run(sql, params = []) {
    return new Promise((resolve, reject) => {
      this.db.run(sql, params, (err) => {
        if (err) {
          reject(err);
        } else {
          resolve();
        }
      });
    });
  }

  get(sql, params = []) {
    return new Promise((resolve, reject) => {
      this.db.get(sql, params, (err, row) => {
        if (err) {
          reject(err);
        } else {
          resolve(row || null);
        }
      });
    });
  }

  async ensureCompatibilityView() {
    const verseTableExists = await this.entityExists('verse');
    if (!verseTableExists) {
      return;
    }

    const versiculosInfo = await this.getEntityInfo('versiculos');
    if (versiculosInfo && versiculosInfo.type === 'table') {
      // Já existe uma tabela com o nome esperado (versão antiga)
      return;
    }

    if (versiculosInfo && versiculosInfo.type === 'view') {
      await this.run('DROP VIEW IF EXISTS versiculos');
    }

    const viewSQL = `
      CREATE VIEW IF NOT EXISTS versiculos AS
      SELECT 
        v.id AS id,
        b.name AS livro,
        v.chapter AS capitulo,
        v.verse AS versiculo,
        v.text AS texto
      FROM verse v
      INNER JOIN book b ON v.book_id = b.id;
    `;

    await this.run(viewSQL);
    console.log('[DB] View de compatibilidade "versiculos" criada/atualizada.');
  }

  async entityExists(name) {
    const info = await this.getEntityInfo(name);
    return !!info;
  }

  getEntityInfo(name) {
    const sql = `
      SELECT name, type 
      FROM sqlite_master 
      WHERE LOWER(name) = LOWER(?)
      LIMIT 1
    `;
    return this.get(sql, [name]);
  }
}

module.exports = DatabaseManager;
