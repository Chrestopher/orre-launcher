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
    return tuple(stages), regs.get(0xE0, 0), tuple((bufcol >> (8 * j) & 0xFF) / 255.0 for j in range(4))


def _rgb(colour, operand):
    r, g, b, a = colour
    if operand == 0: return (r, g, b)
    if operand == 1: return (1.0 - r, 1.0 - g, 1.0 - b)
    if operand == 2: return (a, a, a)
    if operand == 3:
        ia = 1.0 - a
        return (ia, ia, ia)
    if operand == 4: return (r, r, r)
    if operand == 5:
        ir = 1.0 - r
        return (ir, ir, ir)
    if operand == 8: return (g, g, g)
    if operand == 9:
        ig = 1.0 - g
        return (ig, ig, ig)
    if operand == 12: return (b, b, b)
    if operand == 13:
        ib = 1.0 - b
        return (ib, ib, ib)
    return (r, g, b)


def _alpha(colour, operand):
    if operand == 0: return colour[3]
    if operand == 1: return 1.0 - colour[3]
    if operand == 2: return colour[0]
    if operand == 3: return 1.0 - colour[0]
    if operand == 4: return colour[1]
    if operand == 5: return 1.0 - colour[1]
    if operand == 6: return colour[2]
    if operand == 7: return 1.0 - colour[2]
    return colour[3]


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


_COMPILED_CACHE = {}


def _src_exprs(src_id, k_vals):
    """Return 4 Python float expressions (r, g, b, a) for a TEV input source."""
    if src_id == 0:
        return ('prim0', 'prim1', 'prim2', 'prim3')
    if src_id == 1:
        return ('fprim0', 'fprim1', 'fprim2', 'fprim3')
    if src_id == 2:
        return ('fsec0', 'fsec1', 'fsec2', 'fsec3')
    if src_id == 3:
        return ('t0_0', 't0_1', 't0_2', 't0_3')
    if src_id == 4:
        return ('t1_0', 't1_1', 't1_2', 't1_3')
    if src_id == 5:
        return ('t2_0', 't2_1', 't2_2', 't2_3')
    if src_id == 13:
        return ('br', 'bg', 'bb', 'ba')
    if src_id == 14:
        return tuple(repr(float(v)) for v in k_vals)
    return ('pr', 'pg', 'pb', 'pa')


def _rgb_exprs(rgba, operand):
    r, g, b, a = rgba
    if operand == 0: return (r, g, b)
    if operand == 1: return (f'(1.0 - {r})', f'(1.0 - {g})', f'(1.0 - {b})')
    if operand == 2: return (a, a, a)
    if operand == 3:
        ia = f'(1.0 - {a})'
        return (ia, ia, ia)
    if operand == 4: return (r, r, r)
    if operand == 5:
        ir = f'(1.0 - {r})'
        return (ir, ir, ir)
    if operand == 8: return (g, g, g)
    if operand == 9:
        ig = f'(1.0 - {g})'
        return (ig, ig, ig)
    if operand == 12: return (b, b, b)
    if operand == 13:
        ib = f'(1.0 - {b})'
        return (ib, ib, ib)
    return (r, g, b)


def _alpha_expr(rgba, operand):
    r, g, b, a = rgba
    if operand == 0: return a
    if operand == 1: return f'(1.0 - {a})'
    if operand == 2: return r
    if operand == 3: return f'(1.0 - {r})'
    if operand == 4: return g
    if operand == 5: return f'(1.0 - {g})'
    if operand == 6: return b
    if operand == 7: return f'(1.0 - {b})'
    return a


def _combine_expr(mode, a, b, c):
    if mode == 0: return a
    if mode == 1: return f'({a} * {b})'
    if mode == 2: return f'({a} + {b})'
    if mode == 3: return f'({a} + {b} - 0.5)'
    if mode == 4: return f'({a} * {c} + {b} * (1.0 - {c}))'
    if mode == 5: return f'({a} - {b})'
    if mode == 8: return f'({a} * {b} + {c})'
    if mode == 9: return f'((1.0 if ({a} + {b}) > 1.0 else ({a} + {b})) * {c})'
    return a


def compile_program(prog):
    """Compile a TEV program into a specialized straight-line Python function:
    fn(t0, t1, t2, prim, fprim, fsec) -> (r, g, b, a)."""
    stages, updates, buf = prog
    key = (tuple(stages), updates, buf)
    fn = _COMPILED_CACHE.get(key)
    if fn is not None:
        return fn

    lines = [
        'def _tev_fn(t0, t1, t2, prim=(1.0, 1.0, 1.0, 0.5), fprim=(1.0, 1.0, 1.0, 1.0), fsec=(0.0, 0.0, 0.0, 0.0)):',
        '    t0_0, t0_1, t0_2, t0_3 = t0',
        '    t1_0, t1_1, t1_2, t1_3 = t1',
        '    t2_0, t2_1, t2_2, t2_3 = t2',
        '    prim0, prim1, prim2, prim3 = prim',
        '    fprim0, fprim1, fprim2, fprim3 = fprim',
        '    fsec0, fsec1, fsec2, fsec3 = fsec',
        '    pr = pg = pb = pa = 0.0',
        f'    br, bg, bb, ba = {buf[0]!r}, {buf[1]!r}, {buf[2]!r}, {buf[3]!r}',
    ]
    for i, (src, op, cmb, k, sc) in enumerate(stages):
        rgb_mode, a_mode = cmb & 15, (cmb >> 16) & 15
        rgb_scale, a_scale = 1 << min(2, sc & 3), 1 << min(2, (sc >> 16) & 3)
        upd_rgb = (i < 4) and bool((updates >> (8 + i)) & 1)
        upd_a = (i < 4) and bool((updates >> (12 + i)) & 1)
        # Skip pure pass-through stages (prev -> prev with scale 1 and no buffer update)
        if (rgb_mode == 0 and a_mode == 0 and rgb_scale == 1 and a_scale == 1
                and (src & 15) == 15 and ((src >> 16) & 15) == 15
                and (op & 15) == 0 and ((op >> 12) & 15) == 0
                and not upd_rgb and not upd_a):
            continue

        r_in = [_rgb_exprs(_src_exprs((src >> (4 * j)) & 15, k), (op >> (4 * j)) & 15) for j in range(3)]
        a_in = [_alpha_expr(_src_exprs((src >> (16 + 4 * j)) & 15, k), (op >> (12 + 4 * j)) & 15) for j in range(3)]
        if rgb_mode in (6, 7):
            d_expr = (f'(4.0 * (({r_in[0][0]} - 0.5) * ({r_in[1][0]} - 0.5) + '
                      f'({r_in[0][1]} - 0.5) * ({r_in[1][1]} - 0.5) + '
                      f'({r_in[0][2]} - 0.5) * ({r_in[1][2]} - 0.5)))')
            lines.append(f'    _d = {d_expr}')
            c_exprs = ('_d', '_d', '_d')
        else:
            c_exprs = tuple(_combine_expr(rgb_mode, r_in[0][c], r_in[1][c], r_in[2][c]) for c in range(3))
        a_expr = c_exprs[0] if rgb_mode == 7 else _combine_expr(a_mode, a_in[0], a_in[1], a_in[2])

        def _clamp(expr, scale):
            v = f'({expr} * {scale})' if scale != 1 else expr
            return f'(0.0 if _v < 0.0 else 1.0 if _v > 1.0 else _v)'

        # Emit into temp vars so stage inputs reading pr/pg/pb/pa aren't clobbered mid-stage
        for var, expr, scale in (('_nr', c_exprs[0], rgb_scale), ('_ng', c_exprs[1], rgb_scale),
                                 ('_nb', c_exprs[2], rgb_scale), ('_na', a_expr, a_scale)):
            sv = f'({expr} * {scale})' if scale != 1 else expr
            lines.append(f'    _v = {sv}; {var} = 0.0 if _v < 0.0 else 1.0 if _v > 1.0 else _v')
        lines.append('    pr, pg, pb, pa = _nr, _ng, _nb, _na')
        if upd_rgb:
            lines.append('    br, bg, bb = pr, pg, pb')
        if upd_a:
            lines.append('    ba = pa')
    lines.append('    return (pr, pg, pb, pa)')
    ns = {}
    exec('\n'.join(lines), ns)
    fn = ns['_tev_fn']
    if len(_COMPILED_CACHE) > 512:
        _COMPILED_CACHE.clear()
    _COMPILED_CACHE[key] = fn
    return fn


def run(prog, textures, prim=(1.0, 1.0, 1.0, 0.5), fprim=(1.0, 1.0, 1.0, 1.0), fsec=(0.0, 0.0, 0.0, 0.0)):
    """One fragment: `textures` the three units' RGBA (0..1). Returns RGBA."""
    return compile_program(prog)(textures[0], textures[1], textures[2], prim, fprim, fsec)
