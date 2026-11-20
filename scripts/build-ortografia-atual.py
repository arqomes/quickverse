"""
Gera a base "Almeida 1911 (ortografia atual)" a partir de ALM1911.sqlite.

Uso:
    python -I scripts/build-ortografia-atual.py <ALM1911.sqlite> <destino.sqlite> <pasta-do-relatorio>

As bases BLP.sqlite e NBV.sqlite (mesma pasta da origem) servem de referência moderna:
  - acentuação: uma forma só recebe acento se a referência a usa em >= 95% das ocorrências;
  - pães/pais: o versículo alinhado na referência indica o sentido.

Só a coluna `texto` muda. Palavras, ordem, sintaxe e pontuação ficam iguais.
Validações: mesmo número de versículos e chaves, mesmo número de palavras por versículo,
mesma pontuação. Os casos sem decisão automática vão para o relatório.
"""
import os, re, sys, shutil, sqlite3, collections, unicodedata

SRC, DST, REL = sys.argv[1], sys.argv[2], sys.argv[3]
REF_DIR = os.path.dirname(os.path.abspath(SRC))
os.makedirs(REL, exist_ok=True)

LEX = {  # forma antiga (minúsculas) -> forma atual
 'elle':'ele','elles':'eles','ella':'ela','ellas':'elas',
 'aquelle':'aquele','aquelles':'aqueles','aquella':'aquela','aquellas':'aquelas',
 'naquelle':'naquele','naquelles':'naqueles','naquella':'naquela','naquellas':'naquelas',
 'daquelle':'daquele','daquella':'daquela',
 'tambem':'também','ha':'há','christo':'cristo',
 'sciencia':'ciência','creou':'criou','abysmo':'abismo','aguas':'águas',
 'logar':'lugar','espirito':'espírito','fórma':'forma','vasia':'vazia',
 'fôr':'for','fôra':'fora','sêde':'sede','corôa':'coroa',
 'mysterio':'mistério','mysterios':'mistérios','comvosco':'convosco',
 'exercito':'exército','exercitos':'exércitos',
 'discipulo':'discípulo','discipulos':'discípulos','discipula':'discípula','discipulas':'discípulas',
 'sanctuario':'santuário','sanctuarios':'santuários',
 'sanctissimo':'santíssimo','sanctissima':'santíssima','sanctissimos':'santíssimos','sanctissimas':'santíssimas',
 'captiveiro':'cativeiro','captiveiros':'cativeiros',
 # nomes próprios (formas já usadas nas outras versões em português da app)
 'moysés':'moisés','egypto':'egito','pharaó':'faraó','babylonia':'babilônia',
 'babylonica':'babilônica','babylonios':'babilônios',
 'philisteos':'filisteus','philisteo':'filisteu','philisteus':'filisteus',
 'philistia':'filístia','philisteia':'filisteia',
 'judah':'judá','ephraim':'efraim','ephrata':'efrata',
 'phariseos':'fariseus','phariseo':'fariseu',
 # ll antigo (lista revisada)
 'valle':'vale','valles':'vales','pelle':'pele','pelles':'peles',
 'excellente':'excelente','excellentes':'excelentes','excellencia':'excelência','excellencias':'excelências',
 'excellentissimas':'excelentíssimas','excellentes':'excelentes','pollegar':'polegar','pollegares':'polegares',
 'cavalleiro':'cavaleiro','cavalleiros':'cavaleiros','chanceller':'chanceler',
 'celleiro':'celeiro','celleiros':'celeiros','belleza':'beleza','alleluia':'aleluia',
 'rebelleis':'rebeleis','rebellei':'rebelei','impelle':'impele','impelles':'impeles',
 'atropelles':'atropeles','vacille':'vacile','vacillem':'vacilem','amollecida':'amolecida',
 'collecta':'colecta','collectas':'colectas','sellei':'selei','allegoria':'alegoria',
 'quelle':'quele','quelles':'queles',
 # á + aquelle (crase: a + aquelle); 1911 escreve o crase como "á"
 'áquelle':'àquele','áquelles':'àqueles','áquella':'àquela','áquellas':'àquelas',
 'àquelle':'àquele','àquelles':'àqueles','àquella':'àquela','àquellas':'àquelas',
 # ---- 3.ª rodada: acentos antigos (revisados) ----
 'fóra':'fora','afóra':'afora','ácerca':'acerca','sómente':'somente','déste':'deste','déstes':'destes',
 'vêr':'ver','dôres':'dores','dôr':'dor','ámanhã':'amanhã','vêem':'veem','vêde':'vede','vêdes':'vedes',
 'devéras':'deveras','jámais':'jamais','nú':'nu','nús':'nus','mór':'mor','désse':'desse','côxa':'coxa',
 'côxo':'coxo','côxos':'coxos','flôr':'flor','côres':'cores','côr':'cor','vôa':'voa','perdôa':'perdoa',
 'fôres':'fores','déra':'dera','dér':'der','démos':'demos','crêem':'creem','crêram':'creram','crêr':'crer',
 'crêdes':'credes','crêstes':'crestes','chegámos':'chegamos','deixámos':'deixamos','passámos':'passamos',
 'tomámos':'tomamos','ficámos':'ficamos','ordenára':'ordenara','mólho':'molho','náos':'naus','váos':'vaus',
 'póde':'pode','creára':'criara','saira':'saíra','miudo':'miúdo','prégação':'pregação','prégado':'pregado',
 'prégar':'pregar','prégava':'pregava','prégador':'pregador','prégando':'pregando',
 # ---- 3.ª rodada: m/n antes de consoante, hífen, consoantes mudas ----
 'comtigo':'contigo','comnosco':'conosco','comsigo':'consigo','comtudo':'contudo','emquanto':'enquanto',
 'comtanto':'contanto','bemdito':'bendito','bemdita':'bendita','bemditos':'benditos','bemditas':'benditas',
 'bemdizei':'bendizei','bemdize':'bendize','bemdizer':'bendizer','bemdisse':'bendisse',
 'bemaventurado':'bem-aventurado','bemaventurados':'bem-aventurados','bemaventurada':'bem-aventurada',
 'bemaventuradas':'bem-aventuradas',
 'cincoenta':'cinquenta','dezeseis':'dezesseis','dezesete':'dezessete','columna':'coluna','columnas':'colunas',
 'paschoa':'páscoa','chaldeos':'caldeus','cherubins':'querubins','cherubim':'querubim',
 'beneficencia':'beneficência','beneficencias':'beneficências','opprobrio':'opróbrio','successos':'sucessos',
 'descanço':'descanso','descançar':'descansar','descançará':'descansará','descançou':'descansou',
 'cançado':'cansado','cançados':'cansados','resuscitou':'ressuscitou','resuscitar':'ressuscitar',
 'resuscitado':'ressuscitado','resuscitará':'ressuscitará','resurreição':'ressurreição','camara':'câmara',
 'somno':'sono','circumcisão':'circuncisão','circumcidado':'circuncidado','circumcidar':'circuncidar',
 'circumcidou':'circuncidou','incircumciso':'incircunciso','incircumcisos':'incircuncisos',
 'incircumcisão':'incircuncisão','seculo':'século','calix':'cálix','sahi':'saí','sahiam':'saíam','sahia':'saía',
 'cahi':'caí','eunucho':'eunuco','eunuchos':'eunucos','reprehensão':'repreensão','reprehendeu':'repreendeu',
 'reprehende':'repreende','reprehenda':'repreenda','irreprehensivel':'irrepreensível',
 'irreprehensiveis':'irrepreensíveis','magestade':'majestade','condemnação':'condenação',
 'condemnado':'condenado','condemnará':'condenará','condemna':'condena','damno':'dano',
 'solemnidade':'solenidade','solemnidades':'solenidades','concupiscencia':'concupiscência',
 'concupiscencias':'concupiscências','amalekitas':'amalequitas','duodecimo':'duodécimo','undecimo':'undécimo',
 'oraculo':'oráculo','peior':'pior','vestibulo':'vestíbulo','vestibulos':'vestíbulos','redempção':'redenção',
 'assignalados':'assinalados','aggravo':'agravo','expelliu':'expeliu','expelliram':'expeliram',
 'psalmos':'salmos','psalterio':'saltério','psalterios':'saltérios','simplices':'símplices',
 'aprazivel':'aprazível','residuos':'resíduos','desejaveis':'desejáveis','consummação':'consumação',
 'donzella':'donzela','donzellas':'donzelas','edicto':'edito','exactores':'exatores','rectamente':'retamente',
 'recta':'reta','rectas':'retas','hemorrhoidas':'hemorroidas','deshonra':'desonra',
 'magnificencia':'magnificência','miseraveis':'miseráveis','communicação':'comunicação',
 'cadeiasinhas':'cadeiazinhas','augmentará':'aumentará','prohibição':'proibição','sentinella':'sentinela',
 'drachmas':'dracmas','allumia':'alumia','attenta':'atenta','attentou':'atentou','attentam':'atentam',
 'colera':'cólera','unanimes':'unânimes','trahir':'trair','incorruptivel':'incorruptível','orgão':'órgão',
 'blasphemando':'blasfemando','accenderão':'acenderão','muitissima':'muitíssima','finissimo':'finíssimo',
 'unicornio':'unicórnio','sardonicas':'sardônicas','convem':'convém','retem':'retém','sustem':'sustém',
 'detem':'detém','reteem':'retêm','quizera':'quisera','quaesquer':'quaisquer','têa':'teia','summa':'suma',
 'regoa':'régua','dizemo':'dízimo','mettaes':'metais','introduze':'introduz','conduze':'conduz',
 'heteo':'heteu','dáes':'dais','judéa':'judeia','amen':'amém','synhedrio':'sinédrio',
 'mangedoura':'manjedoura','encolerisar':'encolerizar','moido':'moído','potencia':'potência',
 'credito':'crédito','designio':'desígnio','crepusculo':'crepúsculo','cenaculo':'cenáculo',
 'serodia':'serôdia','longanimo':'longânimo','espadua':'espádua','estulticia':'estultícia','ancia':'ânsia',
 'copula':'cópula',
 'benção':'bênção','bençãos':'bênçãos',
 'judea':'judeia','aquem':'aquém','áquem':'aquém','montez':'montês','paiz':'país','paizes':'países',
 'possue':'possui','roe':'rói','expuz':'expus','sabeos':'sabeus',
 'aquillo':'aquilo','naquillo':'naquilo','daquillo':'daquilo','ahi':'aí',
 'pae':'pai',  # singular: sempre "pai"
}

# contrações de pronome: d'elle -> dele, n'elle -> nele (e formas com aquelle)
CONTR = {
 "d'elle":"dele","n'elle":"nele","d'ella":"dela","n'ella":"nela",
 "d'elles":"deles","n'elles":"neles","d'ellas":"delas","n'ellas":"nelas",
 "d'aquelle":"daquele","n'aquelle":"naquele","d'aquella":"daquela","n'aquella":"naquela",
 "d'aquelles":"daqueles","n'aquelles":"naqueles","d'aquellas":"daquelas","n'aquellas":"naquelas",
}

def case_like(orig, new):
    if orig.isupper() and len(orig) > 1: return new.upper()
    if orig[0].isupper(): return new[0].upper() + new[1:]
    return new

def transform(w):
    """Devolve (nova_forma, regra); regra None se a palavra não mudou."""
    low = w.lower()
    if low in LEX:
        return case_like(w, LEX[low]), 'lexico'
    if w in ('á', 'Á'):  # crase: 1911 usa "á" onde a grafia atual é "à" (não há outro sentido para "á")
        return ('à' if w == 'á' else 'À'), 'crase á->à'
    new, rules = w, []
    if re.match(r'(?i)^prophet', new):
        new = re.sub(r'(?i)^(p)rophet', lambda m: m.group(1) + 'rofet', new); rules.append('ph->f')
    if re.match(r'(?i)^(des|in)?fall', new):
        new = re.sub(r'(?i)^((?:des|in)?fal)l', lambda m: m.group(1), new); rules.append('ll->l')
    if re.search(r'(?i)ript', new):
        new = re.sub(r'(?i)ript', lambda m: m.group(0)[:2] + m.group(0)[3:], new); rules.append('pt->t')
    if re.match(r'(?i)^sanct', new):
        new = re.sub(r'(?i)^sanct', lambda m: m.group(0)[:3] + m.group(0)[4:], new); rules.append('ct->t')
    if re.match(r'(?i)^(in)?fruct', new):
        new = re.sub(r'(?i)fruct', lambda m: m.group(0)[:3] + m.group(0)[4:], new)
        new = re.sub(r'(?i)frutifer', lambda m: m.group(0)[:4] + 'í' + m.group(0)[4:], new)
        rules.append('ct->t')
    if re.match(r'(?i)^captiv(?!id)', new):
        new = re.sub(r'(?i)^captiv', lambda m: m.group(0)[:2] + m.group(0)[3:], new); rules.append('pt->t')
    if re.search(r'(?i)prehen', new):  # reprehendel-o, comprehender -> repreen-, compreen-
        new = re.sub(r'(?i)prehen', lambda m: m.group(0)[:3] + m.group(0)[4:], new); rules.append('prehen->preen')
    if re.search(r'(?i)cç', new):  # instrucção -> instrução, acção -> ação
        new = re.sub(r'(?i)cç', lambda m: 'Ç' if m.group(0)[0].isupper() else 'ç', new); rules.append('cç->ç')
    if new.lower().endswith('aes') and new.lower() != 'paes':  # animaes, arraiaes, andaes -> -ais
        tail = new[-3:]
        new = new[:-3] + ('ais' if tail.islower() else 'AIS' if tail.isupper() else 'Ais')
        rules.append('aes->ais')
    if new.lower().endswith('ae'):  # imperativos e vae/sae/dae: -ae -> -ai
        tail = new[-2:]
        new = new[:-2] + ('ai' if tail.islower() else 'AI' if tail.isupper() else 'Ai')
        rules.append('ae->ai')
    if rules:
        return new, '+'.join(rules)
    return w, None

def strip_accents(s):
    return ''.join(c for c in unicodedata.normalize('NFD', s) if unicodedata.category(c) != 'Mn')

def has_accent(s):
    return unicodedata.normalize('NFD', s) != strip_accents(s)

# palavra inteira: não pode começar a meio de outra palavra nem logo a seguir a um apóstrofo
WORD = re.compile(r"(?<![^\W\d_])(?<!['’])[^\W\d_]+")
# forma com apóstrofo: d'Israel, n'um, lh'o, A's...
APOS_RE = re.compile(r"(?<![^\W\d_])([^\W\d_]+)['’]([^\W\d_]+)(?![^\W\d_])")

# ---------- referências modernas ----------
def load_texts(name):
    path = os.path.join(REF_DIR, name + '.sqlite')
    c = sqlite3.connect('file:' + path + '?mode=ro', uri=True)
    return {(l, ca, v): t for l, ca, v, t in c.execute('select livro,capitulo,versiculo,texto from versiculos')}

REF = [load_texts('BLP'), load_texts('NBV')]
forms = collections.defaultdict(collections.Counter)
for ref in REF:
    for t in ref.values():
        for w in WORD.findall(t):
            forms[strip_accents(w.lower())][w.lower()] += 1

def accent_choice(w):
    low = w.lower()
    if has_accent(low): return None
    # -ara/-era/-ira: pretérito-mais-que-perfeito (julgara) e futuro (julgará) têm a mesma grafia no texto antigo
    if re.search(r'(ara|era|ira)$', low): return None
    counter = forms.get(low)
    if not counter: return None
    # só formas que diferem em acento; nunca acrescentar cedilha (peco -> peço, Raca -> Raça)
    sub = collections.Counter({f: n for f, n in counter.items() if strip_keep_c(f) == low})
    total = sum(sub.values())
    if not total: return None
    top, n = sub.most_common(1)[0]
    if total >= 5 and top != low and has_accent(top) and n / total >= 0.95:
        return case_like(w, top)
    return None

def strip_keep_c(s):
    """Tira acentos mas mantém a cedilha."""
    return unicodedata.normalize('NFC', ''.join(
        c for c in unicodedata.normalize('NFD', s) if unicodedata.category(c) != 'Mn' or c == '̧'))

def paes_choice(word, ref_text):
    """Devolve (nova_forma, motivo). Padrão: 'pais' (parentesco); 'pães' só com contexto de pão."""
    ctx = (ref_text or '').lower()
    bread = re.search(r'\bp(?:ã|a)[oe]s?\b', ctx) is not None
    father = re.search(r'\bpais?\b', ctx) is not None
    plural = word.lower() == 'paes'
    if bread and not father: return ('pães' if plural else 'pão'), 'pães/pão (referência)'
    return ('pais' if plural else 'pai'), ('pais (padrão, sem contexto de pão)' if not father else 'pais (referência)')

# contagens da referência para decidir entre forma contraída (deste, num) e separada (de um)
tok_count = collections.Counter()
bigrams = collections.Counter()
for ref in REF:
    for t in ref.values():
        ws = [w.lower() for w in re.findall(r'[^\W\d_]+', t)]
        tok_count.update(ws)
        bigrams.update(zip(ws, ws[1:]))

SPECIAL_APOS = {  # formas raras com apóstrofo, fixadas à mão
 "a's":"às", "a'quelle":"àquele", "a'quelles":"àqueles", "a'quella":"àquela", "a'quellas":"àquelas",
 "desd'as":"desde as", "desd'os":"desde os", "desd'a":"desde a", "desd'o":"desde o",
}
CLITIC_HEADS = {'lh', 'm', 't'}          # lh'o -> lho, m'o -> mo, t'o -> to (depois da passagem por palavra)
CLITIC_TAILS = {'o', 'a', 'os', 'as'}

# ---------- grafia pela referência moderna ----------
# Para palavras que não existem na referência: tenta só mudanças de grafia (sem trocar a palavra)
# e aceita o resultado apenas se ele existir na referência. Variantes de vocabulário
# (oiro/ouro, cousa/coisa, dous/dois) não entram porque oi/ou não é uma das regras.
GLOBAL_RULES = [('nn','n'),('mm','m'),('ll','l'),('tt','t'),('pp','p'),('cc','c'),('ff','f'),
                ('dd','d'),('gg','g'),('bb','b'),('ph','f'),('th','t'),('rh','r'),('y','i'),
                ('chr','cr'),('chl','cl'),('mpt','nt'),('pt','t'),('ct','t'),('gn','n'),('sc','c')]
POINT_RULES = [('z','s'),('s','z'),('e','i'),('i','e'),('u','o'),('o','u')]
# Formas que ficam como estão: palavras diferentes que a busca confundiria (revisão manual)
KEEP = {'sega','segas','segam','sego','segar','segaram','segou','segará','segarão','segareis','segava',
        'hin','heis','pól','pol','preza','pescado','pescados','pescam','pescar','espirou','espirar',
        'husam','hadoram','acode','schave','secu','remindo','aria','peccas','peco','raca','hose'}
# Trocas arriscadas que a validação automática recusou, mas que a revisão manual confirmou
MANUAL_OK = {'maioraes','egualmente','sobreveiu','hia','hiam','hias','hiamos','apoz','propuz','heroes','heroe',
             'pezar','apezar','quizesse','pizadas','pizada','pizado','pizarás','abrazador','creancinhas',
             'creancinha','puzessem','princeza','guizado','realisou','aterrorisado','quaesquer','engulir',
             'arrazaram','uzar','daes','creara','umbreiras','impôz','pôz','pozéste'}
_modern_cache, _risky, ambiguos = {}, {}, {}

def ref_forms(s):
    """Formas da referência cuja grafia sem acentos (com cedilha) é exatamente s."""
    fs = forms.get(strip_accents(s))
    if not fs: return collections.Counter()
    return collections.Counter({f: n for f, n in fs.items() if strip_keep_c(f) == s})

def _expand(start, rules_point, max_depth=3):
    found, frontier, seen = {}, {start}, {start}
    if start.startswith('h') and rules_point and ref_forms(start[1:]):
        return {start[1:]: 1}
    for depth in range(1, max_depth + 1):
        nxt = set()
        for s in frontier:
            for a, b in GLOBAL_RULES:
                if a in s: nxt.add(s.replace(a, b))
            if rules_point and depth <= 2:
                for a, b in POINT_RULES:
                    i = s.find(a)
                    while i != -1:
                        nxt.add(s[:i] + b + s[i + len(a):]); i = s.find(a, i + 1)
                if s.startswith('h'): nxt.add(s[1:])
        nxt -= seen; seen |= nxt
        for s in nxt:
            if ref_forms(s): found.setdefault(s, depth)
        if found: break
        frontier = nxt
    return found

def modern_spelling(w):
    """Forma moderna de w, ou None. Marca em _risky se precisou de troca de vogal, s/z ou h."""
    low = w.lower()
    if low not in _modern_cache:
        res = None
        start = strip_keep_c(low)
        if len(low) >= 3 and low not in KEEP and start not in KEEP and not ref_forms(start):
            found = _expand(start, True)
            good = {s: sum(ref_forms(s).values()) for s in found}
            good = {s: n for s, n in good.items() if n >= 3}
            if len(good) == 1:
                s = next(iter(good))
                cands = ref_forms(s)
                if re.search(r'(ara|era|ira)$', s):   # julgara x julgará: segue o acento final do original
                    want_acc = low[-1] in 'áéí'
                    pick = collections.Counter({f: n for f, n in cands.items() if (f[-1] in 'áéí') == want_acc})
                    cands = pick or collections.Counter({s: 1})
                res = cands.most_common(1)[0][0]
                _risky[low] = s not in _expand(start, False)
            elif len(good) > 1:
                ambiguos[low] = sorted(good, key=lambda s: -good[s])
        _modern_cache[low] = res
    res = _modern_cache[low]
    return case_like(w, res) if res else None

def normalize_word(x):
    new, _ = transform(x)
    new = accent_choice(new) or new
    return checked_modern(new) or new

approved = {}                         # preenchido antes da conversão (ver "validação das trocas arriscadas")
rejeitados = collections.Counter()

def checked_modern(w):
    """modern_spelling, mas as trocas arriscadas só passam se confirmadas no versículo da referência."""
    mod = modern_spelling(w)
    if mod and _risky.get(w.lower()) and not approved.get(w.lower()) and w.lower() not in MANUAL_OK:
        rejeitados[(w.lower(), mod.lower())] += 1
        return None
    return mod

def cap_first(orig_first, s):
    return s[0].upper() + s[1:] if orig_first.isupper() else s

def apos_choice(prefix, x, after_hyphen):
    """d'/n' + palavra -> (texto, palavras_a_mais, motivo)."""
    p = prefix.lower()
    sep_word = 'de' if p == 'd' else 'em'
    if x[0].isupper():                       # nome próprio: d'Israel -> de Israel
        nx = normalize_word(x)
        return cap_first(prefix, sep_word) + ' ' + NAME_MAP.get(nx, nx), 1, 'apóstrofo: nome próprio'
    xn = normalize_word(x.lower())
    joined = p + xn
    if after_hyphen:                         # puzeram-n'a -> puseram-na
        return joined, 0, 'apóstrofo: pronome enclítico'
    if tok_count.get(joined, 0) > bigrams.get((sep_word, xn), 0):
        return cap_first(prefix, joined), 0, 'apóstrofo: contração (referência)'
    reason = 'apóstrofo: separado (referência)' if bigrams.get((sep_word, xn), 0) else 'apóstrofo: separado (padrão)'
    return cap_first(prefix, sep_word) + ' ' + xn, 1, reason

# ênclise antiga: leval-o -> levá-lo, fazel-o -> fazê-lo, destruil-o -> destruí-lo, pôl-o -> pô-lo
ENCLISE_RE = re.compile(r"(?<![^\W\d_])([^\W\d_]*?)([aeiouô])l-(o|a|os|as)(?![^\W\d_])")
def enclise(m):
    stem, v, tail = m.group(1), m.group(2), m.group(3)
    if v == 'a': v2 = 'á'
    elif v == 'e': v2 = 'ê'
    elif v == 'i': v2 = 'í' if (stem.lower().endswith('u') and not stem.lower().endswith(('gu', 'qu'))) else 'i'
    else: v2 = v                      # vol-o -> vo-lo, nol-o -> no-lo, pôl-o -> pô-lo
    new = stem + v2 + '-l' + tail
    note(m.group(0), new, 'ênclise -l-'); return new

# mesóclise com h: dar-te-hei -> dar-te-ei, far-se-ha -> far-se-á, chamar-se-hão -> chamar-se-ão
MESO_MAP = {'hei':'ei','has':'ás','ha':'á','hemos':'emos','heis':'eis','hão':'ão',
            'hia':'ia','hias':'ias','hiamos':'íamos','hieis':'íeis','hiam':'iam'}
MESOCLISE_RE = re.compile(r"-(h(?:ei|as|a|emos|eis|ão|ia|ias|iamos|ieis|iam))(?![^\W\d_])")
def mesoclise(m):
    new = '-' + MESO_MAP[m.group(1)]
    note(m.group(0), new, 'mesóclise -h-'); return new

TRAZ_RE = re.compile(r"(\b(?:[Pp]ara|[Pp]or|[Dd]e) )(traz|Traz)\b")

# nomes próprios: forma usada nas versões modernas (mapa revisado à mão)
import json as _json
NAME_MAP = _json.load(open(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'ortografia-nomes.json'),
                           encoding='utf-8'))

# Regra geral (só minúsculas fora da referência): o português atual não usa letras dobradas
# (exceto rr/ss), nem ph, th, rh ou y. Ex.: affrontado -> afrontado.
GENERAL = [('mph','nf'),('mn','n'),('mm','m'),('nn','n'),('ll','l'),('tt','t'),('pp','p'),('cc','c'),('ff','f'),('dd','d'),
           ('gg','g'),('bb','b'),('ph','f'),('th','t'),('rh','r'),('y','i')]
def accent_rare(w):
    """Palavra rara: aceita o acento se a referência só conhece uma forma, acentuada."""
    low = w.lower()
    if has_accent(low) or re.search(r'(ara|era|ira)$', low): return None
    sub = {f: n for f, n in (forms.get(low) or {}).items() if strip_keep_c(f) == low}
    if len(sub) == 1:
        f = next(iter(sub))
        if f != low and has_accent(f): return case_like(w, f)
    return None

def general_spelling(w):
    g = w
    for a, b in GENERAL:
        g = g.replace(a, b)
    return g

# ---------- conversão ----------
restantes = collections.Counter()   # formas com apóstrofo que ficaram como estavam
pair_counts = collections.Counter()
rule_counts = collections.Counter()
pendentes = []
def note(a, b, rule):
    pair_counts[(a, b, rule)] += 1
    rule_counts[rule] += 1

def convert(livro, cap, ver, text):
    ref_text = ' '.join((ref.get((livro, cap, ver)) or '') for ref in REF)
    splits = 0
    def apos(m):
        nonlocal splits
        whole, head, tail = m.group(0), m.group(1), m.group(2)
        key = (head + "'" + tail).lower()
        if key in CONTR:
            new = cap_first(head[0], CONTR[key])
            note(whole, new, 'contração de pronome'); return new
        if key in SPECIAL_APOS:
            new = cap_first(head[0], SPECIAL_APOS[key])
            splits += new.count(' ')
            note(whole, new, 'apóstrofo: forma rara'); return new
        if head.lower() in ('d', 'n'):
            after_hyphen = m.start() > 0 and text[m.start() - 1] == '-'
            new, extra, why = apos_choice(head, tail, after_hyphen)
            splits += extra
            note(whole, new, why); return new
        return whole                          # clíticos (lh'o...) vêm depois; o resto fica
    text = APOS_RE.sub(apos, text)
    text = ENCLISE_RE.sub(enclise, text)
    text = MESOCLISE_RE.sub(mesoclise, text)
    text = TRAZ_RE.sub(lambda m: m.group(1) + ('trás' if m.group(2) == 'traz' else 'Trás'), text)
    def tok(m):
        w = m.group(0)
        if w.lower() == 'paes':
            new, why = paes_choice(w, ref_text)
            if 'padrão' in why or 'ambíguo' in why:
                pendentes.append((livro, cap, ver, w, why, new))
            note(w, new, 'pães/pais (' + why + ')')
            return new
        new, rule = transform(w)
        if rule and new != w:
            note(w, new, rule); w = new
        acc = accent_choice(w)
        if acc and acc != w:
            note(w, acc, 'acento (referência moderna)'); w = acc
        mod = checked_modern(w)
        if mod and mod != w:
            note(w, mod, 'grafia (referência moderna)'); w = mod
        if w in NAME_MAP:
            note(w, NAME_MAP[w], 'nome próprio (referência)'); w = NAME_MAP[w]
        elif w[0].islower() and w.lower() not in tok_count:
            g = general_spelling(w)
            g = accent_choice(g) or accent_rare(g) or checked_modern(g) or g   # innumeraveis -> inumeráveis
            if g != w:
                note(w, g, 'grafia (regra geral)'); w = g
        return w
    text = WORD.sub(tok, text)
    def clitic(m):
        whole, head, tail = m.group(0), m.group(1), m.group(2)
        if head.lower() in CLITIC_HEADS and tail.lower() in CLITIC_TAILS:
            new = head + tail
            note(whole, new, 'apóstrofo: clítico'); return new
        restantes[whole] += 1
        return whole
    text = APOS_RE.sub(clitic, text)
    return text, splits

shutil.copyfile(SRC, DST)
src = sqlite3.connect('file:' + SRC + '?mode=ro', uri=True)
rows = src.execute('select id,livro,capitulo,versiculo,texto from versiculos order by id').fetchall()

# ---------- validação das trocas arriscadas (vogal, s/z, h) ----------
# Aceita-se a troca se a forma nova aparece no versículo correspondente da BLP/NBV
# em pelo menos 25% das ocorrências (ou em alguma, se a palavra é rara).
risk_stats = collections.defaultdict(lambda: [0, 0])
for id_, livro, cap, ver, texto in rows:
    ref_words = re.findall(r'[^\W\d_]+', ' '.join((ref.get((livro, cap, ver)) or '') for ref in REF))
    refset = {strip_keep_c(x.lower()) for x in ref_words}
    for m in WORD.finditer(texto):
        new, _ = transform(m.group(0))
        new = accent_choice(new) or new
        mod = modern_spelling(new)
        if mod and _risky.get(new.lower()):
            st = risk_stats[new.lower()]
            st[0] += 1
            if strip_keep_c(mod.lower()) in refset: st[1] += 1
for k, (n, h) in risk_stats.items():
    approved[k] = (h / n >= 0.25) or (n <= 3 and h >= 1)

updates, changed, extra_words = [], 0, {}
for id_, livro, cap, ver, texto in rows:
    new, extra_words[id_] = convert(livro, cap, ver, texto)
    if new != texto:
        changed += 1
        updates.append((new, id_))

dst = sqlite3.connect(DST)
dst.executemany('update versiculos set texto=? where id=?', updates)
dst.execute("update metadata set value='Almeida 1911 (ortografia atual)' where key='name'")
dst.execute("update metadata set value=? where key='attribution'", (
  'Bíblia Sagrada, tradução de João Ferreira de Almeida (reimpressão de 1911), com ortografia atualizada. '
  'Só a grafia foi modernizada; palavras, ordem e tradução são as da edição de 1911. Domínio público.',))
dst.commit()
dst.execute('VACUUM')
dst.close()

# ---------- validação: relê a cópia e compara com a original ----------
chk = sqlite3.connect('file:' + DST + '?mode=ro', uri=True)
new_rows = chk.execute('select id,livro,capitulo,versiculo,texto from versiculos order by id').fetchall()
assert len(new_rows) == len(rows) == 31101, 'contagem'
assert [r[:4] for r in new_rows] == [r[:4] for r in rows], 'chaves'
# palavras por versículo: iguais, exceto as separações de apóstrofo contadas (d'Israel -> de Israel)
for a, b in zip(rows, new_rows):
    assert len(b[4].split()) == len(a[4].split()) + extra_words[a[0]], ('palavras', a[:4])
for a, b in zip(rows, new_rows):
    # apóstrofo sai só nas contrações (d'elle -> dele), por isso fica de fora desta comparação
    pa = [c for c in a[4] if not c.isalnum() and not c.isspace() and c not in "'’-"]
    pb = [c for c in b[4] if not c.isalnum() and not c.isspace() and c not in "'’-"]
    assert pa == pb, ('pontuação', a[:4])

with open(os.path.join(REL, 'pares_antes_depois.tsv'), 'w', encoding='utf-8') as f:
    f.write('antes\tdepois\tregra\tocorrencias\n')
    for (a, b, r), n in pair_counts.most_common():
        f.write(f'{a}\t{b}\t{r}\t{n}\n')
with open(os.path.join(REL, 'pendentes_paes.tsv'), 'w', encoding='utf-8') as f:
    f.write('livro\tcapitulo\tversiculo\tpalavra\tmotivo\n')
    for p in pendentes:
        f.write('\t'.join(map(str, p)) + '\n')

with open(os.path.join(REL, 'apostrofos_restantes.tsv'), 'w', encoding='utf-8') as f:
    f.write('forma\tocorrencias\n')
    for w, n in restantes.most_common():
        f.write(f'{w}\t{n}\n')
with open(os.path.join(REL, 'grafia_ambigua.tsv'), 'w', encoding='utf-8') as f:
    f.write('forma\tcandidatos\n')
    for w, c in sorted(ambiguos.items()):
        f.write(f'{w}\t{", ".join(c)}\n')
with open(os.path.join(REL, 'grafia_rejeitada.tsv'), 'w', encoding='utf-8') as f:
    f.write('forma\tproposta\tocorrencias\n')
    for (a, b), n in rejeitados.most_common():
        f.write(f'{a}\t{b}\t{n}\n')
print('grafia ambígua (não alterada):', len(ambiguos), '| trocas arriscadas rejeitadas:', len(rejeitados))
print('apóstrofos restantes:', sum(restantes.values()), restantes.most_common(10))
print('palavras a mais (separações):', sum(extra_words.values()))
print('versículos:', len(rows), '| alterados:', changed, '| trocas:', sum(pair_counts.values()), '| pares:', len(pair_counts))
print('por regra:', rule_counts.most_common())
print('pendentes (pae/paes sem decisão):', len(pendentes))
print('validação OK: contagem, chaves, palavras por versículo, pontuação')
print('base:', DST)
print('relatório:', REL)
