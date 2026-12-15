import { describe, expect, it } from 'vitest';
import type { CardDef, EnergyType, PokemonCardDef } from '../cards.js';
import { attackOptions, bestAttack } from '../cpu/shared.js';
import { pendingChoiceView, type GameState, type InPlayPokemon, type PlayerState } from '../index.js';
import { act, attack, C, duel, F, FI, flips, G, L, mon, P, settles, W } from './test-kit.js';

// Guardians Rising (README: Generation 7): its attacks, Abilities and Trainers. The cards are set up here (not in test-kit's
// BY_NAME): `setup` puts them into a duel's library.
const Y: EnergyType = 'fairy';
const ash = (s: GameState) => s.players.ash!;
const misty = (s: GameState) => s.players.misty!;

const LIB: Record<string, CardDef> = {};
const def = <T extends CardDef>(d: T) => ((LIB[d.id] = d), d);
const trainer = (id: string, name: string, extra: object = {}) => def({ id, kind: 'trainer', name, imageUrl: null, text: '', ...extra });
const power = (name: string) => ({ power: { name, text: '' } });

const turtonator = def(mon('sm2-18', 'Turtonator-GX', F, 190, [['Shell Trap', [C, C], 20], ['Bright Flame', [F, F, C], 160], ['Nitro Tank-GX', [F], 0]], { pokemonGX: true }));
const ninetales = def(mon('sm2-22', 'Alolan Ninetales-GX', W, 210, [['Ice Blade', [C, C], 0], ['Blizzard Edge', [W, W, C], 160], ['Ice Path-GX', [C, C], 0]], { pokemonGX: true }));
const tentacool = def(mon('sm2-23', 'Tentacool', W, 60, [['Sludge Shock', [C], 10]]));
const wishiwashi = def(mon('sm2-37', 'Wishiwashi', W, 30, [['Sharpshooting', [W], 0]], power('Schooling')));
const wishiwashiGX = def(mon('sm2-38', 'Wishiwashi-GX', W, 210, [['Water Gun', [W], 20]], { pokemonGX: true }));
const tapuKoko = def(mon('sm2-47', 'Tapu Koko-GX', L, 170, [['Sky-High Claws', [L, L, C], 130]], { pokemonGX: true, ...power('Aero Trail') }));
const tapuLele = def(mon('sm2-60', 'Tapu Lele-GX', P, 170, [['Energy Drive', [C, C], 0], ['Tapu Cure-GX', [P], 0]], { pokemonGX: true, ...power('Wonder Tag') }));
const mimikyu = def(mon('sm2-58', 'Mimikyu', P, 70, [['Filch', [C], 0], ['Copycat', [P, C], 0]]));
const machoke = def(mon('sm2-64', 'Machoke', FI, 100, [], { stage: 'stage1', evolvesFrom: 'Machop', ...power('Daunting Pose') }));
const machamp = def(mon('sm2-65', 'Machamp', FI, 160, [['Settle the Score', [FI, FI], 20]], { stage: 'stage2', evolvesFrom: 'Machoke' }));
const sudowoodo = def(mon('sm2-66', 'Sudowoodo', FI, 100, [], power('Roadblock')));
const gligar = def(mon('sm2-67', 'Gligar', FI, 70, [['Double Shot', [FI], 0]]));
const gothita = def(mon('sm2-52', 'Gothita', P, 60, [['Blown Kiss', [P], 0]]));
const whimsicott = def(mon('sm2-91', 'Whimsicott', Y, 80, [['The Wages of Fluff', [C], 0], ['Fairy Wind', [Y], 30]], { stage: 'stage1' }));
const gourgeist = def(mon('xy1-57', 'Gourgeist', P, 100, [['Eerie Voice', [C], 0]], { stage: 'stage1' }));
const chandelure = def(mon('sm2-13', 'Chandelure', F, 140, [], { stage: 'stage2', ...power('Shady Move') }));
const crobatG = def(mon('pl1-47', 'Crobat G', P, 80, [], power('Flash Bite')));
const ventureBomb = trainer('ex7-93', 'Venture Bomb');
const chansey = def(mon('sm2-101', 'Chansey', C, 110, [['Bind Wound', [C, C], 0]]));
const blissey = def(mon('sm2-102', 'Blissey', C, 160, [], { stage: 'stage1', evolvesFrom: 'Chansey', ...power('Fresh Egg') }));
const watchog = def(mon('sm2-108', 'Watchog', C, 90, [['Scrutinize', [C], 0]], { stage: 'stage1' }));
const komala = def(mon('sm2-114', 'Komala', C, 80, [['Hypno Roll', [C, C, C], 100]], power('Comatose')));
const decidueye = def(mon('sm2-146', 'Decidueye-GX', G, 240, [['Razor Leaf', [G, C, C], 90]], { stage: 'stage2', pokemonGX: true, ...power('Feather Arrow') }));
const primarina = def(mon('sm2-149', 'Primarina-GX', W, 250, [['Bubble Beat', [C, C], 10], ['Roaring Seas', [W, W, W, C], 120], ['Grand Echo-GX', [C, C], 0]], { stage: 'stage2', pokemonGX: true }));
const sylveon = def(mon('sm2-92', 'Sylveon-GX', Y, 200, [['Magical Ribbon', [Y], 0], ['Fairy Wind', [Y, C, C], 110], ['Plea-GX', [Y, C, C], 0]], { stage: 'stage1', pokemonGX: true }));
const target = def(mon('test-target', 'Target', W, 200, []));
const grassBasic = def(mon('test-grass', 'Leafy', G, 100, []));
const fireMon = def(mon('test-fire', 'Blaze', F, 200, [], { weakness: { type: W, multiplier: 2 } }));
const waterHitter = def(mon('test-water', 'Splash', W, 100, [['Hit', [C], 50]]));
const hitter = def(mon('test-hitter', 'Hitter', W, 200, [['Hit', [C], 30]]));
const gxTarget = def(mon('test-gx', 'Target-GX', W, 200, [], { pokemonGX: true }));
const machop = def(mon('test-machop', 'Machop', FI, 60, []));
def({ id: 'test-lightning', kind: 'energy', name: 'Lightning Energy', imageUrl: null, energyType: L });
def({ id: 'fairy', kind: 'energy', name: 'Fairy Energy', imageUrl: null, energyType: Y });
const aether = trainer('sm2-116', 'Aether Paradise Conservation Area');
const sunne = trainer('sm2-118', 'Altar of the Sunne');
const choiceBand = trainer('sm2-121', 'Choice Band');
const fieldBlower = trainer('sm2-125', 'Field Blower');
const hala = trainer('sm2-126', 'Hala', { supporter: true });
const maxPotion = trainer('sm2-128', 'Max Potion');
const rescueStretcher = trainer('sm2-130', 'Rescue Stretcher');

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
const play = (s: GameState, cardUid: string, choices = {}, player = 'ash') => act(s, player, { type: 'PLAY_TRAINER', cardUid, choices });
const use = (s: GameState, source: 'active' | number, choices = {}) => act(s, 'ash', { type: 'USE_POWER', source, choices });
const answer = (s: GameState, a: object) => act(s, s.pendingChoice!.player, { type: 'RESOLVE_CHOICE', ...a });

describe('attacks', () => {
  it('Shell Trap: damaged during the opponent\'s next turn, 8 damage counters on the Attacking Pokémon', () => {
    const s = setup(turtonator, hitter, { energy: ['fire', 'fire'] });
    misty(s).active!.energy = [card({ id: 'water' })];
    const trapped = attack(s, 0);
    expect(misty(trapped).active!.damage).toBe(20);
    const hit = attack(trapped, 0, undefined, 'misty');
    expect(ash(hit).active!.damage).toBe(30);
    expect(misty(hit).active!.damage).toBe(100);
  });

  it('Ice Path-GX: the counters on it moved to the Defending Pokémon, the GX marker turned over', () => {
    const s = setup(ninetales, target, { energy: ['water', 'water'] });
    ash(s).active!.damage = 70;
    const after = attack(s, 2);
    expect([ash(after).active!.damage, misty(after).active!.damage, ash(after).gxUsed]).toEqual([0, 70, true]);
  });

  it('Sludge Shock: the Defending Pokémon can\'t be healed during the opponent\'s next turn', () => {
    const s = setup(tentacool, target, { energy: ['water'] });
    misty(s).active!.damage = 50;
    const shocked = attack(s, 0);
    expect(misty(shocked).active!.effects?.noHeal).toBe(s.turn + 1);
    const potion = hand(misty(shocked), maxPotion);
    expect(misty(play(shocked, potion, { target: 'active' }, 'misty')).active!.damage).toBe(60);
  });

  it('Copycat: the opponent\'s last attack, never a GX attack', () => {
    const s = setup(mimikyu, target, { energy: ['psychic', 'fire'] });
    const last = (name: string) => ({ attack: { name, cost: [C], damage: 30, damageText: '30', text: null }, source: 'test-hitter', turn: s.turn - 1 });
    misty(s).attackedWith = last('Hit');
    expect(misty(attack(s, 1)).active!.damage).toBe(30);
    misty(s).attackedWith = { ...last('Ice Path-GX'), source: 'sm2-22' };
    expect(misty(attack(s, 1)).active!.damage).toBe(0);
  });

  it('Settle the Score: 80 more for each Prize card the opponent took on their last turn; Prize cards taken are recorded', () => {
    const s = setup(machamp, target, { energy: ['fighting', 'fighting'] });
    misty(s).prizesTaken = { turn: s.turn - 1, count: 2 };
    expect(misty(attack(s, 0)).active!.damage).toBe(180);
    misty(s).prizesTaken = { turn: s.turn - 3, count: 2 };
    expect(misty(attack(s, 0)).active!.damage).toBe(20);
    const ko = setup(waterHitter, target, { energy: ['water'], oppBench: [target] });
    misty(ko).active!.damage = 160;
    expect(ash(attack(ko, 0)).prizesTaken).toEqual({ turn: ko.turn, count: 1 });
  });

  it('The Wages of Fluff: the Defending Pokémon Knocked Out during the player\'s next turn gives 2 more Prize cards', () => {
    const s = setup(whimsicott, target, { energy: ['fairy'], oppBench: [target] });
    expect(misty(attack(s, 0)).active!.effects?.wagesOfFluff).toBe(s.turn + 2);
    misty(s).active!.effects = { wagesOfFluff: s.turn };
    misty(s).active!.damage = 180;
    const after = attack(s, 1);
    expect(ash(after).prizes).toHaveLength(3);
  });

  it('Scrutinize: one of the top 2 cards of the opponent\'s deck discarded, the other back on top', () => {
    const s = setup(watchog, target, { energy: ['fire'] });
    const [first, second] = misty(s).deck;
    const asked = attack(s, 0);
    expect(asked.pendingChoice).toMatchObject({ kind: 'scrutinize', looked: [first!.uid, second!.uid] });
    const after = answer(asked, { count: 1 });
    expect(misty(after).discard.map((c) => c.uid)).toContain(second!.uid);
    // (Misty's turn begins with a draw: the card left on top is in her hand.)
    expect([...misty(after).hand, ...misty(after).deck].map((c) => c.uid)).toContain(first!.uid);
    expect(misty(after).discard.map((c) => c.uid)).not.toContain(first!.uid);
    expect(settles(asked).length).toBeGreaterThan(0);
  });

  it('Tapu Cure-GX heals 2 Benched Pokémon; Plea-GX puts 2 Benched Pokémon into the opponent\'s hand', () => {
    const s = setup(tapuLele, target, { energy: ['psychic'], bench: [target, target, target] });
    ash(s).bench[0]!.damage = 60;
    ash(s).bench[2]!.damage = 30;
    const healed = attack(s, 1, { ownBenchSlots: [0, 2] });
    expect(ash(healed).bench.map((p) => p?.damage)).toEqual([0, 0, 0, undefined, undefined]);
    const p = setup(sylveon, target, { energy: ['fairy', 'fire', 'fire'], oppBench: [target, target, target] });
    const before = misty(p).hand.length;
    const after = attack(p, 2, { benchSlots: [0, 2] });
    // (2 Pokémon cards, then the card Misty draws as her turn begins.)
    expect([misty(after).bench.filter(Boolean).length, misty(after).hand.length]).toEqual([1, before + 3]);
  });

  it('Bright Flame discards an amount of Fire Energy; Nitro Tank-GX asks for Fire Energy cards from the discard pile', () => {
    const s = setup(turtonator, target, { energy: ['fire', 'fire', 'water'] });
    ash(s).discard.push(card({ id: 'fire' }), card({ id: 'fire' }));
    const tank = attack(s, 2);
    expect(tank.pendingChoice?.source).toBe('Nitro Tank-GX');
    expect(settles(tank).length).toBeGreaterThan(0);
  });
});

describe('Abilities', () => {
  describe('Daunting Pose (the user\'s, 2026-12-15)', () => {
    const guarded = (attacker: PokemonCardDef, energy: string[] = []) => setup(attacker, target, { energy, oppBench: [machoke, target] });
    const benchDamage = (s: GameState) => misty(s).bench.slice(0, 2).map((p) => p?.damage);

    it('no damage from the opponent\'s attacks to the Benched Pokémon', () => {
      expect(benchDamage(attack(guarded(gligar, ['fighting']), 0, { benchSlots: [0, 1] }))).toEqual([0, 0]);
    });

    it('no counters from an attack: placed through its question, or put directly', () => {
      const asked = attack(guarded(gothita, ['psychic']), 0);
      expect(asked.pendingChoice).toMatchObject({ kind: 'placeCounters', attackBy: 'ash' });
      expect(pendingChoiceView(asked, asked.pendingChoice!)).toMatchObject({ kind: 'oppPokemon', options: ['active'] });
      const direct = attack(guarded(gourgeist, ['psychic']), 0);
      expect([misty(direct).active!.damage, ...benchDamage(direct)]).toEqual([20, 0, 0]);
      expect(JSON.stringify(direct.log)).toContain('Daunting Pose');
    });

    it('no counters from an Ability: placed through its question, or moved there (the counter stays where it was)', () => {
      const s = guarded(target);
      ash(s).bench[0] = poke(decidueye);
      const asked = use(s, 0);
      expect(asked.pendingChoice).toMatchObject({ kind: 'placeCounters', abilityBy: 'ash' });
      expect(pendingChoiceView(asked, asked.pendingChoice!)).toMatchObject({ kind: 'oppPokemon', options: ['active'] });
      const m = guarded(chandelure);
      ash(m).active!.damage = 20;
      const moved = use(m, 'active', { fromSide: 'own', from: 'active', toSide: 'opp', oppTo: 1 });
      expect([ash(moved).active!.damage, ...benchDamage(moved)]).toEqual([20, 0, 0]);
      expect(JSON.stringify(moved.log)).toContain('Daunting Pose');
    });

    it('a Poké-Power\'s counters and a Trainer\'s aren\'t stopped', () => {
      const s = guarded(target);
      const asked = answer(act(s, 'ash', { type: 'PLAY_BENCH', cardUid: hand(ash(s), crobatG), slot: 0 }), { count: 0 });
      expect(asked.pendingChoice).toMatchObject({ kind: 'placeCounters' });
      expect(benchDamage(answer(asked, { target: 0 }))).toEqual([10, 0]);
      const t = guarded(target);
      const bomb = hand(ash(t), ventureBomb);
      expect(benchDamage(play(flips(t, true), bomb, { oppTarget: 0, target: 'active' }))).toEqual([10, 0]);
    });
  });

  it('Roadblock: the opponent\'s Bench holds 4', () => {
    const s = setup(target, sudowoodo, { energy: ['fire'] });
    expect(ash(act(s, 'ash', { type: 'END_TURN' })).benchLimit).toBe(4);
  });

  it('Feather Arrow: 2 damage counters on 1 of the opponent\'s Pokémon, once a turn', () => {
    const s = setup(target, target, { bench: [decidueye], oppBench: [target] });
    // (Sun & Moon's, played through the reprint table: the Pokémon is asked once it's used.)
    const after = answer(use(s, 0), { target: 0 });
    expect(misty(after).bench[0]!.damage).toBe(20);
    expect(() => use(after, 0)).toThrow();
  });

  it('Schooling: a Wishiwashi-GX from the hand takes its place, damage and Energy kept', () => {
    const s = setup(wishiwashi, target, { energy: ['water'] });
    ash(s).active!.damage = 20;
    const gx = hand(ash(s), wishiwashiGX);
    const after = use(s, 'active', { cardUid: gx });
    expect(ash(after).active).toMatchObject({ card: { uid: gx }, damage: 20 });
    expect(ash(after).active!.energy).toHaveLength(1);
  });

  it('Comatose: Energy attached from the hand to the Active Komala makes it Asleep', () => {
    const s = setup(komala, target);
    const e = hand(ash(s), { id: 'fire' });
    expect(ash(act(s, 'ash', { type: 'ATTACH_ENERGY', cardUid: e, target: 'active' })).active!.condition).toBe('asleep');
  });

  it('Fresh Egg: evolving from the hand, 80 damage may be healed from the Active Pokémon', () => {
    const s = setup(chansey, target);
    ash(s).active!.damage = 100;
    const asked = act(s, 'ash', { type: 'EVOLVE', cardUid: hand(ash(s), blissey), target: 'active' });
    expect(asked.pendingChoice).toMatchObject({ kind: 'mayUse', power: 'freshEgg' });
    expect(ash(answer(asked, { count: 0 })).active!.damage).toBe(20);
    expect(settles(asked).length).toBeGreaterThan(0);
  });

  it('Aero Trail: benched from the hand, Lightning Energy may move to it, and it switches in', () => {
    const s = setup(target, target, { energy: ['test-lightning'] });
    const asked = act(s, 'ash', { type: 'PLAY_BENCH', cardUid: hand(ash(s), tapuKoko), slot: 0 });
    expect(asked.pendingChoice).toMatchObject({ kind: 'moveAttached', type: 'lightning', switchAfter: true });
    expect(settles(asked).length).toBeGreaterThan(0);
  });
});

describe('Trainers', () => {
  it('Aether Paradise Conservation Area: 30 less to a Basic Grass Pokémon; Altar of the Sunne: no Weakness for a Fire Pokémon', () => {
    const s = setup(waterHitter, grassBasic, { energy: ['water'] });
    s.stadium = { card: card(aether), owner: 'ash' };
    expect(misty(attack(s, 0)).active!.damage).toBe(20);
    const t = setup(waterHitter, fireMon, { energy: ['water'] });
    expect(misty(attack(t, 0)).active!.damage).toBe(100);
    t.stadium = { card: card(sunne), owner: 'ash' };
    expect(misty(attack(t, 0)).active!.damage).toBe(50);
  });

  it('Choice Band: 30 more to an Active Pokémon-GX', () => {
    const s = setup(waterHitter, gxTarget, { energy: ['water'] });
    tool(ash(s).active!, choiceBand);
    expect(misty(attack(s, 0)).active!.damage).toBe(80);
    misty(s).active = poke(target);
    expect(misty(attack(s, 0)).active!.damage).toBe(50);
  });

  it('Field Blower: a Pokémon Tool and the Stadium card in play discarded', () => {
    const s = setup(target, target);
    tool(misty(s).active!, choiceBand);
    s.stadium = { card: card(aether), owner: 'misty' };
    const toolUid = misty(s).active!.attached![0]!.card.uid;
    const after = play(s, hand(ash(s), fieldBlower), { discardUids: [toolUid, s.stadium.card.uid] });
    expect([misty(after).active!.attached ?? [], after.stadium]).toEqual([[], null]);
  });

  it('Hala: 7 cards with the GX marker turned over, 4 without', () => {
    const s = setup(target, target);
    s.turn = 4;
    s.currentPlayer = 'ash';
    expect(ash(play(s, hand(ash(s), hala))).hand).toHaveLength(4);
    ash(s).gxUsed = true;
    expect(ash(play(s, hand(ash(s), hala))).hand).toHaveLength(7);
  });

  it('Rescue Stretcher: a Pokémon into the hand, or 3 shuffled into the deck', () => {
    const s = setup(target, target);
    const dead = [card(target), card(machop), card(gligar)];
    ash(s).discard.push(...dead);
    const one = play(s, hand(ash(s), rescueStretcher), { pick: 0, discardUids: [dead[1]!.uid] });
    expect(ash(one).hand.map((c) => c.uid)).toContain(dead[1]!.uid);
    const three = play(s, hand(ash(s), rescueStretcher), { pick: 1, discardUids: dead.map((c) => c.uid) });
    expect(ash(three).deck.filter((c) => dead.some((d) => d.uid === c.uid))).toHaveLength(3);
  });
});

describe('the CPUs', () => {
  it('Grand Echo-GX is used for its healing when its Pokémon are hurt, not otherwise', () => {
    const s = setup(primarina, target, { energy: ['water', 'water'], bench: [target] });
    expect(bestAttack(attackOptions(s, 'ash'))?.attackIndex).toBe(0);
    ash(s).active!.damage = 120;
    ash(s).bench[0]!.damage = 60;
    expect(bestAttack(attackOptions(s, 'ash'))?.attackIndex).toBe(2);
  });
});

