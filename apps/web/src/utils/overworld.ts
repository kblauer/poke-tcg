// FireRed overworld sprites for the route map (`public/overworld/<name>.png`, from the pret/pokefirered decompilation's
// people sprites): each a strip of 9 frames, as FireRed's standard animations use them: standing facing down, up and left,
// then two walking frames each for down, up and left (facing right is left, mirrored). Frames are 16px wide (the biker,
// with his bike, 32px) and 32px tall; sheets without walking frames (Nurse Joy) repeat their standing ones, and the item
// ball, a single small frame, is padded to match. Red is the player.
//
// The Johto maps use HeartGold/SoulSilver's sprites instead (`public/overworld/hgss/<name>.png`, named `hgss/<name>` here,
// made by tools/routes/hgss/hgss_sprites.py from the pret/pokeheartgold decompilation): strips of 12 frames, 32x32 each,
// standing facing down, up, left and right, then two walking frames each for down, up, left and right (HGSS draws facing
// right itself). Ethan is the player.
//
// The Hoenn maps use Emerald's (`public/overworld/rse/<name>.png`, named `rse/<name>` here, made by
// tools/routes/emerald/emerald_sprites.py from the pret/pokeemerald decompilation): strips of 9 frames as FireRed's (the same
// frames, facing right mirrored), 16x32 (Brendan on his bike and surfing, 32x32). Brendan is the player.
//
// The Sinnoh maps use Diamond and Pearl's (`public/overworld/dp/<name>.png`, named `dp/<name>` here, by their textures'
// names in the game, made by tools/routes/dp/dp_sprites.py from the pret/pokediamond decompilation): strips laid out as
// HGSS's (12 frames, 32x32, right with its own frames). Lucas is the player (`hero`; Dawn is `heroine`).
//
// The Unova maps use Black's (`public/overworld/bw/<name>.png`, named `bw/<name>` here, by trainer class as Black's own
// trainers have them, made by tools/routes/bw/bw_sprites.py with bwSprites.ts): strips laid out as HGSS's. Hilbert is the
// player (`hero`; Hilda is `heroine`).

import { BW_CLASS_SPRITES, BW_TRAINER_SPRITES } from './bwSprites';

export type Facing = 'down' | 'up' | 'left' | 'right';

/** Which game's sprites a map uses: FireRed's (Kanto), HeartGold/SoulSilver's (Johto), Emerald's (Hoenn), Diamond and Pearl's (Sinnoh) or Black's (Unova). */
export type SpriteSet = 'frlg' | 'hgss' | 'rse' | 'dp' | 'bw';

/** The DS games' sets, Diamond's and Black's: their tall grass is a billboard drawn in front of the tile (useTallGrass, TallGrass). */
export const isDsSet = (set: SpriteSet) => set === 'dp' || set === 'bw';

const isHgss = (name: string) => name.startsWith('hgss/') || name.startsWith('dp/') || name.startsWith('bw/');

/** The standing frame for each facing; right is left, mirrored. */
export const FRAME: Record<Facing, number> = { down: 0, up: 1, left: 2, right: 2 };

/**
 * The walk cycle for each facing, as FireRed plays it: a step, standing, the other step, standing, each frame held for 8 of
 * its 60 frames a second (WALK_FRAME_MS); walking one tile takes 16 (STEP_MS).
 */
export const WALK: Record<Facing, number[]> = { down: [3, 0, 4, 0], up: [5, 1, 6, 1], left: [7, 2, 8, 2], right: [7, 2, 8, 2] };
export const WALK_FRAME_MS = 133;
export const STEP_MS = 267;

/** HGSS's standing frames and walk cycles (the same timing), right with its own frames. */
const HGSS_FRAME: Record<Facing, number> = { down: 0, up: 1, left: 2, right: 3 };
const HGSS_WALK: Record<Facing, number[]> = { down: [4, 0, 5, 0], up: [6, 1, 7, 1], left: [8, 2, 9, 2], right: [10, 3, 11, 3] };

/** A sprite's standing frame, and its frame `tick` frames into its walk cycle. */
export const standFrame = (name: string, face: Facing) => (isHgss(name) ? HGSS_FRAME : FRAME)[face];
export const walkFrame = (name: string, face: Facing, tick: number) =>
  // A sprite that bobs (Ethan surfing) moves on its two walking frames only, so its foam (on those) never flickers off.
  bobs(name) ? HGSS_WALK[face][(tick % 2) * 2]! : (isHgss(name) ? HGSS_WALK : WALK)[face][tick % 4]!;
/** Whether a sprite facing `face` is its left frames, mirrored (FireRed's facing right). */
export const mirrored = (name: string, face: Facing) => face === 'right' && !isHgss(name);

/**
 * Sprites that bob on the spot (Ethan surfing): 4 more frames after their 12, standing a pixel lower, which the map
 * alternates with the standing ones while they're still (BOB_MS); moving, they show only their walking frames, which
 * have the surf foam under them.
 */
const BOBBING = new Set(['hgss/swimhero', 'hgss/swimheroine']);
export const bobs = (name: string) => BOBBING.has(name);
export const bobFrame = (name: string, face: Facing) => 12 + HGSS_FRAME[face];
export const BOB_MS = 450;

/**
 * Gen 3's players surfing (FireRed's and Emerald's), and Diamond's: bobbing up and down on the water, still or moving, as the surf blob
 * carries them (the `surf-bob` animation, index.css), their bottom fading into the water (OverworldSprite's SURF_MASK).
 */
const SURF_BOBBING = new Set(['red_surf', 'leaf_surf', 'rse/brendan_surf', 'rse/may_surf', 'dp/swimhero', 'dp/swimheroine']);
export const surfBobs = (name: string) => SURF_BOBBING.has(name);

/** Frames in each strip. */
export const STRIP_FRAMES = 9;
export const stripFrames = (name: string) => (bobs(name) ? 16 : isHgss(name) ? 12 : STRIP_FRAMES);

/**
 * Sprites 32px wide: the bikers (FireRed's, and Emerald's cycling triathletes) and Red and Brendan on a bike, with their bikes,
 * and surfing, on their Pokémon; the legendary birds and Hoenn's legendaries (the Idle Adventure's); every HGSS sprite.
 */
const WIDE = new Set(['biker', 'red_bike', 'red_surf', 'leaf_bike', 'leaf_surf', 'rse/brendan_bike', 'rse/brendan_surf', 'rse/may_bike', 'rse/may_surf', 'rse/cyclist_m', 'rse/cyclist_f', 'articuno', 'zapdos', 'moltres', 'rse/groudon', 'rse/kyogre', 'rse/regirock', 'rse/regice', 'rse/registeel', 'rse/latias', 'rse/latios']);
/** Sprites 64x64: Emerald's Rayquaza at the top of Sky Pillar (the Idle Adventure's), its feet on its tile as the others'. */
const HUGE = new Set(['rse/rayquaza']);
export const spriteWidth = (name: string) => (HUGE.has(name) ? 64 : WIDE.has(name) || isHgss(name) ? 32 : 16);
/**
 * A sprite's height in map pixels: 32, but Brendan's and May's surfing, 40, the surf blob's bottom below the rider (the
 * user's: the whole blob, as Emerald draws it; emerald_sprites.py's SURF_HEIGHT), and Lucas's and Dawn's (sinnoh_people.py), drawn from the same top; Rayquaza's 64.
 */
const TALL = new Set(['rse/brendan_surf', 'rse/may_surf', 'dp/swimhero', 'dp/swimheroine']);
export const spriteHeight = (name: string) => (HUGE.has(name) ? 64 : TALL.has(name) ? 40 : 32);
/** How much higher than a 32px sprite's a sprite's top is drawn, its feet on its tile: Rayquaza's 32. */
export const spriteRise = (name: string) => (HUGE.has(name) ? 32 : 0);

/** Each sprite set's player, the boy and the girl (the Inventory's choice): their walking, bike and surfing sprites. */
const PLAYERS: Record<SpriteSet, Record<'male' | 'female', [walk: string, bike: string, surf: string]>> = {
  frlg: { male: ['red', 'red_bike', 'red_surf'], female: ['leaf', 'leaf_bike', 'leaf_surf'] },
  hgss: { male: ['hgss/hero', 'hgss/cyclehero', 'hgss/swimhero'], female: ['hgss/heroine', 'hgss/cycleheroine', 'hgss/swimheroine'] },
  rse: { male: ['rse/brendan', 'rse/brendan_bike', 'rse/brendan_surf'], female: ['rse/may', 'rse/may_bike', 'rse/may_surf'] },
  // No Sinnoh map is ridden or surfed, so Lucas and Dawn walk.
  dp: { male: ['dp/hero', 'dp/hero', 'dp/hero'], female: ['dp/heroine', 'dp/heroine', 'dp/heroine'] },
  // Nor any Unova map: Hilbert and Hilda walk.
  bw: { male: ['bw/hero', 'bw/hero', 'bw/hero'], female: ['bw/heroine', 'bw/heroine', 'bw/heroine'] },
};

/** The player's sprite: Red, Ethan or Brendan (or, `gender` 'female', Leaf, Lyra or May), walking, on a bike (`travel`) or surfing (in water). */
export const playerSprite = (set: SpriteSet, travel: 'bike' | 'surf' | undefined, inWater: boolean, gender: 'male' | 'female' = 'male') => {
  const [walk, bike, surf] = PLAYERS[set][gender];
  return travel === 'bike' ? bike : travel === 'surf' && inWater ? surf : walk;
};

/** The swimming sprite of a trainer standing in water (a Swimmer on Route 20), for their sprite on land. */
const IN_WATER: Record<string, string> = { swimmer_m_land: 'swimmer_m_water', swimmer_f_land: 'swimmer_f_water' };
export const waterSprite = (name: string) => IN_WATER[name];
/** Whether a sprite is a swimmer's (they stand in water where they can): HGSS's and Emerald's swimmers are only ever in it. */
export const swims = (name: string) => !!IN_WATER[name] || ['hgss/swimmer_m', 'hgss/swimmer_f', 'rse/swimmer_m', 'rse/swimmer_f'].includes(name);
/**
 * A boss drawn on the map with an overworld sprite instead of their own picture (`public/trainers/`), when that picture
 * holds more than one person: Tate & Liza's is both twins, so Tate stands in the gym in his own sprite, Liza beside him as
 * the gym's other person (its `npcs`; the user's).
 */
export const BOSS_MAP_SPRITES: Partial<Record<string, string>> = { 'tate-liza': 'rse/tate' };
/** The item ball (a Mystery not yet revealed, a Lucky Find), which stays put and is one tile tall. */
export const isItemBall = (name: string | undefined) => name === 'item_ball' || name === 'hgss/item_ball' || name === 'rse/item_ball' || name === 'dp/monstarball' || name === 'bw/item_ball';

/**
 * Each trainer class's sprite, by the class in the trainer's name ("Swimmer" in "Swimmer Luis"). Classes FireRed has no
 * sprite for use the ones FireRed itself uses for them: Super Nerds the scientist, Jugglers the man, Gamblers the old man,
 * Psychics the channeler, Burglars the Poké Maniac; Bird Keepers the boy.
 */
const CLASS_SPRITES: Record<string, string> = {
  Youngster: 'youngster',
  Lass: 'lass',
  'Bug Catcher': 'bug_catcher',
  Hiker: 'hiker',
  Picnicker: 'picnicker',
  Camper: 'camper',
  'Super Nerd': 'scientist',
  Scientist: 'scientist',
  Swimmer: 'swimmer_m_land',
  Fisherman: 'fisher',
  Beauty: 'beauty',
  Gentleman: 'gentleman',
  Biker: 'biker',
  Juggler: 'man',
  Rocker: 'rocker',
  Gambler: 'old_man_1',
  Sailor: 'sailor',
  Psychic: 'channeler',
  'Black Belt': 'black_belt',
  'Bird Keeper': 'boy',
  Burglar: 'poke_maniac',
  'Gym Guide': 'gym_guy',
  'Rocket Grunt': 'rocket_m',
  // Kanto's Gym Trainers' classes, as FireRed draws them in their gyms.
  Tamer: 'man',
  Channeler: 'channeler',
  Engineer: 'balding_man',
};

/**
 * Trainers whose sprite depends on who they are: Cooltrainers, Ace Trainers, Jr. Trainers, Swimmers and Rocket Grunts come
 * as men and women.
 */
const WOMEN = new Set(['Mary', 'Saki', 'Gwen', 'Paige', 'Vera', 'Quinn', 'Shirley', 'Tiffany', 'Nora', 'Melissa', 'Anya', 'Alice', 'Connie', 'Mara', 'Lena', 'Tess', 'Rhea', 'Lola', 'Fran', 'Abigail', 'Alyssa', 'Jasmine']);
/** Whether a trainer (by their name) is a woman, as trainerSprite reads it (Jr. Trainer Ami the Jr. Trainers' one woman): the Kalos maps' X models (kalosChars.ts). */
export const isWomanTrainer = (trainer: string) => {
  const name = trainer.split(' ').at(-1)!;
  return WOMEN.has(name) || name === 'Ami';
};

/** Kanto's Gym Trainers (bosses.ts) whose class FireRed draws differently in their gym (pret's gym maps): Fuchsia's Jugglers as Rockers, Saffron's Psychics as Cooltrainers. */
const GYM_SPRITES: Record<string, string> = {
  'Juggler Kayden': 'rocker',
  'Juggler Shawn': 'rocker',
  'Juggler Kirk': 'rocker',
  'Juggler Nate': 'rocker',
  'Psychic Cameron': 'cooltrainer_m',
  'Psychic Johan': 'cooltrainer_m',
  'Psychic Preston': 'cooltrainer_m',
  'Psychic Tyron': 'cooltrainer_m',
};

/**
 * Each trainer class's HGSS sprite where its name differs from FireRed's (the others have HGSS sprites of the same name):
 * HGSS's own Johto trainers' sprites, Super Nerds the lab assistant, Gamblers the middle-aged man, Psychics the mystic,
 * Bird Keepers the Johto man, Burglars the thief, Swimmers in the water.
 */
const HGSS_CLASS_SPRITES: Record<string, string> = {
  'Super Nerd': 'super_nerd',
  Swimmer: 'swimmer_m',
  Juggler: 'juggler',
  Gambler: 'gambler',
  Psychic: 'psychic',
  'Bird Keeper': 'bird_keeper',
  Burglar: 'burglar',
  'Gym Guide': 'boy',
  // The Johto gyms' trainers (johto-bosses.ts), with HGSS's sprites for them.
  Medium: 'medium',
  Skier: 'skier',
  Boarder: 'boarder',
};

/**
 * Each trainer class's Emerald sprite: Emerald's own for its classes (the people its trainers of each class are drawn as),
 * and the nearest for the others: Super Nerds the maniac, Bikers the cycling triathlete, Jugglers and Tamers the man,
 * Rockers, Guitarists, Kindlers and Bird Keepers the man in the cap (as Emerald draws them), Gamblers the old man, Psychics
 * the psychic, Burglars the maniac, Team Rocket's grunts Team Magma's.
 */
const RSE_CLASS_SPRITES: Record<string, string> = {
  Youngster: 'youngster',
  Lass: 'lass',
  'Bug Catcher': 'bug_catcher',
  Hiker: 'hiker',
  Picnicker: 'picnicker',
  Camper: 'camper',
  'Super Nerd': 'maniac',
  Scientist: 'scientist',
  Swimmer: 'swimmer_m',
  Fisherman: 'fisherman',
  Beauty: 'beauty',
  Gentleman: 'gentleman',
  Biker: 'cyclist_m',
  Triathlete: 'cyclist_m',
  Juggler: 'man_3',
  Rocker: 'man_5',
  Gambler: 'old_man',
  Sailor: 'sailor',
  Psychic: 'psychic_m',
  'Black Belt': 'black_belt',
  'Bird Keeper': 'man_5',
  Burglar: 'maniac',
  'Gym Guide': 'man_2',
  'Rocket Grunt': 'magma_grunt_m',
  Tamer: 'man_1',
  Channeler: 'hex_maniac',
  Engineer: 'man_4',
  'Battle Girl': 'girl_3',
  Guitarist: 'man_5',
  'Bug Maniac': 'maniac',
  Kindler: 'man_5',
  'Hex Maniac': 'hex_maniac',
  Lady: 'woman_2',
  Pokéfan: 'pokefan_f',
  Medium: 'hex_maniac',
};

/** The Hoenn gyms' trainers (hoenn-bosses.ts) Emerald draws otherwise than their class (pret's gym maps; tools/routes/emerald/hoenn_maps.py prints them). */
const RSE_GYM_SPRITES: Record<string, string> = {
  'Cooltrainer Alexia': 'woman_5',
  'Cooltrainer Jody': 'woman_5',
  'Psychic Maura': 'lass',
  'Psychic Samantha': 'lass',
  'Psychic Hannah': 'lass',
  'Psychic Macey': 'lass',
};

/**
 * Each trainer class's Diamond and Pearl sprite (by its texture's name): Diamond's own for its classes (the sprite its
 * trainers of each class have in its map events), and the nearest for the others: Super Nerds and Scientists the
 * assistant, Jugglers the clown, Rockers, Guitarists and Kindlers the man in the cap (Diamond's Guitarists), Gamblers the
 * middle-aged man, Psychics, Channelers, Hex Maniacs and Mediums the mystic, Burglars the roughneck, Team Rocket's grunts
 * Team Galactic's, Bird Keepers the woman (Diamond's), Gym Guides the man in sunglasses.
 */
const DP_CLASS_SPRITES: Record<string, string> = {
  Youngster: 'boy2',
  Lass: 'girl1',
  'Bug Catcher': 'boy3',
  'Bug Maniac': 'boy3',
  Hiker: 'mount',
  Picnicker: 'picnicgirl',
  Camper: 'campboy',
  'Super Nerd': 'assistantm',
  Scientist: 'assistantm',
  Swimmer: 'swimmerm',
  Fisherman: 'fishing',
  Beauty: 'woman2',
  Gentleman: 'gentleman',
  Biker: 'cyclem',
  Triathlete: 'cyclem',
  Juggler: 'clown',
  Rocker: 'man2',
  Guitarist: 'man2',
  Kindler: 'man2',
  Gambler: 'middleman1',
  Sailor: 'seaman',
  Psychic: 'mystery',
  Channeler: 'mystery',
  'Hex Maniac': 'mystery',
  Medium: 'mystery',
  'Black Belt': 'fighter',
  'Battle Girl': 'girl2',
  'Bird Keeper': 'woman3',
  Burglar: 'badman',
  'Gym Guide': 'sunglasses',
  'Rocket Grunt': 'gingam',
  Tamer: 'man1',
  Engineer: 'workman',
  Worker: 'workman',
  Lady: 'gorggeousw',
  Pokéfan: 'middleman1',
  Skier: 'skierm',
  Boarder: 'skierm',
  'Aroma Lady': 'woman1',
  'Poké Kid': 'pikachu',
};

/**
 * The Sinnoh gyms' trainers (sinnoh-bosses.ts) Diamond draws otherwise than their class gives (its gym maps): the women
 * among its Ace Trainers, Tubers and School Kids, and Snowpoint's Ace Trainers in their snow gear.
 */
const DP_GYM_SPRITES: Record<string, string> = {
  'Ace Trainer Catherine': 'woman3',
  'Ace Trainer Breanna': 'woman3',
  'Ace Trainer Destiny': 'woman3',
  'Ace Trainer Anton': 'man5',
  'Ace Trainer Isaiah': 'man5',
  'Ace Trainer Sergio': 'man5',
  'Ace Trainer Savannah': 'woman5',
  'Ace Trainer Alicia': 'woman5',
  'Ace Trainer Brenna': 'woman5',
  'Tuber Jacky': 'beachboy',
  'Tuber Caitlyn': 'beachgirl',
  'School Kid Chance': 'boy1',
  'School Kid Forrest': 'boy1',
  'School Kid Mackenzie': 'girl3',
  'School Kid Tiera': 'girl3',
};

/**
 * The classes of the run's trainer lists Black has no trainers of, as the nearest class it has (BW_CLASS_SPRITES'); any
 * other class not in Black is a Youngster or, for a woman, a Lass.
 */
const BW_CLASS_STAND_INS: Record<string, string> = {
  Cooltrainer: 'Ace Trainer',
  'Jr. Trainer': 'School Kid',
  'Bug Catcher': 'Youngster',
  Camper: 'Backpacker',
  Picnicker: 'Backpacker',
  Beauty: 'Socialite',
  'Super Nerd': 'Scientist',
  Rocker: 'Roughneck',
  Guitarist: 'Roughneck',
  Psychic: 'Doctor',
  'Rocket Grunt': 'Team Plasma',
  'Bird Keeper': 'Pilot',
  Triathlete: 'Cyclist',
  Sailor: 'Fisherman',
  Engineer: 'Worker',
  'Gym Guide': 'Gentleman',
};

/** Black's sprite for a trainer: their own (a Unova Gym Trainer's), else their class's (a woman's where Black has one). */
function bwTrainerSprite(trainer: string, trainerClass: string, woman: boolean): string {
  const own = BW_TRAINER_SPRITES[trainer];
  if (own) return `bw/${own}`;
  const cls = BW_CLASS_SPRITES[trainerClass] ?? BW_CLASS_SPRITES[BW_CLASS_STAND_INS[trainerClass] ?? ''];
  const sprite = cls ? (woman ? (cls.f ?? cls.m) : (cls.m ?? cls.f)) : woman ? 'lass' : 'youngster';
  return `bw/${sprite}`;
}

/** Black's sprites for the non-battle encounters' people (encounterSprite's names). */
const BW_ENCOUNTERS: Record<string, string> = { clerk: 'clerk', nurse: 'nurse', rich_boy: 'rich_boy', woman_1: 'lady', woman_2: 'parasol_lady', old_man_1: 'veteran', rocket_m: 'team_plasma', fat_man: 'backpacker', item_ball: 'item_ball' };

/** Diamond and Pearl's sprites for the non-battle encounters' people (encounterSprite's names). */
const DP_ENCOUNTERS: Record<string, string> = { clerk: 'shopm1', nurse: 'pcwoman1', rich_boy: 'gorggeousm', woman_1: 'woman1', woman_2: 'woman2', old_man_1: 'oldman1', rocket_m: 'gingam', fat_man: 'bigman', item_ball: 'monstarball' };

/**
 * The overworld sprite for a trainer met on the map (or at a gym), by their name; the boy for any other. Kanto's Gym
 * Trainers' own sprites (GYM_SPRITES) are FireRed's, on its maps; Hoenn's (RSE_GYM_SPRITES) Emerald's.
 */
export function trainerSprite(trainer: string, set: SpriteSet = 'frlg'): string {
  if (set === 'frlg' && GYM_SPRITES[trainer]) return GYM_SPRITES[trainer];
  if (set === 'rse' && RSE_GYM_SPRITES[trainer]) return `rse/${RSE_GYM_SPRITES[trainer]}`;
  if (set === 'dp' && DP_GYM_SPRITES[trainer]) return `dp/${DP_GYM_SPRITES[trainer]}`;
  const words = trainer.split(' ');
  const name = words.at(-1)!;
  const trainerClass = words.slice(0, -1).join(' ');
  if (set === 'bw') return bwTrainerSprite(trainer, trainerClass, WOMEN.has(name));
  if (set === 'dp') {
    const woman = WOMEN.has(name);
    if (trainerClass === 'Cooltrainer' || trainerClass === 'Ace Trainer') return `dp/${woman ? 'woman3' : 'man3'}`;
    if (trainerClass === 'Jr. Trainer') return `dp/${name === 'Ami' ? 'picnicgirl' : 'campboy'}`;
    if (trainerClass === 'Swimmer' && woman) return 'dp/swimmerw';
    if ((trainerClass === 'Triathlete' || trainerClass === 'Biker') && woman) return 'dp/cyclew';
    if (trainerClass === 'Rocket Grunt' && woman) return 'dp/gingaw';
    if ((trainerClass === 'Skier' || trainerClass === 'Boarder') && woman) return 'dp/skierw';
    if (trainerClass === 'Pokéfan' && woman) return 'dp/middlewoman1';
    return `dp/${DP_CLASS_SPRITES[trainerClass] ?? 'boy1'}`;
  }
  const pickRse = (): string => {
    if (trainerClass === 'Cooltrainer' || trainerClass === 'Ace Trainer') return WOMEN.has(name) ? 'woman_5' : 'man_3';
    if (trainerClass === 'Jr. Trainer') return name === 'Ami' ? 'picnicker' : 'camper';
    if (trainerClass === 'Swimmer' && WOMEN.has(name)) return 'swimmer_f';
    if ((trainerClass === 'Triathlete' || trainerClass === 'Biker') && WOMEN.has(name)) return 'cyclist_f';
    if (trainerClass === 'Rocket Grunt' && WOMEN.has(name)) return 'magma_grunt_f';
    return RSE_CLASS_SPRITES[trainerClass] ?? 'boy_1';
  };
  if (set === 'rse') return `rse/${pickRse()}`;
  const pick = (): string => {
    if (trainerClass === 'Cooltrainer' || trainerClass === 'Ace Trainer') return WOMEN.has(name) ? 'cooltrainer_f' : 'cooltrainer_m';
    if (trainerClass === 'Jr. Trainer') return name === 'Ami' ? 'picnicker' : 'camper';
    if (trainerClass === 'Swimmer' && WOMEN.has(name)) return set === 'hgss' ? 'swimmer_f' : 'swimmer_f_land';
    if (trainerClass === 'Rocket Grunt' && WOMEN.has(name)) return 'rocket_f';
    if (set === 'hgss' && HGSS_CLASS_SPRITES[trainerClass]) return HGSS_CLASS_SPRITES[trainerClass]!;
    return CLASS_SPRITES[trainerClass] ?? 'boy';
  };
  return set === 'hgss' ? `hgss/${pick()}` : pick();
}

/**
 * The sprite for a non-battle encounter, on the map: the shop's clerk, Nurse Joy, the collector giving a card, the trader,
 * and for a Mystery an item ball until it's revealed (then whoever its event is about: the festival-goer of a Type Frenzy,
 * the gambler, the Team Rocket dealer, the Fan Club chairman, or the ₱ lying on the ground).
 */
export function encounterSprite(kind: string, event?: string, set: SpriteSet = 'frlg'): string | null {
  const name = (() => {
    switch (kind) {
      case 'shop':
        return 'clerk';
      case 'center':
        return 'nurse';
      case 'gift':
        return 'rich_boy';
      case 'trade':
        return 'woman_1';
      case 'event':
        return ({ typeFrenzy: 'woman_2', gamble: 'old_man_1', bargain: 'rocket_m', donation: 'fat_man' } as Record<string, string>)[event ?? ''] ?? 'item_ball';
      default:
        return null;
    }
  })();
  if (name && set === 'dp') return `dp/${DP_ENCOUNTERS[name] ?? 'boy1'}`;
  if (name && set === 'bw') return `bw/${BW_ENCOUNTERS[name] ?? 'youngster'}`;
  // HGSS has a sprite of each of these names; Emerald too, but for the old man and Team Rocket's dealer (Team Magma's).
  if (name && set === 'rse') return `rse/${({ old_man_1: 'old_man', rocket_m: 'magma_grunt_m' } as Record<string, string>)[name] ?? name}`;
  return name && set === 'hgss' ? `hgss/${name}` : name;
}
