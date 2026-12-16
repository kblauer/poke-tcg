// Forbidden Light (sm6) attack effects, by card id and attack name: the ones the shared wordings (ex-templates.ts, read through
// smWording) and the word-for-word reprints (bw-reprints.ts) don't play. Cards that reprint an SM Black Star Promo word for
// word are keyed on the promo, their first print (Pheromosa SM115, Xurkitree SM116, Ultra Necrozma-GX SM126, Lucario-GX
// SM100), as sm1's and sm4's were; the full arts and secret rares play as sm6's own cards (bw-reprints.ts). Its cards that
// reprint Ultra Prism's (Palkia-GX, Gible, Gabite, Garchomp, Dialga-GX, Unidentified Fossil) play as sm5's (bw-reprints.ts).
// Milk Drink plays as Deep Dive (Plasma Freeze's), Wink Wink as Recruit (Arceus' Raticate: the Supporter may be left), Destructive
// Sound as Plasma Freeze's, Cantankerous Beatdown-GX as Mad Bull-GX, Frost Wall as Crystal Ray (`evolvedDamageProof`) with 50,
// Haze Slash as Gale Blade with 110, Standing By as Swords Dance (`swordsDance`, read by Sharpshooting), Secret Blessings as
// Super Rod's shuffle (3, the player's pick, one at a time).
// The user's rulings (2026-12-15, issue #311): Ultra Evolution puts Vivillon straight onto Scatterbug (as printed, skipping
// Spewpa), and on turn 2 (the first turn of the player going second) despite the usual limits, a Scatterbug played that turn
// too; otherwise not on the player's first turn nor the turn Scatterbug was played (as Waterfall Evolution); Knockout
// Reviver lasts through the opponent's next turn wherever Poipole is (moved to the Bench too: `noPrizesUntil` stays as it
// leaves the Active Spot, clearOnLeavingActive).
// Agreed with the user (2026-12-15): Ticking Knock Out, Sanctuary-GX and Doom Count-GX, Exact Revenge, Break Open, Trinity Star
// and the CPUs' GX rules below, as read here. From the text: Tropical Shake counts the types of the basic Energy cards in the
// discard pile (at most 5 types' 100); Growth's "Grass
// Energy card" is basic or Special; Alolan Club counts the player's Pokémon with "Alolan" in their names, itself too; Break Open
// discards only a Stadium the opponent played; Frozen Ground is a Stadium lock on the opponent's next turn; Bubble Trap reads the
// player's attack during their last turn (whichever Pokémon used Bubble); Psychic Abduction needs the player to have gone
// second, on turn 2; Energy Teaser moves an Energy card the player picks; Curse of the Blade counts any Pokémon Tool attached,
// working or not; Ticking Knock Out Knocks Out the Defending Pokémon the first time any attack damages it during the player's
// next turn (ended, as any effect on it, when it leaves the Active Spot); Twister's damage comes before its discards, both
// tails doing nothing; Stinger-GX leaves
// each player with the top 3 cards (fewer if the deck has fewer) as face-down Prize cards; Exact Revenge reads a Psychic
// Pokémon Knocked Out by the opponent's attack's damage during their last turn (Ultra Prism's `knockedOutByAttackTypes`, as its Toxicroak's); Seven Shock counts the hand
// as the attack is used; Sky Drop reads the opponent's Active Pokémon's Retreat Cost as it is now (retreatCost), never below
// 0; Calm Strike reads the player's GX marker; Lord's Valley reads the player's Prize cards as the attack is used; Swirling
// Petals' own switch is only if the opponent's was made; Mountaintop Mining's 2 cards are discarded after the damage;
// Photon Geyser discards basic Psychic Energy cards only; Aura Strike is "evolved from Riolu this turn" as Sudden Sting;
// Sanctuary-GX moves every damage counter (Heal Block's countersMoved) and does nothing while the Defending Pokémon is protected
// from effects; Doom Count-GX is an effect (nothing when the Defending Pokémon is protected from effects); Trinity Star needs a
// Grass, a Water and a Lightning Pokémon on the Bench (one with two of the types counts for both).
// The CPUs' GX rules (AttackEffect's `cpuGX`, agreed with the user, 2026-12-15): Doom Count-GX when the Defending Pokémon has exactly 4 damage
// counters; Stinger-GX while the player has more Prize cards left than the opponent; Sky-Scorching Light-GX when it Knocks Out
// one of the opponent's Pokémon; Sanctuary-GX with 100 damage or more on the player's Pokémon, or when it Knocks Out the
// Defending Pokémon. Verdict-GX, Cantankerous Beatdown-GX and Shadowy Hunter-GX do damage: the usual GX rule (gxWorthIt).
import type { AttackEffect, AttackSituation, ChoiceSpec } from '../attacks.js';
import { hasType, isBasicEnergy, isUltraBeast, lookupCard, namesMatch, type EnergyType } from '../cards.js';
import { heldTools, retireStadium, retreatCost, type InPlayPokemon, type Target } from '../engine.js';
import { shuffle } from '../rng.js';
import { activeStadium, countersMoved, inPlayDef, pokemonName, stadiumInPlay, stadiumInPlayName, toDiscard, opponentsLastTurn } from '../status.js';
import { BW7 } from './bw7.js';
import { BW8 } from './bw8.js';
import { shuffleSelf } from './bw5.js';
import { benchedSlots, damageChosen, discardOwn, energyCanMove, energyCardOf, inPlay, opponentTargets, same } from './common.js';
import { shuffleIntoDeck, removeDefenderEnergy } from './dp1.js';
import { putCounters } from './ex2.js';
import { reachesDefender } from './neo3.js';
import { PL4 } from './pl4.js';
import { SM1 } from './sm1.js';

/** "You may …" asked before the attack: yes first. */
const may = (prompt: string): ChoiceSpec => ({ kind: 'boost', options: [true, false], prompt });

/** The HP the Pokémon has left. */
const hpLeft = (cards: AttackSituation['cards'], p: InPlayPokemon) => inPlayDef(cards, p).hp - p.damage;

/** The opponent's Pokémon at `t`. */
const theirs = (side: { active: InPlayPokemon | null; bench: (InPlayPokemon | null)[] }, t: Target) => (t === 'active' ? side.active : side.bench[t]) ?? null;

/** The top `n` cards of the deck, discarded. */
const millOwn = (ctx: Parameters<AttackEffect['run']>[0], n: number, source: string) => {
  const gone = ctx.me.deck.splice(0, n);
  toDiscard(ctx.me, ...gone);
  ctx.log(`${source}: discarded the top ${gone.length} card${gone.length === 1 ? '' : 's'} of the deck.`);
};

// Greninja-GX – Haze Slash: it and its cards may be shuffled into the deck (as Gale Blade). Shadowy Hunter-GX is the shared wording.
const GRENINJA: Record<string, AttackEffect> = {
  'Haze Slash': {
    choices: (): ChoiceSpec[] => [may('Haze Slash: shuffle Greninja-GX and all cards attached to it into your deck?')],
    run(ctx) {
      ctx.hit(110);
      if (ctx.choices.boost) ctx.after(() => shuffleSelf(ctx));
    },
  },
};

// Ultra Necrozma-GX – Photon Geyser: every basic Psychic Energy card discarded, 80 more for each. Sky-Scorching Light-GX: with 6
// or fewer Prize cards left between both players, 6 damage counters on each of the opponent's Pokémon.
const NECROZMA: Record<string, AttackEffect> = {
  'Photon Geyser': {
    run(ctx) {
      const psychic = ctx.attacker.energy.filter((e) => !e.provides && isBasicEnergy(lookupCard(ctx.state.cards, e.defId)) && energyCardOf(ctx.state.cards, e, 'psychic'));
      discardOwn(ctx, psychic);
      ctx.hit(20 + 80 * psychic.length);
    },
  },
  'Sky-Scorching Light-GX': {
    blocked: (s) => ((s.ownPrizes ?? 6) + (s.opponentPrizes ?? 6) <= 6 ? null : "Sky-Scorching Light-GX: both players' remaining Prize cards must total 6 or less"),
    cpuGX: (s) => [s.defender, ...s.opponentBench].some((p) => !!p && hpLeft(s.cards, p) <= 60),
    run(ctx) {
      for (const p of inPlay(ctx.opp)) putCounters(ctx, ctx.opp, p, 6);
    },
  },
};

export const SM6: Record<string, Record<string, AttackEffect>> = {
  // Alolan Exeggutor – Tropical Shake: 20 more for each type of basic Energy card in the discard pile, 100 at most.
  'sm6-2': {
    'Tropical Shake': {
      run(ctx) {
        const types = new Set(ctx.me.discard.flatMap((c) => {
          const d = lookupCard(ctx.state.cards, c.defId);
          return d.kind === 'energy' && isBasicEnergy(d) ? [d.energyType] : [];
        }));
        ctx.hit(20 + Math.min(100, 20 * types.size));
      },
    },
  },
  // Scatterbug – Ultra Evolution: heads, a Vivillon from the deck onto it, under the usual turn limits but on turn 2 (the user's).
  'sm6-6': {
    'Ultra Evolution': {
      run(ctx) {
        if (!ctx.flip()) return ctx.log('Ultra Evolution did nothing.');
        if (ctx.turn !== 2 && (ctx.turn <= 2 || ctx.attacker.playedTurn === ctx.turn)) return ctx.log("Ultra Evolution: Scatterbug can't evolve this turn.");
        if (ctx.me.deck.some((c) => lookupCard(ctx.state.cards, c.defId).name === 'Vivillon')) return ctx.pend({ kind: 'evolveFromDeck', source: 'Ultra Evolution', target: 'active', names: ['Vivillon'] });
        [ctx.me.deck, ctx.state.rngState] = shuffle(ctx.me.deck, ctx.state.rngState);
        ctx.log('Ultra Evolution: there is no Vivillon in the deck.');
      },
    },
  },
  // Skiddo – Growth: a Grass Energy card (basic or Special) from the hand onto it.
  'sm6-9': {
    Growth: {
      run(ctx) {
        if (ctx.me.hand.some((c) => lookupCard(ctx.state.cards, c.defId).kind === 'energy' && energyCardOf(ctx.state.cards, c, 'grass'))) ctx.pend({ kind: 'attachFromHand', source: 'Growth', types: ['grass'], count: 1 });
        else ctx.log('Growth: there are no Grass Energy cards in the hand.');
      },
    },
  },
  // Gogoat – Milk Drink: as Deep Dive (2 coins, 40 healed for each heads).
  'sm6-10': { 'Milk Drink': same(() => BW7['bw7-37']?.['Deep Dive']) },
  // Pheromosa – White Ray: 90 more with only 1 Prize card left.
  'smp-SM115': { 'White Ray': { run: (ctx) => void ctx.hit(ctx.me.prizes.length === 1 ? 180 : 90) } },
  // Alolan Marowak – Limbo Limbo: up to 2 basic Energy cards from the deck onto the player's Pokémon. Alolan Club: 20 for each of
  // the player's Pokémon with "Alolan" in its name.
  'sm6-12': {
    'Limbo Limbo': {
      run(ctx) {
        if (ctx.me.deck.length) ctx.pend({ kind: 'pickFromDeck', source: 'Limbo Limbo', filter: 'basicEnergy', count: 2, optional: true, attach: true });
      },
    },
    'Alolan Club': { run: (ctx) => void ctx.hit(20 * inPlay(ctx.me).filter((p) => inPlayDef(ctx.state.cards, p).name.includes('Alolan')).length) },
  },
  // Pyroar – Dominating Fangs: 60 more if Lysandre Labs is in play (the card, working or not).
  'sm6-19': { 'Dominating Fangs': { run: (ctx) => void ctx.hit(stadiumInPlayName(ctx.state) === 'Lysandre Labs' ? 140 : 80) } },
  'sm6-24': GRENINJA,
  // Clawitzer – Standing By: its Sharpshooting does 120 next turn (Swords Dance's mark). Sharpshooting: 40 (or 120) to 1 of
  // the opponent's Pokémon.
  'sm6-26': {
    'Standing By': {
      run(ctx) {
        (ctx.attacker.effects ??= {}).swordsDance = ctx.turn + 2;
        ctx.log("During your next turn, Clawitzer's Sharpshooting does 120 damage.");
      },
    },
    Sharpshooting: {
      choices: (s) => opponentTargets(s, "Sharpshooting: choose one of your opponent's Pokémon to damage"),
      run: (ctx) => damageChosen(ctx, ctx.choices.oppTarget ?? 'active', ctx.attacker.effects?.swordsDance === ctx.turn ? 120 : 40),
    },
  },
  // Aurorus – Frost Wall: no damage to it from Evolution Pokémon's attacks next turn (as Crystal Ray).
  'sm6-28': {
    'Frost Wall': {
      run(ctx) {
        ctx.hit(50);
        (ctx.attacker.effects ??= {}).evolvedDamageProof = ctx.turn + 1;
        ctx.log(`Damage done to ${ctx.attackerDef.name} by attacks from Evolution Pokémon is prevented during your opponent's next turn.`);
      },
    },
  },
  // Bergmite – Break Open: the opponent's Stadium discarded; if so, their Active Pokémon Paralyzed.
  'sm6-29': {
    'Break Open': {
      run(ctx) {
        ctx.hit(10);
        if (stadiumInPlay(ctx.state)?.owner !== ctx.opp.id) return;
        retireStadium(ctx.state);
        ctx.log("Break Open: discarded your opponent's Stadium card.");
        ctx.inflict('paralyzed');
      },
    },
  },
  // Avalugg – Frozen Ground: no Stadium cards from the opponent's hand during their next turn.
  'sm6-30': {
    'Frozen Ground': {
      run(ctx) {
        ctx.hit(80);
        ctx.opp.noStadiumsUntil = Math.max(ctx.opp.noStadiumsUntil ?? 0, ctx.turn + 1);
        ctx.log("Your opponent can't play Stadium cards from their hand during their next turn.", ctx.opp.id);
      },
    },
  },
  // Araquanid – Bubble Trap: 80 more if one of the player's Pokémon used Bubble during their last turn.
  'sm6-33': { 'Bubble Trap': { run: (ctx) => void ctx.hit(ctx.me.attackedWith?.attack.name === 'Bubble' && ctx.me.attackedWith.turn === ctx.turn - 2 ? 120 : 40) } },
  // Xurkitree – Cablegram: with exactly 3 Prize cards left, the opponent's Active Pokémon Paralyzed.
  'smp-SM116': {
    Cablegram: {
      run(ctx) {
        ctx.hit(100);
        if (ctx.me.prizes.length === 3) ctx.inflict('paralyzed');
      },
    },
  },
  // Azelf – Psychic Abduction: going second, on the first turn, one of the opponent's Benched Pokémon and its cards shuffled into their deck.
  'sm6-43': {
    'Psychic Abduction': {
      blocked: (s) => (s.turn === 2 ? null : 'You can use Psychic Abduction only if you go second, on your first turn'),
      choices(s): ChoiceSpec[] {
        const options = benchedSlots(s.opponentBench);
        return options.length ? [{ kind: 'opponentBench', options, prompt: "Psychic Abduction: shuffle which of your opponent's Benched Pokémon into their deck?" }] : [];
      },
      run(ctx) {
        const slot = ctx.choices.benchSlot;
        const p = slot === undefined ? null : ctx.opp.bench[slot];
        if (!p) return ctx.log('Psychic Abduction did nothing.');
        if (ctx.canAffect(ctx.opp, p)) shuffleIntoDeck(ctx, ctx.opp, p);
      },
    },
  },
  // Espurr – Energy Teaser: an Energy card moved from one of the opponent's Benched Pokémon to another of their Pokémon.
  'sm6-44': {
    'Energy Teaser': {
      choices(s, c): ChoiceSpec[] {
        const from = benchedSlots(s.opponentBench).filter((i) => s.opponentBench[i]!.energy.some((e) => !e.provides));
        if (!from.length) return [];
        const specs: ChoiceSpec[] = [{ kind: 'opponentPokemon', options: from, prompt: "Energy Teaser: move an Energy from which of your opponent's Benched Pokémon?" }];
        if (typeof c.oppTarget !== 'number' || !from.includes(c.oppTarget)) return specs;
        specs.push({ kind: 'pokemonEnergy', options: s.opponentBench[c.oppTarget]!.energy.filter((e) => !e.provides), prompt: 'Energy Teaser: choose the Energy to move' });
        const to: Target[] = ['active' as const, ...benchedSlots(s.opponentBench)].filter((t) => t !== c.oppTarget);
        return [...specs, { kind: 'opponentPokemonTo', options: to, prompt: 'Energy Teaser: move it to which of their Pokémon?' }];
      },
      run(ctx) {
        const t = ctx.choices.oppTarget;
        const p = typeof t === 'number' ? ctx.opp.bench[t] : null;
        const card = p?.energy.find((e) => e.uid === ctx.choices.oppEnergyUid && !e.provides);
        const to = ctx.choices.oppTo === undefined ? null : theirs(ctx.opp, ctx.choices.oppTo);
        if (!p || !card || !to || to === p) return ctx.log('Energy Teaser did nothing.');
        if (!ctx.canAffect(ctx.opp, p) || !energyCanMove(ctx, p)) return;
        p.energy = p.energy.filter((e) => e !== card);
        to.energy.push(card);
        ctx.log(`Energy Teaser: moved ${lookupCard(ctx.state.cards, card.defId).name} from ${pokemonName(ctx.state, p)} to ${pokemonName(ctx.state, to)}.`, ctx.opp.id);
      },
    },
  },
  // Doublade – Curse of the Blade: 3 damage counters on each of the opponent's Pokémon with a Pokémon Tool attached.
  'sm6-48': {
    'Curse of the Blade': {
      run(ctx) {
        const tooled = inPlay(ctx.opp).filter((p) => heldTools(ctx.state.cards, p).length > 0);
        if (!tooled.length) return ctx.log('Curse of the Blade did nothing.');
        for (const p of tooled) putCounters(ctx, ctx.opp, p, 3);
      },
    },
  },
  // Aegislash – Ticking Knock Out: damaged by an attack during the player's next turn, the Defending Pokémon is Knocked Out (attacks.ts' ko).
  'sm6-49': {
    'Ticking Knock Out': {
      run(ctx) {
        ctx.affectDefender((e) => {
          e.tickingKnockOut = ctx.turn + 2;
          ctx.log(`If ${ctx.defenderDef.name} is damaged by an attack during your next turn, it will be Knocked Out.`, ctx.opp.id);
        });
      },
    },
  },
  // Dragalge – Twister: 2 coins; both tails, nothing; otherwise 60 and an Energy discarded from the Defending Pokémon for each heads.
  'sm6-53': {
    Twister: {
      run(ctx) {
        const heads = ctx.flips(2);
        if (!heads) return ctx.log('Twister did nothing.');
        ctx.hit(60);
        if (ctx.opp.active) removeDefenderEnergy(ctx, heads, 'Twister');
      },
    },
  },
  // Hoopa – Hyperspace Ring: up to 2 Item cards from the deck, shown.
  'sm6-54': { 'Hyperspace Ring': { run: (ctx) => void (ctx.me.deck.length && ctx.pend({ kind: 'pickFromDeck', source: 'Hyperspace Ring', filter: 'item', count: 2, reveal: true, optional: true })) } },
  // Poipole – Knockout Reviver: Knocked Out during the opponent's next turn, even on the Bench, no Prize cards for it (resolveKnockouts).
  'sm6-55': {
    'Knockout Reviver': {
      run(ctx) {
        (ctx.attacker.effects ??= {}).noPrizesUntil = ctx.turn + 1;
        ctx.log(`If ${ctx.attackerDef.name} is Knocked Out during your opponent's next turn, they take no Prize cards for it.`);
      },
    },
  },
  // Naganadel-GX – Beast Raid: 20 for each of the player's Ultra Beasts in play. Stinger-GX: each player's Prize cards shuffled
  // into their deck, then the top 3 cards their Prize cards.
  'sm6-56': {
    'Beast Raid': { run: (ctx) => void ctx.hit(20 * inPlay(ctx.me).filter((p) => isUltraBeast(inPlayDef(ctx.state.cards, p))).length) },
    'Stinger-GX': {
      cpuGX: (s) => (s.ownPrizes ?? 6) > (s.opponentPrizes ?? 6),
      run(ctx) {
        for (const side of [ctx.me, ctx.opp]) {
          [side.deck, ctx.state.rngState] = shuffle([...side.deck, ...side.prizes], ctx.state.rngState);
          delete side.faceUpPrizes;
          side.prizes = side.deck.splice(0, 3);
          ctx.log(`Stinger-GX: shuffled the Prize cards into the deck and put the top ${side.prizes.length} cards down as Prize cards.`, side.id);
        }
      },
    },
  },
  // Toxicroak – Exact Revenge: 70 more if a Psychic Pokémon of the player's was Knocked Out by the opponent's attack's damage during their last turn.
  'sm6-64': {
    'Exact Revenge': {
      run(ctx) {
        ctx.hit(ctx.me.knockedOutByAttack === opponentsLastTurn(ctx.turn, ctx.opp.lastTurnPlayed) && !!ctx.me.knockedOutByAttackTypes?.includes('psychic') ? 120 : 50);
      },
    },
  },
  // Barbaracle – Seven Shock: with exactly 7 cards in the hand, the opponent's Active Pokémon Paralyzed.
  'sm6-67': {
    'Seven Shock': {
      run(ctx) {
        ctx.hit(30);
        if (ctx.me.hand.length === 7) ctx.inflict('paralyzed');
      },
    },
  },
  // Hawlucha – Sky Drop: 20 less for each Colorless in the opponent's Active Pokémon's Retreat Cost.
  'sm6-70': { 'Sky Drop': { run: (ctx) => void ctx.hit(Math.max(0, 80 - 20 * retreatCost(ctx.defender, ctx.state.cards, [ctx.opp, ctx.me], activeStadium(ctx.state)?.card))) } },
  // Zygarde – Peace Maker: 30 more if the opponent has an Ultra Beast in play.
  'sm6-71': { 'Peace Maker': { run: (ctx) => void ctx.hit(inPlay(ctx.opp).some((p) => isUltraBeast(inPlayDef(ctx.state.cards, p))) ? 60 : 30) } },
  // Zygarde – Calm Strike: 60 more once the player has used their GX attack.
  'sm6-72': { 'Calm Strike': { run: (ctx) => void ctx.hit(ctx.me.gxUsed ? 120 : 60) } },
  // Zygarde-GX – Verdict-GX: no damage to it from Pokémon-GX and Pokémon-EX next turn (attacks.ts).
  'sm6-73': {
    'Verdict-GX': {
      run(ctx) {
        ctx.hit(150);
        (ctx.attacker.effects ??= {}).gxOrEXDamageProof = ctx.turn + 1;
        ctx.log(`Damage done to ${ctx.attackerDef.name} by attacks from Pokémon-GX and Pokémon-EX is prevented during your opponent's next turn.`);
      },
    },
  },
  // Buzzwole – Sledgehammer: 90 more while the opponent has exactly 4 Prize cards left.
  'sm6-77': { Sledgehammer: { run: (ctx) => void ctx.hit(ctx.opp.prizes.length === 4 ? 120 : 30) } },
  // Pangoro – Untamed Punch: with damage counters on it, 50 more and both Active Pokémon Confused.
  'sm6-78': {
    'Untamed Punch': {
      run(ctx) {
        const angry = ctx.attacker.damage > 0;
        ctx.hit(angry ? 100 : 50);
        if (!angry) return;
        ctx.inflict('confused');
        ctx.confuseSelf();
      },
    },
  },
  // Yveltal-GX – Doom Count-GX: the opponent's Active Pokémon with exactly 4 damage counters is Knocked Out.
  'sm6-79': {
    'Doom Count-GX': {
      cpuGX: (s) => s.defender.damage === 40,
      run(ctx) {
        const defender = ctx.defender;
        if (defender.damage !== 40) return ctx.log('Doom Count-GX did nothing.');
        if (!reachesDefender(ctx)) return;
        defender.damage = Math.max(defender.damage, inPlayDef(ctx.state.cards, defender).hp);
        ctx.log(`Doom Count-GX: ${pokemonName(ctx.state, defender)} is Knocked Out.`, ctx.opp.id);
      },
    },
  },
  // Guzzlord – Lord's Valley: with exactly 2, 4 or 6 Prize cards left, the top 10 cards of the deck discarded.
  'sm6-80': {
    'Lord’s Valley': {
      run(ctx) {
        ctx.hit(160);
        if ([2, 4, 6].includes(ctx.me.prizes.length)) millOwn(ctx, 10, "Lord's Valley");
      },
    },
  },
  // Empoleon – Total Command: 20 for each Benched Pokémon, both players'.
  'sm6-81': { 'Total Command': { run: (ctx) => void ctx.hit(20 * (benchedSlots(ctx.me.bench).length + benchedSlots(ctx.opp.bench).length)) } },
  // Flabébé – Secret Blessings: 3 Pokémon or basic Energy cards from the discard pile shuffled into the deck (as Super Rod).
  'sm6-84': {
    'Secret Blessings': {
      run(ctx) {
        const fits = ctx.me.discard.some((c) => {
          const d = lookupCard(ctx.state.cards, c.defId);
          return (d.kind === 'pokemon' && !d.trainerText) || isBasicEnergy(d);
        });
        if (!fits) return ctx.log('Secret Blessings did nothing.');
        ctx.pend({ kind: 'discardToDeck', source: 'Secret Blessings', count: 3, of: 3, filter: 'pokemonOrBasicEnergy' });
      },
    },
  },
  // Floette – Swirling Petals: one of the opponent's Benched Pokémon switched in; if so, Floette switched with one of the player's.
  'sm6-85': {
    'Swirling Petals': {
      choices(s): ChoiceSpec[] {
        const theirBench = benchedSlots(s.opponentBench);
        if (!theirBench.length) return [];
        const own = benchedSlots(s.ownBench);
        return [
          { kind: 'opponentBench', options: theirBench, prompt: "Swirling Petals: switch in which of your opponent's Benched Pokémon?" },
          ...(own.length ? [{ kind: 'ownBench' as const, options: own, prompt: 'Swirling Petals: then switch Floette with which of your Benched Pokémon?' }] : []),
        ];
      },
      run(ctx) {
        const slot = ctx.choices.benchSlot;
        if (slot === undefined || !ctx.opp.bench[slot]) return ctx.log('Swirling Petals did nothing.');
        const before = ctx.opp.active;
        ctx.switchDefender(slot, { protectedToo: true });
        const own = ctx.choices.ownBenchSlot;
        if (ctx.opp.active !== before && own !== undefined && ctx.me.bench[own]) ctx.switchOwn(own);
      },
    },
  },
  // Florges – Mist Guard: no damage to it from Dragon Pokémon's attacks next turn (attacks.ts).
  'sm6-86': {
    'Mist Guard': {
      run(ctx) {
        ctx.hit(70);
        (ctx.attacker.effects ??= {}).dragonDamageProof = ctx.turn + 1;
        ctx.log(`Damage done to ${ctx.attackerDef.name} by attacks from Dragon Pokémon is prevented during your opponent's next turn.`);
      },
    },
  },
  // Sylveon – Wink Wink: as Recruit (a Supporter from the opponent's hand discarded, its effect used; the player may not).
  'sm6-87': { 'Wink Wink': same(() => PL4['pl4-29']?.Recruit) },
  // Dedenne – Electrichain: 30 more with a Lightning Pokémon on the Bench.
  'sm6-88': { Electrichain: { run: (ctx) => void ctx.hit(ctx.me.bench.some((p) => p && hasType(inPlayDef(ctx.state.cards, p), 'lightning')) ? 60 : 30) } },
  // Goomy – Flail: 10 for each damage counter on it.
  'sm6-92': { Flail: { run: (ctx) => void ctx.hit(10 * Math.floor(ctx.attacker.damage / 10)) } },
  // Goodra – Soaking Horn: 80 more if it was healed this turn (`healedTurn`).
  'sm6-94': { 'Soaking Horn': { run: (ctx) => void ctx.hit(ctx.attacker.healedTurn === ctx.turn ? 160 : 80) } },
  'smp-SM126': NECROZMA,
  // Arceus ◇ – Trinity Star: with Grass, Water and Lightning Pokémon on the Bench, up to 3 basic Energy cards from the deck onto
  // the player's Pokémon.
  'sm6-96': {
    'Trinity Star': {
      blocked: (s) =>
        (['grass', 'water', 'lightning'] as EnergyType[]).every((t) => s.ownBench.some((p) => p && hasType(inPlayDef(s.cards, p), t)))
          ? null
          : 'You can use Trinity Star only with Grass, Water and Lightning Pokémon on your Bench',
      run(ctx) {
        ctx.hit(30);
        if (ctx.me.deck.length) ctx.pend({ kind: 'pickFromDeck', source: 'Trinity Star', filter: 'basicEnergy', count: 3, optional: true, attach: true });
      },
    },
  },
  // Diggersby – Mountaintop Mining: may do 40 more; if so, the top 2 cards of the deck discarded.
  'sm6-98': {
    'Mountaintop Mining': {
      choices: (): ChoiceSpec[] => [may('Mountaintop Mining: do 40 more damage and discard the top 2 cards of your deck?')],
      run(ctx) {
        ctx.hit(ctx.choices.boost ? 100 : 60);
        if (ctx.choices.boost) millOwn(ctx, 2, 'Mountaintop Mining');
      },
    },
  },
  // Noibat – Destructive Sound: as Plasma Freeze's (every Item card in the opponent's hand discarded).
  'sm6-100': { 'Destructive Sound': same(() => BW8['bw8-107']?.['Destructive Sound']) },
  // Lucario-GX – Aura Strike: 90 more if it evolved from Riolu this turn. Cantankerous Beatdown-GX: as Mad Bull-GX.
  'smp-SM100': {
    'Aura Strike': {
      run(ctx) {
        const under = ctx.attacker.evolvedFrom.at(-1);
        const fresh = ctx.attacker.playedTurn === ctx.turn && !!under && namesMatch(lookupCard(ctx.state.cards, under.defId).name, 'Riolu');
        ctx.hit(fresh ? 120 : 30);
      },
    },
    'Cantankerous Beatdown-GX': same(() => SM1['sm1-100']?.['Mad Bull-GX']),
  },
  // Xerneas-GX – Sanctuary-GX: every damage counter on the player's Pokémon moved to the opponent's Active Pokémon.
  'sm6-139': {
    'Sanctuary-GX': {
      cpuGX(s) {
        const total = [s.attacker, ...s.ownBench].reduce((n, p) => n + (p?.damage ?? 0), 0);
        return total >= 100 || total >= hpLeft(s.cards, s.defender);
      },
      run(ctx) {
        const defender = ctx.defender;
        const damaged = inPlay(ctx.me).filter((p) => p.damage > 0);
        if (!damaged.length) return ctx.log('Sanctuary-GX did nothing.');
        if (!reachesDefender(ctx)) return;
        let total = 0;
        for (const p of damaged) {
          countersMoved(ctx.state, p, p.damage);
          total += p.damage;
          p.damage = 0;
        }
        defender.damage += total;
        ctx.log(`Sanctuary-GX: moved ${total / 10} damage counter${total === 10 ? '' : 's'} to ${pokemonName(ctx.state, defender)}.`);
      },
    },
  },
};
