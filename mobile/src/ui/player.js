// Barra da leitura em voz alta: aparece por cima de tudo (leitor, páginas, folhas) enquanto há leitura.

import { el, icon } from './dom';
import * as speech from '../core/speech';

export function mountPlayer() {
  const title = el('b', { class: 'player-title' });
  const line = el('span', { class: 'player-line' });
  const playButton = el('button', { class: 'icon-btn player-main', 'aria-label': 'Pausar', onclick: () => speech.toggle() });
  const speedButton = el('button', { class: 'player-speed', 'aria-label': 'Velocidade', onclick: () => {
    const list = speech.SPEEDS;
    const now = speech.prefs().rate;
    const at = list.findIndex((v) => Math.abs(v - now) < 0.01);
    speech.setPrefs({ rate: list[(at + 1) % list.length] });
  } });
  const bar = el('div', { class: 'player', role: 'region', 'aria-label': 'Leitura em voz alta', hidden: true }, [
    el('div', { class: 'player-text' }, [title, line]),
    el('button', { class: 'icon-btn small', 'aria-label': 'Frase anterior', onclick: () => speech.skip(-1) }, [icon('prev', 18)]),
    playButton,
    el('button', { class: 'icon-btn small', 'aria-label': 'Frase seguinte', onclick: () => speech.skip(1) }, [icon('next', 18)]),
    speedButton,
    el('button', { class: 'icon-btn small', 'aria-label': 'Parar a leitura', onclick: () => speech.stop() }, [icon('close', 18)])
  ]);
  document.body.appendChild(bar);

  const render = (snap) => {
    bar.hidden = !snap.active;
    document.body.classList.toggle('has-player', !!snap.active);
    if (!snap.active) return;
    title.textContent = snap.title || 'Leitura';
    line.textContent = snap.paused ? 'Em pausa' : snap.text;
    playButton.replaceChildren(icon(snap.paused ? 'play' : 'pause', 22));
    playButton.setAttribute('aria-label', snap.paused ? 'Continuar' : 'Pausar');
    speedButton.textContent = `${String(speech.prefs().rate).replace('.', ',')}×`;
  };
  speech.subscribe(render);
  render(speech.snapshot());
}
