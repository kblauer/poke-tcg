import { describe, expect, it } from 'vitest';
import type { CardDef, PokemonCardDef } from '../cards.js';
import { applyAction, energyPool, type CardInstance, type GameState, type InPlayPokemon } from '../index.js';
import { attackOptions, bestAttack } from '../cpu/shared.js';
import { powerActive } from '../powers.js';
import { act, attack, C, duel, endTurn, F, flips, G, L, mon, P, settles, tryAttack, W } from './test-kit.js';

const D = 'darkness' as const;
const Y = 'fairy' as const;

// Lost Thunder (README: Generation 7, step 3): sm8's attacks, Abilities and Trainers. The cards are set up here, keyed as the
// effect tables have them (an SM promo id where sm8's card reprints it).
const ash = (s: GameState) => s.players.ash!;
const misty = (s: GameState) => s.players.misty!;

const LIB: Record<string, CardDef> = {};
const def = <T extends CardDef>(d: T) => ((LIB[d.id] = d), d);
const trainer = (id: string, name: string, extra: object = {}) => def({ id, kind: 'trainer', name, imageUrl: null, text: '', ...extra });
const power = (name: string) => ({ power: { name, text: '' } });

const spinarak = def(mon('sm8-9', 'Spinarak', G, 50, [['Spider Scram', [G], 0]]));
const ariados = def(mon('sm8-10', 'Ariados', G, 110, [['Trapping Thread', [C], 30]], { stage: 'stage1' }));
const skiploom = def(mon('sm8-13', 'Skiploom', G, 60, [['Tackle', [G], 30]], { stage: 'stage1', ...power('Floral Path to the Sky') }));
const jumpluff = def(mon('sm8-14', 'Jumpluff', G, 70, [['Lost March', [G], 20]], { stage: 'stage2', evolvesFrom: 'Skiploom' }));
const shuckleGX = def(mon('sm8-17', 'Shuckle-GX', G, 170, [['Triple Poison', [C], 0]], { pokemonGX: true, ...power('Protective Shell') }));
const celebi = def(mon('sm8-19', 'Celebi ◇', G, 90, [['Time Distortion', [C], 0]], { prismStar: true }));
const beautifly = def(mon('sm8-26', 'Beautifly', G, 130, [['Butterfly Edge', [G], 30]], { stage: 'stage2' }));
const dustox = def(mon('sm8-28', 'Dustox', G, 140, [], { stage: 'stage2', evolvesFrom: 'Cascoon', ...power('Hazardous Evolution') }));
const cascoon = def(mon('test-cascoon', 'Cascoon', G, 70, [], { stage: 'stage1' }));
const typhlosion = def(mon('sm8-42', 'Typhlosion', F, 160, [['Lost Flame', [F], 120]], { stage: 'stage2', ...power('Blazing Energy') }));
const blacephalon = def(mon('sm8-52', 'Blacephalon-GX', F, 180, [['Mind Blown', [F], 50], ['Burst-GX', [F], 0]], { pokemonGX: true, ultraBeast: true }));
const primarina = def(mon('sm8-67', 'Primarina', W, 150, [], { stage: 'stage2', ...power('Harmonics') }));
const unownHand = def(mon('sm8-91', 'Unown', P, 60, [['Hidden Power', [P], 10]], power('HAND')));
const wobbuffet = def(mon('sm8-93', 'Wobbuffet', P, 110, [], power('Shady Tail')));
const girafarig = def(mon('sm8-94', 'Girafarig', P, 90, [['Get Lost', [C], 0]]));
const shedinja = def(mon('sm8-95', 'Shedinja', P, 40, [], { stage: 'stage1', evolvesFrom: 'Nincada', ...power('Vessel of Life') }));
const nincada = def(mon('test-nincada', 'Nincada', G, 50, []));
const giratina = def(mon('smp-SM151', 'Giratina', P, 130, [['Shadow Impact', [P], 130]], power('Distortion Door')));
const sigilyph = def(mon('sm8-98', 'Sigilyph-GX', P, 170, [], { pokemonGX: true, ...power('Mirror Counter') }));
const pupitar = def(mon('sm8-116', 'Pupitar', 'fighting', 70, [], { stage: 'stage1', evolvesFrom: 'Larvitar', ...power('Hard Shell Evolution') }));
const larvitar = def(mon('test-larvitar', 'Larvitar', 'fighting', 60, []));
const tyranitar = def(mon('sm8-121', 'Tyranitar-GX', D, 250, [['Dusty Ruckus', [D], 130]], { stage: 'stage2', pokemonGX: true, ...power('Lost Out') }));
const genesect = def(mon('sm8-130', 'Genesect-GX', 'metal', 180, [], { pokemonGX: true, ...power('Double Drive') }));
const carbink = def(mon('sm8-143', 'Carbink', Y, 90, [['Wonder Ray', [C], 30]]));
const xerneas = def(mon('sm8-144', 'Xerneas ◇', Y, 160, [], { prismStar: true, ...power('Path of Life') }));
const meganium = def(mon('sm8-8', 'Meganium', G, 150, [], { stage: 'stage2', ...power('Quick-Ripening Herb') }));
const chikorita = def(mon('test-chikorita', 'Chikorita', G, 60, []));
const bigMeganium = def(mon('test-meganium', 'Meganium', G, 150, [], { stage: 'stage2', evolvesFrom: 'Bayleef', evolvesFromBasic: 'Chikorita' }));
const ditto = def(mon('sm8-154', 'Ditto ◇', C, 40, [], { prismStar: true, ...power('Almighty Evolution') }));
const lugia = def(mon('sm8-159', 'Lugia-GX', C, 190, [['Lost Purge-GX', [C], 0]], { pokemonGX: true }));
const trumbeak = def(mon('sm8-165', 'Trumbeak', C, 80, [], { stage: 'stage1', ...power('Mountain Pass') }));
const target = def(mon('test-target', 'Target', C, 200, [['Hit', [C], 50]]));
const small = def(mon('test-small', 'Small', C, 60, [['Hit', [C], 10]]));
const psychicSmall = def(mon('test-psy', 'Psy', P, 60, [['Hit', [C], 10]]));
const gxTarget = def(mon('test-gx', 'Big-GX', C, 250, [['Hit', [C], 20], ['Smash', [C], 200]], { pokemonGX: true }));
const grassGX = def(mon('test-grassgx', 'Leafy-GX', G, 250, [['Hit', [C], 100]], { pokemonGX: true }));
const fairy = def(mon('test-fairy', 'Fairy', Y, 120, [['Hit', [C], 10]]));
const beast = def(mon('test-beast', 'Beast', C, 200, [['Hit', [C], 50]], { ultraBeast: true }));
const ability = def(mon('sm8-33', 'Shaymin', G, 200, [['Hit', [C], 50]], power('Floral Heal')));
const zapper = def(mon('test-zapper', 'Zapper', L, 120, [['Zap', [L, C], 50]]));
def({ id: 'test-dce', kind: 'energy', name: 'Double Colorless Energy', imageUrl: null, energyType: C, amount: 2, basic: false });
def({ id: 'darkness', kind: 'energy', name: 'Darkness Energy', imageUrl: null, energyType: D, basic: true });
def({ id: 'fairy', kind: 'energy', name: 'Fairy Energy', imageUrl: null, energyType: Y, basic: true });
const choiceHelmet = trainer('sm8-169', 'Choice Helmet');
const counterGain = trainer('sm8-170', 'Counter Gain');
const customCatcher = trainer('sm8-171', 'Custom Catcher');
const electropower = trainer('sm8-172', 'Electropower');
const faba = trainer('sm8-173', 'Faba', { supporter: true });
const charmGrass = trainer('sm8-174', 'Fairy Charm Grass');
const heatFactory = trainer('sm8-178', 'Heat Factory ◇');
const kahili = trainer('sm8-179', 'Kahili', { supporter: true });
const lifeForest = trainer('sm8-180', 'Life Forest ◇');
const lusamine = trainer('sm8-182', 'Lusamine ◇', { supporter: true });
const mixedHerbs = trainer('sm8-184', 'Mixed Herbs');
const morty = trainer('sm8-186', 'Morty', { supporter: true });
const spellTag = trainer('sm8-190', 'Spell Tag');
const thunderMountain = trainer('sm8-191', 'Thunder Mountain ◇');
const fieldBlower = trainer('sm2-125', 'Field Blower');
const whitney = trainer('sm8-193', 'Whitney', { supporter: true });
const lifeHerb = trainer('sm7-136', 'Life Herb');
const guzma = trainer('sm3-115', 'Guzma', { supporter: true });
const skyPillar = trainer('sm7-144', 'Sky Pillar');
const diancie = def(mon('sm2-64', 'Diancie', 'fairy', 110, [], power('Daunting Pose')));
const ribombee = def(mon('sm8-146', 'Ribombee', 'fairy', 60, [], { stage: 'stage1', ...power('Mysterious Buzz') }));

let n = 0;
const card = (d: CardDef | { id: string }, extra: Partial<CardInstance> = {}): CardInstance => ({ uid: `${d.id}-${n++}`, defId: d.id, ...extra });
const poke = (d: PokemonCardDef, energy: string[] = []): InPlayPokemon => ({ card: card(d, d.prismStar ? { prismStar: true } : {}), evolvedFrom: [], damage: 0, energy: energy.map((e) => card({ id: e })), playedTurn: 0 });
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
const tool = (p: InPlayPokemon, d: CardDef) => (p.attached ??= []).push({ card: card(d), until: Number.MAX_SAFE_INTEGER, tool: true });

describe('Lost Thunder attacks', () => {
  it('Lost March: 20 for each Pokémon in the Lost Zone but ◇ Pokémon', () => {
    const s = setup(jumpluff, target, { energy: ['grass'] });
    ash(s).lostZone = [card(small), card(target), card(celebi, { prismStar: true }), card({ id: 'fire' })];
    expect(misty(attack(s, 0)).active!.damage).toBe(40);
  });

  it('Spider Scram: Paralyzed and Poisoned, then Spinarak and its cards in the Lost Zone', () => {
    const s = setup(spinarak, target, { energy: ['grass'], bench: [small] });
    const after = attack(s, 0);
    expect([misty(after).active!.condition, (misty(after).active!.poison ?? 0) > 0]).toEqual(['paralyzed', true]);
    expect(ash(after).lostZone!.map((c) => c.defId).sort()).toEqual(['grass', 'sm8-9']);
    expect(ash(after).active).toBeNull();
  });

  it("Trapping Thread: the opponent's own Item cards can't choose the Defending Pokémon during their next turn", () => {
    const s = setup(ariados, target);
    const after = attack(s, 0);
    expect([after.currentPlayer, misty(after).active!.effects?.trappingThread]).toEqual(['misty', s.turn + 1]);
    const uid = hand(after, 'misty', lifeHerb);
    expect(error(applyAction(after, 'misty', { type: 'PLAY_TRAINER', cardUid: uid, choices: { target: 'active' } }))).not.toBe('');
  });

  it('Time Distortion: Benched Pokémon devolved, the cards into the hand', () => {
    const s = setup(celebi, target, { bench: [shedinja] });
    ash(s).bench[0]!.evolvedFrom = [card(nincada)];
    const asked = attack(s, 0);
    expect(asked.pendingChoice).toMatchObject({ kind: 'devolveOwn', benchRepeat: true });
    for (const end of settles(asked)) expect(ash(end).bench[0]).not.toBeNull();
  });

  it('Butterfly Edge: Knocking Out the Defending Pokémon, every effect of attacks on it is prevented next turn', () => {
    const s = setup(beautifly, small, { energy: ['grass'] });
    misty(s).active!.damage = 30;
    misty(s).bench[0] = poke(target);
    expect(ash(attack(s, 0)).active!.effects?.preventAll).toBe(s.turn + 1);
    const alive = setup(beautifly, target, { energy: ['grass'] });
    expect(ash(attack(alive, 0)).active!.effects?.preventAll).toBeUndefined();
  });

  it('Lost Flame: 2 Energy (an amount) put in the Lost Zone, a Double Colorless Energy all of it', () => {
    const s = setup(typhlosion, target, { energy: ['fire'] });
    misty(s).active!.energy = [card({ id: 'test-dce' }), card({ id: 'water' })];
    const dce = attack(s, 0, { defenderEnergyUid: misty(s).active!.energy[0]!.uid });
    expect([misty(dce).active!.energy.map((e) => e.defId), misty(dce).lostZone!.map((c) => c.defId)]).toEqual([['water'], ['test-dce']]);
    const t = setup(typhlosion, target, { energy: ['fire'] });
    misty(t).active!.energy = [card({ id: 'water' }), card({ id: 'grass' }), card({ id: 'fire' })];
    const [w, g] = misty(t).active!.energy;
    const two = attack(t, 0, { defenderEnergyUid: w!.uid, oppEnergyUid: g!.uid });
    expect(misty(two).active!.energy.map((e) => e.defId)).toEqual(['fire']);
  });

  it('Mind Blown: Fire Energy from the player\'s Pokémon put in the Lost Zone, 50 for each card', () => {
    const s = setup(blacephalon, target, { energy: ['fire', 'fire', 'water'], bench: [small] });
    ash(s).bench[0]!.energy = [card({ id: 'fire' })];
    const uids = [ash(s).active!.energy[0]!.uid, ash(s).bench[0]!.energy[0]!.uid];
    const after = attack(s, 0, { energyUids: uids });
    expect([misty(after).active!.damage, ash(after).lostZone!.length, ash(after).bench[0]!.energy.length]).toEqual([100, 2, 0]);
  });

  it('Burst-GX: a Prize card discarded; an Energy card is attached instead', () => {
    const s = setup(blacephalon, target, { energy: ['fire'] });
    ash(s).prizes = [card({ id: 'water' }), card(small)];
    const asked = attack(s, 1, { amount: 0 });
    expect([ash(asked).prizes.length, asked.pendingChoice?.kind, ash(asked).gxUsed]).toEqual([1, 'attachCard', true]);
    for (const end of settles(asked)) expect(ash(end).active!.energy.length + ash(end).bench.reduce((k, p) => k + (p?.energy.length ?? 0), 0)).toBe(2);
    const other = attack(s, 1, { amount: 1 });
    expect(ash(other).discard.some((c) => c.defId === 'test-small')).toBe(true);
  });

  it("Get Lost: 2 cards from the opponent's discard pile put in the Lost Zone", () => {
    const s = setup(girafarig, target);
    misty(s).discard = [card(small), card(target), card({ id: 'water' })];
    const [a, b] = misty(s).discard;
    const after = attack(s, 0, { oppDiscardUid: a!.uid, discardUids: [b!.uid] });
    expect([misty(after).discard.length, misty(after).lostZone!.length]).toEqual([1, 2]);
  });

  it("Lost Purge-GX: the opponent's Active Pokémon and its cards in the Lost Zone; the CPUs use it against a Pokémon-GX", () => {
    const s = setup(lugia, gxTarget, { oppBench: [small] });
    misty(s).active!.energy = [card({ id: 'water' })];
    const after = attack(s, 0);
    expect([misty(after).active, misty(after).lostZone!.map((c) => c.defId).sort()]).toEqual([null, ['test-gx', 'water']]);
    expect(bestAttack(attackOptions(s, 'ash'))?.attackIndex).toBe(0);
  });

  it('Wonder Ray: no damage from a Pokémon with an Ability during the opponent\'s next turn', () => {
    const s = setup(carbink, ability);
    const next = attack(s, 0);
    misty(next).active!.energy = [card({ id: 'water' })];
    expect(ash(attack(next, 0, {}, 'misty')).active!.damage).toBe(0);
  });

  it('Lost Out: the Pokémon Tyranitar-GX Knocks Out go to the Lost Zone', () => {
    const s = setup(tyranitar, small, { energy: ['darkness'] });
    misty(s).bench[0] = poke(target);
    const after = attack(s, 0);
    expect(misty(after).lostZone?.some((c) => c.defId === 'test-small')).toBe(true);
    expect(misty(after).discard.some((c) => c.defId === 'test-small')).toBe(false);
  });
});

describe('Lost Thunder Abilities', () => {
  it('Protective Shell: no damage from an attacker with 2 or fewer Energy', () => {
    const s = setup(target, shuckleGX, { energy: ['psychic', 'psychic'] });
    expect(misty(attack(s, 0)).active!.damage).toBe(0);
    const three = setup(target, shuckleGX, { energy: ['psychic', 'psychic', 'psychic'] });
    expect(misty(attack(three, 0)).active!.damage).toBe(50);
  });

  it('Shady Tail: ◇ Pokémon can\'t attack and have no Abilities while Wobbuffet is on a Bench', () => {
    const s = setup(celebi, target, { oppBench: [wobbuffet] });
    expect(error(tryAttack(s, 0))).toContain('Shady Tail');
    const x = setup(target, target, { bench: [xerneas, wobbuffet] });
    expect(powerActive(ash(x).bench[0]!, x.cards, [ash(x), misty(x)])).toBe(false);
  });

  it('Blazing Energy: every Energy on the player\'s Pokémon is Fire this turn, those put into play later too', () => {
    const s = setup(target, target, { energy: ['water'], bench: [typhlosion] });
    const after = use(s, 0);
    expect(energyPool(ash(after).active!, after.cards)).toEqual(['fire']);
    const benched = act(after, 'ash', { type: 'PLAY_BENCH', cardUid: hand(after, 'ash', small), slot: 1 });
    const attached = act(benched, 'ash', { type: 'ATTACH_ENERGY', cardUid: hand(benched, 'ash', { id: 'grass' }), target: 1 });
    expect(energyPool(ash(attached).bench[1]!, attached.cards)).toEqual(['fire']);
  });

  it('Harmonics: a second Energy card from the hand to the same Pokémon', () => {
    const s = setup(target, target, { energy: [], bench: [primarina] });
    const one = act(s, 'ash', { type: 'ATTACH_ENERGY', cardUid: hand(s, 'ash', { id: 'water' }), target: 'active' });
    const two = act(one, 'ash', { type: 'ATTACH_ENERGY', cardUid: hand(one, 'ash', { id: 'water' }), target: 'active' });
    expect(ash(two).active!.energy).toHaveLength(2);
    expect(error(applyAction(two, 'ash', { type: 'ATTACH_ENERGY', cardUid: hand(two, 'ash', { id: 'water' }), target: 'active' }))).not.toBe('');
    expect(error(applyAction(one, 'ash', { type: 'ATTACH_ENERGY', cardUid: hand(one, 'ash', { id: 'water' }), target: 0 }))).not.toBe('');
  });

  it('Floral Path to the Sky: Jumpluff from the deck takes Skiploom\'s place, Skiploom in the Lost Zone', () => {
    const s = setup(skiploom, target, { energy: ['grass'] });
    ash(s).deck = [card(jumpluff), card(small)];
    // The one Jumpluff is taken at once (the same-card rule).
    const after = use(s, 'active');
    expect([ash(after).active!.card.defId, ash(after).active!.energy.length, ash(after).lostZone!.map((c) => c.defId).sort()]).toEqual(['sm8-14', 0, ['grass', 'sm8-13']]);
  });

  it('Hazardous Evolution and Hard Shell Evolution: "use it?" questions as they evolve', () => {
    const s = setup(target, target, { bench: [cascoon, larvitar] });
    const hazard = act(s, 'ash', { type: 'EVOLVE', cardUid: hand(s, 'ash', dustox), target: 0 });
    expect(hazard.pendingChoice).toMatchObject({ kind: 'mayUse', power: 'hazardousEvolution' });
    const yes = act(hazard, 'ash', { type: 'RESOLVE_CHOICE', count: 0 });
    expect([misty(yes).active!.condition, misty(yes).active!.poison]).toEqual(['paralyzed', 30]);
    settles(hazard);
    const shell = act(s, 'ash', { type: 'EVOLVE', cardUid: hand(s, 'ash', pupitar), target: 1 });
    const guarded = act(shell, 'ash', { type: 'RESOLVE_CHOICE', count: 0 });
    expect(ash(guarded).bench[1]!.effects?.damageProof).toBe(s.turn + 1);
    settles(shell);
  });

  it('Vessel of Life: Shedinja attached as a Pokémon Tool; its Pokémon Knocked Out gives 1 fewer Prize card', () => {
    const s = setup(gxTarget, target, { bench: [shedinja] });
    ash(s).bench[0]!.evolvedFrom = [card(nincada)];
    const after = use(s, 0, { to: 'active' });
    expect([ash(after).bench[0], ash(after).active!.attached?.[0]?.card.defId, ash(after).discard.map((c) => c.defId)]).toEqual([null, 'sm8-95', ['test-nincada']]);
    const ko = endTurn(after, 'ash');
    misty(ko).active!.energy = [card({ id: 'water' })];
    ash(ko).active!.damage = 240;
    ash(ko).bench[1] = poke(small);
    const prizes = misty(ko).prizes.length;
    const done = attack(ko, 0, {}, 'misty');
    expect(prizes - misty(done).prizes.length).toBe(1);
  });

  it('Double Drive: 2 Pokémon Tools', () => {
    const s = setup(genesect, target);
    // Set by refreshHideout once anything has been done with Genesect-GX in play.
    ash(s).active!.doubleDrive = true;
    tool(ash(s).active!, choiceHelmet);
    const second = play(s, hand(s, 'ash', counterGain), { target: 'active' });
    expect(ash(second).active!.attached!.filter((a) => a.tool)).toHaveLength(2);
  });

  it('Mirror Counter: as many damage counters on the attacking Pokémon-GX as the damage done', () => {
    const s = setup(gxTarget, sigilyph, { energy: ['psychic'] });
    expect(ash(attack(s, 0)).active!.damage).toBe(20);
  });

  it('Path of Life: moving to the Active Spot on its turn, Energy from the Bench may move to it', () => {
    const s = setup(target, target, { energy: ['psychic'], bench: [xerneas, small] });
    ash(s).bench[1]!.energy = [card({ id: 'fairy' })];
    // The Active Pokémon as the engine last saw it (newActives).
    ash(s).lastActive = ash(s).active!.card.uid;
    const asked = act(s, 'ash', { type: 'RETREAT', slot: 0, energyUids: [ash(s).active!.energy[0]!.uid] });
    expect(asked.pendingChoice).toMatchObject({ kind: 'moveAttached', target: 'active', anyEnergy: true });
    settles(asked);
  });

  it('Quick-Ripening Herb and Almighty Evolution', () => {
    const s = setup(target, target, { bench: [meganium, chikorita] });
    ash(s).bench[1]!.playedTurn = s.turn;
    const uid = hand(s, 'ash', bigMeganium);
    const herb = use(s, 0, { cardUid: uid, to: 1 });
    expect(ash(herb).bench[1]!.card.defId).toBe('test-meganium');
    const d = setup(target, target, { bench: [ditto] });
    const evolved = use(d, 0, { cardUid: hand(d, 'ash', ariados) });
    expect(ash(evolved).bench[0]!.card.defId).toBe('sm8-10');
    d.turn = 2;
    expect(error(applyAction(d, 'ash', { type: 'USE_POWER', source: 0, choices: { cardUid: hand(d, 'ash', ariados) } }))).toContain('first turn');
  });

  it('Distortion Door: from the discard pile onto the Bench, a damage counter on 2 different Benched Pokémon', () => {
    const s = setup(target, target, { oppBench: [small, small, small] });
    const uid = card(giratina);
    ash(s).discard = [uid];
    const asked = act(s, 'ash', { type: 'USE_CARD_POWER', cardUid: uid.uid });
    expect(ash(asked).bench[0]!.card.defId).toBe('smp-SM151');
    for (const end of settles(asked)) expect(misty(end).bench.every((p) => !p || p.damage <= 10)).toBe(true);
  });

  it('Mountain Pass: Trumbeak to the Lost Zone; a Supporter on top of the opponent\'s deck may follow it', () => {
    const s = setup(target, target);
    misty(s).deck.unshift(card(kahili));
    const asked = act(s, 'ash', { type: 'USE_CARD_POWER', cardUid: hand(s, 'ash', trumbeak) });
    expect(ash(asked).lostZone!.map((c) => c.defId)).toEqual(['sm8-165']);
    for (const end of settles(asked)) expect(misty(end).deck.length).toBeGreaterThanOrEqual(misty(s).deck.length - 1);
  });

  it('Unown HAND: 35 cards in the hand win the game', () => {
    const s = setup(unownHand, target);
    expect(error(applyAction(s, 'ash', { type: 'USE_POWER', source: 'active', choices: {} }))).toContain('35');
    for (let i = 0; i < 35; i++) hand(s, 'ash', { id: 'water' });
    const won = use(s, 'active');
    expect(won.winner).toBe('ash');
  });
});

describe('Lost Thunder Trainers', () => {
  it('Choice Helmet: 30 less from a Pokémon-GX', () => {
    const s = setup(gxTarget, target, { energy: ['psychic'] });
    tool(misty(s).active!, choiceHelmet);
    expect(misty(attack(s, 1)).active!.damage).toBe(170);
  });

  it('Counter Gain and Thunder Mountain ◇: attacks cost less', () => {
    const s = setup(zapper, target, { energy: ['lightning'] });
    expect(error(tryAttack(s, 0))).not.toBe('');
    tool(ash(s).active!, counterGain);
    ash(s).prizes.push(card(small));
    expect(error(tryAttack(s, 0))).toBe('');
    const t = setup(zapper, target, { energy: ['psychic'] });
    t.stadium = { card: card(thunderMountain), owner: 'misty' };
    expect(error(tryAttack(t, 0))).toBe('');
  });

  it('Electropower: 30 more from a Lightning Pokémon this turn, for each', () => {
    const s = setup(zapper, target, { energy: ['lightning', 'lightning'] });
    const one = play(s, hand(s, 'ash', electropower));
    const two = play(one, hand(one, 'ash', electropower));
    expect(misty(attack(two, 0)).active!.damage).toBe(110);
  });

  it('Fairy Charm Grass: no damage to a Fairy Pokémon from a Grass Pokémon-GX', () => {
    const s = setup(grassGX, fairy, { energy: ['grass'] });
    tool(misty(s).active!, charmGrass);
    expect(misty(attack(s, 0)).active!.damage).toBe(0);
  });

  it('Lusamine ◇: no damage to the Ultra Beasts during the opponent\'s next turn', () => {
    const s = setup(beast, target, { energy: ['psychic'] });
    misty(s).prizes = misty(s).prizes.slice(0, 3);
    const after = endTurn(play(s, hand(s, 'ash', lusamine)), 'ash');
    misty(after).active!.energy = [card({ id: 'water' })];
    expect(ash(attack(after, 0, {}, 'misty')).active!.damage).toBe(0);
    misty(s).prizes.push(card(small));
    expect(error(applyAction(s, 'ash', { type: 'PLAY_TRAINER', cardUid: hand(s, 'ash', lusamine), choices: {} }))).toContain('3 Prize');
  });

  it('Heat Factory ◇: a Fire Energy card discarded for 3 cards; Field Blower and Faba leave it in play', () => {
    const s = setup(target, target);
    s.stadium = { card: card(heatFactory), owner: 'ash' };
    hand(s, 'ash', { id: 'fire' });
    const before = ash(s).hand.length;
    // The one Fire Energy card is discarded at once (the same-card rule), then 3 cards drawn.
    const used = act(s, 'ash', { type: 'USE_STADIUM' });
    expect([ash(used).discard.some((c) => c.defId === 'fire'), ash(used).hand.length]).toEqual([true, before + 2]);
    expect(play(s, hand(s, 'ash', fieldBlower), { discardUids: [s.stadium!.card.uid] }).stadium?.card.defId).toBe('sm8-178');
    tool(misty(s).active!, choiceHelmet);
    const fabaUid = hand(s, 'ash', faba);
    const after = play(s, fabaUid, { discardUids: [misty(s).active!.attached![0]!.card.uid] });
    expect([after.stadium?.card.defId, misty(after).lostZone!.map((c) => c.defId)]).toEqual(['sm8-178', ['sm8-169']]);
  });

  it('Life Forest ◇: 60 healed and the Special Conditions removed from a Grass Pokémon', () => {
    const s = setup(spinarak, target);
    s.stadium = { card: card(lifeForest), owner: 'misty' };
    Object.assign(ash(s).active!, { damage: 40, condition: 'asleep' });
    const asked = act(s, 'ash', { type: 'USE_STADIUM' });
    const after = act(asked, 'ash', { type: 'RESOLVE_CHOICE', target: 'active' });
    expect([ash(after).active!.damage, ash(after).active!.condition ?? null]).toEqual([0, null]);
    settles(asked);
  });

  it('Kahili: heads, it goes back into the hand', () => {
    const s = setup(target, target);
    const uid = hand(s, 'ash', kahili);
    expect(ash(play(flips(s, true), uid)).hand.some((c) => c.uid === uid)).toBe(true);
    const tails = play(flips(s, false), uid);
    expect([ash(tails).hand.some((c) => c.uid === uid), ash(tails).discard.some((c) => c.uid === uid)]).toEqual([false, true]);
  });

  it('Custom Catcher and Mixed Herbs: played as 2', () => {
    const s = setup(target, target, { oppBench: [small] });
    const uid = hand(s, 'ash', customCatcher);
    hand(s, 'ash', customCatcher);
    const gust = play(s, uid, { pick: 1, oppTarget: 0 });
    expect([misty(gust).active!.card.defId, ash(gust).discard.filter((c) => c.defId === 'sm8-171').length]).toEqual(['test-small', 2]);
    const h = setup(target, target);
    Object.assign(ash(h).active!, { damage: 100, condition: 'confused' });
    const herb = hand(h, 'ash', mixedHerbs);
    hand(h, 'ash', mixedHerbs);
    const healed = play(h, herb, { pick: 1 });
    expect([ash(healed).active!.damage, ash(healed).active!.condition ?? null]).toEqual([10, null]);
  });

  it('Morty: only after a Psychic Pokémon was Knocked Out on the opponent\'s last turn', () => {
    const s = setup(target, target);
    misty(s).hand = [card(small), card(target), card({ id: 'water' })];
    expect(error(applyAction(s, 'ash', { type: 'PLAY_TRAINER', cardUid: hand(s, 'ash', morty), choices: {} }))).toContain('Psychic');
    ash(s).knockedOutTypes = { turn: s.turn - 1, types: ['psychic'] };
    for (const end of settles(play(s, hand(s, 'ash', morty)))) expect(misty(end).hand).toHaveLength(1);
  });

  it('Spell Tag: its Psychic Pokémon Knocked Out by an attack, 4 damage counters for its player to place', () => {
    const s = setup(target, psychicSmall, { energy: ['psychic'], bench: [small] });
    tool(misty(s).active!, spellTag);
    misty(s).active!.damage = 10;
    misty(s).bench[0] = poke(target);
    const after = attack(s, 0);
    const asked = after.pendingChoice ?? after.queuedChoices?.[0];
    expect(asked).toMatchObject({ kind: 'placeCounters', count: 4, player: 'misty' });
    // The user's (2026-12-15): Spell Tag is neither the opponent's attack nor an Ability, so neither the attacking player's
    // Daunting Pose nor Sky Pillar keeps its counters off their Bench.
    expect(asked?.attackBy).toBeUndefined();
    const guarded = setup(target, psychicSmall, { energy: ['psychic'], bench: [diancie] });
    guarded.stadium = { card: card(skyPillar), owner: 'ash' };
    tool(misty(guarded).active!, spellTag);
    misty(guarded).active!.damage = 10;
    misty(guarded).bench[0] = poke(target);
    let t = attack(guarded, 0);
    expect(t.pendingChoice).toMatchObject({ kind: 'placeCounters', player: 'misty' });
    for (let i = 0; i < 4; i++) t = act(t, 'misty', { type: 'RESOLVE_CHOICE', target: 0 });
    expect(ash(t).bench[0]!.damage).toBe(40);
  });

  it("Trapping Thread and Mysterious Buzz: every effect of the card on the guarded Pokémon is undone (the user's)", () => {
    // Misty's Active Pokémon is under Trapping Thread: her Guzma switches Ash's Pokémon, but not her own Active Pokémon.
    const s = setup(ariados, target, { energy: ['psychic'], bench: [small] });
    misty(s).bench[0] = poke(small);
    const trapped = attack(s, 0);
    const played = play(trapped, hand(trapped, 'misty', guzma), { oppTarget: 0, target: 0 }, 'misty');
    expect([ash(played).active!.card.defId, misty(played).active!.card.defId]).toEqual(['test-small', 'test-target']);
    // Ash's Guzma can't move Misty's Active Fairy Pokémon while her Ribombee is on her Bench.
    const b = setup(target, fairy, { oppBench: [ribombee, small] });
    const buzzed = play(b, hand(b, 'ash', guzma), { oppTarget: 1 });
    expect([misty(buzzed).active!.card.defId, misty(buzzed).bench[1]!.card.defId]).toEqual(['test-fairy', 'test-small']);
  });

  it('Whitney: a card, then 2 more for each other Whitney in the discard pile', () => {
    const s = setup(target, target);
    ash(s).discard = [card(whitney), card(whitney)];
    const before = ash(s).hand.length;
    expect(ash(play(s, hand(s, 'ash', whitney))).hand.length).toBe(before + 5);
  });
});

void C;
