// Deck lists as text, the way decklist sites and the online game write them: a line per card, "<copies> <name> <set
// code> <number>" ("4 Lickitung JU 38"), under optional section headers ("Pokémon: 15"). The set code and number are
// optional ("4 Lickitung" takes the earliest print of the name). Imported like a share code (decks.importCode).
import { PACK_SETS } from '@poke-tcg/campaign';
import { DECK_SIZE } from '@poke-tcg/shared';
import { catalogRows } from './cards.js';
import type { DeckList } from './deck-codes.js';

/** Set codes used by decklist sites (Limitless, the online game) and our own TCGdex ids, by TCGdex set id. */
const SET_CODES: Record<string, string[]> = {
  base1: ['BS', 'BS1', 'BASE'],
  base2: ['JU', 'JUN'],
  base3: ['FO', 'FOS'],
  base4: ['BS2', 'B2'],
  base5: ['TR', 'RO'],
  basep: ['WP', 'PR', 'PROMO', 'WBSP'],
  gym1: ['G1', 'GH'],
  gym2: ['G2', 'GC'],
  neo1: ['N1', 'NG'],
  neo2: ['N2'],
  si1: ['SI'],
  neo3: ['N3', 'NR'],
  neo4: ['N4'],
  lc: ['LC'],
  ecard1: ['EX', 'EXP'],
  ecard2: ['AQ'],
  ecard3: ['SK'],
  // The XY series (the online game's codes). Generations is GEN only: "G1" stays Gym Heroes', as decklist sites write it.
  xy0: ['KSS'],
  xyp: ['XYP', 'PR-XY'],
  xy1: ['XY'],
  xy2: ['FLF'],
  xy3: ['FFI'],
  xy4: ['PHF'],
  xy5: ['PRC'],
  dc1: ['DCR'],
  xy6: ['ROS'],
  xy7: ['AOR'],
  xy8: ['BKT'],
  xy9: ['BKP'],
  g1: ['GEN'],
  xy10: ['FCO'],
  xy11: ['STS'],
  xy12: ['EVO'],
  // The Sun & Moon series (the online game's codes). Hidden Fates' Shiny Vault is HIF too, by its SV numbers (parseDeckText).
  smp: ['SMP', 'PR-SM'],
  sm1: ['SUM'],
  sm2: ['GRI'],
  sm3: ['BUS'],
  'sm3.5': ['SLG'],
  sm4: ['CIN'],
  sm5: ['UPR'],
  sm6: ['FLI'],
  sm7: ['CES'],
  'sm7.5': ['DRM'],
  sm8: ['LOT'],
  sm9: ['TEU'],
  det1: ['DET'],
  sm10: ['UNB'],
  sm11: ['UNM'],
  sm115: ['HIF'],
  sm12: ['CEC'],
};

/**
 * A set code (any case) to its TCGdex set id: the codes above, each set's own id, and every pack set's id (the Generation 3 to 5
 * sets have no decklist code here, so "4 Pikachu ex1 74" and "dp1", "hgss1", "bw1" are the ids themselves; deck-text.test.ts checks every one).
 */
const SET_IDS = new Map([
  ...PACK_SETS.map((id) => [id.toUpperCase(), id] as const),
  ...Object.entries(SET_CODES).flatMap(([id, codes]) => [id, ...codes].map((code) => [code.toUpperCase(), id] as const)),
  // Gym Heroes' "G1" over Generations' TCGdex id (g1): Generations is GEN.
  ['G1', 'gym1'],
]);

/** One card line: copies, name, and the set and number when given. */
export interface DeckTextLine {
  line: string;
  quantity: number;
  name: string;
  setId?: string;
  number?: string;
}

/** "4 Lickitung JU 38", "4x Lickitung", "* 4 Lickitung JU 38" (the online game's export). */
const CARD_LINE = /^\*?\s*(\d{1,2})x?\s+(.+?)\s*$/i;
/** A set code and number at the end of a card's name ("JU 38", "AQ H1"). */
const SET_AND_NUMBER = /^(.+?)\s+([A-Za-z][A-Za-z0-9]{0,5})\s+([A-Za-z]{0,2}\d{1,3}[a-z]?)$/;

/**
 * The card lines of a text deck list, or null if it isn't one. Headers ("Pokémon: 15", "Total Cards: 60") and blank
 * lines are skipped; any other line that isn't a card is an error, given as the line.
 */
export function parseDeckText(text: string): { lines: DeckTextLine[] } | { error: string } | null {
  const lines: DeckTextLine[] = [];
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || /^[^\d*].*:\s*\d*$/.test(line) || line.startsWith('#')) continue;
    const card = CARD_LINE.exec(line);
    if (!card) return lines.length ? { error: `Not a card line: "${line}"` } : null;
    const [, copies = '', name = ''] = card;
    const quantity = Number(copies);
    if (quantity < 1 || quantity > DECK_SIZE) return { error: `Not a card line: "${line}"` };
    const [, setName = '', code = '', number = ''] = SET_AND_NUMBER.exec(name) ?? [];
    // Hidden Fates' Shiny Vault: "HIF SV49" is the Shiny Vault's card (TCGdex's set sma).
    const setId = SET_IDS.get(code.toUpperCase()) === 'sm115' && /^SV/i.test(number) ? 'sma' : SET_IDS.get(code.toUpperCase());
    lines.push(setId ? { line, quantity, name: setName, setId, number: number.toUpperCase() } : { line, quantity, name });
  }
  return lines.length ? { lines } : null;
}

/** A card name to compare by: no accents, case, punctuation or spaces ("Pokémon Center" = "pokemoncenter"). */
const nameKey = (name: string) =>
  name
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '');

/** A card number to compare by: no leading zeros ("038" = "38"). */
const numberKey = (number: string) => number.toUpperCase().replace(/^([A-Z]*)0+(?=\d)/, '$1');

/**
 * The deck a text list holds, its lines matched to the catalog: by set and number when the name there matches, otherwise
 * by name in that set, otherwise (no set given) the name's earliest print. `missing` lists the lines that match no card.
 */
export async function resolveDeckText(lines: DeckTextLine[]): Promise<{ deck: DeckList; missing: string[] }> {
  const keys = new Set(lines.map((l) => nameKey(l.name)));
  // The catalog as loaded once for the deck builder (catalogRows), not a query of every card per import.
  const rows = (await catalogRows())
    .filter((r) => keys.has(nameKey(r.name)))
    .sort((a, b) => (a.set.releaseDate?.getTime() ?? 0) - (b.set.releaseDate?.getTime() ?? 0) || Number.parseInt(a.localId) - Number.parseInt(b.localId) || a.id.localeCompare(b.id));
  const cards: DeckList['cards'] = [];
  const missing: string[] = [];
  for (const l of lines) {
    const named = rows.filter((r) => nameKey(r.name) === nameKey(l.name));
    const inSet = l.setId ? named.filter((r) => r.setId === l.setId) : named;
    const card = inSet.find((r) => l.number && numberKey(r.localId) === numberKey(l.number)) ?? inSet[0];
    if (!card) {
      missing.push(l.line);
      continue;
    }
    const entry = cards.find((c) => c.cardId === card.id);
    if (entry) entry.quantity += l.quantity;
    else cards.push({ cardId: card.id, quantity: l.quantity });
  }
  return { deck: { name: '', cards }, missing };
}
