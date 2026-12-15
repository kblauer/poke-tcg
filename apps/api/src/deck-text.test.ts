// Text deck lists (deck-text.ts): every pack set's id is a set code, so a later generation's cards import by set and number.
import { PACK_SETS } from '@poke-tcg/campaign';
import { describe, expect, it } from 'vitest';
import { parseDeckText } from './deck-text.js';

describe('parseDeckText set codes', () => {
  // Generations' TCGdex id is Gym Heroes' decklist code (G1, which stays Gym Heroes'): Generations is GEN.
  it.each(PACK_SETS.filter((id) => id !== 'g1'))('"%s" resolves to its own set', (id) => {
    for (const code of [id, id.toUpperCase()]) {
      const parsed = parseDeckText(`4 Pikachu ${code} 74`);
      expect(parsed && 'lines' in parsed ? parsed.lines[0] : parsed, code).toMatchObject({ name: 'Pikachu', setId: id, number: '74' });
    }
  });

  it('reads G1 as Gym Heroes and GEN as Generations', () => {
    expect(parseDeckText('4 Pikachu G1 74')).toMatchObject({ lines: [{ setId: 'gym1' }] });
    expect(parseDeckText('4 Pikachu GEN 26')).toMatchObject({ lines: [{ setId: 'g1' }] });
  });

  it('reads the Sun & Moon series codes, and HIF SV numbers as the Shiny Vault', () => {
    expect(parseDeckText('4 Zoroark-GX SLG 53')).toMatchObject({ lines: [{ setId: 'sm3.5' }] });
    expect(parseDeckText('2 Tapu Lele-GX GRI 60')).toMatchObject({ lines: [{ setId: 'sm2', number: '60' }] });
    expect(parseDeckText('1 Charizard-GX HIF 9')).toMatchObject({ lines: [{ setId: 'sm115', number: '9' }] });
    expect(parseDeckText('1 Charizard-GX HIF SV49')).toMatchObject({ lines: [{ setId: 'sma', number: 'SV49' }] });
  });

  it('keeps the decklist sites\' codes, and takes an unknown code for part of the name', () => {
    expect(parseDeckText('4 Lickitung JU 38')).toEqual({ lines: [{ line: '4 Lickitung JU 38', quantity: 4, name: 'Lickitung', setId: 'base2', number: '38' }] });
    expect(parseDeckText('4 Lickitung ZZ 38')).toEqual({ lines: [{ line: '4 Lickitung ZZ 38', quantity: 4, name: 'Lickitung ZZ 38' }] });
  });
});
