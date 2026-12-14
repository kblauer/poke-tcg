import { describe, expect, it } from 'vitest';
import { typesOf, type CardDef, type EnergyType, type PokemonCardDef } from '../cards.js';
import { applyAction, retreatCost, type GameState, type InPlayPokemon, type PlayerState } from '../index.js';
import { poisonBarred } from '../powers.js';
import { baseUid, inPlayDef } from '../status.js';
import { act, attack, C, duel, endTurn, F, flips, G, L, mon, settles, W } from './test-kit.js';

// Ancient Origins (README: Generation 6): its attacks (its own and the XY wordings it's the first to use), Abilities, Trainers,
// Special Energy and θ Max. The cards are set up here (not in test-kit's BY_NAME): `setup` puts them into a duel's library.
const D: EnergyType = 'darkness';
const P: EnergyType = 'psychic';
const ash = (s: GameState) => s.players.ash!;
const misty = (s: GameState) => s.players.misty!;

const LIB: Record<string, CardDef> = {};
const def = <T extends CardDef>(d: T) => ((LIB[d.id] = d), d);
const trainer = (id: string, name: string, extra: object = {}) => def({ id, kind: 'trainer', name, imageUrl: null, text: '', ...extra });
const power = (name: string) => ({ power: { name, text: '' } });

const vileplume = def(mon('xy7-3', 'Vileplume', G, 130, [], { stage: 'stage2', ...power('Irritating Pollen') }));
const ariados = def(mon('xy7-6', 'Ariados', G, 70, [['Impound', [C], 30]], { stage: 'stage1', ...power('Poisonous Nest') }));
const mSceptile = def(mon('xy7-8', 'M Sceptile-EX', G, 220, [['Jagged Saber', [C], 100]], { stage: 'mega', evolvesFrom: 'Sceptile-EX', pokemonEX: true }));
const vespiquen = def(mon('xy7-10', 'Vespiquen', G, 90, [['Intelligence Gathering', [C], 10], ['Bee Revenge', [C], 20]], { stage: 'stage1' }));
const flareon = def(mon('xy7-13', 'Flareon', F, 90, [], { stage: 'stage1', ...power('Flare Effect') }));
const entei = def(mon('xy7-14', 'Entei', F, 120, [['Burning Roar', [C], 0]]));
const volcarona = def(mon('xy7-17', 'Volcarona', F, 100, [['Solar Birth', [C], 0]], { stage: 'stage1' }));
const gyarados = def(mon('xy7-21', 'Gyarados', W, 130, [['Full Retaliation', [C], 30]], { stage: 'stage1' }));
const magikarp = def(mon('test-karp', 'Magikarp', W, 30, []));
const ampharosEX = def(mon('xy7-27', 'Ampharos-EX', L, 170, [['Thunder Rod', [C], 0]], { pokemonEX: true }));
const mAmpharos = def(mon('xy7-28', 'M Ampharos-EX', L, 220, [['Exavolt', [C], 120]], { stage: 'mega', evolvesFrom: 'Ampharos-EX', pokemonEX: true }));
const rotom = def(mon('xy7-29', 'Rotom', L, 70, [['Electric Mischief', [C], 0]]));
const unown = def(mon('xy7-30', 'Unown', P, 60, [], power('Farewell Letter')));
const claydol = def(mon('xy7-33', 'Claydol', P, 100, [['Rewind', [C], 0]], { stage: 'stage1' }));
const golurk = def(mon('xy7-35', 'Golurk', P, 130, [], { stage: 'stage1', ...power('Double Type'), trait: 'thetaStop' }));
const stopMon = def(mon('test-stop', 'Stopmon', C, 300, [], { trait: 'thetaStop' }));
const grassStop = def(mon('test-grass-stop', 'Leafstop', G, 300, [], { trait: 'thetaStop' }));
const grassWall = def(mon('test-grass-wall', 'Leafwall', G, 300, []));
const sapSipper = def(mon('xy5-119', 'Goodra', 'dragon', 150, [['Plain Hit', [C], 50]], power('Sap Sipper')));
const garbodor = def(mon('bw6-54', 'Garbodor', P, 100, [], power('Garbotoxin')));
const doubleMon = def(mon('test-double', 'Doublemon', C, 300, [['Big Hit', [C], 50]], { trait: 'thetaDouble' }));
const muscleBand = trainer('xy1-121', 'Muscle Band');
const stopHitter = def(mon('test-stop-hitter', 'Stophitter', C, 300, [['Plain Hit', [C], 50]], { trait: 'thetaStop' }));
const stopEvo = def(mon('test-stop-evo', 'Stopevo', C, 300, [], { stage: 'stage1', evolvesFrom: 'Stopmon' }));
const cursedBody = def(mon('bw3-31', 'Jellicent', W, 100, [], power('Cursed Body')));
const spiteful = def(mon('bw8-39', 'Jellicent', P, 100, [], power('Spiteful Spirit')));
const flygon = def(mon('bw7-99', 'Flygon', 'dragon', 140, [], power('Sand Slammer')));
const aerodactyl = def(mon('bw5-53', 'Aerodactyl', 'fighting', 100, [], power('Ancient Scream')));
const bronzong = def(mon('bw4-76', 'Bronzong', 'metal', 90, [], power('Heal Block')));
const stickiness = def(mon('bw7-45', 'Jellicent', W, 100, [], power('Stickiness')));
const dragalge = def(mon('xyp-XY10', 'Dragalge', P, 100, [], power('Poison Barrier')));
const archeops = def(mon('bw3-67', 'Archeops', 'fighting', 110, [], power('Ancient Power')));
const froslass = def(mon('bw10-23', 'Froslass', W, 90, [], power('Cursed Glare')));
const emWall = def(mon('bw6-40', 'Ampharos', L, 130, [], power('Electromagnetic Wall')));
const concealer = def(mon('xy6-31', 'Banette', P, 80, [], power('Tool Concealment')));
const hoopa = def(mon('xyp-XY71', 'Hoopa-EX', P, 170, [], { pokemonEX: true, ...power('Scoundrel Ring') }));
const machamp = def(mon('xy7-37', 'Machamp-EX', 'fighting', 180, [['Steaming Mad', [C], 20], ['Crazy Hammer', [C], 80]], { pokemonEX: true }));
const malamar = def(mon('xy7-46', 'Malamar', D, 90, [['Entangling Control', [C], 0], ['Trash Tentacle', [C], 30]], { stage: 'stage1' }));
const metagross = def(mon('xy7-49', 'Metagross', 'metal', 150, [], { stage: 'stage2', ...power('Magnetic Warp') }));
const registeel = def(mon('xy7-51', 'Registeel', 'metal', 120, [['Iron Head', [C], 30], ['Forbidden Iron Hammer', [C], 70]]));
const gardevoir = def(mon('xy7-54', 'Gardevoir', 'fairy', 130, [], { stage: 'stage2', ...power('Bright Heal') }));
const whimsicott = def(mon('xy7-56', 'Whimsicott', 'fairy', 70, [['Windy Mischief', [C], 0]], { stage: 'stage1' }));
const giratina = def(mon('xy7-57', 'Giratina-EX', 'dragon', 170, [['Chaos Wheel', [C], 100]], { pokemonEX: true, ...power('Renegade Pulse') }));
const goomy = def(mon('xy7-58', 'Goomy', 'dragon', 40, [], power('Water Down')));
const goodra = def(mon('xy7-60', 'Goodra', 'dragon', 150, [['Liquid Blow', [C], 0], ['Shining Breath', [C], 110]], { stage: 'stage2' }));
const porygonZ = def(mon('xy7-66', 'Porygon-Z', C, 130, [['Cyber Crush', [C], 0], ['Slowing Beam', [C], 70]], { stage: 'stage2' }));
const rebootZ = def(mon('xy7-67', 'Porygon-Z', C, 130, [['Digital Reboot', [C], 0]], { stage: 'stage2' }));
const lugia = def(mon('xy7-68', 'Lugia-EX', C, 170, [['Aero Ball', [C], 20], ['Deep Hurricane', [C], 80]], { pokemonEX: true }));
const plain = def(mon('test-plain', 'Plain', C, 300, [['Plain Hit', [C], 50]]));
const exHitter = def(mon('test-ex', 'Hitter-EX', C, 180, [['Big Hit', [C], 50]], { pokemonEX: true }));
const megaHitter = def(mon('test-mega', 'M Hitter-EX', C, 220, [['Big Hit', [C], 50]], { stage: 'mega', evolvesFrom: 'Hitter-EX', pokemonEX: true }));
const heavy = def(mon('test-heavy', 'Heavy', C, 300, [], { retreatCost: 3 }));
const darkMon = def(mon('test-dark', 'Darkmon', D, 300, []));
const zapMon = def(mon('test-zap', 'Zapmon', L, 300, [], { weakness: { type: C, multiplier: 2 } }));
const basicMon = def(mon('test-basic', 'Oldmon', C, 60, []));
const evolvesMon = def(mon('test-evo', 'Newmon', C, 100, [], { stage: 'stage1', evolvesFrom: 'Oldmon' }));
const grassBasic = def(mon('test-sprout', 'Sprout', G, 60, []));
const grassEvo = def(mon('test-bloom', 'Bloom', G, 100, [], { stage: 'stage1', evolvesFrom: 'Sprout' }));
const kyogre = def(mon('test-kyogre', 'Kyogre-EX', W, 180, [], { pokemonEX: true }));
const primal = def(mon('test-primal', 'Primal Kyogre-EX', W, 240, [], { stage: 'mega', evolvesFrom: 'Kyogre-EX', pokemonEX: true, trait: 'thetaMax' }));
def({ id: 'darkness', kind: 'energy', name: 'Darkness Energy', imageUrl: null, energyType: D });
def({ id: 'test-special', kind: 'energy', name: 'Double Colorless Energy', imageUrl: null, energyType: C, amount: 2, basic: false });
const dangerous = def({ id: 'xy7-82', kind: 'energy', name: 'Dangerous Energy', imageUrl: null, energyType: D, basic: false });
const flash = def({ id: 'xy7-83', kind: 'energy', name: 'Flash Energy', imageUrl: null, energyType: L, basic: false });
const aceTrainer = trainer('xy7-69', 'Ace Trainer');
const ampharosLink = trainer('xy7-70', 'Ampharos Spirit Link');
const ecoArm = trainer('xy7-71', 'Eco Arm');
const recycler = trainer('xy7-72', 'Energy Recycler');
const fadedTown = trainer('xy7-73', 'Faded Town');
const giantPlants = trainer('xy7-74', 'Forest of Giant Plants');
const hexManiac = trainer('xy7-75', 'Hex Maniac');
const luckyHelmet = trainer('xy7-77', 'Lucky Helmet');
const paintRoller = trainer('xy7-79', 'Paint Roller');
const item = trainer('test-item', 'Potion');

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
const evolved = (p: InPlayPokemon, under: PokemonCardDef) => ((p.evolvedFrom = [card(under)]), p);
const stadium = (s: GameState, d: CardDef) => (s.stadium = { card: card(d), owner: 'misty' });
const play = (s: GameState, cardUid: string, choices = {}) => act(s, 'ash', { type: 'PLAY_TRAINER', cardUid, choices });
const use = (s: GameState, source: 'active' | number, choices = {}) => act(s, 'ash', { type: 'USE_POWER', source, choices });
const answer = (s: GameState, a: object, player = 'ash') => act(s, player, { type: 'RESOLVE_CHOICE', ...a });
const error = (res: ReturnType<typeof applyAction>) => (res.ok ? '' : res.error);
/** Answers a deck search with its first card that `fits`, while it asks (identical cards may be taken without a question). */
function takeAll(s: GameState, fits: (defId: string) => boolean, times = 3): GameState {
  let after = s;
  for (let i = 0; i < times && after.pendingChoice?.kind === 'pickFromDeck'; i++) {
    const c = ash(after).deck.find((x) => fits(x.defId));
    after = answer(after, c ? { cardUid: c.uid } : {});
  }
  return after;
}

describe('XY wordings (XY_TEMPLATES)', () => {
  it('Rewind: each of the opponent\'s Evolved Pokémon loses its top Evolution card, into their hand', () => {
    const s = setup(claydol, evolvesMon, { energy: ['psychic'], oppBench: [evolvesMon, plain] });
    evolved(misty(s).active!, basicMon);
    evolved(misty(s).bench[0]!, basicMon);
    const after = attack(s, 0);
    expect([misty(after).active!.card.defId, misty(after).bench[0]!.card.defId, misty(after).bench[1]!.card.defId]).toEqual(['test-basic', 'test-basic', 'test-plain']);
    expect(misty(after).hand.filter((c) => c.defId === 'test-evo').length).toBe(2);
  });

  it('Deep Hurricane: 70 more with a Stadium in play, which is discarded', () => {
    const s = setup(lugia, plain, { energy: ['psychic'] });
    stadium(s, fadedTown);
    const after = attack(s, 1);
    expect([misty(after).active!.damage, after.stadium ?? null]).toEqual([150, null]);
    expect(misty(attack(setup(lugia, plain, { energy: ['psychic'] }), 1)).active!.damage).toBe(80);
  });
});

describe('attacks', () => {
  it('Jagged Saber: a Grass Energy card from the hand to a Benched Pokémon, which is healed', () => {
    const s = setup(mSceptile, plain, { energy: ['grass'], bench: [plain] });
    ash(s).bench[0]!.damage = 50;
    const uid = hand(ash(s), { id: 'grass' });
    let after = attack(s, 0);
    expect(misty(after).active!.damage).toBe(100);
    after = answer(after, { cardUid: uid });
    after = answer(after, { target: 0 });
    expect([ash(after).bench[0]!.energy.length, ash(after).bench[0]!.damage]).toEqual([1, 0]);
  });

  it('Bee Revenge counts the Pokémon cards in the discard pile; Full Retaliation the counters on the Benched Magikarp', () => {
    const s = setup(vespiquen, plain, { energy: ['grass'] });
    ash(s).discard.push(card(plain), card(plain), card(basicMon), card({ id: 'grass' }));
    expect(misty(attack(s, 1)).active!.damage).toBe(50);
    const g = setup(gyarados, plain, { energy: ['water'], bench: [magikarp, plain] });
    ash(g).bench[0]!.damage = 20;
    ash(g).bench[1]!.damage = 50;
    expect(misty(attack(g, 0)).active!.damage).toBe(90);
  });

  it('Burning Roar: the top 4 discarded, the Fire Energy cards among them attached', () => {
    const s = setup(entei, plain, { energy: ['fire'] });
    ash(s).deck.unshift(card({ id: 'fire' }), card(item), card({ id: 'fire' }), card({ id: 'water' }));
    const after = attack(s, 0);
    expect(after.pendingChoice).toMatchObject({ kind: 'distributeEnergy', any: true });
    expect(ash(after).discard.map((c) => c.defId).sort()).toEqual(['test-item', 'water']);
    expect(settles(after).length).toBeGreaterThan(0);
  });

  it('Solar Birth: a Basic Pokémon onto the Bench, then up to 2 basic Energy cards onto it', () => {
    const s = setup(volcarona, plain, { energy: ['fire'] });
    const basic = card(basicMon);
    ash(s).deck.unshift(basic, card({ id: 'grass' }), card({ id: 'grass' }));
    let after = answer(attack(s, 0), { cardUid: basic.uid });
    after = takeAll(after, (id) => id === 'grass');
    expect([ash(after).bench[0]!.card.defId, ash(after).bench[0]!.energy.length]).toEqual(['test-basic', 2]);
  });

  it('Thunder Rod: the Lightning Energy cards among the top 4 attached, the rest shuffled back', () => {
    const s = setup(ampharosEX, plain, { energy: ['lightning'] });
    ash(s).deck.unshift(card({ id: 'lightning' }), card(item), card({ id: 'lightning' }), card({ id: 'water' }));
    // The two Lightning Energy cards are the same card: both are taken with no question (the same-card rule).
    let after = attack(s, 0);
    for (let i = 0; i < 2 && after.pendingChoice; i++) after = answer(after, { cardUid: ash(after).deck.find((c) => c.defId === 'lightning')!.uid });
    if (after.pendingChoice) after = answer(after, {});
    expect([ash(after).active!.energy.length, ash(after).deck.length, ash(after).discard.length]).toEqual([3, ash(s).deck.length - 2, 0]);
  });

  it('Exavolt: may do 50 more and Paralyze, with 30 to itself', () => {
    const after = attack(setup(mAmpharos, plain, { energy: ['lightning'] }), 0, { boost: true });
    expect([misty(after).active!.damage, misty(after).active!.condition, ash(after).active!.damage]).toEqual([170, 'paralyzed', 30]);
    expect(misty(attack(setup(mAmpharos, plain, { energy: ['lightning'] }), 0, { boost: false })).active!.damage).toBe(120);
  });

  it('Electric Mischief: a random card from the opponent\'s hand shuffled into their deck for each heads', () => {
    const s = flips(setup(rotom, plain, { energy: ['lightning'] }), true, true, false);
    misty(s).hand = [card(item), card(item), card(item)];
    expect(misty(attack(s, 0)).hand.filter((c) => c.defId === 'test-item').length).toBe(1);
  });

  it('Steaming Mad: 20 for each damage counter on it, then Confused; Crazy Hammer: 80 more with a Special Condition, which ends', () => {
    const s = setup(machamp, plain, { energy: ['fighting'] });
    ash(s).active!.damage = 50;
    const mad = attack(s, 0);
    expect([misty(mad).active!.damage, ash(mad).active!.condition]).toEqual([100, 'confused']);
    const h = setup(machamp, plain, { energy: ['fighting'] });
    ash(h).active!.burned = true;
    const hammer = attack(h, 1);
    expect([misty(hammer).active!.damage, !!ash(hammer).active!.burned]).toEqual([160, false]);
  });

  it('Entangling Control: a Benched Pokémon switched in and Confused', () => {
    const after = attack(setup(malamar, plain, { energy: ['darkness'], oppBench: [heavy] }), 0, { benchSlot: 0 });
    expect([misty(after).active!.card.defId, misty(after).active!.condition]).toEqual(['test-heavy', 'confused']);
  });

  it('Forbidden Iron Hammer: an Energy off the Defending Pokémon-EX only', () => {
    const s = setup(registeel, exHitter, { energy: ['psychic'] });
    misty(s).active!.energy = [card({ id: 'water' })];
    expect(misty(attack(s, 1)).active!.energy.length).toBe(0);
    const p = setup(registeel, plain, { energy: ['psychic'] });
    misty(p).active!.energy = [card({ id: 'water' })];
    expect(misty(attack(p, 1)).active!.energy.length).toBe(1);
  });

  it('Windy Mischief: all damage counters from a Benched Pokémon to the Defending Pokémon', () => {
    const s = setup(whimsicott, plain, { energy: ['psychic'], bench: [plain] });
    ash(s).bench[0]!.damage = 60;
    const after = attack(s, 0, { ownBenchSlot: 0 });
    expect([ash(after).bench[0]!.damage, misty(after).active!.damage]).toEqual([0, 60]);
  });

  it('Chaos Wheel: no Pokémon Tool, Special Energy or Stadium cards from the opponent\'s hand next turn', () => {
    const after = attack(setup(giratina, plain, { energy: ['psychic'] }), 0);
    expect(after.currentPlayer).toBe('misty');
    const t = hand(misty(after), luckyHelmet);
    expect(error(applyAction(after, 'misty', { type: 'PLAY_TRAINER', cardUid: t, choices: { target: 'active' } }))).toContain('Chaos Wheel');
    const st = hand(misty(after), fadedTown);
    expect(error(applyAction(after, 'misty', { type: 'PLAY_TRAINER', cardUid: st, choices: {} }))).toContain('Chaos Wheel');
    const e = hand(misty(after), { id: 'test-special' });
    expect(error(applyAction(after, 'misty', { type: 'ATTACH_ENERGY', cardUid: e, target: 'active' }))).toContain('Chaos Wheel');
    const w = hand(misty(after), { id: 'water' });
    expect(applyAction(after, 'misty', { type: 'ATTACH_ENERGY', cardUid: w, target: 'active' }).ok).toBe(true);
  });

  it('Liquid Blow: 20 for each Colorless in the Retreat Cost; Shining Breath: no Special Conditions next turn', () => {
    const after = attack(setup(goodra, plain, { energy: ['water'], oppBench: [heavy] }), 0, { oppTarget: 0 });
    expect(misty(after).bench[0]!.damage).toBe(60);
    const s = setup(goodra, plain, { energy: ['water'] });
    expect(ash(attack(s, 1)).active!.effects?.conditionProof).toBe(s.turn + 1);
  });

  it('Cyber Crush: every Special Energy card off each of the opponent\'s Pokémon; Slowing Beam: Graffiti', () => {
    const s = setup(porygonZ, plain, { energy: ['psychic'], oppBench: [plain] });
    misty(s).active!.energy = [card({ id: 'test-special' }), card({ id: 'water' })];
    misty(s).bench[0]!.energy = [card({ id: 'test-special' })];
    const after = attack(s, 0);
    expect([misty(after).active!.energy.map((e) => e.defId), misty(after).bench[0]!.energy.length]).toEqual([['water'], 0]);
    expect(misty(attack(setup(porygonZ, plain, { energy: ['psychic'] }), 1)).active!.effects?.graffiti).toBe(s.turn + 1);
  });

  it('Digital Reboot: Benched Pokémon devolved, as many times as the player likes, the cards into the hand', () => {
    const s = setup(rebootZ, plain, { energy: ['psychic'], bench: [evolvesMon, plain] });
    evolved(ash(s).bench[0]!, basicMon);
    let after = attack(s, 0);
    expect(after.pendingChoice).toMatchObject({ kind: 'devolveOwn', benchRepeat: true });
    expect(settles(after).length).toBeGreaterThan(0);
    after = answer(after, { target: 0 });
    expect([ash(after).bench[0]!.card.defId, ash(after).hand.some((c) => c.defId === 'test-evo'), !!after.pendingChoice]).toEqual(['test-basic', true, false]);
  });
});

describe('Abilities', () => {
  it('Irritating Pollen: neither player plays Item cards while it works', () => {
    const s = setup(plain, plain, { oppBench: [vileplume] });
    stadium(s, fadedTown);
    expect(error(applyAction(s, 'ash', { type: 'PLAY_TRAINER', cardUid: hand(ash(s), paintRoller), choices: {} }))).toContain('Irritating Pollen');
    const free = setup(plain, plain);
    stadium(free, fadedTown);
    const after = play(free, hand(ash(free), paintRoller));
    expect([after.stadium ?? null, ash(after).hand.length]).toEqual([null, ash(free).hand.length]);
  });

  it('Poisonous Nest: both Active Pokémon but Grass ones are Poisoned', () => {
    const after = use(setup(ariados, plain), 'active');
    expect([!!misty(after).active!.poison, !!ash(after).active!.poison]).toEqual([true, false]);
  });

  it('Flare Effect: the player\'s Stage 1 Pokémon are Fire too; Double Type: Psychic and Fighting', () => {
    const s = setup(golurk, plain, { bench: [flareon, gyarados, plain] });
    const after = endTurn(s, 'ash');
    const types = (p: InPlayPokemon) => typesOf(inPlayDef(after.cards, p)).sort();
    expect(types(ash(after).bench[1]!)).toEqual(['fire', 'water']);
    expect(types(ash(after).bench[2]!)).toEqual(['colorless']);
    expect(types(ash(after).active!)).toEqual(['fighting', 'fire', 'psychic']);
  });

  it('Farewell Letter: Unown and its cards discarded from the Bench, a card drawn', () => {
    const s = setup(plain, plain, { bench: [unown] });
    const after = use(s, 0);
    expect([ash(after).bench[0], ash(after).discard.some((c) => c.defId === 'xy7-30'), ash(after).hand.length]).toEqual([null, true, ash(s).hand.length + 1]);
    expect(applyAction(setup(unown, plain), 'ash', { type: 'USE_POWER', source: 'active', choices: {} }).ok).toBe(false);
  });

  it('Scoundrel Ring: benched from the hand, up to 3 Pokémon-EX but Hoopa-EX from the deck', () => {
    const s = setup(plain, plain);
    const ex = card(exHitter);
    ash(s).deck.unshift(card(hoopa), ex);
    ash(s).deck.unshift(card(megaHitter));
    const after = act(s, 'ash', { type: 'PLAY_BENCH', cardUid: hand(ash(s), hoopa), slot: 0 });
    expect(after.pendingChoice).toMatchObject({ kind: 'pickFromDeck', filter: 'pokemonEXExcept', name: 'Hoopa-EX', count: 3 });
    const done = takeAll(after, (id) => id === 'test-ex' || id === 'test-mega');
    expect([ash(done).hand.some((c) => c.uid === ex.uid), ash(done).hand.some((c) => c.defId === 'xyp-XY71')]).toEqual([true, false]);
  });

  it('Magnetic Warp: the player switches, then the opponent does', () => {
    const after = use(setup(metagross, plain, { bench: [plain], oppBench: [heavy, plain] }), 'active', { to: 0 });
    expect(ash(after).active!.card.defId).toBe('test-plain');
    expect(after.pendingChoice).toMatchObject({ player: 'misty', kind: 'switchIn' });
    const one = use(setup(metagross, plain, { bench: [plain], oppBench: [heavy] }), 'active', { to: 0 });
    expect(misty(one).active!.card.defId).toBe('test-heavy');
  });

  it('Bright Heal: 20 off each of the player\'s Pokémon, only with damage to heal', () => {
    const s = setup(gardevoir, plain, { bench: [plain] });
    ash(s).active!.damage = 30;
    ash(s).bench[0]!.damage = 10;
    const after = use(s, 'active');
    expect([ash(after).active!.damage, ash(after).bench[0]!.damage]).toEqual([10, 0]);
    expect(applyAction(setup(gardevoir, plain), 'ash', { type: 'USE_POWER', source: 'active', choices: {} }).ok).toBe(false);
  });

  it('Renegade Pulse: nothing from the opponent\'s Mega Evolution Pokémon\'s attacks', () => {
    expect(misty(attack(setup(megaHitter, giratina, { energy: ['psychic'] }), 0)).active!.damage).toBe(0);
    expect(misty(attack(setup(exHitter, giratina, { energy: ['psychic'] }), 0)).active!.damage).toBe(50);
  });

  it('Water Down: a Water Energy card from the hand, a Goomy from the deck may go onto the Bench', () => {
    const s = setup(goomy, plain);
    ash(s).deck.unshift(card(goomy));
    // The one Goomy in the deck is taken with no question (the same-card rule: searches take the most).
    const after = act(s, 'ash', { type: 'ATTACH_ENERGY', cardUid: hand(ash(s), { id: 'water' }), target: 'active' });
    expect(ash(after).bench[0]?.card.defId).toBe('xy7-58');
    const f = setup(goomy, plain);
    ash(f).deck.unshift(card(goomy));
    const fire = act(f, 'ash', { type: 'ATTACH_ENERGY', cardUid: hand(ash(f), { id: 'fire' }), target: 'active' });
    expect([fire.pendingChoice, ash(fire).bench[0]]).toEqual([undefined, null]);
  });
});

describe('Trainers and Special Energy', () => {
  it('Ace Trainer: only with more Prize cards left; hands shuffled in, 6 and 3 drawn', () => {
    const s = setup(plain, plain);
    expect(applyAction(s, 'ash', { type: 'PLAY_TRAINER', cardUid: hand(ash(s), aceTrainer), choices: {} }).ok).toBe(false);
    const t = setup(plain, plain);
    misty(t).prizes = misty(t).prizes.slice(0, 2);
    const after = play(t, hand(ash(t), aceTrainer));
    expect([ash(after).hand.length, misty(after).hand.length]).toEqual([6, 3]);
  });

  it('Eco Arm and Energy Recycler: Pokémon Tool and basic Energy cards from the discard pile into the deck', () => {
    const s = setup(plain, plain);
    ash(s).discard.push(card(luckyHelmet), card({ id: 'grass' }));
    expect(play(s, hand(ash(s), ecoArm)).pendingChoice).toMatchObject({ kind: 'discardToDeck', filter: 'tool', count: 3 });
    expect(play(s, hand(ash(s), recycler)).pendingChoice).toMatchObject({ kind: 'discardToDeck', filter: 'basicEnergy', count: 5 });
    expect(applyAction(setup(plain, plain), 'ash', { type: 'PLAY_TRAINER', cardUid: hand(ash(s), ecoArm), choices: {} }).ok).toBe(false);
  });

  it('Faded Town: 2 damage counters on each Mega Evolution Pokémon between turns', () => {
    const s = setup(megaHitter, megaHitter, { bench: [plain] });
    stadium(s, fadedTown);
    const after = endTurn(s, 'ash');
    expect([ash(after).active!.damage, misty(after).active!.damage, ash(after).bench[0]!.damage]).toEqual([20, 20, 0]);
  });

  it('Forest of Giant Plants: a Grass Pokémon evolves the turn it was played', () => {
    const s = setup(grassBasic, plain, { bench: [basicMon] });
    stadium(s, giantPlants);
    ash(s).active!.playedTurn = s.turn;
    ash(s).bench[0]!.playedTurn = s.turn;
    expect(act(s, 'ash', { type: 'EVOLVE', cardUid: hand(ash(s), grassEvo), target: 'active' }).players.ash!.active!.card.defId).toBe('test-bloom');
    expect(applyAction(s, 'ash', { type: 'EVOLVE', cardUid: hand(ash(s), evolvesMon), target: 0 }).ok).toBe(false);
  });

  it('Hex Maniac: no Abilities until the end of the opponent\'s next turn', () => {
    const s = setup(gardevoir, plain);
    ash(s).active!.damage = 30;
    let after = play(s, hand(ash(s), hexManiac));
    expect(error(applyAction(after, 'ash', { type: 'USE_POWER', source: 'active', choices: {} }))).toContain('Hex Maniac');
    after = endTurn(endTurn(after, 'ash'), 'misty');
    expect(ash(use(after, 'active')).active!.damage).toBe(10);
  });

  it('Lucky Helmet: its Active Pokémon damaged by an attack, its player draws 2', () => {
    const s = setup(plain, plain, { energy: ['grass'] });
    tool(misty(s).active!, luckyHelmet);
    const helmet = misty(attack(s, 0)).hand.length;
    const bare = misty(attack(setup(plain, plain, { energy: ['grass'] }), 0)).hand.length;
    expect(helmet - bare).toBe(2);
  });

  it('Dangerous Energy: 2 damage counters on the Pokémon-EX whose attack damages it', () => {
    const s = setup(exHitter, darkMon, { energy: ['grass'] });
    misty(s).active!.energy = [card(dangerous)];
    expect(ash(attack(s, 0)).active!.damage).toBe(20);
    const p = setup(plain, darkMon, { energy: ['grass'] });
    misty(p).active!.energy = [card(dangerous)];
    expect(ash(attack(p, 0)).active!.damage).toBe(0);
  });

  it('Flash Energy: its Lightning Pokémon has no Weakness', () => {
    const s = setup(plain, zapMon, { energy: ['grass'] });
    misty(s).active!.energy = [card(flash)];
    expect(misty(attack(s, 0)).active!.damage).toBe(50);
    expect(misty(attack(setup(plain, zapMon, { energy: ['grass'] }), 0)).active!.damage).toBe(100);
  });

  it('Ampharos Spirit Link: becoming M Ampharos-EX doesn\'t end the turn', () => {
    const s = setup(ampharosEX, plain);
    tool(ash(s).active!, ampharosLink);
    const after = act(s, 'ash', { type: 'EVOLVE', cardUid: hand(ash(s), mAmpharos), target: 'active' });
    expect([ash(after).active!.card.defId, after.currentPlayer]).toEqual(['xy7-28', 'ash']);
  });
});

describe('θ Stop (an Ancient Trait)', () => {
  it("an opponent's Ability's Special Condition, switch and damage bonus do nothing to it", () => {
    const nest = use(setup(ariados, stopMon), 'active');
    expect(!!misty(nest).active!.poison).toBe(false);
    const warp = use(setup(metagross, stopMon, { bench: [plain], oppBench: [heavy] }), 'active', { to: 0 });
    expect([ash(warp).active!.card.defId, misty(warp).active!.card.defId, misty(warp).bench[0]!.card.defId]).toEqual(['test-plain', 'test-stop', 'test-heavy']);
    expect(misty(attack(setup(sapSipper, grassStop, { energy: ['psychic'] }), 0)).active!.damage).toBe(50);
    expect(misty(attack(setup(sapSipper, grassWall, { energy: ['psychic'] }), 0)).active!.damage).toBe(90);
  });

  it("the opponent's Garbotoxin doesn't switch off its own Ability (Golurk's Double Type)", () => {
    const s = setup(plain, golurk, { bench: [garbodor] });
    tool(ash(s).bench[0]!, luckyHelmet);
    const after = endTurn(s, 'ash');
    expect(typesOf(inPlayDef(after.cards, misty(after).active!)).sort()).toEqual(['fighting', 'psychic']);
  });
});

describe('θ Stop: the opponent’s Abilities that react, work between turns or on a Knock Out, and passive ones', () => {
  it('Cursed Body (on damage) and Spiteful Spirit (on a Knock Out) do nothing to a θ Stop attacker', () => {
    expect(ash(attack(setup(stopHitter, cursedBody, { energy: ['grass'] }), 0)).active!.condition ?? null).toBe(null);
    expect(ash(attack(setup(plain, cursedBody, { energy: ['grass'] }), 0)).active!.condition).toBe('confused');
    const s = setup(stopHitter, spiteful, { energy: ['grass'] });
    misty(s).active!.damage = 90;
    const ko = attack(s, 0);
    expect([ash(ko).active!.condition ?? null, !!ash(ko).active!.poison]).toEqual([null, false]);
  });

  it('Sand Slammer (between turns) puts no counter on it', () => {
    const after = endTurn(setup(flygon, stopMon, { oppBench: [plain] }), 'ash');
    expect([misty(after).active!.damage, misty(after).bench[0]!.damage]).toEqual([0, 10]);
  });

  it('a Benched Pokémon’s damage bonus (Ancient Scream) and Tool Concealment don’t reach it', () => {
    expect(misty(attack(setup(plain, stopMon, { energy: ['grass'], bench: [aerodactyl] }), 0)).active!.damage).toBe(50);
    expect(misty(attack(setup(plain, plain, { energy: ['grass'], bench: [aerodactyl] }), 0)).active!.damage).toBe(60);
    const s = setup(stopHitter, plain, { energy: ['grass'], oppBench: [concealer] });
    tool(ash(s).active!, muscleBand);
    // An action first, so Tool Concealment's muting is worked out (refreshHideout).
    const refreshed = (x: GameState) => act(x, 'ash', { type: 'ATTACH_ENERGY', cardUid: hand(ash(x), { id: 'grass' }), target: 'active' });
    expect(misty(attack(refreshed(s), 0)).active!.damage).toBe(70);
    const c = setup(plain, plain, { energy: ['grass'], oppBench: [concealer] });
    tool(ash(c).active!, muscleBand);
    expect(misty(attack(refreshed(c), 0)).active!.damage).toBe(50);
  });

  it('Heal Block, Stickiness, Poison Barrier, Ancient Power, Cursed Glare and Electromagnetic Wall don’t reach it', () => {
    const h = setup(gardevoir, plain, { bench: [stopMon], oppBench: [bronzong] });
    ash(h).active!.damage = 30;
    ash(h).bench[0]!.damage = 30;
    const healed = use(h, 'active');
    expect([ash(healed).active!.damage, ash(healed).bench[0]!.damage]).toEqual([30, 10]);
    const r = setup(stopMon, plain, { oppBench: [stickiness] });
    const base = setup(stopMon, plain);
    expect(retreatCost(ash(r).active!, r.cards, [ash(r), misty(r)])).toBe(retreatCost(ash(base).active!, base.cards, [ash(base), misty(base)]));
    const taxed = setup(plain, plain, { oppBench: [stickiness] });
    expect(retreatCost(ash(taxed).active!, taxed.cards, [ash(taxed), misty(taxed)])).toBe(retreatCost(ash(base).active!, base.cards, [ash(base), misty(base)]) + 1);
    const p = setup(stopMon, plain, { oppBench: [dragalge] });
    ash(p).active!.poison = 10;
    expect(poisonBarred([ash(p), misty(p)], p.cards)).toBe(null);
    const q = setup(plain, plain, { oppBench: [dragalge] });
    ash(q).active!.poison = 10;
    expect(poisonBarred([ash(q), misty(q)], q.cards)).toBe('Poison Barrier');
    const e = setup(stopMon, plain, { bench: [basicMon], oppBench: [archeops] });
    expect(act(e, 'ash', { type: 'EVOLVE', cardUid: hand(ash(e), stopEvo), target: 'active' }).players.ash!.active!.card.defId).toBe('test-stop-evo');
    expect(applyAction(e, 'ash', { type: 'EVOLVE', cardUid: hand(ash(e), evolvesMon), target: 0 }).ok).toBe(false);
    const g = setup(stopMon, froslass, { bench: [plain] });
    expect(applyAction(g, 'ash', { type: 'ATTACH_ENERGY', cardUid: hand(ash(g), { id: 'test-special' }), target: 'active' }).ok).toBe(true);
    expect(applyAction(g, 'ash', { type: 'ATTACH_ENERGY', cardUid: hand(ash(g), { id: 'test-special' }), target: 0 }).ok).toBe(false);
    const w = setup(stopMon, emWall);
    expect(ash(act(w, 'ash', { type: 'ATTACH_ENERGY', cardUid: hand(ash(w), { id: 'water' }), target: 'active' })).active!.damage).toBe(0);
    const v = setup(plain, emWall);
    expect(ash(act(v, 'ash', { type: 'ATTACH_ENERGY', cardUid: hand(ash(v), { id: 'water' }), target: 'active' })).active!.damage).toBe(30);
  });
});

describe('θ Double (an Ancient Trait)', () => {
  it('up to 2 Pokémon Tools, both working', () => {
    const s = setup(doubleMon, plain, { energy: ['grass'] });
    let after = play(s, hand(ash(s), muscleBand), { target: 'active' });
    after = play(after, hand(ash(after), muscleBand), { target: 'active' });
    expect(ash(after).active!.attached!.filter((a) => a.tool).length).toBe(2);
    expect(applyAction(after, 'ash', { type: 'PLAY_TRAINER', cardUid: hand(ash(after), luckyHelmet), choices: { target: 'active' } }).ok).toBe(false);
    expect(misty(attack(after, 0)).active!.damage).toBe(90);
    expect(applyAction(s, 'ash', { type: 'PLAY_TRAINER', cardUid: hand(ash(s), muscleBand), choices: { target: 'active' } }).ok).toBe(true);
    const one = setup(plain, plain);
    tool(ash(one).active!, luckyHelmet);
    expect(applyAction(one, 'ash', { type: 'PLAY_TRAINER', cardUid: hand(ash(one), muscleBand), choices: { target: 'active' } }).ok).toBe(false);
  });

  it("without it, Pokémon Tools are discarded down to 1, the owner's pick", () => {
    const s = setup(plain, plain);
    tool(ash(s).active!, luckyHelmet);
    tool(ash(s).active!, muscleBand);
    let after = act(s, 'ash', { type: 'ATTACH_ENERGY', cardUid: hand(ash(s), { id: 'grass' }), target: 'active' });
    expect(after.pendingChoice).toMatchObject({ player: 'ash', kind: 'toolOverflow', target: 'active' });
    expect(settles(after).length).toBeGreaterThan(0);
    after = answer(after, { cardUid: ash(after).active!.attached![0]!.card.uid });
    expect([ash(after).active!.attached!.map((a) => a.card.defId), !!after.pendingChoice]).toEqual([['xy1-121'], false]);
  });
});

describe('θ Max (an Ancient Trait)', () => {
  it('a Pokémon that becomes one is healed of all its damage', () => {
    const s = setup(kyogre, plain);
    ash(s).active!.damage = 90;
    const after = act(s, 'ash', { type: 'EVOLVE', cardUid: hand(ash(s), primal), target: 'active' });
    expect([ash(after).active!.card.defId, ash(after).active!.damage]).toEqual(['test-primal', 0]);
  });
});
