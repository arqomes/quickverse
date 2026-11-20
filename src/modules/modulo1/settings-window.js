// src/modules/modulo1/settings-window.js - Janela de Configurações (SEM SCROLLBAR TEMPORÁRIA)
const { BrowserWindow, app } = require('electron');
const path = require('path');
const { generateThemeCSS, getThemesList } = require('../../config/themes');
const I18n = require('../../shared/i18n');
const { BIBLE_VERSIONS } = require('../../shared/data/bible-versions');
const { TTS_VOICES } = require('../../shared/data/tts-voices');

const escapeHtml = (value = '') => String(value)
  .replace(/&/g, '&amp;')
  .replace(/</g, '&lt;')
  .replace(/>/g, '&gt;')
  .replace(/"/g, '&quot;');

class SettingsWindow {
  constructor(config) {
    this.window = null;
    this.config = config;
  }

  create() {
    if (this.window && !this.window.isDestroyed()) {
      this.window.show();
      this.window.focus();
      return this.window;
    }

    const pos = this.config.lastPosition?.settings || {};
    
    this.window = new BrowserWindow({
      width: pos.width || 600,
      height: pos.height || 500,
      minWidth: 300,
      x: pos.x,
      y: pos.y,
      show: false,
      frame: false,
      transparent: true,
      backgroundColor: '#00000000',
      alwaysOnTop: !!this.config.alwaysOnTop,
      skipTaskbar: false,
      resizable: true,
      minHeight: 400,
      webPreferences: {
        nodeIntegration: false,
        contextIsolation: true,
        sandbox: true,
        preload: path.join(app.getAppPath(), 'src', 'preload', 'modulo1-preload.js')
      }
    });

    const html = this.createHTML();
    this.window.loadURL('data:text/html;charset=utf-8,' + encodeURIComponent(html));

    this.window.on('move', () => this.savePosition());
    this.window.on('resize', () => this.savePosition());

    this.window.once('ready-to-show', () => {
      this.window.show();
    });

    return this.window;
  }

  reload() {
    if (this.window && !this.window.isDestroyed()) {
      this.window.loadURL('data:text/html;charset=utf-8,' + encodeURIComponent(this.createHTML()));
    }
  }

  buildVersionOptions(lang) {
    const T = (key) => I18n.t(lang, key);
    // A língua da interface aparece primeiro na lista
    const order = [lang, ...I18n.SUPPORTED_LANGUAGES.filter((code) => code !== lang)];
    return order.map((code) => {
      const options = BIBLE_VERSIONS
        .filter((version) => version.language === code)
        .map((version) => {
          const suffix = version.scope === 'nt' ? ` (${T('settings.versionNt')})` : '';
          const selected = version.id === this.config.bibleVersion ? 'selected' : '';
          return `<option value="${version.id}" ${selected}>${escapeHtml(version.name)}${suffix}</option>`;
        })
        .join('');
      return `<optgroup label="${I18n.LANGUAGE_NAMES[code]}">${options}</optgroup>`;
    }).join('');
  }

  /** Uma linha por língua: escolha da voz e botão para a ouvir */
  buildVoiceRows(lang) {
    const T = (key) => I18n.t(lang, key);
    const order = [lang, ...I18n.SUPPORTED_LANGUAGES.filter((code) => code !== lang)];
    return order.map((code) => {
      const options = TTS_VOICES
        .filter((voice) => voice.language === code)
        .map((voice) => {
          const label = voice.hd ? `${voice.name} · HD` : voice.name;
          return `<option value="${voice.id}" data-label="${escapeHtml(label)}">${escapeHtml(label)}</option>`;
        })
        .join('');
      return `
          <div class="setting-item voice-row">
            <div class="setting-label">${I18n.LANGUAGE_NAMES[code]}</div>
            <div class="voice-controls">
              <select data-voice-lang="${code}">${options}</select>
              <button class="btn-small" data-voice-test="${code}">▶ ${T('settings.voiceTest')}</button>
            </div>
          </div>`;
    }).join('');
  }

  createHTML() {
    const lang = I18n.normalizeLanguage(this.config.language);
    const T = (key, vars) => I18n.t(lang, key, vars);
    const themes = getThemesList();
    const themeCss = generateThemeCSS(this.config.theme || 'soft', this.config);
    const versionCredits = BIBLE_VERSIONS.reduce((acc, version) => {
      acc[version.id] = `${version.license} — ${version.attribution}`;
      return acc;
    }, {});
    const activeCredits = versionCredits[this.config.bibleVersion] || '';

    return `
<!DOCTYPE html>
<html lang="${lang}">
<head>
  <meta charset="UTF-8">
  <meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data:; font-src data:; base-uri 'none'; form-action 'none'">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>${T('settings.title')} - QuickVerse</title>
  <style id="dynamic-theme">
${themeCss}
  </style>
  <style>
    * { margin: 0; padding: 0; box-sizing: border-box; }
    html, body { 
      height: 100%; 
      overflow: hidden; 
      font-family: var(--font-family, 'Inter', sans-serif); 
      background: transparent;
    }
    body { 
      background: transparent; 
      padding: 0; 
      color: var(--text-primary); 
      font-size: var(--font-size, 15px); 
      line-height: var(--line-height, 1.6);
    }
    
    .window-container {
      background: var(--surface, var(--bg-primary));
      border: 1px solid var(--border);
      border-radius: 14px;
      overflow: hidden;
      box-shadow: none;
      display: flex;
      flex-direction: column;
      height: 100%;
    }
    
    .header {
      background: var(--header-bg);
      border-bottom: 1px solid var(--divider);
      padding: 12px 18px;
      display: flex;
      justify-content: space-between;
      align-items: center;
      -webkit-app-region: drag;
      flex-shrink: 0;
    }
    
    .header-left {
      display: flex;
      align-items: center;
      gap: 12px;
    }
    
    .icon-settings {
      width: 22px;
      height: 22px;
      stroke: var(--logo-color);
      stroke-width: 2;
      fill: none;
    }
    
    .title {
      font-size: 16px;
      font-weight: 700;
      color: var(--text-primary);
      letter-spacing: -0.3px;
    }
    
    .btn-close {
      background: transparent;
      border: none;
      width: 32px;
      height: 32px;
      border-radius: 6px;
      cursor: pointer;
      color: var(--text-secondary);
      display: flex;
      align-items: center;
      justify-content: center;
      transition: all 0.2s ease;
      -webkit-app-region: no-drag;
    }
    
    .btn-close:hover {
      background: var(--error);
      color: white;
    }
    
    .btn-close svg {
      width: 18px;
      height: 18px;
      stroke-width: 2;
    }
    
    /* CRÍTICO: Container de conteúdo SEM overflow visível inicialmente */
    .content {
      flex: 1;
      padding: 20px;
      overflow: hidden; /* Esconde scrollbar por padrão */
      display: flex;
      flex-direction: column;
      min-height: 0; /* Importante para flex shrinking */
    }
    
    /* Apenas quando necessário mostrar scrollbar */
    .content.scrollable {
      overflow-y: auto;
    }
    
    .settings-section {
      margin-bottom: 24px;
    }
    
    .section-header {
      display: flex;
      align-items: center;
      justify-content: space-between;
      padding: 12px 16px;
      background: var(--button-bg);
      border: 1px solid var(--border);
      border-radius: 10px;
      cursor: pointer;
      transition: all 0.2s ease;
      user-select: none;
    }
    
    .section-header:hover {
      background: var(--button-hover);
      border-color: var(--accent);
    }
    
    .section-title {
      font-size: 15px;
      font-weight: 600;
      color: var(--text-primary);
      display: flex;
      align-items: center;
      gap: 10px;
    }
    
    .section-icon {
      width: 20px;
      height: 20px;
      stroke-width: 2;
    }
    
    .section-toggle {
      width: 24px;
      height: 24px;
      display: flex;
      align-items: center;
      justify-content: center;
      color: var(--text-secondary);
      transition: transform 0.2s ease;
    }
    
    .section-toggle svg {
      width: 16px;
      height: 16px;
      stroke-width: 2;
    }
    
    .settings-section.collapsed .section-toggle {
      transform: rotate(-90deg);
    }
    
    .section-body {
      padding: 16px;
      background: var(--bg-secondary);
      border: 1px solid var(--border);
      border-top: none;
      border-radius: 0 0 10px 10px;
      margin-top: -1px;
      display: none;
    }
    
    .settings-section:not(.collapsed) .section-body {
      display: block;
    }
    
    .setting-item {
      display: flex;
      justify-content: space-between;
      align-items: center;
      padding: 12px 0;
      border-bottom: 1px solid var(--divider);
    }
    
    .setting-item:last-child {
      border-bottom: none;
    }
    
    .setting-label {
      font-size: 14px;
      color: var(--text-primary);
      font-weight: 500;
    }
    
    .setting-description {
      font-size: 12px;
      color: var(--text-secondary);
      margin-top: 4px;
    }
    
    select, input[type="number"] {
      background: var(--input-bg);
      border: 1px solid var(--input-border);
      padding: 8px 12px;
      border-radius: 6px;
      color: var(--text-primary);
      font-size: 14px;
      font-family: var(--font-family);
      cursor: pointer;
      transition: all 0.2s ease;
      min-width: 150px;
    }
    
    select:focus, input[type="number"]:focus {
      outline: none;
      border-color: var(--accent);
      box-shadow: 0 0 0 2px var(--highlight);
    }
    
    select option {
      background: var(--bg-primary);
      color: var(--text-primary);
    }

    .slider-control {
      display: flex;
      align-items: center;
      gap: 12px;
      width: 220px;
    }

    .slider-control input[type="range"] {
      flex: 1;
      accent-color: var(--accent);
      cursor: pointer;
    }

    .slider-value {
      min-width: 56px;
      text-align: right;
      font-weight: 600;
      color: var(--text-primary);
      font-size: 13px;
    }
    
    .toggle-switch {
      position: relative;
      width: 48px;
      height: 26px;
      background: var(--button-bg);
      border: 1px solid var(--border);
      border-radius: 13px;
      cursor: pointer;
      transition: all 0.3s ease;
    }
    
    .toggle-switch::before {
      content: '';
      position: absolute;
      top: 2px;
      left: 2px;
      width: 20px;
      height: 20px;
      background: var(--text-secondary);
      border-radius: 50%;
      transition: all 0.3s ease;
    }
    
    .toggle-switch.active {
      background: var(--accent);
      border-color: var(--accent);
    }
    
    .toggle-switch.active::before {
      left: 24px;
      background: white;
    }
    
    /* Scrollbar com cor consistente */
    .content::-webkit-scrollbar { 
      width: 8px; 
    }
    .content::-webkit-scrollbar-track { 
      background: var(--scrollbar-track); 
      border-radius: 4px; 
    }
    .content::-webkit-scrollbar-thumb { 
      background: var(--scrollbar-thumb); 
      border-radius: 4px; 
    }
    .content::-webkit-scrollbar-thumb:hover { 
      background: var(--scrollbar-thumb-hover); 
    }
    
    /* Rodapé */
    .footer {
      background: var(--footer-bg);
      border-top: 1px solid var(--divider);
      padding: 12px 18px;
      text-align: center;
      flex-shrink: 0;
    }
    
    .footer-line {
      font-size: 13px;
      color: var(--text-secondary);
      margin: 2px 0;
    }
    
    .footer-line:first-child {
      font-weight: 600;
      color: var(--text-primary);
    }
    
    .email-link {
      color: var(--accent);
      text-decoration: none;
      transition: color 0.2s ease;
    }
    
    .email-link:hover {
      color: var(--accent-hover);
      text-decoration: underline;
    }

    .setting-item.stacked {
      flex-direction: column;
      align-items: stretch;
      gap: 10px;
    }

    .setting-item.stacked select {
      width: 100%;
    }

    .version-credits {
      font-size: 12px;
      color: var(--text-secondary);
      line-height: 1.5;
    }

    .voice-intro {
      padding: 4px 0 6px;
    }

    .voice-row select {
      min-width: 170px;
    }

    .voice-controls {
      display: flex;
      align-items: center;
      gap: 8px;
    }

    .btn-small {
      background: var(--button-bg);
      border: 1px solid var(--border);
      color: var(--text-primary);
      border-radius: 6px;
      padding: 7px 12px;
      font-size: 13px;
      cursor: pointer;
      font-family: var(--font-family);
    }

    .update-buttons { display: flex; gap: 8px; flex-shrink: 0; }
    .btn-small:hover { background: var(--button-hover); }
    .btn-small:disabled { opacity: .5; cursor: default; }
    .btn-small.primary { background: var(--accent); border-color: var(--accent); color: #fff; }
    .hidden { display: none !important; }

    .hd-actions {
      display: flex;
      align-items: center;
      gap: 8px;
      flex-wrap: wrap;
    }

    .hd-bar {
      flex: 1;
      min-width: 160px;
      height: 8px;
      border-radius: 4px;
      background: var(--button-bg);
      overflow: hidden;
    }

    .hd-bar span {
      display: block;
      height: 100%;
      width: 0;
      background: var(--accent);
      transition: width .2s;
    }
  </style>
</head>
<body>
  <div class="window-container">
    <div class="header">
      <div class="header-left">
        <svg class="icon-settings" viewBox="0 0 24 24" fill="none">
          <path d="M12.22 2h-.44a2 2 0 0 0-2 2v.18a2 2 0 0 1-1 1.73l-.43.25a2 2 0 0 1-2 0l-.15-.08a2 2 0 0 0-2.73.73l-.22.38a2 2 0 0 0 .73 2.73l.15.1a2 2 0 0 1 1 1.72v.51a2 2 0 0 1-1 1.74l-.15.09a2 2 0 0 0-.73 2.73l.22.38a2 2 0 0 0 2.73.73l.15-.08a2 2 0 0 1 2 0l.43.25a2 2 0 0 1 1 1.73V20a2 2 0 0 0 2 2h.44a2 2 0 0 0 2-2v-.18a2 2 0 0 1 1-1.73l.43-.25a2 2 0 0 1 2 0l.15.08a2 2 0 0 0 2.73-.73l.22-.39a2 2 0 0 0-.73-2.73l-.15-.08a2 2 0 0 1-1-1.74v-.5a2 2 0 0 1 1-1.74l.15-.09a2 2 0 0 0 .73-2.73l-.22-.38a2 2 0 0 0-2.73-.73l-.15.08a2 2 0 0 1-2 0l-.43-.25a2 2 0 0 1-1-1.73V4a2 2 0 0 0-2-2z" stroke="currentColor" stroke-width="2"/>
          <circle cx="12" cy="12" r="3" stroke="currentColor" stroke-width="2"/>
        </svg>
        <span class="title">${T('settings.title')}</span>
      </div>
      <button class="btn-close" onclick="window.close()" title="${T('common.close')}">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor">
          <line x1="18" y1="6" x2="6" y2="18" stroke-width="2" stroke-linecap="round"/>
          <line x1="6" y1="6" x2="18" y2="18" stroke-width="2" stroke-linecap="round"/>
        </svg>
      </button>
    </div>
    
    <div class="content" id="content">
      <!-- Aparência -->
      <div class="settings-section collapsed" data-section="appearance">
        <div class="section-header">
          <div class="section-title">
            <svg class="section-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor">
              <circle cx="12" cy="12" r="5" stroke-width="2"/>
              <line x1="12" y1="1" x2="12" y2="3" stroke-width="2"/>
              <line x1="12" y1="21" x2="12" y2="23" stroke-width="2"/>
              <line x1="4.22" y1="4.22" x2="5.64" y2="5.64" stroke-width="2"/>
              <line x1="18.36" y1="18.36" x2="19.78" y2="19.78" stroke-width="2"/>
              <line x1="1" y1="12" x2="3" y2="12" stroke-width="2"/>
              <line x1="21" y1="12" x2="23" y2="12" stroke-width="2"/>
              <line x1="4.22" y1="19.78" x2="5.64" y2="18.36" stroke-width="2"/>
              <line x1="18.36" y1="5.64" x2="19.78" y2="4.22" stroke-width="2"/>
            </svg>
            ${T('settings.appearance')}
          </div>
          <div class="section-toggle">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor">
              <polyline points="6 9 12 15 18 9" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>
            </svg>
          </div>
        </div>
        <div class="section-body">
          <div class="setting-item">
            <div>
              <div class="setting-label">${T('settings.theme')}</div>
              <div class="setting-description">${T('settings.themeDesc')}</div>
            </div>
            <select id="theme-select">
              ${themes.map(theme => `<option value="${theme.id}" ${theme.id === this.config.theme ? 'selected' : ''}>${T('themes.' + theme.id)}</option>`).join('')}
            </select>
          </div>

          <div class="setting-item">
            <div>
              <div class="setting-label">${T('settings.fontSize')}</div>
              <div class="setting-description">${T('settings.fontSizeDesc')}</div>
            </div>
            <div class="slider-control">
              <input type="range" id="font-size-slider" min="12" max="24" value="${this.config.fontSize || 16}" />
              <span class="slider-value" id="font-size-value">${this.config.fontSize || 16}px</span>
            </div>
          </div>
          
          <div class="setting-item">
            <div>
              <div class="setting-label">${T('settings.lineHeight')}</div>
              <div class="setting-description">${T('settings.lineHeightDesc')}</div>
            </div>
            <div class="slider-control">
              <input type="range" id="line-height-slider" min="1.2" max="2.5" step="0.1" value="${this.config.lineHeight || 1.6}" />
              <span class="slider-value" id="line-height-value">${(this.config.lineHeight || 1.6).toFixed(1)}x</span>
            </div>
          </div>
        </div>
      </div>

      <!-- Janela -->
      <div class="settings-section collapsed" data-section="window">
        <div class="section-header">
          <div class="section-title">
            <svg class="section-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor">
              <rect x="3" y="3" width="18" height="18" rx="2" stroke-width="2"/>
              <line x1="3" y1="9" x2="21" y2="9" stroke-width="2"/>
            </svg>
            ${T('settings.window')}
          </div>
          <div class="section-toggle">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor">
              <polyline points="6 9 12 15 18 9" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>
            </svg>
          </div>
        </div>
        <div class="section-body">
          <div class="setting-item">
            <div>
              <div class="setting-label">${T('settings.alwaysOnTop')}</div>
              <div class="setting-description">${T('settings.alwaysOnTopDesc')}</div>
            </div>
            <div class="toggle-switch ${this.config.alwaysOnTop ? 'active' : ''}" id="always-on-top"></div>
          </div>
          
          <div class="setting-item">
            <div>
              <div class="setting-label">${T('settings.autoLaunch')}</div>
              <div class="setting-description">${T('settings.autoLaunchDesc')}</div>
            </div>
            <div class="toggle-switch ${this.config.autoLaunch ? 'active' : ''}" id="auto-launch"></div>
          </div>
        </div>
      </div>

      <!-- Bíblia -->
      <div class="settings-section collapsed" data-section="bible">
        <div class="section-header">
          <div class="section-title">
            <svg class="section-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor">
              <path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20" stroke-width="2"/>
              <path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z" stroke-width="2"/>
              <line x1="12" y1="6" x2="12" y2="10" stroke-width="2"/>
              <line x1="12" y1="14" x2="12" y2="18" stroke-width="2"/>
            </svg>
            ${T('settings.bible')}
          </div>
          <div class="section-toggle">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor">
              <polyline points="6 9 12 15 18 9" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>
            </svg>
          </div>
        </div>
        <div class="section-body">
          <div class="setting-item stacked">
            <div>
              <div class="setting-label">${T('settings.version')}</div>
              <div class="setting-description">${T('settings.versionDesc')}</div>
            </div>
            <select id="bible-version-select">
              ${this.buildVersionOptions(lang)}
            </select>
            <div class="version-credits" id="version-credits">${escapeHtml(activeCredits)}</div>
          </div>
        </div>
      </div>

      <!-- Voz -->
      <div class="settings-section collapsed" data-section="voice">
        <div class="section-header">
          <div class="section-title">
            <svg class="section-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor">
              <polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5" stroke-width="2" stroke-linejoin="round"/>
              <path d="M15.5 8.5a5 5 0 0 1 0 7M19 5a10 10 0 0 1 0 14" stroke-width="2" stroke-linecap="round"/>
            </svg>
            ${T('settings.voice')}
          </div>
          <div class="section-toggle">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor">
              <polyline points="6 9 12 15 18 9" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>
            </svg>
          </div>
        </div>
        <div class="section-body">
          <div class="setting-description voice-intro">${T('settings.voiceDesc')}</div>
          ${this.buildVoiceRows(lang)}
          <div class="setting-item">
            <div class="setting-label">${T('settings.voiceSpeed')}</div>
            <select id="voice-speed">
              ${[0.8, 0.9, 1, 1.1, 1.25, 1.5].map((s) => `<option value="${s}">${s}×</option>`).join('')}
            </select>
          </div>
          <div class="setting-item stacked hd-box">
            <div>
              <div class="setting-label">${T('settings.voiceHd')}</div>
              <div class="setting-description" id="hd-status"></div>
            </div>
            <div class="hd-actions">
              <div class="hd-bar hidden" id="hd-bar"><span id="hd-bar-fill"></span></div>
              <button class="btn-small primary hidden" id="hd-download">${T('settings.voiceHdDownload')}</button>
              <button class="btn-small hidden" id="hd-cancel">${T('settings.voiceHdCancel')}</button>
              <button class="btn-small hidden" id="hd-remove">${T('settings.voiceHdRemove')}</button>
            </div>
            <div class="version-credits">${T('settings.voiceCredits')}</div>
          </div>
        </div>
      </div>

      <!-- Idioma -->
      <div class="settings-section collapsed" data-section="language">
        <div class="section-header">
          <div class="section-title">
            <svg class="section-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor">
              <circle cx="12" cy="12" r="10" stroke-width="2"/>
              <line x1="2" y1="12" x2="22" y2="12" stroke-width="2"/>
              <path d="M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z" stroke-width="2"/>
            </svg>
            ${T('settings.language')}
          </div>
          <div class="section-toggle">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor">
              <polyline points="6 9 12 15 18 9" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>
            </svg>
          </div>
        </div>
        <div class="section-body">
          <div class="setting-item">
            <div>
              <div class="setting-label">${T('settings.interfaceLanguage')}</div>
              <div class="setting-description">${T('settings.interfaceLanguageDesc')}</div>
            </div>
            <select id="language-select">
              ${I18n.SUPPORTED_LANGUAGES.map((code) => `<option value="${code}" ${code === lang ? 'selected' : ''}>${I18n.LANGUAGE_NAMES[code]}</option>`).join('')}
            </select>
          </div>
        </div>
      </div>

      <!-- Suporte -->
      <div class="settings-section collapsed" data-section="support">
        <div class="section-header">
          <div class="section-title">
            <svg class="section-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor">
              <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" stroke-width="2"/>
            </svg>
            ${T('settings.support')}
          </div>
          <div class="section-toggle">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor">
              <polyline points="6 9 12 15 18 9" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>
            </svg>
          </div>
        </div>
        <div class="section-body">
          <div class="setting-item">
            <div>
              <div class="setting-label">${T('settings.contact')}</div>
              <div class="setting-description">
                ${T('settings.contactDesc')}<br>
                <a href="mailto:arqomes@gmail.com" class="email-link">arqomes@gmail.com</a>
              </div>
            </div>
          </div>
        </div>
      </div>

      <!-- Sobre -->
      <div class="settings-section collapsed" data-section="about">
        <div class="section-header">
          <div class="section-title">
            <svg class="section-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor">
              <circle cx="12" cy="12" r="10" stroke-width="2"/>
              <line x1="12" y1="16" x2="12" y2="12" stroke-width="2"/>
              <circle cx="12" cy="8" r="0.5" fill="currentColor" stroke-width="0"/>
            </svg>
            ${T('settings.about')}
          </div>
          <div class="section-toggle">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor">
              <polyline points="6 9 12 15 18 9" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>
            </svg>
          </div>
        </div>
        <div class="section-body">
          <div class="setting-item">
            <div>
              <div class="setting-label">QuickVerse</div>
              <div class="setting-description">${T('settings.aboutText', { version: app.getVersion() })}</div>
            </div>
          </div>
          <div class="setting-item">
            <div>
              <div class="setting-label">${T('update.title')}</div>
              <div class="setting-description" id="update-status"></div>
            </div>
            <div class="update-buttons">
              <button class="btn-small primary hidden" id="update-action" type="button"></button>
              <button class="btn-small" id="update-check" type="button">${T('update.checkNow')}</button>
            </div>
          </div>
        </div>
      </div>
    </div>
    
    <div class="footer">
      <div class="footer-line">QuickVerse v. ${app.getVersion()}</div>
      <div class="footer-line">Danilson Gomes</div>
    </div>
  </div>
  
  <script>
    let currentConfig = ${JSON.stringify(this.config).replace(/</g, '\\u003c')};

    // ---------- Atualizações ----------
    const updateStrings = ${JSON.stringify({
      checking: T('update.status.checking'), current: T('update.status.current'), available: T('update.status.available'),
      downloading: T('update.status.downloading'), ready: T('update.status.ready'), error: T('update.status.error'),
      unconfigured: T('update.unconfigured'), download: T('update.download'), install: T('update.restartNow'),
      content: T('update.contentUpdated')
    }).replace(/</g, '\\u003c')};
    function paintUpdate(status) {
      if (!status) return;
      const fill = (text) => text.replace('{version}', status.newVersion || '').replace('{percent}', status.percent || 0).replace('{error}', status.error || '');
      let text = updateStrings[status.phase] ? fill(updateStrings[status.phase]) : '';
      if (status.phase === 'current' && status.contentUpdated) text = updateStrings.content + ' ' + text;
      document.getElementById('update-status').textContent = text;
      document.getElementById('update-check').disabled = status.phase === 'checking' || status.phase === 'downloading';
      const action = document.getElementById('update-action');
      action.classList.toggle('hidden', status.phase !== 'available' && status.phase !== 'ready');
      action.textContent = status.phase === 'ready' ? updateStrings.install : updateStrings.download;
      action.onclick = () => (status.phase === 'ready' ? window.electronAPI.updateInstall() : window.electronAPI.updateDownload());
    }
    window.addEventListener('DOMContentLoaded', () => {
      document.getElementById('update-check').addEventListener('click', () => window.electronAPI.updateCheck());
      window.electronAPI.updateState().then(paintUpdate);
      window.electronAPI.onUpdateStatus(paintUpdate);
    });
    const contentEl = document.getElementById('content');
    
    // Função para calcular altura ideal da janela
    function calculateIdealHeight() {
      const minHeight = 400;
      const maxHeight = window.screen.availHeight - 100;
      const headerEl = document.querySelector('.header');
      const footerEl = document.querySelector('.footer');
      
      if (!contentEl || !headerEl || !footerEl) {
        return minHeight;
      }
      
      const previousFlex = contentEl.style.flex;
      const previousHeight = contentEl.style.height;
      const previousMinHeight = contentEl.style.minHeight;
      
      contentEl.style.flex = 'initial';
      contentEl.style.height = 'auto';
      contentEl.style.minHeight = 'auto';
      
      const contentHeight = contentEl.scrollHeight;
      
      contentEl.style.flex = previousFlex;
      contentEl.style.height = previousHeight;
      contentEl.style.minHeight = previousMinHeight;
      
      const totalHeight = headerEl.offsetHeight + contentHeight + footerEl.offsetHeight + 8; // 8px para padding do body
      return Math.min(Math.max(totalHeight, minHeight), maxHeight);
    }
    
    // Função para ajustar tamanho da janela
    function adjustWindowSize() {
      if (!contentEl) {
        return;
      }
      const idealHeight = calculateIdealHeight();
      
      // Verificar se precisa de scrollbar
      setTimeout(() => {
        if (contentEl.scrollHeight > contentEl.clientHeight) {
          contentEl.classList.add('scrollable');
        } else {
          contentEl.classList.remove('scrollable');
        }
      }, 50);
      
      // Enviar altura ideal para o processo principal
      if (window.electronAPI?.resizeSettingsWindow) {
        window.electronAPI.resizeSettingsWindow(idealHeight);
      }
    }
    
    // Função para verificar se precisa de scrollbar
    function checkScrollNeeded() {
      if (!contentEl) {
        return;
      }
      if (contentEl.scrollHeight > contentEl.clientHeight) {
        contentEl.classList.add('scrollable');
      } else {
        contentEl.classList.remove('scrollable');
      }
    }
    
    // Expandir/colapsar seções
    document.querySelectorAll('.section-header').forEach(header => {
      header.addEventListener('click', () => {
        const section = header.parentElement;
        section.classList.toggle('collapsed');
        
        // Ajustar tamanho da janela após expandir/colapsar
        setTimeout(() => {
          adjustWindowSize();
        }, 50);
      });
    });
    
    // Cada alteração envia só a chave mudada, para não sobrescrever
    // favoritos, histórico ou notas alterados noutra janela entretanto.
    async function saveSetting(updates) {
      Object.assign(currentConfig, updates);
      const saved = await window.electronAPI.updateConfig(updates);
      if (saved) {
        currentConfig = saved;
      }
      return saved;
    }

    // Tema
    document.getElementById('theme-select')?.addEventListener('change', async (e) => {
      await saveSetting({ theme: e.target.value });
    });

    // Versão da Bíblia
    const versionCredits = ${JSON.stringify(versionCredits).replace(/</g, '\\u003c')};
    const versionSelect = document.getElementById('bible-version-select');
    versionSelect?.addEventListener('change', async (e) => {
      const versionId = e.target.value;
      const saved = await saveSetting({ bibleVersion: versionId });
      const activeId = saved?.bibleVersion || versionId;
      versionSelect.value = activeId;
      const creditsEl = document.getElementById('version-credits');
      if (creditsEl) {
        creditsEl.textContent = versionCredits[activeId] || '';
      }
      adjustWindowSize();
    });

    // Idioma da interface (a janela é refeita pelo processo principal)
    document.getElementById('language-select')?.addEventListener('change', async (e) => {
      await saveSetting({ language: e.target.value });
    });
    
    // Tamanho de fonte
    const fontSizeSlider = document.getElementById('font-size-slider');
    const fontSizeValue = document.getElementById('font-size-value');
    fontSizeSlider?.addEventListener('input', async (e) => {
      const fontSize = parseInt(e.target.value, 10);
      if (fontSizeValue) {
        fontSizeValue.textContent = fontSize + 'px';
      }
      await saveSetting({ fontSize });
    });
    
    // Espaçamento de linha
    const lineHeightSlider = document.getElementById('line-height-slider');
    const lineHeightValue = document.getElementById('line-height-value');
    lineHeightSlider?.addEventListener('input', async (e) => {
      const lineHeight = parseFloat(e.target.value);
      if (lineHeightValue) {
        lineHeightValue.textContent = lineHeight.toFixed(1) + 'x';
      }
      await saveSetting({ lineHeight });
    });
    
    // Sempre no topo
    document.getElementById('always-on-top')?.addEventListener('click', async function() {
      this.classList.toggle('active');
      await saveSetting({ alwaysOnTop: this.classList.contains('active') });
    });
    
    // Iniciar com Windows
    document.getElementById('auto-launch')?.addEventListener('click', async function() {
      this.classList.toggle('active');
      await saveSetting({ autoLaunch: this.classList.contains('active') });
    });
    
    // Atualização de tema
    window.electronAPI?.onThemeChanged?.((data) => {
      if (data?.css) {
        document.getElementById('dynamic-theme').textContent = data.css;
      }
    });
    
    window.electronAPI?.onConfigUpdated?.((config) => {
      currentConfig = config;
    });
    
    // ---------- Voz (comum ao QuickVerse e ao QuickWord) ----------
    const voiceText = ${JSON.stringify({
      needsHd: T('settings.voiceNeedsHd'),
      installed: T('settings.voiceHdInstalled', { size: '{size}' }),
      missing: T('settings.voiceHdMissing', { size: '{size}' }),
      downloading: T('settings.voiceHdDownloading', { percent: '{percent}', done: '{done}', total: '{total}' }),
      confirmRemove: T('settings.voiceHdConfirmRemove', { size: '{size}' }),
      failed: T('settings.voiceHdFailed', { message: '{message}' }),
      samples: { pt: T('settings.voiceSample.pt'), en: T('settings.voiceSample.en'), es: T('settings.voiceSample.es') }
    }).replace(/</g, '\\u003c')};
    let voiceInfo = null;
    let voicePrefs = null;
    let hdDownloading = false;
    let testContext = null;
    let testSource = null;

    const fill = (text, vars) => Object.keys(vars).reduce((acc, key) => acc.split('{' + key + '}').join(vars[key]), text);
    const mb = (bytes) => Math.round(bytes / 1048576) + ' MB';

    function renderVoices() {
      if (!voiceInfo || !voicePrefs) return;
      document.querySelectorAll('select[data-voice-lang]').forEach((select) => {
        const lang = select.dataset.voiceLang;
        [...select.options].forEach((option) => {
          const voice = voiceInfo.voices.find((v) => v.id === option.value);
          const base = option.dataset.label;
          option.textContent = voice && !voice.available ? base + ' (' + voiceText.needsHd + ')' : base;
        });
        select.value = voicePrefs.voices[lang];
      });
      document.getElementById('voice-speed').value = String(voicePrefs.speed);

      const size = mb(voiceInfo.hd.totalBytes);
      const status = document.getElementById('hd-status');
      if (!hdDownloading) status.textContent = fill(voiceInfo.hd.installed ? voiceText.installed : voiceText.missing, { size });
      document.getElementById('hd-download').classList.toggle('hidden', voiceInfo.hd.installed || hdDownloading);
      document.getElementById('hd-remove').classList.toggle('hidden', !voiceInfo.hd.installed || hdDownloading);
      document.getElementById('hd-cancel').classList.toggle('hidden', !hdDownloading);
      document.getElementById('hd-bar').classList.toggle('hidden', !hdDownloading);
      adjustWindowSize();
    }

    async function loadVoices() {
      if (!window.electronAPI?.ttsVoices) return;
      [voiceInfo, voicePrefs] = await Promise.all([window.electronAPI.ttsVoices(), window.electronAPI.ttsGetPrefs()]);
      renderVoices();
    }

    document.querySelectorAll('select[data-voice-lang]').forEach((select) => {
      select.addEventListener('change', async () => {
        voicePrefs = await window.electronAPI.ttsSetPrefs({ voices: { [select.dataset.voiceLang]: select.value } });
        renderVoices();
      });
    });

    document.getElementById('voice-speed')?.addEventListener('change', async (e) => {
      voicePrefs = await window.electronAPI.ttsSetPrefs({ speed: Number(e.target.value) });
    });

    document.querySelectorAll('button[data-voice-test]').forEach((button) => {
      button.addEventListener('click', async () => {
        const lang = button.dataset.voiceTest;
        const voiceId = document.querySelector('select[data-voice-lang="' + lang + '"]').value;
        const voice = voiceInfo?.voices.find((v) => v.id === voiceId);
        if (!voice?.available) {
          document.querySelector('[data-section="voice"] .hd-box').scrollIntoView({ block: 'center', behavior: 'smooth' });
          return;
        }
        button.disabled = true;
        try {
          const result = await window.electronAPI.ttsSpeak({ voiceId, text: voiceText.samples[lang], speed: voicePrefs.speed });
          if (!result?.ok) return;
          if (!testContext) testContext = new AudioContext();
          if (testSource) { try { testSource.stop(); } catch (error) {} }
          const buffer = testContext.createBuffer(1, result.samples.length, result.sampleRate);
          buffer.copyToChannel(Float32Array.from(result.samples), 0);
          testSource = testContext.createBufferSource();
          testSource.buffer = buffer;
          testSource.connect(testContext.destination);
          testSource.start();
        } finally {
          button.disabled = false;
        }
      });
    });

    window.electronAPI?.onTtsDownloadProgress?.((progress) => {
      if (!hdDownloading) return;
      const percent = progress.total ? Math.floor((progress.done / progress.total) * 100) : 0;
      document.getElementById('hd-status').textContent = fill(voiceText.downloading, { percent, done: mb(progress.done), total: mb(progress.total) });
      document.getElementById('hd-bar-fill').style.width = percent + '%';
    });

    document.getElementById('hd-download')?.addEventListener('click', async () => {
      hdDownloading = true;
      document.getElementById('hd-bar-fill').style.width = '0%';
      renderVoices();
      const result = await window.electronAPI.ttsDownload();
      hdDownloading = false;
      await loadVoices();
      if (!result?.ok && !result?.canceled) {
        document.getElementById('hd-status').textContent = fill(voiceText.failed, { message: result?.message || '?' });
      }
    });

    document.getElementById('hd-cancel')?.addEventListener('click', () => window.electronAPI.ttsDownloadCancel());

    document.getElementById('hd-remove')?.addEventListener('click', async () => {
      if (!(await window.electronAPI.confirmDialog(fill(voiceText.confirmRemove, { size: mb(voiceInfo.hd.totalBytes) })))) return;
      await window.electronAPI.ttsRemoveHd();
      await loadVoices();
    });

    window.electronAPI?.onTtsVoicesChanged?.((info) => {
      voiceInfo = info;
      renderVoices();
    });

    loadVoices();

    // Verificar scroll inicial após carregamento
    window.addEventListener('load', () => {
      setTimeout(() => {
        adjustWindowSize();
      }, 100);
    });
    
    // Verificar scroll ao redimensionar
    window.addEventListener('resize', checkScrollNeeded);
  </script>
</body>
</html>
    `;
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

  savePosition() {
    if (this.window && !this.window.isDestroyed()) {
      const pos = this.window.getPosition();
      const size = this.window.getSize();
      
      if (!this.config.lastPosition) {
        this.config.lastPosition = {};
      }
      
      this.config.lastPosition.settings = {
        x: pos[0],
        y: pos[1],
        width: size[0],
        height: size[1]
      };
    }
  }
}

module.exports = SettingsWindow;
