import { describe, expect, it } from 'vitest';
import type { CardDef, EnergyType, PokemonCardDef } from '../cards.js';
import { applyAction, type CardInstance, type GameState, type InPlayPokemon } from '../index.js';
import { attackOptions, bestAttack } from '../cpu/shared.js';
import { matchTemplate } from './ex-templates.js';
import { act, attack, C, duel, endTurn, F, flips, G, L, mon, P, playAuto, settles, W } from './test-kit.js';

// Sun & Moon (README: Generation 7, step 3): the Sun & Moon series' wordings read as the older templates (smWording), and
// sm1's own attacks, Abilities and Trainers. The cards are set up here, keyed as the effect tables have them (an SM promo id
// where sm1's card reprints it).
const D: EnergyType = 'darkness';
const ash = (s: GameState) => s.players.ash!;
const misty = (s: GameState) => s.players.misty!;

const LIB: Record<string, CardDef> = {};
const def = <T extends CardDef>(d: T) => ((LIB[d.id] = d), d);
const trainer = (id: string, name: string, extra: object = {}) => def({ id, kind: 'trainer', name, imageUrl: null, text: '', ...extra });
const power = (name: string) => ({ power: { name, text: '' } });

const wishiwashi = def(mon('sm1-44', 'Wishiwashi', W, 30, [['Water Gun', [W], 10]], power('Cowardice')));
const araquanid = def(mon('sm1-46', 'Araquanid', W, 100, [], { stage: 'stage1', ...power('Water Bubble') }));
const pyukumuku = def(mon('sm1-47', 'Pyukumuku', W, 60, [], power('Innards Out')));
const vikavolt = def(mon('smp-SM28', 'Vikavolt', L, 150, [], { stage: 'stage2', ...power('Strong Charge') }));
const muk = def(mon('sm1-58', 'Alolan Muk', P, 120, [], { stage: 'stage1', ...power('Power of Alchemy') }));
const toxapex = def(mon('sm1-63', 'Toxapex', P, 110, [], { stage: 'stage1', ...power('Toxic Spikes') }));
const lunala = def(mon('smp-SM17', 'Lunala-GX', P, 250, [['Moongeist Beam', [C], 120], ['Lunar Fall-GX', [C], 0]], { stage: 'stage2', pokemonGX: true, ...power('Psychic Transfer') }));
const umbreon = def(mon('smp-SM36', 'Umbreon-GX', D, 200, [['Dark Call-GX', [C], 0]], { stage: 'stage1', pokemonGX: true }));
const primarina = def(mon('smp-SM39', 'Primarina-GX', W, 250, [['Bubble Beat', [C], 10], ['Grand Echo-GX', [C], 0]], { stage: 'stage2', pokemonGX: true }));
const dragonair = def(mon('sm1-95', 'Dragonair', 'dragon' as EnergyType, 90, [['Dragon’s Wish', [C], 0]], { stage: 'stage1' }));
const togedemaru = def(mon('smp-SM09', 'Togedemaru', L, 70, [['Discharge', [C], 30]]));
const parasect = def(mon('sm1-5', 'Parasect', G, 110, [['Fury Cutter', [C], 10]], { stage: 'stage1' }));
const herdier = def(mon('sm1-104', 'Herdier', C, 90, [], { stage: 'stage1', evolvesFrom: 'Lillipup', ...power('Treasure Hunt') }));
const lillipup = def(mon('test-lillipup', 'Lillipup', C, 60, []));
const oranguru = def(mon('smp-SM13', 'Oranguru', C, 120, [], power('Instruct')));
const target = def(mon('test-target', 'Target', C, 200, []));
const smallBasic = def(mon('test-small', 'Small', C, 60, []));
const basicGX = def(mon('test-basic-gx', 'Tapu Koko-GX', L, 170, [], { pokemonGX: true }));
const burner = def(mon('test-burner', 'Burner', F, 200, [['Hit', [C], 50]]));
const soaker = def(mon('test-soaker', 'Soaker', W, 200, [['Hit', [C], 50]]));
def({ id: 'grass', kind: 'energy', name: 'Grass Energy', imageUrl: null, energyType: G });
def({ id: 'test-dce', kind: 'energy', name: 'Double Colorless Energy', imageUrl: null, energyType: C, amount: 2, basic: false });
const bigMalasada = trainer('sm1-114', 'Big Malasada');
const poisonBarb = trainer('sm1-124', 'Poison Barb');
const lillie = trainer('sm1-122', 'Lillie', { supporter: true });
const rotomDex = trainer('sm1-131', 'Rotom Dex');
const grunt = trainer('sm1-133', 'Team Skull Grunt', { supporter: true });
const potion = trainer('sm1-127', 'Potion');
const repel = trainer('sm1-130', 'Repel');

let n = 0;
const card = (d: CardDef | { id: string }): CardInstance => ({ uid: `${d.id}-${n++}`, defId: d.id });
const poke = (d: PokemonCardDef, energy: string[] = []): InPlayPokemon => ({ card: card(d), evolvedFrom: [], damage: 0, energy: energy.map((e) => card({ id: e })), playedTurn: 0 });
function setup(attacker: PokemonCardDef, defender: PokemonCardDef, opts: { energy?: string[]; bench?: PokemonCardDef[]; oppBench?: PokemonCardDef[] } = {}): GameState {
  const s = duel('charmander', 'charmander');
  s.cards = { ...s.cards, ...LIB };
  ash(s).active = poke(attacker, opts.energy ?? ['psychic', 'psychic', 'psychic']);
  misty(s).active = poke(defender);
  (opts.bench ?? []).forEach((d, i) => (ash(s).bench[i] = poke(d)));
  (opts.oppBench ?? []).forEach((d, i) => (misty(s).bench[i] = poke(d)));
  return s;
}
const hand = (s: GameState, player: string, d: CardDef | { id: string }) => {
  const c = card(d);
  s.players[player]!.hand.push(c);
  return c.uid;
};
const use = (s: GameState, source: 'active' | number, choices = {}, player = 'ash') => act(s, player, { type: 'USE_POWER', source, choices });
const play = (s: GameState, cardUid: string, choices = {}, player = 'ash') => act(s, player, { type: 'PLAY_TRAINER', cardUid, choices });
const key = (m: ReturnType<typeof matchTemplate>) => (m && !('misfit' in m) ? m[0] : m);
/** An SM card's attack text matched as the generator matches it (xy and sm). */
const sm = (text: string, name: string, damage: number) => key(matchTemplate(text, name, damage, [], true, true));

describe('the Sun & Moon wordings (smWording)', () => {
  it('read "their" as "his or her", "for each heads" as "times the number of heads", "Then, shuffle your deck" as "Shuffle your deck afterward"', () => {
    expect(sm('Your opponent switches their Active Pokémon with 1 of their Benched Pokémon.', 'Butterfree', 80)).toBe('opponentSwitches');
    expect(sm('Flip 3 coins. This attack does 20 damage for each heads.', 'Torracat', 20)).toBe('perHeads');
    expect(sm('Search your deck for up to 2 Basic Pokémon and put them onto your Bench. Then, shuffle your deck.', 'Corsola', 0)).toBe('benchSearch');
    expect(sm('Flip a coin until you get tails. This attack does 30 damage for each heads.', 'Pyukumuku', 30)).toBe('untilTails');
  });

  it('read Energy discarded "from" a Pokémon, GX attacks without their reminder, and the next-turn changes', () => {
    expect(sm('Discard an Energy from this Pokémon.', 'Torracat', 90)).toBe('discardAnyAmountXY');
    expect(sm('Flip a coin. If heads, discard an Energy from your opponent’s Active Pokémon.', 'Sandile', 30)).toBe('flipDiscardDefenderEnergy');
    expect(sm('Your opponent’s Active Pokémon is now Burned. (You can’t use more than 1 GX attack in a game.)', 'Incineroar-GX', 200)).toBe('condition');
    expect(sm('During your opponent’s next turn, this Pokémon takes 20 less damage from attacks (after applying Weakness and Resistance).', 'Cloyster', 80)).toBe('guardAfter');
    expect(sm('During your opponent’s next turn, the Defending Pokémon’s attacks do 50 less damage (before applying Weakness and Resistance).', 'Stoutland', 50)).toBe('charm');
    expect(sm('During your next turn, this Pokémon’s attacks do 20 more damage to your opponent’s Active Pokémon (before applying Weakness and Resistance).', 'Lillipup', 0)).toBe('nextTurnMoreSelf');
    expect(sm('This attack does 10 more damage times the amount of Water Energy attached to this Pokémon.', 'Poliwag', 30)).toBe('perTypedProvidedMoreXY');
  });

  it("aren't read on older cards (no older card's match changes)", () => {
    expect(key(matchTemplate('Your opponent switches their Active Pokémon with 1 of their Benched Pokémon.', 'Butterfree', 80, [], true))).toBeNull();
  });
});

describe('Sun & Moon attacks', () => {
  it('Fury Cutter: 20, 60 or 120 more for 1, 2 or 3 heads', () => {
    const s = setup(parasect, target);
    expect(misty(attack(flips(s, true, false, false), 0)).active!.damage).toBe(30);
    expect(misty(attack(flips(s, true, true, true), 0)).active!.damage).toBe(130);
  });

  it('Discharge: every Energy card providing Lightning discarded, 30 for each (Rainbow Energy too, not Double Colorless)', () => {
    const s = setup(togedemaru, target, { energy: ['lightning', 'base5-17', 'test-dce'] });
    s.cards = { ...s.cards, 'base5-17': { id: 'base5-17', kind: 'energy', name: 'Rainbow Energy', imageUrl: null, energyType: 'colorless', anyType: true, basic: false } };
    const after = attack(s, 0);
    expect(misty(after).active!.damage).toBe(60);
    expect(ash(after).active?.energy.map((e) => e.defId) ?? []).toEqual(['test-dce']);
  });

  it('Moongeist Beam: the Defending Pokémon can\'t be healed during the opponent\'s next turn', () => {
    const s = setup(lunala, target);
    const hit = attack(s, 0);
    expect(misty(hit).active!.damage).toBe(120);
    const uid = hand(hit, 'misty', potion);
    const healed = playAuto(hit, 'misty', uid);
    expect(misty(healed).active!.damage).toBe(120);
  });

  it('Lunar Fall-GX: a Basic Pokémon that isn\'t a Pokémon-GX is Knocked Out, the GX marker turned; a Pokémon-GX can\'t be chosen', () => {
    const s = setup(lunala, basicGX, { oppBench: [smallBasic] });
    const res = applyAction(s, 'ash', { type: 'ATTACK', attackIndex: 1, choices: { oppTarget: 'active' } });
    expect(res.ok).toBe(false);
    const after = attack(s, 1, { oppTarget: 0 });
    expect(misty(after).bench[0]).toBeNull();
    expect(ash(after).gxUsed).toBe(true);
  });

  it('Dark Call-GX: 2 Energy as an amount: a Double Colorless Energy alone is all; basic Energy two cards, from one Pokémon or two', () => {
    const s = setup(umbreon, target, { oppBench: [smallBasic] });
    misty(s).active!.energy = [card({ id: 'test-dce' }), card({ id: 'water' })];
    misty(s).bench[0]!.energy = [card({ id: 'water' })];
    const [dce, water] = misty(s).active!.energy;
    const alone = attack(s, 0, { oppTarget: 'active', oppEnergyUid: dce!.uid, oppTo: 0 });
    expect(misty(alone).active!.energy.map((e) => e.defId)).toEqual(['water']);
    expect(misty(alone).bench[0]!.energy).toHaveLength(1);
    const split = attack(s, 0, { oppTarget: 'active', oppEnergyUid: water!.uid, oppTo: 0 });
    expect([misty(split).active!.energy.map((e) => e.defId), misty(split).bench[0]!.energy.length]).toEqual([['test-dce'], 0]);
    misty(s).active!.energy = [card({ id: 'water' }), card({ id: 'water' })];
    const both = attack(s, 0, { oppTarget: 'active', oppEnergyUid: misty(s).active!.energy[0]!.uid, oppTo: 'active' });
    expect([misty(both).active!.energy.length, misty(both).bench[0]!.energy.length]).toEqual([0, 1]);
  });

  it('Dark Call-GX: every answer the CPUs and the player can give settles', () => {
    const s = setup(umbreon, target, { oppBench: [smallBasic] });
    misty(s).active!.energy = [card({ id: 'test-dce' }), card({ id: 'water' }), card({ id: 'fire' })];
    misty(s).bench[0]!.energy = [card({ id: 'water' }), card({ id: 'fire' })];
    const after = attack(s, 0, { oppTarget: 'active', oppEnergyUid: misty(s).active!.energy[1]!.uid, oppTo: 0 });
    if (after.pendingChoice) settles(after);
    expect(bestAttack(attackOptions(s, 'ash'))?.attackIndex).toBe(0);
  });

  it('Grand Echo-GX: every one of the player\'s Pokémon healed; the CPUs use it with 100 damage or more on their Pokémon (cpuGX)', () => {
    const s = setup(primarina, target, { bench: [smallBasic] });
    ash(s).active!.damage = 80;
    ash(s).bench[0]!.damage = 40;
    const after = attack(s, 1);
    expect([ash(after).active!.damage, ash(after).bench[0]!.damage]).toEqual([0, 0]);
    expect(bestAttack(attackOptions(s, 'ash'))?.attackIndex).toBe(1);
    ash(s).bench[0]!.damage = 0;
    expect(bestAttack(attackOptions(s, 'ash'))?.attackIndex).toBe(0);
  });

  it("Dragon's Wish: any number of Energy cards from the hand during the player's next turn", () => {
    const s = setup(dragonair, target);
    let next = endTurn(attack(s, 0), 'misty');
    const first = hand(next, 'ash', { id: 'water' });
    const second = hand(next, 'ash', { id: 'water' });
    next = act(next, 'ash', { type: 'ATTACH_ENERGY', cardUid: first, target: 'active' });
    next = act(next, 'ash', { type: 'ATTACH_ENERGY', cardUid: second, target: 'active' });
    expect(ash(next).active!.energy).toHaveLength(5);
  });
});

describe('Sun & Moon Abilities', () => {
  it('Power of Alchemy: Basic Pokémon have no Abilities, Evolution Pokémon keep theirs', () => {
    const s = setup(oranguru, target, { bench: [muk] });
    ash(s).hand = [];
    expect(applyAction(s, 'ash', { type: 'USE_POWER', source: 'active', choices: {} }).ok).toBe(false);
    ash(s).bench[0] = null;
    expect(ash(use(s, 'active')).hand).toHaveLength(3);
  });

  it('Water Bubble: no damage from the opponent\'s Fire Pokémon\'s attacks, Water ones\' as usual', () => {
    for (const [attacker, damage] of [[burner, 0], [soaker, 50]] as const) {
      const s = setup(attacker, araquanid, { energy: ['fire'] });
      expect(misty(attack(s, 0)).active!.damage, attacker.name).toBe(damage);
    }
  });

  it('Innards Out: Knocked Out as the Active Pokémon, 6 damage counters on the Attacking Pokémon', () => {
    const s = setup(burner, pyukumuku, { energy: ['fire'] });
    misty(s).active!.damage = 10;
    misty(s).bench[0] = poke(target);
    expect(ash(attack(s, 0)).active!.damage).toBe(60);
  });

  it('Toxic Spikes: the opponent\'s new Active Pokémon after a retreat is Poisoned', () => {
    const s = setup(target, smallBasic, { oppBench: [toxapex] });
    ash(s).active!.energy = [card({ id: 'water' })];
    ash(s).bench[0] = poke(smallBasic);
    const after = act(s, 'ash', { type: 'RETREAT', slot: 0, energyUids: [ash(s).active!.energy[0]!.uid] });
    expect(ash(after).active!.poison).toBeGreaterThan(0);
    expect(ash(after).bench[0]!.poison ?? 0).toBe(0);
  });

  it('Cowardice: its cards discarded and it goes back into the hand; not the turn it came into play', () => {
    const s = setup(target, smallBasic, { bench: [wishiwashi] });
    ash(s).bench[0]!.energy = [card({ id: 'water' })];
    const after = use(s, 0);
    expect(ash(after).bench[0]).toBeNull();
    expect(ash(after).hand.some((c) => c.defId === 'sm1-44')).toBe(true);
    expect(ash(after).discard.some((c) => c.defId === 'water')).toBe(true);
    ash(s).bench[0]!.playedTurn = s.turn;
    expect(applyAction(s, 'ash', { type: 'USE_POWER', source: 0, choices: {} }).ok).toBe(false);
  });

  it('Strong Charge: a Grass Energy card and a Lightning Energy card from the deck, one of each', () => {
    const s = setup(vikavolt, target);
    ash(s).deck = [card({ id: 'grass' }), card({ id: 'grass' }), card({ id: 'lightning' }), card({ id: 'water' })];
    const asked = use(s, 'active');
    expect(asked.pendingChoice?.kind).toBe('pickFromDeck');
    for (const end of settles(asked)) {
      const attached = ash(end).active!.energy.map((e) => e.defId).filter((d) => d !== 'psychic');
      expect(attached.filter((d) => d === 'grass').length).toBeLessThanOrEqual(1);
      expect(attached.filter((d) => d === 'lightning').length).toBeLessThanOrEqual(1);
    }
  });

  it('Treasure Hunt: played from the hand to evolve, an Item card from the discard pile may go into the hand', () => {
    const s = setup(lillipup, target);
    ash(s).active!.playedTurn = 1;
    ash(s).discard = [card(potion), card(lillie), card({ id: 'water' })];
    const evolved = act(s, 'ash', { type: 'EVOLVE', cardUid: hand(s, 'ash', herdier), target: 'active' });
    // The one Item card is the only option: taken at once (the same-card rule's "up to" picks take the most).
    expect(ash(evolved).hand.map((c) => c.defId)).toContain('sm1-127');
    expect(ash(evolved).discard.map((c) => c.defId)).toEqual(['sm1-122', 'water']);
  });
});

describe('Sun & Moon Trainers', () => {
  it('Big Malasada: 20 healed and the Special Condition picked removed', () => {
    const s = setup(target, smallBasic);
    Object.assign(ash(s).active!, { damage: 30, condition: 'asleep', poison: 10 });
    const after = play(s, hand(s, 'ash', bigMalasada), { pick: 1 });
    expect(ash(after).active!.damage).toBe(10);
    expect([ash(after).active!.condition, ash(after).active!.poison ?? 0]).toEqual(['asleep', 0]);
  });

  it("Lillie: cards drawn until the hand has 6, or 8 on the player's first turn", () => {
    const s = setup(target, smallBasic);
    ash(s).hand = [];
    expect(ash(play(s, hand(s, 'ash', lillie))).hand).toHaveLength(6);
    const first = { ...s, turn: 2 };
    expect(ash(play(first, hand(first, 'ash', lillie))).hand).toHaveLength(8);
  });

  it('Rotom Dex: the Prize cards shuffled into the deck, as many taken back', () => {
    const s = setup(target, smallBasic);
    ash(s).prizes = ash(s).prizes.slice(0, 3);
    const deck = ash(s).deck.length;
    const after = play(s, hand(s, 'ash', rotomDex));
    expect([ash(after).prizes.length, ash(after).deck.length]).toEqual([3, deck]);
  });

  it("Team Skull Grunt: 2 Energy cards from the opponent's hand discarded, the player's pick", () => {
    const s = setup(target, smallBasic);
    misty(s).hand = [card({ id: 'water' }), card({ id: 'fire' }), card({ id: 'grass' }), card(potion)];
    const asked = play(s, hand(s, 'ash', grunt));
    for (const end of settles(asked)) expect(misty(end).hand.filter((c) => c.defId !== 'sm1-127')).toHaveLength(1);
  });

  it('Poison Barb: the Pokémon that damages its Active Pokémon is Poisoned', () => {
    const s = setup(burner, target, { energy: ['fire'] });
    (misty(s).active!.attached ??= []).push({ card: card(poisonBarb), until: Number.MAX_SAFE_INTEGER, tool: true });
    expect(ash(attack(s, 0)).active!.poison).toBeGreaterThan(0);
  });

  it("Repel: the opponent picks the Pokémon that comes in", () => {
    const s = setup(target, smallBasic, { oppBench: [target, toxapex] });
    const asked = play(s, hand(s, 'ash', repel));
    expect(asked.pendingChoice).toMatchObject({ player: 'misty', kind: 'switchIn' });
    settles(asked);
  });
});
