import { describe, expect, it } from 'vitest';
import type { CardDef, EnergyType, PokemonCardDef } from '../cards.js';
import { applyAction, retreatCost, type GameState, type InPlayPokemon, type PlayerState } from '../index.js';
import { baseUid } from '../status.js';
import { act, attack, C, duel, F, FI, flips, mon, settles, tryAttack, W } from './test-kit.js';

// Double Crisis (README: Generation 6): its attacks (its own and the XY wordings it's the first to use), Abilities, Trainers
// and Special Energy. The cards are set up here (not in test-kit's BY_NAME): `setup` puts them into a duel's library.
const D: EnergyType = 'darkness';
const P: EnergyType = 'psychic';
const ash = (s: GameState) => s.players.ash!;
const misty = (s: GameState) => s.players.misty!;

const LIB: Record<string, CardDef> = {};
const def = <T extends CardDef>(d: T) => ((LIB[d.id] = d), d);
const trainer = (id: string, name: string, extra: object = {}) => def({ id, kind: 'trainer', name, imageUrl: null, text: '', ...extra });
const power = (name: string) => ({ power: { name, text: '' } });

const camerupt = def(mon('dc1-2', "Team Magma's Camerupt", F, 110, [['Flame Ball', [C], 60]], { stage: 'stage1', ...power('Burning Draft') }));
const spheal = def(mon('dc1-3', "Team Aqua's Spheal", W, 60, [['Water Gun', [C], 10]]));
const sealeo = def(mon('dc1-4', "Team Aqua's Sealeo", W, 90, [['Splatter', [C], 0], ['Hail Storm', [C], 60]], { stage: 'stage1' }));
const walrein = def(mon('dc1-5', "Team Aqua's Walrein", W, 140, [['Power Blow', [C], 30], ['Dual Blizzard', [C], 0]], { stage: 'stage2' }));
const kyogre = def(mon('dc1-6', "Team Aqua's Kyogre-EX", W, 190, [['Aqua Impact', [C], 80]], { pokemonEX: true, ...power('Power Saver') }));
const muk = def(mon('dc1-8', "Team Aqua's Muk", P, 110, [['Pester', [C], 60]], { stage: 'stage1', ...power('Sludge Festival') }));
const seviper = def(mon('dc1-9', "Team Aqua's Seviper", P, 90, [['Venomous Fang', [C], 10], ['Venom Tail', [C], 30]]));
const claydol = def(mon('dc1-11', "Team Magma's Claydol", P, 90, [['Power Beam', [C], 70]], { stage: 'stage1', ...power('Magma Switch') }));
const aron = def(mon('dc1-12', "Team Magma's Aron", FI, 60, [['Gnaw', [C], 10]]));
const aggron = def(mon('dc1-14', "Team Magma's Aggron", FI, 140, [['Rock Stomp', [C], 40], ['Boulder Storm', [C], 120]], { stage: 'stage2' }));
const groudon = def(mon('dc1-15', "Team Magma's Groudon-EX", FI, 190, [['Magma Quake', [C], 80]], { pokemonEX: true, ...power('Power Saver') }));
const aquaMightyena = def(mon('dc1-18', "Team Aqua's Mightyena", D, 100, [['Teampact', [C], 30], ['Crunch', [C], 80]], { stage: 'stage1' }));
const magmaMightyena = def(mon('dc1-19', "Team Magma's Mightyena", D, 100, [['Bite', [C], 30], ['Hostile Fang', [C], 80]], { stage: 'stage1' }));
const sharpedo = def(mon('dc1-21', "Team Aqua's Sharpedo", D, 90, [['Sharp Fang', [C], 70]], { stage: 'stage1', ...power('Aqua Search') }));
const zangoose = def(mon('dc1-22', "Team Magma's Zangoose", C, 90, [['Call for Family', [C], 0], ['Team Play', [C], 20]]));
const oldAqua = def(mon('test-old-aqua', "Team Aqua's Poochyena", D, 50, [['Bite', [C], 10]]));
const target = def(mon('test-target', 'Target', W, 200, [], { retreatCost: 2 }));
const plain = def(mon('test-plain', 'Plain', C, 300, [['Plain Hit', [C], 50]]));
const diffuser = trainer('dc1-23', 'Aqua Diffuser');
const pointer = trainer('dc1-24', 'Magma Pointer');
const aquaAdmin = trainer('dc1-25', 'Team Aqua Admin');
const aquaGrunt = trainer('dc1-26', 'Team Aqua Grunt');
const aquaBall = trainer('dc1-27', "Team Aqua's Great Ball");
const aquaBase = trainer('dc1-28', "Team Aqua's Secret Base");
const magmaAdmin = trainer('dc1-29', 'Team Magma Admin');
const magmaBase = trainer('dc1-32', "Team Magma's Secret Base");
const doubleAqua = def({ id: 'dc1-33', kind: 'energy', name: 'Double Aqua Energy', imageUrl: null, energyType: W, amount: 2, basic: false });
const doubleMagma = def({ id: 'dc1-34', kind: 'energy', name: 'Double Magma Energy', imageUrl: null, energyType: FI, amount: 2, basic: false });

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
const tool = (p: InPlayPokemon, d: CardDef) => (p.attached ??= []).push({ card: card(d), until: Number.MAX_SAFE_INTEGER, tool: true });
const stadium = (s: GameState, d: CardDef) => (s.stadium = { card: card(d), owner: 'misty' });
const play = (s: GameState, cardUid: string, choices = {}) => act(s, 'ash', { type: 'PLAY_TRAINER', cardUid, choices });
const use = (s: GameState, source: 'active' | number, choices = {}) => act(s, 'ash', { type: 'USE_POWER', source, choices });

describe('XY wordings (XY_TEMPLATES)', () => {
  it("Aqua Impact: 20 more for each Colorless in the Defending Pokémon's Retreat Cost (the symbols read as words)", () => {
    const s = setup(kyogre, target, { energy: ['water'], bench: [spheal, spheal, spheal, spheal] });
    expect(misty(attack(s, 0)).active!.damage).toBe(120);
  });

  it('Rock Stomp: 40 for each Fighting Energy discarded from any of the player\'s Pokémon, Double Magma Energy 2', () => {
    const s = setup(aggron, plain, { energy: ['fighting', 'dc1-34'], bench: [aron] });
    ash(s).bench[0]!.energy = [card({ id: 'fighting' }), card({ id: 'water' })];
    const uids = [...ash(s).active!.energy, ash(s).bench[0]!.energy[0]!].map((e) => e.uid);
    const after = attack(s, 0, { energyUids: uids });
    expect([misty(after).active!.damage, ash(after).active!.energy.length, ash(after).bench[0]!.energy.map((e) => e.defId)]).toEqual([160, 0, ['water']]);
  });
});

describe('attacks', () => {
  it('Hail Storm, Hostile Fang: more against the other team', () => {
    expect(misty(attack(setup(sealeo, plain, { energy: ['water'] }), 1)).active!.damage).toBe(60);
    const magma = setup(sealeo, groudon, { energy: ['water'] });
    expect(misty(attack(magma, 1)).active!.damage).toBe(120);
    expect(misty(attack(setup(magmaMightyena, walrein, { energy: ['fighting'] }), 1)).active!.damage).toBe(120);
    expect(misty(attack(setup(magmaMightyena, plain, { energy: ['fighting'] }), 1)).active!.damage).toBe(80);
  });

  it('Dual Blizzard: 2 Water Energy discarded, 80 to 2 of the opponent\'s Pokémon', () => {
    const s = setup(walrein, plain, { energy: ['water', 'water', 'fire'], oppBench: [plain, plain] });
    const water = ash(s).active!.energy.filter((e) => e.defId === 'water').map((e) => e.uid);
    const after = attack(s, 1, { energyUids: water, benchSlots: [-1, 1] });
    expect([misty(after).active!.damage, misty(after).bench[0]!.damage, misty(after).bench[1]!.damage, ash(after).active!.energy.map((e) => e.defId)]).toEqual([80, 0, 80, ['fire']]);
  });

  it("Dual Blizzard: 2 Water Energy is an amount, so Double Aqua Energy alone pays it (the user's), with none to spare", () => {
    const s = setup(walrein, plain, { energy: ['dc1-33', 'water', 'fire'], oppBench: [plain, plain] });
    const [aqua, water] = ash(s).active!.energy.map((e) => e.uid);
    const after = attack(s, 1, { energyUids: [aqua!], benchSlots: [-1, 1] });
    expect(ash(after).active!.energy.map((e) => e.defId)).toEqual(['water', 'fire']);
    const both = applyAction(s, 'ash', { type: 'ATTACK', attackIndex: 1, choices: { energyUids: [aqua!, water!], benchSlots: [-1, 1] } });
    expect(both.ok).toBe(false);
    const short = setup(walrein, plain, { energy: ['water', 'fire'] });
    expect(applyAction(short, 'ash', { type: 'ATTACK', attackIndex: 1, choices: {} }).ok).toBe(false);
  });

  it('Venom Tail: an Energy off the Defending Pokémon only with a Special Condition', () => {
    const s = setup(seviper, plain, { energy: ['psychic'] });
    misty(s).active!.energy = [card({ id: 'water' })];
    expect(misty(attack(s, 1)).active!.energy).toHaveLength(1);
    misty(s).active!.condition = 'confused';
    expect(misty(attack(s, 1)).active!.energy).toHaveLength(0);
  });

  it("Teampact: a coin for each of the player's Team Aqua Pokémon in play", () => {
    const s = setup(aquaMightyena, plain, { energy: ['water'], bench: [oldAqua, zangoose] });
    expect(misty(attack(flips(s, true, true), 0)).active!.damage).toBe(60);
    expect(misty(attack(flips(s, true, false), 0)).active!.damage).toBe(30);
  });

  it("Call for Family: up to 2 Basic Team Magma Pokémon onto the Bench. Team Play: 20 for each Team Magma Pokémon on the Bench", () => {
    const s = setup(zangoose, plain, { energy: ['water'], bench: [aron, groudon, spheal] });
    ash(s).deck.unshift(card(aron), card(spheal), card(groudon));
    const asked = attack(s, 0);
    expect(asked.pendingChoice).toMatchObject({ kind: 'pickFromDeck', filter: 'ownerBasic', name: 'Team Magma', toBench: true, count: 2 });
    expect(settles(asked).length).toBeGreaterThan(0);
    expect(misty(attack(s, 1)).active!.damage).toBe(40);
  });

  it('Aqua Diffuser, Magma Pointer: their attacks only for a Pokémon of their team', () => {
    const s = setup(spheal, plain, { energy: ['water'] });
    tool(ash(s).active!, diffuser);
    const after = attack(s, 1);
    expect([misty(after).active!.condition, misty(after).active!.poison]).toEqual(['confused', expect.anything()]);
    const other = setup(plain, plain, { energy: ['water'] });
    tool(ash(other).active!, diffuser);
    expect(tryAttack(other, 1).ok).toBe(false);
    const magma = setup(aron, plain, { energy: ['fighting'], oppBench: [plain] });
    tool(ash(magma).active!, pointer);
    expect(misty(attack(magma, 1, { oppTarget: 0 })).bench[0]!.damage).toBe(20);
  });
});

describe('Abilities', () => {
  it('Power Saver: no attack while 4 or fewer Team Aqua Pokémon are in play, both players\' counted', () => {
    const s = setup(kyogre, plain, { energy: ['water'], bench: [spheal, spheal, oldAqua] });
    expect(tryAttack(s, 0).ok).toBe(false);
    misty(s).bench[0] = poke(spheal);
    expect(tryAttack(s, 0).ok).toBe(true);
    const magma = setup(groudon, plain, { energy: ['fighting'], bench: [aron, aron, aron, aron] });
    expect(tryAttack(magma, 0).ok).toBe(true);
  });

  it('Sludge Festival: every Pokémon but a Team Aqua Pokémon retreats for 1 more, adding up', () => {
    const s = setup(plain, target, { bench: [muk], oppBench: [muk] });
    const sides = [ash(s), misty(s)];
    expect(retreatCost(ash(s).active!, s.cards, sides)).toBe(3);
    expect(retreatCost(misty(s).bench[0]!, s.cards, [misty(s), ash(s)])).toBe(1);
  });

  it("Burning Draft: a Fighting or Fire Energy card from the discard pile to it", () => {
    const s = setup(camerupt, plain);
    ash(s).discard.push(card({ id: 'water' }), card({ id: 'fire' }));
    const fire = ash(s).discard[ash(s).discard.length - 1]!.uid;
    expect(ash(use(s, 'active', { cardUid: fire })).active!.energy.map((e) => e.defId)).toEqual(['fire']);
  });

  it('Magma Switch: a basic Energy card from any of the player\'s Pokémon to a Team Magma Pokémon', () => {
    const s = setup(plain, target, { energy: ['fighting'], bench: [claydol, aron] });
    const uid = ash(s).active!.energy[0]!.uid;
    expect(ash(use(s, 0, { from: 'active', energyUid: uid, to: 1 })).bench[1]!.energy.map((e) => e.uid)).toEqual([uid]);
    expect(applyAction(s, 'ash', { type: 'USE_POWER', source: 0, choices: { from: 1, energyUid: uid, to: 'active' } }).ok).toBe(false);
  });

  it('Aqua Search: a Team Aqua Pokémon from the deck', () => {
    const s = setup(plain, target, { bench: [sharpedo] });
    ash(s).deck.unshift(card(kyogre));
    ash(s).deck.unshift(card(oldAqua));
    const asked = use(s, 0);
    expect(asked.pendingChoice).toMatchObject({ kind: 'pickFromDeck', filter: 'ownerPokemon', name: 'Team Aqua' });
    expect(settles(asked).length).toBeGreaterThan(0);
    // The only Team Aqua Pokémon in the deck is taken at once.
    const one = setup(plain, target, { bench: [sharpedo] });
    one.players.ash!.deck.unshift(card(kyogre));
    expect(ash(use(one, 0)).hand.map((c) => c.defId)).toContain('dc1-6');
  });
});

describe('Trainers', () => {
  it('Team Aqua Admin: a basic Energy card from the discard pile to the Active Team Aqua Pokémon', () => {
    const s = setup(spheal, plain);
    ash(s).discard.push(card({ id: 'water' }));
    expect(ash(play(s, hand(ash(s), aquaAdmin))).active!.energy.map((e) => e.defId)).toEqual(['water']);
    const blocked = setup(plain, plain);
    blocked.players.ash!.discard.push(card({ id: 'water' }));
    expect(applyAction(blocked, 'ash', { type: 'PLAY_TRAINER', cardUid: hand(ash(blocked), aquaAdmin) }).ok).toBe(false);
  });

  it('Team Aqua Grunt: a card discarded, 3 drawn, 4 for a Team Aqua Pokémon', () => {
    const s = setup(plain, plain);
    const grunt = hand(ash(s), aquaGrunt);
    const fish = hand(ash(s), spheal);
    const other = hand(ash(s), aron);
    expect(ash(play(s, grunt, { handUids: [fish] })).hand).toHaveLength(ash(s).hand.length - 2 + 4);
    expect(ash(play(s, grunt, { handUids: [other] })).hand).toHaveLength(ash(s).hand.length - 2 + 3);
  });

  it("Team Aqua's Great Ball: a Basic Team Aqua Pokémon, then a basic Water Energy card", () => {
    const s = setup(plain, plain);
    ash(s).deck.unshift(card(spheal), card({ id: 'water' }));
    ash(s).deck.unshift(card(oldAqua), card({ id: 'fighting' }));
    const asked = play(s, hand(ash(s), aquaBall));
    expect([asked.pendingChoice, asked.queuedChoices?.[0]]).toMatchObject([{ filter: 'ownerBasic', name: 'Team Aqua' }, { filter: 'energyType', type: 'water' }]);
    expect(settles(asked).length).toBeGreaterThan(0);
    const taken = act(asked, 'ash', { type: 'RESOLVE_CHOICE', cardUid: ash(asked).deck.find((c) => c.defId === 'dc1-3')!.uid });
    expect(ash(taken).hand.map((c) => c.defId)).toEqual(expect.arrayContaining(['dc1-3', 'water']));
  });

  it('Team Magma Admin: up to 3 Team Magma Pokémon from the discard pile', () => {
    const s = setup(plain, plain);
    expect(applyAction(s, 'ash', { type: 'PLAY_TRAINER', cardUid: hand(ash(s), magmaAdmin) }).ok).toBe(false);
    ash(s).discard.push(card(aron), card(spheal), card(groudon));
    const asked = play(s, ash(s).hand[ash(s).hand.length - 1]!.uid);
    expect(asked.pendingChoice).toMatchObject({ kind: 'discardToHand', filter: 'magmaPokemon', count: 3 });
    expect(settles(asked).length).toBeGreaterThan(0);
  });

  it("The Secret Bases: Team Aqua's 1 more to retreat but for Team Aqua Pokémon; Team Magma's 2 counters on a Basic Pokémon benched from the hand", () => {
    const s = setup(plain, target);
    stadium(s, aquaBase);
    expect(retreatCost(ash(s).active!, s.cards, [ash(s), misty(s)], s.stadium!.card)).toBe(2);
    expect(retreatCost(poke(spheal), s.cards, [ash(s), misty(s)], s.stadium!.card)).toBe(1);
    stadium(s, magmaBase);
    const benched = act(s, 'ash', { type: 'PLAY_BENCH', cardUid: hand(ash(s), spheal), slot: 0 });
    expect(ash(benched).bench[0]!.damage).toBe(20);
    expect(ash(act(s, 'ash', { type: 'PLAY_BENCH', cardUid: hand(ash(s), aron), slot: 0 })).bench[0]!.damage).toBe(0);
  });
});

describe('Special Energy', () => {
  it('Double Aqua Energy: 2 Water Energy only on a Team Aqua Pokémon, discarded at the end of the turn', () => {
    const s = setup(plain, plain);
    expect(applyAction(s, 'ash', { type: 'ATTACH_ENERGY', cardUid: hand(ash(s), doubleAqua), target: 'active' }).ok).toBe(false);
    const aqua = setup(walrein, plain);
    const attached = act(aqua, 'ash', { type: 'ATTACH_ENERGY', cardUid: hand(ash(aqua), doubleAqua), target: 'active' });
    expect(ash(attached).active!.energy).toHaveLength(1);
    const after = act(attached, 'ash', { type: 'END_TURN' });
    expect([ash(after).active!.energy, ash(after).discard.map((c) => c.defId)]).toEqual([[], ['dc1-33']]);
    // Moved to a Pokémon without Team Aqua in its name, it's discarded.
    const moved = setup(plain, plain, { bench: [magmaMightyena] });
    ash(moved).active!.energy = [card(doubleMagma)];
    const next = act(moved, 'ash', { type: 'ATTACH_ENERGY', cardUid: hand(ash(moved), { id: 'fighting' }), target: 0 });
    expect(ash(next).active!.energy).toEqual([]);
  });
});
