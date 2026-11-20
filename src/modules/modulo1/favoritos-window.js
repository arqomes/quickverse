// src/modules/modulo1/favoritos-window.js - Janela de Favoritos (DESIGN ATUALIZADO)
const { BrowserWindow, app } = require('electron');
const path = require('path');
const { generateThemeCSS } = require('../../config/themes');
const I18n = require('../../shared/i18n');

class FavoritosWindow {
  constructor(config) {
    this.window = null;
    this.config = config;
  }

  create(favorites) {
    if (this.window && !this.window.isDestroyed()) {
      this.window.show();
      this.window.focus();
      this.updateFavorites(favorites);
      return this.window;
    }

    const pos = this.config.lastPosition?.favoritos || {};
    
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

    const html = this.createHTML(favorites);
    this.window.loadURL('data:text/html;charset=utf-8,' + encodeURIComponent(html));

    this.window.on('move', () => this.savePosition());
    this.window.on('resize', () => this.savePosition());

    this.window.once('ready-to-show', () => {
      this.window.show();
    });

    return this.window;
  }


  createHTML(favorites) {
    const escapeHtml = (value = '') =>
      String(value)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');

    const lang = I18n.normalizeLanguage(this.config.language);
    const T = (key) => I18n.t(lang, key);
    const emptyStateHTML = `<div class="empty-state"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor"><path d="M6 2h12a2 2 0 0 1 2 2v18l-8-4-8 4V4a2 2 0 0 1 2-2z" stroke-width="2"/></svg><p>${escapeHtml(T('favorites.empty'))}</p><span>${escapeHtml(T('favorites.emptyHint'))}</span></div>`;
    const removeLabel = escapeHtml(T('favorites.remove'));

    const favoritosHTML = favorites.length === 0
      ? emptyStateHTML
      : favorites.map(fav => {
          const safeRef = escapeHtml(fav.ref || '');
          const safeText = escapeHtml(fav.texto || '');
          return `
          <div class="favorite-card" data-ref="${safeRef}">
            <div class="favorite-header">
              <span class="favorite-ref">${safeRef}</span>
              <button class="btn-remove" data-ref="${safeRef}" type="button" title="${removeLabel}">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor">
                  <polyline points="3 6 5 6 21 6" stroke-width="2"/>
                  <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" stroke-width="2"/>
                </svg>
              </button>
            </div>
            <div class="favorite-text">${safeText}</div>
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
  <title>${escapeHtml(T('favorites.title'))} - QuickVerse</title>
  <style id="dynamic-theme">
${themeCss}
  </style>
  <style>
    * { margin: 0; padding: 0; box-sizing: border-box; }
    html, body { height: 100%; overflow: hidden; font-family: var(--font-family, 'Inter', sans-serif); background: transparent; }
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
    .header-left { display: flex; align-items: center; gap: 8px; }
    .icon-bookmark { width: 20px; height: 20px; stroke: var(--logo-color); stroke-width: 1.8; fill: none; }
    .title { font-size: 17px; font-weight: 700; color: var(--text-primary); letter-spacing: -0.2px; }
    .count { background: var(--accent); color: #fff; padding: 2px 8px; border-radius: 12px; font-size: 13px; font-weight: 600; margin-left: 8px; }
    .btn-close {
      background: transparent;
      border: none;
      width: 28px; height: 28px; border-radius: 6px; cursor: pointer;
      color: var(--text-secondary); display: flex; align-items: center; justify-content: center;
      transition: background 0.2s ease, color 0.2s ease; -webkit-app-region: no-drag;
    }
    .btn-close:hover { background: var(--error); color: #fff; }
    .btn-close:focus-visible { outline: 2px solid var(--error); outline-offset: 2px; }
    .btn-close svg { width: 16px; height: 16px; stroke-width: 2; }
    .content { flex: 1; padding: 18px; overflow-y: auto; display: flex; flex-direction: column; gap: 12px; }
    .empty-state { display: flex; flex-direction: column; align-items: center; justify-content: center; height: 100%; text-align: center; color: var(--text-muted); padding: 40px; }
    .empty-state svg { width: 56px; height: 56px; margin-bottom: 16px; opacity: 0.4; }
    .favorite-card { 
      background: var(--surface); 
      border: 1px solid var(--border); 
      border-left: 4px solid var(--accent);
      border-radius: 12px; 
      padding: 16px; 
      cursor: pointer;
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
    .favorite-card:hover { 
      background: var(--button-hover);
      transform: translateX(4px);
      box-shadow: 0 4px 12px rgba(0, 0, 0, 0.1);
    }
    .favorite-header { display: flex; justify-content: space-between; align-items: center; margin-bottom: 10px; gap: 8px; }
    .favorite-ref { 
      font-size: 15px; 
      font-weight: 700; 
      color: var(--accent); 
      font-family: var(--font-family, 'Inter', sans-serif);
      letter-spacing: -0.2px;
    }
    .btn-remove { 
      border: 1px solid transparent; 
      background: transparent; 
      color: var(--text-secondary); 
      border-radius: 10px; 
      width: 36px; 
      height: 36px; 
      display: flex; 
      align-items: center; 
      justify-content: center; 
      cursor: pointer; 
      transition: all 0.2s ease; 
      -webkit-app-region: no-drag;
      flex-shrink: 0;
    }
    .btn-remove:hover { 
      background: rgba(220, 38, 38, 0.12); 
      border-color: var(--error); 
      color: var(--error); 
      transform: translateY(-1px); 
    }
    .btn-remove:focus-visible { outline: 2px solid var(--error); outline-offset: 2px; }
    .btn-remove svg { width: 18px; height: 18px; stroke-width: 2; }
    .favorite-text { 
      font-size: var(--font-size, 15px); 
      color: var(--text-primary); 
      line-height: var(--line-height, 1.6); 
      font-family: var(--font-family, 'Inter', sans-serif);
      display: -webkit-box;
      -webkit-line-clamp: 3;
      -webkit-box-orient: vertical;
      overflow: hidden;
    }
    
    /* Scrollbar igual ao histórico */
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
        <svg class="icon-bookmark" viewBox="0 0 24 24" fill="none">
          <path d="M6 2h12a2 2 0 0 1 2 2v18l-8-4-8 4V4a2 2 0 0 1 2-2z" stroke="currentColor" stroke-width="2"/>
        </svg>
        <span class="title">${escapeHtml(T('favorites.title'))}</span>
        <span class="count" id="count">${favorites.length}</span>
      </div>
      <button class="btn-close" onclick="window.close()" title="${escapeHtml(T('common.close'))}">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor">
          <line x1="18" y1="6" x2="6" y2="18" stroke-width="2" stroke-linecap="round"/>
          <line x1="6" y1="6" x2="18" y2="18" stroke-width="2" stroke-linecap="round"/>
        </svg>
      </button>
    </div>
    <div class="content" id="favorites-content">
      ${favoritosHTML}
    </div>
  </div>
  <script>
    let favoritesData = ${JSON.stringify(favorites).replace(/</g, '\\u003c')};
    const EMPTY_STATE_HTML = ${JSON.stringify(emptyStateHTML)};
    const REMOVE_LABEL = ${JSON.stringify(removeLabel)};
    let currentTheme = ${JSON.stringify(this.config.theme || 'soft')};
    const contentEl = document.getElementById('favorites-content');
    const countEl = document.getElementById('count');

    async function refreshTheme(theme = currentTheme) {
      if (!window.electronAPI?.getThemeCss) return;
      const css = await window.electronAPI.getThemeCss(theme);
      if (css) {
        document.getElementById('dynamic-theme').textContent = css;
        currentTheme = theme;
      }
    }

    function escapeHtml(value = '') {
      return String(value)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
    }

    function buildEmptyState() {
      return EMPTY_STATE_HTML;
    }

    function buildFavoritesMarkup(list) {
      if (!list || list.length === 0) {
        return buildEmptyState();
      }

      return list.map((fav) => {
        const safeRef = escapeHtml(fav?.ref || '');
        const safeText = escapeHtml(fav?.texto || '');
        return (
          '<div class="favorite-card" data-ref="' + safeRef + '">' +
            '<div class="favorite-header">' +
              '<span class="favorite-ref">' + safeRef + '</span>' +
              '<button class="btn-remove" data-ref="' + safeRef + '" type="button" title="' + REMOVE_LABEL + '">' +
                '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor">' +
                  '<polyline points="3 6 5 6 21 6" stroke-width="2"/>' +
                  '<path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" stroke-width="2"/>' +
                '</svg>' +
              '</button>' +
            '</div>' +
            '<div class="favorite-text">' + safeText + '</div>' +
          '</div>'
        );
      }).join('');
    }

    function attachEventHandlers() {
      // Evento de clique para abrir versículo
      document.querySelectorAll('.favorite-card').forEach((card) => {
        card.addEventListener('click', (event) => {
          // Não abrir se clicar no botão de remover
          if (event.target.closest('.btn-remove')) {
            return;
          }
          
          const ref = card.getAttribute('data-ref');
          if (ref && window.electronAPI?.openVerse) {
            window.electronAPI.openVerse(ref);
          }
        });
      });
      
      // Evento de clique para remover
      document.querySelectorAll('.btn-remove').forEach((button) => {
        button.addEventListener('click', (event) => {
          event.stopPropagation();
          const ref = button.getAttribute('data-ref');
          if (ref && window.electronAPI?.removeFavorite) {
            window.electronAPI.removeFavorite(ref);
          }
        });
      });
    }

    function renderFavorites(list) {
      if (!contentEl) return;
      contentEl.innerHTML = buildFavoritesMarkup(list);
      attachEventHandlers();
    }

    function updateFavorites(list) {
      favoritesData = Array.isArray(list) ? list : [];
      if (countEl) {
        countEl.textContent = favoritesData.length;
      }
      renderFavorites(favoritesData);
    }

    window.electronAPI?.onThemeChanged?.((data) => {
      if (data?.css) {
        document.getElementById('dynamic-theme').textContent = data.css;
        currentTheme = data.name || currentTheme;
      }
    });

    window.electronAPI?.onConfigUpdated?.((config) => {
      if (config?.theme) {
        currentTheme = config.theme;
      }
      refreshTheme(currentTheme);
    });

    window.electronAPI?.onFavoritesUpdated?.((list) => {
      updateFavorites(list);
    });

    refreshTheme();
    updateFavorites(favoritesData);
  </script>
</body>
</html>
    `;
  }

  updateFavorites(favorites) {
    if (this.window && !this.window.isDestroyed()) {
      const html = this.createHTML(favorites);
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
      
      this.config.lastPosition.favoritos = {
        x: pos[0],
        y: pos[1],
        width: size[0],
        height: size[1]
      };
    }
  }
}

module.exports = FavoritosWindow;
