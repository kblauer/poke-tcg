// Pokémon X's materials as WebGL shaders, for the Kalos maps' live 3D scenes (kalosScene.ts; the scene format is
// tools/routes/xy/xy_live.py's map.json): each material's PICA200 texture combiner turned into a fragment shader, as
// tools/routes/xy/live/index.html (the prototype) and xy_render.py's software renderer run it. Pure strings and numbers,
// no three.js, so it's tested without a WebGL context (picaShader.test.ts).

/** A map.json material: its textures' wrap modes, alpha test, blend and depth registers and texture combiner stages. */
export interface PicaMaterial {
  textures?: (string | null)[];
  /** Each texture unit's wrap modes, [s, t]: 0 and 1 clamp, 2 repeat, 3 mirror. */
  wrap?: [number, number][];
  /** [function, reference]: 0 never, 1 always, 2 ==, 3 !=, 4 <, 5 <=, 6 >, 7 >=. */
  alpha_test?: [number, number] | null;
  /** The PICA's blend register: source factor in bits 16–19, destination in 20–23. */
  blend?: number;
  /** The PICA's depth register: bit 12 writes depth. */
  depth?: number;
  /** The PICA's face culling: 0 none, 1 front faces culled, 2 back faces culled. */
  cull?: number;
  /** The combiner's stages: [sources, operands, combiners, constant colour, scales]. */
  tev?: [number, number, number, number, number][];
  /** [which stages write the buffer, its first colour]. */
  tev_buffer?: [number, number];
  priority?: number;
}

/** A number as a GLSL float literal. */
const f = (v: number) => (Number.isInteger(v) ? v.toFixed(1) : String(v));
/** A PICA RGBA8 constant (red in the low byte) as a GLSL vec4. */
const rgba = (v: number) => `vec4(${f((v & 255) / 255)}, ${f(((v >>> 8) & 255) / 255)}, ${f(((v >>> 16) & 255) / 255)}, ${f(((v >>> 24) & 255) / 255)})`;

const RGB_OPERANDS: Record<number, (s: string) => string> = {
  0: (s) => `${s}.rgb`,
  1: (s) => `(1.0 - ${s}.rgb)`,
  2: (s) => `vec3(${s}.a)`,
  3: (s) => `vec3(1.0 - ${s}.a)`,
  4: (s) => `vec3(${s}.r)`,
  5: (s) => `vec3(1.0 - ${s}.r)`,
  8: (s) => `vec3(${s}.g)`,
  9: (s) => `vec3(1.0 - ${s}.g)`,
  12: (s) => `vec3(${s}.b)`,
  13: (s) => `vec3(1.0 - ${s}.b)`,
};
const rgbOperand = (s: string, op: number) => (RGB_OPERANDS[op] ?? RGB_OPERANDS[0]!)(s);

const ALPHA_OPERANDS: Record<number, (s: string) => string> = {
  0: (s) => `${s}.a`,
  1: (s) => `(1.0 - ${s}.a)`,
  2: (s) => `${s}.r`,
  3: (s) => `(1.0 - ${s}.r)`,
  4: (s) => `${s}.g`,
  5: (s) => `(1.0 - ${s}.g)`,
  6: (s) => `${s}.b`,
  7: (s) => `(1.0 - ${s}.b)`,
};
const alphaOperand = (s: string, op: number) => ALPHA_OPERANDS[op]!(s);

/** One combiner operation on its three operands (rgb: on vec3s, else on floats). */
function operate(op: number, a: string, b: string, c: string, rgb: boolean) {
  switch (op) {
    case 0: return a;
    case 1: return `${a} * ${b}`;
    case 2: return `${a} + ${b}`;
    case 3: return `${a} + ${b} - 0.5`;
    case 4: return `${a} * ${c} + ${b} * (1.0 - ${c})`;
    case 5: return `${a} - ${b}`;
    case 6: case 7: return rgb ? `vec3(4.0 * dot(${a} - 0.5, ${b} - 0.5))` : `4.0 * (${a} - 0.5) * (${b} - 0.5)`;
    case 8: return `${a} * ${b} + ${c}`;
    case 9: return `(${a} + ${b}) * ${c}`;
    default: return a;
  }
}

/**
 * A material's alpha test as the GLSL condition a fragment is kept on, or null with none. The game's "more than 0" tests
 * are raised to a half: with smooth filtering and mipmaps a texture's see-through texels aren't exactly 0 any more, and
 * would draw (darkened) round every leaf (the prototype's). Only for a material that doesn't blend (`blends`: a cut-out, its
 * kept texels opaque): one that blends fades out by its alpha, Santalune Forest's light shafts adding their light by it,
 * and a raised test would cut them to their bright cores.
 */
export function alphaKeep(test: [number, number] | null | undefined, blends = false): string | null {
  if (!test) return null;
  const [fn] = test;
  let [, ref] = test;
  if (!blends && (fn === 6 || fn === 7) && ref < 0.5) ref = 0.5;
  return ({ 0: 'false', 1: 'true', 2: `outc.a == ${f(ref)}`, 3: `outc.a != ${f(ref)}`, 4: `outc.a < ${f(ref)}`, 5: `outc.a <= ${f(ref)}`, 6: `outc.a > ${f(ref)}`, 7: `outc.a >= ${f(ref)}` } as Record<number, string>)[fn] ?? null;
}

/** The fragment shader of a material: its combiner's stages in order, then its alpha test. */
export function fragmentShader(m: PicaMaterial): string {
  const lines = ['vec4 primary = vColor;', 'vec4 frag = vec4(vLit, 1.0);', 'vec4 zero = vec4(0.0);', 'vec4 tex0 = texture2D(t0, vUv0);', 'vec4 tex1 = texture2D(t1, vUv1);', 'vec4 tex2 = texture2D(t2, vUv2);'];
  let result = 'tex0 * primary';
  if (m.tev) {
    const [bufReg, bufCol] = m.tev_buffer ?? [0, 0];
    lines.push(`vec4 buf = ${rgba(bufCol)};`);
    let prev = 'zero';
    m.tev.forEach(([src, op, comb, cst, scale], i) => {
      const name = (n: number) => ({ 0: 'primary', 1: 'frag', 2: 'zero', 3: 'tex0', 4: 'tex1', 5: 'tex2', 6: 'tex2', 13: 'buf', 14: `c${i}`, 15: prev } as Record<number, string>)[n] ?? 'zero';
      lines.push(`vec4 c${i} = ${rgba(cst)};`);
      const [r0, r1, r2] = [0, 1, 2].map((k) => rgbOperand(name((src >>> (4 * k)) & 15), (op >>> (4 * k)) & 15)) as [string, string, string];
      const [a0, a1, a2] = [0, 1, 2].map((k) => alphaOperand(name((src >>> (16 + 4 * k)) & 15), (op >>> (12 + 4 * k)) & 7)) as [string, string, string];
      lines.push(
        `vec4 p${i} = vec4(clamp((${operate(comb & 15, r0, r1, r2, true)}) * ${f(1 << (scale & 3))}, 0.0, 1.0), clamp((${operate((comb >>> 16) & 15, a0, a1, a2, false)}) * ${f(1 << ((scale >>> 16) & 3))}, 0.0, 1.0));`,
      );
      if (i < 4 && (bufReg >>> (8 + i)) & 1) lines.push(`buf = vec4(p${i}.rgb, buf.a);`);
      if (i < 4 && (bufReg >>> (12 + i)) & 1) lines.push(`buf = vec4(buf.rgb, p${i}.a);`);
      prev = `p${i}`;
    });
    result = prev;
  }
  lines.push(`vec4 outc = ${result};`);
  const blend = m.blend || 0x01010000;
  const keep = alphaKeep(m.alpha_test, !(((blend >>> 16) & 15) === 1 && ((blend >>> 20) & 15) === 0));
  if (keep) lines.push(`if (!(${keep})) discard;`);
  lines.push('gl_FragColor = outc;');
  return `precision highp float;
uniform sampler2D t0, t1, t2;
varying vec4 vColor; varying vec3 vLit; varying vec2 vUv0, vUv1, vUv2;
void main() {
  ${lines.join('\n  ')}
}`;
}

/** The vertex shader every material shares: the vertex colour, its lighting and three texture coordinates passed on. */
export const VERTEX_SHADER = `
attribute vec4 aCol; attribute vec4 aLit; attribute vec2 aUv0, aUv1, aUv2;
varying vec4 vColor; varying vec3 vLit; varying vec2 vUv0, vUv1, vUv2;
void main() {
  vColor = aCol; vLit = aLit.rgb; vUv0 = aUv0; vUv1 = aUv1; vUv2 = aUv2;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`;

/**
 * The PICA's blend factors, by number, as three.js names them (kalosScene.ts maps the names to its constants): zero, one,
 * source colour, one less it, destination colour, one less it, source alpha, one less it.
 */
export const BLEND_FACTORS = ['Zero', 'One', 'SrcColor', 'OneMinusSrcColor', 'DstColor', 'OneMinusDstColor', 'SrcAlpha', 'OneMinusSrcAlpha'] as const;
export type BlendFactor = (typeof BLEND_FACTORS)[number];

/** A material's blending: null for none (one times the source, zero times what's there), else its two factors. */
export function blendOf(m: PicaMaterial): { src: BlendFactor; dst: BlendFactor } | null {
  const blend = m.blend || 0x01010000;
  const sf = (blend >>> 16) & 15;
  const df = (blend >>> 20) & 15;
  if (sf === 1 && df === 0) return null;
  return { src: BLEND_FACTORS[sf] ?? 'One', dst: BLEND_FACTORS[df] ?? 'Zero' };
}

/** Whether a material writes depth (its depth register's bit 12; on when it has none). */
export const writesDepth = (m: PicaMaterial) => !!(((m.depth ?? 0x1000) >>> 12) & 1);

/** The order a material's meshes draw in: depth-writing ones first, then the rest, each by the material's priority. */
export const renderOrderOf = (m: PicaMaterial) => (writesDepth(m) ? 0 : 1000) + (m.priority ?? 0);

/** A texture unit's wrap mode (0 and 1 clamp, 2 repeat, 3 mirror; repeat when it has none), as kalosScene.ts names them. */
export function wrapOf(mode: number | undefined): 'clamp' | 'repeat' | 'mirror' {
  return mode === 0 || mode === 1 ? 'clamp' : mode === 3 ? 'mirror' : 'repeat';
}

/**
 * Which faces of a material are drawn: the game's own culling (PICA: 1 culls front faces, 2 back faces), so the rooms'
 * ceilings and backdrops, which X's camera only ever sees from inside, don't cover them from above (Cyllage Gym was black,
 * Diantha's chamber white, with both sides drawn).
 */
export function sideOf(m: PicaMaterial): 'both' | 'front' | 'back' {
  return m.cull === 1 ? 'back' : m.cull === 2 ? 'front' : 'both';
}
