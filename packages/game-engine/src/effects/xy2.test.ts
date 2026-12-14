import { describe, expect, it } from 'vitest';
import type { CardDef, EnergyType, PokemonCardDef } from '../cards.js';
import { applyAction, type GameState, type InPlayPokemon, type PlayerState } from '../index.js';
import { act, attack, C, duel, F, FI, flips, G, L, mon, P, settles, W } from './test-kit.js';

// Flashfire (README: Generation 6): its attacks (its own and the XY wordings it's the first to use), Abilities and Trainers.
// The cards are set up here (not in test-kit's BY_NAME): `setup` puts them into a duel's library.
const D: EnergyType = 'darkness';
const Y: EnergyType = 'fairy';
const ash = (s: GameState) => s.players.ash!;
const misty = (s: GameState) => s.players.misty!;

const LIB: Record<string, CardDef> = {};
const def = <T extends CardDef>(d: T) => ((LIB[d.id] = d), d);
const trainer = (id: string, name: string, extra: object = {}) => def({ id, kind: 'trainer', name, imageUrl: null, text: '', ...extra });
const power = (name: string) => ({ power: { name, text: '' } });

const caterpie = def(mon('xy2-1', 'Caterpie', G, 40, [['Bug Bite', [G], 10]], power('Adaptive Evolution')));
const metapod = def(mon('xy2-2', 'Metapod', G, 70, [], { stage: 'stage1', evolvesFrom: 'Caterpie', ...power('Adaptive Evolution') }));
const butterfree = def(mon('xy2-3', 'Butterfree', G, 130, [['Quiver Dance', [G], 0]], { stage: 'stage2', evolvesFrom: 'Metapod' }));
const shiftry = def(mon('xy2-7', 'Shiftry', G, 140, [['Deranged Dance', [G, C, C], 20]], { stage: 'stage2', ...power('Leaf Draw') }));
const roserade = def(mon('xy2-9', 'Roserade', G, 90, [['Whiplash', [G], 0]], { stage: 'stage1' }));
const maractus = def(mon('xy2-10', 'Maractus', G, 90, [['Exciting Shake', [G], 0], ['Prickly Needles', [G, C], 30]]));
const charizard = def(mon('xy2-11', 'Charizard-EX', F, 180, [['Stoke', [C], 0]], { pokemonEX: true }));
const pyroar = def(mon('xy2-20', 'Pyroar', F, 110, [['Scorching Fang', [F, C, C], 60]], { stage: 'stage1', ...power('Intimidating Mane') }));
const qwilfish = def(mon('xy2-21', 'Qwilfish', W, 80, [], power('Counterattack Quills')));
const milotic = def(mon('xy2-23', 'Milotic', W, 100, [], { stage: 'stage1', ...power('Energy Grace') }));
const luvdisc = def(mon('xy2-27', 'Luvdisc', W, 60, [['Heart Wink', [C], 0]]));
const luxio = def(mon('xy2-33', 'Luxio', L, 80, [['Electricounter', [L, L, C], 40]], { stage: 'stage1' }));
const luxray = def(mon('xy2-34', 'Luxray', L, 140, [['Fang Snipe', [L, C], 40], ['Wild Charge', [L, C, C], 120]], { stage: 'stage2' }));
const duskull = def(mon('xy2-38', 'Duskull', P, 50, [['Revival', [C], 0]]));
const dusknoir = def(mon('xy2-40', 'Dusknoir', P, 130, [['Pain Pellets', [P, C, C], 0]], { stage: 'stage2', ...power('Shadow Void') }));
const barbaracle = def(mon('xy2-49', 'Barbaracle', FI, 110, [['Rock Rush', [FI, FI], 30]], { stage: 'stage1' }));
const sneasel = def(mon('xy2-50', 'Sneasel', D, 60, [['Flash Claw', [D, C], 0]]));
const forretress = def(mon('xy2-60', 'Forretress', 'metal', 100, [], { stage: 'stage1', evolvesFrom: 'Pineco', ...power('Thorn Tempest') }));
const pineco = def(mon('test-pineco', 'Pineco', G, 60, []));
const durant = def(mon('xy2-61', 'Durant', 'metal', 70, [['Chip Off', [C], 0]]));
const floette = def(mon('xy2-64', 'Floette', Y, 70, [], { stage: 'stage1', ...power('Flower Veil') }));
const florges = def(mon('xy2-66', 'Florges', Y, 110, [['Brilliant Search', [C], 0]], { stage: 'stage2' }));
const carbink = def(mon('xy2-68', 'Carbink', FI, 70, [['Wonder Blast', [C, C, C], 40]]));
const dragalge = def(mon('xy2-71', 'Dragalge', P, 100, [], { stage: 'stage1', ...power('Poison Barrier') }));
const goodra = def(mon('xy2-74', 'Goodra', 'dragon' as EnergyType, 150, [], { stage: 'stage2', ...power('Gooey Regeneration') }));
const snorlax = def(mon('xy2-80', 'Snorlax', C, 130, [], power('Stir and Snooze')));
const furret = def(mon('xy2-82', 'Furret', C, 90, [['Buried Treasure Hunt', [C], 0]], { stage: 'stage1' }));
const miltank = def(mon('xy2-83', 'Miltank', C, 100, [['Powerful Friends', [C], 10]]));
const target = def(mon('test-target', 'Target', W, 200, []));
const stage2 = def(mon('test-stage2', 'Big', W, 200, [], { stage: 'stage2' }));
const resistant = def(mon('test-resistant', 'Resistant', W, 200, [], { resistance: { type: L, amount: 20 } }));
const fairy = def({ id: 'test-fairy', kind: 'energy', name: 'Fairy Energy', imageUrl: null, energyType: Y });
const blacksmith = trainer('xy2-88', 'Blacksmith');
const fieryTorch = trainer('xy2-89', 'Fiery Torch');
const lysandre = trainer('xy2-90', 'Lysandre');
const palPad = trainer('xy2-92', 'Pal Pad');
const centerLady = trainer('xy2-93', 'Pokémon Center Lady');
const fanClub = trainer('xy2-94', 'Pokémon Fan Club');
const cube = trainer('xy2-95', 'Protection Cube');
const sacredAsh = trainer('xy2-96', 'Sacred Ash');
const megaphone = trainer('xy2-97', 'Startling Megaphone');
const shovel = trainer('xy2-98', 'Trick Shovel');
const hardCharm = trainer('xy1-119', 'Hard Charm');
trainer('xy2-91', 'Magnetic Storm');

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
  return s;
}
const hand = (p: PlayerState, d: CardDef | { id: string }) => {
  const c = card(d);
  p.hand.push(c);
  return c.uid;
};
const tool = (p: InPlayPokemon, d: CardDef) => (p.attached ??= []).push({ card: card(d), until: Number.MAX_SAFE_INTEGER, tool: true });
const play = (s: GameState, cardUid: string, choices = {}) => act(s, 'ash', { type: 'PLAY_TRAINER', cardUid, choices });
const use = (s: GameState, source: 'active' | number, choices = {}, player = 'ash') => act(s, player, { type: 'USE_POWER', source, choices });
const answer = (s: GameState, a: object) => act(s, s.pendingChoice!.player, { type: 'RESOLVE_CHOICE', ...a });

describe('XY wordings (XY_TEMPLATES)', () => {
  it('Whiplash: coins until tails, an Energy card off the Defending Pokémon for each heads', () => {
    const s = setup(roserade, target, { energy: ['grass'] });
    misty(s).active!.energy = [card({ id: 'water' }), card({ id: 'water' }), card({ id: 'water' })];
    expect(misty(attack(flips(s, true, true, false), 0)).active!.energy).toHaveLength(1);
  });

  it('Fang Snipe: a Trainer card from the opponent\'s hand discarded', () => {
    const s = setup(luxray, target, { energy: ['lightning', 'fire'] });
    misty(s).hand = [card(target), card(lysandre)];
    // One Trainer card: taken at once (the same-card rule); two different ones: asked.
    const after = attack(s, 0);
    expect(misty(after).discard.some((c) => c.defId === 'xy2-90')).toBe(true);
    expect(misty(after).active!.damage).toBe(40);
    misty(s).hand.push(card(palPad));
    const asked = attack(s, 0);
    expect(asked.pendingChoice).toMatchObject({ kind: 'oppHandTrainer', place: 'discard' });
    expect(settles(asked).length).toBeGreaterThan(0);
  });

  it('Brilliant Search: up to 3 cards from the deck; Revival: a Basic Pokémon from the opponent\'s discard pile onto their Bench', () => {
    const s = setup(florges, target, { energy: ['fire'] });
    expect(ash(attack(s, 0)).hand).toHaveLength(ash(s).hand.length + 3);
    const r = setup(duskull, target, { energy: ['fire'] });
    misty(r).discard.push({ uid: 'dead', defId: 'test-target' });
    expect(misty(attack(r, 0, { oppDiscardUid: 'dead' })).bench[0]).toMatchObject({ card: { uid: 'dead' }, damage: 0 });
  });
});

describe('attacks', () => {
  it('Quiver Dance: a basic Energy card from the deck onto it, then 40 healed', () => {
    const s = setup(butterfree, target, { energy: ['grass'] });
    ash(s).active!.damage = 60;
    ash(s).deck.unshift({ uid: 'g', defId: 'grass' });
    const after = attack(s, 0);
    expect(ash(after).active).toMatchObject({ damage: 20 });
    expect(ash(after).active!.energy.map((e) => e.uid)).toContain('g');
  });

  it('Deranged Dance: 20 for each Benched Pokémon, both players\'; Powerful Friends: 70 more with a Stage 2 on the Bench', () => {
    expect(misty(attack(setup(shiftry, target, { energy: ['grass', 'fire', 'fire'], bench: [target, target], oppBench: [target] }), 0)).active!.damage).toBe(60);
    expect(misty(attack(setup(miltank, target, { energy: ['fire'], bench: [stage2] }), 0)).active!.damage).toBe(80);
    expect(misty(attack(setup(miltank, target, { energy: ['fire'], bench: [target] }), 0)).active!.damage).toBe(10);
  });

  it('Exciting Shake: Prickly Needles flips 6 coins during the player\'s next turn', () => {
    const s = setup(maractus, target, { energy: ['grass', 'fire'] });
    const shaken = attack(s, 0);
    expect(ash(shaken).active!.effects?.excitingShake).toBe(s.turn + 2);
    ash(s).active!.effects = { excitingShake: s.turn };
    expect(misty(attack(flips(s, true, true, true, true, true, true), 1)).active!.damage).toBe(180);
    delete ash(s).active!.effects;
    expect(misty(attack(flips(s, true, true), 1)).active!.damage).toBe(60);
  });

  it('Stoke (Charizard-EX, as the promo XY29): heads, up to 3 basic Energy cards from the deck onto it', () => {
    const s = setup(charizard, target, { energy: ['fire'] });
    expect(attack(flips(s, true), 0).pendingChoice).toMatchObject({ kind: 'pickFromDeck', filter: 'basicEnergy', count: 3, attachToActive: true });
    expect(attack(flips(s, false), 0).pendingChoice).toBeFalsy();
  });

  it('Heart Wink: heads, the opponent draws no card at the beginning of their next turn', () => {
    const s = setup(luvdisc, target, { energy: ['water'] });
    const before = misty(s).hand.length;
    const after = attack(flips(s, true), 0);
    expect(misty(after).hand).toHaveLength(before);
    expect(misty(after).noDrawTurn).toBeUndefined();
    expect(misty(attack(flips(s, false), 0)).hand).toHaveLength(before + 1);
  });

  it('Electricounter: 40 for each Prize card the opponent has taken; Wonder Blast: 20 more for each Fairy Energy', () => {
    const s = setup(luxio, target, { energy: ['lightning', 'lightning', 'fire'] });
    misty(s).prizes = misty(s).prizes.slice(0, 4);
    expect(misty(attack(s, 0)).active!.damage).toBe(80);
    expect(misty(attack(setup(carbink, target, { energy: ['test-fairy', 'test-fairy', 'fire'] }), 0)).active!.damage).toBe(80);
  });

  it('Pain Pellets: as many damage counters as it has on 1 of the opponent\'s Pokémon', () => {
    const s = setup(dusknoir, target, { energy: ['psychic', 'fire', 'fire'], oppBench: [target] });
    ash(s).active!.damage = 50;
    expect(misty(attack(s, 0, { oppTarget: 0 })).bench[0]!.damage).toBe(50);
  });

  it('Rock Rush: Fighting Energy cards discarded from the hand, 30 each', () => {
    const s = setup(barbaracle, target, { energy: ['fighting', 'fighting'] });
    ash(s).hand = [card({ id: 'fighting' }), card({ id: 'fighting' }), card({ id: 'fighting' }), card(target)];
    const after = attack(s, 0, { amount: 2 });
    expect(misty(after).active!.damage).toBe(60);
    expect(ash(after).hand).toHaveLength(2);
  });

  it('Flash Claw: the opponent discards a card; Chip Off: their hand discarded at random down to 4', () => {
    const s = setup(sneasel, target, { energy: ['test-dark', 'fire'] });
    s.cards = { ...s.cards, 'test-dark': { id: 'test-dark', kind: 'energy', name: 'Darkness Energy', imageUrl: null, energyType: D } };
    misty(s).hand = [card(target), card(palPad)];
    expect(attack(s, 0).pendingChoice).toMatchObject({ player: 'misty', kind: 'discardFromHand', count: 1 });
    const d = setup(durant, target, { energy: ['fire'] });
    misty(d).hand = Array.from({ length: 7 }, () => card(target));
    const after = attack(d, 0);
    expect(misty(after).hand.length).toBeLessThanOrEqual(5);
    expect(misty(after).discard).toHaveLength(3);
  });

  it('Buried Treasure Hunt: 2 of the top 4 cards into the hand, the rest discarded', () => {
    const s = setup(furret, target, { energy: ['fire'] });
    const before = ash(s).hand.length;
    const after = attack(s, 0);
    expect([ash(after).hand.length, ash(after).discard.length]).toEqual([before + 2, 2]);
    ash(s).deck.unshift(card(palPad));
    const asked = attack(s, 0);
    expect(asked.pendingChoice).toMatchObject({ kind: 'pickFromTop', take: 2 });
    expect(settles(asked).length).toBeGreaterThan(0);
  });
});

describe('Abilities', () => {
  it('Adaptive Evolution: Caterpie evolves the turn it was played', () => {
    const s = setup(caterpie, target);
    ash(s).active!.playedTurn = s.turn;
    expect(ash(act(s, 'ash', { type: 'EVOLVE', cardUid: hand(ash(s), metapod), target: 'active' })).active!.card.defId).toBe('xy2-2');
    const p = setup(pineco, target);
    ash(p).active!.playedTurn = p.turn;
    expect(applyAction(p, 'ash', { type: 'EVOLVE', cardUid: hand(ash(p), forretress), target: 'active' }).ok).toBe(false);
  });

  it('Leaf Draw: a Grass Energy card discarded from the hand, 3 cards drawn', () => {
    const s = setup(shiftry, target);
    ash(s).hand = [];
    const grass = hand(ash(s), { id: 'grass' });
    const after = use(s, 'active', { cardUid: grass });
    expect(ash(after).hand).toHaveLength(3);
    expect(ash(after).discard.some((c) => c.uid === grass)).toBe(true);
  });

  it('Intimidating Mane: no damage from the opponent\'s Basic Pokémon; Counterattack Quills: 2 damage counters on the attacker', () => {
    expect(misty(attack(setup(luvdisc, pyroar, { energy: ['water'] }), 0)).active!.damage).toBe(0);
    const s = setup(miltank, qwilfish, { energy: ['fire'] });
    expect(ash(attack(s, 0)).active!.damage).toBe(20);
  });

  it('Energy Grace: Milotic Knocked Out, then 3 basic Energy cards from the discard pile (its own among them) to 1 Pokémon', () => {
    const s = setup(target, target, { bench: [milotic, target, charizard] });
    ash(s).bench[0]!.energy = [card({ id: 'water' })];
    ash(s).discard = [card({ id: 'fire' }), card({ id: 'fire' })];
    expect(applyAction(s, 'ash', { type: 'USE_POWER', source: 0, choices: { to: 2 } }).ok).toBe(false);
    const asked = use(s, 0, { to: 1 });
    expect(asked.pendingChoice).toMatchObject({ kind: 'attachFromDiscard', count: 3, target: 1 });
    const ends = settles(asked);
    expect(ends.some((e) => ash(e).bench[1]?.energy.length === 3 && !ash(e).bench[0])).toBe(true);
  });

  it('Shadow Void: a damage counter moved from another of the player\'s Pokémon to Dusknoir', () => {
    const s = setup(dusknoir, target, { bench: [target] });
    ash(s).bench[0]!.damage = 20;
    const after = use(use(s, 'active', { from: 0 }), 'active', { from: 0 });
    expect([ash(after).active!.damage, ash(after).bench[0]!.damage]).toEqual([20, 0]);
  });

  it('Thorn Tempest: as it evolves from the hand, may put a damage counter on each of the opponent\'s Pokémon', () => {
    const s = setup(pineco, target, { oppBench: [target] });
    const asked = act(s, 'ash', { type: 'EVOLVE', cardUid: hand(ash(s), forretress), target: 'active' });
    expect(asked.pendingChoice).toMatchObject({ kind: 'mayUse', power: 'evoThunder' });
    const after = answer(asked, { count: 0 });
    expect([misty(after).active!.damage, misty(after).bench[0]!.damage]).toEqual([10, 10]);
  });

  it('Flower Veil: 20 more HP for each of the player\'s Grass Pokémon', () => {
    const after = attack(setup(miltank, roserade, { energy: ['fire'], oppBench: [floette, floette, target] }), 0);
    expect(misty(after).active!.hpPlus).toBe(40);
    expect(misty(after).bench[2]!.hpPlus ?? 0).toBe(0);
  });

  it('Poison Barrier: the opponent\'s Poisoned Active Pokémon can\'t retreat', () => {
    const s = setup(target, dragalge, { energy: ['water'], bench: [target] });
    ash(s).active!.poison = 10;
    expect(applyAction(s, 'ash', { type: 'RETREAT', slot: 0, energyUids: [ash(s).active!.energy[0]!.uid] }).ok).toBe(false);
    ash(s).active!.poison = 0;
    expect(applyAction(s, 'ash', { type: 'RETREAT', slot: 0, energyUids: [ash(s).active!.energy[0]!.uid] }).ok).toBe(true);
  });

  it('Gooey Regeneration: an Energy card discarded, 60 healed, as often as the player likes', () => {
    const s = setup(goodra, target, { energy: ['water', 'fire'] });
    ash(s).active!.damage = 100;
    const once = use(s, 'active', { energyUid: ash(s).active!.energy[0]!.uid });
    const twice = use(once, 'active', { energyUid: ash(once).active!.energy[0]!.uid });
    expect(ash(twice).active).toMatchObject({ damage: 0, energy: [] });
    expect(applyAction(twice, 'ash', { type: 'USE_POWER', source: 'active', choices: {} }).ok).toBe(false);
  });

  it('Stir and Snooze: Asleep, it wakes up only on 2 heads', () => {
    const s = setup(snorlax, target);
    ash(s).active!.condition = 'asleep';
    expect(ash(act(flips(s, true, false), 'ash', { type: 'END_TURN' })).active!.condition).toBe('asleep');
    expect(ash(act(flips(s, true, true), 'ash', { type: 'END_TURN' })).active!.condition).toBeFalsy();
  });
});

describe('Trainers', () => {
  it('Blacksmith: 2 Fire Energy cards from the discard pile to a Fire Pokémon', () => {
    const s = setup(pyroar, target);
    ash(s).discard = [card({ id: 'fire' }), card({ id: 'fire' }), card({ id: 'water' })];
    expect(ash(play(s, hand(ash(s), blacksmith), { target: 'active' })).active!.energy.map((e) => e.defId)).toEqual(['fire', 'fire']);
    const none = setup(target, target);
    expect(applyAction(none, 'ash', { type: 'PLAY_TRAINER', cardUid: hand(ash(none), blacksmith), choices: { target: 'active' } }).ok).toBe(false);
  });

  it('Fiery Torch: a Fire Energy card discarded, 2 cards drawn', () => {
    const s = setup(target, target);
    ash(s).hand = [];
    const fire = hand(ash(s), { id: 'fire' });
    const after = play(s, hand(ash(s), fieryTorch), { handUids: [fire] });
    expect(ash(after).hand).toHaveLength(2);
    expect(applyAction(s, 'ash', { type: 'PLAY_TRAINER', cardUid: hand(ash(after), fieryTorch) }).ok).toBe(false);
  });

  it('Lysandre: a Supporter switching in one of the opponent\'s Benched Pokémon', () => {
    const s = setup(target, target, { oppBench: [luvdisc] });
    const after = play(s, hand(ash(s), lysandre), { oppTarget: 0 });
    expect(misty(after).active!.card.defId).toBe('xy2-27');
    expect(ash(after).supporterTurn).toBe(s.turn);
  });

  it('Magnetic Storm: no Resistance; Protection Cube: no damage from its own attack', () => {
    const s = setup(luxray, resistant, { energy: ['lightning', 'lightning', 'fire'] });
    expect(misty(attack(s, 0)).active!.damage).toBe(20);
    s.stadium = { card: { uid: 'ms', defId: 'xy2-91' }, owner: 'misty' };
    expect(misty(attack(s, 0)).active!.damage).toBe(40);
    const w = setup(luxray, target, { energy: ['lightning', 'lightning', 'fire'] });
    expect(ash(attack(w, 1)).active!.damage).toBe(30);
    tool(ash(w).active!, cube);
    expect(ash(attack(w, 1)).active!.damage).toBe(0);
  });

  it('Pal Pad: up to 2 Supporter cards back into the deck; Sacred Ash: up to 5 Pokémon', () => {
    const s = setup(target, target);
    ash(s).discard = [card(lysandre), card(centerLady), card(target)];
    const asked = play(s, hand(ash(s), palPad));
    expect(asked.pendingChoice).toMatchObject({ kind: 'discardToDeck', count: 2, filter: 'supporter' });
    expect(settles(asked).length).toBeGreaterThan(0);
    const after = answer(answer(asked, { cardUid: ash(s).discard[0]!.uid }), { cardUid: ash(s).discard[1]!.uid });
    expect(ash(after).discard.map((c) => c.defId).sort()).toEqual(['test-target', 'xy2-92']);
    expect(play(s, hand(ash(s), sacredAsh)).pendingChoice).toMatchObject({ kind: 'discardToDeck', count: 5 });
  });

  it('Pokémon Center Lady: 60 healed and the Special Conditions removed; Pokémon Fan Club: up to 2 Basic Pokémon', () => {
    const s = setup(target, target);
    Object.assign(ash(s).active!, { damage: 80, condition: 'confused', poison: 10 });
    const after = play(s, hand(ash(s), centerLady), { target: 'active' });
    expect(ash(after).active).toMatchObject({ damage: 20, condition: null, poison: 0 });
    expect(ash(play(s, hand(ash(s), fanClub))).hand).toHaveLength(ash(s).hand.length + 1);
  });

  it('Startling Megaphone: every Pokémon Tool on the opponent\'s Pokémon discarded', () => {
    const s = setup(target, target, { oppBench: [target] });
    tool(misty(s).active!, hardCharm);
    tool(misty(s).bench[0]!, hardCharm);
    tool(ash(s).active!, hardCharm);
    const after = play(s, hand(ash(s), megaphone));
    expect([misty(after).active!.attached ?? [], misty(after).bench[0]!.attached ?? []].every((a) => !a.length)).toBe(true);
    expect(ash(after).active!.attached).toHaveLength(1);
  });

  it('Trick Shovel: the top card of either deck discarded or left', () => {
    const s = setup(target, target);
    const top = misty(s).deck[0]!.uid;
    const asked = play(s, hand(ash(s), shovel), { pick: 1 });
    expect(asked.pendingChoice).toMatchObject({ kind: 'trickShovel', deckOwner: 'misty' });
    expect(misty(answer(asked, { count: 0 })).discard.some((c) => c.uid === top)).toBe(true);
    expect(misty(answer(asked, { count: 1 })).deck[0]!.uid).toBe(top);
    expect(settles(asked).length).toBeGreaterThan(0);
  });
});
