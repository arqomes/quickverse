// Ajustes › Ligar ao computador: emparelhar com o QR do QuickWord e sincronizar pela rede Wi-Fi

import jsQR from 'jsqr';
import { el, clear, icon, openSheet, pushPage, toast, confirmDialog, formatDate } from './dom';
import * as sync from '../core/sync';

/** Texto curto para a linha dos Ajustes */
export function syncSummary() {
  const p = sync.pairing();
  if (!p?.key) return 'Sincronize com o QuickVerse do computador';
  return p.lastSync ? `${p.name || 'Computador'} · ${formatDate(p.lastSync)}` : (p.name || 'Computador');
}

const reasonText = (reason) => sync.REASONS[reason] || sync.REASONS.failed;

function resultText(result) {
  if (!result.ok) return reasonText(result.reason);
  if (!result.changed && !result.sent) return 'Tudo em dia.';
  const parts = [];
  if (result.changed) parts.push(`${result.changed} ${result.changed === 1 ? 'alteração recebida' : 'alterações recebidas'}`);
  if (result.sent) parts.push(`${result.sent} ${result.sent === 1 ? 'enviada' : 'enviadas'}`);
  return `Sincronizado: ${parts.join(', ')}.`;
}

export function openSyncPage({ onChanged } = {}) {
  let unsubscribe = null;
  pushPage({
    title: 'Ligar ao computador',
    className: 'sync-page',
    onClose: () => unsubscribe?.(),
    render: (body) => {
      let message = '';
      let working = false;

      const run = async (task) => {
        if (working) return;
        working = true;
        message = 'A ligar ao computador…';
        paint();
        try {
          const result = await task();
          message = resultText(result);
          if (result.ok && result.changed) onChanged?.();
        } catch (error) {
          message = reasonText('failed');
        }
        working = false;
        paint();
      };

      const pairWith = (text) => run(() => sync.pair(text));

      function paint() {
        clear(body);
        const p = sync.pairing();
        if (p?.key) {
          body.append(
            el('section', { class: 'sync-card' }, [
              el('div', { class: 'sync-card-head' }, [el('div', { class: 'card-icon accent' }, [icon('link', 20)]), el('div', {}, [
                el('b', { text: p.name || 'Computador' }),
                el('small', { class: 'muted block', text: p.lastSync ? `Última sincronização: ${formatDate(p.lastSync)}` : 'Ainda não sincronizou' })
              ])]),
              el('p', { class: 'muted small', text: 'Sincroniza sozinho ao abrir o app e ao voltar a ele, quando o celular e o computador estão na mesma rede Wi-Fi e o QuickVerse está aberto no computador.' }),
              el('button', { class: 'btn primary block', disabled: working, onclick: () => run(() => sync.syncNow()) }, [el('span', { text: working ? 'A sincronizar…' : 'Sincronizar agora' })]),
              message ? el('p', { class: 'sync-message', role: 'status', text: message }) : null
            ]),
            el('button', { class: 'setting-row', onclick: () => scanSheet(pairWith) }, [icon('link', 20), el('span', {}, ['Ler outro código QR', el('small', { class: 'muted block', text: 'Para ligar a outro computador ou depois de gerar um código novo' })])]),
            el('button', {
              class: 'setting-row danger',
              onclick: async () => {
                if (!await confirmDialog('Desligar deste computador? Os dados ficam nos dois aparelhos; só deixam de sincronizar.', { ok: 'Desligar', danger: true })) return;
                sync.unpair();
                message = '';
                paint();
              }
            }, [icon('close', 20), el('span', { text: 'Desligar deste computador' })])
          );
          return;
        }

        const code = el('input', { type: 'text', class: 'field', placeholder: '192.168.1.20:47615 ABCD-EFGH-JKLM', autocomplete: 'off', autocapitalize: 'characters', spellcheck: 'false', enterkeyhint: 'go' });
        body.append(
          el('section', { class: 'sync-card' }, [
            el('div', { class: 'sync-card-head' }, [el('div', { class: 'card-icon accent' }, [icon('link', 20)]), el('b', { text: 'Sincronizar com o computador' })]),
            el('p', { text: 'Favoritos, destaques, referências, sermões, estudos, documentos e planos ficam iguais no celular e no computador. Sem internet e sem conta: basta estarem na mesma rede Wi-Fi.' }),
            el('ol', { class: 'sync-steps' }, [
              el('li', { text: 'No computador, abra o QuickWord › Configurações › Celular › “Ligar ao celular”.' }),
              el('li', { text: 'Aqui, toque em “Ler o código QR” e aponte a câmera para o código.' })
            ]),
            el('button', { class: 'btn primary block', disabled: working, onclick: () => scanSheet(pairWith) }, [icon('link', 18), el('span', { text: 'Ler o código QR' })]),
            message ? el('p', { class: 'sync-message', role: 'status', text: message }) : null
          ]),
          el('form', {
            class: 'sync-manual',
            onsubmit: (event) => {
              event.preventDefault();
              if (!sync.parsePairing(code.value)) { message = reasonText('invalid'); paint(); return; }
              pairWith(code.value);
            }
          }, [
            el('label', { class: 'muted small', text: 'Sem câmera? Digite o código mostrado debaixo do QR:' }),
            el('div', { class: 'input-with-btn' }, [code, el('button', { type: 'submit', class: 'btn ghost', disabled: working }, [el('span', { text: 'Ligar' })])])
          ])
        );
      }

      unsubscribe = sync.onSynced(() => { if (!working) paint(); });
      paint();
    }
  });
}

/** Câmera traseira + jsQR; ao encontrar um código de emparelhamento, fecha e chama onCode */
function scanSheet(onCode) {
  let stream = null;
  let frame = 0;
  let done = false;
  const stop = () => {
    done = true;
    cancelAnimationFrame(frame);
    stream?.getTracks().forEach((track) => track.stop());
    stream = null;
  };
  const sheet = openSheet({
    title: 'Ler código QR',
    tall: true,
    onClose: stop,
    content: (body) => {
      const video = el('video', { class: 'scan-video', playsinline: true, muted: true, autoplay: true });
      const hint = el('p', { class: 'muted small center', text: 'Aponte para o código QR em QuickWord › Configurações › Celular.' });
      body.append(el('div', { class: 'scan-box' }, [video, el('div', { class: 'scan-frame' })]), hint);
      video.muted = true;
      const canvas = document.createElement('canvas');
      const ctx = canvas.getContext('2d', { willReadFrequently: true });
      let last = 0;
      const tick = (now) => {
        if (done) return;
        frame = requestAnimationFrame(tick);
        if (now - last < 180 || video.readyState < 2) return;
        last = now;
        const scale = Math.min(1, 640 / Math.max(video.videoWidth, video.videoHeight));
        canvas.width = Math.round(video.videoWidth * scale);
        canvas.height = Math.round(video.videoHeight * scale);
        ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
        const found = jsQR(ctx.getImageData(0, 0, canvas.width, canvas.height).data, canvas.width, canvas.height, { inversionAttempts: 'dontInvert' });
        if (!found?.data) return;
        if (!sync.parsePairing(found.data)) { hint.textContent = 'Este código QR não é do QuickVerse.'; return; }
        stop();
        sheet.close();
        if (navigator.vibrate) navigator.vibrate(40);
        onCode(found.data);
      };
      navigator.mediaDevices?.getUserMedia({ video: { facingMode: 'environment', width: { ideal: 1280 } }, audio: false })
        .then((media) => {
          if (done) { media.getTracks().forEach((track) => track.stop()); return; }
          stream = media;
          video.srcObject = media;
          video.play().catch(() => {});
          frame = requestAnimationFrame(tick);
        })
        .catch(() => {
          hint.textContent = 'Não foi possível abrir a câmera. Permita o acesso à câmera nos ajustes do Android ou digite o código.';
          toast('Câmera indisponível');
        });
    }
  });
}
