import { applyWeaknessResistance, attackDamage, attackEffect, inPlayDef, typesOf, usableAttacks, weaknessLabel, type CardInstance, type CardLibrary, type DamageRange, type GameAction, type InPlayPokemon } from '@poke-tcg/game-engine';
import { useEffect, useRef, useState } from 'react';
import type { AttackControl } from '../hooks/useAttack';
import { ATTACK_BUTTON } from '../utils/styles';
import { EnergyIcon } from './EnergyIcon';

/** How long a press on an attack (a click held, or a finger) must last to show its text instead of using it. */
const HOLD_MS = 400;
/** Moving further than this (px) while pressing isn't a hold. */
const SLOP = 8;

/** A change to the damage, signed: +10, −20. */
const signed = (n: number) => (n < 0 ? `−${-n}` : `+${n}`);
/** The least and most a card or effect changes the damage: +10, or a range (+0 to +40). */
const change = (min: number, max: number) => (min === max ? signed(min) : `${signed(min)} to ${signed(max)}`);

/**
 * Attack buttons for the player's active Pokémon. Attacks it can't use (energy, Special
 * Conditions, card text) are disabled, with the reason as a tooltip. On the player's turn each attack shows what it
 * would do to the Defending Pokémon now (`damage`, from the view: the attack played out on a copy of the game, so its
 * own effect, Weakness and Resistance, PlusPower, Defender and effects in play all count, and an attack that would be
 * stopped shows 0; one number, or a range when coin flips or choices decide it), and its tooltip lists only what
 * changes it from the printed damage, and by how much (the view's `steps`). Otherwise plain damage is shown after
 * Weakness and Resistance (in the tooltip), and variable damage ("10+", "50-") as printed. No card's name before an
 * attack (the user's, 2026-11-28: a LV.X's previous level's, Recall's, Psymimic's were "Dusknoir: Damage Even"): pressing
 * and holding one (a click held, or a long press on a phone) shows its cost, damage, text and card instead, the release
 * not using it, so the attacks of the cards underneath are easy to remember.
 */
export function AttackList({
  pokemon,
  defender,
  cards,
  canAttack,
  pending,
  attack,
  damage: preview = [],
  recall = false,
  bench = [],
  oppBench = [],
  stadium = null,
  discard = [],
}: {
  pokemon: InPlayPokemon;
  /** The opponent's active Pokémon, if any. */
  defender: InPlayPokemon | null;
  cards: CardLibrary;
  /** It's the player's turn, attacking is allowed this turn and no move is in flight. */
  canAttack: boolean;
  pending: GameAction | null;
  attack: AttackControl;
  /** What each attack would do now (PlayerView.attackDamage). */
  damage?: (DamageRange | null)[];
  /** Recall was played: the attacks of the cards it evolved from are listed after its own, with their card's name. */
  recall?: boolean;
  /** The player's Bench, for Psylink's copies of its Psychic Pokémon's attacks (listed last, with their names). */
  bench?: (InPlayPokemon | null)[];
  /** The opponent's Bench, for Psymimic's copies of their Pokémon's attacks (listed after its own, with their names). */
  oppBench?: (InPlayPokemon | null)[];
  /** The Stadium in play, for its attack (Rocket's Tricky Gym), listed last with its name. */
  stadium?: CardInstance | null;
  /** The player's discard pile, for Shadow Hunt's attacks of its Basic Pokémon (listed last, with their names). */
  discard?: CardInstance[];
}) {
  // A Transformed Ditto has the Defending Pokémon's attacks.
  const def = inPlayDef(cards, pokemon);
  const defenderDef = defender && inPlayDef(cards, defender);
  // The attack held down (its text shown), the press's timer and start, and whether this press became a hold (its click swallowed).
  const [held, setHeld] = useState<number | null>(null);
  const timer = useRef<number | undefined>(undefined);
  const start = useRef<{ x: number; y: number } | null>(null);
  const wasHeld = useRef(false);
  useEffect(() => {
    const release = () => {
      window.clearTimeout(timer.current);
      start.current = null;
      setHeld(null);
    };
    window.addEventListener('pointerup', release);
    window.addEventListener('pointercancel', release);
    return () => {
      window.clearTimeout(timer.current);
      window.removeEventListener('pointerup', release);
      window.removeEventListener('pointercancel', release);
    };
  }, []);
  const press = (i: number) => ({
    onPointerDown(e: React.PointerEvent) {
      if (e.button !== 0) return;
      // Its own press: not the card's under the panel (a long press there opens the CardInspector).
      e.stopPropagation();
      wasHeld.current = false;
      start.current = { x: e.clientX, y: e.clientY };
      window.clearTimeout(timer.current);
      timer.current = window.setTimeout(() => {
        wasHeld.current = true;
        setHeld(i);
      }, HOLD_MS);
    },
    onPointerMove(e: React.PointerEvent) {
      if (start.current && Math.hypot(e.clientX - start.current.x, e.clientY - start.current.y) > SLOP) {
        window.clearTimeout(timer.current);
        start.current = null;
      }
    },
    // A phone's long press opens no menu of its own.
    onContextMenu: (e: React.MouseEvent) => e.preventDefault(),
  });
  return (
    <div className="flex flex-col gap-1">
      {usableAttacks(pokemon, cards, { recall, bench, defender, oppBench, stadium, discard }).map(({ attack: a, source, from }, i) => {
        const error = attack.error(i);
        const usable = canAttack && error === null;
        // Variable damage ("30+", "10×", "?") depends on the card text, so it's shown as printed.
        const fixed = !a.damageText || /^\d+$/.test(a.damageText);
        // Off the player's turn: Weakness, then Resistance, worked out here.
        const weak = fixed && defenderDef ? applyWeaknessResistance(a.damage, typesOf(def), defenderDef, defender.effects, { resistance: false }) : a.damage;
        const damage = fixed && defenderDef ? attackDamage(a, def, defenderDef, defender) : a.damage;
        const unimplemented = a.text && !attackEffect(source, a.name);
        // What it would do now, worked out by the engine (only its own attacks, on its turn, when it can use them).
        const now = from ? undefined : (preview[i] ?? undefined);
        const shown = now ? (now.min === now.max ? String(now.min) : `${now.min}–${now.max}`) : fixed ? String(damage) : (a.damageText ?? String(a.damage));
        // What changes the damage, and by how much.
        const steps = now
          ? now.steps.map((step) => `${step.label}: ${change(step.min, step.max)}`)
          : [weak !== a.damage && `Weakness (${weaknessLabel(defenderDef?.weakness)}): ${signed(weak - a.damage)}`, damage !== weak && `Resistance: ${signed(damage - weak)}`];
        // More than printed in yellow, less in grey; a range of variable damage in pale yellow.
        const total = now ? (now.min === now.max ? now.min : null) : fixed ? damage : null;
        const tone = total === null ? (now ? 'font-semibold text-yellow-200' : '') : total > a.damage ? 'font-bold text-yellow-300' : total < a.damage ? 'text-slate-300' : '';
        const active = (pending?.type === 'ATTACK' && pending.attackIndex === i) || attack.choosingIndex === i;
        const text = attackEffect(source, a.name)?.text ?? a.text;
        return (
          <div key={`${from ?? ''}:${a.name}`} className="relative">
            {/* Not `disabled` (a disabled button gets no presses, so an unusable attack's text couldn't be held up): aria-disabled, its click ignored. */}
            <button
              type="button"
              aria-disabled={!usable}
              title={held === i ? undefined : [error, ...steps, unimplemented && '(Card text not implemented yet.)'].filter(Boolean).join('\n') || undefined}
              {...press(i)}
              onClick={() => {
                if (wasHeld.current) return void (wasHeld.current = false);
                if (usable) attack.start(i);
              }}
              className={`${ATTACK_BUTTON} w-full select-none [-webkit-touch-callout:none] aria-disabled:opacity-40 aria-disabled:hover:bg-red-800/95 aria-disabled:active:scale-100 ${active ? 'animate-pulse ring-2 ring-yellow-300' : ''}`}
            >
              {a.name} (<span className={tone}>{shown}</span>){unimplemented && ' *'}
            </button>
            {held === i && (
              <div role="tooltip" className="pointer-events-none absolute bottom-full left-0 z-50 mb-1 w-64 max-w-[80vw] space-y-1 rounded-lg bg-slate-800 p-2 text-xs shadow-lg shadow-black/50 ring-1 ring-slate-600">
                <div className="flex items-center gap-1 font-semibold">
                  {a.cost.map((type, k) => (
                    <EnergyIcon key={k} type={type} />
                  ))}
                  <span className="ml-1">{a.name}</span>
                  <span className="ml-auto">{a.damageText ?? (a.damage || '')}</span>
                </div>
                {from && <p className="text-yellow-200">From {from}</p>}
                {text && <p className="whitespace-pre-line text-slate-300">{text}</p>}
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}
