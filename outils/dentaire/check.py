import json, os, sys, glob
os.chdir(os.path.dirname(os.path.abspath(__file__)))
key = sys.argv[1]
num = json.load(open('numbering.json'))[key]
cs = {c['id']: c for c in json.load(open('cards.json'))}
fq = {(c['mat'], c['q']) for c in cs.values() if c['lvl'] == 'Facile'}
d, l3 = {}, set()
for fn in sorted(glob.glob(f'gen/{key}_*.txt')):
    for line in open(fn, encoding='utf-8'):
        line = line.strip()
        if not line: continue
        if line.startswith('L3:'):
            l3 |= {int(x) for x in line[3:].replace(' ', '').split(',') if x}; continue
        p = line.split('|')
        if len(p) != 4: print('BAD', fn, line); continue
        d[int(p[0])] = p[1:]
miss = []
for n, cid in enumerate(num, 1):
    c = cs[cid]
    if c['type'] == 'qr':
        if n not in d: miss.append(n)
        elif any(x.strip().lower() == c['a'].strip().lower() for x in d[n]): print('DUP', n, c['a'], d[n])
    elif n in d: print('VF has dist', n)
    if n in l3 and (c['mat'], c['q']) in fq: print('L3 on facile', n)
extra = [n for n in d if n > len(num)]
print(key, 'QR missing', len(miss), miss[:40], 'extra', extra, 'L3', len(l3))
