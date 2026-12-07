// src/shared/data/book-catalog.js - Catálogo consolidado de livros bíblicos

const RAW_BOOKS = [
  { testament: 'AT', pt: 'Gênesis', en: 'Genesis', es: 'Génesis', abbr: ['gn', 'gen', 'ge'] },
  { testament: 'AT', pt: 'Êxodo', en: 'Exodus', es: 'Éxodo', abbr: ['ex', 'exo', 'exd'] },
  { testament: 'AT', pt: 'Levítico', en: 'Leviticus', es: 'Levítico', abbr: ['lv', 'lev'] },
  { testament: 'AT', pt: 'Números', en: 'Numbers', es: 'Números', abbr: ['nm', 'num'] },
  { testament: 'AT', pt: 'Deuteronômio', en: 'Deuteronomy', es: 'Deuteronomio', abbr: ['dt', 'deut', 'dtm'] },
  { testament: 'AT', pt: 'Josué', en: 'Joshua', es: 'Josué', abbr: ['js', 'jos', 'jsh'] },
  { testament: 'AT', pt: 'Juízes', en: 'Judges', es: 'Jueces', abbr: ['jz', 'jdg'] },
  { testament: 'AT', pt: 'Rute', en: 'Ruth', es: 'Rut', abbr: ['rt', 'rut'] },
  { testament: 'AT', pt: '1 Samuel', en: '1 Samuel', es: '1 Samuel', abbr: ['1sm', '1sam', '1sa'] },
  { testament: 'AT', pt: '2 Samuel', en: '2 Samuel', es: '2 Samuel', abbr: ['2sm', '2sam', '2sa'] },
  { testament: 'AT', pt: '1 Reis', en: '1 Kings', es: '1 Reyes', abbr: ['1rs', '1rei', '1ki'] },
  { testament: 'AT', pt: '2 Reis', en: '2 Kings', es: '2 Reyes', abbr: ['2rs', '2rei', '2ki'] },
  { testament: 'AT', pt: '1 Crônicas', en: '1 Chronicles', es: '1 Crónicas', abbr: ['1cr', '1cro', '1ch'] },
  { testament: 'AT', pt: '2 Crônicas', en: '2 Chronicles', es: '2 Crónicas', abbr: ['2cr', '2cro', '2ch'] },
  { testament: 'AT', pt: 'Esdras', en: 'Ezra', es: 'Esdras', abbr: ['ed', 'esd'] },
  { testament: 'AT', pt: 'Neemias', en: 'Nehemiah', es: 'Nehemías', abbr: ['ne', 'nee', 'neh'] },
  { testament: 'AT', pt: 'Ester', en: 'Esther', es: 'Ester', abbr: ['et', 'est'] },
  { testament: 'AT', pt: 'Jó', en: 'Job', es: 'Job', abbr: ['jó', 'jo', 'job'] },
  { testament: 'AT', pt: 'Salmos', en: 'Psalms', es: 'Salmos', abbr: ['sl', 'sal', 'ps', 'pss', 'salmo', 'psalm', 'psalmo'] },
  { testament: 'AT', pt: 'Provérbios', en: 'Proverbs', es: 'Proverbios', abbr: ['pv', 'prov', 'prv'] },
  { testament: 'AT', pt: 'Eclesiastes', en: 'Ecclesiastes', es: 'Eclesiastés', abbr: ['ec', 'ecl', 'ecc'] },
  { testament: 'AT', pt: 'Cânticos', en: 'Song of Songs', es: 'Cantar de los Cantares', abbr: ['ct', 'cantares', 'cant'], db: ['Cantares', 'Cântico dos Cânticos', 'Cantico dos Canticos'] },
  { testament: 'AT', pt: 'Isaías', en: 'Isaiah', es: 'Isaías', abbr: ['is', 'isa'] },
  { testament: 'AT', pt: 'Jeremias', en: 'Jeremiah', es: 'Jeremías', abbr: ['jr', 'jer'] },
  { testament: 'AT', pt: 'Lamentações', en: 'Lamentations', es: 'Lamentaciones', abbr: ['lm', 'lamentacoes', 'lamentaciones'] },
  { testament: 'AT', pt: 'Ezequiel', en: 'Ezekiel', es: 'Ezequiel', abbr: ['ez', 'eze', 'ezk'] },
  { testament: 'AT', pt: 'Daniel', en: 'Daniel', es: 'Daniel', abbr: ['dn', 'dan'] },
  { testament: 'AT', pt: 'Oséias', en: 'Hosea', es: 'Oseas', abbr: ['os', 'ose', 'hos'] },
  { testament: 'AT', pt: 'Joel', en: 'Joel', es: 'Joel', abbr: ['jl', 'joe'] },
  { testament: 'AT', pt: 'Amós', en: 'Amos', es: 'Amós', abbr: ['am', 'amo'] },
  { testament: 'AT', pt: 'Obadias', en: 'Obadiah', es: 'Abdías', abbr: ['ob', 'abd', 'oba'] },
  { testament: 'AT', pt: 'Jonas', en: 'Jonah', es: 'Jonás', abbr: ['jn', 'jon'] },
  { testament: 'AT', pt: 'Miquéias', en: 'Micah', es: 'Miqueas', abbr: ['mq', 'mic'] },
  { testament: 'AT', pt: 'Naum', en: 'Nahum', es: 'Nahúm', abbr: ['na', 'nah'] },
  { testament: 'AT', pt: 'Habacuque', en: 'Habakkuk', es: 'Habacuc', abbr: ['hc', 'hab'] },
  { testament: 'AT', pt: 'Sofonias', en: 'Zephaniah', es: 'Sofonías', abbr: ['sf', 'zep'] },
  { testament: 'AT', pt: 'Ageu', en: 'Haggai', es: 'Hageo', abbr: ['ag', 'hag'] },
  { testament: 'AT', pt: 'Zacarias', en: 'Zechariah', es: 'Zacarías', abbr: ['zc', 'zac', 'zech'] },
  { testament: 'AT', pt: 'Malaquias', en: 'Malachi', es: 'Malaquías', abbr: ['ml', 'mal'] },
  { testament: 'NT', pt: 'Mateus', en: 'Matthew', es: 'Mateo', abbr: ['mt', 'mat', 'matt'] },
  { testament: 'NT', pt: 'Marcos', en: 'Mark', es: 'Marcos', abbr: ['mc', 'mar', 'mk'] },
  { testament: 'NT', pt: 'Lucas', en: 'Luke', es: 'Lucas', abbr: ['lc', 'luc', 'lk'] },
  { testament: 'NT', pt: 'João', en: 'John', es: 'Juan', abbr: ['jo', 'john'] },
  { testament: 'NT', pt: 'Atos', en: 'Acts', es: 'Hechos', abbr: ['atos', 'at', 'act', 'actos'] },
  { testament: 'NT', pt: 'Romanos', en: 'Romans', es: 'Romanos', abbr: ['rm', 'rom'] },
  { testament: 'NT', pt: '1 Coríntios', en: '1 Corinthians', es: '1 Corintios', abbr: ['1co', '1cor'] },
  { testament: 'NT', pt: '2 Coríntios', en: '2 Corinthians', es: '2 Corintios', abbr: ['2co', '2cor'] },
  { testament: 'NT', pt: 'Gálatas', en: 'Galatians', es: 'Gálatas', abbr: ['gl', 'gal'] },
  { testament: 'NT', pt: 'Efésios', en: 'Ephesians', es: 'Efesios', abbr: ['ef', 'efe', 'eph'] },
  { testament: 'NT', pt: 'Filipenses', en: 'Philippians', es: 'Filipenses', abbr: ['fp', 'fl', 'phi'] },
  { testament: 'NT', pt: 'Colossenses', en: 'Colossians', es: 'Colosenses', abbr: ['cl', 'col'] },
  { testament: 'NT', pt: '1 Tessalonicenses', en: '1 Thessalonians', es: '1 Tesalonicenses', abbr: ['1ts', '1te', '1th'] },
  { testament: 'NT', pt: '2 Tessalonicenses', en: '2 Thessalonians', es: '2 Tesalonicenses', abbr: ['2ts', '2te', '2th'] },
  { testament: 'NT', pt: '1 Timóteo', en: '1 Timothy', es: '1 Timoteo', abbr: ['1tm', '1ti', '1tim'] },
  { testament: 'NT', pt: '2 Timóteo', en: '2 Timothy', es: '2 Timoteo', abbr: ['2tm', '2ti', '2tim'] },
  { testament: 'NT', pt: 'Tito', en: 'Titus', es: 'Tito', abbr: ['tt', 'tit'] },
  { testament: 'NT', pt: 'Filemom', en: 'Philemon', es: 'Filemón', abbr: ['fm', 'flm', 'phm'] },
  { testament: 'NT', pt: 'Hebreus', en: 'Hebrews', es: 'Hebreos', abbr: ['hb', 'heb'] },
  { testament: 'NT', pt: 'Tiago', en: 'James', es: 'Santiago', abbr: ['tg', 'tia', 'jam'] },
  { testament: 'NT', pt: '1 Pedro', en: '1 Peter', es: '1 Pedro', abbr: ['1pe', '1ped', '1pt'] },
  { testament: 'NT', pt: '2 Pedro', en: '2 Peter', es: '2 Pedro', abbr: ['2pe', '2ped', '2pt'] },
  { testament: 'NT', pt: '1 João', en: '1 John', es: '1 Juan', abbr: ['1jo', '1john'] },
  { testament: 'NT', pt: '2 João', en: '2 John', es: '2 Juan', abbr: ['2jo', '2john'] },
  { testament: 'NT', pt: '3 João', en: '3 John', es: '3 Juan', abbr: ['3jo', '3john'] },
  { testament: 'NT', pt: 'Judas', en: 'Jude', es: 'Judas', abbr: ['jd', 'jud'] },
  { testament: 'NT', pt: 'Apocalipse', en: 'Revelation', es: 'Apocalipsis', abbr: ['ap', 'apo', 'apoc', 'rev'] }
];

// Abreviaturas usuais em textos ingleses e espanhóis. Só entram as que não
// colidem com abreviaturas portuguesas já existentes (ex.: "Jn" continua a ser
// Jonas, como na convenção portuguesa).
const EXTRA_ABBR = {
  'Gênesis': ['gn', 'gén'],
  'Êxodo': ['éx', 'exod'],
  'Deuteronômio': ['dt'],
  'Josué': ['josh'],
  'Juízes': ['judg', 'jue', 'jc'],
  'Rute': ['rth'],
  '1 Samuel': ['1s'],
  '2 Samuel': ['2s'],
  '1 Reis': ['1kgs', '1re', '1r'],
  '2 Reis': ['2kgs', '2re', '2r'],
  '1 Crônicas': ['1chr', '1chron'],
  '2 Crônicas': ['2chr', '2chron'],
  'Esdras': ['esd'],
  'Neemias': ['neh'],
  'Ester': ['esth'],
  'Salmos': ['psa', 'sl', 'pslm'],
  'Provérbios': ['pr', 'prov'],
  'Eclesiastes': ['eccl', 'eccles', 'qoh'],
  'Cânticos': ['song', 'sos', 'cnt', 'cant'],
  'Isaías': ['isa'],
  'Jeremias': ['jer'],
  'Lamentações': ['lam'],
  'Ezequiel': ['ezek', 'ezq'],
  'Oséias': ['hos'],
  'Obadias': ['obad'],
  'Miquéias': ['mic', 'miq'],
  'Naum': ['nah'],
  'Habacuque': ['hab'],
  'Sofonias': ['zeph', 'sof'],
  'Ageu': ['hag', 'hg'],
  'Zacarias': ['zech', 'zac'],
  'Malaquias': ['mal'],
  'Mateus': ['matt', 'mt'],
  'Marcos': ['mk', 'mr', 'mrk'],
  'Lucas': ['lk', 'luk'],
  'João': ['jhn'],
  'Atos': ['hch', 'hech'],
  'Romanos': ['ro'],
  '1 Coríntios': ['1cor'],
  '2 Coríntios': ['2cor'],
  'Efésios': ['eph', 'ephes'],
  'Filipenses': ['phil', 'php', 'flp'],
  'Colossenses': ['col'],
  '1 Tessalonicenses': ['1thess', '1thes', '1tes'],
  '2 Tessalonicenses': ['2thess', '2thes', '2tes'],
  'Filemom': ['philem', 'flm'],
  'Tiago': ['jas', 'stg', 'sant'],
  '1 Pedro': ['1pet', '1p'],
  '2 Pedro': ['2pet', '2p'],
  '1 João': ['1jn', '1jhn'],
  '2 João': ['2jn', '2jhn'],
  '3 João': ['3jn', '3jhn'],
  'Judas': ['jude'],
  'Apocalipse': ['rv']
};

function slugify(value) {
  return value
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\s+/g, '-')
    .replace(/[^a-z0-9-]/g, '');
}

function normalizeToken(value) {
  if (!value) return '';
  return value
    .toString()
    .toLowerCase()
    .replace(/\s+/g, '')
    .replace(/[^a-z0-9]/g, '');
}

function stripDiacritics(value) {
  return normalizeToken(value.normalize('NFD').replace(/[\u0300-\u036f]/g, ''));
}

function buildSearchTokens(book) {
  const tokens = new Set();
  [book.pt, book.en, book.es].forEach((name) => {
    if (!name) return;
    tokens.add(normalizeToken(name));
    tokens.add(stripDiacritics(name));
  });
  (book.abbr || []).forEach((alias) => tokens.add(normalizeToken(alias)));
  return Array.from(tokens).filter(Boolean);
}

const BOOK_CATALOG = RAW_BOOKS.map((book, index) => ({
  ...book,
  id: slugify(book.pt),
  order: index + 1,
  abbr: [...new Set([...(book.abbr || []), ...(EXTRA_ABBR[book.pt] || [])])],
  search: buildSearchTokens(book)
}));

module.exports = BOOK_CATALOG;
