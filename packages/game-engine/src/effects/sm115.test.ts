import { describe, expect, it } from 'vitest';
import type { CardDef, PokemonCardDef } from '../cards.js';
import { applyAction, type CardInstance, type GameState, type InPlayPokemon } from '../index.js';
import { act, attack, C, duel, F, FI, flips, G, L, mon, P, settles, W } from './test-kit.js';
import { attackEffect, powerEffect, trainerEffect } from './index.js';

const D = 'darkness' as const;
const Y = 'fairy' as const;

// Hidden Fates, its Shiny Vault and Detective Pikachu (README: Generation 7, step 3): sm115's, sma's and det1's attacks,
// Abilities and Trainers. The cards are set up here, keyed as the effect tables have them (an SM promo id where the card reprints it).
const ash = (s: GameState) => s.players.ash!;
const misty = (s: GameState) => s.players.misty!;

const LIB: Record<string, CardDef> = {};
const def = <T extends CardDef>(d: T) => ((LIB[d.id] = d), d);
const trainer = (id: string, name: string, extra: object = {}) => def({ id, kind: 'trainer', name, imageUrl: null, text: '', ...extra });
const power = (name: string) => ({ power: { name, text: '' } });

const starmie = def(mon('sm115-14', 'Starmie-GX', W, 190, [['Star Stream', [W], 40]], { stage: 'stage1', evolvesFrom: 'Staryu', pokemonGX: true }));
const zapdos = def(mon('sm115-24', 'Zapdos', L, 120, [['Hurricane Call', [C, C], 0]]));
const arbok = def(mon('sm115-27', 'Arbok', P, 120, [['Rocket Tail', [P, C, C], 50]], { stage: 'stage1', ...power('Last Pattern') }));
const weezing = def(mon('sm115-29', 'Weezing', P, 120, [['Tackle', [C], 40]], { stage: 'stage1', ...power('Surrender Now') }));
const mewtwo = def(mon('sm115-31', 'Mewtwo-GX', P, 180, [['Psycrush-GX', [P, P, C], 120]], { pokemonGX: true }));
const graveler = def(mon('sm115-34', 'Graveler', FI, 100, [['Mudslide', [FI, FI, C, C], 0]], { stage: 'stage1' }));
const mime = def(mon('sm115-43', 'Mr. Mime', Y, 90, [['Happy Mime', [Y], 0]]));
const birds = def(mon('sm115-44', 'Moltres & Zapdos & Articuno-GX', C, 300, [['Trinity Burn', [F, W, L, C], 210], ['Sky Legends-GX', [C], 0]], { pokemonGX: true, tagTeam: true }));
const onixGX = def(mon('test-onix-gx', 'Onix-GX', FI, 200, [['Hit', [C], 100]], { pokemonGX: true }));
const geodude = def(mon('test-geodude', 'Geodude', FI, 60, [['Hit', [C], 10]]));
const lapras = def(mon('test-lapras', 'Lapras', W, 110, [['Hit', [C], 10]]));
const quagsire = def(mon('sma-SV10', 'Quagsire', W, 120, [], { stage: 'stage1', evolvesFrom: 'Wooper', ...power('Wash Out') }));
const charmander = def(mon('test-charmander', 'Charmander', F, 60, [['Hit', [C], 10]]));
const charmeleon = def(mon('sma-SV7', 'Charmeleon', F, 80, [], { stage: 'stage1', evolvesFrom: 'Charmander', ...power('Burning Fighter') }));
const altaria = def(mon('sma-SV77', 'Altaria-GX', 'dragon', 200, [['Bright Tone', [Y, C], 50], ['Euphoria-GX', [Y, C], 0]], { stage: 'stage1', evolvesFrom: 'Swablu', pokemonGX: true }));
const ludicolo = def(mon('det1-2', 'Ludicolo', G, 140, [], { stage: 'stage2', ...power('Table Service') }));
const detMime = def(mon('det1-11', 'Mr. Mime', P, 80, [], power('Pantomime')));
const ditto = def(mon('det1-17', 'Ditto', C, 60, [['Copy Anything', [C], 0]]));
const target = def(mon('test-target', 'Target', C, 300, [['Hit', [C], 50], ['Big Hit', [C, C, C], 100]]));
const gxTarget = def(mon('test-gx', 'Big-GX', C, 250, [['Hit', [C], 20]], { pokemonGX: true }));
const plain = def(mon('test-plain', 'Plain', C, 200, [['Hit', [C], 20]]));
def({ id: 'darkness', kind: 'energy', name: 'Darkness Energy', imageUrl: null, energyType: D, basic: true });
def({ id: 'fairy', kind: 'energy', name: 'Fairy Energy', imageUrl: null, energyType: Y, basic: true });
const jessie = trainer('sm115-58', 'Jessie & James', { supporter: true });
const blaine = trainer('sm115-52', 'Blaine’s Last Stand', { supporter: true });
const pewter = trainer('sm115-54', 'Brock’s Pewter City Gym');
const cerulean = trainer('sm115-61', 'Misty’s Cerulean City Gym');
const brocksTraining = trainer('sm115-55', 'Brock’s Training', { supporter: true });
const waterCommand = trainer('sm115-63', 'Misty’s Water Command', { supporter: true });

let n = 0;
const card = (d: CardDef | { id: string }): CardInstance => ({ uid: `${d.id}-${n++}`, defId: d.id });
const poke = (d: PokemonCardDef, energy: string[] = []): InPlayPokemon => ({ card: card(d), evolvedFrom: [], damage: 0, energy: energy.map((e) => card({ id: e })), playedTurn: 0 });
function setup(attacker: PokemonCardDef, defender: PokemonCardDef, opts: { energy?: string[]; bench?: PokemonCardDef[]; oppBench?: PokemonCardDef[] } = {}): GameState {
  const s = duel('charmander', 'charmander');
  s.cards = { ...s.cards, ...LIB };
  ash(s).active = poke(attacker, opts.energy ?? ['psychic', 'psychic', 'psychic', 'psychic']);
  misty(s).active = poke(defender);
  (opts.bench ?? []).forEach((d, i) => (ash(s).bench[i] = poke(d)));
  (opts.oppBench ?? []).forEach((d, i) => (misty(s).bench[i] = poke(d)));
  return s;
}
const hand = (s: GameState, player: string, d: CardDef | { id: string }) => {
  const c = card(d);
  s.players[player]!.hand.push(c);
  return c.uid;
};
const stadium = (s: GameState, d: CardDef) => Object.assign(s, { stadium: { card: card(d), owner: 'ash' } });
const play = (s: GameState, cardUid: string, choices = {}, player = 'ash') => act(s, player, { type: 'PLAY_TRAINER', cardUid, choices });
const use = (s: GameState, source: 'active' | number, choices = {}, player = 'ash') => act(s, player, { type: 'USE_POWER', source, choices });

describe('Hidden Fates attacks', () => {
  it('Star Stream: 2 Water Energy cards from the discard pile to the Pokémon picked', () => {
    const s = setup(starmie, target, { energy: ['water'], bench: [lapras] });
    ash(s).discard = [card({ id: 'water' }), card({ id: 'water' }), card({ id: 'water' })];
    // The Water Energy cards are all the same card: attached at once (the same-card rule).
    const after = attack(s, 0, { ownTarget: 0 });
    expect([misty(after).active!.damage, ash(after).bench[0]!.energy.length, ash(after).discard.length]).toEqual([40, 2, 1]);
  });

  it('Hurricane Call: a Lightning Energy card for each heads, only to a Pokémon-GX or -EX', () => {
    const s = setup(zapdos, target, { energy: ['lightning', 'lightning'], bench: [gxTarget] });
    ash(s).deck = [card({ id: 'lightning' }), card({ id: 'lightning' }), card({ id: 'water' })];
    const asked = attack(flips(s, true, true, false, false), 0);
    // The Lightning Energy cards are the same card: the first is found at once, then where it goes is asked.
    expect(asked.pendingChoice).toMatchObject({ kind: 'attachCard', only: { gxOrEX: true }, next: { count: 1 } });
    for (const end of settles(asked)) expect([ash(end).active!.energy.length, ash(end).bench[0]!.energy.length <= 2]).toEqual([2, true]);
    // With no Pokémon-GX or -EX in play, nothing is searched.
    ash(s).bench[0] = null;
    expect(attack(flips(s, true, true, true, true), 0).pendingChoice).toBeUndefined();
  });

  it('Rocket Tail: 80 more with Jessie & James in the discard pile', () => {
    const s = setup(arbok, target);
    expect(misty(attack(s, 0)).active!.damage).toBe(50);
    ash(s).discard = [card(jessie)];
    expect(misty(attack(s, 0)).active!.damage).toBe(130);
  });

  it('Last Pattern: Knocked Out by the opponent\'s attack, 2 random cards from their hand discarded', () => {
    const s = setup(target, arbok, { energy: ['psychic', 'psychic', 'psychic'] });
    misty(s).bench[0] = poke(plain);
    misty(s).active!.damage = 100;
    ash(s).hand = [card({ id: 'water' }), card({ id: 'water' }), card({ id: 'water' })];
    const after = attack(s, 1);
    // 2 of the 3 discarded, a Prize card taken.
    expect([ash(after).hand.length, ash(after).discard.length]).toEqual([2, 2]);
  });

  it('Psycrush-GX: 120, then every Energy card on the opponent\'s Active Pokémon discarded', () => {
    const s = setup(mewtwo, target);
    misty(s).active!.energy = [card({ id: 'water' }), card({ id: 'water' })];
    const after = attack(s, 0);
    expect([misty(after).active!.damage, misty(after).active!.energy.length, ash(after).gxUsed]).toEqual([120, 0, true]);
  });

  it('Mudslide: 2 Fighting Energy discarded, 80 to one of the opponent\'s Pokémon', () => {
    const s = setup(graveler, target, { energy: ['fighting', 'fighting', 'fighting', 'fighting'], oppBench: [plain] });
    const after = attack(s, 0, { oppTarget: 0, energyUids: ash(s).active!.energy.slice(0, 2).map((e) => e.uid) });
    expect([misty(after).bench[0]!.damage, ash(after).active!.energy.length]).toEqual([80, 2]);
  });

  it('Happy Mime: each player draws a card', () => {
    const s = setup(mime, target, { energy: ['fairy'] });
    const [mine, theirs] = [ash(s).hand.length, misty(s).hand.length];
    const after = attack(s, 0);
    // The opponent draws one more as their turn begins.
    expect([ash(after).hand.length, misty(after).hand.length]).toEqual([mine + 1, theirs + 2]);
  });

  it('Sky Legends-GX: shuffled into the deck; with the extra Energy, 110 to 3 of the opponent\'s Pokémon', () => {
    const s = setup(birds, target, { energy: ['fire', 'water', 'lightning', 'psychic'], bench: [plain], oppBench: [plain, plain, plain] });
    const after = attack(s, 1, { benchSlots: [-1, 0, 2] });
    expect([misty(after).active!.damage, misty(after).bench.map((p) => p?.damage)]).toEqual([110, [110, 0, 110, undefined, undefined]]);
    expect(ash(after).deck.some((c) => c.defId === 'sm115-44')).toBe(true);
    ash(s).active!.energy = [card({ id: 'fire' }), card({ id: 'water' })];
    const weak = attack(s, 1);
    expect([misty(weak).active!.damage, ash(weak).deck.some((c) => c.defId === 'sm115-44')]).toEqual([0, true]);
  });

  it('the plain GX attacks do their damage (Flare Blitz-GX, keyed on the promo)', () => {
    expect(attackEffect('sm115-9', 'Flare Blitz-GX')).toBe(attackEffect('smp-SM211', 'Flare Blitz-GX'));
    expect(attackEffect('sm115-6', 'Guillotine-GX')).toBeDefined();
  });
});

describe('Hidden Fates Trainers', () => {
  it('Jessie & James: the opponent discards 2, then the player; a Weezing discarded has the opponent discard one more', () => {
    const s = setup(target, target);
    misty(s).hand = [card({ id: 'water' }), card({ id: 'fire' }), card({ id: 'grass' }), card({ id: 'lightning' })];
    ash(s).hand = [card(weezing), card({ id: 'fire' })];
    const asked = play(s, hand(s, 'ash', jessie));
    expect(asked.pendingChoice).toMatchObject({ player: 'misty', kind: 'discardFromHand', count: 2 });
    for (const end of settles(asked)) expect([misty(end).hand.length, ash(end).hand.length]).toEqual([1, 0]);
  });

  it("Blaine's Last Stand: only as the last card; 2 cards for each Fire Pokémon in play", () => {
    const s = setup(charmander, target, { bench: [charmander, plain] });
    ash(s).hand = [];
    ash(s).deck = Array.from({ length: 10 }, () => card({ id: 'water' }));
    expect(play(s, hand(s, 'ash', blaine)).players.ash!.hand).toHaveLength(4);
    hand(s, 'ash', { id: 'water' });
    const r = applyAction(s, 'ash', { type: 'PLAY_TRAINER', cardUid: ash(s).hand.find((c) => c.defId === 'sm115-52')!.uid, choices: {} });
    expect(r.ok).toBe(false);
  });

  it("Brock's Training: an Energy card to a named Pokémon", () => {
    const s = setup(plain, target, { energy: [], bench: [geodude] });
    hand(s, 'ash', { id: 'fighting' });
    const asked = play(s, hand(s, 'ash', brocksTraining), { target: 0 });
    for (const end of settles(asked)) expect(ash(end).bench[0]!.energy.length).toBeLessThanOrEqual(1);
  });

  it("Misty's Water Command: Water Energy moved only to the named Pokémon", () => {
    const s = setup(plain, target, { energy: ['water', 'water'], bench: [lapras, plain] });
    const asked = play(s, hand(s, 'ash', waterCommand));
    const picked = act(asked, 'ash', { type: 'RESOLVE_CHOICE', cardUid: ash(asked).active!.energy[0]!.uid });
    expect(applyAction(picked, 'ash', { type: 'RESOLVE_CHOICE', target: 1 }).ok).toBe(false);
    const moved = act(picked, 'ash', { type: 'RESOLVE_CHOICE', target: 0 });
    expect(ash(moved).bench[0]!.energy).toHaveLength(1);
    settles(asked);
  });

  it("the Gyms: Misty's 40 more from Starmie-GX, Brock's 40 less to Onix-GX", () => {
    const s = stadium(setup(starmie, target, { energy: ['water', 'water', 'water'] }), cerulean);
    expect(misty(attack(s, 0, { ownTarget: 'active' })).active!.damage).toBe(80);
    const t = stadium(setup(target, onixGX, { energy: ['water', 'water', 'water'] }), pewter);
    expect(misty(attack(t, 1)).active!.damage).toBe(60);
  });
});

describe('Shiny Vault and Detective Pikachu', () => {
  it('reprints play as their first prints', () => {
    expect(powerEffect('sma-SV15')).toBe(powerEffect('sm3-50'));
    expect(trainerEffect('sma-SV82')).toBe(trainerEffect('sm5-119'));
    expect(powerEffect('det1-6')).toBe(powerEffect('xy10-72'));
    expect(attackEffect('sma-SV26', "Lord's Valley")?.sameAs?.()).toBe(attackEffect('sm6-80', 'Lord’s Valley'));
  });

  it('Wash Out: a Water Energy from a Benched Pokémon to the Active one', () => {
    const s = setup(target, target, { energy: [], bench: [quagsire] });
    ash(s).bench[0]!.energy = [card({ id: 'water' })];
    const after = use(s, 0, { from: 0, energyUid: ash(s).bench[0]!.energy[0]!.uid });
    expect([ash(after).active!.energy.length, ash(after).bench[0]!.energy.length]).toEqual([1, 0]);
  });

  it('Burning Fighter: evolving from the hand, the top 5 discarded and their Fire Energy cards attached', () => {
    const s = setup(charmander, target, { energy: [] });
    ash(s).active!.playedTurn = 1;
    ash(s).deck = [card({ id: 'fire' }), card({ id: 'water' }), card({ id: 'fire' }), card({ id: 'water' }), card({ id: 'water' }), card({ id: 'water' })];
    const asked = act(s, 'ash', { type: 'EVOLVE', cardUid: hand(s, 'ash', charmeleon), target: 'active' });
    expect(asked.pendingChoice).toMatchObject({ kind: 'mayUse', power: 'burningFighter' });
    const yes = act(asked, 'ash', { type: 'RESOLVE_CHOICE', count: 0 });
    expect([ash(yes).active!.energy.length, ash(yes).discard.length, ash(yes).deck.length]).toEqual([2, 3, 1]);
    settles(asked);
  });

  it('Bright Tone and Euphoria-GX', () => {
    const s = setup(altaria, gxTarget, { energy: ['fairy', 'fairy'], bench: [plain] });
    ash(s).bench[0]!.damage = 60;
    const toned = attack(s, 0);
    expect(ash(toned).active!.effects?.gxOrEXDamageProof).toBe(s.turn + 1);
    // Tails between turns: it stays Asleep.
    const euphoria = attack(flips(s, false), 1);
    expect([misty(euphoria).active!.condition, ash(euphoria).bench[0]!.damage]).toEqual(['asleep', 0]);
  });

  it('Table Service: 30 healed from one of the player\'s Pokémon', () => {
    const s = setup(target, target, { energy: [], bench: [ludicolo] });
    ash(s).active!.damage = 50;
    expect(ash(use(s, 0, { to: 'active' })).active!.damage).toBe(20);
  });

  it('Pantomime: benched from the hand, a Prize card may be switched with the top card of the deck', () => {
    const s = setup(target, target, { energy: [] });
    ash(s).deck = [card({ id: 'water' })];
    ash(s).prizes = [card({ id: 'fire' })];
    const asked = act(s, 'ash', { type: 'PLAY_BENCH', cardUid: hand(s, 'ash', detMime), slot: 0 });
    expect(asked.pendingChoice).toMatchObject({ kind: 'mayUse', power: 'pantomime' });
    const yes = act(asked, 'ash', { type: 'RESOLVE_CHOICE', count: 0 });
    expect([ash(yes).prizes[0]!.defId, ash(yes).deck[0]!.defId]).toEqual(['water', 'fire']);
    settles(asked);
  });

  it('Copy Anything: one of the opponent\'s attacks, only with the Energy for it', () => {
    const s = setup(ditto, target, { energy: ['psychic'], oppBench: [target] });
    expect(misty(attack(s, 0, { copyFrom: 0, copyIndex: 0 })).active!.damage).toBe(50);
    expect(misty(attack(s, 0, { copyFrom: 'active', copyIndex: 1 })).active!.damage).toBe(0);
  });
});
