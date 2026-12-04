"""The add-on's CMPR (DXT1) texture encoder, the same bytes several times faster.

shared/texture_encoder.py encodes CMPR with numpy when it has it, and otherwise one 4x4 block at a time through small
helper functions. This is that pure-Python encoder (encode_cmpr and _encode_dxt1_block) with the helpers written inline
and each distinct block encoded once: its endpoints, by the same search in the same order, its palette and its indices
are what the add-on's give, so the texture's bytes are too.
"""

_BLOCK_CACHE = {}


def _block(b):
    # _encode_dxt1_block, for the block's 16 pixels as 64 RGBA bytes (rows top to bottom as GX has them)
    unique = []
    seen = set()
    transparent = False
    for i in range(0, 64, 4):
        if b[i + 3] < 0x80:
            transparent = True
            continue
        c = ((b[i] >> 3) << 11) | ((b[i + 1] >> 2) << 5) | (b[i + 2] >> 3)
        if c not in seen:
            seen.add(c)
            unique.append(c)
    if not unique:   # all transparent: null endpoints, every index 3
        return b'\0\0\0\0\xff\xff\xff\xff'
    nu = len(unique)
    if nu == 1:
        best0 = best1 = unique[0]
        if not transparent:
            return bytes((best0 >> 8, best0 & 0xFF, best0 >> 8, best0 & 0xFF, 0, 0, 0, 0))
    else:
        best0 = best1 = unique[0]
        rgb = [(((c >> 11) & 0x1F) << 3, ((c >> 5) & 0x3F) << 2, (c & 0x1F) << 3) for c in unique]
        greatest = -1
        for i in range(nu):
            c0 = unique[i]
            r0, g0, b0 = rgb[i]
            for j in range(nu):
                r1, g1, b1 = rgb[j]
                dr = r0 - r1
                dg = g0 - g1
                db = b0 - b1
                d = (dr if dr >= 0 else -dr) + (dg if dg >= 0 else -dg) + (db if db >= 0 else -db)
                if d > greatest:
                    greatest = d
                    best0 = c0
                    best1 = unique[j]
    if transparent:
        hex1, hex2 = (best0, best1) if best0 <= best1 else (best1, best0)
    else:
        hex1, hex2 = (best0, best1) if best0 >= best1 else (best1, best0)
    p1r = ((hex1 >> 11) & 0x1F) << 3
    p1g = ((hex1 >> 5) & 0x3F) << 2
    p1b = (hex1 & 0x1F) << 3
    p2r = ((hex2 >> 11) & 0x1F) << 3
    p2g = ((hex2 >> 5) & 0x3F) << 2
    p2b = (hex2 & 0x1F) << 3
    if hex1 > hex2:
        p3r = (2 * p1r + p2r) // 3; p3g = (2 * p1g + p2g) // 3; p3b = (2 * p1b + p2b) // 3
        p4r = (2 * p2r + p1r) // 3; p4g = (2 * p2g + p1g) // 3; p4b = (2 * p2b + p1b) // 3
    else:
        p3r = (p1r + p2r) >> 1; p3g = (p1g + p2g) >> 1; p3b = (p1b + p2b) >> 1
        p4r = p4g = p4b = 0
    bits = 0
    for i in range(0, 64, 4):
        bits <<= 2
        if b[i + 3] < 0x80:
            bits |= 3
            continue
        r, g, bl = b[i], b[i + 1], b[i + 2]
        d0 = abs(r - p1r) + abs(g - p1g) + abs(bl - p1b)
        d1 = abs(r - p2r) + abs(g - p2g) + abs(bl - p2b)
        d2 = abs(r - p3r) + abs(g - p3g) + abs(bl - p3b)
        d3 = abs(r - p4r) + abs(g - p4g) + abs(bl - p4b)
        best = 0; least = d0
        if d1 < least: least = d1; best = 1
        if d2 < least: least = d2; best = 2
        if d3 < least: best = 3
        bits |= best
    return bytes((hex1 >> 8, hex1 & 0xFF, hex2 >> 8, hex2 & 0xFF,
                  (bits >> 24) & 0xFF, (bits >> 16) & 0xFF, (bits >> 8) & 0xFF, bits & 0xFF))


def _pixels_edge(pixels, width, height, x0, y0):
    plen = len(pixels)
    rows = []
    for y in range(y0, y0 + 4):
        fy = (height - 1) - y
        if 0 <= fy < height and 0 <= x0 and x0 + 4 <= width and (fy * width + x0 + 3) * 4 + 3 < plen:
            off = (fy * width + x0) * 4
            rows.append(pixels[off:off + 16])
        else:
            row = bytearray(16)
            for k in range(4):
                x = x0 + k
                off = (fy * width + x) * 4
                if 0 <= x < width and 0 <= fy < height and off + 3 < plen:
                    row[4 * k:4 * k + 4] = pixels[off:off + 4]
            rows.append(bytes(row))
    return b''.join(rows)


def encode_cmpr(pixels, width, height):
    """encode_cmpr: 8x8 macro-tiles of four 4x4 blocks, each block's 8 bytes."""
    pixels = pixels if type(pixels) is bytes else bytes(pixels)
    done = _BLOCK_CACHE
    if len(done) > 100000:
        done.clear()
    get = done.get
    out = []
    append = out.append
    stride = width * 4
    full = (width & 7) == 0 and (height & 7) == 0 and len(pixels) >= height * stride
    if full:
        h1 = height - 1
        for by in range(0, height, 8):
            for bx in range(0, width, 8):
                for y, x in ((by, bx), (by, bx + 4), (by + 4, bx), (by + 4, bx + 4)):
                    o0 = (h1 - y) * stride + x * 4
                    o1 = o0 - stride
                    o2 = o1 - stride
                    o3 = o2 - stride
                    key = pixels[o0:o0 + 16] + pixels[o1:o1 + 16] + pixels[o2:o2 + 16] + pixels[o3:o3 + 16]
                    block = get(key)
                    if block is None:
                        block = done[key] = _block(key)
                    append(block)
        return b''.join(out)

    for by in range(0, height, 8):
        for bx in range(0, width, 8):
            for y, x in ((by, bx), (by, bx + 4), (by + 4, bx), (by + 4, bx + 4)):
                key = _pixels_edge(pixels, width, height, x, y)
                block = get(key)
                if block is None:
                    block = done[key] = _block(key)
                append(block)
    return b''.join(out)


def shrink(px, w, h):
    """Half the size, each pixel the rounded mean of a 2x2 block's (convert.image_of's), by rows."""
    out = bytearray((w // 2) * (h // 2) * 4)
    row = (w // 2) * 4
    for y in range(h // 2):
        r0, r1 = px[(2 * y) * w * 4:(2 * y + 1) * w * 4], px[(2 * y + 1) * w * 4:(2 * y + 2) * w * 4]
        o = y * row
        for c in range(4):
            out[o + c:o + row:4] = bytes((a + b + p + q + 2) // 4 for a, b, p, q in
                                         zip(r0[c::8], r0[4 + c::8], r1[c::8], r1[4 + c::8]))
    return bytes(out)


def install(texture_encoder):
    """Put encode_cmpr in place of the add-on's when it hasn't numpy (with numpy, its own is faster)."""
    if getattr(texture_encoder, '_np', None) is not None:
        return
    texture_encoder.encode_cmpr = encode_cmpr
    for table in (getattr(texture_encoder, '_ENCODERS', None),):
        if table:
            for key, value in list(table.items()):
                if getattr(value, '__name__', '') == 'encode_cmpr':
                    table[key] = encode_cmpr
