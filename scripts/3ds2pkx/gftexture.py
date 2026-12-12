"""PICA200 GFTexture (0x15041213) decoder and PNG encoder for Gen 7 3DS Pokémon textures & portraits."""
import struct
import zlib

# PICA200 8x8 Morton tile lookup table (tile pixel index -> (x, y) within 8x8 tile)
SWIZZLE_LUT = (
    0,  1,  8,  9,  2,  3, 10, 11,
   16, 17, 24, 25, 18, 19, 26, 27,
    4,  5, 12, 13,  6,  7, 14, 15,
   20, 21, 28, 29, 22, 23, 30, 31,
   32, 33, 40, 41, 34, 35, 42, 43,
   48, 49, 56, 57, 50, 51, 58, 59,
   36, 37, 44, 45, 38, 39, 46, 47,
   52, 53, 60, 61, 54, 55, 62, 63,
)

ETC1_LUT = (
    (2, 8, -2, -8),
    (5, 17, -5, -17),
    (9, 29, -9, -29),
    (13, 42, -13, -42),
    (18, 60, -18, -60),
    (24, 80, -24, -80),
    (33, 106, -33, -106),
    (47, 183, -47, -183),
)

# Precomputed clamp lookup: _CLAMP[v + 256] for v in -256..511
_CLAMP = tuple(0 if i < 256 else 255 if i > 511 else i - 256 for i in range(768))
# 4-bit nibble -> 8-bit replicated alpha
_NIB8 = tuple((i << 4) | i for i in range(16))

# GFTexture format enum (at header offset 0x6C)
FMT_RGB565   = 0x02
FMT_RGB8     = 0x03
FMT_RGBA8    = 0x04
FMT_RGBA4    = 0x16
FMT_RGBA5551 = 0x17
FMT_LA8      = 0x23
FMT_HILO8    = 0x24
FMT_L8       = 0x25
FMT_A8       = 0x26
FMT_LA4      = 0x27
FMT_L4       = 0x28
FMT_A4       = 0x29
FMT_ETC1     = 0x2A
FMT_ETC1A4   = 0x2B

_UNPACK_Q = struct.Struct('<Q').unpack_from
_UNPACK_QQ = struct.Struct('<QQ').unpack_from


def _decode_etc1_rows(color_u64, alpha_u64, has_alpha):
    """Decode one 4x4 ETC1/ETC1A4 block -> tuple of 4 row bytes (each 16 bytes RGBA)."""
    diff = (color_u64 >> 33) & 1
    flip = (color_u64 >> 32) & 1
    if diff:
        r1 = (color_u64 >> 59) & 0x1F
        g1 = (color_u64 >> 51) & 0x1F
        b1 = (color_u64 >> 43) & 0x1F
        dr = (color_u64 >> 56) & 0x7
        dg = (color_u64 >> 48) & 0x7
        db = (color_u64 >> 40) & 0x7
        if dr >= 4: dr -= 8
        if dg >= 4: dg -= 8
        if db >= 4: db -= 8
        r2, g2, b2 = (r1 + dr) & 0x1F, (g1 + dg) & 0x1F, (b1 + db) & 0x1F
        r1c = ((r1 << 3) | (r1 >> 2)) + 256
        g1c = ((g1 << 3) | (g1 >> 2)) + 256
        b1c = ((b1 << 3) | (b1 >> 2)) + 256
        r2c = ((r2 << 3) | (r2 >> 2)) + 256
        g2c = ((g2 << 3) | (g2 >> 2)) + 256
        b2c = ((b2 << 3) | (b2 >> 2)) + 256
    else:
        r1, r2 = (color_u64 >> 60) & 0xF, (color_u64 >> 56) & 0xF
        g1, g2 = (color_u64 >> 52) & 0xF, (color_u64 >> 48) & 0xF
        b1, b2 = (color_u64 >> 44) & 0xF, (color_u64 >> 40) & 0xF
        r1c = ((r1 << 4) | r1) + 256
        g1c = ((g1 << 4) | g1) + 256
        b1c = ((b1 << 4) | b1) + 256
        r2c = ((r2 << 4) | r2) + 256
        g2c = ((g2 << 4) | g2) + 256
        b2c = ((b2 << 4) | b2) + 256

    t1 = ETC1_LUT[(color_u64 >> 37) & 0x7]
    t2 = ETC1_LUT[(color_u64 >> 34) & 0x7]
    cl = _CLAMP
    p1 = (
        bytes((cl[r1c + t1[0]], cl[g1c + t1[0]], cl[b1c + t1[0]])),
        bytes((cl[r1c + t1[1]], cl[g1c + t1[1]], cl[b1c + t1[1]])),
        bytes((cl[r1c + t1[2]], cl[g1c + t1[2]], cl[b1c + t1[2]])),
        bytes((cl[r1c + t1[3]], cl[g1c + t1[3]], cl[b1c + t1[3]])),
    )
    p2 = (
        bytes((cl[r2c + t2[0]], cl[g2c + t2[0]], cl[b2c + t2[0]])),
        bytes((cl[r2c + t2[1]], cl[g2c + t2[1]], cl[b2c + t2[1]])),
        bytes((cl[r2c + t2[2]], cl[g2c + t2[2]], cl[b2c + t2[2]])),
        bytes((cl[r2c + t2[3]], cl[g2c + t2[3]], cl[b2c + t2[3]])),
    )

    lo = color_u64 & 0xFFFF
    hi = (color_u64 >> 16) & 0xFFFF
    if not has_alpha:
        q1 = (p1[0] + b'\xff', p1[1] + b'\xff', p1[2] + b'\xff', p1[3] + b'\xff')
        q2 = (p2[0] + b'\xff', p2[1] + b'\xff', p2[2] + b'\xff', p2[3] + b'\xff')
        if flip:
            return (
                q1[(((hi >> 0) & 1) << 1) | ((lo >> 0) & 1)] + q1[(((hi >> 4) & 1) << 1) | ((lo >> 4) & 1)] +
                q1[(((hi >> 8) & 1) << 1) | ((lo >> 8) & 1)] + q1[(((hi >> 12) & 1) << 1) | ((lo >> 12) & 1)],
                q1[(((hi >> 1) & 1) << 1) | ((lo >> 1) & 1)] + q1[(((hi >> 5) & 1) << 1) | ((lo >> 5) & 1)] +
                q1[(((hi >> 9) & 1) << 1) | ((lo >> 9) & 1)] + q1[(((hi >> 13) & 1) << 1) | ((lo >> 13) & 1)],
                q2[(((hi >> 2) & 1) << 1) | ((lo >> 2) & 1)] + q2[(((hi >> 6) & 1) << 1) | ((lo >> 6) & 1)] +
                q2[(((hi >> 10) & 1) << 1) | ((lo >> 10) & 1)] + q2[(((hi >> 14) & 1) << 1) | ((lo >> 14) & 1)],
                q2[(((hi >> 3) & 1) << 1) | ((lo >> 3) & 1)] + q2[(((hi >> 7) & 1) << 1) | ((lo >> 7) & 1)] +
                q2[(((hi >> 11) & 1) << 1) | ((lo >> 11) & 1)] + q2[(((hi >> 15) & 1) << 1) | ((lo >> 15) & 1)],
            )
        return (
            q1[(((hi >> 0) & 1) << 1) | ((lo >> 0) & 1)] + q1[(((hi >> 4) & 1) << 1) | ((lo >> 4) & 1)] +
            q2[(((hi >> 8) & 1) << 1) | ((lo >> 8) & 1)] + q2[(((hi >> 12) & 1) << 1) | ((lo >> 12) & 1)],
            q1[(((hi >> 1) & 1) << 1) | ((lo >> 1) & 1)] + q1[(((hi >> 5) & 1) << 1) | ((lo >> 5) & 1)] +
            q2[(((hi >> 9) & 1) << 1) | ((lo >> 9) & 1)] + q2[(((hi >> 13) & 1) << 1) | ((lo >> 13) & 1)],
            q1[(((hi >> 2) & 1) << 1) | ((lo >> 2) & 1)] + q1[(((hi >> 6) & 1) << 1) | ((lo >> 6) & 1)] +
            q2[(((hi >> 10) & 1) << 1) | ((lo >> 10) & 1)] + q2[(((hi >> 14) & 1) << 1) | ((lo >> 14) & 1)],
            q1[(((hi >> 3) & 1) << 1) | ((lo >> 3) & 1)] + q1[(((hi >> 7) & 1) << 1) | ((lo >> 7) & 1)] +
            q2[(((hi >> 11) & 1) << 1) | ((lo >> 11) & 1)] + q2[(((hi >> 15) & 1) << 1) | ((lo >> 15) & 1)],
        )

    nib8 = _NIB8
    rows = []
    for y in range(4):
        b0, b1, b2, b3 = y, y + 4, y + 8, y + 12
        if flip:
            pa = pb = pc = pd = p2 if y >= 2 else p1
        else:
            pa = pb = p1
            pc = pd = p2
        c0 = pa[(((hi >> b0) & 1) << 1) | ((lo >> b0) & 1)]
        c1 = pb[(((hi >> b1) & 1) << 1) | ((lo >> b1) & 1)]
        c2 = pc[(((hi >> b2) & 1) << 1) | ((lo >> b2) & 1)]
        c3 = pd[(((hi >> b3) & 1) << 1) | ((lo >> b3) & 1)]
        rows.append(bytes((
            c0[0], c0[1], c0[2], nib8[(alpha_u64 >> (b0 * 4)) & 0xF],
            c1[0], c1[1], c1[2], nib8[(alpha_u64 >> (b1 * 4)) & 0xF],
            c2[0], c2[1], c2[2], nib8[(alpha_u64 >> (b2 * 4)) & 0xF],
            c3[0], c3[1], c3[2], nib8[(alpha_u64 >> (b3 * 4)) & 0xF],
        )))
    return tuple(rows)


def decode_pica_texture(raw, width, height, fmt):
    """Decode PICA200 Morton-tiled texture to RGBA bytes (rows TOP to BOTTOM)."""
    out = bytearray(width * height * 4)
    nraw = len(raw)
    if fmt in (FMT_ETC1, FMT_ETC1A4):
        has_alpha = (fmt == FMT_ETC1A4)
        stride_blk = 16 if has_alpha else 8
        row_stride = width * 4
        cache = {}
        get = cache.get
        off = 0
        aligned_wh = (width & 7) == 0 and (height & 7) == 0
        if aligned_wh and not has_alpha:
            for ty in range(0, height, 8):
                for tx in range(0, width, 8):
                    for sy in (0, 4):
                        y0 = (ty + sy) * row_stride
                        for sx in (0, 4):
                            if off + 8 > nraw:
                                break
                            color_u64 = _UNPACK_Q(raw, off)[0]
                            off += 8
                            rows4 = get(color_u64)
                            if rows4 is None:
                                rows4 = cache[color_u64] = _decode_etc1_rows(color_u64, 0, False)
                            o = y0 + (tx + sx) * 4
                            out[o:o + 16] = rows4[0]; o += row_stride
                            out[o:o + 16] = rows4[1]; o += row_stride
                            out[o:o + 16] = rows4[2]; o += row_stride
                            out[o:o + 16] = rows4[3]
            return bytes(out)
        if aligned_wh and has_alpha:
            for ty in range(0, height, 8):
                for tx in range(0, width, 8):
                    for sy in (0, 4):
                        y0 = (ty + sy) * row_stride
                        for sx in (0, 4):
                            if off + 16 > nraw:
                                break
                            key = _UNPACK_QQ(raw, off)
                            off += 16
                            rows4 = get(key)
                            if rows4 is None:
                                rows4 = cache[key] = _decode_etc1_rows(key[1], key[0], True)
                            o = y0 + (tx + sx) * 4
                            out[o:o + 16] = rows4[0]; o += row_stride
                            out[o:o + 16] = rows4[1]; o += row_stride
                            out[o:o + 16] = rows4[2]; o += row_stride
                            out[o:o + 16] = rows4[3]
            return bytes(out)

        for ty in range(0, height, 8):
            for tx in range(0, width, 8):
                for sy in (0, 4):
                    for sx in (0, 4):
                        if off + stride_blk > nraw:
                            break
                        if has_alpha:
                            alpha_u64, color_u64 = _UNPACK_QQ(raw, off)
                            key = (alpha_u64, color_u64)
                        else:
                            alpha_u64, color_u64 = 0, _UNPACK_Q(raw, off)[0]
                            key = color_u64
                        off += stride_blk
                        rows4 = get(key)
                        if rows4 is None:
                            rows4 = cache[key] = _decode_etc1_rows(color_u64, alpha_u64, has_alpha)
                        max_px = min(4, width - (tx + sx))
                        if max_px <= 0:
                            continue
                        nbytes = max_px * 4
                        for py in range(4):
                            y = ty + sy + py
                            if y >= height:
                                break
                            row_o = y * row_stride + (tx + sx) * 4
                            out[row_o:row_o + nbytes] = rows4[py][:nbytes]
        return bytes(out)

    # Non-ETC1 8x8 Morton-tiled formats
    off = 0
    for ty in range(0, height, 8):
        for tx in range(0, width, 8):
            for k in range(64):
                sw = SWIZZLE_LUT[k]
                x = tx + (sw & 7)
                y = ty + (sw >> 3)
                inside = (x < width and y < height)
                o = (y * width + x) * 4 if inside else -1

                if fmt == FMT_RGBA8:
                    if off + 4 > nraw: break
                    a, b, g, r = raw[off], raw[off + 1], raw[off + 2], raw[off + 3]
                    off += 4
                elif fmt == FMT_RGB8:
                    if off + 3 > nraw: break
                    b, g, r, a = raw[off], raw[off + 1], raw[off + 2], 255
                    off += 3
                elif fmt == FMT_RGBA5551:
                    if off + 2 > nraw: break
                    v = raw[off] | (raw[off + 1] << 8)
                    off += 2
                    r = ((v >> 11) & 0x1F) * 255 // 31
                    g = ((v >> 6) & 0x1F) * 255 // 31
                    b = ((v >> 1) & 0x1F) * 255 // 31
                    a = 255 if (v & 1) else 0
                elif fmt == FMT_RGB565:
                    if off + 2 > nraw: break
                    v = raw[off] | (raw[off + 1] << 8)
                    off += 2
                    r = ((v >> 11) & 0x1F) * 255 // 31
                    g = ((v >> 5) & 0x3F) * 255 // 63
                    b = (v & 0x1F) * 255 // 31
                    a = 255
                elif fmt == FMT_RGBA4:
                    if off + 2 > nraw: break
                    v = raw[off] | (raw[off + 1] << 8)
                    off += 2
                    a = (v & 0xF) * 17
                    b = ((v >> 4) & 0xF) * 17
                    g = ((v >> 8) & 0xF) * 17
                    r = ((v >> 12) & 0xF) * 17
                elif fmt == FMT_LA8:
                    if off + 2 > nraw: break
                    a, l = raw[off], raw[off + 1]
                    off += 2
                    r = g = b = l
                elif fmt == FMT_HILO8:
                    if off + 2 > nraw: break
                    r, g, b, a = raw[off + 1], raw[off], 255, 255
                    off += 2
                elif fmt == FMT_L8:
                    if off + 1 > nraw: break
                    r = g = b = raw[off]
                    a = 255
                    off += 1
                elif fmt == FMT_A8:
                    if off + 1 > nraw: break
                    r = g = b = 255
                    a = raw[off]
                    off += 1
                elif fmt == FMT_LA4:
                    if off + 1 > nraw: break
                    v = raw[off]
                    off += 1
                    a = (v & 0xF) * 17
                    r = g = b = (v >> 4) * 17
                elif fmt in (FMT_L4, FMT_A4):
                    byte_idx = off >> 1
                    if byte_idx >= nraw: break
                    nib = (raw[byte_idx] >> 4) if (off & 1) else (raw[byte_idx] & 0xF)
                    off += 1
                    val = nib * 17
                    if fmt == FMT_L4:
                        r = g = b = val; a = 255
                    else:
                        r = g = b = 255; a = val
                else:
                    raise ValueError('Unsupported PICA200 GFTexture format 0x%x' % fmt)

                if inside:
                    out[o] = r; out[o + 1] = g; out[o + 2] = b; out[o + 3] = a
    return bytes(out)


def read_gftexture_header(data):
    """Read just the header of a GFTexture (0x15041213) without decoding pixels."""
    if len(data) < 0x80 or struct.unpack_from('<I', data, 0)[0] != 0x15041213:
        return None
    name = data[0x28:0x68].split(b'\x00', 1)[0].decode('ascii', errors='replace')
    width, height, fmt, mips = struct.unpack_from('<HHHH', data, 0x68)
    return {'name': name, 'width': width, 'height': height, 'format': fmt, 'mips': mips}


def read_gftexture(data):
    """Parse a GFTexture (0x15041213) chunk -> dict(name, width, height, format, rgba, rgba_flipped)."""
    if len(data) < 0x80 or struct.unpack_from('<I', data, 0)[0] != 0x15041213:
        return None
    data_len = struct.unpack_from('<I', data, 0x18)[0]
    name = data[0x28:0x68].split(b'\x00', 1)[0].decode('ascii', errors='replace')
    width, height, fmt, mips = struct.unpack_from('<HHHH', data, 0x68)
    raw = data[0x80:0x80 + data_len]
    top_down = decode_pica_texture(raw, width, height, fmt)
    stride = width * 4
    flipped = b''.join(top_down[y * stride:(y + 1) * stride] for y in range(height - 1, -1, -1))
    return {
        'name': name,
        'width': width,
        'height': height,
        'format': fmt,
        'mips': mips,
        'rgba': top_down,
        'rgba_flipped': flipped,
    }


def encode_png(width, height, rgba_top_down):
    """Encode top-down RGBA bytes to a PNG."""
    def chunk(kind, body):
        return struct.pack('>I', len(body)) + kind + body + struct.pack('>I', zlib.crc32(kind + body) & 0xFFFFFFFF)
    stride = width * 4
    rows = b''.join(b'\x00' + rgba_top_down[y * stride:(y + 1) * stride] for y in range(height))
    return (b'\x89PNG\r\n\x1a\n' +
            chunk(b'IHDR', struct.pack('>IIBBBBB', width, height, 8, 6, 0, 0, 0)) +
            chunk(b'IDAT', zlib.compress(rows, 6)) +
            chunk(b'IEND', b''))


def crop_rgba(rgba, w, h, x0, y0, cw, ch):
    """Crop a sub-rectangle from top-down RGBA bytes (clamping/transparent outside bounds)."""
    out = bytearray(cw * ch * 4)
    for y in range(ch):
        sy = y0 + y
        if 0 <= sy < h:
            sx0 = max(0, x0)
            sx1 = min(w, x0 + cw)
            if sx1 > sx0:
                dx = sx0 - x0
                src_o = (sy * w + sx0) * 4
                dst_o = (y * cw + dx) * 4
                out[dst_o:dst_o + (sx1 - sx0) * 4] = rgba[src_o:src_o + (sx1 - sx0) * 4]
    return bytes(out)


def make_face_png(rgba, w, h):
    """Frame a 128x128 pokepic portrait neatly into a square face crop focused on the upper/center body."""
    min_x, min_y, max_x, max_y = w, h, -1, -1
    for y in range(h):
        row_o = y * w * 4
        for x in range(w):
            if rgba[row_o + x * 4 + 3] > 24:
                if x < min_x: min_x = x
                if x > max_x: max_x = x
                if y < min_y: min_y = y
                if y > max_y: max_y = y
    if max_x < min_x:
        return encode_png(w, h, rgba)
    bw, bh = max_x - min_x + 1, max_y - min_y + 1
    side = max(32, min(w, h, int(max(bw, bh) * 0.85) + 4))
    cx = (min_x + max_x) // 2
    cy = min_y + int(bh * 0.42)
    x0 = max(0, min(w - side, cx - side // 2))
    y0 = max(0, min(h - side, cy - side // 2))
    cropped = crop_rgba(rgba, w, h, x0, y0, side, side)
    return encode_png(side, side, cropped)
