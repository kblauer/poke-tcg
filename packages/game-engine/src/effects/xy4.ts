// Phantom Forces (xy4) attack effects, by card id and attack name: the ones the shared wordings (ex-templates.ts, XY_TEMPLATES:
// Leaf Storm, Diamond Storm, Light Pulse, Submission Hold, B Cancel, Parabolic Spark) and the word-for-word reprints
// (bw-reprints.ts) don't play. Night Attack is Plentiful Placement's (bw6.ts) with 3 damage counters; Phantom Gate copies an
// attack as Super Metronome does (neo1.ts), with no coin.
// From the text, agreed with the user (2026-12-13): Dizzying Wind's coin is flipped by the opponent for each Trainer card they play from
// the hand during their next turn (Supporters, Stadiums and Pokémon Tools too: on tails it does nothing and is discarded; not a
// Trainer played as a Pokémon, Robo Substitute or Clefairy Doll); Surprise Strike counts the attacker as having come from the
// Bench when it wasn't the Active Pokémon as the turn began (as Mach Descent), or became it again from the Bench this turn (the user's); Coordinate's 2 Benched Pokémon are the player's
// pick (each search may find nothing), and never finds Team Flare Hyper Gear; Meddling attaches exactly 3 Energy cards (any,
// basic or Special; all there are if fewer), each to the opponent's Pokémon the player clicks; Super Deep Dive and Dark Corridor
// must switch with a Benched Pokémon when there is one; Trick Sticker works only on a Pokémon that has a Weakness (the user's: none, no effect), through the
// player's next turn; Night March counts the Pokémon cards in the player's discard pile with an attack named Night March (any
// card's); Cobweb Trip confuses the new Active Pokémon; Phantom Gate ignores the copied attack's Energy cost and its Energy
// discard (as Super Metronome), and can't copy Phantom Gate; Swallow Up compares the HP left before the damage; Dream of
// Memories shuffles exactly 3 cards (all there are if fewer), the player's pick; Core Heal heals only if a Fighting Energy card
// was discarded; Chrono Wind's Defending Pokémon-EX can't attack during the opponent's next turn; Bright Garden counts each
// Grass or Fairy Pokémon once; Lucky Punch counts the hand as the attack is used; Tender Vengeance counts the damage
// counters on all of the player's Benched Pokémon together.
import type { AttackEffect, AttackSituation, ChoiceSpec } from '../attacks.js';
import { pokemonOn, targetsIn } from '../attacks.js';
import { hasType, lookupCard } from '../cards.js';
import { afflictBetweenTurns } from '../engine.js';
import { shuffle } from '../rng.js';
import { baseUid, effectId, inPlayDef } from '../status.js';
import { attackEffect, trainerEffect } from './index.js';
import { placement } from './bw6.js';
import { benchedSlots, discardOwnEnergy, inPlay, lure } from './common.js';

/** The player's Benched Pokémon with no Pokémon Tool attached (Coordinate). */
const toolless = (bench: AttackSituation['ownBench']) => benchedSlots(bench).filter((i) => !bench[i]!.attached?.some((a) => a.tool));

/** "Switch this Pokémon with 1 of your Benched Pokémon": the Benched Pokémon, asked first, when there is one. */
const switchChoice = (s: AttackSituation): ChoiceSpec[] => {
  const options = benchedSlots(s.ownBench);
  return options.length ? [{ kind: 'ownBench', options, prompt: 'Choose one of your Benched Pokémon to switch with' }] : [];
};

/** The Pokémon cards in the player's discard pile with an attack named Night March. */
const marchers = (s: Pick<AttackSituation, 'ownDiscard' | 'cards'>) =>
  s.ownDiscard.filter((c) => {
    const d = lookupCard(s.cards, c.defId);
    return d.kind === 'pokemon' && !d.trainerText && d.attacks.some((a) => a.name === 'Night March');
  }).length;

const nightMarch: AttackEffect = { run: (ctx) => void ctx.hit(20 * marchers({ ownDiscard: ctx.me.discard, cards: ctx.state.cards })) };

/** Phantom Gate: the opponent's Pokémon in play with an attack to copy (not Phantom Gate itself). */
const gateSources = (s: AttackSituation) => targetsIn(s.defender, s.opponentBench).filter((t) => inPlayDef(s.cards, pokemonOn(s.defender, s.opponentBench, t)!).attacks.some((a) => a.name !== 'Phantom Gate'));

/** HP left. */
const left = (cards: AttackSituation['cards'], p: AttackSituation['attacker']) => inPlayDef(cards, p).hp - p.damage;

export const XY4: Record<string, Record<string, AttackEffect>> = {
  // Venomoth – Dizzying Wind: during the opponent's next turn, each Trainer card they play from the hand flips; tails, it does nothing (playTrainer).
  'xy4-2': {
    'Dizzying Wind': {
      run(ctx) {
        ctx.opp.trainerFlipUntil = ctx.turn + 1;
        ctx.log("Dizzying Wind: during your opponent's next turn, each Trainer card they play flips a coin; tails, it has no effect.", ctx.opp.id);
      },
    },
  },
  // Yanmega – Surprise Strike: 50 more if it was on the Bench and became the Active Pokémon this turn.
  // Also when it was Active as the turn began, went to the Bench and came back (the user's, 2026-12-13: becameActiveTurn).
  'xy4-4': { 'Surprise Strike': { run: (ctx) => void ctx.hit(ctx.me.turnStartActive !== baseUid(ctx.attacker) || ctx.attacker.becameActiveTurn === ctx.turn ? 100 : 50) } },
  // Leavanny – Coordinate: up to 2 of the player's Benched Pokémon with no Pokémon Tool each get one from the deck.
  'xy4-7': {
    Coordinate: {
      choices(s): ChoiceSpec[] {
        const options = toolless(s.ownBench);
        return options.length ? [{ kind: 'ownBenchMany', count: 2, options, prompt: 'Coordinate: choose 2 of your Benched Pokémon with no Pokémon Tool (one from your deck for each)' }] : [];
      },
      run(ctx) {
        const slots = [...new Set(ctx.choices.ownBenchSlots ?? [])].filter((i) => ctx.me.bench[i] && !ctx.me.bench[i]!.attached?.some((a) => a.tool));
        if (!slots.length || !ctx.me.deck.some((c) => trainerEffect(c.defId)?.tool)) return ctx.log('Coordinate: no Pokémon Tool found.');
        const [first, ...rest] = slots;
        ctx.pend({ kind: 'pickFromDeck', source: 'Coordinate', filter: 'tool', toolTo: first!, optional: true });
        for (const slot of rest) (ctx.state.queuedChoices ??= []).push({ player: ctx.me.id, source: 'Coordinate', kind: 'pickFromDeck', filter: 'tool', toolTo: slot, optional: true });
      },
    },
  },
  // Jellicent – Meddling: 3 Energy cards from the opponent's discard pile attached to their Pokémon, as the player likes.
  'xy4-21': {
    Meddling: {
      run(ctx) {
        const energy = ctx.opp.discard.filter((c) => lookupCard(ctx.state.cards, c.defId).kind === 'energy');
        if (!energy.length) return ctx.log("Meddling: there are no Energy cards in your opponent's discard pile.");
        ctx.pend({ kind: 'attachFromDiscard', source: 'Meddling', count: Math.min(3, energy.length), anyEnergy: true, oppSide: true });
      },
    },
  },
  // Alomomola – Super Deep Dive: 30 healed from it, then it switches with a Benched Pokémon.
  'xy4-22': {
    'Super Deep Dive': {
      choices: switchChoice,
      run(ctx) {
        if (ctx.attacker.damage) {
          const healed = Math.min(30, ctx.attacker.damage);
          ctx.attacker.damage -= healed;
          ctx.log(`Super Deep Dive healed ${healed} damage from ${ctx.attackerDef.name}.`);
        }
        if (ctx.choices.ownBenchSlot !== undefined && ctx.me.bench[ctx.choices.ownBenchSlot]) ctx.switchOwn(ctx.choices.ownBenchSlot);
      },
    },
  },
  // Pachirisu – Trick Sticker: the Defending Pokémon's Weakness is Lightning through the player's next turn.
  'xy4-25': {
    'Trick Sticker': {
      run(ctx) {
        ctx.hit(10);
        if (!ctx.defenderDef.weakness) return ctx.log(`Trick Sticker: ${ctx.defenderDef.name} has no Weakness.`);
        ctx.affectDefender((e) => {
          e.weakness = 'lightning';
          e.weaknessUntil = ctx.turn + 2;
          ctx.log(`${ctx.defenderDef.name}'s Weakness is now Lightning until the end of your next turn.`, ctx.opp.id);
        });
      },
    },
  },
  // Joltik, Lampent, Pumpkaboo – Night March: 20 for each Pokémon with Night March in the player's discard pile.
  'xy4-26': { 'Night March': nightMarch },
  'xy4-42': { 'Night March': nightMarch },
  'xy4-44': { 'Night March': nightMarch },
  // Galvantula – Cobweb Trip: one of the opponent's Benched Pokémon switched in, and it's now Confused.
  'xy4-27': {
    'Cobweb Trip': {
      choices: lure.choices,
      run(ctx) {
        const before = ctx.opp.active;
        lure.run(ctx);
        const p = ctx.opp.active;
        if (p && p !== before && ctx.canAffect(ctx.opp, p)) afflictBetweenTurns(ctx.state, ctx.opp.id, p, 'confused');
      },
    },
  },
  // Gengar-EX – Night Attack: 3 damage counters on 1 of the opponent's Pokémon. Dark Corridor: the opponent's Active Pokémon Poisoned, then it switches with a Benched Pokémon.
  'xy4-34': {
    'Night Attack': placement(3),
    'Dark Corridor': {
      choices: switchChoice,
      run(ctx) {
        ctx.hit(60);
        ctx.inflict('poisoned');
        if (ctx.choices.ownBenchSlot !== undefined && ctx.me.bench[ctx.choices.ownBenchSlot]) ctx.switchOwn(ctx.choices.ownBenchSlot);
      },
    },
  },
  // M Gengar-EX – Phantom Gate: one of the opponent's Pokémon's attacks used as this attack.
  'xy4-35': {
    'Phantom Gate': {
      choices(s, c) {
        const sources = gateSources(s);
        if (!sources.length) return [];
        const specs: ChoiceSpec[] = [{ kind: 'copySource', options: sources, prompt: "Phantom Gate: choose one of your opponent's Pokémon to use an attack of" }];
        const from = c.copyFrom !== undefined && sources.includes(c.copyFrom) ? pokemonOn(s.defender, s.opponentBench, c.copyFrom) : null;
        if (!from) return specs;
        const attacks = inPlayDef(s.cards, from).attacks;
        specs.push({ kind: 'copyAttack', of: c.copyFrom, options: attacks.flatMap((a, i) => (a.name === 'Phantom Gate' ? [] : [i])), prompt: `Choose one of ${inPlayDef(s.cards, from).name}'s attacks to use` });
        const copied = c.copyIndex !== undefined ? attacks[c.copyIndex] : undefined;
        const effect = copied && attackEffect(effectId(from), copied.name);
        if (effect?.choices) specs.push(...effect.choices(s, c));
        return specs;
      },
      run(ctx) {
        const from = ctx.choices.copyFrom !== undefined ? pokemonOn(ctx.opp.active, ctx.opp.bench, ctx.choices.copyFrom) : null;
        const copied = from && ctx.choices.copyIndex !== undefined ? inPlayDef(ctx.state.cards, from).attacks[ctx.choices.copyIndex] : undefined;
        if (!from || !copied || copied.name === 'Phantom Gate') return ctx.log('Phantom Gate had nothing to use.');
        ctx.log(`Phantom Gate uses ${copied.name}.`);
        ctx.useAttack(copied, effectId(from));
      },
    },
  },
  // Swalot – Swallow Up: 50 more if the opponent's Active Pokémon has fewer HP left than it.
  'xy4-38': { 'Swallow Up': { run: (ctx) => void ctx.hit(left(ctx.state.cards, ctx.defender) < left(ctx.state.cards, ctx.attacker) ? 100 : 50) } },
  // Musharna – Dream of Memories: 3 cards from the discard pile shuffled into the deck.
  'xy4-40': {
    'Dream of Memories': {
      choices(s): ChoiceSpec[] {
        const n = Math.min(3, s.ownDiscard.length);
        return n ? [{ kind: 'ownDiscard', min: n, max: n, options: s.ownDiscard, prompt: `Dream of Memories: choose ${n} card${n === 1 ? '' : 's'} from your discard pile to shuffle into your deck` }] : [];
      },
      run(ctx) {
        const picked = ctx.me.discard.filter((c) => (ctx.choices.discardUids ?? []).includes(c.uid)).slice(0, 3);
        if (!picked.length) return ctx.log('Dream of Memories: your discard pile is empty.');
        ctx.me.discard = ctx.me.discard.filter((c) => !picked.includes(c));
        ctx.me.deck.push(...picked);
        [ctx.me.deck, ctx.state.rngState] = shuffle(ctx.me.deck, ctx.state.rngState);
        ctx.log(`Shuffled ${picked.length} card${picked.length === 1 ? '' : 's'} from the discard pile into the deck.`);
      },
    },
  },
  // Boldore – Core Heal: a Fighting Energy attached to it discarded, and 50 healed from it.
  'xy4-49': {
    'Core Heal': {
      run(ctx) {
        if (!discardOwnEnergy(ctx, 1, 'Core Heal', ['fighting'])) return ctx.log(`Core Heal: ${ctx.attackerDef.name} has no Fighting Energy attached.`);
        const healed = Math.min(50, ctx.attacker.damage);
        ctx.attacker.damage -= healed;
        if (healed) ctx.log(`Core Heal healed ${healed} damage from ${ctx.attackerDef.name}.`);
      },
    },
  },
  // Dialga-EX – Chrono Wind: a Defending Pokémon-EX can't attack during the opponent's next turn.
  'xy4-62': {
    'Chrono Wind': {
      run(ctx) {
        ctx.hit(60);
        if (!ctx.defenderDef.pokemonEX) return;
        ctx.affectDefender((e) => {
          e.noAttack = ctx.turn + 1;
          ctx.log(`${ctx.defenderDef.name} can't attack during your opponent's next turn.`, ctx.opp.id);
        });
      },
    },
  },
  // Florges-EX – Bright Garden: 20 for each of the player's Grass and Fairy Pokémon in play.
  'xy4-67': {
    'Bright Garden': { run: (ctx) => void ctx.hit(20 * inPlay(ctx.me).filter((p) => hasType(inPlayDef(ctx.state.cards, p), 'grass') || hasType(inPlayDef(ctx.state.cards, p), 'fairy')).length) },
  },
  // Chansey – Lucky Punch: nothing unless the player has exactly 7 cards in the hand.
  'xy4-80': {
    'Lucky Punch': {
      run(ctx) {
        if (ctx.me.hand.length !== 7) return ctx.log("Lucky Punch did nothing: you don't have exactly 7 cards in your hand.");
        ctx.hit(100);
      },
    },
  },
  // Blissey – Tender Vengeance: heads, 10 for each damage counter on the player's Benched Pokémon.
  'xy4-81': {
    'Tender Vengeance': {
      run(ctx) {
        if (!ctx.flip()) return ctx.log('Tender Vengeance did nothing.');
        const counters = ctx.me.bench.reduce((n, p) => n + (p ? Math.floor(p.damage / 10) : 0), 0);
        ctx.hit(10 * counters);
        if (!counters) ctx.log('None of your Benched Pokémon have damage counters.');
      },
    },
  },
};
