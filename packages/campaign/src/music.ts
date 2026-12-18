// The music player's auto play: which song suits what the player is doing in a run (or a Training battle), by the run's
// region and the soundtrack chosen (the original games' or their remakes'). Songs are named by their album and title in
// apps/web/public/music/tracks.json (a test checks every one is there). Which song each map plays is the games' own
// choice, read from the pret decompilations' map data (pokered, pokefirered, pokecrystal, pokeheartgold, pokeemerald):
// Emerald's maps play Ruby & Sapphire's songs, and Omega Ruby & Alpha Sapphire keeps their places; X, with no
// decompilation, from its zone headers (KALOS_X).

import { battlesFought, isBattleKind, type BattleKind, type EncounterKind } from './run.js';
import { routeAt, RUN_TYPE_IDS, runBosses, runTypeInfo } from './run-type-info.js';
import { runType, type RunType } from './run-types.js';
import { travelAt } from './routes.js';

export { pickSong } from './pick-song.js';

export type Soundtrack = 'original' | 'remastered';
export const SOUNDTRACKS: Soundtrack[] = ['original', 'remastered'];

/** A song of the music player's list, by its album (`game`) and title. */
export interface Song {
  game: string;
  title: string;
}

/**
 * What auto play plays: one of `songs` (a battle's themes, picked at random once a battle by `seed`), looped. `key` changes
 * whenever the music should, so the player only switches songs when it does.
 */
export interface MusicCue {
  key: string;
  songs: Song[];
  seed: string;
  /**
   * Starts the music if it isn't playing (the Berry Blender's: its music is part of the game), and stops it again when
   * the cue ends; other cues only switch the song of music already playing.
   */
  start?: boolean;
  /** Starts the song from its beginning (a battle's), never where it was last left. */
  fromStart?: boolean;
  /** Switches to the song at once, without fading the one playing out or this one in (a battle's). */
  cut?: boolean;
  /**
   * Plays the song once instead of looping it, then shuffles the album's (`game`) other music, its battle music left out
   * (a beaten run's victory theme). Once a session for the same key.
   */
  then?: { shuffle: string };
}

/** A region's music in one soundtrack (titles of its album, `game`). */
interface RegionMusic {
  game: string;
  /** Each route map's song, by the map's name (`Route.name`). */
  routes: Record<string, string>;
  /** Each gym run's town theme, by run type id: played over the last steps before the gym. */
  towns: Record<string, string>;
  bike: string;
  surf: string;
  gym: string;
  /** In the Elite Four's and the Champion's rooms. */
  league: string;
  center: string;
  /** The jingle as Nurse Joy heals the party; `healedGame`: another album's, where this one's isn't in the list. */
  healed: string;
  healedGame?: string;
  /** Trainers' battles (Gym Trainers' and Ace Trainers' too): the trainer, wild Pokémon and rival themes, one at random. */
  trainer: string[];
  gymLeader: string;
  eliteFour: string;
  champion: string;
  /** Once a run is beaten, before the album's music is shuffled. */
  victory: string;
}

// Kanto: Route 1's theme on Route 2, Route 3's on Routes 4–20 (the bike and surfing have their own), Pewter's in Saffron,
// Cerulean's in Fuchsia (FireRed's album calls it Fuchsia City); the League's rooms play the Indigo Plateau theme (both
// albums' Victory Road). Viridian's run (the Power Plant, then Giovanni's town) plays Rocket Hideout (the user's). Gen 1 has
// no rival battle theme but the Champion's, and its Elite Four fight to the Gym Leader theme. Red's victory jingles are all
// under a minute (not in the list), so its beaten runs play the Hall of Fame.
const KANTO_RED: RegionMusic = {
  game: 'Red, Green, Blue & Yellow',
  routes: { 'Route 2': 'Route 1', 'Route 4': 'Route 3', 'Route 5': 'Route 3', 'Route 6': 'Route 3', 'Route 8': 'Route 3', 'Route 17': 'Route 3', 'Route 20': 'Route 3', 'Power Plant': 'Rocket Hideout', ...floors('Pokémon Tower') },
  towns: { pewter: 'Viridian City', cerulean: 'Cerulean City', vermilion: 'Vermilion City', celadon: 'Celadon City', saffron: 'Viridian City', fuchsia: 'Cerulean City', cinnabar: 'Cinnabar Island', viridian: 'Rocket Hideout' },
  bike: 'Bicycle',
  surf: 'Surf',
  gym: 'Pokémon Gym',
  league: 'Victory Road',
  center: 'Pokémon Center',
  healed: 'Pokémon Healed',
  trainer: ['Battle! (Trainer Battle)', 'Battle! (Wild Pokémon)'],
  gymLeader: 'Battle! (Gym Leader)',
  eliteFour: 'Battle! (Gym Leader)',
  champion: 'Final Battle! (Rival)',
  victory: 'Hall of Fame',
};

const KANTO_FIRERED: RegionMusic = {
  game: 'FireRed & LeafGreen',
  routes: mapValues(KANTO_RED.routes, (t) => (t === 'Route 1' ? 'Road to Viridian City: Leaving Pallet Town' : t === 'Route 3' ? 'Road to Cerulean City: Leaving Mt. Moon' : t)),
  towns: { pewter: 'Pewter City', cerulean: 'Fuchsia City', vermilion: 'Vermilion City', celadon: 'Celadon City', saffron: 'Pewter City', fuchsia: 'Fuchsia City', cinnabar: 'Cinnabar Island', viridian: 'Rocket Hideout' },
  bike: 'Cycling',
  surf: 'Surfing',
  gym: 'Pokémon Gym',
  league: 'Victory Road',
  center: 'Pokémon Center',
  healed: 'Pokémon Healed',
  trainer: ['Battle! (Trainer)', 'Battle! (Wild Pokémon)'],
  gymLeader: 'Battle! (Gym Leader)',
  eliteFour: 'Battle! (Gym Leader)',
  champion: 'Final Battle! (Rival)',
  victory: 'Victory! (Gym Leader)',
};

// Johto: Route 30's theme on Routes 30 and 32, Route 34's (the albums' name for Route 36's) on 34, 35, 40 and 45, Route 42's
// (Lake of Rage's) on 42 and 44; Olivine plays Violet's theme, Mahogany Cherrygrove's, Blackthorn Azalea's, and Cianwood
// Ecruteak's (HeartGold & SoulSilver gave it its own). Its Elite Four fight to the Gym Leader theme too.
const JOHTO_ROUTES = { 'Route 30': 'Route 30', 'Route 32': 'Route 30', 'Route 34': 'Route 34', 'Route 35': 'Route 34', 'Route 40': 'Route 34', 'Route 45': 'Route 34', 'Route 42': 'Route 42', 'Route 42 (upper)': 'Route 42', 'Route 44': 'Route 42', 'Route 44 (upper)': 'Route 42' };
const JOHTO_TOWNS = { violet: 'Violet City', azalea: 'Azalea Town', goldenrod: 'Goldenrod City', ecruteak: 'Ecruteak City', cianwood: 'Ecruteak City', olivine: 'Violet City', mahogany: 'Cherrygrove City', blackthorn: 'Azalea Town' };

const JOHTO_GOLD: RegionMusic = {
  game: 'Gold, Silver & Crystal',
  routes: JOHTO_ROUTES,
  towns: JOHTO_TOWNS,
  bike: 'Bicycle',
  surf: 'Surf',
  gym: 'Pokémon Gym',
  league: 'Pokémon League',
  center: 'Pokémon Center',
  healed: 'Pokémon Healed',
  trainer: ['Battle! (Trainer Battle - Johto)', 'Battle! (Wild Pokémon - Johto - Day)', 'Battle! (Wild Pokémon - Johto - Night)', 'Battle! (Rival)'],
  gymLeader: 'Battle! (Gym Leader - Johto)',
  eliteFour: 'Battle! (Gym Leader - Johto)',
  champion: 'Battle! (Champion)',
  victory: 'Victory! (Gym Leader)',
};

const JOHTO_HEARTGOLD: RegionMusic = {
  game: 'HeartGold & SoulSilver',
  routes: JOHTO_ROUTES,
  towns: { ...JOHTO_TOWNS, cianwood: 'Cianwood City' },
  bike: 'Bicycle',
  surf: 'Surf',
  gym: 'Pokémon Gym',
  league: 'The Pokémon League',
  center: 'Pokémon Center',
  healed: 'Pokémon Healed',
  trainer: ['Battle! (Trainer—Johto Version)', 'Battle! (Wild Pokémon—Johto Version)', 'Battle! (Rival)'],
  gymLeader: 'Battle! (Gym Leader—Johto Version)',
  eliteFour: 'Battle! (Gym Leader—Johto Version)',
  champion: 'Battle! (Champion)',
  victory: 'Victory! (Gym Leader)',
};

// Hoenn (Emerald's maps): Petalburg Woods' theme in Jagged Pass too, Route 101's on Route 102, Route 104's and Route 120's
// on Routes 106 and 124 (surfed: the Surf theme), Rustboro's in Mauville and Mossdeep, Oldale's in Lavaridge; Sootopolis
// City plays its own theme, surfed or not. The Elite Four's and the Champion's rooms play Victory Road.
const HOENN_ROUTES = { 'Route 106': 'Route 104', 'Route 110': 'Route 110', 'Route 102': 'Route 101', 'Route 119': 'Route 119', 'Route 124': 'Route 120', 'Sootopolis City': 'Sootopolis City' };
const HOENN_TOWNS = { rustboro: 'Rustboro City', dewford: 'Dewford Town', mauville: 'Rustboro City', lavaridge: 'Oldale Town', petalburg: 'Petalburg City', fortree: 'Fortree City', mossdeep: 'Rustboro City', sootopolis: 'Sootopolis City' };

const HOENN_RUBY: RegionMusic = {
  game: 'Ruby & Sapphire',
  routes: { ...HOENN_ROUTES, 'Petalburg Woods': 'Petalburg Forest', 'Jagged Pass': 'Petalburg Forest' },
  towns: HOENN_TOWNS,
  bike: 'Cycling',
  surf: 'Surf',
  gym: 'Pokémon Gym',
  league: 'Victory Road',
  center: 'Pokémon Center',
  healed: 'Pokémon Healed',
  trainer: ['Battle! (Trainer Battle)', 'Battle! (Wild Pokémon)', 'Battle! (Brendan-May)'],
  gymLeader: 'Battle! (Gym Leader)',
  eliteFour: 'Battle! (Elite Four)',
  champion: 'Battle! (Steven)',
  victory: 'Victory! (Gym Leader)',
};

const HOENN_OMEGA_RUBY: RegionMusic = {
  ...HOENN_RUBY,
  game: 'Omega Ruby & Alpha Sapphire',
  routes: { ...HOENN_ROUTES, 'Petalburg Woods': 'Petalburg Woods', 'Jagged Pass': 'Petalburg Woods' },
  trainer: ['Battle! (Trainer Battle)', 'Battle! (Wild Pokémon)', 'Battle! (Brendan - May)'],
  victory: 'Victory! (Gym Leader - Elite Four)',
};

// Sinnoh (Diamond and Pearl's maps), each map's and town's song from pokediamond's map headers (map_header.c's music,
// named by the album's map that shares it): Route 209's theme on Routes 212 and 222, Route 210's on Route 215, Route 216's
// on Route 217 and Acuity Lakefront, Valor Lakefront's on Route 213 and Hotel Grand Lake's grounds (both maps'), Oreburgh Mine's in Iron Island, Solaceon Town's in
// Pastoria City; the Elite Four's and the Champion's rooms play the Pokémon League's. The album is the only Sinnoh one in
// the list (no remake's), so both soundtracks play it, and its healing jingle isn't in it: HeartGold and SoulSilver's.
const SINNOH_DIAMOND: RegionMusic = {
  game: 'Diamond, Pearl & Platinum',
  routes: {
    'Route 203': 'Route 203 (Day)',
    'Oreburgh Gate': 'Oreburgh Gate',
    'Eterna Forest': 'Eterna Forest',
    'Route 205': 'Route 205 (Day)',
    'Route 215': 'Route 210 (Day)',
    'Valor Lakefront': 'Valor Lakefront (Day)',
    'Route 213': 'Valor Lakefront (Day)',
    'Route 212': 'Route 209 (Day)',
    'Iron Island B1F': 'Oreburgh Mine',
    'Iron Island B2F': 'Oreburgh Mine',
    'Iron Island B3F': 'Oreburgh Mine',
    'Route 217': 'Route 216 (Day)',
    'Acuity Lakefront': 'Route 216 (Day)',
    'Hotel Grand Lake': 'Valor Lakefront (Day)',
    'Route 222': 'Route 209 (Day)',
  },
  towns: {
    oreburgh: 'Oreburgh City (Day)',
    eterna: 'Eterna City (Day)',
    veilstone: 'Veilstone City (Day)',
    pastoria: 'Solaceon Town (Day)',
    hearthome: 'Hearthome City (Day)',
    canalave: 'Canalave City (Day)',
    snowpoint: 'Snowpoint City (Day)',
    sunyshore: 'Sunyshore City (Day)',
  },
  bike: 'Bicycle',
  surf: 'Surf',
  gym: 'Pokémon Gym',
  league: 'Pokémon League (Day)',
  center: 'Pokémon Center (Day)',
  healed: 'Pokémon Healed',
  healedGame: 'HeartGold & SoulSilver',
  trainer: ['Battle! (Trainer Battle)', 'Battle! (Wild Pokémon)', 'Battle! (Rival)'],
  gymLeader: 'Battle! (Gym Leader)',
  eliteFour: 'Battle! (Elite Four)',
  champion: 'Battle! (Champion)',
  victory: 'Victory! (Gym Leader)',
};

// Unova (Black and White, issue #231): each map's song its zone header's for the run's season, named by Black's sound
// archive (tools/routes/bw/bw_data.py, sdat.py's symbols): SEQ_BGM_R_A Route 1's theme, R_B Route 2's (Routes 2 and 3, in
// spring), R_C Route 4's (Routes 4 and 5: their summer version isn't in the list, so its spring one), R_D Route 6's (Route
// 6 in summer, Routes 7 to 9 in autumn), D_01 Dreamyard's (Pinwheel Forest's too), D_02 Chargestone Cave's (Wellspring Cave's
// too), D_03 Cold Storage's (Twist Mountain's too). The album's titles are the Japanese places' (Sanyou City is Striaton's
// theme, Hiun City Castelia's, Souryuu City (Black) Opelucid's in Black). The only Unova album in the list (Black 2 and
// White 2's is later), so both soundtracks play it; its healing jingle isn't in it: HeartGold and SoulSilver's.
const UNOVA_BLACK: RegionMusic = {
  game: 'Black & White',
  routes: {
    'Route 1': 'Route 1',
    'Route 2': 'Route 2 (Spring~Summer)',
    'Route 3': 'Route 2 (Spring~Summer)',
    'Wellspring Cave': 'Electric Rock Cave',
    'Pinwheel Forest': 'Abandoned Lot of Dreams',
    'Route 4': 'Route 4 (Spring)',
    'Route 5': 'Route 4 (Spring)',
    'Cold Storage': 'Freezer Containers',
    'Route 6': 'Route 6 (Spring~Summer)',
    'Chargestone Cave': 'Electric Rock Cave',
    'Route 7': 'Route 6 (Autumn~Winter)',
    'Twist Mountain': 'Freezer Containers',
    'Route 8': 'Route 6 (Autumn~Winter)',
    'Route 9': 'Route 6 (Autumn~Winter)',
  },
  towns: {
    striaton: 'Sanyou City',
    nacrene: 'Shippou City',
    castelia: 'Hiun City',
    nimbasa: 'Raimon City',
    driftveil: 'Hodomoe City',
    mistralton: 'Fukiyose City',
    icirrus: 'Sekka City',
    opelucid: 'Souryuu City (Black)',
  },
  bike: 'Bicycle',
  surf: 'Surf',
  gym: 'Gym',
  league: 'Pokemon League',
  center: 'Pokemon Center',
  healed: 'Pokémon Healed',
  healedGame: 'HeartGold & SoulSilver',
  trainer: ['Battle! Trainer', 'Battle! Wild Pokemon', 'Battle! Cheren · Belle'],
  gymLeader: 'Battle! Gym Leader',
  eliteFour: 'Battle! Elite Four',
  champion: 'Battle! Champion',
  victory: 'Victory Against Gym Leader!',
};

// Kalos (X and Y, issue #305): each map's song its zone header's first song id (tools/routes/xy/xy_data.py's `zone`,
// `music`), named by the album's track for the places that share the id: 0x0D (Routes 4 to 7 and 22) the Route 4 theme,
// 0x3A (Routes 8 to 13 and Azure Bay) Route 8's, 0x3B (Routes 15 to 17 and Frost Cavern's mouth) Route 15's, 0x3D
// (Glittering, Connecting and Terminus Caves, the Lost Hotel and Route 14) Glittering Cave's, Santalune Forest's (0x0E) its
// own. 0x3E (Route 20, Reflection Cave and Frost Cavern inside) names no track of the album: it plays Santalune Forest's,
// as Bulbapedia has Reflection Cave's (mine to check with the user). Each gym's city its own theme, every gym zone 0x11
// (Pokémon Gym), every town's Pokémon Center 0x10, the Elite Four's and Diantha's chambers 0x86, the Pokémon League's.
// The rival theme is X and Y's friends' (Battle! (Friend)). The only Kalos album in the list, so both soundtracks play it.
const KALOS_X: RegionMusic = {
  game: 'X & Y',
  routes: {
    'Santalune Forest': 'Santalune Forest',
    'Route 7': 'Route 4',
    'Route 10': 'Route 8',
    'Route 11': 'Route 8',
    'Route 12': 'Route 8',
    'Route 13': 'Route 8',
    'Route 14': 'Glittering Cave',
    'Frost Cavern': 'Santalune Forest',
    'Route 17': 'Route 15',
    'Route 20': 'Santalune Forest',
  },
  towns: {
    santalune: 'Santalune City',
    cyllage: 'Cyllage City',
    shalour: 'Shalour City',
    coumarine: 'Coumarine City',
    lumiose: 'Lumiose City',
    laverre: 'Laverre City',
    anistar: 'Anistar City',
    snowbelle: 'Snowbelle City',
  },
  bike: 'Bicycle',
  surf: 'Surf',
  gym: 'Pokémon Gym',
  league: 'The Pokémon League',
  center: 'Pokémon Center',
  healed: 'Pokémon Healed',
  trainer: ['Battle! (Trainer Battle)', 'Battle! (Wild Pokémon)', 'Battle! (Friend)'],
  gymLeader: 'Battle! (Gym Leader)',
  eliteFour: 'Battle! (Elite Four)',
  champion: 'Battle! (Champion)',
  victory: 'Victory! (Gym Leader)',
};

/** Each generation's region's music, by soundtrack. */
export const REGION_MUSIC: Record<number, Record<Soundtrack, RegionMusic>> = {
  1: { original: KANTO_RED, remastered: KANTO_FIRERED },
  2: { original: JOHTO_GOLD, remastered: JOHTO_HEARTGOLD },
  3: { original: HOENN_RUBY, remastered: HOENN_OMEGA_RUBY },
  4: { original: SINNOH_DIAMOND, remastered: SINNOH_DIAMOND },
  5: { original: UNOVA_BLACK, remastered: UNOVA_BLACK },
  6: { original: KALOS_X, remastered: KALOS_X },
};

function floors(name: string): Record<string, string> {
  return Object.fromEntries([1, 2, 3, 4, 5].map((f) => [`${name} ${f}F`, name]));
}

function mapValues(record: Record<string, string>, f: (value: string) => string): Record<string, string> {
  return Object.fromEntries(Object.entries(record).map(([k, v]) => [k, f(v)]));
}

/** A generation's region's music, or past the last generation with its own the last one's. */
const LAST_MUSIC = Math.max(...Object.keys(REGION_MUSIC).map(Number));
const regionMusic = (gen: number, soundtrack: Soundtrack): RegionMusic => (REGION_MUSIC[Math.min(gen, LAST_MUSIC)] ?? REGION_MUSIC[1]!)[soundtrack];
const song = (music: RegionMusic, title: string): Song => ({ game: music.game, title });

/** How many steps before the gym the town theme takes over from the route's. */
export const TOWN_STEPS = 3;

/** What the music needs of a run: its view (or state) is enough. */
export interface RunMusicView {
  type: string;
  position: number;
  phase: string;
  steps: { options: { kind: EncounterKind }[] }[];
  encounter: { kind: string; gameId?: string } | null;
  battlesFought?: number;
  log: string[];
}

/** The battle just chosen on the map (its option), or the Ace Trainer just accepted (null), before its game is set up. */
export interface SpottedBattle {
  option: number | null;
}

/**
 * The song for the run as it stands: a battle's theme from the moment it's chosen (`spotted`) and through its game (a
 * trainer's at random, a gym leader's, the Elite Four's, the Champion's; the same one throughout, by the run's id and its
 * count of battles fought), the Pokémon Center's in a center (its encounter, or the Gym Challenge's center), the
 * gym's inside a gym, the League's in the Elite Four's and Champion's rooms, the town's over the last TOWN_STEPS steps
 * before a gym, and otherwise the route's (the bike's or Surf's on a route ridden or surfed).
 */
export const runMusic = (view: RunMusicView, soundtrack: Soundtrack, runId = '', spotted: SpottedBattle | null = null): MusicCue =>
  runMusicOn(runType(view.type), view, soundtrack, runId, spotted);

/** runMusic with the run's maps given (the site's, loaded with loadRunMaps: run-type-info.ts), not read from RUN_TYPES. */
export function runMusicOn(maps: Pick<RunType, 'routes'>, view: RunMusicView, soundtrack: Soundtrack, runId = '', spotted: SpottedBattle | null = null): MusicCue {
  const type = runTypeInfo(view.type);
  const music = regionMusic(type.generation, soundtrack);
  const encounter = view.encounter;
  const position = Math.min(view.position, view.steps.length - 1);
  const chosen = spotted && (spotted.option === null ? encounter?.kind : view.steps[position]?.options[spotted.option]?.kind);
  const battle = encounter?.gameId && isBattleKind(encounter.kind) ? encounter.kind : chosen && isBattleKind(chosen) ? chosen : null;
  if (battle) return battleMusic(type.generation, soundtrack, battle, `${runId}:${battlesFought(view)}`);
  const cue = (key: string, title: string): MusicCue => ({ key: `${music.game}:${key}`, songs: [song(music, title)], seed: key });
  if (encounter?.kind === 'center') return cue('center', music.center);
  const kinds = view.steps[position]?.options.map((o) => o.kind) ?? [];
  if (kinds.includes('gymTrainer') || kinds.includes('gymLeader')) return cue('gym', music.gym);
  if (kinds.includes('eliteFour') || kinds.includes('champion')) return cue('league', music.league);
  if (kinds.length === 1 && kinds[0] === 'center') return cue('center', music.center);
  const gymAt = view.steps.findIndex((s) => s.options.some((o) => o.kind === 'gymTrainer' || o.kind === 'gymLeader'));
  const town = music.towns[type.id];
  if (town && gymAt >= 0 && gymAt - position <= TOWN_STEPS) return cue(`town:${type.id}`, town);
  // The step's route map (as RouteView shows it: each map's spots in turn), or the last one past them all (the gym's steps).
  const at = routeAt(maps, position);
  const route = at?.route ?? maps.routes?.at(-1) ?? null;
  // How the player gets along at the step's spot (on foot before a route's travel begins: travelAt).
  const travel = at ? travelAt(at.route, at.route.spots[at.index]!) : route?.travel;
  if (travel === 'bike') return cue('bike', music.bike);
  // Sootopolis City is surfed, but keeps its own theme.
  if (route?.travel === 'surf' && route.name !== 'Sootopolis City') return cue('surf', music.surf);
  const title = route && music.routes[route.name];
  return title ? cue(`route:${title}`, title) : cue('town', town ?? music.center);
}

/**
 * A battle's themes: a trainer's (one of them, picked by the battle's `id`), a gym leader's, the Elite Four's or the
 * Champion's; each battle cut straight to, from the song's beginning (the user's).
 */
export function battleMusic(gen: number, soundtrack: Soundtrack, kind: BattleKind, id: string): MusicCue {
  const music = regionMusic(gen, soundtrack);
  const titles = kind === 'gymLeader' || kind === 'eliteFour' || kind === 'champion' ? [music[kind]] : music.trainer;
  return { key: `${music.game}:battle:${id}`, songs: titles.map((t) => song(music, t)), seed: id, fromStart: true, cut: true };
}

/** A beaten run's music: its region's victory theme once, from the start, then the album's other music shuffled. */
export function victoryMusic(typeId: string, soundtrack: Soundtrack, runId: string): MusicCue {
  const music = regionMusic(runTypeInfo(typeId).generation, soundtrack);
  return { key: `${music.game}:victory:${runId}`, songs: [song(music, music.victory)], seed: runId, fromStart: true, then: { shuffle: music.game } };
}

/** The Pokémon Center's healing jingle for a run's region. */
export const healedJingle = (typeId: string, soundtrack: Soundtrack): Song => {
  const music = regionMusic(runTypeInfo(typeId).generation, soundtrack);
  return { game: music.healedGame ?? music.game, title: music.healed };
};

/** Each boss's generation and role, from the run types that have them. */
const BOSS_GENERATIONS = new Map(RUN_TYPE_IDS.flatMap((id) => runBosses(runTypeInfo(id)).map((b) => [b, runTypeInfo(id).generation] as const)));

/**
 * A Training battle's music, from its opponent's label ("Gym Leader Brock", "Elite Four Lorelei", "Champion Blue"): the
 * boss's region and role; a trainer's battle is Kanto's.
 */
export function practiceMusic(opponent: string | null, soundtrack: Soundtrack, gameId: string): MusicCue {
  const label = opponent ?? '';
  const found = [...BOSS_GENERATIONS].find(([b]) => `${b.kind === 'gymLeader' ? 'Gym Leader' : b.title} ${b.name}` === label);
  return found ? battleMusic(found[1], soundtrack, found[0].kind, gameId) : battleMusic(1, soundtrack, 'battle', gameId);
}

/** The Berry Blender's music (the Extras page): Emerald plays the Cycling theme while it spins (MUS_CYCLING), in either soundtrack. */
export function blenderMusic(soundtrack: Soundtrack): MusicCue {
  const music = regionMusic(3, soundtrack);
  return { key: `${music.game}:blender`, songs: [song(music, music.bike)], seed: 'blender', start: true };
}

/**
 * Poffin cooking's music (the Extras page): Platinum plays SEQ_KINOMI1 (the Poffin House's cooking theme, "Poffins") from
 * the berry going in to the end; starting the music, as the blender's does. The same in either soundtrack (there's no
 * remake's in the music player's list).
 */
export function poffinMusic(): MusicCue {
  return { key: 'Diamond, Pearl & Platinum:poffins', songs: [{ game: 'Diamond, Pearl & Platinum', title: 'Poffins' }], seed: 'poffins', start: true };
}

/**
 * The Game Corner's music (the Extras page): Mauville's Game Corner plays MUS_GAME_CORNER (Ruby & Sapphire's "Game
 * Corner") at its counter, tables and machines; the same in either soundtrack (Omega Ruby & Alpha Sapphire has no Game
 * Corner). Only switching music already playing, as a map's does.
 */
export function gameCornerMusic(): MusicCue {
  return { key: 'Ruby & Sapphire:game-corner', songs: [{ game: 'Ruby & Sapphire', title: 'Game Corner' }], seed: 'game-corner' };
}

/**
 * Voltorb Flip's music (the Extras page): HeartGold and SoulSilver's game keeps the Goldenrod Game Corner's song
 * (SEQ_GS_GAME) playing under it; the same in either soundtrack. Started if nothing was playing, as Poffin cooking's.
 */
export function voltorbFlipMusic(): MusicCue {
  return { key: 'HeartGold & SoulSilver:game-corner', songs: [{ game: 'HeartGold & SoulSilver', title: 'Goldenrod Game Corner' }], seed: 'voltorb-flip', start: true };
}

/**
 * Each generation's Battle Tower music (`towerMusic`), by soundtrack: its lobby's and its rooms' (the elevator, corridor and
 * battle room). Gen 2 is Gold, Silver & Crystal's Battle Tower, or HeartGold & SoulSilver's reception desk and Battle Tower
 * (Johto); Gen 3 Emerald's Battle Tower in both (Omega Ruby & Alpha Sapphire has none); Gen 4 Diamond, Pearl & Platinum's
 * Battle Tower in both, its lobby's and rooms' (pokediamond's map headers: SEQ_BF_TOWWER); Gen 5 Black & White's Gear Station
 * in both (its hall's; the train car's own song isn't in the list). Gen 1's would be FireRed's Trainer
 * Tower (MUS_TRAINER_TOWER, its three rooms' music), but it isn't in the music player's list: until it is, Gen 1's floors play
 * Gen 2's, so autoplay always moves off a battle's music when the player is back in the tower (the user's).
 */
const JOHTO_TOWER: Record<Soundtrack, { lobby: Song; rooms: Song }> = {
  original: { lobby: { game: 'Gold, Silver & Crystal', title: 'Battle Tower' }, rooms: { game: 'Gold, Silver & Crystal', title: 'Battle Tower' } },
  remastered: { lobby: { game: 'HeartGold & SoulSilver', title: 'Battle Tower Reception Desk' }, rooms: { game: 'HeartGold & SoulSilver', title: 'Battle Tower (Johto)' } },
};
const TOWER_MUSIC: Record<number, Record<Soundtrack, { lobby: Song; rooms: Song }>> = {
  1: JOHTO_TOWER,
  2: JOHTO_TOWER,
  3: {
    original: { lobby: { game: 'Emerald', title: 'Battle Tower' }, rooms: { game: 'Emerald', title: 'Battle Tower' } },
    remastered: { lobby: { game: 'Emerald', title: 'Battle Tower' }, rooms: { game: 'Emerald', title: 'Battle Tower' } },
  },
  4: {
    original: { lobby: { game: 'Diamond, Pearl & Platinum', title: 'Battle Tower' }, rooms: { game: 'Diamond, Pearl & Platinum', title: 'Battle Tower' } },
    remastered: { lobby: { game: 'Diamond, Pearl & Platinum', title: 'Battle Tower' }, rooms: { game: 'Diamond, Pearl & Platinum', title: 'Battle Tower' } },
  },
  5: {
    original: { lobby: { game: 'Black & White', title: 'Gear Station' }, rooms: { game: 'Black & White', title: 'Gear Station' } },
    remastered: { lobby: { game: 'Black & White', title: 'Gear Station' }, rooms: { game: 'Black & White', title: 'Gear Station' } },
  },
};

/**
 * The Idle Adventure's songs for FireRed's maps (README: Idle Adventure): each map's own song (its map.json's `music`, the
 * game's MUS_ constant) by soundtrack, the Red album's for the original one. Pewter's and Fuchsia's themes are Viridian's
 * and Cerulean's in Red, as the run maps have them. Routes 24 and 25 (MUS_ROUTE24) play the Welcome to the World of
 * Pokémon! theme, as both games do; it and Oak's lab's songs are under a minute, `hidden` in tracks.json (the user's:
 * a song a map needs is added however short). The Safari Zone's (MUS_EVOLUTION, the Evolution theme) isn't in it yet: it
 * plays Route 4's until it's added (areas.test.ts lists it).
 */
export const IDLE_MAP_MUSIC: Record<Soundtrack, Record<string, Song>> = {
  original: Object.fromEntries(
    Object.entries({
      MUS_ROUTE1: 'Route 1', MUS_ROUTE3: 'Route 3', MUS_ROUTE11: 'Route 11', MUS_ROUTE24: 'Route 24 - Welcome to the World of Pokémon!', MUS_OAK_LAB: 'Pokémon Lab', MUS_PALLET: 'Pallet Town', MUS_PEWTER: 'Viridian City', MUS_VIRIDIAN_FOREST: 'Viridian Forest',
      MUS_MT_MOON: 'Mt. Moon', MUS_GYM: 'Pokémon Gym', MUS_LAVENDER: 'Lavender Town', MUS_CELADON: 'Celadon City', MUS_FUCHSIA: 'Cerulean City', MUS_CINNABAR: 'Cinnabar Island',
      MUS_VERMILLION: 'Vermilion City', MUS_VICTORY_ROAD: 'Victory Road', MUS_ROCKET_HIDEOUT: 'Rocket Hideout', MUS_POKE_TOWER: 'Pokémon Tower', MUS_CERULEAN: 'Cerulean City', MUS_POKE_MANSION: 'Pokémon Mansion',
    }).map(([k, title]) => [k, { game: 'Red, Green, Blue & Yellow', title }]),
  ),
  remastered: Object.fromEntries(
    Object.entries({
      MUS_ROUTE1: 'Road to Viridian City: Leaving Pallet Town', MUS_ROUTE3: 'Road to Cerulean City: Leaving Mt. Moon', MUS_ROUTE11: 'Road to Fuchsia City: Leaving Lavender Town',
      MUS_ROUTE24: 'Welcome to the World of Pokémon!', MUS_OAK_LAB: "Professor Oak's Laboratory", MUS_PALLET: 'Pallet Town', MUS_PEWTER: 'Pewter City', MUS_VIRIDIAN_FOREST: 'Viridian Forest', MUS_MT_MOON: 'Mt. Moon', MUS_GYM: 'Pokémon Gym',
      MUS_LAVENDER: 'Lavender Town', MUS_CELADON: 'Celadon City', MUS_FUCHSIA: 'Fuchsia City', MUS_CINNABAR: 'Cinnabar Island', MUS_VERMILLION: 'Vermilion City',
      MUS_VICTORY_ROAD: 'Victory Road', MUS_ROCKET_HIDEOUT: 'Rocket Hideout', MUS_POKE_TOWER: 'Pokémon Tower', MUS_CERULEAN: 'Fuchsia City', MUS_POKE_MANSION: 'Pokémon Mansion',
    }).map(([k, title]) => [k, { game: 'FireRed & LeafGreen', title }]),
  ),
};

/**
 * The same for HeartGold's maps (issue #170, step 5: each map header's song by day, its SEQ_ constant), the Gold album's
 * for the original soundtrack: the Gold album has no Union Cave, Ice Path, Victory Road or Poké Mart theme, so those
 * play Rock Tunnel's (the caves), Route 26's (Victory Road) and the Pokémon Center's (the marts); Olivine plays Violet
 * City's, Mahogany Cherrygrove's and Blackthorn Azalea's in Gold, as the run maps have them; the League's rooms and the
 * Indigo Plateau (SEQ_GS_CHAMPROAD) the League's theme. Off the main road: the Gold album has no Sprout Tower, Bell Tower or
 * Route 47 theme, so Sprout Tower and the Bell Tower play Tin Tower's and Routes 47 and 48 Route 42's; Mt. Silver's cave
 * is HGSS's Olivine Lighthouse (SEQ_GS_TO_TOUDAI), as its header has it.
 */
export const IDLE_JOHTO_MUSIC: Record<Soundtrack, Record<string, Song>> = {
  original: Object.fromEntries(
    Object.entries({
      SEQ_GS_T_WAKABA: 'New Bark Town', SEQ_GS_UTSUGI_RABO: 'Pokémon Lab', SEQ_GS_R_1_29: 'Route 29', SEQ_GS_C_YOSHINO: 'Cherrygrove City', SEQ_GS_R_1_30: 'Route 30', SEQ_GS_R_2_30: 'Route 30', SEQ_GS_R_3_30: 'Route 30',
      SEQ_GS_C_KIKYOU: 'Violet City', SEQ_GS_GYM: 'Pokémon Gym', SEQ_GS_FS: 'Pokémon Center', SEQ_GS_D_CHIKATSUURO: 'Rock Tunnel', SEQ_GS_T_HIWADA: 'Azalea Town', SEQ_GS_R_4_34: 'Route 34', SEQ_GS_R_5_34: 'Route 34', SEQ_GS_R_6_34: 'Route 34',
      SEQ_GS_C_KOGANE: 'Goldenrod City', SEQ_GS_D_KOUEN: 'National Park', SEQ_GS_C_ENJU: 'Ecruteak City', SEQ_GS_R_6_38: 'Route 38', SEQ_GS_C_ASAGI: 'Violet City', SEQ_GS_C_TANBA: 'Ecruteak City', SEQ_GS_R_7_42: 'Route 42',
      SEQ_GS_T_CHOUJI: 'Cherrygrove City', SEQ_GS_D_KOORINONUKE: 'Rock Tunnel', SEQ_GS_C_FUSUBE: 'Azalea Town', SEQ_GS_R_1_26: 'Route 26', SEQ_GS_D_CHAMPROAD: 'Route 26', SEQ_GS_CHAMPROAD: 'Pokémon League',
      SEQ_GS_TO_MADATSUBOMI1: 'Tin Tower', SEQ_GS_D_UNKNOWN_ISEKI: 'Ruins of Alph (Grounds)', SEQ_GS_TO_YAKETA: 'Burned Tower', SEQ_GS_TO_SUZU: 'Tin Tower', SEQ_GS_R_8_34: 'Route 34', SEQ_GS_RYUUNOANA: "Dragon's Den",
      SEQ_GS_SAFARI_ROAD: 'Route 42', SEQ_GS_TO_TOUDAI: 'Olivine Lighthouse',
    }).map(([k, title]) => [k, { game: 'Gold, Silver & Crystal', title }]),
  ),
  remastered: Object.fromEntries(
    Object.entries({
      SEQ_GS_T_WAKABA: 'New Bark Town', SEQ_GS_UTSUGI_RABO: 'Elm Pokémon Lab', SEQ_GS_R_1_29: 'Route 29', SEQ_GS_C_YOSHINO: 'Cherrygrove City', SEQ_GS_R_1_30: 'Route 30', SEQ_GS_R_2_30: 'Route 30', SEQ_GS_R_3_30: 'Route 30',
      SEQ_GS_C_KIKYOU: 'Violet City', SEQ_GS_GYM: 'Pokémon Gym', SEQ_GS_FS: 'Poké Mart', SEQ_GS_D_CHIKATSUURO: 'Union Cave', SEQ_GS_T_HIWADA: 'Azalea Town', SEQ_GS_R_4_34: 'Route 34', SEQ_GS_R_5_34: 'Route 34', SEQ_GS_R_6_34: 'Route 34',
      SEQ_GS_C_KOGANE: 'Goldenrod City', SEQ_GS_D_KOUEN: 'National Park', SEQ_GS_C_ENJU: 'Ecruteak City', SEQ_GS_R_6_38: 'Route 38', SEQ_GS_C_ASAGI: 'Violet City', SEQ_GS_C_TANBA: 'Cianwood City', SEQ_GS_R_7_42: 'Route 42',
      SEQ_GS_T_CHOUJI: 'Cherrygrove City', SEQ_GS_D_KOORINONUKE: 'Ice Path', SEQ_GS_C_FUSUBE: 'Azalea Town', SEQ_GS_R_1_26: 'Route 26', SEQ_GS_D_CHAMPROAD: 'Victory Road', SEQ_GS_CHAMPROAD: 'The Pokémon League',
      SEQ_GS_TO_MADATSUBOMI1: 'Sprout Tower', SEQ_GS_D_UNKNOWN_ISEKI: 'Ruins of Alph', SEQ_GS_TO_YAKETA: 'Burned Tower', SEQ_GS_TO_SUZU: 'Bell Tower', SEQ_GS_R_8_34: 'Route 34', SEQ_GS_RYUUNOANA: "Dragon's Den",
      SEQ_GS_SAFARI_ROAD: 'Route 47', SEQ_GS_TO_TOUDAI: 'Olivine Lighthouse',
    }).map(([k, title]) => [k, { game: 'HeartGold & SoulSilver', title }]),
  ),
};

/**
 * The same for Emerald's maps (issue #226, step 5: each map.json's MUS_ constant), the Ruby & Sapphire album's for the
 * original soundtrack and Omega Ruby & Alpha Sapphire's for the remastered one (Petalburg Woods is Ruby & Sapphire's
 * Petalburg Forest; the Abandoned Ship is the remake's Sea Mauville). Route 118's own theme (MUS_ROUTE118) is in
 * neither album: it plays the fallback, Route 110's, until it's added; so do the places off the main road's whose songs
 * neither has (issue #226's 'Later' list: Routes 122 and 123's MUS_ROUTE122, the Safari Zone's, Altering Cave's
 * FireRed MUS_RG_SEVII_CAVE).
 */
const HOENN_IDLE_SONGS: Record<string, string> = {
  MUS_LITTLEROOT: 'Littleroot Town', MUS_ROUTE101: 'Route 101', MUS_OLDALE: 'Oldale Town', MUS_PETALBURG: 'Petalburg City', MUS_ROUTE104: 'Route 104', MUS_RUSTBORO: 'Rustboro City', MUS_DEWFORD: 'Dewford Town',
  MUS_SLATEPORT: 'Slateport City', MUS_ROUTE110: 'Route 110', MUS_MT_CHIMNEY: 'Mt. Chimney', MUS_VERDANTURF: 'Verdanturf Town', MUS_ROUTE119: 'Route 119', MUS_FORTREE: 'Fortree City', MUS_ROUTE120: 'Route 120',
  MUS_LILYCOVE: 'Lilycove City', MUS_SOOTOPOLIS: 'Sootopolis City', MUS_EVER_GRANDE: 'Ever Grande City', MUS_VICTORY_ROAD: 'Victory Road', MUS_GYM: 'Pokémon Gym', MUS_POKE_CENTER: 'Pokémon Center', MUS_POKE_MART: 'Poké Mart',
  MUS_ROUTE113: 'Route 113', MUS_MT_PYRE: 'Mt. Pyre', MUS_MT_PYRE_EXTERIOR: 'Mt. Pyre Exterior', MUS_AQUA_MAGMA_HIDEOUT: 'Hideout', MUS_UNDERWATER: 'Dive', MUS_CAVE_OF_ORIGIN: 'Cave of Origin', MUS_SEALED_CHAMBER: 'Sealed Chamber',
};
export const IDLE_HOENN_MUSIC: Record<Soundtrack, Record<string, Song>> = {
  original: Object.fromEntries(
    Object.entries({ ...HOENN_IDLE_SONGS, MUS_PETALBURG_WOODS: 'Petalburg Forest', MUS_ABANDONED_SHIP: 'Abandoned Ship' }).map(([k, title]) => [k, { game: 'Ruby & Sapphire', title }]),
  ),
  remastered: Object.fromEntries(
    Object.entries({ ...HOENN_IDLE_SONGS, MUS_PETALBURG_WOODS: 'Petalburg Woods', MUS_ABANDONED_SHIP: 'Sea Mauville' }).map(([k, title]) => [k, { game: 'Omega Ruby & Alpha Sapphire', title }]),
  ),
};

/**
 * The same for Diamond's maps (each map header's SEQ_ constant, by day and, its `nightMusic`, by night), the Diamond, Pearl
 * & Platinum album's in both soundtracks (no remake's is in the list). The Elite Four's and the Champion's rooms
 * (SEQ_D_LEAGUE, a song of their own) play Decisive Battle! (Pokémon League), the marts the Poké Mart's.
 */
const SINNOH_DAY_NIGHT: Record<string, string> = {
  ROAD_A: 'Route 201', ROAD_B: 'Route 203', ROAD_C: 'Route 205', ROAD_D: 'Route 206', ROAD_E: 'Route 209', ROAD_F: 'Route 210', ROAD_SNOW: 'Route 216',
  TOWN02: 'Sandgem Town', TOWN03: 'Floaroma Town', TOWN07: 'Valor Lakefront', CITY01: 'Jubilife City', CITY02: 'Canalave City', CITY03: 'Oreburgh City', CITY04: 'Eterna City', CITY05: 'Hearthome City',
  CITY06: 'Solaceon Town', CITY07: 'Veilstone City', CITY08: 'Sunyshore City', CITY09: 'Snowpoint City', CITY10: 'Pokémon League',
  // The Battle Zone's (off the main road): Routes 225 to 227's, the Survival Area's (the Fight Area's theme) and Routes 228 to 230's.
  TOWN06: 'Route 225', CITY11: 'Fight Area', ROAD_BZA: 'Route 228',
};
const SINNOH_IDLE_SONGS: Record<string, Song> = Object.fromEntries(
  [
    ...Object.entries(SINNOH_DAY_NIGHT).flatMap(([k, title]) => [[`SEQ_${k}_D`, `${title} (Day)`], [`SEQ_${k}_N`, `${title} (Night)`]] as const),
    ...Object.entries({
      SEQ_PC_01: 'Pokémon Center (Day)', SEQ_PC_02: 'Pokémon Center (Night)', SEQ_FS: 'Poké Mart', SEQ_GYM: 'Pokémon Gym', SEQ_D_LAKE: 'Lake', SEQ_D_LEAGUE: 'Decisive Battle! (Pokémon League)',
      SEQ_D_01: 'Victory Road', SEQ_D_02: 'Eterna Forest', SEQ_D_04: 'Oreburgh Mine', SEQ_D_05: 'Oreburgh Gate',
      // Off the main road: the Old Chateau's (Sendoff Spring and Turnback Cave play it too), the Great Marsh's, Mt. Coronet's upper floors', Stark Mountain's.
      SEQ_D_03: 'Old Chateau', SEQ_D_SAFARI: 'Great Marsh', SEQ_D_MOUNT1: 'Mt. Coronet', SEQ_D_06: 'Stark Mountain',
      // The legendaries' rooms: the lakes' caverns, Spear Pillar, the Hall of Origin (SEQ_AUS, the album's Arceus).
      SEQ_D_RYAYHY: 'Lake Caverns', SEQ_D_MOUNT2: 'Spear Pillar', SEQ_AUS: 'Arceus',
    }),
  ].map(([k, title]) => [k, { game: 'Diamond, Pearl & Platinum', title }]),
);
export const IDLE_SINNOH_MUSIC: Record<Soundtrack, Record<string, Song>> = { original: SINNOH_IDLE_SONGS, remastered: SINNOH_IDLE_SONGS };

/**
 * Each Idle Adventure region's map songs (by its generation, as the idle package's `IdleGen`), and the song a map with
 * none listed plays (the region's music's): Kanto's Route 4, Johto's Route 30, Hoenn's Route 110, Sinnoh's Route 203.
 */
const IDLE_REGION_MUSIC: Record<number, { maps: Record<Soundtrack, Record<string, Song>>; fallback: (m: RegionMusic) => string }> = {
  1: { maps: IDLE_MAP_MUSIC, fallback: (m) => m.routes['Route 4']! },
  2: { maps: IDLE_JOHTO_MUSIC, fallback: () => 'Route 30' },
  3: { maps: IDLE_HOENN_MUSIC, fallback: () => 'Route 110' },
  4: { maps: IDLE_SINNOH_MUSIC, fallback: () => 'Route 203 (Day)' },
};

/**
 * The Idle Adventure's music in a run's region (`gen`: Kanto's FireRed and Red albums, Johto's HeartGold and Gold, Hoenn's Omega Ruby and Ruby, Sinnoh's Diamond): a map's song (IDLE_REGION_MUSIC; Surfing on the water, the bike's on the Cycling Road, where the
 * page says FireRed plays them), or a battle's: the wild, trainer,
 * gym leader (and Elite Four) or Champion theme, from the start, or the Hall of Fame once the Champion is beaten.
 */
export function idleMusic(soundtrack: Soundtrack, place: { map: string; surfing?: boolean; cycling?: boolean } | { battle: 'wild' | 'trainer' | 'leader' | 'champion'; id: string } | { won: true }, gen = 1): MusicCue {
  const m = regionMusic(gen, soundtrack);
  if ('won' in place) return { key: `idle:won:${m.victory}`, songs: [song(m, m.victory)], seed: 'idle' };
  if ('battle' in place) {
    const title = place.battle === 'wild' ? m.trainer[1]! : place.battle === 'trainer' ? m.trainer[0]! : place.battle === 'leader' ? m.gymLeader : m.champion;
    return { key: `idle:battle:${place.id}`, songs: [song(m, title)], seed: place.id, fromStart: true, cut: true };
  }
  const region = IDLE_REGION_MUSIC[gen] ?? IDLE_REGION_MUSIC[1]!;
  const s = place.surfing ? song(m, m.surf) : place.cycling ? song(m, m.bike) : (region.maps[soundtrack][place.map] ?? song(m, region.fallback(m)));
  return { key: `idle:${s.game}:${s.title}`, songs: [s], seed: 'idle' };
}

/** The Battle Tower's music for a generation's lobby or rooms (TOWER_MUSIC; past the last generation with its own, that one's). */
export function towerMusic(gen: number, soundtrack: Soundtrack, place: 'lobby' | 'rooms'): MusicCue {
  const last = Math.max(...Object.keys(TOWER_MUSIC).map(Number));
  const s = TOWER_MUSIC[Math.min(Math.max(gen, 1), last)]![soundtrack][place];
  return { key: `${s.game}:tower:${s.title}`, songs: [s], seed: 'tower' };
}
