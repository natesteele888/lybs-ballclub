# Parse Clinics 4-9 (regular format) of the 2027 winter clinic plans into JSON.
import json, re, sys, pathlib
src = pathlib.Path('/mnt/project-files/coaching/clinic-plans/2027-winter-clinic-plans.md').read_text()
lines = src.split('\n')
plans = []
i = 0
hdr = re.compile(r'^## (Majors|Minors|Rookies) Clinic (\d+): (.+)$')
cur = None; sec = None; drill = None
def clean(s): return s.replace('**', '').strip()
for ln in lines:
    m = hdr.match(ln)
    if m and int(m.group(2)) >= 4:
        cur = {'level': m.group(1).lower(), 'num': int(m.group(2)), 'title': m.group(3), 'when': '', 'notes': [], 'hour': [], 'bays': [], 'rotation': '', 'drills': []}
        plans.append(cur); sec = None; drill = None; continue
    if ln.startswith('## '): cur = None; continue
    if cur is None: continue
    if ln.startswith('### '): sec = ln[4:].strip(); drill = None; continue
    if not ln.strip(): continue
    if sec is None:
        if ln.startswith('Sun,'): cur['when'] = ln.strip()
        elif ln.startswith('**'): cur['notes'].append(clean(ln))
        else: cur['notes'].append(ln.strip())
    elif sec == 'The hour':
        mm = re.match(r'^- \*\*([\d:]+)\*\* (.+?) \((\d+) min\)$', ln)
        if mm: cur['hour'].append({'t': mm.group(1), 'label': mm.group(2), 'min': int(mm.group(3))})
        else: cur['notes'].append('HOUR? ' + ln)
    elif sec == 'The bays':
        mm = re.match(r'^- \*\*(.+?):\*\* (.+)$', ln)
        if mm: cur['bays'].append({'bay': mm.group(1), 'what': mm.group(2)})
        elif ln.startswith('Rotation:'): cur['rotation'] = ln[len('Rotation:'):].strip()
        else: cur['notes'].append('BAYS? ' + ln)
    elif sec == 'The drills':
        mm = re.match(r'^\*\*(\d+)\. (.+?)\*\*(?: \((.+)\))?\s*$', ln)
        if mm:
            drill = {'n': int(mm.group(1)), 'name': mm.group(2), 'tag': mm.group(3) or '', 'goal': '', 'keys': [], 'steps': [], 'extra': []}
            cur['drills'].append(drill); continue
        if drill is None: cur['notes'].append('DRILL? ' + ln); continue
        if ln.startswith('- '): drill['keys'].append(ln[2:].strip())
        elif re.match(r'^\d+\. ', ln): drill['steps'].append(re.sub(r'^\d+\. ', '', ln).strip())
        elif not drill['goal']: drill['goal'] = ln.strip()
        else: drill['extra'].append(ln.strip())
    else:
        cur['notes'].append(f'[{sec}] ' + ln.strip())
json.dump(plans, open('/mnt/project-files/drill-layer/clinic/plans-4-9.json', 'w'), indent=1, ensure_ascii=False)
print(len(plans))
for p in plans:
    odd = [n for n in p['notes'] if n.startswith(('HOUR?', 'BAYS?', 'DRILL?', '['))]
    ex = [d['name'] for d in p['drills'] if d['extra']]
    print(p['level'], p['num'], p['when'], len(p['hour']), len(p['bays']), len(p['drills']), 'odd:', odd[:3], 'extra:', ex)
