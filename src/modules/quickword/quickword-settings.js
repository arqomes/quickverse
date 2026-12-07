// src/modules/quickword/quickword-settings.js - Configurações e Apoiar do QuickWord
//
// Configurações: tema e idioma da aplicação, cor de destaque, leitura (tamanho, fonte,
// entrelinha, camadas), editor (cor da folha, fonte, tamanho) e voz.
// Apoiar: formas de apoiar o projeto (src/shared/data/support.json) e outras ajudas.
// Carregado antes de quickword-renderer.js, que chama window.QWSettings.create(ctx).
(() => {
  // Cores de destaque ('' = a do tema)
  const ACCENTS = ['', '#e07b39', '#d4a017', '#c0392b', '#c2185b', '#8e44ad', '#3f6fd8', '#1f8a9e', '#2e9d5b', '#6d7f8c'];

  // Cores da folha do editor: [nome, fundo, cor do texto (opcional)].
  // As de leitura (sépia, cinza, escuras) cansam menos a vista do que o branco.
  // Paleta partilhada com o leitor de documentos do app Android (src/shared/data/reading-papers.js)
  const PAPERS = window.QWReadingPapers.PAPERS;
  /** Sem escolha feita: folha escura no tema escuro, creme nos outros (nunca branco) */
  const defaultPaper = () => (document.documentElement.dataset.appTheme === 'dark' ? '#2b2d31' : '#f8f1e1');
  const inkFor = (paper) => PAPERS.find(([, color]) => color === String(paper).toLowerCase())?.[2] || null;

  /** Luminância relativa (0 escuro … 1 claro) */
  function luminance(hex) {
    const m = /^#?([0-9a-f]{6})$/i.exec(hex || '');
    if (!m) return 1;
    const n = parseInt(m[1], 16);
    const ch = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => {
      const c = v / 255;
      return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
    });
    return 0.2126 * ch[0] + 0.7152 * ch[1] + 0.0722 * ch[2];
  }

  function lighten(hex, amount) {
    const m = /^#?([0-9a-f]{6})$/i.exec(hex || '');
    if (!m) return hex;
    const n = parseInt(m[1], 16);
    const mix = (v) => Math.round(v + (255 - v) * amount);
    return `#${[(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => mix(v).toString(16).padStart(2, '0')).join('')}`;
  }

  function create(ctx) {
    const { api, el, t, toast, getBoot, getState, saveState, onReaderChanged, openShare } = ctx;
    let voicesInfo = null;
    let speechPrefs = null;

    // ---------- aplicar as preferências ----------
    function applyPrefs() {
      const state = getState();
      let style = document.getElementById('qw-prefs');
      if (!style) {
        style = document.createElement('style');
        style.id = 'qw-prefs';
        document.body.appendChild(style);   // depois do tema dinâmico: tem prioridade
      }
      const rules = [];
      if (state.accent) rules.push(`:root { --accent: ${state.accent}; --accent-hover: ${lighten(state.accent, 0.18)}; }`);
      const paper = state.editorPaper || defaultPaper();
      const dark = luminance(paper) < 0.3;
      rules.push(`:root {
        --paper: ${paper};
        --paper-ink: ${inkFor(paper) || (dark ? '#ece8e1' : '#1d1d1f')};
        --paper-muted: ${dark ? '#a9a39a' : '#6b6560'};
        --paper-quote: ${dark ? 'rgba(255,255,255,.06)' : '#f6efe6'};
        --paper-heading: ${dark ? '#f0a46b' : '#8a3b12'};
        --paper-font: "${state.editorFont || 'Georgia'}", Georgia, serif;
        --paper-size: ${state.editorSize || 17}px;
      }`);
      style.textContent = rules.join('\n');
      document.documentElement.classList.toggle('paper-dark', dark);
      const reader = document.getElementById('reader');
      if (reader) {
        if (state.readerFont) reader.style.setProperty('--qw-reader-font', `"${state.readerFont}", Georgia, serif`);
        else reader.style.removeProperty('--qw-reader-font');
        reader.style.setProperty('--qw-line', String(state.lineHeight || 1.7));
        reader.style.setProperty('--qw-font', `${state.fontSize}px`);
      }
    }

    function set(partial, { rerender = false, reader = false } = {}) {
      saveState(partial);
      applyPrefs();
      if (reader) onReaderChanged?.(partial);
      if (rerender) renderSettings();
    }

    // ---------- controlos ----------
    const panel = (icon, titleKey, descKey, children, id) => el('section', { class: 'panel settings-panel', id }, [
      el('div', { class: 'settings-panel-head' }, [
        el('span', { class: 'stat-icon', icon }),
        el('div', {}, [el('h3', { text: t(titleKey) }), descKey ? el('p', { text: t(descKey) }) : null])
      ]),
      ...children
    ]);
    const row = (labelKey, control, hintKey) => el('div', { class: 'settings-row' }, [
      el('div', { class: 'settings-label' }, [el('span', { text: t(labelKey) }), hintKey ? el('small', { text: t(hintKey) }) : null]),
      el('div', { class: 'settings-control' }, control)
    ]);
    function toggle(id, checked, onChange) {
      const input = el('input', { type: 'checkbox', id, class: 'switch' });
      input.checked = checked;
      input.addEventListener('change', () => onChange(input.checked));
      return input;
    }
    function range(id, value, min, max, step, format, onInput) {
      const out = el('span', { class: 'settings-value', text: format(value) });
      const input = el('input', { type: 'range', id, min, max, step, value });
      input.addEventListener('input', () => { out.textContent = format(Number(input.value)); onInput(Number(input.value)); });
      return [input, out];
    }
    function select(id, options, value, onChange) {
      const node = el('select', { id }, options.map(([v, label, style]) => el('option', { value: v, text: label, style })));
      node.value = value;
      node.addEventListener('change', () => onChange(node.value));
      return node;
    }

    // ---------- Configurações ----------
    async function renderSettings() {
      const root = document.getElementById('settings-page');
      if (!root) return;
      const boot = getBoot();
      const state = getState();
      if (!voicesInfo) [voicesInfo, speechPrefs] = await Promise.all([api.ttsVoices(), api.ttsGetPrefs()]);
      const scroll = root.scrollTop;
      root.innerHTML = '';

      // Aparência
      const themeCards = el('div', { class: 'theme-cards' }, boot.appThemes.map((theme) => el('button', {
        class: `theme-card${boot.theme === theme.id ? ' active' : ''}`, type: 'button', 'data-app-theme': theme.id,
        onclick: async () => {
          boot.theme = theme.id;
          await api.updateAppConfig({ theme: theme.id });
          renderSettings();
        }
      }, [
        el('span', { class: 'theme-preview', style: `background:${theme.colors.bg}` }, [
          el('span', { class: 'theme-preview-side', style: `background:${theme.colors.header}` }),
          el('span', { class: 'theme-preview-card', style: `background:${theme.colors.surface}` }, [
            el('span', { class: 'theme-preview-line', style: `background:${theme.colors.text}` }),
            el('span', { class: 'theme-preview-line short', style: `background:${theme.colors.text}` }),
            el('span', { class: 'theme-preview-dot', style: `background:${state.accent || theme.colors.accent}` })
          ])
        ]),
        el('span', { class: 'theme-name', text: t(`qw.settings.theme.${theme.id}`) })
      ])));
      const accents = el('div', { class: 'ce-swatches settings-accents' }, ACCENTS.map((color) => el('button', {
        class: `ce-swatch${(state.accent || '') === color ? ' active' : ''}${color ? '' : ' default'}`, type: 'button', 'data-accent': color || 'default',
        title: color ? color : t('qw.settings.accentDefault'),
        style: color ? `background:${color}` : '',
        onclick: () => set({ accent: color }, { rerender: true })
      })));
      const language = select('settings-language', [['pt', 'Português'], ['en', 'English'], ['es', 'Español']], boot.language, async (value) => {
        if (value === boot.language) return;
        toast(t('qw.settings.languageReload'));
        await api.updateAppConfig({ language: value });
      });

      // Leitura
      const [sizeInput, sizeOut] = range('settings-font-size', state.fontSize, 12, 30, 1, (v) => `${v}px`, (v) => set({ fontSize: v }));
      const [lineInput, lineOut] = range('settings-line', state.lineHeight || 1.7, 1.3, 2.4, 0.05, (v) => v.toFixed(2), (v) => set({ lineHeight: v }));
      const readerFont = select('settings-reader-font', [['', t('qw.settings.fontDefault')], ...boot.readerFonts.map((f) => [f, f, `font-family:"${f}"`])], state.readerFont || '', (v) => set({ readerFont: v }));
      const sample = el('p', { class: 'settings-sample', id: 'settings-reader-sample', text: t('qw.settings.readerSample') });
      const syncSample = () => {
        sample.style.fontFamily = state.readerFont ? `"${state.readerFont}", Georgia, serif` : '';
        sample.style.fontSize = `${getState().fontSize}px`;
        sample.style.lineHeight = String(getState().lineHeight || 1.7);
      };
      [sizeInput, lineInput].forEach((input) => input.addEventListener('input', syncSample));
      readerFont.addEventListener('change', () => { state.readerFont = readerFont.value; syncSample(); });
      syncSample();

      // Editor: cor da folha
      const paper = state.editorPaper || defaultPaper();
      const papers = el('div', { class: 'paper-swatches' }, PAPERS.map(([key, color]) => el('button', {
        class: `paper-swatch${paper.toLowerCase() === color ? ' active' : ''}`, type: 'button', 'data-paper': color,
        onclick: () => set({ editorPaper: color }, { rerender: true })
      }, [el('span', { class: 'paper-chip', style: `background:${color}` }), el('span', { text: t(`qw.settings.paper.${key}`) })])));
      const customPaper = el('input', { type: 'color', id: 'settings-paper-custom', value: paper, title: t('qw.card.customColor') });
      customPaper.addEventListener('input', () => { set({ editorPaper: customPaper.value }); preview.style.background = customPaper.value; });
      customPaper.addEventListener('change', () => renderSettings());
      const preview = el('div', { class: 'paper-preview', id: 'paper-preview' }, [
        el('div', { class: 'paper-preview-page' }, [
          el('h4', { text: t('qw.settings.paperPreviewTitle') }),
          el('p', { text: t('qw.settings.paperPreviewText') }),
          el('blockquote', { text: t('qw.settings.readerSample') })
        ])
      ]);
      const editorFont = select('settings-editor-font', boot.editorFonts.map((f) => [f, f, `font-family:"${f}"`]), state.editorFont || 'Georgia', (v) => set({ editorFont: v }));
      const [editorSize, editorSizeOut] = range('settings-editor-size', state.editorSize || 17, 13, 24, 1, (v) => `${v}px`, (v) => set({ editorSize: v }));

      // Voz
      const voiceRows = ['pt', 'en', 'es'].map((lang) => {
        const list = voicesInfo.voices.filter((v) => v.language === lang);
        const node = select(`settings-voice-${lang}`, list.map((v) => [v.id, `${v.name}${v.hd ? ' · HD' : ''}${v.available ? '' : ` (${t('qw.editor.needsHdShort')})`}`]), speechPrefs.voices[lang], async (value) => {
          speechPrefs = await api.ttsSetPrefs({ voices: { [lang]: value } });
        });
        return row(`qw.editor.lang.${lang}`, node);
      });
      const speed = select('settings-speed', [0.8, 0.9, 1, 1.1, 1.25, 1.5].map((s) => [String(s), `${s}×`]), String(speechPrefs.speed), async (value) => {
        speechPrefs = await api.ttsSetPrefs({ speed: Number(value) });
      });

      root.append(
        el('div', { class: 'study-heading' }, [
          el('div', {}, [
            el('div', { class: 'eyebrow', text: t('qw.settings.eyebrow') }),
            el('h1', { text: t('qw.settings.title') }),
            el('p', { text: t('qw.settings.subtitle') })
          ])
        ]),
        el('div', { class: 'settings-grid' }, [
          panel('sparkle', 'qw.settings.appearance', 'qw.settings.appearanceDesc', [
            row('qw.settings.appTheme', themeCards, 'qw.settings.appThemeHint'),
            row('qw.settings.accent', accents),
            row('qw.settings.language', language, 'qw.settings.languageHint')
          ], 'settings-appearance'),
          panel('book', 'qw.settings.reading', 'qw.settings.readingDesc', [
            row('qw.settings.fontSize', [sizeInput, sizeOut]),
            row('qw.settings.readerFont', readerFont),
            row('qw.settings.lineHeight', [lineInput, lineOut]),
            sample,
            row('qw.bible.showSigns', toggle('settings-signs', state.showSigns !== false, (v) => set({ showSigns: v }, { reader: true }))),
            row('qw.xref.title', toggle('settings-xrefs', state.showXrefs !== false, (v) => set({ showXrefs: v }, { reader: true }))),
            row('qw.settings.chapterPanel', toggle('settings-chapter', state.showChapter !== false, (v) => set({ showChapter: v }, { reader: true })))
          ], 'settings-reading'),
          panel('edit', 'qw.settings.editor', 'qw.settings.editorDesc', [
            row('qw.settings.paper', [papers, el('label', { class: 'paper-custom' }, [customPaper, el('span', { text: t('qw.card.customColor') })])]),
            preview,
            row('qw.settings.editorFont', editorFont),
            row('qw.settings.editorSize', [editorSize, editorSizeOut])
          ], 'settings-editor'),
          panel('sound', 'qw.settings.voice', 'qw.settings.voiceDesc', [...voiceRows, row('qw.settings.speed', speed)], 'settings-voice'),
          panel('marker', 'qw.topic.colors', 'qw.topic.colorsDesc', [ctx.topicColorEditor()], 'settings-topics'),
          panel('marker', 'qw.hl.categories', 'qw.hl.categoriesDesc', [ctx.categoryEditor()], 'settings-highlights'),
          syncPanel(),
          updatePanel(),
          backupPanel(),
          panel('library', 'qw.settings.credits', null, [el('p', { class: 'settings-credits', text: t('qw.settings.creditsText') })], 'settings-credits')
        ])
      );
      root.scrollTop = scroll;
    }

    // ---------- Atualizações ----------
    let updateStatus = null;
    function updateText(status) {
      if (!status || status.phase === 'idle') return '';
      if (status.phase === 'unconfigured') return t('update.unconfigured');
      const text = t(`update.status.${status.phase}`, { version: status.newVersion || '', percent: status.percent || 0, error: status.error || '' });
      return status.phase === 'current' && status.contentUpdated ? `${t('update.contentUpdated')} ${text}` : text;
    }
    function paintUpdate() {
      const box = document.getElementById('settings-update-body');
      if (!box || !updateStatus) return;
      const s = updateStatus;
      const date = (iso) => {
        const d = new Date(iso);
        return Number.isNaN(d.getTime()) ? '' : d.toLocaleString(getBoot().dateLocale || undefined, { dateStyle: 'medium', timeStyle: 'short' });
      };
      const content = date(s.content?.version) || t('update.commentariesBuiltIn');
      const action = s.phase === 'available'
        ? el('button', { class: 'btn primary', type: 'button', id: 'update-download', text: t('update.download'), onclick: () => api.updateDownload() })
        : s.phase === 'ready'
          ? el('button', { class: 'btn primary', type: 'button', id: 'update-install', text: t('update.restartNow'), onclick: () => api.updateInstall() })
          : null;
      const check = el('button', { class: 'btn outline', type: 'button', id: 'update-check', text: t('update.checkNow'), onclick: () => { api.updateCheck(); } });
      check.disabled = s.phase === 'checking' || s.phase === 'downloading';
      const auto = toggle('settings-update-auto', s.auto !== false, (v) => api.updateAppConfig({ autoUpdateCheck: v }));
      box.replaceChildren(...[
        row('update.installed', [el('span', { class: 'settings-value', id: 'update-version', text: s.appVersion })]),
        row('update.commentaries', [el('span', { class: 'settings-value', id: 'update-content', text: content })]),
        row('update.auto', [auto], 'update.autoHint'),
        el('div', { class: 'update-actions' }, [check, action]),
        el('p', { class: `update-status ${s.phase}`, id: 'update-status', text: updateText(s) }),
        s.lastCheck ? el('p', { class: 'update-last', text: t('update.lastCheck', { when: date(s.lastCheck) }) }) : null
      ].filter(Boolean));
    }
    function updatePanel() {
      const node = panel('download', 'update.title', 'update.desc', [el('div', { id: 'settings-update-body' })], 'settings-update');
      api.updateState().then((status) => { updateStatus = status; paintUpdate(); });
      return node;
    }
    api.onUpdateStatus((status) => { updateStatus = status; paintUpdate(); });

    // ---------- Cópia de segurança ----------
    let backupState = null;
    function paintBackup() {
      const box = document.getElementById('settings-backup-body');
      if (!box || !backupState) return;
      const s = backupState;
      const date = (iso) => {
        const d = new Date(iso);
        return Number.isNaN(d.getTime()) ? '' : d.toLocaleString(getBoot().dateLocale || undefined, { dateStyle: 'medium', timeStyle: 'short' });
      };
      const exportBtn = el('button', {
        class: 'btn primary', type: 'button', id: 'backup-export', icon: 'download', text: t('backup.export'),
        onclick: async () => {
          const result = await api.backupExport();
          if (result?.ok) toast(t('backup.saved'));
          else if (!result?.canceled) toast(t('backup.failed'), 4000);
        }
      });
      const restoreBtn = el('button', {
        class: 'btn outline', type: 'button', id: 'backup-restore', icon: 'upload', text: t('backup.restore'),
        onclick: async () => {
          const result = await api.backupRestore();
          if (result?.ok) toast(t('backup.restarting'), 6000);
          else if (!result?.canceled) toast(t(`backup.error.${result?.reason || 'failed'}`), 5000);
        }
      });
      const nowBtn = el('button', {
        class: 'btn outline', type: 'button', id: 'backup-now', text: t('backup.now'),
        onclick: async () => {
          const result = await api.backupNow();
          if (result?.state) { backupState = result.state; paintBackup(); }
          toast(t(result?.ok ? 'backup.saved' : 'backup.failed'), result?.ok ? 2200 : 4000);
        }
      });
      const folderBtn = el('button', { class: 'btn outline', type: 'button', id: 'backup-folder', icon: 'folder', text: t('backup.openFolder'), onclick: () => api.backupOpenFolder() });
      const auto = toggle('settings-backup-auto', s.auto !== false, (v) => api.updateAppConfig({ autoBackup: v }));
      box.replaceChildren(
        el('div', { class: 'update-actions' }, [exportBtn, restoreBtn]),
        row('backup.auto', [auto], null),
        el('p', { class: 'update-last', text: t('backup.autoHint', { count: s.keep }) }),
        row('backup.lastAuto', [el('span', { class: 'settings-value', id: 'backup-last', text: s.lastAuto ? date(s.lastAuto) : t('backup.never') })]),
        el('p', { class: 'update-last backup-dir', id: 'backup-dir', text: s.dir }),
        el('div', { class: 'update-actions' }, [nowBtn, folderBtn])
      );
    }
    function backupPanel() {
      const node = panel('download', 'backup.title', 'backup.desc', [el('div', { id: 'settings-backup-body' })], 'settings-backup');
      api.backupState().then((state) => { backupState = state; paintBackup(); });
      return node;
    }
    api.onBackupState((state) => { backupState = state; paintBackup(); });

    // ---------- Celular (sincronização pela rede local) ----------
    let syncState = null;
    let syncQr = '';
    function paintSync() {
      const box = document.getElementById('settings-sync-body');
      if (!box || !syncState) return;
      const s = syncState;
      const date = (iso) => {
        const d = new Date(iso);
        return Number.isNaN(d.getTime()) ? '' : d.toLocaleString(getBoot().dateLocale || undefined, { dateStyle: 'medium', timeStyle: 'short' });
      };
      const pair = async () => {
        const result = await api.syncPair();
        syncQr = result?.qr || '';
        syncState = result;
        paintSync();
      };
      if (!s.enabled) {
        box.replaceChildren(
          el('p', { class: 'update-last', text: t('sync.intro') }),
          el('div', { class: 'update-actions' }, [
            el('button', { class: 'btn primary', type: 'button', id: 'sync-enable', icon: 'link', text: t('sync.enable'), onclick: pair })
          ])
        );
        return;
      }
      const devices = s.devices.length
        ? el('ul', { class: 'sync-devices' }, s.devices.map((d) => el('li', {}, [
          el('span', { text: d.name || t('sync.unnamed') }),
          el('small', { text: d.lastSync ? t('sync.lastSync', { when: date(d.lastSync) }) : '' }),
          el('button', {
            class: 'btn btn-ghost icon-only', type: 'button', icon: 'trash', title: t('sync.forget'), 'aria-label': t('sync.forget'),
            onclick: async () => { syncState = await api.syncForgetDevice(d.id); paintSync(); }
          })
        ])))
        : el('p', { class: 'update-last', text: t('sync.noDevices') });
      const showQr = syncQr && s.running;
      box.replaceChildren(
        el('div', { class: 'sync-pairing' }, [
          showQr ? el('img', { class: 'sync-qr', src: syncQr, alt: t('sync.qrAlt'), width: 200, height: 200 }) : null,
          el('div', { class: 'sync-pairing-text' }, [
            el('p', { text: showQr ? t('sync.scanHint') : t(s.running ? 'sync.running' : 'sync.notRunning', { error: s.error || '' }) }),
            showQr && s.code ? el('p', { class: 'sync-code' }, [el('small', { text: t('sync.codeLabel') }), el('code', { id: 'sync-code', text: s.code })]) : null,
            !s.hosts.length ? el('p', { class: 'error-text', text: t('sync.noNetwork') }) : null,
            el('p', { class: 'update-last', text: t('sync.sameWifi') })
          ])
        ]),
        el('div', { class: 'update-actions' }, [
          !showQr ? el('button', { class: 'btn primary', type: 'button', id: 'sync-show-qr', text: t('sync.showQr'), onclick: pair }) : null,
          el('button', {
            class: 'btn outline', type: 'button', id: 'sync-new-key', text: t('sync.newKey'), title: t('sync.newKeyHint'),
            onclick: async () => { await api.syncNewKey(); await pair(); toast(t('sync.newKeyDone')); }
          }),
          el('button', {
            class: 'btn outline', type: 'button', id: 'sync-disable', text: t('sync.disable'),
            onclick: async () => { syncState = await api.syncDisable(); syncQr = ''; paintSync(); }
          })
        ].filter(Boolean)),
        el('h4', { class: 'sync-devices-title', text: t('sync.devices') }),
        devices
      );
    }
    function syncPanel() {
      const node = panel('link', 'sync.title', 'sync.desc', [el('div', { id: 'settings-sync-body' })], 'settings-sync');
      api.syncState().then((state) => { syncState = state; paintSync(); });
      return node;
    }
    api.onSyncState((state) => { syncState = state; paintSync(); });

    // ---------- Apoiar ----------
    function renderSupport() {
      const root = document.getElementById('support-page');
      if (!root) return;
      const { support } = getBoot();
      root.innerHTML = '';
      const card = (icon, titleKey, textKey, actions, id, extra = '') => el('section', { class: `panel support-card ${extra}`, id }, [
        el('span', { class: 'stat-icon', icon }),
        el('h3', { text: t(titleKey) }),
        el('p', { text: t(textKey) }),
        el('div', { class: 'support-actions' }, actions)
      ]);
      const donate = support.donate.map((d) => el('button', {
        class: 'btn primary', type: 'button', 'data-donate': d.id, icon: d.kind === 'url' ? 'external' : 'copy',
        text: d.kind === 'url' ? d.label : `${d.label}: ${d.value}`,
        onclick: async () => {
          if (d.kind === 'url') await api.supportOpen(d.id);
          else { api.copy(d.value); toast(t('qw.support.copied', { label: d.label })); }
        }
      }));

      root.append(
        el('div', { class: 'support-hero' }, [
          el('div', { class: 'support-hero-icon', icon: 'heart' }),
          el('div', {}, [
            el('div', { class: 'eyebrow', text: t('qw.support.eyebrow') }),
            el('h1', { text: t('qw.support.title') }),
            el('p', { text: t('qw.support.intro') })
          ])
        ]),
        el('div', { class: 'support-grid' }, [
          donate.length ? card('heart', 'qw.support.donateTitle', 'qw.support.donateText', donate, 'support-donate', 'featured') : null,
          card('sparkle', 'qw.support.prayTitle', 'qw.support.prayText', [], 'support-pray'),
          card('share', 'qw.support.recommendTitle', 'qw.support.recommendText', [
            el('button', { class: 'btn outline', type: 'button', id: 'support-recommend', icon: 'copy', text: t('qw.support.recommendCopy'), onclick: () => { api.copy(t('qw.support.recommendMessage')); toast(t('qw.bible.copied')); } })
          ], 'support-recommend-card'),
          card('image', 'qw.support.shareTitle', 'qw.support.shareText', [
            el('button', { class: 'btn outline', type: 'button', id: 'support-share', icon: 'share', text: t('qw.support.shareButton'), onclick: () => openShare() })
          ], 'support-share-card'),
          support.email ? card('mail', 'qw.support.feedbackTitle', 'qw.support.feedbackText', [
            el('button', { class: 'btn outline', type: 'button', id: 'support-email', icon: 'mail', text: t('qw.support.feedbackButton'), onclick: () => api.supportOpen('email') })
          ], 'support-feedback') : null,
          support.website ? card('globe', 'qw.support.siteTitle', 'qw.support.siteText', [
            el('button', { class: 'btn outline', type: 'button', id: 'support-site', icon: 'external', text: t('qw.support.siteButton'), onclick: () => api.supportOpen('website') })
          ], 'support-site') : null
        ]),
        el('p', { class: 'support-thanks', text: t('qw.support.thanks') })
      );
    }

    return { applyPrefs, renderSettings, renderSupport, PAPERS };
  }

  // Seletor da cor da folha, usado na barra do editor e no leitor de documentos
  /** Cor escura? (para escrever o "Aa" de exemplo com contraste) */
  function isDarkColor(hex) {
    const n = parseInt(String(hex).replace('#', ''), 16);
    if (Number.isNaN(n)) return false;
    return (0.299 * ((n >> 16) & 255) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255)) < 110;
  }

  /** Cor de leitura da folha (sépia, cinza, escura...), à mão na barra do editor */
  function paperPicker({ el, t, getPaper, setPaper }) {
    const chip = el('span', { class: 'paper-chip', style: `background:${getPaper()}` });
    const button = el('button', { class: 'tool-btn paper-btn', type: 'button', title: t('qw.editor.paperTitle') }, [chip, t('qw.editor.paper')]);
    let popup = null;
    const close = () => {
      popup?.remove();
      popup = null;
      document.removeEventListener('mousedown', outside, true);
    };
    const outside = (event) => { if (popup && !popup.contains(event.target) && !button.contains(event.target)) close(); };
    button.addEventListener('click', () => {
      if (popup) { close(); return; }
      const current = String(getPaper()).toLowerCase();
      popup = el('div', { class: 'paper-popup' }, [
        el('div', { class: 'paper-popup-title', text: t('qw.editor.paperTitle') }),
        el('div', { class: 'paper-swatches' }, PAPERS.map(([key, color, ink]) => el('button', {
          class: `paper-swatch${current === color ? ' active' : ''}`, type: 'button',
          onclick: (event) => {
            setPaper(color);
            chip.style.background = color;
            const picked = event.currentTarget;
            popup.querySelectorAll('.paper-swatch').forEach((node) => node.classList.toggle('active', node === picked));
          }
        }, [
          el('span', { class: 'paper-chip', style: `background:${color};color:${ink || (isDarkColor(color) ? '#ece8e1' : '#1d1d1f')}`, text: 'Aa' }),
          el('span', { text: t(`qw.settings.paper.${key}`) })
        ])))
      ]);
      document.body.appendChild(popup);
      const box = button.getBoundingClientRect();
      popup.style.top = `${box.bottom + 6}px`;
      popup.style.left = `${Math.max(8, Math.min(window.innerWidth - popup.offsetWidth - 8, box.right - popup.offsetWidth))}px`;
      setTimeout(() => document.addEventListener('mousedown', outside, true), 0);
    });
    return button;
  }

  window.QWSettings = { create, PAPERS, defaultPaper, paperPicker };
})();
