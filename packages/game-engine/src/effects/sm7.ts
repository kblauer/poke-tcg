// Celestial Storm (sm7) attack effects, by card id and attack name: the ones the shared wordings (ex-templates.ts, read through
// smWording) and the word-for-word reprints (bw-reprints.ts) don't play. Cards that reprint an SM Black Star Promo word for
// word are keyed on the promo, their first print (Manectric SM130, Celesteela SM131, Delcatty SM132, Salamence SM140), as
// sm4's were; the full arts and secret rares play as sm7's own cards (bw-reprints.ts).
// From older cards: Growth plays as Aquapolis Weepinbell's, Surprising Pattern as Cyber Crush (Porygon-Z), Flaming Honk as
// Burning Roar (Entei), Captivating Salsa as Entangling Control with Burned, Feint Attack as the shared wording's with 50,
// Draw for Everybody as Song of Echoes (Altaria), Breakdown as EX FireRed & LeafGreen Mr. Mime ex's, Endure and Bide as
// Seedot's Bide (Fates Collide), Deflecting Splash as Crystal Ray (Glaceon-EX), Screech as Kricketune's with 20, Spear Dive as
// Dig Under (Alolan Dugtrio), Blaze Out-GX as Dark Call-GX (an amount, the user's), Tomb Hunt-GX as Hollow Hunt-GX with its CPU
// rule, Perish Dream's Knock Out as Doom Desire's (delayed), Bawl's lock as Pitch-Dark (no Trainer cards), Slack Off and Critical
// Move's lock as Slack Off (Slowbro-EX), Critical Move's "an Energy" as an amount (Gen 6's ruling, the user's).
// From the text, agreed with the user (2026-12-15): Spider Trap's switch is the player's choice ("you may"), then whichever Pokémon
// is Active is Asleep and Poisoned; Captivating Salsa does nothing with no Benched Pokémon; Pheromone Catch reads the attack
// the player's Pokémon used last (PlayerState.attackedWith): Pheromone Signals of an Illumise card, on their last turn; Cold
// Crush-GX discards every Energy card from both Active Pokémon (the attacker's first); Wave Swallower heals after its damage;
// Even Game finds up to as many Basic Pokémon as the opponent has Benched Pokémon, as many as there's room for; Crush and
// Burn-GX's "any amount" is any of the Energy cards on the player's Pokémon, 50 more for each card; Zappy Pom-Poms and Dust
// Devil hit the attacker itself too when it is one of the Pokémon named (its own Weakness and Resistance, hgss4's
// ownActiveDamage); Mirror Step's "same name" is namesMatch either way (a ◇ Pokémon is its Pokémon, the user's); Sandy
// Fear-GX shows the top 13 cards of the opponent's deck and the player discards their Pokémon one at a time, as many as they
// like (the `sandyFear` question), then 60 for each card to the Active Pokémon and the rest shuffled back; Chuck Away discards
// the cards first (how many asked before the attack, which when they differ after it), Beat Up flips for every Pokémon the
// player has in play (the attacker too); Trample flips the opponent's Benched Pokémon first; Miraculous Spin counts Steven's
// Resolve by name; Steelworks' Metal Energy cards (basic or Special) go to one Pokémon picked before the attack; Moon Raker
// costs one Metal Energy while both players' Prize cards left add up to 6; Dreamy Mist attaches one basic Energy card (the
// player's pick) to each Basic Benched Dragon Pokémon, while any are left; Dragon Fleet counts Evolution Pokémon (isEvolved);
// Dragon Break counts basic Grass and basic Lightning Energy cards on all the player's Pokémon; Strike and Run's switch is
// offered only when a Pokémon was put onto the Bench (pickFromDeck's `thenMaySwitch`); Ditch and Draw discards any number of
// cards one at a time, then draws up to 5 (discardFromHand's `drawUntil`); Bawl can be used only on turn 2 (the second
// player's first turn); Den of Iniquity-GX shuffles away the Pokémon picked, Active or Benched.
// The CPUs' GX rules (AttackEffect's `cpuGX`; agreed with the user, 2026-12-15): Den of Iniquity-GX when one of the opponent's
// Pokémon is a Pokémon-GX or Pokémon-EX, Blaze Out-GX as Dark Call-GX, Cold Crush-GX when the opponent's Active Pokémon has 3
// or more Energy and more than its own, Life Trick-GX with 100 damage or more on it, Tomb Hunt-GX as Hollow Hunt-GX, Item
// Maniac-GX and Tempest-GX with 2 cards or fewer in the hand. Crush and Burn-GX, Cross-Cut-GX, Assembly-GX and Sandy Fear-GX
// do damage: the usual GX rule (gxWorthIt).
import { ATTACK_TEMPLATES } from './ex-templates.js';
import type { AttackContext, AttackEffect, AttackSituation, ChoiceSpec } from '../attacks.js';
import { hasType, isBasicEnergy, isBasicInPlay, isPokemonCard, isPokemonGX, lookupCard, namesMatch, type CardLibrary } from '../cards.js';
import { energyPool, PRIZE_COUNT, type InPlayPokemon, type Target } from '../engine.js';
import { pokemonPower } from '../powers.js';
import { shuffle } from '../rng.js';
import { activeStadium, benchRoom, inPlayDef, isEvolved, pokemonName, toDiscard } from '../status.js';
import { template } from './bw2.js';
import { askAfter, basicEnergyOn, benchedSlots, discardOwn, energyCardOf, energyCards, headsUntilTails, inPlay, opponentBenchChoice, opponentSwitches, opponentTargets, same } from './common.js';
import { shuffleIntoDeck } from './dp1.js';
import { ECARD2 } from './ecard2.js';
import { EX6 } from './ex6.js';
import { ownActiveDamage } from './hgss4.js';
import { reachesDefender } from './neo3.js';
import { trainerEffect } from './index.js';
import { healUpTo } from './si1.js';
import { darkCall, SM1 } from './sm1.js';
import { XY11 } from './xy11.js';
import { XY6 } from './xy6.js';
import { XY7 } from './xy7.js';

/** A Pokémon-GX or Pokémon-EX. */
const gxOrEX = (cards: CardLibrary, p: InPlayPokemon) => isPokemonGX(inPlayDef(cards, p)) || !!inPlayDef(cards, p).pokemonEX;

/** Damage counters on a Pokémon. */
const counters = (p: InPlayPokemon) => Math.floor(p.damage / 10);

/** HP left. */
const hpLeft = (cards: CardLibrary, p: InPlayPokemon) => inPlayDef(cards, p).hp - p.damage;

/** Damage to the attacker's own Pokémon: the Active one (itself) with its Weakness and Resistance, a Benched one without. */
function damageOwn(ctx: AttackContext, t: Target, amount: number) {
  if (t === 'active') ctx.selfDamage(ownActiveDamage(ctx, amount));
  else ctx.damageBenched(ctx.me, t, amount);
}

/** Damage to every Pokémon in play that `fits`, both players' (Zappy Pom-Poms, Dust Devil): the Benched ones without Weakness and Resistance. */
function damageEach(ctx: AttackContext, amount: number, fits: (p: InPlayPokemon) => boolean) {
  if (fits(ctx.defender)) ctx.hit(amount);
  ctx.opp.bench.forEach((p, i) => p && fits(p) && ctx.damageBenched(ctx.opp, i, amount));
  if (ctx.me.active && fits(ctx.me.active)) damageOwn(ctx, 'active', amount);
  ctx.me.bench.forEach((p, i) => p && fits(p) && damageOwn(ctx, i, amount));
}

/**
 * The Sun & Moon series' Rapid Spin (Donphan, Hitmontop): the attacker switches with a Benched Pokémon (its player's pick before
 * the attack); if it does, the opponent switches their Active Pokémon with one of their Benched Pokémon.
 */
export const rapidSpin = (damage: number): AttackEffect => ({
  choices: (s): ChoiceSpec[] => (benchedSlots(s.ownBench).length ? [{ kind: 'ownBench', options: benchedSlots(s.ownBench), prompt: `Rapid Spin: switch ${inPlayDef(s.cards, s.attacker).name} with which of your Benched Pokémon?` }] : []),
  run(ctx) {
    ctx.hit(damage);
    const slot = ctx.choices.ownBenchSlot;
    ctx.after(() => {
      const before = ctx.me.active;
      if (slot === undefined || !ctx.me.bench[slot]) return;
      ctx.switchOwn(slot);
      if (ctx.me.active !== before && ctx.opp.active) opponentSwitches(ctx, 'Rapid Spin');
    });
  },
});

/** The CPUs' rule for a GX attack that refills the hand: with 2 cards or fewer in it. */
const smallHand = (s: AttackSituation) => (s.ownHand?.length ?? 99) <= 2;

export const SM7: Record<string, Record<string, AttackEffect>> = {
  // Weepinbell – Growth: as Aquapolis Weepinbell's: up to 2 Grass Energy cards from the hand to it.
  'sm7-2': { Growth: same(() => ECARD2['ecard2-65']?.Growth) },
  // Ariados – Spider Trap: one of the opponent's Benched Pokémon may be switched in; the Active Pokémon is then Asleep and Poisoned.
  'sm7-6': {
    'Spider Trap': {
      choices(s): ChoiceSpec[] {
        const options = benchedSlots(s.opponentBench);
        return options.length ? [{ kind: 'opponentBench', options: [-1, ...options], optional: true, prompt: "Spider Trap: you may choose one of your opponent's Benched Pokémon to switch in" }] : [];
      },
      run(ctx) {
        const slot = ctx.choices.benchSlot;
        if (slot !== undefined && slot >= 0 && ctx.opp.bench[slot]) ctx.switchDefender(slot, { protectedToo: true });
        ctx.inflict('asleep');
        ctx.inflict('poisoned');
      },
    },
  },
  // Seedot – Harden: no damage of 40 or less to it during the opponent's next turn.
  'sm7-11': { Harden: same(() => ATTACK_TEMPLATES.harden?.make(0, ['40'], 'Harden')) },
  // Nuzleaf – Clear the Room: a Supporter card from the opponent's hand, shuffled into their deck.
  'sm7-13': {
    'Clear the Room': { run: (ctx) => void (ctx.opp.hand.length ? ctx.pend({ kind: 'oppHandTrainer', source: 'Clear the Room', filter: 'supporter' }) : ctx.log("Your opponent's hand is empty.")) },
  },
  // Shiftry-GX – Den of Iniquity-GX: one of the opponent's Pokémon and its cards shuffled into their deck.
  'sm7-14': {
    'Den of Iniquity-GX': {
      cpuGX: (s) => [s.defender, ...s.opponentBench].some((p) => !!p && gxOrEX(s.cards, p)),
      choices: (s) => opponentTargets(s, "Den of Iniquity-GX: choose one of your opponent's Pokémon to shuffle into their deck"),
      run(ctx) {
        const t = ctx.choices.oppTarget ?? 'active';
        const p = t === 'active' ? ctx.opp.active : ctx.opp.bench[t];
        if (!p) return ctx.log('Den of Iniquity-GX did nothing.');
        if (t === 'active' ? !reachesDefender(ctx) : !ctx.canAffect(ctx.opp, p)) return;
        shuffleIntoDeck(ctx, ctx.opp, p);
      },
    },
  },
  // Masquerain – Surprising Pattern: as Cyber Crush (Porygon-Z): every Special Energy on the opponent's Pokémon discarded.
  'sm7-16': { 'Surprising Pattern': same(() => XY7['xy7-66']?.['Cyber Crush']) },
  // Volbeat – Pheromone Catch: 100 more if the player's Illumise used Pheromone Signals on their last turn.
  'sm7-17': {
    'Pheromone Catch': {
      run(ctx) {
        const last = ctx.me.attackedWith;
        const signalled = !!last && last.turn === ctx.turn - 2 && last.attack.name === 'Pheromone Signals' && namesMatch(lookupCard(ctx.state.cards, last.source).name, 'Illumise');
        ctx.hit(signalled ? 120 : 20);
      },
    },
  },
  // Cacturne – Feint Attack: 50 to one of the opponent's Pokémon, nothing on it changing the damage.
  'sm7-20': { 'Feint Attack': template('feintAttack', 0, 'Feint Attack', 50) },
  // Blaziken-GX – Blaze Out-GX: as Dark Call-GX, 2 Energy (an amount) from the opponent's Pokémon.
  'sm7-28': { 'Blaze Out-GX': darkCall('Blaze Out-GX') },
  // Torkoal – Flaming Honk: as Burning Roar (Entei): the top 4 cards discarded, the Fire Energy cards among them attached as the player likes.
  'sm7-29': {
    'Flaming Honk': {
      run(ctx) {
        ctx.hit(30);
        const top = ctx.me.deck.splice(0, 4);
        if (!top.length) return ctx.log('The deck is empty.');
        const fire = top.filter((c) => energyCardOf(ctx.state.cards, c, 'fire'));
        toDiscard(ctx.me, ...top.filter((c) => !fire.includes(c)));
        ctx.log(`Discarded ${top.map((c) => lookupCard(ctx.state.cards, c.defId).name).join(', ')} from the top of the deck.`);
        if (fire.length) ctx.pend({ kind: 'distributeEnergy', source: 'Flaming Honk', cards: fire, any: true });
      },
    },
  },
  // Oricorio – Captivating Salsa: one of the opponent's Benched Pokémon switched in, Burned and Confused.
  'sm7-30': {
    'Captivating Salsa': {
      choices: (s) => opponentBenchChoice(s, "Captivating Salsa: choose one of your opponent's Benched Pokémon to switch in"),
      run(ctx) {
        const slot = ctx.choices.benchSlot;
        if (slot === undefined || !ctx.opp.bench[slot]) return ctx.log('Captivating Salsa did nothing.');
        ctx.switchDefender(slot, { protectedToo: true });
        ctx.inflict('burned');
        ctx.inflict('confused');
      },
    },
  },
  // Articuno-GX – Cold Crush-GX: every Energy card on both Active Pokémon discarded.
  'sm7-31': {
    'Cold Crush-GX': {
      cpuGX: (s) => energyPool(s.defender, s.cards).length >= 3 && energyPool(s.defender, s.cards).length > energyPool(s.attacker, s.cards).length,
      run(ctx) {
        discardOwn(ctx, energyCards(ctx.attacker));
        const defender = ctx.opp.active;
        if (defender) for (const e of energyCards(defender)) ctx.discardDefenderEnergy(e.uid);
      },
    },
  },
  // Ludicolo – Circular Steps: 10 more for each other Pokémon in play, both players'.
  'sm7-38': { 'Circular Steps': { run: (ctx) => void ctx.hit(70 + 10 * (inPlay(ctx.me).length + inPlay(ctx.opp).length - 1)) } },
  // Wailmer – Wave Swallower: coins until tails, 50 healed from it for each heads.
  'sm7-39': {
    'Wave Swallower': {
      run(ctx) {
        ctx.hit(50);
        const heads = headsUntilTails(ctx);
        if (heads) healUpTo(ctx, ctx.me, ctx.attacker, 50 * heads);
      },
    },
  },
  // Wailord – Dwindling Wave: 40 less for each damage counter on it.
  'sm7-40': { 'Dwindling Wave': { run: (ctx) => void ctx.hit(Math.max(0, 200 - 40 * counters(ctx.attacker))) } },
  // Huntail – Dangerous Bite: 80 more against a Basic Pokémon.
  'sm7-42': { 'Dangerous Bite': { run: (ctx) => void ctx.hit(isBasicInPlay(ctx.defenderDef) ? 120 : 40) } },
  // Gorebyss – Deflecting Splash: no damage to it from Evolution Pokémon's attacks during the opponent's next turn (as Crystal Ray).
  'sm7-43': {
    'Deflecting Splash': {
      run(ctx) {
        ctx.hit(30);
        (ctx.attacker.effects ??= {}).evolvedDamageProof = ctx.turn + 1;
        ctx.log(`Damage done to ${ctx.attackerDef.name} by attacks from Evolution Pokémon is prevented during your opponent's next turn.`);
      },
    },
  },
  // Luvdisc – Even Game: up to as many Basic Pokémon from the deck onto the Bench as the opponent has Benched Pokémon.
  'sm7-44': {
    'Even Game': {
      run(ctx) {
        const n = Math.min(benchedSlots(ctx.opp.bench).length, benchRoom(ctx.me, ctx.state.cards, activeStadium(ctx.state)?.card));
        if (n && ctx.me.deck.length) ctx.pend({ kind: 'pickFromDeck', source: 'Even Game', filter: 'basic', toBench: true, count: n, optional: true });
        else ctx.log('Even Game did nothing.');
      },
    },
  },
  // Electrode-GX – Crush and Burn-GX: any of the Energy cards on the player's Pokémon discarded, 50 more for each.
  'sm7-48': {
    'Crush and Burn-GX': {
      choices(s): ChoiceSpec[] {
        const options = [s.attacker, ...s.ownBench].flatMap((p) => (p ? energyCards(p) : []));
        return options.length ? [{ kind: 'ownEnergyAny', options, prompt: 'Crush and Burn-GX: discard any Energy from your Pokémon (50 more damage for each card)' }] : [];
      },
      run(ctx) {
        const uids = new Set(ctx.choices.energyUids ?? []);
        let discarded = 0;
        for (const p of inPlay(ctx.me)) {
          const gone = energyCards(p).filter((e) => uids.has(e.uid));
          if (!gone.length) continue;
          discarded += gone.length;
          p.energy = p.energy.filter((e) => !gone.includes(e));
          toDiscard(ctx.me, ...gone);
          ctx.log(`Discarded ${gone.length} Energy card${gone.length === 1 ? '' : 's'} from ${pokemonName(ctx.state, p)}.`);
        }
        ctx.hit(30 + 50 * discarded);
      },
    },
  },
  // Manectric – Double Charge: up to 2 basic Energy cards from the hand to one of the player's Benched Pokémon, if they like.
  'smp-SM130': {
    'Double Charge': {
      choices(s): ChoiceSpec[] {
        const options = benchedSlots(s.ownBench);
        return options.length && (s.ownHand ?? []).some((c) => isBasicEnergy(lookupCard(s.cards, c.defId))) ? [{ kind: 'ownBench', options: [-1, ...options], optional: true, prompt: 'Double Charge: you may choose one of your Benched Pokémon to attach up to 2 basic Energy cards from your hand to' }] : [];
      },
      run(ctx) {
        ctx.hit(40);
        const slot = ctx.choices.ownBenchSlot;
        if (slot === undefined || slot < 0 || !ctx.me.bench[slot] || !ctx.me.hand.some((c) => isBasicEnergy(lookupCard(ctx.state.cards, c.defId)))) return;
        ctx.pend({ kind: 'attachFromHand', source: 'Double Charge', count: 2, basic: true, target: slot });
      },
    },
  },
  // Plusle – Draw for Everybody: as Song of Echoes (Altaria): the hand shuffled into the deck, a card drawn for each Benched Pokémon.
  'sm7-53': { 'Draw for Everybody': same(() => XY6['xy6-53']?.['Song of Echoes']) },
  // Minun – Ditch and Draw: any number of cards discarded from the hand, then cards drawn until there are 5.
  'sm7-54': {
    'Ditch and Draw': {
      run(ctx) {
        if (!ctx.me.hand.length) return ctx.draw(5);
        ctx.pend({ kind: 'discardFromHand', source: 'Ditch and Draw', count: ctx.me.hand.length, upTo: true, drawUntil: 5 });
      },
    },
  },
  // Oricorio – Zappy Pom-Poms: 30 to each Pokémon-GX and Pokémon-EX, both players'.
  'sm7-55': { 'Zappy Pom-Poms': { run: (ctx) => damageEach(ctx, 30, (p) => gxOrEX(ctx.state.cards, p)) } },
  // Mr. Mime-GX – Breakdown: as Mr. Mime ex's: a damage counter on the opponent's Active Pokémon for each card in their hand.
  // Life Trick-GX: all its damage healed.
  'sm7-56': {
    Breakdown: same(() => EX6['ex6-111']?.Breakdown),
    'Life Trick-GX': { cpuGX: (s) => s.attacker.damage >= 100, run: (ctx) => ctx.heal('all') },
  },
  // Swalot – Swallow Up: 80 more if the opponent's Active Pokémon has less HP left than it, before the damage.
  'sm7-58': { 'Swallow Up': { run: (ctx) => void ctx.hit(hpLeft(ctx.state.cards, ctx.defender) < hpLeft(ctx.state.cards, ctx.attacker) ? 120 : 40) } },
  // Grumpig – Mirror Step: 70 more if one of the opponent's Pokémon has the same name as one of the player's.
  'sm7-60': {
    'Mirror Step': {
      run(ctx) {
        const names = inPlay(ctx.me).map((p) => inPlayDef(ctx.state.cards, p).name);
        const mirrored = inPlay(ctx.opp).some((p) => names.some((n) => namesMatch(inPlayDef(ctx.state.cards, p).name, n) || namesMatch(n, inPlayDef(ctx.state.cards, p).name)));
        ctx.hit(mirrored ? 80 : 10);
      },
    },
  },
  // Banette – Enemy Show: a damage counter for each of the opponent's Pokémon in play, on their Pokémon as the player likes.
  'sm7-65': {
    'Enemy Show': {
      run(ctx) {
        const n = inPlay(ctx.opp).length;
        if (n) ctx.pend({ kind: 'placeCounters', source: 'Enemy Show', count: n, active: true });
      },
    },
  },
  // Banette-GX – Shadow Chant: 10 more for each Supporter card in the discard pile, at most 100 more. Tomb Hunt-GX: as Hollow Hunt-GX.
  'sm7-66': {
    'Shadow Chant': {
      run(ctx) {
        const supporters = ctx.me.discard.filter((c) => lookupCard(ctx.state.cards, c.defId).kind === 'trainer' && !!trainerEffect(c.defId)?.supporter).length;
        ctx.hit(30 + Math.min(100, 10 * supporters));
      },
    },
    'Tomb Hunt-GX': {
      cpuGX: (s) => SM1['smp-SM37']?.['Hollow Hunt-GX']?.cpuGX?.(s) ?? false,
      run: (ctx) => void (ctx.me.discard.length && ctx.pend({ kind: 'discardToHand', source: 'Tomb Hunt-GX', count: 3, filter: 'any', exact: true })),
    },
  },
  // Deoxys – Spear Dive: as Dig Under: 50 to one of the opponent's Pokémon, without Weakness or Resistance.
  'sm7-69': { 'Spear Dive': same(() => SM1['sm1-87']?.['Dig Under']) },
  // Onix – Screech: attacks do 20 more to the Defending Pokémon during the player's next turn (as Kricketune's).
  'sm7-71': {
    Screech: {
      run(ctx) {
        ctx.affectDefender((e) => {
          e.exposed = { amount: 20, turn: ctx.turn + 2 };
          ctx.log(`Attacks do 20 more damage to ${ctx.defenderDef.name} during your next turn.`);
        });
      },
    },
  },
  // Phanpy – Endure; Meditite – Bide: as Seedot's Bide (Fates Collide).
  'sm7-72': { Endure: same(() => XY11['xy11-9']?.Bide) },
  'sm7-76': { Bide: same(() => XY11['xy11-9']?.Bide) },
  // Donphan – Flail: 10 for each damage counter on it. Rapid Spin: it switches with a Benched Pokémon; if it does, the opponent
  // switches their Active Pokémon with one of their Benched Pokémon.
  'sm7-73': {
    Flail: { run: (ctx) => void ctx.hit(10 * counters(ctx.attacker)) },
    'Rapid Spin': rapidSpin(50),
  },
  // Pupitar – Dust Devil: 20 to each Pokémon that isn't a Fighting Pokémon, both players'.
  'sm7-75': { 'Dust Devil': { run: (ctx) => damageEach(ctx, 20, (p) => !hasType(inPlayDef(ctx.state.cards, p), 'fighting')) } },
  // Medicham – Strike of Enlightenment: 160 more with 30 HP or less left.
  'sm7-77': { 'Strike of Enlightenment': { run: (ctx) => void ctx.hit(hpLeft(ctx.state.cards, ctx.attacker) <= 30 ? 170 : 10) } },
  // Claydol – Miraculous Spin: 40 for each Steven's Resolve in the discard pile.
  'sm7-79': { 'Miraculous Spin': { run: (ctx) => void ctx.hit(40 * ctx.me.discard.filter((c) => /^Steven[’']s Resolve$/.test(lookupCard(ctx.state.cards, c.defId).name)).length) } },
  // Palossand-GX – Sandy Fear-GX: of the top 13 cards of the opponent's deck, any of the Pokémon discarded, 60 for each (sandyFear).
  'sm7-82': {
    'Sandy Fear-GX': {
      run(ctx) {
        const looked = ctx.opp.deck.slice(0, 13);
        if (looked.some((c) => isPokemonCard(lookupCard(ctx.state.cards, c.defId)))) return ctx.pend({ kind: 'sandyFear', source: 'Sandy Fear-GX', looked: looked.map((c) => c.uid) });
        ctx.log(`Sandy Fear-GX: looked at the top ${looked.length} cards of your opponent's deck: no Pokémon.`);
        [ctx.opp.deck, ctx.state.rngState] = shuffle(ctx.opp.deck, ctx.state.rngState);
      },
    },
  },
  // Alolan Rattata – Call for the Boss: Alolan Raticate or Alolan Raticate-GX from the deck, shown.
  'sm7-84': {
    'Call for the Boss': { run: (ctx) => void (ctx.me.deck.length && ctx.pend({ kind: 'pickFromDeck', source: 'Call for the Boss', filter: 'named', name: ['Alolan Raticate', 'Alolan Raticate-GX'], reveal: true, optional: true })) },
  },
  // Alolan Raticate-GX – Chuck Away: up to 2 cards discarded from the hand, 40 for each. Item Maniac-GX: up to 6 Item cards from the deck, shown.
  'sm7-85': {
    'Chuck Away': {
      choices(s): ChoiceSpec[] {
        const n = Math.min(2, s.ownHand?.length ?? 0);
        return n ? [{ kind: 'amount', options: Array.from({ length: n + 1 }, (_, i) => n - i), prompt: 'Chuck Away: how many cards do you discard from your hand (40 damage each)?' }] : [];
      },
      run(ctx) {
        const n = Math.min(ctx.choices.amount ?? 0, ctx.me.hand.length, 2);
        ctx.hit(40 * n);
        if (!n) return;
        if (n === ctx.me.hand.length || new Set(ctx.me.hand.map((c) => c.defId)).size === 1) {
          const gone = ctx.me.hand.slice(0, n);
          ctx.me.hand = ctx.me.hand.filter((c) => !gone.includes(c));
          toDiscard(ctx.me, ...gone);
          ctx.log(`Discarded ${gone.map((c) => lookupCard(ctx.state.cards, c.defId).name).join(', ')} from the hand.`);
        } else ctx.pend({ kind: 'discardFromHand', source: 'Chuck Away', count: n });
      },
    },
    'Item Maniac-GX': {
      cpuGX: smallHand,
      run: (ctx) => void (ctx.me.deck.length && ctx.pend({ kind: 'pickFromDeck', source: 'Item Maniac-GX', filter: 'item', count: 6, reveal: true, optional: true })),
    },
  },
  // Sneasel – Beat Up: a coin for each of the player's Pokémon in play, 30 for each heads.
  'sm7-86': { 'Beat Up': { run: (ctx) => void ctx.hit(30 * ctx.flips(inPlay(ctx.me).length)) } },
  // Tyranitar – Trample: a coin for each Benched Pokémon, both players'; 60 to it on heads, without Weakness or Resistance.
  'sm7-87': {
    Trample: {
      run(ctx) {
        ctx.hit(120);
        for (const side of [ctx.opp, ctx.me]) for (const slot of benchedSlots(side.bench)) if (ctx.flip()) ctx.damageBenched(side, slot, 60);
      },
    },
  },
  // Scizor-GX – Cross-Cut-GX: 100 more against an Evolution Pokémon.
  'sm7-90': { 'Cross-Cut-GX': { run: (ctx) => void ctx.hit(isEvolved(ctx.state.cards, ctx.defender) ? 200 : 100) } },
  // Mawile – Mining: an Item card from the deck, shown; a Pokémon Tool may be attached instead (as EX Crystal Guardians Mawile's).
  // Bite Off: 30 more against a Pokémon-GX or Pokémon-EX, before Weakness and Resistance.
  'sm7-91': {
    Mining: { run: (ctx) => void (ctx.me.deck.length && ctx.pend({ kind: 'pickFromDeck', source: 'Mining', filter: 'item', reveal: true, toolMayAttach: true, optional: true })) },
    'Bite Off': { run: (ctx) => void ctx.hit(gxOrEX(ctx.state.cards, ctx.defender) ? 50 : 20) },
  },
  // Registeel – Silver Fist: 60 more against a Pokémon that has an Ability.
  'sm7-96': { 'Silver Fist': { run: (ctx) => void ctx.hit(!!ctx.defenderDef.power && !!pokemonPower(ctx.defender)?.ability ? 120 : 60) } },
  // Jirachi ◇ – Perish Dream: it's Asleep; the Defending Pokémon is Knocked Out at the end of the opponent's next turn.
  'sm7-97': {
    'Perish Dream': {
      run(ctx) {
        ctx.hit(10);
        ctx.affectDefender((e) => {
          e.delayed = { turn: ctx.turn + 1, knockOut: true };
          ctx.log(`${ctx.defenderDef.name} will be Knocked Out at the end of your opponent's next turn.`, ctx.opp.id);
        });
        ctx.sleepSelf();
      },
    },
  },
  // Heatran – Steelworks: any Metal Energy cards among the top 4 attached to one of the player's Pokémon; the rest shuffled back.
  'sm7-98': {
    Steelworks: {
      choices: (s): ChoiceSpec[] => [{ kind: 'ownPokemon', options: ['active', ...benchedSlots(s.ownBench)], prompt: 'Steelworks: attach Metal Energy cards from the top 4 cards of your deck to which of your Pokémon?' }],
      run(ctx) {
        if (!ctx.me.deck.length) return;
        const top = ctx.me.deck.slice(0, 4);
        if (!top.some((c) => energyCardOf(ctx.state.cards, c, 'metal'))) {
          ctx.log(`Looked at the top ${top.length} cards: no Metal Energy cards.`);
          [ctx.me.deck, ctx.state.rngState] = shuffle(ctx.me.deck, ctx.state.rngState);
          return;
        }
        const to = ctx.choices.ownTarget ?? 'active';
        ctx.pend({ kind: 'pickFromTop', source: 'Steelworks', looked: top.map((c) => c.uid), take: 4, basicEnergy: true, energyType: 'metal', attachTo: to, shuffleOthers: true });
      },
    },
  },
  // Celesteela – Moon Raker: it costs one Metal Energy while both players' Prize cards left add up to exactly 6.
  'smp-SM131': {
    'Moon Raker': {
      costNow: (s) => (s.ownPrizes !== undefined && s.opponentPrizes !== undefined && s.ownPrizes + s.opponentPrizes === 6 ? ['metal'] : null),
      run: (ctx) => void ctx.hit(160),
    },
  },
  // Kartana – Divine Paper: 90 more while the opponent has exactly 6 Prize cards left.
  'sm7-101': { 'Divine Paper': { run: (ctx) => void ctx.hit(ctx.opp.prizes.length === 6 ? 130 : 40) } },
  // Stakataka-GX – Assembly-GX: 50 more for each Prize card the player has taken.
  'sm7-102': { 'Assembly-GX': { run: (ctx) => void ctx.hit(50 + 50 * Math.max(0, PRIZE_COUNT - ctx.me.prizes.length)) } },
  // Shelgon – Raging Blade: 50 more with damage counters on it.
  'sm7-105': { 'Raging Blade': { run: (ctx) => void ctx.hit(ctx.attacker.damage > 0 ? 80 : 30) } },
  // Latias ◇ – Dreamy Mist: a basic Energy card from the discard pile to each of the player's Basic Benched Dragon Pokémon.
  'sm7-107': {
    'Dreamy Mist': {
      run(ctx) {
        ctx.hit(30);
        const slots = benchedSlots(ctx.me.bench).filter((i) => isBasicInPlay(inPlayDef(ctx.state.cards, ctx.me.bench[i]!)) && hasType(inPlayDef(ctx.state.cards, ctx.me.bench[i]!), 'dragon'));
        if (!slots.length || !ctx.me.discard.some((c) => isBasicEnergy(lookupCard(ctx.state.cards, c.defId)))) return;
        for (const slot of slots) askAfter(ctx, { kind: 'attachFromDiscard', source: 'Dreamy Mist', count: 1, target: slot });
      },
    },
  },
  // Latios ◇ – Dragon Fleet: 50 for each of the player's Evolution Dragon Pokémon in play.
  'sm7-108': { 'Dragon Fleet': { run: (ctx) => void ctx.hit(50 * inPlay(ctx.me).filter((p) => isEvolved(ctx.state.cards, p) && hasType(inPlayDef(ctx.state.cards, p), 'dragon')).length) } },
  // Rayquaza-GX – Dragon Break: 30 for each basic Grass and basic Lightning Energy on the player's Pokémon. Tempest-GX: the hand
  // discarded, 10 cards drawn.
  'sm7-109': {
    'Dragon Break': {
      run(ctx) {
        const n = inPlay(ctx.me).reduce((total, p) => total + basicEnergyOn(ctx.state.cards, p).filter((e) => {
          const d = lookupCard(ctx.state.cards, e.defId);
          return d.kind === 'energy' && (d.energyType === 'grass' || d.energyType === 'lightning');
        }).length, 0);
        ctx.hit(30 * n);
      },
    },
    'Tempest-GX': {
      cpuGX: smallHand,
      run(ctx) {
        const hand = ctx.me.hand.splice(0);
        toDiscard(ctx.me, ...hand);
        ctx.log(`Discarded ${hand.length} card${hand.length === 1 ? '' : 's'} from the hand.`);
        ctx.draw(10);
      },
    },
  },
  // Dunsparce – Strike and Run: up to 3 Basic Pokémon from the deck onto the Bench; if any were, it may switch with a Benched Pokémon.
  'sm7-110': {
    'Strike and Run': {
      run(ctx) {
        const room = Math.min(3, benchRoom(ctx.me, ctx.state.cards, activeStadium(ctx.state)?.card));
        if (room && ctx.me.deck.length) ctx.pend({ kind: 'pickFromDeck', source: 'Strike and Run', filter: 'basic', toBench: true, optional: true, count: room, thenMaySwitch: true });
        else ctx.log('Strike and Run did nothing.');
      },
    },
  },
  // Slakoth – Slack Off: all its damage healed; it can't attack during the player's next turn.
  'sm7-113': {
    'Slack Off': {
      run(ctx) {
        ctx.heal('all');
        (ctx.attacker.effects ??= {}).noAttack = ctx.turn + 2;
        ctx.log(`${ctx.attackerDef.name} can't attack next turn.`);
      },
    },
  },
  // Slaking – Critical Move: an Energy (an amount) discarded from it; it can't attack during the player's next turn.
  'sm7-115': {
    'Critical Move': {
      discard: { count: 1, amount: true },
      run(ctx) {
        ctx.hit(160);
        (ctx.attacker.effects ??= {}).noAttack = ctx.turn + 2;
        ctx.log(`${ctx.attackerDef.name} can't attack next turn.`);
      },
    },
  },
  // Whismur – Bawl: only on the second player's first turn; no Trainer cards from the opponent's hand during their next turn.
  'sm7-116': {
    Bawl: {
      blocked: (s) => (s.turn === 2 ? null : 'Bawl can be used only if you went second, on your first turn'),
      run(ctx) {
        ctx.opp.noTrainersUntil = ctx.turn + 1;
        ctx.log("Your opponent can't play Trainer cards from their hand during their next turn.", ctx.opp.id);
      },
    },
  },
};
