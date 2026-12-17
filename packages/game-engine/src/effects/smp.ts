// The SM Black Star Promos' (smp) attack effects, by card id and attack name. Most promos are keyed in the Sun & Moon sets'
// files, as the first prints of the cards they reprint, or play through the reprint table (bw-reprints.ts) and the shared
// wordings (ex-templates.ts); these are the rest: the promos only printed here (or in Shining Legends and Dragon Majesty, which
// the snapshot doesn't have), and those reprinted word for word in a later set whose effects are keyed on the later print
// (SMP_REPRINTS: they play as it, index.ts). Plain GX attacks (Requiem-GX) do their damage (as Ultra Uppercut-GX).
// From older cards: Thunderous Snore plays as Hypno Roll with 180, Destructive Cyclone-GX as Psycrush-GX with 130, Swift
// Run-GX as Total Shelter-GX with 110, Raging Blade as Fight Back with Kyurem's numbers, Joy Maker-GX as Hollow Hunt-GX,
// Prominence-GX as Grand Echo-GX, Mimic as Chatot's, Calm Strike as Zygarde's, Gear Scan as Lucky Find, Argent Wing as Silver
// Fist, Nasty Plot as Present, Side Eye as Inviting Poison with Confusion, Trickster-GX as Phantom Gate (the user's GX rule: a
// GX attack copied with it is refused, the GX attack being used), Pale Moon-GX as Doom News with its bonus as Queen's Haze-GX,
// Night Watch as Flower Picking, Lost Boomerang-GX's Knock Outs as Darkness Lost's (the Lost Zone).
// From the text (to confirm with the user): Gulf Stream counts the damage counters on it only while its player has exactly 6
// Prize cards left; Dusk Shot can't be used on a Pokémon that isn't a Pokémon-GX or Pokémon-EX (it does nothing with none in
// play); Shining Burst discards every Energy card from it before the damage; Psycho Boost's next turn is the attacking player's
// (its base damage 50 then, the damage done 50 less); Big Throw-GX discards the Pokémon and every card on it, which isn't a
// Knock Out (no Prize cards), through the usual protections; Lost Boomerang-GX's 2 Pokémon are picked before the attack (both
// there are, or the one), neither Weakness nor Resistance applied, and those its damage Knocks Out go to the Lost Zone with
// every card on them; Heat Stage's and Power Burner-GX's Fire Energy cards and Iron Force-GX's Metal Energy cards are basic or
// Special (the user's reading of Team Up's "Fire Energy cards"); Territorial Strike needs a Stadium its player played;
// Shining Currents counts a Water Pokémon of the player's healed earlier this turn (`healedTurn`); Critical Error-GX may discard
// fewer than 10 (up to), even none.
// The CPUs' GX rules (mine, to confirm): Big Throw-GX against an Active Pokémon-GX or Pokémon-EX; Queen's Command-GX against 4
// or more cards in the opponent's hand (as Unfair-GX); Iron Force-GX with 3 or more Metal Energy cards in the discard pile;
// Cure Shower-GX with 100 damage or more on the player's Water Pokémon (as Grand Echo-GX); Pale Moon-GX against a Pokémon-GX or
// Pokémon-EX; Lost Boomerang-GX when its 50 Knocks Out one of the opponent's Pokémon; Critical Error-GX never; the others do
// damage (the usual GX rule, gxWorthIt), or come with their first print's rule (`same`).
import type { AttackContext, AttackEffect, ChoiceSpec } from '../attacks.js';
import { hasType, isPokemonGX, lookupCard, type CardLibrary } from '../cards.js';
import { afflictBetweenTurns, type CardInstance, type InPlayPokemon, type Target } from '../engine.js';
import { shuffle } from '../rng.js';
import { activeStadium, cardsOf, inPlayDef, pokemonName, stadiumInPlay, toDiscard } from '../status.js';
import { benchedSlots, damageOpponent, energyCardOf, energyCards, discardOwn, inPlay, same } from './common.js';
import { DP4 } from './dp4.js';
import { ATTACK_TEMPLATES } from './ex-templates.js';
import { reachesDefender } from './neo3.js';
import { healUpTo } from './si1.js';
import { SM1 } from './sm1.js';
import { SM10 } from './sm10.js';
import { SM11 } from './sm11.js';
import { discardAllDefenderEnergy } from './sm3.js';
import { SM6 } from './sm6.js';
import { SM7 } from './sm7.js';
import { tagBonus } from './sm9.js';
import { XY4 } from './xy4.js';

/**
 * Promos reprinted word for word in a later set, whose effects are keyed on the later print: each plays as it (index.ts, for
 * attacks and Abilities). The reprint generator keys the other way (the later print to the promo, its first), so a promo
 * whose later print has its own keys needs this.
 */
export const SMP_REPRINTS: Record<string, string> = {
  'smp-SM18': 'sm2-20', // Alolan Sandslash
  'smp-SM19': 'sm2-56', // Oricorio
  'smp-SM21': 'sm2-97', // Drampa
  'smp-SM32': 'sm3-130', // Tapu Bulu-GX
  'smp-SM33': 'sm2-47', // Tapu Koko-GX
  'smp-SM41': 'sm2-114', // Komala
  'smp-SM45': 'sm5-94', // Tapu Lele (Psychic here, Fairy there: the same effects)
  'smp-SM46': 'sm3-50', // Seviper
  'smp-SM47': 'sm3-74', // Crabominable
  'smp-SM48': 'sm3-100', // Zygarde
  'smp-SM49': 'sm3-111', // Bewear
  'smp-SM50': 'sm2-47', // Tapu Koko-GX (SM33's reprint)
  'smp-SM52': 'sm2-9', // Golisopod
  'smp-SM53': 'sm2-59', // Dhelmise
  'smp-SM54': 'sm3-71', // Lucario
  'smp-SM57': 'sm3-21', // Ho-Oh-GX
  'smp-SM58': 'sm3-63', // Necrozma-GX
  'smp-SM59': 'sm3-80', // Marshadow-GX
  'smp-SM60': 'sm3-20', // Charizard-GX
  'smp-SM62': 'sm3-17', // Golisopod-GX
  'smp-SM63': 'sm3-25', // Salazzle-GX
  'smp-SM71': 'sm2-100', // Kommo-o-GX
  'smp-SM80': 'sm3-21', // Ho-Oh-GX (SM57's reprint)
  'smp-SM99': 'sm2-58', // Mimikyu
};

/** Promos whose Ability is an older card's in the same words (index.ts). */
export const SMP_FIRST_PRINTS: Record<string, string> = {
  'smp-SM77': 'xy10-78', // Mewtwo: Pressure (Lugia's)
  'smp-SM79': 'bw7-9', // Shining Celebi: Time Recall (Celebi-EX's)
  'smp-SM84': 'bw5-29', // Zoroark-GX: Trade (Empoleon's Diving Draw)
  'smp-SM178': 'sm2-9', // Melmetal-GX: Hard Coat (Golisopod's Armor)
  'smp-SM187': 'bw3-31', // Alolan Marowak-GX: Cursed Body (Jellicent's)
};

/** A GX attack with no text but its reminder: its damage. */
const plain = (damage: number): AttackEffect => ({ run: (ctx) => void ctx.hit(damage) });

/** A Pokémon-GX or Pokémon-EX. */
const gxOrEX = (cards: CardLibrary, p: InPlayPokemon) => isPokemonGX(inPlayDef(cards, p)) || !!inPlayDef(cards, p).pokemonEX;

/** The opponent's Pokémon at `t`. */
const theirs = (ctx: AttackContext, t: Target) => (t === 'active' ? ctx.opp.active : ctx.opp.bench[t]) ?? null;

/** Fire (Metal) Energy cards, basic or Special, in a pile. */
const typedCards = (cards: CardLibrary, pile: readonly CardInstance[], type: 'fire' | 'metal') => pile.filter((c) => lookupCard(cards, c.defId).kind === 'energy' && energyCardOf(cards, c, type));

/** Dawn Wings Necrozma – Gulf Stream: with exactly 6 Prize cards left, 20 more for each damage counter on it. */
const DAWN_WINGS: Record<string, AttackEffect> = {
  'Gulf Stream': { run: (ctx) => void ctx.hit(20 + (ctx.me.prizes.length === 6 ? 20 * Math.floor(ctx.attacker.damage / 10) : 0)) },
};

/** Dusk Mane Necrozma – Dusk Shot: 60 to one of the opponent's Pokémon-GX or -EX, without Weakness or Resistance. Rusty Claws: 100 more at their last Prize card. */
const DUSK_MANE: Record<string, AttackEffect> = {
  'Dusk Shot': {
    choices(s): ChoiceSpec[] {
      const options: Target[] = [...(gxOrEX(s.cards, s.defender) ? ['active' as const] : []), ...benchedSlots(s.opponentBench).filter((i) => gxOrEX(s.cards, s.opponentBench[i]!))];
      return options.length ? [{ kind: 'opponentPokemon', options, prompt: "Dusk Shot: do 60 damage to which of your opponent's Pokémon-GX or Pokémon-EX?" }] : [];
    },
    run(ctx) {
      const t = ctx.choices.oppTarget;
      const p = t === undefined ? null : theirs(ctx, t);
      if (t === undefined || !p || !gxOrEX(ctx.state.cards, p)) return ctx.log('Dusk Shot did nothing.');
      damageOpponent(ctx, t, 60);
    },
  },
  'Rusty Claws': { run: (ctx) => void ctx.hit(ctx.opp.prizes.length === 1 ? 200 : 100) },
};

export const SMP: Record<string, Record<string, AttackEffect>> = {
  // Pikachu SM206 – Thunder Shock, as printed (the seed's fixes, tcgdex-fixes.ts, rename TCGdex's "Thundershock", which the
  // shared wordings' table has: ex-template-data.ts): the same wording's effect, 40 and Paralyzed on heads.
  'smp-SM206': { 'Thunder Shock': same(() => ATTACK_TEMPLATES.flipCondition?.make(40, ['paralyzed'], 'Thunder Shock')) },
  // Snorlax-GX – Thunderous Snore: only while it's Asleep (as Hypno Roll).
  'smp-SM05': { 'Thunderous Snore': { whileAsleep: true, run: (ctx) => (ctx.attacker.condition === 'asleep' ? void ctx.hit(180) : ctx.log('Thunderous Snore did nothing: Snorlax-GX is not Asleep.')) } },
  // Lunala-GX – Requiem-GX.
  'smp-SM103': { 'Requiem-GX': plain(250) },
  // Solgaleo-GX – Prominence-GX: every one of the player's Pokémon healed (as Grand Echo-GX).
  'smp-SM104': { 'Prominence-GX': same(() => SM1['smp-SM39']?.['Grand Echo-GX']) },
  'smp-SM106': DAWN_WINGS,
  'smp-SM107': DUSK_MANE,
  // Raikou-GX – Thunderous Rain-GX: 100 to each of the opponent's Pokémon with Energy attached, Weakness and Resistance for the Active one only.
  'smp-SM121': {
    'Thunderous Rain-GX': {
      run(ctx) {
        for (const t of [...(ctx.opp.active ? ['active' as const] : []), ...benchedSlots(ctx.opp.bench)] as Target[]) {
          if (!theirs(ctx, t)?.energy.some((e) => !e.provides)) continue;
          if (t === 'active') ctx.hit(100);
          else ctx.damageBenched(ctx.opp, t, 100);
        }
      },
    },
  },
  // Zygarde-GX – Liberation-GX: the opponent's hand shown, 120 for each Energy card there (as Poltergeist).
  'smp-SM122': {
    'Liberation-GX': {
      run(ctx) {
        if (ctx.handGuarded()) return;
        ctx.log(`Your opponent's hand: ${ctx.opp.hand.map((c) => lookupCard(ctx.state.cards, c.defId).name).join(', ') || 'no cards'}.`);
        ctx.hit(120 * ctx.opp.hand.filter((c) => lookupCard(ctx.state.cards, c.defId).kind === 'energy').length);
      },
    },
  },
  // Tornadus-GX – Destructive Cyclone-GX: 130, then every Energy card on the opponent's Active Pokémon discarded (as Psycrush-GX).
  'smp-SM134': {
    'Destructive Cyclone-GX': {
      run(ctx) {
        ctx.hit(130);
        discardAllDefenderEnergy(ctx);
      },
    },
  },
  // Zekrom-GX – Bullet Uppercut: 60 more against a Pokémon-GX or Pokémon-EX, Weakness not applied.
  'smp-SM138': { 'Bullet Uppercut': { run: (ctx) => void ctx.hit(gxOrEX(ctx.state.cards, ctx.defender) ? 70 : 10, { noWeakness: true }) } },
  // White Kyurem-GX – Raging Blade: 80 more with damage counters on it (as Fight Back).
  'smp-SM141': { 'Raging Blade': { run: (ctx) => void ctx.hit(ctx.attacker.damage ? 160 : 80) } },
  // Mimikyu – Mimic: as Chatot's.
  'smp-SM163': { Mimic: same(() => SM10['sm10-162']?.Mimic) },
  // Deoxys – Psycho Boost: its base damage is 50 during the player's next turn.
  'smp-SM164': {
    'Psycho Boost': {
      run(ctx) {
        ctx.hit(100);
        (ctx.attacker.effects ??= {}).attackMore = { attack: 'Psycho Boost', amount: -50, turn: ctx.turn + 2 };
        ctx.log(`${ctx.attackerDef.name}'s Psycho Boost's base damage is 50 next turn.`);
      },
    },
  },
  // Ultra Necrozma – Shining Burst: with 6 Prize cards or fewer left between both players, every Energy card discarded from it, 100 more.
  'smp-SM165': {
    'Shining Burst': {
      run(ctx) {
        if (ctx.me.prizes.length + ctx.opp.prizes.length > 6) return void ctx.hit(100);
        discardOwn(ctx, energyCards(ctx.attacker));
        ctx.hit(200);
      },
    },
  },
  // Flareon-GX – Heat Stage: up to 3 Fire Energy cards from the hand to the player's Pokémon. Power Burner-GX: 20 for each Fire Energy card in the discard pile.
  'smp-SM171': {
    'Heat Stage': {
      run(ctx) {
        ctx.hit(30);
        if (typedCards(ctx.state.cards, ctx.me.hand, 'fire').length) ctx.pend({ kind: 'attachFromHand', source: 'Heat Stage', types: ['fire'], count: 3, anyTarget: true });
      },
    },
    'Power Burner-GX': { run: (ctx) => void ctx.hit(20 * typedCards(ctx.state.cards, ctx.me.discard, 'fire').length) },
  },
  // Vaporeon-GX – Cure Shower-GX: all damage healed from the player's Water Pokémon.
  'smp-SM172': {
    'Cure Shower-GX': {
      cpuGX: (s) => [s.attacker, ...s.ownBench].reduce((n, p) => n + (p && hasType(inPlayDef(s.cards, p), 'water') ? p.damage : 0), 0) >= 100,
      run(ctx) {
        for (const p of inPlay(ctx.me)) if (hasType(inPlayDef(ctx.state.cards, p), 'water')) healUpTo(ctx, ctx.me, p, p.damage);
      },
    },
  },
  // Jolteon-GX – Swift Run-GX: 110, every effect of attacks on it prevented next turn (as Total Shelter-GX).
  'smp-SM173': {
    'Swift Run-GX': {
      run(ctx) {
        ctx.hit(110);
        ctx.protect('preventAll');
      },
    },
  },
  // Eevee-GX – Joy Maker-GX: 3 cards from the discard pile into the hand (as Hollow Hunt-GX).
  'smp-SM174': { 'Joy Maker-GX': same(() => SM1['smp-SM37']?.['Hollow Hunt-GX']) },
  // Melmetal-GX – Iron Force-GX: any number of Metal Energy cards from the discard pile to it.
  'smp-SM178': {
    'Iron Force-GX': {
      cpuGX: (s) => typedCards(s.cards, s.ownDiscard, 'metal').length >= 3,
      run(ctx) {
        const n = typedCards(ctx.state.cards, ctx.me.discard, 'metal').length;
        if (n) ctx.pend({ kind: 'attachFromDiscard', source: 'Iron Force-GX', count: n, target: 'active', type: 'metal', typedCards: true, optional: true });
        else ctx.log('Iron Force-GX: no Metal Energy cards in the discard pile.');
      },
    },
  },
  // Alolan Marowak-GX – Lost Boomerang-GX: 50 to 2 of the opponent's Pokémon, without Weakness or Resistance; those it Knocks Out to the Lost Zone.
  'smp-SM187': {
    'Lost Boomerang-GX': {
      cpuGX: (s) => [s.defender, ...s.opponentBench].some((p) => !!p && inPlayDef(s.cards, p).hp - p.damage <= 50),
      choices: (s): ChoiceSpec[] => [{ kind: 'opponentBenchMany', count: 2, options: [-1, ...benchedSlots(s.opponentBench)], prompt: "Lost Boomerang-GX: choose 2 of your opponent's Pokémon to do 50 damage to each" }],
      run(ctx) {
        const picked = [...new Set(ctx.choices.benchSlots ?? [])];
        const all = [-1, ...benchedSlots(ctx.opp.bench)];
        for (const slot of (picked.length ? picked : all).slice(0, 2)) {
          const t: Target = slot === -1 ? 'active' : slot;
          const p = theirs(ctx, t);
          if (!p) continue;
          damageOpponent(ctx, t, 50);
          if (p.damage >= inPlayDef(ctx.state.cards, p).hp) p.lostZone = ctx.turn;
        }
      },
    },
  },
  // Sudowoodo – Territorial Strike: nothing without a Stadium of the player's in play.
  'smp-SM207': { 'Territorial Strike': { run: (ctx) => (stadiumInPlay(ctx.state)?.owner === ctx.me.id ? void ctx.hit(80) : ctx.log("Territorial Strike did nothing: you don't have a Stadium card in play.")) } },
  // Porygon-Z-GX – Abnormal Overheating: it's now Burned. Critical Error-GX: up to 10 cards from the deck discarded.
  'smp-SM216': {
    'Abnormal Overheating': {
      run(ctx) {
        ctx.hit(160);
        afflictBetweenTurns(ctx.state, ctx.me.id, ctx.attacker, 'burned');
      },
    },
    'Critical Error-GX': {
      cpuGX: () => false,
      run: (ctx) => void (ctx.me.deck.length && ctx.pend({ kind: 'pickFromDeck', source: 'Critical Error-GX', filter: 'any', toDiscard: true, count: 10, optional: true })),
    },
  },
  // Trevenant & Dusknoir-GX – Night Watch: 2 random cards from the opponent's hand shuffled into their deck. Pale Moon-GX: the
  // Defending Pokémon Knocked Out at the end of the opponent's next turn; with an extra Psychic Energy, every Energy card discarded from it.
  'smp-SM217': {
    'Night Watch': {
      run(ctx) {
        ctx.hit(150);
        if (!ctx.opp.hand.length || ctx.handGuarded()) return;
        let gone: typeof ctx.opp.hand = [];
        for (let i = 0; i < 2 && ctx.opp.hand.length; i++) {
          const [picked, rng] = shuffle(ctx.opp.hand, ctx.state.rngState);
          ctx.state.rngState = rng;
          ctx.opp.hand = ctx.opp.hand.filter((c) => c !== picked[0]);
          gone = [...gone, picked[0]!];
        }
        [ctx.opp.deck, ctx.state.rngState] = shuffle([...ctx.opp.deck, ...gone], ctx.state.rngState);
        ctx.log(`Night Watch: ${gone.map((c) => lookupCard(ctx.state.cards, c.defId).name).join(', ')} shuffled from the hand into the deck.`, ctx.opp.id);
      },
    },
    'Pale Moon-GX': {
      cpuGX: (s) => gxOrEX(s.cards, s.defender),
      run(ctx) {
        ctx.affectDefender((e) => (e.delayed = { turn: ctx.turn + 1, knockOut: true }));
        ctx.log(`${ctx.defenderDef.name} will be Knocked Out at the end of your opponent's next turn.`, ctx.opp.id);
        if (tagBonus(ctx.state.cards, ctx.attacker, 'Pale Moon-GX', ['psychic'], activeStadium(ctx.state)?.card)) discardAllDefenderEnergy(ctx);
      },
    },
  },
  // Bewear-GX – Big Throw-GX: the opponent's Active Pokémon and every card on it discarded.
  'smp-SM34': {
    'Big Throw-GX': {
      cpuGX: (s) => gxOrEX(s.cards, s.defender),
      run(ctx) {
        const defender = ctx.opp.active;
        if (!defender || !reachesDefender(ctx)) return;
        ctx.opp.active = null;
        toDiscard(ctx.opp, ...cardsOf(defender));
        ctx.log(`Big Throw-GX: ${pokemonName(ctx.state, defender)} and all cards attached to it were discarded.`, ctx.opp.id);
      },
    },
  },
  // Alolan Meowth – Nasty Plot: heads, a card from the deck (as Present).
  'smp-SM51': { 'Nasty Plot': same(() => DP4['dp4-36']?.Present) },
  // Tsareena-GX – Side Eye: one of the opponent's Benched Pokémon switched in, now Confused. Queen's Command-GX: the opponent discards 4 cards.
  'smp-SM56': {
    'Side Eye': same(() => ATTACK_TEMPLATES.lureCondition?.make(0, ['confused'], 'Side Eye')),
    'Queen’s Command-GX': {
      cpuGX: (s) => (s.opponentHandCount ?? 0) >= 4,
      run(ctx) {
        if (ctx.opp.hand.length && !ctx.handGuarded()) ctx.opponentChooses({ kind: 'discardFromHand', source: 'Queen’s Command-GX', count: Math.min(4, ctx.opp.hand.length) });
      },
    },
  },
  // Tapu Bulu – Calm Strike: 60 more once the player has used their GX attack (as Zygarde's).
  'smp-SM61': { 'Calm Strike': same(() => SM6['sm6-72']?.['Calm Strike']) },
  // Silvally – Gear Scan: an Item card from the deck, shown (as Lucky Find).
  'smp-SM64': { 'Gear Scan': same(() => SM11['sm11-92']?.['Lucky Find']) },
  // Shining Lugia – Argent Wing: 60 more against a Pokémon with an Ability (as Silver Fist).
  'smp-SM82': { 'Argent Wing': same(() => SM7['sm7-96']?.['Silver Fist']) },
  // Zoroark-GX – Riotous Beating: 20 for each of the player's Pokémon in play. Trickster-GX: one of the opponent's Pokémon's attacks (as Phantom Gate).
  'smp-SM84': {
    'Riotous Beating': { run: (ctx) => void ctx.hit(20 * inPlay(ctx.me).length) },
    'Trickster-GX': same(() => XY4['xy4-35']?.['Phantom Gate']),
  },
  // Tapu Fini – Shining Currents: 60 more if any of the player's Water Pokémon were healed this turn.
  'smp-SM92': { 'Shining Currents': { run: (ctx) => void ctx.hit(inPlay(ctx.me).some((p) => p.healedTurn === ctx.turn && hasType(inPlayDef(ctx.state.cards, p), 'water')) ? 120 : 60) } },
};
