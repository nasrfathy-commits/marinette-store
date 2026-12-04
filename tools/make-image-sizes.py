"""Product photo sizes for the menu (srcset): images/products/<name>.webp -> w240/ w320/ w480/ w800/.

The page (srcsetOf in index.html) lets the browser take the smallest copy that is sharp for
the slot and the screen. Existing copies are kept; only missing ones are made.
    python tools/make-image-sizes.py            # from the repository root
"""
import os
from PIL import Image

ROOT = os.path.join('images', 'products')
WIDTHS = (240, 320, 480, 800)

made = 0
for name in sorted(os.listdir(ROOT)):
    if not name.endswith('.webp'):
        continue
    src = None
    for w in WIDTHS:
        out = os.path.join(ROOT, f'w{w}', name)
        if os.path.exists(out):
            continue
        if src is None:
            src = Image.open(os.path.join(ROOT, name))
            src.load()
            mode = 'RGBA' if src.mode in ('RGBA', 'LA') else 'RGB'
            src = src.convert(mode)
        os.makedirs(os.path.dirname(out), exist_ok=True)
        h = round(src.size[1] * w / src.size[0])
        src.resize((w, h), Image.LANCZOS).save(out, 'WEBP', quality=82, method=6)
        made += 1
print(f'{made} copies made')
