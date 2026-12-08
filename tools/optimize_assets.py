# -*- coding: utf-8 -*-
"""Сжатие спрайтов до <=300КБ каждый (требование заказчика) + регистрация новой
графики (medic, treasure) в манифесте.

Для каждого assets/*.png тяжелее LIMIT: подбор коэффициента LANCZOS +
квантование до 256 цветов (FASTOCTREE, альфа сохраняется) — берём НАИБОЛЬШИЙ
проходящий коэффициент (минимальная потеря качества). После сжатия:
 - manifest.js/manifest.json: добавляются medic (8 кадров) и treasure (2 кадра)
   В КОНЕЦ списка (порядок существующих ключей НЕ меняется — rendertest ждёт
   castle.png в первой шестёрке загрузки), и обновляются фактические w/h;
 - css/style.css: срезы border-image у UI_score_50 пересчитываются пропорционально.
"""
from PIL import Image
import os, re, json, sys

ROOT = os.path.join(os.path.dirname(__file__), '..')
A = os.path.join(ROOT, 'assets')
LIMIT = 300 * 1024

NEW_ASSETS = [('medic', 8), ('treasure', 2)]   # префикс, число кадров

def compress(path):
    im = Image.open(path)
    ow, oh = im.size
    im = im.convert('RGBA')
    best = None
    for f in [1.0, 0.9, 0.8, 0.7, 0.6, 0.5, 0.45, 0.4, 0.35, 0.3, 0.25]:
        work = im.resize((max(1, round(ow * f)), max(1, round(oh * f))), Image.LANCZOS) if f < 1 else im
        try:
            q = work.quantize(colors=256, method=Image.FASTOCTREE)
        except Exception:
            q = work.convert('P', palette=Image.ADAPTIVE, colors=256)
        q.save(path, 'PNG', optimize=True)
        size = os.path.getsize(path)
        if size <= LIMIT:
            best = (q.size, size, f); break
    if best is None:
        print('!! НЕ ПРОШЛО:', path, size // 1024, 'KB'); return None
    (nw, nh), size, f = best
    return (ow, oh, nw, nh, size)

def load_manifest():
    raw = open(os.path.join(A, 'manifest.js'), encoding='utf-8').read()
    return json.loads(raw[raw.index('{'): raw.rindex('}') + 1])

def write_manifest(man):
    out = json.dumps(man, ensure_ascii=False, separators=(',', ':'))
    open(os.path.join(A, 'manifest.js'), 'w', encoding='utf-8', newline='').write(
        'window.ASSET_MANIFEST = ' + out + ';\n')
    open(os.path.join(A, 'manifest.json'), 'w', encoding='utf-8', newline='').write(out + '\n')

def dims(fn):   # реальный размер файла в assets
    with Image.open(os.path.join(A, fn)) as im: return im.size

def main():
    man = load_manifest()
    # 1. новые ассеты — в КОНЕЦ, кадры уже нарезаны сплайсером
    for pref, n in NEW_ASSETS:
        if pref in man: continue
        man[pref] = {'frames': [{'file': f'{pref}_f{k}.png'} for k in range(n)]}
        for fr in man[pref]['frames']:
            w, h = dims(fr['file']); fr['w'], fr['h'] = w, h

    # 2. сжать все PNG тяжелее LIMIT (включая новые кадры сокровищ)
    changed = {}
    for fn in sorted(os.listdir(A)):
        if not fn.lower().endswith('.png'): continue
        p = os.path.join(A, fn)
        if os.path.getsize(p) <= LIMIT: continue
        r = compress(p)
        if not r: sys.exit(1)
        ow, oh, nw, nh, size = r
        changed[fn[:-4]] = (nw, nh)
        print(f'{fn}: {ow}x{oh} -> {nw}x{nh}  {size//1024}KB')

    # 3. обновить w/h в манифесте фактическими размерами (порядок ключей тот же)
    for key, e in man.items():
        if e.get('frames'):
            for fr in e['frames']:
                w, h = dims(fr['file']); fr['w'], fr['h'] = w, h
        else:
            p = os.path.join(A, key + '.png')
            if os.path.exists(p):
                w, h = dims(key + '.png'); e['w'], e['h'] = w, h
    write_manifest(man)

    # 4. css: срезы 9-slice у UI_score_50 пропорционально новому размеру
    if 'UI_score_50' in changed:
        ow, oh = 1554, 364        # исходный размер UI_score_50
        nw, nh = changed['UI_score_50']
        css_p = os.path.join(ROOT, 'css', 'style.css')
        css = open(css_p, encoding='utf-8').read()
        m = re.search(r'UI_score_50\.png\?v=\d+"\)\s+(\d+) (\d+) (\d+) (\d+) fill', css)
        if m:
            old = [int(m.group(i)) for i in range(1, 5)]   # top right bottom left
            new = [max(1, round(old[0] * nh / oh)), max(1, round(old[1] * nw / ow)),
                   max(1, round(old[2] * nh / oh)), max(1, round(old[3] * nw / ow))]
            old_s = f'{old[0]} {old[1]} {old[2]} {old[3]} fill'
            new_s = f'{new[0]} {new[1]} {new[2]} {new[3]} fill'
            css = css.replace(old_s, new_s)
            open(css_p, 'w', encoding='utf-8', newline='').write(css)
            print('css slices:', old, '->', new)

    print('changed:', len(changed))

main()
