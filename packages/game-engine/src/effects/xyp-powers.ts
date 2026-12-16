// XY Black Star Promos (xyp) Abilities, by card id. Every Ability is a kind of its own (agreed: ABILITY). The ones the later
// sets printed again play as theirs: Raging Roar (Fates Collide's Tyranitar), Metal Links (Furious Fists' Bronzong), Nervous
// Seed (BREAKpoint's Trevenant); Immunity is BREAKpoint Raticate's Antibodies (`noConditions`), Ozone Wall Roaring Skies
// Carbink's Ability (`benchImmuneAll`). Justified is Sap Sipper's (`typeBonus`); Dry Skin Thick Fat's
// (`typeGuard`); Mysterious Ears Cursed Body's (strikesWith); Contrary Unlucky Wind's (`unluckyWind`, status.ts' flips);
// Metamorphosis Gene Mimic's (usableAttacks); Levitate Royal Garden's (no Retreat Cost); Voice of the Sands Big Wing's; Despotic
// Fang Zap Zone's for its own attacks (`despoticFang`, attacks.ts); Benevolent Boss adds HP in refreshHideout (`refresh`, as
// Gourgantic); Frozen Charm is Sweet Veil's for Paralysis only (`frozenCharm`, greenAroma, the Paralysis removed by `refresh`);
// Devour Light switches off every Pokémon BREAK's Abilities, its previous Evolution's too (`devourLight`, garbotoxinStops);
// Mist Concealment asks a `mayUse` question as Greninja evolves (onEvolveMay, `mistConcealment`: `preventAll` from the opponent's
// attacks next turn); Leap Through Time is engine.ts' knockOut (`leapThroughTime`).
// From the text, to confirm with the user: Frozen Charm keeps Paralysis off the player's Pokémon with Energy providing Water
// attached (Rainbow Energy too), each of them, Aurorus-EX too; Aroma of Gratitude needs a damaged Benched Basic Pokémon (the
// user's ruling for healing) and heals each Benched Basic Pokémon (a Basic Pokémon in play, isBasicInPlay); Levitate counts
// any Energy attached; Lamentation discards from the hand of the opponent whose attack damaged Absol, only while it's the
// Active Pokémon, even as it's Knocked Out; Benevolent Boss counts the player's Benched Pokémon, only while Pangoro is Active
// (its HP back to 100 once benched); Earthen Awakening heals as an Energy card is attached from the hand by any effect or the
// turn's attachment; Devour Light reaches Pokémon BREAK on both sides (θ Stop keeps the opponent's Giratina off one);
// Leap Through Time flips whenever Celebi is Knocked Out, by anything, and only on heads is it shuffled into the deck (the
// printed card's wording: TCGdex's text puts the shuffle after the coin either way); Voice of the Sands lets the opponent pick
// their new Active Pokémon (as Big Wing).
import { isBasicInPlay, lookupCard } from '../cards.js';
import { counts, energyPool } from '../engine.js';
import { type PowerEffect } from '../powers.js';
import { nextRandom } from '../rng.js';
import { toDiscard, addLog, inPlayDef, pokemonName } from '../status.js';
import { BW8_POWERS } from './bw8-powers.js';
import { ABILITY, onEvolveMay, onlyActive } from './common.js';
import { strikesWith } from './bw3-powers.js';
import { XY10_POWERS } from './xy10-powers.js';
import { XY4_POWERS } from './xy4-powers.js';
import { XY6_POWERS } from './xy6-powers.js';
import { XY9_POWERS } from './xy9-powers.js';

/** Aroma of Gratitude: the player's damaged Benched Basic Pokémon. */
const benchedBasics = (me: { bench: (Parameters<typeof inPlayDef>[1] | null)[] }, cards: Parameters<typeof inPlayDef>[0]) => me.bench.filter((p): p is NonNullable<typeof p> => !!p && p.damage > 0 && isBasicInPlay(inPlayDef(cards, p)));

export const XYP_POWERS: Record<string, PowerEffect> = {
  // Bronzong – Metal Links: Furious Fists'.
  'xyp-XY21': XY4_POWERS['xy4-61']!,

  // Greninja – Mist Concealment: played from the hand to evolve, every effect of the opponent's attacks may be prevented on it next turn.
  'xyp-XY24': { ...ABILITY, ...onEvolveMay('mistConcealment', 'Mist Concealment') },

  // Ditto – Metamorphosis Gene: as the Active Pokémon, the Defending Pokémon's attacks too (Mimic, usableAttacks).
  'xyp-XY40': { ...ABILITY, mimic: true },

  // Heliolisk – Dry Skin: 30 less from the opponent's Water Pokémon, after Weakness and Resistance.
  'xyp-XY47': { ...ABILITY, typeGuard: { types: ['water'], amount: 30 } },

  // Meowstic – Mysterious Ears: as the Active Pokémon, damaged by the opponent's attack, the Attacking Pokémon is Confused.
  'xyp-XY48': strikesWith('confused'),

  // Pangoro – Benevolent Boss: as the Active Pokémon, 20 more HP for each of the player's Benched Pokémon.
  'xyp-XY50': {
    ...ABILITY,
    refresh(_state, owner, pokemon) {
      if (owner.active === pokemon) pokemon.hpPlus = (pokemon.hpPlus ?? 0) + 20 * owner.bench.filter(Boolean).length;
    },
  },

  // Malamar – Contrary: as the Active Pokémon, the opponent's coins during their turn are tails (Unlucky Wind).
  'xyp-XY58': { ...ABILITY, unluckyWind: true },

  // Flygon-EX – Voice of the Sands: once a turn, as the Active Pokémon, the opponent switches their Active Pokémon (Big Wing).
  'xyp-XY61': {
    ...BW8_POWERS['bw8-116']!,
    blocked: (s) => onlyActive(s, 'Flygon-EX') ?? (s.opp.bench.some(Boolean) ? null : 'Your opponent has no Benched Pokémon'),
  },

  // Rayquaza – Ozone Wall: on the Bench, no damage from any attack (Roaring Skies Carbink's Ability).
  'xyp-XY64': XY6_POWERS['xy6-47']!,

  // Tyrantrum-EX – Despotic Fang: its attacks' damage isn't changed by effects on the opponent's Active Pokémon (attacks.ts).
  'xyp-XY70': { ...ABILITY, despoticFang: true },

  // Regigigas – Earthen Awakening: an Energy card attached to it from the hand, 20 healed from it.
  'xyp-XY82': {
    ...ABILITY,
    onEnergyFromHand(state, owner, pokemon) {
      if (!pokemon.damage) return;
      const healed = Math.min(20, pokemon.damage);
      pokemon.damage -= healed;
      addLog(state, `Earthen Awakening: ${pokemonName(state, pokemon)} healed ${healed} damage.`, owner.id);
    },
  },

  // Celebi – Leap Through Time: Knocked Out, heads shuffles it and its cards into the deck, no Prize card taken (engine.ts' knockOut).
  'xyp-XY93': { ...ABILITY, leapThroughTime: true },

  // Trevenant – Nervous Seed: BREAKpoint's.
  'xyp-XY94': XY9_POWERS['xy9-65']!,

  // Aurorus-EX – Frozen Charm: the player's Pokémon with Water Energy attached can't be Paralyzed (greenAroma), and aren't.
  'xyp-XY102': {
    ...ABILITY,
    frozenCharm: 'water',
    refresh(state, owner) {
      for (const p of [owner.active, ...owner.bench]) {
        if (!p || p.condition !== 'paralyzed' || !energyPool(p, state.cards).some((e) => counts(e, 'water'))) continue;
        p.condition = null;
        delete p.paralyzedTurn;
        addLog(state, `Frozen Charm: ${pokemonName(state, p)} is no longer Paralyzed.`, owner.id);
      }
    },
  },

  // Keldeo – Justified: its attacks do 50 more to the opponent's Darkness Pokémon (Sap Sipper).
  'xyp-XY118': { ...ABILITY, typeBonus: { type: 'darkness', more: 50 } },

  // Tyranitar – Raging Roar: Fates Collide's.
  'xyp-XY130': XY10_POWERS['xy10-56']!,

  // Shaymin-EX – Aroma of Gratitude: once a turn, 20 healed from each of the player's Benched Basic Pokémon.
  'xyp-XY148': {
    ...ABILITY,
    oncePerTurn: true,
    blocked: (s) => (benchedBasics(s.me, s.cards).length ? null : 'None of your Benched Basic Pokémon have damage counters'),
    use(ctx) {
      for (const p of benchedBasics(ctx.me, ctx.state.cards)) {
        const healed = Math.min(20, p.damage);
        p.damage -= healed;
        ctx.log(`Aroma of Gratitude: ${pokemonName(ctx.state, p)} healed ${healed} damage.`);
      }
    },
  },

  // Weezing – Levitate: with any Energy attached, no Retreat Cost.
  'xyp-XY163': { ...ABILITY, retreatChange: (pokemon) => (pokemon.energy.length ? -99 : 0) },

  // Absol – Lamentation: as the Active Pokémon, damaged by the opponent's attack, a random card from their hand discarded.
  'xyp-XY178': {
    ...ABILITY,
    onAttackDamage(ctx, pokemon) {
      if (ctx.opp.active !== pokemon) return;
      if (!ctx.me.hand.length) return ctx.log("Lamentation: your opponent's hand is empty.", ctx.opp.id);
      const [r, next] = nextRandom(ctx.state.rngState);
      ctx.state.rngState = next;
      const [card] = ctx.me.hand.splice(Math.floor(r * ctx.me.hand.length), 1);
      toDiscard(ctx.me, card!);
      ctx.log(`Lamentation: discarded ${lookupCard(ctx.state.cards, card!.defId).name} from the hand.`);
    },
  },

  // Snorlax – Immunity: BREAKpoint Raticate's Antibodies (no Special Conditions).
  'xyp-XY179': XY9_POWERS['xy9-88']!,

  // Giratina – Devour Light: every Pokémon BREAK has no Abilities (garbotoxinStops).
  'xyp-XY184': { ...ABILITY, devourLight: true },
};
