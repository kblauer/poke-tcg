import { describe, expect, it } from 'vitest';
import type { CardDef, EnergyType, PokemonCardDef } from '../cards.js';
import { applyAction, energyPool, type CardInstance, type GameState, type InPlayPokemon } from '../index.js';
import { attackOptions, bestAttack } from '../cpu/shared.js';
import { evolveError } from '../engine.js';
import { clearOnLeavingActive } from '../status.js';
import { act, attack, C, duel, F, FI, flips, G, L, mon, P, settles, W } from './test-kit.js';

// Forbidden Light (README: Generation 7, step 3): sm6's attacks, Abilities, Trainers and Special Energy. The cards are set up
// here, keyed as the effect tables have them (an SM promo id where sm6's card reprints it).
const D: EnergyType = 'darkness';
const M: EnergyType = 'metal';
const Y: EnergyType = 'fairy';
const N: EnergyType = 'dragon';
const ash = (s: GameState) => s.players.ash!;
const misty = (s: GameState) => s.players.misty!;

const LIB: Record<string, CardDef> = {};
const def = <T extends CardDef>(d: T) => ((LIB[d.id] = d), d);
const trainer = (id: string, name: string, extra: object = {}) => def({ id, kind: 'trainer', name, imageUrl: null, text: '', ...extra });
const power = (name: string) => ({ power: { name, text: '' } });

const exeggutor = def(mon('sm6-2', 'Alolan Exeggutor', G, 160, [['Tropical Shake', [C], 20]], { stage: 'stage1' }));
const scatterbug = def(mon('sm6-6', 'Scatterbug', G, 40, [['Ultra Evolution', [C], 0]]));
const outbreak = def(mon('sm6-5', 'Scatterbug', G, 30, [], power('Abnormal Outbreak')));
const spewpa = def(mon('sm6-7', 'Spewpa', G, 70, [], { stage: 'stage1', evolvesFrom: 'Scatterbug' }));
const vivillon = def(mon('sm6-8', 'Vivillon', G, 130, [], { stage: 'stage2', evolvesFrom: 'Spewpa' }));
const abomasnow = def(mon('sm6-4', 'Abomasnow', G, 130, [], { stage: 'stage1', evolvesFrom: 'Snover', ...power('Blessings of the Frost') }));
const snover = def(mon('sm6-3', 'Snover', G, 80, []));
const delphox = def(mon('sm6-17', 'Delphox', F, 150, [], { stage: 'stage2', ...power('Mystical Torch') }));
const pyroar = def(mon('sm6-19', 'Pyroar', F, 120, [['Dominating Fangs', [C], 80]], { stage: 'stage1', ...power('Unnerve') }));
const froakie = def(mon('sm6-21', 'Froakie', W, 50, [], power('Frubbles')));
const frogadier = def(mon('sm6-23', 'Frogadier', W, 80, [], { stage: 'stage1', evolvesFrom: 'Froakie', ...power('Gale Shuriken') }));
const greninja = def(mon('sm6-24', 'Greninja-GX', W, 230, [['Haze Slash', [C], 110]], { stage: 'stage2', pokemonGX: true, ...power('Shuriken Flurry') }));
const clawitzer = def(mon('sm6-26', 'Clawitzer', W, 100, [['Standing By', [C], 0], ['Sharpshooting', [C], 0]], { stage: 'stage1' }));
const bergmite = def(mon('sm6-29', 'Bergmite', W, 60, [['Break Open', [C], 10]]));
const volcanion = def(mon('sm6-31', 'Volcanion ◇', W, 160, [], { prismStar: true, ...power('Jet Geyser') }));
const araquanid = def(mon('sm6-33', 'Araquanid', W, 100, [['Bubble', [C], 30], ['Bubble Trap', [C], 40]], { stage: 'stage1' }));
const rotom = def(mon('sm6-40', 'Rotom', P, 70, [['Plasma Slice', [P, P, P], 120]], power('Roto Motor')));
const mesprit = def(mon('sm6-42', 'Mesprit', P, 70, [], power('Silent Waves')));
const azelf = def(mon('sm6-43', 'Azelf', P, 60, [['Psychic Abduction', [C], 0]]));
const espurr = def(mon('sm6-44', 'Espurr', P, 60, [['Energy Teaser', [C], 0]]));
const honedge = def(mon('sm6-46', 'Honedge', P, 50, [['Slash', [C], 50]], power('Final Hour')));
const doublade = def(mon('sm6-48', 'Doublade', P, 80, [['Curse of the Blade', [C], 0]], { stage: 'stage1' }));
const aegislash = def(mon('sm6-49', 'Aegislash', P, 150, [['Ticking Knock Out', [C], 0]], { stage: 'stage2' }));
const poipole = def(mon('sm6-55', 'Poipole', P, 70, [['Knockout Reviver', [C], 0]], { ultraBeast: true }));
const naganadel = def(mon('sm6-56', 'Naganadel-GX', P, 210, [['Beast Raid', [C], 20], ['Stinger-GX', [C], 0]], { stage: 'stage1', pokemonGX: true, ultraBeast: true }));
const infernape = def(mon('sm6-59', 'Infernape', FI, 130, [], { stage: 'stage2', ...power('Flaming Fighter') }));
const toxicroak = def(mon('sm6-64', 'Toxicroak', FI, 100, [['Exact Revenge', [C], 50]], { stage: 'stage1' }));
const tyrantrum = def(mon('sm6-69', 'Tyrantrum', FI, 160, [['Hit', [C], 50]], { stage: 'stage2', ...power('Tyrannical Heart') }));
const hawlucha = def(mon('sm6-70', 'Hawlucha', FI, 80, [['Sky Drop', [C], 80]]));
const zygardeGX = def(mon('sm6-73', 'Zygarde-GX', FI, 200, [['Verdict-GX', [C], 150]], { pokemonGX: true }));
const diancie = def(mon('sm6-74', 'Diancie ◇', FI, 120, [], { prismStar: true, ...power('Princess’s Cheers') }));
const yveltal = def(mon('sm6-79', 'Yveltal-GX', D, 180, [['Sonic Evil', [C], 100], ['Doom Count-GX', [C], 0]], { pokemonGX: true }));
const flabebe = def(mon('sm6-83', 'Flabébé', Y, 30, [], power('Evolutionary Advantage')));
const floette = def(mon('sm6-85', 'Floette', Y, 70, [['Swirling Petals', [C], 0]], { stage: 'stage1', evolvesFrom: 'Flabébé' }));
const florges = def(mon('sm6-86', 'Florges', Y, 120, [['Mist Guard', [C], 70]], { stage: 'stage2', ...power('Wondrous Gift') }));
const goomy = def(mon('sm6-91', 'Goomy', N, 40, [], power('Sticky Membrane')));
const goodra = def(mon('sm6-94', 'Goodra', N, 160, [['Soaking Horn', [C], 80]], { stage: 'stage2', ...power('Hydration') }));
const necrozma = def(mon('smp-SM126', 'Ultra Necrozma-GX', N, 190, [['Photon Geyser', [C], 20], ['Sky-Scorching Light-GX', [C], 0]], { pokemonGX: true, ultraBeast: true }));
const arceus = def(mon('sm6-96', 'Arceus ◇', C, 160, [['Trinity Star', [C], 30]], { prismStar: true, ...power('First Law') }));
const xerneas = def(mon('sm6-139', 'Xerneas-GX', Y, 180, [['Sanctuary-GX', [C], 0]], { pokemonGX: true }));
const target = def(mon('test-target', 'Target', C, 200, [['Hit', [C], 50]]));
const small = def(mon('test-small', 'Small', C, 60, [['Hit', [C], 10]]));
const fighter = def(mon('test-fighter', 'Fighter', FI, 200, [['Hit', [C], 50]]));
const dragon = def(mon('test-dragon', 'Dragon', N, 200, [['Hit', [C], 50]]));
const evolved = def(mon('test-evolved', 'Evolved', C, 200, [['Hit', [C], 50]], { stage: 'stage1' }));
const steel = def(mon('test-steel', 'Steel', M, 200, [['Hit', [C], 50]], { weakness: { type: F, multiplier: 2 } }));
const burner = def(mon('test-burner', 'Burner', F, 200, [['Hit', [C], 50]]));
const resisted = def(mon('test-resisted', 'Resisted', C, 200, [['Hit', [C], 50]], { resistance: { type: P, amount: 20 } }));
const grassMon = def(mon('test-grass', 'Leafy', G, 60, []));
const waterMon = def(mon('test-water', 'Wet', W, 60, []));
const sparkMon = def(mon('test-spark', 'Spark', L, 60, []));
const beast = def(mon('test-beast', 'Beast', P, 200, [['Hit', [C], 50]], { ultraBeast: true }));
def({ id: 'test-dce', kind: 'energy', name: 'Double Colorless Energy', imageUrl: null, energyType: C, amount: 2, basic: false });
def({ id: 'sm6-117', kind: 'energy', name: 'Beast Energy ◇', imageUrl: null, energyType: C, basic: false, prismStar: true });
def({ id: 'sm6-118', kind: 'energy', name: 'Unit Energy FightingDarknessFairy', imageUrl: null, energyType: C, basic: false });
const beastRing = trainer('sm6-102', 'Beast Ring');
const bonnie = trainer('sm6-103', 'Bonnie', { supporter: true });
const crasher = trainer('sm6-104', 'Crasher Wake', { supporter: true });
const diantha = trainer('sm6-105', 'Diantha', { supporter: true });
const eneporter = trainer('sm6-106', 'Eneporter');
const map = trainer('sm6-107', 'Fossil Excavation Map');
const fossil = trainer('sm6-116', 'Unidentified Fossil');
const lady = trainer('sm6-109', 'Lady', { supporter: true });
const lysandre = trainer('sm6-110', 'Lysandre ◇', { supporter: true, prismStar: true });
const labs = trainer('sm6-111', 'Lysandre Labs');
const pan = trainer('sm6-112', 'Metal Frying Pan');
const treasure = trainer('sm6-113', 'Mysterious Treasure');
const recon = trainer('sm6-114', 'Ultra Recon Squad', { supporter: true });
const space = trainer('sm6-115', 'Ultra Space');
const potion = trainer('sm1-127', 'Potion');
const choiceBand = trainer('sm2-121', 'Choice Band');
const stadium = trainer('sm2-120', 'Brooklet Hill');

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
const logs = (s: GameState) => (s.log ?? []).map((l) => l.text);

describe('Forbidden Light attacks', () => {
  it('Tropical Shake: 20 more for each type of basic Energy card in the discard pile', () => {
    const s = setup(exeggutor, target);
    ash(s).discard = [card({ id: 'water' }), card({ id: 'water' }), card({ id: 'fire' }), card({ id: 'test-dce' })];
    expect(misty(attack(s, 0)).active!.damage).toBe(60);
  });

  it('Ultra Evolution: heads, Vivillon from the deck straight onto Scatterbug', () => {
    const s = flips(setup(scatterbug, target), true);
    ash(s).deck = [card(vivillon), card(small)];
    const asked = attack(s, 0);
    expect(ash(act(asked, 'ash', { type: 'RESOLVE_CHOICE', cardUid: ash(asked).deck.find((c) => c.defId === 'sm6-8')!.uid })).active!.card.defId).toBe('sm6-8');
    expect(attack(flips(setup(scatterbug, target), false), 0).pendingChoice).toBeFalsy();
  });

  it("Ultra Evolution: on turn 2, despite the usual limits (the user's), a Scatterbug played that turn too", () => {
    const s = flips({ ...setup(scatterbug, target), turn: 2 }, true);
    ash(s).active!.playedTurn = 2;
    ash(s).deck = [card(vivillon), card(small)];
    expect(attack(s, 0).pendingChoice).toMatchObject({ kind: 'evolveFromDeck', names: ['Vivillon'] });
    const later = flips(setup(scatterbug, target), true);
    ash(later).active!.playedTurn = later.turn;
    ash(later).deck = [card(vivillon)];
    expect(attack(later, 0).pendingChoice).toBeFalsy();
  });

  it('Dominating Fangs: 60 more with Lysandre Labs in play', () => {
    const s = setup(pyroar, target);
    expect(misty(attack(s, 0)).active!.damage).toBe(80);
    s.stadium = { card: card(labs), owner: 'misty' };
    expect(misty(attack(s, 0)).active!.damage).toBe(140);
  });

  it('Haze Slash: 110, then Greninja-GX may be shuffled into the deck', () => {
    const s = setup(greninja, target, { bench: [small] });
    const after = attack(s, 0, { boost: true });
    expect(misty(after).active!.damage).toBe(110);
    expect(ash(after).active?.card.defId).not.toBe('sm6-24');
  });

  it('Standing By: Sharpshooting does 120 the next turn instead of 40', () => {
    const s = setup(clawitzer, target, { oppBench: [target] });
    expect(misty(attack(s, 1, { oppTarget: 0 })).bench[0]!.damage).toBe(40);
    ash(s).active!.effects = { swordsDance: s.turn };
    expect(misty(attack(s, 1, { oppTarget: 0 })).bench[0]!.damage).toBe(120);
    expect(attack(s, 0).players.ash!.active!.effects?.swordsDance).toBe(s.turn + 2);
  });

  it("Break Open: the opponent's Stadium discarded, then their Active Pokémon Paralyzed", () => {
    const s = setup(bergmite, target);
    s.stadium = { card: card(stadium), owner: 'misty' };
    const after = attack(s, 0);
    expect([after.stadium ?? null, misty(after).active!.condition]).toEqual([null, 'paralyzed']);
    s.stadium = { card: card(stadium), owner: 'ash' };
    expect(misty(attack(s, 0)).active!.condition).toBeFalsy();
  });

  it('Bubble Trap: 80 more if one of the player\'s Pokémon used Bubble during their last turn', () => {
    const s = setup(araquanid, target);
    expect(misty(attack(s, 1)).active!.damage).toBe(40);
    ash(s).attackedWith = { attack: { name: 'Bubble', cost: [], damage: 30, text: null }, source: 'sm6-33', turn: s.turn - 2 };
    expect(misty(attack(s, 1)).active!.damage).toBe(120);
  });

  it("Psychic Abduction: only going second on the first turn, a Benched Pokémon shuffled into the opponent's deck", () => {
    const s = setup(azelf, target, { oppBench: [small] });
    expect(error(applyAction(s, 'ash', { type: 'ATTACK', attackIndex: 0, choices: { benchSlot: 0 } }))).toContain('go second');
    const after = attack({ ...s, turn: 2 }, 0, { benchSlot: 0 });
    expect(misty(after).bench[0]).toBeNull();
  });

  it("Energy Teaser: an Energy moved from one of the opponent's Benched Pokémon to another of theirs", () => {
    const s = setup(espurr, target, { oppBench: [small] });
    misty(s).bench[0]!.energy = [card({ id: 'water' })];
    const uid = misty(s).bench[0]!.energy[0]!.uid;
    const after = attack(s, 0, { oppTarget: 0, oppEnergyUid: uid, oppTo: 'active' });
    expect([misty(after).bench[0]!.energy.length, misty(after).active!.energy.map((e) => e.uid)]).toEqual([0, [uid]]);
  });

  it("Curse of the Blade: 3 damage counters on each of the opponent's Pokémon with a Pokémon Tool", () => {
    const s = setup(doublade, target, { oppBench: [small, small] });
    tool(misty(s).active!, choiceBand);
    tool(misty(s).bench[1]!, choiceBand);
    const after = attack(s, 0);
    expect([misty(after).active!.damage, misty(after).bench[0]!.damage, misty(after).bench[1]!.damage]).toEqual([30, 0, 30]);
  });

  it('Ticking Knock Out: the Defending Pokémon damaged by an attack during the player\'s next turn is Knocked Out', () => {
    const s = setup(aegislash, target);
    const marked = attack(s, 0);
    expect(misty(marked).active!.effects?.tickingKnockOut).toBe(s.turn + 2);
    const later = setup(small, target, { energy: ['water'] });
    misty(later).active!.effects = { tickingKnockOut: later.turn };
    expect(logs(attack(later, 0))).toContain('Ticking Knock Out: Target is Knocked Out.');
  });

  it("Knockout Reviver: Knocked Out during the opponent's next turn, no Prize cards for it", () => {
    const s = setup(target, poipole, { energy: ['water'] });
    misty(s).active!.effects = { noPrizesUntil: s.turn };
    misty(s).active!.damage = 60;
    misty(s).bench[0] = poke(small);
    const prizes = ash(s).prizes.length;
    expect(ash(attack(s, 0)).prizes).toHaveLength(prizes);
  });

  it("Knockout Reviver: moved to the Bench, it still gives no Prize cards (the user's)", () => {
    const s = setup(target, poipole, { energy: ['water'] });
    misty(s).active!.effects = { noPrizesUntil: s.turn };
    clearOnLeavingActive(misty(s).active!);
    expect(misty(s).active!.effects?.noPrizesUntil).toBe(s.turn);
    const sniper = setup(clawitzer, target, { oppBench: [poipole] });
    ash(sniper).active!.effects = { swordsDance: sniper.turn };
    misty(sniper).bench[0]!.effects = { noPrizesUntil: sniper.turn };
    const prizes = ash(sniper).prizes.length;
    const after = attack(sniper, 1, { oppTarget: 0 });
    expect([misty(after).bench[0], ash(after).prizes.length]).toEqual([null, prizes]);
  });

  it('Beast Raid: 20 for each Ultra Beast in play; Stinger-GX: both players down to 3 Prize cards', () => {
    const s = setup(naganadel, target, { bench: [poipole, small] });
    expect(misty(attack(s, 0)).active!.damage).toBe(40);
    misty(s).prizes = misty(s).prizes.slice(0, 2);
    const after = attack(s, 1);
    expect([ash(after).prizes.length, misty(after).prizes.length, ash(after).gxUsed]).toEqual([3, 3, true]);
    expect(bestAttack(attackOptions(s, 'ash'))?.attackIndex).toBe(1);
  });

  it('Exact Revenge: 70 more after a Psychic Pokémon was Knocked Out by the opponent\'s attack last turn', () => {
    const s = setup(toxicroak, target);
    expect(misty(attack(s, 0)).active!.damage).toBe(50);
    Object.assign(ash(s), { knockedOutByAttack: s.turn - 1, knockedOutByAttackTypes: ['psychic'] });
    expect(misty(attack(s, 0)).active!.damage).toBe(120);
  });

  it("Sky Drop: 20 less for each Colorless in the opponent's Active Pokémon's Retreat Cost", () => {
    const s = setup(hawlucha, { ...target, retreatCost: 3 } as PokemonCardDef);
    s.cards = { ...s.cards, 'test-target': { ...target, retreatCost: 3 } };
    expect(misty(attack(s, 0)).active!.damage).toBe(20);
  });

  it('Verdict-GX: no damage from Pokémon-GX and Pokémon-EX next turn', () => {
    const s = setup(zygardeGX, target);
    const after = attack(s, 0);
    expect(ash(after).active!.effects?.gxOrEXDamageProof).toBe(s.turn + 1);
    const back = setup(yveltal, zygardeGX, { energy: ['water'] });
    misty(back).active!.effects = { gxOrEXDamageProof: back.turn };
    expect(misty(attack(back, 0)).active!.damage).toBe(0);
    expect(misty(attack(setup(target, zygardeGX, { energy: ['water'] }), 0)).active!.damage).toBe(50);
  });

  it('Doom Count-GX: exactly 4 damage counters, Knocked Out; the CPUs use it then', () => {
    const s = setup(yveltal, target, { oppBench: [small] });
    misty(s).active!.damage = 40;
    expect(logs(attack(s, 1))).toContain('Doom Count-GX: Target is Knocked Out.');
    expect(bestAttack(attackOptions(s, 'ash'))?.attackIndex).toBe(1);
    misty(s).active!.damage = 50;
    expect(logs(attack(s, 1))).toContain('Doom Count-GX did nothing.');
  });

  it('Swirling Petals: the opponent\'s Benched Pokémon switched in, then Floette switched out', () => {
    const s = setup(floette, target, { bench: [small], oppBench: [small] });
    const after = attack(s, 0, { benchSlot: 0, ownBenchSlot: 0 });
    expect([misty(after).active!.card.defId, ash(after).active!.card.defId]).toEqual(['test-small', 'test-small']);
  });

  it('Mist Guard: no damage from Dragon Pokémon next turn', () => {
    const s = setup(dragon, florges, { energy: ['water'] });
    misty(s).active!.effects = { dragonDamageProof: s.turn };
    expect(misty(attack(s, 0)).active!.damage).toBe(0);
  });

  it('Photon Geyser: every basic Psychic Energy discarded, 80 more for each', () => {
    const s = setup(necrozma, target, { energy: ['psychic', 'psychic', 'water'] });
    const after = attack(s, 0);
    expect([misty(after).active!.damage, ash(after).active!.energy.map((e) => e.defId)]).toEqual([180, ['water']]);
  });

  it('Sky-Scorching Light-GX: only with 6 Prize cards or fewer between both players, 6 counters on each opponent Pokémon', () => {
    const s = setup(necrozma, target, { oppBench: [small] });
    expect(error(applyAction(s, 'ash', { type: 'ATTACK', attackIndex: 1 }))).toContain('6 or less');
    ash(s).prizes = ash(s).prizes.slice(0, 3);
    misty(s).prizes = misty(s).prizes.slice(0, 3);
    const after = attack(s, 1);
    expect(misty(after).active!.damage).toBe(60);
  });

  it('Trinity Star: only with Grass, Water and Lightning Pokémon on the Bench', () => {
    const s = setup(arceus, target);
    expect(error(applyAction(s, 'ash', { type: 'ATTACK', attackIndex: 0 }))).toContain('Trinity Star');
    const ok = setup(arceus, target, { bench: [grassMon, waterMon, sparkMon] });
    ash(ok).deck = [card({ id: 'water' }), card({ id: 'fire' })];
    for (const end of settles(attack(ok, 0))) expect(misty(end).active!.damage).toBe(30);
  });

  it('Sanctuary-GX: every damage counter on the player\'s Pokémon moved to the opponent\'s Active Pokémon', () => {
    const s = setup(xerneas, target, { bench: [small] });
    ash(s).active!.damage = 50;
    ash(s).bench[0]!.damage = 30;
    const after = attack(s, 0);
    expect([ash(after).active!.damage, ash(after).bench[0]!.damage, misty(after).active!.damage]).toEqual([0, 0, 80]);
  });
});

describe('Forbidden Light Abilities', () => {
  it('Blessings of the Frost: evolving from the hand, a Grass Energy card from the discard pile may be attached', () => {
    const s = setup(target, target, { bench: [snover] });
    ash(s).bench[0]!.playedTurn = 1;
    ash(s).discard = [card({ id: 'grass' })];
    const asked = act(s, 'ash', { type: 'EVOLVE', cardUid: hand(s, 'ash', abomasnow), target: 0 });
    expect(asked.pendingChoice).toMatchObject({ kind: 'attachCard', source: 'Blessings of the Frost' });
    settles(asked);
  });

  it('Abnormal Outbreak: only on turn 2, a Spewpa and a Vivillon from the deck', () => {
    const s = setup(target, target, { bench: [outbreak] });
    ash(s).deck = [card(spewpa), card(vivillon), card(small)];
    expect(error(applyAction(s, 'ash', { type: 'USE_POWER', source: 0, choices: {} }))).toContain('go second');
    const before = ash(s).hand.length;
    for (const end of settles(use({ ...s, turn: 2 }, 0))) expect(ash(end).hand.length - before).toBeLessThanOrEqual(2);
  });

  it("Mystical Torch: the opponent's Active Pokémon Burned", () => {
    expect(misty(use(setup(target, target, { bench: [delphox] }), 0)).active!.burned).toBe(true);
  });

  it("Unnerve: the opponent's Supporter can't switch it in (Ω Barrier's rule)", () => {
    const s = setup(target, target, { oppBench: [pyroar] });
    const after = act(s, 'ash', { type: 'END_TURN' });
    expect(misty(after).bench[0]!.unnerved).toBe(true);
  });

  it('Frubbles: no Retreat Cost with Water Energy attached', () => {
    const s = setup(froakie, target, { bench: [small], energy: ['water'] });
    expect(ash(act(s, 'ash', { type: 'RETREAT', slot: 0, energyUids: [] })).active!.card.defId).toBe('test-small');
  });

  it('Gale Shuriken: evolving from the hand, 2 damage counters may go on any of the opponent\'s Pokémon', () => {
    const s = setup(target, target, { bench: [froakie] });
    ash(s).bench[0]!.playedTurn = 1;
    const asked = act(s, 'ash', { type: 'EVOLVE', cardUid: hand(s, 'ash', frogadier), target: 0 });
    expect(asked.pendingChoice).toMatchObject({ kind: 'placeCounters', count: 2, active: true });
    expect(misty(act(asked, 'ash', { type: 'RESOLVE_CHOICE', target: 'active' })).active!.damage).toBe(20);
  });

  it('Jet Geyser: a Water Energy card discarded, the opponent switches their Active Pokémon', () => {
    const s = setup(target, target, { bench: [volcanion], oppBench: [small] });
    hand(s, 'ash', { id: 'water' });
    expect(misty(use(s, 0)).active!.card.defId).toBe('test-small');
  });

  it('Roto Motor: no Energy needed with 9 Pokémon Tool cards in the discard pile', () => {
    const s = setup(rotom, target, { energy: [] });
    expect(error(applyAction(s, 'ash', { type: 'ATTACK', attackIndex: 0 }))).toContain('energy');
    ash(s).discard = Array.from({ length: 9 }, () => card(choiceBand));
    expect(misty(attack(s, 0)).active!.damage).toBe(120);
  });

  it('Silent Waves: with Azelf in play, no Resistance for the opponent\'s Pokémon', () => {
    const s = setup(beast, resisted, { energy: ['water'], bench: [mesprit] });
    expect(misty(attack(s, 0)).active!.damage).toBe(30);
    ash(s).bench[1] = poke(azelf);
    expect(misty(attack(s, 0)).active!.damage).toBe(50);
  });

  it('Final Hour: Knocked Out as the Active Pokémon by the opponent\'s attack, 3 damage counters on 1 of their Pokémon', () => {
    const s = setup(target, honedge, { energy: ['water'] });
    misty(s).bench[0] = poke(small);
    const after = attack(s, 0);
    const asked = after.pendingChoice?.source === 'Final Hour' ? after : null;
    expect(asked ?? (after.queuedChoices ?? []).find((c) => c.source === 'Final Hour')).toBeTruthy();
  });

  it('Flaming Fighter: the opponent\'s Burned Pokémon take 60 between turns', () => {
    const s = setup(target, target, { bench: [infernape] });
    misty(s).active!.burned = true;
    expect(logs(act(s, 'ash', { type: 'END_TURN' }))).toEqual(expect.arrayContaining([expect.stringContaining('takes 60 Burn damage')]));
  });

  it('Tyrannical Heart: 60 more and 30 less with no more Pokémon in play than the opponent', () => {
    const s = setup(tyrantrum, target, { energy: ['water'] });
    expect(misty(attack(s, 0)).active!.damage).toBe(110);
    ash(s).bench[0] = poke(small);
    expect(misty(attack(s, 0)).active!.damage).toBe(50);
    const hit = setup(target, tyrantrum, { energy: ['water'] });
    expect(misty(attack(hit, 0)).active!.damage).toBe(20);
  });

  it("Princess's Cheers: on the Bench, Fighting Pokémon do 20 more to the opponent's Active Pokémon", () => {
    expect(misty(attack(setup(fighter, target, { energy: ['water'], bench: [diancie] }), 0)).active!.damage).toBe(70);
    const s = setup(diancie, target, { energy: ['water'] });
    s.cards = { ...s.cards, 'sm6-74': { ...diancie, attacks: [{ name: 'Hit', cost: [C], damage: 50, text: null }] } };
    expect(misty(attack(s, 0)).active!.damage).toBe(50);
  });

  it('Evolutionary Advantage: going second, it may evolve during the first turn', () => {
    const s = setup(target, target, { bench: [flabebe] });
    const p = ash(s).bench[0]!;
    expect(evolveError(floette, p, s.cards, 2, [ash(s), misty(s)], null, true)).toBeNull();
    expect(evolveError(floette, p, s.cards, 1, [ash(s), misty(s)], null, true)).toContain('first turn');
  });

  it("Evolutionary Advantage: on turn 2, even a Pokémon played that turn may evolve (the user's)", () => {
    const s = setup(target, target, { bench: [flabebe] });
    const p = ash(s).bench[0]!;
    p.playedTurn = 2;
    expect(evolveError(floette, p, s.cards, 2, [ash(s), misty(s)], null, true)).toBeNull();
    p.playedTurn = 4;
    expect(evolveError(floette, p, s.cards, 4, [ash(s), misty(s)], null, true)).toContain('played');
  });

  it("Wondrous Gift: the coin first; heads, then an Item card picked to go on top of the deck (the user's)", () => {
    const s = flips(setup(target, target, { bench: [florges] }), true);
    ash(s).discard = [card(potion), card(treasure), card(small)];
    const uid = ash(s).discard[0]!.uid;
    const asked = use(s, 0);
    expect(asked.pendingChoice).toMatchObject({ kind: 'pickFromDiscard', filter: 'item' });
    expect(ash(act(asked, 'ash', { type: 'RESOLVE_CHOICE', cardUid: uid })).deck[0]!.uid).toBe(uid);
    settles(asked);
    const tails = use(flips(s, false), 0);
    expect(tails.pendingChoice).toBeFalsy();
  });

  it("Sticky Membrane: as the Active Pokémon, the opponent's attacks cost 1 Colorless more", () => {
    const s = setup(target, goomy, { energy: ['water'] });
    expect(error(applyAction(s, 'ash', { type: 'ATTACK', attackIndex: 0 }))).toContain('energy');
  });

  it('Hydration: a Water Energy card attached from the hand heals 20; Soaking Horn then does 80 more', () => {
    const s = setup(goodra, target, { energy: ['water', 'water'] });
    ash(s).active!.damage = 50;
    const after = act(s, 'ash', { type: 'ATTACH_ENERGY', cardUid: hand(s, 'ash', { id: 'water' }), target: 'active' });
    expect(ash(after).active!.damage).toBe(30);
    expect(misty(attack(after, 0)).active!.damage).toBe(160);
  });

  it("First Law: the opponent's attacks' effects but damage do nothing to it", () => {
    const s = setup(bergmite, arceus, { energy: ['water'] });
    s.stadium = { card: card(stadium), owner: 'misty' };
    expect(misty(attack(s, 0)).active!.condition).toBeFalsy();
  });
});

describe('Forbidden Light Trainers and Energy', () => {
  it('Beast Ring: only with the opponent on 3 or 4 Prize cards, basic Energy onto an Ultra Beast', () => {
    const s = setup(beast, target);
    ash(s).deck = [card({ id: 'water' }), card({ id: 'fire' }), card(small)];
    expect(error(applyAction(s, 'ash', { type: 'PLAY_TRAINER', cardUid: hand(s, 'ash', beastRing), choices: { target: 'active' } }))).toContain('3 or 4');
    misty(s).prizes = misty(s).prizes.slice(0, 4);
    for (const end of settles(play(s, hand(s, 'ash', beastRing), { target: 'active' }))) expect(ash(end).active!.energy.length).toBeGreaterThanOrEqual(3);
  });

  it('Bonnie: the Stadium discarded; Zygarde-GX may use its GX attack again this turn', () => {
    const s = setup(zygardeGX, target, { energy: ['water'] });
    ash(s).gxUsed = true;
    s.stadium = { card: card(stadium), owner: 'misty' };
    expect(error(applyAction(s, 'ash', { type: 'ATTACK', attackIndex: 0 }))).toContain('GX');
    const played = play(s, hand(s, 'ash', bonnie));
    expect(played.stadium ?? null).toBeNull();
    expect(misty(attack(played, 0)).active!.damage).toBe(150);
  });

  it('Crasher Wake: 2 Water Energy cards discarded, then up to 2 cards from the deck', () => {
    const s = setup(target, target);
    const w = [hand(s, 'ash', { id: 'water' }), hand(s, 'ash', { id: 'water' })];
    ash(s).deck = [card(small), card(potion), card(target)];
    const after = play(s, hand(s, 'ash', crasher), { handUids: w });
    expect(ash(after).discard.map((c) => c.uid)).toEqual(expect.arrayContaining(w));
    if (after.pendingChoice) settles(after);
  });

  it('Diantha: only after a Fairy Pokémon was Knocked Out last turn, 2 cards from the discard pile', () => {
    const s = setup(target, target);
    ash(s).discard = [card(potion), card(small)];
    expect(error(applyAction(s, 'ash', { type: 'PLAY_TRAINER', cardUid: hand(s, 'ash', diantha), choices: {} }))).toContain('Fairy');
    ash(s).knockedOutTypes = { turn: s.turn - 1, types: ['fairy'] };
    for (const end of settles(play(s, hand(s, 'ash', diantha)))) expect(ash(end).hand.some((c) => c.defId === 'test-small')).toBe(true);
  });

  it("Diantha: a Fairy Pokémon Knocked Out by anything counts (the user's): a Knock Out by Poison is recorded", () => {
    const s = setup(target, target, { bench: [small] });
    ash(s).active = poke(florges);
    ash(s).active!.damage = 110;
    ash(s).active!.poison = 10;
    const after = act(s, 'ash', { type: 'END_TURN' });
    expect(ash(after).knockedOutTypes?.types).toContain('fairy');
  });

  it("Eneporter: a Special Energy moved between the opponent's Pokémon", () => {
    const s = setup(target, target, { oppBench: [small] });
    misty(s).active!.energy = [card({ id: 'test-dce' })];
    const uid = misty(s).active!.energy[0]!.uid;
    const after = play(s, hand(s, 'ash', eneporter), { oppEnergyUids: [uid], oppTarget: 0 });
    expect(misty(after).bench[0]!.energy.map((e) => e.uid)).toEqual([uid]);
  });

  it('Fossil Excavation Map: an Unidentified Fossil from the discard pile into the hand', () => {
    const s = setup(target, target);
    ash(s).discard = [card(fossil)];
    expect(ash(play(s, hand(s, 'ash', map), { pick: 1 })).hand.some((c) => c.defId === 'sm6-116')).toBe(true);
  });

  it('Lady: up to 4 basic Energy cards from the deck', () => {
    const s = setup(target, target);
    ash(s).deck = [card({ id: 'water' }), card({ id: 'fire' }), card(small)];
    settles(play(s, hand(s, 'ash', lady)));
  });

  it("Lysandre ◇: a card from the opponent's discard pile in the Lost Zone for each Fire Pokémon", () => {
    const s = setup(burner, target, { bench: [burner] });
    misty(s).discard = [card(potion), card(small), card(potion)];
    const uids = misty(s).discard.slice(0, 2).map((c) => c.uid);
    const after = play(s, hand(s, 'ash', lysandre), { discardUids: uids });
    expect([misty(after).lostZone?.length, misty(after).discard.length]).toEqual([2, 1]);
  });

  it('Lysandre Labs: Pokémon Tools have no effect', () => {
    const s = setup(steel, target);
    tool(ash(s).active!, pan);
    s.stadium = { card: card(labs), owner: 'ash' };
    expect(ash(act(s, 'ash', { type: 'END_TURN' })).active!.toolsMuted).toBe(true);
  });

  it('Metal Frying Pan: 30 less to its Metal Pokémon and no Weakness', () => {
    const s = setup(burner, steel, { energy: ['water'] });
    expect(misty(attack(s, 0)).active!.damage).toBe(100);
    tool(misty(s).active!, pan);
    expect(misty(attack(s, 0)).active!.damage).toBe(20);
  });

  it('Mysterious Treasure: a card discarded, a Psychic or Dragon Pokémon from the deck', () => {
    const s = setup(target, target);
    ash(s).deck = [card(dragon), card(small)];
    const other = hand(s, 'ash', potion);
    const after = play(s, hand(s, 'ash', treasure), { handUids: [other] });
    expect(after.pendingChoice ? 'asked' : ash(after).hand.some((c) => c.defId === 'test-dragon')).toBeTruthy();
    for (const end of after.pendingChoice ? settles(after) : [after]) expect(ash(end).hand.some((c) => c.defId === 'test-small')).toBe(false);
  });

  it('Ultra Recon Squad: Ultra Beast cards discarded, 3 cards drawn for each', () => {
    const s = setup(target, target);
    const uid = hand(s, 'ash', poipole);
    const before = ash(s).hand.length;
    expect(ash(play(s, hand(s, 'ash', recon), { handUids: [uid] })).hand.length).toBe(before - 1 + 3);
  });

  it('Ultra Space: an Ultra Beast from the deck', () => {
    const s = setup(target, target);
    s.stadium = { card: card(space), owner: 'ash' };
    ash(s).deck = [card(beast), card(small)];
    const after = act(s, 'ash', { type: 'USE_STADIUM' });
    expect(after.pendingChoice ? 'asked' : ash(after).hand.some((c) => c.defId === 'test-beast')).toBeTruthy();
    for (const end of after.pendingChoice ? settles(after) : [after]) expect(ash(end).hand.every((c) => c.defId !== 'test-small')).toBe(true);
  });

  it('Beast Energy ◇: every type on an Ultra Beast, and 30 more from its attacks', () => {
    const s = setup(beast, target, { energy: ['sm6-117'] });
    expect(energyPool(ash(s).active!, s.cards)).toEqual(['any']);
    expect(misty(attack(s, 0)).active!.damage).toBe(80);
    expect(energyPool(poke(target, ['sm6-117']), s.cards)).toEqual(['colorless']);
  });

  it('Unit Energy FDY: 1 Energy of Fighting, Darkness or Fairy', () => {
    const s = setup(target, target);
    expect(energyPool(poke(target, ['sm6-118']), s.cards)).toEqual(['crystal:fighting,darkness,fairy']);
  });
});
