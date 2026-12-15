// A Kalos map's live 3D scene (the user's, 2026-12-14: KalosRouteView), ported from the prototype,
// tools/routes/xy/live/index.html: X's map pieces drawn by three.js from xy_live.py's scene files (map.json, map.bin, tex/),
// each material's texture combiner a fragment shader (picaShader.ts), a perspective camera following a point on the map at
// X's own overworld pitch, X's own 3D characters standing and walking on the ground (kalosCharacter.ts: the player and
// the encounters' figures with a model) and billboard sprites (the others, the "!").
// It knows nothing of runs: KalosRouteView says where each sprite stands and what the camera follows. Loaded only with
// KalosRouteView (three.js is a chunk of its own: scripts/check-dist.mjs).
import * as THREE from 'three';
import { characterKit, type Character } from './kalosCharacter';
import { FACING_YAW, turnToward, walkFrameRate } from './kalosChars';
import type { Facing } from './overworld';
import { blendOf, fragmentShader, renderOrderOf, sideOf, VERTEX_SHADER, wrapOf, writesDepth, type PicaMaterial } from './picaShader';

/** A mesh of map.json (version 2): its material, textures and its arrays' byte offsets into map.bin. */
interface SceneMesh {
  material: number;
  textures: (string | null)[];
  vertices: number;
  indices: number;
  pos: number;
  col: number;
  lit: number;
  uv: (number | null)[];
  idx: number;
  wide: boolean;
}
interface SceneFile {
  version: number;
  tile: number;
  size: [number, number];
  materials: PicaMaterial[];
  meshes: SceneMesh[];
  /** Each tile's floor height from X's collision (xy_live.floor_heights): int16 at `offset` in map.bin, row by row, `scale` to a unit, `none` where there's no floor. */
  heights?: { offset: number; scale: number; none: number };
  /**
   * Ropes hanging in the scene (Coumarine Gym's, tools/routes/xy/kalos_gyms.py: its climbing ropes and the swinging ones
   * over its gaps), in its units: where (x, z), from `top` down to `bottom`, a wooden knob at `knob`. Drawn plainly here
   * (a stand-in for X's own rope model, a CGFX file not read yet).
   */
  ropes?: { x: number; z: number; top: number; bottom: number; knob: number }[];
}

/** A tile of the walk grid (fractions of one too), and how high (`h`, the scene's units) where that isn't the floor under it: a climb's (Coumarine Gym's rails). */
export interface Tile {
  x: number;
  y: number;
  h?: number;
}

/**
 * A sprite in the scene, in the route map's terms: an image strip of `frames` frames (showing `frame`, mirrored for
 * FireRed's facing right), `width`×`height` map pixels (16 to a tile, as RouteView draws it), its feet at the middle of
 * `tile` on the ground. A new tile is walked to over `moveMs` (0: at once); `opacity` is faded to over `fadeMs`.
 */
export interface SpriteState {
  url: string;
  frames: number;
  frame: number;
  mirror?: boolean;
  width: number;
  height: number;
  tile: Tile;
  moveMs: number;
  /** How high the move to a new tile rises at its middle (the scene's units: a swing on a rope, Coumarine Gym's); none, a straight move. */
  arc?: number;
  opacity: number;
  fadeMs: number;
  /** Map pixels from the image's bottom up to its feet (the overworld sprites' 32 have a little room under them). */
  foot?: number;
  /** Drawn over everything (the "!"): no depth test, `lift` map pixels above the feet (`anchor`'s head, below). */
  overlay?: boolean;
  lift?: number;
  /**
   * An X character (its folder: kalosCharacter.ts) drawn in the strip's place, standing or (`walking`) walking, turned
   * the way it `facing`s; the strip is drawn if it can't be loaded.
   */
  model?: string;
  facing?: Facing;
  walking?: boolean;
  /** On the water (a surfed route's '~'): standing on a raft, bobbing with it (`makeRaft`). */
  raft?: boolean;
  /** An overlay's sprite whose head its lift is from, as if it were an overworld sprite's: higher over a taller character. */
  anchor?: string;
}

/** Where a sprite is on the view, in CSS pixels from its top left corner; `scale`: CSS pixels to a map pixel there. */
export interface Projected {
  x: number;
  y: number;
  scale: number;
  opacity: number;
}

export interface KalosScene {
  /** The map's size in tiles. */
  size: [number, number];
  /** Every sprite, by key: new ones added, missing ones taken away, the others changed (walking to a new tile, fading). */
  setSprites(sprites: Map<string, SpriteState>): void;
  /** The camera's point glides to a tile over `ms` (0: at once). */
  follow(tile: Tile, ms: number, ease?: 'linear' | 'ease-in-out'): void;
  /** Dragging the view: the camera's point moved by that many CSS pixels across the screen (kept on the map). */
  panBy(dx: number, dy: number): void;
  /** The camera's zoom (1 the view's own distance; 2 twice as close, a third three times as far: the mouse wheel, the user's), kept within MIN_ZOOM–MAX_ZOOM; returns it. */
  setZoom(zoom: number): number;
  /** The camera turned about its point by a middle-button drag (the user's): across, round it; up and down, its tilt (MIN_PITCH–MAX_PITCH). */
  rotateBy(dx: number, dy: number): void;
  /** The camera back to its own turn and tilt. */
  resetRotation(): void;
  /** The sprite `key`'s point `lift` map pixels above its feet held at `y` CSS pixels down the view (null: the camera's point in the middle again). */
  setRest(rest: { key: string; lift: number; y: number } | null): void;
  /**
   * A sprite's feet (or `lift` map pixels above them) on the view, or null if it isn't there yet. `head`: the lift is from
   * the top of an overworld sprite's head, so a taller character (an X model) has it that much higher.
   */
  project(key: string, lift?: number, head?: boolean): Projected | null;
  /** Called after each frame drawn (to place what's laid over the view: bubbles, cards). */
  onFrame: (() => void) | null;
  dispose(): void;
}

/** X's own overworld camera's pitch, about (the prototype's). */
const PITCH = THREE.MathUtils.degToRad(52);
const FOV = 30;
/** How the camera's point eases. */
const EASES = { linear: (k: number) => k, 'ease-in-out': (k: number) => (k < 0.5 ? 2 * k * k : 1 - (2 - 2 * k) ** 2 / 2) };
/** The overworld sprites' feet, in map pixels above their image's bottom (the prototype's 8% of 32). */
const FOOT = 2.56;
/** The mouse wheel's zoom range (the user's, 2026-12-14): a third of the view's own scale to twice it. */
export const MIN_ZOOM = 1 / 3;
export const MAX_ZOOM = 2;
/** How far a middle-button drag tilts the camera: from low over the ground to nearly straight down. */
const MIN_PITCH = THREE.MathUtils.degToRad(20);
const MAX_PITCH = THREE.MathUtils.degToRad(80);
/** The top of an overworld sprite's head, in map pixels above its feet: what the lifts laid over the figures are measured by. */
const SPRITE_HEAD = 32 - FOOT;
/** A step's time when a walk is given none, and how fast a character turns (a quarter turn in about 100 ms, as X's). */
const STEP = 267;
const TURN_PER_MS = Math.PI / 2 / 100;
/** The raft on the water (scene units, a tile is 18; mine, to check with the user): its size, planks, bob and rock. */
const RAFT = { wide: 20, long: 24, plank: 4, thick: 1.6, bob: 0.6, bobMs: 450, tilt: THREE.MathUtils.degToRad(2.5) };
/** The raft's planks' colours (one texture each, `woodTexture`). */
const RAFT_WOODS = ['#7e5530', '#724b28', '#875c35'];

/**
 * A plank's wood (the raft's; mine): `base` with faint wavy grain along its length, a knot or two, darker edges (the board
 * lines) and, with `nails`, two nail heads over each crossbar (a third and two thirds along). Drawn on a canvas from a
 * fixed `seed`, so every raft's planks are alike.
 */
function woodTexture(base: string, seed: number, nails: boolean) {
  const w = 32, h = 192;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;
  let r = seed * 9301 + 49297;
  const rand = () => ((r = (r * 9301 + 49297) % 233280) / 233280);
  ctx.fillStyle = base;
  ctx.fillRect(0, 0, w, h);
  // Grain: thin wavy lines along the plank, some darker, some lighter.
  for (let i = 0; i < 14; i++) {
    const x0 = rand() * w, amp = 0.6 + rand() * 1.4, freq = 0.02 + rand() * 0.03, phase = rand() * 6;
    ctx.strokeStyle = rand() < 0.65 ? `rgba(40, 20, 5, ${0.12 + rand() * 0.14})` : `rgba(255, 225, 180, ${0.06 + rand() * 0.08})`;
    ctx.lineWidth = 0.6 + rand() * 0.8;
    ctx.beginPath();
    for (let y = 0; y <= h; y += 4) {
      const x = x0 + amp * Math.sin(y * freq + phase);
      if (y) ctx.lineTo(x, y);
      else ctx.moveTo(x, y);
    }
    ctx.stroke();
  }
  // A knot or two, the grain's rings round it.
  for (let k = 0, n = 1 + Math.floor(rand() * 2); k < n; k++) {
    const kx = 6 + rand() * (w - 12), ky = 20 + rand() * (h - 40);
    for (let ring = 3; ring >= 1; ring--) {
      ctx.strokeStyle = `rgba(45, 22, 6, ${0.12 + 0.08 * (3 - ring)})`;
      ctx.lineWidth = 0.8;
      ctx.beginPath();
      ctx.ellipse(kx, ky, ring * 1.4, ring * 3.2, 0, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.fillStyle = 'rgba(40, 18, 4, 0.55)';
    ctx.beginPath();
    ctx.ellipse(kx, ky, 1.1, 2.2, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  // The board lines: darker edges and ends.
  ctx.strokeStyle = 'rgba(30, 14, 3, 0.55)';
  ctx.lineWidth = 2;
  ctx.strokeRect(1, 1, w - 2, h - 2);
  // The nails over the crossbars.
  if (nails) {
    for (const ny of [h / 3, (2 * h) / 3]) {
      for (const nx of [w * 0.3, w * 0.7]) {
        ctx.fillStyle = 'rgba(55, 55, 60, 0.9)';
        ctx.beginPath();
        ctx.arc(nx, ny, 1.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = 'rgba(200, 200, 210, 0.5)';
        ctx.fillRect(nx - 0.8, ny - 0.8, 0.8, 0.8);
      }
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.NoColorSpace; // as the map's textures: drawn as written (the renderer outputs linear)
  tex.anisotropy = 4;
  return tex;
}
const SIDES = { both: THREE.DoubleSide, front: THREE.FrontSide, back: THREE.BackSide };

const images = new Map<string, Promise<HTMLImageElement>>();
/** An image, loaded once per URL (kept, as RouteView keeps its sprites). */
function loadImage(url: string) {
  let p = images.get(url);
  if (!p) {
    p = new Promise<HTMLImageElement>((resolve, reject) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = () => reject(new Error(`Couldn't load ${url}`));
      img.src = url;
    });
    p.catch(() => images.delete(url));
    images.set(url, p);
  }
  return p;
}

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
const WRAP = { clamp: THREE.ClampToEdgeWrapping, repeat: THREE.RepeatWrapping, mirror: THREE.MirroredRepeatWrapping };

/**
 * Builds a map's scene (`folder`: its map.json, map.bin and tex/, in apps/web/public) in `container`, a canvas filling it.
 * `tilePx`: about how many CSS pixels a tile is across the view's middle (the camera's distance follows the view's
 * height). Rejects when the files can't be loaded or WebGL can't be had.
 */
export async function createKalosScene(container: HTMLElement, folder: string, tilePx: number): Promise<KalosScene> {
  const [map, bin] = await Promise.all([
    fetch(`${folder}map.json`).then((r) => (r.ok ? (r.json() as Promise<SceneFile>) : Promise.reject(new Error(`Couldn't load ${folder}map.json`)))),
    fetch(`${folder}map.bin`).then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(new Error(`Couldn't load ${folder}map.bin`)))),
  ]);
  const T = map.tile;
  const names = [...new Set(map.meshes.flatMap((m) => m.textures.filter((t): t is string => !!t)))];
  const loaded = new Map(await Promise.all(names.map(async (name) => [name, await loadImage(`${folder}tex/${name}.png`)] as const)));

  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  // The combiner's colours as they are, as the software renderer writes them.
  renderer.outputColorSpace = THREE.LinearSRGBColorSpace;
  renderer.setClearColor(0x000000, 0);
  const canvas = renderer.domElement;
  canvas.style.display = 'block';
  canvas.style.width = '100%';
  canvas.style.height = '100%';
  container.appendChild(canvas);
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(FOV, 1, 5, 20000);
  const disposables: { dispose(): void }[] = [];

  // ---- Textures: one per image, shared by a texture per wrap mode (the material's own: 0/1 clamp, 2 repeat, 3 mirror). ----
  const sources = new Map<string, THREE.Source>();
  const textures = new Map<string, THREE.Texture>();
  const texture = (name: string, wrap?: [number, number]) => {
    const key = `${name}|${wrap}`;
    let t = textures.get(key);
    if (!t) {
      t = new THREE.Texture(loaded.get(name));
      const source = sources.get(name);
      if (source) t.source = source;
      else sources.set(name, t.source);
      // Row 0 is the top, v = 1 (the PICA's textures are bottom-up).
      t.flipY = true;
      t.wrapS = WRAP[wrapOf(wrap?.[0])];
      t.wrapT = WRAP[wrapOf(wrap?.[1])];
      t.anisotropy = 4;
      t.needsUpdate = true;
      textures.set(key, t);
      disposables.push(t);
    }
    return t;
  };
  const white = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1);
  white.needsUpdate = true;
  disposables.push(white);

  // ---- Materials: a shader per map.json material and textures (meshes sharing both share it). ----
  const programs = new Map<number, string>();
  const materials = new Map<string, THREE.ShaderMaterial>();
  const material = (index: number, names: (string | null)[]) => {
    const key = `${index}|${names.join('|')}`;
    let mat = materials.get(key);
    if (mat) return mat;
    const m = map.materials[index]!;
    if (!programs.has(index)) programs.set(index, fragmentShader(m));
    mat = new THREE.ShaderMaterial({
      vertexShader: VERTEX_SHADER,
      fragmentShader: programs.get(index)!,
      uniforms: Object.fromEntries([0, 1, 2].map((k) => [`t${k}`, { value: names[k] ? texture(names[k]!, m.wrap?.[k]) : white }])),
      side: SIDES[sideOf(m)],
      depthWrite: writesDepth(m),
    });
    const blend = blendOf(m);
    if (blend) Object.assign(mat, { transparent: true, blending: THREE.CustomBlending, blendSrc: BLEND[blend.src], blendDst: BLEND[blend.dst] });
    materials.set(key, mat);
    disposables.push(mat);
    return mat;
  };

  // ---- The map's meshes: each its own vertices, shared through an index list. ----
  const ground: THREE.Mesh[] = [];
  for (const mesh of map.meshes) {
    const n = mesh.vertices;
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(bin, mesh.pos, n * 3), 3));
    geo.setAttribute('aCol', new THREE.BufferAttribute(new Uint8Array(bin, mesh.col, n * 4), 4, true));
    geo.setAttribute('aLit', new THREE.BufferAttribute(new Uint8Array(bin, mesh.lit, n * 4), 4, true));
    // A unit with no texture samples the white one, so any uv does: the first the mesh has.
    const uvs = mesh.uv.map((o) => (o === null ? null : new THREE.BufferAttribute(new Float32Array(bin, o, n * 2), 2)));
    const any = uvs.find(Boolean) ?? new THREE.BufferAttribute(new Float32Array(n * 2), 2);
    uvs.forEach((u, k) => geo.setAttribute(`aUv${k}`, u ?? any));
    geo.setIndex(new THREE.BufferAttribute(mesh.wide ? new Uint32Array(bin, mesh.idx, mesh.indices) : new Uint16Array(bin, mesh.idx, mesh.indices), 1));
    disposables.push(geo);
    const m = map.materials[mesh.material]!;
    const mat = material(mesh.material, mesh.textures);
    const obj = new THREE.Mesh(geo, mat);
    obj.renderOrder = renderOrderOf(m);
    scene.add(obj);
    if (mat.depthWrite && !mat.transparent) ground.push(obj);
  }

  // ---- The ground's height under each tile's middle: a ray down onto the opaque meshes, kept. ----
  const ray = new THREE.Raycaster();
  const heights = new Map<string, number>();
  const down = new THREE.Vector3(0, -1, 0);
  // The floor the game's collision gives a tile (not a roof over it: Santalune Gym's tent), else the drawn ground's top.
  const floors = map.heights ? new Int16Array(bin, map.heights.offset, map.size[0] * map.size[1]) : null;
  const groundY = (tx: number, ty: number) => {
    const key = `${tx},${ty}`;
    let y = heights.get(key);
    const floor = floors && tx >= 0 && ty >= 0 && tx < map.size[0] && ty < map.size[1] ? floors[ty * map.size[0] + tx]! : undefined;
    if (y === undefined && floor !== undefined && floor !== map.heights!.none) {
      y = floor / map.heights!.scale;
      heights.set(key, y);
    }
    if (y === undefined) {
      ray.set(new THREE.Vector3((tx + 0.5) * T, 5000, (ty + 0.5) * T), down);
      y = ray.intersectObjects(ground, false)[0]?.point.y ?? 0;
      heights.set(key, y);
    }
    return y;
  };
  const worldAt = (t: Tile) => new THREE.Vector3((t.x + 0.5) * T, t.h ?? groundY(Math.round(t.x), Math.round(t.y)), (t.y + 0.5) * T);

  // ---- The ropes (map.json's `ropes`): a cord from each one's top to its bottom, and its knob. ----
  if (map.ropes?.length) {
    const cord = new THREE.MeshBasicMaterial({ color: 0x8a5a34 });
    const wood = new THREE.MeshBasicMaterial({ color: 0x5e3a1e });
    const knob = new THREE.CylinderGeometry(2.2, 2.2, 5, 10);
    disposables.push(cord, wood, knob);
    for (const r of map.ropes) {
      const geo = new THREE.CylinderGeometry(0.6, 0.6, r.top - r.bottom, 6);
      disposables.push(geo);
      const line = new THREE.Mesh(geo, cord);
      line.position.set(r.x, (r.top + r.bottom) / 2, r.z);
      const k = new THREE.Mesh(knob, wood);
      k.position.set(r.x, r.knob, r.z);
      scene.add(line, k);
    }
  }

  // ---- The raft (an original one, not X's: the user's, 2026-12-14): planks on two crossbars, its top at the feet. ----
  // Each plank's wood a canvas of its own (`woodTexture`): grain, a knot or two, its edges darker as board lines, and
  // nails over the crossbars; the planks a little apart, the water showing between them.
  const plank = new THREE.BoxGeometry(RAFT.plank * 0.9, RAFT.thick, RAFT.long);
  const bar = new THREE.BoxGeometry(RAFT.wide + 2, RAFT.thick * 0.8, RAFT.plank * 0.7);
  const plankWoods = RAFT_WOODS.map((colour, i) => new THREE.MeshBasicMaterial({ map: woodTexture(colour, i + 1, true) }));
  const barWood = new THREE.MeshBasicMaterial({ map: woodTexture('#4c2f18', 9, false) });
  disposables.push(plank, bar, barWood, ...plankWoods, ...plankWoods.map((m) => m.map!), barWood.map!);
  const makeRaft = () => {
    const g = new THREE.Group();
    const n = Math.round(RAFT.wide / RAFT.plank);
    for (let i = 0; i < n; i++) {
      const m = new THREE.Mesh(plank, plankWoods[(i * 2) % plankWoods.length]);
      m.position.set((i - (n - 1) / 2) * RAFT.plank, -RAFT.thick / 2, (i % 2 ? 1 : -1) * 0.6);
      g.add(m);
    }
    for (const z of [-RAFT.long / 3, RAFT.long / 3]) {
      const m = new THREE.Mesh(bar, barWood);
      m.position.set(0, -RAFT.thick * 1.3, z);
      g.add(m);
    }
    return g;
  };

  // ---- Sprites. ----

  interface Live {
    key: string;
    state: SpriteState;
    obj: THREE.Sprite;
    mat: THREE.SpriteMaterial;
    tex?: THREE.Texture;
    from: THREE.Vector3;
    to: THREE.Vector3;
    start: number;
    ms: number;
    /** The move's rise at its middle (SpriteState's `arc`). */
    arc: number;
    opacity: number;
    /** The opacity faded from, when, over how long. */
    fade: { from: number; start: number; ms: number };
    /** Its X character, once loaded (`model` the folder asked for), facing `yaw`, at `frame` of its walk. */
    char?: Character;
    model?: string;
    /** Its raft, while it's on the water. */
    raft?: THREE.Group;
    yaw: number;
    frame: number;
    walking: boolean;
  }
  const live = new Map<string, Live>();
  const chars = characterKit(loadImage);
  let dirty = true;
  /** Map pixels a sprite's head stands above an overworld sprite's (its character's head, or 0). */
  const headroom = (key: string | undefined) => {
    const c = key ? live.get(key)?.char : undefined;
    return c ? (c.head * 16) / T - SPRITE_HEAD : 0;
  };
  const now = () => performance.now();
  const frameTexture = (l: Live) => {
    const t = l.tex;
    if (!t) return;
    const { frames, frame, mirror } = l.state;
    // A hundredth of a texel in from each side, so the frame beside it never shows at the edge.
    const inset = 0.01 / (t.image as HTMLImageElement).width;
    const w = 1 / frames - 2 * inset;
    t.repeat.set(mirror ? -w : w, 1);
    t.offset.set(mirror ? (frame + 1) / frames - inset : frame / frames + inset, 0);
  };
  const shape = (l: Live) => {
    const s = l.state;
    const k = T / 16;
    // No size given: the image's own (a boss's picture), once it's here.
    const img = l.tex?.image as HTMLImageElement | undefined;
    const w = s.width || img?.width || 16;
    const h = s.height || img?.height || 32;
    l.obj.scale.set(w * k, h * k, 1);
    l.obj.center.set(0.5, s.overlay ? -((s.lift ?? 0) + headroom(s.anchor)) / h : (s.foot ?? FOOT) / h);
    l.mat.depthTest = !s.overlay;
    l.obj.renderOrder = s.overlay ? 3000 : 2000;
  };
  const attach = (l: Live, url: string) => {
    loadImage(url).then(
      (img) => {
        if (live.get(l.key) !== l || l.state.url !== url || l.char) return;
        l.tex?.dispose();
        const t = new THREE.Texture(img);
        t.magFilter = THREE.NearestFilter;
        t.minFilter = THREE.NearestFilter;
        t.generateMipmaps = false;
        t.colorSpace = THREE.NoColorSpace;
        t.needsUpdate = true;
        l.tex = t;
        l.mat.map = t;
        l.mat.needsUpdate = true;
        frameTexture(l);
        shape(l);
        l.obj.visible = true;
        dirty = true;
      },
      () => {},
    );
  };
  /** Its character drawn in its strip's place (the strip if the model can't be had), or the strip with no model. */
  const attachModel = (l: Live) => {
    const folder = l.state.model;
    l.model = folder;
    l.char?.dispose();
    l.char = undefined;
    if (!folder) return attach(l, l.state.url);
    l.obj.visible = false;
    chars.make(folder).then(
      (c) => {
        if (live.get(l.key) !== l || l.model !== folder) return c.dispose();
        l.char = c;
        l.obj.visible = false;
        l.yaw = FACING_YAW[l.state.facing ?? 'down'];
        c.group.position.copy(l.obj.position);
        c.group.rotation.y = l.yaw;
        c.setOpacity(l.opacity);
        scene.add(c.group);
        for (const o of live.values()) if (o.state.anchor === l.key) shape(o);
        dirty = true;
      },
      (e: unknown) => {
        if (live.get(l.key) !== l || l.model !== folder) return;
        console.error(e);
        attach(l, l.state.url);
      },
    );
  };
  const remove = (l: Live) => {
    if (l.raft) scene.remove(l.raft);
    scene.remove(l.obj);
    l.mat.dispose();
    l.tex?.dispose();
    l.char?.dispose();
    live.delete(l.key);
  };
  const setSprites = (sprites: Map<string, SpriteState>) => {
    const t = now();
    for (const [key, l] of live) {
      if (sprites.has(key)) continue;
      remove(l);
      dirty = true;
    }
    for (const [key, s] of sprites) {
      let l = live.get(key);
      if (!l) {
        const mat = new THREE.SpriteMaterial({ transparent: true, alphaTest: 0.01, depthWrite: true, opacity: s.opacity });
        const obj = new THREE.Sprite(mat);
        obj.visible = false;
        const at = worldAt(s.tile);
        obj.position.copy(at);
        l = { key, state: s, obj, mat, from: at.clone(), to: at.clone(), start: t, ms: 0, arc: 0, opacity: s.opacity, fade: { from: s.opacity, start: t, ms: 0 }, yaw: FACING_YAW[s.facing ?? 'down'], frame: 0, walking: false };
        live.set(key, l);
        scene.add(obj);
        shape(l);
        attachModel(l);
        raftFor(l);
        dirty = true;
        continue;
      }
      const old = l.state;
      l.state = s;
      // A new strip: drawn if there's no model, or its model couldn't be loaded.
      if (old.model !== s.model) attachModel(l);
      else if (old.url !== s.url && (!s.model || l.tex)) attach(l, s.url);
      if (old.frame !== s.frame || old.mirror !== s.mirror || old.frames !== s.frames) frameTexture(l);
      if (old.width !== s.width || old.height !== s.height || old.lift !== s.lift || old.foot !== s.foot || old.overlay !== s.overlay || old.anchor !== s.anchor) shape(l);
      if (old.tile.x !== s.tile.x || old.tile.y !== s.tile.y || old.tile.h !== s.tile.h) {
        // From where it's drawn now (a step may be half done), to the new tile over the move's time.
        l.from = l.obj.position.clone();
        l.to = worldAt(s.tile);
        l.start = t;
        l.ms = s.moveMs;
        l.arc = s.arc ?? 0;
      }
      if (old.opacity !== s.opacity) l.fade = { from: l.opacity, start: t, ms: s.fadeMs };
      raftFor(l);
      dirty = true;
    }
  };
  /** A sprite's raft put on the water or taken off it, as its state says. */
  const raftFor = (l: Live) => {
    if (!!l.state.raft === !!l.raft) return;
    if (l.raft) {
      scene.remove(l.raft);
      l.raft = undefined;
    } else {
      l.raft = makeRaft();
      scene.add(l.raft);
    }
  };
  /**
   * Moves and fades each sprite for the time `t` (`dt` since the last frame); a character turns the way it faces and plays
   * its walk while it walks (two tiles a loop, at its step's pace), else stands. Whether any is still moving, turning or fading.
   */
  const stepSprites = (t: number, dt: number) => {
    let busy = false;
    for (const l of live.values()) {
      const k = l.ms > 0 ? Math.min(1, (t - l.start) / l.ms) : 1;
      l.obj.position.lerpVectors(l.from, l.to, k);
      if (l.arc) l.obj.position.y += l.arc * Math.sin(Math.PI * k);
      if (k < 1) busy = true;
      const f = l.fade.ms > 0 ? Math.min(1, (t - l.fade.start) / l.fade.ms) : 1;
      l.opacity = l.fade.from + (l.state.opacity - l.fade.from) * f;
      l.mat.opacity = l.opacity;
      if (f < 1) busy = true;
      if (l.raft) {
        // Bobbing on the water, the figure on it with it; turned the way the figure faces.
        const bob = RAFT.bob * Math.sin(t / RAFT.bobMs);
        l.obj.position.y += bob;
        l.raft.position.copy(l.obj.position);
        l.raft.rotation.set(RAFT.tilt * Math.sin(t / RAFT.bobMs + 1), l.yaw, RAFT.tilt * Math.cos(t / (RAFT.bobMs * 1.3)));
        busy = true;
      }
      const c = l.char;
      if (!c) continue;
      c.group.position.copy(l.obj.position);
      c.setOpacity(l.opacity);
      const yaw = FACING_YAW[l.state.facing ?? 'down'];
      // Turned at once while it can't be seen.
      l.yaw = l.opacity <= 0 ? yaw : turnToward(l.yaw, yaw, TURN_PER_MS * dt);
      c.group.rotation.y = l.yaw;
      if (l.yaw !== yaw) busy = true;
      const walking = !!l.state.walking && c.frames('walk') > 0;
      if (walking) {
        l.frame += dt * walkFrameRate(c.frames('walk'), l.state.moveMs || STEP);
        c.pose('walk', l.frame);
        busy = true;
      } else if (l.walking) {
        l.frame = 0;
        c.pose('stand', 0);
      }
      l.walking = walking;
    }
    return busy;
  };

  // ---- The camera: its point on the map (gliding to where it's told), at the pitch, at a distance by the view's height. ----
  let size = { w: 1, h: 1 };
  let distance = 20 * T;
  // The view's own distance (by its height, `resize`) and the wheel's zoom on it.
  let baseDistance = distance;
  let zoom = 1;
  // The camera's turn about its point (0: looking north, as X's) and its tilt.
  let yaw = 0;
  let pitch = PITCH;
  const point = new THREE.Vector3((map.size[0] * T) / 2, 0, (map.size[1] * T) / 2);
  let glide: { from: THREE.Vector3; to: THREE.Vector3; start: number; ms: number; ease: (k: number) => number } | null = null;
  // How far the view is moved down (CSS pixels) to hold the resting sprite where it's asked (setRest).
  let shift = 0;
  let rest: { key: string; lift: number; y: number } | null = null;
  // Panned by a drag: the view stays where it was dragged (no holding the resting sprite, which would slide the camera
  // along its own up, down into the ground: a zoom) until it's next told to follow.
  let panned = false;
  const unitsPerPixel = () => (2 * distance * Math.tan(THREE.MathUtils.degToRad(FOV / 2))) / size.h;
  const keepOnMap = (v: THREE.Vector3) => {
    v.x = Math.min(map.size[0] * T, Math.max(0, v.x));
    v.z = Math.min(map.size[1] * T, Math.max(0, v.z));
    return v;
  };
  const screenUp = new THREE.Vector3();
  const placeCamera = () => {
    const across = distance * Math.cos(pitch);
    camera.position.set(point.x + across * Math.sin(yaw), point.y + distance * Math.sin(pitch), point.z + across * Math.cos(yaw));
    camera.lookAt(point.x, point.y + T, point.z);
    // Moved up (the view's content down) by `shift` pixels.
    screenUp.set(0, 1, 0).applyQuaternion(camera.quaternion);
    camera.position.addScaledVector(screenUp, shift * unitsPerPixel());
    camera.updateMatrixWorld();
  };
  const resize = () => {
    const w = Math.max(1, container.clientWidth);
    const h = Math.max(1, container.clientHeight);
    size = { w, h };
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    baseDistance = Math.min(60 * T, Math.max(10 * T, (h * T) / (2 * Math.tan(THREE.MathUtils.degToRad(FOV / 2)) * tilePx)));
    distance = baseDistance / zoom;
    placeCamera();
    dirty = true;
  };
  resize();
  const observer = new ResizeObserver(resize);
  observer.observe(container);

  const v = new THREE.Vector3();
  const project = (key: string, lift = 0, head = false): Projected | null => {
    const l = live.get(key);
    if (!l) return null;
    if (head) lift += headroom(key);
    v.copy(l.obj.position).project(camera);
    const x = ((v.x + 1) / 2) * size.w;
    const y = ((1 - v.y) / 2) * size.h;
    // CSS pixels to a map pixel there: a sixteenth of a tile, up the screen (as the sprite, a billboard, stands).
    v.copy(l.obj.position).addScaledVector(screenUp, T / 16).project(camera);
    const scale = Math.abs(y - ((1 - v.y) / 2) * size.h);
    return { x, y: y - lift * scale, scale, opacity: l.obj.visible || l.char ? l.opacity : 0 };
  };

  const handle: KalosScene = {
    size: map.size,
    setSprites,
    follow(tile, ms, ease = 'linear') {
      const to = keepOnMap(worldAt(tile));
      panned = false;
      glide = ms > 0 ? { from: point.clone(), to, start: now(), ms, ease: EASES[ease] } : null;
      if (!glide) point.copy(to);
      placeCamera();
      dirty = true;
    },
    rotateBy(dx, dy) {
      yaw -= dx * 0.008;
      pitch = Math.min(MAX_PITCH, Math.max(MIN_PITCH, pitch + dy * 0.005));
      placeCamera();
      dirty = true;
    },
    resetRotation() {
      yaw = 0;
      pitch = PITCH;
      placeCamera();
      dirty = true;
    },
    setZoom(z) {
      zoom = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, z));
      distance = baseDistance / zoom;
      placeCamera();
      dirty = true;
      return zoom;
    },
    panBy(dx, dy) {
      const u = unitsPerPixel();
      glide = null;
      panned = true;
      // Across the screen is along the ground's right as the camera's turned; up and down the screen along its forward,
      // foreshortened by the tilt.
      point.x -= dx * u * Math.cos(yaw);
      point.z += dx * u * Math.sin(yaw);
      point.z -= (dy * u * Math.cos(yaw)) / Math.sin(pitch);
      point.x -= (dy * u * Math.sin(yaw)) / Math.sin(pitch);
      // Along the ground at the height it was at (the ground under the point would bob the view over trees and cliffs).
      keepOnMap(point);
      dirty = true;
    },
    setRest(r) {
      rest = r;
      dirty = true;
    },
    project,
    onFrame: null,
    dispose() {
      cancelAnimationFrame(raf);
      observer.disconnect();
      for (const l of [...live.values()]) remove(l);
      chars.dispose();
      for (const d of disposables) d.dispose();
      renderer.dispose();
      renderer.forceContextLoss();
      canvas.remove();
    },
  };

  // ---- The loop: a frame drawn only when something has changed or is moving (the browser stops it in a hidden tab). ----
  let last = now();
  let raf = requestAnimationFrame(function tick(t) {
    raf = requestAnimationFrame(tick);
    const dt = Math.min(100, t - last);
    last = t;
    let busy = stepSprites(t, dt);
    if (glide) {
      const k = Math.min(1, (t - glide.start) / glide.ms);
      point.lerpVectors(glide.from, glide.to, glide.ease(k));
      if (k >= 1) glide = null;
      busy = true;
    }
    placeCamera();
    // Held where it's asked by moving the view, eased (and back to the middle without).
    const at = !panned && rest && project(rest.key, rest.lift);
    const goal = panned ? shift : at ? Math.max(-size.h / 2, Math.min(size.h / 2, shift + rest!.y - at.y)) : 0;
    if (Math.abs(goal - shift) > 0.5) {
      shift = Math.abs(goal - shift) < 1 ? goal : shift + (goal - shift) * Math.min(1, dt / 150);
      placeCamera();
      busy = true;
    }
    if (!busy && !dirty) return;
    dirty = false;
    renderer.render(scene, camera);
    handle.onFrame?.();
  });
  return handle;
}
