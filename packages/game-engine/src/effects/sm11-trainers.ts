// Unified Minds (sm11) Trainer cards and Special Energy, by card id: the ones that aren't word-for-word reprints (bw-reprints.ts:
// the full arts and secret rares play as sm11's own; Unidentified Fossil as Ultra Prism's, Viridian Forest as Team Up's).
// Blaine's Quiz Show, Blue's Tactics, Bug Catcher, Channeler, Coach Trainer, Grimsley, Hapu, Misty's Favor and Poké Maniac are
// Supporters; Ear-Ringing Bell, Flyinium Z: Air Slash, Giant Bomb, Karate Belt, Normalium Z: Tackle and U-Turn Board are Pokémon
// Tools; Blizzard Town, Dark City, Giant Hearth, Pokémon Research Lab and Slumbering Forest are Stadiums.
// From older cards: Blaine's Quiz Show plays as Blaine's Quiz #3 (Gym Challenge: the first attack named, 4 Pokémon names to
// guess from) with 4 cards drawn; Channeler as Pokémon Ranger (Steam Siege) on the player's own side only; Giant Hearth as
// Viridian Forest with up to 2 Fire Energy cards (`thenTypedEnergy`); Dark City as Moonlight Stadium for Basic Darkness
// Pokémon (retreatModifier); the Z-crystals' GX attacks as G Booster (`technicalMachine`, `machineFor`: a Pokémon with the
// named attack printed), their effects in SM11_TOOL_ATTACKS; Giant Bomb discarded at the end of the opponent's turn as
// Bursting Balloon; Ear-Ringing Bell as Poison Barb (Confused); U-Turn Board's return to the hand as Recycle Energy's
// (engine.ts' returnRecycleEnergy) and its 1 less as Escape Board's; Karate Belt as Counter Gain with a Fighting Energy;
// Slumbering Forest as Deep Sleep's 2 coins (betweenTurns); Weakness Guard Energy as Weakness Guard (attacks.ts).
// New rules: Blue's Tactics (endTurn, from the Supporters played from the hand this turn: `supportersPlayed`), Blizzard Town
// (attackError), Poké Maniac (pickFromDeck's `maxRetreat` with `minRetreat`), Pokémon Research Lab (the turn ends once its
// search is done: `endTurnNow`).
// Official rulings followed: Blue's Tactics draws at the end of the turn however it ends (an attack too); Giant Bomb's 180 is
// the damage the Pokémon takes from the attack, after Weakness, Resistance and other effects.
// From the text (to confirm with the user): Blaine's Quiz Show names the Pokémon's first attack and offers 4 names (as Blaine's
// Quiz #3, agreed); Blue's Tactics draws once however many were played; Channeler can't be played with no effect of an attack
// on the player or their Pokémon (as Pokémon Ranger), and doesn't reach an Active Pokémon whose Legendary Body keeps Trainer
// cards off it; Grimsley needs one of the opponent's Pokémon with damage counters and another to move them to, moving 1 to 3
// (the player's pick, no more than there are); Tag Switch's "2 Energy" is an amount (Double Colorless Energy counts 2: a card
// providing more than 2 can't be moved), the Pokémon it goes to picked before it's played; Great Potion needs a damaged Active
// Pokémon-GX; Pokémon Research Lab can't be used with an empty deck or a full Bench (nothing could be searched for), and ends
// the turn once searched even if nothing was found; its Pokémon go onto the Bench as new Pokémon (Stage 1 as they are, as
// Aerodactyl-GX's card says nothing of Unidentified Fossil); Stadium Nav searches only on heads (no shuffle on 2 tails);
// Giant Hearth's discard is the player's "may" (the Stadium used even if they discard nothing); Reset Stamp can be played with
// the opponent's hand empty.
import type { Attack } from '../cards.js';
import { hasType, isBasicInPlay, isPokemonGX, lookupCard } from '../cards.js';
import type { AttackEffect } from '../attacks.js';
import { energyProvided, type InPlayPokemon, type PlayerState } from '../engine.js';
import { pokemonAt, trainerProof } from '../powers.js';
import { attackEffectsOn, benchRoom, countersMoved, inPlayDef, playerAttackEffects, pokemonName, removeAttackEffects, removePlayerAttackEffects } from '../status.js';
import { targetsOf, type EnergyEffect, type TrainerEffect, type TrainerSituation } from '../trainers.js';
import { GYM2_TRAINERS } from './gym2-trainers.js';
import { tool } from './neo1-trainers.js';

/** Channeler: the player's Pokémon it reaches (not an Active Pokémon with Legendary Body). */
const channelReaches = (s: Pick<TrainerSituation, 'me' | 'opp' | 'cards'>) =>
  [s.me.active, ...s.me.bench].filter((p): p is InPlayPokemon => !!p && !(s.me.active === p && trainerProof(s.me, [s.me, s.opp], s.cards)));

/** Grimsley: the opponent's Pokémon with damage counters. */
const damagedOpp = (s: Pick<TrainerSituation, 'opp'>) => targetsOf(s.opp).filter((t) => (pokemonAt(s.opp, t)?.damage ?? 0) >= 10);

/** Tag Switch: the player's TAG TEAM Pokémon with Energy that can be moved (each card providing 2 or less). */
const movable = (s: Pick<TrainerSituation, 'cards'>, p: InPlayPokemon) => p.energy.filter((e) => energyProvided(e, s.cards).amount <= 2);
const tagTeams = (s: Pick<TrainerSituation, 'me' | 'cards'>) => targetsOf(s.me).filter((t) => { const p = pokemonAt(s.me, t)!; return !!inPlayDef(s.cards, p).tagTeam && movable(s, p).length > 0; });

/** A Z-crystal: its Pokémon with the printed attack `needs` can use its GX attack. */
const zCrystal = (name: string, needs: string, technicalMachine: Attack): TrainerEffect => ({ ...tool(name), technicalMachine, machineFor: (d) => d.attacks.some((a) => a.name === needs) });
const SPEEDING_SKYSTRIKE: Attack = { name: 'Speeding Skystrike-GX', cost: ['colorless', 'colorless', 'colorless', 'colorless'], damage: 180, damageText: '180', text: 'Prevent all effects of attacks, including damage, done to this Pokémon during your opponent’s next turn. (You can’t use more than 1 GX attack in a game.)' };
const BARRELING_BLITZ: Attack = { name: 'Barreling Blitz-GX', cost: ['colorless', 'colorless', 'colorless', 'colorless'], damage: 200, damageText: '200+', text: 'Flip a coin until you get tails. This attack does 40 more damage for each heads. (You can’t use more than 1 GX attack in a game.)' };

/** Blaine's Quiz #3, which Blaine's Quiz Show plays as with 4 cards drawn. */
const QUIZ = GYM2_TRAINERS['gym2-112']!;

export const SM11_TRAINERS: Record<string, TrainerEffect> = {
  // Blaine's Quiz Show (Supporter): a Pokémon from the hand face down, an attack of it named; the opponent guesses its name. Right, they draw 4; wrong, the player does.
  'sm11-186': {
    ...QUIZ,
    supporter: true,
    play(ctx) {
      QUIZ.play!(ctx);
      const asked = ctx.state.pendingChoice;
      if (asked?.kind === 'guess') Object.assign(asked, { draw: 4, source: asked.source.replace("Blaine's Quiz #3", "Blaine's Quiz Show") });
    },
  },
  // Blizzard Town (Stadium): Pokémon with 40 HP or less left can't attack (attackError).
  'sm11-187': { stadium: true },
  // Blue's Tactics (Supporter): at the end of the turn, cards drawn until the hand has 8 (endTurn).
  'sm11-188': { supporter: true, play: (ctx) => ctx.log("Blue's Tactics: you'll draw until you have 8 cards at the end of this turn.") },
  // Bug Catcher (Supporter): 2 cards drawn; heads, 2 more.
  'sm11-189': {
    supporter: true,
    play(ctx) {
      ctx.draw(ctx.me, 2);
      if (ctx.flip()) ctx.draw(ctx.me, 2);
    },
  },
  // Channeler (Supporter): every effect of attacks on the player and their Pokémon removed (as Pokémon Ranger, their own side only).
  'sm11-190': {
    supporter: true,
    blocked: (s) => (playerAttackEffects(s.me, s.turn).length || channelReaches(s).some((p) => attackEffectsOn(p, s.turn).length) ? null : 'There are no effects of attacks on you or your Pokémon to remove'),
    play(ctx) {
      removePlayerAttackEffects(ctx.me as PlayerState, ctx.turn);
      for (const p of channelReaches({ me: ctx.me, opp: ctx.opp, cards: ctx.state.cards })) removeAttackEffects(p);
      ctx.log('Removed all effects of attacks on you and your Pokémon.');
    },
  },
  // Cherish Ball: a Pokémon-GX from the deck, shown.
  'sm11-191': {
    blocked: (s) => (s.deckCount ? null : 'Your deck is empty'),
    play: (ctx) => ctx.pend({ kind: 'pickFromDeck', source: 'Cherish Ball', filter: 'pokemonGX', reveal: true, optional: true }),
  },
  // Coach Trainer (Supporter): 2 cards drawn, 4 with a TAG TEAM Pokémon Active.
  'sm11-192': {
    supporter: true,
    play: (ctx) => ctx.draw(ctx.me, ctx.me.active && inPlayDef(ctx.state.cards, ctx.me.active).tagTeam ? 4 : 2),
  },
  // Dark City (Stadium): Basic Darkness Pokémon, either player's, have no Retreat Cost.
  'sm11-193': { stadium: true, retreatModifier: (p) => (isBasicInPlay(p) && hasType(p, 'darkness') ? -99 : 0) },
  // Ear-Ringing Bell: the opponent's attack damaging its Active Pokémon Confuses the attacker (attacks.ts).
  'sm11-194': tool('Ear-Ringing Bell'),
  // Flyinium Z: Air Slash: a Pokémon with Air Slash can use Speeding Skystrike-GX.
  'sm11-195': zCrystal('Flyinium Z: Air Slash', 'Air Slash', SPEEDING_SKYSTRIKE),
  // Giant Bomb: 180 or more damage from the opponent's attack to its Active Pokémon puts 10 damage counters on the attacker
  // (attacks.ts); discarded at the end of the opponent's turn.
  'sm11-196': tool('Giant Bomb'),
  // Giant Hearth (Stadium): once during each player's turn, a card from the hand may be discarded, then up to 2 Fire Energy cards from the deck, shown.
  'sm11-197': {
    stadium: true,
    stadiumBlocked: (me) => (me.hand.length ? null : 'You have no cards in your hand to discard'),
    useStadium({ state, me }) {
      state.pendingChoice = { player: me.id, source: 'Giant Hearth', kind: 'discardFromHand', count: 1, upTo: true, thenTypedEnergy: 'fire' };
    },
  },
  // Great Potion: 50 damage healed from the Active Pokémon-GX.
  'sm11-198': {
    blocked: (s) => (s.me.active && isPokemonGX(inPlayDef(s.cards, s.me.active)) && s.me.active.damage > 0 ? null : 'Your Active Pokémon-GX has no damage to heal'),
    play(ctx) {
      const p = ctx.me.active!;
      const healed = Math.min(50, p.damage);
      p.damage -= healed;
      ctx.log(`Healed ${healed} damage from ${pokemonName(ctx.state, p)}.`);
    },
  },
  // Grimsley (Supporter): up to 3 damage counters moved from one of the opponent's Pokémon to another of theirs.
  'sm11-199': {
    supporter: true,
    blocked: (s) => (damagedOpp(s).length && targetsOf(s.opp).length > 1 ? null : "Your opponent has no damaged Pokémon to move damage counters from"),
    choices(s, c) {
      const specs: ReturnType<NonNullable<TrainerEffect['choices']>> = [{ kind: 'pokemon', field: 'oppTarget', side: 'opp', options: damagedOpp(s), prompt: "Grimsley: move damage counters from which of your opponent's Pokémon?" }];
      if (c.oppTarget === undefined) return specs;
      specs.push({ kind: 'pokemon', field: 'target2', side: 'opp', options: targetsOf(s.opp).filter((t) => t !== c.oppTarget), prompt: "Grimsley: move them to which of your opponent's Pokémon?" });
      const n = Math.min(3, Math.floor((pokemonAt(s.opp, c.oppTarget)?.damage ?? 0) / 10));
      specs.push({ kind: 'pick', field: 'pick', options: Array.from({ length: n }, (_, i) => i + 1), labels: Array.from({ length: n }, (_, i) => `${i + 1} damage counter${i ? 's' : ''}`), prompt: 'Grimsley: move how many damage counters?' });
      return specs;
    },
    play(ctx) {
      const from = ctx.choices.oppTarget === undefined ? null : pokemonAt(ctx.opp, ctx.choices.oppTarget);
      const to = ctx.choices.target2 === undefined ? null : pokemonAt(ctx.opp, ctx.choices.target2);
      if (!from || !to || from === to) return;
      const n = Math.min(ctx.choices.pick ?? 1, 3, Math.floor(from.damage / 10));
      from.damage -= 10 * n;
      to.damage += 10 * n;
      countersMoved(ctx.state, from, 10 * n);
      ctx.log(`Grimsley: moved ${n} damage counter${n === 1 ? '' : 's'} from ${pokemonName(ctx.state, from)} to ${pokemonName(ctx.state, to)}.`, ctx.opp.id);
    },
  },
  // Hapu (Supporter): of the top 6 cards, 2 into the hand; the others discarded.
  'sm11-200': {
    supporter: true,
    blocked: (s) => (s.deckCount ? null : 'Your deck is empty'),
    play: (ctx) => ctx.pend({ kind: 'pickFromTop', source: 'Hapu', looked: ctx.me.deck.slice(0, 6).map((c) => c.uid), take: 2 }),
  },
  // Karate Belt: with more Prize cards left than the opponent, its Pokémon's attacks cost 1 Fighting Energy less (attackError).
  'sm11-201': tool('Karate Belt'),
  // Misty's Favor (Supporter): up to 3 Supporter cards from the deck, shown.
  'sm11-202': {
    supporter: true,
    blocked: (s) => (s.deckCount ? null : 'Your deck is empty'),
    play: (ctx) => ctx.pend({ kind: 'pickFromDeck', source: 'Misty’s Favor', filter: 'supporter', count: 3, reveal: true, optional: true }),
  },
  // Normalium Z: Tackle: a Pokémon with Tackle can use Barreling Blitz-GX.
  'sm11-203': zCrystal('Normalium Z: Tackle', 'Tackle', BARRELING_BLITZ),
  // Poké Maniac (Supporter): up to 3 Pokémon with a Retreat Cost of exactly 4 from the deck, shown.
  'sm11-204': {
    supporter: true,
    blocked: (s) => (s.deckCount ? null : 'Your deck is empty'),
    play: (ctx) => ctx.pend({ kind: 'pickFromDeck', source: 'Poké Maniac', filter: 'minRetreat', minRetreat: 4, maxRetreat: 4, count: 3, reveal: true, optional: true }),
  },
  // Pokémon Research Lab (Stadium): once during each player's turn, up to 2 Pokémon that evolve from Unidentified Fossil from the
  // deck onto the Bench; then the turn ends.
  'sm11-205': {
    stadium: true,
    stadiumBlocked: (me, cards) => (benchRoom(me, cards) ? null : 'Your Bench is full'),
    useStadium({ state, me }) {
      if (!me.deck.length) return;
      state.pendingChoice = { player: me.id, source: 'Pokémon Research Lab', kind: 'pickFromDeck', filter: 'evolvesFrom', name: 'Unidentified Fossil', toBench: true, count: 2, reveal: true, optional: true };
      state.endTurnNow = true;
    },
  },
  // Reset Stamp: the opponent shuffles their hand into their deck and draws a card for each of their Prize cards left.
  'sm11-206': {
    play(ctx) {
      ctx.shuffleIntoDeck(ctx.opp, ctx.opp.hand.splice(0));
      ctx.draw(ctx.opp, ctx.opp.prizes.length);
      ctx.log(`Reset Stamp: shuffled the hand into the deck and drew ${ctx.opp.hand.length} card${ctx.opp.hand.length === 1 ? '' : 's'}.`, ctx.opp.id);
    },
  },
  // Slumbering Forest (Stadium): an Asleep Pokémon's owner flips 2 coins between turns, either tails keeping it Asleep (betweenTurns).
  'sm11-207': { stadium: true },
  // Stadium Nav: 2 coins; a Stadium card from the deck for each heads, shown.
  'sm11-208': {
    blocked: (s) => (s.deckCount ? null : 'Your deck is empty'),
    play(ctx) {
      const heads = [ctx.flip(), ctx.flip()].filter(Boolean).length;
      if (heads) ctx.pend({ kind: 'pickFromDeck', source: 'Stadium Nav', filter: 'stadium', count: heads, reveal: true, optional: true });
    },
  },
  // Tag Switch: up to 2 Energy (an amount) from one of the player's TAG TEAM Pokémon to another of their Pokémon.
  'sm11-209': {
    blocked: (s) => (!tagTeams(s).length ? 'You have no TAG TEAM Pokémon with Energy attached' : targetsOf(s.me).length > 1 ? null : 'You have no other Pokémon to move Energy to'),
    choices(s, c) {
      const specs: ReturnType<NonNullable<TrainerEffect['choices']>> = [{ kind: 'pokemon', field: 'target', side: 'own', options: tagTeams(s), prompt: 'Tag Switch: move Energy from which of your TAG TEAM Pokémon?' }];
      const from = c.target === undefined ? null : pokemonAt(s.me, c.target);
      if (!from) return specs;
      specs.push({ kind: 'pokemon', field: 'target2', side: 'own', options: targetsOf(s.me).filter((t) => t !== c.target), prompt: 'Tag Switch: move it to which of your Pokémon?' });
      specs.push({ kind: 'cards', field: 'energyUids', min: 1, max: 2, options: movable(s, from), prompt: 'Tag Switch: choose up to 2 Energy to move' });
      return specs;
    },
    play(ctx) {
      const from = ctx.choices.target === undefined ? null : pokemonAt(ctx.me, ctx.choices.target);
      const to = ctx.choices.target2 === undefined ? null : pokemonAt(ctx.me, ctx.choices.target2);
      if (!from || !to || from === to) return;
      let left = 2;
      const moved = from.energy.filter((e) => {
        if (!ctx.choices.energyUids?.includes(e.uid)) return false;
        const amount = energyProvided(e, ctx.state.cards).amount;
        if (amount > left) return false;
        left -= amount;
        return true;
      });
      if (!moved.length) return;
      from.energy = from.energy.filter((e) => !moved.includes(e));
      to.energy.push(...moved);
      ctx.log(`Tag Switch: moved ${moved.map((e) => lookupCard(ctx.state.cards, e.defId).name).join(' and ')} from ${pokemonName(ctx.state, from)} to ${pokemonName(ctx.state, to)}.`);
    },
  },
  // U-Turn Board: its Pokémon's Retreat Cost is 1 less (retreatCost); discarded from play, it goes into the hand (returnRecycleEnergy).
  'sm11-211': tool('U-Turn Board'),
};

/** The Z-crystals' GX attacks (the Pokémon Tools' `technicalMachine`), by the Tool's card id: for the attack table (sm11.ts). */
export const SM11_TOOL_ATTACKS: Record<string, Record<string, AttackEffect>> = {
  // Speeding Skystrike-GX: every effect of attacks, damage too, prevented on the Pokémon during the opponent's next turn.
  'sm11-195': {
    'Speeding Skystrike-GX': {
      run(ctx) {
        ctx.hit(180);
        ctx.protect('preventAll');
      },
    },
  },
  // Barreling Blitz-GX: coins until tails, 40 more for each heads.
  'sm11-203': {
    'Barreling Blitz-GX': {
      run(ctx) {
        let heads = 0;
        while (ctx.flip()) heads++;
        ctx.hit(200 + 40 * heads);
      },
    },
  },
};

export const SM11_ENERGY: Record<string, EnergyEffect> = {
  // Weakness Guard Energy: its Pokémon has no Weakness (attacks.ts); no rule when it's attached.
  // Recycle Energy: back to the hand when discarded from play (engine.ts' returnRecycleEnergy, by name: Unleashed's too).
};
