#!/usr/bin/env python3
"""Sizes the 3D park stills for the cards: python3 scripts/field-parks.py STILLS_DIR

STILLS_DIR holds one big still a park, 16:9, named as in PARKS below. Each
comes out as assets/fields/{file}-{640,1280,2400}.webp, and js/field-parks-list.js
says which field shows which. Needs Pillow."""
import hashlib, json, os, sys
from PIL import Image

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..')
# field id: [still, spot a tight crop keeps (across %, down %), the same for a short row]
PARKS = json.load(open(os.path.join(ROOT, 'scripts', 'field-parks.json')))
SIZES = [(640, 74), (1280, 76), (2400, 74)]

def main(src):
    out = os.path.join(ROOT, 'assets', 'fields'); os.makedirs(out, exist_ok=True)
    stills = {os.path.splitext(f)[0]: os.path.join(src, f) for f in os.listdir(src) if f.lower().endswith(('.jpg', '.jpeg', '.png', '.webp'))}
    done, listed = {}, {}
    for field, p in PARKS.items():
        name = p['file']
        if name not in stills: print('no still for', field, f'({name})'); continue
        if name not in done:
            raw = open(stills[name], 'rb').read(); im = Image.open(stills[name]).convert('RGB'); kb = []
            for w, q in SIZES:
                f = os.path.join(out, f'{name}-{w}.webp'); w2 = min(w, im.width)
                im.resize((w2, round(im.height * w2 / im.width)), Image.LANCZOS).save(f, 'WEBP', quality=q, method=6); kb.append(os.path.getsize(f) // 1024)
            done[name] = hashlib.sha1(raw).hexdigest()[:8]; print(name, im.size, 'KB', kb)
        listed[field] = dict(p, v=done[name])
    with open(os.path.join(ROOT, 'js', 'field-parks-list.js'), 'w') as f:
        f.write('/* Made by scripts/field-parks.py: which 3D park each field shows (js/field-parks.js). */\nwindow.FIELD_PARKS = ' + json.dumps(listed, indent=1) + ';\n')

if __name__ == '__main__':
    if len(sys.argv) != 2: sys.exit(__doc__)
    main(sys.argv[1])
