"""The 3DS models' colours, made as rich as the GameCube's own models'.

A 3DS Pokémon's texture is pale: the 3DS draws it cel-shaded, with its own shadow colours, a rim light and black
outlines, and that look gives it its colour (Charmeleon's skin is 238 138 119, a salmon pink). Lit as the GameCube
lights a model, the texture alone looked washed out beside the disc's own models: drawn the same way in the
Pokédex, the disc's Pokémon are about as light as the same Pokémon's 3DS models but 1.42 times as colourful (the
median over 81 of them of the OKLab chroma of what is drawn), and their most colourful parts 1.5 times.

vivid() multiplies each texel's chroma by CHROMA in OKLab, keeping its hue: greys (masks, white and black) don't
change. A pale red or orange has no room in sRGB to be that colourful as light as it is, so it comes out a little
darker as well (_vivid). With 1.5, the 81 come out as colourful as the disc's (median 0.97 of them) and as light.
"""

CHROMA = 1.5
DARKER = 0.1
STEPS = 10
LIGHTNESS = 0.5


def _linear(c):
    c /= 255.0
    return c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4


def _encoded(c):
    c = 12.92 * c if c <= 0.0031308 else 1.055 * c ** (1 / 2.4) - 0.055
    return c * 255.0


LINEAR = [_linear(float(c)) for c in range(256)]


def _oklab(r, g, b):
    r, g, b = LINEAR[r], LINEAR[g], LINEAR[b]
    l = (0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b) ** (1 / 3)
    m = (0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b) ** (1 / 3)
    s = (0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b) ** (1 / 3)
    return (0.2104542553 * l + 0.7936177850 * m - 0.0040720468 * s,
            1.9779984951 * l - 2.4285922050 * m + 0.4505937099 * s,
            0.0259040371 * l + 0.7827717662 * m - 0.8086757660 * s)


def _rgb(L, a, b):
    """linear RGB of an OKLab colour (may be outside 0..1)"""
    l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3
    m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3
    s = (L - 0.0894841775 * a - 1.2914855480 * b) ** 3
    return (4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
            -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
            -0.0041960863 * l - 0.7034186147 * m + 1.7076147010 * s)


def _inside(c):
    return all(-1e-6 <= k <= 1 + 1e-6 for k in c)


def _vivid(r, g, b, chroma):
    L, a, bb = _oklab(r, g, b)
    if a * a + bb * bb < 1e-8:
        return r, g, b
    if _inside(_rgb(L, a * chroma, bb * chroma)):
        return _srgb(L, a * chroma, bb * chroma)
    # Too colourful for sRGB this light (a pale red or orange): as near to `chroma` times as colourful and to as
    # light as it was as sRGB has room for, up to DARKER darker (as the disc's own reds and oranges are), where a
    # step of LIGHTNESS in lightness costs as much as one of chroma.
    best = None
    for i in range(STEPS + 1):
        L2 = L - DARKER * i / STEPS
        lo, hi = 0.0, chroma
        for _ in range(14):
            mid = (lo + hi) / 2
            if _inside(_rgb(L2, a * mid, bb * mid)):
                lo = mid
            else:
                hi = mid
        cost = ((L - L2) * LIGHTNESS) ** 2 + (chroma - lo) ** 2 * (a * a + bb * bb)
        if best is None or cost < best[0]:
            best = (cost, L2, lo)
    _, L2, f = best
    return _srgb(L2, a * f, bb * f)


def _srgb(L, a, b):
    return tuple(min(255, max(0, int(round(_encoded(min(1.0, max(0.0, k))))))) for k in _rgb(L, a, b))


def vivid(pixels, chroma=None):
    """RGBA bytes with each pixel's chroma times `chroma` (CHROMA when None; alpha kept)"""
    chroma = CHROMA if chroma is None else chroma
    out = bytearray(pixels)
    done = {}
    for i in range(0, len(out), 4):
        key = bytes(out[i:i + 3])
        to = done.get(key)
        if to is None:
            to = done[key] = bytes(_vivid(out[i], out[i + 1], out[i + 2], chroma))
        out[i:i + 3] = to
    return out
