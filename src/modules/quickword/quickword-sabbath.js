// src/modules/quickword/quickword-sabbath.js - Aba "Escola Sabatina"
//
// Carregado antes de quickword-renderer.js. O renderer chama
// window.QWSabbath.create(ctx). As lições vêm da API da Adventech pelo processo
// principal (sabbath-service.js); o HTML de cada dia é limpo aqui antes de ser
// mostrado e os versículos citados abrem num painel ao lado.
(() => {
  // Etiquetas que ficam no texto da lição (o resto fica só com o conteúdo)
  const ALLOWED = new Set(['P', 'H1', 'H2', 'H3', 'H4', 'H5', 'STRONG', 'B', 'EM', 'I', 'U', 'BLOCKQUOTE', 'UL', 'OL', 'LI',
    'BR', 'HR', 'SUP', 'SUB', 'CODE', 'TABLE', 'THEAD', 'TBODY', 'TR', 'TD', 'TH', 'SPAN', 'DIV', 'SMALL']);
  const DROP = new Set(['SCRIPT', 'STYLE', 'IFRAME', 'OBJECT', 'EMBED', 'FORM', 'INPUT', 'BUTTON', 'IMG', 'VIDEO', 'AUDIO', 'SVG', 'LINK', 'META']);

  /** Copia só o que é seguro; <a class="verse" verse="..."> vira um botão de versículo */
  function cleanNode(node) {
    if (node.nodeType === Node.TEXT_NODE) return document.createTextNode(node.textContent);
    if (node.nodeType !== Node.ELEMENT_NODE) return null;
    const tag = node.tagName.toUpperCase();
    if (DROP.has(tag)) return null;
    const children = [...node.childNodes].map(cleanNode).filter(Boolean);
    if (tag === 'A' && node.classList.contains('verse') && node.getAttribute('verse')) {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'ss-verse';
      button.dataset.verse = node.getAttribute('verse').slice(0, 200);
      children.forEach((child) => button.appendChild(child));
      return button;
    }
    if (!ALLOWED.has(tag)) {
      const fragment = document.createDocumentFragment();
      children.forEach((child) => fragment.appendChild(child));
      return fragment;
    }
    const out = document.createElement(tag.toLowerCase());
    children.forEach((child) => out.appendChild(child));
    return out;
  }

  function sanitize(html) {
    const parsed = new DOMParser().parseFromString(`<body>${String(html || '')}</body>`, 'text/html');
    const fragment = document.createDocumentFragment();
    [...parsed.body.childNodes].forEach((child) => {
      const clean = cleanNode(child);
      if (clean) fragment.appendChild(clean);
    });
    return fragment;
  }

  // Datas da API: "dd/mm/aaaa"
  function parseDate(text) {
    const m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(text || '');
    return m ? Date.UTC(Number(m[3]), Number(m[2]) - 1, Number(m[1])) : NaN;
  }
  function todayUTC() {
    const now = new Date();
    return Date.UTC(now.getFullYear(), now.getMonth(), now.getDate());
  }
  const contains = (start, end, day = todayUTC()) => parseDate(start) <= day && day <= parseDate(end);

  function create(ctx) {
    const { api, el, t, toast, showSection, getState, saveState } = ctx;

    let quarterlies = [];
    let quarterly = null;      // { id, title, lessons, ... }
    let lesson = null;         // { id, title, days }
    let dayId = null;
    let reading = null;        // { title, date, content, bible }
    let language = null;
    let loading = 0;
    let bibleVersion = null;   // versão escolhida no painel de versículos (ex.: "ARC")

    const $ = (id) => document.getElementById(id);
    const prefs = () => getState().sabbath || {};
    const savePrefs = (partial) => saveState({ sabbath: { ...prefs(), ...partial } });

    function dateLabel(text, style = 'medium') {
      const value = parseDate(text);
      if (Number.isNaN(value)) return text || '';
      return new Intl.DateTimeFormat(ctx.getBoot().dateLocale, { dateStyle: style, timeZone: 'UTC' }).format(new Date(value));
    }

    function weekday(text) {
      const value = parseDate(text);
      if (Number.isNaN(value)) return '';
      return new Intl.DateTimeFormat(ctx.getBoot().dateLocale, { weekday: 'short', timeZone: 'UTC' }).format(new Date(value));
    }

    async function cover(img, url) {
      if (!url) return;
      const data = await api.ssImage(url).catch(() => null);
      if (data && img.isConnected) { img.src = data; img.classList.remove('hidden'); }
    }

    function busy(on) {
      loading += on ? 1 : -1;
      $('ss-main')?.classList.toggle('loading', loading > 0);
    }

    function showError(error) {
      const main = $('ss-content');
      if (!main) return;
      main.replaceChildren(el('div', { class: 'ss-error' }, [
        el('p', { text: t('qw.ss.offline') }),
        el('p', { class: 'muted small', text: String(error?.message || error || '') }),
        el('button', { class: 'btn', text: t('qw.ss.retry'), onclick: () => open(true) })
      ]));
    }

    // ---------- dados ----------
    async function loadQuarterlies() {
      quarterlies = await api.ssQuarterlies(language);
    }

    /** Trimestral a abrir: o escolhido antes, ou o atual do mesmo grupo (Adultos por omissão) */
    function pickQuarterly() {
      const p = prefs();
      const saved = quarterlies.find((q) => q.id === p.quarterly);
      if (saved && p.pinnedQuarterly) return saved;
      const group = saved?.group || quarterlies[0]?.group;
      return quarterlies.find((q) => q.group === group && contains(q.startDate, q.endDate))
        || quarterlies.find((q) => contains(q.startDate, q.endDate))
        || saved || quarterlies[0] || null;
    }

    async function selectQuarterly(id, { userChoice = false } = {}) {
      busy(true);
      try {
        quarterly = await api.ssQuarterly({ language, quarterly: id });
        const current = quarterly.lessons.find((l) => contains(l.startDate, l.endDate));
        const saved = quarterly.lessons.find((l) => l.id === prefs().lesson && prefs().quarterly === id);
        const target = userChoice ? (current || quarterly.lessons[0]) : (saved && !current ? saved : current || saved || quarterly.lessons[0]);
        savePrefs({ quarterly: id, ...(userChoice ? { pinnedQuarterly: !quarterlies.find((q) => q.id === id && contains(q.startDate, q.endDate)) } : {}) });
        renderSide();
        if (target) await selectLesson(target.id);
        else { lesson = null; reading = null; renderMain(); }
      } catch (error) {
        showError(error);
      } finally {
        busy(false);
      }
    }

    async function selectLesson(id, preferredDay = null) {
      busy(true);
      try {
        lesson = { id, ...(await api.ssLesson({ language, quarterly: quarterly.id, lesson: id })) };
        const today = lesson.days.find((d) => parseDate(d.date) === todayUTC());
        const saved = prefs().lesson === id ? lesson.days.find((d) => d.id === prefs().day) : null;
        const target = lesson.days.find((d) => d.id === preferredDay) || today || saved || lesson.days[0];
        savePrefs({ lesson: id });
        renderSide();
        if (target) await selectDay(target.id);
        else { reading = null; renderMain(); }
      } catch (error) {
        showError(error);
      } finally {
        busy(false);
      }
    }

    async function selectDay(id) {
      busy(true);
      try {
        dayId = id;
        stopSpeech(true);
        reading = await api.ssRead({ language, quarterly: quarterly.id, lesson: lesson.id, day: id });
        savePrefs({ day: id });
        closeVersePanel();
        renderMain();
        $('ss-scroll')?.scrollTo({ top: 0 });
      } catch (error) {
        showError(error);
      } finally {
        busy(false);
      }
    }

    // ---------- barra lateral ----------
    function renderSide() {
      const side = $('ss-side');
      if (!side) return;
      side.innerHTML = '';

      const langSelect = el('select', { class: 'ss-select', 'aria-label': t('qw.ss.language') },
        [['pt', 'Português'], ['en', 'English'], ['es', 'Español']].map(([value, label]) => el('option', { value, text: label, selected: value === language })));
      langSelect.addEventListener('change', async () => {
        language = langSelect.value;
        savePrefs({ language, quarterly: null, lesson: null, day: null, pinnedQuarterly: false });
        await open(true);
      });

      // Trimestrais agrupados (Lição Adultos, Jovens, edições locais...)
      const qSelect = el('select', { class: 'ss-select', 'aria-label': t('qw.ss.quarterly') });
      const groups = new Map();
      quarterlies.forEach((q) => {
        const name = q.group || t('qw.ss.other');
        if (!groups.has(name)) groups.set(name, el('optgroup', { label: name }));
        groups.get(name).appendChild(el('option', { value: q.id, selected: quarterly && q.id === quarterly.id, text: `${q.title} — ${q.humanDate}` }));
      });
      groups.forEach((group) => qSelect.appendChild(group));
      qSelect.addEventListener('change', () => selectQuarterly(qSelect.value, { userChoice: true }));

      side.append(
        el('div', { class: 'editor-side-title', icon: 'globe', text: t('qw.ss.language') }), langSelect,
        el('div', { class: 'editor-side-title', icon: 'calendar', text: t('qw.ss.quarterly') }), qSelect
      );

      if (quarterly) {
        const img = el('img', { class: 'ss-cover hidden', alt: '' });
        cover(img, quarterly.cover);
        side.appendChild(el('div', { class: 'ss-quarterly', style: quarterly.color ? `--ss-color:${quarterly.color}` : '' }, [
          el('div', { class: 'ss-cover-box' }, [img]),
          el('div', { class: 'ss-quarterly-text' }, [
            el('div', { class: 'ss-quarterly-title', text: quarterly.title }),
            el('div', { class: 'muted small', text: quarterly.humanDate })
          ])
        ]));
        side.appendChild(el('div', { class: 'editor-side-title', icon: 'list', text: t('qw.ss.lessons') }));
        quarterly.lessons.forEach((l, index) => {
          const isCurrent = contains(l.startDate, l.endDate);
          side.appendChild(el('button', {
            class: `editor-item ss-lesson${lesson && lesson.id === l.id ? ' active' : ''}${isCurrent ? ' current' : ''}`,
            'data-lesson': l.id,
            onclick: () => selectLesson(l.id),
            oncontextmenu: (event) => lessonMenu(event, l, index)
          }, [
            el('span', { class: 'ss-lesson-num', text: String(Number(l.id) || index + 1) }),
            el('span', { class: 'editor-item-title', text: l.title }),
            el('span', { class: 'editor-item-meta', text: `${dateLabel(l.startDate)} – ${dateLabel(l.endDate)}${isCurrent ? ` · ${t('qw.ss.thisWeek')}` : ''}` })
          ]));
        });
        // Levar a lista até à lição aberta
        setTimeout(() => side.querySelector('.ss-lesson.active')?.scrollIntoView({ block: 'nearest' }), 0);
      }
    }

    // ---------- exportar a semana em PDF ----------
    function lessonMenu(event, l, index) {
      event.preventDefault();
      if (!ctx.showContextMenu) return;
      const n = Number(l.id) || index + 1;
      ctx.showContextMenu(event, `${t('qw.ss.lesson', { n })} · ${l.title}`, [
        { id: 'ctx-ss-pdf', icon: 'file', label: t('qw.ss.exportWeek'), hint: t('qw.ss.exportWeekHint'), action: () => exportWeek(l, n) }
      ]);
    }

    const escapeHtml = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

    /** HTML limpo de um dia, com as citações como texto (sem botões) */
    function printableContent(html) {
      const box = document.createElement('div');
      box.appendChild(sanitize(html));
      box.querySelectorAll('button.ss-verse').forEach((button) => {
        const span = document.createElement('span');
        span.className = 'ref';
        span.textContent = button.textContent;
        button.replaceWith(span);
      });
      return box.innerHTML;
    }

    /**
     * Os sete dias da lição (sábado a sexta), pela data: um por dia, sem extras como
     * o "Auxiliar" do professor, que tem a mesma data de sexta-feira.
     */
    function weekDays(days) {
      const seen = new Set();
      return days
        .map((d, order) => ({ d, order, time: parseDate(d.date) }))
        .sort((a, b) => (a.time - b.time) || (a.order - b.order))
        .filter(({ d, time }) => {
          const key = Number.isNaN(time) ? d.id : time;
          if (seen.has(key)) return false;
          seen.add(key);
          return true;
        })
        .slice(0, 7)
        .map(({ d }) => d);
    }

    let exporting = false;
    async function exportWeek(l, n) {
      if (exporting || !quarterly) return;
      exporting = true;
      busy(true);
      toast(t('qw.ss.exporting'));
      try {
        const info = await api.ssLesson({ language, quarterly: quarterly.id, lesson: l.id });
        const days = weekDays(info.days || []);
        const reads = await Promise.all(days.map((d) => api.ssRead({ language, quarterly: quarterly.id, lesson: l.id, day: d.id })));
        const title = info.title || l.title;
        const range = `${dateLabel(info.startDate || l.startDate)} – ${dateLabel(info.endDate || l.endDate)}`;
        const sections = reads.map((r, i) => `
          <section class="day">
            <div class="date">${escapeHtml(dateLabel(r.date || days[i].date, 'full'))}</div>
            <h2>${escapeHtml(r.title || days[i].title)}</h2>
            ${printableContent(r.content)}
          </section>`).join('');
        const html = `<!DOCTYPE html><html lang="${escapeHtml(language)}"><head><meta charset="utf-8"><title>${escapeHtml(title)}</title><style>
          @page { size: A4; margin: 18mm 16mm; }
          body { font-family: Georgia, "Times New Roman", serif; color: #1d1d1f; background: #fff; margin: 0; line-height: 1.55; font-size: 12pt; }
          .cover { border-bottom: 2px solid #e07b39; padding-bottom: 10px; margin-bottom: 8px; }
          .eyebrow { color: #9a4a12; font-size: 10pt; text-transform: uppercase; letter-spacing: .06em; }
          .cover h1 { font-size: 22pt; margin: 4px 0 4px; }
          .quarterly { color: #666; font-size: 10.5pt; }
          .day { break-before: page; }
          .day:first-of-type { break-before: auto; margin-top: 18px; }
          .date { color: #9a4a12; font-size: 10pt; letter-spacing: .03em; }
          .date::first-letter { text-transform: uppercase; }
          .day > h2 { font-size: 17pt; margin: 2px 0 12px; }
          h1, h2, h3, h4 { break-after: avoid; } h3 { font-size: 13.5pt; margin: 14px 0 6px; } h4 { font-size: 12pt; }
          p { margin: 0 0 9px; } li { margin-bottom: 4px; }
          blockquote { margin: 8px 0 12px; padding: 8px 14px; border-left: 3px solid #e07b39; background: #faf6f1; }
          code { font-family: inherit; font-weight: bold; }
          .ref { font-weight: bold; color: #9a4a12; }
          table { border-collapse: collapse; } td, th { border: 1px solid #ccc; padding: 4px 6px; }
        </style></head><body>
          <header class="cover">
            <div class="eyebrow">${escapeHtml(`${t('qw.ss.lesson', { n })} · ${range}`)}</div>
            <h1>${escapeHtml(title)}</h1>
            <div class="quarterly">${escapeHtml(`${quarterly.title}${quarterly.humanDate ? ` — ${quarterly.humanDate}` : ''}`)}</div>
          </header>
          ${sections}
        </body></html>`;
        const result = await api.exportPdf({ html, title: `${t('qw.ss.lesson', { n })} - ${title}` });
        if (result?.ok) toast(t('qw.ss.exportDone'));
        else if (!result?.canceled) toast(t('qw.ss.exportError'));
      } catch (error) {
        console.error('[QW] PDF da semana:', error);
        toast(t('qw.ss.exportError'));
      } finally {
        busy(false);
        exporting = false;
      }
    }

    // ---------- leitura ----------
    function renderMain() {
      const main = $('ss-main');
      if (!main) return;
      main.innerHTML = '';
      if (!lesson) {
        main.appendChild(el('div', { class: 'ss-scroll', id: 'ss-scroll' }, [el('p', { class: 'muted', id: 'ss-content', text: t('qw.loading') })]));
        return;
      }

      const index = lesson.days.findIndex((d) => d.id === dayId);
      const tabs = el('div', { class: 'ss-days' }, lesson.days.map((d) => el('button', {
        class: `ss-day${d.id === dayId ? ' active' : ''}${parseDate(d.date) === todayUTC() ? ' today' : ''}`,
        title: d.title,
        onclick: () => selectDay(d.id)
      }, [
        el('span', { class: 'ss-day-name', text: weekday(d.date) || d.id }),
        el('span', { class: 'ss-day-date', text: d.date ? d.date.slice(0, 5) : '' })
      ])));

      const content = el('article', { class: 'ss-content', id: 'ss-content' });
      if (reading) {
        content.append(
          el('div', { class: 'eyebrow ss-date', text: dateLabel(reading.date, 'full') }),
          el('h1', { class: 'ss-title', text: reading.title }),
          sanitize(reading.content)
        );
      }

      const nav = el('div', { class: 'ss-nav' }, [
        index > 0 ? el('button', { class: 'btn btn-ghost', icon: 'chevronLeft', text: lesson.days[index - 1].title, onclick: () => selectDay(lesson.days[index - 1].id) }) : el('span'),
        index >= 0 && index < lesson.days.length - 1 ? el('button', { class: 'btn btn-ghost', text: `${lesson.days[index + 1].title} ›`, onclick: () => selectDay(lesson.days[index + 1].id) }) : el('span')
      ]);

      const lessonNumber = Number(lesson.id) || (quarterly.lessons.findIndex((l) => l.id === lesson.id) + 1);
      // Coluna central (cabeçalho + texto) e, à direita, o painel fixo dos versículos:
      // abrir um versículo não muda a largura da coluna, por isso nada sai do lugar
      const center = el('div', { class: 'ss-center' });
      center.append(
        el('div', { class: 'ss-top' }, [
          el('div', { class: 'ss-column' }, [
            el('header', { class: 'ss-header' }, [
              el('div', { class: 'ss-header-text' }, [
                el('span', { class: 'eyebrow', text: `${t('qw.ss.lesson', { n: lessonNumber })} · ${dateLabel(lesson.startDate)} – ${dateLabel(lesson.endDate)}` }),
                el('h2', { text: lesson.title })
              ]),
              el('div', { class: 'ss-header-actions' }, [
                el('button', { class: 'icon-btn', title: t('qw.bible.fontSmaller'), text: 'A−', onclick: () => fontStep(-1) }),
                el('button', { class: 'icon-btn', title: t('qw.bible.fontLarger'), text: 'A+', onclick: () => fontStep(1) })
              ])
            ]),
            tabs,
            speechControls()
          ])
        ]),
        el('div', { class: 'ss-scroll', id: 'ss-scroll' }, [content, nav])
      );
      main.append(center, el('aside', { class: 'ss-panel', id: 'ss-panel' }));
      drawEmptyPanel();
      applyFont();
      updateSpeechUi();
    }

    /** Painel sem versículo aberto: uma indicação de como o usar */
    function drawEmptyPanel() {
      const panel = $('ss-panel');
      if (!panel) return;
      panel.replaceChildren(el('div', { class: 'ss-panel-empty' }, [
        el('span', { class: 'ss-panel-empty-icon', icon: 'book' }),
        el('p', { text: t('qw.ss.panelEmpty') })
      ]));
    }

    function applyFont() {
      const size = Number(getState().sabbathFont) || 17;
      $('ss-scroll')?.style.setProperty('--ss-font', `${size}px`);
    }

    function fontStep(delta) {
      const size = Math.min(26, Math.max(13, (Number(getState().sabbathFont) || 17) + delta));
      saveState({ sabbathFont: size });
      applyFont();
    }

    // ---------- leitura em voz ----------
    // Mesmas vozes e velocidade do resto do QuickVerse (api.ttsGetPrefs). A lição é lida
    // bloco a bloco; com "versículos" ligado, cada pergunta é seguida dos textos citados.
    const speech = {
      items: [], index: 0, token: 0, playing: false, paused: false,
      audio: null, source: null, finish: null, cache: new Map(), voiceId: null, prefs: null, voices: null, kind: null
    };
    const readVerses = () => getState().sabbathReadVerses !== false;

    function splitSentences(text, max = 320) {
      const sentences = text.match(/[^.!?;:…]+[.!?;:…]*["”»)]*\s*/g) || [text];
      const chunks = [];
      let chunk = '';
      sentences.forEach((sentence) => {
        if ((chunk + sentence).length > max && chunk) { chunks.push(chunk.trim()); chunk = ''; }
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

    /** Texto de uma citação para a voz: "Lucas 10:25-28." e o texto, sem os números dos versículos */
    /**
     * Texto de uma citação para a voz, sem os números dos versículos. Com várias passagens,
     * cada uma é anunciada ("Lucas 24:31. ..."); com uma só, o nome já foi dito no texto.
     */
    function verseSpeech(html, { headings = true } = {}) {
      const doc = new DOMParser().parseFromString(`<body>${html || ''}</body>`, 'text/html');
      doc.querySelectorAll('sup').forEach((node) => node.remove());
      const heads = doc.querySelectorAll('h1, h2, h3, h4');
      heads.forEach((node) => {
        if (headings && heads.length > 1) node.textContent = ` ${node.textContent.trim()}. `;
        else node.remove();
      });
      return (doc.body.textContent || '').replace(/\s+/g, ' ').trim();
    }

    function chosenVersion(key) {
      const versions = (reading?.bible || []).filter((b) => b.verses[key]);
      return versions.find((b) => b.name === bibleVersion) || versions[0] || null;
    }

    // Blocos do texto da lição: cada um é lido pela ordem, com o texto solto que tiver
    // (ex.: o verso para memorizar fica dentro do <blockquote>, depois do <p> do título)
    const BLOCK_TAGS = /^(P|H1|H2|H3|H4|H5|LI|UL|OL|BLOCKQUOTE|TABLE|THEAD|TBODY|TR|TD|TH|DIV|ARTICLE|HR)$/;
    const hasWords = (text) => /[\p{L}\p{N}]/u.test(text);

    /** Sequências de conteúdo em linha, cada uma com o bloco a que pertence */
    function textRuns(root) {
      const runs = [];
      let run = null;
      const walk = (node, block) => {
        node.childNodes.forEach((child) => {
          if (child.nodeType === Node.ELEMENT_NODE && BLOCK_TAGS.test(child.tagName)) {
            run = null;
            if (!child.classList.contains('ss-date')) walk(child, child);
            run = null;
            return;
          }
          if (!run) { run = { block, nodes: [] }; runs.push(run); }
          run.nodes.push(child);
        });
      };
      walk(root, root);
      return runs;
    }

    /** Texto e versículos de uma sequência, pela ordem em que aparecem */
    function tokens(nodes) {
      const out = [];
      const visit = (node) => {
        if (node.nodeType === Node.TEXT_NODE) { out.push({ text: node.textContent }); return; }
        if (node.nodeType !== Node.ELEMENT_NODE) return;
        if (node.classList.contains('ss-verse')) { out.push({ verse: node }); return; }
        if (node.tagName === 'SUP') return;
        node.childNodes.forEach(visit);
      };
      nodes.forEach(visit);
      return out;
    }

    /**
     * Lição do dia para a voz. Com "Ler os versículos citados":
     * - perguntas (<code>): lê a pergunta e, a seguir, os textos citados;
     * - explicação: cada versículo é lido no momento em que é citado;
     * - não se expandem as "Leituras da semana" (só referências) nem o verso para memorizar
     *   (o texto já está escrito na própria citação).
     */
    function lessonItems() {
      const root = $('ss-content');
      if (!root) return [];
      const items = [];
      textRuns(root).forEach(({ block, nodes }) => {
        const list = tokens(nodes);
        const plainText = list.map((tk) => tk.text || '').join('');
        if (!hasWords(plainText) && !list.some((tk) => tk.verse)) return;
        // Parágrafo só com referências (ex.: Leituras da semana)
        const onlyRefs = !hasWords(plainText);
        let buffer = '';
        const deferred = [];
        const seen = new Set();
        const flush = () => {
          // Sem a pontuação que sobra a seguir a um versículo lido: "). Os discípulos..."
          const text = buffer.replace(/\s+/g, ' ').trim().replace(/^[)\]}.,;:–—\s]+/, '');
          buffer = '';
          if (hasWords(text)) splitSentences(text).forEach((part) => items.push({ node: block, text: part }));
        };
        const pushVerse = (button, version, refs) => {
          const text = verseSpeech(version.verses[button.dataset.verse], { headings: refs.length > 1 });
          splitSentences(text).filter(hasWords).forEach((part) => items.push({ node: block, verse: button, text: part }));
        };
        list.forEach((tk) => {
          if (tk.text !== undefined) { buffer += tk.text; return; }
          const button = tk.verse;
          const key = button.dataset.verse;
          const version = chosenVersion(key);
          const refs = version ? refsOf(version.verses[key], '').filter(Boolean) : [];
          // Ler o nome completo ("Lucas 24:21") em vez da abreviatura ("Lc 24:21")
          buffer += refs.length ? refs.join('; ') : button.textContent;
          const expand = readVerses() && version && !onlyRefs && !button.closest('blockquote');
          if (!expand || seen.has(key)) return;
          seen.add(key);
          if (button.closest('code')) { deferred.push({ button, version, refs }); return; }
          flush();
          pushVerse(button, version, refs);
        });
        flush();
        deferred.forEach(({ button, version, refs }) => pushVerse(button, version, refs));
      });
      return items;
    }

    async function loadVoices() {
      if (!speech.voices) [speech.voices, speech.prefs] = await Promise.all([api.ttsVoices(), api.ttsGetPrefs()]);
    }

    function clearSpeechHighlight() {
      document.querySelectorAll('#section-sabbath .reading').forEach((node) => node.classList.remove('reading'));
    }

    function speechHighlight(item) {
      clearSpeechHighlight();
      if (!item) return;
      const target = item.verse || item.node;
      if (item.node?.isConnected) item.node.classList.add('reading');
      if (item.verse?.isConnected) item.verse.classList.add('reading');
      if (target?.isConnected) target.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    }

    function fetchAudio(index) {
      if (index >= speech.items.length) return null;
      if (!speech.cache.has(index)) {
        speech.cache.set(index, api.ttsSpeak({ voiceId: speech.voiceId, text: speech.items[index].text, speed: speech.prefs?.speed || 1 }));
      }
      return speech.cache.get(index);
    }

    function playBuffer(result) {
      return new Promise((resolve) => {
        if (!speech.audio) speech.audio = new AudioContext();
        const buffer = speech.audio.createBuffer(1, result.samples.length, result.sampleRate);
        buffer.copyToChannel(Float32Array.from(result.samples), 0);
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
      for (let i = index; i < speech.items.length; i += 1) {
        if (token !== speech.token) return;
        speech.index = i;
        if (speech.kind === 'lesson') speechHighlight(speech.items[i]);
        updateSpeechUi();
        const result = await fetchAudio(i);   // eslint-disable-line no-await-in-loop
        fetchAudio(i + 1);
        if (token !== speech.token) return;
        if (!result?.ok || !result.samples?.length) {
          toast(t('qw.editor.speechError'));
          stopSpeech();
          return;
        }
        await playBuffer(result);   // eslint-disable-line no-await-in-loop
      }
      if (token === speech.token) stopSpeech();
    }

    /** kind: 'lesson' (o dia inteiro) ou 'verse' (só a citação aberta no painel) */
    async function startSpeech(kind, items, start = 0) {
      await loadVoices();
      const voiceId = speech.prefs?.voices?.[language] || null;
      const voice = speech.voices?.voices.find((v) => v.id === voiceId);
      if (!voice) { toast(t('qw.editor.noVoice')); return; }
      if (!voice.available) { toast(t('qw.editor.needsHd'), 6000); return; }
      if (!items.length) { toast(t('qw.editor.nothingToRead')); return; }
      stopSpeech(true);
      Object.assign(speech, { kind, items, voiceId, cache: new Map(), playing: true, paused: false });
      if (speech.audio?.state === 'suspended') await speech.audio.resume();
      const token = ++speech.token;
      updateSpeechUi();
      playFrom(start, token);
    }

    function stopSpeech(silent = false) {
      speech.token += 1;
      try { speech.source?.stop(); } catch { /* já parou */ }
      speech.finish?.();
      Object.assign(speech, { source: null, finish: null, playing: false, paused: false });
      if (speech.audio?.state === 'suspended') speech.audio.resume();
      clearSpeechHighlight();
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

    /** Ouvir a lição: começa no bloco selecionado (ou no início) */
    function listenLesson() {
      if (speech.playing && speech.kind === 'lesson') { pauseResume(); return; }
      const items = lessonItems();
      const selection = window.getSelection();
      let start = 0;
      const anchor = selection?.anchorNode && $('ss-content')?.contains(selection.anchorNode) ? selection.anchorNode : null;
      if (anchor) {
        const node = anchor.nodeType === Node.ELEMENT_NODE ? anchor : anchor.parentElement;
        const found = items.findIndex((item) => item.node === node || item.node.contains(node));
        if (found > 0) start = found;
      }
      startSpeech('lesson', items, start);
    }

    function updateSpeechUi() {
      const lessonOn = speech.playing && speech.kind === 'lesson';
      const play = $('ss-listen');
      if (play) {
        const label = !lessonOn ? t('qw.ss.listen') : speech.paused ? t('qw.editor.resume') : t('qw.editor.pause');
        play.replaceChildren(window.QWIcons.svg(lessonOn && !speech.paused ? 'pause' : 'sound'), document.createTextNode(label));
        play.classList.toggle('active', lessonOn && !speech.paused);
      }
      document.querySelectorAll('.ss-speech-extra').forEach((node) => node.classList.toggle('hidden', !lessonOn));
      const status = $('ss-speech-status');
      if (status) status.textContent = lessonOn ? t('qw.editor.progress', { current: speech.index + 1, total: speech.items.length }) : '';
      const verseBtn = $('ss-verse-listen');
      if (verseBtn) {
        const verseOn = speech.playing && speech.kind === 'verse';
        verseBtn.replaceChildren(window.QWIcons.svg(verseOn ? 'stop' : 'sound'), document.createTextNode(verseOn ? t('qw.editor.stop') : t('qw.ss.listenVerse')));
        verseBtn.classList.toggle('active', verseOn);
      }
    }

    function speechControls() {
      const versesToggle = el('input', { type: 'checkbox', checked: readVerses() });
      versesToggle.addEventListener('change', () => {
        saveState({ sabbathReadVerses: versesToggle.checked });
        // A fila muda: recomeçar no bloco atual
        if (speech.playing && speech.kind === 'lesson') {
          const node = speech.items[speech.index]?.node;
          const items = lessonItems();
          startSpeech('lesson', items, Math.max(0, items.findIndex((item) => item.node === node)));
        }
      });
      return el('div', { class: 'ss-speech' }, [
        el('button', { class: 'btn ss-listen', id: 'ss-listen', title: t('qw.ss.listenTitle'), onclick: listenLesson }),
        el('button', { class: 'icon-btn ss-speech-extra hidden', title: t('qw.editor.prev'), icon: 'skipBack', onclick: () => skip(-1) }),
        el('button', { class: 'icon-btn ss-speech-extra hidden', title: t('qw.editor.next'), icon: 'skipForward', onclick: () => skip(1) }),
        el('button', { class: 'icon-btn ss-speech-extra hidden', title: t('qw.editor.stop'), icon: 'stop', onclick: () => stopSpeech() }),
        el('label', { class: 'ss-speech-verses', title: t('qw.ss.readVersesTitle') }, [versesToggle, el('span', { text: t('qw.ss.readVerses') })]),
        el('span', { class: 'muted small', id: 'ss-speech-status' })
      ]);
    }

    // ---------- painel dos versículos ----------
    function closeVersePanel() {
      if (speech.playing && speech.kind === 'verse') stopSpeech();
      drawEmptyPanel();
      document.querySelectorAll('.ss-verse.active').forEach((node) => node.classList.remove('active'));
    }

    /** Referências de uma citação: os títulos (<h2>) que a API põe antes de cada passagem */
    function refsOf(html, fallback) {
      const doc = new DOMParser().parseFromString(`<body>${html || ''}</body>`, 'text/html');
      const refs = [...doc.querySelectorAll('h2, h3')].map((h) => h.textContent.replace(/\s+/g, ' ').trim()).filter(Boolean);
      return refs.length ? refs : [fallback];
    }

    function openVerse(button) {
      const key = button.dataset.verse;
      const label = button.textContent.replace(/\s+/g, ' ').trim();
      const versions = (reading?.bible || []).filter((b) => b.verses[key]);
      const panel = $('ss-panel');
      if (!panel) return;
      document.querySelectorAll('.ss-verse.active').forEach((node) => node.classList.remove('active'));
      button.classList.add('active');

      const draw = () => {
        const chosen = versions.find((b) => b.name === bibleVersion) || versions[0];
        const html = chosen ? chosen.verses[key] : '';
        const refs = refsOf(html, label);
        panel.innerHTML = '';
        panel.append(
          el('div', { class: 'panel-bar' }, [
            el('div', { class: 'ss-panel-head' }, [
              el('span', { class: 'sign-kind', icon: 'book', text: label }),
              versions.length > 1 ? el('div', { class: 'ss-versions' }, versions.map((b) => el('button', {
                class: `ss-version${b === chosen ? ' active' : ''}`,
                text: b.name,
                onclick: () => {
                  bibleVersion = b.name;
                  if (speech.playing && speech.kind === 'verse') stopSpeech();
                  draw();
                }
              }))) : null
            ]),
            el('button', { class: 'panel-close', title: t('qw.sign.close'), icon: 'close', onclick: closeVersePanel })
          ]),
          chosen
            ? el('div', { class: 'ss-verse-text' }, [sanitize(html)])
            : el('p', { class: 'muted', text: t('qw.ss.noVerseText') }),
          el('div', { class: 'ss-verse-actions' }, [
            chosen ? el('button', { class: 'btn ss-listen', id: 'ss-verse-listen', onclick: () => {
              if (speech.playing && speech.kind === 'verse') { stopSpeech(); return; }
              startSpeech('verse', splitSentences(verseSpeech(html)).map((text) => ({ node: null, text })));
            } }) : null,
            el('button', { class: 'btn btn-ghost', icon: 'external', text: t('qw.ss.openInBible'), onclick: () => ctx.openReference(refs[0]) }),
            el('button', { class: 'btn btn-ghost', icon: 'mic', text: t('qw.ctx.addSermon'), onclick: async () => {
              for (const ref of refs) await ctx.addToSermon(ref);   // eslint-disable-line no-await-in-loop
            } }),
            el('button', { class: 'btn btn-ghost', icon: 'bookmark', text: t('qw.ctx.addTheme'), onclick: (event) => ctx.addToTheme(event.currentTarget, refs) }),
            chosen ? el('button', { class: 'btn btn-ghost', icon: 'copy', text: t('qw.ctx.copyVerse'), onclick: () => {
              const text = ctx.plain(html.replace(/<h[23][^>]*>.*?<\/h[23]>/gi, ' ').replace(/<sup[^>]*>.*?<\/sup>/gi, ''));
              api.copy(`${text}\r\n(${refs.join('; ')} ${chosen.name})`);
              toast(t('qw.bible.copied'));
            } }) : null
          ])
        );
        panel.scrollTop = 0;
        updateSpeechUi();
      };
      draw();
    }

    // ---------- abrir ----------
    async function open(reload = false) {
      showSection('sabbath');
      if (!reload && quarterly && lesson) {
        // Mudou o dia desde a última vez? Vai para a lição/dia atuais
        const current = quarterly.lessons.find((l) => contains(l.startDate, l.endDate));
        if (current && current.id !== lesson.id) await selectLesson(current.id);
        return;
      }
      language = prefs().language || ctx.getLanguage();
      if (!['pt', 'en', 'es'].includes(language)) language = 'pt';
      const main = $('ss-main');
      if (main) main.replaceChildren(el('div', { class: 'ss-scroll', id: 'ss-scroll' }, [el('p', { class: 'muted', id: 'ss-content', text: t('qw.loading') })]));
      busy(true);
      try {
        await loadQuarterlies();
        const target = pickQuarterly();
        renderSide();
        if (target) await selectQuarterly(target.id);
        else showError(t('qw.ss.empty'));
      } catch (error) {
        renderSide();
        showError(error);
      } finally {
        busy(false);
      }
    }

    // Cliques nos versículos (delegação: o conteúdo é redesenhado a cada dia)
    document.addEventListener('click', (event) => {
      const button = event.target.closest?.('#section-sabbath .ss-verse');
      if (button) openVerse(button);
    });

    // Pré-visualização do que a voz vai ler (útil para verificar a ordem)
    const speechPreview = () => lessonItems().map(({ text, verse }) => ({ text, verse: !!verse }));
    window.QWSabbath.speechPreview = speechPreview;
    return { open, speechPreview };
  }

  window.QWSabbath = { create, sanitize };
})();
