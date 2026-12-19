// Catalog cards in the browser (the whole catalog is loaded once): the `CatalogCard` type, types and stages, and
// the search and unlocked/locked filters the deck builder uses.
import type { AppRouter } from '@poke-tcg/api/router';
import { GENERATIONS } from '@poke-tcg/campaign';
import type { inferRouterOutputs } from '@trpc/server';

export type CatalogCard = inferRouterOutputs<AppRouter>['cards']['list'][number];

/** A card's name, with a holo Energy's style ("Fire Energy · Rainbow") or a reverse holo's ("Aron · Reverse Holo"). */
export const cardTitle = (card: Pick<CatalogCard, 'name' | 'holoEnergy'> & { reverseHolo?: boolean }) =>
  card.holoEnergy ? `${card.name} · ${card.holoEnergy.label}` : card.reverseHolo ? `${card.name} · Reverse Holo` : card.name;

/**
 * A version of another card, found only by gaining it: a holo Energy (of a basic Energy) or a reverse holo (of an EX card).
 * The Collection hides one until it's gained, and the numbers of cards collected leave them out (agreed with the user).
 */
export const isVersion = (card: Pick<CatalogCard, 'holoEnergy' | 'reverseHolo'>) => !!card.holoEnergy || card.reverseHolo;

export const CARD_TYPES = ['Grass', 'Fire', 'Water', 'Lightning', 'Psychic', 'Fighting', 'Darkness', 'Metal', 'Dragon', 'Fairy', 'Colorless'];

/** Stage labels. Trainers and Energy have no stage, so they get their own entries. */
export const STAGES = [
  { value: 'Baby', label: 'Baby' },
  { value: 'Basic', label: 'Basic' },
  { value: 'Stage1', label: 'Stage 1' },
  { value: 'Stage2', label: 'Stage 2' },
  { value: 'LEVEL-UP', label: 'LV.X' },
  { value: 'Trainer', label: 'Trainer' },
  { value: 'Energy', label: 'Energy' },
];

/** The card's entry in STAGES. */
export const stageOf = (card: CatalogCard) => (card.kind === 'POKEMON' ? card.stage : card.kind === 'TRAINER' ? 'Trainer' : 'Energy');

export const stageLabel = (card: CatalogCard) => STAGES.find((s) => s.value === stageOf(card))?.label ?? null;

/** Set names in release order, for the set filter. */
export const setNames = (cards: CatalogCard[]) => [...new Set([...cards].sort((a, b) => a.order - b.order).map((c) => c.setName))];

/** A generation's sets for the set filter: "Gen 1 · Kanto" and its set names in release order. */
export interface SetGroup {
  label: string;
  sets: string[];
}

/**
 * The sets by generation (GENERATIONS' `poolSets`), each in release order; sets in no generation
 * (the promos) last, under Other.
 */
export function setGroups(cards: CatalogCard[]): SetGroup[] {
  const ids = new Map(cards.map((c) => [c.setName, c.setId]));
  const groups = Object.entries(GENERATIONS).map(([id, g]) => ({ label: `Gen ${id} · ${g.region}`, sets: setNames(cards).filter((s) => g.poolSets.includes(ids.get(s)!)) }));
  const other = setNames(cards).filter((s) => !groups.some((g) => g.sets.includes(s)));
  return [...groups, ...(other.length ? [{ label: 'Other', sets: other }] : [])].filter((g) => g.sets.length);
}

/** Searching for this (or as much of it as 3 letters or more) finds every Stadium Trainer. */
const STADIUM = 'stadium';

/**
 * Text as searches compare it: lower-cased, its accents dropped, so "pokemon" finds "Pokémon" and "e" "é" (agreed
 * 2026-10-23). Fold both the search and what it's looked for in.
 */
export const foldText = (text: string) => text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();

/** Each card's name and attacks' names, folded (foldText) once and kept with the card: the catalog's cards live for the session. */
const searchTexts = new WeakMap<object, string>();

/** The card's name and its attacks' names, folded, one a line (a search, being one line, never spans two). */
function searchText(card: Pick<CatalogCard, 'name' | 'attacks'>) {
  let text = searchTexts.get(card);
  if (text === undefined) searchTexts.set(card, (text = [card.name, ...(card.attacks ?? [])].filter(Boolean).map((t) => foldText(t!)).join('\n')));
  return text;
}

/**
 * Whether the search text (already folded, foldText) is in the card's name or one of its attacks' names, or in its text
 * (`text`: the card's line of cards.texts, folded; while those are loading, names only), or names it a Stadium.
 */
export const matchesSearch = (card: Pick<CatalogCard, 'name' | 'attacks' | 'stadium'>, search: string, text?: string) =>
  searchText(card).includes(search) || !!text?.includes(search) || (card.stadium && search.length >= 3 && STADIUM.startsWith(search));

/** cards.texts folded (foldText), for matchesSearch's `text`. */
export const foldTexts = (texts: Record<string, string>) => new Map(Object.entries(texts).map(([id, text]) => [id, foldText(text)]));


/**
 * A Pokémon LEGEND half's other half, the two in the order their art joins (the user's, 2026-12-05: View connected art):
 * the halves are the set's two cards of that name one number apart, the lower on the left. Null for any other card, or
 * when the other half isn't in `byId` (the catalog).
 */
export function legendHalves<C extends Pick<CatalogCard, 'id' | 'name'>>(card: C, byId: ReadonlyMap<string, C> | null): [C, C] | null {
  const match = / LEGEND$/.test(card.name) && /^(.+)-(\d+)$/.exec(card.id);
  if (!match || !byId) return null;
  const [, set, n] = match;
  for (const other of [byId.get(`${set}-${Number(n) - 1}`), byId.get(`${set}-${Number(n) + 1}`)]) {
    if (other?.name === card.name) return Number(other.id.slice(set!.length + 1)) < Number(n) ? [other, card] : [card, other];
  }
  return null;
}
