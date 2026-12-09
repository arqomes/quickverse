# QuickVerse e QuickWord

Estudo bíblico rápido no computador (Windows e Linux). São dois programas num só instalador:

- **QuickVerse** — uma janela pequena que mostra na hora o versículo que acabou de copiar.
- **QuickWord** — a Bíblia completa para ler, comparar, pesquisar, estudar, escrever e projetar.

Há também um **app Android** (celular e tablet) que se sincroniza com o computador pela rede Wi‑Fi.

Funciona sem internet, em português, inglês e espanhol.

**[⬇ Descarregar a versão mais recente](https://github.com/arqomes/quickverse/releases/latest)**

*English summary at the [end of this page](#english).*

![QuickWord a mostrar João 3 com referências cruzadas e o painel do capítulo](docs/quickword-joao3.png)

---

## Instalar

### Windows

1. Abra a página de [lançamentos](https://github.com/arqomes/quickverse/releases/latest) e descarregue `QuickVerse-Setup-<versão>.exe`.
2. Execute o ficheiro e siga o assistente. O Windows pode mostrar um aviso por o instalador não ter assinatura digital; escolha **Mais informações → Executar assim mesmo**.
3. Ficam dois atalhos: **QuickVerse** e **QuickWord**.

Requisitos: Windows 10 ou 11 (64 bits) e cerca de 1 GB de espaço em disco.

### Android

1. No celular ou tablet, abra a página de [lançamentos](https://github.com/arqomes/quickverse/releases/latest) e descarregue `QuickVerse-Android-<versão>.apk`.
2. Abra o ficheiro. Na primeira vez, o Android pede para permitir a instalação de apps desta origem; autorize e continue.
3. Para atualizar, instale o APK novo por cima: os seus dados ficam.

### Linux (Ubuntu)

Na página de [lançamentos](https://github.com/arqomes/quickverse/releases/latest) há duas opções (64 bits):

- **`quickverse_<versão>_amd64.deb`** (Ubuntu, Debian, Linux Mint): abra o ficheiro com o instalador de aplicações, ou no terminal:
  ```bash
  sudo apt install ./quickverse_<versão>_amd64.deb
  ```
- **`QuickVerse-<versão>.AppImage`** (qualquer distribuição, sem instalar): dê permissão de execução e abra-o:
  ```bash
  chmod +x QuickVerse-<versão>.AppImage
  ./QuickVerse-<versão>.AppImage
  ```
  No Ubuntu 22.04 ou mais recente, o AppImage precisa do pacote `libfuse2` (`sudo apt install libfuse2t64` no 24.04, `libfuse2` no 22.04).

O atalho global **Ctrl + Alt + A** precisa de uma sessão X11: no ecrã de entrada do Ubuntu, escolha **Ubuntu em Xorg**. Em Wayland, o QuickWord funciona normalmente, mas o atalho pode não responder.

### Atualizações

A partir da versão 1.1.0 não é preciso desinstalar nada. O programa verifica sozinho se há novidades (ao abrir e de 6 em 6 horas):

- **Comentários novos** são descarregados e aparecem logo, sem reiniciar.
- **Versão nova do programa**: aparece um aviso; escolha **Descarregar** e depois **Reiniciar e instalar**.

As suas notas, destaques, documentos e sermões são mantidos. Para verificar à mão: **Configurações → Atualizações → Verificar agora**, ou clique com o botão direito no ícone junto ao relógio.

---

## QuickVerse — o versículo na hora

<img src="docs/quickverse.png" alt="Janela do QuickVerse com João 3:16" width="420">

1. Em qualquer programa (navegador, Word, PDF), selecione e copie uma referência, por exemplo `João 3:16`, `Sl 23` ou `Rm 8:28-30`.
2. Carregue em **Ctrl + Alt + A**.
3. O texto aparece numa janela pequena, por cima das outras.

Na barra de baixo pode copiar o texto, ouvi-lo, marcá-lo como favorito, ver o histórico, escolher livro e capítulo à mão e escrever uma nota. A seta junto ao nome abre a mesma passagem no QuickWord.

O QuickVerse fica no ícone junto ao relógio e arranca com o Windows (pode desligar isso nas Configurações).

---

## QuickWord — ler e estudar

### Bíblia

![Comentário verso a verso de Daniel 2](docs/quickword-biblia.png)

- **Ir a uma passagem:** escolha livro e capítulo, ou escreva a referência (`Jo 3:16`).
- **Comparar versões:** em **+ Comparar**, junte outras traduções lado a lado.
- **Referências cruzadas:** aparecem no fim de cada versículo; clique para ver o texto. Com **Referência**, junte as suas próprias a um versículo.
- **Comentário, dicas e alertas:** os ícones no fim do versículo abrem o comentário verso a verso (Daniel e Apocalipse), o comentário de 57 passagens-chave (acervo do Prof. Azenilto G. Brito), dicas de leitura e 30 alertas com correção clara de entendimentos comuns fora de contexto. *(Nota: os comentários estão em revisão e recebem ajustes contínuos.)*
- **Línguas originais:** selecione um versículo e escolha **Original** para ver o hebraico ou o grego, palavra a palavra, com léxico.
- **Destaques e favoritos:** selecione um versículo e escolha uma cor; dê um nome a cada cor nas Configurações.
- **Assuntos:** marque versículos por assunto, cada um com a sua cor, e explore os **Assuntos da Bíblia** (versículos por tema e pelas 28 crenças adventistas).
- **Partilhar:** crie um cartão de imagem com o versículo.

Traduções incluídas: King James Atualizada, Bíblia Livre, Nova Bíblia Viva, Almeida 1911 e Bíblia Livre Para Todos (NT) em português; King James Version, World English Bible e Berean Standard Bible em inglês; Reina-Valera 1909 e Versión Biblia Libre em espanhol.

### Ouvir

![Editor com o comentário de Daniel 2 pronto para ouvir](docs/quickword-editor.png)

O programa lê em voz alta, sem internet:

- um capítulo da Bíblia (botão de som na barra do leitor);
- um comentário: no painel do comentário, **Ouvir no editor** abre o capítulo no Editor com o cursor no versículo; depois carregue em **Ouvir**;
- qualquer texto seu no Editor, incluindo ficheiros **PDF** e **Markdown** que abrir;
- um documento aberto no **Leitor** (PDF, Word, EPUB…), com as referências ditas por extenso.

Pode escolher a voz e a velocidade.

### Estudo

![Página de Estudo](docs/quickword-study.png)

- **Estudos temáticos:** junte versículos por tema.
- **Modo sermão:** prepare e organize sermões.
- **Planos de leitura:** crie uma rotina e marque o que já leu.
- **Léxico bíblico:** procure palavras hebraicas e gregas.
- **Editor:** escreva documentos com formatação, insira versículos e exporte para PDF.

### Leitor de documentos

![Leitor de documentos com um estudo em sépia, a leitura em voz alta e o versículo no painel](docs/quickword-leitor.png)

Abra um **PDF, Word (.docx), EPUB, ODT, TXT, Markdown ou HTML** — pelo botão **Abrir arquivo** ou arrastando o ficheiro para a janela — e leia com todas as referências bíblicas sublinhadas:

- **Passe o rato** por cima de uma referência para ver o versículo; **clique** para o abrir no painel ao lado, com **Abrir na Bíblia**, **Adicionar ao sermão**, **Adicionar a um estudo temático** e **Copiar**.
- **Referências** lista todas as passagens do documento, pela ordem em que aparecem; clique para ir a cada uma.
- **Procurar** no texto, sem distinguir acentos.
- **Ouvir** lê o documento em voz alta a partir do parágrafo do topo (ou do texto selecionado), destacando o parágrafo que está a ser lido.
- **Leitura** muda a cor da folha (sépia, creme, cinza, noite…) para não ler em tela branca; **A− / A+** muda o tamanho do texto.
- O programa lembra onde parou em cada documento. Livros inteiros abrem em poucos segundos.

### Pesquisa e Biblioteca

Procure palavras ou expressões em toda a Bíblia, só num testamento ou num livro. A Biblioteca reúne os seus favoritos, destaques, notas e histórico.

### Escola Sabatina

Leia a lição da semana dentro do programa. Depois de aberta uma vez, fica guardada para estudar sem internet.

### Projeção

![Painel de projeção](docs/quickword-projection.png)

Para a igreja: escolha o segundo ecrã (projetor ou televisão), procure a passagem e clique em **Projetar**. Há pré-visualização, histórico do que já foi projetado, fundo e tipo de letra à escolha, e botões para mostrar só o fundo ou ecrã preto.

---

## App Android

O QuickVerse também está no celular e no tablet, sem internet:

- **Ler:** a Bíblia com as mesmas traduções, comparação de versões, referências cruzadas, destaques e favoritos; **Ouvir** o capítulo em voz alta.
- **Estudo:** sermões, estudos, assuntos, planos de leitura, comentários *(em revisão)*, alertas de entendimentos comuns e a **Escola Sabatina**.
- **Leitor de documentos:** o mesmo do computador — referências ligadas, procura, lista de referências, leitura em voz alta e cor da folha. No gerenciador de arquivos ou no WhatsApp, escolha **Abrir com** ou **Compartilhar → QuickVerse** para abrir um PDF ou documento diretamente.
- **Sincronizar com o computador:** com os dois na mesma rede Wi‑Fi, leia o código QR das **Configurações** do QuickWord. Sermões, estudos, documentos, planos de leitura, favoritos, destaques e referências próprias ficam iguais nos dois.

---

## Perguntas frequentes

**Preciso de internet?** Não, para ler, pesquisar, estudar e ouvir. A internet só é usada para as atualizações, a lição da Escola Sabatina e a voz de alta definição (opcional).

**Onde ficam os meus dados?** No seu computador, na pasta de dados do programa. Nada é enviado para fora.

**Como mudo o idioma ou o tema?** Em **Configurações**: tema claro, escuro ou suave, cor de destaque, tipo e tamanho de letra, e idioma (português, inglês ou espanhol).

**Encontrei um erro ou tenho uma sugestão.** Abra um pedido em [Issues](https://github.com/arqomes/quickverse/issues).

---

## Créditos

Textos hebraico e grego e léxicos: STEPBible.org, Tyndale House (CC BY 4.0). Referências cruzadas: OpenBible.info (CC BY). Vozes: Piper e Kokoro. Tipos de letra dos cartões: Google Fonts (SIL Open Font License).

Desenvolvido por Danilson Gomes.

---

## English

**QuickVerse** shows a Bible verse instantly: copy a reference anywhere (for example `John 3:16`), press **Ctrl + Alt + A**, and the text appears in a small window.

**QuickWord** is a full Bible study app: parallel translations, cross references, Bible commentary *(currently under review)*, Hebrew and Greek with lexicon, search, highlights, reading plans, a document and sermon editor, offline read-aloud, and projection for church services.

The **document reader** opens PDF, Word, EPUB, ODT, TXT, Markdown and HTML files with every Bible reference linked: hover to see the verse, click to open it, list all references, search, listen to the document read aloud, and pick a reading paper colour instead of a white screen.

An **Android app** (phone and tablet) has the Bible, study tools, the same document reader, and syncs with the computer over Wi‑Fi.

It works offline, with the interface in Portuguese, English and Spanish. Since version 1.1.0 the app updates itself and keeps your notes and documents.

**[Download the latest version](https://github.com/arqomes/quickverse/releases/latest)** (Windows 10/11 64-bit, Ubuntu/Linux 64-bit as .deb or AppImage, and the Android APK).
