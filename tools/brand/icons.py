"""Pack rendered PNGs into Windows .ico files (multi-resolution) with Pillow."""
import os
from PIL import Image
ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
P = os.path.join(ROOT, 'brand', 'icons', 'png')
def pack(name, sizes, out):
    imgs = [Image.open(os.path.join(P, f'{name}-{s}.png')).convert('RGBA') for s in sizes]
    big = imgs[-1]
    big.save(out, format='ICO', sizes=[(s, s) for s in sizes], append_images=imgs[:-1])
I = os.path.join(ROOT, 'brand', 'icons')
pack('app-icon', [16, 20, 24, 32, 40, 48, 64, 128, 256], os.path.join(I, 'app-icon.ico'))
pack('app-icon', [16, 32, 48], os.path.join(I, 'favicon.ico'))
for n in ('tray-white', 'tray-black', 'tray-active', 'tray-active-black'):
    pack(n, [16, 20, 24, 32, 48], os.path.join(I, f'{n}.ico'))
print('ico ok')

# grain-heavy hero images ship as JPEG: a tenth of the PNG size, no visible loss
M = os.path.join(ROOT, 'brand', 'media')
for n in os.listdir(M):
    if n.endswith('.png') and n != 'brand-board.png':
        Image.open(os.path.join(M, n)).convert('RGB').save(os.path.join(M, n[:-4] + '.jpg'), quality=90, optimize=True, progressive=True)
        os.remove(os.path.join(M, n))

# keep the demo site's icons and social card in step with the brand
import shutil
PUB = os.path.join(ROOT, 'apps', 'demo', 'public')
B = os.path.join(ROOT, 'brand')
for src, dst in [('icons/favicon.svg', 'favicon.svg'), ('icons/favicon.ico', 'favicon.ico'),
                 ('icons/png/app-icon-180.png', 'apple-touch-icon.png'), ('media/og.jpg', 'og.jpg'), ('logo/mark.svg', 'mark.svg')]:
    shutil.copyfile(os.path.join(B, src), os.path.join(PUB, dst))
shutil.copyfile(os.path.join(B, 'media/og.jpg'), os.path.join(ROOT, 'docs', 'media', 'og.jpg'))
print('synced demo public/')
