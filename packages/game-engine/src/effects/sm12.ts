// Cosmic Eclipse (sm12) attack effects, by card id and attack name: the ones the shared wordings (ex-templates.ts, read through
// smWording) and the word-for-word reprints (bw-reprints.ts) don't play. Its full arts and secret rares play as sm12's own
// cards (bw-reprints.ts); Vileplume-GX's rainbow print (sm12-211, misnamed "Allergy Explosion-GX" in TCGdex: the seed's
// TCGDEX_FIXES) is keyed under both names.
// From older cards: Massive Bloom is Karate Chop's wording with 180, Kindle Guardians Rising Oricorio's with 100, Massive Heat
// Wave-GX Dread Storm-GX's, Liquidation Screech's (Sand Eject's `exposed`), Mirror Shot Smokescreen, Life Drain False Swipe,
// Recall Generations Charizard's, Tailwind Black & White's, Ascension Ultra Prism Cosmog's, Seaweed Grab Otherworldly Return,
// Rototiller Phantom Forces Drilbur's, Lost March Lost Thunder's (`lostMarch`), Impersonation Download's question (supernatural's
// `ownHand`), Shadow Imitation Foul Play's copy (copyAttack) with no GX attack, Ultimate Ray Triple Charge's search, Red
// Banquet Beast Game-GX's Prize card (`prizesMore`), Supreme Puff-GX Timeless-GX's extra turn (`extraTurn`), Chaotic Order-GX
// Blaster-GX's face-up Prize cards then Blade-GX's taking. The TAG TEAM GX attacks' bonuses go through sm9's `tagBonus`.
// New rules: Solar Power (`PlayerState.solarPowerTurn`, attackSituation's `costFree`), Altered Creation-GX (`PlayerState.alteredCreation`:
// 30 more in attacks.ts, 1 more Prize card in takePrizes), Crimson Flame Pillar-GX (Aero Unit-GX's `aeroUnit` with `then: 'burnConfuse'`,
// checked as the turn ends, once its Energy cards are attached), Charming Stamp (benchDamage's `orActive`), Fabled Flarebolts
// (ownEnergyAny's `max`), Dual Calling (pickFromDeck's `tagTeam` filter).
// From the text (to confirm with the user): Crimson Flame Pillar-GX's extra Energy is counted once its 5 cards are attached (as Aero
// Unit-GX's), its Burned and Confused given as the turn ends; Splash Maker's Water Energy cards are basic or Special, 50 healed
// from the Pokémon for each card attached to it; Backfire's "2 Fire Energy" is an amount (Gen 6's ruling), the cards picked
// before the attack when they differ; Energy Loop's Energy card picked before the attack; Direct Dive discards every Energy card
// even with no Benched Pokémon to hit; Cold Snap is refused if any of the player's Pokémon used Cold Snap on their last turn;
// High Water's 2 Water Energy cards are basic or Special, to one Pokémon picked before the attack; Massive Catch-GX puts down
// Basic Pokémon one at a time while there's room (the cards aren't shown); Light of the Protector-GX protects the Pokémon in play
// as it's used; Balloon Burst discards Weezing after the damage; Mischievous Hands puts its counters on 2 different Pokémon (1
// with only 1 in play); Charming Stamp's Pokémon is the opponent's pick, Weakness and Resistance only for an Active Pokémon;
// Fireworks Bomb reads the opponent's Prize cards as the attack begins; Thumping Fall and Bye-Bye Throw's cards are picked before
// the attack; Doll Swap's Lillie's Poké Doll is asked before the attack (yes or no), the Doll put down as the new Active Pokémon
// once Clefairy is back in the hand; Sweet Panic reads Confused as the attack begins; Fabled Flarebolts' cards come from any of
// the Benched Pokémon; Cross Break-GX's second Pokémon is picked before the attack, only with N's Resolve played from the hand
// this turn; Puffy Smashers-GX's 200 goes to a Benched Pokémon picked before the attack; Chaotic Order-GX takes the last 2 Prize
// cards in the pile (as Blade-GX takes 1: no question), the player's pick not asked; Silver Knight-GX's Knock Out is an effect
// (no damage), stopped by anything that stops the attack's effects; Scaly Uppercut discards a Pokémon Tool the player picks.
// The CPUs' GX rules (AttackEffect's `cpuGX`; mine, to confirm with the user): Solar Plant-GX with its extra Energy and 100 damage
// or more on the player's Pokémon; Crimson Flame Pillar-GX with 4 or more basic Energy cards in the discard pile; Massive Catch-GX
// with 3 or more open Bench places; Light of the Protector-GX with Lillie's Full Force played; Silver Knight-GX against an Ultra
// Beast; Altered Creation-GX always (it's for the rest of the game); Supreme Puff-GX always (another turn); Chaotic Order-GX with
// its extra Energy; Puffy Smashers-GX with its extra Energy and a Benched Pokémon to hit; Stalking Claws-GX when its 120 Knocks
// Out one of the opponent's Pokémon-GX or -EX. The others do damage: the usual GX rule (gxWorthIt).
import { ATTACK_TEMPLATES } from './ex-templates.js';
import { targetsIn, type AttackContext, type AttackEffect, type AttackSituation, type ChoiceSpec } from '../attacks.js';
import { hasType, isBasicEnergy, isBasicInPlay, isBasicPokemon, isGXAttack, isPokemonCard, isPokemonGX, isUltraBeast, lookupCard, namesMatch, type CardLibrary, type EnergyType } from '../cards.js';
import { discardTool, energyPool, heldTools, isSpecialEnergy, newInPlay, type CardInstance, type InPlayPokemon, type Target } from '../engine.js';
import { shuffle } from '../rng.js';
import { activeStadium, cardsOf, inPlayDef, openBenchSlot, pokemonName, stadiumInPlay, toDiscard } from '../status.js';
import { trainerEffect } from './index.js';
import { benchedSlots, damageOpponent, energyCardOf, energyCards, inPlay, opponentBenchChoice, opponentTargets, same } from './common.js';
import { copyAttack } from './ecard2.js';
import { putCounters } from './ex2.js';
import { removeDefenderEnergy } from './dp1.js';
import { G1 } from './g1.js';
import { BW2 } from './bw2.js';
import { returnSelf } from './gym2.js';
import { healUpTo } from './si1.js';
import { SM2 } from './sm2.js';
import { SM4 } from './sm4.js';
import { SM5 } from './sm5.js';
import { lostMarch } from './sm8.js';
import { tagBonus } from './sm9.js';
import { playedSupporter } from './sm10.js';
import { XY5 } from './xy5.js';
import { XY9 } from './xy9.js';

/** A Pokémon-GX or Pokémon-EX. */
const gxOrEX = (cards: CardLibrary, p: InPlayPokemon) => isPokemonGX(inPlayDef(cards, p)) || !!inPlayDef(cards, p).pokemonEX;

/** "N extra [type] Energy": N symbols of the type. */
const extra = (n: number, type: EnergyType = 'colorless'): EnergyType[] => Array<EnergyType>(n).fill(type);
const bonus = (ctx: AttackContext, attack: string, more: EnergyType[]) => tagBonus(ctx.state.cards, ctx.attacker, attack, more, activeStadium(ctx.state)?.card);
const sBonus = (s: AttackSituation, attack: string, more: EnergyType[]) => tagBonus(s.cards, s.attacker, attack, more, s.stadium);

/** The opponent's Pokémon at a target. */
const theirs = (ctx: AttackContext, t: Target | undefined) => (t === undefined ? null : t === 'active' ? ctx.opp.active : (ctx.opp.bench[t] ?? null));
const mine = (ctx: AttackContext, t: Target | undefined) => (t === undefined ? null : t === 'active' ? ctx.me.active : (ctx.me.bench[t] ?? null));

/** HP left. */
const hpLeft = (cards: CardLibrary, p: InPlayPokemon) => inPlayDef(cards, p).hp - p.damage;

/** Whether the opponent has a TAG TEAM Pokémon in play. */
const tagTeamIn = (cards: CardLibrary, ps: (InPlayPokemon | null)[]) => ps.some((p) => p && !!inPlayDef(cards, p).tagTeam);

/** The player played a TAG TEAM Supporter card from the hand this turn (supportersPlayed; the card's `tagTeam`). */
const playedTagTeam = (ctx: AttackContext) =>
  ctx.me.supportersPlayed?.turn === ctx.turn && ctx.me.supportersPlayed.names.some((n) => Object.entries(ctx.state.cards).some(([id, d]) => d.name === n && !!trainerEffect(id)?.tagTeam));
const LILLIES_FULL_FORCE = /^Lillie[’']s Full Force$/;
const NS_RESOLVE = /^N[’']s Resolve$/;

/** Every subset of `n` cards up to `most` of them, as lists of indices (Bye-Bye Throw). */
function subsets(n: number, most: number): number[][] {
  const out: number[][] = [[]];
  for (let i = 0; i < n; i++) for (const s of [...out]) if (s.length < most) out.push([...s, i]);
  return out.sort((a, b) => a.length - b.length);
}
const SUBSETS_UP_TO = 5;

/** The Energy cards providing `type` attached to the Pokémon. */
const providing = (cards: CardLibrary, p: InPlayPokemon, type: EnergyType) => energyCards(p).filter((e) => energyPool({ ...p, energy: [e] }, cards).some((t) => t === type || t === 'any'));
const amountOf = (cards: CardLibrary, p: InPlayPokemon, e: CardInstance) => energyPool({ ...p, energy: [e] }, cards).length;

/** Pokémon with a Retreat Cost of exactly 4 in the hand (Thumping Fall: the printed Retreat Cost). */
const heavyInHand = (cards: CardLibrary, hand: readonly CardInstance[]) => hand.filter((c) => {
  const d = lookupCard(cards, c.defId);
  return isPokemonCard(d) && d.kind === 'pokemon' && (d.retreatCost ?? 0) === 4;
});

/** Basic Fire and Lightning Energy cards on the Benched Pokémon (Fabled Flarebolts). */
const flarebolts = (cards: CardLibrary, bench: (InPlayPokemon | null)[]) =>
  bench.flatMap((p) => (p ? energyCards(p).filter((e) => isBasicEnergy(lookupCard(cards, e.defId)) && (energyCardOf(cards, e, 'fire') || energyCardOf(cards, e, 'lightning'))) : []));

/** Kindle (Torkoal): its own Energy (an amount) as the cost, then one of the Defending Pokémon's Energy cards. */
const kindle = (damage: number): AttackEffect => ({
  discard: { count: 1, amount: true },
  choices: (s): ChoiceSpec[] => (energyCards(s.defender).length ? [{ kind: 'defenderEnergy', options: energyCards(s.defender), prompt: 'Choose an Energy card to discard from the Defending Pokémon' }] : []),
  run(ctx) {
    ctx.hit(damage);
    if (ctx.choices.defenderEnergyUid) ctx.discardDefenderEnergy(ctx.choices.defenderEnergyUid);
  },
});

/** "Put N Energy attached to this Pokémon into your hand": `type` Energy (an amount), or any one card. */
const energyToHand = (damage: number, count: number, type?: EnergyType): AttackEffect => ({
  choices(s): ChoiceSpec[] {
    const options = type ? providing(s.cards, s.attacker, type) : energyCards(s.attacker);
    const amounts = options.map((e) => amountOf(s.cards, s.attacker, e));
    if (amounts.reduce((n, a) => n + a, 0) <= count || new Set(options.map((e) => e.defId)).size <= 1) return [];
    return [{ kind: 'ownEnergy', count, options, amounts, prompt: `Choose ${count} ${type ? `${type[0]!.toUpperCase()}${type.slice(1)} ` : ''}Energy to put into your hand` }];
  },
  run(ctx) {
    ctx.hit(damage);
    const options = type ? providing(ctx.state.cards, ctx.attacker, type) : energyCards(ctx.attacker);
    let picked = options.filter((e) => ctx.choices.energyUids?.includes(e.uid));
    if (!picked.length) {
      picked = [];
      let left = count;
      for (const e of options) {
        if (left <= 0) break;
        picked.push(e);
        left -= amountOf(ctx.state.cards, ctx.attacker, e) || 1;
      }
    }
    if (!picked.length) return;
    ctx.attacker.energy = ctx.attacker.energy.filter((e) => !picked.includes(e));
    ctx.me.hand.push(...picked.map(({ provides: _p, converted: _c, windless: _w, ...c }) => c));
    ctx.log(`Put ${picked.map((e) => lookupCard(ctx.state.cards, e.defId).name).join(', ')} into the hand.`);
  },
});

/** "Can't use X during your next turn" (Frosty Typhoon, Cosmic Burn, Trembling Ground: the shared wording). */
const notNext = (damage: number, attack: string): AttackEffect => same(() => ATTACK_TEMPLATES.notNextTurnSelf?.make(damage, [attack], attack));

/** Vileplume-GX – Massive Bloom: 10 less for each damage counter on it. Allergic Explosion-GX: Burned, Paralyzed and Poisoned. */
const VILEPLUME_GX: Record<string, AttackEffect> = {
  'Massive Bloom': same(() => ATTACK_TEMPLATES.karateChop?.make(0, [180, 10], 'Massive Bloom')),
  'Allergic Explosion-GX': {
    run(ctx) {
      ctx.hit(50);
      for (const a of ['burned', 'paralyzed', 'poisoned'] as const) ctx.inflict(a);
    },
  },
};

export const SM12: Record<string, Record<string, AttackEffect>> = {
  // Venusaur & Snivy-GX – Solar Plant-GX: 50 to each of the opponent's Pokémon; with 2 extra Energy, all damage healed from the player's Pokémon.
  'sm12-1': {
    'Solar Plant-GX': {
      cpuGX: (s) => sBonus(s, 'Solar Plant-GX', extra(2)) && [s.attacker, ...s.ownBench].reduce((n, p) => n + (p?.damage ?? 0), 0) >= 100,
      run(ctx) {
        ctx.hit(50);
        ctx.benchDamage(ctx.opp, 50);
        if (!bonus(ctx, 'Solar Plant-GX', extra(2))) return;
        for (const p of inPlay(ctx.me)) healUpTo(ctx, ctx.me, p, p.damage);
      },
    },
  },
  // Vileplume-GX (VILEPLUME_GX); its rainbow print under TCGdex's "Allergy Explosion-GX" too.
  'sm12-4': VILEPLUME_GX,
  'sm12-211': { ...VILEPLUME_GX, 'Allergy Explosion-GX': VILEPLUME_GX['Allergic Explosion-GX']! },
  // Sunflora – Solar Power: no Energy in the attack costs of the player's Grass and Fire Pokémon during their next turn.
  'sm12-8': {
    'Solar Power': {
      run(ctx) {
        ctx.me.solarPowerTurn = ctx.turn + 2;
        ctx.log('During your next turn, your Grass and Fire Pokémon need no Energy for their attacks.');
      },
    },
  },
  // Heracross – Riled Horn: 70 more while the opponent has a TAG TEAM Pokémon in play.
  'sm12-9': { 'Riled Horn': { run: (ctx) => void ctx.hit(tagTeamIn(ctx.state.cards, [ctx.opp.active, ...ctx.opp.bench]) ? 120 : 50) } },
  // Kricketune – Improvisational Performance: 1 card in the hand, 100 more; 3, Confused; 6, 30 to each Benched Pokémon.
  'sm12-14': {
    'Improvisational Performance': {
      run(ctx) {
        const n = ctx.me.hand.length;
        ctx.hit(n === 1 ? 130 : 30);
        if (n === 3) ctx.inflict('confused');
        if (n === 6) ctx.benchDamage(ctx.opp, 30);
      },
    },
  },
  // Decidueye – Tracking Shot: 80 to one of the opponent's Benched Pokémon with damage counters.
  'sm12-20': {
    'Tracking Shot': {
      choices(s): ChoiceSpec[] {
        const options = benchedSlots(s.opponentBench).filter((i) => s.opponentBench[i]!.damage > 0);
        return options.length ? [{ kind: 'opponentBench', options, prompt: "Tracking Shot: do 80 damage to which of your opponent's damaged Benched Pokémon?" }] : [];
      },
      run(ctx) {
        const slot = ctx.choices.benchSlot;
        if (slot === undefined || !ctx.opp.bench[slot]?.damage) return ctx.log('Tracking Shot did nothing.');
        ctx.damageBenched(ctx.opp, slot, 80);
      },
    },
  },
  // Charizard & Braixen-GX – Brilliant Flare: up to 3 cards from the deck. Crimson Flame Pillar-GX: 5 basic Energy cards from the
  // discard pile attached as the player likes; with 1 extra Energy then, Burned and Confused (engine.ts' endTurn, `aeroUnit`).
  'sm12-22': {
    'Brilliant Flare': {
      run(ctx) {
        ctx.hit(180);
        if (ctx.me.deck.length) ctx.pend({ kind: 'pickFromDeck', source: 'Brilliant Flare', filter: 'any', count: 3, optional: true });
      },
    },
    'Crimson Flame Pillar-GX': {
      cpuGX: (s) => s.ownDiscard.filter((c) => isBasicEnergy(lookupCard(s.cards, c.defId))).length >= 4,
      run(ctx) {
        const d = inPlayDef(ctx.state.cards, ctx.attacker);
        const cost = d.attacks.find((a) => a.name === 'Crimson Flame Pillar-GX')?.cost ?? ['fire'];
        (ctx.attacker.effects ??= {}).aeroUnit = { turn: ctx.turn, cost: bonusCost(ctx, cost), then: 'burnConfuse' };
        const basic = ctx.me.discard.filter((c) => isBasicEnergy(lookupCard(ctx.state.cards, c.defId))).length;
        if (basic) ctx.pend({ kind: 'attachFromDiscard', source: 'Crimson Flame Pillar-GX', count: Math.min(5, basic) });
        else ctx.log('Crimson Flame Pillar-GX: no basic Energy cards in your discard pile.');
      },
    },
  },
  // Magcargo – Stomp Off: the top 2 cards of the opponent's deck discarded.
  'sm12-27': {
    'Stomp Off': {
      run(ctx) {
        const top = ctx.opp.deck.splice(0, 2);
        toDiscard(ctx.opp, ...top);
        ctx.log(`Stomp Off: discarded ${top.length} card${top.length === 1 ? '' : 's'} from the top of the deck.`, ctx.opp.id);
      },
    },
  },
  // Torkoal – Kindle: as Guardians Rising Oricorio's, with 100.
  'sm12-29': { Kindle: kindle(100) },
  // Volcarona-GX – Backfire: 2 Fire Energy put into the hand. Massive Heat Wave-GX: as Dread Storm-GX.
  'sm12-35': {
    Backfire: energyToHand(160, 2, 'fire'),
    'Massive Heat Wave-GX': same(() => SM4['sm4-18']?.['Dread Storm-GX']),
  },
  // Pyroar – Swirling Inferno: every Pokémon Tool and Special Energy card on each of the opponent's Pokémon discarded.
  'sm12-37': {
    'Swirling Inferno': {
      run(ctx) {
        ctx.hit(70);
        for (const p of inPlay(ctx.opp)) {
          if (!ctx.canAffect(ctx.opp, p)) continue;
          const tools = heldTools(ctx.state.cards, p);
          for (const t of tools) discardTool(ctx.state, ctx.opp, p, t.tool.card.uid);
          if (tools.length) ctx.log(`Swirling Inferno: discarded ${tools.map((t) => t.name).join(', ')} from ${pokemonName(ctx.state, p)}.`, ctx.opp.id);
          const specials = energyCards(p).filter((e) => isSpecialEnergy(ctx.state.cards, e));
          if (specials.length) removeDefenderEnergy(ctx, specials.length, 'Swirling Inferno', { onlySpecial: true, target: p === ctx.opp.active ? 'active' : ctx.opp.bench.indexOf(p) });
        }
      },
    },
  },
  // Blastoise & Piplup-GX – Splash Maker: up to 3 Water Energy cards from the hand attached as the player likes, 50 healed for each.
  // Bubble Launcher-GX: Paralyzed; 150 more with 3 extra Water Energy.
  'sm12-38': {
    'Splash Maker': {
      run(ctx) {
        ctx.hit(150);
        if (ctx.me.hand.some((c) => lookupCard(ctx.state.cards, c.defId).kind === 'energy' && energyCardOf(ctx.state.cards, c, 'water'))) {
          ctx.pend({ kind: 'attachFromHand', source: 'Splash Maker', types: ['water'], count: 3, anyTarget: true, healAfter: 50 });
        }
      },
    },
    'Bubble Launcher-GX': {
      run(ctx) {
        ctx.hit(bonus(ctx, 'Bubble Launcher-GX', extra(3, 'water')) ? 250 : 100);
        ctx.inflict('paralyzed');
      },
    },
  },
  // Golduck – Energy Loop: an Energy card put into the hand.
  'sm12-41': { 'Energy Loop': energyToHand(80, 1) },
  // Glalie – Ice Fang: heads, Paralyzed and an Energy discarded from it.
  'sm12-48': {
    'Ice Fang': {
      run(ctx) {
        ctx.hit(30);
        if (!ctx.flip()) return;
        ctx.inflict('paralyzed');
        if (ctx.opp.active) removeDefenderEnergy(ctx, 1, 'Ice Fang');
      },
    },
    'Frosty Typhoon': notNext(120, 'Frosty Typhoon'),
  },
  // Walrein – Cold Snap: no Trainer cards from the opponent's hand next turn; not after a Cold Snap on the player's last turn.
  'sm12-52': {
    'Cold Snap': {
      blocked: (s) => (s.ownLastAttack?.attack.name === 'Cold Snap' && s.ownLastAttack.turn === s.turn - 2 ? 'One of your Pokémon used Cold Snap during your last turn' : null),
      run(ctx) {
        ctx.hit(60);
        ctx.opp.noTrainersUntil = ctx.turn + 1;
        ctx.log("Your opponent can't play Trainer cards from their hand during their next turn.", ctx.opp.id);
      },
    },
  },
  // Kyogre – High Water: 2 Water Energy cards from the discard pile to one of the player's Pokémon.
  'sm12-53': {
    'High Water': {
      choices: (s): ChoiceSpec[] => [{ kind: 'ownPokemon', options: targetsIn(s.attacker, s.ownBench), prompt: 'High Water: attach 2 Water Energy cards from your discard pile to which of your Pokémon?' }],
      run(ctx) {
        const n = ctx.me.discard.filter((c) => lookupCard(ctx.state.cards, c.defId).kind === 'energy' && energyCardOf(ctx.state.cards, c, 'water')).length;
        const t = ctx.choices.ownTarget ?? 'active';
        if (!n || !mine(ctx, t)) return ctx.log('High Water did nothing.');
        ctx.pend({ kind: 'attachFromDiscard', source: 'High Water', count: Math.min(2, n), target: t, type: 'water', typedCards: true });
      },
    },
  },
  // Piplup – Bubble Hold: a Basic Defending Pokémon can't attack next turn (as Terrify).
  'sm12-54': {
    'Bubble Hold': {
      run(ctx) {
        ctx.hit(80);
        if (!isBasicInPlay(ctx.defenderDef)) return;
        ctx.affectDefender((e) => {
          e.noAttack = ctx.turn + 1;
          ctx.log(`${ctx.defenderDef.name} can't attack next turn.`, ctx.opp.id);
        });
      },
    },
  },
  // Prinplup – Direct Dive: every Energy discarded from it; 100 to one of the opponent's Benched Pokémon.
  'sm12-55': {
    'Direct Dive': {
      choices: (s) => opponentBenchChoice(s, "Direct Dive: do 100 damage to which of your opponent's Benched Pokémon?"),
      run(ctx) {
        const gone = energyCards(ctx.attacker);
        ctx.attacker.energy = ctx.attacker.energy.filter((e) => !gone.includes(e));
        toDiscard(ctx.me, ...gone);
        const slot = ctx.choices.benchSlot;
        if (slot !== undefined && ctx.opp.bench[slot]) ctx.damageBenched(ctx.opp, slot, 100);
      },
    },
  },
  // Empoleon – Recall: as Generations Charizard's.
  'sm12-56': { Recall: same(() => G1['g1-RC5']?.Recall) },
  // Swanna – Tailwind: as Black & White Swanna's.
  'sm12-60': { Tailwind: same(() => BW2['bw2-82']?.Tailwind) },
  // Black Kyurem – Dazzling Blizzard: 100 more with a Stadium card of the player's in play.
  'sm12-61': { 'Dazzling Blizzard': { run: (ctx) => void ctx.hit(stadiumInPlay(ctx.state)?.owner === ctx.me.id ? 200 : 100) } },
  // Wishiwashi-GX – School Storm: 20 for each of the player's Wishiwashi and Wishiwashi-GX. Massive Catch-GX: Basic Pokémon among the
  // top 12 cards onto the Bench.
  'sm12-63': {
    'School Storm': { run: (ctx) => void ctx.hit(20 * inPlay(ctx.me).filter((p) => ['Wishiwashi', 'Wishiwashi-GX'].some((n) => namesMatch(inPlayDef(ctx.state.cards, p).name, n))).length) },
    'Massive Catch-GX': {
      cpuGX: (s) => 5 - s.ownBench.filter(Boolean).length >= 3,
      run(ctx) {
        const top = ctx.me.deck.slice(0, 12);
        if (top.some((c) => isBasicPokemon(lookupCard(ctx.state.cards, c.defId))) &&openBenchSlot(ctx.me, ctx.state.cards, activeStadium(ctx.state)?.card) >= 0) {
          ctx.pend({ kind: 'pickFromTop', source: 'Massive Catch-GX', looked: top.map((c) => c.uid), take: 12, toBench: true });
        } else {
          ctx.log('Massive Catch-GX found no Basic Pokémon to put onto the Bench.');
          [ctx.me.deck, ctx.state.rngState] = shuffle(ctx.me.deck, ctx.state.rngState);
        }
      },
    },
  },
  // Araquanid – Liquidation: 60 more from attacks to the Defending Pokémon during the player's next turn (as Screech).
  'sm12-65': {
    Liquidation: {
      run(ctx) {
        ctx.hit(80);
        ctx.affectDefender((e) => {
          e.exposed = { amount: 60, turn: ctx.turn + 2 };
          ctx.log(`Attacks do 60 more damage to ${ctx.defenderDef.name} during your next turn.`);
        });
      },
    },
  },
  // Magnemite – Mirror Shot: Smokescreen.
  'sm12-68': { 'Mirror Shot': same(() => ATTACK_TEMPLATES.smokescreen?.make(10, [], 'Mirror Shot')) },
  // Lanturn – Swirling Flow: the opponent may be made to shuffle their deck (asked before the attack).
  'sm12-72': {
    'Swirling Flow': {
      choices: (): ChoiceSpec[] => [{ kind: 'boost', options: [true, false], prompt: 'Swirling Flow: have your opponent shuffle their deck?' }],
      run(ctx) {
        ctx.hit(50);
        if (!ctx.choices.boost) return;
        [ctx.opp.deck, ctx.state.rngState] = shuffle(ctx.opp.deck, ctx.state.rngState);
        ctx.log('Swirling Flow: shuffled the deck.', ctx.opp.id);
      },
    },
  },
  // Solgaleo & Lunala-GX – Cosmic Burn. Light of the Protector-GX: with Lillie's Full Force played from the hand this turn, every
  // effect of attacks, damage too, prevented on each of the player's Pokémon during the opponent's next turn.
  'sm12-75': {
    'Cosmic Burn': notNext(230, 'Cosmic Burn'),
    'Light of the Protector-GX': {
      run(ctx) {
        ctx.hit(200);
        if (!playedSupporter(ctx, LILLIES_FULL_FORCE)) return;
        for (const p of inPlay(ctx.me)) (p.effects ??= {}).preventAll = ctx.turn + 1;
        ctx.log("Every effect of attacks, damage too, is prevented on your Pokémon during your opponent's next turn.");
      },
    },
  },
  // Weezing – Balloon Burst: then it and every card attached to it discarded.
  'sm12-77': {
    'Balloon Burst': {
      run(ctx) {
        ctx.hit(90);
        ctx.after(() => {
          const p = ctx.attacker;
          if (ctx.me.active !== p) return;
          toDiscard(ctx.me, ...cardsOf(p));
          ctx.me.active = null;
          ctx.log(`Balloon Burst: discarded ${pokemonName(ctx.state, p)} and every card attached to it.`);
        });
      },
    },
  },
  // Natu – Future Sight: as Guardians Rising Natu's.
  'sm12-78': { 'Future Sight': same(() => SM2['sm2-81']?.['Future Sight']) },
  // Xatu – Life Drain: as False Swipe.
  'sm12-79': { 'Life Drain': same(() => XY5['xy5-99']?.['False Swipe']) },
  // Duskull – Ominous Eyes: 2 damage counters on one of the opponent's Pokémon.
  'sm12-83': {
    'Ominous Eyes': {
      choices: (s) => opponentTargets(s, 'Ominous Eyes: put 2 damage counters on which of your opponent\'s Pokémon?'),
      run(ctx) {
        const p = theirs(ctx, ctx.choices.oppTarget ?? 'active');
        if (p) putCounters(ctx, ctx.opp, p, 2);
      },
    },
  },
  // Rotom – Cycle Draw: a card discarded from the hand, 2 drawn. Energy Assist: 2 basic Energy cards from the discard pile to the Benched Pokémon as the player likes.
  'sm12-86': {
    'Cycle Draw': {
      run(ctx) {
        if (!ctx.me.hand.length) return ctx.log('Cycle Draw did nothing: your hand is empty.');
        ctx.pend({ kind: 'discardFromHand', source: 'Cycle Draw', count: 1, drawEach: 2 });
      },
    },
    'Energy Assist': {
      run(ctx) {
        const n = ctx.me.discard.filter((c) => isBasicEnergy(lookupCard(ctx.state.cards, c.defId))).length;
        if (!n || !benchedSlots(ctx.me.bench).length) return ctx.log('Energy Assist did nothing.');
        ctx.pend({ kind: 'attachFromDiscard', source: 'Energy Assist', count: Math.min(2, n), benchOnly: true });
      },
    },
  },
  // Swoobat – Charming Stamp: 90 to one of the opponent's Pokémon, their pick (benchDamage's `orActive`).
  'sm12-88': { 'Charming Stamp': { run: (ctx) => ctx.opponentChooses({ kind: 'benchDamage', source: 'Charming Stamp', amount: 90, orActive: true }) } },
  // Golurk – Fist of Antiquity: nothing with a Supporter card in the player's discard pile.
  'sm12-90': {
    'Fist of Antiquity': {
      run(ctx) {
        if (ctx.me.discard.some((c) => !!trainerEffect(c.defId)?.supporter)) return ctx.log('Fist of Antiquity did nothing: you have a Supporter card in your discard pile.');
        ctx.hit(160);
      },
    },
  },
  // Dragalge – Poison Cultivation: a Poisoned opponent's Active Pokémon takes 10 damage counters between turns.
  'sm12-92': {
    'Poison Cultivation': {
      run(ctx) {
        if (ctx.opp.active !== ctx.defender || !ctx.defender.poison) return ctx.log("Poison Cultivation did nothing: your opponent's Active Pokémon isn't Poisoned.");
        ctx.affectDefender(() => {
          ctx.defender.poison = Math.max(ctx.defender.poison ?? 0, 100);
          ctx.log(`${ctx.defenderDef.name} takes 10 damage counters from Poison between turns.`, ctx.opp.id);
        });
      },
    },
  },
  // Trevenant – Shadow Impact: 4 damage counters on one of the player's Pokémon (as Giratina's).
  'sm12-94': {
    'Shadow Impact': {
      choices: (s): ChoiceSpec[] => [{ kind: 'ownPokemon', options: targetsIn(s.attacker, s.ownBench), prompt: 'Shadow Impact: put 4 damage counters on which of your Pokémon?' }],
      run(ctx) {
        ctx.hit(120);
        const p = mine(ctx, ctx.choices.ownTarget ?? 'active');
        if (!p) return;
        p.damage += 40;
        ctx.log(`Put 4 damage counters on ${pokemonName(ctx.state, p)}.`);
      },
    },
  },
  // Mimikyu – Impersonation: a Supporter card from the hand discarded and its effect used (as Download).
  'sm12-96': {
    Impersonation: {
      run(ctx) {
        if (!ctx.me.hand.some((c) => !!trainerEffect(c.defId)?.supporter)) return ctx.log('Impersonation did nothing: no Supporter card in your hand.');
        ctx.pend({ kind: 'supernatural', source: 'Impersonation', ownHand: true });
      },
    },
    // Mischievous Hands: 2 damage counters on each of 2 of the opponent's Pokémon.
    'Mischievous Hands': {
      choices(s, c): ChoiceSpec[] {
        const all = targetsIn(s.defender, s.opponentBench);
        if (all.length < 2) return [];
        return [
          { kind: 'opponentPokemon', options: all, prompt: "Mischievous Hands: choose one of your opponent's Pokémon (2 damage counters)" },
          ...(c.oppTarget !== undefined ? [{ kind: 'opponentPokemonTo' as const, options: all.filter((t) => t !== c.oppTarget), prompt: "Mischievous Hands: choose another of your opponent's Pokémon (2 damage counters)" }] : []),
        ];
      },
      run(ctx) {
        const picks = inPlay(ctx.opp).length < 2 ? [ctx.opp.active] : [theirs(ctx, ctx.choices.oppTarget), theirs(ctx, ctx.choices.oppTo)];
        for (const p of new Set(picks)) if (p) putCounters(ctx, ctx.opp, p, 2);
      },
    },
  },
  // Dhelmise – Seaweed Grab: as Otherworldly Return.
  'sm12-98': { 'Seaweed Grab': same(() => XY9['xy9-73']?.['Otherworldly Return']) },
  // Cosmog – Ascension: as Ultra Prism Cosmog's.
  'sm12-99': { Ascension: same(() => SM5['sm5-96']?.Ascension) },
  // Marshadow – Shadow Imitation: one of the opponent's Active Pokémon's non-GX attacks (Foul Play's copy).
  'sm12-103': { 'Shadow Imitation': nonGXCopy('Shadow Imitation') },
  // Blacephalon – Fireworks Bomb: 4 damage counters on the opponent's Pokémon as the player likes; 12 with the opponent at exactly 3 Prize cards.
  'sm12-104': { 'Fireworks Bomb': { run: (ctx) => ctx.pend({ kind: 'placeCounters', source: 'Fireworks Bomb', count: ctx.opp.prizes.length === 3 ? 12 : 4, active: true }) } },
  // Onix – Dig Deep: an Energy card from the discard pile into the hand.
  'sm12-105': { 'Dig Deep': { run: (ctx) => void (ctx.me.discard.some((c) => lookupCard(ctx.state.cards, c.defId).kind === 'energy') ? ctx.pend({ kind: 'discardToHand', source: 'Dig Deep', count: 1, filter: 'energy', exact: true }) : ctx.log('Dig Deep: no Energy cards in your discard pile.')) } },
  // Armaldo – Ancient Blast: 50 more for each Unidentified Fossil card in the discard pile.
  'sm12-112': { 'Ancient Blast': { run: (ctx) => void ctx.hit(20 + 50 * ctx.me.discard.filter((c) => lookupCard(ctx.state.cards, c.defId).name === 'Unidentified Fossil').length) } },
  // Groudon – Drought: up to 2 Fighting Energy cards from the hand to one of the player's Pokémon.
  'sm12-113': {
    Drought: {
      choices: (s): ChoiceSpec[] => [{ kind: 'ownPokemon', options: targetsIn(s.attacker, s.ownBench), prompt: 'Drought: attach up to 2 Fighting Energy cards from your hand to which of your Pokémon?' }],
      run(ctx) {
        const t = ctx.choices.ownTarget ?? 'active';
        if (!mine(ctx, t) || !ctx.me.hand.some((c) => lookupCard(ctx.state.cards, c.defId).kind === 'energy' && energyCardOf(ctx.state.cards, c, 'fighting'))) return ctx.log('Drought did nothing.');
        ctx.pend({ kind: 'attachFromHand', source: 'Drought', types: ['fighting'], count: 2, target: t });
      },
    },
    'Trembling Ground': notNext(130, 'Trembling Ground'),
  },
  // Drilbur – Rototiller: as Phantom Forces Drilbur's.
  'sm12-114': { Rototiller: same(() => XY5['xy5-121']?.Rototiller) },
  // Excadrill – Eleventh Hour Tackle: 150 more with 3 or fewer cards in the deck.
  'sm12-115': { 'Eleventh Hour Tackle': { run: (ctx) => void ctx.hit(ctx.me.deck.length <= 3 ? 180 : 30) } },
  // Seismitoad – Tremulous Fist: 30 more for each of the player's damaged Benched Pokémon.
  'sm12-117': { 'Tremulous Fist': { run: (ctx) => void ctx.hit(80 + 30 * ctx.me.bench.filter((p) => p && p.damage > 0).length) } },
  // Throh – Reverse Shoulder Throw: 90 more with any damaged Benched Pokémon.
  'sm12-118': { 'Reverse Shoulder Throw': { run: (ctx) => void ctx.hit(ctx.me.bench.some((p) => p && p.damage > 0) ? 120 : 30) } },
  // Lycanroc – Voltage Claw: 70 more against a Special Energy card on the opponent's Active Pokémon.
  'sm12-124': { 'Voltage Claw': { run: (ctx) => void ctx.hit(energyCards(ctx.defender).some((e) => isSpecialEnergy(ctx.state.cards, e)) ? 130 : 60) } },
  // Alolan Persian-GX – Stalking Claws-GX: 120 to one of the opponent's Pokémon, nothing on it changing the damage.
  'sm12-129': {
    'Stalking Claws-GX': {
      cpuGX: (s) => [s.defender, ...s.opponentBench].some((p) => p && gxOrEX(s.cards, p) && hpLeft(s.cards, p) <= 120),
      choices: (s) => opponentTargets(s, 'Stalking Claws-GX: do 120 damage to which of your opponent\'s Pokémon?'),
      run: (ctx) => damageOpponent(ctx, ctx.choices.oppTarget ?? 'active', 120, true),
    },
  },
  // Alolan Muk – Panic Poison: Burned, Confused and Poisoned.
  'sm12-131': {
    'Panic Poison': {
      run(ctx) {
        ctx.hit(20);
        for (const a of ['burned', 'confused', 'poisoned'] as const) ctx.inflict(a);
      },
    },
  },
  // Absol – Ominous News: a Special Energy discarded from one of the opponent's Pokémon. Dirty Throw: a card discarded from the hand, or nothing.
  'sm12-133': {
    'Ominous News': {
      choices(s): ChoiceSpec[] {
        const options = targetsIn(s.defender, s.opponentBench).filter((t) => energyCards((t === 'active' ? s.defender : s.opponentBench[t])!).some((e) => isSpecialEnergy(s.cards, e)));
        return options.length ? [{ kind: 'opponentPokemon', options, prompt: "Ominous News: discard a Special Energy from which of your opponent's Pokémon?" }] : [];
      },
      run(ctx) {
        const t = ctx.choices.oppTarget;
        if (t === undefined || !theirs(ctx, t)) return ctx.log('Ominous News did nothing.');
        removeDefenderEnergy(ctx, 1, 'Ominous News', { onlySpecial: true, target: t });
      },
    },
    'Dirty Throw': {
      run(ctx) {
        if (!ctx.me.hand.length) return ctx.log('Dirty Throw did nothing: your hand is empty.');
        ctx.hit(70);
        ctx.pend({ kind: 'discardFromHand', source: 'Dirty Throw', count: 1 });
      },
    },
  },
  // Pawniard – Bag Slash: an Item card discarded from the opponent's shown hand.
  'sm12-134': {
    'Bag Slash': {
      run(ctx) {
        if (ctx.handGuarded()) return;
        if (!ctx.opp.hand.length) return ctx.log("Your opponent's hand is empty.");
        ctx.pend({ kind: 'oppHandTrainer', source: 'Bag Slash', filter: 'item', place: 'discard' });
      },
    },
  },
  // Guzzlord – Red Banquet: 1 more Prize card for a Pokémon its damage Knocks Out (Beast Game-GX's `prizesMore`).
  'sm12-136': {
    'Red Banquet': {
      run(ctx) {
        (ctx.attacker.effects ??= {}).prizesMore = { turn: ctx.turn, count: 1 };
        ctx.hit(120);
      },
    },
  },
  // Steelix – Thumping Fall: any Pokémon with a Retreat Cost of exactly 4 discarded from the hand, 50 for each.
  'sm12-139': {
    'Thumping Fall': {
      choices(s): ChoiceSpec[] {
        const heavy = heavyInHand(s.cards, s.ownHand ?? []);
        if (!heavy.length) return [];
        if (new Set(heavy.map((c) => c.defId)).size <= 1 || heavy.length > SUBSETS_UP_TO) return [{ kind: 'amount', options: Array.from({ length: heavy.length + 1 }, (_, i) => heavy.length - i), prompt: 'Thumping Fall: discard how many Pokémon with a Retreat Cost of 4 from your hand (50 damage each)?' }];
        const masks = Array.from({ length: 2 ** heavy.length }, (_, m) => m);
        return [{ kind: 'amount', options: masks, labels: masks.map((m) => heavy.filter((_, i) => m & (1 << i)).map((c) => lookupCard(s.cards, c.defId).name).join(', ') || 'None'), prompt: 'Thumping Fall: discard which Pokémon from your hand (50 damage each)?' }];
      },
      run(ctx) {
        const heavy = heavyInHand(ctx.state.cards, ctx.me.hand);
        const n = ctx.choices.amount ?? 0;
        const gone = new Set(heavy.map((c) => c.defId)).size <= 1 || heavy.length > SUBSETS_UP_TO ? heavy.slice(0, n) : heavy.filter((_, i) => n & (1 << i));
        if (gone.length) {
          ctx.me.hand = ctx.me.hand.filter((c) => !gone.includes(c));
          toDiscard(ctx.me, ...gone);
          ctx.log(`Thumping Fall: discarded ${gone.map((c) => lookupCard(ctx.state.cards, c.defId).name).join(', ')}.`);
        }
        ctx.hit(50 * gone.length);
      },
    },
  },
  // Mawile – Dual Calling: up to 2 TAG TEAM cards from the deck, shown.
  'sm12-140': { 'Dual Calling': { run: (ctx) => void (ctx.me.deck.length && ctx.pend({ kind: 'pickFromDeck', source: 'Dual Calling', filter: 'tagTeam', count: 2, optional: true, reveal: true })) } },
  // Togepi & Cleffa & Igglybuff-GX – Supreme Puff-GX: another turn after this one; with 14 extra Fairy Energy, the opponent's
  // Benched Pokémon and their cards shuffled into their deck.
  'sm12-143': {
    'Supreme Puff-GX': {
      cpuGX: () => true,
      run(ctx) {
        ctx.me.extraTurn = ctx.turn;
        ctx.log('Supreme Puff-GX: you take another turn after this one.');
        if (!bonus(ctx, 'Supreme Puff-GX', extra(14, 'fairy'))) return;
        const gone: CardInstance[] = [];
        ctx.opp.bench.forEach((p, i) => {
          if (!p || !ctx.canAffect(ctx.opp, p)) return;
          gone.push(...cardsOf(p));
          ctx.opp.bench[i] = null;
        });
        if (!gone.length) return;
        [ctx.opp.deck, ctx.state.rngState] = shuffle([...ctx.opp.deck, ...gone.map(({ provides: _p, converted: _c, windless: _w, ...c }) => c)], ctx.state.rngState);
        ctx.log('Supreme Puff-GX: shuffled the Benched Pokémon and their cards into the deck.', ctx.opp.id);
      },
    },
  },
  // Clefairy – Doll Swap: it and its cards back into the hand; then Lillie's Poké Doll from the hand may be the new Active Pokémon.
  'sm12-144': {
    'Doll Swap': {
      choices: (s): ChoiceSpec[] => (pokeDollIn(s.cards, s.ownHand ?? []) ? [{ kind: 'boost', options: [true, false], prompt: "Doll Swap: play Lillie's Poké Doll from your hand as your new Active Pokémon?" }] : []),
      run(ctx) {
        ctx.hit(60);
        ctx.after(() => {
          const was = ctx.me.active;
          returnSelf(ctx);
          if (ctx.me.active || was !== ctx.attacker || !ctx.choices.boost) return;
          const doll = pokeDollIn(ctx.state.cards, ctx.me.hand);
          if (!doll) return;
          ctx.me.hand = ctx.me.hand.filter((c) => c !== doll);
          ctx.me.active = newInPlay(doll, ctx.turn);
          ctx.log("Doll Swap: played Lillie's Poké Doll as the new Active Pokémon.");
        });
      },
    },
  },
  // Alolan Ninetales – Rubbish Blizzard: 10 for each Pokémon Tool card in the discard pile.
  'sm12-145': { 'Rubbish Blizzard': { run: (ctx) => void ctx.hit(10 * ctx.me.discard.filter((c) => !!trainerEffect(c.defId)?.tool).length) } },
  // Cottonee, Whimsicott – Lost March: Lost Thunder's.
  'sm12-147': { 'Lost March': lostMarch },
  'sm12-148': {
    'Lost March': lostMarch,
    // Sneaky Pocket: a card from the hand put in the Lost Zone, then 3 drawn.
    'Sneaky Pocket': {
      run(ctx) {
        if (!ctx.me.hand.length) return ctx.log('Sneaky Pocket did nothing: your hand is empty.');
        ctx.pend({ kind: 'discardFromHand', source: 'Sneaky Pocket', count: 1, toLostZone: true, drawEach: 3 });
      },
    },
  },
  // Slurpuff – Sweet Panic: nothing unless the opponent's Active Pokémon is Confused.
  'sm12-154': {
    'Sweet Panic': {
      run(ctx) {
        if (ctx.defender.condition !== 'confused') return ctx.log("Sweet Panic did nothing: your opponent's Active Pokémon isn't Confused.");
        ctx.hit(110);
      },
    },
  },
  // Sylveon – Beloved Pulse: 80 more with a TAG TEAM Supporter card played from the hand this turn.
  'sm12-155': { 'Beloved Pulse': { run: (ctx) => void ctx.hit(playedTagTeam(ctx) ? 160 : 80) } },
  // Arceus & Dialga & Palkia-GX – Ultimate Ray: up to 3 basic Energy cards from the deck attached as the player likes (as Triple
  // Charge). Altered Creation-GX: 30 more from the player's attacks for the rest of the game; with 1 extra Water Energy, 1 more
  // Prize card for the opponent's Active Pokémon Knocked Out by their damage (PlayerState.alteredCreation).
  'sm12-156': {
    'Ultimate Ray': {
      run(ctx) {
        ctx.hit(150);
        if (ctx.me.deck.length) ctx.pend({ kind: 'pickFromDeck', source: 'Ultimate Ray', filter: 'basicEnergy', count: 3, optional: true, attach: true });
      },
    },
    'Altered Creation-GX': {
      cpuGX: () => true,
      run(ctx) {
        const prize = bonus(ctx, 'Altered Creation-GX', extra(1, 'water'));
        ctx.me.alteredCreation = { prize: prize || !!ctx.me.alteredCreation?.prize };
        ctx.log(`For the rest of this game, your Pokémon's attacks do 30 more damage to your opponent's Active Pokémon${prize ? ', and you take 1 more Prize card when it is Knocked Out by their damage' : ''}.`);
      },
    },
  },
  // Reshiram & Zekrom-GX – Fabled Flarebolts: up to 3 basic Fire and Lightning Energy cards discarded from the Benched Pokémon, 90
  // for each. Cross Break-GX: 170 to one of the opponent's Benched Pokémon; with N's Resolve played this turn, to another too.
  'sm12-157': {
    'Fabled Flarebolts': {
      choices(s): ChoiceSpec[] {
        const options = flarebolts(s.cards, s.ownBench);
        return options.length ? [{ kind: 'ownEnergyAny', options, max: 3, prompt: 'Fabled Flarebolts: discard up to 3 basic Fire and Lightning Energy cards from your Benched Pokémon (90 damage each)' }] : [];
      },
      run(ctx) {
        const uids = new Set((ctx.choices.energyUids ?? []).slice(0, 3));
        let n = 0;
        for (const p of ctx.me.bench) {
          if (!p) continue;
          const gone = flarebolts(ctx.state.cards, [p]).filter((e) => uids.has(e.uid));
          if (!gone.length) continue;
          p.energy = p.energy.filter((e) => !gone.includes(e));
          toDiscard(ctx.me, ...gone);
          n += gone.length;
        }
        if (n) ctx.log(`Fabled Flarebolts: discarded ${n} Energy card${n === 1 ? '' : 's'}.`);
        ctx.hit(90 * n);
      },
    },
    'Cross Break-GX': {
      choices(s): ChoiceSpec[] {
        const options = benchedSlots(s.opponentBench);
        if (!options.length) return [];
        const two = s.ownHand !== undefined && options.length > 1;
        return [{ kind: 'opponentBenchMany', count: two ? 2 : 1, options, prompt: "Cross Break-GX: choose your opponent's Benched Pokémon to do 170 damage to (a second one only with N's Resolve played this turn)" }];
      },
      run(ctx) {
        const picks = [...new Set(ctx.choices.benchSlots ?? (ctx.choices.benchSlot !== undefined ? [ctx.choices.benchSlot] : []))];
        const allowed = playedSupporter(ctx, NS_RESOLVE) ? 2 : 1;
        for (const slot of picks.slice(0, allowed)) if (ctx.opp.bench[slot]) ctx.damageBenched(ctx.opp, slot, 170);
      },
    },
  },
  // Naganadel & Guzzlord-GX – Chaotic Order-GX: the player's Prize cards face up for good; with 1 extra Psychic and 1 extra Darkness
  // Energy, 2 Prize cards taken.
  'sm12-158': {
    'Chaotic Order-GX': {
      cpuGX: (s) => sBonus(s, 'Chaotic Order-GX', ['psychic', 'darkness']),
      run(ctx) {
        ctx.me.faceUpPrizes = ctx.me.prizes.map((c) => c.uid);
        ctx.log('Chaotic Order-GX: turned all Prize cards face up.');
        if (!bonus(ctx, 'Chaotic Order-GX', ['psychic', 'darkness'])) return;
        const taken = ctx.me.prizes.splice(-2);
        ctx.me.faceUpPrizes = ctx.me.faceUpPrizes.filter((uid) => !taken.some((c) => c.uid === uid));
        ctx.me.hand.push(...taken);
        ctx.log(`Chaotic Order-GX: took ${taken.length} Prize card${taken.length === 1 ? '' : 's'}.`);
      },
    },
  },
  // Drampa – Dragon Arcana: 70 more with 2 or more types of basic Energy attached.
  'sm12-159': {
    'Dragon Arcana': {
      run(ctx) {
        const types = new Set(energyCards(ctx.attacker).filter((e) => isBasicEnergy(lookupCard(ctx.state.cards, e.defId))).map((e) => (lookupCard(ctx.state.cards, e.defId) as { energyType?: string }).energyType));
        ctx.hit(types.size >= 2 ? 140 : 70);
      },
    },
  },
  // Kommo-o – Scaly Uppercut: a Pokémon Tool may be discarded from it for 90 more.
  'sm12-163': {
    'Scaly Uppercut': {
      choices(s): ChoiceSpec[] {
        const tools = heldTools(s.cards, s.attacker);
        return tools.length ? [{ kind: 'amount', options: [...tools.map((_, i) => i + 1), 0], labels: [...tools.map((t) => `Discard ${t.name}`), "Don't discard"], prompt: 'Scaly Uppercut: discard a Pokémon Tool from Kommo-o for 90 more damage?' }] : [];
      },
      run(ctx) {
        const tool = heldTools(ctx.state.cards, ctx.attacker)[(ctx.choices.amount ?? 0) - 1];
        if (tool) discardTool(ctx.state, ctx.me, ctx.attacker, tool.tool.card.uid);
        ctx.hit(tool ? 180 : 90);
      },
    },
  },
  // Mega Lopunny & Jigglypuff-GX – Jumping Balloon: 60 more for each of the opponent's Pokémon-GX and -EX. Puffy Smashers-GX:
  // Asleep; with 4 extra Energy, 200 to one of the opponent's Benched Pokémon.
  'sm12-165': {
    'Jumping Balloon': { run: (ctx) => void ctx.hit(60 + 60 * inPlay(ctx.opp).filter((p) => gxOrEX(ctx.state.cards, p)).length) },
    'Puffy Smashers-GX': {
      cpuGX: (s) => sBonus(s, 'Puffy Smashers-GX', extra(4)) && s.opponentBench.some(Boolean),
      choices: (s) => (sBonus(s, 'Puffy Smashers-GX', extra(4)) ? opponentBenchChoice(s, "Puffy Smashers-GX: do 200 damage to which of your opponent's Benched Pokémon?") : []),
      run(ctx) {
        ctx.inflict('asleep');
        const slot = ctx.choices.benchSlot;
        if (slot !== undefined && ctx.opp.bench[slot] && bonus(ctx, 'Puffy Smashers-GX', extra(4))) ctx.damageBenched(ctx.opp, slot, 200);
      },
    },
  },
  // Eevee – Follow My Tail: any number of Eevee and Eevee-GX from the deck onto the Bench.
  'sm12-167': {
    'Follow My Tail': {
      blocked: (s) => (openBenchSlot({ bench: s.ownBench, benchLimit: s.ownBenchLimit }, s.cards, s.stadium) < 0 ? 'Your Bench is full' : null),
      run: (ctx) => ctx.pend({ kind: 'pickFromDeck', source: 'Follow My Tail', filter: 'basicNamed', name: ['Eevee', 'Eevee-GX'], toBench: true, count: 5, optional: true }),
    },
  },
  // Ambipom – Bye-Bye Throw: up to 2 cards discarded from the hand, 60 for each.
  'sm12-170': {
    'Bye-Bye Throw': {
      choices(s): ChoiceSpec[] {
        const hand = s.ownHand ?? [];
        if (!hand.length) return [];
        const sets = subsets(hand.length, 2);
        return [{ kind: 'amount', options: sets.map((_, i) => i), labels: sets.map((set) => set.map((i) => lookupCard(s.cards, hand[i]!.defId).name).join(', ') || 'None'), prompt: 'Bye-Bye Throw: discard which cards from your hand (60 damage each)?' }];
      },
      run(ctx) {
        const set = subsets(ctx.me.hand.length, 2)[ctx.choices.amount ?? 0] ?? [];
        const gone = set.map((i) => ctx.me.hand[i]!).filter(Boolean);
        if (gone.length) {
          ctx.me.hand = ctx.me.hand.filter((c) => !gone.includes(c));
          toDiscard(ctx.me, ...gone);
          ctx.log(`Bye-Bye Throw: discarded ${gone.map((c) => lookupCard(ctx.state.cards, c.defId).name).join(', ')}.`);
        }
        ctx.hit(60 * gone.length);
      },
    },
  },
  // Silvally-GX – Brave Buddies: 70 more with a Supporter card played from the hand this turn. Silver Knight-GX: an Ultra Beast
  // as the opponent's Active Pokémon is Knocked Out.
  'sm12-184': {
    'Brave Buddies': { run: (ctx) => void ctx.hit(ctx.me.supportersPlayed?.turn === ctx.turn && ctx.me.supportersPlayed.names.length ? 120 : 50) },
    'Silver Knight-GX': {
      cpuGX: (s) => isUltraBeast(inPlayDef(s.cards, s.defender)),
      run(ctx) {
        if (!isUltraBeast(ctx.defenderDef)) return ctx.log("Silver Knight-GX did nothing: your opponent's Active Pokémon isn't an Ultra Beast.");
        ctx.affectDefender(() => {
          ctx.defender.damage = Math.max(ctx.defender.damage, inPlayDef(ctx.state.cards, ctx.defender).hp);
          ctx.log(`Silver Knight-GX: ${ctx.defenderDef.name} is Knocked Out.`, ctx.opp.id);
        });
      },
    },
  },
  // Dragonium Z: Dragon Claw – Destructive Drake-GX (its Tool's attack, sm12-trainers.ts): every basic Energy discarded from the
  // Pokémon, 80 for each card.
  'sm12-190': {
    'Destructive Drake-GX': {
      run(ctx) {
        const gone = energyCards(ctx.attacker).filter((e) => isBasicEnergy(lookupCard(ctx.state.cards, e.defId)));
        ctx.attacker.energy = ctx.attacker.energy.filter((e) => !gone.includes(e));
        toDiscard(ctx.me, ...gone);
        if (gone.length) ctx.log(`Destructive Drake-GX: discarded ${gone.length} basic Energy card${gone.length === 1 ? '' : 's'}.`);
        ctx.hit(80 * gone.length);
      },
    },
  },
};

/** The GX attack's cost as it is for its bonus (tagBonus's): the printed cost; Wondrous Labyrinth ◇'s Colorless is added by tagBonus itself. */
function bonusCost(ctx: AttackContext, cost: EnergyType[]): EnergyType[] {
  const labyrinth = activeStadium(ctx.state)?.card && lookupCard(ctx.state.cards, activeStadium(ctx.state)!.card.defId).name === 'Wondrous Labyrinth ◇' && !hasType(ctx.attackerDef, 'fairy');
  return [...cost, ...(labyrinth ? (['colorless'] as const) : [])];
}

/** Lillie's Poké Doll in the hand (Doll Swap). */
function pokeDollIn(cards: CardLibrary, hand: readonly CardInstance[]) {
  return hand.find((c) => /^Lillie[’']s Poké Doll$/.test(lookupCard(cards, c.defId).name));
}

/** One of the opponent's Active Pokémon's non-GX attacks, used as this attack (Foul Play's copy, GX attacks left out). */
function nonGXCopy(name: string): AttackEffect {
  const base = copyAttack(name, { needsEnergy: false, flip: false });
  return {
    choices(s, c) {
      const specs = base.choices!(s, c);
      const first = specs[0];
      if (!first || first.kind !== 'copyAttack') return specs;
      const attacks = inPlayDef(s.cards, s.defender).attacks;
      const options = first.options.filter((i) => !isGXAttack(attacks[i]!));
      return options.length ? [{ ...first, options }, ...specs.slice(1)] : [];
    },
    run(ctx) {
      const copied = ctx.choices.copyIndex !== undefined ? ctx.defenderDef.attacks[ctx.choices.copyIndex] : undefined;
      if (copied && isGXAttack(copied)) return ctx.log(`${name} can't use a GX attack.`);
      base.run!(ctx);
    },
  };
}
