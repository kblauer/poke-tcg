import { describe, expect, it } from 'vitest';
import type { CardDef, PokemonCardDef } from '../cards.js';
import { applyAction, type CardInstance, type GameState, type InPlayPokemon } from '../index.js';
import { attackError, attackSituation } from '../attacks.js';
import { garbotoxinStops } from '../powers.js';
import { inPlayDef } from '../status.js';
import { retreatError } from '../engine.js';
import { act, attack, C, duel, endTurn, F, FI, flips, G, L, mon, P, settles, W } from './test-kit.js';

const D = 'darkness' as const;
const Y = 'fairy' as const;
const N = 'dragon' as const;

// Cosmic Eclipse (README: Generation 7, step 3): sm12's attacks, Abilities and Trainers, keyed as the effect tables have them.
const ash = (s: GameState) => s.players.ash!;
const misty = (s: GameState) => s.players.misty!;

const LIB: Record<string, CardDef> = {};
const def = <T extends CardDef>(d: T) => ((LIB[d.id] = d), d);
const trainer = (id: string, name: string, extra: object = {}) => def({ id, kind: 'trainer', name, imageUrl: null, text: '', ...extra });
const power = (name: string) => ({ power: { name, text: '' } });

const sunflora = def(mon('sm12-8', 'Sunflora', G, 90, [['Solar Power', [C, C], 0], ['Solar Beam', [G, C, C], 80]], { stage: 'stage1' }));
const heracross = def(mon('sm12-9', 'Heracross', G, 130, [['Lunge Out', [G], 20], ['Riled Horn', [C, C, C], 50]]));
const cradily = def(mon('sm12-11', 'Cradily', G, 150, [], { stage: 'stage2', ...power('Swaying Strangle') }));
const kricketune = def(mon('sm12-14', 'Kricketune', G, 100, [['Improvisational Performance', [G], 30]], { stage: 'stage1' }));
const buzzwole = def(mon('sm12-21', 'Buzzwole', G, 130, [['Touchdown', [G, C], 60]], { ultraBeast: true, ...power('Beast Boost') }));
const charizard = def(mon('sm12-22', 'Charizard & Braixen-GX', F, 270, [['Brilliant Flare', [F, F, F, C], 180], ['Crimson Flame Pillar-GX', [F], 0]], { pokemonGX: true, tagTeam: true }));
const flareon = def(mon('sm12-25', 'Flareon', F, 110, [], { stage: 'stage1', evolvesFrom: 'Eevee', ...power('Power Cheer') }));
const vaporeon = def(mon('sm12-42', 'Vaporeon', W, 110, [], { stage: 'stage1', evolvesFrom: 'Eevee', ...power('Vitality Cheer') }));
const jolteon = def(mon('sm12-70', 'Jolteon', L, 100, [], { stage: 'stage1', evolvesFrom: 'Eevee', ...power('Speed Cheer') }));
const eeveeGX = def(mon('test-espeon-gx', 'Espeon-GX', P, 200, [['Psybeam', [P, C], 50]], { stage: 'stage1', evolvesFrom: 'Eevee', pokemonGX: true }));
const walrein = def(mon('sm12-52', 'Walrein', W, 160, [['Cold Snap', [W], 60]], { stage: 'stage2' }));
const wishiwashi = def(mon('sm12-62', 'Wishiwashi', W, 180, [], power('Scatter')));
const swoobat = def(mon('sm12-88', 'Swoobat', P, 90, [['Charming Stamp', [P], 0]], { stage: 'stage1' }));
const golurk = def(mon('sm12-90', 'Golurk', P, 140, [['Fist of Antiquity', [C, C], 160]], { stage: 'stage1' }));
const shadowBox = def(mon('sm12-97', 'Mimikyu', P, 70, [], power('Shadow Box')));
const blacephalon = def(mon('sm12-104', 'Blacephalon', P, 110, [['Fireworks Bomb', [P, C], 0]], { ultraBeast: true }));
const flygon = def(mon('sm12-110', 'Flygon-GX', FI, 240, [], { stage: 'stage2', pokemonGX: true, ...power('Dusty Defense') }));
const persian = def(mon('sm12-129', 'Alolan Persian-GX', D, 200, [['Claw Slash', [D, C, C], 120]], { stage: 'stage1', pokemonGX: true, ...power('Smug Face') }));
const guzzlord = def(mon('sm12-136', 'Guzzlord', D, 150, [['Red Banquet', [D], 120]]));
const togepi = def(mon('sm12-143', 'Togepi & Cleffa & Igglybuff-GX', Y, 240, [['Supreme Puff-GX', [Y, Y], 0]], { pokemonGX: true, tagTeam: true }));
const altered = def(mon('sm12-156', 'Arceus & Dialga & Palkia-GX', N, 280, [['Ultimate Ray', [W, 'metal', C], 150], ['Altered Creation-GX', ['metal'], 0]], { pokemonGX: true, tagTeam: true }));
const naganadel = def(mon('sm12-158', 'Naganadel & Guzzlord-GX', N, 280, [['Chaotic Order-GX', [C], 0]], { pokemonGX: true, tagTeam: true }));
const hakamo = def(mon('sm12-162', 'Hakamo-o', N, 80, [], { stage: 'stage1', evolvesFrom: 'Jangmo-o', ...power('Fighter’s Roar') }));
const kommo = def(mon('test-kommo', 'Kommo-o', N, 160, [], { stage: 'stage2', evolvesFrom: 'Hakamo-o' }));
const necrozma = def(mon('sm12-164', 'Ultra Necrozma', N, 110, [['Luster of Downfall', [P, 'metal'], 170]], power('Ultra Burst')));
const silvally = def(mon('sm12-184', 'Silvally-GX', C, 210, [['Silver Knight-GX', [C, C], 0]], { stage: 'stage1', pokemonGX: true }));
const target = def(mon('test-target', 'Target', C, 300, [['Hit', [C], 50]]));
const small = def(mon('test-small', 'Small', C, 60, [['Hit', [C], 10]]));
const gx = def(mon('test-gx', 'Big-GX', C, 250, [['Hit', [C], 20]], { pokemonGX: true }));
const tag = def(mon('test-tag', 'Two & Three-GX', C, 270, [['Hit', [C], 100]], { pokemonGX: true, tagTeam: true }));
const beast = def(mon('test-beast', 'Beast', C, 200, [['Hit', [C], 50]], { ultraBeast: true }));
def({ id: 'metal', kind: 'energy', name: 'Metal Energy', imageUrl: null, energyType: 'metal', basic: true });
def({ id: 'darkness', kind: 'energy', name: 'Darkness Energy', imageUrl: null, energyType: D, basic: true });
def({ id: 'fairy', kind: 'energy', name: 'Fairy Energy', imageUrl: null, energyType: Y, basic: true });
const amulet = trainer('sm12-194', 'Island Challenge Amulet');
const fullForce = trainer('sm12-196', 'Lillie’s Full Force', { supporter: true });
const bellelba = trainer('sm12-186', 'Bellelba & Brycen-Man', { supporter: true });
const clay = trainer('sm12-188', 'Clay', { supporter: true });
const item = trainer('test-item', 'Potion');
const roxie = trainer('sm12-205', 'Roxie', { supporter: true });
const koffing = def(mon('sm12-76', 'Koffing', P, 60, [], power('Blow-Away Bomb')));
const swell = trainer('sm12-187', 'Chaotic Swell');
const otherStadium = trainer('sm9-147', 'Lavender Town');
const will = trainer('sm12-208', 'Will', { supporter: true });
const guzma = trainer('sm3-115', 'Guzma', { supporter: true });
const vibrava = def(mon('sm12-109', 'Vibrava', FI, 80, [['Flap', [FI, C], 40]], { stage: 'stage1', ...power('Obnoxious Whirring') }));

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
const play = (s: GameState, cardUid: string, choices = {}, player = 'ash') => act(s, player, { type: 'PLAY_TRAINER', cardUid, choices });
const error = (r: ReturnType<typeof applyAction>) => (r.ok ? '' : r.error);

describe('Cosmic Eclipse attacks', () => {
  it('Riled Horn: 70 more against a TAG TEAM in play', () => {
    const s = setup(heracross, target, { energy: ['grass', 'grass', 'grass'] });
    expect(misty(attack(s, 1)).active!.damage).toBe(50);
    misty(s).bench[0] = poke(tag);
    expect(misty(attack(s, 1)).active!.damage).toBe(120);
  });

  it('Improvisational Performance: by the hand size', () => {
    const s = setup(kricketune, target, { energy: ['grass'], oppBench: [small] });
    ash(s).hand = [card(small)];
    expect(misty(attack(s, 0)).active!.damage).toBe(130);
    ash(s).hand = Array.from({ length: 6 }, () => card(small));
    expect(misty(attack(s, 0)).bench[0]!.damage).toBe(30);
  });

  it('Solar Power: the next turn, Grass and Fire Pokémon attack for no Energy', () => {
    const s = setup(sunflora, target, { energy: ['grass', 'grass'] });
    const after = attack(s, 0);
    expect(ash(after).solarPowerTurn).toBe(s.turn + 2);
    ash(s).solarPowerTurn = s.turn;
    ash(s).active!.energy = [];
    expect(attackError(attackSituation(s, ash(s), misty(s)), 1)).toBeNull();
  });

  it('Crimson Flame Pillar-GX: 5 basic Energy cards attached; with the extra Energy then, Burned and Confused as the turn ends', () => {
    const s = setup(charizard, target, { energy: ['fire'] });
    ash(s).discard = Array.from({ length: 5 }, () => card({ id: 'fire' }));
    const asked = attack(s, 1);
    for (const end of settles(asked)) {
      // Burned may be cured at once by the Pokémon Checkup's coin.
      expect((end.log ?? []).some((l) => l.text.includes('is Burned and Confused'))).toBe(true);
      expect(misty(end).active!.condition).toBe('confused');
    }
  });

  it('Cold Snap: no Trainer cards next turn, not twice in a row', () => {
    const s = setup(walrein, target, { energy: ['water'] });
    expect(misty(attack(s, 0)).noTrainersUntil).toBe(s.turn + 1);
    ash(s).attackedWith = { attack: walrein.attacks[0]!, source: walrein.id, turn: s.turn - 2 };
    expect(attackError(attackSituation(s, ash(s), misty(s)), 0)).toMatch(/Cold Snap/);
  });

  it('Charming Stamp: the opponent picks any of their Pokémon, the Active one too', () => {
    const s = setup(swoobat, target, { energy: ['psychic'], oppBench: [small] });
    const asked = attack(s, 0);
    expect(asked.pendingChoice).toMatchObject({ kind: 'benchDamage', orActive: true });
    const done = act(asked, 'misty', { type: 'RESOLVE_CHOICE', target: 'active' });
    expect(misty(done).active!.damage).toBe(90);
    settles(asked);
  });

  it('Fist of Antiquity: nothing with a Supporter card in the discard pile', () => {
    const s = setup(golurk, target, { energy: ['psychic', 'psychic'] });
    expect(misty(attack(s, 0)).active!.damage).toBe(160);
    ash(s).discard = [card(fullForce)];
    expect(misty(attack(s, 0)).active!.damage).toBe(0);
  });

  it('Fireworks Bomb: 12 damage counters with the opponent at exactly 3 Prize cards', () => {
    const s = setup(blacephalon, target, { energy: ['psychic', 'psychic'] });
    expect(attack(s, 0).pendingChoice).toMatchObject({ kind: 'placeCounters', count: 4 });
    misty(s).prizes = misty(s).prizes.slice(0, 3);
    expect(attack(s, 0).pendingChoice).toMatchObject({ kind: 'placeCounters', count: 12 });
  });

  it('Red Banquet: 1 more Prize card for a Knock Out', () => {
    const s = setup(guzzlord, small, { energy: ['darkness'], oppBench: [target] });
    const prizes = ash(s).prizes.length;
    expect(ash(attack(s, 0)).prizes.length).toBe(prizes - 2);
  });

  it('Supreme Puff-GX: another turn; with 14 extra Fairy Energy, the Bench shuffled away', () => {
    const s = setup(togepi, target, { energy: ['fairy', 'fairy'], oppBench: [small] });
    const again = attack(s, 0);
    expect([again.currentPlayer, again.turn]).toEqual(['ash', s.turn + 1]);
    ash(s).active!.energy = Array.from({ length: 16 }, () => card({ id: 'fairy' }));
    expect(misty(attack(s, 0)).bench.filter(Boolean)).toHaveLength(0);
  });

  it('Altered Creation-GX: 30 more for the rest of the game, and a Prize card more with an extra Water Energy', () => {
    const s = setup(altered, target, { energy: ['metal', 'water', 'water'] });
    const after = attack(s, 1);
    expect(ash(after).alteredCreation).toEqual({ prize: true });
    ash(s).alteredCreation = { prize: false };
    expect(misty(attack(s, 0)).active!.damage).toBe(180);
  });

  it('Chaotic Order-GX: the Prize cards face up; 2 taken with the extra Psychic and Darkness Energy', () => {
    const s = setup(naganadel, target, { energy: ['psychic'] });
    const plain = attack(s, 0);
    expect(ash(plain).faceUpPrizes).toHaveLength(ash(s).prizes.length);
    ash(s).active!.energy = [card({ id: 'psychic' }), card({ id: 'psychic' }), card({ id: 'darkness' })];
    expect(ash(attack(s, 0)).prizes).toHaveLength(ash(s).prizes.length - 2);
  });

  it('Silver Knight-GX: an Ultra Beast is Knocked Out', () => {
    const s = setup(silvally, beast, { energy: ['psychic', 'psychic'], oppBench: [small] });
    expect(misty(attack(s, 0)).active?.card.defId).not.toBe(beast.id);
  });
});

describe('Cosmic Eclipse Abilities', () => {
  it('Swaying Strangle: an opponent\'s Pokémon with a Special Condition can\'t retreat', () => {
    const s = setup(target, target, { bench: [cradily], oppBench: [small] });
    misty(s).active!.condition = 'confused';
    expect(retreatError(misty(s).active!, s.cards, true, false, [misty(s), ash(s)])).toMatch(/Swaying Strangle/);
  });

  it('Beast Boost: 20 more for each Prize card taken', () => {
    const s = setup(buzzwole, target, { energy: ['grass', 'grass'] });
    ash(s).prizes = ash(s).prizes.slice(0, 4);
    expect(misty(attack(s, 0)).active!.damage).toBe(100);
  });

  it('The Eevee cheers: 30 more, 1 Colorless less, 60 more HP for Pokémon-GX that evolve from Eevee', () => {
    const s = setup(eeveeGX, target, { energy: ['psychic'], bench: [flareon, jolteon, vaporeon] });
    expect(attackError(attackSituation(s, ash(s), misty(s)), 0)).toBeNull();
    expect(misty(attack(s, 0)).active!.damage).toBe(80);
    const after = endTurn(s, 'ash');
    expect(inPlayDef(after.cards, ash(after).active!).hp).toBe(260);
  });

  it('Scatter: damaged at the end of the opponent\'s turn, tails shuffles it into the deck', () => {
    const s = setup(target, target, { oppBench: [wishiwashi] });
    misty(s).bench[0]!.damage = 10;
    expect(misty(endTurn(flips(s, false), 'ash')).bench[0]).toBeNull();
    expect(misty(endTurn(flips(s, true), 'ash')).bench[0]).not.toBeNull();
  });

  it('Shadow Box: a damaged Pokémon-GX has no Abilities', () => {
    const s = setup(target, persian, { bench: [shadowBox] });
    expect(garbotoxinStops(misty(s).active!, [ash(s), misty(s)], s.cards)).toBe(false);
    misty(s).active!.damage = 10;
    expect(garbotoxinStops(misty(s).active!, [ash(s), misty(s)], s.cards)).toBe(true);
  });

  it('Smug Face: nothing from TAG TEAM Pokémon', () => {
    const s = setup(tag, persian, { energy: ['psychic'] });
    expect(misty(attack(s, 0)).active!.damage).toBe(0);
  });

  it('Dusty Defense: 30 less to its player\'s Pokémon while it\'s Active', () => {
    const s = setup(target, flygon, { energy: ['psychic'] });
    expect(misty(attack(s, 0)).active!.damage).toBe(20);
  });

  it("Fighter's Roar: evolves the turn it's played against a Pokémon-GX", () => {
    const s = setup(hakamo, gx);
    ash(s).active!.playedTurn = s.turn;
    const uid = hand(s, 'ash', kommo);
    expect(applyAction(s, 'ash', { type: 'EVOLVE', cardUid: uid, target: 'active' }).ok).toBe(true);
    misty(s).active = poke(target);
    expect(error(applyAction(s, 'ash', { type: 'EVOLVE', cardUid: uid, target: 'active' }))).toMatch(/this turn/);
  });

  it("Obnoxious Whirring: every effect of the opponent's Supporter on it is undone (the user's, #311)", () => {
    // Ash's Guzma switches Misty's Active Vibrava out: the switch is undone on Vibrava, while Ash's own Pokémon is switched.
    const s = setup(target, vibrava, { bench: [small], oppBench: [small] });
    const played = play(s, hand(s, 'ash', guzma), { oppTarget: 0, target: 0 });
    expect([misty(played).active!.card.defId, ash(played).active!.card.defId]).toEqual(['sm12-109', 'test-small']);
    // Without it, Guzma switches the opponent's Active Pokémon.
    const plain = setup(target, small, { bench: [small], oppBench: [target] });
    expect(misty(play(plain, hand(plain, 'ash', guzma), { oppTarget: 0, target: 0 })).active!.card.defId).toBe('test-target');
  });

  it('Ultra Burst: no attack until the opponent has 2 or fewer Prize cards left', () => {
    const s = setup(necrozma, target, { energy: ['psychic', 'metal'] });
    expect(attackError(attackSituation(s, ash(s), misty(s)), 0)).toMatch(/Ultra Burst/);
    misty(s).prizes = misty(s).prizes.slice(0, 2);
    expect(attackError(attackSituation(s, ash(s), misty(s)), 0)).toBeNull();
  });
});

describe('Cosmic Eclipse Trainers', () => {
  it('Island Challenge Amulet: 100 less HP for a Pokémon-GX', () => {
    const s = setup(target, gx);
    (misty(s).active!.attached ??= []).push({ card: card(amulet), until: Number.MAX_SAFE_INTEGER, tool: true });
    const after = endTurn(s, 'ash');
    expect(inPlayDef(after.cards, misty(after).active!).hp).toBe(150);
  });

  it("Lillie's Full Force: 4 drawn; as the turn ends, the hand shuffled down to 2", () => {
    const s = setup(target, target);
    ash(s).hand = [];
    const after = play(s, hand(s, 'ash', fullForce));
    expect(ash(after).hand).toHaveLength(4);
    // The 4 cards are all the same card: put back without a question (the same-card rule).
    const ended = endTurn(after, 'ash');
    expect(ash(ended).hand).toHaveLength(2);
    expect(ash(ended).deck.length).toBe(ash(after).deck.length + 2);
  });

  it('Bellelba & Brycen-Man: 3 discarded from each deck; with 3 cards, Benches down to 3', () => {
    const s = setup(target, target, { bench: [small, small, small, small], oppBench: [small, small, small, small] });
    ash(s).hand = [];
    const uid = hand(s, 'ash', bellelba);
    for (let i = 0; i < 3; i++) hand(s, 'ash', item);
    const asked = play(s, uid, { guess: 1, handUids: ash(s).hand.filter((c) => c.uid !== uid).map((c) => c.uid) });
    expect(misty(asked).discard.length).toBeGreaterThanOrEqual(3);
    for (const end of settles(asked)) expect([ash(end).bench.filter(Boolean).length, misty(end).bench.filter(Boolean).length]).toEqual([3, 3]);
  });

  it('Clay: the Item cards among the top 7 into the hand', () => {
    const s = setup(target, target);
    ash(s).hand = [];
    ash(s).deck = [card(item), card(small), card(item), ...Array.from({ length: 10 }, () => card(small))];
    const after = play(s, hand(s, 'ash', clay));
    expect(ash(after).hand.map((c) => c.defId)).toEqual([item.id, item.id]);
  });

  it('Roxie: 3 cards a Pokémon discarded; Blow-Away Bomb puts a damage counter on each of the opponent\'s Pokémon', () => {
    const s = setup(target, target, { oppBench: [small] });
    ash(s).hand = [];
    const uid = hand(s, 'ash', roxie);
    const k = hand(s, 'ash', koffing);
    const after = play(s, uid, { handUids: [k] });
    expect([ash(after).hand.length, misty(after).active!.damage, misty(after).bench[0]!.damage]).toEqual([3, 10, 10]);
  });

  it('Chaotic Swell: a Stadium played after it is discarded too', () => {
    const s = setup(target, target);
    s.stadium = { card: card(swell), owner: 'misty' };
    const after = play(s, hand(s, 'ash', otherStadium));
    expect([after.stadium, ash(after).discard.some((c) => c.defId === otherStadium.id)]).toEqual([null, true]);
  });

  it('Will: the first coin is heads', () => {
    const s = setup(target, target);
    const after = play(flips(s, false), hand(s, 'ash', will));
    expect(ash(after).willTurn).toBe(s.turn);
  });
});
