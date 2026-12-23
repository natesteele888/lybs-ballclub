"""Diagram labels that match the words in each drill's steps (Nathan, Dec 23:
"if it says T on the little diagram ... but then it's called out as a roller
... make sure little shit like that is lined up").

legend(drill) gives each diagram label the role word the drill's own text
uses, relabels where the letter would mislead (a roller drawn as T becomes R),
and returns the problems it couldn't settle by itself, for check_roles."""
import re

POS = {'1B': 'First baseman', '2B': 'Second baseman', '3B': 'Third baseman', 'SS': 'Shortstop', 'LF': 'Left fielder',
       'CF': 'Center fielder', 'RF': 'Right fielder', 'OF': 'Outfielder', 'LC': 'Left-center fielder', 'RC': 'Right-center fielder'}
# Words in the steps, and the letter each one gets on a diagram.
ROLE_WORDS = [('roller', 'Roller', 'R'), ('tosser', 'Tosser', 'T'), ('thrower', 'Thrower', 'T'), ('feeder', 'Feeder', 'Fe'),
              ('receiver', 'Receiver', 'Re'), ('partner', 'Partner', 'Pa'), ('runner', 'Runner', 'R'), ('hitter', 'Hitter', 'H'),
              ('batter', 'Batter', 'B'), ('catcher', 'Catcher', 'C'), ('pitcher', 'Pitcher', 'P'), ('fielder', 'Fielder', 'F'),
              ('infielder', 'Infielder', 'IF'), ('outfielder', 'Outfielder', 'OF'), ('first baseman', 'First baseman', '1B'),
              ('shortstop', 'Shortstop', 'SS'), ('second baseman', 'Second baseman', '2B'), ('third baseman', 'Third baseman', '3B'),
              ('parent', 'Parent', 'Pa'), ('grown-up', 'Grown-up', 'G'), ('kid', 'Kid', 'K'), ('player', 'Player', 'Pl'),
              ('cutoff', 'Cutoff', 'Cu'), ('target player', 'Target player', 'Ta'), ('base coach', 'Base coach', 'BC')]


def has(text, w):
    return re.search(r'\b' + re.escape(w) + r's?\b', text) is not None


def legend(d):
    dg = d.get('diagram')
    if not dg or not dg.get('items'):
        return []
    text = (d.get('setup', '') + ' ' + ' '.join(d.get('run', []))).lower()
    problems, out, used = [], {}, set()
    people = [it for it in dg['items'] if it.get('t') in ('player', 'coach')]
    labels = {str(it.get('label', '')).strip() for it in people}

    def role_for(it):
        lab = str(it.get('label', '')).strip()
        base = re.sub(r'\s*\(.*\)$', '', lab)
        if it.get('t') == 'coach' or base in ('Co', 'Coach'):
            for w, name, l in (('parent', 'Parent', 'Pa'), ('grown-up', 'Grown-up', 'G')):
                if has(text, w) and not has(text, 'coach'):
                    return l, name
            if base in ('Parent', 'Pa'):
                return 'Pa', 'Parent'
            if base == 'G':
                return 'G', 'Grown-up'
            return 'Co', 'Coach'
        if base in POS and base != 'OF':
            return base, POS[base]
        pick = {
            'T': ['roller', 'tosser', 'thrower', 'feeder', 'partner'],
            'R': ['runner', 'roller', 'receiver'],
            'F': ['fielder', 'infielder', 'outfielder', 'player', 'kid'],
            'P': ['pitcher', 'partner', 'player'],
            'C': ['catcher', 'receiver'],
            'B': ['batter', 'hitter'],
            'H': ['hitter', 'batter'],
            'Kid': ['kid', 'player'], 'Partner': ['partner'], 'Pa': ['partner', 'parent'], 'Parent': ['parent'],
            'A': ['partner', 'player'], 'Line': ['player', 'kid', 'fielder', 'runner'], 'Blob': ['player', 'kid'],
            'Pl': ['player', 'kid'], 'K': ['kid', 'player'], 'Ta': ['target player'], 'G': ['grown-up', 'parent'], 'IF': ['infielder', 'fielder'],
            'Re': ['receiver'], 'Fe': ['feeder'], 'OF': ['outfielder', 'fielder'], 'Cu': ['cutoff'],
        }.get(base)
        if pick:
            for w in pick:
                if has(text, w):
                    name, l = next((n, l) for ww, n, l in ROLE_WORDS if ww == w)
                    if base in ('Line', 'Blob'):
                        return base, base == 'Blob' and 'The blob (tagged players)' or 'Line of ' + name.lower() + 's'
                    return l, name
            problems.append(f'label {lab!r}: none of {pick} in the steps')
            return base, {'T': 'Thrower', 'R': 'Runner', 'F': 'Fielder', 'P': 'Pitcher', 'C': 'Catcher', 'B': 'Batter', 'H': 'Hitter'}.get(base, base)
        if re.fullmatch(r'R\d|\d', base):
            return base, ('Runner ' + base[1:]) if base.startswith('R') else 'Player ' + base
        if base == '':
            return '', 'Player'
        problems.append(f'label {lab!r} has no role word')
        return base, base

    for it in people:
        l, name = role_for(it)
        it['label'] = l
        out.setdefault(l, name)
    # Two different roles can't share one letter on the same diagram.
    names = {}
    for l, n in out.items():
        names.setdefault(n, l)
    # Every role the steps name should be on the diagram (coach is fine off
    # it when the drill is the players' own).
    drawn = {n.lower() for n in out.values()}
    for w, name, l in ROLE_WORDS:
        if w in ('player', 'kid', 'parent', 'grown-up', 'base coach', 'target player', 'cutoff'):
            continue
        if has(text, w) and not any(name.lower() in x or x in name.lower() for x in drawn):
            if w in ('fielder',) and any('fielder' in x or x in ('first baseman', 'second baseman', 'third baseman', 'shortstop') for x in drawn):
                continue
            problems.append(f'steps name a {w} the diagram does not show')
    leg = [[l, n] for l, n in out.items() if l]
    dg['legend'] = leg
    return problems
