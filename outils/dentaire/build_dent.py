"""Usage (depuis la racine du site) : python3 outils/dentaire/build_dent.py questions/dent-ma1-q1.js
Construit questions/dent-ma1-q1.js (Dentisterie MA1 Q1) à partir de cards.json + gen/<clé>_*.txt.
- d = 1 si la carte existe aussi dans le paquet « Facile », sinon 3 si listée en L3, sinon 2.
"""
import json, os, re, glob, sys
OUT = os.path.abspath(sys.argv[1])  # avant le chdir
os.chdir(os.path.dirname(os.path.abspath(__file__)))
from collections import OrderedDict, Counter
out = OUT
THEME = OrderedDict([
  ('Biomatériaux',           dict(key='biomat', icon='🧪', color='#60a5fa')),
  ('Dentisterie opératoire', dict(key='dentop', icon='🦷', color='#34d399')),
  ('Gnathologie',            dict(key='gnatho', icon='⚙️', color='#f59e0b')),
  ('Logopédie',              dict(key='logo',   icon='🗣️', color='#fb7185')),
  ('Orthodontie',            dict(key='odf',    icon='😁', color='#a3e635')),
  ('Pédodontie',             dict(key='pedo',   icon='🧒', color='#fcd34d')),
  ('Prothèse',               dict(key='proth',  icon='🔩', color='#93c5fd')),
])
META = dict(promo='dent-ma1', quad='Q1')
cards = json.load(open('cards.json'))
num = json.load(open('numbering.json'))
fq = {(c['mat'], c['q']) for c in cards if c['lvl'] == 'Facile'}
byid = {c['id']: c for c in cards}
clean_a = lambda s: re.sub(r'\s*\|\s*$', '', s).strip()
js = ['// Généré automatiquement depuis le paquet Anki « Master dentisterie ma1 » (outils/build_dent.py) : ne pas éditer à la main.',
      'window.QUIZ_THEMES = window.QUIZ_THEMES || [];']
for mat, th in THEME.items():
    key = th['key']
    dist, l3 = {}, set()
    for fn in sorted(glob.glob(f'gen/{key}_*.txt')):
        for line in open(fn, encoding='utf-8'):
            line = line.strip()
            if not line: continue
            if line.startswith('L3:'):
                l3 |= {int(x) for x in line[3:].replace(' ', '').split(',') if x}; continue
            p = line.split('|'); dist[int(p[0])] = [x.strip() for x in p[1:]]
    chaps = OrderedDict()
    for n, cid in enumerate(num[key], 1):
        c = byid[cid]
        if c['type'] == 'qr':
            q = {'q': c['q'], 'c': [clean_a(c['a'])] + dist[n]}
        else:
            q = {'q': c['q'], 'vf': c['ans']}
        e = clean_a(c['e'])
        if e: q['e'] = e
        q['d'] = 1 if (c['mat'], c['q']) in fq else (3 if n in l3 else 2)
        chaps.setdefault(c['chap'], []).append(q)
    first_num = lambda s: int(re.search(r'\d+', s).group(0))
    chaps = OrderedDict(sorted(chaps.items(), key=lambda kv: (first_num(kv[0]), kv[0])))
    t = dict(th, name=mat, **META, chapters=list(chaps), questions=[])
    for h, (ch, qs) in enumerate(chaps.items()):
        for q in qs: t['questions'].append({'h': h, **q})
    js.append('window.QUIZ_THEMES.push(' + json.dumps(t, ensure_ascii=False, separators=(',', ':')) + ');')
    print(f"{mat:24s} {len(t['questions'])} q, {len(chaps)} ch", dict(sorted(Counter(q['d'] for q in t['questions']).items())), list(chaps)[:2])
open(out, 'w', encoding='utf-8').write('\n'.join(js) + '\n')
