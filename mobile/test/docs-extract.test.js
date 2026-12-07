// Testes do leitor de documentos: texto, Markdown e o leitor de ZIP (usado por .docx, .epub e .odt)

const test = require('node:test');
const assert = require('node:assert');
const path = require('path');
const zlib = require('zlib');
const esbuild = require('esbuild');

const { outputFiles } = esbuild.buildSync({
  entryPoints: [path.join(__dirname, '..', 'src', 'core', 'docs-extract.js')],
  bundle: true, format: 'cjs', platform: 'node', write: false, logLevel: 'silent'
});
const mod = { exports: {} };
new Function('module', 'exports', 'require', outputFiles[0].text)(mod, mod.exports, require);
const { textToBlocks, decodeText, openZip, detectKind, extract } = mod.exports;

/** ZIP mínimo (um ficheiro comprimido e outro guardado), como os que o Word e os EPUB usam */
function makeZip(files) {
  const locals = [];
  const central = [];
  let offset = 0;
  files.forEach(({ name, data, store }) => {
    const raw = Buffer.from(data);
    const packed = store ? raw : zlib.deflateRawSync(raw);
    const nameBytes = Buffer.from(name);
    const crc = zlib.crc32(raw);
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(store ? 0 : 8, 8);
    local.writeUInt32LE(crc, 14);
    local.writeUInt32LE(packed.length, 18);
    local.writeUInt32LE(raw.length, 22);
    local.writeUInt16LE(nameBytes.length, 26);
    locals.push(local, nameBytes, packed);
    const entry = Buffer.alloc(46);
    entry.writeUInt32LE(0x02014b50, 0);
    entry.writeUInt16LE(store ? 0 : 8, 10);
    entry.writeUInt32LE(crc, 16);
    entry.writeUInt32LE(packed.length, 20);
    entry.writeUInt32LE(raw.length, 24);
    entry.writeUInt16LE(nameBytes.length, 28);
    entry.writeUInt32LE(offset, 42);
    central.push(entry, nameBytes);
    offset += 30 + nameBytes.length + packed.length;
  });
  const centralBytes = Buffer.concat(central);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(files.length, 8);
  end.writeUInt16LE(files.length, 10);
  end.writeUInt32LE(centralBytes.length, 12);
  end.writeUInt32LE(offset, 16);
  return new Uint8Array(Buffer.concat([...locals, centralBytes, end]));
}

test('TXT: parágrafos por linha em branco, linhas partidas e hífenes juntos', () => {
  const blocks = textToBlocks('Primeiro parágrafo que con-\ntinua na linha seguinte.\n\n\r\nSegundo, com Jo 3:16.\n');
  assert.deepStrictEqual(blocks.map((b) => b.text), ['Primeiro parágrafo que continua na linha seguinte.', 'Segundo, com Jo 3:16.']);
});

test('TXT sem linhas em branco: cada linha é um parágrafo', () => {
  assert.deepStrictEqual(textToBlocks('um\ndois\ntrês').map((b) => b.text), ['um', 'dois', 'três']);
});

test('Markdown: títulos, listas e formatação simples', () => {
  const blocks = textToBlocks('# Graça\n\nTexto **forte** e [ligação](http://x) em *Ef 2:8*.\n\n- primeiro\n- segundo', { markdown: true });
  assert.deepStrictEqual(blocks, [
    { type: 'h', text: 'Graça' },
    { type: 'p', text: 'Texto forte e ligação em Ef 2:8.' },
    { type: 'p', text: '• primeiro' },
    { type: 'p', text: '• segundo' }
  ]);
});

test('parágrafo enorme é partido no fim de uma frase', () => {
  const sentence = 'Esta é uma frase de teste com algumas palavras. ';
  const blocks = textToBlocks(sentence.repeat(200));
  assert.ok(blocks.length > 2);
  blocks.forEach((b) => assert.ok(b.text.length <= 2400 && b.text.endsWith('.'), b.text.slice(-20)));
});

test('texto em ANSI (Windows-1252) e UTF-16', () => {
  assert.strictEqual(decodeText(new Uint8Array([0x47, 0xea, 0x6e])), 'Gên');
  const utf16 = Buffer.concat([Buffer.from([0xff, 0xfe]), Buffer.from('Salmo 23', 'utf16le')]);
  assert.strictEqual(decodeText(new Uint8Array(utf16)), 'Salmo 23');
});

test('ZIP: lê ficheiros comprimidos e guardados', async () => {
  const zip = openZip(makeZip([
    { name: 'word/document.xml', data: '<x>Olá, Romanos 8:28</x>'.repeat(50) },
    { name: 'mimetype', data: 'application/epub+zip', store: true }
  ]));
  assert.ok(zip.has('word/document.xml'));
  assert.strictEqual(await zip.text('mimetype'), 'application/epub+zip');
  assert.strictEqual(await zip.text('word/document.xml'), '<x>Olá, Romanos 8:28</x>'.repeat(50));
  assert.strictEqual(await zip.text('nao-existe.xml'), null);
});

test('tipo do arquivo pelo nome e pelo conteúdo', async () => {
  assert.strictEqual(detectKind('a.PDF', new Uint8Array([0])), 'pdf');
  assert.strictEqual(detectKind('sem-extensao', new TextEncoder().encode('%PDF-1.7')), 'pdf');
  assert.strictEqual(detectKind('livro.epub', new Uint8Array([0x50, 0x4b])), 'epub');
  assert.strictEqual(detectKind('notas.md', new Uint8Array([0x23])), 'md');
  assert.strictEqual(detectKind('foto.jpg', new Uint8Array(100)), null);
  const result = await extract('Sermão de domingo.txt', new TextEncoder().encode('Leia Jo 3:16 e Rm 8:28 com atenção.'));
  assert.strictEqual(result.title, 'Sermão de domingo');
  assert.strictEqual(result.kind, 'txt');
  await assert.rejects(extract('vazio.txt', new TextEncoder().encode('  ')), { code: 'no-text' });
});
