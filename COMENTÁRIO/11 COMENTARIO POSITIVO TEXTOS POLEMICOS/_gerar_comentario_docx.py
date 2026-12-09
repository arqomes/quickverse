# -*- coding: utf-8 -*-
"""Compila o Comentário Bíblico Positivo (46 textos polêmicos) em Markdown consolidado e Word (.docx)."""
import os
import sys

BASE = os.path.dirname(os.path.abspath(__file__))
PROJETO = os.path.dirname(BASE)
PASTA_PARTES_DOCX = os.path.join(BASE, "Word por Parte")
os.makedirs(PASTA_PARTES_DOCX, exist_ok=True)

sys.path.insert(0, os.path.join(PROJETO, "09 LIVRO APOLOGETICO"))
import _gerar_livro as gl  # reutiliza o motor tipográfico Word validado

from docx.enum.text import WD_ALIGN_PARAGRAPH, WD_BREAK
from docx.shared import Pt

TITULO = "Comentário Bíblico Positivo dos Principais Textos Polêmicos das Escrituras"
SUBTITULO = "Exposição Clara, Construtiva e Honesta de 57 Passagens-Chave — De Gênesis a Apocalipse"

ARQUIVOS = [
    "00-Prefacio-e-Levantamento.md",
    "01-Parte-I-Antigo-Testamento.md",
    "02-Parte-II-Evangelhos-e-Atos.md",
    "03-Parte-III-Epistolas-Paulinas.md",
    "04-Parte-IV-Hebreus-Gerais-Apocalipse.md",
    "05-Conclusao-e-Creditos.md",
]


def capa(doc):
    for _ in range(4):
        doc.add_paragraph()
    p = doc.add_paragraph()
    p.alignment = WD_ALIGN_PARAGRAPH.CENTER
    r = p.add_run(TITULO)
    r.bold = True
    r.font.size = Pt(24)
    r.font.name = gl.FONTE_TITULOS
    r.font.color.rgb = gl.AZUL

    p = doc.add_paragraph()
    p.alignment = WD_ALIGN_PARAGRAPH.CENTER
    p.paragraph_format.space_before = Pt(10)
    p.paragraph_format.space_after = Pt(18)
    r = p.add_run(SUBTITULO)
    r.italic = True
    r.font.size = Pt(12.5)
    r.font.name = gl.FONTE_CORPO
    r.font.color.rgb = gl.CINZA

    for _ in range(2):
        doc.add_paragraph()

    linhas_extra = [
        "**57 Passagens-Chave em Ordem Canônica · Fatos Históricos vs. Hipóteses Prováveis**",
        "**Com materiais fornecidos e expressamente autorizados pelo Prof. Azenilto G. Brito**",
        "*(Canal Sola Scriptura / Acervo Sétimo Dia)*",
        "Novo Acordo Ortográfico · Texto Bíblico Base: Nova Almeida Atualizada (NAA)",
    ]
    for t in linhas_extra:
        p = doc.add_paragraph()
        p.alignment = WD_ALIGN_PARAGRAPH.CENTER
        gl.runs(p, t, tamanho=10.5)

    doc.add_paragraph().add_run().add_break(WD_BREAK.PAGE)


def main():
    partes_md = []
    for fn in ARQUIVOS:
        path = os.path.join(BASE, fn)
        partes_md.append(open(path, encoding="utf-8").read().strip())

    # 1. Consolidado Markdown
    out_md = os.path.join(BASE, "COMENTARIO-POSITIVO-COMPLETO.md")
    with open(out_md, "w", encoding="utf-8") as f:
        f.write("\n\n---\n\n".join(partes_md) + "\n")

    # 2. Livro completo DOCX
    doc = gl.novo_documento("Comentário Bíblico Positivo — Textos Polêmicos", com_indice=True)
    capa(doc)
    gl.sumario(doc)
    for idx, fn in enumerate(ARQUIVOS):
        txt = open(os.path.join(BASE, fn), encoding="utf-8").read()
        gl.adicionar_markdown(doc, txt, quebra_antes_h1=(idx > 0))
    out_docx = os.path.join(BASE, "Comentario-Biblico-Positivo-Textos-Polemicos.docx")
    doc.save(out_docx)

    # 3. DOCX individuais por parte
    for fn in ARQUIVOS:
        nome = os.path.splitext(fn)[0]
        txt = open(os.path.join(BASE, fn), encoding="utf-8").read()
        dp = gl.novo_documento(f"Comentário Bíblico Positivo — {nome}", com_indice=False)
        gl.adicionar_markdown(dp, txt, quebra_antes_h1=False)
        dp.save(os.path.join(PASTA_PARTES_DOCX, f"{nome}.docx"))

    print(f"OK! MD consolidado: {out_md} ({os.path.getsize(out_md):,} bytes)")
    print(f"OK! Word completo:  {out_docx} ({os.path.getsize(out_docx):,} bytes)")
    print(f"OK! Partes Word:    {len(ARQUIVOS)} arquivos em {PASTA_PARTES_DOCX}")


if __name__ == "__main__":
    main()
