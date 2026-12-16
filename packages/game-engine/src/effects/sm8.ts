// Lost Thunder (sm8) attack effects, by card id and attack name: the ones the shared wordings (ex-templates.ts, read through
// smWording) and the word-for-word reprints (bw-reprints.ts) don't play. Cards that reprint an SM Black Star Promo word for
// word are keyed on the promo, their first print (Suicune SM149, Raikou SM150, Giratina SM151, Tapu Lele SM152), as sm4's and
// sm7's were; the full arts and secret rares play as sm8's own cards (bw-reprints.ts).
// The Lost Zone is step 2's (PlayerState.lostZone): a Pokémon put there with its cards leaves play as it does (`toLostZone`),
// and Lost March counts the Pokémon cards there that aren't ◇ (Prism Star) cards (`lostMarch`, exported for the later sets).
// From older cards: Smokescreen is the shared wording's, Heavy Punch Gyarados's (perOppBenched), Flail the shared wording's,
// Beckon Phantom Forces Kirlia's, Rapid Spin Celestial Storm Donphan's (sm7's `rapidSpin`), Time Distortion Digital Reboot's
// question (`devolveOwn`'s `benchRepeat`), Stunning Likeness Portrait's (`supernatural`), Nightcap Phantom Gate's, Eye Opener
// Investigate's look at the player's own Prize cards, Breeze Away-GX Fairy Power's (`returnOwn`), Polka-Dot Search Serene
// Grace's look with any Energy cards.
// The user's ruling (issue #311, 2026-12-15): Trapping Thread's lock is the Defending Pokémon's (`trappingThread`): every effect
// of the Item and Supporter cards the opponent plays during their next turn done to it is negated, not only their choices
// (sm8-trainers.ts' withTrainerGuard undoes it; their questions skip it, trainers.ts' withoutProof), and it ends when it leaves
// the Active Spot (the user's rule for every effect on the Defending Pokémon).
// From the text, agreed with the user (2026-12-15): Spider Scram and Lost Blast put the attacker in the Lost Zone once the attack is
// done (Spider Scram's Special Conditions first); Energy Drink
// and Full Voltage-GX attach each basic Energy card to a Pokémon clicked after it (all there are, with fewer); Powerful Friends
// looks for a Stage 2 Pokémon on the Bench; Leaf Cyclone's Grass Energy is a card providing Grass Energy, moved once the attack is
// done (none moves with no Benched Pokémon); Jungle Heal-GX heals each of the player's Pokémon with any Grass Energy attached (Energy
// provided); Cocoon Collector takes up to 4, as many as there's room for; Butterfly Edge protects it only when the Defending Pokémon
// is Knocked Out by the attack's damage; Commanding Queen counts the player's Benched Grass Pokémon; Assisting Heater's card is a
// Fire Energy card (basic or Special), to a Benched Pokémon picked before the attack; Lost Flame's 2 Energy is an amount (the
// user's ruling for "N Energy": a card providing 2 is all of it), the cards picked before the attack; Lava Flow's cards are any
// of its basic Energy cards; Eruption discards the player's top card, then the opponent's; Mind Blown's cards are any Energy cards
// on the player's Pokémon providing Fire Energy, 50 for each card; Burst-GX's Prize card is the player's pick (face down), attached
// to a Pokémon picked once it's seen; Memory Melt takes any card; Happy Delivery searches once for each Benched Pokémon with no
// Pokémon Tool (the player may find none each time); Secondary Chills and Spoil the Fun work on turn 2 only (the second player's
// first turn, as Bawl); Field Crush discards only the opponent's Stadium; Venom Fever does nothing to a Pokémon that isn't
// Poisoned; Salvage shuffles exactly 4 Item cards (all there are, with fewer); Lost Voltage counts Lightning Energy cards (basic
// or Special); Overshort discards the Pokémon Tools only when the attack's effects reach the Defending Pokémon; Nuzzle Shot and
// Miracle Harmony count the attacks printed on the player's Pokémon (Nuzzle, Sing), the attacker too; Energy Gaze reveals the
// hand, any Energy card counting; Get Lost puts 2 cards (all there are, with fewer) of the opponent's discard pile in their Lost
// Zone; Quick Hunt takes any card; Shadow Impact's 4 damage counters go on one of the player's Pokémon picked before the attack,
// the attacker too; Spirit Juggling asks how many Benched Pokémon, then which; Vortex of Pain counts the damage counters before
// its damage; Nightcap can't copy Nightcap and ignores the copied attack's cost (as Phantom Gate); Reply Strongly reads damage
// done to it while it was the Active Pokémon on the opponent's last turn (attackedOn); Diamond Gate searches for a Supporter
// card, then a Stadium card; Turn Back Time devolves the Defending Pokémon after the damage, if it's still in play; Mountain
// Munch, Burning Magma-GX: the top cards of the opponent's deck discarded; Charmed Slap reads a working Pokémon Tool with
// "Fairy Charm" in its name; Make a Mess asks how many Trainer cards, then which when they differ; Dream's Touch shuffles every
// Energy card on an Asleep Defending Pokémon into the deck after the damage; Sympathetic Slap reads the damage counters before
// it; Milk Cannon asks how many Moomoo Milk cards to reveal; Rainbow Burn counts the types of the basic Energy cards attached;
// Tongue Smack's Evolution Pokémon is an Evolved Pokémon (isEvolved); Giganticannon does nothing if it evolved this turn.
// The CPUs' GX rules (AttackEffect's `cpuGX`; mine, agreed with the user, 2026-12-15): Jungle Heal-GX with 100 damage or more on the
// Pokémon it would heal, Burst-GX with 2 or fewer of the player's Prize cards left, Full Voltage-GX with 3 or more basic Energy
// cards in the discard pile, Sublimation-GX against an Ultra Beast, Dream Fear-GX against a Benched Pokémon-GX or Pokémon-EX,
// Lost Purge-GX against a Pokémon-GX or Pokémon-EX. Breeze Away-GX and Burning Magma-GX have none (the CPUs never use them: the
// situation shows neither the decks' sizes nor what the hand would want back; the user gave no rule, 2026-12-15).
import { pokemonOn, targetsIn, type AttackContext, type AttackEffect, type ChoiceSpec } from '../attacks.js';
import { hasType, isBasicEnergy, isBasicInPlay, isPokemonCard, isPokemonGX, isTrainerCard, isUltraBeast, lookupCard, type CardLibrary } from '../cards.js';
import { counts, discardTool, energyPool, energyProvided, isSpecialEnergy, retireStadium, toolsOf, type InPlayPokemon, type PlayerState } from '../engine.js';
import { shuffle } from '../rng.js';
import { activeStadium, benchRoom, cardsOf, cleanCard, effectId, inPlayDef, isEvolved, pokemonName, stadiumInPlay, toDiscard, opponentsLastTurn } from '../status.js';
import { isItemCard } from '../trainers.js';
import { attackEffect } from './index.js';
import { template } from './bw2.js';
import { askAfter, basicEnergyOn, benchedSlots, energyCardOf, energyCards, inPlay, opponentBenchChoice, same } from './common.js';
import { devolveTop, shuffleIntoDeck } from './dp1.js';
import { energyCanGo, reachesDefender } from './neo3.js';
import { rapidSpin } from './sm7.js';
import { XY8 } from './xy8.js';

/** A Pokémon-GX or Pokémon-EX. */
const gxOrEX = (cards: CardLibrary, p: InPlayPokemon) => isPokemonGX(inPlayDef(cards, p)) || !!inPlayDef(cards, p).pokemonEX;

/** Damage counters on a Pokémon. */
const counters = (p: InPlayPokemon) => Math.floor(p.damage / 10);

/** A card's name. */
const nameOf = (ctx: AttackContext, c: { defId: string }) => lookupCard(ctx.state.cards, c.defId).name;

/** An Energy card attached to `p` providing Energy of `type` (as it would pay a cost: Rainbow Energy, Unit Energy too). */
const provides = (cards: CardLibrary, p: InPlayPokemon, e: InPlayPokemon['energy'][number], type: 'fire' | 'grass') => energyPool({ ...p, energy: [e] }, cards).some((t) => counts(t, type));

/** The Pokémon in `owner`'s Lost Zone that count for Lost March: Pokémon cards that aren't ◇ (Prism Star) cards. */
export const lostPokemon = (cards: CardLibrary, owner: Pick<PlayerState, 'lostZone'>) => (owner.lostZone ?? []).filter((c) => isPokemonCard(lookupCard(cards, c.defId)) && !c.prismStar).length;

/** Lost March (Jumpluff, Natu, and the later sets'): 20 for each of the player's Pokémon in the Lost Zone but ◇ Pokémon. */
export const lostMarch: AttackEffect = { run: (ctx) => void ctx.hit(20 * lostPokemon(ctx.state.cards, ctx.me)) };

/** A Pokémon in play and every card with it put in its owner's Lost Zone; its place is emptied (a new Active Pokémon is promoted as usual). */
export function toLostZone(ctx: Pick<AttackContext, 'state' | 'log'>, owner: PlayerState, p: InPlayPokemon) {
  const cards = cardsOf(p);
  if (owner.active === p) owner.active = null;
  else owner.bench = owner.bench.map((q) => (q === p ? null : q));
  (owner.lostZone ??= []).push(...cards.map(cleanCard));
  ctx.log(`${pokemonName(ctx.state, p)} and all cards attached to it were put in the Lost Zone.`, owner.id);
}

/** "Put this Pokémon and all cards attached to it in the Lost Zone" once the attack is done (Spider Scram, Lost Blast). */
const loseSelf = (ctx: AttackContext) => ctx.after(() => void (ctx.me.active === ctx.attacker && toLostZone(ctx, ctx.me, ctx.attacker)));

/** The CPUs' rule for a GX attack against the opponent's Pokémon-GX and Pokémon-EX. */
const versusGX = (s: { cards: CardLibrary }, p: InPlayPokemon | null | undefined) => !!p && gxOrEX(s.cards, p);

/** How many of the player's Pokémon in play have an attack of this name printed (Nuzzle Shot, Miracle Harmony). */
const withAttack = (ctx: AttackContext, name: string) => inPlay(ctx.me).filter((p) => inPlayDef(ctx.state.cards, p).attacks.some((a) => a.name === name)).length;

/** Cocoon Collector: up to 4 Silcoon and Cascoon from the deck onto the Bench, as many as there's room for. */
const cocoonCollector: AttackEffect = {
  run(ctx) {
    const room = Math.min(4, benchRoom(ctx.me, ctx.state.cards, activeStadium(ctx.state)?.card));
    if (room && ctx.me.deck.length) ctx.pend({ kind: 'pickFromDeck', source: 'Cocoon Collector', filter: 'named', name: ['Silcoon', 'Cascoon'], toBench: true, count: room, optional: true });
    else ctx.log('Cocoon Collector did nothing.');
  },
};

/** Nightcap: the opponent's Pokémon with an attack that isn't Nightcap. */
const capSources = (s: Parameters<NonNullable<AttackEffect['choices']>>[0]) =>
  targetsIn(s.defender, s.opponentBench).filter((t) => inPlayDef(s.cards, pokemonOn(s.defender, s.opponentBench, t)!).attacks.some((a) => a.name !== 'Nightcap'));

export const SM8: Record<string, Record<string, AttackEffect>> = {
  // Tangrowth – Hefty Whip: 130 more if it was healed this turn (`healedTurn`).
  'sm8-2': { 'Hefty Whip': { run: (ctx) => void ctx.hit(ctx.attacker.healedTurn === ctx.turn ? 160 : 30) } },
  // Scyther – Fury Cutter: 3 coins, 20, 50 or 70 more for 1, 2 or 3 heads.
  'sm8-3': { 'Fury Cutter': { run: (ctx) => void ctx.hit(10 + [0, 20, 50, 70][ctx.flips(3)]!) } },
  // Spinarak – Spider Scram: the opponent's Active Pokémon Paralyzed and Poisoned; then it's put in the Lost Zone with its cards.
  'sm8-9': {
    'Spider Scram': {
      run(ctx) {
        ctx.inflict('paralyzed');
        ctx.inflict('poisoned');
        loseSelf(ctx);
      },
    },
  },
  // Ariados – Trapping Thread: the opponent's Item and Supporter cards do nothing to the Defending Pokémon during their next turn.
  'sm8-10': {
    'Trapping Thread': {
      run(ctx) {
        ctx.hit(30);
        ctx.affectDefender((e) => {
          e.trappingThread = ctx.turn + 1;
          ctx.log(`Item and Supporter cards your opponent plays during their next turn do nothing to ${ctx.defenderDef.name}.`, ctx.opp.id);
        });
      },
    },
  },
  // Jumpluff, Natu – Lost March: 20 for each of the player's Pokémon in the Lost Zone but ◇ Pokémon.
  'sm8-14': { 'Lost March': lostMarch },
  'sm8-87': { 'Lost March': lostMarch },
  // Shuckle – Energy Drink: 2 basic Energy cards from the discard pile attached to the player's Pokémon as they like.
  'sm8-16': {
    'Energy Drink': {
      run(ctx) {
        const n = Math.min(2, ctx.me.discard.filter((c) => isBasicEnergy(lookupCard(ctx.state.cards, c.defId))).length);
        if (n) ctx.pend({ kind: 'attachFromDiscard', source: 'Energy Drink', count: n });
        else ctx.log('Energy Drink: no basic Energy cards in the discard pile.');
      },
    },
  },
  // Heracross – Powerful Friends: 90 more with a Stage 2 Pokémon on the Bench.
  'sm8-18': { 'Powerful Friends': { run: (ctx) => void ctx.hit(ctx.me.bench.some((p) => p && inPlayDef(ctx.state.cards, p).stage === 'stage2') ? 120 : 30) } },
  // Celebi ◇ – Time Distortion: any of the player's Benched Pokémon devolved, as many times as they like, the cards into the hand.
  'sm8-19': {
    'Time Distortion': {
      run(ctx) {
        if (ctx.me.bench.some((p) => p && isEvolved(ctx.state.cards, p))) ctx.pend({ kind: 'devolveOwn', source: 'Time Distortion', benchRepeat: true });
        else ctx.log('Time Distortion: none of your Benched Pokémon is evolved.');
      },
    },
  },
  // Sceptile-GX – Leaf Cyclone: a Grass Energy moved from it to one of the player's Benched Pokémon. Jungle Heal-GX: all damage
  // healed from each of the player's Pokémon with Grass Energy attached.
  'sm8-22': {
    'Leaf Cyclone': {
      choices(s): ChoiceSpec[] {
        const grass = s.attacker.energy.filter((e) => !e.provides && provides(s.cards, s.attacker, e, 'grass'));
        const bench = benchedSlots(s.ownBench);
        if (!grass.length || !bench.length) return [];
        return [
          { kind: 'ownBench', options: bench, prompt: 'Leaf Cyclone: move a Grass Energy to which of your Benched Pokémon?' },
          { kind: 'ownEnergy', count: 1, options: grass, prompt: 'Leaf Cyclone: which Grass Energy?' },
        ];
      },
      run(ctx) {
        ctx.hit(130);
        const slot = ctx.choices.ownBenchSlot;
        const uid = ctx.choices.energyUids?.[0];
        ctx.after(() => {
          const to = slot === undefined ? null : ctx.me.bench[slot];
          const card = ctx.attacker.energy.find((e) => e.uid === uid);
          if (!to || !card || ctx.me.active !== ctx.attacker) return;
          ctx.attacker.energy = ctx.attacker.energy.filter((e) => e !== card);
          to.energy.push(card);
          ctx.log(`Leaf Cyclone: moved ${nameOf(ctx, card)} to ${pokemonName(ctx.state, to)}.`);
        });
      },
    },
    'Jungle Heal-GX': {
      cpuGX: (s) => [s.attacker, ...s.ownBench].reduce((n, p) => n + (p && energyPool(p, s.cards).some((e) => counts(e, 'grass')) ? p.damage : 0), 0) >= 100,
      run(ctx) {
        for (const p of inPlay(ctx.me)) {
          if (!p.damage || !energyPool(p, ctx.state.cards).some((e) => counts(e, 'grass'))) continue;
          ctx.log(`${pokemonName(ctx.state, p)} healed ${p.damage} damage.`);
          p.damage = 0;
        }
      },
    },
  },
  // Silcoon, Cascoon – Cocoon Collector: up to 4 Silcoon and Cascoon from the deck onto the Bench.
  'sm8-25': { 'Cocoon Collector': cocoonCollector },
  'sm8-27': { 'Cocoon Collector': cocoonCollector },
  // Beautifly – Butterfly Edge: Knocking Out the Defending Pokémon by its damage, every effect of attacks on it prevented next turn.
  'sm8-26': {
    'Butterfly Edge': {
      run(ctx) {
        const defender = ctx.defender;
        ctx.hit(30);
        if (defender.damage < inPlayDef(ctx.state.cards, defender).hp) return;
        ctx.protect('preventAll');
        ctx.log(`Butterfly Edge: every effect of attacks, damage too, done to ${ctx.attackerDef.name} is prevented during your opponent's next turn.`);
      },
    },
  },
  // Vespiquen – Commanding Queen: nothing with 4 or fewer Grass Pokémon on the Bench.
  'sm8-32': {
    'Commanding Queen': {
      run(ctx) {
        const grass = ctx.me.bench.filter((p) => p && hasType(inPlayDef(ctx.state.cards, p), 'grass')).length;
        if (grass <= 4) return ctx.log('Commanding Queen did nothing.');
        ctx.hit(120);
      },
    },
  },
  // Virizion-GX – Sensitive Blade: 80 more if the player played a Supporter card this turn. Breeze Away-GX: any of the player's
  // Pokémon in play returned to the hand with their cards (Fairy Power's question).
  'sm8-34': {
    'Sensitive Blade': { run: (ctx) => void ctx.hit(ctx.me.supporterTurn === ctx.turn ? 130 : 50) },
    'Breeze Away-GX': { run: (ctx) => ctx.pend({ kind: 'returnOwn', source: 'Breeze Away-GX' }) },
  },
  // Tapu Bulu – Heavy Punch: 20 for each of the opponent's Benched Pokémon.
  'sm8-37': { 'Heavy Punch': template('perOppBenched', 0, 'Heavy Punch', 20) },
  // Moltres – Assisting Heater: a Fire Energy card from the hand may be attached to one of the player's Benched Pokémon.
  'sm8-38': {
    'Assisting Heater': {
      choices(s): ChoiceSpec[] {
        const options = benchedSlots(s.ownBench);
        const fire = (s.ownHand ?? []).some((c) => {
          const d = lookupCard(s.cards, c.defId);
          return d.kind === 'energy' && !d.anyType && d.energyType === 'fire';
        });
        return options.length && fire ? [{ kind: 'ownBench', options: [-1, ...options], optional: true, prompt: 'Assisting Heater: you may choose one of your Benched Pokémon to attach a Fire Energy card from your hand to' }] : [];
      },
      run(ctx) {
        ctx.hit(30);
        const slot = ctx.choices.ownBenchSlot;
        if (slot === undefined || slot < 0 || !ctx.me.bench[slot]) return;
        ctx.pend({ kind: 'attachFromHand', source: 'Assisting Heater', count: 1, types: ['fire'], target: slot });
      },
    },
  },
  // Cyndaquil – Smokescreen: the Defending Pokémon's attack next turn needs heads.
  'sm8-39': { Smokescreen: template('smokescreen', 10, 'Smokescreen') },
  // Typhlosion – Lost Flame: 2 Energy (an amount) attached to the opponent's Active Pokémon put in the Lost Zone.
  'sm8-42': {
    'Lost Flame': {
      choices(s, c): ChoiceSpec[] {
        const options = s.defender.energy.filter((e) => !e.provides);
        if (!options.length) return [];
        const specs: ChoiceSpec[] = [{ kind: 'defenderEnergy', options, prompt: 'Lost Flame: put which Energy in the Lost Zone?' }];
        const first = options.find((e) => e.uid === c.defenderEnergyUid);
        if (!first || energyProvided(first, s.cards).amount >= 2) return specs;
        const rest = options.filter((e) => e !== first);
        return rest.length ? [...specs, { kind: 'pokemonEnergy', options: rest, prompt: 'Lost Flame: and which second Energy?' }] : specs;
      },
      run(ctx) {
        ctx.hit(120);
        const defender = ctx.opp.active;
        if (!defender || !reachesDefender(ctx) || !energyCanGo(ctx, defender)) return;
        const gone = defender.energy.filter((e) => !e.provides && (e.uid === ctx.choices.defenderEnergyUid || e.uid === ctx.choices.oppEnergyUid));
        if (!gone.length) return;
        defender.energy = defender.energy.filter((e) => !gone.includes(e));
        (ctx.opp.lostZone ??= []).push(...gone.map(cleanCard));
        ctx.log(`Lost Flame: ${gone.map((e) => nameOf(ctx, e)).join(' and ')} put in the Lost Zone.`, ctx.opp.id);
      },
    },
  },
  // Magcargo-GX – Lava Flow: any of its basic Energy cards discarded, 50 more for each. Burning Magma-GX: the top 5 cards of the
  // opponent's deck discarded.
  'sm8-44': {
    'Lava Flow': {
      choices(s): ChoiceSpec[] {
        const options = basicEnergyOn(s.cards, s.attacker);
        return options.length ? [{ kind: 'ownEnergyAny', options, prompt: 'Lava Flow: discard any of its basic Energy (50 more damage for each card)' }] : [];
      },
      run(ctx) {
        const uids = new Set(ctx.choices.energyUids ?? []);
        const gone = basicEnergyOn(ctx.state.cards, ctx.attacker).filter((e) => uids.has(e.uid));
        if (gone.length) {
          ctx.attacker.energy = ctx.attacker.energy.filter((e) => !gone.includes(e));
          toDiscard(ctx.me, ...gone.map(cleanCard));
          ctx.log(`Lava Flow: discarded ${gone.map((e) => nameOf(ctx, e)).join(', ')}.`);
        }
        ctx.hit(50 + 50 * gone.length);
      },
    },
    'Burning Magma-GX': {
      run(ctx) {
        const top = ctx.opp.deck.splice(0, 5);
        toDiscard(ctx.opp, ...top);
        ctx.log(`Burning Magma-GX: discarded the top ${top.length} card${top.length === 1 ? '' : 's'} of the deck${top.length ? ` (${top.map((c) => nameOf(ctx, c)).join(', ')})` : ''}.`, ctx.opp.id);
      },
    },
  },
  // Houndour – Team Hunt: a card drawn for each of the player's Houndour in play.
  'sm8-45': { 'Team Hunt': { run: (ctx) => ctx.draw(inPlay(ctx.me).filter((p) => inPlayDef(ctx.state.cards, p).name === 'Houndour').length) } },
  // Houndoom – Attack Operation: 80 more with more cards in the hand than the opponent.
  'sm8-46': { 'Attack Operation': { run: (ctx) => void ctx.hit(ctx.me.hand.length > ctx.opp.hand.length ? 130 : 50) } },
  // Entei – Eruption: each player's top card discarded, 60 more for each Energy card among them.
  'sm8-47': {
    Eruption: {
      run(ctx) {
        let energy = 0;
        for (const side of [ctx.me, ctx.opp]) {
          const [top] = side.deck.splice(0, 1);
          if (!top) continue;
          toDiscard(side, top);
          if (lookupCard(ctx.state.cards, top.defId).kind === 'energy') energy++;
          ctx.log(`Eruption: discarded ${nameOf(ctx, top)} from the top of the deck.`, side.id);
        }
        ctx.hit(80 + 60 * energy);
      },
    },
  },
  // Victini – V-Beatdown: 20 for each of the player's Basic Pokémon in play.
  'sm8-49': { 'V-Beatdown': { run: (ctx) => void ctx.hit(20 * inPlay(ctx.me).filter((p) => isBasicInPlay(inPlayDef(ctx.state.cards, p))).length) } },
  // Blacephalon-GX – Mind Blown: any of the Energy cards providing Fire Energy on the player's Pokémon put in the Lost Zone, 50
  // for each. Burst-GX: one of the player's Prize cards discarded; an Energy card is attached to one of their Pokémon instead.
  'sm8-52': {
    'Mind Blown': {
      choices(s): ChoiceSpec[] {
        const options = [s.attacker, ...s.ownBench].flatMap((p) => (p ? energyCards(p).filter((e) => provides(s.cards, p, e, 'fire')) : []));
        return options.length ? [{ kind: 'ownEnergyAny', options, prompt: 'Mind Blown: put any Fire Energy from your Pokémon in the Lost Zone (50 damage for each card)' }] : [];
      },
      run(ctx) {
        const uids = new Set(ctx.choices.energyUids ?? []);
        let lost = 0;
        for (const p of inPlay(ctx.me)) {
          const gone = energyCards(p).filter((e) => uids.has(e.uid) && provides(ctx.state.cards, p, e, 'fire'));
          if (!gone.length) continue;
          lost += gone.length;
          p.energy = p.energy.filter((e) => !gone.includes(e));
          (ctx.me.lostZone ??= []).push(...gone.map(cleanCard));
          ctx.log(`Mind Blown: put ${gone.length} Energy card${gone.length === 1 ? '' : 's'} from ${pokemonName(ctx.state, p)} in the Lost Zone.`);
        }
        ctx.hit(50 * lost);
      },
    },
    'Burst-GX': {
      cpuGX: (s) => (s.ownPrizes ?? 6) <= 2 && (s.ownPrizes ?? 0) > 0,
      choices: (s): ChoiceSpec[] => {
        const n = s.ownPrizes ?? 0;
        return n > 1 ? [{ kind: 'amount', options: Array.from({ length: n }, (_, i) => i), labels: Array.from({ length: n }, (_, i) => `Prize card ${i + 1}`), prompt: 'Burst-GX: discard which of your Prize cards?' }] : [];
      },
      run(ctx) {
        const i = Math.min(Math.max(0, ctx.choices.amount ?? 0), ctx.me.prizes.length - 1);
        const [card] = i >= 0 ? ctx.me.prizes.splice(i, 1) : [];
        if (!card) return ctx.log('Burst-GX: you have no Prize cards.');
        ctx.log(`Burst-GX: the Prize card is ${nameOf(ctx, card)}.`);
        if (lookupCard(ctx.state.cards, card.defId).kind === 'energy') return askAfter(ctx, { kind: 'attachCard', source: 'Burst-GX', card });
        toDiscard(ctx.me, card);
      },
    },
  },
  // Slowking – Memory Melt: a card from the opponent's hand put in the Lost Zone.
  'sm8-55': {
    'Memory Melt': {
      run(ctx) {
        if (ctx.handGuarded()) return;
        if (!ctx.opp.hand.length) return ctx.log("Your opponent's hand is empty.");
        ctx.pend({ kind: 'oppHandTrainer', source: 'Memory Melt', any: true, place: 'lostZone' });
      },
    },
  },
  // Delibird – Happy Delivery: for each Benched Pokémon with no Pokémon Tool, a Pokémon Tool from the deck may be attached to it.
  'sm8-57': {
    'Happy Delivery': {
      run(ctx) {
        const slots = benchedSlots(ctx.me.bench).filter((i) => !ctx.me.bench[i]!.attached?.some((a) => a.tool));
        if (!slots.length || !ctx.me.deck.length) return ctx.log('Happy Delivery did nothing.');
        for (const slot of slots) askAfter(ctx, { kind: 'pickFromDeck', source: 'Happy Delivery', filter: 'tool', toolTo: slot, optional: true });
      },
    },
  },
  // Cubchoo – Secondary Chills: only on the second player's first turn; the opponent's Active Pokémon Paralyzed.
  'sm8-61': {
    'Secondary Chills': {
      blocked: (s) => (s.turn === 2 ? null : 'Secondary Chills can be used only if you went second, on your first turn'),
      run: (ctx) => ctx.inflict('paralyzed'),
    },
  },
  // Beartic – Resolute Claws: 60 more to a Pokémon-GX or Pokémon-EX.
  'sm8-62': { 'Resolute Claws': { run: (ctx) => void ctx.hit(gxOrEX(ctx.state.cards, ctx.defender) ? 120 : 60) } },
  // White Kyurem – Field Crush: the opponent's Stadium card in play discarded.
  'sm8-63': {
    'Field Crush': {
      run(ctx) {
        ctx.hit(30);
        if (stadiumInPlay(ctx.state)?.owner === ctx.opp.id) retireStadium(ctx.state);
      },
    },
  },
  // Toxapex – Venom Fever: on a Poisoned Defending Pokémon, 50 for each damage counter on it.
  'sm8-69': { 'Venom Fever': { run: (ctx) => void (ctx.defender.poison ? ctx.hit(50 * counters(ctx.defender)) : ctx.log("Venom Fever did nothing: your opponent's Active Pokémon isn't Poisoned.")) } },
  // Bruxish – Follow the Wound: 60 to one of the opponent's Benched Pokémon with damage counters.
  'sm8-70': {
    'Follow the Wound': {
      choices: (s): ChoiceSpec[] => {
        const options = benchedSlots(s.opponentBench).filter((i) => s.opponentBench[i]!.damage > 0);
        return options.length ? [{ kind: 'opponentBench', options, prompt: "Follow the Wound: 60 damage to which of your opponent's damaged Benched Pokémon?" }] : [];
      },
      run(ctx) {
        const slot = ctx.choices.benchSlot;
        if (slot === undefined || !ctx.opp.bench[slot]?.damage) return ctx.log('Follow the Wound did nothing.');
        ctx.damageBenched(ctx.opp, slot, 60);
      },
    },
  },
  // Electivire – Electrocharge: up to 2 Lightning Energy cards from the deck attached to it.
  'sm8-72': {
    Electrocharge: { run: (ctx) => void (ctx.me.deck.length && ctx.pend({ kind: 'pickFromDeck', source: 'Electrocharge', filter: 'typedEnergy', type: 'lightning', count: 2, optional: true, attachToActive: true })) },
  },
  // Lanturn – Salvage: 4 Item cards from the discard pile shuffled into the deck.
  'sm8-74': {
    Salvage: {
      choices(s): ChoiceSpec[] {
        const items = s.ownDiscard.filter((c) => isItemCard(s.cards, c));
        const n = Math.min(4, items.length);
        return n ? [{ kind: 'ownDiscard', min: n, max: n, options: items, prompt: `Salvage: choose ${n} Item card${n === 1 ? '' : 's'} to shuffle into your deck` }] : [];
      },
      run(ctx) {
        const picked = ctx.me.discard.filter((c) => ctx.choices.discardUids?.includes(c.uid) && isItemCard(ctx.state.cards, c));
        if (!picked.length) return ctx.log('Salvage did nothing.');
        ctx.me.discard = ctx.me.discard.filter((c) => !picked.includes(c));
        [ctx.me.deck, ctx.state.rngState] = shuffle([...ctx.me.deck, ...picked], ctx.state.rngState);
        ctx.log(`Salvage: shuffled ${picked.map((c) => nameOf(ctx, c)).join(', ')} into the deck.`);
      },
    },
  },
  // Raikou – Lost Voltage: 90 more with any Lightning Energy cards in the player's Lost Zone.
  'smp-SM150': { 'Lost Voltage': { run: (ctx) => void ctx.hit((ctx.me.lostZone ?? []).some((c) => energyCardOf(ctx.state.cards, c, 'lightning')) ? 120 : 30) } },
  // Pachirisu – Overshort: the Defending Pokémon's Pokémon Tools discarded first; if any were, 40 more and it's Paralyzed.
  'sm8-80': {
    Overshort: {
      run(ctx) {
        const defender = ctx.opp.active;
        const tools = defender ? (defender.attached ?? []).filter((a) => a.tool) : [];
        if (!defender || !tools.length || !reachesDefender(ctx)) return void ctx.hit(20);
        for (const t of tools) discardTool(ctx.state, ctx.opp, defender, t.card.uid);
        ctx.log(`Overshort: discarded ${tools.map((t) => nameOf(ctx, t.card)).join(' and ')}.`, ctx.opp.id);
        ctx.hit(60);
        ctx.inflict('paralyzed');
      },
    },
  },
  // Stunfisk – Flail: 10 for each damage counter on it.
  'sm8-83': { Flail: template('flail', 0, 'Flail', 10) },
  // Dedenne – Nuzzle Shot: 10 for each of the player's Pokémon with the Nuzzle attack, to one of the opponent's Benched Pokémon.
  'sm8-84': {
    'Nuzzle Shot': {
      choices: (s) => opponentBenchChoice(s, "Nuzzle Shot: choose one of your opponent's Benched Pokémon"),
      run(ctx) {
        const slot = ctx.choices.benchSlot;
        const n = withAttack(ctx, 'Nuzzle');
        if (slot === undefined || !ctx.opp.bench[slot] || !n) return ctx.log('Nuzzle Shot did nothing.');
        ctx.damageBenched(ctx.opp, slot, 10 * n);
      },
    },
  },
  // Zeraora-GX – Full Voltage-GX: 5 basic Energy cards from the discard pile attached to the player's Pokémon as they like.
  'sm8-86': {
    'Full Voltage-GX': {
      cpuGX: (s) => s.ownDiscard.filter((c) => isBasicEnergy(lookupCard(s.cards, c.defId))).length >= 3,
      run(ctx) {
        const n = Math.min(5, ctx.me.discard.filter((c) => isBasicEnergy(lookupCard(ctx.state.cards, c.defId))).length);
        if (n) ctx.pend({ kind: 'attachFromDiscard', source: 'Full Voltage-GX', count: n });
        else ctx.log('Full Voltage-GX: no basic Energy cards in the discard pile.');
      },
    },
  },
  // Xatu – Energy Gaze: the opponent's hand shown; 60 more with any Energy card in it.
  'sm8-88': {
    'Energy Gaze': {
      run(ctx) {
        if (ctx.handGuarded()) return void ctx.hit(30);
        ctx.log(`Energy Gaze: your opponent's hand is ${ctx.opp.hand.map((c) => nameOf(ctx, c)).join(', ') || 'empty'}.`);
        ctx.hit(ctx.opp.hand.some((c) => lookupCard(ctx.state.cards, c.defId).kind === 'energy') ? 90 : 30);
      },
    },
  },
  // Girafarig – Get Lost: 2 cards from the opponent's discard pile put in the Lost Zone.
  'sm8-94': {
    'Get Lost': {
      choices(s, c): ChoiceSpec[] {
        const pile = s.opponentDiscard ?? [];
        if (!pile.length) return [];
        const specs: ChoiceSpec[] = [{ kind: 'oppDiscard', options: pile, prompt: "Get Lost: choose a card from your opponent's discard pile to put in the Lost Zone" }];
        const rest = pile.filter((x) => x.uid !== c.oppDiscardUid);
        return c.oppDiscardUid === undefined || !rest.length ? specs : [...specs, { kind: 'eitherDiscard', options: rest, prompt: "Get Lost: and a second card from your opponent's discard pile" }];
      },
      run(ctx) {
        const uids = [ctx.choices.oppDiscardUid, ...(ctx.choices.discardUids ?? [])];
        const gone = ctx.opp.discard.filter((c) => uids.includes(c.uid));
        if (!gone.length) return ctx.log('Get Lost did nothing.');
        ctx.opp.discard = ctx.opp.discard.filter((c) => !gone.includes(c));
        (ctx.opp.lostZone ??= []).push(...gone);
        ctx.log(`Get Lost: ${gone.map((c) => nameOf(ctx, c)).join(' and ')} put in the Lost Zone.`, ctx.opp.id);
      },
    },
  },
  // Sableye – Quick Hunt: going first, usable on the first turn; any card from the deck.
  'sm8-96': {
    'Quick Hunt': { firstTurn: true, run: (ctx) => void (ctx.me.deck.length && ctx.pend({ kind: 'pickFromDeck', source: 'Quick Hunt', filter: 'any' })) },
  },
  // Giratina – Shadow Impact: 4 damage counters on one of the player's Pokémon.
  'smp-SM151': {
    'Shadow Impact': {
      choices: (s): ChoiceSpec[] => [{ kind: 'ownPokemon', options: targetsIn(s.attacker, s.ownBench), prompt: 'Shadow Impact: put 4 damage counters on which of your Pokémon?' }],
      run(ctx) {
        ctx.hit(130);
        const t = ctx.choices.ownTarget ?? 'active';
        const p = t === 'active' ? ctx.me.active : ctx.me.bench[t];
        if (!p) return;
        p.damage += 40;
        ctx.log(`Shadow Impact: 4 damage counters on ${pokemonName(ctx.state, p)}.`);
      },
    },
  },
  // Cofagrigus – Spirit Juggling: any number of the player's Benched Pokémon discarded, 30 more for each.
  'sm8-100': {
    'Spirit Juggling': {
      choices(s, c): ChoiceSpec[] {
        const bench = benchedSlots(s.ownBench);
        if (!bench.length) return [];
        const specs: ChoiceSpec[] = [{ kind: 'amount', options: Array.from({ length: bench.length + 1 }, (_, i) => i), prompt: 'Spirit Juggling: discard how many of your Benched Pokémon (30 more damage for each)?' }];
        return c.amount ? [...specs, { kind: 'ownBenchMany', count: c.amount, options: bench, prompt: `Spirit Juggling: choose ${c.amount} of your Benched Pokémon to discard` }] : specs;
      },
      run(ctx) {
        const slots = (ctx.choices.ownBenchSlots ?? []).filter((i) => ctx.me.bench[i]).slice(0, ctx.choices.amount ?? 0);
        for (const i of slots) {
          const p = ctx.me.bench[i]!;
          ctx.me.bench[i] = null;
          toDiscard(ctx.me, ...cardsOf(p));
          ctx.log(`Spirit Juggling: discarded ${pokemonName(ctx.state, p)} and all cards attached to it.`);
        }
        ctx.hit(10 + 30 * slots.length);
      },
    },
  },
  // Chandelure – Vortex of Pain: 20 for each damage counter on the opponent's Pokémon.
  'sm8-103': { 'Vortex of Pain': { run: (ctx) => void ctx.hit(20 * inPlay(ctx.opp).reduce((n, p) => n + counters(p), 0)) } },
  // Meloetta – Miracle Harmony: a coin for each of the player's Pokémon with the Sing attack; 10 for each heads to each of the
  // opponent's Pokémon.
  'sm8-104': {
    'Miracle Harmony': {
      run(ctx) {
        const heads = ctx.flips(withAttack(ctx, 'Sing'));
        if (!heads) return ctx.log('Miracle Harmony did nothing.');
        ctx.hit(10 * heads);
        for (const slot of benchedSlots(ctx.opp.bench)) ctx.damageBenched(ctx.opp, slot, 10 * heads);
      },
    },
  },
  // Nihilego – Nightcap: only while the opponent has exactly 2 Prize cards left; one of their Pokémon's attacks used as this attack.
  'sm8-106': {
    Nightcap: {
      blocked: (s) => (s.opponentPrizes === 2 ? null : 'Nightcap can be used only if your opponent has exactly 2 Prize cards left'),
      choices(s, c) {
        const sources = capSources(s);
        if (!sources.length) return [];
        const specs: ChoiceSpec[] = [{ kind: 'copySource', options: sources, prompt: "Nightcap: choose one of your opponent's Pokémon to use an attack of" }];
        const from = c.copyFrom !== undefined && sources.includes(c.copyFrom) ? pokemonOn(s.defender, s.opponentBench, c.copyFrom) : null;
        if (!from) return specs;
        const attacks = inPlayDef(s.cards, from).attacks;
        specs.push({ kind: 'copyAttack', of: c.copyFrom, options: attacks.flatMap((a, i) => (a.name === 'Nightcap' ? [] : [i])), prompt: `Choose one of ${inPlayDef(s.cards, from).name}'s attacks to use` });
        const copied = c.copyIndex !== undefined ? attacks[c.copyIndex] : undefined;
        const effect = copied && attackEffect(effectId(from), copied.name);
        if (effect?.choices) specs.push(...effect.choices(s, c));
        return specs;
      },
      run(ctx) {
        const from = ctx.choices.copyFrom !== undefined ? pokemonOn(ctx.opp.active, ctx.opp.bench, ctx.choices.copyFrom) : null;
        const copied = from && ctx.choices.copyIndex !== undefined ? inPlayDef(ctx.state.cards, from).attacks[ctx.choices.copyIndex] : undefined;
        if (!from || !copied || copied.name === 'Nightcap') return ctx.log('Nightcap had nothing to use.');
        ctx.log(`Nightcap uses ${copied.name}.`);
        ctx.useAttack(copied, effectId(from));
      },
    },
  },
  // Poipole – Eye Opener: the player looks at their face-down Prize cards.
  'sm8-107': {
    'Eye Opener': { run: (ctx) => void (ctx.me.prizes.length ? ctx.pend({ kind: 'lookOppDeck', source: 'Eye Opener', own: true, prizes: true, count: ctx.me.prizes.length }) : ctx.log('Eye Opener: you have no Prize cards.')) },
  },
  // Naganadel – Turning Point: 80 more with exactly 3 Prize cards left.
  'sm8-108': { 'Turning Point': { run: (ctx) => void ctx.hit(ctx.me.prizes.length === 3 ? 160 : 80) } },
  // Sudowoodo – Reply Strongly: 80 more if an attack damaged it while it was the Active Pokémon on the opponent's last turn.
  'sm8-110': {
    'Reply Strongly': {
      run(ctx) {
        const last = ctx.attacker.effects?.attackedOn;
        ctx.hit(last && last.turn === opponentsLastTurn(ctx.turn, ctx.opp.lastTurnPlayed) && last.damage > 0 ? 100 : 20);
      },
    },
  },
  // Hitmontop – Rapid Spin: as Celestial Storm Donphan's, 30.
  'sm8-113': { 'Rapid Spin': rapidSpin(30) },
  // Larvitar – Second Strike: 70 more against a Pokémon with 3 or more damage counters.
  'sm8-115': { 'Second Strike': { run: (ctx) => void ctx.hit(counters(ctx.defender) >= 3 ? 80 : 10) } },
  // Carbink – Diamond Gate: a Supporter card and a Stadium card from the deck, shown.
  'sm8-117': {
    'Diamond Gate': {
      run(ctx) {
        if (!ctx.me.deck.length) return ctx.log('Your deck is empty.');
        ctx.pend({ kind: 'pickFromDeck', source: 'Diamond Gate', filter: 'supporter', reveal: true, optional: true });
        askAfter(ctx, { kind: 'pickFromDeck', source: 'Diamond Gate', filter: 'stadium', reveal: true, optional: true });
      },
    },
  },
  // Alolan Meowth – Spoil the Fun: 60 more on the second player's first turn.
  'sm8-118': { 'Spoil the Fun': { run: (ctx) => void ctx.hit(ctx.turn === 2 ? 70 : 10) } },
  // Alolan Persian – Empty Threat: 30 less for each Energy attached to the opponent's Active Pokémon.
  'sm8-119': { 'Empty Threat': { run: (ctx) => void ctx.hit(Math.max(0, 90 - 30 * energyPool(ctx.defender, ctx.state.cards).length)) } },
  // Tyranitar-GX – Dusty Ruckus: 30 to each of the opponent's Benched Basic Pokémon.
  'sm8-121': {
    'Dusty Ruckus': {
      run(ctx) {
        ctx.hit(130);
        for (const slot of benchedSlots(ctx.opp.bench)) if (isBasicInPlay(inPlayDef(ctx.state.cards, ctx.opp.bench[slot]!))) ctx.damageBenched(ctx.opp, slot, 30);
      },
    },
  },
  // Forretress – Lost Blast: then it's put in the Lost Zone with its cards.
  'sm8-124': {
    'Lost Blast': {
      run(ctx) {
        ctx.hit(190);
        loseSelf(ctx);
      },
    },
  },
  // Scizor – Special Blow: 70 more against a Pokémon with a Special Energy attached.
  'sm8-126': { 'Special Blow': { run: (ctx) => void ctx.hit(ctx.defender.energy.some((e) => isSpecialEnergy(ctx.state.cards, e)) ? 130 : 60) } },
  // Dialga – Turn Back Time: an Evolved Defending Pokémon devolved, the top card into the opponent's hand.
  'sm8-127': {
    'Turn Back Time': {
      run(ctx) {
        ctx.hit(60);
        const defender = ctx.opp.active;
        if (!defender || defender.damage >= inPlayDef(ctx.state.cards, defender).hp || !isEvolved(ctx.state.cards, defender) || !reachesDefender(ctx)) return;
        devolveTop(ctx, ctx.opp, defender, 'hand');
      },
    },
  },
  // Durant – Mountain Munch: the top 2 cards of the opponent's deck discarded.
  'sm8-128': {
    'Mountain Munch': {
      run(ctx) {
        const top = ctx.opp.deck.splice(0, 2);
        toDiscard(ctx.opp, ...top);
        ctx.log(`Mountain Munch: discarded the top ${top.length} card${top.length === 1 ? '' : 's'} of the deck${top.length ? ` (${top.map((c) => nameOf(ctx, c)).join(', ')})` : ''}.`, ctx.opp.id);
      },
    },
  },
  // Alolan Ninetales-GX – Sublimation-GX: an Ultra Beast Defending Pokémon is Knocked Out.
  'sm8-132': {
    'Sublimation-GX': {
      cpuGX: (s) => isUltraBeast(inPlayDef(s.cards, s.defender)),
      run(ctx) {
        const defender = ctx.opp.active;
        if (!defender || !isUltraBeast(inPlayDef(ctx.state.cards, defender))) return ctx.log("Sublimation-GX did nothing: your opponent's Active Pokémon isn't an Ultra Beast.");
        if (!reachesDefender(ctx)) return;
        defender.damage = Math.max(defender.damage, inPlayDef(ctx.state.cards, defender).hp);
        ctx.log(`Sublimation-GX: ${pokemonName(ctx.state, defender)} is Knocked Out.`, ctx.opp.id);
      },
    },
  },
  // Wigglytuff – Charmed Slap: 70 more with a Pokémon Tool with "Fairy Charm" in its name attached.
  'sm8-134': { 'Charmed Slap': { run: (ctx) => void ctx.hit(toolsOf(ctx.state.cards, ctx.attacker).some((t) => t.name.includes('Fairy Charm')) ? 140 : 70) } },
  // Azumarill – Polka-Dot Search: any Energy cards among the top 8 attached to the player's Pokémon as they like; the rest shuffled back.
  'sm8-136': {
    'Polka-Dot Search': {
      run: (ctx) => void (ctx.me.deck.length && ctx.pend({ kind: 'pickFromTop', source: 'Polka-Dot Search', looked: ctx.me.deck.slice(0, 8).map((c) => c.uid), take: 8, basicEnergy: true, anyEnergy: true, anyTarget: true })),
    },
  },
  // Snubbull – Make a Mess: up to 2 Trainer cards discarded from the hand, 20 for each.
  'sm8-137': {
    'Make a Mess': {
      choices(s): ChoiceSpec[] {
        const n = Math.min(2, (s.ownHand ?? []).filter((c) => isTrainerCard(lookupCard(s.cards, c.defId))).length);
        return n ? [{ kind: 'amount', options: Array.from({ length: n + 1 }, (_, i) => n - i), prompt: 'Make a Mess: how many Trainer cards do you discard from your hand (20 damage each)?' }] : [];
      },
      run(ctx) {
        const trainers = ctx.me.hand.filter((c) => isTrainerCard(lookupCard(ctx.state.cards, c.defId)));
        const n = Math.min(ctx.choices.amount ?? 0, trainers.length, 2);
        ctx.hit(20 * n);
        if (!n) return;
        if (n === trainers.length || new Set(trainers.map((c) => c.defId)).size === 1) {
          const gone = trainers.slice(0, n);
          ctx.me.hand = ctx.me.hand.filter((c) => !gone.includes(c));
          toDiscard(ctx.me, ...gone);
          ctx.log(`Make a Mess: discarded ${gone.map((c) => nameOf(ctx, c)).join(', ')} from the hand.`);
        } else ctx.pend({ kind: 'discardFromHand', source: 'Make a Mess', count: n, only: 'trainer' });
      },
    },
  },
  // Granbull – All Out: 130 more with no cards in the hand.
  'sm8-138': { 'All Out': { run: (ctx) => void ctx.hit(ctx.me.hand.length ? 30 : 160) } },
  // Ralts – Beckon: as Phantom Forces Kirlia's.
  'sm8-139': { Beckon: same(() => XY8['xy8-69']?.Beckon) },
  // Gardevoir – Sensitive Ray: 90 more if the player played a Supporter card this turn.
  'sm8-141': { 'Sensitive Ray': { run: (ctx) => void ctx.hit(ctx.me.supporterTurn === ctx.turn ? 160 : 70) } },
  // Carbink – Wonder Ray: no effect of attacks, damage too, by Pokémon with an Ability on it during the opponent's next turn.
  'sm8-143': {
    'Wonder Ray': {
      run(ctx) {
        ctx.hit(30);
        (ctx.attacker.effects ??= {}).abilityProof = ctx.turn + 1;
        ctx.log(`Every effect of attacks, damage too, by Pokémon with an Ability is prevented on ${ctx.attackerDef.name} during your opponent's next turn.`);
      },
    },
  },
  // Shiinotic – Dream's Touch: an Asleep Defending Pokémon's Energy shuffled into the opponent's deck.
  'sm8-148': {
    'Dream’s Touch': {
      run(ctx) {
        ctx.hit(50);
        const defender = ctx.opp.active;
        if (!defender || defender.condition !== 'asleep' || !energyCards(defender).length || !reachesDefender(ctx) || !energyCanGo(ctx, defender)) return;
        const gone = energyCards(defender);
        defender.energy = defender.energy.filter((e) => !gone.includes(e));
        [ctx.opp.deck, ctx.state.rngState] = shuffle([...ctx.opp.deck, ...gone.map(cleanCard)], ctx.state.rngState);
        ctx.log(`Dream's Touch: ${gone.length} Energy card${gone.length === 1 ? '' : 's'} shuffled into the deck.`, ctx.opp.id);
      },
    },
  },
  // Mimikyu-GX – Dream Fear-GX: one of the opponent's Benched Pokémon and its cards shuffled into their deck.
  'sm8-149': {
    'Dream Fear-GX': {
      cpuGX: (s) => s.opponentBench.some((p) => versusGX(s, p)),
      choices: (s) => opponentBenchChoice(s, "Dream Fear-GX: choose one of your opponent's Benched Pokémon to shuffle into their deck"),
      run(ctx) {
        const slot = ctx.choices.benchSlot;
        const p = slot === undefined ? null : ctx.opp.bench[slot];
        if (!p) return ctx.log('Dream Fear-GX did nothing.');
        if (ctx.canAffect(ctx.opp, p)) shuffleIntoDeck(ctx, ctx.opp, p);
      },
    },
  },
  // Tapu Fini – Dream Away: heads, the opponent's Active Pokémon and its cards shuffled into their deck.
  'sm8-151': {
    'Dream Away': {
      run(ctx) {
        if (!ctx.flip()) return;
        const defender = ctx.opp.active;
        if (defender && reachesDefender(ctx)) shuffleIntoDeck(ctx, ctx.opp, defender);
      },
    },
  },
  // Chansey – Sympathetic Slap: nothing if the Defending Pokémon already has damage counters.
  'sm8-152': { 'Sympathetic Slap': { run: (ctx) => void (ctx.defender.damage > 0 ? ctx.log('Sympathetic Slap did nothing.') : ctx.hit(100)) } },
  // Smeargle – Stunning Likeness: the effect of a Supporter card in the opponent's hand may be used as the attack's (Portrait's question).
  'sm8-157': {
    'Stunning Likeness': {
      run(ctx) {
        if (ctx.handGuarded()) return;
        ctx.pend({ kind: 'supernatural', source: 'Stunning Likeness' });
      },
    },
  },
  // Miltank – Milk Cannon: 60 for each Moomoo Milk card revealed from the hand.
  'sm8-158': {
    'Milk Cannon': {
      choices(s): ChoiceSpec[] {
        const n = (s.ownHand ?? []).filter((c) => lookupCard(s.cards, c.defId).name === 'Moomoo Milk').length;
        return n ? [{ kind: 'amount', options: Array.from({ length: n + 1 }, (_, i) => n - i), prompt: 'Milk Cannon: reveal how many Moomoo Milk cards (60 damage each)?' }] : [];
      },
      run(ctx) {
        const n = Math.min(ctx.choices.amount ?? 0, ctx.me.hand.filter((c) => nameOf(ctx, c) === 'Moomoo Milk').length);
        if (n) ctx.log(`Milk Cannon: revealed ${n} Moomoo Milk card${n === 1 ? '' : 's'}.`);
        ctx.hit(60 * n);
      },
    },
  },
  // Lugia-GX – Lost Purge-GX: the opponent's Active Pokémon and its cards put in the Lost Zone.
  'sm8-159': {
    'Lost Purge-GX': {
      cpuGX: (s) => versusGX(s, s.defender),
      run(ctx) {
        const defender = ctx.opp.active;
        if (defender && reachesDefender(ctx)) toLostZone(ctx, ctx.opp, defender);
      },
    },
  },
  // Ho-Oh – Rainbow Burn: 30 more for each type of basic Energy attached to it.
  'sm8-160': {
    'Rainbow Burn': {
      run(ctx) {
        const types = new Set(basicEnergyOn(ctx.state.cards, ctx.attacker).map((e) => energyProvided(e, ctx.state.cards).type));
        ctx.hit(30 + 30 * types.size);
      },
    },
  },
  // Kecleon – Tongue Smack: 50 more against an Evolution Pokémon.
  'sm8-161': { 'Tongue Smack': { run: (ctx) => void ctx.hit(isEvolved(ctx.state.cards, ctx.defender) ? 60 : 10) } },
  // Toucannon – Giganticannon: nothing if it evolved this turn.
  'sm8-166': {
    Giganticannon: {
      run(ctx) {
        if (ctx.attacker.playedTurn === ctx.turn && ctx.attacker.evolvedFrom.length) return ctx.log('Giganticannon did nothing: Toucannon evolved this turn.');
        ctx.hit(160);
      },
    },
  },
};

