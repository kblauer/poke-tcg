import { describe, expect, it } from 'vitest';
import type { CardDef, EnergyType, PokemonCardDef } from '../cards.js';
import { applyAction, retreatCost, type GameState, type InPlayPokemon, type PlayerState } from '../index.js';
import { act, attack, C, duel, F, FI, flips, G, L, mon, P, settles, W } from './test-kit.js';

// XY (README: Generation 6): its attacks (its own and the XY wordings it's the first to use), Abilities and Trainers. The
// cards are set up here (not in test-kit's BY_NAME): `setup` puts them into a duel's library.
const D: EnergyType = 'darkness';
const M: EnergyType = 'metal';
const Y: EnergyType = 'fairy';
const ash = (s: GameState) => s.players.ash!;
const misty = (s: GameState) => s.players.misty!;

const LIB: Record<string, CardDef> = {};
const def = <T extends CardDef>(d: T) => ((LIB[d.id] = d), d);
const trainer = (id: string, name: string, extra: object = {}) => def({ id, kind: 'trainer', name, imageUrl: null, text: '', ...extra });
const power = (name: string) => ({ power: { name, text: '' } });

const weedle = def(mon('xy1-3', 'Weedle', G, 50, [['Leaf Munch', [G], 10]]));
const beedrill = def(mon('xy1-5', 'Beedrill', G, 120, [['Flash Needle', [G, G], 40]], { stage: 'stage2' }));
const chesnaught = def(mon('xy1-14', 'Chesnaught', G, 160, [], { stage: 'stage2', ...power('Spiky Shield') }));
const vivillon = def(mon('xy1-17', 'Vivillon', G, 130, [['Conversion Powder', [G], 0], ['Colorful Wind', [C, C, C], 30]], { stage: 'stage2' }));
const magcargo = def(mon('xy1-21', 'Magcargo', F, 110, [['Magma Mantle', [F, C], 30]], { stage: 'stage1' }));
const delphox = def(mon('xy1-26', 'Delphox', F, 140, [], { stage: 'stage2', ...power('Mystical Fire') }));
const greninja = def(mon('xy1-41', 'Greninja', W, 130, [], { stage: 'stage2', ...power('Water Shuriken') }));
const voltorb = def(mon('xy1-44', 'Voltorb', L, 50, [], power('Destiny Burst')));
const emolga = def(mon('xy1-46', 'Emolga-EX', L, 110, [['Energy Glide', [C], 0], ['Electron Crush', [L, C, C], 60]], { pokemonEX: true }));
const arbok = def(mon('xy1-48', 'Arbok', P, 90, [['Gastro Acid', [C], 20]], { stage: 'stage1' }));
const trevenant = def(mon('xy1-55', 'Trevenant', P, 110, [], { stage: 'stage1', ...power("Forest's Curse") }));
const gourgeist = def(mon('xy1-57', 'Gourgeist', P, 100, [['Eerie Voice', [P], 0], ['Spirit Scream', [P, P], 0]], { stage: 'stage1' }));
const diglett = def(mon('xy1-58', 'Diglett', FI, 50, [['Mine', [FI], 0]]));
const rhydon = def(mon('xy1-61', 'Rhydon', FI, 100, [['Mad Mountain', [FI, FI, FI, C], 0]], { stage: 'stage1' }));
const solrock = def(mon('xy1-64', 'Solrock', FI, 90, [['Cosmic Spin', [C], 10]]));
const conkeldurr = def(mon('xy1-67', 'Conkeldurr', FI, 140, [['Wake-Up Slap', [FI], 30]], { stage: 'stage2' }));
const inkay = def(mon('xy1-74', 'Inkay', D, 60, [], power('Upside-Down Evolution')));
const malamar = def(mon('xy1-76', 'Malamar', D, 100, [['Mental Trash', [D], 0]], { stage: 'stage1', evolvesFrom: 'Inkay' }));
const yveltal = def(mon('xy1-79', 'Yveltal-EX', D, 170, [['Evil Ball', [D, C], 20], ['Y Cyclone', [D, C, C], 90]], { pokemonEX: true }));
const skarmory = def(mon('xy1-80', 'Skarmory-EX', M, 170, [['Joust', [C, C], 30]], { pokemonEX: true }));
const aegislash = def(mon('xy1-85', 'Aegislash', M, 140, [], { stage: 'stage2', ...power('Stance Change') }));
const blade = def(mon('xy1-86', 'Aegislash', M, 140, [["King's Shield", [M, M, C, C], 50]], { stage: 'stage2', ...power('Stance Change') }));
const aromatisse = def(mon('xy1-93', 'Aromatisse', Y, 90, [], { stage: 'stage1', ...power('Fairy Transfer') }));
const slurpuff = def(mon('xy1-95', 'Slurpuff', Y, 90, [], { stage: 'stage1', ...power('Sweet Veil') }));
const xerneas = def(mon('xy1-96', 'Xerneas', Y, 130, [['Geomancy', [Y], 0]]));
const swellow = def(mon('xy1-103', 'Swellow', C, 90, [], { stage: 'stage1', ...power('Drive Off') }));
const bibarel = def(mon('xy1-107', 'Bibarel', C, 100, [['Hypno Headbutt', [C, C, C], 60]], { stage: 'stage1' }));
const furfrou = def(mon('xy1-114', 'Furfrou', C, 90, [], power('Fur Coat')));
const lunatone = def(mon('test-lunatone', 'Lunatone', P, 90, []));
const target = def(mon('test-target', 'Target', W, 200, []));
const leafy = def(mon('test-leafy', 'Leafy', G, 200, []));
const weak = def(mon('test-weak', 'Weak', W, 200, [], { weakness: { type: FI, multiplier: 2 } }));
const fairy = def({ id: 'test-fairy', kind: 'energy', name: 'Fairy Energy', imageUrl: null, energyType: Y });
const dark = def({ id: 'test-dark', kind: 'energy', name: 'Darkness Energy', imageUrl: null, energyType: D });
def({ id: 'xy1-130', kind: 'energy', name: 'Double Colorless Energy', imageUrl: null, energyType: C, amount: 2, basic: false });
const rainbow = def({ id: 'xy1-131', kind: 'energy', name: 'Rainbow Energy', imageUrl: null, energyType: C, anyType: true, basic: false });
const cassius = trainer('xy1-115', 'Cassius');
const evosoda = trainer('xy1-116', 'Evosoda');
const fairyGarden = trainer('xy1-117', 'Fairy Garden');
const hardCharm = trainer('xy1-119', 'Hard Charm');
const maxRevive = trainer('xy1-120', 'Max Revive');
const muscleBand = trainer('xy1-121', 'Muscle Band');
const redCard = trainer('xy1-124', 'Red Card');
const rollerSkates = trainer('xy1-125', 'Roller Skates');
const shadowCircle = trainer('xy1-126', 'Shadow Circle');
const superPotion = trainer('xy1-128', 'Super Potion');
const grunt = trainer('xy1-129', 'Team Flare Grunt');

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

describe('XY wordings (XY_TEMPLATES)', () => {
  it('Leaf Munch: 20 more to a Grass Pokémon; Cosmic Spin: 30 more with Lunatone on the Bench', () => {
    expect(misty(attack(setup(weedle, leafy, { energy: ['grass'] }), 0)).active!.damage).toBe(30);
    expect(misty(attack(setup(weedle, target, { energy: ['grass'] }), 0)).active!.damage).toBe(10);
    expect(misty(attack(setup(solrock, target, { energy: ['fire'], bench: [lunatone] }), 0)).active!.damage).toBe(40);
    expect(misty(attack(setup(solrock, target, { energy: ['fire'] }), 0)).active!.damage).toBe(10);
  });

  it('Colorful Wind: 30 more for each type of basic Energy attached', () => {
    const s = setup(vivillon, target, { energy: ['fire', 'water', 'grass', 'grass'] });
    expect(misty(attack(s, 1)).active!.damage).toBe(120);
  });

  it('Hydro Pump: 20 more for each Water Energy provided, Rainbow Energy too (the user\'s, 2026-12-13)', () => {
    const lapras = def(mon('xy1-35', 'Lapras', W, 110, [['Hydro Pump', [W], 10]]));
    expect(misty(attack(setup(lapras, target, { energy: ['water', 'xy1-131'] }), 0)).active!.damage).toBe(50);
  });

  it("\"Discard 2 Energy\" is an amount: Double Colorless Energy alone pays it (the user's, 2026-12-13)", () => {
    const pyroar = def(mon('xyp-XY26', 'Pyroar', F, 110, [['Royal Flare', [C, C, C], 120]], { stage: 'stage1' }));
    const s = setup(pyroar, target, { energy: ['xy1-130', 'fire'] });
    const [dce, fire] = ash(s).active!.energy.map((e) => e.uid);
    expect(ash(attack(s, 0, { energyUids: [dce!] })).active!.energy.map((e) => e.uid)).toEqual([fire]);
    expect(applyAction(s, 'ash', { type: 'ATTACK', attackIndex: 0, choices: { energyUids: [dce!, fire!] } }).ok).toBe(false);
  });

  it("Night Claw's tails: 2 Energy is an amount, so picking Double Colorless Energy ends the discard (the user's)", () => {
    const zoroark = def(mon('xy1-73', 'Zoroark', D, 100, [['Corner', [C], 30], ['Night Claw', [D, C, C], 100]], { stage: 'stage1' }));
    const s = flips(setup(zoroark, target, { energy: ['xy1-130', 'test-dark', 'fire'] }), false);
    const dce = ash(s).active!.energy[0]!.uid;
    const asked = attack(s, 1);
    expect(asked.pendingChoice).toMatchObject({ kind: 'discardAttached', count: 2, amount: true });
    const done = act(asked, 'ash', { type: 'RESOLVE_CHOICE', cardUid: dce });
    expect(done.pendingChoice).toBeUndefined();
    expect(ash(done).active!.energy.map((e) => e.defId)).toEqual(['test-dark', 'fire']);
  });

  it('Evil Ball: 20 more for each Energy on both Active Pokémon; Y Cyclone: an Energy to a Benched Pokémon', () => {
    const s = setup(yveltal, target, { energy: ['test-dark', 'fire', 'fire'], bench: [target] });
    misty(s).active!.energy.push({ uid: 'w', defId: 'water' });
    expect(misty(attack(s, 0)).active!.damage).toBe(100);
    const moved = attack(s, 1, { energyUids: [ash(s).active!.energy[1]!.uid], ownBenchSlot: 0 });
    expect(ash(moved).bench[0]!.energy).toHaveLength(1);
    expect(misty(moved).active!.damage).toBe(90);
  });

  it('Joust: every Pokémon Tool off the Defending Pokémon before the damage', () => {
    const s = setup(skarmory, target, { energy: ['fire', 'fire'] });
    tool(misty(s).active!, hardCharm);
    const after = attack(s, 0);
    expect(misty(after).active).toMatchObject({ damage: 30 });
    expect(misty(after).active!.attached ?? []).toHaveLength(0);
  });

  it('Electron Crush: an Energy card may be discarded for 30 more', () => {
    const s = setup(emolga, target, { energy: ['lightning', 'fire', 'fire'] });
    const fire = ash(s).active!.energy[1]!.uid;
    const after = attack(s, 1, { energyUids: [fire] });
    expect(misty(after).active!.damage).toBe(90);
    expect(ash(after).discard.some((c) => c.uid === fire)).toBe(true);
    expect(misty(attack(s, 1, { energyUids: [] })).active!.damage).toBe(60);
  });

  it('Energy Glide: a Lightning Energy card from the deck onto it, then it switches with a Benched Pokémon', () => {
    const s = setup(emolga, target, { energy: ['fire'], bench: [target] });
    ash(s).deck.unshift({ uid: 'l', defId: 'lightning' });
    const asked = attack(s, 0);
    expect(settles(asked).length).toBeGreaterThan(0);
    const found = asked.pendingChoice?.kind === 'pickFromDeck' ? act(asked, 'ash', { type: 'RESOLVE_CHOICE', cardUid: 'l' }) : asked;
    expect(found.pendingChoice).toMatchObject({ kind: 'switchIn', player: 'ash' });
    const after = act(found, 'ash', { type: 'RESOLVE_CHOICE', target: 0 });
    expect(ash(after).bench[0]).toMatchObject({ card: { defId: 'xy1-46' } });
    expect(ash(after).bench[0]!.energy.map((e) => e.uid)).toContain('l');
  });

  it('Geomancy: a Fairy Energy card from the deck onto each of 2 Benched Pokémon chosen', () => {
    const s = setup(xerneas, target, { energy: ['test-fairy'], bench: [target, target, target] });
    ash(s).deck.unshift(card(fairy), card(fairy));
    const asked = attack(s, 0, { ownBenchSlot: 0, ownTo: 2 });
    const ends = asked.pendingChoice ? settles(asked) : [asked];
    expect(ends.some((d) => ash(d).bench[0]!.energy.length === 1 && ash(d).bench[2]!.energy.length === 1 && !ash(d).bench[1]!.energy.length)).toBe(true);
  });

  it('Mine: the top card of the opponent\'s deck, then they may be made to shuffle', () => {
    const s = setup(diglett, target, { energy: ['fighting'] });
    const asked = attack(s, 0);
    expect(asked.pendingChoice).toMatchObject({ kind: 'lookOppDeck', count: 1, mayShuffle: 'look' });
    const ask = act(asked, 'ash', { type: 'RESOLVE_CHOICE' });
    expect(ask.pendingChoice).toMatchObject({ mayShuffle: 'ask' });
    expect((act(ask, 'ash', { type: 'RESOLVE_CHOICE', count: 0 }).log ?? []).some((l) => l.text.includes('shuffled their deck'))).toBe(true);
    expect(settles(asked).length).toBeGreaterThan(0);
  });
});

describe('attacks', () => {
  it('Flash Needle: 40 for each heads; 3 heads, nothing from attacks next turn', () => {
    const s = setup(beedrill, target, { energy: ['grass', 'grass'] });
    const all = attack(flips(s, true, true, true), 0);
    expect(misty(all).active!.damage).toBe(120);
    expect(ash(all).active!.effects?.preventAll).toBeDefined();
    expect(ash(attack(flips(s, true, false, true), 0)).active!.effects?.preventAll).toBeUndefined();
  });

  it('Conversion Powder: Asleep or Poisoned, as picked', () => {
    const s = setup(vivillon, target, { energy: ['grass'] });
    expect(misty(attack(s, 0, { condition: 'poisoned' })).active!.poison).toBeTruthy();
    expect(misty(attack(flips(s, false), 0, { condition: 'asleep' })).active!.condition).toBe('asleep');
  });

  it('Magma Mantle: may discard the top card; a Fire Energy card, 50 more', () => {
    const s = setup(magcargo, target, { energy: ['fire', 'fire'] });
    ash(s).deck.unshift({ uid: 'f', defId: 'fire' });
    const yes = attack(s, 0, { boost: true });
    expect(misty(yes).active!.damage).toBe(80);
    expect(ash(yes).discard.some((c) => c.uid === 'f')).toBe(true);
    expect(misty(attack(s, 0, { boost: false })).active!.damage).toBe(30);
  });

  it('Gastro Acid: the Defending Pokémon has no Abilities through the player\'s next turn', () => {
    const s = setup(arbok, delphox, { energy: ['fire'] });
    misty(s).hand = [];
    const after = attack(s, 0);
    expect(misty(after).active!.effects?.noAbilities).toBe(s.turn + 2);
    const tried = applyAction(after, 'misty', { type: 'USE_POWER', source: 'active', choices: {} });
    expect(tried.ok).toBe(false);
    expect(!tried.ok && tried.error).toContain('Gastro Acid');
  });

  it('Spirit Scream: damage counters on both Active Pokémon until each has 10 HP left', () => {
    const s = setup(gourgeist, target, { energy: ['psychic', 'psychic'] });
    ash(s).active!.damage = 20;
    const after = attack(s, 1);
    expect(misty(after).active!.damage).toBe(190);
    expect(ash(after).active!.damage).toBe(90);
  });

  it('Mad Mountain: 2 heads, the top card of the opponent\'s deck discarded for each damage counter on it', () => {
    const s = setup(rhydon, target, { energy: ['fighting', 'fighting', 'fighting', 'fire'] });
    ash(s).active!.damage = 30;
    expect(misty(attack(flips(s, true, true), 0)).discard).toHaveLength(3);
    expect(misty(attack(flips(s, true, false), 0)).discard).toHaveLength(0);
  });

  it('Wake-Up Slap: 60 more to a Pokémon with a Special Condition, then none', () => {
    const s = setup(conkeldurr, target, { energy: ['fighting'] });
    misty(s).active!.condition = 'confused';
    expect(misty(attack(s, 0)).active).toMatchObject({ damage: 90, condition: null });
  });

  it('Mental Trash: the opponent discards a card of their choice for each tails', () => {
    const s = setup(malamar, target, { energy: ['test-dark'] });
    misty(s).hand = [card(target), card(weedle), card(lunatone), card(leafy), card(weak)];
    const asked = attack(flips(s, false, false, true, false), 0);
    expect(asked.pendingChoice).toMatchObject({ player: 'misty', kind: 'discardFromHand', count: 3 });
    misty(s).hand = misty(s).hand.slice(0, 2);
    expect(misty(attack(flips(s, false, false, false, false), 0)).discard).toHaveLength(2);
  });

  it("King's Shield: no damage to it next turn, and not again next turn", () => {
    const s = setup(blade, target, { energy: ['fire', 'fire', 'fire', 'fire'] });
    s.cards = { ...s.cards, 'test-m': { id: 'test-m', kind: 'energy', name: 'Metal Energy', imageUrl: null, energyType: M } };
    ash(s).active!.energy = [0, 1, 2, 3].map((i) => ({ uid: `m${i}`, defId: 'test-m' }));
    const after = attack(s, 0);
    expect(misty(after).active!.damage).toBe(50);
    expect(ash(after).active!.effects).toMatchObject({ amnesia: { attack: "King's Shield", until: s.turn + 2 } });
    expect(ash(after).active!.effects?.preventDamage).toBeDefined();
  });

  it('Hypno Headbutt: may do 30 more, then Asleep', () => {
    const s = setup(bibarel, target, { energy: ['fire', 'fire', 'fire'] });
    const yes = attack(flips(s, false), 0, { boost: true });
    expect(misty(yes).active!.damage).toBe(90);
    expect(ash(yes).active!.condition).toBe('asleep');
    expect(ash(attack(s, 0, { boost: false })).active!.condition).toBeFalsy();
  });
});

describe('Abilities', () => {
  it('Spiky Shield: 3 damage counters on the Attacking Pokémon; Fur Coat: 20 less damage', () => {
    const s = setup(conkeldurr, chesnaught, { energy: ['fighting'] });
    expect(ash(attack(s, 0)).active!.damage).toBe(30);
    expect(misty(attack(setup(conkeldurr, furfrou, { energy: ['fighting'] }), 0)).active!.damage).toBe(10);
  });

  it('Destiny Burst: Knocked Out by an attack as the Active Pokémon, heads puts 5 damage counters on the attacker', () => {
    const s = setup(conkeldurr, voltorb, { energy: ['fighting'], oppBench: [target] });
    misty(s).active!.damage = 40;
    expect(ash(attack(flips(s, true), 0)).active!.damage).toBe(50);
    expect(ash(attack(flips(s, false), 0)).active!.damage).toBe(0);
  });

  it('Water Shuriken: a Water Energy card discarded from the hand, 3 damage counters on one of the opponent\'s Pokémon', () => {
    const s = setup(greninja, target, { oppBench: [target] });
    const water = hand(ash(s), { id: 'water' });
    const asked = use(s, 'active', { cardUid: water });
    expect(ash(asked).discard.some((c) => c.uid === water)).toBe(true);
    expect(misty(act(asked, 'ash', { type: 'RESOLVE_CHOICE', target: 0 })).bench[0]!.damage).toBe(30);
    expect(applyAction(act(asked, 'ash', { type: 'RESOLVE_CHOICE', target: 0 }), 'ash', { type: 'USE_POWER', source: 'active', choices: { cardUid: hand(ash(s), { id: 'water' }) } }).ok).toBe(false);
  });

  it("Forest's Curse: no Item cards for the opponent while Trevenant is Active", () => {
    const s = setup(weedle, trevenant);
    expect(applyAction(s, 'ash', { type: 'PLAY_TRAINER', cardUid: hand(ash(s), rollerSkates) }).ok).toBe(false);
    misty(s).active = poke(target);
    expect(applyAction(s, 'ash', { type: 'PLAY_TRAINER', cardUid: hand(ash(s), rollerSkates) }).ok).toBe(true);
  });

  it('Upside-Down Evolution: while Confused, Inkay evolves from the deck', () => {
    const s = setup(inkay, target);
    ash(s).deck.unshift({ uid: 'mal', defId: 'xy1-76' });
    expect(applyAction(s, 'ash', { type: 'USE_POWER', source: 'active', choices: {} }).ok).toBe(false);
    ash(s).active!.condition = 'confused';
    const asked = use(s, 'active');
    expect(asked.pendingChoice).toMatchObject({ kind: 'evolveFromDeck', names: ['Malamar'] });
    expect(ash(act(asked, 'ash', { type: 'RESOLVE_CHOICE', cardUid: 'mal' })).active!.card.uid).toBe('mal');
  });

  it('Stance Change: an Aegislash from the hand takes its place, with everything on it; once a turn', () => {
    const s = setup(aegislash, target, { energy: ['fire', 'fire'] });
    ash(s).active!.damage = 30;
    const other = hand(ash(s), blade);
    const after = use(s, 'active', { cardUid: other });
    expect(ash(after).active).toMatchObject({ card: { uid: other }, damage: 30 });
    expect(ash(after).active!.energy).toHaveLength(2);
    expect(ash(after).hand.some((c) => c.defId === 'xy1-85')).toBe(true);
    expect(applyAction(after, 'ash', { type: 'USE_POWER', source: 'active', choices: { cardUid: ash(after).hand.find((c) => c.defId === 'xy1-85')!.uid } }).ok).toBe(false);
  });

  it('Fairy Transfer: a Fairy Energy moved between the player\'s Pokémon, as often as they like', () => {
    const s = setup(aromatisse, target, { bench: [target] });
    ash(s).active!.energy = [{ uid: 'y1', defId: 'test-fairy' }, { uid: 'y2', defId: 'test-fairy' }];
    const once = use(s, 'active', { from: 'active', energyUid: 'y1', to: 0 });
    const twice = use(once, 'active', { from: 'active', energyUid: 'y2', to: 0 });
    expect(ash(twice).bench[0]!.energy.map((e) => e.uid)).toEqual(['y1', 'y2']);
  });

  it('Sweet Veil: the player\'s Pokémon with Fairy Energy attached can\'t be affected by Special Conditions', () => {
    const s = setup(target, vivillon, { bench: [slurpuff] });
    ash(s).active!.energy.push({ uid: 'y', defId: 'test-fairy' });
    misty(s).active!.energy.push({ uid: 'g', defId: 'grass' });
    s.currentPlayer = 'misty';
    expect(ash(attack(s, 0, { condition: 'asleep' }, 'misty')).active!.condition).toBeFalsy();
    ash(s).active!.energy = [];
    expect(ash(attack(flips(s, false), 0, { condition: 'asleep' }, 'misty')).active!.condition).toBe('asleep');
  });

  it('Drive Off: the opponent switches their Active Pokémon; Mystical Fire: draw until 6 cards', () => {
    const s = setup(swellow, target, { oppBench: [weedle] });
    expect(misty(use(s, 'active')).active!.card.defId).toBe('xy1-3');
    misty(s).bench[1] = poke(weedle);
    expect(use(s, 'active').pendingChoice).toMatchObject({ player: 'misty', kind: 'switchIn' });
    const d = setup(delphox, target);
    ash(d).hand = ash(d).hand.slice(0, 2);
    expect(ash(use(d, 'active')).hand).toHaveLength(6);
  });
});

describe('Trainers and Energy', () => {
  it('Cassius: one of the player\'s Pokémon and its cards shuffled into the deck; not the only one', () => {
    const s = setup(weedle, target, { bench: [target] });
    const deck = ash(s).deck.length;
    const after = play(s, hand(ash(s), cassius), { target: 0 });
    expect(ash(after).bench[0]).toBeNull();
    expect(ash(after).deck).toHaveLength(deck + 1);
    const alone = setup(weedle, target);
    expect(applyAction(alone, 'ash', { type: 'PLAY_TRAINER', cardUid: hand(ash(alone), cassius), choices: { target: 'active' } }).ok).toBe(false);
  });

  it('Evosoda: a card from the deck that evolves the Pokémon chosen; not on the first turn', () => {
    const s = setup(inkay, target);
    ash(s).deck.unshift({ uid: 'mal', defId: 'xy1-76' });
    const asked = play(s, hand(ash(s), evosoda), { target: 'active' });
    expect(asked.pendingChoice).toMatchObject({ kind: 'evolveFromDeck', target: 'active', names: ['Malamar'] });
    s.turn = 2;
    expect(applyAction(s, 'ash', { type: 'PLAY_TRAINER', cardUid: hand(ash(s), evosoda), choices: { target: 'active' } }).ok).toBe(false);
  });

  it('Fairy Garden: no Retreat Cost with Fairy Energy attached; Shadow Circle: no Weakness with Darkness Energy attached', () => {
    const s = setup(weedle, target);
    const garden = { uid: 'fg', defId: 'xy1-117' };
    expect(retreatCost(ash(s).active!, s.cards, [ash(s), misty(s)], garden)).toBe(1);
    ash(s).active!.energy.push({ uid: 'y', defId: 'test-fairy' });
    expect(retreatCost(ash(s).active!, s.cards, [ash(s), misty(s)], garden)).toBe(0);
    const c = setup(conkeldurr, weak, { energy: ['fighting'] });
    expect(misty(attack(c, 0)).active!.damage).toBe(60);
    c.stadium = { card: { uid: 'sc', defId: 'xy1-126' }, owner: 'misty' };
    misty(c).active!.energy.push({ uid: 'd', defId: 'test-dark' });
    expect(misty(attack(c, 0)).active!.damage).toBe(30);
  });

  it('Hard Charm: 20 less from the opponent\'s attacks; Muscle Band: 20 more to the Active Pokémon', () => {
    const s = setup(conkeldurr, target, { energy: ['fighting'] });
    tool(misty(s).active!, hardCharm);
    expect(misty(attack(s, 0)).active!.damage).toBe(10);
    const m = setup(conkeldurr, target, { energy: ['fighting'] });
    tool(ash(m).active!, muscleBand);
    expect(misty(attack(m, 0)).active!.damage).toBe(50);
  });

  it('Max Revive, Red Card, Roller Skates', () => {
    const s = setup(weedle, target);
    ash(s).discard.push({ uid: 'dead', defId: 'test-target' });
    expect(ash(play(s, hand(ash(s), maxRevive), { discardUids: ['dead'] })).deck[0]!.uid).toBe('dead');
    misty(s).hand = [card(target), card(target), card(target), card(target), card(target), card(target), card(target)];
    expect(misty(play(s, hand(ash(s), redCard))).hand).toHaveLength(4);
    const before = ash(s).hand.length;
    expect(ash(play(flips(s, true), hand(ash(s), rollerSkates))).hand).toHaveLength(before + 3);
  });

  it('Super Potion: 60 damage off, then an Energy card discarded; Team Flare Grunt: an Energy card off the opponent\'s Active Pokémon', () => {
    const s = setup(weedle, target, { energy: ['fire', 'water'] });
    ash(s).active!.damage = 80;
    const water = ash(s).active!.energy[1]!.uid;
    const after = play(s, hand(ash(s), superPotion), { target: 'active', energyUids: [water] });
    expect(ash(after).active).toMatchObject({ damage: 20, energy: [{ defId: 'fire' }] });
    misty(s).active!.energy.push({ uid: 'w', defId: 'water' });
    expect(misty(play(s, hand(ash(s), grunt), { oppEnergyUids: ['w'] })).active!.energy).toHaveLength(0);
  });

  it('Rainbow Energy: a damage counter on the Pokémon it\'s attached to from the hand', () => {
    const s = setup(weedle, target);
    expect(ash(act(s, 'ash', { type: 'ATTACH_ENERGY', cardUid: hand(ash(s), rainbow), target: 'active' })).active!.damage).toBe(10);
  });
});
