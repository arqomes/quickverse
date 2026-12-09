# -*- coding: utf-8 -*-
"""Valida as 46 fichas do Comentário Bíblico Positivo e exporta para QuickWord (.qwshare).

Uso:
    python _build_qwshare.py            # valida e exporta as 46 fichas + tema mestre (46 versículos-âncora)
    python _build_qwshare.py --so-validar
"""
import glob
import io
import json
import os
import re
import sys
from datetime import datetime, timezone

BASE = os.path.dirname(os.path.abspath(__file__))
FICHAS = os.path.join(BASE, "fichas")
EXPORT = os.path.join(BASE, "export")

MIN_PAL, MAX_PAL = 60, 150
REF = re.compile(r"^(?:[123] )?[A-ZÀ-Ý][A-Za-zÀ-ÿ]+(?: [A-Za-zÀ-ÿ]+)* \d+:\d+$")
MD = re.compile(r"(\*\*|__|^#|^\s*[-*] |`)", re.M)

LIVROS = {
    "Gênesis", "Êxodo", "Levítico", "Números", "Deuteronômio", "Josué", "Juízes", "Rute",
    "1 Samuel", "2 Samuel", "1 Reis", "2 Reis", "1 Crônicas", "2 Crônicas", "Esdras",
    "Neemias", "Ester", "Jó", "Salmos", "Provérbios", "Eclesiastes", "Cantares", "Isaías",
    "Jeremias", "Lamentações", "Ezequiel", "Daniel", "Oseias", "Joel", "Amós", "Obadias",
    "Jonas", "Miqueias", "Naum", "Habacuque", "Sofonias", "Ageu", "Zacarias", "Malaquias",
    "Mateus", "Marcos", "Lucas", "João", "Atos", "Romanos", "1 Coríntios", "2 Coríntios",
    "Gálatas", "Efésios", "Filipenses", "Colossenses", "1 Tessalonicenses",
    "2 Tessalonicenses", "1 Timóteo", "2 Timóteo", "Tito", "Filemom", "Hebreus", "Tiago",
    "1 Pedro", "2 Pedro", "1 João", "2 João", "3 João", "Judas", "Apocalipse",
}


def validar(f, d):
    erros = []
    for k in ("numero", "titulo", "parte", "descricao", "refs"):
        if k not in d:
            erros.append(f"falta «{k}»")
    vistos = set()
    for i, r in enumerate(d.get("refs", []), 1):
        ref, nota = r.get("ref", ""), r.get("nota", "")
        n = len(nota.split())
        if not REF.match(ref):
            erros.append(f"ref {i} «{ref}»: formato inválido (esperado «Livro C:V», um só versículo)")
        else:
            livro = ref.rsplit(" ", 1)[0]
            if livro not in LIVROS:
                erros.append(f"ref {i} «{ref}»: livro «{livro}» fora da lista")
        if ref in vistos:
            erros.append(f"ref {i} «{ref}»: repetida no mesmo tema")
        vistos.add(ref)
        if "\n" in nota or "\r" in nota:
            erros.append(f"ref {i} «{ref}»: nota com quebra de linha")
        if MD.search(nota):
            erros.append(f"ref {i} «{ref}»: nota com marcas de markdown")
        if not (MIN_PAL <= n <= MAX_PAL):
            erros.append(f"ref {i} «{ref}»: {n} palavras (permitido {MIN_PAL}-{MAX_PAL})")
        if '"' in nota:
            erros.append(f"ref {i} «{ref}»: aspas retas; usar “ ” e « »")
        if not nota.rstrip().endswith("]"):
            erros.append(f"ref {i} «{ref}»: a nota deve terminar com a fonte entre colchetes [...]")
    if not 4 <= len(d.get("refs", [])) <= 8:
        erros.append(f"{len(d.get('refs', []))} notas (esperado 4-8)")
    return erros


def main():
    so_validar = "--so-validar" in sys.argv
    ficheiros = sorted(glob.glob(os.path.join(FICHAS, "*.json")))
    if not ficheiros:
        sys.exit("sem fichas em " + FICHAS)
    os.makedirs(EXPORT, exist_ok=True)
    agora = datetime.now(timezone.utc).isoformat()
    total_notas = 0
    mau = False
    mestre_refs = []
    mestre_vistos = set()

    for f in ficheiros:
        with io.open(f, encoding="utf-8") as fh:
            d = json.load(fh)
        erros = validar(f, d)
        nome = os.path.basename(f)
        if erros:
            mau = True
            print(f"✗ {nome}")
            for e in erros:
                print("   -", e)
            continue
        total_notas += len(d["refs"])
        pal = [len(r["nota"].split()) for r in d["refs"]]
        print(f"✓ {nome}: {len(d['refs'])} notas, {min(pal)}-{max(pal)} palavras")

        # Coleta a nota principal (primeira ref) para o tema mestre dos 46 textos
        r0 = d["refs"][0]
        if r0["ref"] not in mestre_vistos:
            mestre_vistos.add(r0["ref"])
            mestre_refs.append({"ref": r0["ref"], "note": r0["nota"]})
        else:
            # fallback caso dois temas compartilhem a mesma âncora
            for rc in d["refs"][1:]:
                if rc["ref"] not in mestre_vistos:
                    mestre_vistos.add(rc["ref"])
                    mestre_refs.append({"ref": rc["ref"], "note": rc["nota"]})
                    break

        if so_validar:
            continue
        saida = {
            "format": "quickword-share",
            "version": 1,
            "kind": "theme",
            "exportedAt": agora,
            "data": {
                "name": f"Comentário — {d['titulo']}",
                "description": d["descricao"],
                "color": d.get("cor", "blue"),
                "version": "",
                "refs": [{"ref": r["ref"], "note": r["nota"]} for r in d["refs"]],
            },
        }
        alvo = os.path.join(EXPORT, os.path.splitext(nome)[0] + ".qwshare")
        with io.open(alvo, "w", encoding="utf-8", newline="\n") as out:
            json.dump(saida, out, ensure_ascii=False, indent=2)
            out.write("\n")

    if not so_validar and not mau and mestre_refs:
        mestre = {
            "format": "quickword-share",
            "version": 1,
            "kind": "theme",
            "exportedAt": agora,
            "data": {
                "name": "Comentário — 57 Textos-Chave e Polêmicos (Acervo Prof. Azenilto G. Brito)",
                "description": "Os 57 versículos-âncora mais relevantes e polêmicos da Bíblia (incluindo Atos 15 e 24 passagens paulinas) com comentário claro, transparência histórica e contribuições autorizadas do acervo do Prof. Azenilto G. Brito.",
                "color": "blue",
                "version": "",
                "refs": mestre_refs,
            },
        }
        alvo_mestre = os.path.join(EXPORT, "00-TODOS-46-TEXTOS-POLEMICOS.qwshare")
        with io.open(alvo_mestre, "w", encoding="utf-8", newline="\n") as out:
            json.dump(mestre, out, ensure_ascii=False, indent=2)
            out.write("\n")
        print(f"\n✓ Tema mestre exportado: 00-TODOS-46-TEXTOS-POLEMICOS.qwshare ({len(mestre_refs)} versículos-âncora)")

    print(f"\nTOTAL: {len(ficheiros)} fichas, {total_notas} notas.")
    if mau:
        sys.exit(1)


if __name__ == "__main__":
    main()
