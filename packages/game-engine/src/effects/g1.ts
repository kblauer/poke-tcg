// Generations (g1, with its Radiant Collection's RC cards) attack effects, by card id and attack name: the ones the word-for-word
// reprints (bw-reprints.ts: most of the set, Jolteon-EX's and Sylveon-EX's second prints too) don't play. Flare Bonus is
// Flashfire Torchic's (xy5.ts) with 3 cards; Recall is Genetic Memory's (Neo Revelation Kingdra: an attack of a card this
// Pokémon evolved from, with that attack's own questions and effect but not its cost); Flash Ray is Steel Slash's for Basic
// Pokémon (`basicDamageProof`, attacks.ts' armor: damage only, as Intimidating Mane); Scavenge's Item card comes back as
// Pickup's (`discardToHand`, 'item').
// From the text, agreed with the user (2026-12-13): Dread Launcher discards 2 Water Energy after the damage, an amount (as Dual
// Blizzard: Double Colorless Energy provides none), the player's pick when the cards differ; Flash Ray covers attacks from any
// Basic Pokémon (either player's, as the series' protections that don't say whose) and only their damage; Nature's Breath
// heals 30 with any Stadium in play, either player's, after the damage; Spacing Out can be used with no damage on Slowpoke;
// Scavenge's Psychic Energy is an amount of 1 (an Energy card providing Psychic), the Item card taken after (none with no Item
// card in the discard pile); Precious Ribbon's Fairy Energy is an Energy card providing Fairy (Rainbow Energy too), it and the
// Benched Pokémon picked before the attack, healed only if it moves (Brock's Protection and the like keep it); Fairy Friend
// reads the Benched Pokémon's types as they are in play; Warble finds Pokémon named Fletchling (its variants too: namesMatch),
// shown; Playful does nothing on tails (no damage) and counts the damage counters on Charmander as the attack begins; Recall
// offers every attack of every card under Charizard, Charmander's and Charmeleon's (and their own Recall-like attacks).
import type { AttackContext, AttackEffect, AttackSituation, ChoiceSpec } from '../attacks.js';
import { hasType, lookupCard } from '../cards.js';
import { inPlayDef, pokemonName, stadiumInPlay } from '../status.js';
import { isItemCard } from '../trainers.js';
import { askAfter, benchedSlots, discardOwnEnergy, energyCanMove, energyCardOf, energyCards } from './common.js';
import { attackEffect } from './index.js';

/** Recall: the attacks of the cards this Pokémon evolved from, Basic first. */
const previous = (s: Pick<AttackSituation, 'attacker' | 'cards'>) =>
  s.attacker.evolvedFrom.flatMap((c) => {
    const d = lookupCard(s.cards, c.defId);
    return d.kind === 'pokemon' ? d.attacks.map((attack) => ({ attack, source: d.id, from: d.name })) : [];
  });

/** Precious Ribbon: the Energy cards on it providing Fairy. */
const fairyOn = (s: Pick<AttackSituation, 'attacker' | 'cards'>) => energyCards(s.attacker).filter((e) => energyCardOf(s.cards, e, 'fairy'));

/** Flare Bonus: a Fire Energy card in the hand. */
const fireInHand = (ctx: AttackContext) => ctx.me.hand.some((c) => lookupCard(ctx.state.cards, c.defId).kind === 'energy' && energyCardOf(ctx.state.cards, c, 'fire'));

export const G1: Record<string, Record<string, AttackEffect>> = {
  // Leafeon-EX – Nature's Breath: with any Stadium in play, 30 more and 30 healed from it.
  'g1-10': {
    "Nature's Breath": {
      run(ctx) {
        const stadium = !!stadiumInPlay(ctx.state);
        ctx.hit(stadium ? 120 : 90);
        if (stadium) ctx.heal(30);
      },
    },
  },
  // Ninetales-EX – Flare Bonus: a Fire Energy card from the hand discarded; if one is, 3 cards drawn.
  'g1-13': {
    'Flare Bonus': {
      run(ctx) {
        if (!fireInHand(ctx)) return ctx.log('Flare Bonus did nothing: no Fire Energy card in the hand.');
        ctx.pend({ kind: 'discardFromHand', source: 'Flare Bonus', count: 1, energyOnly: true, energyType: 'fire', drawEach: 3 });
      },
    },
  },
  // M Blastoise-EX – Dread Launcher: tails, 2 Water Energy discarded from it (an amount).
  'g1-18': {
    'Dread Launcher': {
      run(ctx) {
        ctx.hit(180);
        if (!ctx.flip()) discardOwnEnergy(ctx, 2, 'Dread Launcher', ['water'], true);
      },
    },
  },
  // Jolteon-EX – Flash Ray: no damage to it from Basic Pokémon's attacks during the opponent's next turn (attacks.ts).
  'g1-28': {
    'Flash Ray': {
      run(ctx) {
        ctx.hit(70);
        (ctx.attacker.effects ??= {}).basicDamageProof = ctx.turn + 1;
        ctx.log(`${ctx.attackerDef.name} takes no damage from Basic Pokémon's attacks next turn.`);
      },
    },
  },
  // Slowpoke – Spacing Out: heads, 10 healed from it; Scavenge: a Psychic Energy discarded from it, then an Item card from the discard pile into the hand.
  'g1-32': {
    'Spacing Out': {
      run(ctx) {
        if (ctx.flip()) ctx.heal(10);
        else ctx.log('Spacing Out did nothing.');
      },
    },
    Scavenge: {
      run(ctx) {
        if (!discardOwnEnergy(ctx, 1, 'Scavenge', ['psychic'], true)) return ctx.log(`Scavenge did nothing: ${ctx.attackerDef.name} has no Psychic Energy attached.`);
        if (!ctx.me.discard.some((c) => isItemCard(ctx.state.cards, c))) return ctx.log('Scavenge: there is no Item card in the discard pile.');
        askAfter(ctx, { kind: 'discardToHand', source: 'Scavenge', count: 1, filter: 'item', exact: true });
      },
    },
  },
  // Sylveon-EX – Precious Ribbon: a Fairy Energy moved from it to a Benched Pokémon; if it is, 50 healed from that Pokémon.
  'g1-RC21': {
    'Precious Ribbon': {
      choices(s): ChoiceSpec[] {
        const bench = benchedSlots(s.ownBench);
        const fairy = fairyOn(s);
        if (!bench.length || !fairy.length) return [];
        return [
          { kind: 'ownEnergy', count: 1, options: fairy, prompt: 'Choose a Fairy Energy to move' },
          { kind: 'ownBench', options: bench, prompt: 'Choose one of your Benched Pokémon to move it to' },
        ];
      },
      run(ctx) {
        ctx.hit(100);
        const to = ctx.choices.ownBenchSlot === undefined ? null : ctx.me.bench[ctx.choices.ownBenchSlot];
        const energy = ctx.attacker.energy.find((e) => e.uid === ctx.choices.energyUids?.[0] && !e.provides);
        if (!to || !energy || !energyCanMove(ctx, ctx.attacker)) return;
        ctx.attacker.energy = ctx.attacker.energy.filter((e) => e !== energy);
        to.energy.push(energy);
        const healed = Math.min(50, to.damage);
        to.damage -= healed;
        ctx.log(`Moved ${lookupCard(ctx.state.cards, energy.defId).name} to ${pokemonName(ctx.state, to)}${healed ? ` and healed ${healed} damage from it` : ''}.`);
      },
    },
  },
  // Altaria – Fairy Friend: 30 more with any Fairy Pokémon on the Bench.
  'g1-RC24': {
    'Fairy Friend': { run: (ctx) => void ctx.hit(ctx.me.bench.some((p) => !!p && hasType(inPlayDef(ctx.state.cards, p), 'fairy')) ? 60 : 30) },
  },
  // Fletchling – Warble: up to 2 Fletchling from the deck into the hand, shown.
  'g1-RC25': {
    Warble: {
      run(ctx) {
        if (!ctx.me.deck.length) return ctx.log('Warble did nothing: the deck is empty.');
        ctx.pend({ kind: 'pickFromDeck', source: 'Warble', filter: 'named', name: 'Fletchling', count: 2, reveal: true, optional: true });
      },
    },
  },
  // Charmander – Playful: heads, 20 for each damage counter on it.
  'g1-RC3': {
    Playful: {
      run(ctx) {
        const counters = Math.floor(ctx.attacker.damage / 10);
        if (!ctx.flip()) return ctx.log('Playful did nothing.');
        if (!counters) return ctx.log(`Playful did nothing: ${ctx.attackerDef.name} has no damage counters.`);
        ctx.hit(20 * counters);
      },
    },
  },
  // Charizard – Recall: an attack of a card it evolved from, used as this attack.
  'g1-RC5': {
    Recall: {
      choices(s, c): ChoiceSpec[] {
        const lower = previous(s);
        if (!lower.length) return [];
        const spec: ChoiceSpec = { kind: 'amount', options: lower.map((_, i) => i), labels: lower.map((u) => `${u.from}: ${u.attack.name}`), prompt: 'Choose an attack from the cards Charizard evolved from' };
        const copied = c.amount === undefined ? undefined : lower[c.amount];
        return [spec, ...((copied && attackEffect(copied.source, copied.attack.name)?.choices?.(s, c)) ?? [])];
      },
      run(ctx) {
        const copied = previous({ attacker: ctx.attacker, cards: ctx.state.cards })[ctx.choices.amount ?? -1];
        if (!copied) return ctx.log('Recall had no attack to use.');
        ctx.log(`Recall uses ${copied.from}'s ${copied.attack.name}.`);
        ctx.useAttack(copied.attack, copied.source);
      },
    },
  },
};
