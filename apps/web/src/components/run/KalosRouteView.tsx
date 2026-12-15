import ChevronRightIcon from '@mui/icons-material/ChevronRight';
import LockIcon from '@mui/icons-material/Lock';
import LockOpenIcon from '@mui/icons-material/LockOpen';
import MyLocationIcon from '@mui/icons-material/MyLocation';
import { flowAt, isBattleKind, onWater, travelAt, type Route, type RouteSpot } from '@poke-tcg/campaign';
import type { PlayerGender } from '@poke-tcg/shared';
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent, type ReactNode } from 'react';
import { useApproach } from '../../hooks/useApproach';
import { useIsPhone } from '../../hooks/useIsPhone';
import { loadHeight, ZOOM } from '../../hooks/usePan';
import type { RunViewData } from '../../hooks/useRun';
import { FADE_MS, GRASS_PACE, mapSections, pace, sectionOf, slowGrass, stepPace, THROUGH_MS, useWalk, type Glide, type Walker } from '../../hooks/useWalk';
import { DEBUG_BUILD, useDebugEnabled } from '../../utils/debug';
import { kalosFigureModel, kalosPlayerModel } from '../../utils/kalosChars';
import { createKalosScene, MAX_ZOOM, MIN_ZOOM, type KalosScene, type SpriteState } from '../../utils/kalosScene';
import { MAP_CARD, MAP_CARD_PHONE, MAP_CARD_SKIP } from '../../utils/layout';
import { BOSS_MAP_SPRITES, bobFrame, bobs, BOB_MS, isItemBall, mirrored, playerSprite, spriteHeight, spriteWidth, standFrame, STEP_MS, stripFrames, WALK_FRAME_MS, walkFrame, waterSprite, type Facing } from '../../utils/overworld';
import { facing, key, layOutCards, placeFigures, setOf, type CardLayout, type PlacedFigure, type RouteFigure } from '../../utils/routeFigures';
import { MAP_BUTTON } from '../../utils/styles';
import { SpeechBubble } from './RouteSprites';
import { CHOOSE_ZOOM, loadLocked, loadSpeed, PHONE_CHOOSE_ZOOM, saveLocked, saveSpeed, SPEEDS, STEADY_SHARE } from './RouteView';

/** The sprites' keys in the scene: the player's and the "!" over a spotted trainer (the figures' are RouteView's keys). */
const YOU = 'you';
const EXCLAIM = '!';
/** Map pixels above the player's feet his middle is (where the cards are laid out from, as RouteView's tile middle). */
const MIDDLE = 6;
/** Touch (the user's, 2026-12-14): a second tap within this many ms puts the view back, over this long; a twist's radians a pixel of a drag (kalosScene's rotateBy, 0.008 a pixel). */
const DOUBLE_TAP_MS = 300;
const TAP_RESET_MS = 300;
const TWIST_PER_PX = 0.008;

/** A figure's key: RouteView's (its spot, option and title), so a step's change keeps every figure where it is. */
const figureKey = (p: PlacedFigure) => `${key(p.spot)}|${p.figure.option ?? ''}|${p.figure.title}`;

/** Mounts useWalk (the walk to each step's spot) only once the first map is drawn, so the walk in from the entrance is seen. */
function Walk(props: Parameters<typeof useWalk>[0]) {
  useWalk(props);
  return null;
}

/** The "!" opening over three frames (RouteSprites' Exclamation's), from when it's shown (`key` changes). */
function useExclaimFrame(on: string | undefined) {
  const [frame, setFrame] = useState(0);
  useEffect(() => {
    setFrame(0);
    if (!on) return;
    const timers = [window.setTimeout(() => setFrame(1), 70), window.setTimeout(() => setFrame(2), 140)];
    return () => timers.forEach((t) => window.clearTimeout(t));
  }, [on]);
  return frame;
}

/** A figure's sprite in the scene: a boss's own picture (its size its own), or an overworld sprite's strip. */
function figureSprite(figure: RouteFigure, tile: RouteSpot, face: Facing, wet: boolean, walkTick: number | undefined): Pick<SpriteState, 'url' | 'frames' | 'frame' | 'mirror' | 'width' | 'height'> {
  const mapSprite = figure.boss && BOSS_MAP_SPRITES[figure.boss];
  if (figure.boss && !mapSprite) return { url: `/trainers/${figure.boss}.png`, frames: 1, frame: 0, width: 0, height: 0 };
  const name = mapSprite || (wet && figure.sprite && waterSprite(figure.sprite)) || figure.sprite || 'boy';
  return { url: `/overworld/${name}.png`, frames: stripFrames(name), frame: walkTick !== undefined ? walkFrame(name, face, walkTick) : standFrame(name, face), mirror: mirrored(name, face), width: spriteWidth(name), height: spriteHeight(name) };
}

/**
 * A run's route map drawn as a live 3D scene (a Kalos route's `scene`: kalosScene.ts, three.js; the user's, 2026-12-14),
 * in place of RouteView's pixel map, with RouteView's props and behaviour: the player walks tile by tile to each step's
 * spot (useWalk, the same walk and timings), fading out and in where there's no path and between routes; each step's
 * figures stand where placeFigures puts them (billboard sprites of the same strips), passed ones faded; a spotted trainer
 * gets the "!" and the player turns to them; a chosen non-battle encounter's NPC walks up (useApproach); the encounters'
 * cards are laid out round their figures (layOutCards, on the figures' places on the screen), the view held so they fit.
 * The camera, in perspective at X's pitch, follows the player (useWalk's view moves); dragging pans it across the map, and
 * it glides back to him when he next walks, or with Centre on you. The bubbles and cards are page elements placed over
 * the scene each frame it's drawn. Loaded lazily (Home), with three.js; a browser without WebGL never gets here (the icon
 * map instead), and one whose scene fails to load is sent there too (`onFail`).
 */
export function KalosRouteView({
  routes,
  gym,
  view,
  spotted,
  gender = 'male',
  optionCard,
  overlay,
  corners,
  fill = false,
  onFail,
}: {
  routes: Route[];
  gym?: Route;
  view: RunViewData;
  spotted?: { option: number | null } | null;
  gender?: PlayerGender;
  optionCard?: (option: number) => ReactNode;
  overlay?: ReactNode;
  corners?: { topLeft?: ReactNode; bottomLeft?: ReactNode; bottomRight?: ReactNode };
  fill?: boolean;
  /** The scene couldn't be drawn (its files, or WebGL): the run screen shows the icon map instead. */
  onFail?: () => void;
}) {
  const box = useRef<HTMLDivElement>(null);
  const canvasBox = useRef<HTMLDivElement>(null);
  const debug = useDebugEnabled();
  const phone = useIsPhone();
  const [locked, setLocked] = useState(loadLocked);
  const panLocked = phone && locked;
  const [speed, setSpeed] = useState(loadSpeed);
  const ms = { step: STEP_MS / speed, frame: WALK_FRAME_MS / speed, fade: FADE_MS / speed, through: THROUGH_MS / speed, glide: 700 / speed, lift: 0, liftPause: 0 };

  const position = view.position;
  const total = view.steps.length;
  const sections = mapSections(routes, gym, total);
  const targetSection = sectionOf(sections, position);
  const target = sections[targetSection]!;
  const targetSpot = target.map.spots[Math.min(position - target.first, target.map.spots.length - 1)]!;

  // The player (Walker), as RouteView's: at the run's start at the map's entrance, walking in.
  const [walker, setWalker] = useState<Walker>({
    section: targetSection,
    tile: position === 0 && view.phase === 'map' && view.steps[0]?.chosen === undefined && target.map.entrance ? target.map.entrance : targetSpot,
    face: flowAt(target.map, Math.min(position - target.first, target.map.spots.length - 1)),
    walking: false,
    hidden: false,
  });
  const walkerRef = useRef(walker);
  walkerRef.current = walker;
  const current = sections[walker.section] ?? target;
  const shown = current.map;
  const index = Math.min(Math.max(0, position - current.first), shown.spots.length - 1);
  const spot = shown === target.map ? targetSpot : shown.spots[index]!;

  // ---- The scene of the map he's on (a new one as he fades into another route). ----
  const sceneRef = useRef<KalosScene | null>(null);
  const [scene, setScene] = useState<KalosScene | null>(null);
  // The mouse wheel's zoom (1 the view's own scale), remembered (`poke-tcg.kalos-zoom`).
  const zoomRef = useRef(loadZoom());
  // Bumped when the camera turns or zooms: the cards are laid out again on where the figures are now (a pan moves them all
  // alike, so the cards, held to the player, stay beside theirs).
  const [, setCameraMoves] = useState(0);
  const cameraMoved = () => setCameraMoves((n) => n + 1);
  const [started, setStarted] = useState(false);
  const [failed, setFailed] = useState(false);
  // Where the camera is told to look (useWalk's view moves: a tile), and how it gets there; `panned`: dragged away since.
  const goal = useRef<RouteSpot>(walker.tile);
  const glideRef = useRef<Glide | null>(null);
  const panned = useRef(false);
  // About how many pixels a tile is across the view's middle: RouteView's steady zoom (the cards' 70%), or its 2× without cards.
  const tilePx = 16 * (optionCard ? (phone ? PHONE_CHOOSE_ZOOM : CHOOSE_ZOOM) * STEADY_SHARE : ZOOM);
  const folder = shown.scene;
  useEffect(() => {
    const el = canvasBox.current;
    if (!el || !folder) return;
    let live = true;
    let made: KalosScene | null = null;
    createKalosScene(el, folder, tilePx).then(
      (s) => {
        if (!live) return s.dispose();
        made = s;
        sceneRef.current = s;
        s.setZoom(zoomRef.current);
        s.follow(goal.current, 0);
        setScene(s);
        setStarted(true);
      },
      (e: unknown) => {
        if (!live) return;
        console.error(e);
        setFailed(true);
        onFail?.();
      },
    );
    return () => {
      live = false;
      made?.dispose();
      if (sceneRef.current === made) sceneRef.current = null;
      setScene(null);
    };
    // A new scene for a new map (or a new size of tile: a phone turned).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [folder, tilePx]);
  // The mouse wheel zooms the view (the user's, 2026-12-14: a third of its own scale to twice it) rather than scrolling
  // the page; not over the cards and buttons, nor with a phone's map locked.
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const wheel = (e: WheelEvent) => {
      if (panLocked || (e.target as HTMLElement).closest('[data-no-pan]')) return;
      e.preventDefault();
      const s = sceneRef.current;
      if (!s) return;
      // A notch is about 100 pixels (Firefox counts lines: about 33 pixels each), about 16% nearer or farther.
      const px = e.deltaY * (e.deltaMode === 1 ? 33 : e.deltaMode === 2 ? 400 : 1);
      zoomRef.current = s.setZoom(zoomRef.current * Math.pow(1.0015, -px));
      saveZoom(zoomRef.current);
      cameraMoved();
    };
    el.addEventListener('wheel', wheel, { passive: false });
    return () => el.removeEventListener('wheel', wheel);
  }, [panLocked]);
  // useWalk's view moves, as usePan's offset and glide: the camera told where to look, gliding there (back from where it
  // was dragged, over a glide's time rather than a step's).
  const setGlide = (g: Glide | null | ((g: Glide | null) => Glide | null)) => void (glideRef.current = typeof g === 'function' ? g(glideRef.current) : g);
  const setOffset = (o: RouteSpot | ((o: RouteSpot) => RouteSpot)) => {
    const t = typeof o === 'function' ? o(goal.current) : o;
    goal.current = t;
    const g = glideRef.current;
    if (panned.current && g) {
      panned.current = false;
      sceneRef.current?.follow(t, Math.max(g.ms, ms.glide), 'ease-in-out');
    } else sceneRef.current?.follow(t, g?.ms ?? 0, (g?.ease as 'linear' | 'ease-in-out' | undefined) ?? 'linear');
  };
  // (Up a climb, the height there too: the camera follows him up the tower.)
  const centreOnMap = (_map: Route, t: RouteSpot) => ({ x: t.x, y: t.y, ...(t.h !== undefined && { h: t.h }) });

  // ---- RouteView's walk, figures and facing. ----
  const placedRef = useRef<PlacedFigure[]>([]);
  const choosingRef = useRef<PlacedFigure[]>([]);
  const { approach, chosenOption } = useApproach({ view, spotted, position, spot, shown, choosingRef, stepMs: ms.step });
  const movedRef = useRef(new Map<number, RouteSpot>());
  const [tick, setTick] = useState(0);
  const anyWalking = walker.walking || !!approach?.walking;
  const [bobbing, setBobbing] = useState(false);
  const playerName = playerSprite(setOf(shown), travelAt(shown, walker.tile), onWater(shown, walker.tile), gender);
  const stillBob = bobs(playerName) && !walker.walking;
  useEffect(() => {
    if (!stillBob) return;
    const timer = window.setInterval(() => setBobbing((b) => !b), BOB_MS);
    return () => window.clearInterval(timer);
  }, [stillBob]);
  const wading = walker.walking && slowGrass(shown, walker.tile);
  const stepMs = walker.walking ? (walker.stepMs ?? ms.step / stepPace(shown, walker.tile)) : 0;
  useEffect(() => {
    if (!anyWalking) return;
    const frameMs = walker.walking && walker.stepMs ? (ms.frame * walker.stepMs) / ms.step : ms.frame / (pace(shown, walker.tile) * (wading ? GRASS_PACE : 1));
    const timer = window.setInterval(() => setTick((t) => t + 1), frameMs);
    return () => window.clearInterval(timer);
    // As RouteView's.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [anyWalking, shown, wading, walker.tile, walker.stepMs]);
  const figuresOn = (s: number) => placeFigures(sections[s]!.map, view, sections[s]!.first, sections[s]!.upto, movedRef.current).map((p) => p.tile);

  if (approach) movedRef.current.set(approach.position, approach.tile);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const placed = useMemo(() => placeFigures(shown, view, current.first, current.upto, movedRef.current), [shown, view, current.first, current.upto, approach]);
  placedRef.current = placed;
  if (view.phase === 'map') choosingRef.current = placed;
  const approaching = approach && approach.position === position && view.phase !== 'won' && view.phase !== 'lost' ? approach : null;
  const isApproaching = (p: PlacedFigure) => !!approaching && p.spot === spot && !p.faded && (view.phase === 'encounter' || p.figure.option === chosenOption);
  const mine = placed.filter((p) => p.spot === spot && !p.faded);
  const atSpot = walker.section === targetSection && walker.tile.x === targetSpot.x && walker.tile.y === targetSpot.y && !walker.walking && !walker.hidden;
  const choosing = !!optionCard && view.phase === 'map' && !spotted;
  const carded = choosing ? mine.filter((p) => p.figure.option !== undefined) : [];
  const uncarded = choosing ? (view.steps[position]?.options ?? []).map((_, i) => i).filter((i) => !carded.some((p) => p.figure.option === i)) : [];
  // The cards showing once he's there and the scene is drawn; the figures' bubbles hidden meanwhile (the card shows the same icon).
  const cardsShown = atSpot && !!scene && (carded.length > 0 || uncarded.length > 0);
  const figureOf = (p: PlacedFigure) => (cardsShown && carded.includes(p) ? { ...p.figure, bubble: undefined } : p.figure);
  const spottedFigure = spotted ? mine.find((p) => !p.figure.bubble && (view.phase === 'encounter' ? true : p.figure.option === spotted.option)) : undefined;
  const redFace: Facing = walker.walking || walker.through
    ? walker.face
    : spottedFigure
      ? facing(walker.tile, spottedFigure.tile)
      : approaching
        ? facing(walker.tile, approaching.tile)
        : mine.length === 1
          ? facing(walker.tile, mine[0]!.tile)
          : flowAt(shown, index);
  const exclaimFrame = useExclaimFrame(spottedFigure && figureKey(spottedFigure));

  // ---- The sprites, handed to the scene after every render (it changes only what's changed). ----
  const sprites = new Map<string, SpriteState>();
  for (const p of placed) {
    const a = isApproaching(p) ? approaching! : null;
    const tile = a ? a.tile : p.tile;
    const face = a ? a.face : facing(p.tile, p.spot);
    const model = kalosFigureModel(p.figure) ?? undefined;
    sprites.set(figureKey(p), { ...figureSprite(p.figure, tile, face, onWater(shown, tile), a?.walking ? tick : undefined), model, facing: face, walking: !!a?.walking, tile, moveMs: a?.walking ? ms.step : 0, opacity: p.faded ? 0.5 : 1, fadeMs: ms.fade });
  }
  sprites.set(YOU, {
    url: `/overworld/${playerName}.png`,
    frames: stripFrames(playerName),
    frame: walker.walking ? walkFrame(playerName, redFace, walker.sliding ? 0 : tick) : stillBob && bobbing ? bobFrame(playerName, redFace) : standFrame(playerName, redFace),
    mirror: mirrored(playerName, redFace),
    width: spriteWidth(playerName),
    height: spriteHeight(playerName),
    model: kalosPlayerModel(gender),
    facing: redFace,
    // On the water he stands on his raft as it glides, rather than running (the user's).
    walking: walker.walking && !walker.sliding && !onWater(shown, walker.tile),
    tile: walker.tile,
    raft: onWater(shown, walker.tile),
    moveMs: walker.climbing ?? walker.riding ?? walker.jump?.ms ?? stepMs,
    arc: walker.arc,
    opacity: walker.hidden ? 0 : 1,
    fadeMs: ms.fade,
  });
  // Just over the trainer's head, as RouteSprites' Exclamation (higher over an X character's: `anchor`).
  if (spottedFigure) sprites.set(EXCLAIM, { url: '/overworld/exclamation.png', frames: 3, frame: exclaimFrame, width: 16, height: 16, tile: spottedFigure.tile, moveMs: 0, opacity: 1, fadeMs: 0, overlay: true, lift: 26, anchor: figureKey(spottedFigure) });
  useLayoutEffect(() => {
    scene?.setSprites(sprites);
  });

  // ---- The view's size, and the bottom corners' height for the cards below the player to stay clear of (RouteView's). ----
  const [size, setSize] = useState({ w: 0, h: 0 });
  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    const measure = () => setSize({ w: el.clientWidth, h: el.clientHeight });
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);
  const bottomRight = useRef<HTMLDivElement>(null);
  const bottomLeft = useRef<HTMLDivElement>(null);
  const [cornersHeight, setCornersHeight] = useState(0);
  const cornered = !!corners;
  useEffect(() => {
    const els = [bottomRight.current, bottomLeft.current?.querySelector<HTMLElement>('[data-corner]')].filter((e): e is HTMLElement => !!e);
    if (!els.length) return;
    const measure = () => setCornersHeight(Math.max(...els.map((e) => e.offsetHeight)));
    measure();
    const observer = new ResizeObserver(measure);
    els.forEach((e) => observer.observe(e));
    return () => observer.disconnect();
  }, [cornered]);

  // ---- The cards laid out (layOutCards) on where the figures are on the screen, in RouteView's map pixels at the scale
  // there, the player held where they fit (the scene's rest). Worked out once the sprites are in the scene. ----
  const [layout, setLayout] = useState<CardLayout | null>(null);
  const card = phone ? MAP_CARD_PHONE : MAP_CARD;
  useLayoutEffect(() => {
    const you = cardsShown ? scene?.project(YOU, MIDDLE) : null;
    if (!you || !size.w) {
      if (layout) setLayout(null);
      return;
    }
    const s = you.scale;
    const figures = carded.flatMap((p) => {
      const at = scene!.project(figureKey(p), MIDDLE);
      if (!at) return [];
      const kind = view.steps[position]?.options[p.figure.option!]?.kind;
      const h = card.h + (DEBUG_BUILD && debug && kind && isBattleKind(kind) ? MAP_CARD_SKIP : 0);
      // (Rounded, so a frame's float noise never lays them out again.)
      return [{ option: p.figure.option!, dx: Math.round((at.x - you.x) / (0.16 * s)) / 100, dy: Math.round((at.y - you.y) / (0.16 * s)) / 100, drop: 0, h }];
    });
    const z = Math.round(s * 100) / 100;
    const next = layOutCards(figures, uncarded, { zoom: z, minZoom: z, card, view: size, top: 8, bottom: cornersHeight + 16, gap: 4, redDrop: 0 });
    if (JSON.stringify(next) !== JSON.stringify(layout)) setLayout(next);
  });
  useEffect(() => {
    scene?.setRest(cardsShown && layout ? { key: YOU, lift: MIDDLE, y: layout.restY } : null);
  }, [scene, cardsShown, layout]);

  // ---- What's laid over the scene (bubbles, the cards), placed after each frame it draws. ----
  const labels = useRef(new Map<string, { el: HTMLElement; sprite: string; lift: number; head: boolean }>());
  /** `head`: `lift` from the top of the sprite's head (higher over an X character), not its feet. */
  const label = (id: string, sprite: string, lift: number, head = false) => (el: HTMLElement | null) => {
    if (el) labels.current.set(id, { el, sprite, lift, head });
    else labels.current.delete(id);
  };
  useEffect(() => {
    if (!scene) return;
    scene.onFrame = () => {
      for (const { el, sprite, lift, head } of labels.current.values()) {
        const at = scene.project(sprite, lift, head);
        if (!at || at.opacity <= 0) {
          el.style.visibility = 'hidden';
          continue;
        }
        el.style.visibility = 'visible';
        el.style.transform = `translate(${at.x}px, ${at.y}px)`;
        el.style.opacity = String(at.opacity);
        el.style.setProperty('--s', String(at.scale));
      }
    };
    return () => {
      scene.onFrame = null;
    };
  }, [scene]);

  // ---- Dragging pans the camera (not on a phone's locked map); a middle-button drag turns and tilts it round its point
  // instead, and a middle click without one puts it back (the user's, 2026-12-14). On a touch screen (the user's,
  // 2026-12-14): one finger pans, two pinch to zoom, twist to turn and drag together to turn and tilt, and a double tap
  // of one finger puts the view back (its turn and tilt, and on the player). ----
  const drag = useRef<{ x: number; y: number; rotate: boolean; moved: number } | null>(null);
  const touches = useRef(new Map<number, { x: number; y: number }>());
  const pair = useRef<{ x: number; y: number; dist: number; angle: number } | null>(null);
  const lastTap = useRef<{ x: number; y: number; at: number } | null>(null);
  const pairOf = () => {
    const [a, b] = [...touches.current.values()];
    return { x: (a!.x + b!.x) / 2, y: (a!.y + b!.y) / 2, dist: Math.max(1, Math.hypot(b!.x - a!.x, b!.y - a!.y)), angle: Math.atan2(b!.y - a!.y, b!.x - a!.x) };
  };
  const resetView = () => {
    const s = sceneRef.current;
    if (!s) return;
    s.resetRotation();
    panned.current = false;
    s.follow(goal.current, TAP_RESET_MS);
    cameraMoved();
  };
  const onPointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (panLocked || (e.target as HTMLElement).closest('button, [data-no-pan]')) return;
    if (e.button !== 0 && e.button !== 1) return;
    // (The middle button's own scrolling mode off.)
    if (e.button === 1) e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    if (e.pointerType === 'touch') {
      touches.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (touches.current.size === 2) {
        // A second finger: the pan stops, the pair turns, tilts and zooms.
        drag.current = null;
        pair.current = pairOf();
        return;
      }
      if (touches.current.size > 2) return;
    }
    drag.current = { x: e.clientX, y: e.clientY, rotate: e.button === 1, moved: 0 };
  };
  const onPointerMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (e.pointerType === 'touch' && touches.current.has(e.pointerId)) {
      touches.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
      const before = pair.current;
      if (before && touches.current.size >= 2) {
        const now = pairOf();
        const s = sceneRef.current;
        if (s) {
          zoomRef.current = s.setZoom(zoomRef.current * (now.dist / before.dist));
          saveZoom(zoomRef.current);
          // The twist turns it (as the fingers turn), the pair's drag turns and tilts it as a middle-button drag does.
          let twist = now.angle - before.angle;
          if (twist > Math.PI) twist -= 2 * Math.PI;
          if (twist < -Math.PI) twist += 2 * Math.PI;
          s.rotateBy(now.x - before.x - twist / TWIST_PER_PX, now.y - before.y);
          cameraMoved();
        }
        pair.current = now;
        return;
      }
    }
    const d = drag.current;
    if (!d) return;
    const dx = e.clientX - d.x;
    const dy = e.clientY - d.y;
    if (d.rotate) {
      sceneRef.current?.rotateBy(dx, dy);
      cameraMoved();
    } else {
      sceneRef.current?.panBy(dx, dy);
      panned.current = true;
    }
    drag.current = { ...d, x: e.clientX, y: e.clientY, moved: d.moved + Math.abs(dx) + Math.abs(dy) };
  };
  /** Every drag and touch dropped (the map locked mid-drag). */
  const stopDrags = () => {
    drag.current = null;
    pair.current = null;
    touches.current.clear();
  };
  const endDrag = (e: ReactPointerEvent<HTMLDivElement>) => {
    const d = drag.current;
    if (d?.rotate && d.moved < 4) {
      sceneRef.current?.resetRotation();
      cameraMoved();
    }
    if (e.pointerType === 'touch') {
      const wasPair = touches.current.size >= 2 || !!pair.current;
      touches.current.delete(e.pointerId);
      if (touches.current.size < 2) pair.current = null;
      // A one-finger tap (not the end of a pinch), a second within DOUBLE_TAP_MS near the first: the view put back.
      if (!wasPair && d && d.moved < 8 && e.type === 'pointerup') {
        const t = lastTap.current;
        const now = performance.now();
        if (t && now - t.at < DOUBLE_TAP_MS && Math.hypot(e.clientX - t.x, e.clientY - t.y) < 30) {
          lastTap.current = null;
          resetView();
        } else lastTap.current = { x: e.clientX, y: e.clientY, at: now };
      }
      // A finger left after a pinch doesn't pan until it's lifted and put down again.
      drag.current = null;
      return;
    }
    drag.current = null;
  };

  const atGym = !!gym && target.map === gym;
  const [height] = useState(loadHeight);
  return (
    <figure className={`mx-auto w-full ${fill ? 'flex min-h-0 flex-1 flex-col gap-1' : 'space-y-1'}`}>
      {started && <Walk position={position} sections={sections} targetSection={targetSection} targetSpot={targetSpot} walkerRef={walkerRef} setWalker={setWalker} placedRef={placedRef} figuresOn={figuresOn} ms={ms} centreOnMap={centreOnMap} setGlide={setGlide} setOffset={setOffset} />}
      <div
        ref={box}
        className={`relative isolate overflow-hidden rounded-lg bg-slate-950 ring-1 ring-slate-600 ${fill ? 'min-h-50 flex-1' : ''} ${panLocked ? 'touch-pan-y' : 'cursor-grab touch-none active:cursor-grabbing'}`}
        style={fill ? undefined : { height }}
        aria-label={panLocked ? `${shown.name}. The map is locked.` : `${shown.name}. Drag to look around, middle-drag or two fingers to turn the view, pinch or the wheel to zoom.`}
        onPointerDown={onPointerDown}
        onMouseDown={(e) => e.button === 1 && e.preventDefault()}
        onPointerMove={onPointerMove}
        onPointerUp={endDrag}
        onPointerCancel={endDrag}
      >
        <div ref={canvasBox} className="absolute inset-0" />
        {!scene && <p className="absolute inset-0 flex items-center justify-center text-sm text-slate-400">{failed ? 'This map couldn’t be drawn.' : 'Loading the map…'}</p>}
        {/* The figures' speech bubbles, at their heads (or below their feet: a figure below the player's spot), at the scene's scale there. */}
        {placed.map((p) => {
          const f = figureOf(p);
          if (!f.bubble) return null;
          const below = p.tile.y > p.spot.y;
          const id = figureKey(p);
          return (
            <div key={`bubble${id}`} ref={label(`bubble${id}`, id, below ? -2 : isItemBall(f.sprite) ? 12 : 28, !below)} className="pointer-events-none invisible absolute left-0 top-0 z-[900] h-0 w-0">
              <div className={`absolute left-0 ${below ? 'top-0 origin-top-left' : 'bottom-0 origin-bottom-left'}`} style={{ transform: 'scale(var(--s, 2)) translateX(-50%)' }}>
                <SpeechBubble kind={f.bubble} below={below} />
              </div>
            </div>
          );
        })}
        {/* The step's encounters as cards beside their figures (layOutCards), from the player's middle. */}
        {cardsShown && layout && (
          <div ref={label('cards', YOU, MIDDLE)} data-no-pan className="invisible absolute left-0 top-0 z-[950] h-0 w-0 cursor-auto">
            {layout.cards.map((c) => (
              <div key={`card${c.option}`} className="absolute animate-[idle-fade-in_200ms_ease-out]" style={{ left: c.x, top: c.y }}>
                {optionCard?.(c.option)}
              </div>
            ))}
            {layout.others && (
              <div className="absolute flex animate-[idle-fade-in_200ms_ease-out] flex-col gap-1" style={{ left: layout.others.x, top: layout.others.y }}>
                {uncarded.map((i) => (
                  <div key={i}>{optionCard?.(i)}</div>
                ))}
              </div>
            )}
          </div>
        )}
        {overlay && (
          <div data-no-pan className="absolute inset-x-2 bottom-2 z-[999] max-h-[70%] cursor-auto overflow-y-auto rounded-lg shadow-xl shadow-black/60 animate-[idle-fade-in_200ms_ease-out]">
            {overlay}
          </div>
        )}
        {corners?.topLeft && (
          <div data-no-pan className="absolute left-2 top-2 z-[1000] max-w-sm cursor-auto">
            {corners.topLeft}
          </div>
        )}
        {corners?.bottomLeft && (
          <div ref={bottomLeft} data-no-pan className="pointer-events-none absolute inset-2 z-[1000] cursor-auto">
            {corners.bottomLeft}
          </div>
        )}
        {corners?.bottomRight && (
          <div ref={bottomRight} data-no-pan className="absolute bottom-2 right-2 z-[1000] cursor-auto">
            {corners.bottomRight}
          </div>
        )}
        <div className="absolute right-2 top-2 z-[1000] flex flex-col gap-1">
          <button
            className={MAP_BUTTON}
            onClick={() => {
              panned.current = false;
              sceneRef.current?.follow(walkerRef.current.tile, 700, 'ease-in-out');
            }}
            aria-label="Centre on you"
            title="Centre on you"
          >
            <MyLocationIcon sx={{ fontSize: 16 }} />
          </button>
          <button
            className={MAP_BUTTON}
            onClick={() => {
              const next = SPEEDS[(SPEEDS.indexOf(speed as (typeof SPEEDS)[number]) + 1) % SPEEDS.length]!;
              setSpeed(next);
              saveSpeed(next);
            }}
            aria-label={`Walk speed ${speed}×`}
            title={`Walk speed ${speed}× (click to change)`}
          >
            <span className="flex items-center">
              {Array.from({ length: speed }, (_, i) => (
                <ChevronRightIcon key={i} sx={{ fontSize: 16, mx: speed > 1 ? '-4.5px' : 0 }} />
              ))}
            </span>
          </button>
          {phone && (
            <button
              className={`${MAP_BUTTON} ${locked ? 'ring-yellow-300' : ''}`}
              onClick={() => {
                setLocked(!locked);
                saveLocked(!locked);
                stopDrags();
              }}
              aria-pressed={locked}
              aria-label={locked ? 'Unlock the map' : 'Lock the map'}
              title={locked ? 'Map locked: tap to drag it around again' : 'Lock the map, so a swipe over it scrolls the page'}
            >
              {locked ? <LockIcon sx={{ fontSize: 16 }} /> : <LockOpenIcon sx={{ fontSize: 16 }} />}
            </button>
          )}
        </div>
      </div>
      <figcaption className="text-center text-xs text-slate-400">
        {!atGym && target.map.spots.length > 1 && `encounter ${Math.min(position - target.first, target.map.spots.length - 1) + 1} of ${target.map.spots.length} · `}step {Math.min(position + 1, total)} of {total} · {panLocked ? 'map locked' : 'drag to look around'}
      </figcaption>
    </figure>
  );
}

const ZOOM_KEY = 'poke-tcg.kalos-zoom';
/** The view's remembered wheel zoom (1 without one, or without storage). */
function loadZoom(): number {
  try {
    const z = Number(localStorage.getItem(ZOOM_KEY));
    return z >= MIN_ZOOM && z <= MAX_ZOOM ? z : 1;
  } catch {
    return 1;
  }
}
function saveZoom(z: number) {
  try {
    localStorage.setItem(ZOOM_KEY, String(Math.round(z * 1000) / 1000));
  } catch {
    // (no storage: the zoom isn't remembered)
  }
}
