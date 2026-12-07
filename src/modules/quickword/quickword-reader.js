// src/modules/quickword/quickword-reader.js - Aba "Leitor": PDF, Word, EPUB, ODT, TXT com as referências ligadas
//
// Carregado antes de quickword-renderer.js, que chama window.QWReader.create(ctx).
// O texto de Word/EPUB/ODT/TXT/HTML é tirado aqui (src/shared/utils/doc-extract.js, o mesmo
// do app Android); o do PDF vem do processo principal (pdf.js). O serviço guarda o documento
// e marca as referências de cada parágrafo; aqui ficam sublinhadas: passar o rato mostra o
// versículo, clicar abre-o no painel ao lado (abrir na Bíblia, sermão, estudo, copiar).
(() => {
  const CHUNK = 80;
  const SEARCH_LIMIT = 150;
  const LISTEN_STEP = 40; // parágrafos preparados de cada vez para a leitura em voz alta

  function create(ctx) {
    const { api, el, t, toast } = ctx;
    const $ = (id) => document.getElementById(id);
    const Extract = window.QWDocExtract;
    const SpeechText = window.QWSpeechText;

    let current = null; // { doc, blocks }
    let first = 0;
    let last = 0;
    let position = 0;
    let observer = null;
    let saveTimer = null;
    let busy = false;
    let activeRef = null;

    // ---------- textos ----------
    const kindName = (kind) => (kind === 'txt' || kind === 'html' ? t(`qw.reader.kind.${kind}`) : (Extract?.KINDS?.[kind] || kind || ''));
    const errorText = (code) => t(`qw.reader.err.${{ 'too-big': 'tooBig', 'no-text': 'noText' }[code] || code}`) || t('qw.reader.err.invalid');
    function summary(doc) {
      const parts = [kindName(doc.kind)];
      if (doc.pages) parts.push(t('qw.reader.pages', { n: doc.pages }));
      parts.push(doc.refs ? (doc.refs === 1 ? t('qw.reader.oneRef') : t('qw.reader.refs', { n: doc.refs })) : t('qw.reader.noRefs'));
      return parts.join(' · ');
    }
    const progressOf = (doc) => (doc.blocks > 1 ? Math.min(100, Math.round(((doc.position || 0) / (doc.blocks - 1)) * 100)) : 0);

    function refLabel(r) {
      const name = ctx.bookName(r.bookId);
      if (r.whole) return `${name} ${r.chapter}`;
      if (Array.isArray(r.list)) return `${name} ${r.chapter}:${compact(r.list)}`;
      return r.endVerse && r.endVerse !== r.verse ? `${name} ${r.chapter}:${r.verse}-${r.endVerse}` : `${name} ${r.chapter}:${r.verse}`;
    }
    /** [35, 36, 40] -> "35-36,40" */
    function compact(list) {
      const parts = [];
      list.forEach((v, i) => {
        if (i > 0 && v === list[i - 1] + 1) parts[parts.length - 1][1] = v;
        else parts.push([v, v]);
      });
      return parts.map(([a, b]) => (a === b ? `${a}` : `${a}-${b}`)).join(',');
    }
    const refItem = (r) => ({ bookId: r.bookId, chapter: r.chapter, verse: r.verse, endVerse: r.whole ? 999 : (r.endVerse || r.verse) });

    // ---------- lista à esquerda ----------
    async function renderSide() {
      const side = $('reader-side');
      if (!side) return;
      const list = await api.readerList();
      // replaceChildren escreveria "null" no lugar do título vazio
      side.replaceChildren(...[
        el('button', { class: 'btn editor-new', id: 'reader-open', icon: 'file', text: t('qw.reader.open'), onclick: pick }),
        el('p', { class: 'reader-side-hint muted', text: t('qw.reader.drop') }),
        list.length ? el('div', { class: 'editor-side-title', icon: 'fileText', text: t('qw.reader.recent') }) : null,
        ...list.map((doc) => {
          const progress = progressOf(doc);
          return el('button', {
            class: `editor-item reader-item${current?.doc.id === doc.id ? ' active' : ''}`,
            title: doc.name,
            onclick: () => openDoc(doc.id),
            oncontextmenu: (event) => docMenu(event, doc)
          }, [
            el('span', { class: 'editor-item-title', text: doc.title }),
            el('span', { class: 'editor-item-meta', text: summary(doc) }),
            progress ? el('span', { class: 'reader-progress' }, [el('i', { style: `width:${progress}%` })]) : null
          ]);
        })
      ].filter(Boolean));
    }

    function docMenu(event, doc) {
      event.preventDefault();
      ctx.showContextMenu?.(event, doc.title, [
        { id: 'ctx-reader-remove', icon: 'trash', label: t('qw.reader.remove'), action: async () => {
          if (!(await api.confirm(t('qw.reader.removeConfirm', { title: doc.title })))) return;
          await api.readerRemove(doc.id);
          if (current?.doc.id === doc.id) { current = null; renderWelcome(); }
          renderSide();
        } }
      ]);
    }

    // ---------- abrir arquivos ----------
    function setLoading(text) {
      const main = $('reader-center');
      if (!main) return;
      main.replaceChildren(el('div', { class: 'reader-welcome' }, [
        el('div', { class: 'reader-spinner' }),
        el('p', { class: 'muted', id: 'reader-loading', text })
      ]));
    }

    async function pick() {
      if (busy) return;
      const file = await api.readerPick();
      if (!file?.ok) {
        if (file?.reason && file.reason !== 'canceled') toast(errorText(file.reason), 4000);
        return;
      }
      await importFile(file.name, file.bytes, file.size);
    }

    async function importFile(name, bytes, size = bytes.length) {
      if (busy) return;
      if (!Extract) { toast(errorText('invalid')); return; }
      busy = true;
      ctx.showSection('reader');
      setLoading(t('qw.reader.reading'));
      const stopProgress = api.onReaderProgress?.(({ page, total }) => {
        const node = $('reader-loading');
        if (node) node.textContent = t('qw.reader.readingPage', { page, total });
      });
      try {
        const result = await Extract.extract(name, bytes, {
          pdf: async (data) => {
            const out = await api.readerPdf(data);
            if (!out?.ok) throw Object.assign(new Error(out?.reason || 'invalid'), { code: out?.reason || 'invalid' });
            return out;
          }
        });
        const saved = await api.readerSave({ name, size, title: result.title, kind: result.kind, pages: result.pages, blocks: result.blocks });
        if (!saved?.ok) throw Object.assign(new Error(saved?.reason || 'invalid'), { code: saved?.reason || 'invalid' });
        busy = false;
        await openDoc(saved.doc.id);
      } catch (error) {
        console.warn('[QW] Leitor:', error);
        busy = false;
        if (current) renderDoc(); else renderWelcome();
        toast(errorText(error?.code || 'invalid'), 5000);
      } finally {
        busy = false;
        stopProgress?.();
      }
    }

    // ---------- texto ----------
    function blockNode(block, index) {
      const node = el(block.type === 'h' ? 'h3' : 'p', { class: 'reader-block', 'data-index': String(index) });
      let at = 0;
      (block.refs || []).forEach((r, i) => {
        if (r.s < at || r.e > block.text.length) return;
        if (r.s > at) node.appendChild(document.createTextNode(block.text.slice(at, r.s)));
        node.appendChild(el('span', {
          class: 'reader-ref', role: 'link', tabindex: '0', 'data-ref': String(i), text: block.text.slice(r.s, r.e)
        }));
        at = r.e;
      });
      if (at < block.text.length) node.appendChild(document.createTextNode(block.text.slice(at)));
      return node;
    }

    function nodesFor(from, to) {
      const { blocks } = current;
      const out = [];
      for (let i = from; i < to; i += 1) {
        const block = blocks[i];
        if (block.page && ((i > 0 && blocks[i - 1].page !== block.page) || (i === 0 && block.page > 1))) {
          out.push(el('div', { class: 'reader-page-tag', text: t('qw.reader.page', { n: block.page }) }));
        }
        out.push(blockNode(block, i));
      }
      return out;
    }

    function renderAround(index) {
      const text = $('reader-text');
      if (!text) return;
      first = Math.max(0, index - 10);
      last = Math.min(current.blocks.length, index + CHUNK);
      text.replaceChildren(el('div', { class: 'reader-sentinel', id: 'reader-top' }), ...nodesFor(first, last), el('div', { class: 'reader-sentinel', id: 'reader-bottom' }));
      observer?.disconnect();
      observer = new IntersectionObserver((entries) => {
        entries.forEach((entry) => {
          if (!entry.isIntersecting) return;
          if (entry.target.id === 'reader-bottom' && last < current.blocks.length) {
            const to = Math.min(current.blocks.length, last + CHUNK);
            entry.target.before(...nodesFor(last, to));
            last = to;
          } else if (entry.target.id === 'reader-top' && first > 0) {
            const from = Math.max(0, first - CHUNK);
            entry.target.after(...nodesFor(from, first)); // o Chromium mantém a posição (scroll anchoring)
            first = from;
          }
        });
      }, { root: $('reader-scroll'), rootMargin: '1500px 0px' });
      observer.observe($('reader-top'));
      observer.observe($('reader-bottom'));
    }

    function applyFont() {
      const size = Number(ctx.getState().docFontSize) || 18;
      $('reader-scroll')?.style.setProperty('--reader-font-size', `${size}px`);
    }

    function fontStep(delta) {
      const size = Math.min(28, Math.max(13, (Number(ctx.getState().docFontSize) || 18) + delta));
      ctx.saveState({ docFontSize: size });
      applyFont();
    }

    function savePosition() {
      clearTimeout(saveTimer);
      saveTimer = null;
      if (current) api.readerUpdate({ id: current.doc.id, position });
    }

    function renderDoc() {
      const center = $('reader-center');
      if (!center || !current) return;
      const { doc } = current;
      const searchInput = el('input', {
        type: 'search', class: 'reader-search', id: 'reader-search', placeholder: t('qw.reader.search'),
        oninput: () => { clearTimeout(searchInput.timer); searchInput.timer = setTimeout(() => runSearch(searchInput.value), 220); },
        onkeydown: (event) => { if (event.key === 'Escape') { searchInput.value = ''; drawEmptyPanel(); } }
      });
      center.replaceChildren(
        el('header', { class: 'reader-head' }, [
          el('div', { class: 'reader-head-title' }, [
            el('h2', { text: doc.title, title: doc.name }),
            el('span', { class: 'muted', text: summary(doc) }, [el('span', { class: 'reader-speech-status', id: 'reader-speech-status' })])
          ]),
          el('div', { class: 'reader-head-actions' }, [
            searchInput,
            el('button', { class: 'btn btn-ghost reader-listen', id: 'reader-listen', title: t('qw.reader.listenTitle'), onclick: listen }),
            el('button', { class: 'icon-btn reader-speech-extra hidden', title: t('qw.editor.prev'), icon: 'skipBack', onclick: () => skip(-1) }),
            el('button', { class: 'icon-btn reader-speech-extra hidden', title: t('qw.editor.next'), icon: 'skipForward', onclick: () => skip(1) }),
            el('button', { class: 'icon-btn reader-speech-extra hidden', title: t('qw.editor.stop'), icon: 'stop', onclick: () => stopSpeech() }),
            el('button', { class: 'btn btn-ghost', icon: 'link', text: t('qw.reader.refList'), onclick: showRefList }),
            ctx.getPaper && window.QWSettings?.paperPicker ? window.QWSettings.paperPicker({ el, t, getPaper: ctx.getPaper, setPaper: ctx.setPaper }) : null,
            el('button', { class: 'icon-btn', title: t('qw.bible.fontSmaller'), text: 'A−', onclick: () => fontStep(-1) }),
            el('button', { class: 'icon-btn', title: t('qw.bible.fontLarger'), text: 'A+', onclick: () => fontStep(1) })
          ])
        ]),
        el('div', { class: 'reader-scroll', id: 'reader-scroll' }, [el('article', { class: 'reader-text', id: 'reader-text' })])
      );
      const scroll = $('reader-scroll');
      scroll.addEventListener('scroll', () => {
        ctx.hidePreview?.();
        if (saveTimer) return;
        saveTimer = setTimeout(() => {
          const box = scroll.getBoundingClientRect();
          const node = document.elementFromPoint(box.left + box.width / 2, box.top + 24)?.closest?.('.reader-block');
          if (node && !speech.playing) position = Number(node.dataset.index) || 0;
          savePosition();
        }, 600);
      }, { passive: true });
      applyFont();
      updateSpeechUi();
      renderAround(position);
      requestAnimationFrame(() => $('reader-text')?.querySelector(`[data-index="${position}"]`)?.scrollIntoView({ block: 'start' }));
    }

    function renderWelcome() {
      const center = $('reader-center');
      if (!center) return;
      center.replaceChildren(el('div', { class: 'reader-welcome' }, [
        el('span', { class: 'reader-welcome-icon', icon: 'file' }),
        el('h2', { text: t('qw.reader.emptyTitle') }),
        el('p', { class: 'muted', text: t('qw.reader.emptyText') }),
        el('button', { class: 'btn', icon: 'file', text: t('qw.reader.open'), onclick: pick }),
        el('p', { class: 'muted small', text: t('qw.reader.openHint') })
      ]));
      drawEmptyPanel();
    }

    async function openDoc(id) {
      if (current && current.doc.id !== id) { savePosition(); stopSpeech(true); }
      const data = await api.readerGet(id);
      if (!data) {
        toast(t('qw.reader.lost'), 4000);
        await api.readerRemove(id);
        renderSide();
        return;
      }
      current = data;
      position = Math.min(data.doc.position || 0, data.blocks.length - 1);
      ctx.showSection('reader');
      api.readerUpdate({ id, opened: true });
      renderDoc();
      drawEmptyPanel();
      renderSide();
    }

    // ---------- leitura em voz ----------
    // As mesmas vozes e a mesma velocidade do resto do QuickVerse (api.ttsGetPrefs). A voz é a
    // do idioma do documento; as referências são ditas por extenso ("João, capítulo 3, versículo 16").
    const speech = {
      items: [], index: 0, token: 0, playing: false, paused: false, next: 0, docId: null,
      audio: null, source: null, finish: null, cache: new Map(), voiceId: null, prefs: null, voices: null, language: 'pt'
    };

    function speechItems() {
      const { blocks } = current;
      const to = Math.min(blocks.length, speech.next + LISTEN_STEP);
      for (let i = speech.next; i < to; i += 1) {
        const said = SpeechText.spokenText(blocks[i].text, blocks[i].refs, { bookName: ctx.bookName, language: speech.language });
        SpeechText.splitSentences(said).forEach((text) => speech.items.push({ index: i, text }));
      }
      speech.next = to;
    }

    function speechHighlight(index) {
      document.querySelectorAll('#reader-text .reading').forEach((node) => node.classList.remove('reading'));
      if (index === null || index === undefined || !current) return;
      if (index < first || index >= last) renderAround(index);
      const node = $('reader-text')?.querySelector(`[data-index="${index}"]`);
      if (!node) return;
      node.classList.add('reading');
      position = index;
      const box = node.getBoundingClientRect();
      const view = $('reader-scroll')?.getBoundingClientRect();
      if (view && (box.top < view.top + 40 || box.bottom > view.bottom - 40)) node.scrollIntoView({ block: 'center', behavior: 'smooth' });
    }

    function fetchAudio(i) {
      if (i >= speech.items.length) return null;
      if (!speech.cache.has(i)) {
        speech.cache.set(i, api.ttsSpeak({ voiceId: speech.voiceId, text: speech.items[i].text, speed: speech.prefs?.speed || 1 }));
      }
      return speech.cache.get(i);
    }

    function playBuffer(result) {
      return new Promise((resolve) => {
        if (!speech.audio) speech.audio = new AudioContext();
        const buffer = speech.audio.createBuffer(1, result.samples.length, result.sampleRate);
        buffer.copyToChannel(result.samples instanceof Float32Array ? result.samples : Float32Array.from(result.samples), 0);
        const source = speech.audio.createBufferSource();
        source.buffer = buffer;
        source.connect(speech.audio.destination);
        speech.source = source;
        speech.finish = resolve;
        source.onended = () => resolve();
        source.start();
      });
    }

    async function playFrom(index, token) {
      for (let i = index; ; i += 1) {
        if (token !== speech.token) return;
        // Os parágrafos seguintes, aos poucos (um livro inteiro de uma vez seria muito)
        while (i + 1 >= speech.items.length && speech.next < current.blocks.length) speechItems();
        if (i >= speech.items.length) break;
        speech.index = i;
        speechHighlight(speech.items[i].index);
        updateSpeechUi();
        const result = await fetchAudio(i);   // eslint-disable-line no-await-in-loop
        fetchAudio(i + 1);
        for (const key of [...speech.cache.keys()]) if (key < i) speech.cache.delete(key);
        if (token !== speech.token) return;
        if (!result?.ok) {
          toast(t('qw.editor.speechError'));
          stopSpeech();
          return;
        }
        if (result.samples?.length) await playBuffer(result);   // eslint-disable-line no-await-in-loop
      }
      if (token === speech.token) stopSpeech();
    }

    /** O parágrafo do texto selecionado, ou o que está no topo da janela */
    function startIndex() {
      const selection = window.getSelection();
      const anchor = selection?.anchorNode && $('reader-text')?.contains(selection.anchorNode) ? selection.anchorNode : null;
      const node = anchor && (anchor.nodeType === Node.ELEMENT_NODE ? anchor : anchor.parentElement)?.closest('.reader-block');
      if (node) return Number(node.dataset.index) || 0;
      const scroll = $('reader-scroll');
      if (!scroll) return position;
      const box = scroll.getBoundingClientRect();
      const top = document.elementFromPoint(box.left + box.width / 2, box.top + 24)?.closest?.('.reader-block');
      return top ? Number(top.dataset.index) || 0 : position;
    }

    async function listen() {
      if (!current) return;
      if (speech.playing) { pauseResume(); return; }
      if (!SpeechText) { toast(t('qw.editor.speechError')); return; }
      [speech.voices, speech.prefs] = await Promise.all([api.ttsVoices(), api.ttsGetPrefs()]);
      const language = SpeechText.guessLanguage(current.blocks.slice(0, 80).map((b) => b.text).join(' '));
      const list = speech.voices?.voices.filter((v) => v.language === language) || [];
      const chosen = list.find((v) => v.id === speech.prefs?.voices?.[language]);
      const voice = (chosen?.available && chosen) || list.find((v) => v.available) || chosen;
      if (!voice) { toast(t('qw.editor.noVoice')); return; }
      if (!voice.available) { toast(t('qw.editor.needsHd'), 6000); return; }
      stopSpeech(true);
      ctx.stopOtherSpeech?.();
      Object.assign(speech, { items: [], next: startIndex(), language, voiceId: voice.id, cache: new Map(), playing: true, paused: false, docId: current.doc.id });
      speechItems();
      if (!speech.items.length) { speech.playing = false; toast(t('qw.editor.nothingToRead')); updateSpeechUi(); return; }
      if (!speech.audio) speech.audio = new AudioContext();
      if (speech.audio.state === 'suspended') await speech.audio.resume();
      const token = ++speech.token;
      updateSpeechUi();
      playFrom(0, token);
    }

    function stopSpeech(silent = false) {
      speech.token += 1;
      try { speech.source?.stop(); } catch { /* já parou */ }
      speech.finish?.();
      Object.assign(speech, { source: null, finish: null, playing: false, paused: false, cache: new Map() });
      if (speech.audio?.state === 'suspended') speech.audio.resume();
      speechHighlight(null);
      if (!silent) updateSpeechUi();
    }

    async function pauseResume() {
      if (!speech.playing) return;
      if (speech.paused) { await speech.audio?.resume(); speech.paused = false; }
      else { await speech.audio?.suspend(); speech.paused = true; }
      updateSpeechUi();
    }

    function skip(delta) {
      if (!speech.playing) return;
      const next = Math.min(Math.max(0, speech.index + delta), speech.items.length - 1);
      speech.token += 1;
      try { speech.source?.stop(); } catch { /* já parou */ }
      speech.finish?.();
      speech.paused = false;
      if (speech.audio?.state === 'suspended') speech.audio.resume();
      playFrom(next, speech.token);
    }

    function updateSpeechUi() {
      const on = speech.playing && speech.docId === current?.doc.id;
      const button = $('reader-listen');
      if (button) {
        const label = !on ? t('qw.reader.listen') : speech.paused ? t('qw.editor.resume') : t('qw.editor.pause');
        button.replaceChildren(window.QWIcons.svg(on && !speech.paused ? 'pause' : 'sound'), document.createTextNode(label));
        button.classList.toggle('active', on && !speech.paused);
      }
      document.querySelectorAll('.reader-speech-extra').forEach((node) => node.classList.toggle('hidden', !on));
      const status = $('reader-speech-status');
      if (status) {
        const index = speech.items[speech.index]?.index;
        status.textContent = on && index !== undefined ? t('qw.reader.speechProgress', { current: index + 1, total: current.blocks.length }) : '';
      }
    }

    // Ir a um parágrafo (procura, lista de referências) e destacá-lo
    function jumpTo(index, refIndex = null) {
      if (!current) return;
      if (index < first || index >= last) renderAround(index);
      const node = $('reader-text')?.querySelector(`[data-index="${index}"]`);
      if (!node) return;
      node.scrollIntoView({ block: 'center' });
      const target = (refIndex !== null && node.querySelector(`.reader-ref[data-ref="${refIndex}"]`)) || node;
      target.classList.remove('reader-flash');
      void target.offsetWidth; // reinicia a animação
      target.classList.add('reader-flash');
      position = index;
      if (refIndex !== null && target !== node) openRef(target);
    }

    // ---------- painel à direita ----------
    function drawEmptyPanel() {
      const panel = $('reader-panel');
      if (!panel) return;
      document.querySelectorAll('.reader-ref.active').forEach((node) => node.classList.remove('active'));
      activeRef = null;
      panel.replaceChildren(el('div', { class: 'ss-panel-empty' }, [
        el('span', { class: 'ss-panel-empty-icon', icon: 'book' }),
        el('p', { text: current ? t('qw.reader.panelEmpty') : t('qw.reader.emptyText') })
      ]));
    }

    function refOf(node) {
      const block = current?.blocks[Number(node.closest('.reader-block')?.dataset.index)];
      return block?.refs?.[Number(node.dataset.ref)] || null;
    }

    async function openRef(node) {
      const r = refOf(node);
      const panel = $('reader-panel');
      if (!r || !panel) return;
      ctx.hidePreview?.();
      document.querySelectorAll('.reader-ref.active').forEach((n) => n.classList.remove('active'));
      node.classList.add('active');
      const label = refLabel(r);
      activeRef = label;
      const [data] = await ctx.verseTexts([refItem(r)]);
      if (activeRef !== label) return;
      const verses = (data?.verses || []).filter((v) => !Array.isArray(r.list) || r.list.includes(v.verse));
      const text = verses.map((v) => v.text).join(' ').replace(/\s+/g, ' ').trim();
      panel.replaceChildren(
        el('div', { class: 'panel-bar' }, [
          el('div', { class: 'ss-panel-head' }, [
            el('span', { class: 'sign-kind', icon: 'book', text: `${label}${data?.version ? ` · ${data.version}` : ''}` }),
            node.textContent.replace(/\s+/g, ' ').trim() !== label ? el('span', { class: 'muted small', text: node.textContent }) : null
          ]),
          el('button', { class: 'panel-close', title: t('qw.sign.close'), icon: 'close', onclick: drawEmptyPanel })
        ]),
        verses.length
          ? el('div', { class: 'ss-verse-text' }, verses.flatMap((v) => [verses.length > 1 ? el('sup', { text: String(v.verse) }) : null, `${v.text} `]))
          : el('p', { class: 'muted', text: t('qw.bible.notInVersion') }),
        el('div', { class: 'ss-verse-actions' }, [
          el('button', { class: 'btn btn-ghost', icon: 'external', text: t('qw.ss.openInBible'), onclick: () => ctx.openReference(label) }),
          el('button', { class: 'btn btn-ghost', icon: 'mic', text: t('qw.ctx.addSermon'), onclick: () => ctx.addToSermon(label) }),
          el('button', { class: 'btn btn-ghost', icon: 'bookmark', text: t('qw.ctx.addTheme'), onclick: (event) => ctx.addToTheme(event.currentTarget, [label]) }),
          text ? el('button', { class: 'btn btn-ghost', icon: 'copy', text: t('qw.ctx.copyVerse'), onclick: () => {
            api.copy(`${text}\r\n(${label} ${data.version || ''})`.trim());
            toast(t('qw.bible.copied'));
          } }) : null
        ])
      );
      panel.scrollTop = 0;
    }

    function showRefList() {
      const panel = $('reader-panel');
      if (!panel || !current) return;
      const found = new Map();
      current.blocks.forEach((block, index) => (block.refs || []).forEach((r, refIndex) => {
        const label = refLabel(r);
        const entry = found.get(label) || { label, index, refIndex, count: 0 };
        entry.count += 1;
        found.set(label, entry);
      }));
      const list = [...found.values()];
      activeRef = null;
      panel.replaceChildren(
        el('div', { class: 'panel-bar' }, [
          el('div', { class: 'ss-panel-head' }, [
            el('span', { class: 'sign-kind', icon: 'link', text: `${t('qw.reader.refList')} · ${list.length}` }),
            el('span', { class: 'muted small', text: t('qw.reader.refListHint') })
          ]),
          el('button', { class: 'panel-close', title: t('qw.sign.close'), icon: 'close', onclick: drawEmptyPanel })
        ]),
        list.length ? el('div', { class: 'reader-list' }, list.map((entry) => el('button', {
          class: 'reader-list-item',
          onclick: () => jumpTo(entry.index, entry.refIndex)
        }, [el('b', { text: entry.label }), entry.count > 1 ? el('span', { class: 'muted', text: `${entry.count}×` }) : null])))
          : el('p', { class: 'muted', text: t('qw.reader.noRefs') })
      );
      panel.scrollTop = 0;
    }

    const fold = (text) => String(text || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

    function runSearch(value) {
      const panel = $('reader-panel');
      if (!panel || !current) return;
      const query = fold(value.trim());
      if (query.length < 2) { drawEmptyPanel(); return; }
      const hits = [];
      for (let i = 0; i < current.blocks.length && hits.length < SEARCH_LIMIT; i += 1) {
        const at = fold(current.blocks[i].text).indexOf(query);
        if (at >= 0) hits.push({ index: i, at });
      }
      activeRef = null;
      panel.replaceChildren(
        el('div', { class: 'panel-bar' }, [
          el('span', { class: 'sign-kind', icon: 'search', text: `${t('qw.reader.search')} · ${hits.length}${hits.length >= SEARCH_LIMIT ? '+' : ''}` }),
          el('button', { class: 'panel-close', title: t('qw.sign.close'), icon: 'close', onclick: drawEmptyPanel })
        ]),
        hits.length ? el('div', { class: 'reader-list' }, hits.map(({ index, at }) => {
          const block = current.blocks[index];
          const start = Math.max(0, at - 50);
          return el('button', { class: 'reader-hit', onclick: () => jumpTo(index) }, [
            block.page ? el('small', { class: 'muted', text: t('qw.reader.page', { n: block.page }) }) : null,
            el('span', {}, [
              start > 0 ? '…' : '',
              block.text.slice(start, at),
              el('mark', { text: block.text.slice(at, at + query.length) }),
              block.text.slice(at + query.length, at + query.length + 90),
              at + query.length + 90 < block.text.length ? '…' : ''
            ])
          ]);
        })) : el('p', { class: 'muted', text: t('qw.reader.searchNone') }),
        hits.length >= SEARCH_LIMIT ? el('p', { class: 'muted small', text: t('qw.reader.searchMore', { n: SEARCH_LIMIT }) }) : null
      );
      panel.scrollTop = 0;
    }

    // ---------- eventos ----------
    const section = () => $('section-reader');
    document.addEventListener('click', (event) => {
      const node = event.target.closest?.('#section-reader .reader-ref');
      if (node) openRef(node);
    });
    document.addEventListener('keydown', (event) => {
      const node = event.target.closest?.('#section-reader .reader-ref');
      if (node && (event.key === 'Enter' || event.key === ' ')) { event.preventDefault(); openRef(node); }
    });
    document.addEventListener('mouseover', (event) => {
      const node = event.target.closest?.('#section-reader .reader-ref');
      if (!node || node.classList.contains('active')) return;
      const r = refOf(node);
      if (r) ctx.previewRef?.(node, refItem(r), refLabel(r), r.list || null);
    });
    document.addEventListener('mouseout', (event) => {
      if (event.target.closest?.('#section-reader .reader-ref')) ctx.hidePreview?.();
    });
    // Arrastar um arquivo para a aba
    section()?.addEventListener('dragover', (event) => {
      if (![...(event.dataTransfer?.types || [])].includes('Files')) return;
      event.preventDefault();
      section().classList.add('reader-drop');
    });
    section()?.addEventListener('dragleave', (event) => {
      if (!section().contains(event.relatedTarget)) section().classList.remove('reader-drop');
    });
    section()?.addEventListener('drop', async (event) => {
      event.preventDefault();
      section().classList.remove('reader-drop');
      const file = event.dataTransfer?.files?.[0];
      if (!file) return;
      if (file.size > (Extract?.MAX_BYTES || Infinity)) { toast(errorText('too-big'), 4000); return; }
      await importFile(file.name, new Uint8Array(await file.arrayBuffer()), file.size);
    });
    window.addEventListener('beforeunload', savePosition);

    async function open() {
      if (!$('reader-center')?.childElementCount) {
        if (current) renderDoc(); else renderWelcome();
      }
      await renderSide();
    }

    function leave() {
      ctx.hidePreview?.();
      if (current) savePosition();
    }

    return { open, leave, pick, importFile, stopSpeech: () => stopSpeech() };
  }

  window.QWReader = { create };
})();
