import { describe, expect, it } from 'vitest';
import type { CardDef, PokemonCardDef } from '../cards.js';
import { applyAction, type CardInstance, type GameState, type InPlayPokemon } from '../index.js';
import { attackOptions, bestAttack } from '../cpu/shared.js';
import { powerActive } from '../powers.js';
import { inPlayDef } from '../status.js';
import { act, attack, C, duel, endTurn, F, FI, flips, G, L, mon, P, settles, W } from './test-kit.js';

const M = 'metal' as const;

// Celestial Storm (README: Generation 7, step 3): sm7's attacks, Abilities and Trainers. The cards are set up here, keyed as
// the effect tables have them (an SM promo id where sm7's card reprints it).
const ash = (s: GameState) => s.players.ash!;
const misty = (s: GameState) => s.players.misty!;

const LIB: Record<string, CardDef> = {};
const def = <T extends CardDef>(d: T) => ((LIB[d.id] = d), d);
const trainer = (id: string, name: string, extra: object = {}) => def({ id, kind: 'trainer', name, imageUrl: null, text: '', ...extra });
const power = (name: string) => ({ power: { name, text: '' } });

const ariados = def(mon('sm7-6', 'Ariados', G, 70, [['Reactive Poison', [C], 20], ['Spider Trap', [C], 0]], { stage: 'stage1' }));
const shiftry = def(mon('sm7-14', 'Shiftry-GX', G, 240, [['Den of Iniquity-GX', [C], 0]], { stage: 'stage1', pokemonGX: true }));
const volbeat = def(mon('sm7-17', 'Volbeat', G, 70, [['Pheromone Catch', [C], 20]]));
const illumise = def(mon('sm7-18', 'Illumise', G, 70, [['Pheromone Signals', [C], 20]]));
const blaziken = def(mon('sm7-28', 'Blaziken-GX', F, 240, [['Blaze Out-GX', [C], 0]], { stage: 'stage2', pokemonGX: true }));
const articuno = def(mon('sm7-31', 'Articuno-GX', W, 170, [['Ice Wing', [C], 130], ['Cold Crush-GX', [C], 0]], { pokemonGX: true, ...power('Legendary Ascent') }));
const wailmer = def(mon('sm7-39', 'Wailmer', W, 120, [['Wave Swallower', [C], 50]]));
const wailord = def(mon('sm7-40', 'Wailord', W, 220, [['Dwindling Wave', [C], 200]], { stage: 'stage1' }));
const clamperl = def(mon('sm7-41', 'Clamperl', W, 50, [], power('Evolutionary Advantage')));
const huntail = def(mon('sm7-42', 'Huntail', W, 110, [], { stage: 'stage1', evolvesFrom: 'Clamperl' }));
const electrode = def(mon('sm7-48', 'Electrode-GX', L, 190, [['Crush and Burn-GX', [C], 30]], { stage: 'stage1', pokemonGX: true, ...power('Extra Energy Bomb') }));
const manectric = def(mon('smp-SM130', 'Manectric', L, 110, [], { stage: 'stage1', evolvesFrom: 'Electrike', ...power('Electric Start') }));
const minun = def(mon('sm7-54', 'Minun', L, 70, [['Ditch and Draw', [C], 0]]));
const oricorio = def(mon('sm7-55', 'Oricorio', L, 90, [['Zappy Pom-Poms', [C], 0]]));
const mime = def(mon('sm7-56', 'Mr. Mime-GX', P, 150, [['Breakdown', [C], 0], ['Life Trick-GX', [C], 0]], { pokemonGX: true, ...power('Magic Evens') }));
const lunatone = def(mon('sm7-61', 'Lunatone', P, 80, [], power('Sol Shade')));
const solrock = def(mon('sm7-62', 'Solrock', P, 90, [], power('Sunbeam')));
const banette = def(mon('sm7-65', 'Banette', P, 90, [], { stage: 'stage1', evolvesFrom: 'Shuppet', ...power('Red Eyes') }));
const shuppet = def(mon('test-shuppet', 'Shuppet', P, 60, []));
const palossand = def(mon('sm7-82', 'Palossand-GX', FI, 210, [['Sandy Fear-GX', [C], 60]], { stage: 'stage1', pokemonGX: true }));
const minior = def(mon('sm7-83', 'Minior', FI, 90, [], power('Falling Star')));
const jirachi = def(mon('sm7-97', 'Jirachi ◇', M, 80, [['Perish Dream', [C], 10]], { prismStar: true, ...power('Wish Upon a Star') }));
const celesteela = def(mon('smp-SM131', 'Celesteela', M, 140, [['Moon Raker', [M, C, C, C, C], 160]], { ultraBeast: true }));
const stakataka = def(mon('sm7-102', 'Stakataka-GX', M, 180, [['Gigaton Stomp', [C], 120]], { pokemonGX: true, ultraBeast: true, ...power('Ultra Wall') }));
const sceptile = def(mon('sm7-10', 'Sceptile', G, 140, [], { stage: 'stage2', ...power('Power of Nature') }));
const rayquaza = def(mon('sm7-109', 'Rayquaza-GX', 'dragon', 180, [], { pokemonGX: true, ...power('Stormy Winds') }));
const dunsparce = def(mon('sm7-110', 'Dunsparce', C, 50, [['Strike and Run', [C], 0]]));
const slaking = def(mon('sm7-115', 'Slaking', C, 160, [['Critical Move', [C], 160]], { stage: 'stage2', ...power('Lazy') }));
const whismur = def(mon('sm7-116', 'Whismur', C, 60, [['Bawl', [C], 0]]));
const metagross = def(mon('sm7-95', 'Metagross', M, 170, [], { stage: 'stage2', ...power('Extend') }));
const fireAbility = def(mon('sm7-24', 'Magcargo', F, 90, [], { stage: 'stage1', ...power('Smooth Over') }));
const target = def(mon('test-target', 'Target', C, 200, [['Hit', [C], 50]]));
const small = def(mon('test-small', 'Small', C, 60, [['Hit', [C], 10]]));
const gxTarget = def(mon('test-gx', 'Big-GX', C, 250, [['Hit', [C], 20], ['Smash', [C], 200], ['Odd', [C], 30]], { pokemonGX: true }));
const beast = def(mon('test-beast', 'Beast', C, 200, [['Hit', [C], 50]], { ultraBeast: true }));
def({ id: 'metal', kind: 'energy', name: 'Metal Energy', imageUrl: null, energyType: M, basic: true });
def({ id: 'test-dce', kind: 'energy', name: 'Double Colorless Energy', imageUrl: null, energyType: C, amount: 2, basic: false });
const beastBall = trainer('sm7-125', 'Beast Ball');
const hiker = trainer('sm7-133', 'Hiker', { supporter: true });
const hustleBelt = trainer('sm7-134', 'Hustle Belt');
const rainbowBrush = trainer('sm7-141', 'Rainbow Brush');
const shrine = trainer('sm7-143', 'Shrine of Punishment');
const skyPillar = trainer('sm7-144', 'Sky Pillar');
const stevens = trainer('sm7-145', 'Steven’s Resolve', { supporter: true });
const tateLiza = trainer('sm7-148', 'Tate & Liza', { supporter: true });
const expedition = trainer('sm7-150', 'Underground Expedition', { supporter: true });

let n = 0;
const card = (d: CardDef | { id: string }): CardInstance => ({ uid: `${d.id}-${n++}`, defId: d.id });
const poke = (d: PokemonCardDef, energy: string[] = []): InPlayPokemon => ({ card: card(d), evolvedFrom: [], damage: 0, energy: energy.map((e) => card({ id: e })), playedTurn: 0 });
function setup(attacker: PokemonCardDef, defender: PokemonCardDef, opts: { energy?: string[]; bench?: PokemonCardDef[]; oppBench?: PokemonCardDef[] } = {}): GameState {
  const s = duel('charmander', 'charmander');
  s.cards = { ...s.cards, ...LIB };
  ash(s).active = poke(attacker, opts.energy ?? ['psychic', 'psychic', 'psychic', 'psychic', 'psychic']);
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
const error = (r: ReturnType<typeof applyAction>) => (r.ok ? '' : r.error);
const sides = (s: GameState) => [ash(s), misty(s)];

describe('Celestial Storm attacks', () => {
  it('Spider Trap: a Benched Pokémon may be switched in; the Active Pokémon is then Asleep and Poisoned', () => {
    const s = setup(ariados, target, { oppBench: [small] });
    const switched = attack(s, 1, { benchSlot: 0 });
    expect([misty(switched).active!.card.defId, (misty(switched).active!.poison ?? 0) > 0]).toEqual(['test-small', true]);
    expect((switched.log ?? []).map((l) => l.text)).toContain('Small is now Asleep.');
    expect(misty(attack(s, 1, { benchSlot: -1 })).active!.card.defId).toBe('test-target');
  });

  it('Den of Iniquity-GX: one of the opponent\'s Pokémon shuffled into their deck; the CPUs use it against a Pokémon-GX', () => {
    const s = setup(shiftry, target, { oppBench: [gxTarget] });
    const cards = misty(s).deck.length + misty(s).hand.length;
    const after = attack(s, 0, { oppTarget: 0 });
    expect([misty(after).bench[0], misty(after).deck.length + misty(after).hand.length]).toEqual([null, cards + 1]);
    expect(bestAttack(attackOptions(s, 'ash'))?.attackIndex).toBe(0);
  });

  it("Pheromone Catch: 100 more after the player's Illumise used Pheromone Signals on their last turn", () => {
    const s = setup(volbeat, target);
    expect(misty(attack(s, 0)).active!.damage).toBe(20);
    ash(s).attackedWith = { attack: illumise.attacks[0]!, source: illumise.id, turn: s.turn - 2 };
    expect(misty(attack(s, 0)).active!.damage).toBe(120);
  });

  it('Blaze Out-GX: as Dark Call-GX, a Double Colorless Energy is all 2', () => {
    const s = setup(blaziken, target);
    misty(s).active!.energy = [card({ id: 'test-dce' }), card({ id: 'water' })];
    const after = attack(s, 0, { oppTarget: 'active', oppEnergyUid: misty(s).active!.energy[0]!.uid });
    expect(misty(after).active!.energy.map((e) => e.defId)).toEqual(['water']);
  });

  it('Cold Crush-GX: every Energy card on both Active Pokémon discarded', () => {
    const s = setup(articuno, target, { energy: ['water', 'water'] });
    misty(s).active!.energy = [card({ id: 'water' }), card({ id: 'test-dce' })];
    const after = attack(s, 1);
    expect([ash(after).active!.energy.length, misty(after).active!.energy.length]).toEqual([0, 0]);
  });

  it('Wave Swallower and Dwindling Wave', () => {
    const s = setup(wailmer, target);
    ash(s).active!.damage = 100;
    expect(ash(attack(flips(s, true, true, false), 0)).active!.damage).toBe(0);
    const w = setup(wailord, target);
    w.players.ash!.active!.damage = 30;
    expect(misty(attack(w, 0)).active!.damage).toBe(80);
  });

  it('Evolutionary Advantage: going second, Clamperl evolves on its player\'s first turn', () => {
    const s = setup(target, target, { bench: [clamperl] });
    const second = { ...s, turn: 2 };
    expect(ash(act(second, 'ash', { type: 'EVOLVE', cardUid: hand(second, 'ash', huntail), target: 0 })).bench[0]!.card.defId).toBe('sm7-42');
    ash(s).bench[0] = poke(small);
    expect(error(applyAction({ ...s, turn: 2 }, 'ash', { type: 'EVOLVE', cardUid: hand(s, 'ash', huntail), target: 0 }))).toBeTruthy();
  });

  it('Crush and Burn-GX: any Energy cards from the player\'s Pokémon, 50 more for each', () => {
    const s = setup(electrode, target, { energy: ['lightning', 'lightning'], bench: [small] });
    ash(s).bench[0]!.energy = [card({ id: 'water' })];
    const uids = [ash(s).active!.energy[0]!.uid, ash(s).bench[0]!.energy[0]!.uid];
    expect(misty(attack(s, 0, { energyUids: uids })).active!.damage).toBe(130);
  });

  it('Ditch and Draw: any cards discarded, then cards drawn until there are 5', () => {
    const s = setup(minun, target);
    ash(s).hand = [card(small), card(small)];
    const asked = attack(s, 0);
    for (const end of settles(asked)) expect(ash(end).hand).toHaveLength(5);
  });

  it('Zappy Pom-Poms: 30 to each Pokémon-GX and Pokémon-EX, both players\'', () => {
    const s = setup(oricorio, gxTarget, { bench: [gxTarget, small], oppBench: [gxTarget] });
    const after = attack(s, 0);
    expect([misty(after).active!.damage, misty(after).bench[0]!.damage, ash(after).bench[0]!.damage, ash(after).bench[1]!.damage, ash(after).active!.damage]).toEqual([30, 30, 30, 0, 0]);
  });

  it('Magic Evens: even tens up to 260 prevented, only from the opponent; Life Trick-GX heals it all', () => {
    const s = setup(gxTarget, mime);
    expect(misty(attack(s, 0)).active!.damage).toBe(0);
    expect(misty(attack(s, 1)).active!.damage).toBe(0);
    expect(misty(attack(s, 2)).active!.damage).toBe(30);
    const own = setup(mime, target);
    own.players.ash!.active!.damage = 120;
    expect(ash(attack(own, 1)).active!.damage).toBe(0);
  });

  it('Sandy Fear-GX: the Pokémon discarded from the top 13 of the opponent\'s deck, 60 for each', () => {
    const s = setup(palossand, target);
    misty(s).deck = [card(small), card({ id: 'water' }), card(small), card({ id: 'water' }), card({ id: 'fire' })];
    const asked = attack(s, 0);
    let t = asked;
    for (let i = 0; i < 2; i++) t = act(t, 'ash', { type: 'RESOLVE_CHOICE', cardUid: misty(t).deck.find((c) => c.defId === 'test-small')!.uid });
    expect(misty(t).active!.damage).toBe(120);
    settles(asked);
  });

  it('Strike and Run: the switch is offered only once a Pokémon was put onto the Bench', () => {
    const s = setup(dunsparce, target);
    ash(s).deck = [card(small), card({ id: 'water' })];
    // The one Basic Pokémon is taken at once (the same-card rule); then the switch is asked.
    const asked = attack(s, 0);
    expect(asked.pendingChoice).toMatchObject({ kind: 'switchIn', optional: true });
    settles(asked);
    ash(s).deck = [card({ id: 'water' })];
    const none = attack(s, 0);
    expect(act(none, 'ash', { type: 'RESOLVE_CHOICE' }).pendingChoice).toBeUndefined();
  });

  it('Perish Dream: it\'s Asleep; the Defending Pokémon is Knocked Out at the end of the opponent\'s next turn', () => {
    const s = setup(jirachi, target, { oppBench: [small] });
    const after = attack(s, 0);
    expect((after.log ?? []).map((l) => l.text)).toContain('Jirachi ◇ is now Asleep.');
    const next = endTurn(after, 'misty');
    expect(misty(next).discard.some((c) => c.defId === 'test-target')).toBe(true);
  });

  it('Moon Raker: one Metal Energy while both players\' Prize cards add up to 6', () => {
    const s = setup(celesteela, target, { energy: ['metal'] });
    expect(error(applyAction(s, 'ash', { type: 'ATTACK', attackIndex: 0 }))).toBeTruthy();
    ash(s).prizes = ash(s).prizes.slice(0, 3);
    misty(s).prizes = misty(s).prizes.slice(0, 3);
    expect(misty(attack(s, 0)).active!.damage).toBe(160);
  });

  it('Bawl: only on turn 2; no Trainer cards for the opponent next turn', () => {
    const s = setup(whismur, target);
    expect(error(applyAction(s, 'ash', { type: 'ATTACK', attackIndex: 0 }))).toContain('Bawl');
    expect(misty(attack({ ...s, turn: 2 }, 0)).noTrainersUntil).toBe(3);
  });
});

describe('Celestial Storm Abilities', () => {
  it('Power of Nature and Ultra Wall', () => {
    const s = setup(beast, target, { energy: ['psychic'] });
    misty(s).active!.energy = [card({ id: 'grass' })];
    misty(s).bench[0] = poke(sceptile);
    expect(misty(attack(s, 0)).active!.damage).toBe(0);
    const wall = setup(target, beast, { energy: ['psychic'] });
    wall.players.misty!.bench[0] = poke(stakataka);
    wall.players.misty!.bench[1] = poke(stakataka);
    expect(misty(attack(wall, 0)).active!.damage).toBe(30);
  });

  it('Sol Shade and Lazy switch Abilities off; Sunbeam gives Lunatone 130 HP', () => {
    const s = setup(target, target, { bench: [lunatone, fireAbility] });
    const fire = () => ash(s).bench[1]!;
    expect(powerActive(fire(), s.cards, sides(s))).toBe(true);
    ash(s).bench[2] = poke(solrock);
    expect(powerActive(fire(), s.cards, sides(s))).toBe(false);
    const lazy = setup(target, slaking, { bench: [fireAbility] });
    expect(powerActive(ash(lazy).bench[0]!, lazy.cards, sides(lazy))).toBe(false);
    const after = act(s, 'ash', { type: 'ATTACH_ENERGY', cardUid: hand(s, 'ash', { id: 'psychic' }), target: 'active' });
    expect(inPlayDef(after.cards, ash(after).bench[0]!).hp).toBe(130);
  });

  it('Electric Start: going second, it may be put down in the setup', () => {
    const s = setup(target, target);
    Object.assign(s, { phase: 'setup' });
    for (const p of sides(s)) p.active = null;
    expect(error(applyAction(s, 'ash', { type: 'SET_ACTIVE', cardUid: hand(s, 'ash', manectric) }))).toBeTruthy();
    expect(misty(act(s, 'misty', { type: 'SET_ACTIVE', cardUid: hand(s, 'misty', manectric) })).active!.card.defId).toBe('smp-SM130');
  });

  it('Extra Energy Bomb: Electrode-GX Knocked Out, 5 Energy cards to the player\'s other Pokémon (not a Pokémon-GX)', () => {
    const s = setup(target, target, { bench: [electrode, small, gxTarget] });
    ash(s).discard = Array.from({ length: 6 }, () => card({ id: 'lightning' }));
    const asked = use(s, 0);
    for (const end of settles(asked)) {
      expect(ash(end).bench.some((p) => p?.card.defId === 'sm7-48')).toBe(false);
      expect(ash(end).bench.find((p) => p?.card.defId === 'test-gx')?.energy ?? []).toHaveLength(0);
    }
  });

  it('Falling Star: from the hand, Minior is the new Active Pokémon', () => {
    const s = setup(target, target);
    const after = act(s, 'ash', { type: 'USE_CARD_POWER', cardUid: hand(s, 'ash', minior) });
    expect([ash(after).active!.card.defId, ash(after).bench[0]!.card.defId]).toEqual(['sm7-83', 'test-target']);
  });

  it('Wish Upon a Star: taken face down, Jirachi ◇ goes onto the Bench for 1 more Prize card', () => {
    const s = setup(target, small, { energy: ['psychic'] });
    misty(s).active!.damage = 10;
    misty(s).bench[0] = poke(target);
    ash(s).prizes[ash(s).prizes.length - 1] = card(jirachi);
    // Asked as the turn ends.
    const asked = attack(s, 0);
    expect(asked.pendingChoice).toMatchObject({ kind: 'wishUponAStar' });
    const yes = act(asked, 'ash', { type: 'RESOLVE_CHOICE', count: 0 });
    expect([ash(yes).bench[0]?.card.defId, ash(yes).prizes.length]).toEqual(['sm7-97', ash(s).prizes.length - 2]);
    settles(asked);
  });

  it('Stormy Winds and Red Eyes', () => {
    const s = setup(target, target);
    ash(s).discard = [card({ id: 'grass' })];
    const asked = act(s, 'ash', { type: 'PLAY_BENCH', cardUid: hand(s, 'ash', rayquaza), slot: 0 });
    for (const end of settles(asked)) expect(ash(end).bench[0]!.energy.length).toBeLessThanOrEqual(1);
    const red = setup(target, target, { bench: [shuppet] });
    red.players.misty!.discard = [card(small)];
    const r = act(red, 'ash', { type: 'EVOLVE', cardUid: hand(red, 'ash', banette), target: 0 });
    expect(r.pendingChoice).toMatchObject({ kind: 'darknessRestore', optional: true });
    expect(misty(act(r, 'ash', { type: 'RESOLVE_CHOICE', cardUid: misty(r).discard[0]!.uid })).bench[0]!.card.defId).toBe('test-small');
    settles(r);
  });
});

describe('Celestial Storm Trainers', () => {
  it("Steven's Resolve: the turn ends, unless the Active Pokémon has Extend", () => {
    const s = setup(target, target);
    ash(s).deck = [card(small), card(target), card({ id: 'water' }), card({ id: 'fire' })];
    const asked = play(s, hand(s, 'ash', stevens));
    for (const end of settles(asked)) expect(end.currentPlayer).toBe('misty');
    const extend = setup(metagross, target);
    extend.players.ash!.deck = ash(s).deck;
    for (const end of settles(play(extend, hand(extend, 'ash', stevens)))) expect(end.currentPlayer).toBe('ash');
  });

  it('Beast Ball: an Ultra Beast Prize card may be taken, Beast Ball taking its place', () => {
    const s = setup(target, target);
    ash(s).prizes[0] = card(beast);
    const uid = hand(s, 'ash', beastBall);
    const asked = play(s, uid);
    const taken = act(asked, 'ash', { type: 'RESOLVE_CHOICE', cardUid: ash(asked).prizes.find((c) => c.defId === 'test-beast')!.uid });
    expect([ash(taken).hand.some((c) => c.defId === 'test-beast'), ash(taken).prizes.some((c) => c.uid === uid)]).toEqual([true, true]);
    settles(asked);
  });

  it('Rainbow Brush: an attached Energy card switched with a basic Energy card from the deck', () => {
    const s = setup(target, target, { energy: ['water'] });
    ash(s).deck = [card({ id: 'fire' }), card(small)];
    const old = ash(s).active!.energy[0]!.uid;
    // The one basic Energy card is taken at once (the same-card rule).
    const after = play(s, hand(s, 'ash', rainbowBrush), { target: 'active', energyUids: [old] });
    expect([ash(after).active!.energy.map((e) => e.defId), ash(after).deck.some((c) => c.uid === old)]).toEqual([['fire'], true]);
  });

  it('Hiker, Underground Expedition and Tate & Liza', () => {
    const s = setup(target, target, { bench: [small] });
    ash(s).deck = [card(small), card(target), card({ id: 'water' }), card({ id: 'fire' }), card({ id: 'grass' }), card(small)];
    misty(s).deck = [card(small), card(target), card({ id: 'water' })];
    for (const own of [0, 1]) settles(play(s, hand(s, 'ash', hiker), { pick: own }));
    const bottom = ash(s).deck.slice(-4).map((c) => c.uid);
    for (const end of settles(play(s, hand(s, 'ash', expedition)))) expect(ash(end).hand.filter((c) => bottom.includes(c.uid))).toHaveLength(2);
    expect(ash(play(s, hand(s, 'ash', tateLiza), { pick: 1, target: 0 })).active!.card.defId).toBe('test-small');
    expect(ash(play(s, hand(s, 'ash', tateLiza), { pick: 0 })).hand).toHaveLength(5);
  });

  it('Hustle Belt: 60 more with 30 HP or less left', () => {
    const s = setup(target, gxTarget, { energy: ['psychic'] });
    (ash(s).active!.attached ??= []).push({ card: card(hustleBelt), until: Number.MAX_SAFE_INTEGER, tool: true });
    expect(misty(attack(s, 0)).active!.damage).toBe(50);
    ash(s).active!.damage = 170;
    expect(misty(attack(s, 0)).active!.damage).toBe(110);
  });

  it('Shrine of Punishment and Sky Pillar', () => {
    const s = setup(target, gxTarget, { energy: ['psychic'] });
    s.stadium = { card: card(shrine), owner: 'ash' };
    expect(misty(endTurn(s, 'ash')).active!.damage).toBe(10);
    const pillar = setup(oricorio, gxTarget, { oppBench: [gxTarget] });
    pillar.stadium = { card: card(skyPillar), owner: 'misty' };
    expect(misty(attack(pillar, 0)).bench[0]!.damage).toBe(0);
  });
});
