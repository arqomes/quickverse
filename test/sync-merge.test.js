// Sincronização desktop <-> celular: junção a três e código de emparelhamento
const test = require('node:test');
const assert = require('node:assert/strict');
const Sync = require('../src/shared/utils/sync-merge');

const sermon = (id, updatedAt, title = id) => ({ id, title, updatedAt });

test('primeira sincronização: junta tudo dos dois lados, sem apagar nada', () => {
  const local = { sermons: [sermon('a', '2026-12-01T10:00:00Z')], favorites: [{ ref: 'João 3:16', text: 'x', at: '2026-12-01T10:00:00Z' }] };
  const remote = { sermons: [sermon('b', '2026-12-02T10:00:00Z')], highlights: { 'joao|3|16': { color: 'yellow', at: '2026-12-02T10:00:00Z' } } };
  const r = Sync.merge({}, local, remote);
  assert.deepEqual(r.data.sermons.map((s) => s.id).sort(), ['a', 'b']);
  assert.equal(r.data.favorites.length, 1);
  assert.equal(r.data.highlights['joao|3|16'].color, 'yellow');
  assert.ok(r.base.sermons.a && r.base.sermons.b);
});

test('o mais recente ganha quando os dois mudaram o mesmo item', () => {
  const local = { sermons: [sermon('a', '2026-12-03T10:00:00Z', 'desktop')] };
  const remote = { sermons: [sermon('a', '2026-12-04T10:00:00Z', 'celular')] };
  const r = Sync.merge({}, local, remote);
  assert.equal(r.data.sermons[0].title, 'celular');
  assert.equal(r.changedLocal, 1);
  assert.equal(r.changedRemote, 0);
});

test('o que foi apagado num lado desaparece do outro, salvo se foi mudado depois', () => {
  const first = Sync.merge({}, { sermons: [sermon('a', '2026-12-01T00:00:00Z'), sermon('b', '2026-12-01T00:00:00Z')] }, {});
  // o celular apagou "a" e "b"; o desktop entretanto editou "b"
  const local = { sermons: [sermon('a', '2026-12-01T00:00:00Z'), sermon('b', '2026-12-05T00:00:00Z', 'editado')] };
  const r = Sync.merge(first.base, local, { sermons: [] });
  assert.deepEqual(r.data.sermons.map((s) => s.title), ['editado']);
});

test('destaques e referências próprias apagados no celular saem do desktop', () => {
  const xref = { id: 'x1', bookId: 'romanos', chapter: 5, verse: 8, endChapter: 5, endVerse: 8, at: '2026-12-01T00:00:00Z' };
  const both = { highlights: { 'joao|3|16': { color: 'blue', at: '2026-12-01T00:00:00Z' } }, userXrefs: { 'joao|3|16': [xref] } };
  const first = Sync.merge({}, both, both);
  const r = Sync.merge(first.base, both, { highlights: {}, userXrefs: {} });
  assert.deepEqual(r.data.highlights, {});
  assert.deepEqual(r.data.userXrefs, {});
});

test('a mesma referência própria criada nos dois lados fica uma só', () => {
  const a = { id: 'a1', bookId: 'romanos', chapter: 5, verse: 8, endChapter: 5, endVerse: 8, at: '2026-12-01T00:00:00Z' };
  const b = { ...a, id: 'b1', at: '2026-12-02T00:00:00Z' };
  const r = Sync.merge({}, { userXrefs: { 'joao|3|16': [a] } }, { userXrefs: { 'joao|3|16': [b] } });
  assert.equal(r.data.userXrefs['joao|3|16'].length, 1);
});

test('código de emparelhamento: QR e texto digitado', () => {
  const text = Sync.pairingText({ hosts: ['192.168.1.20', '10.0.0.4'], port: 47615, key: 'K7F9Q2XM8HDP', name: 'PC da sala' });
  assert.deepEqual(Sync.parsePairing(text), { hosts: ['192.168.1.20', '10.0.0.4'], port: 47615, key: 'K7F9Q2XM8HDP', name: 'PC da sala' });
  assert.deepEqual(Sync.parsePairing('192.168.1.20:47615  k7f9-q2xm-8hdp'), { hosts: ['192.168.1.20'], port: 47615, key: 'K7F9Q2XM8HDP', name: '' });
  assert.equal(Sync.parsePairing('olá'), null);
  assert.equal(Sync.formatKey('K7F9Q2XM8HDP'), 'K7F9-Q2XM-8HDP');
});
