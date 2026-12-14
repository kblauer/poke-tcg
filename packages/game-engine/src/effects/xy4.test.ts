import { describe, expect, it } from 'vitest';
import type { CardDef, EnergyType, PokemonCardDef } from '../cards.js';
import { applyAction, retreatCost, type GameState, type InPlayPokemon, type PlayerState } from '../index.js';
import { baseUid, inPlayDef } from '../status.js';
import { act, attack, C, duel, F, flips, G, id, L, mon, P, settles, W } from './test-kit.js';

// Phantom Forces (README: Generation 6): its attacks (its own and the XY wordings it's the first to use), Abilities, Trainers
// (Team Flare Hyper Gear among them) and Special Energy. The cards are set up here (not in test-kit's BY_NAME): `setup` puts
// them into a duel's library.
const D: EnergyType = 'darkness';
const M: EnergyType = 'metal';
const Y: EnergyType = 'fairy';
const FI: EnergyType = 'fighting';
const ash = (s: GameState) => s.players.ash!;
const misty = (s: GameState) => s.players.misty!;

const LIB: Record<string, CardDef> = {};
const def = <T extends CardDef>(d: T) => ((LIB[d.id] = d), d);
const trainer = (id: string, name: string, extra: object = {}) => def({ id, kind: 'trainer', name, imageUrl: null, text: '', ...extra });
const power = (name: string) => ({ power: { name, text: '' } });

const venomoth = def(mon('xy4-2', 'Venomoth', G, 90, [['Dizzying Wind', [G], 0]], { stage: 'stage1' }));
const yanmega = def(mon('xy4-4', 'Yanmega', G, 110, [['Surprise Strike', [C], 50]], { stage: 'stage1' }));
const leavanny = def(mon('xy4-7', 'Leavanny', G, 130, [['Coordinate', [G], 0], ['Leaf Storm', [G], 70]], { stage: 'stage2' }));
const pyroar = def(mon('xy4-12', 'Pyroar', F, 110, [], { stage: 'stage1', ...power('Flare Command') }));
const jellicent = def(mon('xy4-21', 'Jellicent', W, 100, [['Meddling', [W], 0]], { stage: 'stage1' }));
const alomomola = def(mon('xy4-22', 'Alomomola', W, 100, [['Super Deep Dive', [W], 0]]));
const pachirisu = def(mon('xy4-25', 'Pachirisu', L, 70, [['Trick Sticker', [C], 10]]));
const joltik = def(mon('xy4-26', 'Joltik', L, 30, [['Night March', [C], 20]]));
const galvantula = def(mon('xy4-27', 'Galvantula', L, 80, [['Cobweb Trip', [L], 0]], { stage: 'stage1' }));
const heliolisk = def(mon('xy4-30', 'Heliolisk', L, 90, [['Parabolic Spark', [L], 30]], { stage: 'stage1' }));
const zubat = def(mon('test-zubat', 'Zubat', P, 50, []));
const golbat = def(mon('xy4-32', 'Golbat', P, 70, [], { stage: 'stage1', evolvesFrom: 'Zubat', ...power('Sneaky Bite') }));
const gengarEX = def(mon('xy4-34', 'Gengar-EX', P, 170, [['Night Attack', [C], 0], ['Dark Corridor', [C], 60]], { pokemonEX: true }));
const mGengar = def(mon('xy4-35', 'M Gengar-EX', P, 220, [['Phantom Gate', [C], 0]], { stage: 'mega', evolvesFrom: 'Gengar-EX', pokemonEX: true }));
const wobbuffet = def(mon('xy4-36', 'Wobbuffet', P, 110, [], power('Bide Barricade')));
const swalot = def(mon('xy4-38', 'Swalot', P, 110, [['Swallow Up', [C], 50]], { stage: 'stage1' }));
const musharna = def(mon('xy4-40', 'Musharna', P, 90, [['Dream of Memories', [P], 0]], { stage: 'stage1' }));
const chandelure = def(mon('xy4-43', 'Chandelure', P, 130, [], { stage: 'stage2', ...power('Fainting Spell') }));
const gourgeist = def(mon('xy4-45', 'Gourgeist', P, 100, [], { stage: 'stage1', ...power('Gourgantic') }));
const gliscor = def(mon('xy4-47', 'Gliscor', FI, 90, [['Submission Hold', [FI], 20]], { stage: 'stage1' }));
const boldore = def(mon('xy4-49', 'Boldore', FI, 90, [['Core Heal', [FI], 0]], { stage: 'stage1' }));
const gigalith = def(mon('xy4-50', 'Gigalith', FI, 140, [], { stage: 'stage2', ...power('High Density Armor') }));
const spiritomb = def(mon('xy4-55', 'Spiritomb', D, 70, [['B Cancel', [C], 10]]));
const malamar = def(mon('xy4-58', 'Malamar-EX', D, 170, [], { pokemonEX: true, ...power('Hyper Hypnosis') }));
const bronzong = def(mon('xy4-61', 'Bronzong', M, 90, [], { stage: 'stage1', ...power('Metal Links') }));
const dialga = def(mon('xy4-62', 'Dialga-EX', M, 180, [['Chrono Wind', [C], 60]], { pokemonEX: true }));
const aegislash = def(mon('xy4-65', 'Aegislash-EX', M, 170, [], { pokemonEX: true, ...power('Mighty Shield') }));
const florges = def(mon('xy4-67', 'Florges-EX', Y, 160, [['Bright Garden', [C], 20]], { pokemonEX: true }));
const slurpuff = def(mon('xy4-69', 'Slurpuff', Y, 90, [['Light Pulse', [C], 60]], { stage: 'stage1', ...power('Tasting') }));
const diancie = def(mon('xy4-71', 'Diancie', Y, 90, [['Diamond Storm', [C], 60]]));
const hydreigon = def(mon('xy4-74', 'Hydreigon', 'dragon' as EnergyType, 140, [], { stage: 'stage2', ...power('Dark Impulse') }));
const goodra = def(mon('xy4-77', 'Goodra', 'dragon' as EnergyType, 140, [], { stage: 'stage2', ...power('Slip Trip') }));
const chansey = def(mon('xy4-80', 'Chansey', C, 100, [['Lucky Punch', [C], 100]]));
const blissey = def(mon('xy4-81', 'Blissey', C, 130, [['Tender Vengeance', [C], 10]], { stage: 'stage1' }));
const target = def(mon('test-target', 'Target', W, 200, [], { weakness: { type: W, multiplier: 2 } }));
const hitter = def(mon('test-hitter', 'Hitter', W, 200, [['Hit', [C], 50]]));
const exTarget = def(mon('test-ex', 'Target-EX', W, 180, [['Big Hit', [C], 50]], { pokemonEX: true }));
const psyHitter = def(mon('test-psy', 'Psyhitter', P, 200, [['Psy Hit', [P, C], 50]]));
const metalPoke = def(mon('test-metal-mon', 'Steelix', M, 200, [['Hit', [C], 50]]));
def({ id: 'test-darkness', kind: 'energy', name: 'Darkness Energy', imageUrl: null, energyType: D });
def({ id: 'test-metal', kind: 'energy', name: 'Metal Energy', imageUrl: null, energyType: M });
def({ id: 'test-fairy', kind: 'energy', name: 'Fairy Energy', imageUrl: null, energyType: Y });
def({ id: 'test-special', kind: 'energy', name: 'Double Colorless Energy', imageUrl: null, energyType: C, amount: 2, basic: false });
const mystery = def({ id: 'xy4-112', kind: 'energy', name: 'Mystery Energy', imageUrl: null, energyType: P, basic: false });
const juniper = trainer('bw1-101', 'Professor Juniper', { supporter: true });
const az = trainer('xy4-91', 'AZ');
const compressor = trainer('xy4-92', 'Battle Compressor');
const valley = trainer('xy4-93', 'Dimension Valley');
const gengarLink = trainer('xy4-95', 'Gengar Spirit Link');
const handScope = trainer('xy4-96', 'Hand Scope');
const headRinger = trainer('xy4-97', 'Head Ringer');
const jammingNet = trainer('xy4-98', 'Jamming Net');
const trumpCard = trainer('xy4-99', "Lysandre's Trump Card");
const robo = def(mon('xy4-102', 'Robo Substitute', C, 30, [], { retreatCost: 0, trainerText: 'Play this card as if it were a 30 HP Colorless Basic Pokémon.' }));
const steelShelter = trainer('xy4-105', 'Steel Shelter');
const whistle = trainer('xy4-106', 'Target Whistle');
const trickCoin = trainer('xy4-108', 'Trick Coin');
const vsSeeker = trainer('xy4-109', 'VS Seeker');
const xerosic = trainer('xy4-110', 'Xerosic');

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
  // Ash's Active Pokémon was the Active one as the turn began (Surprise Strike).
  ash(s).turnStartActive = baseUid(ash(s).active!);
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
const answer = (s: GameState, a: object, player = 'ash') => act(s, player, { type: 'RESOLVE_CHOICE', ...a });

describe('XY wordings (XY_TEMPLATES)', () => {
  it("Full Metal Impact: \"Discard 2 Metal Energy\" is an amount, so a card providing 2 pays it alone (the user's)", () => {
    const fullArt = def(mon('xy4-122', 'Dialga-EX', M, 180, [['Chrono Wind', [M], 30], ['Full Metal Impact', [M, M, C], 150]], { pokemonEX: true }));
    def({ id: 'test-double-metal', kind: 'energy', name: 'Double Metal', imageUrl: null, energyType: M, amount: 2, basic: false });
    const s = setup(fullArt, target, { energy: ['test-double-metal', 'test-metal'] });
    const [double, metal] = ash(s).active!.energy.map((e) => e.uid);
    expect(ash(attack(s, 1, { energyUids: [double!] })).active!.energy.map((e) => e.uid)).toEqual([metal]);
    expect(applyAction(s, 'ash', { type: 'ATTACK', attackIndex: 1, choices: { energyUids: [metal!] } }).ok).toBe(false);
  });

  it('Leaf Storm, Diamond Storm: each of the player\'s Pokémon of the type healed, the attacker too', () => {
    const s = setup(leavanny, target, { energy: ['grass'], bench: [leavanny, hitter] });
    for (const p of [ash(s).active!, ash(s).bench[0]!, ash(s).bench[1]!]) p.damage = 30;
    const after = attack(s, 1);
    expect([ash(after).active!.damage, ash(after).bench[0]!.damage, ash(after).bench[1]!.damage, misty(after).active!.damage]).toEqual([10, 10, 30, 70]);
    const d = setup(diancie, target, { energy: ['test-fairy'], bench: [florges] });
    ash(d).bench[0]!.damage = 50;
    expect(ash(attack(d, 0)).bench[0]!.damage).toBe(20);
  });

  it('Parabolic Spark: any Lightning Energy on the player\'s Pokémon discarded, 30 for each', () => {
    const s = setup(heliolisk, target, { energy: ['lightning', 'lightning'], bench: [hitter] });
    ash(s).bench[0]!.energy = [card({ id: 'lightning' }), card({ id: 'water' })];
    const uids = [ash(s).active!.energy[0]!.uid, ash(s).bench[0]!.energy[0]!.uid];
    const after = attack(s, 0, { energyUids: uids });
    expect([misty(after).active!.damage, ash(after).active!.energy.length, ash(after).bench[0]!.energy.length, ash(after).discard.length]).toEqual([60, 1, 1, 2]);
  });

  it('Light Pulse: no effects but damage from the opponent\'s attacks next turn; Submission Hold: no Energy from the hand onto the Defending Pokémon; B Cancel: no evolving it from the hand', () => {
    expect(ash(attack(setup(slurpuff, target, { energy: ['test-fairy'] }), 0)).active!.effects?.effectProof).toBe(4);
    const held = attack(setup(gliscor, target, { energy: ['fighting'] }), 0);
    expect(applyAction(held, 'misty', { type: 'ATTACH_ENERGY', cardUid: hand(misty(held), { id: 'water' }), target: 'active' }).ok).toBe(false);
    expect(misty(attack(setup(spiritomb, target, { energy: ['fire'] }), 0)).active!.effects?.noEvolve).toBe(4);
  });
});

describe('attacks', () => {
  it('Dizzying Wind: each Trainer card the opponent plays next turn flips; tails, it does nothing', () => {
    const s = attack(setup(venomoth, target, { energy: ['grass'] }), 0);
    const uid = hand(misty(s), juniper);
    const size = misty(s).hand.length;
    const tails = act(flips(s, false), 'misty', { type: 'PLAY_TRAINER', cardUid: uid });
    expect([misty(tails).hand.length, misty(tails).discard.at(-1)!.uid]).toEqual([size - 1, uid]);
    expect(misty(act(flips(s, true), 'misty', { type: 'PLAY_TRAINER', cardUid: uid })).hand).toHaveLength(Math.min(7, misty(s).deck.length));
  });

  it('Surprise Strike: 50 more when Yanmega came from the Bench this turn', () => {
    const s = setup(yanmega, target, { energy: ['grass'] });
    expect(misty(attack(s, 0)).active!.damage).toBe(50);
    delete ash(s).turnStartActive;
    expect(misty(attack(s, 0)).active!.damage).toBe(100);
  });

  it("Surprise Strike: 50 more too when Yanmega went to the Bench and came back this turn (the user's)", () => {
    let s = setup(yanmega, target, { energy: ['grass'], bench: [target] });
    for (let i = 0; i < 2; i++) s = play(s, hand(ash(s), { id: id('switch') }), { target: 0 });
    expect(inPlayDef(s.cards, ash(s).active!).name).toBe('Yanmega');
    expect(misty(attack(s, 0)).active!.damage).toBe(100);
  });

  it('Coordinate: a Pokémon Tool from the deck onto each of 2 Benched Pokémon with none (never Team Flare Hyper Gear)', () => {
    const s = setup(leavanny, target, { energy: ['grass'], bench: [hitter, hitter, hitter] });
    tool(ash(s).bench[2]!, trickCoin);
    ash(s).deck.unshift(card(trickCoin), card(headRinger), card(trickCoin));
    // The Trick Coins are the same card: each search takes one with no question (the same-card rule).
    const done = attack(s, 0, { ownBenchSlots: [0, 1] });
    expect([ash(done).bench[0]!.attached?.[0]?.card.defId, ash(done).bench[1]!.attached?.[0]?.card.defId, ash(done).deck.some((c) => c.defId === 'xy4-97')]).toEqual(['xy4-108', 'xy4-108', true]);
    ash(s).deck.unshift(card(gengarLink));
    const asked = attack(s, 0, { ownBenchSlots: [0, 1] });
    expect(asked.pendingChoice).toMatchObject({ kind: 'pickFromDeck', filter: 'tool', toolTo: 0 });
    // Head Ringer isn't among the options: answered with it, nothing is attached.
    const ringer = answer(asked, { cardUid: ash(asked).deck.find((c) => c.defId === 'xy4-97')!.uid });
    expect([ash(ringer).bench[0]!.attached ?? [], ash(ringer).deck.some((c) => c.defId === 'xy4-97')]).toEqual([[], true]);
    expect(settles(asked).length).toBeGreaterThan(0);
  });

  it('Meddling: 3 Energy cards from the opponent\'s discard pile attached to their Pokémon, as the player likes', () => {
    const s = setup(jellicent, target, { energy: ['water'], oppBench: [target] });
    misty(s).discard = [card({ id: 'water' }), card({ id: 'fire' }), card({ id: 'test-special' }), card({ id: 'water' })];
    let after = attack(s, 0);
    expect(after.pendingChoice).toMatchObject({ kind: 'attachFromDiscard', oppSide: true, count: 3 });
    expect(settles(after).length).toBeGreaterThan(0);
    for (const to of ['active', 0, 0] as const) {
      after = answer(after, { cardUid: misty(after).discard[0]!.uid });
      expect(after.pendingChoice).toMatchObject({ kind: 'attachCard', toOpp: true });
      after = answer(after, { target: to });
    }
    expect([misty(after).active!.energy.length, misty(after).bench[0]!.energy.length, misty(after).discard.length, after.pendingChoice]).toEqual([1, 2, 1, undefined]);
  });

  it('Super Deep Dive: 30 healed, then a switch with a Benched Pokémon', () => {
    const s = setup(alomomola, target, { energy: ['water'], bench: [hitter] });
    ash(s).active!.damage = 50;
    const after = attack(s, 0, { ownBenchSlot: 0 });
    expect([ash(after).active!.card.defId, ash(after).bench[0]!.damage]).toEqual(['test-hitter', 20]);
  });

  it('Trick Sticker: the Defending Pokémon\'s Weakness is Lightning through the player\'s next turn', () => {
    const after = attack(setup(pachirisu, target, { energy: ['fire'] }), 0);
    expect(misty(after).active!.effects).toMatchObject({ weakness: 'lightning', weaknessUntil: 5 });
    const next = act(act(after, 'misty', { type: 'END_TURN' }), 'ash', { type: 'END_TURN' });
    expect(misty(next).active!.effects?.weakness).toBeUndefined();
    // No Weakness: no effect (the user's, 2026-12-13).
    const bare = def(mon('test-bare', 'Bare', W, 200, [], { weakness: null }));
    expect(misty(attack(setup(pachirisu, bare, { energy: ['fire'] }), 0)).active!.effects?.weakness).toBeUndefined();
  });

  it('Night March: 20 for each Pokémon with Night March in the discard pile', () => {
    const s = setup(joltik, target, { energy: ['fire', 'fire'] });
    ash(s).discard = [card(joltik), card(joltik), card(hitter), card({ id: 'fire' })];
    expect(misty(attack(s, 0)).active!.damage).toBe(40);
  });

  it('Cobweb Trip: one of the opponent\'s Benched Pokémon switched in, and Confused', () => {
    const after = attack(setup(galvantula, target, { energy: ['lightning'], oppBench: [hitter] }), 0, { benchSlot: 0 });
    expect([misty(after).active!.card.defId, misty(after).active!.condition]).toEqual(['test-hitter', 'confused']);
  });

  it('Night Attack: 3 damage counters on 1 of the opponent\'s Pokémon; Dark Corridor: Poisoned, then a switch', () => {
    const s = setup(gengarEX, target, { energy: ['psychic'], oppBench: [target], bench: [hitter] });
    expect(misty(attack(s, 0, { oppTarget: 0 })).bench[0]!.damage).toBe(30);
    const after = attack(s, 1, { ownBenchSlot: 0 });
    // 60, and 10 for Poison between turns.
    expect([misty(after).active!.damage, misty(after).active!.poison, ash(after).active!.card.defId]).toEqual([70, 10, 'test-hitter']);
  });

  it('Phantom Gate: one of the opponent\'s Pokémon\'s attacks used, whatever its cost', () => {
    const s = setup(mGengar, target, { energy: ['psychic'], oppBench: [exTarget] });
    expect(misty(attack(s, 0, { copyFrom: 0, copyIndex: 0 })).active!.damage).toBe(50);
  });

  it('Swallow Up: 50 more if the opponent\'s Active Pokémon has fewer HP left', () => {
    const s = setup(swalot, target, { energy: ['psychic'] });
    expect(misty(attack(s, 0)).active!.damage).toBe(50);
    misty(s).active!.damage = 95;
    expect(misty(attack(s, 0)).active!.damage).toBe(195);
  });

  it('Dream of Memories: 3 cards from the discard pile shuffled into the deck', () => {
    const s = setup(musharna, target, { energy: ['psychic'] });
    ash(s).discard = [card(hitter), card(hitter), card(hitter), card(hitter)];
    const size = ash(s).deck.length;
    const after = attack(s, 0, { discardUids: ash(s).discard.slice(0, 3).map((c) => c.uid) });
    expect([ash(after).discard.length, ash(after).deck.length]).toEqual([1, size + 3 - 0]);
  });

  it('Core Heal: a Fighting Energy discarded, 50 healed', () => {
    const s = setup(boldore, target, { energy: ['fighting'] });
    ash(s).active!.damage = 60;
    expect([ash(attack(s, 0)).active!.damage, ash(attack(s, 0)).active!.energy.length]).toEqual([10, 0]);
  });

  it('Chrono Wind: a Pokémon-EX can\'t attack next turn; Bright Garden: 20 for each Grass and Fairy Pokémon', () => {
    expect(misty(attack(setup(dialga, exTarget, { energy: ['fire'] }), 0)).active!.effects?.noAttack).toBe(4);
    expect(misty(attack(setup(dialga, target, { energy: ['fire'] }), 0)).active!.effects?.noAttack).toBeUndefined();
    expect(misty(attack(setup(florges, target, { energy: ['fire'], bench: [leavanny, hitter, diancie] }), 0)).active!.damage).toBe(60);
  });

  it('Lucky Punch: nothing unless 7 cards in the hand; Tender Vengeance: heads, 10 for each damage counter on the Bench', () => {
    const s = setup(chansey, target, { energy: ['fire'] });
    ash(s).hand = Array.from({ length: 7 }, () => card(hitter));
    expect(misty(attack(s, 0)).active!.damage).toBe(100);
    ash(s).hand.pop();
    expect(misty(attack(s, 0)).active!.damage).toBe(0);
    const b = setup(blissey, target, { energy: ['fire'], bench: [hitter, hitter] });
    ash(b).bench[0]!.damage = 30;
    ash(b).bench[1]!.damage = 20;
    expect(misty(attack(flips(b, true), 0)).active!.damage).toBe(50);
    expect(misty(attack(flips(b, false), 0)).active!.damage).toBe(0);
  });
});

describe('Abilities', () => {
  it('Flare Command: a Fire Energy discarded, one of the opponent\'s Benched Pokémon switched in', () => {
    const s = setup(pyroar, target, { energy: ['fire'], oppBench: [hitter] });
    const after = use(s, 'active', { energyUid: ash(s).active!.energy[0]!.uid, oppTo: 0 });
    expect([misty(after).active!.card.defId, ash(after).active!.energy.length]).toEqual(['test-hitter', 0]);
    expect(applyAction(setup(pyroar, target, { oppBench: [hitter] }), 'ash', { type: 'USE_POWER', source: 'active' }).ok).toBe(false);
  });

  it('Sneaky Bite: evolving from the hand, 2 damage counters may go on 1 of the opponent\'s Pokémon', () => {
    const s = setup(zubat, target, { oppBench: [target] });
    const asked = act(s, 'ash', { type: 'EVOLVE', cardUid: hand(ash(s), golbat), target: 'active' });
    expect(asked.pendingChoice).toMatchObject({ kind: 'placeCounters', count: 2, together: true, optional: true });
    expect(misty(answer(asked, { target: 0 })).bench[0]!.damage).toBe(20);
    expect(settles(asked).length).toBeGreaterThan(0);
  });

  it('Bide Barricade: as the Active Pokémon, only Psychic Pokémon have Abilities', () => {
    const s = setup(hitter, wobbuffet, { bench: [slurpuff] });
    expect(applyAction(s, 'ash', { type: 'USE_POWER', source: 0 }).ok).toBe(false);
    const benched = setup(hitter, target, { bench: [slurpuff], oppBench: [wobbuffet] });
    expect(ash(use(benched, 0)).hand.length).toBe(ash(benched).hand.length + 1);
    const psychic = setup(hitter, wobbuffet, { bench: [bronzongPsychic()] });
    ash(psychic).discard = [card({ id: 'test-metal' })];
    expect(applyAction(psychic, 'ash', { type: 'USE_POWER', source: 0, choices: { cardUid: ash(psychic).discard[0]!.uid, to: 0 } }).ok).toBe(false);
  });

  it('Fainting Spell: Knocked Out by the opponent\'s attack, heads Knocks the Attacking Pokémon Out', () => {
    const s = setup(hitter, chandelure, { energy: ['fire'], bench: [hitter], oppBench: [target] });
    misty(s).active!.damage = 100;
    const after = attack(flips(s, true), 0);
    expect(ash(after).discard.some((c) => c.defId === 'test-hitter')).toBe(true);
    expect(ash(attack(flips(s, false), 0)).discard.some((c) => c.defId === 'test-hitter')).toBe(false);
  });

  it('Gourgantic: with Grass Energy attached, its maximum HP is 200; High Density Armor: 50 less with full HP', () => {
    const s = setup(hitter, gourgeist, { energy: ['fire'] });
    misty(s).active!.energy = [card({ id: 'grass' })];
    const after = attack(s, 0);
    expect(inPlayDef(after.cards, misty(after).active!).hp).toBe(200);
    const g = setup(hitter, gigalith, { energy: ['fire'] });
    expect(misty(attack(g, 0)).active!.damage).toBe(0);
    misty(g).active!.damage = 10;
    expect(misty(attack(g, 0)).active!.damage).toBe(60);
  });

  it('Hyper Hypnosis: an Energy from the hand attached to Malamar-EX, the opponent\'s Active Pokémon may be made Asleep', () => {
    const s = setup(malamar, target);
    const asked = act(s, 'ash', { type: 'ATTACH_ENERGY', cardUid: hand(ash(s), { id: 'test-darkness' }), target: 'active' });
    expect(asked.pendingChoice).toMatchObject({ kind: 'mayUse', power: 'darknessShade' });
    expect(misty(answer(asked, { count: 0 })).active!.condition).toBe('asleep');
    expect(misty(answer(asked, { count: 1 })).active!.condition ?? null).toBe(null);
  });

  it('Metal Links: a Metal Energy card from the discard pile onto a Benched Pokémon; Dark Impulse: a Darkness Energy card onto the Active Pokémon', () => {
    const s = setup(bronzong, target, { bench: [hitter] });
    ash(s).discard = [card({ id: 'test-metal' })];
    const after = use(s, 'active', { cardUid: ash(s).discard[0]!.uid, to: 0 });
    expect(ash(after).bench[0]!.energy).toHaveLength(1);
    expect(applyAction(after, 'ash', { type: 'USE_POWER', source: 'active', choices: {} }).ok).toBe(false);
    const d = setup(hitter, target, { bench: [hydreigon] });
    ash(d).discard = [card({ id: 'test-darkness' })];
    expect(ash(use(d, 0, { cardUid: ash(d).discard[0]!.uid })).active!.energy).toHaveLength(1);
  });

  it('Mighty Shield: no damage from the opponent\'s Pokémon with Special Energy attached', () => {
    expect(misty(attack(setup(hitter, aegislash, { energy: ['test-special'] }), 0)).active!.damage).toBe(0);
    expect(misty(attack(setup(hitter, aegislash, { energy: ['fire'] }), 0)).active!.damage).toBe(50);
  });

  it('Tasting: 1 card, 2 from the Active Spot', () => {
    const s = setup(slurpuff, target, { bench: [slurpuff] });
    const size = ash(s).hand.length;
    expect(ash(use(s, 'active')).hand.length).toBe(size + 2);
    expect(ash(use(s, 0)).hand.length).toBe(size + 1);
  });

  it('Slip Trip: no Pokémon Tool cards from the hand, but Team Flare Hyper Gear', () => {
    const s = setup(hitter, exTarget, { oppBench: [goodra] });
    expect(applyAction(s, 'ash', { type: 'PLAY_TRAINER', cardUid: hand(ash(s), trickCoin), choices: { target: 'active' } }).ok).toBe(false);
    expect(misty(play(s, hand(ash(s), headRinger), { oppTarget: 'active' })).active!.attached).toHaveLength(1);
  });
});

/** A Psychic Pokémon with Metal Links (Bide Barricade leaves a Psychic Pokémon's Abilities). */
function bronzongPsychic(): PokemonCardDef {
  return { ...bronzong, type: P };
}

describe('Trainers and Special Energy', () => {
  it('AZ: one of the player\'s Pokémon into the hand, every card attached discarded; never the only one', () => {
    const s = setup(hitter, target, { bench: [hitter] });
    const benched = ash(s).bench[0]!;
    benched.evolvedFrom = [card(zubat)];
    benched.energy = [card({ id: 'fire' })];
    tool(benched, trickCoin);
    const after = play(s, hand(ash(s), az), { target: 0 });
    expect([ash(after).bench[0], ash(after).hand.filter((c) => ['test-hitter', 'test-zubat'].includes(c.defId)).length, ash(after).discard.length]).toEqual([null, 2, 3]);
    const alone = setup(hitter, target);
    expect(applyAction(alone, 'ash', { type: 'PLAY_TRAINER', cardUid: hand(ash(alone), az), choices: { target: 'active' } }).ok).toBe(false);
  });

  it('Battle Compressor: up to 3 cards from the deck discarded', () => {
    const s = setup(hitter, target);
    // The deck's cards are all the same: the most are taken with no question (the same-card rule).
    const after = play(s, hand(ash(s), compressor));
    expect([ash(after).discard.length, ash(after).deck.length, after.pendingChoice]).toEqual([4, ash(s).deck.length - 3, undefined]);
  });

  it('Dimension Valley: Psychic Pokémon\'s attacks cost 1 Colorless less', () => {
    const s = setup(psyHitter, target, { energy: ['psychic'] });
    expect(applyAction(s, 'ash', { type: 'ATTACK', attackIndex: 0 }).ok).toBe(false);
    stadium(s, valley);
    expect(misty(attack(s, 0)).active!.damage).toBe(50);
  });

  it('Gengar Spirit Link: becoming M Gengar-EX doesn\'t end the turn', () => {
    const s = setup(gengarEX, target);
    const evolve = (t: GameState) => act(t, 'ash', { type: 'EVOLVE', cardUid: hand(ash(t), mGengar), target: 'active' });
    expect(evolve(s).currentPlayer).toBe('misty');
    tool(ash(s).active!, gengarLink);
    expect(evolve(s).currentPlayer).toBe('ash');
  });

  it('Hand Scope: the opponent\'s hand shown', () => {
    const s = setup(hitter, target);
    misty(s).hand = [card(hitter)];
    expect(play(s, hand(ash(s), handScope)).pendingChoice).toMatchObject({ kind: 'lookOppHand' });
  });

  it('Head Ringer: onto the opponent\'s Pokémon-EX only, its attacks cost 1 Colorless more, and to its owner\'s discard pile when it leaves', () => {
    const s = setup(hitter, exTarget, { oppBench: [target] });
    const blocked = setup(hitter, target);
    expect(applyAction(blocked, 'ash', { type: 'PLAY_TRAINER', cardUid: hand(ash(blocked), headRinger), choices: { oppTarget: 'active' } }).ok).toBe(false);
    const ringer = hand(ash(s), headRinger);
    const ringed = act(play(s, ringer, { oppTarget: 'active' }), 'ash', { type: 'END_TURN' });
    misty(ringed).active!.energy = [card({ id: 'water' })];
    expect(applyAction(ringed, 'misty', { type: 'ATTACK', attackIndex: 0 }).ok).toBe(false);
    misty(ringed).active!.energy.push(card({ id: 'water' }));
    expect(applyAction(ringed, 'misty', { type: 'ATTACK', attackIndex: 0 }).ok).toBe(true);
    // Xerosic discards it from the opponent's Pokémon-EX: it goes to Ash's discard pile, whose card it is.
    const x = play(s, ringer, { oppTarget: 'active' });
    const gone = play(x, hand(ash(x), xerosic), { discardUids: [ringer] });
    expect([ash(gone).discard.some((c) => c.uid === ringer), misty(gone).discard.some((c) => c.uid === ringer), gone.hyperGear]).toEqual([true, false, undefined]);
  });

  it('Jamming Net: its Pokémon\'s attacks do 20 less to the opponent\'s Pokémon', () => {
    const s = setup(hitter, target, { energy: ['fire'] });
    tool(ash(s).active!, jammingNet);
    // 50 less 20, before Weakness (×2).
    expect(misty(attack(s, 0)).active!.damage).toBe(60);
  });

  it('Lysandre\'s Trump Card: each discard pile shuffled into its deck, but Lysandre\'s Trump Card', () => {
    const s = setup(hitter, target);
    ash(s).discard = [card(hitter), card(trumpCard)];
    misty(s).discard = [card(hitter), card(hitter)];
    const after = play(s, hand(ash(s), trumpCard));
    expect([ash(after).discard.map((c) => c.defId), misty(after).discard.length]).toEqual([['xy4-99', 'xy4-99'], 0]);
  });

  it('Robo Substitute: a 30 HP Pokémon that can\'t retreat', () => {
    const s = setup(hitter, target);
    const after = act(s, 'ash', { type: 'PLAY_BENCH', cardUid: hand(ash(s), robo), slot: 0 });
    expect(inPlayDef(after.cards, ash(after).bench[0]!).hp).toBe(30);
  });

  it('Steel Shelter: Metal Pokémon have no Special Conditions', () => {
    const s = setup(hitter, metalPoke, { energy: ['fire'] });
    stadium(s, steelShelter);
    misty(s).active!.poison = 10;
    const after = attack(s, 0);
    expect(misty(after).active!.poison ?? 0).toBe(0);
  });

  it('Target Whistle: a Basic Pokémon from the opponent\'s discard pile onto their Bench', () => {
    const s = setup(hitter, target);
    misty(s).discard = [card(hitter)];
    const after = play(s, hand(ash(s), whistle), { discardUids: [misty(s).discard[0]!.uid] });
    expect([misty(after).bench[0]!.card.defId, misty(after).discard.length]).toEqual(['test-hitter', 0]);
  });

  it('Trick Coin: its Pokémon\'s attack\'s coins may be flipped again, once a turn', () => {
    const s = setup(hitter, target, { energy: ['fire'] });
    tool(ash(s).active!, trickCoin);
    // A coin attack (Tender Vengeance) may be flipped again; one with no coin isn't asked.
    const b = setup(blissey, target, { energy: ['fire'] });
    tool(ash(b).active!, trickCoin);
    expect(attack(b, 0).pendingChoice).toMatchObject({ kind: 'reflip', source: 'Trick Coin' });
    expect(attack(s, 0).pendingChoice).toBeFalsy();
  });

  it('VS Seeker: a Supporter card from the discard pile into the hand', () => {
    const s = setup(hitter, target);
    ash(s).discard = [card(xerosic)];
    expect(ash(play(s, hand(ash(s), vsSeeker))).hand.some((c) => c.defId === 'xy4-110')).toBe(true);
  });

  it('Xerosic: a Special Energy card from either player\'s Pokémon discarded', () => {
    const s = setup(hitter, target);
    misty(s).active!.energy = [card({ id: 'test-special' })];
    const after = play(s, hand(ash(s), xerosic), { discardUids: [misty(s).active!.energy[0]!.uid] });
    expect([misty(after).active!.energy.length, misty(after).discard.length]).toEqual([0, 1]);
  });

  it('Mystery Energy: only on a Psychic Pokémon, 2 less Retreat Cost', () => {
    const s = setup(psyHitter, target);
    const after = act(s, 'ash', { type: 'ATTACH_ENERGY', cardUid: hand(ash(s), mystery), target: 'active' });
    expect(retreatCost({ ...ash(after).active!, card: card({ ...psyHitter, retreatCost: 3 } as PokemonCardDef) }, { ...after.cards, 'test-psy': { ...psyHitter, retreatCost: 3 } })).toBe(1);
    const water = setup(hitter, target);
    expect(applyAction(water, 'ash', { type: 'ATTACH_ENERGY', cardUid: hand(ash(water), mystery), target: 'active' }).ok).toBe(false);
  });
});

