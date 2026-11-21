// src/shared/utils/shortcuts.js - Gerenciamento de atalhos globais

const { globalShortcut, clipboard } = require('electron');
const { parseReference, parseDetachedReference } = require('./bible-parser');
const ReferenceService = require('./reference-service');

const escapeHtml = (value = '') => String(value).replace(/[&<>"]/g, (char) => {
  return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[char] || char;
});

/**
 * @param {object} deps
 * @param {() => object} deps.getModulo1Window  devolve a janela principal atual
 * @param {object} deps.dbManager
 * @param {() => Promise<BrowserWindow>} deps.ensureMainWindow
 * @param {(key: string, vars?: object) => string} deps.translate  textos no idioma atual
 * @param {(resolution: object) => object} deps.buildVersePayload
 * @param {(result: { ok: boolean, reference?: string }) => void} [deps.onResult]  avisado a cada uso
 */
function register({ getModulo1Window, dbManager, ensureMainWindow, translate, buildVersePayload, onResult }) {
  const tr = typeof translate === 'function' ? translate : (key) => key;
  const report = (result) => { try { onResult?.(result); } catch (error) { console.error('[SHORTCUT] onResult:', error); } };
  console.log('[SHORTCUTS] Registrando atalhos globais...');

  const registered = globalShortcut.register('Control+Alt+A', async () => {
    console.log('\n==========================================');
    console.log('[SHORTCUT] Ctrl+Alt+A pressionado!');

    try {
      const clipboardText = clipboard.readText().trim();
      console.log('[SHORTCUT] Texto do clipboard:', clipboardText);

      const mainWindow = await getActiveWindow(getModulo1Window?.(), ensureMainWindow);
      if (!assertWindow(mainWindow, 'inicializacao do atalho')) {
        console.log('==========================================\n');
        return;
      }

      if (!clipboardText) {
        console.log('[SHORTCUT] Clipboard vazio.');
        revealWindow(mainWindow, 'clipboard vazio');
        console.log('==========================================\n');
        return;
      }

      const parsed = parseReference(clipboardText);
      console.log('[SHORTCUT] Resultado do parse:', parsed);

      if (!parsed) {
        const detached = parseDetachedReference(clipboardText);

        if (detached) {
          if (revealWindow(mainWindow, 'entrada manual')) {
            mainWindow.webContents.send('manual-reference-requested', {
              ...detached,
              raw: clipboardText
            });
          }
          report({ ok: false });
          console.log('==========================================\n');
          return;
        }

        console.log('[SHORTCUT] Referência inválida.');
        report({ ok: false });
        if (revealWindow(mainWindow, 'retorno de erro')) {
          mainWindow.webContents.send('update-verse', {
            reference: tr('errors.notFoundTitle'),
            text: `<div class="error">${tr('errors.invalidReference', { ref: escapeHtml(clipboardText) })}<br><br>${tr('errors.examples')}</div>`,
            error: true
          });
        }
        console.log('==========================================\n');
        return;
      }

      const resolution = await ReferenceService.resolveReference(dbManager, parsed);

      if (!resolution.ok || !resolution.text) {
        console.log('[DATABASE] Nenhum resultado encontrado.');
        report({ ok: false });
        if (revealWindow(mainWindow, 'retorno de referencia nao encontrada')) {
          const versesLabel = parsed.segments.length
            ? parsed.segments.map((seg) => (seg.start === seg.end ? `${seg.start}` : `${seg.start}-${seg.end}`)).join(', ')
            : tr('errors.fullChapter');

          const activeVersion = dbManager?.activeVariant;
          const ntOnlyHint = activeVersion?.scope === 'nt' ? `<br><br>${tr('errors.ntOnly')}` : '';

          mainWindow.webContents.send('update-verse', {
            reference: tr('errors.notFoundTitle'),
            text: `<div class="error">${tr('errors.notInDatabase', { version: escapeHtml(activeVersion?.name || '') })}<br><br>${tr('errors.book')}: ${escapeHtml(parsed.bookOriginal || parsed.book)}<br>${tr('errors.chapter')}: ${parsed.chapter}<br>${tr('errors.verses')}: ${versesLabel}${ntOnlyHint}</div>`,
            error: true
          });
        }
        console.log('==========================================\n');
        return;
      }

      console.log('[SHORTCUT] Referência formatada:', resolution.reference);

      if (revealWindow(mainWindow, 'exibicao da referencia')) {
        const payload = typeof buildVersePayload === 'function'
          ? buildVersePayload(resolution)
          : { reference: resolution.reference, text: resolution.text, isChapter: !!resolution.isChapter };
        mainWindow.webContents.send('update-verse', payload);
      }
      report({ ok: true, reference: resolution.reference });

      console.log('==========================================\n');
    } catch (error) {
      console.error('[SHORTCUT] ERRO FATAL:', error);
      console.log('==========================================\n');
    }
  });

  if (registered) {
    console.log('✅ Atalho Ctrl+Alt+A registrado com sucesso!');
  } else {
    console.error('❌ Falha ao registrar atalho Ctrl+Alt+A');
  }
}

async function getActiveWindow(modulo1Window, ensureMainWindow) {
  const win = modulo1Window?.window;
  if (win && !win.isDestroyed()) {
    return win;
  }

  if (typeof ensureMainWindow === 'function') {
    try {
      return await ensureMainWindow();
    } catch (error) {
      console.error('[WINDOW] Falha ao recriar a janela principal:', error);
      return null;
    }
  }

  console.warn('[WINDOW] Janela principal nao esta disponivel.');
  return null;
}

function assertWindow(win, context) {
  if (!win || win.isDestroyed()) {
    console.warn(`[WINDOW] Janela principal indisponivel durante ${context}.`);
    return false;
  }
  return true;
}

function revealWindow(win, context) {
  if (!assertWindow(win, context)) {
    return false;
  }

  if (typeof win.isMinimized === 'function' && win.isMinimized()) {
    win.restore();
  }

  win.show();
  if (typeof win.focus === 'function') {
    win.focus();
  }

  return true;
}

function unregisterAll() {
  globalShortcut.unregisterAll();
  console.log('[SHORTCUTS] Todos os atalhos globais foram removidos.');
}

module.exports = {
  register,
  unregisterAll
};
