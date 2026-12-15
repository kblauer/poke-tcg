// X's 3D characters for the Kalos runs' live 3D maps (apps/web/public/routes/xy/chars/<member>/, a member of X's field
// characters' archive): the player's, each Kalos boss's, each run trainer class's (a man's `m` and a woman's `f`) and each
// non-battle encounter's NPC's (by its Black sprite's name). Written by tools/routes/xy/kalos_chars.py: do not edit by hand.

export const KALOS_PLAYER_MODELS = { male: 2, female: 148 };

export const KALOS_BOSS_MODELS: Record<string, number> = { viola: 15, grant: 16, korrina: 17, ramos: 18, clemont: 19, valerie: 20, olympia: 21, wulfric: 22, malva: 12, siebold: 14, wikstrom: 11, drasna: 13, diantha: 10 };

export const KALOS_CLASS_MODELS: Record<string, { m?: number; f?: number }> = {
  Youngster: { m: 67 },
  Lass: { f: 71 },
  'Bug Catcher': { m: 42 },
  Hiker: { m: 112 },
  Picnicker: { f: 93 },
  Camper: { m: 53 },
  'Super Nerd': { m: 95 },
  Swimmer: { m: 81, f: 82 },
  Fisherman: { m: 77 },
  Beauty: { f: 56 },
  Gentleman: { m: 72 },
  Biker: { m: 57 },
  Juggler: { m: 89 },
  Cooltrainer: { m: 90, f: 79 },
  Rocker: { m: 57, f: 58 },
  Gambler: { m: 119 },
  Sailor: { m: 77 },
  Psychic: { m: 88 },
  'Black Belt': { m: 113 },
  'Bird Keeper': { m: 92, f: 93 },
  'Jr. Trainer': { m: 48, f: 44 },
  'Gym Guide': { m: 61 },
  Burglar: { m: 26, f: 27 },
  Scientist: { m: 95, f: 96 },
  'Battle Girl': { f: 74 },
};

/** Any class not above. */
export const KALOS_FALLBACK_MODELS = { m: 90, f: 79 };

export const KALOS_ENCOUNTER_MODELS: Record<string, number> = { clerk: 60, nurse: 59, rich_boy: 139, lady: 47, parasol_lady: 104, veteran: 55, team_plasma: 26, backpacker: 68 };
