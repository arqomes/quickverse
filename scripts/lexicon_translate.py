"""Tradução automática (offline) do léxico do QuickWord: inglês -> português e espanhol.

Uso: python scripts/lexicon_translate.py <original.sqlite> <models_dir> <cache_dir> <lang> [limit]
Extrai os trechos em inglês das definições (sem etiquetas, referências, hebraico/grego
nem numeração), as glosas do léxico e as glosas das palavras; traduz os trechos distintos
em lotes com CTranslate2 e guarda tudo num cache JSON (pode ser retomado).
"""
import json
import os
import re
import sqlite3
import sys
import time

DB = MODELS = CACHE = LANG = None
LIMIT = 0

TAG = re.compile(r'(<[^>]+>)')
NON_LATIN = re.compile(r'([Ͱ-Ͽἀ-῿֐-׿יִ-ﭏ]+(?:[\s,.;:\-·]*[Ͱ-Ͽἀ-῿֐-׿יִ-ﭏ]+)*)')
OUTLINE = re.compile(r'^(\s*(?:\d+[a-z0-9]*\)|[IVX]+\.|\d+\.|\([a-z0-9]+\))\s*)')
HAS_WORDS = re.compile(r'[A-Za-z]{2,}')
MARK = re.compile(r'<([^<>]*)>')


def unmark(text):
    """As glosas do STEPBible marcam palavras implícitas com <..>; o tradutor estraga-as.
    Traduz-se a frase sem os sinais ("<s>"/"<es>", sufixos de plural do inglês, caem)."""
    if '<' not in text:
        return text
    text = re.sub(r'<(s|es)>', '', text)
    return re.sub(r'\s+', ' ', MARK.sub(r'\1', text)).strip()


def clean(text):
    """Limpa a saída do tradutor: marcas do SentencePiece (▁) e espaços antes da pontuação."""
    text = (text or '').replace('\u2581', ' ')
    text = re.sub(r'\s+', ' ', text)
    text = re.sub(r'\s+([,.;:!?)\]])', r'\1', text)
    text = re.sub(r'([(\[])\s+', r'\1', text)
    return text.strip()


def text_pieces(segment):
    """Divide um trecho de texto em partes traduzíveis (inglês) e partes fixas."""
    out = []
    for part in NON_LATIN.split(segment):
        if not part:
            continue
        if NON_LATIN.fullmatch(part) or not HAS_WORDS.search(part):
            out.append((False, part))
            continue
        m = OUTLINE.match(part)
        if m:
            out.append((False, m.group(1)))
            part = part[m.end():]
        lead = part[:len(part) - len(part.lstrip())]
        trail = part[len(part.rstrip()):]
        core = part.strip()
        if lead:
            out.append((False, lead))
        if core:
            out.append((True, core) if HAS_WORDS.search(core) else (False, core))
        if trail:
            out.append((False, trail))
    return out


def definition_parts(html):
    """[(traduzir?, texto)] de uma definição; o texto dentro de <a ...>…</a> nunca se traduz."""
    parts = []
    in_link = False
    for token in TAG.split(html or ''):
        if not token:
            continue
        if TAG.fullmatch(token):
            low = token.lower()
            if low.startswith('<a '):
                in_link = True
            elif low.startswith('</a'):
                in_link = False
            parts.append((False, token))
        elif in_link:
            parts.append((False, token))
        else:
            parts.extend(text_pieces(token))
    return parts


def split_long(text, limit=300):
    if len(text) <= limit:
        return [text]
    pieces = re.split(r'(?<=[.;:])\s+', text)
    out, buf = [], ''
    for p in pieces:
        if buf and len(buf) + len(p) + 1 > limit:
            out.append(buf)
            buf = p
        else:
            buf = f'{buf} {p}'.strip()
    if buf:
        out.append(buf)
    return out


def collect():
    con = sqlite3.connect(DB)
    segs = set()
    for (definition,) in con.execute('SELECT definition FROM lexicon'):
        for translate, text in definition_parts(definition):
            if translate:
                segs.update(split_long(text))
    for (gloss,) in con.execute('SELECT gloss FROM lexicon'):
        if gloss and HAS_WORDS.search(gloss):
            segs.add(gloss.strip())
    for (gloss,) in con.execute('SELECT DISTINCT gloss FROM words'):
        if gloss and HAS_WORDS.search(gloss):
            segs.add(gloss.strip())
    con.close()
    return sorted(segs, key=len)


def model_dir():
    for name in os.listdir(MODELS):
        meta = os.path.join(MODELS, name, 'metadata.json')
        if os.path.exists(meta):
            data = json.load(open(meta, encoding='utf-8'))
            if data.get('from_code') == 'en' and data.get('to_code') == LANG:
                return os.path.join(MODELS, name)
    raise SystemExit(f'modelo en->{LANG} não encontrado')


def main():
    import ctranslate2  # só para traduzir (o script de aplicação não precisa)
    import sentencepiece as spm

    os.makedirs(CACHE, exist_ok=True)
    cache_file = os.path.join(CACHE, f'mt-{LANG}.json')
    cache = json.load(open(cache_file, encoding='utf-8')) if os.path.exists(cache_file) else {}
    segs = collect()
    todo = [s for s in segs if s not in cache]
    if LIMIT:
        todo = todo[:LIMIT]
    print(f'{LANG}: {len(segs)} trechos distintos, {sum(map(len, segs))} caracteres; por traduzir: {len(todo)}', flush=True)

    base = model_dir()
    sp = spm.SentencePieceProcessor(model_file=os.path.join(base, 'sentencepiece.model'))
    threads = max(1, (os.cpu_count() or 4))
    translator = ctranslate2.Translator(os.path.join(base, 'model'), device='cpu', compute_type='int8', inter_threads=1, intra_threads=threads)

    start = time.time()
    batch = 48
    done = 0
    for i in range(0, len(todo), batch):
        chunk = todo[i:i + batch]
        tokens = [sp.encode(unmark(text), out_type=str) for text in chunk]
        results = translator.translate_batch(tokens, beam_size=2, max_decoding_length=400, max_batch_size=batch)
        for text, res in zip(chunk, results):
            cache[text] = clean(sp.decode(res.hypotheses[0]))
        done += len(chunk)
        if (i // batch) % 40 == 0 or done == len(todo):
            elapsed = time.time() - start
            rate = done / elapsed if elapsed else 0
            eta = (len(todo) - done) / rate if rate else 0
            print(f'  {done}/{len(todo)}  {rate:.1f}/s  faltam ~{eta / 60:.0f} min', flush=True)
            tmp = cache_file + '.tmp'
            json.dump(cache, open(tmp, 'w', encoding='utf-8'), ensure_ascii=False)
            os.replace(tmp, cache_file)
    json.dump(cache, open(cache_file + '.tmp', 'w', encoding='utf-8'), ensure_ascii=False)
    os.replace(cache_file + '.tmp', cache_file)
    print(f'{LANG}: concluído em {(time.time() - start) / 60:.1f} min', flush=True)


if __name__ == '__main__':
    DB, MODELS, CACHE, LANG = sys.argv[1:5]
    LIMIT = int(sys.argv[5]) if len(sys.argv) > 5 else 0
    main()
