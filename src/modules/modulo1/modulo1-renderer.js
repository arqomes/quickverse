// src/modules/modulo1/modulo1-renderer.js - Lógica do renderer (ATUALIZADO)

let currentConfig = {};
let currentReference = '';
let currentVerseText = '';
let notesExpanded = false;
let currentIsChapter = false;
let pendingManualReference = null;
let currentVersionId = null;      // versão em que o texto mostrado foi lido
let currentIsError = false;
let i18nStrings = {};
let currentLanguage = 'pt';
let bibleVersions = [];
const HIGHLIGHT_COLORS = [
  { id: 'sun', value: '#f7c948' },
  { id: 'rose', value: '#f97373' },
  { id: 'sea', value: '#3aaed8' },
  { id: 'forest', value: '#3cb179' },
  { id: 'lavender', value: '#b07cc6' }
];

// ==================== IDIOMA ====================
function t(key, vars) {
  let text = i18nStrings[key] ?? key;
  if (vars) {
    Object.keys(vars).forEach((name) => {
      text = text.split(`{${name}}`).join(String(vars[name]));
    });
  }
  return text;
}

async function loadI18n() {
  try {
    const result = await window.electronAPI.getI18n();
    i18nStrings = result?.strings || {};
    currentLanguage = result?.language || 'pt';
    applyTranslations();
  } catch (error) {
    console.error('[I18N] Erro ao carregar textos:', error);
  }
}

function applyTranslations() {
  document.documentElement.lang = currentLanguage;
  document.querySelectorAll('[data-i18n]').forEach((el) => {
    el.innerHTML = t(el.dataset.i18n);
  });
  document.querySelectorAll('[data-i18n-title]').forEach((el) => {
    el.setAttribute('title', t(el.dataset.i18nTitle));
  });
  document.querySelectorAll('[data-i18n-placeholder]').forEach((el) => {
    el.setAttribute('placeholder', t(el.dataset.i18nPlaceholder));
  });
  document.querySelectorAll('[data-i18n-aria-label]').forEach((el) => {
    el.setAttribute('aria-label', t(el.dataset.i18nAriaLabel));
  });
  document.querySelectorAll('.highlight-chip').forEach((chip) => {
    chip.setAttribute('title', t(`colors.${chip.dataset.color}`));
  });
  updateTranslationFlag();
}

async function loadBibleVersions() {
  try {
    const result = await window.electronAPI.getBibleVersions();
    bibleVersions = Array.isArray(result?.versions) ? result.versions : [];
  } catch (error) {
    console.error('[VERSIONS] Erro ao carregar versões:', error);
  }
}

function getVersionInfo(id) {
  return bibleVersions.find((version) => version.id === id) || null;
}
let lastContextMenuInfo = null;
let highlightPopoverState = null;

// ==================== INICIALIZAÇÃO ====================
document.addEventListener('DOMContentLoaded', async () => {
  console.log('[RENDERER] Inicializando...');
  
  // Carregar textos do idioma, versões disponíveis e configurações
  await loadI18n();
  await loadBibleVersions();
  await loadConfig();
  
  // Configurar event listeners
  setupEventListeners();
  setupContextMenu();
  setupHighlightPopover();
  
  // Configurar comunicação IPC
  setupIPC();
  
  // Carregar catálogo de livros
  await loadBookCatalog();

  // Convite discreto para apoiar o projeto (no máximo a cada 14 dias)
  maybeShowSupportNudge();
  window.addEventListener('focus', maybeShowSupportNudge);

  console.log('[RENDERER] Inicialização completa!');
});

window.addEventListener('beforeunload', () => {
  stopSpeech(true);
});

// ==================== CONFIGURAÇÕES ====================
async function loadConfig() {
  try {
    currentConfig = await window.electronAPI.getConfig();
    console.log('[CONFIG] Configurações carregadas:', currentConfig);
    if (!currentConfig.highlights || typeof currentConfig.highlights !== 'object') {
      currentConfig.highlights = {};
    }
    
    // Aplicar tema
    await applyTheme(currentConfig.theme || 'soft');
    
    // Aplicar configurações visuais
    applyVisualSettings();
    updateTranslationFlag();
    
    // Atualizar contador de favoritos
    updateBookmarksCount();
  } catch (error) {
    console.error('[CONFIG] Erro ao carregar configurações:', error);
  }
}

async function applyTheme(themeName) {
  try {
    const css = await window.electronAPI.getThemeCss(themeName);
    
    let styleTag = document.getElementById('dynamic-theme');
    if (!styleTag) {
      styleTag = document.createElement('style');
      styleTag.id = 'dynamic-theme';
      document.head.appendChild(styleTag);
    }
    
    styleTag.textContent = css;
    document.body.setAttribute('data-theme', themeName);
    
    console.log('[THEME] Tema aplicado:', themeName);
  } catch (error) {
    console.error('[THEME] Erro ao aplicar tema:', error);
  }
}

function applyVisualSettings() {
  if (currentConfig.fontSize) {
    document.documentElement.style.setProperty('--font-size', `${currentConfig.fontSize}px`);
  }
  
  if (currentConfig.lineHeight) {
    document.documentElement.style.setProperty('--line-height', currentConfig.lineHeight);
  }
  
  if (currentConfig.fontFamily) {
    document.documentElement.style.setProperty('--font-family', currentConfig.fontFamily);
  }
}

function updateTranslationFlag() {
  const flagEl = document.getElementById('translation-flag');
  if (!flagEl) {
    return;
  }
  const code = currentConfig.bibleVersion || 'KJA';
  const label = getVersionInfo(code)?.name || code;
  flagEl.textContent = t('main.welcome.versionLabel', { name: label });
}

async function saveConfig(updates) {
  try {
    currentConfig = { ...currentConfig, ...updates };
    await window.electronAPI.updateConfig(updates);
    console.log('[CONFIG] Configurações salvas:', updates);
  } catch (error) {
    console.error('[CONFIG] Erro ao salvar configurações:', error);
  }
}

// ==================== EVENT LISTENERS ====================
function setupEventListeners() {
  // Botões do header
  document.getElementById('btn-close')?.addEventListener('click', () => {
    window.electronAPI.closeWindow();
  });
  
  document.getElementById('btn-settings')?.addEventListener('click', () => {
    window.electronAPI.openSettingsWindow();
  });

  // QuickWord abre na passagem que está a ser mostrada (se houver)
  document.getElementById('btn-quickword')?.addEventListener('click', () => {
    window.electronAPI.openModulo2(currentReference && !currentIsError ? currentReference : null);
  });
  
  // Botões do footer
  document.getElementById('btn-copy')?.addEventListener('click', copyVerse);
  document.getElementById('btn-bookmark')?.addEventListener('click', toggleBookmark);
  document.getElementById('btn-history')?.addEventListener('click', () => {
    window.electronAPI.openHistoryWindow();
  });
  document.getElementById('btn-list')?.addEventListener('click', openFavorites);
  document.getElementById('btn-support')?.addEventListener('click', openSupport);
  bindSpeechButton();
  
  // Book picker
  document.getElementById('book-picker-close')?.addEventListener('click', closeBookPicker);
  document.getElementById('book-picker-cancel')?.addEventListener('click', closeBookPicker);
  document.getElementById('book-search-input')?.addEventListener('input', handleBookSearch);
  
  // Notes
  document.getElementById('btn-save-note')?.addEventListener('click', saveNote);
  document.getElementById('btn-clear-note')?.addEventListener('click', clearCurrentNote);
  document.getElementById('notes-header')?.addEventListener('click', () => toggleNotesCollapse());
  document.getElementById('notes-header')?.addEventListener('keydown', (event) => {
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      toggleNotesCollapse();
    }
  });
  document.getElementById('btn-toggle-notes')?.addEventListener('click', (event) => {
    event.stopPropagation();
    toggleNotesCollapse();
  });
  
  // Fechar modals clicando fora
  document.getElementById('book-picker')?.addEventListener('click', (e) => {
    if (e.target.id === 'book-picker') closeBookPicker();
  });
}

function setupContextMenu() {
  const contentEl = document.getElementById('content');
  if (!contentEl || !window.electronAPI?.showContextMenu) {
    return;
  }

  contentEl.addEventListener('contextmenu', (event) => {
    if (!currentReference || !currentVerseText) {
      return;
    }

    hideHighlightPopover();

    const verseEl = document.querySelector('.verse-text');
    const selection = window.getSelection();
    let selectedText = '';
    let selectionRange = null;
    if (selection && selection.rangeCount > 0) {
      const range = selection.getRangeAt(0);
      if (verseEl && verseEl.contains(range.commonAncestorContainer)) {
        selectedText = selection.toString().trim();
        if (selectedText) {
          selectionRange = range.cloneRange();
        }
      }
    }

    const hasSelection = Boolean(selectedText);

    lastContextMenuInfo = {
      clientX: event.clientX,
      clientY: event.clientY,
      hasSelection,
      selectionRange,
      selectedText
    };

    window.electronAPI.showContextMenu({
      reference: currentReference,
      text: stripHTML(currentVerseText),
      hasSelection,
      selectedText,
      isChapter: !!currentIsChapter,
      version: currentVersionId
    });

    event.preventDefault();
  });
}

function setupHighlightPopover() {
  const popover = document.getElementById('highlight-popover');
  const colorRow = document.getElementById('highlight-color-row');
  if (!popover || !colorRow) {
    return;
  }

  colorRow.innerHTML = '';
  HIGHLIGHT_COLORS.forEach((color) => {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'highlight-chip';
    button.style.setProperty('--chip-color', color.value);
    button.dataset.color = color.id;
    button.setAttribute('title', t(`colors.${color.id}`));
    button.addEventListener('click', () => handleHighlightColorPick(color.id));
    colorRow.appendChild(button);
  });

  document.getElementById('highlight-remove')?.addEventListener('click', handleHighlightRemoval);
  document.getElementById('highlight-popover-close')?.addEventListener('click', hideHighlightPopover);

  document.addEventListener('click', (event) => {
    if (!highlightPopoverState) {
      return;
    }
    if (popover.contains(event.target)) {
      return;
    }
    hideHighlightPopover();
  });

  document.getElementById('content')?.addEventListener('scroll', hideHighlightPopover, { passive: true });
  window.addEventListener('resize', hideHighlightPopover);
  window.addEventListener('blur', hideHighlightPopover);
}

function showHighlightPopover(payload) {
  const popover = document.getElementById('highlight-popover');
  if (!popover || !currentReference) {
    return;
  }

  if (payload?.reference && payload.reference !== currentReference) {
    showToast(t('toast.openVerseToHighlight'));
    return;
  }

  const info = lastContextMenuInfo;
  if (!info) {
    showToast(t('toast.rightClickFirst'));
    return;
  }

  const mode = payload?.mode || (info.hasSelection ? 'selection' : 'verse');
  const selectionRange = mode === 'selection' ? info.selectionRange?.cloneRange() : null;
  if (mode === 'selection' && !selectionRange) {
    showToast(t('toast.selectInsideVerse'));
    return;
  }

  highlightPopoverState = {
    reference: currentReference,
    mode,
    selectionRange
  };

  const title = document.getElementById('highlight-popover-title');
  if (title) {
    title.textContent = mode === 'selection' ? t('highlight.selection') : t('highlight.verse');
  }

  popover.dataset.mode = mode;
  popover.classList.add('visible');

  requestAnimationFrame(() => {
    const { clientX, clientY } = info;
    const { scrollX, scrollY, innerWidth, innerHeight } = window;
    const rect = popover.getBoundingClientRect();
    let left = clientX + scrollX;
    let top = clientY + scrollY;
    if (left + rect.width > scrollX + innerWidth - 16) {
      left = scrollX + innerWidth - rect.width - 16;
    }
    if (top + rect.height > scrollY + innerHeight - 16) {
      top = scrollY + innerHeight - rect.height - 16;
    }
    popover.style.left = `${Math.max(12, left)}px`;
    popover.style.top = `${Math.max(12, top)}px`;
  });
}

function hideHighlightPopover() {
  const popover = document.getElementById('highlight-popover');
  if (popover) {
    popover.classList.remove('visible');
  }
  highlightPopoverState = null;
}

function handleHighlightColorPick(colorId) {
  if (!highlightPopoverState || !colorId) {
    return;
  }

  if (highlightPopoverState.mode === 'verse') {
    window.electronAPI.applyHighlight({
      reference: currentReference,
      mode: 'verse',
      color: colorId
    });
    hideHighlightPopover();
    return;
  }

  const verseEl = document.querySelector('.verse-text');
  if (!verseEl || !highlightPopoverState.selectionRange) {
    showToast(t('toast.selectionUnavailable'));
    return;
  }

  const offsets = getOffsetsFromRange(highlightPopoverState.selectionRange, verseEl);
  if (!offsets) {
    showToast(t('toast.selectionNotFound'));
    return;
  }

  window.electronAPI.applyHighlight({
    reference: currentReference,
    mode: 'selection',
    color: colorId,
    start: offsets.start,
    end: offsets.end
  });
  hideHighlightPopover();
}

function handleHighlightRemoval() {
  if (!highlightPopoverState) {
    return;
  }

  if (highlightPopoverState.mode === 'verse') {
    window.electronAPI.clearHighlight({
      reference: currentReference,
      mode: 'verse'
    });
    hideHighlightPopover();
    return;
  }

  const verseEl = document.querySelector('.verse-text');
  if (!verseEl || !highlightPopoverState.selectionRange) {
    showToast(t('toast.selectionUnavailable'));
    return;
  }

  const offsets = getOffsetsFromRange(highlightPopoverState.selectionRange, verseEl);
  if (!offsets) {
    showToast(t('toast.selectionNotFound'));
    return;
  }

  window.electronAPI.clearHighlight({
    reference: currentReference,
    mode: 'selection',
    start: offsets.start,
    end: offsets.end
  });
  hideHighlightPopover();
}

function getOffsetsFromRange(range, rootElement) {
  if (!range || !rootElement || !rootElement.contains(range.commonAncestorContainer)) {
    return null;
  }

  const preRange = document.createRange();
  preRange.selectNodeContents(rootElement);
  preRange.setEnd(range.startContainer, range.startOffset);
  const start = preRange.toString().length;
  const selectedLength = range.toString().length;
  if (!selectedLength) {
    return null;
  }

  return { start, end: start + selectedLength };
}


// ==================== IPC COMMUNICATION ====================
function setupIPC() {
  // Atualizar versículo
  window.electronAPI.updateVerse((data) => {
    console.log('[IPC] Versículo recebido:', data);
    displayVerse(data);
  });
  
  // Tema alterado
  window.electronAPI.onThemeChanged((data) => {
    console.log('[IPC] Tema alterado:', data);
    if (data?.name) document.body.setAttribute('data-theme', data.name);
    if (data.css) {
      const styleTag = document.getElementById('dynamic-theme');
      if (styleTag) {
        styleTag.textContent = data.css;
      }
    }
  });
  
  // Favoritos atualizados
  window.electronAPI.onFavoritesUpdated((favorites) => {
    console.log('[IPC] Favoritos atualizados:', favorites.length);
    currentConfig.favoritos = favorites;
    updateBookmarksCount();
  });
  
  // Feedback
  window.electronAPI.onFeedback((message) => {
    showToast(message);
  });
  
  // Seleção manual de referência
  window.electronAPI.onManualReferenceRequested((data) => {
    console.log('[IPC] Seleção manual solicitada:', data);
    openBookPicker(data);
  });
  
  window.electronAPI.onManualReferenceError((data) => {
    showToast(data.message || t('toast.referenceError'));
  });

  window.electronAPI.onToggleBookmarkFromMenu?.(() => {
    toggleBookmark();
  });

  window.electronAPI.onConfigUpdated?.(async (config) => {
    if (!config) {
      return;
    }

    const languageChanged = config.language && config.language !== currentConfig.language;
    const versionChanged = config.bibleVersion && config.bibleVersion !== currentConfig.bibleVersion;

    currentConfig = config;
    if (!currentConfig.highlights || typeof currentConfig.highlights !== 'object') {
      currentConfig.highlights = {};
    }
    applyVisualSettings();

    if (languageChanged) {
      await loadI18n();
      await loadBookCatalog();
      renderBooks();
    }
    updateTranslationFlag();
    renderHighlights();

    // Ao trocar de versão, o texto aberto é lido de novo na versão escolhida
    if (versionChanged) {
      const versionName = getVersionInfo(config.bibleVersion)?.name || config.bibleVersion;
      if (currentReference && !currentIsError) {
        window.electronAPI.openVerse(currentReference, { skipHistory: true });
      }
      showToast(t('toast.versionChanged', { name: versionName }));
    }
  });

  window.electronAPI.onNoteUpdated?.((payload) => {
    if (!payload || payload.ref !== currentReference) {
      return;
    }

    const textarea = document.getElementById('notes-textarea');
    if (textarea && document.activeElement !== textarea) {
      textarea.value = payload.nota || '';
    }
  });

  window.electronAPI.onOpenHighlightPopover?.((payload) => {
    showHighlightPopover(payload);
  });

  window.electronAPI.onHighlightsUpdated?.((payload) => {
    if (!payload?.reference) {
      return;
    }

    if (!currentConfig.highlights || typeof currentConfig.highlights !== 'object') {
      currentConfig.highlights = {};
    }

    if (payload.highlights) {
      currentConfig.highlights[payload.reference] = payload.highlights;
    } else {
      delete currentConfig.highlights[payload.reference];
    }

    if (payload.reference === currentReference) {
      renderHighlights();
    }
  });

}

// ==================== DISPLAY FUNCTIONS ====================
function displayVerse(data) {
  const contentDiv = document.getElementById('content');
  if (!contentDiv) return;
  
  currentReference = data.reference || '';
  currentVerseText = data.text || '';
  currentIsChapter = !!data.isChapter;
  currentIsError = !!data.error;
  currentVersionId = data.error ? null : (data.version || null);
  lastContextMenuInfo = null;
  hideHighlightPopover();
  stopSpeech(true);
  const referenceHeader = buildReferenceHeader(data.reference || t('errors.errorTitle'), !data.error);
  
  if (data.error) {
    contentDiv.innerHTML = `
      <div class="verse-container">
        ${referenceHeader}
        <div class="verse-text error">${data.text}</div>
      </div>
    `;
  } else {
    contentDiv.innerHTML = `
      <div class="verse-container">
        ${referenceHeader}
        <div class="verse-text">${data.text}</div>
      </div>
    `;
    
    // Adicionar ao histórico (não quando só se trocou de versão)
    if (data.reference && data.text && !data.error && !data.skipHistory) {
      window.electronAPI.addToHistory({
        ref: data.reference,
        texto: stripHTML(data.text),
        timestamp: Date.now()
      });
    }
  }
  
  renderHighlights();
  
  // Mostrar/ocultar área de notas
  toggleNotesArea(data.reference && !data.error);
}

function buildReferenceHeader(reference, showControls = true) {
  if (!reference) {
    return '';
  }
  
  const version = showControls ? getVersionInfo(currentVersionId) : null;
  const badge = version
    ? `<span class="verse-version-badge" title="${version.name}">${version.id}</span>`
    : '';

  return `
        <div class="verse-reference">
          <span class="verse-reference-text">${reference}</span>
          ${badge}
        </div>
  `;
}

// ==================== LEITURA EM VOZ ALTA ====================
// Mesmas vozes do QuickWord (sherpa-onnx: Piper e Kokoro), geradas no processo
// principal. O texto é lido versículo a versículo; enquanto um soa, o seguinte
// já está a ser preparado.
let isSpeaking = false;
let speechSession = 0;
let speechContext = null;
let speechSource = null;

function bindSpeechButton() {
  const btn = document.getElementById('btn-speech-toggle');
  if (!btn) return;
  btn.addEventListener('click', toggleSpeechPlayback);
  updateSpeechButtonVisual();
}

function toggleSpeechPlayback() {
  if (isSpeaking) {
    stopSpeech();
  } else {
    startSpeech();
  }
}

/** Divide o texto mostrado em trechos: referência e depois cada versículo */
function buildSpeechChunks() {
  if (!currentReference || !currentVerseText || currentIsError) return [];
  const verses = currentVerseText
    .split(/<br\s*\/?>\s*<br\s*\/?>/i)
    .map((part) => stripHTML(part.replace(/^\s*<b>\s*\d+\s*<\/b>\s*\.?\s*/i, '')).replace(/[¶\[\]]/g, ' ').replace(/\s+/g, ' ').trim())
    .filter(Boolean);
  return verses.length ? [`${currentReference}.`, ...verses] : [];
}

function speechLanguage() {
  return getVersionInfo(currentVersionId)?.language || currentLanguage;
}

async function startSpeech() {
  const chunks = buildSpeechChunks();
  if (!chunks.length) {
    showToast(t('toast.noTextToSpeak'));
    return;
  }

  const [voicesInfo, prefs] = await Promise.all([window.electronAPI.ttsVoices(), window.electronAPI.ttsGetPrefs()]);
  const language = speechLanguage();
  const voice = voicesInfo.voices.find((v) => v.id === prefs.voices[language]);
  if (!voice) {
    showToast(t('toast.speechNoVoice'));
    return;
  }
  if (!voice.available) {
    showToast(t('toast.speechNeedsHd', { voice: voice.name }));
    return;
  }

  stopSpeech(true);
  const session = ++speechSession;
  isSpeaking = true;
  updateSpeechButtonVisual();

  if (!speechContext) speechContext = new AudioContext();
  if (speechContext.state === 'suspended') await speechContext.resume();

  const pending = new Map();
  const generate = (i) => {
    if (!pending.has(i)) {
      pending.set(i, window.electronAPI.ttsSpeak({ voiceId: voice.id, text: chunks[i], speed: prefs.speed }));
    }
    return pending.get(i);
  };

  const playChunk = async (i) => {
    if (session !== speechSession) return;
    if (i >= chunks.length) {
      isSpeaking = false;
      updateSpeechButtonVisual();
      return;
    }
    const result = await generate(i);
    if (session !== speechSession) return;
    if (!result?.ok) {
      stopSpeech(true);
      showToast(t('toast.speechError', { message: result?.message || '?' }));
      return;
    }
    if (i + 1 < chunks.length) generate(i + 1);
    pending.delete(i - 1);
    if (!result.samples.length) {
      playChunk(i + 1);
      return;
    }
    const buffer = speechContext.createBuffer(1, result.samples.length, result.sampleRate);
    buffer.copyToChannel(result.samples instanceof Float32Array ? result.samples : Float32Array.from(result.samples), 0);
    const source = speechContext.createBufferSource();
    source.buffer = buffer;
    source.connect(speechContext.destination);
    source.onended = () => {
      if (session !== speechSession || speechSource !== source) return;
      speechSource = null;
      playChunk(i + 1);
    };
    speechSource = source;
    source.start();
  };

  playChunk(0);
}

function stopSpeech(silent = false) {
  speechSession += 1;
  if (speechSource) {
    try {
      speechSource.onended = null;
      speechSource.stop();
    } catch (error) {
      // já tinha terminado
    }
    speechSource = null;
  }
  const wasSpeaking = isSpeaking;
  isSpeaking = false;
  updateSpeechButtonVisual();
  if (wasSpeaking && !silent) {
    showToast(t('toast.speechPaused'));
  }
}

function updateSpeechButtonVisual() {
  const btn = document.getElementById('btn-speech-toggle');
  if (!btn) return;
  btn.classList.toggle('is-speaking', isSpeaking);
  btn.setAttribute('aria-pressed', isSpeaking ? 'true' : 'false');
  const label = isSpeaking ? t('footer.listenStop') : t('footer.listenTitle');
  btn.setAttribute('aria-label', label);
  btn.setAttribute('title', label);
  const text = btn.querySelector('[data-speech-label]');
  if (text) text.textContent = isSpeaking ? t('footer.listenStopShort') : t('footer.listen');
}

function toggleNotesArea(show) {
  const notesArea = document.getElementById('notes-area');
  if (!notesArea) return;

  if (show && currentReference) {
    const wasVisible = notesArea.classList.contains('visible');
    notesArea.classList.add('visible');
    if (!wasVisible) {
      notesExpanded = false;
    }
    notesArea.classList.toggle('collapsed', !notesExpanded);
    loadNote(currentReference);
  } else {
    notesArea.classList.remove('visible');
    notesArea.classList.add('collapsed');
  }

  updateNotesToggleVisual();
}

function toggleNotesCollapse(force) {
  const notesArea = document.getElementById('notes-area');
  if (!notesArea || !notesArea.classList.contains('visible')) {
    return;
  }

  notesExpanded = typeof force === 'boolean' ? force : !notesExpanded;
  notesArea.classList.toggle('collapsed', !notesExpanded);
  updateNotesToggleVisual();
}

function updateNotesToggleVisual() {
  const notesArea = document.getElementById('notes-area');
  const toggleButton = document.getElementById('btn-toggle-notes');
  const header = document.getElementById('notes-header');
  const expanded = notesArea?.classList.contains('visible') && notesExpanded;
  const expandedValue = expanded ? 'true' : 'false';

  if (toggleButton) {
    toggleButton.setAttribute('aria-expanded', expandedValue);
  }

  if (header) {
    header.setAttribute('aria-expanded', expandedValue);
  }

  if (notesArea) {
    notesArea.setAttribute('data-expanded', expandedValue);
  }
}

function renderHighlights() {
  const verseEl = document.querySelector('.verse-text');
  if (!verseEl) {
    return;
  }

  verseEl.innerHTML = currentVerseText || '';
  verseEl.classList.remove('has-verse-highlight');
  verseEl.removeAttribute('data-highlight-color');

  const highlightData = currentConfig.highlights?.[currentReference];
  if (!highlightData) {
    return;
  }

  if (highlightData.verseColor) {
    verseEl.dataset.highlightColor = highlightData.verseColor;
    verseEl.classList.add('has-verse-highlight');
  }

  if (Array.isArray(highlightData.selections) && highlightData.selections.length) {
    const ordered = [...highlightData.selections].sort((a, b) => b.start - a.start);
    ordered.forEach((entry) => applySelectionHighlight(verseEl, entry));
  }
}

function applySelectionHighlight(root, highlight) {
  const range = createRangeFromOffsets(root, highlight.start, highlight.end);
  if (!range) {
    return;
  }
  const mark = document.createElement('mark');
  mark.className = `verse-highlight verse-highlight-${highlight.color || 'sun'}`;
  range.surroundContents(mark);
}

function createRangeFromOffsets(root, start, end) {
  if (!root || !Number.isFinite(start) || !Number.isFinite(end) || end <= start) {
    return null;
  }

  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, null);
  let currentOffset = 0;
  let startNode = null;
  let startOffset = 0;
  let endNode = null;
  let endOffset = 0;

  while (walker.nextNode()) {
    const node = walker.currentNode;
    const length = node.textContent.length;

    if (!startNode && currentOffset + length >= start) {
      startNode = node;
      startOffset = start - currentOffset;
    }

    if (!endNode && currentOffset + length >= end) {
      endNode = node;
      endOffset = end - currentOffset;
      break;
    }

    currentOffset += length;
  }

  if (!startNode || !endNode) {
    return null;
  }

  const range = document.createRange();
  range.setStart(startNode, startOffset);
  range.setEnd(endNode, endOffset);
  return range;
}

async function loadNote(reference) {
  try {
    const note = await window.electronAPI.getNote(reference);
    const textarea = document.getElementById('notes-textarea');
    if (textarea) {
      textarea.value = note || '';
    }
  } catch (error) {
    console.error('[NOTES] Erro ao carregar nota:', error);
  }
}

async function saveNote() {
  const textarea = document.getElementById('notes-textarea');
  if (!textarea || !currentReference) return;
  
  const noteText = textarea.value.trim();
  
  try {
    await window.electronAPI.saveNote({
      ref: currentReference,
      nota: noteText
    });
    showToast(t('notes.saved'));
    toggleNotesCollapse(false);
  } catch (error) {
    console.error('[NOTES] Erro ao salvar nota:', error);
    showToast(t('notes.saveError'));
  }
}
function clearCurrentNote() {
  const textarea = document.getElementById('notes-textarea');
  if (textarea) {
    textarea.value = '';
  }
}


// ==================== ACTIONS ====================
function copyVerse() {
  if (!currentVerseText) {
    showToast(t('toast.noVerseToCopy'));
    return;
  }

  const referenceLine = currentVersionId ? `${currentReference} (${currentVersionId})` : currentReference;
  const textToCopy = `${referenceLine}\n\n${stripHTML(currentVerseText)}`;
  window.electronAPI.copyText(textToCopy);
  showToast(t('toast.verseCopied'));
}

async function toggleBookmark() {
  if (!currentReference || !currentVerseText) {
    showToast(t('toast.noVerseToBookmark'));
    return;
  }
  
  const favorites = currentConfig.favoritos || [];
  const exists = favorites.some(fav => fav.ref === currentReference);
  
  if (exists) {
    await window.electronAPI.removeFavorite(currentReference);
    showToast(t('toast.bookmarkRemoved'));
  } else {
    await window.electronAPI.addFavorite({
      ref: currentReference,
      texto: stripHTML(currentVerseText),
      timestamp: Date.now()
    });
    showToast(t('toast.bookmarked'));
  }
}

function openFavorites() {
  window.electronAPI.openFavoritesWindow();
}

function openSupport() {
  window.electronAPI.openExternal('https://www.paypal.com/ncp/payment/DHEWBDJXUXW2W');
  showToast(t('toast.thanksSupport'));
  markSupportNudge();
}

// ==================== CONVITE PARA APOIAR ====================
// Aparece a cada 14 dias (pelo menos duas vezes por mês), a partir do 3.º dia de uso,
// só com a janela em foco e uma vez por sessão. As datas ficam em config.supportNudge
// (o mesmo critério do app Android).
const SUPPORT_NUDGE_EVERY_DAYS = 14;
const SUPPORT_NUDGE_FIRST_DAYS = 3;
const DAY_MS = 24 * 60 * 60 * 1000;
let supportNudgeShown = false;

function supportNudgeDue() {
  const nudge = currentConfig?.supportNudge || {};
  const now = Date.now();
  if (!nudge.since) {
    saveConfig({ supportNudge: { ...nudge, since: new Date(now).toISOString() } });
    return false;
  }
  const since = Date.parse(nudge.since) || now;
  const last = Date.parse(nudge.last) || 0;
  return now - since >= SUPPORT_NUDGE_FIRST_DAYS * DAY_MS && now - last >= SUPPORT_NUDGE_EVERY_DAYS * DAY_MS;
}

function markSupportNudge() {
  supportNudgeShown = true;
  saveConfig({ supportNudge: { ...(currentConfig?.supportNudge || {}), last: new Date().toISOString() } });
}

function maybeShowSupportNudge() {
  if (supportNudgeShown || !document.hasFocus() || !supportNudgeDue()) return;
  supportNudgeShown = true;
  setTimeout(showSupportNudge, 1500);
}

function showSupportNudge() {
  if (document.getElementById('support-nudge')) return;
  markSupportNudge();
  const card = document.createElement('div');
  card.id = 'support-nudge';
  card.className = 'support-nudge';
  card.setAttribute('role', 'dialog');
  card.setAttribute('aria-label', t('nudge.title'));
  const close = () => {
    card.classList.remove('show');
    setTimeout(() => card.remove(), 300);
  };
  const title = document.createElement('strong');
  title.textContent = `♥ ${t('nudge.title')}`;
  const text = document.createElement('p');
  text.textContent = t('nudge.text');
  const actions = document.createElement('div');
  actions.className = 'support-nudge-actions';
  const later = document.createElement('button');
  later.className = 'support-nudge-later';
  later.textContent = t('nudge.later');
  later.addEventListener('click', close);
  const support = document.createElement('button');
  support.className = 'support-nudge-support';
  support.textContent = t('footer.support');
  support.addEventListener('click', () => { close(); openSupport(); });
  actions.append(later, support);
  card.append(title, text, actions);
  document.body.appendChild(card);
  requestAnimationFrame(() => card.classList.add('show'));
}

// ==================== BOOK PICKER ====================
let bookCatalog = [];

async function loadBookCatalog() {
  try {
    const result = await window.electronAPI.getBookList();
    bookCatalog = Array.isArray(result)
      ? result.map((book) => ({
          ...book,
          pt: book.pt || book.name || '',
          en: book.en || book.name || '',
          es: book.es || book.name || ''
        }))
      : [];
    console.log('[CATALOG] Livros carregados:', bookCatalog.length);
  } catch (error) {
    console.error('[CATALOG] Erro ao carregar catálogo:', error);
  }
}

function openBookPicker(data) {
  const picker = document.getElementById('book-picker');
  if (!picker) return;
  pendingManualReference = data || null;
  picker.classList.add('visible');
  
  // Mostrar referência detached
  const refSpan = document.getElementById('book-picker-reference');
  if (refSpan && data) {
    const verses = data.segments?.map(s => s.start === s.end ? s.start : `${s.start}-${s.end}`).join(',') || '';
    refSpan.textContent = verses ? `${data.chapter}:${verses}` : `${data.chapter || ''}`.trim();
  } else if (refSpan) {
    refSpan.textContent = '';
  }
  
  // Renderizar livros
  renderBooks();
}

function closeBookPicker() {
  const picker = document.getElementById('book-picker');
  if (picker) {
    picker.classList.remove('visible');
  }
  
  const searchInput = document.getElementById('book-search-input');
  if (searchInput) {
    searchInput.value = '';
  }
  
  pendingManualReference = null;
  renderBooks();
}

function renderBooks(filter = '') {
  const atList = document.getElementById('book-list-at');
  const ntList = document.getElementById('book-list-nt');
  
  if (!atList || !ntList || !bookCatalog.length) return;
  
  const filterLower = filter.toLowerCase();
  
  const atBooks = bookCatalog.filter(book => book.testament === 'AT');
  const ntBooks = bookCatalog.filter(book => book.testament === 'NT');
  
  const renderItem = (book) => {
    const matches = !filter || book.pt.toLowerCase().includes(filterLower) ||
                    book.en.toLowerCase().includes(filterLower) ||
                    book.es.toLowerCase().includes(filterLower);
    // Mostra o nome no idioma da interface; a pesquisa aceita as três línguas
    const label = book[currentLanguage] || book.name || book.pt;
    return `
      <div class="book-item ${matches ? '' : 'hidden'}" data-book-id="${book.id}">
        ${label}
      </div>
    `;
  };

  atList.innerHTML = atBooks.map(renderItem).join('');
  ntList.innerHTML = ntBooks.map(renderItem).join('');

  // Adicionar event listeners
  document.querySelectorAll('.book-item').forEach(item => {
    item.addEventListener('click', () => selectBook(item.dataset.bookId));
  });
}

function handleBookSearch(e) {
  renderBooks(e.target.value);
}

function selectBook(bookId) {
  if (!pendingManualReference) {
    showToast(t('toast.noPendingReference'));
    closeBookPicker();
    return;
  }

  window.electronAPI.selectManualReference({
    ...pendingManualReference,
    bookId
  });
  
  closeBookPicker();
}

// ==================== UTILS ====================
function stripHTML(html) {
  const temp = document.createElement('div');
  temp.innerHTML = html;
  return temp.textContent || temp.innerText || '';
}

function showToast(message) {
  const toast = document.getElementById('toast');
  if (!toast) return;
  
  toast.textContent = message;
  toast.classList.add('show');
  
  setTimeout(() => {
    toast.classList.remove('show');
  }, 3000);
}

function updateBookmarksCount() {
  const countSpan = document.getElementById('count-bookmarks');
  if (countSpan) {
    const count = currentConfig.favoritos?.length || 0;
    countSpan.textContent = count;
  }
}

// ==================== EXPORT ====================
console.log('[RENDERER] Script carregado e pronto!');