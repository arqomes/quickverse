"""Grava no database/original.sqlite as traduções automáticas do léxico (português e espanhol).

Uso: python -I scripts/lexicon_apply_translations.py <original.sqlite> <cache_dir>

O cache vem de scripts/lexicon_translate.py (Argos Translate / CTranslate2, offline):
  mt-pt.json e mt-es.json  { trecho em inglês: tradução }
Colunas acrescentadas (o texto original em inglês fica intacto):
  lexicon.gloss_pt, lexicon.gloss_es, lexicon.def_pt, lexicon.def_es
  words.gloss_pt, words.gloss_es_auto   (words.gloss_es do STEPBible continua a ter prioridade)
"""
import json
import os
import sqlite3
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import lexicon_translate as lt  # noqa: E402

DB, CACHE = sys.argv[1], sys.argv[2]
OVERRIDES = {k: v for k, v in json.load(open(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'lexicon_gloss_overrides.json'),
                                             encoding='utf-8')).items() if not k.startswith('_')}
TRAILING = '.?!:;,'


def fix_gloss(src, translated, lang):
    """Glosa curta: tabela revista à mão; senão, sem pontuação nem maiúscula que o inglês não tem."""
    src = (src or '').strip()
    if src in OVERRIDES and OVERRIDES[src].get(lang):
        return OVERRIDES[src][lang]
    if not translated:
        return translated
    text = translated.strip().lstrip('-–— ').strip()
    while text and text[-1] in TRAILING and (not src or src[-1] not in TRAILING):
        text = text[:-1].rstrip()
    if lang == 'es' and text.startswith(('¿', '¡')) and not src.startswith(('¿', '¡')) and not src.endswith(('?', '!')):
        text = text[1:]
    if src and src[0].islower() and text[:1].isupper() and not text[:2].isupper():
        text = text[0].lower() + text[1:]
    return text or translated


def load(lang):
    path = os.path.join(CACHE, f'mt-{lang}.json')
    data = json.load(open(path, encoding='utf-8')) if os.path.exists(path) else {}
    return {k: lt.clean(v) for k, v in data.items()}


def translate_text(text, cache):
    pieces = lt.split_long(text)
    out = [cache.get(p) for p in pieces]
    if any(x is None for x in out):
        return None
    return ' '.join(out)


def translate_definition(html, cache):
    parts = []
    for translate, text in lt.definition_parts(html):
        if not translate:
            parts.append(text)
            continue
        done = translate_text(text, cache)
        if done is None:
            return None
        parts.append(done.replace('<', '&lt;').replace('>', '&gt;'))
    return ''.join(parts)


def ensure_columns(con, table, columns):
    have = {row[1] for row in con.execute(f'PRAGMA table_info({table})')}
    for col in columns:
        if col not in have:
            con.execute(f'ALTER TABLE {table} ADD COLUMN {col} TEXT')


def main():
    con = sqlite3.connect(DB)
    ensure_columns(con, 'lexicon', ['gloss_pt', 'gloss_es', 'def_pt', 'def_es'])
    # words é WITHOUT ROWID: ALTER TABLE ADD COLUMN funciona igualmente
    ensure_columns(con, 'words', ['gloss_pt', 'gloss_es_auto'])
    caches = {lang: load(lang) for lang in ('pt', 'es')}
    for lang, cache in caches.items():
        if not cache:
            print(f'{lang}: sem cache, ignorado')
            continue
        rows = con.execute('SELECT strong, gloss, definition FROM lexicon').fetchall()
        updates = []
        missing = 0
        for strong, gloss, definition in rows:
            g = fix_gloss(gloss, cache.get((gloss or '').strip()), lang) if gloss else None
            d = translate_definition(definition, cache) if definition else None
            if definition and d is None:
                missing += 1
            updates.append((g, d, strong))
        con.executemany(f'UPDATE lexicon SET gloss_{lang} = ?, def_{lang} = ? WHERE strong = ?', updates)
        column = 'gloss_pt' if lang == 'pt' else 'gloss_es_auto'
        glosses = [r[0] for r in con.execute('SELECT DISTINCT gloss FROM words') if r[0]]
        pairs = [(g, fix_gloss(g, cache.get(g.strip()), lang)) for g in glosses if g.strip() in cache or g.strip() in OVERRIDES]
        # Uma só passagem pela tabela (com um índice temporário), em vez de uma por glosa
        con.execute('DROP TABLE IF EXISTS temp.gloss_map')
        con.execute('CREATE TEMP TABLE gloss_map (en TEXT PRIMARY KEY, tr TEXT)')
        con.executemany('INSERT OR REPLACE INTO temp.gloss_map VALUES (?, ?)', pairs)
        con.execute(f'UPDATE words SET {column} = (SELECT tr FROM temp.gloss_map WHERE en = words.gloss)')
        print(f'{lang}: {len(rows) - missing}/{len(rows)} definições, {len(pairs)}/{len(glosses)} glosas de palavras')
    con.execute("INSERT OR REPLACE INTO metadata VALUES ('lexicon_translation', 'Argos Translate (OpenNMT/CTranslate2), automática, a partir do inglês')")
    con.commit()
    con.execute('VACUUM')
    con.close()


if __name__ == '__main__':
    main()
