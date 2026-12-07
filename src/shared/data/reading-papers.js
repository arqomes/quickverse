// src/shared/data/reading-papers.js - Cores da folha para ler (sem tela branca)
//
// As mesmas no editor e no leitor de documentos do QuickWord (desktop, window.QWReadingPapers)
// e no leitor de documentos do app Android (esbuild). [nome, fundo, cor do texto (opcional)]:
// as de leitura (sépia, cinza, escuras) cansam menos a vista do que o branco.

(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.QWReadingPapers = api;
})(typeof self !== 'undefined' ? self : this, () => {
  const PAPERS = [
    ['sepia', '#f1e7d0', '#4a3b2a'], ['cream', '#f8f1e1'], ['parchment', '#f1e4c8'], ['ivory', '#fdfcf9'],
    ['sage', '#e3ecdf', '#2f3a2c'], ['grey', '#e4e5e7', '#2a2b2e'], ['ice', '#e8f0f8'], ['rose', '#f8eaee'],
    ['dusk', '#3a342c', '#eadfcb'], ['graphite', '#2b2d31'], ['night', '#1b2330'], ['black', '#121212', '#cfcac2'],
    ['white', '#ffffff']
  ];

  // Nomes em português (o app Android; o desktop usa as traduções qw.settings.paper.*)
  const NAMES = {
    sepia: 'Sépia', cream: 'Creme', parchment: 'Pergaminho', ivory: 'Marfim', sage: 'Verde suave', grey: 'Cinza',
    ice: 'Azul gelo', rose: 'Rosa', dusk: 'Sépia escuro', graphite: 'Grafite', night: 'Noite', black: 'Preto suave', white: 'Branco'
  };

  /** Cor escura? (texto claro por cima) */
  function isDark(hex) {
    const n = parseInt(String(hex || '').replace('#', ''), 16);
    if (Number.isNaN(n)) return false;
    return (0.299 * ((n >> 16) & 255) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255)) < 110;
  }

  /** Cor do texto para uma folha */
  function inkFor(color) {
    const found = PAPERS.find(([, c]) => c === String(color || '').toLowerCase());
    return found?.[2] || (isDark(color) ? '#ece8e1' : '#1d1d1f');
  }

  return { PAPERS, NAMES, isDark, inkFor };
});
