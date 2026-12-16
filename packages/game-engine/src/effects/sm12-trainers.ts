// Cosmic Eclipse (sm12) Trainer cards, by card id. Its full arts and secret rares play as these (bw-reprints.ts); Giant Hearth's
// gold print (sm12-263) plays as Unified Minds' card (sm11-197, the reprint table). Obnoxious Whirring (sm12-powers.ts) is
// in Mysterious Buzz's guard (the user's, 2026-12-16, #311): every effect of the opponent's Supporter card on the Pokémon with it
// is undone (sm8-trainers.ts' withTrainerGuard), and the card's questions skip it (withoutProof).
// TAG TEAM Supporters (TCGdex doesn't mark them: TrainerEffect's `tagTeam`, read by Tag Call, Dual Calling and Beloved Pulse):
// "When you play this card, you may discard N other cards from your hand" is asked before the card is played (`tagSupporter`:
// don't first, then the cards), the bonus done before the card's own effect, as printed first.
// From older cards: Roller Skater as Miracle Oracle's question (discardFromHand's `drawIfEnergy`), Bellelba & Brycen-Man's Bench
// as Giant Stump's (narrowGym's `limit`, discarded), Erika as Sweet Kiss's drawCount for both players.
// New rules: Chaotic Swell (playTrainer), Island Challenge Amulet (refreshHideout's HP, takePrizes), Lillie's Poké Doll
// (asPokemon's `full` and `pokeDoll`: Special Conditions affect it, but no Prize cards, and DISCARD_DOLL puts it on the bottom
// of the deck, only as the Active Pokémon), Lillie's Full Force (PlayerState.fullForceTurn, betweenTurns; handToDeck's `shuffle`),
// Misty & Lorelei (PlayerState.mistyLoreleiTurn, attackSituation), Will (PlayerState.willTurn, flipCoin), Beastite (attacks.ts),
// Dragonium Z: Dragon Claw (a Technical Machine's attack on a Tool, `machineFor` the Pokémon with Dragon Claw).
// From the text (to confirm with the user): a TAG TEAM Supporter can be played for its bonus alone only where its own effect could
// do something (Cynthia & Caitlin: a Supporter in the discard pile or another card to discard); Bellelba & Brycen-Man discards
// the top 3 cards of both decks (the player's first); Clay takes every Item card among the 7; Cynthia & Caitlin can't take a
// Cynthia & Caitlin (by name); Great Catcher's 2 cards are discarded even if Ω Barrier then keeps it from switching (it can't be
// played then: no Pokémon to pick); Guzma & Hala's Stadium, Tool and Special Energy are each searched up to 1, shown; Lana's
// Fishing Rod takes a Pokémon and a Pokémon Tool card, either one if the other isn't there; Mallow & Lana's 120 is healed from
// the Pokémon switched to the Bench; N's Resolve attaches every basic Energy card among the 6 to one Benched Dragon Pokémon picked
// before (nothing without one); Professor Oak's Setup's types are the cards' printed types (one type each); Red & Blue evolves a
// Pokémon the player picks (the usual limits), its Pokémon-GX found in the deck, then up to 2 basic Energy cards attached to it;
// Rosa searches a Pokémon, then a Trainer card, then a basic Energy card, each shown, up to 1; Roxie discards 1 or 2 Pokémon that
// aren't Pokémon-GX or -EX (it can't be played with none), and Blow-Away Bomb's counters are put whenever a Koffing or Weezing
// is discarded so (each card once; no question asked); Will makes the first coin heads (the player's choice taken as heads, the
// usual pick), for any of the player's flips this turn; Lillie's Full Force's trim happens before an extra turn too (the user's ruling,
// 2026-12-16, #114: Timeless-GX and Supreme Puff-GX skip the between-turns step, not the trim; engine.ts' fullForceTrim).
import { hasType, isPokemonCard, isPokemonGX, lookupCard, type CardLibrary } from '../cards.js';
import { activeLock, evolveError, type CardInstance } from '../engine.js';
import { trainerProof } from '../powers.js';
import { addLog, inPlayDef, omegaBarrier, pokemonName, toDiscard, opponentsLastTurn } from '../status.js';
import { isItemCard, swapActive, targetsOf, type TrainerChoiceSpec, type TrainerContext, type TrainerEffect, type TrainerSituation } from '../trainers.js';
import { inPlay } from './common.js';
import { tool } from './neo1-trainers.js';
import { powerEffect, trainerEffect } from './index.js';

/** The other cards in the hand. */
const otherHand = (s: Pick<TrainerSituation, 'me' | 'card'>) => s.me.hand.filter((c) => c.uid !== s.card.uid);
const d = (cards: CardLibrary, c: CardInstance) => lookupCard(cards, c.defId);

/**
 * A TAG TEAM Supporter: "When you play this card, you may discard `n` other cards from your hand. If you do, `bonus`." Asked first
 * (`guess`: 0 don't, 1 discard), then the cards (`handUids`); `then` is the card's own effect, `extra` its other questions.
 */
function tagSupporter(n: number, what: string, effect: { blocked?: TrainerEffect['blocked']; choices?: TrainerEffect['choices']; play: (ctx: TrainerContext, bonus: boolean) => void }): TrainerEffect {
  return {
    supporter: true,
    tagTeam: true,
    ...(effect.blocked && { blocked: effect.blocked }),
    choices(s, c) {
      const own = effect.choices?.(s, c) ?? [];
      if (otherHand(s).length < n) return own;
      const ask: TrainerChoiceSpec[] = [{ kind: 'pick', field: 'guess', options: [0, 1], labels: ["Don't discard", `Discard ${n} other card${n === 1 ? '' : 's'}: ${what}`], prompt: `You may discard ${n} other card${n === 1 ? '' : 's'} from your hand: ${what}` }];
      if (c.guess === 1) ask.push({ kind: 'cards', field: 'handUids', min: n, max: n, options: otherHand(s), prompt: `Choose ${n} card${n === 1 ? '' : 's'} to discard` });
      return [...ask, ...own];
    },
    play(ctx) {
      const bonus = ctx.choices.guess === 1 && (ctx.choices.handUids?.length ?? 0) === n;
      if (bonus) {
        const gone = ctx.fromHand(ctx.me, ctx.choices.handUids!);
        toDiscard(ctx.me, ...gone);
        ctx.log(`Discarded ${gone.map((c) => d(ctx.state.cards, c).name).join(', ')}.`);
      }
      effect.play(ctx, bonus);
    },
  };
}

/** Benched Pokémon-GX and Pokémon-EX of the opponent's (Great Catcher). */
const benchedGXorEX = (s: TrainerSituation) => targetsOf(s.opp).filter((t) => t !== 'active' && (isPokemonGX(inPlayDef(s.cards, s.opp.bench[t as number]!)) || !!inPlayDef(s.cards, s.opp.bench[t as number]!).pokemonEX));

/** Supporter cards in the discard pile Cynthia & Caitlin may take. */
const supportersBack = (s: Pick<TrainerSituation, 'me' | 'cards'>) => s.me.discard.filter((c) => !!trainerEffect(c.defId)?.supporter && !/^Cynthia & Caitlin$/.test(d(s.cards, c).name));

/** The player's Benched Dragon Pokémon (N's Resolve). */
const benchedDragons = (s: TrainerSituation) => targetsOf(s.me).filter((t) => t !== 'active' && hasType(inPlayDef(s.cards, s.me.bench[t as number]!), 'dragon'));

/** Pokémon cards that aren't Pokémon-GX or -EX in the other cards of the hand (Roxie). */
const roxieCards = (s: Pick<TrainerSituation, 'me' | 'card' | 'cards'>) => otherHand(s).filter((c) => isPokemonCard(d(s.cards, c)) && !isPokemonGX(d(s.cards, c)) && !(d(s.cards, c) as { pokemonEX?: boolean }).pokemonEX);

/** Lana's Fishing Rod: Pokémon and Pokémon Tool cards in the discard pile. */
const rodCards = (s: Pick<TrainerSituation, 'me' | 'cards'>) => s.me.discard.filter((c) => isPokemonCard(d(s.cards, c)) || !!trainerEffect(c.defId)?.tool);

/** Red & Blue: the player's Pokémon that could evolve now (the usual limits; the deck isn't known before the search). */
const evolvable = (s: TrainerSituation) => (s.turn <= 2 ? [] : targetsOf(s.me).filter((t) => {
  const p = t === 'active' ? s.me.active! : s.me.bench[t]!;
  return p.playedTurn !== s.turn;
}));

export const SM12_TRAINERS: Record<string, TrainerEffect> = {
  // Beastite: the Ultra Beast it's attached to does 10 more for each Prize card taken (attacks.ts).
  'sm12-185': tool('Beastite'),

  // Bellelba & Brycen-Man (TAG TEAM Supporter): the top 3 cards of each deck discarded; with 3 discarded, both players keep 3
  // Benched Pokémon, discarding the others, the opponent first.
  'sm12-186': tagSupporter(3, 'each player discards Benched Pokémon until they have 3', {
    play(ctx, bonus) {
      for (const p of [ctx.me, ctx.opp]) {
        const top = p.deck.splice(0, 3);
        toDiscard(p, ...top);
        ctx.log(`Discarded the top ${top.length} card${top.length === 1 ? '' : 's'} of the deck.`, p.id);
      }
      if (!bonus) return;
      const asks = [ctx.opp, ctx.me].filter((p) => p.bench.filter(Boolean).length > 3).map((p) => ({ player: p.id, source: 'Bellelba & Brycen-Man', kind: 'narrowGym' as const, limit: 3, discard: true }));
      const [first, ...rest] = asks;
      if (!first) return;
      ctx.state.pendingChoice = first;
      if (rest.length) (ctx.state.queuedChoices ??= []).push(...rest);
    },
  }),

  // Chaotic Swell (Stadium): a Stadium card played from the hand is discarded after it, and does nothing (playTrainer).
  'sm12-187': { stadium: true },

  // Clay (Supporter): the top 7 cards of the deck discarded; the Item cards among them into the hand.
  'sm12-188': {
    supporter: true,
    blocked: (s) => (s.deckCount ? null : 'Your deck is empty'),
    play(ctx) {
      const top = ctx.me.deck.splice(0, 7);
      const items = top.filter((c) => isItemCard(ctx.state.cards, c));
      toDiscard(ctx.me, ...top.filter((c) => !items.includes(c)));
      ctx.me.hand.push(...items);
      ctx.log(`Clay: discarded ${top.length - items.length} card${top.length - items.length === 1 ? '' : 's'}; put ${items.map((c) => d(ctx.state.cards, c).name).join(', ') || 'no Item cards'} into the hand.`);
    },
  },

  // Cynthia & Caitlin (TAG TEAM Supporter): a Supporter card (not Cynthia & Caitlin) from the discard pile into the hand; with 1
  // other card discarded, 3 cards drawn.
  'sm12-189': tagSupporter(1, 'draw 3 cards', {
    blocked: (s) => (supportersBack(s).length || otherHand(s).length ? null : 'You have no Supporter card in your discard pile to take'),
    choices: (s) => (supportersBack(s).length ? [{ kind: 'cards', field: 'discardUids', min: 1, max: 1, options: supportersBack(s), prompt: 'Cynthia & Caitlin: choose a Supporter card to put into your hand' }] : []),
    play(ctx, bonus) {
      const card = ctx.me.discard.find((c) => c.uid === ctx.choices.discardUids?.[0] && !!trainerEffect(c.defId)?.supporter);
      if (bonus) ctx.draw(ctx.me, 3);
      if (!card) return;
      ctx.me.discard = ctx.me.discard.filter((c) => c !== card);
      ctx.me.hand.push(card);
      ctx.log(`Put ${d(ctx.state.cards, card).name} into the hand.`);
    },
  }),

  // Dragonium Z: Dragon Claw: a Pokémon with the Dragon Claw attack may use Destructive Drake-GX (its effect in sm12.ts).
  'sm12-190': {
    ...tool('Dragonium Z: Dragon Claw'),
    technicalMachine: { name: 'Destructive Drake-GX', cost: ['colorless', 'colorless', 'colorless'], damage: 80, damageText: '80×', text: 'Discard all basic Energy from this Pokémon. This attack does 80 damage for each card you discarded in this way.' },
    machineFor: (p) => p.attacks.some((a) => a.name === 'Dragon Claw'),
  },

  // Erika (Supporter): each player may draw up to 3 cards, the player first.
  'sm12-191': {
    supporter: true,
    play(ctx) {
      ctx.pend({ source: 'Erika', kind: 'drawCount', max: 3 });
      (ctx.state.queuedChoices ??= []).push({ player: ctx.opp.id, source: 'Erika', kind: 'drawCount', max: 3 });
    },
  },

  // Great Catcher: 2 other cards discarded; one of the opponent's Benched Pokémon-GX or -EX switched with their Active Pokémon.
  'sm12-192': {
    blocked: (s) => (otherHand(s).length < 2 ? 'You must discard 2 other cards from your hand to play Great Catcher' : trainerProof(s.opp, [s.me, s.opp], s.cards) ?? activeLock(s.opp, [s.me, s.opp], s.cards) ?? (omegaBarrier(s.cards, s.opp.active) ? "Ω Barrier: Great Catcher can't switch your opponent's Active Pokémon" : benchedGXorEX(s).length ? null : 'Your opponent has no Benched Pokémon-GX or Pokémon-EX')),
    choices: (s) => [
      { kind: 'cards', field: 'handUids', min: 2, max: 2, options: otherHand(s), prompt: 'Great Catcher: choose 2 cards to discard from your hand' },
      { kind: 'pokemon', field: 'oppTarget', side: 'opp', options: benchedGXorEX(s), prompt: "Choose one of your opponent's Benched Pokémon-GX or Pokémon-EX" },
    ],
    play(ctx) {
      toDiscard(ctx.me, ...ctx.fromHand(ctx.me, ctx.choices.handUids ?? []));
      if (typeof ctx.choices.oppTarget === 'number' && ctx.opp.bench[ctx.choices.oppTarget]) swapActive(ctx.state, ctx.opp, ctx.choices.oppTarget);
    },
  },

  // Guzma & Hala (TAG TEAM Supporter): a Stadium card from the deck, shown; with 2 discarded, a Pokémon Tool and a Special Energy card too.
  'sm12-193': tagSupporter(2, 'also search for a Pokémon Tool card and a Special Energy card', {
    blocked: (s) => (s.deckCount ? null : 'Your deck is empty'),
    play(ctx, bonus) {
      ctx.pend({ source: 'Guzma & Hala', kind: 'pickFromDeck', filter: 'stadium', reveal: true, optional: true });
      if (bonus) (ctx.state.queuedChoices ??= []).push({ player: ctx.me.id, source: 'Guzma & Hala', kind: 'pickFromDeck', filter: 'tool', reveal: true, optional: true }, { player: ctx.me.id, source: 'Guzma & Hala', kind: 'pickFromDeck', filter: 'specialEnergy', reveal: true, optional: true });
    },
  }),

  // Island Challenge Amulet: 100 less HP for a Pokémon-GX or -EX, and 1 fewer Prize card for it (refreshHideout, takePrizes).
  'sm12-194': tool('Island Challenge Amulet'),

  // Lana's Fishing Rod: a Pokémon and a Pokémon Tool card from the discard pile shuffled into the deck.
  'sm12-195': {
    blocked: (s) => (rodCards(s).length ? null : 'You have no Pokémon or Pokémon Tool cards in your discard pile'),
    choices: (s) => [{ kind: 'cards', field: 'discardUids', min: 1, max: 2, options: rodCards(s), prompt: "Lana's Fishing Rod: choose a Pokémon and a Pokémon Tool card (one of each) to shuffle into your deck" }],
    play(ctx) {
      const picked = ctx.me.discard.filter((c) => ctx.choices.discardUids?.includes(c.uid));
      const back = [picked.find((c) => isPokemonCard(d(ctx.state.cards, c))), picked.find((c) => !!trainerEffect(c.defId)?.tool)].filter((c): c is CardInstance => !!c);
      ctx.me.discard = ctx.me.discard.filter((c) => !back.includes(c));
      ctx.shuffleIntoDeck(ctx.me, back);
      ctx.log(`Shuffled ${back.map((c) => d(ctx.state.cards, c).name).join(' and ')} into the deck.`);
    },
  },

  // Lillie's Full Force (Supporter): 4 cards drawn; as the turn ends, cards shuffled from the hand into the deck until 2 are left.
  'sm12-196': {
    supporter: true,
    play(ctx) {
      ctx.draw(ctx.me, 4);
      ctx.me.fullForceTurn = ctx.turn;
    },
  },

  // Lillie's Poké Doll: a 30 HP Colorless Basic Pokémon (asPokemon's `pokeDoll`).
  'sm12-197': { asPokemon: { hp: 30, full: true, pokeDoll: true } },

  // Mallow & Lana (TAG TEAM Supporter): the Active Pokémon switched with a Benched one; with 2 discarded, 120 healed from the one moved to the Bench.
  'sm12-198': tagSupporter(2, 'heal 120 damage from the Pokémon you move to your Bench', {
    blocked: (s) => (s.me.bench.some(Boolean) ? activeLock(s.me, [s.me, s.opp], s.cards) : 'You have no Benched Pokémon'),
    choices: (s) => [{ kind: 'pokemon', field: 'target', side: 'own', options: targetsOf(s.me).filter((t) => t !== 'active'), prompt: 'Choose a Benched Pokémon to switch with your Active Pokémon' }],
    play(ctx, bonus) {
      const was = ctx.me.active;
      if (typeof ctx.choices.target === 'number' && ctx.me.bench[ctx.choices.target]) swapActive(ctx.state, ctx.me, ctx.choices.target);
      if (!bonus || !was || ctx.me.active === was) return;
      const healed = Math.min(120, was.damage);
      was.damage -= healed;
      ctx.log(`Healed ${healed} damage from ${pokemonName(ctx.state, was)}.`);
    },
  }),

  // Misty & Lorelei (TAG TEAM Supporter): up to 3 Water Energy cards from the deck, shown; with 5 discarded, the player's Water
  // Pokémon may use their GX attacks this turn though the GX marker is turned (attackSituation).
  'sm12-199': tagSupporter(5, 'your Water Pokémon can use their GX attacks this turn even if you have used your GX attack', {
    play(ctx, bonus) {
      if (ctx.me.deck.length) ctx.pend({ source: 'Misty & Lorelei', kind: 'pickFromDeck', filter: 'typedEnergy', type: 'water', count: 3, reveal: true, optional: true });
      if (!bonus) return;
      ctx.me.mistyLoreleiTurn = ctx.turn;
      ctx.log('This turn, your Water Pokémon can use their GX attacks even if you have used your GX attack.');
    },
  }),

  // N's Resolve (Supporter): the top 6 cards discarded; the basic Energy cards among them attached to one of the Benched Dragon Pokémon.
  'sm12-200': {
    supporter: true,
    blocked: (s) => (s.deckCount ? null : 'Your deck is empty'),
    choices: (s) => (benchedDragons(s).length ? [{ kind: 'pokemon', field: 'target', side: 'own', options: benchedDragons(s), prompt: "N's Resolve: attach the basic Energy cards found to which of your Benched Dragon Pokémon?" }] : []),
    play(ctx) {
      const top = ctx.me.deck.splice(0, 6);
      const to = typeof ctx.choices.target === 'number' ? ctx.me.bench[ctx.choices.target] : null;
      const energy = to ? top.filter((c) => { const def = d(ctx.state.cards, c); return def.kind === 'energy' && def.basic !== false; }) : [];
      toDiscard(ctx.me, ...top.filter((c) => !energy.includes(c)));
      if (to && energy.length) {
        to.energy.push(...energy);
        ctx.log(`N's Resolve: attached ${energy.length} basic Energy card${energy.length === 1 ? '' : 's'} to ${pokemonName(ctx.state, to)}.`);
      }
    },
  },

  // Professor Oak's Setup (Supporter): up to 3 Basic Pokémon of different types from the deck onto the Bench.
  'sm12-201': {
    supporter: true,
    play(ctx) {
      if (ctx.me.deck.length) ctx.pend({ source: "Professor Oak's Setup", kind: 'pickFromDeck', filter: 'basic', toBench: true, count: 3, distinct: 'type', optional: true });
    },
  },

  // Red & Blue (TAG TEAM Supporter): a Pokémon-GX from the deck evolving one of the player's Pokémon; with 2 discarded, up to 2
  // basic Energy cards from the deck attached to it.
  'sm12-202': tagSupporter(2, 'attach up to 2 basic Energy cards from your deck to the evolved Pokémon', {
    blocked: (s) => (s.turn <= 2 ? "You can't play Red & Blue during your first turn" : evolvable(s).length ? null : 'None of your Pokémon can evolve'),
    choices: (s) => [{ kind: 'pokemon', field: 'target', side: 'own', options: evolvable(s), prompt: 'Red & Blue: choose a Pokémon to evolve' }],
    play(ctx, bonus) {
      const t = ctx.choices.target;
      const p = t === undefined ? null : t === 'active' ? ctx.me.active : ctx.me.bench[t];
      if (!p || t === undefined) return;
      const sides = [ctx.me, ctx.opp];
      const names = [...new Set(ctx.me.deck.map((c) => d(ctx.state.cards, c)).filter((def) => def.kind === 'pokemon' && !def.trainerText && isPokemonGX(def) && !evolveError(def, p, ctx.state.cards, ctx.turn, sides)).map((def) => def.name))];
      if (!names.length) {
        ctx.log('Red & Blue found no Pokémon-GX that evolves from it.');
        ctx.shuffleIntoDeck(ctx.me, []);
        return;
      }
      ctx.pend({ source: 'Red & Blue', kind: 'evolveFromDeck', target: t, names });
      if (bonus) (ctx.state.queuedChoices ??= []).push({ player: ctx.me.id, source: 'Red & Blue', kind: 'pickFromDeck', filter: 'basicEnergy', count: 2, optional: true, attach: true, attachTo: t });
    },
  }),

  // Roller Skater (Supporter): a card discarded from the hand, 2 drawn; 2 more if it was an Energy card.
  'sm12-203': {
    supporter: true,
    blocked: (s) => (otherHand(s).length ? null : 'You have no other cards in your hand to discard'),
    play: (ctx) => ctx.pend({ source: 'Roller Skater', kind: 'discardFromHand', count: 1, drawEach: 2, drawIfEnergy: 2 }),
  },

  // Rosa (Supporter): only after a Pokémon of the player's was Knocked Out during the opponent's last turn; a Pokémon, a Trainer
  // card and a basic Energy card from the deck, shown.
  'sm12-204': {
    supporter: true,
    blocked: (s) => (s.me.knockedOutTurn === opponentsLastTurn(s.turn, s.opp.lastTurnPlayed) ? (s.deckCount ? null : 'Your deck is empty') : "You can play Rosa only if one of your Pokémon was Knocked Out during your opponent's last turn"),
    play(ctx) {
      ctx.pend({ source: 'Rosa', kind: 'pickFromDeck', filter: 'pokemon', reveal: true, optional: true });
      (ctx.state.queuedChoices ??= []).push({ player: ctx.me.id, source: 'Rosa', kind: 'pickFromDeck', filter: 'trainer', reveal: true, optional: true }, { player: ctx.me.id, source: 'Rosa', kind: 'pickFromDeck', filter: 'basicEnergy', reveal: true, optional: true });
    },
  },

  // Roxie (Supporter): up to 2 Pokémon that aren't Pokémon-GX or -EX discarded from the hand, 3 cards drawn for each; Blow-Away Bomb.
  'sm12-205': {
    supporter: true,
    blocked: (s) => (roxieCards(s).length ? null : "You have no Pokémon that aren't Pokémon-GX or Pokémon-EX in your hand"),
    choices: (s) => [{ kind: 'cards', field: 'handUids', min: 1, max: 2, options: roxieCards(s), prompt: 'Roxie: choose up to 2 Pokémon to discard' }],
    play(ctx) {
      const gone = ctx.fromHand(ctx.me, ctx.choices.handUids ?? []);
      toDiscard(ctx.me, ...gone);
      ctx.log(`Discarded ${gone.map((c) => d(ctx.state.cards, c).name).join(', ')}.`);
      ctx.draw(ctx.me, 3 * gone.length);
      // Blow-Away Bomb (Koffing, Weezing): a damage counter on each of the opponent's Pokémon for each of them discarded.
      const bombs = gone.filter((c) => !!powerEffect(c.defId)?.blowAwayBomb).length;
      for (let i = 0; i < bombs; i++) {
        for (const p of inPlay(ctx.opp)) p.damage += 10;
        addLog(ctx.state, "Blow-Away Bomb: put 1 damage counter on each of your opponent's Pokémon.", ctx.me.id);
      }
    },
  },

  // Tag Call: up to 2 TAG TEAM cards from the deck, shown.
  'sm12-206': {
    blocked: (s) => (s.deckCount ? null : 'Your deck is empty'),
    play: (ctx) => ctx.pend({ source: 'Tag Call', kind: 'pickFromDeck', filter: 'tagTeam', count: 2, reveal: true, optional: true }),
  },

  // Will (Supporter): the first coin of the player's next flip this turn is heads (flipCoin).
  'sm12-208': {
    supporter: true,
    play(ctx) {
      ctx.me.willTurn = ctx.turn;
      ctx.log('Will: the first coin of your next flip this turn will be heads.');
    },
  },

};

