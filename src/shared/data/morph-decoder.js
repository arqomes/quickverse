// src/shared/data/morph-decoder.js - Lê os códigos de morfologia do STEPBible
//
// Grego: códigos Robinson (ex.: "V-AAI-3S", "N-NSF", "V-PAP-NSM")
// Hebraico/aramaico: códigos OpenScriptures (ex.: "HVqp3ms", "HNcfsa", "ATd")

const L = {
  // classes de palavras
  noun: ['substantivo', 'noun', 'sustantivo'],
  properNoun: ['nome próprio', 'proper noun', 'nombre propio'],
  verb: ['verbo', 'verb', 'verbo'],
  adjective: ['adjetivo', 'adjective', 'adjetivo'],
  article: ['artigo', 'article', 'artículo'],
  pronoun: ['pronome', 'pronoun', 'pronombre'],
  personalPronoun: ['pronome pessoal', 'personal pronoun', 'pronombre personal'],
  relativePronoun: ['pronome relativo', 'relative pronoun', 'pronombre relativo'],
  reciprocalPronoun: ['pronome recíproco', 'reciprocal pronoun', 'pronombre recíproco'],
  demonstrativePronoun: ['pronome demonstrativo', 'demonstrative pronoun', 'pronombre demostrativo'],
  correlativePronoun: ['pronome correlativo', 'correlative pronoun', 'pronombre correlativo'],
  interrogativePronoun: ['pronome interrogativo', 'interrogative pronoun', 'pronombre interrogativo'],
  indefinitePronoun: ['pronome indefinido', 'indefinite pronoun', 'pronombre indefinido'],
  reflexivePronoun: ['pronome reflexivo', 'reflexive pronoun', 'pronombre reflexivo'],
  possessivePronoun: ['pronome possessivo', 'possessive pronoun', 'pronombre posesivo'],
  adverb: ['advérbio', 'adverb', 'adverbio'],
  conjunction: ['conjunção', 'conjunction', 'conjunción'],
  conditional: ['partícula condicional', 'conditional particle', 'partícula condicional'],
  particle: ['partícula', 'particle', 'partícula'],
  preposition: ['preposição', 'preposition', 'preposición'],
  interjection: ['interjeição', 'interjection', 'interjección'],
  hebrewWord: ['palavra hebraica', 'Hebrew word', 'palabra hebrea'],
  aramaicWord: ['palavra aramaica', 'Aramaic word', 'palabra aramea'],
  number: ['numeral', 'numeral', 'numeral'],
  suffix: ['sufixo', 'suffix', 'sufijo'],
  pronominalSuffix: ['sufixo pronominal', 'pronominal suffix', 'sufijo pronominal'],
  directionalHe: ['he direcional', 'directional he', 'he direccional'],
  paragogic: ['sufixo paragógico', 'paragogic suffix', 'sufijo paragógico'],
  definiteArticle: ['artigo definido', 'definite article', 'artículo definido'],
  objectMarker: ['marcador de objeto direto', 'direct object marker', 'marcador de objeto directo'],
  negative: ['negação', 'negative', 'negación'],
  interrogative: ['interrogativo', 'interrogative', 'interrogativo'],
  affirmation: ['afirmação', 'affirmation', 'afirmación'],
  exhortation: ['exortação', 'exhortation', 'exhortación'],
  relative: ['relativo', 'relative', 'relativo'],
  demonstrative: ['demonstrativo', 'demonstrative', 'demostrativo'],
  gentilic: ['gentílico', 'gentilic', 'gentilicio'],
  cardinal: ['número cardinal', 'cardinal number', 'número cardinal'],
  ordinal: ['número ordinal', 'ordinal number', 'número ordinal'],

  // línguas
  hebrew: ['hebraico', 'Hebrew', 'hebreo'],
  aramaic: ['aramaico', 'Aramaic', 'arameo'],

  // casos
  nominative: ['nominativo', 'nominative', 'nominativo'],
  genitive: ['genitivo', 'genitive', 'genitivo'],
  dative: ['dativo', 'dative', 'dativo'],
  accusative: ['acusativo', 'accusative', 'acusativo'],
  vocative: ['vocativo', 'vocative', 'vocativo'],

  // número e género
  singular: ['singular', 'singular', 'singular'],
  plural: ['plural', 'plural', 'plural'],
  dual: ['dual', 'dual', 'dual'],
  masculine: ['masculino', 'masculine', 'masculino'],
  feminine: ['feminino', 'feminine', 'femenino'],
  neuter: ['neutro', 'neuter', 'neutro'],
  common: ['comum', 'common', 'común'],
  both: ['masculino/feminino', 'masculine/feminine', 'masculino/femenino'],

  // pessoa
  p1: ['1.ª pessoa', '1st person', '1.ª persona'],
  p2: ['2.ª pessoa', '2nd person', '2.ª persona'],
  p3: ['3.ª pessoa', '3rd person', '3.ª persona'],

  // estado (hebraico)
  absolute: ['estado absoluto', 'absolute state', 'estado absoluto'],
  construct: ['estado construto', 'construct state', 'estado constructo'],
  determined: ['estado determinado', 'determined state', 'estado determinado'],

  // tempos gregos
  present: ['presente', 'present', 'presente'],
  imperfect: ['imperfeito', 'imperfect', 'imperfecto'],
  future: ['futuro', 'future', 'futuro'],
  aorist: ['aoristo', 'aorist', 'aoristo'],
  secondAorist: ['aoristo segundo', 'second aorist', 'aoristo segundo'],
  perfect: ['perfeito', 'perfect', 'perfecto'],
  pluperfect: ['mais-que-perfeito', 'pluperfect', 'pluscuamperfecto'],
  secondFuture: ['futuro segundo', 'second future', 'futuro segundo'],
  secondPerfect: ['perfeito segundo', 'second perfect', 'perfecto segundo'],

  // vozes gregas
  active: ['ativa', 'active', 'activa'],
  middle: ['média', 'middle', 'media'],
  passive: ['passiva', 'passive', 'pasiva'],
  middlePassive: ['média/passiva', 'middle/passive', 'media/pasiva'],
  middleDeponent: ['média depoente', 'middle deponent', 'media deponente'],
  passiveDeponent: ['passiva depoente', 'passive deponent', 'pasiva deponente'],
  middlePassiveDeponent: ['média/passiva depoente', 'middle/passive deponent', 'media/pasiva deponente'],

  // modos
  indicative: ['indicativo', 'indicative', 'indicativo'],
  subjunctive: ['subjuntivo', 'subjunctive', 'subjuntivo'],
  optative: ['optativo', 'optative', 'optativo'],
  imperative: ['imperativo', 'imperative', 'imperativo'],
  infinitive: ['infinitivo', 'infinitive', 'infinitivo'],
  participle: ['particípio', 'participle', 'participio'],

  // conjugações hebraicas
  hPerfect: ['perfeito (qatal)', 'perfect (qatal)', 'perfecto (qatal)'],
  hSeqPerfect: ['perfeito consecutivo (weqatal)', 'sequential perfect (weqatal)', 'perfecto consecutivo (weqatal)'],
  hImperfect: ['imperfeito (yiqtol)', 'imperfect (yiqtol)', 'imperfecto (yiqtol)'],
  hSeqImperfect: ['imperfeito consecutivo (wayyiqtol)', 'sequential imperfect (wayyiqtol)', 'imperfecto consecutivo (wayyiqtol)'],
  cohortative: ['coortativo', 'cohortative', 'cohortativo'],
  jussive: ['jussivo', 'jussive', 'yusivo'],
  activeParticiple: ['particípio ativo', 'active participle', 'participio activo'],
  passiveParticiple: ['particípio passivo', 'passive participle', 'participio pasivo'],
  infAbsolute: ['infinitivo absoluto', 'infinitive absolute', 'infinitivo absoluto'],
  infConstruct: ['infinitivo construto', 'infinitive construct', 'infinitivo constructo'],

  // outros
  title: ['título', 'title', 'título'],
  personName: ['nome de pessoa', 'person name', 'nombre de persona'],
  placeName: ['nome de lugar', 'place name', 'nombre de lugar'],
  indeclinable: ['indeclinável', 'indeclinable', 'indeclinable'],
  comparative: ['comparativo', 'comparative', 'comparativo'],
  superlative: ['superlativo', 'superlative', 'superlativo'],
  contracted: ['forma contraída', 'contracted form', 'forma contraída'],
  stem: ['tronco', 'stem', 'tronco']
};

const LANG_INDEX = { pt: 0, en: 1, es: 2 };

function label(key, lang) {
  const entry = L[key];
  return entry ? entry[LANG_INDEX[lang] ?? 0] : key;
}

// ---------------------------------------------------------------- grego
const G_CASE = { N: 'nominative', G: 'genitive', D: 'dative', A: 'accusative', V: 'vocative' };
const G_NUMBER = { S: 'singular', P: 'plural' };
const G_GENDER = { M: 'masculine', F: 'feminine', N: 'neuter' };
const G_TENSE = { P: 'present', I: 'imperfect', F: 'future', A: 'aorist', R: 'perfect', L: 'pluperfect', '2A': 'secondAorist', '2F': 'secondFuture', '2R': 'secondPerfect', '2L': 'pluperfect' };
const G_VOICE = { A: 'active', M: 'middle', P: 'passive', E: 'middlePassive', D: 'middleDeponent', O: 'passiveDeponent', N: 'middlePassiveDeponent', X: 'active', Q: 'active' };
const G_MOOD = { I: 'indicative', S: 'subjunctive', O: 'optative', M: 'imperative', N: 'infinitive', P: 'participle', R: 'participle' };
const G_POS = {
  N: 'noun', A: 'adjective', T: 'article', P: 'personalPronoun', R: 'relativePronoun',
  C: 'reciprocalPronoun', D: 'demonstrativePronoun', K: 'correlativePronoun', I: 'interrogativePronoun',
  X: 'indefinitePronoun', Q: 'correlativePronoun', F: 'reflexivePronoun', S: 'possessivePronoun',
  ADV: 'adverb', CONJ: 'conjunction', COND: 'conditional', PRT: 'particle', PREP: 'preposition',
  INJ: 'interjection', ARAM: 'aramaicWord', HEB: 'hebrewWord'
};
const G_SUFFIX = { T: 'title', P: 'personName', L: 'placeName', C: 'comparative', S: 'superlative', K: 'contracted', N: 'negative', I: 'interrogative', NUI: 'indeclinable', PRI: 'indeclinable', LI: 'indeclinable', OI: 'indeclinable' };

function decodeCaseNumberGender(code) {
  // "NSF", "ASM", ou com pessoa "1NS"/"2GP"
  const out = [];
  const match = code.match(/^([123])?([NGDAV])?([SP])?([MFN])?$/);
  if (!match) return out;
  if (match[1]) out.push(`p${match[1]}`);
  if (match[2]) out.push(G_CASE[match[2]]);
  if (match[4]) out.push(G_GENDER[match[4]]);
  if (match[3]) out.push(G_NUMBER[match[3]]);
  return out;
}

function decodeGreek(code) {
  const parts = code.split('-');
  const head = parts[0];
  const out = [];

  if (head === 'V') {
    out.push('verb');
    const tvm = parts[1] || '';
    const match = tvm.match(/^(2?[PIFARL])([AMPEDONXQ])([ISOMNPR])$/);
    if (match) {
      out.push(G_TENSE[match[1]] || G_TENSE[match[1].slice(-1)], G_VOICE[match[2]], G_MOOD[match[3]]);
    }
    const rest = parts[2] || '';
    const personal = rest.match(/^([123])([SP])$/);
    if (personal) out.push(`p${personal[1]}`, G_NUMBER[personal[2]]);
    else if (rest) out.push(...decodeCaseNumberGender(rest));
    return out;
  }

  if (G_POS[head]) {
    out.push(G_POS[head]);
    parts.slice(1).forEach((part) => {
      if (G_SUFFIX[part]) out.push(G_SUFFIX[part]);
      else out.push(...decodeCaseNumberGender(part));
    });
    return out;
  }
  return [];
}

// ---------------------------------------------------------------- hebraico
const H_GENDER = { m: 'masculine', f: 'feminine', c: 'common', b: 'both' };
const H_NUMBER = { s: 'singular', p: 'plural', d: 'dual' };
const H_STATE = { a: 'absolute', c: 'construct', d: 'determined' };
const H_PERSON = { 1: 'p1', 2: 'p2', 3: 'p3' };
const H_CONJ = {
  p: 'hPerfect', q: 'hSeqPerfect', i: 'hImperfect', w: 'hSeqImperfect', h: 'cohortative', j: 'jussive',
  v: 'imperative', r: 'activeParticiple', s: 'passiveParticiple', a: 'infAbsolute', c: 'infConstruct'
};
// Troncos verbais (binyanim): o nome fica igual nas três línguas
const H_STEMS = {
  H: { q: 'Qal', N: 'Niphal', p: 'Piel', P: 'Pual', h: 'Hiphil', H: 'Hophal', t: 'Hithpael', o: 'Polel', O: 'Polal', r: 'Hithpolel', m: 'Poel', M: 'Poal', k: 'Palel', K: 'Pulal', Q: 'Qal passivo', l: 'Pilpel', L: 'Polpal', f: 'Hithpalpel', D: 'Nithpael', j: 'Pealal', i: 'Pilel', u: 'Hothpaal', c: 'Tiphil', v: 'Hishtaphel', w: 'Nithpalel', y: 'Nithpoel', z: 'Hithpoel' },
  A: { q: "Peal", Q: "Peil", u: "Hithpeel", p: "Pael", P: "Ithpaal", M: "Hithpaal", a: "Aphel", h: "Haphel", s: "Saphel", e: "Shaphel", H: "Hophal", i: "Ithpeel", t: "Hishtaphel", v: "Ishtaphel", w: "Hithaphel", o: "Polel", z: "Ithpoel", r: "Hithpolel", f: "Hithpalpel", b: "Hephal", c: "Tiphel", m: "Poel", l: "Palpel", L: "Ithpalpel", O: "Ithpolel", G: "Ittaphal" }
};

function gnsState(text, out, { person = false, state = true } = {}) {
  let rest = text;
  if (person && /^[123]/.test(rest)) { out.push(H_PERSON[rest[0]]); rest = rest.slice(1); }
  if (rest[0] && H_GENDER[rest[0]]) { out.push(H_GENDER[rest[0]]); rest = rest.slice(1); }
  if (rest[0] && H_NUMBER[rest[0]]) { out.push(H_NUMBER[rest[0]]); rest = rest.slice(1); }
  if (state && rest[0] && H_STATE[rest[0]]) out.push(H_STATE[rest[0]]);
}

function decodeHebrewSegment(segment, language) {
  const out = [];
  const pos = segment[0];
  const rest = segment.slice(1);
  switch (pos) {
    case 'N':
      out.push(rest[0] === 'p' ? 'properNoun' : 'noun');
      if (rest[0] === 'p') {
        if (rest[1] === 'm' || rest[1] === 'f') out.push(H_GENDER[rest[1]]);
        if (rest[1] === 'l') out.push('placeName');
      } else {
        gnsState(rest.slice(1), out);
      }
      break;
    case 'V': {
      out.push('verb');
      const stem = H_STEMS[language]?.[rest[0]];
      if (stem) out.push({ raw: stem });
      if (H_CONJ[rest[1]]) out.push(H_CONJ[rest[1]]);
      const tail = rest.slice(2);
      if (['r', 's'].includes(rest[1])) gnsState(tail, out);
      else gnsState(tail, out, { person: true, state: false });
      break;
    }
    case 'A':
      out.push({ a: 'adjective', c: 'cardinal', g: 'gentilic', o: 'ordinal' }[rest[0]] || 'adjective');
      gnsState(rest.slice(1), out);
      break;
    case 'P':
      out.push({ d: 'demonstrativePronoun', f: 'indefinitePronoun', i: 'interrogativePronoun', p: 'personalPronoun', r: 'relativePronoun' }[rest[0]] || 'pronoun');
      gnsState(rest.slice(1), out, { person: true, state: false });
      break;
    case 'S':
      out.push({ d: 'directionalHe', h: 'paragogic', n: 'paragogic', p: 'pronominalSuffix' }[rest[0]] || 'suffix');
      if (rest[0] === 'p') gnsState(rest.slice(1), out, { person: true, state: false });
      break;
    case 'T':
      out.push({ a: 'affirmation', d: 'definiteArticle', e: 'exhortation', i: 'interrogative', j: 'interjection', m: 'demonstrative', n: 'negative', o: 'objectMarker', r: 'relative' }[rest[0]] || 'particle');
      break;
    case 'R':
      out.push('preposition');
      if (rest[0] === 'd') out.push('definiteArticle');
      break;
    case 'C': out.push('conjunction'); break;
    case 'D': out.push('adverb'); break;
    default: break;
  }
  return out;
}

function decodeHebrew(code) {
  const language = code[0];               // H = hebraico, A = aramaico
  const out = [language === 'A' ? 'aramaic' : 'hebrew'];
  out.push(...decodeHebrewSegment(code.slice(1), language));
  return out;
}

// "HVqp3ms", "HTo", "HC" são hebraicos; "ADV", "HEB", "A-NSM" são gregos
function isHebrewCode(code) {
  return /^[HA][NVAPSTRCD]/.test(code) && (/[a-z0-9]/.test(code) || code.length === 2);
}

/**
 * Converte um código de morfologia em texto legível no idioma pedido.
 * Devolve '' quando o código não é reconhecido (a interface mostra então o código).
 */
function decodeMorph(code, lang = 'pt') {
  if (!code || typeof code !== 'string') return '';
  const trimmed = code.trim();
  const keys = isHebrewCode(trimmed) ? decodeHebrew(trimmed) : decodeGreek(trimmed);
  const words = keys
    .filter(Boolean)
    .map((key) => (typeof key === 'object' ? key.raw : label(key, lang)));
  return words.length > 1 || (words.length === 1 && !isHebrewCode(trimmed)) ? words.join(' · ') : '';
}

module.exports = { decodeMorph };
