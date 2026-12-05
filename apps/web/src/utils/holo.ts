// Maps our card data onto the attributes the holo card styles (src/styles/holo) select on.
import type { HoloPattern } from '@poke-tcg/campaign';

/** What the holo styles need to know about a card. Accepts both catalog and engine card shapes. */
export interface HoloSource {
  /** TCGdex id, e.g. "base1-4". */
  id: string;
  /** Pokémon-ex are named "… ex" (their foil covers the border too). */
  name?: string;
  kind: string;
  stage: string | null;
  type: string | null;
  rarity?: string | null;
  holo?: boolean;
  /** Galaxy foil: around the art (a few promos and Southern Islands), or in it on a holo (Gen 1's, Gen 2's and Gen 3's holo Pokémon). */
  galaxy?: boolean;
  /** Holo Energy: the library style it's shown in (its data-* attributes). */
  holoEnergy?: { rarity: string; trainerGallery?: boolean; supertype?: string; subtypes?: string } | null;
  /** A reverse-holo print (EX sets, id "<card id>-reverse"): foil everywhere but the art window. */
  reverseHolo?: boolean;
}

export interface HoloAttributes {
  /** Space-separated lowercase types, used as classes (sets the glow colour). */
  types: string;
  rarity: string;
  supertype: string;
  subtypes: string;
  set: string;
  number: string;
  /** Card layout the tuning in wotc.css applies to: classic (Base–Neo), e-Card, or EX (Generation 3). */
  era: 'wotc' | 'ecard' | 'ex' | 'dp' | 'hgss' | 'bw';
  /** A Pokémon-ex (data-pokemon-ex): its foil covers the art and the border around the card (wotc.css). */
  pokemonEx: boolean;
  /** A Black & White Pokémon-EX ("Shaymin-EX"): foil across the whole card (wotc.css). */
  pokemonEX: boolean;
  /**
   * Foil across the whole card (data-full-card, wotc.css): a Black & White Pokémon-EX, a Pokémon LEGEND's half, whose
   * art fills the card (the user's, 2026-11-28: Entei & Raikou LEGEND's foil was the HGSS art window's), and Black & White's
   * full art, secret rare and Radiant Collection prints (`BW_FULL_ART`).
   */
  fullCard: boolean;
  /** The Trainer Gallery styles (data-trainer-gallery). */
  trainerGallery: boolean;
  /** A holo Energy (data-holo-energy): its style covers the whole card, nothing masked out (wotc.css). */
  holoEnergy: boolean;
  /** Galaxy foil in the art window (data-galaxy-art): Gen 1's, Gen 2's and Gen 3's holo Pokémon, rather than around the art. */
  galaxyArt: boolean;
  /**
   * A galaxy-art holo's mask (public/holo-masks/<card id>.png, made by tools/holo-masks): the foil shows only where it's
   * opaque, off the Pokémon.
   */
  mask: string | null;
}

/**
 * A set's card layout (wotc.css, flair-border.css): classic (Base–Neo), e-Card, EX (Generation 3), Diamond & Pearl
 * (with Platinum and the DP promos), HeartGold & SoulSilver (with Call of Legends and the HGSS promos), or Black & White
 * (with Dragon Vault).
 */
export const setEra = (set: string): HoloAttributes['era'] =>
  set.startsWith('ecard') ? 'ecard' : /^ex\d/.test(set) ? 'ex' : /^(dp|pl)/.test(set) ? 'dp' : /^(hgss|col)/.test(set) ? 'hgss' : /^(bw|dv)/.test(set) ? 'bw' : 'wotc';

/**
 * Black & White's full art and secret rare prints (TCGdex's Ultra Rare and Secret Rare: the full art Pokémon and
 * Supporters, the shiny Pokémon, the gold Items), the end of each set from these numbers on, and Legendary Treasures'
 * Radiant Collection (RC1–RC25): foil across the whole card, their art filling it (the user's, 2026-12-05: Zekrom 114/114's
 * foil was the art window's).
 */
const BW_FULL_ART: Record<string, number> = { bw1: 113, bw2: 97, bw3: 97, bw4: 94, bw5: 103, bw6: 119, bw7: 141, bw8: 131, bw9: 109, bw10: 96, bw11: 114 };
const bwFullArt = (set: string, number: string) => (set === 'bw11' && /^rc/i.test(number)) || (/^\d+$/.test(number) && Number(number) >= (BW_FULL_ART[set] ?? Infinity));

const SUBTYPES: Record<string, string> = { basic: 'basic', baby: 'basic', stage1: 'stage 1', stage2: 'stage 2', 'level-up': 'level-up' };

/**
 * `pattern`: a holo pattern the player bought for the card (card flair, `usePattern`), shown instead of its own: the
 * library style's attributes as a holo Energy's, but in the card's own shapes (the era's art window), not the whole card.
 */
export function holoAttributes(card: HoloSource, pattern?: HoloPattern | null): HoloAttributes {
  // A holo Energy's id is its Energy card's with "-holo-<style>" after it; a reverse holo's with "-reverse".
  const id = card.holoEnergy ? card.id.replace(/-holo-[a-z-]+$/, '') : card.id.replace(/-reverse$/, '');
  const split = id.lastIndexOf('-');
  const set = id.slice(0, split);
  const kind = card.kind.toLowerCase();
  const style = card.holoEnergy ?? pattern ?? null;
  // The galaxy foil around the art is on reverse-only prints (not holo); a holo with the galaxy foil has it in the art.
  const galaxyArt = !style && !!card.galaxy && !!card.holo;
  return {
    types: card.type?.toLowerCase() ?? '',
    rarity: style ? style.rarity : card.reverseHolo ? 'reverse holo' : card.galaxy ? 'rare holo cosmos' : card.holo ? 'rare holo' : (card.rarity ?? 'common').toLowerCase(),
    supertype: style?.supertype ?? (kind === 'pokemon' ? 'pokémon' : kind),
    // WOTC Trainers have no subtype; "item" picks the Trainer art-window shape.
    subtypes: style?.subtypes ?? (kind === 'pokemon' ? (SUBTYPES[card.stage?.toLowerCase() ?? ''] ?? 'basic') : kind === 'trainer' ? 'item' : 'basic'),
    set,
    number: id.slice(split + 1).toLowerCase(),
    era: setEra(set),
    pokemonEx: kind === 'pokemon' && / ex$/.test(card.name ?? ''),
    pokemonEX: kind === 'pokemon' && /-EX$/.test(card.name ?? ''),
    fullCard: (kind === 'pokemon' && /(-EX| LEGEND)$/.test(card.name ?? '')) || bwFullArt(set, id.slice(split + 1)),
    trainerGallery: style?.trainerGallery ?? false,
    holoEnergy: !!card.holoEnergy,
    galaxyArt,
    mask: galaxyArt ? `/holo-masks/${id}.png` : null,
  };
}
