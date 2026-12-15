// The Black & White series' ACE SPEC rule (README: Generation 5): a deck may hold only 1 ACE SPEC card, whatever its name,
// as the API's deck rules see a catalog row (ruleCard, from the campaign's isAceSpec).
import { isAceSpec } from '@poke-tcg/campaign';
import { deckProblems, type DeckRuleCard } from '@poke-tcg/shared';
import { describe, expect, it } from 'vitest';
import { ruleCard } from './routers/decks.js';

const trainer = (id: string, name: string) => ({ card: ruleCard({ name, kind: 'TRAINER', stage: null, data: {} }, id), quantity: 1 });
const basics: { card: DeckRuleCard; quantity: number } = { card: { name: 'Pikachu', kind: 'POKEMON', stage: 'Basic', basicEnergy: false }, quantity: 4 };
const energy: { card: DeckRuleCard; quantity: number } = { card: { name: 'Lightning Energy', kind: 'ENERGY', stage: null, basicEnergy: true }, quantity: 54 };

describe('ACE SPEC cards', () => {
  it('are the printed ones, reverse prints too', () => {
    expect(isAceSpec('bw7-137')).toBe(true); // Computer Search
    expect(isAceSpec('bw7-137-reverse')).toBe(true);
    expect(isAceSpec('bw9-108')).toBe(true); // Rock Guard
    expect(isAceSpec('base1-71')).toBe(false); // Base Set's Computer Search
  });

  it('a deck may hold 1, whatever its name', () => {
    expect(deckProblems([basics, { ...energy, quantity: 55 }, trainer('bw7-137', 'Computer Search')])).toEqual([]);
    expect(deckProblems([basics, energy, trainer('bw7-137', 'Computer Search'), trainer('bw8-128', 'Dowsing Machine')])).toContain('2 ACE SPEC cards: at most 1, whatever its name.');
  });
});

// Gen 7's Pokémon-GX and Prism Star cards (README: Generation 7): marked, and not playable until step 2's rules are in.
describe('Pokémon-GX and Prism Star cards', () => {
  it("make a deck unplayable until Gen 7's shared rules are in", () => {
    const card = (name: string, kind: DeckRuleCard['kind'] = 'POKEMON') => ({ card: { name, kind, stage: kind === 'POKEMON' ? 'Basic' : null, basicEnergy: false }, quantity: 1 });
    expect(deckProblems([basics, { ...energy, quantity: 55 }, card('Tapu Lele-GX')])).toEqual(["Tapu Lele-GX: Pokémon-GX and Prism Star cards aren't in the game yet."]);
    expect(deckProblems([basics, { ...energy, quantity: 54 }, card('Pikachu & Zekrom-GX'), card('Cyrus ◇', 'TRAINER')])).toEqual(["Pikachu & Zekrom-GX, Cyrus ◇: Pokémon-GX and Prism Star cards aren't in the game yet."]);
    expect(deckProblems([basics, { ...energy, quantity: 55 }, card('Mewtwo-EX')])).toEqual([]);
  });
});
