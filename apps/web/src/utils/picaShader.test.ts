import { describe, expect, it } from 'vitest';
import { alphaKeep, blendOf, fragmentShader, outlineVertexShader, renderOrderOf, sideOf, skinnedVertexShader, wrapOf, writesDepth, type PicaMaterial } from './picaShader';

/** Route 7's first material (its grass), as xy_live.py writes it in map.json. */
const GRASS: PicaMaterial = {
  textures: ['projection_dummy', 'kusa01', 'kusa01_s'],
  wrap: [[2, 2], [2, 2], [2, 2]],
  alpha_test: [6, 0.0],
  blend: 16842752,
  tev: [
    [71566402, 3, 1, 0, 0],
    [268373842, 2, 8, 0, 0],
    [268373775, 0, 1, 0, 0],
    [267652895, 0, 1, 0, 0],
    [268373987, 1, 1, 0, 0],
    [268374013, 16, 1, 0, 0],
  ],
  tev_buffer: [2048, 0],
  depth: 8017,
  priority: 0,
};

/** Every bracket closed, in order. */
function balanced(code: string) {
  const open: string[] = [];
  for (const c of code) {
    if (c === '(' || c === '{') open.push(c);
    else if (c === ')' && open.pop() !== '(') return false;
    else if (c === '}' && open.pop() !== '{') return false;
  }
  return open.length === 0;
}

describe('fragmentShader', () => {
  const code = fragmentShader(GRASS);
  it('runs each combiner stage, the last one the result', () => {
    for (let i = 0; i < 6; i++) expect(code).toContain(`vec4 p${i} = vec4(clamp(`);
    expect(code).toContain('vec4 outc = p5;');
    expect(code).toContain('gl_FragColor = outc;');
  });
  it('reads only what has been set before it', () => {
    const lines = code.split('\n');
    lines.forEach((line, i) => {
      for (const [, name] of line.matchAll(/\b(p\d+|c\d+)\b/g)) {
        const defined = lines.slice(0, i + 1).some((l) => l.includes(`vec4 ${name} =`));
        expect(defined, `${name} in: ${line}`).toBe(true);
      }
    });
  });
  it('closes every bracket and writes floats as floats', () => {
    expect(balanced(code)).toBe(true);
    // No bare integer multiplier (GLSL ES has no int-float arithmetic): the scales are 1.0, 2.0 or 4.0.
    expect(code).not.toMatch(/\* \d+[,)]/);
  });
  it('keeps the buffer the stages write to', () => {
    // tev_buffer 2048 (bit 11): stage 3's colour goes into the buffer.
    expect(code).toContain('buf = vec4(p3.rgb, buf.a);');
  });
  it('multiplies the texture by the vertex colour with no combiner', () => {
    expect(fragmentShader({})).toContain('vec4 outc = tex0 * primary;');
    expect(fragmentShader({})).not.toContain('discard');
  });
});

describe('alphaKeep', () => {
  it('raises "more than 0" to a half, as the prototype', () => {
    expect(alphaKeep([6, 0])).toBe('outc.a > 0.5');
    expect(alphaKeep([7, 0.25])).toBe('outc.a >= 0.5');
    expect(alphaKeep([6, 0.75])).toBe('outc.a > 0.75');
  });
  it('keeps the other tests as they are', () => {
    expect(alphaKeep([4, 0.5])).toBe('outc.a < 0.5');
    expect(alphaKeep([1, 0])).toBe('true');
    expect(alphaKeep([0, 0])).toBe('false');
    expect(alphaKeep(null)).toBeNull();
    // A material that blends keeps the game's own test: its alpha fades it (Santalune Forest's light shafts).
    expect(alphaKeep([6, 0], true)).toBe('outc.a > 0.0');
  });
  it('discards what fails it', () => {
    expect(fragmentShader(GRASS)).toContain('if (!(outc.a > 0.5)) discard;');
  });
});

describe('blending and depth', () => {
  it('blends only off one-and-zero', () => {
    expect(blendOf(GRASS)).toBeNull();
    expect(blendOf({})).toBeNull();
    expect(blendOf({ blend: (7 << 20) | (6 << 16) })).toEqual({ src: 'SrcAlpha', dst: 'OneMinusSrcAlpha' });
    expect(blendOf({ blend: (1 << 20) | (1 << 16) })).toEqual({ src: 'One', dst: 'One' });
  });
  it('reads the depth write bit, on with no register', () => {
    expect(writesDepth(GRASS)).toBe(true);
    expect(writesDepth({})).toBe(true);
    expect(writesDepth({ depth: 0x0f51 })).toBe(false);
  });
  it('draws the see-through after the solid, each by priority', () => {
    expect(renderOrderOf(GRASS)).toBe(0);
    expect(renderOrderOf({ depth: 0, priority: 3 })).toBe(1003);
  });
  it('maps the wrap modes', () => {
    expect([0, 1, 2, 3, undefined].map(wrapOf)).toEqual(['clamp', 'clamp', 'repeat', 'mirror', 'repeat']);
  });
});

describe('sideOf', () => {
  it("draws the faces the game draws: its culling register (rooms' ceilings are culled from above)", () => {
    expect(sideOf({ cull: 0 })).toBe('both');
    expect(sideOf({})).toBe('both');
    expect(sideOf({ cull: 1 })).toBe('back');
    expect(sideOf({ cull: 2 })).toBe('front');
  });
});

describe('skinnedVertexShader', () => {
  const code = skinnedVertexShader(30);
  it('has 3 rows a bone and skins by the 4 weights', () => {
    expect(code).toContain('uniform vec4 uBones[90];');
    expect(code).toContain('for (int k = 0; k < 4; k++)');
    expect(balanced(code)).toBe(true);
  });
  it('lights the normal turned into the world, so a turned character keeps the light', () => {
    expect(code).toContain('mat3(modelMatrix) * skin(vec4(normal, 0.0))');
  });
});

describe('fragmentShader with fade', () => {
  it("makes an opaque material's alpha the opacity, and multiplies a blending one's", () => {
    const opaque = fragmentShader(GRASS, { fade: true });
    expect(opaque).toContain('uniform float uOpacity;');
    expect(opaque).toContain('gl_FragColor = vec4(outc.rgb, uOpacity);');
    expect(fragmentShader({ blend: (7 << 20) | (6 << 16) }, { fade: true })).toContain('gl_FragColor = vec4(outc.rgb, outc.a * uOpacity);');
    expect(fragmentShader(GRASS)).not.toContain('uOpacity');
  });
});

describe('fragmentShader with a toon ramp', () => {
  // Every X character's combiner (member 2's hat, as chars.json has it): stage 0 the texture times the shadow colour, its
  // alpha the secondary colour's red; stage 1 the texture and that mixed by it.
  const HAT: PicaMaterial = {
    tev: [
      [237113060, 1450496, 1, 10724287, 0],
      [267653108, 512, 4, 10724287, 0],
      [237965311, 0, 0, 0, 0],
      [268374001, 0, 1, 10724287, 0],
      [268373987, 1, 1, 0, 0],
      [268374013, 16, 1, 10724287, 0],
    ],
    tev_buffer: [2048, 4278190080],
    toon: 'Toontable.tga',
    edge: 2,
  };
  it('reads the secondary colour from the ramp at L.N, per pixel', () => {
    const code = fragmentShader(HAT, { fade: true, toon: true });
    expect(code).toContain('uniform sampler2D tToon; varying vec3 vNormal;');
    expect(code).toMatch(/vec4 second = vec4\(vec3\(texture2D\(tToon, vec2\(\(dot\(normalize\(vNormal\)/);
    expect(code).toContain('vec4 p0 = vec4(clamp((tex1.rgb * c0.rgb) * 1.0, 0.0, 1.0), clamp((second.r) * 1.0, 0.0, 1.0));');
    expect(balanced(code)).toBe(true);
  });
  it("keeps source 2 at 0 for the maps and a material with no ramp", () => {
    for (const code of [fragmentShader(HAT), fragmentShader({ ...HAT, toon: null }, { toon: true })]) {
      expect(code).not.toContain('tToon');
      expect(code).toContain('clamp((zero.r) * 1.0, 0.0, 1.0)');
    }
  });
});

describe('outlineVertexShader', () => {
  const code = outlineVertexShader(30);
  it('skins the corner and pushes it out across the screen along its shared normal', () => {
    expect(code).toContain('uniform vec4 uBones[90];');
    expect(code).toContain('skin(vec4(aOutline, 0.0))');
    expect(code).toContain('clip.xy += normalize(d) * uOutline * clip.w;');
    expect(balanced(code)).toBe(true);
  });
  it("passes the normal on for the toon ramp from the characters' vertex shader", () => {
    expect(skinnedVertexShader(30)).toContain('vNormal = n;');
  });
});
