// Crimson Invasion (sm4) Abilities, by card id. Every Ability is a kind of its own (agreed: ABILITY). Abilities on cards that
// reprint an SM Black Star Promo word for word are keyed on the promo, their first print (Alolan Raichu SM72, Regirock SM74,
// Silvally-GX SM91). Submerge plays as Shell Shield (Plasma Freeze's Squirtle), Surge Surfer as My Way (Cresselia), Sap Sipper
// as Furious Fists' Bouffalant's with 80, Rock Peak Growl as King's Palace (`allyMore` naming Registeel), Own Tempo as Carefree
// (`immuneTo`), Moomoo Malt as Energy Refresh with 90 healed, Fluffy as Thick Fat turned round (`typeGuard` `not`: from the
// opponent's Pokémon that aren't Fire), Iceberg Shield as Beacon Protection's partner rule with Stage 2 Pokémon (`guardFrom`
// 'stage2'), Seal of Antiquity as Unobservant (`attackBlocked`), Gyro Unit as a Retreat Cost lift (`retreatLessFor`), Weed Out
// as Sky Field's discard down to 3 (`narrowGym`).
// From the text: Shell On's Shelmet is discarded and the card that evolves from Karrablast is put onto it under the usual
// limits (evolveError: not on the first turn nor on a Karrablast played this turn; agreed for evolving from the deck), and it
// can't be used with no such card in the deck; Escape takes the Pokémon and every card on it into the deck, but not the only
// Pokémon in play nor a held Active one (as Leave It to the Wind); Gnawing Curse (agreed with the user, 2026-12-15) puts 2 damage counters for each working
// Gengar (each Ability triggers), on the Pokémon wherever it is, never on one with θ Stop; Empty Light and Slice Off are asked
// when the Pokémon is put onto the Bench from the hand (not when it's played as an Active Pokémon in the setup); Slice Off's
// Pokémon is clicked (any with a Special Energy card attached), the card the player's pick when they differ; Weed Out can't
// be used with 3 or fewer Benched Pokémon (nothing would be discarded); Seal of Antiquity looks for Regirock, Regice and
// Registeel on the Bench only, as printed; Gyro Unit lifts the Retreat Cost of every Basic Pokémon in play of its player's
// (isBasicInPlay), whatever adds to it.
import { isBasicInPlay, lookupCard, namesMatch, type PokemonCardDef } from '../cards.js';
import { activeLock, evolveError, evolvesOnto, isSpecialEnergy, opponentOf } from '../engine.js';
import { pokemonAt, type PowerEffect } from '../powers.js';
import { shuffle } from '../rng.js';
import { activeStadium, cardsOf, inPlayDef, pokemonName, thetaStop, toDiscard } from '../status.js';
import { targetsOf } from '../trainers.js';
import { BW7_POWERS } from './bw7-powers.js';
import { ABILITY, targetOf } from './common.js';
import { XY8_POWERS } from './xy8-powers.js';

export const SM4_POWERS: Record<string, PowerEffect> = {
  // Karrablast – Shell On: once a turn, a Shelmet discarded from the hand, and a card that evolves from it from the deck onto it.
  'sm4-7': {
    ...ABILITY,
    oncePerTurn: true,
    blocked(s) {
      const p = pokemonAt(s.me, s.source)!;
      if (!s.me.hand.some((c) => namesMatch(lookupCard(s.cards, c.defId).name, 'Shelmet'))) return 'You have no Shelmet in your hand';
      if (s.turn <= 2) return "You can't evolve on your first turn";
      if (p.playedTurn === s.turn) return `${inPlayDef(s.cards, p).name} was played or evolved this turn`;
      return s.counts.deck ? null : 'Your deck is empty';
    },
    choices(s) {
      const shelmets = s.me.hand.filter((c) => namesMatch(lookupCard(s.cards, c.defId).name, 'Shelmet'));
      return new Set(shelmets.map((c) => c.defId)).size > 1 ? [{ kind: 'handCard', field: 'cardUid', options: shelmets, prompt: 'Shell On: discard which Shelmet?' }] : [];
    },
    use(ctx) {
      const shelmets = ctx.me.hand.filter((c) => namesMatch(lookupCard(ctx.state.cards, c.defId).name, 'Shelmet'));
      const shelmet = shelmets.find((c) => c.uid === ctx.choices.cardUid) ?? shelmets[0];
      if (!shelmet) return;
      ctx.me.hand = ctx.me.hand.filter((c) => c !== shelmet);
      toDiscard(ctx.me, shelmet);
      ctx.log(`Shell On: discarded ${lookupCard(ctx.state.cards, shelmet.defId).name}.`);
      const p = ctx.source;
      const sides = [ctx.me, ctx.opp];
      const names = [
        ...new Set(
          ctx.me.deck.flatMap((c) => {
            const d = lookupCard(ctx.state.cards, c.defId);
            return d.kind === 'pokemon' && evolvesOnto(d as PokemonCardDef, inPlayDef(ctx.state.cards, p)) && !evolveError(d, p, ctx.state.cards, ctx.state.turn, sides, activeStadium(ctx.state)?.card, false) ? [d.name] : [];
          }),
        ),
      ];
      if (names.length) return ctx.pend({ kind: 'evolveFromDeck', source: 'Shell On', target: ctx.sourceTarget, names });
      [ctx.me.deck, ctx.state.rngState] = shuffle(ctx.me.deck, ctx.state.rngState);
      ctx.log('Shell On: no card in the deck evolves from it.');
    },
  },

  // Gogoat – Sap Sipper: 80 more to the opponent's Grass Pokémon, before Weakness and Resistance.
  'sm4-11': { ...ABILITY, typeBonus: { type: 'grass', more: 80 } },

  // Starmie – Escape: once a turn, it and every card attached to it shuffled into the deck.
  'sm4-16': {
    ...ABILITY,
    oncePerTurn: true,
    blocked: (s) => (targetsOf(s.me).length < 2 ? "You can't shuffle your only Pokémon in play into your deck" : s.source === 'active' ? activeLock(s.me, [s.me, s.opp], s.cards) : null),
    use(ctx) {
      const p = ctx.source;
      if (ctx.me.active === p) ctx.me.active = null;
      else ctx.me.bench = ctx.me.bench.map((q) => (q === p ? null : q));
      [ctx.me.deck, ctx.state.rngState] = shuffle([...ctx.me.deck, ...cardsOf(p)], ctx.state.rngState);
      ctx.log(`Escape: ${pokemonName(ctx.state, p)} and all cards attached to it were shuffled into the deck.`);
    },
  },

  // Magikarp – Submerge: as Shell Shield (Plasma Freeze's Squirtle): no damage from any attack while it's on the Bench.
  'sm4-17': BW7_POWERS['bw7-29']!,

  // Regice – Iceberg Shield: with Regirock in play, nothing from the opponent's Stage 2 Pokémon's attacks (attacks.ts).
  'sm4-28': { ...ABILITY, guardPartner: 'Regirock', guardFrom: 'stage2' },

  // Alolan Raichu – Surge Surfer: as My Way (Cresselia): no Retreat Cost with any Stadium card in play.
  'smp-SM72': XY8_POWERS['xy8-70']!,

  // Gengar – Gnawing Curse: an Energy card the opponent attaches from their hand, 2 damage counters on its Pokémon (ATTACH_ENERGY).
  'sm4-38': { ...ABILITY, gnawingCurse: 2 },

  // Grumpig – Own Tempo: it can't be Confused.
  'sm4-42': { ...ABILITY, immuneTo: ['confused'] },

  // Nihilego-GX – Empty Light: put onto the Bench from the hand, both Active Pokémon may be left Confused and Poisoned.
  'sm4-49': {
    ...ABILITY,
    onPlayFromHand(state, owner, pokemon) {
      if (pokemon.evolvedFrom.length || !owner.bench.includes(pokemon) || !owner.active) return;
      state.pendingChoice = { player: owner.id, source: 'Empty Light', kind: 'mayUse', power: 'emptyLight', target: targetOf(owner, pokemon) };
    },
  },

  // Regirock – Rock Peak Growl: the player's Registeel's attacks do 10 more to the opponent's Active Pokémon (as King's Palace).
  'smp-SM74': { ...ABILITY, allyMore: { amount: 10, only: 'Registeel' } },

  // Bewear – Fluffy: 30 less from the attacks of the opponent's Pokémon that aren't Fire Pokémon, after Weakness and Resistance.
  'sm4-56': { ...ABILITY, typeGuard: { types: ['fire'], amount: 30, not: true } },

  // Hydreigon – Weed Out: once a turn, 3 of the player's Benched Pokémon kept, the others and their cards discarded.
  'sm4-62': {
    ...ABILITY,
    oncePerTurn: true,
    blocked: (s) => (s.me.bench.filter(Boolean).length > 3 ? null : 'You have 3 or fewer Benched Pokémon'),
    use: (ctx) => ctx.pend({ kind: 'narrowGym', source: 'Weed Out', limit: 3, discard: true }),
  },

  // Kartana-GX – Slice Off: put onto the Bench from the hand, a Special Energy may be discarded from one of the opponent's Pokémon.
  'sm4-70': {
    ...ABILITY,
    onPlayFromHand(state, owner, pokemon) {
      if (pokemon.evolvedFrom.length || !owner.bench.includes(pokemon)) return;
      const opp = state.players[opponentOf(state, owner.id)]!;
      if (!targetsOf(opp).some((t) => pokemonAt(opp, t)!.energy.some((e) => isSpecialEnergy(state.cards, e)) && !thetaStop(state.cards, pokemonAt(opp, t)!))) return;
      state.pendingChoice = { player: owner.id, source: 'Slice Off', kind: 'oppBenchPick', purpose: 'specialEnergy', optional: true };
    },
  },

  // Miltank – Moomoo Malt: as the Active Pokémon, an Energy card attached from the hand heals 90 from its Pokémon (energyFromHand).
  'sm4-78': { ...ABILITY, energyRefresh: 90 },

  // Regigigas – Seal of Antiquity: it can't attack unless Regirock, Regice and Registeel are on the player's Bench.
  'sm4-84': {
    ...ABILITY,
    attackBlocked(s) {
      const benched = s.ownBench.filter((p) => !!p).map((p) => inPlayDef(s.cards, p!).name);
      const missing = ['Regirock', 'Regice', 'Registeel'].filter((n) => !benched.some((b) => namesMatch(b, n)));
      return missing.length ? `Seal of Antiquity: ${inPlayDef(s.cards, s.attacker).name} can't attack without ${missing.join(', ')} on your Bench` : null;
    },
  },

  // Silvally-GX – Gyro Unit: the player's Basic Pokémon in play have no Retreat Cost.
  'smp-SM91': { ...ABILITY, retreatLessFor: { fits: (p, cards) => isBasicInPlay(inPlayDef(cards, p)), amount: 99 } },
};
