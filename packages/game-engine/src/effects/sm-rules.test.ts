import { describe, expect, it } from 'vitest';
import { givesTwoPrizes, isGXAttack, isPokemonGX, isPrismStar, isUltraBeast, namesMatch, prizesFor, type CardDef, type CardLibrary } from '../cards.js';
import { applyAction, createGame, getPlayerView, hasExtraEnergy, performCopiedAttack, type CardInstance, type GameState, type InPlayPokemon } from '../index.js';
import { cpuFor, runCpu } from '../cpu/index.js';
import { toDiscard } from '../status.js';
import { act, C, CARDS, duel, flips, id, L, mon, P } from './test-kit.js';

// Generation 7's shared rules (README: Generation 7, issue #311 step 2): Pokémon-GX and their GX attack, TAG TEAMs, Prism
// Star cards and the Lost Zone. The cards' own effects are step 3's.
const ash = (s: GameState) => s.players.ash!;
const misty = (s: GameState) => s.players.misty!;

const CARD_DEFS: CardDef[] = [
  mon('smt-gx', 'Tapu Koko-GX', L, 170, [['Jab', [C], 20], ['Tapu Thunder-GX', [C], 50]], { pokemonGX: true }),
  mon('smt-gx2', 'Lycanroc-GX', C, 200, [['Bite', [C], 10], ['Dangerous Rogue-GX', [C], 60]], { pokemonGX: true }),
  mon('smt-gx0', 'Tapu Lele-GX', P, 170, [['Jab', [C], 20], ['Tapu Cure-GX', [C], 0]], { pokemonGX: true }),
  mon('smt-tag', 'Pikachu & Zekrom-GX', L, 240, [['Full Blitz', [C], 150]], { pokemonGX: true, tagTeam: true }),
  mon('smt-beast', 'Buzzwole-GX', C, 190, [['Jet Punch', [C], 30]], { pokemonGX: true, ultraBeast: true }),
  mon('smt-plain', 'Rowlet', C, 60, [['Peck', [C], 20]]),
  mon('smt-big', 'Groudon', C, 250, [['Quake', [C], 300]]),
  mon('smt-prism', 'Lunala ◇', P, 160, [['Moongeist Beam', [C], 20]], { prismStar: true }),
  { id: 'smt-boost', kind: 'energy', name: 'Super Boost Energy ◇', imageUrl: null, energyType: 'colorless', basic: false, prismStar: true },
];
const LIB: CardLibrary = {
  ...CARDS,
  ...Object.fromEntries(CARD_DEFS.map((d) => [d.id, d])),
  // A Prism Star Supporter and Stadium, as the test kit's Professor Juniper and Lucky Stadium (their effects are those cards').
  [id('juniper')]: { ...CARDS[id('juniper')]!, prismStar: true },
  [id('luckystadium')]: { ...CARDS[id('luckystadium')]!, prismStar: true },
};

let n = 0;
/** A card as createGame makes it: a Prism Star card marked (CardInstance's `prismStar`). */
const card = (defId: string): CardInstance => ({ uid: `${defId}#${n++}`, defId, ...(LIB[defId]!.prismStar && { prismStar: true as const }) });
const put = (defId: string, energy: string[] = []): InPlayPokemon => ({ card: card(defId), evolvedFrom: [], damage: 0, energy: energy.map(card), playedTurn: 0 });
const hand = (s: GameState, player: string, defId: string) => {
  const c = card(defId);
  s.players[player]!.hand.push(c);
  return c.uid;
};
/** Ash's `attacker` against Misty's `defender` (card ids), on Ash's turn 3, with empty hands and a Benched Rowlet for Misty. */
function game(attacker: string, defender: string, opts: { energy?: string[]; defenderEnergy?: string[]; bench?: string[]; oppBench?: string[] } = {}): GameState {
  const s = duel('charmander', 'charmander');
  s.cards = LIB;
  ash(s).hand = [];
  misty(s).hand = [];
  ash(s).active = put(attacker, opts.energy ?? ['psychic']);
  misty(s).active = put(defender, opts.defenderEnergy);
  (opts.bench ?? []).forEach((d, i) => (ash(s).bench[i] = put(d)));
  (opts.oppBench ?? ['smt-plain']).forEach((d, i) => (misty(s).bench[i] = put(d)));
  return s;
}
const attack = (s: GameState, attackIndex: number) => applyAction(s, 'ash', { type: 'ATTACK', attackIndex });

describe('Pokémon-GX and TAG TEAM Pokémon-GX', () => {
  it('give up 2 and 3 Prize cards when Knocked Out; any other Pokémon 1', () => {
    for (const [defender, taken] of [['smt-gx', 2], ['smt-tag', 3], ['smt-plain', 1]] as const) {
      const s = game('smt-big', defender);
      const after = act(s, 'ash', { type: 'ATTACK', attackIndex: 0 });
      expect(ash(s).prizes.length - ash(after).prizes.length, defender).toBe(taken);
    }
  });

  it("are a kind of their own: neither Pokémon-EX nor Pokémon-ex, nor named as their Pokémon", () => {
    const gx = LIB['smt-gx']!;
    expect([isPokemonGX(gx), givesTwoPrizes(gx), prizesFor(gx), prizesFor(LIB['smt-tag']!)]).toEqual([true, true, 2, 3]);
    expect(gx.kind === 'pokemon' && (!!gx.pokemonEX || !!gx.ex)).toBe(false);
    expect(isPokemonGX(CARDS[id('mewtwoEX')]!)).toBe(false);
    expect(namesMatch('Tapu Koko-GX', 'Tapu Koko')).toBe(false);
    expect(namesMatch('Tapu Koko', 'Tapu Koko-GX')).toBe(false);
  });

  it("a Prism Star Pokémon counts as its Pokémon for effects that name it, as a Gold Star's does (the user's, 2026-12-15)", () => {
    expect([namesMatch('Lunala ◇', 'Lunala'), namesMatch('Lunala', 'Lunala ◇'), namesMatch('Lunala ◇', 'Solgaleo')]).toEqual([true, true, false]);
  });

  it('Ultra Beasts are only a mark', () => {
    expect([isUltraBeast(LIB['smt-beast']!), isUltraBeast(LIB['smt-gx']!)]).toEqual([true, false]);
  });
});

describe('the GX attack', () => {
  it('is named "…-GX" (TCGdex writes one without the hyphen)', () => {
    expect(['Tapu Thunder-GX', 'Destructive Drake GX', 'Jab', 'GXtreme'].map((name) => isGXAttack({ name }))).toEqual([true, true, false, false]);
  });

  it("turns the player's GX marker over, shown to both players; their other GX attacks are refused, whichever Pokémon's", () => {
    const s = game('smt-gx', 'smt-big', { bench: ['smt-gx2'] });
    const used = act(s, 'ash', { type: 'ATTACK', attackIndex: 1 });
    expect(ash(used).gxUsed).toBe(true);
    expect(getPlayerView(used, 'ash').self.gxUsed).toBe(true);
    expect(getPlayerView(used, 'misty').opponent.gxUsed).toBe(true);
    expect(getPlayerView(used, 'misty').self.gxUsed).toBeUndefined();

    const later = game('smt-gx', 'smt-big', { bench: ['smt-gx2'] });
    ash(later).gxUsed = true;
    expect(attack(later, 1)).toEqual({ ok: false, error: "You've already used a GX attack this game" });
    expect(attack(later, 0).ok).toBe(true);
    ash(later).active = put('smt-gx2', ['psychic']);
    expect(attack(later, 1).ok).toBe(false);
  });

  it("each player has their own marker", () => {
    const s = game('smt-gx', 'smt-gx', { defenderEnergy: ['psychic'] });
    ash(s).gxUsed = true;
    Object.assign(s, { currentPlayer: 'misty' });
    expect(applyAction(s, 'misty', { type: 'ATTACK', attackIndex: 1 }).ok).toBe(true);
  });

  it("copied (Metronome, Skill Hack…): refused once the marker is turned, and turns it when used (the user's, 2026-12-15)", () => {
    const thunder = (LIB['smt-gx'] as Extract<CardDef, { kind: 'pokemon' }>).attacks[1]!;
    const fresh = game('smt-plain', 'smt-big');
    performCopiedAttack(fresh, thunder, 'smt-gx');
    expect(misty(fresh).active!.damage).toBe(50);
    expect(ash(fresh).gxUsed).toBe(true);
    const used = game('smt-plain', 'smt-big');
    ash(used).gxUsed = true;
    performCopiedAttack(used, thunder, 'smt-gx');
    expect(misty(used).active!.damage).toBe(0);
    expect(used.log!.map((l) => l.text)).toContain("Tapu Thunder-GX did nothing: you've already used a GX attack this game.");
    // A copied attack that isn't a GX attack doesn't touch the marker.
    const jab = game('smt-plain', 'smt-big');
    performCopiedAttack(jab, (LIB['smt-gx'] as Extract<CardDef, { kind: 'pokemon' }>).attacks[0]!, 'smt-gx');
    expect([misty(jab).active!.damage, ash(jab).gxUsed]).toEqual([20, undefined]);
  });

  it('is used even when a Confused tails stops it', () => {
    const s = game('smt-gx', 'smt-big');
    ash(s).active!.condition = 'confused';
    const after = act(flips(s, false), 'ash', { type: 'ATTACK', attackIndex: 1 });
    expect(ash(after).active!.damage).toBe(30);
    expect(ash(after).gxUsed).toBe(true);
  });
});

describe('the CPUs and the GX attack', () => {
  const lastAttack = (s: GameState, difficulty: 'trainer' | 'gymLeader') => runCpu(s, 'ash', cpuFor(difficulty)).actions.find((a) => a.type === 'ATTACK');

  it('use it when it does the most damage, but Knock Out with another attack when they can', () => {
    for (const difficulty of ['trainer', 'gymLeader'] as const) {
      // Jab 20, Tapu Thunder-GX 50 against Groudon's 250 HP: the GX attack is the best.
      expect(lastAttack(game('smt-gx', 'smt-big'), difficulty), difficulty).toMatchObject({ attackIndex: 1 });
      // 20 HP left: Jab Knocks Out, so the GX attack is kept.
      const s = game('smt-gx', 'smt-plain');
      misty(s).active!.damage = 40;
      expect(lastAttack(s, difficulty), difficulty).toMatchObject({ attackIndex: 0 });
    }
  });

  it('never spend it on no damage, nor once it is used', () => {
    for (const difficulty of ['trainer', 'gymLeader'] as const) {
      expect(lastAttack(game('smt-gx0', 'smt-big'), difficulty), difficulty).toMatchObject({ attackIndex: 0 });
      const used = game('smt-gx', 'smt-big');
      ash(used).gxUsed = true;
      expect(lastAttack(used, difficulty), difficulty).toMatchObject({ attackIndex: 0 });
    }
  });
});

describe("TAG TEAM GX attacks' extra Energy (hasExtraEnergy)", () => {
  it("counts only the Energy beyond the attack's cost, by type, as a cost is paid", () => {
    const p = put('smt-tag', ['fire', 'fire', 'water']);
    const extra = (more: ('fire' | 'water' | 'colorless')[]) => hasExtraEnergy(p, ['fire'], more, LIB);
    expect([extra(['fire']), extra(['fire', 'fire']), extra(['water']), extra(['colorless', 'colorless']), extra(['colorless', 'colorless', 'colorless'])]).toEqual([true, false, true, true, false]);
  });
});

describe('Prism Star cards and the Lost Zone', () => {
  it('toDiscard puts a Prism Star card in the Lost Zone and any other in the discard pile', () => {
    const player = { discard: [] as CardInstance[], lostZone: undefined as CardInstance[] | undefined };
    const lunala = card('smt-prism');
    const rowlet = card('smt-plain');
    toDiscard(player, lunala, rowlet);
    expect([player.discard, player.lostZone]).toEqual([[rowlet], [lunala]]);
  });

  it('createGame marks every Prism Star card in a deck', () => {
    const deck = [...Array<string>(20).fill(id('charmander')), 'smt-prism', 'smt-boost'];
    const s = createGame({ id: 'ash', deck }, { id: 'misty', deck }, 1, LIB);
    const all = Object.values(s.players).flatMap((p) => [...p.deck, ...p.hand, ...p.prizes]);
    expect(all.filter((c) => c.prismStar).map((c) => c.defId).sort()).toEqual(['smt-boost', 'smt-boost', 'smt-prism', 'smt-prism']);
    expect(all.filter((c) => !c.prismStar).every((c) => !isPrismStar(LIB[c.defId]!))).toBe(true);
  });

  it('Knocked Out, a Prism Star Pokémon goes to the Lost Zone, the cards attached to it to the discard pile', () => {
    const s = game('smt-big', 'smt-prism', { defenderEnergy: ['psychic'] });
    const after = act(s, 'ash', { type: 'ATTACK', attackIndex: 0 });
    expect(misty(after).lostZone!.map((c) => c.defId)).toEqual(['smt-prism']);
    expect(misty(after).discard.map((c) => c.defId)).toEqual(['psychic']);
    expect(getPlayerView(after, 'ash').opponent.lostZone!.map((c) => c.defId)).toEqual(['smt-prism']);
  });

  it('a Prism Star Supporter goes to the Lost Zone once played; the hand it discards to the discard pile', () => {
    const s = game('smt-plain', 'smt-plain');
    hand(s, 'ash', 'fire');
    const after = act(s, 'ash', { type: 'PLAY_TRAINER', cardUid: hand(s, 'ash', id('juniper')), choices: {} });
    expect(ash(after).lostZone!.map((c) => c.defId)).toEqual([id('juniper')]);
    expect(ash(after).discard.map((c) => c.defId)).toEqual(['fire']);
  });

  it('a Prism Star Stadium replaced goes to its owner\'s Lost Zone', () => {
    const s = game('smt-plain', 'smt-plain');
    s.stadium = { card: card(id('luckystadium')), owner: 'misty' };
    const after = act(s, 'ash', { type: 'PLAY_TRAINER', cardUid: hand(s, 'ash', id('pokemontower')), choices: {} });
    expect(misty(after).lostZone!.map((c) => c.defId)).toEqual([id('luckystadium')]);
    expect(misty(after).discard).toEqual([]);
  });

  it('a Prism Star Energy card discarded to retreat goes to the Lost Zone', () => {
    const s = game('smt-plain', 'smt-plain', { energy: ['smt-boost'], bench: ['smt-plain'] });
    const boost = ash(s).active!.energy[0]!.uid;
    const after = act(s, 'ash', { type: 'RETREAT', slot: 0, energyUids: [boost] });
    expect(ash(after).lostZone!.map((c) => c.uid)).toEqual([boost]);
    expect(ash(after).discard).toEqual([]);
  });
});
