// src/modules/welcome/welcome-window.js - Janela de Boas-vindas (Primeira InstalaÃ§Ã£o)
const { BrowserWindow, app } = require('electron');
const path = require('path');
const I18n = require('../../shared/i18n');

class WelcomeWindow {
  constructor(config) {
    this.window = null;
    this.config = config;
  }

  create() {
    this.window = new BrowserWindow({
      width: 700,
      height: 600,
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
        preload: path.join(app.getAppPath(), 'src', 'preload', 'modulo1-preload.js')
      }
    });

    const html = this.createHTML();
    this.window.loadURL('data:text/html;charset=utf-8,' + encodeURIComponent(html));

    this.window.once('ready-to-show', () => {
      this.window.show();
    });

    return this.window;
  }

  createHTML() {
    const lang = I18n.normalizeLanguage(this.config?.language);
    const T = (key, vars) => I18n.t(lang, key, vars);
    const version = app.getVersion();

    return `
<!DOCTYPE html>
<html lang="${lang}">
<head>
  <meta charset="UTF-8">
  <meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data:; font-src data:; base-uri 'none'; form-action 'none'">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>${T('welcome.windowTitle')}</title>
  <style>
    * { margin: 0; padding: 0; box-sizing: border-box; }
    html, body { height: 100%; overflow: hidden; font-family: 'Inter', 'Segoe UI', 'Nunito Sans', sans-serif; }
    body { background: transparent; padding: 10px; color: #1f2234; }
    .window-container {
      background: linear-gradient(135deg, #f8f9fe 0%, #f0f2fb 100%);
      border-radius: 18px;
      overflow: hidden;
      box-shadow: 0 25px 70px rgba(31, 34, 50, 0.25);
      display: flex;
      flex-direction: column;
      height: 100%;
      border: 1px solid rgba(31, 34, 50, 0.08);
    }
    .header {
      background: linear-gradient(135deg, #272c42 0%, #1b1f32 100%);
      padding: 32px 42px;
      text-align: center;
      color: #f8f9ff;
    }
    .logo { margin-bottom: 12px; }
    .logo svg {
      width: 72px;
      height: 72px;
      padding: 8px;
      border-radius: 18px;
      background: rgba(255, 255, 255, 0.92);
      filter: drop-shadow(0 6px 16px rgba(0, 0, 0, 0.35));
    }
    .header h1 { font-size: 30px; font-weight: 700; letter-spacing: 0.5px; margin-bottom: 6px; }
    .slogan { font-size: 14px; font-weight: 600; opacity: 0.9; letter-spacing: 1px; text-transform: uppercase; margin-bottom: 6px; }
    .version { font-size: 14px; opacity: 0.85; font-weight: 500; }
    .content {
      flex: 1;
      padding: 40px;
      overflow-y: auto;
      color: #1f2234;
    }
    .content::-webkit-scrollbar { width: 8px; }
    .content::-webkit-scrollbar-track { background: rgba(31, 34, 50, 0.08); }
    .content::-webkit-scrollbar-thumb { background: rgba(31, 34, 50, 0.18); border-radius: 4px; }
    .section { margin-bottom: 28px; }
    .section h2 {
      font-size: 20px;
      color: #ff8e47;
      margin-bottom: 12px;
      display: flex;
      align-items: center;
      gap: 10px;
    }
    .section h2::before { content: '✶'; font-size: 16px; }
    .section p { line-height: 1.7; color: #4f556e; margin-bottom: 12px; }
    .section ul { margin-left: 20px; margin-top: 12px; color: #4f556e; line-height: 1.6; }
    .section li { margin-bottom: 8px; }
    .author-box {
      background: rgba(255, 255, 255, 0.75);
      padding: 20px;
      border-radius: 12px;
      text-align: center;
      color: #2a2e44;
      margin: 18px 0;
      border: 1px solid rgba(31, 34, 50, 0.06);
    }
    .author-box h3 { font-size: 18px; color: #ff8e47; margin-bottom: 6px; }
    .shortcut-box {
      background: rgba(38, 42, 63, 0.08);
      padding: 22px;
      border-radius: 14px;
      text-align: center;
      margin: 24px 0;
      border: 1px dashed rgba(38, 42, 63, 0.15);
    }
    .shortcut-box h3 { font-size: 18px; margin-bottom: 8px; color: #1f2234; }
    .shortcut {
      font-size: 32px;
      font-weight: 700;
      letter-spacing: 2px;
      color: #262a3f;
    }
    .highlight {
      background: rgba(255, 142, 71, 0.12);
      padding: 18px;
      border-radius: 12px;
      border-left: 4px solid #ff8e47;
      color: #4f556e;
      margin-top: 12px;
    }
    .highlight strong { color: #ff6f1c; }
    .muted { font-size: 14px; opacity: 0.8; }
    .footer {
      padding: 22px 40px;
      background: #ffffff;
      display: flex;
      justify-content: center;
      border-top: 1px solid rgba(31, 34, 50, 0.08);
    }
    .btn-start {
      background: linear-gradient(135deg, #ff8e47 0%, #ff6f1c 100%);
      border: none;
      color: #ffffff;
      padding: 14px 42px;
      border-radius: 12px;
      cursor: pointer;
      font-weight: 700;
      font-size: 16px;
      transition: all 0.3s;
      box-shadow: 0 12px 24px rgba(255, 111, 28, 0.35);
    }
    .btn-start:hover { transform: translateY(-2px); box-shadow: 0 18px 30px rgba(255, 111, 28, 0.45); }
    .btn-start:active { transform: translateY(0); }
  </style>
</head>
<body>
  <div class="window-container">
    <div class="header">
      <div class="logo">
        <svg viewBox="0 0 512 512" class="app-logo"><path fill="#2c5aa0" fill-rule="evenodd" d="M 256 36.410156 A 219.58986 219.58986 0 0 0 36.410156 256 A 219.58986 219.58986 0 0 0 256 475.58984 A 219.58986 219.58986 0 0 0 475.58984 256 A 219.58986 219.58986 0 0 0 256 36.410156 z M 256 143.52734 A 112.47285 112.47285 0 0 1 368.47266 256 A 112.47285 112.47285 0 0 1 256 368.47266 A 112.47285 112.47285 0 0 1 143.52734 256 A 112.47285 112.47285 0 0 1 256 143.52734 z"/><path fill="#fe7a58" fill-rule="evenodd" d="m 286.32598,331.77213 c -5.74074,5.51133 -5.41781,14.83073 0.77951,21.29771 l 3.48994,3.64179 39.25773,40.89481 0.006,0.005 L 439.66878,512 419.05453,418.11742 512,442.56397 402.18609,328.17054 362.92836,287.27574 c 0,0 -2.08047,-2.1993 -3.14143,-3.27885 -4.7687,-4.85225 -15.58878,-7.31423 -23.20201,-0.3147 z"/></svg>
      </div>
      <h1>QuickVerse</h1>
      <p class="slogan">${T('app.slogan')}</p>
      <div class="version">${T('welcome.firstInstall', { version })}</div>
    </div>

    <div class="content">
      <div class="author-box">
        <h3>${T('welcome.developedBy')}</h3>
        <p><strong>Danilson Gomes</strong></p>
        <p class="muted">${T('welcome.projectDesc')}</p>
      </div>

      <div class="section">
        <h2>${T('welcome.versionsTitle')}</h2>
        <p>${T('welcome.versionsText')}</p>
        <p class="muted">${T('welcome.versionsNote')}</p>
      </div>

      <div class="section">
        <h2>${T('welcome.howTitle')}</h2>
        <ul>
          <li><strong>1.</strong> ${T('welcome.how1')}</li>
          <li><strong>2.</strong> ${T('welcome.how2')}</li>
          <li><strong>3.</strong> ${T('welcome.how3')}</li>
        </ul>
        <p>${T('welcome.howDone')}</p>
      </div>

      <div class="shortcut-box">
        <h3>${T('welcome.shortcutTitle')}</h3>
        <div class="shortcut">Ctrl + Alt + A</div>
      </div>

      <div class="section">
        <h2>${T('welcome.featuresTitle')}</h2>
        <ul>
          <li>${T('welcome.f1')}</li>
          <li>${T('welcome.f2')}</li>
          <li>${T('welcome.f3')}</li>
          <li>${T('welcome.f4')}</li>
          <li>${T('welcome.f5')}</li>
        </ul>
      </div>

      <div class="highlight">
        <p><strong>${T('welcome.freeTitle')}</strong> ${T('welcome.freeText')}</p>
        <p style="margin-top: 12px;"><strong>${T('welcome.sourceTitle')}</strong> ${T('welcome.sourceText')}</p>
      </div>

      <div class="section">
        <h2>${T('welcome.supportTitle')}</h2>
        <p>${T('welcome.supportText')}</p>
        <p style="margin-top: 8px;">✉️ Email: <strong style="color: #c83737;">arqomes@gmail.com</strong></p>
      </div>
    </div>

    <div class="footer">
      <button class="btn-start" onclick="window.close()">
        ${T('welcome.start')}
      </button>
    </div>
  </div>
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
}

module.exports = WelcomeWindow;


