// src/database/queries.js - Queries SQL Organizadas

/**
 * Queries relacionadas a versículos
 */
const VERSES = {
  // Buscar versículo específico
  GET_VERSE: `
    SELECT texto FROM versiculos 
    WHERE livro LIKE ? AND capitulo = ? AND versiculo = ?
  `,
  
  // Buscar intervalo de versículos
  GET_VERSE_RANGE: `
    SELECT versiculo, texto FROM versiculos 
    WHERE livro LIKE ? AND capitulo = ? AND versiculo BETWEEN ? AND ?
    ORDER BY versiculo ASC
  `,
  
  // Buscar capítulo completo
  GET_CHAPTER: `
    SELECT versiculo, texto FROM versiculos 
    WHERE livro LIKE ? AND capitulo = ?
    ORDER BY versiculo ASC
  `,
  
  // Buscar todos os versículos de um livro
  GET_BOOK_VERSES: `
    SELECT capitulo, versiculo, texto FROM versiculos 
    WHERE livro LIKE ?
    ORDER BY capitulo ASC, versiculo ASC
  `
};

/**
 * Queries relacionadas a livros
 */
const BOOKS = {
  // Listar todos os livros
  GET_ALL_BOOKS: `
    SELECT DISTINCT livro FROM versiculos
    ORDER BY id ASC
  `,
  
  // Contar capítulos de um livro
  GET_CHAPTER_COUNT: `
    SELECT MAX(capitulo) as total FROM versiculos 
    WHERE livro LIKE ?
  `,
  
  // Contar versículos de um capítulo
  GET_VERSE_COUNT: `
    SELECT COUNT(*) as total FROM versiculos 
    WHERE livro LIKE ? AND capitulo = ?
  `,
  
  // Informações completas de um livro
  GET_BOOK_INFO: `
    SELECT 
      livro,
      MIN(capitulo) as primeiro_capitulo,
      MAX(capitulo) as ultimo_capitulo,
      COUNT(DISTINCT capitulo) as total_capitulos,
      COUNT(*) as total_versiculos
    FROM versiculos 
    WHERE livro LIKE ?
    GROUP BY livro
  `
};

/**
 * Queries de busca
 */
const SEARCH = {
  // Buscar por texto em toda a Bíblia
  SEARCH_ALL: `
    SELECT livro, capitulo, versiculo, texto FROM versiculos 
    WHERE texto LIKE ?
    ORDER BY livro, capitulo, versiculo
    LIMIT ?
  `,
  
  // Buscar por texto em um livro específico
  SEARCH_IN_BOOK: `
    SELECT livro, capitulo, versiculo, texto FROM versiculos 
    WHERE livro LIKE ? AND texto LIKE ?
    ORDER BY capitulo, versiculo
    LIMIT ?
  `,
  
  // Buscar por texto em um capítulo específico
  SEARCH_IN_CHAPTER: `
    SELECT versiculo, texto FROM versiculos 
    WHERE livro LIKE ? AND capitulo = ? AND texto LIKE ?
    ORDER BY versiculo
  `
};

/**
 * Queries de estatísticas
 */
const STATISTICS = {
  // Estatísticas gerais da Bíblia
  GET_GENERAL_STATS: `
    SELECT 
      COUNT(DISTINCT livro) as total_livros,
      COUNT(*) as total_versiculos,
      SUM(LENGTH(texto)) as total_caracteres
    FROM versiculos
  `,
  
  // Livro com mais capítulos
  GET_LONGEST_BOOK_BY_CHAPTERS: `
    SELECT livro, COUNT(DISTINCT capitulo) as total_capitulos
    FROM versiculos
    GROUP BY livro
    ORDER BY total_capitulos DESC
    LIMIT 1
  `,
  
  // Livro com mais versículos
  GET_LONGEST_BOOK_BY_VERSES: `
    SELECT livro, COUNT(*) as total_versiculos
    FROM versiculos
    GROUP BY livro
    ORDER BY total_versiculos DESC
    LIMIT 1
  `,
  
  // Capítulo mais longo
  GET_LONGEST_CHAPTER: `
    SELECT livro, capitulo, COUNT(*) as total_versiculos
    FROM versiculos
    GROUP BY livro, capitulo
    ORDER BY total_versiculos DESC
    LIMIT 1
  `
};

/**
 * Queries de navegação
 */
const NAVIGATION = {
  // Próximo capítulo
  GET_NEXT_CHAPTER: `
    SELECT DISTINCT livro, capitulo FROM versiculos
    WHERE (livro = ? AND capitulo > ?) OR livro > ?
    ORDER BY livro, capitulo
    LIMIT 1
  `,
  
  // Capítulo anterior
  GET_PREVIOUS_CHAPTER: `
    SELECT DISTINCT livro, capitulo FROM versiculos
    WHERE (livro = ? AND capitulo < ?) OR livro < ?
    ORDER BY livro DESC, capitulo DESC
    LIMIT 1
  `,
  
  // Listar capítulos de um livro
  GET_BOOK_CHAPTERS: `
    SELECT DISTINCT capitulo FROM versiculos
    WHERE livro LIKE ?
    ORDER BY capitulo ASC
  `
};

module.exports = {
  VERSES,
  BOOKS,
  SEARCH,
  STATISTICS,
  NAVIGATION
};