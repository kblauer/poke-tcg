// The cards a run can use: every card the engine plays fully (cardImplemented), from the sets whose
// effects are done. The API builds it from the catalog (apps/api/src/pool.ts); here it's just data.
import { isBasicEnergy, type CardDef, type EnergyType } from '@poke-tcg/game-engine';

export type Rarity = 'common' | 'uncommon' | 'rare' | 'holo';

export interface PoolCard {
  def: CardDef;
  rarity: Rarity;
}

/** Gen 1 runs' sets, whose card effects the engine has (Base Set, Jungle, Fossil, Wizards promos, Base Set 2, Team Rocket, Gym Heroes, Gym Challenge, Legendary Collection). */
export const POOL_SETS = ['base1', 'base2', 'base3', 'basep', 'base4', 'base5', 'gym1', 'gym2', 'lc'];

/**
 * Gen 2 runs' sets (agreed with the user): Neo Genesis to Skyridge, with Southern Islands but not Legendary Collection
 * (its Gen 1 reprints, in Gen 1's: agreed). Every one's card effects are done (GEN2_DONE_SETS, Generation `implementedSets`).
 */
export const GEN2_SETS = ['neo1', 'neo2', 'si1', 'neo3', 'neo4', 'ecard1', 'ecard2', 'ecard3'];

/** Generation 3's EX sets, EX Ruby & Sapphire to EX Power Keepers, in release order: Gen 3 (Hoenn) runs' sets and packs. */
export const EX_SETS = ['ex1', 'ex2', 'ex3', 'ex4', 'ex5', 'ex6', 'ex7', 'ex8', 'ex9', 'ex10', 'ex11', 'ex12', 'ex13', 'ex14', 'ex15', 'ex16'];

/** Gen 3 runs' sets: the EX sets, every one's card effects done (Gen 3 runs take the cards the engine plays fully). */
export const GEN3_SETS = EX_SETS;
export const GEN3_DONE_SETS = EX_SETS;

/** The Diamond & Pearl series with its Black Star Promos, and the Platinum series, in release order. */
export const DP_SETS = ['dp1', 'dpp', 'dp2', 'dp3', 'dp4', 'dp5', 'dp6', 'dp7', 'pl1', 'pl2', 'pl3', 'pl4'];

/** The HeartGold & SoulSilver series with its Black Star Promos, and Call of Legends, in release order. */
export const HGSS_SETS = ['hgss1', 'hgssp', 'hgss2', 'hgss3', 'hgss4', 'col1'];

/**
 * Generation 4's sets, in release order: the Diamond & Pearl and Platinum series, then HGSS's (in Gen 4 runs only, not
 * Gen 2's: the user's, 2026-10-24): Gen 4 (Sinnoh) runs' sets and packs, every one's card effects done.
 */
export const GEN4_SETS = [...DP_SETS, ...HGSS_SETS];
export const GEN4_DONE_SETS = GEN4_SETS;

/**
 * Generation 5's sets (Unova), in release order: the Black & White series, Black & White to Legendary Treasures with
 * Dragon Vault (the user's list, 2026-10-26, on the `gen-5-packs` branch; not the BW Black Star Promos): Gen 5 (Unova)
 * runs' sets and packs (issue #231), every one's card effects done (but Sigilyph's Toolbox, which cardImplemented leaves out).
 */
export const GEN5_SETS = ['bw1', 'bw2', 'bw3', 'bw4', 'bw5', 'bw6', 'dv1', 'bw7', 'bw8', 'bw9', 'bw10', 'bw11'];
export const GEN5_DONE_SETS = GEN5_SETS;

/**
 * Generation 6's sets (Kalos), in release order: the XY series, the Kalos Starter Set to Evolutions with Double Crisis,
 * Generations and the XY Black Star Promos (every one the user's, 2026-12-13, issue #300, on the `gen-6-packs` branch).
 * Gen 6 (Kalos) runs' sets and packs (issue #305), every one's card effects done (but the few cards cardImplemented leaves out).
 */
export const GEN6_SETS = ['xy0', 'xyp', 'xy1', 'xy2', 'xy3', 'xy4', 'xy5', 'dc1', 'xy6', 'xy7', 'xy8', 'xy9', 'g1', 'xy10', 'xy11', 'xy12'];
export const GEN6_DONE_SETS = GEN6_SETS;

/**
 * Generation 7's sets (Alola), in release order: TCGdex's `sm` series, the SM Black Star Promos, Sun & Moon to Cosmic
 * Eclipse with Detective Pikachu and Hidden Fates with its Shiny Vault (every one the user's, 2026-12-15, issue #311, on
 * the `gen-7-packs` branch). Shining Legends (`sm3.5`) and Dragon Majesty (`sm7.5`) are the user's too, but TCGdex has
 * no images of their cards, so they aren't in the snapshot (fetch-tcgdex.ts's GEN7_SETS has them) until it has. Their
 * packs only for now, locked until Gen 7 runs exist (UPCOMING_PACKS); every one's card effects done.
 */
export const GEN7_SETS = ['smp', 'sm1', 'sm2', 'sm3', 'sm4', 'sm5', 'sm6', 'sm7', 'sm8', 'sm9', 'det1', 'sm10', 'sm11', 'sm115', 'sma', 'sm12'];

/** The Gen 2 sets whose card effects the engine has (every one of them now): Gen 2 runs take only the cards it plays fully from these. */
export const GEN2_DONE_SETS = GEN2_SETS;

/** Basic Energy card ids (Base Set printings) by type, and Double Colorless Energy: Gen 1's. */
export const BASIC_ENERGY: Partial<Record<EnergyType, string>> = {
  grass: 'base1-99',
  fire: 'base1-98',
  water: 'base1-102',
  lightning: 'base1-100',
  psychic: 'base1-101',
  fighting: 'base1-97',
};
export const DOUBLE_COLORLESS = 'base1-96';

/** Gen 2's basic Energy (Neo Genesis printings). Gen 2 has no Double Colorless. */
export const GEN2_BASIC_ENERGY: Partial<Record<EnergyType, string>> = {
  grass: 'neo1-108',
  fire: 'neo1-107',
  water: 'neo1-111',
  lightning: 'neo1-109',
  psychic: 'neo1-110',
  fighting: 'neo1-106',
};

/** Gen 3's basic Energy (EX Ruby & Sapphire printings). Gen 3 has no Double Colorless. */
export const GEN3_BASIC_ENERGY: Partial<Record<EnergyType, string>> = {
  grass: 'ex1-104',
  fire: 'ex1-108',
  water: 'ex1-106',
  lightning: 'ex1-109',
  psychic: 'ex1-107',
  fighting: 'ex1-105',
};

/**
 * Gen 4's basic Energy (Diamond & Pearl printings), basic Darkness and Metal Energy too, which the Diamond & Pearl sets
 * print; and Double Colorless Energy (HeartGold & SoulSilver's).
 */
export const GEN4_BASIC_ENERGY: Partial<Record<EnergyType, string>> = {
  grass: 'dp1-123',
  fire: 'dp1-124',
  water: 'dp1-125',
  lightning: 'dp1-126',
  psychic: 'dp1-127',
  fighting: 'dp1-128',
  darkness: 'dp1-129',
  metal: 'dp1-130',
};
export const GEN4_DOUBLE_COLORLESS = 'hgss1-103';

/**
 * Gen 5's basic Energy (Black & White printings), Darkness and Metal too; and Double Colorless Energy (Next Destinies').
 * The Dragon type has no basic Energy: Dragon Pokémon attack with other types' Energy.
 */
export const GEN5_BASIC_ENERGY: Partial<Record<EnergyType, string>> = {
  grass: 'bw1-105',
  fire: 'bw1-106',
  water: 'bw1-107',
  lightning: 'bw1-108',
  psychic: 'bw1-109',
  fighting: 'bw1-110',
  darkness: 'bw1-111',
  metal: 'bw1-112',
};
export const GEN5_DOUBLE_COLORLESS = 'bw4-92';

/** Gen 6's basic Energy (XY printings), Fairy's too (the user's, 2026-12-13: Fairy a type of its own, with its basic Energy). */
export const GEN6_BASIC_ENERGY: Partial<Record<EnergyType, string>> = {
  grass: 'xy1-132',
  fire: 'xy1-133',
  water: 'xy1-134',
  lightning: 'xy1-135',
  psychic: 'xy1-136',
  fighting: 'xy1-137',
  darkness: 'xy1-138',
  metal: 'xy1-139',
  fairy: 'xy1-140',
};
/** Gen 6's Double Colorless Energy (XY's). */
export const GEN6_DOUBLE_COLORLESS = 'xy1-130';

/** Gen 7's basic Energy (Sun & Moon's printings; the later sets' are secret rare gold prints). */
export const GEN7_BASIC_ENERGY: Partial<Record<EnergyType, string>> = {
  grass: 'sm1-164',
  fire: 'sm1-165',
  water: 'sm1-166',
  lightning: 'sm1-167',
  psychic: 'sm1-168',
  fighting: 'sm1-169',
  darkness: 'sm1-170',
  metal: 'sm1-171',
  fairy: 'sm1-172',
};
/** Gen 7's Double Colorless Energy (Sun & Moon's). */
export const GEN7_DOUBLE_COLORLESS = 'sm1-136';

/** Types with a basic Energy card, the ones decks are built around. */
export const DECK_TYPES = Object.keys(BASIC_ENERGY) as EnergyType[];

/** Card shop prices in ₱. */
export const PRICES: Record<Rarity, number> = { common: 40, uncommon: 80, rare: 150, holo: 250 };

/** How often each rarity comes up when a card is offered (gifts, rewards, shops, trades). */
const RARITY_WEIGHT: Record<Rarity, number> = { common: 10, uncommon: 6, rare: 3, holo: 1 };

export const rarityWeight = (c: PoolCard) => RARITY_WEIGHT[c.rarity];

/** Cards worth offering: Pokémon, Trainers and Double Colorless, not basic Energy. */
export const offerable = (pool: readonly PoolCard[]) => pool.filter((c) => !isBasicEnergy(c.def));

export const byId = (pool: readonly PoolCard[]) => new Map(pool.map((c) => [c.def.id, c]));

/** Card names compared without accents, spaces or case ('Pokémon Center' = 'pokemoncenter'). */
export const nameKey = (name: string) => name.normalize('NFD').replace(/[^a-zA-Z]/g, '').toLowerCase();
