import { describe, expect, it } from 'vitest';
import type { CardDef, EnergyType, PokemonCardDef } from '../cards.js';
import { applyAction, retreatCost, type GameState, type InPlayPokemon, type PlayerState } from '../index.js';
import { baseUid } from '../status.js';
import { act, attack, C, duel, F, G, L, mon, settles, tryAttack, W } from './test-kit.js';

// Roaring Skies (README: Generation 6): its attacks (its own and the XY wording it's the first to use), Abilities, Trainers and
// Special Energy. The cards are set up here (not in test-kit's BY_NAME): `setup` puts them into a duel's library.
const N: EnergyType = 'dragon';
const P: EnergyType = 'psychic';
const Y: EnergyType = 'fairy';
const ash = (s: GameState) => s.players.ash!;
const misty = (s: GameState) => s.players.misty!;

const LIB: Record<string, CardDef> = {};
const def = <T extends CardDef>(d: T) => ((LIB[d.id] = d), d);
const trainer = (id: string, name: string, extra: object = {}) => def({ id, kind: 'trainer', name, imageUrl: null, text: '', ...extra });
const power = (name: string) => ({ power: { name, text: '' } });

const exeggutor = def(mon('xy6-2', 'Exeggutor', G, 120, [['Shake It Off', [C], 0]], { stage: 'stage1' }));
const beautifly = def(mon('xy6-5', 'Beautifly', G, 130, [], { stage: 'stage2', ...power('Miraculous Scales') }));
const ninjask = def(mon('xy6-10', 'Ninjask', G, 70, [['Afterimage Assault', [C], 30]], { stage: 'stage1', ...power('Wing Buzz') }));
const shedinja = def(mon('xy6-11', 'Shedinja', G, 30, [['Cursed Rain', [C], 0]], { stage: 'stage1' }));
const electrode = def(mon('xy6-22', 'Electrode', L, 90, [['Energy Bomb', [C], 70]], { stage: 'stage1' }));
const shuppet = def(mon('xy6-30', 'Shuppet', P, 60, [['Bleh', [C], 0]]));
const banette = def(mon('xy6-31', 'Banette', P, 80, [], { stage: 'stage1', ...power('Tool Concealment') }));
const jammer = def(mon('xy6-32', 'Banette', P, 90, [['Evolution Jammer', [C], 20]], { stage: 'stage1' }));
const deoxys = def(mon('xy6-33', 'Deoxys', P, 110, [['Close Encounter', [C], 0], ['Overdrive Smash', [C], 30]]));
const gallade = def(mon('xy6-34', 'Gallade-EX', P, 170, [['Piercing Prizes', [C], 50]], { pokemonEX: true }));
const jirachi = def(mon('xy6-42', 'Jirachi', 'metal', 70, [['Diminutive Desire', [C], 0]]));
const klefki = def(mon('xy6-48', 'Klefki', Y, 60, [['Look for Keys', [C], 0]]));
const dragonair = def(mon('test-dragonair', 'Dragonair', N, 90, [], { stage: 'stage1' }));
const dragonite = def(mon('xy6-51', 'Dragonite', N, 150, [], { stage: 'stage2', evolvesFrom: 'Dragonair', ...power('Max Wind') }));
const altaria = def(mon('xy6-53', 'Altaria', N, 80, [['Song of Echoes', [C], 0]], { stage: 'stage1' }));
const shelgon = def(mon('xy6-56', 'Shelgon', N, 80, [], { stage: 'stage1', ...power('Exoskeleton') }));
const salamence = def(mon('xy6-57', 'Salamence', N, 160, [['Power Howl', [C], 20]], { stage: 'stage2' }));
const latios = def(mon('xyp-XY72', 'Latios-EX', N, 170, [['Fast Raid', [C], 40]], { pokemonEX: true }));
const hydreigon = def(mon('xy6-62', 'Hydreigon-EX', N, 180, [], { pokemonEX: true, retreatCost: 3, ...power('Dragon Road') }));
const reshiram = def(mon('xy6-63', 'Reshiram', N, 130, [], power('Turboblaze')));
const clearHum = def(mon('xy6-74', 'Altaria', C, 90, [], { stage: 'stage1', ...power('Clear Humming') }));
const shaymin = def(mon('xy6-77', 'Shaymin-EX', C, 110, [], { pokemonEX: true, ...power('Set Up') }));
const pidove = def(mon('xy6-78', 'Pidove', C, 60, [['Homing Pidove', [C], 0]]));
const unfezant = def(mon('xy6-80', 'Unfezant', C, 130, [['Strong Winds', [C], 0]], { stage: 'stage2' }));
const plain = def(mon('test-plain', 'Plain', C, 300, [['Plain Hit', [C], 50]]));
const weakPlain = def(mon('test-weak-plain', 'Pidgey', C, 300, [['Plain Hit', [C], 50]], { weakness: { type: L, multiplier: 2 } }));
const exHitter = def(mon('test-ex', 'Hitter-EX', C, 180, [['Big Hit', [C], 50]], { pokemonEX: true }));
const target = def(mon('test-target', 'Target', W, 200, [], { weakness: { type: P, multiplier: 2 } }));
const greninja = def(mon('xyp-XY20', 'Greninja-EX', W, 170, [['Sharpshooting', [C], 0]], { pokemonEX: true }));
const waterWeak = def(mon('test-water-weak', 'Charmander', F, 300, [], { weakness: { type: W, multiplier: 2 } }));
const basicMon = def(mon('test-basic', 'Oldmon', C, 60, []));
const evolvesMon = def(mon('test-evo', 'Newmon', C, 100, [], { stage: 'stage1', evolvesFrom: 'Oldmon' }));
def({ id: 'test-special', kind: 'energy', name: 'Double Colorless Energy', imageUrl: null, energyType: C, amount: 2, basic: false });
const dde = def({ id: 'xy6-97', kind: 'energy', name: 'Double Dragon Energy', imageUrl: null, energyType: C, anyType: true, amount: 2, basic: false });
const roughSeas = trainer('xy5-137', 'Rough Seas');
const muscleBand = trainer('xy1-121', 'Muscle Band');
const healingScarf = trainer('xy6-84', 'Healing Scarf');
const rayquazaLink = trainer('xy6-87', 'Rayquaza Spirit Link');
const megaTurbo = trainer('xy6-86', 'Mega Turbo');
const skyField = trainer('xy6-89', 'Sky Field');
const steven = trainer('xy6-90', 'Steven');
const mail = trainer('xy6-92', "Trainers' Mail");
const wally = trainer('xy6-94', 'Wally');
const wideLens = trainer('xy6-95', 'Wide Lens');
const item = trainer('test-item', 'Potion');
const supporter = trainer('xy6-96', 'Winona');
const rayquaza = def(mon('xy6-75', 'Rayquaza-EX', C, 170, [], { pokemonEX: true }));
const mRayquaza = def(mon('xy6-76', 'M Rayquaza-EX', C, 220, [], { stage: 'mega', evolvesFrom: 'Rayquaza-EX', pokemonEX: true }));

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
const play = (s: GameState, cardUid: string, choices = {}) => act(s, 'ash', { type: 'PLAY_TRAINER', cardUid, choices });
const use = (s: GameState, source: 'active' | number, choices = {}) => act(s, 'ash', { type: 'USE_POWER', source, choices });
const answer = (s: GameState, a: object, player = 'ash') => act(s, player, { type: 'RESOLVE_CHOICE', ...a });

describe('XY wordings (XY_TEMPLATES)', () => {
  it('Afterimage Assault: up to 2 cards of its own name from the deck onto the Bench', () => {
    const s = setup(ninjask, plain, { energy: ['grass'] });
    ash(s).deck.unshift(card(ninjask), card(ninjask));
    // The two are the same card: both are taken with no question (the same-card rule).
    const after = attack(s, 0);
    expect(ash(after).bench.filter((p) => p?.card.defId === 'xy6-10').length).toBe(2);
  });
});

describe('attacks', () => {
  it('Fast Raid and Close Encounter can be used on turn 1; other attacks can not', () => {
    const s = Object.assign(setup(latios, plain, { energy: ['psychic'] }), { turn: 1 });
    expect(misty(attack(s, 0)).active!.damage).toBe(40);
    const d = Object.assign(setup(deoxys, plain, { energy: ['psychic'] }), { turn: 1 });
    expect(ash(attack(d, 0)).hand.length).toBe(ash(d).hand.length + 2);
    expect(tryAttack(d, 1).ok).toBe(false);
  });

  it('Shake It Off counts the opponent\'s Colorless Pokémon; Piercing Prizes the player\'s Prize cards; Power Howl the opponent\'s hand', () => {
    expect(misty(attack(setup(exeggutor, plain, { energy: ['grass'], oppBench: [plain, target] }), 0)).active!.damage).toBe(40);
    const g = setup(gallade, plain, { energy: ['psychic'] });
    expect(misty(attack(g, 0)).active!.damage).toBe(50 + 20 * ash(g).prizes.length);
    const h = setup(salamence, plain, { energy: ['water'] });
    misty(h).hand = [card(item), card(item), card(item)];
    expect(misty(attack(h, 0)).active!.damage).toBe(60);
  });

  it('Cursed Rain: a damage counter on each of the opponent\'s Pokémon, then a switch', () => {
    const after = attack(setup(shedinja, plain, { energy: ['grass'], bench: [plain], oppBench: [plain] }), 0, { ownBenchSlot: 0 });
    expect([misty(after).active!.damage, misty(after).bench[0]!.damage, ash(after).active!.card.defId]).toEqual([10, 10, 'test-plain']);
  });

  it('Energy Bomb: every Energy card on it to the Benched Pokémon', () => {
    const s = setup(electrode, plain, { energy: ['lightning', 'lightning'], bench: [plain] });
    let after = attack(s, 0, { boost: true });
    expect(misty(after).active!.damage).toBe(70);
    after = answer(answer(after, { target: 0 }), { target: 0 });
    expect([ash(after).active!.energy.length, ash(after).bench[0]!.energy.length]).toEqual([0, 2]);
  });

  it('Bleh: a Special Energy card off one of the opponent\'s Pokémon', () => {
    const s = setup(shuppet, plain, { energy: ['psychic'], oppBench: [plain] });
    const dce = card({ id: 'test-special' });
    misty(s).bench[0]!.energy = [card({ id: 'water' }), dce];
    const after = attack(s, 0, { oppTarget: 0, oppEnergyUid: dce.uid });
    expect([misty(after).bench[0]!.energy.map((e) => e.defId), misty(after).discard.map((c) => c.defId)]).toEqual([['water'], ['test-special']]);
  });

  it('Evolution Jammer: the opponent can\'t evolve from the hand during their next turn', () => {
    const s = setup(jammer, basicMon, { energy: ['psychic'] });
    const after = attack(s, 0);
    const evo = card(evolvesMon);
    misty(after).hand.push(evo);
    misty(after).active!.playedTurn = 0;
    expect(applyAction(after, 'misty', { type: 'EVOLVE', cardUid: evo.uid, target: 'active' })).toMatchObject({ ok: false });
  });

  it('Diminutive Desire: 1 of the top 7 cards into the hand; Look for Keys: the first Item card', () => {
    const s = setup(jirachi, plain, { energy: ['psychic'] });
    ash(s).deck.unshift(card(item));
    const after = attack(s, 0);
    expect(after.pendingChoice).toMatchObject({ kind: 'pickFromTop', take: 1, shuffleRest: true });
    expect(after.pendingChoice && 'looked' in after.pendingChoice && after.pendingChoice.looked?.length).toBe(7);
    const k = setup(klefki, plain, { energy: ['psychic'] });
    ash(k).deck.splice(3, 0, card(item));
    const keys = attack(k, 0);
    expect([ash(keys).hand.some((c) => c.defId === 'test-item'), ash(keys).deck.length]).toEqual([true, ash(k).deck.length - 1]);
  });

  it('Song of Echoes: the hand shuffled in, as many cards drawn as there are Benched Pokémon', () => {
    const s = setup(altaria, plain, { energy: ['water'], bench: [plain], oppBench: [plain, plain] });
    ash(s).hand = [card(item)];
    expect(ash(attack(s, 0)).hand.length).toBe(3);
  });

  it('Homing Pidove: the top card shown, then the deck may be shuffled', () => {
    let after = attack(setup(pidove, plain, { energy: ['water'] }), 0);
    expect(after.pendingChoice).toMatchObject({ kind: 'lookOppDeck', own: true, mayShuffle: 'look' });
    after = answer(after, {});
    expect(after.pendingChoice).toMatchObject({ mayShuffle: 'ask' });
    expect(settles(after).length).toBeGreaterThan(0);
  });

  it('Strong Winds: every card attached to each player\'s Pokémon shuffled into its owner\'s deck', () => {
    const s = setup(unfezant, plain, { energy: ['water', 'water'], oppBench: [plain] });
    tool(misty(s).bench[0]!, muscleBand);
    misty(s).active!.energy = [card({ id: 'water' })];
    const after = attack(s, 0);
    expect([ash(after).active!.energy.length, misty(after).active!.energy.length, misty(after).bench[0]!.attached?.length]).toEqual([0, 0, 0]);
    // Misty's turn has begun: she drew a card.
    expect([ash(after).deck.length - ash(s).deck.length, misty(after).deck.length - misty(s).deck.length]).toEqual([2, 1]);
  });
});

describe('Abilities', () => {
  it('Miraculous Scales: no damage from the opponent\'s Pokémon-EX', () => {
    const s = setup(exHitter, beautifly, { energy: ['water'] });
    expect(misty(attack(s, 0)).active!.damage).toBe(0);
    expect(misty(attack(setup(plain, beautifly, { energy: ['water'] }), 0)).active!.damage).toBe(50);
  });

  it('Wing Buzz: a card from the hand discarded, then the top card of the opponent\'s deck', () => {
    const s = setup(ninjask, plain);
    const uid = hand(ash(s), item);
    const after = use(s, 'active', { cardUid: uid });
    expect([ash(after).discard.map((c) => c.defId), misty(after).discard.length, misty(after).deck.length]).toEqual([['test-item'], 1, misty(s).deck.length - 1]);
  });

  it('Tool Concealment: Pokémon Tools have no effect, but stay attached', () => {
    // Its flag is set once an action is done (refreshHideout): an Energy attached first.
    const start = setup(plain, target, { bench: [banette] });
    const s = act(start, 'ash', { type: 'ATTACH_ENERGY', cardUid: hand(ash(start), { id: 'water' }), target: 'active' });
    tool(ash(s).active!, muscleBand);
    expect(misty(attack(setup(plain, target, { energy: ['water'] }), 0)).active!.damage).toBe(50);
    const after = attack(s, 0);
    expect([misty(after).active!.damage, ash(after).active!.attached?.length]).toEqual([50, 1]);
    const banded = setup(plain, target, { energy: ['water'] });
    tool(ash(banded).active!, muscleBand);
    expect(misty(attack(banded, 0)).active!.damage).toBe(70);
  });

  it('Tool Concealment: a Spirit Link does nothing (Mega Evolving ends the turn)', () => {
    const start = setup(rayquaza, plain, { oppBench: [banette] });
    const s = act(start, 'ash', { type: 'ATTACH_ENERGY', cardUid: hand(ash(start), { id: 'water' }), target: 'active' });
    tool(ash(s).active!, rayquazaLink);
    const after = act(s, 'ash', { type: 'EVOLVE', cardUid: hand(ash(s), mRayquaza), target: 'active' });
    expect(after.currentPlayer).toBe('misty');
  });

  it('Max Wind: played to evolve, all damage may be healed from one of the player\'s Pokémon; Set Up draws until 6', () => {
    const s = setup(dragonair, plain, { bench: [plain] });
    ash(s).bench[0]!.damage = 120;
    let after = act(s, 'ash', { type: 'EVOLVE', cardUid: hand(ash(s), dragonite), target: 'active' });
    expect(after.pendingChoice).toMatchObject({ kind: 'mayUse', power: 'maxWind' });
    expect(settles(after).length).toBeGreaterThan(0);
    after = answer(after, { count: 0 });
    expect(after.pendingChoice).toMatchObject({ kind: 'removeDamage', all: true });
    expect(ash(answer(after, { target: 0 })).bench[0]!.damage).toBe(0);
    const sh = setup(plain, plain);
    ash(sh).hand = [];
    let set = act(sh, 'ash', { type: 'PLAY_BENCH', cardUid: hand(ash(sh), shaymin), slot: 0 });
    expect(set.pendingChoice).toMatchObject({ kind: 'mayUse', power: 'setUpSix' });
    set = answer(set, { count: 0 });
    expect(ash(set).hand.length).toBe(6);
  });

  it('Exoskeleton: 10 less damage; Clear Humming: no Weakness for Colorless Pokémon', () => {
    expect(misty(attack(setup(plain, shelgon, { energy: ['water'] }), 0)).active!.damage).toBe(40);
    const weak = setup(plain, weakPlain, { energy: ['water'] });
    ash(weak).active = poke(electrode, ['lightning']);
    expect(misty(attack(weak, 0)).active!.damage).toBe(140);
    misty(weak).bench[0] = poke(clearHum);
    expect(misty(attack(weak, 0)).active!.damage).toBe(70);
  });

  it('Dragon Road: with a Stadium in play, the player\'s Dragon Pokémon retreat for 2 less', () => {
    const s = setup(hydreigon, plain);
    const sides = [ash(s), misty(s)];
    expect(retreatCost(ash(s).active!, s.cards, sides, null)).toBe(3);
    expect(retreatCost(ash(s).active!, s.cards, sides, card(skyField))).toBe(1);
  });

  it('Turboblaze: a Fire Energy card from the hand onto a Dragon Pokémon', () => {
    const s = setup(reshiram, plain, { bench: [plain, altaria] });
    const uid = hand(ash(s), { id: 'fire' });
    expect(applyAction(s, 'ash', { type: 'USE_POWER', source: 'active', choices: { cardUid: uid, to: 0 } }).ok).toBe(false);
    expect(ash(use(s, 'active', { cardUid: uid, to: 1 })).bench[1]!.energy.map((e) => e.defId)).toEqual(['fire']);
  });
});

describe('Trainers and Special Energy', () => {
  it('Healing Scarf: an Energy card attached from the hand heals 20', () => {
    const s = setup(plain, plain);
    ash(s).active!.damage = 50;
    tool(ash(s).active!, healingScarf);
    const after = act(s, 'ash', { type: 'ATTACH_ENERGY', cardUid: hand(ash(s), { id: 'water' }), target: 'active' });
    expect(ash(after).active!.damage).toBe(30);
  });

  it('Mega Turbo: a basic Energy card from the discard pile onto a Mega Evolution Pokémon', () => {
    const s = setup(plain, plain, { bench: [mRayquaza] });
    const e = card({ id: 'water' });
    ash(s).discard = [e];
    const after = play(s, hand(ash(s), megaTurbo), { discardUids: [e.uid], target: 0 });
    expect(ash(after).bench[0]!.energy.map((x) => x.defId)).toEqual(['water']);
    const none = setup(plain, plain);
    ash(none).discard = [card({ id: 'water' })];
    expect(applyAction(none, 'ash', { type: 'PLAY_TRAINER', cardUid: hand(ash(none), megaTurbo), choices: {} }).ok).toBe(false);
  });

  it('Sky Field: 8 Benched Pokémon; when it leaves play, back down to 5, its owner first', () => {
    const s = setup(plain, plain);
    let after = play(s, hand(ash(s), skyField));
    expect([ash(after).bench.length, misty(after).bench.length]).toEqual([8, 8]);
    for (let i = 0; i < 7; i++) after = act(after, 'ash', { type: 'PLAY_BENCH', cardUid: hand(ash(after), basicMon), slot: i });
    expect(ash(after).bench.filter(Boolean).length).toBe(7);
    // Another Stadium replaces it: the owner discards down to 5, then the Bench is 5 slots again.
    after = play(after, hand(ash(after), roughSeas));
    expect(after.pendingChoice).toMatchObject({ kind: 'narrowGym', player: 'ash', source: 'Sky Field', limit: 5 });
    after = answer(answer(after, { target: 6 }), { target: 0 });
    expect([after.pendingChoice, ash(after).bench.length, ash(after).bench.filter(Boolean).length]).toEqual([undefined, 5, 5]);
  });

  it('Steven: a Supporter card, then a basic Energy card', () => {
    const s = setup(plain, plain);
    ash(s).deck.unshift(card(supporter), card({ id: 'water' }));
    // One of each in the deck: each search takes it with no question (the same-card rule).
    const after = play(s, hand(ash(s), steven));
    expect([after.pendingChoice, ash(after).hand.filter((c) => c.defId !== 'base1-46').map((c) => c.defId).sort()]).toEqual([undefined, ['water', 'xy6-96']]);
  });

  it("Trainers' Mail: a Trainer card among the top 4, but not Trainers' Mail", () => {
    const s = setup(plain, plain);
    ash(s).deck.unshift(card(mail), card(item), card(megaTurbo));
    const after = play(s, hand(ash(s), mail));
    const options = after.pendingChoice && 'looked' in after.pendingChoice ? ash(after).deck.filter((c) => after.pendingChoice!.kind === 'pickFromTop' && (after.pendingChoice as { looked: string[] }).looked.includes(c.uid)) : [];
    expect(options.length).toBe(4);
    expect(applyAction(after, 'ash', { type: 'RESOLVE_CHOICE', cardUid: options[0]!.uid }).ok).toBe(false);
    expect(ash(answer(after, { cardUid: options[1]!.uid })).hand.some((c) => c.defId === 'test-item')).toBe(true);
  });

  it('Wally: evolves a Pokémon played this turn, from the deck', () => {
    const s = setup(plain, plain);
    ash(s).bench[0] = Object.assign(poke(basicMon), { playedTurn: s.turn });
    ash(s).deck.unshift(card(evolvesMon));
    let after = play(s, hand(ash(s), wally), { target: 0 });
    after = answer(after, { cardUid: ash(after).deck.find((c) => c.defId === 'test-evo')!.uid });
    expect(ash(after).bench[0]!.card.defId).toBe('test-evo');
  });

  it('Wide Lens: Weakness for the opponent\'s Benched Pokémon', () => {
    const s = setup(greninja, plain, { energy: ['water'], oppBench: [waterWeak] });
    expect(misty(attack(s, 0, { oppTarget: 0 })).bench[0]!.damage).toBe(30);
    tool(ash(s).active!, wideLens);
    expect(misty(attack(s, 0, { oppTarget: 0 })).bench[0]!.damage).toBe(60);
  });

  it('Double Dragon Energy goes only on a Dragon Pokémon', () => {
    const s = setup(plain, plain, { bench: [altaria] });
    expect(applyAction(s, 'ash', { type: 'ATTACH_ENERGY', cardUid: hand(ash(s), dde), target: 'active' }).ok).toBe(false);
    const after = act(s, 'ash', { type: 'ATTACH_ENERGY', cardUid: hand(ash(s), dde), target: 0 });
    expect(ash(after).bench[0]!.energy.length).toBe(1);
  });
});

