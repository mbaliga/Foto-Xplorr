#!/usr/bin/env python3
"""Draws the made-up photo library the tests and screenshots use. Nothing here is a photograph of anything or anyone.

  python3 scripts/make-pictures.py            (needs numpy, Pillow and ffmpeg; the results are committed)

Landscapes are ray-cast height fields with sun, haze and grain; the rest are painted from noise.
"""
import json
import os
import subprocess
import sys

import numpy as np
from PIL import Image, ImageFilter
from PIL.TiffImagePlugin import IFDRational as R

OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "e2e", "pictures")
rng = np.random.default_rng(11)


def noise(h, w, cells, seed, octaves=5, gain=0.5, wrap=False):
    """Fractal value noise, 0..1, smooth."""
    g = np.random.default_rng(seed)
    out, amp, total = np.zeros((h, w)), 1.0, 0.0
    ch, cw = cells
    for _ in range(octaves):
        a = g.random((int(ch) + 3, int(cw) + 3))
        if wrap:
            a[-3:] = a[:3]
            a[:, -3:] = a[:, :3]
        ys, xs = np.linspace(0, ch, h, endpoint=False), np.linspace(0, cw, w, endpoint=False)
        yi, xi = ys.astype(int), xs.astype(int)
        fy, fx = ys - yi, xs - xi
        fy, fx = fy * fy * (3 - 2 * fy), fx * fx * (3 - 2 * fx)
        top = a[yi][:, xi] * (1 - fx) + a[yi][:, xi + 1] * fx
        low = a[yi + 1][:, xi] * (1 - fx) + a[yi + 1][:, xi + 1] * fx
        out += amp * (top * (1 - fy[:, None]) + low * fy[:, None])
        total += amp
        amp *= gain
        ch, cw = ch * 2, cw * 2
        if max(ch, cw) > 2 * max(h, w):
            break
    return out / total


def mix(a, b, t):
    t = np.clip(t, 0, 1)[..., None]
    return np.asarray(a) * (1 - t) + np.asarray(b) * t


def sky(h, w, top, low, cloud, seed, amount=0.5, sun=None, sun_colour=(1.0, 0.86, 0.6)):
    y = np.linspace(0, 1, h)[:, None] * np.ones((1, w))
    im = mix(top, low, y ** 1.3)
    c = noise(h, w, (5, 3), seed, 6, 0.55)
    im = mix(im.reshape(-1, 3), cloud, (np.clip((c - 0.5) * 3.2, 0, 1) * amount * (0.35 + 0.65 * y)).ravel()).reshape(h, w, 3)
    if sun:
        yy, xx = np.mgrid[0:h, 0:w]
        d = np.hypot((xx / w - sun[0]) * w / h, yy / h - sun[1])
        im = im + np.exp(-(d / 0.022) ** 4)[..., None] * 1.2 + (np.exp(-d * 5.5) * 0.55)[..., None] * np.array(sun_colour)
    return im


def terrain(w, h, seed, palette, view, haze, sun=(0.75, 0.2), water=None, rough=0.5, scale=1.0):
    """Looks across a height field from inside it. `palette` maps height and slope to colour."""
    n = 1024
    z = noise(n, n, (5 * scale, 5 * scale), seed, 9, rough, wrap=True)
    z = (z - z.min()) / (z.max() - z.min())
    ridged = 1 - np.abs(noise(n, n, (7 * scale, 7 * scale), seed + 1, 8, 0.5, wrap=True) * 2 - 1)
    z = z ** 1.6 * 0.65 + ridged ** 3 * 0.35 * z
    gy, gx = np.gradient(z * 90)
    light = np.array([-0.62, -0.35, 0.7])
    nx, ny, nz = -gx, -gy, np.ones_like(z)
    ln = np.sqrt(nx ** 2 + ny ** 2 + 1)
    shade = np.clip((nx * light[0] + ny * light[1] + nz * light[2]) / ln, 0, 1)
    slope = 1 - 1 / ln
    detail = noise(n, n, (90, 90), seed + 2, 4, 0.6, wrap=True)
    colour = palette(z, slope, detail) * (0.28 + 0.95 * shade[..., None])
    if water is not None:
        wet = z < water
        colour[wet] = np.array(view["water"]) * (0.8 + 0.3 * detail[wet][:, None])
        z = np.maximum(z, water)
    im = np.array(view["sky"], copy=True)
    horizon = h * view["horizon"]
    relief, focal = view["high"], 0.9 * max(w, h)
    lowest = np.full(w, h)
    cx, cy, ang = view["at"]
    step = np.arange(0, 40, 2.0)
    path = z[((cy + np.cos(ang) * step) % n).astype(int), ((cx + np.sin(ang) * step) % n).astype(int)]
    eye = path.max() * relief + view["eye"]
    fov = (np.arange(w) - w / 2) / focal
    dirx, diry = np.sin(ang) + np.cos(ang) * fov, np.cos(ang) - np.sin(ang) * fov

    def at(a, px, py):
        xi, yi = np.floor(px).astype(int), np.floor(py).astype(int)
        fx, fy = px - xi, py - yi
        if a.ndim == 3:
            fx, fy = fx[:, None], fy[:, None]
        g = lambda dy, dx: a[(yi + dy) % n, (xi + dx) % n]
        return (g(0, 0) * (1 - fx) + g(0, 1) * fx) * (1 - fy) + (g(1, 0) * (1 - fx) + g(1, 1) * fx) * fy

    dist = 6.0
    while dist < 760:
        px, py = cx + dirx * dist, cy + diry * dist
        y = (horizon - (at(z, px, py) * relief - eye) * focal / dist).astype(int)
        hit = np.nonzero(y < lowest)[0]
        if len(hit):
            fog = 1 - np.exp(-((dist / 760) ** 1.4) * haze)
            close = 0.82 + 0.36 * at(detail, px * 7, py * 7) if dist < 160 else np.ones(w)
            c = at(colour, px, py) * close[:, None] * (1 - fog) + np.array(view["fog"]) * fog
            for x in hit:
                top = max(0, y[x])
                im[top:lowest[x], x] = c[x]
                lowest[x] = top
        dist *= 1.0035
        dist += 0.03
    return im


def finish(im, grain=0.018, curve=1.06, blur=0.6, vignette=0.16):
    h, w, _ = im.shape
    im = np.clip(im, 0, 1.4)
    im = 1 - np.exp(-im * 1.55)
    im = im / im.max() if im.max() > 1 else im
    im = np.clip(im, 0, 1) ** (1 / curve)
    s = im * im * (3 - 2 * im)
    im = im * 0.62 + s * 0.38
    yy, xx = np.mgrid[0:h, 0:w]
    im = im * (1 - vignette * (((xx / w - 0.5) ** 2 + (yy / h - 0.5) ** 2) * 2))[..., None]
    pic = Image.fromarray((np.clip(im, 0, 1) * 255).astype("uint8")).filter(ImageFilter.GaussianBlur(blur))
    a = np.asarray(pic).astype(float) / 255 + rng.normal(0, grain, (h, w, 1))
    return Image.fromarray((np.clip(a, 0, 1) * 255).astype("uint8"))


def alpine(z, s, d):
    c = mix(np.array([0.20, 0.27, 0.12]), np.array([0.36, 0.34, 0.30]), ((z - 0.25) * 4 + s * 3 + (d - 0.5)).ravel()).reshape(*z.shape, 3)
    return np.where(((z > 0.42 + (d - 0.5) * 0.25) & (s < 0.45))[..., None], np.array([0.93, 0.95, 1.0]), c)


def desert(z, s, d):
    return mix(np.array([0.80, 0.50, 0.26]), np.array([0.52, 0.25, 0.14]), (s * 2.4 + (d - 0.5) * 0.6).ravel()).reshape(*z.shape, 3)


def green(z, s, d):
    c = mix(np.array([0.24, 0.40, 0.12]), np.array([0.45, 0.47, 0.18]), (z * 1.6 + (d - 0.5) * 1.6).ravel()).reshape(*z.shape, 3)
    return mix(c.reshape(-1, 3), np.array([0.40, 0.33, 0.27]), (s * 3.4 - 0.7).ravel()).reshape(*z.shape, 3)


def snow(z, s, d):
    return mix(np.array([0.88, 0.92, 1.0]), np.array([0.26, 0.29, 0.35]), (s * 3.2 - 0.5 + (d - 0.5) * 0.7).ravel()).reshape(*z.shape, 3)


def sea(w, h, seed, top, low, sun, tint):
    hz = int(h * 0.52)
    s = sky(hz, w, top, low, (1.0, 0.75, 0.6), seed, 0.75, (sun[0], sun[1] * h / hz))
    yy = np.arange(h - hz)
    depth = (yy + 2) / (h - hz)
    rows = np.clip(hz - 1 - (depth ** 0.8 * hz * 0.9), 0, hz - 1).astype(int)
    waves = np.zeros((h - hz, w))
    g = np.random.default_rng(seed + 5)
    for k in range(6):
        phase = noise(h - hz, w, (60 * (k + 1), 7 * (k + 1)), seed + k, 2)
        waves += (phase - 0.5) / (k + 1)
    waves = waves / waves.std() * 0.5
    im = s[rows] * np.array(tint) * (0.55 + 0.35 * (1 - depth[:, None, None]))
    xx = np.arange(w) / w
    glint = np.exp(-(((xx - sun[0]) / (0.03 + 0.16 * depth[:, None])) ** 2)) * np.clip(waves + 0.25, 0, 2) * 0.95
    im = im * (1 + waves[..., None] * (0.10 + 0.25 * depth[:, None, None])) + glint[..., None] * np.array([1.0, 0.78, 0.5])
    del g
    return np.concatenate([s, im])


def bokeh(w, h, seed, base, colours, count=90, big=0.06, flower=None):
    g = np.random.default_rng(seed)
    im = mix(np.array(base), np.array(base) * 2.2, noise(h, w, (3, 3), seed, 3).ravel()).reshape(h, w, 3)
    yy, xx = np.mgrid[0:h, 0:w]
    for _ in range(count):
        cx, cy, r = g.random() * w, h * (0.15 + 0.7 * g.beta(2.2, 2.0)), max(w, h) * big * (0.25 + g.random() ** 2)
        d = np.hypot(xx - cx, yy - cy) / r
        disc = np.clip((1 - d) * r / 2.2, 0, 1) * (0.75 + 0.35 * np.clip(d, 0, 1) ** 6)
        im += disc[..., None] * np.array(colours[g.integers(len(colours))]) * (0.12 + 0.5 * g.random())
    if flower:
        cx, cy, r0 = flower["x"] * w, flower["y"] * h, flower["r"] * min(w, h)
        a, d = np.arctan2(yy - cy, xx - cx), np.hypot(xx - cx, yy - cy) / r0
        stem = np.exp(-(((xx - cx - 14 * np.sin((yy - cy) / 90)) / 5.5) ** 2)) * (yy > cy)
        im = mix(im.reshape(-1, 3), np.array([0.17, 0.33, 0.10]), np.clip(stem * 1.3, 0, 1).ravel()).reshape(h, w, 3)
        for layer in range(4):
            k, turn = flower["petals"], layer * 0.37
            rim = (1 - layer * 0.18) * (0.62 + 0.38 * np.abs(np.cos((a + turn) * k / 2)) ** 0.7)
            vein = 0.86 + 0.14 * np.cos((a + turn) * k * 9) * d
            inside = np.clip((rim - d) * r0 / 2, 0, 1)
            lit = (0.55 + 0.5 * d / rim) * vein * (0.86 + 0.16 * np.sin(a - 0.8)) * (0.92 + layer * 0.05)
            im = im * (1 - inside[..., None]) + np.array(flower["colour"]) * (lit * inside)[..., None]
        eye = np.clip((0.2 - d) * r0 / 2, 0, 1)
        seeds = 0.7 + 0.5 * noise(h, w, (h / 5, w / 5), seed + 3, 1)
        im = im * (1 - eye[..., None]) + np.array([0.95, 0.68, 0.16]) * (seeds * eye)[..., None]
    return im


def forest(w, h, seed, fog, trunk, floor):
    im = mix(np.array(fog) * 1.08, np.array(fog) * 0.8, (np.linspace(0, 1, h)[:, None] * np.ones((1, w))).ravel()).reshape(h, w, 3)
    im *= (0.92 + 0.16 * noise(h, w, (3, 4), seed, 5))[..., None]
    g = np.random.default_rng(seed)
    yy, xx = np.mgrid[0:h, 0:w]
    for layer in range(6):
        near = (layer + 1) / 6
        ground = h * (0.60 + 0.30 * near ** 1.4)
        for _ in range(int(22 - layer * 3)):
            cx, r = g.random() * w * 1.1 - 0.05 * w, w * (0.004 + 0.026 * near ** 2) * (0.7 + 0.7 * g.random())
            lean = g.normal(0, 0.02)
            u = (xx - cx - (yy - h / 2) * lean) / (r * (1 + 0.35 * np.exp(-(ground - yy) / (h * 0.05)) * (yy < ground)))
            cover = np.clip((1 - np.abs(u)) * r / 1.2, 0, 1) * (yy < ground + r)
            bark = 0.7 + 0.5 * noise(h, w, (h / 26, w / max(3, r)), seed + layer, 2)
            c = np.array(trunk) * (bark * (0.55 + 0.6 * np.clip(0.5 - u * 0.5, 0, 1)))[..., None]
            c = c * near ** 0.8 + np.array(fog) * 0.92 * (1 - near ** 0.8)
            im = im * (1 - cover[..., None]) + c * cover[..., None]
        soil = np.clip((yy - ground + 22 * (noise(h, w, (4, 9), seed + 20 + layer, 4) - 0.5)) / 6, 0, 1)
        tex = 0.6 + 0.8 * noise(h, w, (h / 7, w / 12), seed + 30 + layer, 3)
        c = np.array(floor) * tex[..., None] * near ** 0.7 + np.array(fog) * 0.85 * (1 - near ** 0.7)
        im = im * (1 - soil[..., None]) + c * soil[..., None]
    shaft = np.clip(noise(h, w, (1, 9), seed + 9, 2) - 0.5, 0, 1) * np.linspace(1, 0.1, h)[:, None]
    return im + shaft[..., None] * np.array([1.0, 0.92, 0.7]) * 0.8


def stars(w, h, seed):
    g = np.random.default_rng(seed)
    yy, xx = np.mgrid[0:h, 0:w]
    im = mix(np.array([0.012, 0.02, 0.06]), np.array([0.10, 0.13, 0.22]), ((yy / h) ** 2).ravel()).reshape(h, w, 3)
    band = np.exp(-(((xx / w - 0.25 - 0.45 * (1 - yy / h)) * 3.6) ** 2)) * noise(h, w, (6, 4), seed, 7, 0.6) ** 2
    im += band[..., None] * np.array([0.75, 0.62, 0.72])
    for _ in range(1500):
        x, y, b = g.integers(1, w - 1), g.integers(1, int(h * 0.86)), g.random() ** 7 * 2.4 + 0.12
        im[y, x] += b * np.array([1, 0.95, 0.9 + 0.2 * g.random()])
        if b > 0.9:
            im[y - 1:y + 2, x - 1:x + 2] += b * 0.35
    ridge = h * 0.80 - noise(1, w, (1, 5), seed + 1, 7)[0] * h * 0.16
    im[yy > ridge] = np.array([0.008, 0.010, 0.016])
    return im


def facade(w, h, seed, wall, glass, warm=0.18):
    """A tower from below: a grid of windows that narrows upward, each lit or reflecting the sky."""
    g = np.random.default_rng(seed)
    yy, xx = np.mgrid[0:h, 0:w]
    im = sky(h, w, (0.16, 0.30, 0.55), (0.62, 0.74, 0.86), (0.95, 0.95, 0.97), seed, 0.8)
    for tower, (cx, half, top, k) in enumerate([(0.78, 0.30, 0.22, 0.75), (0.30, 0.34, 0.06, 1.0)]):
        p = 0.45 + 0.55 * yy / h
        u, v = (xx / w - cx) / (half * p), (np.log(p) - np.log(0.45)) / (np.log(1.0) - np.log(0.45))
        inside = (np.abs(u) < 1) & (yy / h > top)
        nx, ny = 11, 26
        gu, gv = (u + 1) / 2 * nx, v * ny
        iu, iv = np.clip(gu.astype(int), 0, nx - 1), np.clip(gv.astype(int), 0, ny - 1)
        fu, fv = gu - iu, gv - iv
        pane = (fu > 0.10) & (fu < 0.90) & (fv > 0.16) & (fv < 0.86)
        lit = g.random((ny, nx))[iv, iu]
        refl = noise(h, w, (4, 5), seed + tower, 4)
        c = np.array(wall) * (0.6 + 0.3 * (1 - u[..., None]) / 2 + 0.05)
        gl = np.array(glass) * (0.35 + 1.0 * refl[..., None]) * (0.8 + 0.4 * lit[..., None])
        gl = np.where((lit < warm)[..., None], np.array([1.0, 0.72, 0.38]) * (0.75 + 0.5 * fv[..., None]), gl)
        c = np.where(pane[..., None], gl, c) * k
        im = np.where(inside[..., None], c, im)
    return im


def view(w, h, top, low, cloud, seed, amount, sun, horizon, eye, high, at, fog, water=(0.1, 0.2, 0.28)):
    return dict(sky=sky(h, w, top, low, cloud, seed, amount, sun), horizon=horizon, eye=eye, high=high, at=at, fog=fog, water=water)


L, P, Q = (1200, 800), (800, 1067), (1000, 1000)
W = (1600, 900)
T = lambda s, pal, v, z=1.6, **k: (lambda w, h: terrain(w, h, s, pal, view(w, h, *v), z, **k))
DAY = ((0.18, 0.36, 0.72), (0.70, 0.83, 0.95), (1.0, 1.0, 1.0))
DUSK = ((0.16, 0.18, 0.40), (0.98, 0.56, 0.36), (1.0, 0.70, 0.62))
HAZE = ((0.52, 0.60, 0.70), (0.92, 0.88, 0.82), (1.0, 0.97, 0.92))
SCENES = [
    ("ridge", L, T(3, alpine, (*DAY, 1, 0.8, None, 0.42, 16, 150, (120, 200, 0.4), (0.66, 0.78, 0.90)))),
    ("lake", W, T(8, green, (*DAY, 5, 0.7, None, 0.44, 16, 130, (700, 90, 1.9), (0.72, 0.82, 0.90), (0.10, 0.24, 0.33)), water=0.20)),
    ("dunes", L, T(21, desert, (*HAZE, 3, 0.3, None, 0.34, 12, 46, (300, 640, 2.8), (0.93, 0.83, 0.70)), rough=0.36)),
    ("coast", P, T(14, green, (*DUSK, 9, 0.9, (0.66, 0.30), 0.42, 24, 120, (50, 480, 0.9), (0.95, 0.62, 0.48), (0.42, 0.30, 0.34)), water=0.24)),
    ("winter", L, T(33, snow, (*HAZE, 12, 0.5, None, 0.36, 18, 120, (830, 300, 3.6), (0.88, 0.90, 0.95)))),
    ("canyon", P, T(40, desert, (*DAY, 17, 0.6, None, 0.34, 14, 150, (510, 510, 5.1), (0.84, 0.74, 0.70)), rough=0.52)),
    ("sunset", L, lambda w, h: sea(w, h, 4, (0.20, 0.20, 0.45), (1.0, 0.52, 0.26), (0.62, 0.42), (0.75, 0.72, 0.85))),
    ("harbour", W, lambda w, h: sea(w, h, 31, (0.10, 0.12, 0.28), (0.88, 0.42, 0.42), (0.24, 0.46), (0.62, 0.62, 0.85))),
    ("morning", P, lambda w, h: sea(w, h, 52, (0.45, 0.62, 0.80), (0.98, 0.86, 0.72), (0.50, 0.40), (0.80, 0.90, 0.95))),
    ("city", L, lambda w, h: bokeh(w, h, 6, (0.02, 0.02, 0.05), [(1, .62, .22), (1, .35, .2), (.3, .6, 1), (1, .85, .6), (.4, 1, .8)], 110)),
    ("market", P, lambda w, h: bokeh(w, h, 16, (0.05, 0.02, 0.02), [(1, .5, .15), (1, .75, .3), (1, .25, .25), (.95, .9, .8)], 80, 0.085)),
    ("dahlia", Q, lambda w, h: bokeh(w, h, 22, (0.05, 0.10, 0.04), [(.4, .7, .25), (.6, .8, .4), (.9, .9, .6)], 50, 0.09, dict(x=.48, y=.46, r=.34, petals=13, colour=(0.93, 0.25, 0.36)))),
    ("daisy", P, lambda w, h: bokeh(w, h, 27, (0.06, 0.11, 0.10), [(.3, .6, .5), (.8, .9, .7)], 40, 0.10, dict(x=.55, y=.40, r=.36, petals=17, colour=(0.98, 0.96, 0.93)))),
    ("poppy", L, lambda w, h: bokeh(w, h, 29, (0.12, 0.12, 0.05), [(.9, .8, .3), (.9, .5, .3), (.5, .7, .3)], 60, 0.07, dict(x=.36, y=.46, r=.33, petals=5, colour=(1.0, 0.42, 0.10)))),
    ("pines", P, lambda w, h: forest(w, h, 2, (0.74, 0.80, 0.80), (0.15, 0.12, 0.10), (0.18, 0.22, 0.09))),
    ("wood", L, lambda w, h: forest(w, h, 7, (0.95, 0.80, 0.55), (0.20, 0.12, 0.08), (0.42, 0.22, 0.08))),
    ("stars", P, lambda w, h: stars(w, h, 5)),
    ("night", L, lambda w, h: stars(w, h, 15)),
    ("tower", P, lambda w, h: facade(w, h, 3, (0.50, 0.46, 0.42), (0.40, 0.60, 0.80))),
    ("offices", L, lambda w, h: facade(w, h, 13, (0.30, 0.32, 0.36), (0.45, 0.62, 0.75), 0.34)),
    ("valley", W, T(55, green, (*HAZE, 23, 0.6, (0.3, 0.2), 0.36, 30, 110, (260, 820, 4.2), (0.90, 0.88, 0.80)), z=2.6)),
    ("peak", P, T(61, alpine, (*DUSK, 8, 0.8, None, 0.6, 10, 230, (420, 150, 0.1), (0.86, 0.60, 0.60)))),
    ("island", L, T(72, green, (*DAY, 41, 0.9, None, 0.4, 40, 95, (610, 700, 2.2), (0.70, 0.82, 0.92), (0.06, 0.36, 0.44)), water=0.33)),
    ("salt", W, T(88, snow, (*DUSK, 19, 0.7, (0.5, 0.36), 0.44, 14, 60, (90, 900, 5.7), (0.94, 0.70, 0.62)), rough=0.38)),
]

CAMERAS = [
    ("Panorma", "Panorma Seven", "35mm F1.8", 7, R(18, 10), 35),
    ("Aster", "Aster P9", "Aster P9 back camera 6.1mm f/1.8", 8, R(18, 10), 24),
    ("Kestrel", "Kestrel X-20", "XF 56mm F1.2", 5, R(28, 10), 85),
]
PLACES = [((17.385, 78.486), "Hyderabad"), ((15.299, 74.124), "Goa"), ((32.243, 77.189), "Hills"), None, None]
FOLDERS = {"ridge": "Hills", "winter": "Hills", "peak": "Hills", "valley": "Hills", "pines": "Hills", "stars": "Hills",
           "sunset": "Goa", "harbour": "Goa", "coast": "Goa", "island": "Goa", "morning": "Goa", "market": "Goa"}


def exif(i, name, folder, when, turn=1):
    make, model, lens, speed, f, mm = CAMERAS[i % 3]
    e = Image.Exif()
    e[0x010F], e[0x0110], e[0x0112], e[0x0132] = make, model, turn, when
    x = e.get_ifd(0x8769)
    x[0x9003] = x[0x9004] = when
    x[0x829A], x[0x829D], x[0x8827] = R(1, [30, 125, 500, 1000, 60][i % 5]), f, [100, 200, 400, 1600, 3200][i % 5]
    x[0x920A], x[0xA405], x[0xA434] = R(mm, 1), mm, lens
    place = {"Goa": (15.299, 74.124), "Hills": (32.243, 77.189)}.get(folder) or ((17.385, 78.486) if i % 3 == 0 else None)
    if place:
        lat, lon = place[0] + (i % 5) * 0.004, place[1] + (i % 7) * 0.003
        dms = lambda v: (R(int(v), 1), R(int(v * 60 % 60), 1), R(int(v * 3600 % 60 * 100), 100))
        g = e.get_ifd(0x8825)
        g[1], g[2], g[3], g[4] = "N", dms(lat), "E", dms(lon)
    return e


def main():
    os.makedirs(OUT, exist_ok=True)
    only = set(sys.argv[1:])
    listing = []
    days = ["2026:12:20", "2026:12:20", "2026:12:19", "2026:12:13", "2026:12:13", "2026:12:13", "2026:12:12", "2026:11:29", "2026:11:29", "2026:11:14",
            "2026:11:14", "2026:11:14", "2026:11:14", "2026:10:31", "2026:10:03", "2026:10:03", "2026:08:22", "2026:08:22", "2026:05:09", "2026:05:09",
            "2026:01:26", "2025:12:31", "2025:12:31", "2025:03:15"]
    for i, (name, (w, h), draw) in enumerate(SCENES):
        folder = FOLDERS.get(name, "")
        path = os.path.join(OUT, folder, f"{name}.jpg")
        listing.append({"file": f"{folder}/{name}.jpg".lstrip("/"), "w": w, "h": h})
        if only and name not in only:
            continue
        os.makedirs(os.path.dirname(path), exist_ok=True)
        pic = finish(draw(w, h))
        when = f"{days[i]} {7 + i % 12:02d}:{(i * 7) % 60:02d}:{(i * 13) % 60:02d}"
        turn = 6 if name == "pines" else 1
        if turn == 6:
            pic = pic.transpose(Image.Transpose.ROTATE_90)  # kept on its side, with the note that says so
        for q in (78, 70, 62, 54, 46):
            pic.save(path, quality=q, exif=exif(i, name, folder, when, turn), optimize=True, progressive=i % 4 == 0)
            if os.path.getsize(path) < 95_000:
                break
        print(name, os.path.getsize(path))
    if not only:
        wide = finish(terrain(2400, 640, 91, alpine, view(2400, 640, *DAY, 77, 0.8, None, 0.52, 22, 150, (330, 40, 1.1), (0.68, 0.80, 0.90)), 1.6))
        wide.save(os.path.join(OUT, "Hills", "panorama.jpg"), quality=58, exif=exif(3, "panorama", "Hills", "2026:12:13 11:40:02"))
        # A 360 degree one: twice as wide as high, meeting itself at the edges, with the note cameras add.
        w, h = 1600, 800
        yy, xx = np.mgrid[0:h, 0:w]
        around = lambda cells, seed, rows=1: np.array(Image.fromarray(noise(256, 1024, (rows, cells), seed, 7, 0.55, wrap=True)).resize((w, h), Image.BICUBIC))
        clouds = np.clip((around(8, 5, 4) - 0.5) * 3, 0, 1) * np.clip(1 - np.abs(yy / h - 0.3) * 3, 0, 1)
        im = mix(np.array([0.10, 0.22, 0.52]), np.array([0.98, 0.62, 0.40]), np.clip(yy / h * 2, 0, 1).ravel() ** 2).reshape(h, w, 3)
        im = mix(im.reshape(-1, 3), np.array([1.0, 0.80, 0.70]), (clouds * 0.8).ravel()).reshape(h, w, 3)
        d = np.hypot(xx / w - 0.62, (yy / h - 0.44) / 2)
        im += np.exp(-(d / 0.012) ** 4)[..., None] * 1.4 + (np.exp(-d * 16) * 0.5)[..., None] * np.array([1, 0.8, 0.5])
        for k, c in enumerate([(0.42, 0.34, 0.42), (0.22, 0.24, 0.26), (0.09, 0.13, 0.08)]):
            line = h * (0.45 + k * 0.045) - (noise(4, w, (1, 9 + k * 5), 60 + k, 7, 0.5, wrap=True)[0] - 0.4) * h * (0.24 - k * 0.05)
            grass = 0.7 + 0.6 * around(60, 70 + k, 30)
            im = np.where((yy > line)[..., None], np.array(c) * grass[..., None], im)
        xmp = b'<x:xmpmeta xmlns:x="adobe:ns:meta/"><rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#"><rdf:Description xmlns:GPano="http://ns.google.com/photos/1.0/panorama/" GPano:ProjectionType="equirectangular" GPano:UsePanoramaViewer="True"/></rdf:RDF></x:xmpmeta>'
        finish(im, vignette=0).save(os.path.join(OUT, "around.jpg"), quality=60, exif=exif(2, "around", "", "2026:10:31 17:20:00"), xmp=xmp)
        clip = os.path.join(OUT, "Goa", "waves.mp4")
        frames = os.path.join("/tmp", "fotoz-waves")
        os.makedirs(frames, exist_ok=True)
        base = sea(960, 720, 4, (0.20, 0.30, 0.52), (1.0, 0.70, 0.46), (0.40, 0.42), (0.75, 0.80, 0.92))
        for k in range(40):
            a = base.copy()
            a[374:] = np.roll(a[374:], int(8 * np.sin(k / 40 * 2 * np.pi)), 1) * (1 + 0.10 * np.sin(np.linspace(0, 40, 346) - k / 40 * 4 * np.pi))[:, None, None]
            finish(a[:, 160:800], grain=0).save(os.path.join(frames, f"{k:03d}.png"))
        subprocess.run(["ffmpeg", "-loglevel", "error", "-y", "-r", "10", "-i", os.path.join(frames, "%03d.png"), "-c:v", "libx264", "-pix_fmt", "yuv420p", "-crf", "30",
                        "-movflags", "+faststart", "-metadata", "creation_time=2026-11-29T09:12:00Z", "-metadata", "location=+15.2990+74.1240/", clip], check=True)
        subprocess.run(["ffmpeg", "-loglevel", "error", "-y", "-i", clip, "-c:v", "libvpx-vp9", "-b:v", "0", "-crf", "44", os.path.join(OUT, "Goa", "waves.webm")], check=True)
        print("clip", os.path.getsize(clip))
    json.dump(listing, open(os.path.join(OUT, "list.json"), "w"), indent=1)


main()
