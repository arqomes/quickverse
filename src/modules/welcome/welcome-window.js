// src/modules/welcome/welcome-window.js - Boas-vindas (primeira instalação)
//
// Em vez de só informar, é o painel das primeiras configurações: idioma, versão
// da Bíblia, tema (com pré-visualização ao vivo), iniciar com o Windows e um
// exercício para experimentar o atalho Ctrl+Alt+A com uma referência de exemplo.
// As escolhas gravam-se logo (IPC 'update-config'); mudar de idioma refaz a janela.
const { BrowserWindow, app } = require('electron');
const path = require('path');
const I18n = require('../../shared/i18n');
const { themes: THEMES } = require('../../config/themes');
const { BIBLE_VERSIONS, DEFAULT_VERSION_BY_LANGUAGE } = require('../../shared/data/bible-versions');

const LOGO = '<svg viewBox="0 0 512 512" aria-hidden="true"><path fill="#2c5aa0" fill-rule="evenodd" d="M 256 36.410156 A 219.58986 219.58986 0 0 0 36.410156 256 A 219.58986 219.58986 0 0 0 256 475.58984 A 219.58986 219.58986 0 0 0 475.58984 256 A 219.58986 219.58986 0 0 0 256 36.410156 z M 256 143.52734 A 112.47285 112.47285 0 0 1 368.47266 256 A 112.47285 112.47285 0 0 1 256 368.47266 A 112.47285 112.47285 0 0 1 143.52734 256 A 112.47285 112.47285 0 0 1 256 143.52734 z"/><path fill="#fe7a58" fill-rule="evenodd" d="m 286.32598,331.77213 c -5.74074,5.51133 -5.41781,14.83073 0.77951,21.29771 l 3.48994,3.64179 39.25773,40.89481 0.006,0.005 L 439.66878,512 419.05453,418.11742 512,442.56397 402.18609,328.17054 362.92836,287.27574 c 0,0 -2.08047,-2.1993 -3.14143,-3.27885 -4.7687,-4.85225 -15.58878,-7.31423 -23.20201,-0.3147 z"/></svg>';

const escapeHtml = (value = '') => String(value).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

class WelcomeWindow {
  /** @param {object | (() => object)} config  a configuração (ou uma função que a devolve) */
  constructor(config) {
    this.window = null;
    this.getConfig = typeof config === 'function' ? config : () => config;
  }

  create() {
    this.window = new BrowserWindow({
      width: 780,
      height: 664,
      show: false,
      frame: false,
      transparent: true,
      alwaysOnTop: true,
      resizable: false,
      center: true,
      webPreferences: {
        nodeIntegration: false,
        contextIsolation: true,
        sandbox: true,
        preload: path.join(__dirname, '..', '..', 'preload', 'welcome-preload.js')
      }
    });
    this.load();
    this.window.once('ready-to-show', () => this.window.show());
    this.window.on('closed', () => { this.window = null; });
    return this.window;
  }

  load() {
    this.window.loadURL('data:text/html;charset=utf-8,' + encodeURIComponent(this.createHTML()));
  }

  /** O idioma mudou: refaz a página com os textos novos */
  reload() {
    if (this.window && !this.window.isDestroyed()) this.load();
  }

  /** Resultado do atalho Ctrl+Alt+A (para o exercício "Experimente") */
  notifyTried(result) {
    if (this.window && !this.window.isDestroyed()) this.window.webContents.send('welcome-tried', result);
  }

  createHTML() {
    const config = this.getConfig() || {};
    const lang = I18n.normalizeLanguage(config.language);
    const T = (key, vars) => I18n.t(lang, key, vars);
    const version = app.getVersion();

    // Dados para o script da página (o "<" escapado para não fechar o <script>)
    const data = {
      lang,
      theme: THEMES[config.theme] ? config.theme : 'soft',
      bibleVersion: config.bibleVersion,
      versionLanguage: Object.fromEntries(BIBLE_VERSIONS.map((v) => [v.id, v.language])),
      defaults: DEFAULT_VERSION_BY_LANGUAGE,
      themes: Object.fromEntries(Object.entries(THEMES).map(([id, theme]) => {
        const c = theme.colors;
        return [id, {
          bg: c.background, bg2: c.backgroundSecondary, surface: c.surface, header: c.header,
          text: c.textPrimary, text2: c.textSecondary, muted: c.textMuted,
          accent: c.accent, accentHover: c.accentHover, border: c.border, button: c.buttonBackground
        }];
      })),
      text: {
        copied: T('welcome.copied'),
        copy: T('welcome.copy'),
        waiting: T('welcome.tryWaiting'),
        ok: T('welcome.tryOk'),
        error: T('welcome.tryError', { example: T('welcome.tryRef') })
      }
    };
    const json = JSON.stringify(data).replace(/</g, '\\u003c');

    // Versões: primeiro as do idioma escolhido
    const languages = [lang, ...I18n.SUPPORTED_LANGUAGES.filter((l) => l !== lang)];
    const versionOptions = languages.map((l) => {
      const options = BIBLE_VERSIONS.filter((v) => v.language === l).map((v) => (
        `<option value="${escapeHtml(v.id)}"${v.id === config.bibleVersion ? ' selected' : ''}>${escapeHtml(v.name)}${v.scope === 'nt' ? ` (${escapeHtml(T('settings.versionNt'))})` : ''}</option>`
      )).join('');
      return options ? `<optgroup label="${escapeHtml(I18n.LANGUAGE_NAMES[l])}">${options}</optgroup>` : '';
    }).join('');

    const languageButtons = I18n.SUPPORTED_LANGUAGES.map((l) => (
      `<button type="button" class="seg-btn${l === lang ? ' active' : ''}" data-lang="${l}">${escapeHtml(I18n.LANGUAGE_NAMES[l])}</button>`
    )).join('');

    const themeCards = Object.keys(THEMES).map((id) => (
      `<button type="button" class="theme-card" data-theme="${id}">
        <span class="mini" data-mini="${id}">
          <span class="mini-head"><i></i><b></b></span>
          <span class="mini-line"></span><span class="mini-line"></span><span class="mini-line short"></span>
        </span>
        <span class="theme-name">${escapeHtml(T(`themes.${id}`))}</span>
      </button>`
    )).join('');

    return `<!DOCTYPE html>
<html lang="${lang}">
<head>
  <meta charset="UTF-8">
  <meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data:; font-src data:; base-uri 'none'; form-action 'none'">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>${escapeHtml(T('welcome.windowTitle'))}</title>
  <style>
    * { margin: 0; padding: 0; box-sizing: border-box; }
    html, body { height: 100%; overflow: hidden; font-family: 'Inter', 'Segoe UI', sans-serif; font-size: 14px; }
    body { background: transparent; padding: 10px; color: var(--text); }
    button, select, input { font: inherit; color: inherit; }
    .window {
      height: 100%; display: flex; flex-direction: column; overflow: hidden;
      background: var(--bg); border-radius: 16px; border: 1px solid var(--border);
      box-shadow: 0 22px 60px rgba(0, 0, 0, .35);
      transition: background .25s, color .25s;
    }
    /* Cabeçalho (arrasta a janela) */
    .header {
      -webkit-app-region: drag; display: flex; align-items: center; gap: 16px;
      padding: 18px 22px; background: linear-gradient(135deg, #272c42 0%, #1b1f32 100%); color: #f8f9ff;
    }
    .header svg { width: 52px; height: 52px; padding: 6px; border-radius: 14px; background: rgba(255,255,255,.94); flex: 0 0 auto; }
    .header h1 { font-size: 21px; font-weight: 700; }
    .header p { font-size: 13px; opacity: .8; margin-top: 3px; }
    .header .ver { margin-left: auto; align-self: flex-start; font-size: 11px; opacity: .6; white-space: nowrap; }
    .close { -webkit-app-region: no-drag; align-self: flex-start; border: 0; background: transparent; color: #f8f9ff; opacity: .65; font-size: 20px; line-height: 1; width: 28px; height: 28px; border-radius: 8px; cursor: pointer; }
    .close:hover { opacity: 1; background: rgba(255,255,255,.12); }

    .content { flex: 1; min-height: 0; overflow-y: auto; padding: 18px 20px; display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); gap: 14px; align-content: start; }
    .card { background: var(--surface); border: 1px solid var(--border); border-radius: 14px; padding: 16px; transition: background .25s; }
    .card h2 { font-size: 13px; font-weight: 700; text-transform: uppercase; letter-spacing: .06em; color: var(--text2); display: flex; align-items: center; gap: 8px; margin-bottom: 12px; }
    .card h2 .n { width: 20px; height: 20px; border-radius: 50%; background: var(--accent); color: #fff; font-size: 11px; display: inline-grid; place-items: center; letter-spacing: 0; }
    .field + .field { margin-top: 14px; }
    .label { display: block; font-size: 12px; font-weight: 600; color: var(--muted); margin-bottom: 6px; }
    .stack { display: flex; flex-direction: column; gap: 14px; }

    .seg { display: grid; grid-template-columns: repeat(3, 1fr); gap: 4px; padding: 3px; border-radius: 10px; background: var(--button); border: 1px solid var(--border); }
    .seg-btn { border: 0; background: transparent; padding: 8px 4px; border-radius: 8px; font-weight: 600; cursor: pointer; color: var(--text2); }
    .seg-btn:hover { color: var(--text); }
    .seg-btn.active { background: var(--accent); color: #fff; }
    select { width: 100%; padding: 9px 10px; border-radius: 10px; border: 1px solid var(--border); background: var(--bg2); color: var(--text); }
    select option, select optgroup { background: var(--bg2); color: var(--text); }

    .themes { display: grid; grid-template-columns: repeat(3, 1fr); gap: 8px; }
    .theme-card { border: 2px solid transparent; background: transparent; border-radius: 12px; padding: 4px; cursor: pointer; display: flex; flex-direction: column; gap: 6px; align-items: stretch; }
    .theme-card:hover { border-color: var(--border); }
    .theme-card.active { border-color: var(--accent); }
    .theme-name { font-size: 12px; font-weight: 600; text-align: center; color: var(--text2); }
    .theme-card.active .theme-name { color: var(--accent); }
    .mini { display: flex; flex-direction: column; gap: 5px; height: 64px; border-radius: 8px; padding: 0 0 8px; overflow: hidden; border: 1px solid rgba(127,127,127,.25); }
    .mini-head { display: flex; align-items: center; gap: 5px; height: 16px; padding: 0 7px; }
    .mini-head i { width: 6px; height: 6px; border-radius: 50%; }
    .mini-head b { width: 34%; height: 4px; border-radius: 2px; opacity: .8; }
    .mini-line { height: 4px; margin: 0 8px; border-radius: 2px; opacity: .55; }
    .mini-line.short { width: 45%; }

    .switch { display: flex; align-items: center; gap: 12px; cursor: pointer; }
    .switch input { position: absolute; opacity: 0; pointer-events: none; }
    .switch .track { width: 38px; height: 22px; border-radius: 999px; background: var(--button); border: 1px solid var(--border); position: relative; flex: 0 0 auto; transition: background .2s; }
    .switch .track::after { content: ''; position: absolute; top: 2px; left: 2px; width: 16px; height: 16px; border-radius: 50%; background: var(--text2); transition: transform .2s, background .2s; }
    .switch input:checked + .track { background: var(--accent); border-color: var(--accent); }
    .switch input:checked + .track::after { transform: translateX(16px); background: #fff; }
    .switch input:focus-visible + .track { outline: 2px solid var(--accent); outline-offset: 2px; }
    .switch strong { display: block; font-size: 13px; }
    .switch small { display: block; font-size: 12px; color: var(--muted); }

    /* Experimente */
    .try { display: flex; flex-direction: column; border-color: color-mix(in srgb, var(--accent) 45%, var(--border)); background: linear-gradient(160deg, color-mix(in srgb, var(--accent) 12%, var(--surface)) 0%, var(--surface) 55%); }
    .steps { list-style: none; display: flex; flex-direction: column; gap: 10px; counter-reset: s; margin-bottom: 14px; }
    .steps li { display: grid; grid-template-columns: 24px 1fr; gap: 8px; line-height: 1.45; color: var(--text); counter-increment: s; }
    .steps li::before { content: counter(s); width: 22px; height: 22px; border-radius: 50%; border: 1.5px solid var(--accent); color: var(--accent); font-size: 12px; font-weight: 700; display: grid; place-items: center; }
    .steps small { color: var(--muted); font-size: 12px; }
    kbd { font-family: inherit; font-size: 12px; font-weight: 700; padding: 1px 7px; border-radius: 6px; border: 1px solid var(--border); border-bottom-width: 2px; background: var(--bg2); color: var(--text); white-space: nowrap; }
    .refbox { display: flex; gap: 6px; }
    .refbox input { flex: 1; min-width: 0; font-size: 20px; font-weight: 700; padding: 10px 12px; border-radius: 10px; border: 1px solid var(--border); background: var(--bg2); color: var(--text); font-family: Georgia, 'Times New Roman', serif; }
    .refbox input:focus { outline: 2px solid var(--accent); outline-offset: 0; }
    .btn { border: 0; border-radius: 10px; padding: 0 16px; font-weight: 700; cursor: pointer; background: var(--accent); color: #fff; white-space: nowrap; }
    .btn:hover { background: var(--accentHover); }
    .shortcut { margin-top: 14px; display: flex; align-items: center; justify-content: center; gap: 6px; padding: 12px; border-radius: 12px; border: 1px dashed var(--border); }
    .shortcut kbd { font-size: 17px; padding: 4px 12px; border-bottom-width: 3px; }
    .shortcut span { color: var(--muted); font-weight: 700; }
    .status { margin-top: 12px; min-height: 42px; font-size: 13px; line-height: 1.4; padding: 10px 12px; border-radius: 10px; color: var(--text2); background: var(--button); display: flex; align-items: center; gap: 10px; }
    .status .dot { width: 10px; height: 10px; border-radius: 50%; background: var(--muted); flex: 0 0 auto; }
    .status.waiting .dot { background: var(--accent); animation: pulse 1.2s infinite; }
    .status.ok { background: rgba(16,185,129,.14); color: var(--text); }
    .status.ok .dot { background: #10b981; }
    .status.error { background: rgba(239,68,68,.14); color: var(--text); }
    .status.error .dot { background: #ef4444; }
    @keyframes pulse { 0%, 100% { box-shadow: 0 0 0 0 color-mix(in srgb, var(--accent) 60%, transparent); } 50% { box-shadow: 0 0 0 6px transparent; } }

    .footer { display: flex; align-items: center; gap: 14px; padding: 14px 20px; border-top: 1px solid var(--border); background: var(--bg2); }
    .footer p { font-size: 12px; color: var(--muted); line-height: 1.45; }
    .start { margin-left: auto; padding: 12px 30px; font-size: 15px; box-shadow: 0 8px 20px color-mix(in srgb, var(--accent) 40%, transparent); }

    .content::-webkit-scrollbar { width: 8px; }
    .content::-webkit-scrollbar-thumb { background: var(--border); border-radius: 4px; }
  </style>
</head>
<body>
  <div class="window">
    <header class="header">
      ${LOGO}
      <div>
        <h1>${escapeHtml(T('welcome.windowTitle'))}</h1>
        <p>${escapeHtml(T('welcome.subtitle'))}</p>
      </div>
      <span class="ver">${escapeHtml(T('welcome.firstInstall', { version }))}</span>
      <button class="close" id="close" title="${escapeHtml(T('welcome.start'))}">×</button>
    </header>

    <main class="content">
      <div class="stack">
        <section class="card">
          <h2><span class="n">1</span>${escapeHtml(T('welcome.stepLanguage'))}</h2>
          <div class="field">
            <span class="label">${escapeHtml(T('settings.language'))}</span>
            <div class="seg" id="langs">${languageButtons}</div>
          </div>
          <div class="field">
            <label class="label" for="version">${escapeHtml(T('settings.version'))}</label>
            <select id="version">${versionOptions}</select>
          </div>
        </section>

        <section class="card">
          <h2><span class="n">2</span>${escapeHtml(T('settings.theme'))}</h2>
          <div class="themes" id="themes">${themeCards}</div>
          <label class="switch field">
            <input type="checkbox" id="autolaunch"${config.autoLaunch !== false ? ' checked' : ''}>
            <span class="track"></span>
            <span><strong>${escapeHtml(T('settings.autoLaunch'))}</strong><small>${escapeHtml(T('settings.autoLaunchDesc'))}</small></span>
          </label>
        </section>
      </div>

      <section class="card try">
        <h2><span class="n">3</span>${escapeHtml(T('welcome.tryTitle'))}</h2>
        <ol class="steps">
          <li><span>${T('welcome.tryStep1')}</span></li>
          <li><span>${T('welcome.tryStep2')}</span></li>
          <li><span>${T('welcome.tryStep3')}<br><small>${escapeHtml(T('welcome.tryAnywhere'))}</small></span></li>
        </ol>
        <div class="refbox">
          <input id="ref" type="text" value="${escapeHtml(T('welcome.tryRef'))}" spellcheck="false" autocomplete="off" aria-label="${escapeHtml(T('welcome.tryRef'))}">
          <button class="btn" id="copy" type="button">${escapeHtml(T('welcome.copy'))}</button>
        </div>
        <div class="shortcut"><kbd>Ctrl</kbd><span>+</span><kbd>Alt</kbd><span>+</span><kbd>A</kbd></div>
        <div class="status" id="status"><span class="dot"></span><span id="status-text">${escapeHtml(T('welcome.tryIdle'))}</span></div>
      </section>
    </main>

    <footer class="footer">
      <p>${escapeHtml(T('welcome.changeLater'))}<br>${escapeHtml(T('welcome.credits', { author: 'Danilson Gomes' }))}</p>
      <button class="btn start" id="start" type="button">${escapeHtml(T('welcome.start'))}</button>
    </footer>
  </div>

  <script>
    const DATA = ${json};
    const api = window.welcomeAPI;
    const $ = (id) => document.getElementById(id);
    let theme = DATA.theme;
    let bibleVersion = DATA.bibleVersion;

    // Tema: a própria janela muda logo de cor (pré-visualização ao vivo)
    function applyTheme(id) {
      const c = DATA.themes[id] || DATA.themes.soft;
      const root = document.documentElement.style;
      Object.entries(c).forEach(([key, value]) => root.setProperty('--' + key, value));
      document.querySelectorAll('.theme-card').forEach((b) => b.classList.toggle('active', b.dataset.theme === id));
    }
    document.querySelectorAll('[data-mini]').forEach((mini) => {
      const c = DATA.themes[mini.dataset.mini];
      mini.style.background = c.bg;
      mini.querySelector('.mini-head').style.background = c.header;
      mini.querySelector('.mini-head i').style.background = c.accent;
      mini.querySelector('.mini-head b').style.background = c.text;
      mini.querySelectorAll('.mini-line').forEach((line) => { line.style.background = c.text2; });
    });
    applyTheme(theme);

    $('themes').addEventListener('click', (event) => {
      const card = event.target.closest('.theme-card');
      if (!card || card.dataset.theme === theme) return;
      theme = card.dataset.theme;
      applyTheme(theme);
      api.updateConfig({ theme });
    });

    // Idioma: a Bíblia acompanha (se a versão atual for de outra língua); a janela é refeita
    $('langs').addEventListener('click', (event) => {
      const button = event.target.closest('[data-lang]');
      if (!button || button.dataset.lang === DATA.lang) return;
      const language = button.dataset.lang;
      const updates = { language };
      if (DATA.versionLanguage[bibleVersion] !== language && DATA.defaults[language]) updates.bibleVersion = DATA.defaults[language];
      document.querySelectorAll('.seg-btn').forEach((b) => b.classList.toggle('active', b === button));
      api.updateConfig(updates);
    });

    $('version').addEventListener('change', async (event) => {
      const wanted = event.target.value;
      const config = await api.updateConfig({ bibleVersion: wanted });
      bibleVersion = config?.bibleVersion || bibleVersion;
      event.target.value = bibleVersion;   // se a base não abriu, volta à anterior
    });

    $('autolaunch').addEventListener('change', (event) => api.updateConfig({ autoLaunch: event.target.checked }));

    // Experimente: copiar a referência e esperar pelo Ctrl+Alt+A
    function setStatus(kind, text) {
      $('status').className = 'status ' + kind;
      $('status-text').textContent = text;
    }
    let copyTimer = null;
    $('copy').addEventListener('click', () => {
      const text = $('ref').value.trim();
      if (!text) { $('ref').focus(); return; }
      api.copyText(text);
      $('copy').textContent = DATA.text.copied;
      clearTimeout(copyTimer);
      copyTimer = setTimeout(() => { $('copy').textContent = DATA.text.copy; }, 1800);
      setStatus('waiting', DATA.text.waiting);
    });
    // Ctrl+C no campo também conta
    $('ref').addEventListener('copy', () => setStatus('waiting', DATA.text.waiting));
    $('ref').addEventListener('focus', () => $('ref').select());

    api.onTried((result) => {
      if (result && result.ok) setStatus('ok', DATA.text.ok.replace('{reference}', result.reference || ''));
      else setStatus('error', DATA.text.error);
    });

    const close = () => window.close();
    $('start').addEventListener('click', close);
    $('close').addEventListener('click', close);
    document.addEventListener('keydown', (event) => { if (event.key === 'Escape') close(); });
  </script>
</body>
</html>`;
  }

  show() {
    if (this.window && !this.window.isDestroyed()) {
      this.window.show();
      this.window.focus();
    }
  }

  close() {
    if (this.window && !this.window.isDestroyed()) {
      this.window.close();
    }
  }
}

module.exports = WelcomeWindow;
