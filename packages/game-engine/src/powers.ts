// Pokémon Powers: legality, the questions a power asks, and the context power effects run with.
// Card-specific behaviour lives in effects/ (POWERS), next to the attack effects.
import type { AttackContext, AttackSituation } from './attacks.js';
import { isBasicInPlay, isBasicPokemon, isPokemonGX, isPrismStar, hasType, holonEnergy, isBasicEnergy, lookupCard, namesMatch, type CardDef, type CardLibrary, type EnergyType, type PokemonCardDef } from './cards.js';
import { powerEffect, trainerEffect } from './effects/index.js';
import { afflictBetweenTurns, counts, energyPool, toolNamed, type CardInstance, type GameState, type InPlayPokemon, type PlayerId, type PlayerState, type Target } from './engine.js';
import { addLog, clearSpecialConditions, thetaStop, withThetaStop, effectId, evolvedFromName, flipCoin, hasSpecialCondition, isDelta, lakeTrio, levelledUp, logTool, pokemonName, inPlayDef, sameCards, specialConditionLabel, isEvolved, activeStadium, activeStadiumName, stadiumIs, stadiumInPlay } from './status.js';
import { evolvesFromEevee, isPokemonSP, pendingChoiceView, trainersLocked, type PendingChoice, type PendingChoiceInput } from './trainers.js';

/** Answers to a power's questions. Each question names the field it fills. */
export interface PowerChoices {
  /** One of your Pokémon to take something from (Damage Swap, Energy Trans). */
  from?: Target;
  /** One of your Pokémon to give something to. */
  to?: Target;
  /** A card in your hand (Rain Dance). */
  cardUid?: string;
  /** One of the opponent's Pokémon to take something from (Curse). */
  oppFrom?: Target;
  /** One of the opponent's Pokémon to give something to. */
  oppTo?: Target;
  /** What to look at (Peek). */
  peek?: PeekTarget;
  /** Which Prize card, counting from the first (Peek). */
  prize?: number;
  /** An Energy card attached to `from` (Energy Trans). */
  energyUid?: string;
  /** A type (Buzzap). */
  type?: EnergyType;
  /** How many damage counters to move at once (Damage Swap; 1 when it isn't asked). */
  counters?: number;
  /** Whose Pokémon to take something from (Chaos Move: yours or your opponent's); then which, in `from` or `oppFrom`. */
  fromSide?: 'own' | 'opp';
  /** Whose Pokémon to give something to (Chaos Move); then which, in `to` or `oppTo`. */
  toSide?: 'own' | 'opp';
  /** A second Energy card, attached to `oppTo` (Magnetic Flow). */
  energyUid2?: string;
}

/** A question a power asks before it's used. */
export type PowerChoiceSpec = { prompt: string } & (
  | { kind: 'ownPokemon'; field: 'from' | 'to'; options: Target[] }
  | { kind: 'handCard'; field: 'cardUid'; options: CardInstance[] }
  | { kind: 'attachedEnergy'; field: 'energyUid' | 'energyUid2'; options: CardInstance[] }
  /** A card in a discard pile (Strange Tentacles: the opponent's; Miracle Shift: the player's). */
  | { kind: 'discardCard'; field: 'cardUid'; options: CardInstance[] }
  | { kind: 'type'; field: 'type'; options: EnergyType[] }
  | { kind: 'oppPokemon'; field: 'oppFrom' | 'oppTo'; options: Target[] }
  | { kind: 'peek'; field: 'peek'; options: PeekTarget[] }
  | { kind: 'prize'; field: 'prize'; options: number[] }
  /** How many damage counters to move: the most that can go (`all`: every one there is), or 1. */
  | { kind: 'counters'; field: 'counters'; options: number[]; all: boolean }
  /** Whose Pokémon (Chaos Move): the player's own or the opponent's. */
  | { kind: 'side'; field: 'fromSide' | 'toSide'; options: ('own' | 'opp')[] }
);

/** Peek: the top card of your deck or the opponent's, a random card from their hand, or a Prize card of either player. */
export type PeekTarget = 'deck' | 'oppDeck' | 'oppHand' | 'prize' | 'oppPrize';

/** What a power can see before it's used. View-safe: the UI builds it from a PlayerView. */
export interface PowerSituation {
  me: Pick<PlayerState, 'active' | 'bench' | 'hand' | 'discard' | 'powersOffUntil' | 'quickenTurn' | 'activeEnergyTurn' | 'goodNeighborTurn' | 'healDanceTurn' | 'weatherTurn' | 'quickSearchTurn' | 'formChangeTurn' | 'happyDanceTurn' | 'powerTurns' | 'supporterTurn' | 'supporterUid' | 'knockedOutTurn' | 'hexManiacTurn' | 'stitchedUntil' | 'gxKnockedOutTurn'>;
  opp: Pick<PlayerState, 'active' | 'bench' | 'powersOffUntil' | 'discard' | 'hexManiacTurn' | 'stitchedUntil'> & Partial<Pick<PlayerState, 'lostZone' | 'lastTurnPlayed'>>;
  /** Sizes of the hidden piles (Peek). */
  counts: { deck: number; prizes: number; oppDeck: number; oppHand: number; oppPrizes: number; /** Of `prizes`, how many are face up (Prize Shift). */ faceUpPrizes?: number };
  /** The Pokémon whose power it is. */
  source: Target;
  cards: CardLibrary;
  turn: number;
  /** The Stadium card in play whose effect works (Mt. Moon; activeStadium: none while Wicked Wind works). Missing = none. */
  stadium?: CardInstance | null;
  /** The Stadium card in play, whether its effect works or not (stadiumInPlay), for handling it as a card. Missing = none. */
  stadiumCard?: CardInstance | null;
}

/** Card-specific power behaviour. */
export interface PowerEffect {
  /** Printed text, where TCGdex's differs from the card (Downpour). */
  text?: string;
  /** Printed name, where TCGdex has none or leaves out the brackets (Unown [M]'s [Metal]). */
  name?: string;
  /** Why the power can't be used now (beyond Special Conditions). */
  blocked?: (s: PowerSituation) => string | null;
  choices?: (s: PowerSituation, c: PowerChoices) => PowerChoiceSpec[];
  /** Using the power. Missing for powers that only react to something (Strikes Back). */
  use?: (ctx: PowerContext) => void;
  /**
   * An Ability used from the hand or the discard pile, not in play (Busybody; Rebirth, Propagation, Prehistoric Call): once a
   * turn for each card, before the attack (USE_CARD_POWER, useCardPower). `useFrom` uses it, `blockedFrom` says why it can't.
   */
  fromZone?: 'hand' | 'discard';
  useFrom?: (ctx: CardPowerContext) => void;
  blockedFrom?: (s: CardPowerSituation) => string | null;
  /** Called when an opponent's attack damages this Pokémon (Strikes Back). */
  onAttackDamage?: (ctx: AttackContext, damaged: InPlayPokemon) => void;
  /** Usable once during each of its owner's turns (Step In, Curse). */
  oncePerTurn?: boolean;
  /** Stops working only while Asleep, not with any other Special Condition (Fossil's Transparency). */
  stopsOnlyWhileAsleep?: boolean;
  /** Toxic Gas: every other power is ignored. */
  toxicGas?: boolean;
  /** Prehistoric Power: no Evolution cards can be played. */
  blocksEvolution?: boolean;
  /** Transform: as the active, Ditto is a copy of the Defending Pokémon (refreshTransforms). */
  transform?: boolean;
  /** Transparency: a flip whenever an attack does anything to it; heads prevents all of it. */
  transparency?: boolean;
  /** Kabuto Armor: attack damage to it is halved, rounded down to the nearest 10. */
  halvesDamage?: boolean;
  /** Clairvoyance: the opponent plays with their hand face up. */
  revealsHand?: boolean;
  /** Invisible Wall: attack damage of 30 or more to it (after everything else) is prevented. */
  invisibleWall?: boolean;
  /** Thick Skinned: it can't become Asleep, Confused, Paralyzed or Poisoned. */
  noConditions?: boolean;
  /** Retreat Aid: while it's on the Bench, the Active Pokémon's retreat cost is 1 less. */
  retreatAid?: boolean;
  /** Neutral Shield: attacks by Evolved Pokémon don't affect it. */
  neutralShield?: boolean;
  /** Aurora Veil: while it's the Active Pokémon, attacks don't affect its owner's Benched Pokémon. */
  auroraVeil?: boolean;
  /** Guard: while it's the Active Pokémon, the opponent's Active Pokémon can't retreat. */
  guard?: boolean;
  /** Chain Reaction: after any Pokémon evolves, it may evolve from the deck (offerChainReaction). */
  chainReaction?: boolean;
  /** It works whatever Special Condition the Pokémon has (Frenzy, which works while it's Confused). */
  ignoresConditions?: boolean;
  /**
   * When its card is played from the hand onto a Pokémon (evolving it, or by Pokémon Breeder): Summon Minions,
   * Sneak Attack, Reel In; or, for a Basic Pokémon, onto the Bench (Engage). May ask the player to choose something
   * (`state.pendingChoice`).
   */
  onPlayFromHand?: (state: GameState, owner: PlayerState, pokemon: InPlayPokemon) => void;
  /** Hay Fever: no Trainer cards can be played, by either player. */
  noTrainers?: boolean;
  /** Sticky Goo: while it's the Active Pokémon, the opponent's Active Pokémon costs this much more to retreat. */
  stickyGoo?: number;
  /** Sinkhole: when the opponent's Active Pokémon retreats, they flip; tails does 20 damage to it. */
  sinkhole?: boolean;
  /** Frenzy: any damage it does while Confused (to itself too) is 30 more, before Weakness and Resistance. */
  frenzy?: boolean;
  /**
   * Called after a card from its owner's hand is attached to it as Energy (Pure Body). May ask the player to
   * choose something (`state.pendingChoice`).
   */
  onEnergyFromHand?: (state: GameState, owner: PlayerState, pokemon: InPlayPokemon, target: Target, energy: CardInstance) => void;
  /** Rebirth: when it's Knocked Out, its card goes back to the hand after it's discarded (engine.ts, resolveKnockouts). */
  rebirth?: boolean;
  /** Photosynthesis: all Energy attached to it provides Grass Energy (energyPool). */
  photosynthesis?: boolean;
  /** Shell Armor: attack damage to it is 10 less, after Weakness and Resistance. */
  shellArmor?: boolean;
  /** Strange Barrier: an attack by a Basic Pokémon that does 20 or more damage to it does 10 instead. */
  strangeBarrier?: boolean;
  /** Bench Guard: while it's benched, its owner may move 10 of the damage an attack does to another benched Pokémon to it. */
  benchGuard?: boolean;
  /** Flee: before the opponent attacks, its owner may say it switches out if the attack damages it as the Active Pokémon. */
  flee?: boolean;
  /** Psylink: it can use the attacks of its owner's other Psychic Pokémon in play (usableAttacks). */
  psylink?: boolean;
  /** Rebellion: whenever it attacks, 2 tails and the attack does nothing; it's shuffled into its owner's deck. */
  rebellion?: boolean;
  /** Fortitude: an opponent's attack that would Knock it Out leaves it with 10 HP on heads. */
  fortitude?: boolean;
  /** Relaxing Scent: while it's an Active Pokémon, attack damage to any Pokémon is halved, rounded up to the nearest 10. */
  relaxingScent?: boolean;
  /** Scram: with exactly 10 HP left, it's shuffled into its owner's deck with every card attached (resolveKnockouts). */
  scram?: boolean;
  /** Mind Games: whenever the opponent plays a Trainer card, its owner may flip; heads, the card does nothing and goes on top of their deck (playTrainer). */
  mindGames?: boolean;
  /** Wild Growth: each Grass Energy card attached to its owner's Grass Pokémon provides 2 Grass Energy (refreshWildGrowth; it doesn't stack). */
  wildGrowth?: boolean;
  /** Spikes: during the opponent's turn, 10 damage to each of their benched Pokémon that becomes their Active Pokémon (engine.ts, newActives). */
  spikes?: boolean;
  /** Frog Song: its attacks that damage the Defending Pokémon do 40 more while more than 3 Poliwag line Pokémon are in play. */
  frogSong?: boolean;
  /** Unown D, M and N: attack damage to its owner's Pokémon by a Pokémon of this type is 30 less, while it's the only one of its name they have in play. */
  unownGuard?: EnergyType;
  /** Anger: its owner's Pokémon with Unown in their names do 10 more with Hidden Power for each damage counter on it (one Anger per attack). */
  anger?: boolean;
  /** Energy Evolution: whenever its owner attaches an Energy card to it, a flip; heads evolves it from the deck into the Energy's type (engine.ts). */
  energyEvolution?: boolean;
  /** Time Travel: if an opponent's attack would Knock it Out, a flip; heads shuffles it and its cards into its owner's deck instead (attacks.ts, resolveKnockouts). */
  timeTravel?: boolean | 'bottom';
  /** Hard Shell: attack damage of 40 or less to it (after Weakness and Resistance) is 10 instead. */
  hardShell?: boolean;
  /** Crystal Body: the opponent's attacks do nothing to it but damage. */
  crystalBody?: boolean;
  /** Slow Start: it can't attack until the opponent has 3 or fewer Prize cards left (attackError). */
  slowStart?: boolean;
  /** Rivalry: 50 more while the opponent has a Pokémon LV.X in play (attacks.ts). */
  rivalry?: boolean;
  /** Revenge Fang: 40 more while its player has fewer Benched Pokémon than the opponent (attacks.ts). */
  revengeFang?: boolean;
  /** Enthusiasm: Poliwag, Poliwhirl and Poliwrath do 60 more while its player has all three in play (attacks.ts). */
  enthusiasm?: boolean;
  /** Steel Coating: 10 less damage for each Metal Energy attached, 20 at most (attacks.ts). */
  steelCoating?: boolean;
  /** Fossil Armor: no attack damage of 60 or less (attacks.ts). */
  fossilArmor?: boolean;
  /** WALL, Snow Veil: as its player's Active Pokémon, this much less damage to each of their Pokémon from the opponent's attacks (attacks.ts). */
  wall?: number;
  /** Sunny Day: its player's Grass and Fire Pokémon's attacks do 10 more to the Defending Pokémon (attacks.ts). */
  sunnyDay?: boolean;
  /** Green Dignity: while its player has more Prize cards left, its attacks do 10 more for each Grass Pokémon on their Bench (attacks.ts). */
  greenDignity?: boolean;
  /** No Guard: as its player's Active Pokémon, 60 more damage both to and from it (attacks.ts). */
  noGuard?: boolean;
  /** Honeycomb Defender: with 6 or more damage counters, 40 less attack damage (attacks.ts). */
  honeycomb?: boolean;
  /** Protect Wing: as its player's Active Pokémon, 20 less damage to their Pokémon from the opponent's Stage 2 Pokémon (attacks.ts). */
  protectWing?: boolean;
  /** Poison Enzyme: nothing from the opponent's Poisoned Pokémon (attacks.ts). */
  poisonEnzyme?: boolean;
  /** Battle Rush: no Colorless Energy in its attacks' costs while the opponent has a Pokémon of 120 HP or more in play (attackError). */
  battleRush?: boolean;
  /** Regi Form: its attacks cost 1 Colorless less with Regirock, Regice and Registeel in play (attackError). */
  regiForm?: boolean;
  /** Heat Metal: the opponent's Burned Pokémon stay Burned (engine.ts). */
  heatMetal?: boolean;
  /** Ectoplasm: Knocked Out as the Active Pokémon by the opponent's attack, it goes into play as a Stadium card (resolveKnockouts). */
  ectoplasm?: boolean;
  /** Fainting Spell: Knocked Out by the opponent's attack, heads Knocks Out the Defending Pokémon (resolveKnockouts). */
  faintingSpell?: boolean;
  /** Darkness Drive: after the opponent uses a Poké-Power, a basic Darkness Energy card from the discard pile attached to it (usePower). */
  darknessDrive?: boolean;
  /** Multitype: a Pokémon LV.X of its previous level's type (inPlayDef). */
  multitype?: boolean;
  /** Bind Eye: as its player's Active Pokémon, the opponent's Pokémon keep their Special Conditions when they evolve (EVOLVE). */
  bindEye?: boolean;
  /** Invisible Tentacles: the opponent's Pokémon attack only by discarding a card from the hand (attackError, attackAction). */
  invisibleTentacles?: boolean;
  /** Revenge Seed: 60 more after one of its player's Grass Pokémon was Knocked Out by the opponent's attack last turn (attacks.ts). */
  revengeSeed?: boolean;
  /** Link Lightning: Voltage Shoot the turn Raichu LV.X levelled up lets it use another attack (attackAction). */
  linkLightning?: boolean;
  /** Overeager: the player whose Active Pokémon it is at the start goes first (START_BATTLE). */
  overeager?: boolean;
  /** Psychic Aura: its player's Psychic Pokémon have no Weakness (attacks.ts). */
  psychicAura?: boolean;
  /** Psybarrier: nothing from the opponent's Pokémon that aren't Evolved Pokémon (attacks.ts). */
  psybarrier?: boolean;
  /** UNSEEN: on the Bench, the opponent's attacks do nothing to its player's Benched Unown (attacks.ts). */
  unseen?: boolean;
  /** Ditto DNA: as its player's Active Pokémon, the opponent's Active Pokémon's HP (refreshHideout) and attacks (as Mimic). */
  dittoDna?: boolean;
  /** Resent: Knocked Out by the opponent's attack, 4 damage counters on the Attacking Pokémon and each of theirs with its name (resolveKnockouts). */
  resent?: boolean;
  /** Primal Shell: as its player's Active Pokémon, the opponent can't play Trainer (Item) cards (trainerError). */
  primalShell?: boolean;
  /** Magic Room (an Ability): as its player's Active Pokémon, the opponent can't play Item cards (trainerError). */
  magicRoom?: boolean;
  /** Irritating Pollen (an Ability): anywhere in play, neither player can play Item cards (trainerError). */
  irritatingPollen?: boolean;
  /** Flare Effect, Aqua Effect, Electric Effect (Abilities): each of its player's Stage 1 Pokémon in play is this type too (refreshHideout). */
  stageOneType?: EnergyType;
  /** Double Type (an Ability): it's these types while it's in play (refreshHideout). */
  alwaysTypes?: EnergyType[];
  /** Psychic Mirage (an Ability): each basic Psychic Energy card on its player's Psychic Pokémon provides 2 Psychic Energy, one however many (refreshWildGrowth). */
  psychicMirage?: boolean;
  /** Leaf Tailor (an Ability): its player's Pokémon with any Energy attached have no Weakness (attacks.ts). */
  leafTailor?: boolean;
  /** Victory Star (an Ability): once a turn, however many, its player may flip an attack's coins again (attackAction, as Sabrina's ESP). */
  victoryStar?: boolean;
  /** Craftsmanship (an Ability): this much more HP, as the Pokémon is now (refreshHideout). */
  hpFor?: (pokemon: InPlayPokemon, cards: CardLibrary) => number;
  /** Ancient Power (an Ability): neither player can play Pokémon from the hand to evolve their Pokémon (evolutionBlocked's `fromHand`). */
  noHandEvolution?: boolean;
  /** Sunlight Veil: 20 more HP for its player's Pokémon that evolve from Eevee, however many (refreshHideout). */
  sunlightVeil?: boolean;
  /** Moonlight Veil: its player's Pokémon that evolve from Eevee have no Weakness and retreat for free (attacks.ts, retreatBodies). */
  moonlightVeil?: boolean;
  /** Disturbance Scales: its player's attacks ignore Resistance (attacks.ts). */
  disturbanceScales?: boolean;
  /** Toxic Virus: every Poisoned Pokémon, both players', takes 1 more damage counter between turns (betweenTurns). */
  toxicVirus?: boolean;
  /** Anger Point: with damage counters on it, its attacks do 40 more to the Active Pokémon (attacks.ts). */
  angerPoint?: boolean;
  /** Marvel Scale: nothing from the opponent's Pokémon LV.X's attacks (attacks.ts). */
  marvelScale?: boolean;
  /** Sunlight: with Lunatone in play, its player's Psychic and Fighting Pokémon ignore Resistance (attacks.ts). */
  sunlight?: boolean;
  /** Dark Shadow: basic Darkness Energy cards on its player's Darkness Pokémon do 10 more, as the Special card (attacks.ts). */
  darkShadow?: boolean;
  /** LINK: it can use every attack of every other Unown in play, either player's (usableAttacks). */
  link?: boolean;
  /** Cotton Spore: on its owner's heads, no damage from the opponent's attack (attacks.ts). */
  cottonSpore?: boolean;
  /** Pot Shell: nothing at all from an attacker with a Special Energy card attached (attacks.ts). */
  potShell?: boolean;
  /** Trash Cloak: with a Pokémon Tool attached, 20 less damage from the opponent's attacks, after Weakness and Resistance. */
  trashCloak?: boolean;
  /** Camouflage: with a basic Energy card of the attacker's type attached, 40 less damage from it, after Weakness and Resistance. */
  camouflage?: boolean;
  /** Cotton Balloon: with Grass Energy attached, 20 less damage from the opponent's Evolved Pokémon, after Weakness and Resistance. */
  cottonBalloon?: boolean;
  /** Fury Blaze: its attacks do 50 more to the Active Pokémon while the opponent has 3 or fewer Prize cards left. */
  furyBlaze?: boolean;
  /** Plant Cloak: 40 more HP with 2 or more Grass Energy attached (refreshHideout). */
  plantCloak?: boolean;
  /** Phoenix Turn: Knocked Out by the opponent's attack, heads keeps it in play, cleared (resolveKnockouts). */
  phoenixTurn?: boolean;
  /** Energy Shift: Knocked Out by the opponent's attack, its card is attached to another of its player's Pokémon as Energy (resolveKnockouts). */
  energyShift?: boolean;
  /** Burning Coat: a Pokémon its attack's damage Knocks Out costs its owner the top 3 cards of their deck (resolveKnockouts). */
  burningCoat?: boolean;
  /** Jamming: a damage counter on each of the opponent's Pokémon after they play a Supporter card from the hand (playTrainer). */
  jamming?: boolean;
  /** Downer Material: with its player's Uxie and Mesprit in play, the opponent's Basic Pokémon's attacks cost 1 Colorless more (only 1). */
  downerMaterial?: boolean;
  /** Upper Material: with its player's Uxie and Azelf in play, every Uxie, Mesprit and Azelf (both players') has no Retreat Cost. */
  upperMaterial?: boolean;
  /** Mother Pheromone: its player's Nidoran ♀, Nidorina, Nidoran ♂, Nidorino and Nidoking's attacks cost 1 Colorless less. */
  motherPheromone?: boolean;
  /** Rainbow Scale: 40 more to an Active Pokémon weak to a type of Energy attached to it (none with a Special Energy card attached). */
  rainbowScale?: boolean;
  /** Dark Genes: its player's Murkrow can use its attacks without their Energy, while it has the Energy for them (usableAttacks). */
  darkGenes?: boolean;
  /** Sticky: every other Pokémon (but those with its name), both players', retreats for 1 more. */
  sticky?: boolean;
  /** Sludge Festival: 1 more Retreat Cost for each Pokémon in play, either player's, without this in its name (retreatBodies). */
  sludgeFestival?: string;
  /** Jumbo Fin: with Mantyke under it, its player's Water Pokémon retreat for 2 less. */
  jumboFin?: boolean;
  /** Airy Wall: no damage from an attacker with 2 or fewer Energy cards attached; with Mime Jr. under it, none of that attack's effects either. */
  airyWall?: boolean;
  /** Craggy Face: as its player's Active Pokémon, the opponent's Stage 2 Evolved Pokémon's attacks do this much less, before Weakness and Resistance. */
  stage2Less?: number;
  /** Cold Fat: while it's Asleep, attack damage to it is 40 less, after Weakness and Resistance. */
  coldFat?: boolean;
  /** Shocking Tail: as its player's Active Pokémon, 2 damage counters (or this many: Electromagnetic Wall) on any Pokémon the opponent attaches an Energy card to from their hand. */
  shockingTail?: boolean | number;
  /** Dragon DNA: it can use the attacks of its Basic Pokémon, 30 more to the Active Pokémon (usableAttacks, attacks.ts). */
  dragonDna?: boolean;
  /** Poison Sacs: the opponent's Pokémon stay Poisoned when they evolve. */
  poisonSacs?: boolean;
  /** Power Cancel: once during the opponent's turn, their Poké-Power can be stopped with 2 cards from its owner's hand (usePower). */
  powerCancel?: boolean;
  /** Magnetize: its player's Active Pokémon with any Metal Energy attached has no Retreat Cost (retreatBodies). */
  magnetize?: boolean;
  /** Lazy: while it's its player's Active Pokémon, the opponent's Pokémon can't use Poké-Powers (or older Pokémon Powers). */
  lazy?: boolean;
  /** Withering Dust: while it's in play, no Resistance for any Active Pokémon. */
  witheringDust?: boolean;
  /** Intimidating Fang: while it's its player's Active Pokémon, the opponent's attacks do this much less to their Pokémon, before Weakness and Resistance. */
  intimidatingFang?: number;
  /** Hard Cocoon: the opponent's attack's damage to it, after Weakness and Resistance, is this much less on its owner's heads. */
  hardCocoon?: number;
  /** Prehistoric Memory: every Evolved Pokémon in play can use the attacks of the cards it evolved from (prehistoricMemory). */
  prehistoricMemory?: boolean;
  /** Mimic: as the Active Pokémon, it can use the Defending Pokémon's attacks too (usableAttacks). */
  mimic?: boolean;
  /** Magma Pool: when it moves from the Active spot to the Bench, a Fire Energy card goes from it to the new Active Pokémon (engine.ts, newActives). */
  magmaPool?: boolean;
  /** Allergic Pollen: Pokémon Powers can't do anything with the cards in either discard pile (discardsLocked). Pokémon Powers only; never attacks or Trainer cards (the user's, 2026-11-14). */
  allergicPollen?: boolean;
  /** Unown K's Keep: the opponent's attacks, Pokémon Powers and Trainer cards can't discard Energy cards from its owner's Pokémon with Unown in their names (energyKept). */
  keep?: boolean;
  /** Legendary Body: as the Active Pokémon, no Trainer card but a Stadium affects it or its Energy, and Trainer cards attached to it are discarded (trainerProof). */
  legendaryBody?: boolean;
  /** Conductivity: 10 damage to each Pokémon the opponent attaches an Energy card to from their hand, while its owner has only 1 of it in play (conductivity). */
  conductivity?: boolean;
  /** Scare: as the Active Pokémon, the opponent's Baby Pokémon's powers stop working and they can't attack (scaredBy). */
  scare?: boolean;
  /** Deep Sleep: an Asleep Pokémon wakes up between turns only on 2 heads (deepSleep). */
  deepSleep?: boolean;
  /** Miraculous Wind: as the Active Pokémon, every Special Energy card provides Colorless Energy only and its other effects stop (refreshWind). */
  miraculousWind?: boolean;
  /** [Chase]: as the Active Pokémon, a heads puts a damage counter (with Weakness and Resistance) on the opponent's Active Pokémon that tries to retreat (RETREAT). */
  chase?: boolean;
  /** [Zoom]: on the Bench, its owner's Pokémon with Unown in their names retreat for free (zoomed). */
  zoom?: boolean;
  /** [XXXXX]: its owner's Hidden Power attacks flip until tails, 10 more for each heads (one per attack). */
  xxxxx?: boolean;
  /** [Perform]: its Hidden Power does as much more damage as an attack did to it as the Active Pokémon on the opponent's last turn. */
  perform?: boolean;
  /** Hot Plate: as the Active Pokémon, 10 damage to each Baby or Basic Pokémon either player puts onto their Bench from their hand (hotPlate). */
  hotPlate?: boolean;
  /**
   * Psymimic: instead of its own attacks, it can use any attack of the opponent's Pokémon in play, paying that attack's
   * cost, while it works (usableAttacks).
   */
  psymimic?: boolean;
  /** Rock Body, Exoskeleton (Poké-Bodies): attack damage to it is this much less, after Weakness and Resistance (attacks.ts). */
  damageReduction?: number;
  /** Dark Aura (a Poké-Body): every Energy attached to it provides this type instead of its own (energyPool). */
  energyAs?: EnergyType;
  /** A Poké-Body (always on; Dark Impact doesn't stop it). Poké-Powers and the older Pokémon Powers don't have it. */
  body?: boolean;
  /**
   * An Ability (Black & White series): a kind of its own (agreed): never stopped by Special Conditions, nor by the older
   * effects that stop Pokémon Powers, Poké-Powers or Poké-Bodies (Toxic Gas, Dark Impact, Ancient Wind…); only by
   * effects that name Abilities (powerActive, powerError).
   */
  ability?: boolean;
  /**
   * Plasma Freeze, Plasma Blast: what a working Ability does to the Pokémon in play, worked out again after every action, once
   * the Stadium's and the other powers' changes are (refreshHideout): Dark Shade's HP, Color Change's type, Verdant Wind.
   */
  refresh?: (state: GameState, owner: PlayerState, pokemon: InPlayPokemon) => void;
  /** Power Connect: its player's attacks by the Pokémon this accepts do this much more to the Active Pokémon, before Weakness and Resistance (each one adding up). */
  activeMore?: (attacker: InPlayPokemon, cards: CardLibrary) => number;
  /** Badge of Discipline: its player's attacks by Pokémon of this type aren't affected by Resistance. */
  noResistanceFor?: EnergyType;
  /** Mental Shroud: its player's Pokémon have no Weakness while this holds (its partners in play). */
  noWeaknessWhen?: (owner: Pick<PlayerState, 'active' | 'bench'>, cards: CardLibrary) => boolean;
  /** Drifting Balloon: its attacks cost this much Colorless Energy less (attackError). */
  costLess?: (s: AttackSituation) => number;
  /** Cursed Glare (Plasma Blast's): as its player's Active Pokémon, the opponent can't attach Special Energy cards from the hand to any of their Pokémon. */
  cursedGlareAll?: boolean;
  /** Bench Barrier: no damage from attacks, either player's, to its player's Benched Pokémon. */
  benchBarrier?: boolean;
  /** Sealing Scream: neither player can play ACE SPEC cards from the hand (trainerError). */
  sealingScream?: boolean;
  /**
   * Extreme Speed, Heavyweight, Lightweight, Conductive Body, Psychoflow, Slippery Skin: how much its own retreat cost
   * changes (retreatCost). `opp`: the other player's Pokémon in play, when known.
   */
  retreatChange?: (pokemon: InPlayPokemon, cards: CardLibrary, owner: Pick<PlayerState, 'active' | 'bench'>, opp?: Pick<PlayerState, 'active' | 'bench'>) => number;
  /** Gluey Slime: each player's Active Pokémon costs 1 more to retreat (only 1, however many are in play). */
  glueySlime?: boolean;
  /** Poison Resistance: it can't be Poisoned. */
  noPoison?: boolean;
  /** Dense Body: attack damage to it from Basic Pokémon (not Baby Pokémon) is this much less. */
  basicGuard?: number;
  /** Suction Cups: as its owner's Active Pokémon, the opponent's Active Pokémon that retreats has all its Energy cards discarded (RETREAT). */
  suctionCups?: boolean;
  /** Fluff: during the opponent's turn, with a damage counter on it, a flip whenever an attack does anything to it; heads prevents all of it. */
  fluff?: boolean;
  /** Enervating Pollen: Resistance on each Active Pokémon takes off at most 10 (attacks.ts). */
  enervatingPollen?: boolean;
  /** Anti-Lightning: basic Energy cards of this type can't be attached to it from the hand (attachBlocked). */
  antiAttach?: EnergyType;
  /** Dark Gaze: as its owner's Active Pokémon, Benched Pokémon (both players') can't use Poké-Powers (powerError). */
  darkGaze?: boolean;
  /** Mirror Coat: when the opponent's attack Poisons or Burns it, their Active Pokémon becomes affected the same way (attacks.ts). */
  mirrorCoat?: boolean;
  /** Synchronicity: any Technical Machine can be attached to it, whatever Pokémon the Machine is for. */
  synchronicity?: boolean;
  /** Rare Metal, Prismatic Body: each basic Energy card attached provides this instead ('any': every type, 1 at a time) (energyPool). */
  basicEnergyAs?: EnergyType | 'any';
  /** Thick Shell: attack damage to it from Evolved Pokémon is this much less, after Weakness and Resistance. */
  evolvedGuard?: number;
  /** Primal Aura: as its owner's Active Pokémon, neither player can play Evolution cards from the hand onto Benched Pokémon (primalBlock). */
  primalAura?: boolean;
  /** Primal Stare: as its owner's Active Pokémon, the opponent can't play Evolution cards from the hand onto their Active Pokémon (primalBlock). */
  primalStare?: boolean;
  /** Safeguard ('ex'), Wonder Guard ('evolvedOrEx'): attacks by the opponent's Pokémon-ex (and Evolved Pokémon) don't affect it (attacks.ts). Safeguard (Black & White series, 'pokemonEX'): nor Pokémon-EX. */
  guardFrom?: 'ex' | 'evolvedOrEx' | 'dark' | 'pokemonEX' | /** Bright Down: Pokémon with Abilities. */ 'ability' | /** Renegade Pulse: Mega Evolution Pokémon. */ 'mega' | /** Luminous Barrier: Pokémon-GX and Pokémon-EX. */ 'gxOrEX' | /** Iceberg Shield: Stage 2 Pokémon. */ 'stage2' | /** Smug Face: TAG TEAM Pokémon, Ultra Beasts and Pokémon with Special Energy. */ 'smugFace';
  /** Submerge: while it's on the Bench, the opponent's attacks do no damage to it (attacks.ts). */
  benchImmune?: boolean;
  /** Energy Guard: with a basic Energy card attached, the opponent's attack damage to it is this much less, after Weakness and Resistance. */
  energyGuard?: number;
  /** Glowing Screen: while its owner has `partner` in play, attack damage to it from Pokémon of `types` is `amount` less (at most that, however many partners). */
  partnerGuard?: { partner: string; types: EnergyType[]; amount: number };
  /** Power Pinchers: while it's its player's Active Pokémon, their attacks do this much more to the Defending Pokémon, before Weakness and Resistance. */
  powerPinchers?: number;
  /** Primal Veil: while it's its player's Active Pokémon, neither player can play Supporter cards (supportersVeiled). */
  primalVeil?: boolean;
  /** Primal Lock: while it's in play, the opponent can't play Pokémon Tools and theirs are discarded (primalLocked, dropLockedTools). */
  primalLock?: boolean;
  /** Power Saver: it can't attack while 3 or fewer Pokémon in play (both players') have this in their names (attackError). */
  powerSaver?: string;
  /** Power Saver (Double Crisis's): the most such Pokémon in play while it can't attack (4); missing, 3. */
  powerSaverMax?: number;
  /** Mark of Antiquity: as its player's Active Pokémon, the Pokémon with these names (either player's) can't attack (attackError). */
  markOfAntiquity?: string[];
  /** Primal Pull: as its player's Active Pokémon, each player's Evolved Pokémon pay 1 more Colorless Energy for their attacks (attackError). */
  primalPull?: boolean;
  /** Block Dust: as its player's Active Pokémon, the opponent can't play Trainer cards but Supporters (trainersDusted). */
  blockDust?: boolean;
  /** Ice Wall: attack damage to it from the opponent's Pokémon with a Special Energy card attached is this much less (attacks.ts). */
  specialGuard?: number;
  /** Shell Retreat, Core Guard: with Energy attached (any, or of `energy`), attack damage to it is `amount` less (`anyAttack`: its own player's attacks too). */
  coreGuard?: { amount: number; energy?: EnergyType; anyAttack?: boolean };
  /** Fast Feet: it can retreat while Asleep or Paralyzed (retreatError). */
  fastFeet?: boolean;
  /** Power Diffusion: as its player's Active Pokémon, attacks (either player's) do no damage to their Benched Pokémon (attacks.ts). */
  powerDiffusion?: boolean;
  /** Overzealous: while the opponent has a Pokémon-ex in play, its attacks do this much more to the Defending Pokémon (attacks.ts). */
  overzealous?: number;
  /** Energy Grounding: when the opponent's attack Knocks Out another of its player's Pokémon, a basic Energy card from it may go to this one (attacks.ts). */
  energyGrounding?: boolean;
  /** Rain Dish: this much damage off it between turns, wherever it is (betweenTurns). */
  rainDish?: number;
  /** Conductivity (Ampharos ex): a damage counter on each Pokémon the opponent attaches an Energy card to from their hand; only 1, however many (conductivityEx). */
  conductivityEx?: boolean;
  /**
   * Between turns, after the checkup's Special Conditions (Sooth Dust, Acid Sampler, Eerie Aura, Sand Damage…): called for
   * each Pokémon in play with it working. `done`: names of the bodies already used between these turns ("you can't use more
   * than 1 Sand Damage"), by `owner.id` + name.
   */
  checkup?: (state: GameState, owner: PlayerState, pokemon: InPlayPokemon, opp: PlayerState, done: Set<string>) => void;
  /** Fiery Aura: as its player's Active Pokémon, Burned Pokémon (both players') take 40 between turns instead of 20 (betweenTurns). */
  fieryAura?: boolean;
  /** Power Gene: its player's attacks by Pokémon with these names do `amount` more to the Defending Pokémon, for each one in play (attacks.ts). */
  powerGene?: { names: string[]; amount: number };
  /** Family Bonds: while it's in play, its player's Pokémon with these names retreat for free (retreatBodies). */
  familyBonds?: string[];
  /** Spiral: as its player's Active Pokémon, the opponent's Confused Active Pokémon can't retreat (retreatError). */
  spiral?: boolean;
  /** Retreat Aid (EX FireRed & LeafGreen): on the Bench, its player's Active Pokémon (not a Pokémon-ex or Baby Pokémon) retreats for this much less; they add up. */
  retreatAidCost?: number;
  /** Magic Odds, Magic Evens: an attack's damage to it of an odd (or even) number of tens, 10 to 180, after everything else, is prevented (attacks.ts). */
  magicNumbers?: 'odd' | 'even';
  /** Energy Protection: attack damage to it is 10 less for each Energy card attached, at most `max` (attacks.ts). */
  energyProtection?: { max: number; type?: EnergyType; oppOnly?: boolean };
  /** Powder Protection: attack damage to it from Pokémon with an owner in their names is this much less (attacks.ts). */
  ownerGuard?: number;
  /** Dragon Veil: while it's in play, its player's Active Pokémon has no Weakness (attacks.ts). */
  dragonVeil?: boolean;
  /** Dark Condition: with Energy of this type attached, it has no Weakness (attacks.ts). */
  noWeaknessWith?: EnergyType;
  /** Darkness Veil: with Energy of this type attached, the opponent's attacks do nothing to it but damage (attacks.ts). */
  crystalBodyWith?: EnergyType;
  /** Dragon Aura: while this holds (basic Fire and Lightning Energy cards attached), the opponent's attacks do nothing to it but damage. */
  crystalBodyWhen?: (pokemon: InPlayPokemon, cards: CardLibrary) => boolean;
  /** Dark and Clear: with Energy of this type attached, it can't be affected by Special Conditions (conditionFree). */
  noConditionsWith?: EnergyType;
  /** Insomnia: it can't be Asleep. */
  noSleep?: boolean;
  /** Darkest Impulse: whenever the opponent evolves a Pokémon from their hand, 2 damage counters on it (one Darkest Impulse, however many). */
  darkestImpulse?: boolean;
  /** Dual Armor: with Energy of `energy` attached, it's these types (refreshHideout). */
  dualArmor?: { energy: EnergyType; types: EnergyType[] };
  /** Dark Healer: with Energy of this type attached, its Rain Dish works. */
  rainDishWith?: EnergyType;
  /** Hard Protection: no damage to it from its own player's attacks, its own recoil and Confusion included (agreed). */
  hardProtection?: boolean;
  /** Lazy Aura: as its player's Active Pokémon, the opponent's Pokémon-ex do this much less to any of their Pokémon, before Weakness and Resistance (agreed: the Bench too). */
  exAura?: number;
  /** Rai-shield: attack damage to it from the opponent's Pokémon-ex is this much less, after Weakness and Resistance. */
  exReduction?: number;
  /** Mist: attack damage to it from Stage 2 Pokémon (either player's) is this much less, after Weakness and Resistance. */
  stage2Guard?: number;
  /** Self-control, Carefree, Magma Armor: it can't have these Special Conditions. */
  immuneTo?: ('asleep' | 'confused' | 'paralyzed')[];
  /** Green Essence: while it's in play, its player's Active Pokémon with Energy of this type attached can't have Special Conditions (refreshHideout). */
  greenEssence?: EnergyType;
  /** Feebas's Submerge: on the Bench, no damage from any attack, its own player's too. */
  benchImmuneAll?: boolean;
  /**
   * Dragon Lift: while it's in play, its player's Pokémon (not Pokémon-ex or Baby Pokémon) retreat for free. `'notGXorEX'`
   * (Salamence-GX's): every one but Pokémon-GX and Pokémon-EX.
   */
  freeRetreatAll?: boolean | 'notGXorEX';
  /** Sunbeam: while it's in play, its player's Pokémon with this name have this much HP (refreshHideout). */
  hpOf?: { name: string; hp: number };
  /** Hunch, Blaze: with this much HP left or less, its attacks do `more` more to the Defending Pokémon, before Weakness and Resistance. */
  lowHpBoost?: { hpLeft: number; more: number };
  /** Tropical Motion: as its player's Active Pokémon, the opponent's Pokémon have no Resistance. */
  tropicalMotion?: boolean;
  /** Vigorous Aura: as either player's Active Pokémon, each Active Pokémon's attacks do this much more to the Active Pokémon, before Weakness and Resistance. */
  vigorousAura?: number;
  /** Commanding Aura: as its player's Active Pokémon, the opponent can't play Stadium cards (trainerError). */
  commandingAura?: boolean;
  /** Cursed Glare: as its player's Active Pokémon, the opponent can't attach Special Energy (but Darkness and Metal) from the hand to their Active Pokémon. */
  cursedGlare?: boolean;
  /** Wise Aura: as its player's Active Pokémon, no Pokémon but Pokémon-ex can use Poké-Powers (both players'). */
  wiseAura?: boolean;
  /** Mystic Scale: while it's in play, no Technical Machines can be played, and those in play are discarded. */
  mysticScale?: boolean;
  /** Dark Hole: on the Bench, Darkness Weakness doesn't apply to its player's Pokémon. */
  darkHole?: boolean;
  /** Empty Shell: Knocked Out, the opponent takes no Prize cards for it. */
  noPrizes?: boolean;
  /** Fast Protection: attacks by the opponent's Basic Pokémon don't affect it. */
  basicProof?: boolean;
  /** Stages of Evolution: it works only while its Pokémon is an Evolved Pokémon (powerActive). */
  evolvedOnly?: boolean;
  /** Stages of Evolution (Hitmonchan): its Pokémon has this much more HP (refreshHideout). */
  hpPlus?: number;
  /** Stages of Evolution (Hitmonlee): its attacks do this much more to the opponent's Pokémon, before Weakness and Resistance. */
  attackMore?: number;
  /** Stages of Evolution (Jynx): it has no Weakness. */
  noWeakness?: boolean;
  /** Thick Fat: attack damage to it from Pokémon of these types is `amount` less, after Weakness and Resistance. */
  typeGuard?: { types: EnergyType[]; amount: number; /** Fluffy: from the opponent's Pokémon of none of these types instead. */ not?: boolean };
  /** Intimidating Ring: as its player's Active Pokémon, the opponent's Basic Pokémon can't attack or use Poké-Powers. */
  intimidatingRing?: boolean;
  /** Overpowering Fang: as its player's Active Pokémon, no Pokémon but Pokémon-ex (both players') can use Poké-Powers or Poké-Bodies. */
  overpoweringFang?: boolean;
  /** Lonesome: while its player has fewer Pokémon in play than the opponent, the opponent can't play Trainer cards but Supporters. */
  lonesome?: boolean;
  /** Shining Horn: while it's its player's only Pokémon in play, the opponent's Basic Pokémon can't attack. */
  shiningHorn?: boolean;
  /** Beacon Protection, Extra Protection: `guardFrom` works only while its player has this Pokémon in play. */
  guardPartner?: string;
  /** Reversal Aura: while its player has more Prize cards left, 20 more to the Active Pokémon and 20 less from the Active Pokémon. */
  reversalAura?: number;
  /** Delta Moon: when the opponent attaches a Special Energy card from their hand, a damage counter on that Pokémon (one, however many). */
  deltaMoon?: boolean;
  /** Binding Aura: the opponent can't evolve an Asleep Pokémon or attach Energy cards to one from their hand. */
  bindingAura?: boolean;
  /** Spiral Swirl: as its player's Active Pokémon, Knocked Out by the opponent's attack's damage, the attacker is now Confused. */
  spiralSwirl?: boolean;
  /**
   * Golden Wing: Knocked Out by the opponent's attack's damage, its owner may move up to 2 of its Energy cards to their other
   * Pokémon. `'activeBasic'` (Shining Ho-Oh's): only as the Active Pokémon, and only basic Energy cards.
   */
  goldenWing?: boolean | 'activeBasic';
  /**
   * A card with a Poké-Body and a Poké-Power (Igglybuff, Snorlax δ): the effect is the body's (`body`), and `use` is the
   * Poké-Power's, which stops as Poké-Powers do (powerError). `powerName`: the Poké-Power's printed name.
   */
  usePoke?: boolean;
  powerName?: string;
  /** Metal Gravity: the opponent's Active Pokémon that retreats with 40 HP or more left gets 3 damage counters (RETREAT; only one). */
  metalGravity?: boolean;
  /** Sand Veil: the opponent's attacks do no damage to its player's Benched Pokémon (attacks.ts). */
  sandVeil?: boolean;
  /**
   * Daunting Pose (an Ability): the opponent's attacks do no damage to its player's Benched Pokémon (attacks.ts, as Sand Veil),
   * and the opponent's attacks and Abilities put no damage counters on them nor move any to them (status.ts' withBenchGuard).
   */
  dauntingPose?: boolean;
  /** Delta Protection: attack damage to it from the opponent's δ Pokémon is this much less, after Weakness and Resistance. */
  deltaGuard?: number;
  /** Hard Rock: with 1 Energy or less on it, attack damage to its player's Groudon ex is 20 less, after Weakness and Resistance (only one). */
  hardRock?: boolean;
  /**
   * Battle Aura (its player's δ Pokémon), Extra Feather (their Stage 2 Pokémon-ex): 10 more to the Defending Pokémon, each one adding up.
   * Ancient Scream, Fight Song (Black & White series): `amount` more for its player's Pokémon (of `type`), each one adding up too.
   */
  allyMore?: 'delta' | 'stage2ex' | { amount: number; type?: EnergyType; /** Sunny Day (Lurantis): its player's Pokémon of any of these types. */ types?: EnergyType[]; /** Dignified Fighter: only its player's Basic Pokémon's attacks. */ basicOnly?: boolean; /** Regi Power: not this Pokémon's attacks. */ except?: string; /** King's Palace: only its player's Pokémon of this name (Cellular Companions: of these names). */ only?: string | string[]; /** Power Huddle: only while it's on the Bench. */ benchedOnly?: boolean; /** Power Huddle: only to an Evolution Pokémon. */ toEvolved?: boolean };
  /** Extra Smoke: attack damage to its player's Stage 2 Pokémon-ex is 10 less, before Weakness and Resistance, each one adding up. */
  extraSmoke?: boolean;
  /** Solid Shell (Cloyster δ): attacks by the opponent's Pokémon do nothing to its player's Benched δ Pokémon. */
  deltaBenchShield?: boolean;
  /** Armor: with 5 or more cards in the opponent's hand, attack damage to it is 30 less, after Weakness and Resistance. */
  handArmor?: boolean;
  /** Fluffy Fur: damaged by the opponent's attack as its player's Active Pokémon, the attacker is now Asleep. */
  fluffyFur?: boolean;
  /** Intimidating Armor: as its player's Active Pokémon, the opponent's Basic Pokémon can't attack or use Poké-Powers or Poké-Bodies. */
  intimidatingArmor?: boolean;
  /** Synergy Effect: what it does while the Stadium named is in play (Sableye: no damage from Pokémon-ex; Glalie: 30 less). */
  synergy?: { stadium: string; exProof?: boolean; less?: number };
  /** Hover Lift, Jynx δ's Stages of Evolution: its player's Pokémon with these names (or of these types) retreat for 1 less, each one adding up (retreatBodies). */
  retreatLessFor?: { names?: string[]; types?: EnergyType[]; /** Freeze Zone: the Pokémon this accepts (Team Plasma Pokémon). */ fits?: (pokemon: InPlayPokemon, cards: CardLibrary) => boolean; /** How much less each one makes it (missing: 1). */ amount?: number };
  /** Extra Wing: its player's Stage 2 Pokémon-ex retreat for free (retreatBodies). */
  extraWing?: boolean;
  /** Flotation: with 1 Energy or less attached to it, its player's Kyogre ex retreat for free (retreatBodies). */
  flotation?: boolean;
  /** Extra Liquid: while it's in play, Pokémon-ex (either player's) can't use Poké-Powers, and their attacks cost 1 Colorless more (only 1, however many). */
  extraLiquid?: boolean;
  /** Dark Eyes: after the opponent's Pokémon uses a Poké-Power, 2 damage counters on it (usePower). */
  darkEyes?: boolean;
  /** Chlorophyll: on its player's Grass Pokémon, each card providing only Colorless Energy provides Grass instead (refreshHideout, energyPool). */
  chlorophyll?: boolean;
  /** Holon Veil: every Pokémon card of its player's (in play, deck, hand, discard pile) has δ on it (refreshHideout, isDelta). */
  holonVeil?: boolean;
  /** Psychic Protector: before the opponent's attack its player may choose up to 4 hand cards, discarded for 10 less damage each if it's damaged (attacks.ts). */
  psychicProtector?: boolean;
  /** Reactive Recharge: Knocked Out by the opponent's attack's damage, its owner may move its React Energy cards to their other Pokémon. */
  reactiveRecharge?: boolean;
  /** Shadow Curse: Knocked Out by the opponent's attack's damage, its owner may put 3 damage counters on one of the opponent's Pokémon. */
  shadowCurse?: boolean;
  /** Stench: as its player's Active Pokémon, no Pokémon (either player's) can use Poké-Powers (auraStops). */
  stench?: boolean;
  /** Rear Sensor: while it's in play, each player's Active Basic Pokémon (not Pokémon-ex) can't use Poké-Powers (auraStops). */
  rearSensor?: boolean;
  /** Sol Shade, Luna Shade: while its player has `partner` in play, each player's Pokémon of `type` (not Pokémon-ex) can't use Poké-Powers. */
  shade?: { partner: string; type: EnergyType };
  /** Dual Aura: while its player has this Pokémon (or its -ex) in play, each player's Evolved Pokémon (not Pokémon-ex) can't use Poké-Bodies. */
  dualAura?: string;
  /** Delta Reserve: with a Holon Energy card attached to it, each player's Pokémon without δ can't use Poké-Powers. */
  deltaReserve?: boolean;
  /** Reactive Lift: with a React Energy card attached to it, its player's Water Pokémon (not Pokémon-ex) retreat for free (retreatBodies). */
  reactiveLift?: boolean;
  /** Wobbuffet's Stages of Evolution: while it's in play, the opponent's Active Pokémon costs this much more to retreat (they add up). */
  retreatTax?: number;
  /** Dark Ambition: `retreatTax` only on a Basic Active Pokémon. */
  retreatTaxBasic?: boolean;
  /** Paranoid (while Confused), Ancient Fang (with a partner in play): its attacks do `more` more to the Defending Pokémon, before Weakness and Resistance. */
  defendingMore?: { more: number; when: (pokemon: InPlayPokemon, owner: Pick<PlayerState, 'active' | 'bench'>, cards: CardLibrary) => boolean };
  /** Ancient Shell: while its player has one of these in play, attack damage to it is `amount` less, after Weakness and Resistance. */
  partnerShell?: { names: string[]; amount: number };
  /** Reactive Protection: attack damage to it from the opponent's Pokémon is 10 less for each React Energy card attached, after Weakness and Resistance. */
  reactiveProtection?: boolean;
  /** Ancient Protection: its player's Pokémon with these names have no Weakness. */
  ancientProtection?: string[];
  /** Ancient Tentacles: its player's Pokémon with these names' attack damage isn't affected by Resistance. */
  ancientTentacles?: string[];
  /** Reactive Shield: with a React Energy card attached to it, attacks by the opponent's Pokémon-ex don't affect its player's Tentacruel. */
  reactiveShield?: boolean;
  /** Hydro Barrier: with a Holon Energy card attached to it, its player's Water Pokémon have no Weakness. */
  hydroBarrier?: boolean;
  /** Delta Reactor: while a Stadium with Holon in its name is in play, its player's δ Pokémon do 10 more to the Defending Pokémon (they add up). */
  deltaReactor?: boolean;
  /** Deadlock: as its player's Active Pokémon, the opponent's Pokémon with this name can't attack (attackError). */
  deadlock?: string;
  /** Pattern Distraction: as its player's Active Pokémon, the opponent's Basic Pokémon that attacks flips; tails, the attack does nothing (attacks.ts). */
  patternDistraction?: boolean;
  /** Dual Armor (React Energy): with a card of this name attached, it's these types (refreshHideout). */
  dualArmorNamed?: { name: string; types: EnergyType[] };
  /** Reactive Colors: with a card of this name attached, it's every one of these types (refreshHideout). */
  colorsNamed?: { name: string; types: EnergyType[] };
  /** Reactive Booster: each React Energy card on its player's Pokémon with these names provides 2 Energy of every type (refreshHideout, energyPool). */
  reactiveBooster?: string[];
  /** Fellowship: it can use the attacks of its player's other Pokémon with these names in play (usableAttacks). */
  fellowship?: string[];
  /** Versatile: it can use the attacks of every Pokémon in play, either player's (usableAttacks). */
  versatile?: boolean;
  /** Delta Block: while a Stadium with Holon in its name is in play, the opponent can't play Stadium cards (trainerError). */
  deltaBlock?: boolean;
  /** Damage Bind: Pokémon with damage counters on them, both players', can't use Poké-Powers (auraStops). */
  damageBind?: boolean;
  /** Time Crystal: no Pokémon but Pokémon SP, both players', can use Poké-Bodies (auraStops). */
  timeCrystal?: boolean;
  /** Time Aura: as the Active Pokémon, the opponent can't evolve their Active Pokémon from the hand (evolveError). */
  timeAura?: boolean;
  /** Electric Barrier: no attack damage to its player's Benched Pokémon but Manectric (attacks.ts). */
  electricBarrier?: boolean;
  /** Iron Skull: its attacks' damage is changed by nothing on the Defending Pokémon but Weakness (pl1.ts). */
  ironSkull?: boolean;
  /** Lazy Paunch: it can't attack if it attacked during its player's last turn (attackError). */
  lazyPaunch?: boolean;
  /** Sinkhole (Platinum's): the opponent's Pokémon that retreats gets 2 damage counters (RETREAT). */
  sinkholeCounters?: boolean;
  /** Camouflage Pattern: nothing from an attacker with 2 or more Special Conditions (attacks.ts). */
  camouflagePattern?: boolean;
  /** Cold Feet: with a Special Condition, its attacks need no Energy (attackError). */
  coldFeet?: boolean;
  /** Armor Stone: coins until tails, 10 less damage from the opponent's attack for each heads (attacks.ts). */
  armorStone?: boolean;
  /** Thankfulness: its player's Grass Pokémon but Shaymin get 40 more HP, one however many (refreshHideout). */
  thankfulness?: boolean;
  /** Rainbow Float: its player's Pokémon of a type of a basic Energy card on it retreat for free (retreatBodies). */
  rainbowFloat?: boolean;
  /** Boundary Aura: every Weakness, both players', is ×2 (attacks.ts). */
  boundaryAura?: boolean;
  /** Unlucky Wind: as the Active Pokémon, the opponent's coins during their turn are tails (refreshHideout, flipCoin). */
  unluckyWind?: boolean;
  /** Sticky Hold: switched or retreated to the Bench, its Energy cards may move to the new Active Pokémon (stickyHold). */
  stickyHold?: boolean;
  /** Territoriality: its player's Active Pokémon damaged by the opponent's attack, 2 damage counters on the attacker (attacks.ts). */
  territoriality?: boolean;
  /** Sand Armor: with Energy of the type attached (any, without `type`: Ultra-Thick Skin), attack damage to it is this much less (attacks.ts). */
  damageReductionWith?: { amount: number; type?: EnergyType };
  /** Energy Refresh: as the Active Pokémon, an Energy card attached from the hand takes 2 damage counters off its Pokémon (energyFromHand). Moomoo Malt: this much healed instead. */
  energyRefresh?: boolean | number;
  /** Colorful Body: it's every type (refreshHideout). */
  colorfulBody?: boolean;
  /** Bad Sleeping Habits: while it's Asleep, the opponent's Active Pokémon can't retreat (guardedBy). */
  badSleep?: boolean;
  /** Overgrow: with 60 HP or less left, its attacks do 30 more to the Defending Pokémon (attacks.ts). */
  overgrow?: boolean;
  /** Camouflage Gas: Knocked Out while Confused, no Prize card for the opponent. */
  camouflageGas?: boolean;
  /** Water Rescue: its player's Water Pokémon (not Floatzel GL) Knocked Out by the opponent's attack may go back into the hand (resolveKnockouts). */
  waterRescue?: boolean;
  /** Frost Wind: as the Active Pokémon, 10 less attack damage to its player's Pokémon (attacks.ts). */
  frostWind?: boolean;
  /** Pump Up: 40 more HP while the opponent has 3 or fewer Prize cards left (refreshHideout). */
  pumpUp?: boolean;
  /** Gravitation: every Pokémon in play has 20 less HP, 20 however many (refreshHideout). */
  gravitation?: boolean;
  /** Root Protector: attack damage to it from the opponent's Pokémon that aren't Evolved Pokémon is this much less (attacks.ts). */
  unevolvedGuard?: number;
  /** Green Aroma: its player's Grass Pokémon have no Special Conditions and can't get any (greenAroma). */
  greenAroma?: boolean;
  /** Sweet Veil (an Ability): its player's Pokémon with Energy of this type attached have no Special Conditions and can't get any (greenAroma). */
  sweetVeil?: EnergyType;
  /** Compound Eyes: its attacks do 30 more to the opponent's Active Pokémon with a Poké-Body (attacks.ts). */
  compoundEyes?: boolean;
  /** Erasing Sound: its player's Pokémon have no Weakness (attacks.ts). */
  erasingSound?: boolean;
  /** Marvel Eyes: with Solrock in play, nothing from the opponent's Pokémon LV.X to its player's Lunatone and Solrock (attacks.ts). */
  marvelEyes?: boolean;
  /** Focus Wall: Knocked Out by an attack doing 70 or more, it's left with 10 HP instead (attacks.ts). */
  focusWall?: boolean;
  /** Marvel Shell: nothing from the opponent's Pokémon that have a Poké-Power or Poké-Body (attacks.ts). */
  marvelShell?: boolean;
  /** Burning Spirit: attack damage to a Burned Pokémon is 40 more, 40 however many (attacks.ts). */
  burningSpirit?: boolean;
  /** Aqua Mirage: with no cards in its player's hand, no damage to it from the opponent's attacks (attacks.ts). */
  aquaMirage?: boolean;
  /** Fire Formation: its attacks do 10 more to the Defending Pokémon for each Fire Pokémon on its player's Bench (attacks.ts). */
  fireFormation?: boolean;
  /** Competitiveness: with no Supporter played this turn, its attacks do 30 more (attacks.ts). */
  competitiveness?: boolean;
  /** Cloudy Sky: 10 less attack damage to its player's Grass and Fire Pokémon (attacks.ts). */
  cloudySky?: boolean;
  /** Wild Guard: nothing from the opponent's Pokémon SP (attacks.ts). */
  wildGuard?: boolean;
  /** Keystone Seal: as the Active Pokémon, no player can play Trainer cards (trainersBlocked). */
  keystoneSeal?: boolean;
  /** Cloak Evolution: it can evolve the turn it's played (evolveError). */
  cloakEvolution?: boolean;
  /** Star Barrier: with any Energy attached, no Weakness (attacks.ts). */
  starBarrier?: boolean;
  /** Sweet Sleeping Face: while it's Asleep, no damage from attacks (attacks.ts). */
  sleepingFace?: boolean;
  /** Green Shield: its player's Grass Pokémon have no Weakness (attacks.ts). */
  greenShield?: boolean;
  /** Psychic Float: its player's Active Pokémon with a Psychic Energy attached retreats for free (retreatBodies). */
  psychicFloat?: boolean;
  /** Berserk: with damage counters on it, its attacks do 60 more to the Defending Pokémon (attacks.ts). */
  berserk?: boolean;
  /** Defense Sign: no attack damage to its player's Benched Grass Pokémon (attacks.ts). */
  defenseSign?: boolean;
  /** Red Armor: no damage from the opponent's Pokémon with a Special Energy card attached (attacks.ts). */
  redArmor?: boolean;
  /** Evolution Memories: it can use the attacks of its player's other Pokémon in play that evolve from Eevee (usableAttacks). */
  evolutionMemories?: boolean;
  /** Space Virus: 1 more Prize card for a Pokémon its attack Knocks Out (engine.ts). */
  spaceVirus?: boolean;
  /** Power of Nature: no damage from the opponent's Ultra Beasts' attacks to its player's Pokémon with Grass Energy attached (attacks.ts). */
  powerOfNature?: boolean;
  /** Protective Shell: no damage to it from the opponent's Pokémon with 2 or fewer Energy attached (attacks.ts' barriers). */
  protectiveShell?: boolean;
  /** Harmonics: an Energy card from the hand attached to one of its player's Pokémon, a second may go to that Pokémon (ATTACH_ENERGY). */
  harmonics?: boolean;
  /** Shady Tail: on its player's Bench, ◇ (Prism Star) Pokémon in play, both players', can't attack and have no Abilities (garbotoxinStops, attackError). */
  shadyTail?: boolean;
  /** Lost Out: the opponent's Pokémon its attacks' damage Knocks Out go to the Lost Zone with their cards (attacks.ts' ko). */
  lostOut?: boolean;
  /** Double Drive: it may have 2 Pokémon Tools (refreshHideout's `doubleDrive`, toolLimit). */
  doubleDrive?: boolean;
  /** Path of Life: moved from the Bench to the Active Spot on its player's turn, once a turn, Energy from their Bench may move to it (newActives). */
  pathOfLife?: boolean;
  /** Mysterious Buzz: on its player's Bench, the opponent's Supporter cards do nothing to their Fairy Pokémon (trainers.ts' withoutProof). */
  mysteriousBuzz?: boolean;
  /** Obnoxious Whirring: the opponent's Supporter cards do nothing to it (trainers.ts' withoutProof, as Mysterious Buzz). */
  obnoxiousWhirring?: boolean;
  /** Swaying Strangle: the opponent's Active Pokémon affected by a Special Condition can't retreat (poisonBarred). */
  swayingStrangle?: boolean;
  /** Beast Boost: its attacks do 20 more to the opponent's Active Pokémon for each Prize card its player has taken (attacks.ts). */
  beastBoost?: boolean;
  /** Power Cheer, Speed Cheer, Vitality Cheer (only 1 each): its player's Pokémon-GX that evolve from Eevee do 30 more (attacks.ts), pay 1 Colorless less (attackError), have 60 more HP (refreshHideout). */
  powerCheer?: boolean;
  speedCheer?: boolean;
  vitalityCheer?: boolean;
  /** Dusty Defense: as its player's Active Pokémon, their Pokémon take 30 less from the opponent's attacks (attacks.ts). */
  dustyDefense?: boolean;
  /** Armor of the Sunne (only 1): with a Lunala in play, its player's Solgaleo and Lunala take 50 less from the opponent's attacks (attacks.ts). */
  armorOfTheSunne?: boolean;
  /** Shadow Box: Pokémon-GX with damage counters, both players', have no Abilities (garbotoxinStops). */
  shadowBox?: boolean;
  /** Fighter's Roar: it may evolve the turn it's played while the opponent's Active Pokémon is a Pokémon-GX or -EX (evolveError). */
  fightersRoar?: boolean;
  /** Blow-Away Bomb: discarded from the hand by Roxie, 1 damage counter on each of the opponent's Pokémon (sm12-trainers.ts). */
  blowAwayBomb?: boolean;
  /** Charmed Charm: a Fairy Charm attached to it from the hand may leave the opponent's Active Pokémon Confused (sm8-trainers.ts' fairyCharm). */
  charmedCharm?: boolean;
  /** Ultra Wall: its player's Ultra Beasts take this much less from the opponent's attacks, after Weakness and Resistance, for each (attacks.ts). */
  ultraWall?: number;
  /** Electric Start: in the opening hand of the player going second, it may be put down face down, Active or Benched (startsActive). */
  electricStart?: boolean;
  /** With `magicNumbers` (Mr. Mime-GX's Magic Evens): up to this much (180 without), and only from the opponent's attacks. */
  magicUpTo?: number;
  /** Sol Shade: while its player has Solrock in play, Fire Pokémon in play (both players', not Pokémon-GX or -EX) have no Abilities (garbotoxinStops). */
  solShade?: boolean;
  /** Lazy (an Ability): as its player's Active Pokémon, the opponent's Pokémon in play have no Abilities but Lazy (garbotoxinStops). */
  lazyAbilities?: boolean;
  /** Extend: as its player's Active Pokémon, their turn doesn't end when they play Steven's Resolve. */
  extend?: boolean;
  /** Wish Upon a Star: taken as a face-down Prize card on its player's turn, it may go onto the Bench for 1 more Prize card (takePrizes). */
  wishUponAStar?: boolean;
  /** Swelling Spite: Knocked Out, however it happens, with it working (resolveKnockouts; it's still in its place). May queue a choice. */
  onKnockedOut?: (state: GameState, owner: PlayerState, pokemon: InPlayPokemon) => void;
  /** Hypnotic Pendulum: the opponent's Active Pokémon Knocked Out, its player flips; heads, they pick the opponent's new Active Pokémon (resolveKnockouts). */
  hypnoticPendulum?: boolean;
  /** Detention Gas: as its player's Active Pokémon, a damage counter on each of the opponent's Basic Pokémon between turns (betweenTurns). */
  detentionGas?: boolean;
  /** Hair Wall: its player's Pokémon of `type` take `amount` less from the opponent's attacks, after Weakness and Resistance, for each (attacks.ts). */
  typeWall?: { /** Missing with `tagTeam`. */ type?: EnergyType; amount: number; /** Tag Coach: its player's TAG TEAM Pokémon instead of a type. */ tagTeam?: boolean; /** Blanket Weaver: only 1 of its name applies, however many work. */ once?: boolean };
  /** Bursting Spores: its player plays a Pokémon with the Spore attack from the hand, they may leave the opponent's Active Pokémon Asleep and Poisoned (playedFromHand: once, however many work). */
  burstingSpores?: boolean;
  /** Ancient Custom: the opponent's Pokémon Tool cards have no effect (refreshHideout's `toolsMuted`). */
  ancientCustom?: boolean;
  /** Psychic Zone: no Psychic Weakness for any Pokémon, either player's (attacks.ts' `weaknessIgnore`). */
  psychicZone?: boolean;
  /** Secret Territory: with its player's Mesprit and Azelf in play, every Weakness is ×4 (attacks.ts' `weaknessTimes`, as Allergy Panic). */
  secretTerritory?: boolean;
  /** Perfection: the attacks of its player's Benched Pokémon-GX and Pokémon-EX and of those in their discard pile (usableAttacks). */
  perfection?: boolean;
  /** Durable Blade: Knocked Out by damage from the opponent's attack, its card goes into the hand instead of the discard pile, the cards attached to it discarded (resolveKnockouts). */
  durableBlade?: boolean;
  /** Avenging Aura: while its player has more Prize cards left, its attacks do this much more to the opponent's Active Pokémon, before Weakness and Resistance. */
  avengingAura?: number;
  /** Force Canceler: as its player's Active Pokémon, the opponent's GX attacks do nothing to their Pokémon (attacks.ts' immune). */
  forceCanceler?: boolean;
  /** Gathering of Cats: its player's Pokémon in play that have the Caturday attack printed pay no Energy for their attacks (attackError). */
  gatheringOfCats?: boolean;
  /** Strong Cheer: its player's Pokémon's attacks do this much more to the opponent's Active Pokémon, before Weakness and Resistance (only 1: attacks.ts). */
  strongCheer?: number;
  /** Ruler of the Night: as its player's Active Pokémon, the opponent can't play Pokémon Tool, Special Energy or Stadium cards from their hand. */
  rulerOfTheNight?: boolean;
  /** Stealthy Body: no Weakness while any Stadium card is in play (attacks.ts). */
  stealthyBody?: boolean;
  /** Underground Work: discarded by Giovanni's Exile, the top card of the opponent's deck is discarded (sm10-trainers.ts). */
  undergroundWork?: boolean;
  /** With `retreatAidCost`: Pokémon-ex and Baby Pokémon too (Undaunted Dodrio). */
  retreatAidAll?: boolean;
  /** Pheromone Stamina: 20 more HP for each Nidoqueen its player has in play (refreshHideout). */
  pheromoneStamina?: boolean;
  /** Heal Block: with its player's Lunatone in play (`'alone'`: whatever else is in play, Bronzong's), no damage counters can be removed from any Pokémon (engine.ts). */
  healBlock?: boolean | 'alone';
  /** With `healBlock: true`: the Pokémon its player must have in play instead of Lunatone (Burning Shadows Lunatone's: Solrock). */
  healBlockPartner?: string;
  /** Dittobolic: the opponent can have only 4 Benched Pokémon (refreshHideout's `benchLimit`). */
  dittobolic?: boolean;
  /** Lonely Bone: 20 less damage from the opponent's attacks for each Marowak in its player's discard pile (attacks.ts). */
  lonelyBone?: boolean;
  /** Eye of Disaster: as the Active Pokémon, 2 damage counters on each Basic Pokémon the opponent benches from the hand (engine.ts). */
  eyeOfDisaster?: boolean;
  /** Catastrophe: as the Active Pokémon, the opponent's Knocked Out Pokémon go to the Lost Zone (resolveKnockouts). */
  catastrophe?: boolean;
  /** Lost Link: it can use the attacks of the Pokémon in either player's Lost Zone (usableAttacks). */
  lostLink?: boolean;
  /** Insight: with as many cards in its player's hand as the opponent's, its attacks cost nothing (attackError). */
  insight?: boolean;
  /** Airhead, Unobservant (Black & White series): why it can't attack now, or null (attackError). */
  attackBlocked?: (s: AttackSituation) => string | null;
  /** Scorching Scales: the opponent's Burned Pokémon take 4 damage counters between turns instead of 2 (betweenTurns; 4 however many). Flaming Fighter: this many damage instead (60). */
  scorchingScales?: boolean | number;
  /**
   * Solar Revelation: the opponent's attacks do nothing but damage to its player's Pokémon with any Energy attached (attacks.ts).
   * A type (Mystic Heart: Metal): only to those with Energy of that type attached.
   */
  solarRevelation?: boolean | EnergyType;
  /** Dark Cloak: its player's Pokémon with Energy of this type attached have no Retreat Cost (retreatBodies). */
  freeRetreatWith?: EnergyType;
  /** Garbotoxin: while it has a Pokémon Tool attached, no other Pokémon in play (either player's) has Abilities (garbotoxinStops). */
  garbotoxin?: boolean;
  /** Bide Barricade: as its player's Active Pokémon, no Pokémon but Psychic Pokémon has Abilities, in play, hands or discard piles (garbotoxinStops, cardPowerError). */
  bideBarricade?: boolean;
  /** Mighty Shield: no damage to it from attacks by the opponent's Pokémon with a Special Energy card attached (attacks.ts' barriers). */
  mightyShield?: boolean;
  /** Earthen Shield (an Ability): no damage to its player's Metal Pokémon from attacks by the opponent's Pokémon with a Special Energy card attached (attacks.ts). */
  earthenShield?: boolean;
  /** High Density Armor: with no damage counters on it, the opponent's attacks do this much less to it, after Weakness and Resistance (barriers). */
  fullHpGuard?: number;
  /** Slip Trip: neither player can attach Pokémon Tool cards from the hand to their Pokémon (trainerLockError; not Team Flare Hyper Gear). */
  slipTrip?: boolean;
  /** Barrier Shrine: neither player can play Stadium cards from the hand (trainerLockError). */
  barrierShrine?: boolean;
  /** Rock Wall: the opponent's attacks do this much less damage to each of its player's Pokémon, after Weakness and Resistance (barriers). */
  rockWall?: number;
  /** Sap Sipper: its attacks do this much more damage to the opponent's Pokémon of this type, before Weakness and Resistance (attacks.ts). */
  typeBonus?: { type: EnergyType; more: number };
  /** Allergy Panic: every Weakness, both players', is ×4 (attacks.ts). */
  allergyPanic?: boolean;
  /** Time Recall: its player's Evolved Pokémon can use the attacks of the cards they evolved from (recallsAttacks). */
  timeRecall?: boolean;
  /** Sturdy: with no damage counters on it, an attack's damage that would Knock it Out leaves it with 10 HP instead (attacks.ts). */
  sturdy?: boolean;
  /** Sentinel: as its player's Active Pokémon, the opponent can't play Supporter cards (trainerError). */
  sentinel?: boolean;
  /** Dual Brains: while it's in play, its player may play 2 Supporter cards each turn (2, however many; trainerError). */
  dualBrains?: boolean;
  /** Plasma Steel: no damage to its player's Metal Pokémon from the opponent's Pokémon-EX's attacks (attacks.ts). */
  plasmaSteel?: boolean;
  /** Miraculous Scales: no damage to it from the opponent's Pokémon-EX's attacks (attacks.ts, with Plasma Steel). */
  miraculousScales?: boolean;
  /** Tool Concealment: every Pokémon Tool card in play, both players', has no effect (refreshHideout's `toolsMuted`, toolOf). */
  toolConcealment?: boolean;
  /** Fright Night: as its player's Active Pokémon, every Pokémon Tool card in play has no effect (refreshHideout's `toolsMuted`, as Tool Concealment). */
  frightNight?: boolean;
  /** My Way: while any Stadium card is in play, it has no Retreat Cost (retreatCost). */
  myWay?: boolean;
  /** Calming Aroma: its player's Pokémon's attacks cost 1 Fairy Energy less, each one adding up (attackError). */
  calmingAroma?: boolean;
  /** Wind Charm: as its player's Active Pokémon, the opponent's attacks do nothing but damage to any of its player's Pokémon (attacks.ts). */
  windCharm?: boolean;
  /** Zap Zone: its player's Lightning Pokémon's attack damage to the opponent's Active Pokémon isn't changed by effects on it (attacks.ts, as Shred). */
  zapZone?: boolean;
  /** Nervous Seed: as its player's Active Pokémon, the opponent's Basic Pokémon's attacks cost 1 Colorless more (attackError, as Downer Material). */
  nervousSeed?: boolean;
  /** Despotic Fang: its own attacks' damage to the opponent's Active Pokémon isn't changed by effects on it (attacks.ts, as Zap Zone). */
  despoticFang?: boolean;
  /** Frozen Charm: its player's Pokémon with Energy of this type attached can't be Paralyzed (greenAroma; its `refresh` removes Paralysis). */
  frozenCharm?: EnergyType;
  /** Devour Light: every Pokémon BREAK in play has no Abilities, its previous Evolution's too (garbotoxinStops). */
  devourLight?: boolean;
  /** Leap Through Time: Knocked Out, its owner flips; heads, it and its cards are shuffled into the deck and no Prize card is taken (engine.ts' knockOut). */
  leapThroughTime?: boolean;
  /** Hand Block: while its player has a Stadium card in play, the opponent can't attach Special Energy cards from their hand (engine.ts). */
  handBlock?: boolean;
  /** Metal Fortress: nothing from the opponent's attacks, damage included, to its player's Benched Pokémon (attacks.ts' immune). */
  metalFortress?: boolean;
  /** Energy Keeper: basic Energy cards on its player's Basic Pokémon can't be discarded by the opponent's attacks, Abilities or Trainer cards (energyKept). */
  energyKeeper?: boolean;
  /** Memories of Dawn: it can use the attacks of its player's Basic Pokémon in play (usableAttacks). */
  memoriesOfDawn?: boolean;
  /** Shadow Hunt (an Ability): it can use the attacks of the Basic Pokémon in its player's discard pile (usableAttacks' `discard`). */
  shadowHunt?: boolean;
  /** Disgusting Pollen (an Ability): as its player's Active Pokémon, the opponent's Basic Pokémon can't attack (attackError). */
  basicLock?: boolean;
  /** Light's End (an Ability): no damage to it from attacks by Pokémon of this type (attacks.ts). */
  damageProofFrom?: EnergyType;
  /** More Poison (an Ability): 1 more damage counter on each of the opponent's Poisoned Pokémon between turns, each one adding up (betweenTurns). */
  morePoison?: boolean;
  /** Wimp Out (an Ability): no Retreat Cost during its player's first turn (refreshHideout's `wimpOut`, retreatCost). */
  wimpOut?: boolean;
  /** Floating Shell (an Ability): no Retreat Cost while its player has a Stadium card in play (refreshHideout's `wimpOut`, retreatCost). */
  floatingShell?: boolean;
  /** Blizzard Veil (an Ability): as the Active Pokémon, the opponent's Supporter cards can't choose its player's Benched Water Pokémon (refreshHideout's `blizzardVeiled`). */
  blizzardVeil?: boolean;
  /** Scoop-Up Block (an Ability): the opponent's Pokémon with damage counters, and the cards on them, can't go into their hand (scoopUpBlocked). */
  scoopUpBlock?: boolean;
  /** Fossil Bind (an Ability): while its player has fewer Pokémon in play than the opponent, the opponent can't play Item cards (trainerLockError). */
  fossilBind?: boolean;
  /** Kinesis: its player playing a card of this name from the hand to evolve it, before it evolves, `beforeEvolving` runs (engine.ts' EVOLVE). */
  evolvesInto?: string;
  beforeEvolving?: (state: GameState, owner: PlayerState, pokemon: InPlayPokemon) => void;
  /** Dragon Road: while any Stadium card is in play, its player's Dragon Pokémon retreat for this much less (retreatCost). */
  dragonRoad?: number;
  /** Clear Humming: its player's Pokémon of this type have no Weakness (attacks.ts, as Green Shield). */
  noWeaknessType?: EnergyType;
  /** Bright Veil: as its player's Active Pokémon, the opponent's Item cards do nothing to their Pokémon (itemVeiled). */
  brightVeil?: boolean;
  /** Adaptive Evolution (an Ability): it can evolve during its player's first turn or the turn it's played (evolveError). */
  adaptiveEvolution?: boolean;
  /** Evolutionary Advantage (an Ability): it can evolve during its player's first turn when they went second (turn 2; evolveError), even the turn it was played (the user's). */
  evolutionaryAdvantage?: boolean;
  /** Roto Motor (an Ability): with 9 or more Pokémon Tool cards in its player's discard pile, its attacks cost no Energy (attackError). */
  rotoMotor?: boolean;
  /**
   * Freezing Gaze (an Ability): as its player's Active Pokémon, the opponent's Pokémon-GX and Pokémon-EX have no Abilities, in
   * play, hand and discard pile, but Freezing Gaze (garbotoxinStops, cardPowerError).
   */
  freezingGaze?: boolean;
  /** Intimidating Mane (an Ability): no damage to it from the opponent's Basic Pokémon's attacks (attacks.ts). */
  basicDamageProof?: boolean;
  /** Poison Barrier (an Ability): the opponent's Poisoned Active Pokémon can't retreat (poisonBarred). */
  poisonBarrier?: boolean;
  /** Stir and Snooze (an Ability): while it's Asleep, 2 coins between turns, and it wakes up only on 2 heads (betweenTurns). */
  stirAndSnooze?: boolean;
  /** King's Song (an Ability): its player's Pokémon with these names ignore the Colorless Energy in their attacks' costs (attackError). */
  kingsSong?: string[];
  /** Ice Shield (an Ability): attack damage from the opponent to its player's Pokémon of `type` with Energy of that type attached is `amount` less, each one adding up (attacks.ts). */
  allyGuardWith?: { type: EnergyType; amount: number };
  /** Shining Spirit (an Ability): its attacks' damage isn't affected by Weakness or Resistance (attacks.ts). */
  shiningSpirit?: boolean;
  /** Secret Key (an Ability): its player's Pokémon of `type` have Resistance `amount` (only those with a Resistance; attacks.ts). */
  resistanceTo?: { type: EnergyType; amount: number };
  /** Sonic Vision (an Ability): with exactly 4 cards in its player's hand, its attacks cost no Energy (attackError). */
  sonicVision?: boolean;
  /** Poison Enzyme (Steam Siege's, an Ability): no damage to it from the opponent's Poisoned Pokémon's attacks, their effects still happen (attacks.ts). */
  poisonedDamageProof?: boolean;
  /** Water Bubble (an Ability): no damage to it from the opponent's Pokémon of this type's attacks, their effects still happen (attacks.ts). */
  typeDamageProof?: EnergyType;
  /** Power of Alchemy (an Ability): every Basic Pokémon, in play and in each player's hand and discard pile, has no Abilities (garbotoxinStops, cardPowerError). */
  powerOfAlchemy?: boolean;
  /** Toxic Spikes (an Ability): whenever the opponent's Active Pokémon retreats, their new Active Pokémon is Poisoned (RETREAT). */
  toxicSpikes?: boolean;
  /** Gnawing Curse (an Ability): whenever the opponent attaches an Energy card from their hand to 1 of their Pokémon, this many damage counters on it (ATTACH_ENERGY). */
  gnawingCurse?: number;
  /** Restored Barrier (an Ability): its player's Restored Pokémon have no Weakness (attacks.ts). */
  restoredBarrier?: boolean;
  /** Heavy Bumper (an Ability): the opponent's attack damage to it is 10 less for each Colorless in their Active Pokémon's Retreat Cost, after Weakness and Resistance (attacks.ts). */
  heavyBumper?: boolean;
  /** Gale Wings (an Ability): in the opening hand, it may be put face down as the Active Pokémon (SET_ACTIVE, `startsActive`). */
  galeWings?: boolean;
  /**
   * Bodyguard (an Ability): in play, every effect of the opponent's attacks on its player and their hand is prevented, and any
   * already there removed (`bodyguarded`): the player locks they set (attacks.ts' `finish`, removePlayerAttackEffects) and
   * anything that looks at, discards or moves cards from the hand, the hand shuffled into the deck too (`handGuarded`,
   * effects/common.ts; attacks.ts' `pend` and `opponentChooses`).
   */
  bodyguard?: boolean;
  /**
   * Aftermath, Final Wish, Spiteful Spirit: Knocked Out by damage from the opponent's attack with it working, as it's Knocked
   * Out (resolveKnockouts; it's still in its place). `taker`: the opponent. May queue a choice (`state.queuedChoices`). True when it
   * put damage counters on a Pokémon (Destiny Burst), so the Knock Outs are checked again.
   */
  onKnockedOutByAttack?: (state: GameState, owner: PlayerState, pokemon: InPlayPokemon, taker: PlayerState) => boolean | void;
  /** Surrender Now (an Ability): discarded from the hand by its player's Jessie & James, the opponent discards a card (trainers.ts' discardFromHand). */
  surrenderNow?: boolean;
  /** Unnerve (an Ability): the opponent's Item and Supporter cards do nothing to it, as Ω Barrier (refreshHideout's `unnerved`, omegaBarrier). */
  unnerve?: boolean;
  /** Silent Waves (an Ability): with its player's Azelf in play, the opponent's Pokémon have no Resistance (attacks.ts). */
  silentWaves?: boolean;
  /** Sticky Membrane (an Ability): as its player's Active Pokémon, the opponent's Pokémon's attacks cost 1 Colorless more (attackError). */
  stickyMembrane?: boolean;
  /** Tyrannical Heart (an Ability): while its player has no more Pokémon in play than the opponent, its attacks do `more` more to the opponent's Active Pokémon (before Weakness and Resistance) and it takes `less` less from attacks (after) (attacks.ts). */
  tyrannicalHeart?: { more: number; less: number };
}

/** Bright Veil: `side`'s working Active Pokémon keeps the opponent's Item cards' effects off their Pokémon (why), or null. `sides`: both players'. */
export function itemVeiled(side: Pick<PlayerState, 'active'>, sides: Sides, cards: CardLibrary): string | null {
  const p = side.active;
  return p && pokemonPower(p)?.brightVeil && powerActive(p, cards, sides) ? `${powerOf(p, cards)!.name}: Item cards don't affect your opponent's Pokémon` : null;
}

/** Daunting Pose: a working one among `side`'s Pokémon keeps the opponent's damage counters off `pokemon`, one of their Benched Pokémon. */
export const dauntingGuarded = (side: Pick<PlayerState, 'active' | 'bench'>, sides: Sides, cards: CardLibrary, pokemon: InPlayPokemon) =>
  side.bench.includes(pokemon) && [side.active, ...side.bench].some((q) => !!q && !!pokemonPower(q)?.dauntingPose && powerActive(q, cards, sides));

/** Metal Goggles: the opponent's attacks and Abilities put no damage counters on the Metal Pokémon it's attached to, Active or Benched (its attack damage aside). */
export const gogglesGuarded = (cards: CardLibrary, pokemon: InPlayPokemon) => toolNamed(cards, pokemon, 'Metal Goggles') && hasType(inPlayDef(cards, pokemon), 'metal');

/** Daunting Pose (`side`'s Benched Pokémon) or Metal Goggles (any of their Pokémon): the opponent's damage counters can't go on `pokemon`. */
export const benchCountersGuarded = (side: Pick<PlayerState, 'active' | 'bench'>, sides: Sides, cards: CardLibrary, pokemon: InPlayPokemon) =>
  dauntingGuarded(side, sides, cards, pokemon) || gogglesGuarded(cards, pokemon);

/**
 * Scoop-Up Block: why `pokemon`, `owner`'s, with damage counters on it, can't go into their hand with its cards (the opponent's
 * working Mr. Mime), or null. Every effect that puts a Pokémon in play and its cards into its owner's hand asks it first.
 */
export function scoopUpBlocked(state: Pick<GameState, 'players' | 'playerOrder' | 'cards'>, owner: Pick<PlayerState, 'id'>, pokemon: InPlayPokemon | null | undefined): string | null {
  if (!pokemon?.damage) return null;
  const sides = state.playerOrder.map((id) => state.players[id]!);
  const opp = sides.find((side) => side.id !== owner.id);
  const mime = opp && [opp.active, ...opp.bench].find((q) => !!q && !!pokemonPower(q)?.scoopUpBlock && powerActive(q, state.cards, sides));
  return mime ? `Scoop-Up Block: ${pokemonName(state as GameState, pokemon)} has damage counters and can't be put into the hand` : null;
}

/** Bodyguard: a working one among `player`'s Pokémon in play keeps the effects of the opponent's attacks off the player and their hand (its name), or null. */
export function bodyguarded(state: GameState, player: PlayerState): string | null {
  const sides = state.playerOrder.map((id) => state.players[id]!);
  const p = [player.active, ...player.bench].find((q) => !!q && !!pokemonPower(q)?.bodyguard && powerActive(q, state.cards, sides));
  return p ? powerOf(p, state.cards)!.name : null;
}

/** Wise Aura, Overpowering Fang and Intimidating Ring: an Active Pokémon's aura stopping `pokemon`'s power, or null. */
export function auraStops(pokemon: InPlayPokemon, cards: CardLibrary, sides: Sides): string | null {
  const body = !!pokemonPower(pokemon)?.body;
  const d = inPlayDef(cards, pokemon);
  const owner = sides.find((s) => s.active === pokemon || s.bench.includes(pokemon));
  // Whether the aura reaches this Pokémon is checked before whether the aura works, so two auras never wait on each other.
  for (const side of sides) {
    const has = (name: string) => [side.active, ...side.bench].some((p) => !!p && namesMatch(inPlayDef(cards, p).name, name));
    for (const a of [side.active, ...side.bench]) {
      if (!a || a === pokemon) continue;
      const effect = pokemonPower(a);
      if (!effect) continue;
      const active = side.active === a;
      const reaches =
        (active && !!effect.overpoweringFang && !d.ex) ||
        (active && !!effect.wiseAura && !d.ex && !body) ||
        (active && !!effect.intimidatingRing && side !== owner && !body && isBasicInPlay(d)) ||
        (active && !!effect.stench && !body) ||
        (active && !!effect.intimidatingArmor && side !== owner && isBasicInPlay(d)) ||
        (!!effect.rearSensor && owner?.active === pokemon && !body && isBasicInPlay(d) && !d.ex) ||
        (!!effect.shade && !body && !d.ex && hasType(d, effect.shade.type) && has(effect.shade.partner)) ||
        (!!effect.dualAura && body && !d.ex && isEvolved(cards, pokemon) && (has(effect.dualAura) || has(`${effect.dualAura} ex`))) ||
        (!!effect.extraLiquid && !body && !!d.ex) ||
        (!!effect.deltaReserve && !body && !isDelta(cards, pokemon) && a.energy.some((e) => !e.provides && !e.windless && lookupCard(cards, e.defId).name.startsWith('Holon Energy'))) ||
        (!!effect.damageBind && !body && pokemon.damage > 0) ||
        (!!effect.timeCrystal && body && !isPokemonSP(d.name));
      if (reaches && powerActive(a, cards, sides)) return powerOf(a, cards)!.name;
    }
  }
  return null;
}

/**
 * Whether a working power keeps `pokemon` from Special Conditions: Thick Skin (always), or Dark and Clear (with its Energy
 * attached). `effect`: its power, when working.
 */
export const conditionFree = (pokemon: InPlayPokemon, cards: CardLibrary, effect: PowerEffect | undefined) =>
  holonWith(pokemon, cards, 'GL', 'grass') ||
  !!pokemon.greenEssence || !!pokemon.steelShelter || !!effect?.noConditions || toolNamed(cards, pokemon, 'Sparkling Robe') || (!!effect?.noConditionsWith && energyPool(pokemon, cards).some((e) => counts(e, effect.noConditionsWith!)));

/**
 * Holon Energy FF, GL, WP: `pokemon` (not a Pokémon-ex) has that Holon Energy card attached (its effect working) and a basic
 * Energy card of `type` too.
 */
export const holonWith = (pokemon: InPlayPokemon, cards: CardLibrary, holon: 'FF' | 'GL' | 'WP', type: EnergyType) =>
  !inPlayDef(cards, pokemon).ex &&
  pokemon.energy.some((e) => !e.provides && !e.windless && lookupCard(cards, e.defId).name === `Holon Energy ${holon}`) &&
  pokemon.energy.some((e) => {
    const d = lookupCard(cards, e.defId);
    return !e.provides && d.kind === 'energy' && d.basic !== false && !d.anyType && d.energyType === type;
  });

/** The Pokémon has a React Energy card attached (its effect not stopped by Miraculous Wind). */
export const hasReact = (pokemon: InPlayPokemon, cards: CardLibrary) => reactCount(pokemon, cards) > 0;
export const reactCount = (pokemon: InPlayPokemon, cards: CardLibrary) => pokemon.energy.filter((e) => !e.provides && !e.windless && lookupCard(cards, e.defId).name === 'React Energy').length;

/** Binding Aura: the opponent (`sides[1]`) has a Hypno with it working. */
export const bindingAura = (sides: Sides, cards: CardLibrary) =>
  !!sides[1] && [sides[1].active, ...sides[1].bench].some((p) => !!p && !!pokemonPower(p)?.bindingAura && powerActive(p, cards, sides));

/** Insomnia, Self-control, Carefree, Magma Armor: a working power keeps this one Special Condition off the Pokémon. */
export const conditionBarred = (effect: PowerEffect | undefined, affliction: string, pokemon?: InPlayPokemon) =>
  (affliction === 'asleep' && !!effect?.noSleep) || (affliction === 'confused' && !!pokemon?.heavyBoots) || !!effect?.immuneTo?.includes(affliction as 'asleep' | 'confused' | 'paralyzed') || (!!pokemon?.sidneyGuard && affliction !== 'poisoned' && affliction !== 'burned' && affliction !== 'toxic') || !!pokemon?.chaosTower?.includes((affliction === 'toxic' ? 'poisoned' : affliction) as 'poisoned');

export interface PowerContext {
  state: GameState;
  me: PlayerState;
  opp: PlayerState;
  source: InPlayPokemon;
  sourceTarget: Target;
  choices: PowerChoices;
  log: (text: string) => void;
  /** Flips a coin for the power (logged). True = heads. */
  flip: () => boolean;
  /** Asks the player to finish a choice (see PendingChoice). */
  pend: (choice: PendingChoiceInput) => void;
}

/** What an Ability used from the hand or the discard pile can see (cardPowerError). View-safe: the UI builds it from a PlayerView. */
export interface CardPowerSituation {
  me: Pick<PlayerState, 'active' | 'bench' | 'hand' | 'discard' | 'powerTurns' | 'benchLimit' | 'stitchedUntil'>;
  opp: Pick<PlayerState, 'active' | 'bench'>;
  /** The card whose Ability it is, in the player's hand or discard pile. */
  card: CardInstance;
  cards: CardLibrary;
  turn: number;
  stadium?: CardInstance | null;
}

export interface CardPowerContext {
  state: GameState;
  me: PlayerState;
  opp: PlayerState;
  card: CardInstance;
  log: (text: string) => void;
  flip: () => boolean;
  pend: (choice: PendingChoiceInput) => void;
}

/** The player's Pokémon at a target, or null. */
export const pokemonAt = (me: Pick<PlayerState, 'active' | 'bench'>, target: Target): InPlayPokemon | null =>
  (target === 'active' ? me.active : me.bench[target]) ?? null;

/** Targets of the player's Pokémon in play, active first. */
export const ownTargets = (me: Pick<PlayerState, 'active' | 'bench'>): Target[] => [
  ...(me.active ? (['active'] as Target[]) : []),
  ...me.bench.flatMap((p, i) => (p ? [i] : [])),
];

/**
 * A Pokémon LV.X's power and its previous level's, as one (it can use both): a Poké-Body and a usable Poké-Power are as a card
 * printed with both (`usePoke`: the usable one stops as Poké-Powers do); two Poké-Bodies work together, a hook both have
 * calling each. With two usable powers only the LV.X's own is usable (no Gen 4 card yet needs both).
 */
function mergePowers(own: PowerEffect | undefined, previous: PowerEffect | undefined): PowerEffect | undefined {
  if (!own || !previous) return own ?? previous;
  if (own.use && previous.use) return own;
  const usable = own.use ? own : previous.use ? previous : null;
  if (usable) {
    const body = usable === own ? previous : own;
    const { use, blocked, choices, oncePerTurn } = usable;
    return { ...body, use, blocked, choices, oncePerTurn, usePoke: true };
  }
  const both: PowerEffect = { ...previous, ...own };
  for (const key of Object.keys(own) as (keyof PowerEffect)[]) {
    const a = own[key];
    const b = previous[key];
    if (typeof a === 'function' && typeof b === 'function') {
      (both as Record<string, unknown>)[key] = (...args: unknown[]) => (a as (...x: unknown[]) => unknown)(...args) ?? (b as (...x: unknown[]) => unknown)(...args);
    }
  }
  return both;
}

const mergedPowers = new Map<string, PowerEffect | undefined>();

/** The card under a Pokémon LV.X (`levelUpFrom`) or a Pokémon BREAK (`breakFrom`) whose power it has too, while it's still under it. */
function underPower(pokemon: InPlayPokemon): string | null {
  const under = pokemon.levelUpFrom ?? pokemon.breakFrom;
  return !pokemon.transformed && under && pokemon.evolvedFrom.at(-1)?.defId === under ? under : null;
}

/**
 * The power effect of a Pokémon in play (a Transformed Ditto's copy's): for a Pokémon LV.X, its own and its previous level's
 * together (mergePowers; `levelUpFrom`, still the card under it).
 */
export function pokemonPower(pokemon: InPlayPokemon): PowerEffect | undefined {
  const id = effectId(pokemon);
  const previous = underPower(pokemon);
  if (!previous) return powerEffect(id);
  const key = `${id}+${previous}`;
  if (!mergedPowers.has(key)) mergedPowers.set(key, mergePowers(powerEffect(id), powerEffect(previous)));
  return mergedPowers.get(key);
}

/** The power printed on a Pokémon in play (or copied by Ditto), if any. */
export function powerOf(pokemon: InPlayPokemon, cards: CardLibrary) {
  return inPlayDef(cards, pokemon).power ?? null;
}

/**
 * The printed power a Pokémon in play uses (USE_POWER's, its button's): a Pokémon LV.X whose own power isn't one used by
 * hand, its previous level's (pokemonPower merges them: Dusknoir LV.X's Ectoplasm on Stormfront Dusknoir, which uses
 * Shadow Command; the user's, 2026-11-28); otherwise its own (powerOf).
 */
export function usedPower(pokemon: InPlayPokemon, cards: CardLibrary) {
  const previous = underPower(pokemon);
  const under = previous ? lookupCard(cards, previous) : null;
  const use = previous ? powerEffect(previous)?.use : undefined;
  if (under?.kind === 'pokemon' && under.power && use && pokemonPower(pokemon)?.use === use) return under.power;
  return powerOf(pokemon, cards);
}

export type Sides = Pick<PlayerState, 'active' | 'bench' | 'powersOffUntil' | 'bodiesOffTurn' | 'lostZone' | 'hexManiacTurn' | 'stitchedUntil'>[];

/** Goop Gas Attack: no Pokémon Powers work (it's set on both players). */
const goopGas = (sides: Sides) => sides.some((s) => s.powersOffUntil !== undefined);
const allInPlay = (sides: Sides) => sides.flatMap((s) => [s.active, ...s.bench]).filter((p): p is InPlayPokemon => !!p);

/**
 * A Muk's Toxic Gas is working, so every other power is ignored. Copies don't count: Toxic Gas stops Ditto's Transform. Muk
 * ex's is a Poké-Body: it works only as its owner's Active Pokémon, whatever its Special Conditions, unless Ancient Wind
 * turns Poké-Bodies off.
 */
export const toxicGas = (sides: Sides) =>
  allInPlay(sides).some((p) => {
    const effect = powerEffect(p.card.defId);
    if (!effect?.toxicGas) return false;
    if (effect.body) return sides.some((s) => s.active === p) && !sides.some((s) => s.bodiesOffTurn !== undefined);
    return !hasSpecialCondition(p);
  });

/**
 * Garbotoxin: a Garbodor with a Pokémon Tool attached is in play (either player's), so `pokemon`'s Ability doesn't work (Garbotoxin
 * itself excepted). Gastro Acid: it has no Abilities for a while (`noAbilities`). Silent Lab: a Basic Pokémon has none (refreshHideout).
 */
export const garbotoxinStops = (pokemon: InPlayPokemon, sides: Sides, cards: CardLibrary) =>
  pokemon.effects?.noAbilities !== undefined || !!pokemon.silentLab || hexManiac(sides) || stitched(pokemon, sides) || garbotoxinWorks(pokemon, thetaSides(pokemon, sides, cards)) || (!hasType(inPlayDef(cards, pokemon), 'psychic') && bideBarricaded(thetaSides(pokemon, sides, cards))) || devoured(pokemon, thetaSides(pokemon, sides, cards), cards) || alchemized(pokemon, thetaSides(pokemon, sides, cards), cards) || frozenGaze(pokemon, inPlayDef(cards, pokemon), sides, cards) || solShaded(pokemon, thetaSides(pokemon, sides, cards), cards) || lazyStopped(pokemon, thetaSides(pokemon, sides, cards), cards) || shadyTailed(pokemon, thetaSides(pokemon, sides, cards), cards) || shadowBoxed(pokemon, thetaSides(pokemon, sides, cards), cards);

/** Shadow Box: a Pokémon-GX with damage counters, while a working Mimikyu with it is in play (never a Pokémon-GX, so it never waits on itself). */
const shadowBoxed = (pokemon: InPlayPokemon, sides: Sides, cards: CardLibrary) =>
  pokemon.damage > 0 && isPokemonGX(inPlayDef(cards, pokemon)) && allInPlay(sides).some((p) => p !== pokemon && !!pokemonPower(p)?.shadowBox && powerActive(p, cards, sides));

/**
 * Shady Tail: a ◇ (Prism Star) Pokémon, while a working Wobbuffet with it is on either player's Bench (never a ◇ Pokémon itself,
 * so it never waits on itself). Its attacks are stopped too (attackError, shadyTail).
 */
export const shadyTailed = (pokemon: InPlayPokemon, sides: Sides, cards: CardLibrary) =>
  isPrismStar(inPlayDef(cards, pokemon)) && sides.some((s) => s.bench.some((p) => !!p && p !== pokemon && !!pokemonPower(p)?.shadyTail && powerActive(p, cards, sides)));

/**
 * Freezing Gaze: a Pokémon-GX or Pokémon-EX (`def`; never one with Freezing Gaze) while the Active Pokémon of the other player
 * (of the side `pokemon` isn't on; for a card in a hand or discard pile, `pokemon` null and `owner` its player) has it working.
 */
function frozenGaze(pokemon: InPlayPokemon | null, def: CardDef, sides: Sides, cards: CardLibrary, owner?: Sides[number]): boolean {
  if (def.kind !== 'pokemon' || !(isPokemonGX(def) || def.pokemonEX) || powerEffect(def.id)?.freezingGaze) return false;
  return sides.some((s) => (pokemon ? s.active !== pokemon && !s.bench.includes(pokemon) : s !== owner) && !!s.active && !!pokemonPower(s.active)?.freezingGaze && powerActive(s.active, cards, sides));
}

/** Sol Shade: a Fire Pokémon (not a Pokémon-GX or -EX), with a working Sol Shade in play whose player has Solrock in play (never a Fire Pokémon itself, so it never waits on itself). */
const solShaded = (pokemon: InPlayPokemon, sides: Sides, cards: CardLibrary) => {
  const d = inPlayDef(cards, pokemon);
  if (!hasType(d, 'fire') || d.pokemonGX || d.pokemonEX) return false;
  return sides.some((s) => [s.active, ...s.bench].some((p) => !!p && p !== pokemon && !!pokemonPower(p)?.solShade && [s.active, ...s.bench].some((q) => !!q && namesMatch(inPlayDef(cards, q).name, 'Solrock')) && powerActive(p, cards, sides)));
};

/** Lazy (an Ability): the opponent's Active Pokémon has a working one; an Ability named Lazy keeps working. */
const lazyStopped = (pokemon: InPlayPokemon, sides: Sides, cards: CardLibrary) => {
  if (inPlayDef(cards, pokemon).power?.name === 'Lazy') return false;
  const opponent = sides.find((s) => s.active !== pokemon && !s.bench.includes(pokemon));
  return !!opponent?.active && opponent.active !== pokemon && !!pokemonPower(opponent.active)?.lazyAbilities && powerActive(opponent.active, cards, sides);
};

/** Power of Alchemy: a Basic Pokémon, with another Pokémon in play whose Power of Alchemy works (an Evolution Pokémon, so it never waits on itself). */
const alchemized = (pokemon: InPlayPokemon, sides: Sides, cards: CardLibrary) =>
  isBasicInPlay(inPlayDef(cards, pokemon)) && allInPlay(sides).some((p) => p !== pokemon && !!pokemonPower(p)?.powerOfAlchemy && powerActive(p, cards, sides));

/** Devour Light: a Pokémon BREAK, with a Pokémon in play whose Devour Light works (never a Pokémon BREAK itself, so it never waits on itself). */
const devoured = (pokemon: InPlayPokemon, sides: Sides, cards: CardLibrary) =>
  inPlayDef(cards, pokemon).stage === 'break' && allInPlay(sides).some((p) => p !== pokemon && !!pokemonPower(p)?.devourLight && powerActive(p, cards, sides));

/** θ Stop: the opponent's Abilities (Garbotoxin, Bide Barricade) don't reach a Pokémon with it: only its own side's are read. */
const thetaSides = (pokemon: InPlayPokemon, sides: Sides, cards: CardLibrary): Sides =>
  thetaStop(cards, pokemon) ? sides.filter((s) => s.active === pokemon || s.bench.includes(pokemon)) : sides;

/** Shadow Stitching: used on the Pokémon's player, through the end of their next turn: their Pokémon have no Abilities. */
const stitched = (pokemon: InPlayPokemon, sides: Sides) => sides.some((s) => s.stitchedUntil !== undefined && (s.active === pokemon || s.bench.includes(pokemon)));

/** Hex Maniac: a player played it, through the end of the opponent's next turn: no Pokémon anywhere has Abilities. */
export const hexManiac = (sides: readonly Pick<PlayerState, 'hexManiacTurn'>[]) => sides.some((s) => s.hexManiacTurn !== undefined);

/** Garbotoxin: another Pokémon in play has it, with a Pokémon Tool attached. */
const garbotoxinWorks = (pokemon: InPlayPokemon, sides: Sides) => !pokemonPower(pokemon)?.garbotoxin && allInPlay(sides).some((p) => !!pokemonPower(p)?.garbotoxin && (p.attached ?? []).some((a) => a.tool));

/**
 * Bide Barricade: an Active Pokémon has it, its own Ability working (Gastro Acid and Garbotoxin can stop it; it's a Psychic
 * Pokémon, so it doesn't stop itself): then only Psychic Pokémon have Abilities, in play, hands and discard piles.
 */
export const bideBarricaded = (sides: Sides) => sides.some((s) => !!s.active && !!pokemonPower(s.active)?.bideBarricade && s.active.effects?.noAbilities === undefined && !garbotoxinWorks(s.active, sides));

/**
 * Whether the Pokémon's power is working: it has one, has no Special Condition (Poisoned and Burned included; only
 * Asleep, for Fossil's Transparency), and Toxic Gas isn't ignoring it.
 */
export function powerActive(pokemon: InPlayPokemon, cards: CardLibrary, sides: Sides): boolean {
  if (!inPlayDef(cards, pokemon).power) return false;
  // Stare: switched off until it expires between turns (betweenTurns removes it). Goop Gas Attack: all of them.
  const effect = pokemonPower(pokemon);
  // An Ability: none of the older powers' stoppers (nor a Special Condition) switch it off (agreed); only Garbotoxin does.
  if (effect?.ability) return !garbotoxinStops(pokemon, sides, cards);
  if (pokemon.powerOffUntil !== undefined || goopGas(sides)) return false;
  if (!effect?.ignoresConditions && (effect?.stopsOnlyWhileAsleep ? pokemon.condition === 'asleep' : hasSpecialCondition(pokemon))) return false;
  // Ferment Poison: no Poké-Bodies while it stays Poisoned.
  if (effect?.body && pokemon.effects?.fermentPoison && pokemon.poison) return false;
  // Dark Impact: its Poké-Powers (and Pokémon Powers) don't work; Poké-Bodies do. Lazy: none of its player's do.
  if (pokemon.effects?.noPokePowers !== undefined && !effect?.body) return false;
  if (lazied(pokemon, cards, sides) || auraStops(pokemon, cards, sides)) return false;
  // Stages of Evolution: only while it's an Evolved Pokémon.
  if (effect?.evolvedOnly && !isEvolved(cards, pokemon)) return false;
  // Space Center (Poké-Bodies) and Battle Frontier (both) switch off the powers of the Pokémon they name (refreshHideout).
  if (pokemon.stadiumMuted === 'all' || (pokemon.stadiumMuted === 'bodies' && effect?.body) || (pokemon.stadiumMuted === 'powers' && !effect?.body)) return false;
  // Imprison: a Pokémon with an Imprison marker can't use Poké-Powers or Poké-Bodies. Seal Off: for a turn.
  if (pokemon.imprisoned || pokemon.effects?.sealed !== undefined) return false;
  // Ancient Wind: every Poké-Body is ignored until the end of the turn.
  if (effect?.body && sides.some((s) => s.bodiesOffTurn !== undefined)) return false;
  // Scare: a Baby Pokémon's power doesn't work while the opponent's Active Dark Feraligatr's Scare does.
  if (inPlayDef(cards, pokemon).baby) {
    const owner = sides.find((s) => s.active === pokemon || s.bench.includes(pokemon));
    if (owner && scaredBy(owner, sides, cards)) return false;
  }
  return !!effect?.toxicGas || !toxicGas(sides);
}

/** Scare: the name of the power stopping `side`'s Baby Pokémon (an opponent's Active Pokémon with it working), or null. */
export function scaredBy(side: Pick<PlayerState, 'active' | 'bench'>, sides: Sides, cards: CardLibrary): string | null {
  for (const other of sides) {
    const p = other !== side ? other.active : null;
    if (p && pokemonPower(p)?.scare && powerActive(p, cards, sides)) return powerOf(p, cards)!.name;
  }
  return null;
}

/** Miraculous Wind is working: a Light Dragonite with it as the Active Pokémon. */
export const miraculousWind = (sides: Sides, cards: CardLibrary) =>
  sides.some((s) => !!s.active && !!pokemonPower(s.active)?.miraculousWind && powerActive(s.active, cards, sides));

/** Deep Sleep is working: a Dark Gengar with it, anywhere in play, or a Relicanth with it (a Poké-Body) as its player's Active Pokémon. */
export const deepSleep = (sides: Sides, cards: CardLibrary) =>
  allInPlay(sides).some((p) => {
    const effect = pokemonPower(p);
    return !!effect?.deepSleep && (!effect.body || sides.some((s) => s.active === p)) && powerActive(p, cards, sides);
  });

/** Block Dust: why `player` can't play this Trainer card (not a Supporter) now, or null. `sides`: both players'. */
export function trainersDusted(player: Sides[number], sides: Sides, cards: CardLibrary): string | null {
  const opponent = sides.find((s) => s !== player);
  const p = opponent?.active;
  return p && pokemonPower(p)?.blockDust && powerActive(p, cards, sides) ? `${powerOf(p, cards)!.name}: you can't play Trainer cards but Supporters` : null;
}

/** [Zoom]: `pokemon`, `sides[0]`'s Active Pokémon with Unown in its name, retreats for free while a benched Unown Z works. */
export function zoomed(pokemon: InPlayPokemon, cards: CardLibrary, sides: Sides): boolean {
  const [owner] = sides;
  if (!owner || owner.active !== pokemon || !inPlayDef(cards, pokemon).name.includes('Unown')) return false;
  return owner.bench.some((p) => p && pokemonPower(p)?.zoom && powerActive(p, cards, sides));
}

/** Hot Plate: 10 damage (no Weakness or Resistance) to `pokemon`, just put onto `player`'s Bench from the hand, from each working Active Dark Magcargo. */
export function hotPlate(state: GameState, pokemon: InPlayPokemon, player: PlayerId) {
  const sides = state.playerOrder.map((id) => state.players[id]!);
  for (const side of sides) {
    const p = side.active;
    if (!p || !pokemonPower(p)?.hotPlate || !powerActive(p, state.cards, sides)) continue;
    pokemon.damage += 10;
    addLog(state, `Hot Plate did 10 damage to ${inPlayDef(state.cards, pokemon).name}.`, player);
  }
}

/**
 * Conductivity: after `target` got an Energy card from its player's hand, 10 damage to it (no Weakness or Resistance) from
 * `owner`'s Dark Ampharos, while it's their only one in play and its power works.
 */
export function conductivity(state: GameState, owner: PlayerState, sides: Sides, target: InPlayPokemon) {
  const ampharos = allInPlay([owner]).filter((p) => pokemonPower(p)?.conductivity);
  const dark = allInPlay([owner]).filter((p) => inPlayDef(state.cards, p).name === 'Dark Ampharos');
  if (ampharos.length !== 1 || dark.length > 1 || !powerActive(ampharos[0]!, state.cards, sides)) return;
  target.damage += 10;
  addLog(state, `Conductivity did 10 damage to ${inPlayDef(state.cards, target).name}.`, owner.id);
}

/**
 * Conductivity (Ampharos ex): after `target` got an Energy card from its player's hand, a damage counter on it while `owner`
 * (that player's opponent) has a working Ampharos ex in play; only 1, however many they have.
 */
export function conductivityEx(state: GameState, owner: PlayerState, sides: Sides, target: InPlayPokemon) {
  const ampharos = allInPlay([owner]).find((p) => pokemonPower(p)?.conductivityEx && powerActive(p, state.cards, sides));
  if (!ampharos) return;
  target.damage += 10;
  addLog(state, `Conductivity put a damage counter on ${inPlayDef(state.cards, target).name}.`, owner.id);
}

/** Primal Veil: the power stopping Supporter cards (either Active Pokémon's, working), or null. */
export function supportersVeiled(sides: Sides, cards: CardLibrary): string | null {
  const p = sides.map((s) => s.active).find((a) => a && pokemonPower(a)?.primalVeil && powerActive(a, cards, sides));
  return p ? `${powerOf(p, cards)!.name}: no Supporter cards can be played` : null;
}

/** Primal Lock: `player`'s opponent has a working one in play, so `player` can't play Pokémon Tools (and theirs are discarded). `sides`: both players'. */
export function primalLocked(player: Sides[number], sides: Sides, cards: CardLibrary): boolean {
  const opponent = sides.find((s) => s !== player);
  return !!opponent && allInPlay([opponent]).some((p) => pokemonPower(p)?.primalLock && powerActive(p, cards, sides));
}

/** Why no Trainer cards can be played (Hay Fever, by either player), or null. */
export function trainersBlocked(sides: Sides, cards: CardLibrary): string | null {
  const p = allInPlay(sides).find((q) => (pokemonPower(q)?.noTrainers || (pokemonPower(q)?.keystoneSeal && sides.some((s) => s.active === q))) && powerActive(q, cards, sides));
  return p ? `${powerOf(p, cards)!.name}: no Trainer cards can be played` : null;
}

/** How much more the Active Pokémon of `sides[0]` costs to retreat: the opponent's Active Pokémon's Sticky Goo. */
export function stickyGoo(sides: Sides, cards: CardLibrary): number {
  const opposing = sides[1]?.active;
  return opposing && powerActive(opposing, cards, sides) ? (pokemonPower(opposing)?.stickyGoo ?? 0) : 0;
}

/**
 * After the card on top of `owner`'s Pokémon was played from their hand (evolving it, by Pokémon Breeder, or a Basic
 * onto the Bench): its power reacts if it has one that does and Toxic Gas isn't ignoring it (Summon Minions, Engage).
 */
export function playedFromHand(state: GameState, owner: PlayerState, pokemon: InPlayPokemon) {
  const sides = state.playerOrder.map((id) => state.players[id]!);
  // A Pokémon LV.X put onto its Pokémon: only its own power reacts, never its previous level's again (levelling up isn't evolving).
  const effect = levelledUp(state.cards, pokemon) ? powerEffect(effectId(pokemon)) : pokemonPower(pokemon);
  // Dark Gaze: a Benched Pokémon's Poké-Power doesn't work as it's played either.
  if (effect?.onPlayFromHand && powerActive(pokemon, state.cards, sides) && !darkGazed(pokemon, state.cards, sides)) {
    addLog(state, `${powerOf(pokemon, state.cards)!.name}!`, owner.id);
    if (effect.ability) withThetaStop(state, owner.id, powerOf(pokemon, state.cards)!.name, () => effect.onPlayFromHand!(state, owner, pokemon));
    else effect.onPlayFromHand(state, owner, pokemon);
  }
  // Bursting Spores (any of the player's working ones; asked once): a Pokémon with the Spore attack played from the hand.
  const spores = [owner.active, ...owner.bench].find((q) => q && pokemonPower(q)?.burstingSpores && powerActive(q, state.cards, sides));
  const opp = sides.find((s) => s !== owner);
  if (spores && opp?.active && inPlayDef(state.cards, pokemon).attacks.some((a) => a.name === 'Spore')) {
    const choice: PendingChoice = { player: owner.id, source: 'Bursting Spores', kind: 'mayUse', power: 'burstingSpores', target: owner.active === spores ? 'active' : owner.bench.indexOf(spores) };
    withThetaStop(state, owner.id, 'Bursting Spores', () => (state.pendingChoice ? (state.queuedChoices ??= []).push(choice) : askChoice(state, choice)));
  }
}

/** The power keeping the Active Pokémon of `sides[0]` from retreating (the opponent's Guard), or null. `sides`: owner first. */
export function guardedBy(sides: Sides, cards: CardLibrary): string | null {
  const opposing = sides[1]?.active;
  return opposing && (pokemonPower(opposing)?.guard || (pokemonPower(opposing)?.badSleep && opposing.condition === 'asleep')) && powerActive(opposing, cards, sides) ? powerOf(opposing, cards)!.name : null;
}

/** A working power of this kind on any Pokémon in play, either player's. */
const anyWorking = (sides: Sides, cards: CardLibrary, has: (effect: PowerEffect) => boolean | undefined) =>
  allInPlay(sides).some((p) => {
    const effect = pokemonPower(p);
    return !!effect && !!has(effect) && powerActive(p, cards, sides);
  });

/** Prehistoric Memory is working: every Evolved Pokémon can use the attacks of the cards it evolved from (as with Recall). */
export const prehistoricMemory = (sides: Sides, cards: CardLibrary) => anyWorking(sides, cards, (e) => e.prehistoricMemory);

/**
 * Allergic Pollen is working: Pokémon Powers can't do anything with cards in discard piles. Pokémon Powers only; never attacks
 * or Trainer cards (the user's, 2026-11-14: "Allergic Pollen should not stop attacks", "Trainer cards shouldn't check Pollen").
 */
export const discardsLocked = (sides: Sides, cards: CardLibrary) => anyWorking(sides, cards, (e) => e.allergicPollen);

/**
 * Unown K's Keep: `owner`'s Pokémon with Unown in its name, while one of their Unown K works, can't have Energy cards
 * discarded by the opponent's attacks, Pokémon Powers or Trainer cards. `sides`: both players'. Energy Keeper (an Ability):
 * while one of `owner`'s works, the basic Energy cards on their Basic Pokémon can't be either; with `energy`, whether that card
 * is kept, without it whether every Energy card on the Pokémon is (some is, the others aren't: the card's own check does it).
 */
export const energyKept = (owner: Pick<PlayerState, 'active' | 'bench' | 'powersOffUntil'>, sides: Sides, cards: CardLibrary, pokemon: InPlayPokemon, energy?: CardInstance) => {
  if (inPlayDef(cards, pokemon).name.includes('Unown') && allInPlay([owner]).some((p) => pokemonPower(p)?.keep && powerActive(p, cards, sides))) return true;
  if (!isBasicInPlay(inPlayDef(cards, pokemon)) || !allInPlay([owner]).some((p) => pokemonPower(p)?.energyKeeper && powerActive(p, cards, sides))) return false;
  const kept = (e: CardInstance) => !e.provides && isBasicEnergy(lookupCard(cards, e.defId));
  const all = pokemon.energy.filter((e) => !e.provides);
  return energy ? kept(energy) : all.length > 0 && all.every(kept);
};

/**
 * Legendary Body (agreed: every Trainer card, either player's, but Stadiums): `side`'s Active Pokémon with it working (or
 * `pokemon`, if it's that Active Pokémon) and its Energy aren't affected by Trainer cards. The power's name, or null.
 */
export function trainerProof(side: Pick<PlayerState, 'active'>, sides: Sides, cards: CardLibrary, pokemon?: InPlayPokemon | null): string | null {
  const p = pokemon === undefined ? side.active : pokemon;
  if (!p || side.active !== p) return null;
  return pokemonPower(p)?.legendaryBody && powerActive(p, cards, sides) ? `${powerOf(p, cards)!.name}: ${inPlayDef(cards, p).name} isn't affected by Trainer cards` : null;
}

/**
 * Why `energy` from `owner`'s hand can't be attached to their Pokémon `pokemon` (Anti-Lightning: a basic Energy card of its
 * type), or null. `sides`: both players'.
 */
export function attachBlocked(cards: CardLibrary, sides: Sides, pokemon: InPlayPokemon, energy: CardInstance): string | null {
  const effect = pokemonPower(pokemon);
  const d = lookupCard(cards, energy.defId);
  // Cursed Glare: the opponent's Active Cacturne ex keeps Special Energy (but Darkness and Metal) off its owner's Active Pokémon.
  const owner = sides.find((s) => s.active === pokemon);
  const glare = owner && sides.find((s) => s !== owner && s.active && pokemonPower(s.active)?.cursedGlare && powerActive(s.active, cards, sides));
  if (glare && ((d.kind === 'energy' && d.basic === false) || !!holonEnergy(d)) && !['Darkness Energy', 'Metal Energy'].includes(d.name)) return `Cursed Glare: Special Energy cards can't be attached to your Active Pokémon`;
  // Cursed Glare (Plasma Blast's Froslass): the opponent's Active one keeps every Special Energy card off all its owner's Pokémon.
  const holding = sides.find((s) => s.active === pokemon || s.bench.includes(pokemon));
  // θ Stop: Cursed Glare (an Ability) doesn't keep Special Energy off it.
  const glareAll = holding && !thetaStop(cards, pokemon) && sides.some((s) => s !== holding && s.active && pokemonPower(s.active)?.cursedGlareAll && powerActive(s.active, cards, sides));
  if (glareAll && d.kind === 'energy' && d.basic === false) return "Cursed Glare: Special Energy cards can't be attached to your Pokémon";
  // Binding Aura (the other player's Hypno): nothing from the hand onto an Asleep Pokémon.
  const holder = sides.find((s) => s.active === pokemon || s.bench.includes(pokemon));
  if (pokemon.condition === 'asleep' && holder && bindingAura([holder, ...sides.filter((s) => s !== holder)], cards)) return "Binding Aura: Energy cards can't be attached to an Asleep Pokémon from your hand";
  if (!effect?.antiAttach || !powerActive(pokemon, cards, sides) || d.kind !== 'energy' || d.basic === false || d.energyType !== effect.antiAttach) return null;
  return `${inPlayDef(cards, pokemon).power!.name}: ${d.name} cards can't be attached to ${inPlayDef(cards, pokemon).name} from your hand`;
}

/**
 * How much the Poké-Bodies in play change what `pokemon` (`sides[0]`'s Active Pokémon) pays to retreat: its own
 * (Extreme Speed, Heavyweight, Lightweight, Conductive Body) and Gluey Slime anywhere in play (1 more, however many).
 */
export function retreatBodies(pokemon: InPlayPokemon, cards: CardLibrary, sides: Sides): number {
  const [owner] = sides;
  if (!owner) return 0;
  const own = powerActive(pokemon, cards, sides) ? (pokemonPower(pokemon)?.retreatChange?.(pokemon, cards, owner, sides[1]) ?? 0) : 0;
  // Family Bonds: free for the Pokémon it names while its owner has it working in play.
  const name = inPlayDef(cards, pokemon).name;
  const bonded = [owner.active, ...owner.bench].some((p) => !!p && !!pokemonPower(p)?.familyBonds?.some((n) => namesMatch(name, n)) && powerActive(p, cards, sides));
  // Dragon Lift: free for every Pokémon of its player's (not Pokémon-ex or Baby Pokémon).
  const d = inPlayDef(cards, pokemon);
  // Salamence-GX's: free for every Pokémon of its player's but Pokémon-GX and Pokémon-EX.
  const lifted = [owner.active, ...owner.bench].some((p) => {
    const lift = p && pokemonPower(p)?.freeRetreatAll;
    return !!lift && (lift === 'notGXorEX' ? !isPokemonGX(d) && !d.pokemonEX : !d.ex && !d.baby) && powerActive(p!, cards, sides);
  });
  // Extra Wing: free for its player's Stage 2 Pokémon-ex. Flotation: free for its player's Kyogre ex while the one with it has 1 Energy or less.
  const winged = !!d.ex && d.stage === 'stage2' && [owner.active, ...owner.bench].some((p) => !!p && !!pokemonPower(p)?.extraWing && powerActive(p, cards, sides));
  const floated = d.name === 'Kyogre ex' && [owner.active, ...owner.bench].some((p) => !!p && !!pokemonPower(p)?.flotation && energyPool(p, cards).length <= 1 && powerActive(p, cards, sides));
  if (winged || floated) return -99;
  // Hover Lift, Jynx δ's Stages of Evolution: 1 less for each of its player's working ones naming this Pokémon or one of its types.
  const less = [owner.active, ...owner.bench].reduce((n, p) => {
    const lift = p && pokemonPower(p)?.retreatLessFor;
    const fits = lift && ((lift.names ?? []).some((name) => namesMatch(d.name, name)) || (lift.types ?? []).some((t) => hasType(d, t)) || !!lift.fits?.(pokemon, cards));
    return n + (fits && powerActive(p!, cards, sides) ? (lift.amount ?? 1) : 0);
  }, 0);
  // Reactive Lift: free for its player's Water Pokémon (not Pokémon-ex) while the Wailord has a React Energy card attached.
  const reactive = !d.ex && hasType(d, 'water') && [owner.active, ...owner.bench].some((p) => !!p && !!pokemonPower(p)?.reactiveLift && hasReact(p, cards) && powerActive(p, cards, sides));
  // Upper Material: free for every Uxie, Mesprit and Azelf, both players', while either player's working Mesprit has their Uxie and Azelf in play.
  const lake = ['Uxie', 'Mesprit', 'Azelf'].some((n) => namesMatch(d.name, n)) && sides.some((side) => !!side && [side.active, ...side.bench].some((p) => !!p && !!pokemonPower(p)?.upperMaterial && powerActive(p, cards, sides)) && lakeTrio(cards, side, ['Uxie', 'Azelf']));
  if (lake) return -99;
  // Magnetize: free for its player's Active Pokémon with any Metal Energy attached.
  const magnetized = owner.active === pokemon && energyPool(pokemon, cards).some((e) => counts(e, 'metal')) && [owner.active, ...owner.bench].some((p) => !!p && !!pokemonPower(p)?.magnetize && powerActive(p, cards, sides));
  // Moonlight Veil: free for its player's Pokémon that evolve from Eevee.
  const moonlit = [owner.active, ...owner.bench].some((p) => !!p && !!pokemonPower(p)?.moonlightVeil && powerActive(p, cards, sides)) && evolvedFromName(cards, pokemon, 'Eevee');
  // Rainbow Float: free for its player's Pokémon of a type of a basic Energy card on a working Flygon.
  const floating = [owner.active, ...owner.bench].some((p) => !!p && !!pokemonPower(p)?.rainbowFloat && powerActive(p, cards, sides) && p.energy.some((e) => !e.provides && isBasicEnergy(lookupCard(cards, e.defId)) && hasType(d, (lookupCard(cards, e.defId) as { energyType: EnergyType }).energyType)));
  // Psychic Float: free for its player's Active Pokémon with a Psychic Energy attached.
  const psychicFloat = owner.active === pokemon && energyPool(pokemon, cards).some((e) => counts(e, 'psychic')) && [owner.active, ...owner.bench].some((p) => !!p && !!pokemonPower(p)?.psychicFloat && powerActive(p, cards, sides));
  // Dark Cloak: free for its player's Pokémon with Energy of its type attached.
  const cloaked = [owner.active, ...owner.bench].some((p) => {
    const type = p ? pokemonPower(p)?.freeRetreatWith : undefined;
    return !!type && energyPool(pokemon, cards).some((e) => counts(e, type)) && powerActive(p!, cards, sides);
  });
  if (bonded || lifted || reactive || magnetized || moonlit || floating || psychicFloat || cloaked) return -99;
  // Unown Q's QUICK: attached as a Pokémon Tool, 1 less.
  const quick = (pokemon.attached ?? []).some((a) => a.equip && lookupCard(cards, a.card.defId).name === 'Unown Q') ? 1 : 0;
  // Sticky: 1 more for each working Ariados in play, either player's, for any Pokémon but one with its name.
  const sticky = sides.reduce((n, side) => n + (side ? [side.active, ...side.bench].filter((p) => !!p && !!pokemonPower(p)?.sticky && !namesMatch(d.name, inPlayDef(cards, p).name) && powerActive(p, cards, sides)).length : 0), 0);
  // Sludge Festival: 1 more for each working Team Aqua's Muk in play, either player's, for any Pokémon without Team Aqua in its name.
  // θ Stop: only its own player's Sludge Festival (an Ability) adds to its Retreat Cost.
  const sludge = sides.reduce((n, side) => n + (side && (side === owner || !thetaStop(cards, pokemon)) ? [side.active, ...side.bench].filter((p) => !!p && !!pokemonPower(p)?.sludgeFestival && !d.name.includes(pokemonPower(p)!.sludgeFestival!) && powerActive(p, cards, sides)).length : 0), 0);
  // Jumbo Fin: 2 less for its player's Water Pokémon while a working Mantine has Mantyke under it.
  const jumbo = hasType(d, 'water') && [owner.active, ...owner.bench].some((p) => !!p && !!pokemonPower(p)?.jumboFin && powerActive(p, cards, sides) && evolvedFromName(cards, p, 'Mantyke')) ? 2 : 0;
  // Wobbuffet's Stages of Evolution: each of the opponent's makes their Active Pokémon cost 1 more.
  const opponent = sides[1];
  // θ Stop: an Ability's retreat tax doesn't reach it.
  // Dark Ambition (`retreatTaxBasic`): only on a Basic Pokémon.
  const tax = owner.active === pokemon && opponent ? [opponent.active, ...opponent.bench].reduce((n, p) => n + (p && powerActive(p, cards, sides) && !(pokemonPower(p)?.ability && thetaStop(cards, pokemon)) && !(pokemonPower(p)?.retreatTaxBasic && !isBasicInPlay(d)) ? (pokemonPower(p)?.retreatTax ?? 0) : 0), 0) : 0;
  return own + tax - less - quick + sticky + sludge - jumbo + (owner.active === pokemon && anyWorking(sides, cards, (e) => e.glueySlime) ? 1 : 0);
}

/** A basic Energy card of a type (Darkness Drive). */
const isBasicEnergyCard = (cards: CardLibrary, c: CardInstance, type: EnergyType) => {
  const d = lookupCard(cards, c.defId);
  return d.kind === 'energy' && d.basic !== false && d.energyType === type;
};

/** Spiral: the opponent's Active Pokémon (`sides[1]`'s) keeps `sides[0]`'s Confused Active Pokémon from retreating; its name, or null. */
export function spiraledBy(sides: Sides, cards: CardLibrary): string | null {
  const [owner, opponent] = sides;
  const opposing = opponent?.active;
  if (owner?.active?.condition !== 'confused' || !opposing || !pokemonPower(opposing)?.spiral || !powerActive(opposing, cards, sides)) return null;
  return powerOf(opposing, cards)!.name;
}

/** The opponent's (`sides[1]`'s) working Poison Barrier keeping `sides[0]`'s Poisoned Active Pokémon from retreating: its name, or null. */
export function poisonBarred(sides: Sides, cards: CardLibrary): string | null {
  const [owner, opponent] = sides;
  if (!owner?.active || !opponent) return null;
  // Swaying Strangle (an Ability; θ Stop keeps it off): any Special Condition.
  if (!owner.active.poison) {
    const strangle = !thetaStop(cards, owner.active) && strangledBy(owner.active, opponent, sides, cards);
    return strangle ? powerOf(strangle, cards)!.name : null;
  }
  // θ Stop: Poison Barrier (an Ability) doesn't keep it from retreating.
  if (thetaStop(cards, owner.active)) return null;
  const barrier = [opponent.active, ...opponent.bench].find((p) => p && pokemonPower(p)?.poisonBarrier && powerActive(p, cards, sides)) ?? strangledBy(owner.active, opponent, sides, cards);
  return barrier ? powerOf(barrier, cards)!.name : null;
}

/** Swaying Strangle: the opponent's working Pokémon with it, while `active` has a Special Condition. */
const strangledBy = (active: InPlayPokemon, opponent: Pick<PlayerState, 'active' | 'bench'>, sides: Sides, cards: CardLibrary) =>
  hasSpecialCondition(active) ? ([opponent.active, ...opponent.bench].find((p) => p && pokemonPower(p)?.swayingStrangle && powerActive(p, cards, sides)) ?? undefined) : undefined;

/** Enervating Pollen is working: a Pokémon with it anywhere in play. */
export const enervatingPollen = (sides: Sides, cards: CardLibrary) => anyWorking(sides, cards, (e) => e.enervatingPollen);

/**
 * Why no Evolution card can be played from the hand onto `target` (`sides[0]`'s Pokémon), or null: Primal Aura (an Active
 * Pokémon's, either player's: not onto a Benched Pokémon) and Primal Stare (the opponent's Active Pokémon's: not onto the
 * Active Pokémon).
 */
/** Time Aura: the opponent's Active Dialga with it working keeps `target`, `sides[0]`'s Active Pokémon, from evolving from the hand. */
export function timeAura(target: InPlayPokemon, sides: Sides, cards: CardLibrary): string | null {
  const [owner, ...others] = sides;
  if (!owner || owner.active !== target) return null;
  return others.some((s) => !!s.active && !!pokemonPower(s.active)?.timeAura && powerActive(s.active, cards, sides)) ? "Time Aura: you can't evolve your Active Pokémon from your hand" : null;
}

export function primalBlock(target: InPlayPokemon, sides: Sides, cards: CardLibrary): string | null {
  const [owner, ...others] = sides;
  if (!owner) return null;
  const working = (p: InPlayPokemon | null, key: 'primalAura' | 'primalStare') => !!p && !!pokemonPower(p)?.[key] && powerActive(p, cards, sides);
  if (owner.active !== target && sides.some((s) => working(s.active, 'primalAura'))) return "Primal Aura: Evolution cards can't be played onto Benched Pokémon";
  if (owner.active === target && others.some((s) => working(s.active, 'primalStare'))) return "Primal Stare: Evolution cards can't be played onto your Active Pokémon";
  return null;
}

/**
 * Lazy is stopping `pokemon`'s Poké-Power (or older Pokémon Power, agreed): the opponent's Active Pokémon has a working
 * Lazy. Poké-Bodies aren't stopped, so a Lazy is never asked about itself.
 */
export function lazied(pokemon: InPlayPokemon, cards: CardLibrary, sides: Sides): boolean {
  if (pokemonPower(pokemon)?.body) return false;
  const opponent = sides.find((s) => s.active !== pokemon && !s.bench.includes(pokemon));
  return !!opponent?.active && !!pokemonPower(opponent.active)?.lazy && powerActive(opponent.active, cards, sides);
}

/**
 * A Poké-Power (or an older Pokémon Power), as "Poké-Power" text means it: not a Poké-Body, and never an Ability (agreed
 * 2026-10-26: Abilities are a kind of their own, stopped and seen only by effects naming Abilities). A card with both a
 * Poké-Body and a Poké-Power (`usePoke`) is one when used.
 */
export const isPokePower = (effect: PowerEffect): boolean => !effect.ability && (!effect.body || !!effect.usePoke);

/**
 * Whether the Pokémon has a printed Poké-Power or Poké-Body (working or not, agreed), as older text asks ("a Pokémon
 * that has a Poké-Power or Poké-Body"): `kind` for one of the two alone. Never an Ability (the user's, 2026-11-14).
 */
export function hasPowerOrBody(cards: CardLibrary, pokemon: InPlayPokemon, kind?: 'power' | 'body'): boolean {
  const effect = pokemonPower(pokemon);
  if (!inPlayDef(cards, pokemon).power || effect?.ability) return false;
  return !kind || !!effect?.body === (kind === 'body');
}

/** Dark Gaze is stopping the Benched Pokémon `pokemon`'s Poké-Powers: a working Dark Gaze on either Active Pokémon. */
export function darkGazed(pokemon: InPlayPokemon, cards: CardLibrary, sides: Sides): boolean {
  // (Not a Poké-Body's, nor an Ability's.)
  if (sides.some((s) => s.active === pokemon) || pokemonPower(pokemon)?.body || pokemonPower(pokemon)?.ability) return false;
  return sides.some((s) => !!s.active && !!pokemonPower(s.active)?.darkGaze && powerActive(s.active, cards, sides));
}

/** Why no Evolution cards can be played (Prehistoric Power), or null. `fromHand`: played from the hand (Ancient Power stops only those). */
export function evolutionBlocked(sides: Sides, cards: CardLibrary, fromHand = false, target?: InPlayPokemon): string | null {
  // θ Stop: the other player's Ability (Ancient Power) doesn't keep `target` from evolving.
  const owner = target && sides.find((s) => s.active === target || s.bench.includes(target));
  const reaches = (p: InPlayPokemon) => !target || !thetaStop(cards, target) || !pokemonPower(p)?.ability || [owner?.active, ...(owner?.bench ?? [])].includes(p);
  const blocker = allInPlay(sides).find((p) => (pokemonPower(p)?.blocksEvolution || (fromHand && pokemonPower(p)?.noHandEvolution)) && powerActive(p, cards, sides) && reaches(p));
  return blocker ? `${powerOf(blocker, cards)!.name}: no Evolution cards can be played` : null;
}

/** How much less the Active Pokémon's retreat costs: 1 per working Retreat Aid on its owner's Bench (`sides`: owner first). */
export function retreatAid(pokemon: InPlayPokemon, cards: CardLibrary, sides: Sides): number {
  const [owner] = sides;
  if (!owner || owner.active !== pokemon) return 0;
  const old = owner.bench.filter((p) => p && pokemonPower(p)?.retreatAid && powerActive(p, cards, sides)).length;
  // EX FireRed & LeafGreen's Retreat Aid: 2 less each (agreed: they add up), not for a Pokémon-ex or Baby Pokémon.
  const d = inPlayDef(cards, pokemon);
  const more = owner.bench.reduce((n, p) => n + (p && powerActive(p, cards, sides) && (!(d.ex || d.baby) || pokemonPower(p)?.retreatAidAll) ? (pokemonPower(p)?.retreatAidCost ?? 0) : 0), 0);
  return old + more;
}

/** Whether a working power of `viewer`'s Pokémon shows them the opponent's hand (Clairvoyance). */
export const seesOpponentHand = (viewer: Pick<PlayerState, 'active' | 'bench'>, sides: Sides, cards: CardLibrary) =>
  allInPlay([viewer]).some((p) => pokemonPower(p)?.revealsHand && powerActive(p, cards, sides));

/**
 * Ditto's Transform: an active Ditto with no Special Condition (Poisoned and Burned included), with no Toxic Gas,
 * is a copy of the Defending Pokémon (not of a Trainer played as a Pokémon, or another Ditto).
 * Run after every change to the board, so `transformed` is always current.
 */
export function refreshTransforms(state: GameState) {
  const [a, b] = state.playerOrder.map((id) => state.players[id]!) as [PlayerState, PlayerState];
  const gas = toxicGas([a, b]);
  for (const [player, opponent] of [[a, b], [b, a]] as const) {
    for (const p of player.bench) if (p) delete p.transformed;
    const ditto = player.active;
    if (!ditto) continue;
    const defender = opponent.active;
    const copy = defender && lookupCard(state.cards, defender.card.defId);
    const works = powerEffect(ditto.card.defId)?.transform && !hasSpecialCondition(ditto) && !gas;
    if (works && copy?.kind === 'pokemon' && !copy.trainerText && !powerEffect(copy.id)?.transform) ditto.transformed = copy.id;
    else delete ditto.transformed;
  }
}

/** After `energy` from `owner`'s hand is attached to their Pokémon at `target`: its power reacts, if it works (Pure Body). */
export function energyFromHand(state: GameState, owner: PlayerState, target: Target, energy: CardInstance) {
  const pokemon = pokemonAt(owner, target);
  const sides = state.playerOrder.map((id) => state.players[id]!);
  // Dawn Stadium: to a Grass or Water Pokémon, a damage counter and every Special Condition off (any attachment from the hand:
  // the turn's, or a power's or Trainer's, Harvest Bounty).
  const dawnDef = pokemon && inPlayDef(state.cards, pokemon);
  if (pokemon && dawnDef && stadiumIs(state, 'Dawn Stadium') && (hasType(dawnDef, 'grass') || hasType(dawnDef, 'water'))) {
    if (pokemon.damage) pokemon.damage -= 10;
    clearSpecialConditions(pokemon);
    addLog(state, `Dawn Stadium: ${pokemonName(state, pokemon)} has a damage counter fewer and no Special Conditions.`, owner.id);
  }
  const onEnergy = pokemon && powerActive(pokemon, state.cards, sides) ? pokemonPower(pokemon) : undefined;
  if (onEnergy?.onEnergyFromHand) {
    const run = () => onEnergy.onEnergyFromHand!(state, owner, pokemon!, target, energy);
    if (onEnergy.ability) withThetaStop(state, owner.id, inPlayDef(state.cards, pokemon!).power?.name ?? 'An Ability', run);
    else run();
  }
  // Healing Scarf: 20 healed from its Pokémon.
  if (pokemon?.damage && toolNamed(state.cards, pokemon, 'Healing Scarf')) {
    const healed = Math.min(20, pokemon.damage);
    pokemon.damage -= healed;
    logTool(state, `Healing Scarf: ${pokemonName(state, pokemon)} healed ${healed} damage.`, owner.id, { uid: pokemon.card.uid, name: 'Healing Scarf', heal: healed });
  }
  // Energy Refresh: its player's working Active Leafeon takes 2 damage counters off the Pokémon the Energy card went to.
  const refresh = owner.active ? pokemonPower(owner.active)?.energyRefresh : undefined;
  if (pokemon?.damage && owner.active && refresh && powerActive(owner.active, state.cards, sides)) {
    const healed = Math.min(refresh === true ? 20 : refresh, pokemon.damage);
    pokemon.damage -= healed;
    if (refresh === true) addLog(state, `Energy Refresh removed ${healed / 10} damage counter${healed === 10 ? '' : 's'} from ${pokemonName(state, pokemon)}.`, owner.id);
    else addLog(state, `${inPlayDef(state.cards, owner.active).power?.name ?? 'Its Ability'} healed ${healed} damage from ${pokemonName(state, pokemon)}.`, owner.id);
  }
  // Pokémon Park: the first time each turn a player attaches an Energy card from the hand to a Benched Pokémon, 1 damage counter off it.
  if (pokemon && target !== 'active' && stadiumIs(state, 'Pokémon Park') && owner.parkTurn !== state.turn) {
    owner.parkTurn = state.turn;
    if (pokemon.damage >= 10) {
      pokemon.damage -= 10;
      addLog(state, `Pokémon Park removed a damage counter from ${inPlayDef(state.cards, pokemon).name}.`, owner.id);
    }
  }
  // Island Cave: an Energy card attached from the hand to a Water, Fighting or Metal Pokémon removes its Special Conditions.
  const stadium = activeStadiumName(state);
  const caved = pokemon && ['water', 'fighting', 'metal'].some((t) => hasType(inPlayDef(state.cards, pokemon), t as EnergyType));
  if (pokemon && stadium === 'Island Cave' && caved && hasSpecialCondition(pokemon)) {
    clearSpecialConditions(pokemon);
    addLog(state, `Island Cave: ${inPlayDef(state.cards, pokemon).name} is no longer affected by Special Conditions.`, owner.id);
  }
  // A Stadium reacting to it (Frozen City).
  const reacting = activeStadium(state);
  if (pokemon && reacting) trainerEffect(reacting.card.defId)?.onEnergyFromHand?.(state, owner, pokemon);
  // Boo-Hoo: an Energy card attached from the hand to it on the turn it names makes it Asleep.
  if (pokemon && pokemon.effects?.booHoo === state.turn && pokemon.condition !== 'asleep') {
    addLog(state, `Boo-Hoo: ${pokemonName(state, pokemon)} had an Energy card attached.`, owner.id);
    afflictBetweenTurns(state, owner.id, pokemon, 'asleep');
  }
  // Lazy Howl: an Energy card attached from the hand to the Defending Pokémon (still Active) on the turn it names ends the turn.
  if (pokemon && pokemon.effects?.lazyHowl === state.turn && owner.active === pokemon) {
    addLog(state, `Lazy Howl: an Energy card was attached to ${pokemonName(state, pokemon)}; the turn ends.`, owner.id);
    state.endTurnNow = true;
  }
  // Conductivity: 10 damage to it, from the opponent's working Dark Ampharos.
  if (pokemon) conductivity(state, sides.find((s) => s !== owner)!, sides, pokemon);
  if (pokemon) conductivityEx(state, sides.find((s) => s !== owner)!, sides, pokemon);
}

/**
 * Chain Reaction, after a Pokémon evolves: asks the owner of the first Eevee in `queue` that can use it
 * (working power, an Eevee evolution in their deck, allowed to evolve now) whether to; the rest wait in
 * the choice. With no `queue`, every such Eevee in play is asked, the current player's first.
 */
export function offerChainReaction(state: GameState, queue?: { player: PlayerId; uid: string }[], afterAttack?: boolean) {
  const sides = state.playerOrder.map((id) => state.players[id]!);
  if (!queue) {
    const order = [state.currentPlayer, ...state.playerOrder.filter((id) => id !== state.currentPlayer)];
    queue = order.flatMap((player) => allInPlay([state.players[player]!]).filter((p) => pokemonPower(p)?.chainReaction).map((p) => ({ player, uid: p.card.uid })));
  }
  for (const [i, { player, uid }] of queue.entries()) {
    const owner = state.players[player]!;
    const target = ownTargets(owner).find((t) => pokemonAt(owner, t)!.card.uid === uid);
    const eevee = target === undefined ? null : pokemonAt(owner, target)!;
    if (!eevee || !pokemonPower(eevee)?.chainReaction || !powerActive(eevee, state.cards, sides)) continue;
    // It counts as evolving Eevee, so the usual rules apply: not on the first turns, not the turn Eevee was played.
    if (state.turn <= 2 || eevee.playedTurn === state.turn || evolutionBlocked(sides, state.cards)) continue;
    if (!owner.deck.some((c) => evolvesFromEevee(state.cards, c))) continue;
    // `afterAttack`: the evolution was an attack's (Rapid Evolution), so the turn ends once every Eevee has answered.
    state.pendingChoice = { player, source: powerOf(eevee, state.cards)!.name, kind: 'chainReaction', target: target!, next: queue.slice(i + 1), ...(afterAttack && { afterAttack }) };
    return;
  }
}

/** Why the Pokémon's power can't be used now, or null if it can (given the right choices). View-safe. */
export function powerError(s: PowerSituation): string | null {
  const source = pokemonAt(s.me, s.source);
  if (!source) return 'No Pokémon there';
  const def = inPlayDef(s.cards, source);
  const effect = pokemonPower(source);
  const power = usedPower(source, s.cards);
  if (!power || !effect?.use) return `${def.name} has no power to use`;
  // An Ability: used whatever its Pokémon's Special Conditions, and none of the older powers' stoppers apply (agreed).
  if (effect.ability && garbotoxinStops(source, [s.me, s.opp], s.cards)) return `${source.effects?.noAbilities !== undefined ? 'Gastro Acid' : source.silentLab ? (s.stadium ? lookupCard(s.cards, s.stadium.defId).name : 'Silent Lab') : hexManiac([s.me, s.opp]) ? 'Hex Maniac' : stitched(source, [s.me, s.opp]) ? 'Shadow Stitching' : garbotoxinWorks(source, [s.me, s.opp]) ? 'Garbotoxin' : alchemized(source, [s.me, s.opp], s.cards) ? 'Power of Alchemy' : solShaded(source, [s.me, s.opp], s.cards) ? 'Sol Shade' : lazyStopped(source, [s.me, s.opp], s.cards) ? 'Lazy' : 'Bide Barricade'}: ${def.name} has no Abilities`;
  if (effect.ability) return effect.blocked?.(s) ??(effect.oncePerTurn && source.powerUsedTurn === s.turn ? `${def.name} has already used ${power.name} this turn` : null);
  // Powers that are used all stop working while their Pokémon has a Special Condition (Poisoned and Burned too, agreed),
  // unless they say otherwise (Unown B and Y).
  if (hasSpecialCondition(source) && (!effect.ignoresConditions || effect.usePoke)) return `${def.name} is ${specialConditionLabel(source)} and can't use ${power.name}`;
  if (goopGas([s.me, s.opp])) return `Goop Gas Attack: Pokémon Powers don't work until the end of the turn after it was played`;
  if (toxicGas([s.me, s.opp])) return `Toxic Gas: ${power.name} can't be used`;
  if (source.powerOffUntil !== undefined) return `${power.name} doesn't work until the end of your turn (Stare)`;
  if (source.effects?.noPokePowers !== undefined && (!effect.body || effect.usePoke)) return `Dark Impact: ${def.name} can't use Poké-Powers this turn`;
  if (darkGazed(source, s.cards, [s.me, s.opp])) return "Dark Gaze: Benched Pokémon can't use Poké-Powers";
  if (lazied(source, s.cards, [s.me, s.opp])) return "Lazy: your Pokémon can't use Poké-Powers";
  const aura = auraStops(source, s.cards, [s.me, s.opp]);
  if (aura) return `${aura}: ${def.name} can't use Poké-Powers`;
  // Space Center, Battle Frontier.
  if (source.stadiumMuted === 'all' || (source.stadiumMuted === 'powers' && (!effect.body || effect.usePoke))) return `${def.name} can't use Poké-Powers now`;
  if (source.imprisoned) return `Imprison: ${def.name} can't use Poké-Powers`;
  if (source.effects?.sealed !== undefined) return `Seal Off: ${def.name} can't use Poké-Powers this turn`;
  // Shield Beam: none of the player's Pokémon can use Poké-Powers during their turn after it.
  if ((s.me.powerTurns?.['Shield Beam'] ?? -1) >= s.turn && (!effect.body || effect.usePoke)) return "Shield Beam: you can't use Poké-Powers this turn";
  if ((s.me.powerTurns?.['Psychic Lock'] ?? -1) >= s.turn && (!effect.body || effect.usePoke)) return "Psychic Lock: you can't use Poké-Powers this turn";
  // Mt. Moon: no Poké-Powers (or older Pokémon Powers) for a Pokémon with less than 70 HP.
  if (s.stadium && lookupCard(s.cards, s.stadium.defId).name === 'Mt. Moon' && !effect.body && def.hp < 70) return `Mt. Moon: ${def.name} can't use Poké-Powers`;
  const blocked = effect.blocked?.(s);
  if (blocked) return blocked;
  return effect.oncePerTurn && source.powerUsedTurn === s.turn ? `${def.name} has already used ${power.name} this turn` : null;
}

function choiceSpecs(s: PowerSituation, c: PowerChoices): PowerChoiceSpec[] {
  const source = pokemonAt(s.me, s.source)!;
  return pokemonPower(source)?.choices?.(s, c) ?? [];
}

/** The answer when there's nothing to decide; undefined if the player must choose. */
function autoAnswer(spec: PowerChoiceSpec, cards: CardLibrary): PowerChoices[keyof PowerChoices] | undefined {
  switch (spec.kind) {
    case 'handCard':
    case 'attachedEnergy':
    case 'discardCard':
      // The same-card rule: identical cards (e.g. two Water Energy) make no difference.
      return sameCards(cards, spec.options) ? spec.options[0]!.uid : undefined;
    case 'type':
      return undefined;
    default:
      return spec.options.length === 1 ? spec.options[0] : undefined;
  }
}

function validAnswer(spec: PowerChoiceSpec, value: unknown): boolean {
  if (spec.kind === 'handCard' || spec.kind === 'attachedEnergy' || spec.kind === 'discardCard') return spec.options.some((e) => e.uid === value);
  return (spec.options as unknown[]).includes(value);
}

/** Fills in answers that need no decision and checks the given ones (see resolveChoices for attacks). */
export function resolvePowerChoices(
  s: PowerSituation,
  given: PowerChoices,
): { choices: PowerChoices } | { error: string; need?: PowerChoiceSpec } {
  const c: PowerChoices = { ...given };
  for (let guard = 0; guard < 10; guard++) {
    const specs = choiceSpecs(s, c);
    for (const spec of specs) {
      const value = c[spec.field];
      if (value !== undefined && !validAnswer(spec, value)) return { error: `Invalid choice: ${spec.prompt.toLowerCase()}` };
    }
    const open = specs.find((spec) => c[spec.field] === undefined);
    if (!open) return { choices: c };
    if (open.options.length === 0) return { error: `${open.prompt}: nothing to choose` };
    const auto = autoAnswer(open, s.cards);
    if (auto === undefined) return { error: open.prompt, need: open };
    (c as Record<string, unknown>)[open.field] = auto;
  }
  return { error: 'Too many choices' };
}

/**
 * Whether the power puts this card from the hand into play (Rain Dance). The UI uses it to play a
 * dropped hand card through a power; powers that don't take a hand card (Energy Burn), or don't put it onto
 * a Pokémon (Matter Exchange), never match.
 */
export function powerTakesHandCard(s: PowerSituation, cardUid: string): boolean {
  if (!choiceSpecs(s, {}).some((spec) => spec.kind === 'handCard' && spec.options.some((c) => c.uid === cardUid))) return false;
  return choiceSpecs(s, { cardUid }).some((spec) => spec.field === 'to');
}

/** The next question the player has to answer for this power, or null when it's ready to use. */
export function nextPowerChoice(s: PowerSituation, given: PowerChoices): PowerChoiceSpec | null {
  const result = resolvePowerChoices(s, given);
  return 'need' in result ? (result.need ?? null) : null;
}

/** PowerSituation.counts from the players' state. */
export const situationCounts = (me: Pick<PlayerState, 'deck' | 'prizes' | 'faceUpPrizes'>, opp: Pick<PlayerState, 'deck' | 'hand' | 'prizes'>): PowerSituation['counts'] => ({
  deck: me.deck.length,
  prizes: me.prizes.length,
  faceUpPrizes: me.prizes.filter((c) => me.faceUpPrizes?.includes(c.uid)).length,
  oppDeck: opp.deck.length,
  oppHand: opp.hand.length,
  oppPrizes: opp.prizes.length,
});

/** Uses the power of the Pokémon at `source`. Mutates `state`; returns an error instead if not allowed. */
/** The player's working Pokémon with Power Cancel not yet used this turn (Alakazam), if any. */
export const powerCanceller = (state: GameState, player: PlayerState, other: PlayerState) =>
  [player.active, ...player.bench].find((p) => !!p && !!pokemonPower(p)?.powerCancel && p.powerUsedTurn !== state.turn && powerActive(p, state.cards, [player, other])) ?? null;

/**
 * Green Aroma: `owner`'s working Venusaur keeps their Grass Pokémon `pokemon` free of Special Conditions. Sweet Veil: their working
 * Slurpuff, their Pokémon with Energy of its type attached. Frozen Charm: the same, from Paralysis only, so only when
 * `affliction` (the Special Condition being given) is Paralyzed. The power's name, or null.
 */
export const greenAroma = (owner: Pick<PlayerState, 'active' | 'bench'>, pokemon: InPlayPokemon, cards: CardLibrary, sides: Sides, affliction?: string): string | null => {
  const keeper = [owner.active, ...owner.bench].find((p) => {
    const effect = p && pokemonPower(p);
    if (!p || !effect || !(effect.greenAroma || effect.sweetVeil || (effect.frozenCharm && affliction === 'paralyzed'))) return false;
    const kept = effect.greenAroma ? hasType(inPlayDef(cards, pokemon), 'grass') : energyPool(pokemon, cards).some((e) => counts(e, (effect.sweetVeil ?? effect.frozenCharm)!));
    return kept && powerActive(p, cards, sides);
  });
  return keeper ? (powerOf(keeper, cards)?.name ?? 'Green Aroma') : null;
};

/**
 * Sticky Hold: `side`'s Pokémon now on the Bench in `slot`, switched or retreated there, may move its Energy cards to the new
 * Active Pokémon, asked once whatever is under way is done.
 */
export function stickyHold(state: GameState, side: PlayerState, slot: number) {
  const p = side.bench[slot];
  const sides = state.playerOrder.map((id) => state.players[id]!);
  if (!p || !side.active || !p.energy.some((e) => !e.provides) || !pokemonPower(p)?.stickyHold || !powerActive(p, state.cards, sides)) return;
  const choice: PendingChoice = { player: side.id, source: 'Sticky Hold', kind: 'shiftEnergy', from: slot, to: 'active', any: true };
  if (state.pendingChoice) (state.queuedChoices ??= []).push(choice);
  else state.pendingChoice = choice;
}

/** The questions about cards in a discard pile, whatever they show first (the rest are known by their view: pickFromDiscard). */
const DISCARD_PILE_KINDS: readonly PendingChoice['kind'][] = ['discardToHand', 'attachFromDiscard', 'discardToBench', 'discardToDeck', 'darknessRestore'];

/**
 * Asks `choice`: what every `pend` (an attack's, a power's, a Trainer's) does. A Sticky Hold question a switch just left
 * (stickyHold) is asked after it, never overwritten: an effect that switches and then asks goes through this, never
 * `state.pendingChoice = …`.
 * `pollen`: the question is a Pokémon Power's, so Allergic Pollen stops one about cards in a discard pile here, said in the log
 * and not asked: the one place the lock is enforced for questions, whatever the power checked itself. Never an attack's (the
 * user's, 2026-11-14: "Allergic Pollen should not stop attacks"), a Trainer card's, nor an Ability's (an Ability's question
 * about a discard pile is not stopped by Allergic Pollen: the user's, 2026-11-14, so the powers' `pend` passes
 * `!effect.ability`). A power that takes cards from a discard pile with no question still checks `discardsLocked`.
 */
export function askChoice(state: GameState, choice: PendingChoice, pollen = false) {
  if (pollen && discardsLocked(state.playerOrder.map((id) => state.players[id]!), state.cards) && (DISCARD_PILE_KINDS.includes(choice.kind) || pendingChoiceView(state, choice).kind === 'pickFromDiscard')) {
    return addLog(state, `Allergic Pollen: cards in discard piles are not affected (${choice.source}).`, choice.player);
  }
  // Moving Energy any way (Leaf Tornado, Psyjamming) with none that can move isn't asked (the user's, 2026-12-09).
  const first = choice.kind === 'energyAnyWay' && !choice.picked ? pendingChoiceView(state, choice) : null;
  if (first?.kind === 'pickAttached' && !first.options.length) return addLog(state, `${choice.source}: no Energy to move.`, choice.player);
  const held = state.pendingChoice?.source === 'Sticky Hold' ? state.pendingChoice : null;
  state.pendingChoice = choice;
  if (held) (state.queuedChoices ??= []).push(held);
}

/** The player holds Power Spray and has 3 or more Pokémon SP in play, so may play it during the opponent's turn. */
const powerSprayer = (state: GameState, player: PlayerState) =>
  !trainersLocked(player, state.turn) && player.hand.some((c) => trainerEffect(c.defId)?.powerSpray) && [player.active, ...player.bench].filter((p) => p && isPokemonSP(inPlayDef(state.cards, p).name)).length >= 3;

/**
 * Power Cancel (the opponent may stop a Poké-Power, not a Poké-Body, with 2 cards from their hand), else Power Spray (with 3
 * or more Pokémon SP in play, played from the hand): asked of `opp` before `me`'s Poké-Power at `source` does anything, unless
 * already answered (`powerCancelPassed`). `resume`: how the power goes on if it isn't stopped (usePower's `choices`, or the
 * "use it?" question answered yes: `mayUse`, the user's, 2026-11-14). True when asked. The caller checks isPokePower.
 */
export function askPowerCancel(state: GameState, me: PlayerState, opp: PlayerState, source: Target, resume: Pick<Extract<PendingChoice, { kind: 'powerCancel' }>, 'choices' | 'mayUse'>): boolean {
  if (state.powerCancelPassed) return false;
  if (opp.hand.length >= 2 && powerCanceller(state, opp, me)) state.pendingChoice = { player: opp.id, source: 'Power Cancel', kind: 'powerCancel', target: source, picked: [], ...resume };
  else if (powerSprayer(state, opp)) state.pendingChoice = { player: opp.id, source: 'Power Spray', kind: 'powerCancel', target: source, picked: [], spray: true, ...resume };
  else return false;
  return true;
}

export function usePower(state: GameState, me: PlayerState, opp: PlayerState, sourceTarget: Target, given: PowerChoices): string | null {
  const situation: PowerSituation = { me, opp, counts: situationCounts(me, opp), source: sourceTarget, cards: state.cards, turn: state.turn, stadium: activeStadium(state)?.card ?? null, stadiumCard: stadiumInPlay(state)?.card ?? null };
  const error = powerError(situation);
  if (error) return error;
  const resolved = resolvePowerChoices(situation, given);
  if ('error' in resolved) return resolved.error;
  const source = pokemonAt(me, sourceTarget)!;
  const def = inPlayDef(state.cards, source);
  const effect = pokemonPower(source)!;
  if (isPokePower(effect) && askPowerCancel(state, me, opp, sourceTarget, { choices: resolved.choices })) return null;
  const powerName = effect.powerName ?? usedPower(source, state.cards)!.name;
  addLog(state, `${def.name} used ${powerName}.`, me.id);
  if (effect.oncePerTurn) source.powerUsedTurn = state.turn;
  // Dark Eyes (the opponent's Shiftry ex): after a Poké-Power is used, 2 damage counters on the Pokémon that used it.
  const darkEyes = isPokePower(effect) && [opp.active, ...opp.bench].some((p) => p && pokemonPower(p)?.darkEyes && powerActive(p, state.cards, [opp, me]));
  const uid = source.card.uid;
  const use = () => effect.use!({
    state,
    me,
    opp,
    source,
    sourceTarget,
    choices: resolved.choices,
    log: (text) => addLog(state, text, me.id),
    flip: () => flipCoin(state, powerName, me.id),
    pend: (choice) => {
      askChoice(state, { ...choice, player: me.id } as PendingChoice, !effect.ability);
    },
  });
  if (effect.ability) withThetaStop(state, me.id, powerName, use);
  else use();
  // Darkness Drive: the opponent's working Tyranitar takes a basic Darkness Energy card from their discard pile.
  if (isPokePower(effect)) {
    for (const p of [opp.active, ...opp.bench]) {
      const card = p && pokemonPower(p)?.darknessDrive && powerActive(p, state.cards, [opp, me]) && !discardsLocked([me, opp], state.cards) ? opp.discard.find((c) => isBasicEnergyCard(state.cards, c, 'darkness')) : undefined;
      if (!p || !card) continue;
      opp.discard = opp.discard.filter((c) => c !== card);
      p.energy.push(card);
      addLog(state, `Darkness Drive: attached a Darkness Energy card to ${pokemonName(state, p)}.`, opp.id);
    }
  }
  // Dark Eyes: once the power has done its part (the Pokémon may have moved, or left play).
  if (darkEyes) {
    const used = [me.active, ...me.bench].find((p) => p?.card.uid === uid);
    if (used) {
      used.damage += 20;
      addLog(state, `Dark Eyes put 2 damage counters on ${pokemonName(state, used)}.`, opp.id);
    }
  }
  return null;
}

/** The `powerTurns` key of an Ability used from the hand or discard pile: once a turn for each card. */
const cardPowerKey = (name: string, card: CardInstance) => `${name}:${card.uid}`;

/**
 * Why the card's Ability can't be used from where it is (the hand or the discard pile), or null if it can. View-safe. Garbotoxin
 * stops these too (its text names the hand and discard pile), and Allergic Pollen those used from the discard pile.
 */
export function cardPowerError(s: CardPowerSituation): string | null {
  const def = lookupCard(s.cards, s.card.defId);
  const effect = powerEffect(s.card.defId);
  if (def.kind !== 'pokemon' || !def.power || !effect?.fromZone || !effect.useFrom) return `${def.name} has no Ability to use from there`;
  const zone = effect.fromZone === 'hand' ? s.me.hand : s.me.discard;
  if (!zone.some((c) => c.uid === s.card.uid)) return `${def.name} must be in your ${effect.fromZone === 'hand' ? 'hand' : 'discard pile'}`;
  const sides: Sides = [s.me, s.opp];
  const stopped = abilityOutOfPlayStopped(s, def);
  if (stopped) return stopped;
  if (effect.fromZone === 'discard' && discardsLocked(sides, s.cards)) return `Allergic Pollen: ${def.power.name} can't be used`;
  if ((s.me.powerTurns?.[cardPowerKey(def.power.name, s.card)] ?? -1) >= s.turn) return `${def.name} has already used ${def.power.name} this turn`;
  return effect.blockedFrom?.(s) ?? null;
}

/** Why a Pokémon card's Ability doesn't work in a hand or discard pile now (Garbotoxin, Hex Maniac, Silent Lab…), or null. */
function abilityOutOfPlayStopped(s: Pick<CardPowerSituation, 'me' | 'opp' | 'cards' | 'stadium'>, def: PokemonCardDef): string | null {
  const sides: Sides = [s.me, s.opp];
  if (allInPlay(sides).some((p) => !!pokemonPower(p)?.garbotoxin && (p.attached ?? []).some((a) => a.tool))) return `Garbotoxin: ${def.name} has no Abilities`;
  if (hexManiac(sides)) return `Hex Maniac: ${def.name} has no Abilities`;
  if (s.me.stitchedUntil !== undefined) return `Shadow Stitching: ${def.name} has no Abilities`;
  if (!hasType(def, 'psychic') && bideBarricaded(sides)) return `Bide Barricade: ${def.name} has no Abilities`;
  if (isBasicPokemon(def) && allInPlay(sides).some((p) => !!pokemonPower(p)?.powerOfAlchemy && powerActive(p, s.cards, sides))) return `Power of Alchemy: ${def.name} has no Abilities`;
  if (frozenGaze(null, def, sides, s.cards, s.me)) return `Freezing Gaze: ${def.name} has no Abilities`;
  // Silent Lab: a Basic Pokémon card (as printed) has no Abilities in a hand or discard pile either.
  if (s.stadium && lookupCard(s.cards, s.stadium.defId).name === 'Silent Lab' && isBasicPokemon(def)) return `Silent Lab: ${def.name} has no Abilities`;
  return null;
}

/** Whether the Ability of `me`'s Pokémon card out of play (just discarded: Surrender Now) is stopped. */
export function cardAbilityStopped(state: GameState, me: PlayerState, opp: PlayerState, card: CardInstance): boolean {
  const def = lookupCard(state.cards, card.defId);
  return def.kind !== 'pokemon' || !!abilityOutOfPlayStopped({ me, opp, cards: state.cards, stadium: activeStadium(state)?.card ?? null }, def);
}

/** Uses the Ability of a card in the player's hand or discard pile (USE_CARD_POWER); an error, or null. */
export function useCardPower(state: GameState, me: PlayerState, opp: PlayerState, cardUid: string): string | null {
  const card = [...me.hand, ...me.discard].find((c) => c.uid === cardUid);
  if (!card) return 'Choose a card in your hand or discard pile';
  const error = cardPowerError({ me, opp, card, cards: state.cards, turn: state.turn, stadium: activeStadium(state)?.card ?? null });
  if (error) return error;
  const def = lookupCard(state.cards, card.defId) as PokemonCardDef;
  const effect = powerEffect(card.defId)!;
  (me.powerTurns ??= {})[cardPowerKey(def.power!.name, card)] = state.turn;
  addLog(state, `${effect.fromZone === 'hand' ? 'Revealed' : 'From the discard pile,'} ${def.name}: used ${def.power!.name}.`, me.id);
  const use = () => effect.useFrom!({
    state,
    me,
    opp,
    card,
    log: (text) => addLog(state, text, me.id),
    flip: () => flipCoin(state, def.power!.name, me.id),
    pend: (choice) => {
      askChoice(state, { ...choice, player: me.id } as PendingChoice, !effect.ability);
    },
  });
  if (effect.ability) withThetaStop(state, me.id, def.power!.name, use);
  else use();
  return null;
}
