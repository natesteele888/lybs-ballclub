#!/usr/bin/env python3
"""Crops and sizes the 3D park stills for the cards: python3 scripts/field-parks.py STILLS_DIR [NEWER_DIR ...]

STILLS_DIR holds one big still a park, named as in scripts/field-parks.json.
A still or video in a later folder wins over the same name in an earlier one.
That file also says what each card must show, as [left, top, right, bottom]
in percent of the still: home plate, the infield and the dugouts.
  view   most cards, twice as wide as tall
  strip  the scoreboard during a game, four times as wide as tall
Change the numbers (or swap a still under the same name) and run it again.
A park's 360 video (no sound, a few MB at most) plays on Home's game card. Its
"video" in the json names three files: {video}.mp4 for computers,
{video}-small.mp4 for phones and {video}-first-frame.jpg, which shows until it
plays. They come out as {file}-360*, and git leaves those out (.gitignore): they
are big and get redone. Without them the card keeps the still.
Out come assets/fields/{file}-{view|strip}-{400,800,1400}.webp and
js/field-parks-list.js, which says what each field shows. Needs Pillow."""
import hashlib, json, os, shutil, sys
from PIL import Image

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..')
SHAPES = {'view': 2.0, 'strip': 4.0}
SIZES = [(400, 80), (800, 80), (1400, 78)]

def crop(im, box, ratio):
    """The smallest piece of that shape that holds the whole box, kept inside the still."""
    W, H = im.size
    x0, y0, x1, y1 = box[0] * W / 100, box[1] * H / 100, box[2] * W / 100, box[3] * H / 100
    w, h = x1 - x0, y1 - y0
    if w / h < ratio: w = h * ratio
    else: h = w / ratio
    if w > W: w, h = W, W / ratio
    x = min(max((x0 + x1 - w) / 2, 0), W - w); y = min(max((y0 + y1 - h) / 2, 0), H - h)
    return im.crop((round(x), round(y), round(x + w), round(y + h)))

def main(*dirs):
    parks = json.load(open(os.path.join(ROOT, 'scripts', 'field-parks.json')))
    out = os.path.join(ROOT, 'assets', 'fields'); os.makedirs(out, exist_ok=True)
    files = {f: os.path.join(d, f) for d in dirs for f in sorted(os.listdir(d))}
    stills = {os.path.splitext(f)[0]: path for f, path in files.items() if f.lower().endswith(('.jpg', '.jpeg', '.png', '.webp'))}
    listed = {}
    for field, p in parks.items():
        name = p['file']
        if name not in stills: print('no still for', field, f'({name})'); continue
        im = Image.open(stills[name]).convert('RGB'); kb = []
        for shape, ratio in SHAPES.items():
            c = crop(im, p[shape], ratio)
            for w, q in SIZES:
                f = os.path.join(out, f'{name}-{shape}-{w}.webp')
                c.resize((w, round(w / ratio)), Image.LANCZOS).save(f, 'WEBP', quality=q, method=6); kb.append(os.path.getsize(f) // 1024)
        tag = hashlib.sha1(open(stills[name], 'rb').read() + json.dumps(p).encode()); listed[field] = {'file': name}
        big, small, first = (files.get(p.get('video', '') + end) for end in ('.mp4', '-small.mp4', '-first-frame.jpg'))
        if big and small and first:
            shutil.copyfile(big, os.path.join(out, f'{name}-360.mp4')); shutil.copyfile(small, os.path.join(out, f'{name}-360-small.mp4'))
            c = crop(Image.open(first).convert('RGB'), [0, 0, 100, 100], SHAPES['view'])
            for w, q in SIZES: c.resize((w, round(w / 2)), Image.LANCZOS).save(os.path.join(out, f'{name}-360-first-{w}.webp'), 'WEBP', quality=q, method=6)
            tag.update(open(small, 'rb').read()); listed[field]['video'] = f'{name}-360'
        elif p.get('video'): print('no video for', field, f"({p['video']})")
        listed[field]['v'] = tag.hexdigest()[:8]
        print(name, im.size, 'KB', kb)
    with open(os.path.join(ROOT, 'js', 'field-parks-list.js'), 'w') as f:
        f.write('/* Made by scripts/field-parks.py: which 3D park each field shows (js/field-parks.js). */\nwindow.FIELD_PARKS = ' + json.dumps(listed, indent=1) + ';\n')

if __name__ == '__main__':
    if len(sys.argv) < 2: sys.exit(__doc__)
    main(*sys.argv[1:])
