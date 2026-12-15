// XY (xy1) attack effects, by card id and attack name: the ones the shared wordings (ex-templates.ts, XY_TEMPLATES) and the
// word-for-word reprints (bw-reprints.ts) don't play. Devastating Wind, Seafaring and Eerie Impulse are worded as Reverse Spin,
// Seafaring (Plasma Freeze's Manaphy) and Deleting Glare, and play the same.
// From the text: Flash Needle's protection needs all 3 heads; Conversion Powder's Special Condition is picked before the attack;
// Magma Mantle asks first whether to discard the top card, Hypno Headbutt whether to do 30 more (then Asleep); Spirit Scream
// puts damage counters (never damage) on each Active Pokémon until it has 10 HP left, none on one with 10 or less, the
// Defending Pokémon's only if the attack can affect it; Mad Mountain counts the attacker's damage counters as its attack
// ends; Wake-Up Slap removes the Special Conditions only if the attack can affect the Defending Pokémon; Gastro Acid switches
// the Defending Pokémon's Abilities off (garbotoxinStops) through the attacking player's next turn, ending if it leaves the
// Active Spot; Mental Trash's opponent picks the cards to discard; King's Shield prevents damage only, not other effects;
// Heartfelt Song's "a Darkness Energy" is a Darkness Energy card, basic or Special (energyCardOf); Gather Energy's card goes
// to the Pokémon clicked; Energy Salon takes up to 3 basic Energy cards, each of a type not taken yet (as Lady Outing).
import type { AttackEffect, ChoiceSpec } from '../attacks.js';
import { lookupCard } from '../cards.js';
import { toDiscard, clearSpecialConditions, hasSpecialCondition, pokemonName } from '../status.js';
import { BW2 } from './bw2.js';
import { BW6 } from './bw6.js';
import { BW8 } from './bw8.js';
import { benchedSlots, energyCanMove, energyCardOf, same } from './common.js';
import { removeDefenderEnergy } from './dp1.js';
import { putCounters } from './ex2.js';
import { notNextTurn, reachesDefender } from './neo3.js';

/** A yes-or-no question asked before the attack ("you may …"): yes first. */
const may = (prompt: string): ChoiceSpec => ({ kind: 'boost', options: [true, false], prompt });

export const XY1: Record<string, Record<string, AttackEffect>> = {
  // Beedrill – Flash Needle: 40 for each of 3 heads; all heads, nothing from the opponent's attacks next turn.
  'xy1-5': {
    'Flash Needle': {
      run(ctx) {
        const heads = ctx.flips(3);
        ctx.hit(40 * heads);
        if (heads === 3) ctx.protect('preventAll');
      },
    },
  },
  // Vivillon – Conversion Powder: Asleep or Poisoned, the player's pick.
  'xy1-17': {
    'Conversion Powder': {
      choices: (): ChoiceSpec[] => [{ kind: 'condition', options: ['asleep', 'poisoned'], prompt: 'Conversion Powder: Asleep or Poisoned?' }],
      run: (ctx) => ctx.inflict(ctx.choices.condition === 'poisoned' ? 'poisoned' : 'asleep'),
    },
  },
  // Magcargo – Magma Mantle: may discard the top card of the deck; a Fire Energy card, 50 more.
  'xy1-21': {
    'Magma Mantle': {
      choices: (): ChoiceSpec[] => [may('Magma Mantle: discard the top card of your deck (a Fire Energy card: 50 more damage)?')],
      run(ctx) {
        const [card] = ctx.choices.boost ? ctx.me.deck.splice(0, 1) : [];
        if (card) {
          toDiscard(ctx.me, card);
          ctx.log(`Magma Mantle: discarded ${lookupCard(ctx.state.cards, card.defId).name} from the top of the deck.`);
        }
        const fire = !!card && lookupCard(ctx.state.cards, card.defId).kind === 'energy' && energyCardOf(ctx.state.cards, card, 'fire');
        ctx.hit(fire ? 80 : 30);
      },
    },
  },
  // Talonflame – Devastating Wind: as Reverse Spin (Plasma Storm's Gyarados).
  'xy1-28': { 'Devastating Wind': same(() => BW6['bw6-63']?.['Reverse Spin']) },
  // Lapras – Seafaring: as Plasma Freeze's Manaphy's.
  'xy1-35': { Seafaring: same(() => BW8['bw8-34']?.Seafaring) },
  // Electrode – Eerie Impulse: as Deleting Glare (Emerging Powers' Ferroseed).
  'xy1-45': { 'Eerie Impulse': same(() => BW2['bw2-46']?.['Deleting Glare']) },
  // Arbok – Gastro Acid: the Defending Pokémon has no Abilities through the player's next turn.
  'xy1-48': {
    'Gastro Acid': {
      run(ctx) {
        ctx.hit(20);
        ctx.affectDefender((e) => {
          e.noAbilities = ctx.turn + 2;
          ctx.log(`${ctx.defenderDef.name} has no Abilities until the end of ${ctx.attackerDef.name}'s player's next turn.`, ctx.opp.id);
        });
      },
    },
  },
  // Grumpig – Tricky Steps: may move an Energy attached to the Defending Pokémon to one of the opponent's Benched Pokémon.
  'xy1-50': {
    'Tricky Steps': {
      choices(s, c): ChoiceSpec[] {
        if (!s.defender.energy.length || !s.opponentBench.some(Boolean)) return [];
        const asked = [may("Tricky Steps: move an Energy attached to your opponent's Active Pokémon to 1 of their Benched Pokémon?")];
        if (!c.boost) return asked;
        return [
          ...asked,
          { kind: 'defenderEnergy', options: s.defender.energy, prompt: "Choose an Energy attached to your opponent's Active Pokémon" },
          { kind: 'opponentBench', options: benchedSlots(s.opponentBench), prompt: "Move it to which of your opponent's Benched Pokémon?" },
        ];
      },
      run(ctx) {
        ctx.hit(30);
        const defender = ctx.opp.active;
        const to = ctx.choices.benchSlot === undefined ? null : ctx.opp.bench[ctx.choices.benchSlot];
        const energy = defender?.energy.find((e) => e.uid === ctx.choices.defenderEnergyUid);
        if (!ctx.choices.boost || !defender || !to || !energy) return;
        ctx.affectDefender(() => {
          if (!energyCanMove(ctx, defender)) return;
          defender.energy = defender.energy.filter((e) => e !== energy);
          to.energy.push(energy);
          ctx.log(`Moved ${lookupCard(ctx.state.cards, energy.defId).name} from ${pokemonName(ctx.state, defender)} to ${pokemonName(ctx.state, to)}.`, ctx.opp.id);
        });
      },
    },
  },
  // Gourgeist – Spirit Scream: damage counters on each Active Pokémon until it has 10 HP left.
  'xy1-57': {
    'Spirit Scream': {
      run(ctx) {
        const toTen = (hp: number, damage: number) => Math.max(0, Math.floor((hp - damage - 10) / 10));
        putCounters(ctx, ctx.opp, ctx.defender, toTen(ctx.defenderDef.hp, ctx.defender.damage));
        const own = toTen(ctx.attackerDef.hp, ctx.attacker.damage);
        if (!own) return;
        ctx.attacker.damage += 10 * own;
        ctx.log(`Put ${own} damage counter${own === 1 ? '' : 's'} on ${ctx.attackerDef.name}.`);
      },
    },
  },
  // Rhydon – Mad Mountain: both heads, the top card of the opponent's deck discarded for each damage counter on it.
  'xy1-61': {
    'Mad Mountain': {
      run(ctx) {
        if (ctx.flips(2) < 2) return ctx.log('Mad Mountain did nothing.');
        const cards = ctx.opp.deck.splice(0, Math.floor(ctx.attacker.damage / 10));
        toDiscard(ctx.opp, ...cards);
        ctx.log(`Discarded the top ${cards.length} card${cards.length === 1 ? '' : 's'} of the opponent's deck.`, ctx.opp.id);
      },
    },
  },
  // Conkeldurr – Wake-Up Slap: 60 more to a Defending Pokémon with a Special Condition, then every Special Condition off it.
  'xy1-67': {
    'Wake-Up Slap': {
      run(ctx) {
        const affected = hasSpecialCondition(ctx.defender);
        ctx.hit(affected ? 90 : 30);
        const defender = ctx.opp.active;
        if (affected && defender && hasSpecialCondition(defender) && reachesDefender(ctx)) {
          clearSpecialConditions(defender);
          ctx.log(`${pokemonName(ctx.state, defender)} has no Special Conditions.`, ctx.opp.id);
        }
      },
    },
  },
  // Krookodile – Bother: heads, no Supporter cards from the opponent's hand next turn.
  'xy1-71': {
    Bother: {
      run(ctx) {
        ctx.hit(50);
        if (!ctx.flip()) return;
        ctx.opp.noSupportersUntil = ctx.turn + 1;
        ctx.log("Your opponent can't play Supporter cards next turn.", ctx.opp.id);
      },
    },
  },
  // Malamar – Mental Trash: the opponent flips 4 coins and discards a card of their choice from the hand for each tails.
  'xy1-76': {
    'Mental Trash': {
      run(ctx) {
        if (ctx.handGuarded()) return;
        let tails = 0;
        for (let i = 0; i < 4; i++) if (!ctx.oppFlip()) tails++;
        if (!tails || !ctx.opp.hand.length) return;
        if (tails >= ctx.opp.hand.length) {
          const gone = ctx.opp.hand.splice(0);
          toDiscard(ctx.opp, ...gone);
          return ctx.log(`Discarded ${gone.length} card${gone.length === 1 ? '' : 's'} from the hand.`, ctx.opp.id);
        }
        ctx.opponentChooses({ kind: 'discardFromHand', source: 'Mental Trash', count: tails });
      },
    },
  },
  // Aegislash – King's Shield: no damage to it next turn; not again during the player's next turn.
  'xy1-86': {
    "King's Shield": {
      run(ctx) {
        ctx.hit(50);
        ctx.protect('preventDamage');
        notNextTurn(ctx, "King's Shield");
      },
    },
  },
  // Jigglypuff – Heartfelt Song: a Darkness Energy card off the Defending Pokémon.
  'xy1-87': { 'Heartfelt Song': { run: (ctx) => removeDefenderEnergy(ctx, 1, 'Heartfelt Song', { types: ['darkness'] }) } },
  // Wigglytuff – Gather Energy: a basic Energy card from the deck onto one of the player's Pokémon.
  'xy1-89': { 'Gather Energy': { run: (ctx) => void (ctx.me.deck.length && ctx.pend({ kind: 'pickFromDeck', source: 'Gather Energy', filter: 'basicEnergy', attach: true, optional: true })) } },
  // Delcatty – Energy Salon: up to 3 basic Energy cards of different types, shown.
  'xy1-105': {
    'Energy Salon': { run: (ctx) => void (ctx.me.deck.length && ctx.pend({ kind: 'pickFromDeck', source: 'Energy Salon', filter: 'basicEnergy', count: 3, distinct: 'type', reveal: true, optional: true })) },
  },
  // Bibarel – Hypno Headbutt: may do 30 more, then it's Asleep.
  'xy1-107': {
    'Hypno Headbutt': {
      choices: (): ChoiceSpec[] => [may('Hypno Headbutt: do 30 more damage (Bibarel is then Asleep)?')],
      run(ctx) {
        ctx.hit(ctx.choices.boost ? 90 : 60);
        if (ctx.choices.boost) ctx.sleepSelf();
      },
    },
  },
  // Diggersby – Pickup: 2 Item cards from the discard pile into the hand.
  'xy1-112': { Pickup: { run: (ctx) => ctx.pend({ kind: 'discardToHand', source: 'Pickup', count: 2, filter: 'item', exact: true }) } },
};
