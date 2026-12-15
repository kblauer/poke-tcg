import { GEAR_TURN_MS, inGrass, routePath, snowPace, travelAt, type Route, type RouteSpot } from '@poke-tcg/campaign';
import { useEffect, type Dispatch, type RefObject, type SetStateAction } from 'react';
import type { Jump } from '../components/run/RouteSprites';
import { facing, key, type PlacedFigure } from '../utils/routeFigures';
import { isDsSet, STEP_MS, type Facing } from '../utils/overworld';

/**
 * How much faster than walking the player gets along a map's tile: twice as fast on a bike (Route 17, agreed with the
 * user), but on foot before a route's travel begins (travelAt: Route 110's sandy road).
 */
export const pace = (route: Route, tile: RouteSpot) => (travelAt(route, tile) === 'bike' ? 2 : 1);
/** Whether `tile` is tall grass that slows the player (GRASS_PACE): not Diamond and Pearl's short grass (the user's). */
export const slowGrass = (route: Route, tile: RouteSpot) => !isDsSet(route.sprites ?? 'frlg') && inGrass(route, tile);
/**
 * A step's pace onto `tile`: a little slower into tall grass (GRASS_PACE, agreed with the user), and from `from`, slower
 * out of Diamond's deeper and deepest snow (snowPace).
 */
export const stepPace = (route: Route, tile: RouteSpot, from?: RouteSpot) => pace(route, tile) * (slowGrass(route, tile) ? GRASS_PACE : 1) * (from ? snowPace(route, from) : 1);
/** How fast the player wades through tall grass, of his pace elsewhere: 30% slower (agreed with the user). */
export const GRASS_PACE = 0.7;

/** The longest walk between spots, in tiles; farther (or with no path), the player fades out and back in instead. */
const MAX_WALK = 65;
/** How long the player takes to fade out, or back in; and the view's glide while he's out (through a gatehouse). */
export const FADE_MS = 300;
export const THROUGH_MS = 500;

/**
 * The player on the route map (RouteView): the map he's on (its section), where he stands (or is walking through), which
 * way he's going, whether he's faded out, whether he's under a bridge (a track's: the map's overhead drawn over him only
 * then; a route's `bridges`: its `bridgeOverhead`), whether he's sliding across ice, the ledge jump he's in the middle of (`jump`) and where he last landed one
 * (`landed`, for its dust).
 */
export interface Walker {
  section: number;
  tile: RouteSpot;
  face: Facing;
  walking: boolean;
  hidden: boolean;
  under?: boolean;
  sliding?: boolean;
  jump?: Jump;
  landed?: { tile: RouteSpot; stamp: number };
  /** Passing through a link (a building's doors, a warp) or into another map, from fading out until his next step: facing as the walk has him. */
  through?: boolean;
  /** Riding a lift (the route's `lifts`): how long the ride takes, he and its platform gliding there together. */
  riding?: number;
  /** Walking: how long the step he's taking takes (stepPace's, at the walk speed). */
  stepMs?: number;
  /** Up a rope or swinging across a gap on one (a climb's: Coumarine Gym's): how long the move takes, and the swing's rise (`arc`, the scene's units). */
  climbing?: number;
  arc?: number;
}

/** How long a ledge jump takes, in steps' time: FireRed's 32 frames over its two tiles, as two steps' walk. */
export const JUMP_STEPS = 2;
/**
 * A climb's ropes (Coumarine Gym's tower, X's rails; mine, to check with the user): a rope climbed at this many steps'
 * time a tile of height (at least two steps), a swing across a gap in SWING_STEPS, rising SWING_ARC units (a tile is 18)
 * at its middle.
 */
export const CLIMB_STEPS = 0.5;
export const SWING_STEPS = 4;
export const SWING_ARC = 10;

/** One of the run's maps in order (the routes, then the gym), holding the steps from `first` up to `upto`. */
export interface MapSection {
  map: Route;
  first: number;
  upto: number;
}

/**
 * A run's maps in order (the routes, then the gym), each holding the steps from `first` up to `upto` (RouteView's,
 * KalosRouteView's). The gym's steps are the run's last ones (counted from the end, so a run made before its route had 10
 * spots still works); the last route holds every step before them.
 */
export function mapSections(routes: Route[], gym: Route | undefined, total: number): MapSection[] {
  const gymStart = gym ? total - gym.spots.length : total;
  const sections: MapSection[] = [];
  let counted = 0;
  routes.forEach((map, i) => {
    const first = Math.min(counted, gymStart);
    counted += map.spots.length;
    sections.push({ map, first, upto: i === routes.length - 1 ? gymStart : Math.min(counted, gymStart) });
  });
  if (gym) sections.push({ map: gym, first: gymStart, upto: total });
  return sections;
}

/** The section a step is on (the last one for steps past the end). */
export function sectionOf(sections: MapSection[], position: number) {
  const i = sections.findIndex((s) => position < s.upto);
  return i < 0 ? sections.length - 1 : i;
}

/** How the view moves when it moves on its own (following the player, or gliding to his new spot). */
export interface Glide {
  ms: number;
  ease: string;
}

/**
 * When the run moves on: walk to the new spot (the view following; through a gatehouse, fading out at one door and back
 * in at the other), or with no walk there, fade out and back in at it. Onto the next map (route or gym): walk to this
 * one's exit first, if it has one, then fade out and back in at the next one's door. Runs only when the step (`position`)
 * changes, reading the rest as it is then; its timers are cleared when it changes again.
 */
export function useWalk({
  position,
  sections,
  targetSection,
  targetSpot,
  walkerRef,
  setWalker,
  placedRef,
  figuresOn,
  ms,
  centreOnMap,
  setGlide,
  setOffset,
  onCrush,
  onTurn,
}: {
  position: number;
  sections: MapSection[];
  /** The section and spot of the current step. */
  targetSection: number;
  targetSpot: RouteSpot;
  /** The player as last rendered, and his state. */
  walkerRef: RefObject<Walker>;
  setWalker: Dispatch<SetStateAction<Walker>>;
  /** The figures as last drawn, for the walk to go around them. */
  placedRef: RefObject<PlacedFigure[]>;
  /** Where the figures stand on another map (section), for the walk there once he's come into it. */
  figuresOn: (section: number) => RouteSpot[];
  /** The walk's timings at the walk speed. */
  ms: { step: number; fade: number; through: number; glide: number; lift: number; liftPause: number };
  centreOnMap: (map: Route, t: RouteSpot) => { x: number; y: number };
  setGlide: Dispatch<SetStateAction<Glide | null>>;
  setOffset: Dispatch<SetStateAction<{ x: number; y: number }>>;
  /** A snowball slid into (a step's `breaks`: Snowpoint Gym's), crushed as he gets to the tile before it. */
  onCrush?: (tile: RouteSpot) => void;
  /** A button stepped onto (a step's `turns`: Sunyshore Gym's), turning the map's gears that many states over `ms`, as he gets there; he waits on it while they turn. */
  onTurn?: (turns: number, ms: number) => void;
}) {
  useEffect(() => {
    const { section, tile: from } = walkerRef.current;
    const target = sections[targetSection]!;
    const map = target.map;
    const to = targetSpot;
    if (section === targetSection && from.x === to.x && from.y === to.y) return;
    const timers: number[] = [];
    const later = (ms: number, then: () => void) => timers.push(window.setTimeout(then, ms));
    let t = 0;
    let start = from;
    /** Walks a path on a map from `begin`, step by step (through a link, fading out and in), from `t` on. */
    const walk = (on: Route, onSection: number, path: NonNullable<ReturnType<typeof routePath>>, begin: RouteSpot) => {
      path.forEach(({ tile, fade, lift, under, slide, jump, wait, breaks, turns, climb, swing }, i) => {
        // Standing a while first (a track's: Sootopolis Gym's stairs, till they appear).
        if (wait) {
          later(t, () => setWalker((w) => ({ ...w, walking: false })));
          t += wait;
        }
        const face = facing(i ? path[i - 1]!.tile : begin, tile);
        if (fade) {
          // Through a building's doors (the map's `doors`): fading out still facing up, into it, and back in facing down.
          // Through any other link (a warp panel, stairs): facing as he came onto it, from fading out to fading back in
          // (the user's: Lavaridge Gym's warps).
          later(t, () => setWalker((w) => ({ ...w, walking: false, hidden: true, through: true, ...(on.doors && { face: 'up' as const }) })));
          later(t + ms.fade, () => {
            setWalker((w) => ({ section: onSection, tile, face: on.doors ? 'down' : w.face, walking: false, hidden: true, through: true }));
            setGlide({ ms: ms.through, ease: 'ease-in-out' });
            setOffset(centreOnMap(on, tile));
          });
          later(t + ms.fade + ms.through, () => setWalker((w) => ({ ...w, hidden: false })));
          t += ms.fade * 2 + ms.through;
        } else if (lift) {
          // On a lift (Iron Island's, the user's): stopped on its platform a moment, facing as he got on, then riding it to
          // its other end, the view following (its platform drawn with him by RouteView).
          later(t, () => setWalker((w) => ({ ...w, walking: false })));
          t += ms.liftPause;
          later(t, () => {
            setWalker((w) => ({ landed: w.landed, section: onSection, tile, face: w.face, walking: false, hidden: false, riding: ms.lift }));
            setGlide({ ms: ms.lift, ease: 'linear' });
            setOffset(centreOnMap(on, tile));
          });
          later(t + ms.lift, () => setWalker((w) => ({ ...w, riding: undefined })));
          // And stopped on it a moment once it's there, before stepping off (the user's: Canalave Gym's, at Byron's).
          t += ms.lift + ms.liftPause;
        } else if (jump) {
          // Over a ledge (the user's): two tiles in one hop (FireRed's, JUMP_STEPS), walking as he goes, his shadow under him;
          // the dust where he lands.
          const jumpMs = ms.step * JUMP_STEPS;
          later(t, () => {
            setWalker((w) => ({ landed: w.landed, section: onSection, tile, face, walking: true, hidden: false, under, jump: { stamp: Date.now(), ms: jumpMs } }));
            setGlide({ ms: jumpMs, ease: 'linear' });
            setOffset(centreOnMap(on, tile));
          });
          later(t + jumpMs, () => setWalker((w) => ({ ...w, jump: undefined, landed: { tile, stamp: Date.now() } })));
          t += jumpMs;
        } else if (climb || swing) {
          // A climb's rope (Coumarine Gym's): up it, still, facing it as he came to it, at a pace by its height; or swung
          // across a gap on one, in an arc, facing the way he goes. The view follows him up.
          const before = i ? path[i - 1]!.tile : begin;
          const moveMs = ms.step * (swing ? SWING_STEPS : Math.max(2, (Math.abs((tile.h ?? 0) - (before.h ?? 0)) / 18) * CLIMB_STEPS));
          later(t, () => {
            setWalker((w) => ({ landed: w.landed, section: onSection, tile, face: swing ? face : w.face, walking: false, hidden: false, climbing: moveMs, ...(swing && { arc: SWING_ARC }) }));
            setGlide({ ms: moveMs, ease: 'linear' });
            setOffset(centreOnMap(on, tile));
          });
          later(t + moveMs, () => setWalker((w) => ({ ...w, climbing: undefined, arc: undefined })));
          t += moveMs;
        } else {
          const stepMs = ms.step / stepPace(on, tile, i ? path[i - 1]!.tile : begin);
          later(t, () => {
            // Across ice: on the move, facing the way he goes, held mid-step, legs out (his walk cycle's first frame), as in the games.
            setWalker((w) => ({ landed: w.landed, section: onSection, tile, face, walking: true, hidden: false, under, sliding: slide, stepMs }));
            setGlide({ ms: stepMs, ease: 'linear' });
            setOffset(centreOnMap(on, tile));
          });
          t += stepMs;
          if (breaks) later(t, () => onCrush?.(breaks));
          if (turns) {
            const turnMs = (turns * GEAR_TURN_MS * ms.step) / STEP_MS;
            later(t, () => {
              setWalker((w) => ({ ...w, walking: false }));
              onTurn?.(turns, turnMs);
            });
            t += turnMs;
          }
        }
      });
      later(t, () => setWalker((w) => ({ ...w, walking: false, sliding: false })));
    };
    // Into another map: walk to this one's exit (going on to the next), fade out, appear at the next one's door with the
    // view on it, fade in, then walk on from there; facing as he came onto the exit all the while, as through a link (the
    // user's: every warp as Lavaridge Gym's).
    if (section !== targetSection) {
      const leaving = sections[section]?.map;
      const exit = targetSection > section ? leaving?.exit : undefined;
      if (leaving && exit) {
        const others = new Set(placedRef.current.map((p) => key(p.tile)));
        const out = from.x === exit.x && from.y === exit.y ? [] : (routePath(leaving, from, exit, others) ?? routePath(leaving, from, exit));
        if (out && out.length <= MAX_WALK) walk(leaving, section, out, from);
      }
      const door = map.entrance ?? to;
      later(t, () => setWalker((w) => ({ ...w, walking: false, hidden: true, through: true })));
      later(t + ms.fade, () => {
        setWalker((w) => ({ section: targetSection, tile: door, face: w.face, walking: false, hidden: true, through: true }));
        setGlide(null);
        setOffset(centreOnMap(map, door));
      });
      later(t + ms.fade + 50, () => setWalker((w) => ({ ...w, hidden: false })));
      t += ms.fade * 2 + 50;
      start = door;
    }
    // Around the people there, unless one stands in a one-tile gap (a cut-tree's, a door): then past them.
    const others = new Set((section === targetSection ? placedRef.current.map((p) => p.tile) : figuresOn(targetSection)).map(key));
    // Several people at the spot standing in a line (a row, on one y, or a column, on one x): the player comes into their
    // line of sight only as he arrives, as in the games (agreed with the user): a row's by its column first, a column's by
    // its row first.
    const there = section === targetSection ? placedRef.current.filter((p) => key(p.spot) === key(to)) : [];
    const lineOfSight =
      there.length < 2 ? undefined : there.every((p) => p.tile.y === there[0]!.tile.y) ? 'row' : there.every((p) => p.tile.x === there[0]!.tile.x) ? 'column' : undefined;
    const path = start.x === to.x && start.y === to.y ? [] : (routePath(map, start, to, others, lineOfSight) ?? routePath(map, start, to, new Set(), lineOfSight));
    // A track is walked however long it is (the gym's one way through), and a gym's way across its gears.
    if (path && (path.length <= MAX_WALK || map.track || map.gears)) {
      walk(map, targetSection, path, start);
    } else {
      later(t, () => setWalker((w) => ({ ...w, walking: false, hidden: true })));
      later(t + ms.fade, () => {
        setWalker({ section: targetSection, tile: to, face: 'up', walking: false, hidden: true });
        setGlide({ ms: ms.glide, ease: 'ease-in-out' });
        setOffset(centreOnMap(map, to));
      });
      later(t + ms.fade + ms.glide, () => setWalker((w) => ({ ...w, hidden: false })));
    }
    return () => timers.forEach((t) => window.clearTimeout(t));
    // Only when the step changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [position]);
}
