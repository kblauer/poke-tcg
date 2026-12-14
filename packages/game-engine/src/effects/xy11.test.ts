import { describe, expect, it } from 'vitest';
import { type CardDef, type EnergyType, type PokemonCardDef } from '../cards.js';
import { applyAction, retreatCost, type GameState, type InPlayPokemon, type PlayerState } from '../index.js';
import { powerError } from '../powers.js';
import { baseUid } from '../status.js';
import { act, attack, C, duel, endTurn, F, FI, flips, G, L, mon, P, settles, W } from './test-kit.js';

// Steam Siege (README: Generation 6): its attacks, Abilities and Trainers. The cards are set up here (not in test-kit's
// BY_NAME): `setup` puts them into a duel's library.
const D: EnergyType = 'darkness';
const M: EnergyType = 'metal';
const ash = (s: GameState) => s.players.ash!;
const misty = (s: GameState) => s.players.misty!;

const LIB: Record<string, CardDef> = {};
const def = <T extends CardDef>(d: T) => ((LIB[d.id] = d), d);
const trainer = (id: string, name: string, extra: object = {}) => def({ id, kind: 'trainer', name, imageUrl: null, text: '', ...extra });
const power = (name: string) => ({ power: { name, text: '' } });

const jumpluff = def(mon('xy11-5', 'Jumpluff', G, 90, [['Solar Step', [C], 20]], { stage: 'stage2' }));
const amoonguss = def(mon('xy11-13', 'Amoonguss', G, 90, [['Strange Reaction', [C], 30]], { stage: 'stage1' }));
const infernape = def(mon('xy11-20', 'Infernape', F, 130, [['Flare Up', [C], 200]], { stage: 'stage2' }));
const volcanion = def(mon('xy11-25', 'Volcanion', F, 130, [['Power Heater', [C], 20]]));
const volcanionEX = def(mon('xy11-26', 'Volcanion-EX', F, 180, [['Volcanic Heat', [C], 130]], { types: [F, W], pokemonEX: true, ...power('Steam Up') }));
const mantine = def(mon('xy11-27', 'Mantine', W, 100, [['Healing Wave', [C], 0]]));
const gastrodon = def(mon('xy11-29', 'Gastrodon', W, 110, [['Sticky Shot', [C], 20]], { stage: 'stage1' }));
const samurott = def(mon('xy11-32', 'Samurott', W, 140, [['Ultimate Blade', [C], 40]], { stage: 'stage2' }));
const clawitzer = def(mon('xy11-34', 'Clawitzer', W, 100, [], { stage: 'stage1', ...power('Mega Boost') }));
const clawitzerBreak = def(mon('xy11-35', 'Clawitzer BREAK', W, 130, [['Lock-On', [C], 0]], { stage: 'break', evolvesFrom: 'Clawitzer' }));
const avalugg = def(mon('xy11-37', 'Avalugg', W, 120, [['Melting Floe', [C], 0]], { stage: 'stage1' }));
const ampharos = def(mon('xy11-40', 'Ampharos', L, 140, [], { stage: 'stage2', ...power('Shocking Light') }));
const galvantula = def(mon('xy11-42', 'Galvantula', L, 90, [['Double Thread', [C], 0]], { types: [L, G], stage: 'stage1' }));
const nidoking = def(mon('xy11-45', 'Nidoking', P, 150, [['Power Lariat', [C], 60]], { stage: 'stage2', ...power("King's Palace") }));
const nidoqueen = def(mon('test-nidoqueen', 'Nidoqueen', P, 150, [['Queen Hit', [C], 50]], { stage: 'stage2' }));
const drifblim = def(mon('xy11-47', 'Drifblim', P, 100, [['Burst Curse', [P, P], 0]], { stage: 'stage1' }));
const lampent = def(mon('xy11-49', 'Lampent', P, 80, [['Mirror Mirror', [C], 0]], { stage: 'stage1' }));
const chandelure = def(mon('xy11-50', 'Chandelure', P, 130, [['Past Friends', [C], 10]], { stage: 'stage2', ...power('Sinister Selection') }));
const mankey = def(mon('xy11-52', 'Mankey', FI, 60, [['Focus Energy', [C], 0], ['Flop', [C], 10]]));
const primeape = def(mon('xy11-53', 'Primeape', FI, 90, [['Spirited Throw', [C], 30]], { stage: 'stage1' }));
const anorith = def(mon('xy11-56', 'Anorith', FI, 80, [['X-Scissor', [C], 20]], { restored: true, ...power('Restored Barrier') }));
const croagunk = def(mon('xy11-58', 'Croagunk', FI, 60, [['Poison Up', [C], 0]]));
const toxicroak = def(mon('xy11-59', 'Toxicroak', FI, 90, [], { stage: 'stage1', ...power('Poison Enzyme') }));
const spiritomb = def(mon('xy11-62', 'Spiritomb', D, 70, [['Damage Play', [C], 0]]));
const pawniard = def(mon('xy11-63', 'Pawniard', D, 60, [['Charge Order', [C], 10]]));
const bastiodon = def(mon('xy11-70', 'Bastiodon', M, 150, [['Counter Head', [C], 0], ['Fortress of Rage', [C], 100]], { stage: 'stage1' }));
const klinklang = def(mon('xy11-73', 'Klinklang', M, 140, [], { stage: 'stage2', ...power('Heavy Bumper') }));
const cobalion = def(mon('xy11-74', 'Cobalion', M, 120, [['Quick Guard', [C], 0]]));
const magearna = def(mon('xy11-75', 'Magearna-EX', M, 160, [['Soul Blaster', [C], 120]], { pokemonEX: true, ...power('Mystic Heart') }));
const mGardevoir = def(mon('xy11-79', 'M Gardevoir-EX', 'fairy', 210, [['Despair Ray', [C], 110]], { types: ['fairy', P], stage: 'mega', evolvesFrom: 'Gardevoir-EX', pokemonEX: true }));
const klefki = def(mon('xy11-80', 'Klefki', 'fairy', 70, [], power('Wonder Lock')));
const druddigon = def(mon('xy11-83', 'Druddigon', 'dragon', 120, [['Proud Fang', [C], 20]]));
const hydreigonBreak = def(mon('xy11-87', 'Hydreigon BREAK', 'dragon', 190, [['Calamity Blast', [C], 150]], { stage: 'break', evolvesFrom: 'Hydreigon' }));
const meowth = def(mon('xy11-88', 'Meowth', C, 60, [['Stall', [C], 0]]));
const persian = def(mon('xy11-89', 'Persian', C, 90, [['Raid', [C], 30]], { stage: 'stage1', evolvesFrom: 'Meowth' }));
const ambipom = def(mon('xy11-91', 'Ambipom', C, 90, [['Furry Chance', [C], 20]], { stage: 'stage1' }));
const braviary = def(mon('xy11-93', 'Braviary', C, 120, [['Sky Drop', [C], 120]], { stage: 'stage1' }));
const talonflame = def(mon('xy11-96', 'Talonflame', C, 130, [['Aero Blitz', [C], 40]], { stage: 'stage2', evolvesFrom: 'Fletchinder', retreatCost: 0, ...power('Gale Wings') }));
const hawlucha = def(mon('xy11-97', 'Hawlucha', C, 80, [], power('Sudden Cyclone')));
const foongus = def(mon('xy11-12', 'Foongus', G, 40, [], power('Play Ball')));
const yanmega = def(mon('xy11-7', 'Yanmega', G, 110, [['Sonic Bug', [G, C, C], 60]], { stage: 'stage1', ...power('Sonic Vision') }));
const plain = def(mon('test-plain', 'Plain', C, 300, [['Plain Hit', [C], 50]]));
const weak = def(mon('test-weak', 'Weakling', C, 100, [['Weak Hit', [C], 10]], { weakness: { type: L, multiplier: 2 } }));
const waterWeak = def(mon('test-water-weak', 'Soaked', C, 300, [], { weakness: { type: W, multiplier: 2 } }));
const evolved = def(mon('test-evolved', 'Evolved', C, 300, [['Plain Hit', [C], 50]], { stage: 'stage1', evolvesFrom: 'Plain' }));
const breakMon = def(mon('test-break', 'Plain BREAK', C, 300, [], { stage: 'break', evolvesFrom: 'Plain' }));
const pokeEX = def(mon('test-ex', 'Big-EX', C, 300, [['EX Hit', [C], 50]], { pokemonEX: true }));
const megaMon = def(mon('test-mega', 'M Big-EX', C, 300, [['Mega Hit', [C], 50]], { stage: 'mega', evolvesFrom: 'Big-EX', pokemonEX: true }));
const grassHitter = def(mon('test-grass', 'Leafy', G, 300, [['Leaf Hit', [C], 30]]));
const heavy = def(mon('test-heavy', 'Heavy', C, 300, [['Heavy Hit', [C], 100]], { retreatCost: 3 }));
const fireBasic = def(mon('test-fire', 'Flamer', F, 300, [['Flame Hit', [C], 50]]));
for (const t of [D, M, 'fairy'] as const) def({ id: t, kind: 'energy', name: `${t[0]!.toUpperCase()}${t.slice(1)} Energy`, imageUrl: null, energyType: t });
const special = def({ id: 'test-special', kind: 'energy', name: 'Double Colorless Energy', imageUrl: null, energyType: C, amount: 2, basic: false });
const pokeBall = trainer('test-pokeball', 'Poké Ball');
const supporter = trainer('bw1-101', 'Professor Juniper');
const greedyDice = trainer('xy11-102', 'Greedy Dice');
const ninjaBoy = trainer('xy11-103', 'Ninja Boy');
const specialCharge = trainer('xy11-105', 'Special Charge');
const pokePuff = trainer('xy11-99', 'Captivating Poké Puff');

let n = 0;
const card = (d: CardDef | { id: string }) => ({ uid: `${d.id}-${n++}`, defId: d.id });
const poke = (d: PokemonCardDef, energy: string[] = []): InPlayPokemon => ({ card: card(d), evolvedFrom: [], damage: 0, energy: energy.map((e) => ({ uid: `${e}-${n++}`, defId: e })), playedTurn: 0 });
function setup(attacker: PokemonCardDef, defender: PokemonCardDef, opts: { energy?: string[]; bench?: PokemonCardDef[]; oppBench?: PokemonCardDef[] } = {}): GameState {
  const s = duel('charmander', 'charmander');
  s.cards = { ...s.cards, ...LIB };
  ash(s).active = poke(attacker, opts.energy);
  misty(s).active = poke(defender);
  (opts.bench ?? []).forEach((d, i) => (ash(s).bench[i] = poke(d)));
  (opts.oppBench ?? []).forEach((d, i) => (misty(s).bench[i] = poke(d)));
  ash(s).turnStartActive = baseUid(ash(s).active!);
  return s;
}
const hand = (p: PlayerState, d: CardDef | { id: string }) => {
  const c = card(d);
  p.hand.push(c);
  return c.uid;
};
const play = (s: GameState, cardUid: string, choices = {}, player = 'ash') => act(s, player, { type: 'PLAY_TRAINER', cardUid, choices });
const use = (s: GameState, source: 'active' | number, choices = {}) => act(s, 'ash', { type: 'USE_POWER', source, choices });
const answer = (s: GameState, a: object, player = 'ash') => act(s, player, { type: 'RESOLVE_CHOICE', ...a });
const error = (res: ReturnType<typeof applyAction>) => (res.ok ? '' : res.error);
const powerSit = (s: GameState, source: 'active' | number) => ({ me: ash(s), opp: misty(s), counts: { deck: ash(s).deck.length, prizes: 6, oppDeck: misty(s).deck.length, oppHand: misty(s).hand.length, oppPrizes: 6 }, source, cards: s.cards, turn: s.turn, stadium: s.stadium?.card ?? null });

describe('attacks', () => {
  it('Solar Step: 20 for each Prize card left', () => {
    const s = setup(jumpluff, plain, { energy: ['grass'] });
    ash(s).prizes = ash(s).prizes.slice(0, 4);
    expect(misty(attack(s, 0)).active!.damage).toBe(80);
  });

  it('Strange Reaction: a Confused Active Pokémon is now Paralyzed', () => {
    const s = setup(amoonguss, plain, { energy: ['grass'] });
    expect(misty(attack(s, 0)).active!.condition ?? null).toBeNull();
    misty(s).active!.condition = 'confused';
    expect(misty(attack(s, 0)).active!.condition).toBe('paralyzed');
  });

  it('Flare Up: nothing with fewer than 10 Fire Energy cards; 200 and 10 shuffled back with them', () => {
    const s = setup(infernape, plain, { energy: ['fire'] });
    ash(s).discard = Array.from({ length: 9 }, () => card({ id: 'fire' }));
    expect(misty(attack(s, 0)).active!.damage).toBe(0);
    ash(s).discard.push(card({ id: 'fire' }), card({ id: 'fire' }));
    const deck = ash(s).deck.length;
    const after = attack(s, 0);
    expect([misty(after).active!.damage, ash(after).deck.length - deck, ash(after).discard.filter((c) => c.defId === 'fire').length]).toEqual([200, 10, 1]);
  });

  it('Power Heater: a Fire Energy card from the discard pile onto each of 2 Benched Pokémon', () => {
    const s = setup(volcanion, plain, { energy: ['fire'], bench: [plain, plain, plain] });
    ash(s).discard.push(card({ id: 'fire' }), card({ id: 'fire' }), card({ id: 'water' }));
    const after = attack(s, 0, { ownBenchSlots: [0, 2] });
    expect([misty(after).active!.damage, ...ash(after).bench.slice(0, 3).map((p) => p!.energy.length)]).toEqual([20, 1, 0, 1]);
  });

  it('Healing Wave: 10 healed for each card discarded', () => {
    const s = setup(mantine, plain, { energy: ['water'] });
    ash(s).active!.damage = 50;
    ash(s).hand = [card({ id: 'fire' }), card(plain), card({ id: 'water' })];
    let after = attack(s, 0);
    after = answer(after, { cardUid: ash(after).hand[0]!.uid });
    after = answer(after, { cardUid: ash(after).hand[0]!.uid });
    if (after.pendingChoice?.kind === 'discardFromHand') after = answer(after, {});
    expect([ash(after).active!.damage, ash(after).hand.length]).toEqual([30, 1]);
  });

  it('Sticky Shot: the Defending Pokémon\'s attacks and Retreat Cost cost 1 more next turn', () => {
    const after = attack(setup(gastrodon, plain, { energy: ['water'] }), 0);
    expect(retreatCost(misty(after).active!, after.cards)).toBe(2);
    misty(after).active!.energy = [card({ id: 'water' })];
    expect(applyAction(after, 'misty', { type: 'ATTACK', attackIndex: 0 }).ok).toBe(false);
  });

  it('Ultimate Blade: Knocks Out the Active Pokémon its damage leaves with 60 HP or less', () => {
    const s = setup(samurott, weak, { energy: ['water'] });
    misty(s).bench[0] = poke(plain);
    expect(misty(attack(s, 0)).discard.some((c) => c.defId === 'test-weak')).toBe(true);
    const big = setup(samurott, plain, { energy: ['water'] });
    expect(misty(attack(big, 0)).active!.damage).toBe(40);
  });

  it('Lock-On: no retreat next turn, then 120 more from the next attack', () => {
    const s = setup(clawitzerBreak, plain, { energy: ['water'] });
    ash(s).active!.evolvedFrom = [card(clawitzer)];
    misty(s).bench[0] = poke(plain);
    let after = attack(s, 0);
    misty(after).active!.energy = [card({ id: 'water' })];
    expect(applyAction(after, 'misty', { type: 'RETREAT', slot: 0, energyUids: [misty(after).active!.energy[0]!.uid] }).ok).toBe(false);
    after = endTurn(after, 'misty');
    ash(after).active = poke(plain, ['water']);
    expect(misty(attack(after, 0)).active!.damage).toBe(170);
  });

  it('Melting Floe: 3 of the opponent\'s cards for each Water Energy card among the top 3', () => {
    const s = setup(avalugg, plain, { energy: ['water'] });
    ash(s).deck.unshift(card({ id: 'water' }), card(plain), card({ id: 'water' }));
    const discard = misty(s).discard.length;
    expect(misty(attack(s, 0)).discard.length).toBe(discard + 6);
  });

  it('Double Thread: 30 to 2 Benched Pokémon, with Weakness', () => {
    const s = setup(galvantula, plain, { energy: ['lightning'], oppBench: [weak, plain] });
    expect(misty(attack(s, 0, { benchSlots: [0, 1] })).bench.slice(0, 2).map((p) => p!.damage)).toEqual([60, 30]);
  });

  it('Power Lariat and King\'s Palace', () => {
    const s = setup(nidoking, plain, { energy: ['psychic'], bench: [evolved, plain] });
    ash(s).bench[0]!.evolvedFrom = [card(plain)];
    expect(misty(attack(s, 0)).active!.damage).toBe(90);
    expect(misty(attack(setup(nidoqueen, plain, { energy: ['psychic'], bench: [nidoking] }), 0)).active!.damage).toBe(70);
    expect(misty(attack(setup(plain, plain, { energy: ['psychic'], bench: [nidoking] }), 0)).active!.damage).toBe(50);
  });

  it('Burst Curse: 2 Energy discarded, then 8 damage counters any way', () => {
    const s = setup(drifblim, plain, { energy: ['psychic', 'psychic'] });
    const after = attack(s, 0, { energyUids: ash(s).active!.energy.map((e) => e.uid) });
    expect([ash(after).active!.energy.length, after.pendingChoice?.kind, (after.pendingChoice as { count?: number }).count]).toEqual([0, 'placeCounters', 8]);
    expect(settles(after).length).toBeGreaterThan(0);
  });

  it('Mirror Mirror: each player draws or discards to 4, the opponent first', () => {
    const s = setup(lampent, plain, { energy: ['psychic'] });
    ash(s).hand = [card({ id: 'fire' }), card({ id: 'water' }), card(plain), card(weak), card(pokeBall), card(special)];
    misty(s).hand = [card({ id: 'water' })];
    let after = attack(s, 0);
    expect([misty(after).hand.length, after.pendingChoice?.player]).toEqual([4, 'ash']);
    expect(settles(after).length).toBeGreaterThan(0);
    while (after.pendingChoice) after = answer(after, { cardUid: ash(after).hand[0]!.uid });
    expect(ash(after).hand.length).toBe(4);
    misty(s).hand = [card({ id: 'fire' }), card({ id: 'water' }), card(plain), card(weak), card(pokeBall), card(special)];
    expect(attack(s, 0).pendingChoice?.player).toBe('misty');
  });

  it('Past Friends: 10 more for each Supporter card in the discard pile', () => {
    const s = setup(chandelure, plain, { energy: ['psychic'] });
    ash(s).discard.push(card(supporter), card(supporter), card(pokeBall));
    expect(misty(attack(s, 0)).active!.damage).toBe(30);
  });

  it('Focus Energy: Flop does 50 next turn', () => {
    let after = attack(setup(mankey, plain, { energy: ['fighting'] }), 0);
    expect(misty(after).active!.damage).toBe(0);
    after = endTurn(after, 'misty');
    expect(misty(attack(after, 1)).active!.damage).toBe(50);
  });

  it('Spirited Throw: 60 more if the opponent has more HP left', () => {
    expect(misty(attack(setup(primeape, plain, { energy: ['fighting'] }), 0)).active!.damage).toBe(90);
    const s = setup(primeape, weak, { energy: ['fighting'] });
    misty(s).active!.damage = 20;
    expect(misty(attack(s, 0)).active!.damage).toBe(20 + 30);
  });

  it('Poison Up: 3 more damage counters between turns for a Poisoned Pokémon, adding up', () => {
    const s = setup(croagunk, plain, { energy: ['fighting'] });
    misty(s).active!.poison = 10;
    expect(misty(attack(s, 0)).active!.poison).toBe(40);
  });

  it('Damage Play: damage counters only from the opponent\'s Benched Pokémon', () => {
    const s = setup(spiritomb, plain, { energy: ['darkness'], oppBench: [plain, plain] });
    misty(s).active!.damage = 50;
    misty(s).bench[0]!.damage = 20;
    let after = attack(s, 0);
    expect(after.pendingChoice).toMatchObject({ kind: 'moveCounters', fromBench: true });
    expect(error(applyAction(after, 'ash', { type: 'RESOLVE_CHOICE', target: 'active' }))).toBeTruthy();
    after = answer(after, { target: 0 });
    after = answer(after, { target: 'active' });
    expect([misty(after).active!.damage, misty(after).bench[0]!.damage]).toEqual([60, 10]);
    expect(settles(after).length).toBeGreaterThan(0);
  });

  it('Charge Order: 10 for each Pawniard in play', () => {
    expect(misty(attack(setup(pawniard, plain, { energy: ['darkness'], bench: [pawniard, plain] }), 0)).active!.damage).toBe(20);
  });

  it('Counter Head and Fortress of Rage', () => {
    let after = attack(setup(bastiodon, plain, { energy: ['metal'] }), 0);
    misty(after).active!.energy = [card({ id: 'water' })];
    after = attack(after, 0, {}, 'misty');
    expect(misty(after).active!.damage).toBe(50);
    const s = setup(bastiodon, plain, { energy: ['metal'], bench: [plain, plain] });
    ash(s).bench[1]!.damage = 10;
    expect(misty(attack(s, 1)).active!.damage).toBe(110);
  });

  it("Quick Guard: no damage from Basic Pokémon next turn; can't be used again next turn", () => {
    let after = attack(setup(cobalion, plain, { energy: ['metal'] }), 0);
    misty(after).active!.energy = [card({ id: 'water' })];
    after = attack(after, 0, {}, 'misty');
    expect(ash(after).active!.damage).toBe(0);
    expect(applyAction(after, 'ash', { type: 'ATTACK', attackIndex: 0 }).ok).toBe(false);
  });

  it('Soul Blaster: 60 during the next turn', () => {
    let after = attack(setup(magearna, plain, { energy: ['metal'] }), 0);
    expect(misty(after).active!.damage).toBe(120);
    after = endTurn(after, 'misty');
    expect(misty(attack(after, 0)).active!.damage).toBe(180);
  });

  it('Despair Ray: 10 more for each Benched Pokémon discarded', () => {
    const s = setup(mGardevoir, plain, { energy: ['fairy'], bench: [plain, evolved, plain] });
    const after = attack(s, 0, { amount: 2, ownBenchSlots: [0, 2] });
    expect([misty(after).active!.damage, ash(after).bench.filter(Boolean).length]).toEqual([130, 1]);
    expect(misty(attack(s, 0, { amount: 0 })).active!.damage).toBe(110);
  });

  it('Proud Fang: 60 more with a Pokémon BREAK in play', () => {
    expect(misty(attack(setup(druddigon, plain, { energy: ['water'] }), 0)).active!.damage).toBe(20);
    expect(misty(attack(setup(druddigon, plain, { energy: ['water'], oppBench: [breakMon] }), 0)).active!.damage).toBe(80);
  });

  it('Calamity Blast: 3 Energy discarded, 50 to 2 Benched Pokémon', () => {
    const s = setup(hydreigonBreak, plain, { energy: ['psychic', 'darkness', 'test-special'], oppBench: [plain, plain] });
    const uids = ash(s).active!.energy.slice(1).map((e) => e.uid);
    const after = attack(s, 0, { energyUids: uids, benchSlots: [0, 1] });
    expect([misty(after).active!.damage, ...misty(after).bench.slice(0, 2).map((p) => p!.damage), ash(after).active!.energy.length]).toEqual([150, 50, 50, 1]);
  });

  it('Stall: only on the second player\'s first turn', () => {
    const s = setup(meowth, plain, { energy: ['water'], oppBench: [plain] });
    misty(s).bench[0]!.energy = [card({ id: 'water' })];
    expect(applyAction(s, 'ash', { type: 'ATTACK', attackIndex: 0, choices: { oppTarget: 0 } }).ok).toBe(false);
    s.turn = 2;
    expect(misty(attack(s, 0, { oppTarget: 0 })).bench[0]!.energy.length).toBe(0);
  });

  it('Raid: 30 more if it evolved from Meowth this turn', () => {
    const s = setup(meowth, plain, { energy: ['water'] });
    ash(s).active!.playedTurn = 0;
    const evolvedNow = act(s, 'ash', { type: 'EVOLVE', cardUid: hand(ash(s), persian), target: 'active' });
    expect(misty(attack(evolvedNow, 0)).active!.damage).toBe(60);
    expect(misty(attack(setup(persian, plain, { energy: ['water'] }), 0)).active!.damage).toBe(30);
  });

  it('Furry Chance: 60 more if the top card of the opponent\'s deck is an Energy card', () => {
    const s = setup(ambipom, plain, { energy: ['water'] });
    misty(s).deck.unshift(card({ id: 'water' }));
    expect(misty(attack(s, 0)).active!.damage).toBe(80);
    misty(s).deck[0] = card(plain);
    expect(misty(attack(s, 0)).active!.damage).toBe(20);
  });

  it('Sky Drop: 20 less for each Colorless in the Retreat Cost', () => {
    expect(misty(attack(setup(braviary, heavy, { energy: ['water'] }), 0)).active!.damage).toBe(60);
  });

  it('Volcanion-EX (Fire and Water): Weakness to either type applies', () => {
    expect(misty(attack(setup(volcanionEX, waterWeak, { energy: ['fire'] }), 0)).active!.damage).toBe(260);
  });
});

describe('Abilities', () => {
  it('Sonic Vision: no Energy needed with exactly 4 cards in the hand', () => {
    const s = setup(yanmega, plain);
    ash(s).hand = Array.from({ length: 4 }, () => card({ id: 'fire' }));
    expect(misty(attack(s, 0)).active!.damage).toBe(60);
    ash(s).hand.pop();
    expect(applyAction(s, 'ash', { type: 'ATTACK', attackIndex: 0 }).ok).toBe(false);
  });

  it('Play Ball: benched from the hand, up to 3 Poké Ball cards from the discard pile', () => {
    const s = setup(plain, plain);
    ash(s).discard.push(card(pokeBall), card(pokeBall), card(pokeBall), card(pokeBall), card({ id: 'fire' }));
    let after = act(s, 'ash', { type: 'PLAY_BENCH', cardUid: hand(ash(s), foongus), slot: 0 });
    expect(after.pendingChoice).toMatchObject({ kind: 'mayUse', power: 'playBall' });
    expect(settles(after).length).toBeGreaterThan(0);
    after = answer(after, { count: 0 });
    expect(ash(after).hand.filter((c) => c.defId === 'test-pokeball').length).toBe(3);
  });

  it('Steam Up: Basic Fire Pokémon do 30 more this turn for each use', () => {
    const s = setup(fireBasic, plain, { energy: ['fire'], bench: [volcanionEX] });
    hand(ash(s), { id: 'fire' });
    let after = use(s, 0, { cardUid: ash(s).hand.at(-1)!.uid });
    expect(ash(after).discard.some((c) => c.defId === 'fire')).toBe(true);
    expect(misty(attack(after, 0)).active!.damage).toBe(80);
    after = use(s, 0, { cardUid: ash(s).hand.at(-1)!.uid });
    ash(after).active = poke(evolved, ['fire']);
    expect(misty(attack(after, 0)).active!.damage).toBe(50);
  });

  it('Mega Boost: a Special Energy card from the hand onto a Mega Evolution Pokémon', () => {
    const s = setup(megaMon, plain, { bench: [clawitzer] });
    const uid = hand(ash(s), special);
    expect(ash(use(s, 0, { cardUid: uid, to: 'active' })).active!.energy.map((e) => e.defId)).toEqual(['test-special']);
    expect(error(applyAction(s, 'ash', { type: 'USE_POWER', source: 0, choices: { cardUid: uid, to: 0 } }))).toBeTruthy();
  });

  it('Shocking Light: 3 damage counters on a Pokémon-EX', () => {
    const s = setup(plain, plain, { bench: [ampharos], oppBench: [pokeEX] });
    expect(misty(use(s, 0, { oppTo: 0 })).bench[0]!.damage).toBe(30);
    expect(powerError(powerSit(setup(plain, plain, { bench: [ampharos] }), 0))).toBeTruthy();
  });

  it('Sinister Selection: one of the top 2 cards into the hand, the other discarded', () => {
    const s = setup(chandelure, plain);
    ash(s).deck.unshift(card({ id: 'water' }), card(plain));
    let after = use(s, 'active');
    after = answer(after, { cardUid: ash(after).deck.find((c) => c.defId === 'water')!.uid });
    expect([ash(after).hand.some((c) => c.defId === 'water'), ash(after).discard.some((c) => c.defId === 'test-plain')]).toEqual([true, true]);
  });

  it('Restored Barrier: the player\'s Restored Pokémon have no Weakness', () => {
    const fossil = def(mon('test-restored', 'Fossilmon', FI, 300, [], { restored: true, weakness: { type: G, multiplier: 2 } }));
    const s = setup(grassHitter, fossil, { energy: ['grass'] });
    expect(misty(attack(s, 0)).active!.damage).toBe(60);
    misty(s).bench[0] = poke(anorith);
    expect(misty(attack(s, 0)).active!.damage).toBe(30);
  });

  it('Poison Enzyme: no damage from a Poisoned attacker', () => {
    const s = setup(plain, toxicroak, { energy: ['water'] });
    expect(misty(attack(s, 0)).active!.damage).toBe(50);
    ash(s).active!.poison = 10;
    expect(misty(attack(s, 0)).active!.damage).toBe(0);
  });

  it('Heavy Bumper: 10 less for each Colorless in the attacker\'s Retreat Cost', () => {
    expect(misty(attack(setup(heavy, klinklang, { energy: ['water'] }), 0)).active!.damage).toBe(70);
  });

  it('Mystic Heart: nothing but damage to a Pokémon with Metal Energy attached', () => {
    const s = setup(amoonguss, magearna, { energy: ['grass'] });
    misty(s).active!.condition = 'confused';
    misty(s).active!.energy = [card({ id: 'metal' })];
    const after = attack(s, 0);
    expect([misty(after).active!.damage, misty(after).active!.condition]).toEqual([30, 'confused']);
  });

  it('Wonder Lock: Klefki as a Tool, no damage from Mega Evolution Pokémon, discarded at the end of the opponent\'s turn', () => {
    const s = setup(plain, megaMon, { bench: [klefki] });
    ash(s).bench[0]!.energy = [card({ id: 'fairy' })];
    let after = use(s, 0, { to: 'active' });
    expect([ash(after).bench[0], ash(after).active!.attached?.length, ash(after).discard.some((c) => c.defId === 'fairy')]).toEqual([null, 1, true]);
    after = endTurn(after, 'ash');
    misty(after).active!.energy = [card({ id: 'water' })];
    after = attack(after, 0, {}, 'misty');
    expect([ash(after).active!.damage, ash(after).active!.attached?.length ?? 0, ash(after).discard.some((c) => c.defId === 'xy11-80')]).toEqual([0, 0, true]);
  });

  it('Gale Wings: Talonflame may be put down as the Active Pokémon while setting up', () => {
    const s = setup(plain, plain);
    Object.assign(s, { phase: 'setup' });
    ash(s).active = null;
    const uid = hand(ash(s), talonflame);
    expect(act(s, 'ash', { type: 'SET_ACTIVE', cardUid: uid }).players.ash!.active!.card.defId).toBe('xy11-96');
    expect(error(applyAction(s, 'ash', { type: 'PLAY_BENCH', cardUid: uid, slot: 0 }))).toBeTruthy();
    expect(error(applyAction(s, 'ash', { type: 'SET_ACTIVE', cardUid: hand(ash(s), evolved) }))).toBeTruthy();
  });

  it('Sudden Cyclone: benched from the hand, the opponent switches their Active Pokémon', () => {
    const s = setup(plain, plain, { oppBench: [evolved] });
    let after = act(s, 'ash', { type: 'PLAY_BENCH', cardUid: hand(ash(s), hawlucha), slot: 0 });
    expect(after.pendingChoice).toMatchObject({ kind: 'mayUse', power: 'lightningBurst' });
    expect(settles(after).length).toBeGreaterThan(0);
    after = answer(after, { count: 0 });
    expect(misty(after).active!.card.defId).toBe('test-evolved');
  });
});

describe('Trainers', () => {
  it('Greedy Dice: played as it\'s taken as a Prize card; heads, 1 more Prize card', () => {
    const s = flips(setup(plain, weak, { energy: ['water'] }), true);
    misty(s).active!.damage = 60;
    misty(s).bench[0] = poke(plain);
    ash(s).prizes = [card(plain), card(plain), card(greedyDice)];
    const after = attack(s, 0);
    expect([ash(after).prizes.length, ash(after).discard.some((c) => c.defId === 'xy11-102'), ash(after).hand.filter((c) => c.defId === 'test-plain').length]).toEqual([1, true, 1]);
    expect(error(applyAction(s, 'ash', { type: 'PLAY_TRAINER', cardUid: hand(ash(s), greedyDice) }))).toBeTruthy();
  });

  it('Ninja Boy: a Basic Pokémon from the deck takes the place of one in play, keeping everything', () => {
    const s = setup(plain, plain, { energy: ['water'] });
    ash(s).active!.damage = 30;
    ash(s).deck.unshift(card(weak));
    let after = play(s, hand(ash(s), ninjaBoy), { target: 'active' });
    after = answer(after, { cardUid: ash(after).deck.find((c) => c.defId === 'test-weak')!.uid });
    expect([ash(after).active!.card.defId, ash(after).active!.damage, ash(after).active!.energy.length, ash(after).deck.some((c) => c.defId === 'test-plain')]).toEqual(['test-weak', 30, 1, true]);
  });

  it('Special Charge: 2 Special Energy cards shuffled into the deck', () => {
    const s = setup(plain, plain);
    ash(s).discard.push(card(special), card(special), card({ id: 'water' }));
    const deck = ash(s).deck.length;
    const uids = ash(s).discard.filter((c) => c.defId === 'test-special').map((c) => c.uid);
    expect(ash(play(s, hand(ash(s), specialCharge), { discardUids: uids })).deck.length).toBe(deck + 2);
  });

  it('Captivating Poké Puff: Basic Pokémon from the opponent\'s hand onto their Bench', () => {
    const s = setup(plain, plain);
    misty(s).hand = [card(plain), card({ id: 'water' })];
    let after = play(s, hand(ash(s), pokePuff));
    expect(after.pendingChoice?.kind).toBe('oppHandBasics');
    after = answer(after, { cardUid: misty(after).hand[0]!.uid });
    if (after.pendingChoice) after = answer(after, {});
    expect(misty(after).bench.filter(Boolean).length).toBe(1);
  });
});

describe('Pokémon Ranger', () => {
  const ranger = trainer('xy11-104', 'Pokémon Ranger', { supporter: true });
  const giratina = def(mon('xy7-57', 'Giratina-EX', 'dragon', 170, [['Chaos Wheel', [C], 100]], { pokemonEX: true }));
  const barrier = def(mon('test-omega', 'Omega', C, 100, [], { trait: 'omegaBarrier' } as object));

  it("removes every effect of attacks on each player and their Pokémon, not damage, Special Conditions or other cards' effects", () => {
    const s = setup(giratina, plain, { energy: ['water'] });
    let after = attack(s, 0);
    expect([misty(after).noSpecialEnergyUntil, misty(after).noToolsStadiumsUntil]).toEqual([s.turn + 1, s.turn + 1]);
    const t = after.turn;
    ash(after).active!.effects!.noAttack = t + 1;
    misty(after).active!.effects = { noRetreat: t, cantAttack: { target: 'x', until: t }, tailwind: t, notByAttack: ['tailwind'] };
    misty(after).active!.condition = 'asleep';
    misty(after).active!.lightningRod = true;
    misty(after).powersOffUntil = t; // Goop Gas Attack, a Trainer card's: not recorded as an attack's
    after = play(after, hand(misty(after), ranger), {}, 'misty');
    const m = misty(after);
    expect([m.noSpecialEnergyUntil, m.noToolsStadiumsUntil, m.attackEffects, m.active!.effects, m.active!.lightningRod]).toEqual([undefined, undefined, undefined, { tailwind: t, notByAttack: ['tailwind'] }, undefined]);
    expect([m.active!.damage, m.active!.condition, m.powersOffUntil, ash(after).active!.effects]).toEqual([100, 'asleep', t, { lastAttack: { name: 'Chaos Wheel', turn: s.turn } }]);
  });

  it("can't be played with no effect of an attack to remove", () => {
    const s = setup(plain, plain);
    expect(error(applyAction(s, 'ash', { type: 'PLAY_TRAINER', cardUid: hand(ash(s), ranger) }))).toBe('There are no effects of attacks to remove');
    misty(s).active!.effects = { noRetreat: s.turn };
    expect(error(applyAction(s, 'ash', { type: 'PLAY_TRAINER', cardUid: hand(ash(s), ranger) }))).toBe('');
  });

  it("leaves the opponent's Pokémon with Ω Barrier", () => {
    const s = setup(plain, barrier);
    misty(s).active!.effects = { noRetreat: s.turn };
    expect(error(applyAction(s, 'ash', { type: 'PLAY_TRAINER', cardUid: hand(ash(s), ranger) }))).toBe('There are no effects of attacks to remove');
  });
});

describe('Pokémon Ranger and the CPU', () => {
  const ranger = trainer('xy11-104', 'Pokémon Ranger', { supporter: true });
  const giratina = def(mon('xy7-57', 'Giratina-EX', 'dragon', 170, [['Chaos Wheel', [C], 100]], { pokemonEX: true }));

  it('the gym leader plays it when attacks hold it back more than the player, not otherwise', async () => {
    const { gymLeaderCpu } = await import('../cpu/gym-leader.js');
    const s = setup(giratina, plain, { energy: ['water'] });
    let after = attack(s, 0);
    let uid = hand(misty(after), ranger);
    misty(after).active!.effects = { noRetreat: after.turn };
    expect(gymLeaderCpu(after, 'misty')).toMatchObject({ type: 'PLAY_TRAINER', cardUid: uid });
    after = attack(setup(plain, plain, { energy: ['water'] }), 0);
    uid = hand(misty(after), ranger);
    ash(after).active!.effects = { noRetreat: after.turn + 1 };
    expect(gymLeaderCpu(after, 'misty')).not.toMatchObject({ type: 'PLAY_TRAINER', cardUid: uid });
  });
});

describe('Wicked Wind', () => {
  const shiftry = def(mon('xy11-11', 'Shiftry', G, 140, [['Wicked Wind', [G], 40], ['Extrasensory', [C, C], 60]], { types: [G, D], stage: 'stage2' }));
  const narrowGym = trainer('gym1-124', 'Narrow Gym');
  const fairyGarden = trainer('xy1-117', 'Fairy Garden');
  const delinquent = trainer('xy9-98', 'Delinquent', { supporter: true });
  const muscleBand = trainer('xy1-121', 'Muscle Band');
  const band = () => ({ card: card(muscleBand), until: Number.MAX_SAFE_INTEGER, tool: true });
  const bench = (s: GameState, p: PlayerState) => applyAction(s, p.id, { type: 'PLAY_BENCH', cardUid: hand(p, plain), slot: p.bench.indexOf(null) });

  it("each Stadium and Pokémon Tool in play has no effect through the opponent's next turn, then works again", () => {
    const s = setup(shiftry, plain, { energy: ['grass'], bench: [plain, plain, plain, plain], oppBench: [plain, plain, plain, plain] });
    s.stadium = { card: card(narrowGym), owner: 'misty' };
    misty(s).active!.attached = [band()];
    misty(s).active!.energy = [card({ id: 'water' })];
    let after = attack(s, 0);
    expect([misty(after).active!.damage, after.wickedWindUntil, misty(after).active!.toolsMuted]).toEqual([40, s.turn + 1, true]);
    // The opponent's turn: Narrow Gym leaves room for a 5th Benched Pokémon, and Muscle Band adds nothing.
    expect(error(bench(after, misty(after)))).toBe('');
    after = act(after, 'misty', { type: 'PLAY_BENCH', cardUid: misty(after).hand.at(-1)!.uid, slot: 4 });
    after = attack(after, 0, {}, 'misty');
    expect([misty(after).bench.filter(Boolean).length, ash(after).active!.damage]).toEqual([5, 50]);
    // The attacking player's next turn: both work again (the 5th Benched Pokémon stays).
    expect([after.turn, misty(after).active!.toolsMuted, error(bench(after, ash(after)))]).toEqual([s.turn + 2, undefined, 'Your Bench is full (Narrow Gym limits it)']);
    expect(misty(after).bench.filter(Boolean).length).toBe(5);
  });

  it('a muted Stadium is still a card in play: replaced, discarded, and kept to its name; one played meanwhile does nothing either', () => {
    const muted = () => {
      const s = setup(plain, plain, { oppBench: [plain, plain, plain, plain, plain] });
      s.stadium = { card: card(narrowGym), owner: 'misty' };
      s.wickedWindUntil = s.turn;
      return s;
    };
    let s = muted();
    expect(error(applyAction(s, 'ash', { type: 'PLAY_TRAINER', cardUid: hand(ash(s), narrowGym) }))).toBe('Narrow Gym is already in play');
    s = muted();
    let after = play(s, hand(ash(s), fairyGarden));
    expect([after.stadium?.card.defId, misty(after).discard.some((c) => c.defId === 'gym1-124')]).toEqual(['xy1-117', true]);
    s = muted();
    after = play(s, hand(ash(s), delinquent));
    expect([after.stadium ?? null, misty(after).discard.some((c) => c.defId === 'gym1-124')]).toEqual([null, true]);
    // Narrow Gym played while the Wind works: no one returns a Benched Pokémon.
    s = muted();
    s.stadium = { card: card(fairyGarden), owner: 'misty' };
    after = play(s, hand(ash(s), narrowGym));
    expect([after.stadium?.card.defId, after.pendingChoice ?? null, misty(after).bench.filter(Boolean).length]).toEqual(['gym1-124', null, 5]);
  });
});
