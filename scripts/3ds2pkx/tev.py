"""The 3DS's texture combiner (PICA200 TEV), run on the CPU: what a material's six stages make of its textures and
constant colours, for baking into one texture the GameCube can draw.

A Pokémon model's shaders are in its model archive's other files (GFShader 0x15041213 'gffsh', PICA registers from
0xC0: stages at 0xC0, 0xC8, 0xD0, 0xD8, 0xF0 and 0xF8, each source, operand, combiner, constant and scale; the
combiner buffer's updates at 0xE0 and its first colour at 0xFD). The material's own constant colours replace each
stage's (its 'constant_of' says which of its six a stage reads).

The lighting inputs can't be baked: the fragment's primary colour (diffuse light) is taken as white, its secondary
(the rim and specular lookups) as nothing, and the vertex colour as white with half alpha (the vertex shaders set
its alpha from the view; half is the middle of it, as convert.py's FIRE_GLOW).
"""
import struct

import rom3ds

STAGES = (0xC0, 0xC8, 0xD0, 0xD8, 0xF0, 0xF8)


def _commands(blob, start, end):
    """PICA command list -> {register: last value}"""
    regs = {}
    p = start
    while p + 8 <= end:
        v0, head = struct.unpack_from('<II', blob, p)
        p += 8
        reg, n, consecutive = head & 0xFFFF, (head >> 20) & 0xFF, head >> 31
        if p + 4 * n > end:
            break
        values = [v0] + list(struct.unpack_from('<%dI' % n, blob, p))
        p += 4 * n + (4 if n % 2 else 0)
        for i, v in enumerate(values):
            regs[reg + (i if consecutive else 0)] = v
    return regs


def shaders(model_files):
    """{fragment shader name: its PICA registers} from a model archive's files after the model (model_pc[1:])"""
    out = {}
    for blob in model_files:
        archive = rom3ds.parse_mini(blob) if blob and blob[:2].isalpha() else None
        if not archive:
            continue
        for x in archive[1]:
            if len(x) < 0x100 or b'gffsh' not in x:
                continue
            name = x[0x20:0x60].split(b'\0')[0].decode('ascii', 'replace')
            regs = _commands(x, 0xC0, len(x))
            if 0xC0 in regs:
                out[name] = regs
    return out


def program(regs, gf_mat):
    """The material's stages: [(sources, operands, combiners, constant RGBA 0..1, scales)], buffer updates, buffer colour"""
    stages = []
    constants, constant_of = gf_mat.get('constants') or [], gf_mat.get('constant_of') or []
    for i, base in enumerate(STAGES):
        src, op, cmb, k, sc = (regs.get(base + j, 0) for j in range(5))
        if i < len(constant_of) and constant_of[i] < len(constants):
            k = constants[constant_of[i]]
        else:
            k = tuple((k >> (8 * j) & 0xFF) / 255.0 for j in range(4))
        stages.append((src, op, cmb, k, sc))
    bufcol = regs.get(0xFD, 0)
    return stages, regs.get(0xE0, 0), tuple((bufcol >> (8 * j) & 0xFF) / 255.0 for j in range(4))


def _rgb(colour, operand):
    r, g, b, a = colour
    return {0: (r, g, b), 1: (1 - r, 1 - g, 1 - b), 2: (a, a, a), 3: (1 - a,) * 3, 4: (r, r, r), 5: (1 - r,) * 3,
            8: (g, g, g), 9: (1 - g,) * 3, 12: (b, b, b), 13: (1 - b,) * 3}.get(operand, (r, g, b))


def _alpha(colour, operand):
    r, g, b, a = colour
    return {0: a, 1: 1 - a, 2: r, 3: 1 - r, 4: g, 5: 1 - g, 6: b, 7: 1 - b}.get(operand, a)


def _combine(mode, a, b, c):
    if mode == 0:
        return a
    if mode == 1:
        return a * b
    if mode == 2:
        return a + b
    if mode == 3:
        return a + b - 0.5
    if mode == 4:
        return a * c + b * (1 - c)
    if mode == 5:
        return a - b
    if mode == 8:
        return a * b + c
    if mode == 9:
        return min(a + b, 1.0) * c
    return a


ARGS = {0: (0,), 1: (0, 1), 2: (0, 1), 3: (0, 1), 4: (0, 1, 2), 5: (0, 1), 6: (0, 1), 7: (0, 1), 8: (0, 1, 2), 9: (0, 1, 2)}


def depends(prog):
    """What the last stage's colour and alpha come from, traced through the stages and the buffer: (sources of the
    colour, sources of the alpha), each a set of (source, 'rgb' or 'a', ...) pairs; source 0 vertex colour, 1 light,
    2 rim/specular, 3-5 textures, 14 constant. A stage's inputs it doesn't use (its combiner's) don't count."""
    stages, updates, _buf = prog
    prev = (frozenset(), frozenset())
    buffer = (frozenset(), frozenset())
    for i, (src, op, cmb, _k, _sc) in enumerate(stages):
        def take(source, alpha_part):
            if source == 15:
                return prev[1] if alpha_part else prev[0]
            if source == 13:
                return buffer[1] if alpha_part else buffer[0]
            return frozenset({(source, 'a' if alpha_part else 'rgb')})
        rgb = frozenset()
        for j in ARGS.get(cmb & 15, (0, 1, 2)):
            rgb |= take(src >> (4 * j) & 15, (op >> (4 * j) & 15) in (2, 3))
        a = frozenset()
        for j in ARGS.get(cmb >> 16 & 15, (0, 1, 2)):
            a |= take(src >> (16 + 4 * j) & 15, (op >> (12 + 4 * j) & 15) in (0, 1))
        if (cmb & 15) == 7:
            a = rgb
        out = (rgb, a)
        if i < 4:
            buffer = (out[0] if updates >> (8 + i) & 1 else buffer[0], out[1] if updates >> (12 + i) & 1 else buffer[1])
        prev = out
    return prev


def lit(prog):
    """Whether the colour the stages make reads the light: the fragment's primary or secondary colour (diffuse light,
    the rim and specular lookups), or the vertex colour's red, green or blue (the vertex shaders light some models
    there; its alpha, which they set from the view, doesn't count)."""
    rgb, _a = depends(prog)
    return any(s in (1, 2) or (s == 0 and part == 'rgb') for s, part in rgb)


def alpha_lit(prog):
    """Whether the alpha the stages make reads the light or the vertex colour (which the vertex shaders set from the
    view): a see-through rim, as Cosmoem's shell"""
    _rgb, a = depends(prog)
    return any(s in (0, 1, 2) for s, _part in a)


def run(prog, textures, prim=(1.0, 1.0, 1.0, 0.5), fprim=(1.0, 1.0, 1.0, 1.0), fsec=(0.0, 0.0, 0.0, 0.0)):
    """One fragment: `textures` the three units' RGBA (0..1). Returns RGBA."""
    stages, updates, buf = prog
    prev = (0.0, 0.0, 0.0, 0.0)
    buffer = buf
    for i, (src, op, cmb, k, sc) in enumerate(stages):
        inputs = {0: prim, 1: fprim, 2: fsec, 3: textures[0], 4: textures[1], 5: textures[2], 13: buffer, 14: k, 15: prev}
        rgb_in = [_rgb(inputs.get(src >> (4 * j) & 15, prev), op >> (4 * j) & 15) for j in range(3)]
        a_in = [_alpha(inputs.get(src >> (16 + 4 * j) & 15, prev), op >> (12 + 4 * j) & 15) for j in range(3)]
        rgb_scale, a_scale = 1 << min(2, sc & 3), 1 << min(2, sc >> 16 & 3)
        rgb_mode, a_mode = cmb & 15, cmb >> 16 & 15
        if rgb_mode in (6, 7):   # dot3
            d = 4 * sum((rgb_in[0][c] - 0.5) * (rgb_in[1][c] - 0.5) for c in range(3))
            rgb = (d, d, d)
        else:
            rgb = tuple(_combine(rgb_mode, rgb_in[0][c], rgb_in[1][c], rgb_in[2][c]) for c in range(3))
        a = rgb[0] if rgb_mode == 7 else _combine(a_mode, *a_in)
        out = tuple(min(1.0, max(0.0, v * rgb_scale)) for v in rgb) + (min(1.0, max(0.0, a * a_scale)),)
        # the buffer the next stage reads: this stage's output where its update bit is set (stages 0-3)
        if i < 4:
            buffer = (out[:3] if updates >> (8 + i) & 1 else buffer[:3]) + ((out[3],) if updates >> (12 + i) & 1 else (buffer[3],))
        prev = out
    return prev
