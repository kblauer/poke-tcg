import { describe, expect, it } from 'vitest';
import type { CardDef, EnergyType, PokemonCardDef } from '../cards.js';
import { applyAction, getPlayerView, type GameState, type InPlayPokemon, type PlayerState } from '../index.js';
import { attackOptions } from '../cpu/shared.js';
import { act, attack, C, duel, F, FI, flips, G, L, mon, P, settles, W } from './test-kit.js';

// Furious Fists (README: Generation 6): its attacks (its own and the XY wordings it's the first to use), Abilities, Trainers
// and Special Energy. The cards are set up here (not in test-kit's BY_NAME): `setup` puts them into a duel's library.
const D: EnergyType = 'darkness';
const Y: EnergyType = 'fairy';
const ash = (s: GameState) => s.players.ash!;
const misty = (s: GameState) => s.players.misty!;

const LIB: Record<string, CardDef> = {};
const def = <T extends CardDef>(d: T) => ((LIB[d.id] = d), d);
const trainer = (id: string, name: string, extra: object = {}) => def({ id, kind: 'trainer', name, imageUrl: null, text: '', ...extra });
const power = (name: string) => ({ power: { name, text: '' } });

const victreebel = def(mon('xy3-3', 'Victreebel', G, 130, [], { stage: 'stage2', ...power('Wafting Scent') }));
const shelmet = def(mon('test-shelmet', 'Shelmet', G, 60, []));
const accelgor = def(mon('xy3-9', 'Accelgor', G, 90, [['Raid', [C], 20], ['Afterimage Strike', [G, C], 40]], { stage: 'stage1', evolvesFrom: 'Shelmet' }));
const politoed = def(mon('xy3-18', 'Politoed', W, 130, [], { stage: 'stage2', ...power("King's Song") }));
const poliwhirl = def(mon('test-poliwhirl', 'Poliwhirl', W, 80, [['Big Splash', [W, C, C], 60]], { stage: 'stage1' }));
const seismitoad = def(mon('xy3-20', 'Seismitoad-EX', W, 180, [['Quaking Punch', [C, C], 30], ['Grenade Hammer', [W, W, C], 130]], { pokemonEX: true }));
const aurorus = def(mon('xy3-26', 'Aurorus', W, 130, [], { stage: 'stage1', ...power('Ice Shield') }));
const electivire = def(mon('xy3-30', 'Electivire', L, 120, [['Tag Team Spark', [L], 20]], { stage: 'stage1' }));
const magmortar = def(mon('test-magmortar', 'Magmortar', F, 120, [], { stage: 'stage1' }));
const plusle = def(mon('xy3-31', 'Plusle', L, 70, [['Positive Hand', [C], 0]]));
const minun = def(mon('xy3-32', 'Minun', L, 70, [['Negative Discard', [C], 0]]));
const hypno = def(mon('xy3-36', 'Hypno', P, 90, [['Hand Control', [P], 0]], { stage: 'stage1' }));
const drowzee = def(mon('xy3-35', 'Drowzee', P, 70, [['Sinister Suggestion', [P], 0]]));
const jynx = def(mon('xy3-37', 'Jynx', P, 70, [], power('Victory Kiss')));
const gothitelle = def(mon('xy3-41', 'Gothitelle', P, 130, [], { stage: 'stage2', ...power('Teleport Room') }));
const machamp = def(mon('xy3-46', 'Machamp', FI, 150, [], { stage: 'stage2', ...power('Fighting Fury') }));
const hariyama = def(mon('xy3-52', 'Hariyama', FI, 120, [], { stage: 'stage1', ...power('Thick Fat') }));
const lucario = def(mon('xy3-54', 'Lucario-EX', FI, 180, [['Missile Jab', [FI], 30], ['Corkscrew Smash', [FI, FI], 60]], { pokemonEX: true }));
const pancham = def(mon('xy3-59', 'Pancham', FI, 60, [['Bad-Influence Evolution', [C], 0]]));
const pangoro = def(mon('xy3-68', 'Pangoro', D, 120, [['Clobber', [D, C], 30]], { stage: 'stage1', evolvesFrom: 'Pancham' }));
const tyrantrum = def(mon('xy3-62', 'Tyrantrum', FI, 150, [['Chew Up', [FI, C, C], 60]], { stage: 'stage1' }));
const hawlucha = def(mon('xy3-63', 'Hawlucha', FI, 70, [['Flying Press', [FI], 60]], power('Shining Spirit')));
const hawluchaEX = def(mon('xy3-64', 'Hawlucha-EX', FI, 130, [], { pokemonEX: true, ...power('Counterattack') }));
const sylveon = def(mon('xy3-72', 'Sylveon', Y, 90, [['Curly Ribbon', [Y], 30]], { stage: 'stage1' }));
const klefki = def(mon('xy3-73', 'Klefki', Y, 60, [], power('Secret Key')));
const dragonite = def(mon('xy3-74', 'Dragonite-EX', 'dragon' as EnergyType, 180, [], { pokemonEX: true, ...power('Bust In') }));
const flygon = def(mon('xy3-76', 'Flygon', 'dragon' as EnergyType, 130, [['Rainbow Shower', [C], 0], ['Sand Sweep', [G, FI, C], 70]], { stage: 'stage2' }));
const noivern = def(mon('xy3-77', 'Noivern', 'dragon' as EnergyType, 100, [], { stage: 'stage1', ...power('Echolocation') }));
const eevee = def(mon('xy3-80', 'Eevee', C, 50, [], power('Energy Evolution')));
const flareon = def(mon('test-flareon', 'Flareon', F, 90, [], { stage: 'stage1', evolvesFrom: 'Eevee' }));
const vaporeon = def(mon('test-vaporeon', 'Vaporeon', W, 90, [], { stage: 'stage1', evolvesFrom: 'Eevee' }));
const patrat = def(mon('xy3-84', 'Patrat', C, 60, [['Safety Check', [C], 0]]));
const watchog = def(mon('xy3-85', 'Watchog', C, 80, [['Held-Item Inspection', [C], 0], ['Thorough Crunch', [C, C], 30]], { stage: 'stage1' }));
const amaura = def(mon('test-amaura', 'Amaura', W, 90, [], { stage: 'stage1', restored: true, evolvesFrom: 'Sail Fossil' }));
const target = def(mon('test-target', 'Target', W, 200, []));
const hitter = def(mon('test-hitter', 'Hitter', W, 200, [['Hit', [C], 50]]));
const firePoke = def(mon('test-fire', 'Burner', F, 200, [['Hit', [C], 50]]));
const fightPoke = def(mon('test-fight', 'Brawler', FI, 100, [['Hit', [C], 50]]));
const smallFighter = def(mon('test-small-fight', 'Scrapper', FI, 40, []));
const grassPoke = def(mon('test-grass', 'Sprout', G, 100, []));
const darkPoke = def(mon('test-dark', 'Shade', D, 100, []));
const fairyPoke = def(mon('test-fairy-mon', 'Pixie', Y, 200, [], { resistance: { type: FI, amount: 20 } }));
const weakFight = def(mon('test-weak', 'Weak', W, 200, [], { weakness: { type: FI, multiplier: 2 }, resistance: { type: FI, amount: 20 } }));
def({ id: 'test-fairy', kind: 'energy', name: 'Fairy Energy', imageUrl: null, energyType: Y });
def({ id: 'test-darkness', kind: 'energy', name: 'Darkness Energy', imageUrl: null, energyType: D });
def({ id: 'test-special', kind: 'energy', name: 'Double Colorless Energy', imageUrl: null, energyType: C, amount: 2, basic: false });
const herbal = def({ id: 'xy3-103', kind: 'energy', name: 'Herbal Energy', imageUrl: null, energyType: G, basic: false });
const strong = def({ id: 'xy3-104', kind: 'energy', name: 'Strong Energy', imageUrl: null, energyType: FI, basic: false });
const reporter = trainer('xy3-88', 'Battle Reporter');
const juniper = trainer('bw1-101', 'Professor Juniper');
const lysandre = trainer('xy2-90', 'Lysandre');
const fightingStadium = trainer('xy3-90', 'Fighting Stadium');
const sash = trainer('xy3-91', 'Focus Sash');
const researcher = trainer('xy3-92', 'Fossil Researcher');
const korrina = trainer('xy3-95', 'Korrina');
const maintenance = trainer('xy3-96', 'Maintenance');
const mountainRing = trainer('xy3-97', 'Mountain Ring');
const robe = trainer('xy3-99', 'Sparkling Robe');
const retriever = trainer('xy3-101', 'Tool Retriever');
const trainingCenter = trainer('xy3-102', 'Training Center');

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
const stadium = (s: GameState, d: CardDef) => (s.stadium = { card: card(d), owner: 'misty' });
const play = (s: GameState, cardUid: string, choices = {}) => act(s, 'ash', { type: 'PLAY_TRAINER', cardUid, choices });
const use = (s: GameState, source: 'active' | number, choices = {}) => act(s, 'ash', { type: 'USE_POWER', source, choices });
/** Ash attacks, then Misty's Active Pokémon (a Hitter, with an Energy) attacks back. */
const hitBack = (s: GameState, ...coins: boolean[]) => {
  misty(s).active!.energy.push(card({ id: 'water' }));
  return attack(flips(s, ...coins), 0, {}, 'misty');
};

describe('XY wordings (XY_TEMPLATES)', () => {
  it('Corkscrew Smash: the player may draw until they have 6 cards', () => {
    const s = setup(lucario, target, { energy: ['fighting', 'fighting'] });
    ash(s).hand = [card(target)];
    expect(ash(attack(s, 1, { boost: true })).hand).toHaveLength(6);
    expect(ash(attack(s, 1, { boost: false })).hand).toHaveLength(1);
  });

  it('Thorough Crunch: 2 coins, an Energy card off the Defending Pokémon for each heads; Curly Ribbon: an Energy card moved to the Bench', () => {
    const s = setup(watchog, target, { energy: ['fire', 'fire'] });
    misty(s).active!.energy = [card({ id: 'water' }), card({ id: 'water' }), card({ id: 'water' })];
    expect(misty(attack(flips(s, true, true), 1)).active!.energy).toHaveLength(1);
    const r = setup(sylveon, target, { energy: ['test-fairy'], oppBench: [target] });
    misty(r).active!.energy = [card({ id: 'water' })];
    const after = attack(r, 0);
    expect([misty(after).active!.energy.length, misty(after).bench[0]!.energy.length, misty(after).active!.damage]).toEqual([0, 1, 30]);
  });
});

describe('attacks', () => {
  it('Raid: 40 more if Accelgor evolved from Shelmet this turn', () => {
    const s = setup(shelmet, target, { energy: ['grass'] });
    const evolved = act(s, 'ash', { type: 'EVOLVE', cardUid: hand(ash(s), accelgor), target: 'active' });
    expect(misty(attack(evolved, 0)).active!.damage).toBe(60);
    expect(misty(attack(setup(accelgor, target, { energy: ['grass'] }), 0)).active!.damage).toBe(20);
  });

  it('Afterimage Strike: the opponent\'s attack damage to it next turn is prevented on heads', () => {
    const s = setup(accelgor, hitter, { energy: ['grass', 'fire'] });
    const struck = attack(s, 1);
    expect(ash(hitBack(struck, true)).active!.damage).toBe(0);
    expect(ash(hitBack(struck, false)).active!.damage).toBe(50);
  });

  it('Grenade Hammer: 30 to 2 of the player\'s own Benched Pokémon, their pick (all of them with 2 or fewer)', () => {
    const s = setup(seismitoad, target, { energy: ['water', 'water', 'fire'], bench: [target, target, target], oppBench: [target] });
    expect(applyAction(s, 'ash', { type: 'ATTACK', attackIndex: 1, choices: {} })).toMatchObject({ ok: false });
    expect(applyAction(s, 'ash', { type: 'ATTACK', attackIndex: 1, choices: { ownBenchSlots: [0] } })).toMatchObject({ ok: false });
    const after = attack(s, 1, { ownBenchSlots: [0, 2] });
    expect([0, 1, 2].map((i) => ash(after).bench[i]!.damage)).toEqual([30, 0, 30]);
    expect([misty(after).active!.damage, misty(after).bench[0]!.damage]).toEqual([130, 0]);
    const one = setup(seismitoad, target, { energy: ['water', 'water', 'fire'], bench: [target] });
    expect(ash(attack(one, 1)).bench[0]!.damage).toBe(30);
    expect(misty(attack(setup(seismitoad, target, { energy: ['water', 'water', 'fire'] }), 1)).active!.damage).toBe(130);
  });

  it('Grenade Hammer: the CPUs (attackOptions, the Trainer and gym leader CPUs\') pick the Benched Pokémon with the most HP left', () => {
    const s = setup(seismitoad, target, { energy: ['water', 'water', 'fire'], bench: [target, target, target] });
    ash(s).bench[1]!.damage = 180;
    const hammer = attackOptions(s, 'ash').find((o) => o.attackIndex === 1)!;
    expect([...hammer.choices.ownBenchSlots!].sort()).toEqual([0, 2]);
  });

  it('Tag Team Spark: 20 more for each Energy on the player\'s Magmortar', () => {
    const s = setup(electivire, target, { energy: ['lightning'], bench: [magmortar] });
    ash(s).bench[0]!.energy = [card({ id: 'fire' }), card({ id: 'fire' })];
    expect(misty(attack(s, 0)).active!.damage).toBe(60);
  });

  it('Positive Hand: a basic Energy card discarded, then 2 cards drawn; Negative Discard: 2 basic Energy cards from the discard pile', () => {
    const s = setup(plusle, target, { energy: ['fire'] });
    ash(s).hand = [card({ id: 'fire' })];
    const after = attack(s, 0);
    expect(ash(after).hand).toHaveLength(2);
    ash(s).hand = [card({ id: 'fire' }), card({ id: 'water' })];
    const asked = attack(s, 0);
    expect(asked.pendingChoice).toMatchObject({ kind: 'discardFromHand', only: 'basicEnergy', drawEach: 2 });
    expect(settles(asked).length).toBeGreaterThan(0);
    const m = setup(minun, target, { energy: ['fire'] });
    ash(m).hand = [];
    ash(m).discard = [card({ id: 'fire' }), card({ id: 'fire' }), card(target)];
    expect(ash(attack(m, 0)).hand).toHaveLength(2);
  });

  it('Sinister Suggestion: the opponent\'s coins are tails next turn', () => {
    const after = attack(setup(drowzee, target, { energy: ['psychic'] }), 0);
    expect(misty(after).tailsUntil).toBe(after.turn);
  });

  it('Bad-Influence Evolution: with a Darkness Pokémon on the Bench, Pancham evolves from the deck', () => {
    const s = setup(pancham, target, { energy: ['fire'], bench: [darkPoke] });
    ash(s).deck.unshift(card(pangoro));
    expect(attack(s, 0).pendingChoice).toMatchObject({ kind: 'evolveFromDeck', target: 'active', names: ['Pangoro'] });
    const none = setup(pancham, target, { energy: ['fire'], bench: [target] });
    ash(none).deck.unshift(card(pangoro));
    expect(ash(attack(none, 0)).active!.card.defId).toBe('xy3-59');
  });

  it('Chew Up: 90 more against Special Energy; Flying Press: nothing to a Pokémon that isn\'t a Pokémon-EX', () => {
    const s = setup(tyrantrum, target, { energy: ['fighting', 'fire', 'fire'] });
    expect(misty(attack(s, 0)).active!.damage).toBe(60);
    misty(s).active!.energy = [card({ id: 'test-special' })];
    expect(misty(attack(s, 0)).active!.damage).toBe(150);
    expect(misty(attack(setup(hawlucha, target, { energy: ['fighting'] }), 0)).active!.damage).toBe(0);
    expect(misty(attack(setup(hawlucha, seismitoad, { energy: ['fighting'] }), 0)).active!.damage).toBe(60);
  });

  it('Clobber: an Item card may be discarded for 40 more', () => {
    const s = setup(pangoro, target, { energy: ['test-darkness', 'fire'] });
    ash(s).hand = [card(maintenance), card(reporter)];
    const after = attack(s, 0, { boost: true });
    expect(misty(after).active!.damage).toBe(70);
    expect(ash(after).discard.some((c) => c.defId === 'xy3-96')).toBe(true);
    expect(misty(attack(s, 0, { boost: false })).active!.damage).toBe(30);
  });

  it('Rainbow Shower: basic Energy cards from the hand to any of the player\'s Pokémon; Sand Sweep: 30 healed from each with Energy', () => {
    const s = setup(flygon, target, { energy: ['grass', 'fighting', 'fire'], bench: [target, target] });
    ash(s).hand = [card({ id: 'fire' }), card({ id: 'water' })];
    const asked = attack(s, 0);
    expect(asked.pendingChoice).toMatchObject({ kind: 'attachFromHand', count: 2, anyTarget: true });
    expect(settles(asked).length).toBeGreaterThan(0);
    ash(s).active!.damage = 50;
    ash(s).bench[0]!.damage = 20;
    ash(s).bench[0]!.energy = [card({ id: 'fire' })];
    ash(s).bench[1]!.damage = 40;
    const after = attack(s, 1);
    expect([ash(after).active!.damage, ash(after).bench[0]!.damage, ash(after).bench[1]!.damage]).toEqual([20, 0, 40]);
  });

  it('Safety Check: a Prize card looked at; Held-Item Inspection: an Item card from the opponent\'s hand shuffled into their deck', () => {
    expect(attack(setup(patrat, target, { energy: ['fire'] }), 0).pendingChoice).toMatchObject({ kind: 'lookOppDeck', own: true, prizes: true, count: 1 });
    const s = setup(watchog, target, { energy: ['fire'] });
    // One Item card (a Supporter beside it): taken at once (the same-card rule); two different ones: asked.
    misty(s).hand = [card(maintenance), card(reporter)];
    expect(misty(attack(s, 0)).deck.some((c) => c.defId === 'xy3-96')).toBe(true);
    misty(s).hand.push(card(retriever));
    const asked = attack(s, 0);
    expect(asked.pendingChoice).toMatchObject({ kind: 'oppHandTrainer', filter: 'item' });
    expect(settles(asked).length).toBeGreaterThan(0);
  });
});

describe('Hand Control (Hypno): the opponent plays a Supporter from their hand, the attacker making its decisions', () => {
  const handControl = (oppHand: CardDef[]) => {
    const s = setup(hypno, target, { energy: ['psychic'], bench: [target, fightPoke] });
    misty(s).hand = oppHand.map(card);
    return attack(s, 0);
  };

  it('a draw Supporter: the opponent draws, and it isn\'t their Supporter for a turn', () => {
    const asked = handControl([juniper, target]);
    expect(asked.pendingChoice).toMatchObject({ player: 'ash', kind: 'handControl' });
    expect(getPlayerView(asked, 'ash').self.pendingChoice).toMatchObject({ kind: 'oppHand', optional: true });
    expect(getPlayerView(asked, 'misty').self.pendingChoice).toBeNull();
    const after = act(asked, 'ash', { type: 'RESOLVE_CHOICE', cardUid: misty(asked).hand[0]!.uid });
    expect(misty(after).hand).toHaveLength(7);
    expect(misty(after).discard.map((c) => c.defId)).toEqual(expect.arrayContaining(['bw1-101', 'test-target']));
    expect(misty(after).supporterTurn).toBeUndefined();
    expect(after.currentPlayer).toBe('misty');
    // Not choosing one: nothing happens.
    expect(misty(act(asked, 'ash', { type: 'RESOLVE_CHOICE' })).hand).toHaveLength(3);
    expect(settles(asked).length).toBeGreaterThan(0);
  });

  it('Lysandre: the attacker picks which of their own Benched Pokémon the opponent\'s Lysandre drags in', () => {
    const asked = handControl([lysandre]);
    const chosen = act(asked, 'ash', { type: 'RESOLVE_CHOICE', cardUid: misty(asked).hand[0]!.uid });
    expect(getPlayerView(chosen, 'ash').self.pendingChoice).toMatchObject({ kind: 'ownPokemon', options: [0, 1] });
    expect(applyAction(chosen, 'misty', { type: 'RESOLVE_CHOICE', target: 1 }).ok).toBe(false);
    const after = act(chosen, 'ash', { type: 'RESOLVE_CHOICE', target: 1 });
    expect(ash(after).active!.card.defId).toBe('test-fight');
    expect(misty(after).discard.some((c) => c.defId === 'xy2-90')).toBe(true);
    expect(settles(asked).length).toBeGreaterThan(0);
  });

  it('Korrina: the searches of the opponent\'s deck it leaves are the attacker\'s to answer', () => {
    const asked = handControl([korrina]);
    misty(asked).deck.unshift(card(fightPoke), card(smallFighter), card(maintenance), card(retriever));
    const searching = act(asked, 'ash', { type: 'RESOLVE_CHOICE', cardUid: misty(asked).hand[0]!.uid });
    expect(searching.pendingChoice).toMatchObject({ player: 'misty', answeredBy: 'ash', kind: 'pickFromDeck', filter: 'pokemonType' });
    expect(getPlayerView(searching, 'ash').self.pendingChoice).toMatchObject({ kind: 'pickFromDeck' });
    expect(getPlayerView(searching, 'misty').self.pendingChoice).toBeNull();
    expect(applyAction(searching, 'misty', { type: 'RESOLVE_CHOICE' }).ok).toBe(false);
    const item = act(searching, 'ash', { type: 'RESOLVE_CHOICE', cardUid: misty(searching).deck.find((c) => c.defId === 'test-small-fight')!.uid });
    expect(misty(item).hand.map((c) => c.defId)).toContain('test-small-fight');
    expect(item.pendingChoice).toMatchObject({ player: 'misty', answeredBy: 'ash', filter: 'item' });
    const done = act(item, 'ash', { type: 'RESOLVE_CHOICE' });
    expect([done.pendingChoice, done.controlled, done.currentPlayer]).toEqual([undefined, undefined, 'misty']);
    expect(settles(searching).length).toBeGreaterThan(0);
  });

  it('only Supporters the opponent could play by their own conditions can be chosen', () => {
    const s = setup(hypno, target, { energy: ['psychic'] });
    misty(s).hand = [card(lysandre)];
    const asked = attack(s, 0);
    expect(getPlayerView(asked, 'ash').self.pendingChoice).toMatchObject({ kind: 'oppHand', options: [] });
    expect(applyAction(asked, 'ash', { type: 'RESOLVE_CHOICE', cardUid: misty(asked).hand[0]!.uid }).ok).toBe(false);
  });
});

describe('Abilities', () => {
  it('Wafting Scent: a Grass Energy discarded, the opponent\'s Active Pokémon Confused and Poisoned', () => {
    const s = setup(victreebel, target, { energy: ['grass'] });
    const after = use(s, 'active', { energyUid: ash(s).active!.energy[0]!.uid });
    expect([misty(after).active!.condition, misty(after).active!.poison]).toEqual(['confused', 10]);
    expect(applyAction(setup(victreebel, target, { energy: ['fire'] }), 'ash', { type: 'USE_POWER', source: 'active', choices: {} }).ok).toBe(false);
  });

  it('King\'s Song: the Poliwag line ignores Colorless Energy in its costs', () => {
    expect(misty(attack(setup(poliwhirl, target, { energy: ['water'], bench: [politoed] }), 0)).active!.damage).toBe(60);
    expect(applyAction(setup(poliwhirl, target, { energy: ['water'] }), 'ash', { type: 'ATTACK', attackIndex: 0 }).ok).toBe(false);
  });

  it('Ice Shield: 20 less to Water Pokémon with Water Energy; Thick Fat: 30 less from Fire Pokémon', () => {
    const s = setup(target, hitter, { bench: [aurorus, aurorus] });
    ash(s).active!.energy = [card({ id: 'water' })];
    ash(s).hand.push(card(target));
    const ended = act(s, 'ash', { type: 'END_TURN' });
    expect(ash(hitBack(ended)).active!.damage).toBe(10);
    const f = setup(target, firePoke);
    ash(f).active = poke(hariyama);
    expect(ash(hitBack(act(f, 'ash', { type: 'END_TURN' }))).active!.damage).toBe(20);
  });

  it('Victory Kiss: from the Bench, 10 healed from the Active Pokémon', () => {
    const s = setup(target, target, { bench: [jynx] });
    ash(s).active!.damage = 30;
    expect(ash(use(s, 0)).active!.damage).toBe(20);
    expect(applyAction(setup(jynx, target), 'ash', { type: 'USE_POWER', source: 'active', choices: {} }).ok).toBe(false);
  });

  it('Teleport Room: the Stadium in play discarded, another from the discard pile put into play', () => {
    const s = setup(gothitelle, target);
    stadium(s, mountainRing);
    const ring = card(mountainRing);
    const center = card(trainingCenter);
    ash(s).discard = [ring, center];
    const after = use(s, 'active', { cardUid: center.uid });
    expect(after.stadium?.card.uid).toBe(center.uid);
    expect(misty(after).discard.some((c) => c.defId === 'xy3-97')).toBe(true);
    expect(applyAction(s, 'ash', { type: 'USE_POWER', source: 'active', choices: { cardUid: ring.uid } }).ok).toBe(false);
  });

  it('Fighting Fury: 20 more from Fighting Pokémon, one for each Machamp; Shining Spirit: no Weakness or Resistance', () => {
    expect(misty(attack(setup(fightPoke, target, { energy: ['fire'], bench: [machamp, machamp] }), 0)).active!.damage).toBe(90);
    expect(misty(attack(setup(hawlucha, weakFight, { energy: ['fighting'] }), 0)).active!.damage).toBe(0);
    const ex = setup(hawlucha, weakFight, { energy: ['fighting'] });
    misty(ex).active = poke({ ...weakFight, id: 'test-weak-ex', pokemonEX: true });
    ex.cards = { ...ex.cards, 'test-weak-ex': { ...weakFight, id: 'test-weak-ex', pokemonEX: true } };
    expect(misty(attack(ex, 0)).active!.damage).toBe(60);
  });

  it('Counterattack: 2 damage counters on the attacker; Echolocation: damage prevented on heads', () => {
    const s = setup(target, hitter);
    ash(s).active = poke(hawluchaEX);
    expect(misty(hitBack(act(s, 'ash', { type: 'END_TURN' }))).active!.damage).toBe(20);
    const e = setup(target, hitter);
    ash(e).active = poke(noivern);
    const ended = act(e, 'ash', { type: 'END_TURN' });
    expect(ash(hitBack(ended, true)).active!.damage).toBe(0);
    expect(ash(hitBack(ended, false)).active!.damage).toBe(50);
  });

  it('Secret Key: the player\'s Fairy Pokémon\'s Resistance is 40', () => {
    const s = setup(fightPoke, fairyPoke, { energy: ['fire'], oppBench: [klefki] });
    expect(misty(attack(s, 0)).active!.damage).toBe(10);
    expect(misty(attack(setup(fightPoke, fairyPoke, { energy: ['fire'] }), 0)).active!.damage).toBe(30);
  });

  it('Bust In: benched from the hand, basic Energy moved to it, then switched in', () => {
    const s = setup(target, target, { energy: ['fire', 'water'] });
    const asked = act(s, 'ash', { type: 'PLAY_BENCH', cardUid: hand(ash(s), dragonite), slot: 0 });
    expect(asked.pendingChoice).toMatchObject({ kind: 'moveAttached', target: 0, switchAfter: true });
    const moved = act(asked, 'ash', { type: 'RESOLVE_CHOICE', cardUid: ash(asked).active!.energy[0]!.uid });
    const done = act(moved, 'ash', { type: 'RESOLVE_CHOICE' });
    expect(ash(done).active!.card.defId).toBe('xy3-74');
    expect(ash(done).active!.energy).toHaveLength(1);
    const kept = act(asked, 'ash', { type: 'RESOLVE_CHOICE' });
    expect(ash(kept).active!.card.defId).toBe('test-target');
    expect(settles(asked).length).toBeGreaterThan(0);
  });

  it('Energy Evolution: a basic Energy card from the hand lets Eevee evolve into a card of its type', () => {
    const s = setup(eevee, target);
    ash(s).deck.unshift(card(flareon), card(vaporeon));
    const asked = act(s, 'ash', { type: 'ATTACH_ENERGY', cardUid: hand(ash(s), { id: 'fire' }), target: 'active' });
    expect(asked.pendingChoice).toMatchObject({ kind: 'evolveFromDeck', names: ['Flareon'], optional: true });
    // Evolving's usual limits: not on an Eevee played this turn.
    ash(s).active!.playedTurn = s.turn;
    expect(act(s, 'ash', { type: 'ATTACH_ENERGY', cardUid: hand(ash(s), { id: 'fire' }), target: 'active' }).pendingChoice).toBeFalsy();
  });
});

describe('Trainers and Special Energy', () => {
  it('Battle Reporter: cards drawn until the hand is as big as the opponent\'s', () => {
    const s = setup(target, target);
    ash(s).hand = [];
    misty(s).hand = Array.from({ length: 5 }, () => card(target));
    expect(ash(play(s, hand(ash(s), reporter))).hand).toHaveLength(5);
  });

  it('Fighting Stadium: 20 more from Fighting Pokémon to a Pokémon-EX; Strong Energy: 20 more from its Fighting Pokémon', () => {
    const s = setup(fightPoke, seismitoad, { energy: ['fire'] });
    stadium(s, fightingStadium);
    expect(misty(attack(s, 0)).active!.damage).toBe(70);
    expect(misty(attack(setup(fightPoke, target, { energy: ['xy3-104'] }), 0)).active!.damage).toBe(70);
  });

  it('Strong Energy and Herbal Energy go only on Pokémon of their type; Herbal Energy heals 30 as it\'s attached', () => {
    const s = setup(grassPoke, target);
    ash(s).active!.damage = 40;
    expect(ash(act(s, 'ash', { type: 'ATTACH_ENERGY', cardUid: hand(ash(s), herbal), target: 'active' })).active!.damage).toBe(10);
    expect(applyAction(s, 'ash', { type: 'ATTACH_ENERGY', cardUid: hand(ash(s), strong), target: 'active' }).ok).toBe(false);
  });

  it('Focus Sash: a Fighting Pokémon with full HP is left with 10 HP, and the Sash discarded', () => {
    const s = setup(target, hitter);
    ash(s).active = poke(smallFighter);
    tool(ash(s).active!, sash);
    const after = hitBack(act(s, 'ash', { type: 'END_TURN' }));
    expect(ash(after).active!.damage).toBe(30);
    expect(ash(after).discard.some((c) => c.defId === 'xy3-91')).toBe(true);
  });

  it('Fossil Researcher: Amaura from the deck onto the Bench; Korrina: a Fighting Pokémon, then an Item card', () => {
    const s = setup(target, target);
    ash(s).deck.unshift(card(amaura));
    // The only one in the deck: taken at once (the same-card rule).
    const benched = play(s, hand(ash(s), researcher));
    expect(ash(benched).bench.some((p) => p?.card.defId === 'test-amaura')).toBe(true);
    const k = setup(target, target);
    ash(k).deck.unshift(card(fightPoke), card(smallFighter), card(maintenance), card(retriever));
    const first = play(k, hand(ash(k), korrina));
    expect(first.pendingChoice).toMatchObject({ kind: 'pickFromDeck', filter: 'pokemonType', type: 'fighting' });
    const second = act(first, 'ash', { type: 'RESOLVE_CHOICE', cardUid: ash(first).deck.find((c) => c.defId === 'test-fight')!.uid });
    expect(second.pendingChoice).toMatchObject({ kind: 'pickFromDeck', filter: 'item' });
    expect(settles(first).length).toBeGreaterThan(0);
  });

  it('Maintenance: 2 cards shuffled into the deck, then 1 drawn', () => {
    const s = setup(target, target);
    ash(s).hand = [card(target), card(target)];
    const m = hand(ash(s), maintenance);
    const after = play(s, m, { handUids: ash(s).hand.filter((c) => c.uid !== m).map((c) => c.uid) });
    expect(ash(after).hand).toHaveLength(1);
    ash(s).hand = [card(target)];
    expect(applyAction(s, 'ash', { type: 'PLAY_TRAINER', cardUid: hand(ash(s), maintenance), choices: {} }).ok).toBe(false);
  });

  it('Mountain Ring: no attack damage to Benched Pokémon', () => {
    const s = setup(seismitoad, target, { energy: ['water', 'water', 'fire'], oppBench: [target] });
    stadium(s, mountainRing);
    expect(misty(attack(s, 1, { benchSlots: [0] })).bench[0]!.damage).toBe(0);
  });

  it('Sparkling Robe: no Special Conditions; Tool Retriever: Pokémon Tools back into the hand; Training Center: 30 more HP for Stage 1 and 2', () => {
    const s = setup(target, target, { bench: [target] });
    ash(s).active!.condition = 'asleep';
    tool(ash(s).active!, robe);
    tool(ash(s).bench[0]!, sash);
    const after = play(s, hand(ash(s), retriever), { discardUids: [ash(s).active!.attached![0]!.card.uid, ash(s).bench[0]!.attached![0]!.card.uid] });
    expect(ash(after).hand.filter((c) => ['xy3-99', 'xy3-91'].includes(c.defId))).toHaveLength(2);
    const r = setup(target, target, { bench: [target] });
    ash(r).active!.condition = 'asleep';
    tool(ash(r).active!, robe);
    expect(ash(play(r, hand(ash(r), trainingCenter))).active!.condition).toBeFalsy();
    const t = setup(accelgor, target, { bench: [target] });
    const centered = play(t, hand(ash(t), trainingCenter));
    expect([ash(centered).active!.hpPlus, ash(centered).bench[0]!.hpPlus ?? 0]).toEqual([30, 0]);
  });
});
