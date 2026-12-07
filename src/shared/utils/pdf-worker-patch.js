// src/shared/utils/pdf-worker-patch.js - Ajuste ao worker do pdf.js para não perder os tracinhos
//
// O pdf.js tira do texto extraído todos os caracteres de formatação invisíveis (categoria
// Unicode Cf). Mas há geradores de PDF que fazem corresponder o glyph do hífen ao "hífen
// suave" U+00AD, que é Cf: o tracinho aparece no papel e some do texto ("João 14:27-29" vinha
// "João 14:2729"). Num PDF nada é invisível se está desenhado, por isso o U+00AD fica no texto
// e o pageLines (pdf-blocks.js) troca-o por um hífen normal.
//
// Usado ao copiar o worker para o celular (mobile/scripts/build.js) e ao carregá-lo no desktop
// (quickword/pdf-import.js). Serve para a versão normal e a minificada do pdf.js 4.

const FROM = String.raw`|(\\p{Cf})$"`;
const TO = String.raw`|((?!\\xad)\\p{Cf})$"`;

/** Código do worker com o ajuste; null se o pdf.js mudou e o ajuste já não se aplica */
function patchPdfWorker(code) {
  const at = code.indexOf(FROM);
  if (at < 0 || code.indexOf(FROM, at + 1) >= 0) return null;
  return code.slice(0, at) + TO + code.slice(at + FROM.length);
}

module.exports = { patchPdfWorker };
