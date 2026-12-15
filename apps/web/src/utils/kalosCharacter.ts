// X's 3D characters drawn by three.js in a Kalos map's scene (kalosScene.ts; the prototype tools/routes/xy/live/chars.html
// ported): a model's files (chars.json, chars.bin, tex/: tools/routes/xy/kalos_chars.py) fetched once per page, its
// geometry and textures made once per scene and shared by every figure of that model, each figure its own materials (its
// bones' uniforms: its motion's frame) skinned in the vertex shader (picaShader.ts' skinnedVertexShader), each material's
// texture combiner its fragment shader (lit and shaded by its toon ramp), each outlined mesh drawn again as its outline
// (outlineVertexShader). Loaded only with the scene (three.js stays in KalosRouteView's chunk).
import * as THREE from 'three';
import { poseInto } from './kalosChars';
import { blendOf, fragmentShader, OUTLINE_FRAGMENT, OUTLINE_PX, outlineVertexShader, renderOrderOf, sideOf, skinnedVertexShader, wrapOf, writesDepth, type PicaMaterial } from './picaShader';

interface CharMesh {
  material: number;
  textures: (string | null)[];
  vertices: number;
  indices: number;
  pos: number;
  normal: number;
  col: number;
  bone: number;
  weight: number;
  uv: number[];
  idx: number;
}
interface CharMaterial extends PicaMaterial {
  colors?: Partial<Record<'emission' | 'ambient' | 'diffuse', number[]>>;
}
/** A motion's baked skin matrices: frames + 1 of the bones' 3x4 matrices at `at` in chars.bin, played at `fps`. */
interface CharMotionFile {
  frames: number;
  fps: number;
  at: number;
}
/** chars.json: the bones the skin matrices are for (a count), the materials and meshes, the motions, the head (model units). */
interface CharFile {
  name: string;
  bones: number;
  materials: CharMaterial[];
  meshes: CharMesh[];
  animations: Partial<Record<CharMotion, CharMotionFile>>;
  head: [number, number, number] | null;
  bounds: [[number, number, number], [number, number, number]];
  /** The materials' toon ramps by name: 256 values (255ths) from L.N = -1 to 1. */
  luts?: Record<string, number[]>;
}

export type CharMotion = 'stand' | 'walk';

/** A character in the scene: its group (stand it, turn it), its head, its motions' frames, and its pose and fading. */
export interface Character {
  group: THREE.Group;
  /** Model units (the map's) from its feet up to the top of its head. */
  head: number;
  /** How many frames a motion loops over (0: a still pose), at 30 a second. */
  frames(motion: CharMotion): number;
  /** The pose at a frame of a motion (fractional, wrapping). */
  pose(motion: CharMotion, frame: number): void;
  setOpacity(opacity: number): void;
  dispose(): void;
}

const files = new Map<string, Promise<{ file: CharFile; bin: ArrayBuffer }>>();
/** A model's files, fetched once per page (a failed fetch is tried again next time). */
function fetchChar(folder: string) {
  let p = files.get(folder);
  if (!p) {
    const get = (name: string) => fetch(`${folder}${name}`).then((r) => (r.ok ? r : Promise.reject(new Error(`Couldn't load ${folder}${name}`))));
    p = Promise.all([get('chars.json').then((r) => r.json() as Promise<CharFile>), get('chars.bin').then((r) => r.arrayBuffer())]).then(([file, bin]) => ({ file, bin }));
    p.catch(() => files.delete(folder));
    files.set(folder, p);
  }
  return p;
}

const WRAP = { clamp: THREE.ClampToEdgeWrapping, repeat: THREE.RepeatWrapping, mirror: THREE.MirroredRepeatWrapping };
const SIDES = { both: THREE.DoubleSide, front: THREE.FrontSide, back: THREE.BackSide };
const BLEND: Record<string, THREE.BlendingDstFactor> = {
  Zero: THREE.ZeroFactor,
  One: THREE.OneFactor,
  SrcColor: THREE.SrcColorFactor,
  OneMinusSrcColor: THREE.OneMinusSrcColorFactor,
  DstColor: THREE.DstColorFactor,
  OneMinusDstColor: THREE.OneMinusDstColorFactor,
  SrcAlpha: THREE.SrcAlphaFactor,
  OneMinusSrcAlpha: THREE.OneMinusSrcAlphaFactor,
};
/** Drawn after the map's see-through meshes (renderOrderOf's 1000s) while faded. */
const FADED_ORDER = 2500;

/** What a scene keeps of a model: its geometries, textures and motions, shared by its figures. */
interface Model {
  file: CharFile;
  geometries: THREE.BufferGeometry[];
  /** Each mesh's outline geometry (its own with `aOutline`), null for a mesh with none. */
  outlines: (THREE.BufferGeometry | null)[];
  luts: Record<string, THREE.DataTexture>;
  textures: (THREE.Texture | null)[][];
  motions: Partial<Record<CharMotion, Float32Array>>;
  head: number;
}

/**
 * A scene's characters: `make(folder)` a new figure of a model (its geometry and textures made once and kept until
 * `dispose`). `image` loads a texture's picture (the scene's, kept per URL).
 */
export function characterKit(image: (url: string) => Promise<HTMLImageElement>) {
  const models = new Map<string, Promise<Model>>();
  const disposables: { dispose(): void }[] = [];
  const white = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1);
  white.needsUpdate = true;
  disposables.push(white);

  const model = (folder: string) => {
    let p = models.get(folder);
    if (!p) {
      p = (async () => {
        const { file, bin } = await fetchChar(folder);
        const names = [...new Set(file.meshes.flatMap((m) => m.textures.filter((t): t is string => !!t)))];
        const pictures = new Map(await Promise.all(names.map(async (n) => [n, await image(`${folder}tex/${n}.png`)] as const)));
        const sources = new Map<string, THREE.Source>();
        const texture = (name: string, wrap?: [number, number]) => {
          const t = new THREE.Texture(pictures.get(name));
          const source = sources.get(name);
          if (source) t.source = source;
          else sources.set(name, t.source);
          // Row 0 is the top, v = 1 (the PICA's textures are bottom-up).
          t.flipY = true;
          t.wrapS = WRAP[wrapOf(wrap?.[0])];
          t.wrapT = WRAP[wrapOf(wrap?.[1])];
          t.needsUpdate = true;
          disposables.push(t);
          return t;
        };
        const geometries = file.meshes.map((mesh) => {
          const n = mesh.vertices;
          const geo = new THREE.BufferGeometry();
          geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(bin, mesh.pos, n * 3), 3));
          geo.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(bin, mesh.normal, n * 3), 3));
          geo.setAttribute('aCol', new THREE.BufferAttribute(new Uint8Array(bin, mesh.col, n * 4), 4, true));
          geo.setAttribute('aBone', new THREE.BufferAttribute(new Uint8Array(bin, mesh.bone, n * 4), 4, false));
          geo.setAttribute('aWeight', new THREE.BufferAttribute(new Uint8Array(bin, mesh.weight, n * 4), 4, true));
          mesh.uv.forEach((o, k) => geo.setAttribute(`aUv${k}`, new THREE.BufferAttribute(new Float32Array(bin, o, n * 2), 2)));
          geo.setIndex(new THREE.BufferAttribute(new Uint16Array(bin, mesh.idx, mesh.indices), 1));
          disposables.push(geo);
          return geo;
        });
        const textures = file.meshes.map((mesh) => [0, 1, 2].map((k) => (mesh.textures[k] ? texture(mesh.textures[k]!, file.materials[mesh.material]!.wrap?.[k]) : null)));
        const luts = Object.fromEntries(
          Object.entries(file.luts ?? {}).map(([name, values]) => {
            const t = new THREE.DataTexture(new Uint8Array(values.flatMap((v) => [v, 0, 0, 255])), values.length, 1);
            Object.assign(t, { magFilter: THREE.LinearFilter, minFilter: THREE.LinearFilter, needsUpdate: true });
            disposables.push(t);
            return [name, t];
          }),
        );
        // The outline's push: each place's normals summed over every mesh of the model (where the parts meet too).
        const at = (p: Float32Array, i: number) => `${p[3 * i]!.toFixed(3)},${p[3 * i + 1]!.toFixed(3)},${p[3 * i + 2]!.toFixed(3)}`;
        const smooth = new Map<string, [number, number, number]>();
        for (const geo of geometries) {
          const p = geo.getAttribute('position').array as Float32Array;
          const n = geo.getAttribute('normal').array as Float32Array;
          for (let i = 0; i < p.length / 3; i++) {
            const sum = smooth.get(at(p, i)) ?? [0, 0, 0];
            for (let k = 0; k < 3; k++) sum[k]! += n[3 * i + k]!;
            smooth.set(at(p, i), sum);
          }
        }
        const outlines = file.meshes.map((mesh, i) => {
          const def = file.materials[mesh.material]!;
          if (!def.edge || blendOf(def)) return null;
          const geo = geometries[i]!.clone();
          const p = geo.getAttribute('position').array as Float32Array;
          geo.setAttribute('aOutline', new THREE.BufferAttribute(Float32Array.from({ length: p.length }, (_, j) => smooth.get(at(p, Math.floor(j / 3)))![j % 3]!), 3));
          disposables.push(geo);
          return geo;
        });
        const motions: Model['motions'] = {};
        for (const [name, a] of Object.entries(file.animations) as [CharMotion, CharMotionFile][]) motions[name] = new Float32Array(bin, a.at, (a.frames + 1) * file.bones * 12);
        return { file, geometries, outlines, luts, textures, motions, head: file.head?.[1] ?? file.bounds[1][1] };
      })();
      p.catch(() => models.delete(folder));
      models.set(folder, p);
    }
    return p;
  };

  /** A new figure of a model, in its standing pose. */
  const make = async (folder: string): Promise<Character> => {
    const m = await model(folder);
    const { file } = m;
    const bones = new Float32Array(file.bones * 12);
    const group = new THREE.Group();
    const opacity = { value: 1 };
    // One outline material for the figure's meshes: its width in clip space set from the drawing buffer as it's drawn.
    const width = new THREE.Vector2();
    const drawing = new THREE.Vector2();
    const outline = new THREE.ShaderMaterial({
      vertexShader: outlineVertexShader(file.bones),
      fragmentShader: OUTLINE_FRAGMENT,
      uniforms: { uBones: { value: bones }, uOutline: { value: width }, uOpacity: opacity },
      side: THREE.BackSide,
    });
    const lines = m.outlines.flatMap((geo) => {
      if (!geo) return [];
      const line = new THREE.Mesh(geo, outline);
      line.frustumCulled = false;
      line.onBeforeRender = (renderer) => {
        renderer.getDrawingBufferSize(drawing);
        width.set((2 * OUTLINE_PX * renderer.getPixelRatio()) / drawing.x, (2 * OUTLINE_PX * renderer.getPixelRatio()) / drawing.y);
      };
      group.add(line);
      return [line];
    });
    const materials = file.meshes.map((mesh, i) => {
      const def = file.materials[mesh.material]!;
      const colour = (k: 'emission' | 'ambient' | 'diffuse', d: number) => new THREE.Vector3(...((def.colors?.[k] ?? [d, d, d]).slice(0, 3) as [number, number, number]));
      const mat = new THREE.ShaderMaterial({
        vertexShader: skinnedVertexShader(file.bones),
        fragmentShader: fragmentShader(def, { fade: true, toon: !!(def.toon && m.luts[def.toon]) }),
        uniforms: {
          ...Object.fromEntries([0, 1, 2].map((k) => [`t${k}`, { value: m.textures[i]![k] ?? white }])),
          tToon: { value: (def.toon && m.luts[def.toon]) || white },
          uBones: { value: bones },
          uOpacity: opacity,
          uEmission: { value: colour('emission', 0) },
          uAmbient: { value: colour('ambient', 1) },
          uDiffuse: { value: colour('diffuse', 1) },
        },
        side: SIDES[sideOf(def)],
        depthWrite: writesDepth(def),
      });
      const blend = blendOf(def);
      if (blend) Object.assign(mat, { transparent: true, blending: THREE.CustomBlending, blendSrc: BLEND[blend.src], blendDst: BLEND[blend.dst] });
      const obj = new THREE.Mesh(m.geometries[i], mat);
      // The bind pose's bounds don't follow the skinning.
      obj.frustumCulled = false;
      obj.renderOrder = renderOrderOf(def);
      group.add(obj);
      // Its depth drawn first while it's faded (no colour), so only its nearest surface shows through, not its insides.
      const depth = new THREE.Mesh(m.geometries[i], new THREE.ShaderMaterial({ vertexShader: mat.vertexShader, fragmentShader: mat.fragmentShader, uniforms: mat.uniforms, side: mat.side, colorWrite: false, transparent: true }));
      depth.frustumCulled = false;
      depth.renderOrder = FADED_ORDER - 1;
      depth.visible = false;
      group.add(depth);
      return { mat, obj, depth, def, blends: !!blend };
    });
    const frames = (motion: CharMotion) => file.animations[motion]?.frames ?? 0;
    const pose = (motion: CharMotion, frame: number) => {
      const mats = m.motions[motion] ?? m.motions.stand;
      if (mats) poseInto(mats, file.bones, file.animations[motion] ? frames(motion) : 0, frame, bones);
    };
    pose('stand', 0);
    return {
      group,
      head: m.head,
      frames,
      pose,
      setOpacity(o) {
        group.visible = o > 0;
        opacity.value = o;
        const faded = o < 1;
        // The outline faded with it, drawn after its depth (only round its edge, not over its inside) and before it.
        if (outline.transparent !== faded) {
          outline.transparent = faded;
          outline.needsUpdate = true;
          for (const line of lines) line.renderOrder = faded ? FADED_ORDER - 0.5 : 0;
        }
        for (const { mat, obj, depth, def, blends } of materials) {
          if (blends) continue;
          depth.visible = faded;
          // Faded: blended by its alpha (the fragment shader's uOpacity), after the map; whole again: as the game draws it.
          if (mat.transparent !== faded) {
            // (Its blending is three's normal one, used only while it's transparent.)
            Object.assign(mat, { transparent: faded, depthWrite: faded || writesDepth(def), needsUpdate: true });
            obj.renderOrder = faded ? FADED_ORDER + (def.priority ?? 0) : renderOrderOf(def);
          }
        }
      },
      dispose() {
        outline.dispose();
        for (const { mat, depth } of materials) {
          mat.dispose();
          (depth.material as THREE.Material).dispose();
        }
        group.removeFromParent();
      },
    };
  };

  return {
    make,
    dispose() {
      for (const d of disposables) d.dispose();
      models.clear();
    },
  };
}
