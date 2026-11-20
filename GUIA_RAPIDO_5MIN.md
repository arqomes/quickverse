# ⚡ GUIA RÁPIDO - 5 MINUTOS

**Para desenvolvedores apressados que querem integrar tudo rapidamente!**

---

## 🎯 O Que Você Precisa Fazer

### 1️⃣ COPIAR E SUBSTITUIR (2 min)

```bash
# Copie estes arquivos da pasta src/ para o seu projeto:

✅ src/config/config.js                    → Substitua o existente
✅ src/config/themes.js                    → Substitua o existente
✅ src/shared/utils/bible-parser.js        → Substitua o existente
✅ src/modules/modulo1/favoritos-window.js → Substitua o existente
✅ src/modules/modulo1/historico-window.js → Substitua o existente
✨ src/modules/welcome/welcome-window.js   → NOVO! Crie a pasta welcome/
```

---

### 2️⃣ MODIFICAR O main.js (2 min)

**No início do arquivo, adicione:**
```javascript
const WelcomeWindow = require('./modules/welcome/welcome-window');
let welcomeWindow = null;
```

**Dentro de `app.whenReady()`, após `config = ConfigManager.load();`, adicione:**
```javascript
// Janela de boas-vindas (primeira execução)
if (config.firstRun) {
  welcomeWindow = new WelcomeWindow(config);
  welcomeWindow.create();
  config.firstRun = false;
  ConfigManager.save(config);
}
```

---

### 3️⃣ MODIFICAR O modulo1.html (1 min)

**Dentro do painel de configurações (`.settings-content`), antes do botão "Fechar", adicione:**

```html
<!-- Sobre o Aplicativo -->
<div class="settings-section" style="margin-bottom: 20px;">
  <h3 style="color: var(--accent); margin-bottom: 12px;">ℹ️ Sobre</h3>
  <div style="background: rgba(255,255,255,0.05); padding: 16px; border-radius: 8px;">
    <p><strong>Estudo Bíblico Assistido</strong></p>
    <p style="font-size: 13px; opacity: 0.8;">📦 Versão: 1.0</p>
    <p style="font-size: 13px; opacity: 0.8;">👨‍💻 Desenvolvido por: Danilson Gomes</p>
    <hr style="border: none; border-top: 1px solid rgba(255,255,255,0.1); margin: 12px 0;">
    <p style="font-size: 12px;"><strong>📖 Bíblia:</strong> Bíblia Livre</p>
    <p style="font-size: 11px; opacity: 0.7;">Tradução literal de Osvaldo Luiz Ribeiro</p>
    <p style="font-size: 11px; opacity: 0.6;">Começada em 01/07/2023, completada em 05/06/2025</p>
  </div>
</div>

<!-- Suporte -->
<div class="settings-section" style="margin-bottom: 20px;">
  <h3 style="color: var(--accent); margin-bottom: 12px;">🐛 Suporte</h3>
  <button id="btn-report-issue" style="
    width: 100%; background: linear-gradient(135deg, #c83737, #a82d2d);
    border: none; color: white; padding: 12px; border-radius: 6px;
    cursor: pointer; font-weight: 600; font-size: 14px;
  ">
    📧 Enviar Email de Suporte
  </button>
</div>
```

---

### 4️⃣ MODIFICAR O modulo1-renderer.js (1 min)

**No final do arquivo, adicione:**

```javascript
// Botão de relatar problema
document.getElementById('btn-report-issue')?.addEventListener('click', () => {
  const subject = encodeURIComponent('Problema - Estudo Bíblico v1.0');
  const body = encodeURIComponent(`
Olá Danilson,

Encontrei o seguinte problema:

[Descreva aqui]

Versão: 1.0
Sistema: ${navigator.platform}

Atenciosamente,
[Seu nome]
  `);
  window.electronAPI.openExternal(`mailto:arqomes@gmail.com?subject=${subject}&body=${body}`);
  window.electronAPI.showFeedback('✅ Email aberto!');
});
```

---

## ✅ PRONTO!

Agora teste:

```bash
# 1. Delete o config antigo
rm %AppData%/estudo-biblico-assistido/config.json

# 2. Execute
npm start

# 3. Verifique
✅ Janela de boas-vindas aparece?
✅ Temas funcionam? (Escuro, Claro, Elegante)
✅ "Jd 1" mostra capítulo completo?
✅ Botões vermelhos em todas as janelas?
✅ Seção "Sobre" nas configurações?
✅ Botão de email funciona?
```

---

## 🎁 O Que Você Ganhou

- ✨ Janela de boas-vindas profissional
- 🎨 3 temas lindos (Escuro, Claro, Elegante)
- 🐛 Bug de "Jd 1" corrigido
- 🎨 Interface consistente
- ℹ️ Créditos e informações
- 📧 Sistema de suporte

---

## 📚 Precisa de Mais Detalhes?

Consulte:
- **INSTRUCOES_E_MELHORIAS.md** → Guia completo
- **RESUMO_VISUAL.md** → Checklist detalhado
- **VISUALIZACAO_ASCII.md** → Mockups das telas

---

**Tempo total: ~5 minutos** ⏱️  
**Dificuldade: Fácil** 😊

Feito por Danilson Gomes | arqomes@gmail.com
