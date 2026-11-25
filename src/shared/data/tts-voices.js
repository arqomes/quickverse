// src/shared/data/tts-voices.js - Vozes da leitura em voz alta (QuickWord)
//
// Motor: sherpa-onnx (Apache 2.0), offline.
// - Piper: vozes pequenas, incluídas no instalador (pasta tts/).
// - Kokoro: vozes "HD", mais naturais; o modelo (cerca de 360 MB) é baixado
//   dentro do app quando o utilizador escolhe uma delas.

const TTS_VOICES = [
  {
    id: 'pt-faber', language: 'pt', name: 'Faber', engine: 'piper', hd: false,
    dir: 'piper-pt_BR-faber-medium', model: 'pt_BR-faber-medium.onnx', license: 'CC0'
  },
  {
    id: 'pt-alex', language: 'pt', name: 'Alex', engine: 'kokoro', hd: true,
    sid: 43, kokoroLang: 'pt-br', license: 'Apache-2.0'
  },
  {
    id: 'es-davefx', language: 'es', name: 'Davefx', engine: 'piper', hd: false,
    dir: 'piper-es_ES-davefx-medium', model: 'es_ES-davefx-medium.onnx', license: 'CC0'
  },
  {
    id: 'en-michael', language: 'en', name: 'Michael', engine: 'kokoro', hd: true,
    sid: 16, kokoroLang: 'en-us', license: 'Apache-2.0'
  }
];

// Voz usada por omissão em cada língua (a incluída no instalador, quando existe)
const DEFAULT_TTS_VOICE = { pt: 'pt-faber', es: 'es-davefx', en: 'en-michael' };

// Ficheiros do Kokoro v1.0 no formato do sherpa-onnx (Hugging Face, csukuangfj)
const KOKORO_BASE_URL = 'https://huggingface.co/csukuangfj/kokoro-multi-lang-v1_0/resolve/main/';
const KOKORO_FILES = [
  { name: 'tokens.txt', size: 687 },
  { name: 'lexicon-us-en.txt', size: 5956885 },
  { name: 'voices.bin', size: 28200960 },
  { name: 'model.onnx', size: 325560556 }
];
const KOKORO_TOTAL_BYTES = KOKORO_FILES.reduce((sum, file) => sum + file.size, 0);

function getTtsVoice(id) {
  return TTS_VOICES.find((voice) => voice.id === id) || null;
}

const RANGE_WORD = { pt: 'a', es: 'a', en: 'to' };

/**
 * Intervalos para a voz: "Mateus 3:2-5" lê-se "Mateus 3:2 a 5" (a voz diz "menos" no hífen).
 * Só entre dois números; sequências como datas (2026-11-24) ficam como estão.
 */
function spokenRanges(text, language = 'pt') {
  const word = RANGE_WORD[language] || RANGE_WORD.pt;
  return String(text || '').replace(/\d+(?:\s?[-–]\s?\d+)+/g, (match) => {
    const numbers = match.split(/\s?[-–]\s?/);
    return numbers.length === 2 ? `${numbers[0]} ${word} ${numbers[1]}` : match;
  });
}

/**
 * Tira o que a voz leria como símbolo: marcas de Markdown (**negrito**, # título, > citação,
 * `código`), etiquetas HTML, colchetes, marcadores de lista e linhas de separação.
 * De uma ligação [texto](endereço) fica só o texto.
 */
function stripSymbols(text) {
  return String(text || '')
    .replace(/!?\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/<\/?[a-z][^<>]*>/gi, ' ')
    .replace(/[*_#`~|\\^<>[\]{}¶•◦▪▫■□●○◆◇►▶➤→]+/g, ' ')
    .replace(/[-–—=+]{2,}/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

module.exports = {
  stripSymbols,
  TTS_VOICES,
  DEFAULT_TTS_VOICE,
  KOKORO_BASE_URL,
  KOKORO_FILES,
  KOKORO_TOTAL_BYTES,
  getTtsVoice,
  spokenRanges
};
