// src/modules/modulo1/historico-window.js - Janela de Histórico (DESIGN ATUALIZADO)
const { BrowserWindow, app } = require('electron');
const path = require('path');
const { generateThemeCSS } = require('../../config/themes');
const I18n = require('../../shared/i18n');

class HistoricoWindow {
  constructor(config) {
    this.window = null;
    this.config = config;
  }

  create(history) {
    if (this.window && !this.window.isDestroyed()) {
      this.window.show();
      this.window.focus();
      this.updateHistory(history);
      return this.window;
    }

    const pos = this.config.lastPosition?.historico || {};
    
    this.window = new BrowserWindow({
      width: pos.width || 550,
      height: pos.height || 700,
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
      webPreferences: {
        nodeIntegration: false,
        contextIsolation: true,
        sandbox: true,
        preload: path.join(app.getAppPath(), 'src', 'preload', 'modulo1-preload.js')
      }
    });

    const html = this.createHTML(history);
    this.window.loadURL('data:text/html;charset=utf-8,' + encodeURIComponent(html));

    this.window.on('move', () => this.savePosition());
    this.window.on('resize', () => this.savePosition());

    this.window.once('ready-to-show', () => {
      this.window.show();
    });

    return this.window;
  }

  createHTML(history) {
    // O histórico guarda texto simples; escapa-se sempre para que nada dele seja lido como HTML
    const escapeHtml = (value = '') =>
      String(value)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');

    const lang = I18n.normalizeLanguage(this.config.language);
    const T = (key) => I18n.t(lang, key);
    const dateLocale = I18n.DATE_LOCALES[lang];
    const L = {
      empty: T('history.empty'),
      emptyHint: T('history.emptyHint'),
      copyVerse: T('history.copyVerse'),
      at: T('history.at'),
      confirmClear: T('history.confirmClear')
    };
    const emptyStateHTML = `<div class="empty-state"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor"><circle cx="12" cy="12" r="10" stroke-width="2"/><polyline points="12 6 12 12 16 14" stroke-width="2"/></svg><p>${L.empty}</p><span>${L.emptyHint}</span></div>`;

    const historicoHTML = history.length === 0
      ? emptyStateHTML
      : history.map(item => {
          const date = new Date(item.timestamp);
          const timeStr = date.toLocaleTimeString(dateLocale, { hour: '2-digit', minute: '2-digit' });
          const dateStr = date.toLocaleDateString(dateLocale, { day: '2-digit', month: '2-digit', year: 'numeric' });

          return `
            <div class="history-card">
              <div class="history-header">
                <span class="history-ref">${escapeHtml(item.ref)}</span>
                <div class="history-actions">
                  <button class="btn-copy-verse" data-ref="${escapeHtml(item.ref)}" data-text="${escapeHtml(item.texto)}" title="${escapeHtml(L.copyVerse)}">
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor">
                      <rect x="9" y="9" width="13" height="13" rx="2" ry="2" stroke-width="2"/>
                      <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" stroke-width="2"/>
                    </svg>
                  </button>
                </div>
              </div>
              <div class="history-text">${escapeHtml(item.texto)}</div>
              <div class="history-datetime">${dateStr} ${L.at} ${timeStr}</div>
            </div>
          `;
        }).join('');

    const themeCss = generateThemeCSS(this.config.theme || 'soft', this.config);

    return `
<!DOCTYPE html>
<html lang="${lang}">
<head>
  <meta charset="UTF-8">
  <meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data:; font-src data:; base-uri 'none'; form-action 'none'">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>${T('history.title')} - QuickVerse</title>
  <style id="dynamic-theme">
${themeCss}
  </style>
  <style>
    * { margin: 0; padding: 0; box-sizing: border-box; }
    html, body { height: 100%; overflow: hidden; font-family: var(--font-family, 'Inter', sans-serif); }
    body { background: transparent; padding: 0; color: var(--text-primary); font-size: var(--font-size, 15px); line-height: var(--line-height, 1.6); font-family: var(--font-family, 'Inter', sans-serif); }
    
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
      padding: 8px 12px;
      min-height: 40px;
      display: flex;
      justify-content: space-between;
      align-items: center;
      -webkit-app-region: drag;
    }
    
    .header-left {
      display: flex;
      align-items: center;
      gap: 8px;
    }
    
    .icon-history {
      width: 20px;
      height: 20px;
      stroke: var(--logo-color);
      stroke-width: 2;
      fill: none;
    }
    
    .title {
      font-size: 17px;
      font-weight: 700;
      color: var(--text-primary);
      letter-spacing: -0.2px;
    }
    
    .count {
      background: var(--accent);
      color: white;
      padding: 2px 8px;
      border-radius: 12px;
      font-size: 13px;
      font-weight: 600;
      margin-left: 8px;
    }
    
    .header-actions {
      display: flex;
      gap: 6px;
      -webkit-app-region: no-drag;
    }
    
    .btn-header {
      background: transparent;
      border: none;
      padding: 0;
      width: 28px;
      height: 28px;
      border-radius: 6px;
      cursor: pointer;
      color: var(--text-secondary);
      transition: color 0.2s ease, background 0.2s ease;
      display: flex;
      align-items: center;
      justify-content: center;
    }
    
    .btn-header svg {
      width: 16px;
      height: 16px;
      stroke-width: 2;
    }
    
    .btn-header:hover {
      background: var(--button-hover);
      color: var(--accent);
    }
    
    .btn-close {
      background: transparent;
      border: none;
      width: 28px;
      height: 28px;
      border-radius: 6px;
      cursor: pointer;
      color: var(--text-secondary);
      display: flex;
      align-items: center;
      justify-content: center;
      transition: all 0.2s ease;
    }
    
    .btn-close:hover {
      background: var(--error);
      color: white;
    }
    
    .btn-close svg {
      width: 16px;
      height: 16px;
      stroke-width: 2;
    }
    
    .content {
      flex: 1;
      padding: 20px;
      overflow-y: auto;
      display: flex;
      flex-direction: column;
      gap: 12px;
    }
    
    .empty-state {
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      height: 100%;
      text-align: center;
      color: var(--text-muted);
      padding: 40px;
    }
    
    .empty-state svg {
      width: 64px;
      height: 64px;
      margin-bottom: 20px;
      opacity: 0.3;
      stroke-width: 1.5;
    }
    
    .empty-state p {
      font-size: 16px;
      font-weight: 600;
      color: var(--text-secondary);
      margin-bottom: 8px;
    }
    
    .empty-state span {
      font-size: 14px;
    }
    
    .history-card {
      background: var(--surface);
      border: 1px solid var(--border);
      border-left: 4px solid var(--accent);
      border-radius: 12px;
      padding: 16px;
      transition: all 0.2s ease;
      animation: slideIn 0.3s ease;
    }
    
    @keyframes slideIn {
      from {
        opacity: 0;
        transform: translateY(10px);
      }
      to {
        opacity: 1;
        transform: translateY(0);
      }
    }
    
    .history-card:hover {
      background: var(--button-hover);
      transform: translateX(4px);
      box-shadow: 0 4px 12px rgba(0, 0, 0, 0.1);
    }
    
    .history-header {
      display: flex;
      justify-content: space-between;
      align-items: center;
      margin-bottom: 12px;
    }
    
    .history-ref {
      font-weight: 700;
      color: var(--accent);
      font-size: 15px;
      letter-spacing: -0.2px;
    }
    
    .history-actions {
      display: flex;
      gap: 6px;
    }
    
    .btn-copy-verse {
      background: transparent;
      border: 1px solid transparent;
      color: var(--text-secondary);
      width: 32px;
      height: 32px;
      border-radius: 8px;
      display: flex;
      align-items: center;
      justify-content: center;
      cursor: pointer;
      transition: all 0.2s ease;
    }
    
    .btn-copy-verse:hover {
      background: var(--button-hover);
      border-color: var(--accent);
      color: var(--accent);
    }
    
    .btn-copy-verse svg {
      width: 16px;
      height: 16px;
      stroke-width: 2;
    }
    
    .history-text {
      color: var(--text-primary);
      font-size: var(--font-size, 15px);
      line-height: var(--line-height, 1.6);
      margin-bottom: 10px;
      display: -webkit-box;
      -webkit-line-clamp: 3;
      -webkit-box-orient: vertical;
      overflow: hidden;
    }
    
    .history-datetime {
      font-size: 11px;
      color: var(--text-muted);
    }
    
    .content::-webkit-scrollbar { width: 8px; }
    .content::-webkit-scrollbar-track { background: var(--scrollbar-track); border-radius: 4px; }
    .content::-webkit-scrollbar-thumb { background: var(--scrollbar-thumb); border-radius: 4px; }
    .content::-webkit-scrollbar-thumb:hover { background: var(--scrollbar-thumb-hover); }
  </style>
</head>
<body>
  <div class="window-container">
    <div class="header">
      <div class="header-left">
        <svg class="icon-history" viewBox="0 0 24 24" fill="none">
          <circle cx="12" cy="12" r="10" stroke="currentColor" stroke-width="2"/>
          <polyline points="12 6 12 12 16 14" stroke="currentColor" stroke-width="2"/>
        </svg>
        <span class="title">
          ${T('history.title')}
          <span class="count" id="count">${history.length}</span>
        </span>
      </div>
      <div class="header-actions">
        <button class="btn-header" onclick="copyHistory()" title="${T('history.copyAll')}">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor">
            <rect x="9" y="9" width="13" height="13" rx="2" ry="2" stroke-width="2"/>
            <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" stroke-width="2"/>
          </svg>
        </button>
        <button class="btn-header" onclick="clearHistory()" title="${T('history.clear')}">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor">
            <polyline points="3 6 5 6 21 6" stroke-width="2"/>
            <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" stroke-width="2"/>
          </svg>
        </button>
        <button class="btn-close" onclick="window.close()" title="${T('common.close')}">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor">
            <line x1="18" y1="6" x2="6" y2="18"/>
            <line x1="6" y1="6" x2="18" y2="18"/>
          </svg>
        </button>
      </div>
    </div>
    <div class="content" id="content">
      ${historicoHTML}
    </div>
  </div>
  
  <script>
    let historyData = ${JSON.stringify(history).replace(/</g, '\\u003c')};
    const L = ${JSON.stringify(L)};
    const DATE_LOCALE = ${JSON.stringify(dateLocale)};
    const EMPTY_STATE_HTML = ${JSON.stringify(emptyStateHTML)};
    let currentTheme = ${JSON.stringify(this.config.theme || 'soft')};
    
    async function refreshTheme(theme = currentTheme) {
      if (!window.electronAPI?.getThemeCss) return;
      const css = await window.electronAPI.getThemeCss(theme);
      const styleTag = document.getElementById('dynamic-theme');
      if (styleTag && css) {
        styleTag.textContent = css;
        currentTheme = theme;
      }
    }
    
    function copyHistory() {
      window.electronAPI.copyHistory(historyData);
    }
    
    async function clearHistory() {
      if (await window.electronAPI.confirmDialog(L.confirmClear)) {
        window.electronAPI.clearHistory();
      }
    }
    
    function copyIndividualVerse(ref, text) {
      const fullText = ref + '\\n' + text;
      window.electronAPI.copyText(fullText);
      
      // Feedback visual temporário
      const buttons = document.querySelectorAll(\`.btn-copy-verse[data-ref="\${ref}"]\`);
      buttons.forEach(btn => {
        btn.style.background = 'var(--success)';
        btn.style.color = '#fff';
        btn.style.borderColor = 'var(--success)';
        setTimeout(() => {
          btn.style.background = '';
          btn.style.color = '';
          btn.style.borderColor = '';
        }, 800);
      });
    }
    
    function esc(value) {
      return String(value == null ? '' : value).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
    }

    function attachCopyHandlers() {
      document.querySelectorAll('.btn-copy-verse').forEach((btn) => {
        btn.addEventListener('click', (e) => {
          e.stopPropagation();
          const ref = btn.getAttribute('data-ref');
          const text = btn.getAttribute('data-text');
          if (ref && text) {
            copyIndividualVerse(ref, text);
          }
        });
      });
    }
    
    window.electronAPI.onHistoryUpdated((newHistory) => {
      historyData = newHistory;
      document.getElementById('count').textContent = newHistory.length;
      const content = document.getElementById('content');
      
      if (newHistory.length === 0) {
        content.innerHTML = EMPTY_STATE_HTML;
      } else {
        content.innerHTML = newHistory
          .map((item) => {
            const date = new Date(item.timestamp);
            const timeStr = date.toLocaleTimeString(DATE_LOCALE, { hour: '2-digit', minute: '2-digit' });
            const dateStr = date.toLocaleDateString(DATE_LOCALE, { day: '2-digit', month: '2-digit', year: 'numeric' });
            
            return (
              '<div class="history-card">' +
                '<div class="history-header">' +
                  '<span class="history-ref">' + esc(item.ref) + '</span>' +
                  '<div class="history-actions">' +
                    '<button class="btn-copy-verse" data-ref="' + esc(item.ref) + '" data-text="' + esc(item.texto) + '" title="' + esc(L.copyVerse) + '">' +
                      '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor">' +
                        '<rect x="9" y="9" width="13" height="13" rx="2" ry="2" stroke-width="2"/>' +
                        '<path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" stroke-width="2"/>' +
                      '</svg>' +
                    '</button>' +
                  '</div>' +
                '</div>' +
                '<div class="history-text">' + esc(item.texto) + '</div>' +
                '<div class="history-datetime">' + dateStr + ' ' + L.at + ' ' + timeStr + '</div>' +
              '</div>'
            );
          })
          .join('');
        
        attachCopyHandlers();
      }
    });
    
    window.electronAPI.onThemeChanged?.((data) => {
      if (data?.css) {
        document.getElementById('dynamic-theme').textContent = data.css;
        currentTheme = data.name || currentTheme;
      }
    });

    window.electronAPI.onConfigUpdated?.((config) => {
      if (config?.theme) {
        currentTheme = config.theme;
      }
      refreshTheme(currentTheme);
    });

    refreshTheme();
    attachCopyHandlers();
  </script>
</body>
</html>
    `;
  }

  updateHistory(history) {
    if (this.window && !this.window.isDestroyed()) {
      const html = this.createHTML(history);
      this.window.loadURL('data:text/html;charset=utf-8,' + encodeURIComponent(html));
    }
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
      
      this.config.lastPosition.historico = {
        x: pos[0],
        y: pos[1],
        width: size[0],
        height: size[1]
      };
    }
  }
}

module.exports = HistoricoWindow;
