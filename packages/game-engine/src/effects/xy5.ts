// Primal Clash (xy5) attack effects, by card id and attack name: the ones the shared wordings (ex-templates.ts, XY_TEMPLATES:
// Grass Fire, Powerful Storm, Brilliant Arrow, Electricannon, Rock Shower, Resistance Desert, Hunt, Jagged Fang, Solar
// Generator) and the word-for-word reprints (bw-reprints.ts) don't play. Helping Hand is Black & White's (bw2.ts); Flare Bonus
// is Electribonus's (bw8.ts) for Fire with 2 cards; Giant Whirlpool returns its Energy as Dialga's Flash Cannon does
// (returnOwnEnergy); Trick moves a Pokémon Tool as Switcheroo does (dp4.ts), on either player's side.
// From the text, agreed with the user (2026-12-13): Allergic Shock Knocks Out the Defending Pokémon when an attack damages it during the
// player's next turn (while it stays the Active Pokémon, as every effect on a Defending Pokémon; nothing that saves a Pokémon
// from being Knocked Out by damage, Focus Sash and the like, helps it); Power Poison's, Jagged Fang's and Electric Shock's
// Energy is discarded after the damage, the player's pick when the cards differ; Spiral Gyration must switch with a Benched
// Pokémon when there is one (as Super Deep Dive); Spreading Flames attaches exactly 3 basic Fire Energy cards (all there are if
// fewer), each to the player's Pokémon they click; Giant Whirlpool returns 2 Energy cards providing Water (all there are if
// fewer); Tidal Storm moves 2 Energy cards (all there are if fewer; Double Colorless Energy is one card), the player's pick, to
// the Benched Pokémon they pick, then 30 to each of the opponent's Benched Pokémon-EX; Life Saver takes exactly 2 Water Pokémon
// (all there are if fewer), as Dream of Memories; Electric Shock discards every Energy card providing Lightning; Dynamite Punch's
// 20 is the attack's own damage to itself (no Weakness or Resistance, as every such damage); Megaton Slam asks whether to flip
// before the attack; Dredge finds up to 2 Energy cards, any kind; False Swipe puts damage counters, so it isn't damage (Weakness,
// Resistance and damage reductions don't change it); Trick asks which side first when both could move a Tool, and moves Team
// Flare Hyper Gear too; Twister's 70 is done only if a coin is heads; Rototiller shuffles exactly 1 card (none with an empty
// discard pile).
import type { AttackContext, AttackEffect, AttackSituation, ChoiceSpec } from '../attacks.js';
import { pokemonOn } from '../attacks.js';
import { hasType, isBasicEnergy, lookupCard } from '../cards.js';
import type { InPlayPokemon, Target } from '../engine.js';
import { shuffle } from '../rng.js';
import { inPlayDef, pokemonName } from '../status.js';
import { BW2 } from './bw2.js';
import { benchedSlots, discardOwn, discardOwnEnergy, energyCards, same } from './common.js';
import { removeDefenderEnergy, returnOwnEnergy } from './dp1.js';
import { energyCardOf, putCounters } from './ex2.js';

/** "Switch this Pokémon with 1 of your Benched Pokémon": the Benched Pokémon, asked first, when there is one. */
const switchChoice = (s: AttackSituation): ChoiceSpec[] => {
  const options = benchedSlots(s.ownBench);
  return options.length ? [{ kind: 'ownBench', options, prompt: 'Choose one of your Benched Pokémon to switch with' }] : [];
};

/** Trick: a side's Pokémon with a Pokémon Tool, and those without one, by target. */
const toolSpots = (active: InPlayPokemon | null, bench: (InPlayPokemon | null)[]) => {
  const all = [...(active ? [['active', active] as [Target, InPlayPokemon]] : []), ...benchedSlots(bench).map((i) => [i, bench[i]!] as [Target, InPlayPokemon])];
  const tooled = all.filter(([, p]) => (p.attached ?? []).some((a) => a.tool)).map(([t]) => t);
  const free = all.filter(([, p]) => !(p.attached ?? []).some((a) => a.tool)).map(([t]) => t);
  return tooled.length && free.length ? { tooled, free } : null;
};

export const XY5: Record<string, Record<string, AttackEffect>> = {
  // Beedrill – Allergic Shock: damaged by an attack during the player's next turn, the Defending Pokémon is Knocked Out (attacks.ts' fortitude).
  'xy5-3': {
    'Allergic Shock': {
      run(ctx) {
        ctx.affectDefender((e) => {
          e.allergicShock = ctx.turn + 2;
          ctx.log(`If ${ctx.defenderDef.name} is damaged by an attack during your next turn, it is Knocked Out.`, ctx.opp.id);
        });
      },
    },
  },
  // Sceptile – Power Poison: an Energy discarded from it, then the Defending Pokémon is Poisoned.
  'xy5-9': {
    'Power Poison': {
      run(ctx) {
        ctx.hit(120);
        discardOwnEnergy(ctx, 1, 'Power Poison');
        ctx.inflict('poisoned');
      },
    },
  },
  // Masquerain – Spiral Gyration: the Defending Pokémon is Confused, then it switches with a Benched Pokémon.
  'xy5-14': {
    'Spiral Gyration': {
      choices: switchChoice,
      run(ctx) {
        ctx.inflict('confused');
        if (ctx.choices.ownBenchSlot !== undefined && ctx.me.bench[ctx.choices.ownBenchSlot]) ctx.switchOwn(ctx.choices.ownBenchSlot);
      },
    },
  },
  // Illumise – Helping Hand: a basic Energy card from the deck onto a Benched Pokémon (Black & White Volbeat's).
  'xy5-18': { 'Helping Hand': same(() => BW2['bw2-11']?.['Helping Hand']) },
  // Torchic – Flare Bonus: a Fire Energy card from the hand discarded; if one is, 2 cards drawn.
  'xy5-26': {
    'Flare Bonus': {
      run(ctx) {
        if (!ctx.me.hand.some((c) => lookupCard(ctx.state.cards, c.defId).kind === 'energy' && energyCardOf(ctx.state.cards, c, 'fire'))) return ctx.log('Flare Bonus did nothing: no Fire Energy card in the hand.');
        ctx.pend({ kind: 'discardFromHand', source: 'Flare Bonus', count: 1, energyOnly: true, energyType: 'fire', drawEach: 2 });
      },
    },
  },
  // Blaziken – Spreading Flames: 3 Fire Energy cards from the discard pile onto the player's Pokémon, as they like.
  'xy5-28': {
    'Spreading Flames': {
      run(ctx) {
        const fire = ctx.me.discard.filter((c) => {
          const d = lookupCard(ctx.state.cards, c.defId);
          return isBasicEnergy(d) && d.kind === 'energy' && d.energyType === 'fire';
        });
        if (!fire.length) return ctx.log('Spreading Flames: there are no Fire Energy cards in your discard pile.');
        ctx.pend({ kind: 'attachFromDiscard', source: 'Spreading Flames', count: Math.min(3, fire.length), type: 'fire' });
      },
    },
  },
  // Kyogre-EX – Giant Whirlpool: 2 Water Energy back to the hand (keyed on its first print, the promo XY41).
  'xyp-XY41': {
    'Giant Whirlpool': {
      run(ctx) {
        ctx.hit(140);
        returnOwnEnergy(ctx, 2, 'Giant Whirlpool', ['water']);
      },
    },
  },
  // Primal Kyogre-EX – Tidal Storm: 2 Energy moved from it to a Benched Pokémon, then 30 to each of the opponent's Benched Pokémon-EX.
  'xy5-55': {
    'Tidal Storm': {
      choices(s): ChoiceSpec[] {
        const bench = benchedSlots(s.ownBench);
        const energy = energyCards(s.attacker);
        return bench.length && energy.length
          ? [
              { kind: 'ownEnergy', count: Math.min(2, energy.length), options: energy, prompt: 'Tidal Storm: choose 2 Energy cards to move' },
              { kind: 'ownBench', options: bench, prompt: 'Choose one of your Benched Pokémon to move them to' },
            ]
          : [];
      },
      run(ctx) {
        ctx.hit(150);
        const cards = ctx.attacker.energy.filter((e) => ctx.choices.energyUids?.includes(e.uid)).slice(0, 2);
        const to = ctx.choices.ownBenchSlot === undefined ? null : ctx.me.bench[ctx.choices.ownBenchSlot];
        if (cards.length && to) {
          ctx.attacker.energy = ctx.attacker.energy.filter((e) => !cards.includes(e));
          to.energy.push(...cards);
          ctx.log(`Moved ${cards.map((e) => lookupCard(ctx.state.cards, e.defId).name).join(', ')} to ${pokemonName(ctx.state, to)}.`);
        }
        ctx.opp.bench.forEach((p, i) => p && inPlayDef(ctx.state.cards, p).pokemonEX && ctx.damageBenched(ctx.opp, i, 30));
      },
    },
  },
  // Manaphy – Life Saver: 2 Water Pokémon from the discard pile into the hand.
  'xy5-56': {
    'Life Saver': {
      run(ctx) {
        const water = ctx.me.discard.filter((c) => {
          const d = lookupCard(ctx.state.cards, c.defId);
          return d.kind === 'pokemon' && !d.trainerText && hasType(d, 'water');
        });
        if (!water.length) return ctx.log('Life Saver: there are no Water Pokémon in your discard pile.');
        ctx.pend({ kind: 'discardToHand', source: 'Life Saver', count: Math.min(2, water.length), filter: 'waterPokemon', exact: true });
      },
    },
  },
  // Manectric – Electric Shock: every Lightning Energy discarded from it; the Defending Pokémon is Paralyzed.
  'xy5-61': {
    'Electric Shock': {
      run(ctx) {
        ctx.hit(70);
        discardOwn(ctx, energyCards(ctx.attacker).filter((e) => energyCardOf(ctx.state.cards, e, 'lightning')));
        ctx.inflict('paralyzed');
      },
    },
  },
  // Nidoqueen – Dynamite Punch: 20 to itself.
  'xy5-69': {
    'Dynamite Punch': {
      run(ctx) {
        ctx.hit(70);
        ctx.selfDamage(20);
      },
    },
  },
  // M Aggron-EX – Megaton Slam: if the player flips, heads 120 more, tails 20 to each of their own Benched Pokémon.
  'xy5-94': {
    'Megaton Slam': {
      choices: (): ChoiceSpec[] => [{ kind: 'boost', options: [true, false], prompt: 'Megaton Slam: flip a coin? (Heads: 120 more damage. Tails: 20 damage to each of your Benched Pokémon.)' }],
      run(ctx) {
        if (!ctx.choices.boost) return void ctx.hit(120);
        if (ctx.flip()) return void ctx.hit(240);
        ctx.hit(120);
        ctx.benchDamage(ctx.me, 20);
      },
    },
  },
  // Excadrill – Dredge: 2 Energy cards from the deck onto it.
  'xy5-97': {
    Dredge: { run: (ctx) => void (ctx.me.deck.length && ctx.pend({ kind: 'pickFromDeck', source: 'Dredge', filter: 'energy', attachToActive: true, count: 2, optional: true })) },
  },
  // Doublade – False Swipe: heads, damage counters on the Defending Pokémon until it has 10 HP left.
  'xy5-99': {
    'False Swipe': {
      run(ctx) {
        if (!ctx.flip()) return ctx.log('False Swipe did nothing.');
        const left = inPlayDef(ctx.state.cards, ctx.defender).hp - ctx.defender.damage;
        if (left > 10) putCounters(ctx, ctx.opp, ctx.defender, Math.floor((left - 10) / 10));
      },
    },
  },
  // Mr. Mime – Trick: a Pokémon Tool moved from one of a player's Pokémon to another of theirs with none.
  'xy5-101': {
    Trick: {
      choices(s, c): ChoiceSpec[] {
        const own = toolSpots(s.attacker, s.ownBench);
        const opp = toolSpots(s.defender, s.opponentBench);
        const specs: ChoiceSpec[] = own && opp ? [{ kind: 'side', options: ['opponent', 'own'], prompt: "Trick: move a Pokémon Tool between your opponent's Pokémon or yours?" }] : [];
        const side = own && opp ? c.side : own ? 'own' : opp ? 'opponent' : undefined;
        if (side === 'own') specs.push({ kind: 'ownPokemon', options: own!.tooled, prompt: 'Choose one of your Pokémon to move its Pokémon Tool from' }, { kind: 'ownPokemonTo', options: own!.free, prompt: 'Choose the Pokémon to move it to' });
        if (side === 'opponent') specs.push({ kind: 'opponentPokemon', options: opp!.tooled, prompt: "Choose one of your opponent's Pokémon to move its Pokémon Tool from" }, { kind: 'opponentPokemonTo', options: opp!.free, prompt: 'Choose the Pokémon to move it to' });
        return specs;
      },
      run(ctx) {
        const mine = ctx.choices.ownTarget !== undefined;
        const side = mine ? ctx.me : ctx.opp;
        const fromT = mine ? ctx.choices.ownTarget : ctx.choices.oppTarget;
        const toT = mine ? ctx.choices.ownTo : ctx.choices.oppTo;
        const from = fromT === undefined ? null : pokemonOn(side.active, side.bench, fromT);
        const to = toT === undefined ? null : pokemonOn(side.active, side.bench, toT);
        const tool = from?.attached?.find((a) => a.tool);
        if (!from || !to || from === to || !tool || (to.attached ?? []).some((a) => a.tool)) return ctx.log('Trick did nothing.');
        if (!mine && (!ctx.canAffect(ctx.opp, from) || !ctx.canAffect(ctx.opp, to))) return;
        from.attached = from.attached!.filter((a) => a !== tool);
        (to.attached ??= []).push(tool);
        ctx.log(`Moved ${lookupCard(ctx.state.cards, tool.card.defId).name} to ${pokemonName(ctx.state, to)}.`, side.id);
      },
    },
  },
  // Kingdra – Twister: 2 coins; both tails, nothing; otherwise 70 and an Energy off the Defending Pokémon for each heads.
  'xy5-107': {
    Twister: {
      run(ctx) {
        const heads = ctx.flips(2);
        if (!heads) return ctx.log('Twister did nothing.');
        ctx.hit(70);
        removeDefenderEnergy(ctx, heads, 'Twister');
      },
    },
  },
  // Bunnelby – Rototiller: a card from the discard pile shuffled into the deck.
  'xy5-121': {
    Rototiller: {
      choices: (s): ChoiceSpec[] => (s.ownDiscard.length ? [{ kind: 'ownDiscard', min: 1, max: 1, options: s.ownDiscard, prompt: 'Rototiller: choose a card from your discard pile to shuffle into your deck' }] : []),
      run(ctx: AttackContext) {
        const card = ctx.me.discard.find((c) => ctx.choices.discardUids?.includes(c.uid));
        if (!card) return ctx.log('Rototiller: your discard pile is empty.');
        ctx.me.discard = ctx.me.discard.filter((c) => c !== card);
        ctx.me.deck.push(card);
        [ctx.me.deck, ctx.state.rngState] = shuffle(ctx.me.deck, ctx.state.rngState);
        ctx.log(`Shuffled ${lookupCard(ctx.state.cards, card.defId).name} from the discard pile into the deck.`);
      },
    },
  },
};
