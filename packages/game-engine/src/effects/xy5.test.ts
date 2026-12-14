import { describe, expect, it } from 'vitest';
import type { CardDef, EnergyType, PokemonCardDef } from '../cards.js';
import { applyAction, type GameState, type InPlayPokemon, type PlayerState } from '../index.js';
import { baseUid } from '../status.js';
import { act, attack, C, duel, F, FI, flips, G, L, mon, settles, W } from './test-kit.js';

// Primal Clash (README: Generation 6): its attacks (its own and the XY wordings it's the first to use), Abilities, Trainers
// and Special Energy. The cards are set up here (not in test-kit's BY_NAME): `setup` puts them into a duel's library.
const D: EnergyType = 'darkness';
const M: EnergyType = 'metal';
const Y: EnergyType = 'fairy';
const ash = (s: GameState) => s.players.ash!;
const misty = (s: GameState) => s.players.misty!;

const LIB: Record<string, CardDef> = {};
const def = <T extends CardDef>(d: T) => ((LIB[d.id] = d), d);
const trainer = (id: string, name: string, extra: object = {}) => def({ id, kind: 'trainer', name, imageUrl: null, text: '', ...extra });
const power = (name: string) => ({ power: { name, text: '' } });

const beedrill = def(mon('xy5-3', 'Beedrill', G, 120, [['Allergic Shock', [C], 0], ['Hit', [C], 10]], { stage: 'stage2' }));
const sceptile = def(mon('xy5-8', 'Sceptile', G, 130, [], { stage: 'stage2', ...power('Nurture and Heal') }));
const sceptile2 = def(mon('xy5-9', 'Sceptile', G, 140, [['Power Poison', [C], 120]], { stage: 'stage2' }));
const ludicolo = def(mon('xy5-12', 'Ludicolo', G, 130, [], { stage: 'stage2', ...power('Captivating Rhythm') }));
const masquerain = def(mon('xy5-14', 'Masquerain', G, 80, [['Spiral Gyration', [C], 0]], { stage: 'stage1' }));
const ninetales = def(mon('xy5-21', 'Ninetales', F, 90, [], { stage: 'stage1', ...power('Barrier Shrine') }));
const slugma = def(mon('xy5-22', 'Slugma', F, 70, [['Grass Fire', [C], 0]]));
const torchic = def(mon('xy5-26', 'Torchic', F, 50, [['Flare Bonus', [C], 0]]));
const blaziken = def(mon('xy5-28', 'Blaziken', F, 140, [['Spreading Flames', [C], 0]], { stage: 'stage2' }));
const swampert = def(mon('xy5-36', 'Swampert', W, 140, [], { stage: 'stage2', ...power('Diving Search') }));
const wailord = def(mon('xy5-38', 'Wailord-EX', W, 250, [], { pokemonEX: true, ...power('Water Veil') }));
const feebas = def(mon('test-feebas', 'Feebas', W, 30, []));
const milotic = def(mon('xy5-44', 'Milotic', W, 110, [], { stage: 'stage1', evolvesFrom: 'Feebas', ...power('Sparkling Ripples') }));
const huntail = def(mon('xy5-50', 'Huntail', W, 100, [['Powerful Storm', [C], 20]], { stage: 'stage1' }));
const kyogreEX = def(mon('xyp-XY41', 'Kyogre-EX', W, 180, [['Giant Whirlpool', [C], 140]], { pokemonEX: true }));
const primalKyogre = def(mon('xy5-55', 'Primal Kyogre-EX', W, 240, [['Tidal Storm', [C], 150]], { stage: 'mega', evolvesFrom: 'Kyogre-EX', pokemonEX: true }));
const manaphy = def(mon('xy5-56', 'Manaphy', W, 70, [['Life Saver', [C], 0]]));
const manectric = def(mon('xy5-61', 'Manectric', L, 100, [['Electric Shock', [C], 70]], { stage: 'stage1' }));
const eelektross = def(mon('xy5-65', 'Eelektross', L, 140, [['Electricannon', [C], 80]], { stage: 'stage2', ...power('Energy Connect') }));
const rockShower = def(mon('xy5-76', 'Rhyperior', FI, 150, [['Rock Shower', [C], 0]], { stage: 'stage2' }));
const rhyperior = def(mon('xy5-77', 'Rhyperior', FI, 160, [], { stage: 'stage2', ...power('Rock Wall') }));
const solrock = def(mon('xy5-83', 'Solrock', FI, 80, [['Solar Generator', [C], 0]]));
const hippowdon = def(mon('xy5-88', 'Hippowdon', FI, 130, [['Resistance Desert', [C], 60]], { stage: 'stage1' }));
const sharpedo = def(mon('xy5-91', 'Sharpedo-EX', D, 170, [['Hunt', [C], 0], ['Jagged Fang', [C], 100]], { pokemonEX: true }));
const corphish = def(mon('test-corphish', 'Corphish', W, 60, []));
const crawdaunt = def(mon('xy5-92', 'Crawdaunt', D, 90, [], { stage: 'stage1', evolvesFrom: 'Corphish', ...power('Unruly Claw') }));
const mAggron = def(mon('xy5-94', 'M Aggron-EX', M, 240, [['Megaton Slam', [C], 120]], { stage: 'mega', evolvesFrom: 'Aggron-EX', pokemonEX: true }));
const doublade = def(mon('xy5-99', 'Doublade', M, 80, [['False Swipe', [C], 0]], { stage: 'stage1' }));
const aegislash = def(mon('xy5-100', 'Aegislash', M, 140, [], { stage: 'stage2', ...power('Miracle Guard') }));
const mrMime = def(mon('xy5-101', 'Mr. Mime', Y, 80, [['Trick', [C], 0]]));
const flygon = def(mon('xy5-110', 'Flygon', 'dragon' as EnergyType, 140, [], { stage: 'stage2', ...power('Sand Flap') }));
const bouffalant = def(mon('xy5-119', 'Bouffalant', C, 110, [['Hit', [C], 50]], power('Sap Sipper')));
const bunnelby = def(mon('xy5-121', 'Bunnelby', C, 60, [['Rototiller', [C], 0]]));
const target = def(mon('test-target', 'Target', W, 200, [], { weakness: { type: W, multiplier: 2 } }));
const plain = def(mon('test-plain', 'Plain', C, 300, [['Plain Hit', [C], 50]]));
const hitter = def(mon('test-hitter', 'Hitter', W, 200, [['Hit', [C], 50]]));
const grassMon = def(mon('test-grass', 'Leafy', G, 200, []));
const exTarget = def(mon('test-ex', 'Target-EX', C, 180, [['Big Hit', [C], 50]], { pokemonEX: true }));
const metalPoke = def(mon('test-metal-mon', 'Steelix', M, 200, []));
const fairyPoke = def(mon('test-fairy-mon', 'Togekiss', Y, 200, []));
const blastoise = def(mon('test-blastoise', 'Blastoise', W, 140, [], { stage: 'stage2', evolvesFrom: 'Wartortle' }));
const oldMon = def(mon('test-old', 'Oldmon', C, 60, [['Old Hit', [C], 30]]));
const newMon = def(mon('test-new', 'Newmon', C, 100, [['New Hit', [C], 10]], { stage: 'stage1', evolvesFrom: 'Oldmon' }));
def({ id: 'test-special', kind: 'energy', name: 'Double Colorless Energy', imageUrl: null, energyType: C, amount: 2, basic: false });
const shield = def({ id: 'xy5-143', kind: 'energy', name: 'Shield Energy', imageUrl: null, energyType: M, basic: false });
const wonder = def({ id: 'xy5-144', kind: 'energy', name: 'Wonder Energy', imageUrl: null, energyType: Y, basic: false });
const acroBike = trainer('xy5-122', 'Acro Bike');
const archie = trainer('xy5-124', "Archie's Ace in the Hole");
const birch = trainer('xy5-134', "Professor Birch's Observations");
const repeatBall = trainer('xy5-136', 'Repeat Ball');
const roughSeas = trainer('xy5-137', 'Rough Seas');
const scorched = trainer('xy5-138', 'Scorched Earth');
const shrine = trainer('xy5-139', 'Shrine of Memories');
const silentLab = trainer('xy5-140', 'Silent Lab');
const teammates = trainer('xy5-141', 'Teammates');
const policy = trainer('xy5-142', 'Weakness Policy');
const freshWater = trainer('xy5-129', 'Fresh Water Set');
const trickCoin = trainer('xy4-108', 'Trick Coin');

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
const answer = (s: GameState, a: object, player = 'ash') => act(s, player, { type: 'RESOLVE_CHOICE', ...a });

describe('XY wordings (XY_TEMPLATES)', () => {
  it('Grass Fire: a Grass Energy off the Defending Pokémon', () => {
    const s = setup(slugma, target, { energy: ['fire'] });
    misty(s).active!.energy = [card({ id: 'grass' }), card({ id: 'water' })];
    expect(misty(attack(s, 0)).active!.energy.map((e) => e.defId)).toEqual(['water']);
  });

  it('Powerful Storm: 20 for each Energy attached to all of the player\'s Pokémon', () => {
    const s = setup(huntail, plain, { energy: ['water'], bench: [hitter] });
    ash(s).bench[0]!.energy = [card({ id: 'water' }), card({ id: 'test-special' })];
    // 1 + 1 + 2 (Double Colorless Energy provides 2).
    expect(misty(attack(s, 0)).active!.damage).toBe(80);
  });

  it('Electricannon: all its Lightning Energy may be discarded for 50 more', () => {
    const s = setup(eelektross, plain, { energy: ['lightning', 'lightning', 'fire'] });
    const after = attack(s, 0, { boost: true });
    expect([misty(after).active!.damage, ash(after).active!.energy.map((e) => e.defId)]).toEqual([130, ['fire']]);
    expect(misty(attack(s, 0, { boost: false })).active!.damage).toBe(80);
  });

  it('Rock Shower: 3 coins, 20 for each heads to each of the opponent\'s Pokémon', () => {
    const after = attack(flips(setup(rockShower, plain, { energy: ['fighting'], oppBench: [plain] }), true, true, false), 0);
    expect([misty(after).active!.damage, misty(after).bench[0]!.damage]).toEqual([40, 40]);
  });

  it('Resistance Desert: attacks by the opponent\'s Pokémon-EX do nothing to it next turn', () => {
    const s = setup(hippowdon, exTarget, { energy: ['fighting'] });
    misty(s).active!.energy = [card({ id: 'water' })];
    const after = attack(s, 0);
    expect(ash(after).active!.effects?.pokemonEXShield).toBe(4);
    expect(ash(attack(after, 0, {}, 'misty')).active!.damage).toBe(0);
    const plainHit = setup(hippowdon, plain, { energy: ['fighting'] });
    misty(plainHit).active!.energy = [card({ id: 'water' })];
    expect(ash(attack(attack(plainHit, 0), 0, {}, 'misty')).active!.damage).toBe(50);
  });

  it('Hunt: one of the opponent\'s Benched Pokémon switched in, then 30 to it; Jagged Fang: an Energy off each Active Pokémon', () => {
    const s = setup(sharpedo, target, { energy: ['fire'], oppBench: [plain] });
    const hunted = attack(s, 0, { benchSlot: 0 });
    expect([misty(hunted).active!.card.defId, misty(hunted).active!.damage, misty(hunted).bench[0]!.damage]).toEqual(['test-plain', 30, 0]);
    misty(s).active!.energy = [card({ id: 'water' })];
    const fang = attack(s, 1);
    expect([ash(fang).active!.energy.length, misty(fang).active!.energy.length]).toEqual([0, 0]);
  });

  it('Solar Generator: up to 2 Special Energy cards from the deck', () => {
    const s = setup(solrock, target, { energy: ['fighting'] });
    ash(s).deck.unshift(card({ id: 'test-special' }), card(shield));
    const after = attack(s, 0);
    expect(after.pendingChoice).toMatchObject({ kind: 'pickFromDeck', filter: 'specialEnergy', count: 2 });
    expect(settles(after).length).toBeGreaterThan(0);
  });
});

describe('attacks', () => {
  it('Allergic Shock: damaged by an attack during the player\'s next turn, the Defending Pokémon is Knocked Out', () => {
    const s = setup(beedrill, plain, { energy: ['grass'], oppBench: [hitter] });
    const after = attack(s, 0);
    expect(misty(after).active!.effects?.allergicShock).toBe(5);
    const next = act(after, 'misty', { type: 'END_TURN' });
    const hit = attack(next, 1);
    expect(misty(hit).discard.some((c) => c.defId === 'test-plain')).toBe(true);
  });

  it('Power Poison: an Energy discarded from it, the Defending Pokémon Poisoned; Spiral Gyration: Confused, then a switch', () => {
    const p = attack(setup(sceptile2, plain, { energy: ['grass', 'grass'] }), 0);
    expect([ash(p).active!.energy.length, misty(p).active!.poison]).toEqual([1, 10]);
    const g = attack(setup(masquerain, plain, { energy: ['grass'], bench: [hitter] }), 0, { ownBenchSlot: 0 });
    expect([misty(g).active!.condition, ash(g).active!.card.defId]).toEqual(['confused', 'test-hitter']);
  });

  it('Flare Bonus: a Fire Energy card from the hand discarded, 2 cards drawn', () => {
    const s = setup(torchic, plain, { energy: ['fire'] });
    ash(s).hand = [card({ id: 'fire' })];
    const after = attack(s, 0);
    expect([ash(after).hand.length, ash(after).discard.length]).toEqual([2, 1]);
  });

  it('Spreading Flames: 3 Fire Energy cards from the discard pile onto the player\'s Pokémon, as they like', () => {
    const s = setup(blaziken, plain, { energy: ['fire'], bench: [hitter] });
    ash(s).discard = [card({ id: 'fire' }), card({ id: 'fire' }), card({ id: 'fire' }), card({ id: 'water' })];
    let after = attack(s, 0);
    // The Fire Energy cards are the same card: each is taken with no question, then its Pokémon clicked.
    for (const to of ['active', 0, 0] as const) {
      expect(after.pendingChoice).toMatchObject({ kind: 'attachCard' });
      if (to === 'active') expect(settles(after).length).toBeGreaterThan(0);
      after = answer(after, { target: to });
    }
    expect([ash(after).active!.energy.length, ash(after).bench[0]!.energy.length, ash(after).discard.map((c) => c.defId), after.pendingChoice]).toEqual([2, 2, ['water'], undefined]);
  });

  it('Giant Whirlpool: 2 Water Energy back to the hand; Tidal Storm: 2 Energy to a Benched Pokémon, 30 to each Benched Pokémon-EX', () => {
    const k = attack(setup(kyogreEX, plain, { energy: ['water', 'water', 'water'] }), 0);
    expect([ash(k).active!.energy.length, ash(k).hand.filter((c) => c.defId === 'water').length]).toEqual([1, 2]);
    const s = setup(primalKyogre, plain, { energy: ['water', 'water', 'fire'], bench: [hitter], oppBench: [exTarget, plain] });
    const uids = ash(s).active!.energy.slice(0, 2).map((e) => e.uid);
    const after = attack(s, 0, { energyUids: uids, ownBenchSlot: 0 });
    expect([ash(after).active!.energy.length, ash(after).bench[0]!.energy.length, misty(after).bench[0]!.damage, misty(after).bench[1]!.damage, misty(after).active!.damage]).toEqual([1, 2, 30, 0, 150]);
  });

  it('Life Saver: 2 Water Pokémon from the discard pile into the hand', () => {
    const s = setup(manaphy, plain, { energy: ['water'] });
    ash(s).discard = [card(hitter), card(blastoise), card(plain)];
    const after = attack(s, 0);
    expect(after.pendingChoice).toMatchObject({ kind: 'discardToHand', filter: 'waterPokemon', count: 2, exact: true });
    expect(settles(after).length).toBeGreaterThan(0);
  });

  it('Electric Shock: every Lightning Energy discarded, the Defending Pokémon Paralyzed', () => {
    const after = attack(setup(manectric, plain, { energy: ['lightning', 'lightning', 'fire'] }), 0);
    expect([ash(after).active!.energy.map((e) => e.defId), misty(after).active!.condition]).toEqual([['fire'], 'paralyzed']);
  });

  it('Megaton Slam: no flip, 120; heads, 240; tails, 120 and 20 to each of the player\'s Benched Pokémon', () => {
    const s = setup(mAggron, plain, { energy: ['fire'], bench: [hitter] });
    expect(misty(attack(s, 0, { boost: false })).active!.damage).toBe(120);
    expect(misty(attack(flips(s, true), 0, { boost: true })).active!.damage).toBe(240);
    const tails = attack(flips(s, false), 0, { boost: true });
    expect([misty(tails).active!.damage, ash(tails).bench[0]!.damage]).toEqual([120, 20]);
  });

  it('False Swipe: heads, damage counters until the Defending Pokémon has 10 HP left', () => {
    const s = setup(doublade, plain, { energy: ['fire'] });
    misty(s).active!.damage = 50;
    expect(misty(attack(flips(s, true), 0)).active!.damage).toBe(290);
    expect(misty(attack(flips(s, false), 0)).active!.damage).toBe(50);
  });

  it('Trick: a Pokémon Tool moved to another of the same player\'s Pokémon with none', () => {
    const s = setup(mrMime, plain, { energy: ['fire'], bench: [hitter, hitter] });
    tool(ash(s).bench[0]!, trickCoin);
    const after = attack(s, 0, { ownTarget: 0, ownTo: 1 });
    expect([ash(after).bench[0]!.attached ?? [], ash(after).bench[1]!.attached?.length]).toEqual([[], 1]);
    tool(misty(s).active!, trickCoin);
    misty(s).bench[0] = poke(plain);
    // Both sides could: the side is asked first.
    expect(misty(attack(s, 0, { side: 'opponent', oppTarget: 'active', oppTo: 0 })).bench[0]!.attached?.length).toBe(1);
  });

  it('Rototiller: a card from the discard pile shuffled into the deck', () => {
    const s = setup(bunnelby, plain, { energy: ['fire'] });
    ash(s).discard = [card(hitter), card(plain)];
    const after = attack(s, 0, { discardUids: [ash(s).discard[0]!.uid] });
    expect([ash(after).discard.length, ash(after).deck.length]).toEqual([1, ash(s).deck.length + 1]);
  });
});

describe('Abilities', () => {
  it('Nurture and Heal: a Grass Energy card from the hand onto one of the player\'s Pokémon, 30 healed from it', () => {
    const s = setup(sceptile, plain);
    ash(s).active!.damage = 40;
    const after = use(s, 'active', { cardUid: hand(ash(s), { id: 'grass' }), to: 'active' });
    expect([ash(after).active!.energy.length, ash(after).active!.damage]).toEqual([1, 10]);
    expect(applyAction(after, 'ash', { type: 'USE_POWER', source: 'active', choices: { cardUid: hand(ash(after), { id: 'grass' }), to: 'active' } }).ok).toBe(false);
  });

  it('Captivating Rhythm: heads, one of the opponent\'s Benched Pokémon switched in', () => {
    const s = setup(ludicolo, target, { oppBench: [plain] });
    expect(misty(use(flips(s, true), 'active', { oppTo: 0 })).active!.card.defId).toBe('test-plain');
    expect(misty(use(flips(s, false), 'active', { oppTo: 0 })).active!.card.defId).toBe('test-target');
  });

  it('Barrier Shrine: neither player can play Stadium cards from the hand', () => {
    const s = setup(hitter, target, { oppBench: [ninetales] });
    expect(applyAction(s, 'ash', { type: 'PLAY_TRAINER', cardUid: hand(ash(s), roughSeas) }).ok).toBe(false);
    const free = setup(hitter, target);
    expect(play(free, hand(ash(free), roughSeas)).stadium?.card.defId).toBe('xy5-137');
  });

  it('Diving Search: a card from the deck put on top of it', () => {
    const s = setup(swampert, target);
    ash(s).deck.unshift(card(plain));
    const asked = use(s, 'active');
    expect(asked.pendingChoice).toMatchObject({ kind: 'pickFromDeck', filter: 'any', toTop: true });
    const after = answer(asked, { cardUid: ash(asked).deck.find((c) => c.defId === 'test-plain')!.uid });
    expect(ash(after).deck[0]!.defId).toBe('test-plain');
  });

  it('Water Veil: an Energy card from the hand attached to it removes its Special Conditions, unless Silent Lab is in play', () => {
    const s = setup(wailord, target);
    ash(s).active!.condition = 'asleep';
    expect(ash(act(s, 'ash', { type: 'ATTACH_ENERGY', cardUid: hand(ash(s), { id: 'water' }), target: 'active' })).active!.condition ?? null).toBe(null);
    stadium(s, silentLab);
    const lab = act(s, 'ash', { type: 'END_TURN' });
    const back = act(lab, 'misty', { type: 'END_TURN' });
    ash(back).active!.condition = 'asleep';
    expect(ash(act(back, 'ash', { type: 'ATTACH_ENERGY', cardUid: hand(ash(back), { id: 'water' }), target: 'active' })).active!.condition).toBe('asleep');
  });

  it('Sparkling Ripples: evolving from the hand, a card from the discard pile may go into the hand', () => {
    const s = setup(feebas, target);
    ash(s).discard = [card(hitter), card(plain)];
    const asked = act(s, 'ash', { type: 'EVOLVE', cardUid: hand(ash(s), milotic), target: 'active' });
    expect(asked.pendingChoice).toMatchObject({ kind: 'discardToHand', filter: 'any', count: 1 });
    expect(settles(asked).length).toBeGreaterThan(0);
  });

  it('Rock Wall: the opponent\'s attacks do 10 less to each of the player\'s Pokémon, after Weakness and Resistance', () => {
    expect(misty(attack(setup(hitter, target, { energy: ['water'], oppBench: [rhyperior] }), 0)).active!.damage).toBe(90);
    expect(misty(attack(setup(hitter, target, { energy: ['water'], oppBench: [rhyperior, rhyperior] }), 0)).active!.damage).toBe(80);
  });

  it('Unruly Claw: evolving from the hand, an Energy on the opponent\'s Active Pokémon may be discarded', () => {
    const s = setup(corphish, target);
    misty(s).active!.energy = [card({ id: 'water' }), card({ id: 'test-special' })];
    const asked = act(s, 'ash', { type: 'EVOLVE', cardUid: hand(ash(s), crawdaunt), target: 'active' });
    expect(asked.pendingChoice).toMatchObject({ kind: 'mayUse', power: 'unrulyClaw' });
    const yes = answer(asked, { count: 0 });
    expect(yes.pendingChoice).toMatchObject({ kind: 'removeEach' });
    expect(misty(answer(yes, { cardUid: misty(yes).active!.energy[1]!.uid })).active!.energy.map((e) => e.defId)).toEqual(['water']);
    expect(settles(asked).length).toBeGreaterThan(0);
  });

  it('Miracle Guard: none of the player\'s Pokémon has Weakness; Sap Sipper: 40 more to the opponent\'s Grass Pokémon', () => {
    expect(misty(attack(setup(hitter, target, { energy: ['water'], oppBench: [aegislash] }), 0)).active!.damage).toBe(50);
    expect(misty(attack(setup(bouffalant, grassMon, { energy: ['fire'] }), 0)).active!.damage).toBe(90);
    expect(misty(attack(setup(bouffalant, plain, { energy: ['fire'] }), 0)).active!.damage).toBe(50);
  });

  it('Sand Flap: the player picked shuffles their hand into their deck and draws 4', () => {
    const s = setup(flygon, target);
    misty(s).hand = [card(hitter)];
    expect(misty(use(s, 'active', { toSide: 'opp' })).hand).toHaveLength(4);
    expect(ash(use(s, 'active', { toSide: 'own' })).hand).toHaveLength(4);
  });

  it('Energy Connect: a basic Energy from a Benched Pokémon to the Active Pokémon, any number of times', () => {
    const s = setup(hitter, target, { bench: [eelektross] });
    ash(s).bench[0]!.energy = [card({ id: 'lightning' }), card({ id: 'lightning' })];
    const once = use(s, 0, { from: 0, energyUid: ash(s).bench[0]!.energy[0]!.uid });
    const twice = use(once, 0, { from: 0, energyUid: ash(once).bench[0]!.energy[0]!.uid });
    expect([ash(twice).active!.energy.length, ash(twice).bench[0]!.energy.length]).toEqual([2, 0]);
  });
});

describe('Trainers and Special Energy', () => {
  it('Acro Bike: one of the top 2 cards into the hand, the other discarded', () => {
    const s = setup(hitter, target);
    ash(s).deck.unshift(card(hitter), card(plain));
    const asked = play(s, hand(ash(s), acroBike));
    expect(asked.pendingChoice).toMatchObject({ kind: 'pickFromTop', take: 1 });
    const after = answer(asked, { cardUid: ash(asked).deck[1]!.uid });
    expect([ash(after).hand.length - ash(s).hand.length, ash(after).hand.at(-1)!.defId, ash(after).discard.map((c) => c.defId).filter((d) => d !== 'xy5-122')]).toEqual([0, 'test-plain', ['test-hitter']]);
  });

  it('Archie\'s Ace in the Hole: only as the last card in the hand; a Water Pokémon from the discard pile onto the Bench, then 5 cards', () => {
    const s = setup(hitter, target);
    ash(s).discard = [card(blastoise), card(hitter), card(plain)];
    ash(s).hand = [card(hitter)];
    expect(applyAction(s, 'ash', { type: 'PLAY_TRAINER', cardUid: hand(ash(s), archie) }).ok).toBe(false);
    ash(s).hand = [];
    const asked = play(s, hand(ash(s), archie));
    expect(asked.pendingChoice).toMatchObject({ kind: 'discardToBench', filter: 'typedPokemon', type: 'water', thenDraw: 5 });
    const after = answer(asked, { cardUid: ash(asked).discard.find((c) => c.defId === 'test-blastoise')!.uid });
    expect([ash(after).bench[0]!.card.defId, ash(after).hand.length]).toEqual(['test-blastoise', 5]);
    expect(settles(asked).length).toBeGreaterThan(0);
  });

  it('Professor Birch\'s Observations: the hand shuffled into the deck; heads 7, tails 4', () => {
    const s = setup(hitter, target);
    ash(s).hand = [card(hitter)];
    const uid = hand(ash(s), birch);
    // The deck is shuffled before the coin: over a few seeds, both sizes come up.
    const sizes = new Set(Array.from({ length: 16 }, (_, seed) => ash(act({ ...s, rngState: seed }, 'ash', { type: 'PLAY_TRAINER', cardUid: uid })).hand.length));
    expect([...sizes].sort()).toEqual([4, 7]);
  });

  it('Repeat Ball: a Pokémon with the name of one in play; Teammates: only after a Knock Out last turn', () => {
    const s = setup(hitter, target, { bench: [plain] });
    ash(s).deck.unshift(card(hitter), card(plain));
    expect(play(s, hand(ash(s), repeatBall)).pendingChoice).toMatchObject({ kind: 'pickFromDeck', filter: 'named', name: ['Hitter', 'Plain'] });
    const t = setup(hitter, target);
    expect(applyAction(t, 'ash', { type: 'PLAY_TRAINER', cardUid: hand(ash(t), teammates) }).ok).toBe(false);
    ash(t).knockedOutTurn = t.turn - 1;
    ash(t).deck.unshift(card(plain));
    expect(play(t, hand(ash(t), teammates)).pendingChoice).toMatchObject({ kind: 'pickFromDeck', filter: 'any', count: 2 });
  });

  it('Fresh Water Set: 20 healed from each of the player\'s Pokémon; Rough Seas: 30 from each Water and Lightning Pokémon, once a turn', () => {
    const s = setup(hitter, target, { bench: [plain] });
    ash(s).active!.damage = 50;
    ash(s).bench[0]!.damage = 10;
    const fresh = play(s, hand(ash(s), freshWater));
    expect([ash(fresh).active!.damage, ash(fresh).bench[0]!.damage]).toEqual([30, 0]);
    stadium(s, roughSeas);
    const seas = act(s, 'ash', { type: 'USE_STADIUM' });
    expect([ash(seas).active!.damage, ash(seas).bench[0]!.damage]).toEqual([20, 10]);
    expect(applyAction(seas, 'ash', { type: 'USE_STADIUM' }).ok).toBe(false);
  });

  it('Scorched Earth: a Fire or Fighting Energy card from the hand discarded, 2 cards drawn', () => {
    const s = setup(hitter, target);
    stadium(s, scorched);
    ash(s).hand = [card({ id: 'water' })];
    expect(applyAction(s, 'ash', { type: 'USE_STADIUM' }).ok).toBe(false);
    ash(s).hand = [card({ id: 'fire' }), card({ id: 'fighting' }), card({ id: 'water' })];
    const asked = act(s, 'ash', { type: 'USE_STADIUM' });
    expect(asked.pendingChoice).toMatchObject({ kind: 'discardFromHand', energyTypes: ['fire', 'fighting'] });
    const after = answer(asked, { cardUid: ash(asked).hand[1]!.uid });
    expect([ash(after).hand.length, ash(after).discard.map((c) => c.defId)]).toEqual([4, ['fighting']]);
    expect(settles(asked).length).toBeGreaterThan(0);
  });

  it('Shrine of Memories: an Evolved Pokémon can use the attacks of the cards it evolved from', () => {
    const s = setup(newMon, plain, { energy: ['fire'] });
    ash(s).active!.evolvedFrom = [card(oldMon)];
    expect(applyAction(s, 'ash', { type: 'ATTACK', attackIndex: 1 }).ok).toBe(false);
    stadium(s, shrine);
    expect(misty(attack(s, 1)).active!.damage).toBe(30);
  });

  it('Weakness Policy: its Pokémon has no Weakness', () => {
    const s = setup(hitter, target, { energy: ['water'] });
    tool(misty(s).active!, policy);
    expect(misty(attack(s, 0)).active!.damage).toBe(50);
  });

  it('Shield Energy: only on a Metal Pokémon, 10 less from the opponent\'s attacks; Wonder Energy: only on a Fairy Pokémon, no effects but damage', () => {
    const s = setup(hitter, metalPoke, { energy: ['water'] });
    misty(s).active!.energy = [card(shield)];
    expect(misty(attack(s, 0)).active!.damage).toBe(40);
    const w = setup(masquerain, fairyPoke, { energy: ['grass'] });
    misty(w).active!.energy = [card(wonder)];
    expect(misty(attack(w, 0)).active!.condition ?? null).toBe(null);
    const wrong = setup(hitter, target);
    expect(applyAction(wrong, 'ash', { type: 'ATTACH_ENERGY', cardUid: hand(ash(wrong), shield), target: 'active' }).ok).toBe(false);
    expect(applyAction(wrong, 'ash', { type: 'ATTACH_ENERGY', cardUid: hand(ash(wrong), wonder), target: 'active' }).ok).toBe(false);
  });
});
