// The wild slots' odds with a floor (the user's, 2026-11-30: no Pokémon under 5% of a table's encounters, so none takes
// hours of grinding to meet; Route 38's Snubbull was 1%): every region's land, water and rod tables, Kanto's by
// FireRed's odds, Johto's by HGSS's, Hoenn's by Emerald's, raised where a Pokémon's slots come to less.
import { int, type Rng } from '@poke-tcg/campaign';

/** The least share of a table's encounters any Pokémon on it has, in percent (its extra slots' are EXTRA_PERCENT each). */
export const MIN_ENCOUNTER_PERCENT = 5;

/** The weighted roll's resolution: weights are rolled as parts of this. */
const SCALE = 1_000_000;

/**
 * The slots' weights (each variant's summing to 1), no Pokémon under MIN_ENCOUNTER_PERCENT of the table's encounters:
 * `odds` the game's slot odds (out of 100), `variants` each version's Pokémon in those slots (FireRed's and LeafGreen's,
 * HeartGold's and SoulSilver's: met half the time each; one variant elsewhere), `extraPercent` the share its extra slots
 * take first. A Pokémon's share is the mean of its versions', so one only in LeafGreen gets twice the floor there. What a
 * Pokémon under the floor gains is taken from those above it, by how far above it they are (never below it themselves);
 * within a Pokémon its slots keep their odds to each other (their level ranges).
 */
export function slotWeights(odds: readonly number[], variants: readonly (readonly number[])[], extraPercent = 0): number[][] {
  const n = variants.length;
  const total = odds.reduce((a, b) => a + b, 0);
  const kinds = new Set(variants.flat());
  // The floor as a share of the slots' encounters (after the extra slots'), at most an even split.
  const floor = Math.min(MIN_ENCOUNTER_PERCENT / (100 - extraPercent), 1 / kinds.size);
  const shares = variants.map((ids) => {
    const s = new Map<number, number>();
    ids.forEach((id, i) => s.set(id, (s.get(id) ?? 0) + odds[i]! / total));
    return s;
  });
  const mean = (id: number) => shares.reduce((a, s) => a + (s.get(id) ?? 0), 0) / n;
  return variants.map((ids, v) => {
    const share = shares[v]!;
    const raise = new Map<number, number>();
    for (const id of share.keys()) {
      const need = floor - mean(id);
      if (need > 1e-12) raise.set(id, (need * n) / shares.filter((s) => s.has(id)).length);
    }
    const wanted = [...raise.values()].reduce((a, b) => a + b, 0);
    const donors = [...share].filter(([id, s]) => !raise.has(id) && s > floor);
    const room = donors.reduce((a, [, s]) => a + s - floor, 0);
    const scale = wanted > room ? room / Math.max(wanted, 1e-12) : 1;
    const next = new Map(share);
    for (const [id, r] of raise) next.set(id, share.get(id)! + r * scale);
    if (room > 0) for (const [id, s] of donors) next.set(id, s - ((s - floor) / room) * wanted * scale);
    return ids.map((id, i) => (next.get(id)! * odds[i]!) / total / share.get(id)!);
  });
}

/** A slot rolled by its weights (slotWeights'): one draw. */
export function rollWeighted(rng: Rng, weights: readonly number[]): number {
  let r = int(rng, SCALE) / SCALE;
  for (let i = 0; i < weights.length; i++) {
    r -= weights[i]!;
    if (r < 0) return i;
  }
  return weights.length - 1;
}
