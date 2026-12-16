// Small state helpers shared by the reducer and attack effects (no imports of engine values,
// so effect modules can use them without import cycles).
import { isLegend, lookupCard, namesMatch, type CardLibrary, type EnergyType, type PokemonCardDef } from './cards.js';
import type { CardInstance, GameState, InPlayPokemon, PlayerId, PlayerState, Target } from './engine.js';
import { nextRandom } from './rng.js';
import { powerEffect, trainerEffect } from './effects/index.js';
import { dauntingGuarded, gogglesGuarded, pokemonPower, powerActive } from './powers.js';

export const LOG_SIZE = 100;

/** A line in the game log. `player` is whose Pokémon or action it's about, if anyone's. */
export interface LogEntry {
  text: string;
  player: PlayerId | null;
  /** Running number across the whole game (the log itself is trimmed), so clients can spot new entries. Missing in older games. */
  n?: number;
  /** Set on coin flips, for the UI's coin animation. */
  coin?: { reason: string; heads: boolean };
  /**
   * Set when an attached Pokémon Tool works by itself (a Berry between turns), for the UI's animation over its Pokémon:
   * the Pokémon (its card's uid), the Tool's name, and the damage it healed (none: it cured Special Conditions).
   */
  tool?: { uid: string; name: string; heal?: number };
  /**
   * Set when a Special Condition does damage between turns (Poison, Burn), for the UI's animation over its Pokémon: the
   * Pokémon (its card's uid), the condition, and the damage it took (with the extra from Toxic Virus, Virbank City Gym…).
   */
  conditionDamage?: { uid: string; condition: 'Poison' | 'Burn'; damage: number };
}

export function addLog(state: GameState, text: string, player: PlayerId | null = null, coin?: LogEntry['coin']) {
  const log = (state.log ??= []);
  log.push({ text, player, n: (log.at(-1)?.n ?? 0) + 1, ...(coin && { coin }) });
  if (log.length > LOG_SIZE) log.splice(0, log.length - LOG_SIZE);
}

/** Logs a Pokémon Tool working by itself (LogEntry's `tool`). */
/** Logs a Special Condition's damage between turns with what it did (LogEntry's `conditionDamage`), for the board's animation. */
export function logConditionDamage(state: GameState, text: string, player: PlayerId, damage: NonNullable<LogEntry['conditionDamage']>) {
  addLog(state, text, player);
  state.log!.at(-1)!.conditionDamage = damage;
}

export function logTool(state: GameState, text: string, player: PlayerId, tool: NonNullable<LogEntry['tool']>) {
  addLog(state, text, player);
  state.log!.at(-1)!.tool = tool;
}

/** Flips a coin with the game's RNG and logs the result. True = heads. */
export function flipCoin(state: GameState, reason: string, player: PlayerId | null = null): boolean {
  const [r, next] = nextRandom(state.rngState);
  state.rngState = next;
  // A battle rule (a run's item) can make the player's next flips heads.
  const lucky = player === null ? undefined : state.rules?.find((rule) => rule.kind === 'luckyFlips' && rule.player === player && rule.flips > 0);
  if (lucky?.kind === 'luckyFlips') lucky.flips -= 1;
  // Hidden Power: every coin the player flips is tails for a turn.
  // Unlucky Wind: the opponent's working Active Shiftry makes the player's coins during their own turn tails.
  const tails = player !== null && ((state.players[player]?.tailsUntil ?? 0) >= state.turn || (state.unluckyWind === player && state.currentPlayer === player && !state.checkingUp));
  // Will: the player's first coin this turn is heads (their pick; agreed reading pending: always heads), then it's used up.
  const who = player === null ? undefined : state.players[player];
  const will = !!who && who.willTurn === state.turn;
  if (will) delete who!.willTurn;
  const heads = will || (!tails && (!!lucky || r < 0.5));
  addLog(state, `${reason}: ${heads ? 'heads' : 'tails'}.`, player, { reason, heads });
  return heads;
}

/** The Pokémon's name for the log; a face-down card (Secret Plan) stays secret. */
export const pokemonName = (state: GameState, pokemon: InPlayPokemon) => (pokemon.faceDown ? 'Face-down card' : lookupCard(state.cards, pokemon.card.defId).name);

/** Identifies a Pokémon in play across evolutions: the uid of its bottom card (Tail Wag, Pounce). */
export const baseUid = (pokemon: InPlayPokemon) => (pokemon.evolvedFrom[0] ?? pokemon.card).uid;

/** The card id whose attack and power effects apply: the copied card while Ditto is Transformed. */
export const effectId = (pokemon: InPlayPokemon) => pokemon.transformed ?? pokemon.card.defId;

/**
 * Whether the Pokémon has any Special Condition, Poisoned and Burned included. Pokémon Powers stop with any of them, also
 * the older ones printed "Asleep, Confused, or Paralyzed" (agreed with the user).
 */
/**
 * Every one of these cards is the same card: the same name, and attached the same way (a Pokémon attached as Energy, a converted
 * basic Energy card). A choice among them makes no difference, so it's made for the player (agreed: the same-card rule).
 */
export const sameCards = (cards: CardLibrary, options: readonly CardInstance[]) =>
  options.length > 0 &&
  new Set(
    options.map((c) => {
      const d = lookupCard(cards, c.defId);
      return `${d.name}|${d.kind === 'energy' && d.basic === false ? 's' : ''}|${c.provides ? `${c.provides.type}×${c.provides.amount}` : ''}|${c.converted?.type ?? ''}|${c.windless ? 'w' : ''}`;
    }),
  ).size === 1;

export const hasSpecialCondition = (pokemon: InPlayPokemon) => !!(pokemon.condition || pokemon.poison || pokemon.burned);

/** Removes every Special Condition from the Pokémon, Poisoned and Burned included (Full Heal, Rest, Lum Berry…). Doesn't log. */
export function clearSpecialConditions(pokemon: InPlayPokemon) {
  pokemon.condition = null;
  pokemon.poison = 0;
  pokemon.burned = false;
  delete pokemon.burnDamage;
  delete pokemon.paralyzedTurn;
}

/** The label of the Pokémon's Special Condition for messages: its Asleep/Confused/Paralyzed one first. */
export const specialConditionLabel = (pokemon: InPlayPokemon) =>
  pokemon.condition ? ({ asleep: 'Asleep', confused: 'Confused', paralyzed: 'Paralyzed' } as const)[pokemon.condition] : pokemon.burned ? 'Burned' : 'Poisoned';

/**
 * A card put face down onto the Bench by Lt. Surge's Secret Plan: a Basic Pokémon with no attacks, which is turned face
 * up (revealFaceDown) before anything could damage it, so its HP never matter.
 */
export const FACE_DOWN: PokemonCardDef = {
  id: 'face-down',
  kind: 'pokemon',
  name: 'Face-down card',
  imageUrl: null,
  type: 'colorless',
  hp: 990,
  stage: 'basic',
  evolvesFrom: null,
  attacks: [],
  retreatCost: 0,
};

/**
 * The card a Pokémon in play counts as. Usually its own; a Transformed Ditto is the Defending Pokémon's
 * card (type, HP, Weakness, Resistance, retreat cost, attacks and power) but keeps its name and stage,
 * and Transform when the copied card has no power. A face-down card (Secret Plan) is FACE_DOWN. Brock's Ninetales
 * with an Evolution card attached by Shapeshift is that card, keeping its own power. Koga's Ditto after Giant Growth
 * has 80 HP; Sabrina's Gastly's Gaseous Form adds 10 HP per Psychic Energy card (it works whatever its condition;
 * Stare stops it here, Toxic Gas and Goop Gas Attack don't, as this sees no other Pokémon). A submerged Lanturn is Water,
 * and Rocket's Hideout gives a Pokémon with Dark in its name 20 more HP. Kecleon's Energy Variation makes it every type of
 * basic Energy card attached (`types`), and Low Pressure System gives Grass and Lightning Pokémon 10 more HP.
 */
/** The Pokémon's top card is a Pokémon LV.X. */
export const levelledUp = (cards: CardLibrary, pokemon: InPlayPokemon) => {
  const top = lookupCard(cards, pokemon.card.defId);
  return top.kind === 'pokemon' && top.stage === 'levelUp';
};

/**
 * Whether an effect that removes "the highest Stage Evolution card" can reach the Pokémon (Flash Cannon, Devo Flash, Pull
 * Down…): an Evolution card is on it, under a Pokémon LV.X's card or not (agreed: Dialga LV.X, on a Basic Pokémon, has none).
 */
export function devolvable(cards: CardLibrary, pokemon: InPlayPokemon): boolean {
  return pokemon.evolvedFrom.length > (levelledUp(cards, pokemon) ? 1 : 0);
}

/**
 * An Evolved Pokémon: an Evolution card is on it. A Pokémon LV.X is the same stage as the card under it (a level-up card, no
 * Evolution card; agreed 2026-11-14), so a Basic Pokémon with a LV.X on it isn't one. Never `evolvedFrom.length` for this.
 */
export const isEvolved = devolvable;

/** The card on top of the Pokémon was played from the hand to evolve it: not a Basic Pokémon put into play, nor a level-up (the on-evolve powers). */
export const evolvedFromHand = (pokemon: InPlayPokemon) => pokemon.evolvedFrom.length > 0 && !pokemon.levelUpFrom;

/**
 * Takes the Pokémon's top card off it and returns it, the card under it on top again (Retro Energy, Volunteer, Level-Down):
 * `levelUpFrom` goes with a Pokémon LV.X's card. Any effect that takes a card off the top of a Pokémon goes through this.
 */
export function removeTopCard(pokemon: InPlayPokemon): CardInstance {
  const top = pokemon.card;
  pokemon.card = pokemon.evolvedFrom.pop()!;
  delete pokemon.levelUpFrom;
  delete pokemon.breakFrom;
  return top;
}

/**
 * Removes the Pokémon's highest Stage Evolution card and returns it, for the effect to put where it says. A Pokémon LV.X's card
 * on it is discarded with it (agreed). An effect that removes "the top card" (Retro Energy) takes the LV.X card itself instead.
 */
/** Sea of Nothingness: a Pokémon devolving keeps its Special Conditions (the next clearOnLeavingActive leaves them); Poison Sacs, its Poison. Every devolving calls it. */
export function seaKeeps(state: Pick<GameState, 'stadium' | 'turn' | 'wickedWindUntil' | 'cards' | 'players'>, pokemon: InPlayPokemon) {
  if (stadiumIs(state, 'Sea of Nothingness') && hasSpecialCondition(pokemon)) pokemon.seaKept = true;
  // Poison Sacs (the opponent's working Muk or Toxicroak): a devolving Pokémon stays Poisoned (the user's, 2026-12-15: clearOnLeavingActive keeps `sacsKept`).
  const sides = Object.values(state.players);
  const owner = sides.find((side) => side.active === pokemon || side.bench.includes(pokemon));
  const opp = owner && sides.find((side) => side !== owner);
  if (pokemon.poison && !pokemon.seaKept && opp && [opp.active, ...opp.bench].some((p) => !!p && !!pokemonPower(p)?.poisonSacs && powerActive(p, state.cards, sides))) pokemon.sacsKept = pokemon.poison;
}

export function removeTopEvolution(state: GameState, owner: PlayerState, pokemon: InPlayPokemon): CardInstance {
  seaKeeps(state, pokemon);
  if (levelledUp(state.cards, pokemon)) {
    const lvx = removeTopCard(pokemon);
    toDiscard(owner, lvx);
    addLog(state, `${lookupCard(state.cards, lvx.defId).name} LV.X was discarded with the card under it.`, owner.id);
  }
  return removeTopCard(pokemon);
}

/**
 * A Pokémon LEGEND half's other half among `pile`: the other card of that name, never a second copy of the same half (agreed
 * 2026-11-14; a reverse-holo print is the same half). The one pairing rule, from the hand (PLAY_BENCH), the deck or the discard pile.
 */
export function legendPair(cards: CardLibrary, half: CardInstance, pile: readonly CardInstance[]): CardInstance | undefined {
  const d = lookupCard(cards, half.defId);
  const print = (c: CardInstance) => c.defId.replace(/-reverse$/, '');
  return isLegend(d) ? pile.find((c) => c !== half && print(c) !== print(half) && lookupCard(cards, c.defId).name === d.name) : undefined;
}

/** A card leaving play as the card it is: an Electrode attached as Energy (Buzzap) is a Pokémon card again, a converted or windless Energy card its own. */
export const cleanCard = ({ provides: _, converted: _c, windless: _w, ...card }: CardInstance): CardInstance => card;

/**
 * Puts cards in `player`'s discard pile, as any effect or rule discards them: a Prism Star (◇) card goes to their Lost Zone
 * instead (printed on every one: "If this card would be put into the discard pile, put it in the Lost Zone instead."), from
 * anywhere (Knocked Out, discarded from the hand, the deck or a Pokémon, a Stadium replaced). The one way into a discard pile:
 * never `discard.push` (rules-lint fails).
 */
export function toDiscard(player: Pick<PlayerState, 'discard' | 'lostZone'>, ...cards: CardInstance[]): void {
  for (const card of cards) {
    if (card.prismStar) (player.lostZone ??= []).push(cleanCard(card));
    else player.discard.push(card);
  }
}

/**
 * Every card of a Pokémon in play, as they leave it: the cards under it, its own, the Energy cards (cleanCard) and everything
 * attached (Tools, a LEGEND's other half). Never spell the list out: the copies each dropped a different flag.
 */
export const cardsOf = (pokemon: InPlayPokemon): CardInstance[] => [...pokemon.evolvedFrom, pokemon.card, ...pokemon.energy.map(cleanCard), ...(pokemon.attached ?? []).map((a) => a.card)];

/** A card under the Pokémon has this name, whatever its case ("if Clefairy is evolved from Cleffa", "if Mantyke is anywhere under Mantine"). */
export function evolvedFromName(cards: CardLibrary, pokemon: InPlayPokemon, name: string): boolean {
  const key = name.toLowerCase();
  return pokemon.evolvedFrom.some((c) => {
    const d = lookupCard(cards, c.defId);
    return d.kind === 'pokemon' && d.name.toLowerCase() === key;
  });
}

/** The side has Pokémon with each of these names in play (the lake trio's Poké-Bodies). */
export const lakeTrio = (cards: CardLibrary, side: Pick<PlayerState, 'active' | 'bench'>, names: string[]) =>
  names.every((n) => [side.active, ...side.bench].some((p) => p && namesMatch(inPlayDef(cards, p).name, n)));

/**
 * A Pokémon BREAK's previous Evolution: the card it was put onto (null for any other Pokémon). The BREAK Evolution rule
 * (printed): it keeps that card's attacks, Ability, Weakness, Resistance and Retreat Cost; its HP is its own.
 */
export function breakBase(cards: CardLibrary, pokemon: InPlayPokemon): PokemonCardDef | null {
  const top = lookupCard(cards, pokemon.card.defId);
  const under = pokemon.evolvedFrom.at(-1);
  if (top.kind !== 'pokemon' || top.stage !== 'break' || !under) return null;
  const d = lookupCard(cards, under.defId);
  return d.kind === 'pokemon' ? d : null;
}

/** Its Ancient Trait (cards.ts' ANCIENT_TRAITS), as the card in play has it: never stopped (the user's, 2026-12-13). */
export const traitOf = (cards: CardLibrary, pokemon: InPlayPokemon) => (pokemon.faceDown ? undefined : inPlayDef(cards, pokemon).trait);

/**
 * θ Stop (an Ancient Trait): no effect of the opponent's Pokémon's Abilities on it (withThetaStop; attacks.ts' fromAttacker).
 * Stealthy Hood (a Pokémon Tool) works the same on the Pokémon it's attached to.
 */
export const thetaStop = (cards: CardLibrary, pokemon: InPlayPokemon) =>
  traitOf(cards, pokemon) === 'thetaStop' || (!pokemon.toolsMuted && (pokemon.attached ?? []).some((a) => a.tool && lookupCard(cards, a.card.defId).name === 'Stealthy Hood'));

/**
 * θ Stop: an Ability of `owner`'s Pokémon does nothing to their opponent's Pokémon with θ Stop (the user's, 2026-12-13: every
 * effect, damage counters, Special Conditions, its cards moved or removed, its place). `run` is the Ability's work (its use,
 * its hook as a card is played or an Energy attached, or the answer to a question it asked): whatever it did to such a Pokémon
 * is undone afterwards, the cards it took brought back. A question it leaves is marked (`abilityBy`), and answering it is
 * undone the same way (engine.ts' RESOLVE_CHOICE).
 */
export function withThetaStop<T>(state: GameState, owner: PlayerId, source: string, run: () => T): T {
  const opp = state.players[state.playerOrder.find((id) => id !== owner)!]!;
  const snaps = (['active', ...opp.bench.map((_, i) => i)] as Target[]).flatMap((slot) => {
    const p = slot === 'active' ? opp.active : opp.bench[slot];
    return p && thetaStop(state.cards, p) ? [{ slot, base: baseUid(p), was: structuredClone(p) }] : [];
  });
  const before = state.pendingChoice;
  const queued = state.queuedChoices?.length ?? 0;
  // Daunting Pose: no damage counters put on, or moved to, the opponent's guarded Benched Pokémon by the Ability either.
  const result = withBenchGuard(state, owner, source, run);
  // A question it leaves is the Ability's (abilityBy): answering it is guarded the same way (engine.ts' RESOLVE_CHOICE).
  if (state.pendingChoice && state.pendingChoice !== before) state.pendingChoice.abilityBy ??= owner;
  for (const c of state.queuedChoices?.slice(queued) ?? []) c.abilityBy ??= owner;
  for (const snap of snaps) undoGuarded(state, opp, snap, source);
  return result;
}

/**
 * Daunting Pose (the user's, 2026-12-15): the opponent's attacks put no damage counters on its player's Benched Pokémon, and
 * the opponent's Abilities put none on them nor move any to them, however they do it: placed through a question, put directly
 * or moved. `run` is an attack's or an Ability's work by `actor` (performAttack, withThetaStop, and the answer to a question
 * either left: `attackBy`, `abilityBy`); the damage counters any guarded Benched Pokémon gained during it are taken back (its
 * attack damage is prevented already, attacks.ts' benchCanTake), and counters moved off other Pokémon meanwhile (countersMoved)
 * go back where they came from. Older Poké-Powers and Poké-Bodies, and Trainer cards, never come here: they aren't stopped.
 */
/**
 * Attack damage each Pokémon has taken, as attacks.ts deals it (Metal Goggles: withBenchGuard tells it from damage counters put on
 * the Pokémon). By the Pokémon object, for the length of an action: nothing is kept in the state.
 */
export const attackDamageTaken = new WeakMap<InPlayPokemon, number>();

/** Notes attack damage dealt to `pokemon` (attackDamageTaken). */
export const noteAttackDamage = (pokemon: InPlayPokemon, damage: number) => void attackDamageTaken.set(pokemon, (attackDamageTaken.get(pokemon) ?? 0) + damage);

export function withBenchGuard<T>(state: GameState, actor: PlayerId, source: string, run: () => T): T {
  const side = state.players[state.playerOrder.find((id) => id !== actor)!]!;
  const sides = state.playerOrder.map((id) => state.players[id]!);
  const guarded = new Map(side.bench.flatMap((p) => (p && dauntingGuarded(side, sides, state.cards, p) ? [[baseUid(p), p.damage] as const] : [])));
  // Metal Goggles: its Metal Pokémon, Active or Benched, keeps only what the attack's damage put on it (attackDamageTaken).
  const goggled = new Map([side.active, ...side.bench].flatMap((p) => (p && !guarded.has(baseUid(p)) && gogglesGuarded(state.cards, p) ? [[p, { damage: p.damage, hit: attackDamageTaken.get(p) ?? 0 }] as const] : [])));
  if (!guarded.size && !goggled.size) return run();
  const movedBefore = { ...state.countersMoved };
  const result = run();
  let back = 0;
  for (const [p, was] of goggled) {
    const extra = p.damage - was.damage - ((attackDamageTaken.get(p) ?? 0) - was.hit);
    if (extra <= 0 || ![side.active, ...side.bench].includes(p)) continue;
    back += extra;
    p.damage -= extra;
    addLog(state, `Metal Goggles: no damage counters can be put on ${pokemonName(state, p)} (${source}).`, side.id);
  }
  for (const p of side.bench) {
    const was = p ? guarded.get(baseUid(p)) : undefined;
    if (!p || was === undefined || p.damage <= was) continue;
    back += p.damage - was;
    p.damage = was;
    addLog(state, `Daunting Pose: no damage counters can be put on ${pokemonName(state, p)} (${source}).`, side.id);
  }
  // Moved: those counters go back to the Pokémon they were moved off.
  for (const [uid, now] of Object.entries(state.countersMoved ?? {})) {
    const off = Math.min(back, now - (movedBefore[uid] ?? 0));
    const from = sides.flatMap((s) => [s.active, ...s.bench]).find((p) => p && baseUid(p) === uid);
    if (off <= 0 || !from) continue;
    from.damage += off;
    state.countersMoved![uid] = now - off;
    back -= off;
  }
  return result;
}

/**
 * withThetaStop (and the Pokémon guarded from Trainer cards, sm8-trainers.ts' withTrainerGuard): the guarded Pokémon put back as it
 * was (`was`, at `slot`), with every card of it taken back from where the effect put it. `gained`: what to do with cards the
 * effect put on it (θ Stop: nothing, as before; 'discard': into their owner's discard pile, so none is lost). `label` names the guard.
 */
export function undoGuarded(state: GameState, side: PlayerState, snap: { slot: Target; base: string; was: InPlayPokemon }, source: string, label = 'θ Stop', gained?: 'discard') {
  const slots = ['active', ...side.bench.map((_, i) => i)] as Target[];
  const at = (t: Target) => (t === 'active' ? side.active : side.bench[t]) ?? null;
  const put = (t: Target, p: InPlayPokemon | null) => (t === 'active' ? (side.active = p) : (side.bench[t] = p));
  const nowAt = slots.find((t) => { const p = at(t); return !!p && baseUid(p) === snap.base; });
  const now = nowAt === undefined ? null : at(nowAt);
  if (now && nowAt === snap.slot && JSON.stringify(now) === JSON.stringify(snap.was)) return;
  const uids = new Set(cardsOf(snap.was).map((c) => c.uid));
  if (gained === 'discard' && now) toDiscard(side, ...cardsOf(now).filter((c) => !uids.has(c.uid) && c.uid !== now.card.uid && !now.evolvedFrom.includes(c)));
  for (const player of Object.values(state.players)) {
    player.hand = player.hand.filter((c) => !uids.has(c.uid));
    player.deck = player.deck.filter((c) => !uids.has(c.uid));
    player.discard = player.discard.filter((c) => !uids.has(c.uid));
    if (player.lostZone) player.lostZone = player.lostZone.filter((c) => !uids.has(c.uid));
    for (const p of [player.active, ...player.bench]) {
      if (!p || p === now) continue;
      p.energy = p.energy.filter((c) => !uids.has(c.uid));
      if (p.attached) p.attached = p.attached.filter((a) => !uids.has(a.card.uid));
    }
  }
  const occupant = at(snap.slot);
  // Switched to another place: whatever took its place goes back there. Gone from play: whatever took its place goes to the Bench.
  if (now && nowAt !== undefined && nowAt !== snap.slot) put(nowAt, occupant && occupant !== now ? occupant : null);
  else if (!now && occupant) {
    const free = openBenchSlot(side, state.cards, activeStadium(state)?.card);
    if (free >= 0) side.bench[free] = occupant;
  }
  put(snap.slot, snap.was);
  addLog(state, `${label}: ${source} had no effect on ${pokemonName(state, snap.was)}.`, side.id);
}

/** How many Pokémon Tools the Pokémon may have attached: 1, or 2 with θ Double (an Ancient Trait) or a working Double Drive (refreshHideout's `doubleDrive`). */
export const toolLimit = (cards: CardLibrary, pokemon: InPlayPokemon) => (traitOf(cards, pokemon) === 'thetaDouble' || pokemon.doubleDrive ? 2 : 1);

/** Whether another Pokémon Tool may be attached to the Pokémon (the one-Tool rule, toolLimit). Every Tool attachment checks this. */
export const toolRoom = (cards: CardLibrary, pokemon: InPlayPokemon) => (pokemon.attached ?? []).filter((a) => a.tool).length < toolLimit(cards, pokemon);

/**
 * Ω Barrier (an Ancient Trait): the opponent's Trainer cards but Pokémon Tools and Stadiums do nothing to it (the user's,
 * 2026-12-13: Lysandre can't switch it either). Trainer choices skip it (trainers.ts' withoutProof); a Trainer reaching the
 * opponent's Pokémon with no choice checks this. Unnerve (Forbidden Light's Pyroar, an Ability: the opponent's Item and
 * Supporter cards, the same cards) too, while it works (refreshHideout's `unnerved`).
 */
export const omegaBarrier = (cards: CardLibrary, pokemon: InPlayPokemon | null | undefined) => !!pokemon && (traitOf(cards, pokemon) === 'omegaBarrier' || !!pokemon.unnerved);

/** A Pokémon LV.X's previous level: the card it was put onto (null for any other Pokémon). */
export function previousLevel(cards: CardLibrary, pokemon: InPlayPokemon): PokemonCardDef | null {
  const top = lookupCard(cards, pokemon.card.defId);
  const under = pokemon.evolvedFrom.at(-1);
  if (top.kind !== 'pokemon' || top.stage !== 'levelUp' || !under) return null;
  const d = lookupCard(cards, under.defId);
  return d.kind === 'pokemon' ? d : null;
}

/** The types a Memory card (Fighting Memory…) can make Silvally-GX. */
const MEMORY_TYPES: readonly EnergyType[] = ['grass', 'fire', 'water', 'lightning', 'psychic', 'fighting', 'darkness', 'metal', 'dragon', 'fairy'];

export function inPlayDef(cards: CardLibrary, pokemon: InPlayPokemon): PokemonCardDef {
  if (pokemon.faceDown) return FACE_DOWN;
  const own = lookupCard(cards, pokemon.card.defId) as PokemonCardDef;
  let d: PokemonCardDef = own;
  if (pokemon.transformed) {
    const copy = lookupCard(cards, pokemon.transformed) as PokemonCardDef;
    d = { ...copy, name: own.name, stage: own.stage, evolvesFrom: own.evolvesFrom, evolvesFromBasic: own.evolvesFromBasic, power: copy.power ?? own.power };
  } else if (shapeshiftCard(pokemon)) {
    d = { ...(lookupCard(cards, shapeshiftCard(pokemon)!.defId) as PokemonCardDef), power: own.power };
  } else if (pokemon.shiftedType) d = { ...own, type: pokemon.shiftedType, types: undefined };
  // Multitype: a Pokémon LV.X of its previous level's type.
  if (!pokemon.transformed && pokemon.levelUpFrom && powerEffect(own.id)?.multitype) {
    const before = previousLevel(cards, pokemon);
    if (before) d = { ...d, type: before.type, types: before.types };
  }
  // Crystal Type: the type of the basic Energy card attached from the hand, until the end of the turn.
  if (pokemon.crystalType) d = { ...d, type: pokemon.crystalType, types: undefined };
  // Type Switch: the type chosen, until the end of its player's next turn.
  if (pokemon.effects?.typeSwitch) d = { ...d, type: pokemon.effects.typeSwitch.type, types: undefined };
  // Type Change: the Defending Pokémon's types, until the end of the turn.
  if (pokemon.typesCopied?.length) d = { ...d, type: pokemon.typesCopied[0]!, types: pokemon.typesCopied.length > 1 ? pokemon.typesCopied : undefined };
  // Submerge: Lanturn is a Water Pokémon until the end of the turn.
  if (pokemon.submerged !== undefined) d = { ...d, type: 'water', types: undefined };
  // Crystal Shard: Colorless while it's attached.
  if (pokemon.attached?.some((a) => a.tool && lookupCard(cards, a.card.defId).name === 'Crystal Shard')) d = { ...d, type: 'colorless', types: undefined };
  // The Memories (Fighting Memory, Psychic Memory…): the Silvally-GX it's attached to is its type.
  const memory = namesMatch(d.name, 'Silvally-GX') ? pokemon.attached?.find((a) => a.tool && / Memory$/.test(lookupCard(cards, a.card.defId).name)) : undefined;
  // Electric Memory: Lightning (the games' names, the cards' types).
  const word = memory && lookupCard(cards, memory.card.defId).name.replace(/ Memory$/, '').toLowerCase();
  const remembered = word && ((({ electric: 'lightning', dark: 'darkness', steel: 'metal' }) as Record<string, EnergyType>)[word] ?? (word as EnergyType));
  if (remembered && MEMORY_TYPES.includes(remembered)) d = { ...d, type: remembered, types: undefined };
  // Energy Variation (a Poké-Body): every type of basic Energy card attached, while it works (refreshHideout).
  const varied = pokemon.variedTypes;
  if (varied?.length) {
    d = { ...d, type: varied[0]! };
    if (varied.length > 1) d.types = varied;
    else delete d.types;
  }
  // A Pokémon LV.X shows the power it can use (pokemonPower): its own, or its previous level's when it has none or only a Poké-Body.
  const previous = !pokemon.transformed && pokemon.levelUpFrom ? previousLevel(cards, pokemon) : null;
  if (previous?.power && (!d.power || (powerEffect(own.id)?.body && powerEffect(previous.id)?.use))) d = { ...d, power: previous.power };
  // A Pokémon BREAK: its previous Evolution's Ability, Weakness, Resistance and Retreat Cost.
  const base = !pokemon.transformed && !shapeshiftCard(pokemon) ? breakBase(cards, pokemon) : null;
  if (base) {
    d = { ...d, power: d.power ?? base.power, weakness: base.weakness, resistance: base.resistance, retreatCost: base.retreatCost };
    delete d.moreWeakness;
    delete d.moreResistance;
    if (base.moreWeakness) d.moreWeakness = base.moreWeakness;
    if (base.moreResistance) d.moreResistance = base.moreResistance;
  }
  // Strange Cave, Holon Fossil, Influence: a Stage 1 Fossil Pokémon put into play as a Basic Pokémon (while it's the top card).
  if (pokemon.asBasic && !pokemon.evolvedFrom.length) d = { ...d, stage: 'basic' };
  if (pokemon.effects?.giantGrowth) d = { ...d, hp: 80 };
  // Sunbeam: Lunatone's HP is now 80 while its player has a Solrock with it working.
  if (pokemon.hpSet) d = { ...d, hp: pokemon.hpSet };
  // Crystal Wall: Black Kyurem-EX's maximum HP is 300 (a Tool's `toolHp`).
  const toolHp = (pokemon.attached ?? []).map((a) => (a.tool ? trainerEffect(a.card.defId)?.toolHp?.(d) : undefined)).find(Boolean);
  if (toolHp) d = { ...d, hp: toolHp };
  if (pokemon.hpPlus) d = { ...d, hp: d.hp + pokemon.hpPlus };
  // Unown E's EQUIP: attached as a Pokémon Tool, 10 more HP.
  if (pokemon.attached?.some((a) => a.tool && a.equip && lookupCard(cards, a.card.defId).name === 'Unown E')) d = { ...d, hp: d.hp + 10 };
  // Low Pressure System: 10 more HP for a Grass or Lightning Pokémon.
  if (pokemon.lowPressure) d = { ...d, hp: d.hp + 10 };
  // Aspertia City Gym: 20 more HP for a Colorless Pokémon.
  if (pokemon.aspertia) d = { ...d, hp: d.hp + 20 };
  // Rocket's Hideout: 20 more HP for a Pokémon with Dark in its name.
  if (pokemon.hideout) d = { ...d, hp: d.hp + 20 };
  if (own.power?.name === 'Gaseous Form' && pokemon.powerOffUntil === undefined) {
    const psychic = pokemon.energy.filter((e) => {
      const ed = !e.provides && lookupCard(cards, e.defId);
      return ed && ed.kind === 'energy' && (!!ed.anyType || (ed.energyType === 'psychic' && ed.basic !== false));
    }).length;
    if (psychic) d = { ...d, hp: d.hp + 10 * psychic };
  }
  return d;
}

/** A δ Pokémon in play: δ on its card, or (Holon Veil) any Pokémon of a player whose Ampharos δ's Holon Veil works (`veiled`). */
export const isDelta = (cards: CardLibrary, pokemon: InPlayPokemon) => !!pokemon.veiled || / δ$/.test(inPlayDef(cards, pokemon).name);

/** A Team Plasma Pokémon in play: Team Plasma on its card, or Team Plasma Badge attached to it (Plasma Freeze). */
export const isPlasmaPokemon = (cards: CardLibrary, pokemon: InPlayPokemon) =>
  !!inPlayDef(cards, pokemon).teamPlasma || !!pokemon.attached?.some((a) => a.tool && lookupCard(cards, a.card.defId).name === 'Team Plasma Badge');

/** A δ Pokémon card out of play (deck, hand, discard pile): δ on it, or any Pokémon card of a player with Holon Veil (`veiled`). */
export const isDeltaCard = (def: { kind: string; name: string; trainerText?: string }, veiled = false) => def.kind === 'pokemon' && !def.trainerText && (veiled || / δ$/.test(def.name));

/** The Evolution card Shapeshift attached to Brock's Ninetales, if any. */
export const shapeshiftCard = (pokemon: InPlayPokemon) => pokemon.attached?.find((a) => a.shapeshift)?.card;

/**
 * Turns a face-down card (Secret Plan) of `owner` face up: if it isn't a Basic Pokémon card, it's discarded with every
 * card attached. Returns whether it's still in play.
 */
export function revealFaceDown(state: GameState, owner: PlayerId, pokemon: InPlayPokemon): boolean {
  if (!pokemon.faceDown) return true;
  delete pokemon.faceDown;
  const player = state.players[owner]!;
  const def = lookupCard(state.cards, pokemon.card.defId);
  addLog(state, `The face-down card is ${def.name}.`, owner);
  if (def.kind === 'pokemon' && def.stage === 'basic' && !def.trainerText) return true;
  toDiscard(player, pokemon.card, ...pokemon.energy.map(cleanCard), ...(pokemon.attached ?? []).map((a) => a.card));
  if (player.active === pokemon) player.active = null;
  else player.bench = player.bench.map((p) => (p === pokemon ? null : p));
  addLog(state, `It isn't a Basic Pokémon, so it was discarded with every card attached.`, owner);
  return false;
}

/** Brock's Protection is attached: the opponent's attacks and Trainer cards can't remove its Energy cards. */
export const energyProtected = (cards: CardLibrary, pokemon: InPlayPokemon) =>
  (pokemon.attached ?? []).some((a) => lookupCard(cards, a.card.defId).name === "Brock's Protection");

/**
 * After a Pokémon evolves. θ Max (an Ancient Trait): a Pokémon that becomes this one is healed of all its damage. Viridian
 * City Gym: a Pokémon with Giovanni in its name that just evolved has 2 damage counters removed (or 1).
 */
export function evolvedHook(state: GameState, owner: PlayerId, pokemon: InPlayPokemon) {
  // Sea of Nothingness: evolving doesn't remove Special Conditions (those clearOnLeavingActive just removed come back).
  const kept = pokemon.clearedConditions;
  delete pokemon.clearedConditions;
  if (kept && stadiumIs(state, 'Sea of Nothingness')) {
    Object.assign(pokemon, kept);
    addLog(state, `Sea of Nothingness: ${pokemonName(state, pokemon)} keeps its Special Conditions.`, owner);
  }
  if (pokemon.damage > 0 && traitOf(state.cards, pokemon) === 'thetaMax') {
    addLog(state, `θ Max: healed ${pokemon.damage} damage from ${pokemonName(state, pokemon)}.`, owner);
    pokemon.damage = 0;
  }
  const stadium = activeStadium(state)?.card;
  if (!stadium || lookupCard(state.cards, stadium.defId).name !== 'Viridian City Gym') return;
  if (!pokemonName(state, pokemon).includes('Giovanni') || pokemon.damage < 10) return;
  const healed = Math.min(20, pokemon.damage);
  pokemon.damage -= healed;
  addLog(state, `Viridian City Gym: removed ${healed / 10} damage counter${healed === 10 ? '' : 's'} from ${pokemonName(state, pokemon)}.`, owner);
}

/**
 * Wicked Wind (Shiftry, Steam Siege): until the end of the opponent's next turn (`wickedWindUntil`, through the Pokémon
 * Checkup after it, as Hex Maniac), each Stadium and Pokémon Tool card in play has no effect, those played meanwhile too.
 * The Tools are muted by refreshHideout (`toolsMuted`, toolsOf); the Stadium by activeStadium.
 */
export const stadiumsMuted = (state: Pick<GameState, 'turn' | 'wickedWindUntil'>) => (state.wickedWindUntil ?? -1) >= state.turn;

/**
 * The Stadium in play for what it does: none while its effect is off (Wicked Wind). Every read of a Stadium's own effect goes
 * through this, stadiumIs or activeStadiumName (rules-lint.test.ts); handling the Stadium as a card is stadiumInPlay.
 */
export const activeStadium = (state: Pick<GameState, 'stadium' | 'turn' | 'wickedWindUntil'>) => (state.stadium && !stadiumsMuted(state) ? state.stadium : null);

/** The name of the Stadium in play whose effect works (activeStadium), or null. */
export const activeStadiumName = (state: Pick<GameState, 'stadium' | 'turn' | 'wickedWindUntil' | 'cards'>) => {
  const stadium = activeStadium(state);
  return stadium ? lookupCard(state.cards, stadium.card.defId).name : null;
};

/** The Stadium in play is the one named and its effect works (activeStadium). */
export const stadiumIs = (state: Pick<GameState, 'stadium' | 'turn' | 'wickedWindUntil' | 'cards'>, name: string) => activeStadiumName(state) === name;

/**
 * The Stadium card in play, whether its effect works or not: for handling it as a card (playing, replacing or discarding one,
 * the same-name rule, the board) and for other cards' text asking whether a (named) Stadium card is in play.
 */
export const stadiumInPlay = (state: Pick<GameState, 'stadium'>) => state.stadium ?? null;

/** The name of the Stadium card in play, whether its effect works or not (stadiumInPlay), or null. */
export const stadiumInPlayName = (state: Pick<GameState, 'stadium' | 'cards'>) => {
  const stadium = stadiumInPlay(state);
  return stadium ? lookupCard(state.cards, stadium.card.defId).name : null;
};

/**
 * The first empty Bench slot a Pokémon can be put into, or -1 when the Bench is full: 5 Pokémon, 3 while Giant Stump or 4 while Narrow Gym
 * is the Stadium in play (`stadium`).
 */
export function openBenchSlot(of: BenchOf, cards: CardLibrary, stadium?: CardInstance | null): number {
  return benchRoom(of, cards, stadium) > 0 ? benchOf(of).indexOf(null) : -1;
}

/** A Bench, or its player, whose Bench may hold fewer (`benchLimit`: the opponent's Dittobolic). */
type BenchOf = readonly (InPlayPokemon | null)[] | { bench: readonly (InPlayPokemon | null)[]; benchLimit?: number };
const benchOf = (of: BenchOf) => ('bench' in of ? of.bench : of);

/** How many more Pokémon the Bench can hold (see openBenchSlot). */
export function benchRoom(of: BenchOf, cards: CardLibrary, stadium?: CardInstance | null): number {
  const bench = benchOf(of);
  const name = stadium && lookupCard(cards, stadium.defId).name;
  const limit = Math.min(name === 'Narrow Gym' ? 4 : name === 'Giant Stump' ? 3 : bench.length, ('bench' in of && of.benchLimit) || bench.length);
  return Math.max(0, limit - bench.filter(Boolean).length);
}

/** Damage counters moved off a Pokémon, not removed: Heal Block lets them go (engine.ts). */
/**
 * "Your opponent's last turn" (the user's, 2026-12-16): the last turn the opponent played (their `lastTurnPlayed`), which an
 * extra turn (Timeless-GX, Supreme Puff-GX) puts further back than turn - 1; turn - 1 when it isn't known (a view, a test).
 * Every "during your opponent's last turn" reads it (rules-lint fails on `turn - 1` by hand).
 */
export const opponentsLastTurn = (turn: number, lastTurnPlayed?: number) => lastTurnPlayed ?? turn - 1;

export function countersMoved(state: Pick<GameState, 'countersMoved'>, from: InPlayPokemon, amount: number) {
  if (amount <= 0) return;
  const moved = (state.countersMoved ??= {});
  moved[baseUid(from)] = (moved[baseUid(from)] ?? 0) + amount;
}

/**
 * Benching or evolving removes Special Conditions (Burned and Poisoned included) and the effects of attacks, except the
 * ones that last while it stays in play (Leek Slap, Hyper Needle).
 */
export function clearOnLeavingActive(pokemon: InPlayPokemon) {
  // Dark Engage: its Darkness type ends when it leaves the Active Spot.
  if (pokemon.darkEngaged) {
    delete pokemon.typesCopied;
    delete pokemon.darkEngaged;
  }
  // Ion Coating ends when the Active Pokémon leaves the Active spot.
  for (const e of pokemon.energy) if (e.converted?.activeOnly) delete e.converted;
  // Sea of Nothingness: a devolved Pokémon keeps its Special Conditions (removeTopEvolution's `seaKept`); an evolved one gets
  // back those removed here (evolvedHook).
  if (pokemon.seaKept) delete pokemon.seaKept;
  else {
    const { condition, poison, burned, burnDamage, paralyzedTurn } = pokemon;
    if (hasSpecialCondition(pokemon)) pokemon.clearedConditions = { condition, poison, burned, ...(burnDamage !== undefined && { burnDamage }), ...(paralyzedTurn !== undefined && { paralyzedTurn }) };
    else delete pokemon.clearedConditions;
    clearSpecialConditions(pokemon);
    // Poison Sacs: a devolved Pokémon stays Poisoned (removeTopEvolution's `sacsKept`).
    if (pokemon.sacsKept) pokemon.poison = pokemon.sacsKept;
  }
  delete pokemon.sacsKept;
  // Knockout Reviver lasts wherever the Pokémon goes (the user's, 2026-12-15).
  const { leekSlapUsed, usedOnce, noPrizesUntil } = pokemon.effects ?? {};
  pokemon.effects = { ...(leekSlapUsed && { leekSlapUsed }), ...(usedOnce && { usedOnce }), ...(noPrizesUntil !== undefined && { noPrizesUntil }) };
}

// Lasting effects of attacks (Pokémon Ranger removes them, on both players and their Pokémon; Bodyguard keeps the
// opponent's off its player). On a Pokémon: its `effects` (PokemonEffects, all an attack's but the records below and the
// keys something else set, `notByAttack`) and the markers attacks put on it. On a player: the fields attacks set
// (ATTACK_PLAYER_EFFECTS), each recorded with whose attack set it (`attackEffects`, attacks.ts). Damage and Special
// Conditions are never among them.

/** PlayerState fields attacks set on either player: locks (no Items, no Supporters…, can't draw, every coin tails…) and boosts or protections (Protective Flame, Ice Pillar, Dragon Dance). */
export const ATTACK_PLAYER_EFFECTS = [
  'noTrainersUntil', 'noSupportersUntil', 'noStadiumsUntil', 'noItemsUntil', 'noItemCardsUntil', 'noSpecialEnergyUntil', 'noToolsStadiumsUntil', 'tailsUntil', 'trainerFlipUntil',
  'freezeLockUntil', 'landShakeUntil', 'noDrawTurn', 'noHandEvolveTurn', 'stitchedUntil', 'powersOffUntil', 'benchProtectedUntil', 'icePillar', 'dragonDanceTurn',
  'noHandCardsUntil', 'noAbilityPokemonUntil', 'noAttacksUntil', 'noGXAttacks',
] as const satisfies readonly (keyof PlayerState)[];
export type AttackPlayerEffect = (typeof ATTACK_PLAYER_EFFECTS)[number];

/** PokemonEffects keys that are records of what happened, not effects on it (Pokémon Ranger leaves them). */
const EFFECT_RECORDS: readonly (keyof NonNullable<InPlayPokemon['effects']>)[] = ['leekSlapUsed', 'usedOnce', 'lastAttack', 'attackedOn', 'tentaclesPaid', 'linkLightning', 'omegaBarrage', 'notByAttack'];

/** Whether an effect's value still applies on `turn`: a turn number is the last turn it does (`until`, `turn`); a marker or a changed type stays. */
const lasting = (value: unknown, turn: number): boolean => {
  if (typeof value === 'number') return value >= turn;
  if (value && typeof value === 'object') {
    const v = value as { until?: number; turn?: number };
    return lasting(v.until ?? v.turn ?? Infinity, turn);
  }
  return !!value;
};

/** These keys of the Pokémon's effects were set by an Ability, a Poké-Power or Poké-Body, a Trainer card or a Stadium, not an attack (Pokémon Ranger leaves them). */
export function markNotByAttack(pokemon: InPlayPokemon, ...keys: (keyof NonNullable<InPlayPokemon['effects']>)[]) {
  const e = (pokemon.effects ??= {});
  e.notByAttack = [...new Set([...(e.notByAttack ?? []), ...keys])];
}

/** The lasting effects of attacks on this Pokémon now, by name (PokemonEffects keys and its markers). */
export function attackEffectsOn(pokemon: InPlayPokemon, turn: number): string[] {
  const e = pokemon.effects ?? {};
  const keys = (Object.keys(e) as (keyof typeof e)[]).filter((k) => !EFFECT_RECORDS.includes(k) && !e.notByAttack?.includes(k) && lasting(e[k], turn));
  return [
    ...keys,
    ...(pokemon.charCounter ? ['charCounter'] : []),
    ...(pokemon.lightningRod ? ['lightningRod'] : []),
    ...(pokemon.shockwave ? ['shockwave'] : []),
    ...(pokemon.powerOffUntil !== undefined && !pokemon.gazed && pokemon.powerOffUntil >= turn ? ['powerOffUntil'] : []),
    ...(pokemon.painted ? ['painted'] : []),
  ];
}

/** Removes every lasting effect of attacks from this Pokémon (Pokémon Ranger): its effects but the records and `notByAttack` keys, a Char counter, a Lightning Rod or Shock-wave marker, Stun Wave's or Dark Wave's switched-off power and a Coloring counter. Damage and Special Conditions stay. */
export function removeAttackEffects(pokemon: InPlayPokemon) {
  const e = pokemon.effects;
  if (e) for (const k of Object.keys(e) as (keyof typeof e)[]) if (!EFFECT_RECORDS.includes(k) && !e.notByAttack?.includes(k)) delete e[k];
  delete pokemon.charCounter;
  delete pokemon.lightningRod;
  delete pokemon.shockwave;
  if (!pokemon.gazed) delete pokemon.powerOffUntil;
  if (pokemon.painted) {
    delete pokemon.shiftedType;
    delete pokemon.painted;
  }
}

/** The lasting effects of attacks on this player now (by field), every attack's or only those of `by`'s attacks. Reads only the record, so a view will do. */
export function playerAttackEffects(player: Pick<PlayerState, 'attackEffects'>, turn: number, by?: PlayerId): AttackPlayerEffect[] {
  return (Object.entries(player.attackEffects ?? {}) as [AttackPlayerEffect, { by: PlayerId; value: unknown }][]).filter(([, r]) => (by === undefined || r.by === by) && lasting(r.value, turn)).map(([f]) => f);
}

/**
 * Removes the lasting effects of attacks on this player, every attack's (Pokémon Ranger) or only `by`'s attacks'
 * (Bodyguard): each field an attack set and nothing has changed since. Returns the fields removed.
 */
export function removePlayerAttackEffects(player: PlayerState, turn: number, by?: PlayerId): AttackPlayerEffect[] {
  const record = player.attackEffects;
  if (!record) return [];
  const removed: AttackPlayerEffect[] = [];
  for (const [field, r] of Object.entries(record) as [AttackPlayerEffect, { by: PlayerId; value: unknown }][]) {
    if (by !== undefined && r.by !== by) continue;
    delete record[field];
    if (JSON.stringify(player[field]) !== JSON.stringify(r.value)) continue;
    if (lasting(r.value, turn)) removed.push(field);
    delete player[field];
    if (field === 'dragonDanceTurn') {
      delete player.dragonDanceMore;
      delete player.dragonDanceSource;
    }
  }
  if (!Object.keys(record).length) delete player.attackEffects;
  return removed;
}
