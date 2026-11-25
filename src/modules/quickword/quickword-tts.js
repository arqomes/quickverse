// src/modules/quickword/quickword-tts.js - Leitura em voz alta no QuickWord
//
// Carregado antes de quickword-renderer.js. O áudio é gerado no processo
// principal (sherpa-onnx) versículo a versículo e tocado com a Web Audio API.
// Enquanto um versículo soa, o seguinte já está a ser preparado.
(() => {
  const SPEEDS = [0.8, 0.9, 1, 1.1, 1.25, 1.5];
  const MB = 1024 * 1024;

  function create(ctx) {
    const { api, el, t, toast, getPassage, getState, saveState, getBoot, bookName, versionLanguage, nextChapter } = ctx;

    let voicesInfo = null;        // { voices, hd }
    let audioCtx = null;
    let source = null;
    let playing = false;          // a ler (ou em pausa)
    let paused = false;
    let session = 0;              // muda a cada início/paragem: descarta áudio antigo
    let queue = [];               // [{ verse|null, text }]
    let index = 0;
    let cache = new Map();        // índice -> Promise<{ ok, sampleRate, samples }>
    let column = 0;               // coluna (versão) lida em modo de comparação
    let internalNav = false;
    let resume = null;            // { verse }: retomar depois de trocar as versões de lugar
    let downloading = null;       // { done, total }
    let speech = { voices: {}, speed: 1 };   // voz e velocidade, comuns ao QuickVerse

    const bar = () => document.getElementById('tts-bar');
    // autoNext é só do QuickWord; voz e velocidade são partilhadas (config.speech)
    const prefs = () => ({ autoNext: true, ...(getState().tts || {}), voices: speech.voices, speed: speech.speed });
    const savePrefs = (partial) => {
      if (partial.voices || partial.speed !== undefined) {
        speech = { voices: { ...speech.voices, ...(partial.voices || {}) }, speed: partial.speed ?? speech.speed };
        api.ttsSetPrefs(speech);
      }
      if (partial.autoNext !== undefined) {
        saveState({ tts: { ...(getState().tts || {}), autoNext: partial.autoNext } });
      }
    };

    // ---------- vozes ----------
    async function refreshVoices() {
      [voicesInfo, speech] = await Promise.all([api.ttsVoices(), api.ttsGetPrefs()]);
      return voicesInfo;
    }

    // Mudanças feitas nas Configurações do QuickVerse (ou noutra janela)
    api.onTtsPrefsChanged((next) => {
      const changed = JSON.stringify(next) !== JSON.stringify(speech);
      speech = next;
      if (changed) { renderBar(); restartAtCurrent(); }
    });
    api.onTtsVoicesChanged((info) => {
      voicesInfo = info;
      renderBar();
    });

    function readableColumns() {
      const passage = getPassage();
      if (!passage) return [];
      return passage.columns
        .map((c, i) => ({ ...c, index: i }))
        .filter((c) => !c.original && c.available && c.verses.length);
    }

    function currentColumn() {
      const cols = readableColumns();
      return cols.find((c) => c.index === column) || cols[0] || null;
    }

    function languageOf(col) {
      return col ? versionLanguage(col.id) : getBoot().language;
    }

    function voiceFor(language) {
      const list = voicesInfo?.voices.filter((v) => v.language === language) || [];
      const chosen = prefs().voices[language];
      return list.find((v) => v.id === chosen) || list.find((v) => v.available) || list[0] || null;
    }

    // ---------- áudio ----------
    function ensureAudio() {
      if (!audioCtx) audioCtx = new AudioContext();
      return audioCtx;
    }

    function clean(text) {
      const doc = new DOMParser().parseFromString(String(text || ''), 'text/html');
      return (doc.body.textContent || '').replace(/[¶\[\]]/g, ' ').replace(/\s+/g, ' ').trim();
    }

    function buildQueue(startVerse) {
      const passage = getPassage();
      const col = currentColumn();
      if (!passage || !col) return [];
      const items = [];
      const verses = col.verses.filter((v) => !startVerse || v.verse >= startVerse);
      if (!startVerse || startVerse <= (col.verses[0]?.verse || 1)) {
        items.push({ verse: null, text: t('qw.tts.chapterIntro', { book: bookName(passage.bookId), chapter: passage.chapter }) });
      }
      verses.forEach((v) => {
        const text = clean(v.text);
        if (text) items.push({ verse: v.verse, text });
      });
      return items;
    }

    function generate(i) {
      if (!cache.has(i)) {
        const voice = voiceFor(languageOf(currentColumn()));
        cache.set(i, api.ttsSpeak({ voiceId: voice?.id, text: queue[i].text, speed: prefs().speed }));
      }
      return cache.get(i);
    }

    function highlight(verse) {
      document.querySelectorAll('#reader .speaking').forEach((n) => n.classList.remove('speaking'));
      if (!verse) return;
      const node = document.querySelector(`#reader [data-verse="${verse}"]`);
      if (!node) return;
      node.classList.add('speaking');
      const box = node.getBoundingClientRect();
      const reader = document.getElementById('reader').getBoundingClientRect();
      if (box.top < reader.top + 40 || box.bottom > reader.bottom - 40) node.scrollIntoView({ block: 'center', behavior: 'smooth' });
    }

    async function playFrom(i) {
      const mySession = session;
      if (i >= queue.length) {
        await chapterFinished(mySession);
        return;
      }
      index = i;
      const item = queue[i];
      highlight(item.verse);
      updateBar();
      const result = await generate(i);
      if (mySession !== session) return;
      if (!result?.ok) {
        stop();
        if (result?.message === 'VOICE_NOT_INSTALLED') showDownloadOffer();
        else toast(t('qw.tts.error', { message: result?.message || '?' }));
        return;
      }
      // Preparar o seguinte enquanto este soa
      if (i + 1 < queue.length) generate(i + 1);
      for (const key of [...cache.keys()]) if (key < i) cache.delete(key);

      const context = ensureAudio();
      if (!result.samples.length) { playFrom(i + 1); return; }
      const buffer = context.createBuffer(1, result.samples.length, result.sampleRate);
      buffer.copyToChannel(result.samples instanceof Float32Array ? result.samples : Float32Array.from(result.samples), 0);
      source = context.createBufferSource();
      source.buffer = buffer;
      source.connect(context.destination);
      source.onended = () => {
        if (mySession !== session || source?.buffer !== buffer) return;
        source = null;
        playFrom(i + 1);
      };
      source.start();
      updateBar();
    }

    async function chapterFinished(mySession) {
      highlight(null);
      if (prefs().autoNext && mySession === session) {
        internalNav = true;
        const moved = await nextChapter();
        internalNav = false;
        if (moved && mySession === session) {
          queue = buildQueue(null);
          cache = new Map();
          playFrom(0);
          return;
        }
      }
      stop();
    }

    async function start(fromVerse = null) {
      if (!voicesInfo) await refreshVoices();
      const col = currentColumn();
      if (!col) {
        toast(t('qw.tts.origUnsupported'));
        return;
      }
      const voice = voiceFor(languageOf(col));
      if (!voice) {
        toast(t('qw.tts.noVoice', { language: t(`qw.tts.lang.${languageOf(col)}`) }));
        return;
      }
      if (!voice.available) {
        showDownloadOffer();
        return;
      }
      stopAudio();
      session += 1;
      ensureAudio();
      if (audioCtx.state === 'suspended') await audioCtx.resume();
      queue = buildQueue(fromVerse);
      cache = new Map();
      playing = true;
      paused = false;
      playFrom(0);
    }

    function stopAudio() {
      if (source) {
        try { source.onended = null; source.stop(); } catch {}
        source = null;
      }
    }

    function stop() {
      session += 1;
      stopAudio();
      playing = false;
      paused = false;
      cache = new Map();
      highlight(null);
      if (audioCtx && audioCtx.state === 'suspended') audioCtx.resume();
      updateBar();
    }

    async function togglePause() {
      if (!playing) {
        const selected = ctx.getSelectedVerses();
        start(selected.length ? selected[0] : null);
        return;
      }
      ensureAudio();
      if (paused) {
        await audioCtx.resume();
        paused = false;
      } else {
        await audioCtx.suspend();
        paused = true;
      }
      updateBar();
    }

    function jump(delta) {
      if (!playing) return;
      const target = Math.max(0, Math.min(queue.length - 1, index + delta));
      session += 1;
      stopAudio();
      if (paused) { audioCtx.resume(); paused = false; }
      playFrom(target);
    }

    // Mudar voz/velocidade/versão a meio: recomeça no versículo atual
    function restartAtCurrent() {
      if (!playing) return;
      const verse = queue[index]?.verse || null;
      start(verse);
    }

    // ---------- download das vozes HD ----------
    function formatMb(bytes) {
      return `${Math.round(bytes / MB)} MB`;
    }

    function showDownloadOffer() {
      const panel = document.getElementById('tts-download');
      if (!panel) return;
      panel.classList.remove('hidden');
      renderDownload();
    }

    function renderDownload() {
      const panel = document.getElementById('tts-download');
      if (!panel || panel.classList.contains('hidden')) return;
      panel.innerHTML = '';
      const total = voicesInfo?.hd.totalBytes || 0;
      if (downloading) {
        const percent = downloading.total ? Math.floor((downloading.done / downloading.total) * 100) : 0;
        panel.append(
          el('span', { text: t('qw.tts.downloading', { percent, done: formatMb(downloading.done), total: formatMb(downloading.total) }) }),
          el('span', { class: 'plan-mini-bar tts-progress' }, [el('span', { style: `width:${percent}%` })]),
          el('button', { class: 'btn btn-ghost', text: t('qw.tts.cancel'), onclick: () => api.ttsDownloadCancel() })
        );
        return;
      }
      panel.append(
        el('div', { class: 'tts-download-text' }, [
          el('strong', { text: t('qw.tts.downloadTitle') }),
          el('span', { text: t('qw.tts.downloadText', { size: formatMb(total) }) })
        ]),
        el('button', { class: 'btn', text: t('qw.tts.download'), onclick: downloadHd }),
        el('button', { class: 'icon-mini', icon: 'close', title: t('qw.tts.close'), onclick: () => panel.classList.add('hidden') })
      );
    }

    async function downloadHd() {
      downloading = { done: 0, total: voicesInfo?.hd.totalBytes || 1 };
      renderDownload();
      const result = await api.ttsDownload();
      downloading = null;
      await refreshVoices();
      const panel = document.getElementById('tts-download');
      if (result?.ok) {
        panel?.classList.add('hidden');
        toast(t('qw.tts.downloadDone'));
        renderBar();
      } else {
        if (!result?.canceled) toast(t('qw.tts.downloadFailed', { message: result?.message || '?' }));
        renderDownload();
      }
    }

    api.onTtsDownloadProgress((progress) => {
      if (!downloading) return;
      downloading = progress;
      renderDownload();
    });

    // ---------- barra ----------
    function voiceSelect(language) {
      const select = el('select', { class: 'tts-voice', title: t('qw.tts.voice') });
      const list = voicesInfo.voices.filter((v) => v.language === language);
      const current = voiceFor(language);
      list.forEach((v) => {
        const label = v.hd
          ? (v.available ? `${v.name} · HD` : `${v.name} · HD (${t('qw.tts.toDownload', { size: formatMb(voicesInfo.hd.totalBytes) })})`)
          : v.name;
        select.appendChild(el('option', { value: v.id, selected: current && v.id === current.id, text: label }));
      });
      select.addEventListener('change', () => {
        savePrefs({ voices: { ...prefs().voices, [language]: select.value } });
        const voice = voicesInfo.voices.find((v) => v.id === select.value);
        if (voice && !voice.available) {
          stop();
          showDownloadOffer();
          return;
        }
        restartAtCurrent();
      });
      return select;
    }

    function renderBar() {
      const node = bar();
      if (!node || node.classList.contains('hidden') || !voicesInfo) return;
      node.innerHTML = '';
      const cols = readableColumns();
      const col = currentColumn();
      const language = languageOf(col);

      const speed = el('select', { class: 'tts-speed', title: t('qw.tts.speed') }, SPEEDS.map((s) => el('option', { value: s, selected: s === prefs().speed, text: `${s}×` })));
      speed.addEventListener('change', () => { savePrefs({ speed: Number(speed.value) }); restartAtCurrent(); });

      const auto = el('input', { type: 'checkbox', checked: prefs().autoNext });
      auto.addEventListener('change', () => savePrefs({ autoNext: auto.checked }));

      const versionPicker = cols.length > 1
        ? (() => {
          const select = el('select', { title: t('qw.tts.version') }, cols.map((c) => el('option', { value: c.index, selected: col && c.index === col.index, text: c.id })));
          select.addEventListener('change', () => { column = Number(select.value); renderBar(); restartAtCurrent(); });
          return select;
        })()
        : null;

      node.append(...[
        el('button', { class: 'icon-btn', id: 'tts-prev', title: t('qw.tts.prev'), icon: 'skipBack', onclick: () => jump(-1) }),
        el('button', { class: 'icon-btn tts-main', id: 'tts-play', title: playing && !paused ? t('qw.tts.pause') : t('qw.tts.play'), icon: playing && !paused ? 'pause' : 'play', onclick: togglePause }),
        el('button', { class: 'icon-btn', id: 'tts-stop', title: t('qw.tts.stop'), icon: 'stop', onclick: stop }),
        el('button', { class: 'icon-btn', id: 'tts-next', title: t('qw.tts.next'), icon: 'skipForward', onclick: () => jump(1) }),
        el('span', { class: 'tts-status', id: 'tts-status' }),
        el('span', { class: 'plan-banner-spacer' }),
        versionPicker,
        col ? voiceSelect(language) : el('span', { class: 'muted', text: t('qw.tts.origUnsupported') }),
        speed,
        el('label', { class: 'toggle tts-auto', title: t('qw.tts.autoNext') }, [auto, el('span', { text: t('qw.tts.autoNextShort') })]),
        el('button', { class: 'icon-mini', title: t('qw.tts.close'), icon: 'close', onclick: close })
      ].filter(Boolean));
      updateBar();
    }

    function updateBar() {
      const play = document.getElementById('tts-play');
      if (play) {
        play.replaceChildren(window.QWIcons.svg(playing && !paused ? 'pause' : 'play'));
        play.title = playing && !paused ? t('qw.tts.pause') : t('qw.tts.play');
      }
      const status = document.getElementById('tts-status');
      if (status) {
        const passage = getPassage();
        const item = queue[index];
        if (playing && passage) {
          const ref = `${bookName(passage.bookId)} ${passage.chapter}${item?.verse ? ':' + item.verse : ''}`;
          status.textContent = paused ? `${t('qw.tts.pause')} · ${ref}` : t('qw.tts.reading', { ref });
        } else {
          status.textContent = '';
        }
      }
      document.getElementById('btn-tts')?.classList.toggle('active', playing);
    }

    async function open() {
      ctx.showSection('bible');
      const node = bar();
      node.classList.remove('hidden');
      await refreshVoices();
      renderBar();
    }

    function close() {
      stop();
      bar().classList.add('hidden');
      document.getElementById('tts-download')?.classList.add('hidden');
    }

    function toggle() {
      if (bar().classList.contains('hidden')) open();
      else close();
    }

    /** Chamado pelo renderer sempre que um capítulo é carregado */
    function onPassageLoaded() {
      if (resume) {
        const { verse } = resume;
        resume = null;
        if (!bar().classList.contains('hidden')) renderBar();
        start(verse);
        return;
      }
      if (!internalNav && playing) stop();
      if (!bar().classList.contains('hidden')) renderBar();
    }

    /**
     * As versões trocaram de lugar: volta a ler a primeira coluna. Se estava a ler,
     * continua no mesmo versículo com a versão que passou para lá.
     */
    function followFirstColumn() {
      column = 0;
      if (playing) {
        resume = { verse: queue[index]?.verse || null };
        session += 1;
        stopAudio();
        if (paused) { audioCtx?.resume(); paused = false; }
      }
    }

    return { open, close, toggle, start, stop, onPassageLoaded, followFirstColumn, isPlaying: () => playing };
  }

  window.QWTts = { create };
})();
