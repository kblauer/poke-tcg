// Attack resolution: legality, the choices an attack asks for, damage (weakness, resistance,
// prevention) and the helpers card effects use. Card-specific behaviour lives in effects/.
import { isBasicInPlay, isBasicPokemon, isGXAttack, isPokemonGX, isUltraBeast, conditionProof, hasOwner, hasType, isBasicEnergy, lookupCard, namesMatch, typeName, typesOf, weaknessLabel, type Attack, type CardDef, type CardLibrary, type EnergyType, type PokemonCardDef } from './cards.js';
import { attackEffect, powerEffect, trainerEffect } from './effects/index.js';
import { charmGuards } from './effects/sm8-trainers.js';
import {
  afflictBetweenTurns,
  canPayCost,
  conditionLabel,
  counts,
  discardTheirEnergy,
  discardTool,
  isEnergyCardOf,
  isSpecialEnergy,
  energyPool,
  energyProvided,
  toolNamed,
  toolsOf,
  type Affliction,
  type CardInstance,
  opponentOf,
  type GameState,
  type InPlayPokemon,
  type PlayerId,
  type PlayerState,
  type PokemonEffects,
  type Target,
  retireStadium,
  retreatCost,
} from './engine.js';
import { shadyTailed, askChoice, bodyguarded, scoopUpBlocked, hasPowerOrBody, greenAroma, stickyHold, conditionBarred, conditionFree, hasReact, holonWith, reactCount, energyKept, enervatingPollen, powerActive, prehistoricMemory, scaredBy, type Sides, pokemonPower } from './powers.js';
import { shuffle } from './rng.js';
import { toDiscard, addLog, baseUid, breakBase, traitOf, thetaStop, withThetaStop, withBenchGuard, clearOnLeavingActive, hasSpecialCondition, effectId, evolvedFromName, isDelta, isPlasmaPokemon, energyProtected, flipCoin, inPlayDef, lakeTrio, pokemonName, previousLevel, revealFaceDown, sameCards, shapeshiftCard, isEvolved, cardsOf, ATTACK_PLAYER_EFFECTS, activeStadium, activeStadiumName, stadiumIs, stadiumInPlay, stadiumInPlayName, noteAttackDamage, opponentsLastTurn } from './status.js';
import { isPokemonSP, swapActive, type PendingChoice, type PendingChoiceInput } from './trainers.js';

/** Answers to an attack's questions. Each field belongs to one kind of ChoiceSpec. */
export interface AttackChoices {
  /** Own energy to discard to use the attack (Fire Spin, Ember…). */
  energyUids?: string[];
  /** Opponent's benched Pokémon to switch in (Lure). */
  benchSlot?: number;
  /** Energy to discard from the Defending Pokémon (Whirlpool, Hyper Beam). */
  defenderEnergyUid?: string;
  /** One of the Defending Pokémon's attacks (Amnesia). */
  attackIndex?: number;
  /** The Defending Pokémon's attack to copy (Metronome), or the attack of `copyFrom` (Super Metronome). */
  copyIndex?: number;
  /** The opponent's Pokémon whose attack is copied (Super Metronome). */
  copyFrom?: Target;
  /** Use the Pokémon Power that makes this attack stronger (Final Blow, Hydroelectric Power). */
  boost?: boolean;
  /** A type (Conversion 1 and 2). */
  type?: EnergyType;
  /** Cards from your discard pile to put into your hand (Energy Conversion, Scavenge). */
  discardUids?: string[];
  /** Several of the opponent's benched Pokémon (Gigashock). */
  benchSlots?: number[];
  /** Several of the player's own benched Pokémon (Grenade Hammer). */
  ownBenchSlots?: number[];
  /** Whose deck the attack uses (Prophecy). */
  deck?: 'own' | 'opponent';
  /** One of your benched Pokémon (Teleport). */
  ownBenchSlot?: number;
  /** One of the opponent's Pokémon in play, Active or Benched (Telekinesis, Lightning Rod). */
  oppTarget?: Target;
  /** Another of the opponent's Pokémon, to move something to (Energy Control). */
  oppTo?: Target;
  /** One of your Pokémon in play (Devolution Beam). */
  ownTarget?: Target;
  /** Another of your Pokémon, to move something to (Energy Patch). */
  ownTo?: Target;
  /** Whose Pokémon the attack picks (Devolution Beam). */
  side?: 'own' | 'opponent';
  /** An Energy card attached to `oppTarget` (Energy Control). */
  oppEnergyUid?: string;
  /** A type for the Defending Pokémon's Weakness, when `type` is the attacker's Resistance (Texture Magic). */
  weaknessType?: EnergyType;
  /** A Special Condition or Poison for the Defending Pokémon (Magic Pollen; Miracle Tail: Burned too). */
  condition?: 'asleep' | 'confused' | 'paralyzed' | 'poisoned' | 'burned';
  /** Vermilion City Gym: whether to flip for a Pokémon with Lt. Surge in its name (heads 10 more, tails 10 to itself). */
  vermilionFlip?: boolean;
  /** Charity: the most damage to do to the Defending Pokémon; -1 = no less than usual. */
  damageCap?: number;
  /** A number the attack asks for (Helping Hand: damage counters to remove; Group Attack: Koga's Zubat to bench). */
  amount?: number;
  /** A card in the opponent's discard pile (Pranks). */
  oppDiscardUid?: string;
  /** The opponent's answer, asked before the attack (beforeAttack): Charity Tail 1 = they discarded 2 cards; Trick Play 0 = heads, 1 = tails. */
  answer?: number;
}

/** A question an attack asks before it's used. `prompt` is shown to the player. */
export type ChoiceSpec = { prompt: string } & (
  /**
   * `amounts` (Dual Blizzard: "Discard 2 Water Energy", the user's): `count` is an amount of Energy, each option providing its
   * `amounts` entry (Double Aqua Energy 2), so any cards providing at least `count` with none to spare (validOwnEnergy).
   */
  | { kind: 'ownEnergy'; count: number; options: CardInstance[]; amounts?: number[] }
  /** `optional`: the player may also not choose ("you may switch": Spiral Aura), answered with -1, which is then among the options. */
  | { kind: 'opponentBench'; options: number[]; optional?: boolean }
  | { kind: 'defenderEnergy'; options: CardInstance[] }
  | { kind: 'defenderAttack'; options: number[] }
  /** An attack to copy: the Defending Pokémon's, or (`of`) that of another of the opponent's Pokémon. */
  | { kind: 'copyAttack'; options: number[]; of?: Target }
  /** Which of the opponent's Pokémon to copy an attack of (Super Metronome). */
  | { kind: 'copySource'; options: Target[] }
  /** Whether to use a Pokémon Power that makes the attack stronger (Final Blow, Hydroelectric Power): yes first. */
  | { kind: 'boost'; options: boolean[] }
  | { kind: 'type'; options: EnergyType[] }
  /** `optional`: the player may also not choose ("you may switch"), answered with -1, which is then among the options. */
  | { kind: 'ownBench'; options: number[]; optional?: boolean }
  /** Any number (0 to all, or to `max`) of the attacker's energy, as part of the attack (Wildfire). */
  | { kind: 'ownEnergyUpTo'; options: CardInstance[]; max?: number }
  /** Any number of the Energy cards attached to any of the attacking player's Pokémon (Rushing Flames). */
  | { kind: 'ownEnergyAny'; options: CardInstance[]; /** At most this many (Fabled Flarebolts). */ max?: number }
  | { kind: 'ownDiscard'; min: number; max: number; options: CardInstance[] }
  /** `count` of them, or all if there are fewer. `repeat`: exactly `count` picks, the same one any number of times (Rock Blast). */
  | { kind: 'opponentBenchMany'; count: number; options: number[]; repeat?: boolean }
  /** `count` of the player's own Benched Pokémon, or all if there are no more (Grenade Hammer), clicked on the board. */
  | { kind: 'ownBenchMany'; count: number; options: number[] }
  | { kind: 'deck'; options: ('own' | 'opponent')[] }
  /** Any of the opponent's Pokémon in play, clicked on the board. */
  | { kind: 'opponentPokemon'; options: Target[] }
  | { kind: 'opponentPokemonTo'; options: Target[] }
  /** Any of the attacking player's Pokémon in play, clicked on the board. */
  | { kind: 'ownPokemon'; options: Target[] }
  /** Another of the attacking player's Pokémon in play, to move something to (Energy Patch), clicked on the board. */
  | { kind: 'ownPokemonTo'; options: Target[] }
  | { kind: 'side'; options: ('own' | 'opponent')[] }
  /** One of the Energy cards attached to the chosen opponent's Pokémon. */
  | { kind: 'pokemonEnergy'; options: CardInstance[] }
  | { kind: 'weaknessType'; options: EnergyType[] }
  | { kind: 'condition'; options: NonNullable<AttackChoices['condition']>[] }
  | { kind: 'vermilion'; options: boolean[] }
  /** The most damage to do, -1 first (no limit). */
  | { kind: 'charity'; options: number[] }
  /** One card from either player's discard pile (Invigorate), answered in `discardUids`. */
  | { kind: 'eitherDiscard'; options: CardInstance[] }
  | { kind: 'oppDiscard'; options: CardInstance[] }
  /** A number, or with `labels` one of the labelled options (Genetic Memory: which attack), answered with its number. */
  | { kind: 'amount'; options: number[]; labels?: string[] }
);

/** What an attack can see before it's used. View-safe: the UI builds it from a PlayerView. */
export interface AttackSituation {
  attacker: InPlayPokemon;
  defender: InPlayPokemon;
  opponentBench: (InPlayPokemon | null)[];
  ownBench: (InPlayPokemon | null)[];
  ownDiscard: CardInstance[];
  /** The attacking player's hand (Type Match). Missing in older callers. */
  ownHand?: CardInstance[];
  /** How many cards are in the opponent's hand (Insight). */
  opponentHandCount?: number;
  /** Both players' Lost Zones (Lost Link). */
  lostZones?: CardInstance[];
  /** How many Benched Pokémon each player can have, when fewer than 5 (Dittobolic). */
  ownBenchLimit?: number;
  opponentBenchLimit?: number;
  cards: CardLibrary;
  turn: number;
  /** The Stadium card in play whose effect works (Vermilion City Gym, Narrow Gym; activeStadium: none while Wicked Wind works). Missing = none. */
  stadium?: CardInstance | null;
  /** The Stadium card in play, whether its effect works or not (stadiumInPlay), for handling it as a card. Missing = none. */
  stadiumCard?: CardInstance | null;
  /** Recall was played this turn: the attacks of the cards it evolved from can be used too. */
  recall?: boolean;
  /** The opponent's discard pile (Pranks, Invigorate). Missing = not needed. */
  opponentDiscard?: CardInstance[];
  /** Every Pokémon Power is off (Goop Gas Attack, Sputter: `powersOffUntil` on either player). */
  powersOff?: boolean;
  /** How many Prize cards the opponent has left (the Mystery Plates). Missing = not known: their questions are asked anyway. */
  opponentPrizes?: number;
  /** How many Prize cards the attacking player has left (Rage Aura). Missing = not known. */
  ownPrizes?: number;
  /** The opponent's last turn (their `lastTurnPlayed`: opponentsLastTurn). Missing = turn - 1. */
  opponentLastTurn?: number;
  /** The attack the opponent's Pokémon last used, by name and card, and when (Watch and Learn). */
  opponentLastAttack?: { attack: Attack; source: string; turn: number };
  /** The attack the attacking player's Pokémon last used, by name and card, and when (Barrier). */
  ownLastAttack?: { attack: Attack; source: string; turn: number };
  /** The attacking player has used their GX attack this game (PlayerState's `gxUsed`): no other GX attack. */
  gxUsed?: boolean;
  /** Solar Power (PlayerState's `solarPowerTurn`): this turn the player's Grass and Fire Pokémon's attacks cost no Energy. */
  costFree?: boolean;
}

/** An attack the Pokémon can use, and the card it's printed on (its effect's card id). */
export interface UsableAttack {
  attack: Attack;
  source: string;
  /** Recall: the lower-stage card's name, for attacks that aren't the Pokémon's own. */
  from?: string;
}

/**
 * The attacks the Pokémon can use, in attack-index order: its own (a Transformed Ditto's are the copy's), then with
 * Recall (or Prehistoric Memory) those of each card it evolved from, Basic first, then Psylink's, then with Mimic the
 * Defending Pokémon's (`defender`), then with Psymimic every attack of the opponent's Pokémon in play (`defender` and
 * `oppBench`), then a Technical Machine's attached to it.
 */
export function usableAttacks(
  attacker: InPlayPokemon,
  cards: CardLibrary,
  {
    recall = false,
    bench = [],
    defender = null,
    oppBench = [],
    stadium = null,
    sides = [{ active: attacker, bench: [...bench] }, { active: defender, bench: [...oppBench] }],
    lostZones,
    discard = [],
  }: { /** The attacking player's discard pile (Shadow Hunt). */ discard?: readonly CardInstance[]; recall?: boolean; bench?: readonly (InPlayPokemon | null)[]; defender?: InPlayPokemon | null; oppBench?: readonly (InPlayPokemon | null)[]; stadium?: CardInstance | null; /** Both players, for whether the copying powers work (Goop Gas, auras); without them, made up from the rest. */ sides?: Sides; /** Both Lost Zones (Lost Link); without them, the sides'. */ lostZones?: readonly CardInstance[] } = {},
): UsableAttack[] {
  // Shapeshift: the attached Evolution card's attacks, with that card's effects.
  const source = shapeshiftCard(attacker)?.defId ?? effectId(attacker);
  const own = def(cards, attacker).attacks.map((attack) => ({ attack, source }));
  // A Pokémon LV.X: its previous level's attacks too, with that card's effects; a Pokémon BREAK its previous Evolution's.
  const previous = !attacker.transformed && !shapeshiftCard(attacker) ? (previousLevel(cards, attacker) ?? breakBase(cards, attacker)) : null;
  const levels = previous ? previous.attacks.map((attack) => ({ attack, source: previous.id, from: previous.name })) : [];
  const lower =
    recall && !attacker.transformed
      ? attacker.evolvedFrom.flatMap((c) => {
          const d = lookupCard(cards, c.defId);
          return d.kind === 'pokemon' ? d.attacks.map((attack) => ({ attack, source: d.id, from: d.name })) : [];
        })
      : [];
  // The copying powers and bodies below work only while the power does (`powerActive`: any Special Condition for the
  // powers, Goop Gas, Toxic Gas, auras, Imprison, Ancient Wind for the bodies).
  const working = powerActive(attacker, cards, sides) ? pokemonPower(attacker) : undefined;
  // Psylink: a copy of every attack of the player's other Psychic Pokémon in play (all on the Bench), while it works.
  const linked = working?.psylink
    ? bench.flatMap((p) => {
        if (!p || !hasType(def(cards, p), 'psychic')) return [];
        const d = def(cards, p);
        return d.attacks.map((attack) => ({ attack, source: shapeshiftCard(p)?.defId ?? effectId(p), from: d.name }));
      })
    : [];
  // Mimic: every attack of the Defending Pokémon, with its cost and effects, while the power works (as Psylink's).
  const mimic = defender && !defender.faceDown && working?.mimic;
  const copied = mimic ? def(cards, defender).attacks.map((attack) => ({ attack, source: shapeshiftCard(defender)?.defId ?? effectId(defender), from: def(cards, defender).name })) : [];
  // Psymimic: every attack of the opponent's Pokémon in play, while it works.
  const mimicked = working?.psymimic
    ? [defender, ...oppBench].flatMap((p) => {
        if (!p || p.faceDown) return [];
        const d = def(cards, p);
        return d.attacks.map((attack) => ({ attack, source: shapeshiftCard(p)?.defId ?? effectId(p), from: d.name }));
      })
    : [];
  // Fellowship (Poké-Body): every attack of the player's Benched Pokémon with these names. Versatile (Poké-Body): every
  // attack of every other Pokémon in play, either player's.
  const fellows = working?.fellowship;
  // LINK (Unown L): every attack of every other Unown in play, either player's.
  const unown = working?.link ? [...bench, defender, ...oppBench].filter((p) => p && def(cards, p).name.startsWith('Unown')) : [];
  // Memories of Dawn: every attack of the player's Basic Pokémon in play (its others are on the Bench).
  // Evolution Memories: every attack of the player's other Pokémon in play that evolve from Eevee.
  const eevees = working?.evolutionMemories ? bench.filter((p) => p && namesMatch(def(cards, p).evolvesFrom ?? '', 'Eevee')) : [];
  const others = [...(fellows ? bench.filter((p) => p && fellows.some((n) => namesMatch(def(cards, p).name, n))) : []), ...(working?.versatile ? [...bench, defender, ...oppBench] : []), ...unown, ...eevees, ...(working?.memoriesOfDawn ? bench.filter((p) => p && isBasicInPlay(def(cards, p))) : [])];
  const shared = [...new Set(others)].flatMap((p) => {
    if (!p || p.faceDown) return [];
    const d = def(cards, p);
    return d.attacks.map((attack) => ({ attack, source: shapeshiftCard(p)?.defId ?? effectId(p), from: d.name }));
  });
  // Memory Berry, and Meteor Falls (an Evolved Pokémon that isn't a Pokémon-ex): the attacks of the cards it evolved from, as with Recall.
  const falls = !!stadium && lookupCard(cards, stadium.defId).name === 'Meteor Falls' && !def(cards, attacker).ex;
  const memory = !recall && !attacker.transformed && (falls || toolNamed(cards, attacker, 'Memory Berry'));
  const remembered = memory
    ? attacker.evolvedFrom.flatMap((c) => {
        const d = lookupCard(cards, c.defId);
        return d.kind === 'pokemon' ? d.attacks.map((attack) => ({ attack, source: d.id, from: d.name })) : [];
      })
    : [];
  // Dragon DNA: the attacks of its Basic Pokémon (the card at the bottom), while it works.
  const basic = working?.dragonDna && attacker.evolvedFrom[0] ? lookupCard(cards, attacker.evolvedFrom[0].defId) : undefined;
  const dna = basic?.kind === 'pokemon' ? basic.attacks.map((attack) => ({ attack, source: basic.id, from: basic.name })) : [];
  // Dark Genes: a Murkrow can use each of its player's working Honchkrow's attacks for no Energy while that Honchkrow has the Energy for it.
  const ownSide = sides[0];
  const genes = namesMatch(def(cards, attacker).name, 'Murkrow') && ownSide
    ? [ownSide.active, ...ownSide.bench].flatMap((p) => {
        if (!p || p === attacker || !powerActive(p, cards, sides) || !pokemonPower(p)?.darkGenes) return [];
        const d = def(cards, p);
        return d.attacks.filter((attack) => canPayCost(p, attack, cards)).map((attack) => ({ attack: { ...attack, cost: [] }, source: effectId(p), from: d.name }));
      })
    : [];
  // Lost Link: the attacks of every Pokémon in either player's Lost Zone.
  const lost = working?.lostLink
    ? (lostZones ?? sides.flatMap((side) => side.lostZone ?? [])).flatMap((c) => {
        const d = lookupCard(cards, c.defId);
        return d.kind === 'pokemon' ? d.attacks.map((attack) => ({ attack, source: d.id, from: d.name })) : [];
      })
    : [];
  // Shadow Hunt: the attacks of each Basic Pokémon card in the player's discard pile (each card once, however many copies).
  const hunted = working?.shadowHunt
    ? [...new Map(discard.map((c) => [c.defId.replace(/-reverse$/, ''), c.defId])).values()].flatMap((id) => {
        const d = lookupCard(cards, id);
        return isBasicPokemon(d) && d.kind === 'pokemon' ? d.attacks.map((attack) => ({ attack, source: id, from: d.name })) : [];
      })
    : [];
  // Perfection: the attacks of the player's Benched Pokémon-GX and Pokémon-EX, and of those cards in the discard pile (each card once).
  const gxOrEX = (d: CardDef) => d.kind === 'pokemon' && (isPokemonGX(d) || !!d.pokemonEX);
  const perfect = working?.perfection
    ? [
        ...bench.flatMap((p) => (p && !p.faceDown && gxOrEX(def(cards, p)) ? def(cards, p).attacks.map((attack) => ({ attack, source: shapeshiftCard(p)?.defId ?? effectId(p), from: def(cards, p).name })) : [])),
        ...[...new Map(discard.map((c) => [c.defId.replace(/-reverse$/, ''), c.defId])).values()].flatMap((id) => {
          const d = lookupCard(cards, id);
          return d.kind === 'pokemon' && gxOrEX(d) ? d.attacks.map((attack) => ({ attack, source: id, from: d.name })) : [];
        }),
      ]
    : [];
  // A Technical Machine attached to it: its attack.
  const machines = (attacker.attached ?? []).flatMap((a) => {
    const attack = trainerEffect(a.card.defId)?.technicalMachine;
    // G Booster, G Scope: only Genesect-EX can use the attack on them.
    const only = trainerEffect(a.card.defId)?.machineFor;
    return attack && (!only || only(def(cards, attacker))) ? [{ attack, source: a.card.defId, from: lookupCard(cards, a.card.defId).name }] : [];
  });
  // A Stadium's attack (Rocket's Tricky Gym: for Pokémon with Dark or Rocket's in their names).
  const gym = stadium ? trainerEffect(stadium.defId)?.stadiumAttack : undefined;
  const gymAttack = gym && gym.for(def(cards, attacker).name, attacker, cards) ? [{ attack: gym.attack, source: stadium!.defId, from: lookupCard(cards, stadium!.defId).name }] : [];
  return [...own, ...levels, ...dna, ...genes, ...lower, ...remembered, ...linked, ...copied, ...mimicked, ...shared, ...lost, ...machines, ...gymAttack, ...hunted, ...perfect];
}

/** Every attack the situation's attacker can use, by attack index (its own, then Recall's, Technical Machines'…). */
export const situationAttacks = (s: AttackSituation) => usableAttacks(s.attacker, s.cards, { discard: s.ownDiscard, recall: s.recall, bench: s.ownBench, defender: s.defender, oppBench: s.opponentBench, stadium: s.stadium, ...(s.lostZones && { lostZones: s.lostZones }) });
const attackAt = (s: AttackSituation, attackIndex: number) => situationAttacks(s)[attackIndex];

/** How many Special Conditions a Pokémon has (Camouflage Pattern). */
const conditionCount = (p: InPlayPokemon) => (p.condition ? 1 : 0) + (p.poison ? 1 : 0) + (p.burned ? 1 : 0);

/** The Nidoran line (Mother Pheromone). */
const NIDO_LINE = ['Nidoran ♀', 'Nidorina', 'Nidoran ♂', 'Nidorino', 'Nidoking'];

/** The question the attack asks the opponent before it's used, if any (AttackEffect.askOpponent). */
export function attackAsks(s: AttackSituation, attackIndex: number): AttackEffect['askOpponent'] {
  const usable = attackAt(s, attackIndex);
  return usable ? attackEffect(usable.source, usable.attack.name)?.askOpponent : undefined;
}

/** Whether `me`'s Active Pokémon can use the attacks of the cards it evolved from now: Recall this turn, or Prehistoric Memory. */
export const recallsAttacks = (state: Pick<GameState, 'players' | 'playerOrder' | 'cards' | 'turn' | 'stadium' | 'wickedWindUntil'>, me: PlayerState) =>
  me.recallTurn === state.turn ||
  // Shrine of Memories (the Stadium in play): each player's Evolved Pokémon.
  stadiumIs(state, 'Shrine of Memories') ||
  prehistoricMemory(state.playerOrder.map((id) => state.players[id]!), state.cards) ||
  // Time Recall: the player's own working Celebi-EX, for their Evolved Pokémon.
  [me.active, ...me.bench].some((p) => !!p && !!pokemonPower(p)?.timeRecall && powerActive(p, state.cards, state.playerOrder.map((id) => state.players[id]!)));

/** The Pokémon at `target` of the side whose active and bench are given. */
export const pokemonOn = (active: InPlayPokemon | null, bench: (InPlayPokemon | null)[], target: Target) => (target === 'active' ? active : bench[target]) ?? null;

/** Targets of the Pokémon in play on one side, Active first. */
export const targetsIn = (active: InPlayPokemon | null, bench: (InPlayPokemon | null)[]): Target[] => [
  ...(active ? (['active'] as Target[]) : []),
  ...bench.flatMap((p, i) => (p ? [i] : [])),
];

/** Card-specific attack behaviour. Attacks without one just deal their base damage. */
export interface AttackEffect {
  /** Another set's attack this one is (common.ts's `same`): its getter, so a test can check it finds one (effects/tables.test.ts). */
  sameAs?: () => AttackEffect | undefined;
  /** Printed text, where TCGdex's text differs from the card. */
  text?: string;
  /** Printed damage (e.g. "10"), where TCGdex leaves it out or has it wrong. */
  damage?: string;
  /** Printed Energy cost, where TCGdex has it wrong (Dark Magneton). */
  cost?: EnergyType[];
  /** The cost it has now, when something changes it (Delta Aura); null for the printed one. */
  costNow?: (s: AttackSituation) => EnergyType[] | null;
  /** Energy the attacker discards in order to use the attack. */
  discard?: { count: number | 'all'; type?: EnergyType; /** `count` is the amount of `type` Energy provided, not cards (Dual Blizzard). */ amount?: true };
  /** It can be used while the attacker is Asleep (Toss and Turn). */
  whileAsleep?: boolean;
  /** "If you go first, you can use this attack on your first turn" (Fast Raid, Close Encounter): turn 1 doesn't stop it. */
  firstTurn?: true;
  /** Why the attack can't be used now (beyond its energy cost). */
  blocked?: (s: AttackSituation) => string | null;
  /**
   * A question for the opponent before the attack (beforeAttack): Charity Tail's discard, Trick Play's guess. Its answer is
   * `answer`. 'switchFirst' (Cyclone Slash): the opponent switches their Active Pokémon with a Benched one of their pick
   * before the damage (Koga's Ninja Trick's question, `forced`).
   */
  askOpponent?: 'discardTwo' | 'guessCoin' | 'plead' | 'amazingPlea' | 'switchFirst';
  /**
   * A GX attack whose worth isn't its damage (Sun & Moon series: healing, searching, discarding…): whether the CPUs, every
   * difficulty, want it now; then they use it unless another attack Knocks Out (gxWorthIt, bestAttack).
   */
  cpuGX?: (s: AttackSituation) => boolean;
  /** Questions besides the discard. May depend on earlier answers (Metronome). */
  choices?: (s: AttackSituation, c: AttackChoices) => ChoiceSpec[];
  run: (ctx: AttackContext) => void;
}

/** Everything an effect can do while an attack resolves. */
export interface AttackContext {
  state: GameState;
  me: PlayerState;
  opp: PlayerState;
  attacker: InPlayPokemon;
  attackerDef: PokemonCardDef;
  defender: InPlayPokemon;
  defenderDef: PokemonCardDef;
  choices: AttackChoices;
  turn: number;
  /** True = heads. Logged. */
  flip: () => boolean;
  /** Flips `n` coins and returns the number of heads. */
  flips: (n: number) => number;
  /** The opponent flips (Knock Down, Bench Manipulation): true = heads. Logged as theirs. */
  oppFlip: () => boolean;
  /**
   * Damages the Defending Pokémon (weakness and resistance unless turned off; `resistance: false` keeps Weakness, as
   * Hook Shot does). `swift`: nothing on the Defending Pokémon changes the damage (Swift). `noWeakness`: Resistance but not
   * Weakness (Psychic Infinity). Returns the damage done.
   */
  hit: (amount: number, opts?: { weakness?: boolean; resistance?: boolean; swift?: boolean; keepWeakness?: boolean; keepResistance?: boolean; noWeakness?: boolean }) => number;
  /** Damages the attacker (no weakness or resistance). */
  selfDamage: (amount: number) => void;
  /** Damages every benched Pokémon of `player` (no weakness or resistance). */
  benchDamage: (player: PlayerState, amount: number) => void;
  /** Damages one benched Pokémon of `player` (no weakness or resistance, unless `weakness` is set). */
  damageBenched: (player: PlayerState, slot: number, amount: number, opts?: { weakness?: boolean }) => void;
  /** Whether the attack can do anything to this Pokémon of `player` (logs why not): Neutral Shield, bench protection, Transparency. */
  canAffect: (player: PlayerState, pokemon: InPlayPokemon) => boolean;
  /** Runs `fn` once the attack's effect is done (Bolt shuffles Entei away only then). */
  after: (fn: () => void) => void;
  /** Gives the Defending Pokémon a Special Condition or Poison, unless its effects are prevented. */
  inflict: (affliction: Affliction) => void;
  /** Removes damage from the attacker. */
  heal: (amount: number | 'all') => void;
  /** Sets an effect on the attacker for the opponent's next turn. */
  protect: (key: 'preventDamage' | 'preventAll' | 'harden' | 'destinyBond' | 'minimize' | 'lightScreen' | 'mirrorShell' | 'fireWall' | 'crosscounter' | 'counter' | 'secretePoison' | 'slime') => void;
  /** Runs `fn` on the Defending Pokémon's effects, unless its effects are prevented. */
  affectDefender: (fn: (effects: PokemonEffects) => void) => void;
  discardDefenderEnergy: (uid: string) => void;
  /**
   * Switches the Defending Pokémon with the opponent's benched Pokémon in `slot`. `protectedToo`: even when the Defending
   * Pokémon is protected from the attack's effects, for every attack that switches in a Benched Pokémon the attacking player
   * picks before it does anything else (Pull In, Drag Off, Lure…; the user's, 2026-11-07: the new Defending Pokémon then
   * takes the rest). A switch after the attack's damage (Dragon Tornado, Sludge Grip) or the opponent's (Whirlwind) doesn't.
   */
  switchDefender: (slot: number, opts?: { protectedToo?: boolean }) => void;
  /** Runs another attack's effect (Metronome), as if this Pokémon used it. */
  useAttack: (attack: Attack, sourceDefId: string) => void;
  /** The attacking player draws up to `n` cards. */
  draw: (n: number) => void;
  /** The attacker is now Confused (Petal Dance, Tantrum…). */
  confuseSelf: () => void;
  /** The attacker is now Asleep (Roll Over). */
  sleepSelf: () => void;
  /** Switches the attacker with the attacking player's benched Pokémon in `slot` (Teleport). */
  switchOwn: (slot: number) => void;
  /** Returns the Defending Pokémon and every card attached to it to the opponent's hand (Hurricane). */
  returnDefender: () => void;
  /**
   * Bodyguard: true (logged once) when the attack can't reach the opponent's hand. Every attack effect that looks at,
   * discards or moves cards from the opponent's hand, or shuffles it into their deck, checks it first; `pend` and
   * `opponentChooses` do for their questions about it.
   */
  handGuarded: () => boolean;
  /** Asks the attacking player to finish a search (see PendingChoice); the turn ends after it. */
  pend: (choice: PendingChoiceInput) => void;
  /** Asks the opponent to choose once the attack is over (Whirlwind: which Pokémon comes in); the turn ends after it. */
  opponentChooses: (choice: PendingChoiceInput) => void;
  /** Logs a line about the attacking player, or about `player`. */
  log: (text: string, player?: PlayerId) => void;
  /** The attack being used, and the card it's printed on (Memory Out, Dragon DNA). Missing for damage outside an attack's own run. */
  attackName?: string;
  attackSource?: string;
}

const def = inPlayDef;

/**
 * How many of the named special Energy card are attached to the Pokémon (Darkness Energy, Metal Energy). The Diamond & Pearl
 * series' basic Darkness and Metal Energy share their names but not their effects.
 */
const energyCount = (cards: CardLibrary, p: InPlayPokemon, name: string) =>
  p.energy.filter((e) => {
    const d = lookupCard(cards, e.defId);
    return !e.provides && !e.windless && e.faceDownUntil === undefined && d.name === name && d.kind === 'energy' && d.basic === false;
  }).length;

/**
 * The WOTC-era Metal Energy cards, as printed (the user's, 2026-11-23; every later print keeps the EX rules): the Pokémon
 * it's attached to takes 10 less damage whatever its type, and one that isn't Metal does 10 less damage to any Pokémon
 * it damages, itself included (Double-edge's recoil: 10 less for the drawback, then 10 less again for the guard). Neo
 * Genesis's and Aquapolis's drawback before Weakness and Resistance, Expedition's after.
 */
const WOTC_METAL: Record<string, 'before' | 'after'> = { 'neo1-19': 'before', 'ecard2-143': 'before', 'ecard1-159': 'after' };

/** How many WOTC-era Metal Energy cards are attached to the Pokémon (`when`: only those whose drawback comes then). */
const wotcMetal = (cards: CardLibrary, p: InPlayPokemon, when?: 'before' | 'after') =>
  p.energy.filter((e) => {
    const print = WOTC_METAL[e.defId.replace(/-reverse$/, '')];
    return !!print && (!when || print === when) && !e.provides && !e.windless && e.faceDownUntil === undefined;
  }).length;

/** How much less attack damage a Pokémon takes from its Metal Energy: the WOTC-era cards' 10 each on any Pokémon, the later ones' only on a Metal Pokémon. */
const metalGuard = (cards: CardLibrary, p: InPlayPokemon) => {
  const old = wotcMetal(cards, p);
  return 10 * (old + (hasType(inPlayDef(cards, p), 'metal') ? energyCount(cards, p, 'Metal Energy') - old : 0));
};

/** How much less damage a Pokémon's attacks do from its WOTC-era Metal Energy's drawback (none on a Metal Pokémon). */
const metalDrawback = (cards: CardLibrary, p: InPlayPokemon, when?: 'before' | 'after') => (hasType(inPlayDef(cards, p), 'metal') ? 0 : 10 * wotcMetal(cards, p, when));

/** Sprout Tower is the Stadium in play. */
const sproutTower = (state: Pick<GameState, 'stadium' | 'cards' | 'turn' | 'wickedWindUntil'>) => stadiumIs(state, 'Sprout Tower');

/** How many of the named Trainer card are attached to the Pokémon (PlusPower, Defender). */
const attachedCount = (cards: CardLibrary, p: InPlayPokemon, name: string) => (p.attached ?? []).filter((a) => !(a.tool && p.toolsMuted) && lookupCard(cards, a.card.defId).name === name).length;

/** How much less attack damage `player`'s Pokémon of `type` take from battle rules (a run's items). */
const ruleGuard = (state: GameState, player: PlayerId, types: readonly EnergyType[]) =>
  (state.rules ?? []).reduce((n, r) => (r.kind === 'damageGuard' && r.player === player && (!r.type || types.includes(r.type)) ? n + r.amount : n), 0);

/**
 * Attack damage without weakness or resistance (to a benched Pokémon, or to the attacker itself,
 * Confusion included): Defender still takes off 20 each.
 */
const afterDefender = (cards: CardLibrary, p: InPlayPokemon, amount: number) => Math.max(0, amount - 20 * attachedCount(cards, p, 'Defender'));

/** An effect turned on for "your opponent's next turn" is still active this turn. */
const active = (until: number | undefined, turn: number) => until !== undefined && until >= turn;

/** How many Pokémon the player has in play (Tyrannical Heart). */
const inPlayCount = (side: Pick<PlayerState, 'active' | 'bench'>) => [side.active, ...side.bench].filter(Boolean).length;

/** A reduction that takes all of an attack's damage, however much (Synergy Effect's "prevent all damage"): more than any attack does. */
const ALL_DAMAGE = 1000;

/** One change to an attack's damage to the Defending Pokémon, and what made it (traceDamage). An empty label is the damage the attack itself did before any of them. */
export interface DamageStep {
  label: string;
  change: number;
}

/** While traceDamage runs: every change made to an attack's damage to the Defending Pokémon, in order. */
let damageSteps: DamageStep[] | null = null;

/** Runs `run` (an attack, played on a copy of the game) and returns what changed its damage to the Defending Pokémon, for the attack list. */
export function traceDamage(run: () => void): DamageStep[] {
  const was = damageSteps;
  const steps: DamageStep[] = [];
  damageSteps = steps;
  try {
    run();
  } finally {
    damageSteps = was;
  }
  return steps;
}

/**
 * The GX attack rule (Sun & Moon series): 1 GX attack a game for each player, whichever of their Pokémon uses it, copied
 * or borrowed too (the user's, 2026-12-15). Why `attack` can't be used once the player's GX marker is turned (`gxUsed`), or
 * null. The one check, shared by attackError (the player's own attacks, and those usableAttacks borrows) and the attack
 * context's useAttack (every attack copied while another is under way: Metronome, Skill Hack…).
 */
export const gxRefused = (gxUsed: boolean | undefined, attack: Pick<Attack, 'name'>) => (gxUsed && isGXAttack(attack) ? "You've already used a GX attack this game" : null);

/** Turns the player's GX marker over as a GX attack is used (gxRefused: own, borrowed or copied). */
export const spendGX = (player: Pick<PlayerState, 'gxUsed'>, attack: Pick<Attack, 'name'>) => {
  if (isGXAttack(attack)) player.gxUsed = true;
};

/**
 * Why the attack can't be used now, or null if it can (given the right choices). View-safe.
 * The first-turn rule and the presence of a defender are checked by the caller.
 */
export function attackError(s: AttackSituation, attackIndex: number): string | null {
  const attackerDef = def(s.cards, s.attacker);
  const usable = attackAt(s, attackIndex);
  if (!usable) return 'Invalid attack';
  const attack = usable.attack;
  // The first player can't attack on turn 1, but with an attack printed to (Fast Raid).
  if (s.turn === 1 && !attackEffect(usable.source, attack.name)?.firstTurn) return 'The first player cannot attack on turn 1';
  const condition = s.attacker.condition;
  // Toss and Turn: "This attack can be used even if … is Asleep."
  const whileAsleep = condition === 'asleep' && attackEffect(usable.source, attack.name)?.whileAsleep;
  if ((condition === 'asleep' && !whileAsleep) || condition === 'paralyzed') return `${attackerDef.name} is ${conditionLabel(condition)} and can't attack`;
  const amnesia = s.attacker.effects?.amnesia;
  if (amnesia && amnesia.attack === attack.name && active(amnesia.until, s.turn)) {
    return `${attackerDef.name} can't use ${attack.name} this turn`;
  }
  if (active(s.attacker.effects?.noAttack, s.turn)) return `${attackerDef.name} can't attack this turn`;
  const encore = s.attacker.effects?.encore;
  if (encore && active(encore.until, s.turn) && encore.attack !== attack.name) return `Encore: ${attackerDef.name} can use only ${encore.attack} this turn`;
  if (s.attacker.effects?.frozen) return `${attackerDef.name} can't attack`;
  // Scare: a Baby Pokémon can't attack while the Defending Pokémon's Scare works.
  if (attackerDef.baby) {
    const sides = [{ active: s.attacker, bench: s.ownBench, ...(s.powersOff && { powersOffUntil: s.turn }) }, { active: s.defender, bench: s.opponentBench }];
    const scare = scaredBy(sides[0]!, sides, s.cards);
    if (scare) return `${scare}: ${attackerDef.name} can't attack`;
  }
  const gx = gxRefused(s.gxUsed, attack);
  if (gx) return gx;
  // Blizzard Town (the Stadium in play): a Pokémon with 40 HP or less left can't attack, either player's.
  if (s.stadium && lookupCard(s.cards, s.stadium.defId).name === 'Blizzard Town' && attackerDef.hp - s.attacker.damage <= 40) return `Blizzard Town: ${attackerDef.name} has 40 HP or less left and can't attack`;
  if (s.attacker.effects?.usedOnce?.includes(attack.name)) return `${attackerDef.name} can't use ${attack.name} again while it stays in play`;
  const blockedTarget = s.attacker.effects?.cantAttack;
  if (blockedTarget && blockedTarget.target === baseUid(s.defender) && active(blockedTarget.until, s.turn)) {
    return `${attackerDef.name} can't attack ${def(s.cards, s.defender).name} this turn`;
  }
  const sides = [{ active: s.attacker, bench: s.ownBench, ...(s.powersOff && { powersOffUntil: s.turn }) }, { active: s.defender, bench: s.opponentBench }];
  const working = (p: InPlayPokemon) => powerActive(p, s.cards, sides) ? pokemonPower(p) : undefined;
  // Power Saver: not while 3 (Double Crisis's: 4) or fewer Pokémon in play (both players') have its team in their names.
  const saver = working(s.attacker)?.powerSaver;
  const saverMax = working(s.attacker)?.powerSaverMax ?? 3;
  if (saver && sides.flatMap((side) => [side.active, ...side.bench]).filter((p) => p && def(s.cards, p).name.includes(saver)).length <= saverMax) {
    return `Power Saver: ${attackerDef.name} can't attack while ${saverMax} or fewer Pokémon in play have ${saver} in their names`;
  }
  // Intimidating Ring (the Defending Pokémon's), and Shining Horn (a Skarmory that's its player's only Pokémon in play):
  // Basic Pokémon can't attack. Disgusting Pollen (an Ability): the same, as its player's Active Pokémon.
  if (isBasicInPlay(attackerDef)) {
    const ring = working(s.defender)?.intimidatingRing || working(s.defender)?.intimidatingArmor || working(s.defender)?.basicLock;
    const horn = working(s.defender)?.shiningHorn && !s.opponentBench.some(Boolean);
    if (ring || horn) return `${def(s.cards, s.defender).power!.name}: ${attackerDef.name} can't attack`;
  }
  // Deadlock: the Defending Pokémon's stops the attacker's name (the opponent's Dunsparce).
  const locked = working(s.defender)?.deadlock;
  if (locked && namesMatch(attackerDef.name, locked)) return `Deadlock: ${attackerDef.name} can't attack`;
  // Invisible Tentacles (the opponent's): attacking takes a card from the hand to discard.
  if (!s.ownHand?.length && s.attacker.effects?.tentaclesPaid !== s.turn && [s.defender, ...s.opponentBench].some((p) => p && working(p)?.invisibleTentacles)) return `Invisible Tentacles: ${attackerDef.name} can't attack without a card in your hand to discard`;
  // Link Lightning: the second attack can't be Voltage Shoot again.
  if (s.attacker.effects?.linkLightning === s.turn && attack.name === 'Voltage Shoot') return 'Link Lightning: use another of Raichu\'s attacks';
  // Lazy Paunch: not if it attacked during its player's last turn.
  if (working(s.attacker)?.lazyPaunch && s.attacker.effects?.lastAttack?.turn === s.turn - 2) return `Lazy Paunch: ${attackerDef.name} attacked during your last turn`;
  // Slow Start: not until the opponent has 3 or fewer Prize cards left.
  if (working(s.attacker)?.slowStart && (s.opponentPrizes ?? 6) > 3) return `Slow Start: ${attackerDef.name} can't attack until your opponent has 3 or fewer Prize cards left`;
  // Airhead, Unobservant: the Ability's own condition.
  const unable = working(s.attacker)?.attackBlocked?.(s);
  if (unable) return unable;
  // Mark of Antiquity: either Active Pokémon's stops the Pokémon it names, whoever's they are.
  for (const active of [s.attacker, s.defender]) {
    const marked = working(active)?.markOfAntiquity;
    if (marked?.some((name) => namesMatch(attackerDef.name, name))) return `Mark of Antiquity: ${attackerDef.name} can't attack`;
  }
  // Shady Tail: a ◇ (Prism Star) Pokémon can't attack while a working Wobbuffet with it is on either player's Bench.
  if (shadyTailed(s.attacker, sides, s.cards)) return `Shady Tail: ${attackerDef.name} can't attack`;
  // Primal Pull: either Active Claydol's makes an Evolved Pokémon's attacks cost 1 more Colorless Energy.
  const pulled = isEvolved(s.cards, s.attacker) && [s.attacker, s.defender].some((a) => working(a)?.primalPull);
  const effect = attackEffect(usable.source, attack.name);
  const cost = effect?.costNow?.(s) ?? attack.cost;
  // Extra Liquid (anywhere in play, either player's): a Pokémon-ex's attacks cost 1 Colorless more (only 1, however many).
  const liquid = !!attackerDef.ex && sides.some((side) => [side.active, ...side.bench].some((p) => p && working(p)?.extraLiquid));
  // Downer Material (the opponent's, with their Uxie and Mesprit in play): a Basic Pokémon's attacks cost 1 Colorless more (only 1).
  const downer = isBasicInPlay(attackerDef) && [s.defender, ...s.opponentBench].some((p) => p && working(p)?.downerMaterial && lakeTrio(s.cards, sides[1]!, ['Uxie', 'Mesprit']));
  // Nervous Seed (the opponent's Active Pokémon's Ability; θ Stop keeps it off): the same, 1 Colorless more for a Basic Pokémon.
  const nervous = isBasicInPlay(attackerDef) && !!working(s.defender)?.nervousSeed && !thetaStop(s.cards, s.attacker);
  // Sticky Membrane (the opponent's Active Pokémon's Ability; θ Stop keeps it off): 1 Colorless more for any Pokémon.
  const sticky = !!working(s.defender)?.stickyMembrane && !thetaStop(s.cards, s.attacker);
  // Mother Pheromone: 1 Colorless less for each of the player's working Nidoqueen, for the Nidoran line.
  // Regi Form: 1 Colorless less with Regirock, Regice and Registeel in play.
  const regi = working(s.attacker)?.regiForm && ['Regirock', 'Regice', 'Registeel'].every((n) => [s.attacker, ...s.ownBench].some((p) => p && namesMatch(def(s.cards, p).name, n))) ? 1 : 0;
  // Team Galactic's Invention G-101 Energy Gain: 1 Colorless less for a Pokémon SP.
  const gain = isPokemonSP(attackerDef.name) && toolNamed(s.cards, s.attacker, "Team Galactic's Invention G-101 Energy Gain") ? 1 : 0;
  // Drifting Balloon: its own Ability's Colorless Energy less.
  const balloon = working(s.attacker)?.costLess?.(s) ?? 0;
  // Dimension Valley: 1 Colorless less for a Psychic Pokémon, either player's.
  const valley = s.stadium && lookupCard(s.cards, s.stadium.defId).name === 'Dimension Valley' && hasType(attackerDef, 'psychic') ? 1 : 0;
  // Counter Gain: 1 Colorless less while its player has more Prize cards left than the opponent.
  const counterGain = toolNamed(s.cards, s.attacker, 'Counter Gain') && (s.ownPrizes ?? 0) > (s.opponentPrizes ?? 0) ? 1 : 0;
  // Speed Cheer (only 1): 1 Colorless less for the player's Pokémon-GX that evolve from Eevee.
  const speedCheer = isPokemonGX(attackerDef) && !!attackerDef.evolvesFrom && namesMatch(attackerDef.evolvesFrom, 'Eevee') && [s.attacker, ...s.ownBench].some((p) => p && working(p)?.speedCheer) ? 1 : 0;
  const pheromone = (NIDO_LINE.some((n) => namesMatch(attackerDef.name, n)) ? [s.attacker, ...s.ownBench].filter((p) => p && working(p)?.motherPheromone).length : 0) + regi + gain + balloon + valley + counterGain + speedCheer;
  // Thunder Mountain ◇: 1 Lightning Energy less for a Lightning Pokémon, either player's.
  const thunder = s.stadium && lookupCard(s.cards, s.stadium.defId).name === 'Thunder Mountain ◇' && hasType(attackerDef, 'lightning') ? 1 : 0;
  // Graffiti: 1 Colorless more for a while. Headwind: 2 more. Head Ringer (a Pokémon Tool's `costMore`): its Colorless more.
  const graffiti = active(s.attacker.effects?.graffiti, s.turn);
  const headwind = active(s.attacker.effects?.headwind, s.turn);
  const ringed = toolsOf(s.cards, s.attacker).reduce((n, t) => n + (trainerEffect(t.tool.card.defId)?.costMore ?? 0), 0);
  // Wondrous Labyrinth ◇ (the Stadium in play): 1 Colorless more for any Pokémon but a Fairy Pokémon, either player's.
  const labyrinth = !!s.stadium && lookupCard(s.cards, s.stadium.defId).name === 'Wondrous Labyrinth ◇' && !hasType(attackerDef, 'fairy');
  const more = [...(labyrinth ? ['colorless' as const] : []), ...(pulled ? ['colorless' as const] : []), ...(liquid ? ['colorless' as const] : []), ...(downer ? ['colorless' as const] : []), ...(nervous ? ['colorless' as const] : []), ...(sticky ? ['colorless' as const] : []), ...(graffiti ? ['colorless' as const] : []), ...(headwind ? ['colorless' as const, 'colorless' as const] : []), ...Array.from({ length: ringed }, () => 'colorless' as const)];
  // Battle Rush: no Colorless Energy at all while the opponent has a Pokémon of 120 HP or more in play.
  // King's Song (its player's, anywhere in play): none either, for the Pokémon it names.
  const sung = [s.attacker, ...s.ownBench].some((p) => p && working(p)?.kingsSong?.some((n) => namesMatch(attackerDef.name, n)));
  const rush = sung || (working(s.attacker)?.battleRush && [s.defender, ...s.opponentBench].some((p) => p && def(s.cards, p).hp >= 120));
  // Calming Aroma: 1 Fairy Energy less for each of the player's working Florges.
  const aroma = [s.attacker, ...s.ownBench].filter((p) => p && working(p)?.calmingAroma).length;
  // Karate Belt: 1 Fighting Energy less while its player has more Prize cards left than the opponent.
  const karate = toolNamed(s.cards, s.attacker, 'Karate Belt') && (s.ownPrizes ?? 0) > (s.opponentPrizes ?? 0) ? 1 : 0;
  const fewer = (c: typeof cost) => {
    let left = pheromone;
    let fairy = aroma;
    let lightning = thunder;
    let fighting = karate;
    return c.filter((t) => !(t === 'colorless' && (rush || left-- > 0)) && !(t === 'fairy' && fairy-- > 0) && !(t === 'lightning' && lightning-- > 0) && !(t === 'fighting' && fighting-- > 0));
  };
  // Cold Feet: with a Special Condition, no Energy at all. Insight: none either, with as many cards in the hand as the opponent.
  // Victory Piece (a Tool's `freeAttacks`): none either, for Victini-EX. Sonic Vision: none, with exactly 4 cards in the hand.
  // Roto Motor: none either, with 9 or more Pokémon Tool cards in the player's discard pile.
  const roto = !!working(s.attacker)?.rotoMotor && s.ownDiscard.filter((c) => !!trainerEffect(c.defId)?.tool).length >= 9;
  // Gathering of Cats (any of the player's working ones): none for a Pokémon with the Caturday attack printed.
  const cats = attackerDef.attacks.some((a) => a.name === 'Caturday') && [s.attacker, ...s.ownBench].some((p) => p && working(p)?.gatheringOfCats);
  // Solar Power: none either, for the player's Grass and Fire Pokémon, this turn (attackSituation's `costFree`).
  const solar = !!s.costFree && (hasType(attackerDef, 'grass') || hasType(attackerDef, 'fire'));
  const cold = solar || roto || cats ||(working(s.attacker)?.coldFeet && hasSpecialCondition(s.attacker)) || (working(s.attacker)?.sonicVision && s.ownHand?.length === 4) ||(working(s.attacker)?.insight && s.ownHand !== undefined && s.ownHand.length === s.opponentHandCount) || toolsOf(s.cards, s.attacker).some((t) => !!trainerEffect(t.tool.card.defId)?.freeAttacks?.(def(s.cards, s.attacker)));
  if (!cold && !canPayCost(s.attacker, { ...attack, cost: fewer([...cost, ...more]) }, s.cards)) return more.length ? `Not enough energy (${[pulled && 'Primal Pull', liquid && 'Extra Liquid'].filter(Boolean).join(', ')}: ${more.length} more Colorless Energy)` : 'Not enough energy';
  const discard = effect?.discard;
  if (discard && discard.count !== 'all' && (discard.amount ? discardAmounts(s, discard.type).reduce((n, a) => n + a, 0) : discardOptions(s, discard.type).length) < discard.count) {
    return `${attack.name} needs ${discard.count} ${discard.type ? `${typeName(discard.type)} ` : ''}Energy to discard`;
  }
  return effect?.blocked?.(s) ?? null;
}

/** Energy that can be discarded for the attack. A Transformed Ditto's Energy counts as any type. */
export const discardOptions = (s: AttackSituation, type?: EnergyType) =>
  s.attacker.energy.filter((e) => !type || s.attacker.transformed || counts(energyProvided(e, s.cards).type, type));

/** The amount of Energy each of discardOptions provides (Double Aqua Energy 2), for a discard counting Energy (`amount`). */
const discardAmounts = (s: AttackSituation, type?: EnergyType) => discardOptions(s, type).map((e) => energyProvided(e, s.cards).amount);

/**
 * An answer to an `ownEnergy` question: `count` cards of its options; with `amounts`, cards providing at least `count` Energy
 * with none to spare (dropping any of them would leave less).
 */
export function validOwnEnergy(spec: Extract<ChoiceSpec, { kind: 'ownEnergy' }>, uids: readonly string[]): boolean {
  if (new Set(uids).size !== uids.length || !uids.every((u) => spec.options.some((e) => e.uid === u))) return false;
  if (!spec.amounts) return uids.length === spec.count;
  const amountOf = (u: string) => spec.amounts![spec.options.findIndex((e) => e.uid === u)]!;
  const total = uids.reduce((n, u) => n + amountOf(u), 0);
  return uids.length > 0 && total >= spec.count && uids.every((u) => total - amountOf(u) < spec.count);
}

/** The first `ownEnergy` answer: the options in order, `count` of them (or, with `amounts`, until they provide `count`). */
function firstOwnEnergy(spec: Extract<ChoiceSpec, { kind: 'ownEnergy' }>): string[] {
  if (!spec.amounts) return spec.options.slice(0, spec.count).map((e) => e.uid);
  const picked: number[] = [];
  let total = 0;
  for (const [i, amount] of spec.amounts.entries()) {
    if (total >= spec.count) break;
    picked.push(i);
    total += amount;
  }
  // A later card covering more than an earlier one can leave that one to spare: drop those, first to last.
  for (const i of [...picked]) {
    if (total - spec.amounts[i]! >= spec.count) {
      picked.splice(picked.indexOf(i), 1);
      total -= spec.amounts[i]!;
    }
  }
  return picked.map((i) => spec.options[i]!.uid);
}

/** All questions the attack asks, given the answers so far. */
function choiceSpecs(s: AttackSituation, attackIndex: number, c: AttackChoices): ChoiceSpec[] {
  const { attack, source } = attackAt(s, attackIndex)!;
  const effect = attackEffect(source, attack.name);
  const specs: ChoiceSpec[] = [];
  const discard = effect?.discard;
  if (discard && discard.count !== 'all') {
    const type = discard.type ? `${typeName(discard.type)} ` : '';
    specs.push({
      kind: 'ownEnergy',
      count: discard.count,
      options: discardOptions(s, discard.type),
      ...(discard.amount && { amounts: discardAmounts(s, discard.type) }),
      prompt: discard.amount ? `Choose Energy providing ${discard.count} ${type}Energy to discard` : `Choose ${discard.count} ${type}Energy to discard`,
    });
  }
  if (effect?.choices) specs.push(...effect.choices(s, c));
  // Vermilion City Gym: a Pokémon with Lt. Surge in its name may flip (the CPU always does).
  if (s.stadium && lookupCard(s.cards, s.stadium.defId).name === 'Vermilion City Gym' && def(s.cards, s.attacker).name.includes('Lt. Surge')) {
    specs.push({ kind: 'vermilion', options: [true, false], prompt: 'Vermilion City Gym: flip a coin? Heads: 10 more damage; tails: 10 damage to your Pokémon' });
  }
  // Charity: the attack may do less damage to the Defending Pokémon. Any limit at or above its HP left is no limit.
  if (attachedCount(s.cards, s.attacker, 'Charity')) {
    const left = Math.max(0, def(s.cards, s.defender).hp - s.defender.damage);
    specs.push({ kind: 'charity', options: [-1, ...Array.from({ length: left / 10 }, (_, i) => i * 10)], prompt: 'Charity: the most damage to do to the Defending Pokémon' });
  }
  return specs;
}

const FIELD = {
  ownEnergy: 'energyUids',
  opponentBench: 'benchSlot',
  defenderEnergy: 'defenderEnergyUid',
  defenderAttack: 'attackIndex',
  copyAttack: 'copyIndex',
  copySource: 'copyFrom',
  boost: 'boost',
  type: 'type',
  ownBench: 'ownBenchSlot',
  ownEnergyUpTo: 'energyUids',
  ownEnergyAny: 'energyUids',
  ownDiscard: 'discardUids',
  opponentBenchMany: 'benchSlots',
  ownBenchMany: 'ownBenchSlots',
  deck: 'deck',
  opponentPokemon: 'oppTarget',
  opponentPokemonTo: 'oppTo',
  ownPokemon: 'ownTarget',
  ownPokemonTo: 'ownTo',
  side: 'side',
  pokemonEnergy: 'oppEnergyUid',
  weaknessType: 'weaknessType',
  condition: 'condition',
  vermilion: 'vermilionFlip',
  charity: 'damageCap',
  eitherDiscard: 'discardUids',
  oppDiscard: 'oppDiscardUid',
  amount: 'amount',
} as const satisfies Record<ChoiceSpec['kind'], keyof AttackChoices>;

/**
 * The answer when there's nothing to decide (one option, or identical cards: the same-card rule, sameCards); undefined if the
 * player must choose. "Up to" picks of identical cards from a discard pile take the most.
 */
function autoAnswer(spec: ChoiceSpec, cards: CardLibrary): AttackChoices[keyof AttackChoices] | undefined {
  switch (spec.kind) {
    case 'ownEnergy':
      if (spec.amounts) return sameCards(cards, spec.options) || validOwnEnergy(spec, spec.options.map((e) => e.uid)) ? firstOwnEnergy(spec) : undefined;
      return spec.options.length <= spec.count || sameCards(cards, spec.options) ? spec.options.slice(0, spec.count).map((e) => e.uid) : undefined;
    case 'defenderEnergy':
    case 'pokemonEnergy':
      return sameCards(cards, spec.options) ? spec.options[0]!.uid : undefined;
    case 'type':
    case 'weaknessType':
    case 'deck':
    case 'side':
    case 'condition':
    case 'vermilion':
      return undefined;
    case 'charity':
      return spec.options.length === 1 ? -1 : undefined;
    case 'eitherDiscard':
      return spec.options.length === 1 ? [spec.options[0]!.uid] : undefined;
    case 'oppDiscard':
      return sameCards(cards, spec.options) ? spec.options[0]!.uid : undefined;
    case 'amount':
      return spec.options.length === 1 ? spec.options[0] : undefined;
    case 'ownEnergyUpTo':
    case 'ownEnergyAny':
      return spec.options.length === 0 ? [] : undefined;
    case 'ownDiscard':
      if (spec.options.length <= spec.min) return spec.options.map((c) => c.uid);
      return sameCards(cards, spec.options) ? spec.options.slice(0, spec.max).map((c) => c.uid) : undefined;
    case 'opponentBenchMany':
      if (spec.repeat) return spec.options.length === 1 ? Array.from({ length: spec.count }, () => spec.options[0]!) : undefined;
      return spec.options.length <= spec.count ? spec.options : undefined;
    case 'ownBenchMany':
      return spec.options.length <= spec.count ? spec.options : undefined;
    default:
      return spec.options.length === 1 ? spec.options[0] : undefined;
  }
}

/** The first allowed answer to `spec` (a copied attack's questions, performCopiedAttack). */
function firstAnswer(spec: ChoiceSpec): AttackChoices[keyof AttackChoices] {
  switch (spec.kind) {
    case 'ownEnergy':
      return firstOwnEnergy(spec);
    case 'ownEnergyUpTo':
    case 'ownEnergyAny':
      return [];
    case 'ownDiscard':
      return spec.options.slice(0, spec.min).map((c) => c.uid);
    case 'eitherDiscard':
      return spec.options.slice(0, 1).map((c) => c.uid);
    case 'defenderEnergy':
    case 'pokemonEnergy':
    case 'oppDiscard':
      return spec.options[0]?.uid;
    case 'opponentBenchMany':
      return spec.repeat ? Array.from({ length: spec.count }, () => spec.options[0]!) : spec.options.slice(0, spec.count);
    case 'ownBenchMany':
      return spec.options.slice(0, spec.count);
    default:
      return spec.options[0];
  }
}

/** A list of distinct option ids, between `min` and `max` long. */
const pickedIds = (value: unknown, ids: unknown[], min: number, max: number) =>
  Array.isArray(value) && value.length >= min && value.length <= max && new Set(value).size === value.length && value.every((v) => ids.includes(v));

function validAnswer(spec: ChoiceSpec, value: unknown): boolean {
  switch (spec.kind) {
    case 'ownEnergy': {
      const uids = value as string[];
      return Array.isArray(uids) && validOwnEnergy(spec, uids);
    }
    case 'defenderEnergy':
    case 'pokemonEnergy':
    case 'oppDiscard':
      return spec.options.some((e) => e.uid === value);
    case 'eitherDiscard':
      return pickedIds(value, spec.options.map((c) => c.uid), 1, 1);
    case 'ownEnergyUpTo':
    case 'ownEnergyAny':
      return pickedIds(value, spec.options.map((e) => e.uid), 0, spec.max || spec.options.length);
    case 'ownDiscard':
      return pickedIds(value, spec.options.map((c) => c.uid), spec.min, spec.max);
    case 'opponentBenchMany': {
      if (spec.repeat) return Array.isArray(value) && value.length === spec.count && value.every((v) => spec.options.includes(v));
      const n = Math.min(spec.count, spec.options.length);
      return pickedIds(value, spec.options, n, n);
    }
    case 'ownBenchMany': {
      const n = Math.min(spec.count, spec.options.length);
      return pickedIds(value, spec.options, n, n);
    }
    default:
      return (spec.options as unknown[]).includes(value);
  }
}

/**
 * Fills in the answers that need no decision and checks the given ones. Returns the complete
 * choices, or an error with the question still needing an answer (`need`).
 */
export function resolveChoices(
  s: AttackSituation,
  attackIndex: number,
  given: AttackChoices,
): { choices: AttackChoices } | { error: string; need?: ChoiceSpec } {
  const c: AttackChoices = { ...given };
  // Each answer can add questions (Metronome), so resolve one at a time.
  for (let guard = 0; guard < 10; guard++) {
    const specs = choiceSpecs(s, attackIndex, c);
    for (const spec of specs) {
      const value = c[FIELD[spec.kind]];
      if (value !== undefined && !validAnswer(spec, value)) return { error: `Invalid choice: ${spec.prompt.toLowerCase()}` };
    }
    const open = specs.find((spec) => c[FIELD[spec.kind]] === undefined);
    if (!open) return { choices: c };
    const auto = autoAnswer(open, s.cards);
    if (auto === undefined) return { error: open.prompt, need: open };
    (c as Record<string, unknown>)[FIELD[open.kind]] = auto;
  }
  return { error: 'Too many choices' };
}

/** The next question the player has to answer for this attack, or null when it's ready to use. */
export function nextAttackChoice(s: AttackSituation, attackIndex: number, given: AttackChoices): ChoiceSpec | null {
  const result = resolveChoices(s, attackIndex, given);
  return 'need' in result ? (result.need ?? null) : null;
}

/** Records an answer to `spec` in `choices`. */
export const answerChoice = (choices: AttackChoices, spec: ChoiceSpec, value: AttackChoices[keyof AttackChoices]): AttackChoices => ({
  ...choices,
  [FIELD[spec.kind]]: value,
});

/**
 * Damage after weakness and resistance (never below 0). Conversion 1 and 2 change the types
 * through the defender's effects. An attacker of several types (Energy Variation) meets Weakness or Resistance if any of
 * them is its type (agreed), once.
 */
export function applyWeaknessResistance(
  amount: number,
  attackerType: EnergyType | readonly EnergyType[],
  defender: PokemonCardDef,
  effects?: PokemonEffects,
  {
    resistance: withResistance = true,
    weakness: withWeakness = true,
    resistanceLess = 0,
    resistanceCap = Infinity,
    weaknessIgnore,
    doubleWeakness = false,
    weaknessTimes,
    resistanceAmount,
  }: { resistance?: boolean; weakness?: boolean; resistanceLess?: number; resistanceCap?: number; weaknessIgnore?: EnergyType; /** Lake Boundary: every Weakness is ×2. */ doubleWeakness?: boolean; /** Allergy Panic: every Weakness is ×4 (before Lake Boundary's ×2). */ weaknessTimes?: number; /** Secret Key: its Resistance is this much, whatever is printed. */ resistanceAmount?: number } = {},
): number {
  if (amount <= 0) return 0;
  const weakness = defender.weakness && { ...defender.weakness, type: effects?.weakness ?? defender.weakness.type };
  const printed = effects?.resistance ? { type: effects.resistance, amount: defender.resistance?.amount ?? 30 } : defender.resistance;
  const resistance = printed && resistanceAmount !== undefined ? { ...printed, amount: resistanceAmount } : printed;
  let damage = amount;
  const types: readonly EnergyType[] = typeof attackerType === 'string' ? [attackerType] : attackerType;
  // A second printed Weakness or Resistance (Team Magma's Aggron: Grass and Water) counts too, but each applies once
  // (agreed). Conversion's changed type replaces them all.
  // Dark Hole (`weaknessIgnore`): Darkness Weakness doesn't apply.
  const weakTo = (weakness ? [weakness.type, ...(effects?.weakness ? [] : (defender.moreWeakness ?? []))] : []).filter((t) => t !== weaknessIgnore);
  const resists = resistance ? [resistance.type, ...(effects?.resistance ? [] : (defender.moreResistance ?? []))] : [];
  // Cinnabar City Gym: no Weakness for a Water Pokémon's attack on Blaine's Pokémon.
  if (withWeakness && weakness && types.some((t) => weakTo.includes(t))) damage = weaknessTimes ? damage * weaknessTimes : doubleWeakness ? damage * 2 : weakness.plus ? damage + weakness.plus : damage * weakness.multiplier;
  // Hook Shot and Pewter City Gym: no Resistance. Resistance Gym: 20 less of it.
  if (withResistance && resistance && types.some((t) => resists.includes(t))) damage -= Math.min(resistanceCap, Math.max(0, resistance.amount - resistanceLess));
  return Math.max(0, damage);
}

/**
 * Damage an attack's base damage does to the defending Pokémon: doubled (or so) if it's weak to
 * the attacker's type, then reduced if it resists it, never below 0. Pass the defender in play
 * to include Conversion changes.
 */
export const attackDamage = (attack: Attack, attacker: PokemonCardDef, defender: PokemonCardDef, defenderInPlay?: InPlayPokemon) =>
  applyWeaknessResistance(attack.damage, typesOf(attacker), defender, defenderInPlay?.effects);

/**
 * Uses an attack: validates it and its choices, then resolves Confusion, Sand-attack, the
 * discard and the effect. Mutates `state`; returns an error instead if the attack isn't allowed.
 * Knockouts and the end of the turn are handled by the caller.
 */
export function performAttack(
  state: GameState,
  me: PlayerState,
  opp: PlayerState,
  attackIndex: number,
  given: AttackChoices,
  { flee }: { flee?: number } = {},
): string | null {
  const attacker = me.active!;
  const defender = opp.active!;
  const attackerDef = def(state.cards, attacker);
  const situation = attackSituation(state, me, opp);
  const checked = checkAttack(situation, attackIndex, given);
  if ('error' in checked) return checked.error;
  const choices = checked.choices;
  const { attack, source: attackSource } = attackAt(situation, attackIndex)!;

  addLog(state, `${attackerDef.name} used ${attack.name}.`, me.id);
  // The GX marker turns over as a GX attack is used, whatever it then does (a Confused tails, a Baby's flip: it was used).
  spendGX(me, attack);
  // Lt. Surge's Secret Plan: a face-down Defending Pokémon is turned over; if it's discarded, there's nothing to attack.
  if (!revealFaceDown(state, opp.id, defender)) return null;
  // Rebellion (it works even while Confused): 2 tails and the attack does nothing; Misty's Gyarados is shuffled into the deck.
  if (pokemonPower(attacker)?.rebellion && powerActive(attacker, state.cards, [me, opp])) {
    const tails = [flipCoin(state, 'Rebellion', me.id), flipCoin(state, 'Rebellion', me.id)].every((h) => !h);
    if (tails) {
      const cards = cardsOf(attacker);
      [me.deck, state.rngState] = shuffle([...me.deck, ...cards], state.rngState);
      me.active = null;
      addLog(state, `Rebellion: ${attack.name} did nothing, and ${attackerDef.name} was shuffled into the deck.`, me.id);
      return null;
    }
  }
  // Baby Pokémon rule: attacking an Active Baby takes heads, flipped before anything else; tails ends the turn.
  if (def(state.cards, defender).baby && !flipCoin(state, 'Baby Pokémon rule', me.id)) {
    addLog(state, `${attack.name} did nothing: ${def(state.cards, defender).name} is a Baby Pokémon.`, me.id);
    return null;
  }
  // Modern rules (agreed with the user, for every set): a Confused Pokémon flips to attack; on tails it does 30 damage to
  // itself instead.
  if (attacker.condition === 'confused' && !flipCoin(state, `${attackerDef.name} is Confused`, me.id)) {
    // Frenzy: 30 more, even to itself.
    const frenzy = pokemonPower(attacker)?.frenzy && powerActive(attacker, state.cards, [me, opp]) ? 30 : 0;
    // Hard Protection: no damage from its own attacks, Confusion's included (agreed).
    const hard = pokemonPower(attacker)?.hardProtection && powerActive(attacker, state.cards, [me, opp]);
    // Magical Step: 60 instead of 30.
    const damage = hard ? 0 : afterDefender(state.cards, attacker, (attacker.effects?.magicalStep ? 60 : 30) + frenzy);
    attacker.damage += damage;
    addLog(state, damage ? `${attackerDef.name} hurt itself for ${damage} damage.` : `The damage ${attackerDef.name} did to itself was prevented.`, me.id);
    return null;
  }
  // Evolutionary Gas: the attack does nothing.
  if (active(attacker.effects?.fizzle, state.turn)) {
    addLog(state, `Evolutionary Gas: ${attack.name} did nothing.`, me.id);
    return null;
  }
  for (const [key, name] of [['sandAttack', 'Sand-attack'], ['smokescreen', 'Smokescreen']] as const) {
    if (active(attacker.effects?.[key], state.turn) && !flipCoin(state, name, me.id)) {
      addLog(state, `${attack.name} did nothing.`, me.id);
      return null;
    }
  }
  // Sticky Smokescreen: 2 coins, either tails and the attack does nothing.
  if (active(attacker.effects?.stickySmokescreen, state.turn)) {
    const heads = [flipCoin(state, 'Sticky Smokescreen', me.id), flipCoin(state, 'Sticky Smokescreen', me.id)];
    if (heads.includes(false)) {
      addLog(state, `${attack.name} did nothing.`, me.id);
      return null;
    }
  }
  // Octazooka: while it stays Active, each attack needs heads.
  if (attacker.effects?.octazooka && !flipCoin(state, 'Octazooka', me.id)) {
    addLog(state, `${attack.name} did nothing.`, me.id);
    return null;
  }
  // Pattern Distraction: the Defending player's working Active Spinda makes a Basic Pokémon's attack a flip; tails, it does nothing.
  const spinda = opp.active;
  if (spinda && isBasicInPlay(attackerDef) && pokemonPower(spinda)?.patternDistraction && powerActive(spinda, state.cards, [me, opp]) && !flipCoin(state, 'Pattern Distraction', me.id)) {
    addLog(state, `${attack.name} did nothing.`, me.id);
    return null;
  }
  // Holon Circle: an Active Pokémon's attack does nothing at all; then the Stadium is discarded.
  if (stadiumIs(state, 'Holon Circle')) {
    addLog(state, `Holon Circle: ${attack.name} did nothing.`, me.id);
    retireStadium(state);
    return null;
  }
  // Ink Spurt lasts until the Pokémon evolves or is benched.
  if (attacker.effects?.inkSpurt && !flipCoin(state, 'Ink Spurt', me.id)) {
    addLog(state, `${attack.name} did nothing.`, me.id);
    return null;
  }

  // Vermilion City Gym: heads, 10 more damage to the Defending Pokémon; tails, 10 to the attacker as well.
  const vermilion = choices.vermilionFlip ? flipCoin(state, 'Vermilion City Gym', me.id) : undefined;

  const effect = attackEffect(attackSource, attack.name);
  if (effect?.discard) {
    const uids = new Set(effect.discard.count === 'all' ? attacker.energy.map((e) => e.uid) : choices.energyUids);
    toDiscard(me, ...attacker.energy.filter((e) => uids.has(e.uid)));
    attacker.energy = attacker.energy.filter((e) => !uids.has(e.uid));
    addLog(state, `${attackerDef.name} discarded ${uids.size} Energy.`, me.id);
  }

  const later: (() => void)[] = [];
  const ctx = createContext(state, me, opp, choices, later, `${attackerDef.name}'s ${attack.name}`, { vermilion, flee, attackName: attack.name, attackSource });
  const pending = state.pendingChoice;
  const queued = state.queuedChoices?.length ?? 0;
  // Daunting Pose: the attack puts no damage counters on the opponent's guarded Benched Pokémon, nor do the questions it leaves (`attackBy`).
  withBenchGuard(state, me.id, attack.name, () => {
    ctx.useAttack(attack, attackSource);
    if (vermilion === false && me.active === attacker) ctx.selfDamage(10);
    // Memory Berry and Crystal Shard: discarded at the end of a turn their Pokémon attacks.
    for (const memory of toolsOf(state.cards, attacker)) if (memory.name === 'Memory Berry' || memory.name === 'Crystal Shard') memory.tool.until = state.turn;
    for (const fn of later) fn();
    ctx.finish();
  });
  // A Pokémon Tool's own question (Spell Tag) isn't the attack's.
  if (state.pendingChoice && state.pendingChoice !== pending && !state.pendingChoice.byTool) state.pendingChoice.attackBy ??= me.id;
  for (const c of state.queuedChoices?.slice(queued) ?? []) if (!c.byTool) c.attackBy ??= me.id;
  // Earthdrill needs to know Lie Low was used the turn before.
  if (me.active === attacker) (attacker.effects ??= {}).lastAttack = { name: attack.name, turn: state.turn };
  // Watch and Learn needs the attack the player's Pokémon used, wherever that Pokémon is now.
  me.attackedWith = { attack, source: attackSource, turn: state.turn };
  return null;
}

/** What the attacking player's attack can see now. */
export const attackSituation = (state: GameState, me: PlayerState, opp: PlayerState): AttackSituation => ({
  attacker: me.active!,
  defender: opp.active!,
  opponentBench: opp.bench,
  ownBench: me.bench,
  ownDiscard: me.discard,
  ownHand: me.hand,
  opponentHandCount: opp.hand.length,
  lostZones: [...(me.lostZone ?? []), ...(opp.lostZone ?? [])],
  ...(me.benchLimit !== undefined && { ownBenchLimit: me.benchLimit }),
  ...(opp.benchLimit !== undefined && { opponentBenchLimit: opp.benchLimit }),
  cards: state.cards,
  turn: state.turn,
  stadium: activeStadium(state)?.card ?? null,
  stadiumCard: stadiumInPlay(state)?.card ?? null,
  recall: recallsAttacks(state, me),
  opponentDiscard: opp.discard,
  powersOff: me.powersOffUntil !== undefined || opp.powersOffUntil !== undefined,
  opponentPrizes: opp.prizes.length,
  ownPrizes: me.prizes.length,
  ...(opp.lastTurnPlayed !== undefined && { opponentLastTurn: opp.lastTurnPlayed }),
  ...(opp.attackedWith && { opponentLastAttack: opp.attackedWith }),
  ...(me.attackedWith && { ownLastAttack: me.attackedWith }),
  // Bonnie: this turn, the player's Zygarde-GX may use its GX attack with the GX marker turned.
  // Clear Vision-GX: no GX attack for the rest of the game, whatever Bonnie (Zygarde-GX) or Misty & Lorelei (Water Pokémon) let them do.
  ...(((me.gxUsed && !(me.bonnieTurn === state.turn && !!me.active && namesMatch(def(state.cards, me.active).name, 'Zygarde-GX')) && !(me.mistyLoreleiTurn === state.turn && !!me.active && hasType(def(state.cards, me.active), 'water'))) || me.noGXAttacks) && { gxUsed: true }),
  // Solar Power: this turn the player's Grass and Fire Pokémon attack for no Energy.
  ...(me.solarPowerTurn === state.turn && { costFree: true }),
});

/** Whether the attack can be used with these answers: the complete choices, or why not. */
export function checkAttack(s: AttackSituation, attackIndex: number, given: AttackChoices): { choices: AttackChoices } | { error: string } {
  const error = attackError(s, attackIndex);
  if (error) return { error };
  const resolved = resolveChoices(s, attackIndex, given);
  return 'error' in resolved ? { error: resolved.error } : resolved;
}

/**
 * Damage the current player's attack does to a benched Pokémon its opponent chose after the attack (Cat
 * Punch), as part of that attack: Defender, Kabuto Armor, Transparency and bench protection apply.
 */
export function damageChosenBenched(state: GameState, slot: number, amount: number) {
  const me = state.players[state.currentPlayer]!;
  const opp = state.players[opponentOf(state, me.id)]!;
  if (!me.active) return;
  const later: (() => void)[] = [];
  createContext(state, me, opp, {}, later, `${pokemonName(state, me.active)}'s attack`).damageBenched(opp, slot, amount);
  for (const fn of later) fn();
}

/** Damage to the Defending Pokémon decided after the attack's own run (Ramming Strike), as part of that attack: as ctx.hit. */
export function damageChosenActive(state: GameState, amount: number) {
  const me = state.players[state.currentPlayer]!;
  const opp = state.players[opponentOf(state, me.id)]!;
  if (!me.active || !opp.active) return;
  const later: (() => void)[] = [];
  createContext(state, me, opp, {}, later, `${pokemonName(state, me.active)}'s attack`).hit(amount);
  for (const fn of later) fn();
}

/**
 * The current player's Active Pokémon performs a copied attack chosen after its own attack began (Skill Hack: a card in the
 * opponent's hand), as part of that attack. The copied attack's own questions take their first answer that's allowed.
 */
export function performCopiedAttack(state: GameState, attack: Attack, source: string) {
  const me = state.players[state.currentPlayer]!;
  const opp = state.players[opponentOf(state, me.id)]!;
  if (!me.active || !opp.active) return;
  const s = attackSituation(state, me, opp);
  const effect = attackEffect(source, attack.name);
  const choices: AttackChoices = {};
  for (let guard = 0; guard < 10; guard++) {
    const open = (effect?.choices?.(s, choices) ?? []).find((spec) => choices[FIELD[spec.kind]] === undefined);
    if (!open) break;
    (choices as Record<string, unknown>)[FIELD[open.kind]] = autoAnswer(open, s.cards) ?? firstAnswer(open);
  }
  // Its Energy discard, if any, still has to be done (the first Energy that fits).
  const discard = effect?.discard;
  if (discard) {
    const options = discardOptions(s, discard.type);
    const amounts = discard.amount ? discardAmounts(s, discard.type) : options.map(() => 1);
    if (discard.count !== 'all' && amounts.reduce((n, a) => n + a, 0) < discard.count) return addLog(state, `${attack.name} did nothing: not enough Energy to discard.`, me.id);
    const first = discard.count === 'all' ? [] : firstOwnEnergy({ kind: 'ownEnergy', count: discard.count, options, amounts, prompt: '' });
    const gone = discard.count === 'all' ? [...me.active.energy] : options.filter((e) => first.includes(e.uid));
    me.active.energy = me.active.energy.filter((e) => !gone.includes(e));
    toDiscard(me, ...gone);
    addLog(state, `${pokemonName(state, me.active)} discarded ${gone.length} Energy.`, me.id);
  }
  const later: (() => void)[] = [];
  const ctx = createContext(state, me, opp, choices, later, `${pokemonName(state, me.active)}'s ${attack.name}`);
  ctx.useAttack(attack, source);
  for (const fn of later) fn();
  ctx.finish();
}

/**
 * Whether attacks can't affect `owner`'s Benched Pokémon this turn: Protective Flame from their last
 * turn, or a working Aurora Veil on their Active Pokémon.
 */
export function benchShielded(owner: PlayerState, cards: CardLibrary, sides: PlayerState[], turn: number): string | null {
  if ((owner.benchProtectedUntil ?? 0) >= turn) return 'Protective Flame';
  const active = owner.active;
  return active && pokemonPower(active)?.auroraVeil && powerActive(active, cards, sides) ? 'Aurora Veil' : null;
}

/**
 * `source` names the attack on its coin flips ("Pikachu's Thundershock"). `vermilion`: Vermilion City Gym's flip (heads
 * true). `flee`: the bench slot the Defending Pokémon's Flee switches it with, if the attack damages it.
 */
/** Bodyguard: the attacking player's questions that look at the opponent's hand (Supernatural only when it's their hand). */
const OPP_HAND_KINDS: readonly PendingChoice['kind'][] = ['oppHandTrainer', 'lookOppHand', 'oppHandBasics', 'oppHandToActive', 'handControl', 'skillHack', 'secretMission'];
const readsOppHand = (c: PendingChoice) => OPP_HAND_KINDS.includes(c.kind) || (c.kind === 'supernatural' && !c.fromDiscard && !c.own && !c.ownDiscard && !c.ownHand && !c.fromPrizes);
/** Bodyguard: the defending player's questions about their own hand (Pull Away, Act Cute, Mental Trash…). */
const OWN_HAND_KINDS: readonly PendingChoice['kind'][] = ['discardFromHand', 'handToDeck', 'shuffleFromHand', 'handToPrize'];

function createContext(
  state: GameState,
  me: PlayerState,
  opp: PlayerState,
  choices: AttackChoices,
  later: (() => void)[],
  source: string,
  { vermilion, flee, attackName, attackSource }: { vermilion?: boolean; flee?: number; attackName?: string; attackSource?: string } = {},
): AttackContext & { finish: () => void } {
  const turn = state.turn;
  const attacker = me.active!;
  const attackerDef = def(state.cards, attacker);
  const log = (text: string, player = me.id) => addLog(state, text, player);
  const sides = [me, opp];
  /** The power of a Pokémon reacting to the attack, while it works (not Asleep etc., no Toxic Gas). */
  const passive = (p: InPlayPokemon) => (powerActive(p, state.cards, sides) ? pokemonPower(p) : undefined);
  /** Parallel City: the attacking player isn't the one it faces, and the attacker is a Grass, Fire or Water Pokémon (20 less). */
  /** Reverse Valley faces this player: their Darkness Pokémon do 10 more to the opponent's Active Pokémon, their Metal Pokémon take 10 less from the opponent's attacks. */
  const reverseValley = (player: PlayerState) => stadiumIs(state, 'Reverse Valley') && activeStadium(state)?.facing === player.id;
  const parallelCity = (d: PokemonCardDef) => stadiumIs(state, 'Parallel City') && !!activeStadium(state)?.facing && activeStadium(state)?.facing !== me.id && (['grass', 'fire', 'water'] as const).some((t) => hasType(d, t));
  /** Frenzy: the attacker does 30 more damage while it's Confused (before Weakness and Resistance), to itself too. */
  const frenzy = () => (attacker.condition === 'confused' && passive(attacker)?.frenzy ? 30 : 0);
  /** A damaged Pokémon of the defending player's reacting (Rough Skin…): an Ability's does nothing to the attacking player's Pokémon with θ Stop. */
  const damagedReacts = (p: InPlayPokemon) => {
    const effect = passive(p);
    if (!effect?.onAttackDamage) return;
    if (effect.ability) withThetaStop(state, opp.id, def(state.cards, p).power?.name ?? 'An Ability', () => effect.onAttackDamage!(ctx, p));
    else effect.onAttackDamage(ctx, p);
  };
  /**
   * An Ability of the attacking player's (the attacker's or any of their Pokémon's) as it bears on what the attack does to
   * `target`: none to one of the opponent's Pokémon with θ Stop (an Ancient Trait: no effect of the opponent's Pokémon's
   * Abilities on it, the user's, 2026-12-13). Older Pokémon Powers and Poké-Bodies, and the defending player's own, still work.
   */
  const reaching = (q: InPlayPokemon, target: InPlayPokemon) => {
    const effect = passive(q);
    const theirs = [opp.active, ...opp.bench].includes(target) && (q === attacker || [me.active, ...me.bench].includes(q));
    return effect?.ability && theirs && thetaStop(state.cards, target) ? undefined : effect;
  };
  const fromAttacker = (target: InPlayPokemon) => reaching(attacker, target);
  /** The players' fields an attack may set (ATTACK_PLAYER_EFFECTS) as the attack began: `finish` records what it set, or puts back what Bodyguard prevents. */
  const playerFieldsBefore = [me, opp].map((p) => ATTACK_PLAYER_EFFECTS.map((f) => p[f]));
  /**
   * As the attack ends: each player field it set is recorded as its effect (`attackEffects`: Pokémon Ranger and Bodyguard
   * remove them), unless it's on the opponent and their Bodyguard works, which puts it back as it was.
   */
  const settlePlayerEffects = () => {
    const guard = bodyguarded(state, opp);
    let prevented = false;
    [me, opp].forEach((p, i) =>
      ATTACK_PLAYER_EFFECTS.forEach((f, j) => {
        const was = playerFieldsBefore[i]![j];
        if (p[f] === was) return;
        if (p === opp && guard) {
          if (was === undefined) delete p[f];
          else (p as unknown as Record<string, unknown>)[f] = was;
          prevented = true;
        } else if (p[f] !== undefined) (p.attackEffects ??= {})[f] = { by: me.id, value: p[f] };
      }),
    );
    if (prevented) log(`${guard}: the attack's effects on your opponent are prevented.`, opp.id);
  };
  /** Bodyguard: whether the opponent's hand is out of the attack's reach (logged once). */
  let handGuardLogged = false;
  const handGuard = () => {
    const guard = bodyguarded(state, opp);
    if (guard && !handGuardLogged) log(`${guard}: the attack's effects on your opponent's hand are prevented.`, opp.id);
    if (guard) handGuardLogged = true;
    return !!guard;
  };
  /** The power of the attacker for what it does to itself (its own protections), whatever it attacks. */
  const selfPassive = passive;
  /** While `hit` works out the damage to the Defending Pokémon: each change to it is noted (traceDamage). */
  let hitting = false;
  /** `after`, noting the change from `before` as `label`'s while hitting the Defending Pokémon. */
  const noted = (label: string, before: number, after: number) => {
    if (hitting && damageSteps && after !== before) damageSteps.push({ label, change: after - before });
    return after;
  };
  /** Neutral Shield: attacks by Evolved Pokémon don't affect it. Safeguard: nor by Pokémon-ex; Wonder Guard: by either (the opponent's). */
  const neutral = (p: InPlayPokemon) => {
    const evolved = isEvolved(state.cards, attacker);
    const theirs = [opp.active, ...opp.bench].includes(p);
    // Beacon Protection, Extra Protection: only while its player has the partner in play.
    const partner = passive(p)?.guardPartner;
    const partnered = !partner || [opp.active, ...opp.bench].some((q) => q && namesMatch(def(state.cards, q).name, partner));
    const from = partnered ? passive(p)?.guardFrom : undefined;
    // Fast Protection: nor by the opponent's Basic Pokémon. Advanced Armor, Psychic Shield: nor, this turn, by the opponent's
    // Evolved Pokémon or Pokémon-ex; Resistance Desert: by their Pokémon-EX.
    // Moon Barrier: nor, this turn, by Dragon Pokémon.
    if (theirs && active(p.effects?.dragonProof, turn) && hasType(attackerDef, 'dragon')) return true;
    // Wonder Ray: nor, this turn, by Pokémon that have an Ability.
    if (theirs && active(p.effects?.abilityProof, turn) && !!pokemonPower(attacker)?.ability) return true;
    if (theirs && ((passive(p)?.basicProof && isBasicInPlay(attackerDef)) || (active(p.effects?.evolvedProof, turn) && evolved) || (active(p.effects?.exProof, turn) && attackerDef.ex) || (active(p.effects?.pokemonEXShield, turn) && !!attackerDef.pokemonEX))) return true;
    // Holy Shield ('dark'): nor by Pokémon with Dark in their names.
    if (from === 'dark') return theirs && /\bDark\b/.test(attackerDef.name);
    // Mysterious Shard: nothing from the opponent's Pokémon-ex's attacks.
    if (theirs && attackerDef.ex && toolNamed(state.cards, p, 'Mysterious Shard')) return true;
    // Solid Shell (Cloyster δ): nothing from the opponent's attacks to its player's Benched δ Pokémon.
    if (theirs && opp.bench.includes(p) && isDelta(state.cards, p) && [opp.active, ...opp.bench].some((q) => q && passive(q)?.deltaBenchShield)) return true;
    // Reactive Shield: the player's Tentacruel, while one with a React Energy card attached has it working, from Pokémon-ex.
    if (theirs && attackerDef.ex && namesMatch(def(state.cards, p).name, 'Tentacruel') && [opp.active, ...opp.bench].some((q) => q && passive(q)?.reactiveShield && hasReact(q, state.cards))) return true;
    // Safeguard (Black & White series): only Pokémon-EX, never Pokémon-ex (agreed).
    if (from === 'pokemonEX') return theirs && !!attackerDef.pokemonEX;
    // Bright Down ('ability'): nor by Pokémon with Abilities. Silver Mirror (not on a Pokémon-EX): nor by Team Plasma Pokémon.
    if (from === 'ability') return theirs && !!pokemonPower(attacker)?.ability;
    // Renegade Pulse ('mega'): nor by Mega Evolution Pokémon (Primal Reversion too).
    if (from === 'mega') return theirs && attackerDef.stage === 'mega';
    // Luminous Barrier ('gxOrEX'): nor by Pokémon-GX or Pokémon-EX (never Pokémon-ex).
    if (from === 'gxOrEX') return theirs && (isPokemonGX(attackerDef) || !!attackerDef.pokemonEX);
    // Smug Face ('smugFace'): nor by TAG TEAM Pokémon, Ultra Beasts, or Pokémon with a Special Energy card attached.
    if (from === 'smugFace') return theirs && (!!attackerDef.tagTeam || isUltraBeast(attackerDef) || attacker.energy.some((e) => isSpecialEnergy(state.cards, e)));
    // Iceberg Shield ('stage2', with its partner Regirock): nor by Stage 2 Pokémon.
    if (from === 'stage2') return theirs && attackerDef.stage === 'stage2';
    if (theirs && !def(state.cards, p).pokemonEX && toolNamed(state.cards, p, 'Silver Mirror') && isPlasmaPokemon(state.cards, attacker)) return true;
    // Neutral Shield: the opponent's Evolved Pokémon only ("excluding your own"; the XY print's "your opponent's Evolution Pokémon").
    return (evolved && theirs && !!passive(p)?.neutralShield) || (!!from && theirs && (!!attackerDef.ex || (from === 'evolvedOrEx' && evolved)));
  };
  /** Flee: the Defending Pokémon that took damage and switches out once the attack is over; nothing else the attack does affects it. */
  let fled: InPlayPokemon | null = null;
  /** [Quicken]: attacks do nothing to `owner`'s Pokémon with Unown in their names this turn. */
  const quickened = (p: InPlayPokemon, owner: PlayerState) => active(owner.quickenUntil, turn) && def(state.cards, p).name.includes('Unown');
  /**
   * Whether the attack can't affect this Pokémon of `owner`, without flipping for Transparency: it fled, Barrier
   * or Agility, Neutral Shield, Quicken, or (benched) Protective Flame or Aurora Veil.
   */
  const immune = (p: InPlayPokemon, owner: PlayerState) =>
    p === fled ||
    active(p.effects?.preventAll, turn) ||
    neutral(p) ||
    quickened(p, owner) ||
    (owner.active !== p && !!benchShielded(owner, state.cards, sides, turn)) ||
    // Metal Fortress: the player's working Bronzong keeps the opponent's attacks off their Benched Pokémon.
    (owner === opp && owner.active !== p && [owner.active, ...owner.bench].some((q) => q && passive(q)?.metalFortress)) ||
    // Sky Pillar (Stadium): the opponent's attacks do nothing to Benched Pokémon, either player's.
    (owner === opp && owner.active !== p && stadiumIs(state, 'Sky Pillar')) ||
    // Force Canceler: the player's working Active Pokémon with it keeps every effect of the opponent's GX attacks off their Pokémon.
    (owner === opp && !!attackName && isGXAttack({ name: attackName }) && !!owner.active && !!passive(owner.active)?.forceCanceler) ||
    // UNSEEN: the player's Unown U on the Bench keeps the opponent's attacks off their Benched Unown.
    (owner === opp && owner.active !== p && def(state.cards, p).name.startsWith('Unown') && owner.bench.some((q) => q && passive(q)?.unseen));
  /** Vermilion City Gym's 10 more damage, done once. */
  let vermilionBonus = vermilion === true;
  const transparency = new Map<string, boolean>();
  /** Transparency: the first time this attack does anything to the Pokémon, a flip; heads prevents all its effects on it. */
  const transparent = (p: InPlayPokemon, owner: PlayerState) => {
    // Fluff: only against the opponent's attack, with a damage counter on it.
    const fluff = !!passive(p)?.fluff && owner === opp && p.damage >= 10;
    if (!passive(p)?.transparency && !fluff) return false;
    if (!transparency.has(p.card.uid)) transparency.set(p.card.uid, flipCoin(state, fluff ? 'Fluff' : 'Transparency', owner.id));
    return transparency.get(p.card.uid)!;
  };
  /**
   * Time Shard: the opponent's attack's damage is Knocking out `p` (of `owner`): it's marked for resolveKnockouts, which
   * returns its basic Energy cards. With more than 2, its owner picks up to 2 once the attack is over (agreed).
   */
  const shard = (p: InPlayPokemon, owner: PlayerState) => {
    if (owner !== opp || p.timeShard || p.damage < def(state.cards, p).hp || !toolNamed(state.cards, p, 'Time Shard')) return;
    const basic = p.energy.filter((e) => !e.provides && isBasicEnergy(lookupCard(state.cards, e.defId)));
    if (basic.length <= 2) {
      p.timeShard = true;
      return;
    }
    p.timeShard = 'asked';
    const target: Target = owner.active === p ? 'active' : owner.bench.indexOf(p);
    (state.queuedChoices ??= []).push({ player: owner.id, source: 'Time Shard', kind: 'discardAttached', target, toHand: true, count: 2, optional: true });
  };
  /** Kabuto Armor: attack damage to it is halved, rounded down to the nearest 10, after everything else. */
  const armor = (p: InPlayPokemon, damage: number, owner: PlayerState) => {
    // Steel Slash: no damage to it from a Pokémon-EX's attack for a while. Plasma Steel (its player's): none to their Metal Pokémon from the opponent's Pokémon-EX.
    // Miraculous Scales: none to it from the opponent's Pokémon-EX.
    const scales = owner === opp && !!passive(p)?.miraculousScales;
    const steel = damage > 0 && !!attackerDef.pokemonEX && (active(p.effects?.pokemonEXProof, turn) || scales || (owner === opp && hasType(def(state.cards, p), 'metal') && [owner.active, ...owner.bench].some((q) => q && passive(q)?.plasmaSteel)));
    if (steel) {
      log(`The damage to ${pokemonName(state, p)} from a Pokémon-EX was prevented.`, owner.id);
      return noted(active(p.effects?.pokemonEXProof, turn) ? 'Prevented by an earlier attack' : scales ? 'Miraculous Scales' : 'Plasma Steel', damage, 0);
    }
    if (damage <= 0 || !passive(p)?.halvesDamage) return damage;
    log(`Kabuto Armor halved the damage to ${pokemonName(state, p)}.`, owner.id);
    return noted('Kabuto Armor', damage, Math.floor(damage / 20) * 10);
  };
  /**
   * Effects on the defender are blocked by Barrier and Agility, and by Transparency on heads. Read
   * live: Lure and Whirlwind change the defender.
   */
  const shielded = () =>
    active(opp.active?.effects?.preventAll, turn) ||
    (!!opp.active &&
      (opp.active === fled ||
        // Force Canceler: nothing from the opponent's GX attacks while it's the Active Pokémon.
        (!!attackName && isGXAttack({ name: attackName }) && !!passive(opp.active)?.forceCanceler) ||
        neutral(opp.active) ||
        quickened(opp.active, opp) ||
        transparent(opp.active, opp) ||
        (airy(opp.active) && evolvedFromName(state.cards, opp.active, 'Mime Jr.')) ||
        (!!passive(opp.active)?.potShell && attacker.energy.some((e) => isSpecialEnergy(state.cards, e))) ||
        // Marvel Scale: nothing from the opponent's Pokémon LV.X.
        (!!passive(opp.active)?.marvelScale && attackerDef.stage === 'levelUp') ||
        // Psybarrier: nothing from the opponent's Pokémon that aren't Evolved Pokémon.
        (!!passive(opp.active)?.psybarrier && !isEvolved(state.cards, attacker)) ||
        // Marvel Shell: nothing from a Pokémon with a Poké-Power or Poké-Body. Marvel Eyes: nothing from a Pokémon LV.X to Lunatone and Solrock, with both in play.
        (!!passive(opp.active)?.marvelShell && hasPowerOrBody(state.cards, attacker)) ||
        (attackerDef.stage === 'levelUp' && ['Lunatone', 'Solrock'].some((n) => namesMatch(def(state.cards, opp.active!).name, n)) && [opp.active, ...opp.bench].some((q) => q && passive(q)?.marvelEyes) && [opp.active, ...opp.bench].some((q) => q && namesMatch(def(state.cards, q).name, 'Solrock'))) ||
        // Wild Guard: nothing from a Pokémon SP. Metal Barrier: nothing from a Pokémon LV.X for a while.
        (!!passive(opp.active)?.wildGuard && isPokemonSP(attackerDef.name)) ||
        (attackerDef.stage === 'levelUp' && active(opp.active.effects?.lvxProof, turn)) ||
        // Camouflage Pattern: nothing from an attacker with 2 or more Special Conditions.
        (!!passive(opp.active)?.camouflagePattern && conditionCount(attacker) >= 2) ||
        // Poison Enzyme: nothing from a Poisoned attacker.
        (!!passive(opp.active)?.poisonEnzyme && !!attacker.poison) ||
        // Night Spin: nothing from an attacker with 2 Energy or less attached.
        (active(opp.active.effects?.nightSpin, turn) && energyPool(attacker, state.cards).length <= 2) ||
        // Moonlight Fang: nothing from a Pokémon with a Poké-Power or Poké-Body for a while.
        (active(opp.active.effects?.moonlightFang, turn) && hasPowerOrBody(state.cards, attacker))));
  /**
   * Solar Revelation (any Energy attached) and Mystic Heart (Metal Energy attached), of the Defending player's: the name of the
   * one keeping the attack's effects but damage off `p`, one of their Pokémon, or null.
   */
  const revelation = (p: InPlayPokemon) => {
    for (const q of [opp.active, ...opp.bench]) {
      const kind = q ? passive(q)?.solarRevelation : undefined;
      if (!kind || !(kind === true ? p.energy.length > 0 : energyPool(p, state.cards).some((e) => counts(e, kind)))) continue;
      return def(state.cards, q!).power?.name ?? 'Solar Revelation';
    }
    return null;
  };
  /** Airy Wall works against this attack: the attacker has 2 or fewer Energy cards attached. */
  const airy = (p: InPlayPokemon) => !!passive(p)?.airyWall && attacker.energy.filter((e) => !e.provides).length <= 2;
  /** Shielded, or Crystal Body or Light Wave: the attack does nothing to the Defending Pokémon but damage. Logs why. */
  const untouchable = () => {
    // Darkness Veil: Crystal Body with Darkness Energy attached.
    const veil = opp.active && passive(opp.active)?.crystalBodyWith;
    // Dragon Aura's condition; Holon Energy WP with a basic Water Energy card attached.
    const veiled =
      (!!veil && energyPool(opp.active!, state.cards).some((e) => counts(e, veil))) ||
      (!!opp.active && (!!passive(opp.active)?.crystalBodyWhen?.(opp.active, state.cards) || holonWith(opp.active, state.cards, 'WP', 'water')));
    // Unown G's GUARD: attached as a Pokémon Tool, nothing but damage.
    const guarded = !!opp.active?.attached?.some((a) => a.equip && lookupCard(state.cards, a.card.defId).name === 'Unown G');
    // Solar Revelation: nothing but damage to any of its player's Pokémon with Energy attached (the Defending one here, the Bench in ctx.canAffect).
    // Wind Charm: nothing but damage to any of them, while its Pokémon is the Active one.
    const revealed = (!!opp.active && !!revelation(opp.active)) || (!!opp.active && !!passive(opp.active)?.windCharm);
    // Wonder Energy: nothing but damage to the Fairy Pokémon it's on (onlyType discards it from any other).
    const wonder = !!opp.active && energyCount(state.cards, opp.active, 'Wonder Energy') > 0;
    // Bent Spoon: nothing but damage to the Pokémon it's attached to.
    const spoon = !!opp.active && toolNamed(state.cards, opp.active, 'Bent Spoon');
    const crystal = !!opp.active && (!!passive(opp.active)?.crystalBody || veiled || guarded || revealed || wonder || spoon || active(opp.active.effects?.effectProof, turn));
    if (!shielded() && !crystal) return false;
    log(crystal && !shielded() ? `The attack's effects other than damage don't affect ${ctx.defenderDef.name}.` : `${ctx.defenderDef.name} is protected from the attack's effects.`, opp.id);
    return true;
  };
  /** Charity: how much more damage the attack may do to the Defending Pokémon. */
  let capLeft = choices.damageCap !== undefined && choices.damageCap >= 0 ? choices.damageCap : Infinity;
  /** Bench Guard: once the attack is over, the owner of a damaged benched Pokémon may move 10 of the damage to a benched Brock's Rhydon. */
  const benchGuard = (owner: PlayerState, p: InPlayPokemon) => {
    const target = owner.bench.indexOf(p);
    const guard = owner.bench.findIndex((q) => q && q !== p && passive(q)?.benchGuard);
    if (target >= 0 && guard >= 0) (state.queuedChoices ??= []).push({ player: owner.id, source: 'Bench Guard', kind: 'benchGuard', target, guard });
  };
  /** Intimidating Fang: while the opponent's Active Pokémon has it, the attack does less to any of their Pokémon (before Weakness and Resistance). */
  const intimidated = (amount: number, owner: PlayerState) => {
    const guard = owner.active ? passive(owner.active) : undefined;
    // Lazy Aura: only against the opponent's Pokémon-ex (agreed: the Bench too, as Intimidating Fang).
    // Craggy Face: only against the opponent's Stage 2 Evolved Pokémon.
    const craggy = attackerDef.stage === 'stage2' && attacker.evolvedFrom.length ? (guard?.stage2Less ?? 0) : 0;
    const less = (guard?.intimidatingFang ?? 0) + (attackerDef.ex ? (guard?.exAura ?? 0) : 0) + craggy;
    if (!less || amount <= 0) return amount;
    log(`${def(state.cards, owner.active!).power!.name} reduced the damage by ${less}.`, owner.id);
    return Math.max(0, amount - less);
  };
  /** Shell Armor: 10 less attack damage. Strange Barrier: an attack by a Basic Pokémon does 10 instead of 20 or more. */
  const barriers = (p: InPlayPokemon, damage: number, owner: PlayerState) => {
    const body = passive(p);
    // Unown W's WALL: its player's Active Unown W makes the opponent's attacks do 10 less to each of their Pokémon.
    const wall = owner.active ? passive(owner.active)?.wall : undefined;
    if (damage > 0 && owner === opp && wall) {
      damage = noted(def(state.cards, owner.active!).power?.name ?? 'WALL', damage, Math.max(0, damage - wall));
      log(`${def(state.cards, owner.active!).power?.name ?? 'WALL'} reduced the damage to ${pokemonName(state, p)} by ${wall}.`, owner.id);
    }
    // Rock Wall: each of its player's working ones, 10 less from the opponent's attacks to each of their Pokémon (adding up).
    const rockWall = owner === opp ? [owner.active, ...owner.bench].reduce((n, q) => n + (q ? (passive(q)?.rockWall ?? 0) : 0), 0) : 0;
    if (damage > 0 && rockWall) {
      damage = noted('Rock Wall', damage, Math.max(0, damage - rockWall));
      log(`Rock Wall reduced the damage to ${pokemonName(state, p)} by ${rockWall}.`, owner.id);
    }
    // Protect Wing: 20 less from the opponent's Stage 2 Pokémon.
    if (damage > 0 && owner === opp && owner.active && passive(owner.active)?.protectWing && attackerDef.stage === 'stage2') {
      damage = noted('Protect Wing', damage, Math.max(0, damage - 20));
      log(`Protect Wing reduced the damage to ${pokemonName(state, p)} by 20.`, owner.id);
    }
    // Diamond Force: while its Pokémon stays the Active one, no damage to its player's Pokémon from the opponent's Pokémon-EX.
    if (damage > 0 && owner === opp && attackerDef.pokemonEX && owner.active && active(owner.active.effects?.diamondForce, turn)) {
      log(`Diamond Force prevented the damage to ${pokemonName(state, p)}.`, owner.id);
      return noted('Diamond Force', damage, 0);
    }
    // Cotton Spore: on its owner's heads, no damage from the opponent's attack. Smooth Coat, an Ability, the same from any
    // attack, its own player's too (the user's, 2026-10-26: it doesn't say whose).
    const spore = def(state.cards, p).power?.name ?? 'Cotton Spore';
    if (damage > 0 && body?.cottonSpore && (owner === opp || body.ability) && flipCoin(state, spore, owner.id)) {
      log(`${spore} prevented the damage to ${pokemonName(state, p)}.`, owner.id);
      return noted(spore, damage, 0);
    }
    // Afterimage Strike: through the opponent's next turn, their attack's damage to it is prevented on its owner's heads.
    if (damage > 0 && owner === opp && active(p.effects?.afterimage, turn) && flipCoin(state, 'Afterimage Strike', owner.id)) {
      log(`Afterimage Strike prevented the damage to ${pokemonName(state, p)}.`, owner.id);
      return noted('Afterimage Strike', damage, 0);
    }
    if (damage > 0 && owner === opp && body) {
      // Steel Coating: 10 less for each Metal Energy attached, 20 at most.
      const steel = body.steelCoating ? Math.min(20, 10 * energyPool(p, state.cards).filter((e) => counts(e, 'metal')).length) : 0;
      if (steel) {
        damage = noted('Steel Coating', damage, Math.max(0, damage - steel));
        log(`Steel Coating reduced the damage to ${pokemonName(state, p)} by ${steel}.`, owner.id);
      }
      // Honeycomb Defender: 40 less with 6 or more damage counters on it.
      if (body.honeycomb && p.damage >= 60 && damage > 0) {
        damage = noted('Honeycomb Defender', damage, Math.max(0, damage - 40));
        log(`Honeycomb Defender reduced the damage to ${pokemonName(state, p)} by 40.`, owner.id);
      }
      // Fossil Armor: no damage of 60 or less.
      if (body.fossilArmor && damage > 0 && damage <= 60) {
        log(`Fossil Armor prevented the damage to ${pokemonName(state, p)}.`, owner.id);
        return noted('Fossil Armor', damage, 0);
      }
      // Pot Shell: no damage from an attacker with a Special Energy card attached.
      if (body.potShell && attacker.energy.some((e) => isSpecialEnergy(state.cards, e))) {
        log(`Pot Shell prevented the damage to ${pokemonName(state, p)}.`, owner.id);
        return noted('Pot Shell', damage, 0);
      }
      // Mighty Shield (an Ability): the same, damage only (its effects still happen).
      if (body.mightyShield && attacker.energy.some((e) => isSpecialEnergy(state.cards, e))) {
        log(`Mighty Shield prevented the damage to ${pokemonName(state, p)}.`, owner.id);
        return noted('Mighty Shield', damage, 0);
      }
      // High Density Armor: with no damage on it, its `fullHpGuard` less after Weakness and Resistance.
      if (body.fullHpGuard && !p.damage && damage > 0) {
        damage = noted(def(state.cards, p).power?.name ?? 'Less damage', damage, Math.max(0, damage - body.fullHpGuard));
        log(`${def(state.cards, p).power?.name ?? 'An Ability'} reduced the damage to ${pokemonName(state, p)} by ${body.fullHpGuard}.`, owner.id);
      }
      // Trash Cloak (with a Pokémon Tool attached), Camouflage (a basic Energy card of the attacker's type attached), Cotton Balloon
      // (with Grass Energy attached, against an Evolved Pokémon): less after Weakness and Resistance.
      const trash = body.trashCloak && (p.attached ?? []).some((a) => a.tool) ? 20 : 0;
      const camo = body.camouflage && p.energy.some((e) => !e.provides && isBasicEnergy(lookupCard(state.cards, e.defId)) && typesOf(attackerDef).some((t) => isEnergyCardOf(e, state.cards, t))) ? 40 : 0;
      const balloon = body.cottonBalloon && isEvolved(state.cards, attacker) && energyPool(p, state.cards).some((e) => counts(e, 'grass')) ? 20 : 0;
      const less = trash + camo + balloon;
      if (less) {
        damage = noted(def(state.cards, p).power?.name ?? 'Less damage', damage, Math.max(0, damage - less));
        log(`${def(state.cards, p).power?.name ?? 'A Poké-Body'} reduced the damage to ${pokemonName(state, p)} by ${less}.`, owner.id);
      }
    }
    // Hard Cocoon: the opponent's attack, on its owner's heads, does a set amount less. Solid Rock, an Ability, any attack (the user's).
    const cocoon = passive(p)?.hardCocoon;
    const cocoonName = def(state.cards, p).power?.name ?? 'Hard Cocoon';
    if (damage > 0 && cocoon && (owner === opp || passive(p)?.ability) && flipCoin(state, cocoonName, owner.id)) {
      damage = Math.max(0, damage - cocoon);
      log(`${cocoonName} reduced the damage to ${pokemonName(state, p)} by ${cocoon}.`, owner.id);
    }
    // Time Circle: no damage from the opponent's Stage 1 or Stage 2 Pokémon for a while.
    if (damage > 0 && owner !== me && active(p.effects?.timeCircle, turn) && (attackerDef.stage === 'stage1' || attackerDef.stage === 'stage2')) {
      damage = noted('Time Circle', damage, 0);
      log(`Time Circle prevented the damage to ${pokemonName(state, p)}.`, owner.id);
    }
    // Crystal Ray: no damage from the opponent's Evolved Pokémon for a while.
    if (damage > 0 && owner !== me && active(p.effects?.evolvedDamageProof, turn) && isEvolved(state.cards, attacker)) {
      damage = noted('Crystal Ray', damage, 0);
      log(`The damage to ${pokemonName(state, p)} from an Evolution Pokémon was prevented.`, owner.id);
    }
    // Verdict-GX: no damage from the opponent's Pokémon-GX and Pokémon-EX for a while. Mist Guard: from Dragon Pokémon.
    if (damage > 0 && owner !== me && active(p.effects?.gxOrEXDamageProof, turn) && (isPokemonGX(attackerDef) || !!attackerDef.pokemonEX)) {
      damage = noted('Verdict-GX', damage, 0);
      log(`The damage to ${pokemonName(state, p)} from a Pokémon-GX or Pokémon-EX was prevented.`, owner.id);
    }
    // Paranormal: no damage from Ultra Beasts for a while.
    if (damage > 0 && owner !== me && active(p.effects?.ultraBeastDamageProof, turn) && isUltraBeast(attackerDef)) {
      damage = noted('Paranormal', damage, 0);
      log(`The damage to ${pokemonName(state, p)} from an Ultra Beast was prevented.`, owner.id);
    }
    // Tag Purge: no damage from TAG TEAM Pokémon for a while.
    if (damage > 0 && owner !== me && active(p.effects?.tagTeamDamageProof, turn) && !!attackerDef.tagTeam) {
      damage = noted('Tag Purge', damage, 0);
      log(`The damage to ${pokemonName(state, p)} from a TAG TEAM Pokémon was prevented.`, owner.id);
    }
    if (damage > 0 && owner !== me && active(p.effects?.dragonDamageProof, turn) && hasType(attackerDef, 'dragon')) {
      damage = noted('Mist Guard', damage, 0);
      log(`The damage to ${pokemonName(state, p)} from a Dragon Pokémon was prevented.`, owner.id);
    }
    // Poison Enzyme (Steam Siege's): no damage from the opponent's Poisoned Pokémon (the attack's effects still happen).
    if (damage > 0 && owner === opp && !!attacker.poison && passive(p)?.poisonedDamageProof) {
      damage = noted('Poison Enzyme', damage, 0);
      log(`Poison Enzyme prevented the damage to ${pokemonName(state, p)}.`, owner.id);
    }
    // Water Bubble: no damage from the opponent's Pokémon of a type (the attack's effects still happen).
    const proofType = passive(p)?.typeDamageProof;
    if (damage > 0 && owner === opp && proofType && hasType(attackerDef, proofType)) {
      damage = noted(def(state.cards, p).power?.name ?? 'Prevented', damage, 0);
      log(`${def(state.cards, p).power?.name ?? 'An Ability'} prevented the damage to ${pokemonName(state, p)}.`, owner.id);
    }
    // Protective Shell: no damage from the opponent's Pokémon with 2 or fewer Energy attached (Energy provided).
    if (damage > 0 && owner === opp && passive(p)?.protectiveShell && energyPool(attacker, state.cards).length <= 2) {
      damage = noted('Protective Shell', damage, 0);
      log(`Protective Shell prevented the damage to ${pokemonName(state, p)}.`, owner.id);
    }
    // Hard Shell Evolution: no damage from the opponent's attacks for a while.
    if (damage > 0 && owner === opp && active(p.effects?.damageProof, turn)) {
      damage = noted('Hard Shell Evolution', damage, 0);
      log(`The damage to ${pokemonName(state, p)} was prevented.`, owner.id);
    }
    // Lusamine ◇: no damage to its player's Ultra Beasts from attacks for a while.
    if (damage > 0 && active(owner.ultraBeastGuardUntil, turn) && isUltraBeast(def(state.cards, p))) {
      damage = noted('Lusamine ◇', damage, 0);
      log(`Lusamine ◇ prevented the damage to ${pokemonName(state, p)}.`, owner.id);
    }
    // A Fairy Charm: no damage to its Fairy Pokémon from the opponent's Pokémon-GX and Pokémon-EX of its type.
    const charm = owner === opp ? toolsOf(state.cards, p).find((t) => charmGuards(state.cards, t.name, p, attacker)) : undefined;
    if (damage > 0 && charm) {
      damage = noted(charm.name, damage, 0);
      log(`${charm.name} prevented the damage to ${pokemonName(state, p)}.`, owner.id);
    }
    // Wonder Lock: Klefki attached as a Pokémon Tool, no damage from the opponent's Mega Evolution Pokémon.
    if (damage > 0 && owner === opp && attackerDef.stage === 'mega' && toolNamed(state.cards, p, 'Klefki')) {
      damage = noted('Wonder Lock', damage, 0);
      log(`Wonder Lock prevented the damage to ${pokemonName(state, p)}.`, owner.id);
    }
    // Fairy Charm UB: no damage to its Fairy Pokémon from the opponent's Ultra Beast Pokémon-GX and Pokémon-EX.
    if (damage > 0 && owner === opp && toolNamed(state.cards, p, 'Fairy Charm UB') && hasType(def(state.cards, p), 'fairy') && isUltraBeast(attackerDef) && (isPokemonGX(attackerDef) || !!attackerDef.pokemonEX)) {
      damage = noted('Fairy Charm UB', damage, 0);
      log(`Fairy Charm UB prevented the damage to ${pokemonName(state, p)}.`, owner.id);
    }
    // Heavy Bumper: 10 less from the opponent's attack for each Colorless in their Active Pokémon's Retreat Cost.
    const bumped = damage > 0 && owner === opp && passive(p)?.heavyBumper && me.active ? 10 * retreatCost(me.active, state.cards, [me, opp], activeStadium(state)?.card) : 0;
    if (bumped) {
      damage = noted('Heavy Bumper', damage, Math.max(0, damage - bumped));
      log(`Heavy Bumper reduced the damage to ${pokemonName(state, p)} by ${bumped}.`, owner.id);
    }
    // Lonely Bone: 20 less from the opponent's attacks for each Marowak in its player's discard pile.
    const bones = owner !== me && passive(p)?.lonelyBone ? owner.discard.filter((c) => namesMatch(lookupCard(state.cards, c.defId).name, 'Marowak')).length : 0;
    if (damage > 0 && bones) {
      damage = noted('Lonely Bone', damage, Math.max(0, damage - 20 * bones));
      log(`Lonely Bone reduced the damage to ${pokemonName(state, p)} by ${20 * bones}.`, owner.id);
    }
    // Red Armor: no damage from the opponent's Pokémon with a Special Energy card attached.
    if (damage > 0 && owner !== me && passive(p)?.redArmor && attacker.energy.some((e) => isSpecialEnergy(state.cards, e))) {
      damage = noted('Red Armor', damage, 0);
      log(`Red Armor prevented the damage to ${pokemonName(state, p)}.`, owner.id);
    }
    // Light's End: no damage from attacks by Pokémon of its type (Colorless), whoever's.
    const proofFrom = passive(p)?.damageProofFrom;
    if (damage > 0 && proofFrom && hasType(attackerDef, proofFrom)) {
      damage = noted(def(state.cards, p).power!.name, damage, 0);
      log(`${def(state.cards, p).power!.name} prevented the damage to ${pokemonName(state, p)}.`, owner.id);
    }
    if (damage > 0 && passive(p)?.shellArmor) {
      damage = noted('Shell Armor', damage, Math.max(0, damage - 10));
      log(`Shell Armor reduced the damage to ${pokemonName(state, p)} by 10.`, owner.id);
    }
    // Cloudy Sky: 10 less to its player's Grass and Fire Pokémon.
    if (damage > 0 && (hasType(def(state.cards, p), 'grass') || hasType(def(state.cards, p), 'fire')) && [owner.active, ...owner.bench].some((q) => q && passive(q)?.cloudySky)) {
      damage = noted('Cloudy Sky', damage, Math.max(0, damage - 10));
      log(`Cloudy Sky reduced the damage to ${pokemonName(state, p)} by 10.`, owner.id);
    }
    // Power of Nature: no damage from the opponent's Ultra Beasts to its player's Pokémon with Grass Energy attached.
    if (damage > 0 && owner !== me && isUltraBeast(attackerDef) && energyPool(p, state.cards).some((e) => counts(e, 'grass')) && [owner.active, ...owner.bench].some((q) => q && passive(q)?.powerOfNature)) {
      damage = noted('Power of Nature', damage, 0);
      log(`Power of Nature prevented the damage to ${pokemonName(state, p)}.`, owner.id);
    }
    // Ultra Wall: 10 less from the opponent's attacks to its player's Ultra Beasts, for each.
    const ultraWall = owner !== me && isUltraBeast(def(state.cards, p)) ? [owner.active, ...owner.bench].reduce((n, q) => n + ((q && passive(q)?.ultraWall) || 0), 0) : 0;
    if (damage > 0 && ultraWall) {
      damage = noted('Ultra Wall', damage, Math.max(0, damage - ultraWall));
      log(`Ultra Wall reduced the damage to ${pokemonName(state, p)} by ${ultraWall}.`, owner.id);
    }
    // Dusty Defense: 30 less from the opponent's attacks to its player's Pokémon while it's their Active Pokémon. Armor of the
    // Sunne (only 1): 50 less to its player's Solgaleo and Lunala while they have a Lunala in play.
    const dusty = owner !== me && !!owner.active && !!passive(owner.active)?.dustyDefense ? 30 : 0;
    const sunne = owner !== me && ['Solgaleo', 'Lunala'].some((n) => namesMatch(def(state.cards, p).name, n)) && [owner.active, ...owner.bench].some((q) => q && namesMatch(def(state.cards, q).name, 'Lunala')) && [owner.active, ...owner.bench].some((q) => q && passive(q)?.armorOfTheSunne) ? 50 : 0;
    if (damage > 0 && dusty + sunne) {
      damage = noted(dusty ? 'Dusty Defense' : 'Armor of the Sunne', damage, Math.max(0, damage - dusty - sunne));
      log(`The damage to ${pokemonName(state, p)} was reduced by ${dusty + sunne}.`, owner.id);
    }
    // Hair Wall: less from the opponent's attacks to its player's Pokémon of its type, for each. Full Metal Wall-GX: 30 less to
    // its player's Metal Pokémon for the rest of the game.
    const pDef = def(state.cards, p);
    // Blanket Weaver (`once`): only 1 of its name. Tag Coach (`tagTeam`): to its player's TAG TEAM Pokémon, for each.
    const walls = new Map<string, number>();
    if (owner !== me) for (const q of [owner.active, ...owner.bench]) {
      const w = q ? passive(q)?.typeWall : undefined;
      if (!q || !w || !(w.tagTeam ? !!pDef.tagTeam : !!w.type && hasType(pDef, w.type))) continue;
      const label = def(state.cards, q).power?.name ?? 'Hair Wall';
      walls.set(label, w.once ? Math.max(walls.get(label) ?? 0, w.amount) : (walls.get(label) ?? 0) + w.amount);
    }
    const metalWall = owner !== me && hasType(pDef, 'metal') ? (owner.fullMetalWall ?? 0) : 0;
    for (const [label, less] of [...walls, ['Full Metal Wall-GX', metalWall] as const]) {
      if (damage <= 0 || !less) continue;
      damage = noted(label, damage, Math.max(0, damage - less));
      log(`${label} reduced the damage to ${pokemonName(state, p)} by ${less}.`, owner.id);
    }
    // Metal Core Barrier: 70 less to its Metal Pokémon from the opponent's attacks. Fairy Charm Ability: no damage to its Fairy
    // Pokémon from the opponent's Pokémon-GX and -EX that have Abilities (the typed Fairy Charms, Lightning too, are charmGuards').
    if (damage > 0 && owner !== me && hasType(pDef, 'metal') && toolNamed(state.cards, p, 'Metal Core Barrier')) {
      damage = noted('Metal Core Barrier', damage, Math.max(0, damage - 70));
      log(`Metal Core Barrier reduced the damage to ${pokemonName(state, p)} by 70.`, owner.id);
    }
    const abilityCharm = owner !== me && hasType(pDef, 'fairy') && (isPokemonGX(attackerDef) || !!attackerDef.pokemonEX) && toolNamed(state.cards, p, 'Fairy Charm Ability') && !!attackerDef.power && !!pokemonPower(attacker)?.ability;
    if (damage > 0 && abilityCharm) {
      damage = noted('Fairy Charm Ability', damage, 0);
      log(`Fairy Charm Ability prevented the damage to ${pokemonName(state, p)}.`, owner.id);
    }
    // Root Protector: a set amount less from the opponent's Pokémon that isn't an Evolved Pokémon.
    const root = passive(p)?.unevolvedGuard;
    if (damage > 0 && root && owner !== me && !isEvolved(state.cards, attacker)) {
      damage = noted(def(state.cards, p).power!.name, damage, Math.max(0, damage - root));
      log(`${def(state.cards, p).power!.name} reduced the damage to ${pokemonName(state, p)} by ${root}.`, owner.id);
    }
    // Sweet Sleeping Face: no damage from attacks while it's Asleep.
    if (damage > 0 && p.condition === 'asleep' && passive(p)?.sleepingFace) {
      damage = noted('Sweet Sleeping Face', damage, 0);
      log(`Sweet Sleeping Face prevented the damage to ${pokemonName(state, p)}.`, owner.id);
    }
    // Aqua Mirage: no damage from the opponent's attack while its player's hand is empty.
    if (damage > 0 && owner !== me && passive(p)?.aquaMirage && !owner.hand.length) {
      damage = noted('Aqua Mirage', damage, 0);
      log(`Aqua Mirage prevented the damage to ${pokemonName(state, p)}.`, owner.id);
    }
    // Dense Body: 20 less from a Basic Pokémon's attack (not a Baby Pokémon's).
    const guarded = passive(p)?.basicGuard;
    if (damage > 0 && guarded && isBasicInPlay(attackerDef) && !attackerDef.baby) {
      damage = noted(def(state.cards, p).power!.name, damage, Math.max(0, damage - guarded));
      log(`${def(state.cards, p).power!.name} reduced the damage to ${pokemonName(state, p)} by ${guarded}.`, owner.id);
    }
    // Intimidating Mane: no damage from the opponent's Basic Pokémon's attacks.
    if (damage > 0 && owner === opp && passive(p)?.basicDamageProof && isBasicInPlay(attackerDef)) {
      damage = noted(def(state.cards, p).power!.name, damage, 0);
      log(`${def(state.cards, p).power!.name} prevented the damage to ${pokemonName(state, p)}.`, owner.id);
    }
    // Flash Ray: no damage from Basic Pokémon's attacks for a while (either player's).
    if (damage > 0 && active(p.effects?.basicDamageProof, turn) && isBasicInPlay(attackerDef)) {
      damage = noted('Prevented by an earlier attack', damage, 0);
      log(`The damage to ${pokemonName(state, p)} from a Basic Pokémon was prevented.`, owner.id);
    }
    // Thick Shell: a set amount less from an Evolved Pokémon's attack.
    const shell = passive(p)?.evolvedGuard;
    if (damage > 0 && shell && isEvolved(state.cards, attacker)) {
      damage = noted(def(state.cards, p).power!.name, damage, Math.max(0, damage - shell));
      log(`${def(state.cards, p).power!.name} reduced the damage to ${pokemonName(state, p)} by ${shell}.`, owner.id);
    }
    // Energy Guard: a set amount less from the opponent's attack, with a basic Energy card attached.
    const energyGuard = passive(p)?.energyGuard;
    if (damage > 0 && energyGuard && owner === opp && p.energy.some((e) => !e.provides && isBasicEnergy(lookupCard(state.cards, e.defId)))) {
      damage = Math.max(0, damage - energyGuard);
      log(`Energy Guard reduced the damage to ${pokemonName(state, p)} by ${energyGuard}.`, owner.id);
    }
    // Ice Shield: a set amount less from the opponent's attack for its player's Pokémon of its type with Energy of that type attached, each one adding up.
    const shields = owner === opp ? [owner.active, ...owner.bench].flatMap((q) => (q && passive(q)?.allyGuardWith ? [passive(q)!.allyGuardWith!] : [])) : [];
    const iced = shields.reduce((n, g) => n + (hasType(def(state.cards, p), g.type) && energyPool(p, state.cards).some((e) => counts(e, g.type)) ? g.amount : 0), 0);
    if (damage > 0 && iced) {
      damage = noted('Ice Shield', damage, Math.max(0, damage - iced));
      log(`Ice Shield reduced the damage to ${pokemonName(state, p)} by ${iced}.`, owner.id);
    }
    // Glowing Screen: a set amount less from an attacker of its types, while its owner has its partner in play.
    const screen = passive(p)?.partnerGuard;
    if (damage > 0 && screen && screen.types.some((t) => hasType(attackerDef, t)) && [owner.active, ...owner.bench].some((q) => q && namesMatch(def(state.cards, q).name, screen.partner))) {
      damage = Math.max(0, damage - screen.amount);
      log(`${def(state.cards, p).power!.name} reduced the damage to ${pokemonName(state, p)} by ${screen.amount}.`, owner.id);
    }
    // Ice Wall: a set amount less from the opponent's Pokémon with a Special Energy card attached.
    const iceWall = passive(p)?.specialGuard;
    if (damage > 0 && iceWall && owner === opp && attacker.energy.some((e) => isSpecialEnergy(state.cards, e))) {
      damage = Math.max(0, damage - iceWall);
      log(`${def(state.cards, p).power!.name} reduced the damage to ${pokemonName(state, p)} by ${iceWall}.`, owner.id);
    }
    // Shell Retreat, Core Guard: a set amount less with Energy (of a type) attached; only from the opponent's attacks unless `anyAttack`.
    const core = passive(p)?.coreGuard;
    const energized = core && (core.energy ? energyPool(p, state.cards).some((e) => counts(e, core.energy!)) : p.energy.some((e) => !e.provides));
    if (damage > 0 && core && energized && (owner === opp || core.anyAttack)) {
      damage = Math.max(0, damage - core.amount);
      log(`${def(state.cards, p).power!.name} reduced the damage to ${pokemonName(state, p)} by ${core.amount}.`, owner.id);
    }
    // Buffer Piece, Hard Charm: 20 less from the opponent's attack.
    for (const buffer of toolsOf(state.cards, p).map((t) => t.name)) {
      if (damage > 0 && owner === opp && (buffer === 'Buffer Piece' || buffer === 'Hard Charm')) {
        damage = Math.max(0, damage - 20);
        log(`${buffer} reduced the damage to ${pokemonName(state, p)} by 20.`, owner.id);
      }
    }
    // Assault Vest: 40 less from the opponent's Pokémon with any Special Energy attached.
    if (damage > 0 && owner === opp && toolNamed(state.cards, p, 'Assault Vest') && attacker.energy.some((e) => isSpecialEnergy(state.cards, e))) {
      damage = noted('Assault Vest', damage, Math.max(0, damage - 40));
      log(`Assault Vest reduced the damage to ${pokemonName(state, p)} by 40.`, owner.id);
    }
    // Ancient Crystal: 30 less to a Regirock, Regice, Registeel or Regigigas from the opponent's attack.
    if (damage > 0 && owner === opp && toolNamed(state.cards, p, 'Ancient Crystal') && ['Regirock', 'Regice', 'Registeel', 'Regigigas'].some((n) => namesMatch(def(state.cards, p).name, n))) {
      damage = noted('Ancient Crystal', damage, Math.max(0, damage - 30));
      log(`Ancient Crystal reduced the damage to ${pokemonName(state, p)} by 30.`, owner.id);
    }
    // Metal Goggles: 30 less to its Metal Pokémon from the opponent's attack.
    if (damage > 0 && owner === opp && toolNamed(state.cards, p, 'Metal Goggles') && hasType(def(state.cards, p), 'metal')) {
      damage = noted('Metal Goggles', damage, Math.max(0, damage - 30));
      log(`Metal Goggles reduced the damage to ${pokemonName(state, p)} by 30.`, owner.id);
    }
    // Earthen Shield (any of its player's): no damage to their Metal Pokémon from the opponent's Pokémon with a Special Energy attached.
    if (damage > 0 && owner === opp && hasType(def(state.cards, p), 'metal') && attacker.energy.some((e) => isSpecialEnergy(state.cards, e)) && [owner.active, ...owner.bench].some((q) => q && pokemonPower(q)?.earthenShield && powerActive(q, state.cards, sides))) {
      log(`Earthen Shield prevented the damage to ${pokemonName(state, p)}.`, owner.id);
      damage = noted('Earthen Shield', damage, 0);
    }
    // Choice Helmet: 30 less from the opponent's Pokémon-GX and Pokémon-EX.
    if (damage > 0 && owner === opp && toolNamed(state.cards, p, 'Choice Helmet') && (isPokemonGX(attackerDef) || !!attackerDef.pokemonEX)) {
      damage = noted('Choice Helmet', damage, Math.max(0, damage - 30));
      log(`Choice Helmet reduced the damage to ${pokemonName(state, p)} by 30.`, owner.id);
    }
    // Metal Frying Pan: 30 less to a Metal Pokémon from the opponent's attack.
    if (damage > 0 && owner === opp && toolNamed(state.cards, p, 'Metal Frying Pan') && hasType(def(state.cards, p), 'metal')) {
      damage = noted('Metal Frying Pan', damage, Math.max(0, damage - 30));
      log(`Metal Frying Pan reduced the damage to ${pokemonName(state, p)} by 30.`, owner.id);
    }
    // Tyrannical Heart: 30 less from any attack while its player has no more Pokémon in play than the opponent.
    const tyrant = passive(p)?.tyrannicalHeart;
    if (damage > 0 && tyrant && inPlayCount(owner) <= inPlayCount(owner === opp ? me : opp)) {
      damage = noted(def(state.cards, p).power?.name ?? 'Tyrannical Heart', damage, Math.max(0, damage - tyrant.less));
      log(`${def(state.cards, p).power?.name ?? 'Tyrannical Heart'} reduced the damage to ${pokemonName(state, p)} by ${tyrant.less}.`, owner.id);
    }
    // Eviolite: 20 less to a Basic Pokémon from any attack.
    if (damage > 0 && toolNamed(state.cards, p, 'Eviolite') && isBasicInPlay(def(state.cards, p))) {
      damage = noted('Eviolite', damage, Math.max(0, damage - 20));
      log(`Eviolite reduced the damage to ${pokemonName(state, p)} by 20.`, owner.id);
    }
    // Rai-shield: a set amount less from the opponent's Pokémon-ex. Mist: a set amount less from Stage 2 Pokémon.
    const exLess = passive(p)?.exReduction;
    if (damage > 0 && exLess && owner === opp && attackerDef.ex) {
      damage = Math.max(0, damage - exLess);
      log(`${def(state.cards, p).power!.name} reduced the damage to ${pokemonName(state, p)} by ${exLess}.`, owner.id);
    }
    // Δ Wild (an Ancient Trait): 20 less from the opponent's Grass, Fire, Water and Lightning Pokémon, after Weakness and Resistance.
    if (damage > 0 && owner === opp && traitOf(state.cards, p) === 'deltaWild' && (['grass', 'fire', 'water', 'lightning'] as const).some((t) => hasType(attackerDef, t))) {
      damage = Math.max(0, damage - 20);
      log(`Δ Wild reduced the damage to ${pokemonName(state, p)} by 20.`, owner.id);
    }
    // Thick Fat: a set amount less from Pokémon of its types. Holon Energy GL with a basic Lightning Energy card: 10 less from
    // the opponent's Pokémon-ex (agreed: after Weakness and Resistance, to its own Pokémon only). Reversal Aura: 20 less from
    // the Active Pokémon while its player has more Prize cards left.
    const fat = passive(p)?.typeGuard;
    const reversed = (passive(p)?.reversalAura ?? 0) && attacker === me.active && owner.prizes.length > (owner === opp ? me : opp).prizes.length ? passive(p)!.reversalAura! : 0;
    // Psychic Protector (agreed: chosen before the attack, used only if Flygon ex is damaged): the cards are discarded, 10 less each.
    const protector = state.psychicProtector;
    if (damage > 0 && owner === opp && protector?.length && passive(p)?.psychicProtector) {
      const gone = owner.hand.filter((c) => protector.includes(c.uid));
      owner.hand = owner.hand.filter((c) => !gone.includes(c));
      toDiscard(owner, ...gone);
      delete state.psychicProtector;
      damage = Math.max(0, damage - 10 * gone.length);
      log(`Psychic Protector: discarded ${gone.length} card${gone.length === 1 ? '' : 's'}; the damage to ${pokemonName(state, p)} was reduced by ${10 * gone.length}.`, owner.id);
    }
    // Ancient Shell: 20 less while its player has its partners in play. Reactive Protection: 10 less for each React Energy card attached.
    const ancient = passive(p)?.partnerShell;
    const shelled = ancient && [owner.active, ...owner.bench].some((q) => q && ancient.names.some((n) => namesMatch(def(state.cards, q).name, n))) ? ancient.amount : 0;
    const reactive = owner === opp && passive(p)?.reactiveProtection ? 10 * reactCount(p, state.cards) : 0;
    // Delta Protection: 40 less from the opponent's δ Pokémon. Hard Rock (only one): 20 less for its player's Groudon ex. Armor:
    // 30 less while the opponent has 5 or more cards in the hand. Glalie's Synergy Effect: 30 less with Glacia's Stadium in play.
    // Drake's Stadium: 10 less for a Colorless Active Pokémon, from the opponent's attack.
    const stadiumName = activeStadiumName(state);
    const theirs = owner === opp;
    const delta = theirs && isDelta(state.cards, attacker) ? (passive(p)?.deltaGuard ?? 0) : 0;
    const rock = def(state.cards, p).name === 'Groudon ex' && [owner.active, ...owner.bench].some((q) => q && passive(q)?.hardRock && energyPool(q, state.cards).length <= 1) ? 20 : 0;
    const armor = theirs && passive(p)?.handArmor && me.hand.length >= 5 ? 30 : 0;
    const synergy = passive(p)?.synergy;
    // (A Synergy Effect asks whether the Stadium card is in play, whatever its effect: Wicked Wind.)
    const synergized = theirs && synergy && synergy.stadium === stadiumInPlayName(state) ? (synergy.less ?? 0) + (synergy.exProof && attackerDef.ex ? ALL_DAMAGE : 0) : 0;
    const drake = stadiumName === "Drake's Stadium" && owner.active === p && hasType(def(state.cards, p), 'colorless') && theirs ? 10 : 0;
    // Aether Paradise Conservation Area: 30 less to a Basic Grass or Lightning Pokémon, from the opponent's attack.
    const aether = stadiumName === 'Aether Paradise Conservation Area' && theirs && isBasicInPlay(def(state.cards, p)) && (hasType(def(state.cards, p), 'grass') || hasType(def(state.cards, p), 'lightning')) ? 30 : 0;
    // Brock's Pewter City Gym: 40 less to an Onix-GX, either player's, from the opponent's attack.
    const pewter = stadiumName === 'Brock’s Pewter City Gym' && theirs && namesMatch(def(state.cards, p).name, 'Onix-GX') ? 40 : 0;
    const less = (fat && (fat.not ? theirs && !fat.types.some((t) => hasType(attackerDef, t)) : fat.types.some((t) => hasType(attackerDef, t))) ? fat.amount : 0) + (owner === opp && attackerDef.ex && holonWith(p, state.cards, 'GL', 'lightning') ? 10 : 0) + reversed + shelled + reactive + delta + rock + armor + synergized + drake + aether + pewter;
    if (damage > 0 && less) {
      damage = Math.max(0, damage - less);
      log(`The damage to ${pokemonName(state, p)} was reduced by ${less}.`, owner.id);
    }
    const mist = passive(p)?.stage2Guard;
    if (damage > 0 && mist && attackerDef.stage === 'stage2') {
      damage = Math.max(0, damage - mist);
      log(`${def(state.cards, p).power!.name} reduced the damage to ${pokemonName(state, p)} by ${mist}.`, owner.id);
    }
    // Energy Protection: 10 less for each Energy card attached, at most a set amount. Dark Protection: for each Darkness
    // Energy (provided), only against the opponent's attacks.
    const protection = passive(p)?.energyProtection;
    if (damage > 0 && protection && (!protection.oppOnly || owner === opp)) {
      const attached = protection.type ? energyPool(p, state.cards).filter((e) => counts(e, protection.type!)).length : p.energy.filter((e) => !e.provides).length;
      const less = Math.min(protection.max, 10 * attached);
      if (less) {
        damage = Math.max(0, damage - less);
        log(`${def(state.cards, p).power!.name} reduced the damage to ${pokemonName(state, p)} by ${less}.`, owner.id);
      }
    }
    // Powder Protection: a set amount less from a Pokémon with an owner in its name.
    const powder = passive(p)?.ownerGuard;
    if (damage > 0 && powder && hasOwner(attackerDef.name)) {
      damage = Math.max(0, damage - powder);
      log(`${def(state.cards, p).power!.name} reduced the damage to ${pokemonName(state, p)} by ${powder}.`, owner.id);
    }
    // Sand Armor: a set amount less with Energy of a type attached. Frost Wind: 10 less to the Pokémon of the player whose Active Glaceon has it.
    const sandArmor = passive(p)?.damageReductionWith;
    if (damage > 0 && sandArmor && energyPool(p, state.cards).some((e) => !sandArmor.type || counts(e, sandArmor.type))) {
      damage = noted(def(state.cards, p).power!.name, damage, Math.max(0, damage - sandArmor.amount));
      log(`${def(state.cards, p).power!.name} reduced the damage to ${pokemonName(state, p)} by ${sandArmor.amount}.`, owner.id);
    }
    if (damage > 0 && owner !== me && owner.active && passive(owner.active)?.frostWind) {
      damage = noted('Frost Wind', damage, Math.max(0, damage - 10));
      log(`Frost Wind reduced the damage to ${pokemonName(state, p)} by 10.`, owner.id);
    }
    // Rock Body, Exoskeleton: a set amount less.
    const reduction = passive(p)?.damageReduction;
    if (damage > 0 && reduction) {
      damage = noted(def(state.cards, p).power!.name, damage, Math.max(0, damage - reduction));
      log(`${def(state.cards, p).power!.name} reduced the damage to ${pokemonName(state, p)} by ${reduction}.`, owner.id);
    }
    if (damage >= 20 && isBasicInPlay(attackerDef) && passive(p)?.strangeBarrier) {
      damage = noted('Strange Barrier', damage, 10);
      log(`Strange Barrier reduced the damage to ${pokemonName(state, p)} to 10.`, owner.id);
    }
    // Hard Shell: 40 or less (any attack's, its own player's too) is 10.
    if (damage > 10 && damage <= 40 && passive(p)?.hardShell) {
      damage = noted('Hard Shell', damage, 10);
      log(`Hard Shell reduced the damage to ${pokemonName(state, p)} to 10.`, owner.id);
    }
    // Relaxing Scent, from either Active Pokémon: half the damage to any Pokémon, rounded up to the nearest 10.
    if (damage > 0 && [me.active, opp.active].some((a) => a && passive(a)?.relaxingScent)) {
      damage = noted('Relaxing Scent', damage, Math.ceil(damage / 20) * 10);
      log(`Relaxing Scent halved the damage to ${pokemonName(state, p)}.`, owner.id);
    }
    return damage;
  };
  /** Fortitude: an opponent's attack that would Knock it Out leaves it with 10 HP on heads (its owner flips). */
  const fortitude = (p: InPlayPokemon, owner: PlayerState, damage: number) => {
    const hp = def(state.cards, p).hp;
    // Allergic Shock: damaged by an attack during the turn it names, it's Knocked Out (nothing that saves it from damage helps).
    if (damage > 0 && p.effects?.allergicShock === turn) {
      log(`Allergic Shock: ${pokemonName(state, p)} is Knocked Out.`, owner.id);
      return noted('Allergic Shock', damage, Math.max(damage, hp - p.damage));
    }
    // Focus Band: on heads, not Knocked Out by the opponent's attack; 10 HP left, and Focus Band is discarded.
    if (owner === opp && p.damage + damage >= hp && toolNamed(state.cards, p, 'Focus Band') && flipCoin(state, 'Focus Band', owner.id)) {
      log(`Focus Band: ${pokemonName(state, p)} isn't Knocked Out; it has 10 HP left.`, owner.id);
      discardTool(state, owner, p, 'Focus Band');
      return noted('Focus Band', damage, Math.max(0, hp - 10 - p.damage));
    }
    // Focus Sash: on a Fighting Pokémon with full HP, not Knocked Out by the opponent's attack's damage; 10 HP left, and Focus Sash is discarded.
    if (owner === opp && p.damage === 0 && damage >= hp && toolNamed(state.cards, p, 'Focus Sash') && hasType(def(state.cards, p), 'fighting')) {
      log(`Focus Sash: ${pokemonName(state, p)} isn't Knocked Out; it has 10 HP left.`, owner.id);
      discardTool(state, owner, p, 'Focus Sash');
      return noted('Focus Sash', damage, hp - 10);
    }
    // Sturdy: with full HP, not Knocked Out by an attack's damage; 10 HP left instead.
    if (p.damage === 0 && damage >= hp && passive(p)?.sturdy) {
      log(`Sturdy: ${pokemonName(state, p)} isn't Knocked Out; it has 10 HP left.`, owner.id);
      return noted('Sturdy', damage, hp - 10);
    }
    // Focus Wall: not Knocked Out by an attack doing 70 or more; 10 HP left instead.
    if (damage >= 70 && p.damage + damage >= hp && passive(p)?.focusWall) {
      log(`Focus Wall: ${pokemonName(state, p)} isn't Knocked Out; it has 10 HP left.`, owner.id);
      return noted('Focus Wall', damage, Math.max(0, hp - 10 - p.damage));
    }
    // Endure: not Knocked Out by an attack this turn; 10 HP left instead.
    if (owner === opp && p.damage + damage >= hp && active(p.effects?.endure, turn)) {
      log(`Endure: ${pokemonName(state, p)} isn't Knocked Out; it has 10 HP left.`, owner.id);
      return noted('Endure', damage, Math.max(0, hp - 10 - p.damage));
    }
    // Armor Up: on heads (its owner flips), not Knocked Out by the attack; 10 HP left.
    if (owner === opp && p.damage + damage >= hp && active(p.effects?.armorUp, turn) && flipCoin(state, 'Armor Up', owner.id)) {
      log(`Armor Up: ${pokemonName(state, p)} isn't Knocked Out; it has 10 HP left.`, owner.id);
      return noted('Armor Up', damage, Math.max(0, hp - 10 - p.damage));
    }
    // Time Travel: heads, it isn't Knocked Out; it's shuffled into its owner's deck once the attack is over (resolveKnockouts).
    if (owner === opp && p.damage + damage >= hp && !p.timeTravel && passive(p)?.timeTravel) {
      if (flipCoin(state, 'Time Travel', owner.id)) {
        p.timeTravel = passive(p)!.timeTravel === 'bottom' ? 'bottom' : true;
        log(`Time Travel: ${pokemonName(state, p)} won't be Knocked Out; it goes back into the deck.`, owner.id);
      }
      return damage;
    }
    // Durable Body, an Ability, the same against any attack, its own player's too (the user's, 2026-10-26).
    if ((owner !== opp && !passive(p)?.ability) || p.damage + damage < hp || !passive(p)?.fortitude || !flipCoin(state, def(state.cards, p).power?.name ?? 'Fortitude', owner.id)) return damage;
    log(`Fortitude: ${pokemonName(state, p)} isn't Knocked Out; it has 10 HP left.`, owner.id);
    return noted('Fortitude', damage, Math.max(0, hp - 10 - p.damage));
  };
  /**
   * Whether a benched Pokémon of `owner` can take attack damage: a face-down card (Secret Plan) is turned over first (and may
   * be discarded), and Transparent Walls prevents the damage.
   */
  const benchCanTake = (owner: PlayerState, p: InPlayPokemon) => {
    if (!revealFaceDown(state, owner.id, p)) return false;
    // Submerge: no damage from the opponent's attacks while it's on the Bench.
    if (owner === opp && passive(p)?.benchImmune) {
      log(`${def(state.cards, p).power!.name} prevented the damage to ${pokemonName(state, p)}.`, owner.id);
      return false;
    }
    // Sand Veil, Daunting Pose (its owner's, anywhere): no damage from the opponent's attacks to their Benched Pokémon.
    const veil = owner === opp && [owner.active, ...owner.bench].find((q) => q && (passive(q)?.sandVeil || passive(q)?.dauntingPose));
    if (veil) {
      log(`${passive(veil)?.dauntingPose ? 'Daunting Pose' : 'Sand Veil'} prevented the damage to ${pokemonName(state, p)}.`, owner.id);
      return false;
    }
    // Bench Barrier (its owner's, anywhere): no damage from attacks, either player's, to their Benched Pokémon.
    if (owner.bench.includes(p) && [owner.active, ...owner.bench].some((q) => q && passive(q)?.benchBarrier)) {
      log(`Bench Barrier prevented the damage to ${pokemonName(state, p)}.`, owner.id);
      return false;
    }
    // Power Diffusion: its owner's Active Pokémon's stops every attack's damage to their Benched Pokémon, theirs too (agreed).
    if (owner.active && passive(owner.active)?.powerDiffusion) {
      log(`Power Diffusion prevented the damage to ${pokemonName(state, p)}.`, owner.id);
      return false;
    }
    // Ice Pillar: while the Light Dewgong that used it is the Active Pokémon.
    const pillar = owner.icePillar;
    if (pillar && active(pillar.until, turn) && owner.active?.card.uid === pillar.by) {
      log(`Ice Pillar prevented the damage to ${pokemonName(state, p)}.`, owner.id);
      return false;
    }
    // Mountain Ring (Stadium): no attack damage to any Benched Pokémon, either player's.
    if (owner.bench.includes(p) && stadiumIs(state, 'Mountain Ring')) {
      log(`Mountain Ring prevented the damage to ${pokemonName(state, p)}.`, owner.id);
      return false;
    }
    if ((owner.benchDamageProtectedUntil ?? 0) < turn) return true;
    log(`Transparent Walls prevented the damage to ${pokemonName(state, p)}.`, owner.id);
    return false;
  };
  /**
   * EXP.ALL: `owner`'s Active Pokémon `knocked` is being Knocked Out by the attack; the owner moves a basic Energy card from
   * it (of the EXP.ALL Pokémon's type, if any is) to their other Pokémon with EXP.ALL attached, and EXP.ALL is discarded.
   */
  const expAll = (owner: PlayerState, knocked: InPlayPokemon) => {
    const holder = [...owner.bench].find((p) => p && toolNamed(state.cards, p, 'EXP.ALL'));
    const basic = knocked.energy.filter((e) => {
      const d = lookupCard(state.cards, e.defId);
      return !e.provides && d.kind === 'energy' && d.basic !== false;
    });
    if (!holder || !basic.length) return;
    const types = typesOf(def(state.cards, holder));
    const energy = basic.find((e) => types.some((type) => isEnergyCardOf(e, state.cards, type))) ?? basic[0]!;
    knocked.energy = knocked.energy.filter((e) => e !== energy);
    holder.energy.push(energy);
    discardTool(state, owner, holder, 'EXP.ALL');
    log(`EXP.ALL: moved ${lookupCard(state.cards, energy.defId).name} from ${pokemonName(state, knocked)} to ${pokemonName(state, holder)}.`, owner.id);
  };
  /** Charm: the attacker's damage is `amount` less this turn, before Weakness and Resistance. */
  const charmed = (amount: number) => {
    const charm = attacker.effects?.charm;
    return charm && active(charm.until, turn) && amount > 0 ? Math.max(0, amount - charm.amount) : amount;
  };
  /** Frog Song: the Poliwag, Poliwhirl, Poliwrath and Politoed in play, both players'. */
  const frogs = () => sides.flatMap((s) => [s.active, ...s.bench]).filter((p) => p && ['Poliwag', 'Poliwhirl', 'Poliwrath', 'Politoed'].includes(def(state.cards, p).name)).length;
  /**
   * Unown D, M and N: 30 less attack damage (after Weakness and Resistance) to `owner`'s Pokémon from an attacker of the
   * Unown's type, while that Unown works and is the only one of its name `owner` has in play.
   */
  const unownGuarded = (p: InPlayPokemon, damage: number, owner: PlayerState) => {
    if (damage <= 0) return damage;
    const ownInPlay = [owner.active, ...owner.bench].filter((q): q is InPlayPokemon => !!q);
    const guard = ownInPlay.find((q) => {
      const name = def(state.cards, q).name;
      const guarded = passive(q)?.unownGuard;
      return !!guarded && hasType(attackerDef, guarded) && ownInPlay.filter((r) => def(state.cards, r).name === name).length === 1;
    });
    if (!guard) return damage;
    log(`${def(state.cards, guard).power!.name}: the damage to ${pokemonName(state, p)} was reduced by 30.`, owner.id);
    return noted(def(state.cards, guard).power!.name, damage, Math.max(0, damage - 30));
  };
  /** Wide Lens on the attacker: its damage to the opponent's Benched Pokémon takes their Weakness and Resistance. */
  const wideLens = (owner: PlayerState, p: InPlayPokemon, amount: number) =>
    owner === opp && amount > 0 && toolNamed(state.cards, attacker, 'Wide Lens') ? applyWeaknessResistance(amount, typesOf(attackerDef), def(state.cards, p), p.effects) : amount;
  /** Damage to a benched Pokémon or the attacker itself: Defender, then Kabuto Armor. */
  const benchedDamage = (p: InPlayPokemon, amount: number, owner: PlayerState) => {
    // The attacking player's Abilities, as they reach this Pokémon (θ Stop).
    const passive = (q: InPlayPokemon) => reaching(q, p);
    // Hard Protection: no damage from its own player's attacks, its own recoil included (agreed). Accelerative Dive: the same, for a while.
    if (owner === me && (passive(p)?.hardProtection || active(p.effects?.selfProof, turn))) return 0;
    // Protection Cube: no damage to its Pokémon from the attacks it uses.
    if (p === attacker && toolNamed(state.cards, p, 'Protection Cube')) return 0;
    // Feebas's Submerge: on the Bench, no damage from any attack.
    if (owner.active !== p && passive(p)?.benchImmuneAll) return 0;
    // Bench Shield: no attack damage to its Benched Pokémon.
    if (owner.active !== p && toolNamed(state.cards, p, 'Bench Shield')) return 0;
    // Electric Barrier: its player's Benched Pokémon but Manectric take no attack damage.
    if (owner.active !== p && !namesMatch(def(state.cards, p).name, 'Manectric') && [owner.active, ...owner.bench].some((q) => q && passive(q)?.electricBarrier)) return 0;
    // Defense Sign: no attack damage to its player's Benched Grass Pokémon.
    if (owner.active !== p && hasType(def(state.cards, p), 'grass') && [owner.active, ...owner.bench].some((q) => q && passive(q)?.defenseSign)) return 0;
    amount = charmed(amount);
    // Hitmonlee's Stages of Evolution: more to any of the opponent's Pokémon.
    if (owner === opp && amount > 0) amount += fromAttacker(p)?.attackMore ?? 0;
    // Sap Sipper: more to any of the opponent's Pokémon of its type.
    const sap = fromAttacker(p)?.typeBonus;
    if (owner === opp && amount > 0 && sap && hasType(def(state.cards, p), sap.type)) amount += sap.more;
    // Jamming Net: less to any of the opponent's Pokémon.
    const net = toolsOf(state.cards, attacker).reduce((n, t) => n + (trainerEffect(t.tool.card.defId)?.damageLess ?? 0), 0);
    if (owner === opp && amount > 0 && net) amount = Math.max(0, amount - net);
    if (owner === opp) amount = intimidated(amount, owner);
    if (amount > 0 && sproutTower(state) && hasType(attackerDef, 'colorless')) amount = Math.max(0, amount - 30);
    if (amount > 0 && parallelCity(attackerDef)) amount = Math.max(0, amount - 20);
    // Metal Energy: the WOTC-era cards' drawback on a non-Metal attacker (to any Pokémon, itself included), then the guard.
    amount = Math.max(0, amount - metalDrawback(state.cards, attacker) - metalGuard(state.cards, p));
    // Shield Energy: 10 less from the opponent's attacks for each on it.
    if (owner === opp) amount = Math.max(0, amount - 10 * energyCount(state.cards, p, 'Shield Energy'));
    // Reverse Valley, facing its player: 10 less to a Metal Pokémon from the opponent's attacks.
    if (owner === opp && reverseValley(owner) && hasType(def(state.cards, p), 'metal')) amount = Math.max(0, amount - 10);
    let damage = unownGuarded(p, barriers(p, armor(p, afterDefender(state.cards, p, amount), owner), owner), owner);
    if (owner === opp && damage > 0 && doubleRainbow()) damage = Math.max(0, damage - 10);
    return (damage >= 30 && passive(p)?.invisibleWall) || magicNumber(p, damage, owner) ? 0 : damage;
  };
  /** Magic Odds, Magic Evens: an attack's final damage of an odd (or even) number of tens, 10 to 180, is prevented (agreed: the final damage). */
  const magicNumber = (p: InPlayPokemon, damage: number, owner: PlayerState) => {
    const magic = passive(p)?.magicNumbers;
    // Mr. Mime-GX's Magic Evens: up to 260, from the opponent's attacks only.
    const upTo = passive(p)?.magicUpTo;
    if (upTo && owner !== opp) return false;
    if (!magic || damage <= 0 || damage > (upTo ?? 180) || damage % 10 || (damage / 10) % 2 !== (magic === 'odd' ? 1 : 0)) return false;
    log(`${def(state.cards, p).power!.name} prevented the damage to ${pokemonName(state, p)}.`, owner.id);
    return true;
  };
  /** Power Gene: 10 more for each of the attacking player's working Nidoking whose names include the attacker's. */
  const powerGene = (target: InPlayPokemon) =>
    [me.active, ...me.bench].reduce((n, q) => {
      const gene = q ? reaching(q, target)?.powerGene : undefined;
      return n + (gene && gene.names.some((name) => namesMatch(attackerDef.name, name)) ? gene.amount : 0);
    }, 0);
  /** R Energy: 10 more to the Active Pokémon for each attached to the attacker (its effect not stopped by Miraculous Wind). */
  const rEnergy = () => 10 * energyCount(state.cards, attacker, 'R Energy');
  /** Double Rainbow Energy is attached to the attacker (its effect not stopped by Miraculous Wind). */
  const doubleRainbow = () => attacker.energy.some((e) => !e.provides && !e.windless && lookupCard(state.cards, e.defId).name === 'Double Rainbow Energy');
  /** Energy Grounding: used at most once a turn by each player. */
  let grounded = false;
  /**
   * Energy Grounding: the opponent's attack is Knocking Out `p` (of `owner`), who has another Pokémon with it working; once
   * the attack is over they may move one of `p`'s basic Energy cards to that Pokémon (before the Knock Out discards them).
   */
  const grounding = (p: InPlayPokemon, owner: PlayerState) => {
    if (grounded || owner !== opp || p.damage < def(state.cards, p).hp || owner.groundingTurn === turn) return;
    const lanturn = [owner.active, ...owner.bench].find((q) => q && q !== p && passive(q)?.energyGrounding);
    if (!lanturn || !p.energy.some((e) => !e.provides && isBasicEnergy(lookupCard(state.cards, e.defId)))) return;
    grounded = true;
    const target: Target = owner.active === p ? 'active' : owner.bench.indexOf(p);
    (state.queuedChoices ??= []).push({ player: owner.id, source: 'Energy Grounding', kind: 'energyGrounding', target, to: lanturn.card.uid });
  };
  /**
   * EXP. ALL (EX FireRed & LeafGreen): the attack is Knocking Out `owner`'s Active Pokémon `p`; once it's over they may move one
   * of its basic Energy cards to one of their Pokémon with EXP. ALL attached (agreed: they pick which, before the Knock Out
   * discards it), and that EXP. ALL is discarded.
   */
  const expAllEx = (p: InPlayPokemon, owner: PlayerState) => {
    if (owner !== opp || owner.active !== p || p.damage < def(state.cards, p).hp || p.expAllAsked) return;
    // Exp. Share (Black & White): each of their other Pokémon with it attached may take one of the basic Energy cards; the Tool stays.
    const basic = p.energy.some((e) => !e.provides && isBasicEnergy(lookupCard(state.cards, e.defId)));
    const shares = basic ? owner.bench.filter((q): q is InPlayPokemon => !!q && toolNamed(state.cards, q, 'Exp. Share')) : [];
    for (const q of shares) (state.queuedChoices ??= []).push({ player: owner.id, source: 'Exp. Share', kind: 'energyGrounding', target: 'active', to: q.card.uid });
    if (shares.length) p.expAllAsked = true;
    const holders = owner.bench.filter((q): q is InPlayPokemon => !!q && toolNamed(state.cards, q, 'EXP. ALL'));
    if (!holders.length || !p.energy.some((e) => !e.provides && isBasicEnergy(lookupCard(state.cards, e.defId)))) return;
    p.expAllAsked = true;
    (state.queuedChoices ??= []).push({ player: owner.id, source: 'EXP. ALL', kind: 'energyGrounding', target: 'active', to: holders[0]!.card.uid, expAll: holders.map((q) => q.card.uid) });
  };
  /**
   * The attack's damage is Knocking Out `owner`'s Pokémon `p`. Curse Powder (on their Active Pokémon): 3 damage counters on the
   * attacker. Golden Wing: once the attack is over, its owner may move up to 2 of its Energy cards (agreed: cards) to their
   * other Pokémon, before the Knock Out discards them (as Energy Grounding).
   */
  const knockedOutEffects = (p: InPlayPokemon, owner: PlayerState) => {
    if (owner !== opp || p.damage < def(state.cards, p).hp || p.koHandled) return;
    p.koHandled = true;
    if (owner.active === p && toolNamed(state.cards, p, 'Curse Powder')) {
      attacker.damage += 30;
      log(`Curse Powder: put 3 damage counters on ${attackerDef.name}.`, owner.id);
    }
    // Spiral Swirl (Poliwrath, as its player's Active Pokémon): the attacker is now Confused.
    if (owner.active === p && passive(p)?.spiralSwirl) {
      log('Spiral Swirl:', owner.id);
      afflictBetweenTurns(state, me.id, attacker, 'confused');
    }
    const others = [owner.active, ...owner.bench].filter((q): q is InPlayPokemon => !!q && q !== p);
    const target: Target = owner.active === p ? 'active' : owner.bench.indexOf(p);
    const wing = passive(p)?.goldenWing;
    if (wing === true && others.length && p.energy.some((e) => !e.provides)) {
      (state.queuedChoices ??= []).push({ player: owner.id, source: 'Golden Wing', kind: 'energyGrounding', target, to: others[0]!.card.uid, expAll: others.map((q) => q.card.uid), goldenWing: 2 });
    }
    // Shining Ho-Oh's Golden Wing: as the Active Pokémon, up to 2 basic Energy cards to the Bench.
    if (wing === 'activeBasic' && owner.active === p && others.length && p.energy.some((e) => !e.provides && isBasicEnergy(lookupCard(state.cards, e.defId)))) {
      (state.queuedChoices ??= []).push({ player: owner.id, source: 'Golden Wing', kind: 'energyGrounding', target, to: others[0]!.card.uid, expAll: others.map((q) => q.card.uid), goldenWing: 2, basicOnly: true });
    }
    // Wishful Baton (on their Active Pokémon): up to 3 of its basic Energy cards to 1 of their Benched Pokémon (as Golden Wing).
    const benched = owner.bench.filter((q): q is InPlayPokemon => !!q);
    if (owner.active === p && toolNamed(state.cards, p, 'Wishful Baton') && benched.length && p.energy.some((e) => !e.provides && isBasicEnergy(lookupCard(state.cards, e.defId)))) {
      (state.queuedChoices ??= []).push({ player: owner.id, source: 'Wishful Baton', kind: 'energyGrounding', target, to: benched[0]!.card.uid, expAll: benched.map((q) => q.card.uid), goldenWing: 3, baton: true });
    }
    // Reactive Recharge: any number of its React Energy cards to its player's other Pokémon.
    const react = reactCount(p, state.cards);
    if (passive(p)?.reactiveRecharge && others.length && react) {
      (state.queuedChoices ??= []).push({ player: owner.id, source: 'Reactive Recharge', kind: 'energyGrounding', target, to: others[0]!.card.uid, expAll: others.map((q) => q.card.uid), goldenWing: react, reactOnly: true });
    }
    // Shadow Curse: its player may put 3 damage counters on one of the attacking player's Pokémon.
    if (passive(p)?.shadowCurse) (state.queuedChoices ??= []).push({ player: owner.id, source: 'Shadow Curse', kind: 'placeCounters', count: 3, active: true, together: true, optional: true });
  };
  /** Shadow Images: one flip per attack, by the attacking player; tails, the attack does no damage to the Pokémon. */
  let shadowImages: boolean | undefined;
  /**
   * Darkness Energy (the EX rules for every set's, agreed with the user): 10 more for each to the Active Pokémon, before
   * Weakness and Resistance, from an attacker that's Darkness or has Dark in its name.
   */
  // Dark Shadow: each basic Darkness Energy card on its player's Darkness Pokémon does the Special card's 10 more too.
  const darkMore = (target: InPlayPokemon) =>
    (hasType(attackerDef, 'darkness') || attackerDef.name.includes('Dark') ? 10 * energyCount(state.cards, attacker, 'Darkness Energy') : 0) +
    (hasType(attackerDef, 'darkness') && [me.active, ...me.bench].some((q) => q && reaching(q, target)?.darkShadow) ? 10 * attacker.energy.filter((e) => !e.provides && !e.windless && isEnergyCardOf(e, state.cards, 'darkness')).length : 0);
  /** Whether the attack can affect this Pokémon; logs why not. Transparency flips the first time it's asked. */
  const canAffect = (player: PlayerState, p: InPlayPokemon) => {
    if (!immune(p, player) && !transparent(p, player)) return true;
    log(`${pokemonName(state, p)} is protected from the attack.`, player.id);
    return false;
  };
  /**
   * Solar Revelation (the user's, 2026-10-26): no effect of the opponent's attacks but damage on any of its player's Pokémon
   * with Energy attached, the Bench too. For the effects' own checks (ctx.canAffect): canAffect also guards damage, which this doesn't stop.
   */
  const revealedTo = (player: PlayerState, p: InPlayPokemon) => {
    // Wonder Energy: the same for the Fairy Pokémon it's on.
    if (player === opp && energyCount(state.cards, p, 'Wonder Energy') > 0) {
      log(`Wonder Energy: the attack's effects don't affect ${pokemonName(state, p)}.`, player.id);
      return true;
    }
    // Bent Spoon: the Pokémon it's attached to.
    if (player === opp && toolNamed(state.cards, p, 'Bent Spoon')) {
      log(`Bent Spoon: the attack's effects don't affect ${pokemonName(state, p)}.`, player.id);
      return true;
    }
    // Wind Charm: every one of them, while its Pokémon is the Active one.
    if (player === opp && !!player.active && !!passive(player.active)?.windCharm) {
      log(`Wind Charm: the attack's effects don't affect ${pokemonName(state, p)}.`, player.id);
      return true;
    }
    const revealing = player === opp ? revelation(p) : null;
    if (!revealing) return false;
    log(`${revealing}: the attack's effects don't affect ${pokemonName(state, p)}.`, player.id);
    return true;
  };
  /** Marks a Pokémon the attack's damage left with no HP (knockedByAttack, for Revenge). */
  const ko = (pokemon: InPlayPokemon) => {
    // Ticking Knock Out: damaged by an attack during the turn it was set for, it's Knocked Out.
    if (pokemon.effects?.tickingKnockOut === turn && pokemon.damage < def(state.cards, pokemon).hp) {
      pokemon.damage = def(state.cards, pokemon).hp;
      log(`Ticking Knock Out: ${pokemonName(state, pokemon)} is Knocked Out.`);
    }
    if (pokemon.damage < def(state.cards, pokemon).hp) return;
    const first = pokemon.knockedByAttack !== turn;
    pokemon.knockedByAttack = turn;
    const theirs = [opp.active, ...opp.bench].includes(pokemon);
    // Lost Out: the attacker's own Ability sends the opponent's Pokémon it Knocks Out to the Lost Zone (as Darkness Lost).
    if (theirs && passive(attacker)?.lostOut) pokemon.lostZone = turn;
    // Spell Tag: its Psychic Pokémon Knocked Out by the attack's damage, its player puts 4 damage counters on the attacking player's Pokémon.
    if (first && theirs && toolNamed(state.cards, pokemon, 'Spell Tag') && hasType(def(state.cards, pokemon), 'psychic')) (state.queuedChoices ??= []).push({ player: opp.id, source: 'Spell Tag', kind: 'placeCounters', count: 4, active: true, byTool: true });
  };
  const record = (pokemon: InPlayPokemon) => {
    const effects = (pokemon.effects ??= {});
    if (effects.attackedOn?.turn !== turn) effects.attackedOn = { turn, damage: 0, afflictions: [] };
    return effects.attackedOn;
  };

  /** ctx.hit's damage to the Defending Pokémon, each change to it noted while tracing (traceDamage). */
  const hitDefender = (amount: number, { weakness = true, resistance = true, swift = false, keepWeakness = false, keepResistance = false, noWeakness = false }: { weakness?: boolean; resistance?: boolean; swift?: boolean; keepWeakness?: boolean; keepResistance?: boolean; noWeakness?: boolean } = {}): number => {
    const defender = opp.active!;
    // The attacking player's Abilities, as they reach the Defending Pokémon (θ Stop).
    const passive = (q: InPlayPokemon) => reaching(q, defender);
    const defenderDef = def(state.cards, defender);
    if (amount <= 0) return 0;
    // Zap Zone: a Lightning Pokémon's damage isn't changed by effects on the Defending Pokémon (as Shred: Weakness and Resistance stay).
    // Despotic Fang: the same for its own attacks.
    // Ultra Forest Kartenvoy: the same for the player's Ultra Beasts, this turn.
    if (!swift && ((hasType(attackerDef, 'lightning') && [me.active, ...me.bench].some((q) => q && passive(q)?.zapZone)) || passive(attacker)?.despoticFang || (me.kartenvoyTurn === turn && isUltraBeast(attackerDef)))) {
      swift = true;
      keepWeakness = true;
      keepResistance = true;
    }
    damageSteps?.push({ label: '', change: amount });
    // A run's battle rules (Fire Pokémon do double damage…) change the base damage, before everything else,
    // and then its items' bonuses (X Attack, Charcoal…) are added.
    for (const rule of state.rules ?? []) if (rule.kind === 'typeDamage' && hasType(attackerDef, rule.type)) amount = noted(rule.label ?? `${typeName(rule.type)} Pokémon do ${rule.multiplier}× damage`, amount, amount * rule.multiplier);
    amount = noted(attackerDef.power?.name ?? 'Frenzy', amount, amount + frenzy());
    for (const rule of state.rules ?? []) if (rule.kind === 'damageBonus' && rule.player === me.id && (!rule.type || hasType(attackerDef, rule.type))) amount = noted(rule.label ?? 'Battle rule', amount, amount + rule.amount);
    // Swift: nothing on the Defending Pokémon (effects of attacks, Pokémon Powers, Defender) changes its damage.
    if (!swift && shielded()) {
      log(`${defenderDef.name} is protected from the attack.`, opp.id);
      noted('Protected from the attack', amount, 0);
      return 0;
    }
    if (!swift && defender.effects?.shadowImages) {
      shadowImages ??= ctx.flip();
      if (!shadowImages) {
        log(`Shadow Images: the attack did no damage to ${defenderDef.name}.`, opp.id);
        noted('Shadow Images', amount, 0);
        return 0;
      }
    }
    // Pewter City Gym: no Resistance for attacks by Pokémon with Brock in their names.
    const stadium = activeStadiumName(state);
    if (stadium === 'Pewter City Gym' && attackerDef.name.includes('Brock')) resistance = false;
    // Magnetic Storm: no Pokémon in play has Resistance.
    if (stadium === 'Magnetic Storm') resistance = false;
    // Shining Spirit: the attacker's damage isn't affected by Weakness or Resistance.
    const shining = !!fromAttacker(defender)?.shiningSpirit;
    if (shining) resistance = false;
    // Magnifier: no Resistance for its Pokémon's attack. Withering Dust, from anywhere in play: none for any Active Pokémon.
    if (attachedCount(state.cards, attacker, 'Magnifier')) resistance = false;
    if (sides.some((side) => [side.active, ...side.bench].some((p) => p && passive(p)?.witheringDust))) resistance = false;
    // Tropical Motion: the attacking player's Active Tropius takes the opponent's Resistance away.
    if (me.active && passive(me.active)?.tropicalMotion) resistance = false;
    // Sunlight: with Lunatone in play, the player's Psychic and Fighting Pokémon ignore Resistance. Disturbance Scales: every one of them.
    const mine = [me.active, ...me.bench];
    if (mine.some((q) => q && passive(q)?.disturbanceScales)) resistance = false;
    // Silent Waves (an Ability; θ Stop keeps it off): with the player's Azelf in play, the opponent's Pokémon have no Resistance.
    if (mine.some((q) => q && passive(q)?.silentWaves) && mine.some((q) => q && namesMatch(def(state.cards, q).name, 'Azelf'))) resistance = false;
    // Badge of Discipline: the player's Pokémon of its type ignore Resistance.
    if (mine.some((q) => q && passive(q)?.noResistanceFor && hasType(attackerDef, passive(q)!.noResistanceFor!))) resistance = false;
    if ((hasType(attackerDef, 'psychic') || hasType(attackerDef, 'fighting')) && mine.some((q) => q && passive(q)?.sunlight) && mine.some((q) => q && namesMatch(def(state.cards, q).name, 'Lunatone'))) resistance = false;
    // Holon Energy FF with a basic Fighting Energy card: the attacker's damage isn't affected by Resistance.
    if (holonWith(attacker, state.cards, 'FF', 'fighting')) resistance = false;
    // Ancient Tentacles: the attacking player's Omanyte line and Kabuto line ignore Resistance.
    if ([me.active, ...me.bench].some((q) => q && passive(q)?.ancientTentacles?.some((n) => namesMatch(attackerDef.name, n)))) resistance = false;
    // Cinnabar City Gym, and Weakness Guard: no Weakness.
    // Ancient Tomb: no Weakness, but for Pokémon-ex and Pokémon with an owner in their names.
    const tomb = stadium === 'Ancient Tomb' && !defenderDef.ex && !hasOwner(defenderDef.name);
    // Dragon Veil: no Weakness for the Active Pokémon of a player with one working; Dark Condition: none with Darkness Energy attached.
    const veiled = [opp.active, ...opp.bench].some((q) => q && passive(q)?.dragonVeil);
    const condition = passive(defender)?.noWeaknessWith;
    const conditioned = !!condition && energyPool(defender, state.cards).some((e) => counts(e, condition));
    // Ancient Protection: the Defending player's Omanyte line and Kabuto line have no Weakness. Hydro Barrier: nor their
    // Water Pokémon, while the Rayquaza δ has a Holon Energy card attached.
    // Mental Shroud: none for any of their Pokémon, while its partners are in play.
    const shrouded = [opp.active, ...opp.bench].some((q) => q && passive(q)?.noWeaknessWhen?.(opp, state.cards));
    const ancientProtected = [opp.active, ...opp.bench].some((q) => q && passive(q)?.ancientProtection?.some((n) => namesMatch(defenderDef.name, n))) || shrouded;
    const hydroBarred = hasType(defenderDef, 'water') && [opp.active, ...opp.bench].some((q) => q && passive(q)?.hydroBarrier && q.energy.some((e) => !e.provides && !e.windless && lookupCard(state.cards, e.defId).name.startsWith('Holon Energy')));
    // Stealthy Body: no Weakness while any Stadium card is in play.
    const weaknessOff = shining || (!!passive(defender)?.stealthyBody && !!stadiumInPlay(state)) || defender.effects?.noWeaknessTurn === turn || (stadium === 'Cinnabar City Gym' && hasType(attackerDef, 'water') && defenderDef.name.includes('Blaine')) || attachedCount(state.cards, defender, 'Weakness Guard') > 0 || energyCount(state.cards, defender, 'Weakness Guard Energy') > 0 || tomb || veiled || conditioned || !!passive(defender)?.noWeakness || ([opp.active, ...opp.bench].some((q) => q && passive(q)?.moonlightVeil) && evolvedFromName(state.cards, defender, 'Eevee')) || ['Protective Orb', 'Bubble Coat', 'Weakness Policy'].some((n) => toolNamed(state.cards, defender, n)) || (hasType(defenderDef, 'metal') && toolNamed(state.cards, defender, 'Metal Frying Pan')) || (hasType(defenderDef, 'psychic') && [opp.active, ...opp.bench].some((q) => q && passive(q)?.psychicAura)) || holonWith(defender, state.cards, 'FF', 'fire') || ancientProtected || hydroBarred || active(defender.effects?.weaknessOffUntil, turn) || (stadium === "Glacia's Stadium" && hasType(defenderDef, 'water') && !defenderDef.ex) || (stadium === 'Holon Legacy' && isDelta(state.cards, defender)) || (stadium === 'Sunyshore City Gym' && hasType(defenderDef, 'lightning')) || (stadium === 'Altar of the Sunne' && (hasType(defenderDef, 'fire') || hasType(defenderDef, 'metal'))) ||(stadium === 'Shadow Circle' && energyPool(defender, state.cards).some((e) => counts(e, 'darkness'))) || [opp.active, ...opp.bench].some((q) => q && passive(q)?.erasingSound) || (!!passive(defender)?.starBarrier && defender.energy.length > 0) || (defender.energy.length > 0 && [opp.active, ...opp.bench].some((q) => q && passive(q)?.leafTailor)) || (hasType(defenderDef, 'grass') && [opp.active, ...opp.bench].some((q) => q && passive(q)?.greenShield)) || [opp.active, ...opp.bench].some((q) => { const type = q && passive(q)?.noWeaknessType; return !!type && hasType(defenderDef, type); }) || (stadium === 'Plasma Frigate' && defender.energy.some((e) => !e.provides && lookupCard(state.cards, e.defId).name === 'Plasma Energy')) || energyCount(state.cards, defender, 'Flash Energy') > 0 || (!!defenderDef.restored && [opp.active, ...opp.bench].some((q) => q && passive(q)?.restoredBarrier));
    // Charm: the attacker's damage is less, before Weakness and Resistance.
    const before = amount;
    amount = noted('Charm', amount, charmed(amount));
    if (amount < before) log(`Charm reduced ${attackerDef.name}'s damage by ${before - amount}.`);
    // Delta Reduction: less damage to it, before Weakness and Resistance. Extra Smoke: 10 less for each of its player's, to a Stage 2 Pokémon-ex.
    const lessBefore = defender.effects?.reduceBefore;
    const smoke = defenderDef.ex && defenderDef.stage === 'stage2' ? 10 * [opp.active, ...opp.bench].filter((q) => q && passive(q)?.extraSmoke).length : 0;
    const before2 = (lessBefore && active(lessBefore.until, turn) ? lessBefore.amount : 0) + smoke;
    if (before2 && amount > 0) {
      amount = noted(smoke && !lessBefore ? 'Extra Smoke' : 'Less damage from an earlier attack', amount, Math.max(0, amount - before2));
      log(`The damage to ${defenderDef.name} was reduced by ${before2}.`, opp.id);
    }
    // Togepi's Snivel: less damage from the Pokémon it was used on, before weakness and resistance.
    const snivel = attacker.effects?.pounce;
    if (snivel?.beforeWeakness && snivel.target === baseUid(defender) && active(snivel.until, turn)) {
      amount = noted('Snivel', amount, Math.max(0, amount - snivel.amount));
      log(`The damage to ${defenderDef.name} was reduced by ${snivel.amount}.`, opp.id);
    }
    // Shield Energy: 10 less for each on the (Metal) Defending Pokémon, before Weakness and Resistance (onlyType discards it from any other).
    const shield = 10 * energyCount(state.cards, defender, 'Shield Energy');
    if (shield && amount > 0) {
      amount = noted('Shield Energy', amount, Math.max(0, amount - shield));
      log(`Shield Energy reduced the damage to ${defenderDef.name} by ${shield}.`, opp.id);
    }
    // As the damage is done: the attack may have discarded its Darkness Energy first (Dark Fire).
    // Hunch, Blaze: more with little HP left. Vigorous Aura (either Active Pokémon's): more for each Active Pokémon's attack.
    // Pivot Throw: more to the Pokémon that used it, this turn.
    const low = fromAttacker(defender)?.lowHpBoost;
    const aura = [me.active, opp.active].reduce((n, a) => n + (a ? (passive(a)?.vigorousAura ?? 0) : 0), 0);
    const pivot = active(defender.effects?.pivot, turn) ? 10 : 0;
    // Hitmonlee's Stages of Evolution; Solid Rage and Reversal Aura while the attacking player has more Prize cards left.
    const behind = me.prizes.length > opp.prizes.length;
    const rage = behind && toolNamed(state.cards, attacker, 'Solid Rage') ? 20 : 0;
    // Avenging Aura: the same, its attacks only more.
    const reversal = behind ? (fromAttacker(defender)?.reversalAura ?? 0) + (fromAttacker(defender)?.avengingAura ?? 0) : 0;
    // Paranoid, Ancient Fang: more while their condition holds. Delta Reactor (each one, agreed): 10 more for a δ Pokémon while a Holon Stadium is in play.
    const more = fromAttacker(defender)?.defendingMore;
    // Tyrannical Heart: more while its player has no more Pokémon in play than the opponent.
    const tyrant = fromAttacker(defender)?.tyrannicalHeart;
    const conditional = (more && more.when(attacker, me, state.cards) ? more.more : 0) + (tyrant && inPlayCount(me) <= inPlayCount(opp) ? tyrant.more : 0);
    const reactor = stadium?.includes('Holon') && isDelta(state.cards, attacker) ? 10 * [me.active, ...me.bench].filter((q) => q && passive(q)?.deltaReactor).length : 0;
    // Crystal Laser: more on the turn after.
    const laser = attacker.effects?.nextTurnMore?.turn === turn ? attacker.effects.nextTurnMore.amount : 0;
    // Battle Aura (δ Pokémon), Extra Feather (Stage 2 Pokémon-ex): 10 more for each of the attacking player's.
    const allies = [me.active, ...me.bench].reduce((n, q) => {
      const kind = q ? passive(q)?.allyMore : undefined;
      // Ancient Scream, Fight Song: `amount` more for each, to the player's Pokémon (of its type).
      // Power Huddle: only from the Bench, only to an Evolution Pokémon.
      if (typeof kind === 'object' && ((kind.benchedOnly && q === me.active) || (kind.toEvolved && !isEvolved(state.cards, defender)))) return n;
      if (typeof kind === 'object') return n + ((!kind.type || hasType(attackerDef, kind.type)) && (!kind.types || kind.types.some((t) => hasType(attackerDef, t))) &&(!kind.basicOnly || isBasicInPlay(attackerDef)) && (!kind.except || !namesMatch(attackerDef.name, kind.except)) && (!kind.only || [kind.only].flat().some((n) => namesMatch(attackerDef.name, n))) ? kind.amount : 0);
      const fits = kind === 'delta' ? isDelta(state.cards, attacker) : kind === 'stage2ex' ? !!attackerDef.ex && attackerDef.stage === 'stage2' : false;
      return n + (fits ? 10 : 0);
    }, 0);
    // Dragon DNA: 30 more with an attack of its Basic Pokémon's.
    const dna = fromAttacker(defender)?.dragonDna && !!attackSource && attackSource === attacker.evolvedFrom[0]?.defId ? 30 : 0;
    // Rainbow Scale: 40 more to a Defending Pokémon weak to a type of Energy attached to it, without a Special Energy card attached.
    const weakTo = defenderDef.weakness ? [defenderDef.weakness.type, ...(defenderDef.moreWeakness ?? [])] : [];
    const scale =
      fromAttacker(defender)?.rainbowScale && !attacker.energy.some((e) => isSpecialEnergy(state.cards, e)) && weakTo.some((t) => energyPool(attacker, state.cards).some((e) => counts(e, t))) ? 40 : 0;
    // Fury Blaze: 50 more while the opponent has 3 or fewer Prize cards left. Anger Point: 40 more with damage counters on it.
    const fury = (fromAttacker(defender)?.furyBlaze && opp.prizes.length <= 3 ? 50 : 0) + (fromAttacker(defender)?.angerPoint && attacker.damage ? 40 : 0);
    // Rivalry: 50 more while the opponent has a Pokémon LV.X in play. Revenge Fang: 40 more with fewer Benched Pokémon than the opponent.
    const rivalry = fromAttacker(defender)?.rivalry && [opp.active, ...opp.bench].some((q) => q && def(state.cards, q).stage === 'levelUp') ? 50 : 0;
    const revenge = fromAttacker(defender)?.revengeFang && me.bench.filter(Boolean).length < opp.bench.filter(Boolean).length ? 40 : 0;
    // Enthusiasm: 60 more for Poliwag, Poliwhirl and Poliwrath while the player has all three in play, with a working Politoed.
    const poli = ['Poliwag', 'Poliwhirl', 'Poliwrath'];
    const team = [me.active, ...me.bench];
    const enthused = poli.some((n) => namesMatch(attackerDef.name, n)) && team.some((q) => q && passive(q)?.enthusiasm) && poli.every((n) => team.some((q) => q && namesMatch(def(state.cards, q).name, n))) ? 60 : 0;
    // Buck's Training: 10 more while it's the player's Supporter in play.
    // Sunny Day: 10 more for Grass and Fire Pokémon. Green Dignity: 10 more for each Grass Pokémon on the Bench while behind on Prize cards. No Guard: 60 more.
    const sunny = (hasType(attackerDef, 'grass') || hasType(attackerDef, 'fire')) && team.some((q) => q && passive(q)?.sunnyDay) ? 10 : 0;
    const dignity = fromAttacker(defender)?.greenDignity && me.prizes.length > opp.prizes.length ? 10 * me.bench.filter((q) => q && hasType(def(state.cards, q), 'grass')).length : 0;
    const noGuard = (fromAttacker(defender)?.noGuard ? 60 : 0) + (fromAttacker(defender)?.revengeSeed && me.grassKnockedOutTurn === opponentsLastTurn(turn, opp.lastTurnPlayed) ? 60 : 0) + (attacker.effects?.cheerfulVoice === turn ? 60 : 0) + (fromAttacker(defender)?.overgrow && inPlayDef(state.cards, attacker).hp - attacker.damage <= 60 ? 30 : 0) + (fromAttacker(defender)?.compoundEyes && !!opp.active && !!def(state.cards, opp.active).power && !!pokemonPower(opp.active)?.body ? 30 : 0) + (fromAttacker(defender)?.fireFormation ? 10 * me.bench.filter((q) => q && hasType(def(state.cards, q), 'fire')).length : 0) + (fromAttacker(defender)?.competitiveness && me.supporterTurn !== turn ? 30 : 0) + (toolNamed(state.cards, attacker, 'Expert Belt') ? 20 : 0) + (toolNamed(state.cards, attacker, 'Dark Claw') && hasType(attackerDef, 'darkness') ? 20 : 0) + (fromAttacker(defender)?.berserk && attacker.damage > 0 ? 60 : 0) + (me.blackBeltTurn === turn ? 40 : 0) + (me.schemeTurn === turn ? 20 : 0) + (attacker.effects?.danceBoost ? 100 : 0) + (me.steamUp?.turn === turn && isBasicInPlay(attackerDef) && hasType(attackerDef, 'fire') ? 30 * me.steamUp.count : 0);
    const buck = me.supporterTurn === turn && me.supporterUid && me.discard.concat(me.hand).some((c) => c.uid === me.supporterUid && lookupCard(state.cards, c.defId).name === "Buck's Training") ? 10 : 0;
    // Echoed Voice, Leaf Wallop: more for the attack named, the turn after.
    const echo = attacker.effects?.attackMore?.turn === turn && attacker.effects.attackMore.attack === attackName ? attacker.effects.attackMore.amount : 0;
    // Strong Cheer: 30 more from any of the attacking player's Pokémon while one has it working (only 1 Strong Cheer).
    // Power Cheer (only 1): 30 more for the attacking player's Pokémon-GX that evolve from Eevee. Beast Boost: 20 more for each
    // Prize card the player has taken; Beastite (an Ultra Beast's Tool): 10 more for each. Altered Creation-GX: 30 more for the rest of the game.
    const taken = Math.max(0, 6 - me.prizes.length);
    const powerCheer = isPokemonGX(attackerDef) && !!attackerDef.evolvesFrom && namesMatch(attackerDef.evolvesFrom, 'Eevee') && mine.some((q) => q && passive(q)?.powerCheer) ? 30 : 0;
    const boosted = (fromAttacker(defender)?.beastBoost ? 20 * taken : 0) + (isUltraBeast(attackerDef) ? 10 * taken * toolsOf(state.cards, attacker).filter((t) => t.name === 'Beastite').length : 0) + (me.alteredCreation ? 30 : 0);
    const cheer = Math.max(0, ...mine.map((q) => (q ? (passive(q)?.strongCheer ?? 0) : 0))) + powerCheer + boosted;
    const boost = cheer + (low && attackerDef.hp - attacker.damage <= low.hpLeft ? low.more : 0) + echo + aura + pivot + (fromAttacker(defender)?.attackMore ?? 0) + rage + reversal + conditional + reactor + laser + allies + dna + scale + fury + rivalry + revenge + enthused + buck + sunny + dignity + noGuard;
    if (amount > 0 && boost) {
      amount = noted(attackerDef.power?.name ?? 'More damage', amount, amount + boost);
      log(`${boost} more damage.`);
    }
    const dark = darkMore(defender);
    if (amount > 0 && dark) {
      amount = noted('Darkness Energy', amount, amount + dark);
      log(`Darkness Energy: ${dark} more damage.`);
    }
    // Metal Energy (Neo Genesis's, Aquapolis's) on a non-Metal attacker: 10 less for each, before Weakness and Resistance.
    const metalLess = metalDrawback(state.cards, attacker, 'before');
    if (amount > 0 && metalLess) {
      amount = noted('Metal Energy', amount, Math.max(0, amount - metalLess));
      log(`Metal Energy: ${metalLess} less damage.`);
    }
    // PlusPower (Black & White series): 10 more for each played this turn, before Weakness and Resistance.
    const plus = me.plusPowers?.turn === turn ? 10 * me.plusPowers.count : 0;
    if (amount > 0 && plus) {
      amount = noted('PlusPower', amount, amount + plus);
      log(`PlusPower: ${plus} more damage.`);
    }
    // Plasma Freeze, Plasma Blast: Power Connect (each of the player's working ones), Iris (this turn) and Silver Bangle (on a
    // Pokémon that isn't a Pokémon-EX, to a Pokémon-EX): more to the Active Pokémon, before Weakness and Resistance.
    const connect = [me.active, ...me.bench].reduce((n, q) => n + (q ? (passive(q)?.activeMore?.(attacker, state.cards) ?? 0) : 0), 0);
    const iris = me.moreToActive?.turn === turn ? me.moreToActive.amount : 0;
    const bangle = !attackerDef.pokemonEX && defenderDef.pokemonEX && toolNamed(state.cards, attacker, 'Silver Bangle') ? 30 : 0;
    // Strong Energy: 20 more for each on a Fighting Pokémon. Fighting Stadium: 20 more from a Fighting Pokémon to a Pokémon-EX.
    const strong = hasType(attackerDef, 'fighting') ? 20 * energyCount(state.cards, attacker, 'Strong Energy') : 0;
    const arena = stadium === 'Fighting Stadium' && hasType(attackerDef, 'fighting') && defenderDef.pokemonEX ? 20 : 0;
    // Devoured Field: 10 more from a Darkness or Dragon Pokémon (either player's) to the opponent's Active Pokémon.
    const devoured = stadium === 'Devoured Field' && (hasType(attackerDef, 'darkness') || hasType(attackerDef, 'dragon')) ? 10 : 0;
    // Beast Energy ◇: 30 more from the Ultra Beast it's attached to.
    const beast = attackerDef.ultraBeast ? 30 * energyCount(state.cards, attacker, 'Beast Energy ◇') : 0;
    // Electropower: 30 more from a Lightning Pokémon for each played this turn.
    const electro = me.electropower?.turn === turn && hasType(attackerDef, 'lightning') ? 30 * me.electropower.count : 0;
    // Martial Arts Dojo: 10 more from a Pokémon (not an Ultra Beast) with basic Fighting Energy attached, either player's; 40 with more Prize cards left.
    const dojo = stadium === 'Martial Arts Dojo' && !isUltraBeast(attackerDef) && attacker.energy.some((e) => isEnergyCardOf(e, state.cards, 'fighting') && isBasicEnergy(lookupCard(state.cards, e.defId))) ? (me.prizes.length > opp.prizes.length ? 40 : 10) : 0;
    // Misty's Cerulean City Gym: 40 more from a Starmie-GX (either player's) to the opponent's Active Pokémon.
    const cerulean = stadium === 'Misty’s Cerulean City Gym' && namesMatch(attackerDef.name, 'Starmie-GX') ? 40 : 0;
    for (const [label, more] of [['Electropower', electro], ['Power Connect', connect], [me.moreToActive?.source ?? 'Iris', iris], ['Silver Bangle', bangle], ['Strong Energy', strong], ['Fighting Stadium', arena], ['Devoured Field', devoured], ['Beast Energy ◇', beast], ['Martial Arts Dojo', dojo], ['Misty’s Cerulean City Gym', cerulean]] as const) {
      if (amount <= 0 || !more) continue;
      amount = noted(label, amount, amount + more);
      log(`${label}: ${more} more damage.`);
    }
    // A Pokémon Tool's more damage (Crystal Edge), before Weakness and Resistance.
    for (const tool of toolsOf(state.cards, attacker)) {
      const toolMore = trainerEffect(tool.tool.card.defId)?.toolMore?.(attackerDef, defenderDef, attacker) ?? 0;
      if (amount > 0 && toolMore) {
        amount = noted(tool.name, amount, amount + toolMore);
        log(`${tool.name}: ${toolMore} more damage.`);
      }
    }
    // Sap Sipper: more to the opponent's Pokémon of its type, before Weakness and Resistance.
    const sap = fromAttacker(defender)?.typeBonus;
    if (amount > 0 && sap && hasType(defenderDef, sap.type)) {
      const label = attackerDef.power?.name ?? 'Sap Sipper';
      amount = noted(label, amount, amount + sap.more);
      log(`${label}: ${sap.more} more damage.`);
    }
    // Parallel City: 20 less from the Grass, Fire and Water Pokémon of the player it doesn't face, before Weakness and Resistance.
    if (amount > 0 && parallelCity(attackerDef)) {
      amount = noted('Parallel City', amount, Math.max(0, amount - 20));
      log('Parallel City: 20 less damage.');
    }
    // Reverse Valley, facing the attacking player: 10 more from a Darkness Pokémon, before Weakness and Resistance.
    if (amount > 0 && reverseValley(me) && hasType(attackerDef, 'darkness')) {
      amount = noted('Reverse Valley', amount, amount + 10);
      log('Reverse Valley: 10 more damage.');
    }
    // Jamming Net (a Pokémon Tool's `damageLess`): less to the opponent's Pokémon, before Weakness and Resistance.
    for (const tool of toolsOf(state.cards, attacker)) {
      const jammed = trainerEffect(tool.tool.card.defId)?.damageLess ?? 0;
      if (amount > 0 && jammed) {
        amount = noted(tool.name, amount, Math.max(0, amount - jammed));
        log(`${tool.name}: ${jammed} less damage.`);
      }
    }
    const r = rEnergy();
    if (amount > 0 && r) {
      amount = noted('R Energy', amount, amount + r);
      log(`R Energy: ${r} more damage.`);
    }
    const gene = powerGene(defender);
    if (amount > 0 && gene) {
      amount = noted('Power Gene', amount, amount + gene);
      log(`Power Gene: ${gene} more damage.`);
    }
    // Power Pinchers (its player's Active Pokémon's) and Dragon Dance: more damage, before Weakness and Resistance.
    const pinchers = me.active ? (passive(me.active)?.powerPinchers ?? 0) : 0;
    if (amount > 0 && pinchers) {
      amount = noted('Power Pinchers', amount, amount + pinchers);
      log(`Power Pinchers: ${pinchers} more damage.`);
    }
    // Dragon Dance, Bay Dance: more to the Defending Pokémon from whichever Pokémon attacks next turn (agreed: never the Bench).
    if (amount > 0 && me.dragonDanceTurn === turn) {
      const more = me.dragonDanceMore ?? 40;
      amount = noted(me.dragonDanceSource ?? 'Dragon Dance', amount, amount + more);
      log(`${me.dragonDanceSource ?? 'Dragon Dance'}: ${more} more damage.`);
    }
    // Overzealous: more while the opponent has a Pokémon-ex in play.
    const zeal = fromAttacker(defender)?.overzealous;
    if (amount > 0 && zeal && [opp.active, ...opp.bench].some((q) => q && def(state.cards, q).ex)) {
      amount = noted(attackerDef.power!.name, amount, amount + zeal);
      log(`${attackerDef.power!.name}: ${zeal} more damage.`);
    }
    // Sunyshore City Gym: no Resistance for Lightning Pokémon's attacks.
    if (stadium === 'Sunyshore City Gym' && hasType(attackerDef, 'lightning')) resistance = false;
    // Ruins of Alph: no Resistance.
    if (stadium === 'Ruins of Alph') resistance = false;
    // Magnetic Storm: no Resistance for Psychic and Fighting Pokémon's attacks.
    if (stadium === 'Magnetic Storm' && (hasType(attackerDef, 'psychic') || hasType(attackerDef, 'fighting'))) resistance = false;
    // EX Deoxys's Strength Charm: 10 more before Weakness and Resistance (Expedition's adds it after); discarded at the end
    // of the turn its Pokémon attacks.
    const charm = toolsOf(state.cards, attacker).find((t) => t.name === 'Strength Charm');
    const charmEarly = !!charm && /before applying Weakness/.test((lookupCard(state.cards, charm.tool.card.defId) as { text?: string }).text ?? '');
    if (charmEarly) charm!.tool.until = turn;
    if (amount > 0 && charmEarly) {
      amount = noted('Strength Charm', amount, amount + 10);
      log('Strength Charm: 10 more damage.');
    }
    amount = noted(opp.active ? (def(state.cards, opp.active).power?.name ?? 'Less damage') : 'Less damage', amount, intimidated(amount, opp));
    // Secret Key (the Defending player's): their Pokémon of its type have that much Resistance.
    const keys = [opp.active, ...opp.bench].flatMap((q) => (q && passive(q)?.resistanceTo ? [passive(q)!.resistanceTo!] : []));
    const secretKey = keys.find((k) => hasType(defenderDef, k.type))?.amount;
    // Enervating Pollen: Resistance takes off at most 10. Psychic Zone (either player's): no Psychic Weakness. Secret Territory
    // (with its player's Mesprit and Azelf in play): every Weakness ×4, as Allergy Panic.
    const rules = { resistance, weakness: !weaknessOff && !noWeakness, resistanceLess: stadium === 'Resistance Gym' ? 20 : 0, resistanceCap: enervatingPollen(sides, state.cards) ? 10 : undefined, weaknessIgnore: opp.bench.some((q) => q && passive(q)?.darkHole) ? ('darkness' as const) : sides.some((side) => [side.active, ...side.bench].some((q) => q && passive(q)?.psychicZone)) ? ('psychic' as const) : undefined, doubleWeakness: stadium === 'Lake Boundary' || sides.some((side) => [side.active, ...side.bench].some((q) => q && passive(q)?.boundaryAura)), weaknessTimes: sides.some((side) => [side.active, ...side.bench].some((q) => q && (passive(q)?.allergyPanic || (passive(q)?.secretTerritory && ['Mesprit', 'Azelf'].every((n) => [side.active, ...side.bench].some((r) => r && namesMatch(def(state.cards, r).name, n))))))) ? 4 : undefined, resistanceAmount: secretKey };
    // Brick Smash (`keepWeakness`): nothing on the Defending Pokémon but its Weakness changes the damage.
    let damage = amount;
    if (weakness && (!swift || keepWeakness)) {
      // Weakness, then Resistance, noted apart.
      const weak = applyWeaknessResistance(amount, typesOf(attackerDef), defenderDef, defender.effects, { ...rules, resistance: false });
      // Power Claw (`keepResistance`): Resistance too.
      damage = applyWeaknessResistance(amount, typesOf(attackerDef), defenderDef, defender.effects, swift && !keepResistance ? { ...rules, resistance: false } : rules);
      noted(`Weakness (${rules.weaknessTimes ? `×${rules.weaknessTimes}` : rules.doubleWeakness ? '×2' : weaknessLabel(defenderDef.weakness)})`, amount, weak);
      noted('Resistance', weak, damage);
    }
    // Misty: 20 more each, for a Pokémon with Misty in its name, if the attack does damage after Weakness and Resistance.
    const misty = me.misty?.turn === turn && attackerDef.name.includes('Misty') ? me.misty.count : 0;
    if (damage > 0 && misty) {
      damage = noted('Misty', damage, damage + 20 * misty);
      log(`Misty: ${20 * misty} more damage.`);
    }
    // Strength Charm: 10 more, if the attack damages it after Weakness and Resistance; it's discarded at the end of the turn.
    if (damage > 0 && charm?.name === 'Strength Charm' && !charmEarly) {
      damage = noted('Strength Charm', damage, damage + 10);
      charm.tool.until = turn;
      log('Strength Charm: 10 more damage.');
    }
    // Frog Song: 40 more, if the attack damages it after Weakness and Resistance, while more than 3 Poliwag line Pokémon are in play.
    if (damage > 0 && fromAttacker(defender)?.frogSong && frogs() > 3) {
      damage = noted('Frog Song', damage, damage + 40);
      log('Frog Song: 40 more damage.');
    }
    // Screech: 20 more to it, if the attack damages it after Weakness and Resistance.
    if (damage > 0 && !swift && active(defender.effects?.screech, turn)) {
      damage = noted('Screech', damage, damage + 20);
      log(`Screech: 20 more damage to ${defenderDef.name}.`, opp.id);
    }
    // Sand Eject: more to it on the turn it was set for, if the attack damages it after Weakness and Resistance.
    const exposed = defender.effects?.exposed;
    if (damage > 0 && !swift && exposed?.turn === turn) {
      damage = noted('Sand Eject', damage, damage + exposed.amount);
      log(`${exposed.amount} more damage to ${defenderDef.name}.`, opp.id);
    }
    // Silver Wind: 30 more to it, if the attack damages it after Weakness and Resistance.
    if (damage > 0 && !swift && active(defender.effects?.silverWind, turn)) {
      damage = noted('Silver Wind', damage, damage + 30);
      log(`Silver Wind: 30 more damage to ${defenderDef.name}.`, opp.id);
    }
    if (damage > 0 && vermilionBonus) {
      damage = noted('Vermilion City Gym', damage, damage + 10);
      vermilionBonus = false;
      log('Vermilion City Gym: 10 more damage.');
    }
    // PlusPower adds 10 each, then Defender takes off 20 each (both after weakness and resistance).
    if (damage > 0) {
      damage = noted('PlusPower', damage, damage + 10 * attachedCount(state.cards, attacker, 'PlusPower'));
      damage = noted('Defender', damage, Math.max(0, damage - (swift ? 0 : 20 * attachedCount(state.cards, defender, 'Defender'))));
    }
    // Metal Energy (Expedition's) on a non-Metal attacker: 10 less for each, after Weakness and Resistance.
    const metalAfter = metalDrawback(state.cards, attacker, 'after');
    if (damage > 0 && metalAfter) {
      damage = noted('Metal Energy', damage, Math.max(0, damage - metalAfter));
      log(`Metal Energy: ${metalAfter} less damage.`);
    }
    // Double Rainbow Energy: 10 less damage from the Pokémon it's attached to, after Weakness and Resistance.
    if (damage > 0 && doubleRainbow()) {
      damage = noted('Double Rainbow Energy', damage, Math.max(0, damage - 10));
      log('Double Rainbow Energy: 10 less damage.');
    }
    // A run's items (X Defend, Leaf Jacket…) take some off too.
    const guard = ruleGuard(state, opp.id, typesOf(defenderDef));
    if (damage > 0 && guard > 0) {
      damage = noted(state.rules?.find((r) => r.kind === 'damageGuard' && r.player === opp.id)?.label ?? 'Battle rule', damage, Math.max(0, damage - guard));
      log(`The damage to ${defenderDef.name} was reduced by ${guard}.`, opp.id);
    }
    // Pounce and Snivel: less damage from the Pokémon they were used on (also after weakness and resistance).
    const pounce = attacker.effects?.pounce;
    if (damage > 0 && pounce && !pounce.beforeWeakness && pounce.target === baseUid(defender) && active(pounce.until, turn)) {
      damage = noted('Pounce', damage, Math.max(0, damage - pounce.amount));
      log(`The damage to ${defenderDef.name} was reduced by ${pounce.amount}.`, opp.id);
    }
    const effects = defender.effects;
    if (!swift) {
      if (damage > 0 && active(effects?.minimize, turn)) {
        damage = noted('Minimize', damage, Math.max(0, damage - 20));
        log(`Minimize reduced the damage to ${defenderDef.name} by 20.`, opp.id);
      }
      // Sprout Tower: Colorless Pokémon's attacks do 30 less, after Weakness and Resistance.
      if (damage > 0 && sproutTower(state) && hasType(attackerDef, 'colorless')) {
        damage = noted('Sprout Tower', damage, Math.max(0, damage - 30));
        log(`Sprout Tower reduced the damage to ${defenderDef.name} by 30.`, opp.id);
      }
      // Reverse Valley, facing the defending player: 10 less to a Metal Pokémon, after Weakness and Resistance.
      if (damage > 0 && reverseValley(opp) && hasType(defenderDef, 'metal')) {
        damage = noted('Reverse Valley', damage, Math.max(0, damage - 10));
        log(`Reverse Valley reduced the damage to ${defenderDef.name} by 10.`, opp.id);
      }
      // Metal Energy (the EX rules for every set's, agreed: 10 less for each on a Metal Defending Pokémon; the WOTC-era
      // cards' on any, the user's), after Weakness and Resistance.
      const metal = metalGuard(state.cards, defender);
      if (damage > 0 && metal) {
        damage = noted('Metal Energy', damage, Math.max(0, damage - metal));
        log(`Metal Energy reduced the damage to ${defenderDef.name} by ${metal}.`, opp.id);
      }
      // Psychic Guard: less from a Stage 2 Evolved Pokémon's attack, after Weakness and Resistance.
      const guard = effects?.stage2Guard;
      if (damage > 0 && guard && active(guard.until, turn) && attackerDef.stage === 'stage2' && attacker.evolvedFrom.length) {
        damage = noted('Less damage from an earlier attack', damage, Math.max(0, damage - guard.amount));
        log(`The damage to ${defenderDef.name} was reduced by ${guard.amount}.`, opp.id);
      }
      // Close Combat: a set amount more, after Weakness and Resistance.
      const more = effects?.takeMore;
      if (damage > 0 && more && active(more.until, turn)) {
        damage = noted('More damage from an earlier attack', damage, damage + more.amount);
        log(`${more.amount} more damage to ${defenderDef.name}.`, opp.id);
      }
      // No Guard: 60 more to it.
      if (damage > 0 && passive(defender)?.noGuard) {
        damage = noted('No Guard', damage, damage + 60);
        log(`No Guard: 60 more damage to ${defenderDef.name}.`, opp.id);
      }
      // Crunch: 40 more to a Pokémon it marked, after Weakness and Resistance. Jet Shoot: the same, to the attacker of last turn.
      if (damage > 0 && (active(effects?.crunch, turn) || active(effects?.jetShoot, turn))) {
        damage = noted(active(effects?.crunch, turn) ? 'Crunch' : 'Jet Shoot', damage, damage + 40);
        log(`40 more damage to ${defenderDef.name}.`, opp.id);
      }
      // Burning Spirit: 40 more to a Burned Pokémon (40 however many).
      if (damage > 0 && defender.burned && sides.some((side) => [side.active, ...side.bench].some((q) => q && passive(q)?.burningSpirit))) {
        damage = noted('Burning Spirit', damage, damage + 40);
        log(`Burning Spirit: 40 more damage to ${defenderDef.name}.`, opp.id);
      }
      // Lie Low and Barrier Attack: a set amount less, after Weakness and Resistance.
      const reduced = effects?.reduceDamage;
      if (damage > 0 && reduced && active(reduced.until, turn) && (!reduced.evolvedOnly || isEvolved(state.cards, attacker))) {
        damage = noted('Less damage from an earlier attack', damage, Math.max(0, damage - reduced.amount));
        log(`The damage to ${defenderDef.name} was reduced by ${reduced.amount}.`, opp.id);
      }
      // Cold Fat: 40 less while it's Asleep.
      if (damage > 0 && passive(defender)?.coldFat && defender.condition === 'asleep') {
        damage = noted('Cold Fat', damage, Math.max(0, damage - 40));
        log(`Cold Fat reduced the damage to ${defenderDef.name} by 40.`, opp.id);
      }
      // Armor Stone: coins until tails, 10 less for each heads.
      if (damage > 0 && passive(defender)?.armorStone) {
        let heads = 0;
        while (heads < 60 && flipCoin(state, 'Armor Stone', opp.id)) heads++;
        if (heads) {
          damage = noted('Armor Stone', damage, Math.max(0, damage - 10 * heads));
          log(`Armor Stone reduced the damage to ${defenderDef.name} by ${10 * heads}.`, opp.id);
        }
      }
      // Airy Wall: no damage from an attacker with 2 or fewer Energy cards attached.
      if (damage > 0 && airy(defender)) {
        damage = noted('Airy Wall', damage, 0);
        log(`Airy Wall prevented the damage to ${defenderDef.name}.`, opp.id);
      }
      damage = unownGuarded(defender, damage, opp);
      damage = barriers(defender, armor(defender, damage, opp), opp);
      // Light Screen and Deflector: half the damage, rounded down to the nearest 10, after everything else (like Kabuto Armor).
      if (damage > 0 && active(effects?.lightScreen, turn)) {
        damage = noted('Half damage from an earlier attack', damage, Math.floor(damage / 20) * 10);
        log(`The damage to ${defenderDef.name} was halved.`, opp.id);
      }
      if (damage >= 30 && (passive(defender)?.invisibleWall || active(effects?.pulseGuard, turn))) {
        log(`${passive(defender)?.invisibleWall ? 'Invisible Wall' : 'Pulse Guard'} prevented the damage to ${defenderDef.name}.`, opp.id);
        damage = noted(passive(defender)?.invisibleWall ? 'Invisible Wall' : 'Pulse Guard', damage, 0);
      }
      const upTo = effects?.preventUpTo && active(effects.preventUpTo.until, turn) ? effects.preventUpTo.amount : 0;
      if (active(effects?.preventDamage, turn) || (active(effects?.harden, turn) && damage <= 30) || (damage > 0 && damage <= upTo)) {
        log(`The damage to ${defenderDef.name} was prevented.`, opp.id);
        damage = noted('Prevented by an earlier attack', damage, 0);
      }
      // Slime: the attacking player flips; tails prevents the damage.
      if (damage > 0 && active(effects?.slime, turn) && !flipCoin(state, 'Slime', me.id)) {
        log(`Slime prevented the damage to ${defenderDef.name}.`, opp.id);
        damage = noted('Slime', damage, 0);
      }
      // Dodge: its owner flips; heads prevents the damage.
      if (damage > 0 && active(effects?.dodge, turn) && flipCoin(state, 'Dodge', opp.id)) {
        log(`Dodge prevented the damage to ${defenderDef.name}.`, opp.id);
        damage = noted('Dodge', damage, 0);
      }
      // Reflect Shield: its owner flips; heads prevents the damage and does 20 to the attacker (with Weakness and Resistance, as Fire Wall).
      if (damage > 0 && active(effects?.reflectShield, turn) && flipCoin(state, 'Reflect Shield', opp.id)) {
        const back = applyWeaknessResistance(20, typesOf(defenderDef), attackerDef, attacker.effects);
        attacker.damage += back;
        log(`Reflect Shield prevented the damage to ${defenderDef.name} and did ${back} damage to ${attackerDef.name}.`, opp.id);
        damage = noted('Reflect Shield', damage, 0);
      }
    }
    if (!swift && magicNumber(defender, damage, opp)) damage = noted(defenderDef.power?.name ?? 'Prevented', damage, 0);
    if (damage > capLeft) {
      damage = noted('Charity', damage, capLeft);
      log(`Charity: the damage to ${defenderDef.name} was reduced to ${damage}.`);
    }
    damage = fortitude(defender, opp, damage);
    if (damage === 0) return 0;
    capLeft -= damage;
    defender.damage += damage;
    noteAttackDamage(defender, damage);
    record(defender).damage += damage;
    ko(defender);
    log(`${defenderDef.name} took ${damage} damage.`, opp.id);
    shard(defender, opp);
    grounding(defender, opp);
    expAllEx(defender, opp);
    knockedOutEffects(defender, opp);
    if (effects) delete effects.shadowImages;
    damagedReacts(defender);
    // Territoriality: the defending player's working Nidoking puts 2 damage counters on the attacker (2 however many).
    if (damage > 0 && me.active === attacker && [opp.active, ...opp.bench].some((q) => q && passive(q)?.territoriality)) {
      attacker.damage += 20;
      log(`Territoriality put 2 damage counters on ${pokemonName(state, attacker)}.`, opp.id);
    }
    // Rocky Helmet: on the defending player's Active Pokémon it damages, 2 damage counters on the attacker.
    if (damage > 0 && me.active === attacker && opp.active === defender && toolNamed(state.cards, defender, 'Rocky Helmet')) {
      attacker.damage += 20;
      log(`Rocky Helmet put 2 damage counters on ${pokemonName(state, attacker)}.`, opp.id);
    }
    // Poison Barb: on the defending player's Active Pokémon it damages (even if it's Knocked Out), the attacker is Poisoned.
    if (damage > 0 && me.active === attacker && opp.active === defender && toolNamed(state.cards, defender, 'Poison Barb')) afflictBetweenTurns(state, me.id, attacker, 'poisoned');
    // Ear-Ringing Bell: the same, the attacker Confused.
    if (damage > 0 && me.active === attacker && opp.active === defender && toolNamed(state.cards, defender, 'Ear-Ringing Bell')) afflictBetweenTurns(state, me.id, attacker, 'confused');
    // Giant Bomb: on the defending player's Active Pokémon taking 180 or more from the attack, 10 damage counters on the attacker.
    if (damage >= 180 && me.active === attacker && opp.active === defender && toolNamed(state.cards, defender, 'Giant Bomb')) {
      attacker.damage += 100;
      log(`Giant Bomb put 10 damage counters on ${pokemonName(state, attacker)}.`, opp.id);
    }
    // Dangerous Energy: on the defending player's Active (Darkness) Pokémon an attack by a Pokémon-EX damages, 2 damage counters
    // on the attacker for each (onlyType keeps it on Darkness Pokémon).
    const dangerous = energyCount(state.cards, defender, 'Dangerous Energy');
    if (damage > 0 && dangerous && opp.active === defender && attackerDef.pokemonEX && me.active === attacker) {
      attacker.damage += 20 * dangerous;
      log(`Dangerous Energy put ${2 * dangerous} damage counters on ${pokemonName(state, attacker)}.`, opp.id);
    }
    // Lucky Helmet: on the defending player's Active Pokémon an attack damages, they draw 2 cards.
    if (damage > 0 && opp.active === defender && toolNamed(state.cards, defender, 'Lucky Helmet')) {
      const drawn = opp.deck.splice(0, 2);
      opp.hand.push(...drawn);
      log(`Lucky Helmet: drew ${drawn.length} card${drawn.length === 1 ? '' : 's'}.`, opp.id);
    }
    // Flee (asked before the attack): it switches out once the attack is over, and nothing else the attack does affects it.
    if (flee !== undefined && !fled && opp.bench[flee] && passive(defender)?.flee && defender.damage < defenderDef.hp) {
      fled = defender;
      log(`Flee: ${defenderDef.name} switches out after the attack.`, opp.id);
    }
    // Koga: a Pokémon with Koga in its name poisons the Defending Pokémon it damages this turn.
    if (me.kogaTurn === turn && attackerDef.name.includes('Koga') && opp.active === defender) ctx.inflict('poisoned');
    // Crosscounter: on heads, double the damage back to the attacker, with Weakness and Resistance, even if this Knocks it Out.
    if (active(effects?.crosscounter, turn) && flipCoin(state, 'Crosscounter', opp.id)) {
      const back = applyWeaknessResistance(2 * damage, typesOf(defenderDef), attackerDef, attacker.effects);
      attacker.damage += back;
      log(`Crosscounter: ${defenderDef.name} did ${back} damage to ${attackerDef.name}.`, opp.id);
    }
    // Fire Wall: 10 damage back to the attacker, with Weakness and Resistance, even if this Knocks it Out.
    if (active(effects?.fireWall, turn)) {
      const back = applyWeaknessResistance(10, typesOf(defenderDef), attackerDef, attacker.effects);
      attacker.damage += back;
      log(`Fire Wall: ${defenderDef.name} did ${back} damage to ${attackerDef.name}.`, opp.id);
    }
    // Spike Armor: 4 damage counters on the attacker (Ultra Prism's: `spikeArmorCounters`), even if this Knocks it Out.
    if (active(effects?.spikeArmor, turn)) {
      const spikes = effects?.spikeArmorCounters ?? 4;
      attacker.damage += 10 * spikes;
      log(`Spike Armor put ${spikes} damage counters on ${attackerDef.name}.`, opp.id);
    }
    // Mirror Shell: the same damage back to the attacker, without Weakness or anything else, even if this Knocks it Out.
    if (active(effects?.mirrorShell, turn)) {
      attacker.damage += damage;
      log(`Mirror Shell: ${defenderDef.name} did ${damage} damage back to ${attackerDef.name}.`, opp.id);
    }
    // Counter: on heads (its owner flips), the same damage back to the attacker, without Weakness or Resistance (agreed), even if this Knocks it Out.
    if (active(effects?.counter, turn) && flipCoin(state, 'Counter', opp.id)) {
      attacker.damage += damage;
      log(`Counter: ${defenderDef.name} did ${damage} damage to ${attackerDef.name}.`, opp.id);
    }
    // Counterattack Claws, on the Active Pokémon: heads puts 2 damage counters on the attacker, even if this Knocks it Out; then it's discarded.
    if (opp.active === defender && toolNamed(state.cards, defender, 'Counterattack Claws')) {
      if (flipCoin(state, 'Counterattack Claws', opp.id)) {
        attacker.damage += 20;
        log(`Counterattack Claws put 2 damage counters on ${attackerDef.name}.`, opp.id);
      }
      discardTool(state, opp, defender, 'Counterattack Claws');
    }
    // Rock Guard, on the Active Pokémon: 6 damage counters on the attacker, even if this Knocks it Out.
    // Bursting Balloon: the same, from the opponent's attack.
    for (const guard of ['Rock Guard', 'Bursting Balloon']) {
      if (opp.active !== defender || !toolNamed(state.cards, defender, guard) || (guard === 'Bursting Balloon' && me.active !== attacker)) continue;
      attacker.damage += 60;
      log(`${guard} put 6 damage counters on ${attackerDef.name}.`, opp.id);
    }
    // Reflective Shield: 5 damage counters on the attacker, even if this Knocks it Out. Shell Trap: 8.
    if (active(effects?.reflectiveShield, turn)) {
      attacker.damage += 50;
      log(`Reflective Shield put 5 damage counters on ${attackerDef.name}.`, opp.id);
    }
    if (active(effects?.shellTrap, turn)) {
      attacker.damage += 80;
      log(`Shell Trap put 8 damage counters on ${attackerDef.name}.`, opp.id);
    }
    // EXP.ALL: when the Active Pokémon is Knocked Out, a basic Energy card goes from it to the Pokémon with EXP.ALL, which is discarded.
    if (opp.active === defender && defender.damage >= defenderDef.hp) expAll(opp, defender);
    // Secrete Poison: the attacker is Poisoned and 10 damage to each of the attacking player's benched Pokémon, even if this Knocks it Out.
    // It's Kakuna's attack's effect, so Neutral Shield keeps it off a Mew, Active or Benched, while Kakuna is Evolved.
    if (active(effects?.secretePoison, turn)) {
      const shielded = (p: InPlayPokemon) => isEvolved(state.cards, defender) && !!passive(p)?.neutralShield;
      log(`Secrete Poison: ${attackerDef.name} is now Poisoned, and 10 damage to each benched Pokémon.`);
      if (shielded(attacker)) log(`Neutral Shield: Secrete Poison doesn't affect ${attackerDef.name}.`);
      else if (!conditionFree(attacker, state.cards, selfPassive(attacker))) attacker.poison = Math.max(attacker.poison ?? 0, 10);
      for (const p of me.bench) if (p && !shielded(p)) p.damage += 10;
    }
    if (defender.damage >= defenderDef.hp && active(effects?.destinyBond, turn)) {
      attacker.damage = Math.max(attacker.damage, attackerDef.hp);
      log(`Destiny Bond: ${attackerDef.name} is Knocked Out too.`, opp.id);
    }
    return damage;
  };

  const ctx: AttackContext & { finish: () => void } = {
    state,
    me,
    opp,
    attacker,
    attackerDef,
    finish() {
      settlePlayerEffects();
      const benched = flee === undefined ? null : opp.bench[flee];
      if (!fled || opp.active !== fled || !benched) return;
      clearOnLeavingActive(fled);
      opp.bench[flee!] = fled;
      opp.active = benched;
      log(`${pokemonName(state, benched)} was switched in for ${pokemonName(state, fled)}.`, opp.id);
      stickyHold(state, opp, flee!);
    },
    get defender() {
      return opp.active!;
    },
    get defenderDef() {
      return def(state.cards, opp.active!);
    },
    choices,
    turn,
    flip: () => flipCoin(state, source, me.id),
    oppFlip: () => flipCoin(state, source, opp.id),
    flips: (n) => Array.from({ length: n }, () => ctx.flip()).filter(Boolean).length,
    hit(amount, options) {
      const was = hitting;
      hitting = true;
      try {
        return hitDefender(amount, options);
      } finally {
        hitting = was;
      }
    },
    selfDamage(amount) {
      if (transparent(attacker, me)) return log(`${attackerDef.name} is protected from the attack.`);
      const damage = benchedDamage(attacker, amount > 0 ? amount + frenzy() : amount, me);
      if (damage === 0) return log(`The damage ${attackerDef.name} did to itself was prevented.`);
      attacker.damage += damage;
      log(`${attackerDef.name} did ${damage} damage to itself.`);
    },
    benchDamage(player, amount) {
      if (!player.bench.some(Boolean)) return;
      log(`${amount} damage to each benched Pokémon.`, player.id);
      for (const p of player.bench) {
        if (!p || !benchCanTake(player, p) || !canAffect(player, p)) continue;
        const damage = fortitude(p, player, benchedDamage(p, wideLens(player, p, amount), player));
        if (damage !== amount) log(`${pokemonName(state, p)} took ${damage} damage.`, player.id);
        if (damage === 0) continue;
        p.damage += damage;
        noteAttackDamage(p, damage);
        ko(p);
        shard(p, player);
        grounding(p, player);
        if (player === opp) damagedReacts(p);
        benchGuard(player, p);
      }
    },
    inflict(affliction) {
      const defender = opp.active!;
      const name = pokemonName(state, defender);
      if (untouchable()) return;
      if (conditionProof(def(state.cards, defender)) || conditionFree(defender, state.cards, passive(defender)) || conditionBarred(passive(defender), affliction, defender) || (defender.effects?.flashTouch && affliction !== 'burned') || active(defender.effects?.conditionProof, turn) || greenAroma(opp, defender, state.cards, sides, affliction)) return log(`${name} can't be affected by Special Conditions.`, opp.id);
      if ((affliction === 'poisoned' || affliction === 'toxic') && passive(defender)?.noPoison) return log(`${name} can't be Poisoned.`, opp.id);
      if (affliction !== 'burned' && active(defender.effects?.pollenShield, turn)) return log(`Pollen Shield: ${name} can't be ${affliction === 'toxic' || affliction === 'poisoned' ? 'Poisoned' : conditionLabel(affliction)}.`, opp.id);
      const guard = state.rules?.find((r) => r.kind === 'conditionGuard' && r.player === opp.id && r.conditions.includes(affliction === 'toxic' ? 'poisoned' : affliction));
      if (guard) return log(`${guard.label ?? 'A battle rule'} protected ${name} from that.`, opp.id);
      if (affliction === 'burned') {
        defender.burned = true;
        log(`${name} is now Burned.`, opp.id);
      } else if (affliction === 'poisoned' || affliction === 'toxic') {
        defender.poison = Math.max(defender.poison ?? 0, affliction === 'toxic' ? 20 : 10);
        log(`${name} is now Poisoned${affliction === 'toxic' ? ' (20 damage)' : ''}.`, opp.id);
      } else {
        defender.condition = affliction;
        if (affliction === 'paralyzed') defender.paralyzedTurn = turn;
        log(`${name} is now ${conditionLabel(affliction)}.`, opp.id);
      }
      record(defender).afflictions.push(affliction);
      // Mirror Coat: Poisoned or Burned by the attack, it makes the attacker the same.
      if (affliction !== 'burned' && affliction !== 'poisoned' && affliction !== 'toxic') return;
      if (!passive(defender)?.mirrorCoat || me.active !== attacker) return;
      if (conditionProof(attackerDef) || conditionFree(attacker, state.cards, passive(attacker)) || (affliction !== 'burned' && passive(attacker)?.noPoison)) return;
      if (affliction === 'burned') attacker.burned = true;
      else attacker.poison = Math.max(attacker.poison ?? 0, affliction === 'toxic' ? 20 : 10);
      log(`Mirror Coat: ${attackerDef.name} is now ${affliction === 'burned' ? 'Burned' : 'Poisoned'}.`);
    },
    damageBenched(player, slot, amount, { weakness = false } = {}) {
      const benched = player.bench[slot];
      if (!benched || amount <= 0 || !benchCanTake(player, benched) || !canAffect(player, benched)) return;
      const weakened = weakness ? applyWeaknessResistance(amount, typesOf(attackerDef), def(state.cards, benched), benched.effects) : wideLens(player, benched, amount);
      const damage = fortitude(benched, player, benchedDamage(benched, weakened, player));
      if (damage === 0) return log(`The damage to ${pokemonName(state, benched)} was prevented.`, player.id);
      benched.damage += damage;
      noteAttackDamage(benched, damage);
      ko(benched);
      log(`${pokemonName(state, benched)} took ${damage} damage.`, player.id);
      shard(benched, player);
      grounding(benched, player);
      if (player === opp) damagedReacts(benched);
      benchGuard(player, benched);
    },
    heal(amount) {
      const healed = amount === 'all' ? attacker.damage : Math.min(amount, attacker.damage);
      attacker.damage -= healed;
      if (healed > 0) log(`${attackerDef.name} healed ${healed} damage.`);
    },
    protect(key) {
      (attacker.effects ??= {})[key] = turn + 1;
    },
    affectDefender(fn) {
      if (untouchable()) return;
      fn((opp.active!.effects ??= {}));
    },
    discardDefenderEnergy(uid) {
      if (untouchable()) return;
      const defender = opp.active!;
      if (energyProtected(state.cards, defender)) return log(`Brock's Protection: ${ctx.defenderDef.name}'s Energy can't be removed.`, opp.id);
      if (energyKept(opp, sides, state.cards, defender)) return log(`[Keep]: ${ctx.defenderDef.name}'s Energy cards can't be discarded.`, opp.id);
      const energy = defender.energy.find((e) => e.uid === uid);
      if (!energy) return;
      if (energyKept(opp, sides, state.cards, defender, energy)) return log(`Energy Keeper: ${ctx.defenderDef.name}'s basic Energy can't be discarded.`, opp.id);
      defender.energy = defender.energy.filter((e) => e !== energy);
      log(`Discarded ${lookupCard(state.cards, energy.defId).name} from ${ctx.defenderDef.name}.`, opp.id);
      discardTheirEnergy(state, opp, [energy]);
    },
    switchDefender(slot, opts) {
      if (!opts?.protectedToo && untouchable()) return;
      const benched = opp.bench[slot];
      if (!benched) return;
      swapActive(state, opp, slot, `${pokemonName(state, benched)} was switched in for ${pokemonName(state, opp.active!)}.`);
    },
    useAttack(attack, sourceDefId) {
      // Another attack used as part of this one (copied: Metronome, Skill Hack…), not the attack itself: the GX marker's rule too.
      if (attack.name !== attackName || sourceDefId !== attackSource) {
        const gx = gxRefused(me.gxUsed || me.noGXAttacks, attack);
        if (gx) return log(`${attack.name} did nothing: ${gx.charAt(0).toLowerCase()}${gx.slice(1)}.`);
        spendGX(me, attack);
      }
      const effect = attackEffect(sourceDefId, attack.name);
      if (effect) effect.run(ctx);
      else ctx.hit(attack.damage);
    },
    draw(n) {
      const drawn = me.deck.splice(0, n);
      me.hand.push(...drawn);
      log(`Drew ${drawn.length} card${drawn.length === 1 ? '' : 's'}.`);
    },
    confuseSelf() {
      if (conditionFree(attacker, state.cards, passive(attacker)) || conditionBarred(passive(attacker), 'confused', attacker) || attacker.effects?.flashTouch) return log(`${attackerDef.name} can't be affected by Special Conditions.`);
      attacker.condition = 'confused';
      log(`${attackerDef.name} is now Confused.`);
    },
    sleepSelf() {
      if (conditionFree(attacker, state.cards, passive(attacker)) || conditionBarred(passive(attacker), 'asleep', attacker) || attacker.effects?.flashTouch) return log(`${attackerDef.name} can't be affected by Special Conditions.`);
      attacker.condition = 'asleep';
      log(`${attackerDef.name} is now Asleep.`);
    },
    canAffect: (player, p) => canAffect(player, p) && !revealedTo(player, p),
    after: (fn) => void later.push(fn),
    switchOwn(slot) {
      const benched = me.bench[slot];
      if (!benched) return;
      swapActive(state, me, slot, `${pokemonName(state, attacker)} switched with ${pokemonName(state, benched)}.`);
    },
    returnDefender() {
      if (untouchable()) return;
      const defender = opp.active!;
      const blocked = scoopUpBlocked(state, opp, defender);
      if (blocked) return log(blocked, opp.id);
      opp.hand.push(...cardsOf(defender));
      opp.active = null;
      log(`${pokemonName(state, defender)} and all cards attached to it returned to the hand.`, opp.id);
    },
    attackName,
    attackSource,
    pend(choice) {
      if (readsOppHand(choice as PendingChoice) && handGuard()) return;
      askChoice(state, { ...choice, player: me.id } as PendingChoice);
    },
    opponentChooses(choice) {
      if (OWN_HAND_KINDS.includes(choice.kind) && handGuard()) return;
      askChoice(state, { ...choice, player: opp.id } as PendingChoice);
    },
    handGuarded: () => handGuard(),
    log,
  };
  return ctx;
}
