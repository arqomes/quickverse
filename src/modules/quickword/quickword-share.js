// src/modules/quickword/quickword-share.js - Partilha do QuickWord
//
// Duas partes:
//  • Cartão do versículo: editor completo (quickword-card.js) com fontes, tamanho, fundos em
//    imagem (incluídos ou do utilizador) com filtros, cores, molduras e figuras; o cartão
//    copia-se, guarda-se em PNG ou envia-se (WhatsApp, e-mail, X, Facebook, Instagram).
//  • Estudos: exportar/importar temas, sermões e planos num ficheiro .qwshare.
// Carregado antes de quickword-renderer.js, que chama window.QWShare.create(ctx).
(() => {
  const KIND_ICONS = { theme: 'bookmark', sermon: 'mic', plan: 'calendar' };

  function create(ctx) {
    const { api, el, t, toast, showSection, getDefaultVersion, versionOptions } = ctx;

    const card = {
      reference: '',
      version: null,
      data: null      // resposta de getReferenceText
    };
    let tab = 'card';

    const view = () => document.getElementById('share-view');

    // ---------- texto do cartão ----------
    // Os colchetes da KJV ([is]) marcam palavras acrescentadas pelos tradutores: no cartão não aparecem
    const verseText = () => (card.data?.verses || []).map((v) => v.text.trim()).join(' ').replace(/[\[\]]/g, '').replace(/\s+/g, ' ').trim();
    const refLabel = () => (card.data ? `${card.data.label} (${card.data.version})` : '');
    const shareText = () => (card.data ? `“${verseText()}”\n— ${refLabel()}` : '');

    // Editor do cartão (desenho, fundos, fontes, molduras, figuras)
    const editor = window.QWCard.create({
      api, el, t, toast,
      getData: () => (card.data ? { text: verseText(), label: card.data.label, version: card.data.version } : null),
      onDrawn: () => {
        document.querySelectorAll('.share-actions .btn').forEach((button) => { button.disabled = !card.data; });
      }
    });
    const canvasUrl = () => editor.toDataURL();

    async function loadReference() {
      if (!card.reference.trim()) {
        card.data = null;
        return editor.redraw();
      }
      const data = await api.getReferenceText({ reference: card.reference, version: card.version });
      if (!data?.ok) {
        card.data = null;
        toast(t('qw.bible.notFound', { ref: card.reference }));
      } else {
        card.data = data;
        card.version = data.version;
        const select = document.getElementById('share-version');
        if (select) select.value = data.version;
      }
      return editor.redraw();
    }

    const fileName = () => (card.data ? `${card.data.label} ${card.data.version}`.replace(/:/g, '.') : 'QuickWord');

    // ---------- ações ----------
    async function copyImage() {
      if (!card.data) return;
      const result = await api.shareCopyImage(canvasUrl());
      toast(result?.ok ? t('qw.share.imageCopied') : t('qw.error'));
    }

    async function saveImage() {
      if (!card.data) return;
      const result = await api.shareSaveImage({ dataUrl: canvasUrl(), name: fileName() });
      if (result?.ok) toast(t('qw.share.imageSaved'));
    }

    function copyText() {
      if (!card.data) return;
      api.copy(shareText());
      toast(t('qw.bible.copied'));
    }

    async function openTarget(target) {
      if (!card.data) return;
      await api.shareOpen({ target, text: shareText(), subject: refLabel() });
    }

    /** Texto para o X: até 280 caracteres, cortando o versículo e mantendo a referência */
    function xText(limit = 280) {
      const full = shareText();
      if ([...full].length <= limit) return full;
      const tail = `…”\n— ${refLabel()}`;
      const room = limit - [...tail].length - 1;
      const cut = [...verseText()].slice(0, Math.max(0, room)).join('').replace(/[\s,.;:]+\S*$/, '');
      return `“${cut}${tail}`;
    }

    async function shareX() {
      if (!card.data) return;
      await api.shareOpen({ target: 'x', text: xText() });
    }

    // Facebook: a imagem vai para a área de transferência e cola-se na publicação
    async function shareFacebook() {
      if (!card.data) return;
      const copied = await api.shareCopyImage(canvasUrl());
      if (!copied?.ok) { toast(t('qw.error')); return; }
      await api.shareOpen({ target: 'facebook' });
      toast(t('qw.share.facebookHint'), 7000);
    }

    // Instagram: não aceita colar, por isso a imagem fica guardada e escolhe-se em "Criar"
    async function shareInstagram() {
      if (!card.data) return;
      const saved = await api.shareSaveAuto({ dataUrl: canvasUrl(), name: fileName() });
      if (!saved?.ok) { toast(t('qw.error')); return; }
      await api.shareOpen({ target: 'instagram' });
      toast(t('qw.share.instagramHint'), 8000);
    }

    // ---------- interface: cartão ----------
    function renderCard(container = document.getElementById('share-body')) {
      if (!container) return;
      container.innerHTML = '';
      const refInput = el('input', { type: 'text', id: 'share-ref', value: card.reference, placeholder: t('qw.share.refPlaceholder'), autocomplete: 'off' });
      const refForm = el('form', {
        class: 'share-ref-form',
        onsubmit: (event) => {
          event.preventDefault();
          card.reference = refInput.value;
          loadReference();
        }
      }, [refInput, el('button', { class: 'btn', type: 'submit', text: t('qw.share.show') })]);

      const versionSelect = el('select', { id: 'share-version' });
      versionOptions(versionSelect, card.version || getDefaultVersion());
      versionSelect.addEventListener('change', () => {
        card.version = versionSelect.value;
        loadReference();
      });

      const controls = el('div', { class: 'share-controls' }, [
        el('label', { class: 'share-label', text: t('qw.share.reference') }), refForm,
        el('label', { class: 'share-label', text: t('qw.search.version') }), versionSelect
      ]);

      const disabled = !card.data;
      const actions = el('div', { class: 'share-actions' }, [
        el('button', { class: 'btn', id: 'share-copy-image', disabled, icon: 'image', text: t('qw.share.copyImage'), onclick: copyImage }),
        el('button', { class: 'btn btn-ghost', id: 'share-save-image', disabled, icon: 'download', text: t('qw.share.saveImage'), onclick: saveImage }),
        el('button', { class: 'btn btn-ghost', id: 'share-copy-text', disabled, icon: 'copy', text: t('qw.share.copyText'), onclick: copyText }),
        el('button', { class: 'btn btn-ghost', id: 'share-whatsapp', disabled, icon: 'message', text: 'WhatsApp', onclick: () => openTarget('whatsapp') }),
        el('button', { class: 'btn btn-ghost', id: 'share-email', disabled, icon: 'mail', text: t('qw.share.email'), onclick: () => openTarget('email') }),
        el('button', { class: 'btn btn-ghost', id: 'share-x', disabled, title: t('qw.share.xTitle'), icon: 'xlogo', text: 'X', onclick: shareX }),
        el('button', { class: 'btn btn-ghost', id: 'share-facebook', disabled, title: t('qw.share.facebookTitle'), icon: 'facebook', text: 'Facebook', onclick: shareFacebook }),
        el('button', { class: 'btn btn-ghost', id: 'share-instagram', disabled, title: t('qw.share.instagramTitle'), icon: 'camera', text: 'Instagram', onclick: shareInstagram })
      ]);
      const hint = el('p', { class: 'muted small share-hint', text: t('qw.share.imageHint') });

      const previewHead = el('div', { class: 'card-preview-head' }, [
        editor.formatSwitch(),
        el('button', { class: 'btn btn-ghost', id: 'card-reset', type: 'button', title: t('qw.card.resetTitle'), text: `↺ ${t('qw.card.reset')}`, onclick: async () => { if (await api.confirm(t('qw.card.confirmReset'))) editor.reset(); } })
      ]);
      const stage = el('div', { class: 'share-canvas-wrap' });
      const preview = el('div', { class: 'share-preview' }, [previewHead, stage, actions, hint]);
      container.appendChild(el('div', { class: 'share-card-layout' }, [controls, preview]));
      editor.mountPreview(stage);
      editor.mountInspector(controls);
    }

    // ---------- interface: estudos ----------
    async function renderStudies(container = document.getElementById('share-body')) {
      if (!container) return;
      container.innerHTML = '';
      container.appendChild(el('div', { class: 'loading', text: t('qw.loading') }));
      const [themeList, sermonList, planList] = await Promise.all([api.listThemes(), api.listSermons(), api.listPlans()]);
      if (tab !== 'studies') return;
      container.innerHTML = '';

      const importBox = el('div', { class: 'share-import' }, [
        el('div', {}, [el('h3', { text: t('qw.share.importTitle') }), el('p', { class: 'muted', text: t('qw.share.importDesc') })]),
        el('button', { class: 'btn', id: 'share-import', icon: 'download', text: t('qw.share.import'), onclick: () => importFile() })
      ]);

      const group = (kind, title, items, nameOf, metaOf) => el('div', { class: 'share-group' }, [
        el('h3', { icon: KIND_ICONS[kind], text: title }),
        items.length
          ? el('div', { class: 'share-list' }, items.map((item) => el('div', { class: 'share-row' }, [
            el('div', { class: 'share-row-text' }, [
              el('span', { class: 'share-row-name', text: nameOf(item) }),
              el('span', { class: 'muted small', text: metaOf(item) })
            ]),
            el('button', {
              class: 'btn btn-ghost',
              'data-export': `${kind}:${item.id}`,
              icon: 'upload',
              text: t('qw.share.export'),
              onclick: async () => {
                const result = await api.shareExport({ kind, id: item.id });
                if (result?.ok) toast(t('qw.share.exported'));
              }
            })
          ])))
          : el('p', { class: 'muted small', text: t('qw.share.nothing') })
      ]);

      container.appendChild(importBox);
      container.appendChild(el('p', { class: 'muted share-export-intro', text: t('qw.share.exportDesc') }));
      container.appendChild(el('div', { class: 'share-groups' }, [
        group('theme', t('qw.study.themes'), themeList, (x) => x.name || t('qw.theme.untitled'), (x) => t('qw.share.refsCount', { count: typeof x.refs === 'number' ? x.refs : 0 })),
        group('sermon', t('qw.study.sermon'), sermonList, (x) => x.title || t('qw.sermon.untitled'), (x) => x.mainText || ''),
        group('plan', t('qw.study.plans'), planList, (x) => x.name?.trim() || t(`qw.plan.tpl.${x.templateId}`), (x) => `${x.finishedDays}/${x.totalDays}`)
      ]));
    }

    async function importFile(filePath) {
      const result = await api.shareImport(filePath);
      if (result?.canceled) return result;
      if (!result?.ok) {
        toast(t('qw.share.importFailed'));
        return result;
      }
      toast(t('qw.share.imported'));
      if (result.kind === 'theme') ctx.openTheme(result.id);
      if (result.kind === 'sermon') ctx.openSermon(result.id);
      if (result.kind === 'plan') ctx.openPlan(result.id);
      return result;
    }

    // ---------- vista ----------
    function render() {
      const root = view();
      root.innerHTML = '';
      const tabs = el('div', { class: 'share-tabs' }, [
        ['card', t('qw.share.tabCard'), 'image'],
        ['studies', t('qw.share.tabStudies'), 'library']
      ].map(([key, label, icon]) => el('button', {
        icon,
        class: `tab${tab === key ? ' active' : ''}`,
        'data-share-tab': key,
        text: label,
        onclick: () => { tab = key; render(); }
      })));
      root.appendChild(el('div', { class: 'section-header share-top' }, [
        el('button', { class: 'btn btn-ghost', text: t('qw.lex.back'), onclick: () => ctx.showStudyHome() }),
        el('h1', { text: t('qw.study.share') }),
        tabs
      ]));
      const body = el('div', { class: 'share-body', id: 'share-body' });
      root.appendChild(body);
      if (tab === 'card') renderCard(body);
      else renderStudies(body);
    }

    /** Abre a Partilha; com uma referência, prepara logo o cartão dela */
    async function open(options = {}) {
      showSection('study');
      ctx.hideStudyViews();
      view().classList.remove('hidden');
      if (options.tab) tab = options.tab;
      if (options.reference) {
        tab = 'card';
        card.reference = options.reference;
        if (options.version) card.version = options.version;
      }
      if (!card.version) card.version = getDefaultVersion();
      // Um fundo sugerido (ex.: cartão do capítulo) entra no desenho atual
      if (options.design) editor.setDesign(options.design);
      render();
      if (tab === 'card' && card.reference && (options.reference || !card.data)) await loadReference();
    }

    return { open, importFile, draw: () => editor.redraw(), xText, editor, getCard: () => card };
  }

  window.QWShare = { create };
})();
