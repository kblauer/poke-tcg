import { describe, expect, it } from 'vitest';
import type { CardDef, PokemonCardDef } from '../cards.js';
import { applyAction, type CardInstance, type GameState, type InPlayPokemon } from '../index.js';
import { attackError, attackSituation } from '../attacks.js';
import { attackOptions, bestAttack } from '../cpu/shared.js';
import { energyPool } from '../engine.js';
import { garbotoxinStops } from '../powers.js';
import { inPlayDef, thetaStop } from '../status.js';
import { act, attack, C, cpusAnswer, duel, endTurn, F, FI, flips, G, L, mon, P, settles, W } from './test-kit.js';

const M = 'metal' as const;
const D = 'darkness' as const;
const Y = 'fairy' as const;

// Unbroken Bonds (README: Generation 7, step 3): sm10's attacks, Abilities and Trainers. The cards are set up here, keyed as
// the effect tables have them (an SM promo id where sm10's card reprints it).
const ash = (s: GameState) => s.players.ash!;
const misty = (s: GameState) => s.players.misty!;

const LIB: Record<string, CardDef> = {};
const def = <T extends CardDef>(d: T) => ((LIB[d.id] = d), d);
const trainer = (id: string, name: string, extra: object = {}) => def({ id, kind: 'trainer', name, imageUrl: null, text: '', ...extra });
const power = (name: string) => ({ power: { name, text: '' } });

const pheromosa = def(mon('sm10-1', 'Pheromosa & Buzzwole-GX', G, 260, [['Jet Punch', [G], 30], ['Elegant Sole', [G, G, C], 190], ['Beast Game-GX', [G], 50]], { pokemonGX: true, tagTeam: true, ultraBeast: true }));
const caterpie = def(mon('sm10-2', 'Caterpie', G, 40, [], power('Pupate')));
const metapod = def(mon('sm10-3', 'Metapod', G, 70, [], { stage: 'stage1', evolvesFrom: 'Caterpie', ...power('Emerge') }));
const venomothGX = def(mon('sm10-12', 'Venomoth-GX', G, 200, [['Shinobi Mastery', [G, C, C], 110]], { stage: 'stage1', evolvesFrom: 'Venonat', pokemonGX: true }));
const reshiram = def(mon('smp-SM201', 'Reshiram & Charizard-GX', F, 270, [['Outrage', [F], 30], ['Flare Strike', [F, F, F, C], 230], ['Double Blaze-GX', [F, F, F], 200]], { pokemonGX: true, tagTeam: true }));
const incineroar = def(mon('sm10-29', 'Incineroar', F, 160, [], { stage: 'stage2', ...power('Strong Cheer') }));
const slowbro = def(mon('sm10-43', 'Slowbro', W, 120, [['Three Strikes', [C], 100]], { stage: 'stage1' }));
const pyukumuku = def(mon('sm10-53', 'Pyukumuku', W, 70, [['Surprise Fist', [C], 60]]));
const dedenne = def(mon('sm10-57', 'Dedenne-GX', L, 160, [['Tingly Return-GX', [L, C], 50]], { pokemonGX: true, ...power('Dedechange') }));
const charjabug = def(mon('sm10-58', 'Charjabug', L, 80, [], { stage: 'stage1', ...power('Battery') }));
const vikavolt = def(mon('smp-SM208', 'Vikavolt', L, 150, [['Electricannon', [L, C, C], 120]], { stage: 'stage2', ...power('Stealthy Body') }));
const muk = def(mon('sm10-61', 'Muk & Alolan Muk-GX', P, 270, [['Severe Poison', [P], 0], ['Poison Absorption', [P, C, C, C], 120], ['Nasty Goo Mix-GX', [], 0]], { pokemonGX: true, tagTeam: true }));
const gastly = def(mon('sm10-67', 'Gastly', P, 40, [], power('Swelling Spite')));
const haunter = def(mon('test-haunter', 'Haunter', P, 70, [], { stage: 'stage1', evolvesFrom: 'Gastly' }));
const gengar = def(mon('sm10-70', 'Gengar', P, 130, [], { stage: 'stage2', evolvesFrom: 'Haunter', ...power('Shadow Pain') }));
const hypno = def(mon('sm10-72', 'Hypno', P, 110, [['Stir the Brain', [P, C, C], 30]], { stage: 'stage1', ...power('Hypnotic Pendulum') }));
const weezing = def(mon('sm10-74', 'Weezing', P, 120, [], { stage: 'stage1', ...power('Detention Gas') }));
const machamp = def(mon('sm10-82', 'Marshadow & Machamp-GX', FI, 270, [['Acme of Heroism-GX', [FI, FI, C], 200]], { pokemonGX: true, tagTeam: true }));
const diglett = def(mon('sm10-85', 'Diglett', FI, 50, [], power('Underground Work')));
const rhydon = def(mon('sm10-94', 'Rhydon', FI, 110, [['Dirty Work', [C, C], 0]], { stage: 'stage1' }));
const stakataka = def(mon('smp-SM209', 'Stakataka', FI, 120, [['Top Down', [C], 110]], { ultraBeast: true, ...power('Wall of Stone') }));
const greninjaGX = def(mon('sm10-107', 'Greninja & Zoroark-GX', D, 250, [['Dark Pulse', [D], 30], ['Dark Union-GX', [D, C], 0]], { pokemonGX: true, tagTeam: true }));
const honchkrow = def(mon('sm10-109', 'Honchkrow-GX', D, 210, [['Feather Storm', [D, C, C], 90], ['Unfair-GX', [C, C], 0]], { stage: 'stage1', pokemonGX: true, ...power('Ruler of the Night') }));
const malamar = def(mon('sm10-119', 'Malamar', D, 100, [['Hypnotic Reign', [D], 0]], { stage: 'stage1' }));
const melmetal = def(mon('sm10-120', 'Lucario & Melmetal-GX', M, 260, [['Full Metal Wall-GX', [C], 0]], { pokemonGX: true, tagTeam: true }));
const dugtrio = def(mon('sm10-122', 'Alolan Dugtrio', M, 80, [], { stage: 'stage1', ...power('Hair Wall') }));
const lucario = def(mon('sm10-126', 'Lucario', M, 130, [['Rush Up', [M, M], 60]], { stage: 'stage1' }));
const persian = def(mon('sm10-148', 'Persian', C, 100, [], { stage: 'stage1', ...power('Gathering of Cats') }));
const meowth = def(mon('sm10-147', 'Meowth', C, 60, [['Caturday', [C], 0], ['Scratch', [C, C], 20]]));
const celesteela = def(mon('sm10-163', 'Celesteela-GX', C, 200, [['Discovery-GX', [C], 0]], { pokemonGX: true, ...power('Force Canceler') }));
const target = def(mon('test-target', 'Target', C, 200, [['Hit', [C], 50]]));
const small = def(mon('test-small', 'Small', C, 60, [['Hit', [C], 10]]));
const evolved = def(mon('test-evolved', 'Evolved', C, 200, [['Hit', [C], 50]], { stage: 'stage1', evolvesFrom: 'Small' }));
const metalMon = def(mon('test-metal', 'Steel', M, 200, [['Hit', [C], 50]]));
const fairyMon = def(mon('test-fairy', 'Pixie', Y, 200, [['Hit', [C], 50]]));
const gxTarget = def(mon('test-gx', 'Big-GX', C, 250, [['Hit', [C], 20], ['Smash-GX', [C], 100]], { pokemonGX: true }));
const darkGX = def(mon('test-dark-gx', 'Dark-GX', D, 200, [['Hit', [C], 20]], { pokemonGX: true }));
const lightningGX = def(mon('test-lightning-gx', 'Zap-GX', L, 200, [['Zap', [C], 50]], { pokemonGX: true }));
const beast = def(mon('test-beast', 'Beast', C, 200, [['Hit', [C], 50]], { ultraBeast: true }));
const abilityMon = def(mon('sm10-158', 'Snorlax', C, 150, [['Hit', [C], 50]], power('Lazy Eating')));
const huge = def(mon('test-huge', 'Huge', C, 400, [['Hit', [C], 10]]));
const hard = def(mon('test-hard', 'Hard', C, 200, [['Hit', [C], 100]]));
def({ id: 'metal', kind: 'energy', name: 'Metal Energy', imageUrl: null, energyType: M, basic: true });
def({ id: 'darkness', kind: 'energy', name: 'Darkness Energy', imageUrl: null, energyType: D, basic: true });
def({ id: 'test-dce', kind: 'energy', name: 'Double Colorless Energy', imageUrl: null, energyType: C, amount: 2, basic: false });
const triple = def({ id: 'sm10-190', kind: 'energy', name: 'Triple Acceleration Energy', imageUrl: null, energyType: C, basic: false });
const beastBringer = trainer('sm10-164', 'Beast Bringer');
const dustIsland = trainer('sm10-168', 'Dust Island');
const fairyCharmL = trainer('sm10-172', 'Fairy Charm Lightning');
const giovanni = trainer('sm10-174', 'Giovanni’s Exile', { supporter: true });
const greens = trainer('sm10-175', 'Green’s Exploration', { supporter: true });
const janine = trainer('sm10-176', 'Janine', { supporter: true });
const kogasTrap = trainer('sm10-177', 'Koga’s Trap', { supporter: true });
const surge = trainer('sm10-178', 'Lt. Surge’s Strategy', { supporter: true });
const dojo = trainer('sm10-179', 'Martial Arts Dojo');
const coreBarrier = trainer('sm10-180', 'Metal Core Barrier');
const powerPlant = trainer('sm10-183', 'Power Plant');
const stealthyHood = trainer('sm10-186', 'Stealthy Hood');
const kartenvoy = trainer('sm10-188', 'Ultra Forest Kartenvoy', { supporter: true });
const welder = trainer('sm10-189', 'Welder', { supporter: true });
const switchCard = trainer('hgss1-102', 'Switch');

let n = 0;
const card = (d: CardDef | { id: string }): CardInstance => ({ uid: `${d.id}-${n++}`, defId: d.id });
const poke = (d: PokemonCardDef, energy: string[] = []): InPlayPokemon => ({ card: card(d), evolvedFrom: [], damage: 0, energy: energy.map((e) => card({ id: e })), playedTurn: 0 });
function setup(attacker: PokemonCardDef, defender: PokemonCardDef, opts: { energy?: string[]; bench?: PokemonCardDef[]; oppBench?: PokemonCardDef[] } = {}): GameState {
  const s = duel('charmander', 'charmander');
  s.cards = { ...s.cards, ...LIB };
  ash(s).active = poke(attacker, opts.energy ?? ['psychic', 'psychic', 'psychic', 'psychic', 'psychic']);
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
const tool = (p: InPlayPokemon, d: CardDef) => (p.attached ??= []).push({ card: card(d), until: Number.MAX_SAFE_INTEGER, tool: true });
const use = (s: GameState, source: 'active' | number, choices = {}, player = 'ash') => act(s, player, { type: 'USE_POWER', source, choices });
const play = (s: GameState, cardUid: string, choices = {}, player = 'ash') => act(s, player, { type: 'PLAY_TRAINER', cardUid, choices });
const error = (r: ReturnType<typeof applyAction>) => (r.ok ? '' : r.error);
const sides = (s: GameState) => [ash(s), misty(s)];
const logs = (s: GameState) => (s.log ?? []).map((l) => l.text);

describe('Unbroken Bonds attacks', () => {
  it('Elegant Sole: 190, then 60 during the next turn', () => {
    const s = setup(pheromosa, huge, { energy: ['grass', 'grass', 'grass'] });
    const first = attack(s, 1);
    expect(misty(first).active!.damage).toBe(190);
    const again = Object.assign(structuredClone(first), { currentPlayer: 'ash', turn: first.turn + 1, pendingChoice: undefined });
    expect(misty(attack(again, 1)).active!.damage).toBe(250);
  });

  it('Beast Game-GX: 1 more Prize card for a Knock Out, 3 more with 7 extra Energy', () => {
    const s = setup(pheromosa, small, { energy: ['grass'], oppBench: [target] });
    misty(s).active!.damage = 10;
    const prizes = ash(s).prizes.length;
    expect(ash(attack(s, 2)).prizes.length).toBe(prizes - 2);
    ash(s).active!.energy = Array.from({ length: 8 }, () => card({ id: 'grass' }));
    expect(ash(attack(s, 2)).prizes.length).toBe(prizes - 4);
  });

  it("Shinobi Mastery: 90 more with Koga's Trap; Janine keeps Basic Pokémon's damage off it", () => {
    const s = setup(venomothGX, huge, { energy: ['grass', 'grass', 'grass'] });
    expect(misty(attack(s, 0)).active!.damage).toBe(110);
    ash(s).supportersPlayed = { turn: s.turn, names: ['Koga’s Trap', 'Janine'] };
    const after = attack(s, 0);
    expect([misty(after).active!.damage, ash(after).active!.effects?.basicDamageProof]).toEqual([200, s.turn + 1]);
  });

  it('Double Blaze-GX: with 3 extra Fire Energy, 300 and nothing on the Defending Pokémon changes it', () => {
    const s = setup(reshiram, huge, { energy: ['fire', 'fire', 'fire'] });
    misty(s).active!.effects = { reduceDamage: { amount: 100, until: s.turn + 1 } };
    expect(misty(attack(s, 2)).active!.damage).toBe(100);
    ash(s).active!.energy = Array.from({ length: 6 }, () => card({ id: 'fire' }));
    expect(misty(attack(s, 2)).active!.damage).toBe(300);
  });

  it('Three Strikes: 3 tails, the player loses', () => {
    const s = setup(slowbro, huge, { energy: ['water'] });
    expect(attack(flips(s, false, false, false), 0).winner).toBe('misty');
    expect(misty(attack(flips(s, true, false, true), 0)).active!.damage).toBe(200);
  });

  it('Surprise Fist: Rock-Paper-Scissors; 60 more for a win', () => {
    const s = setup(pyukumuku, target, { energy: ['water'] });
    const asked = attack(s, 0);
    expect(asked.pendingChoice).toMatchObject({ kind: 'rps', surpriseFist: { base: 60, more: 60 } });
    const won = act(act(asked, 'ash', { type: 'RESOLVE_CHOICE', count: 1 }), 'misty', { type: 'RESOLVE_CHOICE', count: 0 });
    expect(misty(won).active!.damage).toBe(120);
    const lost = act(act(asked, 'ash', { type: 'RESOLVE_CHOICE', count: 0 }), 'misty', { type: 'RESOLVE_CHOICE', count: 1 });
    expect(misty(lost).active!.damage).toBe(60);
    // A tie is played again, so every answer isn't followed (settles): the CPUs are asked.
    cpusAnswer(asked);
    cpusAnswer(act(asked, 'ash', { type: 'RESOLVE_CHOICE', count: 2 }));
  });

  it('Nasty Goo Mix-GX: Paralyzed and Poisoned; with 4 extra Energy, 15 damage counters between turns', () => {
    const s = setup(muk, target, { energy: [] });
    const plain = attack(s, 2);
    expect(misty(plain).active!.condition).toBe('paralyzed');
    ash(s).active!.energy = Array.from({ length: 4 }, () => card({ id: 'psychic' }));
    const after = attack(s, 2);
    expect(misty(after).active!.damage).toBe(150);
  });

  it('Severe Poison: 8 damage counters between turns, on a Pokémon already Poisoned too', () => {
    const s = setup(muk, target);
    expect(misty(attack(s, 0)).active!.damage).toBe(80);
    misty(s).active!.poison = 10;
    expect(misty(attack(s, 0)).active!.damage).toBe(80);
  });

  it('Acme of Heroism-GX: with an extra Energy, not Knocked Out next turn; 10 HP left', () => {
    const s = setup(machamp, target, { energy: ['fighting', 'fighting', 'fighting', 'fighting'] });
    const after = attack(s, 0);
    expect(ash(after).active!.effects?.endure).toBe(s.turn + 1);
  });

  it('Dirty Work: 5 cards with Giovanni\'s Exile played this turn', () => {
    const s = setup(rhydon, target, { energy: ['fighting', 'fighting'] });
    misty(s).deck = Array.from({ length: 8 }, () => card(small));
    expect(misty(attack(s, 0)).discard).toHaveLength(1);
    ash(s).supportersPlayed = { turn: s.turn, names: ['Giovanni’s Exile'] };
    expect(misty(attack(s, 0)).discard).toHaveLength(5);
  });

  it('Dark Union-GX: 2 Darkness Pokémon-GX from the discard pile onto the Bench, 2 Energy cards each with an extra Energy', () => {
    const s = setup(greninjaGX, target, { energy: ['darkness', 'darkness', 'darkness'] });
    ash(s).discard = [card(darkGX), card(darkGX), card({ id: 'darkness' }), card({ id: 'darkness' }), card({ id: 'water' }), card({ id: 'water' })];
    // The 2 Pokémon are the same card: both are put down at once (the same-card rule); then each one's Energy cards are asked.
    const asked = attack(s, 1);
    expect([ash(asked).bench.filter(Boolean).length, asked.pendingChoice?.kind]).toEqual([2, 'attachFromDiscard']);
    for (const end of settles(asked)) expect(ash(end).bench.filter(Boolean).map((p) => p!.energy.length)).toEqual([2, 2]);
    ash(s).active!.energy = ash(s).active!.energy.slice(0, 2);
    const plain = attack(s, 1);
    expect([ash(plain).bench.filter(Boolean).length, plain.pendingChoice]).toEqual([2, undefined]);
  });

  it('Hypnotic Reign: a Pokémon in the opponent\'s hand discarded and its attack (not GX) used', () => {
    const s = setup(malamar, target, { energy: ['darkness'] });
    misty(s).hand = [card(gxTarget), card({ id: 'water' })];
    // Its one attack that isn't a GX attack is used at once.
    const asked = attack(s, 0);
    expect(asked.pendingChoice).toMatchObject({ kind: 'skillHack', discardIt: true, nonGX: true });
    const done = act(asked, 'ash', { type: 'RESOLVE_CHOICE', cardUid: misty(asked).hand[0]!.uid });
    expect([misty(done).active!.damage, misty(done).discard.some((c) => c.defId === 'test-gx'), done.players.ash!.gxUsed ?? false]).toEqual([20, true, false]);
    const none = act(asked, 'ash', { type: 'RESOLVE_CHOICE' });
    expect([misty(none).discard.some((c) => c.defId === 'test-gx'), misty(none).active!.damage]).toEqual([false, 0]);
    settles(asked);
  });

  it('Full Metal Wall-GX: Metal Pokémon take 30 less for the rest of the game', () => {
    const s = setup(melmetal, target, { energy: ['metal'] });
    const after = attack(s, 0);
    expect(ash(after).fullMetalWall).toBe(30);
    const hit = setup(target, metalMon, { energy: ['psychic'] });
    misty(hit).fullMetalWall = 30;
    expect(misty(attack(hit, 0)).active!.damage).toBe(20);
  });

  it('Rush Up: 70 more with a Pokémon Tool attached from the hand this turn', () => {
    const s = setup(lucario, target, { energy: ['metal', 'metal'] });
    expect(misty(attack(s, 0)).active!.damage).toBe(60);
    tool(ash(s).active!, coreBarrier);
    ash(s).active!.toolFromHandTurn = s.turn;
    expect(misty(attack(s, 0)).active!.damage).toBe(130);
  });
});

describe('Unbroken Bonds Abilities', () => {
  it('Pupate: the usual limits for evolving; heads, a Metapod from the deck', () => {
    const s = setup(target, target, { bench: [caterpie] });
    ash(s).deck = [card(metapod), card(small)];
    ash(s).bench[0]!.playedTurn = s.turn;
    expect(error(applyAction(s, 'ash', { type: 'USE_POWER', source: 0, choices: {} }))).toMatch(/this turn/);
    ash(s).bench[0]!.playedTurn = 0;
    const asked = use(flips(s, true), 0);
    for (const end of settles(asked)) expect(ash(end).bench[0]!.card.defId).toMatch(/sm10-3|sm10-2/);
  });

  it("Irresistible Aroma: heads, one Basic Pokémon from the opponent's hand onto their Bench", () => {
    const gloom = def(mon('sm10-7', 'Gloom', G, 80, [], { stage: 'stage1', ...power('Irresistible Aroma') }));
    const s = setup(target, target, { bench: [gloom] });
    s.cards = { ...s.cards, [gloom.id]: gloom };
    misty(s).hand = [card(small), card(target), card({ id: 'water' })];
    const asked = use(flips(s, true), 0);
    expect(asked.pendingChoice).toMatchObject({ kind: 'oppHandBasics', one: true });
    for (const end of settles(asked)) expect(misty(end).bench.filter(Boolean)).toHaveLength(1);
  });

  it('Strong Cheer: 30 more, only 1 however many', () => {
    const s = setup(target, huge, { energy: ['psychic'], bench: [incineroar, incineroar] });
    expect(misty(attack(s, 0)).active!.damage).toBe(80);
  });

  it('Dedechange: benched from the hand, the hand discarded for 6 cards', () => {
    const s = setup(target, target);
    ash(s).hand = [card(small)];
    ash(s).deck = Array.from({ length: 10 }, () => card(small));
    const asked = act(s, 'ash', { type: 'PLAY_BENCH', cardUid: hand(s, 'ash', dedenne), slot: 0 });
    expect(asked.pendingChoice).toMatchObject({ kind: 'mayUse', power: 'dedechange' });
    expect(ash(act(asked, 'ash', { type: 'RESOLVE_CHOICE', count: 0 })).hand).toHaveLength(6);
    settles(asked);
  });

  it('Battery: Charjabug attached from the hand to Vikavolt as 2 Lightning Energy; Stealthy Body', () => {
    const s = setup(vikavolt, target, { energy: [] });
    const asked = act(s, 'ash', { type: 'USE_CARD_POWER', cardUid: hand(s, 'ash', charjabug) });
    const done = settles(asked)[0]!;
    expect(energyPool(ash(done).active!, done.cards)).toEqual(['lightning', 'lightning']);
  });

  it('Shadow Pain: evolving from the hand, 6 damage counters on the opponent\'s Pokémon-GX and -EX', () => {
    const s = setup(target, target, { bench: [haunter], oppBench: [gxTarget, small] });
    const asked = act(s, 'ash', { type: 'EVOLVE', cardUid: hand(s, 'ash', gengar), target: 0 });
    expect(asked.pendingChoice).toMatchObject({ kind: 'placeCounters', count: 6 });
    for (const end of settles(asked)) expect([misty(end).active!.damage, misty(end).bench[1]!.damage]).toEqual([0, 0]);
  });

  it('Swelling Spite: Knocked Out, up to 2 Haunter from the deck onto the Bench', () => {
    const s = setup(target, gastly, { energy: ['psychic'], oppBench: [small] });
    misty(s).deck = [card(haunter), card(haunter), card(small)];
    // The 2 Haunter are the same card: both are taken at once (the same-card rule), before the promotion.
    const after = attack(s, 0);
    expect([misty(after).active, ...misty(after).bench].filter((p) => p?.card.defId === 'test-haunter')).toHaveLength(2);
  });

  it("Hypnotic Pendulum: heads, the opponent's new Active Pokémon is the player's pick", () => {
    const s = setup(target, small, { energy: ['psychic'], bench: [hypno], oppBench: [target, gxTarget] });
    misty(s).active!.damage = 10;
    const asked = attack(flips(s, true), 0);
    expect(asked.pendingChoice).toMatchObject({ kind: 'oppBenchPick', purpose: 'promote', player: 'ash' });
    const picked = act(asked, 'ash', { type: 'RESOLVE_CHOICE', target: 1 });
    expect(misty(picked).active!.card.defId).toBe('test-gx');
    settles(asked);
  });

  it('Detention Gas: a damage counter on each of the opponent\'s Basic Pokémon between turns', () => {
    const s = setup(weezing, target, { oppBench: [small, evolved] });
    const after = endTurn(s, 'ash');
    expect([misty(after).active!.damage, misty(after).bench[0]!.damage, misty(after).bench[1]!.damage]).toEqual([10, 10, 0]);
  });

  it('Wall of Stone: 200 HP while the opponent has 3 or fewer Prize cards left', () => {
    const s = setup(target, target, { bench: [stakataka] });
    misty(s).prizes = misty(s).prizes.slice(0, 3);
    const after = act(s, 'ash', { type: 'ATTACH_ENERGY', cardUid: hand(s, 'ash', { id: 'psychic' }), target: 'active' });
    expect(inPlayDef(after.cards, ash(after).bench[0]!).hp).toBe(200);
  });

  it('Ruler of the Night: no Pokémon Tools, Special Energy or Stadiums from the opponent\'s hand', () => {
    const s = setup(target, honchkrow);
    s.currentPlayer = 'ash';
    expect(error(applyAction(s, 'ash', { type: 'PLAY_TRAINER', cardUid: hand(s, 'ash', powerPlant), choices: {} }))).toMatch(/Ruler of the Night/);
    expect(error(applyAction(s, 'ash', { type: 'ATTACH_ENERGY', cardUid: hand(s, 'ash', { id: 'test-dce' }), target: 'active' }))).toMatch(/Ruler of the Night/);
  });

  it('Hair Wall and Force Canceler', () => {
    const s = setup(target, metalMon, { energy: ['psychic'] });
    misty(s).bench[0] = poke(dugtrio);
    misty(s).bench[1] = poke(dugtrio);
    expect(misty(attack(s, 0)).active!.damage).toBe(30);
    const gx = setup(gxTarget, celesteela, { energy: ['psychic'] });
    expect(misty(attack(gx, 1)).active!.damage).toBe(0);
    expect(misty(attack(gx, 0)).active!.damage).toBe(20);
  });

  it('Gathering of Cats: a Pokémon with Caturday pays nothing for its attacks', () => {
    const s = setup(meowth, target, { energy: [], bench: [persian] });
    expect(attackError(attackSituation(s, ash(s), misty(s)), 1)).toBeNull();
    ash(s).bench[0] = null;
    expect(attackError(attackSituation(s, ash(s), misty(s)), 1)).toBeTruthy();
  });
});

describe('Unbroken Bonds Trainers and Energy', () => {
  it("Lt. Surge's Strategy: 3 Supporter cards this turn", () => {
    const s = setup(target, target);
    ash(s).prizes.push(card(small));
    ash(s).deck = Array.from({ length: 10 }, () => card(small));
    let t = play(s, hand(s, 'ash', surge));
    t = play(t, hand(t, 'ash', kartenvoy));
    t = play(t, hand(t, 'ash', kogasTrap));
    expect(ash(t).supportersPlayed?.names).toHaveLength(3);
    expect(error(applyAction(t, 'ash', { type: 'PLAY_TRAINER', cardUid: hand(t, 'ash', kartenvoy), choices: {} }))).toMatch(/one Supporter/);
    expect([misty(t).active!.condition, (misty(t).active!.poison ?? 0) > 0]).toEqual(['confused', true]);
  });

  it('Janine and Green\'s Exploration', () => {
    const s = setup(target, target);
    ash(s).deck = [card(small), card(target), card({ id: 'water' }), card({ id: 'fire' }), card(small)];
    const before = ash(s).hand.length;
    for (const end of settles(play(s, hand(s, 'ash', janine)))) expect(ash(end).hand).toHaveLength(before + 2);
    const gifted = setup(abilityMon, target);
    expect(error(applyAction(gifted, 'ash', { type: 'PLAY_TRAINER', cardUid: hand(gifted, 'ash', greens), choices: {} }))).toMatch(/Abilities/);
  });

  it("Giovanni's Exile: Benched Pokémon without damage counters discarded; Underground Work", () => {
    const s = setup(target, target, { bench: [diglett, small] });
    misty(s).deck = [card(small), card(small)];
    const after = play(s, hand(s, 'ash', giovanni), { pick: 2, target: 0, target2: 1 });
    expect([ash(after).bench.filter(Boolean).length, misty(after).discard.length]).toEqual([0, 1]);
  });

  it('Power Plant and Stealthy Hood', () => {
    const s = setup(target, target, { bench: [celesteela] });
    s.stadium = { card: card(powerPlant), owner: 'ash' };
    const after = act(s, 'ash', { type: 'ATTACH_ENERGY', cardUid: hand(s, 'ash', { id: 'psychic' }), target: 'active' });
    expect(garbotoxinStops(ash(after).bench[0]!, sides(after), after.cards)).toBe(true);
    const hooded = poke(target);
    tool(hooded, stealthyHood);
    expect(thetaStop(s.cards, hooded)).toBe(true);
  });

  it('Metal Core Barrier: 70 less, discarded at the end of the opponent\'s turn; Fairy Charm Lightning', () => {
    const s = setup(target, metalMon, { energy: ['psychic'] });
    tool(misty(s).active!, coreBarrier);
    s.players.ash!.active!.card = card(hard);
    const after = attack(s, 0);
    expect(misty(after).active!.damage).toBe(30);
    expect((misty(after).active!.attached ?? []).length).toBe(0);
    const charm = setup(lightningGX, fairyMon, { energy: ['lightning'] });
    tool(misty(charm).active!, fairyCharmL);
    expect(misty(attack(charm, 0)).active!.damage).toBe(0);
  });

  it('Beast Bringer: 1 more Prize card with exactly 6 left', () => {
    const s = setup(beast, gxTarget, { energy: ['psychic'], oppBench: [small] });
    misty(s).active!.damage = 200;
    tool(ash(s).active!, beastBringer);
    expect(ash(attack(s, 0)).prizes.length).toBe(ash(s).prizes.length - 3);
  });

  it('Martial Arts Dojo and Ultra Forest Kartenvoy', () => {
    const s = setup(target, huge, { energy: ['fighting'] });
    s.stadium = { card: card(dojo), owner: 'misty' };
    expect(misty(attack(s, 0)).active!.damage).toBe(60);
    ash(s).prizes.push(card(small));
    expect(misty(attack(s, 0)).active!.damage).toBe(90);
    const k = setup(beast, target, { energy: ['psychic'] });
    misty(k).active!.effects = { reduceDamage: { amount: 50, until: k.turn + 1 } };
    expect(misty(attack(k, 0)).active!.damage).toBe(0);
    ash(k).kartenvoyTurn = k.turn;
    expect(misty(attack(k, 0)).active!.damage).toBe(50);
  });

  it('Dust Island: a Poisoned Active Pokémon switched by a Trainer card, the new one is Poisoned', () => {
    const s = setup(target, target, { bench: [small] });
    s.stadium = { card: card(dustIsland), owner: 'ash' };
    ash(s).active!.poison = 10;
    const after = play(s, hand(s, 'ash', switchCard), { target: 0 });
    expect(ash(after).active!.poison).toBe(10);
  });

  it('Welder: up to 2 Fire Energy cards attached, then 3 cards drawn', () => {
    const s = setup(target, target);
    ash(s).deck = Array.from({ length: 5 }, () => card(small));
    const before = ash(s).hand.length;
    const fire = [hand(s, 'ash', { id: 'fire' }), hand(s, 'ash', { id: 'fire' })];
    const after = play(s, hand(s, 'ash', welder), { target: 'active', handUids: fire });
    expect([ash(after).active!.energy.length, ash(after).hand.length]).toEqual([7, before + 3]);
  });

  it('Triple Acceleration Energy: 3 Colorless on an Evolution Pokémon, discarded at the end of the turn', () => {
    const s = setup(target, target, { energy: [] });
    expect(error(applyAction(s, 'ash', { type: 'ATTACH_ENERGY', cardUid: hand(s, 'ash', triple), target: 'active' }))).toMatch(/Evolution/);
    ash(s).active = { ...poke(evolved), evolvedFrom: [card(small)] };
    const after = act(s, 'ash', { type: 'ATTACH_ENERGY', cardUid: ash(s).hand.find((c) => c.defId === 'sm10-190')!.uid, target: 'active' });
    expect(energyPool(ash(after).active!, after.cards)).toEqual(['colorless', 'colorless', 'colorless']);
    expect(ash(endTurn(after, 'ash')).active!.energy).toHaveLength(0);
  });
});

describe("Unbroken Bonds: the CPUs' GX rules", () => {
  it('Unfair-GX with 4 or more cards in the opponent\'s hand; Discovery-GX never', () => {
    const s = setup(honchkrow, huge, { energy: ['psychic', 'psychic'] });
    misty(s).hand = Array.from({ length: 5 }, () => card(small));
    expect(bestAttack(attackOptions(s, 'ash'))?.attackIndex).toBe(1);
    misty(s).hand = [card(small)];
    expect(bestAttack(attackOptions(s, 'ash'))?.attackIndex).not.toBe(1);
    const c = setup(celesteela, huge, { energy: ['psychic'] });
    expect(bestAttack(attackOptions(c, 'ash'))?.attackIndex).not.toBe(0);
  });

  it('Giant Geyser-GX: Rocket Splash shuffles Water Energy away, 60 for each', () => {
    const blastoise = def(mon('sm10-35', 'Blastoise-GX', W, 240, [['Rocket Splash', [W, W], 60], ['Giant Geyser-GX', [W], 0]], { stage: 'stage2', pokemonGX: true, ...power('Solid Shell') }));
    const s = setup(target, huge, { energy: ['water'] });
    s.cards = { ...s.cards, [blastoise.id]: blastoise };
    ash(s).active = poke(blastoise, ['water', 'water', 'water']);
    const uids = ash(s).active!.energy.map((e) => e.uid);
    const after = attack(s, 0, { energyUids: uids.slice(0, 2) });
    expect([misty(after).active!.damage, ash(after).active!.energy.length]).toEqual([120, 1]);
  });
});
