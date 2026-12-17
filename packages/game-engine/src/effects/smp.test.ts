import { describe, expect, it } from 'vitest';
import type { CardDef, PokemonCardDef } from '../cards.js';
import { afflictBetweenTurns } from '../engine.js';
import { applyAction, type CardInstance, type GameState, type InPlayPokemon } from '../index.js';
import { act, attack, C, duel, F, FI, flips, G, L, mon, P, settles, W } from './test-kit.js';
import { attackEffect, powerEffect } from './index.js';

const M = 'metal' as const;
const D = 'darkness' as const;

// The SM Black Star Promos (README: Generation 7, step 3): smp's attacks and Abilities. The cards are set up here, keyed as the
// effect tables have them.
const ash = (s: GameState) => s.players.ash!;
const misty = (s: GameState) => s.players.misty!;

const LIB: Record<string, CardDef> = {};
const def = <T extends CardDef>(d: T) => ((LIB[d.id] = d), d);
const power = (name: string) => ({ power: { name, text: '' } });
const GX = { pokemonGX: true };

const snorlax = def(mon('smp-SM05', 'Snorlax-GX', C, 190, [['Collapse', [C, C, C], 80], ['Thunderous Snore', [C], 180]], GX));
const lunala = def(mon('smp-SM103', 'Lunala-GX', P, 230, [['Glide', [C, C], 50], ['Lunar Javelin', [P], 200], ['Requiem-GX', [P], 250]], { stage: 'stage2', evolvesFrom: 'Cosmoem', ...GX }));
const solgaleo = def(mon('smp-SM104', 'Solgaleo-GX', M, 250, [['Turbo Strike', [C], 120], ['Prominence-GX', [C], 0]], { stage: 'stage2', evolvesFrom: 'Cosmoem', ...GX, ...power('Shining Mane') }));
const dawnWings = def(mon('smp-SM106', 'Dawn Wings Necrozma', P, 130, [['Gulf Stream', [P], 20]]));
const duskMane = def(mon('smp-SM107', 'Dusk Mane Necrozma', M, 130, [['Dusk Shot', [M], 0], ['Rusty Claws', [M], 100]]));
const raikou = def(mon('smp-SM121', 'Raikou-GX', L, 170, [['Thunderous Rain-GX', [L], 0]], GX));
const zygarde = def(mon('smp-SM122', 'Zygarde-GX', FI, 180, [['Liberation-GX', [FI], 120]], GX));
const tornadus = def(mon('smp-SM134', 'Tornadus-GX', C, 180, [['Destructive Cyclone-GX', [C], 130]], GX));
const zekrom = def(mon('smp-SM138', 'Zekrom-GX', L, 180, [['Bullet Uppercut', [C], 10]], GX));
const salamence = def(mon('smp-SM139', 'Salamence-GX', 'dragon', 250, [], { stage: 'stage2', evolvesFrom: 'Shelgon', ...GX, ...power('Dragon Lift') }));
const kyurem = def(mon('smp-SM141', 'White Kyurem-GX', 'dragon', 190, [['Raging Blade', [C], 80]], GX));
const pikachu = def(mon('smp-SM157', 'Pikachu', L, 60, [], power('Pika Shield')));
const deoxys = def(mon('smp-SM164', 'Deoxys', P, 110, [['Psycho Boost', [P], 100]], power('Power Suction')));
const ultra = def(mon('smp-SM165', 'Ultra Necrozma', 'dragon', 130, [['Shining Burst', [P], 100]]));
const flareon = def(mon('smp-SM171', 'Flareon-GX', F, 210, [['Heat Stage', [F], 30], ['Bright Flame', [F], 190], ['Power Burner-GX', [F], 20]], { stage: 'stage1', evolvesFrom: 'Eevee', ...GX }));
const vaporeon = def(mon('smp-SM172', 'Vaporeon-GX', W, 210, [['Cure Shower-GX', [W], 0]], { stage: 'stage1', evolvesFrom: 'Eevee', ...GX, ...power('Hydrating Drops') }));
const eevee = def(mon('smp-SM174', 'Eevee-GX', C, 160, [['Boost Dash', [C], 100], ['Joy Maker-GX', [C], 0]], { ...GX, ...power('Ascension DNA') }));
const melmetal = def(mon('smp-SM178', 'Melmetal-GX', M, 220, [['Iron Force-GX', [M], 0]], { stage: 'stage1', evolvesFrom: 'Meltan', ...GX, ...power('Hard Coat') }));
const marowak = def(mon('smp-SM187', 'Alolan Marowak-GX', F, 200, [['Lost Boomerang-GX', [], 0]], { stage: 'stage1', evolvesFrom: 'Cubone', ...GX, ...power('Cursed Body') }));
const sudowoodo = def(mon('smp-SM207', 'Sudowoodo', FI, 110, [['Low Kick', [FI], 20], ['Territorial Strike', [FI], 80]]));
const porygon = def(mon('smp-SM216', 'Porygon-Z-GX', C, 240, [['Abnormal Overheating', [C], 160], ['Critical Error-GX', [C], 0]], { stage: 'stage2', evolvesFrom: 'Porygon2', ...GX, ...power('Troubleshooting') }));
const trevenant = def(mon('smp-SM217', 'Trevenant & Dusknoir-GX', P, 270, [['Night Watch', [P], 150], ['Pale Moon-GX', [P, C], 0]], { ...GX, tagTeam: true }));
const lurantis = def(mon('smp-SM25', 'Lurantis', G, 100, [], { stage: 'stage1', evolvesFrom: 'Fomantis', ...power('Sunny Day') }));
const bewear = def(mon('smp-SM34', 'Bewear-GX', C, 210, [['Big Throw-GX', [C], 0]], { stage: 'stage1', evolvesFrom: 'Stufful', ...GX }));
const tsareena = def(mon('smp-SM56', 'Tsareena-GX', G, 230, [['Side Eye', [G], 0], ['Queen’s Command-GX', [G], 0]], { stage: 'stage2', evolvesFrom: 'Steenee', ...GX }));
const hoOh = def(mon('smp-SM70', 'Shining Ho-Oh', F, 130, [], power('Golden Wing')));
const zoroark = def(mon('smp-SM84', 'Zoroark-GX', D, 210, [['Riotous Beating', [C], 20]], { stage: 'stage1', evolvesFrom: 'Zorua', ...GX, ...power('Trade') }));
const marshadow = def(mon('smp-SM85', 'Marshadow', P, 70, [], power('Let Loose')));
const latias = def(mon('smp-SM87', 'Latias', P, 100, [], power('Flight Support')));
const fini = def(mon('smp-SM92', 'Tapu Fini', W, 120, [['Shining Currents', [W], 60]]));
const latios = def(mon('test-latios', 'Latios', P, 110, [['Hit', [C], 10]], { retreatCost: 2 }));
const target = def(mon('test-target', 'Target', C, 300, [['Hit', [C], 50]]));
const gxTarget = def(mon('test-gx', 'Big-GX', C, 250, [['Hit', [C], 20]], { ...GX, weakness: { type: L, multiplier: 2 } }));
const plain = def(mon('test-plain', 'Plain', C, 200, [['Hit', [C], 20]], { retreatCost: 2 }));
const small = def(mon('test-small', 'Small', C, 40, [['Hit', [C], 10]]));
const weakToFire = def(mon('test-weak', 'Weak', G, 200, [['Hit', [C], 10]], { weakness: { type: F, multiplier: 2 } }));
const grassHitter = def(mon('test-grass', 'Grassy', G, 100, [['Hit', [C], 30]]));
const water = def(mon('test-water', 'Watery', W, 100, [['Hit', [C], 30]]));
def({ id: 'metal', kind: 'energy', name: 'Metal Energy', imageUrl: null, energyType: M, basic: true });
def({ id: 'special-dce', kind: 'energy', name: 'Double Colorless Energy', imageUrl: null, energyType: C, basic: false });
const stadiumCard = def({ id: 'test-stadium', kind: 'trainer', name: 'Some Stadium', imageUrl: null, text: '' });
const item = def({ id: 'test-item', kind: 'trainer', name: 'Some Item', imageUrl: null, text: '' });

let n = 0;
const card = (d: CardDef | { id: string }): CardInstance => ({ uid: `${d.id}-${n++}`, defId: d.id });
const poke = (d: PokemonCardDef, energy: string[] = []): InPlayPokemon => ({ card: card(d), evolvedFrom: [], damage: 0, energy: energy.map((e) => card({ id: e })), playedTurn: 0 });
function setup(attacker: PokemonCardDef, defender: PokemonCardDef, opts: { energy?: string[]; bench?: PokemonCardDef[]; oppBench?: PokemonCardDef[] } = {}): GameState {
  const s = duel('charmander', 'charmander');
  s.cards = { ...s.cards, ...LIB };
  ash(s).active = poke(attacker, opts.energy ?? ['psychic', 'psychic', 'psychic', 'psychic']);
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

describe('SM Black Star Promos attacks', () => {
  it('Thunderous Snore: only while Asleep', () => {
    const s = setup(snorlax, target);
    expect(misty(attack(s, 1)).active!.damage).toBe(0);
    ash(s).active!.condition = 'asleep';
    expect(misty(attack(s, 1)).active!.damage).toBe(180);
  });

  it('Requiem-GX does its damage', () => {
    expect(misty(attack(setup(lunala, target), 2)).active!.damage).toBe(250);
  });

  it('Gulf Stream: 20 more for each damage counter only with exactly 6 Prize cards left', () => {
    const s = setup(dawnWings, target);
    ash(s).active!.damage = 30;
    ash(s).prizes = Array.from({ length: 6 }, () => card({ id: 'water' }));
    expect(misty(attack(s, 0)).active!.damage).toBe(80);
    ash(s).prizes.pop();
    expect(misty(attack(s, 0)).active!.damage).toBe(20);
  });

  it('Dusk Shot: 60 to a Pokémon-GX or -EX only; Rusty Claws: 100 more at the last Prize card', () => {
    const s = setup(duskMane, target, { energy: ['metal', 'metal', 'metal'], oppBench: [gxTarget, plain] });
    const spec = attackEffect('smp-SM107', 'Dusk Shot')!.choices!({ cards: s.cards, attacker: ash(s).active!, defender: misty(s).active!, opponentBench: misty(s).bench, ownBench: ash(s).bench } as never, {});
    expect(spec[0]).toMatchObject({ options: [0] });
    expect(misty(attack(s, 0, { oppTarget: 0 })).bench[0]!.damage).toBe(60);
    misty(s).prizes = [card({ id: 'water' })];
    expect(misty(attack(s, 1)).active!.damage).toBe(200);
  });

  it('Thunderous Rain-GX: 100 to each of the opponent\'s Pokémon with Energy attached', () => {
    const s = setup(raikou, target, { energy: ['lightning'], oppBench: [plain, plain] });
    misty(s).active!.energy = [card({ id: 'water' })];
    misty(s).bench[1]!.energy = [card({ id: 'water' })];
    const after = attack(s, 0);
    expect([misty(after).active!.damage, misty(after).bench[0]!.damage, misty(after).bench[1]!.damage]).toEqual([100, 0, 100]);
  });

  it('Liberation-GX: 120 for each Energy card in the opponent\'s hand', () => {
    const s = setup(zygarde, target, { energy: ['fighting'] });
    misty(s).hand = [card({ id: 'water' }), card({ id: 'fire' }), card(item)];
    expect(misty(attack(s, 0)).active!.damage).toBe(240);
  });

  it('Destructive Cyclone-GX: 130 and every Energy card off the Defending Pokémon', () => {
    const s = setup(tornadus, target);
    misty(s).active!.energy = [card({ id: 'water' }), card({ id: 'water' })];
    const after = attack(s, 0);
    expect([misty(after).active!.damage, misty(after).active!.energy.length]).toEqual([130, 0]);
  });

  it('Bullet Uppercut: 60 more against a Pokémon-GX, Weakness not applied', () => {
    expect(misty(attack(setup(zekrom, gxTarget, { energy: ['lightning'] }), 0)).active!.damage).toBe(70);
    expect(misty(attack(setup(zekrom, target, { energy: ['lightning'] }), 0)).active!.damage).toBe(10);
  });

  it('Raging Blade: 80 more with damage counters on it', () => {
    const s = setup(kyurem, target);
    expect(misty(attack(s, 0)).active!.damage).toBe(80);
    ash(s).active!.damage = 10;
    expect(misty(attack(s, 0)).active!.damage).toBe(160);
  });

  it('Psycho Boost: its base damage is 50 during the player\'s next turn', () => {
    const s = setup(deoxys, target);
    const first = attack(s, 0);
    expect(misty(first).active!.damage).toBe(100);
    const next = { ...structuredClone(first), turn: s.turn + 2, currentPlayer: 'ash', pendingChoice: undefined };
    misty(next).active!.damage = 0;
    expect(misty(attack(next, 0)).active!.damage).toBe(50);
  });

  it('Shining Burst: with 6 or fewer Prize cards left in all, every Energy card discarded and 100 more', () => {
    const s = setup(ultra, target);
    ash(s).prizes = Array.from({ length: 4 }, () => card({ id: 'water' }));
    misty(s).prizes = Array.from({ length: 4 }, () => card({ id: 'water' }));
    expect([misty(attack(s, 0)).active!.damage, ash(attack(s, 0)).active!.energy.length]).toEqual([100, 4]);
    misty(s).prizes = misty(s).prizes.slice(0, 2);
    const burst = attack(s, 0);
    expect([misty(burst).active!.damage, ash(burst).active!.energy.length]).toEqual([200, 0]);
  });

  it('Heat Stage: up to 3 Fire Energy cards from the hand; Power Burner-GX: 20 for each Fire Energy card in the discard pile', () => {
    const s = setup(flareon, target, { energy: ['fire'], bench: [plain] });
    ash(s).hand = [card({ id: 'fire' }), card({ id: 'fire' }), card({ id: 'water' })];
    const asked = attack(s, 0);
    expect(asked.pendingChoice).toMatchObject({ kind: 'attachFromHand', types: ['fire'], count: 3 });
    settles(asked);
    ash(s).discard = [card({ id: 'fire' }), card({ id: 'fire' }), card({ id: 'fire' }), card({ id: 'water' })];
    expect(misty(attack(s, 2)).active!.damage).toBe(60);
  });

  it('Cure Shower-GX heals the player\'s Water Pokémon only', () => {
    const s = setup(vaporeon, target, { energy: ['water'], bench: [water, plain] });
    ash(s).active!.damage = 50;
    ash(s).bench[0]!.damage = 30;
    ash(s).bench[1]!.damage = 30;
    const after = attack(s, 0);
    expect([ash(after).active!.damage, ash(after).bench[0]!.damage, ash(after).bench[1]!.damage]).toEqual([0, 0, 30]);
  });

  it('Iron Force-GX: any number of Metal Energy cards from the discard pile to it', () => {
    const s = setup(melmetal, target, { energy: ['metal'] });
    ash(s).discard = [card({ id: 'metal' }), card({ id: 'metal' }), card({ id: 'water' })];
    // The Metal Energy cards are all the same card: attached at once (the same-card rule).
    const after = attack(s, 0);
    expect([ash(after).active!.energy.length, ash(after).discard.length]).toEqual([3, 1]);
  });

  it('Lost Boomerang-GX: 50 to 2 Pokémon, without Weakness; those Knocked Out go to the Lost Zone', () => {
    const s = setup(marowak, weakToFire, { energy: [], oppBench: [small, plain] });
    const after = attack(s, 0, { benchSlots: [-1, 0] });
    expect([misty(after).active!.damage, misty(after).bench[0], misty(after).bench[1]!.damage]).toEqual([50, null, 0]);
    expect((misty(after).lostZone ?? []).some((c) => c.defId === 'test-small')).toBe(true);
  });

  it('Territorial Strike: nothing without a Stadium of the player\'s in play', () => {
    const s = setup(sudowoodo, target, { energy: ['fighting', 'fighting'] });
    expect(misty(attack(s, 1)).active!.damage).toBe(0);
    s.stadium = { card: card(stadiumCard), owner: 'misty' };
    expect(misty(attack(s, 1)).active!.damage).toBe(0);
    s.stadium = { card: card(stadiumCard), owner: 'ash' };
    expect(misty(attack(s, 1)).active!.damage).toBe(80);
  });

  it('Abnormal Overheating burns it; Critical Error-GX discards up to 10 cards from the deck', () => {
    const s = setup(porygon, target);
    // Tails between turns: it stays Burned.
    expect(ash(attack(flips(s, false), 0)).active!.burned).toBe(true);
    ash(s).deck = [card({ id: 'water' }), card({ id: 'fire' })];
    const asked = attack(s, 1);
    expect(asked.pendingChoice).toMatchObject({ kind: 'pickFromDeck', toDiscard: true, count: 10 });
    settles(asked);
  });

  it('Night Watch: 2 random cards from the opponent\'s hand into their deck; Pale Moon-GX', () => {
    const s = setup(trevenant, target);
    misty(s).hand = [card({ id: 'water' }), card({ id: 'fire' }), card(item)];
    const deck = misty(s).deck.length;
    // 2 of the 3 shuffled in, then the opponent draws for their turn.
    const watched = attack(s, 0);
    expect([misty(watched).active!.damage, misty(watched).hand.length, misty(watched).deck.length]).toEqual([150, 2, deck + 1]);
    misty(s).active!.energy = [card({ id: 'water' })];
    // The cost alone: the Knock Out marked, the Energy kept.
    const moon = attack(setup(trevenant, target, { energy: ['psychic', 'psychic'] }), 1);
    expect(misty(moon).active!.effects?.delayed).toMatchObject({ knockOut: true });
    // An extra Psychic Energy: every Energy card discarded too.
    const s2 = setup(trevenant, target, { energy: ['psychic', 'psychic', 'psychic'] });
    misty(s2).active!.energy = [card({ id: 'water' })];
    expect(misty(attack(s2, 1)).active!.energy.length).toBe(0);
  });

  it('Big Throw-GX discards the Defending Pokémon with every card on it, no Prize card taken', () => {
    const s = setup(bewear, target, { oppBench: [plain] });
    misty(s).active!.energy = [card({ id: 'water' })];
    const prizes = ash(s).prizes.length;
    const after = attack(s, 0);
    expect(misty(after).discard.map((c) => c.defId).sort()).toEqual(['test-target', 'water']);
    expect(ash(after).prizes.length).toBe(prizes);
  });

  it('Side Eye switches in and confuses; Queen\'s Command-GX: the opponent discards 4', () => {
    const s = setup(tsareena, target, { energy: ['grass', 'grass'], oppBench: [plain] });
    const eyed = attack(s, 0, { benchSlot: 0 });
    expect([misty(eyed).active!.card.defId, misty(eyed).active!.condition]).toEqual(['test-plain', 'confused']);
    misty(s).hand = [card({ id: 'water' }), card({ id: 'water' }), card({ id: 'water' }), card({ id: 'water' }), card({ id: 'water' })];
    // The cards are all the same: discarded at once, then the opponent draws for their turn.
    expect(misty(attack(s, 1)).hand.length).toBe(2);
  });

  it('Riotous Beating: 20 for each of the player\'s Pokémon', () => {
    expect(misty(attack(setup(zoroark, target, { bench: [plain, plain] }), 0)).active!.damage).toBe(60);
  });

  it('Shining Currents: 60 more if one of the player\'s Water Pokémon was healed this turn', () => {
    const s = setup(fini, target, { energy: ['water'], bench: [water, plain] });
    expect(misty(attack(s, 0)).active!.damage).toBe(60);
    ash(s).bench[1]!.healedTurn = s.turn;
    expect(misty(attack(s, 0)).active!.damage).toBe(60);
    ash(s).bench[0]!.healedTurn = s.turn;
    expect(misty(attack(s, 0)).active!.damage).toBe(120);
  });

  it("Pikachu SM206's Thunder Shock (its printed name, TCGdex's \"Thundershock\"): 40, and Paralyzed on heads", () => {
    const pikachu = def(mon('smp-SM206', 'Pikachu', L, 70, [['Thunder Shock', [L, C, C], 40]]));
    expect(attackEffect('smp-SM206', 'Thunder Shock')).toBeDefined();
    const s = setup(pikachu, target, { energy: ['lightning', 'lightning', 'lightning'] });
    const after = attack(flips(s, true), 0);
    expect([misty(after).active!.damage, misty(after).active!.condition]).toEqual([40, 'paralyzed']);
    expect(misty(attack(flips(s, false), 0)).active!.condition).toBeFalsy();
  });

  it('the promos reprinted in a later set play as it', () => {
    expect(attackEffect('smp-SM19', 'Revelation Dance')).toBeDefined();
    expect(attackEffect('smp-SM80', 'Eternal Flame-GX')).toBe(attackEffect('sm3-21', 'Eternal Flame-GX'));
    expect(powerEffect('smp-SM33')).toBe(powerEffect('sm2-47'));
    expect(powerEffect('smp-SM50')).toBe(powerEffect('sm2-47'));
    expect(powerEffect('smp-SM77')).toBe(powerEffect('xy10-78'));
    expect(powerEffect('smp-SM178')).toBe(powerEffect('sm2-9'));
  });
});

describe('SM Black Star Promos Abilities', () => {
  it('Shining Mane: the player\'s Pokémon have no Weakness', () => {
    const s = setup(grassHitter, weakToFire, { energy: ['fire'] });
    s.cards = { ...s.cards, 'test-grass': { ...grassHitter, type: F } };
    expect(misty(attack(s, 0)).active!.damage).toBe(60);
    misty(s).bench[0] = poke(solgaleo);
    expect(misty(attack(s, 0)).active!.damage).toBe(30);
  });

  it('Dragon Lift: no Retreat Cost but for Pokémon-GX and Pokémon-EX', () => {
    const s = setup(plain, target, { energy: [], bench: [salamence] });
    expect(applyAction(s, 'ash', { type: 'RETREAT', slot: 0, energyUids: [] }).ok).toBe(true);
    ash(s).active = poke(gxTarget);
    expect(applyAction(s, 'ash', { type: 'RETREAT', slot: 0, energyUids: [] }).ok).toBe(false);
  });

  it('Flight Support: the player\'s Latios have no Retreat Cost', () => {
    const s = setup(latios, target, { energy: [], bench: [latias] });
    expect(applyAction(s, 'ash', { type: 'RETREAT', slot: 0, energyUids: [] }).ok).toBe(true);
    ash(s).active = poke(plain);
    expect(applyAction(s, 'ash', { type: 'RETREAT', slot: 0, energyUids: [] }).ok).toBe(false);
  });

  it('Pika Shield: it can\'t be Paralyzed', () => {
    const s = setup(pikachu, target);
    afflictBetweenTurns(s, 'ash', ash(s).active!, 'paralyzed');
    afflictBetweenTurns(s, 'ash', ash(s).active!, 'confused');
    expect(ash(s).active!.condition).toBe('confused');
    ash(s).active!.condition = null;
    afflictBetweenTurns(s, 'ash', ash(s).active!, 'paralyzed');
    expect(ash(s).active!.condition).toBeNull();
  });

  it('Power Suction: an Energy card from one of the player\'s Pokémon to a Deoxys', () => {
    const s = setup(deoxys, target, { energy: [], bench: [plain] });
    ash(s).bench[0]!.energy = [card({ id: 'special-dce' })];
    const after = use(s, 'active', { from: 0, energyUid: ash(s).bench[0]!.energy[0]!.uid, to: 'active' });
    expect([ash(after).active!.energy.length, ash(after).bench[0]!.energy.length]).toEqual([1, 0]);
    expect(applyAction(after, 'ash', { type: 'USE_POWER', source: 'active', choices: {} }).ok).toBe(false);
  });

  it('Hydrating Drops: 30 healed from the Active Water Pokémon', () => {
    const s = setup(water, target, { bench: [vaporeon] });
    ash(s).active!.damage = 50;
    expect(ash(use(s, 0)).active!.damage).toBe(20);
    ash(s).active = poke(plain);
    ash(s).active!.damage = 50;
    expect(applyAction(s, 'ash', { type: 'USE_POWER', source: 0, choices: {} }).ok).toBe(false);
  });

  it('Ascension DNA: all damage healed, then it evolves with a card that evolves from Eevee', () => {
    const s = setup(eevee, target);
    ash(s).active!.damage = 60;
    const uid = hand(s, 'ash', flareon);
    const after = use(s, 'active', { cardUid: uid });
    expect([ash(after).active!.card.defId, ash(after).active!.damage, ash(after).active!.evolvedFrom.length]).toEqual(['smp-SM171', 0, 1]);
    expect(applyAction({ ...s, turn: 2 }, 'ash', { type: 'USE_POWER', source: 'active', choices: { cardUid: uid } }).ok).toBe(false);
    ash(s).active!.playedTurn = s.turn;
    expect(applyAction(s, 'ash', { type: 'USE_POWER', source: 'active', choices: { cardUid: uid } }).ok).toBe(false);
  });

  it('Troubleshooting: a Special Energy card discarded, 80 healed', () => {
    const s = setup(porygon, target, { energy: ['special-dce', 'psychic'] });
    ash(s).active!.damage = 100;
    const after = use(s, 'active', { energyUid: ash(s).active!.energy[0]!.uid });
    expect([ash(after).active!.damage, ash(after).active!.energy.length, ash(after).discard.length]).toEqual([20, 1, 1]);
    ash(s).active!.energy = [card({ id: 'psychic' })];
    expect(applyAction(s, 'ash', { type: 'USE_POWER', source: 'active', choices: {} }).ok).toBe(false);
  });

  it('Sunny Day: the player\'s Grass and Fire Pokémon do 20 more to the Active Pokémon', () => {
    const s = setup(grassHitter, target, { energy: ['grass'], bench: [lurantis] });
    expect(misty(attack(s, 0)).active!.damage).toBe(50);
    ash(s).active = poke(water, ['water']);
    expect(misty(attack(s, 0)).active!.damage).toBe(30);
  });

  it('Golden Wing: Knocked Out as the Active Pokémon, up to 2 basic Energy cards to the Bench', () => {
    const s = setup(target, hoOh, { energy: ['psychic'], oppBench: [plain] });
    misty(s).active!.energy = [card({ id: 'fire' }), card({ id: 'special-dce' }), card({ id: 'fire' })];
    misty(s).active!.damage = 100;
    const asked = attack(s, 0);
    expect(asked.pendingChoice).toMatchObject({ kind: 'energyGrounding', source: 'Golden Wing', basicOnly: true });
    for (const end of settles(asked)) expect(misty(end).bench[0]!.energy.every((e) => e.defId === 'fire')).toBe(true);
  });

  it('Let Loose: benched from the hand, each player may shuffle their hand into their deck and draw 4', () => {
    const s = setup(target, target);
    ash(s).hand = [card({ id: 'water' })];
    misty(s).hand = Array.from({ length: 7 }, () => card({ id: 'water' }));
    const asked = act(s, 'ash', { type: 'PLAY_BENCH', cardUid: hand(s, 'ash', marshadow), slot: 0 });
    expect(asked.pendingChoice).toMatchObject({ kind: 'mayUse', power: 'letLooseFour' });
    const yes = act(asked, 'ash', { type: 'RESOLVE_CHOICE', count: 0 });
    expect([ash(yes).hand.length, misty(yes).hand.length]).toEqual([4, 4]);
    settles(asked);
  });

  it('Hard Coat, Cursed Body and the other first prints\' Abilities', () => {
    const s = setup(target, melmetal, { energy: ['psychic'] });
    expect(misty(attack(s, 0)).active!.damage).toBe(20);
    expect(misty(attack(setup(target, marowak, { energy: ['psychic'] }), 0)).active!.damage).toBe(50);
    expect(ash(attack(setup(target, marowak, { energy: ['psychic'] }), 0)).active!.condition).toBe('confused');
  });
});
