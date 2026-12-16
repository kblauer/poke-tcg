// Fates Collide (xy10) Trainer cards, by card id: the ones that aren't word-for-word reprints (bw-reprints.ts; Fairy Garden,
// N, Old Amber Aerodactyl, Pokémon Fan Club, Random Receiver, Scorched Earth, Shauna, Ultra Ball, Double Colorless Energy and
// Strong Energy play as their first prints). Lass's Special, N, Shauna and Team Rocket's Handiwork are Supporters; Chaos Tower
// a Stadium facing a player (as Reverse Valley: `stadiumFacing`, its rules refreshHideout's and conditionBarred's); the three
// Spirit Links (`spiritLink`), Bent Spoon (attacks.ts, as Wonder Energy for the opponent's attacks' effects), Energy Pouch
// (engine.ts' knockOut, as Time Shard) and Power Memory (its attack as G Booster's, `machineFor` Zygarde-EX) are Pokémon Tools;
// the rest are Items. Devolution Spray plays as Dark Explorers', the Fossils as Noble Victories' (`fossilItem`).
// From the text, to confirm with the user: Chaos Tower faces the player whose Pokémon can't be Asleep or Paralyzed (the other
// player's can't be Confused or Poisoned), its player picking which; Energy Reset takes Energy cards (1 at least), from any of
// the player's Pokémon; Fairy Drop needs damage to heal on a Pokémon with any Energy providing Fairy; Fossil Excavation Kit
// takes 2 cards (all there are if fewer); Lass's Special counts the opponent's Benched Basic Pokémon as it's played (none: it
// can still be played, drawing nothing); Mega Catcher can't be played while the opponent's Active Pokémon has Ω Barrier (as
// Lysandre); Power Memory's attack discards 3 Energy, an amount (Double Colorless Energy alone pays 2); Team Rocket's Handiwork
// discards up to 4 (all there are if fewer).
import { isBasicInPlay, lookupCard, namesMatch, type Attack } from '../cards.js';
import { activeLock, counts, energyPool } from '../engine.js';
import { pokemonAt, trainerProof } from '../powers.js';
import { toDiscard, cleanCard, inPlayDef, omegaBarrier, pokemonName } from '../status.js';
import { swapActive, targetsOf, type TrainerEffect, type TrainerSituation } from '../trainers.js';
import { BW6_TRAINERS } from './bw6-trainers.js';
import { fossilItem } from './bw3-trainers.js';
import { tool } from './neo1-trainers.js';
import { spiritLink } from './xy6-trainers.js';

/** Fairy Drop: the player's damaged Pokémon with Energy providing Fairy attached. */
const fairyDamaged = (s: Pick<TrainerSituation, 'me' | 'cards'>) => targetsOf(s.me).filter((t) => pokemonAt(s.me, t)!.damage > 0 && energyPool(pokemonAt(s.me, t)!, s.cards).some((e) => counts(e, 'fairy')));

/** Fossil Excavation Kit: the cards it can take from the discard pile. */
const FOSSILS = ['Helix Fossil Omanyte', 'Dome Fossil Kabuto', 'Old Amber Aerodactyl'];
const fossilsIn = (s: Pick<TrainerSituation, 'me' | 'cards'>) => s.me.discard.filter((c) => FOSSILS.includes(lookupCard(s.cards, c.defId).name));

/** Mega Catcher: the opponent's Benched Mega Evolution Pokémon. */
const benchedMegas = (s: Pick<TrainerSituation, 'opp' | 'cards'>) => targetsOf(s.opp).filter((t) => t !== 'active' && inPlayDef(s.cards, pokemonAt(s.opp, t)!).stage === 'mega');

/** Energy Reset: every Energy card attached to the player's Pokémon. */
const ownEnergy = (s: Pick<TrainerSituation, 'me'>) => targetsOf(s.me).flatMap((t) => pokemonAt(s.me, t)!.energy.filter((e) => !e.provides));

const ALL_CELLS_BURN: Attack = { name: 'All Cells Burn', cost: ['fighting', 'fighting', 'colorless'], damage: 200, damageText: '200', text: 'Discard 3 Energy attached to this Pokémon.' };

export const XY10_TRAINERS: Record<string, TrainerEffect> = {
  // Alakazam Spirit Link, Altaria Spirit Link, Audino Spirit Link: becoming the Mega Pokémon doesn't end the turn.
  'xy10-90': spiritLink('Alakazam Spirit Link', 'M Alakazam-EX'),
  'xy10-91': spiritLink('Altaria Spirit Link', 'M Altaria-EX'),
  'xy10-92': spiritLink('Audino Spirit Link', 'M Audino-EX'),
  // Bent Spoon: the opponent's attacks do nothing to its Pokémon but damage (attacks.ts).
  'xy10-93': tool('Bent Spoon'),
  // Chaos Tower (Stadium): the player it faces has Pokémon that can't be Asleep or Paralyzed; the other player's can't be Confused or Poisoned.
  'xy10-94': {
    stadium: true,
    choices: () => [{ kind: 'pick', field: 'pick', options: [0, 1], labels: ["It faces your opponent (their Pokémon can't be Asleep or Paralyzed; yours can't be Confused or Poisoned)", "It faces you (your Pokémon can't be Asleep or Paralyzed; your opponent's can't be Confused or Poisoned)"], prompt: 'Chaos Tower: which way does it face?' }],
    stadiumFacing: (ctx) => (ctx.choices.pick === 1 ? ctx.me.id : ctx.opp.id),
  },
  // Devolution Spray: as Dark Explorers'.
  'xy10-95': BW6_TRAINERS['bw6-113']!,
  // Dome Fossil Kabuto, Helix Fossil Omanyte: as Noble Victories' Fossils.
  'xy10-96': fossilItem('Dome Fossil Kabuto', 'Kabuto'),
  'xy10-102': fossilItem('Helix Fossil Omanyte', 'Omanyte'),
  // Energy Pouch: Knocked Out by the opponent's attack damage, its Pokémon's basic Energy cards into the hand (engine.ts).
  'xy10-97': tool('Energy Pouch'),
  // Energy Reset: any Energy cards attached to the player's Pokémon into the hand.
  'xy10-98': {
    blocked: (s) => (ownEnergy(s).length ? null : 'None of your Pokémon have Energy attached'),
    choices: (s) => [{ kind: 'cards', field: 'energyUids', min: 1, max: ownEnergy(s).length, options: ownEnergy(s), prompt: 'Energy Reset: choose the Energy cards to put into your hand' }],
    play(ctx) {
      for (const t of targetsOf(ctx.me)) {
        const p = pokemonAt(ctx.me, t)!;
        const back = p.energy.filter((e) => !e.provides && ctx.choices.energyUids?.includes(e.uid));
        if (!back.length) continue;
        p.energy = p.energy.filter((e) => !back.includes(e));
        ctx.me.hand.push(...back.map(cleanCard));
        ctx.log(`Put ${back.map((e) => lookupCard(ctx.state.cards, e.defId).name).join(', ')} from ${pokemonName(ctx.state, p)} into the hand.`);
      }
    },
  },
  // Fairy Drop: 50 damage healed from one of the player's Pokémon with Fairy Energy attached.
  'xy10-99': {
    blocked: (s) => (fairyDamaged(s).length ? null : 'None of your Pokémon with Fairy Energy attached have damage counters'),
    choices: (s) => [{ kind: 'pokemon', field: 'target', side: 'own', options: fairyDamaged(s), prompt: 'Fairy Drop: choose a Pokémon to heal' }],
    play(ctx) {
      const p = pokemonAt(ctx.me, ctx.choices.target!);
      if (!p) return;
      const healed = Math.min(50, p.damage);
      p.damage -= healed;
      ctx.log(`Healed ${healed} damage from ${pokemonName(ctx.state, p)}.`);
    },
  },
  // Fossil Excavation Kit: 2 Helix Fossil Omanyte, Dome Fossil Kabuto or Old Amber Aerodactyl cards from the discard pile into the hand.
  'xy10-101': {
    blocked: (s) => (fossilsIn(s).length ? null : 'You have no Fossil cards it can take in your discard pile'),
    choices: (s) => {
      const n = Math.min(2, fossilsIn(s).length);
      return [{ kind: 'cards', field: 'discardUids', min: n, max: n, options: fossilsIn(s), prompt: `Fossil Excavation Kit: choose ${n} card${n === 1 ? '' : 's'} from your discard pile` }];
    },
    play(ctx) {
      const taken = fossilsIn({ me: ctx.me, cards: ctx.state.cards }).filter((c) => ctx.choices.discardUids?.includes(c.uid)).slice(0, 2);
      ctx.me.discard = ctx.me.discard.filter((c) => !taken.includes(c));
      ctx.me.hand.push(...taken);
      if (taken.length) ctx.log(`Put ${taken.map((c) => lookupCard(ctx.state.cards, c.defId).name).join(', ')} from the discard pile into the hand.`);
    },
  },
  // Lass's Special (Supporter): a card drawn for each of the opponent's Benched Basic Pokémon.
  'xy10-103': {
    supporter: true,
    play(ctx) {
      const n = ctx.opp.bench.filter((p) => p && isBasicInPlay(inPlayDef(ctx.state.cards, p))).length;
      if (!n) return ctx.log("Lass's Special: your opponent has no Benched Basic Pokémon.");
      ctx.draw(ctx.me, n);
    },
  },
  // Mega Catcher: one of the opponent's Benched Mega Evolution Pokémon switched with their Active Pokémon.
  'xy10-104': {
    blocked: (s) =>
      omegaBarrier(s.cards, s.opp.active)
        ? "Ω Barrier: Mega Catcher can't switch your opponent's Active Pokémon"
        : (trainerProof(s.opp, [s.me, s.opp], s.cards) ?? (benchedMegas(s).length ? activeLock(s.opp, [s.me, s.opp], s.cards) : 'Your opponent has no Mega Evolution Pokémon on their Bench')),
    choices: (s) => [{ kind: 'pokemon', field: 'oppTarget', side: 'opp', options: benchedMegas(s), prompt: "Mega Catcher: choose one of your opponent's Benched Mega Evolution Pokémon" }],
    play(ctx) {
      if (typeof ctx.choices.oppTarget === 'number') swapActive(ctx.state, ctx.opp, ctx.choices.oppTarget);
    },
  },
  // Power Memory: the Zygarde-EX it's attached to can use All Cells Burn (its effect in xy10.ts).
  'xy10-108': { ...tool('Power Memory'), technicalMachine: ALL_CELLS_BURN, machineFor: (d) => namesMatch(d.name, 'Zygarde-EX') },
  // Team Rocket's Handiwork (Supporter): 2 coins, the top 2 cards of the opponent's deck discarded for each heads.
  'xy10-112': {
    supporter: true,
    play(ctx) {
      const heads = [ctx.flip(), ctx.flip()].filter(Boolean).length;
      if (!heads) return ctx.log("Team Rocket's Handiwork did nothing.");
      const top = ctx.opp.deck.splice(0, 2 * heads);
      toDiscard(ctx.opp, ...top);
      ctx.log(top.length ? `Discarded ${top.map((c) => lookupCard(ctx.state.cards, c.defId).name).join(', ')} from the top of your opponent's deck.` : "Your opponent's deck is empty.");
    },
  },
};
