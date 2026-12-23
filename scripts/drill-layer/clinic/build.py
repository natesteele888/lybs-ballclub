# Build the 2027 winter clinic plans (27) for the Coaches app from the board's
# plan file: Clinics 1-3 by hand (clinics13.py), 4-9 parsed (parse.py output).
import json, re, sys, pathlib
here = pathlib.Path(__file__).resolve().parent
sys.path.insert(0, str(here))
from clinics13 import PLANS13
from diagrams import D as DIAG
src = pathlib.Path('/mnt/project-files/coaching/clinic-plans/2027-winter-clinic-plans.md').read_text()
p49 = json.loads((here / 'plans-4-9.json').read_text())
MON = {'Jan': 1, 'Feb': 2, 'Mar': 3}
def iso(when):
    m = re.match(r'Sun, (\w{3}) (\d+)', when); return f'2027-{MON[m.group(1)]:02d}-{int(m.group(2)):02d}'
def section(title):
    m = re.search(r'^### ' + re.escape(title) + r'\n(.*?)(?=^### |^## )', src, re.S | re.M)
    return [re.sub(r'^\d+\. |^- ', '', l).replace('**', '').strip() for l in m.group(1).strip().split('\n') if l.strip()]
plans = []
for p in PLANS13 + p49:
    p = dict(p)
    p.setdefault('status', 'draft'); p.setdefault('common', []); p.setdefault('rotationNote', '')
    if p['num'] >= 4:
        p['notes'] = [n for n in p['notes'] if not n.startswith('Draft for Matt to review')]
    p['id'] = f"cl27-{p['level']}-{p['num']}"
    p['date'] = iso(p['when'])
    for i, d in enumerate(p['drills']):
        d.setdefault('extra', []); d['n'] = i + 1
        if d['name'] in DIAG: d['diagram'] = DIAG[d['name']]
    plans.append(p)
plans.sort(key=lambda p: (p['date'], ['majors', 'minors', 'rookies'].index(p['level'])))
assert len(plans) == 27, len(plans)
assert len({p['date'] for p in plans}) == 9
out = {'name': '2027 winter clinics', 'place': 'Fielder’s Choice', 'sport': 'baseball',
       'source': 'Majors Clinics 1 to 3 are Matt Gilman’s plans. Clinics 4 to 9, and the Minors and Rookies versions of every clinic, are drafts for Matt to review. Softball plans are Katlyn’s and are not in here.',
       'evaluation': 'Mar 21', 'questions': section('Questions for Matt'), 'fixes': section('Fixes made to the Majors plans'), 'plans': plans}
dest = pathlib.Path(sys.argv[1])
dest.write_text(json.dumps(out, indent=1, ensure_ascii=False) + '\n')
print('plans', len(plans), 'with diagrams', sum(1 for p in plans for d in p['drills'] if d.get('diagram')), 'of', sum(len(p['drills']) for p in plans), 'questions', len(out['questions']))
for p in plans: print(p['date'], p['level'], p['num'], p['status'], p['title'])
