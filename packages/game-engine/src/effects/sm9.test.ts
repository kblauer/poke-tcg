import { describe, expect, it } from 'vitest';
import type { CardDef, PokemonCardDef } from '../cards.js';
import { applyAction, retreatCost, type CardInstance, type GameState, type InPlayPokemon } from '../index.js';
import { attackOptions, bestAttack } from '../cpu/shared.js';
import { inPlayDef } from '../status.js';
import { withTrainerGuard } from './sm8-trainers.js';
import { act, attack, C, duel, endTurn, F, flips, G, L, mon, P, settles, W } from './test-kit.js';

const M = 'metal' as const;
const D = 'darkness' as const;

// Team Up (README: Generation 7, step 3): sm9's attacks, Abilities and Trainers. The cards are set up here, keyed as the
// effect tables have them (an SM promo id where sm9's card reprints it).
const ash = (s: GameState) => s.players.ash!;
const misty = (s: GameState) => s.players.misty!;

const LIB: Record<string, CardDef> = {};
const def = <T extends CardDef>(d: T) => ((LIB[d.id] = d), d);
const trainer = (id: string, name: string, extra: object = {}) => def({ id, kind: 'trainer', name, imageUrl: null, text: '', ...extra });
const power = (name: string) => ({ power: { name, text: '' } });

const celebi = def(mon('sm9-1', 'Celebi & Venusaur-GX', G, 270, [['Pollen Hazard', [C], 50], ['Evergreen-GX', [G, G, C, C], 180]], { pokemonGX: true, tagTeam: true }));
const beedrill = def(mon('sm9-5', 'Beedrill', G, 130, [['Destiny Stinger', [C], 0]], { stage: 'stage2' }));
const parasect = def(mon('sm9-7', 'Parasect', G, 100, [], { stage: 'stage1', ...power('Panic Spores') }));
const squirtle = def(mon('sm9-22', 'Squirtle', W, 50, [], power('Floating Shell')));
const magikarp = def(mon('sm9-29', 'Magikarp', W, 30, [['Enter the Dragon', [C], 0]]));
const gyarados = def(mon('sm9-30', 'Gyarados', W, 150, [['Distilled Blast', [C], 30]], { stage: 'stage1', evolvesFrom: 'Magikarp' }));
const articuno = def(mon('sm9-32', 'Articuno', W, 110, [], power('Blizzard Veil')));
const pikachu = def(mon('sm9-33', 'Pikachu & Zekrom-GX', L, 240, [['Full Blitz', [L, L, L], 150], ['Tag Bolt-GX', [L, L, L], 200]], { pokemonGX: true, tagTeam: true }));
const tapuKoko = def(mon('sm9-51', 'Tapu Koko ◇', L, 130, [], { prismStar: true, ...power('Dance of the Ancients') }));
const gengar = def(mon('sm9-53', 'Gengar & Mimikyu-GX', P, 240, [['Poltergeist', [C], 50], ['Horror House-GX', [P], 0]], { pokemonGX: true, tagTeam: true }));
const tentacruel = def(mon('sm9-61', 'Tentacruel', P, 100, [['Paranormal', [C], 70]], { stage: 'stage1' }));
const mrMime = def(mon('sm9-66', 'Mr. Mime', P, 80, [], power('Scoop-Up Block')));
const jynx = def(mon('sm9-68', 'Jynx', P, 90, [['Mysterious Dance', [C], 0]]));
const omastar = def(mon('sm9-76', 'Omastar', 'fighting', 130, [], { stage: 'stage2', ...power('Fossil Bind') }));
const alolanMuk = def(mon('sm9-84', 'Alolan Muk', D, 120, [], { stage: 'stage1', evolvesFrom: 'Alolan Grimer', ...power('Adventurous Appetite') }));
const alolanGrimer = def(mon('test-agrimer', 'Alolan Grimer', D, 70, []));
const absol = def(mon('sm9-88', 'Absol', D, 100, [], power('Dark Ambition')));
const hoopa = def(mon('sm9-96', 'Hoopa-GX', D, 190, [['Devilish Hands-GX', [C], 0]], { pokemonGX: true }));
const cobalion = def(mon('sm9-106', 'Cobalion-GX', M, 170, [['Iron Rule-GX', [C], 0]], { pokemonGX: true, ...power('Metal Symbol') }));
const latias = def(mon('sm9-113', 'Latias & Latios-GX', 'dragon', 250, [['Aero Unit-GX', [P], 0]], { pokemonGX: true, tagTeam: true }));
const exeggutor = def(mon('sm9-115', 'Alolan Exeggutor', 'dragon', 160, [['Paradise Draw', [], 0], ['Egg Splat', [C], 60]], { stage: 'stage1' }));
const exeggcute = def(mon('sm9-8', 'Exeggcute', G, 50, []));
const exeggcute2 = def(mon('test-exeggcute', 'Exeggcute', G, 60, []));
const zangoose = def(mon('sm9-132', 'Zangoose', C, 100, [['Head Hunt', [C], 0]]));
const target = def(mon('test-target', 'Target', C, 200, [['Hit', [C], 50]]));
const small = def(mon('test-small', 'Small', C, 60, [['Hit', [C], 10]]));
const darkSmall = def(mon('test-dark', 'Dark Small', D, 60, [['Hit', [C], 10]]));
const gxTarget = def(mon('test-gx', 'Big-GX', C, 250, [['Hit', [C], 20]], { pokemonGX: true }));
const beast = def(mon('test-beast', 'Beast', C, 200, [['Hit', [C], 50]], { ultraBeast: true }));
const beastGX = def(mon('test-beastgx', 'Beast-GX', C, 200, [['Hit', [C], 50]], { ultraBeast: true, pokemonGX: true }));
const steel = def(mon('test-steel', 'Steel', M, 200, [['Hit', [C], 50]], { retreatCost: 4 }));
const fairy = def(mon('test-fairy', 'Fairy', 'fairy', 200, [['Hit', [C], 50]]));
def({ id: 'metal', kind: 'energy', name: 'Metal Energy', imageUrl: null, energyType: M, basic: true });
def({ id: 'darkness', kind: 'energy', name: 'Darkness Energy', imageUrl: null, energyType: D, basic: true });
const blackMarket = trainer('sm9-134', 'Black Market ◇', { prismStar: true });
const buffPadding = trainer('sm9-136', 'Buff Padding');
const drill = trainer('sm9-138', 'Dangerous Drill');
const fairyCharm = trainer('sm9-142', 'Fairy Charm UB');
const ingo = trainer('sm9-144', 'Ingo & Emmet', { supporter: true });
const goggles = trainer('sm9-148', 'Metal Goggles');
const morgan = trainer('sm9-149', 'Morgan', { supporter: true });
const dana = trainer('sm9-137', 'Dana', { supporter: true });
const evelyn = trainer('sm9-141', 'Evelyn', { supporter: true });
const nita = trainer('sm9-151', 'Nita', { supporter: true });
const nanu = trainer('sm9-150', 'Nanu', { supporter: true });
const sabrina = trainer('sm9-154', 'Sabrina’s Suggestion', { supporter: true });
const viridian = trainer('sm9-156', 'Viridian Forest');
const labyrinth = trainer('sm9-158', 'Wondrous Labyrinth ◇', { prismStar: true });
const fieldBlower = trainer('sm2-125', 'Field Blower');
const guzma = trainer('sm3-115', 'Guzma', { supporter: true });
const acerola = trainer('sm3-112', 'Acerola', { supporter: true });
const item = trainer('sm1-120', 'Hau', { supporter: true });

let n = 0;
const card = (d: CardDef | { id: string }): CardInstance => ({ uid: `${d.id}-${n++}`, defId: d.id, ...((d as { prismStar?: boolean }).prismStar && { prismStar: true }) });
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
const tool = (p: InPlayPokemon, d: CardDef) => (p.attached ??= []).push({ card: card(d), until: Number.MAX_SAFE_INTEGER, tool: true });

describe('Team Up attacks', () => {
  it('Evergreen-GX: all its damage healed; with 1 extra Grass Energy, the discard pile shuffled into the deck', () => {
    const s = setup(celebi, target, { energy: ['grass', 'grass', 'grass', 'grass'] });
    ash(s).active!.damage = 100;
    ash(s).discard = [card(small), card(small)];
    const plain = attack(s, 1);
    expect([ash(plain).active!.damage, ash(plain).discard.length]).toEqual([0, 2]);
    ash(s).active!.energy.push(card({ id: 'grass' }));
    expect(ash(attack(s, 1)).discard).toHaveLength(0);
  });

  it('Destiny Stinger: only with damage counters on it; both Active Pokémon Knocked Out', () => {
    const s = setup(beedrill, target, { bench: [small] });
    misty(s).bench[0] = poke(small);
    expect(error(applyAction(s, 'ash', { type: 'ATTACK', attackIndex: 0 }))).toContain('damage counters');
    ash(s).active!.damage = 10;
    const after = attack(s, 0);
    expect([ash(after).discard.some((c) => c.defId === 'sm9-5'), misty(after).discard.some((c) => c.defId === 'test-target')]).toEqual([true, true]);
  });

  it('Tag Bolt-GX: 170 to a Benched Pokémon only with 3 extra Lightning Energy', () => {
    const s = setup(pikachu, target, { energy: ['lightning', 'lightning', 'lightning', 'lightning', 'lightning'] });
    misty(s).bench[0] = poke(gxTarget);
    expect(misty(attack(s, 1, { benchSlot: 0 })).bench[0]!.damage).toBe(0);
    ash(s).active!.energy.push(card({ id: 'lightning' }));
    expect(misty(attack(s, 1, { benchSlot: 0 })).bench[0]!.damage).toBe(170);
  });

  it('Horror House-GX: no cards from the opponent\'s hand next turn; with 1 extra Psychic Energy, each player draws up to 7', () => {
    const s = setup(gengar, target, { energy: ['psychic'] });
    ash(s).hand = [];
    const after = attack(s, 1);
    expect([misty(after).noHandCardsUntil, ash(after).hand.length]).toEqual([s.turn + 1, 0]);
    ash(s).active!.energy.push(card({ id: 'psychic' }));
    expect(ash(attack(s, 1)).hand).toHaveLength(7);
  });

  it('Enter the Dragon: heads, a card from the discard pile that evolves from it is put onto it', () => {
    const s = setup(magikarp, target);
    ash(s).discard = [card(gyarados)];
    expect(ash(attack(flips(s, true), 0)).active!.card.defId).toBe('sm9-30');
    expect(ash(attack(flips(s, false), 0)).active!.card.defId).toBe('sm9-29');
  });

  it('Distilled Blast: 30 more for each Water Energy among the top 7; those shuffled back, the rest discarded', () => {
    const s = setup(gyarados, target);
    ash(s).deck = [card({ id: 'water' }), card(small), card({ id: 'water' }), card({ id: 'fire' })];
    const after = attack(s, 0);
    expect([misty(after).active!.damage, ash(after).deck.length, ash(after).discard.length]).toEqual([90, 2, 2]);
  });

  it('Paranormal: no damage from Ultra Beasts during the opponent\'s next turn', () => {
    const s = setup(tentacruel, beast);
    misty(s).active!.energy = [card({ id: 'water' })];
    const hit = act(attack(s, 0), 'misty', { type: 'ATTACK', attackIndex: 0 });
    expect(ash(hit).active!.damage).toBe(0);
  });

  it('Mysterious Dance: a damage counter for each Benched Pokémon; Metal Goggles keeps them off its Metal Pokémon', () => {
    const s = setup(jynx, steel, { oppBench: [small, small] });
    tool(misty(s).active!, goggles);
    const asked = attack(s, 0);
    expect(asked.pendingChoice).toMatchObject({ kind: 'placeCounters', count: 2 });
    for (const end of settles(asked)) expect(misty(end).active!.damage).toBe(0);
  });

  it('Devilish Hands-GX: the opponent\'s Pokémon-GX chosen 6 times, 30 each, without Weakness or Resistance', () => {
    const s = setup(hoopa, gxTarget, { energy: ['darkness'] });
    misty(s).bench[0] = poke(gxTarget);
    misty(s).bench[1] = poke(small);
    const after = attack(s, 0, { amount: 2, benchSlots: [0, 0, 0, 0] });
    expect([misty(after).active!.damage, misty(after).bench[0]!.damage, misty(after).bench[1]!.damage]).toEqual([60, 120, 0]);
    expect(bestAttack(attackOptions({ ...s, players: { ...s.players, misty: { ...misty(s), active: { ...misty(s).active!, damage: 100 } } } }, 'ash'))?.attackIndex).toBe(0);
  });

  it('Iron Rule-GX: the opponent\'s Pokémon can\'t attack during their next turn, a new Active Pokémon too', () => {
    const s = setup(cobalion, target, { energy: ['metal'] });
    misty(s).active!.energy = [card({ id: 'water' })];
    misty(s).bench[0] = poke(small, ['water']);
    const next = attack(s, 0);
    expect(error(applyAction(next, 'misty', { type: 'ATTACK', attackIndex: 0 }))).toBeTruthy();
    const switched = act(next, 'misty', { type: 'RETREAT', slot: 0, energyUids: [misty(next).active!.energy[0]!.uid] });
    expect(error(applyAction(switched, 'misty', { type: 'ATTACK', attackIndex: 0 }))).toBeTruthy();
  });

  it('Aero Unit-GX: 5 basic Energy cards attached; with 1 extra Energy then, protected from attacks next turn', () => {
    const s = setup(latias, target, { energy: ['psychic'] });
    ash(s).discard = Array.from({ length: 5 }, () => card({ id: 'psychic' }));
    const asked = attack(s, 0);
    for (const end of settles(asked)) {
      const energy = [ash(end).active!, ...ash(end).bench].reduce((t, p) => t + (p?.energy.length ?? 0), 0);
      expect(energy).toBe(6);
    }
    // All five onto it: then it's protected.
    let t = asked;
    while (t.pendingChoice?.kind === 'attachFromDiscard' || t.pendingChoice?.kind === 'attachCard') t = act(t, 'ash', t.pendingChoice.kind === 'attachCard' ? { type: 'RESOLVE_CHOICE', target: 'active' } : { type: 'RESOLVE_CHOICE', cardUid: ash(t).discard[0]!.uid });
    expect((ash(t).active!.effects?.preventAll ?? 0) > s.turn).toBe(true);
  });

  it('Egg Splat: any number of Exeggcute from the hand, 60 each (the same-card rule picks them); Paradise Draw draws up to 6', () => {
    const s = setup(exeggutor, target);
    ash(s).hand = [card(exeggcute), card(exeggcute2), card(small)];
    const after = attack(s, 1, { amount: 1 });
    expect([misty(after).active!.damage, ash(after).hand.filter((c) => c.defId !== 'test-small').length, ash(after).hand.some((c) => c.defId === 'test-small')]).toEqual([60, 1, true]);
    for (const end of settles(attack(s, 0))) expect(ash(end).hand).toHaveLength(6);
  });

  it('Head Hunt: any Pokémon among the top 6 into the hand; the rest discarded', () => {
    const s = setup(zangoose, target);
    ash(s).deck = [card(small), card({ id: 'water' }), card(target), card({ id: 'fire' }), card(small)];
    const asked = attack(s, 0);
    for (const end of settles(asked)) expect(ash(end).deck).toHaveLength(0);
  });
});

describe('Team Up Abilities', () => {
  it('Panic Spores: 2 damage counters on the opponent\'s Confused Active Pokémon between turns', () => {
    const s = setup(target, target, { bench: [parasect] });
    misty(s).active!.condition = 'confused';
    expect(misty(endTurn(s, 'ash')).active!.damage).toBe(20);
  });

  it('Floating Shell: no Retreat Cost while its player has a Stadium card in play', () => {
    const s = setup(squirtle, target, { bench: [small] });
    s.stadium = { card: card(viridian), owner: 'misty' };
    const after = act(s, 'ash', { type: 'USE_STADIUM' });
    expect(retreatCost(ash(after).active!, after.cards, [ash(after), misty(after)])).toBe(1);
    const own = { ...s, stadium: { card: card(viridian), owner: 'ash' as const } };
    const mine = act(own, 'ash', { type: 'USE_STADIUM' });
    expect(retreatCost(ash(mine).active!, mine.cards, [ash(mine), misty(mine)])).toBe(0);
  });

  it('Blizzard Veil: the opponent\'s Supporter cards can\'t choose its player\'s Benched Water Pokémon', () => {
    const s = setup(target, articuno, { bench: [small], oppBench: [squirtle, small] });
    const after = act(s, 'ash', { type: 'ATTACH_ENERGY', cardUid: hand(s, 'ash', { id: 'psychic' }), target: 'active' });
    const uid = hand(after, 'ash', guzma);
    expect(error(applyAction(after, 'ash', { type: 'PLAY_TRAINER', cardUid: uid, choices: { oppTarget: 0, target: 0 } }))).toBeTruthy();
    expect(misty(act(after, 'ash', { type: 'PLAY_TRAINER', cardUid: uid, choices: { oppTarget: 1, target: 0 } })).active!.card.defId).toBe('test-small');
  });

  it('Scoop-Up Block: the opponent\'s Pokémon with damage counters stay in play', () => {
    const s = setup(target, mrMime, { bench: [small] });
    ash(s).bench[0]!.damage = 10;
    const after = play(s, hand(s, 'ash', acerola), { target: 0 });
    expect(ash(after).bench[0]?.card.defId).toBe('test-small');
  });

  it('Fossil Bind: with fewer Pokémon in play than the opponent, no Item cards for them', () => {
    const s = setup(target, omastar, { bench: [small] });
    expect(error(applyAction(s, 'ash', { type: 'PLAY_TRAINER', cardUid: hand(s, 'ash', fieldBlower), choices: {} }))).toContain('Fossil Bind');
  });

  it('Dark Ambition: the opponent\'s Basic Active Pokémon costs 1 more to retreat', () => {
    const s = setup(target, absol);
    expect(retreatCost(ash(s).active!, s.cards, [ash(s), misty(s)])).toBe(2);
  });

  it('Metal Symbol: the player\'s Pokémon with Metal Energy attached have no Special Conditions', () => {
    const s = setup(steel, target, { energy: ['metal'], bench: [cobalion] });
    ash(s).active!.condition = 'confused';
    const after = endTurn(s, 'ash');
    expect(ash(after).active!.condition ?? null).toBe(null);
  });

  it('Adventurous Appetite: evolving from the hand, Item cards among the top 6 of the opponent\'s deck may be discarded', () => {
    const s = setup(target, target, { bench: [alolanGrimer] });
    misty(s).deck = [card(fieldBlower), card(small), card(fieldBlower), card(item)];
    const asked = act(s, 'ash', { type: 'EVOLVE', cardUid: hand(s, 'ash', alolanMuk), target: 0 });
    expect(asked.pendingChoice).toMatchObject({ kind: 'sandyFear', items: true });
    for (const end of settles(asked)) {
      expect(misty(end).active!.damage).toBe(0);
      expect(misty(end).deck.some((c) => c.defId === 'test-small')).toBe(true);
    }
  });

  it('Dance of the Ancients: a Lightning Energy card to each of 2 Benched Pokémon; Tapu Koko ◇ to the Lost Zone', () => {
    const s = setup(target, target, { bench: [tapuKoko, small, small] });
    ash(s).discard = [card({ id: 'lightning' }), card({ id: 'lightning' })];
    // The Lightning Energy cards are all the same card: each is attached at once (the same-card rule).
    const end = use(s, 0, { from: 1, to: 2 });
    expect([ash(end).bench[1]!.energy.length, ash(end).bench[2]!.energy.length, ash(end).bench[0]]).toEqual([1, 1, null]);
    expect(ash(end).lostZone?.some((c) => c.defId === 'sm9-51')).toBe(true);
  });
});

describe('Team Up Trainers', () => {
  it('Black Market ◇: 1 fewer Prize card for a Darkness Pokémon with Darkness Energy, Knocked Out by an attack', () => {
    const s = setup(target, darkSmall, { energy: ['psychic'] });
    misty(s).bench[0] = poke(small);
    misty(s).active!.energy = [card({ id: 'darkness' })];
    misty(s).active!.damage = 20;
    s.stadium = { card: card(blackMarket), owner: 'misty' };
    const prizes = ash(s).prizes.length;
    expect(ash(attack(s, 0)).prizes.length).toBe(prizes);
    misty(s).active!.energy = [];
    expect(ash(attack(s, 0)).prizes.length).toBe(prizes - 1);
  });

  it('Wondrous Labyrinth ◇: 1 Colorless more for non-Fairy Pokémon; Item cards can\'t discard it', () => {
    const s = setup(target, target, { energy: ['psychic'] });
    s.stadium = { card: card(labyrinth), owner: 'misty' };
    expect(error(applyAction(s, 'ash', { type: 'ATTACK', attackIndex: 0 }))).toContain('energy');
    const fairyOk = setup(fairy, target, { energy: ['psychic'] });
    fairyOk.stadium = s.stadium;
    expect(misty(attack(fairyOk, 0)).active!.damage).toBe(50);
    const blown = play(s, hand(s, 'ash', fieldBlower), { discardUids: [s.stadium.card.uid] });
    expect(blown.stadium?.card.defId).toBe('sm9-158');
  });

  it('Buff Padding: 50 more HP with a Retreat Cost of exactly 4', () => {
    const s = setup(steel, target, { energy: ['metal'] });
    tool(ash(s).active!, buffPadding);
    const after = act(s, 'ash', { type: 'ATTACH_ENERGY', cardUid: hand(s, 'ash', { id: 'metal' }), target: 'active' });
    expect(inPlayDef(after.cards, ash(after).active!).hp).toBe(250);
  });

  it('Metal Goggles and Fairy Charm UB', () => {
    const s = setup(target, steel);
    tool(misty(s).active!, goggles);
    expect(misty(attack(s, 0)).active!.damage).toBe(20);
    const charm = setup(beastGX, fairy);
    tool(misty(charm).active!, fairyCharm);
    expect(misty(attack(charm, 0)).active!.damage).toBe(0);
  });

  it('Ingo & Emmet: the hand discarded, 5 drawn from the top or the bottom', () => {
    const s = setup(target, target);
    ash(s).deck = Array.from({ length: 10 }, (_, i) => card(i < 5 ? small : target));
    ash(s).hand = [card(small)];
    const asked = play(s, hand(s, 'ash', ingo));
    const bottom = act(asked, 'ash', { type: 'RESOLVE_CHOICE', count: 1 });
    expect(ash(bottom).hand.map((c) => c.defId)).toEqual(Array(5).fill('test-target'));
    settles(asked);
  });

  it('Morgan: Dana, Evelyn and Nita discarded; the Energy cards among the top 12 attached', () => {
    const s = setup(target, target);
    ash(s).deck = [card({ id: 'water' }), card(small), card({ id: 'fire' })];
    const uids = [hand(s, 'ash', dana), hand(s, 'ash', evelyn), hand(s, 'ash', nita)];
    expect(error(applyAction(s, 'ash', { type: 'PLAY_TRAINER', cardUid: hand(s, 'ash', morgan), choices: { handUids: uids.slice(0, 2) } }))).toBeTruthy();
    const asked = play(s, ash(s).hand.at(-1)!.uid, { handUids: uids });
    expect(ash(asked).discard).toHaveLength(4);
    settles(asked);
  });

  it('Nanu: a Basic Darkness Pokémon from the discard pile takes a Pokémon\'s place, with everything on it', () => {
    const s = setup(target, target, { energy: ['psychic', 'psychic'] });
    ash(s).active!.damage = 30;
    ash(s).discard = [card(darkSmall)];
    const after = play(s, hand(s, 'ash', nanu), { discardUids: [ash(s).discard[0]!.uid], target: 'active' });
    expect([ash(after).active!.card.defId, ash(after).active!.damage, ash(after).active!.energy.length, ash(after).discard.some((c) => c.defId === 'test-target')]).toEqual(['test-dark', 30, 2, true]);
  });

  it('Nita, Evelyn and Dana go by the opponent\'s Active Pokémon\'s Stage', () => {
    const s = setup(target, target);
    misty(s).active!.energy = [card({ id: 'water' })];
    const after = play(s, hand(s, 'ash', nita), { oppEnergyUids: [misty(s).active!.energy[0]!.uid] });
    expect(misty(after).deck[0]!.defId).toBe('water');
    expect(error(applyAction(s, 'ash', { type: 'PLAY_TRAINER', cardUid: hand(s, 'ash', evelyn), choices: {} }))).toBeTruthy();
    expect(error(applyAction(s, 'ash', { type: 'PLAY_TRAINER', cardUid: hand(s, 'ash', dana), choices: {} }))).toBeTruthy();
  });

  it('Dangerous Drill: a Darkness Pokémon discarded, then a Special Energy card on the opponent\'s Pokémon', () => {
    const s = setup(target, target);
    def({ id: 'test-dce', kind: 'energy', name: 'Double Colorless Energy', imageUrl: null, energyType: C, amount: 2, basic: false });
    s.cards = { ...s.cards, ...LIB };
    misty(s).active!.energy = [card({ id: 'test-dce' })];
    const dark = hand(s, 'ash', darkSmall);
    const after = play(s, hand(s, 'ash', drill), { handUids: [dark], discardUids: [misty(s).active!.energy[0]!.uid] });
    expect([misty(after).active!.energy.length, ash(after).discard.some((c) => c.uid === dark)]).toEqual([0, true]);
  });

  it("Viridian Forest and Sabrina's Suggestion settle", () => {
    const s = setup(target, target);
    s.stadium = { card: card(viridian), owner: 'ash' };
    ash(s).hand = [card(small)];
    ash(s).deck = [card({ id: 'water' }), card(small)];
    for (const end of settles(act(s, 'ash', { type: 'USE_STADIUM' }))) expect(ash(end).hand.length).toBeLessThanOrEqual(1);
    misty(s).hand = [card(item), card(small)];
    settles(play(s, hand(s, 'ash', sabrina)));
  });
});

describe("Team Up: the user's rulings (2026-12-15)", () => {
  const kyogre = def(mon('xyp-XY41', 'Kyogre-EX', W, 180, [['Giant Whirlpool', [C], 140]], { pokemonEX: true }));
  const muk = def(mon('sm9-63', 'Muk', P, 130, [], { stage: 'stage1', ...power('Poison Sacs') }));
  const stage1 = def(mon('test-stage1', 'Evolved', C, 120, [['Hit', [C], 10]], { stage: 'stage1', evolvesFrom: 'Small' }));
  const seeker = trainer('hgss4-88', 'Seeker', { supporter: true });
  const spray = trainer('base1-72', 'Devolution Spray');
  const delinquent = trainer('xy9-98', 'Delinquent', { supporter: true });

  it('Scoop-Up Block: the cards attached to a damaged Pokémon stay on it (Giant Whirlpool)', () => {
    const s = setup(kyogre, target, { energy: ['water', 'water', 'water'], oppBench: [mrMime] });
    ash(s).active!.damage = 10;
    const after = attack(s, 0);
    expect([ash(after).active!.energy.length, ash(after).hand.some((c) => c.defId === 'water')]).toEqual([3, false]);
    ash(s).active!.damage = 0;
    expect(ash(attack(s, 0)).active!.energy).toHaveLength(1);
  });

  it("Scoop-Up Block: Seeker's question offers only Pokémon without damage counters, and ends with none", () => {
    const s = setup(target, mrMime, { bench: [small, target] });
    ash(s).bench[0]!.damage = 10;
    misty(s).bench[0] = poke(small);
    const asked = play(s, hand(s, 'ash', seeker));
    expect(error(applyAction(asked, 'ash', { type: 'RESOLVE_CHOICE', target: 0 }))).toContain('Scoop-Up Block');
    for (const end of settles(asked)) expect(ash(end).bench[0]?.card.defId).toBe('test-small');
    ash(s).bench[1]!.damage = 10;
    for (const end of settles(play(s, hand(s, 'ash', seeker)))) expect(ash(end).bench.filter(Boolean)).toHaveLength(2);
  });

  it('Poison Sacs: the Poisoned Pokémon stays Poisoned as it devolves', () => {
    const s = setup(stage1, target, { bench: [muk] });
    s.players.misty!.bench[0] = s.players.ash!.bench[0]!;
    ash(s).bench[0] = null;
    ash(s).active!.evolvedFrom = [card(small)];
    ash(s).active!.poison = 10;
    const after = play(s, hand(s, 'ash', spray), { target: 'active', stage: 'stage1' });
    expect([ash(after).active!.card.defId, ash(after).active!.poison]).toEqual(['test-small', 10]);
    misty(s).bench[0] = null;
    expect(ash(play(s, hand(s, 'ash', spray), { target: 'active', stage: 'stage1' })).active!.poison ?? 0).toBe(0);
  });

  it("Blizzard Veil: every effect of the opponent's Supporter card on its Benched Water Pokémon is undone", () => {
    const s = setup(target, articuno, { oppBench: [squirtle] });
    const veiled = act(s, 'ash', { type: 'ATTACH_ENERGY', cardUid: hand(s, 'ash', { id: 'psychic' }), target: 'active' });
    expect(misty(veiled).bench[0]!.blizzardVeiled).toBe(true);
    withTrainerGuard(veiled, 'ash', 'sm3-115', () => {
      misty(veiled).bench[0]!.damage += 30;
      misty(veiled).bench[0]!.energy.push(card({ id: 'water' }));
    });
    expect([misty(veiled).bench[0]!.damage, misty(veiled).bench[0]!.energy.length]).toEqual([0, 0]);
  });

  it("Sabrina's Suggestion: a copied Delinquent can't discard a ◇ Stadium", () => {
    const s = setup(target, target);
    s.stadium = { card: card(blackMarket), owner: 'misty' };
    misty(s).hand = [card(delinquent), card(small), card(small), card(small)];
    const asked = play(s, hand(s, 'ash', sabrina));
    const used = act(asked, 'ash', { type: 'RESOLVE_CHOICE', cardUid: misty(asked).hand[0]!.uid });
    expect(used.stadium?.card.defId).toBe('sm9-134');
    settles(asked);
  });
});

void F;
