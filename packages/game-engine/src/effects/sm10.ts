// Unbroken Bonds (sm10) attack effects, by card id and attack name: the ones the shared wordings (ex-templates.ts, read through
// smWording) and the word-for-word reprints (bw-reprints.ts) don't play. Cards that reprint an SM Black Star Promo word for
// word are keyed on the promo, their first print (Reshiram & Charizard-GX SM201), as sm7's were; the full arts and secret rares
// play as sm10's own cards (bw-reprints.ts).
// From older cards: Radar Eyes plays as Diminutive Desire (Jirachi), Gastro Acid as Arbok's (XY) with 90, False Swipe as
// Doublade's, Afterimage Strike as Accelgor's with 20, Sinister Fog as Gengar's (Phantom Forces), Ominous Eyes as Night Attack,
// Perplexing Eyes as Espurr's with 70, Heavy Slam as Alolan Golem's with 180 and 20 less, Hefty Cannon's lock as Terrify,
// Fight Alone as Lucario's (Fates Collide) with 50, Chomp Chomp Panic as Shadowy Knot, Extra-Tight Press as Shell Trap with 8
// damage counters, Kaleidostorm as Tower-Go-Round-GX (energyAnyWay), Dual Blizzard as Team Aqua's Walrein's (any Energy, an
// amount), Bring Down as Gardevoir LV.X's, Mimic as Chatot's (Majestic Dawn), Miraculous Cologne as Miracle Powder, Tantrum as
// Granbull's, Ear Kinesis and Boing Boing Tail as snipes, Hypnotic Reign as Skill Hack (skillHack's `discardIt` and `nonGX`).
// Elegant Sole and Focus Energy's next-turn base damage are Feather Dance's `boostedAttack` (Cubone's Beat reads it).
// The TAG TEAM GX attacks' bonuses go through hasExtraEnergy (engine.ts): Beast Game-GX's Prize cards (`prizesMore`, takePrizes),
// Double Blaze-GX's 100 more as Zap Zone (`swift` with Weakness and Resistance kept), Nasty Goo Mix-GX's 15 damage counters,
// Acme of Heroism-GX as Endure through the opponent's next turn, Dark Union-GX's 2 Energy cards each, Full Metal Wall-GX's
// discard, Magical Miracle-GX's shuffle. Full Metal Wall-GX's 30 less is the player's for the rest of the game (`fullMetalWall`).
// "If you played X from your hand during this turn" reads the Supporter cards played from the hand this turn
// (PlayerState.supportersPlayed: Lt. Surge's Strategy lets a player play 3).
// From the text, agreed with the user (2026-12-15): Elegant Sole's 60 is for its next turn only (whichever turn it attacks again);
// Beast Game-GX's Prize cards count only for the Pokémon its damage Knocks Out; Assassin Flight needs the opponent's Active
// Pokémon affected by a Special Condition as the attack is chosen; Chlorowhip counts Grass Energy provided; Big Cut counts the
// player's own Prize cards left; Grand Flame attaches 2 basic Fire Energy cards (all there are with fewer) to one Benched
// Pokémon picked before the attack, nothing without a Benched Pokémon; Flare Starter's first turn is turn 2 (the second
// player's first turn), its "Fire Energy card" a basic one; High-Heat Blast counts Fire Energy provided on the player's
// Pokémon; Caturday's sleep needs a card drawn; Blazer turns the player's first face-down Prize card face up (they're face
// down: any is as good as another); Fireball Circus discards Fire Energy cards, basic or Special, asked as Gold Rush is;
// Rocket Splash shuffles any of the player's Water Energy cards (basic or Special) on any of their Pokémon, 60 for each card;
// Giant Geyser-GX attaches any number of basic Water Energy cards from the hand, one at a time; Swirly Rush needs a Poliwag and a
// Poliwhirl on the Bench; Wicked Tentacles moves an Energy card (the player's pick) and puts the 3 damage counters on the
// Pokémon it went to; Three Strikes' loss is decided when the 3 coins are tails (the attack does nothing); Enhanced Horn flips
// 6 coins with any Pokémon Tool attached; Never Give Up counts Prize cards left (3 more or more than the opponent) and attaches
// every basic Lightning Energy card from the discard pile, one at a time; Electric Trap counts the player's Pokémon with
// damage counters, the attacker too; Poison Absorption heals if the Defending Pokémon is Poisoned once the damage is done;
// Heavy Choke and Finishing Combo read the attack the player's Pokémon used last (PlayerState.attackedWith), on their last
// turn, by a card of that name; Home Ground needs a Stadium the player put in play; Dirty Work discards the top card (5 with
// Giovanni's Exile played from the hand this turn); Red Knuckles reads the Ultra Beast mark; Knuckle Blast counts Prize cards
// left; Grandiose Fangs' 120 is for the player's next turn, from this Pokémon only; Feather Storm does 30 to 2 of the
// opponent's Benched Pokémon-GX and Pokémon-EX (1 if there's only 1); Unfair-GX discards 2 cards the player picks from the shown
// hand (all with fewer); Rush Up reads a Pokémon Tool attached from the hand to it this turn (InPlayPokemon.toolFromHandTurn);
// Fairy Song attaches up to 2 basic Fairy Energy cards to the Benched Pokémon, each to a Pokémon clicked; Moon-Watching Dance
// counts the player's Pokémon with Fairy Energy provided; Orb Polish takes 3 Energy cards (basic or Special; all there are with
// fewer); Energy Present attaches any Energy card; Pungent Aroma picks a card from the shown hand for each heads, one at a time;
// Escaping Incisors switches after the damage, if there's a Benched Pokémon (the player's pick); Drill Run Double's "2
// Energy" is an amount (Gen 6's ruling, the user's); Vengeance counts Pokémon cards in the discard pile; Eat Up heals only
// if a Pokémon Tool was discarded; Digicharge puts any Energy cards (basic or Special) into the hand, shown; Big Counter reads
// the TAG TEAM mark; Stray Cat Dash's 2 cards are for a Purugly evolved from Glameow this turn (from the hand or an effect);
// Discovery-GX does nothing with fewer cards in the deck than Prize cards, its new Prize cards face down.
// The CPUs' GX rules (AttackEffect's `cpuGX`; agreed with the user, 2026-12-15): Giant Geyser-GX with 3 or more basic Water
// Energy cards in the hand, Dark Union-GX with 2 Darkness Pokémon-GX or -EX in the discard pile and room on the Bench, Unfair-GX
// with 4 or more cards in the opponent's hand, Full Metal Wall-GX with its extra Energy against an Active Pokémon with 3 or
// more Energy, Magical Miracle-GX with its extra Energy against 5 or more cards in the opponent's hand, Discovery-GX never (it
// changes nothing the CPUs can judge), Nasty Goo Mix-GX with its extra Energy. The others do damage: the usual GX rule (gxWorthIt).
// Agreed with the user (2026-12-15): Hypnotic Reign's copied attack's questions take their first answer that's allowed (as Skill
// Hack's); Three Strikes ends the game at once (the opponent wins); Dark Union-GX puts down Darkness Pokémon-GX and -EX of any
// Stage (the text names no Stage: a Honchkrow-GX too, as it is), their Energy cards asked once both are down (discardToBench's
// `eachEnergy`), any Energy cards (basic or Special); Surprise Fist's damage is done once Rock-Paper-Scissors is won or lost
// (rps's `surpriseFist`, a tie played again), the CPUs picking at random.
import { ATTACK_TEMPLATES } from './ex-templates.js';
import type { AttackContext, AttackEffect, AttackSituation, ChoiceSpec } from '../attacks.js';
import { hasType, isBasicEnergy, isBasicInPlay, isBasicPokemon, isPokemonCard, isPokemonGX, isUltraBeast, lookupCard, namesMatch, type CardLibrary, type EnergyType } from '../cards.js';
import { counts, discardTool, energyPool, hasExtraEnergy, heldTools, retreatCost, toolsOf, type CardInstance, type InPlayPokemon, type Target } from '../engine.js';
import { shuffle } from '../rng.js';
import { activeStadium, benchRoom, inPlayDef, isEvolved, pokemonName, stadiumInPlay, toDiscard } from '../status.js';
import { template } from './bw2.js';
import { BW8 } from './bw8.js';
import { benchedSlots, benchTarget, energyCanMove, energyCardOf, energyCards, inPlay, opponentBenchChoice, same } from './common.js';
import { DP3 } from './dp3.js';
import { discardAtRandom } from './ex1.js';
import { EX3 } from './ex3.js';
import { putCounters } from './ex2.js';
import { returnSelf } from './gym2.js';
import { reachesDefender } from './neo3.js';
import { SM3 } from './sm3.js';
import { XY5 } from './xy5.js';
import { XY6 } from './xy6.js';
import { XY8 } from './xy8.js';

/** A Pokémon-GX or Pokémon-EX. */
const gxOrEX = (cards: CardLibrary, p: InPlayPokemon) => isPokemonGX(inPlayDef(cards, p)) || !!inPlayDef(cards, p).pokemonEX;

/** Damage counters on a Pokémon. */
const counters = (p: InPlayPokemon) => Math.floor(p.damage / 10);

/** Whether the player played a Supporter card called `name` from their hand this turn (supportersPlayed). */
export const playedSupporter = (ctx: Pick<AttackContext, 'me' | 'turn'>, name: RegExp) => ctx.me.supportersPlayed?.turn === ctx.turn && ctx.me.supportersPlayed.names.some((n) => name.test(n));
const KOGAS_TRAP = /^Koga[’']s Trap$/;
const JANINE = /^Janine$/;
const GIOVANNIS_EXILE = /^Giovanni[’']s Exile$/;

/** The player's Pokémon used `attack` on their last turn, a card named `name` (Heavy Choke: Wrap; Finishing Combo: Special Combo). */
const usedLastTurn = (ctx: AttackContext, attack: string, name: string) => {
  const last = ctx.me.attackedWith;
  return !!last && last.turn === ctx.turn - 2 && last.attack.name === attack && namesMatch(lookupCard(ctx.state.cards, last.source).name, name);
};

/** Energy cards of `type` (basic or Special) among `cards`. */
const typedCards = (all: CardLibrary, cards: readonly CardInstance[], type: EnergyType) => cards.filter((c) => lookupCard(all, c.defId).kind === 'energy' && energyCardOf(all, c, type));

/** Whether the cards are all the same card (no question needed). */
const allSame = (cards: readonly CardInstance[]) => new Set(cards.map((c) => c.defId)).size <= 1;

/** Caturday: `n` cards drawn; if any were, the attacker is Asleep. */
const caturday = (n: number): AttackEffect => ({
  run(ctx) {
    const before = ctx.me.hand.length;
    ctx.draw(n);
    if (ctx.me.hand.length > before) ctx.sleepSelf();
  },
});

/** The CPUs' rule for a TAG TEAM GX attack whose bonus is its worth: with the extra Energy. */
const withExtra = (cost: EnergyType[], extra: EnergyType[]) => (s: AttackSituation) => hasExtraEnergy(s.attacker, cost, extra, s.cards);

/** "Does N damage to 1 of your opponent's Benched Pokémon": `amount` from the Benched Pokémon picked. */
const benchSnipe = (prompt: string, amount: (p: InPlayPokemon) => number, damage = 0): AttackEffect => ({
  choices: (s) => opponentBenchChoice(s, prompt),
  run(ctx) {
    if (damage) ctx.hit(damage);
    const slot = ctx.choices.benchSlot;
    const p = slot === undefined ? null : ctx.opp.bench[slot];
    if (p) ctx.damageBenched(ctx.opp, slot!, amount(p));
  },
});

/** Fireball Circus: the Fire Energy cards in the hand; all the subsets offered while there are 5 or fewer and they differ (as Gold Rush). */
const SUBSETS_UP_TO = 5;
const handFire = (s: Pick<AttackSituation, 'ownHand' | 'cards'>) => typedCards(s.cards, s.ownHand ?? [], 'fire');

/** Rocket Splash: the Water Energy cards (basic or Special) on the player's Pokémon. */
const waterOn = (cards: CardLibrary, pokemon: (InPlayPokemon | null)[]) => pokemon.flatMap((p) => (p ? energyCards(p).filter((e) => energyCardOf(cards, e, 'water')) : []));

/** The opponent's Benched Pokémon-GX and Pokémon-EX (Feather Storm). */
const benchedGXorEX = (s: AttackSituation) => benchedSlots(s.opponentBench).filter((i) => gxOrEX(s.cards, s.opponentBench[i]!));

export const SM10: Record<string, Record<string, AttackEffect>> = {
  // Pheromosa & Buzzwole-GX – Elegant Sole: its base damage is 60 during the player's next turn. Beast Game-GX: 1 more Prize card
  // for a Pokémon its damage Knocks Out, 3 more with 7 extra Energy.
  'sm10-1': {
    'Elegant Sole': {
      run(ctx) {
        const tired = ctx.attacker.effects?.boostedAttack?.attack === 'Elegant Sole' && ctx.attacker.effects.boostedAttack.turn === ctx.turn;
        if (tired) ctx.log("Elegant Sole's base damage is 60 this turn.");
        ctx.hit(tired ? 60 : 190);
        (ctx.attacker.effects ??= {}).boostedAttack = { attack: 'Elegant Sole', turn: ctx.turn + 2 };
      },
    },
    'Beast Game-GX': {
      run(ctx) {
        const more = hasExtraEnergy(ctx.attacker, ['grass'], Array(7).fill('colorless'), ctx.state.cards) ? 3 : 1;
        (ctx.attacker.effects ??= {}).prizesMore = { turn: ctx.turn, count: more };
        ctx.hit(50);
      },
    },
  },
  // Butterfree – Triple Charge: up to 3 basic Energy cards from the deck, attached to the player's Pokémon as they like.
  'sm10-4': { 'Triple Charge': { run: (ctx) => void (ctx.me.deck.length && ctx.pend({ kind: 'pickFromDeck', source: 'Triple Charge', filter: 'basicEnergy', count: 3, optional: true, attach: true })) } },
  // Venonat – Radar Eyes: as Diminutive Desire (Jirachi): 1 of the top 7 cards into the hand.
  'sm10-9': { 'Radar Eyes': same(() => XY6['xy6-42']?.['Diminutive Desire']) },
  // Venomoth – Assassin Flight: only while the opponent's Active Pokémon has a Special Condition; 90 to one of their Benched Pokémon.
  'sm10-11': {
    'Assassin Flight': {
      ...benchTarget(0, 90),
      blocked: (s) => (s.defender.condition || s.defender.poison || s.defender.burned ? null : "Your opponent's Active Pokémon isn't affected by a Special Condition"),
    },
  },
  // Venomoth-GX – Shinobi Mastery: 90 more with Koga's Trap played from the hand this turn; with Janine, no damage to it from
  // Basic Pokémon's attacks during the opponent's next turn.
  'sm10-12': {
    'Shinobi Mastery': {
      run(ctx) {
        ctx.hit(playedSupporter(ctx, KOGAS_TRAP) ? 200 : 110);
        if (!playedSupporter(ctx, JANINE)) return;
        (ctx.attacker.effects ??= {}).basicDamageProof = ctx.turn + 1;
        ctx.log(`Damage done to ${ctx.attackerDef.name} by attacks from Basic Pokémon is prevented during your opponent's next turn.`);
      },
    },
  },
  // Victreebel – Gastro Acid: as Arbok's (XY), with 90.
  'sm10-15': {
    'Gastro Acid': {
      run(ctx) {
        ctx.hit(90);
        ctx.affectDefender((e) => {
          e.noAbilities = ctx.turn + 2;
          ctx.log(`${ctx.defenderDef.name} has no Abilities until the end of ${ctx.attackerDef.name}'s player's next turn.`, ctx.opp.id);
        });
      },
    },
  },
  // Tangrowth – Chlorowhip: 60 healed from it with at least 2 Grass Energy attached.
  'sm10-17': {
    Chlorowhip: {
      run(ctx) {
        ctx.hit(90);
        if (energyPool(ctx.attacker, ctx.state.cards).filter((e) => counts(e, 'grass')).length >= 2) ctx.heal(60);
      },
    },
  },
  // Kartana – Big Cut: 120 more with exactly 4 Prize cards left. False Swipe: as Doublade's.
  'sm10-19': {
    'Big Cut': { run: (ctx) => void ctx.hit(ctx.me.prizes.length === 4 ? 130 : 10) },
    'False Swipe': same(() => XY5['xy5-99']?.['False Swipe']),
  },
  // Reshiram & Charizard-GX – Double Blaze-GX: with 3 extra Fire Energy, 100 more, and nothing on the opponent's Active Pokémon
  // changes the damage (Weakness and Resistance do).
  'smp-SM201': {
    'Double Blaze-GX': {
      run(ctx) {
        if (!hasExtraEnergy(ctx.attacker, ['fire', 'fire', 'fire'], ['fire', 'fire', 'fire'], ctx.state.cards)) return void ctx.hit(200);
        ctx.log("Double Blaze-GX: 100 more damage, not affected by any effects on your opponent's Active Pokémon.");
        ctx.hit(300, { swift: true, keepWeakness: true, keepResistance: true });
      },
    },
  },
  // Arcanine – Grand Flame: 2 basic Fire Energy cards from the discard pile to one of the player's Benched Pokémon.
  'sm10-22': {
    'Grand Flame': {
      choices: (s): ChoiceSpec[] => (benchedSlots(s.ownBench).length ? [{ kind: 'ownBench', options: benchedSlots(s.ownBench), prompt: 'Grand Flame: attach 2 Fire Energy cards from your discard pile to which of your Benched Pokémon?' }] : []),
      run(ctx) {
        ctx.hit(120);
        const slot = ctx.choices.ownBenchSlot;
        const fire = ctx.me.discard.filter((c) => isBasicEnergy(lookupCard(ctx.state.cards, c.defId)) && energyCardOf(ctx.state.cards, c, 'fire')).length;
        if (slot === undefined || !ctx.me.bench[slot] || !fire) return;
        ctx.pend({ kind: 'attachFromDiscard', source: 'Grand Flame', count: Math.min(2, fire), target: slot, type: 'fire' });
      },
    },
  },
  // Volcanion – Flare Starter: a basic Fire Energy card from the deck to one of the player's Pokémon; up to 3, as they like, on
  // the second player's first turn. High-Heat Blast: 60 more with at least 4 Fire Energy on the player's Pokémon.
  'sm10-25': {
    'Flare Starter': {
      run(ctx) {
        if (!ctx.me.deck.length) return;
        ctx.pend({ kind: 'pickFromDeck', source: 'Flare Starter', filter: 'energyType', type: 'fire', count: ctx.turn === 2 ? 3 : 1, optional: true, attach: true });
      },
    },
    'High-Heat Blast': {
      run(ctx) {
        const fire = inPlay(ctx.me).reduce((n, p) => n + energyPool(p, ctx.state.cards).filter((e) => counts(e, 'fire')).length, 0);
        ctx.hit(fire >= 4 ? 110 : 50);
      },
    },
  },
  // Litten, Espurr, Glameow – Caturday: a card drawn, then it's Asleep. Meowth: 2 cards. Meowstic: 3 cards.
  'sm10-27': { Caturday: caturday(1) },
  'sm10-79': {
    Caturday: caturday(1),
    // Ear Kinesis: 20 to one of the opponent's Benched Pokémon for each damage counter on it.
    'Ear Kinesis': benchSnipe("Ear Kinesis: choose one of your opponent's Benched Pokémon (20 damage for each damage counter on it)", (p) => 20 * counters(p)),
  },
  'sm10-147': { Caturday: caturday(2) },
  'sm10-159': {
    Caturday: caturday(1),
    // Boing Boing Tail: 60 to one of the opponent's Pokémon-GX or Pokémon-EX.
    'Boing Boing Tail': {
      choices(s): ChoiceSpec[] {
        const options = (['active', ...benchedSlots(s.opponentBench)] as Target[]).filter((t) => gxOrEX(s.cards, (t === 'active' ? s.defender : s.opponentBench[t])!));
        return options.length ? [{ kind: 'opponentPokemon', options, prompt: "Boing Boing Tail: do 60 damage to which of your opponent's Pokémon-GX or Pokémon-EX?" }] : [];
      },
      run(ctx) {
        const t = ctx.choices.oppTarget;
        const p = t === undefined ? null : t === 'active' ? ctx.opp.active : ctx.opp.bench[t];
        if (!p || !gxOrEX(ctx.state.cards, p)) return ctx.log('Boing Boing Tail did nothing.');
        if (t === 'active') ctx.hit(60);
        else ctx.damageBenched(ctx.opp, t!, 60);
      },
    },
  },
  'sm10-80': {
    Caturday: caturday(3),
    // Perplexing Eyes: as Espurr's (Burning Shadows), with 70.
    'Perplexing Eyes': {
      run(ctx) {
        ctx.hit(70);
        if (ctx.opp.active !== ctx.defender) return;
        if (!ctx.defenderDef.weakness) return ctx.log(`Perplexing Eyes: ${ctx.defenderDef.name} has no Weakness.`);
        ctx.affectDefender((e) => {
          e.weakness = 'psychic';
          e.weaknessUntil = ctx.turn + 2;
          ctx.log(`${ctx.defenderDef.name}'s Weakness is now Psychic until the end of your next turn.`, ctx.opp.id);
        });
      },
    },
  },
  // Blacephalon – Blazer: a face-down Prize card turned face up for good; 50 more if it's a Fire Energy card. Fireball Circus: any
  // Fire Energy cards discarded from the hand, 50 for each.
  'sm10-32': {
    Blazer: {
      run(ctx) {
        const card = ctx.me.prizes.find((c) => !ctx.me.faceUpPrizes?.includes(c.uid));
        if (!card) return void ctx.hit(10);
        (ctx.me.faceUpPrizes ??= []).push(card.uid);
        const fire = isBasicEnergy(lookupCard(ctx.state.cards, card.defId)) && energyCardOf(ctx.state.cards, card, 'fire');
        ctx.log(`Blazer: turned ${lookupCard(ctx.state.cards, card.defId).name} face up.`);
        ctx.hit(fire ? 60 : 10);
      },
    },
    'Fireball Circus': {
      choices(s): ChoiceSpec[] {
        const fire = handFire(s);
        if (!fire.length) return [];
        if (allSame(fire) || fire.length > SUBSETS_UP_TO) return [{ kind: 'amount', options: Array.from({ length: fire.length + 1 }, (_, i) => i), prompt: 'Fireball Circus: discard how many Fire Energy cards from your hand (50 damage each)?' }];
        const subsets = Array.from({ length: 2 ** fire.length }, (_, mask) => mask);
        const label = (mask: number) => fire.filter((_, i) => mask & (1 << i)).map((c) => lookupCard(s.cards, c.defId).name).join(', ') || 'None';
        return [{ kind: 'amount', options: subsets, labels: subsets.map(label), prompt: 'Fireball Circus: discard which Fire Energy cards from your hand (50 damage each)?' }];
      },
      run(ctx) {
        const fire = handFire({ ownHand: ctx.me.hand, cards: ctx.state.cards });
        const n = ctx.choices.amount ?? 0;
        const gone = allSame(fire) || fire.length > SUBSETS_UP_TO ? fire.slice(0, n) : fire.filter((_, i) => n & (1 << i));
        if (gone.length) {
          ctx.me.hand = ctx.me.hand.filter((c) => !gone.includes(c));
          toDiscard(ctx.me, ...gone);
          ctx.log(`Fireball Circus: discarded ${gone.length} Fire Energy card${gone.length === 1 ? '' : 's'} from the hand.`);
        }
        ctx.hit(50 * gone.length);
      },
    },
  },
  // Blastoise-GX – Rocket Splash: any of the Water Energy cards on the player's Pokémon shuffled into the deck, 60 for each.
  // Giant Geyser-GX: any number of basic Water Energy cards from the hand attached as the player likes.
  'sm10-35': {
    'Rocket Splash': {
      choices(s): ChoiceSpec[] {
        const options = waterOn(s.cards, [s.attacker, ...s.ownBench]);
        return options.length ? [{ kind: 'ownEnergyAny', options, prompt: 'Rocket Splash: shuffle any Water Energy from your Pokémon into your deck (60 damage for each card)' }] : [];
      },
      run(ctx) {
        const uids = new Set(ctx.choices.energyUids ?? []);
        const gone: CardInstance[] = [];
        for (const p of inPlay(ctx.me)) {
          const off = energyCards(p).filter((e) => uids.has(e.uid) && energyCardOf(ctx.state.cards, e, 'water'));
          if (!off.length) continue;
          p.energy = p.energy.filter((e) => !off.includes(e));
          gone.push(...off);
        }
        if (gone.length) {
          [ctx.me.deck, ctx.state.rngState] = shuffle([...ctx.me.deck, ...gone], ctx.state.rngState);
          ctx.log(`Rocket Splash: shuffled ${gone.length} Water Energy card${gone.length === 1 ? '' : 's'} into the deck.`);
        }
        ctx.hit(60 * gone.length);
      },
    },
    'Giant Geyser-GX': {
      cpuGX: (s) => (s.ownHand ?? []).filter((c) => isBasicEnergy(lookupCard(s.cards, c.defId)) && energyCardOf(s.cards, c, 'water')).length >= 3,
      run(ctx) {
        const n = ctx.me.hand.filter((c) => isBasicEnergy(lookupCard(ctx.state.cards, c.defId)) && energyCardOf(ctx.state.cards, c, 'water')).length;
        if (n) ctx.pend({ kind: 'attachFromHand', source: 'Giant Geyser-GX', type: 'water', basic: true, count: n, anyTarget: true });
        else ctx.log('Giant Geyser-GX: you have no Water Energy cards in your hand.');
      },
    },
  },
  // Poliwrath – Swirly Rush: 90 more with Poliwag and Poliwhirl on the Bench.
  'sm10-39': {
    'Swirly Rush': {
      run(ctx) {
        const on = (name: string) => ctx.me.bench.some((p) => p && namesMatch(inPlayDef(ctx.state.cards, p).name, name));
        ctx.hit(on('Poliwag') && on('Poliwhirl') ? 180 : 90);
      },
    },
  },
  // Tentacool – Bubble Jutsu: 50 more with Janine played from the hand this turn.
  'sm10-40': { 'Bubble Jutsu': { run: (ctx) => void ctx.hit(playedSupporter(ctx, JANINE) ? 60 : 10) } },
  // Tentacruel – Wicked Tentacles: an Energy card moved between the opponent's Pokémon, then 3 damage counters on the one it went to.
  'sm10-41': {
    'Wicked Tentacles': {
      choices(s, c): ChoiceSpec[] {
        const all = ['active', ...benchedSlots(s.opponentBench)] as Target[];
        const at = (t: Target) => (t === 'active' ? s.defender : s.opponentBench[t])!;
        const from = all.filter((t) => energyCards(at(t)).length);
        if (all.length < 2 || !from.length) return [];
        const src = c.oppTarget === undefined ? null : at(c.oppTarget);
        return [
          { kind: 'opponentPokemon', options: from, prompt: "Wicked Tentacles: choose one of your opponent's Pokémon to move an Energy from" },
          ...(src ? [{ kind: 'pokemonEnergy' as const, options: energyCards(src), prompt: 'Choose the Energy card to move' }, { kind: 'opponentPokemonTo' as const, options: all.filter((t) => t !== c.oppTarget), prompt: "Choose another of your opponent's Pokémon to move it to (3 damage counters on it)" }] : []),
        ];
      },
      run(ctx) {
        const at = (t: Target | undefined) => (t === undefined ? null : t === 'active' ? ctx.opp.active : ctx.opp.bench[t]) ?? null;
        const from = at(ctx.choices.oppTarget);
        const to = at(ctx.choices.oppTo);
        const card = from?.energy.find((e) => e.uid === ctx.choices.oppEnergyUid && !e.provides);
        if (!from || !to || !card || from === to || !ctx.canAffect(ctx.opp, from) || !energyCanMove(ctx, from)) return ctx.log('Wicked Tentacles did nothing.');
        from.energy = from.energy.filter((e) => e !== card);
        to.energy.push(card);
        ctx.log(`Moved ${lookupCard(ctx.state.cards, card.defId).name} from ${pokemonName(ctx.state, from)} to ${pokemonName(ctx.state, to)}.`, ctx.opp.id);
        putCounters(ctx, ctx.opp, to, 3);
      },
    },
  },
  // Slowbro – Three Strikes: 3 coins, 100 for each heads; all tails, the player loses the game.
  'sm10-43': {
    'Three Strikes': {
      run(ctx) {
        const heads = ctx.flips(3);
        if (heads) return void ctx.hit(100 * heads);
        ctx.log('Three Strikes: all tails. You lose this game.');
        ctx.state.winner = ctx.opp.id;
      },
    },
  },
  // Dewgong – Dual Blizzard: 2 Energy (an amount) discarded; 60 to 2 of the opponent's Pokémon (as Team Aqua's Walrein's).
  'sm10-45': { 'Dual Blizzard': { ...template('snipeMany', 0, 'Dual Blizzard', 2, 60), discard: { count: 2, amount: true } } },
  // Seaking – Enhanced Horn: 2 coins (6 with a Pokémon Tool attached), 30 for each heads.
  'sm10-49': { 'Enhanced Horn': { run: (ctx) => void ctx.hit(30 * ctx.flips(toolsOf(ctx.state.cards, ctx.attacker).length ? 6 : 2)) } },
  // Frogadier – Afterimage Strike: as Accelgor's, with 20.
  'sm10-52': {
    'Afterimage Strike': {
      run(ctx) {
        ctx.hit(20);
        (ctx.attacker.effects ??= {}).afterimage = ctx.turn + 1;
        ctx.log(`During your opponent's next turn, a coin is flipped for any damage done to ${ctx.attackerDef.name} by attacks: heads, it's prevented.`);
      },
    },
  },
  // Pyukumuku – Surprise Fist: Rock-Paper-Scissors; 60 more if the player wins (rps's `surpriseFist`).
  'sm10-53': {
    'Surprise Fist': {
      run(ctx) {
        ctx.pend({ kind: 'rps', source: 'Surprise Fist', surpriseFist: { base: 60, more: 60 } });
      },
    },
  },
  // Raichu – Never Give Up: only with at least 3 more Prize cards left than the opponent; every basic Lightning Energy card from
  // the discard pile attached to the player's Pokémon as they like.
  'sm10-55': {
    'Never Give Up': {
      blocked: (s) => (s.ownPrizes !== undefined && s.opponentPrizes !== undefined && s.ownPrizes - s.opponentPrizes >= 3 ? null : 'You can use Never Give Up only if you have at least 3 more Prize cards remaining than your opponent'),
      run(ctx) {
        const n = ctx.me.discard.filter((c) => isBasicEnergy(lookupCard(ctx.state.cards, c.defId)) && energyCardOf(ctx.state.cards, c, 'lightning')).length;
        if (n) ctx.pend({ kind: 'attachFromDiscard', source: 'Never Give Up', count: n, type: 'lightning' });
        else ctx.log('Never Give Up: no Lightning Energy cards in your discard pile.');
      },
    },
  },
  // Stunfisk – Electric Trap: 30 for each of the player's Pokémon with damage counters.
  'sm10-56': { 'Electric Trap': { run: (ctx) => void ctx.hit(30 * inPlay(ctx.me).filter((p) => p.damage > 0).length) } },
  // Dedenne-GX – Tingly Return-GX: Paralyzed; then it and all its cards go back into the hand.
  'sm10-57': {
    'Tingly Return-GX': {
      run(ctx) {
        ctx.hit(50);
        ctx.inflict('paralyzed');
        ctx.after(() => returnSelf(ctx));
      },
    },
  },
  // Zeraora – Discharge: every Lightning Energy discarded from it, 50 for each card.
  'sm10-60': {
    Discharge: {
      run(ctx) {
        const gone = energyCards(ctx.attacker).filter((e) => energyCardOf(ctx.state.cards, e, 'lightning'));
        ctx.attacker.energy = ctx.attacker.energy.filter((e) => !gone.includes(e));
        toDiscard(ctx.me, ...gone);
        if (gone.length) ctx.log(`Discharge: discarded ${gone.length} Lightning Energy card${gone.length === 1 ? '' : 's'}.`);
        ctx.hit(50 * gone.length);
      },
    },
  },
  // Muk & Alolan Muk-GX – Poison Absorption: 100 healed from it if the opponent's Active Pokémon is Poisoned. Nasty Goo Mix-GX:
  // Paralyzed and Poisoned; with 4 extra Energy, 15 damage counters between turns instead of 1.
  'sm10-61': {
    'Poison Absorption': {
      run(ctx) {
        ctx.hit(120);
        if (ctx.opp.active === ctx.defender && ctx.defender.poison) ctx.heal(100);
      },
    },
    'Nasty Goo Mix-GX': {
      cpuGX: withExtra([], ['colorless', 'colorless', 'colorless', 'colorless']),
      run(ctx) {
        ctx.inflict('paralyzed');
        ctx.inflict('poisoned');
        if (!hasExtraEnergy(ctx.attacker, [], ['colorless', 'colorless', 'colorless', 'colorless'], ctx.state.cards) || !ctx.defender.poison) return;
        ctx.affectDefender(() => {
          ctx.defender.poison = Math.max(ctx.defender.poison ?? 0, 150);
          ctx.log(`${ctx.defenderDef.name} takes 15 damage counters from Poison between turns.`, ctx.opp.id);
        });
      },
    },
  },
  // Arbok – Heavy Choke: 120 more if this Arbok used Wrap on the player's last turn.
  'sm10-63': { 'Heavy Choke': { run: (ctx) => void ctx.hit(usedLastTurn(ctx, 'Wrap', 'Arbok') ? 170 : 50) } },
  // Haunter – Sinister Fog: as Gengar's (Phantom Forces).
  'sm10-69': { 'Sinister Fog': same(() => XY8['xy8-60']?.['Sinister Fog']) },
  // Hypno – Stir the Brain: 10 more for each card in the opponent's hand.
  'sm10-72': { 'Stir the Brain': { run: (ctx) => void ctx.hit(30 + 10 * ctx.opp.hand.length) } },
  // Misdreavus – Ominous Eyes: as Night Attack.
  'sm10-77': { 'Ominous Eyes': same(() => EX3['ex3-43']?.['Night Attack']) },
  // Marshadow – Red Knuckles: 60 more against an Ultra Beast.
  'sm10-81': { 'Red Knuckles': { run: (ctx) => void ctx.hit(isUltraBeast(ctx.defenderDef) ? 70 : 10) } },
  // Marshadow & Machamp-GX – Acme of Heroism-GX: with 1 extra Energy, not Knocked Out by the opponent's attacks' damage during
  // their next turn; 10 HP left instead (as Endure).
  'sm10-82': {
    'Acme of Heroism-GX': {
      run(ctx) {
        ctx.hit(200);
        if (!hasExtraEnergy(ctx.attacker, ['fighting', 'fighting', 'colorless'], ['colorless'], ctx.state.cards)) return;
        (ctx.attacker.effects ??= {}).endure = ctx.turn + 1;
        ctx.log(`If ${ctx.attackerDef.name} would be Knocked Out by damage from an attack during your opponent's next turn, it has 10 HP left instead.`);
      },
    },
  },
  // Dugtrio – Home Ground: 60 more with a Stadium of the player's in play.
  'sm10-86': { 'Home Ground': { run: (ctx) => void ctx.hit(stadiumInPlay(ctx.state)?.owner === ctx.me.id ? 90 : 30) } },
  // Golem – Heavy Slam: 20 less for each Colorless in the opponent's Active Pokémon's Retreat Cost.
  'sm10-89': { 'Heavy Slam': { run: (ctx) => void ctx.hit(Math.max(0, 180 - 20 * retreatCost(ctx.defender, ctx.state.cards, [ctx.opp, ctx.me], activeStadium(ctx.state)?.card))) } },
  // Cubone – Focus Energy: Beat's base damage is 80 during the player's next turn (Feather Dance's `boostedAttack`).
  'sm10-90': {
    'Focus Energy': {
      run(ctx) {
        (ctx.attacker.effects ??= {}).boostedAttack = { attack: 'Beat', turn: ctx.turn + 2 };
        ctx.log(`${ctx.attackerDef.name}'s Beat does 80 base damage next turn.`);
      },
    },
    Beat: { run: (ctx) => void ctx.hit(ctx.attacker.effects?.boostedAttack?.attack === 'Beat' && ctx.attacker.effects.boostedAttack.turn === ctx.turn ? 80 : 20) },
  },
  // Rhydon – Dirty Work: the top card of the opponent's deck discarded; 5 with Giovanni's Exile played from the hand this turn.
  'sm10-94': {
    'Dirty Work': {
      run(ctx) {
        const top = ctx.opp.deck.splice(0, playedSupporter(ctx, GIOVANNIS_EXILE) ? 5 : 1);
        toDiscard(ctx.opp, ...top);
        ctx.log(`Dirty Work: discarded ${top.length} card${top.length === 1 ? '' : 's'} from the top of the deck.`, ctx.opp.id);
      },
    },
  },
  // Rhyperior – Hefty Cannon: a Basic Defending Pokémon can't attack during the opponent's next turn (as Terrify).
  'sm10-95': {
    'Hefty Cannon': {
      run(ctx) {
        ctx.hit(90);
        if (!isBasicInPlay(ctx.defenderDef)) return;
        ctx.affectDefender((e) => {
          e.noAttack = ctx.turn + 1;
          ctx.log(`${ctx.defenderDef.name} can't attack next turn.`, ctx.opp.id);
        });
      },
    },
  },
  // Gligar – Shinobi Strike: 90 more with Janine played from the hand this turn.
  'sm10-98': { 'Shinobi Strike': { run: (ctx) => void ctx.hit(playedSupporter(ctx, JANINE) ? 120 : 30) } },
  // Hitmontop – Finishing Combo: only if the player's Hitmonlee used Special Combo on their last turn; 60 to each of the opponent's Pokémon.
  'sm10-101': {
    'Finishing Combo': {
      ...template('spreadAll', 0, 'Finishing Combo', 60),
      blocked: (s) => {
        const last = s.ownLastAttack;
        return last && last.turn === s.turn - 2 && last.attack.name === 'Special Combo' && namesMatch(lookupCard(s.cards, last.source).name, 'Hitmonlee') ? null : 'You can use Finishing Combo only if your Hitmonlee used Special Combo during your last turn';
      },
    },
  },
  // Crabrawler – Knuckle Blast: 60 more with more Prize cards left than the opponent.
  'sm10-104': { 'Knuckle Blast': { run: (ctx) => void ctx.hit(ctx.me.prizes.length > ctx.opp.prizes.length ? 90 : 30) } },
  // Crabominable – Fight Alone: as Lucario's (Fates Collide), 50 more for each Pokémon fewer.
  'sm10-105': { 'Fight Alone': { run: (ctx) => void ctx.hit(30 + 50 * Math.max(0, inPlay(ctx.opp).length - inPlay(ctx.me).length)) } },
  // Greninja & Zoroark-GX – Dark Union-GX: 2 Darkness Pokémon-GX or -EX from the discard pile onto the Bench; with 1 extra Energy,
  // 2 Energy cards from the discard pile attached to each.
  'sm10-107': {
    'Dark Union-GX': {
      cpuGX: (s) => s.ownDiscard.filter((c) => darkGXorEX(s.cards, c)).length >= 2 && benchRoom({ bench: s.ownBench, benchLimit: s.ownBenchLimit }, s.cards, s.stadium) >= 2,
      run(ctx) {
        const room = Math.min(2, benchRoom(ctx.me, ctx.state.cards, activeStadium(ctx.state)?.card));
        const found = ctx.me.discard.filter((c) => darkGXorEX(ctx.state.cards, c));
        if (!room || !found.length) return ctx.log('Dark Union-GX did nothing.');
        const energy = hasExtraEnergy(ctx.attacker, ['darkness', 'colorless'], ['colorless'], ctx.state.cards) ? 2 : 0;
        ctx.pend({ kind: 'discardToBench', source: 'Dark Union-GX', filter: 'gxOrEX', type: 'darkness', count: room, ...(energy && { eachEnergy: energy }) });
      },
    },
  },
  // Honchkrow-GX – Feather Storm: 30 to 2 of the opponent's Benched Pokémon-GX and Pokémon-EX. Unfair-GX: 2 cards discarded from
  // the opponent's shown hand.
  'sm10-109': {
    'Feather Storm': {
      choices(s): ChoiceSpec[] {
        const options = benchedGXorEX(s);
        return options.length ? [{ kind: 'opponentBenchMany', count: 2, options, prompt: "Feather Storm: choose 2 of your opponent's Benched Pokémon-GX or Pokémon-EX to do 30 damage to" }] : [];
      },
      run(ctx) {
        ctx.hit(90);
        for (const slot of new Set(ctx.choices.benchSlots ?? [])) if (ctx.opp.bench[slot] && gxOrEX(ctx.state.cards, ctx.opp.bench[slot]!)) ctx.damageBenched(ctx.opp, slot, 30);
      },
    },
    'Unfair-GX': {
      cpuGX: (s) => (s.opponentHandCount ?? 0) >= 4,
      run(ctx) {
        if (ctx.handGuarded()) return;
        if (!ctx.opp.hand.length) return ctx.log("Your opponent's hand is empty.");
        ctx.pend({ kind: 'oppHandTrainer', source: 'Unfair-GX', any: true, count: Math.min(2, ctx.opp.hand.length), exact: true, place: 'discard' });
      },
    },
  },
  // Sandile – Grandiose Fangs: if its damage Knocks Out the opponent's Pokémon, its attacks do 120 more to the opponent's Active
  // Pokémon during the player's next turn.
  'sm10-114': {
    'Grandiose Fangs': {
      run(ctx) {
        const defender = ctx.defender;
        ctx.hit(30);
        if (defender.damage < inPlayDef(ctx.state.cards, defender).hp) return;
        (ctx.attacker.effects ??= {}).nextTurnMore = { turn: ctx.turn + 2, amount: 120 };
        ctx.log(`${ctx.attackerDef.name}'s attacks do 120 more damage to your opponent's Active Pokémon next turn.`);
      },
    },
  },
  // Krookodile – Chomp Chomp Panic: as Shadowy Knot.
  'sm10-116': { 'Chomp Chomp Panic': same(() => SM3['sm3-49']?.['Shadowy Knot']) },
  // Greninja – Bring Down: as Gardevoir LV.X's.
  'sm10-117': { 'Bring Down': same(() => DP3['dp3-131']?.['Bring Down']) },
  // Malamar – Hypnotic Reign: the opponent's hand shown; a Pokémon in it may be discarded and one of its non-GX attacks used (skillHack).
  'sm10-119': {
    'Hypnotic Reign': {
      run(ctx) {
        if (ctx.handGuarded()) return;
        if (!ctx.opp.hand.length) return ctx.log("Your opponent's hand is empty.");
        ctx.pend({ kind: 'skillHack', source: 'Hypnotic Reign', discardIt: true, nonGX: true });
      },
    },
  },
  // Lucario & Melmetal-GX – Full Metal Wall-GX: the player's Metal Pokémon take 30 less from the opponent's attacks for the rest of
  // the game; with 1 extra Energy, every Energy card on the opponent's Active Pokémon discarded.
  'sm10-120': {
    'Full Metal Wall-GX': {
      cpuGX: (s) => hasExtraEnergy(s.attacker, ['colorless'], ['colorless'], s.cards) && energyPool(s.defender, s.cards).length >= 3,
      run(ctx) {
        ctx.me.fullMetalWall = 30;
        ctx.log('For the rest of this game, your Metal Pokémon take 30 less damage from your opponent\'s attacks.');
        if (!hasExtraEnergy(ctx.attacker, ['colorless'], ['colorless'], ctx.state.cards)) return;
        const defender = ctx.opp.active;
        if (defender) for (const e of energyCards(defender)) ctx.discardDefenderEnergy(e.uid);
      },
    },
  },
  // Aggron – Extra-Tight Press: as Shell Trap, with 8 damage counters.
  'sm10-125': {
    'Extra-Tight Press': {
      run(ctx) {
        ctx.hit(80);
        const e = (ctx.attacker.effects ??= {});
        e.spikeArmor = ctx.turn + 1;
        e.spikeArmorCounters = 8;
        ctx.log(`If ${ctx.attackerDef.name} is damaged by an attack during your opponent's next turn, 8 damage counters go on the Attacking Pokémon.`);
      },
    },
  },
  // Lucario – Rush Up: 70 more with a Pokémon Tool attached to it from the hand this turn.
  'sm10-126': { 'Rush Up': { run: (ctx) => void ctx.hit(ctx.attacker.toolFromHandTurn === ctx.turn && toolsOf(ctx.state.cards, ctx.attacker).length ? 130 : 60) } },
  // Gardevoir & Sylveon-GX – Fairy Song: up to 2 basic Fairy Energy cards from the deck to the Benched Pokémon. Kaleidostorm: any
  // Energy moved between the player's Pokémon. Magical Miracle-GX: with 3 extra Fairy Energy, the opponent shuffles their hand into their deck.
  'sm10-130': {
    'Fairy Song': {
      run(ctx) {
        if (!ctx.me.deck.length || !benchedSlots(ctx.me.bench).length) return ctx.log('Fairy Song did nothing.');
        ctx.pend({ kind: 'pickFromDeck', source: 'Fairy Song', filter: 'energyType', type: 'fairy', count: 2, optional: true, attach: true, attachOnly: { bench: true } });
      },
    },
    Kaleidostorm: same(() => ATTACK_TEMPLATES.energyAnyWay?.make(150, [], 'Kaleidostorm')),
    'Magical Miracle-GX': {
      cpuGX: (s) => hasExtraEnergy(s.attacker, ['fairy', 'fairy', 'fairy'], ['fairy', 'fairy', 'fairy'], s.cards) && (s.opponentHandCount ?? 0) >= 5,
      run(ctx) {
        ctx.hit(200);
        if (!hasExtraEnergy(ctx.attacker, ['fairy', 'fairy', 'fairy'], ['fairy', 'fairy', 'fairy'], ctx.state.cards) || ctx.handGuarded()) return;
        const n = ctx.opp.hand.length;
        [ctx.opp.deck, ctx.state.rngState] = shuffle([...ctx.opp.deck, ...ctx.opp.hand.splice(0)], ctx.state.rngState);
        ctx.log(`Magical Miracle-GX: shuffled ${n} card${n === 1 ? '' : 's'} from the hand into the deck.`, ctx.opp.id);
      },
    },
  },
  // Clefable – Moon-Watching Dance: 30 more for each of the player's Pokémon with Fairy Energy attached.
  'sm10-133': { 'Moon-Watching Dance': { run: (ctx) => void ctx.hit(10 + 30 * inPlay(ctx.me).filter((p) => energyPool(p, ctx.state.cards).some((e) => counts(e, 'fairy'))).length) } },
  // Wigglytuff – Orb Polish: 3 Energy cards from the discard pile into the hand.
  'sm10-135': { 'Orb Polish': { run: (ctx) => void (ctx.me.discard.some((c) => lookupCard(ctx.state.cards, c.defId).kind === 'energy') ? ctx.pend({ kind: 'discardToHand', source: 'Orb Polish', count: 3, filter: 'energy', exact: true }) : ctx.log('Orb Polish: no Energy cards in your discard pile.')) } },
  // Togetic – Energy Present: an Energy card from the hand to one of the player's Benched Pokémon.
  'sm10-137': {
    'Energy Present': {
      run(ctx) {
        if (!benchedSlots(ctx.me.bench).length || !ctx.me.hand.some((c) => lookupCard(ctx.state.cards, c.defId).kind === 'energy')) return ctx.log('Energy Present did nothing.');
        ctx.pend({ kind: 'attachFromHand', source: 'Energy Present', count: 1, anyTarget: true, benchOnly: true });
      },
    },
  },
  // Aromatisse – Pungent Aroma: 2 coins; for each heads, a card from the opponent's shown hand shuffled into their deck. Miraculous
  // Cologne: as Miracle Powder.
  'sm10-142': {
    'Pungent Aroma': {
      run(ctx) {
        const heads = ctx.flips(2);
        if (!heads) return ctx.log('Pungent Aroma did nothing.');
        if (ctx.handGuarded()) return;
        if (!ctx.opp.hand.length) return ctx.log("Your opponent's hand is empty.");
        ctx.pend({ kind: 'oppHandTrainer', source: 'Pungent Aroma', any: true, count: Math.min(heads, ctx.opp.hand.length), exact: true });
      },
    },
    'Miraculous Cologne': same(() => BW8['bw8-13']?.['Miracle Powder']),
  },
  // Raticate – Escaping Incisors: against an Evolution Pokémon, it switches with one of the player's Benched Pokémon.
  'sm10-144': {
    'Escaping Incisors': {
      choices: (s): ChoiceSpec[] => (isEvolved(s.cards, s.defender) && benchedSlots(s.ownBench).length ? [{ kind: 'ownBench', options: benchedSlots(s.ownBench), prompt: 'Escaping Incisors: switch Raticate with which of your Benched Pokémon?' }] : []),
      run(ctx) {
        const evolved = isEvolved(ctx.state.cards, ctx.defender);
        ctx.hit(70);
        const slot = ctx.choices.ownBenchSlot;
        if (evolved && slot !== undefined) ctx.after(() => void (ctx.me.bench[slot] && ctx.switchOwn(slot)));
      },
    },
  },
  // Fearow – Drill Run Double: heads, 2 Energy (an amount) discarded from the opponent's Active Pokémon.
  'sm10-146': {
    'Drill Run Double': {
      run(ctx) {
        ctx.hit(70);
        if (!ctx.flip()) return;
        const defender = ctx.opp.active;
        if (!defender || !energyCards(defender).length || !reachesDefender(ctx)) return;
        let left = 2;
        for (const e of [...energyCards(defender)].sort((a, b) => energyPool({ ...defender, energy: [b] }, ctx.state.cards).length - energyPool({ ...defender, energy: [a] }, ctx.state.cards).length)) {
          if (left <= 0) break;
          left -= energyPool({ ...defender, energy: [e] }, ctx.state.cards).length || 1;
          ctx.discardDefenderEnergy(e.uid);
        }
      },
    },
  },
  // Persian-GX – Vengeance: 20 more for each Pokémon in the discard pile, at most 180 more.
  'sm10-149': { Vengeance: { run: (ctx) => void ctx.hit(10 + Math.min(180, 20 * ctx.me.discard.filter((c) => isPokemonCard(lookupCard(ctx.state.cards, c.defId))).length)) } },
  // Lickilicky – Eat Up: before the damage, every Pokémon Tool on the opponent's Active Pokémon discarded; if any was, all its damage healed.
  'sm10-153': {
    'Eat Up': {
      run(ctx) {
        const defender = ctx.opp.active;
        if (defender && (defender.attached ?? []).some((a) => a.tool) && reachesDefender(ctx) && eatTools(ctx)) ctx.heal('all');
        ctx.hit(40);
      },
    },
  },
  // Porygon – Digicharge: 3 coins, an Energy card from the deck for each heads, shown.
  'sm10-154': {
    Digicharge: {
      run(ctx) {
        const heads = ctx.flips(3);
        if (heads && ctx.me.deck.length) ctx.pend({ kind: 'pickFromDeck', source: 'Digicharge', filter: 'energy', count: heads, reveal: true, optional: true });
      },
    },
  },
  // Porygon-Z – Tantrum: as Granbull's (Phantom Forces): it's Confused.
  'sm10-157': { Tantrum: same(() => XY8['xy8-99']?.Tantrum) },
  // Snorlax – Big Counter: 120 more against a TAG TEAM.
  'sm10-158': { 'Big Counter': { run: (ctx) => void ctx.hit(ctx.defenderDef.tagTeam ? 180 : 60) } },
  // Purugly – Stray Cat Dash: a random card from the opponent's hand discarded; 2 if it evolved from Glameow this turn.
  'sm10-160': {
    'Stray Cat Dash': {
      run(ctx) {
        ctx.hit(30);
        const under = ctx.attacker.evolvedFrom.at(-1);
        const n = ctx.attacker.playedTurn === ctx.turn && !!under && namesMatch(lookupCard(ctx.state.cards, under.defId).name, 'Glameow') ? 2 : 1;
        for (let i = 0; i < n; i++) discardAtRandom(ctx);
      },
    },
  },
  // Chatot – Mimic: as Chatot's (Majestic Dawn).
  'sm10-162': { Mimic: template('mime', 0, 'Mimic') },
  // Celesteela-GX – Discovery-GX: the Prize cards into the hand, as many from the top of the deck as new face-down Prize cards.
  'sm10-163': {
    'Discovery-GX': {
      cpuGX: () => false,
      run(ctx) {
        const n = ctx.me.prizes.length;
        if (ctx.me.deck.length < n) return ctx.log('Discovery-GX did nothing: there are too few cards in your deck.');
        const old = ctx.me.prizes.splice(0);
        ctx.me.hand.push(...old);
        ctx.me.prizes = ctx.me.deck.splice(0, n);
        ctx.me.faceUpPrizes = ctx.me.faceUpPrizes?.filter((uid) => !old.some((c) => c.uid === uid));
        ctx.log(`Discovery-GX: put ${n} Prize card${n === 1 ? '' : 's'} into the hand and ${n} card${n === 1 ? '' : 's'} from the top of the deck face down as Prize cards.`);
      },
    },
  },
};

/** A Darkness Pokémon-GX or Pokémon-EX card (Dark Union-GX). */
function darkGXorEX(cards: CardLibrary, c: CardInstance) {
  const d = lookupCard(cards, c.defId);
  return d.kind === 'pokemon' && !d.trainerText && d.stage !== 'levelUp' && d.stage !== 'break' && (!!d.pokemonGX || !!d.pokemonEX) && hasType(d, 'darkness');
}

/** Every Pokémon Tool on the opponent's Active Pokémon discarded (Eat Up); whether any was. */
function eatTools(ctx: AttackContext): boolean {
  const defender = ctx.opp.active!;
  const tools = heldTools(ctx.state.cards, defender);
  if (!tools.length) return false;
  for (const t of tools) discardTool(ctx.state, ctx.opp, defender, t.tool.card.uid);
  ctx.log(`Eat Up: discarded ${tools.map((t) => t.name).join(', ')} from ${pokemonName(ctx.state, defender)}.`, ctx.opp.id);
  return true;
}
