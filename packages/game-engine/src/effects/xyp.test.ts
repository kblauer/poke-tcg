import { describe, expect, it } from 'vitest';
import { type CardDef, type PokemonCardDef } from '../cards.js';
import { applyAction, type GameState, type InPlayPokemon, type PlayerState } from '../index.js';
import { powerActive, powerError } from '../powers.js';
import { baseUid, inPlayDef } from '../status.js';
import { act, attack, C, duel, endTurn, F, flips, G, L, mon, P, settles, W } from './test-kit.js';

// XY Black Star Promos (README: Generation 6): their attacks, Abilities and Trainers. The cards are set up here (not in
// test-kit's BY_NAME): `setup` puts them into a duel's library.
const ash = (s: GameState) => s.players.ash!;
const misty = (s: GameState) => s.players.misty!;
const D = 'darkness' as const;
const M = 'metal' as const;

const LIB: Record<string, CardDef> = {};
const def = <T extends CardDef>(d: T) => ((LIB[d.id] = d), d);
const trainer = (id: string, name: string, extra: object = {}) => def({ id, kind: 'trainer', name, imageUrl: null, text: '', ...extra });
const power = (name: string) => ({ power: { name, text: '' } });

const honedge = def(mon('xyp-XY12', 'Honedge', M, 50, [['Swords Dance', [C], 0], ['Slash', [C], 20]]));
const delphox = def(mon('xyp-XY19', 'Delphox-EX', F, 170, [['Psybeam', [C], 20], ['Wonder Flare', [C], 80]], { pokemonEX: true }));
const darkrai = def(mon('xyp-XY22', 'Darkrai', D, 120, [['Hypnoblast', [C], 30], ['Deep Wind', [C], 60]]));
const shiftry = def(mon('xyp-XY23', 'Shiftry', G, 140, [['Whisk Away', [C], 30]], { stage: 'stage2' }));
const greninja = def(mon('xyp-XY24', 'Greninja', D, 130, [], { stage: 'stage2', evolvesFrom: 'Frogadier', ...power('Mist Concealment') }));
const frogadier = def(mon('test-frogadier', 'Frogadier', W, 80, [], { stage: 'stage1', evolvesFrom: 'Froakie' }));
const xerneas = def(mon('xyp-XY31', 'Xerneas', 'fairy', 130, [['Aurora Gain', [C], 50], ['Light of Life', [C], 80]]));
const yveltalEx = def(mon('test-yveltal-ex', 'Yveltal-EX', D, 170, [], { pokemonEX: true }));
const metagross = def(mon('xyp-XY34', 'Metagross-EX', M, 180, [['Magnetic Laser', [C], 20]], { pokemonEX: true }));
const ditto = def(mon('xyp-XY40', 'Ditto', C, 70, [['Stick On', [C], 10]], power('Metamorphosis Gene')));
const diancie = def(mon('xyp-XY44', 'M Diancie-EX', 'fairy', 190, [['Diamond Force', [C], 100]], { stage: 'mega', evolvesFrom: 'Diancie-EX', pokemonEX: true }));
const heliolisk = def(mon('xyp-XY47', 'Heliolisk', L, 90, [], { stage: 'stage1', ...power('Dry Skin') }));
const pangoro = def(mon('xyp-XY50', 'Pangoro', 'fighting', 100, [['Crazy Knuckle', [C], 80]], { stage: 'stage1', ...power('Benevolent Boss') }));
const malamar = def(mon('xyp-XY58', 'Malamar', D, 90, [['Conform', [C], 40]], { stage: 'stage1', ...power('Contrary') }));
const absolEx = def(mon('xyp-XY63', 'M Absol-EX', D, 210, [['Disaster Wing', [C], 80]], { stage: 'mega', evolvesFrom: 'Absol-EX', pokemonEX: true }));
const jirachi = def(mon('xyp-XY67', 'Jirachi', M, 60, [['Stardust', [C], 10]]));
const tyrantrum = def(mon('xyp-XY70', 'Tyrantrum-EX', 'dragon', 180, [['Dragon Impact', [C], 190]], { pokemonEX: true, ...power('Despotic Fang') }));
const regigigas = def(mon('xyp-XY82', 'Regigigas', C, 130, [], power('Earthen Awakening')));
const arceus = def(mon('xyp-XY83', 'Arceus', C, 120, [['Gather Light', [C], 0]]));
const hoopaEx = def(mon('xyp-XY85', 'Hoopa-EX', P, 140, [['Hyperspace Ring', [C], 0]], { pokemonEX: true }));
const sableye = def(mon('xyp-XY92', 'Sableye', P, 70, [['Energy Hunt', [C], 0]]));
const celebi = def(mon('xyp-XY93', 'Celebi', G, 70, [], power('Leap Through Time')));
const aurorus = def(mon('xyp-XY102', 'Aurorus-EX', W, 180, [], { pokemonEX: true, ...power('Frozen Charm') }));
const darkraiSleep = def(mon('xyp-XY114', 'Darkrai', D, 110, [['Dark Cutter', [C], 30], ['Abyssal Sleep', [C], 80]]));
const typeArceus = def(mon('xyp-XY116', 'Arceus', C, 130, [['Type Switch', [C], 0]]));
const keldeo = def(mon('xyp-XY118', 'Keldeo', W, 90, [['Sacred Sword', [C], 100]], power('Justified')));
const empoleon = def(mon('xyp-XY134', 'Empoleon BREAK', W, 170, [["Emperor's Command", [C], 30]], { stage: 'break', evolvesFrom: 'Empoleon' }));
const wobbuffet = def(mon('xyp-XY155', 'Wobbuffet BREAK', P, 140, [['Right Back at You', [C], 0]], { stage: 'break', evolvesFrom: 'Wobbuffet' }));
const beedrill = def(mon('xyp-XY157', 'Beedrill-EX', G, 160, [['Double Scrapper', [C], 0]], { pokemonEX: true }));
const mBeedrill = def(mon('xyp-XY158', 'M Beedrill-EX', G, 200, [['Hazard Stinger', [C], 40]], { stage: 'mega', evolvesFrom: 'Beedrill-EX', pokemonEX: true }));
const weezing = def(mon('xyp-XY163', 'Weezing', P, 100, [], { stage: 'stage1', retreatCost: 3, ...power('Levitate') }));
const magearna = def(mon('xyp-XY165', 'Magearna', M, 90, [['Prismatic Wave', [C], 20]]));
const garchomp = def(mon('xyp-XY168', 'M Garchomp-EX', 'dragon', 210, [['Crimson Edge', [C], 180]], { stage: 'mega', evolvesFrom: 'Garchomp-EX', pokemonEX: true }));
const mSalamence = def(mon('xyp-XY171', 'M Salamence-EX', 'dragon', 230, [['Savage Wing', [C], 100]], { stage: 'mega', evolvesFrom: 'Salamence-EX', pokemonEX: true }));
const absol = def(mon('xyp-XY178', 'Absol', D, 100, [['Shadow Cage', [C], 60]], power('Lamentation')));
const crobat = def(mon('xyp-XY181', 'Crobat BREAK', P, 160, [['Silent Bite', [C], 60]], { stage: 'break', evolvesFrom: 'Crobat' }));
const mandibuzz = def(mon('xyp-XY182', 'Mandibuzz BREAK', D, 140, [['Wings of Disaster', [C], 0]], { stage: 'break', evolvesFrom: 'Mandibuzz' }));
const giratina = def(mon('xyp-XY184', 'Giratina', P, 130, [['Shadow Claw', [C], 110]], power('Devour Light')));
const camerupt = def(mon('xyp-XY198', 'M Camerupt-EX', F, 230, [['Magma Eruption', [C], 120]], { stage: 'mega', evolvesFrom: 'Camerupt-EX', pokemonEX: true }));
const sharpedo = def(mon('xyp-XY200', 'M Sharpedo-EX', D, 210, [['Torpedo Dive', [C], 120]], { stage: 'mega', evolvesFrom: 'Sharpedo-EX', pokemonEX: true }));
const plain = def(mon('test-plain', 'Plain', C, 300, [['Plain Hit', [C], 50]]));
const exHitter = def(mon('test-ex', 'Hitter-EX', C, 300, [['Plain Hit', [C], 50]], { pokemonEX: true }));
const watery = def(mon('test-watery', 'Watery', W, 300, [['Splash', [C], 50]]));
const dark = def(mon('test-dark', 'Shady', D, 300, [['Plain Hit', [C], 50]], { weakness: { type: F, multiplier: 2 } }));
const grassy = def(mon('test-grassy', 'Grassy', G, 300, [['Plain Hit', [C], 50]]));
const heavy = def(mon('test-heavy', 'Heavy', C, 300, [], { retreatCost: 3 }));
const heliBreak = def(mon('test-heli-break', 'Heliolisk BREAK', L, 130, [], { stage: 'break', evolvesFrom: 'Heliolisk' }));
const basicMetal = def({ id: 'test-metal', kind: 'energy', name: 'Metal Energy', imageUrl: null, energyType: M } as CardDef);
const special = def({ id: 'test-special', kind: 'energy', name: 'Double Colorless Energy', imageUrl: null, energyType: C, amount: 2, basic: false } as CardDef);
const stadium = trainer('test-stadium', 'Some Stadium');
const tool = trainer('test-tool', 'Some Tool');
const item = trainer('test-item', 'Some Item');
const festival = trainer('xyp-XY27', 'Champions Festival');
const trevor = trainer('xyp-XY33', 'Trevor');
const karen = trainer('xyp-XY177', 'Karen');
const gymBadge = trainer('xyp-XY203', 'Gym Badge');

let n = 0;
const card = (d: CardDef | { id: string }) => ({ uid: `${d.id}-${n++}`, defId: d.id });
const poke = (d: PokemonCardDef, energy: string[] = []): InPlayPokemon => ({ card: card(d), evolvedFrom: [], damage: 0, energy: energy.map((e) => ({ uid: `${e}-${n++}`, defId: e })), playedTurn: 0 });
function setup(attacker: PokemonCardDef, defender: PokemonCardDef, opts: { energy?: string[]; bench?: PokemonCardDef[]; oppBench?: PokemonCardDef[] } = {}): GameState {
  const s = duel('charmander', 'charmander');
  s.cards = { ...s.cards, ...LIB, 'test-stadium': { ...stadium }, 'test-tool': { ...tool }, 'test-item': { ...item } };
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
const play = (s: GameState, cardUid: string, choices = {}, player = 'ash') => act(s, player, { type: 'PLAY_TRAINER', cardUid, choices });
const use = (s: GameState, source: 'active' | number, choices = {}) => act(s, 'ash', { type: 'USE_POWER', source, choices });
const answer = (s: GameState, a: object, player = 'ash') => act(s, player, { type: 'RESOLVE_CHOICE', ...a });
const powerSit = (s: GameState, source: 'active' | number) => ({ me: ash(s), opp: misty(s), counts: { deck: ash(s).deck.length, prizes: 6, oppDeck: misty(s).deck.length, oppHand: misty(s).hand.length, oppPrizes: 6 }, source, cards: s.cards, turn: s.turn, stadium: s.stadium?.card ?? null });
const withTool = (p: InPlayPokemon) => ((p.attached = [{ card: card(tool), until: Number.MAX_SAFE_INTEGER, tool: true }]), p);

describe('attacks', () => {
  it('Swords Dance: Slash does 40 next turn', () => {
    const s = setup(honedge, plain, { energy: ['water'] });
    expect(misty(attack(s, 1)).active!.damage).toBe(20);
    let after = attack(s, 0);
    after = endTurn(after, 'misty');
    expect(misty(attack(after, 1)).active!.damage).toBe(40);
  });

  it('Wonder Flare: 40 more for each Energy card in the opponent\'s hand', () => {
    const s = setup(delphox, plain, { energy: ['fire'] });
    misty(s).hand = [card({ id: 'water' }), card(special), card(plain)];
    expect(misty(attack(s, 1)).active!.damage).toBe(160);
  });

  it('Deep Wind: 60 more and 30 healed against an Asleep Pokémon', () => {
    const s = setup(darkrai, plain, { energy: ['water'] });
    ash(s).active!.damage = 50;
    expect(misty(attack(s, 1)).active!.damage).toBe(60);
    misty(s).active!.condition = 'asleep';
    const after = attack(s, 1);
    expect([misty(after).active!.damage, ash(after).active!.damage]).toEqual([120, 20]);
  });

  it('Whisk Away: a Pokémon from the opponent\'s hand to the bottom of their deck, for 30 more', () => {
    const s = setup(shiftry, plain, { energy: ['grass'] });
    misty(s).hand = [card({ id: 'water' })];
    expect(misty(attack(s, 0)).active!.damage).toBe(30);
    const pokemon = hand(misty(s), plain);
    hand(misty(s), heliolisk);
    let after = attack(s, 0);
    expect([misty(after).active!.damage, after.pendingChoice?.kind]).toEqual([60, 'oppHandTrainer']);
    expect(settles(after).length).toBeGreaterThan(0);
    after = answer(after, { cardUid: pokemon });
    expect([misty(after).deck.at(-1)!.uid, misty(after).hand.some((c) => c.uid === pokemon)]).toEqual([pokemon, false]);
  });

  it('Light of Life: 40 more with Yveltal (or Yveltal-EX) in the opponent\'s play', () => {
    const s = setup(xerneas, plain, { energy: ['water'] });
    expect(misty(attack(s, 1)).active!.damage).toBe(80);
    misty(s).bench[0] = poke(yveltalEx);
    expect(misty(attack(s, 1)).active!.damage).toBe(120);
  });

  it('Magnetic Laser: a Metal Energy may move from a Benched Pokémon', () => {
    const s = setup(metagross, plain, { energy: ['water'], bench: [plain] });
    ash(s).bench[0]!.energy = [card(basicMetal), card({ id: 'water' })];
    const uid = ash(s).bench[0]!.energy[0]!.uid;
    const after = attack(s, 0, { energyUids: [uid] });
    expect([ash(after).active!.energy.length, ash(after).bench[0]!.energy.length]).toEqual([2, 1]);
    expect(ash(attack(s, 0, { energyUids: [] })).active!.energy.length).toBe(1);
  });

  it('Diamond Force: no damage to the player\'s Pokémon from the opponent\'s Pokémon-EX while it stays Active', () => {
    const s = setup(diancie, exHitter, { energy: ['water'], bench: [plain] });
    misty(s).active!.energy = [card({ id: 'water' })];
    let after = attack(s, 0);
    after = attack(after, 0, {}, 'misty');
    expect(ash(after).active!.damage).toBe(0);
    const t = setup(diancie, plain, { energy: ['water'] });
    misty(t).active!.energy = [card({ id: 'water' })];
    expect(ash(attack(attack(t, 0), 0, {}, 'misty')).active!.damage).toBe(50);
  });

  it('Disaster Wing: 80 more when the top card of the opponent\'s deck is a Trainer card', () => {
    const s = setup(absolEx, plain, { energy: ['water'] });
    misty(s).deck.unshift(card(item));
    expect(misty(attack(s, 0)).active!.damage).toBe(160);
    misty(s).deck.shift();
    expect(misty(attack(s, 0)).active!.damage).toBe(80);
  });

  it('Stardust: a Special Energy card discarded, then nothing from attacks next turn', () => {
    const s = setup(jirachi, plain, { energy: ['water'] });
    misty(s).active!.energy = [card(special)];
    let after = attack(s, 0, { defenderEnergyUid: misty(s).active!.energy[0]!.uid });
    expect([misty(after).active!.energy.length, ash(after).active!.effects?.preventAll]).toEqual([0, after.turn]);
    misty(after).active!.energy = [card({ id: 'water' })];
    after = attack(after, 0, {}, 'misty');
    expect(ash(after).active!.damage).toBe(0);
    expect(ash(attack(setup(jirachi, plain, { energy: ['water'] }), 0)).active!.effects?.preventAll).toBeUndefined();
  });

  it('Gather Light: any Energy cards moved from the Bench', () => {
    const s = setup(arceus, plain, { energy: ['water'], bench: [plain, plain] });
    ash(s).bench[0]!.energy = [card({ id: 'fire' })];
    ash(s).bench[1]!.energy = [card({ id: 'water' })];
    const after = attack(s, 0, { energyUids: [ash(s).bench[0]!.energy[0]!.uid, ash(s).bench[1]!.energy[0]!.uid] });
    expect(ash(after).active!.energy.length).toBe(3);
  });

  it('Hyperspace Ring: up to 2 Item cards from the deck', () => {
    const s = setup(hoopaEx, plain, { energy: ['psychic'] });
    ash(s).deck.push(card(item), card(gymBadge), card(festival));
    ash(s).hand = [];
    const after = attack(s, 0);
    expect(after.pendingChoice).toMatchObject({ kind: 'pickFromDeck', filter: 'item', count: 2 });
    expect(settles(after).length).toBeGreaterThan(0);
    const one = answer(after, { cardUid: ash(after).deck.find((c) => c.defId === 'test-item')!.uid });
    const two = one.pendingChoice ? answer(one, { cardUid: ash(one).deck.find((c) => c.defId === 'xyp-XY203')!.uid }) : one;
    expect(ash(two).hand.map((c) => c.defId).sort()).toEqual(['test-item', 'xyp-XY203']);
  });

  it('Energy Hunt: a basic Energy card onto a Benched Pokémon-EX for each heads', () => {
    const s = flips(setup(sableye, plain, { energy: ['psychic'], bench: [plain, exHitter] }), true, true, false);
    ash(s).discard.push(card({ id: 'water' }), card({ id: 'fire' }));
    let after = attack(s, 0);
    expect(after.pendingChoice).toMatchObject({ kind: 'attachFromDiscard', count: 2, onlyPokemonEX: true });
    expect(settles(after).length).toBeGreaterThan(0);
    for (let i = 0; i < 6 && after.pendingChoice; i++) {
      const c = after.pendingChoice;
      after = c.kind === 'attachCard' ? answer(after, { target: 1 }) : answer(after, { cardUid: ash(after).discard.find((x) => x.defId === 'water' || x.defId === 'fire')!.uid });
    }
    expect([ash(after).bench[0]!.energy.length, ash(after).bench[1]!.energy.length]).toEqual([0, 2]);
    expect(applyAction(after, 'ash', { type: 'RESOLVE_CHOICE', target: 0 }).ok).toBe(false);
  });

  it('Abyssal Sleep: Asleep, with 2 coins between turns', () => {
    const after = attack(flips(setup(darkraiSleep, plain, { energy: ['water'] }), false, false), 1);
    expect([misty(after).active!.condition, misty(after).active!.effects?.hibernation]).toEqual(['asleep', true]);
  });

  it('Type Switch: its type is the one chosen through the player\'s next turn', () => {
    let after = attack(setup(typeArceus, plain, { energy: ['water'] }), 0, { type: 'fire' });
    expect(inPlayDef(after.cards, ash(after).active!).type).toBe('fire');
    after = endTurn(after, 'misty');
    expect(inPlayDef(after.cards, ash(after).active!).type).toBe('fire');
    after = endTurn(after, 'ash');
    expect(inPlayDef(after.cards, ash(after).active!).type).toBe('colorless');
  });

  it('Emperor\'s Command: 30 for each of the opponent\'s Pokémon', () => {
    expect(misty(attack(setup(empoleon, plain, { energy: ['water'], oppBench: [plain, plain] }), 0)).active!.damage).toBe(90);
  });

  it('Right Back at You: every Energy discarded; damaged next turn, as many counters back', () => {
    const s = setup(wobbuffet, plain, { energy: ['psychic', 'water'] });
    misty(s).active!.energy = [card({ id: 'water' })];
    let after = attack(s, 0);
    expect(ash(after).active!.energy.length).toBe(0);
    after = attack(after, 0, {}, 'misty');
    expect(misty(after).active!.damage).toBe(50);
  });

  it('Double Scrapper: up to 2 Pokémon Tool cards discarded from the opponent\'s Pokémon', () => {
    const s = setup(beedrill, plain, { energy: ['grass'], oppBench: [plain, plain] });
    withTool(misty(s).active!);
    withTool(misty(s).bench[0]!);
    withTool(misty(s).bench[1]!);
    const picked = [misty(s).active!.attached![0]!.card.uid, misty(s).bench[1]!.attached![0]!.card.uid];
    const after = attack(s, 0, { discardUids: picked });
    expect([misty(after).active!.attached?.length ?? 0, misty(after).bench[0]!.attached?.length, misty(after).bench[1]!.attached?.length ?? 0]).toEqual([0, 1, 0]);
  });

  it('Hazard Stinger: every Energy discarded; Paralyzed and Poisoned, 4 counters', () => {
    const after = attack(setup(mBeedrill, plain, { energy: ['grass', 'grass'] }), 0);
    expect([ash(after).active!.energy.length, misty(after).active!.condition, misty(after).active!.poison]).toEqual([0, 'paralyzed', 40]);
  });

  it('Prismatic Wave: 20 for each type on the opponent\'s Bench', () => {
    expect(misty(attack(setup(magearna, plain, { energy: ['water'], oppBench: [watery, watery, dark, plain] }), 0)).active!.damage).toBe(60);
  });

  it('Crimson Edge: 10 to itself for each damage counter on it', () => {
    const s = setup(garchomp, plain, { energy: ['water'] });
    ash(s).active!.damage = 30;
    expect(ash(attack(s, 0)).active!.damage).toBe(60);
  });

  it('Savage Wing: 40 more for each basic Fire Energy discarded', () => {
    const s = setup(mSalamence, plain, { energy: ['fire', 'fire', 'water'] });
    const after = attack(s, 0, { energyUids: ash(s).active!.energy.slice(0, 2).map((e) => e.uid) });
    expect([misty(after).active!.damage, ash(after).active!.energy.length]).toEqual([180, 1]);
  });

  it('Silent Bite: Paralyzed only if chosen, Crobat BREAK then shuffled into the deck', () => {
    const s = setup(crobat, plain, { energy: ['psychic'], bench: [plain] });
    let after = attack(s, 0, { boost: false });
    expect([misty(after).active!.condition ?? null, ash(after).active!.card.defId]).toEqual([null, 'xyp-XY181']);
    after = attack(s, 0, { boost: true });
    expect(misty(after).active!.condition).toBe('paralyzed');
    expect(ash(after).deck.some((c) => c.defId === 'xyp-XY181')).toBe(true);
  });

  it('Wings of Disaster: 20 to each, no Weakness; every Pokémon Tool discarded', () => {
    const s = setup(mandibuzz, dark, { energy: ['water'], oppBench: [plain] });
    withTool(misty(s).active!);
    withTool(misty(s).bench[0]!);
    const after = attack(s, 0);
    expect([misty(after).active!.damage, misty(after).bench[0]!.damage, misty(after).active!.attached?.length ?? 0, misty(after).bench[0]!.attached?.length ?? 0]).toEqual([20, 20, 0, 0]);
  });

  it('Magma Eruption: the top 3 cards of each deck may be discarded, 40 more for each Energy card', () => {
    const s = setup(camerupt, plain, { energy: ['fire'] });
    ash(s).deck.unshift(card({ id: 'fire' }), card(plain), card({ id: 'water' }));
    misty(s).deck.unshift(card({ id: 'water' }), card(plain), card(plain));
    expect(misty(attack(s, 0, { boost: false })).active!.damage).toBe(120);
    const after = attack(s, 0, { boost: true });
    expect([misty(after).active!.damage, ash(after).discard.length, misty(after).discard.length]).toEqual([240, 3, 3]);
  });

  it('Torpedo Dive: 10 to each Benched Pokémon for each Colorless in its Retreat Cost', () => {
    const after = attack(setup(sharpedo, plain, { energy: ['water'], oppBench: [heavy, plain] }), 0);
    expect([misty(after).bench[0]!.damage, misty(after).bench[1]!.damage]).toEqual([30, 10]);
  });
});

describe('Abilities', () => {
  it('Mist Concealment: evolving from the hand, every effect of the opponent\'s attacks may be prevented next turn', () => {
    const s = setup(frogadier, plain);
    s.turn = 5;
    ash(s).active!.playedTurn = 1;
    let after = act(s, 'ash', { type: 'EVOLVE', cardUid: hand(ash(s), greninja), target: 'active' });
    expect(after.pendingChoice).toMatchObject({ kind: 'mayUse', power: 'mistConcealment' });
    expect(settles(after).length).toBeGreaterThan(0);
    after = answer(after, { count: 0 });
    expect(ash(after).active!.effects?.preventAll).toBe(after.turn + 1);
  });

  it('Metamorphosis Gene: the Defending Pokémon\'s attacks too', () => {
    const s = setup(ditto, plain, { energy: ['water'] });
    expect(misty(attack(s, 1)).active!.damage).toBe(50);
  });

  it('Dry Skin: 30 less from Water Pokémon', () => {
    const s = setup(watery, heliolisk, { energy: ['water'] });
    expect(misty(attack(s, 0)).active!.damage).toBe(20);
    expect(misty(attack(setup(plain, heliolisk, { energy: ['water'] }), 0)).active!.damage).toBe(50);
  });

  it('Benevolent Boss: 20 more HP for each Benched Pokémon, as the Active Pokémon', () => {
    let s = setup(pangoro, plain, { energy: ['water'], bench: [plain, plain] });
    s = endTurn(s, 'ash');
    expect(ash(s).active!.hpPlus).toBe(40);
  });

  it('Contrary: as the Active Pokémon, the opponent\'s coins during their turn are tails', () => {
    let s = setup(plain, malamar, { energy: ['water'] });
    s = endTurn(s, 'ash');
    expect(s.unluckyWind).toBe('ash');
  });

  it('Despotic Fang: its damage isn\'t changed by effects on the Defending Pokémon', () => {
    const s = setup(tyrantrum, plain, { energy: ['water', 'water', 'water'] });
    misty(s).active!.effects = { preventDamage: s.turn };
    expect(misty(attack(s, 0)).active!.damage).toBe(190);
  });

  it('Earthen Awakening: an Energy card attached from the hand heals 20', () => {
    const s = setup(regigigas, plain);
    ash(s).active!.damage = 50;
    const after = act(s, 'ash', { type: 'ATTACH_ENERGY', cardUid: hand(ash(s), { id: 'water' }), target: 'active' });
    expect(ash(after).active!.damage).toBe(30);
  });

  it('Leap Through Time: Knocked Out, heads shuffles it into the deck and no Prize card is taken', () => {
    const s = flips(setup(plain, celebi, { energy: ['water'] }), true);
    misty(s).active!.damage = 30;
    misty(s).bench[0] = poke(plain);
    misty(s).active!.energy = [card({ id: 'grass' })];
    const prizes = ash(s).prizes.length;
    const after = attack(s, 0);
    expect([ash(after).prizes.length, misty(after).deck.some((c) => c.defId === 'xyp-XY93'), misty(after).discard.some((c) => c.defId === 'xyp-XY93')]).toEqual([prizes, true, false]);
    const t = flips(setup(plain, celebi, { energy: ['water'] }), false);
    misty(t).active!.damage = 30;
    misty(t).bench[0] = poke(plain);
    const tails = attack(t, 0);
    expect([ash(tails).prizes.length, misty(tails).discard.some((c) => c.defId === 'xyp-XY93')]).toEqual([prizes - 1, true]);
  });

  it('Frozen Charm: the player\'s Pokémon with Water Energy attached can\'t be Paralyzed', () => {
    const s = setup(mBeedrill, plain, { energy: ['grass'] });
    misty(s).active!.energy = [card({ id: 'water' })];
    misty(s).bench[0] = poke(aurorus);
    const after = attack(s, 0);
    expect([misty(after).active!.condition ?? null, misty(after).active!.poison]).toEqual([null, 40]);
    misty(s).active!.energy = [];
    expect(misty(attack(s, 0)).active!.condition).toBe('paralyzed');
  });

  it('Justified: 50 more to Darkness Pokémon', () => {
    expect(misty(attack(setup(keldeo, dark, { energy: ['water'] }), 0)).active!.damage).toBe(150);
    expect(misty(attack(setup(keldeo, grassy, { energy: ['water'] }), 0)).active!.damage).toBe(100);
  });

  it('Aroma of Gratitude: 20 healed from each Benched Basic Pokémon, only with one damaged', () => {
    const shaymin = def(mon('xyp-XY148', 'Shaymin-EX', G, 110, [], { pokemonEX: true, ...power('Aroma of Gratitude') }));
    const s = setup(shaymin, plain, { bench: [plain, plain] });
    s.cards = { ...s.cards, ...LIB };
    expect(powerError(powerSit(s, 'active'))).toBeTruthy();
    ash(s).bench[0]!.damage = 30;
    ash(s).bench[1]!.damage = 10;
    const after = use(s, 'active');
    expect([ash(after).bench[0]!.damage, ash(after).bench[1]!.damage]).toEqual([10, 0]);
  });

  it('Levitate: no Retreat Cost with any Energy attached', () => {
    const s = setup(weezing, plain, { energy: ['water'], bench: [plain] });
    expect(act(s, 'ash', { type: 'RETREAT', slot: 0, energyUids: [] }).players.ash!.active!.card.defId).toBe('test-plain');
  });

  it('Lamentation: damaged as the Active Pokémon, a random card from the attacker\'s hand discarded', () => {
    const s = setup(plain, absol, { energy: ['water'] });
    ash(s).hand = [card(item)];
    const after = attack(s, 0);
    expect([ash(after).hand.length, ash(after).discard.some((c) => c.defId === 'test-item')]).toEqual([0, true]);
  });

  it('Devour Light: Pokémon BREAK have no Abilities, their previous Evolution\'s neither', () => {
    const s = setup(plain, plain, { bench: [giratina] });
    misty(s).bench[0] = poke(heliBreak);
    misty(s).bench[0]!.evolvedFrom = [card(heliolisk)];
    misty(s).bench[0]!.breakFrom = 'xyp-XY47';
    expect(powerActive(misty(s).bench[0]!, s.cards, [ash(s), misty(s)])).toBe(false);
    ash(s).bench[0] = null;
    expect(powerActive(misty(s).bench[0]!, s.cards, [ash(s), misty(s)])).toBe(true);
  });
});

describe('Trainers', () => {
  it('Champions Festival: with 6 Pokémon in play, 10 healed from each', () => {
    const s = setup(plain, plain, { bench: [plain, plain, plain, plain, plain] });
    s.stadium = { card: card(festival), owner: 'ash' };
    ash(s).active!.damage = 20;
    ash(s).bench[0]!.damage = 10;
    const after = act(s, 'ash', { type: 'USE_STADIUM' });
    expect([ash(after).active!.damage, ash(after).bench[0]!.damage]).toEqual([10, 0]);
    ash(s).bench[4] = null;
    expect(applyAction(s, 'ash', { type: 'USE_STADIUM' }).ok).toBe(false);
  });

  it('Trevor: a Pokémon from the deck', () => {
    const s = setup(plain, plain);
    ash(s).deck.push(card(plain));
    const after = play(s, hand(ash(s), trevor));
    expect([after.pendingChoice?.kind, ash(after).supporterTurn]).toEqual(['pickFromDeck', s.turn]);
  });

  it('Karen: each player\'s Pokémon in the discard pile shuffled into the deck', () => {
    const s = setup(plain, plain);
    expect(applyAction(s, 'ash', { type: 'PLAY_TRAINER', cardUid: hand(ash(s), karen), choices: {} }).ok).toBe(false);
    misty(s).discard.push(card(plain), card({ id: 'water' }));
    const deck = misty(s).deck.length;
    const after = play(s, hand(ash(s), karen));
    expect([misty(after).discard.map((c) => c.defId), misty(after).deck.length]).toEqual([['water'], deck + 1]);
  });

  it('Gym Badge: a card drawn for each heads', () => {
    const s = flips(setup(plain, plain), true, true, false);
    ash(s).hand = [];
    const after = play(s, hand(ash(s), gymBadge));
    expect(ash(after).hand.length).toBe(2);
  });
});
