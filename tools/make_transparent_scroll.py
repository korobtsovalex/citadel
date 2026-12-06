#!/usr/bin/env python3
"""Создать полупрозрачную копию PNG (alpha*0.5) без внешних зависимостей.
Применение: python tools/make_transparent_scroll.py <in.png> <out.png> [k=0.5]
Нужен для свитка нижней панели: border-image не умеет прозрачность,
а opacity на панели затемнил бы и кнопки."""
import sys, zlib, struct

def read_chunks(data):
    assert data[:8] == b'\x89PNG\r\n\x1a\n', 'не PNG'
    pos, chunks = 8, []
    while pos < len(data):
        ln = struct.unpack('>I', data[pos:pos+4])[0]
        typ = data[pos+4:pos+8]
        payload = data[pos+8:pos+8+ln]
        chunks.append((typ, payload))
        pos += 12 + ln
    return chunks

def paeth(a, b, c):
    p = a + b - c
    pa, pb, pc = abs(p - a), abs(p - b), abs(p - c)
    return a if (pa <= pb and pa <= pc) else (b if pb <= pc else c)

def unfilter(raw, h, stride, bpp):
    out = bytearray()
    prev = bytearray(stride)
    pos = 0
    for _ in range(h):
        f = raw[pos]; pos += 1
        line = bytearray(raw[pos:pos+stride]); pos += stride
        if f == 1:
            for i in range(bpp, stride): line[i] = (line[i] + line[i-bpp]) & 255
        elif f == 2:
            for i in range(stride): line[i] = (line[i] + prev[i]) & 255
        elif f == 3:
            for i in range(stride):
                a = line[i-bpp] if i >= bpp else 0
                line[i] = (line[i] + ((a + prev[i]) >> 1)) & 255
        elif f == 4:
            for i in range(stride):
                a = line[i-bpp] if i >= bpp else 0
                c = prev[i-bpp] if i >= bpp else 0
                line[i] = (line[i] + paeth(a, prev[i], c)) & 255
        out += line
        prev = line
    return out

def chunk(typ, payload):
    return struct.pack('>I', len(payload)) + typ + payload + struct.pack('>I', zlib.crc32(typ + payload) & 0xffffffff)

def main():
    src, dst = sys.argv[1], sys.argv[2]
    k = float(sys.argv[3]) if len(sys.argv) > 3 else 0.5
    data = open(src, 'rb').read()
    chunks = read_chunks(data)
    ihdr = next(p for t, p in chunks if t == b'IHDR')
    w, h, depth, ctype, _comp, _filt, interlace = struct.unpack('>IIBBBBB', ihdr)
    assert depth == 8 and interlace == 0, 'ожидаем 8-битный non-interlaced PNG'
    out = []
    if ctype == 6:                              # RGBA
        ch = 4
        idat = b''.join(p for t, p in chunks if t == b'IDAT')
        raw = unfilter(zlib.decompress(idat), h, w*ch, ch)
        for i in range(3, len(raw), 4):         # байт alpha
            raw[i] = int(raw[i] * k)
        rows = b''.join(b'\x00' + raw[y*w*ch:(y+1)*w*ch] for y in range(h))
        wrote_idat = False
        for t, p in chunks:
            if t == b'IDAT':
                if not wrote_idat:              # все IDAT слиты в rows — пишем один раз
                    out.append(chunk(b'IDAT', zlib.compress(rows, 9)))
                    wrote_idat = True
            else:
                out.append(chunk(t, p))
        assert wrote_idat, 'в источнике не найдено IDAT'
    elif ctype == 3:                            # палитра + tRNS
        for t, p in chunks:
            if t == b'tRNS':
                p = bytes(int(b * k) for b in p)
            out.append(chunk(t, p))
    else:
        sys.exit(f'неизвестный colortype {ctype} — нужен RGBA(6) или палитра(3)')
    open(dst, 'wb').write(b'\x89PNG\r\n\x1a\n' + b''.join(out))
    print(f'{dst}: {w}x{h}, alpha x{k}')

if __name__ == '__main__':
    main()
