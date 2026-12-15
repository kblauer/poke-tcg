export type EnergyType =
  | 'grass'
  | 'fire'
  | 'water'
  | 'lightning'
  | 'psychic'
  | 'fighting'
  | 'darkness'
  | 'metal'
  | 'colorless'
  /** Generation 5's Dragon Pokémon (Black & White series): a type with no basic Energy of its own. */
  | 'dragon'
  /** Generation 6's Fairy Pokémon (XY series) and basic Fairy Energy (the user's, 2026-12-13: a type of its own, as Dragon). */
  | 'fairy';

/**
 * A Pokémon card's stage. 'levelUp': a Pokémon LV.X (the Diamond & Pearl era), put onto the Active Pokémon of its name
 * (evolvesOnto); in play it has its previous level's stage (inPlayDef) and can use its attacks (usableAttacks).
 */
/**
 * A Pokémon's stage. Generation 6's Mega Evolutions (`mega`, TCGdex's "MEGA") and Pokémon BREAK (`break`) are kinds of
 * their own: their rules come with Gen 6's shared rules (issue #300, step 2); until then they can't be played.
 */
export type Stage = 'basic' | 'stage1' | 'stage2' | 'levelUp' | 'mega' | 'break';

export interface Attack {
  name: string;
  /** 'colorless' in a cost can be paid by any energy. */
  cost: EnergyType[];
  /** Base damage: the number in printed values like "30+" or "20×"; effects work out the rest. */
  damage: number;
  /** Printed damage, e.g. "30+", "20×" or "?" (missing in older games). */
  damageText?: string | null;
  /** Printed attack text, shown on the card. The rules are the effect of the attack's name (effects/); an AttackEffect's `text` overrides this where TCGdex's is wrong. */
  text: string | null;
}

export interface PokemonCardDef {
  id: string;
  kind: 'pokemon';
  name: string;
  imageUrl: string | null;
  type: EnergyType;
  hp: number;
  stage: Stage;
  /** Name of the Pokémon this evolves from (null for Basics). */
  evolvesFrom: string | null;
  /** Other names it's printed to evolve from (EX Unseen Forces Blissey ex: Chansey or Chansey ex). */
  alsoEvolvesFrom?: string[];
  /** Stage 2 only: name of the Basic at the bottom of its line, for Pokémon Breeder. Missing in older games. */
  evolvesFromBasic?: string | null;
  attacks: Attack[];
  /**
   * Takes `multiplier`× damage from attackers of this type, or `plus` more (the Diamond & Pearl series' "+20"). Missing
   * in games created before it was stored.
   */
  weakness?: { type: EnergyType; multiplier: number; plus?: number } | null;
  /** Takes `amount` less damage from attackers of this type. Missing in games created before it was stored. */
  resistance?: { type: EnergyType; amount: number } | null;
  /** Pokémon Power printed on the card, if any (the effect lives in the engine's effects/). */
  power?: { name: string; text: string } | null;
  /** Energy to discard to retreat (any type). Missing in games created before it was stored: treated as 0. */
  retreatCost?: number;
  /** Printed as a holofoil. Display only. */
  holo?: boolean;
  /** The Pokédex length printed on the card, e.g. `6' 3"` (Blaine's Quiz #1). Missing when it isn't known. */
  length?: string;
  /**
   * A Baby Pokémon (Cleffa, Pichu…): a Basic with the Baby Pokémon rule. When it's the Active Pokémon and the
   * opponent attacks, they flip a coin first; on tails their turn ends. Missing = not a Baby.
   */
  baby?: boolean;
  /** A Pokémon-ex (EX series): when it's Knocked Out, its opponent takes 2 Prize cards. Missing = not one. */
  ex?: boolean;
  /**
   * A Pokémon-EX (Black & White series, "Mewtwo-EX"): also 2 Prize cards when Knocked Out, but a kind of its own, not a
   * Pokémon-ex (agreed: "Pokémon-ex" text never affects it, nor "Pokémon-EX" text a Pokémon-ex). Missing = not one.
   */
  pokemonEX?: boolean;
  /**
   * A Restored Pokémon (Black & White series: Archen, Tirtouga…): unevolved in play, as a Basic, but no Basic Pokémon (not
   * for setup or searches for Basic Pokémon), and put onto the Bench only by its Fossil Item (Plume Fossil…), never from
   * the hand (PLAY_BENCH). Missing = not one.
   */
  restored?: boolean;
  /** A Team Plasma card (Plasma Storm, Plasma Freeze, Plasma Blast: "Team Plasma" printed by the name). Missing = not one. */
  teamPlasma?: boolean;
  /**
   * Set on a Trainer card played as a Pokémon (Clefairy Doll): its printed text. It's a Trainer card
   * in the hand, deck and discard pile, and not a Basic Pokémon card for setup or searches.
   */
  trainerText?: string;
  /**
   * With `trainerText`: none of Clefairy Doll's rules but that it can't retreat (Unidentified Fossil, printed with neither):
   * Knocked Out, it gives Prize cards, and Special Conditions affect it.
   */
  fullPokemon?: boolean;
  /** Every type it is, when it's more than one (printed on the card, or Kecleon's Energy Variation in play: inPlayDef). `type` is the first. */
  types?: EnergyType[];
  /** The types of a second printed Weakness (or more), the same multiplier as `weakness`: applied once however many match (agreed). */
  moreWeakness?: EnergyType[];
  /** The types of a second printed Resistance (or more), the same amount as `resistance`: applied once (agreed). */
  moreResistance?: EnergyType[];
  /** Its Ancient Trait (the XY series' Ancient Origins on: a kind of its own, never an Ability; ANCIENT_TRAITS). */
  trait?: AncientTrait;
  /**
   * A Pokémon-GX (Sun & Moon series, "Decidueye-GX"; TAG TEAM ones too): 2 Prize cards when Knocked Out (`prizesFor`), and
   * a kind of its own, neither a Pokémon-ex nor a Pokémon-EX. Its GX attack is one a game for its player (`isGXAttack`,
   * PlayerState's `gxUsed`). Missing = not one.
   */
  pokemonGX?: boolean;
  /** A TAG TEAM Pokémon-GX ("Pikachu & Zekrom-GX"): 3 Prize cards when Knocked Out (`prizesFor`). Missing = not one. */
  tagTeam?: boolean;
  /** A Prism Star (◇) card ("Lunala ◇"): one of a name a deck, and to the Lost Zone whenever it would go to the discard pile (`toDiscard`). Missing = not one. */
  prismStar?: boolean;
  /** An Ultra Beast (Nihilego, Buzzwole…: card-fixes' ULTRA_BEASTS), which later cards' text names (`isUltraBeast`); no rules of its own. Missing = not one. */
  ultraBeast?: boolean;
}

/**
 * The Ancient Traits (Primal Clash, Roaring Skies, Ancient Origins…), by their printed names. A kind of their own, not
 * Abilities (the user's, 2026-12-13): no Ability stopper and no Special Condition stops one, only effects naming Ancient Traits.
 */
export const ANCIENT_TRAITS = {
  'Ω Barrier': 'omegaBarrier',
  'Ω Barrage': 'omegaBarrage',
  'α Growth': 'alphaGrowth',
  'α Recovery': 'alphaRecovery',
  'Δ Plus': 'deltaPlus',
  'Δ Evolution': 'deltaEvolution',
  'Δ Wild': 'deltaWild',
  'θ Stop': 'thetaStop',
  'θ Double': 'thetaDouble',
  'θ Max': 'thetaMax',
} as const;
export type AncientTrait = (typeof ANCIENT_TRAITS)[keyof typeof ANCIENT_TRAITS];

/** Whether the Pokémon is of `type`: its type, or one of its types (Energy Variation). */
export const hasType = (def: Pick<PokemonCardDef, 'type' | 'types'>, type: EnergyType) => def.type === type || !!def.types?.includes(type);

/** Every type the Pokémon is. */
export const typesOf = (def: Pick<PokemonCardDef, 'type' | 'types'>): EnergyType[] => def.types ?? [def.type];

/**
 * The prefixes and marks a card name may add to a Pokémon's name (agreed: every variant): an owner's (Team Aqua's Seviper,
 * Brock's Onix, Rocket's Scizor, Lt. Surge's Raichu), Dark, Light and Shining Pokémon, δ and Gold Star (☆) Pokémon, and Prism Star (◇) Pokémon (the user's, 2026-12-15: "Lunala ◇" is a Lunala for effects; its deck limit stays its own).
 */
const VARIANT_NAME = /^(?:[A-Z][\w.]*(?: [A-Z][\w.]*)?'s|Dark|Light|Shining) | (?:δ|☆|Star|◇)$/g;

/**
 * "A Pokémon that has an owner in its name" (Ancient Tomb, the Ancient Technical Machines; agreed): Team Aqua's and Team
 * Magma's Pokémon, the Gym Heroes owners' (Brock's, Lt. Surge's…) and Rocket's. Dark and Light Pokémon have no owner.
 */
export const hasOwner = (name: string) => /^[A-Z][\w.]*(?: [A-Z][\w.]*)?'s /.test(name);

/**
 * Whether a card called `name` counts as `wanted` when an effect names a Pokémon ("If the Defending Pokémon is Seviper",
 * "Search your deck for Omanyte"): the same name, or a variant of it (agreed: Team Aqua's Seviper, Kabuto δ, Dark Golbat…).
 * Only a Pokémon-ex never counts as its non-ex name, or the other way round (agreed, for every rule).
 */
export const namesMatch = (name: string, wanted: string) => name === wanted || name.replace(VARIANT_NAME, '') === wanted.replace(VARIANT_NAME, '');

/** A Pokémon's name for evolving: δ isn't part of a name (as `limitName` in shared's deck rules); every other variant is its own name. */
export const evolutionName = (name: string) => name.replace(/ δ$/, '');

/**
 * Whether `evolution`'s printed "Evolves from" names a Pokémon called `name` (agreed 2026-11-15: Swablu δ evolves into Altaria ex δ,
 * printed "Evolves from Swablu"; Dark, Light and owners' Pokémon still follow the printed name exactly).
 */
export const evolvesFromName = (evolution: { evolvesFrom?: string | null }, name: string) =>
  !!evolution.evolvesFrom && evolutionName(evolution.evolvesFrom) === evolutionName(name);

export interface EnergyCardDef {
  id: string;
  kind: 'energy';
  name: string;
  imageUrl: string | null;
  /** Type of energy it provides ('colorless' for Double Colorless Energy). */
  energyType: EnergyType;
  /** Energy it provides (2 for Double Colorless Energy). Missing = 1. */
  amount?: number;
  /** False for special Energy (Double Colorless), which isn't a basic Energy card. Missing = basic. */
  basic?: boolean;
  /** Rainbow Energy: while attached, it counts as every type of basic Energy (1 at a time). */
  anyType?: boolean;
  /** Printed as a holofoil. Display only. */
  holo?: boolean;
  /** A Team Plasma card (Plasma Energy). Missing = not one. */
  teamPlasma?: boolean;
  /** A Prism Star (◇) Energy card (Super Boost Energy ◇, Beast Energy ◇): as PokemonCardDef's `prismStar`. */
  prismStar?: boolean;
}

export interface TrainerCardDef {
  id: string;
  kind: 'trainer';
  name: string;
  imageUrl: string | null;
  text: string;
  /** Printed as a holofoil. Display only. */
  holo?: boolean;
  /** An ACE SPEC card (Black & White series): a deck may hold only 1 of them, whatever their names (the shared deck rules). */
  aceSpec?: boolean;
  /** A Team Plasma card (Colress Machine, Team Plasma Ball…). Missing = not one. */
  teamPlasma?: boolean;
  /** A Prism Star (◇) Trainer card (Cyrus ◇, Thunder Mountain ◇…): as PokemonCardDef's `prismStar`. */
  prismStar?: boolean;
}

export type CardDef = PokemonCardDef | EnergyCardDef | TrainerCardDef;

/** Card definitions by id. Built from the database and stored in each game's state. */
export type CardLibrary = Record<string, CardDef>;

/** An Energy type as printed ("Fire"). Here, not in attacks.ts, so the campaign's and the UI's labels don't load the rules with it. */
export const typeName = (t: EnergyType) => t[0]!.toUpperCase() + t.slice(1);

export function lookupCard(cards: CardLibrary, defId: string): CardDef {
  const def = cards[defId];
  if (!def) throw new Error(`Unknown card: ${defId}`);
  return def;
}

/** A Basic Pokémon card (not a Trainer played as one, like Clefairy Doll, nor a Pokémon LEGEND or a Restored Pokémon). */
export const isBasicPokemon = (def: CardDef): def is PokemonCardDef & { stage: 'basic' } =>
  def.kind === 'pokemon' && def.stage === 'basic' && !def.trainerText && !isLegend(def) && !def.restored;

/**
 * A Basic Pokémon in play, for an effect on "a Basic Pokémon" that reaches Trainer cards played as one too (`def`: its
 * inPlayDef): a Basic Pokémon, Clefairy Doll, a Fossil (the user's, 2026-11-14, for Strange Bell), never a Pokémon LEGEND
 * or a Restored Pokémon.
 */
export const isBasicInPlay = (def: PokemonCardDef) => def.stage === 'basic' && !isLegend(def) && !def.restored;

/**
 * A Pokémon worth more than 1 Prize card when Knocked Out: a Pokémon-ex, a Pokémon-EX, a Pokémon LEGEND or a Pokémon-GX
 * (2), a TAG TEAM Pokémon-GX (3: `prizesFor`).
 */
export const givesTwoPrizes = (def: CardDef) => def.kind === 'pokemon' && (!!def.ex || !!def.pokemonEX || !!def.pokemonGX || isLegend(def));

/** The Prize cards a Pokémon gives up when Knocked Out, before any effect's more or fewer: 3 for a TAG TEAM, 2 for givesTwoPrizes, otherwise 1. */
export const prizesFor = (def: CardDef) => (def.kind === 'pokemon' && def.tagTeam ? 3 : givesTwoPrizes(def) ? 2 : 1);

/** A GX attack (Sun & Moon series' Pokémon-GX, "Tri Hazard-GX"): its player can use only 1 GX attack a game, whichever Pokémon's (PlayerState's `gxUsed`). Dragonium Z: Dragon Claw's (a Tool's attack) is "Destructive Drake GX" in the TCGdex snapshot, with no hyphen (the seed's TCGDEX_FIXES prints it "Destructive Drake-GX"). */
export const isGXAttack = (attack: Pick<Attack, 'name'>) => /[- ]GX$/.test(attack.name);

/** A Pokémon-GX (TAG TEAM ones too): never a Pokémon-EX or a Pokémon-ex, nor they one (each a kind of its own). */
export const isPokemonGX = (def: CardDef) => def.kind === 'pokemon' && !!def.pokemonGX;

/** A Prism Star (◇) card, whatever its kind. */
export const isPrismStar = (def: CardDef) => !!def.prismStar;

/** An Ultra Beast (Sun & Moon series): only a mark that other cards' text reads. */
export const isUltraBeast = (def: CardDef) => def.kind === 'pokemon' && !!def.ultraBeast;

/**
 * A Pokémon LEGEND half (its name ends in LEGEND): no Basic Pokémon (not for setup or for searches for Basic Pokémon), put
 * onto the Bench from the hand only with its other half, the two one Pokémon (PLAY_BENCH), worth 2 Prize cards.
 */
export const isLegend = (def: CardDef) => def.kind === 'pokemon' && / LEGEND$/.test(def.name);

/** A Pokémon card: Basic or Evolution (not Clefairy Doll). */
export const isPokemonCard = (def: CardDef): def is PokemonCardDef => def.kind === 'pokemon' && !def.trainerText;

/** A Trainer card, including one played as a Pokémon (Clefairy Doll). */
export const isTrainerCard = (def: CardDef) => def.kind === 'trainer' || (def.kind === 'pokemon' && def.trainerText !== undefined);

/** A basic Energy card (not Double Colorless Energy). */
export const isBasicEnergy = (def: CardDef) => def.kind === 'energy' && def.basic !== false;

/** A Weakness as printed: "×2", or "+20" (Diamond & Pearl series). */
export const weaknessLabel = (weakness: PokemonCardDef['weakness']) => (weakness?.plus ? `+${weakness.plus}` : `×${weakness?.multiplier ?? 2}`);

/**
 * Holon's Pokémon (printed on the cards; TCGdex leaves it out): each can be attached from the hand as a Special Energy card.
 * 'colorless': it provides 1 Colorless Energy (Holon's Magnemite, Voltorb); 'every': only onto a Pokémon with an Energy
 * card attached, one of which goes back to the hand, and it provides every type of Energy, 2 at a time (Holon's
 * Electrode, Magneton, Castform).
 */
const HOLON_ENERGY: Record<string, 'colorless' | 'every'> = {
  "Holon's Magnemite": 'colorless',
  "Holon's Voltorb": 'colorless',
  "Holon's Electrode": 'every',
  "Holon's Magneton": 'every',
  "Holon's Castform": 'every',
};
export const holonEnergy = (def: CardDef) => (def.kind === 'pokemon' ? HOLON_ENERGY[def.name] : undefined);

/** A Pokémon that can't be affected by Special Conditions by its own rule: a Trainer played as one (Clefairy Doll), or Buried Fossil. */
export const conditionProof = (def: CardDef) => def.kind === 'pokemon' && ((def.trainerText !== undefined && !def.fullPokemon) || def.name === 'Buried Fossil');

/** Can be played onto the Bench: a Basic Pokémon, or a Trainer played as one (not a Restored Pokémon: only its Fossil benches it). */
export const isBenchable = (def: CardDef) => def.kind === 'pokemon' && def.stage === 'basic' && !def.restored;
