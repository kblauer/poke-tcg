import { describe, expect, it } from 'vitest';
import { attackError, attackSituation } from '../attacks.js';
import { type CardDef, type EnergyType, type PokemonCardDef } from '../cards.js';
import { applyAction, retreatCost, type GameState, type InPlayPokemon, type PlayerState } from '../index.js';
import { gymLeaderCpu } from '../cpu/index.js';
import { baseUid, inPlayDef } from '../status.js';
import { act, attack, C, duel, endTurn, F, FI, flips, G, L, mon, P, settles, W } from './test-kit.js';

// BREAKthrough (README: Generation 6): its attacks (its own and the XY wordings it's the first to use), Abilities, Trainers
// and Special Energy. The cards are set up here (not in test-kit's BY_NAME): `setup` puts them into a duel's library.
const Y: EnergyType = 'fairy';
const ash = (s: GameState) => s.players.ash!;
const misty = (s: GameState) => s.players.misty!;

const LIB: Record<string, CardDef> = {};
const def = <T extends CardDef>(d: T) => ((LIB[d.id] = d), d);
const trainer = (id: string, name: string, extra: object = {}) => def({ id, kind: 'trainer', name, imageUrl: null, text: '', ...extra });
const power = (name: string) => ({ power: { name, text: '' } });

const parasect = def(mon('xy8-2', 'Parasect', G, 100, [['Colorful Spores', [C], 0]], { stage: 'stage1' }));
const simisage = def(mon('xy8-6', 'Simisage', G, 90, [['Fire Fling', [C], 0]], { stage: 'stage1' }));
const quilava = def(mon('xy8-19', 'Quilava', F, 80, [['Mini Eruption', [C], 30]], { stage: 'stage1' }));
const typhlosion = def(mon('xy8-20', 'Typhlosion', F, 150, [['Massive Eruption', [C], 80]], { stage: 'stage2' }));
const vanilluxe = def(mon('xy8-45', 'Vanilluxe', W, 130, [['Frigid Breath', [C], 30]], { stage: 'stage2' }));
const raichu = def(mon('xy8-49', 'Raichu', L, 90, [['Thunderclap Shot', [C], 0]], { stage: 'stage1' }));
const gengar = def(mon('xy8-60', 'Gengar', P, 130, [['Sinister Fog', [C], 0], ['Creep Show', [C], 0]], { stage: 'stage2' }));
const mewtwo = def(mon('xyp-XY107', 'Mewtwo-EX', P, 170, [['Shatter Shot', [C], 30], ['Damage Change', [C], 0]], { pokemonEX: true }));
const mMewtwoY = def(mon('xy8-63', 'M Mewtwo-EX', P, 230, [['Vanishing Strike', [C], 150]], { stage: 'mega', evolvesFrom: 'Mewtwo-EX', pokemonEX: true }));
const mMewtwoX = def(mon('xy8-64', 'M Mewtwo-EX', P, 210, [['Psychic Infinity', [C], 10]], { stage: 'mega', evolvesFrom: 'Mewtwo-EX', pokemonEX: true }));
const swinub = def(mon('test-swinub', 'Swinub', FI, 60, [], { retreatCost: 2 }));
const piloswine = def(mon('xy8-81', 'Piloswine', FI, 100, [['Gathering Footsteps', [C], 30]], { stage: 'stage1', retreatCost: 3 }));
const meloetta = def(mon('xy8-85', 'Meloetta', C, 90, [['Accelerating Spin', [C], 0]]));
const bronzong = def(mon('xy8-96', 'Bronzong', 'metal', 110, [['Pain Amplifier', [C], 0]], { stage: 'stage1' }));
const aromatisse = def(mon('xy8-106', 'Aromatisse', Y, 90, [['Heavy Perfume', [C], 0]], { stage: 'stage1' }));
const xerneas = def(mon('xy8-107', 'Xerneas', Y, 120, [['Rainbow Force', [C], 10], ['Power Creation', [C], 80]]));
const haxorus = def(mon('xy8-111', 'Haxorus', 'dragon', 160, [['Dragon Dance', [C], 0], ['Sharp Fang', [C], 60]], { stage: 'stage2' }));
const noctowl = def(mon('xy8-120', 'Noctowl', C, 90, [['High Flight', [C], 20]], { stage: 'stage1' }));
const staraptor = def(mon('xy8-127', 'Staraptor', C, 140, [['Cyclone Slash', [C], 70]], { stage: 'stage2' }));
const vivillon = def(mon('xy8-15', 'Vivillon', G, 120, [], { stage: 'stage2', ...power('Energy Color') }));
const empoleon = def(mon('xy8-38', 'Empoleon', W, 140, [], { stage: 'stage2', ...power('Dignified Fighter') }));
const magnemite = def(mon('xy8-51', 'Magnemite', L, 60, [], { retreatCost: 2, ...power('Sparkling Induction') }));
const magnezone = def(mon('xy8-54', 'Magnezone', L, 140, [], { stage: 'stage2', ...power('Magnetic Circuit') }));
const raikou = def(mon('xy8-55', 'Raikou', L, 120, [], power('Shining Body')));
const haunter = def(mon('xy8-59', 'Haunter', P, 70, [], { stage: 'stage1', evolvesFrom: 'Gastly', ...power('Gothic Fear') }));
const gastly = def(mon('test-gastly', 'Gastly', P, 50, []));
const misdreavus = def(mon('test-misdreavus', 'Misdreavus', P, 60, []));
const mismagius = def(mon('xy8-66', 'Mismagius', P, 90, [], { stage: 'stage1', evolvesFrom: 'Misdreavus', ...power('Twisted Incantation') }));
const cresselia = def(mon('xy8-70', 'Cresselia', P, 110, [], { retreatCost: 2, ...power('My Way') }));
const zoroark = def(mon('xy8-91', 'Zoroark', 'darkness', 100, [], { stage: 'stage1', ...power('Stand In') }));
const yveltal = def(mon('xy8-94', 'Yveltal', 'darkness', 130, [['Pitch-Black Spear', [C], 60]], power('Fright Night')));
const florges = def(mon('xy8-103', 'Florges', Y, 110, [], { stage: 'stage2', ...power('Calming Aroma') }));
const florgesBreak = def(mon('xy8-104', 'Florges BREAK', Y, 140, [], { stage: 'break', evolvesFrom: 'Florges', ...power('Floral Breeze') }));
const smeargle = def(mon('xy8-123', 'Smeargle', C, 70, [['Plain Hit', [C], 10]], power('Second Coat')));
const fairyHitter = def(mon('test-fairy', 'Fairymon', Y, 300, [['Pixie Hit', [Y, C], 50]]));
const plain = def(mon('test-plain', 'Plain', C, 300, [['Plain Hit', [C], 50]]));
const basicHitter = def(mon('test-basic-hit', 'Basichit', W, 300, [['Plain Hit', [C], 50]]));
const evoHitter = def(mon('test-evo-hit', 'Evohit', W, 300, [['Plain Hit', [C], 50]], { stage: 'stage1', evolvesFrom: 'Basichit' }));
const exHitter = def(mon('test-ex', 'Hitter-EX', C, 180, [['Big Hit', [C], 50]], { pokemonEX: true }));
const dragon = def(mon('test-dragon', 'Dragonmon', 'dragon', 300, []));
const fireHitter = def(mon('test-fire', 'Firemon', F, 300, [['Fire Hit', [C], 60], ['Burn Off', [C], 60]]));
const delphox = def(mon('xy0-10', 'Delphox', F, 130, [['Fire Blast', [C], 120]], { stage: 'stage2' }));
const porygon2 = def(mon('neo4-8', 'Dark Porygon2', C, 70, [], { stage: 'stage1', ...power('Spatial Distortion') }));
const castform = def(mon('ex5-30', 'Castform', C, 70, [['Forecast', [C], 0]]));
const gothitelle = def(mon('xy3-41', 'Gothitelle', P, 130, [], { stage: 'stage2', ...power('Teleport Room') }));
const heavy = def(mon('test-heavy', 'Heavy', C, 100, [], { retreatCost: 3 }));
const weak = def(mon('test-weak', 'Weakmon', C, 500, [], { weakness: { type: P, multiplier: 2 }, resistance: { type: P, amount: 20 } }));
def({ id: 'test-special', kind: 'energy', name: 'Double Colorless Energy', imageUrl: null, energyType: C, amount: 2, basic: false });
def({ id: 'fairy', kind: 'energy', name: 'Fairy Energy', imageUrl: null, energyType: Y });
const burning = def({ id: 'xy8-151', kind: 'energy', name: 'Burning Energy', imageUrl: null, energyType: F, basic: false });
const assaultVest = trainer('xy8-133', 'Assault Vest');
const brigette = trainer('xy8-134', 'Brigette');
const buddy = trainer('xy8-135', 'Buddy-Buddy Rescue');
const scheme = trainer('xy8-138', "Giovanni's Scheme");
const heavyBoots = trainer('xy8-141', 'Heavy Boots');
const parallel = trainer('xy8-145', 'Parallel City');
const muscleBand = trainer('xy1-121', 'Muscle Band');
const supporter = trainer('hgss2-78', 'Judge');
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

describe('XY wordings (XY_TEMPLATES)', () => {
  it('Fire Fling: 3 Fire Energy cards from the discard pile into the hand', () => {
    const s = setup(simisage, plain, { energy: ['grass'] });
    ash(s).hand = [];
    ash(s).discard.push(card({ id: 'fire' }), card({ id: 'fire' }), card(burning), card({ id: 'fire' }), card({ id: 'water' }));
    let after = attack(s, 0);
    for (let i = 0; i < 3 && after.pendingChoice; i++) after = answer(after, { cardUid: ash(after).discard.find((c) => c.defId !== 'water')!.uid });
    expect([ash(after).hand.length, ash(after).discard.length]).toEqual([3, 2]);
  });

  it('Pain Amplifier: 3 damage counters on each of the opponent\'s damaged Pokémon', () => {
    const s = setup(bronzong, plain, { energy: ['psychic'], oppBench: [plain, plain] });
    misty(s).active!.damage = 10;
    misty(s).bench[1]!.damage = 20;
    const after = attack(s, 0);
    expect([misty(after).active!.damage, misty(after).bench[0]!.damage, misty(after).bench[1]!.damage]).toEqual([40, 0, 50]);
  });
});

describe('attacks', () => {
  it('Colorful Spores: basic Energy cards of different types, each to a different Pokémon', () => {
    const s = setup(parasect, plain, { energy: ['grass'], bench: [plain] });
    ash(s).deck.unshift(card({ id: 'fire' }), card({ id: 'fire' }), card({ id: 'water' }));
    let after = attack(s, 0);
    after = answer(after, { cardUid: ash(after).deck.find((c) => c.defId === 'fire')!.uid });
    expect(after.pendingChoice).toMatchObject({ kind: 'attachCard', notOn: [] });
    after = answer(after, { target: 'active' });
    // Fire is taken: only the Water Energy can be found next (the one card that fits, taken at once), and only for the Benched Pokémon.
    expect(after.pendingChoice).toMatchObject({ kind: 'attachCard', notOn: [ash(after).active!.card.uid] });
    expect(error(applyAction(after, 'ash', { type: 'RESOLVE_CHOICE', target: 'active' }))).toBeTruthy();
    after = answer(after, { target: 0 });
    expect([ash(after).active!.energy.length, ash(after).bench[0]!.energy.map((e) => e.defId)]).toEqual([2, ['water']]);
    expect(settles(attack(s, 0)).length).toBeGreaterThan(0);
  });

  it('Mini Eruption and Massive Eruption: Energy cards among the cards discarded from the top', () => {
    const q = setup(quilava, plain, { energy: ['fire'] });
    ash(q).deck.unshift(card({ id: 'fire' }));
    expect(misty(attack(q, 0)).active!.damage).toBe(60);
    const t = setup(typhlosion, plain, { energy: ['fire'] });
    ash(t).deck.unshift(card({ id: 'fire' }), card(supporter), card({ id: 'water' }), card(plain), card(burning));
    expect(misty(attack(t, 0)).active!.damage).toBe(240);
  });

  it('Power Creation: 80 more if Xerneas was healed this turn (Floral Breeze)', () => {
    const s = setup(xerneas, plain, { energy: ['fairy'], bench: [florgesBreak] });
    ash(s).active!.damage = 40;
    expect(misty(attack(s, 1)).active!.damage).toBe(80);
    const healed = use(s, 0);
    expect(ash(healed).active!.damage).toBe(10);
    expect(misty(attack(healed, 1)).active!.damage).toBe(160);
  });

  it('Frigid Breath: no Supporter or Stadium cards from either hand until the end of the attacker\'s next turn', () => {
    const after = attack(setup(vanilluxe, plain, { energy: ['water'] }), 0);
    expect(error(applyAction(after, 'misty', { type: 'PLAY_TRAINER', cardUid: hand(misty(after), supporter), choices: {} }))).toContain('Supporter');
    expect(error(applyAction(after, 'misty', { type: 'PLAY_TRAINER', cardUid: hand(misty(after), stadiumCard), choices: {} }))).toContain('Stadium');
    const back = endTurn(after, 'misty');
    expect(error(applyAction(back, 'ash', { type: 'PLAY_TRAINER', cardUid: hand(ash(back), supporter), choices: {} }))).toContain('Supporter');
  });

  it('Thunderclap Shot: 50 to each of the opponent\'s Pokémon-EX', () => {
    const after = attack(setup(raichu, exHitter, { energy: ['lightning'], oppBench: [plain, exHitter] }), 0);
    expect([misty(after).active!.damage, misty(after).bench[0]!.damage, misty(after).bench[1]!.damage]).toEqual([50, 0, 50]);
  });

  it('Sinister Fog and Creep Show', () => {
    const fog = attack(setup(gengar, plain, { energy: ['psychic'], oppBench: [plain] }), 0);
    expect([misty(fog).active!.poison, misty(fog).bench[0]!.damage]).toEqual([10, 10]);
    const s = setup(gengar, plain, { energy: ['psychic'], oppBench: [plain] });
    misty(s).active!.damage = 30;
    expect(misty(attack(s, 1)).discard.some((c) => c.defId === 'test-plain')).toBe(true);
  });

  it('Damage Change: the damage counters on both Active Pokémon switched', () => {
    const s = setup(mewtwo, plain, { energy: ['psychic'] });
    ash(s).active!.damage = 100;
    misty(s).active!.damage = 20;
    const after = attack(s, 1);
    expect([ash(after).active!.damage, misty(after).active!.damage]).toEqual([20, 100]);
  });

  it('Vanishing Strike and Psychic Infinity', () => {
    const v = setup(mMewtwoY, weak, { energy: ['psychic'] });
    expect(misty(attack(v, 0)).active!.damage).toBe(280);
    (v.stadium = { card: card(stadiumCard), owner: 'misty' });
    expect(misty(attack(v, 0)).active!.damage).toBe(400);
    const i = setup(mMewtwoX, weak, { energy: ['psychic', 'psychic'] });
    misty(i).active!.energy = [card({ id: 'water' })];
    // 10 + 30 × 3, no Weakness, Resistance 20.
    expect(misty(attack(i, 0)).active!.damage).toBe(80);
  });

  it('Gathering Footsteps: 10 more for each Colorless in the Retreat Costs of Swinub, Piloswine and Mamoswine', () => {
    expect(misty(attack(setup(piloswine, plain, { energy: ['fighting'], bench: [swinub, plain] }), 0)).active!.damage).toBe(80);
  });

  it('Accelerating Spin: 2 Fighting Energy cards attached to Meloetta, which switches', () => {
    const s = setup(meloetta, plain, { energy: ['fighting'], bench: [plain] });
    ash(s).discard.push(card({ id: 'fighting' }), card({ id: 'fighting' }), card({ id: 'water' }));
    let after = attack(s, 0, { ownBenchSlot: 0 });
    while (after.pendingChoice) after = answer(after, { cardUid: ash(after).discard.find((c) => c.defId === 'fighting')!.uid });
    expect([ash(after).active!.card.defId, ash(after).bench[0]!.card.defId, ash(after).bench[0]!.energy.length]).toEqual(['test-plain', 'xy8-85', 3]);
  });

  it('Heavy Perfume: Confused, 60 to itself on tails', () => {
    const s = setup(aromatisse, plain, { energy: ['fairy'] });
    misty(s).active!.energy = [card({ id: 'water' })];
    let after = attack(s, 0);
    expect(misty(after).active!.effects?.magicalStep).toBe(true);
    after = flips(after, false);
    after = attack(after, 0, {}, 'misty');
    expect(misty(after).active!.damage).toBe(60);
  });

  it('Rainbow Force counts the types on the Bench', () => {
    expect(misty(attack(setup(xerneas, plain, { energy: ['fairy'], bench: [plain, basicHitter, basicHitter, gastly] }), 0)).active!.damage).toBe(100);
  });

  it('Dragon Dance: 100 more while Haxorus stays Active, only once', () => {
    let s = attack(setup(haxorus, plain, { energy: ['fighting'] }), 0);
    s = endTurn(s, 'misty');
    s = attack(s, 0);
    s = endTurn(s, 'misty');
    expect(misty(attack(s, 1)).active!.damage).toBe(160);
  });

  it('High Flight: 20 for each Item card in both hands', () => {
    const s = setup(noctowl, plain, { energy: ['psychic'] });
    ash(s).hand = [card(muscleBand), card(supporter)];
    misty(s).hand = [card(muscleBand), card(muscleBand)];
    expect(misty(attack(s, 0)).active!.damage).toBe(60);
  });

  it('Cyclone Slash: the opponent switches first, their pick, and the new Active Pokémon takes the damage', () => {
    const s = setup(staraptor, plain, { energy: ['psychic'], oppBench: [heavy, basicHitter] });
    let after = attack(s, 0);
    expect(after.pendingChoice).toMatchObject({ kind: 'ninjaTrick', forced: true, player: 'misty' });
    expect(error(applyAction(after, 'misty', { type: 'RESOLVE_CHOICE' }))).toBeTruthy();
    after = answer(after, { target: 1 }, 'misty');
    expect([misty(after).active!.card.defId, misty(after).active!.damage]).toEqual(['test-basic-hit', 70]);
    expect(settles(attack(s, 0)).length).toBeGreaterThan(0);
  });
});

describe('Abilities', () => {
  it('Energy Color: heads, a basic Energy card from the deck to any of the player\'s Pokémon', () => {
    const s = flips(setup(plain, plain, { bench: [vivillon] }), true);
    ash(s).deck.unshift(card({ id: 'water' }));
    // The one basic Energy card in the deck is taken at once (the same-card rule): then the Pokémon it goes to.
    let after = use(s, 0);
    expect(after.pendingChoice).toMatchObject({ kind: 'attachCard' });
    after = answer(after, { target: 'active' });
    expect(ash(after).active!.energy.map((e) => e.defId)).toEqual(['water']);
  });

  it('Dignified Fighter: 20 more for Basic Pokémon only', () => {
    expect(misty(attack(setup(basicHitter, plain, { energy: ['water'], bench: [empoleon] }), 0)).active!.damage).toBe(70);
    expect(misty(attack(setup(evoHitter, plain, { energy: ['water'], bench: [empoleon] }), 0)).active!.damage).toBe(50);
  });

  it('Sparkling Induction, My Way and Retreat Aid', () => {
    const s = setup(magnemite, plain, { bench: [magnemite, magnemite] });
    expect(retreatCost(ash(s).active!, s.cards, [ash(s), misty(s)], s.stadium?.card)).toBe(0);
    const c = setup(cresselia, plain);
    expect(retreatCost(ash(c).active!, c.cards, [ash(c), misty(c)], null)).toBe(2);
    expect(retreatCost(ash(c).active!, c.cards, [ash(c), misty(c)], card(stadiumCard))).toBe(0);
  });

  it('Magnetic Circuit: Lightning Energy from the hand, as often as the player likes', () => {
    const s = setup(plain, plain, { bench: [magnezone] });
    const a = hand(ash(s), { id: 'lightning' });
    const b = hand(ash(s), { id: 'lightning' });
    let after = use(s, 0, { cardUid: a, to: 'active' });
    after = use(after, 0, { cardUid: b, to: 0 });
    expect([ash(after).active!.energy.length, ash(after).bench[0]!.energy.length]).toEqual([1, 1]);
  });

  it('Shining Body: 20 less with a Lightning Energy attached', () => {
    const s = setup(plain, raikou, { energy: ['psychic'] });
    misty(s).active!.energy = [card({ id: 'lightning' })];
    expect(misty(attack(s, 0)).active!.damage).toBe(30);
  });

  it('Gothic Fear and Twisted Incantation: asked as they evolve from the hand', () => {
    const s = setup(gastly, plain);
    ash(s).active!.playedTurn = 1;
    let after = act(s, 'ash', { type: 'EVOLVE', cardUid: hand(ash(s), haunter), target: 'active' });
    expect(after.pendingChoice).toMatchObject({ kind: 'mayUse', power: 'gothicFear' });
    after = answer(after, { count: 0 });
    expect([ash(after).active!.condition, misty(after).active!.condition]).toEqual(['confused', 'confused']);
    const m = setup(misdreavus, plain);
    ash(m).active!.playedTurn = 1;
    misty(m).hand = [card(plain), card(plain)];
    misty(m).prizes = [card(plain), card(plain), card(plain), card(plain)];
    let twisted = act(m, 'ash', { type: 'EVOLVE', cardUid: hand(ash(m), mismagius), target: 'active' });
    expect(settles(twisted).length).toBeGreaterThan(0);
    twisted = answer(twisted, { count: 0 });
    expect(misty(twisted).hand.length).toBe(4);
  });

  it('Stand In: Zoroark switched in from the Bench', () => {
    expect(ash(use(setup(plain, plain, { bench: [zoroark] }), 0)).active!.card.defId).toBe('xy8-91');
  });

  it('Fright Night: no Pokémon Tool works while Yveltal is the Active Pokémon', () => {
    // Its flag is set once an action is done (refreshHideout): an Energy attached first.
    const start = setup(plain, yveltal);
    const s = act(start, 'ash', { type: 'ATTACH_ENERGY', cardUid: hand(ash(start), { id: 'psychic' }), target: 'active' });
    tool(ash(s).active!, muscleBand);
    expect(misty(attack(s, 0)).active!.damage).toBe(50);
    const b = setup(plain, plain, { energy: ['psychic'], oppBench: [yveltal] });
    tool(ash(b).active!, muscleBand);
    expect(misty(attack(b, 0)).active!.damage).toBe(70);
  });

  it('Calming Aroma: 1 Fairy Energy less', () => {
    const s = setup(fairyHitter, plain, { energy: ['psychic'], bench: [florges] });
    expect(attackError(attackSituation(s, ash(s), misty(s)), 0)).toBeNull();
    const without = setup(fairyHitter, plain, { energy: ['psychic'] });
    expect(attackError(attackSituation(without, ash(without), misty(without)), 0)).toContain('energy');
  });

  it('Floral Breeze: 30 healed and a Special Condition off the Active Pokémon', () => {
    const s = setup(plain, plain, { bench: [florgesBreak] });
    expect(applyAction(s, 'ash', { type: 'USE_POWER', source: 0, choices: {} }).ok).toBe(false);
    ash(s).active!.condition = 'asleep';
    expect(ash(use(s, 0)).active!.condition ?? null).toBeNull();
  });

  it('Second Coat: a basic Energy card on the Active Pokémon swapped for another type from the discard pile', () => {
    const s = setup(smeargle, plain, { energy: ['water'] });
    ash(s).discard.push(card({ id: 'water' }), card({ id: 'fire' }));
    const water = ash(s).active!.energy[0]!.uid;
    const fire = ash(s).discard[1]!.uid;
    expect(applyAction(s, 'ash', { type: 'USE_POWER', source: 'active', choices: { energyUid: water, cardUid: ash(s).discard[0]!.uid } }).ok).toBe(false);
    const after = use(s, 'active', { energyUid: water, cardUid: fire });
    expect([ash(after).active!.energy.map((e) => e.defId), ash(after).discard.map((c) => c.defId)]).toEqual([['fire'], ['water', 'water']]);
  });
});

describe('Parallel City put into play by an effect: the player whose turn it is says which way it faces', () => {
  it('Spatial Distortion (from the discard pile)', () => {
    const s = flips(setup(plain, plain, { bench: [porygon2], oppBench: [plain, plain, plain, plain] }), true);
    ash(s).discard.push(card(parallel));
    let after = use(s, 0);
    if (after.pendingChoice?.kind === 'stadiumFromDiscard') after = answer(after, { cardUid: ash(after).discard.find((c) => c.defId === 'xy8-145')!.uid });
    expect(after.pendingChoice).toMatchObject({ kind: 'stadiumFacing', player: 'ash' });
    expect(settles(after).length).toBeGreaterThan(0);
    // The gym leader CPU faces it to the opponent's 4 Benched Pokémon.
    expect(gymLeaderCpu(after, 'ash')).toMatchObject({ type: 'RESOLVE_CHOICE', count: 0 });
    const faced = answer(after, { count: 0 });
    expect([faced.stadium?.facing, faced.pendingChoice]).toMatchObject(['misty', { kind: 'narrowGym', player: 'misty' }]);
  });

  it('Forecast (from the deck, an attack: the turn ends once it is answered)', () => {
    const s = setup(castform, plain, { energy: ['water'] });
    ash(s).deck.unshift(card(parallel));
    let after = attack(s, 0);
    if (after.pendingChoice?.kind === 'stadiumFromDiscard') after = answer(after, { cardUid: ash(after).deck.find((c) => c.defId === 'xy8-145')!.uid });
    expect(after.pendingChoice).toMatchObject({ kind: 'stadiumFacing', player: 'ash', afterAttack: true });
    after = answer(after, { count: 1 });
    expect([after.stadium?.facing, after.currentPlayer]).toEqual(['ash', 'misty']);
  });

  it('Teleport Room (an Ability, from the discard pile)', () => {
    const s = setup(gothitelle, plain);
    s.stadium = { card: card(stadiumCard), owner: 'misty' };
    ash(s).discard.push(card(parallel));
    const uid = ash(s).discard.at(-1)!.uid;
    const after = use(s, 'active', { cardUid: uid });
    expect(after.pendingChoice).toMatchObject({ kind: 'stadiumFacing', player: 'ash' });
    expect(settles(after).length).toBeGreaterThan(0);
  });
});

describe('Trainers and Special Energy', () => {
  it('Brigette: 1 Basic Pokémon-EX, or 3 Basic Pokémon that aren\'t', () => {
    const s = setup(plain, plain);
    ash(s).deck.unshift(card(exHitter), card(plain), card(plain), card(plain));
    // The one Basic Pokémon-EX is taken at once (the same-card rule).
    const after = play(s, hand(ash(s), brigette), { pick: 0 });
    expect(ash(after).bench.flatMap((p) => (p ? [p.card.defId] : []))).toEqual(['test-ex']);
    expect(settles(play(s, hand(ash(s), brigette), { pick: 1 })).length).toBeGreaterThan(0);
  });

  it('Buddy-Buddy Rescue: each player takes a Pokémon from their discard pile, the opponent first', () => {
    const s = setup(plain, plain);
    ash(s).discard.push(card(plain));
    misty(s).discard.push(card(plain), card(basicHitter));
    ash(s).hand = [];
    misty(s).hand = [];
    let after = play(s, hand(ash(s), buddy));
    expect(after.pendingChoice).toMatchObject({ player: 'misty', then: 'ash' });
    // Then the player's one Pokémon card is taken at once (the same-card rule).
    after = answer(after, { cardUid: misty(after).discard[1]!.uid }, 'misty');
    expect([ash(after).hand.length, misty(after).hand.map((c) => c.defId)]).toEqual([1, ['test-basic-hit']]);
  });

  it('Giovanni\'s Scheme: draw to 5, or 20 more this turn', () => {
    const s = setup(plain, plain, { energy: ['psychic'] });
    ash(s).hand = [];
    expect(ash(play(s, hand(ash(s), scheme), { pick: 0 })).hand.length).toBe(5);
    expect(misty(attack(play(s, hand(ash(s), scheme), { pick: 1 }), 0)).active!.damage).toBe(70);
  });

  it('Parallel City: the Bench it faces holds 3; the other player\'s Grass, Fire and Water Pokémon do 20 less', () => {
    const s = setup(fireHitter, plain, { energy: ['fire'], oppBench: [plain, plain, plain, plain] });
    let after = play(s, hand(ash(s), parallel), { pick: 0 });
    expect(after.stadium?.facing).toBe('misty');
    expect(after.pendingChoice).toMatchObject({ player: 'misty', kind: 'narrowGym', source: 'Parallel City' });
    after = answer(after, { target: 0 }, 'misty');
    expect(misty(after).bench.filter(Boolean).length).toBe(3);
    expect(misty(attack(after, 0)).active!.damage).toBe(40);
  });

  it('Heavy Boots: 20 more HP and no Confusion with a Retreat Cost of 3 or more', () => {
    const s = setup(heavy, plain);
    ash(s).active!.condition = 'confused';
    const after = play(s, hand(ash(s), heavyBoots), { target: 'active' });
    expect([inPlayDef(after.cards, ash(after).active!).hp, ash(after).active!.condition ?? null]).toEqual([120, null]);
  });

  it('Assault Vest: 40 less from an attacker with Special Energy attached', () => {
    const s = setup(plain, plain, { energy: ['test-special'] });
    tool(misty(s).active!, assaultVest);
    expect(misty(attack(s, 0)).active!.damage).toBe(10);
  });

  it('Burning Energy: discarded by its Pokémon\'s attack, attached to it again', () => {
    const s = setup(delphox, plain, { energy: ['xy8-151'] });
    const after = attack(s, 0);
    expect([misty(after).active!.damage, ash(after).active!.energy.map((e) => e.defId), ash(after).discard.length]).toEqual([120, ['xy8-151'], 0]);
    // Not on a Pokémon that isn't a Fire Pokémon: it can't go there from the hand.
    const p = setup(plain, plain);
    expect(applyAction(p, 'ash', { type: 'ATTACH_ENERGY', cardUid: hand(ash(p), burning), target: 'active' }).ok).toBe(false);
  });
});
