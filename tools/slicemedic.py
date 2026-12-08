# -*- coding: utf-8 -*-
"""Одноразовый сплайсер:
  img/medic.png    (1672x941, RGB, белый фон, 2 ряда x 4 кадра:
                    ряд1 — походка, ряд2 — каст лечения)  -> assets/medic_f0..7.png
  img/treasure.png (1672x941, RGB, белый фон, 2 кадра: закрыт/открыт)
                                                          -> assets/treasure_f0..1.png
Белый убирается flood fill ОТ РАМОК каждого выреза (внутренние белые детали —
клетчатая рубаха, блики сундука — остаются). Обрезка: x — по своим чернилам
кадра, y — общая в пределах ряда (общая базовая линия для якоря «за низ»).
"""
import numpy as np
from PIL import Image
import sys, os

ROOT = os.path.join(os.path.dirname(__file__), '..')

def key_and_crop(img, name):
    im = img.convert('RGB')
    a = np.asarray(im).astype(np.int16)
    white = (a[:, :, 0] >= 238) & (a[:, :, 1] >= 238) & (a[:, :, 2] >= 238)
    ink = ~white
    H, W = ink.shape

    def runs(mask1d, min_len):
        out, s = [], None
        for i, b in enumerate(mask1d):
            if b and s is None: s = i
            if not b and s is not None:
                if i - s >= min_len: out.append((s, i - 1))
                s = None
        if s is not None and len(mask1d) - s >= min_len: out.append((s, len(mask1d) - 1))
        return out

    # ряды и столбцы с краской
    rowband = runs(ink.any(axis=1), 30)
    frames = []
    for (ry0, ry1) in rowband:
        sub = ink[ry0:ry1 + 1]
        colband = runs(sub.any(axis=0), 30)
        for (cx0, cx1) in colband:
            frames.append((cx0, cx1, ry0, ry1))
    print(name, 'кадров:', len(frames))

    out_rgba = np.dstack([np.asarray(im), np.full(a.shape[:2], 255, np.uint8)]).copy()

    def flood(x0, x1, y0, y1):
        # прозрачность = достижимые от рамок выреза «белые» пиксели
        vis = np.zeros((y1 - y0 + 1, x1 - x0 + 1), bool)
        q = []
        def push(yy, xx):
            if not vis[yy, xx] and white[y0 + yy, x0 + xx]:
                vis[yy, xx] = True; q.append((yy, xx))
        for xx in range(x1 - x0 + 1):
            push(0, xx); push(y1 - y0, xx)
        for yy in range(y1 - y0 + 1):
            push(yy, 0); push(yy, x1 - x0)
        head = 0
        while head < len(q):
            yy, xx = q[head]; head += 1
            if yy > 0: push(yy - 1, xx)
            if yy < y1 - y0: push(yy + 1, xx)
            if xx > 0: push(yy, xx - 1)
            if xx < x1 - x0: push(yy, xx + 1)
        return vis

    # группировка по рядам — общая базовая линия внутри ряда
    by_row = {}
    for f in frames:
        by_row.setdefault((f[2], f[3]), []).append(f)
    idx = 0
    metas = []
    for (ry0, ry1), group in by_row.items():
        # общие строки чернил ряда (чтобы якорь за низ не гулял между кадрами)
        gmask = ink[ry0:ry1 + 1, group[0][0]:group[-1][1] + 1]
        rr = runs(gmask.any(axis=1), 1)
        gy0, gy1 = ry0 + rr[0][0], ry0 + rr[-1][1]
        for (cx0, cx1, _, _) in group:
            vis = flood(cx0, cx1, ry0, ry1)
            reg = out_rgba[ry0:ry1 + 1, cx0:cx1 + 1]
            reg[vis, 3] = 0
            # x — по своим чернилам
            cols = np.where((~vis).any(axis=0))[0]
            ax0, ax1 = cx0 + cols[0], cx0 + cols[-1]
            crop = out_rgba[gy0:gy1 + 1, ax0:ax1 + 1].copy()
            Image.fromarray(crop, 'RGBA').save(
                os.path.join(ROOT, 'assets', f'{name}_f{idx}.png'), optimize=True)
            metas.append((f'{name}_f{idx}.png', crop.shape[1], crop.shape[0]))
            idx += 1
    return metas

allm = []
allm += key_and_crop(Image.open(os.path.join(ROOT, 'img', 'medic.png')), 'medic')
allm += key_and_crop(Image.open(os.path.join(ROOT, 'img', 'treasure.png')), 'treasure')
for f, w, h in allm:
    kb = os.path.getsize(os.path.join(ROOT, 'assets', f)) // 1024
    print(f, w, h, f'{kb}KB')
