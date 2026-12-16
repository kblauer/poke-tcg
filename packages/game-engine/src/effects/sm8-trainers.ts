// Lost Thunder (sm8) Trainer cards, by card id: its secret rares and full arts play as sm8's own cards (bw-reprints.ts; Lillie's
// Pokédoll is Forbidden Light's). Aether Foundation Employee, Faba, Kahili, Lusamine ◇, Mina, Morty, Professor Elm's Lecture,
// Sightseer and Whitney are Supporters; Choice Helmet, Counter Gain, the Fairy Charms and Spell Tag are Pokémon Tools read where
// they apply (attacks.ts: Choice Helmet and the Fairy Charms in its damage guards, Counter Gain in attackError's cost, Spell Tag
// in its Knock Outs); Heat Factory ◇, Life Forest ◇ and Thunder Mountain ◇ are Stadiums (Thunder Mountain ◇ in attackError's
// cost). Every ◇ Stadium is `guarded`, as Team Up's Black Market ◇ and Wondrous Labyrinth ◇: an Item or Supporter card played
// from the hand leaves it in play (retireStadium, `itemOrSupporter`): Field Blower or Faba may pick it, and it stays.
// From older cards: Custom Catcher and Mixed Herbs are played 1 or 2 at once as Puzzle of Time is (the second from the hand,
// discarded with it), Custom Catcher's 2 a gust (swapActive: a held Active Pokémon stays), Wait and See Hammer Crushing Hammer's
// pick (no coin) on turn 2 only (the second player's first turn, as Bawl), Life Forest ◇ the `removeDamage` question with a type
// and Special Conditions, Heat Factory ◇ Reheat's discard (`drawEach`).
// The user's ruling (issue #311, 2026-12-15): Spell Tag's Pokémon Knocked Out, its owner puts the 4 damage counters on the
// opponent's Pokémon as they like; neither the attacking player's Daunting Pose nor Sky Pillar stops them (Spell Tag is neither
// an attack nor an Ability): its question is a Pokémon Tool's (`byTool`), never marked as the attack's (`attackBy`).
// From the text, agreed with the user (2026-12-15): Aether Foundation Employee takes exactly 3 Pokémon with "Alolan" in their names (all
// there are, with fewer) and can't be played with none; Choice Helmet's 30 less is after Weakness and Resistance, from the
// opponent's Pokémon-GX and Pokémon-EX; Counter Gain's Colorless is 1 Colorless Energy less while its player has more Prize cards
// left; Custom Catcher played alone draws until 3 cards are in the hand (none with 3 or more); Electropower adds up for each
// played, 30 more each to the opponent's Active Pokémon before Weakness and Resistance; Faba's card is the player's pick of a
// Pokémon Tool or Special Energy card on the opponent's Pokémon (not one Unnerve or Ω Barrier keeps, nor Brock's Protection or
// Keep's Energy) or the Stadium in play (a ◇ Stadium stays); a Fairy Charm prevents the damage only while its Pokémon is a Fairy
// Pokémon; Heat Factory ◇'s Fire Energy card is basic or Special; Kahili goes back into the hand only when played from the
// player's own hand (not borrowed: Chaos Gym, Hand Control); Life Forest ◇ heals one of its player's Grass Pokémon with damage
// or a Special Condition; Lost Blender needs 2 other cards in the hand; Lusamine ◇ protects every Ultra Beast its player has in
// play during the opponent's next turn, those put into play later in the turn too (PlayerState.ultraBeastGuardUntil); Mina's
// Fairy Energy card is basic or Special, attached to a Pokémon picked once it's found; Mixed Herbs played alone needs a Special
// Condition on the Active Pokémon (removeCondition), played as 2 damage or a Special Condition; Moomoo Milk's Pokémon is one with
// damage counters, picked before the coins; Morty reads a Psychic Pokémon of the player's Knocked Out during the opponent's last
// turn by anything (knockedOutTypes, as Diantha), and the 2 cards are the player's pick (all there are, with fewer); Net Ball
// finds a Basic Grass Pokémon or a Grass Energy card (basic or Special); Sightseer discards any number of cards, one at a time,
// then draws to 5, and can't be played with an empty deck; Spell Tag's 4 damage counters are its player's to place, once the
// attack is over, on any of the attacking player's Pokémon; Thunder Mountain ◇ takes 1 Lightning Energy off the cost of a
// Lightning Pokémon's attacks (either player's); Whitney counts the Whitney cards in the discard pile as it's played (not
// itself).
import { hasType, isPokemonGX, lookupCard, type CardLibrary, type EnergyType } from '../cards.js';
import { discardTheirEnergy, isSpecialEnergy, retireStadium, type GameState, type InPlayPokemon, type PlayerId, type PlayerState, type Target } from '../engine.js';
import { askChoice, energyKept, pokemonAt, powerActive, pokemonPower, trainerProof } from '../powers.js';
import { baseUid, cleanCard, clearSpecialConditions, energyProtected, hasSpecialCondition, inPlayDef, omegaBarrier, pokemonName, stadiumInPlay, toDiscard, undoGuarded, opponentsLastTurn } from '../status.js';
import { swapActive, targetsOf, type TrainerEffect, type TrainerSituation } from '../trainers.js';
import { trainerEffect } from './index.js';
import { tool } from './neo1-trainers.js';

/**
 * Trapping Thread and Mysterious Buzz (the user's, 2026-12-15: every effect of the card done to the guarded Pokémon is negated,
 * not only its choices): `run` is an Item or Supporter card `player` played from the hand (its play, or the answer to a question
 * it left, marked `trainerBy`). Whatever it did to a guarded Pokémon is undone afterwards, as θ Stop's are (status.ts'
 * undoGuarded), any card it put on one going to its owner's discard pile. Guarded: the player's own Pokémon under Trapping Thread
 * (from the opponent's attack, through this turn), and, for a Supporter card, the opponent's Fairy Pokémon while a working Ribombee
 * with Mysterious Buzz is on their Bench, and the opponent's Benched Water Pokémon while their Active Articuno's Blizzard Veil works
 * (Team Up; refreshHideout's `blizzardVeiled`; the user's, 2026-12-15), and the opponent's Pokémon with a working Obnoxious Whirring (Cosmic
 * Eclipse Vibrava; the user's, 2026-12-16). Pokémon Tools and Stadiums are never guarded against (they aren't "played to do" things to
 * it, as Ω Barrier's reading). Their questions also skip the guarded Pokémon (trainers.ts' withoutProof).
 */
export function withTrainerGuard<T>(state: GameState, player: PlayerId, defId: string, run: () => T): T {
  const effect = trainerEffect(defId);
  if (!effect || effect.tool || effect.stadium) return run();
  const me = state.players[player]!;
  const opp = state.players[state.playerOrder.find((id) => id !== player)!]!;
  const snap = (side: PlayerState, label: string, guarded: (p: InPlayPokemon) => boolean) =>
    (['active', ...side.bench.map((_, i) => i)] as Target[]).flatMap((slot) => {
      const p = slot === 'active' ? side.active : side.bench[slot];
      return p && guarded(p) ? [{ side, label, snap: { slot, base: baseUid(p), was: structuredClone(p) } }] : [];
    });
  const buzz = !!effect.supporter && opp.bench.some((p) => !!p && !!pokemonPower(p)?.mysteriousBuzz && powerActive(p, state.cards, [me, opp]));
  const snaps = [
    ...snap(me, 'Trapping Thread', (p) => (p.effects?.trappingThread ?? -1) >= state.turn),
    ...(buzz ? snap(opp, 'Mysterious Buzz', (p) => hasType(inPlayDef(state.cards, p), 'fairy')) : []),
    ...(effect.supporter ? snap(opp, 'Blizzard Veil', (p) => !!p.blizzardVeiled) : []),
    // Obnoxious Whirring (Cosmic Eclipse Vibrava): the opponent's working Pokémon with it (the user's, 2026-12-16, #311).
    ...(effect.supporter ? snap(opp, 'Obnoxious Whirring', (p) => !!pokemonPower(p)?.obnoxiousWhirring && powerActive(p, state.cards, [me, opp])) : []),
  ];
  const before = state.pendingChoice;
  const queued = state.queuedChoices?.length ?? 0;
  const result = run();
  // A question the card leaves is the card's: answering it is guarded the same way (engine.ts' RESOLVE_CHOICE).
  if (state.pendingChoice && state.pendingChoice !== before) state.pendingChoice.trainerBy ??= { player, defId };
  for (const c of state.queuedChoices?.slice(queued) ?? []) c.trainerBy ??= { player, defId };
  const name = lookupCard(state.cards, defId).name;
  for (const s of snaps) undoGuarded(state, s.side, s.snap, name, s.label, 'discard');
  return result;
}

/** The player's Pokémon at a target. */
const own = (s: Pick<TrainerSituation, 'me'>, t: Parameters<typeof pokemonAt>[1]) => pokemonAt(s.me, t)!;

/** Another card of this name in the hand, to play with it (Custom Catcher, Mixed Herbs: as Puzzle of Time). */
const second = (s: Pick<TrainerSituation, 'me' | 'cards' | 'card'>, name: string) => s.me.hand.find((c) => c.uid !== s.card.uid && lookupCard(s.cards, c.defId).name === name);

/** The other cards in the hand. */
const otherHand = (s: Pick<TrainerSituation, 'me' | 'card'>) => s.me.hand.filter((c) => c.uid !== s.card.uid);

/** Aether Foundation Employee: Pokémon cards with "Alolan" in their names in the discard pile. */
const alolans = (s: Pick<TrainerSituation, 'me' | 'cards'>) => s.me.discard.filter((c) => {
  const d = lookupCard(s.cards, c.defId);
  return d.kind === 'pokemon' && !d.trainerText && d.name.includes('Alolan');
});

/** Faba: the Pokémon Tools and Special Energy cards on the opponent's Pokémon it can reach, and the Stadium in play (a ◇ one stays: retireStadium). */
const fabaCards = (s: TrainerSituation) => [
  ...targetsOf(s.opp).flatMap((t) => {
    const p = pokemonAt(s.opp, t)!;
    if (omegaBarrier(s.cards, p) || trainerProof(s.opp, [s.me, s.opp], s.cards, p)) return [];
    const energy = energyProtected(s.cards, p) ? [] : p.energy.filter((e) => isSpecialEnergy(s.cards, e) && !energyKept(s.opp, [s.opp, s.me], s.cards, p, e));
    return [...(p.attached ?? []).filter((a) => a.tool).map((a) => a.card), ...energy];
  }),
  ...(s.stadiumCard ? [s.stadiumCard] : []),
];

/** Life Forest ◇: the player's Grass Pokémon it can help (damage or a Special Condition). */
const forestTargets = (me: Pick<PlayerState, 'active' | 'bench'>, cards: CardLibrary) =>
  targetsOf(me).filter((t) => {
    const p = pokemonAt(me, t)!;
    return hasType(inPlayDef(cards, p), 'grass') && (p.damage > 0 || hasSpecialCondition(p));
  });

/** Heat Factory ◇: Fire Energy cards (basic or Special) in the hand. */
const fireInHand = (cards: CardLibrary, hand: readonly { defId: string }[]) => hand.filter((c) => {
  const d = lookupCard(cards, c.defId);
  return d.kind === 'energy' && !d.anyType && d.energyType === 'fire';
});

/** Moomoo Milk: the player's Pokémon with damage counters. */
const damaged = (s: TrainerSituation) => targetsOf(s.me).filter((t) => own(s, t).damage > 0);

/**
 * A Fairy Charm (and the later sets' of the same words): a Pokémon Tool preventing the damage to its Fairy Pokémon from the
 * opponent's Pokémon-GX and Pokémon-EX of `type` (attacks.ts reads its name). Attached from the hand to a Pokémon with a working
 * Charmed Charm (Tapu Lele), it may leave the opponent's Active Pokémon Confused (the `charmedCharm` "use it?" question).
 */
export const fairyCharm = (name: string): TrainerEffect => {
  const base = tool(name);
  return {
    ...base,
    play(ctx) {
      base.play!(ctx);
      const p = pokemonAt(ctx.me, ctx.choices.target!);
      if (!p || !pokemonPower(p)?.charmedCharm || !powerActive(p, ctx.state.cards, [ctx.me, ctx.opp]) || !ctx.opp.active) return;
      askChoice(ctx.state, { player: ctx.me.id, source: 'Charmed Charm', kind: 'mayUse', power: 'charmedCharm', target: ctx.choices.target! });
    },
  };
};

/** A Fairy Charm's type, from its name ("Fairy Charm Grass"), or null for any other card (attacks.ts). */
export const fairyCharmType = (name: string): EnergyType | null => {
  const m = /^Fairy Charm (Grass|Fire|Water|Lightning|Psychic|Fighting|Darkness|Metal|Dragon|Fairy|Colorless)$/.exec(name);
  return m ? (m[1]!.toLowerCase() as EnergyType) : null;
};

/** The guard a Fairy Charm gives: the attacker is the opponent's Pokémon-GX or Pokémon-EX of its type, the Pokémon a Fairy Pokémon. */
export const charmGuards = (cards: CardLibrary, charm: string, pokemon: InPlayPokemon, attacker: InPlayPokemon) => {
  const type = fairyCharmType(charm);
  const a = inPlayDef(cards, attacker);
  return !!type && hasType(inPlayDef(cards, pokemon), 'fairy') && hasType(a, type) && (isPokemonGX(a) || !!a.pokemonEX);
};

export const SM8_TRAINERS: Record<string, TrainerEffect> = {
  // Adventure Bag: up to 2 Pokémon Tool cards from the deck, shown.
  'sm8-167': {
    blocked: (s) => (s.deckCount ? null : 'Your deck is empty'),
    play: (ctx) => ctx.pend({ kind: 'pickFromDeck', source: 'Adventure Bag', filter: 'tool', count: 2, reveal: true, optional: true }),
  },
  // Aether Foundation Employee (Supporter): 3 Pokémon with "Alolan" in their names from the discard pile into the hand.
  'sm8-168': {
    supporter: true,
    blocked: (s) => (alolans(s).length ? null : 'You have no Pokémon with "Alolan" in their names in your discard pile'),
    choices(s) {
      const n = Math.min(3, alolans(s).length);
      return [{ kind: 'cards', field: 'discardUids', min: n, max: n, options: alolans(s), prompt: `Aether Foundation Employee: choose ${n} Pokémon with "Alolan" in their names` }];
    },
    play(ctx) {
      const picked = ctx.me.discard.filter((c) => ctx.choices.discardUids?.includes(c.uid));
      ctx.me.discard = ctx.me.discard.filter((c) => !picked.includes(c));
      ctx.me.hand.push(...picked);
      ctx.log(`Put ${picked.map((c) => lookupCard(ctx.state.cards, c.defId).name).join(', ')} from the discard pile into the hand.`);
    },
  },
  // Choice Helmet: 30 less damage from the opponent's Pokémon-GX and Pokémon-EX, after Weakness and Resistance (attacks.ts).
  'sm8-169': tool('Choice Helmet'),
  // Counter Gain: while its player has more Prize cards left, its Pokémon's attacks cost 1 Colorless less (attackError).
  'sm8-170': tool('Counter Gain'),
  // Custom Catcher: played alone, cards drawn until 3 are in the hand; played as 2, one of the opponent's Benched Pokémon switched in.
  'sm8-171': {
    choices(s, c) {
      const pair = second(s, 'Custom Catcher') && targetsOf(s.opp).some((t) => t !== 'active');
      const specs: ReturnType<NonNullable<TrainerEffect['choices']>> = pair
        ? [{ kind: 'pick', field: 'pick', options: [0, 1], labels: ['Play 1: draw cards until you have 3 cards in your hand', "Play 2: switch 1 of your opponent's Benched Pokémon with their Active Pokémon"], prompt: 'Custom Catcher: play 1 card or 2?' }]
        : [];
      return c.pick === 1 ? [...specs, { kind: 'pokemon', field: 'oppTarget', side: 'opp', options: targetsOf(s.opp).filter((t) => t !== 'active'), prompt: "Custom Catcher: choose one of your opponent's Benched Pokémon to switch in" }] : specs;
    },
    play(ctx) {
      const other = ctx.choices.pick === 1 ? second({ me: ctx.me, cards: ctx.state.cards, card: ctx.card }, 'Custom Catcher') : undefined;
      if (other) {
        ctx.me.hand = ctx.me.hand.filter((c) => c !== other);
        toDiscard(ctx.me, other);
        ctx.log('Played 2 Custom Catcher cards.');
        const t = ctx.choices.oppTarget;
        if (typeof t === 'number' && ctx.opp.bench[t]) swapActive(ctx.state, ctx.opp, t);
        return;
      }
      const n = Math.max(0, 3 - ctx.me.hand.length);
      if (n) ctx.draw(ctx.me, n);
    },
  },
  // Electropower: this turn, the player's Lightning Pokémon's attacks do 30 more to the opponent's Active Pokémon (attacks.ts).
  'sm8-172': {
    play(ctx) {
      ctx.me.electropower = { turn: ctx.turn, count: ctx.me.electropower?.turn === ctx.turn ? ctx.me.electropower.count + 1 : 1 };
      ctx.log(`Electropower: your Lightning Pokémon's attacks do ${30 * ctx.me.electropower.count} more damage to your opponent's Active Pokémon this turn.`);
    },
  },
  // Faba (Supporter): a Pokémon Tool or Special Energy card on one of the opponent's Pokémon, or the Stadium in play, put in the Lost Zone.
  'sm8-173': {
    supporter: true,
    blocked: (s) => (fabaCards(s).length ? null : "There's no Pokémon Tool or Special Energy card on your opponent's Pokémon, or Stadium card in play, that Faba can take"),
    choices: (s) => [{ kind: 'cards', field: 'discardUids', min: 1, max: 1, options: fabaCards(s), prompt: 'Faba: choose a Pokémon Tool or Special Energy card attached to your opponent\'s Pokémon, or the Stadium card in play, to put in the Lost Zone' }],
    play(ctx) {
      const uid = ctx.choices.discardUids?.[0];
      const stadium = stadiumInPlay(ctx.state);
      if (stadium && stadium.card.uid === uid) {
        // It leaves play as any Stadium does (retireStadium: a ◇ Stadium stays), then goes from the discard pile to the Lost Zone.
        const owner = ctx.state.players[stadium.owner]!;
        retireStadium(ctx.state);
        if (stadiumInPlay(ctx.state)) return;
        owner.discard = owner.discard.filter((c) => c.uid !== stadium.card.uid);
        if (!owner.lostZone?.some((c) => c.uid === stadium.card.uid)) (owner.lostZone ??= []).push(stadium.card);
        return ctx.log(`Faba: ${lookupCard(ctx.state.cards, stadium.card.defId).name} is put in the Lost Zone.`);
      }
      for (const p of targetsOf(ctx.opp).map((t) => pokemonAt(ctx.opp, t)!)) {
        const tool = p.attached?.find((a) => a.tool && a.card.uid === uid);
        const energy = p.energy.find((e) => e.uid === uid);
        if (!tool && !energy) continue;
        if (tool) p.attached = p.attached!.filter((a) => a !== tool);
        if (energy) p.energy = p.energy.filter((e) => e !== energy);
        const card = tool ? tool.card : cleanCard(energy!);
        (ctx.opp.lostZone ??= []).push(card);
        return ctx.log(`Faba: ${lookupCard(ctx.state.cards, card.defId).name} on ${pokemonName(ctx.state, p)} is put in the Lost Zone.`, ctx.opp.id);
      }
    },
  },
  // Fairy Charm Grass, Psychic, Fighting, Dragon: no damage to its Fairy Pokémon from the opponent's Pokémon-GX and -EX of the type.
  'sm8-174': fairyCharm('Fairy Charm Grass'),
  'sm8-175': fairyCharm('Fairy Charm Psychic'),
  'sm8-176': fairyCharm('Fairy Charm Fighting'),
  'sm8-177': fairyCharm('Fairy Charm Dragon'),
  // Heat Factory ◇ (Stadium): once during each player's turn, a Fire Energy card discarded from the hand, then 3 cards drawn.
  'sm8-178': {
    stadium: true,
    guarded: true,
    stadiumBlocked: (me, cards) => (fireInHand(cards, me.hand).length ? null : 'You have no Fire Energy cards in your hand'),
    useStadium({ state, me }) {
      askChoice(state, { player: me.id, source: 'Heat Factory ◇', kind: 'discardFromHand', count: 1, energyOnly: true, energyType: 'fire', drawEach: 3 });
    },
  },
  // Kahili (Supporter): 2 cards drawn; heads, it goes back into the hand instead of the discard pile.
  'sm8-179': {
    supporter: true,
    blocked: (s) => (s.deckCount ? null : 'You have no cards in your deck'),
    play(ctx) {
      ctx.draw(ctx.me, 2);
      if (ctx.flip() && !ctx.state.borrowed && !ctx.state.controlled) {
        ctx.toHand();
        ctx.log('Kahili went back into the hand.');
      }
    },
  },
  // Life Forest ◇ (Stadium): once during each player's turn, 60 healed and every Special Condition removed from one of their Grass Pokémon.
  'sm8-180': {
    stadium: true,
    guarded: true,
    stadiumBlocked: (me, cards) => (forestTargets(me, cards).length ? null : 'None of your Grass Pokémon has damage or a Special Condition'),
    useStadium({ state, me }) {
      askChoice(state, { player: me.id, source: 'Life Forest ◇', kind: 'removeDamage', amount: 60, type: 'grass', conditions: true });
    },
  },
  // Lost Blender: 2 cards from the hand put in the Lost Zone, then a card drawn.
  'sm8-181': {
    blocked: (s) => (otherHand(s).length >= 2 ? null : 'You need 2 other cards in your hand'),
    choices: (s) => [{ kind: 'cards', field: 'handUids', min: 2, max: 2, options: otherHand(s), prompt: 'Lost Blender: choose 2 cards from your hand to put in the Lost Zone' }],
    play(ctx) {
      const gone = ctx.fromHand(ctx.me, ctx.choices.handUids ?? []);
      if (gone.length < 2) return;
      (ctx.me.lostZone ??= []).push(...gone);
      ctx.log(`Lost Blender: put ${gone.map((c) => lookupCard(ctx.state.cards, c.defId).name).join(' and ')} in the Lost Zone.`);
      ctx.draw(ctx.me, 1);
    },
  },
  // Lusamine ◇ (Supporter): only while the opponent has exactly 3 Prize cards left; no damage to the player's Ultra Beasts from
  // attacks during the opponent's next turn (attacks.ts).
  'sm8-182': {
    supporter: true,
    blocked: (s) => (s.prizes?.opp === 3 ? null : 'You can play Lusamine ◇ only if your opponent has exactly 3 Prize cards left'),
    play(ctx) {
      ctx.me.ultraBeastGuardUntil = ctx.turn + 1;
      ctx.log("Lusamine ◇: damage done to your Ultra Beasts by attacks is prevented during your opponent's next turn.");
    },
  },
  // Mina (Supporter): a Fairy Energy card from the deck attached to one of the player's Pokémon.
  'sm8-183': {
    supporter: true,
    blocked: (s) => (s.deckCount ? null : 'Your deck is empty'),
    play: (ctx) => ctx.pend({ kind: 'pickFromDeck', source: 'Mina', filter: 'typedEnergy', type: 'fairy', attach: true, optional: true }),
  },
  // Mixed Herbs: played alone, a Special Condition removed from the Active Pokémon; played as 2, 90 healed from it and every
  // Special Condition removed.
  'sm8-184': {
    blocked(s) {
      const active = s.me.active;
      if (active && hasSpecialCondition(active)) return null;
      return second(s, 'Mixed Herbs') && active?.damage ? null : 'Your Active Pokémon has no Special Conditions';
    },
    choices(s) {
      const active = s.me.active;
      // Both are asked only when both would do something; otherwise the one that does is played (pick undefined).
      const both = !!second(s, 'Mixed Herbs') && !!active && hasSpecialCondition(active);
      return both ? [{ kind: 'pick', field: 'pick', options: [0, 1], labels: ['Play 1: remove a Special Condition from your Active Pokémon', 'Play 2: heal 90 damage and remove all Special Conditions from your Active Pokémon'], prompt: 'Mixed Herbs: play 1 card or 2?' }] : [];
    },
    play(ctx) {
      const active = ctx.me.active;
      if (!active) return;
      const pair = ctx.choices.pick === 1 || !hasSpecialCondition(active);
      const other = pair ? second({ me: ctx.me, cards: ctx.state.cards, card: ctx.card }, 'Mixed Herbs') : undefined;
      if (other) {
        ctx.me.hand = ctx.me.hand.filter((c) => c !== other);
        toDiscard(ctx.me, other);
        const healed = Math.min(90, active.damage);
        active.damage -= healed;
        clearSpecialConditions(active);
        return ctx.log(`Played 2 Mixed Herbs cards: ${pokemonName(ctx.state, active)} healed ${healed} damage and has no Special Conditions.`);
      }
      if (hasSpecialCondition(active)) ctx.pend({ kind: 'removeCondition', source: 'Mixed Herbs', target: 'active' });
    },
  },
  // Moomoo Milk: 2 coins, 30 healed from one of the player's Pokémon for each heads.
  'sm8-185': {
    blocked: (s) => (damaged(s).length ? null : 'None of your Pokémon have damage counters'),
    choices: (s) => [{ kind: 'pokemon', field: 'target', side: 'own', options: damaged(s), prompt: 'Moomoo Milk: choose one of your Pokémon to heal' }],
    play(ctx) {
      const p = pokemonAt(ctx.me, ctx.choices.target!);
      const heads = [ctx.flip(), ctx.flip()].filter(Boolean).length;
      if (!p || !heads) return ctx.log('Moomoo Milk did nothing.');
      const healed = Math.min(30 * heads, p.damage);
      p.damage -= healed;
      ctx.log(`Moomoo Milk: ${pokemonName(ctx.state, p)} healed ${healed} damage.`);
    },
  },
  // Morty (Supporter): only after one of the player's Psychic Pokémon was Knocked Out during the opponent's last turn; 2 cards from
  // the opponent's hand shuffled into their deck.
  'sm8-186': {
    supporter: true,
    blocked: (s) => (s.me.knockedOutTypes?.turn === opponentsLastTurn(s.turn, s.opp.lastTurnPlayed) && s.me.knockedOutTypes.types.includes('psychic') ? null : 'You can play Morty only if one of your Psychic Pokémon was Knocked Out during your opponent\'s last turn'),
    play(ctx) {
      if (!ctx.opp.hand.length) return ctx.log("Morty: your opponent's hand is empty.");
      ctx.log(`Morty: your opponent's hand is ${ctx.opp.hand.map((c) => lookupCard(ctx.state.cards, c.defId).name).join(', ')}.`);
      ctx.pend({ kind: 'oppHandTrainer', source: 'Morty', any: true, count: Math.min(2, ctx.opp.hand.length), exact: true });
    },
  },
  // Net Ball: a Basic Grass Pokémon or a Grass Energy card from the deck, shown.
  'sm8-187': {
    blocked: (s) => (s.deckCount ? null : 'Your deck is empty'),
    play: (ctx) => ctx.pend({ kind: 'pickFromDeck', source: 'Net Ball', filter: 'basicTypeOrEnergy', type: 'grass', reveal: true, optional: true }),
  },
  // Professor Elm's Lecture (Supporter): up to 3 Pokémon with 60 HP or less from the deck, shown.
  'sm8-188': {
    supporter: true,
    blocked: (s) => (s.deckCount ? null : 'Your deck is empty'),
    play: (ctx) => ctx.pend({ kind: 'pickFromDeck', source: "Professor Elm's Lecture", filter: 'pokemonMaxHp', maxHp: 60, count: 3, reveal: true, optional: true }),
  },
  // Sightseer (Supporter): any number of cards discarded from the hand, then cards drawn until there are 5.
  'sm8-189': {
    supporter: true,
    blocked: (s) => (s.deckCount ? null : 'You have no cards in your deck'),
    play(ctx) {
      if (!ctx.me.hand.length) return ctx.draw(ctx.me, 5);
      ctx.pend({ kind: 'discardFromHand', source: 'Sightseer', count: ctx.me.hand.length, upTo: true, drawUntil: 5 });
    },
  },
  // Spell Tag: its Psychic Pokémon Knocked Out by the opponent's attack's damage, 4 damage counters on the opponent's Pokémon (attacks.ts).
  'sm8-190': tool('Spell Tag'),
  // Thunder Mountain ◇ (Stadium): the attacks of Lightning Pokémon, both players', cost 1 Lightning Energy less (attackError).
  'sm8-191': { stadium: true, guarded: true },
  // Wait and See Hammer: only on the second player's first turn; an Energy card discarded from one of the opponent's Pokémon.
  'sm8-192': {
    blocked(s) {
      if (s.turn !== 2) return 'You can play Wait and See Hammer only if you went second, on your first turn';
      return targetsOf(s.opp).some((t) => hammerable(s, pokemonAt(s.opp, t)!)) ? null : "None of your opponent's Pokémon has an Energy card you can discard";
    },
    choices(s, c) {
      const options = targetsOf(s.opp).filter((t) => hammerable(s, pokemonAt(s.opp, t)!) && !trainerProof(s.opp, [s.me, s.opp], s.cards, pokemonAt(s.opp, t)));
      const specs: ReturnType<NonNullable<TrainerEffect['choices']>> = [{ kind: 'pokemon', field: 'oppTarget', side: 'opp', options, prompt: "Wait and See Hammer: choose one of your opponent's Pokémon" }];
      if (c.oppTarget === undefined || !pokemonAt(s.opp, c.oppTarget)) return specs;
      const p = pokemonAt(s.opp, c.oppTarget)!;
      return [...specs, { kind: 'cards', field: 'oppEnergyUids', min: 1, max: 1, options: p.energy.filter((e) => !e.provides && !energyKept(s.opp, [s.opp, s.me], s.cards, p, e)), prompt: 'Wait and See Hammer: choose an Energy card to discard' }];
    },
    play(ctx) {
      const p = ctx.choices.oppTarget === undefined ? null : pokemonAt(ctx.opp, ctx.choices.oppTarget);
      const gone = p ? p.energy.filter((e) => ctx.choices.oppEnergyUids?.includes(e.uid)) : [];
      if (!p || !gone.length) return;
      p.energy = p.energy.filter((e) => !gone.includes(e));
      discardTheirEnergy(ctx.state, ctx.opp, gone);
      ctx.log(`Wait and See Hammer: discarded ${gone.map((e) => lookupCard(ctx.state.cards, e.defId).name).join(', ')} from ${pokemonName(ctx.state, p)}.`, ctx.opp.id);
    },
  },
  // Whitney (Supporter): a card drawn, then 2 more for each other Whitney in the discard pile.
  'sm8-193': {
    supporter: true,
    play(ctx) {
      const others = ctx.me.discard.filter((c) => lookupCard(ctx.state.cards, c.defId).name === 'Whitney').length;
      ctx.draw(ctx.me, 1 + 2 * others);
    },
  },
};

/** An Energy card on one of the opponent's Pokémon that an Item can discard (Crushing Hammer's reading). */
function hammerable(s: TrainerSituation, p: InPlayPokemon) {
  return p.energy.some((e) => !e.provides) && !energyProtected(s.cards, p) && !energyKept(s.opp, [s.opp, s.me], s.cards, p);
}

