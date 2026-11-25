// src/modules/quickword/quickword-editor.js - Editor de texto do QuickWord
//
// Aba "Editor": documentos com formatação (gravação automática), verificação ortográfica
// e leitura em voz alta com as vozes do QuickVerse. Os sermões aparecem na mesma lista:
// vêem-se formatados (com o texto dos versículos), ouvem-se e podem ser revistos como documento.
// Carregado antes de quickword-renderer.js, que chama window.QWEditor.create(ctx).
(() => {
  // ---------- limpeza do HTML (lista branca) ----------
  const ALLOWED_TAGS = new Set(['P', 'BR', 'H1', 'H2', 'H3', 'B', 'STRONG', 'I', 'EM', 'U', 'S', 'STRIKE', 'UL', 'OL', 'LI',
    'BLOCKQUOTE', 'SPAN', 'MARK', 'SUP', 'SUB', 'DIV', 'HR']);
  const DROP_TAGS = new Set(['SCRIPT', 'STYLE', 'IFRAME', 'OBJECT', 'EMBED', 'TITLE', 'HEAD', 'META', 'LINK', 'TEMPLATE',
    'SVG', 'MATH', 'IMG', 'VIDEO', 'AUDIO', 'CANVAS', 'FORM', 'INPUT', 'BUTTON', 'SELECT', 'TEXTAREA', 'NOSCRIPT']);
  const RENAME_TAGS = { SECTION: 'DIV', ARTICLE: 'DIV', H4: 'H3', H5: 'H3', H6: 'H3', FONT: 'SPAN' };
  const ALLOWED_STYLES = ['color', 'background-color', 'text-align', 'font-size', 'font-weight', 'font-style', 'text-decoration-line', 'text-decoration'];
  const ALLOWED_CLASSES = new Set(['ref', 'meta', 'ref-missing', 'cite']);

  function cleanStyle(source) {
    const out = [];
    ALLOWED_STYLES.forEach((prop) => {
      const value = source.style.getPropertyValue(prop);
      if (value && !/url\(|expression|\\|javascript:/i.test(value)) out.push(`${prop}: ${value}`);
    });
    return out.join('; ');
  }

  function cleanNode(node, doc) {
    if (node.nodeType === Node.TEXT_NODE) return doc.createTextNode(node.textContent);
    if (node.nodeType !== Node.ELEMENT_NODE) return null;
    let tag = node.tagName.toUpperCase();
    if (DROP_TAGS.has(tag)) return null;
    tag = RENAME_TAGS[tag] || tag;
    const children = [...node.childNodes].map((child) => cleanNode(child, doc)).filter(Boolean);
    // Um parágrafo com listas ou citações dentro (HTML inválido que o editor às vezes gera): fica só o conteúdo
    const BLOCKS = /^(UL|OL|BLOCKQUOTE|H[1-3]|DIV|P|HR)$/;
    if (tag === 'P' && children.some((child) => child.nodeType === Node.ELEMENT_NODE && BLOCKS.test(child.tagName))) {
      const fragment = doc.createDocumentFragment();
      children.forEach((child) => fragment.appendChild(child));
      return fragment;
    }
    if (!ALLOWED_TAGS.has(tag)) {
      // Etiqueta desconhecida: fica só o conteúdo
      const fragment = doc.createDocumentFragment();
      children.forEach((child) => fragment.appendChild(child));
      return fragment;
    }
    const out = doc.createElement(tag.toLowerCase());
    const style = node.getAttribute && node.getAttribute('style') ? cleanStyle(node) : '';
    if (node.tagName.toUpperCase() === 'FONT' && node.getAttribute('color')) {
      out.setAttribute('style', `color: ${node.getAttribute('color').replace(/[^#\w(),.\s%]/g, '')}${style ? '; ' + style : ''}`);
    } else if (style) {
      out.setAttribute('style', style);
    }
    const classes = [...(node.classList || [])].filter((name) => ALLOWED_CLASSES.has(name));
    if (classes.length) out.className = classes.join(' ');
    children.forEach((child) => out.appendChild(child));
    return out;
  }

  /** HTML seguro para o editor: DOMParser não executa scripts nem carrega nada */
  function sanitizeHtml(html) {
    const parsed = new DOMParser().parseFromString(`<body>${String(html || '')}</body>`, 'text/html');
    const holder = document.createElement('div');
    [...parsed.body.childNodes].forEach((child) => {
      const clean = cleanNode(child, document);
      if (clean) holder.appendChild(clean);
    });
    return holder.innerHTML;
  }

  // ---------- texto para a voz ----------
  const BLOCK_SELECTOR = 'h1,h2,h3,p,li,blockquote,div';

  function speechText(node) {
    const copy = node.cloneNode(true);
    // Números de versículo e citações de fontes (comentários) não se leem em voz alta
    copy.querySelectorAll('sup, .cite').forEach((node) => node.remove());
    return (copy.textContent || '').replace(/\s+/g, ' ').trim();
  }

  /** Divide um texto longo em frases de até ~320 caracteres (respostas mais rápidas da voz) */
  function splitSentences(text, max = 320) {
    const sentences = text.match(/[^.!?;:…]+[.!?;:…]*["”»)]*\s*/g) || [text];
    const chunks = [];
    let chunk = '';
    sentences.forEach((sentence) => {
      if ((chunk + sentence).length > max && chunk) {
        chunks.push(chunk.trim());
        chunk = '';
      }
      chunk += sentence;
      while (chunk.length > max * 1.5) {
        const cut = chunk.lastIndexOf(' ', max);
        chunks.push(chunk.slice(0, cut > 0 ? cut : max).trim());
        chunk = chunk.slice(cut > 0 ? cut : max);
      }
    });
    if (chunk.trim()) chunks.push(chunk.trim());
    return chunks.filter(Boolean);
  }

  /** Blocos de texto do documento, pela ordem, cada um dividido em partes para a voz */
  function speechItems(root) {
    const blocks = [...root.querySelectorAll(BLOCK_SELECTOR)].filter((node) => !node.querySelector(BLOCK_SELECTOR));
    const items = [];
    const nodes = blocks.length ? blocks : [root];
    nodes.forEach((node) => {
      const text = speechText(node);
      if (!text) return;
      splitSentences(text).forEach((part) => items.push({ node, text: part }));
    });
    // Texto solto diretamente no editor (sem parágrafo)
    if (blocks.length) {
      [...root.childNodes].filter((child) => child.nodeType === Node.TEXT_NODE && child.textContent.trim()).forEach((child) => {
        splitSentences(child.textContent.trim()).forEach((part) => items.push({ node: root, text: part }));
      });
    }
    return items;
  }

  const FORMAT_BLOCKS = ['p', 'h1', 'h2', 'h3', 'blockquote'];
  const FONT_SIZES = [['2', 'small'], ['3', 'normal'], ['5', 'large'], ['6', 'huge']];
  const COLORS = ['#000000', '#c0392b', '#e67e22', '#27ae60', '#2980b9', '#8e44ad', '#7f8c8d'];

  const ic = (name) => window.QWIcons.svg(name);

  function create(ctx) {
    const { api, el, t, toast, getBoot, getLanguage, getDefaultVersion, versionOptions } = ctx;

    let documents = [];
    let sermons = [];
    let current = null;          // { kind: 'doc' | 'sermon', id, title, language, data }
    let saveTimer = null;
    let saving = Promise.resolve();
    let dirty = false;
    let spellcheckOn = true;
    let find = null;             // localizar e substituir (quickword-find.js)
    let voicesInfo = null;
    let prefs = null;

    const side = () => document.getElementById('editor-side');
    const main = () => document.getElementById('editor-main');
    const content = () => document.getElementById('editor-content');

    // "Inserir versículo" do menu do botão direito (vem do processo principal)
    let openVerseAt = null;
    api.onInsertVerse?.(({ x, y } = {}) => openVerseAt?.(x, y));

    // ---------- leitor (voz) ----------
    const reader = {
      items: [], index: 0, token: 0, playing: false, paused: false,
      audio: null, source: null, finish: null, cache: new Map(), voiceId: null
    };

    function voiceFor(language) {
      return prefs?.voices?.[language] || null;
    }

    function speechLanguage() {
      return current?.language || getLanguage();
    }

    function clearHighlight() {
      document.querySelectorAll('#editor-content .reading').forEach((node) => node.classList.remove('reading'));
    }

    function highlight(node) {
      clearHighlight();
      if (!node || node === content()) return;
      node.classList.add('reading');
      node.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    }

    function fetchAudio(index) {
      if (index >= reader.items.length) return null;
      if (!reader.cache.has(index)) {
        reader.cache.set(index, api.ttsSpeak({ voiceId: reader.voiceId, text: reader.items[index].text, speed: prefs?.speed || 1 }));
      }
      return reader.cache.get(index);
    }

    function playBuffer(result) {
      return new Promise((resolve) => {
        if (!reader.audio) reader.audio = new AudioContext();
        const buffer = reader.audio.createBuffer(1, result.samples.length, result.sampleRate);
        buffer.copyToChannel(Float32Array.from(result.samples), 0);
        const source = reader.audio.createBufferSource();
        source.buffer = buffer;
        source.connect(reader.audio.destination);
        reader.source = source;
        reader.finish = resolve;
        source.onended = () => resolve();
        source.start();
      });
    }

    async function playFrom(index, token) {
      for (let i = index; i < reader.items.length; i += 1) {
        if (token !== reader.token) return;
        reader.index = i;
        highlight(reader.items[i].node);
        updateSpeechBar();
        const result = await fetchAudio(i);
        fetchAudio(i + 1);
        if (token !== reader.token) return;
        if (!result?.ok || !result.samples?.length) {
          toast(t('qw.editor.speechError'));
          stopReading();
          return;
        }
        await playBuffer(result);
      }
      if (token === reader.token) stopReading();
    }

    /** Começa no bloco onde está o cursor (ou só o texto selecionado) */
    async function startReading() {
      const root = content();
      if (!root) return;
      if (!voicesInfo) await loadVoices();
      const language = speechLanguage();
      const voiceId = voiceFor(language);
      const voice = voicesInfo?.voices.find((v) => v.id === voiceId);
      if (!voice) { toast(t('qw.editor.noVoice')); return; }
      if (!voice.available) { toast(t('qw.editor.needsHd'), 6000); return; }

      const selection = window.getSelection();
      let items;
      let start = 0;
      if (selection && !selection.isCollapsed && root.contains(selection.anchorNode) && selection.toString().trim()) {
        const block = selection.anchorNode.nodeType === Node.ELEMENT_NODE ? selection.anchorNode : selection.anchorNode.parentElement;
        items = splitSentences(selection.toString().replace(/\s+/g, ' ').trim()).map((text) => ({ node: block?.closest(BLOCK_SELECTOR) || null, text }));
      } else {
        items = speechItems(root);
        const anchor = selection?.anchorNode && root.contains(selection.anchorNode) ? selection.anchorNode : null;
        if (anchor) {
          const block = (anchor.nodeType === Node.ELEMENT_NODE ? anchor : anchor.parentElement)?.closest(BLOCK_SELECTOR);
          const found = items.findIndex((item) => item.node === block);
          if (found > 0) start = found;
        }
      }
      if (!items.length) { toast(t('qw.editor.nothingToRead')); return; }

      stopReading(true);
      reader.items = items;
      reader.voiceId = voiceId;
      reader.cache = new Map();
      reader.playing = true;
      reader.paused = false;
      if (reader.audio?.state === 'suspended') await reader.audio.resume();
      const token = ++reader.token;
      updateSpeechBar();
      playFrom(start, token);
    }

    function stopReading(silent = false) {
      reader.token += 1;
      try { reader.source?.stop(); } catch (error) { /* já parou */ }
      reader.finish?.();
      reader.source = null;
      reader.finish = null;
      reader.playing = false;
      reader.paused = false;
      if (reader.audio?.state === 'suspended') reader.audio.resume();
      clearHighlight();
      if (!silent) updateSpeechBar();
    }

    async function togglePlay() {
      if (!reader.playing) return startReading();
      if (reader.paused) {
        await reader.audio?.resume();
        reader.paused = false;
      } else {
        await reader.audio?.suspend();
        reader.paused = true;
      }
      updateSpeechBar();
      return null;
    }

    function skip(delta) {
      if (!reader.playing) return;
      const next = Math.min(Math.max(0, reader.index + delta), reader.items.length - 1);
      reader.token += 1;
      try { reader.source?.stop(); } catch (error) { /* já parou */ }
      reader.finish?.();
      reader.paused = false;
      if (reader.audio?.state === 'suspended') reader.audio.resume();
      const token = reader.token;
      playFrom(next, token);
    }

    function updateSpeechBar() {
      const play = document.getElementById('editor-play');
      if (!play) return;
      const label = !reader.playing ? t('qw.editor.listen') : reader.paused ? t('qw.editor.resume') : t('qw.editor.pause');
      play.replaceChildren(window.QWIcons.svg(reader.playing && !reader.paused ? 'pause' : 'play'), document.createTextNode(label));
      play.classList.toggle('active', reader.playing && !reader.paused);
      ['editor-stop', 'editor-prev', 'editor-next'].forEach((id) => { document.getElementById(id).disabled = !reader.playing; });
      const status = document.getElementById('editor-speech-status');
      status.textContent = reader.playing
        ? `${reader.paused ? `${t('qw.editor.pause')} · ` : ''}${t('qw.editor.progress', { current: reader.index + 1, total: reader.items.length })}`
        : '';
    }

    async function loadVoices() {
      [voicesInfo, prefs] = await Promise.all([api.ttsVoices(), api.ttsGetPrefs()]);
    }

    function fillVoiceSelect() {
      const select = document.getElementById('editor-voice');
      if (!select || !voicesInfo) return;
      const language = speechLanguage();
      select.innerHTML = '';
      voicesInfo.voices.filter((v) => v.language === language).forEach((voice) => {
        const label = `${voice.name}${voice.hd ? ' · HD' : ''}${voice.available ? '' : ` (${t('qw.editor.needsHdShort')})`}`;
        select.appendChild(el('option', { value: voice.id, text: label }));
      });
      select.value = voiceFor(language) || '';
      const speed = document.getElementById('editor-speed');
      if (speed) speed.value = String(prefs?.speed || 1);
    }

    function speechBar() {
      const languageSelect = el('select', { id: 'editor-language', title: t('qw.editor.languageTitle') },
        ['pt', 'en', 'es'].map((code) => el('option', { value: code, text: t(`qw.editor.lang.${code}`) })));
      languageSelect.value = speechLanguage();
      languageSelect.addEventListener('change', () => {
        stopReading();
        current.language = languageSelect.value;
        if (current.kind === 'doc') {
          content()?.setAttribute('lang', current.language);
          scheduleSave();
        }
        fillVoiceSelect();
      });
      const voiceSelect = el('select', { id: 'editor-voice', title: t('qw.editor.voiceTitle') });
      voiceSelect.addEventListener('change', async () => {
        stopReading();
        prefs = await api.ttsSetPrefs({ voices: { [speechLanguage()]: voiceSelect.value } });
      });
      const speedSelect = el('select', { id: 'editor-speed', title: t('qw.editor.speedTitle') },
        [0.8, 0.9, 1, 1.1, 1.25, 1.5].map((s) => el('option', { value: String(s), text: `${s}×` })));
      speedSelect.addEventListener('change', async () => {
        prefs = await api.ttsSetPrefs({ speed: Number(speedSelect.value) });
        reader.cache = new Map();
      });
      const bar = el('div', { class: 'editor-speech' }, [
        el('button', { class: 'btn', id: 'editor-play', title: t('qw.editor.listenTitle'), onclick: togglePlay }),
        el('button', { class: 'icon-btn', id: 'editor-prev', title: t('qw.editor.prev'), icon: 'skipBack', onclick: () => skip(-1) }),
        el('button', { class: 'icon-btn', id: 'editor-next', title: t('qw.editor.next'), icon: 'skipForward', onclick: () => skip(1) }),
        el('button', { class: 'icon-btn', id: 'editor-stop', title: t('qw.editor.stop'), icon: 'stop', onclick: () => stopReading() }),
        languageSelect, voiceSelect, speedSelect,
        el('span', { class: 'editor-speech-status muted small', id: 'editor-speech-status' })
      ]);
      setTimeout(async () => {
        if (!voicesInfo) await loadVoices();
        fillVoiceSelect();
        updateSpeechBar();
      }, 0);
      return bar;
    }

    // ---------- gravação ----------
    function cleanContentHtml() {
      const root = content();
      if (!root) return '';
      const copy = root.cloneNode(true);
      copy.querySelectorAll('.reading').forEach((node) => node.classList.remove('reading'));
      return sanitizeHtml(copy.innerHTML);
    }

    function setStatus(key) {
      const node = document.getElementById('editor-status');
      if (node) node.textContent = key ? t(key) : '';
    }

    function scheduleSave() {
      if (current?.kind !== 'doc') return;
      dirty = true;
      setStatus('qw.editor.saving');
      clearTimeout(saveTimer);
      saveTimer = setTimeout(doSave, 700);
    }

    function doSave() {
      clearTimeout(saveTimer);
      if (current?.kind !== 'doc' || !dirty) return saving;
      dirty = false;
      const titleInput = document.getElementById('editor-title');
      const payload = {
        id: current.id,
        title: titleInput ? titleInput.value : current.title,
        html: cleanContentHtml(),
        language: current.language,
        sourceSermonId: current.data?.sourceSermonId || ''
      };
      saving = saving.then(() => api.saveDocument(payload)).then((saved) => {
        if (saved && current?.id === saved.id) {
          current.title = saved.title;
          setStatus('qw.editor.saved');
        }
        const item = documents.find((d) => d.id === saved?.id);
        if (item) {
          item.title = saved.title;
          const node = document.querySelector(`[data-doc="${saved.id}"] .editor-item-title`);
          if (node) node.textContent = saved.title || t('qw.editor.untitled');
        }
      }).catch((error) => {
        console.error('[QW] Documento:', error);
        setStatus('qw.editor.saveError');
      });
      return saving;
    }

    async function flushSave() {
      if (dirty) doSave();
      await saving;
    }

    // ---------- contagem ----------
    function updateCount() {
      const node = document.getElementById('editor-count');
      const root = content();
      if (!node || !root) return;
      const text = (root.innerText || '').trim();
      const words = text ? text.split(/\s+/).length : 0;
      const minutes = Math.max(1, Math.round(words / 130));
      node.textContent = t('qw.editor.count', { words, chars: text.length, minutes: words ? minutes : 0 });
    }

    // ---------- barra de formatação ----------
    function exec(command, value = null) {
      content()?.focus();
      document.execCommand(command, false, value);
      updateToolbarState();
      updateCount();
      scheduleSave();
    }

    function toolButton(command, label, titleKey, value = null, extraClass = '') {
      return el('button', {
        class: `tool-btn ${extraClass}`.trim(),
        'data-command': command,
        title: t(titleKey),
        type: 'button',
        onmousedown: (event) => event.preventDefault(), // mantém a seleção no texto
        onclick: () => exec(command, value)
      }, label);
    }

    function updateToolbarState() {
      if (current?.kind !== 'doc') return;
      ['bold', 'italic', 'underline', 'strikeThrough', 'insertUnorderedList', 'insertOrderedList',
        'justifyLeft', 'justifyCenter', 'justifyRight', 'justifyFull'].forEach((command) => {
        let state = false;
        try { state = document.queryCommandState(command); } catch (error) { /* sem estado */ }
        document.querySelectorAll(`.tool-btn[data-command="${command}"]`).forEach((b) => b.classList.toggle('active', state));
      });
      const block = document.getElementById('editor-block');
      if (block) {
        let value = '';
        try { value = String(document.queryCommandValue('formatBlock') || '').toLowerCase(); } catch (error) { /* ignora */ }
        block.value = FORMAT_BLOCKS.includes(value) ? value : 'p';
      }
    }

    function colorPicker(command, icon, titleKey, defaultColor) {
      const wrap = el('div', { class: 'tool-color', title: t(titleKey) });
      const swatch = el('span', { class: 'tool-color-swatch', style: `background:${defaultColor}` });
      const menu = el('div', { class: 'tool-color-menu hidden' });
      const pick = (color) => {
        swatch.style.background = color;
        menu.classList.add('hidden');
        exec(command, color);
      };
      const palette = command === 'hiliteColor' ? ['#fff176', '#a5d6a7', '#90caf9', '#f48fb1', '#ffcc80', 'transparent'] : COLORS;
      palette.forEach((color) => menu.appendChild(el('button', {
        class: `tool-color-dot${color === 'transparent' ? ' none' : ''}`,
        type: 'button',
        style: color === 'transparent' ? '' : `background:${color}`,
        title: color === 'transparent' ? t('qw.editor.noHighlight') : color,
        onmousedown: (event) => event.preventDefault(),
        onclick: () => pick(color)
      })));
      wrap.appendChild(el('button', {
        class: 'tool-btn', type: 'button', 'data-command': command,
        onmousedown: (event) => event.preventDefault(),
        onclick: () => pick(swatch.style.background || defaultColor)
      }, [typeof icon === 'string' ? el('span', { text: icon }) : icon, swatch]));
      wrap.appendChild(el('button', {
        class: 'tool-btn tool-caret', type: 'button',
        onmousedown: (event) => event.preventDefault(),
        onclick: () => menu.classList.toggle('hidden')
      }, '▾'));
      wrap.appendChild(menu);
      return wrap;
    }

    /** Inserir versículo: pequena caixa com referência e versão; entra como citação */
    function verseInserter() {
      const wrap = el('div', { class: 'tool-verse' });
      const box = el('form', { class: 'tool-verse-box hidden' });
      const input = el('input', { type: 'text', placeholder: t('qw.share.refPlaceholder') });
      const version = el('select');
      versionOptions(version, getDefaultVersion());
      let savedRange = null;
      box.append(input, version, el('button', { class: 'btn', type: 'submit', text: t('qw.editor.insert') }));
      box.addEventListener('submit', async (event) => {
        event.preventDefault();
        const data = await api.getReferenceText({ reference: input.value, version: version.value });
        if (!data?.ok) { toast(t('qw.bible.notFound', { ref: input.value })); return; }
        box.classList.add('hidden');
        const root = content();
        root.focus();
        if (savedRange) {
          const selection = window.getSelection();
          selection.removeAllRanges();
          selection.addRange(savedRange);
        }
        const escape = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
        const text = data.verses.map((v) => `<sup>${v.verse}</sup>${escape(v.text.replace(/[[\]]/g, ''))}`).join(' ');
        document.execCommand('insertHTML', false,
          `<blockquote><p><b>${escape(data.label)}</b> (${escape(data.version)})</p><p>${text}</p></blockquote><p><br></p>`);
        input.value = '';
        updateCount();
        scheduleSave();
      });
      box.addEventListener('keydown', (event) => {
        if (event.key !== 'Escape') return;
        event.preventDefault();
        box.classList.add('hidden');
        content()?.focus();
      });
      const saveRange = () => {
        const selection = window.getSelection();
        savedRange = selection.rangeCount && content()?.contains(selection.anchorNode) ? selection.getRangeAt(0).cloneRange() : null;
      };
      wrap.appendChild(el('button', {
        class: 'tool-btn', type: 'button', title: t('qw.editor.insertVerseTitle'),
        onmousedown: (event) => event.preventDefault(),
        onclick: () => {
          saveRange();
          box.classList.remove('at-cursor');
          box.style.left = box.style.top = '';
          box.classList.toggle('hidden');
          if (!box.classList.contains('hidden')) input.focus();
        }
      }, [window.QWIcons.svg('book'), t('qw.editor.insertVerse')]));
      wrap.appendChild(box);
      // Botão direito no texto: a mesma caixa, aberta junto ao rato
      openVerseAt = (x, y) => {
        if (!wrap.isConnected) return;
        saveRange();
        box.classList.add('at-cursor');
        box.classList.remove('hidden');
        const { width, height } = box.getBoundingClientRect();
        box.style.left = `${Math.max(8, Math.min(x, window.innerWidth - width - 8))}px`;
        box.style.top = `${Math.max(8, Math.min(y + 4, window.innerHeight - height - 8))}px`;
        input.focus();
      };
      return wrap;
    }

    function toolbar() {
      const block = el('select', { id: 'editor-block', title: t('qw.editor.blockTitle') },
        FORMAT_BLOCKS.map((tag) => el('option', { value: tag, text: t(`qw.editor.block.${tag}`) })));
      block.addEventListener('change', () => exec('formatBlock', `<${block.value}>`));
      const size = el('select', { id: 'editor-size', title: t('qw.editor.sizeTitle') },
        FONT_SIZES.map(([value, key]) => el('option', { value, text: t(`qw.editor.size.${key}`) })));
      size.value = '3';
      size.addEventListener('change', () => exec('fontSize', size.value));
      const spell = el('button', {
        class: `tool-btn${spellcheckOn ? ' active' : ''}`, id: 'editor-spell', type: 'button', title: t('qw.editor.spellTitle'),
        onclick: () => {
          spellcheckOn = !spellcheckOn;
          spell.classList.toggle('active', spellcheckOn);
          const root = content();
          root.spellcheck = spellcheckOn;
          // Força o Chromium a rever (ou limpar) os sublinhados
          root.blur();
          root.focus();
          toast(t(spellcheckOn ? 'qw.editor.spellOn' : 'qw.editor.spellOff'));
        }
      }, [window.QWIcons.svg('check'), t('qw.editor.spell')]);

      const sep = () => el('span', { class: 'tool-sep' });
      return el('div', { class: 'editor-toolbar', id: 'editor-toolbar' }, [
        toolButton('undo', ic('undo'), 'qw.editor.undo'), toolButton('redo', ic('redo'), 'qw.editor.redo'), sep(),
        block, size, sep(),
        toolButton('bold', el('b', { text: 'B' }), 'qw.editor.bold'),
        toolButton('italic', el('i', { text: 'I' }), 'qw.editor.italic'),
        toolButton('underline', el('u', { text: 'U' }), 'qw.editor.underline'),
        toolButton('strikeThrough', el('s', { text: 'S' }), 'qw.editor.strike'),
        colorPicker('foreColor', 'A', 'qw.editor.color', '#c0392b'),
        colorPicker('hiliteColor', ic('highlighter'), 'qw.editor.highlight', '#fff176'), sep(),
        toolButton('insertUnorderedList', ic('bullets'), 'qw.editor.bullets'),
        toolButton('insertOrderedList', ic('numbers'), 'qw.editor.numbers'),
        toolButton('outdent', ic('outdent'), 'qw.editor.outdent'),
        toolButton('indent', ic('indent'), 'qw.editor.indent'), sep(),
        toolButton('justifyLeft', ic('alignLeft'), 'qw.editor.alignLeft'),
        toolButton('justifyCenter', ic('alignCenter'), 'qw.editor.alignCenter'),
        toolButton('justifyRight', ic('alignRight'), 'qw.editor.alignRight'),
        toolButton('justifyFull', ic('justify'), 'qw.editor.justify'), sep(),
        toolButton('insertHorizontalRule', ic('rule'), 'qw.editor.rule'),
        verseInserter(),
        toolButton('removeFormat', ic('eraser'), 'qw.editor.clear'), sep(),
        spell,
        el('button', {
          class: 'tool-btn', id: 'editor-find-btn', type: 'button', title: t('qw.find.title'),
          onmousedown: (event) => event.preventDefault(), // mantém a seleção: entra como texto a localizar
          onclick: () => find?.toggle({ replace: true })
        }, [ic('replace'), t('qw.find.button')]), sep(),
        paperPicker()
      ]);
    }

    /** Cor escura? (para escrever o "Aa" de exemplo com contraste) */
    function isDarkColor(hex) {
      const n = parseInt(String(hex).replace('#', ''), 16);
      if (Number.isNaN(n)) return false;
      return (0.299 * ((n >> 16) & 255) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255)) < 110;
    }

    /** Cor de leitura da folha (sépia, cinza, escura...), à mão na barra do editor */
    function paperPicker() {
      const chip = el('span', { class: 'paper-chip', style: `background:${ctx.getPaper()}` });
      const button = el('button', { class: 'tool-btn paper-btn', type: 'button', title: t('qw.editor.paperTitle') }, [chip, t('qw.editor.paper')]);
      let popup = null;
      const close = () => {
        popup?.remove();
        popup = null;
        document.removeEventListener('mousedown', outside, true);
      };
      const outside = (event) => { if (popup && !popup.contains(event.target) && !button.contains(event.target)) close(); };
      button.addEventListener('click', () => {
        if (popup) { close(); return; }
        const current = String(ctx.getPaper()).toLowerCase();
        popup = el('div', { class: 'paper-popup' }, [
          el('div', { class: 'paper-popup-title', text: t('qw.editor.paperTitle') }),
          el('div', { class: 'paper-swatches' }, window.QWSettings.PAPERS.map(([key, color, ink]) => el('button', {
            class: `paper-swatch${current === color ? ' active' : ''}`, type: 'button',
            onclick: (event) => {
              ctx.setPaper(color);
              chip.style.background = color;
              const picked = event.currentTarget;
              popup.querySelectorAll('.paper-swatch').forEach((node) => node.classList.toggle('active', node === picked));
            }
          }, [
            el('span', { class: 'paper-chip', style: `background:${color};color:${ink || (isDarkColor(color) ? '#ece8e1' : '#1d1d1f')}`, text: 'Aa' }),
            el('span', { text: t(`qw.settings.paper.${key}`) })
          ])))
        ]);
        document.body.appendChild(popup);
        const box = button.getBoundingClientRect();
        popup.style.top = `${box.bottom + 6}px`;
        popup.style.left = `${Math.max(8, Math.min(window.innerWidth - popup.offsetWidth - 8, box.right - popup.offsetWidth))}px`;
        setTimeout(() => document.addEventListener('mousedown', outside, true), 0);
      });
      return button;
    }

    // ---------- impressão / PDF ----------
    function printHtml(title, body, language) {
      const escape = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
      return `<!DOCTYPE html><html lang="${language}"><head><meta charset="utf-8"><title>${escape(title)}</title><style>
        body { font-family: Georgia, "Times New Roman", serif; color: #1d1d1f; background: #fff; margin: 0; padding: 32px 40px; line-height: 1.6; font-size: 12.5pt; }
        h1 { font-size: 22pt; margin: 0 0 10px; } h2 { font-size: 16pt; margin: 20px 0 6px; } h3 { font-size: 13.5pt; margin: 16px 0 6px; }
        p { margin: 0 0 10px; } blockquote { margin: 8px 0 12px; padding: 8px 14px; border-left: 3px solid #e07b39; background: #faf6f1; }
        sup { color: #9a4a12; font-size: 7.5pt; margin-right: 2px; } .meta { color: #666; font-size: 10.5pt; }
        .ref { font-weight: bold; color: #9a4a12; }
      </style></head><body>${body}</body></html>`;
    }

    async function exportPdf() {
      const title = current.kind === 'doc' ? (document.getElementById('editor-title').value || t('qw.editor.untitled')) : current.title;
      const body = current.kind === 'doc' ? `<h1>${title.replace(/[&<>]/g, '')}</h1>${cleanContentHtml()}` : cleanContentHtml();
      const result = await api.exportPdf({ html: printHtml(title, body, current.language), title });
      if (result?.ok) toast(t('qw.editor.pdfDone'));
    }

    function copyText() {
      const text = (content()?.innerText || '').trim();
      if (!text) return;
      const title = current.kind === 'doc' ? document.getElementById('editor-title').value.trim() : '';
      api.copy((title ? `${title}\n\n${text}` : text).replace(/\n/g, '\r\n'));
      toast(t('qw.bible.copied'));
    }

    // ---------- lista lateral ----------
    function renderSide() {
      const root = side();
      if (!root) return;
      root.innerHTML = '';
      root.appendChild(el('button', { class: 'btn editor-new', id: 'editor-new', text: `＋ ${t('qw.editor.new')}`, onclick: () => createDocument() }));
      root.appendChild(el('button', { class: 'btn btn-ghost editor-new', id: 'editor-pdf', icon: 'file', title: t('qw.editor.openPdfTitle'), text: t('qw.editor.openPdf'), onclick: importPdf }));
      root.appendChild(el('button', { class: 'btn btn-ghost editor-new', id: 'editor-md', icon: 'fileText', title: t('qw.editor.openMdTitle'), text: t('qw.editor.openMd'), onclick: importMarkdown }));
      root.appendChild(el('div', { class: 'editor-side-title', icon: 'fileText', text: t('qw.editor.documents') }));
      if (!documents.length) root.appendChild(el('p', { class: 'muted small editor-empty', text: t('qw.editor.noDocuments') }));
      documents.forEach((doc) => root.appendChild(el('button', {
        class: `editor-item${current?.kind === 'doc' && current.id === doc.id ? ' active' : ''}`,
        'data-doc': doc.id,
        onclick: () => openDocument(doc.id)
      }, [
        el('span', { class: 'editor-item-title', text: doc.title || t('qw.editor.untitled') }),
        el('span', { class: 'editor-item-meta', text: doc.preview || '' })
      ])));
      root.appendChild(el('div', { class: 'editor-side-title', icon: 'mic', text: t('qw.editor.sermons') }));
      if (!sermons.length) root.appendChild(el('p', { class: 'muted small editor-empty', text: t('qw.editor.noSermons') }));
      sermons.forEach((sermon) => root.appendChild(el('button', {
        class: `editor-item${current?.kind === 'sermon' && current.id === sermon.id ? ' active' : ''}`,
        'data-sermon': sermon.id,
        onclick: () => openSermon(sermon.id)
      }, [
        el('span', { class: 'editor-item-title', text: sermon.title || t('qw.sermon.untitled') }),
        el('span', { class: 'editor-item-meta', text: [sermon.mainText, sermon.date].filter(Boolean).join(' · ') })
      ])));
    }

    async function refreshLists() {
      [documents, sermons] = await Promise.all([api.listDocuments(), api.listSermons()]);
      renderSide();
    }

    // ---------- área principal ----------
    function renderEmpty() {
      const root = main();
      root.innerHTML = '';
      root.appendChild(el('div', { class: 'editor-welcome' }, [
        el('div', { class: 'card-icon editor-welcome-icon', icon: 'edit' }),
        el('h2', { text: t('qw.editor.welcomeTitle') }),
        el('p', { class: 'muted', text: t('qw.editor.welcomeText') }),
        el('div', { class: 'editor-welcome-actions' }, [
          el('button', { class: 'btn', text: `＋ ${t('qw.editor.new')}`, onclick: () => createDocument() }),
          el('button', { class: 'btn btn-ghost', icon: 'file', text: t('qw.editor.openPdf'), onclick: importPdf }),
          el('button', { class: 'btn btn-ghost', icon: 'fileText', text: t('qw.editor.openMd'), onclick: importMarkdown })
        ])
      ]));
    }

    /** Abre um PDF: o texto fica num documento novo, pronto a ler, ouvir ou anotar */
    let importing = false;
    async function importPdf() {
      if (importing) return;
      importing = true;
      const button = document.getElementById('editor-pdf');
      if (button) button.disabled = true;
      try {
        await leaveCurrent();
        toast(t('qw.editor.pdfReading'), 60000);
        const result = await api.importPdf({ fallbackLanguage: getLanguage() });
        if (!result?.ok) {
          if (result?.reason === 'canceled') toast(t('qw.editor.pdfCanceled'), 800);
          else toast(t(`qw.editor.pdf.${result?.reason || 'invalid'}`), 6000);
          return;
        }
        await refreshLists();
        await openDocument(result.id);
        toast(t('qw.editor.pdfOpened', { pages: result.pages }), 4000);
      } finally {
        importing = false;
        if (button?.isConnected) button.disabled = false;
      }
    }

    /** Abre um ficheiro Markdown (.md) ou de texto: fica num documento novo, pronto a ouvir */
    async function importMarkdown() {
      if (importing) return;
      importing = true;
      try {
        await leaveCurrent();
        const result = await api.importMarkdown({ fallbackLanguage: getLanguage() });
        if (!result?.ok) {
          if (result?.reason !== 'canceled') toast(t(`qw.editor.md.${result?.reason || 'invalid'}`), 6000);
          return;
        }
        await refreshLists();
        await openDocument(result.id);
        toast(t('qw.editor.mdDone'), 4000);
      } finally {
        importing = false;
      }
    }

    /** Comentário de um capítulo como documento; o cursor fica no versículo pedido, para ouvir a partir dali */
    async function openCommentary(bookId, chapter, verse) {
      const result = await api.openCommentaryDocument({ bookId, chapter });
      if (!result?.ok) return;
      await open({ documentId: result.id });
      const root = content();
      const suffix = ` ${chapter}:${verse}`;
      const heading = verse && root ? [...root.querySelectorAll('h2')].find((node) => node.textContent.trim().endsWith(suffix)) : null;
      if (heading) {
        const range = document.createRange();
        range.selectNodeContents(heading);
        range.collapse(true);
        const selection = window.getSelection();
        selection.removeAllRanges();
        selection.addRange(range);
        heading.scrollIntoView({ block: 'start' });
      }
      toast(t('qw.commentary.listenHint'), 5000);
    }

    function bindContent(root) {
      root.addEventListener('input', () => { updateCount(); scheduleSave(); find?.contentChanged(); });
      root.addEventListener('keyup', updateToolbarState);
      root.addEventListener('mouseup', updateToolbarState);
      root.addEventListener('paste', (event) => {
        // Colar de outro sítio: só a formatação permitida
        const html = event.clipboardData?.getData('text/html');
        const text = event.clipboardData?.getData('text/plain');
        event.preventDefault();
        if (html) document.execCommand('insertHTML', false, sanitizeHtml(html));
        else if (text) document.execCommand('insertText', false, text);
      });
      root.addEventListener('keydown', (event) => {
        if (event.ctrlKey && event.key.toLowerCase() === 's') {
          event.preventDefault();
          dirty = true;
          doSave();
        }
      });
    }

    function renderDocument() {
      const root = main();
      root.innerHTML = '';
      const title = el('input', { type: 'text', class: 'editor-title', id: 'editor-title', value: current.title, placeholder: t('qw.editor.titlePlaceholder') });
      title.spellcheck = true;
      title.addEventListener('input', scheduleSave);
      root.appendChild(el('div', { class: 'editor-top' }, [
        title,
        el('span', { class: 'muted small', id: 'editor-status' }),
        el('div', { class: 'editor-actions' }, [
          el('button', { class: 'btn btn-ghost', id: 'editor-copy', icon: 'copy', text: t('qw.editor.copy'), onclick: copyText }),
          el('button', { class: 'btn btn-ghost', id: 'editor-pdf', icon: 'file', text: 'PDF', onclick: exportPdf }),
          el('button', { class: 'btn btn-ghost danger', id: 'editor-delete', icon: 'trash', text: t('qw.editor.delete'), onclick: deleteDocument })
        ])
      ]));
      root.appendChild(toolbar());
      root.appendChild(speechBar());
      root.appendChild(findBar());
      const editor = el('div', {
        class: 'editor-content', id: 'editor-content', contenteditable: 'true', lang: current.language,
        'data-placeholder': t('qw.editor.placeholder')
      });
      editor.spellcheck = spellcheckOn;
      editor.innerHTML = sanitizeHtml(current.data.html) || '<p><br></p>';
      bindContent(editor);
      root.appendChild(el('div', { class: 'editor-page-wrap' }, el('div', { class: 'editor-page' }, editor)));
      root.appendChild(el('div', { class: 'editor-footer muted small', id: 'editor-count' }));
      try {
        document.execCommand('styleWithCSS', false, false);
        document.execCommand('defaultParagraphSeparator', false, 'p');
      } catch (error) { /* comandos antigos */ }
      updateCount();
      if (!current.title) title.focus();
      else editor.focus();
    }

    /** Sermão como texto corrido: o corpo do documento do Modo sermão, só para leitura */
    function sermonBody(html) {
      const parsed = new DOMParser().parseFromString(html, 'text/html');
      // Nas citações, o texto do versículo fica num parágrafo próprio (para a voz ler por partes)
      parsed.querySelectorAll('blockquote').forEach((quote) => {
        const loose = [...quote.childNodes].filter((n) => !(n.nodeType === Node.ELEMENT_NODE && n.classList.contains('ref')));
        if (!loose.length) return;
        const p = parsed.createElement('p');
        loose.forEach((n) => p.appendChild(n));
        quote.appendChild(p);
      });
      return sanitizeHtml(parsed.body.innerHTML);
    }

    function renderSermon() {
      const root = main();
      root.innerHTML = '';
      root.appendChild(el('div', { class: 'editor-top' }, [
        el('div', { class: 'editor-sermon-head' }, [
          el('span', { class: 'editor-badge', icon: 'mic', text: t('qw.editor.sermonBadge') }),
          el('h2', { class: 'editor-sermon-title', text: current.title })
        ]),
        el('div', { class: 'editor-actions' }, [
          el('button', { class: 'btn btn-ghost', id: 'editor-edit-sermon', icon: 'edit', text: t('qw.editor.editSermon'), onclick: () => ctx.openSermon(current.id) }),
          el('button', { class: 'btn', id: 'editor-review', title: t('qw.editor.reviewTitle'), icon: 'fileText', text: t('qw.editor.review'), onclick: reviewSermon }),
          el('button', { class: 'btn btn-ghost', id: 'editor-find-btn', icon: 'search', title: t('qw.find.findTitle'), text: t('qw.find.find'), onclick: () => find?.toggle() }),
          el('button', { class: 'btn btn-ghost', icon: 'copy', text: t('qw.editor.copy'), onclick: copyText }),
          el('button', { class: 'btn btn-ghost', icon: 'file', text: 'PDF', onclick: exportPdf })
        ])
      ]));
      root.appendChild(el('p', { class: 'muted small editor-sermon-note', text: t('qw.editor.sermonNote') }));
      root.appendChild(speechBar());
      root.appendChild(findBar());
      const body = el('div', { class: 'editor-content readonly', id: 'editor-content', lang: current.language });
      body.innerHTML = current.data.body;
      root.appendChild(el('div', { class: 'editor-page-wrap' }, el('div', { class: 'editor-page' }, body)));
      root.appendChild(el('div', { class: 'editor-footer muted small', id: 'editor-count' }));
      updateCount();
    }

    /** Barra de localizar e substituir do documento aberto (nos sermões, só localizar) */
    function findBar() {
      find?.dispose();
      find = window.QWFind.create({
        el, t, toast,
        getRoot: content,
        getScroller: () => content()?.closest('.editor-page-wrap'),
        isEditable: () => current?.kind === 'doc'
      });
      return find.node;
    }

    function render() {
      find?.dispose();
      find = null;
      renderSide();
      if (!current) renderEmpty();
      else if (current.kind === 'doc') renderDocument();
      else renderSermon();
    }

    // ---------- ações ----------
    async function leaveCurrent() {
      stopReading();
      await flushSave();
    }

    async function openDocument(id) {
      await leaveCurrent();
      const doc = await api.getDocument(id);
      if (!doc) { current = null; await refreshLists(); render(); return; }
      current = { kind: 'doc', id: doc.id, title: doc.title, language: doc.language || getLanguage(), data: doc };
      render();
    }

    async function createDocument(seed = {}) {
      await leaveCurrent();
      const doc = await api.saveDocument({ title: '', html: '<p><br></p>', language: getLanguage(), ...seed });
      await refreshLists();
      current = { kind: 'doc', id: doc.id, title: doc.title, language: doc.language, data: doc };
      render();
      return doc;
    }

    async function deleteDocument() {
      if (current?.kind !== 'doc') return;
      const name = document.getElementById('editor-title').value.trim() || t('qw.editor.untitled');
      if (!(await api.confirm(t('qw.editor.confirmDelete', { title: name })))) return;
      stopReading(true);
      clearTimeout(saveTimer);
      dirty = false;
      await saving;
      await api.deleteDocument(current.id);
      current = null;
      await refreshLists();
      if (documents[0]) await openDocument(documents[0].id);
      else render();
      toast(t('qw.editor.deleted'));
    }

    function languageOfVersion(versionId) {
      return getBoot().versions.find((v) => v.id === versionId)?.language || getLanguage();
    }

    async function openSermon(id) {
      await leaveCurrent();
      const built = await ctx.sermonDocument(id);
      if (!built) { await refreshLists(); return; }
      current = {
        kind: 'sermon', id, title: built.title,
        language: languageOfVersion(built.version || getDefaultVersion()),
        data: { body: sermonBody(built.html) }
      };
      render();
    }

    /** Cópia do sermão como documento editável (para rever a ortografia e o texto à vontade) */
    async function reviewSermon() {
      if (current?.kind !== 'sermon') return;
      const { title, language, id } = current;
      const html = current.data.body.replace(/^\s*<h1>.*?<\/h1>/i, '');
      await createDocument({ title: `${title} — ${t('qw.editor.reviewSuffix')}`, html, language, sourceSermonId: id });
      toast(t('qw.editor.reviewCreated'));
    }

    /** Abre a aba Editor (opcionalmente com um documento ou sermão) */
    let opening = false;
    async function open(target = {}) {
      if (opening) return null;
      opening = true;
      try {
        if (!document.getElementById('section-editor').classList.contains('active')) ctx.showSection('editor');
        return await openTarget(target);
      } finally {
        opening = false;
      }
    }

    async function openTarget(target) {
      await refreshLists();
      if (target.sermonId) return openSermon(target.sermonId);
      if (target.documentId) return openDocument(target.documentId);
      if (!current && documents[0]) return openDocument(documents[0].id);
      if (current?.kind === 'sermon' && !sermons.some((s) => s.id === current.id)) current = null;
      render();
      return null;
    }

    /** Vindo do QuickVerse: a citação vai para o fim do documento escolhido (sem id = documento novo) */
    async function addFromOutside({ id, html, title, language }) {
      const clean = sanitizeHtml(html);
      const blank = (value) => {
        const box = document.createElement('div');
        box.innerHTML = sanitizeHtml(value || '');
        return !box.textContent.trim() && !box.querySelector('img, hr, table');
      };
      if (!id) {
        const doc = await api.saveDocument({ title, html: clean, language: language || getLanguage() });
        await refreshLists();
        return { ok: true, created: true, name: doc.title || t('qw.editor.untitled') };
      }
      const root = content();
      if (current?.kind === 'doc' && current.id === id && root && root.getAttribute('contenteditable') === 'true') {
        // Aberto no editor: junta-se à página (e grava-se como se fosse escrito)
        if (blank(root.innerHTML)) root.innerHTML = clean;
        else root.insertAdjacentHTML('beforeend', clean);
        updateCount();
        dirty = true;
        await doSave();
        const name = document.getElementById('editor-title')?.value.trim() || current.title;
        return { ok: true, name: name || t('qw.editor.untitled') };
      }
      await flushSave();
      const doc = await api.getDocument(id);
      if (!doc) return { ok: false };
      const saved = await api.saveDocument({ ...doc, html: blank(doc.html) ? clean : `${doc.html}${clean}` });
      if (current?.kind === 'doc' && current.id === id) current.data = saved;
      await refreshLists();
      return { ok: true, name: saved.title || t('qw.editor.untitled') };
    }

    document.addEventListener('selectionchange', () => {
      const root = content();
      if (root && current?.kind === 'doc' && root.contains(window.getSelection()?.anchorNode)) updateToolbarState();
    });
    api.onTtsPrefsChanged?.((next) => { prefs = next; fillVoiceSelect(); });
    api.onTtsVoicesChanged?.((info) => { voicesInfo = info; fillVoiceSelect(); });

    return {
      open,
      openSermon: (id) => open({ sermonId: id }),
      openCommentary,
      addFromOutside,
      leave: leaveCurrent,
      flushSave,
      stopReading,
      /** Ctrl+F / Ctrl+H: abre a barra; devolve false se não há documento aberto */
      openFind: (config) => {
        if (!find || !content()) return false;
        find.open(config);
        return true;
      },
      sanitizeHtml,
      speechItems: () => speechItems(content()),
      getCurrent: () => current
    };
  }

  window.QWEditor = { create, sanitizeHtml };
})();
