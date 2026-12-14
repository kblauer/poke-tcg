import { describe, expect, it } from 'vitest';
import { type CardDef, type PokemonCardDef } from '../cards.js';
import { applyAction, energyPool, type GameState, type InPlayPokemon, type PlayerState } from '../index.js';
import { powerError } from '../powers.js';
import { baseUid } from '../status.js';
import { act, attack, C, duel, endTurn, F, FI, G, L, mon, P, settles, W } from './test-kit.js';

// Evolutions (README: Generation 6): its attacks, Abilities and Trainers. The cards are set up here (not in test-kit's
// BY_NAME): `setup` puts them into a duel's library.
const ash = (s: GameState) => s.players.ash!;
const misty = (s: GameState) => s.players.misty!;

const LIB: Record<string, CardDef> = {};
const def = <T extends CardDef>(d: T) => ((LIB[d.id] = d), d);
const trainer = (id: string, name: string, extra: object = {}) => def({ id, kind: 'trainer', name, imageUrl: null, text: '', ...extra });
const power = (name: string) => ({ power: { name, text: '' } });

const beedrill = def(mon('xy12-7', 'Beedrill', G, 120, [['Poison Sting', [C], 30], ['Swarming Sting', [C], 0]], { stage: 'stage2' }));
const charizard = def(mon('xy12-11', 'Charizard', F, 150, [['Fire Spin', [F, F, F, F], 200]], { stage: 'stage2', ...power('Energy Burn') }));
const ninetales = def(mon('xy12-15', 'Ninetales', F, 100, [['Lure', [C], 0]], { stage: 'stage1' }));
const ninetalesBreak = def(mon('xy12-16', 'Ninetales BREAK', F, 140, [['Explosive Fireball', [C], 10]], { stage: 'break', evolvesFrom: 'Ninetales' }));
const arcanine = def(mon('xy12-18', 'Arcanine', F, 130, [['Scorching Breath', [C], 150]], { stage: 'stage1', ...power('Burning Road') }));
const poliwrath = def(mon('xy12-25', 'Poliwrath', W, 140, [['Dashing Punch', [C], 50]], { stage: 'stage2' }));
const slowbro = def(mon('xy12-26', 'Slowbro-EX', W, 180, [['Slack Off', [C], 0]], { pokemonEX: true }));
const mSlowbro = def(mon('xy12-27', 'M Slowbro-EX', W, 220, [['Loll Roll Spin', [C], 100]], { stage: 'mega', evolvesFrom: 'Slowbro-EX', pokemonEX: true }));
const dewgong = def(mon('xy12-29', 'Dewgong', W, 120, [['Super Deep Dive', [C], 0]], { stage: 'stage1' }));
const starmie = def(mon('xy12-31', 'Starmie', W, 90, [], { stage: 'stage1', ...power('Space Beacon') }));
const starmieBreak = def(mon('xy12-32', 'Starmie BREAK', W, 130, [['Break Star', [C], 0]], { stage: 'break', evolvesFrom: 'Starmie' }));
const raichu = def(mon('xy12-36', 'Raichu', L, 100, [['Spark Bolt', [C], 70]], { stage: 'stage1' }));
const electrode = def(mon('xy12-40', 'Electrode', L, 80, [], { stage: 'stage1', ...power('Buzzap Thunder') }));
const nidoking = def(mon('xy12-45', 'Nidoking', P, 150, [['Tail Swing', [C], 100]], { stage: 'stage2' }));
const gastly = def(mon('xy12-47', 'Gastly', P, 40, [['Little Grudge', [C], 0]]));
const mewtwo = def(mon('xy12-51', 'Mewtwo', P, 130, [['Barrier', [C], 0]]));
const mew = def(mon('xy12-53', 'Mew', P, 40, [], power('Neutral Shield')));
const diglett = def(mon('xy12-55', 'Diglett', FI, 40, [], power('Submerge')));
const machamp = def(mon('xy12-59', 'Machamp', FI, 160, [], { stage: 'stage2', ...power('Counterattack') }));
const machampBreak = def(mon('xy12-60', 'Machamp BREAK', FI, 190, [['Boomerang Lariat', [C], 100]], { stage: 'break', evolvesFrom: 'Machamp' }));
const pidgeot = def(mon('xy12-64', 'Pidgeot-EX', C, 170, [['Mirror Move', [C], 0]], { pokemonEX: true }));
const rattata = def(mon('xy12-66', 'Rattata', C, 40, [], power('Mischievous Fang')));
const raticate = def(mon('xy12-67', 'Raticate', C, 60, [['Shadowy Bite', [C], 60]], { stage: 'stage1' }));
const porygon = def(mon('xy12-71', 'Porygon', C, 60, [['Conversion 3', [C], 0]]));
const dragonite = def(mon('xy12-72', 'Dragonite-EX', C, 180, [], { pokemonEX: true, ...power('Pull Up') }));
const plain = def(mon('test-plain', 'Plain', C, 300, [['Plain Hit', [C], 50]]));
const weak = def(mon('test-weak', 'Weakling', C, 100, [['Weak Hit', [C], 10]], { weakness: { type: L, multiplier: 2 } }));
const evolved = def(mon('test-evolved', 'Evolved', C, 300, [['Plain Hit', [C], 50]], { stage: 'stage1', evolvesFrom: 'Plain' }));
const breakMon = def(mon('test-break', 'Plain BREAK', C, 300, [], { stage: 'break', evolvesFrom: 'Evolved' }));
const spark = def(mon('test-spark', 'Sparky', L, 300, [['Spark Hit', [C], 20]]));
const special = def({ id: 'test-special', kind: 'energy', name: 'Double Colorless Energy', imageUrl: null, energyType: C, amount: 2, basic: false });
const tool = trainer('test-tool', 'Some Tool');
const brocksGrit = trainer('xy12-74', "Brock's Grit");
const oaksHint = trainer('xy12-84', "Professor Oak's Hint");
const teamRocket = trainer('xy12-113', 'Here Comes Team Rocket!');

let n = 0;
const card = (d: CardDef | { id: string }) => ({ uid: `${d.id}-${n++}`, defId: d.id });
const poke = (d: PokemonCardDef, energy: string[] = []): InPlayPokemon => ({ card: card(d), evolvedFrom: [], damage: 0, energy: energy.map((e) => ({ uid: `${e}-${n++}`, defId: e })), playedTurn: 0 });
function setup(attacker: PokemonCardDef, defender: PokemonCardDef, opts: { energy?: string[]; bench?: PokemonCardDef[]; oppBench?: PokemonCardDef[] } = {}): GameState {
  const s = duel('charmander', 'charmander');
  s.cards = { ...s.cards, ...LIB, 'test-tool': { ...tool } };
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

describe('attacks', () => {
  it('Swarming Sting: 40 for each Beedrill in play, to one of the opponent\'s Pokémon', () => {
    const s = setup(beedrill, plain, { energy: ['grass'], bench: [beedrill, beedrill], oppBench: [plain] });
    expect(misty(attack(s, 1, { oppTarget: 0 })).bench[0]!.damage).toBe(120);
    expect(misty(attack(s, 1, { oppTarget: 'active' })).active!.damage).toBe(120);
  });

  it('Lure: a Benched Pokémon switched in, and it can\'t retreat next turn', () => {
    const s = setup(ninetales, plain, { energy: ['fire'], oppBench: [weak] });
    const after = attack(s, 0, { benchSlot: 0 });
    expect([misty(after).active!.card.defId, misty(after).active!.effects?.noRetreat]).toEqual(['test-weak', s.turn + 1]);
  });

  it('Explosive Fireball: every Fire Energy discarded, 60 more for each', () => {
    const s = setup(ninetalesBreak, plain, { energy: ['fire', 'fire', 'water'] });
    const after = attack(s, 0);
    expect([misty(after).active!.damage, ash(after).active!.energy.map((e) => e.defId)]).toEqual([130, ['water']]);
  });

  it('Dashing Punch: 50 more when it came in from the Bench this turn', () => {
    const s = setup(poliwrath, plain, { energy: ['water'] });
    expect(misty(attack(s, 0)).active!.damage).toBe(50);
    ash(s).turnStartActive = 'someone-else';
    expect(misty(attack(s, 0)).active!.damage).toBe(100);
  });

  it('Slack Off: 60 healed, and it can\'t attack next turn', () => {
    const s = setup(slowbro, plain, { energy: ['water'] });
    ash(s).active!.damage = 100;
    let after = attack(s, 0);
    expect(ash(after).active!.damage).toBe(40);
    after = endTurn(after, 'misty');
    expect(applyAction(after, 'ash', { type: 'ATTACK', attackIndex: 0 }).ok).toBe(false);
  });

  it('Loll Roll Spin: Confused, and 100 more next turn', () => {
    const after = attack(setup(mSlowbro, plain, { energy: ['water'] }), 0);
    expect([misty(after).active!.damage, ash(after).active!.condition, ash(after).active!.effects?.nextTurnMore]).toEqual([100, 'confused', { amount: 100, turn: after.turn + 1 }]);
  });

  it('Super Deep Dive: 40 healed, then switched with a Benched Pokémon', () => {
    const s = setup(dewgong, plain, { energy: ['water'], bench: [weak] });
    ash(s).active!.damage = 50;
    const after = attack(s, 0, { ownBenchSlot: 0 });
    expect([ash(after).active!.card.defId, ash(after).bench[0]!.damage]).toEqual(['test-weak', 10]);
  });

  it('Break Star: 100 to each of the opponent\'s Pokémon BREAK', () => {
    const s = setup(starmieBreak, breakMon, { energy: ['water'], oppBench: [breakMon, plain] });
    const after = attack(s, 0);
    expect([misty(after).active!.damage, misty(after).bench[0]!.damage, misty(after).bench[1]!.damage]).toEqual([100, 100, 0]);
  });

  it('Spark Bolt: all Energy may be discarded for 70 more', () => {
    const s = setup(raichu, plain, { energy: ['lightning', 'water'] });
    let after = attack(s, 0, { boost: false });
    expect([misty(after).active!.damage, ash(after).active!.energy.length]).toEqual([70, 2]);
    after = attack(s, 0, { boost: true });
    expect([misty(after).active!.damage, ash(after).active!.energy.length]).toEqual([140, 0]);
  });

  it('Tail Swing: 20 to each of the opponent\'s Benched Basic Pokémon', () => {
    const s = setup(nidoking, plain, { energy: ['psychic'], oppBench: [plain, evolved] });
    misty(s).bench[1]!.evolvedFrom = [card(plain)];
    const after = attack(s, 0);
    expect([misty(after).active!.damage, misty(after).bench[0]!.damage, misty(after).bench[1]!.damage]).toEqual([100, 20, 0]);
  });

  it('Little Grudge: Knocked Out by an attack next turn, an Energy discarded from the Attacking Pokémon', () => {
    const s = setup(gastly, plain, { energy: ['psychic'], bench: [plain] });
    misty(s).active!.energy = [card({ id: 'water' }), card({ id: 'fire' })];
    let after = attack(s, 0);
    after = attack(after, 0, {}, 'misty');
    for (let i = 0; i < 4 && after.pendingChoice; i++) {
      const c = after.pendingChoice;
      after = c.kind === 'removeEach' ? answer(after, { cardUid: misty(after).active!.energy[0]!.uid }, c.player) : answer(after, { slot: 0 }, c.player);
    }
    expect(misty(after).active!.energy.length).toBe(1);
  });

  it('Barrier: nothing from attacks next turn, and not twice in a row', () => {
    const s = setup(mewtwo, plain, { energy: ['psychic'] });
    misty(s).active!.energy = [card({ id: 'water' })];
    let after = attack(s, 0);
    after = attack(after, 0, {}, 'misty');
    expect(ash(after).active!.damage).toBe(0);
    expect(applyAction(after, 'ash', { type: 'ATTACK', attackIndex: 0 }).ok).toBe(false);
  });

  it('Mirror Move: the damage done to it last turn', () => {
    const s = setup(pidgeot, plain, { energy: ['water'] });
    expect(misty(attack(s, 0)).active!.damage).toBe(0);
    ash(s).active!.effects = { attackedOn: { turn: s.turn - 1, damage: 70, afflictions: [] } };
    expect(misty(attack(s, 0)).active!.damage).toBe(70);
  });

  it('Shadowy Bite: 60 for each Special Energy card in the opponent\'s discard pile', () => {
    const s = setup(raticate, plain, { energy: ['water'] });
    misty(s).discard.push(card(special), card(special), card({ id: 'water' }));
    expect(misty(attack(s, 0)).active!.damage).toBe(120);
  });

  it('Conversion 3: the Defending Pokémon\'s Weakness is the chosen type through the next turn', () => {
    const after = attack(setup(porygon, weak, { energy: ['water'] }), 0, { type: 'fire' });
    expect(misty(after).active!.effects).toMatchObject({ weakness: 'fire', weaknessUntil: after.turn + 1 });
    const none = attack(setup(porygon, plain, { energy: ['water'] }), 0);
    expect(misty(none).active!.effects?.weakness).toBeUndefined();
  });

  it('Boomerang Lariat: 100 more next turn', () => {
    const after = attack(setup(machampBreak, plain, { energy: ['fighting'] }), 0);
    expect(ash(after).active!.effects?.nextTurnMore).toEqual({ amount: 100, turn: after.turn + 1 });
  });
});

describe('Abilities', () => {
  it('Energy Burn: every Energy attached is Fire', () => {
    const s = setup(charizard, plain, { energy: ['water', 'grass'] });
    expect(energyPool(ash(s).active!, s.cards)).toEqual(['fire', 'fire']);
  });

  it('Burning Road: only having come in from the Bench this turn, Fire Energy moved to it', () => {
    const s = setup(arcanine, plain, { bench: [plain] });
    ash(s).bench[0]!.energy = [card({ id: 'fire' }), card({ id: 'fire' })];
    expect(powerError(powerSit(s, 'active'))).toBeTruthy();
    ash(s).active!.becameActiveTurn = s.turn;
    let after = use(s, 'active');
    expect(after.pendingChoice?.kind).toBe('moveAttached');
    after = answer(after, { cardUid: ash(after).bench[0]!.energy[0]!.uid });
    if (after.pendingChoice) after = answer(after, { cardUid: ash(after).bench[0]!.energy[0]!.uid });
    expect(ash(after).active!.energy.length).toBe(2);
  });

  it('Space Beacon: a card discarded, 2 basic Energy cards from the discard pile into the hand', () => {
    const s = setup(starmie, plain);
    ash(s).hand = [];
    ash(s).discard.push(card({ id: 'water' }), card({ id: 'fire' }), card({ id: 'grass' }));
    const uid = hand(ash(s), plain);
    let after = use(s, 'active', { cardUid: uid });
    expect(after.pendingChoice?.kind).toBe('discardToHand');
    after = answer(after, { cardUid: ash(after).discard.find((c) => c.defId === 'water')!.uid });
    if (after.pendingChoice) after = answer(after, { cardUid: ash(after).discard.find((c) => c.defId === 'fire')!.uid });
    expect(ash(after).hand.map((c) => c.defId).sort()).toEqual(['fire', 'water']);
    expect(powerError(powerSit(setup(starmie, plain), 'active'))).toBeTruthy();
  });

  it('Buzzap Thunder: Knocked Out and attached to a Lightning Pokémon as 2 Lightning Energy', () => {
    const s = setup(spark, plain, { bench: [electrode, plain] });
    expect(powerError(powerSit(setup(plain, plain, { bench: [electrode] }), 0))).toBeTruthy();
    const prizes = misty(s).prizes.length;
    const after = use(s, 0, { to: 'active' });
    expect([ash(after).bench[0], ash(after).active!.energy.map((e) => e.provides), misty(after).prizes.length]).toEqual([null, [{ type: 'lightning', amount: 2 }], prizes - 1]);
  });

  it('Neutral Shield: nothing from the opponent\'s Evolved Pokémon\'s attacks', () => {
    const s = setup(evolved, mew, { energy: ['water'] });
    ash(s).active!.evolvedFrom = [card(plain)];
    misty(s).bench[0] = poke(plain);
    expect(misty(attack(s, 0)).active!.damage).toBe(0);
    expect(misty(attack(setup(plain, mew, { energy: ['water'] }), 0)).discard.some((c) => c.defId === 'xy12-53')).toBe(true);
  });

  it('Submerge: on the Bench, no damage from attacks', () => {
    const s = setup(nidoking, plain, { energy: ['psychic'], oppBench: [diglett] });
    expect(misty(attack(s, 0)).bench[0]!.damage).toBe(0);
  });

  it('Counterattack: as the Active Pokémon, 3 damage counters on the attacker', () => {
    expect(ash(attack(setup(plain, machamp, { energy: ['water'] }), 0)).active!.damage).toBe(30);
  });

  it('Mischievous Fang: benched from the hand, the opponent\'s Active Pokémon\'s Tools may be discarded', () => {
    const s = setup(plain, plain);
    misty(s).active!.attached = [{ card: card(tool), until: Number.MAX_SAFE_INTEGER, tool: true }];
    let after = act(s, 'ash', { type: 'PLAY_BENCH', cardUid: hand(ash(s), rattata), slot: 0 });
    expect(after.pendingChoice).toMatchObject({ kind: 'mayUse', power: 'mischievousFang' });
    expect(settles(after).length).toBeGreaterThan(0);
    after = answer(after, { count: 0 });
    expect([misty(after).active!.attached?.length ?? 0, misty(after).discard.some((c) => c.defId === 'test-tool')]).toEqual([0, true]);
    const b = setup(plain, plain);
    const bare = act(b, 'ash', { type: 'PLAY_BENCH', cardUid: hand(ash(b), rattata), slot: 0 });
    expect(bare.pendingChoice).toBeFalsy();
  });

  it('Pull Up: benched from the hand, up to 2 Basic Pokémon (not Dragonite-EX) from the discard pile', () => {
    const s = setup(plain, plain);
    ash(s).hand = [];
    ash(s).discard.push(card(dragonite), card(weak), card(plain), card(mew), card(evolved));
    let after = act(s, 'ash', { type: 'PLAY_BENCH', cardUid: hand(ash(s), dragonite), slot: 0 });
    expect(after.pendingChoice?.kind).toBe('discardToHand');
    expect(settles(after).length).toBeGreaterThan(0);
    after = answer(after, { cardUid: ash(after).discard.find((c) => c.defId === 'test-weak')!.uid });
    after = answer(after, { cardUid: ash(after).discard.find((c) => c.defId === 'xy12-53')!.uid });
    expect([ash(after).hand.map((c) => c.defId), after.pendingChoice ?? null]).toEqual([['test-weak', 'xy12-53'], null]);
  });
});

describe('Trainers', () => {
  it('Brock\'s Grit: up to 6 Pokémon and basic Energy cards shuffled into the deck', () => {
    const s = setup(plain, plain);
    expect(applyAction(s, 'ash', { type: 'PLAY_TRAINER', cardUid: hand(ash(s), brocksGrit), choices: {} }).ok).toBe(false);
    ash(s).discard.push(card(plain), card({ id: 'water' }));
    const after = play(s, hand(ash(s), brocksGrit));
    expect(after.pendingChoice?.kind).toBe('discardToDeck');
    expect(settles(after).length).toBeGreaterThan(0);
  });

  it('Professor Oak\'s Hint: cards drawn up to 7, then the turn ends', () => {
    const s = setup(plain, plain);
    ash(s).hand = [card(plain)];
    const after = play(s, hand(ash(s), oaksHint));
    expect([ash(after).hand.length, after.currentPlayer]).toEqual([7, 'misty']);
  });

  it('Here Comes Team Rocket!: Prize cards face up', () => {
    const s = setup(plain, plain);
    expect(play(s, hand(ash(s), teamRocket)).prizesFaceUp).toBe(true);
  });
});
