// src/shared/utils/ref-scan.js - Referências bíblicas dentro de um texto livre
//
// Acha "Jo 3:16", "Rm 8:28; 12:1-2", "2 Tessalonicenses 2:13 – 3:17", "1 Ts. 4:11, 12", etc.
// num artigo, PDF ou mensagem. create(parse) recebe o parser de cada lado (texto ->
// { bookId, chapter, verses, segments } ou null) e devolve:
//   findReferences(text) -> [{ ...parsed, text }] sem repetidas (a consulta de fora)
//   linkReferences(text) -> [{ text }, { text, ref }, ...] para mostrar com ligações
//
// Usado pelo app Android (esbuild) e pelo leitor de documentos do desktop (processo principal).

(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.QWRefScan = api;
})(typeof self !== 'undefined' ? self : this, () => {
  function create(parse) {
    /**
     * Percorre as referências de um texto, pela ordem, com a posição de cada uma (sem tirar repetidas).
     * onFound(parsed, raw, start, end): start/end são índices em `text` (o mesmo comprimento:
     * só os travessões viram hífenes antes de procurar). Uma referência sem livro a seguir a ";"
     * ("Rm 8:28; 12:1-2") continua o livro anterior e tem a sua própria posição.
     */
    function scan(text, onFound) {
      const source = String(text || '').replace(/[–—]/g, '-');
      const pattern = new RegExp(REFERENCE, 'g');
      // "16a", "16b-17a" -> só os números
      const clean = (verses) => verses.replace(/[a-c]/g, '').replace(/\s+/g, '');
      let match;
      while ((match = pattern.exec(source))) {
        const [whole, digit, roman, word, name, chapter, verses, more] = match;
        const ordinal = digit || (roman ? String(roman.length) : '') || (word ? ORDINAL_WORDS[word.toLowerCase().slice(0, 4)] : '');
        const book = `${ordinal ? `${ordinal} ` : ''}${name.replace(/\s+/g, ' ')}`;
        // Só o capítulo ("Salmos 23", "Sl 23", "3Jo 4"): não com palavras comuns de duas letras
        const chapterOnly = name.length >= 3 || ordinal || (/^[A-ZÀ-Ý]/.test(name) && !COMMON_WORDS.has(name.toLowerCase()));
        // "2:13 – 3:17" (de um capítulo ao seguinte): vale a partir do primeiro versículo
        const after = match.index + whole.length;
        const cross = !more && verses && /-\s*\d{1,3}$/.test(verses) ? /^\s*:\s*\d{1,3}(?!\d)/.exec(source.slice(after)) : null;
        const verseText = cross ? verses.replace(/\s*-\s*\d{1,3}$/, '') : verses;
        const rest = `${chapter}${verseText ? `:${clean(verseText)}` : ''}`;
        // "Atos dos Apóstolos 2:38": se o nome composto não for um livro, vale a primeira palavra
        const first = `${ordinal ? `${ordinal} ` : ''}${name.split(/\s+/)[0]}`;
        let used = book;
        let parsed = !verses && !chapterOnly ? null : parse(`${book} ${rest}`);
        if (!parsed && (verses || chapterOnly) && /\s/.test(name)) { used = first; parsed = parse(`${first} ${rest}`); }
        // Não era referência ("de 1 Coríntios", "capítulo 2 Mateus"): tentar de novo a partir do carácter seguinte
        if (!parsed) { pattern.lastIndex = match.index + 1; continue; }
        const moreText = more || '';
        const moreStart = match.index + whole.length - moreText.length;
        if (cross) {
          pattern.lastIndex = after + cross[0].length;
          onFound(parsed, `${book} ${chapter}:${verses.replace(/\s+/g, ' ')}${cross[0].replace(/\s+/g, '')}`, match.index, after + cross[0].length);
          continue;
        }
        onFound(parsed, `${book} ${chapter}${verses ? `:${verses.replace(/\s+/g, ' ')}` : ''}`, match.index, moreStart);
        // Continuações do mesmo livro: "; 12:1-2" ou ", 4:1"
        const part = new RegExp(`\\d{1,3}\\s*[:.]\\s*${VERSES}`, 'g');
        let next;
        while ((next = part.exec(moreText))) {
          onFound(parse(`${used} ${clean(next[0]).replace('.', ':')}`), `${used} ${next[0].replace(/\s+/g, ' ')}`, moreStart + next.index, moreStart + next.index + next[0].length);
        }
      }
    }

    /**
     * Todas as referências num texto livre (artigo, PDF, mensagem): "Leia Jo 3:16 e Rm 8:28; 12:1-2".
     * Uma referência sem livro a seguir a ";" ("12:1-2") continua o livro anterior.
     * Só o capítulo ("Salmos 23", "Sl 23") não conta com palavras comuns de duas letras
     * (evita "os 3 discípulos" = Oseias 3).
     * Devolve [{ bookId, chapter, verses, text }] sem repetidos.
     */
    function findReferences(text) {
      const source = String(text || '').replace(/\s+/g, ' ').replace(/[–—]/g, '-');
      const found = [];
      const seen = new Set();
      const add = (parsed, raw) => {
        if (!parsed) return;
        const key = `${parsed.bookId}|${parsed.chapter}|${parsed.verses.join(',')}`;
        if (seen.has(key)) return;
        seen.add(key);
        found.push({ ...parsed, text: raw.trim() });
      };
      scan(source, (parsed, raw) => add(parsed, raw));
      // Como no desktop (Ctrl+Alt+A): um texto curto que é só a referência vai inteiro ao parser,
      // para valer tudo o que ele aceita mesmo que a procura acima não o tenha apanhado
      if (!found.length && source.length <= 40) {
        const whole = source.trim().match(/^(.*?[A-Za-zÀ-ÿ]\.?)\s*\d[\d\s:.,;-]*$/);
        if (whole && !COMMON_WORDS.has(whole[1].toLowerCase())) add(parse(source.trim()), source);
      }
      return found;
    }

    /**
     * Um texto partido em pedaços para mostrar com ligações: [{ text }, { text, ref }, …],
     * onde ref = { bookId, chapter, verses, segments }. Juntando os `text` obtém-se o texto original.
     */
    function linkReferences(text) {
      const source = String(text || '');
      const parts = [];
      let cursor = 0;
      scan(source, (parsed, raw, start, end) => {
        if (!parsed || start < cursor) return;
        // Sem o espaço/pontuação que o padrão possa ter apanhado no fim
        const piece = source.slice(start, end).replace(/[\s,;.]+$/, '');
        if (!piece) return;
        if (start > cursor) parts.push({ text: source.slice(cursor, start) });
        parts.push({ text: piece, ref: parsed });
        cursor = start + piece.length;
      });
      if (cursor < source.length) parts.push({ text: source.slice(cursor) });
      return parts;
    }

    // --- Como uma referência aparece num texto livre ---
    // O número do livro pode vir colado ("2Co 13:13", "1Jo 1:9"), separado ("2 Co"), como ordinal
    // ("2ª Coríntios", "1º Reis"), em romano separado ("II Co"; colado, "IICo", é o próprio nome)
    // ou por extenso ("Segunda Coríntios"). Entre capítulo e versículo: ":", "." ou "," ("Jo 3,16").
    const L = 'A-Za-zÀ-ÿ';
    const NUMBER = `(?:([1-3])\\s*(?:[ºª°]|[ao](?=[\\s.]))?\\.?\\s*|(I{1,3})(?:\\s*\\.\\s*|\\s+)|((?:[Pp]rimeir|[Ss]egund|[Tt]erceir)[ao]|First|Second|Third)\\s+)`;
    const NAME = `([${L}]{2,}(?:\\s+(?:dos|das|de|da|do|of)\\s+[${L}]+)?)`;
    const VERSE = '\\d{1,3}(?!\\d)[a-c]?';
    // "16", "16-18", "16,18,20-22" — mas não o capítulo ("16, 4:1") nem o livro seguinte ("8, 2Tm 3:16")
    const VERSES = `${VERSE}(?:\\s*-\\s*${VERSE})?(?:\\s*,\\s*(?!\\d{1,3}\\s*:|\\d{1,3}\\.\\d|\\d\\s*[${L}]{2,}\\.?\\s*\\d)${VERSE}(?:\\s*-\\s*${VERSE})?)*`;
    const REFERENCE = `(?<![\\d${L}])${NUMBER}?${NAME}\\.?\\s*(\\d{1,3})(?!\\d)(?:(?:\\s*:\\s*|[.,])(${VERSES}))?((?:\\s*(?:;\\s*\\d{1,3}\\s*[:.]|,\\s*\\d{1,3}\\s*:)\\s*${VERSES})*)`;
    const ORDINAL_WORDS = { prim: '1', segu: '2', terc: '3', firs: '1', seco: '2', thir: '3' };
    // Abreviaturas de livros que também são palavras comuns: sozinhas com um número não contam
    const COMMON_WORDS = new Set(['os', 'na', 'no', 'se', 'as', 'ao', 'em', 'et']);

    return { findReferences, linkReferences };
  }

  return { create };
});
