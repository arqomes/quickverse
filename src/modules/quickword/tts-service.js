// src/modules/quickword/tts-service.js - Leitura em voz alta (processo principal)
//
// Gera o áudio com o sherpa-onnx (Piper e Kokoro) e envia-o à janela como
// Float32Array; a janela toca-o com a Web Audio API.
//
// No Electron (>= 21) os "external buffers" não são permitidos, por isso todas
// as chamadas a generate usam enableExternalBuffer: false.

const { ipcMain, app, net, BrowserWindow } = require('electron');
const fs = require('fs');
const path = require('path');

const {
  TTS_VOICES, DEFAULT_TTS_VOICE, KOKORO_BASE_URL, KOKORO_FILES, KOKORO_TOTAL_BYTES, getTtsVoice, spokenRanges, stripSymbols
} = require('../../shared/data/tts-voices');

const SPEECH_LANGUAGES = ['pt', 'en', 'es'];

/**
 * Preferências de voz comuns ao QuickVerse e ao QuickWord: { voices: { pt, en, es }, speed }.
 * Ficam em config.speech; versões anteriores guardavam-nas em config.quickword.tts.
 */
function readSpeechPrefs(config) {
  const source = config?.speech || config?.quickword?.tts || {};
  const voices = {};
  SPEECH_LANGUAGES.forEach((lang) => {
    const id = source.voices?.[lang];
    const voice = getTtsVoice(id);
    voices[lang] = voice && voice.language === lang ? id : DEFAULT_TTS_VOICE[lang];
  });
  const speed = Math.min(2, Math.max(0.5, Number(source.speed) || 1));
  return { voices, speed };
}

let sherpa = null;
function loadSherpa() {
  if (!sherpa) sherpa = require('sherpa-onnx-node');
  return sherpa;
}

function bundledDir() {
  return app.isPackaged
    ? path.join(process.resourcesPath, 'tts')
    : path.join(app.getAppPath(), 'tts');
}

function kokoroDir() {
  return path.join(app.getPath('userData'), 'tts', 'kokoro-multi-lang-v1_0');
}

function kokoroInstalled() {
  return KOKORO_FILES.every(({ name, size }) => {
    try {
      return fs.statSync(path.join(kokoroDir(), name)).size === size;
    } catch {
      return false;
    }
  });
}

function voiceAvailable(voice) {
  if (voice.engine === 'kokoro') return kokoroInstalled();
  return fs.existsSync(path.join(bundledDir(), voice.dir, voice.model));
}

class TtsService {
  constructor() {
    this.engines = new Map();     // chave -> Promise<OfflineTts>
    this.queue = Promise.resolve();
    this.download = null;          // { controller, sender }
  }

  engineKey(voice) {
    return voice.engine === 'kokoro' ? `kokoro:${voice.kokoroLang}` : `piper:${voice.id}`;
  }

  async getEngine(voice) {
    const key = this.engineKey(voice);
    if (!this.engines.has(key)) {
      // O Kokoro ocupa ~350 MB de memória: só fica carregada uma língua de cada vez
      if (voice.engine === 'kokoro') {
        [...this.engines.keys()].filter((k) => k.startsWith('kokoro:')).forEach((k) => this.engines.delete(k));
      }
      const { OfflineTts } = loadSherpa();
      const espeak = path.join(bundledDir(), 'espeak-ng-data');
      const threads = Math.max(2, Math.min(4, require('os').cpus().length - 1));
      const config = voice.engine === 'kokoro'
        ? {
          model: {
            kokoro: {
              model: path.join(kokoroDir(), 'model.onnx'),
              voices: path.join(kokoroDir(), 'voices.bin'),
              tokens: path.join(kokoroDir(), 'tokens.txt'),
              lexicon: path.join(kokoroDir(), 'lexicon-us-en.txt'),
              dataDir: espeak,
              lang: voice.kokoroLang
            },
            numThreads: threads
          },
          maxNumSentences: 1
        }
        : {
          model: {
            vits: {
              model: path.join(bundledDir(), voice.dir, voice.model),
              tokens: path.join(bundledDir(), voice.dir, 'tokens.txt'),
              dataDir: espeak
            },
            numThreads: Math.min(2, threads)
          },
          maxNumSentences: 1
        };
      const promise = OfflineTts.createAsync(config).catch((error) => {
        this.engines.delete(key);
        throw error;
      });
      this.engines.set(key, promise);
    }
    return this.engines.get(key);
  }

  /** Gera um trecho; os pedidos são feitos um de cada vez para não sobrecarregar o CPU */
  speak({ voiceId, text, speed }) {
    const run = async () => {
      const voice = getTtsVoice(voiceId);
      if (!voice) throw new Error(`Voz desconhecida: ${voiceId}`);
      if (!voiceAvailable(voice)) throw new Error('VOICE_NOT_INSTALLED');
      const clean = stripSymbols(spokenRanges(text, voice.language)).slice(0, 4000);
      // Trecho só com símbolos (ex.: "***"): um silêncio curto, para a leitura seguir em frente
      if (!/[\p{L}\p{N}]/u.test(clean)) return { sampleRate: 24000, samples: new Float32Array(text ? 2400 : 0) };
      const engine = await this.getEngine(voice);
      const audio = await engine.generateAsync({
        text: clean,
        sid: voice.sid || 0,
        speed: Math.min(2, Math.max(0.5, Number(speed) || 1)),
        enableExternalBuffer: false
      });
      return { sampleRate: audio.sampleRate, samples: Float32Array.from(audio.samples) };
    };
    const result = this.queue.then(run, run);
    this.queue = result.catch(() => {});
    return result;
  }

  listVoices() {
    const installed = kokoroInstalled();
    return {
      voices: TTS_VOICES.map(({ id, language, name, engine, hd, license }) => ({
        id, language, name, engine, hd, license,
        available: engine === 'kokoro' ? installed : voiceAvailable(getTtsVoice(id))
      })),
      hd: { installed, totalBytes: KOKORO_TOTAL_BYTES, downloading: !!this.download }
    };
  }

  /** Baixa o modelo Kokoro para userData, com progresso; ficheiros .part até terminar */
  async downloadHd(sender) {
    if (this.download) return { ok: false, message: 'busy' };
    if (kokoroInstalled()) return { ok: true };
    const controller = new AbortController();
    this.download = { controller, sender };
    const dir = kokoroDir();
    fs.mkdirSync(dir, { recursive: true });

    let done = 0;
    const report = () => {
      if (!sender.isDestroyed()) {
        sender.send('qw-tts-download-progress', { done, total: KOKORO_TOTAL_BYTES });
      }
    };

    try {
      for (const file of KOKORO_FILES) {
        const target = path.join(dir, file.name);
        try {
          if (fs.statSync(target).size === file.size) {
            done += file.size;
            report();
            continue;
          }
        } catch {}

        const partial = `${target}.part`;
        const response = await net.fetch(KOKORO_BASE_URL + file.name, { signal: controller.signal });
        if (!response.ok) throw new Error(`HTTP ${response.status} (${file.name})`);

        const out = fs.createWriteStream(partial);
        let written = 0;
        let lastReport = 0;
        const reader = response.body.getReader();
        try {
          for (;;) {
            const { done: finished, value } = await reader.read();
            if (finished) break;
            if (!out.write(Buffer.from(value))) {
              await new Promise((resolve) => out.once('drain', resolve));
            }
            written += value.length;
            if (Date.now() - lastReport > 250) {
              lastReport = Date.now();
              if (!sender.isDestroyed()) sender.send('qw-tts-download-progress', { done: done + written, total: KOKORO_TOTAL_BYTES });
            }
          }
        } finally {
          await new Promise((resolve) => out.end(resolve));
        }

        if (written !== file.size) {
          fs.rmSync(partial, { force: true });
          throw new Error(`Tamanho inesperado em ${file.name} (${written} de ${file.size} bytes)`);
        }
        fs.renameSync(partial, target);
        done += file.size;
        report();
      }
      return { ok: true };
    } catch (error) {
      const canceled = controller.signal.aborted;
      KOKORO_FILES.forEach(({ name }) => fs.rmSync(path.join(dir, `${name}.part`), { force: true }));
      return { ok: false, canceled, message: canceled ? 'canceled' : error.message };
    } finally {
      this.download = null;
    }
  }

  cancelDownload() {
    if (this.download) this.download.controller.abort();
  }

  /** Apaga o modelo HD (pedido explícito do utilizador, com confirmação na janela) */
  removeHd() {
    [...this.engines.keys()].filter((k) => k.startsWith('kokoro:')).forEach((k) => this.engines.delete(k));
    fs.rmSync(kokoroDir(), { recursive: true, force: true });
    return true;
  }
}

function register({ getConfig, saveConfig } = {}) {
  const service = new TtsService();

  const broadcastPrefs = (prefs) => {
    BrowserWindow.getAllWindows().forEach((win) => {
      if (!win.isDestroyed()) win.webContents.send('tts-prefs-changed', prefs);
    });
  };
  const broadcastVoices = () => {
    const info = service.listVoices();
    BrowserWindow.getAllWindows().forEach((win) => {
      if (!win.isDestroyed()) win.webContents.send('tts-voices-changed', info);
    });
  };

  ipcMain.handle('tts-get-prefs', () => readSpeechPrefs(getConfig?.()));
  ipcMain.handle('tts-set-prefs', (_event, partial) => {
    const config = getConfig?.();
    if (!config) return null;
    const current = readSpeechPrefs(config);
    const next = {
      voices: { ...current.voices, ...(partial?.voices || {}) },
      speed: partial?.speed ?? current.speed
    };
    config.speech = readSpeechPrefs({ speech: next });
    saveConfig?.(config);
    broadcastPrefs(config.speech);
    return config.speech;
  });
  ipcMain.handle('qw-tts-voices', () => service.listVoices());
  ipcMain.handle('qw-tts-speak', async (_event, request) => {
    try {
      return { ok: true, ...(await service.speak(request || {})) };
    } catch (error) {
      console.error('[TTS] Falha ao gerar:', error.message);
      return { ok: false, message: error.message };
    }
  });
  ipcMain.handle('qw-tts-download', async (event) => {
    const result = await service.downloadHd(event.sender);
    broadcastVoices();
    return result;
  });
  ipcMain.handle('qw-tts-download-cancel', () => service.cancelDownload());
  ipcMain.handle('qw-tts-remove-hd', (event) => {
    const win = BrowserWindow.fromWebContents(event.sender);
    if (!win) return false;
    const removed = service.removeHd();
    broadcastVoices();
    return removed;
  });
  return service;
}

module.exports = { register, TtsService, readSpeechPrefs };
