"""
Gera database/original.sqlite (línguas originais) a partir dos dados do STEPBible.

Fonte: STEPBible-Data (Tyndale House, Cambridge) — CC BY 4.0
  https://github.com/STEPBible/STEPBible-Data
  - TAHOT: Translators Amalgamated Hebrew OT (4 ficheiros)
  - TAGNT: Translators Amalgamated Greek NT (2 ficheiros)
  - TBESH / TBESG: Translators Brief lexicon of Extended Strongs (hebraico / grego)

Uso:
  python -I scripts/build-original.py <pasta-com-os-txt> <saida.sqlite>

A pasta deve conter os .txt do STEPBible com os nomes originais começados por
TAHOT, TAGNT, TBESH e TBESG.
"""

import glob
import html
import os
import re
import sqlite3
import sys

# Códigos de livro do STEPBible, pela ordem do catálogo do QuickVerse
STEP_BOOKS = [
    'Gen', 'Exo', 'Lev', 'Num', 'Deu', 'Jos', 'Jdg', 'Rut', '1Sa', '2Sa', '1Ki', '2Ki',
    '1Ch', '2Ch', 'Ezr', 'Neh', 'Est', 'Job', 'Psa', 'Pro', 'Ecc', 'Sng', 'Isa', 'Jer',
    'Lam', 'Ezk', 'Dan', 'Hos', 'Jol', 'Amo', 'Oba', 'Jon', 'Mic', 'Nam', 'Hab', 'Zep',
    'Hag', 'Zec', 'Mal', 'Mat', 'Mrk', 'Luk', 'Jhn', 'Act', 'Rom', '1Co', '2Co', 'Gal',
    'Eph', 'Php', 'Col', '1Th', '2Th', '1Ti', '2Ti', 'Tit', 'Phm', 'Heb', 'Jas', '1Pe',
    '2Pe', '1Jn', '2Jn', '3Jn', 'Jud', 'Rev'
]

# Ids do catálogo (src/shared/data/book-catalog.js), mesma ordem
CATALOG_IDS = (
    'genesis exodo levitico numeros deuteronomio josue juizes rute 1-samuel 2-samuel 1-reis 2-reis '
    '1-cronicas 2-cronicas esdras neemias ester jo salmos proverbios eclesiastes canticos isaias jeremias '
    'lamentacoes ezequiel daniel oseias joel amos obadias jonas miqueias naum habacuque sofonias ageu '
    'zacarias malaquias mateus marcos lucas joao atos romanos 1-corintios 2-corintios galatas efesios '
    'filipenses colossenses 1-tessalonicenses 2-tessalonicenses 1-timoteo 2-timoteo tito filemom hebreus '
    'tiago 1-pedro 2-pedro 1-joao 2-joao 3-joao judas apocalipse'
).split()

BOOK_MAP = dict(zip(STEP_BOOKS, CATALOG_IDS))
assert len(STEP_BOOKS) == len(CATALOG_IDS) == 66
# Na base, o livro é guardado pelo número de ordem (1 = Gênesis ... 66 = Apocalipse)
BOOK_ORDER = {book_id: index + 1 for index, book_id in enumerate(CATALOG_IDS)}

# Referência "Gen.1.1#01=L" ou "Gen.31.55(32.1)#01=L" (numeração inglesa primeiro)
REF_RE = re.compile(r'^([1-3]?[A-Z][a-z]{1,2})\.(\d+)\.(\d+)(?:\([^)]*\))?#(\d+)=(\S+)$')

# Acentos de cantilação hebraicos (mantêm-se os sinais vocálicos)
CANTILLATION_RE = re.compile('[֑-ֽ֯׀׃]')
STRONG_RE = re.compile(r'([HG]\d{4}[A-Za-z]?)')


def clean_strong(value):
    match = STRONG_RE.search(value or '')
    return match.group(1) if match else ''


def base_strong(value):
    match = re.match(r'([HG])(\d{4})', value or '')
    return f'{match.group(1)}{match.group(2)}' if match else ''


# ---------------------------------------------------------------- hebraico
def parse_tahot(path, rows):
    with open(path, encoding='utf-8') as handle:
        for line in handle:
            parts = line.rstrip('\n').split('\t')
            match = REF_RE.match(parts[0].strip()) if parts else None
            if not match or len(parts) < 9:
                continue
            code, chapter, verse, pos, kind = match.groups()
            # L = Leningradense; Q = qerê (o que se lê). Outras variantes ficam de fora.
            if not (kind.startswith('L') or kind.startswith('Q')):
                continue
            book = BOOK_MAP.get(code)
            if not book:
                continue

            word = CANTILLATION_RE.sub('', parts[1]).replace('\\', '').strip()
            # Marcadores de parágrafo do texto massorético (פ aberto, ס fechado)
            word = re.sub(r'\s+[פס]$', '', word)
            translit = parts[2].strip()
            gloss = parts[3].strip()
            dstrongs = parts[4].strip()
            grammar = parts[5].strip()
            root = parts[8].strip()

            # O número principal está entre chavetas; os restantes são prefixos/sufixos
            braces = re.search(r'\{([^}]*)\}', dstrongs)
            main = clean_strong(braces.group(1) if braces else root or dstrongs)
            segments = dstrongs.split('/')
            morph_parts = grammar.split('/')
            morph = grammar
            for index, segment in enumerate(segments):
                if '{' in segment and index < len(morph_parts):
                    morph = morph_parts[index]
                    # Só o 1.º segmento traz a língua (H/A): "HR/Ncfsa" -> "HNcfsa"
                    if index > 0:
                        morph = morph_parts[0][0] + morph
                    break

            rows.append((
                BOOK_ORDER[book], int(chapter), int(verse), int(pos), 'he',
                word.replace('/', ''), translit.replace('/', ''),
                re.sub(r'\s*/\s*', ' ', gloss).strip(), None,
                main, morph, None, 0
            ))


# ---------------------------------------------------------------- grego
def parse_tagnt(path, rows):
    with open(path, encoding='utf-8') as handle:
        for line in handle:
            parts = line.rstrip('\n').split('\t')
            match = REF_RE.match(parts[0].strip()) if parts else None
            if not match or len(parts) < 9:
                continue
            code, chapter, verse, pos, kind = match.groups()
            # N = edições críticas (NA27/28); K = Textus Receptus (base da KJV)
            in_na = 'N' in kind
            in_tr = 'K' in kind
            if not (in_na or in_tr):
                continue
            book = BOOK_MAP.get(code)
            if not book:
                continue

            word_field = parts[1].strip()
            word_match = re.match(r'^(.*?)\s*\(([^)]*)\)\s*$', word_field)
            word, translit = (word_match.group(1), word_match.group(2)) if word_match else (word_field, '')

            gloss = parts[2].strip()
            strong_field, _, morph = parts[3].partition('=')
            strong = clean_strong(strong_field.split('«')[-1])
            lemma = parts[4].split('=')[0].strip()
            gloss_es = parts[8].strip() if len(parts) > 8 else ''

            rows.append((
                BOOK_ORDER[book], int(chapter), int(verse), int(pos), 'gr',
                word.strip(), translit.strip(), gloss, gloss_es or None,
                strong, morph.strip(), lemma or None,
                0 if in_na else 1   # 1 = só no Textus Receptus
            ))


# ---------------------------------------------------------------- léxicos
ALLOWED_TAGS = {'br', 'b', 'i'}


def sanitize_definition(text):
    """Converte o HTML do léxico num subconjunto seguro: <br>, <b>, <i> e <a data-ref>."""
    text = text.replace('<BR />', '<br>').replace('<BR>', '<br>').replace('<br />', '<br>')
    text = re.sub(r'<note>.*?</note>', '', text, flags=re.S | re.I)

    def ref_link(match):
        ref = match.group(1).rstrip('.')
        return f'\u0001{ref}\u0002{match.group(2)}\u0003'

    text = re.sub(r"<ref='([^']*)'>(.*?)</ref>", ref_link, text, flags=re.S | re.I)

    def keep(match):
        closing, tag = match.group(1), match.group(2).lower()
        if tag in ALLOWED_TAGS:
            return '<br>' if tag == 'br' else f'<{closing}{tag}>'
        return ''

    text = re.sub(r'<(/?)([a-zA-Z]+)[^>]*>', keep, text)
    # Escapar tudo o que não é marcação permitida
    text = html.escape(html.unescape(text), quote=False)
    text = re.sub(r'&lt;(/?)(br|b|i)&gt;', r'<\1\2>', text)
    text = re.sub(
        '\u0001([^\u0002]*)\u0002([^\u0003]*)\u0003',
        lambda m: f'<a data-ref="{html.escape(m.group(1), quote=True)}">{m.group(2)}</a>',
        text
    )
    text = text.replace('__', '')
    return re.sub(r'(<br>\s*){3,}', '<br><br>', text).strip()


def parse_lexicon(path, entries):
    with open(path, encoding='utf-8') as handle:
        for line in handle:
            parts = line.rstrip('\n').split('\t')
            if len(parts) < 8 or not re.match(r'^[HG]\d{4}', parts[0]):
                continue
            dstrong = clean_strong(parts[1])
            if not dstrong or dstrong in entries:
                continue
            word = CANTILLATION_RE.sub('', parts[3]).strip()
            entries[dstrong] = (
                dstrong, base_strong(dstrong), word, parts[4].strip(), parts[5].strip(),
                parts[6].strip(), sanitize_definition(parts[7])
            )


def main():
    if len(sys.argv) != 3:
        print(__doc__)
        sys.exit(1)
    source, output = sys.argv[1], sys.argv[2]

    rows = []
    for path in sorted(glob.glob(os.path.join(source, 'TAHOT*.txt'))):
        parse_tahot(path, rows)
    hebrew = len(rows)
    for path in sorted(glob.glob(os.path.join(source, 'TAGNT*.txt'))):
        parse_tagnt(path, rows)
    print(f'palavras: hebraico {hebrew}, grego {len(rows) - hebrew}')

    entries = {}
    for path in sorted(glob.glob(os.path.join(source, 'TBES*.txt'))):
        parse_lexicon(path, entries)
    print(f'entradas de léxico: {len(entries)}')

    if os.path.exists(output):
        os.remove(output)
    db = sqlite3.connect(output)
    db.executescript('''
        CREATE TABLE words (
          book INTEGER, chapter INTEGER, verse INTEGER, pos INTEGER, lang TEXT,
          word TEXT, translit TEXT, gloss TEXT, gloss_es TEXT,
          strong TEXT, morph TEXT, lemma TEXT, variant INTEGER,
          PRIMARY KEY (book, chapter, verse, pos)
        ) WITHOUT ROWID;
        CREATE TABLE lexicon (
          strong TEXT PRIMARY KEY, base TEXT, lemma TEXT, translit TEXT,
          morph TEXT, gloss TEXT, definition TEXT
        );
        CREATE TABLE metadata (key TEXT PRIMARY KEY, value TEXT);
    ''')
    # A numeração hebraica junta por vezes dois versículos num só da numeração
    # inglesa/portuguesa (ex.: Nm 25:19 + 26:1). As posições passam a ser a
    # ordem da palavra dentro do versículo, pela ordem dos ficheiros.
    counters = {}
    renumbered = []
    for row in rows:
        key = row[:3]
        counters[key] = counters.get(key, 0) + 1
        renumbered.append(row[:3] + (counters[key],) + row[4:])
    rows = renumbered
    db.executemany('INSERT INTO words VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)', rows)
    db.executemany('INSERT INTO lexicon VALUES (?,?,?,?,?,?,?)', entries.values())
    db.executemany('INSERT INTO metadata VALUES (?,?)', [
        ('source', 'STEPBible-Data (TAHOT, TAGNT, TBESH, TBESG)'),
        ('license', 'CC BY 4.0'),
        ('attribution', 'Hebrew and Greek texts, glosses and lexicons: STEPBible.org, Tyndale House, Cambridge (CC BY 4.0).'),
        ('words', str(len(rows))),
        ('book_order', ' '.join(CATALOG_IDS)),
        ('lexicon', str(len(entries)))
    ])
    db.executescript('''
        CREATE INDEX idx_words_strong ON words(strong);
        CREATE INDEX idx_lexicon_base ON lexicon(base);
    ''')
    db.commit()
    db.execute('VACUUM')
    db.close()
    print(f'gravado: {output} ({os.path.getsize(output) // 1024} KB)')


if __name__ == '__main__':
    main()
