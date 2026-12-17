// Deck lists: the starter deck, gym leaders' decks, and random medium-strength decks for the other trainers.
import { evolutionName, isBasicPokemon, isPokemonCard, type CardDef, type EnergyType, type PokemonCardDef } from '@poke-tcg/game-engine';
import { BASIC_ENERGY, byId, DOUBLE_COLORLESS, GEN2_BASIC_ENERGY, GEN3_BASIC_ENERGY, GEN4_BASIC_ENERGY, GEN4_DOUBLE_COLORLESS, GEN5_BASIC_ENERGY, GEN5_DOUBLE_COLORLESS, GEN6_BASIC_ENERGY, GEN6_DOUBLE_COLORLESS, GEN7_BASIC_ENERGY, GEN7_DOUBLE_COLORLESS, nameKey, type PoolCard } from './pool.js';
import { isAceSpec, isPrismStar } from './card-fixes.js';
import { between, chance, pick, sample, type Rng } from './random.js';

/** [card id, copies] */
export type DeckList = [string, number][];

export const DECK_SIZE = 60;

/** Expands a deck list into one card id per card. */
export const expandDeck = (list: DeckList) => list.flatMap(([id, copies]) => Array<string>(copies).fill(id));

/** The starter decks' Trainers, the same 17 in each: draw, heal, switch and disrupt. */
const STARTER_TRAINERS: DeckList = [
  ['base1-91', 3], // Bill
  ['base1-88', 1], // Professor Oak
  ['base2-64', 1], // Poké Ball
  ['base1-76', 1], // Pokémon Breeder
  ['base1-94', 2], // Potion
  ['base1-90', 1], // Super Potion
  ['base1-85', 1], // Pokémon Center
  ['base1-95', 2], // Switch
  ['base1-84', 2], // PlusPower
  ['base1-80', 1], // Defender
  ['base1-92', 1], // Energy Removal
  ['base1-93', 1], // Gust of Wind
];

/**
 * The deck every account started with before there was a choice, and the first of the three: medium strength, Water and
 * Lightning. Two evolution lines (Poliwag 4-3-2, Pikachu 4-2), two Basics that attack on their own, the 17 Trainers and
 * 24 Energy.
 */
export const STARTER_DECK: DeckList = [
  ['base1-59', 4], // Poliwag
  ['base1-38', 3], // Poliwhirl
  ['base1-13', 2], // Poliwrath
  ['base3-25', 2], // Lapras (the non-holo print: the holo one is a special holo, only from pulls)
  ['base1-58', 4], // Pikachu
  ['base1-14', 2], // Raichu
  ['base1-20', 2], // Electabuzz
  ...STARTER_TRAINERS,
  ['base1-102', 13], // Water Energy
  ['base1-100', 10], // Lightning Energy
  ['base1-96', 1], // Double Colorless Energy
];

export const STARTER_IDS = ['water-lightning', 'fire-fighting', 'grass-psychic'] as const;
export type StarterId = (typeof STARTER_IDS)[number];

/**
 * The starter decks a new account picks between for its first run (the user's: three, the old starter deck one of them,
 * no Blastoise in any). Each built as the first: a Stage 2 line 4-3-2, a Stage 1 line 4-2, two Basics, the 17 Trainers,
 * 13 + 10 Energy of its two types and a Double Colorless; `cover` is its tile's card. All Base Set and Jungle cards
 * (Jungle's non-holo Scyther: the holo is a special holo, only from pulls).
 */
export const STARTER_DECKS: Record<StarterId, { name: string; text: string; cover: string; list: DeckList }> = {
  'water-lightning': { name: 'Water & Lightning', text: 'Poliwrath and Raichu, with Lapras and Electabuzz.', cover: 'base1-13', list: STARTER_DECK },
  'fire-fighting': {
    name: 'Fire & Fighting',
    text: 'Charizard and Machoke, with Hitmonchan and Magmar.',
    cover: 'base1-4',
    list: [
      ['base1-46', 4], // Charmander
      ['base1-24', 3], // Charmeleon
      ['base1-4', 2], // Charizard
      ['base1-52', 4], // Machop
      ['base1-34', 2], // Machoke
      ['base1-7', 2], // Hitmonchan
      ['base1-36', 2], // Magmar
      ...STARTER_TRAINERS,
      ['base1-98', 13], // Fire Energy
      ['base1-97', 10], // Fighting Energy
      ['base1-96', 1], // Double Colorless Energy
    ],
  },
  'grass-psychic': {
    name: 'Grass & Psychic',
    text: 'Venusaur and Haunter, with Scyther and Jynx.',
    cover: 'base1-15',
    list: [
      ['base1-44', 4], // Bulbasaur
      ['base1-30', 3], // Ivysaur
      ['base1-15', 2], // Venusaur
      ['base1-50', 4], // Gastly
      ['base1-29', 2], // Haunter
      ['base2-26', 2], // Scyther (the non-holo print)
      ['base1-31', 2], // Jynx
      ...STARTER_TRAINERS,
      ['base1-99', 13], // Grass Energy
      ['base1-101', 10], // Psychic Energy
      ['base1-96', 1], // Double Colorless Energy
    ],
  },
};

/** An evolution line: the cards for each stage (one print of each), its type and how strong it is. */
interface Line {
  stages: PokemonCardDef[];
  type: EnergyType;
  /** Energy types (not Colorless) its attacks need. */
  needs: Set<EnergyType>;
  score: number;
}

/** Copies of each stage, by the length of the line (4: a Stage 2 with its Pokémon BREAK). */
const LINE_COPIES: Record<number, number[]> = { 1: [3], 2: [4, 3], 3: [4, 3, 2], 4: [4, 3, 2, 2] };

/** The best attack's base damage plus a quarter of its HP: a rough strength for the line's top card. */
const strength = (d: PokemonCardDef) => Math.max(0, ...d.attacks.map((a) => a.damage)) + d.hp / 4;

/**
 * Every evolution line in the pool (Basics alone, Basic → Stage 1, Basic → Stage 1 → Stage 2, Basic Pokémon-EX → Mega
 * Evolution, any of them but a Mega → its Pokémon BREAK), one random print per stage.
 */
function evolutionLines(pool: readonly PoolCard[], rng: Rng): Line[] {
  const pokemon = pool.map((c) => c.def).filter(isPokemonCard);
  // Indexed once by stage and name, and by stage and what they evolve from (in pool order, as filtering the pool would give).
  const byName = new Map<string, PokemonCardDef[]>();
  const byFrom = new Map<string, PokemonCardDef[]>();
  const index = (map: Map<string, PokemonCardDef[]>, key: string, d: PokemonCardDef) => map.set(key, [...(map.get(key) ?? []), d]);
  for (const d of pokemon) {
    index(byName, `${d.stage}|${d.name}`, d);
    // δ isn't part of a name for evolving (evolutionName): Swablu δ's line goes on to Altaria ex δ, printed "Evolves from Swablu".
    if (d.evolvesFrom) index(byFrom, `${d.stage}|${evolutionName(d.evolvesFrom)}`, d);
  }
  const prints = (stage: PokemonCardDef['stage'], name: string, from?: string) =>
    (byName.get(`${stage}|${name}`) ?? []).filter((d) => from === undefined || evolutionName(d.evolvesFrom ?? '') === evolutionName(from));
  const names = (stage: PokemonCardDef['stage'], from: string) => [...new Set((byFrom.get(`${stage}|${evolutionName(from)}`) ?? []).map((d) => d.name))];
  const lines: PokemonCardDef[][] = [];
  // A line, and the same line on to each Pokémon BREAK of its top card (Gen 6: a BREAK evolves from a Pokémon of any Stage).
  const push = (line: PokemonCardDef[]) => {
    lines.push(line);
    const top = line.at(-1)!.name;
    for (const b of names('break', top)) lines.push([...line, pick(rng, prints('break', b, top))]);
  };
  for (const basic of new Set(pokemon.filter((d) => isBasicPokemon(d)).map((d) => d.name))) {
    const b = pick(rng, prints('basic', basic));
    push([b]);
    // A Mega Evolution with the Basic Pokémon-EX it evolves from (Gen 6; Primal Reversion too).
    for (const m of names('mega', basic)) lines.push([b, pick(rng, prints('mega', m, basic))]);
    for (const s1 of names('stage1', basic)) {
      const one = pick(rng, prints('stage1', s1, basic));
      push([b, one]);
      for (const s2 of names('stage2', s1)) push([b, one, pick(rng, prints('stage2', s2, s1))]);
    }
  }
  return lines.map((stages) => {
    const top = stages.at(-1)!;
    const needs = new Set(stages.flatMap((d) => d.attacks.flatMap((a) => a.cost)).filter((t) => t !== 'colorless'));
    return { stages, type: top.type, needs, score: strength(top) };
  });
}

/** A line from the middle of the strength ranking (not the best or worst fifth): medium strength. */
function mediumLine(rng: Rng, lines: Line[]): Line | null {
  if (!lines.length) return null;
  const ranked = [...lines].sort((a, b) => a.score - b.score);
  const cut = Math.floor(ranked.length / 5);
  return pick(rng, ranked.length >= 5 ? ranked.slice(cut, ranked.length - cut) : ranked);
}

/** Gen 1 Trainers by name, with copies: some in every deck, the rest picked at random. */
const CORE_TRAINERS: [string, number][] = [
  ['Bill', 3],
  ['Professor Oak', 1],
  ['Potion', 2],
  ['Switch', 2],
];
// The extras in every random deck: only Trainers the Trainer CPU plays too (cpu/trainer.ts), so none are dead cards in its hand.
const EXTRA_TRAINERS: [string, number][] = [
  ['Super Potion', 1],
  ['Full Heal', 1],
  ['Energy Retrieval', 1],
  ['Energy Search', 1],
  ['Poké Ball', 1],
  ['Maintenance', 1],
  ['Revive', 1],
  ['Pokémon Trader', 1],
  // Gym Heroes and Gym Challenge Trainers that work in any deck.
  ['Erika', 1],
  ['Master Ball', 1],
  ['Brock', 1],
  ['Good Manners', 1],
];

/** More extras for the gym leader CPU's random decks (the Ace trainers'): disruption and tricks only it plays. */
const GYM_LEADER_TRAINERS: [string, number][] = [
  ['PlusPower', 2],
  ['Energy Removal', 2],
  ['Gust of Wind', 1],
  ['Defender', 1],
  ['Pokémon Center', 1],
  ['Computer Search', 1],
  ['Super Energy Removal', 1],
  ["Misty's Wrath", 1],
  ['Scoop Up', 1],
  ['Item Finder', 1],
];

/**
 * Gym Trainers for a deck with an owner's Pokémon (4 or more cards with "Brock's" in the name…), added before the random
 * extras. Only ones the gym leader CPU plays.
 */
const OWNER_TRAINERS: Record<string, [string, number][]> = {
  Brock: [["Brock's Training Method", 1], ["Brock's Protection", 1], ['Pewter City Gym', 1]],
  Misty: [['Misty', 1], ['Cerulean City Gym', 1]],
  Erika: [["Erika's Maids", 1], ['Celadon City Gym', 1]],
  Giovanni: [['Giovanni', 1], ["Giovanni's Last Resort", 1], ['Viridian City Gym', 1]],
  Koga: [['Koga', 1], ["Koga's Ninja Trick", 1]],
  Blaine: [['Blaine', 1], ['Cinnabar City Gym', 1]],
  'Lt. Surge': [['Vermilion City Gym', 1]],
};

/** Gym Trainers that fetch Energy, for a deck of that type. */
const TYPE_TRAINERS: Partial<Record<EnergyType, [string, number][]>> = { water: [["Misty's Tears", 1]], fire: [['Fervor', 1]] };

/**
 * Gen 2's Trainers for random decks, from Neo Genesis to Skyridge, by what they do (draw, search, healing, switching), as
 * Gen 1's: the core and extras ones the Trainer CPU plays, the gym leader's extras with disruption on top.
 */
const GEN2_CORE_TRAINERS: [string, number][] = [
  ['Professor Elm', 2],
  ["Professor Oak's Research", 1],
  ['Potion', 2],
  ['Switch', 2],
];
const GEN2_EXTRA_TRAINERS: [string, number][] = [
  ['Gold Berry', 2],
  ['Berry', 1],
  ['Miracle Berry', 1],
  ['Moo-Moo Milk', 1],
  ['Hyper Potion', 1],
  ['Full Heal', 1],
  ['Focus Band', 1],
  ['Super Energy Retrieval', 1],
  ['Energy Search', 1],
  ['Energy Ark', 1],
  ['Master Ball', 1],
  ["Bill's Teleporter", 1],
  ['Mary', 1],
  ['Pokémon Fan Club', 1],
  ["Professor Elm's Training Method", 1],
  ['Dual Ball', 1],
  ['Fast Ball', 1],
  ['Energy Switch', 1],
  ['Copycat', 1],
  ['Healing Berry', 1],
];
const GEN2_GYM_LEADER_TRAINERS: [string, number][] = [
  ['Energy Removal 2', 2],
  ['Super Energy Removal 2', 1],
  ['Pokémon Reversal', 1],
  ['Double Gust', 1],
  ['Super Scoop Up', 1],
  ['Pokémon Nurse', 1],
  ['Warp Point', 1],
  ['Strength Charm', 1],
  ['EXP.ALL', 1],
  ['Pokémon Breeder Fields', 1],
  ['Seer', 1],
];

/**
 * Gen 3's Trainers for random decks, from the EX sets, by what they do (draw, search, healing, switching), as Gen 1's and
 * 2's: the core and extras ones the Trainer CPU plays, the gym leader's extras with disruption on top (and Rare Candy, Gen 3's
 * Pokémon Breeder, with a Stage 2 line).
 */
const GEN3_CORE_TRAINERS: [string, number][] = [
  ['Professor Birch', 2],
  ["Steven's Advice", 1],
  ['Potion', 2],
  ['Switch', 2],
];
const GEN3_EXTRA_TRAINERS: [string, number][] = [
  ['Great Ball', 2],
  ['Poké Ball', 1],
  ['Master Ball', 1],
  ['Dual Ball', 1],
  ['Energy Search', 1],
  ['Energy Restore', 1],
  ['Energy Switch', 1],
  ["Lanette's Net Search", 1],
  ['TV Reporter', 1],
  ["Celio's Network", 1],
  ['Oran Berry', 2],
  ['Lum Berry', 1],
  ['Sitrus Berry', 1],
  ['Double Full Heal', 1],
  ['Buffer Piece', 1],
  ['Copycat', 1],
];
const GEN3_GYM_LEADER_TRAINERS: [string, number][] = [
  ['Energy Removal 2', 2],
  ['Pokémon Reversal', 1],
  ['Warp Point', 1],
  ['Super Scoop Up', 1],
  ['Strength Charm', 1],
  ['Scott', 1],
  ['Life Herb', 1],
  ['Protective Orb', 1],
  ['Windstorm', 1],
];

/**
 * Gen 4's Trainers for random decks, from the Diamond & Pearl, Platinum and HeartGold & SoulSilver sets, as the other
 * generations': the core and extras the Trainer CPU plays, the gym leader's extras with disruption on top (and Rare Candy
 * with a Stage 2 line).
 */
const GEN4_CORE_TRAINERS: [string, number][] = [
  ["Professor Oak's New Theory", 2],
  ['Pokémon Collector', 1],
  ['Potion', 2],
  ['Switch', 2],
];
const GEN4_EXTRA_TRAINERS: [string, number][] = [
  ["Bebe's Search", 1],
  ["Roseanne's Research", 1],
  ['Quick Ball', 1],
  ['Great Ball', 1],
  ['Poké Ball', 1],
  ['Dual Ball', 1],
  ['Energy Search', 1],
  ['Energy Restore', 1],
  ['Energy Switch', 1],
  ['Night Maintenance', 1],
  ['Moomoo Milk', 1],
  ['Full Heal', 1],
  ['Double Full Heal', 1],
  ['Buffer Piece', 1],
  ['Copycat', 1],
];
const GEN4_GYM_LEADER_TRAINERS: [string, number][] = [
  ['Pokémon Reversal', 1],
  ['Warp Point', 1],
  ['Pokémon Circulator', 1],
  ['Super Scoop Up', 1],
  ['PlusPower', 1],
  ['Expert Belt', 1],
  ['Luxury Ball', 1],
  ['Life Herb', 1],
  ['Judge', 1],
];

/**
 * Gen 5's Trainers for random decks, from the Black & White series, as the other generations': the core and extras the
 * Trainer CPU plays (the simple ones: draw, search, heal, switch), the gym leader's extras with Professor Juniper, N and
 * disruption on top (and Rare Candy with a Stage 2 line). No ACE SPEC: a deck may hold one, and random decks leave them out.
 */
const GEN5_CORE_TRAINERS: [string, number][] = [
  ['Cheren', 2],
  ['Bianca', 1],
  ['Potion', 2],
  ['Switch', 2],
];
const GEN5_EXTRA_TRAINERS: [string, number][] = [
  ['Level Ball', 1],
  ['Great Ball', 1],
  ['Poké Ball', 1],
  ['Heavy Ball', 1],
  ['Energy Search', 1],
  ['Energy Retrieval', 1],
  ['Energy Switch', 1],
  ['Full Heal', 1],
  ['Revive', 1],
];
const GEN5_GYM_LEADER_TRAINERS: [string, number][] = [
  ['Professor Juniper', 1],
  ['N', 1],
  ['Pokémon Catcher', 1],
  ['Ultra Ball', 1],
  ['Pokémon Communication', 1],
  ['PlusPower', 1],
  ['Super Scoop Up', 1],
  ['Crushing Hammer', 1],
  ['Max Potion', 1],
  ['Eviolite', 1],
  ['Rocky Helmet', 1],
];

/**
 * Gen 6's Trainers for random decks, from the XY series, as Gen 5's: the core and extras the Trainer CPU plays (Tierno and
 * Shauna its draw Supporters, Cheren's and Professor Oak's New Theory's like), the gym leader's extras with Professor
 * Sycamore, N, Lysandre and disruption on top (and Rare Candy with a Stage 2 line). The XY series has no ACE SPEC.
 */
const GEN6_CORE_TRAINERS: [string, number][] = [
  ['Tierno', 2],
  ['Shauna', 1],
  ['Potion', 2],
  ['Switch', 2],
];
const GEN6_EXTRA_TRAINERS: [string, number][] = [
  ['Level Ball', 1],
  ['Great Ball', 1],
  ['Poké Ball', 1],
  ['Heavy Ball', 1],
  ['Pokémon Fan Club', 1],
  ['Energy Retrieval', 1],
  ['Energy Switch', 1],
  ['Full Heal', 1],
  ['Revive', 1],
  ['Maintenance', 1],
];
const GEN6_GYM_LEADER_TRAINERS: [string, number][] = [
  ['Professor Sycamore', 1],
  ['N', 1],
  ['Lysandre', 1],
  ['Ultra Ball', 1],
  ['VS Seeker', 1],
  ['Crushing Hammer', 1],
  ['Max Potion', 1],
  ['Super Scoop Up', 1],
  ['Muscle Band', 1],
  ['Hard Charm', 1],
  ['Float Stone', 1],
  ['Evosoda', 1],
];

/**
 * Gen 7's Trainers for random decks, from the Sun & Moon series, as Gen 6's: the core and extras the Trainer CPU plays (Hau
 * and Lillie its draw Supporters, Tierno's and Shauna's like), the gym leader's extras with Professor Kukui, Cynthia, Guzma
 * and disruption on top (and Rare Candy with a Stage 2 line). No Prism Star (◇) card: a deck may hold 1 of a name, and
 * random decks use 2 or more copies. The series has no ACE SPEC.
 */
const GEN7_CORE_TRAINERS: [string, number][] = [
  ['Hau', 2],
  ['Lillie', 1],
  ['Potion', 2],
  ['Switch', 2],
];
const GEN7_EXTRA_TRAINERS: [string, number][] = [
  ['Great Ball', 1],
  ['Poké Ball', 1],
  ['Pokémon Fan Club', 1],
  ['Energy Retrieval', 1],
  ['Energy Switch', 1],
  ['Moomoo Milk', 1],
  ['TV Reporter', 1],
  ['Copycat', 1],
];
const GEN7_GYM_LEADER_TRAINERS: [string, number][] = [
  ['Professor Kukui', 1],
  ['Cynthia', 1],
  ['Guzma', 1],
  ['Acerola', 1],
  ['Ultra Ball', 1],
  ['Nest Ball', 1],
  ['Timer Ball', 1],
  ['Mysterious Treasure', 1],
  ['Pokémon Communication', 1],
  ['Crushing Hammer', 1],
  ['Enhanced Hammer', 1],
  ['Field Blower', 1],
  ['Max Potion', 1],
  ['Rescue Stretcher', 1],
  ['Super Scoop Up', 1],
  ['Escape Rope', 1],
  ['Choice Band', 1],
  ['Acro Bike', 1],
];

/**
 * Special Energy for random decks: Colorless-heavy decks take the `colorless` ones, two-type decks the `twoTypes` ones,
 * and decks with a Pokémon of a type that type's (Gen 6's, which can only be attached to Pokémon of their type).
 */
type SpecialEnergy = [name: string, copies: number, when: 'colorless' | 'twoTypes' | EnergyType];

/**
 * What a generation's random decks are made of: its basic Energy (the types decks are built around) and Double
 * Colorless if it has one, its Trainers (the core ones in every deck, the extras at random, Pokémon Breeder with a
 * Stage 2 line), and the Gym Trainers for owners' Pokémon and for types (Gen 1's Gym sets).
 */
export interface DeckRules {
  basicEnergy: Partial<Record<EnergyType, string>>;
  doubleColorless?: string;
  core: [string, number][];
  extra: [string, number][];
  /** Extras only the gym leader CPU's random decks draw from (it plays every card; the Trainer CPU doesn't). */
  gymLeaderExtra: [string, number][];
  /** Special Energy (at most one kind a deck), by the deck's Energy; `gymLeaderSpecial` too for the gym leader's. */
  special: SpecialEnergy[];
  gymLeaderSpecial: SpecialEnergy[];
  breeder?: string;
  owners: Record<string, [string, number][]>;
  types: Partial<Record<EnergyType, [string, number][]>>;
}

/**
 * The Pokémon each kind of trainer favours, by the class in their name ("Swimmer" in "Swimmer Luis"), after
 * the Generation I, II and III games (each list's Kanto Pokémon, then its Johto ones, then its Hoenn ones): their decks are built from these lines
 * first (generateDeck's `favorites`), as far as the generation's pool has them.
 */
const TRAINER_FAVORITES: Record<string, string[]> = {
  Youngster: ['Rattata', 'Raticate', 'Ekans', 'Arbok', 'Spearow', 'Fearow', 'Sandshrew', 'Sandslash', 'Nidoran♂', 'Nidorino', 'Sentret', 'Furret', 'Hoothoot', 'Wooper', 'Quagsire', 'Zigzagoon', 'Linoone', 'Poochyena', 'Mightyena', 'Taillow', 'Shroomish', 'Whismur', 'Electrike', 'Seedot'],
  Lass: ['Nidoran♀', 'Nidorina', 'Jigglypuff', 'Wigglytuff', 'Clefairy', 'Clefable', 'Oddish', 'Gloom', 'Pidgey', 'Meowth', 'Snubbull', 'Marill', 'Hoppip', 'Togepi', 'Cleffa', 'Igglybuff', 'Skitty', 'Delcatty', 'Azurill', 'Roselia', 'Shroomish', 'Plusle', 'Minun', 'Lotad'],
  'Bug Catcher': ['Caterpie', 'Metapod', 'Butterfree', 'Weedle', 'Kakuna', 'Beedrill', 'Venonat', 'Venomoth', 'Paras', 'Parasect', 'Scyther', 'Pinsir', 'Ledyba', 'Ledian', 'Spinarak', 'Ariados', 'Yanma', 'Pineco', 'Forretress', 'Shuckle', 'Heracross', 'Wurmple', 'Silcoon', 'Beautifly', 'Cascoon', 'Dustox', 'Nincada', 'Ninjask', 'Shedinja', 'Surskit', 'Masquerain', 'Volbeat', 'Illumise'],
  Hiker: ['Geodude', 'Graveler', 'Golem', 'Onix', 'Machop', 'Machoke', 'Machamp', 'Rhyhorn', 'Rhydon', 'Diglett', 'Dugtrio', 'Cubone', 'Marowak', 'Sudowoodo', 'Phanpy', 'Donphan', 'Larvitar', 'Pupitar', 'Teddiursa', 'Ursaring', 'Swinub', 'Piloswine', 'Nosepass', 'Aron', 'Lairon', 'Aggron', 'Numel', 'Camerupt', 'Makuhita', 'Hariyama', 'Baltoy', 'Claydol', 'Trapinch', 'Torkoal', 'Relicanth'],
  Picnicker: ['Pidgey', 'Pidgeotto', 'Oddish', 'Gloom', 'Bellsprout', 'Weepinbell', 'Pikachu', 'Raichu', 'Meowth', 'Persian', 'Hoppip', 'Skiploom', 'Jumpluff', 'Marill', 'Azumarill', 'Sentret', 'Furret', 'Skitty', 'Delcatty', 'Zigzagoon', 'Linoone', 'Swablu', 'Altaria', 'Lotad', 'Lombre', 'Roselia'],
  Camper: ['Sandshrew', 'Sandslash', 'Mankey', 'Primeape', 'Ekans', 'Arbok', 'Nidoran♂', 'Nidorino', 'Charmander', 'Charmeleon', 'Squirtle', 'Wartortle', 'Phanpy', 'Donphan', 'Cyndaquil', 'Quilava', 'Totodile', 'Croconaw', 'Chikorita', 'Bayleef', 'Zigzagoon', 'Linoone', 'Torchic', 'Combusken', 'Treecko', 'Grovyle', 'Mudkip', 'Marshtomp', 'Spinda', 'Taillow', 'Swellow'],
  'Super Nerd': ['Magnemite', 'Magneton', 'Voltorb', 'Electrode', 'Grimer', 'Muk', 'Koffing', 'Weezing', 'Vulpix', 'Ninetales', 'Porygon', 'Mareep', 'Flaaffy', 'Ampharos', 'Porygon2', 'Slugma', 'Magcargo', 'Unown', 'Electrike', 'Manectric', 'Plusle', 'Minun', 'Baltoy', 'Claydol', 'Beldum', 'Metang'],
  Swimmer: ['Tentacool', 'Tentacruel', 'Psyduck', 'Golduck', 'Horsea', 'Seadra', 'Staryu', 'Starmie', 'Goldeen', 'Seaking', 'Shellder', 'Cloyster', 'Seel', 'Dewgong', 'Chinchou', 'Lanturn', 'Marill', 'Azumarill', 'Qwilfish', 'Mantine', 'Corsola', 'Remoraid', 'Octillery', 'Wingull', 'Pelipper', 'Carvanha', 'Sharpedo', 'Wailmer', 'Wailord', 'Corphish', 'Crawdaunt', 'Spheal', 'Sealeo', 'Luvdisc', 'Clamperl'],
  Fisherman: ['Magikarp', 'Gyarados', 'Goldeen', 'Seaking', 'Poliwag', 'Poliwhirl', 'Poliwrath', 'Krabby', 'Kingler', 'Shellder', 'Cloyster', 'Chinchou', 'Lanturn', 'Qwilfish', 'Remoraid', 'Octillery', 'Wooper', 'Quagsire', 'Tentacool', 'Tentacruel', 'Wailmer', 'Barboach', 'Whiscash', 'Corphish', 'Carvanha', 'Feebas', 'Luvdisc'],
  Beauty: ['Oddish', 'Gloom', 'Vileplume', 'Bellsprout', 'Weepinbell', 'Victreebel', 'Exeggcute', 'Exeggutor', 'Clefairy', 'Clefable', 'Jigglypuff', 'Wigglytuff', 'Snubbull', 'Granbull', 'Bellossom', 'Sunkern', 'Sunflora', 'Togepi', 'Togetic', 'Roselia', 'Skitty', 'Delcatty', 'Wingull', 'Milotic', 'Luvdisc'],
  Gentleman: ['Growlithe', 'Arcanine', 'Ponyta', 'Rapidash', 'Meowth', 'Persian', 'Pikachu', 'Raichu', 'Houndour', 'Houndoom', 'Snubbull', 'Granbull', 'Stantler', 'Zigzagoon', 'Linoone', 'Mightyena', 'Absol', 'Spinda', 'Kecleon'],
  Biker: ['Koffing', 'Weezing', 'Grimer', 'Muk', 'Voltorb', 'Electrode', 'Ponyta', 'Rapidash', 'Slugma', 'Magcargo', 'Houndour', 'Houndoom', 'Carvanha', 'Sharpedo', 'Gulpin', 'Swalot'],
  Juggler: ['Abra', 'Kadabra', 'Alakazam', 'Drowzee', 'Hypno', 'Mr. Mime', 'Voltorb', 'Electrode', 'Natu', 'Xatu', 'Girafarig', 'Wobbuffet', 'Spoink', 'Grumpig', 'Chimecho', 'Ralts', 'Kirlia', 'Gardevoir'],
  Rocker: ['Voltorb', 'Electrode', 'Magnemite', 'Magneton', 'Pikachu', 'Raichu', 'Electabuzz', 'Jolteon', 'Mareep', 'Flaaffy', 'Ampharos', 'Elekid', 'Electrike', 'Manectric', 'Whismur', 'Loudred', 'Exploud', 'Plusle', 'Minun'],
  Gambler: ['Meowth', 'Persian', 'Growlithe', 'Arcanine', 'Poliwag', 'Poliwhirl', 'Horsea', 'Seadra', 'Aipom', 'Murkrow', 'Sneasel', 'Spinda', 'Kecleon', 'Sableye', 'Mawile', 'Zangoose', 'Seviper'],
  Sailor: ['Machop', 'Machoke', 'Machamp', 'Tentacool', 'Tentacruel', 'Shellder', 'Cloyster', 'Horsea', 'Seadra', 'Staryu', 'Starmie', 'Chinchou', 'Lanturn', 'Mantine', 'Tyrogue', 'Hitmontop', 'Wingull', 'Pelipper', 'Makuhita', 'Hariyama', 'Wailmer'],
  Psychic: ['Abra', 'Kadabra', 'Alakazam', 'Slowpoke', 'Slowbro', 'Drowzee', 'Hypno', 'Mr. Mime', 'Jynx', 'Exeggcute', 'Exeggutor', 'Natu', 'Xatu', 'Espeon', 'Girafarig', 'Smoochum', 'Wobbuffet', 'Misdreavus', 'Ralts', 'Kirlia', 'Gardevoir', 'Spoink', 'Grumpig', 'Lunatone', 'Solrock', 'Baltoy', 'Claydol', 'Chimecho', 'Wynaut', 'Meditite', 'Medicham'],
  'Black Belt': ['Machop', 'Machoke', 'Machamp', 'Mankey', 'Primeape', 'Hitmonlee', 'Hitmonchan', 'Geodude', 'Graveler', 'Onix', 'Tyrogue', 'Hitmontop', 'Heracross', 'Teddiursa', 'Ursaring', 'Makuhita', 'Hariyama', 'Meditite', 'Medicham'],
  // Team Rocket's grunts (the Power Plant): their usual Pokémon, of many types, so each grunt's deck is a different mix.
  'Rocket Grunt': ['Rattata', 'Raticate', 'Zubat', 'Golbat', 'Ekans', 'Arbok', 'Koffing', 'Weezing', 'Grimer', 'Muk', 'Drowzee', 'Hypno', 'Machop', 'Machoke', 'Sandshrew', 'Sandslash', 'Cubone', 'Marowak', 'Meowth', 'Persian', 'Houndour', 'Murkrow', 'Poochyena', 'Mightyena', 'Carvanha', 'Sharpedo', 'Numel', 'Camerupt'],
  'Bird Keeper': ['Pidgey', 'Pidgeotto', 'Pidgeot', 'Spearow', 'Fearow', 'Doduo', 'Dodrio', "Farfetch'd", 'Zubat', 'Golbat', 'Hoothoot', 'Noctowl', 'Natu', 'Xatu', 'Murkrow', 'Skarmory', 'Delibird', 'Taillow', 'Swellow', 'Wingull', 'Pelipper', 'Swablu', 'Altaria', 'Tropius'],
  // The Seaside Cycling Road's Triathletes (Route 110, the Mauville City run): riding Pokémon, birds and Electric ones.
  Triathlete: ['Doduo', 'Dodrio', 'Ponyta', 'Rapidash', 'Wingull', 'Pelipper', 'Taillow', 'Swellow', 'Electrike', 'Manectric', 'Magnemite', 'Magneton', 'Zigzagoon', 'Linoone'],
};

export const GEN1_DECK_RULES: DeckRules = {
  basicEnergy: BASIC_ENERGY,
  doubleColorless: DOUBLE_COLORLESS,
  core: CORE_TRAINERS,
  extra: EXTRA_TRAINERS,
  gymLeaderExtra: GYM_LEADER_TRAINERS,
  special: [['Potion Energy', 1, 'colorless'], ['Full Heal Energy', 1, 'colorless']],
  gymLeaderSpecial: [['Rainbow Energy', 1, 'twoTypes']],
  breeder: 'Pokémon Breeder',
  owners: OWNER_TRAINERS,
  types: TYPE_TRAINERS,
};

export const GEN2_DECK_RULES: DeckRules = {
  basicEnergy: GEN2_BASIC_ENERGY,
  core: GEN2_CORE_TRAINERS,
  extra: GEN2_EXTRA_TRAINERS,
  gymLeaderExtra: GEN2_GYM_LEADER_TRAINERS,
  special: [['Recycle Energy', 2, 'colorless'], ['Rainbow Energy', 1, 'twoTypes']],
  gymLeaderSpecial: [['Boost Energy', 1, 'colorless'], ['Warp Energy', 1, 'colorless']],
  owners: {},
  types: {},
};

export const GEN3_DECK_RULES: DeckRules = {
  basicEnergy: GEN3_BASIC_ENERGY,
  core: GEN3_CORE_TRAINERS,
  extra: GEN3_EXTRA_TRAINERS,
  gymLeaderExtra: GEN3_GYM_LEADER_TRAINERS,
  special: [['Multi Energy', 1, 'twoTypes'], ['Heal Energy', 1, 'colorless']],
  gymLeaderSpecial: [['Boost Energy', 1, 'colorless'], ['Double Rainbow Energy', 1, 'twoTypes']],
  breeder: 'Rare Candy',
  owners: {},
  types: {},
};

export const GEN4_DECK_RULES: DeckRules = {
  basicEnergy: GEN4_BASIC_ENERGY,
  doubleColorless: GEN4_DOUBLE_COLORLESS,
  core: GEN4_CORE_TRAINERS,
  extra: GEN4_EXTRA_TRAINERS,
  gymLeaderExtra: GEN4_GYM_LEADER_TRAINERS,
  special: [['Multi Energy', 1, 'twoTypes'], ['Health Energy', 1, 'colorless']],
  gymLeaderSpecial: [['Rainbow Energy', 1, 'twoTypes'], ['Warp Energy', 1, 'colorless']],
  breeder: 'Rare Candy',
  owners: {},
  types: {},
};

/** Gen 5's: no special Energy the Trainer CPU attaches but Double Colorless; the gym leader's two-type decks Prism Energy. */
export const GEN5_DECK_RULES: DeckRules = {
  basicEnergy: GEN5_BASIC_ENERGY,
  doubleColorless: GEN5_DOUBLE_COLORLESS,
  core: GEN5_CORE_TRAINERS,
  extra: GEN5_EXTRA_TRAINERS,
  gymLeaderExtra: GEN5_GYM_LEADER_TRAINERS,
  special: [],
  gymLeaderSpecial: [['Prism Energy', 1, 'twoTypes']],
  breeder: 'Rare Candy',
  owners: {},
  types: {},
};

/**
 * Gen 6's (no Gen 6 runs yet: self-play's random decks): Rainbow Energy for the Trainer CPU's two-type decks; the gym
 * leader's decks one of the series' type-bound Special Energy for a Pokémon of its type.
 */
export const GEN6_DECK_RULES: DeckRules = {
  basicEnergy: GEN6_BASIC_ENERGY,
  doubleColorless: GEN6_DOUBLE_COLORLESS,
  core: GEN6_CORE_TRAINERS,
  extra: GEN6_EXTRA_TRAINERS,
  gymLeaderExtra: GEN6_GYM_LEADER_TRAINERS,
  special: [['Rainbow Energy', 1, 'twoTypes']],
  gymLeaderSpecial: [
    ['Herbal Energy', 2, 'grass'],
    ['Burning Energy', 2, 'fire'],
    ['Splash Energy', 2, 'water'],
    ['Flash Energy', 2, 'lightning'],
    ['Mystery Energy', 2, 'psychic'],
    ['Strong Energy', 2, 'fighting'],
    ['Dangerous Energy', 2, 'darkness'],
    ['Shield Energy', 2, 'metal'],
    ['Wonder Energy', 2, 'fairy'],
  ],
  breeder: 'Rare Candy',
  owners: {},
  types: {},
};

/**
 * Gen 7's (no Gen 7 runs yet: self-play's random decks): Rainbow Energy for the Trainer CPU's two-type decks; the gym
 * leader's Colorless-heavy decks one of the series' Special Energy for any type (Counter Energy, Draw Energy).
 */
export const GEN7_DECK_RULES: DeckRules = {
  basicEnergy: GEN7_BASIC_ENERGY,
  doubleColorless: GEN7_DOUBLE_COLORLESS,
  core: GEN7_CORE_TRAINERS,
  extra: GEN7_EXTRA_TRAINERS,
  gymLeaderExtra: GEN7_GYM_LEADER_TRAINERS,
  special: [['Rainbow Energy', 1, 'twoTypes']],
  gymLeaderSpecial: [['Counter Energy', 2, 'colorless'], ['Draw Energy', 2, 'colorless']],
  breeder: 'Rare Candy',
  owners: {},
  types: {},
};

/** The Pokémon a trainer favours, from the class in their name ("Swimmer Luis": a Swimmer's), if they have any. */
export const trainerFavorites = (trainer: string): string[] | undefined => TRAINER_FAVORITES[trainer.split(' ').slice(0, -1).join(' ')];

/**
 * A random 60-card deck of medium strength for a trainer, following the usual rules of deck building:
 * one or two Energy types, 2–4 evolution lines of middling strength (about 18–20 Pokémon, at least 8
 * of them Basic), 14–16 Trainers (draw, healing, switching, a little disruption) and the rest Energy,
 * split by what the attacks need. No more than 4 of any card but basic Energy. `type` makes a deck of just that
 * type (and Colorless). `favorites` (Pokémon names, from trainerFavorites) are chosen first wherever they fit,
 * and set the deck's types: a Swimmer's deck has Tentacruel and Golduck rather than any Water Pokémon. `rules` are the
 * generation's Energy and Trainers (Gen 1's by default); the pool should be the same generation's. `difficulty` is the CPU
 * that plays it: a Trainer CPU's deck holds only cards it plays, a gym leader's (the default) its extras, Pokémon Breeder
 * and owners' Trainers too.
 */
export function generateDeck(
  pool: readonly PoolCard[],
  rng: Rng,
  { type, favorites, rules = GEN1_DECK_RULES, difficulty = 'gymLeader' }: { type?: EnergyType; favorites?: string[]; rules?: DeckRules; difficulty?: 'trainer' | 'gymLeader' } = {},
): string[] {
  const gymLeader = difficulty === 'gymLeader';
  const DECK_TYPES = Object.keys(rules.basicEnergy) as EnergyType[];
  // A deck may hold only 1 of each Shining Pokémon and Prism Star (◇) card: they stay out of random decks, which use 3 or 4 copies of a line.
  const all = evolutionLines(pool, rng).filter((l) => !l.stages.some((d) => d.name.startsWith('Shining ') || isPrismStar(d.name)));
  const liked = new Set(favorites ?? []);
  // A favourite line ends with a favourite (Nidoran♀ → Nidorina, not on to Nidoqueen unless that's one too).
  const favored = (l: Line) => liked.has(l.stages.at(-1)!.name);
  const mainTypes = DECK_TYPES.filter((t) => all.some((l) => l.type === t && l.stages.length > 1));
  // The types of the favourite lines that their own Energy plays (not Colorless, which any Energy pays for),
  // once per line, so a type with more favourites comes up more often.
  const likedTypes = all.filter((l) => favored(l) && DECK_TYPES.includes(l.type) && [...l.needs].every((t) => t === l.type)).map((l) => l.type);
  // `type` (a Gym Trainer's gym) is the main type when the pool has evolution lines of it; otherwise a favourite type.
  const main = type && mainTypes.includes(type) ? type : likedTypes.length ? pick(rng, likedTypes) : pick(rng, mainTypes);
  // A Gym Trainer's deck sticks to its gym's type (Colorless Pokémon aside); others add a second type 60% of the
  // time: a themed deck only another favourite type, if it has one.
  const others = [...new Set(likedTypes)].filter((t) => t !== main);
  const secondTypes = liked.size ? others : DECK_TYPES.filter((t) => t !== main);
  const second = !type && secondTypes.length && chance(rng, 0.6) ? pick(rng, secondTypes) : null;
  const types = new Set<EnergyType>([main, ...(second ? [second] : [])]);
  // A line fits if all its attacks can be paid with the deck's Energy.
  const fits = (l: Line, type: EnergyType) => l.type === type || (l.type === 'colorless' && [...l.needs].every((t) => types.has(t)));
  const usable = all.filter((l) => [...l.needs].every((t) => types.has(t)));

  const chosen: Line[] = [];
  // Every name in the chosen lines, δ or not (a δ Pokémon shares its name's copy limit): no two lines share a card's name
  // (Nidoran♀ δ's line and Nidoran♀'s both go on to Nidorina: 6 copies of it).
  const taken = new Set<string>();
  const free = (l: Line) => l.stages.every((d) => !taken.has(evolutionName(d.name)));
  // One Unown at most (its 3 copies): a deck may hold only 4 Basic Pokémon with Unown in their names.
  const unown = (l: Line) => l.stages[0]!.name.includes('Unown');
  const add = (line: Line | null) => {
    if (!line || !free(line) || (unown(line) && chosen.some(unown))) return;
    chosen.push(line);
    for (const d of line.stages) taken.add(evolutionName(d.name));
  };
  const count = () => chosen.reduce((n, l) => n + LINE_COPIES[l.stages.length]!.reduce((a, b) => a + b, 0), 0);
  // A themed deck (`favorites`): its favourite lines that fit, first a main-type line that evolves as the main
  // attacker, then evolving ones, until there are enough Pokémon. Only if they run out do other lines join.
  if (liked.size) {
    const mine = () => usable.filter((l) => favored(l) && free(l) && [...types].some((t) => fits(l, t)));
    add(mediumLine(rng, mine().filter((l) => l.type === main && l.stages.length > 1)) ?? mediumLine(rng, mine().filter((l) => l.type === main)));
    for (let tries = 0; count() < 18 && tries < 20; tries++) {
      const left = mine();
      if (!left.length) break;
      const evolving = left.filter((l) => l.stages.length > 1);
      add(mediumLine(rng, count() <= 14 && evolving.length ? evolving : left));
    }
  }
  const candidates = (type: EnergyType, length: number) => usable.filter((l) => fits(l, type) && l.stages.length === length && free(l));
  if (!chosen.length) {
    // The main attacker, of the main type: a Stage 2 line half the time, otherwise a Stage 1 line.
    const ofMain = (length: number) => candidates(main, length).filter((l) => l.type === main);
    add(mediumLine(rng, ofMain(chance(rng, 0.5) ? 3 : 2)) ?? mediumLine(rng, ofMain(2)) ?? mediumLine(rng, candidates(main, 2)));
    add(mediumLine(rng, candidates(second ?? main, 2)) ?? mediumLine(rng, candidates(second ?? main, 1)));
  }
  for (let tries = 0; count() < 18 && tries < 20; tries++) {
    const type = pick(rng, [...types]);
    add(mediumLine(rng, candidates(type, count() <= 14 ? 2 : 1)) ?? mediumLine(rng, candidates(type, 1)));
  }

  const deck: string[] = [];
  for (const line of chosen) line.stages.forEach((d, i) => deck.push(...Array<string>(LINE_COPIES[line.stages.length]![i]!).fill(d.id)));

  // Trainers: the core ones, Pokémon Breeder with a Stage 2 line, then random extras up to 14–16. The pool's Trainers (and
  // Energy) by nameKey, the first print of each as the pool has them, and every card by id, looked up without a search each.
  const cards = byId(pool);
  const trainerIds = new Map<string, string>();
  for (const c of pool) if (c.def.kind !== 'pokemon' || c.def.trainerText) trainerIds.set(nameKey(c.def.name), trainerIds.get(nameKey(c.def.name)) ?? c.def.id);
  const trainer = (name: string) => trainerIds.get(nameKey(name));
  const trainerTarget = between(rng, 14, 16);
  const plan: [string, number][] = [...rules.core];
  if (gymLeader && rules.breeder && chosen.some((l) => l.stages.some((d) => d.stage === 'stage2'))) plan.push([rules.breeder, 1]);
  const owned = (owner: string) => deck.filter((id) => cards.get(id)?.def.name.startsWith(`${owner}'s `)).length;
  if (gymLeader) for (const [owner, cards] of Object.entries(rules.owners)) if (owned(owner) >= 4) plan.push(...cards);
  for (const t of types) plan.push(...(rules.types[t] ?? []));
  const extra = gymLeader ? [...rules.extra, ...rules.gymLeaderExtra] : rules.extra;
  for (const [name, copies] of sample(rng, extra, extra.length)) {
    if (plan.reduce((n, [, c]) => n + c, 0) >= trainerTarget) break;
    plan.push([name, copies]);
  }
  let trainers = 0;
  for (const [name, copies] of plan) {
    const id = trainer(name);
    const n = Math.min(copies, trainerTarget - trainers);
    if (!id || n <= 0) continue;
    deck.push(...Array<string>(n).fill(id));
    trainers += n;
  }

  // Energy: the rest, split by the Energy symbols in the attacks (weighted by copies), at least 4 of each
  // type used; Double Colorless when Colorless symbols are common.
  const symbols = new Map<EnergyType, number>();
  let colorless = 0;
  for (const id of deck) {
    const d = cards.get(id)!.def;
    if (d.kind !== 'pokemon') continue;
    for (const t of d.attacks.flatMap((a) => a.cost)) {
      if (t === 'colorless') colorless++;
      else symbols.set(t, (symbols.get(t) ?? 0) + 1);
    }
  }
  if (!symbols.size) symbols.set(main, 1);
  let energy = DECK_SIZE - deck.length;
  const total = [...symbols.values()].reduce((a, b) => a + b, 0);
  if (rules.doubleColorless && colorless / (colorless + total) > 0.3 && energy > 10) {
    const dce = between(rng, 1, 2);
    deck.push(...Array<string>(dce).fill(rules.doubleColorless));
    energy -= dce;
  }
  // Special Energy half the time it suits the deck: one kind, Colorless-heavy or two-type decks, or a type's for its Pokémon.
  const ofType = (t: EnergyType) => deck.some((id) => { const d = cards.get(id)!.def; return d.kind === 'pokemon' && d.type === t; });
  const suits = (when: SpecialEnergy[2]) => (when === 'twoTypes' ? types.size === 2 : when === 'colorless' ? colorless / (colorless + total) > 0.2 : ofType(when));
  const fitting = [...rules.special, ...(gymLeader ? rules.gymLeaderSpecial : [])].filter(([name, , when]) => trainer(name) && suits(when));
  if (fitting.length && energy > 10 && chance(rng, 0.5)) {
    const [name, copies] = pick(rng, fitting);
    deck.push(...Array<string>(copies).fill(trainer(name)!));
    energy -= copies;
  }
  const split = [...symbols.entries()].map(([t, n]) => [t, Math.max(4, Math.round((energy * n) / total))] as const);
  // Rounding can over- or undershoot: the main type takes up the difference.
  const sum = split.reduce((a, [, n]) => a + n, 0);
  for (const [i, [t, n]] of split.entries()) {
    const fix = i === 0 ? energy - sum : 0;
    deck.push(...Array<string>(Math.max(0, n + fix)).fill(rules.basicEnergy[t]!));
  }
  while (deck.length < DECK_SIZE) deck.push(rules.basicEnergy[split[0]![0]]!);
  return deck.slice(0, DECK_SIZE);
}

/** What the player asks of fillDeck (the deck builder's Auto-fill, the user's, 2026-11-28). */
export interface FillOptions {
  /** The generation's Energy and Trainers (GENERATIONS[gen].deckRules); the pool should be the same generation's. */
  rules: DeckRules;
  /** How many copies of a card may go in the deck: what the player owns, or 4 of a card from an unlocked set. Basic Energy always may. */
  available: (id: string) => number;
  /** One or two Energy types for the deck; none: the types of the cards already in it, or picked as generateDeck does. */
  types?: EnergyType[];
  /** A card to build around: a Pokémon with its evolution line, 4 copies of it, or a Trainer, 4 copies. */
  around?: string;
}

/** The most Pokémon Auto-fill puts in a deck (the user's, 2026-11-28), the deck's own counted. */
const FILL_POKEMON = 20;
/**
 * The most basic Energy Auto-fill puts in a deck by its number of types (the user's, 2026-11-28), the deck's own counted,
 * special Energy apart: 15 of one type; 20 of two (10 each, skewed by what the attacks need); 24 of three (8 each).
 */
const FILL_BASIC_ENERGY: Record<number, number> = { 1: 15, 2: 20, 3: 24 };

/**
 * The deck builder's Auto-fill (the user's, 2026-11-28): `start`'s cards kept (one id per card) and the deck filled up to
 * 60 the gym leader's way (generateDeck): an empty deck built from scratch. First the card built around (`around`), with
 * its evolution line; the lower stages of Evolution cards the deck holds without them; then medium-strength lines of the
 * deck's types up to 20 Pokémon; then basic Energy up to 15, 20 or 24 by the deck's 1, 2 or 3 types (FILL_BASIC_ENERGY: two
 * split by the attacks' symbols, three evenly; Double Colorless besides, as
 * generateDeck adds it); then Trainers for the rest (the user's, 2026-11-28): the generation's plan (Pokémon Breeder or Rare
 * Candy with a Stage 2), then more copies of them, then the pool's other Trainers; only if those run out, more Pokémon,
 * then basic Energy. Only cards `available` allows, as many copies as it allows, by the deck rules (takesCopy); never a
 * reverse holo print (its plain print is the same card).
 */
export function fillDeck(pool: readonly PoolCard[], rng: Rng, start: readonly string[], { rules, available, types: wanted = [], around }: FillOptions): string[] {
  const deck = start.slice(0, DECK_SIZE);
  const cards = byId(pool);
  const defs = (id: string) => cards.get(id)?.def;
  const basicIds = new Set(Object.values(rules.basicEnergy));
  const allowed = (id: string) => (basicIds.has(id) ? DECK_SIZE : available(id));
  // A print with fewer copies allowed than another of its name (a counted holo beside its plain print) is left out.
  const most = new Map<string, number>();
  for (const c of pool) most.set(c.def.name, Math.max(most.get(c.def.name) ?? 0, allowed(c.def.id)));
  const usable = pool.filter((c) => !c.def.id.endsWith('-reverse') && allowed(c.def.id) > 0 && allowed(c.def.id) >= most.get(c.def.name)!);
  const room = () => DECK_SIZE - deck.length;
  const held = (id: string) => deck.filter((x) => x === id).length;
  const named = (name: string) => deck.filter((id) => defs(id)?.name === name).length;
  const ofKind = (kind: CardDef['kind']) => deck.filter((id) => defs(id)?.kind === kind).length;
  /** Up to `n` copies of a card: as many as it's allowed, the copy limits take and there's room for, `keep` places left free. */
  const put = (id: string, n: number, keep = 0) => {
    const d = defs(id);
    let added = 0;
    while (d && added < n && room() > keep && held(id) < allowed(id) && takesCopy(deck, '', d, defs)) {
      deck.push(id);
      added++;
    }
    return added;
  };
  const DECK_TYPES = Object.keys(rules.basicEnergy) as EnergyType[];
  const lines = evolutionLines(usable, rng).filter((l) => !l.stages.some((d) => d.name.startsWith('Shining ')));
  const aroundDef = around ? defs(around) : undefined;

  // The deck's types: the player's, or the ones its cards (and the card built around) use most, or picked.
  const types = new Set(wanted.filter((t) => DECK_TYPES.includes(t)).slice(0, 3));
  if (!types.size) {
    const seen = new Map<EnergyType, number>();
    const count = (t: EnergyType) => DECK_TYPES.includes(t) && seen.set(t, (seen.get(t) ?? 0) + 1);
    for (const id of [...deck, ...(aroundDef ? [aroundDef.id] : [])]) {
      const d = defs(id);
      if (d?.kind === 'pokemon') [d.type, ...d.attacks.flatMap((a) => a.cost)].forEach(count);
      for (const t of DECK_TYPES) if (rules.basicEnergy[t] === id) count(t);
    }
    for (const [t] of [...seen].sort((a, b) => b[1] - a[1]).slice(0, 2)) types.add(t);
  }
  if (aroundDef?.kind === 'pokemon' && DECK_TYPES.includes(aroundDef.type)) types.add(aroundDef.type);
  if (!types.size) {
    const mainTypes = DECK_TYPES.filter((t) => lines.some((l) => l.type === t && l.stages.length > 1));
    if (mainTypes.length) types.add(pick(rng, mainTypes));
    const others = DECK_TYPES.filter((t) => !types.has(t));
    if (others.length && chance(rng, 0.6)) types.add(pick(rng, others));
  }
  const fits = (l: Line) => (types.has(l.type) || l.type === 'colorless') && [...l.needs].every((t) => types.has(t));

  /** A line's cards, `copies` of each stage less the copies of its name the deck holds. */
  const addLine = (line: Line, copies = LINE_COPIES[line.stages.length]!, keep = 0) =>
    line.stages.forEach((d, i) => put(d.id, (copies[i] ?? 2) - named(d.name), keep));
  const basicHeld = () => deck.filter((id) => basicIds.has(id)).length;
  /** Room kept for the basic Energy still to come while Pokémon go in. */
  const energyTarget = FILL_BASIC_ENERGY[Math.min(3, Math.max(1, types.size))]!;
  const keepForRest = () => Math.max(0, energyTarget - basicHeld());
  /** Copies a line would add (LINE_COPIES less what the deck holds of each stage). */
  const lineSize = (l: Line) => l.stages.reduce((n, d, i) => n + Math.max(0, LINE_COPIES[l.stages.length]![i]! - named(d.name)), 0);

  // The card built around: a Pokémon's longest line through it (its print in it), 4 copies of it and its lower stages.
  if (aroundDef?.kind === 'pokemon') {
    const through = lines.filter((l) => l.stages.some((d) => d.name === aroundDef.name && d.stage === aroundDef.stage)).sort((a, b) => b.stages.length - a.stages.length)[0];
    if (through) {
      const at = through.stages.findIndex((d) => d.name === aroundDef.name);
      addLine({ ...through, stages: through.stages.map((d, i) => (i === at ? aroundDef : d)) }, through.stages.map((_, i) => (i <= at ? 4 : LINE_COPIES[through.stages.length]![i]!)));
    } else put(aroundDef.id, 4);
  } else if (aroundDef) put(aroundDef.id, 4);

  // Evolution cards the deck holds without their lower stages: those stages, a copy more of each than the stage above.
  for (const id of [...new Set(deck)]) {
    const d = defs(id);
    if (d?.kind !== 'pokemon' || d.stage === 'basic') continue;
    const line = lines.find((l) => l.stages.some((s) => s.name === d.name && s.stage === d.stage));
    if (!line) continue;
    const at = line.stages.findIndex((s) => s.name === d.name);
    for (let i = at - 1; i >= 0; i--) put(line.stages[i]!.id, Math.min(4, named(line.stages[i + 1]!.name) + 1) - named(line.stages[i]!.name), keepForRest());
  }

  // Medium-strength lines of the deck's types (evolving ones while there are few Pokémon), up to 20 Pokémon: only lines
  // that fit under it. `cap`: the most Pokémon (none once Trainers have run out).
  const addLines = (cap: number) => {
    for (let tries = 0; ofKind('pokemon') < cap && tries < 20 && room() > keepForRest(); tries++) {
      const fitting = lines.filter((l) => fits(l) && !named(l.stages[0]!.name) && lineSize(l) <= Math.min(cap - ofKind('pokemon'), room() - keepForRest()));
      // The deck's own types first (not Colorless lines) until 10 of its Pokémon are of them, the type with the fewest
      // Pokémon yet first, so a deck of two or three types has lines of each.
      const ofType = (t: EnergyType) => deck.filter((id) => { const d = defs(id); return d?.kind === 'pokemon' && d.type === t; }).length;
      const ofTypes = [...types].reduce((n, t) => n + ofType(t), 0);
      const least = [...types].filter((t) => fitting.some((l) => l.type === t)).sort((a, b) => ofType(a) - ofType(b))[0];
      const typed = fitting.filter((l) => l.type === least);
      const open = (ofTypes < 10 || (types.size > 1 && least !== undefined && ofType(least) < 4)) && typed.length ? typed : fitting;
      const evolving = open.filter((l) => l.stages.length > 1);
      const line = mediumLine(rng, ofKind('pokemon') <= 14 && evolving.length ? evolving : open);
      if (!line) break;
      addLine(line, undefined, keepForRest());
    }
  };
  addLines(FILL_POKEMON);

  // Basic Energy up to 15, 20 or 24 in all (FILL_BASIC_ENERGY; the deck's own counted): two types split by the Energy
  // symbols of each in the deck's attacks (at least 5 of each), three 8 each; Double Colorless besides when Colorless
  // symbols are common, as generateDeck does.
  const symbols = new Map<EnergyType, number>();
  let colorless = 0;
  for (const id of deck) {
    const d = defs(id);
    if (d?.kind !== 'pokemon') continue;
    for (const t of d.attacks.flatMap((a) => a.cost)) {
      if (t === 'colorless') colorless++;
      else if (DECK_TYPES.includes(t)) symbols.set(t, (symbols.get(t) ?? 0) + 1);
    }
  }
  const energyTypes = types.size ? [...types].sort((a, b) => (symbols.get(b) ?? 0) - (symbols.get(a) ?? 0)) : [DECK_TYPES[0]!];
  const typed = energyTypes.reduce((n, t) => n + (symbols.get(t) ?? 0), 0);
  if (rules.doubleColorless && colorless / (colorless + typed + 1) > 0.3 && room() > 10) put(rules.doubleColorless, between(rng, 1, 2) - held(rules.doubleColorless));
  const shares =
    energyTypes.length === 2
      ? (() => {
          const first = typed ? Math.max(5, Math.min(energyTarget - 5, Math.round((energyTarget * (symbols.get(energyTypes[0]!) ?? 0)) / typed))) : energyTarget / 2;
          return [first, energyTarget - first];
        })()
      : energyTypes.map(() => Math.floor(energyTarget / energyTypes.length));
  energyTypes.forEach((t, i) => put(rules.basicEnergy[t]!, Math.min(shares[i]! - held(rules.basicEnergy[t]!), energyTarget - basicHeld())));
  put(rules.basicEnergy[energyTypes[0]!]!, energyTarget - basicHeld());

  // Trainers for the rest: the generation's, as generateDeck plans them; then more copies of those, up to 4; then the
  // pool's other Trainers, 2 of each.
  const trainerIds = new Map<string, string>();
  for (const c of usable) if (c.def.kind !== 'pokemon' || c.def.trainerText) trainerIds.set(nameKey(c.def.name), trainerIds.get(nameKey(c.def.name)) ?? c.def.id);
  const trainer = (name: string) => trainerIds.get(nameKey(name));
  const plan: [string, number][] = [...rules.core];
  if (rules.breeder && deck.some((id) => defs(id)?.kind === 'pokemon' && (defs(id) as PokemonCardDef).stage === 'stage2')) plan.push([rules.breeder, 1]);
  for (const [owner, list] of Object.entries(rules.owners)) if (deck.filter((id) => defs(id)?.name.startsWith(`${owner}'s `)).length >= 4) plan.push(...list);
  for (const t of types) plan.push(...(rules.types[t] ?? []));
  const extra = [...rules.extra, ...rules.gymLeaderExtra];
  plan.push(...sample(rng, extra, extra.length));
  const planned = plan.flatMap(([name, copies]) => {
    const id = trainer(name);
    return id ? [[id, copies] as const] : [];
  });
  for (const [id, copies] of planned) put(id, copies - named(defs(id)!.name));
  for (const [id] of planned) put(id, 4 - named(defs(id)!.name));
  const others = sample(rng, [...new Set(trainerIds.values())], trainerIds.size).filter((id) => defs(id)?.kind === 'trainer');
  for (const id of others) put(id, 2 - named(defs(id)!.name));

  // Not enough Trainers to fill it: more Pokémon, then basic Energy.
  if (room()) addLines(DECK_SIZE);
  put(rules.basicEnergy[energyTypes[0]!]!, room());
  return deck;
}

/**
 * Whether `deck` with one `give` taken out can take a copy of `get` and still follow the copy limits: 4 of a name (a δ Pokémon
 * under its base name), 1 of a Shining Pokémon, Pokémon ☆ (any name), Miracle Energy, a Prism Star (◇) card and ACE SPEC (any name), 4 Basic Pokémon
 * with Unown in their names (the same rules as shared's deckProblems, which campaign can't import). Cards `defs` doesn't know
 * (another generation's, in a deck started with one) aren't counted.
 */
export function takesCopy(deck: readonly string[], give: string, get: CardDef, defs: (id: string) => CardDef | undefined): boolean {
  if (get.kind === 'energy' && get.basic !== false) return true;
  const rest = [...deck];
  const i = rest.indexOf(give);
  if (i >= 0) rest.splice(i, 1);
  const held = rest.flatMap((id) => defs(id) ?? []);
  const base = (name: string) => name.replace(/ δ$/, '');
  const isStar = (d: CardDef) => d.kind === 'pokemon' && (d.name.endsWith(' ☆') || d.name.endsWith(' Star'));
  const onlyOne = (d: CardDef) => (d.kind === 'pokemon' && (d.name.startsWith('Shining ') || isStar(d))) || d.name === 'Miracle Energy' || isPrismStar(d.name);
  const same = held.filter((d) => base(d.name) === base(get.name) && !(d.kind === 'energy' && d.basic !== false)).length;
  if (same + 1 > (onlyOne(get) ? 1 : 4)) return false;
  if (isStar(get) && held.some(isStar)) return false;
  if (isAceSpec(get.id) && rest.some(isAceSpec)) return false;
  if (isBasicPokemon(get) && get.name.includes('Unown') && held.filter((d) => isBasicPokemon(d) && d.name.includes('Unown')).length + 1 > 4) return false;
  return true;
}

/**
 * Checks the deck-building rules this game uses: 60 cards, at most 4 of a card but basic Energy, at most 4 Basic Pokémon
 * with Unown in their names, and a Basic Pokémon.
 */
export function deckErrors(deck: readonly string[], defs: (id: string) => CardDef): string[] {
  const errors: string[] = [];
  if (deck.length !== DECK_SIZE) errors.push(`The deck has ${deck.length} cards, not ${DECK_SIZE}`);
  const counts = new Map<string, number>();
  for (const id of deck) {
    const d = defs(id);
    if (d.kind === 'energy' && d.basic !== false) continue;
    counts.set(d.name, (counts.get(d.name) ?? 0) + 1);
  }
  // At most 4 of a name; 1 for a Shining Pokémon, Miracle Energy or a Prism Star (◇) card.
  for (const [name, n] of counts) if (n > (name.startsWith('Shining ') || name === 'Miracle Energy' || isPrismStar(name) ? 1 : 4)) errors.push(`${n} copies of ${name}`);
  const unown = deck.filter((id) => isBasicPokemon(defs(id)) && defs(id).name.includes('Unown')).length;
  if (unown > 4) errors.push(`${unown} Unown`);
  if (!deck.some((id) => isBasicPokemon(defs(id)))) errors.push('No Basic Pokémon');
  return errors;
}
