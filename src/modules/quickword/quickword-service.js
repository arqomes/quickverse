// src/modules/quickword/quickword-service.js - Canais IPC do QuickWord
const { ipcMain, clipboard, app, BrowserWindow, dialog, shell, nativeImage } = require('electron');
const fs = require('fs');
const path = require('path');

const BibleLibrary = require('../../database/bible-library');
const OriginalLibrary = require('../../database/original-library');
const CrossRefLibrary = require('../../database/crossref-library');
const { bookAbbreviation } = require('../../shared/data/book-abbreviations');
const BOOKS = require('../../shared/data/book-catalog');
const { BIBLE_VERSIONS, isValidVersion } = require('../../shared/data/bible-versions');
const { parseReference } = require('../../shared/utils/bible-parser');
const I18n = require('../../shared/i18n');
const BUILTIN_SIGNS = require('../../shared/data/quickword-signs.json');
// Conteúdo do autor, gerado por scripts/build-quickword-content.js e scripts/build-positive-commentary.js
const IDIOMS = require('../../shared/data/quickword-idioms.json');
const POSITIVE = require('../../shared/data/quickword-positive-commentary.json');
const CHAPTERS = require('../../shared/data/quickword-chapters.json');
// Comentários verso a verso, gerados por scripts/build-commentary.js. Podem ser
// atualizados sem reinstalar (ver src/modules/update/content-pack.js).
const ContentPack = require('../update/content-pack');
const { themes: APP_THEMES } = require('../../config/themes');

// Preferências de aparência do QuickWord (página Configurações)
const HEX_RE = /^#[0-9a-f]{6}$/i;
const READER_FONTS = ['', 'Georgia', 'Lora', 'Playfair Display', 'Cormorant Garamond', 'Segoe UI', 'Montserrat', 'Cambria', 'Palatino Linotype'];
const EDITOR_FONTS = ['Georgia', 'Lora', 'Playfair Display', 'Cormorant Garamond', 'Segoe UI', 'Montserrat', 'Cambria', 'Palatino Linotype', 'Calibri'];

/** Dados da página Apoiar (src/shared/data/support.json); só seguem as entradas preenchidas */
function loadSupport() {
  try {
    const raw = JSON.parse(fs.readFileSync(path.join(__dirname, '..', '..', 'shared', 'data', 'support.json'), 'utf8'));
    const donate = (Array.isArray(raw.donate) ? raw.donate : [])
      .filter((d) => d && typeof d.id === 'string' && ((typeof d.url === 'string' && /^https:\/\//i.test(d.url)) || (typeof d.value === 'string' && d.value.trim())))
      .map((d) => ({ id: d.id, label: String(d.label || d.id), kind: d.url ? 'url' : 'value', value: d.url ? '' : String(d.value).trim() }));
    const email = typeof raw.contactEmail === 'string' && /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(raw.contactEmail) ? raw.contactEmail : '';
    const website = typeof raw.website === 'string' && /^https:\/\//i.test(raw.website) ? raw.website : '';
    return { donate, email, website, raw };
  } catch (error) {
    return { donate: [], email: '', website: '', raw: {} };
  }
}
const { SermonStore } = require('./sermon-store');
const { ThemeStore } = require('./theme-store');
const { PlanStore } = require('./plan-store');
const { DocumentStore } = require('./document-store');
const { HighlightStore, HIGHLIGHT_COLORS } = require('./highlight-store');
const { UserXrefStore } = require('./user-xref-store');
const { DocReaderStore } = require('./doc-reader-store');
const RefScan = require('../../shared/utils/ref-scan');
const UserXrefs = require('../../shared/utils/user-xrefs');
const VerseTopics = require('../../shared/utils/verse-topics');
// Assuntos dos versículos: temas gerais e as 28 crenças (marcação automática e estudo por assunto)
const topicIndex = VerseTopics.create(require('../../shared/data/verse-topics.json'));
const { TEMPLATES, buildPlan, syncedStartDate } = require('./plan-generator');

/** Língua provável de um texto (pt/en/es), pelas palavras mais comuns */
function guessLanguage(html, fallback = 'pt') {
  const words = String(html || '').replace(/<[^>]*>/g, ' ').toLowerCase().slice(0, 20000).match(/\p{L}+/gu) || [];
  const marks = {
    pt: ['não', 'que', 'uma', 'com', 'para', 'são', 'mais', 'também', 'como', 'ele', 'os', 'das', 'dos', 'você', 'é'],
    en: ['the', 'and', 'of', 'to', 'is', 'that', 'with', 'for', 'this', 'are', 'was', 'his', 'not', 'be', 'it'],
    es: ['el', 'los', 'las', 'que', 'una', 'con', 'para', 'del', 'por', 'también', 'es', 'su', 'pero', 'más', 'él']
  };
  const score = Object.fromEntries(Object.keys(marks).map((lang) => [lang, 0]));
  words.forEach((w) => Object.keys(marks).forEach((lang) => { if (marks[lang].includes(w)) score[lang] += 1; }));
  const best = Object.entries(score).sort((a, b) => b[1] - a[1])[0];
  return best && best[1] >= 5 ? best[0] : (['pt', 'en', 'es'].includes(fallback) ? fallback : 'pt');
}

// Data local (AAAA-MM-DD); os planos sincronizados (ex.: RPSP) não escolhem a data de início
function localToday() {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
}

const MAX_PARALLEL = 4;
// Coluna especial com o texto hebraico/grego (não é uma versão da Bíblia)
const ORIGINAL_ID = 'ORIG';
const ORIGINAL_ATTRIBUTION = 'Hebrew and Greek texts, glosses and lexicons: STEPBible.org, Tyndale House, Cambridge (CC BY 4.0).';
const CROSSREF_ATTRIBUTION = 'Cross references: OpenBible.info (CC BY), based on the Treasury of Scripture Knowledge.';
const BOOK_BY_PT = new Map(BOOKS.map((book) => [book.pt, book]));

// Códigos de livro usados nas referências dos léxicos do STEPBible ("Jhn.3.16")
const STEP_CODES = ('Gen Exo Lev Num Deu Jos Jdg Rut 1Sa 2Sa 1Ki 2Ki 1Ch 2Ch Ezr Neh Est Job Psa Pro '
  + 'Ecc Sng Isa Jer Lam Ezk Dan Hos Jol Amo Oba Jon Mic Nam Hab Zep Hag Zec Mal Mat Mrk Luk Jhn Act '
  + 'Rom 1Co 2Co Gal Eph Php Col 1Th 2Th 1Ti 2Ti Tit Phm Heb Jas 1Pe 2Pe 1Jn 2Jn 3Jn Jud Rev').split(' ');
const STEP_CODE_MAP = Object.fromEntries(STEP_CODES.map((code, index) => [code.toLowerCase(), BOOKS[index].id]));
Object.assign(STEP_CODE_MAP, { jude: 'judas', song: 'canticos', eze: 'ezequiel', joel: 'joel', phi: 'filipenses', jam: 'tiago' });
const BOOK_BY_ID = new Map(BOOKS.map((book) => [book.id, book]));
let commentaryIndex = null;
ContentPack.onChange(() => { commentaryIndex = null; });
function commentaryByBook() {
  if (!commentaryIndex) {
    commentaryIndex = new Map((ContentPack.commentaries().commentaries || []).map((item) => [item.book, item]));
  }
  return commentaryIndex;
}

const positiveByChapter = new Map();
(POSITIVE.entries || []).forEach((entry) => {
  const study = POSITIVE.studies?.[entry.studyId];
  if (!study) return;
  const key = `${entry.book}:${entry.chapter}`;
  if (!positiveByChapter.has(key)) positiveByChapter.set(key, []);
  positiveByChapter.get(key).push({
    id: entry.id,
    studyId: study.id,
    code: study.code || '',
    part: study.part || 0,
    partTitle: study.partTitle || '',
    passage: study.passage || '',
    book: entry.book,
    chapter: Number(entry.chapter),
    verse: Number(entry.verse),
    verseEnd: Number(entry.verseEnd || entry.verse),
    title: study.title || '',
    sections: study.sections || [],
    refs: Array.isArray(entry.refs) ? entry.refs : [],
    credit: POSITIVE.credit || ''
  });
});
positiveByChapter.forEach((list) => list.sort((a, b) => a.verse - b.verse));

/**
 * Comentário de um capítulo: { name, source, verses: { versículo: texto }, positive: [...], language } ou null.
 * Combina o comentário verso a verso (Daniel, Apocalipse) com os estudos do Comentário Positivo
 * (Acervo Prof. Azenilto G. Brito), sem sobrescrever um ao outro quando coincidem.
 */
function chapterCommentary(bookId, chapter, language = 'pt') {
  const positive = positiveByChapter.get(`${bookId}:${Number(chapter)}`) || [];
  const commentary = commentaryByBook().get(bookId);
  const data = commentary?.chapters?.[chapter];
  const hasVerses = Boolean(data && Object.keys(data.verses || {}).length);
  if (!hasVerses && !positive.length) return null;
  if (!hasVerses) {
    return { name: POSITIVE.title || '', source: '', verses: {}, positive, language: 'pt' };
  }
  const translated = language !== 'pt' ? commentary.translations?.[language] : null;
  const local = translated?.chapters?.[chapter];
  if (!local || !Object.keys(local.verses || {}).length) {
    return { name: commentary.name || '', source: data.source || '', verses: data.verses, positive, language: 'pt' };
  }
  return {
    name: translated.name || commentary.name || '',
    source: local.source || data.source || '',
    verses: { ...data.verses, ...local.verses },
    positive,
    language
  };
}

function userSignsPath() {
  return path.join(app.getPath('userData'), 'quickword-signs.json');
}

/** Sinais embutidos + sinais escritos pelo utilizador (estes substituem pelo id) */
function loadSigns() {
  const byId = new Map();
  const add = (list) => (Array.isArray(list) ? list : []).forEach((sign, index) => {
    if (!sign || !BOOK_BY_ID.has(sign.book) || !['alert', 'tip'].includes(sign.type)) return;
    byId.set(sign.id || `${sign.book}-${sign.chapter}-${sign.verse}-${index}`, sign);
  });
  add(BUILTIN_SIGNS.signs);
  add(IDIOMS.signs);
  try {
    const file = userSignsPath();
    if (fs.existsSync(file)) {
      add(JSON.parse(fs.readFileSync(file, 'utf8')).signs);
    }
  } catch (error) {
    console.error('[QW] Ficheiro de sinais do utilizador inválido:', error.message);
  }
  return [...byId.values()];
}

function pick(field, lang) {
  if (!field) return '';
  if (typeof field === 'string') return field;
  return field[lang] || field.pt || field.en || Object.values(field)[0] || '';
}

function localizeSign(sign, lang) {
  return {
    id: sign.id,
    type: sign.type,
    kind: typeof sign.kind === 'string' ? sign.kind : '',
    chapter: sign.chapter,
    verse: sign.verse,
    verseEnd: sign.verseEnd || sign.verse,
    draft: sign.status !== 'reviewed',
    title: pick(sign.title, lang),
    common: pick(sign.common, lang),
    meaning: pick(sign.meaning, lang),
    text: pick(sign.text, lang),
    refs: Array.isArray(sign.refs) ? sign.refs : []
  };
}

/** Resumo e estrutura (tópicos com intervalos de versículos) de um capítulo */
function chapterInfo(bookId, chapter) {
  const entry = CHAPTERS.books?.[bookId]?.[chapter];
  if (!entry) return null;
  return {
    language: CHAPTERS.language || 'pt',
    summary: entry.s || '',
    topics: (entry.t || []).map(([from, to, title, label]) => ({
      from,
      to,
      title,
      label: label || (from === to ? String(from) : `${from}-${to}`)
    }))
  };
}

function resolveReferenceText(text) {
  const parsed = parseReference(text || '');
  if (!parsed) return null;
  const book = BOOK_BY_PT.get(parsed.book);
  if (!book) return null;
  const first = parsed.segments?.[0];
  const last = parsed.segments?.[parsed.segments.length - 1];
  return {
    bookId: book.id,
    chapter: parsed.chapter,
    verse: first ? first.start : null,
    verseEnd: last ? last.end : null
  };
}

/** Para a procura de referências num texto (leitor de documentos): texto -> { bookId, chapter, verses, segments } */
function parseForScan(text) {
  const parsed = parseReference(text || '');
  if (!parsed?.book || !parsed.chapter) return null;
  const book = BOOK_BY_PT.get(parsed.book);
  if (!book) return null;
  const segments = (parsed.segments || []).map((seg) => ({ start: Number(seg.start), end: Number(seg.end || seg.start) }))
    .filter((seg) => seg.start > 0 && seg.end >= seg.start && seg.end - seg.start < 200);
  const verses = [];
  segments.forEach((seg) => { for (let v = seg.start; v <= seg.end; v += 1) verses.push(v); });
  return { bookId: book.id, chapter: Number(parsed.chapter), verses, segments };
}
const refScanner = RefScan.create(parseForScan);

/** Referências de um parágrafo do leitor: [{ s, e, bookId, chapter, verse, endVerse, whole }] */
function linkReferences(text) {
  const out = [];
  let at = 0;
  refScanner.linkReferences(text).forEach((part) => {
    const start = at;
    at += part.text.length;
    if (!part.ref) return;
    const { bookId, chapter, verses } = part.ref;
    out.push({
      s: start,
      e: at,
      bookId,
      chapter,
      verse: verses.length ? verses[0] : 1,
      endVerse: verses.length ? verses[verses.length - 1] : null,
      whole: !verses.length,
      // "11:35,40": só os versículos citados, não os do meio
      list: verses.length > 1 && verses[verses.length - 1] - verses[0] + 1 !== verses.length ? verses.slice(0, 60) : undefined
    });
  });
  return out;
}

function register({ getConfig, saveConfig, getWindow }) {
  const library = new BibleLibrary();
  const original = new OriginalLibrary();
  const originalAvailable = OriginalLibrary.isAvailable();
  const crossrefs = new CrossRefLibrary();
  const crossrefsAvailable = CrossRefLibrary.isAvailable();
  const isReadable = (id) => isValidVersion(id) || (id === ORIGINAL_ID && originalAvailable);
  const lang = () => I18n.normalizeLanguage(getConfig()?.language);
  const bookName = (book) => book[lang()] || book.pt;

  // A janela (re)arranca: até avisar que está pronta, os pedidos do QuickVerse esperam
  let externalReadyId = null;

  ipcMain.handle('qw-bootstrap', () => {
    externalReadyId = null;
    const config = getConfig();
    const language = lang();
    const defaultVersion = isValidVersion(config.bibleVersion) ? config.bibleVersion : BIBLE_VERSIONS[0].id;
    const state = {
      versions: [defaultVersion],
      bookId: 'joao',
      chapter: 1,
      fontSize: 17,
      showSigns: true,
      showChapter: true,
      showXrefs: true,
      ...(config.quickword || {})
    };
    state.versions = (state.versions || []).filter(isReadable).slice(0, MAX_PARALLEL);
    if (!state.versions.some(isValidVersion)) state.versions.unshift(defaultVersion);
    if (!state.versions.length) state.versions = [defaultVersion];
    if (!BOOK_BY_ID.has(state.bookId)) state.bookId = 'joao';

    return {
      language,
      dateLocale: I18n.DATE_LOCALES[language],
      strings: I18n.getStrings(language),
      theme: config.theme,
      maxParallel: MAX_PARALLEL,
      original: originalAvailable ? { id: ORIGINAL_ID, attribution: ORIGINAL_ATTRIBUTION } : null,
      crossrefs: crossrefsAvailable ? { attribution: CROSSREF_ATTRIBUTION } : null,
      appThemes: Object.entries(APP_THEMES).map(([id, theme]) => ({
        id, name: theme.name,
        colors: { bg: theme.colors.background, surface: theme.colors.surface, header: theme.colors.header, text: theme.colors.textPrimary, accent: theme.colors.accent }
      })),
      readerFonts: READER_FONTS.filter(Boolean),
      editorFonts: EDITOR_FONTS,
      support: (({ donate, email, website }) => ({ donate, email, website }))(loadSupport()),
      stepCodes: STEP_CODE_MAP,
      versions: BIBLE_VERSIONS.map(({ id, name, language: vLang, scope, attribution }) => ({
        id, name, language: vLang, scope, attribution
      })),
      books: BOOKS.map((book) => ({
        id: book.id,
        name: bookName(book),
        short: bookAbbreviation(book.order, language),
        testament: book.testament === 'AT' ? 'ot' : 'nt',
        order: book.order
      })),
      topics: { colors: HIGHLIGHT_COLORS, groups: topicIndex.groups, sections: topicIndex.sections, list: topicIndex.topics },
      state,
      target: getWindow()?.takePendingTarget() || null
    };
  });

  ipcMain.handle('qw-save-state', (_event, partial) => {
    const config = getConfig();
    const allowed = {};
    if (Array.isArray(partial?.versions)) {
      allowed.versions = partial.versions.filter(isReadable).slice(0, MAX_PARALLEL);
    }
    if (partial?.bookId && BOOK_BY_ID.has(partial.bookId)) allowed.bookId = partial.bookId;
    if (Number.isInteger(partial?.chapter) && partial.chapter > 0) allowed.chapter = partial.chapter;
    if (Number.isFinite(partial?.fontSize)) allowed.fontSize = Math.min(30, Math.max(12, partial.fontSize));
    if (typeof partial?.showSigns === 'boolean') allowed.showSigns = partial.showSigns;
    if (typeof partial?.showChapter === 'boolean') allowed.showChapter = partial.showChapter;
    if (typeof partial?.showXrefs === 'boolean') allowed.showXrefs = partial.showXrefs;
    if (partial && 'accent' in partial) allowed.accent = HEX_RE.test(partial.accent || '') ? partial.accent : '';
    if (partial && 'readerFont' in partial) allowed.readerFont = READER_FONTS.includes(partial.readerFont) ? partial.readerFont : '';
    // Tamanho do texto no leitor de documentos (não confundir com readerFont, a fonte da Bíblia)
    if (Number.isFinite(partial?.docFontSize)) allowed.docFontSize = Math.min(28, Math.max(13, Math.round(partial.docFontSize)));
    if (Number.isFinite(partial?.lineHeight)) allowed.lineHeight = Math.min(2.4, Math.max(1.3, partial.lineHeight));
    if (partial && 'editorPaper' in partial) allowed.editorPaper = HEX_RE.test(partial.editorPaper || '') ? partial.editorPaper : '';
    if (partial && 'editorFont' in partial) allowed.editorFont = EDITOR_FONTS.includes(partial.editorFont) ? partial.editorFont : 'Georgia';
    if (Number.isFinite(partial?.editorSize)) allowed.editorSize = Math.min(24, Math.max(13, Math.round(partial.editorSize)));
    // Categorias dos marcadores: um nome por cor ('' = nome sugerido)
    if (partial?.hlCategories && typeof partial.hlCategories === 'object') {
      allowed.hlCategories = {};
      HIGHLIGHT_COLORS.forEach((color) => {
        const value = partial.hlCategories[color];
        if (typeof value === 'string' && value.trim()) allowed.hlCategories[color] = value.trim().slice(0, 40);
      });
    }
    // Cor de cada assunto, quando o utilizador troca a sugerida
    if (partial?.hlTopicColors && typeof partial.hlTopicColors === 'object') {
      allowed.hlTopicColors = topicIndex.cleanColors(partial.hlTopicColors);
    }
    if (partial?.tts && typeof partial.tts === 'object') {
      // A voz e a velocidade ficam em config.speech (comuns ao QuickVerse)
      allowed.tts = { autoNext: partial.tts.autoNext !== false };
    }
    if (partial && 'planId' in partial) {
      allowed.planId = typeof partial.planId === 'string' ? partial.planId.slice(0, 64) : null;
    }
    // Escola Sabatina: idioma, trimestral e lição abertos por último
    if (partial?.sabbath && typeof partial.sabbath === 'object') {
      const s = partial.sabbath;
      const safe = (v) => (typeof v === 'string' && /^[\w-]{1,40}$/.test(v) ? v : null);
      allowed.sabbath = {
        language: ['pt', 'en', 'es'].includes(s.language) ? s.language : null,
        quarterly: safe(s.quarterly),
        lesson: safe(s.lesson),
        day: safe(s.day),
        // Trimestral escolhido de propósito (senão segue sempre o atual)
        pinnedQuarterly: !!s.pinnedQuarterly
      };
    }
    // Projeção: ecrã, versão, aparência e histórico
    if (partial?.projection && typeof partial.projection === 'object') {
      const p = partial.projection;
      const hex = (v, d) => (HEX_RE.test(v || '') ? v : d);
      const bg = p.background && typeof p.background === 'object' ? p.background : {};
      allowed.projection = {
        displayId: Number.isFinite(p.displayId) ? p.displayId : null,
        version: isReadable(p.version) && p.version !== ORIGINAL_ID ? p.version : null,
        background: bg.type === 'image' && typeof bg.id === 'string' && /^(builtin|user):[\w.-]{1,80}$/.test(bg.id)
          ? { type: 'image', id: bg.id }
          : { type: 'color', value: hex(bg.value, '#101418') },
        dim: Math.min(0.9, Math.max(0, Number(p.dim) || 0)),
        font: typeof p.font === 'string' ? p.font.replace(/[^\w ]/g, '').slice(0, 40) : 'Lora',
        size: Math.min(14, Math.max(3, Number(p.size) || 7)),
        color: hex(p.color, '#ffffff'),
        align: p.align === 'left' ? 'left' : 'center',
        refPosition: ['top', 'bottom', 'none'].includes(p.refPosition) ? p.refPosition : 'bottom',
        shadow: p.shadow !== false,
        liveOnEnter: p.liveOnEnter !== false
      };
    }
    if (Array.isArray(partial?.projHistory)) {
      allowed.projHistory = partial.projHistory.slice(0, 40)
        .filter((h) => h && BOOK_BY_ID.has(h.bookId) && Number.isInteger(h.chapter))
        .map((h) => ({
          bookId: h.bookId,
          chapter: h.chapter,
          verse: Number.isInteger(h.verse) ? h.verse : null,
          verseEnd: Number.isInteger(h.verseEnd) ? h.verseEnd : null,
          at: typeof h.at === 'string' ? h.at.slice(0, 40) : ''
        }));
    }
    // Planos com a leitura do dia fixada na barra lateral
    if (Array.isArray(partial?.pinnedPlans)) {
      allowed.pinnedPlans = [...new Set(partial.pinnedPlans.filter((id) => typeof id === 'string').map((id) => id.slice(0, 64)))].slice(0, 10);
    }
    if (partial && 'themeId' in partial) {
      allowed.themeId = typeof partial.themeId === 'string' ? partial.themeId.slice(0, 64) : null;
    }
    if (partial && 'sermonId' in partial) {
      allowed.sermonId = typeof partial.sermonId === 'string' ? partial.sermonId.slice(0, 64) : null;
    }
    config.quickword = { ...(config.quickword || {}), ...allowed };
    saveConfig(config);
    return config.quickword;
  });

  // ---------- planos de leitura ----------
  const plans = new PlanStore(path.join(app.getPath('userData'), 'quickword-plans.json'));

  // Os tamanhos dos capítulos vêm de uma versão completa (AT + NT)
  function sizingVersion() {
    const preferred = getConfig().bibleVersion;
    const full = BIBLE_VERSIONS.filter((v) => v.scope !== 'nt');
    return (full.find((v) => v.id === preferred) || full[0]).id;
  }

  // Botões nativos da janela (sem barra de título) com as cores do tema
  ipcMain.on('qw-titlebar-colors', (_event, colors) => getWindow()?.setTitleBarColors?.(colors));

  ipcMain.handle('qw-plan-templates', () => TEMPLATES.map(({ id, days, anchor }) => ({ id, days, synced: !!anchor })));
  ipcMain.handle('qw-plans-list', () => plans.list());
  ipcMain.handle('qw-plan-get', (_event, id) => plans.get(id));
  ipcMain.handle('qw-plan-delete', (_event, id) => plans.remove(id));
  ipcMain.handle('qw-plan-set-done', (_event, { id, key, value }) => plans.setDone(id, key, !!value));
  ipcMain.handle('qw-plan-set-done-many', (_event, { id, keys, value }) => plans.setDoneMany(id, keys, !!value));
  ipcMain.handle('qw-plan-update', (_event, { id, name, startDate }) => {
    const plan = plans.get(id);
    if (!plan) return null;
    const fixed = syncedStartDate(plan.templateId, localToday()) ? plan.startDate : null;
    return plans.save({ ...plan, name: name ?? plan.name, startDate: fixed ?? startDate ?? plan.startDate });
  });
  ipcMain.handle('qw-plan-create', async (_event, { templateId, name, startDate, custom }) => {
    const sizes = await library.getChapterSizes(sizingVersion());
    const { days } = buildPlan({ templateId, custom }, sizes);
    return plans.save({ name, templateId, startDate: syncedStartDate(templateId, localToday()) || startDate, days, done: [] });
  });

  // ---------- estudos temáticos ----------
  const themes = new ThemeStore(path.join(app.getPath('userData'), 'quickword-themes.json'));
  let themeIndex = null;   // 'livro|capítulo' -> [{ start, end, themeId }]
  themes.onChange(() => { themeIndex = null; });

  function buildThemeIndex() {
    const index = new Map();
    themes.all().forEach((theme) => {
      theme.refs.forEach(({ ref }) => {
        const parsed = parseReference(ref);
        const book = parsed ? BOOK_BY_PT.get(parsed.book) : null;
        if (!book) return;
        const key = `${book.id}|${parsed.chapter}`;
        if (!index.has(key)) index.set(key, []);
        const segments = parsed.segments?.length ? parsed.segments : [{ start: 1, end: 999 }];
        segments.forEach((seg) => index.get(key).push({ start: seg.start, end: seg.end, themeId: theme.id }));
      });
    });
    return index;
  }

  /** Temas de cada versículo de um capítulo: { versículo: [ids] } e dados dos temas */
  function themeMarks(bookId, chapter, verseNumbers) {
    if (!themeIndex) themeIndex = buildThemeIndex();
    const ranges = themeIndex.get(`${bookId}|${chapter}`) || [];
    const marks = {};
    const info = {};
    ranges.forEach(({ start, end, themeId }) => {
      const theme = themes.get(themeId);
      if (!theme) return;
      info[themeId] = { name: theme.name, color: theme.color };
      verseNumbers.forEach((verse) => {
        if (verse < start || verse > end) return;
        if (!marks[verse]) marks[verse] = [];
        if (!marks[verse].includes(themeId)) marks[verse].push(themeId);
      });
    });
    return { marks, info };
  }

  ipcMain.handle('qw-themes-list', () => themes.list());
  ipcMain.handle('qw-theme-get', (_event, id) => themes.get(id));
  ipcMain.handle('qw-theme-save', (_event, theme) => themes.save(theme));
  ipcMain.handle('qw-theme-delete', (_event, id) => themes.remove(id));
  ipcMain.handle('qw-theme-add-refs', (_event, { id, name, refs }) => {
    if (!id) {
      const created = themes.save({ name: String(name || '').trim() || '?', refs: [] });
      return themes.addRefs(created.id, refs);
    }
    return themes.addRefs(id, refs);
  });

  // ---------- marcadores de cor e favoritos do QuickVerse ----------
  const highlights = new HighlightStore(path.join(app.getPath('userData'), 'quickword-highlights.json'));

  /** Versículos deste capítulo que estão nos favoritos do QuickVerse (pela referência "Livro c:v") */
  function chapterFavorites(bookId, chapter) {
    const book = BOOK_BY_ID.get(bookId);
    if (!book) return [];
    const names = new Set([book.pt, book.en, book.es, bookName(book)].filter(Boolean));
    const out = new Set();
    (getConfig().favoritos || []).forEach((fav) => {
      const m = /^(.+?)\s+(\d+):(\d+)(?:-(\d+))?$/.exec(String(fav?.ref || '').trim());
      if (!m || !names.has(m[1]) || Number(m[2]) !== Number(chapter)) return;
      for (let v = Number(m[3]); v <= Number(m[4] || m[3]); v += 1) out.add(v);
    });
    return [...out];
  }

  ipcMain.handle('qw-highlight-set', (_event, { bookId, chapter, verses, color, topic }) => {
    if (!BOOK_BY_ID.has(bookId)) return { marks: {}, topics: {} };
    const marks = highlights.set(bookId, chapter, verses, HIGHLIGHT_COLORS.includes(color) ? color : null, topicIndex.has(topic) ? topic : null);
    return { marks, topics: highlights.chapterTopics(bookId, chapter) };
  });

  // ---------- referências cruzadas do utilizador ----------
  const userXrefs = new UserXrefStore(path.join(app.getPath('userData'), 'quickword-user-xrefs.json'));
  const parseOne = (text) => {
    const parsed = parseReference(text);
    const book = parsed ? BOOK_BY_PT.get(parsed.book) : null;
    return book ? { bookId: book.id, chapter: parsed.chapter, segments: parsed.segments } : null;
  };

  // "Rm 5:8; Is 53:5" -> passagens que existem na Bíblia (um capítulo inteiro vira 1 até ao último versículo)
  ipcMain.handle('qw-user-xref-add', async (_event, { bookId, chapter, verse, text, version }) => {
    if (!BOOK_BY_ID.has(bookId) || !(Number(chapter) > 0) || !(Number(verse) > 0)) return { ok: false, added: 0, invalid: [] };
    const versionId = isValidVersion(version) ? version : (isValidVersion(getConfig().bibleVersion) ? getConfig().bibleVersion : BIBLE_VERSIONS[0].id);
    const { items, invalid } = UserXrefs.parseList(String(text || '').slice(0, 1000), parseOne);
    const valid = [];
    for (const item of items) {
      let last = 0;
      try {
        const verses = await library.getChapter(versionId, item.bookId, item.chapter);
        last = verses.reduce((max, v) => Math.max(max, v.verse), 0);
      } catch (error) {
        last = 0;
      }
      if (!last || (item.verse && item.verse > last)) {
        invalid.push(`${bookName(BOOK_BY_ID.get(item.bookId))} ${item.chapter}${item.verse ? `:${item.verse}` : ''}`);
        continue;
      }
      valid.push({ ...item, verse: item.verse || 1, endVerse: Math.min(item.endVerse || last, last) });
    }
    const added = userXrefs.add(bookId, chapter, verse, valid);
    return { ok: true, added, invalid, userXrefs: userXrefs.chapter(bookId, chapter) };
  });

  ipcMain.handle('qw-user-xref-remove', (_event, { bookId, chapter, verse, id }) => {
    if (!BOOK_BY_ID.has(bookId)) return {};
    userXrefs.remove(bookId, chapter, verse, String(id || ''));
    return userXrefs.chapter(bookId, chapter);
  });

  // Estudo por assunto: as passagens de um assunto, com o texto na versão pedida
  ipcMain.handle('qw-topic-passages', async (_event, { topicId, version }) => {
    if (!topicIndex.has(topicId)) return [];
    const config = getConfig();
    const fallback = isValidVersion(config.bibleVersion) ? config.bibleVersion : BIBLE_VERSIONS[0].id;
    const versionId = isValidVersion(version) ? version : fallback;
    const chapters = new Map();
    const out = [];
    for (const passage of topicIndex.passages(topicId)) {
      const book = BOOK_BY_ID.get(passage.bookId);
      if (!book) continue;
      const key = `${passage.bookId}|${passage.chapter}`;
      if (!chapters.has(key)) {
        let verses = [];
        try { verses = await library.getChapter(versionId, passage.bookId, passage.chapter); } catch (error) { /* versão sem este livro */ }
        chapters.set(key, verses);
      }
      const verses = chapters.get(key).filter((v) => v.verse >= passage.from && v.verse <= passage.to);
      out.push({
        ...passage,
        ref: `${bookName(book)} ${passage.chapter}:${passage.from}${passage.to > passage.from ? `-${passage.to}` : ''}`,
        verses: verses.map((v) => ({ verse: v.verse, text: String(v.text || '').replace(/<[^>]*>/g, '') }))
      });
    }
    return out;
  });

  // Favoritos: os mesmos canais do QuickVerse (a janela de favoritos e o QuickVerse atualizam-se)
  ipcMain.handle('qw-favorite-toggle', (_event, { ref, text }) => {
    const clean = String(ref || '').trim().slice(0, 120);
    if (!clean) return { ok: false };
    const exists = (getConfig().favoritos || []).some((f) => f.ref === clean);
    if (exists) ipcMain.emit('remove-favorite', {}, clean);
    else ipcMain.emit('add-favorite', {}, { ref: clean, texto: String(text || '').slice(0, 4000), timestamp: Date.now() });
    return { ok: true, favorite: !exists };
  });

  // Capítulo em uma ou várias versões, com os sinais ❗/💡 desse capítulo
  ipcMain.handle('qw-get-passage', async (_event, { versions, bookId, chapter }) => {
    const ids = (versions || []).filter(isReadable).slice(0, MAX_PARALLEL);
    const chapterNumber = Number(chapter) || 1;
    const columns = [];
    let chapterCount = 0;

    for (const id of ids) {
      if (id === ORIGINAL_ID) {
        try {
          const verses = await original.getChapter(bookId, chapterNumber, lang());
          columns.push({ id, original: true, available: verses.length > 0, verses });
        } catch (error) {
          console.error('[QW] Falha ao ler o texto original:', error.message);
          columns.push({ id, original: true, available: false, verses: [], error: true });
        }
        continue;
      }
      try {
        const count = await library.getChapterCount(id, bookId);
        chapterCount = Math.max(chapterCount, count);
        const verses = count ? await library.getChapter(id, bookId, chapterNumber) : [];
        columns.push({ id, available: count > 0, verses });
      } catch (error) {
        console.error(`[QW] Falha ao ler ${id}:`, error.message);
        columns.push({ id, available: false, verses: [], error: true });
      }
    }

    const language = lang();
    const signs = loadSigns()
      .filter((sign) => sign.book === bookId && Number(sign.chapter) === chapterNumber)
      .map((sign) => localizeSign(sign, language));

    const verseNumbers = [...new Set(columns.flatMap((c) => c.verses.map((v) => v.verse)))];
    const { marks, info } = themeMarks(bookId, chapterNumber, verseNumbers);

    let xrefs = {};
    if (crossrefsAvailable) {
      try {
        xrefs = await crossrefs.getChapter(bookId, chapterNumber);
      } catch (error) {
        console.error('[QW] Referências cruzadas:', error.message);
      }
    }

    return {
      bookId,
      chapter: chapterNumber,
      chapterCount,
      columns,
      signs,
      chapterInfo: chapterInfo(bookId, chapterNumber),
      xrefs,
      userXrefs: userXrefs.chapter(bookId, chapterNumber),
      highlights: highlights.chapter(bookId, chapterNumber),
      highlightTopics: highlights.chapterTopics(bookId, chapterNumber),
      topics: topicIndex.ofChapter(bookId, chapterNumber),
      favorites: chapterFavorites(bookId, chapterNumber),
      themeMarks: marks,
      themeInfo: info,
      commentary: chapterCommentary(bookId, chapterNumber, lang())
    };
  });

  // Texto das passagens de destino das referências cruzadas (pré-visualização e painel)
  ipcMain.handle('qw-xref-texts', async (_event, { items, version }) => {
    const versionId = isValidVersion(version) ? version : (isValidVersion(getConfig().bibleVersion) ? getConfig().bibleVersion : BIBLE_VERSIONS[0].id);
    const list = (Array.isArray(items) ? items : []).slice(0, 40);
    const out = [];
    for (const item of list) {
      if (!BOOK_BY_ID.has(item?.bookId)) { out.push(null); continue; }
      try {
        const chapter = Number(item.chapter);
        const verses = await library.getChapter(versionId, item.bookId, chapter);
        const from = Number(item.verse);
        const sameChapter = !item.endChapter || Number(item.endChapter) === chapter;
        const to = sameChapter ? Number(item.endVerse || from) : Infinity;
        const wanted = verses.filter((v) => v.verse >= from && v.verse <= to);
        out.push({
          version: versionId,
          verses: wanted.map((v) => ({ verse: v.verse, text: v.text.replace(/<[^>]*>/g, '').replace(/[[\]]/g, '') })),
          continues: !sameChapter
        });
      } catch (error) {
        out.push(null);
      }
    }
    return out;
  });

  // ---------- línguas originais ----------
  // Consulta pelo botão direito: versículo com os códigos Strong e a palavra procurada
  ipcMain.handle('qw-coded-verse', async (_event, { bookId, chapter, verse, query, text }) => {
    if (!originalAvailable) return null;
    return original.getCodedVerse(bookId, chapter, verse, lang(), String(query || '').slice(0, 80), String(text || '').slice(0, 2000));
  });

  ipcMain.handle('qw-original-verse', async (_event, { bookId, chapter, verse }) => {
    if (!originalAvailable) return null;
    return original.getVerse(bookId, chapter, verse, lang());
  });

  ipcMain.handle('qw-lexicon-entry', async (_event, strong) => {
    if (!originalAvailable) return null;
    return original.getEntry(strong, lang());
  });

  ipcMain.handle('qw-lexicon-search', async (_event, params) => {
    if (!originalAvailable) return [];
    return original.searchLexicon(params?.query, { language: params?.language || 'all', uiLang: lang() });
  });

  ipcMain.handle('qw-resolve-reference', (_event, text) => resolveReferenceText(text));
  // Número de versículos de cada capítulo (grelhas da aba Projeção): { bookId: [n1, n2, ...] }
  ipcMain.handle('qw-chapter-sizes', async (_event, version) => {
    const id = isReadable(version) && version !== ORIGINAL_ID ? version : sizingVersion();
    const sizes = await library.getChapterSizes(id);
    return Object.fromEntries(sizes);
  });

  ipcMain.handle('qw-search', async (_event, params) => {
    const query = (params?.query || '').trim();
    const reference = resolveReferenceText(query);
    // Algo como "Rm 8:28" abre diretamente a passagem
    if (reference && /\d/.test(query)) {
      return { type: 'reference', reference };
    }
    const versionId = isValidVersion(params?.version) ? params.version : getConfig().bibleVersion;
    const outcome = await library.search(versionId, {
      query,
      mode: ['all', 'any', 'phrase'].includes(params?.mode) ? params.mode : 'all',
      scope: typeof params?.scope === 'string' ? params.scope : 'all',
      wholeWord: !!params?.wholeWord,
      limit: 500
    });
    return {
      type: 'results',
      version: versionId,
      ...outcome
    };
  });

  ipcMain.handle('qw-get-library', async () => {
    const config = getConfig();
    const notes = Object.entries(config.notas || {})
      .filter(([, value]) => value && String(value).trim())
      .map(([ref, value]) => ({ ref, text: String(value) }));
    // Marcadores com o texto (versão principal) e a referência na língua da interface
    const version = isValidVersion(config.bibleVersion) ? config.bibleVersion : BIBLE_VERSIONS[0].id;
    const marks = [];
    for (const mark of highlights.list().slice(0, 1000)) {
      const book = BOOK_BY_ID.get(mark.bookId);
      if (!book) continue;
      let text = '';
      try {
        const verses = await library.getChapter(version, mark.bookId, mark.chapter);
        text = (verses.find((v) => v.verse === mark.verse)?.text || '').replace(/<[^>]*>/g, '');
      } catch (error) { /* versão sem este livro */ }
      marks.push({ ...mark, ref: `${bookName(book)} ${mark.chapter}:${mark.verse}`, text, timestamp: Date.parse(mark.at) || null });
    }
    return {
      highlights: marks,
      favorites: (config.favoritos || []).map((item) => ({ ref: item.ref, text: item.texto || '', timestamp: item.timestamp })),
      history: (config.historico || []).map((item) => ({ ref: item.ref, text: item.texto || '', timestamp: item.timestamp })),
      notes
    };
  });

  // ---------- modo sermão ----------
  const sermons = new SermonStore(path.join(app.getPath('userData'), 'quickword-sermons.json'));

  ipcMain.handle('qw-sermons-list', () => sermons.list());
  ipcMain.handle('qw-sermon-get', (_event, id) => sermons.get(id));
  ipcMain.handle('qw-sermon-save', (_event, sermon) => sermons.save(sermon));
  ipcMain.handle('qw-sermon-delete', (_event, id) => sermons.remove(id));

  // Texto de uma referência (para mostrar e exportar os versículos do sermão)
  ipcMain.handle('qw-reference-text', (_event, { reference, version }) => referenceData(reference, version));

  async function referenceData(reference, version) {
    const parsed = parseReference(reference || '');
    const book = parsed ? BOOK_BY_PT.get(parsed.book) : null;
    if (!book) return { ok: false, reference };
    const versionId = isValidVersion(version) ? version : (isValidVersion(getConfig().bibleVersion) ? getConfig().bibleVersion : BIBLE_VERSIONS[0].id);
    try {
      const verses = await library.getChapter(versionId, book.id, parsed.chapter);
      const wanted = parsed.segments?.length
        ? verses.filter((v) => parsed.segments.some((seg) => v.verse >= seg.start && v.verse <= seg.end))
        : verses;
      const range = parsed.segments?.length
        ? parsed.segments.map((seg) => (seg.start === seg.end ? `${seg.start}` : `${seg.start}-${seg.end}`)).join(',')
        : '';
      return {
        ok: wanted.length > 0,
        reference,
        label: `${bookName(book)} ${parsed.chapter}${range ? ':' + range : ''}`,
        version: versionId,
        bookId: book.id,
        chapter: parsed.chapter,
        verse: parsed.segments?.[0]?.start || null,
        verses: wanted.map((v) => ({ verse: v.verse, text: v.text.replace(/<[^>]*>/g, '') }))
      };
    } catch (error) {
      console.error('[QW] Texto da referência:', error.message);
      return { ok: false, reference };
    }
  }

  // Exporta o HTML de pré-visualização do sermão para PDF
  // pageSize: 'A4' | 'A5' (sermões e estudos escolhem; sem ele fica o A4 de sempre)
  ipcMain.handle('qw-export-pdf', async (event, { html, title, pageSize }) => {
    const size = pageSize === 'A5' || pageSize === 'A4' ? pageSize : null;
    const owner = BrowserWindow.fromWebContents(event.sender);
    const safeName = String(title || 'Sermão').replace(/[\\/:*?"<>|]+/g, ' ').trim().slice(0, 80) || 'Sermão';
    const { canceled, filePath } = await dialog.showSaveDialog(owner, {
      defaultPath: path.join(app.getPath('documents'), `${safeName}.pdf`),
      filters: [{ name: 'PDF', extensions: ['pdf'] }]
    });
    if (canceled || !filePath) return { ok: false, canceled: true };

    // Janela invisível, sem preload nem JavaScript: só desenha o HTML
    const printer = new BrowserWindow({
      show: false,
      webPreferences: { javascript: false, nodeIntegration: false, contextIsolation: true, sandbox: true }
    });
    try {
      await printer.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(String(html || ''))}`);
      // Margens em polegadas: A5 é meia folha, pede margens mais curtas
      const margins = size === 'A5'
        ? { marginType: 'custom', top: 0.5, bottom: 0.55, left: 0.5, right: 0.5 }
        : size === 'A4'
          ? { marginType: 'custom', top: 0.7, bottom: 0.75, left: 0.75, right: 0.75 }
          : { marginType: 'default' };
      const pdf = await printer.webContents.printToPDF({ printBackground: true, pageSize: size || 'A4', margins });
      fs.writeFileSync(filePath, pdf);
      shell.openPath(filePath);
      return { ok: true, path: filePath };
    } catch (error) {
      console.error('[QW] Exportação para PDF:', error);
      return { ok: false, message: error.message };
    } finally {
      printer.destroy();
    }
  });

  // Apoiar: o endereço vem sempre do support.json, nunca do renderer
  ipcMain.handle('qw-support-open', (_event, id) => {
    const { raw, email, website } = loadSupport();
    let url = null;
    if (id === 'email' && email) url = `mailto:${email}?subject=${encodeURIComponent('QuickWord')}`;
    else if (id === 'website' && website) url = website;
    else {
      const entry = (raw.donate || []).find((d) => d?.id === id);
      if (entry && typeof entry.url === 'string' && /^https:\/\//i.test(entry.url)) url = entry.url;
    }
    if (!url) return { ok: false };
    shell.openExternal(url);
    return { ok: true };
  });

  ipcMain.on('qw-copy', (_event, text) => {
    if (typeof text === 'string' && text) clipboard.writeText(text);
  });

  // ---------- editor de texto ----------
  const documents = new DocumentStore(path.join(app.getPath('userData'), 'quickword-documents.json'));
  ipcMain.handle('qw-docs-list', () => documents.list());
  ipcMain.handle('qw-doc-get', (_event, id) => documents.get(id));
  ipcMain.handle('qw-doc-save', (_event, doc) => documents.save(doc));
  ipcMain.handle('qw-doc-delete', (_event, id) => documents.remove(id));

  // ---------- "Adicionar a…" a partir do QuickVerse ----------
  // O botão direito sobre o versículo do QuickVerse junta-o a um sermão, a um
  // estudo temático ou a um documento do Editor. Com o QuickWord aberto, quem
  // grava é a própria janela, que tem em memória o que está a ser editado (senão
  // a gravação automática dela apagaria o que se juntou aqui); fechado, grava-se aqui.
  const EXTERNAL_KINDS = ['sermon', 'theme', 'doc'];
  const EXTERNAL_TIMEOUT = 15000;
  const externalQueue = [];
  const externalPending = new Map();
  let externalSeq = 0;

  function quickWordContents() {
    const win = getWindow();
    const contents = win?.isOpen() ? win.window.webContents : null;
    return contents && !contents.isDestroyed() ? contents : null;
  }

  ipcMain.on('qw-external-ready', (event) => {
    if (event.sender !== quickWordContents()) return;
    externalReadyId = event.sender.id;
    externalQueue.splice(0).forEach((run) => run());
  });

  ipcMain.on('qw-external-add-done', (_event, { requestId, result } = {}) => {
    const pending = externalPending.get(requestId);
    if (!pending) return;
    externalPending.delete(requestId);
    clearTimeout(pending.timer);
    pending.resolve(result && typeof result === 'object' ? result : { ok: false });
  });

  /** Pede à janela do QuickWord que faça a alteração; null = a janela já não está lá */
  function sendToQuickWord(request) {
    return new Promise((resolve) => {
      let queued = null;
      const run = () => {
        clearTimeout(queued);
        const contents = quickWordContents();
        if (!contents) { resolve(null); return; }
        const requestId = ++externalSeq;
        const timer = setTimeout(() => {
          externalPending.delete(requestId);
          resolve({ ok: false });
        }, EXTERNAL_TIMEOUT);
        externalPending.set(requestId, { resolve, timer });
        contents.send('qw-external-add', { requestId, ...request });
      };
      const contents = quickWordContents();
      if (contents && contents.id === externalReadyId) {
        run();
        return;
      }
      // A janela ainda está a arrancar: espera-se que fique pronta (ou que feche)
      externalQueue.push(run);
      queued = setTimeout(() => {
        const index = externalQueue.indexOf(run);
        if (index >= 0) externalQueue.splice(index, 1);
        resolve(quickWordContents() ? { ok: false } : null);
      }, EXTERNAL_TIMEOUT);
    });
  }

  const untitled = (value, key) => String(value || '').trim() || I18n.t(lang(), key);

  function escapeHtml(value) {
    return String(value).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  }

  /** Citação no mesmo formato do botão "Inserir versículo" do Editor */
  function quoteHtml(label, versionId, data, fallbackText) {
    const body = data?.ok
      ? data.verses.map((v) => `<sup>${v.verse}</sup>${escapeHtml(v.text.replace(/[[\]]/g, ''))}`).join(' ')
      : escapeHtml(String(fallbackText || '').replace(/<[^>]*>/g, ''));
    return `<blockquote><p><b>${escapeHtml(label)}</b> (${escapeHtml(versionId)})</p><p>${body}</p></blockquote><p><br></p>`;
  }

  function isBlankHtml(html) {
    return !String(html || '').replace(/<[^>]*>/g, '').replace(/&nbsp;/g, ' ').trim();
  }

  /** Partes do esboço para o menu: "Introdução", "Ponto 1: título", … */
  function sermonParts(sermon) {
    let point = 0;
    return (sermon?.blocks || []).map((block) => {
      const kindName = I18n.t(lang(), `qw.sermon.block.${block.type}`);
      const name = block.type === 'point' ? `${kindName} ${++point}` : kindName;
      return { id: block.id, name: block.title?.trim() ? `${name}: ${block.title.trim()}` : name, refs: block.refs.length };
    });
  }

  /**
   * Parte do sermão onde entra a referência. blockId: a parte escolhida; 'new' = nova parte
   * (um ponto antes da conclusão); vazio = a última parte, como antes.
   */
  function sermonTargetBlock(blocks, blockId) {
    let block = blockId && blockId !== 'new' ? blocks.find((b) => b.id === blockId) : null;
    if (!block && (blockId === 'new' || !blocks.length)) {
      block = { id: crypto.randomUUID(), type: blocks.length ? 'point' : 'text', title: '', body: '', refs: [] };
      const end = blocks.length && blocks[blocks.length - 1].type === 'conclusion' ? blocks.length - 1 : blocks.length;
      blocks.splice(end, 0, block);
    }
    return block || blocks[blocks.length - 1];
  }

  /** "Sermão · Parte", para a mensagem de confirmação */
  function sermonPartName(sermon, blocks, block) {
    const part = sermonParts({ blocks }).find((p) => p.id === block.id)?.name;
    const title = untitled(sermon.title || sermon.mainText, 'qw.sermon.untitled');
    return part ? `${title} · ${part}` : title;
  }

  /** Grava diretamente nos ficheiros (o QuickWord está fechado) */
  function addHere({ kind, id, blockId, ref, html, language, version }) {
    if (kind === 'sermon') {
      if (!id) {
        const block = (type) => ({ type, title: '', body: '', refs: [] });
        const created = sermons.save({
          title: '', mainText: ref, date: localToday(), occasion: '', version,
          blocks: [block('intro'), block('point'), block('conclusion')]
        });
        return { ok: true, created: true, name: untitled(created.title || created.mainText, 'qw.sermon.untitled') };
      }
      const sermon = sermons.get(id);
      if (!sermon) return { ok: false };
      const blocks = sermon.blocks.map((b) => ({ ...b, refs: [...b.refs] }));
      const block = sermonTargetBlock(blocks, blockId);
      const already = block.refs.includes(ref);
      if (!already) {
        block.refs.push(ref);
        sermons.save({ ...sermon, blocks });
      }
      return { ok: true, already, name: sermonPartName(sermon, blocks, block) };
    }

    if (kind === 'theme') {
      const themeId = id || themes.save({ name: ref, refs: [], version }).id;
      const result = themes.addRefs(themeId, [ref]);
      if (!result) return { ok: false };
      return { ok: true, created: !id, already: !result.added, name: untitled(result.theme.name, 'qw.theme.untitled') };
    }

    if (!id) {
      const created = documents.save({ title: ref, html, language });
      return { ok: true, created: true, name: untitled(created.title, 'qw.editor.untitled') };
    }
    const doc = documents.get(id);
    if (!doc) return { ok: false };
    documents.save({ ...doc, html: isBlankHtml(doc.html) ? html : `${doc.html}${html}` });
    return { ok: true, name: untitled(doc.title, 'qw.editor.untitled') };
  }

  /** Sermões, estudos e documentos para o menu do QuickVerse (os mais recentes primeiro) */
  function quickVerseTargets(limit = 12) {
    const recent = (a, b) => String(b.updatedAt).localeCompare(String(a.updatedAt));
    return {
      sermons: sermons.list().slice(0, limit).map((s) => ({
        id: s.id,
        name: untitled(s.title || s.mainText, 'qw.sermon.untitled'),
        // As partes do esboço, para o versículo entrar na parte escolhida
        parts: sermonParts(sermons.get(s.id))
      })),
      themes: themes.list().sort(recent).slice(0, limit)
        .map((th) => ({ id: th.id, name: untitled(th.name, 'qw.theme.untitled') })),
      docs: documents.list().slice(0, limit)
        .map((d) => ({ id: d.id, name: untitled(d.title, 'qw.editor.untitled') }))
    };
  }

  /** Junta a referência mostrada no QuickVerse a um sermão, estudo ou documento (id vazio = novo) */
  async function addFromQuickVerse({ kind, id, blockId, reference, version, text } = {}) {
    if (!EXTERNAL_KINDS.includes(kind)) return { ok: false };
    const config = getConfig();
    const versionId = isValidVersion(version) ? version
      : (isValidVersion(config.bibleVersion) ? config.bibleVersion : BIBLE_VERSIONS[0].id);
    const data = await referenceData(reference, versionId);
    const ref = data.ok ? data.label : String(reference || '').trim();
    if (!ref || (!data.ok && !String(text || '').trim())) return { ok: false };

    const request = {
      kind,
      id: typeof id === 'string' && id ? id : null,
      blockId: typeof blockId === 'string' && blockId ? blockId : null,
      ref,
      title: ref,
      html: quoteHtml(ref, versionId, data, text),
      language: BIBLE_VERSIONS.find((v) => v.id === versionId)?.language || lang(),
      version: versionId
    };
    try {
      if (quickWordContents()) {
        const result = await sendToQuickWord(request);
        if (result) return result;
      }
      return addHere(request);
    } catch (error) {
      console.error('[QW] Adicionar a partir do QuickVerse:', error);
      return { ok: false };
    }
  }

  // Abrir um PDF: o texto vira um documento do editor (para ler, ouvir e anotar)
  ipcMain.handle('qw-pdf-import', async (_event, { fallbackLanguage } = {}) => {
    const owner = getWindow()?.window;
    const { canceled, filePaths } = await dialog.showOpenDialog(owner, {
      properties: ['openFile'],
      filters: [{ name: 'PDF', extensions: ['pdf'] }]
    });
    if (canceled || !filePaths?.[0]) return { ok: false, reason: 'canceled' };
    try {
      const { pdfToHtml } = require('./pdf-import');
      const result = await pdfToHtml(filePaths[0]);
      const doc = documents.save({
        title: result.title,
        html: result.html,
        language: guessLanguage(result.html, fallbackLanguage)
      });
      return { ok: true, id: doc.id, title: doc.title, pages: result.pages };
    } catch (error) {
      console.warn('[QW] PDF:', error.message);
      return { ok: false, reason: ['too-big', 'no-text', 'encrypted', 'invalid'].includes(error.code) ? error.code : 'invalid' };
    }
  });

  // ---------- leitor de documentos ----------
  // PDF, Word, EPUB, ODT, TXT, Markdown ou HTML lidos para mostrar com as referências ligadas.
  // O texto de Word/EPUB/… é tirado na janela (src/shared/utils/doc-extract.js); o PDF aqui (pdf.js).
  const readerStore = new DocReaderStore(path.join(app.getPath('userData'), 'quickword-reader'));
  const READER_MAX_BYTES = 60 * 1024 * 1024;
  const READER_EXTENSIONS = ['pdf', 'docx', 'epub', 'odt', 'txt', 'md', 'markdown', 'html', 'htm', 'xhtml'];
  const readerId = (id) => (typeof id === 'string' && /^[\w-]{8,64}$/.test(id) ? id : null);

  ipcMain.handle('qw-reader-pick', async () => {
    const owner = getWindow()?.window;
    const { canceled, filePaths } = await dialog.showOpenDialog(owner, {
      properties: ['openFile'],
      filters: [
        { name: 'PDF, Word, EPUB, ODT, TXT', extensions: READER_EXTENSIONS },
        { name: '*', extensions: ['*'] }
      ]
    });
    if (canceled || !filePaths?.[0]) return { ok: false, reason: 'canceled' };
    try {
      const stat = fs.statSync(filePaths[0]);
      if (stat.size > READER_MAX_BYTES) return { ok: false, reason: 'too-big' };
      return { ok: true, name: path.basename(filePaths[0]), size: stat.size, bytes: new Uint8Array(fs.readFileSync(filePaths[0])) };
    } catch (error) {
      return { ok: false, reason: 'invalid' };
    }
  });

  ipcMain.handle('qw-reader-pdf', async (event, bytes) => {
    try {
      if (!(bytes instanceof Uint8Array) || bytes.length > READER_MAX_BYTES) return { ok: false, reason: 'too-big' };
      const { pdfToBlocks } = require('./pdf-import');
      let last = 0;
      const result = await pdfToBlocks(bytes, {
        maxPages: 1500,
        onProgress: (page, total) => {
          if (Date.now() - last < 150) return;
          last = Date.now();
          if (!event.sender.isDestroyed()) event.sender.send('qw-reader-progress', { page, total });
        }
      });
      return { ok: true, ...result };
    } catch (error) {
      return { ok: false, reason: ['no-text', 'encrypted', 'invalid'].includes(error.code) ? error.code : 'invalid' };
    }
  });

  ipcMain.handle('qw-reader-save', (_event, raw) => {
    try {
      return { ok: true, doc: readerStore.save(raw || {}, linkReferences) };
    } catch (error) {
      return { ok: false, reason: error.code === 'no-text' ? 'no-text' : 'invalid' };
    }
  });
  ipcMain.handle('qw-reader-list', () => readerStore.list());
  ipcMain.handle('qw-reader-get', (_event, id) => (readerId(id) ? readerStore.get(id) : null));
  ipcMain.handle('qw-reader-update', (_event, { id, ...partial } = {}) => (readerId(id) ? readerStore.update(id, partial) : null));
  ipcMain.handle('qw-reader-remove', (_event, id) => (readerId(id) ? readerStore.remove(id) : false));

  // Abrir um ficheiro Markdown (.md) ou de texto como documento do editor
  ipcMain.handle('qw-markdown-import', async (_event, { fallbackLanguage } = {}) => {
    const owner = getWindow()?.window;
    const { canceled, filePaths } = await dialog.showOpenDialog(owner, {
      properties: ['openFile'],
      filters: [{ name: 'Markdown', extensions: ['md', 'markdown', 'txt'] }]
    });
    if (canceled || !filePaths?.[0]) return { ok: false, reason: 'canceled' };
    try {
      const { markdownFileToHtml } = require('./markdown-import');
      const result = markdownFileToHtml(filePaths[0]);
      const doc = documents.save({
        title: result.title,
        html: result.html,
        language: guessLanguage(result.html, fallbackLanguage)
      });
      return { ok: true, id: doc.id, title: doc.title };
    } catch (error) {
      console.warn('[QW] Markdown:', error.message);
      return { ok: false, reason: ['too-big', 'empty', 'invalid'].includes(error.code) ? error.code : 'invalid' };
    }
  });

  // Comentário de um capítulo como documento do editor (para ouvir). Há um só documento
  // por capítulo: se já existir (mesmo editado pelo utilizador), abre-se esse.
  ipcMain.handle('qw-commentary-document', (_event, { bookId, chapter } = {}) => {
    const book = BOOK_BY_ID.get(bookId);
    const number = Number(chapter);
    const commentary = book && Number.isInteger(number) ? chapterCommentary(bookId, number, lang()) : null;
    if (!commentary) return { ok: false };
    // Um documento por capítulo e por língua (o português mantém a chave antiga)
    const docLang = commentary.language;
    const key = docLang === 'pt' ? `${bookId}:${number}` : `${bookId}:${number}:${docLang}`;
    const existing = documents.all().find((doc) => doc.sourceCommentary === key);
    if (existing) return { ok: true, id: existing.id, created: false };
    const { markdownToHtml } = require('./markdown-import');
    const verses = Object.keys(commentary.verses).map(Number).sort((a, b) => a - b);
    const markdown = [
      commentary.source,
      ...verses.map((verse) => `## ${book[docLang]} ${number}:${verse}\n\n${commentary.verses[verse]}`)
    ].filter(Boolean).join('\n\n');
    const doc = documents.save({
      title: I18n.t(docLang, 'qw.commentary.docTitle', { book: book[docLang], chapter: number }),
      // A citação das fontes no fim do parágrafo ("[Stefanovic, pp. 43–46.]") vê-se, mas a voz não a lê
      html: markdownToHtml(markdown).replace(/\s*(\[[^\]<]{3,200}\])<\/p>/g, ' <span class="cite">$1</span></p>'),
      language: docLang,
      sourceCommentary: key
    });
    return { ok: true, id: doc.id, created: true };
  });

  // Estudo do Comentário Positivo (Acervo Prof. Azenilto G. Brito) como documento do editor
  ipcMain.handle('qw-positive-commentary-document', (_event, { studyId } = {}) => {
    const study = typeof studyId === 'string' ? POSITIVE.studies?.[studyId] : null;
    if (!study) return { ok: false };
    const key = `positive:${study.id}`;
    const existing = documents.all().find((doc) => doc.sourceCommentary === key);
    if (existing) return { ok: true, id: existing.id, created: false };
    const { markdownToHtml } = require('./markdown-import');
    const markdown = [
      `# ${study.passage} — ${study.title}`,
      ...(study.sections || []).map((sec) => `## ${sec.heading}\n\n${sec.markdown}`),
      POSITIVE.credit ? `*${POSITIVE.credit}*` : ''
    ].filter(Boolean).join('\n\n');
    const doc = documents.save({
      title: `${study.passage} — ${study.title}`,
      html: markdownToHtml(markdown),
      language: POSITIVE.language || 'pt',
      sourceCommentary: key
    });
    return { ok: true, id: doc.id, created: true };
  });

  // ---------- partilha ----------
  const safeFileName = (name, fallback) => String(name || fallback).replace(/[\\/:*?"<>|]+/g, ' ').trim().slice(0, 80) || fallback;
  const pngFromDataUrl = (dataUrl) => {
    const match = /^data:image\/png;base64,([A-Za-z0-9+/=]+)$/.exec(String(dataUrl || ''));
    return match ? Buffer.from(match[1], 'base64') : null;
  };

  // Cartão do versículo (PNG desenhado no QuickWord) -> área de transferência
  ipcMain.handle('qw-share-copy-image', (_event, dataUrl) => {
    const png = pngFromDataUrl(dataUrl);
    if (!png) return { ok: false };
    clipboard.writeImage(nativeImage.createFromBuffer(png));
    return { ok: true };
  });

  ipcMain.handle('qw-share-save-image', async (event, { dataUrl, name }) => {
    const png = pngFromDataUrl(dataUrl);
    if (!png) return { ok: false };
    const owner = BrowserWindow.fromWebContents(event.sender);
    const { canceled, filePath } = await dialog.showSaveDialog(owner, {
      defaultPath: path.join(app.getPath('pictures'), `${safeFileName(name, 'QuickWord')}.png`),
      filters: [{ name: 'PNG', extensions: ['png'] }]
    });
    if (canceled || !filePath) return { ok: false, canceled: true };
    fs.writeFileSync(filePath, png);
    shell.showItemInFolder(filePath);
    return { ok: true, path: filePath };
  });

  // Grava o cartão em Imagens\QuickWord sem perguntar (para o Instagram) e mostra-o no Explorador
  ipcMain.handle('qw-share-save-auto', (_event, { dataUrl, name }) => {
    const png = pngFromDataUrl(dataUrl);
    if (!png) return { ok: false };
    const dir = path.join(app.getPath('pictures'), 'QuickWord');
    fs.mkdirSync(dir, { recursive: true });
    const base = safeFileName(name, 'QuickWord');
    let filePath = path.join(dir, `${base}.png`);
    for (let n = 2; fs.existsSync(filePath); n += 1) filePath = path.join(dir, `${base} (${n}).png`);
    fs.writeFileSync(filePath, png);
    shell.showItemInFolder(filePath);
    return { ok: true, path: filePath };
  });

  // Só abre destinos conhecidos; o endereço é montado aqui, não no renderer.
  // Facebook e Instagram não aceitam texto nem imagem por link: abre-se só o site.
  ipcMain.handle('qw-share-open', (_event, { target, text, subject }) => {
    const body = String(text || '').slice(0, 6000);
    let url = null;
    if (target === 'whatsapp' && body) url = `https://wa.me/?text=${encodeURIComponent(body)}`;
    if (target === 'email' && body) url = `mailto:?subject=${encodeURIComponent(String(subject || '').slice(0, 200))}&body=${encodeURIComponent(body)}`;
    if (target === 'x' && body) url = `https://x.com/intent/post?text=${encodeURIComponent(body.slice(0, 280))}`;
    if (target === 'facebook') url = 'https://www.facebook.com/';
    if (target === 'instagram') url = 'https://www.instagram.com/';
    if (!url) return { ok: false };
    shell.openExternal(url);
    return { ok: true };
  });

  // ---------- fundos dos cartões ----------
  // Embutidos: src/modules/quickword/share-backgrounds (o renderer carrega-os pelo caminho relativo).
  // Do utilizador: userData/share-backgrounds, reduzidos a 2400 px no lado maior.
  const BUILTIN_BG_DIR = path.join(__dirname, 'share-backgrounds');
  const userBgDir = () => path.join(app.getPath('userData'), 'share-backgrounds');
  const USER_BG_RE = /^[a-f0-9-]{36}\.jpg$/;
  const thumbOf = (image, width = 320) => image.resize({ width: Math.min(width, image.getSize().width), quality: 'good' }).toDataURL();

  function listUserBackgrounds() {
    const dir = userBgDir();
    if (!fs.existsSync(dir)) return [];
    return fs.readdirSync(dir)
      .filter((name) => USER_BG_RE.test(name))
      .map((name) => ({ name, time: fs.statSync(path.join(dir, name)).mtimeMs }))
      .sort((a, b) => b.time - a.time)
      .map(({ name }) => {
        const image = nativeImage.createFromPath(path.join(dir, name));
        return image.isEmpty() ? null : { id: `user:${name}`, thumb: thumbOf(image) };
      })
      .filter(Boolean);
  }

  ipcMain.handle('qw-share-bgs', () => {
    const builtin = fs.existsSync(BUILTIN_BG_DIR)
      ? fs.readdirSync(BUILTIN_BG_DIR).filter((name) => /\.(jpe?g|png|webp)$/i.test(name)).sort()
        .map((name) => ({ id: `builtin:${name}`, name: name.replace(/\.[^.]+$/, ''), src: `share-backgrounds/${name}` }))
      : [];
    return { builtin, user: listUserBackgrounds() };
  });

  ipcMain.handle('qw-share-bg-import', async (event) => {
    const owner = BrowserWindow.fromWebContents(event.sender);
    const { canceled, filePaths } = await dialog.showOpenDialog(owner, {
      properties: ['openFile'],
      filters: [{ name: 'Imagens', extensions: ['jpg', 'jpeg', 'png', 'webp', 'bmp', 'gif'] }]
    });
    if (canceled || !filePaths?.length) return { ok: false, canceled: true };
    let image = nativeImage.createFromPath(filePaths[0]);
    if (image.isEmpty()) return { ok: false, reason: 'invalid' };
    const { width, height } = image.getSize();
    const scale = Math.min(1, 2400 / Math.max(width, height));
    if (scale < 1) image = image.resize({ width: Math.round(width * scale), height: Math.round(height * scale), quality: 'best' });
    fs.mkdirSync(userBgDir(), { recursive: true });
    const name = `${require('crypto').randomUUID()}.jpg`;
    fs.writeFileSync(path.join(userBgDir(), name), image.toJPEG(90));
    return { ok: true, item: { id: `user:${name}`, thumb: thumbOf(image) } };
  });

  /** Imagem completa de um fundo do utilizador (data URL) */
  ipcMain.handle('qw-share-bg-get', (_event, id) => {
    const value = String(id || '');
    if (value.startsWith('builtin:')) {
      const builtin = value.slice(8);
      if (!/^[\w-]+\.(jpe?g|png|webp)$/i.test(builtin)) return null;
      const file = path.join(BUILTIN_BG_DIR, builtin);
      if (!fs.existsSync(file)) return null;
      const type = /\.png$/i.test(builtin) ? 'png' : /\.webp$/i.test(builtin) ? 'webp' : 'jpeg';
      return `data:image/${type};base64,${fs.readFileSync(file).toString('base64')}`;
    }
    const name = value.replace(/^user:/, '');
    if (!USER_BG_RE.test(name)) return null;
    const file = path.join(userBgDir(), name);
    if (!fs.existsSync(file)) return null;
    return `data:image/jpeg;base64,${fs.readFileSync(file).toString('base64')}`;
  });

  ipcMain.handle('qw-share-bg-delete', (_event, id) => {
    const name = String(id || '').replace(/^user:/, '');
    if (!USER_BG_RE.test(name)) return false;
    const file = path.join(userBgDir(), name);
    if (fs.existsSync(file)) fs.unlinkSync(file);
    return true;
  });

  // Estudos partilhados: um ficheiro .qwshare com um tema, sermão ou plano
  const SHARE_FORMAT = 'quickword-share';
  const SHARE_EXT = 'qwshare';
  const shareStores = { theme: themes, sermon: sermons, plan: plans };

  ipcMain.handle('qw-share-export', async (event, { kind, id }) => {
    const store = shareStores[kind];
    const item = store?.get(id);
    if (!item) return { ok: false };
    const { id: _id, createdAt, updatedAt, ...data } = item;
    if (kind === 'plan') data.done = [];
    const owner = BrowserWindow.fromWebContents(event.sender);
    const title = data.name || data.title || (kind === 'plan' && data.templateId && I18n.t(lang(), `qw.plan.tpl.${data.templateId}`)) || 'QuickWord';
    const { canceled, filePath } = await dialog.showSaveDialog(owner, {
      defaultPath: path.join(app.getPath('documents'), `${safeFileName(title, 'QuickWord')}.${SHARE_EXT}`),
      filters: [{ name: 'QuickWord', extensions: [SHARE_EXT] }]
    });
    if (canceled || !filePath) return { ok: false, canceled: true };
    const payload = { format: SHARE_FORMAT, version: 1, kind, exportedAt: new Date().toISOString(), data };
    fs.writeFileSync(filePath, JSON.stringify(payload, null, 2), 'utf8');
    shell.showItemInFolder(filePath);
    return { ok: true, path: filePath };
  });

  /** Lê um .qwshare e cria uma cópia nova (id novo; num plano, começa hoje e sem leituras feitas) */
  function importShareFile(filePath) {
    const stat = fs.statSync(filePath);
    if (stat.size > 5 * 1024 * 1024) return { ok: false, reason: 'tooLarge' };
    let payload;
    try {
      payload = JSON.parse(fs.readFileSync(filePath, 'utf8'));
    } catch {
      return { ok: false, reason: 'invalid' };
    }
    const store = shareStores[payload?.kind];
    if (payload?.format !== SHARE_FORMAT || !store || !payload.data || typeof payload.data !== 'object') {
      return { ok: false, reason: 'invalid' };
    }
    const { id: _id, createdAt, updatedAt, ...data } = payload.data;
    if (payload.kind === 'plan') {
      data.done = [];
      data.startDate = syncedStartDate(data.templateId, localToday()) || new Date().toISOString().slice(0, 10);
      if (!Array.isArray(data.days) || !data.days.length) return { ok: false, reason: 'invalid' };
    }
    const item = store.save(data);
    return { ok: true, kind: payload.kind, id: item.id, name: item.name || item.title || '' };
  }

  ipcMain.handle('qw-share-import', async (event, filePath) => {
    let file = typeof filePath === 'string' && filePath.toLowerCase().endsWith(`.${SHARE_EXT}`) ? filePath : null;
    if (!file) {
      const owner = BrowserWindow.fromWebContents(event.sender);
      const { canceled, filePaths } = await dialog.showOpenDialog(owner, {
        properties: ['openFile'],
        filters: [{ name: 'QuickWord', extensions: [SHARE_EXT] }]
      });
      if (canceled || !filePaths?.length) return { ok: false, canceled: true };
      file = filePaths[0];
    }
    try {
      return importShareFile(file);
    } catch (error) {
      console.error('[QW] Importação:', error.message);
      return { ok: false, reason: 'invalid' };
    }
  });

  // ---------- sincronização com o celular (src/modules/sync) ----------
  // Os dados do QuickWord no formato de src/shared/utils/sync-merge.js; os favoritos
  // ficam na configuração do QuickVerse e são tratados em main.js.
  const syncData = {
    collect: () => ({
      highlights: highlights.all(),
      userXrefs: userXrefs.all(),
      sermons: sermons.all(),
      themes: themes.all(),
      documents: documents.all(),
      plans: plans.all()
    }),
    apply(data) {
      highlights.replaceAll(data.highlights);
      userXrefs.replaceAll(data.userXrefs);
      sermons.replaceAll(data.sermons);
      themes.replaceAll(data.themes);
      documents.replaceAll(data.documents);
      plans.replaceAll(data.plans);
      const win = getWindow()?.window;
      if (win && !win.isDestroyed()) win.webContents.send('qw-sync-applied');
    }
  };

  return { resolveReferenceText, quickVerseTargets, addFromQuickVerse, syncData };
}

module.exports = { register, resolveReferenceText, loadSigns, chapterCommentary };
