import { describe, expect, it } from 'vitest';
import type { CardDef, EnergyType, PokemonCardDef } from '../cards.js';
import { applyAction, energyPool, type CardInstance, type GameState, type InPlayPokemon } from '../index.js';
import { attackOptions, bestAttack } from '../cpu/shared.js';
import { CPU_DIFFICULTIES, cpuFor, runCpu } from '../cpu/index.js';
import { inPlayDef } from '../status.js';
import { act, attack, C, duel, F, FI, flips, G, L, mon, P, settles, W } from './test-kit.js';

// Crimson Invasion (README: Generation 7, step 3): sm4's attacks, Abilities, Trainers and Counter Energy. The cards are set
// up here, keyed as the effect tables have them (an SM promo id where sm4's card reprints it).
const D: EnergyType = 'darkness';
const M: EnergyType = 'metal';
const ash = (s: GameState) => s.players.ash!;
const misty = (s: GameState) => s.players.misty!;

const LIB: Record<string, CardDef> = {};
const def = <T extends CardDef>(d: T) => ((LIB[d.id] = d), d);
const trainer = (id: string, name: string, extra: object = {}) => def({ id, kind: 'trainer', name, imageUrl: null, text: '', ...extra });
const power = (name: string) => ({ power: { name, text: '' } });

const kakuna = def(mon('test-kakuna', 'Kakuna', G, 80, [], { stage: 'stage1' }));
const beedrill = def(mon('sm4-3', 'Beedrill', G, 120, [['Sudden Sting', [C], 10]], { stage: 'stage2', evolvesFrom: 'Kakuna' }));
const karrablast = def(mon('sm4-7', 'Karrablast', G, 60, [], power('Shell On')));
const shelmet = def(mon('sm4-8', 'Shelmet', G, 60, []));
const escavalier = def(mon('sm4-69', 'Escavalier', M, 120, [], { stage: 'stage1', evolvesFrom: 'Karrablast' }));
const marowak = def(mon('sm4-12', 'Alolan Marowak', F, 100, [['Dance of Flames', [], 0], ['Burning Bonemerang', [C], 70]], { stage: 'stage1' }));
const starmie = def(mon('sm4-16', 'Starmie', W, 90, [], { stage: 'stage1', ...power('Escape') }));
const gyarados = def(mon('sm4-18', 'Gyarados-GX', W, 240, [['Waterfall', [C], 70], ['Dread Storm-GX', [C], 0]], { stage: 'stage1', evolvesFrom: 'Magikarp', pokemonGX: true }));
const magikarp = def(mon('sm4-17', 'Magikarp', W, 30, [['Waterfall Evolution', [C], 0]], power('Submerge')));
const mamoswine = def(mon('sm4-21', 'Mamoswine', W, 180, [['Forceful Tackle', [C], 90]], { stage: 'stage2' }));
const octillery = def(mon('sm4-23', 'Octillery', W, 100, [['Special Artillery', [C], 40]], { stage: 'stage1' }));
const crawdaunt = def(mon('sm4-25', 'Crawdaunt', W, 110, [['Double Claws', [C], 80]], { stage: 'stage1' }));
const milotic = def(mon('sm4-27', 'Milotic', W, 120, [['TLC', [C], 0]], { stage: 'stage1' }));
const regice = def(mon('sm4-28', 'Regice', W, 130, [['Frost Smash', [C], 70]], power('Iceberg Shield')));
const golem = def(mon('sm4-34', 'Alolan Golem-GX', L, 250, [['Heavy Rock-GX', [C], 100]], { stage: 'stage2', pokemonGX: true }));
const gengar = def(mon('sm4-38', 'Gengar', P, 130, [], { stage: 'stage2', ...power('Gnawing Curse') }));
const chimecho = def(mon('sm4-43', 'Chimecho', P, 70, [['Bell of Silence', [C], 10]]));
const gourgeist = def(mon('sm4-45', 'Gourgeist', P, 120, [['Pumpkin Bomb', [C], 10]], { stage: 'stage1' }));
const nihilego = def(mon('sm4-49', 'Nihilego-GX', P, 180, [['Symbiont-GX', [C], 0]], { pokemonGX: true, ...power('Empty Light') }));
const primeape = def(mon('sm4-51', 'Primeape', FI, 90, [['Lucha Fight', [C], 90]], { stage: 'stage1' }));
const regirock = def(mon('smp-SM74', 'Regirock', FI, 130, [], power('Rock Peak Growl')));
const bewear = def(mon('sm4-56', 'Bewear', FI, 130, [], { stage: 'stage1', ...power('Fluffy') }));
const hydreigon = def(mon('sm4-62', 'Hydreigon', D, 160, [['Dark Destruction', [C], 120]], { stage: 'stage2', ...power('Weed Out') }));
const guzzlord = def(mon('sm4-63', 'Guzzlord-GX', D, 210, [['Eat Sloppily', [C], 0], ['Glutton-GX', [C], 100]], { pokemonGX: true }));
const registeel = def(mon('smp-SM75', 'Registeel', M, 130, [['Iron Hand', [C], 90]]));
const kartana = def(mon('sm4-70', 'Kartana-GX', M, 170, [['Gale Blade', [C], 70], ['Blade-GX', [C], 0]], { pokemonGX: true, ...power('Slice Off') }));
const miltank = def(mon('sm4-78', 'Miltank', C, 100, [], power('Moomoo Malt')));
const staraptor = def(mon('sm4-83', 'Staraptor', C, 140, [['Sky Hunting', [C], 120]], { stage: 'stage2' }));
const regigigas = def(mon('sm4-84', 'Regigigas', C, 180, [['Giant Stomp', [C], 160]], power('Seal of Antiquity')));
const cinccino = def(mon('sm4-86', 'Cinccino', C, 90, [['Amazing Plea', [C], 0]], { stage: 'stage1' }));
const silvally = def(mon('smp-SM91', 'Silvally-GX', C, 210, [['Rebel-GX', [C], 50]], { stage: 'stage1', pokemonGX: true, ...power('Gyro Unit') }));
const pyukumuku = def(mon('sm1-47', 'Pyukumuku', W, 60, [], power('Innards Out')));
const target = def(mon('test-target', 'Target', C, 200, [['Hit', [C], 50]]));
const small = def(mon('test-small', 'Small', C, 60, [['Hit', [C], 10]]));
const burner = def(mon('test-burner', 'Burner', F, 200, [['Hit', [C], 50]]));
const soaker = def(mon('test-soaker', 'Soaker', W, 200, [['Hit', [C], 50]]));
const stage2 = def(mon('test-stage2', 'Big', W, 200, [['Hit', [C], 50]], { stage: 'stage2' }));
const darkling = def(mon('test-dark', 'Darkling', D, 200, [['Hit', [C], 50]]));
def({ id: 'test-dce', kind: 'energy', name: 'Double Colorless Energy', imageUrl: null, energyType: C, amount: 2, basic: false });
def({ id: 'sm4-100', kind: 'energy', name: 'Counter Energy', imageUrl: null, energyType: C, basic: false });
const counterCatcher = trainer('sm4-91', 'Counter Catcher');
const dashingPouch = trainer('sm4-92', 'Dashing Pouch');
const devouredField = trainer('sm4-93', 'Devoured Field');
const fightingMemory = trainer('sm4-94', 'Fighting Memory');
const gladion = trainer('sm4-95', 'Gladion', { supporter: true });
const lusamine = trainer('sm4-96', 'Lusamine', { supporter: true });
const redCard = trainer('sm4-97', 'Peeking Red Card');
const sea = trainer('sm4-99', 'Sea of Nothingness');
const potion = trainer('sm1-127', 'Potion');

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

describe('Crimson Invasion attacks', () => {
  it('Sudden Sting: evolved from Kakuna this turn, the opponent\'s Active Pokémon Paralyzed and Poisoned', () => {
    const s = setup(beedrill, target);
    ash(s).active!.evolvedFrom = [card(kakuna)];
    ash(s).active!.playedTurn = s.turn;
    const after = attack(s, 0);
    expect([misty(after).active!.condition, (misty(after).active!.poison ?? 0) > 0]).toEqual(['paralyzed', true]);
    ash(s).active!.playedTurn = 1;
    expect(misty(attack(s, 0)).active!.condition).toBeFalsy();
  });

  it('Dance of Flames: a Fire Energy card from the discard pile for each Energy attached to the opponent\'s Pokémon', () => {
    const s = setup(marowak, target, { bench: [small] });
    misty(s).active!.energy = [card({ id: 'water' }), card({ id: 'test-dce' })];
    ash(s).discard = [card({ id: 'fire' }), card({ id: 'fire' }), card({ id: 'fire' }), card({ id: 'fire' })];
    const asked = attack(s, 0);
    // The first card is the same as every other: it's taken at once, 2 more to go.
    expect(asked.pendingChoice).toMatchObject({ kind: 'attachCard', next: { kind: 'attachFromDiscard', count: 2 } });
    for (const end of settles(asked)) expect(ash(end).discard.length).toBeGreaterThanOrEqual(1);
  });

  it('Burning Bonemerang: 70 for each heads, Burned on any heads', () => {
    const s = setup(marowak, target);
    const one = attack(flips(s, true, false), 1);
    expect((one.log ?? []).map((l) => l.text)).toEqual(expect.arrayContaining(['Target took 70 damage.', 'Target is now Burned.']));
    expect((attack(flips(s, false, false), 1).log ?? []).map((l) => l.text)).not.toContain('Target is now Burned.');
  });

  it('Dread Storm-GX: an Energy from each of the opponent\'s Pokémon; the CPUs use it with 3 or more of them with Energy', () => {
    const s = setup(gyarados, target, { oppBench: [small, small] });
    for (const p of [misty(s).active!, misty(s).bench[0]!, misty(s).bench[1]!]) p.energy = [card({ id: 'water' })];
    const after = attack(s, 1);
    expect([misty(after).active!, ...misty(after).bench.filter(Boolean)].map((p) => p!.energy.length)).toEqual([0, 0, 0]);
    expect(bestAttack(attackOptions(s, 'ash'))?.attackIndex).toBe(1);
    misty(s).bench[1]!.energy = [];
    expect(bestAttack(attackOptions(s, 'ash'))?.attackIndex).toBe(0);
  });

  it("Waterfall Evolution: a card that evolves from it, from the deck onto it, not on the player's first turn", () => {
    const s = setup(magikarp, target);
    ash(s).deck = [card(gyarados), card(small)];
    const asked = attack(s, 0);
    expect(ash(act(asked, 'ash', { type: 'RESOLVE_CHOICE', cardUid: ash(asked).deck.find((c) => c.defId === 'sm4-18')!.uid })).active!.card.defId).toBe('sm4-18');
    expect(attack({ ...s, turn: 2 }, 0).pendingChoice).toBeUndefined();
  });

  it('Forceful Tackle: up to 9 damage counters on itself, 10 more for each', () => {
    const after = attack(setup(mamoswine, target), 0, { amount: 5 });
    expect([ash(after).active!.damage, misty(after).active!.damage]).toEqual([50, 140]);
  });

  it('Special Artillery: a Special Energy discarded if the player likes, 80 more', () => {
    const s = setup(octillery, target, { energy: ['water', 'test-dce'] });
    const boosted = attack(s, 0, { boost: true });
    expect([misty(boosted).active!.damage, ash(boosted).active!.energy.map((e) => e.defId)]).toEqual([120, ['water']]);
    expect(misty(attack(s, 0, { boost: false })).active!.damage).toBe(40);
  });

  it('Double Claws: 2 Energy as an amount: a Double Colorless Energy alone is all, otherwise 2 cards', () => {
    const s = setup(crawdaunt, target);
    misty(s).active!.energy = [card({ id: 'test-dce' }), card({ id: 'water' }), card({ id: 'water' })];
    const [dce, water] = misty(s).active!.energy;
    expect(misty(attack(s, 0, { defenderEnergyUid: dce!.uid })).active!.energy.map((e) => e.defId)).toEqual(['water', 'water']);
    const two = attack(s, 0, { defenderEnergyUid: water!.uid });
    for (const end of two.pendingChoice ? settles(two) : [two]) expect(misty(end).active!.energy).toHaveLength(1);
  });

  it('TLC: a damaged Benched Pokémon and its cards shuffled into the opponent\'s deck', () => {
    const s = setup(milotic, target, { oppBench: [small] });
    misty(s).bench[0]!.damage = 10;
    const cards = misty(s).deck.length + misty(s).hand.length;
    const after = attack(s, 0, { benchSlot: 0 });
    expect([misty(after).bench[0], misty(after).deck.length + misty(after).hand.length]).toEqual([null, cards + 1]);
  });

  it('Heavy Rock-GX: no cards from the opponent\'s hand next turn; every CPU still plays its turn', () => {
    const s = setup(golem, target, { energy: ['lightning'] });
    misty(s).hand = [card(potion), card({ id: 'water' }), card(small)];
    const after = attack(s, 0);
    expect(error(applyAction(after, 'misty', { type: 'ATTACH_ENERGY', cardUid: misty(after).hand[1]!.uid, target: 'active' }))).toContain('Heavy Rock-GX');
    expect(error(applyAction(after, 'misty', { type: 'PLAY_BENCH', cardUid: misty(after).hand[2]!.uid, slot: 0 }))).toContain('Heavy Rock-GX');
    expect(error(applyAction(after, 'misty', { type: 'PLAY_TRAINER', cardUid: misty(after).hand[0]!.uid, choices: { target: 'active' } }))).toContain('Heavy Rock-GX');
    for (const difficulty of CPU_DIFFICULTIES) expect(() => runCpu(after, 'misty', cpuFor(difficulty))).not.toThrow();
  });

  it('Bell of Silence: no Pokémon that has an Ability from the opponent\'s hand next turn', () => {
    const after = attack(setup(chimecho, target), 0);
    const withAbility = hand(after, 'misty', pyukumuku);
    const without = hand(after, 'misty', small);
    expect(error(applyAction(after, 'misty', { type: 'PLAY_BENCH', cardUid: withAbility, slot: 0 }))).toContain('Bell of Silence');
    expect(misty(act(after, 'misty', { type: 'PLAY_BENCH', cardUid: without, slot: 0 })).bench[0]).not.toBeNull();
    for (const difficulty of CPU_DIFFICULTIES) expect(() => runCpu(after, 'misty', cpuFor(difficulty))).not.toThrow();
  });

  it('Pumpkin Bomb: the Pokémon Tools picked discarded before the damage, 40 more for each', () => {
    const s = setup(gourgeist, target, { bench: [small] });
    tool(ash(s).active!, dashingPouch);
    tool(ash(s).bench[0]!, fightingMemory);
    const after = attack(s, 0, { amount: 0b11 });
    expect([misty(after).active!.damage, ash(after).discard.length]).toEqual([90, 2]);
    expect(misty(attack(s, 0, { amount: 0b10 })).active!.damage).toBe(50);
  });

  it('Symbiont-GX: the top 2 cards of the opponent\'s deck onto their Prize cards; the CPUs use it while they have 2 or fewer left', () => {
    const s = setup(nihilego, target);
    const after = attack(s, 0);
    expect(misty(after).prizes.length).toBe(misty(s).prizes.length + 2);
    misty(s).prizes = misty(s).prizes.slice(0, 2);
    expect(bestAttack(attackOptions(s, 'ash'))?.attackIndex).toBe(0);
  });

  it('Lucha Fight: the Defending Pokémon\'s attacks do 30 more next turn', () => {
    const s = setup(primeape, target, { energy: ['fighting'] });
    misty(s).active!.energy = [card({ id: 'water' })];
    const back = attack(attack(s, 0), 0, {}, 'misty');
    expect(ash(back).active!.damage).toBe(80);
  });

  it('Glutton-GX: a Pokémon it Knocks Out gives 2 more Prize cards', () => {
    const s = setup(guzzlord, small, { energy: ['psychic'] });
    misty(s).bench[0] = poke(target);
    const prizes = ash(s).prizes.length;
    expect(ash(attack(s, 1)).prizes.length).toBe(prizes - 3);
  });

  it('Blade-GX: a Prize card taken', () => {
    const s = setup(kartana, target, { energy: ['psychic'] });
    const after = attack(s, 1);
    expect([ash(after).prizes.length, ash(after).gxUsed]).toEqual([ash(s).prizes.length - 1, true]);
  });

  it('Amazing Plea: the opponent says yes (the 2 cards into the hand) or no (80 damage)', () => {
    const s = setup(cinccino, target);
    ash(s).discard = [card(potion), card({ id: 'water' }), card(small)];
    const uids = ash(s).discard.slice(0, 2).map((c) => c.uid);
    const asked = attack(s, 0, { discardUids: uids });
    expect(asked.pendingChoice).toMatchObject({ player: 'misty', kind: 'beforeAttack', question: 'amazingPlea' });
    const yes = act(asked, 'misty', { type: 'RESOLVE_CHOICE', count: 0 });
    expect(ash(yes).hand.filter((c) => uids.includes(c.uid))).toHaveLength(2);
    expect(misty(act(asked, 'misty', { type: 'RESOLVE_CHOICE', count: 1 })).active!.damage).toBe(80);
    settles(asked);
  });

  it('Sky Hunting: switched with the Benched Pokémon picked if the Defending Pokémon is Knocked Out', () => {
    const s = setup(staraptor, small, { bench: [target] });
    misty(s).bench[0] = poke(target);
    expect(inPlayDef(LIB, ash(attack(s, 0, { ownBenchSlot: 0 })).active!).name).toBe('Target');
    const missed = setup(staraptor, target, { bench: [small] });
    expect(inPlayDef(LIB, ash(attack(missed, 0, { ownBenchSlot: 0 })).active!).name).toBe('Staraptor');
  });

  it('Iron Hand: 30 healed with Regice on the Bench', () => {
    const s = setup(registeel, target, { bench: [regice] });
    ash(s).active!.damage = 50;
    expect(ash(attack(s, 0)).active!.damage).toBe(20);
  });
});

describe('Crimson Invasion Abilities', () => {
  it('Gnawing Curse: 2 damage counters on the Pokémon the opponent attaches an Energy card to from their hand', () => {
    const s = setup(target, small, { oppBench: [] });
    ash(s).bench[0] = poke(gengar);
    const s2 = { ...s, currentPlayer: 'misty' };
    const uid = hand(s2, 'misty', { id: 'water' });
    expect(misty(act(s2, 'misty', { type: 'ATTACH_ENERGY', cardUid: uid, target: 'active' })).active!.damage).toBe(20);
  });

  it('Iceberg Shield: with Regirock in play, nothing from the opponent\'s Stage 2 Pokémon\'s attacks', () => {
    const s = setup(stage2, regice, { energy: ['water'] });
    misty(s).bench[0] = poke(regirock);
    expect(misty(attack(s, 0)).active!.damage).toBe(0);
    misty(s).bench[0] = null;
    expect(misty(attack(s, 0)).active!.damage).toBe(50);
  });

  it('Fluffy: 30 less from the opponent\'s non-Fire Pokémon', () => {
    expect(misty(attack(setup(soaker, bewear, { energy: ['water'] }), 0)).active!.damage).toBe(20);
    expect(misty(attack(setup(burner, bewear, { energy: ['fire'] }), 0)).active!.damage).toBe(50);
  });

  it('Rock Peak Growl: the player\'s Registeel do 10 more to the opponent\'s Active Pokémon', () => {
    expect(misty(attack(setup(registeel, target, { bench: [regirock] }), 0)).active!.damage).toBe(100);
  });

  it('Moomoo Malt: as the Active Pokémon, an Energy card attached from the hand heals 90 from its Pokémon', () => {
    const s = setup(miltank, target, { bench: [small] });
    ash(s).bench[0]!.damage = 40;
    expect(ash(act(s, 'ash', { type: 'ATTACH_ENERGY', cardUid: hand(s, 'ash', { id: 'water' }), target: 0 })).bench[0]!.damage).toBe(0);
  });

  it("Seal of Antiquity: it can't attack without Regirock, Regice and Registeel on the Bench", () => {
    const s = setup(regigigas, target, { energy: ['psychic'] });
    expect(error(applyAction(s, 'ash', { type: 'ATTACK', attackIndex: 0 }))).toContain('Seal of Antiquity');
    const all = setup(regigigas, target, { energy: ['psychic'], bench: [regirock, regice, registeel] });
    expect(misty(attack(all, 0)).active!.damage).toBe(160);
  });

  it('Gyro Unit: the player\'s Basic Pokémon have no Retreat Cost', () => {
    const s = setup(small, target, { bench: [silvally], energy: [] });
    expect(act(s, 'ash', { type: 'RETREAT', slot: 0, energyUids: [] }).players.ash!.active!.card.defId).toBe('smp-SM91');
  });

  it('Weed Out: 3 Benched Pokémon kept, the others discarded', () => {
    const s = setup(hydreigon, target, { bench: [small, small, small, small, small] });
    const asked = use(s, 'active');
    for (const end of settles(asked)) expect(ash(end).bench.filter(Boolean)).toHaveLength(3);
  });

  it('Slice Off: put onto the Bench, a Special Energy may be discarded from one of the opponent\'s Pokémon', () => {
    const s = setup(target, target, { oppBench: [small] });
    misty(s).bench[0]!.energy = [card({ id: 'test-dce' }), card({ id: 'water' })];
    const asked = act(s, 'ash', { type: 'PLAY_BENCH', cardUid: hand(s, 'ash', kartana), slot: 0 });
    expect(asked.pendingChoice).toMatchObject({ kind: 'oppBenchPick', purpose: 'specialEnergy' });
    const after = act(asked, 'ash', { type: 'RESOLVE_CHOICE', target: 0 });
    expect(misty(after).bench[0]!.energy.map((e) => e.defId)).toEqual(['water']);
    settles(asked);
  });

  it('Empty Light: put onto the Bench, both Active Pokémon may be left Confused and Poisoned', () => {
    const s = setup(target, target);
    const asked = act(s, 'ash', { type: 'PLAY_BENCH', cardUid: hand(s, 'ash', nihilego), slot: 0 });
    const after = act(asked, 'ash', { type: 'RESOLVE_CHOICE', count: 0 });
    for (const side of [ash(after), misty(after)]) expect([side.active!.condition, (side.active!.poison ?? 0) > 0]).toEqual(['confused', true]);
    settles(asked);
  });

  it('Shell On: a Shelmet discarded, an Escavalier from the deck onto Karrablast', () => {
    const s = setup(target, target, { bench: [karrablast] });
    ash(s).hand = [card(shelmet)];
    ash(s).deck = [card(escavalier), card(small)];
    const asked = use(s, 0);
    for (const end of settles(asked)) expect(['Escavalier', 'Karrablast']).toContain(inPlayDef(LIB, ash(end).bench[0]!).name);
    expect(ash(act(asked, 'ash', { type: 'RESOLVE_CHOICE', cardUid: ash(asked).deck.find((c) => c.defId === 'sm4-69')!.uid })).bench[0]!.card.defId).toBe('sm4-69');
    expect(ash(asked).discard.some((c) => c.defId === 'sm4-8')).toBe(true);
  });

  it('Escape: it and its cards shuffled into the deck', () => {
    const s = setup(target, target, { bench: [starmie] });
    const deck = ash(s).deck.length;
    const after = use(s, 0);
    expect([ash(after).bench[0], ash(after).deck.length]).toEqual([null, deck + 1]);
  });
});

describe('Crimson Invasion Trainers and Energy', () => {
  it('Counter Energy: every type, 2 at a time, while behind on Prize cards and not on a Pokémon-GX or Pokémon-EX', () => {
    const s = setup(small, target, { energy: ['sm4-100'] });
    const attach = (state: GameState) => act(state, 'ash', { type: 'ATTACH_ENERGY', cardUid: hand(state, 'ash', { id: 'water' }), target: 'active' });
    const even = attach(s);
    expect(energyPool(ash(even).active!, even.cards).filter((t) => t !== 'water')).toEqual(['colorless']);
    misty(s).prizes = misty(s).prizes.slice(0, 3);
    const behind = attach(s);
    expect(energyPool(ash(behind).active!, behind.cards).filter((t) => t !== 'water')).toEqual(['any', 'any']);
    ash(s).active = poke(silvally, ['sm4-100']);
    const gx = attach(s);
    expect(energyPool(ash(gx).active!, gx.cards)).not.toContain('any');
  });

  it('Counter Catcher: only with more Prize cards left than the opponent', () => {
    const s = setup(target, target, { oppBench: [small] });
    expect(error(applyAction(s, 'ash', { type: 'PLAY_TRAINER', cardUid: hand(s, 'ash', counterCatcher), choices: { target: 0 } }))).toContain('more Prize cards');
    misty(s).prizes = misty(s).prizes.slice(0, 3);
    expect(misty(play(s, hand(s, 'ash', counterCatcher), { target: 0 })).active!.card.defId).toBe('test-small');
  });

  it('Dashing Pouch: the Energy discarded to retreat goes into the hand', () => {
    const s = setup(small, target, { bench: [target], energy: ['water'] });
    tool(ash(s).active!, dashingPouch);
    const uid = ash(s).active!.energy[0]!.uid;
    expect(ash(act(s, 'ash', { type: 'RETREAT', slot: 0, energyUids: [uid] })).hand.map((c) => c.uid)).toContain(uid);
  });

  it('Devoured Field: Darkness and Dragon Pokémon do 10 more to the opponent\'s Active Pokémon', () => {
    const s = setup(darkling, target, { energy: ['psychic'] });
    s.stadium = { card: card(devouredField), owner: 'misty' };
    expect(misty(attack(s, 0)).active!.damage).toBe(60);
  });

  it('Fighting Memory: the Silvally-GX it\'s attached to is a Fighting Pokémon', () => {
    const s = setup(silvally, target);
    tool(ash(s).active!, fightingMemory);
    expect(inPlayDef(s.cards, ash(s).active!).type).toBe('fighting');
    tool(misty(s).active!, fightingMemory);
    expect(inPlayDef(s.cards, misty(s).active!).type).toBe('colorless');
  });

  it('Gladion: a face-down Prize card into the hand, then Gladion shuffled into the Prize cards', () => {
    const s = setup(target, target);
    const uid = hand(s, 'ash', gladion);
    const asked = play(s, uid);
    for (const end of settles(asked)) {
      expect(ash(end).prizes.some((c) => c.uid === uid)).toBe(true);
      expect(ash(end).prizes).toHaveLength(ash(s).prizes.length);
    }
  });

  it('Lusamine: 2 Supporter or Stadium cards from the discard pile into the hand', () => {
    const s = setup(target, target);
    ash(s).discard = [card(gladion), card(sea), card(potion)];
    const asked = play(s, hand(s, 'ash', lusamine));
    for (const end of settles(asked)) expect(ash(end).hand.map((c) => c.defId).filter((d) => d.startsWith('sm4')).sort()).toEqual(['sm4-95', 'sm4-99']);
  });

  it('Peeking Red Card: the opponent may have to shuffle their hand into their deck and draw as many', () => {
    const s = setup(target, target);
    misty(s).hand = [card(potion), card({ id: 'water' })];
    const asked = play(s, hand(s, 'ash', redCard));
    expect(misty(act(asked, 'ash', { type: 'RESOLVE_CHOICE', count: 0 })).hand).toHaveLength(2);
    settles(asked);
  });

  it('Sea of Nothingness: Special Conditions stay when a Pokémon evolves', () => {
    const s = setup(target, target, { energy: [] });
    ash(s).active = poke(kakuna);
    ash(s).active!.playedTurn = 1;
    Object.assign(ash(s).active!, { condition: 'confused', poison: 10 });
    s.stadium = { card: card(sea), owner: 'ash' };
    const evolved = act(s, 'ash', { type: 'EVOLVE', cardUid: hand(s, 'ash', beedrill), target: 'active' });
    expect([ash(evolved).active!.condition, ash(evolved).active!.poison]).toEqual(['confused', 10]);
    s.stadium = null;
    const cleared = act(s, 'ash', { type: 'EVOLVE', cardUid: hand(s, 'ash', beedrill), target: 'active' });
    expect([ash(cleared).active!.condition, ash(cleared).active!.poison]).toEqual([null, 0]);
  });

  it('Sea of Nothingness: Special Conditions stay when a Pokémon devolves (Devolution Spray)', () => {
    const s = setup(target, target, { energy: [] });
    ash(s).active = { ...poke(escavalier), evolvedFrom: [card(karrablast)] };
    Object.assign(ash(s).active!, { condition: 'asleep', poison: 10 });
    s.stadium = { card: card(sea), owner: 'ash' };
    const devolved = play(s, hand(s, 'ash', { id: 'base1-72' }), { target: 'active', stage: 'stage1' });
    expect([ash(devolved).active!.card.defId, ash(devolved).active!.condition, ash(devolved).active!.poison]).toEqual(['sm4-7', 'asleep', 10]);
  });
});
