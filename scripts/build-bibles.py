"""
Gera as bases SQLite das versões bíblicas abertas usadas pelo QuickVerse.

Uso:
    python -I scripts/build-bibles.py <pasta-das-fontes> <pasta-de-saida>

A pasta das fontes deve conter:
    x/<id-ebible>/<id-ebible>_vpl.txt   (pacotes "VPL" do eBible.org, já extraídos)
    x/almeida/                           (módulo SWORD PorAlmeida1911 do CrossWire, extraído)

Cada base criada tem:
    versiculos(id, livro, capitulo, versiculo, texto)  -> livro usa o nome em português
                                                          do catálogo (src/shared/data/book-catalog.js),
                                                          para que a pesquisa da app funcione igual
                                                          em todas as versões.
    metadata(key, value)                                -> nome, língua, licença e créditos.

O módulo SWORD precisa do pacote "pysword" (pip install pysword).
"""
import os
import re
import sqlite3
import sys

# Ordem e nomes iguais ao catálogo da app (book-catalog.js)
BOOKS = [
    ("GEN", "Gênesis"), ("EXO", "Êxodo"), ("LEV", "Levítico"), ("NUM", "Números"),
    ("DEU", "Deuteronômio"), ("JOS", "Josué"), ("JDG", "Juízes"), ("RUT", "Rute"),
    ("1SA", "1 Samuel"), ("2SA", "2 Samuel"), ("1KI", "1 Reis"), ("2KI", "2 Reis"),
    ("1CH", "1 Crônicas"), ("2CH", "2 Crônicas"), ("EZR", "Esdras"), ("NEH", "Neemias"),
    ("EST", "Ester"), ("JOB", "Jó"), ("PSA", "Salmos"), ("PRO", "Provérbios"),
    ("ECC", "Eclesiastes"), ("SNG", "Cânticos"), ("ISA", "Isaías"), ("JER", "Jeremias"),
    ("LAM", "Lamentações"), ("EZK", "Ezequiel"), ("DAN", "Daniel"), ("HOS", "Oséias"),
    ("JOL", "Joel"), ("AMO", "Amós"), ("OBA", "Obadias"), ("JON", "Jonas"),
    ("MIC", "Miquéias"), ("NAM", "Naum"), ("HAB", "Habacuque"), ("ZEP", "Sofonias"),
    ("HAG", "Ageu"), ("ZEC", "Zacarias"), ("MAL", "Malaquias"),
    ("MAT", "Mateus"), ("MRK", "Marcos"), ("LUK", "Lucas"), ("JHN", "João"),
    ("ACT", "Atos"), ("ROM", "Romanos"), ("1CO", "1 Coríntios"), ("2CO", "2 Coríntios"),
    ("GAL", "Gálatas"), ("EPH", "Efésios"), ("PHP", "Filipenses"), ("COL", "Colossenses"),
    ("1TH", "1 Tessalonicenses"), ("2TH", "2 Tessalonicenses"), ("1TI", "1 Timóteo"),
    ("2TI", "2 Timóteo"), ("TIT", "Tito"), ("PHM", "Filemom"), ("HEB", "Hebreus"),
    ("JAS", "Tiago"), ("1PE", "1 Pedro"), ("2PE", "2 Pedro"), ("1JN", "1 João"),
    ("2JN", "2 João"), ("3JN", "3 João"), ("JUD", "Judas"), ("REV", "Apocalipse"),
]
CODE_TO_NAME = dict(BOOKS)
# Códigos alternativos usados em alguns ficheiros VPL
CODE_ALIASES = {"MAR": "MRK", "JOH": "JHN", "PHI": "PHP", "JAM": "JAS", "1JO": "1JN",
                "2JO": "2JN", "3JO": "3JN", "EZE": "EZK", "JOE": "JOL", "NAH": "NAM",
                "SOL": "SNG", "SOS": "SNG"}

VERSIONS = [
    # id app, fonte, nome, língua, licença, créditos
    ("BLP", "vpl:porbr2018", "Bíblia Livre", "pt", "CC BY 4.0",
     "Bíblia Livre © 2018 Diego Santos, Mario Sérgio e Marco Teles. Licença Creative Commons Atribuição 4.0. Fonte: eBible.org."),
    ("BLT", "vpl:porblt", "Bíblia Livre Para Todos (Novo Testamento)", "pt", "CC BY-SA 4.0",
     "Bíblia Livre Para Todos © 2022 Free Bible Ministry, Inc. Licença Creative Commons Atribuição-CompartilhaIgual 4.0. Fonte: eBible.org."),
    ("NBV", "vpl:poronbv", "Nova Bíblia Viva (Biblica Open)", "pt", "CC BY-SA 4.0",
     "Biblica® Open Nova Bíblia Viva © 2007, 2010 Biblica, Inc. Licença Creative Commons Atribuição-CompartilhaIgual 4.0. Fonte: eBible.org."),
    ("ALM1911", "sword:PorAlmeida1911", "Almeida 1911", "pt", "Domínio público (módulo GPL)",
     "Bíblia Sagrada traduzida por João Ferreira de Almeida, reimpressão de 1911. Texto em domínio público; módulo SWORD do CrossWire (GPL)."),
    ("KJV", "vpl:eng-kjv2006", "King James Version", "en", "Public Domain",
     "King James Version (1769). Public domain outside the United Kingdom. Source: eBible.org."),
    ("WEB", "vpl:engwebp", "World English Bible", "en", "Public Domain",
     "World English Bible. Public domain. \"World English Bible\" is a trademark of eBible.org."),
    ("BSB", "vpl:engbsb", "Berean Standard Bible", "en", "Public Domain",
     "Berean Standard Bible. Dedicated to the public domain. Source: eBible.org."),
    ("RV1909", "vpl:spaRV1909", "Reina-Valera 1909", "es", "Dominio público",
     "Reina-Valera 1909. Dominio público. Fuente: eBible.org."),
    ("VBL", "vpl:spavbl", "Versión Biblia Libre", "es", "CC BY-SA 4.0",
     "Versión Biblia Libre © 2018-2020 Free Bible Ministry, Inc. Licencia Creative Commons Atribución-CompartirIgual 4.0. Fuente: eBible.org."),
]

VPL_LINE = re.compile(r"^(\S+)\s+(\d+):(\d+)\s+(.*)$")


def clean_text(text):
    text = text.replace("¶", " ")          # marcas de parágrafo
    text = re.sub(r"\s+", " ", text)
    return text.strip()


def read_vpl(src_dir, ebible_id):
    path = os.path.join(src_dir, "x", ebible_id, f"{ebible_id}_vpl.txt")
    rows = []
    with open(path, encoding="utf-8-sig") as handle:
        for line in handle:
            match = VPL_LINE.match(line.strip())
            if not match:
                continue
            code, chapter, verse, text = match.groups()
            code = CODE_ALIASES.get(code.upper(), code.upper())
            name = CODE_TO_NAME.get(code)
            text = clean_text(text)
            if not name or not text:
                continue          # livros deuterocanónicos / versículos vazios
            rows.append((name, int(chapter), int(verse), text))
    return rows


def read_sword(src_dir, module_name):
    from pysword.modules import SwordModules

    modules = SwordModules(os.path.join(src_dir, "x", "almeida"))
    modules.parse_modules()
    bible = modules.get_bible_from_module(module_name)
    structure = bible.get_structure()
    books = structure.get_books()
    ordered = list(books.get("ot", [])) + list(books.get("nt", []))
    rows = []
    for index, book in enumerate(ordered[:66]):
        name = BOOKS[index][1]
        for chapter in range(1, book.num_chapters + 1):
            for verse in range(1, book.chapter_lengths[chapter - 1] + 1):
                text = bible.get(books=[book.name], chapters=[chapter], verses=[verse], clean=True)
                text = clean_text(text or "")
                if text:
                    rows.append((name, chapter, verse, text))
    return rows


def write_db(out_dir, version_id, rows, meta):
    path = os.path.join(out_dir, f"{version_id}.sqlite")
    if os.path.exists(path):
        os.remove(path)
    conn = sqlite3.connect(path)
    conn.executescript(
        """
        CREATE TABLE versiculos (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          livro TEXT NOT NULL,
          capitulo INTEGER NOT NULL,
          versiculo INTEGER NOT NULL,
          texto TEXT NOT NULL
        );
        CREATE TABLE metadata (key TEXT PRIMARY KEY, value TEXT);
        """
    )
    conn.executemany(
        "INSERT INTO versiculos (livro, capitulo, versiculo, texto) VALUES (?, ?, ?, ?)", rows
    )
    conn.execute("CREATE INDEX idx_ref ON versiculos (livro, capitulo, versiculo)")
    conn.executemany("INSERT INTO metadata (key, value) VALUES (?, ?)", meta.items())
    conn.commit()
    conn.execute("VACUUM")
    conn.close()
    return path


def main():
    if len(sys.argv) < 3:
        print(__doc__)
        sys.exit(1)
    src_dir, out_dir = sys.argv[1], sys.argv[2]
    os.makedirs(out_dir, exist_ok=True)

    for version_id, source, name, language, license_name, attribution in VERSIONS:
        kind, ref = source.split(":", 1)
        rows = read_vpl(src_dir, ref) if kind == "vpl" else read_sword(src_dir, ref)
        books = len({row[0] for row in rows})
        meta = {
            "id": version_id, "name": name, "language": language,
            "license": license_name, "attribution": attribution,
            "source": ref, "books": str(books), "verses": str(len(rows)),
        }
        path = write_db(out_dir, version_id, rows, meta)
        print(f"{version_id:8} {len(rows):6} versículos  {books:2} livros  -> {path}")


if __name__ == "__main__":
    main()
