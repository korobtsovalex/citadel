# -*- coding: utf-8 -*-
"""
Preprocess AI-generated sprites: remove near-white background -> transparent PNG,
crop transparent borders, slice unit sprite sheets into frames.
Input:  img/*.png
Output: assets/ + assets/manifest.json
Run:  python -I tools/preprocess_sprites.py
"""
import os, json, glob
import numpy as np
from PIL import Image

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SRC = os.path.join(ROOT, 'img')
OUT = os.path.join(ROOT, 'assets')

def dematte(img):
    """near-white -> alpha with soft ramp"""
    a = np.asarray(img.convert('RGB')).astype(np.int16)
    lo, hi = 226, 246
    # closeness of each channel to white
    mn = a.min(axis=2)
    alpha = np.clip((hi - mn) * (255.0 / (hi - lo)), 0, 255).astype(np.uint8)
    # un-premultiply white: color = (observed - (255-alpha)) * 255/alpha
    af = alpha.astype(np.float32) / 255.0
    af[af < 0.02] = 1.0  # avoid div by 0 in transparent zone
    rgb = (a.astype(np.float32) - (255.0 - alpha.astype(np.float32))[..., None]) / af[..., None]
    rgb = np.clip(rgb, 0, 255).astype(np.uint8)
    out = np.dstack([rgb, alpha])
    return Image.fromarray(out, 'RGBA')

def crop_content(img, pad=2):
    g = np.asarray(img)
    ys, xs = np.where(g[:, :, 3] > 8)
    if len(xs) == 0:
        return img, (0, 0, img.width, img.height)
    x0, x1 = max(xs.min()-pad, 0), min(xs.max()+pad+1, img.width)
    y0, y1 = max(ys.min()-pad, 0), min(ys.max()+pad+1, img.height)
    return img.crop((x0, y0, x1, y1)), (x0, y0, x1-x0, y1-y0)

def front_flame(im):
    """Кадры ОГНЯ дракона: ИИ-лист иногда рисует догорающий «язык» пламени в
    УГЛУ ячейки СО СТОРОНЫ ХВОСТА (слева). Рендер центрирует спрайт и зеркалит по
    facing — из-за этого огонь появляется ПОЗАДИ дракона, у хвоста. Все остальные
    кадры держат пламя СПЕРЕДИ (справа, у пасти). Переносим отделённые от туловища
    фрагменты, лежащие левее центра туловища, ЗЕРКАЛЬНО вперёд — одним сдвигом
    (чтобы искры не разъезжались), с ограничением, чтобы не вылезли за правый край."""
    from scipy import ndimage
    a = np.asarray(im).copy()
    mask = a[:, :, 3] > 16
    lab, n = ndimage.label(mask)
    if n < 2:
        return im
    sizes = ndimage.sum(mask, lab, range(1, n + 1))
    body = int(np.argmax(sizes)) + 1
    bxs = np.where(lab == body)[1]
    bcx = float(bxs.mean())
    W = a.shape[1]
    # «задние» фрагменты: крупные (>=40px) переносим одним сдвигом; мелкие слева —
    # полупрозрачный «призрак» от вырезанного огня (де-маттинг), просто стираем.
    # Мелкие СПЕРЕДИ не трогаем — это законченные язычки пламени.
    back, noise = [], []
    for i in range(1, n + 1):
        if i == body:
            continue
        ys, xs = np.where(lab == i)
        if xs.mean() >= bcx:
            continue
        (back if len(xs) >= 40 else noise).append((ys, xs))
    for ys, xs in noise:
        a[ys, xs] = 0
    if not back:
        return Image.fromarray(a, 'RGBA') if noise else im
    ul = min(xs.min() for _, xs in back)     # левый/правый края всей «задней» группы
    ur = max(xs.max() for _, xs in back)
    # зеркально относительно туловища + ещё ~1 игровая клетка вперёд-вниз
    # (по направлению выдоха пламени: рендер h=90 при refH≈233, TILEPX≈32 →
    #  клетка ≈ 83 px исходника; по осям под 45° ≈ 59 px)
    EXTRA = 59
    shift = int(round(2 * (bcx - (ul + ur) / 2))) + EXTRA
    H = a.shape[0]
    # справа/снизу может не хватать места — расширяем полотно прозрачностью
    # (crop_content потом обрежет по содержимому)
    padR, padB = max(0, ur + shift - (W - 2)), EXTRA
    if padR or padB:
        b = np.zeros((H + padB, W + padR, 4), np.uint8)
        b[:H, :W] = a
        a = b
    chunks = [(ys, xs, a[ys, xs].copy()) for ys, xs in back]   # снимок ДО зачистки
    for ys, xs, _ in chunks:
        a[ys, xs] = 0
        # след де-маттинга вокруг вырезанного огня: полупрозрачные пиксели
        # (alpha<=16) в габарите фрагмента с запасом 3px — стереть целиком
        y0, y1 = max(ys.min() - 3, 0), min(ys.max() + 4, H)
        x0, x1 = max(xs.min() - 3, 0), min(xs.max() + 4, W)
        soft = a[y0:y1, x0:x1]
        soft[soft[:, :, 3] <= 16] = 0
    for ys, xs, px in chunks:
        a[ys + EXTRA, xs + shift] = px
    return Image.fromarray(a, 'RGBA')

def make_solid(im):
    """UI-подложка (свиток/пластина): убираем ВНУТРЕННЮЮ полупрозрачность.
    Светлый фон срезается только связным «заходом» с края картинки, а сам
    пергамент остаётся полностью непрозрачным (иначе сквозь него видна карта)."""
    from collections import deque
    a = np.asarray(im.convert('RGB')).astype(np.int16)
    h, w, _ = a.shape
    bg = (a.min(axis=2) >= 238)          # почти белый — кандидат в фон
    outside = np.zeros((h, w), bool)
    q = deque()
    for x in range(w):
        for y in (0, h - 1):
            if bg[y, x] and not outside[y, x]: outside[y, x] = True; q.append((y, x))
    for y in range(h):
        for x in (0, w - 1):
            if bg[y, x] and not outside[y, x]: outside[y, x] = True; q.append((y, x))
    while q:
        y, x = q.popleft()
        for dy, dx in ((1, 0), (-1, 0), (0, 1), (0, -1)):
            ny, nx = y + dy, x + dx
            if 0 <= ny < h and 0 <= nx < w and bg[ny, nx] and not outside[ny, nx]:
                outside[ny, nx] = True; q.append((ny, nx))
    alpha = np.where(outside, 0, 255).astype(np.uint8)
    return Image.fromarray(np.dstack([a.astype(np.uint8), alpha]), 'RGBA')

manifest = {}

# ---- single images (buildings, sources, tiles, ui) ----
singles = [
    'castle','farm','ambar','kazarma','hizhina','osadniy','kata_bullet','miner','stone miner','wood cutter',
    'wall','wall 90','source_tree','source_stone','source_iron',
    'tile_grass','tile_mud','tile_road','UI_plate','UI_cube','UI_score',
    'HUD_wood','HUD_stone','HUD_iron','HUD_food','HUD_population',
]
for name in singles:
    src = os.path.join(SRC, name + '.png')
    if not os.path.exists(src):
        print('MISSING', name); continue
    if name in ('UI_score', 'UI_plate'):   # подложки интерфейса: фон срезан, сам пергамент сплошной
        im = make_solid(Image.open(src))
    else:
        im = dematte(Image.open(src))
    im, _ = crop_content(im)
    key = name.replace(' ', '_')
    im.save(os.path.join(OUT, key + '.png'))
    manifest[key] = {'w': im.width, 'h': im.height}
    print(key, im.size)

# ---- unit sheets: slice by column gaps ----
def slice_sheet(name):
    im = dematte(Image.open(os.path.join(SRC, name + '.png')))
    a = np.asarray(im)[:, :, 3] > 16
    colsum = a.sum(axis=0)
    groups, start = [], None
    gap, minw = 14, 60
    for x, v in enumerate(colsum):
        if v > 0 and start is None:
            start = x
        elif v == 0 and start is not None:
            if x - start >= minw:
                groups.append((start, x))
            start = None
    if start is not None and len(colsum) - start >= minw:
        groups.append((start, len(colsum)))
    return im, groups

for name in ['spiker', 'asher', 'swordman', 'taran', 'settleman', 'gate', 'katalulta', 'tower2']:
    im, groups = slice_sheet(name)
    frames = []
    for i, (x0, x1) in enumerate(groups):
        sub = im.crop((x0, 0, x1, im.height))
        sub, _ = crop_content(sub)
        fn = f'{name}_f{i}.png'
        sub.save(os.path.join(OUT, fn))
        frames.append({'file': fn, 'w': sub.width, 'h': sub.height})
    manifest[name] = {'frames': frames}
    print(name, 'frames:', len(frames), [f"{f['w']}x{f['h']}" for f in frames])

# ---- grid sheets (правильная сетка N×M, кадры могут сливаться по горизонтали) ----
# dragon.png = 2 ряда × 4 колонки: ряд1 полёт (f0-3), ряд2 огненное дыхание (f4-7).
def slice_grid(name, rows, cols):
    im = dematte(Image.open(os.path.join(SRC, name + '.png')))
    a = np.asarray(im)[:, :, 3] > 16
    # ряды контента по альфа-проекции
    rowproj = a.sum(axis=1)
    rowbands, s = [], None
    for y, v in enumerate(rowproj > 6):
        if v and s is None: s = y
        elif not v and s is not None:
            if y - s > 40: rowbands.append((s, y))
            s = None
    if s is not None: rowbands.append((s, im.height))
    assert len(rowbands) >= rows, f'{name}: found {len(rowbands)} rows, need {rows}'
    rowbands = rowbands[:rows]
    frames = []
    for r, (ry0, ry1) in enumerate(rowbands):
        band = a[ry0:ry1, :]
        colproj = band.sum(axis=0)
        # границы колонок: контент по ширине, делим на cols равных ячеек по крайним
        xs = np.nonzero(colproj > 6)[0]
        x_lo, x_hi = (xs.min(), xs.max() + 1) if len(xs) else (0, im.width)
        step = (x_hi - x_lo) / cols
        for c in range(cols):
            cx0 = int(round(x_lo + c * step)); cx1 = int(round(x_lo + (c + 1) * step))
            sub = im.crop((cx0, ry0, cx1, ry1))
            if r == 1:   # ряд ОГНЯ дракона: догорающий уголёк из угла у хвоста -> вперёд
                sub = front_flame(sub)
            sub, _ = crop_content(sub)
            fn = f'{name}_f{r * cols + c}.png'
            sub.save(os.path.join(OUT, fn))
            frames.append({'file': fn, 'w': sub.width, 'h': sub.height})
    manifest[name] = {'frames': frames}
    print(name, 'grid frames:', len(frames), [f"{f['w']}x{f['h']}" for f in frames])

# ---- cannon tower: 2 кадра в ряд (заряжена / выстрел) ----
def slice_columns(name, cols, out_prefix):
    im = dematte(Image.open(os.path.join(SRC, name + '.png')))
    a = np.asarray(im)[:, :, 3] > 16
    colsum = a.sum(axis=0)
    groups, start = [], None
    for x, v in enumerate(colsum):
        if v > 0 and start is None:
            start = x
        elif v == 0 and start is not None:
            if x - start > 120:
                groups.append((start, x))
            start = None
    if start is not None and len(colsum) - start > 120:
        groups.append((start, len(colsum)))
    assert len(groups) >= cols, f'{name}: found {len(groups)} columns, need {cols}'
    groups = groups[:cols]
    # общий канвас по=max ширине, выравнивание по ЛЕВОМУ краю: кадр с вспышкой
    # шире — без паддинга башня «прыгала» бы при смене кадра (рисование по центру)
    maxW = max(x1 - x0 for x0, x1 in groups)
    frames = []
    for i, (x0, x1) in enumerate(groups):
        w = x1 - x0
        if w < maxW:
            canvas = np.zeros((im.height, maxW, 4), np.uint8)
            canvas[:, :w] = np.asarray(im.crop((x0, 0, x1, im.height)))
            sub = Image.fromarray(canvas, 'RGBA')
        else:
            sub = im.crop((x0, 0, x1, im.height))
        # вертикальная обрезка — общая по всем кадрам (нижний край = основание)
        fn = f'{out_prefix}_f{i}.png'
        sub.save(os.path.join(OUT, fn))
        frames.append({'file': fn, 'w': sub.width, 'h': sub.height})
    manifest[out_prefix] = {'frames': frames}
    print(out_prefix, 'frames:', len(frames), [f"{f['w']}x{f['h']}" for f in frames])

slice_columns('cannon tower', 2, 'cannon')

for (name, r, c) in [('dragon', 2, 4)]:
    srcp = os.path.join(SRC, name + '.png')
    if os.path.exists(srcp): slice_grid(name, r, c)

with open(os.path.join(OUT, 'manifest.json'), 'w', encoding='utf-8') as f:
    json.dump(manifest, f, ensure_ascii=False, indent=1)
# loadImages() грузит window.ASSET_MANIFEST из manifest.js — держим его в синхроне
with open(os.path.join(OUT, 'manifest.js'), 'w', encoding='utf-8') as f:
    f.write('window.ASSET_MANIFEST = ' + json.dumps(manifest, ensure_ascii=False) + ';')
print('DONE')
