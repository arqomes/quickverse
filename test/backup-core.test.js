// Cópia de segurança: exportar, restaurar, validar e rodar as cópias automáticas,
// numa pasta temporária (não toca nos dados reais).
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const Core = require('../src/modules/backup/backup-core');

test('ciclo completo da cópia de segurança', (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'quickverse-backup-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const userData = path.join(root, 'userData');
  const backups = path.join(root, 'Backups');
  fs.mkdirSync(path.join(userData, 'share-backgrounds'), { recursive: true });

  const write = (name, data) => fs.writeFileSync(path.join(userData, name), JSON.stringify(data));
  const read = (name) => JSON.parse(fs.readFileSync(path.join(userData, name), 'utf8'));
  const config = {
    theme: 'dark', favoritos: [{ ref: 'João 3:16', texto: 'Porque Deus amou…' }], notas: { 'Sl 23:1': 'nota', 'x': ' ' },
    historico: [], lastPosition: { modulo1: { x: 10, y: 10 } }, firstRun: false
  };
  write('config.json', config);
  write('quickword-documents.json', { version: 1, documents: [{ id: 'd1', title: 'Estudo de Daniel', html: '<p>ção</p>' }] });
  write('quickword-sermons.json', { version: 1, sermons: [{ id: 's1' }, { id: 's2' }] });
  write('quickword-highlights.json', { version: 1, marks: { 'joao|3|16': { color: 'yellow' } } });
  fs.writeFileSync(path.join(userData, 'quickword-plans.json'), '{ estragado');           // corrompido: fica fora
  const img = '0f8fad5b-d9cb-469f-a165-70867728950e.jpg';
  fs.writeFileSync(path.join(userData, 'share-backgrounds', img), Buffer.from([255, 216, 255, 1, 2, 3]));
  fs.writeFileSync(path.join(userData, 'share-backgrounds', 'outro.txt'), 'x');           // não é fundo: ignorado
  fs.writeFileSync(path.join(userData, 'KJA.sqlite'), 'bible');                           // nunca entra

  // 1. exportar + ler
  const file = path.join(root, 'manual.qwbackup');
  Core.writeBackup(file, Core.collect({ userDataDir: userData, config, appVersion: '1.1.0' }));
  const payload = Core.readBackup(file);
  assert.deepStrictEqual(Object.keys(payload.files).sort(), ['config.json', 'quickword-documents.json', 'quickword-highlights.json', 'quickword-sermons.json']);
  assert.deepStrictEqual(Object.keys(payload.images), [img]);
  assert.deepStrictEqual(Core.summarize(payload), { favorites: 1, notes: 1, images: 1, documents: 1, sermons: 2, themes: 0, plans: 0, marks: 1, refs: 0, signs: 0 });

  // 2. estragar os dados e restaurar
  write('quickword-documents.json', { version: 1, documents: [] });
  fs.unlinkSync(path.join(userData, 'quickword-sermons.json'));
  write('quickword-themes.json', { version: 1, themes: [{ id: 'novo' }] });                // não está na cópia: sai
  fs.unlinkSync(path.join(userData, 'share-backgrounds', img));
  const current = { ...config, favoritos: [], lastPosition: { modulo1: { x: 999, y: 5 } } };
  const restored = Core.restore({ userDataDir: userData, payload, currentConfig: current });
  assert.strictEqual(read('quickword-documents.json').documents[0].html, '<p>ção</p>');
  assert.strictEqual(read('quickword-sermons.json').sermons.length, 2);
  assert.ok(!fs.existsSync(path.join(userData, 'quickword-themes.json')));
  assert.deepStrictEqual([...fs.readFileSync(path.join(userData, 'share-backgrounds', img))], [255, 216, 255, 1, 2, 3]);
  assert.strictEqual(restored.favoritos[0].ref, 'João 3:16');
  assert.strictEqual(restored.lastPosition.modulo1.x, 999);                                // posição deste PC
  assert.strictEqual(read('config.json').favoritos.length, 1);
  assert.strictEqual(fs.readFileSync(path.join(userData, 'KJA.sqlite'), 'utf8'), 'bible');
  assert.ok(!fs.readdirSync(userData).some((n) => n.endsWith('.tmp')));

  // 3. ficheiros inválidos
  const bad = (name, content, code) => {
    const f = path.join(root, name);
    fs.writeFileSync(f, content);
    assert.throws(() => Core.readBackup(f), (e) => e.code === code, name);
  };
  bad('lixo.qwbackup', 'isto não é nada', 'invalid');
  bad('gzip-partido.qwbackup', Buffer.from([0x1f, 0x8b, 1, 2, 3]), 'invalid');
  bad('outro-formato.qwbackup', JSON.stringify({ format: 'quickword-share', files: {} }), 'invalid');
  bad('vazio.qwbackup', JSON.stringify({ format: 'quickverse-backup', version: 1, files: { 'evil.json': {} } }), 'invalid');
  bad('novo.qwbackup', JSON.stringify({ format: 'quickverse-backup', version: 99, files: { 'config.json': {} } }), 'newer');
  // nomes de ficheiro maliciosos são ignorados
  const evil = path.join(root, 'evil.qwbackup');
  fs.writeFileSync(evil, JSON.stringify({ format: 'quickverse-backup', version: 1,
    files: { 'config.json': { a: 1 }, '../../fora.json': { x: 1 }, 'quickword-plans.json': [1, 2] },
    images: { '../../fora.jpg': 'AAAA', [img]: '!!!' } }));
  const cleaned = Core.readBackup(evil);
  assert.deepStrictEqual(Object.keys(cleaned.files), ['config.json']);
  assert.deepStrictEqual(Object.keys(cleaned.images), []);

  // 4. cópias automáticas
  const auto = (extra = {}) => Core.autoBackup({ userDataDir: userData, backupDir: backups, config: restored, appVersion: '1.1.0', ...extra });
  const first = auto({ minAgeMs: 1000 });
  assert.ok(first.written);
  assert.deepStrictEqual(Object.keys(Core.readBackup(first.file).images), []);            // sem imagens
  assert.strictEqual(auto({ minAgeMs: 60000 }).reason, 'recent');
  assert.strictEqual(auto().reason, 'unchanged');
  assert.strictEqual(auto({ config: { ...restored, lastPosition: { z: 1 } } }).reason, 'unchanged');   // mexer a janela não conta
  assert.ok(auto({ config: { ...restored, notas: { a: 'b' } } }).written);
  assert.ok(auto({ force: true, label: 'antes-de-restaurar' }).written);
  for (let i = 0; i < 14; i += 1) auto({ force: true });
  const list = Core.listAuto(backups);
  assert.strictEqual(list.length, Core.AUTO_KEEP);
});
