// src/shared/utils/reference-service.js - Resolução de referências bíblicas

const BOOK_CATALOG = require('../data/book-catalog');
const BOOK_INDEX = new Map(BOOK_CATALOG.map(book => [book.pt, book]));

function formatReference(parsed) {
  if (!parsed) return '';
  if (!parsed.segments || parsed.segments.length === 0) {
    return `${parsed.bookOriginal} ${parsed.chapter}`;
  }

  const parts = parsed.segments.map((segment) => {
    if (segment.start === segment.end) {
      return `${segment.start}`;
    }
    return `${segment.start}-${segment.end}`;
  });

  return `${parsed.bookOriginal} ${parsed.chapter}:${parts.join(',')}`;
}

async function resolveReference(dbManager, parsed) {
  if (!parsed || !parsed.book || !parsed.chapter) {
    return { ok: false, reason: 'INVALID' };
  }

  const bookForms = getBookForms(parsed.book);

  for (const bookName of bookForms) {
    const attempt = await resolveForBook(dbManager, parsed, bookName);
    if (attempt.ok) {
      return attempt;
    }
  }

  return { ok: false, reason: 'NOT_FOUND' };
}

async function resolveForBook(dbManager, parsed, bookName) {
  if (!parsed.segments || parsed.segments.length === 0) {
    const chapterText = await fetchChapter(dbManager, bookName, parsed.chapter);
    if (!chapterText) {
      return { ok: false, reason: 'NOT_FOUND' };
    }
    return {
      ok: true,
      text: chapterText,
      reference: formatReference(parsed),
      isChapter: true
    };
  }

  if (parsed.segments.length === 1) {
    const [segment] = parsed.segments;
    if (segment.start === segment.end) {
      const verse = await fetchSingleVerse(dbManager, bookName, parsed.chapter, segment.start);
      if (!verse) {
        return { ok: false, reason: 'NOT_FOUND' };
      }
      return {
        ok: true,
        text: verse.texto,
        reference: formatReference(parsed),
        isChapter: false
      };
    }

    const rangeText = await fetchRange(dbManager, bookName, parsed.chapter, segment.start, segment.end);
    if (!rangeText) {
      return { ok: false, reason: 'NOT_FOUND' };
    }

    return {
      ok: true,
      text: rangeText,
      reference: formatReference(parsed),
      isChapter: false
    };
  }

  const portions = [];
  for (const segment of parsed.segments) {
    if (segment.start === segment.end) {
      const row = await fetchSingleVerse(dbManager, bookName, parsed.chapter, segment.start);
      if (row) {
        portions.push(formatVerseRow(row.versiculo, row.texto));
      }
    } else {
      const rows = await fetchRangeRows(dbManager, bookName, parsed.chapter, segment.start, segment.end);
      if (rows && rows.length) {
        rows.forEach((row) => portions.push(formatVerseRow(row.versiculo, row.texto)));
      }
    }
  }

  if (!portions.length) {
    return { ok: false, reason: 'NOT_FOUND' };
  }

  return {
    ok: true,
    text: portions.join('<br><br>'),
    reference: formatReference(parsed),
    isChapter: false
  };
}

function formatVerseRow(verse, text) {
  return `<b>${verse}</b>. ${text}`;
}

function fetchChapter(dbManager, book, chapter) {
  const query = `
    SELECT versiculo, texto 
    FROM versiculos 
    WHERE livro LIKE ? 
      AND capitulo = ?
    ORDER BY versiculo ASC
  `;
  const params = [`%${book}%`, chapter];

  return runAll(dbManager, query, params).then((rows) => {
    if (!rows || !rows.length) {
      return null;
    }
    return rows.map((row) => formatVerseRow(row.versiculo, row.texto)).join('<br><br>');
  });
}

function fetchSingleVerse(dbManager, book, chapter, verse) {
  const query = `
    SELECT versiculo, texto 
    FROM versiculos 
    WHERE livro LIKE ? 
      AND capitulo = ? 
      AND versiculo = ?
    LIMIT 1
  `;
  const params = [`%${book}%`, chapter, verse];
  return runGet(dbManager, query, params);
}

function fetchRange(dbManager, book, chapter, start, end) {
  return fetchRangeRows(dbManager, book, chapter, start, end).then((rows) => {
    if (!rows || !rows.length) {
      return null;
    }
    return rows.map((row) => formatVerseRow(row.versiculo, row.texto)).join('<br><br>');
  });
}

function fetchRangeRows(dbManager, book, chapter, start, end) {
  const query = `
    SELECT versiculo, texto 
    FROM versiculos 
    WHERE livro LIKE ? 
      AND capitulo = ? 
      AND versiculo BETWEEN ? AND ?
    ORDER BY versiculo ASC
  `;
  const params = [`%${book}%`, chapter, start, end];
  return runAll(dbManager, query, params);
}

function runGet(dbManager, query, params) {
  return new Promise((resolve) => {
    dbManager.db.get(query, params, (err, row) => {
      if (err) {
        console.error('[DATABASE] Erro na consulta:', err.message);
        resolve(null);
        return;
      }
      resolve(row || null);
    });
  });
}

function runAll(dbManager, query, params) {
  return new Promise((resolve) => {
    dbManager.db.all(query, params, (err, rows) => {
      if (err) {
        console.error('[DATABASE] Erro na consulta:', err.message);
        resolve(null);
        return;
      }
      resolve(rows || null);
    });
  });
}

function getBookForms(bookName) {
  const forms = new Set();
  if (bookName) {
    forms.add(bookName);
    forms.add(stripDiacritics(bookName));
  }

  const entry = BOOK_INDEX.get(bookName);
  if (entry) {
    (entry.db || []).forEach(name => {
      forms.add(name);
      forms.add(stripDiacritics(name));
    });
  }

  return Array.from(forms).filter(Boolean);
}

function stripDiacritics(value) {
  if (!value) return '';
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\s+/g, ' ');
}

module.exports = {
  resolveReference,
  formatReference
};
