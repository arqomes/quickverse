// src/modules/quickword/quickword-window.js - Janela do Módulo 2 (QuickWord)
const { BrowserWindow, app, Menu } = require('electron');
const path = require('path');
const fs = require('fs');

// Ícone colorido. O nome é novo de propósito: o Windows guarda os ícones da barra de
// tarefas pelo caminho do ficheiro, e "quickword.ico" ficou em cache com o logo cinzento.
function getQuickWordIcon() {
  const candidates = app.isPackaged
    ? [path.join(process.resourcesPath, 'quickword-app.ico'), path.join(app.getAppPath(), 'src', 'assets', 'quickword-app.ico')]
    : [path.join(app.getAppPath(), 'build', 'quickword-app.ico'), path.join(app.getAppPath(), 'src', 'assets', 'quickword-app.ico')];
  return candidates.find((candidate) => fs.existsSync(candidate)) || null;
}

// Altura da faixa de cima onde ficam os botões nativos (minimizar, maximizar, fechar)
const TITLEBAR_HEIGHT = 34;

class QuickWordWindow {
  constructor({ getConfig, saveConfig }) {
    this.window = null;
    this.getConfig = getConfig;
    this.saveConfig = saveConfig;
    this.pendingTarget = null;
    this.ready = false;
  }

  isOpen() {
    return !!(this.window && !this.window.isDestroyed());
  }

  /** Abre (ou traz para a frente) e, se indicado, vai para uma referência */
  async open(target = null) {
    if (this.isOpen()) {
      if (this.window.isMinimized()) this.window.restore();
      this.window.show();
      this.window.focus();
      if (target) this.navigate(target);
      return this.window;
    }

    this.pendingTarget = target;
    this.ready = false;

    const config = this.getConfig();
    const pos = config.lastPosition?.quickword || {};
    const icon = getQuickWordIcon();

    this.window = new BrowserWindow({
      width: pos.width || 1100,
      height: pos.height || 760,
      x: pos.x,
      y: pos.y,
      minWidth: 640,
      minHeight: 420,
      show: false,
      title: 'QuickWord',
      icon: icon || undefined,
      autoHideMenuBar: true,
      backgroundColor: '#1a1a1a',
      // Sem a barra de título do Windows (o logo já está na barra lateral):
      // ficam só os botões da janela, com as cores do tema (ver qw-titlebar-colors)
      titleBarStyle: 'hidden',
      titleBarOverlay: { color: '#1f1f1f', symbolColor: '#e6e6e6', height: TITLEBAR_HEIGHT },
      webPreferences: {
        nodeIntegration: false,
        contextIsolation: true,
        sandbox: true,
        spellcheck: true,
        preload: path.join(app.getAppPath(), 'src', 'preload', 'quickword-preload.js')
      }
    });
    this.window.setMenuBarVisibility(false);
    this.setupSpellcheck(config.language);

    // No Windows, o QuickWord aparece na barra de tarefas como programa próprio,
    // com o seu ícone, separado da janela do QuickVerse.
    if (process.platform === 'win32' && icon) {
      const relaunch = app.isPackaged
        ? `"${process.execPath}" --quickword`
        : `"${process.execPath}" "${app.getAppPath()}" --quickword`;
      try {
        this.window.setAppDetails({
          appId: 'com.quickverse.quickword',
          appIconPath: icon,
          relaunchCommand: relaunch,
          relaunchDisplayName: 'QuickWord'
        });
      } catch (error) {
        console.warn('[QW] setAppDetails falhou:', error.message);
      }
    }

    if (pos.maximized) this.window.maximize();

    let saveTimer = null;
    const save = () => {
      clearTimeout(saveTimer);
      saveTimer = setTimeout(() => this.savePosition(), 400);
    };
    this.window.on('resize', save);
    this.window.on('move', save);
    this.window.on('maximize', save);
    this.window.on('unmaximize', save);
    this.window.on('close', () => {
      clearTimeout(saveTimer);
      this.savePosition();
    });
    this.window.on('closed', () => {
      this.window = null;
      this.ready = false;
      this.onClosed?.();
    });

    this.window.once('ready-to-show', () => {
      this.window.show();
      this.window.focus();
    });

    await this.window.loadFile(path.join(__dirname, 'quickword.html'));
    return this.window;
  }

  /**
   * Verificação ortográfica (editor e sermões): línguas do QuickVerse, com a da
   * interface primeiro, e menu do botão direito com sugestões e "Adicionar ao dicionário".
   */
  setupSpellcheck(language) {
    const contents = this.window.webContents;
    const wanted = {
      pt: ['pt-BR', 'pt-PT', 'pt'],
      en: ['en-US', 'en-GB', 'en'],
      es: ['es-ES', 'es-419', 'es-MX', 'es']
    };
    try {
      const available = contents.session.availableSpellCheckerLanguages || [];
      const order = [language, ...['pt', 'en', 'es'].filter((code) => code !== language)];
      const chosen = order
        .map((code) => (wanted[code] || []).find((tag) => available.includes(tag)))
        .filter(Boolean)
        .slice(0, 3);
      if (chosen.length) contents.session.setSpellCheckerLanguages(chosen);
    } catch (error) {
      console.warn('[QW] Verificação ortográfica:', error.message);
    }

    const texts = {
      pt: { add: 'Adicionar ao dicionário', none: 'Sem sugestões', cut: 'Cortar', copy: 'Copiar', paste: 'Colar', all: 'Selecionar tudo', verse: 'Inserir versículo…' },
      en: { add: 'Add to dictionary', none: 'No suggestions', cut: 'Cut', copy: 'Copy', paste: 'Paste', all: 'Select all', verse: 'Insert verse…' },
      es: { add: 'Añadir al diccionario', none: 'Sin sugerencias', cut: 'Cortar', copy: 'Copiar', paste: 'Pegar', all: 'Seleccionar todo', verse: 'Insertar versículo…' }
    };
    contents.on('context-menu', (_event, params) => {
      if (!params.isEditable) return;
      const tr = texts[this.getConfig()?.language] || texts.pt;
      const items = [];
      if (params.misspelledWord) {
        params.dictionarySuggestions.slice(0, 6).forEach((suggestion) => {
          items.push({ label: suggestion, click: () => contents.replaceMisspelling(suggestion) });
        });
        if (!params.dictionarySuggestions.length) items.push({ label: tr.none, enabled: false });
        items.push({ label: tr.add, click: () => contents.session.addWordToSpellCheckerDictionary(params.misspelledWord) });
        items.push({ type: 'separator' });
      }
      // Só no texto do editor (contenteditable), não nos campos de formulário
      if (params.formControlType === 'none') {
        items.push({ label: tr.verse, click: () => contents.send('qw-insert-verse', { x: params.x, y: params.y }) });
        items.push({ type: 'separator' });
      }
      items.push(
        { label: tr.cut, role: 'cut', enabled: params.editFlags.canCut },
        { label: tr.copy, role: 'copy', enabled: params.editFlags.canCopy },
        { label: tr.paste, role: 'paste', enabled: params.editFlags.canPaste },
        { type: 'separator' },
        { label: tr.all, role: 'selectAll' }
      );
      Menu.buildFromTemplate(items).popup({ window: this.window });
    });
  }

  /** O renderer pede o destino inicial quando termina de arrancar */
  takePendingTarget() {
    this.ready = true;
    const target = this.pendingTarget;
    this.pendingTarget = null;
    return target;
  }

  navigate(target) {
    if (!this.isOpen()) return;
    if (!this.ready) {
      this.pendingTarget = target;
      return;
    }
    this.window.webContents.send('qw-navigate', target);
  }

  /** Cores dos botões da janela, para combinarem com o tema do QuickWord */
  setTitleBarColors({ color, symbolColor } = {}) {
    if (!this.isOpen() || typeof this.window.setTitleBarOverlay !== 'function') return;
    const valid = (value) => typeof value === 'string' && /^#[0-9a-f]{6}$/i.test(value);
    if (!valid(color) || !valid(symbolColor)) return;
    try {
      this.window.setTitleBarOverlay({ color, symbolColor, height: TITLEBAR_HEIGHT });
    } catch (error) {
      console.warn('[QW] setTitleBarOverlay:', error.message);
    }
  }

  send(channel, data) {
    if (this.isOpen()) this.window.webContents.send(channel, data);
  }

  savePosition() {
    if (!this.isOpen()) return;
    const config = this.getConfig();
    const maximized = this.window.isMaximized();
    const bounds = maximized ? (config.lastPosition?.quickword || {}) : this.window.getBounds();
    config.lastPosition = {
      ...(config.lastPosition || {}),
      quickword: {
        x: bounds.x,
        y: bounds.y,
        width: bounds.width,
        height: bounds.height,
        maximized
      }
    };
    this.saveConfig(config);
  }
}

module.exports = QuickWordWindow;
module.exports.getQuickWordIcon = getQuickWordIcon;
