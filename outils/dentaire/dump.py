import json, os, sys
os.chdir(os.path.dirname(os.path.abspath(__file__)))
KEY = {'Biomatériaux':'biomat','Dentisterie opératoire':'dentop','Gnathologie':'gnatho','Logopédie':'logo','Orthodontie':'odf','Pédodontie':'pedo','Prothèse':'proth'}
cs = json.load(open('cards.json'))
idx = {}
for k in KEY.values(): idx[k] = []
fq={(c['mat'],c['q']) for c in cs if c['lvl']=='Facile'}
for c in cs:
    if c['lvl']=='Difficile': c['fac']=(c['mat'],c['q']) in fq; idx[KEY[c['mat']]].append(c)
json.dump({k: [c['id'] for c in v] for k, v in idx.items()}, open('numbering.json', 'w'))
if len(sys.argv) > 1:
    key = sys.argv[1]; a, b = int(sys.argv[2]), int(sys.argv[3])
    chap = None
    for n, c in enumerate(idx[key], 1):
        if not (a <= n <= b): continue
        if c['chap'] != chap: chap = c['chap']; print('##', chap)
        f = '*' if c['fac'] else ''
        if c['type'] == 'qr': print(f"{n}{f}|{c['q']}|{c['a']}")
        else: print(f"{n}{f}|{'V' if c['ans'] else 'F'}|{c['q']}")
else:
    for k, v in idx.items(): print(k, len(v))
