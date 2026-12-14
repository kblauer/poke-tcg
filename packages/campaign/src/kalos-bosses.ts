// Kalos's bosses for Gen 6 runs (issue #305): the gym leaders, the Elite Four and Champion Diantha of Pokémon X and Y
// (both games: the user's, 2026-12-14). No Game Boy TCG plays the XY era, so their decks are our own, as Johto's to
// Unova's are: built around each character's team in X and Y, from Gen 6's sets only (GEN6_SETS), with Gen 6's basic
// Energy (XY prints, Fairy's too) and Trainers, and the Supporters that print a character (Korrina, Clemont, Olympia) in
// their own decks. A team member with no Gen 6 print is left out (Cryogonal, Emolga but as Emolga-EX), and a second type's
// Energy comes only with a Pokémon of the leader's team that needs it. The gym leaders play no Pokémon-EX but Clemont's
// Emolga-EX (no other Emolga in the XY series); the Elite Four and Diantha play their Mega Evolutions where the series has
// them (Wikstrom's Scizor, Diantha's Gardevoir) with their Spirit Links. All my picks, to check with the user.
// Grant's and Diantha's Tyrunt and Amaura are Restored Pokémon, benched only by their Fossils (Jaw Fossil, Sail Fossil:
// from the bottom 7 cards of the deck) and Fossil Researcher.
// No reader of X and Y's data yet, so no gym has its own Gym Trainers: they're the general list's (run.ts' GYM_TRAINERS).
// A Kalos boss is the same as a Kanto one (Boss, bosses.ts; a type-only import, so no cycle), with no Game Boy counterpart.
import type { Boss } from './bosses.js';
import type { DeckList } from './decks.js';
import { GEN6_BASIC_ENERGY, GEN6_DOUBLE_COLORLESS } from './pool.js';

// Gen 6's basic Energy (XY, pool.ts) and Double Colorless.
const GRASS = GEN6_BASIC_ENERGY.grass!;
const FIRE = GEN6_BASIC_ENERGY.fire!;
const WATER = GEN6_BASIC_ENERGY.water!;
const LIGHTNING = GEN6_BASIC_ENERGY.lightning!;
const PSYCHIC = GEN6_BASIC_ENERGY.psychic!;
const FIGHTING = GEN6_BASIC_ENERGY.fighting!;
const DARKNESS = GEN6_BASIC_ENERGY.darkness!;
const METAL = GEN6_BASIC_ENERGY.metal!;
const FAIRY = GEN6_BASIC_ENERGY.fairy!;
const DOUBLE_COLORLESS = GEN6_DOUBLE_COLORLESS;

// The Trainers every deck shares (16 cards): draw, search, heal, switch and a Pokémon Catcher.
const SYCAMORE = 'xy1-122'; // Professor Sycamore
const TIERNO = 'xy0-39'; // Tierno
const SHAUNA = 'xy1-127'; // Shauna
const GREAT_BALL = 'xy1-118'; // Great Ball
const LEVEL_BALL = 'xy7-76'; // Level Ball
const ULTRA_BALL = 'xy2-99'; // Ultra Ball
const POTION = 'xy0-37'; // Potion
const SWITCH = 'xy0-38'; // Switch
const CATCHER = 'xy0-36'; // Pokémon Catcher
const EVOSODA = 'xy1-116'; // Evosoda
const SHARED: DeckList = [
  [SYCAMORE, 3],
  [TIERNO, 2],
  [SHAUNA, 1],
  [GREAT_BALL, 2],
  [LEVEL_BALL, 1],
  [ULTRA_BALL, 1],
  [POTION, 2],
  [SWITCH, 2],
  [CATCHER, 1],
  [EVOSODA, 1],
];
const RARE_CANDY = 'xy5-135'; // Rare Candy
const MUSCLE_BAND = 'xy1-121'; // Muscle Band
const MAX_POTION = 'xy9-103'; // Max Potion
const JAW_FOSSIL = 'xy3-94'; // Jaw Fossil (Tyrunt)
const SAIL_FOSSIL = 'xy3-98'; // Sail Fossil (Amaura)
const FOSSIL_RESEARCHER = 'xy3-92'; // Fossil Researcher

/** Viola (Santalune City, Bug): Surskit and Vivillon, with Ledian, Volbeat and Illumise. */
const VIOLA_DECK: DeckList = [
  ['xy5-13', 3], // Surskit
  ['xy5-14', 2], // Masquerain
  ['xy1-15', 3], // Scatterbug
  ['xy8-13', 1], // Scatterbug
  ['xy1-16', 2], // Spewpa
  ['xy8-14', 1], // Spewpa
  ['xy1-17', 1], // Vivillon
  ['xy8-15', 1], // Vivillon
  ['xy1-6', 2], // Ledyba
  ['xy1-7', 1], // Ledian
  ['xy1-8', 1], // Volbeat
  ['xy1-9', 1], // Illumise
  ...SHARED,
  [RARE_CANDY, 1],
  [GRASS, 24],
];

/**
 * Grant (Cyllage City, Rock): Tyrunt and Amaura, from their Fossils, with Barbaracle, Onix, Carbink and Boldore. Amaura
 * and Aurorus are Water in the TCG.
 */
const GRANT_DECK: DeckList = [
  ['xy3-61', 2], // Tyrunt
  ['xy3-62', 2], // Tyrantrum
  [JAW_FOSSIL, 3],
  ['xy3-25', 2], // Amaura
  ['xy3-26', 1], // Aurorus
  [SAIL_FOSSIL, 2],
  [FOSSIL_RESEARCHER, 1],
  ['xy2-48', 3], // Binacle
  ['xy2-49', 2], // Barbaracle
  ['xy12-61', 2], // Onix
  ['xy10-50', 2], // Carbink
  ['xy4-48', 2], // Roggenrola
  ['xy4-49', 1], // Boldore
  ...SHARED,
  [FIGHTING, 15],
  [WATER, 4],
];

/** Korrina (Shalour City, Fighting): Mienfoo, Machoke and Hawlucha, with Lucario (not her Mega Lucario-EX: a gym leader's deck plays none). */
const KORRINA_DECK: DeckList = [
  ['xy3-56', 3], // Mienfoo
  ['xy3-57', 2], // Mienshao
  ['xy3-44', 3], // Machop
  ['xy3-45', 2], // Machoke
  ['xy3-46', 1], // Machamp
  ['xy3-63', 2], // Hawlucha
  ['xy8-87', 1], // Hawlucha
  ['xy10-46', 2], // Riolu
  ['xy10-45', 1], // Riolu
  ['xy10-47', 2], // Lucario
  ...SHARED,
  ['xy3-95', 2], // Korrina
  [RARE_CANDY, 1],
  [FIGHTING, 22],
];

/** Ramos (Coumarine City, Grass): Jumpluff, Weepinbell and Gogoat. */
const RAMOS_DECK: DeckList = [
  ['xy11-3', 3], // Hoppip
  ['xy11-4', 2], // Skiploom
  ['xy11-5', 2], // Jumpluff
  ['xy3-1', 3], // Bellsprout
  ['xy3-2', 2], // Weepinbell
  ['xy3-3', 1], // Victreebel
  ['xy1-18', 2], // Skiddo
  ['xy8-16', 1], // Skiddo
  ['xy1-19', 1], // Gogoat
  ['xy8-17', 1], // Gogoat
  ...SHARED,
  [RARE_CANDY, 2],
  [GRASS, 24],
];

/** Clemont (Lumiose City, Electric): Emolga, Magneton and Heliolisk, with Dedenne (his partner). */
const CLEMONT_DECK: DeckList = [
  ['xy8-51', 2], // Magnemite
  ['xy8-52', 1], // Magnemite
  ['xy8-53', 2], // Magneton
  ['xy8-54', 1], // Magnezone
  ['xy2-36', 2], // Helioptile
  ['xy4-28', 1], // Helioptile
  ['xy2-37', 1], // Heliolisk
  ['xy4-30', 1], // Heliolisk
  ['xy3-34', 2], // Dedenne
  ['xy8-57', 1], // Dedenne
  ['xy1-46', 1], // Emolga-EX
  ...SHARED,
  ['g1-59', 2], // Clemont
  [RARE_CANDY, 1],
  [LIGHTNING, 26],
];

/** Valerie (Laverre City, Fairy): Mawile, Mr. Mime and Sylveon, with Aromatisse and Florges. */
const VALERIE_DECK: DeckList = [
  ['xy5-101', 1], // Mr. Mime
  ['xy8-97', 1], // Mr. Mime
  ['xy3-80', 3], // Eevee
  ['xy3-72', 2], // Sylveon
  ['xyp-XY04', 1], // Sylveon
  ['xy9-78', 2], // Mawile
  ['xy1-92', 3], // Spritzee
  ['xy1-93', 2], // Aromatisse
  ['xy8-101', 2], // Flabébé
  ['xy8-102', 1], // Floette
  ['xy8-103', 1], // Florges
  ...SHARED,
  ['xy1-117', 1], // Fairy Garden
  [RARE_CANDY, 1],
  [FAIRY, 23],
];

/** Olympia (Anistar City, Psychic): Sigilyph, Slowking and Meowstic. Slowpoke and Slowking are Water in the XY series. */
const OLYMPIA_DECK: DeckList = [
  ['xy9-55', 3], // Sigilyph
  ['xy9-19', 3], // Slowpoke
  ['xy9-21', 2], // Slowking
  ['xy2-42', 3], // Espurr
  ['xy2-43', 2], // Meowstic
  ['xy9-59', 1], // Meowstic
  ...SHARED,
  ['g1-66', 2], // Olympia
  [MAX_POTION, 1],
  [PSYCHIC, 21],
  [WATER, 6],
];

/** Wulfric (Snowbelle City, Ice): Abomasnow and Avalugg, with Vanilluxe (his Cryogonal has no XY print). */
const WULFRIC_DECK: DeckList = [
  ['xy8-39', 3], // Snover
  ['xy8-40', 2], // Abomasnow
  ['xy2-30', 2], // Bergmite
  ['xy11-36', 1], // Bergmite
  ['xy2-31', 1], // Avalugg
  ['xy11-37', 1], // Avalugg
  ['xy8-43', 3], // Vanillite
  ['xy8-44', 2], // Vanillish
  ['xy8-45', 1], // Vanilluxe
  ...SHARED,
  [RARE_CANDY, 1],
  [MAX_POTION, 1],
  [WATER, 26],
];

/** Malva (Elite Four, Fire): Pyroar, Torkoal, Chandelure and Talonflame. */
const MALVA_DECK: DeckList = [
  ['xy2-19', 2], // Litleo
  ['xy4-11', 1], // Litleo
  ['xy2-20', 1], // Pyroar
  ['xy4-12', 1], // Pyroar
  ['xy2-16', 2], // Torkoal
  ['xy1-113', 3], // Fletchling
  ['xy1-27', 2], // Fletchinder
  ['xy1-28', 1], // Talonflame
  ['xy4-10', 1], // Talonflame
  ['xy4-41', 2], // Litwick
  ['xy4-42', 1], // Lampent
  ['xy4-43', 1], // Chandelure
  ...SHARED,
  [RARE_CANDY, 1],
  [MUSCLE_BAND, 1],
  [FIRE, 19],
  [PSYCHIC, 5],
];

/** Siebold (Elite Four, Water): Clawitzer, Starmie, Gyarados and Barbaracle. */
const SIEBOLD_DECK: DeckList = [
  ['xy3-23', 2], // Clauncher
  ['xy11-33', 1], // Clauncher
  ['xy3-24', 1], // Clawitzer
  ['xy11-34', 1], // Clawitzer
  ['xy1-33', 2], // Staryu
  ['xy8-29', 1], // Staryu
  ['xy1-34', 1], // Starmie
  ['xy8-30', 1], // Starmie
  ['xy7-19', 3], // Magikarp
  ['xy7-20', 1], // Gyarados
  ['xy7-21', 1], // Gyarados
  ['xy10-22', 2], // Binacle
  ['xy10-23', 2], // Barbaracle
  ...SHARED,
  [MAX_POTION, 1],
  [WATER, 24],
];

/** Wikstrom (Elite Four, Steel): Klefki, Probopass, Scizor (Mega Scizor) and Aegislash. Nosepass attacks with Fighting Energy. */
const WIKSTROM_DECK: DeckList = [
  ['xy4-66', 2], // Klefki
  ['xy5-78', 2], // Nosepass
  ['xy5-95', 1], // Probopass
  ['xy9-76', 2], // Scizor-EX
  ['xy9-77', 1], // M Scizor-EX
  ['xy9-111', 1], // Scizor Spirit Link
  ['xy1-83', 2], // Honedge
  ['xy0-21', 1], // Honedge
  ['xy1-84', 2], // Doublade
  ['xy1-85', 1], // Aegislash
  ['xy1-86', 1], // Aegislash
  ...SHARED,
  [RARE_CANDY, 1],
  [MAX_POTION, 1],
  [METAL, 22],
  [FIGHTING, 4],
];

/**
 * Drasna (Elite Four, Dragon): Dragalge, Altaria and Noivern (her Druddigon left out: its Dragon Claw would need a fourth
 * type's Energy). The XY series' Dragon Pokémon attack with other types' Energy: Water, Psychic and Darkness here.
 */
const DRASNA_DECK: DeckList = [
  ['xy2-44', 2], // Skrelp
  ['xy9-63', 1], // Skrelp
  ['xy2-71', 1], // Dragalge
  ['xy9-86', 1], // Dragalge
  ['xy8-132', 2], // Noibat
  ['xy3-87', 1], // Noibat
  ['xy8-112', 1], // Noivern
  ['xy3-77', 1], // Noivern
  ['xy6-73', 2], // Swablu
  ['xy6-74', 1], // Altaria
  ['g1-RC24', 1], // Altaria
  ...SHARED,
  [MAX_POTION, 1],
  [MUSCLE_BAND, 1],
  [DOUBLE_COLORLESS, 4],
  [PSYCHIC, 10],
  [WATER, 8],
  [DARKNESS, 6],
];

/**
 * Diantha (Champion): Mega Gardevoir, Hawlucha, Tyrantrum, Aurorus and Goodra (her Gourgeist left out: a fourth type's
 * Energy would leave the deck too thin in each; Aurorus as Aurorus-EX, a Basic Pokémon, not a second Fossil).
 */
const DIANTHA_DECK: DeckList = [
  ['xy11-78', 2], // Gardevoir-EX
  ['xy11-79', 2], // M Gardevoir-EX
  ['xy11-101', 2], // Gardevoir Spirit Link
  ['xy3-63', 2], // Hawlucha
  ['xy2-72', 3], // Goomy
  ['xy2-73', 2], // Sliggoo
  ['xy2-74', 1], // Goodra
  ['xy4-77', 1], // Goodra
  ['xy3-61', 2], // Tyrunt
  ['xy3-62', 1], // Tyrantrum
  [JAW_FOSSIL, 2],
  ['xyp-XY102', 1], // Aurorus-EX
  ...SHARED,
  [RARE_CANDY, 1],
  [MAX_POTION, 1],
  [FAIRY, 9],
  [FIGHTING, 7],
  [WATER, 5],
];

export const KALOS_BOSSES = {
  viola: { name: 'Viola', title: 'Santalune Gym Leader', kind: 'gymLeader', deckName: 'Shutterbug', deck: VIOLA_DECK, gym: { city: 'Santalune', type: 'grass', badge: 'bug-badge' } },
  grant: { name: 'Grant', title: 'Cyllage Gym Leader', kind: 'gymLeader', deckName: 'Cliff Climber', deck: GRANT_DECK, gym: { city: 'Cyllage', type: 'fighting', badge: 'cliff-badge' } },
  korrina: { name: 'Korrina', title: 'Shalour Gym Leader', kind: 'gymLeader', deckName: 'Roller Rumble', deck: KORRINA_DECK, gym: { city: 'Shalour', type: 'fighting', badge: 'rumble-badge' } },
  ramos: { name: 'Ramos', title: 'Coumarine Gym Leader', kind: 'gymLeader', deckName: 'Green Thumb', deck: RAMOS_DECK, gym: { city: 'Coumarine', type: 'grass', badge: 'plant-badge' } },
  clemont: { name: 'Clemont', title: 'Lumiose Gym Leader', kind: 'gymLeader', deckName: "Inventor's Spark", deck: CLEMONT_DECK, gym: { city: 'Lumiose', type: 'lightning', badge: 'voltage-badge' } },
  valerie: { name: 'Valerie', title: 'Laverre Gym Leader', kind: 'gymLeader', deckName: 'Fairy Fashion', deck: VALERIE_DECK, gym: { city: 'Laverre', type: 'fairy', badge: 'fairy-badge' } },
  olympia: { name: 'Olympia', title: 'Anistar Gym Leader', kind: 'gymLeader', deckName: 'Stargazer', deck: OLYMPIA_DECK, gym: { city: 'Anistar', type: 'psychic', badge: 'psychic-badge' } },
  wulfric: { name: 'Wulfric', title: 'Snowbelle Gym Leader', kind: 'gymLeader', deckName: 'Iceberg', deck: WULFRIC_DECK, gym: { city: 'Snowbelle', type: 'water', badge: 'iceberg-badge' } },
  malva: { name: 'Malva', title: 'Elite Four', kind: 'eliteFour', deckName: 'Breaking News', deck: MALVA_DECK },
  siebold: { name: 'Siebold', title: 'Elite Four', kind: 'eliteFour', deckName: "Chef's Special", deck: SIEBOLD_DECK },
  wikstrom: { name: 'Wikstrom', title: 'Elite Four', kind: 'eliteFour', deckName: 'Knight Errant', deck: WIKSTROM_DECK },
  drasna: { name: 'Drasna', title: 'Elite Four', kind: 'eliteFour', deckName: 'Dragon Lore', deck: DRASNA_DECK, types: ['dragon'] },
  diantha: { name: 'Diantha', title: 'Champion', kind: 'champion', deckName: 'Silver Screen', deck: DIANTHA_DECK, prize: 'kalos-champion-ribbon', types: ['fairy', 'fighting', 'dragon'] },
} satisfies Record<string, Boss>;
