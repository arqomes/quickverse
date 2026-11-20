// Escola Sabatina: lição do dia, dias da semana, lições do trimestre e versículos citados

import { el, clear, icon, openSheet, toast } from './dom';
import * as ss from '../core/sabbath';
import * as data from '../core/data';
import { parse, label as refLabel } from '../core/refs';
import { addToSheet, openInReader } from './actions';
import { copy } from '../core/native';
import * as speech from '../core/speech';
import { markBlock, clearMarks } from './listen';

let showTab = () => {};
/** O cartão da aba Estudo abre a aba da Lição */
export function openSabbath() { showTab(); }

// Etiquetas que ficam no texto da lição (como no quickword-sabbath.js do desktop)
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

export function sanitizeLesson(html) {
  const parsed = new DOMParser().parseFromString(`<body>${String(html || '')}</body>`, 'text/html');
  const fragment = document.createDocumentFragment();
  [...parsed.body.childNodes].forEach((child) => {
    const clean = cleanNode(child);
    if (clean) fragment.appendChild(clean);
  });
  return fragment;
}

const LOCALES = { pt: 'pt-BR', en: 'en-US', es: 'es-ES' };

function dateLabel(text, language, options = { day: 'numeric', month: 'short' }) {
  const time = ss.parseDate(text);
  return Number.isNaN(time) ? text : new Date(time).toLocaleDateString(LOCALES[language] || 'pt-BR', { timeZone: 'UTC', ...options });
}

const prefs = () => data.settings().sabbath || {};
const savePrefs = (partial) => data.setSettings({ sabbath: { ...prefs(), ...partial } });

/** Título da lição de hoje, para o cartão da aba Estudo (sem bloquear: usa cache e rede) */
export async function todaySummary() {
  const language = prefs().language || 'pt';
  const list = await ss.quarterlies(language);
  const q = pick(list);
  if (!q) return null;
  const full = await ss.quarterly(language, q.id);
  const current = full.lessons.find((l) => ss.contains(l.startDate, l.endDate));
  return { quarterly: full.title, lesson: current?.title || '', dates: current ? `${dateLabel(current.startDate, language)} – ${dateLabel(current.endDate, language)}` : full.humanDate };
}

/** Trimestral a abrir: o escolhido antes (se fixado), ou o atual do mesmo grupo (Adultos por omissão) */
function pick(list) {
  const p = prefs();
  const saved = list.find((q) => q.id === p.quarterly);
  if (saved && p.pinned) return saved;
  const group = saved?.group || list[0]?.group;
  return list.find((q) => q.group === group && ss.contains(q.startDate, q.endDate))
    || list.find((q) => ss.contains(q.startDate, q.endDate))
    || saved || list[0] || null;
}

/** Aba da Escola Sabatina (como a secção do desktop): lição do dia, dias, lições e voz */
export function createSabbath(root, { show } = {}) {
  if (show) showTab = show;
  const state = { language: prefs().language || 'pt', list: [], quarterly: null, lesson: null, dayId: null, reading: null, bibleName: prefs().bible || null };

  const listenButton = el('button', { class: 'icon-btn', 'aria-label': 'Ouvir a lição', onclick: () => listenLesson() }, [icon('sound')]);
  root.append(
    el('header', { class: 'top-bar' }, [
      el('h1', { class: 'top-title', text: 'Escola Sabatina' }),
      el('div', { class: 'spacer' }),
      listenButton,
      el('button', { class: 'icon-btn', icon: 'calendar', 'aria-label': 'Lições do trimestre', onclick: () => lessonsSheet() }),
      el('button', { class: 'icon-btn', icon: 'layers', 'aria-label': 'Trimestre e idioma', onclick: () => quarterlySheet() })
    ])
  );
  const body = el('div', { class: 'scroll sabbath-body' });
  root.appendChild(body);
  let started = false;

  speech.subscribe((snap) => {
    const mine = snap.active && snap.owner === 'sabbath';
    listenButton.replaceChildren(icon(mine ? 'stop' : 'sound'));
    listenButton.setAttribute('aria-label', mine ? 'Parar a leitura' : 'Ouvir a lição');
    listenButton.classList.toggle('on', mine);
  });

  function busy(text = 'Carregando a lição…') {
    clear(body);
    body.appendChild(el('div', { class: 'empty' }, [el('div', { class: 'spinner' }), el('p', { text })]));
  }

  function showError() {
    clear(body);
    body.appendChild(el('div', { class: 'empty' }, [
      icon('calendar', 40),
      el('h3', { text: 'Não foi possível carregar a lição' }),
      el('p', { text: 'Verifique a conexão com a internet. As lições já abertas ficam guardadas para ler sem internet.' }),
      el('button', { class: 'btn primary', text: 'Tentar de novo', onclick: () => start() })
    ]));
  }

  async function start() {
    busy();
    try {
      state.list = await ss.quarterlies(state.language);
      const q = pick(state.list);
      if (!q) throw new Error('sem trimestrais');
      await selectQuarterly(q.id);
    } catch (error) {
      console.error(error);
      showError();
    }
  }

  async function selectQuarterly(quarterlyId, { userChoice = false } = {}) {
    busy();
    try {
      state.quarterly = await ss.quarterly(state.language, quarterlyId);
      const current = state.quarterly.lessons.find((l) => ss.contains(l.startDate, l.endDate));
      const saved = state.quarterly.lessons.find((l) => l.id === prefs().lesson && prefs().quarterly === quarterlyId);
      const target = userChoice ? (current || state.quarterly.lessons[0]) : (current || saved || state.quarterly.lessons[0]);
      const isCurrent = !!state.list.find((q) => q.id === quarterlyId && ss.contains(q.startDate, q.endDate));
      savePrefs({ quarterly: quarterlyId, language: state.language, ...(userChoice ? { pinned: !isCurrent } : {}) });
      if (target) await selectLesson(target.id); else showError();
    } catch (error) {
      console.error(error);
      showError();
    }
  }

  async function selectLesson(lessonId, preferredDay = null) {
    busy();
    try {
      state.lesson = await ss.lesson(state.language, state.quarterly.id, lessonId);
      const today = state.lesson.days.find((d) => /^\d+$/.test(d.id) &&ss.parseDate(d.date) === ss.todayUTC());
      const saved = prefs().lesson === lessonId ? state.lesson.days.find((d) => d.id === prefs().day) : null;
      const target = state.lesson.days.find((d) => d.id === preferredDay) || today || saved || state.lesson.days[0];
      savePrefs({ lesson: lessonId });
      if (target) await selectDay(target.id); else showError();
    } catch (error) {
      console.error(error);
      showError();
    }
  }

  async function selectDay(dayId) {
    if (!readingNav) speech.stop('sabbath');
    busy();
    try {
      state.dayId = dayId;
      state.reading = await ss.read(state.language, state.quarterly.id, state.lesson.id, dayId);
      savePrefs({ day: dayId });
      render();
      body.scrollTop = 0;
    } catch (error) {
      console.error(error);
      showError();
    }
  }

  function render() {
    clear(body);
    const { quarterly, lesson, reading } = state;
    const index = quarterly.lessons.findIndex((l) => l.id === lesson.id);
    const head = el('div', { class: 'ss-head', style: quarterly.color ? { '--ss-color': quarterly.color } : null }, [
      ss.isCover(quarterly.cover) ? el('img', { class: 'ss-cover', src: quarterly.cover, alt: '', loading: 'lazy', onerror: (e) => e.currentTarget.remove() }) : null,
      el('div', { class: 'ss-head-text' }, [
        el('span', { class: 'ss-quarter', text: quarterly.title }),
        el('button', { class: 'ss-lesson-title', onclick: () => lessonsSheet() }, [
          el('span', { text: `Lição ${index + 1} · ${lesson.title}` }), icon('down', 16)
        ]),
        el('span', { class: 'muted small', text: `${dateLabel(lesson.startDate, state.language)} – ${dateLabel(lesson.endDate, state.language)}` })
      ])
    ]);
    const days = el('div', { class: 'ss-days', role: 'tablist' }, lesson.days.map((d) => {
      // Dias extra (ex.: "Auxiliar", comentários do professor) mostram o título em vez da data
      const extra = !/^\d+$/.test(d.id);
      const isToday = !extra && ss.parseDate(d.date) === ss.todayUTC();
      return el('button', {
        class: `ss-day ${d.id === state.dayId ? 'active' : ''} ${isToday ? 'today' : ''}`,
        role: 'tab', 'aria-selected': String(d.id === state.dayId),
        onclick: () => selectDay(d.id)
      }, extra ? [el('b', { class: 'ss-extra', text: d.title || d.id })] : [
        el('b', { text: dateLabel(d.date, state.language, { weekday: 'short' }).replace('.', '') }),
        el('span', { text: dateLabel(d.date, state.language, { day: 'numeric' }) })
      ]);
    }));
    const article = el('article', { class: 'doc-view ss-content' }, [
      el('h1', { text: reading.title }),
      sanitizeLesson(reading.content)
    ]);
    article.addEventListener('click', (e) => {
      const button = e.target.closest('.ss-verse');
      if (button) verseSheet(button);
    });
    const dayIndex = lesson.days.findIndex((d) => d.id === state.dayId);
    const prevDay = lesson.days[dayIndex - 1];
    const nextDay = lesson.days[dayIndex + 1];
    body.append(head, days, article, el('div', { class: 'chapter-nav ss-nav' }, [
      prevDay ? el('button', { class: 'btn ghost', onclick: () => selectDay(prevDay.id) }, [icon('left', 18), el('span', { text: dateLabel(prevDay.date, state.language, { weekday: 'short' }) })]) : el('span'),
      nextDay ? el('button', { class: 'btn ghost', onclick: () => selectDay(nextDay.id) }, [el('span', { text: dateLabel(nextDay.date, state.language, { weekday: 'short' }) }), icon('right', 18)]) : el('span')
    ]), el('p', { class: 'attribution', text: 'Lições: Sabbath School (Adventech), sabbath-school.adventech.io' }));
    requestAnimationFrame(() => days.querySelector('.active')?.scrollIntoView({ inline: 'center', block: 'nearest' }));
  }

  /** Referências de uma citação: os títulos (<h2>) que a API põe antes de cada passagem */
  function refsOf(html, fallback) {
    const doc = new DOMParser().parseFromString(`<body>${html || ''}</body>`, 'text/html');
    const refs = [...doc.querySelectorAll('h2, h3')].map((h) => h.textContent.replace(/\s+/g, ' ').trim()).filter(Boolean);
    return refs.length ? refs : [fallback];
  }

  function verseSheet(button) {
    const key = button.dataset.verse;
    const shown = button.textContent.replace(/\s+/g, ' ').trim();
    const versions = (state.reading?.bible || []).filter((b) => b.verses[key]);
    openSheet({
      title: shown,
      tall: versions.length > 0,
      content: (sheetBody, sheet) => {
        const draw = () => {
          clear(sheetBody);
          const chosen = versions.find((b) => b.name === state.bibleName) || versions[0];
          const html = chosen ? chosen.verses[key] : '';
          const refs = refsOf(html, shown).map((text) => ({ text, parsed: parse(text) }));
          if (versions.length > 1) {
            sheetBody.appendChild(el('div', { class: 'chips' }, versions.map((b) => el('button', {
              class: `chip ${b === chosen ? '' : 'off'}`, text: b.name,
              onclick: () => { state.bibleName = b.name; savePrefs({ bible: b.name }); draw(); }
            }))));
          }
          sheetBody.appendChild(chosen
            ? el('div', { class: 'doc-view ss-verse-text' }, [sanitizeLesson(html)])
            : el('p', { class: 'muted', text: 'O texto deste versículo não veio com a lição.' }));
          const first = refs.find((r) => r.parsed);
          sheetBody.appendChild(el('div', { class: 'dialog-actions' }, [
            chosen ? el('button', { class: 'btn ghost', onclick: async () => {
              const text = new DOMParser().parseFromString(html.replace(/<h[23][^>]*>.*?<\/h[23]>/gi, ' ').replace(/<sup[^>]*>.*?<\/sup>/gi, ''), 'text/html').body.textContent.replace(/\s+/g, ' ').trim();
              await copy(`“${text}”\n— ${refs.map((r) => r.text).join('; ')} (${chosen.name})`);
              toast('Copiado');
            } }, [icon('copy', 18), el('span', { text: 'Copiar' })]) : null,
            first ? el('button', { class: 'btn ghost', onclick: () => { sheet.close(); chooseRef(refs, (r) => addToSheet(r.parsed.bookId, r.parsed.chapter, r.parsed.verses)); } }, [icon('plus', 18), el('span', { text: 'Adicionar a…' })]) : null,
            first ? el('button', { class: 'btn primary', onclick: () => chooseRef(refs, (r) => openInReader(r.parsed)) }, [icon('book', 18), el('span', { text: 'Abrir na Bíblia' })]) : null
          ]));
        };
        draw();
      }
    });
  }

  /** Várias passagens na mesma citação: pergunta qual */
  function chooseRef(refs, action) {
    const valid = refs.filter((r) => r.parsed);
    if (valid.length === 1) { action(valid[0]); return; }
    const sheet = openSheet({
      title: 'Qual passagem?',
      content: (sheetBody) => valid.forEach((r) => sheetBody.appendChild(el('button', {
        class: 'option', onclick: () => { sheet.close(); action(r); }
      }, [icon('book', 18), el('span', { text: refLabel(r.parsed.bookId, r.parsed.chapter, r.parsed.verses) })])))
    });
  }

  // ---------- ouvir a lição (como o desktop) ----------
  let readingNav = false;
  const BLOCKS = 'h1, h2, h3, h4, p, li, td, th';
  const hasWords = (text) => /[\p{L}\p{N}]/u.test(text);

  function chosenVersion(key) {
    const versions = (state.reading?.bible || []).filter((b) => b.verses[key]);
    return versions.find((b) => b.name === state.bibleName) || versions[0] || null;
  }

  /** Texto de uma citação para a voz: sem números; com várias passagens, cada uma é anunciada */
  function verseSpeech(html) {
    const doc = new DOMParser().parseFromString(`<body>${html || ''}</body>`, 'text/html');
    doc.querySelectorAll('sup').forEach((n) => n.remove());
    const heads = doc.querySelectorAll('h1, h2, h3, h4');
    heads.forEach((n) => { if (heads.length > 1) n.textContent = ` ${speech.speakableRef(n.textContent.trim())}. `; else n.remove(); });
    return (doc.body.textContent || '').replace(/\s+/g, ' ').trim();
  }

  /** Texto e versículos de um bloco, pela ordem em que aparecem */
  function tokens(node) {
    const out = [];
    const visit = (child) => {
      if (child.nodeType === Node.TEXT_NODE) { out.push({ text: child.textContent }); return; }
      if (child.nodeType !== Node.ELEMENT_NODE) return;
      if (child.classList.contains('ss-verse')) { out.push({ verse: child }); return; }
      if (child.tagName === 'SUP') return;
      child.childNodes.forEach(visit);
    };
    node.childNodes.forEach(visit);
    return out;
  }

  /**
   * Itens da lição. Com "Ler os versículos citados": numa pergunta (<code>) lê-se a pergunta e
   * depois os textos; na explicação, cada versículo é lido onde é citado. Não se expandem
   * parágrafos só com referências (Leituras da semana) nem o verso para memorizar (já está escrito).
   */
  function lessonItems(article) {
    const readCited = speech.prefs().readCited !== false;
    const items = [];
    const seen = new Set();
    const nodes = [...article.querySelectorAll(BLOCKS)].filter((n) => !n.querySelector(BLOCKS));
    nodes.forEach((block) => {
      const list = tokens(block);
      const plain = list.map((tk) => tk.text || '').join('');
      if (!hasWords(plain) && !list.some((tk) => tk.verse)) return;
      const onlyRefs = !hasWords(plain);
      let buffer = '';
      const deferred = [];
      const flush = () => {
        let text = buffer.replace(/\s+/g, ' ').trim().replace(/^[)\]}.,;:–—\s]+/, '');
        buffer = '';
        if (/^H[1-4]$/.test(block.tagName) && text && !/[.!?:]$/.test(text)) text += '.';
        if (hasWords(text)) items.push(...speech.itemsFrom(text, { node: block }));
      };
      const pushVerse = (button, version) => {
        items.push(...speech.itemsFrom(verseSpeech(version.verses[button.dataset.verse]), { node: block, verse: button }));
      };
      list.forEach((tk) => {
        if (tk.text !== undefined) { buffer += tk.text; return; }
        const button = tk.verse;
        const key = button.dataset.verse;
        const version = chosenVersion(key);
        const refs = version ? refsOf(version.verses[key], '').filter(Boolean) : [];
        // Nome completo ("Lucas 24:21") e não a abreviatura, dito como capítulo/versículo
        buffer += speech.speakableRef(refs.length ? refs.join('; ') : button.textContent);
        const expand = readCited && version && !onlyRefs && !button.closest('blockquote');
        if (!expand || seen.has(key)) return;
        seen.add(key);
        if (button.closest('code')) { deferred.push({ button, version }); return; }
        flush();
        pushVerse(button, version);
      });
      flush();
      deferred.forEach(({ button, version }) => pushVerse(button, version));
    });
    return items;
  }

  function markLesson(article, item) {
    article.querySelectorAll('.reading-verse').forEach((n) => n.classList.remove('reading-verse'));
    markBlock(article, item?.node);
    if (item?.verse?.isConnected) item.verse.classList.add('reading-verse');
  }

  function listenLesson() {
    if (speech.isActive('sabbath')) { speech.stop('sabbath'); return; }
    const article = body.querySelector('.ss-content');
    if (!article || !state.reading) return;
    const dayIndex = state.lesson.days.findIndex((d) => d.id === state.dayId);
    speech.play({
      owner: 'sabbath',
      title: `${state.lesson.title} · ${state.reading.title}`,
      language: state.language,
      items: lessonItems(article),
      onItem: (item) => markLesson(body.querySelector('.ss-content') || article, item),
      onEnd: () => {
        const current = body.querySelector('.ss-content');
        if (current) { clearMarks(current); current.querySelectorAll('.reading-verse').forEach((n) => n.classList.remove('reading-verse')); }
      },
      // No fim do dia, segue para o dia seguinte da lição (se a opção estiver ligada)
      next: async () => {
        const nextDay = state.lesson.days[state.lesson.days.findIndex((d) => d.id === state.dayId) + 1];
        if (!speech.prefs().autoNext || !nextDay || dayIndex < 0) return null;
        readingNav = true;
        try { await selectDay(nextDay.id); } finally { readingNav = false; }
        const fresh = body.querySelector('.ss-content');
        return fresh ? { title: `${state.lesson.title} · ${state.reading.title}`, items: lessonItems(fresh) } : null;
      }
    });
  }

  function lessonsSheet() {
    if (!state.quarterly) return;
    openSheet({
      title: state.quarterly.title,
      tall: true,
      content: (sheetBody, sheet) => {
        state.quarterly.lessons.forEach((l, i) => {
          const current = ss.contains(l.startDate, l.endDate);
          sheetBody.appendChild(el('button', {
            class: `option ss-lesson-option ${l.id === state.lesson?.id ? 'current' : ''}`,
            onclick: () => { sheet.close(); selectLesson(l.id); }
          }, [
            el('b', { text: String(i + 1) }),
            el('span', {}, [l.title, el('small', { class: 'muted block', text: `${dateLabel(l.startDate, state.language)} – ${dateLabel(l.endDate, state.language)}${current ? ' · esta semana' : ''}` })])
          ]));
        });
      }
    });
  }

  function quarterlySheet() {
    openSheet({
      title: 'Trimestre',
      tall: true,
      content: (sheetBody, sheet) => {
        const draw = () => {
          clear(sheetBody);
          sheetBody.appendChild(el('div', { class: 'chips' }, ss.LANGUAGES.map(([code, name]) => el('button', {
            class: `chip ${code === state.language ? '' : 'off'}`, text: name,
            onclick: async () => {
              if (code === state.language) return;
              state.language = code;
              savePrefs({ language: code, pinned: false });
              clear(sheetBody);
              sheetBody.appendChild(el('p', { class: 'muted center', text: 'Carregando…' }));
              try { state.list = await ss.quarterlies(code); } catch (error) { state.list = []; }
              draw();
            }
          }))));
          const groups = new Map();
          [...state.list].sort((a, b) => a.groupOrder - b.groupOrder).forEach((q) => {
            const name = q.group || '—';
            if (!groups.has(name)) groups.set(name, []);
            groups.get(name).push(q);
          });
          groups.forEach((items, name) => {
            sheetBody.appendChild(el('h3', { class: 'sheet-section', text: name }));
            items.slice(0, 12).forEach((q) => sheetBody.appendChild(el('button', {
              class: `option ${q.id === state.quarterly?.id ? 'current' : ''}`,
              onclick: () => { sheet.close(); selectQuarterly(q.id, { userChoice: true }); }
            }, [el('span', {}, [q.title, el('small', { class: 'muted block', text: `${q.humanDate}${ss.contains(q.startDate, q.endDate) ? ' · atual' : ''}` })])])));
          });
        };
        draw();
      }
    });
  }

  return {
    refresh: () => { if (!started) { started = true; start(); } },
    listen: () => listenLesson()
  };
}
