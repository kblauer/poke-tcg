import { describe, expect, it } from 'vitest';
import { type CardDef, type EnergyType, type PokemonCardDef } from '../cards.js';
import { applyAction, retreatCost, type GameState, type InPlayPokemon, type PlayerState } from '../index.js';
import { attackOptions, bestAttack } from '../cpu/shared.js';
import { baseUid } from '../status.js';
import { act, attack, C, duel, endTurn, F, FI, flips, G, L, mon, P, settles, W } from './test-kit.js';

// Burning Shadows (README: Generation 7): its attacks, Abilities and Trainers. The cards are set up here (not in test-kit's
// BY_NAME): `setup` puts them into a duel's library.
const D: EnergyType = 'darkness';
const Y: EnergyType = 'fairy';
const ash = (s: GameState) => s.players.ash!;
const misty = (s: GameState) => s.players.misty!;

const LIB: Record<string, CardDef> = {};
const def = <T extends CardDef>(d: T) => ((LIB[d.id] = d), d);
const trainer = (id: string, name: string, extra: object = {}) => def({ id, kind: 'trainer', name, imageUrl: null, text: '', ...extra });
const power = (name: string) => ({ power: { name, text: '' } });
const gx = { pokemonGX: true } as const;

const butterfree = def(mon('sm3-3', 'Butterfree', G, 120, [['Bye-Bye Heal', [C], 0]], { stage: 'stage2' }));
const vileplume = def(mon('sm3-6', 'Vileplume', G, 140, [['Downer Shock', [C], 60]], { stage: 'stage2', ...power('Disgusting Pollen') }));
const wimpod = def(mon('sm3-16', 'Wimpod', G, 70, [['Gnaw', [C], 30]], { retreatCost: 2, ...power('Wimp Out') }));
const golisopod = def(mon('sm3-17', 'Golisopod-GX', G, 210, [['First Impression', [C], 30], ['Armor Press', [C], 100], ['Crossing Cut-GX', [C], 150]], { stage: 'stage1', ...gx }));
const charizard = def(mon('sm3-20', 'Charizard-GX', F, 250, [['Wing Attack', [C], 70], ['Crimson Storm', [C], 300], ['Raging Out-GX', [C], 0]], { stage: 'stage2', ...gx }));
const hoOh = def(mon('sm3-21', 'Ho-Oh-GX', F, 190, [['Sacred Fire', [C], 0], ['Phoenix Burn', [C], 180], ['Eternal Flame-GX', [C], 0]], gx));
const salazzle = def(mon('sm3-25', 'Salazzle-GX', F, 200, [['Diabolical Claws', [C], 50], ['Heat Blast', [C], 110], ['Queen’s Haze-GX', [C], 0]], { stage: 'stage1', ...gx }));
const ninetales = def(mon('sm3-28', 'Alolan Ninetales', W, 110, [['Aurora Beam', [C], 80]], { stage: 'stage1', ...power('Luminous Barrier') }));
const gyarados = def(mon('sm3-33', 'Gyarados', W, 150, [['Venting Anger', [C], 50]], { stage: 'stage1' }));
const tapuFini = def(mon('sm3-39', 'Tapu Fini-GX', W, 170, [['Aqua Ring', [C], 20], ['Hydro Shot', [C], 0], ['Tapu Storm-GX', [C], 0]], gx));
const raichu = def(mon('sm3-41', 'Raichu', L, 110, [['Volt Tackle', [C], 130]], { stage: 'stage1', evolvesFrom: 'Pikachu', ...power('Evoshock') }));
const pikachu = def(mon('test-pikachu', 'Pikachu', L, 60, [['Tail Whap', [C], 10]]));
const eelektross = def(mon('sm3-46', 'Eelektross', L, 140, [['Dark Clamp', [C], 50], ['Vacuum Bolt', [C], 80]], { stage: 'stage2' }));
const wobbuffet = def(mon('sm3-49', 'Wobbuffet', P, 120, [['Shadowy Knot', [C], 50]]));
const seviper = def(mon('sm3-50', 'Seviper', P, 100, [['Venomous Fang', [C], 30]], power('More Poison')));
const dusknoir = def(mon('sm3-53', 'Dusknoir', P, 150, [['Mind Jack', [C], 30]], { stage: 'stage2', ...power('Dark Invitation') }));
const toxicroak = def(mon('sm3-55', 'Toxicroak', P, 110, [['Poison Jab', [C], 30], ['Poison Boost', [C], 80]], { stage: 'stage1' }));
const palossand = def(mon('sm3-62', 'Palossand', P, 130, [['Sand Tomb', [C], 80], ['Dust Storm', [C], 100]], { stage: 'stage1' }));
const necrozma = def(mon('sm3-63', 'Necrozma-GX', P, 180, [['Prismatic Burst', [C], 10], ['Black Ray-GX', [C], 0]], { ...gx, ...power("Light's End") }));
const lunatone = def(mon('sm3-68', 'Lunatone', FI, 90, [['Lunar Blast', [C], 30]], power('Heal Block')));
const solrock = def(mon('sm3-69', 'Solrock', FI, 90, [['Double Draw', [C], 0]]));
const passimian = def(mon('sm3-79', 'Passimian', FI, 110, [['Punch', [C], 30], ['Intentional Grounding', [C], 90]]));
const marshadow = def(mon('sm3-80', 'Marshadow-GX', FI, 150, [['Beatdown', [C], 120], ['Peerless Hundred Blows-GX', [C], 50]], { ...gx, ...power('Shadow Hunt') }));
const sneasel = def(mon('sm3-85', 'Sneasel', D, 70, [['Hone Claws', [C], 0], ['Slash', [C], 20]]));
const weavile = def(mon('sm3-86', 'Weavile', D, 90, [['Rule of Evil', [C], 0], ['Slash', [C], 70]], { stage: 'stage1' }));
const darkraiGX = def(mon('sm3-88', 'Darkrai-GX', D, 180, [['Dark Cleave', [C], 130], ['Dead End-GX', [C], 0]], { ...gx, ...power('Restoration') }));
const gardevoir = def(mon('sm3-93', 'Gardevoir-GX', Y, 230, [['Infinite Force', [C], 30], ['Twilight-GX', [C], 0]], { stage: 'stage2', ...gx, ...power('Secret Spring') }));
const ribombee = def(mon('sm3-96', 'Ribombee', Y, 70, [['Pollen Shot', [C], 20]], { stage: 'stage1', ...power('Honey Gather') }));
const porygonZ = def(mon('sm3-105', 'Porygon-Z', C, 130, [['Zap Cannon', [C], 80]], { stage: 'stage2', evolvesFrom: 'Porygon2', ...power('Initialize') }));
const porygon2 = def(mon('test-porygon2', 'Porygon2', C, 80, [['Beam', [C], 40]], { stage: 'stage1', evolvesFrom: 'Porygon' }));
const plain = def(mon('test-plain', 'Plain', C, 300, [['Plain Hit', [C], 50]]));
const plainGX = def(mon('test-gx', 'Big-GX', C, 300, [['GX Hit', [C], 50]], gx));
const fireGX = def(mon('test-fire-gx', 'Flame-GX', F, 180, [['Flame Hit', [C], 50]], gx));
const evolved = def(mon('test-evolved', 'Evolved', C, 300, [['Evo Hit', [C], 50]], { stage: 'stage1', evolvesFrom: 'Plain' }));
const grassHitter = def(mon('test-grass', 'Leafy', G, 300, [['Leaf Hit', [C], 30]]));
const magikarp = def(mon('test-magikarp', 'Magikarp', W, 30, []));
const heavy = def(mon('test-heavy', 'Heavy', C, 300, [], { retreatCost: 3 }));
const huge = def(mon('test-huge', 'Huge', C, 500, []));
const fireEX = def(mon('test-fire-ex', 'Blaze-EX', F, 170, [['Blaze Hit', [C], 50]], { pokemonEX: true }));
for (const t of [D, Y] as const) def({ id: t, kind: 'energy', name: `${t[0]!.toUpperCase()}${t.slice(1)} Energy`, imageUrl: null, energyType: t });
const dumbbells = trainer('sm3-113', 'Bodybuilding Dumbbells');
const guzma = trainer('sm3-115', 'Guzma');
const kiawe = trainer('sm3-116', 'Kiawe');
const lanakila = trainer('sm3-118', 'Mount Lanakila');
const plumeria = trainer('sm3-120', 'Plumeria');
const poTown = trainer('sm3-121', 'Po Town');
const rotomDex = trainer('sm3-122', 'Rotom Dex—Poké Finder Mode');
const tormenting = trainer('sm3-125', 'Tormenting Spray');
const wicke = trainer('sm3-127', 'Wicke');
const baton = trainer('sm3-128', 'Wishful Baton');
const choiceBand = trainer('sm3-162', 'Choice Band');
const stretcher = trainer('sm3-165', 'Rescue Stretcher');
const supporter = trainer('bw1-101', 'Professor Juniper');
const policy = trainer('sm3-126', 'Weakness Policy');
const darkrai = def(mon('sm3-87', 'Darkrai', D, 120, [['Hypnoblast', [C], 30], ['Dark Raid', [C], 80]]));
const weakToL = def(mon('test-weak-l', 'Weakling', C, 300, [], { weakness: { type: L, multiplier: 2 } }));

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
const play = (s: GameState, cardUid: string, choices = {}, player = 'ash') => act(s, player, { type: 'PLAY_TRAINER', cardUid, choices });
const use = (s: GameState, source: 'active' | number, choices = {}) => act(s, 'ash', { type: 'USE_POWER', source, choices });
const answer = (s: GameState, a: object, player = 'ash') => act(s, player, { type: 'RESOLVE_CHOICE', ...a });
const error = (res: ReturnType<typeof applyAction>) => (res.ok ? '' : res.error);

describe('attacks', () => {
  it('Venting Anger: 50 for each Magikarp in the discard pile', () => {
    const s = setup(gyarados, plain, { energy: ['water'] });
    ash(s).discard = [card(magikarp), card(magikarp)];
    expect(misty(attack(s, 0)).active!.damage).toBe(100);
  });

  it('Bye-Bye Heal: every Pokémon healed, then Butterfree shuffled into the deck', () => {
    const s = setup(butterfree, plain, { energy: ['grass'], bench: [plain] });
    ash(s).active!.damage = 50;
    ash(s).bench[0]!.damage = 40;
    const deck = ash(s).deck.length;
    const after = attack(s, 0);
    expect([ash(after).active, ash(after).bench[0]?.damage ?? ash(after).bench.find(Boolean)?.damage, ash(after).deck.length - deck]).toEqual([null, 0, 2]);
  });

  it('First Impression: 120 the turn it came in from the Bench, 30 otherwise', () => {
    const s = setup(golisopod, plain, { energy: ['grass'] });
    expect(misty(attack(s, 0)).active!.damage).toBe(30);
    ash(s).turnStartActive = 'someone-else';
    expect(misty(attack(s, 0)).active!.damage).toBe(120);
  });

  it('Crimson Storm discards 3 Fire Energy; Raging Out-GX mills 10 and turns the GX marker', () => {
    const s = setup(charizard, huge, { energy: ['fire', 'fire', 'fire', 'water'] });
    const after = attack(s, 1, { energyUids: ash(s).active!.energy.slice(0, 3).map((e) => e.uid) });
    expect([misty(after).active!.damage, ash(after).active!.energy.length]).toEqual([300, 1]);
    const deck = misty(s).deck.length;
    const mill = attack(s, 2);
    expect([deck - misty(mill).deck.length, ash(mill).gxUsed]).toEqual([Math.min(10, deck), true]);
  });

  it('Eternal Flame-GX: up to 3 Basic Fire Pokémon-GX or -EX from the discard pile onto the Bench', () => {
    const s = setup(hoOh, plain, { energy: ['fire'] });
    ash(s).discard = [card(fireGX), card(fireEX), card(plainGX), card(fireGX), card(fireEX)];
    const after = attack(s, 2);
    expect(after.pendingChoice).toMatchObject({ kind: 'discardToBench', count: 3 });
    expect(settles(after).length).toBeGreaterThan(0);
    // One at a time: a Pokémon-GX, a Pokémon-EX, a Pokémon-GX; never Big-GX (not Fire).
    let s2 = after;
    for (const id of ['test-fire-gx', 'test-fire-ex', 'test-fire-gx']) s2 = answer(s2, { cardUid: ash(s2).discard.find((c) => c.defId === id)!.uid });
    expect([ash(s2).bench.filter(Boolean).length, s2.pendingChoice ?? null]).toEqual([3, null]);
    expect(ash(answer(after, { cardUid: ash(after).discard.find((c) => c.defId === 'test-gx')!.uid })).bench.filter(Boolean).length).toBe(0);
  });

  it('Diabolical Claws counts the Prize cards taken; Queen\'s Haze-GX discards every Energy', () => {
    const s = setup(salazzle, plain, { energy: ['fire'] });
    ash(s).prizes = ash(s).prizes.slice(0, 3);
    expect(misty(attack(s, 0)).active!.damage).toBe(150);
    misty(s).active!.energy = [card({ id: 'water' }), card({ id: 'water' })];
    expect(misty(attack(s, 2)).active!.energy).toEqual([]);
  });

  it('Luminous Barrier: nothing from Pokémon-GX, Pokémon-EX as before', () => {
    const s = setup(plainGX, ninetales, { energy: ['psychic'] });
    expect(misty(attack(s, 0)).active!.damage).toBe(0);
    expect(misty(attack(setup(plain, ninetales, { energy: ['psychic'] }), 0)).active!.damage).toBe(50);
  });

  it('Tapu Storm-GX: the Active Pokémon shuffled into the deck; nothing with no Bench', () => {
    expect(misty(attack(setup(tapuFini, plain, { energy: ['water'] }), 2)).active).not.toBeNull();
    const s = setup(tapuFini, plain, { energy: ['water'], oppBench: [plain] });
    const deck = misty(s).deck.length;
    const after = attack(s, 2);
    expect([misty(after).active, misty(after).deck.length - deck]).toEqual([null, 1]);
  });

  it('Hydro Shot: 2 Water Energy discarded, 120 to a Benched Pokémon without Weakness', () => {
    const s = setup(tapuFini, plain, { energy: ['water', 'water', 'water'], oppBench: [plain] });
    const after = attack(s, 1, { energyUids: ash(s).active!.energy.slice(0, 2).map((e) => e.uid), oppTarget: 0 });
    expect([misty(after).bench[0]!.damage, ash(after).active!.energy.length]).toEqual([120, 1]);
  });

  it('Vacuum Bolt: 80 more, then 80 to one of the player\'s own Benched Pokémon', () => {
    const s = setup(eelektross, plain, { energy: ['lightning'], bench: [plain] });
    const after = attack(s, 1, { boost: true, ownTarget: 0 });
    expect([misty(after).active!.damage, ash(after).bench[0]!.damage]).toEqual([160, 80]);
    expect(misty(attack(s, 1, { boost: false })).active!.damage).toBe(80);
  });

  it('Shadowy Knot reads the Retreat Cost as it is now', () => {
    const s = setup(wobbuffet, plain, { energy: ['psychic'] });
    misty(s).active!.card = card(heavy);
    expect(misty(attack(s, 0)).active!.damage).toBe(150);
  });

  it('Poison Boost: 80 more while Poisoned, then the Poison is gone', () => {
    const s = setup(toxicroak, plain, { energy: ['psychic'] });
    ash(s).active!.poison = 10;
    const after = attack(s, 1);
    expect([misty(after).active!.damage, ash(after).active!.poison ?? null]).toEqual([160, null]);
  });

  it('Dust Storm: every card attached to both Active Pokémon discarded', () => {
    const s = setup(palossand, plain, { energy: ['psychic', 'psychic'] });
    misty(s).active!.energy = [card({ id: 'water' })];
    const after = attack(s, 1);
    expect([misty(after).active!.damage, ash(after).active!.energy.length, misty(after).active!.energy.length]).toEqual([100, 0, 0]);
  });

  it('Prismatic Burst: 60 more for each Psychic Energy card discarded; Black Ray-GX: 100 to each Pokémon-GX, no Weakness', () => {
    const s = setup(necrozma, plain, { energy: ['psychic', 'psychic', 'water'] });
    const after = attack(s, 0);
    expect([misty(after).active!.damage, ash(after).active!.energy.length]).toEqual([130, 1]);
    const gxs = setup(necrozma, def(mon('test-weak-gx', 'Weak-GX', C, 300, [], { ...gx, weakness: { type: P, multiplier: 2 } })), { energy: ['psychic'], oppBench: [plainGX, plain] });
    const ray = attack(gxs, 1);
    expect([misty(ray).active!.damage, misty(ray).bench[0]!.damage, misty(ray).bench[1]!.damage]).toEqual([100, 100, 0]);
  });

  it('Light\'s End: no damage from Colorless Pokémon', () => {
    expect(misty(attack(setup(plain, necrozma, { energy: ['psychic'] }), 0)).active!.damage).toBe(0);
    expect(misty(attack(setup(grassHitter, necrozma, { energy: ['grass'] }), 0)).active!.damage).toBe(30);
  });

  it('Intentional Grounding: nothing without a Pokémon Tool in the hand; the Tool discarded, asked when they differ', () => {
    const s = setup(passimian, plain, { energy: ['fighting'] });
    expect(misty(attack(s, 1)).active!.damage).toBe(0);
    hand(ash(s), dumbbells);
    hand(ash(s), choiceBand);
    const after = attack(s, 1);
    expect([misty(after).active!.damage, after.pendingChoice?.kind]).toEqual([90, 'discardFromHand']);
    expect(settles(after).every((e) => ash(e).hand.length === ash(s).hand.length - 1)).toBe(true);
  });

  it('Hone Claws: Slash does 80 on the player\'s next turn', () => {
    let s = attack(setup(sneasel, plain, { energy: ['darkness'] }), 0);
    s = endTurn(s, 'misty');
    expect(misty(attack(s, 1)).active!.damage).toBe(80);
  });

  it('Rule of Evil: 60 to each Pokémon with an Ability, both players\'', () => {
    const s = setup(weavile, seviper, { energy: ['darkness'], bench: [lunatone, plain], oppBench: [plain, ribombee] });
    const after = attack(s, 0);
    expect([misty(after).active!.damage, misty(after).bench[0]!.damage, misty(after).bench[1]!.damage, ash(after).bench[0]!.damage, ash(after).bench[1]!.damage]).toEqual([60, 0, 60, 60, 0]);
  });

  it('Dead End-GX: a Knock Out against a Special Condition, nothing otherwise', () => {
    const s = setup(darkraiGX, plain, { energy: ['darkness'], oppBench: [plain] });
    expect(misty(attack(s, 1)).active!.damage).toBe(0);
    misty(s).active!.condition = 'asleep';
    expect(misty(attack(s, 1)).discard.some((c) => c.defId === 'test-plain')).toBe(true);
  });

  it('Twilight-GX: 10 picked cards from the discard pile shuffled into the deck', () => {
    const s = setup(gardevoir, plain, { energy: ['fairy'] });
    ash(s).discard = Array.from({ length: 12 }, () => card({ id: 'water' }));
    const after = attack(s, 1, { discardUids: ash(s).discard.slice(0, 10).map((c) => c.uid) });
    expect(ash(after).discard.length).toBe(2);
  });

  it('the CPUs use Queen\'s Haze-GX against 3 or more Energy (its gxWorth)', () => {
    const s = setup(salazzle, plain, { energy: ['fire'] });
    misty(s).active!.energy = [card({ id: 'water' }), card({ id: 'water' })];
    expect(bestAttack(attackOptions(s, 'ash'))?.attackIndex).toBe(1);
    misty(s).active!.energy.push(card({ id: 'water' }));
    expect(bestAttack(attackOptions(s, 'ash'))?.attackIndex).toBe(2);
  });
});

describe('Abilities', () => {
  it('Disgusting Pollen: the opponent\'s Basic Pokémon can\'t attack while Vileplume is Active', () => {
    const s = setup(plain, vileplume, { energy: ['psychic'] });
    expect(error(applyAction(s, 'ash', { type: 'ATTACK', attackIndex: 0 }))).toMatch(/Disgusting Pollen/);
    expect(applyAction(setup(evolved, vileplume, { energy: ['psychic'] }), 'ash', { type: 'ATTACK', attackIndex: 0 }).ok).toBe(true);
  });

  it('Wimp Out: no Retreat Cost during its player\'s first turn', () => {
    const s = setup(wimpod, plain, { bench: [plain] });
    Object.assign(s, { turn: 1, currentPlayer: 'misty' });
    // The second player's first turn begins (refreshHideout marks Wimp Out).
    const first = act(endTurn(s, 'misty'), 'ash', { type: 'RETREAT', slot: 0, energyUids: [] });
    expect(ash(first).active!.card.defId).toBe('test-plain');
    const later = setup(wimpod, plain, { bench: [plain] });
    expect(applyAction(later, 'ash', { type: 'RETREAT', slot: 0, energyUids: [] }).ok).toBe(false);
  });

  it('More Poison: 1 more damage counter for each Seviper, between turns', () => {
    const s = setup(seviper, plain, { bench: [seviper] });
    misty(s).active!.poison = 10;
    const after = endTurn(s, 'ash');
    expect(misty(after).active!.damage).toBe(30);
  });

  it('Heal Block: with Solrock in play, no healing', () => {
    const s = setup(sneasel, plain, { bench: [lunatone, solrock] });
    ash(s).active!.damage = 30;
    const potion = hand(ash(s), trainer('bw1-100', 'Potion'));
    expect(ash(play(s, potion, { target: 'active' })).active!.damage).toBe(30);
    ash(s).bench[1] = null;
    expect(ash(play(s, potion, { target: 'active' })).active!.damage).toBe(0);
  });

  it('Shadow Hunt: the attacks of the Basic Pokémon in the discard pile', () => {
    const s = setup(marshadow, plain, { energy: ['fighting'] });
    ash(s).discard = [card(seviper), card(seviper), card(porygon2)];
    // Its own 2 attacks, then Seviper's once (30, then 10 for Poison between turns).
    const after = attack(s, 2);
    expect([misty(after).active!.damage, misty(after).active!.poison]).toEqual([40, 10]);
    expect(applyAction(s, 'ash', { type: 'ATTACK', attackIndex: 3 }).ok).toBe(false);
  });

  it('Dark Invitation: a Basic Pokémon from the opponent\'s hand onto their Bench with 3 damage counters', () => {
    const s = setup(plain, plain, { bench: [dusknoir] });
    misty(s).hand = [card(plain), card(supporter), card(seviper)];
    const asked = use(s, 0);
    expect(asked.pendingChoice).toMatchObject({ kind: 'oppHandBasics', counters: 3 });
    const ends = settles(asked);
    expect(ends.every((e) => misty(e).bench.filter(Boolean).length === 1 && misty(e).bench.find(Boolean)!.damage === 30)).toBe(true);
  });

  it('Restoration: from the discard pile onto the Bench, then a Darkness Energy card onto it', () => {
    const s = setup(plain, plain);
    const darkrai = card(darkraiGX);
    ash(s).discard = [darkrai, card({ id: 'darkness' })];
    const after = act(s, 'ash', { type: 'USE_CARD_POWER', cardUid: darkrai.uid });
    const ends = after.pendingChoice ? settles(after) : [after];
    expect(ends.some((e) => ash(e).bench[0]?.card.uid === darkrai.uid && ash(e).bench[0]!.energy.length === 1)).toBe(true);
  });

  it('Secret Spring and Honey Gather', () => {
    const s = setup(plain, plain, { bench: [gardevoir, ribombee] });
    const fairy = hand(ash(s), { id: 'fairy' });
    expect(ash(use(s, 0, { cardUid: fairy, to: 'active' })).active!.energy.length).toBe(1);
    ash(s).deck.unshift(card({ id: 'water' }), card({ id: 'fire' }));
    const gather = use(s, 1);
    expect(gather.pendingChoice).toMatchObject({ kind: 'pickFromDeck', count: 2 });
    expect(settles(gather).length).toBeGreaterThan(0);
  });

  it('Evoshock: evolving from the hand, the opponent\'s Active Pokémon may be Paralyzed', () => {
    const s = setup(pikachu, plain);
    s.turn = 5;
    const raichuUid = hand(ash(s), raichu);
    const asked = act(s, 'ash', { type: 'EVOLVE', cardUid: raichuUid, target: 'active' });
    expect(asked.pendingChoice).toMatchObject({ kind: 'mayUse', power: 'evoshock' });
    expect(misty(answer(asked, { count: 0 })).active!.condition).toBe('paralyzed');
    expect(settles(asked).length).toBeGreaterThan(0);
  });

  it('Initialize: each of the opponent\'s Evolved Pokémon devolved, the cards into their hand', () => {
    const s = setup(porygon2, evolved, { oppBench: [evolved] });
    s.turn = 5;
    misty(s).active!.evolvedFrom = [card(plain)];
    misty(s).bench[0]!.evolvedFrom = [card(plain)];
    const pz = hand(ash(s), porygonZ);
    const asked = act(s, 'ash', { type: 'EVOLVE', cardUid: pz, target: 'active' });
    expect(asked.pendingChoice).toMatchObject({ kind: 'mayUse', power: 'initialize' });
    const after = answer(asked, { count: 0 });
    expect([misty(after).active!.card.defId, misty(after).bench[0]!.card.defId, misty(after).hand.length - misty(s).hand.length]).toEqual(['test-plain', 'test-plain', 2]);
  });
});

describe('Trainers', () => {
  it('Bodybuilding Dumbbells: 40 more HP for a Stage 1 Pokémon only', () => {
    const s = setup(evolved, plain, { bench: [plain] });
    let after = play(s, hand(ash(s), dumbbells), { target: 'active' });
    after = play(after, hand(ash(after), dumbbells), { target: 0 });
    expect([ash(after).active!.hpPlus ?? 0, ash(after).bench[0]!.hpPlus ?? 0]).toEqual([40, 0]);
  });

  it('Guzma: the opponent\'s Benched Pokémon switched in, then the player\'s', () => {
    const s = setup(plain, plain, { bench: [evolved], oppBench: [grassHitter] });
    const after = play(s, hand(ash(s), guzma), { oppTarget: 0, target: 0 });
    expect([misty(after).active!.card.defId, ash(after).active!.card.defId]).toEqual(['test-grass', 'test-evolved']);
  });

  it('Kiawe: up to 4 Fire Energy cards onto one Pokémon, then the turn ends', () => {
    const s = setup(plain, plain);
    ash(s).deck.unshift(card({ id: 'fire' }), card({ id: 'fire' }));
    const after = play(s, hand(ash(s), kiawe), { target: 'active' });
    // The same card twice: taken without a question (the same-card rule).
    expect([ash(after).active!.energy.length, after.currentPlayer]).toEqual([2, 'misty']);
  });

  it('Mount Lanakila: Basic Pokémon retreat for 1 more', () => {
    const s = setup(plain, plain);
    const after = play(s, hand(ash(s), lanakila));
    expect(retreatCost(ash(after).active!, after.cards, [ash(after), misty(after)], after.stadium?.card)).toBe(2);
  });

  it('Plumeria: 2 cards discarded, then an Energy off one of the opponent\'s Pokémon', () => {
    const s = setup(plain, plain);
    misty(s).active!.energy = [card({ id: 'water' })];
    const discards = [hand(ash(s), { id: 'water' }), hand(ash(s), { id: 'water' })];
    const before = ash(s).hand.length;
    const after = play(s, hand(ash(s), plumeria), { handUids: discards, oppTarget: 'active', oppEnergyUids: [misty(s).active!.energy[0]!.uid] });
    expect([misty(after).active!.energy.length, before - ash(after).hand.length]).toEqual([0, 2]);
  });

  it('Po Town: 3 damage counters on a Pokémon evolved from the hand', () => {
    let s = setup(pikachu, plain);
    s.turn = 5;
    s = play(s, hand(ash(s), poTown));
    const after = act(s, 'ash', { type: 'EVOLVE', cardUid: hand(ash(s), raichu), target: 'active' });
    expect(ash(after).active!.damage).toBe(30);
  });

  it('Rotom Dex: shuffled, or put back in any order', () => {
    const s = setup(plain, plain);
    const after = play(s, hand(ash(s), rotomDex));
    expect(after.pendingChoice).toMatchObject({ kind: 'lookOppDeck', thenArrange: true });
    const kept = answer(answer(after, {}), { count: 1 });
    expect(kept.pendingChoice?.kind).toBe('arrangeTop');
    expect(settles(after).length).toBeGreaterThan(0);
  });

  it('Tormenting Spray: a Supporter card at random is discarded', () => {
    const s = setup(plain, plain);
    misty(s).hand = [card(supporter)];
    expect(misty(play(s, hand(ash(s), tormenting))).discard.some((c) => c.defId === 'bw1-101')).toBe(true);
  });

  it('Wicke: each player shuffles their hand in and draws as many', () => {
    const s = setup(plain, plain);
    misty(s).hand = [card(plain), card(plain), card(plain)];
    ash(s).hand = [card(plain)];
    const after = play(s, hand(ash(s), wicke));
    expect([ash(after).hand.length, misty(after).hand.length]).toEqual([1, 3]);
  });

  it('Wishful Baton: Knocked Out, up to 3 basic Energy cards to 1 Benched Pokémon', () => {
    const s = setup(plain, plain, { energy: ['psychic'] });
    misty(s).active!.energy = [card({ id: 'water' }), card({ id: 'fire' }), card({ id: 'water' })];
    misty(s).active!.attached = [{ card: card(baton), until: Number.MAX_SAFE_INTEGER, tool: true }];
    misty(s).active!.damage = 250;
    misty(s).bench[0] = poke(plain);
    misty(s).bench[1] = poke(plain);
    const after = attack(s, 0);
    expect(after.pendingChoice).toMatchObject({ kind: 'energyGrounding', source: 'Wishful Baton', baton: true });
    expect(settles(after).length).toBeGreaterThan(0);
    // An Energy card, then which Benched Pokémon (asked once): the rest go to the same one.
    let s2 = answer(after, { cardUid: misty(after).active!.energy[0]!.uid }, 'misty');
    s2 = answer(s2, { target: 1 }, 'misty');
    while (s2.pendingChoice?.kind === 'energyGrounding') s2 = answer(s2, { cardUid: misty(s2).active?.energy[0]?.uid ?? misty(s2).discard[0]!.uid }, 'misty');
    expect(misty(s2).bench.map((p) => p?.energy.length ?? 0).slice(0, 2)).toEqual([0, 3]);
  });

  it('Choice Band: 30 more to an Active Pokémon-GX', () => {
    const s = setup(plain, plainGX);
    ash(s).active!.attached = [{ card: card(choiceBand), until: Number.MAX_SAFE_INTEGER, tool: true }];
    ash(s).active!.energy = [card({ id: 'water' })];
    expect(misty(attack(s, 0)).active!.damage).toBe(80);
  });

  it('Rescue Stretcher: a Pokémon into the hand, or 3 shuffled into the deck', () => {
    const s = setup(plain, plain);
    ash(s).discard = [card(plain), card(plain), card(seviper), card(plain)];
    const one = play(s, hand(ash(s), stretcher), { pick: 0, discardUids: [ash(s).discard[2]!.uid] });
    expect(ash(one).hand.some((c) => c.defId === 'sm3-50')).toBe(true);
    const three = play(s, hand(ash(s), stretcher), { pick: 1, discardUids: ash(s).discard.slice(0, 3).map((c) => c.uid) });
    expect(ash(three).discard.filter((c) => c.defId !== 'sm3-165').length).toBe(1);
  });
});

describe('more', () => {
  it('Weakness Policy: no Weakness', () => {
    const s = setup(pikachu, weakToL, { energy: ['lightning'] });
    expect(misty(attack(s, 0)).active!.damage).toBe(20);
    misty(s).active!.attached = [{ card: card(policy), until: Number.MAX_SAFE_INTEGER, tool: true }];
    expect(misty(attack(s, 0)).active!.damage).toBe(10);
  });

  it('Dark Raid: 80 more once the opponent has used their GX attack', () => {
    const s = setup(darkrai, plain, { energy: ['darkness'] });
    expect(misty(attack(s, 1)).active!.damage).toBe(80);
    misty(s).gxUsed = true;
    expect(misty(attack(s, 1)).active!.damage).toBe(160);
  });

  it('Thunder Punch (a shared wording): heads 60 more, tails 20 to itself', () => {
    const electivire = def(mon('sm3-43', 'Electivire', L, 140, [['Thunder Punch', [C], 60]], { stage: 'stage1' }));
    const s = setup(electivire, plain, { energy: ['lightning'] });
    s.cards = { ...s.cards, ...LIB };
    expect(misty(attack(flips(s, true), 0)).active!.damage).toBe(120);
    expect(ash(attack(flips(s, false), 0)).active!.damage).toBe(20);
  });
});
