import { describe, expect, it } from 'vitest';
import { attackError, attackSituation } from '../attacks.js';
import { type CardDef, type EnergyType, type PokemonCardDef } from '../cards.js';
import { applyAction, cpuFor, retreatCost, runCpu, type GameState, type InPlayPokemon, type PlayerState } from '../index.js';
import { powerError } from '../powers.js';
import { baseUid } from '../status.js';
import { act, attack, C, duel, endTurn, F, FI, flips, G, L, mon, P, settles, W } from './test-kit.js';

// BREAKpoint (README: Generation 6): its attacks (its own and the XY wording it's the first to use), Abilities, Trainers
// and Special Energy. The cards are set up here (not in test-kit's BY_NAME): `setup` puts them into a duel's library.
const D: EnergyType = 'darkness';
const M: EnergyType = 'metal';
const ash = (s: GameState) => s.players.ash!;
const misty = (s: GameState) => s.players.misty!;

const LIB: Record<string, CardDef> = {};
const def = <T extends CardDef>(d: T) => ((LIB[d.id] = d), d);
const trainer = (id: string, name: string, extra: object = {}) => def({ id, kind: 'trainer', name, imageUrl: null, text: '', ...extra });
const power = (name: string) => ({ power: { name, text: '' } });

const kricketune = def(mon('xy9-6', 'Kricketune', G, 90, [['Screech', [C], 0], ['Slash', [C], 40]], { stage: 'stage1' }));
const lilligant = def(mon('xy9-8', 'Lilligant', G, 80, [['Boo-Hoo', [C], 20]], { stage: 'stage1' }));
const durant = def(mon('xy9-9', 'Durant', G, 70, [['Mountain Munch', [C], 10], ['Scrape Down', [C], 0]]));
const camerupt = def(mon('xy9-13', 'Camerupt', F, 130, [['Ram', [C], 30], ['Eruption', [C], 80]], { stage: 'stage1' }));
const slowbro = def(mon('xy9-20', 'Slowbro', W, 100, [['Careless Head', [C], 10], ['Walk-Off Homer', [C], 0]], { stage: 'stage1' }));
const shellder = def(mon('xy9-23', 'Shellder', W, 60, [['Clamp', [C], 30]]));
const gyarados = def(mon('xy9-26', 'Gyarados-EX', W, 180, [['Stormy Seas', [C], 0], ['Splash Burn', [C], 130]], { pokemonEX: true }));
const mGyarados = def(mon('xy9-27', 'M Gyarados-EX', W, 240, [['Blast Geyser', [C], 120]], { stage: 'mega', evolvesFrom: 'Gyarados-EX', pokemonEX: true }));
const palkia = def(mon('xy9-31', 'Palkia-EX', W, 180, [['Aqua Turbo', [C], 40]], { pokemonEX: true }));
const seismitoad = def(mon('xy9-35', 'Seismitoad', W, 150, [['Siphon Off', [C], 0]], { stage: 'stage2' }));
const greninja = def(mon('xy9-40', 'Greninja', W, 130, [['Shadow Stitching', [C], 40], ['Moonlight Slash', [C], 60]], { stage: 'stage2' }));
const sigilyph = def(mon('xy9-55', 'Sigilyph', P, 90, [['Reflective Shield', [C], 0]]));
const meowstic = def(mon('xy9-59', 'Meowstic', P, 90, [['Energy Present', [C], 0]], { stage: 'stage1' }));
const aegislash = def(mon('xy9-62', 'Aegislash', P, 140, [['Painful Sword', [C], 0]], { stage: 'stage2' }));
const sudowoodo = def(mon('xy9-67', 'Sudowoodo', FI, 90, [['Watch and Learn', [C], 0]]));
const gible = def(mon('xy9-68', 'Gible', FI, 60, [['Never Enough', [C], 0]]));
const garchomp = def(mon('xy9-70', 'Garchomp', FI, 130, [['Turbo Assault', [C], 60]], { stage: 'stage2' }));
const shiftry = def(mon('xy9-73', 'Shiftry', D, 140, [['Roll Up', [C], 0], ['Otherworldly Return', [C], 60]], { stage: 'stage2' }));
const pangoro = def(mon('xy9-75', 'Pangoro', D, 120, [['Parting Shot', [C], 10]], { stage: 'stage1' }));
const scizor = def(mon('xy9-76', 'Scizor-EX', M, 170, [['Steel Wing', [C], 20], ['Gale Thrust', [C], 50]], { pokemonEX: true }));
const mScizor = def(mon('xy9-77', 'M Scizor-EX', M, 220, [['Iron Crusher', [C], 120]], { stage: 'mega', evolvesFrom: 'Scizor-EX', pokemonEX: true }));
const ferrothorn = def(mon('xy9-80', 'Ferrothorn', M, 100, [['Metal Claw', [C], 40], ['Spike Lash', [C], 0]], { stage: 'stage1' }));
const clefable = def(mon('xy9-82', 'Clefable', 'fairy', 100, [['Moon Barrier', [C], 30]], { stage: 'stage1' }));
const togekiss = def(mon('xy9-83', 'Togekiss-EX', 'fairy', 170, [['Mighty Wind', [C], 20]], { pokemonEX: true }));
const rattata = def(mon('xy9-87', 'Rattata', C, 30, [['Dangerous Suspicion', [C], 0]]));
const raticate = def(mon('xy9-88', 'Raticate', C, 70, [['Dirty Shock', [C], 0]], { stage: 'stage1', ...power('Antibodies') }));
const raticateBreak = def(mon('xy9-89', 'Raticate BREAK', C, 110, [['Super Fang', [C], 0]], { stage: 'break', evolvesFrom: 'Raticate' }));
const stantler = def(mon('xy9-91', 'Stantler', C, 90, [['Big Charge', [C], 30]]));
const glameow = def(mon('xy9-93', 'Glameow', C, 60, [['Act Cute', [C], 0]]));
const meganium = def(mon('xy9-3', 'Meganium', G, 150, [['Plain Hit', [C], 50]], { stage: 'stage2', ...power('Overgrow') }));
const psyduck = def(mon('xy9-16', 'Psyduck', W, 60, [['Stampede', [C, C], 20]]));
const golduck = def(mon('xy9-17', 'Golduck', W, 100, [['Derail', [W], 20], ['Hydro Splash', [W, C, C], 70]], { stage: 'stage1', evolvesFrom: 'Psyduck' }));
const golduckBreak = def(mon('xy9-18', 'Golduck BREAK', W, 140, [], { stage: 'break', evolvesFrom: 'Golduck', ...power('Hyper Transfer') }));
const slowking = def(mon('xy9-21', 'Slowking', W, 100, [], { stage: 'stage1', ...power('Royal Flash') }));
const suicune = def(mon('xy9-30', 'Suicune', W, 120, [], power('Wind Charm')));
const manaphy = def(mon('xy9-32', 'Manaphy-EX', W, 120, [], { pokemonEX: true, retreatCost: 2, ...power('Aqua Tube') }));
const greninjaBreak = def(mon('xy9-41', 'Greninja BREAK', W, 170, [], { stage: 'break', evolvesFrom: 'Greninja', ...power('Giant Water Shuriken') }));
const zebstrika = def(mon('xy9-49', 'Zebstrika', L, 100, [['Crashing Bolt', [C], 50]], { stage: 'stage1', ...power('Zap Zone') }));
const hypno = def(mon('xy9-51', 'Hypno', P, 90, [], { stage: 'stage1', ...power('Goodnight, Babies') }));
const trevenant = def(mon('xy9-65', 'Trevenant', P, 110, [], { stage: 'stage1', ...power('Nervous Seed') }));
const hoOh = def(mon('xy9-92', 'Ho-Oh-EX', C, 180, [], { pokemonEX: true, ...power('Purifying Fire') }));
const plain = def(mon('test-plain', 'Plain', C, 300, [['Plain Hit', [C], 50]]));
const evolved = def(mon('test-evolved', 'Evolved', C, 300, [['Plain Hit', [C], 50]], { stage: 'stage1', evolvesFrom: 'Plain' }));
const dark = def(mon('test-dark', 'Darkmon', D, 300, [['Dark Hit', [C], 50]]));
const metal = def(mon('test-metal', 'Metalmon', M, 300, [['Metal Hit', [C], 50]]));
const dragon = def(mon('test-dragon', 'Dragonmon', 'dragon', 300, [['Dragon Hit', [C], 50], ['Dragon Clamp', [C], 0]]));
const fightRes = def(mon('test-fightres', 'Rockmon', C, 300, [], { resistance: { type: FI, amount: 20 } }));
const heavy = def(mon('test-heavy', 'Heavy', C, 300, [], { retreatCost: 3 }));
const light = def(mon('test-light', 'Light', C, 300, [], { retreatCost: 0 }));
for (const t of [D, M, 'fairy'] as const) def({ id: t, kind: 'energy', name: `${t[0]!.toUpperCase()}${t.slice(1)} Energy`, imageUrl: null, energyType: t });
def({ id: 'test-special', kind: 'energy', name: 'Double Colorless Energy', imageUrl: null, energyType: C, amount: 2, basic: false });
const splash = def({ id: 'xy9-113', kind: 'energy', name: 'Splash Energy', imageUrl: null, energyType: W, basic: false });
const party = trainer('xy9-96', 'All-Night Party');
const balloon = trainer('xy9-97', 'Bursting Balloon');
const delinquent = trainer('xy9-98', 'Delinquent');
const belt = trainer('xy9-99', 'Fighting Fury Belt');
const elixir = trainer('xy9-102', 'Max Elixir');
const mistyD = trainer('xy9-104', "Misty's Determination");
const thirdEye = trainer('xy9-108', "Psychic's Third Eye");
const puzzle = trainer('xy9-109', 'Puzzle of Time');
const valley = trainer('xy9-110', 'Reverse Valley');
const hardCharm = trainer('xy1-119', 'Hard Charm');
const stadiumCard = trainer('xy7-73', 'Faded Town');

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
const play = (s: GameState, cardUid: string, choices = {}, player = 'ash') => act(s, player, { type: 'PLAY_TRAINER', cardUid, choices });
const use = (s: GameState, source: 'active' | number, choices = {}) => act(s, 'ash', { type: 'USE_POWER', source, choices });
const answer = (s: GameState, a: object, player = 'ash') => act(s, player, { type: 'RESOLVE_CHOICE', ...a });
const error = (res: ReturnType<typeof applyAction>) => (res.ok ? '' : res.error);
const powerSit = (s: GameState, source: 'active' | number) => ({ me: ash(s), opp: misty(s), counts: { deck: ash(s).deck.length, prizes: 6, oppDeck: misty(s).deck.length, oppHand: misty(s).hand.length, oppPrizes: 6 }, source, cards: s.cards, turn: s.turn, stadium: s.stadium?.card ?? null });

describe('XY wordings (XY_TEMPLATES)', () => {
  it('Stormy Seas: a Water Energy card from the deck onto it for each heads', () => {
    const s = flips(setup(gyarados, plain, { energy: ['water'] }), true, true, false);
    ash(s).deck.unshift(card({ id: 'water' }), card({ id: 'water' }), card({ id: 'water' }));
    let after = attack(s, 0);
    for (let i = 0; i < 2 && after.pendingChoice; i++) after = answer(after, { cardUid: ash(after).deck.find((c) => c.defId === 'water')!.uid });
    expect(ash(after).active!.energy.length).toBe(3);
  });
});

describe('attacks', () => {
  it('Screech: 60 more to the Defending Pokémon during the attacker\'s next turn only', () => {
    const s = setup(kricketune, plain, { energy: ['grass'] });
    let after = attack(s, 0);
    after = endTurn(after, 'misty');
    expect(misty(attack(after, 1)).active!.damage).toBe(100);
  });

  it('Boo-Hoo: an Energy card attached from the hand next turn makes the Defending Pokémon Asleep', () => {
    const after = attack(setup(lilligant, plain, { energy: ['grass'] }), 0);
    const uid = hand(misty(after), { id: 'water' });
    expect(misty(act(after, 'misty', { type: 'ATTACH_ENERGY', cardUid: uid, target: 'active' })).active!.condition).toBe('asleep');
  });

  it('Scrape Down: only with damage counters on Durant', () => {
    const s = setup(durant, plain, { energy: ['grass'] });
    const deck = misty(s).deck.length;
    expect(misty(attack(s, 1)).deck.length).toBe(deck - 1);
    ash(s).active!.damage = 10;
    expect(misty(attack(s, 1)).deck.length).toBe(deck - 5);
  });

  it('Eruption: 60 more for each Energy card discarded from the top of both decks', () => {
    const s = setup(camerupt, plain, { energy: ['fire'] });
    ash(s).deck.unshift(card({ id: 'fire' }));
    misty(s).deck.unshift(card({ id: 'water' }));
    expect(misty(attack(s, 1)).active!.damage).toBe(200);
  });

  it('Walk-Off Homer: the player wins with only 1 Prize card left', () => {
    const s = setup(slowbro, plain, { energy: ['water'] });
    expect(attack(s, 1).winner).toBeNull();
    ash(s).prizes = ash(s).prizes.slice(0, 1);
    const after = attack(s, 1);
    expect([after.phase, after.winner]).toEqual(['finished', 'ash']);
  });

  it('Clamp: heads, Paralyzed; tails, nothing', () => {
    const heads = attack(flips(setup(shellder, plain, { energy: ['water'] }), true), 0);
    expect([misty(heads).active!.damage, misty(heads).active!.condition]).toEqual([30, 'paralyzed']);
    expect(misty(attack(flips(setup(shellder, plain, { energy: ['water'] }), false), 0)).active!.damage).toBe(0);
  });

  it('Blast Geyser: 20 more for each Water Energy, the top 2 cards of the deck discarded, if the player likes', () => {
    const s = setup(mGyarados, plain, { energy: ['water', 'water', 'fire'] });
    const deck = ash(s).deck.length;
    expect(misty(attack(s, 0, { boost: false })).active!.damage).toBe(120);
    const after = attack(s, 0, { boost: true });
    expect([misty(after).active!.damage, ash(after).deck.length]).toEqual([160, deck - 2]);
  });

  it('Aqua Turbo: 2 Water Energy cards from the deck onto a Benched Pokémon', () => {
    const s = setup(palkia, plain, { energy: ['water'], bench: [palkia] });
    ash(s).deck.unshift(card({ id: 'water' }), card(splash));
    let after = attack(s, 0, { ownBenchSlot: 0 });
    for (let i = 0; i < 2 && after.pendingChoice; i++) after = answer(after, { cardUid: ash(after).deck.find((c) => c.defId === 'water' || c.defId === 'xy9-113')!.uid });
    expect(ash(after).bench[0]!.energy.length).toBe(2);
    expect(settles(attack(s, 0, { ownBenchSlot: 0 })).length).toBeGreaterThan(0);
  });

  it('Siphon Off: 3 Energy cards from the discard pile onto Seismitoad', () => {
    const s = setup(seismitoad, plain, { energy: ['water'] });
    ash(s).discard.push(card({ id: 'water' }), card({ id: 'fire' }), card({ id: 'test-special' }), card({ id: 'water' }));
    const picked = ash(s).discard.slice(0, 3).map((c) => c.uid);
    expect(ash(attack(s, 0, { discardUids: picked })).active!.energy.length).toBe(4);
  });

  it('Shadow Stitching: the opponent\'s Pokémon have no Abilities until the end of their next turn', () => {
    const s = setup(greninja, manaphy, { energy: ['water'] });
    misty(s).active!.energy = [card({ id: 'water' })];
    const cost = (g: GameState) => retreatCost(misty(g).active!, g.cards, [misty(g), ash(g)]);
    expect(cost(s)).toBe(0);
    const after = attack(s, 0);
    expect(cost(after)).toBe(2);
    expect(cost(endTurn(endTurn(after, 'misty'), 'ash'))).toBe(0);
  });

  it('Moonlight Slash: a Water Energy back to the hand for 20 more', () => {
    const s = setup(greninja, plain, { energy: ['water', 'fire'] });
    const water = ash(s).active!.energy[0]!.uid;
    const after = attack(s, 1, { energyUids: [water] });
    expect([misty(after).active!.damage, ash(after).hand.some((c) => c.uid === water)]).toEqual([80, true]);
  });

  it('Crashing Bolt: 60 more against Fighting Resistance', () => {
    expect(misty(attack(setup(zebstrika, fightRes, { energy: ['lightning'] }), 0)).active!.damage).toBe(110);
  });

  it('Reflective Shield: 5 damage counters on the Pokémon that damages it next turn', () => {
    const after = attack(setup(sigilyph, plain, { energy: ['psychic'] }), 0);
    misty(after).active!.energy = [card({ id: 'water' })];
    expect(misty(attack(after, 0, undefined, 'misty')).active!.damage).toBe(50);
  });

  it('Energy Present and Mighty Wind: Energy cards from the hand onto a Benched Pokémon', () => {
    const s = setup(meowstic, plain, { energy: ['psychic'], bench: [plain] });
    ash(s).hand = [];
    const a = hand(ash(s), { id: 'water' });
    const b = hand(ash(s), { id: 'fire' });
    let after = attack(s, 0, { ownBenchSlot: 0 });
    after = answer(after, { cardUid: a });
    after = answer(after, { cardUid: b });
    expect(ash(after).bench[0]!.energy.length).toBe(2);
    expect(settles(attack(s, 0, { ownBenchSlot: 0 })).length).toBeGreaterThan(0);
    const t = setup(togekiss, plain, { energy: ['fairy'], bench: [plain] });
    hand(ash(t), { id: 'water' });
    expect(misty(attack(t, 0, { ownBenchSlot: -1 })).active!.damage).toBe(20);
    expect(settles(attack(t, 0, { ownBenchSlot: 0 })).length).toBeGreaterThan(0);
  });

  it('Painful Sword: the damage counters on each of the opponent\'s Pokémon doubled', () => {
    const s = setup(aegislash, plain, { energy: ['psychic'], oppBench: [plain, plain] });
    misty(s).active!.damage = 30;
    misty(s).bench[1]!.damage = 50;
    const after = attack(s, 0);
    expect([misty(after).active!.damage, misty(after).bench[0]!.damage, misty(after).bench[1]!.damage]).toEqual([60, 0, 100]);
  });

  it('Watch and Learn: the attack the opponent\'s Pokémon used last turn', () => {
    const s = setup(sudowoodo, plain, { energy: ['fighting'] });
    expect(misty(attack(s, 0)).active!.damage).toBe(0);
    misty(s).attackedWith = { attack: dragon.attacks[0]!, source: dragon.id, turn: s.turn - 1 };
    expect(misty(attack(s, 0)).active!.damage).toBe(50);
    // Recorded by the opponent's attack, wherever that Pokémon is now.
    const t = setup(plain, sudowoodo, { energy: ['fighting'] });
    const after = attack(t, 0);
    misty(after).active!.energy = [card({ id: 'fighting' })];
    expect(ash(attack(after, 0, undefined, 'misty')).active!.damage).toBe(50);
  });

  it('Never Enough: a card discarded, 2 drawn', () => {
    const s = setup(gible, plain, { energy: ['fighting'] });
    ash(s).hand = [];
    const uid = hand(ash(s), { id: 'water' });
    hand(ash(s), { id: 'fire' });
    const after = answer(attack(s, 0), { cardUid: uid });
    expect([ash(after).hand.length, ash(after).discard.some((c) => c.uid === uid)]).toEqual([3, true]);
  });

  it('Turbo Assault: an Energy card from the discard pile onto any of the player\'s Pokémon', () => {
    const s = setup(garchomp, plain, { energy: ['fighting'], bench: [plain] });
    ash(s).discard.push(card({ id: 'water' }));
    const after = attack(s, 0, { discardUids: [ash(s).discard.at(-1)!.uid], ownTarget: 0 });
    expect([misty(after).active!.damage, ash(after).bench[0]!.energy.length]).toEqual([60, 1]);
  });

  it('Roll Up: a card of the opponent\'s hand discarded for each heads, the attacker\'s pick', () => {
    const s = flips(setup(shiftry, plain, { energy: ['darkness'] }), true, false, true);
    misty(s).hand = [card({ id: 'water' }), card({ id: 'fire' }), card({ id: 'grass' })];
    let after = attack(s, 0);
    after = answer(after, { cardUid: misty(after).hand[0]!.uid });
    after = answer(after, { cardUid: misty(after).hand[0]!.uid });
    // 1 left, and the card misty draws as her turn begins.
    expect(misty(after).hand.length).toBe(2);
    expect(settles(attack(s, 0)).length).toBeGreaterThan(0);
  });

  it('Otherworldly Return: a Trainer card from the discard pile into the hand', () => {
    const s = setup(shiftry, plain, { energy: ['darkness'] });
    ash(s).discard.push(card(puzzle));
    const uid = ash(s).discard.at(-1)!.uid;
    expect(ash(attack(s, 1, { discardUids: [uid] })).hand.some((c) => c.uid === uid)).toBe(true);
  });

  it('Parting Shot: Pangoro switches out, the Defending Pokémon does 60 less next turn', () => {
    const s = setup(pangoro, plain, { energy: ['darkness'], bench: [plain] });
    const after = attack(s, 0, { ownBenchSlot: 0 });
    expect(ash(after).active!.card.defId).toBe('test-plain');
    misty(after).active!.energy = [card({ id: 'water' })];
    expect(ash(attack(after, 0, undefined, 'misty')).active!.damage).toBe(0);
  });

  it('Gale Thrust: 60 more if Scizor-EX came in from the Bench this turn', () => {
    const s = setup(scizor, plain, { energy: ['metal'] });
    expect(misty(attack(s, 1)).active!.damage).toBe(50);
    ash(s).turnStartActive = 'someone-else';
    expect(misty(attack(s, 1)).active!.damage).toBe(110);
  });

  it('Iron Crusher: a Special Energy on the Defending Pokémon, or the Stadium, discarded if the player likes', () => {
    const s = setup(mScizor, plain, { energy: ['metal'] });
    misty(s).active!.energy = [card({ id: 'test-special' })];
    s.stadium = { card: card(stadiumCard), owner: 'misty' };
    expect(misty(attack(s, 0, { amount: 1 })).active!.energy.length).toBe(0);
    expect(attack(s, 0, { amount: 2 }).stadium).toBeNull();
    const kept = attack(s, 0, { amount: 0 });
    expect([misty(kept).active!.energy.length, !!kept.stadium]).toEqual([1, true]);
  });

  it('Spike Lash: 10 for each Colorless in each Retreat Cost', () => {
    const after = attack(setup(ferrothorn, heavy, { energy: ['metal'], oppBench: [plain, light] }), 1);
    expect([misty(after).active!.damage, misty(after).bench[0]!.damage, misty(after).bench[1]!.damage]).toEqual([30, 10, 0]);
  });

  it('Moon Barrier: nothing from Dragon Pokémon next turn', () => {
    const s = setup(clefable, dragon, { energy: ['fairy'] });
    misty(s).active!.energy = [card({ id: 'test-special' })];
    const after = attack(s, 0);
    expect(ash(attack(after, 0, undefined, 'misty')).active!.damage).toBe(0);
  });

  it('Dangerous Suspicion: a card drawn, then Rattata switches', () => {
    const s = setup(rattata, plain, { energy: ['water'], bench: [plain] });
    const handSize = ash(s).hand.length;
    const after = attack(s, 0, { ownBenchSlot: 0 });
    expect([ash(after).hand.length, ash(after).active!.card.defId]).toEqual([handSize + 1, 'test-plain']);
  });

  it('Dirty Shock: Poisoned, every Pokémon Tool discarded', () => {
    const s = setup(raticate, plain, { energy: ['water'] });
    tool(misty(s).active!, hardCharm);
    const after = attack(s, 0);
    expect([misty(after).active!.poison, misty(after).active!.attached?.length ?? 0]).toEqual([10, 0]);
  });

  it('Super Fang: damage counters until 10 HP is left', () => {
    const s = setup(raticateBreak, plain, { energy: ['water'] });
    misty(s).active!.damage = 15 * 10;
    expect(misty(attack(s, 0)).active!.damage).toBe(290);
  });

  it('Big Charge: 50 more with a Mega Evolution Pokémon on the Bench', () => {
    expect(misty(attack(setup(stantler, plain, { energy: ['water'], bench: [mScizor] }), 0)).active!.damage).toBe(80);
  });

  it('Act Cute: the opponent puts a card from their hand on the bottom of their deck', () => {
    const s = setup(glameow, plain, { energy: ['water'] });
    misty(s).hand = [card({ id: 'water' }), card({ id: 'fire' })];
    let after = attack(s, 0);
    expect(after.pendingChoice?.player).toBe('misty');
    const uid = misty(after).hand[1]!.uid;
    after = answer(after, { cardUid: uid }, 'misty');
    expect(misty(after).deck.at(-1)!.uid).toBe(uid);
    expect(settles(attack(s, 0)).length).toBeGreaterThan(0);
  });
});

describe('Abilities', () => {
  it('Overgrow: 70 more with 50 HP or less left', () => {
    const s = setup(meganium, plain, { energy: ['grass'] });
    expect(misty(attack(s, 0)).active!.damage).toBe(50);
    ash(s).active!.damage = 100;
    expect(misty(attack(s, 0)).active!.damage).toBe(120);
  });

  it('Hyper Transfer: a basic Energy moved between the player\'s Pokémon', () => {
    const s = setup(plain, plain, { energy: ['water', 'test-special'], bench: [golduckBreak] });
    const water = ash(s).active!.energy[0]!.uid;
    const after = use(s, 0, { from: 'active', energyUid: water, to: 0 });
    expect(ash(after).bench[0]!.energy.map((e) => e.uid)).toEqual([water]);
    expect(error(applyAction(s, 'ash', { type: 'USE_POWER', source: 0, choices: { from: 'active', energyUid: ash(s).active!.energy[1]!.uid, to: 0 } }))).toBeTruthy();
  });

  // Found by self-play (issue #300, step 4): the CPU's score read a BREAK's own attacks only (none), so it moved the Energy
  // to the Active Golduck BREAK to attack with Golduck's, then back to the Bench, for ever.
  it("Hyper Transfer: the gym leader CPU moves Energy to its Active Golduck BREAK for Golduck's attack, then attacks", () => {
    const s = setup(golduckBreak, plain, { bench: [psyduck] });
    ash(s).active!.evolvedFrom = [card(psyduck), card(golduck)];
    ash(s).bench[0]!.energy = [card({ id: 'water' })];
    ash(s).hand = [];
    const { actions } = runCpu(s, 'ash', cpuFor('gymLeader'));
    expect(actions.map((a) => a.type)).toEqual(['USE_POWER', 'ATTACK']);
  });

  it('Royal Flash: heads moves an Energy from the opponent\'s Active Pokémon to their Bench', () => {
    const s = flips(setup(plain, plain, { bench: [slowking], oppBench: [plain] }), true);
    misty(s).active!.energy = [card({ id: 'water' })];
    const after = use(s, 0, { energyUid: misty(s).active!.energy[0]!.uid, oppTo: 0 });
    expect([misty(after).active!.energy.length, misty(after).bench[0]!.energy.length]).toEqual([0, 1]);
  });

  it('Wind Charm: nothing but damage from the opponent\'s attacks while Suicune is Active', () => {
    const after = attack(flips(setup(shellder, suicune, { energy: ['water'] }), true), 0);
    expect([misty(after).active!.damage, misty(after).active!.condition ?? null]).toEqual([30, null]);
  });

  it('Aqua Tube: no Retreat Cost with Water Energy attached', () => {
    const s = setup(heavy, plain, { energy: ['water'], bench: [manaphy] });
    expect(retreatCost(ash(s).active!, s.cards, [ash(s), misty(s)])).toBe(0);
  });

  it('Giant Water Shuriken: a Water Energy card discarded, 6 damage counters on one of the opponent\'s Pokémon', () => {
    const s = setup(greninjaBreak, plain, { oppBench: [plain] });
    const uid = hand(ash(s), { id: 'water' });
    let after = use(s, 'active', { cardUid: uid });
    after = answer(after, { target: 0 });
    expect(misty(after).bench[0]!.damage).toBe(60);
    const benched = setup(plain, plain, { bench: [greninjaBreak] });
    hand(ash(benched), { id: 'water' });
    expect(powerError(powerSit(benched, 0))).toBeTruthy();
  });

  it('Zap Zone: a Lightning Pokémon\'s damage isn\'t changed by effects on the Defending Pokémon', () => {
    const s = setup(zebstrika, plain, { energy: ['lightning'] });
    tool(misty(s).active!, hardCharm);
    expect(misty(attack(s, 0)).active!.damage).toBe(50);
    const without = setup(dark, plain, { energy: ['water'], bench: [zebstrika] });
    tool(misty(without).active!, hardCharm);
    expect(misty(attack(without, 0)).active!.damage).toBe(30);
  });

  it('Goodnight, Babies: both Active Pokémon Asleep', () => {
    const after = use(setup(plain, plain, { bench: [hypno] }), 0);
    expect([ash(after).active!.condition, misty(after).active!.condition]).toEqual(['asleep', 'asleep']);
  });

  it('Nervous Seed: the opponent\'s Basic Pokémon\'s attacks cost 1 Colorless more', () => {
    const s = setup(plain, trevenant, { energy: ['water'] });
    expect(attackError(attackSituation(s, ash(s), misty(s)), 0)).toBeTruthy();
    const evo = setup(evolved, trevenant, { energy: ['water'] });
    expect(attackError(attackSituation(evo, ash(evo), misty(evo)), 0)).toBeNull();
  });

  it('Antibodies: its Special Conditions are removed and none stick', () => {
    const s = setup(shellder, raticate, { energy: ['water'] });
    const after = attack(flips(s, true), 0);
    expect(misty(after).active!.condition ?? null).toBeNull();
  });

  it('Purifying Fire: 50 healed with a basic Fire Energy attached', () => {
    const s = setup(hoOh, plain, { energy: ['fire'] });
    ash(s).active!.damage = 70;
    expect(ash(use(s, 'active')).active!.damage).toBe(20);
    const none = setup(hoOh, plain, { energy: ['water'] });
    none.players.ash!.active!.damage = 70;
    expect(powerError(powerSit(none, 'active'))).toBeTruthy();
  });
});

describe('Trainers and Special Energy', () => {
  it('All-Night Party: the Asleep Active Pokémon wakes up and heals 30', () => {
    const s = setup(plain, plain);
    s.stadium = { card: card(party), owner: 'misty' };
    expect(error(applyAction(s, 'ash', { type: 'USE_STADIUM' }))).toBeTruthy();
    ash(s).active!.condition = null;
    Object.assign(ash(s).active!, { condition: 'asleep', damage: 50 });
    const after = act(s, 'ash', { type: 'USE_STADIUM' });
    expect([ash(after).active!.condition, ash(after).active!.damage]).toEqual([null, 20]);
  });

  it('Bursting Balloon: 6 damage counters on the attacker; gone at the end of the opponent\'s turn', () => {
    const s = setup(plain, plain, { energy: ['water'] });
    tool(misty(s).active!, balloon);
    expect(ash(attack(s, 0)).active!.damage).toBe(60);
    const t = setup(plain, plain);
    tool(ash(t).active!, balloon);
    const after = endTurn(endTurn(t, 'ash'), 'misty');
    expect(ash(after).active!.attached?.length ?? 0).toBe(0);
  });

  it('Delinquent: the Stadium discarded, then the opponent discards 3 cards', () => {
    const s = setup(plain, plain);
    expect(error(applyAction(s, 'ash', { type: 'PLAY_TRAINER', cardUid: hand(ash(s), delinquent), choices: {} }))).toBeTruthy();
    s.stadium = { card: card(stadiumCard), owner: 'misty' };
    misty(s).hand = [card({ id: 'water' }), card({ id: 'fire' }), card({ id: 'grass' }), card({ id: 'water' })];
    let after = play(s, hand(ash(s), delinquent));
    expect([after.stadium, after.pendingChoice?.player]).toEqual([null, 'misty']);
    for (let i = 0; i < 3; i++) after = answer(after, { cardUid: misty(after).hand[0]!.uid }, 'misty');
    expect(misty(after).hand.length).toBe(1);
    expect(settles(play(s, hand(ash(s), delinquent))).length).toBeGreaterThan(0);
  });

  it('Fighting Fury Belt: 40 more HP and 10 more damage for a Basic Pokémon', () => {
    const s = setup(plain, plain, { energy: ['water'] });
    tool(ash(s).active!, belt);
    const after = attack(s, 0);
    expect(misty(after).active!.damage).toBe(60);
    ash(after).active!.damage = 320;
    expect(ash(endTurn(after, 'misty')).active).toBeTruthy();
  });

  it('Max Elixir: a basic Energy card from the top 6 onto a Benched Basic Pokémon', () => {
    const s = setup(plain, plain, { bench: [plain, evolved] });
    ash(s).deck.unshift(card({ id: 'fire' }), card({ id: 'water' }));
    let after = play(s, hand(ash(s), elixir), { target: 0 });
    after = answer(after, { cardUid: ash(after).deck.find((c) => c.defId === 'water')!.uid });
    expect([ash(after).bench[0]!.energy.map((e) => e.defId), after.pendingChoice ?? null]).toEqual([['water'], null]);
    expect(error(applyAction(s, 'ash', { type: 'PLAY_TRAINER', cardUid: hand(ash(s), elixir), choices: { target: 1 } }))).toBeTruthy();
    expect(settles(play(s, hand(ash(s), elixir), { target: 0 })).length).toBeGreaterThan(0);
  });

  it('Misty\'s Determination: a card discarded, then 1 of the top 8 into the hand', () => {
    const s = setup(plain, plain);
    ash(s).hand = [];
    const other = hand(ash(s), { id: 'water' });
    ash(s).deck = [card({ id: 'water' }), card({ id: 'fire' }), card({ id: 'grass' }), card({ id: 'psychic' }), card(plain)];
    const top = ash(s).deck[3]!.uid;
    let after = play(s, hand(ash(s), mistyD), { handUids: [other] });
    after = answer(after, { cardUid: top });
    expect([ash(after).hand.map((c) => c.uid), ash(after).discard.some((c) => c.uid === other)]).toEqual([[top], true]);
    expect(settles(play(s, hand(ash(s), mistyD), { handUids: [other] })).length).toBeGreaterThan(0);
  });

  it('Psychic\'s Third Eye: the opponent\'s hand seen, then cards discarded and as many drawn', () => {
    const s = setup(plain, plain);
    ash(s).hand = [];
    const a = hand(ash(s), { id: 'water' });
    const after = play(s, hand(ash(s), thirdEye));
    expect(settles(after).length).toBeGreaterThan(0);
    expect(ash(after).hand.map((c) => c.uid)).toEqual([a]);
  });

  it('Puzzle of Time: 1 rearranges the top 3; 2 take 2 cards from the discard pile, not themselves', () => {
    const s = setup(plain, plain);
    ash(s).hand = [];
    const first = hand(ash(s), puzzle);
    expect(play(s, first).pendingChoice?.kind).toBe('arrangeTop');
    const second = hand(ash(s), puzzle);
    ash(s).discard = [card({ id: 'water' }), card(puzzle)];
    let after = play(s, first, { pick: 1 });
    expect(after.pendingChoice?.kind).toBe('discardToHand');
    const old = ash(s).discard[1]!.uid;
    expect(error(applyAction(after, 'ash', { type: 'RESOLVE_CHOICE', cardUid: second }))).toBeTruthy();
    after = answer(after, { cardUid: old });
    after = answer(after, { cardUid: ash(after).discard.find((c) => c.defId === 'water')!.uid });
    expect(ash(after).hand.map((c) => c.defId).sort()).toEqual(['water', 'xy9-109']);
    expect(settles(play(s, first, { pick: 1 })).length).toBeGreaterThan(0);
    expect(settles(play(s, first, { pick: 0 })).length).toBeGreaterThan(0);
  });

  it('Reverse Valley: the faced player\'s Darkness Pokémon do 10 more, their Metal Pokémon take 10 less', () => {
    const s = setup(dark, metal, { energy: ['water'] });
    const mine = play(s, hand(ash(s), valley), { pick: 1 });
    expect(misty(attack(mine, 0)).active!.damage).toBe(60);
    const theirs = play(s, hand(ash(s), valley), { pick: 0 });
    expect(misty(attack(theirs, 0)).active!.damage).toBe(40);
  });

  it('Splash Energy: its Water Pokémon Knocked Out by the opponent\'s attack goes into the hand', () => {
    const s = setup(plain, mon('xy9-test-water', 'Watermon', W, 30, []) as PokemonCardDef);
    s.cards['xy9-test-water'] = mon('xy9-test-water', 'Watermon', W, 30, []);
    misty(s).active!.energy = [card(splash)];
    misty(s).bench[0] = poke(plain);
    ash(s).active!.energy = [card({ id: 'water' })];
    const after = attack(s, 0);
    expect([misty(after).hand.some((c) => c.defId === 'xy9-test-water'), misty(after).discard.some((c) => c.defId === 'xy9-113')]).toEqual([true, true]);
    const wrong = setup(plain, plain);
    expect(error(applyAction(wrong, 'ash', { type: 'ATTACH_ENERGY', cardUid: hand(ash(wrong), splash), target: 'active' }))).toBeTruthy();
  });
});
