// src/shared/utils/sermon-refs.js - Versículos de uma parte do esboço do sermão
//
// Uma parte (bloco) tem o título, as anotações (body) e as referências (refs).
// refsBefore diz quantas das primeiras referências ficam ACIMA das anotações
// (logo abaixo do título); as restantes ficam abaixo. Sem o campo (sermões
// antigos, outras versões do app) todas ficam abaixo, como sempre.
//
// Usado pelo QuickWord do desktop (janela, por <script>) e pelo app Android (esbuild).

(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.QWSermonRefs = api;
})(typeof self !== 'undefined' ? self : this, () => {
  /** Quantas referências ficam acima das anotações (sempre entre 0 e o total) */
  function refsBefore(block) {
    const total = Array.isArray(block?.refs) ? block.refs.length : 0;
    const value = Math.floor(Number(block?.refsBefore) || 0);
    return Math.max(0, Math.min(value, total));
  }

  /** As referências separadas: acima e abaixo das anotações */
  function groups(block) {
    const cut = refsBefore(block);
    return { top: block.refs.slice(0, cut), bottom: block.refs.slice(cut) };
  }

  /** Onde está a referência n.º index: { top, pos } (pos dentro do grupo) */
  function slotOf(block, index) {
    const cut = refsBefore(block);
    return index < cut ? { top: true, pos: index } : { top: false, pos: index - cut };
  }

  /** Tira a referência index do bloco; devolve-a */
  function removeRef(block, index) {
    const cut = refsBefore(block);
    const [ref] = block.refs.splice(index, 1);
    block.refsBefore = index < cut ? cut - 1 : cut;
    return ref;
  }

  /** Põe a referência no grupo (top = acima das anotações) e na posição pos desse grupo */
  function insertRef(block, ref, { top, pos }) {
    const cut = refsBefore(block);
    if (top) {
      const at = Math.max(0, Math.min(pos, cut));
      block.refs.splice(at, 0, ref);
      block.refsBefore = cut + 1;
    } else {
      const bottomCount = block.refs.length - cut;
      const at = cut + Math.max(0, Math.min(pos, bottomCount));
      block.refs.splice(at, 0, ref);
      block.refsBefore = cut;
    }
  }

  /**
   * Move a referência index de fromBlock para o lugar `to` = { block, top, pos }.
   * pos conta as referências do grupo de destino tal como estão no ecrã (com a que se move).
   * Devolve { ok, reason }: reason = 'same' (não muda nada) ou 'duplicate' (já está na outra parte).
   */
  function moveRef(fromBlock, index, to) {
    const ref = fromBlock.refs[index];
    if (ref === undefined) return { ok: false, reason: 'missing' };
    const toBlock = to.block;
    if (toBlock !== fromBlock && toBlock.refs.includes(ref)) return { ok: false, reason: 'duplicate', ref };
    const from = slotOf(fromBlock, index);
    let pos = to.pos;
    if (toBlock === fromBlock && from.top === to.top) {
      if (pos === from.pos || pos === from.pos + 1) return { ok: false, reason: 'same' };
      if (pos > from.pos) pos -= 1;
    }
    removeRef(fromBlock, index);
    insertRef(toBlock, ref, { top: to.top, pos });
    return { ok: true, ref };
  }

  /**
   * Lugar de destino de "subir" (delta -1) ou "descer" (+1): dentro do grupo; depois atravessa
   * as anotações; no limite da parte passa para a parte vizinha (fim de baixo / início de cima).
   * Devolve null se já está no topo do sermão ou no fim.
   */
  function stepTarget(blocks, block, index, delta) {
    const cut = refsBefore(block);
    const { top, pos } = slotOf(block, index);
    const size = top ? cut : block.refs.length - cut;
    if (delta < 0) {
      if (pos > 0) return { block, top, pos: pos - 1 };
      if (!top) return { block, top: true, pos: cut };
      const previous = blocks[blocks.indexOf(block) - 1];
      return previous ? { block: previous, top: false, pos: previous.refs.length - refsBefore(previous) } : null;
    }
    if (pos < size - 1) return { block, top, pos: pos + 2 };
    if (top) return { block, top: false, pos: 0 };
    const next = blocks[blocks.indexOf(block) + 1];
    return next ? { block: next, top: true, pos: 0 } : null;
  }

  /** Texto do botão/rótulo do passo: dentro da parte, acima/abaixo das anotações ou para a parte vizinha */
  function stepKind(blocks, block, index, delta) {
    const target = stepTarget(blocks, block, index, delta);
    if (!target) return null;
    if (target.block !== block) return delta < 0 ? 'previous-part' : 'next-part';
    const from = slotOf(block, index);
    if (from.top !== target.top) return target.top ? 'above-notes' : 'below-notes';
    return delta < 0 ? 'up' : 'down';
  }

  return { refsBefore, groups, slotOf, removeRef, insertRef, moveRef, stepTarget, stepKind };
});
