// Ancient Origins (xy7) attack effects, by card id and attack name: the ones the shared wordings (ex-templates.ts, XY_TEMPLATES:
// Rewind, Deep Hurricane) and the word-for-word reprints (bw-reprints.ts) don't play. The promos Gyarados (XY60) and Machamp-EX
// (XY108) play Full Retaliation and Steaming Mad as these.
// Bewitching Eyes is EX Hidden Legends Chimecho's Chime; Trash Tentacle is Black & White Excadrill's Dig Uppercut; Primal
// Kyogre-EX's Tidal Storm is Primal Clash's; Electric Mischief shuffles as Astonish (randomHandToDeck); Thunder Rod looks as
// Peal of Thunder does, the rest shuffled back (pickFromTop's `shuffleOthers`); Solar Birth benches as Lifting, with up to 2
// basic Energy cards (pickFromDeck's `liftCount`); Digital Reboot asks Undersea Ruins' question, Benched Pokémon only, into the
// hand, again until the player stops (devolveOwn's `benchRepeat`); Slowing Beam is Graffiti.
// From the text, agreed with the user (2026-12-13): Jagged Saber attaches up to 2 Grass Energy cards (basic or Special) from the hand, one at
// a time, each to any Benched Pokémon, and each Pokémon given one is healed of all its damage; Bee Revenge counts the Pokémon cards
// in the discard pile; Bail Out takes 2 Pokémon cards (all there are if fewer); Burning Roar's Fire Energy cards (basic or
// Special) go to any of the player's Pokémon, each where the player clicks; Solar Birth's Basic Pokémon must be taken while
// there's room (its Energy "up to"); Full Retaliation counts the damage counters on every Benched Magikarp; Deep Sea Search
// finds up to 2 Pokémon Tool cards (Team Flare Hyper Gear too); Icecalibur's "an Energy" is 1 Energy (any card); Thunder Rod's
// Lightning Energy cards are basic or Special; Exavolt's "you may" is asked before the attack; Electric Mischief's cards are
// shown, each shuffled in; Steaming Mad's Confusion comes after the damage; Crazy Hammer checks the attacker's Special Conditions
// as the attack begins; Entangling Control does nothing with no Benched Pokémon (no Confusion); Forbidden Iron Hammer's Energy
// is the opponent's pick only when the cards differ; Windy Mischief moves the counters only from a damaged Benched Pokémon and
// moves nothing when the Defending Pokémon is protected; Chaos Wheel's Special Energy is only the turn's attachment from the hand
// (effects attaching from the hand aren't stopped); Liquid Blow counts the Retreat Cost as it is now (its effects applied);
// Shining Breath keeps every Special Condition off it until the end of the opponent's next turn; Data Check only shuffles
// (the deck isn't shown); Cyber Crush discards every Special Energy card from each of the opponent's Pokémon it can reach;
// Digital Reboot may devolve a Pokémon again and again, down to its Basic Pokémon.
import type { AttackContext, AttackEffect, ChoiceSpec } from '../attacks.js';
import { isPokemonCard, lookupCard, namesMatch } from '../cards.js';
import { isSpecialEnergy, retreatCost, type InPlayPokemon } from '../engine.js';
import { shuffle } from '../rng.js';
import { toDiscard, clearSpecialConditions, countersMoved, devolvable, hasSpecialCondition, pokemonName, activeStadium } from '../status.js';
import { BW5, randomHandToDeck } from './bw5.js';
import { benchedSlots, damageChosen, energyCardOf, energyCards, inPlay, opponentBenchChoice, opponentTargets, same } from './common.js';
import { discardOwnEnergy, removeDefenderEnergy } from './dp1.js';
import { EX5 } from './ex5.js';
import { XY5 } from './xy5.js';

/** "Your opponent's Pokémon" at the target the player chose (the Active Pokémon, or a Benched one). */
const theirs = (ctx: AttackContext, t: 'active' | number | undefined) => (t === undefined ? null : t === 'active' ? ctx.opp.active : ctx.opp.bench[t] ?? null);

/** A "you may" asked before the attack: yes first. */
const may = (prompt: string): ChoiceSpec => ({ kind: 'boost', options: [true, false], prompt });

/** Full Retaliation: 30 more for each damage counter on each of the player's Benched Magikarp. */
const fullRetaliation: AttackEffect = {
  run(ctx) {
    const counters = ctx.me.bench.reduce((n, p) => n + (p && namesMatch(lookupCard(ctx.state.cards, p.card.defId).name, 'Magikarp') ? p.damage / 10 : 0), 0);
    ctx.hit(30 + 30 * counters);
  },
};

/** Steaming Mad: 20 for each damage counter on it, then it's Confused. */
const steamingMad: AttackEffect = {
  run(ctx) {
    ctx.hit(20 * (ctx.attacker.damage / 10));
    ctx.confuseSelf();
  },
};

export const XY7: Record<string, Record<string, AttackEffect>> = {
  // M Sceptile-EX – Jagged Saber: up to 2 Grass Energy cards from the hand onto Benched Pokémon, each healed of all its damage.
  'xy7-8': {
    'Jagged Saber': {
      run(ctx) {
        ctx.hit(100);
        const grass = ctx.me.hand.some((c) => energyCardOf(ctx.state.cards, c, 'grass'));
        if (grass && ctx.me.bench.some(Boolean)) ctx.pend({ kind: 'attachFromHand', source: 'Jagged Saber', count: 2, types: ['grass'], anyTarget: true, benchOnly: true, healAfter: 10000 });
      },
    },
  },
  // Vespiquen – Bee Revenge: 10 more for each Pokémon card in the player's discard pile.
  'xy7-10': { 'Bee Revenge': { run: (ctx) => void ctx.hit(20 + 10 * ctx.me.discard.filter((c) => isPokemonCard(lookupCard(ctx.state.cards, c.defId))).length) } },
  // Virizion – Bail Out: 2 Pokémon cards from the discard pile into the hand.
  'xy7-12': {
    'Bail Out': {
      run(ctx) {
        if (ctx.me.discard.some((c) => isPokemonCard(lookupCard(ctx.state.cards, c.defId)))) ctx.pend({ kind: 'discardToHand', source: 'Bail Out', count: 2, exact: true });
      },
    },
  },
  // Entei – Burning Roar: the top 4 cards discarded; the Fire Energy cards among them attached to the player's Pokémon.
  'xy7-14': {
    'Burning Roar': {
      run(ctx) {
        const top = ctx.me.deck.splice(0, 4);
        if (!top.length) return ctx.log('The deck is empty.');
        const fire = top.filter((c) => energyCardOf(ctx.state.cards, c, 'fire'));
        toDiscard(ctx.me, ...top.filter((c) => !fire.includes(c)));
        ctx.log(`Discarded ${top.map((c) => lookupCard(ctx.state.cards, c.defId).name).join(', ')} from the top of the deck.`);
        if (fire.length) ctx.pend({ kind: 'distributeEnergy', source: 'Burning Roar', cards: fire, any: true });
      },
    },
  },
  // Volcarona – Solar Birth: a Basic Pokémon from the deck onto the Bench, then up to 2 basic Energy cards from the deck onto it.
  'xy7-17': { 'Solar Birth': { run: (ctx) => void (ctx.me.deck.length && ctx.pend({ kind: 'pickFromDeck', source: 'Solar Birth', filter: 'basic', toBench: true, liftEnergy: true, liftCount: 2 })) } },
  // Gyarados – Full Retaliation: 30 more for each damage counter on each Benched Magikarp.
  'xy7-21': { 'Full Retaliation': fullRetaliation },
  'xyp-XY60': { 'Full Retaliation': fullRetaliation },
  // Relicanth – Deep Sea Search: up to 2 Pokémon Tool cards from the deck, shown.
  'xy7-23': { 'Deep Sea Search': { run: (ctx) => void (ctx.me.deck.length && ctx.pend({ kind: 'pickFromDeck', source: 'Deep Sea Search', filter: 'tool', reveal: true, optional: true, count: 2 })) } },
  // Kyurem-EX – Icecalibur: an Energy discarded from it; the Defending Pokémon can't attack next turn.
  'xy7-25': {
    Icecalibur: {
      run(ctx) {
        ctx.hit(130);
        discardOwnEnergy(ctx, 1, 'Icecalibur', undefined, true);
        ctx.affectDefender((e) => {
          e.noAttack = ctx.turn + 1;
          ctx.log(`${ctx.defenderDef.name} can't attack next turn.`, ctx.opp.id);
        });
      },
    },
  },
  // Ampharos-EX – Thunder Rod: any Lightning Energy cards among the top 4 attached to it; the rest shuffled back.
  'xy7-27': {
    'Thunder Rod': {
      run(ctx) {
        if (!ctx.me.deck.length) return;
        const looked = ctx.me.deck.slice(0, 4).map((c) => c.uid);
        if (!ctx.me.deck.slice(0, 4).some((c) => energyCardOf(ctx.state.cards, c, 'lightning'))) {
          ctx.log(`Looked at the top ${looked.length} cards: no Lightning Energy cards.`);
          [ctx.me.deck, ctx.state.rngState] = shuffle(ctx.me.deck, ctx.state.rngState);
          return;
        }
        ctx.pend({ kind: 'pickFromTop', source: 'Thunder Rod', looked, take: 4, basicEnergy: true, energyType: 'lightning', attachTo: 'active', shuffleOthers: true });
      },
    },
  },
  // M Ampharos-EX – Exavolt: may do 50 more and leave the Defending Pokémon Paralyzed; then 30 to itself.
  'xy7-28': {
    Exavolt: {
      choices: () => [may('Exavolt: do 50 more damage and leave the Defending Pokémon Paralyzed (30 damage to M Ampharos-EX)?')],
      run(ctx) {
        ctx.hit(ctx.choices.boost ? 170 : 120);
        if (!ctx.choices.boost) return;
        ctx.inflict('paralyzed');
        ctx.selfDamage(30);
      },
    },
  },
  // Rotom – Electric Mischief: 3 coins; a random card from the opponent's hand, shown, shuffled into their deck for each heads.
  'xy7-29': {
    'Electric Mischief': {
      run(ctx) {
        const heads = ctx.flips(3);
        if (heads && !ctx.handGuarded()) randomHandToDeck(ctx.state, ctx.opp, heads, (text) => ctx.log(text, ctx.opp.id));
      },
    },
  },
  // Machamp-EX – Steaming Mad: 20 for each damage counter on it, then it's Confused. Crazy Hammer: 80 more with a Special Condition, which ends.
  'xy7-37': {
    'Steaming Mad': steamingMad,
    'Crazy Hammer': {
      run(ctx) {
        ctx.hit(hasSpecialCondition(ctx.attacker) ? 160 : 80);
        if (hasSpecialCondition(ctx.attacker)) {
          clearSpecialConditions(ctx.attacker);
          ctx.log(`${pokemonName(ctx.state, ctx.attacker)} is no longer affected by Special Conditions.`);
        }
      },
    },
  },
  'xyp-XY108': { 'Steaming Mad': steamingMad },
  // Sableye – Bewitching Eyes: a Supporter card's effect from the opponent's discard pile (EX Hidden Legends Chimecho's Chime).
  'xy7-44': { 'Bewitching Eyes': same(() => EX5['ex5-17']?.Chime) },
  // Malamar – Entangling Control: one of the opponent's Benched Pokémon switched in and Confused. Trash Tentacle: Dig Uppercut.
  'xy7-46': {
    'Entangling Control': {
      choices: (s) => opponentBenchChoice(s, "Entangling Control: choose one of your opponent's Benched Pokémon to switch in"),
      run(ctx) {
        const slot = ctx.choices.benchSlot;
        if (slot === undefined || !ctx.opp.bench[slot]) return ctx.log('Entangling Control did nothing.');
        ctx.switchDefender(slot, { protectedToo: true });
        ctx.inflict('confused');
      },
    },
    'Trash Tentacle': same(() => BW5['bw5-56']?.['Dig Uppercut']),
  },
  // Metagross – Machine Gun Stomp: 10 more for each card in the player's hand.
  'xy7-50': { 'Machine Gun Stomp': { run: (ctx) => void ctx.hit(20 + 10 * ctx.me.hand.length) } },
  // Registeel – Forbidden Iron Hammer: an Energy discarded from the Defending Pokémon-EX.
  'xy7-51': {
    'Forbidden Iron Hammer': {
      run(ctx) {
        ctx.hit(70);
        if (ctx.defenderDef.pokemonEX) removeDefenderEnergy(ctx, 1, 'Forbidden Iron Hammer');
      },
    },
  },
  // Whimsicott – Windy Mischief: all damage counters on one of the player's Benched Pokémon moved to the Defending Pokémon.
  'xy7-56': {
    'Windy Mischief': {
      choices(s): ChoiceSpec[] {
        const options = benchedSlots(s.ownBench).filter((i) => s.ownBench[i]!.damage > 0);
        return options.length ? [{ kind: 'ownBench', options, prompt: 'Windy Mischief: choose one of your Benched Pokémon to move its damage counters from' }] : [];
      },
      run(ctx) {
        const slot = ctx.choices.ownBenchSlot;
        const from = slot === undefined ? null : ctx.me.bench[slot];
        if (!from?.damage || !ctx.opp.active) return ctx.log('Windy Mischief did nothing.');
        if (!ctx.canAffect(ctx.opp, ctx.opp.active)) return;
        const amount = from.damage;
        from.damage = 0;
        countersMoved(ctx.state, from, amount);
        ctx.opp.active.damage += amount;
        ctx.log(`Moved ${amount / 10} damage counter${amount === 10 ? '' : 's'} from ${pokemonName(ctx.state, from)} to ${pokemonName(ctx.state, ctx.opp.active)}.`);
      },
    },
  },
  // Giratina-EX – Chaos Wheel: no Pokémon Tool, Special Energy or Stadium cards from the opponent's hand next turn.
  'xy7-57': {
    'Chaos Wheel': {
      run(ctx) {
        ctx.hit(100);
        ctx.opp.noToolsStadiumsUntil = ctx.turn + 1;
        ctx.opp.noSpecialEnergyUntil = ctx.turn + 1;
        ctx.log("Your opponent can't play Pokémon Tool, Special Energy or Stadium cards from their hand during their next turn.", ctx.opp.id);
      },
    },
  },
  // Goodra – Liquid Blow: 20 to one of the opponent's Pokémon for each Colorless in its Retreat Cost. Shining Breath: no
  // Special Conditions next turn.
  'xy7-60': {
    'Liquid Blow': {
      choices: (s) => opponentTargets(s, "Liquid Blow: choose one of your opponent's Pokémon"),
      run(ctx) {
        const t = ctx.choices.oppTarget ?? 'active';
        const p = theirs(ctx, t);
        if (!p) return;
        damageChosen(ctx, t, 20 * retreatCost(p, ctx.state.cards, [ctx.opp, ctx.me], activeStadium(ctx.state)?.card));
      },
    },
    'Shining Breath': {
      run(ctx) {
        ctx.hit(110);
        (ctx.attacker.effects ??= {}).conditionProof = ctx.turn + 1;
        ctx.log(`${pokemonName(ctx.state, ctx.attacker)} can't be affected by Special Conditions during the opponent's next turn.`);
      },
    },
  },
  // Porygon – Data Check: the deck looked through, then shuffled.
  'xy7-64': {
    'Data Check': {
      run(ctx) {
        [ctx.me.deck, ctx.state.rngState] = shuffle(ctx.me.deck, ctx.state.rngState);
        ctx.log('Looked through the deck and shuffled it.');
      },
    },
  },
  // Porygon-Z – Cyber Crush: every Special Energy card on each of the opponent's Pokémon discarded. Slowing Beam: the Defending
  // Pokémon's attacks cost 1 Colorless more next turn (Graffiti).
  'xy7-66': {
    'Cyber Crush': {
      run(ctx) {
        for (const p of inPlay(ctx.opp)) {
          const specials = energyCards(p).filter((e) => isSpecialEnergy(ctx.state.cards, e));
          if (!specials.length) continue;
          const t = p === ctx.opp.active ? 'active' : ctx.opp.bench.indexOf(p);
          removeDefenderEnergy(ctx, specials.length, 'Cyber Crush', { onlySpecial: true, target: t });
        }
      },
    },
    'Slowing Beam': {
      run(ctx) {
        ctx.hit(70);
        ctx.affectDefender((e) => {
          e.graffiti = ctx.turn + 1;
          ctx.log(`${ctx.defenderDef.name}'s attacks cost 1 Colorless Energy more next turn.`, ctx.opp.id);
        });
      },
    },
  },
  // Porygon-Z – Digital Reboot: the player's Benched Pokémon devolved, as many as they like, the cards into the hand.
  'xy7-67': {
    'Digital Reboot': {
      run(ctx) {
        if (ctx.me.bench.some((p: InPlayPokemon | null) => p && devolvable(ctx.state.cards, p))) ctx.pend({ kind: 'devolveOwn', source: 'Digital Reboot', benchRepeat: true });
      },
    },
  },
  // Primal Kyogre-EX – Tidal Storm: Primal Clash's.
  'xy7-96': { 'Tidal Storm': same(() => XY5['xy5-55']?.['Tidal Storm']) },
};
