// src/config/config.js - Gerenciador de Configurações (com Histórico e Primeira Execução)
const fs = require('fs');
const path = require('path');
const { app } = require('electron');
const { isValidVersion } = require('../shared/data/bible-versions');
const { SUPPORTED_LANGUAGES } = require('../shared/i18n');

const CONFIG_FILE = 'config.json';

class ConfigManager {
  constructor() {
    this.configPath = path.join(app.getPath('userData'), CONFIG_FILE);
    this.defaultConfig = {
      // Aparência
      theme: 'soft', // soft, dark, light
      alwaysOnTop: true,
      
      // Posicionamento
      lastPosition: {
        modulo1: { x: null, y: null, width: 600, height: 480 },
        modulo2: { x: null, y: null, width: 1200, height: 800 }
      },
      
      // Atalhos
      shortcuts: {
        showVerse: 'Ctrl+Alt+A',
        openBible: 'Ctrl+Alt+B',
        search: 'Ctrl+F'
      },
      
      // Dados do usuário
      favoritos: [],
      notas: {},
      highlights: {},
      historico: [],
      
      // Preferências de leitura
      fontSize: 16,
      fontFamily: 'Segoe UI',
      lineHeight: 1.6,
      
      // Auto-iniciar
      autoLaunch: true,

      // Procurar atualizações (app e comentários) ao arrancar e de 6 em 6 horas
      autoUpdateCheck: true,

      // Cópia de segurança automática diária em Documentos\QuickVerse\Backups
      autoBackup: true,
      
      // Tradução da Bíblia (ver src/shared/data/bible-versions.js)
      bibleVersion: 'KJA',

      // Idioma da interface: 'pt' | 'en' | 'es' (null = escolher pelo idioma do sistema)
      language: null,
      
      // Texto para fala (Coqui + Piper)
      tts: {
        provider: 'coqui', // coqui | browser
        coquiUrl: 'http://127.0.0.1:5002/api/tts',
        voice: '',
        language: 'pt',
        piper: {
          enabled: true,
          exePath: 'piper',
          modelPath: path.join('assets', 'piper', 'pt_BR-faber-medium.onnx'),
          speaker: ''
        }
      },
      
      // Última referência acessada
      lastReference: null,
      
      // Editor de sermão
      sermons: [],
      lastSermon: null,
      
      // Primeira execução
      firstRun: true
    };
  }

  /**
   * Carrega as configurações do arquivo
   */
  load() {
    try {
      if (fs.existsSync(this.configPath)) {
        const data = fs.readFileSync(this.configPath, 'utf8');
        if (data && data.trim().startsWith('{')) {
          const parsed = JSON.parse(data);
          return this.validate({ ...this.defaultConfig, ...parsed });
        }
      }
    } catch (err) {
      console.error('Erro ao carregar configurações:', err.message);
    }
    
    // Se falhar, criar arquivo com configuração padrão
    this.save(this.defaultConfig);
    return { ...this.defaultConfig };
  }

  /**
   * Salva as configurações no arquivo
   */
  save(config) {
    try {
      const validated = this.validate(config);
      fs.writeFileSync(
        this.configPath,
        JSON.stringify(validated, null, 2),
        'utf8'
      );
      return true;
    } catch (err) {
      console.error('Erro ao salvar configurações:', err.message);
      return false;
    }
  }

  /**
   * Valida e normaliza as configurações
   */
  validate(config) {
    const validated = { ...this.defaultConfig, ...config };

    // Validar tema
    const validThemes = ['soft', 'dark', 'light'];
    if (!validThemes.includes(validated.theme)) {
      validated.theme = 'soft';
    }

    // Validar posições
    if (!validated.lastPosition || typeof validated.lastPosition !== 'object') {
      validated.lastPosition = this.defaultConfig.lastPosition;
    }

    // Validar arrays
    if (!Array.isArray(validated.favoritos)) {
      validated.favoritos = [];
    }
    if (!Array.isArray(validated.sermons)) {
      validated.sermons = [];
    }
    if (!Array.isArray(validated.historico)) {
      validated.historico = [];
    }

    // Validar objetos
    if (!validated.notas || typeof validated.notas !== 'object') {
      validated.notas = {};
    }
    if (!validated.highlights || typeof validated.highlights !== 'object') {
      validated.highlights = {};
    }
    if (!validated.shortcuts || typeof validated.shortcuts !== 'object') {
      validated.shortcuts = this.defaultConfig.shortcuts;
    }

    // Validar TTS (Coqui + Piper)
    if (!validated.tts || typeof validated.tts !== 'object') {
      validated.tts = { ...this.defaultConfig.tts };
    } else {
      validated.tts.provider = ['coqui', 'browser'].includes(validated.tts.provider)
        ? validated.tts.provider
        : this.defaultConfig.tts.provider;
      validated.tts.coquiUrl = validated.tts.coquiUrl || this.defaultConfig.tts.coquiUrl;
      validated.tts.voice = validated.tts.voice || this.defaultConfig.tts.voice;
      validated.tts.language = validated.tts.language || this.defaultConfig.tts.language;

      if (!validated.tts.piper || typeof validated.tts.piper !== 'object') {
        validated.tts.piper = { ...this.defaultConfig.tts.piper };
      } else {
        validated.tts.piper.enabled = validated.tts.piper.enabled !== false;
        validated.tts.piper.exePath = validated.tts.piper.exePath || this.defaultConfig.tts.piper.exePath;
        validated.tts.piper.modelPath = validated.tts.piper.modelPath || this.defaultConfig.tts.piper.modelPath;
        validated.tts.piper.speaker = validated.tts.piper.speaker || '';
      }
    }

    // Validar versão da bíblia
    if (!isValidVersion(validated.bibleVersion)) {
      validated.bibleVersion = 'KJA';
    }

    // Validar idioma da interface
    if (!SUPPORTED_LANGUAGES.includes(validated.language)) {
      validated.language = null;
    }

    // Validar números
    validated.fontSize = this.validateNumber(validated.fontSize, 12, 24, 16);
    validated.lineHeight = this.validateNumber(validated.lineHeight, 1.2, 2.5, 1.6);
    
    if (typeof validated.autoUpdateCheck !== 'boolean') {
      validated.autoUpdateCheck = true;
    }

    if (typeof validated.autoBackup !== 'boolean') {
      validated.autoBackup = true;
    }

    // Validar firstRun
    if (typeof validated.firstRun !== 'boolean') {
      validated.firstRun = false;
    }

    return validated;
  }

  /**
   * Valida um número dentro de um intervalo
   */
  validateNumber(value, min, max, defaultValue) {
    const num = parseFloat(value);
    if (isNaN(num) || num < min || num > max) {
      return defaultValue;
    }
    return num;
  }

  /**
   * Atualiza uma configuração específica
   */
  update(key, value) {
    const config = this.load();
    config[key] = value;
    this.save(config);
    return config;
  }

  /**
   * Reseta as configurações para o padrão
   */
  reset() {
    this.save(this.defaultConfig);
    return { ...this.defaultConfig };
  }

  /**
   * Exporta as configurações (backup)
   */
  export(targetPath) {
    try {
      const config = this.load();
      fs.writeFileSync(targetPath, JSON.stringify(config, null, 2), 'utf8');
      return true;
    } catch (err) {
      console.error('Erro ao exportar configurações:', err);
      return false;
    }
  }

  /**
   * Importa configurações (restore backup)
   */
  import(sourcePath) {
    try {
      const data = fs.readFileSync(sourcePath, 'utf8');
      const config = JSON.parse(data);
      this.save(config);
      return true;
    } catch (err) {
      console.error('Erro ao importar configurações:', err);
      return false;
    }
  }
}

// Exportar como singleton
module.exports = new ConfigManager();
