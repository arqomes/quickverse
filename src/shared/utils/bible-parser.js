// src/shared/utils/bible-parser.js - Parser avançado de referências bíblicas

const BOOKS = require('../data/book-catalog');

const BOOK_NAMES_MAP = buildBookMap();
const SINGLE_CHAPTER_BOOKS = new Set([
  'Obadias',
  'Filemom',
  '2 João',
  '3 João',
  'Judas'
]);

function buildBookMap() {
  const map = {};

  BOOKS.forEach((book) => {
    [book.pt, book.en, book.es].forEach((name) => registerName(map, name, book.pt));
    (book.abbr || []).forEach((alias) => registerName(map, alias, book.pt));
  });

  return map;
}

function registerName(map, rawName, canonical) {
  if (!rawName) return;

  const processed = preprocessBookName(rawName);
  addKey(map, processed, canonical);

  const compact = processed.replace(/\s+/g, '');
  if (compact !== processed) {
    addKey(map, compact, canonical);
  }

  const ordinal = getOrdinalFromName(processed);
  if (ordinal) {
    const baseName = processed.replace(/^\d+\s*/, '');
    addKey(map, `${ordinal} ${baseName}`, canonical);
    addKey(map, `${ordinal}${baseName}`, canonical);

    const roman = numberToRoman(ordinal);
    // Formas romanas ("II Cor", "IICor"). As chaves perdem os espaços, por isso
    // com "I" e abreviaturas muito curtas colidem com nomes reais: "1sa" geraria
    // a chave "isa", que é Isaías e não 1 Samuel. "I Sa" com espaço continua a
    // funcionar, porque preprocessBookName converte-o em "1 sa" antes da pesquisa.
    const compactBase = baseName.replace(/\s+/g, '');
    if (roman && !(roman === 'I' && compactBase.length < 3)) {
      addKey(map, `${roman} ${baseName}`, canonical);
      addKey(map, `${roman}${baseName}`, canonical);
    }
  }
}

function addKey(map, value, canonical) {
  const key = normalizeKey(value);
  if (key && !map[key]) {
    map[key] = canonical;
  }
}

function normalizeBookName(name) {
  if (!name) return null;

  const processed = preprocessBookName(name);
  const key = normalizeKey(processed);

  if (key === 'jo') {
    const lower = name.toLowerCase();
    if (lower.includes('ó') && !lower.includes('ão')) {
      return 'Jó';
    }
    if (lower.includes('ão') || lower.includes('joao') || lower.includes('john') || lower.includes('juan')) {
      return 'João';
    }
    return 'João';
  }

  return BOOK_NAMES_MAP[key] || null;
}

function isSingleChapterBook(bookName) {
  return SINGLE_CHAPTER_BOOKS.has(bookName);
}

function preprocessBookName(name) {
  let processed = name.trim();
  processed = processed.replace(/\s+/g, ' ');

  processed = processed.replace(/^(primeira|primer|primera|first)\b/iu, '1 ');
  processed = processed.replace(/^(segunda|segundo|second)\b/iu, '2 ');
  processed = processed.replace(/^(terceira|terceiro|tercer|third)\b/iu, '3 ');

  processed = processed.replace(/^\s*(\d)(st|nd|rd|th)\b/iu, '$1 ');
  processed = processed.replace(/^\s*(\d)[ºª]?/iu, '$1 ');
  processed = processed.replace(/^\s*(\d)(?=[A-Za-z'])/u, '$1 ');

  // Numeral romano só quando separado do nome ("II Reis", "I. Cor").
  // Colado ("IICor") é resolvido pelas chaves registadas em registerName;
  // sem esta exigência, "Isa" (Isaías) era lido como "I sa" = 1 Samuel.
  processed = processed.replace(/^\s*(I{1,3})[\s.]+(?=[A-Za-z'])/i, (_, roman) => {
    const value = romanToNumber(roman.toUpperCase());
    return value ? `${value} ` : roman;
  });

  processed = processed.replace(/\s+/g, ' ').trim();
  return processed;
}

function normalizeKey(value) {
  if (!value) return '';
  return value
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]/g, '');
}

function parseReference(text) {
  if (!text || typeof text !== 'string') {
    return null;
  }

  const prepared = prepareInput(text);
  const match = prepared.match(/^(.+?)\s+(\d.*)$/);
  if (!match) {
    return null;
  }

  const bookCandidate = match[1].trim();
  const rest = match[2].trim();

  const normalizedBook = normalizeBookName(bookCandidate);
  if (!normalizedBook) {
    return null;
  }

  const parsed = parseChapterAndVerses(rest);
  if (!parsed) {
    return null;
  }

  let { chapter, segments } = parsed;

  if (isSingleChapterBook(normalizedBook) && segments.length === 0) {
    if (chapter === 1) {
      segments = [];
    } else {
      segments = [{ start: chapter, end: chapter }];
      chapter = 1;
    }
  }

  return {
    original: text.trim(),
    book: normalizedBook,
    bookOriginal: bookCandidate.trim(),
    chapter,
    segments,
    type: determineReferenceType(segments)
  };
}

function parseChapterAndVerses(section) {
  const sanitized = section
    .replace(/\s+/g, '')
    .replace(/[–—]/g, '-');

  if (!/^\d/.test(sanitized)) {
    return null;
  }

  const match = sanitized.match(/^(\d+)([:.,](.+))?$/);
  if (!match) {
    const chapterOnly = parseInt(sanitized, 10);
    return Number.isNaN(chapterOnly) ? null : { chapter: chapterOnly, segments: [] };
  }

  const chapter = parseInt(match[1], 10);
  if (Number.isNaN(chapter)) {
    return null;
  }

  const versePart = match[3];
  const segments = versePart ? parseSegmentsString(versePart) : [];
  return { chapter, segments };
}

function parseSegmentsString(text) {
  if (!text) return [];

  const cleaned = text.replace(/\s+/g, '');
  const rawParts = cleaned.split(/[,;]+/);
  const segments = [];

  rawParts.forEach((part) => {
    if (!part) return;
    const rangeMatch = part.match(/^(\d+)-(\d+)$/);
    if (rangeMatch) {
      const start = parseInt(rangeMatch[1], 10);
      const end = parseInt(rangeMatch[2], 10);
      if (!Number.isNaN(start) && !Number.isNaN(end) && end >= start) {
        segments.push({ start, end });
      }
      return;
    }

    const value = parseInt(part, 10);
    if (!Number.isNaN(value)) {
      segments.push({ start: value, end: value });
    }
  });

  return mergeSegments(segments);
}

function mergeSegments(segments) {
  const valid = segments
    .filter((segment) => segment.start > 0 && segment.end > 0)
    .sort((a, b) => a.start - b.start);

  const merged = [];
  valid.forEach((segment) => {
    const last = merged[merged.length - 1];
    if (!last) {
      merged.push({ ...segment });
      return;
    }

    if (segment.start <= last.end + 1) {
      last.end = Math.max(last.end, segment.end);
    } else {
      merged.push({ ...segment });
    }
  });

  return merged;
}

function determineReferenceType(segments) {
  if (!segments || segments.length === 0) {
    return 'chapter';
  }
  if (segments.length === 1 && segments[0].start === segments[0].end) {
    return 'verse';
  }
  if (segments.length === 1) {
    return 'range';
  }
  return 'multi';
}

function formatReference(parsed) {
  if (!parsed) return '';
  if (!parsed.segments || parsed.segments.length === 0) {
    return `${parsed.bookOriginal} ${parsed.chapter}`;
  }

  const verses = parsed.segments
    .map((segment) => (segment.start === segment.end ? `${segment.start}` : `${segment.start}-${segment.end}`))
    .join(',');

  return `${parsed.bookOriginal} ${parsed.chapter}:${verses}`;
}

function parseDetachedReference(text) {
  if (!text || typeof text !== 'string') {
    return null;
  }

  const prepared = text.trim().replace(/["'\u2019\u201c\u201d]/g, '-');
  const match = prepared.match(/^(\d+)(?:\s*[:.,]\s*(.+))?$/);
  if (!match) {
    return null;
  }

  const chapter = parseInt(match[1], 10);
  if (Number.isNaN(chapter)) {
    return null;
  }

  const versePart = match[2];
  const segments = versePart ? parseSegmentsString(versePart) : [];

  if (versePart && !segments.length) {
    return null;
  }

  return { chapter, segments };
}

function getOrdinalFromName(name) {
  const match = name.match(/^(\d+)/);
  return match ? parseInt(match[1], 10) : null;
}

function numberToRoman(number) {
  return { 1: 'I', 2: 'II', 3: 'III' }[number] || '';
}

function romanToNumber(roman) {
  return { I: 1, II: 2, III: 3 }[roman] || null;
}

function prepareInput(text) {
  return text
    .replace(/[–—]/g, '-')
    .replace(/([A-Za-zÀ-ÿ])(\d)/g, '$1 $2')
    .replace(/\s+/g, ' ')
    .trim();
}

module.exports = {
  normalizeBookName,
  parseReference,
  parseDetachedReference,
  formatReference,
  BOOK_NAMES_MAP,
  SINGLE_CHAPTER_BOOKS
};
