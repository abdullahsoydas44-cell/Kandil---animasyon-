import sys, glob
from PIL import Image
d = sys.argv[1]; out = sys.argv[2] if len(sys.argv) > 2 else d + '/sheet.jpg'
fs = sorted(glob.glob(d + '/frame_*.png'))
ims = [Image.open(f) for f in fs]
w, h = ims[0].size
cols = 2
s = Image.new('RGB', (w * cols, h * ((len(ims) + cols - 1) // cols)))
for i, im in enumerate(ims): s.paste(im, ((i % cols) * w, (i // cols) * h))
s.save(out, quality=85)
