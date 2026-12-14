import { describe, expect, it } from 'vitest';
import { type CardDef, type EnergyType, type PokemonCardDef } from '../cards.js';
import { applyAction, type GameState, type InPlayPokemon, type PlayerState } from '../index.js';
import { baseUid } from '../status.js';
import { act, attack, C, duel, endTurn, F, flips, G, L, mon, P, settles, W } from './test-kit.js';

// Generations (README: Generation 6): its attacks, Abilities and Trainers that aren't reprints. The cards are set up here
// (not in test-kit's BY_NAME): `setup` puts them into a duel's library.
const Y: EnergyType = 'fairy';
const ash = (s: GameState) => s.players.ash!;
const misty = (s: GameState) => s.players.misty!;

const LIB: Record<string, CardDef> = {};
const def = <T extends CardDef>(d: T) => ((LIB[d.id] = d), d);
const trainer = (id: string, name: string, extra: object = {}) => def({ id, kind: 'trainer', name, imageUrl: null, text: '', ...extra });
const power = (name: string) => ({ power: { name, text: '' } });

const leafeon = def(mon('g1-10', 'Leafeon-EX', G, 170, [["Nature's Breath", [C], 90]], { pokemonEX: true }));
const ninetales = def(mon('g1-13', 'Ninetales-EX', F, 170, [['Flare Bonus', [C], 0]], { pokemonEX: true }));
const mBlastoise = def(mon('g1-18', 'M Blastoise-EX', W, 220, [['Dread Launcher', [C], 180]], { stage: 'mega', evolvesFrom: 'Blastoise-EX', pokemonEX: true }));
const jolteon = def(mon('g1-28', 'Jolteon-EX', L, 160, [['Swift', [C], 30], ['Flash Ray', [C], 70]], { pokemonEX: true }));
const slowpoke = def(mon('g1-32', 'Slowpoke', P, 50, [['Spacing Out', [C], 0], ['Scavenge', [C], 0]]));
const meowstic = def(mon('g1-37', 'Meowstic-EX', P, 160, [['Mind Shock', [C], 60]], { pokemonEX: true, ...power('Shadow Ear') }));
const sylveon = def(mon('g1-RC21', 'Sylveon-EX', Y, 170, [['Precious Ribbon', [C], 100]], { pokemonEX: true }));
const altaria = def(mon('g1-RC24', 'Altaria', Y, 90, [['Fairy Friend', [C], 30]], { stage: 'stage1', evolvesFrom: 'Swablu' }));
const fletchling = def(mon('g1-RC25', 'Fletchling', C, 40, [['Warble', [C], 0]]));
const charmander = def(mon('g1-RC3', 'Charmander', F, 70, [['Playful', [C], 20]]));
const charmeleon = def(mon('test-charmeleon', 'Charmeleon', F, 90, [['Slash', [C], 50]], { stage: 'stage1', evolvesFrom: 'Charmander' }));
const charizard = def(mon('g1-RC5', 'Charizard', F, 160, [['Recall', [C], 0], ['Combustion Blast', [C], 130]], { stage: 'stage2', evolvesFrom: 'Charmeleon' }));
const flareon = def(mon('g1-RC6', 'Flareon-EX', F, 170, [['Blaze Ball', [C], 50]], { pokemonEX: true, ...power('Flash Fire') }));
const froslass = def(mon('g1-RC8', 'Froslass', W, 90, [['Snowy Drop', [C], 0]], { stage: 'stage1', evolvesFrom: 'Snorunt', ...power('Drag Along') }));
const plain = def(mon('test-plain', 'Plain', C, 300, [['Plain Hit', [C], 50]]));
const grassMon = def(mon('test-grass', 'Grassmon', G, 300, []));
const fairyMon = def(mon('test-fairy', 'Fairymon', Y, 300, [['Fairy Hit', [C], 50]]));
const evolved = def(mon('test-evolved', 'Evolved', C, 300, [['Evolved Hit', [C], 50]], { stage: 'stage1', evolvesFrom: 'Plain' }));
def({ id: 'fairy', kind: 'energy', name: 'Fairy Energy', imageUrl: null, energyType: Y });
def({ id: 'test-special', kind: 'energy', name: 'Double Colorless Energy', imageUrl: null, energyType: C, amount: 2, basic: false });
const clemont = trainer('g1-59', 'Clemont');
const imakuni = trainer('g1-63', 'Imakuni?');
const olympia = trainer('g1-66', 'Olympia');
const revitalizer = trainer('g1-70', 'Revitalizer');
const grunt = trainer('g1-73a', 'Team Flare Grunt');
const crown = trainer('g1-RC26', 'Floral Crown');
const item = trainer('test-item', 'Some Item');
const item2 = trainer('test-item2', 'Another Item');
def({ id: 'test-fire-special', kind: 'energy', name: 'Fire Special', imageUrl: null, energyType: F, basic: false });

let n = 0;
const card = (d: CardDef | { id: string }) => ({ uid: `${d.id}-${n++}`, defId: d.id });
const poke = (d: PokemonCardDef, energy: string[] = []): InPlayPokemon => ({ card: card(d), evolvedFrom: [], damage: 0, energy: energy.map((e) => ({ uid: `${e}-${n++}`, defId: e })), playedTurn: 0 });
function setup(attacker: PokemonCardDef, defender: PokemonCardDef, opts: { energy?: string[]; oppEnergy?: string[]; bench?: PokemonCardDef[]; oppBench?: PokemonCardDef[] } = {}): GameState {
  const s = duel('charmander', 'charmander');
  s.cards = { ...s.cards, ...LIB };
  ash(s).active = poke(attacker, opts.energy);
  misty(s).active = poke(defender, opts.oppEnergy);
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
const tool = (p: InPlayPokemon, d: CardDef) => (p.attached ??= []).push({ card: card(d), until: Number.MAX_SAFE_INTEGER, tool: true });
const play = (s: GameState, cardUid: string, choices = {}, player = 'ash') => act(s, player, { type: 'PLAY_TRAINER', cardUid, choices });
const use = (s: GameState, source: 'active' | number, choices = {}) => act(s, 'ash', { type: 'USE_POWER', source, choices });
const error = (res: ReturnType<typeof applyAction>) => (res.ok ? '' : res.error);

describe('attacks', () => {
  it("Nature's Breath: with a Stadium in play, 30 more and 30 healed", () => {
    const s = setup(leafeon, plain, { energy: ['grass'] });
    ash(s).active!.damage = 50;
    const none = attack(s, 0);
    expect([misty(none).active!.damage, ash(none).active!.damage]).toEqual([90, 50]);
    s.stadium = { card: card(item), owner: 'misty' };
    const after = attack(s, 0);
    expect([misty(after).active!.damage, ash(after).active!.damage]).toEqual([120, 20]);
  });

  it('Flare Bonus: a Fire Energy card discarded from the hand, 3 cards drawn', () => {
    const s = setup(ninetales, plain, { energy: ['fire'] });
    expect(attack(s, 0).pendingChoice).toBeUndefined();
    const fire = hand(ash(s), { id: 'fire' });
    const end = attack(s, 0);
    expect([ash(end).discard.some((c) => c.uid === fire), ash(end).hand.length]).toEqual([true, ash(s).hand.length - 1 + 3]);
    // With 2 different Fire Energy cards, the player picks.
    hand(ash(s), { id: 'test-fire-special' });
    const asked = attack(s, 0);
    expect(asked.pendingChoice).toMatchObject({ kind: 'discardFromHand', drawEach: 3 });
    expect(settles(asked).length).toBeGreaterThan(0);
  });

  it('Dread Launcher: tails discards 2 Water Energy, an amount', () => {
    const heads = attack(flips(setup(mBlastoise, plain, { energy: ['water', 'water', 'test-special'] }), true), 0);
    expect([misty(heads).active!.damage, ash(heads).active!.energy.length]).toEqual([180, 3]);
    const tails = attack(flips(setup(mBlastoise, plain, { energy: ['water', 'water', 'test-special'] }), false), 0);
    expect(ash(tails).active!.energy.map((e) => e.defId)).toEqual(['test-special']);
  });

  it("Flash Ray: no damage from Basic Pokémon's attacks during the opponent's next turn", () => {
    const hitBack = (foe: PokemonCardDef) => {
      const after = attack(setup(jolteon, foe, { energy: ['lightning'], oppEnergy: ['water'] }), 1);
      return ash(attack(after, 0, undefined, 'misty')).active!.damage;
    };
    expect([hitBack(plain), hitBack(evolved)]).toEqual([0, 50]);
  });

  it('Spacing Out: heads, 10 healed; Scavenge: a Psychic Energy for an Item card', () => {
    const s = setup(slowpoke, plain, { energy: ['psychic'] });
    ash(s).active!.damage = 20;
    expect(ash(attack(flips(s, true), 0)).active!.damage).toBe(10);
    expect(ash(attack(flips(s, false), 0)).active!.damage).toBe(20);
    expect(attack(s, 1).pendingChoice).toBeUndefined();
    ash(s).discard.push(card(item), card({ id: 'fire' }));
    const end = attack(s, 1);
    expect([ash(end).active!.energy.length, ash(end).hand.some((c) => c.defId === 'test-item')]).toEqual([0, true]);
    ash(s).discard.push(card(item2));
    const asked = attack(s, 1);
    expect(asked.pendingChoice).toMatchObject({ kind: 'discardToHand', filter: 'item' });
    expect(settles(asked).length).toBeGreaterThan(0);
    const bare = setup(slowpoke, plain, { energy: ['water'] });
    ash(bare).discard.push(card(item));
    expect(attack(bare, 1).pendingChoice).toBeUndefined();
  });

  it('Precious Ribbon: a Fairy Energy to a Benched Pokémon, 50 healed from it', () => {
    const s = setup(sylveon, plain, { energy: ['fairy', 'water'], bench: [plain] });
    ash(s).bench[0]!.damage = 60;
    const fairy = ash(s).active!.energy[0]!.uid;
    const after = attack(s, 0, { energyUids: [fairy], ownBenchSlot: 0 });
    expect([misty(after).active!.damage, ash(after).bench[0]!.energy[0]?.uid, ash(after).bench[0]!.damage]).toEqual([100, fairy, 10]);
  });

  it('Fairy Friend: 30 more with a Fairy Pokémon on the Bench', () => {
    expect(misty(attack(setup(altaria, plain, { energy: ['fairy'], bench: [plain] }), 0)).active!.damage).toBe(30);
    expect(misty(attack(setup(altaria, plain, { energy: ['fairy'], bench: [fairyMon] }), 0)).active!.damage).toBe(60);
  });

  it('Warble: up to 2 Fletchling from the deck', () => {
    const s = setup(fletchling, plain, { energy: ['water'] });
    ash(s).deck.unshift(card(fletchling), card(fletchling));
    expect(ash(attack(s, 0)).hand.filter((c) => c.defId === 'g1-RC25').length).toBe(2);
  });

  it('Playful: heads, 20 for each damage counter on it; tails, nothing', () => {
    const s = setup(charmander, plain, { energy: ['fire'] });
    ash(s).active!.damage = 30;
    expect(misty(attack(flips(s, true), 0)).active!.damage).toBe(60);
    expect(misty(attack(flips(s, false), 0)).active!.damage).toBe(0);
  });

  it('Recall: an attack of a card Charizard evolved from', () => {
    const s = setup(charizard, plain, { energy: ['fire'] });
    ash(s).active!.evolvedFrom = [card(charmander), card(charmeleon)];
    expect(misty(attack(s, 0, { amount: 1 })).active!.damage).toBe(50);
  });
});

describe('Abilities', () => {
  it("Shadow Ear: once a turn, as the Active Pokémon, a damage counter from the player's Pokémon to the opponent's", () => {
    const s = setup(meowstic, plain, { bench: [plain] });
    ash(s).bench[0]!.damage = 30;
    const after = use(s, 'active', { from: 0, oppTo: 'active' });
    expect([ash(after).bench[0]!.damage, misty(after).active!.damage]).toEqual([20, 10]);
    expect(error(applyAction(after, 'ash', { type: 'USE_POWER', source: 'active', choices: { from: 0, oppTo: 'active' } }))).toBeTruthy();
    const benched = setup(plain, plain, { bench: [meowstic] });
    benched.players.ash!.active!.damage = 30;
    expect(error(applyAction(benched, 'ash', { type: 'USE_POWER', source: 0, choices: { from: 'active', oppTo: 'active' } }))).toBeTruthy();
  });

  it('Flash Fire: once a turn, a Fire Energy from another Pokémon to Flareon-EX', () => {
    const s = setup(flareon, plain, { bench: [plain] });
    ash(s).bench[0]!.energy = [card({ id: 'fire' }), card({ id: 'water' })];
    const fire = ash(s).bench[0]!.energy[0]!.uid;
    const after = use(s, 'active', { from: 0, energyUid: fire });
    expect([ash(after).active!.energy.map((e) => e.uid), ash(after).bench[0]!.energy.length]).toEqual([[fire], 1]);
    expect(error(applyAction(s, 'ash', { type: 'USE_POWER', source: 'active', choices: { from: 0, energyUid: ash(s).bench[0]!.energy[1]!.uid } }))).toBeTruthy();
  });

  it('Drag Along: Knocked Out as the Active Pokémon by an attack, heads Knocks the Attacking Pokémon Out', () => {
    const knocked = (heads: boolean) => {
      const s = flips(setup(plain, froslass, { energy: ['water'], bench: [plain] }), heads);
      misty(s).active!.damage = 50;
      const uid = ash(s).active!.card.uid;
      return ash(attack(s, 0)).discard.some((c) => c.uid === uid);
    };
    expect([knocked(true), knocked(false)]).toEqual([true, false]);
  });
});

describe('Trainers', () => {
  it('Clemont: up to 4 Lightning Energy cards from the deck', () => {
    const s = setup(plain, plain);
    ash(s).deck.unshift(card({ id: 'lightning' }), card({ id: 'lightning' }));
    expect(ash(play(s, hand(ash(s), clemont))).hand.filter((c) => c.defId === 'lightning').length).toBe(2);
  });

  it("Imakuni?: the player's Active Pokémon is now Confused", () => {
    const s = setup(plain, plain);
    expect(ash(play(s, hand(ash(s), imakuni))).active!.condition).toBe('confused');
  });

  it('Olympia: switched, and 30 healed from the Pokémon moved to the Bench', () => {
    const s = setup(plain, plain, { bench: [evolved] });
    ash(s).active!.damage = 50;
    const was = ash(s).active!.card.uid;
    const after = play(s, hand(ash(s), olympia), { target: 0 });
    expect([ash(after).bench[0]!.card.uid, ash(after).bench[0]!.damage, ash(after).active!.card.defId]).toEqual([was, 20, 'test-evolved']);
    expect(error(applyAction(setup(plain, plain), 'ash', { type: 'PLAY_TRAINER', cardUid: hand(ash(s), olympia), choices: {} }))).toBeTruthy();
  });

  it('Revitalizer: 2 Grass Pokémon from the discard pile', () => {
    const s = setup(plain, plain);
    const uid = hand(ash(s), revitalizer);
    expect(error(applyAction(s, 'ash', { type: 'PLAY_TRAINER', cardUid: uid, choices: {} }))).toBeTruthy();
    ash(s).discard.push(card(leafeon), card(plain), card(leafeon), card(leafeon));
    expect(ash(play(s, uid)).hand.filter((c) => c.defId === 'g1-10').length).toBe(2);
    ash(s).discard.push(card(grassMon));
    const asked = play(s, uid);
    expect(asked.pendingChoice).toMatchObject({ kind: 'discardToHand', count: 2, filter: 'grassPokemon', exact: true });
    expect(settles(asked).length).toBeGreaterThan(0);
  });

  it("Team Flare Grunt (full art): an Energy card discarded from the opponent's Active Pokémon", () => {
    const s = setup(plain, plain, { oppEnergy: ['water'] });
    const energy = misty(s).active!.energy[0]!.uid;
    expect(misty(play(s, hand(ash(s), grunt), { oppEnergyUids: [energy] })).active!.energy).toEqual([]);
  });

  it("Floral Crown: 20 healed from its Basic Pokémon at the end of the opponent's turn", () => {
    const s = setup(plain, plain, { bench: [evolved] });
    ash(s).active!.damage = 50;
    ash(s).bench[0]!.damage = 50;
    tool(ash(s).active!, crown);
    tool(ash(s).bench[0]!, crown);
    const mine = endTurn(s, 'ash');
    expect(ash(mine).active!.damage).toBe(50);
    const theirs = endTurn(mine, 'misty');
    expect([ash(theirs).active!.damage, ash(theirs).bench[0]!.damage]).toEqual([30, 50]);
  });
});
