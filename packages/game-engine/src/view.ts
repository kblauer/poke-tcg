import type { Attack, CardLibrary, EnergyType } from './cards.js';
import { DEFAULT_CPU_DIFFICULTY, type CpuDifficulty } from './cpu/index.js';
import { recallsAttacks } from './attacks.js';
import { attackDamageRanges, type DamageRange } from './cpu/shared.js';
import { opponentOf, poisonDamage, type BattleRule, type CardInstance, type GameState, type InPlayPokemon, type Phase, type PlayerId, type PlayerState } from './engine.js';
import { FACE_DOWN, type LogEntry, stadiumInPlay, stadiumsMuted } from './status.js';
import { seesOpponentHand } from './powers.js';
import { choiceAnswerer, pendingChoiceView, type PendingChoice, type PendingChoiceView } from './trainers.js';

/**
 * The pending choice as its answerer sees it. A question about the other player's cards (Hand Control: `answeredBy`) is built
 * from its player's side, so the answerer's "own" Pokémon are that player's opponent's: the board sides swap.
 */
function answererView(state: GameState, choice: PendingChoice): PendingChoiceView {
  const view = pendingChoiceView(state, choice);
  if (choiceAnswerer(choice) === choice.player) return view;
  if (view.kind === 'ownPokemon') return { kind: 'oppPokemon', prompt: view.prompt, options: view.options, ...(view.optional && { optional: true }), ...(view.moveMany && { moveMany: true }), ...(view.back !== undefined && { back: view.back }) };
  if (view.kind === 'oppPokemon') return { kind: 'ownPokemon', purpose: 'switchIn', prompt: view.prompt, options: view.options, ...(view.optional && { optional: true }), ...(view.moveMany && { moveMany: true }), ...(view.back !== undefined && { back: view.back }) };
  return view;
}

/**
 * Each state's attackDamageRanges (a WeakMap: it goes with the state), for the same state viewed more than once (the
 * player's view and each CPU frame's are asked for again): the ranges play every attack over every coin-flip pattern.
 * Only the current player's view has them, so the state alone is the key.
 */
const damageRanges = new WeakMap<GameState, (DamageRange | null)[]>();

function attackDamage(state: GameState, playerId: PlayerId): (DamageRange | null)[] {
  let ranges = damageRanges.get(state);
  if (!ranges) damageRanges.set(state, (ranges = attackDamageRanges(state, playerId)));
  return ranges;
}

/** What a single player is allowed to see. Never send raw GameState to a client. */
export interface PlayerView {
  version: number;
  phase: Phase;
  turn: number;
  you: PlayerId;
  currentPlayer: PlayerId;
  pendingPromotion: PlayerId | null;
  energyAttachedThisTurn: boolean;
  /**
   * The Pokémon (its baseUid) that may take a second Energy card from the hand this turn: α Growth or Harmonics
   * (`growthAttach`), or Blaine's Pokémon a second Fire Energy card (`blaineAttach`). Null when none may; the engine checks the rest.
   */
  secondAttach: string | null;
  retreatedThisTurn: boolean;
  winner: PlayerId | null;
  /** How the CPU opponent plays. */
  cpuDifficulty: CpuDifficulty;
  /** Rules from outside the cards (a run's events). */
  rules: BattleRule[];
  /** The Stadium card in play, shared by both players, and who played it. */
  stadium: { card: CardInstance; owner: PlayerId; facing?: PlayerId } | null;
  /** Wicked Wind: the last turn each Stadium and Pokémon Tool card in play has no effect (activeStadium reads it). */
  wickedWindUntil?: number;
  /** Last turn the current player used the Stadium (Lucky Stadium). */
  stadiumUsedTurn?: number;
  /**
   * On the player's turn, what each of their Active Pokémon's attacks would do to the Defending Pokémon now (least and
   * most, over coin flips and choices; null for one it can't use), so "10+" shows as the damage it does now.
   */
  attackDamage?: (DamageRange | null)[];
  /** Game log, oldest first. Only public information goes in it. */
  log: LogEntry[];
  /** Definitions for every card visible in this view (and nothing else). */
  cards: CardLibrary;
  self: {
    hand: CardInstance[];
    deckCount: number;
    prizeCount: number;
    /** Their Prize cards, in order, while they're face up (Here Comes Team Rocket!). */
    prizes?: CardInstance[];
    /** Prize cards turned face up one by one (Card-Flip Game), in Prize order; null while face down. */
    faceUpPrizes?: (CardInstance | null)[];
    discard: CardInstance[];
    /** Its Lost Zone (Lost Link), when it has cards. */
    lostZone?: CardInstance[];
    /** Its GX marker is turned over: it has used its GX attack this game (PlayerState's `gxUsed`). */
    gxUsed?: boolean;
    active: InPlayPokemon | null;
    /** Fixed slots; null = empty. */
    bench: (InPlayPokemon | null)[];
    /** Last turn no Pokémon Powers work (Goop Gas Attack). */
    powersOffUntil?: number;
    /** Ancient Wind: every Poké-Body is ignored this turn. */
    bodiesOffTurn?: number;
    /** Hex Maniac, played by this player: the last turn no Pokémon has Abilities. */
    hexManiacTurn?: number;
    /** Shadow Stitching, used on this player: the last turn their Pokémon have no Abilities. */
    stitchedUntil?: number;
    /** The lasting effects of attacks on this player, by field: whose attack set each and to what (Pokémon Ranger). */
    attackEffects?: PlayerState['attackEffects'];
    /** Last turn they can't attach Energy cards from the hand to their Active Pokémon (Freeze Lock). */
    freezeLockUntil?: number;
    /** The turn they last used Good Neighbor (once a turn, whichever Wigglytuff). */
    goodNeighborTurn?: number;
    healDanceTurn?: number;
    weatherTurn?: number;
    quickSearchTurn?: number;
    formChangeTurn?: number;
    happyDanceTurn?: number;
    powerTurns?: Record<string, number>;
    /** The last turn one of their Pokémon was Knocked Out (Minus Charge). */
    knockedOutTurn?: number;
    /** The types of their Pokémon Knocked Out lately (Diantha). */
    knockedOutTypes?: { turn: number; types: EnergyType[] };
    /** The last turn one of their Pokémon-GX or Pokémon-EX was Knocked Out (Cat Walk). */
    gxKnockedOutTurn?: number;
    /** The Supporter cards they played from the hand this turn (Shinobi Mastery), and Lt. Surge's Strategy's turn. */
    supportersPlayed?: { turn: number; names: string[] };
    surgeTurn?: number;
    /** A search this player must finish, with the cards it reveals to them. */
    pendingChoice: PendingChoiceView | null;
    /** Last turn this player can't play Trainer cards (Headache). */
    noTrainersUntil?: number;
    /** The turn they last played a Supporter card (only one each turn). */
    supporterTurn?: number;
    /** That Supporter card (in the discard pile; Detour, Delta Support), while it's in the discard pile, the hand or the Lost Zone. */
    supporterUid?: string;
    /** Last turn they can't play Supporter cards (Addictive Pollen). */
    noSupportersUntil?: number;
    /** Last turn they can't play Stadium cards (Frigid Breath). */
    noStadiumsUntil?: number;
    noItemsUntil?: number;
    /** The turn they last attached an Energy card from their hand to their Active Pokémon (Harvest Bounty). */
    activeEnergyTurn?: number;
    /** Setup: done placing Pokémon, waiting for the opponent. */
    ready?: boolean;
    /** A card they looked at with Peek, until their next action. */
    peek?: { card: CardInstance; label: string };
    /** Recall was played this turn: the Active Pokémon can use the attacks of the cards it evolved from (usableAttacks). */
    recall?: boolean;
    /** The attack their Pokémon last used (Barrier). */
    attackedWith?: { attack: Attack; source: string; turn: number };
  };
  opponent: {
    id: PlayerId;
    handCount: number;
    /** Their hand, when a power shows it (Clairvoyance). */
    hand?: CardInstance[];
    deckCount: number;
    prizeCount: number;
    /** Their Prize cards, in order, while they're face up (Here Comes Team Rocket!). */
    prizes?: CardInstance[];
    /** Prize cards turned face up one by one (Card-Flip Game), in Prize order; null while face down. */
    faceUpPrizes?: (CardInstance | null)[];
    discard: CardInstance[];
    /** Its Lost Zone (Lost Link), when it has cards. */
    lostZone?: CardInstance[];
    /** Its GX marker is turned over: it has used its GX attack this game (PlayerState's `gxUsed`). */
    gxUsed?: boolean;
    /** The last turn it played: "your opponent's last turn" (opponentsLastTurn, after an extra turn). */
    lastTurnPlayed?: number;
    /** Last turn no Pokémon Powers work (Goop Gas Attack). */
    powersOffUntil?: number;
    /** Ancient Wind: every Poké-Body is ignored this turn. */
    bodiesOffTurn?: number;
    /** Hex Maniac, played by this player: the last turn no Pokémon has Abilities. */
    hexManiacTurn?: number;
    /** Shadow Stitching, used on this player: the last turn their Pokémon have no Abilities. */
    stitchedUntil?: number;
    /** The lasting effects of attacks on this player, by field: whose attack set each and to what (Pokémon Ranger). */
    attackEffects?: PlayerState['attackEffects'];
    /** The attack their Pokémon last used (Watch and Learn). */
    attackedWith?: { attack: Attack; source: string; turn: number };
    /** Hidden while the players are still placing their Pokémon (setup). */
    active: InPlayPokemon | null;
    /** Fixed slots; null = empty. Hidden (all empty) during setup, like the active. */
    bench: (InPlayPokemon | null)[];
    /** Setup: done placing Pokémon. */
    ready?: boolean;
  };
}

/** PowerSituation.counts from what a player can see. */
export const viewCounts = (view: PlayerView) => ({
  deck: view.self.deckCount,
  prizes: view.self.prizeCount,
  faceUpPrizes: view.self.faceUpPrizes?.filter(Boolean).length ?? 0,
  oppDeck: view.opponent.deckCount,
  oppHand: view.opponent.handCount,
  oppPrizes: view.opponent.prizeCount,
});

export function getPlayerView(state: GameState, playerId: PlayerId): PlayerView {
  const me = state.players[playerId];
  if (!me) throw new Error('Not a player in this game');
  const oppId = opponentOf(state, playerId);
  const opp = state.players[oppId]!;

  // Lt. Surge's Secret Plan: the opponent's face-down cards are shown as FACE_DOWN, with nothing of the card itself.
  const hide = (p: InPlayPokemon | null): InPlayPokemon | null => (p?.faceDown ? { ...p, card: { uid: p.card.uid, defId: FACE_DOWN.id } } : p);
  // A Poisoned Active Pokémon's damage between turns with what adds to it (Virbank City Gym…), for its Poison tag.
  const poisoned = (id: PlayerId, p: InPlayPokemon | null): InPlayPokemon | null => {
    const total = p?.poison ? poisonDamage(state, id, p).damage : 0;
    return p && total !== p.poison && total ? { ...p, poisonBetweenTurns: total } : p;
  };
  const myActive = poisoned(playerId, me.active);
  const oppActive = state.phase === 'setup' ? null : poisoned(oppId, hide(opp.active));
  const oppBench = state.phase === 'setup' ? opp.bench.map(() => null) : opp.bench.map(hide);
  const pending = state.pendingChoice && choiceAnswerer(state.pendingChoice) === playerId ? answererView(state, state.pendingChoice) : null;
  const oppHand = seesOpponentHand(me, [me, opp], state.cards) ? opp.hand : undefined;
  const peek = state.peek?.player === playerId ? { card: state.peek.card, label: state.peek.label } : undefined;
  /** A player's Prize cards turned face up (Card-Flip Game). */
  const faceUp = (p: typeof me) => p.prizes.filter((c) => p.faceUpPrizes?.includes(c.uid));
  const inOrder = (p: typeof me) => p.prizes.map((c) => (p.faceUpPrizes?.includes(c.uid) ? c : null));
  const visible: CardInstance[] = [
    ...faceUp(me),
    ...faceUp(opp),
    ...me.hand,
    ...me.discard,
    ...opp.discard,
    // The Lost Zone is face up, both players' (it's shown: the user's, 2026-11-21, a card sent there was missing).
    ...(me.lostZone ?? []),
    ...(opp.lostZone ?? []),
    ...[me.active, ...me.bench, oppActive, ...oppBench].flatMap((p) => (p ? [p.card, ...p.evolvedFrom, ...p.energy, ...(p.attached ?? []).map((a) => a.card)] : [])),
    ...(pending?.kind === 'arrangeTop' || pending?.kind === 'oppHand' ? pending.cards : pending?.kind === 'pickFromDeck' || pending?.kind === 'pickFromDiscard' ? pending.options : []),
    ...(state.prizesFaceUp ? [...me.prizes, ...opp.prizes] : []),
    ...(oppHand ?? []),
    ...(peek ? [peek.card] : []),
    ...(stadiumInPlay(state) ? [stadiumInPlay(state)!.card] : []),
  ];
  // A log entry's animation names its Pokémon by uid (a Berry, Poison's damage): kept only while the player can see that card,
  // so a Pokémon gone back to its owner's hand or deck since (Super Scoop Up) isn't named there.
  const seen = new Set(visible.map((c) => c.uid));
  const log = (state.log ?? []).map((e) => {
    if ((!e.tool || seen.has(e.tool.uid)) && (!e.conditionDamage || seen.has(e.conditionDamage.uid))) return e;
    const { tool, conditionDamage, ...rest } = e;
    return { ...rest, ...(tool && seen.has(tool.uid) && { tool }), ...(conditionDamage && seen.has(conditionDamage.uid) && { conditionDamage }) };
  });
  const cards: CardLibrary = {};
  for (const c of visible) cards[c.defId] = c.defId === FACE_DOWN.id ? FACE_DOWN : state.cards[c.defId]!;

  return {
    version: state.version,
    phase: state.phase,
    turn: state.turn,
    you: playerId,
    currentPlayer: state.currentPlayer,
    pendingPromotion: state.pendingPromotion,
    energyAttachedThisTurn: state.energyAttachedThisTurn,
    secondAttach: [state.growthAttach, state.blaineAttach].find((uid) => uid !== undefined && uid !== 'done') ?? null,
    retreatedThisTurn: state.retreatedThisTurn ?? false,
    winner: state.winner,
    cpuDifficulty: state.cpuDifficulty ?? DEFAULT_CPU_DIFFICULTY,
    rules: state.rules ?? [],
    stadium: stadiumInPlay(state),
    ...(stadiumsMuted(state) && { wickedWindUntil: state.wickedWindUntil }),
    ...(state.stadiumUsedTurn !== undefined && { stadiumUsedTurn: state.stadiumUsedTurn }),
    ...(state.phase === 'playing' && state.currentPlayer === playerId && me.active && oppActive && { attackDamage: attackDamage(state, playerId) }),
    log,
    cards,
    self: {
      hand: me.hand,
      deckCount: me.deck.length,
      prizeCount: me.prizes.length,
      ...(state.prizesFaceUp && { prizes: me.prizes }),
      ...(faceUp(me).length && { faceUpPrizes: inOrder(me) }),
      discard: me.discard,
      active: myActive,
      bench: me.bench,
      ...(me.powersOffUntil !== undefined && { powersOffUntil: me.powersOffUntil }),
      ...(me.bodiesOffTurn !== undefined && { bodiesOffTurn: me.bodiesOffTurn }),
      ...(me.hexManiacTurn !== undefined && { hexManiacTurn: me.hexManiacTurn }),
      ...(me.stitchedUntil !== undefined && { stitchedUntil: me.stitchedUntil }),
      ...(me.attackEffects && { attackEffects: me.attackEffects }),
      ...(me.freezeLockUntil !== undefined && { freezeLockUntil: me.freezeLockUntil }),
      ...(me.goodNeighborTurn !== undefined && { goodNeighborTurn: me.goodNeighborTurn }),
      ...(me.healDanceTurn !== undefined && { healDanceTurn: me.healDanceTurn }),
      ...(me.weatherTurn !== undefined && { weatherTurn: me.weatherTurn }),
      ...(me.quickSearchTurn !== undefined && { quickSearchTurn: me.quickSearchTurn }),
      ...(me.formChangeTurn !== undefined && { formChangeTurn: me.formChangeTurn }),
      ...(me.happyDanceTurn !== undefined && { happyDanceTurn: me.happyDanceTurn }),
      ...(me.powerTurns && { powerTurns: me.powerTurns }),
      ...(me.knockedOutTurn !== undefined && { knockedOutTurn: me.knockedOutTurn }),
      ...(me.knockedOutTypes && { knockedOutTypes: me.knockedOutTypes }),
      ...(me.gxKnockedOutTurn !== undefined && { gxKnockedOutTurn: me.gxKnockedOutTurn }),
      ...(me.supportersPlayed && { supportersPlayed: me.supportersPlayed }),
      ...(me.surgeTurn !== undefined && { surgeTurn: me.surgeTurn }),
      pendingChoice: pending,
      noTrainersUntil: me.noTrainersUntil,
      ...(me.supporterTurn !== undefined && { supporterTurn: me.supporterTurn }),
      // Only while the player can see the card: a Supporter shuffled back into the deck (Rototiller) or put among the Prize cards keeps its uid hidden.
      ...(me.supporterUid !== undefined && [...me.discard, ...me.hand, ...(me.lostZone ?? [])].some((c) => c.uid === me.supporterUid) && { supporterUid: me.supporterUid }),
      ...(me.noSupportersUntil !== undefined && { noSupportersUntil: me.noSupportersUntil }),
      ...(me.noStadiumsUntil !== undefined && { noStadiumsUntil: me.noStadiumsUntil }),
      ...(me.noItemsUntil !== undefined && { noItemsUntil: me.noItemsUntil }),
      ...(me.activeEnergyTurn !== undefined && { activeEnergyTurn: me.activeEnergyTurn }),
      ...(me.lostZone?.length && { lostZone: me.lostZone }),
      ...(me.gxUsed && { gxUsed: true }),
      ...(me.ready && { ready: true }),
      ...(peek && { peek }),
      ...(recallsAttacks(state, me) && { recall: true }),
      ...(me.attackedWith && { attackedWith: me.attackedWith }),
    },
    opponent: {
      id: opp.id,
      handCount: opp.hand.length,
      ...(oppHand && { hand: oppHand }),
      deckCount: opp.deck.length,
      prizeCount: opp.prizes.length,
      ...(state.prizesFaceUp && { prizes: opp.prizes }),
      ...(faceUp(opp).length && { faceUpPrizes: inOrder(opp) }),
      discard: opp.discard,
      ...(opp.lostZone?.length && { lostZone: opp.lostZone }),
      ...(opp.gxUsed && { gxUsed: true }),
      ...(opp.lastTurnPlayed !== undefined && { lastTurnPlayed: opp.lastTurnPlayed }),
      ...(opp.powersOffUntil !== undefined && { powersOffUntil: opp.powersOffUntil }),
      ...(opp.bodiesOffTurn !== undefined && { bodiesOffTurn: opp.bodiesOffTurn }),
      ...(opp.hexManiacTurn !== undefined && { hexManiacTurn: opp.hexManiacTurn }),
      ...(opp.stitchedUntil !== undefined && { stitchedUntil: opp.stitchedUntil }),
      ...(opp.attackEffects && { attackEffects: opp.attackEffects }),
      ...(opp.attackedWith && { attackedWith: opp.attackedWith }),
      active: oppActive,
      bench: oppBench,
      ...(opp.ready && { ready: true }),
    },
  };
}
