#!/usr/bin/env python3
import sys
from PIL import Image
path=sys.argv[1] if len(sys.argv)>1 else 'screenshots/1-cover.jpg'
im=Image.open(path).convert('RGB'); W,H=im.size; px=im.load()
dark=[(x,y) for y in range(0,H,4) for x in range(0,W,4) if sum(px[x,y])<90]
if dark:
    xs=[p[0] for p in dark]; ys=[p[1] for p in dark]
    print(f'{path} {W}x{H} dark-silhouette bbox width {(max(xs)-min(xs))/W*100:.0f}% height {(max(ys)-min(ys))/H*100:.0f}% top {min(ys)/H*100:.0f}%')
else:
    print(f'{path} {W}x{H} no dark silhouette')
for name,test in [('gold',lambda r,g,b:r>180 and g>140 and b<110),('teal',lambda r,g,b:g>150 and b>120 and r<110),('paleblue',lambda r,g,b:b>170 and r>110 and g>170)]:
    pts=[(x,y) for y in range(0,H//2,3) for x in range(0,W,3) if test(*px[x,y])]
    print(name, 'pixels', len(pts), ('x-range %.0f-%.0f%%'%(min(p[0] for p in pts)/W*100,max(p[0] for p in pts)/W*100)) if pts else '')
import os; im.resize((160,90)).save(os.path.join(os.path.dirname(path) or '.','cover-thumb-160.jpg'))
print('thumbnail screenshots/cover-thumb-160.jpg written')
