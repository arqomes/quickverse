const test = require('node:test');
const assert = require('node:assert');
const R = require('../src/shared/utils/sermon-refs');

const block = (refs, refsBefore) => ({ refs: [...refs], ...(refsBefore === undefined ? {} : { refsBefore }) });
const view = (b) => {
  const { top, bottom } = R.groups(b);
  return `${top.join(',')}|${bottom.join(',')}`;
};

test('sem refsBefore tudo fica abaixo das anotações', () => {
  assert.strictEqual(view(block(['a', 'b'])), '|a,b');
  assert.strictEqual(R.refsBefore(block(['a'], 9)), 1);
  assert.strictEqual(R.refsBefore(block(['a'], -2)), 0);
});

test('mover para acima das anotações dentro da mesma parte', () => {
  const b = block(['a', 'b', 'c']);
  assert.ok(R.moveRef(b, 2, { block: b, top: true, pos: 0 }).ok);
  assert.strictEqual(view(b), 'c|a,b');
  assert.ok(R.moveRef(b, 2, { block: b, top: true, pos: 1 }).ok);
  assert.strictEqual(view(b), 'c,b|a');
});

test('reordenar dentro do mesmo grupo', () => {
  const b = block(['a', 'b', 'c']);
  assert.ok(R.moveRef(b, 0, { block: b, top: false, pos: 3 }).ok);
  assert.strictEqual(view(b), '|b,c,a');
  assert.strictEqual(R.moveRef(b, 0, { block: b, top: false, pos: 1 }).reason, 'same');
});

test('mover entre partes e recusar duplicados', () => {
  const a = block(['x', 'y'], 1);
  const b = block(['y']);
  assert.strictEqual(R.moveRef(a, 1, { block: b, top: true, pos: 0 }).reason, 'duplicate');
  assert.ok(R.moveRef(a, 0, { block: b, top: true, pos: 0 }).ok);
  assert.strictEqual(view(a), '|y');
  assert.strictEqual(view(b), 'x|y');
});

test('subir e descer atravessam as anotações e as partes', () => {
  const p1 = block(['a'], 0);
  const p2 = block(['t', 'b1', 'b2'], 1);
  const blocks = [p1, p2];
  assert.strictEqual(R.stepKind(blocks, p2, 1, -1), 'above-notes');
  assert.strictEqual(R.stepKind(blocks, p2, 0, -1), 'previous-part');
  assert.strictEqual(R.stepKind(blocks, p2, 0, 1), 'below-notes');
  assert.strictEqual(R.stepKind(blocks, p2, 1, 1), 'down');
  assert.strictEqual(R.stepKind(blocks, p2, 2, 1), null);
  assert.strictEqual(R.stepKind(blocks, p1, 0, 1), 'next-part');
  // descer b1 (abaixo, 1.º) -> fica depois de b2
  R.moveRef(p2, 1, R.stepTarget(blocks, p2, 1, 1));
  assert.strictEqual(view(p2), 't|b2,b1');
  // subir b2 (abaixo, 1.º) -> passa para cima das anotações, depois de t
  R.moveRef(p2, 1, R.stepTarget(blocks, p2, 1, -1));
  assert.strictEqual(view(p2), 't,b2|b1');
  // descer a da parte 1 -> topo da parte 2
  R.moveRef(p1, 0, R.stepTarget(blocks, p1, 0, 1));
  assert.strictEqual(view(p1), '|');
  assert.strictEqual(view(p2), 'a,t,b2|b1');
});

test('remover ajusta o número de referências acima', () => {
  const b = block(['a', 'b', 'c'], 2);
  R.removeRef(b, 0);
  assert.strictEqual(view(b), 'b|c');
  R.removeRef(b, 1);
  assert.strictEqual(view(b), 'b|');
});
