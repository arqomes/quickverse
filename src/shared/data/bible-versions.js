// src/shared/data/bible-versions.js - Registo das versões bíblicas disponíveis
//
// Cada versão corresponde a um ficheiro SQLite em /database (desenvolvimento)
// ou em resources/bibles (aplicação instalada). As bases novas são geradas por
// scripts/build-bibles.py e já trazem a tabela "versiculos" com os nomes dos
// livros em português, igual ao catálogo da app.

const BIBLE_VERSIONS = [
  // ---------- Português ----------
  {
    id: 'KJA',
    file: 'KJA.sqlite',
    name: 'King James Atualizada',
    language: 'pt',
    scope: 'full',
    license: '© Abba Press / Sociedade Bíblica Ibero-Americana',
    attribution: 'King James Atualizada © Abba Press e Sociedade Bíblica Ibero-Americana.',
    requiresCompatibilityView: true
  },
  {
    id: 'BLP',
    file: 'BLP.sqlite',
    name: 'Bíblia Livre',
    language: 'pt',
    scope: 'full',
    license: 'CC BY 4.0',
    attribution: 'Bíblia Livre © 2018 Diego Santos, Mario Sérgio e Marco Teles. Licença Creative Commons Atribuição 4.0.'
  },
  {
    id: 'NBV',
    file: 'NBV.sqlite',
    name: 'Nova Bíblia Viva',
    language: 'pt',
    scope: 'full',
    license: 'CC BY-SA 4.0',
    attribution: 'Biblica® Open Nova Bíblia Viva © 2007, 2010 Biblica, Inc. Licença Creative Commons Atribuição-CompartilhaIgual 4.0.'
  },
  {
    id: 'ALM1911',
    file: 'ALM1911.sqlite',
    name: 'Almeida 1911',
    language: 'pt',
    scope: 'full',
    license: 'Domínio público',
    attribution: 'Bíblia Sagrada, tradução de João Ferreira de Almeida (reimpressão de 1911). Domínio público.'
  },
  {
    id: 'ALMATU',
    file: 'ALM1911-ortografia.sqlite',
    name: 'Almeida 1911 (ortografia atual)',
    language: 'pt',
    scope: 'full',
    license: 'Domínio público (módulo GPL)',
    attribution: 'Bíblia Sagrada, tradução de João Ferreira de Almeida (reimpressão de 1911), com ortografia atualizada. Só a grafia foi modernizada; palavras, ordem e tradução são as da edição de 1911. Domínio público.'
  },
  {
    id: 'BLT',
    file: 'BLT.sqlite',
    name: 'Bíblia Livre Para Todos',
    language: 'pt',
    scope: 'nt',
    license: 'CC BY-SA 4.0',
    attribution: 'Bíblia Livre Para Todos © 2022 Free Bible Ministry, Inc. Licença Creative Commons Atribuição-CompartilhaIgual 4.0.'
  },
  // ---------- English ----------
  {
    id: 'KJV',
    file: 'KJV.sqlite',
    name: 'King James Version',
    language: 'en',
    scope: 'full',
    license: 'Public Domain',
    attribution: 'King James Version (1769). Public domain outside the United Kingdom.'
  },
  {
    id: 'WEB',
    file: 'WEB.sqlite',
    name: 'World English Bible',
    language: 'en',
    scope: 'full',
    license: 'Public Domain',
    attribution: 'World English Bible. Public domain. "World English Bible" is a trademark of eBible.org.'
  },
  {
    id: 'BSB',
    file: 'BSB.sqlite',
    name: 'Berean Standard Bible',
    language: 'en',
    scope: 'full',
    license: 'Public Domain',
    attribution: 'Berean Standard Bible. Dedicated to the public domain.'
  },
  // ---------- Español ----------
  {
    id: 'RV1909',
    file: 'RV1909.sqlite',
    name: 'Reina-Valera 1909',
    language: 'es',
    scope: 'full',
    license: 'Dominio público',
    attribution: 'Reina-Valera 1909. Dominio público.'
  },
  {
    id: 'VBL',
    file: 'VBL.sqlite',
    name: 'Versión Biblia Libre',
    language: 'es',
    scope: 'full',
    license: 'CC BY-SA 4.0',
    attribution: 'Versión Biblia Libre © 2018-2020 Free Bible Ministry, Inc. Licencia Creative Commons Atribución-CompartirIgual 4.0.'
  }
];

const DEFAULT_VERSION_BY_LANGUAGE = {
  pt: 'KJA',
  en: 'KJV',
  es: 'RV1909'
};

const VERSIONS_BY_ID = new Map(BIBLE_VERSIONS.map((version) => [version.id, version]));

function getVersion(id) {
  return VERSIONS_BY_ID.get(id) || null;
}

function isValidVersion(id) {
  return VERSIONS_BY_ID.has(id);
}

function getDefaultVersion(language) {
  return DEFAULT_VERSION_BY_LANGUAGE[language] || DEFAULT_VERSION_BY_LANGUAGE.pt;
}

module.exports = {
  BIBLE_VERSIONS,
  DEFAULT_VERSION_BY_LANGUAGE,
  getVersion,
  isValidVersion,
  getDefaultVersion
};
