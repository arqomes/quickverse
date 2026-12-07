// Aba Ajustes: aparência, versões da comparação, importar/exportar, sobre

import { el, clear, icon, openSheet, toast, confirmDialog } from './dom';
import * as data from '../core/data';
import * as bible from '../core/bible';
import { shareFile, pickTextFile } from '../core/native';
import { openSupport } from './support';
import * as speech from '../core/speech';
import * as reminders from '../core/reminders';
import { reminderSheet } from './plans';
import { XREF_ATTRIBUTION } from '../core/xrefs';
import { topicColorsSheet } from './topics';
import { requestTile, setAutoLookup, bubbleStatus, setBubble } from './lookup';
import { openSyncPage, syncSummary } from './syncui';

export const APP_VERSION = '1.0.0';

export function createSettings(root, { applyTheme, onDataChanged }) {
  const body = el('div', { class: 'list settings' });
  root.append(
    el('header', { class: 'top-bar' }, [
      el('h1', { class: 'top-title', text: 'Ajustes' }),
      el('div', { class: 'spacer' }),
      el('button', { class: 'icon-btn heart-btn', icon: 'heart', 'aria-label': 'Apoiar o QuickVerse', title: 'Apoiar', onclick: () => openSupport() })
    ]),
    el('div', { class: 'scroll' }, [body])
  );

  function render() {
    clear(body);
    const s = data.settings();

    const themes = [['auto', 'Automático'], ['light', 'Claro'], ['sepia', 'Sépia'], ['dark', 'Escuro']];
    body.append(
      el('button', { class: 'support-banner', onclick: () => openSupport() }, [
        icon('heart', 26),
        el('span', {}, [el('b', { text: 'Apoiar o QuickVerse' }), el('small', { class: 'block', text: 'Doação, oração e sugestões' })]),
        icon('right', 18)
      ]),
      el('h2', { class: 'section-title', text: 'Aparência' }),
      el('div', { class: 'theme-picker' }, themes.map(([value, text]) => el('button', {
        class: `theme-swatch t-${value} ${s.theme === value ? 'on' : ''}`,
        onclick: () => { data.setSettings({ theme: value }); applyTheme(); render(); }
      }, [el('span', { class: 'swatch-demo', text: 'Aa' }), el('span', { text })]))),
      row('Tamanho do texto', `${s.fontSize}px`, () => fontSheet()),
      toggle('Texto corrido', 'Sem quebra de linha entre versículos', s.flow, (v) => { data.setSettings({ flow: v }); onDataChanged(); }),

      el('h2', { class: 'section-title', text: 'Bíblia' }),
      row('Versão do leitor', `${s.version} — ${bible.getVersion(s.version)?.name || ''}`, () => versionSheet()),
      row('Versões na comparação', `${s.compare.length} escolhidas`, () => compareSheet()),
      row('Cores dos assuntos', 'Cor de cada tema e crença ao destacar', () => topicColorsSheet({ onClose: () => { render(); onDataChanged(); } })),

      el('h2', { class: 'section-title', text: 'Consultar de outros apps' }),
      toggle('Consultar o que copiei ao abrir o app', 'Copiou “Jo 3:16” noutro app? Ao voltar ao QuickVerse, o versículo aparece sozinho', s.lookupClipboard !== false, (v) => { data.setSettings({ lookupClipboard: v }); setAutoLookup(v); }),
      bubbleToggle(),
      action('search', 'Como consultar um versículo de fora', 'Navegador, PDF, documentos e mensagens', () => lookupHelp()),

      el('h2', { class: 'section-title', text: 'Devocional' }),
      row('Devocional ao longo do dia', reminders.prefs().enabled ? `A cada ${reminders.prefs().every} h, das ${reminders.prefs().from}h às ${reminders.prefs().to}h` : 'Desligado', () => reminderSheet({ onDone: () => render() })),

      el('h2', { class: 'section-title', text: 'Leitura em voz alta' }),
      row('Voz', voiceLabel(), () => voiceSheet()),
      row('Velocidade', `${String(speech.prefs().rate).replace('.', ',')}×`, () => speedSheet()),
      toggle('Continuar sozinho', 'No fim do capítulo segue para o seguinte; na lição, para o dia seguinte', speech.prefs().autoNext, (v) => speech.setPrefs({ autoNext: v })),
      toggle('Ler os versículos citados', 'Na Escola Sabatina, lê o texto de cada versículo citado na lição', speech.prefs().readCited !== false, (v) => speech.setPrefs({ readCited: v })),
      action('sound', 'Ouvir um exemplo', 'Lê João 3:16 com a voz e a velocidade escolhidas', () => sample()),
      action('import', 'Baixar vozes do Google', 'Para ouvir sem internet, baixe o português (Brasil)', () => speech.installVoices()),
      action('settings', 'Ajustes de voz do Android', 'Motor de voz preferido e vozes do sistema', () => speech.openSystemSettings()),

      el('h2', { class: 'section-title', text: 'Seus dados' }),
      action('link', 'Ligar ao computador', syncSummary(), () => openSyncPage({ onChanged: () => { onDataChanged(); render(); } })),
      el('p', { class: 'muted small pad', text: 'Sermões, estudos, documentos, favoritos e destaques ficam neste aparelho (e no computador, se estiver ligado). Faça uma cópia de vez em quando.' }),
      action('share', 'Fazer backup', 'Salva tudo num arquivo que você pode enviar ou guardar', () => backup()),
      action('import', 'Restaurar backup ou importar .qwshare', 'Sermões e estudos exportados no QuickVerse do computador também funcionam', () => restore()),

      el('h2', { class: 'section-title', text: 'Sobre' }),
      row('Versões bíblicas e licenças', '', () => licensesSheet()),
      el('p', { class: 'muted small pad center', text: `QuickVerse ${APP_VERSION}` })
    );
  }

  // ---------- voz ----------
  let voiceNames = null;
  function voiceLabel() {
    const chosen = speech.prefs().voices?.pt;
    if (!chosen) return 'Automática (português do Brasil)';
    return voiceNames?.get(chosen) || prettyVoice({ name: chosen, lang: 'pt-BR' });
  }

  async function voiceSheet() {
    const info = await speech.engineInfo();
    const list = await speech.voices('pt');
    voiceNames = new Map(list.map((v) => [v.name, prettyVoice(v)]));
    const sheet = openSheet({
      title: 'Voz em português',
      tall: list.length > 6,
      content: (sheetBody) => {
        const current = speech.prefs().voices?.pt || null;
        const choose = (name) => { speech.setPrefs({ voices: { ...speech.prefs().voices, pt: name } }); sheet.close(); render(); sample(); };
        sheetBody.appendChild(el('p', { class: 'muted small pad', text: info.google
          ? 'Vozes do Google. As marcadas “sem internet” funcionam offline; as outras precisam de conexão.'
          : `Motor de voz: ${info.engine || 'do aparelho'}. Para as vozes do Google, instale “Serviços de voz do Google” na Play Store.` }));
        sheetBody.appendChild(el('button', { class: `option ${!current ? 'current' : ''}`, onclick: () => choose(null) }, [
          icon('sound', 18), el('span', { text: 'Automática (português do Brasil)' })
        ]));
        if (!list.length) {
          sheetBody.appendChild(el('p', { class: 'muted small pad', text: 'Nenhuma voz em português encontrada. Toque em “Baixar vozes do Google” e baixe o português (Brasil).' }));
        }
        list.forEach((v) => sheetBody.appendChild(el('button', { class: `option ${current === v.name ? 'current' : ''}`, onclick: () => choose(v.name) }, [
          icon('sound', 18), el('span', {}, [prettyVoice(v), el('small', { class: 'muted block', text: [
            v.lang, v.network ? 'usa internet' : 'sem internet', v.installed === false ? 'precisa baixar' : ''
          ].filter(Boolean).join(' · ') })])
        ])));
      }
    });
  }

  /** "pt-br-x-afs-local" -> "Voz afs (Brasil)" */
  function prettyVoice(v) {
    const region = /br/i.test(v.lang) ? 'Brasil' : /pt/i.test(v.lang) ? 'Portugal' : v.lang;
    const code = String(v.name || '').toLowerCase().match(/-x-([a-z]+)/)?.[1];
    return code ? `Voz ${code.toUpperCase()} (${region})` : `${v.name} (${region})`;
  }

  function speedSheet() {
    const sheet = openSheet({
      title: 'Velocidade da leitura',
      content: (sheetBody) => speech.SPEEDS.forEach((value) => sheetBody.appendChild(el('button', {
        class: `option ${Math.abs(speech.prefs().rate - value) < 0.01 ? 'current' : ''}`,
        onclick: () => { speech.setPrefs({ rate: value }); sheet.close(); render(); }
      }, [el('span', { text: `${String(value).replace('.', ',')}×${value === 1 ? ' (normal)' : ''}` })])))
    });
  }

  function sample() {
    speech.play({
      owner: 'sample',
      title: 'Exemplo de voz',
      items: speech.itemsFrom('João, capítulo 3, versículo 16. Porque Deus amou o mundo de tal maneira que deu o seu Filho unigênito, para que todo aquele que nele crê não pereça, mas tenha a vida eterna.')
    });
  }

  function lookupHelp() {
    openSheet({
      title: 'Consultar de outros apps',
      content: (sheetBody) => sheetBody.append(
        el('p', { class: 'muted', text: 'Como o Ctrl+Alt+A do QuickVerse no computador: veja o versículo sem sair do que está lendo.' }),
        helpItem('★', 'Copiar e abrir o QuickVerse', 'O mais simples: copie a referência (ou um parágrafo com várias) e abra ou volte ao QuickVerse. Os versículos aparecem sozinhos.'),
        helpItem('●', 'Botão flutuante', 'O mais parecido com o Ctrl+Alt+A: ligue “Botão flutuante” em Ajustes. Fica um botão do QuickVerse por cima dos outros apps — copie a referência e toque nele. Arraste-o para onde não atrapalhe.'),
        helpItem('1', 'Copiar e tocar no bloco', 'Copie a referência (ex.: “Jo 3:16” ou um parágrafo com várias) em qualquer app, desça a cortina do Android e toque em “Consultar versículo”. Na primeira vez, adicione o bloco: cortina › lápis (editar) › arraste “Consultar versículo”.'),
        el('button', { class: 'btn primary block', onclick: async () => {
          const result = await requestTile();
          if (!result.supported) toast('Neste Android, adicione pela cortina › lápis (editar)');
          else if (result.code === 1 || result.code === 2) toast('Bloco “Consultar versículo” na cortina');
        } }, [icon('plus', 18), el('span', { text: 'Pôr o bloco na cortina' })]),
        helpItem('2', 'Selecionar o texto', 'Selecione a referência e, no menu que aparece, toque em “QuickVerse”. Se não aparecer, toque em ⋮ (mais opções) nesse menu.'),
        helpItem('3', 'Compartilhar', 'No app de origem, Compartilhar › QuickVerse.'),
        helpItem('4', 'Atalho do ícone', 'Toque longo no ícone do QuickVerse › “Consultar o que copiei”.'),
        helpItem('5', 'Dentro do app', 'Na aba Buscar, o botão da prancheta consulta o que estiver copiado.')
      )
    });
  }

  /** Botão flutuante da consulta: o estado verdadeiro (opção + permissão) vem do Android */
  function bubbleToggle() {
    const input = el('input', { type: 'checkbox', class: 'switch' });
    const hint = el('small', { class: 'muted block', text: 'Um botão do QuickVerse por cima dos outros apps: copie a referência e toque nele' });
    const show = (status) => {
      input.checked = !!(status.enabled && status.permitted);
      hint.textContent = status.enabled && !status.permitted
        ? 'Falta autorizar “Sobrepor a outras apps” para o QuickVerse: ligue de novo para abrir a página'
        : 'Um botão do QuickVerse por cima dos outros apps: copie a referência e toque nele';
    };
    bubbleStatus().then(show);
    // Ao voltar da página da permissão do Android, o interruptor mostra o estado novo
    const refresh = () => {
      if (!input.isConnected) document.removeEventListener('visibilitychange', refresh);
      else if (!document.hidden) bubbleStatus().then(show);
    };
    document.addEventListener('visibilitychange', refresh);
    input.addEventListener('change', async () => {
      const status = await setBubble(input.checked);
      show(status);
      if (!status.supported) toast('Só no aplicativo Android');
      else if (status.enabled && !status.permitted) toast('Autorize o QuickVerse a aparecer por cima e volte ao app');
      else if (status.enabled) toast('Botão ligado: aparece quando você sair do QuickVerse');
    });
    return el('label', { class: 'setting-row' }, [el('span', {}, ['Botão flutuante', hint]), input]);
  }

  function helpItem(number, title, text) {
    return el('div', { class: 'help-item' }, [el('span', { class: 'help-number', text: number }), el('div', {}, [el('b', { text: title }), el('p', { class: 'muted small', text })])]);
  }

  function row(title, value, onclick) {
    return el('button', { class: 'setting-row', onclick }, [
      el('span', { text: title }), el('span', { class: 'muted', text: value }), icon('right', 18)
    ]);
  }

  function toggle(title, hint, value, onChange) {
    const input = el('input', { type: 'checkbox', checked: value, class: 'switch' });
    input.addEventListener('change', () => onChange(input.checked));
    return el('label', { class: 'setting-row' }, [el('span', {}, [title, el('small', { class: 'muted block', text: hint })]), input]);
  }

  function action(iconName, title, hint, onclick) {
    return el('button', { class: 'setting-row', onclick }, [
      icon(iconName, 20), el('span', {}, [title, el('small', { class: 'muted block', text: hint })])
    ]);
  }

  function fontSheet() {
    openSheet({
      title: 'Tamanho do texto',
      onClose: render,
      content: (sheetBody) => {
        const sample = el('p', { class: 'font-sample', text: 'Porque Deus amou o mundo de tal maneira…' });
        const range = el('input', { type: 'range', min: 14, max: 30, step: 1, value: data.settings().fontSize });
        range.addEventListener('input', () => {
          data.setSettings({ fontSize: Number(range.value) });
          document.documentElement.style.setProperty('--reader-size', `${range.value}px`);
        });
        sheetBody.append(sample, range);
      }
    });
  }

  function versionSheet() {
    openSheet({
      title: 'Versão do leitor',
      tall: true,
      content: (sheetBody, sheet) => bible.BIBLE_VERSIONS.forEach((v) => sheetBody.appendChild(el('button', {
        class: `option ${v.id === data.settings().version ? 'current' : ''}`,
        onclick: () => { sheet.close(); data.setSettings({ version: v.id }); onDataChanged(); render(); }
      }, [el('b', { text: v.id }), el('span', { text: v.name })])))
    });
  }

  function compareSheet() {
    openSheet({
      title: 'Versões na comparação',
      tall: true,
      onClose: render,
      content: (sheetBody) => {
        bible.BIBLE_VERSIONS.forEach((v) => {
          const input = el('input', { type: 'checkbox', checked: data.settings().compare.includes(v.id) });
          input.addEventListener('change', () => {
            const set = new Set(data.settings().compare);
            if (input.checked) set.add(v.id); else set.delete(v.id);
            data.setSettings({ compare: bible.BIBLE_VERSIONS.map((x) => x.id).filter((id) => set.has(id)) });
          });
          sheetBody.appendChild(el('label', { class: 'option' }, [input, el('b', { text: v.id }), el('span', { text: v.name })]));
        });
      }
    });
  }

  function licensesSheet() {
    openSheet({
      title: 'Versões e licenças',
      tall: true,
      content: (sheetBody) => {
        bible.BIBLE_VERSIONS.forEach((v) => sheetBody.appendChild(el('div', { class: 'license' }, [
          el('b', { text: `${v.id} — ${v.name}` }), el('p', { class: 'muted small', text: v.attribution })
        ])));
        sheetBody.appendChild(el('div', { class: 'license' }, [
          el('b', { text: 'Referências cruzadas' }), el('p', { class: 'muted small', text: XREF_ATTRIBUTION })
        ]));
      }
    });
  }

  async function backup() {
    await data.flush();
    const date = new Date().toISOString().slice(0, 10);
    try {
      await shareFile(`QuickVerse backup ${date}`, 'json', data.backupJson());
    } catch (error) {
      console.error(error);
      toast('Não foi possível criar o backup');
    }
  }

  async function restore() {
    const file = await pickTextFile();
    if (!file) return;
    if (file.error) return toast('Arquivo grande demais');
    let preview = null;
    try { preview = JSON.parse(file.text); } catch (error) { /* tratado abaixo */ }
    if (preview?.format === 'quickverse-backup' && !(await confirmDialog('Restaurar este backup? Os itens que você já tem continuam; só entram os que faltam.', { ok: 'Restaurar' }))) return;
    const result = data.importShare(file.text);
    if (!result.ok) return toast(result.reason === 'plan' ? 'Planos de leitura ainda não existem no celular' : 'Arquivo inválido');
    toast(result.kind === 'backup' ? `Backup restaurado (${result.count} itens novos)` : `Importado: “${result.name || 'sem título'}” (veja em Estudo)`);
    onDataChanged();
  }

  render();
  return { refresh: render };
}
