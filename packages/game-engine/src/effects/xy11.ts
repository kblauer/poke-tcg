// Steam Siege (xy11) attack effects, by card id and attack name: the ones the shared wordings (ex-templates.ts) and the
// word-for-word reprints (bw-reprints.ts) don't play. Volcanion's and Magearna-EX's first prints are the XY Black Star Promos
// (keyed on xyp-XY145 and xyp-XY175, which their Steam Siege prints play as).
// Transfer Pain is Legends Awakened Drifloon's; Bide is Diamond & Pearl Seedot's (`endure`); Healing Wave is Exercise's
// (`discardFromHand`'s `healOn`); Sticky Shot is Slowing Beam's (Graffiti) with Tentacle Wrap's Retreat Cost (`heavier`);
// Lock-On is Sand Eject's (`exposed`, after Weakness and Resistance) with the Defending Pokémon kept from retreating; Burst
// Curse's counters are Cursed Drop's (`placeCounters`); Slightly Simmer is a search to the discard pile (`toDiscard`); Mirror
// Mirror is Constrain's (`discardFromHand`, the opponent first); Rushing Water is Curly Ribbon's (shiftDefenderEnergy); Damage
// Play is Moon's Invite from the Benched Pokémon only (`moveCounters`' `fromBench`); Counter Head is Mirror Shell's; Quick
// Guard is Flash Ray's (`basicDamageProof`) and Fast Raid's "can't use it next turn" (notNextTurn); Soul Blaster and Focus
// Energy set the next turn's base damage (`boostedAttack`, as Rollout); Raid is Wild Spores' "evolved from it this turn";
// Fiddle Around is Watcheck's (`arrangeTop` of the opponent's deck); Sky Drop is Shoulder Throw's Retreat Cost.
// From the text, to confirm with the user: Solar Step counts the attacking player's Prize cards left; Bide's heads protects it
// through the opponent's next turn only (Endure's); Strange Reaction paralyzes the opponent's Active Pokémon only if it's still
// Confused once the damage is done; Flare Up's Fire Energy cards are basic or Special Fire Energy cards (energyCardOf), basic
// ones shuffled back first, the damage done only with 10 or more; Power Heater's 2 Benched Pokémon and Fire Energy cards are
// picked before the attack (as many as there are, if fewer), the cards going in the order picked; Healing Wave may discard any
// number (none too), 10 healed for each; Ultimate Blade Knocks Out the Defending Pokémon when its damage left the Pokémon
// with 60 HP or less (not 0: Knocked Out already), and only if the attack did damage (an effect, so nothing happens while
// it's protected from them); Melting Floe counts Water Energy cards, basic or Special, among the 3; Double Thread's Benched
// Pokémon take Weakness and Resistance; Power Lariat counts Evolved Pokémon (isEvolved: Mega and BREAK too); Mirror Mirror's
// draws happen at once, the discards are each player's own picks, the opponent's asked first; Past Friends counts every
// Supporter card in the attacking player's discard pile; Spirited Throw compares the HP left as the attack begins; Poison Up
// adds 30 to the Defending Pokémon's Poison damage, more each time it's used; Charge Order counts the attacking player's
// Pawniard in play, itself included; Fortress of Rage counts the player's Benched Pokémon with damage counters; Despair Ray's
// Benched Pokémon are picked before the attack (how many, then which), discarded with all their cards (not Knocked Out); Proud
// Fang looks for any Pokémon BREAK in play of the opponent's; Calamity Blast's Energy is an amount (Double Colorless Energy
// alone pays 2), its 2 Benched Pokémon picked before the attack; Stall works only on the second player's first turn (turn 2),
// its Energy any Energy card, on any of the opponent's Pokémon picked before the attack; Furry Chance's card is discarded
// before the damage, any Energy card counting; Sky Drop's Retreat Cost is the Defending Pokémon's as it is now (never below 0);
// Wicked Wind does its 40 damage first (Tools and the Stadium still work against it), then lasts through the Pokémon Checkup
// after the opponent's turn (as Hex Maniac); a Stadium muted by it is still a Stadium card in play (replaced, discarded, the
// same-name rule, and other cards' "if a (named) Stadium is in play": Stadium Power, the Synergy Effects, Hand Block), a Stadium
// played meanwhile does nothing when played either (Narrow Gym, Giant Stump: no discards, then or after), and Sky Field
// muted makes each player discard Benched Pokémon down to 5 (refreshHideout); a muted Tool is still a Tool attached ("has a
// Pokémon Tool attached", the one-Tool limit, Tool discards), as with Tool Concealment; Pokémon Ranger and Bodyguard don't
// remove it (it's on the cards in play, not on a player or their Pokémon).
import { type AttackContext, type AttackEffect, type ChoiceSpec } from '../attacks.js';
import { isBasicEnergy, lookupCard, namesMatch, type EnergyType } from '../cards.js';
import { retreatCost, type InPlayPokemon, type Target } from '../engine.js';
import { shuffle } from '../rng.js';
import { toDiscard, cardsOf, inPlayDef, isEvolved, pokemonName, activeStadium } from '../status.js';
import { benchedSlots, benchSearch, energyCardOf, inPlay, same } from './common.js';
import { removeDefenderEnergy } from './dp1.js';
import { DP6 } from './dp6.js';
import { notNextTurn } from './ex6.js';
import { shiftDefenderEnergy } from './ex7.js';
import { trainerEffect } from './index.js';

/** The Energy cards of `type` in a pile (Fire Energy cards: basic or Special), basic ones first. */
const typedCards = (ctx: Pick<AttackContext, 'state'>, pile: AttackContext['me']['discard'], type: EnergyType) =>
  pile.filter((c) => lookupCard(ctx.state.cards, c.defId).kind === 'energy' && energyCardOf(ctx.state.cards, c, type)).sort((a, b) => Number(isBasicEnergy(lookupCard(ctx.state.cards, b.defId))) - Number(isBasicEnergy(lookupCard(ctx.state.cards, a.defId))));

/** "During your next turn, this Pokémon's X attack's base damage is N" (`boostedAttack`, as Rollout). */
const boostedNow = (ctx: AttackContext, attack: string) => ctx.attacker.effects?.boostedAttack?.attack === attack && ctx.attacker.effects.boostedAttack.turn === ctx.turn;
const boostNext = (ctx: AttackContext, attack: string) => {
  (ctx.attacker.effects ??= {}).boostedAttack = { attack, turn: ctx.turn + 2 };
};

/** Benched Pokémon taking damage picked before the attack (`opponentBenchMany`), each `amount` (Weakness and Resistance with `weakness`). */
const benchedMany = (count: number, prompt: string) => ({
  choices(s: { opponentBench: (InPlayPokemon | null)[] }): ChoiceSpec[] {
    const options = benchedSlots(s.opponentBench);
    return options.length ? [{ kind: 'opponentBenchMany', count, options, prompt }] : [];
  },
});
const hitBenched = (ctx: AttackContext, amount: number, weakness = false) => {
  for (const slot of new Set(ctx.choices.benchSlots ?? [])) if (slot >= 0 && ctx.opp.bench[slot]) ctx.damageBenched(ctx.opp, slot, amount, { weakness });
};

/** Discards the top `n` cards of a player's deck, logged; returns them. */
const millTop = (ctx: AttackContext, side: AttackContext['me'], n: number) => {
  const top = side.deck.splice(0, n);
  toDiscard(side, ...top);
  ctx.log(top.length ? `Discarded ${top.map((c) => lookupCard(ctx.state.cards, c.defId).name).join(', ')} from the top of the deck.` : 'The deck is empty.', side.id);
  return top;
};

export const XY11: Record<string, Record<string, AttackEffect>> = {
  // Jumpluff – Solar Step: 20 for each of the attacking player's Prize cards left.
  'xy11-5': { 'Solar Step': { run: (ctx) => void ctx.hit(20 * ctx.me.prizes.length) } },
  // Seedot – Bide: heads, it isn't Knocked Out by the opponent's next attack's damage (10 HP left).
  'xy11-9': {
    Bide: {
      run(ctx) {
        if (!ctx.flip()) return ctx.log('Bide did nothing.');
        (ctx.attacker.effects ??= {}).endure = ctx.turn + 1;
        ctx.log(`${ctx.attackerDef.name} won't be Knocked Out by an attack next turn.`);
      },
    },
  },
  // Shiftry – Wicked Wind: until the end of the opponent's next turn, each Stadium and Pokémon Tool card in play has no effect
  // (stadiumsMuted, status.ts: the Stadium through activeStadium, the Tools through refreshHideout's `toolsMuted`).
  'xy11-11': {
    'Wicked Wind': {
      run(ctx) {
        ctx.hit(40);
        ctx.state.wickedWindUntil = Math.max(ctx.state.wickedWindUntil ?? 0, ctx.turn + 1);
        ctx.log('Wicked Wind: each Stadium and Pokémon Tool card in play has no effect until the end of the next turn.');
      },
    },
  },
  // Amoonguss – Strange Reaction: a Confused opponent's Active Pokémon is now Paralyzed.
  'xy11-13': {
    'Strange Reaction': {
      run(ctx) {
        ctx.hit(30);
        if (ctx.opp.active === ctx.defender && ctx.defender.condition === 'confused') ctx.inflict('paralyzed');
      },
    },
  },
  // Infernape – Flare Up: with 10 Fire Energy cards in the discard pile, 200 damage and 10 of them shuffled into the deck.
  'xy11-20': {
    'Flare Up': {
      run(ctx) {
        const fire = typedCards(ctx, ctx.me.discard, 'fire');
        if (fire.length < 10) return ctx.log('Flare Up did nothing: fewer than 10 Fire Energy cards in the discard pile.');
        ctx.hit(200);
        const back = fire.slice(0, 10);
        ctx.me.discard = ctx.me.discard.filter((c) => !back.includes(c));
        ctx.me.deck.push(...back);
        [ctx.me.deck, ctx.state.rngState] = shuffle(ctx.me.deck, ctx.state.rngState);
        ctx.log('Shuffled 10 Fire Energy cards from the discard pile into the deck.');
      },
    },
  },
  // Volcanion (XY145, its first print) – Power Heater: a Fire Energy card from the discard pile onto each of 2 Benched Pokémon.
  'xyp-XY145': {
    'Power Heater': {
      choices(s): ChoiceSpec[] {
        const fire = s.ownDiscard.filter((c) => lookupCard(s.cards, c.defId).kind === 'energy' && energyCardOf(s.cards, c, 'fire'));
        const bench = benchedSlots(s.ownBench);
        const n = Math.min(2, fire.length, bench.length);
        if (!n) return [];
        return [
          { kind: 'ownBenchMany', count: n, options: bench, prompt: `Power Heater: choose ${n} of your Benched Pokémon` },
          { kind: 'ownDiscard', min: n, max: n, options: fire, prompt: `Power Heater: choose ${n} Fire Energy card${n === 1 ? '' : 's'} from your discard pile to attach to them` },
        ];
      },
      run(ctx) {
        ctx.hit(20);
        const slots = (ctx.choices.ownBenchSlots ?? []).filter((slot) => ctx.me.bench[slot]);
        const fire = (ctx.choices.discardUids ?? []).map((uid) => ctx.me.discard.find((c) => c.uid === uid)).filter((c) => !!c && energyCardOf(ctx.state.cards, c, 'fire'));
        slots.forEach((slot, i) => {
          const card = fire[i];
          const p = ctx.me.bench[slot];
          if (!card || !p) return;
          ctx.me.discard = ctx.me.discard.filter((c) => c !== card);
          p.energy.push(card);
          ctx.log(`Attached ${lookupCard(ctx.state.cards, card.defId).name} from the discard pile to ${pokemonName(ctx.state, p)}.`);
        });
      },
    },
  },
  // Mantine – Healing Wave: any number of cards discarded from the hand, 10 healed from it for each.
  'xy11-27': {
    'Healing Wave': {
      run(ctx) {
        if (ctx.me.hand.length) ctx.pend({ kind: 'discardFromHand', source: 'Healing Wave', count: ctx.me.hand.length, upTo: true, healOn: 'active' });
      },
    },
  },
  // Gastrodon – Sticky Shot: the Defending Pokémon's attacks and Retreat Cost cost 1 Colorless more during the opponent's next turn.
  'xy11-29': {
    'Sticky Shot': {
      run(ctx) {
        ctx.hit(20);
        ctx.affectDefender((e) => {
          e.graffiti = ctx.turn + 1;
          e.heavier = ctx.turn + 1;
          ctx.log(`${ctx.defenderDef.name}'s attacks and Retreat Cost cost 1 Colorless Energy more next turn.`, ctx.opp.id);
        });
      },
    },
  },
  // Samurott – Ultimate Blade: the opponent's Active Pokémon its damage leaves with 60 HP or less is Knocked Out.
  'xy11-32': {
    'Ultimate Blade': {
      run(ctx) {
        const defender = ctx.defender;
        const done = ctx.hit(40);
        const left = ctx.defenderDef.hp - defender.damage;
        if (!done || ctx.opp.active !== defender || left <= 0 || left > 60) return;
        ctx.affectDefender(() => {
          defender.damage = Math.max(defender.damage, ctx.defenderDef.hp);
          ctx.log(`Ultimate Blade: ${ctx.defenderDef.name} is Knocked Out.`, ctx.opp.id);
        });
      },
    },
  },
  // Clawitzer BREAK – Lock-On: the Defending Pokémon can't retreat next turn, and attacks do 120 more to it during the player's next turn.
  'xy11-35': {
    'Lock-On': {
      run(ctx) {
        ctx.affectDefender((e) => {
          e.noRetreat = ctx.turn + 1;
          e.exposed = { amount: 120, turn: ctx.turn + 2 };
          ctx.log(`${ctx.defenderDef.name} can't retreat next turn, and attacks do 120 more damage to it during your next turn.`, ctx.opp.id);
        });
      },
    },
  },
  // Avalugg – Melting Floe: the top 3 cards of the player's deck discarded; 3 of the opponent's for each Water Energy card among them.
  'xy11-37': {
    'Melting Floe': {
      run(ctx) {
        const water = millTop(ctx, ctx.me, 3).filter((c) => lookupCard(ctx.state.cards, c.defId).kind === 'energy' && energyCardOf(ctx.state.cards, c, 'water')).length;
        if (water) millTop(ctx, ctx.opp, 3 * water);
      },
    },
  },
  // Galvantula – Double Thread: 30 to 2 of the opponent's Benched Pokémon, with Weakness and Resistance.
  'xy11-42': {
    'Double Thread': {
      ...benchedMany(2, "Double Thread: choose 2 of your opponent's Benched Pokémon to do 30 damage to"),
      run: (ctx) => hitBenched(ctx, 30, true),
    },
  },
  // Nidoran♂ – Come Along: Nidoran♀ from the deck onto the Bench.
  'xy11-43': { 'Come Along': benchSearch('Come Along', { filter: 'basicNamed', name: 'Nidoran♀' }) },
  // Nidoking – Power Lariat: 30 more for each Evolved Pokémon on the player's Bench.
  'xy11-45': { 'Power Lariat': { run: (ctx) => void ctx.hit(60 + 30 * ctx.me.bench.filter((p) => p && isEvolved(ctx.state.cards, p)).length) } },
  // Drifloon – Transfer Pain: as Legends Awakened Drifloon's.
  'xy11-46': { 'Transfer Pain': same(() => DP6['dp6-16']?.['Transfer Pain']) },
  // Drifblim – Burst Curse: 2 Energy discarded (an amount), then 8 damage counters on the opponent's Pokémon any way.
  'xy11-47': {
    'Burst Curse': {
      discard: { count: 2, amount: true },
      run: (ctx) => ctx.pend({ kind: 'placeCounters', source: 'Burst Curse', count: 8, active: true }),
    },
  },
  // Litwick – Slightly Simmer: up to 2 cards from the deck discarded.
  'xy11-48': {
    'Slightly Simmer': {
      run(ctx) {
        if (ctx.me.deck.length) ctx.pend({ kind: 'pickFromDeck', source: 'Slightly Simmer', filter: 'any', toDiscard: true, count: 2, optional: true });
      },
    },
  },
  // Lampent – Mirror Mirror: each player draws or discards until they have 4 cards in their hand (the opponent first).
  'xy11-49': {
    'Mirror Mirror': {
      run(ctx) {
        const discards = [];
        for (const side of [ctx.opp, ctx.me]) {
          if (side.hand.length > 4 && side === ctx.opp && ctx.handGuarded()) continue;
          if (side.hand.length > 4) discards.push({ player: side.id, source: 'Mirror Mirror', kind: 'discardFromHand' as const, count: side.hand.length - 4 });
          else if (side.hand.length < 4) {
            const drawn = side.deck.splice(0, 4 - side.hand.length);
            side.hand.push(...drawn);
            ctx.log(`Drew ${drawn.length} card${drawn.length === 1 ? '' : 's'}.`, side.id);
          }
        }
        const [first, ...rest] = discards;
        if (!first) return;
        if (first.player === ctx.opp.id) ctx.opponentChooses(first);
        else ctx.pend(first);
        if (rest.length) (ctx.state.queuedChoices ??= []).push(...rest);
      },
    },
  },
  // Chandelure – Past Friends: 10 more for each Supporter card in the player's discard pile.
  'xy11-50': { 'Past Friends': { run: (ctx) => void ctx.hit(10 + 10 * ctx.me.discard.filter((c) => !!trainerEffect(c.defId)?.supporter).length) } },
  // Mankey – Focus Energy: its Flop's base damage is 50 during the player's next turn.
  'xy11-52': {
    'Focus Energy': {
      run(ctx) {
        boostNext(ctx, 'Flop');
        ctx.log(`${ctx.attackerDef.name}'s Flop does 50 damage next turn.`);
      },
    },
    Flop: { run: (ctx) => void ctx.hit(boostedNow(ctx, 'Flop') ? 50 : 10) },
  },
  // Primeape – Spirited Throw: 60 more if the opponent's Active Pokémon has more HP left than it.
  'xy11-53': {
    'Spirited Throw': {
      run: (ctx) => void ctx.hit(ctx.defenderDef.hp - ctx.defender.damage > ctx.attackerDef.hp - ctx.attacker.damage ? 90 : 30),
    },
  },
  // Armaldo – Rushing Water: an Energy moved from the opponent's Active Pokémon to one of their Benched Pokémon.
  'xy11-57': { 'Rushing Water': shiftDefenderEnergy(40, false) },
  // Croagunk – Poison Up: a Poisoned Defending Pokémon takes 3 more damage counters between turns (adding up).
  'xy11-58': {
    'Poison Up': {
      run(ctx) {
        const defender = ctx.defender;
        if (!defender.poison) return ctx.log(`${ctx.defenderDef.name} isn't Poisoned.`, ctx.opp.id);
        ctx.affectDefender(() => {
          defender.poison = (defender.poison ?? 0) + 30;
          ctx.log(`${ctx.defenderDef.name} takes ${defender.poison} Poison damage between turns.`, ctx.opp.id);
        });
      },
    },
  },
  // Spiritomb – Damage Play: damage counters on the opponent's Benched Pokémon moved to their other Pokémon, any number, any way.
  'xy11-62': {
    'Damage Play': {
      run(ctx) {
        if (!ctx.opp.bench.some((p) => p && p.damage > 0)) return ctx.log("Damage Play: none of your opponent's Benched Pokémon have damage counters.");
        ctx.pend({ kind: 'moveCounters', source: 'Damage Play', fromSide: 'opp', fromBench: true });
      },
    },
  },
  // Pawniard – Charge Order: 10 for each of the player's Pawniard in play.
  'xy11-63': { 'Charge Order': { run: (ctx) => void ctx.hit(10 * inPlay(ctx.me).filter((p) => namesMatch(inPlayDef(ctx.state.cards, p).name, 'Pawniard')).length) } },
  // Bastiodon – Counter Head: the damage an attack does to it next turn put back on the attacker as damage counters (Mirror
  // Shell). Fortress of Rage: 10 more for each of the player's Benched Pokémon with damage counters.
  'xy11-70': {
    'Counter Head': { run: (ctx) => ctx.protect('mirrorShell') },
    'Fortress of Rage': { run: (ctx) => void ctx.hit(100 + 10 * ctx.me.bench.filter((p) => p && p.damage > 0).length) },
  },
  // Cobalion – Quick Guard: no damage from Basic Pokémon's attacks next turn; it can't use Quick Guard during the player's next turn.
  'xy11-74': {
    'Quick Guard': {
      run(ctx) {
        (ctx.attacker.effects ??= {}).basicDamageProof = ctx.turn + 1;
        ctx.log(`Damage done to ${ctx.attackerDef.name} by attacks from Basic Pokémon is prevented next turn.`);
        notNextTurn(ctx, 'Quick Guard');
      },
    },
  },
  // Magearna-EX (XY175, its first print) – Soul Blaster: its base damage is 60 during the player's next turn.
  'xyp-XY175': {
    'Soul Blaster': {
      run(ctx) {
        ctx.hit(boostedNow(ctx, 'Soul Blaster') ? 60 : 120);
        boostNext(ctx, 'Soul Blaster');
        ctx.log(`${ctx.attackerDef.name}'s Soul Blaster does 60 damage next turn.`);
      },
    },
  },
  // M Gardevoir-EX – Despair Ray: any of the player's Benched Pokémon discarded, 10 more for each.
  'xy11-79': {
    'Despair Ray': {
      choices(s, c): ChoiceSpec[] {
        const bench = benchedSlots(s.ownBench);
        if (!bench.length) return [];
        const specs: ChoiceSpec[] = [{ kind: 'amount', options: Array.from({ length: bench.length + 1 }, (_, i) => i), labels: Array.from({ length: bench.length + 1 }, (_, i) => (i ? `Discard ${i} (${110 + 10 * i} damage)` : 'Discard none (110 damage)')), prompt: 'Despair Ray: how many of your Benched Pokémon do you discard (10 more damage for each)?' }];
        if (c.amount) specs.push({ kind: 'ownBenchMany', count: c.amount, options: bench, prompt: `Despair Ray: choose ${c.amount} of your Benched Pokémon to discard` });
        return specs;
      },
      run(ctx) {
        const gone = ctx.choices.amount ? (ctx.choices.ownBenchSlots ?? []).filter((slot) => ctx.me.bench[slot]) : [];
        for (const slot of gone) {
          const p = ctx.me.bench[slot]!;
          toDiscard(ctx.me, ...cardsOf(p));
          ctx.me.bench[slot] = null;
          ctx.log(`Discarded ${pokemonName(ctx.state, p)} and all cards attached to it.`);
        }
        ctx.hit(110 + 10 * gone.length);
      },
    },
  },
  // Druddigon – Proud Fang: 60 more with any Pokémon BREAK of the opponent's in play.
  'xy11-83': { 'Proud Fang': { run: (ctx) => void ctx.hit(inPlay(ctx.opp).some((p) => inPlayDef(ctx.state.cards, p).stage === 'break') ? 80 : 20) } },
  // Hydreigon BREAK – Calamity Blast: 3 Energy discarded (an amount); 50 to 2 of the opponent's Benched Pokémon.
  'xy11-87': {
    'Calamity Blast': {
      discard: { count: 3, amount: true },
      ...benchedMany(2, "Calamity Blast: choose 2 of your opponent's Benched Pokémon to do 50 damage to"),
      run(ctx) {
        ctx.hit(150);
        hitBenched(ctx, 50);
      },
    },
  },
  // Meowth – Stall: only on the second player's first turn; an Energy discarded from one of the opponent's Pokémon.
  'xy11-88': {
    Stall: {
      blocked: (s) => (s.turn === 2 ? null : 'You can use Stall only if you go second, on your first turn'),
      choices(s): ChoiceSpec[] {
        const options: Target[] = [...(s.defender.energy.some((e) => !e.provides) ? (['active'] as const) : []), ...benchedSlots(s.opponentBench).filter((i) => s.opponentBench[i]!.energy.some((e) => !e.provides))];
        return options.length ? [{ kind: 'opponentPokemon', options, prompt: "Stall: choose one of your opponent's Pokémon to discard an Energy from" }] : [];
      },
      run(ctx) {
        const t = ctx.choices.oppTarget;
        if (t === undefined) return ctx.log("Stall: none of your opponent's Pokémon have Energy attached.");
        removeDefenderEnergy(ctx, 1, 'Stall', { target: t });
      },
    },
  },
  // Persian – Raid: 30 more if it evolved from Meowth this turn.
  'xy11-89': {
    Raid: {
      run(ctx) {
        const under = ctx.attacker.evolvedFrom.at(-1);
        const fresh = ctx.attacker.playedTurn === ctx.turn && !!under && namesMatch(lookupCard(ctx.state.cards, under.defId).name, 'Meowth');
        ctx.hit(fresh ? 60 : 30);
      },
    },
  },
  // Aipom – Fiddle Around: the top 3 cards of the opponent's deck put back in any order.
  'xy11-90': {
    'Fiddle Around': { run: (ctx) => void (ctx.opp.deck.length && ctx.pend({ kind: 'arrangeTop', source: 'Fiddle Around', count: Math.min(3, ctx.opp.deck.length), deckOwner: ctx.opp.id })) },
  },
  // Ambipom – Furry Chance: the top card of the opponent's deck discarded; 60 more if it's an Energy card.
  'xy11-91': {
    'Furry Chance': {
      run(ctx) {
        const [top] = millTop(ctx, ctx.opp, 1);
        ctx.hit(top && lookupCard(ctx.state.cards, top.defId).kind === 'energy' ? 80 : 20);
      },
    },
  },
  // Braviary – Sky Drop: 120 less 20 for each Colorless in the opponent's Active Pokémon's Retreat Cost.
  'xy11-93': {
    'Sky Drop': { run: (ctx) => void ctx.hit(Math.max(0, 120 - 20 * retreatCost(ctx.defender, ctx.state.cards, [ctx.opp, ctx.me], activeStadium(ctx.state)?.card))) },
  },
};
