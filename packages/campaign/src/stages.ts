// A Pokémon's stage where TCGdex gives none, or the wrong one: the seed's rule (packages/db/prisma/seed.ts, toCardRow), shared
// with the test pool (test-pool.ts) so the two write the same stage. No imports: the seed loads this file by its path.

/** The fields of a TCGdex card the stage is worked out from. */
export interface StagedCard {
  name: string;
  category: string;
  stage: string | null;
  evolveFrom: string | null;
}

/**
 * Stages and "Evolves from" TCGdex leaves out, by card id (checked against the printed card): Burning Shadows' rainbow
 * Charizard-GX has neither (printed Stage 2, from Charmeleon). The seed applies them with its other fixes (TCGDEX_FIXES).
 */
export const STAGE_FIXES: Record<string, { stage: string; evolveFrom: string }> = {
  'sm3-150': { stage: 'Stage2', evolveFrom: 'Charmeleon' },
};

/**
 * The printed name, the same in every set: Legendary Collection and the e-Card sets spell Nidoran "Nidoran ♀" (with a
 * space), unlike the earlier sets and the Nidorina and Nidorino that evolve from them. Owners' (Giovanni's Nidoran ♀)
 * keep theirs.
 */
export const printedName = (name: string) => name.replace(/^Nidoran ([♀♂])$/, 'Nidoran$1');

/** The printed stage of each Pokémon name: its first card's with a stage, as TCGdex gives it (the whole snapshot, before any fix), for catalogStage. */
export function printedStages(cards: readonly StagedCard[]): Map<string, string> {
  const stages = new Map<string, string>();
  for (const c of cards) if (c.category === 'Pokemon' && c.stage && !stages.has(printedName(c.name))) stages.set(printedName(c.name), c.stage);
  return stages;
}

/**
 * A card's stage as the catalog holds it. TCGdex has no stage for many Pokémon-ex (EX FireRed & LeafGreen on, e.g.
 * Blastoise ex) and Stage 2 Pokémon-GX (Unbroken Bonds' Blastoise-GX): no "Evolves from" makes it a Basic Pokémon,
 * otherwise it's a stage above the Pokémon it evolves from (Charizard ex from Charmeleon: Stage 2). In the EX sets it calls
 * some evolving Pokémon-ex Basic (EX Dragon's Ampharos ex, from Flaaffy): they get their stage the same way. (A Basic
 * Pokémon with "Evolves from" is right in the earlier sets: one that evolves from a Baby Pokémon.) `card` has its fixes
 * (STAGE_FIXES) applied; `stages` is printedStages of the whole snapshot.
 */
export function catalogStage(card: StagedCard, setId: string, stages: ReadonlyMap<string, string>): string | null {
  const exEvolving = card.stage === 'Basic' && !!card.evolveFrom && /^ex[0-9]+$/.test(setId);
  if (card.category !== 'Pokemon' || (card.stage && !exEvolving)) return card.stage;
  if (!card.evolveFrom) return 'Basic';
  return stages.get(printedName(card.evolveFrom)) === 'Stage1' ? 'Stage2' : 'Stage1';
}
