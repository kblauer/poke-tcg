import { canPayCost, cardImplemented, isBasicPokemon, isPokemonCard, TRAINER_CPU_ENERGY, TRAINER_CPU_PLAYS, TRAINER_CPU_RULES, type PokemonCardDef } from '@poke-tcg/game-engine';
import { describe, expect, it } from 'vitest';
import { BOSSES, HOENN_ELITE_FOUR, HOENN_GYMS, JOHTO_ELITE_FOUR, JOHTO_GYMS, KALOS_ELITE_FOUR, KALOS_GYMS, SINNOH_ELITE_FOUR, SINNOH_GYMS, slotIds, UNOVA_ELITE_FOUR, UNOVA_GYMS } from './bosses.js';
import { DECK_SIZE, deckErrors, expandDeck, GEN1_DECK_RULES, GEN2_DECK_RULES, GEN3_DECK_RULES, GEN4_DECK_RULES, GEN5_DECK_RULES, GEN6_DECK_RULES, GEN7_DECK_RULES, fillDeck, generateDeck, STARTER_DECK, STARTER_DECKS, STARTER_IDS, takesCopy, trainerFavorites } from './decks.js';
import { GEN2_SETS, GEN3_SETS, GEN4_SETS, GEN5_SETS, GEN6_SETS, GEN7_SETS, nameKey } from './pool.js';
import { rngFrom } from './random.js';
import { catalogDef, GEN2_TEST_POOL, GEN3_TEST_POOL, GEN4_TEST_POOL, GEN5_TEST_POOL, GEN6_TEST_POOL, GEN7_TEST_POOL, TEST_POOL, testDef } from './test-pool.js';

describe('fixed decks', () => {
  it('the starter deck is a legal 60-card deck of cards from the run pool', () => {
    expect(deckErrors(expandDeck(STARTER_DECK), testDef)).toEqual([]);
  });

  it.each(STARTER_IDS)('the %s starter is a legal 60-card deck of implemented cards, its cover in it, no Blastoise', (id) => {
    const { list, cover } = STARTER_DECKS[id];
    const deck = expandDeck(list);
    expect(deckErrors(deck, testDef)).toEqual([]);
    expect(deck.filter((c) => !cardImplemented(testDef(c)))).toEqual([]);
    expect(deck).toContain(cover);
    expect(deck.filter((c) => testDef(c).name === 'Blastoise')).toEqual([]);
  });

  it('a deck holds only 1 of each Shining Pokémon and 1 Miracle Energy', () => {
    const starter = expandDeck(STARTER_DECK);
    const swap = (extra: string[]) => [...starter.slice(0, DECK_SIZE - extra.length), ...extra];
    expect(deckErrors(swap(['neo4-107', 'neo4-107']), catalogDef)).toEqual(['2 copies of Shining Charizard']);
    expect(deckErrors(swap(['neo4-16', 'neo4-16']), catalogDef)).toEqual(['2 copies of Miracle Energy']);
    expect(deckErrors(swap(['neo4-107', 'neo4-16']), catalogDef)).toEqual([]);
  });

  it("takesCopy keeps a trade's card within the copy limits (4 of a name, 1 Shining, 4 Unown)", () => {
    const starter = expandDeck(STARTER_DECK);
    const give = starter.find((id) => testDef(id).kind === 'pokemon')!;
    const name = testDef(give).name;
    const other = starter.find((id) => testDef(id).kind === 'pokemon' && testDef(id).name !== name)!;
    const defs = (id: string) => catalogDef(id);
    // Swapping a card for another print of its own name is always fine; a fifth copy of another name isn't.
    expect(takesCopy(starter, give, testDef(give), defs)).toBe(true);
    const four = [...starter.slice(0, 56), other, other, other, other];
    expect(takesCopy(four, give, testDef(other), defs)).toBe(false);
    expect(takesCopy([...four.slice(0, 59), 'neo4-107'], give, catalogDef('neo4-107'), defs)).toBe(false);
    expect(takesCopy(starter, give, catalogDef('neo4-107'), defs)).toBe(true);
    const unowns = GEN2_TEST_POOL.filter((c) => isBasicPokemon(c.def) && c.def.name.includes('Unown')).map((c) => c.def.id);
    expect(unowns.length).toBeGreaterThan(4);
    const fourUnown = [...starter.slice(0, 56), ...unowns.slice(0, 4)];
    expect(takesCopy(fourUnown, give, catalogDef(unowns[4]!), defs)).toBe(false);
    expect(takesCopy([...fourUnown.slice(0, 59), give], unowns[0]!, catalogDef(unowns[4]!), defs)).toBe(true);
  });

  const johto = new Set<string>([...JOHTO_GYMS, ...JOHTO_ELITE_FOUR, 'johto-lance']);
  const hoenn = new Set<string>([...HOENN_GYMS, ...HOENN_ELITE_FOUR, 'wallace']);
  const sinnoh = new Set<string>([...SINNOH_GYMS, ...SINNOH_ELITE_FOUR, 'cynthia']);
  const unova = new Set<string>([...UNOVA_GYMS.flatMap(slotIds), ...UNOVA_ELITE_FOUR, 'alder']);
  const kalos = new Set<string>([...KALOS_GYMS, ...KALOS_ELITE_FOUR, 'diantha']);
  const kanto = Object.entries(BOSSES).filter(([id]) => !johto.has(id) && !hoenn.has(id) && !sinnoh.has(id) && !unova.has(id) && !kalos.has(id));

  it.each(kanto)("%s's deck is a legal 60-card deck of catalog cards the engine fully implements", (_, b) => {
    const deck = expandDeck(b.deck);
    expect(deckErrors(deck, catalogDef)).toEqual([]);
    expect(deck.filter((id) => !cardImplemented(catalogDef(id)))).toEqual([]);
  });

  it.each([...johto])("%s's deck is a legal 60-card deck of Gen 2 cards the engine fully implements, each evolution with its earlier stage", (id) => {
    const deck = expandDeck(BOSSES[id as keyof typeof BOSSES].deck);
    expect(deckErrors(deck, catalogDef)).toEqual([]);
    expect(deck.filter((c) => !GEN2_SETS.includes(c.split('-')[0]!))).toEqual([]);
    expect(deck.filter((c) => !cardImplemented(catalogDef(c)))).toEqual([]);
    const names = new Set(deck.map((c) => catalogDef(c).name));
    expect(deck.map(catalogDef).filter((d) => isPokemonCard(d) && d.evolvesFrom && !names.has(d.evolvesFrom)).map((d) => d.name)).toEqual([]);
  });

  it.each([...hoenn])("%s's deck is a legal 60-card deck of Gen 3 cards the engine fully implements, each evolution with its earlier stage", (id) => {
    const deck = expandDeck(BOSSES[id as keyof typeof BOSSES].deck);
    expect(deckErrors(deck, catalogDef)).toEqual([]);
    expect(deck.filter((c) => !GEN3_SETS.includes(c.split('-')[0]!))).toEqual([]);
    expect(deck.filter((c) => !cardImplemented(catalogDef(c)))).toEqual([]);
    const names = new Set(deck.map((c) => catalogDef(c).name));
    expect(deck.map(catalogDef).filter((d) => isPokemonCard(d) && d.evolvesFrom && !names.has(d.evolvesFrom)).map((d) => d.name)).toEqual([]);
  });

  it.each([...sinnoh])("%s's deck is a legal 60-card deck of Gen 4 cards the engine fully implements, each evolution with its earlier stage", (id) => {
    const deck = expandDeck(BOSSES[id as keyof typeof BOSSES].deck);
    expect(deckErrors(deck, catalogDef)).toEqual([]);
    expect(deck.filter((c) => !GEN4_SETS.includes(c.split('-')[0]!))).toEqual([]);
    expect(deck.filter((c) => !cardImplemented(catalogDef(c)))).toEqual([]);
    const names = new Set(deck.map((c) => catalogDef(c).name));
    expect(deck.map(catalogDef).filter((d) => isPokemonCard(d) && d.evolvesFrom && !names.has(d.evolvesFrom)).map((d) => d.name)).toEqual([]);
  });

  it.each([...unova])("%s's deck is a legal 60-card deck of Gen 5 cards the engine fully implements, each evolution with its earlier stage, every attack payable", (id) => {
    const deck = expandDeck(BOSSES[id as keyof typeof BOSSES].deck);
    expect(deckErrors(deck, catalogDef)).toEqual([]);
    expect(deck.filter((c) => !GEN5_SETS.includes(c.split('-')[0]!))).toEqual([]);
    expect(deck.filter((c) => !cardImplemented(catalogDef(c)))).toEqual([]);
    const names = new Set(deck.map((c) => catalogDef(c).name));
    expect(deck.map(catalogDef).filter((d) => isPokemonCard(d) && d.evolvesFrom && !names.has(d.evolvesFrom)).map((d) => d.name)).toEqual([]);
    // Every attack's cost is paid by the deck's basic Energy types (Double Colorless only ever pays Colorless).
    const types = new Set(deck.map(catalogDef).flatMap((d) => (d.kind === 'energy' && d.basic !== false ? [d.energyType] : [])));
    const unpaid = deck.map(catalogDef).filter(isPokemonCard).flatMap((d) => d.attacks.filter((a) => a.cost.some((t) => t !== 'colorless' && !types.has(t))).map((a) => `${d.name}: ${a.name}`));
    expect(unpaid).toEqual([]);
  });

  it.each([...kalos])("%s's deck is a legal 60-card deck of Gen 6 cards the engine fully implements, each evolution with its earlier stage (a Restored Pokémon's Fossil), every attack payable", (id) => {
    const deck = expandDeck(BOSSES[id as keyof typeof BOSSES].deck);
    expect(deckErrors(deck, catalogDef)).toEqual([]);
    expect(deck.filter((c) => !GEN6_SETS.includes(c.split('-')[0]!))).toEqual([]);
    expect(deck.filter((c) => !cardImplemented(catalogDef(c)))).toEqual([]);
    const names = new Set(deck.map((c) => catalogDef(c).name));
    expect(deck.map(catalogDef).filter((d) => isPokemonCard(d) && d.evolvesFrom && !names.has(d.evolvesFrom)).map((d) => d.name)).toEqual([]);
    // Every attack's cost is paid by the deck's basic Energy types (Double Colorless only ever pays Colorless).
    const types = new Set(deck.map(catalogDef).flatMap((d) => (d.kind === 'energy' && d.basic !== false ? [d.energyType] : [])));
    const unpaid = deck.map(catalogDef).filter(isPokemonCard).flatMap((d) => d.attacks.filter((a) => a.cost.some((t) => t !== 'colorless' && !types.has(t))).map((a) => `${d.name}: ${a.name}`));
    expect(unpaid).toEqual([]);
    // Enough Basic Pokémon to open with (a Restored Pokémon isn't one).
    expect(deck.filter((c) => isBasicPokemon(catalogDef(c))).length).toBeGreaterThanOrEqual(8);
  });
});

describe('generateDeck', () => {
  const decks = Array.from({ length: 200 }, (_, seed) => generateDeck(TEST_POOL, rngFrom(seed)));

  it('builds legal 60-card decks with at least 8 Basic Pokémon', () => {
    for (const deck of decks) {
      expect(deckErrors(deck, testDef)).toEqual([]);
      expect(deck.filter((id) => isBasicPokemon(testDef(id))).length).toBeGreaterThanOrEqual(8);
    }
  });

  it('has 16–24 Pokémon, 12–16 Trainers and 20–28 Energy', () => {
    for (const deck of decks) {
      const defs = deck.map(testDef);
      const pokemon = defs.filter(isPokemonCard).length;
      const energy = defs.filter((d) => d.kind === 'energy').length;
      expect(pokemon).toBeGreaterThanOrEqual(16);
      expect(pokemon).toBeLessThanOrEqual(24);
      expect(60 - pokemon - energy).toBeGreaterThanOrEqual(12);
      expect(60 - pokemon - energy).toBeLessThanOrEqual(16);
      expect(energy).toBeGreaterThanOrEqual(20);
      expect(energy).toBeLessThanOrEqual(28);
    }
  });

  it("every Pokémon's attacks can be paid for with the deck's Energy", () => {
    for (const deck of decks) {
      const energy = deck.filter((id) => testDef(id).kind === 'energy').map((id, n) => ({ uid: `e${n}`, defId: id }));
      const cards = Object.fromEntries(deck.map((id) => [id, testDef(id)]));
      for (const d of new Set(deck.map(testDef).filter(isPokemonCard))) {
        const p = { card: { uid: 'p', defId: d.id }, evolvedFrom: [], damage: 0, energy, playedTurn: 0 };
        for (const a of (d as PokemonCardDef).attacks) expect(canPayCost(p, a, cards), `${d.name}: ${a.name}`).toBe(true);
      }
    }
  });

  it("with a type (a Gym Trainer's gym), most of the Energy is that type", () => {
    for (const type of ['fighting', 'water', 'lightning', 'grass', 'psychic', 'fire'] as const) {
      for (let seed = 0; seed < 20; seed++) {
        const deck = generateDeck(TEST_POOL, rngFrom(seed), { type }).map(testDef);
        expect(deckErrors(deck.map((d) => d.id), testDef)).toEqual([]);
        const energy = deck.filter((d) => d.kind === 'energy' && d.basic !== false);
        expect(energy.filter((d) => d.kind === 'energy' && d.energyType === type).length, `${type} seed ${seed}`).toBeGreaterThanOrEqual(energy.length / 2);
      }
    }
  });

  it('is the same deck for the same seed', () => {
    expect(generateDeck(TEST_POOL, rngFrom(42))).toEqual(generateDeck(TEST_POOL, rngFrom(42)));
  });

  it("holds only Trainers and special Energy the Trainer CPU plays, in a Trainer CPU's deck, in every generation", () => {
    const plays = new Set([...TRAINER_CPU_PLAYS, ...TRAINER_CPU_RULES, ...TRAINER_CPU_ENERGY, 'doublecolorlessenergy']);
    for (const [pool, rules] of [[TEST_POOL, GEN1_DECK_RULES], [GEN2_TEST_POOL, GEN2_DECK_RULES], [GEN3_TEST_POOL, GEN3_DECK_RULES], [GEN4_TEST_POOL, GEN4_DECK_RULES], [GEN5_TEST_POOL, GEN5_DECK_RULES], [GEN6_TEST_POOL, GEN6_DECK_RULES], [GEN7_TEST_POOL, GEN7_DECK_RULES]] as const) {
      for (let seed = 0; seed < 100; seed++) {
        for (const d of generateDeck(pool, rngFrom(seed), { rules, difficulty: 'trainer' }).map(catalogDef)) {
          if (d.kind === 'trainer' || (d.kind === 'energy' && d.basic === false)) expect(plays, d.name).toContain(nameKey(d.name));
        }
      }
    }
  });

  it("gives a gym leader's deck its disruption Trainers too", () => {
    const names = (difficulty: 'trainer' | 'gymLeader') => new Set(Array.from({ length: 50 }, (_, seed) => generateDeck(TEST_POOL, rngFrom(seed), { difficulty })).flat().map((id) => testDef(id).name));
    expect(names('gymLeader')).toContain('Energy Removal');
    expect(names('trainer')).not.toContain('Energy Removal');
  });
});

describe('trainer decks suit their name', () => {
  it("reads the trainer's class from their name", () => {
    expect(trainerFavorites('Swimmer Luis')).toContain('Tentacruel');
    expect(trainerFavorites('Bird Keeper Sebastian')).toContain('Pidgeot');
    expect(trainerFavorites('Cooltrainer Mary')).toBeUndefined();
  });

  it.each(['Swimmer Luis', 'Bug Catcher Rick', 'Hiker Marcos', 'Bird Keeper Sebastian', 'Psychic Tyron'])("%s's decks are legal, and nearly all their favourite Pokémon", (trainer) => {
    const favorites = trainerFavorites(trainer)!;
    for (let seed = 0; seed < 30; seed++) {
      const deck = generateDeck(TEST_POOL, rngFrom(seed), { favorites });
      expect(deckErrors(deck, testDef)).toEqual([]);
      // A line counts when its top card is a favourite (Abra → Kadabra counts, through Kadabra).
      const pokemon = deck.map(testDef).filter(isPokemonCard);
      const tops = pokemon.filter((d) => favorites.includes(d.name));
      const inFavoriteLine = pokemon.filter((d) => favorites.includes(d.name) || tops.some((t) => t.evolvesFrom === d.name || pokemon.some((m) => m.evolvesFrom === d.name && t.evolvesFrom === m.name)));
      expect(inFavoriteLine.length / pokemon.length, `${trainer} seed ${seed}`).toBeGreaterThanOrEqual(0.75);
    }
  });
});

describe('generateDeck for Gen 2', () => {
  const gen2Def = (id: string) => GEN2_TEST_POOL.find((c) => c.def.id === id)!.def;
  const decks = Array.from({ length: 100 }, (_, seed) => generateDeck(GEN2_TEST_POOL, rngFrom(seed), { rules: GEN2_DECK_RULES }));

  it("builds legal 60-card decks of Gen 2's cards only, with Gen 2's basic Energy and Trainers", () => {
    for (const deck of decks) {
      expect(deckErrors(deck, gen2Def)).toEqual([]);
      expect(deck.filter((id) => !GEN2_SETS.includes(id.split('-')[0]!))).toEqual([]);
      expect(deck.filter((id) => gen2Def(id).kind === 'trainer').length).toBeGreaterThanOrEqual(12);
    }
  });

  it("builds a Gym Trainer's deck from their gym's favourites when its type has no basic Energy", () => {
    const deck = generateDeck(GEN2_TEST_POOL, rngFrom(3), { favorites: BOSSES.falkner.gym.favorites, rules: GEN2_DECK_RULES });
    const names = new Set(deck.map((id) => gen2Def(id).name));
    expect(BOSSES.falkner.gym.favorites.filter((n) => names.has(n)).length).toBeGreaterThanOrEqual(3);
  });
});

describe('generateDeck for Gen 3', () => {
  const gen3Def = (id: string) => GEN3_TEST_POOL.find((c) => c.def.id === id)!.def;
  const decks = Array.from({ length: 100 }, (_, seed) => generateDeck(GEN3_TEST_POOL, rngFrom(seed), { rules: GEN3_DECK_RULES }));

  it("builds legal 60-card decks of Gen 3's cards only (the EX sets), with Gen 3's basic Energy and Trainers", () => {
    for (const deck of decks) {
      expect(deckErrors(deck, gen3Def)).toEqual([]);
      expect(deck.filter((id) => !GEN3_SETS.includes(id.split('-')[0]!))).toEqual([]);
      expect(deck.filter((id) => gen3Def(id).kind === 'trainer').length).toBeGreaterThanOrEqual(12);
    }
  });

  it("builds a Gym Trainer's deck from their gym's favourites when its type has no basic Energy (Norman's Normal)", () => {
    const deck = generateDeck(GEN3_TEST_POOL, rngFrom(3), { favorites: BOSSES.norman.gym.favorites, rules: GEN3_DECK_RULES });
    const names = new Set(deck.map((id) => gen3Def(id).name));
    expect(BOSSES.norman.gym.favorites.filter((n) => names.has(n)).length).toBeGreaterThanOrEqual(3);
  });
});

describe('generateDeck for Gen 4', () => {
  const gen4Def = (id: string) => GEN4_TEST_POOL.find((c) => c.def.id === id)!.def;
  const decks = Array.from({ length: 100 }, (_, seed) => generateDeck(GEN4_TEST_POOL, rngFrom(seed), { rules: GEN4_DECK_RULES }));

  it("builds legal 60-card decks of Gen 4's cards only (Diamond & Pearl to HGSS), with Gen 4's basic Energy and Trainers", () => {
    for (const deck of decks) {
      expect(deckErrors(deck, gen4Def)).toEqual([]);
      expect(deck.filter((id) => !GEN4_SETS.includes(id.split('-')[0]!))).toEqual([]);
      expect(deck.filter((id) => gen4Def(id).kind === 'trainer').length).toBeGreaterThanOrEqual(12);
    }
  });

  it("builds a Gym Trainer's deck of their gym's type, Byron's Metal too (Gen 4 prints basic Metal Energy)", () => {
    for (let seed = 0; seed < 20; seed++) {
      const deck = generateDeck(GEN4_TEST_POOL, rngFrom(seed), { type: BOSSES.byron.gym.type, rules: GEN4_DECK_RULES });
      expect(deckErrors(deck, gen4Def)).toEqual([]);
      // Its basic Energy is all Metal (a line's earlier stages can be another type: Scyther under Scizor).
      expect(new Set(deck.filter((id) => gen4Def(id).kind === 'energy' && (gen4Def(id) as { basic?: boolean }).basic !== false))).toEqual(new Set(['dp1-130']));
    }
  });
});

describe('generateDeck for Gen 5', () => {
  const gen5Def = (id: string) => GEN5_TEST_POOL.find((c) => c.def.id === id)!.def;
  const decks = Array.from({ length: 100 }, (_, seed) => generateDeck(GEN5_TEST_POOL, rngFrom(seed), { rules: GEN5_DECK_RULES }));

  it("builds legal 60-card decks of Gen 5's cards only (the Black & White series), with Gen 5's basic Energy and Trainers", () => {
    for (const deck of decks) {
      expect(deckErrors(deck, gen5Def)).toEqual([]);
      expect(deck.filter((id) => !GEN5_SETS.includes(id.split('-')[0]!))).toEqual([]);
      expect(deck.filter((id) => gen5Def(id).kind === 'trainer').length).toBeGreaterThanOrEqual(12);
      // Dragon Pokémon have no basic Energy of their own: random decks leave their Dragon prints out.
      expect(deck.map(gen5Def).filter((d) => isPokemonCard(d) && d.type === 'dragon')).toEqual([]);
    }
  });

  // A line takes one print a stage at random, and a Dragon print can't be paid for, so Drayden's favourites come up only
  // through their Colorless and Darkness prints: some of his Gym Trainer's decks have none (a Dragon deck needs the
  // generator to pay a line's two Energy types: not done yet).
  it.each(['lenora', 'skyla', 'drayden'] as const)("builds %s's Gym Trainer a deck of the gym's favourites (a type with no basic Energy)", (id) => {
    const { favorites } = BOSSES[id].gym;
    let total = 0;
    for (let seed = 0; seed < 20; seed++) {
      const deck = generateDeck(GEN5_TEST_POOL, rngFrom(seed), { favorites, rules: GEN5_DECK_RULES });
      expect(deckErrors(deck, gen5Def)).toEqual([]);
      const names = new Set(deck.map((c) => gen5Def(c).name));
      const liked = favorites.filter((n) => names.has(n)).length;
      if (id !== 'drayden') expect(liked, `${id} seed ${seed}`).toBeGreaterThanOrEqual(1);
      total += liked;
    }
    expect(total / 20, id).toBeGreaterThanOrEqual(1);
  });
});

describe('generateDeck for Gen 6', () => {
  const gen6Def = (id: string) => GEN6_TEST_POOL.find((c) => c.def.id === id)!.def;
  const decks = (['trainer', 'gymLeader'] as const).flatMap((difficulty) => Array.from({ length: 100 }, (_, seed) => generateDeck(GEN6_TEST_POOL, rngFrom(seed), { rules: GEN6_DECK_RULES, difficulty })));

  it("builds legal 60-card decks of Gen 6's cards only (the XY series), with Gen 6's basic Energy and Trainers", () => {
    for (const deck of decks) {
      expect(deckErrors(deck, gen6Def)).toEqual([]);
      expect(deck.filter((id) => !GEN6_SETS.includes(id.split('-')[0]!))).toEqual([]);
      expect(deck.filter((id) => gen6Def(id).kind === 'trainer').length).toBeGreaterThanOrEqual(12);
    }
  });

  it('puts Mega Evolutions and Pokémon BREAK in some decks, each with the Pokémon it evolves from', () => {
    const stages = new Set(decks.flat().map(gen6Def).flatMap((d) => (isPokemonCard(d) ? [d.stage] : [])));
    expect(stages).toContain('mega');
    expect(stages).toContain('break');
    for (const deck of decks) {
      const names = new Set(deck.map((c) => gen6Def(c).name));
      expect(deck.map(gen6Def).filter((d) => isPokemonCard(d) && d.evolvesFrom && !names.has(d.evolvesFrom)).map((d) => d.name)).toEqual([]);
    }
  });
});

describe('generateDeck for Gen 7', () => {
  const gen7Def = (id: string) => GEN7_TEST_POOL.find((c) => c.def.id === id)!.def;
  const decks = (['trainer', 'gymLeader'] as const).flatMap((difficulty) => Array.from({ length: 100 }, (_, seed) => generateDeck(GEN7_TEST_POOL, rngFrom(seed), { rules: GEN7_DECK_RULES, difficulty })));

  it("builds legal 60-card decks of Gen 7's cards only (the Sun & Moon series), with Gen 7's basic Energy and Trainers", () => {
    for (const deck of decks) {
      expect(deckErrors(deck, gen7Def)).toEqual([]);
      expect(deck.filter((id) => !GEN7_SETS.includes(id.split('-')[0]!))).toEqual([]);
      expect(deck.filter((id) => gen7Def(id).kind === 'trainer').length).toBeGreaterThanOrEqual(12);
    }
  });

  it('puts Pokémon-GX and TAG TEAM Pokémon-GX in some decks, and no Prism Star (◇) card in any', () => {
    const names = decks.flat().map((id) => gen7Def(id).name);
    expect(names.some((n) => n.endsWith('-GX') && !n.includes(' & '))).toBe(true);
    expect(names.some((n) => n.endsWith('-GX') && n.includes(' & '))).toBe(true);
    expect(names.filter((n) => n.endsWith(' ◇'))).toEqual([]);
  });
});

describe('fillDeck (the deck builder\'s Auto-fill)', () => {
  const first = (name: string) => TEST_POOL.find((c) => c.def.name === name && !c.def.id.endsWith('-reverse'))!.def;
  const all = () => 4;
  const copies = (deck: string[], id: string) => deck.filter((x) => x === id).length;

  it('builds a legal 60-card deck from scratch, every generation', () => {
    for (const [pool, rules] of [[TEST_POOL, GEN1_DECK_RULES], [GEN2_TEST_POOL, GEN2_DECK_RULES], [GEN3_TEST_POOL, GEN3_DECK_RULES], [GEN4_TEST_POOL, GEN4_DECK_RULES], [GEN5_TEST_POOL, GEN5_DECK_RULES], [GEN6_TEST_POOL, GEN6_DECK_RULES], [GEN7_TEST_POOL, GEN7_DECK_RULES]] as const) {
      for (let seed = 0; seed < 20; seed++) {
        const deck = fillDeck(pool, rngFrom(seed), [], { rules, available: all });
        expect(deck).toHaveLength(DECK_SIZE);
        expect(deckErrors(deck, catalogDef)).toEqual([]);
        expect(deck.filter((id) => catalogDef(id).kind === 'pokemon').length).toBeGreaterThanOrEqual(12);
      }
    }
  });

  it("puts in at most 20 Pokémon and 15/20/24 basic Energy by its types, Trainers for the rest (the user's)", () => {
    for (const [pool, rules] of [[TEST_POOL, GEN1_DECK_RULES], [GEN2_TEST_POOL, GEN2_DECK_RULES], [GEN3_TEST_POOL, GEN3_DECK_RULES], [GEN4_TEST_POOL, GEN4_DECK_RULES], [GEN5_TEST_POOL, GEN5_DECK_RULES], [GEN6_TEST_POOL, GEN6_DECK_RULES], [GEN7_TEST_POOL, GEN7_DECK_RULES]] as const) {
      const basic = new Set(Object.values(rules.basicEnergy));
      for (let seed = 0; seed < 20; seed++) {
        const deck = fillDeck(pool, rngFrom(seed), [], { rules, available: all });
        const kinds = deck.map((id) => catalogDef(id).kind);
        expect(kinds.filter((k) => k === 'pokemon').length).toBeLessThanOrEqual(20);
        const energy = deck.filter((id) => basic.has(id));
        expect(energy.length).toBeLessThanOrEqual(({ 1: 15, 2: 20, 3: 24 } as Record<number, number>)[new Set(energy).size]!);
        expect(kinds.filter((k) => k === 'trainer').length).toBeGreaterThanOrEqual(15);
      }
    }
  });

  it('puts in 20 basic Energy for two types (at least 5 of each), 24 for three (8 of each)', () => {
    const e = GEN1_DECK_RULES.basicEnergy;
    for (let seed = 0; seed < 10; seed++) {
      const two = fillDeck(TEST_POOL, rngFrom(seed), [], { rules: GEN1_DECK_RULES, available: all, types: ['fire', 'water'] });
      const [fire, water] = [copies(two, e.fire!), copies(two, e.water!)];
      expect(fire + water).toBe(20);
      expect(Math.min(fire, water)).toBeGreaterThanOrEqual(5);
      const three = fillDeck(TEST_POOL, rngFrom(seed), [], { rules: GEN1_DECK_RULES, available: all, types: ['fire', 'water', 'grass'] });
      expect([copies(three, e.fire!), copies(three, e.water!), copies(three, e.grass!)]).toEqual([8, 8, 8]);
      for (const deck of [two, three]) expect(deckErrors(deck, testDef)).toEqual([]);
    }
  });

  it('keeps the cards it starts with and fills in their lower stages', () => {
    const charizard = first('Charizard');
    const deck = fillDeck(TEST_POOL, rngFrom(1), [charizard.id, charizard.id], { rules: GEN1_DECK_RULES, available: all });
    expect(deck).toHaveLength(DECK_SIZE);
    expect(copies(deck, charizard.id)).toBe(2);
    const names = deck.map((id) => testDef(id).name);
    expect(names.filter((n) => n === 'Charmeleon').length).toBeGreaterThanOrEqual(3);
    expect(names.filter((n) => n === 'Charmander').length).toBeGreaterThanOrEqual(4);
    expect(deck).toContain(GEN1_DECK_RULES.basicEnergy.fire);
  });

  it('builds around a card: 4 of it with its line, of its type', () => {
    const kadabra = first('Kadabra');
    const deck = fillDeck(TEST_POOL, rngFrom(2), [], { rules: GEN1_DECK_RULES, available: all, around: kadabra.id });
    expect(copies(deck, kadabra.id)).toBe(4);
    expect(deck.filter((id) => testDef(id).name === 'Abra').length).toBe(4);
    expect(deck).toContain(GEN1_DECK_RULES.basicEnergy.psychic);
    expect(deckErrors(deck, testDef)).toEqual([]);
  });

  it('uses only the copies it may (the player\'s cards), and the types asked for', () => {
    const owned = new Map(TEST_POOL.filter((_, i) => i % 3 === 0).map((c) => [c.def.id, c.def.kind === 'pokemon' ? 2 : 1]));
    for (let seed = 0; seed < 20; seed++) {
      const deck = fillDeck(TEST_POOL, rngFrom(seed), [], { rules: GEN1_DECK_RULES, available: (id) => owned.get(id) ?? 0, types: ['water'] });
      const basic = new Set(Object.values(GEN1_DECK_RULES.basicEnergy));
      for (const id of new Set(deck)) if (!basic.has(id)) expect(copies(deck, id), id).toBeLessThanOrEqual(owned.get(id) ?? 0);
      for (const id of deck) {
        const d = testDef(id);
        if (d.kind === 'pokemon') expect(['water', 'colorless'], d.name).toContain(d.type);
      }
      expect(deck).toHaveLength(DECK_SIZE);
    }
  });
});
