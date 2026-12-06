"""Extrait les cartes du paquet « Master dentisterie ma1 » en JSON (même format que extract.py)."""
import sqlite3, json, re, html, sys
db, out = sys.argv[1], sys.argv[2]
c = sqlite3.connect(db)
c.create_collation('unicase', lambda a, b: (a.lower() > b.lower()) - (a.lower() < b.lower()))

def clean(s):
    s = re.sub(r'<br\s*/?>', ' ', s or '')
    s = re.sub(r'<[^>]+>', '', s)
    s = html.unescape(s).replace('\xa0', ' ')
    return re.sub(r'\s+', ' ', s).strip()

def verdict(v):
    v = clean(v).lower()
    if not v: return None
    if 'faux' in v: return False
    if 'vrai' in v: return True
    return None

decks = {i: n.split('\x1f') for i, n in c.execute('select id,name from decks')}
fields = {}
for nt, o, n in c.execute('select ntid,ord,name from fields order by ntid,ord'):
    fields.setdefault(nt, []).append(n)

rows = []
for nid, mid, flds, tags, did in c.execute(
        'select n.id,n.mid,n.flds,n.tags,c.did from notes n join cards c on c.nid=n.id order by c.did, n.id'):
    p = decks[did]
    if len(p) < 5: continue
    lvl, mat, chap = p[2], p[3], p[4]
    f = dict(zip(fields[mid], flds.split('\x1f')))
    g = lambda *ks: next((clean(f[k]) for k in ks if clean(f.get(k, ''))), '')
    q = g('Question')
    a = g('Reponse')
    expl = ' '.join(x for x in (g('Explication'), g('Detail'), g('Correction'), g('Extra'), g('Note') if clean(f.get('Note','')) not in ('+ info ajoutée',) else '') if x)
    vf = None
    if f.get('Vrai', '').strip() == '1': vf = True
    elif f.get('Faux', '').strip() == '1': vf = False
    elif clean(f.get('Verdict', '')): vf = verdict(f['Verdict'])
    elif clean(f.get('VF', '')) and clean(f['VF']).upper() != 'VF': vf = verdict(f['VF'])
    elif clean(f.get('VF', '')).upper() == 'VF': vf = verdict(a)
    elif re.search(r'(?i)vrai_faux|vraifaux|\bVF\b', tags) and verdict(a) is not None: vf = verdict(a)
    flag = any(clean(f.get(k, '')) for k in ('AVerifier', 'Verif', 'Doute', 'Alerte')) or 'a_verifier' in tags or '⚠' in clean(f.get('Note', '')) or 'verifier' in clean(f.get('Statut','')).lower()
    rec = {'id': nid, 'mat': mat, 'chap': chap, 'q': q, 'lvl': lvl}
    if vf is not None:
        a2 = re.sub(r'(?i)^[✘✔✓✗\s]*(vrai|faux)\s*[.:!–-]*\s*', '', a)
        e = (a2 + ' ' + expl).strip()
        rec.update(type='vf', ans=vf, e=e)
    else:
        rec.update(type='qr', a=a, e=expl)
    if flag: rec['e'] = (rec['e'] + ' ⚠ À vérifier avec le cours.').strip()
    rows.append(rec)
json.dump(rows, open(out, 'w'), ensure_ascii=False, indent=0)
from collections import Counter
cnt = Counter((r['mat'], r['lvl'], r['type']) for r in rows)
for k, v in sorted(cnt.items()): print(v, *k, sep='\t')
print('total', len(rows), 'flag', sum('⚠' in r['e'] for r in rows))
