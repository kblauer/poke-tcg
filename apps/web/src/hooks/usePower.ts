import {
  activeStadium, inPlayDef,
  nextPowerChoice,
  ownTargets,
  pokemonAt,
  pokemonPower,
  powerError,
  usedPower,
  type GameAction,
  type PlayerView,
  type PowerChoices,
  type PowerSituation,
  type Target,
  viewCounts,
} from '@poke-tcg/game-engine';
import { useEffect, useState } from 'react';
import { isMyTurn } from '../utils/turn';
import { useEscape } from './useEscape';

/**
 * Using Pokémon Powers: lists the powers of the player's Pokémon in play, and runs one by asking
 * its questions one at a time (like useAttack). The active's power is a button under its attacks;
 * a benched Pokémon's is used by clicking the Pokémon, then its Activate button. Esc cancels.
 */
export function usePower({ view, send, busy }: { view: PlayerView; send: (a: GameAction) => void; busy: boolean }) {
  const [using, setUsing] = useState<{ source: Target; choices: PowerChoices } | null>(null);
  /** Benched Pokémon clicked to show its Activate button. */
  const [selected, setSelected] = useState<number | null>(null);
  const situation = (source: Target): PowerSituation => ({ me: view.self, opp: view.opponent, counts: viewCounts(view), source, cards: view.cards, turn: view.turn, stadium: activeStadium(view)?.card ?? null, stadiumCard: view.stadium?.card ?? null });

  const cancel = () => {
    setUsing(null);
    setSelected(null);
  };
  useEffect(cancel, [view.version]);
  useEscape(cancel);

  function proceed(source: Target, choices: PowerChoices) {
    if (nextPowerChoice(situation(source), choices)) return setUsing({ source, choices });
    setUsing(null);
    send({ type: 'USE_POWER', source, choices });
  }

  /** Powers that are used (not ones that only react, like Strikes Back), with why each is unusable now. */
  const powers = ownTargets(view.self).flatMap((source) => {
    const pokemon = pokemonAt(view.self, source)!;
    const def = inPlayDef(view.cards, pokemon);
    // A Pokémon LV.X's previous level's power too (usedPower: Dusknoir LV.X on Stormfront Dusknoir, Shadow Command; the user's, 2026-11-28).
    const power = usedPower(pokemon, view.cards);
    if (!power || !pokemonPower(pokemon)?.use) return [];
    const error = !isMyTurn(view) ? "It's not your turn" : powerError(situation(source));
    return [{ source, pokemon: def.name, name: power.name, text: power.text, error }];
  });

  const spec = using ? nextPowerChoice(situation(using.source), using.choices) : null;

  return {
    powers,
    /** The power whose questions are being asked. */
    usingSource: spec ? using!.source : null,
    spec,
    start: (source: Target) => {
      if (busy) return;
      setSelected(null);
      proceed(source, {});
    },
    /** The benched Pokémon whose Activate button is shown. */
    selected,
    /** Shows (or, clicked again, hides) the Activate button of a benched Pokémon with a power. */
    select: (slot: number) => setSelected((s) => (s === slot ? null : slot)),
    answer: (value: PowerChoices[keyof PowerChoices]) => {
      if (using && spec) proceed(using.source, { ...using.choices, [spec.field]: value });
    },
    cancel,
  };
}

export type PowerControl = ReturnType<typeof usePower>;
