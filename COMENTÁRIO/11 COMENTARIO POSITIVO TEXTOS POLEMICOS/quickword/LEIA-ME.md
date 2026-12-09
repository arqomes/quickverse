# QuickWord — Comentário Bíblico Positivo dos 46 Textos Polêmicos

Pacote completo de temas prontos para importar no aplicativo **QuickWord** (formato `.qwshare`, versão 1, `kind: theme`), derivado do livro *Comentário Bíblico Positivo dos Principais Textos Polêmicos das Escrituras* — com materiais fornecidos e expressamente autorizados pelo **Prof. Azenilto G. Brito** (*Canal Sola Scriptura* / Acervo *Sétimo Dia*).

## O Que Está na Pasta `export\`

* **`00-TODOS-46-TEXTOS-POLEMICOS.qwshare`** — **Tema Mestre (importação em 1 toque):** reúne os **46 versículos-âncora** mais polêmicos da Bíblia (de `Gênesis 2:3` a `Apocalipse 22:18`) em um único tema, encerrando cada nota com `[Comentário — Acervo do Prof. Azenilto G. Brito.]`.
* **`01-genesis-1-2.qwshare` até `46-apocalipse-22-18.qwshare`** — **46 Temas Individuais Completos (230 notas ao todo):** cada tema traz **5 notas** em versículos distintos, seguindo sempre a mesma progressão:
  1. **Comentário principal** (versículo-âncora: o que o texto realmente ensina);
  2. **Contexto do texto** (o enquadramento imediato do capítulo);
  3. **Fatos vs. hipóteses** (distinguindo com clareza o que sabemos com certeza histórica daquilo sobre o que ainda não há informação definitiva, citando hipóteses sérias);
  4. **Harmonia bíblica** (como o texto se integra ao conjunto das Escrituras);
  5. **Aplicação e ponto-chave** (síntese serena e prática).

## Cores por Seção Bíblica

* **Teal (`teal`)** — Parte I: Antigo Testamento (`01` a `10`)
* **Azul (`blue`)** — Parte II: Evangelhos e Atos (`11` a `23`) e Tema Mestre (`00`)
* **Roxo (`purple`)** — Parte III: Epístolas Paulinas (`24` a `37`)
* **Laranja (`orange`)** — Parte IV: Hebreus, Epístolas Gerais e Apocalipse (`38` a `46`)

## Como Revalidar ou Reexportar

As fontes editáveis ficam em `fichas\*.json`. Caso ajuste qualquer nota no futuro, execute nesta pasta:

```bash
python _build_qwshare.py
```

O script valida automaticamente formato de referência (`Livro C:V`), nomes oficiais dos livros bíblicos, ausência de repetições, texto simples sem Markdown ou quebras de linha, aspas curvas, tamanho entre 60 e 150 palavras e colchete final de fonte, regenerando todos os **47 arquivos `.qwshare`** em `export\`.
