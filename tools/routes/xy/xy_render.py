"""A small software renderer for X's maps (issue #305): textured triangles from bch.py's models, drawn from above with
a slight tilt in the same projection as render_hgss.Scene (x right, z down the image, anything higher drawn `tilt` times
its height further up), but with each material's own PICA200 texture combiner run per pixel (its six stages, sources,
operands, operators, constants, scales and the combiner buffer), its alpha test, blend factors and depth write.

What the GPU would get from the game at run time is made up here: the fragment lighting (`light`: the material's
emission, plus its ambient and diffuse colours under one soft light from the south-west), no specular, and the forest's
fog as a fixed mix (`fog`). Drawn at `ss` times the size and scaled down, so the textures (finer than 16 px a tile)
don't sparkle. Needs numpy and Pillow."""
import numpy as np
from PIL import Image

REPEAT, CLAMP, MIRROR = 'repeat', 'clamp', 'mirror'
WRAPS = {0: CLAMP, 1: CLAMP, 2: REPEAT, 3: MIRROR}
LIGHT = np.array([-0.35, 0.85, 0.4]) / np.linalg.norm([-0.35, 0.85, 0.4])  # from the south-west, high
AMBIENT, DIFFUSE = 0.45, 0.6


def light(material, normals):
    """The fragment lighting's primary colour at each corner (rgb, 0-1)."""
    c = material.get('colors', {})
    emission = np.array(c.get('emission', (0, 0, 0, 0))[:3])
    ambient = np.array(c.get('ambient', (1, 1, 1, 1))[:3])
    diffuse = np.array(c.get('diffuse', (1, 1, 1, 1))[:3])
    if normals.any():
        n = normals / np.maximum(np.linalg.norm(normals, axis=1, keepdims=True), 1e-6)
        lam = np.clip(n @ LIGHT, 0, 1)
    else:
        lam = np.full(len(normals), 0.8)
    return np.clip(emission + ambient * AMBIENT + diffuse * DIFFUSE * lam[:, None], 0, 1)


class Renderer:
    def __init__(self, width_px, height_px, scale, tilt=0.6, background=(0, 0, 0), ss=2, fog=None):
        """`scale`: pixels a model unit (at the final size); `fog`: (rgb 0-255, amount) mixed into fog-enabled materials."""
        self.ss = ss
        self.w, self.h = width_px * ss, height_px * ss
        self.s, self.tilt = scale * ss, tilt
        self.img = np.zeros((self.h, self.w, 3)); self.img[:] = np.array(background) / 255
        self.alpha = np.zeros((self.h, self.w))
        self.depth = np.full((self.h, self.w), -1e18)
        self.fog = (np.array(fog[0]) / 255, fog[1]) if fog else None
        self.queue = []

    def mesh(self, mesh, material, textures, origin=(0, 0, 0), alpha_scale=1.0):
        """Queues a mesh (bch.py's) to be drawn with its material; `textures` by name (RGBA arrays, row 0 the top, v = 1:
        the PICA's textures are bottom-up, which repeating ground textures hide but Route 7's rock atlas shows)."""
        self.queue.append((mesh, material, textures, np.array(origin, float), alpha_scale))

    def draw(self):
        """Draws what's queued: opaque materials first, then see-through ones (no depth write), each by render priority."""
        def key(q):
            m = q[1]
            return (not (m.get('depth', 0x1000) >> 12 & 1), q[0].get('priority', 0))
        for mesh, material, textures, origin, alpha_scale in sorted(self.queue, key=key):
            self._mesh(mesh, material, textures, origin, alpha_scale)
        self.queue = []

    def save(self, out):
        self.draw()
        img = Image.fromarray((np.clip(self.img, 0, 1) * 255).astype(np.uint8))
        if self.ss > 1:
            img = img.resize((self.w // self.ss, self.h // self.ss), Image.LANCZOS)
        img.save(out)

    def _mesh(self, mesh, material, textures, origin, alpha_scale):
        pos = mesh['pos'] + origin
        sx = pos[:, 0] * self.s
        sy = pos[:, 2] * self.s - pos[:, 1] * self.s * self.tilt
        d = pos[:, 1] + pos[:, 2] * self.tilt * 0.5
        units = []
        for k in range(3):
            name = material['textures'][k] if k < len(material['textures']) else None
            tex = textures.get(name) if name else None
            uv = mesh['uv'][k] if mesh['uv'][k].any() else mesh['uv'][0]
            c = material['coords'][k] if k < len(material.get('coords', [])) else None
            if c and c['projection'] == 0:
                uv = uv * np.array(c['scale']) + np.array(c['translate'])
            wrap = tuple(WRAPS.get(w, REPEAT) for w in material['wrap'][k]) if k < len(material['wrap']) else (REPEAT, REPEAT)
            units.append((tex, uv, wrap))
        col = mesh['color']
        lit = light(material, mesh['normal'])
        for k in range(0, len(pos) - 2, 3):
            t = slice(k, k + 3)
            self._triangle(sx[t], sy[t], d[t], col[t], lit[t], [(tex, uv[t], wrap) for tex, uv, wrap in units], material, alpha_scale)

    def _triangle(self, xs3, ys3, ds, col, lit, units, material, alpha_scale):
        (x0, x1, x2), (y0, y1, y2) = xs3, ys3
        minx, maxx = int(max(0, np.floor(min(xs3)))), int(min(self.w - 1, np.ceil(max(xs3))))
        miny, maxy = int(max(0, np.floor(min(ys3)))), int(min(self.h - 1, np.ceil(max(ys3))))
        if minx > maxx or miny > maxy:
            return
        area = (x1 - x0) * (y2 - y0) - (x2 - x0) * (y1 - y0)
        if abs(area) < 1e-9:
            return
        xs, ys = np.meshgrid(np.arange(minx, maxx + 1) + 0.5, np.arange(miny, maxy + 1) + 0.5)
        w0 = ((x1 - xs) * (y2 - ys) - (x2 - xs) * (y1 - ys)) / area
        w1 = ((x2 - xs) * (y0 - ys) - (x0 - xs) * (y2 - ys)) / area
        w2 = 1 - w0 - w1
        inside = (w0 >= -1e-6) & (w1 >= -1e-6) & (w2 >= -1e-6)
        if not inside.any():
            return
        sub_d = self.depth[miny:maxy + 1, minx:maxx + 1]
        dd = w0 * ds[0] + w1 * ds[1] + w2 * ds[2]
        vis = inside & (dd >= sub_d - 1e-6)
        if not vis.any():
            return
        W = np.stack([w0[vis], w1[vis], w2[vis]], 1)
        n = len(W)
        primary = W @ col
        frag = np.c_[W @ lit, np.ones(n)]
        texels = []
        for tex, uv, wrap in units:
            if tex is None:
                texels.append(np.ones((n, 4)))
                continue
            u, v = (W @ uv).T
            th, tw = tex.shape[:2]
            ti = _wrap(np.floor(u * tw).astype(int), tw, wrap[0])
            tj = _wrap(np.floor((1 - v) * th).astype(int), th, wrap[1])
            texels.append(tex[tj, ti])
        out = combine(material, primary, frag, texels, n)
        rgb, a = out[:, :3], out[:, 3] * alpha_scale
        at = material.get('alpha_test')
        keep = np.ones(n, bool) if not at else _compare(a, at[0], at[1])
        if not keep.any():
            return
        if self.fog and material.get('light_flags', 0) & 0x10:
            fc, amount = self.fog
            rgb = rgb * (1 - amount) + fc * amount
        region = self.img[miny:maxy + 1, minx:maxx + 1]
        idx = np.nonzero(vis)
        iy, ix = idx[0][keep], idx[1][keep]
        dst = region[iy, ix]
        blend = material.get('blend') or 0x01010000
        sf, df = blend >> 16 & 0xF, blend >> 20 & 0xF
        rgb, a = rgb[keep], a[keep]
        region[iy, ix] = np.clip(rgb * _factor(sf, rgb, a, dst) + dst * _factor(df, rgb, a, dst), 0, 1)
        if material.get('depth', 0x1000) >> 12 & 1:
            sub_d[iy, ix] = dd[iy, ix]


def _factor(f, src, a, dst):
    one = np.ones_like(src)
    return {0: 0 * one, 1: one, 2: src, 3: 1 - src, 4: dst, 5: 1 - dst, 6: a[:, None] * one, 7: (1 - a)[:, None] * one}.get(f, one)


def _compare(a, func, ref):
    return {0: np.zeros_like(a, bool), 1: np.ones_like(a, bool), 2: a == ref, 3: a != ref, 4: a < ref, 5: a <= ref,
            6: a > ref, 7: a >= ref}[func]


def _wrap(t, n, mode):
    if mode == CLAMP:
        return np.clip(t, 0, n - 1)
    if mode == MIRROR:
        t = np.mod(t, 2 * n)
        return np.where(t >= n, 2 * n - 1 - t, t)
    return np.mod(t, n)


def combine(material, primary, frag, texels, n):
    """The PICA200 texture combiner over `n` pixels: six stages (sources: 0 vertex colour, 1 fragment lighting, 2 its
    specular (none here), 3-5 textures 0-2, 0xD the combiner buffer, 0xE the stage's constant, 0xF the previous stage),
    their operands and operators, scales, and the buffer updated as register 0xE0 says (starting at 0xFD's colour)."""
    tev = material.get('tev')
    if not tev:
        return texels[0] * primary
    buf_reg, buf_col = material.get('tev_buffer', (0, 0))
    buffer = np.tile(_rgba(buf_col), (n, 1))
    prev = np.zeros((n, 4))
    zero = np.zeros((n, 4))
    for i, (src, op, comb, const, scale) in enumerate(tev):
        sources = {0: primary, 1: frag, 2: zero, 3: texels[0], 4: texels[1], 5: texels[2], 6: texels[2],
                   0xD: buffer, 0xE: np.tile(_rgba(const), (n, 1)), 0xF: prev}
        rgb_args, a_args = [], []
        for k in range(3):
            s_rgb = sources.get(src >> (4 * k) & 0xF, zero)
            s_a = sources.get(src >> (16 + 4 * k) & 0xF, zero)
            rgb_args.append(_rgb_operand(s_rgb, op >> (4 * k) & 0xF))
            a_args.append(_alpha_operand(s_a, op >> (12 + 4 * k) & 0x7))
        rgb = _operate(comb & 0xF, *rgb_args)
        a = _operate(comb >> 16 & 0xF, *[x[:, None] for x in a_args])[:, 0]
        rgb = np.clip(rgb * (1 << (scale & 3)), 0, 1)
        a = np.clip(a * (1 << (scale >> 16 & 3)), 0, 1)
        out = np.c_[rgb, a]
        # The buffer the next stage sees: stages 0-3's results kept as register 0xE0 says (bits 8-11 rgb, 12-15 alpha).
        if i < 4:
            if buf_reg >> (8 + i) & 1:
                buffer = np.c_[out[:, :3], buffer[:, 3]]
            if buf_reg >> (12 + i) & 1:
                buffer = np.c_[buffer[:, :3], out[:, 3]]
        prev = out
    return prev


def _rgba(v):
    return np.array([v & 0xFF, v >> 8 & 0xFF, v >> 16 & 0xFF, v >> 24 & 0xFF]) / 255


def _rgb_operand(s, op):
    c = {0: s[:, :3], 1: 1 - s[:, :3], 2: s[:, 3:4], 3: 1 - s[:, 3:4], 4: s[:, 0:1], 5: 1 - s[:, 0:1], 8: s[:, 1:2],
         9: 1 - s[:, 1:2], 12: s[:, 2:3], 13: 1 - s[:, 2:3]}.get(op, s[:, :3])
    return np.broadcast_to(c, (len(s), 3))


def _alpha_operand(s, op):
    return {0: s[:, 3], 1: 1 - s[:, 3], 2: s[:, 0], 3: 1 - s[:, 0], 4: s[:, 1], 5: 1 - s[:, 1], 6: s[:, 2], 7: 1 - s[:, 2]}[op]


def _operate(op, a, b, c):
    if op == 0:
        return a
    if op == 1:
        return a * b
    if op == 2:
        return a + b
    if op == 3:
        return a + b - 0.5
    if op == 4:
        return a * c + b * (1 - c)
    if op == 5:
        return a - b
    if op in (6, 7):
        dot = 4 * ((a - 0.5) * (b - 0.5)).sum(axis=1, keepdims=True)
        return np.broadcast_to(dot, a.shape)
    if op == 8:
        return a * b + c
    if op == 9:
        return (a + b) * c
    return a
