// src/modules/modulo1/modulo1-window.js - Gerenciador da Janela do Módulo 1
const { BrowserWindow, app } = require('electron');
const path = require('path');

function getWindowIcon() {
  if (app && app.isPackaged) {
    return path.join(process.resourcesPath, 'quickverse-app.ico');
  }
  return path.join(app.getAppPath(), 'build', 'quickverse-app.ico');
}

class Modulo1Window {
  constructor(config, dbManager) {
    this.window = null;
    this.config = config;
    this.dbManager = dbManager;
  }

  async create() {
    const pos = this.config.lastPosition?.modulo1 || {};
    
    this.window = new BrowserWindow({
      width: pos.width || 600,
      height: pos.height || 480,
      minWidth: 300,
      x: pos.x,
      y: pos.y,
      show: false,
      frame: false,
      transparent: true,
      alwaysOnTop: !!this.config.alwaysOnTop,
      skipTaskbar: false,
      resizable: true,
      icon: getWindowIcon(),
      webPreferences: {
        nodeIntegration: false,
        contextIsolation: true,
        sandbox: true,
        preload: path.join(app.getAppPath(), 'src', 'preload', 'modulo1-preload.js')
      }
    });

    // Carregar o HTML
    await this.window.loadFile(path.join(__dirname, 'modulo1.html'));

    // Eventos da janela COM VERIFICAÇÃO
    this.window.on('move', () => {
      if (this.window && !this.window.isDestroyed()) {
        this.savePosition();
      }
    });
    
    this.window.on('resize', () => {
      if (this.window && !this.window.isDestroyed()) {
        this.savePosition();
      }
    });
    
    this.window.on('close', (event) => {
      if (app.isQuiting) {
        this.savePosition();
        return;
      }

      event.preventDefault();
      this.savePosition();
      this.window.hide();
    });

    this.window.on('closed', () => {
      this.window = null;
    });

    return this.window;
  }

  show() {
    if (this.window && !this.window.isDestroyed()) {
      this.window.show();
      this.window.focus();
    }
  }

  hide() {
    if (this.window && !this.window.isDestroyed()) {
      this.window.hide();
    }
  }

  updateVerse(verseData) {
    if (this.window && !this.window.isDestroyed()) {
      this.window.webContents.send('update-verse', verseData);
    }
  }

  savePosition() {
    // VERIFICAÇÃO ADICIONAL
    if (!this.window || this.window.isDestroyed()) {
      return;
    }

    try {
      const pos = this.window.getPosition();
      const size = this.window.getSize();
      
      if (!this.config.lastPosition) {
        this.config.lastPosition = {};
      }
      
      this.config.lastPosition.modulo1 = {
        x: pos[0],
        y: pos[1],
        width: size[0],
        height: size[1]
      };
    } catch (error) {
      // Ignorar erros ao salvar posição
      console.log('Aviso: Não foi possível salvar posição da janela');
    }
  }
}

module.exports = Modulo1Window;
