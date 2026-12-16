// Hidden Fates' Shiny Vault (sma) effects, by card id. Nearly every card reprints an earlier one, but TCGdex writes the Shiny
// Vault's text a little differently (straight apostrophes, the rules' reminders on the Trainer cards, the cost's order, the
// damage's "+" and "×", which the seed's TCGDEX_FIXES gives back), so the reprint generator (bw-reprints.ts) misses them: they
// play as their first print here, the Abilities and Trainer cards through SMA_FIRST_PRINTS (index.ts) and the attacks through
// `same`, by name. Cards that are the same as an SM Black Star Promo played as a later print (SMP_REPRINTS, smp.ts) play as that print.
// Their own (Dragon Majesty's, which TCGdex has no pictures for, so it isn't in the snapshot): Quagsire's Wash Out, Charmeleon's
// Burning Fighter, Altaria-GX's Bright Tone (as Verdict-GX's protection) and Euphoria-GX; Reshiram-GX's is the promo SM137's,
// keyed on the promo.
// From the text (to confirm with the user): Wash Out moves a card providing Water Energy (as Leaf Tornado's typed moves) from a
// Benched Pokémon to the Active one, once for each use; Burning Fighter attaches the Fire Energy cards (basic or Special) among
// the 5 discarded, to the Charmeleon; Euphoria-GX's sleep goes through the usual protections and its healing is all of the
// player's Pokémon; Flame Charge's 2 Fire Energy cards are basic or Special; Vermilion-GX attaches Fire Energy cards (basic or
// Special) one at a time, each to a Pokémon clicked after it.
// The CPUs' GX rules (mine, to confirm): Euphoria-GX with 100 damage or more on the player's Pokémon (as Grand Echo-GX); the
// first prints' rules come with their attacks (common.ts' `same`).
import type { AttackEffect } from '../attacks.js';
import { lookupCard } from '../cards.js';
import { counts, energyPool, type CardInstance, type InPlayPokemon } from '../engine.js';
import { pokemonAt, type PowerEffect } from '../powers.js';
import { pokemonName } from '../status.js';
import { targetsOf } from '../trainers.js';
import { ABILITY, inPlay, onEvolveMay, same } from './common.js';
import { healUpTo } from './si1.js';
import { SM1 } from './sm1.js';
import { SM2 } from './sm2.js';
import { SM3 } from './sm3.js';
import { SM4 } from './sm4.js';
import { SM5 } from './sm5.js';
import { SM6 } from './sm6.js';
import { SM7 } from './sm7.js';
import { SM9 } from './sm9.js';

/** Shiny Vault cards whose Ability or Trainer effect is their first print's (index.ts reads it as the reprint table). */
export const SMA_FIRST_PRINTS: Record<string, string> = {
  'sma-SV15': 'sm3-50', // Seviper: More Poison
  'sma-SV37': 'bw6-84', // Altaria: Fight Song ("to your opponent's Active Pokémon", the older card's "to the Active Pokémon")
  'sma-SV41': 'sm1-101', // Eevee: Energy Evolution
  'sma-SV44': 'smp-SM13', // Oranguru: Instruct
  'sma-SV55': 'sm5-39', // Glaceon-GX: Freezing Gaze
  'sma-SV57': 'sm7-48', // Electrode-GX: Extra Energy Bomb
  'sma-SV61': 'sm7-66', // Banette-GX: Shady Move
  'sma-SV66': 'sm2-74', // Lycanroc-GX: Bloodthirsty Eyes
  'sma-SV67': 'sm9-82', // Lycanroc-GX: Twilight Eyes
  'sma-SV72': 'sm7-90', // Scizor-GX: Danger Perception
  'sma-SV74': 'sm7-102', // Stakataka-GX: Ultra Wall
  'sma-SV75': 'sm3-93', // Gardevoir-GX: Secret Spring
  'sma-SV79': 'smp-SM91', // Silvally-GX: Gyro Unit
  'sma-SV93': 'sm2-47', // Tapu Koko-GX: Aero Trail
  'sma-SV94': 'sm2-60', // Tapu Lele-GX: Wonder Tag
  'sma-SV81': 'sm8-168', // Aether Foundation Employee
  'sma-SV82': 'sm5-119', // Cynthia
  'sma-SV83': 'xy8-136', // Fisherman
  'sma-SV84': 'sm3-115', // Guzma
  'sma-SV85': 'sm7-133', // Hiker
  'sma-SV86': 'sm6-109', // Lady
  'sma-SV87': 'sm2-116', // Aether Paradise Conservation Area (by name in attacks.ts too)
  'sma-SV88': 'sm2-120', // Brooklet Hill
  'sma-SV89': 'sm5-130', // Mt. Coronet
  'sma-SV90': 'sm7-143', // Shrine of Punishment
};

/** The player's Pokémon card providing Water Energy (Wash Out). */
const water = (cards: Parameters<typeof energyPool>[1], p: InPlayPokemon, e: CardInstance) => !e.provides && energyPool({ ...p, energy: [e] }, cards).some((t) => counts(t, 'water'));

export const SMA_POWERS: Record<string, PowerEffect> = {
  // Quagsire – Wash Out: as often as the player likes, a Water Energy from a Benched Pokémon to the Active Pokémon.
  'sma-SV10': {
    ...ABILITY,
    blocked: (s) => (!s.me.active ? 'You have no Active Pokémon' : s.me.bench.some((p) => p && p.energy.some((e) => water(s.cards, p, e))) ? null : 'None of your Benched Pokémon have Water Energy'),
    choices(s, c) {
      const from = targetsOf(s.me).filter((t) => t !== 'active' && pokemonAt(s.me, t)!.energy.some((e) => water(s.cards, pokemonAt(s.me, t)!, e)));
      const specs = [{ kind: 'ownPokemon' as const, field: 'from' as const, options: from, prompt: 'Wash Out: move a Water Energy from which of your Benched Pokémon?' }];
      if (c.from === undefined || !from.includes(c.from)) return specs;
      const p = pokemonAt(s.me, c.from)!;
      return [...specs, { kind: 'attachedEnergy', field: 'energyUid', options: p.energy.filter((e) => water(s.cards, p, e)), prompt: 'Wash Out: choose the Water Energy' }];
    },
    use(ctx) {
      const from = ctx.choices.from === undefined || ctx.choices.from === 'active' ? null : pokemonAt(ctx.me, ctx.choices.from);
      const to = ctx.me.active;
      const energy = from?.energy.find((e) => e.uid === ctx.choices.energyUid && water(ctx.state.cards, from, e));
      if (!from || !to || !energy) return;
      from.energy = from.energy.filter((e) => e !== energy);
      to.energy.push(energy);
      ctx.log(`Wash Out: moved ${lookupCard(ctx.state.cards, energy.defId).name} from ${pokemonName(ctx.state, from)} to ${pokemonName(ctx.state, to)}.`);
    },
  },
  // Charmeleon – Burning Fighter: evolving from the hand, the top 5 cards may be discarded, the Fire Energy cards among them attached to it.
  'sma-SV7': { ...ABILITY, ...onEvolveMay('burningFighter', 'Burning Fighter') },
};

export const SMA: Record<string, Record<string, AttackEffect>> = {
  'sma-SV24': { Sledgehammer: same(() => SM6['sm6-77']?.Sledgehammer) },
  'sma-SV26': { "Lord's Valley": same(() => SM6['sm6-80']?.['Lord’s Valley']) },
  'sma-SV33': { 'Divine Paper': same(() => SM7['sm7-101']?.['Divine Paper']) },
  'sma-SV40': { 'Royal Blades': same(() => SM5['sm5-99']?.['Royal Blades']) },
  'sma-SV41': { 'Quick Draw': same(() => SM1['sm1-101']?.['Quick Draw']) },
  'sma-SV48': { 'First Impression': same(() => SM3['sm3-17']?.['First Impression']) },
  'sma-SV49': { 'Raging Out-GX': same(() => SM3['sm3-20']?.['Raging Out-GX']) },
  'sma-SV5': { 'White Ray': same(() => SM6['smp-SM115']?.['White Ray']) },
  'sma-SV50': { 'Eternal Flame-GX': same(() => SM3['sm3-21']?.['Eternal Flame-GX']) },
  'sma-SV55': { 'Polar Spear-GX': same(() => SM5['sm5-39']?.['Polar Spear-GX']) },
  'sma-SV57': { 'Crush and Burn-GX': same(() => SM7['sm7-48']?.['Crush and Burn-GX']) },
  'sma-SV61': { 'Shadow Chant': same(() => SM7['sm7-66']?.['Shadow Chant']), 'Tomb Hunt-GX': same(() => SM7['sm7-66']?.['Tomb Hunt-GX']) },
  'sma-SV63': { 'Beast Raid': same(() => SM6['sm6-56']?.['Beast Raid']), 'Stinger-GX': same(() => SM6['sm6-56']?.['Stinger-GX']) },
  'sma-SV64': { 'Aura Strike': same(() => SM6['smp-SM100']?.['Aura Strike']), 'Cantankerous Beatdown-GX': same(() => SM6['smp-SM100']?.['Cantankerous Beatdown-GX']) },
  'sma-SV65': { 'Verdict-GX': same(() => SM6['sm6-73']?.['Verdict-GX']) },
  'sma-SV66': { 'Dangerous Rogue-GX': same(() => SM2['sm2-74']?.['Dangerous Rogue-GX']) },
  'sma-SV67': { 'Splintered Shards-GX': same(() => SM9['sm9-82']?.['Splintered Shards-GX']) },
  'sma-SV68': { 'Absorption-GX': same(() => SM4['smp-SM69']?.['Absorption-GX']) },
  'sma-SV72': { 'Cross-Cut-GX': same(() => SM7['sm7-90']?.['Cross-Cut-GX']) },
  'sma-SV74': { 'Assembly-GX': same(() => SM7['sm7-102']?.['Assembly-GX']) },
  'sma-SV75': { 'Twilight-GX': same(() => SM3['sm3-93']?.['Twilight-GX']) },
  'sma-SV78': { 'Sonic Volume': same(() => SM3['sm3-99']?.['Sonic Volume']) },
  'sma-SV79': { 'Rebel-GX': same(() => SM4['smp-SM91']?.['Rebel-GX']) },
  'sma-SV80': { Berserk: same(() => SM2['sm2-115']?.Berserk) },
  'sma-SV91': { "Nature's Judgment": same(() => SM3['sm3-130']?.['Nature’s Judgment']), 'Tapu Wilderness-GX': same(() => SM3['sm3-130']?.['Tapu Wilderness-GX']) },
  'sma-SV94': { 'Energy Drive': same(() => SM2['sm2-60']?.['Energy Drive']), 'Tapu Cure-GX': same(() => SM2['sm2-60']?.['Tapu Cure-GX']) },
  // Altaria-GX – Bright Tone: no damage to it from Pokémon-GX and Pokémon-EX next turn (Verdict-GX's). Euphoria-GX: the
  // opponent's Active Pokémon Asleep, all damage healed from the player's Pokémon.
  'sma-SV77': {
    'Bright Tone': {
      run(ctx) {
        ctx.hit(50);
        (ctx.attacker.effects ??= {}).gxOrEXDamageProof = ctx.turn + 1;
        ctx.log(`Damage done to ${ctx.attackerDef.name} by attacks from Pokémon-GX and Pokémon-EX is prevented during your opponent's next turn.`);
      },
    },
    'Euphoria-GX': {
      cpuGX: (s) => [s.attacker, ...s.ownBench].reduce((n, p) => n + (p?.damage ?? 0), 0) >= 100,
      run(ctx) {
        ctx.inflict('asleep');
        for (const p of inPlay(ctx.me)) healUpTo(ctx, ctx.me, p, p.damage);
      },
    },
  },
  // Reshiram-GX (the promo SM137, reprinted as SV51) – Flame Charge: up to 2 Fire Energy cards from the deck to it. Vermilion-GX:
  // up to 5 Fire Energy cards from the hand to the player's Pokémon, as they like.
  'smp-SM137': {
    'Flame Charge': {
      run(ctx) {
        if (ctx.me.deck.length) ctx.pend({ kind: 'pickFromDeck', source: 'Flame Charge', filter: 'typedEnergy', type: 'fire', count: 2, optional: true, attachToActive: true });
      },
    },
    'Vermilion-GX': {
      run(ctx) {
        ctx.hit(180);
        if (ctx.me.hand.some((c) => lookupCard(ctx.state.cards, c.defId).kind === 'energy')) ctx.pend({ kind: 'attachFromHand', source: 'Vermilion-GX', types: ['fire'], count: 5, anyTarget: true });
      },
    },
  },
};
