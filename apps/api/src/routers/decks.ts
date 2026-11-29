import { TRPCError } from '@trpc/server';
import { fillDeck, generation, isAceSpec, rngFrom } from '@poke-tcg/campaign';
import { prisma, type Card } from '@poke-tcg/db';
import { DECK_NAME_LENGTH, DECK_SIZE, MAX_UNOWN, maxCopiesOf, copiesOfName, unownCount, deckAutoFillInput, deckIdInput, deckImportInput, deckOrderInput, deckProblems, deckRenameInput, deckSaveInput, favoriteCardInput, favoriteDeckInput, type DeckRuleCard } from '@poke-tcg/shared';
import { ensureUser, type AuthUser } from '../auth.js';
import { catalogCards, catalogIndex, holoEnergyStyle, isBasicEnergyCard } from '../cards.js';
import { newSeed } from '../games.js';
import { cardPool } from '../pool.js';
import { unlockedPacks } from '../progress.js';
import { decodeDeck, encodeDeck, plainCards, withOwnHolos, type DeckList } from '../deck-codes.js';
import { parseDeckText, resolveDeckText } from '../deck-text.js';
import { protectedProcedure, router } from '../trpc.js';
import { holoTwins, lockedProblem, unlockedIds, type Unlocked } from '../unlocks.js';

/** The cards in these decks, for the unlocks a deck check needs (unlockedIds's `cardIds`). */
export const deckCardIds = (decks: { cards: { cardId: string }[] }[]) => decks.flatMap((d) => d.cards.map((c) => c.cardId));

/** What the deck rules need from a catalog row. */
export const ruleCard = (card: Pick<Card, 'name' | 'kind' | 'stage' | 'data'>, id: string): DeckRuleCard => ({
  name: card.name,
  kind: card.kind,
  stage: card.stage,
  basicEnergy: isBasicEnergyCard(card),
  ...(isAceSpec(id) && { aceSpec: true }),
});

/** What the deck checks read from a deck card's catalog row. */
type RuleFields = Pick<Card, 'name' | 'kind' | 'stage' | 'data'>;

/**
 * Decks with each card's catalog row (name, kind, stage, data) attached from the catalog, not joined from the Card table:
 * the join read every card's `data` JSON on each decks.list and run.overview (CLAUDE.md: card lookups go through catalog.ts).
 */
export async function withCatalogCards<D extends { cards: { cardId: string; quantity: number }[] }>(decks: D[]): Promise<(Omit<D, 'cards'> & { cards: { cardId: string; quantity: number; card: RuleFields }[] })[]> {
  const index = await catalogIndex();
  return decks.map((d) => ({
    ...d,
    cards: d.cards.map((c) => {
      const card = index.get(c.cardId);
      if (!card) throw new TRPCError({ code: 'INTERNAL_SERVER_ERROR', message: `Card ${c.cardId} is missing from the catalog` });
      return { cardId: c.cardId, quantity: c.quantity, card };
    }),
  }));
}

/** The user's deck with its cards, or NOT_FOUND (also for someone else's deck, so ids can't be probed). */
export async function loadOwnDeck(deckId: string, userId: string) {
  const deck = await prisma.deck.findUnique({ where: { id: deckId }, include: { cards: { select: { cardId: true, quantity: true } } } });
  if (!deck || deck.ownerId !== userId) throw new TRPCError({ code: 'NOT_FOUND', message: 'Deck not found' });
  return (await withCatalogCards([deck]))[0]!;
}

/** A deck's cosmetics (Deck.cardBack, mat, playmat, coin, assigned on the Cosmetics tab): each an id, or null for the default. */
export type DeckCosmetics = { cardBack: string | null; mat: string | null; playmat: string | null; coin: string | null };
export const deckCosmetics = (deck: DeckCosmetics): DeckCosmetics => ({ cardBack: deck.cardBack, mat: deck.mat, playmat: deck.playmat, coin: deck.coin });

/** One of the user's decks that they can change: not the automatic run deck, which copies the run's deck. */
async function loadEditableDeck(deckId: string, userId: string) {
  const deck = await loadOwnDeck(deckId, userId);
  if (deck.runId) throw new TRPCError({ code: 'BAD_REQUEST', message: "The run's deck follows your run: copy it to change it, or save it when the run is over" });
  return deck;
}

/** Why the deck's cards break the rules (see deckProblems). */
export const problemsOf = (cards: { cardId: string; quantity: number; card: Pick<Card, 'name' | 'kind' | 'stage' | 'data'> }[]) =>
  deckProblems(cards.map((c) => ({ card: ruleCard(c.card, c.cardId), quantity: c.quantity })));

/**
 * Why the deck can't be played: the rules, and cards the user hasn't unlocked (or more copies of a limited holo than
 * were gained; `limited` from holoTwins). Empty when it can.
 */
export const playProblems = (
  cards: { cardId: string; quantity: number; card: Pick<Card, 'name' | 'kind' | 'stage' | 'data'> }[],
  unlocked: Unlocked,
  limited: { has: (cardId: string) => boolean },
) => {
  const locked = lockedProblem(cards, unlocked, limited);
  return [...problemsOf(cards), ...(locked ? [locked] : [])];
};

/**
 * The user's deck, ready to battle with: its name, cards (one card id per card) and whether it's the automatic run deck,
 * or BAD_REQUEST with why it can't be played.
 */
export async function playableDeck(deckId: string, userId: string): Promise<{ name: string; cards: string[]; runDeck: boolean; cosmetics: DeckCosmetics }> {
  const deck = await loadOwnDeck(deckId, userId);
  const [unlocked, limited] = await Promise.all([unlockedIds(userId, prisma, { cardIds: deckCardIds([deck]) }), holoTwins()]);
  const [problem] = playProblems(deck.cards, unlocked, limited);
  if (problem) throw new TRPCError({ code: 'BAD_REQUEST', message: problem });
  return { name: deck.name, cards: deck.cards.flatMap((c) => Array<string>(c.quantity).fill(c.cardId)), runDeck: deck.runId !== null, cosmetics: deckCosmetics(deck) };
}

/** Remembers `deckId` as the deck the user played most recently (`User.lastDeckId`), the next run's deck to start with. */
export const markPlayed = (userId: string, deckId: string) => prisma.user.update({ where: { id: userId }, data: { lastDeckId: deckId } });

/** The position after the user's last deck, for a new one. */
const nextPosition = async (tx: Pick<typeof prisma, 'deck'>, userId: string) =>
  ((await tx.deck.aggregate({ where: { ownerId: userId }, _max: { position: true } }))._max.position ?? -1) + 1;

/**
 * Checks a card list a deck may be saved with, throwing BAD_REQUEST if it can't: each card once and in the catalog, no
 * more than 60 cards, 4 cards of a name or 4 Unown. It may be unfinished, and may hold cards the user hasn't unlocked
 * (or more copies of a holo than they've pulled): it just can't be played until they have (agreed with the user).
 * Returns the cards' catalog rows.
 */
async function checkCards(cards: DeckList['cards']) {
  if (new Set(cards.map((c) => c.cardId)).size !== cards.length) {
    throw new TRPCError({ code: 'BAD_REQUEST', message: 'Each card should be listed once' });
  }
  const rows = await catalogCards(cards.map((c) => c.cardId));
  if (rows.length !== cards.length) throw new TRPCError({ code: 'BAD_REQUEST', message: 'Unknown card in the deck' });
  const entries = cards.map((c) => ({ card: ruleCard(rows.find((r) => r.id === c.cardId)!, c.cardId), quantity: c.quantity }));
  const total = entries.reduce((n, e) => n + e.quantity, 0);
  if (total > DECK_SIZE) throw new TRPCError({ code: 'BAD_REQUEST', message: `A deck can't have more than ${DECK_SIZE} cards` });
  const over = entries.find((e) => !e.card.basicEnergy && copiesOfName(entries, e.card.name) > maxCopiesOf(e.card));
  if (over) throw new TRPCError({ code: 'BAD_REQUEST', message: `At most ${maxCopiesOf(over.card)} cards named ${over.card.name}` });
  if (unownCount(entries) > MAX_UNOWN) throw new TRPCError({ code: 'BAD_REQUEST', message: `At most ${MAX_UNOWN} Basic Pokémon with Unown in their names` });
  return rows;
}

/**
 * Saves a shared deck list (a share code's or a community deck's) as a new deck of the user's, at the end of their
 * list, with as many of their own holos as they have (withOwnHolos). `locked`: it holds cards they haven't unlocked.
 */
export async function importDeck(user: AuthUser, deck: DeckList): Promise<{ id: string; locked: boolean }> {
  const [unlocked, twins] = await Promise.all([unlockedIds(user.id), holoTwins()]);
  const cards = withOwnHolos(deck.cards, unlocked, twins);
  const rows = await checkCards(cards);
  await ensureUser(user);
  const locked = lockedProblem(cards.map((c) => ({ ...c, card: rows.find((r) => r.id === c.cardId)! })), unlocked, twins) !== null;
  return prisma.$transaction(async (tx) => {
    const created = await tx.deck.create({ data: { ownerId: user.id, name: deck.name || 'Imported deck', position: await nextPosition(tx, user.id) } });
    await tx.deckCard.createMany({ data: cards.map((c) => ({ ...c, deckId: created.id })) });
    return { id: created.id, locked };
  });
}

export const decksRouter = router({
  /**
   * The user's decks in their order (oldest first until they're reordered), with their cards and whether
   * each can be played (no problems, including locked cards).
   */
  list: protectedProcedure.query(async ({ ctx }) => {
    const decks = await withCatalogCards(await prisma.deck.findMany({
      where: { ownerId: ctx.user.id },
      orderBy: [{ position: 'asc' }, { createdAt: 'asc' }],
      include: { cards: { select: { cardId: true, quantity: true } } },
    }));
    // Only the decks' cards' unlocks, not the account's whole list.
    const [unlocked, limited] = await Promise.all([unlockedIds(ctx.user.id, prisma, { cardIds: deckCardIds(decks) }), holoTwins()]);
    return decks.map((d) => ({
      id: d.id,
      name: d.name,
      updatedAt: d.updatedAt,
      cardCount: d.cards.reduce((n, c) => n + c.quantity, 0),
      cards: d.cards.map((c) => ({ cardId: c.cardId, quantity: c.quantity })),
      problems: playProblems(d.cards, unlocked, limited),
      // Holds cards the user hasn't unlocked (or more of a holo than they've pulled): greyed out, tagged Locked.
      locked: lockedProblem(d.cards, unlocked, limited) !== null,
      // The automatic run deck: read-only, kept up to date with the run's deck.
      runDeck: d.runId !== null,
      // Starred on the Collection tab (offered under the run's deck choice).
      favorite: d.favorite,
      // The cosmetics assigned to it on the Cosmetics tab (null: the account's default).
      cosmetics: deckCosmetics(d),
    }));
  }),

  /**
   * The cards the user has unlocked, for the deck builder, with how many copies (only holo Energy has more than 1: a
   * deck holds no more than were pulled). Basic Energy always is, so it isn't listed.
   */
  unlocked: protectedProcedure.query(async ({ ctx }) => Object.fromEntries(await unlockedIds(ctx.user.id)) as Record<string, number>),

  /**
   * The deck builder's Auto-fill (the user's, 2026-11-28): the open deck's cards (an empty deck too) filled up to 60 by
   * fillDeck from the generation's cards: the user's own (a counted holo only as many as they have), or with `sets` any
   * card of the sets whose packs they've unlocked too (4 of each). Only reads: the builder shows the cards and the player
   * saves the deck as usual.
   */
  autoFill: protectedProcedure.input(deckAutoFillInput).query(async ({ ctx, input }) => {
    const [pool, unlocked, twins, packs, rows] = await Promise.all([cardPool(input.generation), unlockedIds(ctx.user.id), holoTwins(), input.source === 'sets' ? unlockedPacks(ctx.user.id) : new Set<string>(), catalogIndex()]);
    if (input.around && !pool.some((c) => c.def.id === input.around)) throw new TRPCError({ code: 'BAD_REQUEST', message: "That card isn't one of this generation's" });
    const limited = (id: string) => twins.has(id) || holoEnergyStyle(rows.get(id) ?? { data: {} }) !== null;
    const available = (id: string) => {
      const owned = unlocked.get(id);
      if (owned !== undefined) return limited(id) ? owned : 4;
      return !limited(id) && packs.has(id.slice(0, id.lastIndexOf('-'))) ? 4 : 0;
    };
    const start = input.cards.flatMap((c) => Array<string>(c.quantity).fill(c.cardId));
    const deck = fillDeck(pool, rngFrom(newSeed()), start, { rules: generation(input.generation).deckRules, available, types: input.types, ...(input.around && { around: input.around }) });
    const counts = new Map<string, number>();
    for (const id of deck) counts.set(id, (counts.get(id) ?? 0) + 1);
    return [...counts].map(([cardId, quantity]) => ({ cardId, quantity }));
  }),

  /** The ids of the cards the user has marked as favorites, the latest first. */
  favorites: protectedProcedure.query(async ({ ctx }) =>
    (await prisma.favoriteCard.findMany({ where: { userId: ctx.user.id }, orderBy: { createdAt: 'desc' }, select: { cardId: true } })).map((f) => f.cardId),
  ),

  /** Adds a card to the user's favorites, or takes it out (doing nothing if it's already in or out). */
  setFavorite: protectedProcedure.input(favoriteCardInput).mutation(async ({ ctx, input }) => {
    await ensureUser(ctx.user);
    const key = { userId: ctx.user.id, cardId: input.cardId };
    if (!input.favorite) {
      await prisma.favoriteCard.deleteMany({ where: key });
      return { ok: true };
    }
    if (!(await catalogIndex()).has(input.cardId)) throw new TRPCError({ code: 'BAD_REQUEST', message: 'No such card' });
    await prisma.favoriteCard.upsert({ where: { userId_cardId: key }, create: key, update: {} });
    return { ok: true };
  }),

  /** One of the user's decks: its name and card list. */
  get: protectedProcedure.input(deckIdInput).query(async ({ ctx, input }) => {
    const deck = await loadOwnDeck(input.deckId, ctx.user.id);
    return { id: deck.id, name: deck.name, cards: deck.cards.map((c) => ({ cardId: c.cardId, quantity: c.quantity })) };
  }),

  /**
   * Creates or replaces a deck. An unfinished deck can be saved (fewer than 60 cards, no Basic Pokémon yet), and one
   * with locked cards, but never one over 60 cards, with more than 4 cards of a name (1 of a Shining Pokémon or Miracle Energy), or with more than 4 Unown (checkCards).
   */
  save: protectedProcedure.input(deckSaveInput).mutation(async ({ ctx, input }) => {
    await checkCards(input.cards);
    if (input.deckId) await loadEditableDeck(input.deckId, ctx.user.id);
    else await ensureUser(ctx.user);
    const cards = input.cards.map((c) => ({ cardId: c.cardId, quantity: c.quantity }));
    // Replace the card list in one transaction, so a deck is never half saved.
    return prisma.$transaction(async (tx) => {
      const deck = input.deckId
        ? await tx.deck.update({ where: { id: input.deckId }, data: { name: input.name } })
        : await tx.deck.create({ data: { ownerId: ctx.user.id, name: input.name, position: await nextPosition(tx, ctx.user.id) } });
      await tx.deckCard.deleteMany({ where: { deckId: deck.id } });
      await tx.deckCard.createMany({ data: cards.map((c) => ({ ...c, deckId: deck.id })) });
      return { id: deck.id };
    });
  }),

  /** One of the user's decks as a share code (deck-codes.ts), its holos as their non-holo versions. */
  exportCode: protectedProcedure.input(deckIdInput).query(async ({ ctx, input }) => {
    const [deck, twins] = await Promise.all([loadOwnDeck(input.deckId, ctx.user.id), holoTwins()]);
    return { code: encodeDeck({ name: deck.name, cards: plainCards(deck.cards, twins) }) };
  }),

  /**
   * Saves a share code's deck, or a text deck list's (deck-text.ts), as a new deck of the user's (importDeck), even if
   * they haven't unlocked all its cards.
   */
  importCode: protectedProcedure.input(deckImportInput).mutation(async ({ ctx, input }) => {
    const deck = decodeDeck(input.code);
    if (deck) return importDeck(ctx.user, deck);
    const text = parseDeckText(input.code);
    if (!text) throw new TRPCError({ code: 'BAD_REQUEST', message: 'That isn\'t a deck code or a deck list: copy the whole code from Share, or a list like "4 Lickitung JU 38"' });
    if ('error' in text) throw new TRPCError({ code: 'BAD_REQUEST', message: text.error });
    const { deck: listed, missing } = await resolveDeckText(text.lines);
    if (missing.length) throw new TRPCError({ code: 'BAD_REQUEST', message: `No card found for ${missing.map((l) => `"${l}"`).join(', ')}` });
    return importDeck(ctx.user, listed);
  }),

  /** Renames one of the user's decks, leaving its cards as they are. */
  rename: protectedProcedure.input(deckRenameInput).mutation(async ({ ctx, input }) => {
    await loadEditableDeck(input.deckId, ctx.user.id);
    await prisma.deck.update({ where: { id: input.deckId }, data: { name: input.name } });
    return { ok: true };
  }),

  /** Stars one of the user's decks, or unstars it (not the automatic run deck). */
  favoriteDeck: protectedProcedure.input(favoriteDeckInput).mutation(async ({ ctx, input }) => {
    await loadEditableDeck(input.deckId, ctx.user.id);
    await prisma.deck.update({ where: { id: input.deckId }, data: { favorite: input.favorite } });
    return { ok: true };
  }),

  /** Copies one of the user's decks, as "<name> (copy)" at the end of the list. */
  duplicate: protectedProcedure.input(deckIdInput).mutation(async ({ ctx, input }) => {
    const deck = await loadOwnDeck(input.deckId, ctx.user.id);
    const suffix = ' (copy)';
    const name = deck.name.slice(0, DECK_NAME_LENGTH - suffix.length).trimEnd() + suffix;
    return prisma.$transaction(async (tx) => {
      const copy = await tx.deck.create({ data: { ownerId: ctx.user.id, name, position: await nextPosition(tx, ctx.user.id) } });
      await tx.deckCard.createMany({ data: deck.cards.map((c) => ({ deckId: copy.id, cardId: c.cardId, quantity: c.quantity })) });
      return { id: copy.id };
    });
  }),

  /** Puts the user's decks in a new order. It must list every one of their decks, once. */
  reorder: protectedProcedure.input(deckOrderInput).mutation(async ({ ctx, input }) => {
    const owned = await prisma.deck.findMany({ where: { ownerId: ctx.user.id }, select: { id: true } });
    const ids = new Set(input.deckIds);
    if (ids.size !== input.deckIds.length || ids.size !== owned.length || owned.some((d) => !ids.has(d.id))) {
      throw new TRPCError({ code: 'BAD_REQUEST', message: 'The order should list each of your decks once' });
    }
    await prisma.$transaction(input.deckIds.map((id, position) => prisma.deck.update({ where: { id }, data: { position } })));
    return { ok: true };
  }),

  delete: protectedProcedure.input(deckIdInput).mutation(async ({ ctx, input }) => {
    await loadEditableDeck(input.deckId, ctx.user.id);
    await prisma.deck.delete({ where: { id: input.deckId } });
    return { ok: true };
  }),
});
