// src/shared/utils/speech-text.js - Texto preparado para a leitura em voz alta
//
// Partilhado pelo app Android (core/speech.js e o leitor de documentos) e pelo leitor de
// documentos do QuickWord no desktop (<script>, window.QWSpeechText).
//   clean(text)                  sem marcas de formatação nem espaços a mais
//   splitSentences(text, max)    frases curtas (a voz responde mais depressa e dá para saltar)
//   spokenText(text, spans, o)   as referências ditas por extenso ("João, capítulo 14, versículos 27 a 29")
//   guessLanguage(text)          'pt' | 'es' | 'en', pelas palavras mais comuns

(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.QWSpeechText = api;
})(typeof self !== 'undefined' ? self : this, () => {
  /** Texto limpo para a voz: sem colchetes das palavras acrescentadas, sem espaços a mais */
  function clean(text) {
    return String(text || '')
      .replace(/!?\[([^\]]*)\]\([^)]*\)/g, '$1')
      .replace(/<\/?[a-z][^<>]*>/gi, ' ')
      .replace(/[[\]]/g, '')
      .replace(/[*_#`~|\\^<>{}¶•◦▪▫■□●○◆◇►▶➤→]+/g, ' ')
      .replace(/[-–—=+]{2,}/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
  }

  /** Divide em frases curtas (a voz responde mais depressa e dá para saltar) */
  function splitSentences(text, max = 300) {
    const source = clean(text);
    if (!source) return [];
    const sentences = source.match(/[^.!?;:…]+[.!?;:…]*["”»)]*\s*/g) || [source];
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
    return chunks.filter((c) => /[\p{L}\p{N}]/u.test(c));
  }

  const WORDS = {
    pt: { chapter: 'capítulo', verse: 'versículo', verses: 'versículos', to: 'a', and: 'e' },
    es: { chapter: 'capítulo', verse: 'versículo', verses: 'versículos', to: 'a', and: 'y' },
    en: { chapter: 'chapter', verse: 'verse', verses: 'verses', to: 'to', and: 'and' }
  };
  const DASH = /\s*[-–—]\s*/;

  /** "14:27-29, 31" -> "capítulo 14, versículos 27 a 29 e 31"; "2:13 – 3:17" -> "capítulo 2, versículo 13 a capítulo 3, versículo 17" */
  function spokenNumbers(numbers, w) {
    const cross = numbers.match(/^(\d{1,3})\s*[:.]\s*(\d{1,3})\s*[-–—]\s*(\d{1,3})\s*[:.]\s*(\d{1,3})\s*$/);
    if (cross) return `${w.chapter} ${cross[1]}, ${w.verse} ${cross[2]} ${w.to} ${w.chapter} ${cross[3]}, ${w.verse} ${cross[4]}`;
    const m = numbers.match(/^(\d{1,3})(?:\s*[:.]\s*(.+?))?\s*$/);
    if (!m) return numbers;
    if (!m[2]) return `${w.chapter} ${m[1]}`;
    const parts = m[2].split(/\s*,\s*/).filter(Boolean).map((part) => part.split(DASH).join(` ${w.to} `));
    const plural = parts.length > 1 || DASH.test(m[2]);
    const list = parts.length > 1 ? `${parts.slice(0, -1).join(', ')} ${w.and} ${parts[parts.length - 1]}` : parts[0];
    return `${w.chapter} ${m[1]}, ${plural ? w.verses : w.verse} ${list}`;
  }

  /**
   * O texto de um parágrafo como a voz o deve dizer: cada referência (spans [{ s, e, bookId }],
   * posições no texto) com o nome do livro por extenso e os números em palavras, porque a voz
   * lê "3:16" como horas e o hífen como "menos". bookName(bookId) dá o nome no idioma da voz.
   */
  function spokenText(text, spans, { bookName, language = 'pt' } = {}) {
    const w = WORDS[language] || WORDS.pt;
    const source = String(text || '');
    let out = '';
    let at = 0;
    [...(spans || [])].sort((a, b) => a.s - b.s).forEach((span) => {
      if (span.s < at || span.e <= span.s) return;
      const raw = source.slice(span.s, span.e);
      // Livro (pode começar por um número: "1 Reis") e depois capítulo:versículos
      const m = raw.match(/^(.*?)(\d{1,3}\s*[:.]\s*\d[\s\S]*|\d{1,3}\s*)$/);
      let spoken = raw;
      if (m) {
        // Abreviaturas ("Jo", "1 Rs", "Ap.") pelo nome inteiro; o nome já escrito por extenso fica
        const written = m[1].trim();
        const full = (bookName && span.bookId && bookName(span.bookId)) || written;
        const book = written ? `${!written.includes('.') && written.length >= full.length - 1 ? written : full}, ` : '';
        spoken = book + spokenNumbers(m[2], w);
      }
      out += source.slice(at, span.s) + spoken;
      at = span.e;
    });
    out += source.slice(at);
    // Intervalos que não são referências ("vv. 8-9"): "8 a 9"; datas (2026-11-24) ficam
    return out.replace(/\b\d+(?:\s?[-–]\s?\d+)+\b/g, (match) => {
      const numbers = match.split(/\s?[-–]\s?/);
      return numbers.length === 2 ? `${numbers[0]} ${w.to} ${numbers[1]}` : match;
    });
  }

  const COMMON = {
    pt: ['que', 'não', 'uma', 'com', 'para', 'os', 'do', 'da', 'em', 'é', 'ao', 'pelo', 'você', 'são', 'também', 'mas', 'seu', 'sua', 'deus'],
    es: ['que', 'no', 'una', 'con', 'para', 'los', 'del', 'la', 'en', 'es', 'el', 'por', 'usted', 'son', 'también', 'pero', 'su', 'dios', 'y'],
    en: ['the', 'and', 'of', 'to', 'is', 'that', 'in', 'it', 'you', 'for', 'with', 'not', 'are', 'his', 'god', 'be', 'this', 'was', 'he']
  };
  const COMMON_SETS = Object.fromEntries(Object.entries(COMMON).map(([k, list]) => [k, new Set(list)]));

  /** Idioma provável de um texto (para escolher a voz), ou fallback se não der para saber */
  function guessLanguage(text, fallback = 'pt') {
    const words = String(text || '').toLowerCase().match(/\p{L}+/gu) || [];
    const score = { pt: 0, es: 0, en: 0 };
    words.slice(0, 4000).forEach((word) => {
      Object.keys(score).forEach((lang) => { if (COMMON_SETS[lang].has(word)) score[lang] += 1; });
    });
    const best = Object.keys(score).sort((a, b) => score[b] - score[a])[0];
    return score[best] >= 5 ? best : fallback;
  }

  return { clean, splitSentences, spokenText, guessLanguage };
});
