import { describe, expect, it } from 'vitest';
import type { Attack, CardDef, PokemonCardDef } from '../cards.js';
import { applyAction, type CardInstance, type GameState, type InPlayPokemon } from '../index.js';
import { attackError, attackSituation, usableAttacks } from '../attacks.js';
import { act, attack, C, duel, endTurn, F, FI, flips, G, L, mon, P, settles, tryAttack, W } from './test-kit.js';
import { retreatCost } from '../engine.js';
// Unified Minds (README: Generation 7, step 3): sm11's attacks, Abilities, Trainers and Special Energy, each part in its own block.
// The cards are set up in each block, keyed as the effect tables have them (an SM promo id where sm11's card reprints it).

describe('Unified Minds attacks (1–106)', () => {
  const ash = (s: GameState) => s.players.ash!;
  const misty = (s: GameState) => s.players.misty!;
  const LIB: Record<string, CardDef> = {};
  const def = <T extends CardDef>(d: T) => ((LIB[d.id] = d), d);

  const rowlet = def(mon('sm11-1', 'Rowlet & Alolan Exeggutor-GX', G, 270, [['Super Growth', [], 0], ['Calming Hurricane', [G, G, C], 150], ['Tropical Hour-GX', [G, G, G], 200]], { pokemonGX: true, tagTeam: true }));
  const celebi = def(mon('sm11-4', 'Celebi', G, 80, [['Time Spiral', [G], 0]]));
  const chandelure = def(mon('sm11-30', 'Chandelure', 'fire', 140, [['Spirit Burner', ['fire'], 10]], { stage: 'stage2' }));
  const slowpoke = def(mon('sm11-35', 'Slowpoke & Psyduck-GX', W, 250, [['Ditch and Splash', [W, W], 40], ['Thrilling Times-GX', [W, W], 10]], { pokemonGX: true, tagTeam: true }));
  const froslass = def(mon('sm11-38', 'Froslass', W, 80, [['Spiteful Sigh', [W], 20]], { stage: 'stage1' }));
  const lumineon = def(mon('sm11-40', 'Lumineon', W, 90, [['Neon Trickery', [C, C], 50]], { stage: 'stage1' }));
  const tapuFini = def(mon('smp-SM203', 'Tapu Fini', W, 120, [['Nature Wave', [W, W, C], 100]]));
  const raichu = def(mon('sm11-54', 'Raichu & Alolan Raichu-GX', L, 260, [['Tandem Shock', [L, L, C], 80], ['Lightning Ride-GX', [L, L, C], 150]], { pokemonGX: true, tagTeam: true }));
  const aRaichu = def(mon('sm11-57', 'Alolan Raichu', L, 110, [['Electro Rain', [L], 0]], { stage: 'stage1' }));
  const stunfisk = def(mon('sm11-67', 'Stunfisk', L, 90, [['Trap Bolt', ['fighting'], 30]]));
  const espeon = def(mon('sm11-72', 'Espeon & Deoxys-GX', P, 260, [['Psychic Club', [P, C, C], 10], ['Cross Division-GX', [P, C, C], 0]], { pokemonGX: true, tagTeam: true }));
  const marowak = def(mon('sm11-75', 'Alolan Marowak', P, 120, [['Spirit Smash', [], 0]], { stage: 'stage1' }));
  const latios = def(mon('sm11-78', 'Latios-GX', P, 170, [['Tag Purge', [P, C, C], 120], ['Clear Vision-GX', [P], 0]], { pokemonGX: true }));
  const poipole = def(mon('sm11-102', 'Poipole', P, 70, [['Last Scene', [P, C, C], 50]], { ultraBeast: true }));
  const steelix = def(mon('sm11-104', 'Steelix', 'fighting', 170, [['Gigaton Shake', [C], 220]], { stage: 'stage1' }));
  const sprout = def(mon('test-a-sprout', 'Sprout', G, 60, [['Hit', [C], 10]]));
  const bud = def(mon('test-a-bud', 'Bud', G, 90, [['Hit', [C], 10]], { stage: 'stage1', evolvesFrom: 'Sprout' }));
  const bloom = def(mon('test-a-bloom', 'Bloom', G, 150, [['Hit', [C], 10]], { stage: 'stage2', evolvesFrom: 'Bud' }));
  const ember = def(mon('test-a-ember', 'Ember', 'fire', 60, [['Hit', [C], 10]]));
  const target = def(mon('test-a-target', 'Target', C, 300, [['Hit', [C], 50]]));
  const small = def(mon('test-a-small', 'Small', C, 60, [['Hit', [C], 10]]));
  const evolved = def(mon('test-a-evolved', 'Evolved', C, 200, [['Hit', [C], 50]], { stage: 'stage1', evolvesFrom: 'Small' }));
  const tag = def(mon('test-a-tag', 'Duo-GX', C, 270, [['Hit', [C], 100], ['Duo-GX', [C], 100]], { pokemonGX: true, tagTeam: true }));
  const beast = def(mon('test-a-beast', 'Beast', C, 200, [['Hit', [C], 50]], { ultraBeast: true }));
  const supporter = def({ id: 'sm11-189', kind: 'trainer', name: 'Bug Catcher', imageUrl: null, text: '' } as CardDef);

  let n = 0;
  const card = (d: { id: string }): CardInstance => ({ uid: `${d.id}-a${n++}`, defId: d.id });
  const poke = (d: PokemonCardDef, energy: string[] = []): InPlayPokemon => ({ card: card(d), evolvedFrom: [], damage: 0, energy: energy.map((e) => card({ id: e })), playedTurn: 0 });
  function setup(attacker: PokemonCardDef, defender: PokemonCardDef, opts: { energy?: string[]; bench?: PokemonCardDef[]; oppBench?: PokemonCardDef[] } = {}): GameState {
    const s = duel('charmander', 'charmander');
    s.cards = { ...s.cards, ...LIB };
    ash(s).active = poke(attacker, opts.energy ?? Array(6).fill('psychic'));
    misty(s).active = poke(defender);
    (opts.bench ?? []).forEach((d, i) => (ash(s).bench[i] = poke(d)));
    (opts.oppBench ?? []).forEach((d, i) => (misty(s).bench[i] = poke(d)));
    return s;
  }
  const answer = (s: GameState, player: string, a: object) => {
    const r = applyAction(s, player, { type: 'RESOLVE_CHOICE', ...a } as never);
    if (!r.ok) throw new Error(r.error);
    return r.state;
  };

  it('Super Growth: a Grass Pokémon evolves from the deck, then on to the Stage 2', () => {
    const s = setup(rowlet, target, { bench: [sprout] });
    ash(s).deck = [card(bud), card(bloom), card(small)];
    let after = attack(s, 0);
    expect(after.pendingChoice?.kind).toBe('evolveMany');
    settles(after);
    after = answer(after, 'ash', { cardUid: ash(after).deck.find((c) => c.defId === bud.id)!.uid });
    expect(after.pendingChoice?.kind).toBe('evolveFromDeck');
    after = answer(after, 'ash', { cardUid: ash(after).deck.find((c) => c.defId === bloom.id)!.uid });
    expect(ash(after).bench[0]!.card.defId).toBe(bloom.id);
  });

  it('Super Growth: not a Pokémon put into play this turn', () => {
    const s = setup(rowlet, target, { bench: [sprout] });
    ash(s).bench[0]!.playedTurn = s.turn;
    ash(s).deck = [card(bud)];
    const after = attack(s, 0);
    expect(after.pendingChoice?.kind === 'evolveMany' ? after.pendingChoice : null).toBeTruthy();
    expect(applyAction(after, 'ash', { type: 'RESOLVE_CHOICE', cardUid: ash(after).deck[0]!.uid } as never).ok).toBe(false);
  });

  it('Tropical Hour-GX: with 3 extra Energy, every Energy on the opponent\'s Pokémon shuffled into their deck', () => {
    const s = setup(rowlet, target, { energy: Array(6).fill('grass'), oppBench: [small] });
    misty(s).active!.energy = [card({ id: 'water' }), card({ id: 'water' })];
    misty(s).bench[0]!.energy = [card({ id: 'water' })];
    const after = attack(s, 2);
    const water = [...misty(after).deck, ...misty(after).hand].filter((c) => c.defId === 'water').length;
    expect([misty(after).active!.damage, misty(after).active!.energy.length, misty(after).bench[0]!.energy.length, water, ash(after).gxUsed]).toEqual([200, 0, 0, 3, true]);
    const short = setup(rowlet, target, { energy: Array(5).fill('grass') });
    short.players.misty!.active!.energy = [card({ id: 'water' })];
    expect(misty(attack(short, 2)).active!.energy.length).toBe(1);
  });

  it('Time Spiral: the opponent\'s Evolved Pokémon devolved, the card shuffled into their deck', () => {
    const s = setup(celebi, target, { energy: ['grass'], oppBench: [evolved] });
    misty(s).bench[0]!.evolvedFrom = [card(small)];
    const after = attack(s, 0, { oppTarget: 0 });
    expect([misty(after).bench[0]!.card.defId, misty(after).deck.some((c) => c.defId === evolved.id)]).toEqual([small.id, true]);
  });

  it('Spirit Burner: 60 more for each Pokémon discarded; only those Fire Pokémon may go onto the Bench', () => {
    const s = setup(chandelure, target, { energy: ['fire'] });
    ash(s).discard = [card(ember)];
    ash(s).deck = [card(ember), card(small), card({ id: 'water' }), card(ember), card({ id: 'water' }), card(ember)];
    const after = attack(s, 0);
    expect(misty(after).active!.damage).toBe(190);
    // The 2 Ember discarded are the same card: both go down without a question (the same-card rule); the one already in the discard pile stays.
    expect([ash(after).bench.filter(Boolean).length, ash(after).discard.filter((c) => c.defId === ember.id).length]).toEqual([2, 1]);
  });

  it('Ditch and Splash: 40 for each Supporter card discarded from the hand', () => {
    const s = setup(slowpoke, target, { energy: ['water', 'water'] });
    ash(s).hand = [card(supporter), card(supporter), card({ id: 'water' })];
    const after = attack(s, 0, { amount: 2 });
    expect([misty(after).active!.damage, ash(after).hand.length]).toEqual([80, 1]);
  });

  it('Thrilling Times-GX: a coin, or 10 coins with 6 extra Water Energy', () => {
    const s = flips(setup(slowpoke, target, { energy: ['water', 'water'] }), true);
    expect(misty(attack(s, 1)).active!.damage).toBe(110);
  });

  it('Spiteful Sigh: damage counters on itself, 20 for each', () => {
    const after = attack(setup(froslass, target, { energy: ['water'] }), 0, { amount: 3 });
    expect([ash(after).active!.damage, misty(after).active!.damage]).toEqual([30, 60]);
  });

  it('Neon Trickery: the move is a may', () => {
    const s = setup(lumineon, target, { oppBench: [small] });
    misty(s).active!.energy = [card({ id: 'water' })];
    expect(misty(attack(s, 0, { benchSlot: -1 })).active!.energy.length).toBe(1);
    const moved = attack(s, 0, { benchSlot: 0, defenderEnergyUid: misty(s).active!.energy[0]!.uid });
    expect([misty(moved).active!.energy.length, misty(moved).bench[0]!.energy.length]).toEqual([0, 1]);
  });

  it('Nature Wave: 1 Colorless against an Ultra Beast', () => {
    const s = setup(tapuFini, target, { energy: ['psychic'] });
    expect(attackError(attackSituation(s, ash(s), misty(s)), 0)).not.toBeNull();
    misty(s).bench[0] = poke(beast);
    expect(attackError(attackSituation(s, ash(s), misty(s)), 0)).toBeNull();
  });

  it('Tandem Shock: 80 more and Paralyzed only when it came in from the Bench this turn', () => {
    const s = setup(raichu, target, { energy: ['lightning', 'lightning', 'lightning'] });
    ash(s).turnStartActive = ash(s).active!.card.uid;
    expect(misty(attack(s, 0)).active!.damage).toBe(80);
    ash(s).active!.becameActiveTurn = s.turn;
    const after = attack(s, 0);
    expect([misty(after).active!.damage, misty(after).active!.condition]).toEqual([160, 'paralyzed']);
  });

  it('Electro Rain: 30 for each Lightning Energy discarded, split as the player picks, no Weakness', () => {
    const s = setup(aRaichu, target, { energy: ['lightning', 'lightning', 'lightning'], oppBench: [small] });
    const uids = ash(s).active!.energy.slice(0, 3).map((e) => e.uid);
    const after = attack(s, 0, { energyUids: uids, amount: 1, benchSlots: [0, 0] });
    expect([misty(after).active!.damage, misty(after).bench[0]?.damage ?? 'KO', ash(after).active!.energy.length]).toEqual([30, 'KO', 0]);
  });

  it('Trap Bolt: 30 more against more HP left', () => {
    expect(misty(attack(setup(stunfisk, target, { energy: ['fighting'] }), 0)).active!.damage).toBe(60);
    expect(misty(attack(setup(stunfisk, small, { energy: ['fighting'] }), 0)).active?.damage ?? 'KO').toBe(30);
  });

  it('Psychic Club and Cross Division-GX', () => {
    const s = setup(espeon, target, { bench: [latios, latios] });
    expect(misty(attack(s, 0)).active!.damage).toBe(70);
    expect(attack(s, 1).pendingChoice).toMatchObject({ kind: 'placeCounters', count: 20 });
    const gx = attack(setup(espeon, target, { energy: Array(5).fill('psychic') }), 1);
    expect(gx.pendingChoice).toMatchObject({ kind: 'placeCounters', count: 10 });
    settles(gx, 24);
  });

  it('Spirit Smash: a Pokémon on top does its HP', () => {
    const s = setup(marowak, target);
    misty(s).deck.unshift(card(small));
    expect(misty(attack(s, 0)).active!.damage).toBe(60);
  });

  it('Tag Purge: no damage from TAG TEAM Pokémon next turn; Clear Vision-GX stops the opponent\'s GX attacks for good', () => {
    const s = setup(latios, tag);
    misty(s).active!.energy = [card({ id: 'psychic' })];
    expect(ash(attack(attack(s, 0), 0, undefined, 'misty')).active!.damage).toBe(0);
    const after = attack(setup(latios, tag), 1);
    expect(misty(after).noGXAttacks).toBe(true);
    const theirs = Object.assign(structuredClone(after), { currentPlayer: 'misty' });
    theirs.players.misty!.active!.energy = [card({ id: 'psychic' })];
    expect(tryAttack(theirs, 1, undefined, 'misty').ok).toBe(false);
  });

  it('Last Scene: 130 more when both players have 1 Prize card left', () => {
    const s = setup(poipole, target);
    ash(s).prizes = ash(s).prizes.slice(0, 1);
    misty(s).prizes = misty(s).prizes.slice(0, 1);
    expect(misty(attack(s, 0)).active!.damage).toBe(180);
  });

  it('Gigaton Shake: the player\'s Pokémon can\'t attack on their next turn', () => {
    const after = attack(setup(steelix, target, { energy: ['fighting'] }), 0);
    const next = Object.assign(structuredClone(after), { currentPlayer: 'ash', turn: after.turn + 1 });
    expect(tryAttack(next, 0).ok).toBe(false);
  });
});

describe('Unified Minds Abilities', () => {
  const ash = (s: GameState) => s.players.ash!;
  const misty = (s: GameState) => s.players.misty!;
  const LIB: Record<string, CardDef> = {};
  const def = <T extends CardDef>(d: T) => ((LIB[d.id] = d), d);
  const power = (name: string) => ({ power: { name, text: '' } });

  const swadloon = def(mon('sm11-8', 'Swadloon', G, 200, [['Hit', [C], 10]], { stage: 'stage1', ...power('Swaddling Leaves') }));
  const leavanny = def(mon('sm11-9', 'Leavanny', G, 120, [['Hit', [C], 10]], { stage: 'stage2', ...power('Blanket Weaver') }));
  const amoonguss = def(mon('smp-SM202', 'Amoonguss', G, 100, [['Venoshock', [C, C], 20]], { stage: 'stage1', ...power('Bursting Spores') }));
  const sporer = def(mon('test-p-sporer', 'Foongus', G, 50, [['Spore', [G], 0]]));
  const carracosta = def(mon('sm11-45', 'Carracosta', W, 160, [['Hit', [C], 10]], { stage: 'stage2', ...power('Ancient Custom') }));
  const keldeo = def(mon('sm11-47', 'Keldeo-GX', W, 170, [['Hit', [C], 10]], { pokemonGX: true, ...power('Pure Heart') }));
  const golisopod = def(mon('sm11-51', 'Golisopod', W, 140, [['Hit', [C], 10]], { stage: 'stage1', retreatCost: 2, ...power('Emergency Exit') }));
  const mewtwo = def(mon('sm11-71', 'Mewtwo & Mew-GX', P, 270, [['Miraculous Duo-GX', [P, P, C], 200]], { pokemonGX: true, tagTeam: true, ...power('Perfection') }));
  const latios = def(mon('sm11-78', 'Latios-GX', P, 170, [['Tag Purge', [P, C, C], 120]], { pokemonGX: true, ...power('Power Bind') }));
  const jirachi = def(mon('sm11-79', 'Jirachi-GX', P, 160, [['Hit', [C], 10]], { pokemonGX: true, ...power('Psychic Zone') }));
  const aegislash = def(mon('sm11-95', 'Aegislash', P, 130, [['Trash Slash', [C], 10]], { stage: 'stage2', ...power('Durable Blade') }));
  const garchomp = def(mon('sm11-114', 'Garchomp', 'fighting', 150, [['Hit', [C], 10]], { stage: 'stage2', ...power('Avenging Aura') }));
  const lucario = def(mon('sm11-117', 'Lucario', 'fighting', 120, [['Hit', [C], 10]], { stage: 'stage1', ...power('Tag Coach') }));
  const slaking = def(mon('sm11-170', 'Slaking', C, 180, [['Hit', [C], 10]], { stage: 'stage2', ...power('Counterattack') }));
  const audino = def(mon('sm11-177', 'Audino', C, 90, [['Hit', [C], 10]], power('Hearing')));
  const komala = def(mon('sm11-185', 'Komala', C, 90, [['Hit', [C], 10]], power('Drowsing')));
  const target = def(mon('test-p-target', 'Target', C, 300, [['Hit', [C], 100]]));
  const psychicHitter = def(mon('test-p-psy', 'Psy', P, 300, [['Hit', [C], 50]]));
  const weakToPsy = def(mon('test-p-weak', 'Weak', C, 300, [['Hit', [C], 10]], { weakness: { type: P, multiplier: 2 } }));
  const grassMon = def(mon('test-p-grass', 'Leaf', G, 300, [['Hit', [C], 10]]));
  const gxHitter = def(mon('test-p-gx', 'Big-GX', C, 300, [['Hit', [C], 100]], { pokemonGX: true }));
  const tag = def(mon('test-p-tag', 'Duo-GX', C, 300, [['Hit', [C], 100]], { pokemonGX: true, tagTeam: true }));
  const benchGX = def(mon('test-p-bench-gx', 'Helper-GX', C, 200, [['Borrowed', [C], 70]], { pokemonGX: true }));

  let n = 0;
  const card = (d: { id: string }): CardInstance => ({ uid: `${d.id}-p${n++}`, defId: d.id });
  const poke = (d: PokemonCardDef, energy: string[] = []): InPlayPokemon => ({ card: card(d), evolvedFrom: [], damage: 0, energy: energy.map((e) => card({ id: e })), playedTurn: 0 });
  function setup(mine: PokemonCardDef, theirs: PokemonCardDef, opts: { bench?: PokemonCardDef[]; oppBench?: PokemonCardDef[] } = {}): GameState {
    const s = duel('charmander', 'charmander');
    s.cards = { ...s.cards, ...LIB };
    ash(s).active = poke(mine, Array(3).fill('psychic'));
    misty(s).active = poke(theirs, Array(3).fill('psychic'));
    (opts.bench ?? []).forEach((d, i) => (ash(s).bench[i] = poke(d)));
    (opts.oppBench ?? []).forEach((d, i) => (misty(s).bench[i] = poke(d)));
    return s;
  }
  /** The opponent (misty) attacks ash's Active Pokémon with its first attack. */
  const hitBack = (s: GameState, index = 0) => attack(Object.assign(structuredClone(s), { currentPlayer: 'misty' }), index, undefined, 'misty');

  it('Swaddling Leaves: 30 less; Blanket Weaver: 40 less to Grass Pokémon, only once', () => {
    expect(ash(hitBack(setup(swadloon, target))).active!.damage).toBe(70);
    expect(ash(hitBack(setup(grassMon, target, { bench: [leavanny, leavanny] }))).active!.damage).toBe(60);
  });

  it('Tag Coach: TAG TEAM Pokémon take 20 less', () => {
    expect(ash(hitBack(setup(tag, target, { bench: [lucario] }))).active!.damage).toBe(80);
  });

  it('Pure Heart: nothing from Pokémon-GX', () => {
    expect(ash(hitBack(setup(keldeo, gxHitter))).active!.damage).toBe(0);
    expect(ash(hitBack(setup(keldeo, target))).active!.damage).toBe(100);
  });

  it('Psychic Zone: no Psychic Weakness, either player\'s', () => {
    expect(ash(hitBack(setup(weakToPsy, psychicHitter, { bench: [jirachi] }))).active!.damage).toBe(50);
    expect(ash(hitBack(setup(weakToPsy, psychicHitter))).active!.damage).toBe(100);
  });

  it('Emergency Exit: no Retreat Cost with 2 Energy or fewer', () => {
    const s = setup(golisopod, target);
    expect(retreatCost(ash(s).active!, s.cards, [ash(s), misty(s)], null)).toBe(2);
    ash(s).active!.energy = ash(s).active!.energy.slice(0, 2);
    expect(retreatCost(ash(s).active!, s.cards, [ash(s), misty(s)], null)).toBe(0);
  });

  it('Perfection: the attacks of a Benched Pokémon-GX', () => {
    const s = setup(mewtwo, target, { bench: [benchGX] });
    expect(usableAttacks(ash(s).active!, s.cards, { bench: ash(s).bench, discard: ash(s).discard, sides: [ash(s), misty(s)] }).some((a) => a.attack.name === 'Borrowed')).toBe(true);
  });

  it('Power Bind: no attack with 4 or fewer Pokémon in play', () => {
    const s = setup(latios, target);
    expect(attackError(attackSituation(s, ash(s), misty(s)), 0)).toMatch(/Power Bind/);
  });

  it('Durable Blade: Knocked Out by an attack, it goes into the hand', () => {
    const s = setup(aegislash, target, { bench: [audino] });
    ash(s).active!.damage = 120;
    const after = hitBack(s);
    expect(ash(after).hand.some((c) => c.defId === aegislash.id)).toBe(true);
  });

  it('Avenging Aura: 80 more while behind on Prize cards', () => {
    const s = setup(garchomp, target);
    ash(s).prizes.push(card(target));
    expect(misty(attack(s, 0)).active!.damage).toBe(90);
  });

  it('Counterattack: 4 damage counters on the Attacking Pokémon', () => {
    expect(misty(hitBack(setup(slaking, target))).active!.damage).toBe(40);
  });

  it('Ancient Custom: the opponent\'s Tools do nothing', () => {
    const s = setup(target, carracosta);
    s.cards = { ...s.cards, 'test-p-tool': { id: 'test-p-tool', kind: 'trainer', name: 'Tool', imageUrl: null, text: '' } };
    ash(s).active!.attached = [{ card: card({ id: 'test-p-tool' }), tool: true, until: Infinity }];
    misty(s).active!.attached = [{ card: card({ id: 'test-p-tool' }), tool: true, until: Infinity }];
    const after = act(s, 'ash', { type: 'END_TURN' });
    expect([ash(after).active!.toolsMuted, misty(after).active!.toolsMuted]).toEqual([true, undefined]);
  });

  it('Hearing: a card drawn, only as the Active Pokémon', () => {
    const s = setup(audino, target, { bench: [audino] });
    const hand = ash(s).hand.length;
    expect(ash(act(s, 'ash', { type: 'USE_POWER', source: 'active', choices: {} })).hand.length).toBe(hand + 1);
    expect(applyAction(s, 'ash', { type: 'USE_POWER', source: 0, choices: {} }).ok).toBe(false);
  });

  it('Drowsing: still Asleep between turns, 6 damage counters on the opponent\'s Active Pokémon', () => {
    const s = setup(komala, target);
    ash(s).active!.condition = 'asleep';
    const after = endTurn(s, 'ash');
    expect(misty(after).active!.damage).toBe(ash(after).active!.condition === 'asleep' ? 60 : 0);
  });

  it('Bursting Spores: a Pokémon with Spore played from the hand may leave the opponent Asleep and Poisoned', () => {
    const s = setup(target, target, { bench: [amoonguss] });
    const spore = card(sporer);
    ash(s).hand.push(spore);
    const asked = act(s, 'ash', { type: 'PLAY_BENCH', cardUid: spore.uid, slot: 1 });
    expect(asked.pendingChoice?.kind).toBe('mayUse');
    settles(asked);
    const yes = act(asked, 'ash', { type: 'RESOLVE_CHOICE', count: 0 } as never);
    expect([misty(yes).active!.condition, !!misty(yes).active!.poison]).toEqual(['asleep', true]);
  });
});

describe('Unified Minds attacks (107–185)', () => {
  const D = 'darkness' as const;
  const FI = 'fighting' as const;
  const ash = (s: GameState) => s.players.ash!;
  const misty = (s: GameState) => s.players.misty!;

  const LIB: Record<string, CardDef> = {};
  const def = <T extends CardDef>(d: T) => ((LIB[d.id] = d), d);
  const heracross = def(mon('sm11-107', 'Heracross', FI, 100, [['Turn the Tables', [C], 0]]));
  const medicham = def(mon('sm11-110', 'Medicham', FI, 110, [['Master Strike', [FI, FI], 60]], { stage: 'stage1' }));
  const excadrill = def(mon('sm11-119', 'Excadrill', FI, 120, [['Rototiller', [FI], 0]], { stage: 'stage1' }));
  const terrakion = def(mon('smp-SM205', 'Terrakion', FI, 140, [['Cavern Counter', [FI, C, C], 50]]));
  const meloetta = def(mon('sm11-123', 'Meloetta', FI, 90, [['Tag Cheer', [C], 0]]));
  const umbreon = def(mon('sm11-125', 'Umbreon & Darkrai-GX', D, 270, [['Black Lance', [D, D, C], 150], ['Dark Moon-GX', [C], 0]], { pokemonGX: true, tagTeam: true }));
  const sableyeGX = def(mon('sm11-126', 'Mega Sableye & Tyranitar-GX', D, 280, [['Greedy Crush', [D, D, D, D, C], 210], ['Gigafall-GX', [D, D, D, D, C], 250]], { pokemonGX: true, tagTeam: true }));
  const weavile = def(mon('sm11-132', 'Weavile-GX', D, 200, [['Nocturnal Maneuvers-GX', [C], 0]], { stage: 'stage1', pokemonGX: true }));
  const sableye = def(mon('sm11-133', 'Sableye', D, 80, [['Mirror Gem', [D], 10]]));
  const drapion = def(mon('sm11-134', 'Drapion', D, 140, [['Cross Poison', [C, C, C], 50]], { stage: 'stage1' }));
  const mawile = def(mon('sm11-141', 'Mawile-GX', 'metal', 170, [['Big Eater-GX', [C, C], 0]], { pokemonGX: true }));
  const garchomp = def(mon('sm11-146', 'Garchomp & Giratina-GX', 'dragon', 270, [['GG End-GX', [P, P, FI], 0]], { pokemonGX: true, tagTeam: true }));
  const dragonite = def(mon('sm11-152', 'Dragonite-GX', 'dragon', 250, [['Mach Delivery-GX', [C], 0]], { stage: 'stage2', pokemonGX: true }));
  const latias = def(mon('sm11-153', 'Latias', 'dragon', 120, [['Energy Arrow', [P], 20]]));
  const naganadel = def(mon('sm11-160', 'Naganadel-GX', 'dragon', 210, [['Injection-GX', [L], 0]], { stage: 'stage1', pokemonGX: true }));
  const lickitung = def(mon('sm11-161', 'Lickitung', C, 100, [['Heavy Draw', [C], 0]], { retreatCost: 4 }));
  const kangaskhan = def(mon('sm11-163', 'Kangaskhan', C, 130, [['Tag Impact', [C, C, C, C], 50]]));
  const slakoth = def(mon('sm11-167', 'Slakoth', C, 50, [['Lazy Howl', [C], 0]]));
  const slaking = def(mon('sm11-170', 'Slaking', C, 180, [['Dynamic Swing', [C, C, C, C], 100]], { stage: 'stage2' }));
  const unfezant = def(mon('sm11-176', 'Unfezant', C, 140, [['Downburst', [C, C, C], 90]], { stage: 'stage2' }));
  const tornadus = def(mon('sm11-178', 'Tornadus', C, 120, [['Thunderous Tornado', [C, C, C], 80]]));
  const thundurus = def(mon('test-thundurus', 'Thundurus', L, 120, []));
  const gumshoos = def(mon('sm11-181', 'Gumshoos', C, 100, [['Alert Headbutt', [C, C], 90]], { stage: 'stage1' }));
  const oranguru = def(mon('sm11-182', 'Oranguru', C, 120, [['Sage’s Riddle', [C], 0]]));
  const silvally = def(mon('sm11-184', 'Silvally', C, 130, [['Avenging Heart', [C, C], 30]], { stage: 'stage1' }));
  const target = def(mon('test-target', 'Target', C, 300, [['Hit', [C], 50]]));
  const small = def(mon('test-small', 'Small', C, 60, [['Hit', [C], 10]]));
  const gxTarget = def(mon('test-gx', 'Big-GX', C, 200, [['Hit', [C], 20]], { pokemonGX: true }));
  const waterMon = def(mon('test-water', 'Splash', W, 90, [['Hit', [C], 10]]));
  def({ id: 'darkness', kind: 'energy', name: 'Darkness Energy', imageUrl: null, energyType: D, basic: true });
  def({ id: 'fighting', kind: 'energy', name: 'Fighting Energy', imageUrl: null, energyType: FI, basic: true });
  const belt = def({ id: 'sm11-201', kind: 'trainer', name: 'Karate Belt', imageUrl: null, text: '' });

  let n = 0;
  const card = (d: { id: string }): CardInstance => ({ uid: `${d.id}-b${n++}`, defId: d.id });
  const poke = (d: PokemonCardDef, energy: string[] = []): InPlayPokemon => ({ card: card(d), evolvedFrom: [], damage: 0, energy: energy.map((e) => card({ id: e })), playedTurn: 0 });
  function setup(attacker: PokemonCardDef, defender: PokemonCardDef, opts: { energy?: string[]; bench?: PokemonCardDef[]; oppBench?: PokemonCardDef[] } = {}): GameState {
    const s = duel('charmander', 'charmander');
    s.cards = { ...s.cards, ...LIB };
    ash(s).active = poke(attacker, opts.energy ?? Array(5).fill('psychic'));
    misty(s).active = poke(defender);
    (opts.bench ?? []).forEach((d, i) => (ash(s).bench[i] = poke(d)));
    (opts.oppBench ?? []).forEach((d, i) => (misty(s).bench[i] = poke(d)));
    return s;
  }
  const gx = (turn: number) => ({ attack: { name: 'Smash-GX', cost: [], damage: 0, text: null } as unknown as Attack, source: 'test-gx', turn });

  it('Turn the Tables: only after a GX attack on the opponent\'s last turn, their Active Pokémon shuffled into their deck', () => {
    const s = setup(heracross, target, { oppBench: [small] });
    expect(misty(attack(s, 0)).active?.card.defId).toBe('test-target');
    misty(s).attackedWith = gx(s.turn - 1);
    const after = attack(s, 0);
    expect([misty(after).active?.card.defId ?? misty(after).bench.find(Boolean)?.card.defId, misty(after).deck.some((c) => c.defId === 'test-target')]).toEqual(['test-small', true]);
  });

  it('Master Strike: 60 more with a Karate Belt attached', () => {
    const s = setup(medicham, target, { energy: ['fighting', 'fighting'] });
    expect(misty(attack(s, 0)).active!.damage).toBe(60);
    (ash(s).active!.attached ??= []).push({ card: card(belt), until: Number.MAX_SAFE_INTEGER, tool: true });
    expect(misty(attack(s, 0)).active!.damage).toBe(120);
  });

  it('Rototiller: 4 cards from the discard pile shuffled into the deck', () => {
    const s = setup(excadrill, target, { energy: ['fighting'] });
    ash(s).discard = Array.from({ length: 5 }, () => card(small));
    const uids = ash(s).discard.slice(0, 4).map((c) => c.uid);
    const deck = ash(s).deck.length;
    const after = attack(s, 0, { discardUids: uids });
    expect([ash(after).discard.length, ash(after).deck.length - deck]).toEqual([1, 4]);
  });

  it('Cavern Counter: 150 more with every Benched Pokémon damaged, not with an empty Bench', () => {
    const s = setup(terrakion, target, { energy: ['fighting', 'fighting', 'fighting'] });
    expect(misty(attack(s, 0)).active!.damage).toBe(50);
    ash(s).bench[0] = poke(small);
    ash(s).bench[1] = poke(small);
    ash(s).bench[0]!.damage = 10;
    expect(misty(attack(s, 0)).active!.damage).toBe(50);
    ash(s).bench[1]!.damage = 20;
    expect(misty(attack(s, 0)).active!.damage).toBe(200);
  });

  it('Tag Cheer: an Energy card from the hand to a TAG TEAM Pokémon', () => {
    const s = setup(meloetta, target, { bench: [umbreon] });
    ash(s).hand = [card({ id: 'darkness' })];
    const asked = attack(s, 0, { ownTarget: 0 });
    expect(asked.pendingChoice).toMatchObject({ kind: 'attachFromHand', target: 0 });
    const after = act(asked, 'ash', { type: 'RESOLVE_CHOICE', cardUid: ash(s).hand[0]!.uid });
    expect(ash(after).bench[0]!.energy.map((e) => e.defId)).toEqual(['darkness']);
  });

  it('Black Lance: 60 to a Benched Pokémon-GX', () => {
    const s = setup(umbreon, target, { energy: ['darkness', 'darkness', 'darkness'], oppBench: [small, gxTarget] });
    const after = attack(s, 0, { benchSlot: 1 });
    expect([misty(after).active!.damage, misty(after).bench[1]!.damage]).toEqual([150, 60]);
  });

  it('Dark Moon-GX: no Trainer cards next turn; with 5 extra Darkness Energy, the Active Pokémon is Knocked Out', () => {
    const s = setup(umbreon, target, { energy: ['darkness'], oppBench: [small] });
    const plain = attack(s, 1);
    expect([misty(plain).noTrainersUntil, misty(plain).active!.damage]).toEqual([s.turn + 1, 0]);
    ash(s).active!.energy = Array.from({ length: 6 }, () => card({ id: 'darkness' }));
    const prizes = ash(s).prizes.length;
    expect(ash(attack(s, 1)).prizes.length).toBe(prizes - 1);
  });

  it('Greedy Crush: 1 more Prize card for a Pokémon-GX it Knocks Out, none more for another', () => {
    const s = setup(sableyeGX, gxTarget, { energy: Array(5).fill('darkness'), oppBench: [small] });
    const prizes = ash(s).prizes.length;
    expect(ash(attack(s, 0)).prizes.length).toBe(prizes - 3);
    misty(s).active = poke(small);
    expect(ash(attack(s, 0)).prizes.length).toBe(prizes - 1);
  });

  it('Gigafall-GX: the top 15 cards discarded only with 5 extra Energy', () => {
    const s = setup(sableyeGX, target, { energy: Array(5).fill('darkness') });
    misty(s).deck = Array.from({ length: 20 }, () => card(small));
    expect(misty(attack(s, 1)).discard).toHaveLength(0);
    ash(s).active!.energy = Array.from({ length: 10 }, () => card({ id: 'darkness' }));
    expect(misty(attack(s, 1)).discard).toHaveLength(15);
  });

  it('Nocturnal Maneuvers-GX: Basic Pokémon from the deck onto the Bench', () => {
    const s = setup(weavile, target, { energy: ['darkness'] });
    // The deck's cards are all the same Basic Pokémon: as many as there's room for are put down at once (the same-card rule).
    expect(ash(attack(s, 0)).bench.filter(Boolean)).toHaveLength(5);
  });

  it('Mirror Gem: 8 damage counters on the Attacking Pokémon next turn', () => {
    const s = setup(sableye, target, { energy: ['darkness'] });
    const after = attack(s, 0);
    expect(ash(after).active!.effects).toMatchObject({ spikeArmor: s.turn + 1, spikeArmorCounters: 8 });
  });

  it('Cross Poison: 50 a heads, Poisoned with 2 heads', () => {
    const s = setup(drapion, target);
    const after = attack(flips(s, true, true, false, false), 0);
    expect([misty(after).active!.damage, misty(after).active!.poison]).toEqual([110, expect.anything()]);
    expect(misty(attack(flips(s, true, false, false, false), 0)).active!.poison).toBeFalsy();
  });

  it('Big Eater-GX: every Supporter card in the opponent\'s hand discarded', () => {
    const s = setup(mawile, target);
    misty(s).hand = [card({ id: 'sm11-188' }), card(small), card({ id: 'sm11-188' })];
    s.cards = { ...s.cards, 'sm11-188': { id: 'sm11-188', kind: 'trainer', name: 'Blue’s Tactics', imageUrl: null, text: '' } };
    const after = attack(s, 0);
    expect(misty(after).discard.map((c) => c.defId)).toEqual(['sm11-188', 'sm11-188']);
  });

  it('GG End-GX: one of the opponent\'s Pokémon discarded; 2 with 3 extra Fighting Energy', () => {
    const s = setup(garchomp, target, { energy: ['psychic', 'psychic', 'fighting'], oppBench: [small, gxTarget] });
    const one = attack(s, 0, { oppTarget: 1, oppTo: 0 });
    expect([misty(one).bench.filter(Boolean).length, misty(one).discard.map((c) => c.defId), ash(one).prizes.length]).toEqual([1, ['test-gx'], ash(s).prizes.length]);
    ash(s).active!.energy = [...ash(s).active!.energy, ...Array.from({ length: 3 }, () => card({ id: 'fighting' }))];
    const two = attack(s, 0, { oppTarget: 1, oppTo: 0 });
    expect(misty(two).bench.filter(Boolean)).toHaveLength(0);
  });

  it('Mach Delivery-GX: cards drawn until there are 10', () => {
    const s = setup(dragonite, target);
    ash(s).deck = Array.from({ length: 20 }, () => card(small));
    ash(s).hand = [card(small)];
    expect(ash(attack(s, 0)).hand).toHaveLength(10);
    ash(s).hand = Array.from({ length: 11 }, () => card(small));
    const asked = attack(s, 0);
    expect(asked.pendingChoice).toMatchObject({ kind: 'discardFromHand', upTo: true, drawUntil: 10 });
    settles(asked);
  });

  it('Energy Arrow: 20 for each Energy on the Pokémon picked', () => {
    const s = setup(latias, target, { oppBench: [small] });
    misty(s).bench[0]!.energy = [card({ id: 'psychic' }), card({ id: 'psychic' })];
    expect(misty(attack(s, 0, { oppTarget: 0 })).bench[0]!.damage).toBe(40);
  });

  it('Injection-GX: a card from the opponent\'s discard pile added to their Prize cards', () => {
    const s = setup(naganadel, target, { energy: ['lightning'] });
    misty(s).discard = [card(small)];
    const prizes = misty(s).prizes.length;
    const after = attack(s, 0, { oppDiscardUid: misty(s).discard[0]!.uid });
    expect([misty(after).prizes.length, misty(after).discard.length]).toEqual([prizes + 1, 0]);
  });

  it('Heavy Draw: a card for each Pokémon with a Retreat Cost of 4', () => {
    const s = setup(lickitung, target, { bench: [lickitung, small] });
    const hand = ash(s).hand.length;
    expect(ash(attack(s, 0)).hand.length - hand).toBe(2);
  });

  it('Tag Impact: 50 for each TAG TEAM Pokémon', () => {
    const s = setup(kangaskhan, target, { bench: [umbreon, sableyeGX, small] });
    expect(misty(attack(s, 0)).active!.damage).toBe(100);
  });

  it('Lazy Howl: an Energy card attached from the hand to the Defending Pokémon ends the opponent\'s turn', () => {
    const s = setup(slakoth, target);
    const after = attack(s, 0);
    expect(after.currentPlayer).toBe('misty');
    misty(after).hand.push(card({ id: 'psychic' }));
    const attached = act(after, 'misty', { type: 'ATTACH_ENERGY', cardUid: misty(after).hand.at(-1)!.uid, target: 'active' });
    expect(attached.currentPlayer).toBe('ash');
  });

  it('Dynamic Swing: 100 more if wanted, then 100 more damage taken next turn', () => {
    const s = setup(slaking, target);
    expect(misty(attack(s, 0, { boost: false })).active!.damage).toBe(100);
    const after = attack(s, 0, { boost: true });
    expect([misty(after).active!.damage, ash(after).active!.effects?.takeMore]).toEqual([200, { amount: 100, until: s.turn + 1 }]);
  });

  it('Downburst: every card attached to each Active Pokémon shuffled into its owner\'s deck', () => {
    const s = setup(unfezant, target);
    misty(s).active!.energy = [card({ id: 'psychic' })];
    const after = attack(s, 0, { boost: true });
    expect([ash(after).active!.energy.length, misty(after).active!.energy.length, misty(after).active!.damage]).toEqual([0, 0, 90]);
    expect(ash(attack(s, 0, { boost: false })).active!.energy).toHaveLength(5);
  });

  it('Thunderous Tornado: 20 to each Benched Pokémon with Thundurus on the Bench', () => {
    const s = setup(tornadus, target, { oppBench: [small] });
    expect(misty(attack(s, 0)).bench[0]!.damage).toBe(0);
    ash(s).bench[0] = poke(thundurus);
    expect(misty(attack(s, 0)).bench[0]!.damage).toBe(20);
  });

  it('Alert Headbutt: 30 against a Pokémon-GX', () => {
    expect(misty(attack(setup(gumshoos, gxTarget), 0)).active!.damage).toBe(30);
    expect(misty(attack(setup(gumshoos, target), 0)).active!.damage).toBe(90);
  });

  it("Sage's Riddle: the opponent guesses the face-down Pokémon's type", () => {
    const s = setup(oranguru, target);
    ash(s).hand = [card(waterMon)];
    const asked = attack(s, 0, { amount: 0 });
    expect(asked.pendingChoice).toMatchObject({ kind: 'guess', player: 'misty', draw: 4, answer: 2 });
    const right = act(asked, 'misty', { type: 'RESOLVE_CHOICE', count: 2 });
    // Right: the opponent draws 4 (and 1 more for their turn).
    expect(misty(right).hand.length - misty(asked).hand.length).toBe(5);
    expect(ash(act(asked, 'misty', { type: 'RESOLVE_CHOICE', count: 0 })).hand.length - ash(asked).hand.length).toBe(4);
    settles(asked);
  });

  it('Avenging Heart: 50 more for each Prize card taken on the opponent\'s last turn', () => {
    const s = setup(silvally, target);
    misty(s).prizesTaken = { turn: s.turn - 1, count: 2 };
    expect(misty(attack(s, 0)).active!.damage).toBe(130);
  });
});

describe('Unified Minds Trainers', () => {
  const ash = (s: GameState) => s.players.ash!;
  const misty = (s: GameState) => s.players.misty!;
  const LIB: Record<string, CardDef> = {};
  const def = <T extends CardDef>(d: T) => ((LIB[d.id] = d), d);
  const trainer = (id: string, name: string, extra: object = {}) => def({ id, kind: 'trainer', name, imageUrl: null, text: '', ...extra });

  const target = def(mon('test-t-target', 'Target', C, 300, [['Hit', [C], 50], ['Big', [C], 200]]));
  const fighter = def(mon('test-t-fighter', 'Fighter', FI, 200, [['Punch', [FI, FI], 30]]));
  const flyer = def(mon('test-t-flyer', 'Flyer', C, 200, [['Air Slash', [C], 30]]));
  const tackler = def(mon('test-t-tackler', 'Tackler', C, 200, [['Tackle', [C], 10]]));
  const fossilMon = def(mon('test-t-aero', 'Aerodactyl-GX', FI, 210, [['Hit', [C], 10]], { stage: 'stage1', evolvesFrom: 'Unidentified Fossil', pokemonGX: true }));
  const gx = def(mon('test-t-gx', 'Big-GX', C, 250, [['Hit', [C], 10]], { pokemonGX: true }));
  const tag = def(mon('test-t-tag', 'Duo-GX', C, 270, [['Hit', [C], 10]], { pokemonGX: true, tagTeam: true }));
  const darkBasic = def(mon('test-t-dark', 'Shade', 'darkness', 100, [['Hit', [C], 10]], { retreatCost: 2 }));
  const heavy = def(mon('test-t-heavy', 'Heavy', C, 150, [['Hit', [C], 10]], { retreatCost: 4 }));
  const quizMon = def(mon('test-t-quiz', 'Quizzer', F, 80, [['Ember', [F], 30]]));
  def({ id: 'test-t-dce', kind: 'energy', name: 'Double Colorless Energy', imageUrl: null, energyType: C, amount: 2, basic: false });
  def({ id: 'sm11-213', kind: 'energy', name: 'Weakness Guard Energy', imageUrl: null, energyType: C, basic: false });
  const quizShow = trainer('sm11-186', 'Blaine’s Quiz Show', { supporter: true });
  const blizzard = trainer('sm11-187', 'Blizzard Town');
  const blues = trainer('sm11-188', 'Blue’s Tactics', { supporter: true });
  const channeler = trainer('sm11-190', 'Channeler', { supporter: true });
  const cherish = trainer('sm11-191', 'Cherish Ball');
  const coach = trainer('sm11-192', 'Coach Trainer', { supporter: true });
  const darkCity = trainer('sm11-193', 'Dark City');
  const bell = trainer('sm11-194', 'Ear-Ringing Bell');
  const flyinium = trainer('sm11-195', 'Flyinium Z: Air Slash');
  const bomb = trainer('sm11-196', 'Giant Bomb');
  const hearth = trainer('sm11-197', 'Giant Hearth');
  const greatPotion = trainer('sm11-198', 'Great Potion');
  const grimsley = trainer('sm11-199', 'Grimsley', { supporter: true });
  const hapu = trainer('sm11-200', 'Hapu', { supporter: true });
  const karate = trainer('sm11-201', 'Karate Belt');
  const mistys = trainer('sm11-202', 'Misty’s Favor', { supporter: true });
  const normalium = trainer('sm11-203', 'Normalium Z: Tackle');
  const maniac = trainer('sm11-204', 'Poké Maniac', { supporter: true });
  const lab = trainer('sm11-205', 'Pokémon Research Lab');
  const stamp = trainer('sm11-206', 'Reset Stamp');
  const forest = trainer('sm11-207', 'Slumbering Forest');
  const nav = trainer('sm11-208', 'Stadium Nav');
  const tagSwitch = trainer('sm11-209', 'Tag Switch');
  const uTurn = trainer('sm11-211', 'U-Turn Board');

  let n = 0;
  const card = (d: CardDef | { id: string }): CardInstance => ({ uid: `${d.id}-t${n++}`, defId: d.id });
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
  const tool = (p: InPlayPokemon, d: CardDef) => (p.attached ??= []).push({ card: card(d), until: Number.MAX_SAFE_INTEGER, tool: true });
  const play = (s: GameState, cardUid: string, choices = {}, player = 'ash') => act(s, player, { type: 'PLAY_TRAINER', cardUid, choices });
  const tryPlay = (s: GameState, cardUid: string, choices = {}) => applyAction(s, 'ash', { type: 'PLAY_TRAINER', cardUid, choices });
  const error = (r: ReturnType<typeof applyAction>) => (r.ok ? '' : r.error);

  it("Blaine's Quiz Show: the opponent guesses the Pokémon; wrong, the player draws 4", () => {
    const s = setup(target, target);
    const quizzer = hand(s, 'ash', quizMon);
    const asked = play(s, hand(s, 'ash', quizShow), { handUids: [quizzer] });
    expect(asked.pendingChoice).toMatchObject({ kind: 'guess', player: 'misty', draw: 4 });
    const answer = (asked.pendingChoice as { answer: number }).answer;
    const before = ash(asked).hand.length;
    const wrong = act(asked, 'misty', { type: 'RESOLVE_CHOICE', count: answer === 0 ? 1 : 0 });
    expect(ash(wrong).hand.length).toBe(before + 4);
    for (const end of settles(asked)) expect(end.pendingChoice).toBeUndefined();
  });

  it('Blizzard Town: a Pokémon with 40 HP or less left cannot attack', () => {
    const s = setup(target, target);
    s.stadium = { card: card(blizzard), owner: 'misty' };
    ash(s).active!.damage = 260;
    expect(error(tryAttack(s, 0))).toMatch(/Blizzard Town/);
    ash(s).active!.damage = 250;
    expect(misty(attack(s, 0)).active!.damage).toBe(50);
  });

  it("Blue's Tactics: at the end of the turn, cards drawn until the hand has 8", () => {
    const s = setup(target, target);
    ash(s).hand = [];
    ash(s).deck = Array.from({ length: 15 }, () => card(target));
    const after = play(s, hand(s, 'ash', blues));
    expect(ash(after).hand).toHaveLength(0);
    expect(ash(endTurn(after, 'ash')).hand).toHaveLength(8);
    // An attack ends the turn too.
    expect(ash(attack(after, 0)).hand).toHaveLength(8);
  });

  it('Channeler: removes the effects of attacks on the player and their Pokémon only', () => {
    const s = setup(target, target);
    ash(s).active!.effects = { noAttack: s.turn + 1 };
    misty(s).active!.effects = { noAttack: s.turn + 1 };
    const after = play(s, hand(s, 'ash', channeler));
    expect([ash(after).active!.effects?.noAttack, misty(after).active!.effects?.noAttack]).toEqual([undefined, s.turn + 1]);
    const bare = setup(target, target);
    expect(error(tryPlay(bare, hand(bare, 'ash', channeler)))).toMatch(/no effects of attacks/);
  });

  it('Cherish Ball, Misty’s Favor, Poké Maniac: their searches', () => {
    const s = setup(target, target);
    ash(s).deck = [card(gx), card(heavy), card(target), card(mistys)];
    // The one Pokémon-GX is taken at once (the same-card rule: a search takes the most).
    expect(ash(play(s, hand(s, 'ash', cherish))).hand.some((c) => c.defId === gx.id)).toBe(true);
    // Only Heavy has a Retreat Cost of exactly 4: taken at once.
    const maniacked = play(s, hand(s, 'ash', maniac));
    expect([ash(maniacked).hand.some((c) => c.defId === heavy.id), ash(maniacked).deck.some((c) => c.defId === target.id)]).toEqual([true, true]);
    ash(s).deck.push(card(coach), card(hapu));
    const favoured = play(s, hand(s, 'ash', mistys));
    expect(favoured.pendingChoice).toMatchObject({ filter: 'supporter', count: 3 });
    for (const end of settles(favoured)) expect(ash(end).deck.some((c) => c.defId === heavy.id || c.defId === target.id)).toBe(true);
  });

  it('Coach Trainer: 2 cards, 4 with a TAG TEAM Pokémon Active', () => {
    const s = setup(target, target);
    ash(s).hand = [];
    expect(ash(play(s, hand(s, 'ash', coach))).hand).toHaveLength(2);
    const t = setup(tag, target);
    t.players.ash!.hand = [];
    expect(ash(play(t, hand(t, 'ash', coach))).hand).toHaveLength(4);
  });

  it('Dark City: Basic Darkness Pokémon have no Retreat Cost; U-Turn Board takes 1 off', () => {
    const s = setup(darkBasic, target);
    const stadium = card(darkCity);
    expect(retreatCost(ash(s).active!, s.cards, [ash(s), misty(s)], stadium)).toBe(0);
    expect(retreatCost(ash(s).active!, s.cards, [ash(s), misty(s)], null)).toBe(2);
    tool(ash(s).active!, uTurn);
    expect(retreatCost(ash(s).active!, s.cards, [ash(s), misty(s)], null)).toBe(1);
  });

  it('U-Turn Board: discarded from play, back into the hand', () => {
    const s = setup(target, heavy, { energy: ['psychic'] });
    s.cards = { ...s.cards };
    misty(s).active!.damage = 140;
    misty(s).bench[0] = poke(target);
    tool(misty(s).active!, uTurn);
    // An earlier action notes it as attached; the Knock Out then sends it to the discard pile and back.
    const noted = play(s, hand(s, 'ash', bell), { target: 'active' });
    const after = attack(noted, 0);
    expect(misty(after).hand.some((c) => c.defId === uTurn.id)).toBe(true);
  });

  it('Ear-Ringing Bell: the attacker is Confused; Giant Bomb: 10 counters on 180 or more', () => {
    const s = setup(target, target, { energy: ['psychic'] });
    tool(misty(s).active!, bell);
    expect(ash(attack(s, 0)).active!.condition).toBe('confused');
    const b = setup(target, target, { energy: ['psychic'] });
    tool(misty(b).active!, bomb);
    expect(ash(attack(b, 0)).active!.damage).toBe(0);
    expect(ash(attack(b, 1)).active!.damage).toBe(100);
  });

  it('Giant Bomb: discarded at the end of the opponent’s turn', () => {
    const s = setup(target, target, { energy: ['psychic'] });
    tool(misty(s).active!, bomb);
    const after = endTurn(s, 'ash');
    expect(misty(after).active!.attached ?? []).toHaveLength(0);
  });

  it('Flyinium Z and Normalium Z: their GX attacks for a Pokémon with the named attack', () => {
    const s = setup(flyer, target, { energy: ['psychic', 'psychic', 'psychic', 'psychic'] });
    tool(ash(s).active!, flyinium);
    const after = attack(s, 1);
    expect([misty(after).active!.damage, ash(after).gxUsed, ash(after).active!.effects?.preventAll]).toEqual([180, true, s.turn + 1]);
    const t = setup(tackler, target, { energy: ['psychic', 'psychic', 'psychic', 'psychic'] });
    tool(ash(t).active!, normalium);
    expect(misty(attack(flips(t, true, true, false), 1)).active!.damage).toBe(280);
    const other = setup(target, target);
    tool(ash(other).active!, flyinium);
    expect(error(tryAttack(other, 2))).toBe('Invalid attack');
  });

  it('Giant Hearth: a card discarded, then up to 2 Fire Energy cards', () => {
    const s = setup(target, target);
    s.stadium = { card: card(hearth), owner: 'misty' };
    ash(s).deck = [card({ id: 'fire' }), card({ id: 'fire' }), card({ id: 'fire' }), card(target)];
    hand(s, 'ash', target);
    const asked = act(s, 'ash', { type: 'USE_STADIUM' });
    expect(asked.pendingChoice).toMatchObject({ kind: 'discardFromHand', thenTypedEnergy: 'fire' });
    for (const end of settles(asked)) expect(end.pendingChoice).toBeUndefined();
  });

  it('Great Potion: 50 healed from the Active Pokémon-GX', () => {
    const s = setup(gx, target);
    ash(s).active!.damage = 80;
    expect(ash(play(s, hand(s, 'ash', greatPotion))).active!.damage).toBe(30);
    const plain = setup(target, target);
    plain.players.ash!.active!.damage = 80;
    expect(error(tryPlay(plain, hand(plain, 'ash', greatPotion)))).toMatch(/Pokémon-GX/);
  });

  it("Grimsley: up to 3 damage counters moved between the opponent's Pokémon", () => {
    const s = setup(target, target, { oppBench: [target] });
    misty(s).active!.damage = 50;
    const after = play(s, hand(s, 'ash', grimsley), { oppTarget: 'active', target2: 0, pick: 3 });
    expect([misty(after).active!.damage, misty(after).bench[0]!.damage]).toEqual([20, 30]);
  });

  it('Hapu: 2 of the top 6 into the hand, the rest discarded', () => {
    const s = setup(target, target);
    ash(s).deck = Array.from({ length: 8 }, () => card(target));
    // The cards are all the same: taken at once.
    const after = play(s, hand(s, 'ash', hapu));
    expect([ash(after).deck.length, ash(after).discard.filter((c) => c.defId === target.id).length, ash(after).hand.filter((c) => c.defId === target.id).length]).toEqual([2, 4, 2]);
    ash(s).deck = [card(target), card(gx), card(heavy), card(target), card(target), card(target), card(target)];
    for (const end of settles(play(s, hand(s, 'ash', hapu)))) expect([ash(end).deck.length, ash(end).discard.filter((c) => c.defId !== hapu.id).length]).toEqual([1, 4]);
  });

  it('Karate Belt: 1 Fighting Energy less while behind on Prize cards', () => {
    const s = setup(fighter, target, { energy: ['fighting'] });
    tool(ash(s).active!, karate);
    expect(error(tryAttack(s, 0))).toMatch(/energy/i);
    misty(s).prizes = misty(s).prizes.slice(0, 3);
    expect(misty(attack(s, 0)).active!.damage).toBe(30);
  });

  it('Pokémon Research Lab: Pokémon that evolve from Unidentified Fossil onto the Bench, then the turn ends', () => {
    const s = setup(target, target);
    s.stadium = { card: card(lab), owner: 'misty' };
    ash(s).deck = [card(fossilMon), card(fossilMon), card(target)];
    // The 2 are the same card: both put down at once, then the turn ends.
    const after = act(s, 'ash', { type: 'USE_STADIUM' });
    expect([ash(after).bench.filter((p) => p?.card.defId === fossilMon.id).length, after.currentPlayer]).toEqual([2, 'misty']);
    // With none in the deck, the search finds nothing and the turn still ends.
    ash(s).deck = [card(gx), card(target)];
    const none = act(s, 'ash', { type: 'USE_STADIUM' });
    expect(none.pendingChoice).toMatchObject({ kind: 'pickFromDeck', toBench: true });
    for (const end of settles(none)) expect(end.currentPlayer).toBe('misty');
  });

  it('Reset Stamp: the opponent draws a card for each Prize card left', () => {
    const s = setup(target, target);
    misty(s).hand = Array.from({ length: 7 }, () => card(target));
    misty(s).prizes = misty(s).prizes.slice(0, 2);
    expect(misty(play(s, hand(s, 'ash', stamp))).hand).toHaveLength(2);
  });

  it('Slumbering Forest: 2 coins for an Asleep Pokémon', () => {
    const s = setup(target, target);
    s.stadium = { card: card(forest), owner: 'misty' };
    ash(s).active!.condition = 'asleep';
    expect(ash(endTurn(flips(s, true, false), 'ash')).active!.condition).toBe('asleep');
    expect(ash(endTurn(flips(s, true, true), 'ash')).active!.condition).toBeNull();
  });

  it('Stadium Nav: a Stadium card for each heads', () => {
    const s = setup(target, target);
    ash(s).deck = [card(forest), card(lab), card(target)];
    expect(play(flips(s, true, true), hand(s, 'ash', nav)).pendingChoice).toMatchObject({ filter: 'stadium', count: 2 });
    expect(play(flips(s, false, false), hand(s, 'ash', nav)).pendingChoice).toBeUndefined();
  });

  it('Tag Switch: up to 2 Energy, an amount, from a TAG TEAM Pokémon', () => {
    const s = setup(tag, target, { energy: ['test-t-dce', 'psychic'], bench: [target] });
    const [dce, psychic] = ash(s).active!.energy.map((e) => e.uid);
    const after = play(s, hand(s, 'ash', tagSwitch), { target: 'active', target2: 0, energyUids: [dce, psychic] });
    expect([ash(after).active!.energy.length, ash(after).bench[0]!.energy.length]).toEqual([1, 1]);
  });

  it('Weakness Guard Energy: no Weakness', () => {
    const weak = def(mon('test-t-weak', 'Weak', C, 300, [['Hit', [C], 10]], { weakness: { type: 'psychic', multiplier: 2 } }));
    const psychic = def(mon('test-t-psychic', 'Psy', 'psychic', 100, [['Hit', [C], 50]]));
    const s = setup(psychic, weak, { energy: ['psychic'] });
    expect(misty(attack(s, 0)).active!.damage).toBe(100);
    misty(s).active!.energy.push(card({ id: 'sm11-213' }));
    expect(misty(attack(s, 0)).active!.damage).toBe(50);
  });
});
