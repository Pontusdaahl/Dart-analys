"""Renderar demo/demo.mp4 från demo/demo-pose.json (en enkel figur som kastar 3 pilar från sidan).
Kör: python3 tools/render-demo.py   (kräver Pillow och ffmpeg)"""
import json, math, subprocess, sys, pathlib
from PIL import Image, ImageDraw, ImageFont

root = pathlib.Path(__file__).resolve().parent.parent
d = json.loads((root / 'demo' / 'demo-pose.json').read_text())
W, H, fps = d['width'], d['height'], d['fps']
S = 2  # supersampling

R = dict(sh=12, el=14, wr=16, idx=20, ear=8, hip=24, knee=26, ank=28, heel=30, foot=32)
L = dict(sh=11, el=13, wr=15, idx=19, ear=7, hip=23, knee=25, ank=27, heel=29, foot=31)

try:
    font = ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf', 30 * S)
    small = ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf', 24 * S)
except OSError:
    font = small = ImageFont.load_default()

def bg():
    im = Image.new('RGB', (W * S, H * S))
    dr = ImageDraw.Draw(im)
    for y in range(0, H * S, 4):
        c = int(34 + 22 * y / (H * S))
        dr.rectangle([0, y, W * S, y + 4], fill=(c, c + 2, c + 8))
    dr.rectangle([0, 1200 * S, W * S, H * S], fill=(58, 48, 40))
    dr.line([0, 1200 * S, W * S, 1200 * S], fill=(90, 80, 70), width=3 * S)
    return im

BG = bg()

def P(lm, i):
    return (lm[i][0] * S, lm[i][1] * S)

def limb(dr, a, b, w, col):
    dr.line([a, b], fill=col, width=int(w * S))
    r = w * S / 2
    for p in (a, b):
        dr.ellipse([p[0] - r, p[1] - r, p[0] + r, p[1] + r], fill=col)

proc = subprocess.Popen(['ffmpeg', '-loglevel', 'error', '-y', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-s', f'{W}x{H}',
                         '-r', str(fps), '-i', '-', '-c:v', 'libx264', '-preset', 'slow', '-crf', '26', '-pix_fmt', 'yuv420p',
                         '-movflags', '+faststart', str(root / 'demo' / 'demo.mp4')], stdin=subprocess.PIPE)

for i, lm in enumerate(d['frames']):
    t = i / fps
    im = BG.copy()
    dr = ImageDraw.Draw(im)
    # Bakre sidan (mörkare)
    back = (70, 74, 90)
    limb(dr, P(lm, L['hip']), P(lm, L['knee']), 30, (52, 56, 66))
    limb(dr, P(lm, L['knee']), P(lm, L['ank']), 26, (52, 56, 66))
    limb(dr, P(lm, L['ank']), P(lm, L['foot']), 16, (30, 30, 34))
    limb(dr, P(lm, L['sh']), P(lm, L['el']), 22, back)
    limb(dr, P(lm, L['el']), P(lm, L['wr']), 18, back)
    # Bål
    sh, hip = P(lm, R['sh']), P(lm, R['hip'])
    dr.polygon([(sh[0] - 46 * S, sh[1] - 6 * S), (sh[0] + 34 * S, sh[1] - 6 * S), (hip[0] + 34 * S, hip[1] + 10 * S), (hip[0] - 40 * S, hip[1] + 10 * S)], fill=(150, 40, 48))
    # Främre ben
    limb(dr, P(lm, R['hip']), P(lm, R['knee']), 32, (72, 78, 92))
    limb(dr, P(lm, R['knee']), P(lm, R['ank']), 28, (72, 78, 92))
    limb(dr, P(lm, R['ank']), P(lm, R['foot']), 18, (26, 26, 30))
    # Huvud
    nose = P(lm, 0)
    hc = (nose[0] - 22 * S, nose[1] - 8 * S)
    dr.ellipse([hc[0] - 50 * S, hc[1] - 58 * S, hc[0] + 50 * S, hc[1] + 58 * S], fill=(226, 186, 156))
    dr.chord([hc[0] - 52 * S, hc[1] - 62 * S, hc[0] + 52 * S, hc[1] + 30 * S], 160, 350, fill=(60, 42, 30))
    dr.line([(sh[0] - 8 * S, sh[1] - 10 * S), (hc[0] - 6 * S, hc[1] + 50 * S)], fill=(226, 186, 156), width=26 * S)
    # Kastarm
    skin = (226, 186, 156)
    limb(dr, P(lm, R['sh']), P(lm, R['el']), 26, (150, 40, 48))
    limb(dr, P(lm, R['el']), P(lm, R['wr']), 20, skin)
    wr, ix = P(lm, R['wr']), P(lm, R['idx'])
    limb(dr, wr, ix, 16, skin)
    # Pil i handen fram till release
    held = not any(0 <= t - r < 1.2 for r in d['releases'])
    if held:
        # Pilen pekar framåt mot tavlan, lätt uppåt.
        a = math.radians(-12)
        ux, uy = math.cos(a), math.sin(a)
        tip = (ix[0] + ux * 40 * S, ix[1] + uy * 40 * S)
        tail = (ix[0] - ux * 45 * S, ix[1] - uy * 45 * S)
        dr.line([tail, tip], fill=(210, 210, 220), width=5 * S)
        dr.polygon([tail, (tail[0] - ux * 22 * S - uy * 12 * S, tail[1] - uy * 22 * S + ux * 12 * S),
                    (tail[0] - ux * 22 * S + uy * 12 * S, tail[1] - uy * 22 * S - ux * 12 * S)], fill=(76, 194, 255))
    # Texter
    dr.text((24 * S, 30 * S), 'DEMO – simulerad spelare', font=font, fill=(245, 185, 66))
    dr.text((W * S - 24 * S, 330 * S), 'tavlan →', font=small, fill=(200, 200, 210), anchor='rm')
    frame = im.resize((W, H), Image.LANCZOS)
    proc.stdin.write(frame.tobytes())

proc.stdin.close()
proc.wait()
print('klar', len(d['frames']), 'bildrutor')
