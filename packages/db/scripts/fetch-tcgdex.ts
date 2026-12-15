// Downloads the card pool from TCGdex into a JSON snapshot that `prisma/seed.ts` loads into the database: the Wizards of
// the Coast era (1999–2003), Generation 3's EX series, EX Ruby & Sapphire to EX Power Keepers (2003–2007), Generation 4's
// Diamond & Pearl and Platinum series (2007–2009), the HeartGold & SoulSilver series with Call of Legends (2010–2011;
// Generation 4's cards too, for Gen 4 runs only, never Gen 2's: the user's), Generation 5's Black & White series (2011–2013),
// Generation 6's XY series (2013–2016) and Generation 7's Sun & Moon series (2017–2019).
//
//   pnpm --filter @poke-tcg/db cards:fetch
//   pnpm --filter @poke-tcg/db cards:fetch -- dp1 dp2     (only these sets, merged into the snapshot: every other card
//                                                         kept as it is, so a fetch never changes cards already checked)
//
// The snapshot is committed so seeding is reproducible and doesn't depend on TCGdex.
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { SNAPSHOT_PATH, type CardSnapshot, type TcgdexCard, type TcgdexSet } from '../prisma/tcgdex.js';

const API = 'https://api.tcgdex.net/v2';

/**
 * All WOTC-era sets. Deliberately excluded: `jumbo` (oversized, not playable),
 * `sp` (2002 e-Card "Sample" demo cards) and `miscp` (miscellaneous promos).
 */
export const WOTC_SETS = [
  // Base series
  'base1', 'base2', 'basep', 'wp', 'base3', 'base4', 'base5',
  // Gym series
  'gym1', 'gym2',
  // Neo series
  'neo1', 'neo2', 'si1', 'neo3', 'neo4',
  // Legendary Collection & e-Card series
  'lc', 'ecard1', 'bog', 'ecard2', 'ecard3',
];

/**
 * Generation 3's EX series, in release order. Deliberately excluded: `ex5.5` (the Poké Card Creator Pack) and `exu`
 * (the Unseen Forces Unown Collection), side releases like the WOTC era's `miscp`.
 */
export const EX_SETS = ['ex1', 'ex2', 'ex3', 'ex4', 'ex5', 'ex6', 'ex7', 'ex8', 'ex9', 'ex10', 'ex11', 'ex12', 'ex13', 'ex14', 'ex15', 'ex16'];

/**
 * Generation 4's sets (Sinnoh), in release order: the Diamond & Pearl series with its Black Star Promos, and the Platinum
 * series. Deliberately excluded: `ru1` (Pokémon Rumble), the POP Series and the trainer kits, side releases as above.
 */
export const GEN4_SETS = ['dp1', 'dpp', 'dp2', 'dp3', 'dp4', 'dp5', 'dp6', 'dp7', 'pl1', 'pl2', 'pl3', 'pl4'];

/** The HeartGold & SoulSilver series and Call of Legends, in release order, with its Black Star Promos: Johto's games, but Generation 4's cards (Gen 4 runs only, never Gen 2's). */
export const HGSS_SETS = ['hgss1', 'hgssp', 'hgss2', 'hgss3', 'hgss4', 'col1'];

/**
 * Generation 5's sets (Unova), in release order: the Black & White series, Black & White to Legendary Treasures with
 * Dragon Vault (the user's list, 2026-10-26). Not in it: `bwp` (the BW Black Star Promos) and `rc` (Legendary
 * Treasures' Radiant Collection, a set of its own on TCGdex).
 */
export const GEN5_SETS = ['bw1', 'bw2', 'bw3', 'bw4', 'bw5', 'bw6', 'dv1', 'bw7', 'bw8', 'bw9', 'bw10', 'bw11'];

/**
 * Generation 6's sets (Kalos), in release order: the XY series, the Kalos Starter Set to Evolutions with Double Crisis,
 * Generations (its Radiant Collection's `RC` cards in it) and the XY Black Star Promos (every one the user's, 2026-12-13,
 * issue #300). Not in it: `xya` (Yellow A Alternate, six alternate-art reprints).
 */
export const GEN6_SETS = ['xy0', 'xyp', 'xy1', 'xy2', 'xy3', 'xy4', 'xy5', 'dc1', 'xy6', 'xy7', 'xy8', 'xy9', 'g1', 'xy10', 'xy11', 'xy12'];

/**
 * Generation 7's sets (Alola), in release order: TCGdex's `sm` series, the SM Black Star Promos, Sun & Moon to Cosmic
 * Eclipse with Shining Legends, Dragon Majesty, Detective Pikachu and Hidden Fates with its Shiny Vault (every one the
 * user's, 2026-12-15, issue #311). TCGdex has no images for Shining Legends' and Dragon Majesty's cards, so they're
 * left out with every card without one (and their sets with them) until it has.
 */
export const GEN7_SETS = ['smp', 'sm1', 'sm2', 'sm3', 'sm3.5', 'sm4', 'sm5', 'sm6', 'sm7', 'sm7.5', 'sm8', 'sm9', 'det1', 'sm10', 'sm11', 'sm115', 'sma', 'sm12'];

const CARD_FIELDS = `
  id localId name image category rarity illustrator hp types stage evolveFrom dexId retreat suffix
  effect trainerType energyType
  set { id }
  variants { firstEdition holo normal reverse }
  attacks { name cost damage effect }
  abilities { name type effect }
  weaknesses { type value }
  resistances { type value }
  item { name effect }`;

/** Cards per GraphQL request (each card is an aliased `card(id:)` field). */
const BATCH_SIZE = 100;

async function request<T>(url: string, init?: RequestInit, attempt = 1): Promise<T> {
  const res = await fetch(url, init);
  if (res.ok) return (await res.json()) as T;
  if (attempt < 4 && (res.status === 429 || res.status >= 500)) {
    await new Promise((r) => setTimeout(r, 1000 * 2 ** attempt));
    return request(url, init, attempt + 1);
  }
  throw new Error(`${init?.method ?? 'GET'} ${url} failed: ${res.status} ${await res.text()}`);
}

interface SetResponse extends Omit<TcgdexSet, 'series'> {
  serie: { id: string };
  cards: { id: string }[];
}

async function fetchSet(id: string) {
  const { cards, serie, ...set } = await request<SetResponse>(`${API}/en/sets/${id}`);
  return {
    set: {
      id: set.id,
      name: set.name,
      series: serie.id,
      releaseDate: set.releaseDate ?? null,
      cardCount: set.cardCount,
      logo: set.logo ?? null,
      symbol: set.symbol ?? null,
    } satisfies TcgdexSet,
    cardIds: cards.map((c) => c.id),
  };
}

const CARD_KEYS = [
  'id', 'localId', 'name', 'image', 'category', 'rarity', 'illustrator', 'hp', 'types', 'stage', 'evolveFrom',
  'dexId', 'retreat', 'suffix', 'effect', 'trainerType', 'energyType', 'set', 'variants', 'attacks', 'abilities',
  'weaknesses', 'resistances', 'item',
] as const satisfies readonly (keyof TcgdexCard)[];

/**
 * REST fallback for cards the GraphQL schema can't return (e.g. an attack with no name
 * violates a non-null field). Normalized to the same shape as the GraphQL result.
 */
async function fetchCardRest(id: string): Promise<TcgdexCard> {
  const raw = await request<Record<string, unknown>>(`${API}/en/cards/${encodeURIComponent(id)}`);
  const card = Object.fromEntries(CARD_KEYS.map((k) => [k, raw[k] ?? null])) as unknown as TcgdexCard;
  card.set = { id: (raw.set as { id: string }).id };
  return card;
}

async function fetchCards(ids: string[]): Promise<TcgdexCard[]> {
  const query = `{ ${ids.map((id, i) => `c${i}: card(id: ${JSON.stringify(id)}) { ${CARD_FIELDS} }`).join('\n')} }`;
  const body = await request<{ data?: Record<string, TcgdexCard | null>; errors?: { path?: (string | number)[] }[] }>(
    `${API}/graphql`,
    { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ query }) },
  );
  // Partial GraphQL errors: anything under an errored alias may be nulled out, so refetch those cards.
  const broken = new Set((body.errors ?? []).map((e) => e.path?.[0]).filter((p) => typeof p === 'string'));
  return Promise.all(
    ids.map(async (id, i) => {
      const card = body.data?.[`c${i}`];
      if (card && !broken.has(`c${i}`)) return card;
      console.warn(`\n  ${id}: GraphQL returned an error, using REST`);
      return fetchCardRest(id);
    }),
  );
}

// Set ids on the command line: only those, merged into the existing snapshot (see the top).
const only = process.argv.slice(2).filter((a) => !a.startsWith('-'));
const sets: TcgdexSet[] = [];
const cardIds: string[] = [];
for (const id of only.length ? only : [...WOTC_SETS, ...EX_SETS, ...GEN4_SETS, ...HGSS_SETS, ...GEN5_SETS, ...GEN6_SETS, ...GEN7_SETS]) {
  const result = await fetchSet(id);
  sets.push(result.set);
  // TCGdex lists a few cards twice in a set (Generations' 73a, Fates Collide's 54a): each id once.
  cardIds.push(...result.cardIds.filter((c) => !cardIds.includes(c)));
  console.log(`${result.set.name.padEnd(28)} ${result.cardIds.length} cards`);
}

const cards: TcgdexCard[] = [];
for (let i = 0; i < cardIds.length; i += BATCH_SIZE) {
  cards.push(...(await fetchCards(cardIds.slice(i, i + BATCH_SIZE))));
  process.stdout.write(`\rFetched ${cards.length}/${cardIds.length} cards`);
}
process.stdout.write('\n');

/**
 * Generation 5's holos, which TCGdex lists as normal printings (its `variants` say "normal" for nearly every Black & White
 * card): printed holo are every Pokémon-EX, the Ultra Rares (the full arts) and Secret Rares, all of Dragon Vault, the
 * Radiant Collection (Legendary Treasures' "RC" cards), and the Rares sold only as holofoil, by TCGdex's own TCGplayer
 * prices of the card (a holofoil printing and no normal one). Marked `holo` and not `normal`, as other sets' holos are.
 */
async function markGen5Holos(all: TcgdexCard[]) {
  const gen5 = all.filter((c) => GEN5_SETS.includes(c.set.id));
  const holoByPrinting = (c: TcgdexCard) => c.suffix === 'EX' || c.rarity === 'Ultra Rare' || c.rarity === 'Secret Rare' || c.set.id === 'dv1' || c.localId.startsWith('RC');
  const rares = gen5.filter((c) => c.rarity === 'Rare' && !holoByPrinting(c));
  let done = 0;
  const holofoilOnly = new Set<string>();
  for (let i = 0; i < rares.length; i += 8) {
    await Promise.all(
      rares.slice(i, i + 8).map(async (c) => {
        const raw = await request<{ pricing?: { tcgplayer?: Record<string, unknown> } }>(`${API}/en/cards/${encodeURIComponent(c.id)}`);
        const printings = Object.keys(raw.pricing?.tcgplayer ?? {});
        if (printings.includes('holofoil') && !printings.includes('normal')) holofoilOnly.add(c.id);
        process.stdout.write(`\rGen 5 rares' printings: ${++done}/${rares.length}`);
      }),
    );
  }
  if (rares.length) process.stdout.write('\n');
  for (const c of gen5) if (holoByPrinting(c) || holofoilOnly.has(c.id)) c.variants = { firstEdition: false, reverse: false, ...c.variants, holo: true, normal: false };
}
await markGen5Holos(cards);

/**
 * Generation 6's holos and reverse holos, which TCGdex's `variants` don't tell (they say "normal" for nearly every XY card):
 * by TCGdex's own TCGplayer prices of the card, a holo is sold as holofoil and not normal, and a card has a reverse holo
 * when it's sold as reverse-holofoil. Cards with no prices go by the rule the series was printed by: holo are every
 * Pokémon-EX (Mega Evolutions too), Pokémon BREAK, Ultra and Secret Rare, and Generations' Radiant Collection (`RC`);
 * a reverse holo is printed of every other card numbered in a set but the promos and basic Energy.
 */
async function markGen6Prints(all: TcgdexCard[], official: Map<string, number>) {
  const gen6 = all.filter((c) => GEN6_SETS.includes(c.set.id));
  const printings = await tcgplayerPrintings(gen6, 'Gen 6');
  const holoByPrinting = (c: TcgdexCard) => c.suffix === 'EX' || c.stage === 'BREAK' || c.rarity === 'Ultra Rare' || c.rarity === 'Secret Rare' || c.localId.startsWith('RC');
  const reverseByRule = (c: TcgdexCard) =>
    c.set.id !== 'xyp' && /^[0-9]+$/.test(c.localId) && Number(c.localId) <= (official.get(c.set.id) ?? 0) && !holoByPrinting(c) && !(c.category === 'Energy' && c.energyType === 'Normal');
  for (const c of gen6) {
    const sold = printings.get(c.id) ?? [];
    const holo = sold.length ? sold.includes('holofoil') && !sold.includes('normal') : holoByPrinting(c);
    const reverse = sold.length ? sold.includes('reverse-holofoil') : reverseByRule(c);
    c.variants = { firstEdition: false, ...c.variants, holo, normal: !holo, reverse };
  }
}
await markGen6Prints(cards, new Map(sets.map((s) => [s.id, s.cardCount.official])));

/** The printings TCGdex's own TCGplayer prices of each card sell it as ("normal", "holofoil", "reverse-holofoil"…), by card id. */
async function tcgplayerPrintings(cards: TcgdexCard[], label: string): Promise<Map<string, string[]>> {
  const printings = new Map<string, string[]>();
  let done = 0;
  for (let i = 0; i < cards.length; i += 8) {
    await Promise.all(
      cards.slice(i, i + 8).map(async (c) => {
        const raw = await request<{ pricing?: { tcgplayer?: Record<string, unknown> } }>(`${API}/en/cards/${encodeURIComponent(c.id)}`);
        printings.set(c.id, Object.keys(raw.pricing?.tcgplayer ?? {}).filter((k) => k !== 'unit' && k !== 'updated'));
        process.stdout.write(`\r${label} cards' printings: ${++done}/${cards.length}`);
      }),
    );
  }
  if (cards.length) process.stdout.write('\n');
  return printings;
}

/**
 * Generation 7's holos and reverse holos, as Gen 6's (markGen6Prints): TCGdex's `variants` say "normal" for nearly every
 * Sun & Moon card, so by its TCGplayer prices of the card, a holo is sold as holofoil and not normal, a card has a reverse
 * holo when it's sold as reverse-holofoil. Cards with no prices go by the series' rule: holo are every Pokémon-GX (TAG
 * TEAM too), Prism Star card, rarity above Rare, Hidden Fates' Shiny Vault (`sma`) and Detective Pikachu (every card holo);
 * a reverse holo is printed of every other card numbered in a set but the promos, the Shiny Vault, Detective Pikachu and
 * basic Energy.
 */
async function markGen7Prints(all: TcgdexCard[], official: Map<string, number>) {
  const gen7 = all.filter((c) => GEN7_SETS.includes(c.set.id));
  const printings = await tcgplayerPrintings(gen7, 'Gen 7');
  const holoByPrinting = (c: TcgdexCard) =>
    /GX$/.test(c.suffix ?? '') || c.name.includes('◇') || !['Common', 'Uncommon', 'Rare', 'Promo', 'None'].includes(c.rarity ?? 'None') || c.set.id === 'sma' || c.set.id === 'det1';
  const reverseByRule = (c: TcgdexCard) =>
    !['smp', 'sma', 'det1'].includes(c.set.id) && /^[0-9]+$/.test(c.localId) && Number(c.localId) <= (official.get(c.set.id) ?? 0) && !holoByPrinting(c) && !(c.category === 'Energy' && c.energyType === 'Normal');
  for (const c of gen7) {
    const sold = printings.get(c.id) ?? [];
    const holo = sold.length ? sold.includes('holofoil') && !sold.includes('normal') : holoByPrinting(c);
    const reverse = sold.length ? sold.includes('reverse-holofoil') : reverseByRule(c);
    c.variants = { firstEdition: false, ...c.variants, holo, normal: !holo, reverse };
  }
}
await markGen7Prints(cards, new Map(sets.map((s) => [s.id, s.cardCount.official])));

/**
 * Generation 7's Pokémon-GX names as printed ("Decidueye-GX", "Pikachu & Zekrom-GX"), and their GX attacks' ("Tri
 * Hazard-GX"): TCGdex writes most with a space ("Decidueye GX"). Their `evolveFrom` names are made the same way. TCGdex
 * leaves the "GX" suffix off a few already printed with the hyphen (Unified Minds' secret rares, some promos): a name
 * ending "-GX" gets it, "TAG TEAM-GX" when it names two Pokémon or more ("Mewtwo & Mew-GX").
 */
function fixGen7Names(all: TcgdexCard[]) {
  const gx = (name: string) => name.replace(/ GX$/, '-GX');
  for (const c of all.filter((c) => GEN7_SETS.includes(c.set.id) && c.category === 'Pokemon')) {
    c.name = gx(c.name);
    if (c.evolveFrom) c.evolveFrom = gx(c.evolveFrom);
    for (const a of c.attacks ?? []) if (a.name) a.name = gx(a.name);
    if (!c.suffix && c.name.endsWith('-GX')) c.suffix = c.name.includes(' & ') ? 'TAG TEAM-GX' : 'GX';
  }
}
fixGen7Names(cards);

/**
 * Generation 6's Pokémon-EX names as printed ("Mawile-EX", "M Mawile-EX", "Primal Kyogre-EX"): TCGdex writes many with a
 * space ("Mawile EX") and evolves Mega Evolutions from the hyphenated name, and gives the Mega Evolutions no "EX" suffix
 * (they're Pokémon-EX: the printed rule). Their `evolveFrom` names are made the same way.
 */
function fixGen6Names(all: TcgdexCard[]) {
  const ex = (name: string) => name.replace(/[ -]EX$/, '-EX');
  for (const c of all.filter((c) => GEN6_SETS.includes(c.set.id) && c.category === 'Pokemon')) {
    c.name = ex(c.name);
    if (c.evolveFrom) c.evolveFrom = ex(c.evolveFrom);
    if (c.stage === 'MEGA') c.suffix = 'EX';
  }
  // TCGdex adds the Team Flare cards' banner to their names ("Head Ringer Team Flare Hyper Gear"): the printed name is
  // "Head Ringer" (the user's, 2026-12-13).
  for (const c of all.filter((c) => GEN6_SETS.includes(c.set.id) && c.category === 'Trainer')) c.name = c.name.replace(/ Team Flare (?:Hyper )?Gear$/, '');
  for (const c of all) {
    const fix = GEN6_FIXES[c.id];
    if (!fix) continue;
    if (fix.name) c.name = fix.name;
    for (const [from, to] of Object.entries(fix.attacks ?? {})) for (const a of c.attacks ?? []) if (a.name === from) a.name = to;
  }
}
/**
 * Gen 6 names TCGdex has otherwise than the user's (2026-12-14): Ho-Oh as the other Ho-Oh cards; Evolutions' Japanese-print
 * Exeggutor ("ナッシー[Exeggutor]") is Exeggutor (deck limit, names, evolving); Celebi XY93's attack is printed Sparkle Motion.
 */
const GEN6_FIXES: Record<string, { name?: string; attacks?: Record<string, string> }> = {
  'xyp-XY153': { name: 'Ho-Oh' },
  'xy12-109': { name: 'Exeggutor' },
  'xyp-XY93': { attacks: { 'Sparkle Mine': 'Sparkle Motion' } },
};
fixGen6Names(cards);

/** The θ Ancient Traits (Ancient Origins), by their printed text: TCGdex has no name for them. */
const THETA_TRAITS: Record<string, string> = {
  "Prevent all effects of your opponent's Pokémon's Abilities done to this Pokémon.": 'θ Stop',
  'This Pokémon may have up to 2 Pokémon Tool cards attached to it.': 'θ Double',
  'When 1 of your Pokémon becomes this Pokémon, heal all damage from it.': 'θ Max',
};
/** Cards whose printed θ trait TCGdex leaves out altogether (checked on the card images). */
const MISSING_TRAITS: Record<string, string> = { 'xy7-35': 'θ Stop', 'xyp-XY93': 'θ Stop' };

/**
 * Generation 6's θ traits: TCGdex lists them as Abilities named "{title}:", their text after a "{title}: " prefix (and leaves
 * Golurk xy7-35's θ Stop out). Each becomes an "Ancient Trait" named as printed (θ Stop, θ Double, θ Max), as the other
 * traits are, with the printed text (the user's, 2026-12-13).
 */
function fixGen6Traits(all: TcgdexCard[]) {
  const nameOf = (text: string) => {
    const name = Object.entries(THETA_TRAITS).find(([t]) => t === text)?.[1];
    if (!name) throw new Error(`Unknown θ trait text: ${text}`);
    return name;
  };
  for (const c of all.filter((c) => GEN6_SETS.includes(c.set.id) && c.category === 'Pokemon')) {
    for (const a of c.abilities ?? []) {
      if (a.name !== '{title}:') continue;
      const text = (a.effect ?? '').replace(/^\{title\}:\s*/, '').trim();
      Object.assign(a, { name: nameOf(text), type: 'Ancient Trait', effect: text });
    }
    const missing = MISSING_TRAITS[c.id];
    if (missing && !(c.abilities ?? []).some((a) => a.type === 'Ancient Trait')) {
      const text = Object.entries(THETA_TRAITS).find(([, n]) => n === missing)![0];
      c.abilities = [{ name: missing, type: 'Ancient Trait', effect: text }, ...(c.abilities ?? [])];
    }
  }
}
fixGen6Traits(cards);

// Cards without art can't be shown in the UI, so leave them out, along with any set left empty.
const withImages = cards.filter((c) => c.image);
const setsWithCards = sets.filter((s) => withImages.some((c) => c.set.id === s.id));
console.log(`Skipped ${cards.length - withImages.length} cards without images`);
for (const s of sets) if (!setsWithCards.includes(s)) console.log(`Skipped empty set ${s.name}`);

const out = fileURLToPath(new URL(`../${SNAPSHOT_PATH}`, import.meta.url));
// Merging: the fetched sets replace their own entries; every other set and card stays exactly as it was.
const kept: CardSnapshot | null = only.length ? (JSON.parse(await readFile(out, 'utf8')) as CardSnapshot) : null;
const fetched = new Set(sets.map((s) => s.id));
const snapshot: CardSnapshot = {
  source: 'tcgdex',
  fetchedAt: new Date().toISOString(),
  sets: [...(kept?.sets.filter((s) => !fetched.has(s.id)) ?? []), ...setsWithCards],
  cards: [...(kept?.cards.filter((c) => !fetched.has(c.set.id)) ?? []), ...withImages],
};
await mkdir(dirname(out), { recursive: true });
await writeFile(out, JSON.stringify(snapshot, null, 1) + '\n');
console.log(`Wrote ${snapshot.sets.length} sets and ${snapshot.cards.length} cards to ${SNAPSHOT_PATH}`);
