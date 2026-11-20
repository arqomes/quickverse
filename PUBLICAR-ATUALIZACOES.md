# Publicar atualizações do QuickVerse / QuickWord

Origem: <https://github.com/arqomes/quickverse> (tem de ser **público**).
Tudo é publicado em **Releases**, pelo site do GitHub. O código não precisa de ir para lá.

Há dois tipos de atualização. Quem tem o app instalado recebe ambos sozinho
(ao abrir o app, de 6 em 6 horas, ou em Configurações → Atualizações → Verificar agora).

---

## A. Só comentários (rápido, sem instalador)

Use quando corrigir comentários ou acrescentar livros.

1. Atualize os `.md` nas pastas de `COMENTÁRIO`.
2. Gere os comentários e o pacote:

   ```bash
   npm run commentary
   npm run update:content
   ```

   Para um livro novo noutra pasta, junte-a ao comando `commentary` em `package.json`.
3. Ficam dois ficheiros em `dist/update/`:
   - `content.json`
   - `quickword-commentaries.json`
4. No GitHub, abra a release com a tag **`conteudo`** (ver «Primeira vez», abaixo),
   clique em **Edit**, apague os dois ficheiros antigos e arraste os dois novos.
   Clique em **Update release**.

O app descarrega o novo ficheiro (cerca de 0,5 MB), confere-o e mostra os
comentários novos sem reiniciar.

### Primeira vez: criar a release `conteudo`

1. Releases → **Draft a new release**.
2. **Choose a tag**: escreva `conteudo` → *Create new tag*.
3. Título: `Conteúdo (comentários)`.
4. Arraste os dois ficheiros de `dist/update/`.
5. Marque **Set as a pre-release** (importante: assim nunca é confundida com a
   versão mais recente do app).
6. **Publish release**.

O nome da tag tem de ser exatamente `conteudo`; o app procura os ficheiros aí.

---

## B. Versão nova do app (instalador)

Use quando houver recursos novos ou correções no programa.

1. Aumente a versão em `package.json` (por exemplo `1.0.0` → `1.1.0`).
   Tem de ser sempre maior do que a anterior.
2. Gere o instalador:

   ```bash
   npm run build:win
   ```

3. Em `dist/` ficam os três ficheiros a publicar:
   - `QuickVerse-Setup-<versão>.exe`
   - `QuickVerse-Setup-<versão>.exe.blockmap`
   - `latest.yml`
4. No GitHub: Releases → **Draft a new release**.
   - Tag: `v<versão>` (por exemplo `v1.1.0`), *Create new tag*.
   - Título: `QuickVerse <versão>`; descreva o que mudou.
   - Arraste os três ficheiros. Espere o envio terminar (o `.exe` tem cerca de 460 MB).
   - **Não** marque pré-lançamento. Deixe **Set as the latest release**.
   - **Publish release**.

Quem tem o app vê o aviso «Há uma nova versão», escolhe Descarregar e depois
Reiniciar e instalar. Instala por cima; notas, destaques e documentos mantêm-se.

Notas:
- Não mude os nomes dos ficheiros: o `latest.yml` refere o `.exe` pelo nome.
- O `.blockmap` permite descarregar só as partes que mudaram em relação à versão anterior.
- Linux: `npm run build:linux` gera também `latest-linux.yml`; publique-o junto
  com o `.AppImage` na mesma release. (O `.deb` não se atualiza sozinho.)
- A versão 1.0.0 ainda não tem atualizador: quem a tem precisa de instalar à mão
  a primeira versão publicada aqui. Daí em diante é automático.
- Os comentários também vão dentro do instalador. Se publicar um instalador com
  comentários mais novos do que os da release `conteudo`, o app usa os mais novos.

---

## Conferir

No app: Configurações → Atualizações mostra a versão instalada, a data dos
comentários em uso e o resultado da última verificação.
