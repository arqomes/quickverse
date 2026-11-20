# QuickVerse para Android

App único para celular e tablet (Capacitor 8). Reúne a consulta rápida do QuickVerse e a parte de estudo do QuickWord:

- leitor com 11 versões, comparação lado a lado e busca por referência (`jo 3 16`) ou por palavras;
- comentários verso a verso (os mesmos de `src/shared/data/quickword-commentaries.json`);
- favoritos, destaques em 6 cores e histórico;
- sermões, estudos temáticos e documentos, com **Adicionar a…** no versículo, como no desktop;
- `.qwshare` compatível com o desktop nos dois sentidos, além de backup e restauração;
- **Escola Sabatina** (aba Estudo): lição do dia pela mesma API da Adventech do desktop, com os versículos citados, "Abrir na Bíblia" e "Adicionar a…"; as lições abertas ficam em cache para ler sem internet;
- **Apoiar** (aba Ajustes, também pelo coração no topo): doação e contato, com os dados de `src/shared/data/support.json`, os mesmos do desktop.

O código partilhado com o desktop (`src/shared`: parser de referências, catálogo de livros, versões) entra no app pelo esbuild; não há cópias.

## Comandos (dentro de `mobile/`)

| Comando | O que faz |
|---|---|
| `npm run data` | Converte `../database/*.sqlite` e os comentários em `www/data` (um JSON por livro). Rodar de novo quando chegarem comentários novos. |
| `npm run build` | Gera `www/app.js` e copia HTML/CSS |
| `npm run serve` | Abre em http://localhost:5174 para testar no navegador |
| `npm run sync` | build + copia para o projeto Android |
| `npm run apk` | Compila o APK de teste (`android/app/build/outputs/apk/debug/app-debug.apk`) |
| `npm test` | Testes das referências |

Para o Gradle, `JAVA_HOME` deve apontar para o JDK do Android Studio (`C:\Program Files\Android\Android Studio\jbr`) e `android/local.properties` para o SDK (não vai para o git).

Ícone e abertura: `node scripts/make-icons.js` e depois `npx capacitor-assets generate --android`.

## Dados do usuário

Ficam em arquivos JSON na pasta privada do app (plugin Filesystem): `settings`, `history`, `favorites`, `highlights`, `sermons`, `themes`, `documents`. Sermões, estudos e documentos têm os mesmos campos do QuickWord do desktop.
