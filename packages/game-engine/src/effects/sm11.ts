// Unified Minds (sm11) attack effects, by card id and attack name: the ones the shared wordings (ex-templates.ts, read through
// smWording) and the word-for-word reprints (bw-reprints.ts) don't play. Cards that reprint an SM Black Star Promo word for
// word are keyed on the promo, their first print (Tapu Fini SM203); the full arts and secret rares play as sm11's own cards
// (bw-reprints.ts). The Z-crystals' GX attacks are in sm11-trainers.ts.
// From older cards: Time Spiral is Team Magma vs Team Aqua's without the coin (devolve, the card shuffled into the deck), Fury
// Cutter is the Sun & Moon one with 40/80/150, Smoke Bomb and Sand Attack are Smokescreen, Victory Sign is Triple Energy with 2
// cards (a different type each), First Impression and Tandem Shock are Surprise Strike ("came in from the Bench this turn",
// `becameActiveTurn`), Overspark is Togedemaru's Discharge (every Energy card providing Lightning), Neon Trickery is Aqua
// Trick's move (ex7's moveDefenderEnergy) with the "may", Sticky Web is Sticky Shot (`graffiti`, `heavier`) with 80, Future
// Sight is Prophecy (arrangeEither), Rest Well's 100 is Crystal Laser's `nextTurnMore`, Mysterious Noise's shuffle is Deck and
// Cover's (shuffleSelf) with the Item lock, Cross Division-GX is placeCounters (countersAnyWay), Star Shield-GX is Barrier
// (`preventAll`), Gigaton Shake is Iron Rule-GX on its own player (`noAttacksUntil`, through its next turn), Ditch and Splash is
// Fireball Circus's hand pick with Supporter cards, Electro Rain is Devilish Hands-GX's picks (the Active Pokémon's share, then
// the Benched ones, each Pokémon's damage one hit).
// The TAG TEAM GX attacks' bonuses go through tagBonus (sm9.ts: hasExtraEnergy with the cost as it is).
// New rules in the engine, each small: Super Growth (evolveMany's `thenStage2`, a Stage 2 from the deck onto a Pokémon now Stage
// 1 through evolveFromDeck), Spirit Burner (discardToBench's `uids`: only the cards it discarded), Tag Purge (PokemonEffects'
// `tagTeamDamageProof`, attacks.ts as Paranormal), Clear Vision-GX (PlayerState's `noGXAttacks`, refused as a turned GX marker
// is, in attackSituation and the attack context; an attack's effect on the player, ATTACK_PLAYER_EFFECTS, so Channeler removes it).
// From the text (to confirm with the user): Super Growth evolves under the usual limits (not a Pokémon put into play or evolved
// this turn: the official rule, as Pupate's), its second card onto the Pokémon it just evolved (the text says so), the cards
// the player's pick; Tropical Hour-GX shuffles every Energy card attached to the opponent's Pokémon into their deck (those
// attached as Energy too), Pokémon its effects can't reach (bench protections, Brock's Protection) keeping theirs; Spirit
// Burner puts Fire Pokémon of any Stage onto the Bench (as Archie's Ace in the Hole and Dark Union-GX: the text names no
// Stage), only those it discarded, one at a time, up to the room on the Bench; Flare Raid's "an Energy" is an amount (Double
// Colorless Energy pays it); Ditch and Splash counts Supporter cards discarded; Spiteful Sigh's counters may Knock it Out
// (up to 7, the player's pick); Swarming Bites counts the player's Basculin in play, the attacker too; Electro Rain discards
// Energy cards providing Lightning (Rainbow Energy too), each card's Energy counted, its hits not affected by Weakness or
// Resistance on the Active Pokémon either; Nature Wave's "can be used for [C]" is its cost while the opponent has an Ultra Beast
// in play (`costNow`); Nature Dive's "discard 2 Energy" is an amount, only with its 100 more; Trap Bolt compares HP left before
// the damage; Spirit Smash's damage is the discarded Pokémon card's printed HP, with Weakness and Resistance; Clear Vision-GX
// lasts the rest of the game unless an effect removing attacks' effects on the player (Channeler) takes it off, and the board
// doesn't show it (the server refuses the attack); Tag Purge covers TAG TEAM Pokémon's damage only (their effects still happen);
// Lucky Find's and Trash Slash's Item cards are any Trainer that isn't a Supporter or Stadium (isItemCard: Pokémon Tools too);
// Last Scene needs both players at exactly 1 Prize card; Gigaton Shake stops every one of the player's Pokémon attacking on
// their next turn, those put into play that turn too.
// The CPUs' GX rules (AttackEffect's `cpuGX`; mine, to confirm with the user): Tropical Hour-GX with its extra Energy;
// Miraculous Duo-GX with its extra Energy and 100 or more damage on the player's Pokémon; Cross Division-GX with its extra Energy,
// or when 10 counters would Knock Out one of the opponent's Pokémon; Clear Vision-GX while the opponent has a Pokémon-GX in play;
// Star Shield-GX with 100 or more damage on it. The others do damage: the usual GX rule (gxWorthIt).
//
// Cards sm11-107 to sm11-185 (Terrakion keyed on the promo SM205, which it reprints word for word):
// From older cards: Cleaning Up plays as Minccino's (XY BREAKpoint), Shadow Scratch as Hefty Cannon (Unbroken Bonds Rhyperior,
// the same words and damage), Blindside as the shared "has any damage counters" snipe (`snipeIf`) with 60, Cross Poison as
// Stormfront Drapion's with 50 a heads, Rototiller as Dream of Memories with 4 cards, Shadow Impact as Giratina's (SM151) with 3
// damage counters, Turf Raid as Piercing Prizes, Evil Admonition as Ultra Prism Weavile's count (a printed Ability that works),
// Discerning Spear as Finishing Stinger, Avenging Heart as Settle the Score (PlayerState.prizesTaken), Turn the Tables' shuffle
// as Strong Breeze, Mirror Gem as Extra-Tight Press (Spike Armor's damage counters, 8), Dynamic Swing's drawback as the shared
// `takeMoreNext`, Mach Delivery-GX's discard as Ditch and Draw's (discardFromHand's `upTo` and `drawUntil`), Sage's Riddle's
// guess as Unown ?'s (the `guess` question, a right guess drawing for the guesser), Big Eater-GX as Destructive Sound with
// Supporter cards, Dark Moon-GX's lock as Headache (`noTrainersUntil`), Nocturnal Maneuvers-GX as the shared bench search.
// The TAG TEAM GX attacks' bonuses go through tagBonus (sm9.ts: hasExtraEnergy with the cost as it is).
// New rules, each small: Greedy Crush's Prize card (Beast Game-GX's `prizesMore`, with `gxOrEX`: only for a Pokémon-GX or
// Pokémon-EX, engine.ts' takePrizes); Lazy Howl (`PokemonEffects.lazyHowl`, powers.ts' energyFromHand: an Energy card attached
// from the hand to the Defending Pokémon, still Active, during the opponent's next turn sets `endTurnNow`; ATTACH_ENERGY now
// ends through afterTrainer, which ends the turn when it's set, as a power's or Trainer's attaching already did).
// From the text (to confirm with the user): Turn the Tables reads the attack the opponent's Pokémon used on their last turn
// (PlayerState.attackedWith; a copied GX attack too); Master Strike reads a Karate Belt card attached, working or not; Rototiller
// shuffles exactly 4 cards (all there are with fewer), the player's pick; Cavern Counter needs at least 1 Benched Pokémon (with
// none, "all of your Benched Pokémon" is read as not met); Tag Cheer attaches 1 Energy card (basic or Special) to a TAG TEAM
// Pokémon picked before the attack, nothing without one or without an Energy card in the hand; Black Lance's 60 goes to a
// Benched Pokémon-GX or -EX picked before the attack (none without one); Dark Moon-GX's Knock Out is an effect of the attack on
// the Defending Pokémon (stopped where its effects are); Greedy Crush's Prize card is for any Pokémon-GX or -EX its damage
// Knocks Out; Nocturnal Maneuvers-GX puts down as many Basic Pokémon as the Bench has room for; Mirror Gem's 8 damage counters go
// on the Attacking Pokémon whatever attack damages Sableye (Active or Benched) during the opponent's next turn; Cleaning Up's
// Tool is the player's pick; Shadow Impact's Pokémon (the attacker too) is picked before the attack; Evil Admonition counts the
// opponent's Pokémon with an Ability that works; Big Eater-GX shows the hand (Bodyguard keeps it); GG End-GX discards the picked
// Pokémon and every card in it (no Prize cards: it isn't Knocked Out), the 2 Pokémon picked before the attack, any of the
// opponent's Pokémon the attack can affect; Mach Delivery-GX offers the discard only with 10 or more cards in the hand (any
// number of them; "until you have 9 or fewer" read as the reason to discard), then draws to 10; Energy Arrow counts the Energy
// provided on the Pokémon picked (any of the opponent's), no Weakness or Resistance; Powerful Axe counts basic Energy cards;
// Injection-GX's card is the player's pick from the opponent's discard pile, added face down; Heavy Draw counts the Pokémon
// whose Retreat Cost is now exactly 4 (Buff Padding's reading); Licks Go Crazy discards an Energy card from the Defending
// Pokémon picked before the attack; Tag Impact counts the player's own TAG TEAM Pokémon; Lazy Howl ends the turn for an Energy
// card attached from the hand by any means (an Ability's or a Trainer's too: energyFromHand); Dynamic Swing's drawback is
// damage from attacks (after Weakness and Resistance) through the opponent's next turn; Downburst shuffles every card attached
// to each Active Pokémon (Energy, Tools, not the Evolution cards under it), the opponent's only where the attack's effects
// reach, after the damage; Thunderous Tornado needs a Thundurus (any) on the player's Bench; Alert Headbutt's 30 is against a
// Pokémon-GX or -EX; Sage's Riddle puts a Pokémon from the hand face down (picked before the attack; nothing without one), the
// opponent guesses among the 11 types (either of a dual-type Pokémon's right), and the card stays in the hand.
// The CPUs' GX rules (AttackEffect's `cpuGX`; mine, to confirm with the user): Dark Moon-GX with its extra Darkness Energy (a
// Knock Out), Nocturnal Maneuvers-GX with 3 or more free Bench places, Big Eater-GX against 4 or more cards in the opponent's
// hand, GG End-GX against a Pokémon-GX or -EX in play, Mach Delivery-GX with 3 or fewer cards in the hand, Injection-GX while
// the opponent has 2 or fewer Prize cards left and cards in their discard pile. Gigafall-GX does damage: the usual GX rule.
import type { AttackContext, AttackEffect, AttackSituation, ChoiceSpec } from '../attacks.js';
import { hasType, isGXAttack, isPokemonCard, isPokemonGX, isUltraBeast, lookupCard, namesMatch, typesOf, type CardLibrary, type EnergyType, type PokemonCardDef } from '../cards.js';
import { energyPool, energyProvided, retreatCost, type CardInstance, type InPlayPokemon, type Target } from '../engine.js';
import { shuffle } from '../rng.js';
import { activeStadium, baseUid, benchRoom, cleanCard, inPlayDef, isEvolved, pokemonName, toDiscard, opponentsLastTurn } from '../status.js';
import { isItemCard } from '../trainers.js';
import { template } from './bw2.js';
import { shuffleSelf } from './bw5.js';
import { basicEnergyOn, benchedSlots, discardOwnEnergy, energyCanMove, energyCards, headsUntilTails, inPlay, opponentBenchChoice, opponentTargets, same } from './common.js';
import { devolve } from './ex2.js';
import { trainerEffect } from './index.js';
import { moveDefenderEnergy } from './ex7.js';
import { providing, SM1 } from './sm1.js';
import { SM11_TOOL_ATTACKS } from './sm11-trainers.js';
import { tagBonus } from './sm9.js';
import { pokemonOn, targetsIn } from '../attacks.js';
import { pokemonPower, powerActive } from '../powers.js';
import { shuffleIntoDeck } from './dp1.js';
import { discardAtRandom } from './ex1.js';
import { reachesDefender } from './neo3.js';
import { SM10 } from './sm10.js';
import { XY10 } from './xy10.js';

const W: EnergyType = 'water';
const L: EnergyType = 'lightning';
const P: EnergyType = 'psychic';
const C: EnergyType = 'colorless';

/** "N extra [type] Energy": N symbols of the type. */
const extra = (n: number, type: EnergyType): EnergyType[] => Array<EnergyType>(n).fill(type);

/** A TAG TEAM GX attack's bonus, in the attack and before it. */
const ctxBonus = (ctx: AttackContext, attack: string, more: EnergyType[]) => tagBonus(ctx.state.cards, ctx.attacker, attack, more, activeStadium(ctx.state)?.card);
const sBonus = (s: AttackSituation, attack: string, more: EnergyType[]) => tagBonus(s.cards, s.attacker, attack, more, s.stadium);

/** "If this Pokémon was on the Bench and became your Active Pokémon this turn" (as Surprise Strike, `becameActiveTurn`). */
const cameInThisTurn = (ctx: AttackContext) => ctx.me.turnStartActive !== baseUid(ctx.attacker) || ctx.attacker.becameActiveTurn === ctx.turn;

/** HP left. */
const hpLeft = (cards: CardLibrary, p: InPlayPokemon) => inPlayDef(cards, p).hp - p.damage;

/** Whether the cards are all the same card (no question needed). */
const allSame = (cards: readonly CardInstance[]) => new Set(cards.map((c) => c.defId)).size <= 1;

/** Ditch and Splash: the Supporter cards in the hand; all the subsets offered while there are 5 or fewer and they differ (as Fireball Circus). */
const SUBSETS_UP_TO = 5;
const isSupporter = (cards: CardLibrary, c: CardInstance) => lookupCard(cards, c.defId).kind === 'trainer' && !!trainerEffect(c.defId)?.supporter;
const handSupporters = (s: Pick<AttackSituation, 'ownHand' | 'cards'>) => (s.ownHand ?? []).filter((c) => isSupporter(s.cards, c));

/** Electro Rain: the Energy an Energy card on it provides. */
const amountOf = (cards: CardLibrary, e: CardInstance) => energyProvided(e, cards).amount;

const SM11_A: Record<string, Record<string, AttackEffect>> = {
  // Rowlet & Alolan Exeggutor-GX – Super Growth: a card from the deck that evolves from one of the player's Grass Pokémon onto
  // it; if it's now a Stage 1 Pokémon, a Stage 2 from the deck that evolves from it onto it too. Tropical Hour-GX: with 3 extra
  // Energy, every Energy card on the opponent's Pokémon shuffled into their deck.
  'sm11-1': {
    'Super Growth': {
      run(ctx) {
        const names = [...new Set(inPlay(ctx.me).map((p) => inPlayDef(ctx.state.cards, p)).filter((d) => hasType(d, 'grass')).map((d) => d.name))];
        if (names.length && ctx.me.deck.length) return ctx.pend({ kind: 'evolveMany', source: 'Super Growth', names, done: [], once: true, limits: true, thenStage2: true });
        [ctx.me.deck, ctx.state.rngState] = shuffle(ctx.me.deck, ctx.state.rngState);
        ctx.log('Super Growth: nothing to evolve.');
      },
    },
    'Tropical Hour-GX': {
      cpuGX: (s) => sBonus(s, 'Tropical Hour-GX', extra(3, C)),
      run(ctx) {
        ctx.hit(200);
        if (!ctxBonus(ctx, 'Tropical Hour-GX', extra(3, C))) return;
        const gone: CardInstance[] = [];
        for (const p of inPlay(ctx.opp)) {
          if (!p.energy.length || !ctx.canAffect(ctx.opp, p) || !energyCanMove(ctx, p)) continue;
          gone.push(...p.energy.map(cleanCard));
          p.energy = [];
        }
        [ctx.opp.deck, ctx.state.rngState] = shuffle([...ctx.opp.deck, ...gone], ctx.state.rngState);
        ctx.log(`Tropical Hour-GX: shuffled ${gone.length} Energy card${gone.length === 1 ? '' : 's'} into the deck.`, ctx.opp.id);
      },
    },
  },
  // Celebi – Time Spiral: one of the opponent's Evolved Pokémon devolved, the card shuffled into their deck (no coin, as Team Magma vs Team Aqua's has).
  'sm11-4': {
    'Time Spiral': {
      choices(s): ChoiceSpec[] {
        const options = [s.defender, ...s.opponentBench].flatMap((p, i) => (p && isEvolved(s.cards, p) ? [i === 0 ? ('active' as const) : i - 1] : []));
        return options.length ? [{ kind: 'opponentPokemon', options, prompt: "Choose one of your opponent's Evolved Pokémon to devolve" }] : [];
      },
      run(ctx) {
        const t = ctx.choices.oppTarget;
        const p = t === undefined ? null : t === 'active' ? ctx.opp.active : ctx.opp.bench[t];
        if (!p || !isEvolved(ctx.state.cards, p)) return ctx.log('Your opponent has no Evolved Pokémon.');
        if (!ctx.canAffect(ctx.opp, p)) return;
        const top = devolve(ctx, ctx.opp, p);
        [ctx.opp.deck, ctx.state.rngState] = shuffle([...ctx.opp.deck, top], ctx.state.rngState);
      },
    },
  },
  // Crustle – Fury Cutter: 3 coins, 40, 80 or 150 more for 1, 2 or 3 heads.
  'sm11-11': { 'Fury Cutter': { run: (ctx) => void ctx.hit(50 + [0, 40, 80, 150][ctx.flips(3)]!) } },
  // Magmar, Magmortar – Smoke Bomb: as Smokescreen.
  'sm11-21': { 'Smoke Bomb': template('smokescreen', 10, 'Smoke Bomb') },
  'sm11-22': { 'Smoke Bomb': template('smokescreen', 50, 'Smoke Bomb') },
  // Victini – Victory Sign: up to 2 basic Energy cards of different types from the deck, attached to the player's Pokémon as they like.
  'sm11-26': { 'Victory Sign': { run: (ctx) => void (ctx.me.deck.length && ctx.pend({ kind: 'pickFromDeck', source: 'Victory Sign', filter: 'basicEnergy', distinct: 'type', taken: [], attach: true, optional: true, count: 2 })) } },
  // Chandelure – Spirit Burner: the top 5 cards discarded, 60 more for each Pokémon among them; then any of the Fire Pokémon among them onto the Bench.
  'sm11-30': {
    'Spirit Burner': {
      run(ctx) {
        const gone = ctx.me.deck.splice(0, 5);
        toDiscard(ctx.me, ...gone);
        if (gone.length) ctx.log(`Spirit Burner: discarded ${gone.map((c) => lookupCard(ctx.state.cards, c.defId).name).join(', ')} from the top of the deck.`);
        const pokemon = gone.filter((c) => lookupCard(ctx.state.cards, c.defId).kind === 'pokemon');
        ctx.hit(10 + 60 * pokemon.length);
        const fire = pokemon.filter((c) => ctx.me.discard.includes(c) && hasType(lookupCard(ctx.state.cards, c.defId) as PokemonCardDef, 'fire'));
        if (fire.length) ctx.pend({ kind: 'discardToBench', source: 'Spirit Burner', filter: 'typedPokemon', type: 'fire', count: fire.length, uids: fire.map((c) => c.uid) });
      },
    },
  },
  // Talonflame – Flare Raid: an Energy discarded from it (an amount), and 50 to one of the opponent's Benched Pokémon.
  'sm11-32': {
    'Flare Raid': {
      discard: { count: 1, amount: true },
      choices: (s) => opponentBenchChoice(s, "Choose one of your opponent's Benched Pokémon to do 50 damage to"),
      run(ctx) {
        ctx.hit(100);
        if (ctx.choices.benchSlot !== undefined) ctx.damageBenched(ctx.opp, ctx.choices.benchSlot, 50);
      },
    },
  },
  // Slowpoke & Psyduck-GX – Ditch and Splash: any Supporter cards discarded from the hand, 40 for each. Thrilling Times-GX: a
  // coin, 100 more on heads; with 6 extra Water Energy, 10 coins, 100 more for each heads.
  'sm11-35': {
    'Ditch and Splash': {
      choices(s): ChoiceSpec[] {
        const cards = handSupporters(s);
        if (!cards.length) return [];
        if (allSame(cards) || cards.length > SUBSETS_UP_TO) return [{ kind: 'amount', options: Array.from({ length: cards.length + 1 }, (_, i) => i), prompt: 'Ditch and Splash: discard how many Supporter cards from your hand (40 damage each)?' }];
        const subsets = Array.from({ length: 2 ** cards.length }, (_, mask) => mask);
        const label = (mask: number) => cards.filter((_, i) => mask & (1 << i)).map((c) => lookupCard(s.cards, c.defId).name).join(', ') || 'None';
        return [{ kind: 'amount', options: subsets, labels: subsets.map(label), prompt: 'Ditch and Splash: discard which Supporter cards from your hand (40 damage each)?' }];
      },
      run(ctx) {
        const cards = handSupporters({ ownHand: ctx.me.hand, cards: ctx.state.cards });
        const n = ctx.choices.amount ?? 0;
        const gone = allSame(cards) || cards.length > SUBSETS_UP_TO ? cards.slice(0, n) : cards.filter((_, i) => n & (1 << i));
        if (gone.length) {
          ctx.me.hand = ctx.me.hand.filter((c) => !gone.includes(c));
          toDiscard(ctx.me, ...gone);
          ctx.log(`Ditch and Splash: discarded ${gone.length} Supporter card${gone.length === 1 ? '' : 's'} from the hand.`);
        }
        ctx.hit(40 * gone.length);
      },
    },
    'Thrilling Times-GX': {
      run(ctx) {
        const heads = ctxBonus(ctx, 'Thrilling Times-GX', extra(6, W)) ? ctx.flips(10) : ctx.flip() ? 1 : 0;
        ctx.hit(10 + 100 * heads);
      },
    },
  },
  // Froslass – Spiteful Sigh: up to 7 damage counters on itself, 20 for each.
  'sm11-38': {
    'Spiteful Sigh': {
      choices: (): ChoiceSpec[] => [{ kind: 'amount', options: [7, 6, 5, 4, 3, 2, 1, 0], prompt: 'Spiteful Sigh: put how many damage counters on this Pokémon (20 damage each)?' }],
      run(ctx) {
        const n = Math.max(0, Math.min(7, ctx.choices.amount ?? 0));
        if (n) {
          ctx.attacker.damage += 10 * n;
          ctx.log(`Spiteful Sigh: put ${n} damage counter${n === 1 ? '' : 's'} on ${ctx.attackerDef.name}.`);
        }
        ctx.hit(20 * n);
      },
    },
  },
  // Lumineon – Neon Trickery: the player may move an Energy card from the opponent's Active Pokémon to one of their Benched Pokémon.
  'sm11-40': {
    'Neon Trickery': {
      choices(s, c): ChoiceSpec[] {
        const bench = benchedSlots(s.opponentBench);
        const energy = s.defender.energy.filter((e) => !e.provides);
        if (!bench.length || !energy.length) return [];
        const where: ChoiceSpec = { kind: 'opponentBench', options: [-1, ...bench], optional: true, prompt: "Neon Trickery: you may choose one of your opponent's Benched Pokémon to move an Energy to" };
        if (c.benchSlot === undefined || c.benchSlot < 0) return [where];
        return [where, { kind: 'defenderEnergy', options: energy, prompt: 'Choose an Energy attached to the Defending Pokémon to move' }];
      },
      run(ctx) {
        ctx.hit(50);
        const slot = ctx.choices.benchSlot;
        if (slot !== undefined && slot >= 0 && ctx.opp.active) moveDefenderEnergy(ctx, ctx.choices.defenderEnergyUid, slot);
      },
    },
  },
  // Abomasnow – Quick Freeze: the opponent's Active Pokémon Paralyzed if it has any Water Energy attached (Energy provided).
  'sm11-42': {
    'Quick Freeze': {
      run(ctx) {
        ctx.hit(70);
        if (ctx.opp.active === ctx.defender && providing(ctx.state.cards, ctx.defender, W).length) ctx.inflict('paralyzed');
      },
    },
  },
  // Basculin – Swarming Bites: 20 for each of the player's Basculin in play, to one of the opponent's Benched Pokémon.
  'sm11-43': {
    'Swarming Bites': {
      choices: (s) => opponentBenchChoice(s, "Choose one of your opponent's Benched Pokémon for Swarming Bites"),
      run(ctx) {
        const n = inPlay(ctx.me).filter((p) => namesMatch(inPlayDef(ctx.state.cards, p).name, 'Basculin')).length;
        if (ctx.choices.benchSlot !== undefined) ctx.damageBenched(ctx.opp, ctx.choices.benchSlot, 20 * n);
      },
    },
  },
  // Keldeo-GX – Resolute Blade-GX: 50 for each of the opponent's Benched Pokémon.
  'sm11-47': { 'Resolute Blade-GX': { run: (ctx) => void ctx.hit(50 * benchedSlots(ctx.opp.bench).length) } },
  // Araquanid – Sticky Web: the Defending Pokémon's attacks and Retreat Cost cost 1 Colorless more next turn (as Sticky Shot).
  'sm11-49': {
    'Sticky Web': {
      run(ctx) {
        ctx.hit(80);
        ctx.affectDefender((e) => {
          e.graffiti = ctx.turn + 1;
          e.heavier = ctx.turn + 1;
          ctx.log(`${ctx.defenderDef.name}'s attacks and Retreat Cost cost 1 Colorless Energy more next turn.`, ctx.opp.id);
        });
      },
    },
  },
  // Wimpod – Sand Attack: as Smokescreen.
  'sm11-50': { 'Sand Attack': template('smokescreen', 10, 'Sand Attack') },
  // Golisopod – First Impression: 60 more if it came in from the Bench this turn.
  'sm11-51': { 'First Impression': { run: (ctx) => void ctx.hit(cameInThisTurn(ctx) ? 180 : 120) } },
  // Tapu Fini (SM203) – Nature Wave: it costs 1 Colorless while the opponent has an Ultra Beast in play.
  'smp-SM203': {
    'Nature Wave': {
      costNow: (s) => ([s.defender, ...s.opponentBench].some((p) => p && isUltraBeast(inPlayDef(s.cards, p))) ? [C] : null),
      run: (ctx) => void ctx.hit(100),
    },
  },
  // Raichu & Alolan Raichu-GX – Tandem Shock: 80 more and Paralyzed if it came in from the Bench this turn. Lightning Ride-GX:
  // 100 more with 2 extra Lightning Energy; then it's switched with one of the player's Benched Pokémon.
  'sm11-54': {
    'Tandem Shock': {
      run(ctx) {
        const came = cameInThisTurn(ctx);
        ctx.hit(came ? 160 : 80);
        if (came) ctx.inflict('paralyzed');
      },
    },
    'Lightning Ride-GX': {
      choices(s): ChoiceSpec[] {
        const options = benchedSlots(s.ownBench);
        return options.length ? [{ kind: 'ownBench', options, prompt: 'Lightning Ride-GX: choose one of your Benched Pokémon to switch with' }] : [];
      },
      run(ctx) {
        ctx.hit(ctxBonus(ctx, 'Lightning Ride-GX', extra(2, L)) ? 250 : 150);
        if (ctx.choices.ownBenchSlot !== undefined) ctx.switchOwn(ctx.choices.ownBenchSlot);
      },
    },
  },
  // Pikachu – Meal Time: a card drawn for each heads until tails.
  'sm11-55': { 'Meal Time': { run: (ctx) => ctx.draw(headsUntilTails(ctx)) } },
  // Alolan Raichu – Electro Rain: any Energy cards providing Lightning discarded from it; then 30 for each Energy they provided,
  // each to one of the opponent's Pokémon picked (the same one any number of times), not affected by Weakness or Resistance.
  // The Active Pokémon's share is asked first, then the Benched ones (as Devilish Hands-GX).
  'sm11-57': {
    'Electro Rain': {
      choices(s, c): ChoiceSpec[] {
        const options = providing(s.cards, s.attacker, L);
        if (!options.length) return [];
        const specs: ChoiceSpec[] = [{ kind: 'ownEnergyUpTo', options, prompt: 'Electro Rain: discard any Lightning Energy from this Pokémon (30 damage for each)' }];
        if (c.energyUids === undefined) return specs;
        const n = options.filter((e) => c.energyUids!.includes(e.uid)).reduce((sum, e) => sum + amountOf(s.cards, e), 0);
        const bench = benchedSlots(s.opponentBench);
        if (!n || !bench.length) return specs;
        specs.push({ kind: 'amount', options: Array.from({ length: n + 1 }, (_, i) => n - i), prompt: `Electro Rain: how many of the ${n} times do you choose your opponent's Active Pokémon?` });
        if (c.amount === undefined) return specs;
        const left = n - Math.max(0, Math.min(n, c.amount));
        return left ? [...specs, { kind: 'opponentBenchMany', count: left, options: bench, repeat: true, prompt: `Electro Rain: choose your opponent's Benched Pokémon ${left} time${left === 1 ? '' : 's'}` }] : specs;
      },
      run(ctx) {
        const gone = providing(ctx.state.cards, ctx.attacker, L).filter((e) => ctx.choices.energyUids?.includes(e.uid));
        const n = gone.reduce((sum, e) => sum + amountOf(ctx.state.cards, e), 0);
        if (gone.length) {
          ctx.attacker.energy = ctx.attacker.energy.filter((e) => !gone.includes(e));
          toDiscard(ctx.me, ...gone);
          ctx.log(`Electro Rain: discarded ${gone.length} Energy card${gone.length === 1 ? '' : 's'} from ${ctx.attackerDef.name}.`);
        }
        if (!n) return;
        const bench = benchedSlots(ctx.opp.bench);
        const onActive = bench.length ? Math.max(0, Math.min(n, ctx.choices.amount ?? n)) : n;
        const times = new Map<number, number>();
        for (const slot of (ctx.choices.benchSlots ?? []).slice(0, n - onActive)) if (bench.includes(slot)) times.set(slot, (times.get(slot) ?? 0) + 1);
        if (onActive) ctx.hit(30 * onActive, { weakness: false, resistance: false });
        for (const [slot, k] of times) ctx.damageBenched(ctx.opp, slot, 30 * k);
      },
    },
  },
  // Magnezone – Magnetic Bolt: a Trainer card from the discard pile into the hand.
  'sm11-60': {
    'Magnetic Bolt': {
      choices(s): ChoiceSpec[] {
        const options = s.ownDiscard.filter((c) => lookupCard(s.cards, c.defId).kind === 'trainer');
        return options.length ? [{ kind: 'ownDiscard', min: 1, max: 1, options, prompt: 'Magnetic Bolt: choose a Trainer card from your discard pile to put into your hand' }] : [];
      },
      run(ctx) {
        ctx.hit(120);
        const card = ctx.me.discard.find((c) => ctx.choices.discardUids?.includes(c.uid) && lookupCard(ctx.state.cards, c.defId).kind === 'trainer');
        if (!card) return;
        ctx.me.discard = ctx.me.discard.filter((c) => c !== card);
        ctx.me.hand.push(card);
        ctx.log(`Magnetic Bolt: put ${lookupCard(ctx.state.cards, card.defId).name} into the hand.`);
      },
    },
  },
  // Galvantula – Live Wire: 50 to one of the opponent's Pokémon, with Weakness and Resistance on a Benched one too.
  'sm11-62': {
    'Live Wire': {
      choices: (s) => opponentTargets(s, "Choose one of your opponent's Pokémon to do 50 damage to"),
      run(ctx) {
        const t = ctx.choices.oppTarget ?? 'active';
        if (t === 'active') ctx.hit(50);
        else ctx.damageBenched(ctx.opp, t, 50, { weakness: true });
      },
    },
  },
  // Eelektrik – Overspark: as Togedemaru's Discharge.
  'sm11-65': { Overspark: same(() => SM1['smp-SM09']?.['Discharge']) },
  // Stunfisk – Trap Bolt: 30 more if the opponent's Active Pokémon has more HP left than it, before the damage.
  'sm11-67': { 'Trap Bolt': { run: (ctx) => void ctx.hit(hpLeft(ctx.state.cards, ctx.defender) > hpLeft(ctx.state.cards, ctx.attacker) ? 60 : 30) } },
  // Tapu Koko – Nature Dive: against an Ultra Beast, 100 more and 2 Energy (an amount) discarded from it.
  'sm11-69': {
    'Nature Dive': {
      run(ctx) {
        if (!isUltraBeast(ctx.defenderDef)) return void ctx.hit(100);
        ctx.hit(200);
        discardOwnEnergy(ctx, 2, 'Nature Dive', undefined, true);
      },
    },
  },
  // Xurkitree – Three Mirrors: 90 more while the opponent has exactly 3 Prize cards left.
  'sm11-70': { 'Three Mirrors': { run: (ctx) => void ctx.hit(ctx.opp.prizes.length === 3 ? 120 : 30) } },
  // Mewtwo & Mew-GX – Miraculous Duo-GX: with 1 extra Energy, every damage counter removed from all of the player's Pokémon.
  'sm11-71': {
    'Miraculous Duo-GX': {
      cpuGX: (s) => sBonus(s, 'Miraculous Duo-GX', [C]) && [s.attacker, ...s.ownBench].reduce((n, p) => n + (p?.damage ?? 0), 0) >= 100,
      run(ctx) {
        ctx.hit(200);
        if (!ctxBonus(ctx, 'Miraculous Duo-GX', [C])) return;
        for (const p of inPlay(ctx.me)) p.damage = 0;
        ctx.log('Miraculous Duo-GX: healed all damage from your Pokémon.');
      },
    },
  },
  // Espeon & Deoxys-GX – Psychic Club: 30 more for each of the player's Benched Psychic Pokémon. Cross Division-GX: 10 damage
  // counters on the opponent's Pokémon as the player likes, 20 with 3 extra Energy.
  'sm11-72': {
    'Psychic Club': { run: (ctx) => void ctx.hit(10 + 30 * ctx.me.bench.filter((p) => p && hasType(inPlayDef(ctx.state.cards, p), P)).length) },
    'Cross Division-GX': {
      cpuGX: (s) => sBonus(s, 'Cross Division-GX', extra(3, C)) || [s.defender, ...s.opponentBench].some((p) => !!p && hpLeft(s.cards, p) <= 100),
      run: (ctx) => ctx.pend({ kind: 'placeCounters', source: 'Cross Division-GX', count: ctxBonus(ctx, 'Cross Division-GX', extra(3, C)) ? 20 : 10, active: true }),
    },
  },
  // Exeggutor – Full Clean: the player's hand discarded.
  'sm11-74': {
    'Full Clean': {
      run(ctx) {
        ctx.hit(180);
        const gone = ctx.me.hand.splice(0);
        toDiscard(ctx.me, ...gone);
        if (gone.length) ctx.log(`Full Clean: discarded ${gone.length} card${gone.length === 1 ? '' : 's'} from the hand.`);
      },
    },
  },
  // Alolan Marowak – Spirit Smash: the opponent's top card discarded; a Pokémon card does its HP in damage.
  'sm11-75': {
    'Spirit Smash': {
      run(ctx) {
        const [card] = ctx.opp.deck.splice(0, 1);
        if (!card) return ctx.log("Spirit Smash: your opponent's deck is empty.");
        toDiscard(ctx.opp, card);
        const d = lookupCard(ctx.state.cards, card.defId);
        ctx.log(`Spirit Smash: discarded ${d.name} from the top of the opponent's deck.`, ctx.opp.id);
        if (d.kind === 'pokemon') ctx.hit(d.hp);
      },
    },
  },
  // Latios-GX – Tag Purge: no damage to it from TAG TEAM Pokémon's attacks during the opponent's next turn. Clear Vision-GX:
  // the opponent can't use GX attacks for the rest of the game (PlayerState's `noGXAttacks`).
  'sm11-78': {
    'Tag Purge': {
      run(ctx) {
        ctx.hit(120);
        (ctx.attacker.effects ??= {}).tagTeamDamageProof = ctx.turn + 1;
        ctx.log(`${ctx.attackerDef.name} takes no damage from TAG TEAM Pokémon's attacks during your opponent's next turn.`);
      },
    },
    'Clear Vision-GX': {
      cpuGX: (s) => [s.defender, ...s.opponentBench].some((p) => !!p && isPokemonGX(inPlayDef(s.cards, p))),
      run(ctx) {
        ctx.opp.noGXAttacks = true;
        ctx.log("Clear Vision-GX: your opponent can't use GX attacks for the rest of the game.", ctx.opp.id);
      },
    },
  },
  // Jirachi-GX – Star Search: an Energy card from the deck attached to one of the player's Psychic Pokémon. Star Shield-GX:
  // every effect of attacks, damage too, prevented on it during the opponent's next turn (as Barrier).
  'sm11-79': {
    'Star Search': { run: (ctx) => void (ctx.me.deck.length && ctx.pend({ kind: 'pickFromDeck', source: 'Star Search', filter: 'energy', attach: true, attachOnly: { type: P }, optional: true })) },
    'Star Shield-GX': {
      cpuGX: (s) => s.attacker.damage >= 100,
      run(ctx) {
        ctx.hit(100);
        ctx.protect('preventAll');
      },
    },
  },
  // Munna – Future Sight: as Prophecy.
  'sm11-88': { 'Future Sight': template('arrangeEither', 0, 'Future Sight', 4) },
  // Musharna – Rest Well: both Active Pokémon Asleep; its attacks do 100 more to the opponent's Active Pokémon next turn.
  'sm11-89': {
    'Rest Well': {
      run(ctx) {
        ctx.inflict('asleep');
        ctx.sleepSelf();
        (ctx.attacker.effects ??= {}).nextTurnMore = { amount: 100, turn: ctx.turn + 2 };
        ctx.log(`${ctx.attackerDef.name}'s attacks do 100 more damage next turn.`);
      },
    },
  },
  // Beheeyem – Mysterious Noise: it and its cards shuffled into the deck; the opponent plays no Item cards next turn.
  'sm11-91': {
    'Mysterious Noise': {
      run(ctx) {
        ctx.hit(90);
        ctx.opp.noItemCardsUntil = ctx.turn + 1;
        ctx.log("The opponent can't play Item cards during their next turn.", ctx.opp.id);
        shuffleSelf(ctx);
      },
    },
  },
  // Honedge – Lucky Find: an Item card from the deck, shown, into the hand.
  'sm11-92': { 'Lucky Find': { run: (ctx) => void (ctx.me.deck.length && ctx.pend({ kind: 'pickFromDeck', source: 'Lucky Find', filter: 'item', reveal: true, optional: true })) } },
  // Aegislash – Trash Slash: 10 for each Item card in the discard pile, at most 130.
  'sm11-95': { 'Trash Slash': { run: (ctx) => void ctx.hit(Math.min(130, 10 * ctx.me.discard.filter((c) => isItemCard(ctx.state.cards, c)).length)) } },
  // Poipole – Last Scene: 130 more while each player has exactly 1 Prize card left.
  'sm11-102': { 'Last Scene': { run: (ctx) => void ctx.hit(ctx.me.prizes.length === 1 && ctx.opp.prizes.length === 1 ? 180 : 50) } },
  // Steelix – Gigaton Shake: none of the player's Pokémon can attack during their next turn (as Iron Rule-GX on the player's own).
  'sm11-104': {
    'Gigaton Shake': {
      run(ctx) {
        ctx.hit(220);
        ctx.me.noAttacksUntil = ctx.turn + 2;
        ctx.log("Your Pokémon can't attack during your next turn.");
      },
    },
  },
};

/** A Pokémon-GX or Pokémon-EX. */
const gxOrEX = (cards: CardLibrary, p: InPlayPokemon) => isPokemonGX(inPlayDef(cards, p)) || !!inPlayDef(cards, p).pokemonEX;

/** A card's name. */
const nameOf = (ctx: AttackContext, uid: { defId: string }) => lookupCard(ctx.state.cards, uid.defId).name;

/** The 11 types a Pokémon can be (Sage's Riddle's guess). */
const TYPES: EnergyType[] = ['grass', 'fire', 'water', 'lightning', 'psychic', 'fighting', 'darkness', 'metal', 'fairy', 'dragon', 'colorless'];

/** Takes the opponent's Pokémon out of play, it and every card in it discarded (GG End-GX: not a Knock Out). */
function discardPokemon(ctx: AttackContext, p: InPlayPokemon) {
  const cards = [p.card, ...p.evolvedFrom, ...p.energy.map(cleanCard), ...(p.attached ?? []).map((a) => a.card)];
  if (ctx.opp.active === p) ctx.opp.active = null;
  else ctx.opp.bench = ctx.opp.bench.map((q) => (q === p ? null : q));
  toDiscard(ctx.opp, ...cards);
  ctx.log(`${pokemonName(ctx.state, p)} and all cards attached to it were discarded.`, ctx.opp.id);
}

/** The opponent's Pokémon the attack's effects can reach: the Active one through its protections, a Benched one through canAffect. */
const reaches = (ctx: AttackContext, p: InPlayPokemon) => (p === ctx.opp.active ? reachesDefender(ctx) : ctx.canAffect(ctx.opp, p));

/** Every card attached to a Pokémon (Energy, Tools, a LEGEND's half…), not the Evolution cards under it: shuffled into its owner's deck (Downburst). */
function shuffleAttached(ctx: AttackContext, owner: AttackContext['me'], p: InPlayPokemon) {
  const cards = [...p.energy.map(cleanCard), ...(p.attached ?? []).filter((a) => !a.legendHalf).map((a) => a.card)];
  if (!cards.length) return;
  p.energy = [];
  p.attached = (p.attached ?? []).filter((a) => a.legendHalf);
  [owner.deck, ctx.state.rngState] = shuffle([...owner.deck, ...cards], ctx.state.rngState);
  ctx.log(`Shuffled ${cards.length} card${cards.length === 1 ? '' : 's'} attached to ${pokemonName(ctx.state, p)} into the deck.`, owner.id);
}

const SM11_B: Record<string, Record<string, AttackEffect>> = {
  // Heracross – Turn the Tables: if the opponent's Pokémon used a GX attack on their last turn, their Active Pokémon and its cards shuffled into their deck.
  'sm11-107': {
    'Turn the Tables': {
      run(ctx) {
        const last = ctx.opp.attackedWith;
        if (!last || last.turn !== opponentsLastTurn(ctx.turn, ctx.opp.lastTurnPlayed) || !isGXAttack(last.attack)) return ctx.log("Turn the Tables did nothing: your opponent's Pokémon didn't use a GX attack during their last turn.");
        if (ctx.opp.active && reachesDefender(ctx)) shuffleIntoDeck(ctx, ctx.opp, ctx.opp.active);
      },
    },
  },
  // Medicham – Master Strike: 60 more with a Karate Belt card attached.
  'sm11-110': {
    'Master Strike': {
      run: (ctx) => void ctx.hit((ctx.attacker.attached ?? []).some((a) => a.tool && nameOf(ctx, a.card) === 'Karate Belt') ? 120 : 60),
    },
  },
  // Excadrill – Rototiller: 4 cards from the discard pile shuffled into the deck (as Dream of Memories).
  'sm11-119': {
    Rototiller: {
      choices(s): ChoiceSpec[] {
        const n = Math.min(4, s.ownDiscard.length);
        return n ? [{ kind: 'ownDiscard', min: n, max: n, options: s.ownDiscard, prompt: `Rototiller: choose ${n} card${n === 1 ? '' : 's'} from your discard pile to shuffle into your deck` }] : [];
      },
      run(ctx) {
        const picked = ctx.me.discard.filter((c) => (ctx.choices.discardUids ?? []).includes(c.uid)).slice(0, 4);
        if (!picked.length) return ctx.log('Rototiller: your discard pile is empty.');
        ctx.me.discard = ctx.me.discard.filter((c) => !picked.includes(c));
        [ctx.me.deck, ctx.state.rngState] = shuffle([...ctx.me.deck, ...picked], ctx.state.rngState);
        ctx.log(`Shuffled ${picked.length} card${picked.length === 1 ? '' : 's'} from the discard pile into the deck.`);
      },
    },
  },
  // Terrakion – Cavern Counter: 150 more if every Benched Pokémon of the player's (at least 1) has a damage counter.
  'smp-SM205': {
    'Cavern Counter': {
      run(ctx) {
        const bench = ctx.me.bench.filter((p): p is InPlayPokemon => !!p);
        ctx.hit(bench.length && bench.every((p) => p.damage > 0) ? 200 : 50);
      },
    },
  },
  // Meloetta – Tag Cheer: an Energy card from the hand to one of the player's TAG TEAM Pokémon (picked before the attack).
  'sm11-123': {
    'Tag Cheer': {
      choices(s): ChoiceSpec[] {
        const options = targetsIn(s.attacker, s.ownBench).filter((t) => inPlayDef(s.cards, pokemonOn(s.attacker, s.ownBench, t)!).tagTeam);
        const energy = !s.ownHand || s.ownHand.some((c) => lookupCard(s.cards, c.defId).kind === 'energy');
        return options.length && energy ? [{ kind: 'ownPokemon', options, prompt: 'Tag Cheer: attach an Energy card to which of your TAG TEAM Pokémon?' }] : [];
      },
      run(ctx) {
        const t = ctx.choices.ownTarget;
        const p = t === undefined ? null : pokemonOn(ctx.me.active, ctx.me.bench, t);
        if (!p || !inPlayDef(ctx.state.cards, p).tagTeam || !ctx.me.hand.some((c) => lookupCard(ctx.state.cards, c.defId).kind === 'energy')) return ctx.log('Tag Cheer did nothing.');
        ctx.pend({ kind: 'attachFromHand', source: 'Tag Cheer', count: 1, target: t });
      },
    },
  },
  // Umbreon & Darkrai-GX – Black Lance: 60 to a Benched Pokémon-GX or -EX. Dark Moon-GX: no Trainer cards from the opponent's hand
  // next turn; with 5 extra Darkness Energy, their Active Pokémon is Knocked Out.
  'sm11-125': {
    'Black Lance': {
      choices(s): ChoiceSpec[] {
        const options = benchedSlots(s.opponentBench).filter((i) => gxOrEX(s.cards, s.opponentBench[i]!));
        return options.length ? [{ kind: 'opponentBench', options, prompt: "Black Lance: do 60 damage to which of your opponent's Benched Pokémon-GX or Pokémon-EX?" }] : [];
      },
      run(ctx) {
        ctx.hit(150);
        const slot = ctx.choices.benchSlot;
        if (slot !== undefined && ctx.opp.bench[slot] && gxOrEX(ctx.state.cards, ctx.opp.bench[slot]!)) ctx.damageBenched(ctx.opp, slot, 60);
      },
    },
    'Dark Moon-GX': {
      cpuGX: (s) => sBonus(s, 'Dark Moon-GX', extra(5, 'darkness')),
      run(ctx) {
        ctx.opp.noTrainersUntil = ctx.turn + 1;
        ctx.log("Your opponent can't play Trainer cards from their hand during their next turn.", ctx.opp.id);
        if (!ctxBonus(ctx, 'Dark Moon-GX', extra(5, 'darkness'))) return;
        ctx.affectDefender(() => {
          ctx.defender.damage = Math.max(ctx.defender.damage, inPlayDef(ctx.state.cards, ctx.defender).hp);
          ctx.log(`Dark Moon-GX: ${pokemonName(ctx.state, ctx.defender)} is Knocked Out.`, ctx.opp.id);
        });
      },
    },
  },
  // Mega Sableye & Tyranitar-GX – Greedy Crush: 1 more Prize card for a Pokémon-GX or -EX its damage Knocks Out. Gigafall-GX: with 5
  // extra Energy, the top 15 cards of the opponent's deck discarded.
  'sm11-126': {
    'Greedy Crush': {
      run(ctx) {
        (ctx.attacker.effects ??= {}).prizesMore = { turn: ctx.turn, count: 1, gxOrEX: true };
        ctx.hit(210);
      },
    },
    'Gigafall-GX': {
      run(ctx) {
        ctx.hit(250);
        if (!ctxBonus(ctx, 'Gigafall-GX', extra(5, 'colorless'))) return;
        const gone = ctx.opp.deck.splice(0, 15);
        toDiscard(ctx.opp, ...gone);
        ctx.log(`Discarded the top ${gone.length} cards of the opponent's deck.`, ctx.opp.id);
      },
    },
  },
  // Weavile-GX – Nocturnal Maneuvers-GX: any number of Basic Pokémon from the deck onto the Bench.
  'sm11-132': {
    'Nocturnal Maneuvers-GX': {
      cpuGX: (s) => benchRoom({ bench: s.ownBench, benchLimit: s.ownBenchLimit }, s.cards, s.stadium) >= 3,
      run(ctx) {
        const room = benchRoom(ctx.me, ctx.state.cards, activeStadium(ctx.state)?.card);
        if (!room || !ctx.me.deck.length) return ctx.log('Nocturnal Maneuvers-GX did nothing.');
        ctx.pend({ kind: 'pickFromDeck', source: 'Nocturnal Maneuvers-GX', filter: 'basic', toBench: true, optional: true, count: room });
      },
    },
  },
  // Sableye – Mirror Gem: damaged by an attack during the opponent's next turn, 8 damage counters on the Attacking Pokémon (as Extra-Tight Press).
  'sm11-133': {
    'Mirror Gem': {
      run(ctx) {
        ctx.hit(10);
        const e = (ctx.attacker.effects ??= {});
        e.spikeArmor = ctx.turn + 1;
        e.spikeArmorCounters = 8;
        ctx.log(`If ${ctx.attackerDef.name} is damaged by an attack during your opponent's next turn, 8 damage counters go on the Attacking Pokémon.`);
      },
    },
  },
  // Drapion – Cross Poison: 4 coins, 50 for each heads; Poisoned with 2 or more heads (as Stormfront Drapion's).
  'sm11-134': {
    'Cross Poison': {
      run(ctx) {
        const heads = ctx.flips(4);
        ctx.hit(50 * heads);
        if (heads >= 2) ctx.inflict('poisoned');
      },
    },
  },
  // Purrloin – Cleaning Up: as Minccino's.
  'sm11-135': { 'Cleaning Up': same(() => XY10['xy10-86']?.['Cleaning Up']) },
  // Liepard – Shadow Scratch: as Hefty Cannon (a Basic Defending Pokémon can't attack next turn).
  'sm11-136': { 'Shadow Scratch': same(() => SM10['sm10-95']?.['Hefty Cannon']) },
  // Scrafty – Turf Raid: 20 more for each of the player's Prize cards left.
  'sm11-138': { 'Turf Raid': { run: (ctx) => void ctx.hit(20 + 20 * ctx.me.prizes.length) } },
  // Yveltal – Shadow Impact: 3 damage counters on one of the player's Pokémon.
  'sm11-139': {
    'Shadow Impact': {
      choices: (s): ChoiceSpec[] => [{ kind: 'ownPokemon', options: targetsIn(s.attacker, s.ownBench), prompt: 'Shadow Impact: put 3 damage counters on which of your Pokémon?' }],
      run(ctx) {
        ctx.hit(120);
        const p = pokemonOn(ctx.me.active, ctx.me.bench, ctx.choices.ownTarget ?? 'active');
        if (!p) return;
        p.damage += 30;
        ctx.log(`Shadow Impact: 3 damage counters on ${pokemonName(ctx.state, p)}.`);
      },
    },
  },
  // Hoopa – Evil Admonition: 20 more for each of the opponent's Pokémon that has an Ability.
  'sm11-140': {
    'Evil Admonition': {
      run(ctx) {
        const sides = [ctx.me, ctx.opp];
        const n = inPlay(ctx.opp).filter((p) => !!inPlayDef(ctx.state.cards, p).power && !!pokemonPower(p)?.ability && powerActive(p, ctx.state.cards, sides)).length;
        ctx.hit(10 + 20 * n);
      },
    },
  },
  // Mawile-GX – Big Eater-GX: the opponent's hand shown, every Supporter card in it discarded.
  'sm11-141': {
    'Big Eater-GX': {
      cpuGX: (s) => (s.opponentHandCount ?? 0) >= 4,
      run(ctx) {
        if (ctx.handGuarded()) return;
        ctx.log(`Your opponent's hand: ${ctx.opp.hand.map((c) => nameOf(ctx, c)).join(', ') || 'empty'}.`);
        const gone = ctx.opp.hand.filter((c) => !!trainerEffect(c.defId)?.supporter);
        ctx.opp.hand = ctx.opp.hand.filter((c) => !gone.includes(c));
        toDiscard(ctx.opp, ...gone);
        if (gone.length) ctx.log(`Discarded ${gone.map((c) => nameOf(ctx, c)).join(', ')}.`, ctx.opp.id);
      },
    },
  },
  // Escavalier – Discerning Spear: nothing unless the Defending Pokémon already had damage counters.
  'sm11-142': { 'Discerning Spear': { run: (ctx) => (ctx.defender.damage > 0 ? void ctx.hit(80) : ctx.log("Discerning Spear did nothing: your opponent's Active Pokémon has no damage counters on it.")) } },
  // Garchomp & Giratina-GX – GG End-GX: one of the opponent's Pokémon and its cards discarded; 2 with 3 extra Fighting Energy.
  'sm11-146': {
    'GG End-GX': {
      cpuGX: (s) => [s.defender, ...s.opponentBench].some((p) => !!p && gxOrEX(s.cards, p)),
      choices(s, c): ChoiceSpec[] {
        const all = targetsIn(s.defender, s.opponentBench);
        const specs: ChoiceSpec[] = [{ kind: 'opponentPokemon', options: all, prompt: "GG End-GX: discard which of your opponent's Pokémon?" }];
        if (c.oppTarget === undefined || !sBonus(s, 'GG End-GX', extra(3, 'fighting'))) return specs;
        const rest = all.filter((t) => t !== c.oppTarget);
        return rest.length ? [...specs, { kind: 'opponentPokemonTo', options: rest, prompt: "GG End-GX: discard which other of your opponent's Pokémon?" }] : specs;
      },
      run(ctx) {
        const picked = [ctx.choices.oppTarget, ...(ctxBonus(ctx, 'GG End-GX', extra(3, 'fighting')) ? [ctx.choices.oppTo] : [])].filter((t): t is Target => t !== undefined);
        const pokemon = [...new Set(picked.map((t) => pokemonOn(ctx.opp.active, ctx.opp.bench, t)).filter((p): p is InPlayPokemon => !!p))];
        if (!pokemon.length) return ctx.log('GG End-GX did nothing.');
        for (const p of pokemon) if (reaches(ctx, p)) discardPokemon(ctx, p);
      },
    },
  },
  // Dragonite-GX – Mach Delivery-GX: with 10 or more cards in the hand, any number may be discarded; then cards drawn until there are 10.
  'sm11-152': {
    'Mach Delivery-GX': {
      cpuGX: (s) => (s.ownHand?.length ?? 10) <= 3,
      run(ctx) {
        if (ctx.me.hand.length < 10) return ctx.draw(10 - ctx.me.hand.length);
        ctx.pend({ kind: 'discardFromHand', source: 'Mach Delivery-GX', count: ctx.me.hand.length, upTo: true, drawUntil: 10 });
      },
    },
  },
  // Latias – Energy Arrow: 20 times the Energy on one of the opponent's Pokémon, to it, without Weakness and Resistance.
  'sm11-153': {
    'Energy Arrow': {
      choices: (s): ChoiceSpec[] => [{ kind: 'opponentPokemon', options: targetsIn(s.defender, s.opponentBench), prompt: "Energy Arrow: choose one of your opponent's Pokémon" }],
      run(ctx) {
        const t = ctx.choices.oppTarget ?? 'active';
        const p = pokemonOn(ctx.opp.active, ctx.opp.bench, t);
        if (!p) return;
        const amount = 20 * energyPool(p, ctx.state.cards).length;
        if (t === 'active') ctx.hit(amount, { weakness: false, resistance: false });
        else if (amount) ctx.damageBenched(ctx.opp, t, amount);
      },
    },
  },
  // Haxorus – Powerful Axe: 40 more for each basic Energy attached.
  'sm11-156': { 'Powerful Axe': { run: (ctx) => void ctx.hit(10 + 40 * basicEnergyOn(ctx.state.cards, ctx.attacker).length) } },
  // Naganadel-GX – Injection-GX: a card from the opponent's discard pile added to their Prize cards face down.
  'sm11-160': {
    'Injection-GX': {
      cpuGX: (s) => (s.opponentPrizes ?? 6) <= 2 && !!s.opponentDiscard?.length,
      choices: (s): ChoiceSpec[] => (s.opponentDiscard?.length ? [{ kind: 'oppDiscard', options: s.opponentDiscard, prompt: "Injection-GX: add which card from your opponent's discard pile to their Prize cards?" }] : []),
      run(ctx) {
        const card = ctx.opp.discard.find((c) => c.uid === ctx.choices.oppDiscardUid) ?? (ctx.opp.discard.length === 1 ? ctx.opp.discard[0] : undefined);
        if (!card) return ctx.log("Injection-GX did nothing: your opponent's discard pile is empty.");
        ctx.opp.discard = ctx.opp.discard.filter((c) => c !== card);
        ctx.opp.prizes.push(card);
        ctx.log(`Injection-GX: added ${nameOf(ctx, card)} to the opponent's Prize cards face down.`, ctx.opp.id);
      },
    },
  },
  // Lickitung – Heavy Draw: a card for each of the player's Pokémon whose Retreat Cost is exactly 4.
  'sm11-161': {
    'Heavy Draw': {
      run(ctx) {
        const n = inPlay(ctx.me).filter((p) => retreatCost(p, ctx.state.cards, [ctx.me, ctx.opp], activeStadium(ctx.state)?.card) === 4).length;
        if (n) ctx.draw(n);
        else ctx.log('Heavy Draw: none of your Pokémon has a Retreat Cost of exactly 4.');
      },
    },
  },
  // Lickilicky – Licks Go Crazy: a random card from the opponent's hand, their top card and an Energy card from their Active Pokémon discarded.
  'sm11-162': {
    'Licks Go Crazy': {
      choices: (s): ChoiceSpec[] => (energyCards(s.defender).length ? [{ kind: 'defenderEnergy', options: energyCards(s.defender), prompt: "Licks Go Crazy: discard which Energy card from your opponent's Active Pokémon?" }] : []),
      run(ctx) {
        ctx.hit(90);
        discardAtRandom(ctx);
        const [top] = ctx.opp.deck.splice(0, 1);
        if (top) {
          toDiscard(ctx.opp, top);
          ctx.log(`Discarded ${nameOf(ctx, top)} from the top of the opponent's deck.`, ctx.opp.id);
        }
        if (ctx.choices.defenderEnergyUid) ctx.discardDefenderEnergy(ctx.choices.defenderEnergyUid);
      },
    },
  },
  // Kangaskhan – Tag Impact: 50 for each of the player's TAG TEAM Pokémon in play.
  'sm11-163': { 'Tag Impact': { run: (ctx) => void ctx.hit(50 * inPlay(ctx.me).filter((p) => inPlayDef(ctx.state.cards, p).tagTeam).length) } },
  // Noctowl – Blindside: 60 to one of the opponent's Pokémon with damage counters (the shared snipe).
  'sm11-166': { Blindside: template('snipeIf', 0, 'Blindside', 'has any', 60) },
  // Slakoth – Lazy Howl: an Energy card attached from the hand to the Defending Pokémon next turn ends the opponent's turn.
  'sm11-167': {
    'Lazy Howl': {
      run(ctx) {
        ctx.affectDefender((e) => {
          e.lazyHowl = ctx.turn + 1;
          ctx.log(`If an Energy card is attached from the hand to ${ctx.defenderDef.name} next turn, that turn ends.`, ctx.opp.id);
        });
      },
    },
  },
  // Slaking – Dynamic Swing: 100 more if the player likes; then it takes 100 more damage from attacks next turn.
  'sm11-170': {
    'Dynamic Swing': {
      choices: (): ChoiceSpec[] => [{ kind: 'boost', options: [true, false], prompt: 'Dynamic Swing: do 100 more damage (and take 100 more damage from attacks next turn)?' }],
      run(ctx) {
        if (!ctx.choices.boost) return void ctx.hit(100);
        ctx.hit(200);
        (ctx.attacker.effects ??= {}).takeMore = { amount: 100, until: ctx.turn + 1 };
        ctx.log(`${ctx.attackerDef.name} takes 100 more damage from attacks next turn.`);
      },
    },
  },
  // Unfezant – Downburst: if the player likes, every card attached to each Active Pokémon shuffled into its owner's deck.
  'sm11-176': {
    Downburst: {
      choices: (): ChoiceSpec[] => [{ kind: 'boost', options: [true, false], prompt: 'Downburst: have each player shuffle all cards attached to their Active Pokémon into their deck?' }],
      run(ctx) {
        ctx.hit(90);
        if (!ctx.choices.boost) return;
        shuffleAttached(ctx, ctx.me, ctx.attacker);
        const defender = ctx.opp.active;
        if (defender && reachesDefender(ctx)) shuffleAttached(ctx, ctx.opp, defender);
      },
    },
  },
  // Tornadus – Thunderous Tornado: with a Thundurus on the Bench, 20 to each of the opponent's Benched Pokémon.
  'sm11-178': {
    'Thunderous Tornado': {
      run(ctx) {
        ctx.hit(80);
        if (ctx.me.bench.some((p) => p && namesMatch(inPlayDef(ctx.state.cards, p).name, 'Thundurus'))) ctx.benchDamage(ctx.opp, 20);
      },
    },
  },
  // Gumshoos – Alert Headbutt: base damage 30 against a Pokémon-GX or -EX.
  'sm11-181': { 'Alert Headbutt': { run: (ctx) => void ctx.hit(gxOrEX(ctx.state.cards, ctx.defender) ? 30 : 90) } },
  // Oranguru – Sage's Riddle: a Pokémon from the hand face down; the opponent guesses its type: right, they draw 4; wrong, the player does.
  'sm11-182': {
    'Sage’s Riddle': {
      choices(s): ChoiceSpec[] {
        const hand = (s.ownHand ?? []).filter((c) => isPokemonCard(lookupCard(s.cards, c.defId)));
        return hand.length ? [{ kind: 'amount', options: hand.map((_, i) => i), labels: hand.map((c) => lookupCard(s.cards, c.defId).name), prompt: "Sage's Riddle: put which Pokémon face down?" }] : [];
      },
      run(ctx) {
        const hand = ctx.me.hand.filter((c) => isPokemonCard(lookupCard(ctx.state.cards, c.defId)));
        const card = hand[ctx.choices.amount ?? 0];
        const d = card && lookupCard(ctx.state.cards, card.defId);
        if (!card || d?.kind !== 'pokemon') return ctx.log("Sage's Riddle did nothing: you have no Pokémon in your hand.");
        const types = typesOf(d);
        ctx.log('Put a Pokémon from the hand face down.');
        ctx.opponentChooses({ source: "Sage's Riddle: your opponent has put a Pokémon face down. Guess its type (right: you draw 4 cards; wrong: they do)", kind: 'guess', card, labels: TYPES.map((t) => t[0]!.toUpperCase() + t.slice(1)), answer: TYPES.indexOf(types[0]!), answers: types.map((t) => TYPES.indexOf(t)), draw: 4 });
      },
    },
  },
  // Silvally – Avenging Heart: 50 more for each Prize card the opponent took on their last turn (as Settle the Score).
  'sm11-184': {
    'Avenging Heart': {
      run(ctx) {
        const taken = ctx.opp.prizesTaken?.turn === opponentsLastTurn(ctx.turn, ctx.opp.lastTurnPlayed) ? ctx.opp.prizesTaken.count : 0;
        ctx.hit(30 + 50 * taken);
      },
    },
  },
};

export const SM11: Record<string, Record<string, AttackEffect>> = {
  ...SM11_A,
  ...SM11_B,
  // The Z-crystals' GX attacks (sm11-trainers.ts).
  ...SM11_TOOL_ATTACKS,
};
