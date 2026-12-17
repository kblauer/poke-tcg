// Loads the TCGdex card snapshot (prisma/data/tcgdex-wotc.json: the WOTC era, Generations 3 to 5 through Black & White: 63 sets), then the hand-made cards TCGdex doesn't
// have (prisma/data/custom-cards.json), into the database, with the holo Energy made from the packs' basic Energy
// (holo-energy.ts).
// Idempotent: re-running updates existing rows. Refresh the snapshot with `pnpm cards:fetch`.
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { assertLocalDatabase } from '../../../scripts/local-guard.mjs';
import { prisma, type Prisma } from '../src/index.js';
import { HOLO_ENERGY_SETS, holoEnergyCards, reverseHoloCard } from './holo-energy.js';
import { CUSTOM_PATH, SNAPSHOT_PATH, type CardSnapshot, type TcgdexCard } from './tcgdex.js';
// The stage rule and the fixes the test pool shares (no imports of their own: the campaign's package isn't the seed's dependency).
import { catalogStage, printedName, printedStages } from '../../campaign/src/stages.js';
import { fixesFor as cardFixes } from '../../campaign/src/tcgdex-fixes.js';

// First, before any query: a `.env` still pointing at the hosted project must not be seeded by accident (`--remote` or ALLOW_HOSTED_DB=1 opts in).
assertLocalDatabase();

const KIND = { Pokemon: 'POKEMON', Trainer: 'TRAINER', Energy: 'ENERGY' } as const;
/** Upserts in flight at once. No transaction: the seed is idempotent, so a partial run is safe to re-run. */
const CONCURRENCY = 20;

const load = async (file: string) => JSON.parse(await readFile(fileURLToPath(new URL(`../${file}`, import.meta.url)), 'utf8')) as CardSnapshot;
const [tcgdex, custom] = await Promise.all([load(SNAPSHOT_PATH), load(CUSTOM_PATH)]);
const cards = [...tcgdex.cards, ...custom.cards];
const holoEnergy = cards.filter((c) => c.category === 'Energy' && c.energyType === 'Normal' && HOLO_ENERGY_SETS.includes(c.set.id)).flatMap(holoEnergyCards);
// Reverse-holo prints of the EX cards (holo-energy.ts).
const official = new Map(tcgdex.sets.map((s) => [s.id, s.cardCount.official]));
const reverseHolos = cards.flatMap((c) => reverseHoloCard(c, official.get(c.set.id) ?? Infinity) ?? []);
const snapshot = { sets: [...tcgdex.sets, ...custom.sets], cards: [...cards, ...holoEnergy, ...reverseHolos] };


/** TCGdex's EX text often ends in a stray quote mark, and mangles some "é"s: tidied in every text. */
const tidy = (text: string | null | undefined) => (text === 'n/a' ? null : (text?.replace(/"$/, '').replace(/Pok�+mon/g, 'Pokémon') ?? null));
const tidyCard = (card: TcgdexCard): TcgdexCard => ({
  ...card,
  effect: tidy(card.effect),
  attacks: card.attacks?.map((a) => ({ ...a, effect: tidy(a.effect) })) ?? card.attacks,
  abilities: card.abilities?.map((a) => ({ ...a, effect: tidy(a.effect) ?? a.effect })) ?? card.abilities,
});

/** The fixes for a card (the campaign's tcgdex-fixes.ts, shared with the test pool), checked against TcgdexCard's fields. */
const fixesFor = (id: string): Partial<TcgdexCard> | undefined => cardFixes(id);

/** The printed stage of each Pokémon name, built once for catalogStage (the campaign's stages.ts, shared with the test pool). */
let stages: Map<string, string> | undefined;
const stageOf = (card: TcgdexCard) => catalogStage(card, card.set.id, (stages ??= printedStages(cards)));

/**
 * Basic Energy is never holo in its base form: TCGdex says EX Emerald's, Holon Phantoms' and Power Keepers' are, but the
 * holo versions are the holo Energy (holo-energy.ts; agreed with the user). The holo Energy and reverse holos keep theirs.
 */
const notHolo = (card: TcgdexCard): TcgdexCard =>
  card.category === 'Energy' && card.energyType === 'Normal' && !card.holoEnergy && !card.reverseHolo && card.variants?.holo
    ? { ...card, variants: { ...card.variants, holo: false, normal: true } }
    : card;

function toCardRow(tcgdex: TcgdexCard) {
  const card = tidyCard(notHolo({ ...tcgdex, ...fixesFor(tcgdex.id) }));
  const { id, set, localId, name, category, image, rarity, hp, types, stage, evolveFrom, ...data } = card;
  return {
    setId: set.id,
    localId,
    name: printedName(name),
    kind: KIND[category],
    imageUrl: image,
    rarity,
    hp,
    types: types ?? [],
    // TCGdex also tags basic Energy as "Basic"; stage only matters for Pokémon.
    stage: category === 'Pokemon' ? stageOf(card) : null,
    evolveFrom,
    data: data as unknown as Prisma.InputJsonObject,
  };
}

for (const s of snapshot.sets) {
  const row = {
    name: s.name,
    series: s.series,
    releaseDate: s.releaseDate ? new Date(s.releaseDate) : null,
    cardCount: s.cardCount.total,
    logoUrl: s.logo,
    symbolUrl: s.symbol,
  };
  await prisma.cardSet.upsert({ where: { id: s.id }, create: { id: s.id, ...row }, update: row });
}
console.log(`Seeded ${snapshot.sets.length} sets`);

for (let i = 0; i < snapshot.cards.length; i += CONCURRENCY) {
  const batch = snapshot.cards.slice(i, i + CONCURRENCY);
  await Promise.all(
    batch.map((card) => {
      const row = toCardRow(card);
      return prisma.card.upsert({ where: { id: card.id }, create: { id: card.id, ...row }, update: row });
    }),
  );
  process.stdout.write(`\rSeeded ${Math.min(i + CONCURRENCY, snapshot.cards.length)}/${snapshot.cards.length} cards`);
}
process.stdout.write('\n');

await prisma.$disconnect();
