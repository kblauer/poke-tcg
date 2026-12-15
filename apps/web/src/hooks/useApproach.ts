import { isBattleKind, onPath, onWater, routePath, type Route, type RouteSpot } from '@poke-tcg/campaign';
import { useEffect, useRef, useState, type RefObject } from 'react';
import { isItemBall, type Facing } from '../utils/overworld';
import { encounterFigure, facing, key, setOf, type PlacedFigure } from '../utils/routeFigures';
import type { RunViewData } from './useRun';

/** A non-battle encounter's NPC walking up to the player once chosen: the step it's for, where it is, which way it's going. */
export interface Approach {
  position: number;
  tile: RouteSpot;
  face: Facing;
  walking: boolean;
}

/**
 * A non-battle encounter chosen (RouteView's, KalosRouteView's): its NPC (an item ball aside) walks from where it stood to
 * the free tile beside the player it reaches soonest, then faces him; from the moment it's clicked (`spotted`), or once
 * the encounter is under way (a reload, say). Battles have their "!" instead. `choosingRef`: the figures as last drawn
 * while choosing, to know where the chosen one stood. Returns the NPC on its way (or there) and the option chosen.
 */
export function useApproach({
  view,
  spotted,
  position,
  spot,
  shown,
  choosingRef,
  stepMs,
}: {
  view: RunViewData;
  spotted?: { option: number | null } | null;
  position: number;
  spot: RouteSpot;
  shown: Route;
  choosingRef: RefObject<PlacedFigure[]>;
  stepMs: number;
}) {
  const [approach, setApproach] = useState<Approach | null>(null);
  // The walk's timers.
  const approachTimers = useRef<number[]>([]);
  const chosenOption = view.phase === 'map' ? (spotted?.option ?? undefined) : view.phase === 'encounter' ? view.steps[position]?.chosen : undefined;
  useEffect(() => {
    if (chosenOption === undefined || approach?.position === position) return;
    const option = view.steps[position]?.options[chosenOption];
    if (!option || isBattleKind(option.kind)) return;
    const e = view.encounter;
    if (view.phase === 'encounter' && (!e || e.kind === 'reward' || isItemBall(encounterFigure(view, setOf(shown))?.sprite))) return;
    // A Mystery waits until it's revealed (once under way) to show who walks up; a Lucky Find's ₱ stay on the ground.
    if (view.phase === 'map' && option.kind === 'event' && (!option.event || option.event.id === 'luckyFind')) return;
    const from = choosingRef.current.find((p) => p.spot === spot && !p.faded && p.figure.option === chosenOption)?.tile;
    if (!from) return;
    const others = new Set(choosingRef.current.filter((p) => p.tile !== from).map((p) => key(p.tile)));
    const walks = ([[0, -1], [1, 0], [0, 1], [-1, 0]] as const)
      .map(([dx, dy]) => ({ x: spot.x + dx, y: spot.y + dy }))
      .filter((t) => onPath(shown, t) && !onWater(shown, t) && !others.has(key(t)))
      .map((t) => (t.x === from.x && t.y === from.y ? [] : routePath(shown, from, t, others)))
      .filter((w): w is NonNullable<typeof w> => w !== null)
      .sort((a, b) => a.length - b.length);
    const walk = walks[0];
    setApproach({ position, tile: from, face: facing(from, spot), walking: false });
    // No walking through a gatehouse, or into water (the NPC can't swim: it stays on land).
    if (!walk?.length || walk.some((s) => s.fade || s.lift || onWater(shown, s.tile))) return;
    // Kept until the step changes, not when the encounter comes in mid-walk.
    approachTimers.current = walk.map(({ tile }, i) =>
      window.setTimeout(() => setApproach({ position, tile, face: facing(i ? walk[i - 1]!.tile : from, tile), walking: true }), i * stepMs),
    );
    const last = walk.at(-1)!.tile;
    approachTimers.current.push(window.setTimeout(() => setApproach({ position, tile: last, face: facing(last, spot), walking: false }), walk.length * stepMs));
    // When an option is chosen, or the encounter comes in (or the step changes).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [chosenOption, view.phase, position]);
  useEffect(
    () => () => {
      approachTimers.current.forEach((t) => window.clearTimeout(t));
      approachTimers.current = [];
    },
    [position],
  );
  return { approach, chosenOption };
}
