import { isAceSpec } from '@poke-tcg/campaign';
import { trainerEffect } from '@poke-tcg/game-engine';
import { baseDamage, catalogRows, holoEnergyStyle, isBasicEnergyCard, isGalaxyFoil, isHolo, isImplemented, isReverseHolo, type CardData } from '../cards.js';
import { publicProcedure, router } from '../trpc.js';
import { holoTwins } from '../unlocks.js';
import { craftCost } from './packs.js';

const TYPES = new Set(['Grass', 'Fire', 'Water', 'Lightning', 'Psychic', 'Fighting', 'Darkness', 'Metal', 'Dragon', 'Fairy', 'Colorless']);

export const cardsRouter = router({
  /**
   * The whole catalog for the deck builder, slimmed down to what it shows, filters and sorts by.
   * In set release order, then card number. Computed once per instance (the catalog only changes with the seed); the
   * response is cacheable too (app.ts sets Cache-Control on this route).
   */
  list: publicProcedure.query(() => catalogList()),
  /**
   * Every card's text, for the deck builder's search (card id → its Trainer or Energy text, its powers' names and text
   * and its attacks' text, one a line; cards with none left out). Apart from `list` because it's about 2 MB: the
   * Collection asks for it only once something is typed in the search. Cacheable as `list` is (app.ts).
   */
  texts: publicProcedure.query(() => (texts ??= catalogTexts()).catch((e) => ((texts = undefined), Promise.reject(e)))),
});

let texts: Promise<Record<string, string>> | undefined;

async function catalogTexts() {
  const out: Record<string, string> = {};
  for (const c of await catalogRows()) {
    const data = c.data as CardData;
    const lines = [data.effect, ...(data.abilities ?? []).flatMap((a) => [a.name, a.effect]), ...(data.attacks ?? []).map((a) => a.effect)].filter((t): t is string => !!t);
    if (lines.length) out[c.id] = lines.join('\n');
  }
  return out;
}

/** A Trainer's kind by the engine's effect table, or TCGdex's `trainerType` for a card the engine doesn't play (TCGdex leaves the WOTC-era Stadiums and Tools unmarked, and calls Dual Ball a Stadium). */
const trainerIs = (c: { id: string; kind: string; data: unknown }, kind: 'stadium' | 'tool') =>
  c.kind === 'TRAINER' && (trainerEffect(c.id) ? !!trainerEffect(c.id)![kind] : (c.data as CardData).trainerType === (kind === 'stadium' ? 'Stadium' : 'Tool'));

let listed: Promise<CatalogCard[]> | undefined;
type CatalogCard = Awaited<ReturnType<typeof buildCatalogList>>[number];

function catalogList(): Promise<CatalogCard[]> {
  listed ??= buildCatalogList();
  listed.catch(() => (listed = undefined));
  return listed;
}

async function buildCatalogList() {
  const [twins, rows] = await Promise.all([holoTwins(), catalogRows()]);
  return rows.map((c, order) => {
      const attacks = (c.data as CardData).attacks ?? [];
      // Energy cards mostly have no types listed; basic ones are named "<Type> Energy".
      const energyType = c.kind === 'ENERGY' ? c.name.replace(/ Energy$/, '') : null;
      return {
        id: c.id,
        name: c.name,
        setId: c.setId,
        setName: c.set.name,
        number: c.localId,
        kind: c.kind,
        /** "Baby" | "Basic" | "Stage1" | "Stage2" for Pokémon, null otherwise. */
        stage: c.stage,
        /** The Pokémon's name it evolves from (evolved Pokémon only). */
        evolvesFrom: c.evolveFrom,
        type: c.types[0] ?? (energyType && TYPES.has(energyType) ? energyType : null),
        /**
         * Energy: the type it provides, for the deck builder's Energy toggles. Special Energy with no type
         * of its own (Double Colorless, Rainbow…) counts as Colorless, as the engine treats it.
         */
        energyType: energyType === null ? null : TYPES.has(energyType) ? energyType : 'Colorless',
        hp: c.hp,
        /** Highest base damage among the card's attacks (Pokémon only). */
        maxDamage: c.kind === 'POKEMON' ? Math.max(0, ...attacks.map((a) => baseDamage(a.damage))) : null,
        /** Attack names (Pokémon only), for the search. TCGdex leaves some unnamed (null); those are skipped. */
        attacks: attacks.flatMap((a) => (a.name ? [a.name] : [])),
        /** A Stadium Trainer, for the search ("Stadium") and the Stadium toggle (trainerIs). */
        stadium: trainerIs(c, 'stadium'),
        /** A Pokémon Tool, for the Tool toggle (trainerIs). */
        tool: trainerIs(c, 'tool'),
        /** An ACE SPEC card (1 a deck), for the ACE SPEC toggle. */
        aceSpec: isAceSpec(c.id),
        rarity: c.rarity,
        holo: isHolo(c),
        /** Galaxy foil around the art instead of holofoil in it (see isGalaxyFoil). */
        galaxy: isGalaxyFoil(c),
        /** Holo Energy (found only in packs, as many copies as were pulled): its holo style. Null for other cards. */
        holoEnergy: holoEnergyStyle(c),
        /** A reverse-holo print (EX sets): a special holo like holoTwins'. */
        reverseHolo: isReverseHolo(c),
        /** A deck holds no more copies than were gained: holo Energy and special holos (holoTwins). */
        limitedCopies: holoEnergyStyle(c) !== null || twins.has(c.id),
        /** A special holo's or reverse holo's plain print (holoTwins), null for others: the deck builder's Rarity up. */
        twinOf: twins.get(c.id) ?? null,
        /** Stardust to craft it (packs.craft), or null for a card that can't be crafted. */
        craftCost: craftCost(c),
        imageUrl: c.imageUrl,
        /** Position in release order, for sorting by set. */
        order,
        /** National Pokédex number (Pokémon only). */
        dexNumber: (c.data as CardData).dexId?.[0] ?? null,
        /** Has a Pokémon Power, Poké-Power or Poké-Body. */
        hasAbility: ((c.data as CardData).abilities ?? []).length > 0,
        /** Basic Energy: no limit on copies in a deck. */
        basicEnergy: isBasicEnergyCard(c),
        /** The engine implements all of the card (see isImplemented). */
        implemented: isImplemented(c),
      };
    });
}
