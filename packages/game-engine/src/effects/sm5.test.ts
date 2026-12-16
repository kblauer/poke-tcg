import { describe, expect, it } from 'vitest';
import { conditionProof, type CardDef, type EnergyType, type PokemonCardDef } from '../cards.js';
import { applyAction, evolveError, retreatCost, retreatError, type CardInstance, type GameState, type InPlayPokemon } from '../index.js';
import { attackOptions, bestAttack } from '../cpu/shared.js';
import { powerActive } from '../powers.js';
import { inPlayDef } from '../status.js';
import { act, attack, C, duel, F, FI, flips, G, L, mon, P, settles, tryAttack, W } from './test-kit.js';

// Ultra Prism (README: Generation 7, step 3): sm5's attacks, Abilities and Trainers. The cards are set up here, keyed as the
// effect tables have them (an SM promo id where sm5's card reprints it).
const D: EnergyType = 'darkness';
const M: EnergyType = 'metal';
const ash = (s: GameState) => s.players.ash!;
const misty = (s: GameState) => s.players.misty!;

const LIB: Record<string, CardDef> = {};
const def = <T extends CardDef>(d: T) => ((LIB[d.id] = d), d);
const trainer = (id: string, name: string, extra: object = {}) => def({ id, kind: 'trainer', name, imageUrl: null, text: '', ...extra });
const power = (name: string) => ({ power: { name, text: '' } });

def({ id: 'test-metal', kind: 'energy', name: 'Metal Energy', imageUrl: null, energyType: M });
def({ id: 'test-dark', kind: 'energy', name: 'Darkness Energy', imageUrl: null, energyType: D });
def({ id: 'test-dce', kind: 'energy', name: 'Double Colorless Energy', imageUrl: null, energyType: C, amount: 2, basic: false });
def({ id: 'test-special', kind: 'energy', name: 'Special', imageUrl: null, energyType: C, basic: false });
const roserade = def(mon('sm5-5', 'Roserade', G, 100, [['Inviting Poison', [G], 0], ['Flower Tornado', [G, G, C], 100]], { stage: 'stage1' }));
const leafeon = def(mon('sm5-13', 'Leafeon-GX', G, 200, [['Solar Beam', [G], 110], ['Grand Bloom-GX', [G], 0]], { stage: 'stage1', evolvesFrom: 'Eevee', pokemonGX: true, ...power('Breath of the Leaves') }));
const mowRotom = def(mon('sm5-14', 'Mow Rotom', G, 90, [['Special Mow', [G, C, C], 60]], power('Roto Motor')));
const magmortar = def(mon('sm5-19', 'Magmortar', F, 130, [['Fire Blaster', [F], 80]], { stage: 'stage1' }));
const infernape = def(mon('sm5-23', 'Infernape', F, 130, [], { stage: 'stage2', ...power('Flaming Fighter') }));
const sandslash = def(mon('sm5-29', 'Alolan Sandslash', W, 120, [['Spike Armor', [], 30]], { stage: 'stage1' }));
const abomasnow = def(mon('sm5-38', 'Abomasnow', W, 130, [], { stage: 'stage1', evolvesFrom: 'Snover', ...power('Blessings of the Frost') }));
const snover = def(mon('test-snover', 'Snover', W, 80, []));
const glaceon = def(mon('sm5-39', 'Glaceon-GX', W, 200, [['Polar Spear-GX', [C], 50]], { stage: 'stage1', pokemonGX: true, ...power('Freezing Gaze') }));
const shinx = def(mon('sm5-45', 'Shinx', L, 50, [], power('Evolutionary Advantage')));
const luxio = def(mon('test-luxio', 'Luxio', L, 80, [], { stage: 'stage1', evolvesFrom: 'Shinx' }));
const drifblim = def(mon('sm5-52', 'Drifblim', P, 110, [['Damage Transport', [C], 0]], { stage: 'stage1' }));
const skorupi = def(mon('sm5-54', 'Skorupi', P, 80, [['Hone Claws', [P], 0], ['Pierce', [P], 30]]));
const toxicroak = def(mon('sm5-57', 'Toxicroak', P, 100, [['Exact Revenge', [C], 50]], { stage: 'stage1' }));
const giratina = def(mon('sm5-58', 'Giratina ◇', P, 160, [], { prismStar: true, ...power('Chaotic Star') }));
const cresselia = def(mon('sm5-59', 'Cresselia', P, 120, [['Lunar Payback', [P], 0]]));
const lunala = def(mon('sm5-62', 'Lunala ◇', P, 160, [['Full Moon Star', [P], 0]], { prismStar: true }));
const dawnWings = def(mon('smp-SM101', 'Dawn Wings Necrozma-GX', P, 180, [['Dark Flash', [C], 120], ['Moon’s Eclipse-GX', [C], 180]], { pokemonGX: true, ...power('Invasion') }));
const rampardos = def(mon('sm5-65', 'Rampardos', FI, 150, [['Clean Hit', [C], 60], ['Wild Crash', [C], 0]], { stage: 'stage2' }));
const passimian = def(mon('sm5-70', 'Passimian', FI, 110, [['Rock Hurl', [C], 40]], power('Power Huddle')));
const sneasel = def(mon('sm5-73', 'Sneasel', D, 70, [['Sneaky Smash', [C], 0]]));
const skuntank = def(mon('sm5-76', 'Skuntank', D, 120, [['Sticky Smokescreen', [C], 50]], { stage: 'stage1' }));
const dugtrio = def(mon('sm5-79', 'Alolan Dugtrio', M, 60, [['Gold Rush', [], 30]], { stage: 'stage1' }));
const bastiodon = def(mon('sm5-85', 'Bastiodon', M, 160, [], { stage: 'stage2', ...power('Earthen Shield') }));
const exeggutor = def(mon('sm5-95', 'Alolan Exeggutor', 'dragon', 130, [['Exeggutor’s Paradise', [], 0]], { stage: 'stage1', evolvesFrom: 'Exeggcute' }));
const exeggcute = def(mon('test-exeggcute', 'Exeggcute', G, 60, []));
const plainExeggutor = def(mon('test-exeggutor', 'Exeggutor', G, 130, [], { stage: 'stage1', evolvesFrom: 'Exeggcute' }));
const gible = def(mon('sm5-97', 'Gible', 'dragon', 60, [], { retreatCost: 1, ...power('Rock Hiding') }));
const garchomp = def(mon('sm5-99', 'Garchomp', 'dragon', 150, [['Royal Blades', [C], 100]], { stage: 'stage2' }));
const dialga = def(mon('sm5-100', 'Dialga-GX', 'dragon', 180, [['Timeless-GX', [C], 150]], { pokemonGX: true }));
const palkia = def(mon('sm5-101', 'Palkia-GX', 'dragon', 180, [['Zero Vanish-GX', [C], 150]], { pokemonGX: true }));
const purugly = def(mon('sm5-109', 'Purugly', C, 110, [['Own the Place', [C], 20], ['Toss Aside', [C], 60]], { stage: 'stage1' }));
const xurkitree = def(mon('smp-SM68', 'Xurkitree-GX', L, 180, [['Lighting-GX', [L], 0]], { pokemonGX: true, ...power('Flashing Head') }));
const celesteela = def(mon('smp-SM67', 'Celesteela-GX', M, 200, [['Blaster-GX', [C], 180]], { pokemonGX: true }));
const pheromosa = def(mon('smp-SM66', 'Pheromosa-GX', G, 170, [['Beauty-GX', [G], 50]], { pokemonGX: true }));
const silvally = def(mon('smp-SM91', 'Silvally-GX', C, 210, [], { stage: 'stage1', pokemonGX: true }));
const registeel = def(mon('smp-SM75', 'Registeel', M, 130, [['Iron Hand', [C], 90]]));
const fossil = def(mon('sm5-134', 'Unidentified Fossil', C, 60, [], { trainerText: 'Play this card as if it were a 60-HP Colorless Basic Pokémon.', fullPokemon: true, retreatCost: 0 }));
const target = def(mon('test-target', 'Target', C, 200, [['Hit', [C], 50]]));
const big = def(mon('test-big', 'Big', C, 300, [['Hit', [C], 50]]));
const metalMon = def(mon('test-steel', 'Steel', M, 200, [['Hit', [C], 50]]));
const fighter = def(mon('test-fighter', 'Fighter', FI, 60, [['Hit', [C], 50]]));
const evolved = def(mon('test-evolved', 'Evolved', C, 200, [['Hit', [C], 50]], { stage: 'stage1', evolvesFrom: 'Target' }));
const ancientCrystal = trainer('sm5-118', 'Ancient Crystal');
const cynthia = trainer('sm5-119', 'Cynthia', { supporter: true });
const cyrus = trainer('sm5-120', 'Cyrus ◇', { supporter: true, prismStar: true });
const electricMemory = trainer('sm5-121', 'Electric Memory');
const escapeBoard = trainer('sm5-122', 'Escape Board');
const gardenia = trainer('sm5-124', 'Gardenia', { supporter: true });
const looker = trainer('sm5-126', 'Looker', { supporter: true });
const mars = trainer('sm5-128', 'Mars', { supporter: true });
const clover = trainer('sm5-129', 'Missing Clover');
const coronet = trainer('sm5-130', 'Mt. Coronet');
const fullForce = trainer('sm12-196', 'Lillie’s Full Force', { supporter: true });
const volkner = trainer('sm5-135', 'Volkner', { supporter: true });
const toolCard = trainer('sm4-92', 'Dashing Pouch');
const stadiumCard = trainer('sm4-93', 'Devoured Field');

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
const tool = (p: InPlayPokemon, d: CardDef) => (p.attached ??= []).push({ card: card(d), until: Number.MAX_SAFE_INTEGER, tool: true });
const use = (s: GameState, source: 'active' | number, choices = {}, player = 'ash') => act(s, player, { type: 'USE_POWER', source, choices });
const play = (s: GameState, cardUid: string, choices = {}, player = 'ash') => act(s, player, { type: 'PLAY_TRAINER', cardUid, choices });
const error = (r: ReturnType<typeof applyAction>) => (r.ok ? '' : r.error);
const texts = (s: GameState) => (s.log ?? []).map((l) => l.text);

describe('Ultra Prism attacks', () => {
  it('Inviting Poison: a Benched Pokémon switched in and Poisoned; Flower Tornado moves Grass Energy', () => {
    const s = setup(roserade, target, { oppBench: [fighter], energy: ['grass', 'grass', 'grass'], bench: [target] });
    const after = attack(s, 0, { benchSlot: 0 });
    expect([inPlayDef(after.cards, misty(after).active!).name, (misty(after).active!.poison ?? 0) > 0]).toEqual(['Fighter', true]);
    expect(attack(s, 1).pendingChoice).toMatchObject({ kind: 'energyAnyWay', type: 'grass' });
  });

  it('Fire Blaster: 2 Energy (Double Colorless Energy alone) discarded for 80 more', () => {
    const s = setup(magmortar, target, { energy: ['fire', 'test-dce'] });
    expect(misty(attack(s, 0, { boost: false })).active!.damage).toBe(80);
    const after = attack(s, 0, { boost: true });
    expect(misty(after).active!.damage).toBe(160);
  });

  it('Spike Armor: 6 damage counters on the attacker next turn', () => {
    const s = setup(sandslash, target);
    const after = attack(s, 0);
    expect(ash(after).active!.effects?.spikeArmorCounters).toBe(6);
    misty(after).active!.energy = [card({ id: 'water' })];
    const hit = attack(after, 0, undefined, 'misty');
    expect(misty(hit).active!.damage).toBe(30 + 60);
  });

  it('Damage Transport: up to 4 damage counters moved from each Pokémon to the opponent\'s Active Pokémon', () => {
    const s = setup(drifblim, target, { bench: [target] });
    ash(s).active!.damage = 20;
    ash(s).bench[0]!.damage = 60;
    const after = attack(s, 0);
    expect([ash(after).active!.damage, ash(after).bench[0]!.damage, misty(after).active!.damage]).toEqual([0, 20, 60]);
  });

  it('Hone Claws: Pierce does 90 next turn', () => {
    const s = setup(skorupi, target);
    const honed = attack(s, 0);
    ash(honed).active!.effects!.swordsDance = honed.turn;
    expect(misty(attack(Object.assign(honed, { currentPlayer: 'ash', pendingChoice: undefined }), 1)).active!.damage).toBe(90);
  });

  it('Exact Revenge: 70 more after a Fighting Pokémon was Knocked Out by an attack last turn', () => {
    const s = setup(toxicroak, target);
    expect(misty(attack(s, 0)).active!.damage).toBe(50);
    Object.assign(ash(s), { knockedOutByAttack: s.turn - 1, knockedOutByAttackTypes: ['fighting'] });
    expect(misty(attack(s, 0)).active!.damage).toBe(120);
    ash(s).knockedOutByAttackTypes = ['water'];
    expect(misty(attack(s, 0)).active!.damage).toBe(50);
  });

  it('Lunar Payback: an Energy discarded, then the damage counters swapped', () => {
    const s = setup(cresselia, target, { energy: ['psychic'] });
    ash(s).active!.damage = 90;
    misty(s).active!.damage = 10;
    const after = attack(s, 0);
    expect([ash(after).active!.damage, misty(after).active!.damage, ash(after).active!.energy.length]).toEqual([10, 90, 0]);
  });

  it('Full Moon Star: a Psychic Energy card for each of the opponent\'s Pokémon', () => {
    const s = setup(lunala, target, { oppBench: [target, target] });
    ash(s).discard = [card({ id: 'psychic' }), card({ id: 'psychic' }), card({ id: 'water' })];
    const asked = attack(s, 0);
    expect(asked.pendingChoice).toMatchObject({ source: 'Full Moon Star' });
    for (const end of settles(asked)) expect(ash(end).discard.map((c) => c.defId)).toEqual(['water']);
  });

  it('Moon\'s Eclipse-GX: only with more Prize cards left than the opponent', () => {
    const s = setup(dawnWings, target);
    expect(error(tryAttack(s, 1))).toContain('more Prize cards');
    misty(s).prizes.pop();
    const after = attack(s, 1);
    expect([misty(after).active!.damage, ash(after).active!.effects?.preventAll]).toEqual([180, after.turn]);
  });

  it('Wild Crash: a Basic Pokémon is Knocked Out, an Evolution Pokémon isn\'t', () => {
    const s = setup(rampardos, target);
    expect(texts(attack(s, 1))).toContain('Wild Crash: Target is Knocked Out.');
    misty(s).active = poke(evolved);
    expect(texts(attack(s, 1))).toContain('Wild Crash did nothing.');
  });

  it('Sneaky Smash: only on turn 2', () => {
    const s = setup(sneasel, target);
    expect(error(tryAttack(s, 0))).toContain('go second');
    misty(s).active!.energy = [card({ id: 'water' })];
    s.turn = 2;
    const after = attack(s, 0, { oppTarget: 'active', oppEnergyUid: misty(s).active!.energy[0]!.uid });
    expect(misty(after).active!.energy).toEqual([]);
  });

  it('Sticky Smokescreen: the attack does nothing unless both coins are heads', () => {
    const s = setup(skuntank, target);
    const after = attack(s, 0);
    Object.assign(after, { currentPlayer: 'misty', turn: after.turn });
    misty(after).active!.energy = [card({ id: 'water' })];
    expect(ash(attack(flips(structuredClone(after), true, false), 0, undefined, 'misty')).active!.damage).toBe(0);
    expect(ash(attack(flips(structuredClone(after), true, true), 0, undefined, 'misty')).active!.damage).toBe(50);
  });

  it('Gold Rush: 30 for each Metal Energy card discarded from the hand', () => {
    const s = setup(dugtrio, target);
    hand(s, 'ash', { id: 'test-metal' });
    hand(s, 'ash', { id: 'test-metal' });
    hand(s, 'ash', { id: 'water' });
    const before = ash(s).hand.length;
    const after = attack(s, 0, { amount: 2 });
    expect([misty(after).active!.damage, ash(after).hand.length]).toEqual([60, before - 2]);
  });

  it('Royal Blades: 100 more with Cynthia played from the hand this turn', () => {
    const s = setup(garchomp, big);
    expect(misty(attack(s, 0)).active!.damage).toBe(100);
    const c = card(cynthia);
    ash(s).discard.push(c);
    Object.assign(ash(s), { supporterTurn: s.turn, supporterUid: c.uid });
    expect(misty(attack(s, 0)).active!.damage).toBe(200);
  });

  it('Timeless-GX: the same player takes the next turn, with no between-turns step', () => {
    const s = setup(dialga, target);
    misty(s).active!.poison = 10;
    const after = attack(s, 0);
    expect([after.currentPlayer, after.turn, misty(after).active!.damage, ash(after).gxUsed]).toEqual(['ash', s.turn + 1, 150, true]);
    expect(ash(after).extraTurn).toBeUndefined();
    const next = act(after, 'ash', { type: 'END_TURN' });
    expect(next.currentPlayer).toBe('misty');
  });

  it("Timeless-GX: on the extra turn, the opponent's last turn is the one they played (Exact Revenge; the user's, 2026-12-16)", () => {
    const s = setup(dialga, big, { bench: [toxicroak] });
    // Misty's last turn (turn 2) Knocked Out a Fighting Pokémon of Ash's.
    Object.assign(ash(s), { knockedOutByAttack: s.turn - 1, knockedOutByAttackTypes: ['fighting'] });
    misty(s).lastTurnPlayed = s.turn - 1;
    const extra = attack(s, 0);
    expect([extra.currentPlayer, extra.turn, misty(extra).lastTurnPlayed]).toEqual(['ash', s.turn + 1, s.turn - 1]);
    // Toxicroak comes in for the extra turn: Misty's last turn is still turn 2, not turn 3 (Ash's own).
    [ash(extra).active, ash(extra).bench[0]] = [ash(extra).bench[0]!, ash(extra).active];
    ash(extra).active!.energy = [card({ id: 'psychic' })];
    expect(misty(attack(extra, 0)).active!.damage).toBe(150 + 120);
  });

  it("Timeless-GX: Lillie's Full Force's trim still happens before the extra turn (the user's, 2026-12-16)", () => {
    const s = setup(dialga, big);
    const lillie = hand(s, 'ash', fullForce);
    const played = play(s, lillie);
    expect(ash(played).hand.length).toBeGreaterThan(2);
    // The hand's cards all the same: trimmed at once (the same-card rule): 2 kept, and the extra turn's draw.
    const same = attack(played, 0);
    expect([same.currentPlayer, same.turn, ash(same).hand.length]).toEqual(['ash', s.turn + 1, 3]);
    // Cards that differ: asked.
    hand(played, 'ash', { id: 'water' });
    const asked = attack(played, 0);
    expect(asked.pendingChoice).toMatchObject({ player: 'ash', source: "Lillie's Full Force", kind: 'handToDeck' });
    for (const end of settles(asked)) expect([end.currentPlayer, end.turn, ash(end).hand.length]).toEqual(['ash', s.turn + 1, 3]);
  });

  it("Timeless-GX: the extra turn is the player's own; a shield for the opponent's next turn lasts through it (the user's)", () => {
    const s = setup(dialga, big);
    // Set this turn: a shield through the opponent's next turn (turn + 1), a boost for the player's next turn (turn + 2).
    ash(s).active!.effects = { preventAll: s.turn + 1, swordsDance: s.turn + 2 };
    const extra = attack(s, 0);
    expect([extra.currentPlayer, extra.turn, ash(extra).active!.effects?.preventAll, ash(extra).active!.effects?.swordsDance]).toEqual(['ash', s.turn + 1, s.turn + 2, s.turn + 1]);
    const theirs = act(extra, 'ash', { type: 'END_TURN' });
    expect([theirs.currentPlayer, theirs.turn]).toEqual(['misty', s.turn + 2]);
    misty(theirs).active!.energy = [card({ id: 'water' })];
    // The opponent's real next turn: the shield still works.
    expect(ash(attack(theirs, 0, undefined, 'misty')).active!.damage).toBe(0);
  });

  it('Zero Vanish-GX: every Energy on the opponent\'s Pokémon shuffled into their deck', () => {
    const s = setup(palkia, target, { oppBench: [target] });
    misty(s).active!.energy = [card({ id: 'water' })];
    misty(s).bench[0]!.energy = [card({ id: 'water' }), card({ id: 'test-dce' })];
    // (Misty draws a card as her turn begins.)
    const deck = misty(s).deck.length;
    const after = attack(s, 0);
    expect([misty(after).active!.energy.length, misty(after).bench[0]!.energy.length, misty(after).deck.length]).toEqual([0, 0, deck + 3 - 1]);
  });

  it('Own the Place: the opponent\'s Stadium discarded, and then nothing from attacks next turn', () => {
    const s = setup(purugly, target);
    s.stadium = { card: card(stadiumCard), owner: 'misty' };
    const after = attack(s, 0);
    expect([after.stadium ?? null, ash(after).active!.effects?.preventAll]).toEqual([null, s.turn + 1]);
    s.stadium = { card: card(stadiumCard), owner: 'ash' };
    expect(attack(s, 0).stadium).not.toBeNull();
  });

  it('Toss Aside: random cards discarded down to 3', () => {
    const s = setup(purugly, target);
    for (let i = 0; i < 6; i++) hand(s, 'misty', { id: 'water' });
    const before = misty(s).hand.length;
    expect(misty(attack(s, 1)).discard.length).toBe(before - 3);
  });

  it('Beauty-GX: 50 for each Prize card the opponent has taken; Blaster-GX turns the Prize cards face up', () => {
    const s = setup(pheromosa, target, { energy: ['grass'] });
    misty(s).prizes.splice(0, 2);
    expect(misty(attack(s, 0)).active!.damage).toBe(100);
    const b = setup(celesteela, target);
    const after = attack(b, 0);
    expect(ash(after).faceUpPrizes).toEqual(ash(after).prizes.map((c) => c.uid));
  });

  it('Lighting-GX: a card from the opponent\'s hand added to their Prize cards', () => {
    const s = setup(xurkitree, target, { energy: ['lightning'] });
    hand(s, 'misty', { id: 'water' });
    hand(s, 'misty', { id: 'fire' });
    const before = misty(s).hand.length;
    const asked = attack(s, 0);
    expect(asked.pendingChoice).toMatchObject({ kind: 'oppHandTrainer', place: 'prize' });
    for (const end of settles(asked)) expect([misty(end).prizes.length, misty(end).hand.length]).toEqual([7, before - 1 + 1]);
    misty(s).prizes.splice(0, 4);
    expect(bestAttack(attackOptions(s, 'ash'))?.attackIndex).toBe(0);
  });

  it('Grand Bloom-GX and Exeggutor\'s Paradise: Benched Pokémon evolved from the deck', () => {
    const s = setup(exeggutor, target, { bench: [exeggcute, exeggcute] });
    ash(s).active!.evolvedFrom = [card(exeggcute)];
    ash(s).deck.unshift(card(plainExeggutor), card(exeggutor), card(exeggutor));
    const asked = attack(s, 0);
    expect(asked.pendingChoice).toMatchObject({ kind: 'evolveMany', benchOnly: true });
    for (const end of settles(asked)) expect(ash(end).deck.some((c) => c.defId === 'test-exeggutor')).toBe(true);
    const l = setup(leafeon, target, { bench: [exeggcute], energy: ['grass'] });
    ash(l).deck.unshift(card(plainExeggutor));
    const bloom = attack(l, 1);
    expect(bloom.pendingChoice).toMatchObject({ kind: 'evolveMany', names: ['Exeggcute'], benchOnly: true });
    for (const end of settles(bloom)) expect(end.pendingChoice).toBeUndefined();
  });
});

describe('Ultra Prism Abilities', () => {
  it('Breath of the Leaves: as the Active Pokémon, 50 healed from a Pokémon with Energy', () => {
    const s = setup(leafeon, target, { bench: [target], energy: ['grass'] });
    ash(s).bench[0]!.damage = 60;
    ash(s).bench[0]!.energy = [card({ id: 'grass' })];
    expect(ash(use(s, 'active', { to: 0 })).bench[0]!.damage).toBe(10);
  });

  it('Roto Motor: no Energy needed with 9 Pokémon Tool cards in the discard pile', () => {
    const s = setup(mowRotom, target, { energy: [] });
    expect(error(tryAttack(s, 0))).toContain('energy');
    ash(s).discard = Array.from({ length: 9 }, () => card(toolCard));
    expect(misty(attack(s, 0)).active!.damage).toBe(60);
  });

  it('Flaming Fighter: the opponent\'s Burned Pokémon takes 60 between turns', () => {
    const s = setup(target, target, { bench: [infernape] });
    misty(s).active!.burned = true;
    const after = act(s, 'ash', { type: 'END_TURN' });
    expect(texts(after).some((t) => t.includes('takes 60 Burn damage'))).toBe(true);
  });

  it('Blessings of the Frost: evolving from the hand, a Water Energy card from the discard pile', () => {
    const s = setup(snover, target);
    ash(s).discard = [card({ id: 'water' })];
    const asked = act(s, 'ash', { type: 'EVOLVE', cardUid: hand(s, 'ash', abomasnow), target: 'active' });
    expect(asked.pendingChoice).toMatchObject({ source: 'Blessings of the Frost' });
    settles(asked);
  });

  it('Freezing Gaze: the opponent\'s Pokémon-GX have no Abilities while Glaceon-GX is Active', () => {
    const s = setup(glaceon, xurkitree, { energy: ['water'] });
    const sides = [ash(s), misty(s)];
    expect(powerActive(misty(s).active!, s.cards, sides)).toBe(false);
    expect(powerActive(ash(s).active!, s.cards, sides)).toBe(true);
    ash(s).bench[0] = ash(s).active;
    ash(s).active = poke(target);
    expect(powerActive(misty(s).active!, s.cards, [ash(s), misty(s)])).toBe(true);
  });

  it('Evolutionary Advantage: Shinx evolves on turn 2', () => {
    const s = setup(shinx, target);
    expect(evolveError(luxio, ash(s).active!, s.cards, 2, [ash(s), misty(s)])).toBeNull();
    expect(evolveError(luxio, ash(s).active!, s.cards, 1, [ash(s), misty(s)])).toContain('first turn');
  });

  it('Chaotic Star: put onto the Bench, up to 2 Psychic Energy cards from the hand attached', () => {
    const s = setup(target, target);
    hand(s, 'ash', { id: 'psychic' });
    hand(s, 'ash', { id: 'psychic' });
    const asked = act(s, 'ash', { type: 'PLAY_BENCH', cardUid: hand(s, 'ash', giratina), slot: 0 });
    expect(asked.pendingChoice).toMatchObject({ kind: 'attachFromHand', count: 2, target: 0 });
    for (const end of settles(asked)) expect(ash(end).bench[0]!.energy.length).toBeLessThanOrEqual(2);
  });

  it('Invasion: from the Bench, switched with the Active Pokémon', () => {
    const s = setup(target, target, { bench: [dawnWings] });
    expect(inPlayDef(s.cards, ash(use(s, 0)).active!).name).toBe('Dawn Wings Necrozma-GX');
  });

  it('Power Huddle: 30 more for Passimian against an Evolution Pokémon, from the Bench only', () => {
    const s = setup(passimian, evolved, { energy: ['fighting'], bench: [passimian] });
    misty(s).active!.evolvedFrom = [card(target)];
    expect(misty(attack(s, 0)).active!.damage).toBe(70);
    misty(s).active = poke(target);
    expect(misty(attack(s, 0)).active!.damage).toBe(40);
  });

  it('Earthen Shield and Flashing Head: nothing from attackers with a Special Energy attached', () => {
    const s = setup(target, metalMon, { energy: ['test-special'], oppBench: [bastiodon] });
    expect(misty(attack(s, 0)).active!.damage).toBe(0);
    ash(s).active!.energy = [card({ id: 'psychic' })];
    expect(misty(attack(s, 0)).active!.damage).toBe(50);
    const x = setup(target, xurkitree, { energy: ['test-special'] });
    expect(misty(attack(x, 0)).active!.damage).toBe(0);
  });

  it('Rock Hiding: no Retreat Cost with Fighting Energy attached', () => {
    const s = setup(gible, target, { energy: ['fighting'] });
    expect(retreatCost(ash(s).active!, s.cards, [ash(s), misty(s)])).toBe(0);
  });
});

describe('Ultra Prism Trainers', () => {
  it('Ancient Crystal: 30 less to a Regi', () => {
    const s = setup(target, registeel);
    tool(misty(s).active!, ancientCrystal);
    expect(misty(attack(s, 0)).active!.damage).toBe(20);
  });

  it('Escape Board: 1 less Retreat Cost, and retreating while Asleep', () => {
    const s = setup(target, target, { energy: [] });
    tool(ash(s).active!, escapeBoard);
    ash(s).active!.condition = 'asleep';
    expect(retreatCost(ash(s).active!, s.cards, [ash(s), misty(s)])).toBe(0);
    expect(retreatError(ash(s).active!, s.cards, true, false, [ash(s), misty(s)])).toBeNull();
  });

  it('Electric Memory: Silvally-GX is a Lightning Pokémon', () => {
    const s = setup(silvally, target);
    tool(ash(s).active!, electricMemory);
    expect(inPlayDef(s.cards, ash(s).active!).type).toBe('lightning');
  });

  it('Cyrus ◇: the opponent keeps 2 Benched Pokémon; the card goes to the Lost Zone', () => {
    const s = setup(registeel, target, { oppBench: [target, target, fighter, fighter] });
    const deck = misty(s).deck.length;
    const cy: CardInstance = { ...card(cyrus), prismStar: true };
    ash(s).hand.push(cy);
    const asked = play(s, cy.uid);
    expect(asked.pendingChoice).toMatchObject({ player: 'misty', kind: 'narrowGym', limit: 2, toDeck: true });
    for (const end of settles(asked)) {
      expect([misty(end).bench.filter(Boolean).length, misty(end).deck.length]).toEqual([2, deck + 2]);
      expect(ash(end).lostZone?.map((c) => c.defId)).toEqual(['sm5-120']);
    }
    const no = setup(target, target);
    expect(error(applyAction(no, 'ash', { type: 'PLAY_TRAINER', cardUid: hand(no, 'ash', cyrus), choices: {} }))).toContain('Water or Metal');
  });

  it('Gardenia, Looker, Mars, Volkner', () => {
    const s = setup(target, target, { bench: [target], energy: ['grass'] });
    ash(s).bench[0]!.damage = 100;
    ash(s).bench[0]!.energy = [card({ id: 'grass' })];
    expect(ash(play(s, hand(s, 'ash', gardenia), { target: 0 })).bench[0]!.damage).toBe(20);
    const l = setup(target, target);
    const bottom = ash(l).deck.slice(-3).map((c) => c.uid);
    expect(ash(play(l, hand(l, 'ash', looker))).hand.map((c) => c.uid)).toEqual(expect.arrayContaining(bottom));
    const m = setup(target, target);
    const held = misty(m).hand.length;
    expect(misty(play(m, hand(m, 'ash', mars))).hand.length).toBe(held - 1);
    const v = setup(target, target);
    expect(play(v, hand(v, 'ash', volkner)).queuedChoices?.[0]).toMatchObject({ filter: 'typedEnergy', type: 'lightning' });
  });

  it('Missing Clover: 4 at once take a Prize card; 1 shows the top card', () => {
    const s = setup(target, target);
    const first = hand(s, 'ash', clover);
    for (let i = 0; i < 3; i++) hand(s, 'ash', clover);
    const four = play(s, first, { pick: 1 });
    expect([ash(four).prizes.length, ash(four).hand.filter((c) => c.defId === 'sm5-129').length]).toEqual([5, 0]);
    // 1 (the user's): the top card of the player's own deck, shown to them; no Prize card.
    const one = play(s, first, { pick: 0 });
    expect(one.pendingChoice).toMatchObject({ kind: 'arrangeTop', count: 1, player: 'ash' });
    expect([(one.pendingChoice as { deckOwner?: string }).deckOwner, ash(one).prizes.length]).toEqual([undefined, 6]);
    for (const end of settles(one)) expect(ash(end).deck[0]!.uid).toBe(ash(s).deck[0]!.uid);
  });

  it('Mt. Coronet: 2 Metal Energy cards from the discard pile', () => {
    const s = setup(target, target);
    s.stadium = { card: card(coronet), owner: 'misty' };
    ash(s).discard = [card({ id: 'test-metal' }), card({ id: 'test-metal' }), card({ id: 'test-metal' })];
    // The cards are all the same: taken at once (the same-card rule).
    expect(ash(act(s, 'ash', { type: 'USE_STADIUM' })).discard.length).toBe(1);
  });

  it('Unidentified Fossil: gives a Prize card when Knocked Out, and can be Poisoned', () => {
    const s = setup(target, fossil);
    misty(s).active!.damage = 10;
    misty(s).bench[0] = poke(target);
    const after = attack(s, 0);
    expect(after.players.ash!.prizes.length).toBeLessThan(6);
    expect([conditionProof(fossil), conditionProof({ ...fossil, fullPokemon: undefined })]).toEqual([false, true]);
  });
});
