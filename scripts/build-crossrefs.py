"""Converte as referências cruzadas do OpenBible.info para database/crossrefs.sqlite.

Fonte: https://www.openbible.info/labs/cross-references/ (CC BY, derivadas do
Treasury of Scripture Knowledge, com votos de relevância).

Uso: python -I scripts/build-crossrefs.py <cross_references.txt> <saida.sqlite> [max_por_versiculo]

Ficam só as ligações com votos positivos, ordenadas pelos votos, até ao máximo por versículo.
Os livros guardam-se pela ordem canónica (1 = Gênesis … 66 = Apocalipse).
"""
import sqlite3
import sys
from collections import defaultdict

OSIS = ('Gen Exod Lev Num Deut Josh Judg Ruth 1Sam 2Sam 1Kgs 2Kgs 1Chr 2Chr Ezra Neh Esth Job Ps Prov Eccl Song '
        'Isa Jer Lam Ezek Dan Hos Joel Amos Obad Jonah Mic Nah Hab Zeph Hag Zech Mal Matt Mark Luke John Acts Rom '
        '1Cor 2Cor Gal Eph Phil Col 1Thess 2Thess 1Tim 2Tim Titus Phlm Heb Jas 1Pet 2Pet 1John 2John 3John Jude Rev').split()
ORDER = {code: index + 1 for index, code in enumerate(OSIS)}


def parse_ref(text):
    book, chapter, verse = text.split('.')
    return ORDER[book], int(chapter), int(verse)


def main(source, target, limit=25):
    by_verse = defaultdict(list)
    skipped = 0
    with open(source, encoding='utf-8') as handle:
        next(handle)  # cabeçalho
        for line in handle:
            parts = line.rstrip('\n').split('\t')
            if len(parts) != 3:
                skipped += 1
                continue
            origin, dest, votes = parts
            votes = int(votes)
            if votes <= 0:
                continue
            try:
                start = dest.split('-')[0]
                end = dest.split('-')[1] if '-' in dest else start
                tb, tc, tv = parse_ref(start)
                eb, ec, ev = parse_ref(end)
                if eb != tb:  # intervalo que muda de livro: fica só o início
                    ec, ev = tc, tv
                by_verse[parse_ref(origin)].append((votes, tb, tc, tv, ec, ev))
            except (KeyError, ValueError):
                skipped += 1

    con = sqlite3.connect(target)
    con.execute('DROP TABLE IF EXISTS xref')
    con.execute('DROP TABLE IF EXISTS meta')
    con.execute('''CREATE TABLE xref (
        book INTEGER, chapter INTEGER, verse INTEGER, rank INTEGER,
        to_book INTEGER, to_chapter INTEGER, to_verse INTEGER, to_end_chapter INTEGER, to_end_verse INTEGER,
        votes INTEGER,
        PRIMARY KEY (book, chapter, verse, rank)
    ) WITHOUT ROWID''')
    con.execute('CREATE TABLE meta (key TEXT PRIMARY KEY, value TEXT)')
    rows = []
    for (book, chapter, verse), items in by_verse.items():
        items.sort(key=lambda item: (-item[0], item[1], item[2], item[3]))
        for rank, (votes, tb, tc, tv, ec, ev) in enumerate(items[:limit]):
            rows.append((book, chapter, verse, rank, tb, tc, tv, ec, ev, votes))
    con.executemany('INSERT INTO xref VALUES (?,?,?,?,?,?,?,?,?,?)', rows)
    con.executemany('INSERT INTO meta VALUES (?,?)', [
        ('source', 'OpenBible.info cross references (CC BY), https://www.openbible.info/labs/cross-references/'),
        ('limit', str(limit)),
    ])
    con.commit()
    con.execute('VACUUM')
    con.close()
    print(f'versículos: {len(by_verse)}, ligações: {len(rows)}, ignoradas: {skipped}')


if __name__ == '__main__':
    main(sys.argv[1], sys.argv[2], int(sys.argv[3]) if len(sys.argv) > 3 else 25)
