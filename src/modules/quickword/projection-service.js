// src/modules/quickword/projection-service.js - Janela de projeção (igreja)
//
// Abre uma janela sem moldura, em ecrã inteiro, no monitor escolhido (ecrã 1, 2...).
// A aba Projeção do QuickWord envia os diapositivos por aqui; a janela de projeção
// só desenha (projection.html). O último diapositivo fica guardado para que a janela,
// ao abrir ou mudar de ecrã, mostre logo o que está no ar.

const { ipcMain, BrowserWindow, screen, app } = require('electron');
const path = require('path');

function register({ getQuickWord, t }) {
  let win = null;
  let displayId = null;
  let lastSlide = null;
  let ready = false;
  let hint = null;   // aviso de como sair, quando a projeção tapa o QuickWord

  const isOpen = () => !!(win && !win.isDestroyed());
  const notify = () => getQuickWord()?.send('proj-status', status());

  function displays() {
    const primary = screen.getPrimaryDisplay();
    // Ordem da esquerda para a direita, como o Windows numera os ecrãs
    return screen.getAllDisplays()
      .sort((a, b) => a.bounds.x - b.bounds.x || a.bounds.y - b.bounds.y)
      .map((d, index) => ({
        id: d.id,
        index: index + 1,
        primary: d.id === primary.id,
        width: Math.round(d.size.width * d.scaleFactor),
        height: Math.round(d.size.height * d.scaleFactor),
        label: d.label || ''
      }));
  }

  function status() {
    return { open: isOpen(), displayId: isOpen() ? displayId : null, displays: displays() };
  }

  /** Ecrã de destino: o pedido, senão o primeiro que não é o principal */
  function target(id) {
    const all = screen.getAllDisplays();
    return all.find((d) => d.id === id)
      || all.find((d) => d.id !== screen.getPrimaryDisplay().id)
      || screen.getPrimaryDisplay();
  }

  function place(display) {
    displayId = display.id;
    const { x, y, width, height } = display.bounds;
    win.setFullScreen(false);
    win.setBounds({ x, y, width, height });
    win.setFullScreen(true);
  }

  /** A projeção vai cobrir o ecrã onde está o QuickWord (um só monitor, ou escolha por engano)? */
  function coversQuickWord(display) {
    const qw = getQuickWord()?.window;
    if (!qw || qw.isDestroyed()) return false;
    return screen.getDisplayMatching(qw.getBounds()).id === display.id;
  }

  /** Sem roubar o foco: o técnico continua a trabalhar na janela do QuickWord.
      Se a projeção tapar essa janela, recebe o foco (para o Esc a fechar) e ensina a sair. */
  function reveal(display) {
    const same = coversQuickWord(display);
    if (same) { win.show(); win.focus(); } else win.showInactive();
    hint = same ? (t ? t('qw.proj.exitHint') : 'Esc') : null;
    if (ready) win.webContents.send('proj-hint', hint);
  }

  function open(id) {
    const display = target(id);
    if (isOpen()) {
      place(display);
      reveal(display);
      notify();
      return status();
    }
    ready = false;
    win = new BrowserWindow({
      x: display.bounds.x,
      y: display.bounds.y,
      width: display.bounds.width,
      height: display.bounds.height,
      frame: false,
      show: false,
      fullscreen: true,
      skipTaskbar: false,
      title: 'QuickWord — Projeção',
      backgroundColor: '#000000',
      autoHideMenuBar: true,
      webPreferences: {
        nodeIntegration: false,
        contextIsolation: true,
        sandbox: true,
        preload: path.join(app.getAppPath(), 'src', 'preload', 'projection-preload.js')
      }
    });
    displayId = display.id;
    win.setMenuBarVisibility(false);
    win.once('ready-to-show', () => {
      place(display);
      reveal(display);
    });
    win.on('closed', () => {
      win = null;
      ready = false;
      notify();
    });
    win.loadFile(path.join(__dirname, 'projection.html'));
    notify();
    return status();
  }

  function close() {
    if (isOpen()) win.close();
    return { ...status(), open: false };
  }

  function send(slide) {
    lastSlide = slide;
    if (isOpen() && ready) win.webContents.send('proj-slide', slide);
  }

  ipcMain.handle('proj-status', () => status());
  ipcMain.handle('proj-open', (_event, id) => open(Number(id) || null));
  ipcMain.handle('proj-close', () => close());
  ipcMain.on('proj-show', (_event, slide) => {
    if (slide && typeof slide === 'object') send(slide);
  });
  // A janela de projeção terminou de carregar: mostra o que está no ar
  ipcMain.on('proj-ready', (event) => {
    if (!isOpen() || event.sender !== win.webContents) return;
    ready = true;
    if (lastSlide) win.webContents.send('proj-slide', lastSlide);
    win.webContents.send('proj-hint', hint);
  });

  // Ligar/desligar um monitor: atualizar a lista na aba e não deixar a projeção perdida
  const changed = () => {
    if (isOpen() && !screen.getAllDisplays().some((d) => d.id === displayId)) place(target(null));
    notify();
  };
  // O módulo "screen" só pode ser usado depois de a aplicação estar pronta
  app.whenReady().then(() => {
    screen.on('display-added', changed);
    screen.on('display-removed', changed);
  });

  return { close, isOpen };
}

module.exports = { register };
