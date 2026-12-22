#!/usr/bin/env python3
"""Draws a small library of made-up landscapes with dates taken, for screenshots and smoke tests. No real photos.

  demo-photos.py OUTPUT_FOLDER [COUNT]
"""
import math
import os
import random
import subprocess
import sys

from PIL import Image, ImageDraw, ImageFilter

out, count = sys.argv[1], int(sys.argv[2]) if len(sys.argv) > 2 else 40
random.seed(4)
SKIES = [((20, 30, 70), (240, 140, 90)), ((110, 170, 220), (235, 240, 245)), ((40, 20, 60), (220, 90, 120)),
         ((30, 60, 90), (150, 200, 210)), ((230, 180, 120), (250, 230, 200)), ((15, 20, 35), (60, 80, 120))]
LANDS = [(30, 50, 40), (60, 70, 50), (90, 70, 50), (40, 40, 60), (120, 90, 60), (20, 30, 30)]


def picture(i):
    tall = i % 4 == 1
    w, h = (900, 1200) if tall else (1400, 1000)
    top, low = SKIES[i % len(SKIES)]
    strip = Image.new("RGB", (1, h))
    for y in range(h):
        strip.putpixel((0, y), tuple(int(a + (b - a) * y / h) for a, b in zip(top, low)))
    im = strip.resize((w, h))
    d = ImageDraw.Draw(im)
    x, y, r = random.randint(w // 5, w * 4 // 5), random.randint(h // 8, h // 2), random.randint(30, 90)
    d.ellipse((x - r, y - r, x + r, y + r), fill=(255, 244, 220))
    land = LANDS[(i * 5) % len(LANDS)]
    for layer in range(4):
        base, size, phase = h * (0.5 + layer * 0.13), 90 - layer * 12, random.random() * 9
        points = [(px, base + size * math.sin(px / (170 - layer * 25) + phase) + size / 3 * math.sin(px / 41 + phase * 2)) for px in range(0, w + 20, 20)]
        shade = tuple(int(c * (1.5 - layer * 0.35)) for c in land)
        d.polygon(points + [(w, h), (0, h)], fill=shade)
    return im.filter(ImageFilter.GaussianBlur(0.7))


FOLDERS = ["", "Goa", "Goa", "Walks", "", "Screenshots"]
for i in range(count):
    folder = os.path.join(out, FOLDERS[i % len(FOLDERS)])
    os.makedirs(folder, exist_ok=True)
    month, year = 11 - (i // 9) % 11, 2026 - (i // 9) // 11
    exif = Image.Exif()
    exif.get_ifd(0x8769)[0x9003] = f"{year}:{month:02d}:{28 - i % 9 * 3:02d} {8 + i % 11:02d}:{i % 60:02d}:00"
    name = f"Screenshot {i}.jpg" if folder.endswith("Screenshots") else f"IMG_{2000 + i}.jpg"
    picture(i).save(os.path.join(folder, name), quality=88, exif=exif)
try:
    subprocess.run(["ffmpeg", "-loglevel", "error", "-y", "-f", "lavfi", "-i", "mandelbrot=s=960x540:r=25", "-t", "4", "-pix_fmt", "yuv420p",
                    "-metadata", "creation_time=2026-11-27T09:00:00Z", os.path.join(out, "clip.mp4")], check=True)
except (OSError, subprocess.CalledProcessError) as error:
    print("no demo video:", error)
