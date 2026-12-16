// Trainer cards: legality, the questions a Trainer asks, and the context Trainer effects run with.
// Card-specific behaviour lives in effects/ (TRAINERS). Searches of hidden cards (the deck) can't
// be answered from a player's view, so those Trainers leave a PendingChoice that only the player
// sees the options of, answered with RESOLVE_CHOICE.
import { applyWeaknessResistance, damageChosenActive, damageChosenBenched, performCopiedAttack, recallsAttacks, usableAttacks, type AttackChoices } from './attacks.js';
import { conditionProof, evolvesFromName, hasType, isBasicEnergy, isBasicPokemon, isGXAttack, isLegend, isPokemonCard, isPrismStar, isTrainerCard, isUltraBeast, lookupCard, namesMatch, typeName, type Attack, type CardLibrary, type CardDef, type EnergyType, type PokemonCardDef } from './cards.js';
import { powerEffect, trainerEffect } from './effects/index.js';
import { withTrainerGuard } from './effects/sm8-trainers.js';
import { activeLocked, afflictBetweenTurns, energyProvided, xyFirstTurn, conditionLabel, discardTheirEnergy, isEnergyCardOf, isSpecialEnergy, retireStadium, discardTool, evolvesOnto, newInPlay, opponentOf, PRIZE_COUNT, toolOf, heldTool, heldTools, toolsOf, type CardInstance, type GameState, type InPlayPokemon, type PlayerId, type PlayerState, type Target } from './engine.js';
import { nextRandom, shuffle } from './rng.js';
import { askChoice, benchCountersGuarded, cardAbilityStopped, scoopUpBlocked, conditionFree, stickyHold, discardsLocked, itemVeiled, offerChainReaction, powerActive, primalLocked, supportersVeiled, trainerProof, trainersBlocked, trainersDusted, pokemonPower, askPowerCancel, isPokePower, energyKept, type PowerChoices } from './powers.js';
import { toDiscard, addLog, baseUid, benchRoom, hasSpecialCondition, markNotByAttack, toolLimit, toolRoom, omegaBarrier, clearOnLeavingActive, seaKeeps, clearSpecialConditions, countersMoved, devolvable, effectId, energyProtected, evolvedHook, flipCoin, inPlayDef, isDelta, isDeltaCard, isPlasmaPokemon, legendPair, openBenchSlot, pokemonName, removeTopCard, removeTopEvolution, sameCards, shapeshiftCard, isEvolved, cardsOf, cleanCard, thetaStop, activeStadium, activeStadiumName, stadiumIs, stadiumInPlay, stadiumsMuted, stadiumInPlayName } from './status.js';

/** Answers to a Trainer's questions. Each question names the field it fills. */
export interface TrainerChoices {
  /** Other cards from your hand (to discard, shuffle away or trade). */
  handUids?: string[];
  /** Cards from a discard pile (yours, or the opponent's for Pokémon Flute). */
  discardUids?: string[];
  /** One of your Pokémon. */
  target?: Target;
  /** Another of your Pokémon (Sabrina: the one the Energy goes to). */
  target2?: Target;
  /** One of the opponent's Pokémon. */
  oppTarget?: Target;
  /** Energy attached to `target`. */
  energyUids?: string[];
  /** Energy attached to `oppTarget`. */
  oppEnergyUids?: string[];
  /** Stage of Evolution (Devolution Spray: discard that stage and higher). */
  stage?: 'stage1' | 'stage2';
  /** One of a list of labelled options (Card-Flip Game: which of the opponent's Prize cards). */
  pick?: number;
  /** Another labelled choice (Card-Flip Game: Energy, Trainer or Pokémon). */
  guess?: number;
}

/** A question a Trainer asks before it's played. */
export type TrainerChoiceSpec = { prompt: string } & (
  | { kind: 'cards'; field: 'handUids' | 'discardUids' | 'energyUids' | 'oppEnergyUids'; min: number; max: number; options: CardInstance[] }
  | { kind: 'pokemon'; field: 'target' | 'target2' | 'oppTarget'; side: 'own' | 'opp'; options: Target[] }
  | { kind: 'stage'; field: 'stage'; options: ('stage1' | 'stage2')[] }
  /** One of the labelled options, answered with its number (`options`, with `labels` beside them). */
  | { kind: 'pick'; field: 'pick' | 'guess'; options: number[]; labels: string[] }
);

type Side = Pick<PlayerState, 'active' | 'bench' | 'discard'>;

/** What a Trainer can see before it's played. View-safe: the UI builds it from a PlayerView. */
export interface TrainerSituation {
  /** The Trainer card being played. */
  card: CardInstance;
  me: Side & Pick<PlayerState, 'hand' | 'noTrainersUntil' | 'supporterTurn' | 'noSupportersUntil' | 'noItemsUntil' | 'noItemCardsUntil' | 'secondSupporterTurn' | 'knockedOutTurn' | 'noToolsStadiumsUntil' | 'noStadiumsUntil' | 'attackEffects'> & Partial<Pick<PlayerState, 'noHandCardsUntil' | 'knockedOutTypes' | 'surgeTurn' | 'supportersPlayed'>>;
  opp: Side & Pick<PlayerState, 'attackEffects'> & Partial<Pick<PlayerState, 'lastTurnPlayed'>>;
  deckCount: number;
  cards: CardLibrary;
  turn: number;
  /** The Stadium card in play whose effect works, if any (activeStadium: none while Wicked Wind works). */
  stadium: CardInstance | null;
  /** The Stadium card in play, whether its effect works or not (stadiumInPlay), for handling it as a card. Missing = none. */
  stadiumCard?: CardInstance | null;
  /** Which of the opponent's Prize cards are face down, by index (Card-Flip Game). */
  oppFaceDownPrizes: number[];
  /** How many Prize cards each player has left (Pow! Hand Extension). Missing = not known. */
  prizes?: { me: number; opp: number };
  /** The game plays by the XY era's first-turn rule (BattleRule `xyFirstTurn`): the first player may play a Supporter on turn 1. */
  xyFirstTurn?: boolean;
}

/** Which of the player's Prize cards are face down, by index, from the state or a view (Card-Flip Game). */
export const faceDownPrizes = (count: number, faceUp?: (CardInstance | null)[] | ((i: number) => boolean)) =>
  Array.from({ length: count }, (_, i) => i).filter((i) => !(typeof faceUp === 'function' ? faceUp(i) : faceUp?.[i]));

/** An Energy card Growth may attach from the hand: a basic `type` one, or any Energy card without a type (Sunkern's Growth). */
const attachableFromHand = (cards: CardLibrary, c: CardInstance, type?: EnergyType, basic?: boolean, types?: EnergyType[]) => {
  const d = lookupCard(cards, c.defId);
  // Dark Provide: a Grass or Darkness Energy card, basic or Special.
  if (types) return d.kind === 'energy' && !d.anyType && types.includes(d.energyType);
  return type ? isBasicEnergyOf(cards, c, type) : basic ? isBasicEnergy(d) : d.kind === 'energy';
};

/** A search the player must finish after playing a Trainer or using an attack. Only they see its options. */
export type PendingChoice = {
  player: PlayerId;
  /** Trainer or attack that started it. */
  source: string;
  /** Started by an attack: the turn ends once it's finished. */
  afterAttack?: boolean;
  /** Asked between turns (Team Aqua Belt): the next turn starts once it's finished. */
  betweenTurns?: boolean;
  /**
   * Hand Control: the player who makes this decision, when it isn't `player` (whose cards it's about): the attacker, for the
   * opponent's Supporter they made them play (choiceAnswerer; GameState.controlled).
   */
  answeredBy?: PlayerId;
  /** Asked by an Ability of this player's Pokémon: answering it does nothing to the opponent's Pokémon with θ Stop (withThetaStop). */
  abilityBy?: PlayerId;
  /** Asked by an attack of this player's Pokémon: answering it puts no damage counters on Daunting Pose's Bench (withBenchGuard). */
  attackBy?: PlayerId;
  /** Asked by a Pokémon Tool's own effect during an attack (Spell Tag), not the attack's: never marked `attackBy`. */
  byTool?: boolean;
  /** Asked by an Item or Supporter card this player played (`defId`): answering it does nothing to the Pokémon it can't affect (withTrainerGuard). */
  trainerBy?: { player: PlayerId; defId: string };
} & (
  | {
      /**
       * Hand Control (Hypno): the player picks a Supporter card in the opponent's hand (`cardUid`), answers its questions
       * (`choices` so far; a question for several cards one card at a time, `picking`), and the opponent plays it
       * (playControlled), the player answering any question it leaves too (`answeredBy`).
       */
      kind: 'handControl';
      cardUid?: string;
      choices?: TrainerChoices;
      picking?: string[];
    }
  | {
      kind: 'pickFromDeck';
      /**
       * 'basicNamed': a Basic Pokémon called `name` (or any of the names), for Call for Family;
       * 'basicType': a Basic Pokémon of `type` (Call for Friend); 'energyType': a basic Energy card of
       * `type` (Recharge); 'baby': a Baby Pokémon (Let's Play!); 'basic': any Basic Pokémon (Summon Minions);
       * 'evolution': an Evolution card (Evolutionary Light); 'darkEvolution': one with Dark in its name (The Boss's Way);
       * 'basicNotBaby': a Basic Pokémon that isn't a Baby Pokémon (Dual Ball); 'energy': any Energy card (Scavenger Hunt);
       * 'toolOrMachine': a Pokémon Tool or Technical Machine card (Traveling Salesman).
       */
      filter:
        | 'any'
        | 'pokemon'
        | 'basicNamed'
        | 'basicType'
        | 'basicEnergy'
        | 'energyType'
        | 'baby'
        | 'basic'
        | 'basicNotBaby'
        | 'evolution'
        | 'darkEvolution'
        | 'named'
        | 'ownerBasic'
        | 'ownerPokemon'
        | 'trainer'
        | 'trainerNamed'
        | 'pokemonNotNamed'
        | 'evolvesFrom'
        | 'tool'
        | 'energy'
        | 'toolOrMachine'
        | 'supporter'
        | 'supporterOrStadium'
        | 'ballTrainer'
        | 'pokemonType'
        | 'ownerBasicOrEnergy'
        | 'basicTypeOrOwner'
        | 'toolOrSecret'
        | 'pokemonNotEx'
        | 'basicNotEx'
        | 'energyNamed'
        | 'darkOrRockets'
        | 'basicMaxHp'
        /** Next Destinies: a Pokémon with `maxHp` HP or less (Level Ball), a Pokémon with a Retreat Cost of `minRetreat` or more (Heavy Ball). */
        | 'pokemonMaxHp'
        | 'minRetreat'
        | 'metalOrDelta'
        | 'holonSupporter'
        | 'typesNotEx'
        | 'deltaPokemon'
        | 'pokemonEx'
        | 'trainerNotSupporter'
        | 'typedEnergy'
        | 'stadium'
        | 'fossil'
        | 'basicOrBasicEnergy'
        | 'levelUp'
        | 'fossilCard'
        | 'basicTypes'
        | 'notLevelUp'
        | 'basicSP'
        | 'invention'
        | 'stadiumOrInvention'
        | 'pokemonSP'
        | 'nameIncludes'
        | 'resistanceType'
        /** Plasma Freeze, Plasma Blast: any Team Plasma card (Plasma Search), a Team Plasma Pokémon (Team Plasma Ball), a Stage 2 Pokémon (Lifesplosion). */
        | 'teamPlasma'
        | 'plasmaPokemon'
        | 'stage2'
        /** Korrina: an Item card. */
        | 'item'
        /** Solar Generator: a Special Energy card. */
        | 'specialEnergy'
        /** Scoundrel Ring: a Pokémon-EX not named `name`. */
        | 'pokemonEXExcept'
        /** Brigette: a Basic Pokémon-EX, or a Basic Pokémon that isn't a Pokémon-EX. */
        | 'basicEX'
        | 'basicNotEX'
        /** Restoring Beam: a Restored Pokémon. */
        | 'restored'
        /** Olivia: a Pokémon-GX. */
        | 'pokemonGX'
        /** Ultra Space: an Ultra Beast. Mysterious Treasure: a Pokémon of any of `types`. */
        | 'ultraBeast'
        | 'pokemonTypes'
        /** Apricorn Maker: an Item card with the word Ball in its name. Lisia: a ◇ (Prism Star) card. */
        | 'ballItem'
        | 'prismStar'
        /** Nuzzly Gathering: a Pokémon with an attack named `name`. Queen's Call: a Pokémon that isn't a Pokémon-GX or Pokémon-EX. */
        | 'attackNamed'
        | 'pokemonNotGXorEX'
        /** Strange Wave: an Energy card (basic or Special) of any of `types`. */
        | 'typedEnergies'
        /** Net Ball: a Basic Pokémon of `type` or an Energy card of it (basic or Special). */
        | 'basicTypeOrEnergy'
        /** Electromagnetic Radar: a Pokémon-GX or Pokémon-EX of any of `types`. */
        | 'gxOrEX'
        /** Tag Call, Dual Calling: a TAG TEAM card (Pokémon-GX, or Supporter: TrainerEffect's `tagTeam`). */
        | 'tagTeam';
      /** 'basicMaxHp': the most HP the Basic Pokémon may have (Holon Mentor; 'pokemonMaxHp': any Pokémon, Level Ball). */
      maxHp?: number;
      /** 'minRetreat': the least printed Retreat Cost the Pokémon may have (Heavy Ball); `maxRetreat` the most (Poké Maniac: exactly 4). */
      minRetreat?: number;
      maxRetreat?: number;
      /** 'typesNotEx': a Pokémon (not a Pokémon-ex) of any of these types (Cry for Help). */
      types?: EnergyType[];
      /**
       * 'basicNamed' and 'named' (a Pokémon card with one of the names: Jellyfish Pod): the names. 'ownerBasic' (Call for
       * Friend) and 'ownerPokemon' (Brock's Training Method): the owner in the card's name, e.g. 'Brock'. 'evolvesFrom'
       * (Omanyte's Fossil): what the card evolves from.
       */
      name?: string | string[];
      type?: EnergyType;
      /** The card goes on top of the deck, once it's shuffled, instead of into the hand (Smooth Over). */
      toTop?: boolean;
      /** The card is discarded instead (Unown U's Hidden Power). */
      toDiscard?: boolean;
      /** The card goes to the Lost Zone (See Off). */
      toLostZone?: boolean;
      /** Once the search is done, the player's Active Pokémon and its cards are shuffled into the deck (Messenger). */
      thenShuffleActive?: boolean;
      /** With `toDiscard`: then the Supporter card's effect is used (Impersonate). */
      useSupporter?: boolean;
      /** With `toBench`: each Pokémon put onto the Bench may then take a basic Energy card from the deck (Lifting). */
      liftEnergy?: boolean;
      /** With `liftEnergy`: up to this many basic Energy cards instead of 1 (Solar Birth). */
      liftCount?: number;
      /** With `toBench`: this many damage counters on each Pokémon put onto the Bench (Calling Wave). */
      benchCounters?: number;
      /** With `toBench`: then a Pokémon Tool from the deck may be attached to it (Pokémon Contest Hall). */
      thenTool?: boolean;
      /** A Pokémon Tool found is attached to this Pokémon of the player's (Pokémon Contest Hall). */
      toolTo?: Target;
      /** The card found takes the place of this Pokémon's top card, which goes into the deck (Charon's Choice). */
      swapOnto?: Target;
      /** The card goes onto the Bench instead of into the hand (Call for Family). */
      toBench?: boolean;
      /** The Pokémon card found takes this Pokémon's place, a new Pokémon, which goes to the Lost Zone with its cards (Floral Path to the Sky). */
      replaceLost?: Target;
      /** With `toBench`: the new Benched Pokémon is treated as a Basic Pokémon (Influence, Holon Fossil). */
      asBasic?: boolean;
      /** The card found is attached to one of the player's Pokémon, chosen next (Energy Spike), instead of going to the hand. */
      attach?: boolean;
      /** With `attach`: the cards after the first go to the same Pokémon (Bursting Up). */
      attachSame?: boolean;
      /** With `attach`: each card to a different Pokémon (Colorful Spores), `attachedTo` (their cards' uids) having had one. */
      attachApart?: boolean;
      attachedTo?: string[];
      /** With `attach`: only to one of these (attachCard's `only`). */
      attachOnly?: { type?: EnergyType; name?: string; /** Any of these names (namesMatch: Blessing of the Moone). */ names?: string[]; bench?: boolean; notEx?: boolean; /** Team Plasma Pokémon only (Colress Machine). */ plasma?: boolean; /** Pokémon-GX and Pokémon-EX only (Hurricane Call). */ gxOrEX?: boolean };
      /** The card found is attached to the player's Active Pokémon, the attacker (Recharge), instead of going to the hand. */
      attachToActive?: boolean;
      /** With `attachToActive`: if a card was attached, the player then switches their Active Pokémon with a Benched one (Energy Glide). */
      thenSwitchIn?: boolean;
      /** With `attachToActive`: if a card was attached, this much damage is then healed from the Active Pokémon (Quiver Dance). */
      thenHeal?: number;
      /** The card found is attached to this Pokémon of the player's (Fire Boost), instead of going to the hand. */
      attachTo?: Target;
      /** A Pokémon Tool found may be attached to one of the player's Pokémon instead of going to the hand (Mining). */
      toolMayAttach?: boolean;
      /** The card taken is shown to the opponent (Poké Ball): the log names it. */
      reveal?: boolean;
      /** Pokémon Trader: the hand card that goes into the deck once a card is picked. */
      tradeUid?: string;
      /** "Up to": the player may take nothing (Summon Minions). */
      optional?: boolean;
      /** How many cards in all (Summon Minions: up to 2): the search repeats while there are more to take. Missing = 1. */
      count?: number;
      /** Each a different type of basic Energy (Lady Outing) or a different name (Signs of Evolution): `taken` has those found so far. */
      distinct?: 'type' | 'name';
      taken?: string[];
      /** 'named': or any Basic Pokémon (Team Assembly). */
      orBasic?: boolean;
      /** With `toBench`: this many damage counters on a Stage 2 Pokémon put there (Archie). */
      stage2Counters?: number;
      /** With `attach`: then this many damage counters on the Pokémon it's attached to (Psy Shadow). */
      counters?: number;
      /** Challenge!: once this player is done, this player searches the same way. */
      then?: PlayerId;
      /** Gift: once this player is done, this player may make the same search. */
      thenSame?: PlayerId;
      /** With `thenSame`: how many that player may take (Playground). Missing = 1. */
      thenCount?: number;
      /** Erika's Maids: these cards go from the hand into the deck once the search is over, whatever it found. */
      tradeAway?: string[];
      /** Strike and Run: once the search is over, if any Pokémon was put onto the Bench (`benched`), the player may switch their Active Pokémon with a Benched one. */
      thenMaySwitch?: boolean;
      benched?: boolean;
    }
  | {
      /**
       * Look at the top cards of the deck (`looked`, by uid) and put `take` of them into the hand; the rest are discarded
       * (Misty's Wrath), or with `master` (Master Ball) only a Basic Pokémon or Evolution card may be taken, if any, and the
       * rest are shuffled back.
       */
      kind: 'pickFromTop';
      looked: string[];
      take: number;
      master?: boolean;
      /** With `master`: only a Basic Pokémon, not a Pokémon-ex or Pokémon-EX (Great Ball, the user's, 2026-10-26). */
      basicNotEx?: boolean;
      /** As `master`, but a Trainer card may be taken (PokéGear), shown to the opponent. */
      trainer?: boolean;
      /** With `trainer`: not a card of this name (Trainers' Mail). */
      except?: string;
      /** As `trainer`, a Supporter card only (Pokégear 3.0). */
      supporter?: boolean;
      /** Any card must be taken; the rest are shuffled back (Baby Outing, Forest Guardian). */
      shuffleRest?: boolean;
      /** With `shuffleRest`: the rest go on the bottom of the deck instead (Delta Control). */
      toBottom?: boolean;
      /** With `shuffleRest`: the rest stay on top of the deck instead, as they were (Forewarn). */
      restOnTop?: boolean;
      /** Any number of basic Energy cards may be taken, one at a time, shown to the opponent; the rest are shuffled back (Flipper Stroke). */
      basicEnergy?: boolean;
      /** With `basicEnergy`: any Energy cards, not only basic ones (Holon Lass). */
      anyEnergy?: boolean;
      /** With `basicEnergy`: only Energy cards of this type, basic or Special (Dig Well). */
      energyType?: EnergyType;
      /** With `anyTarget`, or `master` (Head Hunt): the cards not taken are discarded instead of shuffled back (Dig Well). */
      discardRest?: boolean;
      /** With `basicEnergy`: the cards taken are attached to this Pokémon of the player's, and the rest discarded (Peal of Thunder). */
      attachTo?: Target;
      /** With `attachTo`: the rest are shuffled back into the deck instead (Thunder Rod). */
      shuffleOthers?: boolean;
      /** With `basicEnergy`: only 1 card may be taken (Max Elixir). */
      one?: boolean;
      /** The one card may be left: then it's discarded and a card drawn (Selfish Draw). */
      elseDraw?: boolean;
      /** Any of the Basic Pokémon among them onto the Bench, one at a time, while there's room; the rest shuffled back (Rambunctious Party). */
      toBench?: boolean;
      /** With `basicEnergy`: each card taken is attached to any of the player's Pokémon, asked next (Serene Grace). */
      anyTarget?: boolean;
      /** A Basic Pokémon, Evolution or Energy card may be taken, shown to the opponent; the rest go back on top in any order (PokéNav). */
      pokeNav?: boolean;
      /** Then this player looks at as many cards from the top of their deck, the same way (Flipper Stroke). */
      then?: PlayerId;
    }
  | {
      /** Put any number of the Basic Pokémon cards in the opponent's hand onto their Bench, one at a time (Erika's Perfume). */
      kind: 'oppHandBasics';
      /** Dark Invitation: only 1, which must be put down if there's one and room, with this many damage counters put on it. */
      counters?: number;
      /** Irresistible Aroma: only 1, which must be put down if there's one and room (as Dark Invitation, no damage counters). */
      one?: boolean;
    }
  | {
      /**
       * The opponent of the player who played it picks one (Lt. Surge's Treaty): both players take 1 of their Prizes
       * into their hand (0), or the player who played it draws a card (1).
       */
      kind: 'treaty';
    }
  | {
      /** Return any number of the player's Pokémon in play, and the cards attached, to their hand, one at a time (Fairy Power). */
      kind: 'returnOwn';
      /** Evolutionary Fan: one of the player's Evolved Pokémon, not one with this name, may be returned. */
      evolvedNot?: string;
    }
  | {
      /** Look at the opponent's hand (Secret Mission); then discard any number of cards from the hand and draw as many (discardDraw). */
      kind: 'secretMission';
    }
  | {
      /** Discard cards from the hand one at a time, then draw as many as were discarded (`discarded` so far). */
      kind: 'discardDraw';
      discarded: number;
      /** Up to this many (Shadow Hand: 2). Missing = any number. */
      max?: number;
    }
  | {
      /**
       * Sleight of Hand: put up to 3 cards from the hand on top of the deck, one at a time (`moved` so far), then search
       * the deck for as many basic Energy cards.
       */
      kind: 'sleightOfHand';
      moved: number;
    }
  | {
      /** Bench Guard: move 10 of the damage done to the benched Pokémon in `target` to the Brock's Rhydon in `guard` (count 0), or not (1). */
      kind: 'benchGuard';
      target: number;
      guard: number;
    }
  | {
      /**
       * Flee, asked of the Defending player before the opponent's attack (`attackIndex`, `choices`): the benched Pokémon
       * Misty's Tentacruel switches with if the attack damages it (target), or none.
       */
      kind: 'flee';
      attackIndex: number;
      choices: AttackChoices;
    }
  | {
      /**
       * Psychic Protector, asked like Flee: up to 4 cards from the hand (`picked` so far) to discard if the attack damages the
       * player's Flygon ex, 10 less damage for each.
       */
      kind: 'protector';
      attackIndex: number;
      choices: AttackChoices;
      picked: string[];
    }
  | {
      /** Koga's Ninja Trick, asked like Flee: the benched Pokémon to switch in before the attack, or none. `forced` (Cyclone Slash): one must come in. */
      kind: 'ninjaTrick';
      attackIndex: number;
      choices: AttackChoices;
      forced?: boolean;
    }
  | {
      /** Chaos Gym, on the other player's tails: the player may play the card in `GameState.borrowed`, or not (count 0). */
      kind: 'borrowedTrainer';
    }
  | {
      /** Attach up to `count` `type` Energy cards (any Energy cards, without `type`) from the hand to the player's Active Pokémon, one at a time (Growth). */
      kind: 'attachFromHand';
      /** Then this much damage off the Pokémon it went to (Licking-Licking Heal). */
      healAfter?: number;
      type?: EnergyType;
      count: number;
      /** Basic Energy cards only (Sudden Growth). */
      basic?: boolean;
      /** To this Pokémon of the player's instead of the Active Pokémon (Reflected Sunlight). */
      target?: Target;
      /** Each to any of the player's Pokémon, clicked after the card is picked (Energy Shower, Speed Growth). */
      anyTarget?: boolean;
      /** Energy cards of these types, basic or Special, instead of `type` (Dark Provide: Grass or Darkness). */
      types?: EnergyType[];
      /** Waterlog: the turn ends once it's done, if any card was attached (`attached` so far). */
      endsTurn?: boolean;
      /** With `anyTarget`: only to the Benched Pokémon (Fountain). */
      benchOnly?: boolean;
      attached?: number;
    }
  | {
      /** Super Removal: discard 1 Energy card from each of these of the opponent's Pokémon, one at a time; `toHand`: to their hand instead (Thought Wave Machine). */
      kind: 'removeEach';
      targets: Target[];
      toHand?: boolean;
      /** Shuffled into the opponent's deck instead (Stone Crush). */
      toDeck?: boolean;
      /** On the bottom of the opponent's deck instead (Tail Influence). */
      toBottom?: boolean;
      /** Only Special Energy cards (Threaten and Drop). */
      onlySpecial?: boolean;
      /** Into the opponent's Lost Zone instead (Remove Lost). */
      toLostZone?: boolean;
      /** Only Energy cards of these types, basic or Special (Synchro Removal). */
      types?: EnergyType[];
    }
  | {
      /** Energy Drain: discard 1 Energy card from the opponent's Active Pokémon, the attacker. */
      kind: 'drainEnergy';
    }
  | {
      /** Lunar Power: a card from the deck that evolves from one of the player's benched Pokémon, then (`card`) which one. */
      kind: 'lunarPower';
      card?: CardInstance;
    }
  | {
      /** Soak Up's second Grass Energy card: click another of the player's Pokémon to take one from, or be done. */
      kind: 'soakUp';
      to: Target;
    }
  | {
      /**
       * Misty's Wish: the player looks at a Prize card (`prize` unset: they pick which), the opponent says whether they may
       * switch it with a hand card (`asked`), and they pick the hand card (`swap`).
       */
      kind: 'mistysWish';
      prize?: number;
      step: 'prize' | 'ask' | 'swap';
    }
  | {
      /** Blaine's Quiz #2 and #3: the opponent of the player who played it guesses about `card` among `labels`; right gets `draw` cards. */
      kind: 'guess';
      card: CardInstance;
      labels: string[];
      answer: number;
      /** Every right answer, when there are several (Unown ?: either of a Pokémon's types). */
      answers?: number[];
      draw: number;
      /** FAKE: a right guess draws nothing. */
      onlyWrong?: boolean;
    }
  | {
      /** Fuchsia City Gym: the player may shuffle 1 of their Pokémon with Koga in its name into their deck. */
      kind: 'fuchsia';
    }
  | {
      /** Saffron City Gym: which Pokémon with Sabrina in its name to return a basic Energy card from. */
      kind: 'saffron';
    }
  | {
      /** Sabrina's Psychic Control: a Trainer card from the opponent's discard pile to use as if it were in the hand. */
      kind: 'psychicControl';
    }
  | {
      /** Look at the opponent's hand, then carry on (Psyscan). */
      kind: 'lookOppHand';
    }
  | {
      /** Look at the top `count` cards of the opponent's deck (`own`: the player's own, Radio Tower) and put them back in the same order (Observe). */
      kind: 'lookOppDeck';
      count: number;
      own?: boolean;
      /** Mine: once the cards are seen ('look'), the player may have the opponent shuffle their deck ('ask'); with `own`, their own (Homing Pidove). */
      mayShuffle?: 'look' | 'ask';
      /** With `own` and `mayShuffle`: left unshuffled, the cards are then put back in any order (Rotom Dex—Poké Finder Mode). */
      thenArrange?: boolean;
      /**
       * Up to `count` of their Prize cards instead (Investigate): with more Prizes than that, the player first picks which,
       * one at a time (`picked`, by index), and may stop after one; `looking` once they're shown.
       */
      prizes?: boolean;
      picked?: number[];
      looking?: boolean;
    }
  | {
      /**
       * Unown E's Engage: the player may shuffle their hand into their deck and draw 4 (count 0) or not (count 1). The
       * opponent of the Unown's owner is asked first (`then`: the owner, asked next).
       */
      kind: 'engage';
      then?: PlayerId;
    }
  | {
      /** Sabrina's ESP: keep the attack's coin flips (count 0), or attack again from `before` with new ones (count 1). */
      kind: 'reflip';
      before: GameState;
      attackIndex: number;
      choices: AttackChoices;
      flee?: number;
    }
  | {
      /**
       * Narrow Gym: return 1 of the player's 5 benched Pokémon, and its cards, to their hand. Giant Stump (`limit` 3,
       * `discard`): discard benched Pokémon and their cards, one at a time, until 3 are left.
       */
      kind: 'narrowGym';
      limit?: number;
      discard?: boolean;
      /** Cyrus ◇ (with `limit` 2): shuffled into the deck instead, until 2 are left. */
      toDeck?: boolean;
      /** Just one returned, whatever the Bench holds (Seeker). */
      returnOne?: boolean;
    }
  | {
      /** Blaine's Quiz #1: the opponent of the player who played it guesses `card`'s length among `lengths` (count = index); `answer` is right. */
      kind: 'quiz';
      card: CardInstance;
      lengths: string[];
      answer: number;
      /** How many cards the winner draws (Cedric Juniper: 3). Missing = 2. */
      draw?: number;
    }
  | {
      /** Challenge!: the opponent of the player who played it accepts (RESOLVE_CHOICE count 1) or declines (count 0). */
      kind: 'challenge';
    }
  | {
      /**
       * Mind Games: the opponent played the Trainer card `cardUid` (with `choices`); the player may flip (count 0), once
       * for each of their Pokémon with it working (`flips`), until one is heads, or let it be played (count 1).
       */
      kind: 'mindGames';
      cardUid: string;
      choices: TrainerChoices;
      flips: number;
    }
  | {
      /**
       * A Pokémon Power the player "may flip" for, as it's played from the hand (Herbal Scent, Fire Boost, Softboiled): flip
       * (count 0) or not (count 1). Howl: use it (count 0) or not (count 1). Unown V's [Vanish]: flip, then a Pokémon to return.
       */
      kind: 'mayFlip';
      power: 'herbalScent' | 'fireBoost' | 'softboiled' | 'howl' | 'vanish';
      /** The Pokémon whose power it is. */
      target: Target;
    }
  | {
      /**
       * Look at the opponent's hand and choose a Trainer card in it (`any`: any card, Team Rocket's Evil Deeds), which they
       * shuffle into their deck (Rocket's Sneak Attack).
       */
      kind: 'oppHandTrainer';
      any?: boolean;
      /** Instead of a Trainer card: a Baby, Basic or Evolution card (Carry Off), an Energy card (Sudden Swipe), or a Supporter card (Scam). */
      filter?: 'pokemon' | 'energy' | 'supporter' | /** Held-Item Inspection: an Item card. */ 'item';
      /** Up to this many cards, one at a time (Dark Moon); the opponent then draws as many as were shuffled away (`taken`). */
      count?: number;
      taken?: number;
      /** Exactly `count` cards, none drawn after (Pick On: until the opponent has 5 cards left). */
      exact?: boolean;
      /** Where the card goes instead of into the deck: their discard pile (Flutter Trick), the bottom of their deck (Push Aside) or the Lost Zone (Hurl into Darkness); then no cards are drawn. */
      place?: 'discard' | 'bottom' | 'lostZone' | /** Lighting-GX: on top of their Prize cards, face down (the count-less question). */ 'prize';
    }
  | {
      /** Apricorn Forest: a basic Energy card from the player's hand to show; then a Basic Pokémon of its type from the deck onto the Bench. */
      kind: 'revealEnergy';
    }
  | {
      /** Undersea Ruins: one of the player's Evolved Pokémon loses its top Evolution card (discarded), devolving it. */
      kind: 'devolveOwn';
      /**
       * Digital Reboot: only the Benched Pokémon, the card going into the hand, asked again (one card at a time) until the
       * player stops or none is left.
       */
      benchRepeat?: boolean;
    }
  | {
      /** θ Double lost (a devolved Pokémon): the owner discards Pokémon Tools from the Pokémon at `target` until only toolLimit remain. */
      kind: 'toolOverflow';
      target: Target;
    }
  | {
      /** Power Plant: a basic Energy card from the player's hand to discard; then a basic Energy card from the discard pile into the hand. */
      kind: 'powerPlant';
    }
  | {
      kind: 'arrangeTop';
      count: number;
      /** Whose deck it is (Prophecy can pick either). Missing = the player's own. */
      deckOwner?: PlayerId;
    }
  | {
      /** Put a card from the player's discard pile on top of their deck (Recycle). */
      kind: 'pickFromDiscard';
      /** The card that started it, still being played: not an option. */
      excludeUid?: string;
      /** Only a Pokémon or only a Trainer card (Good Rod); only an Item card (Wondrous Gift). */
      filter?: 'pokemon' | 'trainer' | 'item';
    }
  | {
      /** Put up to `count` Pokémon cards from the player's discard pile into their hand, one at a time (Reel In). */
      kind: 'discardToHand';
      count: number;
      /**
       * Only Basic Pokémon cards, or only Evolution cards (Super Rod); or Trainer cards instead (Old Rod), basic Energy cards
       * (Energy Stadium), any card (Searchlight), or a Pokémon or basic Energy card (Fishing Tail).
       */
      filter?: 'basic' | 'evolution' | 'trainer' | 'basicEnergy' | 'any' | 'pokemonOrBasicEnergy' | 'stadium' | 'energy' | 'waterEnergy' | 'supporter' | 'holonSupporter' | 'tool' | 'fossil' | 'waterPokemon' | 'grassPokemon' | 'levelUp' | 'lightningEnergy' | 'lightningOrMetal' | 'trainerAny' | 'spOrBasicEnergy' | 'item' | 'teamPlasma' | 'magmaPokemon' | 'supporterOrStadium';
      /** The card taken is shown to the opponent (Fishing Tail): the log names it. */
      reveal?: boolean;
      /** With 'energy': only Energy cards of this type, basic or Special (Fire Fling). */
      energyType?: EnergyType;
      /** Exactly `count`, or all there are (Fisherman): not "up to". */
      exact?: boolean;
      /** The card that started it, still being played: not an option (Old Rod). */
      excludeUid?: string;
      /** The other cards played with it: not options either (Puzzle of Time). */
      excludeUids?: string[];
      /** Not a card with this name (Junk Arm). */
      excludeName?: string;
      /** Then this player may do the same (Searchlight, Mysterious Wing). */
      then?: PlayerId;
    }
  | {
      /**
       * Shuffle up to `count` Pokémon cards (Baby, Basic, Evolution) from the discard pile into the deck, one at a time (or
       * stop); then `then` does the same, up to `of` (the count it started with): Fish Out.
       */
      kind: 'discardToDeck';
      count: number;
      of: number;
      then?: PlayerId;
      /**
       * Basic Energy cards instead of Pokémon cards (Energy Recycle, Streaming Mantle: then `then` does the same, mantleEnergy);
       * Pokémon or Supporter cards, shown (Wind Wave).
       */
      filter?: 'basicEnergy' | 'pokemonOrSupporter' | 'pokemonOrBasicEnergy' | 'pokemonNoLvxOrBasicEnergy' | 'tool' | /** Supporter cards (Pal Pad). */ 'supporter' | /** Any card (Snack Search). */ 'any';
      /** The cards go on top of the deck, shown, in the order the player puts them (Power Circulation): `picked` so far. */
      toTop?: boolean;
      picked?: string[];
    }
  | {
      /** Spatial Distortion: a Stadium card from the player's discard pile goes into play (`fromDeck`: from the deck, Forecast). */
      kind: 'stadiumFromDiscard';
      fromDeck?: boolean;
    }
  | {
      /**
       * A Stadium that faces a player (Parallel City) put into play by an effect, not played from the hand: the player whose
       * turn it is picks which way it faces (count 0: their opponent, 1: themselves), while that card (`card`, its uid) is in play.
       */
      kind: 'stadiumFacing';
      card: string;
    }
  | {
      /** Eerie Howl: a Baby or Basic Pokémon card in the opponent's hand goes onto their Bench and is switched in for their Active Pokémon. */
      kind: 'oppHandToActive';
    }
  | {
      /** Unown V's [Vanish]: one of the player's other Pokémon with Unown in its name goes back to their hand, every card attached discarded. */
      kind: 'returnUnown';
      /** The Unown V's top card uid: not an option. */
      except: string;
    }
  | {
      /** Impostor Professor Oak's Invention: the player saw the opponent's Prize cards; shuffle them into that deck for new ones from the top (count 0), or not (count 1). */
      kind: 'invention';
    }
  | {
      /** Cunning: the player saw the top card of the opponent's deck; have them shuffle their deck (count 0), or not (count 1). */
      kind: 'cunning';
    }
  | {
      /** Trick Shovel: the player saw the top card of `deckOwner`'s deck; discard it (count 0), or leave it on top (count 1). */
      kind: 'trickShovel';
      deckOwner: PlayerId;
    }
  | {
      /** Scrutinize: of the top cards of the opponent's deck shown (`looked`), the player discards 1; the rest stay on top as they were. */
      kind: 'scrutinize';
      looked: string[];
    }
  | {
      /** Shuffle `count` cards from the player's hand into their deck, one at a time, then shuffle (Mary). */
      kind: 'shuffleFromHand';
      count: number;
      /** Up to `count` (the player may stop), then as many cards drawn as went (Kind Egg: `moved` so far). */
      thenDraw?: boolean;
      moved?: number;
    }
  | {
      /**
       * Time Capsule: shuffle up to `count` Basic Pokémon, Evolution and basic Energy cards from the discard pile into the
       * deck, one at a time (or stop); then (`then`) the other player does the same.
       */
      kind: 'timeCapsule';
      count: number;
      then?: PlayerId;
    }
  | {
      /**
       * Double Gust: the player chooses which of the opponent's benched Pokémon is switched with the opponent's Active
       * Pokémon; then the opponent's chosen `oppSlot` (the player's benched Pokémon) is switched with the player's.
       */
      kind: 'doubleGust';
      oppSlot?: number;
    }
  | {
      /**
       * A power's damage to one of the opponent's Pokémon the player may pick (Sneak Attack): `amount`, with Weakness
       * and Resistance as if from a Pokémon of `type`.
       */
      kind: 'powerDamage';
      amount: number;
      type: EnergyType;
      /** No Weakness or Resistance (Surprise Bite). */
      noWeakness?: boolean;
    }
  | {
      /** Remove 1 damage counter from one of the player's Pokémon with damage (Heal), chosen on the board; `count` of them one at a time (Strange Scent). */
      kind: 'removeDamage';
      count?: number;
      /** Instead of a damage counter, this much damage, from one of the player's Benched Pokémon only (`benchOnly`: Pokémon Center, Next Destinies). */
      amount?: number;
      /** Instead of a damage counter, all damage from the Pokémon (Max Wind). */
      all?: boolean;
      benchOnly?: boolean;
      /** Only the player's Pokémon of this type (Life Forest ◇). */
      type?: EnergyType;
      /** Every Special Condition removed too, and a Pokémon with one but no damage may be picked (Life Forest ◇). */
      conditions?: boolean;
    }
  | {
      /**
       * Attach `card`, found in the deck, to one of the player's Pokémon, chosen on the board (Energy Spike); only to one of
       * `type` (Attract Current) or with `name` in its name (Unown Y's Yield), when given.
       */
      kind: 'attachCard';
      card: CardInstance;
      only?: { type?: EnergyType; name?: string; names?: string[]; bench?: boolean; notEx?: boolean; plasma?: boolean; /** Pokémon-EX only (Energy Hunt). */ pokemonEX?: boolean; /** Not a Pokémon-GX or Pokémon-EX (Extra Energy Bomb). */ notGXorEX?: boolean; /** A Pokémon-GX or Pokémon-EX only (Hurricane Call). */ gxOrEX?: boolean };
      /** Not to these Pokémon (their cards' uids): they had one already (Colorful Spores). */
      notOn?: string[];
      /** The search to go on with once it's attached (more cards to find: Attract Current). */
      next?: PendingChoice;
      /** Then this many damage counters on that Pokémon (Psy Shadow). */
      counters?: number;
      /** Then this much damage off that Pokémon (Licking-Licking Heal). */
      heal?: number;
      /** It may go into the hand instead, when no Pokémon is clicked (Mining). */
      orHand?: boolean;
      /** A Pokémon card attached as Energy providing every type, 1 at a time (Energy Shift). */
      asEnergy?: boolean;
      /** A Pokémon card attached as a Special Energy card providing this (Battery: 2 Lightning Energy). */
      provides?: { type: EnergyType; amount: number };
      /** To one of the opponent's Pokémon instead (Meddling: a card from their discard pile). */
      toOpp?: boolean;
    }
  | {
      /**
       * Fast Stream: the player moves an Energy card attached to their Active Pokémon to one of their Benched Pokémon (they
       * pick both): first the Energy card, then (`energyUid` set) the Benched Pokémon.
       */
      kind: 'fastStream';
      energyUid?: string;
    }
  | {
      /** Put a card from the player's hand on top of their deck (Special Delivery), or on the bottom (Professor Oak's Visit). */
      kind: 'handToDeck';
      bottom?: boolean;
      /** Once the last card is in, the deck is shuffled (Lillie's Full Force). */
      shuffle?: boolean;
      /** Cosmic Power: up to this many, one at a time (the player may stop: `optional`), then, if any went, cards drawn until the hand has `drawTo`. */
      count?: number;
      optional?: boolean;
      drawTo?: number;
      moved?: number;
    }
  | {
      /** A card from the player's hand becomes a face-up Prize card, and a face-down one (at random) goes into their hand (See Beyond). */
      kind: 'handToPrize';
    }
  | {
      /**
       * Asked of the Defending player before the opponent's attack (`attackIndex`, `choices`), whose answer goes in its
       * `answer`: 'discardTwo' (Charity Tail) 2 cards from the hand discarded, one at a time (`picked` so far), or none;
       * 'guessCoin' (Trick Play) heads (count 0) or tails (count 1); 'plead' (Plead) and 'amazingPlea' (Amazing Plea: the cards
       * are the attack's `discardUids`) yes (count 0) or no.
       */
      kind: 'beforeAttack';
      question: 'discardTwo' | 'guessCoin' | 'discardOne' | 'plead' | 'amazingPlea';
      attackIndex: number;
      choices: AttackChoices;
      picked: string[];
    }
  | {
      /** Ice Bind: the player discards a card from their hand, or (none) their Active Pokémon is Paralyzed. */
      kind: 'iceBind';
    }
  | {
      /**
       * Team Galactic's Wager: Rock-Paper-Scissors (count 0 rock, 1 paper, 2 scissors), the player who played it first, then
       * (`first`: that pick, unseen) their opponent; a tie is played again. The winner draws up to 6 cards, the loser up to 3.
       */
      kind: 'rps';
      first?: number;
      /** Fortunate Draw: the winner draws 3 cards and the loser discards the top 3 cards of their deck instead. */
      fortunate?: boolean;
      /** Surprise Fist (an attack's): no cards drawn; its `base` damage to the opponent's Active Pokémon, `more` more if the attacking player wins. */
      surpriseFist?: { base: number; more: number };
    }
  | {
      /**
       * Power Cancel: the opponent is using the Poké-Power of their Pokémon at `target` (with `choices`); the player may discard
       * 2 cards from their hand, one at a time (`picked` so far), to prevent all its effects, or let it work.
       */
      kind: 'powerCancel';
      target: Target;
      choices: PowerChoices;
      picked: string[];
      /** Power Spray instead: the card played from the hand stops it. */
      spray?: boolean;
      /** The power is used through its "use it?" question (Set Up, Flash Bite): answered yes again if it isn't stopped (`choices` unused). */
      mayUse?: Extract<PendingChoice, { kind: 'mayUse' }>;
    }
  | {
      /**
       * Rival: the opponent of the player who played it picks 3 of the top cards of that player's deck shown (`looked`), one at
       * a time (`picked` so far); those go into that player's hand, and their deck is shuffled.
       */
      kind: 'rival';
      looked: string[];
      picked: string[];
    }
  | {
      /**
       * Switch one of the player's benched Pokémon, chosen on the board, with their Active Pokémon. Asked of the
       * Defending player after the opponent's Whirlwind, Ram, Terror Strike, Rapid Spin or Fling. `optional`: the player
       * may also not switch (Strike and Run).
       */
      kind: 'switchIn';
      optional?: boolean;
      /** The Pokémon switched in can't retreat through this turn (Persuade). */
      noRetreat?: number;
    }
  | {
      /** One of the player's benched Pokémon, chosen on the board, takes `amount` damage from the opponent's attack (Cat Punch). */
      kind: 'benchDamage';
      amount: number;
      /** Charming Stamp: any of the player's Pokémon, the Active one too (with Weakness and Resistance). */
      orActive?: boolean;
    }
  | {
      /**
       * Discard `count` (1 if missing) of the Energy cards attached to the player's Pokémon at `target`, one at a time (Pure
       * Body, Continuous Fireball). `cure` (Celadon City Gym): then it's no longer Asleep, Confused, Paralyzed or Poisoned.
       * `toHand` (Saffron City Gym): a basic Energy card, returned to the hand instead.
       */
      kind: 'discardAttached';
      target: Target;
      count?: number;
      /** Only Energy cards of these types, basic or Special (Flame Kick: Fire). */
      types?: EnergyType[];
      cure?: boolean;
      toHand?: boolean;
      /** With `toHand`: up to `count`, one at a time, and the player may stop (Time Shard). */
      optional?: boolean;
      /** With `toHand`: any Energy card but this one (a Holon's Pokémon just attached as Energy), not only basic ones. */
      holonReturn?: string;
      /** With `toHand`: any Energy card that fits `types`, Special ones too, not only basic ones (an attack's own Energy, returnOwnEnergy). */
      anyEnergy?: boolean;
      /** The card goes to the Lost Zone instead of the discard pile (Clomp Clomp Clobber). */
      toLostZone?: boolean;
      /** `count` is an amount of Energy, each card taking off what it provides (Aeroscream: "discard 2 Energy", the user's). */
      amount?: true;
    }
  | {
      /**
       * Draw up to `max` cards (Third Eye). With `alsoOpponent` (Computer Error) the player who played it chooses
       * first, then their opponent, who answers during the other player's turn.
       */
      kind: 'drawCount';
      max: number;
      alsoOpponent?: boolean;
      /** All `max` cards or none ("may draw 2 cards": Gold Scale). */
      allOrNone?: boolean;
    }
  | {
      /** Evolve the player's Pokémon at `target` with a card from the deck named one of `names` (Rapid Evolution). */
      kind: 'evolveFromDeck';
      target: Target;
      names: string[];
      /** The player may not evolve (EX Eevee's Energy Evolution). */
      optional?: boolean;
    }
  | {
      /** Attach `cards`, one at a time, each to a benched Pokémon the player clicks (Energy Bomb), or to any of their Pokémon of `toType` (Howl). */
      kind: 'distributeEnergy';
      cards: CardInstance[];
      toType?: EnergyType;
      /** To any of the player's Pokémon (Serene Grace). */
      any?: boolean;
    }
  | {
      /**
       * Evolutionary Spore: a card from the deck that evolves from one of the player's Pokémon named one of `names` that
       * hasn't evolved this way yet (`done`, by baseUid), then (`card`) which Pokémon; again until the player is done.
       */
      kind: 'evolveMany';
      names: string[];
      done: string[];
      card?: CardInstance;
      /** One evolution only (Evolution Song). */
      once?: boolean;
      /** Only the player's Benched Pokémon (Grand Bloom-GX, Exeggutor's Paradise). */
      benchOnly?: boolean;
      /** Only cards of these names (Exeggutor's Paradise: Alolan Exeggutor or Alolan Exeggutor-GX). */
      into?: string[];
      /** A Pokémon LV.X levelling up one of the player's Pokémon instead (Learning). */
      levelUp?: boolean;
      /** The usual limits for evolving apply (Make a Wish, agreed); 'power': all but the first turn's (Moon Guidance, as the EX sets' Poké-Powers). */
      limits?: boolean | 'power';
      /** Once a Pokémon evolves, a damage counter on the Pokémon whose top card is this (Make a Wish). */
      counterOn?: string;
      /** Then this player may do the same, with `thenNames` (Evolution Song). */
      then?: PlayerId;
      thenNames?: string[];
      /** Super Growth: a Pokémon now a Stage 1 Pokémon may then evolve again, with a Stage 2 from the deck that evolves from it (evolveFromDeck). */
      thenStage2?: true;
    }
  | {
      /**
       * Chain Reaction: after a Pokémon evolves, the owner of the Eevee at `target` may search their deck for a
       * card that evolves from Eevee and evolve it. `next` are more Eevees to offer it to afterwards (by uid).
       */
      kind: 'chainReaction';
      target: Target;
      next: { player: PlayerId; uid: string }[];
    }
  | {
      /** A "may" as a card is played (Energy Recharge, Flame Vapor, Streaming Mantle, Retro Energy): yes (count 0) or no (count 1). */
      kind: 'mayUse';
      power: 'energyRecharge' | 'breakwing' | 'flameVapor' | 'streamingMantle' | 'retroEnergy' | 'belt' | 'healingShower' | 'legendaryAscent' | 'froth' | 'dragonBoost' | 'lightningBurst' | 'evoFlame' | 'evoThunder' | 'evoSwirl' | 'excavate' | 'crushChance' | 'crimsonRay' | 'yellowRay' | 'blueRay' | 'earthFissure' | 'sharpEye' | 'freezeUp' | 'evolutionaryVitality' | 'evolutionaryToxic' | 'flameDash' | 'aquaRecovery' | 'sereneGrace' | 'freezingScreech' | 'darknessShade' | 'flameCharge' | 'sheetLightning' | 'primalSwirl' | 'dragonPulse' | 'modeCrash' | 'curseBreath' | 'timeWalk' | 'setUp' | 'psychicBind' | 'unownBang' | 'junk' | 'castOffShell' | 'shootPoison' | 'ironShell' | 'emperorAura' | 'blazeDance' | 'sunshineSong' | 'evolutionaryGas' | 'healingBreath' | 'reverseTime' | 'letLoose' | 'flashBite' | 'brightLook' | 'disruptingSpy' | 'darknessSend' | 'dowsingCode' | 'doubleFall' | 'unownReturn' | 'unownFlash' | 'blissfulNurse' | 'oceanGrow' | 'stardustSong' | 'celebrationWind' | 'hotSnort' | 'clawSnag' | 'unownDark' | 'spookyWhirlpool' | 'unownCure' | 'mapping' | 'selfGeneration' | 'sporprise' | 'giantFan' | 'topplingWind' | 'unrulyClaw' | 'setUpSix' | 'sereneGraceEight' | 'maxWind' | 'gothicFear' | 'twistedIncantation' | 'kinesis' | 'ragingRoar' | 'playBall' | 'mischievousFang' | 'mistConcealment' | 'hotPoison' | 'freshEgg' | 'rakeItIn' | 'evoshock' | 'initialize' | 'emptyLight' | 'stormyWinds' | 'hazardousEvolution' | 'molting' | 'hardShellEvolution' | 'charmedCharm' | 'mountainPass' | 'dedechange' | 'burstingSpores' | 'dimensionBreach' | 'pantomime' | 'burningFighter' | 'letLooseFour';
      /** The Pokémon it's about. */
      target: Target;
    }
  | {
      /**
       * Attach `count` basic Energy cards from the discard pile, one at a time, to the Pokémon at `target` (Energy Recharge,
       * Manipulate); with no `target`, each to one of the player's Pokémon clicked next (Star Back).
       */
      kind: 'attachFromDiscard';
      count: number;
      target?: Target;
      /** From the opponent's discard pile to the opponent's Pokémon, any Energy cards, exactly `count` while there are any (Meddling). Without `target`. */
      oppSide?: boolean;
      /** Any Energy cards, not only basic ones (Extra Energy Bomb). */
      anyEnergy?: boolean;
      /** Only basic Energy cards of this type (Fire Dance). */
      type?: EnergyType;
      /** With `type`: basic or Special Energy cards of it (Accelerating Spin's "Fighting Energy cards"). */
      typedCards?: boolean;
      /** Only basic Energy cards of these types (Speed Gain: Fire or Lightning). */
      types?: EnergyType[];
      /** Not this card (Rotating Claws: the one just discarded). */
      excludeUid?: string;
      /** Without `target`: only to the player's Pokémon that aren't Pokémon-ex (Extra Energy Bomb). */
      notEx?: boolean;
      /** Without `target`: only to the player's Pokémon that aren't Pokémon-GX or Pokémon-EX (Celestial Storm's Extra Energy Bomb). */
      notGXorEX?: boolean;
      /** Not these cards (Extra Energy Bomb: the ones on the Electrode-GX). */
      excludeUids?: string[];
      /** Without `target`: only to the player's Pokémon with this in their names (Paste: δ). */
      onlyName?: string;
      /** Without `target`: only to the player's Benched Pokémon (Energy Assist). */
      benchOnly?: boolean;
      /** Without `target`: only to the player's Pokémon-EX (Energy Hunt). */
      onlyPokemonEX?: boolean;
      /** Without `target`: this many damage counters on the Pokémon it goes to (Afterburner). */
      countersAfter?: number;
      /** Up to `count`: the player may stop (Big Growth). */
      optional?: boolean;
      /** Each a different type of basic Energy (Rebirth): `typesTaken` has those attached so far. */
      distinctTypes?: boolean;
      typesTaken?: EnergyType[];
    }
  | {
      /**
       * A card from the discard pile onto the Bench: a Basic Pokémon that isn't a Baby (Manipulate: then 3 flips, a basic
       * Energy card from the discard pile attached to it for each heads), or an Omanyte or Kabuto, as a Basic Pokémon
       * (Underground Lake). The player may take nothing.
       */
      kind: 'discardToBench';
      /** 'restore': any Pokémon but a Pokémon LV.X, as a Basic Pokémon (Restore); 'fossilCard': Helix Fossil, Dome Fossil or Old Amber (Call Up). */
      filter: 'basicNotBaby' | 'fossil' | 'restore' | 'fossilCard' | /** Archie's Ace in the Hole, Maxie's Hidden Ball Trick: a Pokémon of `type` (not one played onto another: LV.X, BREAK). */ 'typedPokemon' | /** Dark Guidance: any Basic Pokémon. */ 'basic' | /** Eternal Flame-GX: a Basic Pokémon-GX or Pokémon-EX of `type`. */ 'basicGXorEX' | /** Dark Union-GX: a Pokémon-GX or Pokémon-EX of `type`, any Stage (not one played onto another). */ 'gxOrEX';
      /** Dark Union-GX: then this many Energy cards (any) from the discard pile attached to each Pokémon put onto the Bench, asked once they're all down. */
      eachEnergy?: number;
      /** Up to this many, one at a time (Eternal Flame-GX: 3). Missing = 1. */
      count?: number;
      /** Only these cards (by uid) of the discard pile: Spirit Burner's, those it just discarded. */
      uids?: string[];
      /** 'typedPokemon': its type. */
      type?: EnergyType;
      manipulate?: boolean;
      /** Restore: then up to 3 basic Energy cards from the discard pile attached to it. */
      energy?: number;
      /** Then this many cards drawn, whether a card was put down or not (Archie's Ace in the Hole). */
      thenDraw?: number;
    }
  | {
      /**
       * Leaf Tornado (Black & White Serperior): move as many `type` Energy attached to the player's Pokémon to their other
       * Pokémon as they like, one at a time: an Energy (none ends it), then where it goes (`picked`: the Energy moving).
       */
      kind: 'energyAnyWay';
      /** Missing: any Energy (Replace). */
      type?: EnergyType;
      picked?: string;
      /** Psyjamming: the Special Energy attached to the opponent's Pokémon instead, moved between theirs. */
      oppSpecial?: boolean;
      /** Only to the player's Pokémon with one of these names (Misty's Water Command). */
      toNames?: string[];
    }
  | {
      /** Attract Energy: move any number of basic Energy cards from the player's other Pokémon to the one at `target`, one at a time. */
      kind: 'moveAttached';
      target: Target;
      /** Only basic Energy cards of this type (Legendary Ascent). */
      type?: EnergyType;
      /** Any Energy cards, not only basic ones, and only from the Bench (Ultimate Zone). */
      anyEnergy?: boolean;
      /** Bust In: once done, if any Energy moved (`moved`), the Benched Pokémon at `target` is switched with the Active Pokémon. */
      switchAfter?: boolean;
      moved?: boolean;
    }
  | {
      /** Oracle: 2 cards from the deck (`picked` so far) go on top, the rest shuffled; then they're put in any order. */
      kind: 'oracle';
      picked: string[];
    }
  | {
      /** Underground Expedition: `take` of the bottom cards of the deck (`looked`) go into the hand; the rest stay at the bottom. */
      kind: 'bottomPick';
      looked: string[];
      take: number;
      /** Dusk Ball: only a Pokémon may be taken, shown; then the deck is shuffled. */
      pokemon?: boolean;
      /**
       * A Fossil Item (Plume Fossil, Black & White series): only a Restored Pokémon of this name, which may be revealed and
       * put onto the Bench (or none); then the deck is shuffled.
       */
      restored?: string;
    }
  | {
      /** Water of Evolution: evolve the Pokémon at `target` with a card from the hand named one of `names`. */
      kind: 'evolveFromHand';
      target: Target;
      names: string[];
    }
  | {
      /** Mystery Zone: an Evolution card from the hand goes into the deck; then a basic Energy card from the deck into the hand. */
      kind: 'mysteryZone';
    }
  | {
      /** Electric Blast: `count` damage counters, one at a time, on the opponent's Benched Pokémon the player clicks (`active`: or their Active Pokémon, Random Curse). */
      kind: 'placeCounters';
      count: number;
      active?: boolean;
      /** The opponent's Pokémon the attack can't affect (Wonder Guard…), by uid: not options. */
      skip?: string[];
      /** All `count` on the one Pokémon clicked (Shadow Curse). */
      together?: boolean;
      /** The player may not (Shadow Curse). */
      optional?: boolean;
      /** Each on a different Pokémon (Distortion Door): those that have one are added to `skip`. */
      distinct?: boolean;
    }
  | {
      /** Discard `count` cards from the hand, one at a time (TV Reporter); `energyOnly`: Energy cards (Crushing Mantle). */
      kind: 'discardFromHand';
      count: number;
      energyOnly?: boolean;
      /** Discarding an Energy card draws this many more (Miracle Oracle). */
      drawIfEnergy?: number;
      /** Once the cards are discarded, this many drawn for each (Reheat); `done` so far. */
      drawEach?: number;
      done?: number;
      /** Up to `count`: the player may stop (Temper Tantrum). */
      upTo?: boolean;
      /** A damage counter on this Pokémon of the player's for each card discarded (Temper Tantrum). */
      countersOn?: Target;
      /** A damage counter off this Pokémon of the player's for each card discarded (Exercise). */
      healOn?: Target;
      /** Only these: Pokémon Tool and Technical Machine cards (Toss), or Pokémon Tool and Rocket's Secret Machine cards (Litter); Helix Fossil, Dome Fossil and Old Amber (Primal Scythe). */
      only?: 'toolOrMachine' | 'toolOrSecret' | 'pokemon' | 'fossilName' | /** Team Plasma cards (Cargo Jet). */ 'teamPlasma' | /** Positive Hand: basic Energy cards. Clobber: Item cards. */ 'basicEnergy' | 'item' | /** Intentional Grounding: Pokémon Tool cards. */ 'tool' | /** Make a Mess: Trainer cards. */ 'trainer';
      /** With `energyOnly`: only Energy cards of this type, basic or Special (Tumble Down). */
      energyType?: EnergyType;
      /** With `energyOnly`: only Energy cards of these types, basic or Special (Scorched Earth: Fire or Fighting). */
      energyTypes?: EnergyType[];
      /** To the Lost Zone instead of the discard pile (Vicious Claw). */
      toLostZone?: boolean;
      /** Once the player stops (or has no cards left to discard), cards drawn until the hand has this many (Ditch and Draw). */
      drawUntil?: number;
      /** Only cards with this name (Egg Splat: Exeggcute). */
      onlyName?: string;
      /** Once a card is discarded, a basic Energy card from the deck, shown (Viridian Forest). */
      thenBasicEnergy?: boolean;
      /** Once a card is discarded, up to 2 Energy cards of this type (basic or Special) from the deck, shown (Giant Hearth). */
      thenTypedEnergy?: EnergyType;
      /** Jessie & James: each Weezing discarded with Surrender Now working has the opponent discard a card once it's done. */
      surrenderNow?: boolean;
    }
  | {
      /**
       * Energy Grounding: the opponent's attack is Knocking Out the player's Pokémon at `target`; they may move one of its basic
       * Energy cards to their Pokémon whose top card is `to` (the Lanturn), or not.
       */
      kind: 'energyGrounding';
      target: Target;
      to: string;
      /**
       * EXP. ALL instead: the player's Pokémon with EXP. ALL attached, by top card uid; with more than one, once the Energy
       * card is picked (`cardUid`) they click which one, and its EXP. ALL is discarded.
       */
      expAll?: string[];
      /** Golden Wing instead: how many more Energy cards (any, not only basic) may move, to any of `expAll`; no Tool is discarded. */
      goldenWing?: number;
      /** With `goldenWing`: only React Energy cards (Reactive Recharge). */
      reactOnly?: boolean;
      /** With `goldenWing`: only basic Energy cards, all to the first Pokémon picked (Wishful Baton). */
      baton?: boolean;
      /** With `goldenWing`: only basic Energy cards, each to any of `expAll` (Shining Ho-Oh's Golden Wing). */
      basicOnly?: boolean;
      cardUid?: string;
    }
  | {
      /** Power Shift: move any number of basic Energy cards from the player's Pokémon at `from` to the one at `to`, one at a time. */
      kind: 'shiftEnergy';
      from: Target;
      to: Target;
      /** Any Energy cards, not only basic ones (Flame Dash). */
      any?: boolean;
      /** Only Energy cards of this type (Thunder Reflection: Lightning). */
      type?: EnergyType;
    }
  | {
      /** Temperamental Weather: the Castform at `target` is switched with a card from the deck named one of `names`. */
      kind: 'castform';
      target: Target;
      names: string[];
      /** Swoop! Teleporter: the old card is discarded instead of shuffled into the deck. */
      discardOld?: boolean;
      /** Form Change (Deoxys): its once-a-turn marker is the player's `formChangeTurn`, not Temperamental Weather's. */
      formChange?: boolean;
      /** Ninja Boy: no once-a-turn marker, and the new Pokémon can use its Ability this turn (as Swoop! Teleporter's). */
      fresh?: boolean;
    }
  | {
      /** Vine Tease: one of the player's Prize cards, picked after looking, changes places with the top card of their deck. */
      kind: 'vineTease';
    }
  | {
      /** Assistance: which Special Condition to remove from the player's Pokémon at `target`. */
      kind: 'removeCondition';
      target: Target;
      /** Psychic Shift: then the opponent's Active Pokémon has it. */
      shift?: boolean;
    }
  | {
      /** Ramming Strike: `heads` so far; keep that damage (count 0) or start again (count 1: 2 damage counters on the attacker). */
      kind: 'rammingStrike';
      heads: number;
    }
  | {
      /** Energy Link: which of the player's other Pokémon with Energy Link the Energy cards of the one at `from` move to. */
      kind: 'energyLink';
      from: Target;
    }
  | {
      /** Marley's Request: the opponent of the player who played it picks which of these cards in that player's discard pile goes into their hand. */
      kind: 'marley';
      uids: string[];
      /** The cards are the top of the deck instead, and the other goes on the bottom (Opponent's Choice). */
      fromDeck?: boolean;
    }
  | {
      /** Lost Cyclone: the player keeps 3 of their Benched Pokémon (`kept`, by slot); the rest go to the Lost Zone; then `then` does the same. */
      kind: 'lostCyclone';
      kept: number[];
      then?: PlayerId;
    }
  | {
      /** Looker's Investigation: whose hand is shuffled into their deck, then up to 5 drawn. */
      kind: 'looker';
    }
  | {
      /** RETURN: every Energy card on one of the player's Pokémon back into the hand. */
      kind: 'returnEnergy';
    }
  | {
      /** Antique Magic: `count` damage counters, one at a time, on any Pokémon in play; `side` picked first. */
      kind: 'antiqueMagic';
      count: number;
      side?: 'own' | 'opp';
    }
  | {
      /**
       * Legend Box (`looked`: the top cards shown) and Legend Ceremony (the whole deck): which of these Pokémon LEGEND, both
       * halves found, the player takes (agreed 2026-10-25: asked when there's more than one).
       */
      kind: 'legendPick';
      names: string[];
      looked?: string[];
    }
  | {
      /**
       * Research Record: of the top cards (`looked`), any picked go back on top in the order picked (`top`); once the player
       * is done, the rest go on the bottom in the order picked (`bottom`, `bottoming`).
       */
      kind: 'researchRecord';
      looked: string[];
      top: string[];
      bottom: string[];
      bottoming?: boolean;
    }
  | {
      /**
       * Damage counters moved one at a time (`from`, clicked first): up to `count` from the player's Pokémon to the opponent's
       * (Solar Suggestion), or (`fromSide: 'opp'`, no `count`: any number) from the opponent's Pokémon to their others (Moon's Invite).
       */
      kind: 'moveCounters';
      count?: number;
      fromSide?: 'own' | 'opp';
      from?: Target;
      /** Only to the opponent's Active Pokémon, and all `count` (or as many as there are): the player can't stop (Damakinesis). */
      toActive?: boolean;
      /** With `fromSide: 'opp'`: only from their Benched Pokémon (Damage Play). */
      fromBench?: boolean;
    }
  | {
      /** Darkness Restore: a Basic Pokémon from the opponent's discard pile onto their Bench. `optional`: the player may not (Red Eyes). */
      kind: 'darknessRestore';
      optional?: boolean;
    }
  | {
      /** Water Rescue: a Knocked Out Water Pokémon and its cards (`uids`) may go from the discard pile into the hand. */
      kind: 'waterRescue';
      uids: string[];
    }
  | {
      /** Time Walk: a Pokémon among the face-down Prize cards (all shown) into the hand; if one was taken (`taken`), a card from the hand as a face-down Prize card. */
      kind: 'timeWalk';
      taken?: boolean;
    }
  | {
      /** Miracle Aroma: which of these Special Conditions the opponent's Active Pokémon has. */
      kind: 'chooseCondition';
      options: ('asleep' | 'burned' | 'poisoned' | 'confused' | 'paralyzed')[];
    }
  | {
      /** Unown N's NOD, asked of the opponent: they take a Prize card and the Unown's player does too (count 0), or that player draws (count 1). */
      kind: 'nod';
    }
  | {
      /**
       * One of the opponent's Benched Pokémon, picked on the board: 'gust' switches it with their Active Pokémon (Darker
       * Ring); 'devolve' (an Evolved one, optional) puts its top card into their hand (Devo Flash); 'specialEnergy' (any of
       * their Pokémon with a Special Energy card attached, optional) has one of those cards discarded (Slice Off).
       */
      kind: 'oppBenchPick';
      /** 'promote' (Hypnotic Pendulum): their Active Pokémon was Knocked Out; the one picked becomes their new Active Pokémon. */
      purpose: 'gust' | 'devolve' | 'shuffle' | 'specialEnergy' | 'promote';
      /** With 'gust': the player may not (Red Signal: "you may switch"). */
      optional?: boolean;
    }
  | {
      /**
       * Strange Cave, Holon Fossil: a Pokémon card named one of `names` from the hand onto the Bench, treated as a Basic
       * Pokémon (`optional`: the player may not).
       */
      kind: 'handToBench';
      names: string[];
      optional?: boolean;
      /** Twist Mountain: a Restored Pokémon (only those), put onto the Bench as it is, not as a Basic Pokémon. */
      restored?: boolean;
    }
  | {
      /** Peal of Thunder: the player's Pokémon to attach Energy cards to (or none: the power isn't used); then the top 5 cards. */
      kind: 'pealTarget';
    }
  | {
      /** Cursed Eyes: up to 3 damage counters move from one of the opponent's Pokémon (`from`, picked first) to another of theirs. */
      kind: 'cursedEyes';
      from?: Target;
    }
  | {
      /** Gladion: one of the player's face-down Prize cards into the hand; then the Gladion card (`cardUid`, in the discard pile by then) is shuffled into the Prize cards. */
      kind: 'gladion';
      cardUid: string;
      /** Beast Ball: only an Ultra Beast card may be taken, if the player likes; only then does the card go into the Prize cards. */
      ultraBeast?: boolean;
    }
  | {
      /** Peeking Red Card: the player saw the opponent's hand; they shuffle it into their deck and draw as many (count 0), or not (count 1). */
      kind: 'redCard';
    }
  | {
      /** Wish Upon a Star: the Jirachi ◇ (`cardUid`) just taken as a Prize card goes onto the Bench for 1 more Prize card (count 0), or stays in the hand (count 1). */
      kind: 'wishUponAStar';
      cardUid: string;
    }
  | {
      /**
       * Sandy Fear-GX: the top cards of the opponent's deck seen (`looked`); the player discards any of the Pokémon among them,
       * one at a time (`discarded` so far), then 60 damage for each to the opponent's Active Pokémon and the rest shuffled back.
       */
      kind: 'sandyFear';
      looked: string[];
      discarded?: number;
      /** Adventurous Appetite: any of the Item cards among them instead, and no damage. */
      items?: boolean;
    }
  | {
      /** Ingo & Emmet: the player saw the top card of their deck; the hand is discarded, then 5 cards drawn from the top (count 0) or the bottom (count 1). */
      kind: 'ingoEmmet';
    }
  | {
      /** Hiker: one of the top cards (`looked`) of the player's deck (`own`) or the opponent's goes on top once the rest are shuffled back. */
      kind: 'hiker';
      looked: string[];
      own: boolean;
    }
  | {
      /** Skill Hack: an attack of a Basic Pokémon or Evolution card in the opponent's hand (`cardUid`, picked first), performed by the Active Pokémon. */
      kind: 'skillHack';
      cardUid?: string;
      /** Hypnotic Reign: the player may pick none, and the card picked is discarded before its attack is used. */
      discardIt?: boolean;
      /** Hypnotic Reign: only its attacks that aren't GX attacks. */
      nonGX?: boolean;
    }
  | {
      /** Deceive: the player picks one of their own Pokémon to put `count` damage counters on (asked of the attacked player). */
      kind: 'ownCounters';
      count: number;
    }
  | {
      /** Blissful Support: any number of the player's Pokémon, one at a time, have all their Energy cards discarded and all damage counters removed. */
      kind: 'blissful';
    }
  | {
      /**
       * Delta Switch: any number of basic Energy cards move from the player's Pokémon to their others, one at a time, never
       * to the Pokémon whose top card is `exclude` (Mewtwo); `cardUid`: the Energy card picked, the Pokémon to move it to next.
       */
      kind: 'deltaSwitch';
      exclude: string;
      cardUid?: string;
      /** Only basic Energy cards of this type (Leaf Tornado: Grass). */
      type?: EnergyType;
      /** Only basic Energy cards of these types (Stark Mountain: Fire or Fighting). */
      types?: EnergyType[];
      /** One move only (Stark Mountain). */
      once?: boolean;
      /** Any Energy cards, not only basic ones (Energy Flare). */
      anyEnergy?: boolean;
    }
  | {
      /**
       * Supernatural: look at the opponent's hand; the player may use the effect of a Supporter card in it (it stays there).
       * Once one is picked (`cardUid`), its questions are asked one at a time (agreed), the answers so far in `choices`
       * (and `taken`: the cards picked so far for a question that takes several).
       */
      kind: 'supernatural';
      /** Sabrina's Suggestion: the effect used is that of the Supporter card the player played from the hand (◇ Stadiums' `guarded`, Blizzard Veil). */
      played?: boolean;
      /** From the opponent's discard pile instead (Chime). */
      fromDiscard?: boolean;
      /** The player's own Supporter card in play instead (Detour). */
      own?: boolean;
      /** A Supporter card in the player's own discard pile instead (Psychic Research). */
      ownDiscard?: boolean;
      /** A Supporter card from the player's own hand, discarded first (Download). */
      ownHand?: boolean;
      /** The Prize card `cardUid` turned face up, the player's or the opponent's (Pick Out). */
      fromPrizes?: 'own' | 'opp';
      /** The card used from the opponent's hand is discarded (Recruit). */
      discardIt?: boolean;
      cardUid?: string;
      choices?: TrainerChoices;
      taken?: string[];
    }
);

/** A PendingChoice as an effect starts it: the player is filled in. */
export type PendingChoiceInput = PendingChoice extends infer C ? (C extends unknown ? Omit<C, 'player'> : never) : never;

export const TRAINERS_LOCKED = "You can't play Trainer cards this turn";

/** Headache: the player can't play Trainer cards this turn. */
export const trainersLocked = (me: Pick<PlayerState, 'noTrainersUntil'>, turn: number) => (me.noTrainersUntil ?? 0) >= turn;

/** Special Energy behaviour (Rainbow, Full Heal and Potion Energy): what it does when attached from the hand. */
export interface EnergyEffect {
  onAttach?: (state: GameState, owner: PlayerState, pokemon: InPlayPokemon) => void;
  /** An ability its player may use once a turn for each card, while it's on their Active Pokémon (Call Energy: USE_ENERGY). */
  use?: { blocked?: (state: GameState, me: PlayerState, pokemon: InPlayPokemon) => string | null; run: (state: GameState, me: PlayerState, pokemon: InPlayPokemon) => void };
  /** Why it can't be attached to this Pokémon from the hand (Miracle Energy: Shining and Light Pokémon only; Boost Energy: Evolved Pokémon only; Bounce Energy: one with basic Energy cards). */
  attachError?: (pokemon: PokemonCardDef, inPlay: InPlayPokemon, cards: CardLibrary) => string | null;
  /** Rescue Energy: its Pokémon Knocked Out by an attack's damage goes back into the hand, its other cards discarded (resolveKnockouts); 'opponent': only the opponent's attack's (Splash Energy). */
  rescue?: boolean | 'opponent';
  /** Herbal Energy, Strong Energy: attached only to a Pokémon of this type, and discarded from any other (refreshHideout). */
  onlyType?: EnergyType;
  /** Double Aqua Energy, Double Magma Energy: attached only to a Pokémon with this in its name, and discarded from any other (refreshHideout). */
  onlyName?: string;
  /** Mystery Energy: its Pokémon's Retreat Cost is this much less (retreatCost). */
  retreatLess?: number;
  /** Burning Energy: discarded from its Pokémon by that Pokémon's attack, it's attached to it again from the discard pile after the attack (endTurn). */
  burning?: boolean;
  /** Triple Acceleration Energy: attached only to an Evolution Pokémon, and discarded from any other (refreshHideout). */
  onlyEvolved?: boolean;
  /** Triple Acceleration Energy: discarded at the end of the turn (betweenTurns). */
  endOfTurn?: boolean;
}

/** Card-specific Trainer behaviour. */
export interface TrainerEffect {
  /** Played onto the Bench as a Pokémon with this HP (Clefairy Doll) instead of with PLAY_TRAINER. */
  asPokemon?: {
    hp: number;
    /** Its printed Poké-Body (the Fossils' Jagged Stone, Spongy Stone), whose effect is in the powers table. */
    power?: { name: string; text: string };
    /** In play it's a Trainer card as well as a Pokémon (EX Legend Maker's Fossils on; EX Sandstorm's are a Pokémon instead). */
    alsoTrainer?: boolean;
    /** It gives Prize cards when Knocked Out and Special Conditions affect it (the def's `fullPokemon`: Unidentified Fossil). */
    full?: boolean;
    /** With `full`, Lillie's Poké Doll: no Prize cards for it after all (resolveKnockouts), and DISCARD_DOLL puts it on the bottom of the deck, only as the Active Pokémon. */
    pokeDoll?: boolean;
  };
  /** A Supporter card: only one can be played each turn (PlayerState.supporterTurn). */
  supporter?: boolean;
  /** A TAG TEAM Supporter (Cosmic Eclipse's; TCGdex doesn't mark them): Tag Call, Beloved Pulse. */
  tagTeam?: boolean;
  /** A Technical Machine: the Pokémon it's attached to can use this attack instead of its own (usableAttacks). */
  technicalMachine?: Attack;
  /** A Pokémon Tool (Gift searches for one). */
  tool?: boolean;
  /** With `technicalMachine`: only the Pokémon this accepts can use its attack (G Booster, G Scope: Genesect-EX). */
  machineFor?: (pokemon: PokemonCardDef) => boolean;
  /** A Stadium reacting to an Energy card attached from the hand (Frozen City; energyFromHand). */
  onEnergyFromHand?: (state: GameState, owner: PlayerState, pokemon: InPlayPokemon) => void;
  /** A Stadium card: it stays in play (GameState.stadium), shared by both players, until another Stadium replaces it. */
  stadium?: boolean;
  /** A ◇ (Prism Star) Stadium: Item and Supporter cards played from the hand do nothing to it (retireStadium keeps it while one is played, `itemOrSupporter`). */
  guarded?: boolean;
  /** A Stadium either player can use once during their turn (Lucky Stadium), with USE_STADIUM. */
  useStadium?: (ctx: { state: GameState; me: PlayerState; flip: () => boolean }) => void;
  /** It can be used any number of times a turn (Celadon City Gym), whenever `stadiumBlocked` allows. */
  stadiumAnyTimes?: boolean;
  /** Why the player can't use the Stadium now (Celadon City Gym: no Erika's Pokémon to cure). */
  stadiumBlocked?: (me: Pick<PlayerState, 'active' | 'bench' | 'hand' | 'discard' | 'supporterTurn'>, cards: CardLibrary, turn: number, oppLostZone?: readonly CardInstance[]) => string | null;
  /** It puts cards from a discard pile into the hand, which Pokémon Tower stops (Energy Retrieval, Item Finder). */
  discardToHand?: boolean;
  /** A Stadium's attack the Pokémon whose names `for` accepts can use instead of their own (Rocket's Tricky Gym; usableAttacks). */
  stadiumAttack?: { attack: Attack; for: (name: string, pokemon: InPlayPokemon, cards: CardLibrary) => boolean };
  /** A Pokémon Tool that can go only on some Pokémon (EXP. ALL, the Belts): which, for Tools attached by other effects (Hoard). */
  toolFor?: (pokemon: PokemonCardDef) => boolean;
  /** A Pokémon Tool only for Evolved Pokémon (Curse Powder, Protective Orb, Solid Rage): discarded from a Basic Pokémon (refreshHideout). */
  evolvedToolOnly?: boolean;
  /** A Rocket's Secret Machine (Snatch and Run, Dark Aid and Litter look for them). */
  secretMachine?: boolean;
  /** A Stadium that changes what each Pokémon pays to retreat (The Rocket's Training Gym, Cerulean City Gym). */
  retreatModifier?: (pokemon: PokemonCardDef, inPlay: InPlayPokemon, cards: CardLibrary) => number;
  /** Team Galactic's Invention G-103 Power Spray: played during the opponent's turn as they use a Poké-Power (usePower). */
  powerSpray?: boolean;
  /** A Supporter that goes back into the hand at the end of the turn instead of the discard pile (Charon's Choice; endTurn). */
  returnsToHand?: boolean;
  /** First Ticket: played from the hand before the flip for who goes first, its player going first (START_BATTLE). */
  firstTicket?: boolean;
  /** Power Plant (a Stadium, Unbroken Bonds'): Pokémon-GX and Pokémon-EX in play have no Abilities (refreshHideout's `silentLab`). */
  noGXAbilities?: boolean;
  /** A Pokémon Tool's more damage from its Pokémon's attacks to the Defending Pokémon, before Weakness and Resistance (Crystal Edge; attacks.ts). */
  toolMore?: (pokemon: PokemonCardDef, defender: PokemonCardDef, /** The Pokémon it's attached to (Hustle Belt). */ attacker?: InPlayPokemon) => number;
  /** A Pokémon Tool that lets its Pokémon attack whatever Energy is attached (Victory Piece; attackError). */
  freeAttacks?: (pokemon: PokemonCardDef) => boolean;
  /** Greedy Dice: played only as it's taken as a face-down Prize card, before it goes into the hand (engine.ts' takePrizes). */
  greedyDice?: boolean;
  /** A Pokémon Tool that sets its Pokémon's maximum HP (Crystal Wall; inPlayDef), or null. */
  toolHp?: (pokemon: PokemonCardDef) => number | null;
  /** A Spirit Link (the XY series): the Mega Evolution it's for (its name), whose Mega Evolution rule doesn't end the turn when this is attached. */
  spiritLink?: string;
  /**
   * Team Flare Hyper Gear (with `tool`): played onto one of the opponent's Pokémon-EX with no Pokémon Tool, where it's that
   * Pokémon's Tool; never attached to its player's own Pokémon (attachTargets, toolTo); from there it goes only to its owner's
   * discard pile (GameState.hyperGear).
   */
  hyperGear?: boolean;
  /** Head Ringer: the attacks of the Pokémon it's attached to cost this many Colorless more (attackError). */
  costMore?: number;
  /** Jamming Net: the attacks of the Pokémon it's attached to do this much less to the opponent's Pokémon, before Weakness and Resistance (attacks.ts). */
  damageLess?: number;
  /** A Pokémon Tool's ability its player may use on their turn (Energy Link: USE_TOOL). */
  useTool?: { blocked?: (state: GameState, me: PlayerState, pokemon: InPlayPokemon) => string | null; run: (state: GameState, me: PlayerState, target: Target) => void };
  /** Why the Trainer can't be played now. */
  blocked?: (s: TrainerSituation) => string | null;
  choices?: (s: TrainerSituation, c: TrainerChoices) => TrainerChoiceSpec[];
  play?: (ctx: TrainerContext) => void;
  /** A Stadium that faces a player, as its player chose when playing it (Parallel City): that player (GameState.stadium's `facing`). */
  stadiumFacing?: (ctx: TrainerContext) => PlayerId;
}

export interface TrainerContext {
  state: GameState;
  me: PlayerState;
  opp: PlayerState;
  card: CardInstance;
  choices: TrainerChoices;
  turn: number;
  log: (text: string, player?: PlayerId) => void;
  /** Flips a coin for the Trainer (logged). True = heads. */
  flip: () => boolean;
  /** Draws up to `n` cards (an empty deck just stops; that only loses at the start of a turn). */
  draw: (player: PlayerState, n: number) => void;
  /** Puts cards into the deck and shuffles it. */
  shuffleIntoDeck: (player: PlayerState, cards: CardInstance[]) => void;
  /** Removes these cards from the player's hand and returns them. */
  fromHand: (player: PlayerState, uids: string[]) => CardInstance[];
  /**
   * Attaches the Trainer to a Pokémon until the end of turn `until`, instead of discarding it; `toHand`: then it goes back
   * to the hand (Charity); `activeOnly`: it's discarded once the Pokémon is benched (Koga's Ninja Trick).
   */
  attachTo: (pokemon: InPlayPokemon, until: number, opts?: { toHand?: boolean; activeOnly?: boolean; tool?: boolean }) => void;
  /** Asks the player to finish a search (see PendingChoice). */
  pend: (choice: PendingChoiceInput) => void;
  /** The player's turn ends once the Trainer is done (Minion of Team Rocket, Tickling Machine). */
  endTurn: () => void;
  /** The card goes back into the hand instead of the discard pile (Kahili). */
  toHand: () => void;
}

export const own =(s: TrainerSituation, t: Target) => (t === 'active' ? s.me.active : s.me.bench[t]) ?? null;
export const theirs = (s: TrainerSituation, t: Target) => (t === 'active' ? s.opp.active : s.opp.bench[t]) ?? null;
export const targetsOf = (side: Pick<PlayerState, 'active' | 'bench'>): Target[] => [
  ...(side.active ? (['active'] as Target[]) : []),
  ...side.bench.flatMap((p, i) => (p ? [i] : [])),
];
/** The other cards in the player's hand (not the Trainer being played). */
export const otherHandCards = (s: TrainerSituation) => s.me.hand.filter((c) => c.uid !== s.card.uid);
export const def = (s: { cards: CardLibrary }, c: CardInstance): CardDef => lookupCard(s.cards, c.defId);

/**
 * Why the player can't play a Trainer card of this `kind` now, or null: every Trainer lock there is (Headache, the Supporter
 * rules, Hay Fever, Block Dust, Disconnect, the Item lock, Magic Room, Primal Shell, Lonesome, Sealing Scream…), in one place.
 * A Trainer card played as a Pokémon (Clefairy Doll, the Fossils: PLAY_BENCH) is an Item: `kind` {}. View-safe.
 */
export function trainerLockError(
  s: Pick<TrainerSituation, 'me' | 'opp' | 'cards' | 'turn' | 'stadium' | 'stadiumCard' | 'xyFirstTurn'>,
  kind: Pick<TrainerEffect, 'supporter' | 'stadium' | 'tool' | 'technicalMachine' | 'hyperGear'> & { aceSpec?: boolean },
): string | null {
  if (trainersLocked(s.me, s.turn)) return TRAINERS_LOCKED;
  // Heavy Rock-GX: no cards at all from the hand.
  if ((s.me.noHandCardsUntil ?? 0) >= s.turn) return "Heavy Rock-GX: you can't play any cards from your hand this turn";
  // Dual Brains (the player's working Magnezone): a second Supporter card this turn.
  const dualBrains = () => s.me.secondSupporterTurn !== s.turn && [s.me.active, ...s.me.bench].some((p) => !!p && !!pokemonPower(p)?.dualBrains && powerActive(p, s.cards, [s.me, s.opp]));
  // Lt. Surge's Strategy: 3 Supporter cards this turn, itself included.
  const surge = () => s.me.surgeTurn === s.turn && (s.me.supportersPlayed?.turn === s.turn ? s.me.supportersPlayed.names.length : 1) < 3;
  if (kind.supporter && s.me.supporterTurn === s.turn && !dualBrains() && !surge()) return 'You can play only one Supporter card each turn';
  // Ruler of the Night (the opponent's working Active Pokémon's): no Pokémon Tool or Stadium cards from the hand.
  if ((kind.tool || kind.stadium) && s.opp.active && pokemonPower(s.opp.active)?.rulerOfTheNight && powerActive(s.opp.active, s.cards, [s.me, s.opp])) return `Ruler of the Night: you can't play ${kind.tool ? 'Pokémon Tool' : 'Stadium'} cards from your hand`;
  // The Diamond & Pearl era's rule, for every set (agreed): the player going first plays no Supporter on their first turn; but
  // in a game under Gen 6's rules (the XY era's, the user's, 2026-12-13), they may.
  if (kind.supporter && s.turn === 1 && !s.xyFirstTurn) return "The first player can't play a Supporter card on turn 1";
  if (kind.supporter && (s.me.noSupportersUntil ?? 0) >= s.turn) return "You can't play Supporter cards this turn";
  // Frigid Breath: no Stadium cards from the hand.
  if (kind.stadium && (s.me.noStadiumsUntil ?? 0) >= s.turn) return "You can't play Stadium cards this turn";
  const hayFever = trainersBlocked([s.me, s.opp], s.cards);
  if (hayFever) return hayFever;
  const veiled = kind.supporter && supportersVeiled([s.me, s.opp], s.cards);
  if (veiled) return veiled;
  const dusted = !kind.supporter && trainersDusted(s.me, [s.me, s.opp], s.cards);
  if (dusted) return dusted;
  if (kind.tool && primalLocked(s.me, [s.me, s.opp], s.cards)) return "Primal Lock: you can't play Pokémon Tool cards";
  // Chaos Wheel: no Pokémon Tool (Team Flare Hyper Gear too) or Stadium cards from the hand this turn.
  if ((kind.tool || kind.stadium) && (s.me.noToolsStadiumsUntil ?? 0) >= s.turn) return "Chaos Wheel: you can't play Pokémon Tool or Stadium cards this turn";
  // Disconnect: no Trainer cards but Supporters this turn.
  if (!kind.supporter && (s.me.noItemsUntil ?? 0) >= s.turn) return "Disconnect: you can't play Trainer cards but Supporters this turn";
  // The Black & White series' Item lock: no Item cards (any Trainer but a Supporter or a Stadium, agreed) this turn.
  if (!kind.supporter && !kind.stadium && (s.me.noItemCardsUntil ?? 0) >= s.turn) return "You can't play Item cards this turn";
  // Commanding Aura (the opponent's Active Hariyama ex): no Stadium cards. Mystic Scale (any Milotic ex): no Technical Machines.
  const holding = (key: 'commandingAura' | 'mysticScale' | 'lonesome' | 'fossilBind' | 'deltaBlock' | 'primalShell' | 'magicRoom' | 'sentinel' | 'slipTrip' | 'barrierShrine' | 'irritatingPollen', pokemon: (InPlayPokemon | null)[]) =>
    pokemon.some((p) => !!p && !!pokemonPower(p)?.[key] && powerActive(p, s.cards, [s.me, s.opp]));
  // Slip Trip (either player's Goodra): no Pokémon Tool cards from the hand onto the player's own Pokémon (Team Flare Hyper Gear goes on the opponent's).
  if (kind.tool && !kind.hyperGear && holding('slipTrip', [s.me.active, ...s.me.bench, s.opp.active, ...s.opp.bench])) return "Slip Trip: you can't attach Pokémon Tool cards from your hand";
  // Barrier Shrine (either player's Ninetales): no Stadium cards from the hand.
  if (kind.stadium && holding('barrierShrine', [s.me.active, ...s.me.bench, s.opp.active, ...s.opp.bench])) return "Barrier Shrine: you can't play Stadium cards";
  // Irritating Pollen (either player's Vileplume, anywhere in play): no Item cards for either player.
  if (!kind.supporter && !kind.stadium && holding('irritatingPollen', [s.me.active, ...s.me.bench, s.opp.active, ...s.opp.bench])) return "Irritating Pollen: you can't play Item cards";
  // Magic Room (the opponent's Active Gothitelle): no Item cards.
  if (!kind.supporter && !kind.stadium && holding('magicRoom', [s.opp.active])) return "Magic Room: you can't play Item cards";
  if (kind.stadium && holding('commandingAura', [s.opp.active])) return "Commanding Aura: you can't play Stadium cards";
  // Sentinel (the opponent's Active Stoutland): no Supporter cards.
  if (kind.supporter && holding('sentinel', [s.opp.active])) return "Sentinel: you can't play Supporter cards";
  // Primal Shell (the opponent's Active Kabutops): no Trainer cards, Supporters and Stadiums too (agreed).
  if (holding('primalShell', [s.opp.active])) return "Primal Shell: you can't play Trainer cards";
  // Delta Block (the opponent's Golduck δ): no Stadium cards while one with Holon in its name is in play.
  if (kind.stadium && s.stadiumCard && def(s, s.stadiumCard).name.includes('Holon') && holding('deltaBlock', [s.opp.active, ...s.opp.bench])) return "Delta Block: you can't play Stadium cards";
  // Lonesome (the opponent's Houndoom): while they have fewer Pokémon in play, no Trainer cards but Supporters.
  const inPlayCount = (side: Pick<PlayerState, 'active' | 'bench'>) => [side.active, ...side.bench].filter(Boolean).length;
  if (!kind.supporter && inPlayCount(s.opp) < inPlayCount(s.me) && holding('lonesome', [s.opp.active, ...s.opp.bench])) return "Lonesome: you can't play Trainer cards but Supporters";
  // Fossil Bind (the opponent's Omastar): while they have fewer Pokémon in play, no Item cards.
  if (!kind.supporter && !kind.stadium && inPlayCount(s.opp) < inPlayCount(s.me) && holding('fossilBind', [s.opp.active, ...s.opp.bench])) return "Fossil Bind: you can't play Item cards";
  if (kind.technicalMachine && holding('mysticScale', [s.me.active, ...s.me.bench, s.opp.active, ...s.opp.bench])) return "Mystic Scale: Technical Machine cards can't be played";
  // Sealing Scream (any Spiritomb's, either player's): no ACE SPEC cards.
  if (kind.aceSpec && [s.me, s.opp].some((side) => [side.active, ...side.bench].some((p) => !!p && !!pokemonPower(p)?.sealingScream && powerActive(p, s.cards, [s.me, s.opp])))) return "Sealing Scream: ACE SPEC cards can't be played";
  return null;
}

/** Why the Trainer can't be played now, or null if it can (given the right choices). View-safe. */
export function trainerError(s: TrainerSituation): string | null {
  const d = def(s, s.card);
  const effect = trainerEffect(s.card.defId);
  if (d.kind !== 'trainer' || !(effect?.play || effect?.stadium)) return `${d.name} can't be played this way`;
  const locked = trainerLockError(s, { ...effect, aceSpec: d.aceSpec });
  if (locked) return locked;
  // A Stadium can't be played while one with the same name is in play.
  if (effect.stadium && s.stadiumCard && def(s, s.stadiumCard).name === d.name) return `${d.name} is already in play`;
  if (effect.discardToHand && pokemonTower(s)) return 'Pokémon Tower: cards in discard piles stay there';
  if (removalTax(s) && otherHandCards(s).length < 2) return `No Removal Gym: you must discard 2 other cards from your hand to play ${d.name}`;
  return effect.blocked?.(s) ?? null;
}

/** No Removal Gym is in play and this is Energy Removal or Super Energy Removal: 2 other cards from the hand must be discarded to play it. */
const removalTax = (s: TrainerSituation) =>
  !!s.stadium && def(s, s.stadium).name === 'No Removal Gym' && ['Energy Removal', 'Super Energy Removal'].includes(def(s, s.card).name);

/** A ◇ Stadium card (Black Market ◇, Heat Factory ◇…): Item and Supporter cards that discard a Stadium leave it in play (TrainerEffect's `guarded`, read by retireStadium). */
export const stadiumGuarded = (card: CardInstance | null | undefined) => !!card && !!trainerEffect(card.defId)?.guarded;

/** Pokémon Tower is in play: effects can't put cards from a discard pile into the hand. */
export const pokemonTower = (s: { stadium?: CardInstance | null; cards: CardLibrary }) => !!s.stadium && def(s, s.stadium).name === 'Pokémon Tower';

/**
 * Why the Stadium in play can't be used now (Lucky Stadium: once during each player's turn), or null. `player`: the
 * player using it, for Stadiums that depend on their Pokémon (Celadon City Gym). View-safe.
 */
export function stadiumError(
  stadium: CardInstance | null,
  usedTurn: number | undefined,
  turn: number,
  player?: { me: Pick<PlayerState, 'active' | 'bench' | 'hand' | 'discard' | 'supporterTurn'>; cards: CardLibrary; /** Lost World. */ oppLostZone?: readonly CardInstance[] },
): string | null {
  const effect = stadium && trainerEffect(stadium.defId);
  if (!effect?.useStadium) return 'There is no Stadium to use';
  const blocked = player && effect.stadiumBlocked?.(player.me, player.cards, turn, player.oppLostZone);
  if (blocked) return blocked;
  return !effect.stadiumAnyTimes && usedTurn === turn ? 'You already used the Stadium this turn' : null;
}

/** Legendary Body: a Trainer card that isn't a Stadium can't choose an Active Pokémon with it working, or its Energy. */
function withoutProof(s: TrainerSituation, spec: TrainerChoiceSpec): TrainerChoiceSpec {
  const sides = [s.me, s.opp];
  // Bright Veil: an Item card can't choose the opponent's Pokémon, or their Energy, while their Active Togekiss has it working.
  const veiled = isItemCard(s.cards, s.card) && !!itemVeiled(s.opp, sides, s.cards);
  if (veiled && ((spec.kind === 'pokemon' && spec.side === 'opp') || (spec.kind === 'cards' && spec.field === 'oppEnergyUids'))) return { ...spec, options: [] };
  // Trapping Thread: the player's own Item and Supporter cards can't choose their Pokémon with it, or its Energy.
  const effect = trainerEffect(s.card.defId);
  if (!effect?.tool) {
    const trapped = (p: InPlayPokemon | null | undefined) => !!p && (p.effects?.trappingThread ?? -1) >= s.turn;
    if (spec.kind === 'pokemon' && spec.side === 'own' && spec.options.some((t) => trapped(atTarget(s.me, t)))) spec = { ...spec, options: spec.options.filter((t) => !trapped(atTarget(s.me, t))) };
    const held = [s.me.active, ...s.me.bench].flatMap((p) => (trapped(p) ? p!.energy.map((e) => e.uid) : []));
    if (spec.kind === 'cards' && spec.field === 'energyUids' && held.length) spec = { ...spec, options: spec.options.filter((e) => !held.includes(e.uid)) };
  }
  // Ω Barrier: the opponent's Trainer cards (but Pokémon Tools; Stadiums never come here) can't choose that Pokémon or its Energy.
  // Blizzard Veil: nor the opponent's Supporter cards the Benched Water Pokémon it veils (refreshHideout's `blizzardVeiled`), or their Energy.
  // Mysterious Buzz: nor the opponent's Supporter cards their Fairy Pokémon while a working Ribombee is on their Bench.
  if (!effect?.tool) {
    const buzz = !!effect?.supporter && s.opp.bench.some((p) => !!p && !!pokemonPower(p)?.mysteriousBuzz && powerActive(p, s.cards, sides));
    // Obnoxious Whirring: nor the opponent's Supporter cards the working Pokémon with it.
    const whirring = (p: InPlayPokemon) => !!effect?.supporter && !!pokemonPower(p)?.obnoxiousWhirring && powerActive(p, s.cards, sides);
    const veil = (p: InPlayPokemon | null | undefined) => omegaBarrier(s.cards, p) || (!!effect?.supporter && !!p?.blizzardVeiled) || (buzz && !!p && hasType(inPlayDef(s.cards, p), 'fairy')) || (!!p && whirring(p));
    const barrier = (t: Target) => veil(atTarget(s.opp, t));
    if (spec.kind === 'pokemon' && spec.side === 'opp' && spec.options.some(barrier)) spec = { ...spec, options: spec.options.filter((t) => !barrier(t)) };
    const shielded = [s.opp.active, ...s.opp.bench].flatMap((p) => (p && veil(p) ? p.energy.map((e) => e.uid) : []));
    if (spec.kind === 'cards' && spec.field === 'oppEnergyUids' && shielded.length) spec = { ...spec, options: spec.options.filter((e) => !shielded.includes(e.uid)) };
  }
  if (spec.kind === 'pokemon') return trainerProof(spec.side === 'own' ? s.me : s.opp, sides, s.cards) ? { ...spec, options: spec.options.filter((t) => t !== 'active') } : spec;
  if (spec.kind !== 'cards' || (spec.field !== 'energyUids' && spec.field !== 'oppEnergyUids')) return spec;
  const proof = sides.flatMap((side) => (trainerProof(side, sides, s.cards) ? side.active!.energy.map((e) => e.uid) : []));
  return proof.length ? { ...spec, options: spec.options.filter((e) => !proof.includes(e.uid)) } : spec;
}

function choiceSpecs(s: TrainerSituation, c: TrainerChoices): TrainerChoiceSpec[] {
  const effect = trainerEffect(s.card.defId);
  const specs = (effect?.choices?.(s, c) ?? []).map((spec) => (effect?.stadium ? spec : withoutProof(s, spec)));
  if (!removalTax(s)) return specs;
  return [{ kind: 'cards', field: 'handUids', min: 2, max: 2, options: otherHandCards(s), prompt: 'No Removal Gym: choose 2 cards from your hand to discard' }, ...specs];
}

function autoAnswer(spec: TrainerChoiceSpec, cards: CardLibrary): TrainerChoices[keyof TrainerChoices] | undefined {
  switch (spec.kind) {
    case 'cards': {
      if (spec.options.length <= spec.min) return spec.options.map((c) => c.uid);
      // The same-card rule: identical cards make no difference when the count is fixed; "up to" picks from the discard pile take the most.
      const same = sameCards(cards, spec.options);
      return same && (spec.min === spec.max || spec.field === 'discardUids') ? spec.options.slice(0, spec.max).map((c) => c.uid) : undefined;
    }
    default:
      return spec.options.length === 1 ? spec.options[0] : undefined;
  }
}

function validAnswer(spec: TrainerChoiceSpec, value: unknown): boolean {
  if (spec.kind !== 'cards') return (spec.options as unknown[]).includes(value);
  const uids = value as string[];
  return (
    Array.isArray(uids) &&
    uids.length >= spec.min &&
    uids.length <= spec.max &&
    new Set(uids).size === uids.length &&
    uids.every((u) => spec.options.some((c) => c.uid === u))
  );
}

/** Fills in answers that need no decision and checks the given ones (as for attacks and powers). */
export function resolveTrainerChoices(
  s: TrainerSituation,
  given: TrainerChoices,
): { choices: TrainerChoices } | { error: string; need?: TrainerChoiceSpec } {
  const c: TrainerChoices = { ...given };
  for (let guard = 0; guard < 10; guard++) {
    const specs = choiceSpecs(s, c);
    for (const spec of specs) {
      const value = c[spec.field];
      if (value !== undefined && !validAnswer(spec, value)) return { error: `Invalid choice: ${spec.prompt.toLowerCase()}` };
    }
    const open = specs.find((spec) => c[spec.field] === undefined);
    if (!open) return { choices: c };
    if ((open.kind === 'cards' ? open.options.length < open.min : open.options.length === 0)) return { error: `${open.prompt}: not enough to choose from` };
    const auto = autoAnswer(open, s.cards);
    if (auto === undefined) return { error: open.prompt, need: open };
    (c as Record<string, unknown>)[open.field] = auto;
  }
  return { error: 'Too many choices' };
}

/** The next question the player has to answer for this Trainer, or null when it's ready to play. */
export function nextTrainerChoice(s: TrainerSituation, given: TrainerChoices): TrainerChoiceSpec | null {
  const result = resolveTrainerChoices(s, given);
  return 'need' in result ? (result.need ?? null) : null;
}

/** What `me` sees when playing `card` from their hand (trainerError, resolveTrainerChoices). */
export function trainerSituation(state: GameState, me: PlayerState, opp: PlayerState, card: CardInstance): TrainerSituation {
  const oppFaceDownPrizes = faceDownPrizes(opp.prizes.length, (i) => !!opp.faceUpPrizes?.includes(opp.prizes[i]!.uid));
  return { card, me, opp, deckCount: me.deck.length, cards: state.cards, turn: state.turn, stadium: activeStadium(state)?.card ?? null, stadiumCard: stadiumInPlay(state)?.card ?? null, oppFaceDownPrizes, prizes: { me: me.prizes.length, opp: opp.prizes.length }, xyFirstTurn: xyFirstTurn(state.rules) };
}

/** Plays a Trainer card from the hand. Mutates `state`; returns an error instead if not allowed. */
export function playTrainer(state: GameState, me: PlayerState, opp: PlayerState, cardUid: string, given: TrainerChoices): string | null {
  const card = me.hand.find((c) => c.uid === cardUid);
  if (!card) return 'That card is not in your hand';
  const situation = trainerSituation(state, me, opp, card);
  const error = trainerError(situation);
  if (error) return error;
  const resolved = resolveTrainerChoices(situation, given);
  if ('error' in resolved) return resolved.error;

  // Mind Games: the opponent may flip first, and the card waits for their answer (resumed by the engine).
  const minds = state.mindGamesPassed === card.uid ? 0 : mindGamesFlips(state, opp, me);
  if (minds > 0) {
    state.pendingChoice = { player: opp.id, source: 'Mind Games', kind: 'mindGames', cardUid: card.uid, choices: resolved.choices, flips: minds };
    addLog(state, `Played ${lookupCard(state.cards, card.defId).name}: Mind Games may stop it.`, me.id);
    return null;
  }
  me.hand = me.hand.filter((c) => c !== card);
  let attached = false;
  const ctx = trainerContext(state, me, opp, card, resolved.choices, () => (attached = true));
  const name = lookupCard(state.cards, card.defId).name;
  const effect = trainerEffect(card.defId)!;
  const chaos = stadiumIs(state, 'Chaos Gym') && !effect.stadium && !(state.borrowed?.uid === card.uid && state.borrowed.chaos);
  if (chaos && !flipCoin(state, 'Chaos Gym', me.id)) {
    addLog(state, `Chaos Gym: couldn't play ${name}.`, me.id);
    const owner = state.borrowed?.uid === card.uid ? state.borrowed.owner : me.id;
    opp.hand.push(card);
    state.borrowed = { uid: card.uid, owner, player: opp.id, chaos: true };
    state.pendingChoice = { player: opp.id, source: 'Chaos Gym', kind: 'borrowedTrainer' };
    return null;
  }
  addLog(state, `Played ${name}.`, me.id);
  if (effect.supporter) {
    if (me.supporterTurn === state.turn) me.secondSupporterTurn = state.turn;
    me.supporterTurn = state.turn;
    me.supporterUid = card.uid;
    // Played from the hand this turn (Shinobi Mastery, Lt. Surge's Strategy's count); not a borrowed card (Chaos Gym).
    if (state.borrowed?.uid !== card.uid) me.supportersPlayed = { turn: state.turn, names: [...(me.supportersPlayed?.turn === state.turn ? me.supportersPlayed.names : []), name] };
  }
  // Dizzying Wind: on tails the card does nothing, and is discarded (a Stadium or Pokémon Tool too, not put into play).
  if ((me.trainerFlipUntil ?? 0) >= state.turn && !flipCoin(state, 'Dizzying Wind', me.id)) {
    addLog(state, `Dizzying Wind: ${name} had no effect.`, me.id);
    const borrowed = state.borrowed?.uid === card.uid ? state.borrowed : undefined;
    if (borrowed) delete state.borrowed;
    toDiscard(state.players[borrowed?.owner ?? me.id]!, card);
    return null;
  }
  if (removalTax(situation)) {
    const taxed = ctx.fromHand(me, resolved.choices.handUids!);
    toDiscard(me, ...taxed);
    ctx.log(`No Removal Gym: discarded ${taxed.map((c) => lookupCard(state.cards, c.defId).name).join(' and ')}.`);
  }
  // Wicked Wind: a Stadium played while it works does nothing when played either (Narrow Gym, Giant Stump).
  const poisoned = [me, opp].map((side) => (side.active?.poison ? side.active : null));
  // Black Market ◇, Wondrous Labyrinth ◇: an Item or Supporter card played from the hand does nothing to them (retireStadium).
  if (!effect.stadium) state.itemOrSupporter = true;
  // Chaotic Swell (the Stadium in play): a Stadium card played from the hand is discarded after it, and does nothing.
  const swell = !!effect.stadium && !state.borrowed && activeStadiumName(state) === 'Chaotic Swell';
  try {
    // Trapping Thread, Mysterious Buzz: whatever the card does to a Pokémon they guard is undone (withTrainerGuard).
    if (!(effect.stadium && (stadiumsMuted(state) || swell))) withTrainerGuard(state, me.id, card.defId, () => effect.play?.(ctx));
  } finally {
    delete state.itemOrSupporter;
  }
  dustIsland(state, [me, opp], poisoned);
  // Jamming: the opponent's working Ampharos puts a damage counter on each of the player's Pokémon after a Supporter card from the hand (one, however many).
  if (effect.supporter && !state.borrowed && [opp.active, ...opp.bench].some((p) => p && pokemonPower(p)?.jamming && powerActive(p, state.cards, [opp, me]))) {
    for (const p of [me.active, ...me.bench]) if (p) p.damage += 10;
    addLog(state, 'Jamming put a damage counter on each of your Pokémon.', opp.id);
  }
  if (effect.stadium && swell) {
    retireStadium(state);
    toDiscard(me, card);
    ctx.log(`Chaotic Swell: ${lookupCard(state.cards, card.defId).name} was discarded.`);
    return null;
  }
  if (effect.stadium) {
    // It replaces the Stadium in play, which goes to its owner's discard pile (Ectoplasm's Dusknoir LV.X to their hand).
    retireStadium(state);
    const facing = effect.stadiumFacing?.(ctx);
    state.stadium = { card, owner: me.id, ...(facing && { facing }) };
    delete state.stadiumUsedTurn;
    attached = true;
  }
  // A borrowed card (Psychic Control, Chaos Gym) goes to its owner's discard pile.
  const borrowed = state.borrowed?.uid === card.uid ? state.borrowed : undefined;
  if (borrowed) delete state.borrowed;
  if (!attached) toDiscard(state.players[borrowed?.owner ?? me.id]!, card);
  return null;
}

/**
 * Dust Island: a player's Poisoned Active Pokémon (`poisoned`, as the Trainer card was played) switched with one of their Benched
 * Pokémon by the card's effect, the new Active Pokémon is Poisoned (through the usual protections). Switches the card asks
 * about afterwards (a question) aren't seen.
 */
function dustIsland(state: GameState, sides: PlayerState[], poisoned: (InPlayPokemon | null)[]) {
  if (!stadiumIs(state, 'Dust Island')) return;
  sides.forEach((side, i) => {
    const old = poisoned[i];
    if (!old || !side.active || side.active === old || !side.bench.includes(old)) return;
    addLog(state, 'Dust Island: the new Active Pokémon is Poisoned too.', side.id);
    afflictBetweenTurns(state, side.id, side.active, 'poisoned');
  });
}

/**
 * A Stadium that faces a player (Parallel City) put into play by an effect (Spatial Distortion, Forecast, Teleport Room): the
 * player whose turn it is is asked which way it faces (the user's, 2026-12-13), after any question already waiting.
 */
export function askStadiumFacing(state: GameState, afterAttack?: boolean) {
  const stadium = stadiumInPlay(state);
  if (!stadium || stadium.facing || !trainerEffect(stadium.card.defId)?.stadiumFacing) return;
  const choice: PendingChoice = { player: state.currentPlayer, source: lookupCard(state.cards, stadium.card.defId).name, kind: 'stadiumFacing', card: stadium.card.uid, ...(afterAttack && { afterAttack }) };
  if (state.pendingChoice) (state.queuedChoices ??= []).push(choice);
  else state.pendingChoice = choice;
}

/** Who answers a pending choice: its player, or the attacker making a controlled card's decisions (Hand Control). */
export const choiceAnswerer = (choice: Pick<PendingChoice, 'player' | 'answeredBy'>): PlayerId => choice.answeredBy ?? choice.player;

/**
 * Hand Control: the Supporter cards in `owner`'s hand they could play by the cards' own conditions (`blocked`, something to
 * choose for each question), not the turn's rules (it's played during the other player's turn, and isn't their Supporter).
 */
export const controllableSupporters = (state: GameState, owner: PlayerState, other: PlayerState) =>
  owner.hand.filter((c) => {
    const effect = trainerEffect(c.defId);
    if (!effect?.supporter || lookupCard(state.cards, c.defId).kind !== 'trainer') return false;
    const s = trainerSituation(state, owner, other, c);
    if (effect.blocked?.(s)) return false;
    const resolved = resolveTrainerChoices(s, {});
    return !('error' in resolved) || !!resolved.need;
  });

type HandControl = Extract<PendingChoice, { kind: 'handControl' }>;

/** Hand Control's Supporter (in the opponent's hand) and the question of it the attacker answers next, if any. */
function handControlNeed(state: GameState, choice: HandControl) {
  const owner = state.players[opponentOf(state, choice.player)]!;
  const card = owner.hand.find((c) => c.uid === choice.cardUid);
  if (!card) return { owner, card: undefined, need: null };
  const resolved = resolveTrainerChoices(trainerSituation(state, owner, state.players[choice.player]!, card), choice.choices ?? {});
  return { owner, card, need: 'need' in resolved ? (resolved.need ?? null) : null };
}

/** What the attacker sees of Hand Control: the opponent's hand to choose a Supporter from, then each of its questions from their side. */
function handControlView(state: GameState, choice: HandControl): PendingChoiceView {
  const me = state.players[choice.player]!;
  const owner = state.players[opponentOf(state, choice.player)]!;
  if (!choice.cardUid) {
    const options = controllableSupporters(state, owner, me);
    const prompt = options.length ? `${choice.source}: you may choose a Supporter card for your opponent to play (you make its decisions)` : `${choice.source}: your opponent has no Supporter card they can play`;
    return { kind: 'oppHand', prompt, cards: owner.hand, options, optional: true };
  }
  const { card, need } = handControlNeed(state, choice);
  const prompt = `${choice.source} (your opponent's ${card ? lookupCard(state.cards, card.defId).name : 'Supporter'}): ${need?.prompt ?? 'play it'}`;
  if (!need) return { kind: 'options', prompt, labels: ['Play it'] };
  // "Your" in the card's words is the opponent's: their Pokémon are the attacker's opponent's.
  if (need.kind === 'pokemon') return need.side === 'own' ? { kind: 'oppPokemon', prompt, options: need.options } : { kind: 'ownPokemon', purpose: 'switchIn', prompt, options: need.options };
  if (need.kind === 'stage') return { kind: 'options', prompt, labels: need.options.map((o) => (o === 'stage1' ? 'Stage 1' : 'Stage 2')) };
  if (need.kind === 'pick') return { kind: 'options', prompt, labels: need.labels };
  const picking = choice.picking ?? [];
  const options = need.options.filter((c) => !picking.includes(c.uid));
  const optional = picking.length >= need.min;
  if (need.field === 'handUids') return { kind: 'oppHand', prompt, cards: owner.hand, options, optional };
  return { kind: need.field === 'discardUids' ? 'pickFromDiscard' : 'pickAttached', prompt, options, optional };
}

/** Hand Control: the attacker's answer to the current question; then the next, or the Supporter played. */
function resolveHandControl(state: GameState, me: PlayerState, choice: HandControl, answer: { cardUid?: string; target?: Target; count?: number }): string | null {
  const owner = state.players[opponentOf(state, me.id)]!;
  if (!choice.cardUid) {
    if (answer.cardUid === undefined) {
      delete state.pendingChoice;
      addLog(state, `${choice.source}: no Supporter card chosen.`, me.id);
      return null;
    }
    const card = controllableSupporters(state, owner, me).find((c) => c.uid === answer.cardUid);
    if (!card) return "Choose a Supporter card in your opponent's hand";
    addLog(state, `${choice.source}: chose ${lookupCard(state.cards, card.defId).name} from your opponent's hand.`, me.id);
    return handControlNext(state, me, owner, { ...choice, cardUid: card.uid, choices: {} });
  }
  const { need } = handControlNeed(state, choice);
  if (!need) return handControlNext(state, me, owner, choice);
  const choices: TrainerChoices = { ...choice.choices };
  if (need.kind === 'pokemon') {
    if (answer.target === undefined || !need.options.includes(answer.target)) return 'Choose one of the highlighted Pokémon';
    choices[need.field] = answer.target;
  } else if (need.kind === 'stage' || need.kind === 'pick') {
    const value = answer.count === undefined ? undefined : need.options[answer.count];
    if (value === undefined) return 'Choose one of the answers';
    if (need.kind === 'stage') choices.stage = value as 'stage1' | 'stage2';
    else choices[need.field] = value as number;
  } else {
    const picking = choice.picking ?? [];
    if (answer.cardUid !== undefined) {
      if (picking.includes(answer.cardUid) || !need.options.some((c) => c.uid === answer.cardUid)) return 'Choose one of the cards offered';
      const next = [...picking, answer.cardUid];
      if (next.length < Math.min(need.max, need.options.length)) {
        state.pendingChoice = { ...choice, picking: next };
        return null;
      }
      choices[need.field] = next;
    } else {
      if (picking.length < need.min) return `Choose ${need.min - picking.length} more`;
      choices[need.field] = picking;
    }
  }
  const { picking: _, ...rest } = choice;
  return handControlNext(state, me, owner, { ...rest, choices });
}

/** Hand Control's next question, or (none left) the opponent plays the Supporter, the attacker answering what it asks. */
function handControlNext(state: GameState, me: PlayerState, owner: PlayerState, choice: HandControl): string | null {
  if (handControlNeed(state, choice).need) {
    state.pendingChoice = choice;
    return null;
  }
  delete state.pendingChoice;
  const error = playControlled(state, owner, me, choice.cardUid!, choice.choices ?? {});
  if (error) return error;
  state.controlled = { player: owner.id, by: me.id };
  stampControlled(state, choice.afterAttack);
  return null;
}

/**
 * Hand Control: `owner` plays the Supporter card `cardUid` from their hand with `choices` the attacker made: its effect is
 * theirs (their draws, their deck), but it isn't their Supporter for the turn (no turn's rules, Mind Games or Chaos Gym).
 */
export function playControlled(state: GameState, owner: PlayerState, other: PlayerState, cardUid: string, choices: TrainerChoices): string | null {
  const card = owner.hand.find((c) => c.uid === cardUid);
  if (!card) return "That card is not in your opponent's hand";
  const resolved = resolveTrainerChoices(trainerSituation(state, owner, other, card), choices);
  if ('error' in resolved) return resolved.error;
  owner.hand = owner.hand.filter((c) => c !== card);
  let attached = false;
  const ctx = trainerContext(state, owner, other, card, resolved.choices, () => (attached = true));
  addLog(state, `Played ${lookupCard(state.cards, card.defId).name} (Hand Control: your opponent makes its decisions).`, owner.id);
  trainerEffect(card.defId)?.play?.(ctx);
  if (!attached) toDiscard(owner, card);
  return null;
}

/**
 * Hand Control (GameState.controlled): every question waiting for the controlled player is answered by the attacker; with
 * `afterAttack`, the attack's turn ends once they're all done. Gone once nothing is left to ask. Called once each action is done.
 */
export function stampControlled(state: GameState, afterAttack?: boolean) {
  const c = state.controlled;
  if (!c) return;
  for (const choice of [state.pendingChoice, ...(state.queuedChoices ?? [])]) {
    if (!choice || choice.player !== c.player) continue;
    choice.answeredBy = c.by;
    if (afterAttack) choice.afterAttack = true;
  }
  if (!state.pendingChoice && !state.queuedChoices?.length) delete state.controlled;
}

/**
 * What a Trainer's effect runs with: `me` plays `card` (from the hand, or only its effect: Supernatural). `onAttach`: the card
 * was attached to a Pokémon (or became the Stadium), so it isn't discarded.
 */
function trainerContext(state: GameState, me: PlayerState, opp: PlayerState, card: CardInstance, choices: TrainerChoices, onAttach: () => void): TrainerContext {
  const ctx: TrainerContext = {
    state,
    me,
    opp,
    card,
    choices,
    turn: state.turn,
    log: (text, player = me.id) => addLog(state, text, player),
    flip: () => flipCoin(state, lookupCard(state.cards, card.defId).name, me.id),
    draw(player, n) {
      const drawn = player.deck.splice(0, n);
      player.hand.push(...drawn);
      ctx.log(`Drew ${drawn.length} card${drawn.length === 1 ? '' : 's'}.`, player.id);
    },
    shuffleIntoDeck(player, cards) {
      [player.deck, state.rngState] = shuffle([...player.deck, ...cards], state.rngState);
    },
    fromHand(player, uids) {
      const taken = player.hand.filter((c) => uids.includes(c.uid));
      player.hand = player.hand.filter((c) => !uids.includes(c.uid));
      return taken;
    },
    attachTo(pokemon, until, opts) {
      (pokemon.attached ??= []).push({ card, until, ...(opts?.toHand && { toHand: true }), ...(opts?.activeOnly && { activeOnly: true }), ...(opts?.tool && { tool: true }) });
      // Rush Up: a Pokémon Tool attached to it from the hand this turn.
      if (opts?.tool) pokemon.toolFromHandTurn = state.turn;
      onAttach();
    },
    toHand() {
      me.hand.push(card);
      onAttach();
    },
    pend(choice) {
      askChoice(state, { ...choice, player: me.id } as PendingChoice);
    },
    endTurn() {
      state.endTurnNow = true;
    },
  };
  return ctx;
}

/**
 * Supernatural: the Supporter cards in the opponent's hand whose effect the player can use now (agreed: as if they'd played
 * it, though it stays in that hand; Primal Veil and the one-Supporter rule don't stop it). Their questions are asked during
 * the attack (agreed).
 */
function supernaturalCards(state: GameState, me: PlayerState, opp: PlayerState, fromDiscard = false, own = false, ownDiscard = false, ownHand = false): CardInstance[] {
  return (ownHand ? me.hand : ownDiscard ? me.discard : own ? me.discard.filter((c) => c.uid === me.supporterUid && me.supporterTurn === state.turn) : fromDiscard ? opp.discard : opp.hand).filter((c) => {
    const effect = trainerEffect(c.defId);
    if (!effect?.supporter || !effect.play) return false;
    const s = trainerSituation(state, me, opp, c);
    if (effect.blocked?.(s)) return false;
    const resolved = resolveTrainerChoices(s, {});
    return 'choices' in resolved || !!resolved.need;
  });
}

type SupernaturalChoice = Extract<PendingChoice, { kind: 'supernatural' }>;

/** The cards Supernatural (the opponent's hand), Chime (their discard pile) or Detour (`own`: the player's Supporter in play) uses. */
const supernaturalPile = (me: PlayerState, opp: PlayerState, choice: SupernaturalChoice) =>
  choice.fromPrizes ? (choice.fromPrizes === 'own' ? me : opp).prizes : choice.ownHand ? me.hand : choice.ownDiscard ? me.discard : choice.own ? me.discard.filter((c) => c.uid === me.supporterUid) : choice.fromDiscard ? opp.discard : opp.hand;

/** Supernatural: the Supporter's next question, or its effect once every one is answered. */
function supernaturalStep(state: GameState, me: PlayerState, opp: PlayerState, choice: SupernaturalChoice) {
  const card = supernaturalPile(me, opp, choice).find((c) => c.uid === choice.cardUid);
  if (!card) return;
  const resolved = resolveTrainerChoices(trainerSituation(state, me, opp, card), choice.choices ?? {});
  if ('error' in resolved) {
    if (resolved.need) state.pendingChoice = choice;
    else addLog(state, `${choice.source}: ${resolved.error}.`, me.id);
    return;
  }
  const from = choice.fromPrizes ? 'a Prize card' : choice.ownDiscard ? 'the discard pile' : choice.own ? 'play' : `the opponent's ${choice.fromDiscard ? 'discard pile' : 'hand'}`;
  addLog(state, `${choice.source}: used the effect of ${lookupCard(state.cards, card.defId).name} from ${from}.`, me.id);
  const run = () => trainerEffect(card.defId)!.play!(trainerContext(state, me, opp, card, resolved.choices, () => {}));
  // Sabrina's Suggestion (`played`): the effect is a Supporter card's played from the hand: a ◇ Stadium's `guarded` keeps it in
  // play (retireStadium, `itemOrSupporter`), and the Trainer card guards (withTrainerGuard: Blizzard Veil…) keep it off the Pokémon
  // they protect (the user's, 2026-12-15).
  if (choice.played) {
    state.itemOrSupporter = true;
    try {
      withTrainerGuard(state, me.id, card.defId, run);
    } finally {
      delete state.itemOrSupporter;
    }
  } else run();
  // Recruit: the Supporter goes from the opponent's hand into their discard pile.
  if (choice.discardIt && opp.hand.includes(card)) {
    opp.hand = opp.hand.filter((c) => c !== card);
    toDiscard(opp, card);
    addLog(state, `${choice.source}: discarded ${lookupCard(state.cards, card.defId).name}.`, opp.id);
  }
  // A choice the effect asks (a search) is still the attack's: the turn ends once it's answered.
  const next = state.pendingChoice as PendingChoice | undefined;
  if (next && choice.afterAttack) next.afterAttack = true;
}

/**
 * Uses the effect of the Supporter card `cardUid` in the pile `choice` names (Pick Out: a Prize card; Impersonate: the
 * player's discard pile), asking its questions first if it has any.
 */
/** The Pokémon LEGEND whose two halves are both among `pile`, by name. */
export const legendNames = (cards: CardLibrary, pile: readonly CardInstance[]) => {
  const name = (c: CardInstance) => lookupCard(cards, c.defId).name;
  return [...new Set(pile.filter((c) => legendPair(cards, c, pile)).map(name))];
};

/**
 * Both halves of the Pokémon LEGEND `name` from the deck: with `looked` (Legend Box), onto the Bench with every Energy card
 * among those cards attached; otherwise (Legend Ceremony) into the hand, shown. Then the deck is shuffled.
 */
export function takeLegend(state: GameState, me: PlayerState, legend: string, source: string, looked?: string[]) {
  const name = (c: CardInstance) => lookupCard(state.cards, c.defId).name;
  const pile = looked ? me.deck.filter((c) => looked.includes(c.uid)) : me.deck;
  const top = pile.find((c) => name(c) === legend && isLegend(lookupCard(state.cards, c.defId)));
  const half = top && legendPair(state.cards, top, pile);
  const slot = openBenchSlot(me, state.cards, activeStadium(state)?.card);
  if (top && half && looked && slot >= 0) {
    const energy = pile.filter((c) => lookupCard(state.cards, c.defId).kind === 'energy');
    me.deck = me.deck.filter((c) => c !== top && c !== half && !energy.includes(c));
    me.bench[slot] = { ...newInPlay(top, state.turn), energy, attached: [{ card: half, until: Number.MAX_SAFE_INTEGER, legendHalf: true }] };
    addLog(state, `${source}: put ${legend} onto the Bench${energy.length ? ` with ${energy.map(name).join(', ')} attached` : ''}.`, me.id);
  } else if (top && half && !looked) {
    me.deck = me.deck.filter((c) => c !== top && c !== half);
    me.hand.push(top, half);
    addLog(state, `${source}: took both halves of ${legend} from the deck.`, me.id);
  } else addLog(state, `${source} found no Pokémon LEGEND.`, me.id);
  [me.deck, state.rngState] = shuffle(me.deck, state.rngState);
}

export function useSupporterEffect(state: GameState, me: PlayerState, opp: PlayerState, choice: Omit<SupernaturalChoice, 'player' | 'kind' | 'choices'> & { cardUid: string }) {
  supernaturalStep(state, me, opp, { player: me.id, kind: 'supernatural', ...choice, choices: {} });
}

/** Supernatural: the view of the Supporter's open question `spec`. */
function supernaturalView(choice: SupernaturalChoice, spec: TrainerChoiceSpec): PendingChoiceView {
  const prompt = `${choice.source}: ${spec.prompt}`;
  if (spec.kind === 'pokemon') return spec.side === 'own' ? { kind: 'ownPokemon', purpose: 'return', prompt, options: spec.options } : { kind: 'oppPokemon', prompt, options: spec.options };
  if (spec.kind === 'stage') return { kind: 'options', prompt, labels: spec.options.map((s) => (s === 'stage1' ? 'Stage 1' : 'Stage 2')) };
  if (spec.kind === 'pick') return { kind: 'options', prompt, labels: spec.labels };
  const taken = choice.taken ?? [];
  const options = spec.options.filter((c) => !taken.includes(c.uid));
  const kind = spec.field === 'handUids' ? 'pickFromHand' : spec.field === 'discardUids' ? 'pickFromDiscard' : 'pickAttached';
  const more = spec.max > 1 ? ` (${taken.length} of up to ${spec.max} chosen)` : '';
  return { kind, prompt: `${prompt}${more}`, options, optional: taken.length >= spec.min };
}

/** A card Super Rod (`filter`), Old Rod, Energy Stadium, Searchlight or Reel In may take from the discard pile. */
/** Fossil Excavator: a Trainer card with Fossil in its name, or a Stage 1 or Stage 2 Evolution card that evolves from a Fossil. */
const fossilCard = (cards: CardLibrary, c: CardInstance) => {
  const d = lookupCard(cards, c.defId);
  if (d.kind === 'trainer' || (d.kind === 'pokemon' && d.trainerText)) return d.name.includes('Fossil');
  return d.kind === 'pokemon' && (d.stage === 'stage1' || d.stage === 'stage2') && !!d.evolvesFrom?.includes('Fossil');
};

/**
 * An Item card (the Black & White series' word): any Trainer card but a Supporter or a Stadium, the older sets' too (agreed),
 * Pokémon Tools and Technical Machines included, and a Trainer played as a Pokémon (Clefairy Doll).
 */
export const isItemCard = (cards: CardLibrary, c: CardInstance) => isTrainerCard(lookupCard(cards, c.defId)) && !trainerEffect(c.defId)?.supporter && !trainerEffect(c.defId)?.stadium;

const discardToHandFits = (cards: CardLibrary, c: CardInstance, filter?: Extract<PendingChoice, { kind: 'discardToHand' }>['filter'], excludeName?: string, energyType?: EnergyType): boolean => {
  if (excludeName && lookupCard(cards, c.defId).name === excludeName) return false;
  const d = lookupCard(cards, c.defId);
  // Fire Fling: a Fire Energy card, basic or Special.
  if (energyType) return energyCardTyped(cards, c, energyType);
  if (filter === 'any') return true;
  // Pickup (Black & White Lillipup): an Item card.
  if (filter === 'item') return isItemCard(cards, c);
  // Shadow Triad: a Team Plasma card.
  if (filter === 'teamPlasma') return !!d.teamPlasma;
  if (filter === 'trainer') return isTrainerCard(d);
  if (filter === 'stadium') return !!trainerEffect(c.defId)?.stadium;
  if (filter === 'basicEnergy') return isBasicEnergy(d);
  // Pickup: any Energy card. Water Plant: a Water Energy card.
  if (filter === 'energy') return d.kind === 'energy';
  if (filter === 'waterEnergy') return isBasicEnergyOf(cards, c, 'water');
  if (filter === 'lightningOrMetal') return d.kind === 'energy' && ['lightning', 'metal'].some((t) => isBasicEnergyOf(cards, c, t as EnergyType) || d.energyType === t);
  if (filter === 'trainerAny') return isTrainerCard(d);
  if (filter === 'lightningEnergy') return d.kind === 'energy' && (isBasicEnergyOf(cards, c, 'lightning') || d.energyType === 'lightning');
  // VS Seeker: a Supporter card.
  if (filter === 'supporter') return !!trainerEffect(c.defId)?.supporter;
  // Lusamine: a Supporter or Stadium card.
  if (filter === 'supporterOrStadium') return !!trainerEffect(c.defId)?.supporter || !!trainerEffect(c.defId)?.stadium;
  if (filter === 'holonSupporter') return !!trainerEffect(c.defId)?.supporter && d.name.includes('Holon');
  if (filter === 'tool') return d.kind === 'trainer' && !!trainerEffect(c.defId)?.tool;
  if (filter === 'pokemonOrBasicEnergy') return isPokemonCard(d) || isBasicEnergy(d);
  if (filter === 'spOrBasicEnergy') return (isPokemonCard(d) && isPokemonSP(d.name)) || isBasicEnergy(d);
  if (filter === 'fossil') return fossilCard(cards, c);
  if (filter === 'waterPokemon') return isPokemonCard(d) && d.kind === 'pokemon' && hasType(d, 'water');
  // Revitalizer: a Grass Pokémon.
  if (filter === 'grassPokemon') return isPokemonCard(d) && d.kind === 'pokemon' && hasType(d, 'grass');
  // Team Magma Admin: a Team Magma Pokémon (Team Magma in its name).
  if (filter === 'magmaPokemon') return isPokemonCard(d) && d.name.includes('Team Magma');
  if (filter === 'levelUp') return isPokemonCard(d) && d.stage === 'levelUp';
  if (!isPokemonCard(d)) return false;
  return filter === 'basic' ? isBasicPokemon(d) : filter === 'evolution' ? !isBasicPokemon(d) : true;
};

/** A Pokémon Tool, or (`toolOrMachine`) a Technical Machine, or (`toolOrSecret`) a Rocket's Secret Machine card. */
export const handTrainerFits = (c: CardInstance, only: 'toolOrMachine' | 'toolOrSecret') => {
  const effect = trainerEffect(c.defId);
  return !!effect?.tool || (only === 'toolOrMachine' ? !!effect?.technicalMachine : !!effect?.secretMachine);
};

/** The cards Time Capsule may shuffle back: Basic Pokémon, Evolution and basic Energy cards, Pokémon first. */
export const timeCapsuleCards = (cards: CardLibrary, discard: CardInstance[]) => {
  const pokemon = discard.filter((c) => isPokemonCard(lookupCard(cards, c.defId)));
  return [...pokemon, ...discard.filter((c) => isBasicEnergy(lookupCard(cards, c.defId)))];
};

/**
 * Switches `side`'s Active Pokémon with its benched one in `slot` (Double Gust), unless Jaw Clamp holds it, and asks Sticky
 * Hold. The one way an effect switches an Active Pokémon (Switch, Gust of Wind, the attack context's switches, Step In,
 * Fragrance Trap, Koga's Ninja Trick…): `said` is the effect's own log line for it. Returns whether it switched.
 */
export function swapActive(state: GameState, side: PlayerState, slot: number, said?: string | null): boolean {
  const benched = side.bench[slot];
  if (!benched) return false;
  const locked = activeLocked(state, side.id);
  if (locked) {
    addLog(state, `${locked}.`, side.id);
    return false;
  }
  if (side.active) clearOnLeavingActive(side.active);
  side.bench[slot] = side.active;
  side.active = benched;
  addLog(state, said ?? `${lookupCard(state.cards, benched.card.defId).name} was switched in.`, side.id);
  stickyHold(state, side, slot);
  return true;
}

/** Mind Games: how many of `owner`'s Pokémon have it working, each a flip for a Trainer `player` plays. */
export function mindGamesFlips(state: GameState, owner: PlayerState, player: PlayerState): number {
  return [owner.active, ...owner.bench].filter((p) => p && pokemonPower(p)?.mindGames && powerActive(p, state.cards, [owner, player])).length;
}

/** What the player choosing sees of a pending search. */
export type PendingChoiceView =
  /**
   * Click a card to take it. `optional`: the player may also take nothing (Chain Reaction). `moveMany`: one Energy of
   * several moved between Pokémon, one at a time until Done (Leaf Tornado: the board's Done in End turn's place).
   */
  | { kind: 'pickFromDeck' | 'pickFromDiscard' | 'pickFromHand' | 'pickAttached'; prompt: string; options: CardInstance[]; optional?: boolean; moveMany?: true }
  /**
   * Click one of the player's Pokémon on the board. `optional`: or be done (Fairy Power). `moveMany`: where the Energy
   * picked goes (above); `back`, the Pokémon it's on, clicked puts it back unmoved, to pick another or be done (the
   * user's, 2026-12-06; not an option, so the CPUs never go round it).
   */
  | { kind: 'ownPokemon'; purpose: 'heal' | 'attach' | 'switchIn' | 'benchDamage' | 'return'; prompt: string; options: Target[]; optional?: boolean; moveMany?: true; back?: Target }
  /** Click one of the opponent's Pokémon on the board (Sneak Attack), or skip. `moveMany`, `back`: as ownPokemon's (Psyjamming). */
  | { kind: 'oppPokemon'; prompt: string; options: Target[]; optional?: boolean; moveMany?: true; back?: Target }
  | { kind: 'arrangeTop'; prompt: string; cards: CardInstance[] }
  /** Accept or decline (Challenge!), answered with count 1 or 0. */
  | { kind: 'challenge'; prompt: string }
  /**
   * The opponent's whole hand (`cards`), and the cards in it to choose from (Rocket's Sneak Attack: its Trainers);
   * none to choose, or `optional` (Erika's Perfume): the player can carry on.
   */
  | { kind: 'oppHand'; prompt: string; cards: CardInstance[]; options: CardInstance[]; optional?: boolean }
  /** `allOrNone`: 0 or `max` only. */
  | { kind: 'drawCount'; prompt: string; max: number; allOrNone?: boolean }
  /** Pick one of the labelled answers (Lt. Surge's Treaty), answered with count = its index. */
  /** `playable`: a card the player may play from their hand instead of answering (Chaos Gym). */
  | { kind: 'options'; prompt: string; labels: string[]; playable?: string };

/** The options of a pending search, for the player making it. Deck cards are sorted so their order stays secret. */
export function pendingChoiceView(state: GameState, choice: PendingChoice): PendingChoiceView {
  if (isSkyridge(choice)) return skyridgeView(state, choice);
  if (choice.kind === 'handControl') return handControlView(state, choice);
  if (choice.kind === 'arrangeTop') {
    const owner = choice.deckOwner ?? choice.player;
    const where = owner === choice.player ? '' : " on your opponent's deck";
    const cards = state.players[owner]!.deck.slice(0, choice.count);
    return { kind: 'arrangeTop', prompt: `${choice.source}: put these cards back${where} in any order (first is on top)`, cards };
  }
  if (choice.kind === 'mindGames') {
    const card = state.players[opponentOfChoice(state, choice)]!.hand.find((c) => c.uid === choice.cardUid);
    const what = card ? lookupCard(state.cards, card.defId).name : 'a Trainer card';
    const each = choice.flips > 1 ? ` (up to ${choice.flips} flips, until one is heads)` : '';
    return { kind: 'options', prompt: `Mind Games: your opponent played ${what}. Flip a coin${each}? Heads, it does nothing and goes on top of their deck`, labels: ['Flip a coin', 'Let it be played'] };
  }
  if (choice.kind === 'mayFlip') {
    if (choice.power === 'howl') {
      return { kind: 'options', prompt: `${choice.source}: discard the top 5 cards of your deck and attach the Fire Energy cards among them to your Fire Pokémon? Your turn ends`, labels: ['Use Howl', "Don't use it"] };
    }
    const text = {
      herbalScent: 'heads removes all damage counters from every Grass Pokémon in play (both players\')',
      fireBoost: 'heads attaches up to 4 Fire Energy cards from your deck to Typhlosion',
      softboiled: 'heads removes 8 damage counters from Blissey, tails 4',
      vanish: 'heads returns 1 of your other Pokémon with Unown in its name to your hand (its cards are discarded)',
    }[choice.power];
    return { kind: 'options', prompt: `${choice.source}: flip a coin? ${text[0]!.toUpperCase()}${text.slice(1)}`, labels: ['Flip a coin', "Don't flip"] };
  }
  if (choice.kind === 'challenge') {
    return { kind: 'challenge', prompt: `${choice.source}: your opponent challenges you. If you accept, each of you puts any number of Basic Pokémon from your deck onto your Bench; if you decline, they draw 2 cards` };
  }
  if (choice.kind === 'oppHandTrainer' && choice.count !== undefined) {
    const hand = state.players[opponentOfChoice(state, choice)]!.hand;
    // Any card (Dark Moon), or only Supporter cards (Scam).
    const options = choice.filter ? hand.filter((c) => oppHandFits(state.cards, choice, c)) : hand;
    const cards = `${choice.count} more card${choice.count === 1 ? '' : 's'}`;
    if (choice.place === 'lostZone') return { kind: 'oppHand', prompt: `${choice.source}: choose up to ${cards} to put in the Lost Zone`, cards: hand, options, optional: true };
    // Roll Up: discarded; Push Aside: on the bottom of the deck.
    const where = choice.place === 'discard' ? 'discard' : choice.place === 'bottom' ? 'put on the bottom of their deck' : 'shuffle into their deck';
    if (choice.exact) return { kind: 'oppHand', prompt: `${choice.source}: choose ${cards} for your opponent to ${where}`, cards: hand, options };
    return { kind: 'oppHand', prompt: `${choice.source}: choose up to ${cards} for your opponent to shuffle into their deck (they then draw as many)`, cards: hand, options, optional: true };
  }
  if (choice.kind === 'revealEnergy' || choice.kind === 'powerPlant') {
    const hand = state.players[choice.player]!.hand.filter((c) => isBasicEnergy(lookupCard(state.cards, c.defId)));
    const what = choice.kind === 'revealEnergy' ? 'show a basic Energy card from your hand: a Basic Pokémon of its type goes from your deck onto your Bench' : 'discard a basic Energy card from your hand, then take one from your discard pile';
    return { kind: 'pickFromHand', prompt: `${choice.source}: ${what}`, options: hand };
  }
  if (choice.kind === 'toolOverflow') {
    const p = atTarget(state.players[choice.player]!, choice.target);
    return { kind: 'pickAttached', prompt: `${choice.source}: ${p ? pokemonName(state, p) : 'this Pokémon'} may have only 1 Pokémon Tool: choose one to discard`, options: (p?.attached ?? []).filter((a) => a.tool).map((a) => a.card) };
  }
  if (choice.kind === 'devolveOwn') {
    const player = state.players[choice.player]!;
    const options = targetsOf(player).filter((t) => (!choice.benchRepeat || t !== 'active') && devolvable(state.cards, atTarget(player, t)!));
    if (choice.benchRepeat) return { kind: 'ownPokemon', purpose: 'return', prompt: `${choice.source}: click one of your Benched Evolved Pokémon to put its highest Stage Evolution card into your hand, or stop`, options, optional: true };
    return { kind: 'ownPokemon', purpose: 'return', prompt: `${choice.source}: click one of your Evolved Pokémon to discard its top Evolution card`, options };
  }
  if (choice.kind === 'oppHandTrainer') {
    const hand = state.players[opponentOfChoice(state, choice)]!.hand;
    const options = hand.filter((c) => oppHandFits(state.cards, choice, c));
    const what = choice.any ? 'a card' : choice.filter === 'pokemon' ? 'a Baby, Basic or Evolution card' : choice.filter === 'energy' ? 'an Energy card' : choice.filter === 'item' ? 'an Item card' : 'a Trainer card';
    const none = choice.any ? 'cards' : choice.filter === 'pokemon' ? 'Pokémon cards' : choice.filter === 'energy' ? 'Energy cards' : choice.filter === 'item' ? 'Item cards' : 'Trainer cards';
    const prompt = options.length ? `${choice.source}: choose ${what} ${choice.place === 'discard' ? 'to discard from your opponent\'s hand' : choice.place === 'prize' ? "to add to your opponent's Prize cards face down" : 'for your opponent to shuffle into their deck'}` : `${choice.source}: your opponent has no ${none}`;
    return { kind: 'oppHand', prompt, cards: hand, options };
  }
  if (choice.kind === 'stadiumFromDiscard') {
    const player = state.players[choice.player]!;
    if (choice.fromDeck) return { kind: 'pickFromDeck', prompt: `${choice.source}: choose a Stadium card from your deck to play`, options: deckStadiums(state, player), optional: true };
    const options = player.discard.filter((c) => !!trainerEffect(c.defId)?.stadium);
    return { kind: 'pickFromDiscard', prompt: `${choice.source}: choose a Stadium card from your discard pile to put into play`, options };
  }
  if (choice.kind === 'oppHandToActive') {
    const opp = state.players[opponentOfChoice(state, choice)]!;
    const room = openBenchSlot(opp, state.cards, activeStadium(state)?.card) >= 0;
    const options = room ? opp.hand.filter((c) => isBasicPokemon(lookupCard(state.cards, c.defId))) : [];
    const prompt = options.length ? `${choice.source}: choose a Baby or Basic Pokémon from your opponent's hand to put onto their Bench and switch in` : `${choice.source}: your opponent has no Baby or Basic Pokémon to put down`;
    return { kind: 'oppHand', prompt, cards: opp.hand, options };
  }
  if (choice.kind === 'returnUnown') {
    return { kind: 'ownPokemon', purpose: 'return', prompt: `${choice.source}: click one of your Pokémon with Unown in its name to return to your hand (its cards are discarded)`, options: unownTargets(state, choice) };
  }
  if (choice.kind === 'invention') {
    const prizes = state.players[opponentOfChoice(state, choice)]!.prizes.map((c) => cardName(state, c));
    return { kind: 'options', prompt: `${choice.source}: your opponent's Prize cards are ${prizes.join(', ') || 'none'}. Have them shuffled into their deck, for as many new ones from the top?`, labels: ['Shuffle them in', 'Leave them'] };
  }
  if (choice.kind === 'trickShovel') {
    const own = choice.deckOwner === choice.player;
    const top = state.players[choice.deckOwner]?.deck[0];
    return { kind: 'options', prompt: `${choice.source}: the top card of ${own ? 'your' : "your opponent's"} deck is ${top ? cardName(state, top) : 'nothing'}. Discard it?`, labels: ['Discard it', 'Leave it'] };
  }
  if (choice.kind === 'scrutinize') {
    const shown = state.players[opponentOfChoice(state, choice)]!.deck.filter((c) => choice.looked.includes(c.uid));
    return { kind: 'options', prompt: `${choice.source}: the top cards of your opponent's deck are ${shown.map((c) => cardName(state, c)).join(' and ')}. Which do you discard? The other goes back on top.`, labels: shown.length ? shown.map((c) => `Discard ${cardName(state, c)}`) : ['Continue: those cards are gone'] };
  }
  if (choice.kind === 'cunning') {
    const top = state.players[opponentOfChoice(state, choice)]!.deck[0];
    return { kind: 'options', prompt: `${choice.source}: the top card of your opponent's deck is ${top ? cardName(state, top) : 'nothing'}. Have them shuffle their deck?`, labels: ['Shuffle it', 'Leave it'] };
  }
  if (choice.kind === 'discardToDeck') {
    const options = state.players[choice.player]!.discard.filter((c) => toDeckFits(state.cards, choice, c));
    if (choice.toTop) {
      const what = choice.filter === 'basicEnergy' ? 'basic Energy cards' : choice.filter === 'any' ? 'cards' : 'Pokémon (not Pokémon LV.X) or basic Energy cards';
      if (choice.filter === 'tool') return { kind: 'pickFromDiscard', prompt: `${choice.source}: you may shuffle up to ${choice.count} more Pokémon Tool cards from your discard pile into your deck`, options, optional: true };
      return { kind: 'pickFromDiscard', prompt: `${choice.source}: you may put up to ${choice.count} more ${what} from your discard pile on top of your deck`, options: options.filter((c) => !choice.picked?.includes(c.uid)), optional: true };
    }
    if (choice.filter === 'basicEnergy') {
      const left = choice.count > 1 ? ` (${choice.count} left)` : '';
      return { kind: 'pickFromDiscard', prompt: `${choice.source}: shuffle a basic Energy card from your discard pile into your deck${left}`, options };
    }
    const what = choice.filter === 'supporter' ? 'Supporter cards' : choice.filter === 'pokemonOrSupporter' ? 'Pokémon or Supporter cards' : choice.filter === 'pokemonOrBasicEnergy' ? 'Pokémon or basic Energy cards' : 'Baby, Basic or Evolution cards';
    return { kind: 'pickFromDiscard', prompt: `${choice.source}: you may shuffle up to ${choice.count} more ${what} from your discard pile into your deck`, options, optional: true };
  }
  if (choice.kind === 'removeDamage') {
    const options = healTargets(state, state.players[choice.player]!, choice);
    const left = (choice.count ?? 1) > 1 ? ` (${choice.count} left)` : '';
    if (choice.all) return { kind: 'ownPokemon', purpose: 'heal', prompt: `${choice.source}: click one of your Pokémon to heal all damage from`, options };
    if (choice.amount) return { kind: 'ownPokemon', purpose: 'heal', prompt: `${choice.source}: click one of your ${choice.benchOnly ? 'Benched ' : ''}Pokémon to heal ${choice.amount} damage from`, options };
    return { kind: 'ownPokemon', purpose: 'heal', prompt: `${choice.source}: click one of your Pokémon to remove a damage counter from${left}`, options };
  }
  if (choice.kind === 'fastStream') {
    const owner = state.players[choice.player]!;
    if (!choice.energyUid) return { kind: 'pickAttached', prompt: `${choice.source}: choose an Energy card attached to your Active Pokémon to move to one of your Benched Pokémon`, options: owner.active?.energy ?? [] };
    return { kind: 'ownPokemon', purpose: 'attach', prompt: `${choice.source}: click one of your Benched Pokémon to move the Energy card to`, options: owner.bench.flatMap((p, i) => (p ? [i] : [])) };
  }
  if (choice.kind === 'attachCard') {
    const name = lookupCard(state.cards, choice.card.defId).name;
    if (choice.toOpp) return { kind: 'oppPokemon', prompt: `${choice.source}: click one of your opponent's Pokémon to attach ${name} to`, options: attachTargets(state, choice) };
    if (choice.orHand) return { kind: 'ownPokemon', purpose: 'attach', prompt: `${choice.source}: you may click one of your Pokémon to attach ${name} to (or it goes into your hand)`, options: attachTargets(state, choice), optional: true };
    return { kind: 'ownPokemon', purpose: 'attach', prompt: `${choice.source}: click one of your Pokémon to attach ${name} to`, options: attachTargets(state, choice) };
  }
  if (choice.kind === 'evolveMany') {
    const player = state.players[choice.player]!;
    if (!choice.card) {
      const options = player.deck.filter((c) => sporeTargets(state, choice, c).length).sort((a, b) => cardName(state, a).localeCompare(cardName(state, b)) || a.uid.localeCompare(b.uid));
      return { kind: 'pickFromDeck', prompt: `${choice.source}: you may take a card from your deck that evolves from one of your ${choice.names.join(' or ')}`, options, optional: true };
    }
    return { kind: 'ownPokemon', purpose: 'attach', prompt: `${choice.source}: click the Pokémon to evolve into ${cardName(state, choice.card)}`, options: sporeTargets(state, choice, choice.card) };
  }
  if (choice.kind === 'pickFromDiscard') {
    const options = discardOptions(state.cards, state.players[choice.player]!, choice);
    return { kind: 'pickFromDiscard', prompt: `${choice.source}: put a card from your discard pile on top of your deck`, options };
  }
  const player = state.players[choice.player]!;
  if (choice.kind === 'discardToHand') {
    const more = choice.count > 1 ? ` (up to ${choice.count})` : '';
    const what = { item: 'an Item card', teamPlasma: 'a Team Plasma card', trainerAny: 'a Trainer, Supporter or Stadium card', lightningOrMetal: 'a Lightning or Metal Energy card', lightningEnergy: 'a Lightning Energy card', levelUp: 'a Pokémon LV.X', waterPokemon: 'a Water Pokémon', grassPokemon: 'a Grass Pokémon', magmaPokemon: 'a Team Magma Pokémon', fossil: 'a Fossil card', basic: 'a Basic Pokémon card', evolution: 'an Evolution card', trainer: 'a Trainer card', basicEnergy: 'a basic Energy card', any: 'a card', pokemonOrBasicEnergy: 'a Pokémon or basic Energy card', stadium: 'a Stadium card', energy: 'an Energy card', waterEnergy: 'a Water Energy card', supporter: 'a Supporter card', holonSupporter: 'a Supporter card with Holon in its name', tool: 'a Pokémon Tool card', spOrBasicEnergy: 'a Pokémon SP or basic Energy card', supporterOrStadium: 'a Supporter or Stadium card' }[choice.filter ?? 'basic'];
    const pokemon = choice.energyType ? `a ${typeName(choice.energyType)} Energy card` : choice.filter === undefined ? 'a Basic Pokémon or Evolution card' : what;
    return { kind: 'pickFromDiscard', prompt: `${choice.source}: put ${pokemon} from your discard pile into your hand${more}`, options: player.discard.filter((c) => c.uid !== choice.excludeUid && !choice.excludeUids?.includes(c.uid) && discardToHandFits(state.cards, c, choice.filter, choice.excludeName, choice.energyType)), optional: !choice.exact };
  }
  if (choice.kind === 'shuffleFromHand') {
    if (choice.thenDraw) return { kind: 'pickFromHand', prompt: `${choice.source}: you may put up to ${choice.count} more card${choice.count === 1 ? '' : 's'} from your hand into your deck, then draw as many; Done when finished`, options: player.hand, optional: true };
    return { kind: 'pickFromHand', prompt: `${choice.source}: shuffle ${choice.count} card${choice.count === 1 ? '' : 's'} from your hand into your deck`, options: player.hand };
  }
  if (choice.kind === 'timeCapsule') {
    // Pokémon first, then Energy (the CPU takes them in this order: agreed).
    const options = timeCapsuleCards(state.cards, player.discard);
    // 5 or none (all or none, with fewer): only the first card may be declined.
    const prompt = choice.count === 5 ? 'you may choose 5 Basic Pokémon, Evolution and/or basic Energy cards from your discard pile (all of them, if fewer) to shuffle into your deck' : `choose ${choice.count} more`;
    return { kind: 'pickFromDiscard', prompt: `${choice.source}: ${prompt}`, options, optional: choice.count === 5 };
  }
  if (choice.kind === 'doubleGust') {
    const opp = state.players[opponentOfChoice(state, choice)]!;
    return { kind: 'oppPokemon', prompt: `${choice.source}: choose one of your opponent's benched Pokémon to switch with their Active Pokémon`, options: targetsOf(opp).filter((t) => t !== 'active') };
  }
  if (choice.kind === 'powerDamage') {
    const opp = state.players[opponentOf(state, choice.player)]!;
    return { kind: 'oppPokemon', prompt: `${choice.source}: you may click one of your opponent's Pokémon to do ${choice.amount} damage to`, options: targetsOf(opp), optional: true };
  }
  if (choice.kind === 'evolveFromDeck') {
    const name = (c: CardInstance) => lookupCard(state.cards, c.defId).name;
    const options = player.deck.filter((c) => choice.names.includes(name(c))).sort((a, b) => name(a).localeCompare(name(b)) || a.uid.localeCompare(b.uid));
    if (choice.optional) return { kind: 'pickFromDeck', prompt: `${choice.source}: you may evolve with ${choice.names.join(' or ')} from your deck`, options, optional: true };
    return { kind: 'pickFromDeck', prompt: `${choice.source}: evolve with ${choice.names.join(' or ')} from your deck`, options };
  }
  if (choice.kind === 'distributeEnergy') {
    const options = distributeTargets(state, player, choice);
    const left = choice.cards.length > 1 ? ` (${choice.cards.length} left)` : '';
    const which = choice.any ? 'one of your Pokémon' : choice.toType ? `one of your ${typeName(choice.toType)} Pokémon` : 'a benched Pokémon';
    return { kind: 'ownPokemon', purpose: 'attach', prompt: `${choice.source}: click ${which} to attach ${lookupCard(state.cards, choice.cards[0]!.defId).name} to${left}`, options };
  }
  if (choice.kind === 'handToDeck') {
    return { kind: 'pickFromHand', prompt: `${choice.source}: ${choice.optional ? 'you may put' : 'put'} a card from your hand on ${choice.bottom ? 'the bottom' : 'top'} of your deck${choice.count && choice.count > 1 ? ` (up to ${choice.count})` : ''}`, options: player.hand, ...(choice.optional && { optional: true }) };
  }
  if (choice.kind === 'rival') {
    const owner = state.players[opponentOfChoice(state, choice)]!;
    const options = owner.deck.filter((c) => choice.looked.includes(c.uid) && !choice.picked.includes(c.uid));
    const left = RIVAL_PICKS - choice.picked.length;
    return { kind: 'pickFromDeck', prompt: `${choice.source}: choose ${left} of these cards to go into your opponent's hand (the others go back into their deck)`, options };
  }
  if (choice.kind === 'beforeAttack') {
    if (choice.question === 'discardOne') return { kind: 'pickFromHand', prompt: `${choice.source}: discard a card from your hand to attack`, options: player.hand };
    if (choice.question === 'plead') return { kind: 'options', prompt: `${choice.source}: your opponent asks if they may draw 2 cards (No: 20 damage to your Active Pokémon)`, labels: ['Yes', 'No'] };
    if (choice.question === 'amazingPlea') {
      const asked = state.players[opponentOfChoice(state, choice)]!.discard.filter((c) => choice.choices.discardUids?.includes(c.uid)).map((c) => lookupCard(state.cards, c.defId).name);
      return { kind: 'options', prompt: `${choice.source}: your opponent asks if they may put ${asked.join(' and ') || 'nothing'} from their discard pile into their hand (No: 80 damage to your Active Pokémon)`, labels: ['Yes', 'No'] };
    }
    if (choice.question === 'guessCoin') return { kind: 'options', prompt: `${choice.source}: your opponent has put a coin down, hidden. Guess which side is up (wrong: 50 damage to your Active Pokémon; right: 20 to theirs)`, labels: ['Heads', 'Tails'] };
    const options = player.hand.filter((c) => !choice.picked.includes(c.uid));
    const so = choice.picked.length ? ` (${choice.picked.length} chosen)` : '';
    return { kind: 'pickFromHand', prompt: `${choice.source}: your opponent is attacking. You may discard 2 cards from your hand for its base damage to be 10${so}; Done: don't`, options, optional: true };
  }
  if (choice.kind === 'powerCancel') {
    const user = state.players[opponentOfChoice(state, choice)]!;
    const source = atTarget(user, choice.target);
    const power = source ? inPlayDef(state.cards, source).power?.name ?? 'a Poké-Power' : 'a Poké-Power';
    if (choice.spray) return { kind: 'pickFromHand', prompt: `${choice.source}: your opponent is using ${power}. You may play Power Spray to prevent all its effects; Done: let it work`, options: player.hand.filter((c) => trainerEffect(c.defId)?.powerSpray), optional: true };
    const so = choice.picked.length ? ` (${choice.picked.length} chosen)` : '';
    return { kind: 'pickFromHand', prompt: `${choice.source}: your opponent is using ${power}. You may discard 2 cards from your hand to prevent all its effects${so}; Done: let it work`, options: player.hand.filter((c) => !choice.picked.includes(c.uid)), optional: true };
  }
  if (choice.kind === 'rps') return { kind: 'options', prompt: `${choice.source}: Rock-Paper-Scissors! ${choice.surpriseFist ? `If the attacking player wins, the attack does ${choice.surpriseFist.more} more damage` : choice.fortunate ? 'The winner draws 3 cards, the loser discards the top 3 cards of their deck' : 'The winner draws up to 6 cards, the loser up to 3'}`, labels: RPS };
  if (choice.kind === 'iceBind') {
    return { kind: 'pickFromHand', prompt: `${choice.source}: discard a card from your hand, or Done: your Active Pokémon is Paralyzed`, options: player.hand, optional: true };
  }
  if (choice.kind === 'handToPrize') {
    return { kind: 'pickFromHand', prompt: `${choice.source}: choose a card from your hand to put face up as a Prize card`, options: player.hand };
  }
  if (choice.kind === 'switchIn') {
    const options = player.bench.flatMap((p, i) => (p ? [i] : []));
    return { kind: 'ownPokemon', purpose: 'switchIn', prompt: `${choice.source}: ${choice.optional ? 'you may click' : 'click'} one of your benched Pokémon to switch in`, options, ...(choice.optional && { optional: true }) };
  }
  if (choice.kind === 'benchDamage') {
    const options: Target[] = [...(choice.orActive && player.active ? (['active'] as const) : []), ...player.bench.flatMap((p, i) => (p ? [i] : []))];
    return { kind: 'ownPokemon', purpose: 'benchDamage', prompt: `${choice.source}: click one of your ${choice.orActive ? '' : 'benched '}Pokémon to take ${choice.amount} damage`, options };
  }
  if (choice.kind === 'discardAttached') {
    const p = atTarget(player, choice.target)!;
    if (choice.toHand) {
      const from = lookupCard(state.cards, p.card.defId).name;
      if (choice.holonReturn) return { kind: 'pickAttached', prompt: `${choice.source}: return an Energy card attached to ${from} to your hand`, options: p.energy.filter((e) => returnable(state.cards, choice, e)) };
      const options = p.energy.filter((e) => returnable(state.cards, choice, e) && discardFits(state.cards, choice, e));
      if (choice.anyEnergy) return { kind: 'pickAttached', prompt: `${choice.source}: return an Energy card from ${from} to your hand${(choice.count ?? 1) > 1 ? ` (${choice.count} left)` : ''}`, options };
      if (choice.optional) {
        const what = (choice.count ?? 1) > 1 ? `up to ${choice.count} basic Energy cards` : 'a basic Energy card';
        return { kind: 'pickAttached', prompt: `${choice.source}: you may return ${what} from ${from} to your hand, one at a time`, options, optional: true };
      }
      return { kind: 'pickAttached', prompt: `${choice.source}: return a basic Energy card from ${from} to your hand`, options };
    }
    const left = (choice.count ?? 1) > 1 ? ` (${choice.count} left)` : '';
    return { kind: 'pickAttached', prompt: `${choice.source}: ${choice.toLostZone ? 'put an Energy card' : 'discard an Energy card from'} ${lookupCard(state.cards, p.card.defId).name}${choice.toLostZone ? ' in the Lost Zone' : ''}${left}`, options: p.energy.filter((e) => discardFits(state.cards, choice, e)) };
  }
  if (choice.kind === 'drawCount') {
    const max = Math.min(choice.max, player.deck.length);
    if (choice.allOrNone) return { kind: 'drawCount', prompt: `${choice.source}: you may draw ${max} card${max === 1 ? '' : 's'}`, max, allOrNone: true };
    return { kind: 'drawCount', prompt: `${choice.source}: draw up to ${choice.max} cards`, max };
  }
  if (choice.kind === 'chainReaction') {
    const name = (c: CardInstance) => lookupCard(state.cards, c.defId).name;
    const options = player.deck.filter((c) => evolvesFromEevee(state.cards, c)).sort((a, b) => name(a).localeCompare(name(b)) || a.uid.localeCompare(b.uid));
    return { kind: 'pickFromDeck', prompt: `${choice.source}: you may evolve Eevee with a card from your deck`, options, optional: true };
  }
  if (choice.kind === 'pickFromTop' && choice.shuffleRest) {
    const options = player.deck.filter((c) => choice.looked.includes(c.uid));
    return { kind: 'pickFromDeck', prompt: `${choice.source}: put one of these cards into your hand; the rest ${choice.toBottom ? 'go on the bottom of your deck' : choice.restOnTop ? 'go back on top of your deck' : 'are shuffled back'}`, options };
  }
  if (choice.kind === 'pickFromTop') {
    const options = player.deck.filter((c) => choice.looked.includes(c.uid));
    const left = choice.take > 1 ? ` (${choice.take} left)` : '';
    if (choice.basicEnergy) {
      const energy = options.filter((c) => topEnergyFits(state.cards, choice, c));
      return { kind: 'pickFromDeck', prompt: `${choice.source}: you may take any of the ${choice.anyEnergy ? '' : 'basic '}Energy cards among the top cards of your deck (shown to your opponent), one at a time; the rest are shuffled back`, options: energy, optional: true };
    }
    if (choice.supporter) return { kind: 'pickFromDeck', prompt: `${choice.source}: you may take a Supporter card (shown to your opponent); the rest are shuffled back`, options: options.filter((c) => !!trainerEffect(c.defId)?.supporter), optional: true };
    if (choice.trainer) {
      const trainers = options.filter((c) => topTrainerFits(state.cards, choice, c));
      const what = choice.take > 1 ? 'any of the Trainer cards (shown to your opponent), one at a time' : 'a Trainer card (shown to your opponent)';
      return { kind: 'pickFromDeck', prompt: `${choice.source}: you may take ${what}; the rest are shuffled back`, options: trainers, optional: true };
    }
    if (choice.pokeNav) {
      return { kind: 'pickFromDeck', prompt: `${choice.source}: you may take a Basic Pokémon, Evolution or Energy card (shown to your opponent); the others go back on top of your deck`, options: options.filter((c) => pokeNavFits(state.cards, c)), optional: true };
    }
    if (choice.master) {
      const pokemon = options.filter((c) => masterFits(state.cards, choice, c));
      // Head Hunt: any of them, shown, the rest discarded.
      if (choice.discardRest) return { kind: 'pickFromDeck', prompt: `${choice.source}: you may take any of the Pokémon (shown to your opponent), one at a time; the rest are discarded`, options: pokemon, optional: true };
      return { kind: 'pickFromDeck', prompt: `${choice.source}: you may take a ${choice.basicNotEx ? 'Basic Pokémon (not a Pokémon-ex or Pokémon-EX)' : 'Basic Pokémon or Evolution card'}; the rest are shuffled back`, options: pokemon, optional: true };
    }
    if (choice.toBench) {
      const room = openBenchSlot(player, state.cards, activeStadium(state)?.card) >= 0;
      return { kind: 'pickFromDeck', prompt: `${choice.source}: you may put any of these Basic Pokémon onto your Bench, one at a time; the rest are shuffled back`, options: room ? options.filter((c) => isBasicPokemon(lookupCard(state.cards, c.defId))) : [], optional: true };
    }
    if (choice.elseDraw) return { kind: 'pickFromDeck', prompt: `${choice.source}: you may put this card into your hand; if not, it's discarded and you draw a card`, options, optional: true };
    return { kind: 'pickFromDeck', prompt: `${choice.source}: put a card into your hand${left}; the rest are discarded`, options };
  }
  if (choice.kind === 'oppHandBasics') {
    const opp = state.players[opponentOfChoice(state, choice)]!;
    const options = openBenchSlot(opp, state.cards, activeStadium(state)?.card) >= 0 ? opp.hand.filter((c) => isBasicPokemon(lookupCard(state.cards, c.defId))) : [];
    if (choice.counters || choice.one) return { kind: 'oppHand', prompt: options.length ? `${choice.source}: put a Basic Pokémon from your opponent's hand onto their Bench${choice.counters ? ` (${choice.counters} damage counters on it)` : ''}` : `${choice.source}: your opponent's hand`, cards: opp.hand, options, optional: !options.length };
    return { kind: 'oppHand', prompt: `${choice.source}: you may put Basic Pokémon from your opponent's hand onto their Bench`, cards: opp.hand, options, optional: true };
  }
  if (choice.kind === 'treaty') {
    return { kind: 'options', prompt: `${choice.source}: your opponent asks you to choose`, labels: ['Each player takes 1 of their Prize cards', 'Your opponent draws a card'] };
  }
  if (choice.kind === 'returnOwn' && choice.evolvedNot) {
    return { kind: 'ownPokemon', purpose: 'return', prompt: `${choice.source}: you may click one of your Evolved Pokémon (not ${choice.evolvedNot}) to return it and its cards to your hand`, options: fanTargets(state.cards, player, choice.evolvedNot), optional: true };
  }
  if (choice.kind === 'returnOwn') {
    return { kind: 'ownPokemon', purpose: 'return', prompt: `${choice.source}: click any of your Pokémon to return it and its cards to your hand, or be done`, options: targetsOf(player), optional: true };
  }
  if (choice.kind === 'secretMission') {
    const hand = state.players[opponentOfChoice(state, choice)]!.hand;
    return { kind: 'oppHand', prompt: `${choice.source}: your opponent's hand`, cards: hand, options: [] };
  }
  if (choice.kind === 'discardDraw') {
    const so = choice.discarded ? ` (${choice.discarded} so far)` : '';
    const many = choice.max ? `up to ${choice.max}` : 'any number of';
    return { kind: 'pickFromHand', prompt: `${choice.source}: discard ${many} cards from your hand, then draw as many${so}`, options: player.hand, optional: true };
  }
  if (choice.kind === 'benchGuard') {
    const damaged = player.bench[choice.target];
    const rhydon = player.bench[choice.guard];
    const who = damaged ? lookupCard(state.cards, damaged.card.defId).name : 'it';
    const guard = rhydon ? lookupCard(state.cards, rhydon.card.defId).name : 'Brock’s Rhydon';
    return { kind: 'options', prompt: `${choice.source}: ${who} was damaged. Do 10 of that damage to ${guard} instead?`, labels: [`Move 10 damage to ${guard}`, `Leave it on ${who}`] };
  }
  if (choice.kind === 'flee' || choice.kind === 'ninjaTrick') {
    const attacker = state.players[opponentOfChoice(state, choice)]!;
    const attack = attacker.active && usableAttacks(attacker.active, state.cards, { discard: attacker.discard, recall: recallsAttacks(state, attacker), bench: attacker.bench, defender: player.active, oppBench: player.bench, stadium: activeStadium(state)?.card ?? null, sides: [attacker, player] })[choice.attackIndex]?.attack.name;
    const options = player.bench.flatMap((p, i) => (p ? [i] : []));
    const prompt =
      choice.kind === 'flee'
        ? `${choice.source}: your opponent is attacking with ${attack ?? 'an attack'}. If it damages Misty's Tentacruel, it switches with the benched Pokémon you click (Done: it stays)`
        : choice.kind === 'ninjaTrick' && choice.forced
          ? `${choice.source}: your opponent is attacking. Click a benched Pokémon to switch with your Active Pokémon first`
          : `${choice.source}: your opponent is attacking with ${attack ?? 'an attack'}. Click a benched Pokémon to switch in first, or Done`;
    return { kind: 'ownPokemon', purpose: 'switchIn', prompt, options, optional: !(choice.kind === 'ninjaTrick' && choice.forced) };
  }
  if (choice.kind === 'protector') {
    const options = player.hand.filter((c) => !choice.picked.includes(c.uid));
    const so = choice.picked.length ? ` (${choice.picked.length} chosen)` : '';
    return { kind: 'pickFromHand', prompt: `${choice.source}: your opponent is attacking. You may choose up to 4 cards to discard if it damages Flygon ex, 10 less damage each${so}; Done when finished`, options, optional: true };
  }
  if (choice.kind === 'borrowedTrainer') {
    const card = state.borrowed?.uid;
    const what = card ? lookupCard(state.cards, player.hand.find((c) => c.uid === card)?.defId ?? '') : null;
    return { kind: 'options', prompt: `${choice.source}: your opponent couldn't play ${what?.name ?? 'a Trainer card'}. You may play it from your hand now`, labels: ["Don't play it"], ...(card && { playable: card }) };
  }
  if (choice.kind === 'attachFromHand') {
    const options = player.hand.filter((c) => attachableFromHand(state.cards, c, choice.type, choice.basic, choice.types));
    const to = choice.anyTarget ? 'your Pokémon' : choice.target === undefined || choice.target === 'active' ? 'your Active Pokémon' : cardName(state, player.bench[choice.target]!.card);
    return { kind: 'pickFromHand', prompt: `${choice.source}: you may attach up to ${choice.count} ${choice.type ? `${typeName(choice.type)} ` : ''}Energy card${choice.count === 1 ? '' : 's'} from your hand to ${to}`, options, optional: true };
  }
  if (choice.kind === 'removeEach' || choice.kind === 'drainEnergy') {
    const opp = state.players[opponentOfChoice(state, choice)]!;
    const target = choice.kind === 'drainEnergy' ? 'active' : choice.targets[0]!;
    const p = atTarget(opp, target)!;
    const what =
      choice.kind === 'removeEach' && choice.toHand
        ? "return an Energy card to your opponent's hand from their"
        : choice.kind === 'removeEach' && choice.toDeck
          ? "shuffle an Energy card into your opponent's deck from their"
          : choice.kind === 'removeEach' && choice.toBottom
          ? "put an Energy card on the bottom of your opponent's deck from their"
          : choice.kind === 'removeEach' && choice.toLostZone
          ? "put an Energy card in the Lost Zone from your opponent's"
          : "discard an Energy card from your opponent's";
    return { kind: 'pickAttached', prompt: `${choice.source}: ${what} ${lookupCard(state.cards, p.card.defId).name}`, options: p.energy.filter((e) => !e.provides && (choice.kind !== 'removeEach' || ((!choice.onlySpecial || isSpecialEnergy(state.cards, e)) && (!choice.types || discardFits(state.cards, { types: choice.types }, e)) && (choice.toHand || choice.toDeck || choice.toBottom || choice.toLostZone || !energyKept(opp, [opp, state.players[choice.player]!], state.cards, p, e))))) };
  }
  if (choice.kind === 'lunarPower') {
    if (!choice.card) {
      const options = player.deck.filter((c) => lunarTargets(state.cards, player, c).length).sort((a, b) => cardName(state, a).localeCompare(cardName(state, b)) || a.uid.localeCompare(b.uid));
      return { kind: 'pickFromDeck', prompt: `${choice.source}: take a card from your deck that evolves from one of your benched Pokémon`, options };
    }
    return { kind: 'ownPokemon', purpose: 'attach', prompt: `${choice.source}: click the benched Pokémon to evolve into ${cardName(state, choice.card)}`, options: lunarTargets(state.cards, player, choice.card) };
  }
  if (choice.kind === 'soakUp') {
    const options = targetsOf(player).filter((t) => t !== choice.to && atTarget(player, t)!.energy.some((e) => isEnergyCardOfType(state.cards, e, 'grass')));
    return { kind: 'ownPokemon', purpose: 'attach', prompt: `${choice.source}: click another of your Pokémon to take a second Grass Energy card from, or Done`, options, optional: true };
  }
  if (choice.kind === 'mistysWish') {
    if (choice.step === 'prize') return { kind: 'options', prompt: `${choice.source}: look at which Prize card?`, labels: player.prizes.map((_, i) => `Prize ${i + 1}`) };
    if (choice.step === 'ask') return { kind: 'options', prompt: `${choice.source}: your opponent looked at 1 of their Prize cards and asks to switch it with a card from their hand`, labels: ['Let them switch', 'Decline (they draw a card)'] };
    return { kind: 'pickFromHand', prompt: `${choice.source}: choose a card from your hand to switch with the Prize card`, options: player.hand };
  }
  if (choice.kind === 'guess') return { kind: 'options', prompt: choice.source, labels: choice.labels };
  if (choice.kind === 'lookOppHand') return { kind: 'oppHand', prompt: `${choice.source}: your opponent's hand`, cards: state.players[opponentOfChoice(state, choice)]!.hand, options: [] };
  if (choice.kind === 'lookOppDeck' && choice.prizes) {
    const whose = choice.own ? 'your' : "your opponent's";
    const pile = state.players[choice.own ? choice.player : opponentOfChoice(state, choice)]!.prizes;
    if (pickingPrizes(choice, pile)) {
      const labels = unpickedPrizes(choice, pile).map((i) => `Prize ${i + 1}`);
      if (!choice.picked?.length) return { kind: 'options', prompt: `${choice.source}: look at which of ${whose} Prize cards?`, labels };
      return { kind: 'options', prompt: `${choice.source}: look at another of ${whose} Prize cards?`, labels: [...labels, 'Only that one'] };
    }
    const cards = choice.looking ? choice.picked!.map((i) => pile[i]!) : pile.slice(0, choice.count);
    return { kind: 'oppHand', prompt: `${choice.source}: ${cards.length} of ${whose} Prize cards (they stay where they are)`, cards, options: [] };
  }
  if (choice.kind === 'lookOppDeck' && choice.mayShuffle === 'ask') {
    if (choice.own) return { kind: 'options', prompt: `${choice.source}: shuffle your deck?`, labels: ['Shuffle your deck', 'Leave it'] };
    return { kind: 'options', prompt: `${choice.source}: have your opponent shuffle their deck?`, labels: ['Shuffle their deck', 'Leave it'] };
  }
  if (choice.kind === 'lookOppDeck') {
    const cards = state.players[choice.own ? choice.player : opponentOfChoice(state, choice)]!.deck.slice(0, choice.count);
    return { kind: 'oppHand', prompt: `${choice.source}: the top ${cards.length} cards of ${choice.own ? 'your' : "your opponent's"} deck, top first (they go back in this order)`, cards, options: [] };
  }
  if (choice.kind === 'engage') {
    const who = choice.then ? 'Your opponent played Unown E. You may' : 'You may';
    return { kind: 'options', prompt: `${choice.source}: ${who} shuffle your hand into your deck and draw 4 cards`, labels: ['Shuffle and draw 4', 'Keep your hand'] };
  }
  if (choice.kind === 'fuchsia') {
    const options = targetsOf(player).filter((t) => cardName(state, atTarget(player, t)!.card).includes('Koga'));
    return { kind: 'ownPokemon', purpose: 'return', prompt: `${choice.source}: you may click a Pokémon with Koga in its name to shuffle it and its cards into your deck`, options, optional: true };
  }
  if (choice.kind === 'saffron') return { kind: 'ownPokemon', purpose: 'return', prompt: `${choice.source}: click a Pokémon with Sabrina in its name to return a basic Energy card from`, options: saffronTargets(state.cards, player) };
  if (choice.kind === 'psychicControl') {
    const opp = state.players[opponentOfChoice(state, choice)]!;
    return { kind: 'pickFromDiscard', prompt: `${choice.source}: choose a Trainer card in your opponent's discard pile to use as if it were in your hand`, options: opp.discard.filter((c) => controllable(state.cards, c)) };
  }
  if (choice.kind === 'reflip') {
    return { kind: 'options', prompt: `${choice.source}: re-flip all of the attack's coins?`, labels: ['Keep the flips', 'Re-flip the coins'] };
  }
  if (choice.kind === 'narrowGym') {
    const options = player.bench.flatMap((p, i) => (p ? [i] : []));
    if (choice.discard) return { kind: 'ownPokemon', purpose: 'return', prompt: `${choice.source}: no more than ${choice.limit} benched Pokémon. Click one to discard it and its cards`, options };
    if (choice.toDeck) return { kind: 'ownPokemon', purpose: 'return', prompt: `${choice.source}: keep ${choice.limit} Benched Pokémon. Click one to shuffle it and its cards into your deck`, options };
    // Scoop-Up Block (the opponent's): not one with damage counters into the hand.
    const returnable = options.filter((i) => !scoopUpBlocked(state, player, player.bench[i]));
    if (choice.returnOne) return { kind: 'ownPokemon', purpose: 'return', prompt: `${choice.source}: click one of your Benched Pokémon to return it and its cards to your hand`, options: returnable };
    return { kind: 'ownPokemon', purpose: 'return', prompt: `${choice.source}: no more than 4 benched Pokémon. Click one to return it and its cards to your hand`, options: returnable };
  }
  if (choice.kind === 'quiz') {
    return { kind: 'options', prompt: `${choice.source}: your opponent put ${lookupCard(state.cards, choice.card.defId).name} face down. How long is it?`, labels: choice.lengths };
  }
  if (choice.kind === 'sleightOfHand') {
    return { kind: 'pickFromHand', prompt: `${choice.source}: put up to ${3 - choice.moved} more cards from your hand on top of your deck, then take as many basic Energy cards from it`, options: player.hand, optional: true };
  }
  const deck = state.players[choice.player]!.deck;
  const name = (c: CardInstance) => lookupCard(state.cards, c.defId).name;
  const options = deck.filter((c) => deckFilter(state.cards, choice, c, !!state.players[choice.player]?.holonVeil)).sort((a, b) => name(a).localeCompare(name(b)) || a.uid.localeCompare(b.uid));
  const what =
    choice.filter === 'basicNamed'
      ? `a Basic Pokémon named ${[choice.name].flat().join(' or ')}`
      : choice.filter === 'basicType'
        ? `a ${typeName(choice.type!)} Basic Pokémon`
      : choice.filter === 'basicEnergy'
        ? 'a basic Energy card'
      : choice.filter === 'energyType'
        ? `a ${typeName(choice.type!)} Energy card`
      : choice.filter === 'baby'
        ? 'a Baby Pokémon'
      : choice.filter === 'basic'
        ? 'a Basic Pokémon'
      : choice.filter === 'basicOrBasicEnergy'
        ? 'a Basic Pokémon or basic Energy card'
      : choice.filter === 'levelUp'
        ? 'a Pokémon LV.X'
      : choice.filter === 'fossilCard'
        ? 'Helix Fossil, Dome Fossil or Old Amber'
      : choice.filter === 'basicSP'
        ? 'a Basic Pokémon SP'
      : choice.filter === 'pokemonSP'
        ? 'a Pokémon SP'
      : choice.filter === 'nameIncludes'
        ? `a ${[choice.name].flat().join(' or ')}`
      : choice.filter === 'teamPlasma'
        ? 'a Team Plasma card'
      : choice.filter === 'plasmaPokemon'
        ? 'a Team Plasma Pokémon'
      : choice.filter === 'stage2'
        ? 'a Stage 2 Pokémon'
      : choice.filter === 'invention'
        ? "a Trainer card with Team Galactic's Invention in its name"
      : choice.filter === 'stadiumOrInvention'
        ? "a Stadium card or a Trainer card with Team Galactic's Invention in its name"
      : choice.filter === 'notLevelUp'
        ? 'a Pokémon (not a Pokémon LV.X)'
      : choice.filter === 'basicTypes'
        ? `a ${(choice.types ?? []).map((t) => typeName(t)).join(' or ')} Basic Pokémon`
      : choice.filter === 'basicNotBaby'
        ? 'a Basic Pokémon (not a Baby Pokémon)'
      : choice.filter === 'energy'
        ? 'an Energy card'
      : choice.filter === 'toolOrMachine'
        ? 'a Pokémon Tool or Technical Machine card'
      : choice.filter === 'evolution'
        ? 'an Evolution card'
      : choice.filter === 'darkEvolution'
        ? 'an Evolution card with Dark in its name'
      : choice.filter === 'named'
        ? `any of ${[choice.name].flat().join(', ')}`
      : choice.filter === 'ownerBasic'
        ? `a Basic Pokémon with ${choice.name} in its name`
      : choice.filter === 'ownerBasicOrEnergy'
        ? `a Basic Pokémon with ${choice.name} in its name or a basic Energy card`
      : choice.filter === 'basicTypeOrOwner'
        ? `a ${typeName(choice.type!)} Basic Pokémon or a Basic Pokémon with ${choice.name} in its name`
      : choice.filter === 'ownerPokemon'
        ? `a Basic Pokémon or Evolution card with ${choice.name} in its name`
      : choice.filter === 'trainer'
        ? 'a Trainer card'
      : choice.filter === 'trainerNamed'
        ? `the Trainer card ${choice.name}`
      : choice.filter === 'pokemonNotNamed'
        ? `a Basic Pokémon or Evolution card not named ${choice.name}`
      : choice.filter === 'evolvesFrom'
        ? `a card that evolves from ${choice.name}`
      : choice.filter === 'tool'
        ? 'a Pokémon Tool card'
      : choice.filter === 'supporter'
        ? 'a Supporter card'
      : choice.filter === 'supporterOrStadium'
        ? 'a Supporter or Stadium card'
      : choice.filter === 'ballTrainer'
        ? 'a Trainer card with Ball in its name'
      : choice.filter === 'pokemonType'
        ? `a Baby, Basic or Evolution card of the ${typeName(choice.type!)} type`
      : choice.filter === 'resistanceType'
        ? `a Pokémon with ${typeName(choice.type!)} Resistance`
      : choice.filter === 'darkOrRockets'
        ? "a Pokémon with Dark or Rocket's in its name"
      : choice.filter === 'basicMaxHp'
        ? `a Basic Pokémon with ${choice.maxHp} HP or less`
      : choice.filter === 'pokemonMaxHp'
        ? `a Pokémon with ${choice.maxHp} HP or less`
      : choice.filter === 'minRetreat'
        ? choice.maxRetreat === choice.minRetreat ? `a Pokémon with a Retreat Cost of exactly ${choice.minRetreat}` : `a Pokémon with a Retreat Cost of ${choice.minRetreat} or more`
      : choice.filter === 'metalOrDelta'
        ? 'a Metal Energy card or a δ Pokémon card'
      : choice.filter === 'holonSupporter'
        ? 'a Supporter card with Holon in its name'
      : choice.filter === 'deltaPokemon'
        ? 'a Pokémon with δ on its card'
      : choice.filter === 'pokemonEx'
        ? 'a Pokémon-ex'
      : choice.filter === 'trainerNotSupporter'
        ? 'a Trainer card (not a Supporter card)'
      : choice.filter === 'item'
        ? 'an Item card'
      : choice.filter === 'specialEnergy'
        ? 'a Special Energy card'
      : choice.filter === 'restored'
        ? 'a Restored Pokémon'
      : choice.filter === 'pokemonGX'
        ? 'a Pokémon-GX'
      : choice.filter === 'gxOrEX'
        ? `a ${(choice.types ?? []).map(typeName).join(' or ')} Pokémon-GX or Pokémon-EX`
      : choice.filter === 'tagTeam'
        ? 'a TAG TEAM card'
      : choice.filter === 'ultraBeast'
        ? 'an Ultra Beast'
      : choice.filter === 'pokemonTypes'
        ? `a ${(choice.types ?? []).map(typeName).join(' or ')} Pokémon`
      : choice.filter === 'pokemonEXExcept'
        ? `a Pokémon-EX (not ${choice.name})`
      : choice.filter === 'typedEnergy'
        ? `a ${typeName(choice.type!)} Energy card`
      : choice.filter === 'stadium'
        ? 'a Stadium card'
      : choice.filter === 'basicTypeOrEnergy'
        ? `a Basic ${typeName(choice.type!)} Pokémon or ${typeName(choice.type!)} Energy card`
      : choice.filter === 'fossil'
        ? 'a Trainer card with Fossil in its name, or an Evolution card that evolves from a Fossil'
      : choice.filter === 'typesNotEx'
        ? `a ${(choice.types ?? []).map(typeName).join(' or ')} Pokémon (not a Pokémon-ex)`
      : choice.filter === 'attackNamed'
        ? `a Pokémon with the ${choice.name} attack`
      : choice.filter === 'pokemonNotGXorEX'
        ? 'a Pokémon (not a Pokémon-GX or Pokémon-EX)'
      : choice.filter === 'typedEnergies'
        ? `a ${(choice.types ?? []).map(typeName).join(' or ')} Energy card`
        : choice.filter === 'pokemon'
          ? 'a Basic Pokémon or Evolution card'
          : 'any card';
  const more = (choice.count ?? 1) > 1 ? ` (up to ${choice.count} more)` : '';
  const prompt = choice.toBench ? `${choice.source}: put ${what} from your deck onto your Bench${more}` : `${choice.source}: take ${what} from your deck${more}`;
  return { kind: 'pickFromDeck', prompt, options, ...(choice.optional && { optional: true }) };
}

/** Rock-Paper-Scissors' hands (Team Galactic's Wager), by answer. */
const RPS = ['Rock', 'Paper', 'Scissors'];

/** How many of the cards Rival shows go into the hand. */
export const RIVAL_PICKS = 3;

/** Rival: the cards picked go from the top of the deck into the hand, and the deck is shuffled. */
export function rivalHand(state: GameState, owner: PlayerState, uids: string[], source: string) {
  const cards = owner.deck.filter((c) => uids.includes(c.uid));
  owner.deck = owner.deck.filter((c) => !uids.includes(c.uid));
  owner.hand.push(...cards);
  [owner.deck, state.rngState] = shuffle(owner.deck, state.rngState);
  addLog(state, `${source}: put ${cards.map((c) => lookupCard(state.cards, c.defId).name).join(', ') || 'nothing'} into the hand and shuffled the deck.`, owner.id);
}

/** The other player from the one choosing. */
const opponentOfChoice = (state: GameState, choice: PendingChoice) => opponentOf(state, choice.player);

/**
 * Challenge!: `player` puts any number of Basic Pokémon from their deck onto their Bench (unless it's full or they have
 * none), then `then` does the same.
 */
function challengeSearch(state: GameState, player: PlayerState, source: string, then?: PlayerId) {
  const room = benchRoom(player, state.cards, activeStadium(state)?.card);
  if (room && player.deck.some((c) => isBasicPokemon(lookupCard(state.cards, c.defId)))) {
    state.pendingChoice = { player: player.id, source, kind: 'pickFromDeck', filter: 'basic', toBench: true, optional: true, count: room, ...(then && { then }) };
  } else if (then) challengeSearch(state, state.players[then]!, source);
}

/** Whether a deck card can be picked in this search. */
const deckFilter = (cards: CardLibrary, choice: Extract<PendingChoice, { kind: 'pickFromDeck' }>, c: CardInstance, veiled = false) => {
  const d = lookupCard(cards, c.defId);
  // A named Pokémon's variants count too (agreed: Team Aqua's Seviper, Dark Golbat…), never a Pokémon-ex.
  const named = (name: string) => [choice.name].flat().some((n) => namesMatch(name, n!));
  if (choice.filter === 'basicNamed') return isBasicPokemon(d) && named(d.name);
  if (choice.filter === 'basicType') return isBasicPokemon(d) && hasType(d, choice.type!);
  if (choice.distinct === 'name' && choice.taken?.includes(d.name)) return false;
  if (choice.distinct === 'type' && d.kind === 'pokemon' && choice.taken?.includes(d.type)) return false;
  if (choice.filter === 'basicEnergy') return isBasicEnergy(d) && !(choice.distinct === 'type' && d.kind === 'energy' && choice.taken?.includes(d.energyType));
  if (choice.filter === 'energyType') return isBasicEnergy(d) && d.kind === 'energy' && d.energyType === choice.type;
  if (choice.filter === 'baby') return isPokemonCard(d) && !!d.baby;
  if (choice.filter === 'basic') return isBasicPokemon(d);
  if (choice.filter === 'basicOrBasicEnergy') return isBasicPokemon(d) || isBasicEnergy(d);
  if (choice.filter === 'levelUp') return isPokemonCard(d) && d.stage === 'levelUp';
  if (choice.filter === 'fossilCard') return FOSSIL_NAMES.includes(d.name);
  if (choice.filter === 'notLevelUp') return isPokemonCard(d) && d.stage !== 'levelUp';
  if (choice.filter === 'basicSP') return isBasicPokemon(d) && isPokemonSP(d.name);
  if (choice.filter === 'pokemonSP') return isPokemonCard(d) && isPokemonSP(d.name);
  if (choice.filter === 'nameIncludes') return isPokemonCard(d) && [choice.name].flat().some((n) => !!n && d.name.includes(n));
  if (choice.filter === 'teamPlasma') return !!d.teamPlasma;
  if (choice.filter === 'plasmaPokemon') return isPokemonCard(d) && !!d.teamPlasma;
  if (choice.filter === 'stage2') return isPokemonCard(d) && d.stage === 'stage2';
  if (choice.filter === 'invention') return isTrainerCard(d) && isInvention(d.name);
  if (choice.filter === 'stadiumOrInvention') return d.kind === 'trainer' && (!!trainerEffect(c.defId)?.stadium || isInvention(d.name));
  if (choice.filter === 'basicTypes') return isBasicPokemon(d) && (choice.types ?? []).some((t) => hasType(d, t));
  if (choice.filter === 'basicNotBaby') return isBasicPokemon(d) && d.kind === 'pokemon' && !d.baby;
  if (choice.filter === 'evolution') return isPokemonCard(d) && d.stage !== 'basic';
  if (choice.filter === 'darkEvolution') return isPokemonCard(d) && d.stage !== 'basic' && /\bDark\b/.test(d.name);
  if (choice.filter === 'named') return isPokemonCard(d) && (named(d.name) || (!!choice.orBasic && isBasicPokemon(d)));
  if (choice.filter === 'ownerBasic') return isBasicPokemon(d) && d.name.includes(String(choice.name));
  if (choice.filter === 'ownerBasicOrEnergy') return (isBasicPokemon(d) && d.name.includes(String(choice.name))) || isBasicEnergy(d);
  if (choice.filter === 'basicTypeOrOwner') return isBasicPokemon(d) && ((d.kind === 'pokemon' && hasType(d, choice.type!)) || d.name.includes(String(choice.name)));
  if (choice.filter === 'ownerPokemon') return isPokemonCard(d) && d.name.includes(String(choice.name));
  if (choice.filter === 'trainer') return isTrainerCard(d);
  if (choice.filter === 'trainerNamed') return isTrainerCard(d) && d.name === choice.name;
  if (choice.filter === 'pokemonNotNamed') return isPokemonCard(d) && d.name !== choice.name;
  if (choice.filter === 'evolvesFrom') return d.kind === 'pokemon' && !d.trainerText && evolvesFromName(d, String(choice.name));
  if (choice.filter === 'tool') return d.kind === 'trainer' && !!trainerEffect(c.defId)?.tool && !(choice.toolTo !== undefined && trainerEffect(c.defId)?.hyperGear);
  if (choice.filter === 'energy') return d.kind === 'energy';
  if (choice.filter === 'toolOrMachine') return d.kind === 'trainer' && (!!trainerEffect(c.defId)?.tool || !!trainerEffect(c.defId)?.technicalMachine);
  if (choice.filter === 'supporter') return d.kind === 'trainer' && !!trainerEffect(c.defId)?.supporter;
  if (choice.filter === 'supporterOrStadium') return d.kind === 'trainer' && (!!trainerEffect(c.defId)?.supporter || !!trainerEffect(c.defId)?.stadium);
  if (choice.filter === 'item') return isItemCard(cards, c);
  if (choice.filter === 'ballTrainer') return isTrainerCard(d) && /\bBall\b/.test(d.name);
  if (choice.filter === 'pokemonType') return isPokemonCard(d) && d.kind === 'pokemon' && hasType(d, choice.type!);
  // Chirp: a Pokémon with Resistance to the type (a second printed Resistance counts).
  if (choice.filter === 'resistanceType') return isPokemonCard(d) && d.kind === 'pokemon' && (d.resistance?.type === choice.type || !!d.moreResistance?.includes(choice.type!));
  // Snatch and Run: a Pokémon Tool or Rocket's Secret Machine. Celio's Network, Great Ball: not a Pokémon-ex. Darkness
  // Navigation: an Energy card with one of the names.
  if (choice.filter === 'toolOrSecret') return d.kind === 'trainer' && (!!trainerEffect(c.defId)?.tool || !!trainerEffect(c.defId)?.secretMachine);
  if (choice.filter === 'pokemonNotEx') return isPokemonCard(d) && d.kind === 'pokemon' && !d.trainerText && !d.ex;
  if (choice.filter === 'basicNotEx') return isBasicPokemon(d) && d.kind === 'pokemon' && !d.ex;
  if (choice.filter === 'energyNamed') return d.kind === 'energy' && [choice.name].flat().includes(d.name);
  // Night Cry: a Pokémon with Dark or Rocket's in its name. Holon Mentor: a Basic Pokémon with at most `maxHp` HP. Holon
  // Researcher: a Metal Energy card (basic or Special) or a δ Pokémon card. Holon Transceiver: a Supporter with Holon in
  // its name. Cry for Help: a Pokémon of one of `types`, not a Pokémon-ex.
  if (choice.filter === 'darkOrRockets') return isPokemonCard(d) && d.kind === 'pokemon' && !d.trainerText && /\bDark\b|\bRocket's\b/.test(d.name);
  if (choice.filter === 'basicMaxHp') return isBasicPokemon(d) && d.kind === 'pokemon' && d.hp <= (choice.maxHp ?? 0);
  // Level Ball, Heavy Ball: a Pokémon card by its printed HP or Retreat Cost.
  if (choice.filter === 'pokemonMaxHp') return isPokemonCard(d) && d.kind === 'pokemon' && d.hp <= (choice.maxHp ?? 0);
  if (choice.filter === 'minRetreat') return isPokemonCard(d) && d.kind === 'pokemon' && (d.retreatCost ?? 0) >= (choice.minRetreat ?? 0) && (choice.maxRetreat === undefined || (d.retreatCost ?? 0) <= choice.maxRetreat);
  if (choice.filter === 'metalOrDelta') return (d.kind === 'energy' && !d.anyType && d.energyType === 'metal') || isDeltaCard(d, veiled);
  if (choice.filter === 'holonSupporter') return d.kind === 'trainer' && !!trainerEffect(c.defId)?.supporter && d.name.includes('Holon');
  if (choice.filter === 'deltaPokemon') return isDeltaCard(d, veiled);
  // Extra Call: a Pokémon-ex. Moon Guidance: a Trainer card but a Supporter.
  if (choice.filter === 'pokemonEx') return isPokemonCard(d) && d.kind === 'pokemon' && !!d.ex;
  if (choice.filter === 'trainerNotSupporter') return isTrainerCard(d) && !trainerEffect(c.defId)?.supporter;
  if (choice.filter === 'specialEnergy') return d.kind === 'energy' && isSpecialEnergy(cards, c);
  // Scoundrel Ring: a Pokémon-EX (a Mega Evolution too) not named `name`.
  if (choice.filter === 'pokemonEXExcept') return d.kind === 'pokemon' && !d.trainerText && !!d.pokemonEX && d.name !== choice.name;
  if (choice.filter === 'basicEX') return isBasicPokemon(d) && d.kind === 'pokemon' && !!d.pokemonEX;
  if (choice.filter === 'basicNotEX') return isBasicPokemon(d) && d.kind === 'pokemon' && !d.pokemonEX;
  if (choice.filter === 'restored') return d.kind === 'pokemon' && !d.trainerText && !!d.restored;
  if (choice.filter === 'pokemonGX') return d.kind === 'pokemon' && !d.trainerText && !!d.pokemonGX;
  if (choice.filter === 'ultraBeast') return d.kind === 'pokemon' && !d.trainerText && !!d.ultraBeast;
  if (choice.filter === 'pokemonTypes') return d.kind === 'pokemon' && !d.trainerText && (choice.types ?? []).some((t) => hasType(d, t));
  if (choice.filter === 'ballItem') return isItemCard(cards, c) && /\bBall\b/.test(d.name);
  if (choice.filter === 'prismStar') return isPrismStar(d);
  if (choice.filter === 'attackNamed') return d.kind === 'pokemon' && !d.trainerText && d.attacks.some((a) => a.name === choice.name);
  if (choice.filter === 'pokemonNotGXorEX') return d.kind === 'pokemon' && !d.trainerText && !d.pokemonGX && !d.pokemonEX;
  if (choice.filter === 'typedEnergies') return d.kind === 'energy' && !d.anyType && (choice.types ?? []).includes(d.energyType);
  if (choice.filter === 'basicTypeOrEnergy') return (isBasicPokemon(d) && hasType(d, choice.type!)) || (d.kind === 'energy' && !d.anyType && d.energyType === choice.type);
  if (choice.filter === 'gxOrEX') return d.kind === 'pokemon' && !d.trainerText && (!!d.pokemonGX || !!d.pokemonEX) && (choice.types ?? []).some((t) => hasType(d, t));
  // Tag Call, Dual Calling: a TAG TEAM card (a TAG TEAM Pokémon-GX, or a TAG TEAM Supporter: TrainerEffect's `tagTeam`).
  if (choice.filter === 'tagTeam') return (d.kind === 'pokemon' && !d.trainerText && !!d.tagTeam) || !!trainerEffect(c.defId)?.tagTeam;
  // "A Lightning Energy card": basic or Special of the type (as energyCardOf, agreed for the EX sets). A Stadium card (Spacial Rend).
  if (choice.filter === 'typedEnergy') return d.kind === 'energy' && !d.anyType && d.energyType === choice.type;
  if (choice.filter === 'stadium') return d.kind === 'trainer' && !!trainerEffect(c.defId)?.stadium;
  if (choice.filter === 'fossil') return fossilCard(cards, c);
  if (choice.filter === 'typesNotEx') return isPokemonCard(d) && d.kind === 'pokemon' && !d.trainerText && !d.ex && (choice.types ?? []).some((t) => hasType(d, t));
  return choice.filter === 'any' || (d.kind === 'pokemon' && !d.trainerText);
};

const discardOptions = (cards: CardLibrary, player: PlayerState, choice: Extract<PendingChoice, { kind: 'pickFromDiscard' }>) =>
  player.discard.filter((c) => c.uid !== choice.excludeUid && (!choice.filter || (choice.filter === 'pokemon' ? isPokemonCard(lookupCard(cards, c.defId)) : choice.filter === 'item' ? isItemCard(cards, c) : isTrainerCard(lookupCard(cards, c.defId)))));

/** Whether a card in the opponent's hand can be chosen (Sneak Attack: a Trainer card; Carry Off: a Pokémon card; Sudden Swipe: an Energy card). */
const oppHandFits = (cards: CardLibrary, choice: Extract<PendingChoice, { kind: 'oppHandTrainer' }>, c: CardInstance) => {
  const d = lookupCard(cards, c.defId);
  if (choice.filter === 'supporter') return d.kind === 'trainer' && !!trainerEffect(c.defId)?.supporter;
  if (choice.filter === 'item') return isItemCard(cards, c);
  return choice.any || (choice.filter === 'pokemon' ? isPokemonCard(d) : choice.filter === 'energy' ? d.kind === 'energy' : isTrainerCard(d));
};

/** Forecast: the Stadium cards in the deck that can be played (agreed: not one with the same name as the Stadium in play). */
const deckStadiums = (state: GameState, player: PlayerState) => {
  const inPlay = stadiumInPlayName(state);
  return player.deck.filter((c) => !!trainerEffect(c.defId)?.stadium && lookupCard(state.cards, c.defId).name !== inPlay);
};

/** Whether a card in the discard pile can go back into the deck (Fish Out: a Pokémon card; Energy Recycle: a basic Energy card). */
const toDeckFits = (cards: CardLibrary, choice: Extract<PendingChoice, { kind: 'discardToDeck' }>, c: CardInstance) =>
  choice.filter === 'any'
    ? true
    : choice.filter === 'basicEnergy'
    ? isBasicEnergy(lookupCard(cards, c.defId))
    : choice.filter === 'pokemonOrSupporter'
      ? isPokemonCard(lookupCard(cards, c.defId)) || !!trainerEffect(c.defId)?.supporter
      : choice.filter === 'pokemonOrBasicEnergy'
        ? isPokemonCard(lookupCard(cards, c.defId)) || isBasicEnergy(lookupCard(cards, c.defId))
      : choice.filter === 'tool'
        ? !!trainerEffect(c.defId)?.tool
      : choice.filter === 'supporter'
        ? lookupCard(cards, c.defId).kind === 'trainer' && !!trainerEffect(c.defId)?.supporter
      : choice.filter === 'pokemonNoLvxOrBasicEnergy'
        ? (isPokemonCard(lookupCard(cards, c.defId)) && lookupCard(cards, c.defId).kind === 'pokemon' && (lookupCard(cards, c.defId) as PokemonCardDef).stage !== 'levelUp') || isBasicEnergy(lookupCard(cards, c.defId))
        : isPokemonCard(lookupCard(cards, c.defId));

/** Draws until the hand has `size` cards (Cosmic Power). */
function drawUpTo(state: GameState, me: PlayerState, size: number, source: string) {
  const drawn = me.deck.splice(0, Math.max(0, size - me.hand.length));
  me.hand.push(...drawn);
  addLog(state, `${source}: drew ${drawn.length} card${drawn.length === 1 ? '' : 's'}.`, me.id);
}

/** A Special Condition by its label, and the other way round (Psychic Shift, Miracle Aroma). */
const CONDITION_OF: Record<string, 'asleep' | 'burned' | 'poisoned' | 'confused' | 'paralyzed'> = { Asleep: 'asleep', Burned: 'burned', Poisoned: 'poisoned', Confused: 'confused', Paralyzed: 'paralyzed' };
const CONDITION_LABEL = { asleep: 'Asleep', burned: 'Burned', poisoned: 'Poisoned', confused: 'Confused', paralyzed: 'Paralyzed' } as const;

const SKYRIDGE_KINDS = ['mayUse', 'attachFromDiscard', 'discardToBench', 'moveAttached', 'energyAnyWay', 'oracle', 'bottomPick', 'evolveFromHand', 'mysteryZone', 'placeCounters', 'discardFromHand', 'supernatural', 'energyGrounding', 'castform', 'shiftEnergy', 'vineTease', 'removeCondition', 'chooseCondition', 'nod', 'timeWalk', 'energyLink', 'marley', 'rammingStrike', 'lostCyclone', 'looker', 'waterRescue', 'antiqueMagic', 'moveCounters', 'researchRecord', 'legendPick', 'darknessRestore', 'returnEnergy', 'oppBenchPick', 'blissful', 'deltaSwitch', 'handToBench', 'ownCounters', 'pealTarget', 'cursedEyes', 'skillHack', 'stadiumFacing', 'gladion', 'redCard', 'wishUponAStar', 'sandyFear', 'hiker', 'ingoEmmet'] as const;

/** A pending choice Skyridge's cards add (skyridgeView, resolveSkyridge). */
type SkyridgeChoice = Extract<PendingChoice, { kind: (typeof SKYRIDGE_KINDS)[number] }>;

const isSkyridge = (choice: PendingChoice): choice is SkyridgeChoice => (SKYRIDGE_KINDS as readonly string[]).includes(choice.kind);

/** Investigate: the player is still picking which Prize cards to look at (there are more than it looks at). */
const pickingPrizes = (choice: Extract<PendingChoice, { kind: 'lookOppDeck' }>, pile: CardInstance[]) => !choice.looking && pile.length > choice.count;
/** Investigate: the indexes of the Prize cards not picked yet. */
const unpickedPrizes = (choice: Extract<PendingChoice, { kind: 'lookOppDeck' }>, pile: CardInstance[]) => pile.flatMap((_, i) => (choice.picked?.includes(i) ? [] : [i]));

/** A card PokéNav can take: a Basic Pokémon, Evolution or Energy card. */
const pokeNavFits = (cards: CardLibrary, c: CardInstance) => {
  const d = lookupCard(cards, c.defId);
  return (d.kind === 'pokemon' && !d.trainerText) || d.kind === 'energy';
};

/** A card Skill Hack can copy an attack of: a Basic Pokémon or Evolution card with an attack. */
export const skillHackFits = (cards: CardLibrary, c: CardInstance, nonGX = false) => {
  const d = lookupCard(cards, c.defId);
  return d.kind === 'pokemon' && !d.trainerText && hackable(d.attacks, nonGX).length > 0;
};

/** The attacks Skill Hack may copy of a card: every one, or (Hypnotic Reign) those that aren't GX attacks. */
const hackable = (attacks: readonly Attack[], nonGX: boolean) => (nonGX ? attacks.filter((a) => !isGXAttack(a)) : attacks);

/** Slice Off: the opponent's Pokémon with a Special Energy card attached, but one with θ Stop. */
const specialEnergyTargets = (state: GameState, opp: PlayerState) => targetsOf(opp).filter((t) => {
  const p = atTarget(opp, t)!;
  return p.energy.some((e) => isSpecialEnergy(state.cards, e)) && !thetaStop(state.cards, p);
});

/** Basic Energy cards in the discard pile. */
const basicEnergyIn = (cards: CardLibrary, pile: CardInstance[]) => pile.filter((c) => isBasicEnergy(lookupCard(cards, c.defId)));

/**
 * Streaming Mantle: each of `players` in turn shuffles 3 basic Energy cards from their discard pile into their deck: all of
 * them with 3 or fewer, otherwise the player picks which (agreed), and the next one goes after.
 */
function mantleEnergy(state: GameState, players: PlayerState[], source: string) {
  for (const [i, player] of players.entries()) {
    const basic = basicEnergyIn(state.cards, player.discard);
    if (basic.length > 3) {
      const next = players[i + 1];
      state.pendingChoice = { player: player.id, source, kind: 'discardToDeck', count: 3, of: 3, filter: 'basicEnergy', ...(next && { then: next.id }) };
      return;
    }
    player.discard = player.discard.filter((c) => !basic.includes(c));
    [player.deck, state.rngState] = shuffle([...player.deck, ...basic], state.rngState);
    addLog(state, `${source}: shuffled ${basic.length} basic Energy card${basic.length === 1 ? '' : 's'} into the deck.`, player.id);
  }
  delete state.pendingChoice;
}

/** Cards in the discard pile `discardToBench` can put onto the Bench. */
const toBenchFits = (cards: CardLibrary, choice: Extract<PendingChoice, { kind: 'discardToBench' }>, c: CardInstance) => {
  if (choice.uids && !choice.uids.includes(c.uid)) return false;
  const d = lookupCard(cards, c.defId);
  if (choice.filter === 'fossil') return d.kind === 'pokemon' && !d.trainerText && (d.name === 'Omanyte' || d.name === 'Kabuto');
  if (choice.filter === 'restore') return d.kind === 'pokemon' && !d.trainerText && d.stage !== 'levelUp';
  if (choice.filter === 'fossilCard') return FOSSIL_NAMES.includes(d.name);
  if (choice.filter === 'typedPokemon') return d.kind === 'pokemon' && !d.trainerText && d.stage !== 'levelUp' && d.stage !== 'break' && hasType(d, choice.type!);
  if (choice.filter === 'basic') return isBasicPokemon(d);
  if (choice.filter === 'basicGXorEX') return isBasicPokemon(d) && d.kind === 'pokemon' && (!!d.pokemonGX || !!d.pokemonEX) && hasType(d, choice.type!);
  if (choice.filter === 'gxOrEX') return d.kind === 'pokemon' && !d.trainerText && d.stage !== 'levelUp' && d.stage !== 'break' && (!!d.pokemonGX || !!d.pokemonEX) && hasType(d, choice.type!);
  return isBasicPokemon(d) && d.kind === 'pokemon' && !d.baby;
};

/** discardAttached with `toHand`: an Energy card that may go back to the hand (basic ones, unless the choice says otherwise). */
function returnable(cards: CardLibrary, choice: { holonReturn?: string; anyEnergy?: boolean }, e: CardInstance) {
  if (e.provides) return false;
  if (choice.holonReturn) return e.uid !== choice.holonReturn;
  return !!choice.anyEnergy || isBasicEnergy(lookupCard(cards, e.defId));
}

/** An Energy card `discardAttached` may take: any, or one of its `types` (basic or Special). */
function discardFits(cards: CardLibrary, choice: { types?: EnergyType[] }, e: CardInstance) {
  if (!choice.types) return true;
  const d = lookupCard(cards, e.defId);
  return !e.provides && !e.windless && choice.types.some((t) => isEnergyCardOf(e, cards, t) || (d.kind === 'energy' && d.energyType === t));
}

/** A Pokémon SP: G, GL, C, FB, E4 or 4 at the end of its name (Healing Breath). */
export const isPokemonSP = (name: string) => /\s(G|GL|C|FB|E4|4)$/.test(name);
/** A Trainer card with Team Galactic's Invention in its name. */
export const isInvention = (name: string) => name.includes("Team Galactic's Invention");

/** The player's Pokémon with Energy Link attached. */
export const energyLinked = (state: Pick<GameState, 'cards'>, player: Pick<PlayerState, 'active' | 'bench'>) =>
  targetsOf(player).filter((t) => (atTarget(player, t)!.attached ?? []).some((a) => a.tool && lookupCard(state.cards, a.card.defId).name === 'Energy Link'));

/** Helix Fossil, Dome Fossil and Old Amber (Ancient Guidance, Call Up). */
export const FOSSIL_NAMES = ['Helix Fossil', 'Dome Fossil', 'Old Amber'];

/** Basic Energy cards on the player's Pokémon other than `to` (Attract Energy). */
const otherBasicEnergy = (state: GameState, me: PlayerState, to: InPlayPokemon, type?: EnergyType, anyEnergy = false) =>
  [me.active, ...me.bench].flatMap((p) => (p && p !== to ? p.energy.filter((e) => (anyEnergy ? !e.provides : type ? isBasicEnergyOf(state.cards, e, type) : !e.provides && isBasicEnergy(lookupCard(state.cards, e.defId)))) : []));

/** The basic Energy cards (of `type`, when given: Thunder Reflection) Power Shift can move from `from`. */
const shiftable = (state: GameState, from: InPlayPokemon, type?: EnergyType, any = false) =>
  from.energy.filter((e) => (any ? !e.provides : type ? isBasicEnergyOf(state.cards, e, type) : !e.provides && isBasicEnergy(lookupCard(state.cards, e.defId))));

const atTarget = (player: Pick<PlayerState, 'active' | 'bench'>, t: Target) => (t === 'active' ? player.active : player.bench[t]) ?? null;

/** The Energy cards in the discard pile an `attachFromDiscard` can take: basic ones, or (`anyEnergy`) any. */
const discardEnergyFor = (state: GameState, player: PlayerState, choice: Extract<PendingChoice, { kind: 'attachFromDiscard' }>) =>
  discardEnergyAll(state, player, choice).filter((c) => c.uid !== choice.excludeUid && !choice.excludeUids?.includes(c.uid) && !(choice.distinctTypes && choice.typesTaken?.some((t) => isBasicEnergyOf(state.cards, c, t))));
const discardEnergyAll = (state: GameState, player: PlayerState, choice: Extract<PendingChoice, { kind: 'attachFromDiscard' }>) =>
  choice.typedCards && choice.type ? player.discard.filter((c) => energyCardTyped(state.cards, c, choice.type!)) : choice.anyEnergy ? player.discard.filter((c) => lookupCard(state.cards, c.defId).kind === 'energy') : choice.types ? player.discard.filter((c) => choice.types!.some((t) => isBasicEnergyOf(state.cards, c, t))) : choice.type ? player.discard.filter((c) => isBasicEnergyOf(state.cards, c, choice.type!)) : basicEnergyIn(state.cards, player.discard);

/** "A [type] Energy card" out of play: basic or Special of the type (as effects' energyCardOf). */
const energyCardTyped = (cards: CardLibrary, c: CardInstance, type: EnergyType) => {
  const d = lookupCard(cards, c.defId);
  return d.kind === 'energy' && (isEnergyCardOf(c, cards, type) || (!d.anyType && d.energyType === type));
};

/** The Special Conditions a Pokémon has, as labels (Assistance). */
const conditionsOf = (p: InPlayPokemon): string[] => [
  ...(p.condition ? [conditionLabel(p.condition)] : []),
  ...(p.poison ? ['Poisoned'] : []),
  ...(p.burned ? ['Burned'] : []),
];

/** Evolutionary Fan: the player's Evolved Pokémon without `not` in their names. */
const fanTargets = (cards: CardLibrary, player: Pick<PlayerState, 'active' | 'bench'>, not: string) =>
  targetsOf(player).filter((t) => {
    const p = atTarget(player, t)!;
    return isEvolved(cards, p) && !namesMatch(inPlayDef(cards, p).name, not);
  });

/** The Energy cards Energy Grounding (basic ones), Golden Wing (any) or Reactive Recharge (React Energy) can move. */
const groundable = (cards: CardLibrary, choice: { goldenWing?: number; reactOnly?: boolean; baton?: boolean; basicOnly?: boolean }, e: CardInstance) => {
  if (e.provides) return false;
  const d = lookupCard(cards, e.defId);
  return choice.reactOnly ? d.name === 'React Energy' : (!!choice.goldenWing && !choice.baton && !choice.basicOnly) || isBasicEnergy(d);
};

/** Strange Cave, Holon Fossil: a Pokémon card in the hand named one of `names` (their variants too; a Pokémon-ex only by its own name). */
export const handToBenchFits = (cards: CardLibrary, names: string[], c: CardInstance) => {
  const d = lookupCard(cards, c.defId);
  return d.kind === 'pokemon' && !d.trainerText && names.some((n) => namesMatch(d.name, n));
};

/** Blissful Support: the player's Pokémon with Energy cards attached or damage counters on them. */
const blissfulTargets = (player: Pick<PlayerState, 'active' | 'bench'>) => targetsOf(player).filter((t) => {
  const p = atTarget(player, t)!;
  return p.damage > 0 || p.energy.some((e) => !e.provides);
});

/** Delta Switch: the Pokémon the Energy card picked can move to (not the one it's on, nor Mewtwo). */
const deltaTargets = (player: Pick<PlayerState, 'active' | 'bench'>, choice: { exclude: string; cardUid?: string }) =>
  targetsOf(player).filter((t) => {
    const p = atTarget(player, t)!;
    return p.card.uid !== choice.exclude && !p.energy.some((e) => e.uid === choice.cardUid);
  });

/** Delta Switch: the basic Energy cards attached to the player's Pokémon that can move somewhere. */
const deltaEnergy = (state: GameState, player: Pick<PlayerState, 'active' | 'bench'>, choice: { exclude: string; type?: EnergyType; types?: EnergyType[]; anyEnergy?: boolean }) =>
  [player.active, ...player.bench].flatMap((p) =>
    p && targetsOf(player).some((t) => atTarget(player, t) !== p && atTarget(player, t)!.card.uid !== choice.exclude)
      ? p.energy.filter((e) => !e.provides && (choice.anyEnergy || isBasicEnergy(lookupCard(state.cards, e.defId))) && (!choice.type || isEnergyCardOf(e, state.cards, choice.type)) && (!choice.types || choice.types.some((t) => isEnergyCardOf(e, state.cards, t))))
      : [],
  );

/** Flipper Stroke takes basic Energy cards from the top of the deck, Holon Lass (`anyEnergy`) any Energy cards. */
/** The cards looked at that are still on top of the deck go to the discard pile (Dig Well). */
function discardLooked(state: GameState, me: PlayerState, choice: { looked: string[]; source: string }) {
  const rest = me.deck.filter((c) => choice.looked.includes(c.uid));
  me.deck = me.deck.filter((c) => !rest.includes(c));
  toDiscard(me, ...rest);
  if (rest.length) addLog(state, `${choice.source}: discarded the other ${rest.length} card${rest.length === 1 ? '' : 's'}.`, me.id);
}

const topEnergyFits = (cards: CardLibrary, choice: { anyEnergy?: boolean; energyType?: EnergyType }, c: CardInstance) => {
  const d = lookupCard(cards, c.defId);
  if (choice.energyType) return d.kind === 'energy' && !d.anyType && d.energyType === choice.energyType;
  return choice.anyEnergy ? d.kind === 'energy' : isBasicEnergy(d);
};

/** The views of the pending choices Skyridge's cards add. */
function skyridgeView(state: GameState, choice: SkyridgeChoice): PendingChoiceView {
  const player = state.players[choice.player]!;
  const cardName = (c: CardInstance) => lookupCard(state.cards, c.defId).name;
  const sorted = (cards: CardInstance[]) => [...cards].sort((a, b) => cardName(a).localeCompare(cardName(b)) || a.uid.localeCompare(b.uid));
  switch (choice.kind) {
    case 'stadiumFacing': {
      const played = stadiumInPlay(state);
      const name = played ? cardName(played.card) : 'The Stadium';
      // Reverse Valley: that player's Darkness Pokémon do 10 more, their Metal Pokémon take 10 less.
      if (name === 'Reverse Valley') return { kind: 'options', prompt: `${choice.source}: which way does Reverse Valley face? (That player's Darkness Pokémon do 10 more damage; their Metal Pokémon take 10 less.)`, labels: ['It faces your opponent', 'It faces you'] };
      // Chaos Tower: that player's Pokémon can't be Asleep or Paralyzed, the other player's Confused or Poisoned.
      if (name === 'Chaos Tower') return { kind: 'options', prompt: `${choice.source}: which way does Chaos Tower face? (That player's Pokémon can't be Asleep or Paralyzed; the other player's can't be Confused or Poisoned.)`, labels: ['It faces your opponent', 'It faces you'] };
      return { kind: 'options', prompt: `${choice.source}: which way does ${name} face? (That player's Bench holds 3; the other player's Grass, Fire and Water Pokémon do 20 less.)`, labels: ["Your opponent's Bench holds 3", 'Your Bench holds 3'] };
    }
    case 'mayUse': {
      const text = {
        energyRecharge: 'flip 3 coins? For each heads, a basic Energy card from your discard pile is attached to Arcanine',
        breakwing: "discard all Pokémon Tool cards attached to each of your opponent's Pokémon?",
        flameVapor: 'flip 2 coins? For each heads, an Energy card attached to the Defending Pokémon is discarded',
        streamingMantle: 'discard the top 3 cards of your deck, then shuffle 3 basic Energy cards from your discard pile into it? Your opponent does the same',
        retroEnergy: 'remove up to 2 damage counters from that Pokémon and discard its top card (devolving it)?',
        belt: 'search your deck for a card that evolves from your Active Pokémon and put it on it (then discard the Belt)?',
        healingShower: "remove all damage counters from all of your Pokémon and your opponent's Pokémon (but Pokémon-ex)?",
        legendaryAscent: 'switch it with your Active Pokémon (then you may move basic Energy cards of its type from your other Pokémon to it)?',
        froth: "paralyze your opponent's Active Pokémon?",
        dragonBoost: 'move any number of basic Energy cards from your other Pokémon to Rayquaza ex?',
        lightningBurst: "have your opponent switch their Active Pokémon with one of their Benched Pokémon?",
        evoFlame: "make your opponent's Active Pokémon Burned and Confused?",
        evoThunder: "put a damage counter on each of your opponent's Pokémon?",
        evoSwirl: 'have your opponent shuffle their hand into their deck and draw up to 4 cards?',
        excavate: `discard the top card of your deck (${player.deck[0] ? cardName(player.deck[0]) : 'none'})? No: it stays on top`,
        crushChance: `discard ${stadiumInPlay(state) ? cardName(stadiumInPlay(state)!.card) : 'the Stadium in play'}?`,
        crimsonRay: 'make each Active Pokémon (yours too) Burned?',
        yellowRay: 'put a damage counter on each Active Pokémon (yours too)?',
        blueRay: 'remove every Special Condition and 3 damage counters from each Active Pokémon (yours too)?',
        earthFissure: "discard the top 3 cards of your opponent's deck?",
        flameDash: 'switch Arcanine with your Active Pokémon (then you may move its Energy cards to Arcanine)?',
        reverseTime: 'put up to 3 Pokémon (not Pokémon LV.X) and basic Energy cards from your discard pile on top of your deck?',
        letLoose: 'have each player shuffle their hand into their deck and draw up to 4 cards (you first)?',
        flashBite: "put a damage counter on one of your opponent's Pokémon?",
        brightLook: "switch your opponent's Defending Pokémon with one of their Benched Pokémon?",
        disruptingSpy: "look at the top 4 cards of your opponent's deck and put them back in any order?",
        darknessSend: "flip 3 coins? For each heads, the top card of your opponent's deck goes to the Lost Zone",
        dowsingCode: 'shuffle up to 2 Pokémon Tool cards from your discard pile into your deck?',
        unownReturn: 'return all Energy cards attached to one of your Pokémon to your hand?',
        clawSnag: "look at your opponent's hand and discard a card from it?",
        spookyWhirlpool: 'have your opponent shuffle their hand into their deck and draw 6 cards?',
        unownCure: 'remove all Special Conditions from your Active Pokémon?',
        mapping: 'search your deck for a Stadium card and put it into your hand?',
        selfGeneration: 'attach up to 2 Lightning Energy cards from your hand to Pachirisu?',
        unownDark: 'search your deck for a Darkness Energy card and put it into your hand?',
        stardustSong: 'flip 3 coins? For each heads, a Psychic Energy card from your discard pile is attached to Jirachi',
        celebrationWind: 'move any Energy cards among your Pokémon?',
        hotSnort: "flip a coin? Heads, your opponent's Active Pokémon is now Burned",
        unownFlash: 'look at the top 5 cards of your deck and put them back in any order?',
        blissfulNurse: 'remove all damage counters from your Pokémon (discarding the Energy of those that had any)?',
        oceanGrow: 'look at the top 5 cards of your deck, attach the Energy cards to Lugia LEGEND and discard the rest?',
        doubleFall: "take 1 more Prize card for each of your opponent's Pokémon Salamence's attacks Knock Out this turn?",
        aquaRecovery: 'put up to 3 Water Pokémon from your discard pile into your hand?',
        sereneGrace: 'look at the top 10 cards of your deck and attach any basic Energy cards there to your Pokémon?',
        freezingScreech: "flip a coin? If heads, your opponent's Active Pokémon is Paralyzed",
        darknessShade: "make your opponent's Active Pokémon Asleep?",
        flameCharge: 'flip a coin? If heads, attach up to 3 Fire Energy cards from your discard pile to Moltres',
        sheetLightning: "flip a coin? If heads, put a damage counter on each of your opponent's Pokémon",
        primalSwirl: "put the highest Stage Evolution card of each of your opponent's Benched Evolved Pokémon back into their hand?",
        dragonPulse: "flip 3 coins? For each heads, a damage counter on each of your opponent's Benched Pokémon",
        modeCrash: "discard every Special Energy card your opponent has in play?",
        curseBreath: 'put a damage counter on every Pokémon in play that already has damage counters, yours too?',
        timeWalk: 'look at your face-down Prize cards (and you may swap a Pokémon there for a card from your hand)?',
        setUp: 'draw cards until you have 7 in your hand?',
        psychicBind: "stop your opponent's Poké-Powers during their next turn?",
        unownBang: "flip a coin? Heads: 2 damage counters on one of your opponent's Pokémon; tails: on one of yours",
        junk: 'flip a coin? If heads, put a Trainer card from your discard pile into your hand',
        castOffShell: 'put Shedinja from your hand or discard pile onto your Bench?',
        shootPoison: "make your opponent's Active Pokémon Paralyzed and Poisoned?",
        ironShell: 'flip a coin? If tails, 2 damage counters on every Pokémon in play but Forretress',
        emperorAura: "stop your opponent attaching Energy cards from their hand during their next turn?",
        blazeDance: 'flip a coin? If heads, attach up to 4 Fire Energy cards from your deck to your Pokémon',
        sunshineSong: 'evolve your Grass Pokémon with Evolution cards from your deck?',
        evolutionaryGas: "make your opponent's Active Pokémon's attack next turn do nothing?",
        healingBreath: 'remove all damage counters from each of your Pokémon SP?',
        freezeUp: "flip 2 coins? If both are heads, your opponent's Active Pokémon and all cards attached to it are discarded",
        evolutionaryVitality: 'look at the top 5 cards of your deck and put the Energy cards among them into your hand?',
        evolutionaryToxic: "make your opponent's Active Pokémon Poisoned (2 damage counters between turns)?",
        sharpEye: "look at your opponent's hand (and, if their Bench isn't full, put a Basic Pokémon from it onto their Bench and switch it in)?",
        sporprise: "make your opponent's Active Pokémon Confused and Poisoned?",
        giantFan: "flip a coin? If heads, you choose one of your opponent's Pokémon, which they shuffle into their deck with all cards attached to it",
        topplingWind: "discard the top 3 cards of your opponent's deck?",
        unrulyClaw: "discard an Energy attached to your opponent's Active Pokémon?",
        setUpSix: 'draw cards until you have 6 in your hand?',
        sereneGraceEight: 'look at the top 8 cards of your deck and attach any basic Energy cards there to your Pokémon?',
        maxWind: 'heal all damage from one of your Pokémon?',
        gothicFear: 'leave both Active Pokémon Confused?',
        twistedIncantation: 'have your opponent shuffle their hand into their deck and draw a card for each of their remaining Prize cards?',
        kinesis: "put 2 damage counters on your opponent's Active Pokémon and 3 on one of their Benched Pokémon?",
        ragingRoar: 'attach a Darkness Energy from your discard pile to Tyranitar for each Prize card your opponent has taken?',
        playBall: 'put up to 3 Poké Ball cards from your discard pile into your hand?',
        mischievousFang: "discard all Pokémon Tool cards attached to your opponent's Active Pokémon?",
        mistConcealment: "prevent all effects of your opponent's attacks, damage too, done to this Pokémon during their next turn?",
        hotPoison: "leave your opponent's Active Pokémon Burned and Poisoned?",
        freshEgg: 'heal 80 damage from your Active Pokémon?',
        rakeItIn: 'draw 3 cards?',
        evoshock: "leave your opponent's Active Pokémon Paralyzed?",
        initialize: "devolve each of your opponent's Evolved Pokémon, the highest Stage Evolution card on it going into their hand?",
        emptyLight: 'leave both Active Pokémon Confused and Poisoned?',
        stormyWinds: 'discard the top 3 cards of your deck, then attach a basic Energy card from your discard pile to it?',
        hazardousEvolution: "leave your opponent's Active Pokémon Paralyzed and Poisoned (3 damage counters between turns)?",
        molting: 'put a Shedinja from your discard pile onto your Bench?',
        hardShellEvolution: "prevent all damage done to it by your opponent's attacks until the end of their next turn?",
        charmedCharm: "leave your opponent's Active Pokémon Confused?",
        mountainPass: "put the top card of your opponent's deck (a Supporter card) in the Lost Zone?",
        dedechange: 'discard your hand and draw 6 cards?',
        burstingSpores: "leave your opponent's Active Pokémon Asleep and Poisoned?",
        dimensionBreach: "discard a Special Energy from your opponent's Active Pokémon?",
        pantomime: 'switch 1 of your face-down Prize cards with the top card of your deck?',
        burningFighter: 'discard the top 5 cards of your deck and attach the Fire Energy cards among them to it?',
        letLooseFour: 'have each player shuffle their hand into their deck and draw 4 cards?',
      }[choice.power];
      return { kind: 'options', prompt: `${choice.source}: ${text}`, labels: ['Yes', 'No'] };
    }
    case 'attachFromDiscard': {
      if (choice.oppSide) {
        const left = choice.count > 1 ? ` (${choice.count} left)` : '';
        return { kind: 'pickFromDiscard', prompt: `${choice.source}: choose an Energy card from your opponent's discard pile to attach to one of their Pokémon${left}`, options: discardEnergyFor(state, state.players[opponentOfChoice(state, choice)]!, choice) };
      }
      const to = choice.target === undefined ? 'one of your Pokémon' : cardName(atTarget(player, choice.target)!.card);
      const left = choice.count > 1 ? ` (${choice.count} left)` : '';
      return { kind: 'pickFromDiscard', prompt: `${choice.source}: choose a${choice.anyEnergy ? 'n' : ' basic'} Energy card from your discard pile to attach to ${to}${left}`, options: discardEnergyFor(state, player, choice), ...(choice.optional && { optional: true }) };
    }
    case 'discardToBench': {
      const what = choice.filter === 'typedPokemon' ? `a ${typeName(choice.type!)} Pokémon` : choice.filter === 'fossil' ? 'an Omanyte or Kabuto card' : choice.filter === 'restore' ? 'a Pokémon (not a Pokémon LV.X), as a Basic Pokémon,' : choice.filter === 'fossilCard' ? 'Helix Fossil, Dome Fossil or Old Amber' : choice.filter === 'basic' ? 'a Basic Pokémon' : choice.filter === 'basicGXorEX' ? `a Basic ${typeName(choice.type!)} Pokémon-GX or Pokémon-EX${(choice.count ?? 1) > 1 ? ` (up to ${choice.count})` : ''}` : choice.filter === 'gxOrEX' ? `a ${typeName(choice.type!)} Pokémon-GX or Pokémon-EX${(choice.count ?? 1) > 1 ? ` (up to ${choice.count})` : ''}` : 'a Basic Pokémon (not a Baby Pokémon)';
      return { kind: 'pickFromDiscard', prompt: `${choice.source}: you may put ${what} from your discard pile onto your Bench`, options: player.discard.filter((c) => toBenchFits(state.cards, choice, c)), optional: true };
    }
    case 'energyAnyWay': {
      const label = choice.oppSpecial ? 'Special Energy' : choice.type ? `${typeName(choice.type)} Energy` : 'Energy';
      // Psyjamming: the opponent's Pokémon's (whose Energy Brock's Protection keeps where it is).
      const side = choice.oppSpecial ? state.players[opponentOfChoice(state, choice)]! : player;
      const holder = choice.picked ? [side.active, ...side.bench].find((p) => p?.energy.some((e) => e.uid === choice.picked)) : undefined;
      // One prompt for both steps (the user's, 2026-12-06); the board says click for tap off a phone.
      const prompt = `${choice.source}: Tap ${label} to select, then tap a Pokémon to move it. Select Done when finished.`;
      if (holder) {
        const all = [...(side.active ? (['active'] as Target[]) : []), ...side.bench.flatMap((p, i) => (p ? [i] : []))];
        const options = all.filter((t) => atTarget(side, t) !== holder && anyWayTo(state.cards, choice, atTarget(side, t)!));
        const back = all.find((t) => atTarget(side, t) === holder)!;
        if (choice.oppSpecial) return { kind: 'oppPokemon', prompt, options, moveMany: true, back };
        return { kind: 'ownPokemon', purpose: 'attach', prompt, options, moveMany: true, back };
      }
      const pokemon = [side.active, ...side.bench].filter((p): p is InPlayPokemon => !!p);
      const fits = (p: InPlayPokemon, e: CardInstance) => (choice.oppSpecial ? isSpecialEnergy(state.cards, e) && !energyProtected(state.cards, p) : !choice.type || isEnergyCardOf(e, state.cards, choice.type));
      const options = pokemon.length < 2 ? [] : pokemon.flatMap((p) => (pokemon.some((q) => q !== p && anyWayTo(state.cards, choice, q)) ? p.energy.filter((e) => fits(p, e)) : []));
      return { kind: 'pickAttached', prompt, options, optional: true, moveMany: true };
    }
    case 'moveAttached': {
      const to = atTarget(player, choice.target);
      const what = choice.type ? `basic ${choice.type[0]!.toUpperCase()}${choice.type.slice(1)} Energy cards` : 'basic Energy cards';
      return { kind: 'pickAttached', prompt: `${choice.source}: you may move ${choice.anyEnergy ? 'Energy cards' : what} from your other Pokémon to ${to ? cardName(to.card) : 'it'}, one at a time`, options: to ? otherBasicEnergy(state, player, to, choice.type, choice.anyEnergy) : [], optional: true };
    }
    case 'oracle': {
      const left = 2 - choice.picked.length;
      return { kind: 'pickFromDeck', prompt: `${choice.source}: choose ${left} card${left === 1 ? '' : 's'} from your deck to put on top`, options: sorted(player.deck.filter((c) => !choice.picked.includes(c.uid))) };
    }
    case 'bottomPick': {
      const left = choice.take > 1 ? ` (${choice.take} left)` : '';
      if (choice.restored) {
        const restored = (c: CardInstance) => {
          const def = lookupCard(state.cards, c.defId);
          return def.kind === 'pokemon' && !!def.restored && namesMatch(def.name, choice.restored!);
        };
        const room = openBenchSlot(player, state.cards, activeStadium(state)?.card) >= 0;
        return {
          kind: 'pickFromDeck',
          prompt: `${choice.source}: you may put ${choice.restored} from the bottom 7 cards of your deck onto your Bench; then your deck is shuffled`,
          options: room ? player.deck.filter((c) => choice.looked.includes(c.uid) && restored(c)) : [],
          optional: true,
        };
      }
      if (choice.pokemon) return { kind: 'pickFromDeck', prompt: `${choice.source}: put a Pokémon from the bottom 7 cards of your deck into your hand; then your deck is shuffled`, options: player.deck.filter((c) => choice.looked.includes(c.uid) && isPokemonCard(lookupCard(state.cards, c.defId))) };
      return { kind: 'pickFromDeck', prompt: `${choice.source}: put one of the bottom cards of your deck into your hand${left}; the rest go back to the bottom`, options: player.deck.filter((c) => choice.looked.includes(c.uid)) };
    }
    case 'evolveFromHand': {
      const p = atTarget(player, choice.target);
      const options = p ? player.hand.filter((c) => choice.names.includes(cardName(c)) && isPokemonCard(lookupCard(state.cards, c.defId)) && evolvesOnto(lookupCard(state.cards, c.defId) as PokemonCardDef, lookupCard(state.cards, p.card.defId))) : [];
      return { kind: 'pickFromHand', prompt: `${choice.source}: choose a card from your hand to put onto ${p ? cardName(p.card) : 'it'}`, options };
    }
    case 'mysteryZone':
      return { kind: 'pickFromHand', prompt: `${choice.source}: put an Evolution card from your hand into your deck (then a basic Energy card from your deck goes into your hand)`, options: player.hand.filter((c) => isEvolutionCard(state.cards, c)) };
    case 'placeCounters': {
      const opp = state.players[opponentOfChoice(state, choice)]!;
      const left = choice.count > 1 ? ` (${choice.count} left)` : '';
      // Daunting Pose: none on the opponent's Benched Pokémon it guards, from a question an attack or an Ability asked.
      const byThem = !!(choice.attackBy || choice.abilityBy);
      const open = (p: InPlayPokemon | null): p is InPlayPokemon => !!p && !choice.skip?.includes(p.card.uid) && !(byThem && benchCountersGuarded(opp, [opp, player], state.cards, p)) && !(choice.attackBy && opp.bench.includes(p) && stadiumIs(state, 'Sky Pillar'));
      const bench = opp.bench.flatMap((p, i) => (open(p) ? [i] : []));
      const options: Target[] = choice.active && open(opp.active) ? ['active', ...bench] : bench;
      if (choice.together) return { kind: 'oppPokemon', prompt: `${choice.source}: you may click one of your opponent's Pokémon to put ${choice.count} damage counters on`, options, ...(choice.optional && { optional: true }) };
      return { kind: 'oppPokemon', prompt: `${choice.source}: click one of your opponent's ${choice.active ? '' : 'Benched '}Pokémon to put a damage counter on${left}`, options };
    }
    case 'discardFromHand':
      return {
        kind: 'pickFromHand',
        prompt: choice.upTo ? `${choice.source}: you may discard cards from your hand, one at a time${choice.countersOn !== undefined ? ' (a damage counter for each)' : ''}` : `${choice.source}: discard ${choice.count === 1 ? `a${choice.energyOnly ? 'n Energy' : ''} card` : `${choice.count} ${choice.energyOnly ? 'Energy ' : ''}cards`} from your hand`,
        ...(choice.upTo && { optional: true }),
        options: choice.energyOnly ? player.hand.filter((c) => { const d = lookupCard(state.cards, c.defId); return d.kind === 'energy' && (!choice.energyType || (!d.anyType && d.energyType === choice.energyType)) && (!choice.energyTypes || (!d.anyType && choice.energyTypes.includes(d.energyType))); }) : choice.onlyName ? player.hand.filter((c) => namesMatch(lookupCard(state.cards, c.defId).name, choice.onlyName!)) : choice.only === 'fossilName' ? player.hand.filter((c) => FOSSIL_NAMES.includes(lookupCard(state.cards, c.defId).name)) : choice.only === 'pokemon' ? player.hand.filter((c) => isPokemonCard(lookupCard(state.cards, c.defId))) : choice.only === 'teamPlasma' ? player.hand.filter((c) => !!(lookupCard(state.cards, c.defId) as { teamPlasma?: boolean }).teamPlasma) : choice.only === 'basicEnergy' ? player.hand.filter((c) => isBasicEnergy(lookupCard(state.cards, c.defId))) : choice.only === 'item' ? player.hand.filter((c) => isItemCard(state.cards, c)) : choice.only === 'tool' ? player.hand.filter((c) => !!trainerEffect(c.defId)?.tool) : choice.only === 'trainer' ? player.hand.filter((c) => isTrainerCard(lookupCard(state.cards, c.defId))) : choice.only ? player.hand.filter((c) => handTrainerFits(c, choice.only as 'toolOrMachine' | 'toolOrSecret')) : player.hand,
      };
    case 'energyGrounding': {
      const p = atTarget(player, choice.target);
      // EXP. ALL, with the Energy card picked: which of the player's Pokémon with EXP. ALL takes it.
      if (choice.expAll && choice.cardUid) {
        const options = [player.active, ...player.bench].flatMap((q, i): Target[] => (q && choice.expAll!.includes(q.card.uid) ? [i === 0 ? 'active' : i - 1] : []));
        const which = choice.goldenWing ? 'which of your other Pokémon' : 'which of your Pokémon with EXP. ALL attached';
        return { kind: 'ownPokemon', purpose: 'attach', prompt: `${choice.source}: choose ${which} takes the Energy card`, options };
      }
      // Golden Wing: any Energy card.
      const options = p ? p.energy.filter((e) => groundable(state.cards, choice, e)) : [];
      const share = choice.source === 'Exp. Share' ? [player.active, ...player.bench].find((q) => q?.card.uid === choice.to) : undefined;
      const to = choice.goldenWing ? 'your other Pokémon' : choice.expAll ? 'your Pokémon with EXP. ALL attached' : share ? `${cardName(share.card)} (Exp. Share)` : 'your Lanturn';
      return { kind: 'pickAttached', prompt: `${choice.source}: you may choose a${choice.goldenWing && !choice.baton && !choice.basicOnly ? 'n' : ' basic'} Energy card from ${p ? cardName(p.card) : 'it'} to attach to ${to}`, options, optional: true };
    }
    case 'shiftEnergy': {
      const from = atTarget(player, choice.from);
      const to = atTarget(player, choice.to);
      const options = from ? shiftable(state, from, choice.type, choice.any) : [];
      const what = choice.any ? 'Energy cards' : choice.type ? `${choice.type[0]!.toUpperCase()}${choice.type.slice(1)} Energy cards` : 'basic Energy cards';
      return { kind: 'pickAttached', prompt: `${choice.source}: you may move ${what} from ${from ? cardName(from.card) : 'it'} to ${to ? cardName(to.card) : 'it'}, one at a time`, options, optional: true };
    }
    case 'castform': {
      const options = player.deck.filter((c) => choice.names.includes(cardName(c))).sort((a, b) => cardName(a).localeCompare(cardName(b)) || a.uid.localeCompare(b.uid));
      const prompt = choice.discardOld || choice.fresh ? `${choice.source}: choose a Basic Pokémon from your deck to switch with ${cardName(atTarget(player, choice.target)!.card)}` : `${choice.source}: choose ${choice.names.join(', ')} from your deck`;
      return { kind: 'pickFromDeck', prompt, options, optional: true };
    }
    case 'vineTease':
      return { kind: 'pickFromDeck', prompt: `${choice.source}: choose a Prize card to switch with the top card of your deck`, options: player.prizes };
    case 'removeCondition': {
      const p = atTarget(player, choice.target);
      return { kind: 'options', prompt: `${choice.source}: choose a Special Condition to remove from ${p ? cardName(p.card) : 'it'}`, labels: p ? conditionsOf(p) : [] };
    }
    case 'energyLink':
      return { kind: 'ownPokemon', purpose: 'attach', prompt: `${choice.source}: click your Pokémon with Energy Link to move Energy cards to`, options: energyLinked(state, player).filter((t) => t !== choice.from), optional: true };
    case 'marley': {
      const owner = state.players[opponentOfChoice(state, choice)]!;
      if (choice.fromDeck) return { kind: 'pickFromDeck', prompt: `${choice.source}: choose the card your opponent puts into their hand (the other goes on the bottom of their deck)`, options: owner.deck.filter((c) => choice.uids.includes(c.uid)) };
      return { kind: 'pickFromDiscard', prompt: `${choice.source}: choose the card your opponent puts into their hand (the other is discarded)`, options: owner.discard.filter((c) => choice.uids.includes(c.uid)) };
    }
    case 'rammingStrike': {
      const attacker = player.active;
      const restart = !!attacker && inPlayDef(state.cards, attacker).hp - attacker.damage > 20;
      return { kind: 'options', prompt: `${choice.source}: ${choice.heads} heads (${30 * choice.heads} damage)`, labels: [`Keep ${30 * choice.heads} damage`, ...(restart ? ['Start again (2 damage counters on Mamoswine)'] : [])] };
    }
    case 'lostCyclone': {
      const options = player.bench.flatMap((q, i) => (q && !choice.kept.includes(i) ? [i] : []));
      return { kind: 'ownPokemon', purpose: 'return', prompt: `${choice.source}: choose a Benched Pokémon to keep (${choice.kept.length} of 3 kept; the others go to the Lost Zone)`, options };
    }
    case 'antiqueMagic': {
      const left = `${choice.count} left`;
      if (!choice.side) return { kind: 'options', prompt: `${choice.source}: put a damage counter on whose Pokémon? (${left})`, labels: ["Your opponent's", 'Your own'] };
      const side = choice.side === 'own' ? player : state.players[opponentOfChoice(state, choice)]!;
      const options = targetsOf(side);
      return choice.side === 'own' ? { kind: 'ownPokemon', purpose: 'benchDamage', prompt: `${choice.source}: click one of your Pokémon to put a damage counter on (${left})`, options } : { kind: 'oppPokemon', prompt: `${choice.source}: click one of your opponent's Pokémon to put a damage counter on (${left})`, options };
    }
    case 'legendPick':
      return { kind: 'options', prompt: `${choice.source}: which Pokémon LEGEND do you take?`, labels: choice.names };
    case 'researchRecord': {
      const left = player.deck.filter((c) => choice.looked.includes(c.uid) && !choice.top.includes(c.uid) && !choice.bottom.includes(c.uid));
      if (choice.bottoming) return { kind: 'pickFromDeck', prompt: `${choice.source}: the rest go on the bottom of your deck: choose the next one`, options: left };
      return { kind: 'pickFromDeck', prompt: `${choice.source}: choose the cards to put back on top of your deck, top first; Done: the rest go on the bottom`, options: left, optional: true };
    }
    case 'moveCounters': {
      const opp = state.players[opponentOfChoice(state, choice)]!;
      const left = choice.count === undefined ? '' : ` (${choice.count} left)`;
      if (choice.fromSide === 'opp') {
        if (choice.from === undefined) return { kind: 'oppPokemon', prompt: `${choice.source}: you may click one of your opponent's ${choice.fromBench ? 'Benched ' : ''}Pokémon to move a damage counter from`, options: targetsOf(opp).filter((t) => atTarget(opp, t)!.damage > 0 && !(choice.fromBench && t === 'active')), optional: true };
        return { kind: 'oppPokemon', prompt: `${choice.source}: click another of your opponent's Pokémon to move the damage counter to`, options: targetsOf(opp).filter((t) => t !== choice.from) };
      }
      if (choice.from === undefined) return { kind: 'ownPokemon', purpose: 'heal', prompt: `${choice.source}: ${choice.toActive ? '' : 'you may '}click one of your Pokémon to move a damage counter from${left}`, options: targetsOf(player).filter((t) => atTarget(player, t)!.damage > 0), ...(!choice.toActive && { optional: true }) };
      return { kind: 'oppPokemon', prompt: `${choice.source}: click ${choice.toActive ? "your opponent's Active Pokémon" : "one of your opponent's Pokémon"} to move the damage counter to`, options: choice.toActive ? targetsOf(opp).filter((t) => t === 'active') : targetsOf(opp) };
    }
    case 'returnEnergy':
      return { kind: 'ownPokemon', purpose: 'return', prompt: `${choice.source}: click one of your Pokémon to return its Energy cards to your hand`, options: targetsOf(player).filter((t) => atTarget(player, t)!.energy.some((e) => !e.provides)) };
    case 'darknessRestore': {
      const owner = state.players[opponentOfChoice(state, choice)]!;
      return { kind: 'pickFromDiscard', prompt: `${choice.source}: choose a Basic Pokémon from your opponent's discard pile to put onto their Bench`, options: owner.discard.filter((c) => isBasicPokemon(lookupCard(state.cards, c.defId))), ...(choice.optional && { optional: true }) };
    }
    case 'waterRescue':
      return { kind: 'options', prompt: `${choice.source}: put the Knocked Out Pokémon and its cards from your discard pile into your hand?`, labels: ['Yes', 'No'] };
    case 'looker':
      return { kind: 'options', prompt: `${choice.source}: who shuffles their hand into their deck and draws up to 5 cards?`, labels: ['You', 'Your opponent'] };
    case 'timeWalk': {
      if (choice.taken) return { kind: 'pickFromHand', prompt: `${choice.source}: put a card from your hand as a face-down Prize card`, options: player.hand };
      const down = player.prizes.filter((c) => !player.faceUpPrizes?.includes(c.uid));
      return { kind: 'oppHand', prompt: `${choice.source}: your face-down Prize cards. You may take a Pokémon into your hand (then a card from your hand takes its place)`, cards: down, options: down.filter((c) => isPokemonCard(lookupCard(state.cards, c.defId))), optional: true };
    }
    case 'chooseCondition':
      return { kind: 'options', prompt: `${choice.source}: choose the Special Condition for your opponent's Active Pokémon`, labels: choice.options.map((c) => CONDITION_LABEL[c]) };
    case 'nod':
      return { kind: 'options', prompt: `${choice.source}: take a Prize card (your opponent then takes one too), or not (your opponent draws a card)?`, labels: ['Take a Prize card', "Don't"] };
    case 'oppBenchPick': {
      const opp = state.players[opponentOfChoice(state, choice)]!;
      // Giant Fan: any of their Pokémon, the Active one too.
      if (choice.purpose === 'shuffle') return { kind: 'oppPokemon', prompt: `${choice.source}: click one of your opponent's Pokémon; they shuffle it and all cards attached to it into their deck`, options: targetsOf(opp) };
      // Slice Off: any of their Pokémon with a Special Energy card attached (none with θ Stop).
      if (choice.purpose === 'specialEnergy') return { kind: 'oppPokemon', prompt: `${choice.source}: you may click one of your opponent's Pokémon to discard a Special Energy card from it`, options: specialEnergyTargets(state, opp), optional: true };
      const options = targetsOf(opp).filter((t) => t !== 'active' && (choice.purpose === 'gust' || choice.purpose === 'promote' || devolvable(state.cards, atTarget(opp, t)!)));
      if (choice.purpose === 'promote') return { kind: 'oppPokemon', prompt: `${choice.source}: click the Benched Pokémon of your opponent's that becomes their new Active Pokémon`, options: opp.active ? [] : options };
      if (choice.purpose === 'gust') return { kind: 'oppPokemon', prompt: `${choice.source}: ${choice.optional ? 'you may click' : 'click'} one of your opponent's Benched Pokémon to switch with their Active Pokémon`, options, ...(choice.optional && { optional: true }) };
      return { kind: 'oppPokemon', prompt: `${choice.source}: you may click one of your opponent's Benched Evolved Pokémon to put its top card back into their hand`, options, optional: true };
    }
    case 'gladion': {
      const down = player.prizes.filter((c) => !player.faceUpPrizes?.includes(c.uid));
      if (choice.ultraBeast) return { kind: 'oppHand', prompt: `${choice.source}: your face-down Prize cards. You may put an Ultra Beast card into your hand (Beast Ball takes its place)`, cards: down, options: down.filter((c) => isUltraBeast(lookupCard(state.cards, c.defId))), optional: true };
      return { kind: 'oppHand', prompt: `${choice.source}: your face-down Prize cards. Put 1 of them into your hand (then Gladion is shuffled into your Prize cards)`, cards: down, options: down };
    }
    case 'wishUponAStar': {
      const card = player.hand.find((c) => c.uid === choice.cardUid);
      return { kind: 'options', prompt: `${choice.source}: put ${card ? cardName(card) : 'it'} onto your Bench and take 1 more Prize card?`, labels: ['Yes', 'No'] };
    }
    case 'sandyFear': {
      const opp = state.players[opponentOfChoice(state, choice)]!;
      const cards = opp.deck.filter((c) => choice.looked.includes(c.uid));
      if (choice.items) return { kind: 'oppHand', prompt: `${choice.source}: the top cards of your opponent's deck. You may discard any of the Item cards, one at a time`, cards, options: cards.filter((c) => isItemCard(state.cards, c)), optional: true };
      return { kind: 'oppHand', prompt: `${choice.source}: the top cards of your opponent's deck. You may discard any of the Pokémon, one at a time (60 damage for each)`, cards, options: cards.filter((c) => isPokemonCard(lookupCard(state.cards, c.defId))), optional: true };
    }
    case 'ingoEmmet': {
      const top = player.deck[0];
      return { kind: 'options', prompt: `${choice.source}: the top card of your deck is ${top ? cardName(top) : 'none (your deck is empty)'}. Discard your hand, then draw 5 cards from`, labels: ['The top of your deck', 'The bottom of your deck'] };
    }
    case 'hiker': {
      const deck = choice.own ? player.deck : state.players[opponentOfChoice(state, choice)]!.deck;
      const cards = deck.filter((c) => choice.looked.includes(c.uid));
      return { kind: 'oppHand', prompt: `${choice.source}: choose the card to put on top of ${choice.own ? 'your' : "your opponent's"} deck (the others are shuffled back)`, cards, options: cards };
    }
    case 'redCard': {
      const opp = state.players[opponentOfChoice(state, choice)]!;
      return { kind: 'options', prompt: `${choice.source}: your opponent's hand is ${opp.hand.map((c) => cardName(c)).join(', ') || 'empty'}. Have them shuffle it into their deck and draw as many cards?`, labels: ['Shuffle and draw', 'Leave it'] };
    }
    case 'pealTarget':
      return { kind: 'ownPokemon', purpose: 'attach', prompt: `${choice.source}: you may click one of your Pokémon to attach Energy cards from the top 5 cards of your deck to (the others are discarded)`, options: targetsOf(player), optional: true };
    case 'cursedEyes': {
      const opp = state.players[opponentOfChoice(state, choice)]!;
      if (choice.from === undefined) return { kind: 'oppPokemon', prompt: `${choice.source}: you may click one of your opponent's Pokémon to move up to 3 damage counters from`, options: targetsOf(opp).filter((t) => atTarget(opp, t)!.damage > 0), optional: true };
      return { kind: 'oppPokemon', prompt: `${choice.source}: click another of your opponent's Pokémon to move them to`, options: targetsOf(opp).filter((t) => t !== choice.from) };
    }
    case 'skillHack': {
      const opp = state.players[opponentOfChoice(state, choice)]!;
      const card = opp.hand.find((c) => c.uid === choice.cardUid);
      if (!card) {
        // Hypnotic Reign: a Pokémon to discard, whose attack (not a GX attack) is used; the player may pick none.
        if (choice.discardIt) return { kind: 'oppHand', prompt: `${choice.source}: you may discard a Pokémon from your opponent's hand and use one of its attacks (not a GX attack)`, cards: opp.hand, options: opp.hand.filter((c) => skillHackFits(state.cards, c, choice.nonGX)), optional: true };
        return { kind: 'oppHand', prompt: `${choice.source}: choose a Basic Pokémon or Evolution card in your opponent's hand to copy an attack of`, cards: opp.hand, options: opp.hand.filter((c) => skillHackFits(state.cards, c)) };
      }
      return { kind: 'options', prompt: `${choice.source}: choose ${cardName(card)}'s attack to ${choice.discardIt ? 'use' : 'copy'}`, labels: hackable((lookupCard(state.cards, card.defId) as PokemonCardDef).attacks, !!choice.nonGX).map((a) => a.name) };
    }
    case 'ownCounters':
      return { kind: 'ownPokemon', purpose: 'benchDamage', prompt: `${choice.source}: click one of your Pokémon to put ${choice.count} damage counters on`, options: targetsOf(player) };
    case 'handToBench': {
      const options = openBenchSlot(player, state.cards, activeStadium(state)?.card) < 0 ? [] : player.hand.filter((c) => handToBenchFits(state.cards, choice.names, c) && (!choice.restored || !!(lookupCard(state.cards, c.defId) as PokemonCardDef).restored));
      return { kind: 'pickFromHand', prompt: `${choice.source}: ${choice.optional ? 'you may put' : 'put'} ${choice.names.join(', ')} from your hand onto your Bench${choice.restored ? '' : ' (as a Basic Pokémon)'}`, options, ...(choice.optional && { optional: true }) };
    }
    case 'blissful':
      return { kind: 'ownPokemon', purpose: 'heal', prompt: `${choice.source}: you may click your Pokémon, one at a time, to discard all their Energy cards and remove all their damage counters`, options: blissfulTargets(player), optional: true };
    case 'deltaSwitch': {
      const card = choice.cardUid ? [player.active, ...player.bench].flatMap((p) => p?.energy ?? []).find((e) => e.uid === choice.cardUid) : undefined;
      if (card) return { kind: 'ownPokemon', purpose: 'attach', prompt: `${choice.source}: click the Pokémon to move ${cardName(card)} to`, options: deltaTargets(player, choice) };
      // The prompt says what the power or card moves (the user's, 2026-11-28: "(not Mewtwo)" was Delta Switch's alone).
      const kept = choice.exclude ? [player.active, ...player.bench].find((p) => p?.card.uid === choice.exclude) : undefined;
      const which = choice.anyEnergy ? 'Energy cards' : `basic ${(choice.types ?? (choice.type ? [choice.type] : [])).map((t) => `${typeName(t)} `).join('or ')}Energy cards`;
      return { kind: 'pickAttached', prompt: `${choice.source}: you may move ${choice.once ? `a ${which.replace(/cards$/, 'card')}` : which} attached to your Pokémon to ${choice.once ? 'another of your' : 'your other'} Pokémon${kept ? ` (not ${pokemonName(state, kept)})` : ''}${choice.once ? '' : ', one at a time'}`, options: deltaEnergy(state, player, choice), optional: true };
    }
    case 'supernatural': {
      const opp = state.players[opponentOfChoice(state, choice)]!;
      const card = choice.cardUid && supernaturalPile(player, opp, choice).find((c) => c.uid === choice.cardUid);
      if (card) {
        const resolved = resolveTrainerChoices(trainerSituation(state, player, opp, card), choice.choices ?? {});
        if ('need' in resolved && resolved.need) return supernaturalView(choice, resolved.need);
      }
      const options = supernaturalCards(state, player, opp, choice.fromDiscard, choice.own, choice.ownDiscard, choice.ownHand);
      if (choice.ownHand) return { kind: 'pickFromHand', prompt: `${choice.source}: you may discard a Supporter card from your hand to use its effect`, options, optional: true };
      if (choice.ownDiscard) return { kind: 'pickFromDiscard', prompt: `${choice.source}: you may choose a Supporter card in your discard pile to use its effect`, options, optional: true };
      const where = choice.fromDiscard ? 'discard pile' : 'hand';
      const prompt = choice.own
        ? options.length ? `${choice.source}: you may use the effect of your Supporter card in play` : `${choice.source}: you have no Supporter card in play whose effect you can use`
        : options.length ? `${choice.source}: you may choose a Supporter card in your opponent's ${where} to use its effect` : `${choice.source}: your opponent has no Supporter card you can use`;
      if (choice.fromDiscard) return { kind: 'pickFromDiscard', prompt, options, optional: true };
      return { kind: 'oppHand', prompt, cards: opp.hand, options, optional: true };
    }
  }
}

const isEvolutionCard = (cards: CardLibrary, c: CardInstance) => {
  const d = lookupCard(cards, c.defId);
  return isPokemonCard(d) && d.stage !== 'basic';
};

/** Evolves `p` with `card` (from the hand or deck, by an effect): as playing an Evolution card does, without the usual limits. */
export function evolveWith(state: GameState, owner: PlayerState, p: InPlayPokemon, card: CardInstance, from: string) {
  addLog(state, `Evolved ${lookupCard(state.cards, p.card.defId).name} into ${lookupCard(state.cards, card.defId).name} ${from}.`, owner.id);
  p.evolvedFrom.push(p.card);
  p.card = card;
  p.playedTurn = state.turn;
  clearOnLeavingActive(p);
  evolvedHook(state, owner.id, p);
}

/** Answers the pending choices Skyridge's cards add. */
function resolveSkyridge(state: GameState, me: PlayerState, choice: SkyridgeChoice, answer: { cardUid?: string; order?: string[]; target?: Target; count?: number }): string | null {
  const name = (c: CardInstance) => lookupCard(state.cards, c.defId).name;
  const opp = state.players[opponentOfChoice(state, choice)]!;
  const view = skyridgeView(state, choice);
  const picked = 'options' in view && view.kind !== 'oppPokemon' ? (view.options as CardInstance[]).find((c) => c.uid === answer.cardUid) : undefined;
  delete state.pendingChoice;
  const again = (next: PendingChoice) => {
    state.pendingChoice = next;
    return null;
  };
  /** The answer was no good: the choice is put back to be answered again, and `message` says what was wrong. */
  const retry = (next: PendingChoice, message: string) => {
    state.pendingChoice = next;
    return message;
  };
  /** Nothing is offered to pick: the question is over (logged as `what`), or it could never be answered. */
  const offered = 'options' in view && Array.isArray(view.options) && view.options.length > 0;
  const nothing = (what: string) => (addLog(state, `${choice.source}: ${what}.`, me.id), null);
  switch (choice.kind) {
    case 'stadiumFacing': {
      if (answer.count !== 0 && answer.count !== 1) return retry(choice, 'Choose which way it faces');
      // (Gone from play meanwhile: nothing to turn.)
      const played = stadiumInPlay(state);
      if (played?.card.uid !== choice.card) return null;
      played.facing = answer.count === 1 ? me.id : opp.id;
      addLog(state, `${choice.source}: it faces ${answer.count === 1 ? 'you' : 'your opponent'}.`, me.id);
      return null;
    }
    case 'mayUse': {
      if (answer.count !== 0 && answer.count !== 1) return retry(choice, 'Yes or no');
      const p = atTarget(me, choice.target);
      if (answer.count === 1 || !p) return null;
      // Power Cancel and Power Spray (the user's, 2026-11-14): a Poké-Power its player chooses to use here (this question is
      // the Pokémon's own power's, not an Energy card's or a Tool's) is asked about first, as usePower asks it; never an Ability.
      const effect = pokemonPower(p);
      if (effect && isPokePower(effect) && (effect.powerName ?? inPlayDef(state.cards, p).power?.name) === choice.source && askPowerCancel(state, me, opp, choice.target, { choices: {}, mayUse: choice })) return null;
      if (choice.power === 'breakwing') {
        // Breakwing: every Pokémon Tool on the opponent's Pokémon discarded.
        for (const q of [opp.active, ...opp.bench]) {
          while (q && heldTool(state.cards, q)) {
            addLog(state, `${choice.source}: discarded ${heldTool(state.cards, q)!.name} from ${name(q.card)}.`, me.id);
            discardTool(state, opp, q);
          }
        }
        return null;
      }
      if (choice.power === 'legendaryAscent') {
        // It's switched with the Active Pokémon; then basic Energy cards of its type may move to it from the player's other Pokémon.
        const locked = activeLocked(state, me.id);
        if (locked) return addLog(state, locked, me.id), null;
        if (typeof choice.target === 'number') swapActive(state, me, choice.target);
        const type = inPlayDef(state.cards, p).type;
        return otherBasicEnergy(state, me, p, type).length ? again({ player: me.id, source: choice.source, kind: 'moveAttached', target: 'active', type }) : null;
      }
      if (choice.power === 'dragonBoost') {
        // Dragon Boost: any basic Energy cards from the player's other Pokémon to Rayquaza ex, one at a time.
        return otherBasicEnergy(state, me, p).length ? again({ player: me.id, source: choice.source, kind: 'moveAttached', target: choice.target }) : null;
      }
      if (choice.power === 'lightningBurst') {
        // Lightning Burst: the opponent switches their Active Pokémon with a Benched one of their choice.
        const slots = opp.bench.flatMap((q, i) => (q ? [i] : []));
        const locked = activeLocked(state, opp.id);
        if (!slots.length || locked) return addLog(state, locked ?? 'Your opponent has no Benched Pokémon.', me.id), null;
        if (slots.length === 1) return swapActive(state, opp, slots[0]!), null;
        return again({ player: opp.id, source: choice.source, kind: 'switchIn' });
      }
      if (choice.power === 'excavate') {
        const top = me.deck.shift();
        if (top) {
          toDiscard(me, top);
          addLog(state, `${choice.source}: discarded the top card of the deck (${name(top)}).`, me.id);
        }
        return null;
      }
      if (choice.power === 'flameDash') {
        // Flame Dash: Arcanine switched in; any Energy cards of the old Active Pokémon may follow it.
        const locked = activeLocked(state, me.id);
        if (locked || typeof choice.target !== 'number') return locked && addLog(state, locked, me.id), null;
        const slot = choice.target;
        swapActive(state, me, slot);
        return me.bench[slot]?.energy.some((e) => !e.provides) ? again({ player: me.id, source: choice.source, kind: 'shiftEnergy', from: slot, to: 'active', any: true }) : null;
      }
      if (choice.power === 'reverseTime') {
        if (discardsLocked([me, opp], state.cards)) return addLog(state, 'Allergic Pollen: cards in discard piles are not affected.', me.id), null;
        return again({ player: me.id, source: choice.source, kind: 'discardToDeck', count: 3, of: 3, filter: 'pokemonNoLvxOrBasicEnergy', toTop: true });
      }
      if (choice.power === 'letLoose') {
        // Let Loose: each hand into its deck; the player draws up to 4, then the opponent.
        for (const side of [me, opp]) {
          [side.deck, state.rngState] = shuffle([...side.deck, ...side.hand], state.rngState);
          addLog(state, `${choice.source}: shuffled ${side.hand.length} card${side.hand.length === 1 ? '' : 's'} from the hand into the deck.`, side.id);
          side.hand = [];
        }
        if (opp.deck.length) (state.queuedChoices ??= []).push({ player: opp.id, source: choice.source, kind: 'drawCount', max: 4 });
        return me.deck.length ? again({ player: me.id, source: choice.source, kind: 'drawCount', max: 4 }) : null;
      }
      // Marshadow's Let Loose: each hand shuffled into its deck, then each player draws 4 cards.
      if (choice.power === 'letLooseFour') {
        for (const side of [me, opp]) {
          [side.deck, state.rngState] = shuffle([...side.deck, ...side.hand], state.rngState);
          side.hand = side.deck.splice(0, 4);
          addLog(state, `${choice.source}: shuffled the hand into the deck and drew ${side.hand.length} card${side.hand.length === 1 ? '' : 's'}.`, side.id);
        }
        return null;
      }
      if (choice.power === 'spookyWhirlpool') {
        [opp.deck, state.rngState] = shuffle([...opp.deck, ...opp.hand], state.rngState);
        opp.hand = opp.deck.splice(0, 6);
        addLog(state, `${choice.source}: shuffled the hand into the deck and drew ${opp.hand.length} cards.`, opp.id);
        return null;
      }
      if (choice.power === 'unownCure') {
        if (me.active) {
          clearSpecialConditions(me.active);
          addLog(state, `${choice.source}: ${name(me.active.card)} recovered from its Special Conditions.`, me.id);
        }
        return null;
      }
      if (choice.power === 'selfGeneration') return me.hand.some((c) => isEnergyCardOf(c, state.cards, 'lightning')) ? again({ player: me.id, source: choice.source, kind: 'attachFromHand', type: 'lightning', count: 2, target: choice.target }) : null;
      if (choice.power === 'mapping') return me.deck.length ? again({ player: me.id, source: choice.source, kind: 'pickFromDeck', filter: 'stadium', reveal: true, optional: true }) : null;
      if (choice.power === 'clawSnag') return opp.hand.length ? again({ player: me.id, source: choice.source, kind: 'oppHandTrainer', any: true, place: 'discard' }) : null;
      if (choice.power === 'unownDark') return me.deck.length ? again({ player: me.id, source: choice.source, kind: 'pickFromDeck', filter: 'typedEnergy', type: 'darkness', reveal: true, optional: true }) : null;
      if (choice.power === 'stardustSong') {
        if (discardsLocked([me, opp], state.cards)) return addLog(state, 'Allergic Pollen: cards in discard piles are not affected.', me.id), null;
        const heads = [0, 1, 2].filter(() => flipCoin(state, choice.source, me.id)).length;
        return heads && me.discard.some((c) => isBasicEnergyOf(state.cards, c, 'psychic')) ? again({ player: me.id, source: choice.source, kind: 'attachFromDiscard', count: heads, target: choice.target, type: 'psychic' }) : null;
      }
      if (choice.power === 'celebrationWind') return [me.active, ...me.bench].filter((q) => q).length > 1 ? again({ player: me.id, source: choice.source, kind: 'deltaSwitch', exclude: '', anyEnergy: true }) : null;
      if (choice.power === 'hotSnort') {
        if (opp.active && flipCoin(state, choice.source, me.id)) afflictBetweenTurns(state, opp.id, opp.active, 'burned');
        return null;
      }
      if (choice.power === 'unownReturn') return [me.active, ...me.bench].some((q) => q?.energy.some((e) => !e.provides)) ? again({ player: me.id, source: choice.source, kind: 'returnEnergy' }) : null;
      if (choice.power === 'unownFlash') return me.deck.length ? again({ player: me.id, source: choice.source, kind: 'arrangeTop', count: Math.min(5, me.deck.length) }) : null;
      if (choice.power === 'blissfulNurse') {
        for (const q of [me.active, ...me.bench]) {
          if (!q?.damage) continue;
          const energy = q.energy.filter((e) => !e.provides);
          q.energy = q.energy.filter((e) => e.provides);
          toDiscard(me, ...energy);
          q.damage = 0;
          addLog(state, `${choice.source}: removed all damage counters from ${name(q.card)}${energy.length ? ` and discarded ${energy.length} Energy card${energy.length === 1 ? '' : 's'}` : ''}.`, me.id);
        }
        return null;
      }
      if (choice.power === 'oceanGrow') {
        const top = me.deck.splice(0, 5);
        const energy = top.filter((c) => lookupCard(state.cards, c.defId).kind === 'energy');
        p.energy.push(...energy);
        toDiscard(me, ...top.filter((c) => !energy.includes(c)));
        addLog(state, `${choice.source}: attached ${energy.length} Energy card${energy.length === 1 ? '' : 's'} to ${name(p.card)} and discarded ${top.length - energy.length} card${top.length - energy.length === 1 ? '' : 's'}.`, me.id);
        return null;
      }
      if (choice.power === 'dowsingCode') return me.discard.some((c) => trainerEffect(c.defId)?.tool) && !discardsLocked([me, opp], state.cards) ? again({ player: me.id, source: choice.source, kind: 'discardToDeck', count: 2, of: 2, filter: 'tool' }) : null;
      if (choice.power === 'doubleFall') {
        me.doubleFallTurn = state.turn;
        addLog(state, `${choice.source}: 1 more Prize card for each Pokémon Salamence's attacks Knock Out this turn.`, me.id);
        return null;
      }
      if (choice.power === 'disruptingSpy') return opp.deck.length ? again({ player: me.id, source: choice.source, kind: 'arrangeTop', count: Math.min(4, opp.deck.length), deckOwner: opp.id }) : null;
      if (choice.power === 'darknessSend') {
        const heads = [0, 1, 2].filter(() => flipCoin(state, choice.source, me.id)).length;
        const gone = opp.deck.splice(0, heads);
        (opp.lostZone ??= []).push(...gone);
        if (gone.length) addLog(state, `${choice.source}: the top ${gone.length} card${gone.length === 1 ? '' : 's'} of the deck went to the Lost Zone.`, opp.id);
        return null;
      }
      // Unruly Claw: an Energy card off the opponent's Active Pokémon, picked as Super Removal's.
      if (choice.power === 'unrulyClaw') return opp.active?.energy.some((e) => !e.provides) ? again({ player: me.id, source: choice.source, kind: 'removeEach', targets: ['active'] }) : null;
      if (choice.power === 'topplingWind') {
        const top = opp.deck.splice(0, 3);
        toDiscard(opp, ...top);
        addLog(state, `${choice.source}: discarded the top ${top.length} card${top.length === 1 ? '' : 's'} of the deck.`, opp.id);
        return null;
      }
      if (choice.power === 'brightLook') return opp.bench.some(Boolean) ? again({ player: me.id, source: choice.source, kind: 'oppBenchPick', purpose: 'gust' }) : null;
      if (choice.power === 'flashBite') return [opp.active, ...opp.bench].some(Boolean) ? again({ player: me.id, source: choice.source, kind: 'placeCounters', count: 1 }) : null;
      if (choice.power === 'healingBreath') {
        for (const q of [me.active, ...me.bench]) if (q && isPokemonSP(inPlayDef(state.cards, q).name)) q.damage = 0;
        addLog(state, `${choice.source}: healed each of your Pokémon SP.`, me.id);
        return null;
      }
      if (choice.power === 'emperorAura') {
        opp.noAttachUntil = state.turn + 1;
        addLog(state, `${choice.source}: your opponent can't attach Energy cards from their hand during their next turn.`, me.id);
        return null;
      }
      if (choice.power === 'blazeDance') {
        if (!flipCoin(state, choice.source, me.id) || !me.deck.length) return null;
        return again({ player: me.id, source: choice.source, kind: 'pickFromDeck', filter: 'energyType', type: 'fire', attach: true, count: 4, optional: true });
      }
      if (choice.power === 'sunshineSong') {
        const names = [...new Set([me.active, ...me.bench].flatMap((q) => (q && hasType(inPlayDef(state.cards, q), 'grass') ? [lookupCard(state.cards, q.card.defId).name] : [])))];
        return names.length && me.deck.length ? again({ player: me.id, source: choice.source, kind: 'evolveMany', names, done: [], limits: true }) : null;
      }
      if (choice.power === 'evolutionaryGas') {
        if (!opp.active) return null;
        (opp.active.effects ??= {}).fizzle = state.turn + 1;
        markNotByAttack(opp.active, 'fizzle');
        addLog(state, `${choice.source}: ${name(opp.active.card)}'s attack next turn does nothing.`, me.id);
        return null;
      }
      if (choice.power === 'curseBreath') {
        if ((me.powerTurns?.['Curse Breath'] ?? -1) >= state.turn) return addLog(state, 'You already used Curse Breath this turn.', me.id), null;
        me.powerTurns = { ...me.powerTurns, 'Curse Breath': state.turn };
        for (const q of [me.active, ...me.bench, opp.active, ...opp.bench]) if (q?.damage) q.damage += 10;
        addLog(state, `${choice.source}: a damage counter on every Pokémon that had any.`, me.id);
        return null;
      }
      if (choice.power === 'timeWalk') return me.prizes.some((c) => !me.faceUpPrizes?.includes(c.uid)) ? again({ player: me.id, source: choice.source, kind: 'timeWalk' }) : null;
      if (choice.power === 'setUp' || choice.power === 'setUpSix') {
        const drawn = me.deck.splice(0, Math.max(0, (choice.power === 'setUp' ? 7 : 6) - me.hand.length));
        me.hand.push(...drawn);
        addLog(state, `${choice.source}: drew ${drawn.length} card${drawn.length === 1 ? '' : 's'}.`, me.id);
        return null;
      }
      if (choice.power === 'psychicBind') {
        opp.powerTurns = { ...opp.powerTurns, 'Psychic Lock': state.turn + 1 };
        addLog(state, `${choice.source}: your opponent can't use Poké-Powers during their next turn.`, me.id);
        return null;
      }
      if (choice.power === 'unownBang') {
        if (flipCoin(state, choice.source, me.id)) return again({ player: me.id, source: choice.source, kind: 'placeCounters', count: 2, active: true, together: true });
        return again({ player: me.id, source: choice.source, kind: 'ownCounters', count: 2 });
      }
      if (choice.power === 'junk') {
        if (!flipCoin(state, choice.source, me.id)) return null;
        if (discardsLocked([me, opp], state.cards)) return addLog(state, 'Allergic Pollen: cards in discard piles are not affected.', me.id), null;
        return me.discard.some((c) => isTrainerCard(lookupCard(state.cards, c.defId))) ? again({ player: me.id, source: choice.source, kind: 'discardToHand', count: 1, filter: 'trainer', reveal: true }) : null;
      }
      // Molting: a Shedinja from the discard pile onto the Bench (an Ability: Allergic Pollen doesn't stop it).
      if (choice.power === 'molting') {
        const slot = openBenchSlot(me, state.cards, activeStadium(state)?.card);
        const shedinja = me.discard.find((c) => lookupCard(state.cards, c.defId).name === 'Shedinja');
        if (slot < 0 || !shedinja) return null;
        me.discard = me.discard.filter((c) => c !== shedinja);
        me.bench[slot] = newInPlay(shedinja, state.turn);
        addLog(state, `${choice.source}: put Shedinja onto the Bench from the discard pile.`, me.id);
        return null;
      }
      // Hazardous Evolution: the opponent's Active Pokémon Paralyzed and Poisoned, 3 damage counters between turns.
      if (choice.power === 'hazardousEvolution') {
        const target = opp.active;
        if (!target) return null;
        afflictBetweenTurns(state, opp.id, target, 'paralyzed');
        afflictBetweenTurns(state, opp.id, target, 'poisoned');
        if (target.poison) target.poison = 30;
        return null;
      }
      // Hard Shell Evolution: no damage to it from the opponent's attacks through their next turn (attacks.ts' barriers).
      if (choice.power === 'hardShellEvolution') {
        const p = atTarget(me, choice.target);
        if (!p) return null;
        (p.effects ??= {}).damageProof = state.turn + 1;
        markNotByAttack(p, 'damageProof');
        addLog(state, `${choice.source}: damage done to ${name(p.card)} by your opponent's attacks is prevented until the end of their next turn.`, me.id);
        return null;
      }
      // Charmed Charm: the opponent's Active Pokémon Confused, through the usual protections.
      if (choice.power === 'charmedCharm') {
        if (opp.active) afflictBetweenTurns(state, opp.id, opp.active, 'confused');
        return null;
      }
      // Mountain Pass: the top card of the opponent's deck (a Supporter card) put in their Lost Zone.
      if (choice.power === 'mountainPass') {
        const top = opp.deck.shift();
        if (!top) return null;
        (opp.lostZone ??= []).push(top);
        addLog(state, `${choice.source}: ${name(top)} from the top of the deck went to the Lost Zone.`, opp.id);
        return null;
      }
      if (choice.power === 'castOffShell') {
        const slot = openBenchSlot(me, state.cards, activeStadium(state)?.card);
        const isShedinja = (c: CardInstance) => lookupCard(state.cards, c.defId).name === 'Shedinja';
        const fromHand = me.hand.find(isShedinja);
        const fromDiscard = discardsLocked([me, opp], state.cards) ? undefined : me.discard.find(isShedinja);
        const shedinja = fromHand ?? fromDiscard;
        if (slot < 0 || !shedinja) return null;
        if (fromHand) me.hand = me.hand.filter((c) => c !== shedinja);
        else me.discard = me.discard.filter((c) => c !== shedinja);
        me.bench[slot] = { ...newInPlay(shedinja, state.turn), asBasic: true };
        addLog(state, `${choice.source}: put Shedinja onto the Bench from the ${fromHand ? 'hand' : 'discard pile'}.`, me.id);
        return null;
      }
      if (choice.power === 'shootPoison') {
        if (!opp.active) return null;
        afflictBetweenTurns(state, opp.id, opp.active, 'paralyzed');
        afflictBetweenTurns(state, opp.id, opp.active, 'poisoned');
        return null;
      }
      if (choice.power === 'ironShell') {
        if (flipCoin(state, choice.source, me.id)) return null;
        for (const q of [me.active, ...me.bench, opp.active, ...opp.bench]) if (q && lookupCard(state.cards, q.card.defId).name !== 'Forretress') q.damage += 20;
        addLog(state, `${choice.source}: 2 damage counters on every Pokémon but Forretress.`, me.id);
        return null;
      }
      // Evoshock: Paralyzed, no flip.
      if (choice.power === 'freezingScreech' || choice.power === 'darknessShade' || choice.power === 'evoshock') {
        if (!opp.active || (choice.power === 'freezingScreech' && !flipCoin(state, choice.source, me.id))) return null;
        afflictBetweenTurns(state, opp.id, opp.active, choice.power === 'darknessShade' ? 'asleep' : 'paralyzed');
        return null;
      }
      if (choice.power === 'flameCharge') {
        if (!flipCoin(state, choice.source, me.id)) return null;
        if (discardsLocked([me, opp], state.cards)) return addLog(state, 'Allergic Pollen: cards in discard piles are not affected.', me.id), null;
        return me.discard.some((c) => isBasicEnergyOf(state.cards, c, 'fire')) ? again({ player: me.id, source: choice.source, kind: 'attachFromDiscard', count: 3, target: choice.target, type: 'fire' }) : null;
      }
      if (choice.power === 'sheetLightning' || choice.power === 'dragonPulse') {
        const heads = choice.power === 'sheetLightning' ? (flipCoin(state, choice.source, me.id) ? 1 : 0) : [0, 1, 2].filter(() => flipCoin(state, choice.source, me.id)).length;
        const hit = choice.power === 'sheetLightning' ? [opp.active, ...opp.bench] : opp.bench;
        for (const q of hit) if (q && heads) q.damage += 10 * heads;
        if (heads) addLog(state, `${choice.source}: ${heads} damage counter${heads === 1 ? '' : 's'} on each of your opponent's ${choice.power === 'sheetLightning' ? '' : 'Benched '}Pokémon.`, me.id);
        return null;
      }
      // Initialize: the highest Stage Evolution card of each of the opponent's Evolved Pokémon, the Active one too, into their hand.
      if (choice.power === 'initialize') {
        for (const q of [opp.active, ...opp.bench]) {
          if (!q || !devolvable(state.cards, q)) continue;
          const top = removeTopEvolution(state, opp, q);
          opp.hand.push(top);
          clearOnLeavingActive(q);
          addLog(state, `${choice.source}: ${name(top)} went back into the hand.`, opp.id);
        }
        return null;
      }
      if (choice.power === 'primalSwirl') {
        if ((me.powerTurns?.['Primal Swirl'] ?? -1) >= state.turn) return addLog(state, 'You already used Primal Swirl this turn.', me.id), null;
        me.powerTurns = { ...me.powerTurns, 'Primal Swirl': state.turn };
        for (const q of opp.bench) {
          if (!q || !devolvable(state.cards, q)) continue;
          const top = removeTopEvolution(state, opp, q);
          opp.hand.push(top);
          clearOnLeavingActive(q);
          addLog(state, `${choice.source}: ${name(top)} went back into the hand.`, opp.id);
        }
        return null;
      }
      if (choice.power === 'modeCrash') {
        for (const q of [opp.active, ...opp.bench]) {
          const gone = q?.energy.filter((e) => isSpecialEnergy(state.cards, e)) ?? [];
          if (!q || !gone.length) continue;
          q.energy = q.energy.filter((e) => !gone.includes(e));
          toDiscard(opp, ...gone.map(cleanCard));
          addLog(state, `${choice.source}: discarded ${gone.length} Special Energy card${gone.length === 1 ? '' : 's'} from ${name(q.card)}.`, opp.id);
        }
        return null;
      }
      if (choice.power === 'sereneGrace' || choice.power === 'sereneGraceEight') {
        if (!me.deck.length) return null;
        const n = choice.power === 'sereneGrace' ? 10 : 8;
        return again({ player: me.id, source: choice.source, kind: 'pickFromTop', looked: me.deck.slice(0, n).map((c) => c.uid), take: n, basicEnergy: true, anyTarget: true });
      }
      // Max Wind: all damage healed from one of the player's Pokémon, picked next.
      if (choice.power === 'maxWind') return damagedTargets(me).length ? again({ player: me.id, source: choice.source, kind: 'removeDamage', all: true }) : null;
      // Bursting Spores: the opponent's Active Pokémon Asleep and Poisoned, through the usual protections.
      if (choice.power === 'burstingSpores') {
        for (const affliction of ['asleep', 'poisoned'] as const) if (opp.active) afflictBetweenTurns(state, opp.id, opp.active, affliction);
        return null;
      }
      // Dimension Breach: a Special Energy card discarded from the opponent's Active Pokémon (the player's pick).
      if (choice.power === 'dimensionBreach') return opp.active?.energy.some((e) => !e.provides && isSpecialEnergy(state.cards, e)) ? again({ player: me.id, source: choice.source, kind: 'removeEach', targets: ['active'], onlySpecial: true }) : null;
      // Pantomime: a face-down Prize card (one at random: they're face down) switched with the top card of the deck.
      if (choice.power === 'pantomime') {
        const down = me.prizes.flatMap((c, i) => (me.faceUpPrizes?.includes(c.uid) ? [] : [i]));
        const top = down.length ? me.deck.shift() : undefined;
        if (!top) return null;
        const [r, next] = nextRandom(state.rngState);
        state.rngState = next;
        const i = down[Math.floor(r * down.length)]!;
        me.deck.unshift(me.prizes[i]!);
        me.prizes[i] = top;
        addLog(state, `${choice.source}: switched a Prize card with the top card of the deck.`, me.id);
        return null;
      }
      // Burning Fighter: the top 5 cards discarded, the Fire Energy cards (basic or Special) among them attached to it.
      if (choice.power === 'burningFighter') {
        const top = me.deck.splice(0, 5);
        const fire = top.filter((c) => { const d = lookupCard(state.cards, c.defId); return d.kind === 'energy' && (d.energyType === 'fire' || isEnergyCardOf(c, state.cards, 'fire')); });
        toDiscard(me, ...top.filter((c) => !fire.includes(c)));
        p.energy.push(...fire);
        addLog(state, `${choice.source}: discarded ${top.length} card${top.length === 1 ? '' : 's'}${fire.length ? `, attaching ${fire.map((c) => name(c)).join(', ')} to ${name(p.card)}` : ''}.`, me.id);
        return null;
      }
      // Dedechange: the hand discarded, then 6 cards drawn (1 Dedechange a turn, whichever Dedenne-GX).
      if (choice.power === 'dedechange') {
        me.powerTurns = { ...me.powerTurns, Dedechange: state.turn };
        const hand = me.hand.splice(0);
        toDiscard(me, ...hand);
        me.hand.push(...me.deck.splice(0, 6));
        addLog(state, `${choice.source}: discarded ${hand.length} card${hand.length === 1 ? '' : 's'} and drew ${me.hand.length}.`, me.id);
        return null;
      }
      // Stormy Winds: the top 3 cards discarded, then a basic Energy card from the discard pile attached to it.
      if (choice.power === 'stormyWinds') {
        const top = me.deck.splice(0, 3);
        toDiscard(me, ...top);
        addLog(state, `${choice.source}: discarded ${top.map((c) => name(c)).join(', ') || 'nothing'} from the top of the deck.`, me.id);
        return basicEnergyIn(state.cards, me.discard).length ? again({ player: me.id, source: choice.source, kind: 'attachFromDiscard', count: 1, target: choice.target }) : null;
      }
      // Empty Light: both Active Pokémon Confused and Poisoned (the opponent's first), through the usual protections.
      if (choice.power === 'emptyLight') {
        for (const side of [opp, me]) for (const affliction of ['confused', 'poisoned'] as const) if (side.active) afflictBetweenTurns(state, side.id, side.active, affliction);
        return null;
      }
      // Gothic Fear: both Active Pokémon Confused (the opponent's first), through the usual protections.
      if (choice.power === 'gothicFear') {
        for (const side of [opp, me]) if (side.active) afflictBetweenTurns(state, side.id, side.active, 'confused');
        return null;
      }
      // Kinesis: 2 damage counters on the opponent's Active Pokémon, then 3 on one of their Benched Pokémon (none on one with θ Stop).
      if (choice.power === 'kinesis') {
        if (opp.active && !thetaStop(state.cards, opp.active)) {
          opp.active.damage += 20;
          addLog(state, `${choice.source}: 2 damage counters on ${name(opp.active.card)}.`, me.id);
        }
        const skip = opp.bench.flatMap((q) => (q && thetaStop(state.cards, q) ? [q.card.uid] : []));
        return opp.bench.some((q) => q && !skip.includes(q.card.uid)) ? again({ player: me.id, source: choice.source, kind: 'placeCounters', count: 3, together: true, ...(skip.length && { skip }) }) : null;
      }
      // Raging Roar: a basic Darkness Energy card from the discard pile onto Tyranitar for each Prize card the opponent has taken.
      if (choice.power === 'ragingRoar') {
        const n = Math.max(0, PRIZE_COUNT - opp.prizes.length);
        return n && me.discard.some((c) => isBasicEnergyOf(state.cards, c, 'darkness')) ? again({ player: me.id, source: choice.source, kind: 'attachFromDiscard', count: n, target: choice.target, type: 'darkness' }) : null;
      }
      // Mischievous Fang: every Pokémon Tool card on the opponent's Active Pokémon discarded (none on one with θ Stop).
      // Mist Concealment: every effect of the opponent's attacks, damage too, prevented on the Greninja next turn.
      // Hot Poison: the opponent's Active Pokémon Burned and Poisoned, through the usual protections.
      if (choice.power === 'hotPoison') {
        if (opp.active) for (const a of ['burned', 'poisoned'] as const) afflictBetweenTurns(state, opp.id, opp.active, a);
        return null;
      }
      // Fresh Egg: 80 damage healed from the player's Active Pokémon.
      if (choice.power === 'freshEgg') {
        const healed = Math.min(80, me.active?.damage ?? 0);
        if (me.active && healed) {
          me.active.damage -= healed;
          addLog(state, `${choice.source}: healed ${healed} damage from ${name(me.active.card)}.`, me.id);
        }
        return null;
      }
      // Rake It In: 3 cards drawn.
      if (choice.power === 'rakeItIn') {
        const drawn = me.deck.splice(0, 3);
        me.hand.push(...drawn);
        addLog(state, `${choice.source}: drew ${drawn.length} card${drawn.length === 1 ? '' : 's'}.`, me.id);
        return null;
      }
      if (choice.power === 'mistConcealment') {
        const p = choice.target === undefined ? null : atTarget(me, choice.target);
        if (!p) return null;
        (p.effects ??= {}).preventAll = state.turn + 1;
        markNotByAttack(p, 'preventAll');
        addLog(state, `${choice.source}: every effect of your opponent's attacks is prevented on ${name(p.card)} next turn.`, me.id);
        return null;
      }
      if (choice.power === 'mischievousFang') {
        const q = opp.active;
        if (q && thetaStop(state.cards, q)) return addLog(state, `${choice.source}: θ Stop protects ${name(q.card)}.`, me.id), null;
        while (q && heldTool(state.cards, q)) {
          addLog(state, `${choice.source}: discarded ${heldTool(state.cards, q)!.name} from ${name(q.card)}.`, me.id);
          discardTool(state, opp, q);
        }
        return null;
      }
      // Play Ball: up to 3 Poké Ball cards from the discard pile into the hand (all the same card: no question).
      if (choice.power === 'playBall') {
        const balls = me.discard.filter((c) => name(c) === 'Poké Ball').slice(0, 3);
        me.discard = me.discard.filter((c) => !balls.includes(c));
        me.hand.push(...balls);
        addLog(state, balls.length ? `${choice.source}: put ${balls.length} Poké Ball card${balls.length === 1 ? '' : 's'} from the discard pile into the hand.` : `${choice.source}: no Poké Ball cards in the discard pile.`, me.id);
        return null;
      }
      // Twisted Incantation: the opponent's hand into their deck, then a card drawn for each of their Prize cards left.
      if (choice.power === 'twistedIncantation') {
        [opp.deck, state.rngState] = shuffle([...opp.deck, ...opp.hand], state.rngState);
        opp.hand = opp.deck.splice(0, opp.prizes.length);
        addLog(state, `${choice.source}: shuffled the hand into the deck and drew ${opp.hand.length} card${opp.hand.length === 1 ? '' : 's'}.`, opp.id);
        return null;
      }
      if (choice.power === 'aquaRecovery') {
        if (discardsLocked([me, opp], state.cards)) return addLog(state, 'Allergic Pollen: cards in discard piles are not affected.', me.id), null;
        return again({ player: me.id, source: choice.source, kind: 'discardToHand', count: 3, filter: 'waterPokemon', reveal: true });
      }
      if (choice.power === 'freezeUp') {
        // Freeze-up: 2 heads discard the opponent's Active Pokémon and its cards (not a Knock Out).
        const heads = [flipCoin(state, choice.source, me.id), flipCoin(state, choice.source, me.id)].every(Boolean);
        const target = opp.active;
        if (!heads || !target) return null;
        toDiscard(opp, ...cardsOf(target));
        opp.active = null;
        addLog(state, `${choice.source}: ${name(target.card)} and all cards attached to it were discarded.`, opp.id);
        return null;
      }
      if (choice.power === 'evolutionaryVitality') {
        // Evolutionary Vitality: the Energy cards among the top 5 into the hand, shown; the deck shuffled.
        const top = me.deck.slice(0, 5).filter((c) => lookupCard(state.cards, c.defId).kind === 'energy');
        me.deck = me.deck.filter((c) => !top.includes(c));
        me.hand.push(...top);
        [me.deck, state.rngState] = shuffle(me.deck, state.rngState);
        addLog(state, top.length ? `${choice.source}: took ${top.map(name).join(', ')} into the hand.` : `${choice.source}: there was no Energy card among the top 5.`, me.id);
        return null;
      }
      if (choice.power === 'sporprise') {
        // Sporprise: the opponent's Active Pokémon Confused and Poisoned.
        if (!opp.active) return null;
        afflictBetweenTurns(state, opp.id, opp.active, 'confused');
        afflictBetweenTurns(state, opp.id, opp.active, 'poisoned');
        return null;
      }
      if (choice.power === 'giantFan') {
        // Giant Fan: heads, one of the opponent's Pokémon (the player's pick) shuffled into their deck with its cards.
        if (!flipCoin(state, choice.source, me.id)) return null;
        return [opp.active, ...opp.bench].some(Boolean) ? again({ player: me.id, source: choice.source, kind: 'oppBenchPick', purpose: 'shuffle' }) : null;
      }
      if (choice.power === 'evolutionaryToxic') {
        // Evolutionary Toxic: the opponent's Active Pokémon Poisoned, 2 damage counters between turns.
        const target = opp.active;
        if (!target) return null;
        afflictBetweenTurns(state, opp.id, target, 'poisoned');
        if (target.poison) target.poison = 20;
        return null;
      }
      if (choice.power === 'sharpEye') {
        // Sharp Eye: the opponent's hand, then (with room on their Bench and a Basic Pokémon in it) one put down and switched in.
        const room = openBenchSlot(opp, state.cards, activeStadium(state)?.card) >= 0;
        const basic = room && opp.hand.some((c) => isBasicPokemon(lookupCard(state.cards, c.defId)));
        return again({ player: me.id, source: choice.source, kind: basic ? 'oppHandToActive' : 'lookOppHand' });
      }
      if (choice.power === 'earthFissure') {
        const top = opp.deck.splice(0, 3);
        toDiscard(opp, ...top);
        addLog(state, `${choice.source}: discarded the top ${top.length} cards of the deck${top.length ? ` (${top.map(name).join(', ')})` : ''}.`, opp.id);
        return null;
      }
      if (choice.power === 'crushChance') {
        const crushed = stadiumInPlay(state);
        if (!crushed) return null;
        addLog(state, `${choice.source}: ${name(crushed.card)} leaves play.`, me.id);
        retireStadium(state);
        return null;
      }
      if (choice.power === 'crimsonRay' || choice.power === 'yellowRay' || choice.power === 'blueRay') {
        for (const side of [me, opp]) {
          const a = side.active;
          if (!a) continue;
          if (choice.power === 'crimsonRay') afflictBetweenTurns(state, side.id, a, 'burned');
          else if (choice.power === 'yellowRay') {
            a.damage += 10;
            addLog(state, `${choice.source}: put a damage counter on ${name(a.card)}.`, side.id);
          } else {
            clearSpecialConditions(a);
            const healed = Math.min(30, a.damage);
            a.damage -= healed;
            addLog(state, `${choice.source}: removed every Special Condition and ${healed / 10} damage counters from ${name(a.card)}.`, side.id);
          }
        }
        return null;
      }
      if (choice.power === 'evoFlame') {
        // Evolutionary Flame: the opponent's Active Pokémon is now Burned and Confused, unless it can't be.
        if (opp.active) for (const condition of ['burned', 'confused'] as const) afflictBetweenTurns(state, opp.id, opp.active, condition);
        return null;
      }
      if (choice.power === 'evoThunder') {
        for (const q of [opp.active, ...opp.bench]) {
          if (!q) continue;
          q.damage += 10;
          addLog(state, `${choice.source}: put a damage counter on ${name(q.card)}.`, opp.id);
        }
        return null;
      }
      if (choice.power === 'evoSwirl') {
        // Evolutionary Swirl: the opponent's hand goes into their deck; then they draw up to 4 cards, as they choose.
        [opp.deck, state.rngState] = shuffle([...opp.deck, ...opp.hand], state.rngState);
        addLog(state, `${choice.source}: shuffled ${opp.hand.length} card${opp.hand.length === 1 ? '' : 's'} from the hand into the deck.`, opp.id);
        opp.hand = [];
        return opp.deck.length ? again({ player: opp.id, source: choice.source, kind: 'drawCount', max: 4 }) : null;
      }
      if (choice.power === 'froth') {
        // Froth: the opponent's Active Pokémon is now Paralyzed, unless it can't be.
        const target = opp.active;
        if (!target) return null;
        const effect = powerActive(target, state.cards, [me, opp]) ? pokemonPower(target) : undefined;
        if (conditionProof(inPlayDef(state.cards, target)) || conditionFree(target, state.cards, effect)) return addLog(state, `${name(target.card)} can't be affected by Special Conditions.`, opp.id), null;
        target.condition = 'paralyzed';
        target.paralyzedTurn = state.turn;
        addLog(state, `${choice.source}: ${name(target.card)} is now Paralyzed.`, opp.id);
        return null;
      }
      if (choice.power === 'belt') {
        // The Belt goes; then a card from the deck that evolves from the Active Pokémon goes on it (the deck shuffled either way).
        const belt = toolsOf(state.cards, p).find((t) => ['Team Aqua Belt', 'Team Magma Belt'].includes(t.name)) ?? heldTool(state.cards, p);
        if (belt) discardTool(state, me, p, belt.tool.card.uid);
        addLog(state, `${choice.source}: discarded ${belt?.name ?? 'the Belt'}.`, me.id);
        const current = lookupCard(state.cards, p.card.defId);
        const names = [...new Set(me.deck.map((c) => lookupCard(state.cards, c.defId)).filter((d): d is PokemonCardDef => d.kind === 'pokemon' && evolvesOnto(d, current)).map((d) => d.name))];
        if (names.length) return again({ player: me.id, source: choice.source, kind: 'evolveFromDeck', target: choice.target, names, ...(choice.betweenTurns && { betweenTurns: true }) });
        [me.deck, state.rngState] = shuffle(me.deck, state.rngState);
        return null;
      }
      if (choice.power === 'healingShower') {
        for (const side of [me, opp]) {
          for (const q of [side.active, ...side.bench]) {
            if (!q || !q.damage || inPlayDef(state.cards, q).ex) continue;
            q.damage = 0;
            addLog(state, `${choice.source}: removed all damage counters from ${name(q.card)}.`, side.id);
          }
        }
        return null;
      }
      if (choice.power === 'energyRecharge') {
        let heads = 0;
        for (let i = 0; i < 3; i++) if (flipCoin(state, choice.source, me.id)) heads++;
        if (heads && basicEnergyIn(state.cards, me.discard).length) return again({ player: me.id, source: choice.source, kind: 'attachFromDiscard', count: heads, target: choice.target });
      } else if (choice.power === 'flameVapor') {
        let heads = 0;
        for (let i = 0; i < 2; i++) if (flipCoin(state, choice.source, me.id)) heads++;
        const energy = opp.active?.energy.filter((e) => !e.provides).length ?? 0;
        if (Math.min(heads, energy)) return again({ player: me.id, source: choice.source, kind: 'removeEach', targets: Array<Target>(Math.min(heads, energy)).fill('active') });
      } else if (choice.power === 'streamingMantle') {
        // Both decks lose their top 3 first (neither player's picks change the other's deck), then each player's basic Energy go back.
        for (const player of [me, opp]) {
          const top = player.deck.splice(0, 3);
          toDiscard(player, ...top);
          addLog(state, `${choice.source}: discarded the top ${top.length} cards of the deck.`, player.id);
        }
        mantleEnergy(state, [me, opp], choice.source);
        return null;
      } else {
        // Retro Energy: up to 2 damage counters off, then its top card is discarded.
        const healed = Math.min(20, p.damage);
        p.damage -= healed;
        const top = p.card;
        if (p.evolvedFrom.length) {
          removeTopCard(p);
          toDiscard(me, top);
          seaKeeps(state, p);
          clearOnLeavingActive(p);
        }
        addLog(state, `${choice.source}: removed ${healed / 10} damage counters and discarded ${name(top)}; it's ${name(p.card)} again.`, me.id);
      }
      return null;
    }
    case 'attachFromDiscard': {
      if (!picked) return view.kind === 'pickFromDiscard' && view.options.length && !choice.optional ? retry(choice, 'Choose a basic Energy card from your discard pile') : null;
      // Meddling: from the opponent's discard pile, each to one of their Pokémon clicked next, then the next card.
      if (choice.oppSide) {
        opp.discard = opp.discard.filter((c) => c !== picked);
        const more = choice.count > 1 && discardEnergyFor(state, opp, choice).length > 0;
        return again({ player: me.id, source: choice.source, kind: 'attachCard', card: picked, toOpp: true, ...(more && { next: { ...choice, count: choice.count - 1 } }), ...(choice.afterAttack && { afterAttack: true }) });
      }
      me.discard = me.discard.filter((c) => c !== picked);
      if (choice.target === undefined) {
        // Each to a Pokémon clicked next; then the next card, while there are more to attach (Extra Energy Bomb).
        const more = choice.count > 1 && discardEnergyFor(state, me, choice).length > 0;
        return again({ player: me.id, source: choice.source, kind: 'attachCard', card: picked, ...((choice.notEx || choice.notGXorEX || choice.onlyName || choice.benchOnly || choice.onlyPokemonEX) && { only: { ...(choice.notEx && { notEx: true }), ...(choice.notGXorEX && { notGXorEX: true }), ...(choice.onlyName && { name: choice.onlyName }), ...(choice.benchOnly && { bench: true }), ...(choice.onlyPokemonEX && { pokemonEX: true }) } }), ...(choice.countersAfter && { counters: choice.countersAfter }), ...(more && { next: { ...choice, count: choice.count - 1 } }), ...(choice.afterAttack && { afterAttack: true }) });
      }
      const p = atTarget(me, choice.target);
      if (!p) return null;
      p.energy.push(picked);
      addLog(state, `${choice.source}: attached ${name(picked)} from the discard pile to ${name(p.card)}.`, me.id);
      const pickedDef = lookupCard(state.cards, picked.defId);
      const type = pickedDef.kind === 'energy' ? pickedDef.energyType : undefined;
      const next = choice.distinctTypes && type ? { ...choice, typesTaken: [...(choice.typesTaken ?? []), type] } : choice;
      if (choice.count > 1 && discardEnergyFor(state, me, next).length) return again({ ...next, count: choice.count - 1 });
      return null;
    }
    case 'discardToBench': {
      // Archie's Ace in the Hole: then cards drawn, whatever was put down.
      const drawAfter = () => {
        if (!choice.thenDraw) return;
        const drawn = me.deck.splice(0, choice.thenDraw);
        me.hand.push(...drawn);
        addLog(state, `${choice.source}: drew ${drawn.length} card${drawn.length === 1 ? '' : 's'}.`, me.id);
      };
      if (!picked) return drawAfter(), null;
      const slot = openBenchSlot(me, state.cards, activeStadium(state)?.card);
      if (slot < 0) return retry(choice, 'Your Bench is full');
      me.discard = me.discard.filter((c) => c !== picked);
      me.bench[slot] = { ...newInPlay(picked, state.turn), ...(choice.filter === 'restore' && { asBasic: true }) };
      addLog(state, `${choice.source}: put ${name(picked)} from the discard pile onto the Bench.`, me.id);
      // Dark Union-GX: its Energy cards asked once every Pokémon is down (queued, in the order they went down).
      if (choice.eachEnergy) (state.queuedChoices ??= []).push({ player: me.id, source: choice.source, kind: 'attachFromDiscard', count: choice.eachEnergy, target: slot, anyEnergy: true, ...(choice.afterAttack && { afterAttack: true }) });
      // Eternal Flame-GX: more, while there's room and one to put down.
      if ((choice.count ?? 1) > 1 && openBenchSlot(me, state.cards, activeStadium(state)?.card) >= 0 && me.discard.some((c) => toBenchFits(state.cards, choice, c))) return again({ ...choice, count: choice.count! - 1 });
      drawAfter();
      if (choice.energy && basicEnergyIn(state.cards, me.discard).length) return again({ player: me.id, source: choice.source, kind: 'attachFromDiscard', count: choice.energy, target: slot });
      if (!choice.manipulate) return null;
      let heads = 0;
      for (let i = 0; i < 3; i++) if (flipCoin(state, choice.source, me.id)) heads++;
      if (heads && basicEnergyIn(state.cards, me.discard).length) return again({ player: me.id, source: choice.source, kind: 'attachFromDiscard', count: heads, target: slot });
      return null;
    }
    case 'energyAnyWay': {
      if (!choice.picked) return picked ? again({ ...choice, picked: picked.uid }) : null;
      const { picked: _, ...next } = choice;
      const side = choice.oppSpecial ? opp : me;
      const from = [side.active, ...side.bench].find((p) => p?.energy.some((e) => e.uid === choice.picked));
      const to = answer.target === undefined ? undefined : atTarget(side, answer.target);
      // Its own Pokémon clicked (the view's `back`): put back unmoved, to pick another or be done.
      if (!from || to === from) return again(next);
      if (!to || !anyWayTo(state.cards, choice, to)) return retry(choice, 'Choose another of the Pokémon to move it to');
      const energy = from.energy.find((e) => e.uid === choice.picked)!;
      from.energy = from.energy.filter((e) => e !== energy);
      to.energy.push(energy);
      addLog(state, `${choice.source}: moved ${name(energy)} from ${name(from.card)} to ${name(to.card)}.`, me.id);
      return again(next);
    }
    case 'moveAttached': {
      const to = atTarget(me, choice.target);
      // Bust In: once the moving is done, with any moved, the Pokémon it went to is switched in.
      const done = (moved: boolean) => {
        if (choice.switchAfter && moved && typeof choice.target === 'number') swapActive(state, me, choice.target);
        return null;
      };
      if (!picked || !to) return done(!!choice.moved);
      const from = [me.active, ...me.bench].find((p) => p?.energy.includes(picked))!;
      from.energy = from.energy.filter((e) => e !== picked);
      to.energy.push(picked);
      addLog(state, `${choice.source}: moved ${name(picked)} from ${name(from.card)} to ${name(to.card)}.`, me.id);
      return otherBasicEnergy(state, me, to, choice.type, choice.anyEnergy).length ? again({ ...choice, ...(choice.switchAfter && { moved: true }) }) : done(true);
    }
    case 'oracle': {
      if (!picked) return view.kind === 'pickFromDeck' && view.options.length ? retry(choice, 'Choose a card from your deck') : null;
      const chosen = [...choice.picked, picked.uid];
      if (chosen.length < 2 && me.deck.length > chosen.length) return again({ ...choice, picked: chosen });
      const top = chosen.map((uid) => me.deck.find((c) => c.uid === uid)!);
      [me.deck, state.rngState] = shuffle(me.deck.filter((c) => !top.includes(c)), state.rngState);
      me.deck.unshift(...top);
      addLog(state, `${choice.source}: put ${top.length} chosen cards on top of the shuffled deck.`, me.id);
      if (top.length > 1) return again({ player: me.id, source: choice.source, kind: 'arrangeTop', count: top.length });
      return null;
    }
    case 'bottomPick': {
      // A Fossil Item: the Restored Pokémon found (if the player reveals it) onto the Bench; the deck shuffled either way.
      if (choice.restored) {
        const slot = openBenchSlot(me, state.cards, activeStadium(state)?.card);
        if (picked && slot >= 0) {
          me.deck = me.deck.filter((c) => c !== picked);
          me.bench[slot] = newInPlay(picked, state.turn);
          addLog(state, `${choice.source}: put ${name(picked)} onto the Bench.`, me.id);
        } else addLog(state, `${choice.source}: found no ${choice.restored} to put onto the Bench.`, me.id);
        [me.deck, state.rngState] = shuffle(me.deck, state.rngState);
        return null;
      }
      if (!picked) {
        if (view.kind === 'pickFromDeck' && view.options.length) return retry(choice, 'Choose one of the cards');
        if (choice.pokemon) [me.deck, state.rngState] = shuffle(me.deck, state.rngState);
        return null;
      }
      me.deck = me.deck.filter((c) => c !== picked);
      me.hand.push(picked);
      if (choice.pokemon) {
        [me.deck, state.rngState] = shuffle(me.deck, state.rngState);
        addLog(state, `${choice.source}: put ${name(picked)} into the hand and shuffled the deck.`, me.id);
        return null;
      }
      addLog(state, `${choice.source}: put a card from the bottom of the deck into the hand.`, me.id);
      if (choice.take > 1 && me.deck.some((c) => choice.looked.includes(c.uid))) return again({ ...choice, take: choice.take - 1 });
      return null;
    }
    case 'evolveFromHand': {
      const p = atTarget(me, choice.target);
      if (!picked || !p) return view.kind === 'pickFromHand' && view.options.length ? retry(choice, 'Choose a card from your hand') : null;
      me.hand = me.hand.filter((c) => c !== picked);
      evolveWith(state, me, p, picked, 'from the hand');
      return null;
    }
    case 'mysteryZone': {
      if (!picked) return view.kind === 'pickFromHand' && view.options.length ? retry(choice, 'Choose an Evolution card from your hand') : null;
      me.hand = me.hand.filter((c) => c !== picked);
      me.deck.push(picked);
      addLog(state, `${choice.source}: put ${name(picked)} from the hand into the deck.`, me.id);
      if (me.deck.some((c) => isBasicEnergy(lookupCard(state.cards, c.defId)))) return again({ player: me.id, source: choice.source, kind: 'pickFromDeck', filter: 'basicEnergy', reveal: true });
      [me.deck, state.rngState] = shuffle(me.deck, state.rngState);
      return null;
    }
    case 'placeCounters': {
      const p = answer.target === 'active' && choice.active ? opp.active : typeof answer.target === 'number' ? opp.bench[answer.target] : null;
      if (choice.optional && answer.target === undefined) return null;
      if (!p || choice.skip?.includes(p.card.uid) || ((choice.attackBy || choice.abilityBy) && benchCountersGuarded(opp, [opp, me], state.cards, p)) || (choice.attackBy && opp.bench.includes(p) && stadiumIs(state, 'Sky Pillar'))) return view.kind === 'oppPokemon' && view.options.length ? retry(choice, `Choose one of your opponent's ${choice.active ? '' : 'Benched '}Pokémon`) : null;
      if (choice.together) {
        p.damage += 10 * choice.count;
        addLog(state, `${choice.source}: put ${choice.count} damage counters on ${name(p.card)}.`, opp.id);
        return null;
      }
      p.damage += 10;
      addLog(state, `${choice.source}: put a damage counter on ${name(p.card)}.`, opp.id);
      if (choice.count > 1) return again({ ...choice, count: choice.count - 1, ...(choice.distinct && { skip: [...(choice.skip ?? []), p.card.uid] }) });
      return null;
    }
    case 'energyGrounding': {
      const from = atTarget(me, choice.target);
      if (choice.expAll) {
        // EXP. ALL: the Energy card, then (with more than one) which Pokémon with EXP. ALL; that EXP. ALL is discarded.
        const card = choice.cardUid ? from?.energy.find((e) => e.uid === choice.cardUid) : picked;
        if (!card || !from) return null;
        const holders = [me.active, ...me.bench].filter((q): q is InPlayPokemon => !!q && choice.expAll!.includes(q.card.uid));
        if (!choice.cardUid && holders.length > 1) return again({ ...choice, cardUid: card.uid });
        const to = choice.cardUid ? (answer.target === undefined ? null : atTarget(me, answer.target)) : holders[0];
        if (!to || !holders.includes(to)) return retry(choice, 'Choose one of your Pokémon with EXP. ALL attached');
        from.energy = from.energy.filter((e) => e !== card);
        to.energy.push(card);
        // Golden Wing: up to 2 Energy cards, no Tool discarded.
        if (choice.goldenWing) {
          addLog(state, `${choice.source}: moved ${name(card)} to ${name(to.card)}.`, me.id);
          const more = choice.goldenWing > 1 && from.energy.some((e) => groundable(state.cards, choice, e));
          return more ? again({ ...choice, cardUid: undefined, goldenWing: choice.goldenWing - 1, ...(choice.baton && { expAll: [to.card.uid] }) }) : null;
        }
        discardTool(state, me, to, 'EXP. ALL');
        addLog(state, `${choice.source}: attached ${name(card)} to ${name(to.card)}, and discarded EXP. ALL.`, me.id);
        return null;
      }
      const to = [me.active, ...me.bench].find((q) => q?.card.uid === choice.to);
      if (!picked || !from || !to) return null;
      from.energy = from.energy.filter((e) => e !== picked);
      to.energy.push(picked);
      me.groundingTurn = state.turn;
      addLog(state, `${choice.source}: attached ${name(picked)} to ${name(to.card)}.`, me.id);
      return null;
    }
    case 'shiftEnergy': {
      const from = atTarget(me, choice.from);
      const to = atTarget(me, choice.to);
      if (!picked || !from || !to) return null;
      from.energy = from.energy.filter((e) => e !== picked);
      to.energy.push(picked);
      addLog(state, `${choice.source}: moved ${name(picked)} from ${name(from.card)} to ${name(to.card)}.`, me.id);
      return shiftable(state, from, choice.type, choice.any).length ? again(choice) : null;
    }
    case 'castform': {
      const p = atTarget(me, choice.target);
      if (picked && p) {
        // The new card takes the old one's place: everything attached, damage, Special Conditions and effects stay.
        const old = p.card;
        me.deck = me.deck.filter((c) => c !== picked);
        p.card = picked;
        // Swoop! Teleporter: the old card is discarded, and the new Pokémon can use its Poké-Power this turn (agreed).
        if (choice.discardOld) {
          toDiscard(me, old);
          delete p.powerUsedTurn;
        } else {
          me.deck.push(old);
          if (choice.fresh) delete p.powerUsedTurn;
          else if (!choice.formChange) me.weatherTurn = state.turn;
        }
        addLog(state, `${choice.source}: switched ${name(old)} with ${name(picked)}.`, me.id);
      }
      [me.deck, state.rngState] = shuffle(me.deck, state.rngState);
      return null;
    }
    case 'vineTease': {
      // The Prize card picked and the top card of the deck change places, unseen.
      const i = picked ? me.prizes.indexOf(picked) : -1;
      const top = me.deck[0];
      if (i < 0 || !top) return null;
      me.prizes[i] = top;
      me.deck[0] = picked!;
      addLog(state, `${choice.source}: switched a Prize card with the top card of the deck.`, me.id);
      return null;
    }
    case 'removeCondition': {
      const p = atTarget(me, choice.target);
      const label = p && answer.count !== undefined ? conditionsOf(p)[answer.count] : undefined;
      if (!p || !label) return retry(choice, 'Choose a Special Condition');
      if (label === 'Poisoned') p.poison = 0;
      else if (label === 'Burned') p.burned = false;
      else {
        p.condition = null;
        delete p.paralyzedTurn;
      }
      addLog(state, `${choice.source}: ${name(p.card)} is no longer ${label}.`, me.id);
      if (choice.shift && opp.active) afflictBetweenTurns(state, opp.id, opp.active, CONDITION_OF[label]!);
      return null;
    }
    case 'energyLink': {
      if (answer.target === undefined) return null;
      if (!energyLinked(state, me).includes(answer.target) || answer.target === choice.from) return retry(choice, 'Choose one of your highlighted Pokémon');
      return again({ player: me.id, source: choice.source, kind: 'shiftEnergy', from: choice.from, to: answer.target, any: true });
    }
    case 'marley': {
      if (!picked) return offered ? retry(choice, 'Choose one of the cards') : nothing('none of the cards is there to choose');
      const owner = opp;
      if (choice.fromDeck) {
        const other = owner.deck.filter((c) => c !== picked && choice.uids.includes(c.uid));
        owner.deck = [...owner.deck.filter((c) => c !== picked && !other.includes(c)), ...other];
      } else owner.discard = owner.discard.filter((c) => c !== picked);
      owner.hand.push(picked);
      addLog(state, `${choice.source}: ${name(picked)} went into the hand.`, owner.id);
      return null;
    }
    case 'rammingStrike': {
      const attacker = me.active;
      const restart = !!attacker && inPlayDef(state.cards, attacker).hp - attacker.damage > 20;
      if (answer.count === 1 && restart && attacker) {
        attacker.damage += 20;
        addLog(state, `${choice.source}: started again; 2 damage counters on ${name(attacker.card)}.`, me.id);
        let heads = 0;
        while (heads < 60 && flipCoin(state, choice.source, me.id)) heads++;
        return again({ ...choice, heads });
      }
      if (answer.count !== 0) return retry(choice, 'Keep the damage, or start again');
      if (choice.heads) damageChosenActive(state, 30 * choice.heads);
      else addLog(state, `${choice.source} did nothing.`, me.id);
      return null;
    }
    case 'lostCyclone': {
      const slot = typeof answer.target === 'number' && me.bench[answer.target] && !choice.kept.includes(answer.target) ? answer.target : undefined;
      // (None left to choose: every Benched Pokémon is kept.)
      if (slot === undefined && offered) return retry(choice, 'Choose one of your Benched Pokémon to keep');
      const kept = slot === undefined ? choice.kept : [...choice.kept, slot];
      if (slot !== undefined && kept.length < 3) return again({ ...choice, kept });
      for (const [i, p] of me.bench.entries()) {
        if (!p || kept.includes(i)) continue;
        (me.lostZone ??= []).push(...cardsOf(p));
        me.bench[i] = null;
        addLog(state, `${choice.source}: ${name(p.card)} and all cards attached to it went to the Lost Zone.`, me.id);
      }
      const next = choice.then ? state.players[choice.then] : undefined;
      return next ? again({ player: next.id, source: choice.source, kind: 'lostCyclone', kept: [] }) : null;
    }
    case 'antiqueMagic': {
      if (!choice.side) {
        if (answer.count !== 0 && answer.count !== 1) return retry(choice, "Your opponent's or your own");
        return again({ ...choice, side: answer.count === 0 ? 'opp' : 'own' });
      }
      const side = choice.side === 'own' ? me : opp;
      const p = answer.target === undefined ? null : atTarget(side, answer.target);
      if (!p) return retry(choice, 'Choose one of the Pokémon');
      p.damage += 10;
      addLog(state, `${choice.source}: a damage counter on ${name(p.card)}.`, side.id);
      return choice.count > 1 ? again({ player: me.id, source: choice.source, kind: 'antiqueMagic', count: choice.count - 1, ...(choice.afterAttack && { afterAttack: true }) }) : null;
    }
    case 'legendPick': {
      const legend = answer.count === undefined ? undefined : choice.names[answer.count];
      if (!legend) return retry(choice, 'Choose a Pokémon LEGEND');
      takeLegend(state, me, legend, choice.source, choice.looked);
      return null;
    }
    case 'researchRecord': {
      const left = me.deck.filter((c) => choice.looked.includes(c.uid) && !choice.top.includes(c.uid) && !choice.bottom.includes(c.uid));
      if (!picked && choice.bottoming) return retry(choice, 'Choose a card');
      const next = !picked ? { ...choice, bottoming: true } : choice.bottoming ? { ...choice, bottom: [...choice.bottom, picked.uid] } : { ...choice, top: [...choice.top, picked.uid] };
      const rest = left.filter((c) => c !== picked);
      // Done when nothing is left to place, or one card is left for the bottom.
      if (rest.length > (next.bottoming ? 1 : 0)) return again(next);
      const bottom = [...next.bottom, ...rest.map((c) => c.uid)];
      const at = (uids: string[]) => uids.map((u) => me.deck.find((c) => c.uid === u)!);
      me.deck = [...at(next.top), ...me.deck.filter((c) => !choice.looked.includes(c.uid)), ...at(bottom)];
      addLog(state, `${choice.source}: put ${next.top.length} card${next.top.length === 1 ? '' : 's'} back on top and ${bottom.length} on the bottom of the deck.`, me.id);
      return null;
    }
    case 'moveCounters': {
      const side = choice.fromSide === 'opp' ? opp : me;
      if (choice.from === undefined) {
        if (answer.target === undefined) return !choice.toActive ? null : offered ? retry(choice, 'Choose one of your Pokémon with damage counters') : nothing('no Pokémon with damage counters to move');
        if (!atTarget(side, answer.target)?.damage || (choice.fromBench && answer.target === 'active')) return retry(choice, 'Choose one of the Pokémon with damage counters');
        return again({ ...choice, from: answer.target });
      }
      const from = atTarget(side, choice.from);
      const to = answer.target === undefined || (side === opp && answer.target === choice.from) || (choice.toActive && answer.target !== 'active') ? null : atTarget(opp, answer.target);
      if (!to) return retry(choice, "Choose another of your opponent's Pokémon");
      if (from?.damage) {
        from.damage -= 10;
        countersMoved(state, from, 10);
        to.damage += 10;
        addLog(state, `${choice.source}: moved a damage counter from ${name(from.card)} to ${name(to.card)}.`, me.id);
      }
      const count = choice.count === undefined ? undefined : choice.count - 1;
      const more = count !== 0 && [choice.fromBench ? null : side.active, ...side.bench].some((q) => q && q.damage > 0);
      const { from: _from, ...rest } = choice;
      return more ? again({ ...rest, ...(count !== undefined && { count }) }) : null;
    }
    case 'returnEnergy': {
      const p = answer.target === undefined ? null : atTarget(me, answer.target);
      if (!p?.energy.some((e) => !e.provides)) return view.kind === 'ownPokemon' && view.options.length ? retry(choice, 'Choose one of your Pokémon with Energy cards') : null;
      const back = p.energy.filter((e) => !e.provides);
      p.energy = p.energy.filter((e) => e.provides);
      me.hand.push(...back.map(({ converted: _c, windless: _w, ...c }) => c));
      addLog(state, `${choice.source}: ${back.length} Energy card${back.length === 1 ? '' : 's'} back into the hand.`, me.id);
      return null;
    }
    case 'darknessRestore': {
      const card = opp.discard.find((c) => c.uid === answer.cardUid && isBasicPokemon(lookupCard(state.cards, c.defId)));
      if (!card) return view.kind === 'pickFromDiscard' && view.options.length && !choice.optional ? retry(choice, 'Choose a Basic Pokémon') : null;
      const slot = openBenchSlot(opp, state.cards, activeStadium(state)?.card);
      if (slot < 0) return null;
      opp.discard = opp.discard.filter((c) => c !== card);
      opp.bench[slot] = newInPlay(card, state.turn);
      addLog(state, `${choice.source}: ${name(card)} was put onto the Bench.`, opp.id);
      return null;
    }
    case 'waterRescue': {
      if (answer.count !== 0 && answer.count !== 1) return retry(choice, 'Yes or no');
      if (answer.count === 1) return null;
      const cards = me.discard.filter((c) => choice.uids.includes(c.uid));
      me.discard = me.discard.filter((c) => !cards.includes(c));
      me.hand.push(...cards);
      addLog(state, `${choice.source}: ${cards.length} card${cards.length === 1 ? '' : 's'} went into the hand.`, me.id);
      return null;
    }
    case 'looker': {
      if (answer.count !== 0 && answer.count !== 1) return retry(choice, 'Choose a player');
      const side = answer.count === 0 ? me : opp;
      [side.deck, state.rngState] = shuffle([...side.deck, ...side.hand], state.rngState);
      addLog(state, `${choice.source}: shuffled ${side.hand.length} card${side.hand.length === 1 ? '' : 's'} from the hand into the deck.`, side.id);
      side.hand = [];
      return side.deck.length ? again({ player: side.id, source: choice.source, kind: 'drawCount', max: 5 }) : null;
    }
    case 'timeWalk': {
      if (choice.taken) {
        if (!picked) return retry(choice, 'Choose a card from your hand');
        me.hand = me.hand.filter((c) => c !== picked);
        me.prizes.push(picked);
        addLog(state, `${choice.source}: put a card from the hand as a face-down Prize card.`, me.id);
        return null;
      }
      if (!picked) return null;
      me.prizes = me.prizes.filter((c) => c !== picked);
      me.hand.push(picked);
      addLog(state, `${choice.source}: took ${name(picked)} from the Prize cards.`, me.id);
      return again({ ...choice, taken: true });
    }
    case 'chooseCondition': {
      const condition = answer.count === undefined ? undefined : choice.options[answer.count];
      if (!condition) return retry(choice, 'Choose a Special Condition');
      if (opp.active) afflictBetweenTurns(state, opp.id, opp.active, condition);
      return null;
    }
    case 'nod': {
      // Asked of the opponent of the Unown N's player (me): take a Prize card, and so does that player; or that player draws.
      const unown = opp;
      if (answer.count === 0) {
        const mine = me.prizes.pop();
        if (mine) me.hand.push(mine);
        const theirs = unown.prizes.pop();
        if (theirs) unown.hand.push(theirs);
        addLog(state, `${choice.source}: both players took a Prize card.`, me.id);
      } else {
        const drawn = unown.deck.splice(0, 1);
        unown.hand.push(...drawn);
        addLog(state, `${choice.source}: your opponent drew a card.`, me.id);
      }
      return null;
    }
    case 'oppBenchPick': {
      // Slice Off: a Special Energy card from the Pokémon clicked (its player's pick when they differ: removeEach).
      if (choice.purpose === 'specialEnergy') {
        if (answer.target === undefined) return null;
        if (!specialEnergyTargets(state, opp).includes(answer.target)) return retry(choice, "Choose one of your opponent's Pokémon with a Special Energy card attached");
        return again({ player: me.id, source: choice.source, kind: 'removeEach', targets: [answer.target], onlySpecial: true });
      }
      if (choice.purpose === 'shuffle') {
        // Giant Fan: the Pokémon and every card attached to it into its owner's deck, shuffled (a Pokémon attached as Energy a card again).
        const p = answer.target === undefined ? null : atTarget(opp, answer.target);
        if (!p) return retry(choice, "Choose one of your opponent's Pokémon");
        opp.deck.push(...cardsOf(p));
        if (answer.target === 'active') opp.active = null;
        else opp.bench[answer.target as number] = null;
        [opp.deck, state.rngState] = shuffle(opp.deck, state.rngState);
        addLog(state, `${choice.source}: ${name(p.card)} and all cards attached to it were shuffled into the deck.`, opp.id);
        return null;
      }
      const slot = typeof answer.target === 'number' && view.kind === 'oppPokemon' && view.options.includes(answer.target) ? answer.target : undefined;
      const p = slot === undefined ? null : opp.bench[slot];
      if (!p || slot === undefined) {
        if (answer.target === undefined && (choice.purpose === 'devolve' || choice.optional)) return null;
        return offered ? retry(choice, "Choose one of your opponent's highlighted Pokémon") : nothing(choice.purpose === 'gust' || choice.purpose === 'promote' ? 'no Benched Pokémon to switch in' : 'no Benched Evolved Pokémon');
      }
      // Hypnotic Pendulum: the Pokémon picked becomes the opponent's new Active Pokémon (their Active Spot is empty).
      if (choice.purpose === 'promote') {
        opp.bench[slot] = null;
        opp.active = p;
        addLog(state, `${choice.source}: ${name(p.card)} is the new Active Pokémon.`, opp.id);
        return null;
      }
      if (choice.purpose === 'gust') {
        const locked = activeLocked(state, opp.id);
        if (locked) return addLog(state, locked, me.id), null;
        swapActive(state, opp, slot);
        return null;
      }
      // Devo Flash: its top card goes back into its player's hand.
      const top = removeTopEvolution(state, opp, p);
      opp.hand.push(top);
      clearOnLeavingActive(p);
      addLog(state, `${choice.source}: ${name(top)} went back into the hand; it's ${name(p.card)} again.`, opp.id);
      return null;
    }
    case 'gladion': {
      const down = me.prizes.filter((c) => !me.faceUpPrizes?.includes(c.uid));
      if (choice.ultraBeast && picked && !isUltraBeast(lookupCard(state.cards, picked.defId))) return retry(choice, 'Choose an Ultra Beast card');
      if (!picked && down.length && !choice.ultraBeast) return retry(choice, 'Choose one of your face-down Prize cards');
      if (picked) {
        me.prizes = me.prizes.filter((c) => c !== picked);
        me.hand.push(picked);
        addLog(state, `${choice.source}: put a Prize card into the hand.`, me.id);
      }
      // The Gladion card, discarded once played, goes into the Prize cards, all of them shuffled and face down.
      const gladion = choice.ultraBeast && !picked ? undefined : me.discard.find((c) => c.uid === choice.cardUid);
      if (gladion) {
        me.discard = me.discard.filter((c) => c !== gladion);
        me.prizes.push(gladion);
      }
      [me.prizes, state.rngState] = shuffle(me.prizes, state.rngState);
      delete me.faceUpPrizes;
      addLog(state, `${choice.source}: shuffled ${gladion ? `${name(gladion)} into the Prize cards` : 'the Prize cards'}.`, me.id);
      return null;
    }
    case 'wishUponAStar': {
      if (answer.count !== 0 && answer.count !== 1) return retry(choice, 'Yes or no');
      const card = me.hand.find((c) => c.uid === choice.cardUid);
      const slot = openBenchSlot(me, state.cards, activeStadium(state)?.card);
      if (answer.count === 1 || !card || slot < 0) return null;
      me.hand = me.hand.filter((c) => c !== card);
      me.bench[slot] = newInPlay(card, state.turn);
      addLog(state, `${choice.source}: put ${name(card)} onto the Bench.`, me.id);
      const prize = me.prizes.pop();
      if (prize) {
        me.faceUpPrizes = me.faceUpPrizes?.filter((uid) => uid !== prize.uid);
        me.hand.push(prize);
        me.prizesTaken = { turn: state.turn, count: (me.prizesTaken?.turn === state.turn ? me.prizesTaken.count : 0) + 1 };
        addLog(state, `${choice.source}: took 1 more Prize card.`, me.id);
      }
      return null;
    }
    case 'sandyFear': {
      const discarded = choice.discarded ?? 0;
      if (picked) {
        opp.deck = opp.deck.filter((c) => c !== picked);
        toDiscard(opp, picked);
        addLog(state, `${choice.source}: discarded ${name(picked)} from your deck.`, opp.id);
        const fits = (c: CardInstance) => (choice.items ? isItemCard(state.cards, c) : isPokemonCard(lookupCard(state.cards, c.defId)));
        if (opp.deck.some((c) => choice.looked.includes(c.uid) && fits(c))) return again({ ...choice, discarded: discarded + 1 });
      }
      const n = discarded + (picked ? 1 : 0);
      [opp.deck, state.rngState] = shuffle(opp.deck, state.rngState);
      addLog(state, `${choice.source}: your deck was shuffled.`, opp.id);
      // Adventurous Appetite: no damage.
      if (n && !choice.items) damageChosenActive(state, 60 * n);
      return null;
    }
    case 'ingoEmmet': {
      if (answer.count !== 0 && answer.count !== 1) return retry(choice, 'Choose the top or the bottom of your deck');
      const hand = me.hand.splice(0);
      toDiscard(me, ...hand);
      const drawn = answer.count === 1 ? me.deck.splice(Math.max(0, me.deck.length - 5)).reverse() : me.deck.splice(0, 5);
      me.hand.push(...drawn);
      addLog(state, `${choice.source}: discarded ${hand.length} card${hand.length === 1 ? '' : 's'} from the hand and drew ${drawn.length} from the ${answer.count === 1 ? 'bottom' : 'top'} of the deck.`, me.id);
      return null;
    }
    case 'hiker': {
      const owner = choice.own ? me : opp;
      if (!picked) return offered ? retry(choice, 'Choose one of the cards') : null;
      owner.deck = owner.deck.filter((c) => c !== picked);
      [owner.deck, state.rngState] = shuffle(owner.deck, state.rngState);
      owner.deck.unshift(picked);
      addLog(state, `${choice.source}: shuffled the other cards back and put one on top of the deck.`, owner.id);
      return null;
    }
    case 'redCard': {
      if (answer.count !== 0 && answer.count !== 1) return retry(choice, 'Choose one of the two');
      if (answer.count === 1) return addLog(state, `${choice.source}: your opponent keeps their hand.`, me.id), null;
      const n = opp.hand.length;
      [opp.deck, state.rngState] = shuffle([...opp.deck, ...opp.hand], state.rngState);
      opp.hand = opp.deck.splice(0, n);
      addLog(state, `${choice.source}: shuffled ${n} card${n === 1 ? '' : 's'} from the hand into the deck and drew ${opp.hand.length}.`, opp.id);
      return null;
    }
    case 'pealTarget': {
      if (answer.target === undefined || !atTarget(me, answer.target)) return null;
      const looked = me.deck.slice(0, 5).map((c) => c.uid);
      return again({ player: me.id, source: choice.source, kind: 'pickFromTop', looked, take: looked.length, basicEnergy: true, anyEnergy: true, attachTo: answer.target });
    }
    case 'cursedEyes': {
      const p = answer.target === undefined ? null : atTarget(opp, answer.target);
      if (choice.from === undefined) {
        if (answer.target === undefined) return null;
        if (!p || !p.damage) return retry(choice, "Choose one of your opponent's Pokémon with damage counters");
        return again({ ...choice, from: answer.target });
      }
      const from = atTarget(opp, choice.from);
      if (!p || !from || p === from) return retry(choice, "Choose another of your opponent's Pokémon");
      // Agreed: up to 3, as many as it has.
      const moved = Math.min(30, from.damage);
      from.damage -= moved;
      countersMoved(state, from, moved);
      p.damage += moved;
      addLog(state, `${choice.source}: moved ${moved / 10} damage counter${moved === 10 ? '' : 's'} from ${name(from.card)} to ${name(p.card)}.`, opp.id);
      return null;
    }
    case 'skillHack': {
      const card = opp.hand.find((c) => c.uid === (choice.cardUid ?? answer.cardUid));
      // Hypnotic Reign: the player may pick none.
      if (!card && choice.discardIt && !choice.cardUid && answer.cardUid === undefined) return null;
      if (!card || !skillHackFits(state.cards, card, choice.nonGX)) return offered ? retry(choice, "Choose a Basic Pokémon or Evolution card in your opponent's hand") : nothing('no Basic Pokémon or Evolution card in the opponent\'s hand to copy');
      const attacks = hackable((lookupCard(state.cards, card.defId) as PokemonCardDef).attacks, !!choice.nonGX);
      if (!choice.cardUid && attacks.length > 1) return again({ ...choice, cardUid: card.uid });
      const attack = attacks[choice.cardUid ? (answer.count ?? -1) : 0];
      if (!attack) return retry(choice, 'Choose an attack');
      // Hypnotic Reign: the Pokémon is discarded from the hand first.
      if (choice.discardIt) {
        opp.hand = opp.hand.filter((c) => c !== card);
        toDiscard(opp, card);
        addLog(state, `${choice.source}: discarded ${name(card)} from the hand.`, opp.id);
      }
      addLog(state, `${choice.source} ${choice.discardIt ? 'uses' : 'copies'} ${name(card)}'s ${attack.name}.`, me.id);
      performCopiedAttack(state, attack, card.defId);
      if (state.pendingChoice) (state.pendingChoice as PendingChoice).afterAttack = true;
      return null;
    }
    case 'ownCounters': {
      const p = answer.target === undefined ? null : atTarget(me, answer.target);
      if (!p) return targetsOf(me).length ? retry(choice, 'Choose one of your Pokémon') : null;
      p.damage += 10 * choice.count;
      addLog(state, `${choice.source}: put ${choice.count} damage counters on ${name(p.card)}.`, me.id);
      return null;
    }
    case 'handToBench': {
      if (!picked) return view.kind === 'pickFromHand' && view.options.length && !choice.optional ? retry(choice, 'Choose a card from your hand') : null;
      const slot = openBenchSlot(me, state.cards, activeStadium(state)?.card);
      if (slot < 0) return null;
      me.hand = me.hand.filter((c) => c !== picked);
      me.bench[slot] = { card: picked, evolvedFrom: [], damage: 0, energy: [], playedTurn: state.turn, ...(!choice.restored && { asBasic: true }) };
      addLog(state, `${choice.source}: put ${name(picked)} onto the Bench${choice.restored ? '' : ' as a Basic Pokémon'}.`, me.id);
      return null;
    }
    case 'blissful': {
      if (answer.target === undefined) return null;
      const p = blissfulTargets(me).includes(answer.target) ? atTarget(me, answer.target) : null;
      if (!p) return retry(choice, 'Choose one of your highlighted Pokémon');
      const energy = p.energy.filter((e) => !e.provides);
      p.energy = p.energy.filter((e) => e.provides);
      toDiscard(me, ...energy);
      p.damage = 0;
      addLog(state, `${choice.source}: discarded ${energy.length} Energy card${energy.length === 1 ? '' : 's'} from ${name(p.card)} and removed all its damage counters.`, me.id);
      return blissfulTargets(me).length ? again(choice) : null;
    }
    case 'deltaSwitch': {
      if (!choice.cardUid) {
        if (!picked) return answer.cardUid === undefined ? null : retry(choice, 'Choose a basic Energy card');
        return again({ ...choice, cardUid: picked.uid });
      }
      const from = [me.active, ...me.bench].find((p) => p?.energy.some((e) => e.uid === choice.cardUid));
      const to = answer.target !== undefined && deltaTargets(me, choice).includes(answer.target) ? atTarget(me, answer.target) : null;
      if (!from || !to) return retry(choice, 'Choose one of your highlighted Pokémon');
      const card = from.energy.find((e) => e.uid === choice.cardUid)!;
      from.energy = from.energy.filter((e) => e !== card);
      to.energy.push(card);
      addLog(state, `${choice.source}: moved ${name(card)} from ${name(from.card)} to ${name(to.card)}.`, me.id);
      return !choice.once && deltaEnergy(state, me, choice).length ? again({ player: me.id, source: choice.source, kind: 'deltaSwitch', exclude: choice.exclude, ...(choice.type && { type: choice.type }), ...(choice.types && { types: choice.types }), ...(choice.anyEnergy && { anyEnergy: true }) }) : null;
    }
    case 'discardFromHand': {
      const drawUntil = () => {
        const drawn = choice.drawUntil ? me.deck.splice(0, Math.max(0, choice.drawUntil - me.hand.length)) : [];
        me.hand.push(...drawn);
        if (choice.drawUntil) addLog(state, `${choice.source}: drew ${drawn.length} card${drawn.length === 1 ? '' : 's'}.`, me.id);
        return null;
      };
      if (!picked) return view.kind === 'pickFromHand' && view.options.length && !choice.upTo ? retry(choice, 'Choose a card from your hand') : drawUntil();
      me.hand = me.hand.filter((c) => c !== picked);
      if (choice.toLostZone) (me.lostZone ??= []).push(picked);
      else toDiscard(me, picked);
      addLog(state, `${choice.source}: ${choice.toLostZone ? 'put' : 'discarded'} ${name(picked)} from the hand${choice.toLostZone ? ' in the Lost Zone' : ''}.`, me.id);
      // Surrender Now (Weezing's Ability, during its player's turn): the opponent discards a card after Jessie & James.
      if (choice.surrenderNow && state.currentPlayer === me.id && powerEffect(picked.defId)?.surrenderNow && !cardAbilityStopped(state, me, opp, picked)) {
        addLog(state, `Surrender Now: your opponent discards a card from their hand.`, me.id);
        (state.queuedChoices ??= []).push({ player: opp.id, source: 'Surrender Now', kind: 'discardFromHand', count: 1 });
      }
      const countered = choice.countersOn === undefined ? null : atTarget(me, choice.countersOn);
      if (countered) {
        countered.damage += 10;
        addLog(state, `${choice.source}: a damage counter on ${name(countered.card)}.`, me.id);
      }
      const healed = choice.healOn === undefined ? null : atTarget(me, choice.healOn);
      if (healed?.damage) {
        healed.damage -= 10;
        addLog(state, `${choice.source}: a damage counter off ${name(healed.card)}.`, me.id);
      }
      if (choice.drawIfEnergy && lookupCard(state.cards, picked.defId).kind === 'energy') {
        const drawn = me.deck.splice(0, choice.drawIfEnergy);
        me.hand.push(...drawn);
        addLog(state, `${choice.source}: drew ${drawn.length} card${drawn.length === 1 ? '' : 's'}.`, me.id);
      }
      // Viridian Forest: then a basic Energy card from the deck, shown.
      if (choice.thenBasicEnergy) return me.deck.length ? again({ player: me.id, source: choice.source, kind: 'pickFromDeck', filter: 'basicEnergy', reveal: true, optional: true }) : null;
      if (choice.thenTypedEnergy) return me.deck.length ? again({ player: me.id, source: choice.source, kind: 'pickFromDeck', filter: 'typedEnergy', type: choice.thenTypedEnergy, count: 2, reveal: true, optional: true }) : null;
      const done = (choice.done ?? 0) + 1;
      if (choice.count > 1 && me.hand.some((c) => !choice.energyOnly || lookupCard(state.cards, c.defId).kind === 'energy')) return again({ ...choice, count: choice.count - 1, done });
      if (choice.drawEach) {
        const drawn = me.deck.splice(0, choice.drawEach * done);
        me.hand.push(...drawn);
        addLog(state, `${choice.source}: drew ${drawn.length} card${drawn.length === 1 ? '' : 's'}.`, me.id);
      }
      return drawUntil();
    }
    case 'supernatural': {
      const card = choice.cardUid ? supernaturalPile(me, opp, choice).find((c) => c.uid === choice.cardUid) : undefined;
      if (!card) {
        if (!picked) return answer.cardUid === undefined ? null : retry(choice, 'Choose a Supporter card');
        // Download: the card is discarded, then its effect used from the discard pile.
        if (choice.ownHand) {
          me.hand = me.hand.filter((c) => c !== picked);
          toDiscard(me, picked);
          supernaturalStep(state, me, opp, { ...choice, ownHand: false, ownDiscard: true, cardUid: picked.uid, choices: {} });
          return null;
        }
        supernaturalStep(state, me, opp, { ...choice, cardUid: picked.uid, choices: {} });
        return null;
      }
      // The answer to the Supporter's open question.
      const resolved = resolveTrainerChoices(trainerSituation(state, me, opp, card), choice.choices ?? {});
      const spec = 'need' in resolved ? resolved.need : undefined;
      if (!spec) {
        supernaturalStep(state, me, opp, choice);
        return null;
      }
      const choices: TrainerChoices = { ...choice.choices };
      const set = (value: unknown) => ((choices as Record<string, unknown>)[spec.field] = value);
      if (spec.kind === 'pokemon') {
        if (answer.target === undefined || !spec.options.includes(answer.target)) return retry(choice, 'Choose one of the highlighted Pokémon');
        set(answer.target);
      } else if (spec.kind === 'stage' || spec.kind === 'pick') {
        const value = typeof answer.count === 'number' ? spec.options[answer.count] : undefined;
        if (value === undefined) return retry(choice, 'Choose one of the options');
        set(value);
      } else {
        // Cards one at a time: done at the most, or when the player stops (with at least the fewest it needs).
        const taken = [...(choice.taken ?? [])];
        if (answer.cardUid !== undefined) {
          if (!spec.options.some((c) => c.uid === answer.cardUid) || taken.includes(answer.cardUid)) return retry(choice, 'Choose one of the cards');
          taken.push(answer.cardUid);
          if (taken.length < spec.max && spec.options.length > taken.length) return again({ ...choice, taken });
        } else if (taken.length < spec.min) return retry(choice, `Choose ${spec.min} card${spec.min === 1 ? '' : 's'}`);
        set(taken);
      }
      supernaturalStep(state, me, opp, { ...choice, choices, taken: undefined });
      return null;
    }
    default:
      return null;
  }
}

/** Misty's Water Command: a Pokémon `energyAnyWay` may move Energy to (any, without `toNames`). */
const anyWayTo = (cards: CardLibrary, choice: { toNames?: string[] }, p: InPlayPokemon) => !choice.toNames || choice.toNames.some((n) => namesMatch(inPlayDef(cards, p).name, n));

/** The player's Pokémon in play with damage counters. */
/** A Trainer card `pickFromTop`'s `trainer` may take: any but one named `except` (Trainers' Mail). */
const topTrainerFits = (cards: CardLibrary, choice: { except?: string }, c: CardInstance) => {
  const d = lookupCard(cards, c.defId);
  return isTrainerCard(d) && d.name !== choice.except;
};

export const damagedTargets = (player: Pick<PlayerState, 'active' | 'bench'>) => targetsOf(player).filter((t) => atTarget(player, t)!.damage >= 10);

/** The Pokémon a `removeDamage` question can heal: with damage counters (or, with `conditions`, a Special Condition), Benched or of a type when it says. */
const healTargets = (state: GameState, player: PlayerState, choice: Extract<PendingChoice, { kind: 'removeDamage' }>) =>
  targetsOf(player).filter((t) => {
    const p = atTarget(player, t)!;
    if (choice.benchOnly && t === 'active') return false;
    if (choice.type && !hasType(inPlayDef(state.cards, p), choice.type)) return false;
    return p.damage >= 10 || (!!choice.conditions && hasSpecialCondition(p));
  });

/** A card that evolves from Eevee (Chain Reaction). */
export const evolvesFromEevee = (cards: CardLibrary, c: CardInstance) => {
  const d = lookupCard(cards, c.defId);
  return isPokemonCard(d) && d.stage === 'stage1' && d.evolvesFrom === 'Eevee';
};

const cardName = (state: { cards: CardLibrary }, c: CardInstance) => lookupCard(state.cards, c.defId).name;

/** A basic Energy card of `type` (Growth, Saffron City Gym). */
const isBasicEnergyOf = (cards: CardLibrary, c: CardInstance, type: EnergyType) => {
  const d = lookupCard(cards, c.defId);
  return isBasicEnergy(d) && d.kind === 'energy' && d.energyType === type;
};

/**
 * An attached `type` Energy card: basic, or Rainbow Energy (Soak Up). Unlike engine.ts's isEnergyCardOf, it reads the card as
 * printed: a converted, windless or Chlorophyll (`colorlessOnly`) card is still its printed type.
 */
const isEnergyCardOfType = (cards: CardLibrary, c: CardInstance, type: EnergyType) => {
  if (c.provides) return false;
  const d = lookupCard(cards, c.defId);
  return d.kind === 'energy' && (!!d.anyType || (d.energyType === type && d.basic !== false));
};

/** Lunar Power: the player's benched Pokémon this deck card evolves from (by name and stage; no other evolution limits). */
function lunarTargets(cards: CardLibrary, player: Pick<PlayerState, 'bench'>, c: CardInstance): number[] {
  const d = lookupCard(cards, c.defId);
  if (!isPokemonCard(d) || d.stage === 'basic') return [];
  return player.bench.flatMap((p, i) => {
    if (!p || p.faceDown || shapeshiftCard(p)) return [];
    const from = lookupCard(cards, p.card.defId);
    return from.kind === 'pokemon' && evolvesFromName(d, from.name) && from.stage === (d.stage === 'stage2' ? 'stage1' : 'basic') ? [i] : [];
  });
}

/** A card Master Ball's pick may take: a Pokémon card, or with `basicNotEx` a Basic Pokémon but a Pokémon-ex or Pokémon-EX (Great Ball). */
const masterFits = (cards: CardLibrary, choice: Extract<PendingChoice, { kind: 'pickFromTop' }>, c: CardInstance) => {
  const d = lookupCard(cards, c.defId);
  return isPokemonCard(d) && (!choice.basicNotEx || (isBasicPokemon(d) && d.kind === 'pokemon' && !d.ex && !d.pokemonEX));
};

/** Evolutionary Spore: the player's Pokémon this deck card can evolve (by name and stage), named one of `names`, not evolved by it yet. */
export function sporeTargets(state: Pick<GameState, 'players' | 'cards' | 'turn'>, choice: Extract<PendingChoice, { kind: 'evolveMany' }>, c: CardInstance): Target[] {
  const d = lookupCard(state.cards, c.defId);
  const player = state.players[choice.player]!;
  if (!isPokemonCard(d) || d.stage === 'basic' || !!choice.levelUp !== (d.stage === 'levelUp') || (choice.into && !choice.into.includes(d.name))) return [];
  return targetsOf(player).filter((t) => {
    if (choice.benchOnly && t === 'active') return false;
    const p = atTarget(player, t)!;
    const from = lookupCard(state.cards, p.card.defId);
    if (choice.levelUp) return !p.faceDown && from.kind === 'pokemon' && from.stage !== 'levelUp' && !p.levelUpFrom && evolvesOnto(d, from) && state.turn > 2 && p.playedTurn !== state.turn;
    if (p.faceDown || shapeshiftCard(p) || choice.done.includes(baseUid(p)) || !choice.names.includes(from.name)) return false;
    // Make a Wish (agreed): the usual limits, not on a Pokémon played or evolved this turn nor on the first turn.
    if (choice.limits && ((choice.limits !== 'power' && state.turn <= 2) || p.playedTurn === state.turn || p.effects?.noEvolve !== undefined)) return false;
    return from.kind === 'pokemon' && evolvesFromName(d, from.name) && from.stage === (d.stage === 'stage2' ? 'stage1' : 'basic');
  });
}

/** The player whose Pokémon an attachCard attaches to: the opponent's with `toOpp` (Meddling), else the player's own. */
const attachSide = (state: Pick<GameState, 'players'>, choice: Extract<PendingChoice, { kind: 'attachCard' }>) =>
  choice.toOpp ? Object.values(state.players).find((p) => p.id !== choice.player)! : state.players[choice.player]!;

/** Where a card found in the deck may be attached (attachCard): any of the player's Pokémon, or those `only` allows. */
const attachTargets = (state: Pick<GameState, 'players' | 'cards'>, choice: Extract<PendingChoice, { kind: 'attachCard' }>) => {
  // Meddling (`toOpp`): the opponent's Pokémon.
  const player = attachSide(state, choice);
  // A Pokémon Tool (Hoard): only onto a Pokémon without one, that the Tool can go on (EXP. ALL: not a Pokémon-ex…); never Team
  // Flare Hyper Gear, which goes only on the opponent's Pokémon-EX as it's played.
  const tool = trainerEffect(choice.card.defId)?.tool ? trainerEffect(choice.card.defId) : undefined;
  if (tool?.hyperGear) return [];
  return targetsOf(player).filter((t) => {
    const p = atTarget(player, t)!;
    const d = inPlayDef(state.cards, p);
    if (tool && (!toolRoom(state.cards, p) || (tool.toolFor && !tool.toolFor(d)))) return false;
    if (choice.notOn?.includes(p.card.uid)) return false;
    return (!choice.only?.type || hasType(d, choice.only.type)) && (!choice.only?.name || (choice.only.name === 'δ' ? isDelta(state.cards, p) : d.name.includes(choice.only.name))) && (!choice.only?.names || choice.only.names.some((n) => namesMatch(d.name, n))) && (!choice.only?.bench || t !== 'active') && (!choice.only?.notEx || !d.ex) && (!choice.only?.plasma || isPlasmaPokemon(state.cards, p)) && (!choice.only?.pokemonEX || !!d.pokemonEX) && (!choice.only?.notGXorEX || !(d.pokemonGX || d.pokemonEX)) && (!choice.only?.gxOrEX || !!(d.pokemonGX || d.pokemonEX));
  });
};

/** [Vanish]: the player's Pokémon with Unown in their names it may return, but the Unown V itself and any Unown [V]. */
const unownTargets = (state: Pick<GameState, 'players' | 'cards'>, choice: Extract<PendingChoice, { kind: 'returnUnown' }>) => {
  const player = state.players[choice.player]!;
  return targetsOf(player).filter((t) => {
    const p = atTarget(player, t)!;
    const name = inPlayDef(state.cards, p).name;
    // (A held Active Pokémon, by Jaw Clamp or Sticky Nectar, can't go: offered, it could never be picked, and the question never end.)
    return p.card.uid !== choice.except && name.includes('Unown') && name !== 'Unown [V]' && !(t === 'active' && activeLocked(state, player.id));
  });
};

/** Where Energy Bomb's (benched Pokémon) or Howl's (any of the player's Pokémon of `toType`) Energy cards may go. */
const distributeTargets = (state: Pick<GameState, 'cards'>, player: Pick<PlayerState, 'active' | 'bench'>, choice: Extract<PendingChoice, { kind: 'distributeEnergy' }>) =>
  choice.any ? targetsOf(player) : choice.toType ? targetsOf(player).filter((t) => hasType(inPlayDef(state.cards, atTarget(player, t)!), choice.toType!)) : player.bench.flatMap((p, i) => (p ? [i] : []));

/** Saffron City Gym: the player's Pokémon with Sabrina in their names that have a basic Energy card attached. */
export const saffronTargets = (cards: CardLibrary, player: Pick<PlayerState, 'active' | 'bench'>) =>
  targetsOf(player).filter((t) => {
    const p = atTarget(player, t)!;
    return lookupCard(cards, p.card.defId).name.includes('Sabrina') && p.energy.some((e) => !e.provides && isBasicEnergy(lookupCard(cards, e.defId)));
  });

/** Trainer cards that are put into play, which Sabrina's Psychic Control can't use (PlusPower, Mysterious Fossil, Stadiums…). */
const PUT_IN_PLAY = ['PlusPower', 'Defender', 'Charity', "Sabrina's ESP", "Brock's Protection", "Koga's Ninja Trick"];

/** Sabrina's Psychic Control: a Trainer card that's played and not put into play. */
export const controllable = (cards: CardLibrary, c: CardInstance) => {
  const d = lookupCard(cards, c.defId);
  const effect = trainerEffect(c.defId);
  return d.kind === 'trainer' && !!effect?.play && !effect.stadium && !PUT_IN_PLAY.includes(d.name);
};

/**
 * Evolutionary Spore: the player's Pokémon at `target` evolves into `card` from the deck (it counts as evolving), and the
 * search goes on for the others while the deck has a card for one of them; then the deck is shuffled.
 */
function evolveBySpore(state: GameState, me: PlayerState, choice: Extract<PendingChoice, { kind: 'evolveMany' }>, target: Target, card: CardInstance): null {
  const p = atTarget(me, target)!;
  const done = [...choice.done, baseUid(p)];
  if (choice.levelUp) {
    // Levelling up isn't evolving: Special Conditions and attack effects stay (agreed).
    addLog(state, `Levelled up ${cardName(state, p.card)} to ${cardName(state, card)} LV.X with a card from the deck.`, me.id);
    p.levelUpFrom = p.card.defId;
    p.evolvedFrom.push(p.card);
    p.card = card;
    p.playedTurn = state.turn;
  } else {
    addLog(state, `Evolved ${cardName(state, p.card)} into ${cardName(state, card)} with a card from the deck.`, me.id);
    p.evolvedFrom.push(p.card);
    p.card = card;
    p.playedTurn = state.turn;
    clearOnLeavingActive(p);
    evolvedHook(state, me.id, p);
  }
  // Make a Wish: then a damage counter on the Pokémon that used it.
  const wisher = choice.counterOn ? [me.active, ...me.bench].find((q) => q?.card.uid === choice.counterOn) : undefined;
  if (wisher) {
    wisher.damage += 10;
    addLog(state, `Put a damage counter on ${cardName(state, wisher.card)}.`, me.id);
  }
  // Super Growth: now a Stage 1 Pokémon, it may go on to a Stage 2 from the deck that evolves from it (the deck shuffled after).
  const evolvedInto = lookupCard(state.cards, card.defId);
  if (choice.thenStage2 && isPokemonCard(evolvedInto) && evolvedInto.stage === 'stage1') {
    const names = [...new Set(me.deck.map((c) => lookupCard(state.cards, c.defId)).filter((d): d is PokemonCardDef => isPokemonCard(d) && d.stage === 'stage2' && evolvesOnto(d, evolvedInto)).map((d) => d.name))];
    if (names.length) {
      state.pendingChoice = { player: me.id, source: choice.source, kind: 'evolveFromDeck', target, names, optional: true, ...(choice.afterAttack && { afterAttack: true }) };
      return null;
    }
  }
  const { card: _, ...rest } = choice;
  const next = { ...rest, done };
  if (!choice.once && me.deck.some((c) => sporeTargets(state, next, c).length)) {
    state.pendingChoice = next;
    return null;
  }
  return finishEvolveMany(state, me, choice, true);
}

/** The end of an `evolveMany` search: the deck is shuffled, then the next player (`then`) may search too (Evolution Song). */
function finishEvolveMany(state: GameState, me: PlayerState, choice: Extract<PendingChoice, { kind: 'evolveMany' }>, evolved = false): null {
  [me.deck, state.rngState] = shuffle(me.deck, state.rngState);
  delete state.pendingChoice;
  const next = choice.then ? state.players[choice.then] : undefined;
  const theirs = next && { player: next.id, source: choice.source, kind: 'evolveMany' as const, names: choice.thenNames ?? [], done: [], once: true, ...(choice.afterAttack && { afterAttack: true }) };
  if (next && theirs && next.deck.some((c) => sporeTargets(state, theirs, c).length)) state.pendingChoice = theirs;
  if (evolved && !state.pendingChoice) offerChainReaction(state, undefined, choice.afterAttack);
  return null;
}

/** Lunar Power: the benched Pokémon in `slot` evolves into `card` from the deck (it counts as evolving; Viridian City Gym applies). */
function evolveBenched(state: GameState, owner: PlayerState, slot: number, card: CardInstance) {
  const p = owner.bench[slot]!;
  addLog(state, `Evolved ${lookupCard(state.cards, p.card.defId).name} into ${lookupCard(state.cards, card.defId).name} with a card from the deck.`, owner.id);
  p.evolvedFrom.push(p.card);
  p.card = card;
  p.playedTurn = state.turn;
  clearOnLeavingActive(p);
  evolvedHook(state, owner.id, p);
}

/**
 * Howl: the top 5 cards of the player's deck are discarded, and the Fire Energy cards among them go to their Fire Pokémon,
 * one at a time (the player picks which); then the turn ends.
 */
function howl(state: GameState, me: PlayerState, source: string) {
  const gone = me.deck.splice(0, 5);
  toDiscard(me, ...gone);
  addLog(state, `${source}: discarded ${gone.map((c) => cardName(state, c)).join(', ') || 'nothing'} from the deck.`, me.id);
  const fire = gone.filter((c) => isBasicEnergyOf(state.cards, c, 'fire'));
  const choice = { player: me.id, source, kind: 'distributeEnergy', cards: fire, toType: 'fire', afterAttack: true } as const;
  if (fire.length && distributeTargets(state, me, { ...choice, cards: [...fire] }).length) {
    me.discard = me.discard.filter((c) => !fire.includes(c));
    state.pendingChoice = { ...choice, cards: fire };
  } else state.endTurnNow = true;
}

/** Celadon City Gym: the Pokémon is no longer Asleep, Confused, Paralyzed or Poisoned (Burned stays). */
export function cureConditions(state: GameState, owner: PlayerState, pokemon: InPlayPokemon) {
  pokemon.condition = null;
  pokemon.poison = 0;
  delete pokemon.paralyzedTurn;
  addLog(state, `${lookupCard(state.cards, pokemon.card.defId).name} is no longer Asleep, Confused, Paralyzed or Poisoned.`, owner.id);
}

/** Apricorn Forest and Power Plant with no basic Energy card picked: an error while the hand has one, otherwise the question is over. */
function noBasicEnergy(state: GameState, me: PlayerState, source: string, what: 'show' | 'discard'): string | null {
  if (me.hand.some((c) => isBasicEnergy(lookupCard(state.cards, c.defId)))) return 'Choose a basic Energy card from your hand';
  addLog(state, `${source}: no basic Energy card in the hand to ${what}.`, me.id);
  delete state.pendingChoice;
  return null;
}

/** Finishes a pending search. Mutates `state`; returns an error instead if the answer is invalid. */
export function resolvePending(state: GameState, me: PlayerState, answer: { cardUid?: string; order?: string[]; target?: Target; count?: number }): string | null {
  const choice = state.pendingChoice!;
  const name = (c: CardInstance) => lookupCard(state.cards, c.defId).name;
  if (isSkyridge(choice)) return resolveSkyridge(state, me, choice, answer);
  if (choice.kind === 'handControl') return resolveHandControl(state, me, choice, answer);
  if (choice.kind === 'discardToHand') {
    if (answer.cardUid === undefined && choice.exact && me.discard.some((c) => c.uid !== choice.excludeUid && !choice.excludeUids?.includes(c.uid) && discardToHandFits(state.cards, c, choice.filter, choice.excludeName, choice.energyType))) return 'Choose one of the cards from your discard pile';
    if (answer.cardUid !== undefined) {
      const card = me.discard.find((c) => c.uid === answer.cardUid && c.uid !== choice.excludeUid && !choice.excludeUids?.includes(c.uid) && discardToHandFits(state.cards, c, choice.filter, choice.excludeName, choice.energyType));
      if (!card) return 'Choose one of the cards from your discard pile';
      me.discard = me.discard.filter((c) => c !== card);
      me.hand.push(card);
      addLog(state, `Put ${name(card)} from the discard pile into the hand.`, me.id);
      if (choice.count > 1 && me.discard.some((c) => !choice.excludeUids?.includes(c.uid) && discardToHandFits(state.cards, c, choice.filter, undefined, choice.energyType))) {
        state.pendingChoice = { ...choice, count: choice.count - 1 };
        return null;
      }
    }
    // Then the other player may do the same (Searchlight, Mysterious Wing).
    const next = choice.then ? state.players[choice.then] : undefined;
    if (next && next.discard.some((c) => discardToHandFits(state.cards, c, choice.filter, undefined, choice.energyType))) {
      const { then: _, excludeUid: _x, ...same } = choice;
      state.pendingChoice = { ...same, player: next.id };
      return null;
    }
  } else if (choice.kind === 'shuffleFromHand') {
    const card = me.hand.find((c) => c.uid === answer.cardUid);
    if (!card && !choice.thenDraw && me.hand.length) return 'Choose a card from your hand';
    // No card in the hand: nothing goes into the deck, and the question is over.
    if (!card && !choice.thenDraw && !choice.moved) {
      addLog(state, `${choice.source}: no cards in the hand to shuffle into the deck.`, me.id);
      delete state.pendingChoice;
      return null;
    }
    const moved = (choice.moved ?? 0) + (card ? 1 : 0);
    if (card) {
      me.hand = me.hand.filter((c) => c !== card);
      me.deck.push(card);
      if (choice.count > 1 && me.hand.length) {
        state.pendingChoice = { ...choice, count: choice.count - 1, moved };
        return null;
      }
    }
    [me.deck, state.rngState] = shuffle(me.deck, state.rngState);
    addLog(state, 'Shuffled cards from the hand into the deck.', me.id);
    // Kind Egg: as many cards drawn as went into the deck.
    if (choice.thenDraw && moved) {
      const drawn = me.deck.splice(0, moved);
      me.hand.push(...drawn);
      addLog(state, `${choice.source}: drew ${drawn.length} card${drawn.length === 1 ? '' : 's'}.`, me.id);
    }
  } else if (choice.kind === 'timeCapsule') {
    const card = answer.cardUid === undefined ? undefined : timeCapsuleCards(state.cards, me.discard).find((c) => c.uid === answer.cardUid);
    if (answer.cardUid !== undefined && !card) return 'Choose a Basic Pokémon, Evolution or basic Energy card from your discard pile';
    if (!card && choice.count < 5) return 'Choose all 5 cards, or none';
    if (card) {
      me.discard = me.discard.filter((c) => c !== card);
      me.deck.push(card);
      addLog(state, `Time Capsule: ${name(card)} goes back into the deck.`, me.id);
      if (choice.count > 1 && timeCapsuleCards(state.cards, me.discard).length) {
        state.pendingChoice = { ...choice, count: choice.count - 1 };
        return null;
      }
    }
    [me.deck, state.rngState] = shuffle(me.deck, state.rngState);
    delete state.pendingChoice;
    // Then the player who played it.
    if (choice.then && timeCapsuleCards(state.cards, state.players[choice.then]!.discard).length) {
      state.pendingChoice = { player: choice.then, source: choice.source, kind: 'timeCapsule', count: 5 };
    }
    return null;
  } else if (choice.kind === 'doubleGust') {
    const opp = state.players[opponentOfChoice(state, choice)]!;
    const slot = typeof answer.target === 'number' ? answer.target : -1;
    if (!opp.bench[slot] && opp.bench.some(Boolean)) return "Choose one of your opponent's benched Pokémon";
    delete state.pendingChoice;
    // No benched Pokémon to switch in: only the other switch.
    if (!opp.bench[slot]) addLog(state, `${choice.source}: no benched Pokémon to switch in.`, opp.id);
    else swapActive(state, opp, slot);
    // First the player's own Active Pokémon (the one they played it on chose), then the opponent's.
    if (choice.oppSlot !== undefined && me.bench[choice.oppSlot]) swapActive(state, me, choice.oppSlot);
    return null;
  } else if (choice.kind === 'mayFlip') {
    if (answer.count !== 0 && answer.count !== 1) return 'Flip a coin, or not';
    delete state.pendingChoice;
    const p = atTarget(me, choice.target);
    if (answer.count === 1 || !p) return null;
    if (choice.power === 'howl') {
      howl(state, me, choice.source);
      return null;
    }
    const heads = flipCoin(state, choice.source, me.id);
    // Softboiled: 8 damage counters on heads, 4 on tails (all of them, if fewer).
    if (choice.power === 'softboiled') {
      const healed = Math.min(heads ? 80 : 40, p.damage);
      p.damage -= healed;
      if (healed) addLog(state, `Softboiled: ${name(p.card)} healed ${healed} damage.`, me.id);
      return null;
    }
    if (!heads) return null;
    // [Vanish]: then which of the player's other Unown goes back to the hand.
    if (choice.power === 'vanish') {
      const next = { player: me.id, source: choice.source, kind: 'returnUnown', except: p.card.uid } as const;
      if (unownTargets(state, next).length) state.pendingChoice = next;
      else addLog(state, `${choice.source}: no other Pokémon with Unown in its name to return.`, me.id);
      return null;
    }
    if (choice.power === 'herbalScent') {
      for (const owner of Object.values(state.players)) {
        for (const g of [owner.active, ...owner.bench]) {
          if (!g || !hasType(inPlayDef(state.cards, g), 'grass') || !g.damage) continue;
          addLog(state, `Herbal Scent: ${name(g.card)} healed ${g.damage} damage.`, owner.id);
          g.damage = 0;
        }
      }
    } else {
      state.pendingChoice = { player: me.id, source: choice.source, kind: 'pickFromDeck', filter: 'energyType', type: 'fire', count: 4, optional: true, attachTo: choice.target };
    }
    return null;
  } else if (choice.kind === 'challenge') {
    if (answer.count !== 0 && answer.count !== 1) return 'Accept or decline the challenge';
    const challenger = state.players[opponentOfChoice(state, choice)]!;
    delete state.pendingChoice;
    if (answer.count === 0) {
      addLog(state, `Declined ${choice.source}`, me.id);
      const drawn = challenger.deck.splice(0, 2);
      challenger.hand.push(...drawn);
      addLog(state, `Drew ${drawn.length} card${drawn.length === 1 ? '' : 's'}.`, challenger.id);
      return null;
    }
    addLog(state, `Accepted ${choice.source}`, me.id);
    challengeSearch(state, challenger, choice.source, me.id);
    return null;
  } else if (choice.kind === 'oppHandTrainer' && choice.count !== undefined) {
    // Dark Moon: up to `count` cards, one at a time; then the opponent draws as many as were shuffled away.
    const opp = state.players[opponentOfChoice(state, choice)]!;
    const card = opp.hand.find((c) => c.uid === answer.cardUid && (!choice.filter || oppHandFits(state.cards, choice, c)));
    if ((answer.cardUid !== undefined || choice.exact) && !card) return "Choose a card from your opponent's hand";
    const taken = (choice.taken ?? 0) + (card ? 1 : 0);
    if (card) {
      opp.hand = opp.hand.filter((c) => c !== card);
      // Cyrus's Initiative: on the bottom of the deck instead.
      if (choice.place === 'bottom') {
        opp.deck.push(card);
        addLog(state, `${choice.source}: put ${name(card)} on the bottom of the deck.`, opp.id);
      } else if (choice.place === 'discard') {
        toDiscard(opp, card);
        addLog(state, `${choice.source}: discarded ${name(card)}.`, opp.id);
      } else if (choice.place === 'lostZone') {
        (opp.lostZone ??= []).push(card);
        addLog(state, `${choice.source}: put ${name(card)} in the Lost Zone.`, opp.id);
      } else {
        [opp.deck, state.rngState] = shuffle([...opp.deck, card], state.rngState);
        addLog(state, `${choice.source}: shuffled ${name(card)} into the deck.`, opp.id);
      }
      if (choice.count > 1 && opp.hand.some((c) => !choice.filter || oppHandFits(state.cards, choice, c))) {
        state.pendingChoice = { ...choice, count: choice.count - 1, taken };
        return null;
      }
    }
    if (taken && !choice.exact && !choice.place) {
      const drawn = opp.deck.splice(0, taken);
      opp.hand.push(...drawn);
      addLog(state, `${choice.source}: drew ${drawn.length} card${drawn.length === 1 ? '' : 's'}.`, opp.id);
    }
  } else if (choice.kind === 'revealEnergy') {
    const energy = me.hand.find((c) => c.uid === answer.cardUid && isBasicEnergy(lookupCard(state.cards, c.defId)));
    if (!energy) return noBasicEnergy(state, me, choice.source, 'show');
    const type = (lookupCard(state.cards, energy.defId) as { energyType: EnergyType }).energyType;
    addLog(state, `${choice.source}: showed ${name(energy)}.`, me.id);
    if (me.deck.some((c) => { const d = lookupCard(state.cards, c.defId); return isBasicPokemon(d) && d.kind === 'pokemon' && hasType(d, type); })) {
      state.pendingChoice = { player: me.id, source: choice.source, kind: 'pickFromDeck', filter: 'basicType', type, toBench: true };
      return null;
    }
    [me.deck, state.rngState] = shuffle(me.deck, state.rngState);
    addLog(state, `${choice.source}: no Basic Pokémon of that type in the deck.`, me.id);
  } else if (choice.kind === 'powerPlant') {
    const energy = me.hand.find((c) => c.uid === answer.cardUid && isBasicEnergy(lookupCard(state.cards, c.defId)));
    if (!energy) return noBasicEnergy(state, me, choice.source, 'discard');
    me.hand = me.hand.filter((c) => c !== energy);
    toDiscard(me, energy);
    addLog(state, `${choice.source}: discarded ${name(energy)}.`, me.id);
    state.pendingChoice = { player: me.id, source: choice.source, kind: 'discardToHand', count: 1, filter: 'basicEnergy', reveal: true };
    return null;
  } else if (choice.kind === 'toolOverflow') {
    // θ Double lost: a Pokémon Tool discarded, the owner's pick, until only toolLimit are left (nothing to ask once there are).
    const p = atTarget(me, choice.target);
    const tools = p ? heldTools(state.cards, p) : [];
    if (!p || tools.length <= toolLimit(state.cards, p)) {
      delete state.pendingChoice;
      return null;
    }
    const picked = tools.find((t) => t.tool.card.uid === answer.cardUid);
    if (!picked) return 'Choose a Pokémon Tool to discard';
    discardTool(state, me, p, picked.tool.card.uid);
    addLog(state, `${choice.source}: discarded ${picked.name} from ${name(p.card)}.`, me.id);
    if (heldTools(state.cards, p).length > toolLimit(state.cards, p)) return null;
  } else if (choice.kind === 'devolveOwn' && choice.benchRepeat) {
    // Digital Reboot: a Benched Evolved Pokémon's highest Stage Evolution card into the hand; again until the player stops.
    if (answer.target === undefined) {
      delete state.pendingChoice;
      return null;
    }
    const p = answer.target === 'active' ? null : atTarget(me, answer.target);
    if (!p || !devolvable(state.cards, p)) return 'Choose one of your Benched Evolved Pokémon';
    const top = removeTopEvolution(state, me, p);
    me.hand.push(top);
    clearOnLeavingActive(p);
    addLog(state, `${choice.source}: put ${name(top)} into the hand; it's ${name(p.card)} again.`, me.id);
    if (me.bench.some((q) => q && devolvable(state.cards, q))) return null;
    delete state.pendingChoice;
    return null;
  } else if (choice.kind === 'devolveOwn') {
    const p = answer.target === undefined ? null : atTarget(me, answer.target);
    if ((!p || !devolvable(state.cards, p)) && targetsOf(me).some((t) => devolvable(state.cards, atTarget(me, t)!))) return 'Choose one of your Evolved Pokémon';
    if (!p || !devolvable(state.cards, p)) {
      addLog(state, `${choice.source}: no Evolved Pokémon in play.`, me.id);
      delete state.pendingChoice;
      return null;
    }
    const top = removeTopEvolution(state, me, p);
    toDiscard(me, top);
    // As if it had evolved: Special Conditions and attack effects end. A Knock Out is handled after.
    clearOnLeavingActive(p);
    addLog(state, `${choice.source}: discarded ${name(top)}; it's ${name(p.card)} again.`, me.id);
  } else if (choice.kind === 'pickFromTop' && choice.shuffleRest) {
    const picked = me.deck.find((c) => c.uid === answer.cardUid && choice.looked.includes(c.uid));
    if (!picked && me.deck.some((c) => choice.looked.includes(c.uid))) return 'Choose one of the cards';
    if (picked) {
      me.deck = me.deck.filter((c) => c !== picked);
      me.hand.push(picked);
      addLog(state, 'Put a card into the hand.', me.id);
      // Underground Expedition: more to take.
      if (choice.take > 1 && me.deck.some((c) => choice.looked.includes(c.uid))) {
        state.pendingChoice = { ...choice, take: choice.take - 1 };
        return null;
      }
    }
    if (choice.toBottom) {
      // Delta Control: the others go on the bottom, in the order they were.
      const rest = me.deck.filter((c) => choice.looked.includes(c.uid));
      me.deck = [...me.deck.filter((c) => !choice.looked.includes(c.uid)), ...rest];
      if (rest.length) addLog(state, `Put ${rest.length} card${rest.length === 1 ? '' : 's'} on the bottom of the deck.`, me.id);
    } else if (!choice.restOnTop) [me.deck, state.rngState] = shuffle(me.deck, state.rngState);
  } else if (choice.kind === 'oppHandTrainer') {
    const opp = state.players[opponentOfChoice(state, choice)]!;
    const trainers = opp.hand.filter((c) => oppHandFits(state.cards, choice, c));
    const card = trainers.find((c) => c.uid === answer.cardUid);
    if (trainers.length && !card) return `Choose ${choice.any ? 'a card' : choice.filter ? 'one of the cards' : 'a Trainer card'} from your opponent's hand`;
    if (card) {
      opp.hand = opp.hand.filter((c) => c !== card);
      // Flutter Trick: discarded instead. Push Aside: to the bottom of the deck.
      if (choice.place === 'discard') toDiscard(opp, card);
      else if (choice.place === 'bottom') opp.deck.push(card);
      // Lighting-GX: on top of the Prize cards, face down.
      else if (choice.place === 'prize') opp.prizes.push(card);
      else [opp.deck, state.rngState] = shuffle([...opp.deck, card], state.rngState);
      addLog(state, choice.place === 'discard' ? `Discarded ${name(card)} from the hand.` : choice.place === 'bottom' ? `Put ${name(card)} at the bottom of the deck.` : choice.place === 'prize' ? `${choice.source}: added ${name(card)} to the Prize cards face down.` : `Shuffled ${name(card)} into the deck.`, opp.id);
    } else addLog(state, `Looked at the opponent's hand: no ${choice.any ? 'cards' : choice.filter === 'pokemon' ? 'Pokémon cards' : choice.filter === 'energy' ? 'Energy cards' : 'Trainer cards'}.`, me.id);
  } else if (choice.kind === 'powerDamage') {
    if (answer.target !== undefined) {
      const opp = state.players[opponentOf(state, me.id)]!;
      const p = atTarget(opp, answer.target);
      if (!p) return "Choose one of your opponent's Pokémon";
      const damage = choice.noWeakness ? choice.amount : applyWeaknessResistance(choice.amount, choice.type, inPlayDef(state.cards, p), p.effects);
      p.damage += damage;
      addLog(state, `${choice.source}: ${name(p.card)} took ${damage} damage.`, opp.id);
    }
  } else if (choice.kind === 'stadiumFromDiscard') {
    // Forecast: from the deck (it may find nothing), then the deck is shuffled.
    const pile = choice.fromDeck ? deckStadiums(state, me) : me.discard.filter((c) => !!trainerEffect(c.defId)?.stadium);
    const card = pile.find((c) => c.uid === answer.cardUid);
    if (!card && pile.length && !choice.fromDeck) return 'Choose a Stadium card from your discard pile';
    if (choice.fromDeck) {
      if (card) me.deck = me.deck.filter((c) => c !== card);
      [me.deck, state.rngState] = shuffle(me.deck, state.rngState);
    }
    if (card) {
      me.discard = me.discard.filter((c) => c !== card);
      retireStadium(state);
      state.stadium = { card, owner: me.id };
      delete state.stadiumUsedTurn;
      addLog(state, `Put ${name(card)} from the discard pile into play.`, me.id);
      delete state.pendingChoice;
      askStadiumFacing(state, choice.afterAttack);
      return null;
    }
  } else if (choice.kind === 'oppHandToActive') {
    const opp = state.players[opponentOfChoice(state, choice)]!;
    const slot = openBenchSlot(opp, state.cards, activeStadium(state)?.card);
    const options = slot >= 0 ? opp.hand.filter((c) => isBasicPokemon(lookupCard(state.cards, c.defId))) : [];
    const card = options.find((c) => c.uid === answer.cardUid);
    if (options.length && !card) return "Choose a Baby or Basic Pokémon from your opponent's hand";
    if (card) {
      opp.hand = opp.hand.filter((c) => c !== card);
      opp.bench[slot] = newInPlay(card, state.turn);
      addLog(state, `${name(card)} was put onto the Bench.`, opp.id);
      swapActive(state, opp, slot);
    }
  } else if (choice.kind === 'returnUnown') {
    const target = answer.target;
    const targets = unownTargets(state, choice);
    if (!targets.length) {
      addLog(state, `${choice.source}: no other Pokémon with Unown in its name to return.`, me.id);
      delete state.pendingChoice;
      return null;
    }
    if (target === undefined || !targets.includes(target)) return 'Choose one of your other Pokémon with Unown in its name';
    if (target === 'active' && activeLocked(state, me.id)) return activeLocked(state, me.id)!;
    const p = atTarget(me, target)!;
    me.hand.push(...p.evolvedFrom, p.card);
    toDiscard(me, ...p.energy.map(cleanCard), ...(p.attached ?? []).map((a) => a.card));
    if (target === 'active') me.active = null;
    else me.bench[target] = null;
    addLog(state, `${name(p.card)} returned to the hand; its cards were discarded.`, me.id);
  } else if (choice.kind === 'invention') {
    if (answer.count !== 0 && answer.count !== 1) return 'Choose one of the two';
    const opp = state.players[opponentOfChoice(state, choice)]!;
    if (answer.count === 0) {
      const n = opp.prizes.length;
      [opp.deck, state.rngState] = shuffle([...opp.deck, ...opp.prizes], state.rngState);
      opp.prizes = opp.deck.splice(0, n);
      delete opp.faceUpPrizes;
      addLog(state, `${choice.source}: the ${n} Prize cards were shuffled into the deck, and ${n} new ones set aside.`, opp.id);
    } else addLog(state, `${choice.source}: the Prize cards stay.`, me.id);
  } else if (choice.kind === 'trickShovel') {
    if (answer.count !== 0 && answer.count !== 1) return 'Choose one of the two';
    const owner = state.players[choice.deckOwner];
    const top = owner?.deck[0];
    if (answer.count === 0 && owner && top) {
      owner.deck.shift();
      toDiscard(owner, top);
      addLog(state, `${choice.source}: discarded ${name(top)} from the top of the deck.`, owner.id);
    } else addLog(state, `${choice.source}: the top card stays.`, me.id);
  } else if (choice.kind === 'scrutinize') {
    const opp = state.players[opponentOfChoice(state, choice)]!;
    const shown = opp.deck.filter((c) => choice.looked.includes(c.uid));
    const card = answer.count === undefined ? undefined : shown[answer.count];
    if (!card && shown.length) return 'Choose one of the cards shown';
    if (card) {
      opp.deck = opp.deck.filter((c) => c !== card);
      toDiscard(opp, card);
      addLog(state, `${choice.source}: discarded ${name(card)} from the top of the deck; the other card went back on top.`, opp.id);
    }
  } else if (choice.kind === 'cunning') {
    if (answer.count !== 0 && answer.count !== 1) return 'Choose one of the two';
    const opp = state.players[opponentOfChoice(state, choice)]!;
    if (answer.count === 0) {
      [opp.deck, state.rngState] = shuffle(opp.deck, state.rngState);
      addLog(state, `${choice.source}: shuffled the deck.`, opp.id);
    }
  } else if (choice.kind === 'discardToDeck' && choice.toTop) {
    const card = answer.cardUid === undefined ? undefined : me.discard.find((c) => c.uid === answer.cardUid && !choice.picked?.includes(c.uid) && toDeckFits(state.cards, choice, c));
    if (answer.cardUid !== undefined && !card) return 'Choose one of the cards';
    const picked = [...(choice.picked ?? []), ...(card ? [card.uid] : [])];
    if (card && choice.count > 1 && me.discard.some((c) => !picked.includes(c.uid) && toDeckFits(state.cards, choice, c))) {
      state.pendingChoice = { ...choice, count: choice.count - 1, picked };
      return null;
    }
    const cards = me.discard.filter((c) => picked.includes(c.uid));
    me.discard = me.discard.filter((c) => !picked.includes(c.uid));
    me.deck.unshift(...cards);
    if (cards.length) addLog(state, `${choice.source}: put ${cards.map(name).join(', ')} on top of the deck.`, me.id);
    delete state.pendingChoice;
    if (cards.length > 1) state.pendingChoice = { player: me.id, source: choice.source, kind: 'arrangeTop', count: cards.length, ...(choice.afterAttack && { afterAttack: true }) };
    return null;
  } else if (choice.kind === 'discardToDeck') {
    if (answer.cardUid !== undefined) {
      const card = me.discard.find((c) => c.uid === answer.cardUid && toDeckFits(state.cards, choice, c));
      if (!card) return choice.filter === 'basicEnergy' ? 'Choose a basic Energy card from your discard pile' : choice.filter === 'pokemonOrBasicEnergy' ? 'Choose a Pokémon or basic Energy card from your discard pile' : choice.filter === 'supporter' ? 'Choose a Supporter card from your discard pile' : choice.filter ? 'Choose a Pokémon or Supporter card from your discard pile' : 'Choose a Baby, Basic or Evolution card from your discard pile';
      me.discard = me.discard.filter((c) => c !== card);
      me.deck.push(card);
      addLog(state, `${choice.source}: ${name(card)} goes back into the deck.`, me.id);
      if (choice.count > 1 && me.discard.some((c) => toDeckFits(state.cards, choice, c))) {
        state.pendingChoice = { ...choice, count: choice.count - 1 };
        return null;
      }
    }
    [me.deck, state.rngState] = shuffle(me.deck, state.rngState);
    // Streaming Mantle: then the opponent's basic Energy cards (shuffled back by themselves, or picked).
    if (choice.filter === 'basicEnergy' && choice.then) {
      mantleEnergy(state, [state.players[choice.then]!], choice.source);
      return null;
    }
    // Then the other player may do the same.
    const next = choice.then ? state.players[choice.then] : undefined;
    if (next && next.discard.some((c) => isPokemonCard(lookupCard(state.cards, c.defId)))) {
      state.pendingChoice = { player: next.id, source: choice.source, kind: 'discardToDeck', count: choice.of, of: choice.of, ...(choice.afterAttack && { afterAttack: true }) };
      return null;
    }
  } else if (choice.kind === 'benchDamage') {
    if (choice.orActive && answer.target === 'active' && me.active) damageChosenActive(state, choice.amount);
    else if (choice.orActive && !me.bench.some(Boolean) && me.active) return 'Choose one of your Pokémon';
    else if (!me.bench.some(Boolean)) addLog(state, `${choice.source}: no benched Pokémon to take the damage.`, me.id);
    else if (typeof answer.target !== 'number' || !me.bench[answer.target]) return 'Choose one of your benched Pokémon';
    else damageChosenBenched(state, answer.target, choice.amount);
  } else if (choice.kind === 'switchIn') {
    const benched = typeof answer.target === 'number' ? me.bench[answer.target] : null;
    // "You may switch" (Strike and Run): no answer, no switch.
    if (!benched && choice.optional && answer.target === undefined) {
      delete state.pendingChoice;
      return null;
    }
    // No benched Pokémon to switch in: nothing happens, and the question is over.
    if (!me.bench.some(Boolean)) {
      addLog(state, `${choice.source}: no benched Pokémon to switch in.`, me.id);
      delete state.pendingChoice;
      return null;
    }
    if (!benched) return 'Choose one of your benched Pokémon';
    const locked = activeLocked(state, me.id);
    if (locked) {
      // Nothing happens (Jaw Clamp, Sticky Nectar), and the question is over, or it would be asked again forever.
      addLog(state, `${locked}.`, me.id);
      delete state.pendingChoice;
      return null;
    }
    const old = me.active;
    // The old Active Pokémon takes the chosen slot, even if the attack Knocked it Out (it's then Knocked Out from the Bench).
    if (old) clearOnLeavingActive(old);
    me.bench[answer.target as number] = old;
    me.active = benched;
    addLog(state, old ? `${name(benched.card)} was switched in for ${name(old.card)}.` : `${name(benched.card)} is the new Active Pokémon.`, me.id);
    // Sticky Hold: asked once this question is done (it's still pending here, so stickyHold queues its own).
    stickyHold(state, me, answer.target as number);
    // Persuade: the new Active Pokémon can't retreat for a while.
    if (choice.noRetreat !== undefined) (benched.effects ??= {}).noRetreat = choice.noRetreat;
  } else if (choice.kind === 'rival') {
    const owner = state.players[opponentOfChoice(state, choice)]!;
    const shown = owner.deck.filter((c) => choice.looked.includes(c.uid) && !choice.picked.includes(c.uid));
    const card = shown.find((c) => c.uid === answer.cardUid);
    if (!card && shown.length) return "Choose one of the cards shown from your opponent's deck";
    const picked = card ? [...choice.picked, card.uid] : choice.picked;
    // (No shown card left in the deck: the ones picked so far go into the hand.)
    if (card && picked.length < Math.min(RIVAL_PICKS, choice.looked.length) && shown.length > 1) {
      state.pendingChoice = { ...choice, picked };
      return null;
    }
    rivalHand(state, owner, picked, choice.source);
  } else if (choice.kind === 'handToPrize') {
    const card = me.hand.find((c) => c.uid === answer.cardUid);
    if (!card && me.hand.length) return 'Choose a card from your hand';
    if (!card) addLog(state, `${choice.source}: no card in the hand to put face up as a Prize card.`, me.id);
    const faceDown = me.prizes.flatMap((c, i) => (me.faceUpPrizes?.includes(c.uid) ? [] : [i]));
    if (card && faceDown.length) {
      const [r, next] = nextRandom(state.rngState);
      state.rngState = next;
      const i = faceDown[Math.floor(r * faceDown.length)]!;
      const prize = me.prizes[i]!;
      me.prizes[i] = card;
      me.hand = [...me.hand.filter((c) => c !== card), prize];
      (me.faceUpPrizes ??= []).push(card.uid);
      addLog(state, `${choice.source}: ${name(card)} is now a face-up Prize card, and a face-down Prize card went into the hand.`, me.id);
    }
  } else if (choice.kind === 'handToDeck') {
    const card = me.hand.find((c) => c.uid === answer.cardUid);
    const moved = choice.moved ?? 0;
    // Cosmic Power: done; cards drawn up to its number if any went.
    if (!card && choice.optional) {
      delete state.pendingChoice;
      if (choice.drawTo && moved) drawUpTo(state, me, choice.drawTo, choice.source);
      return null;
    }
    if (!card && me.hand.length) return 'Choose a card from your hand';
    // No card in the hand: nothing goes on the deck, and the question is over.
    if (!card) {
      addLog(state, `${choice.source}: no card in the hand to put on the deck.`, me.id);
      delete state.pendingChoice;
      if (choice.drawTo) drawUpTo(state, me, choice.drawTo, choice.source);
      return null;
    }
    me.hand = me.hand.filter((c) => c !== card);
    if (choice.bottom) me.deck.push(card);
    else me.deck.unshift(card);
    addLog(state, `Put a card from the hand on ${choice.bottom ? 'the bottom' : 'top'} of the deck.`, me.id);
    if (choice.count && choice.count > 1 && me.hand.length) {
      state.pendingChoice = { ...choice, count: choice.count - 1, moved: moved + 1 };
      return null;
    }
    if (choice.drawTo) drawUpTo(state, me, choice.drawTo, choice.source);
    // Lillie's Full Force: then the deck is shuffled.
    if (choice.shuffle) [me.deck, state.rngState] = shuffle(me.deck, state.rngState);
  } else if (choice.kind === 'discardAttached') {
    const p = atTarget(me, choice.target);
    // Time Shard ("up to"): nothing chosen, and it's done.
    if (choice.optional && answer.cardUid === undefined) {
      delete state.pendingChoice;
      return null;
    }
    const takes = (e: CardInstance) => (!choice.toHand || returnable(state.cards, choice, e)) && discardFits(state.cards, choice, e);
    const fitting = (p?.energy ?? []).filter(takes);
    // Nothing that fits attached (or the Pokémon gone): nothing happens (no cure either), and the question is over.
    if (!p || !fitting.length) {
      addLog(state, `${choice.source}: no Energy card to ${choice.toHand ? 'return' : 'discard'}.`, me.id);
      delete state.pendingChoice;
      return null;
    }
    const energy = fitting.find((e) => e.uid === answer.cardUid);
    if (!energy) return choice.toHand ? `Choose a${choice.holonReturn || choice.anyEnergy ? 'n' : ' basic'} Energy card` : 'Choose an Energy card to discard';
    p.energy = p.energy.filter((e) => e !== energy);
    if (choice.toHand) {
      const { converted: _c, windless: _w, ...card } = energy;
      me.hand.push(card);
      addLog(state, `Returned ${name(energy)} from ${name(p.card)} to the hand.`, me.id);
      // Time Shard: up to `count`, asked again while there are Energy cards left that fit.
      const left = (choice.count ?? 1) - 1;
      if (left > 0 && p.energy.some(takes)) {
        state.pendingChoice = { ...choice, count: left };
        return null;
      }
      delete state.pendingChoice;
      return null;
    }
    if (choice.toLostZone) {
      (me.lostZone ??= []).push(energy);
      addLog(state, `Put ${name(energy)} from ${name(p.card)} in the Lost Zone.`, me.id);
      delete state.pendingChoice;
      return null;
    }
    toDiscard(me, energy);
    addLog(state, `Discarded ${name(energy)} from ${name(p.card)}.`, me.id);
    // More to discard: the same choice again (identical cards need no choice). `amount`: each card takes off the Energy it provides.
    const worth = (e: CardInstance) => (choice.amount ? energyProvided(e, state.cards).amount : 1);
    const left = (choice.count ?? 1) - worth(energy);
    const fits = p.energy.filter((e) => discardFits(state.cards, choice, e));
    if (left > 0 && fits.length) {
      if (!sameCards(state.cards, fits) && fits.reduce((n, e) => n + worth(e), 0) > left) {
        state.pendingChoice = { ...choice, count: left };
        return null;
      }
      // Identical cards, or no more than are needed: as many as it takes, last first.
      const gone: CardInstance[] = [];
      for (let i = fits.length - 1, need = left; i >= 0 && need > 0; i--) (gone.push(fits[i]!), (need -= worth(fits[i]!)));
      p.energy = p.energy.filter((e) => !gone.includes(e));
      toDiscard(me, ...gone);
      addLog(state, `Discarded ${gone.length} more Energy from ${name(p.card)}.`, me.id);
    }
    if (choice.cure) cureConditions(state, me, p);
  } else if (choice.kind === 'evolveFromDeck') {
    const p = atTarget(me, choice.target)!;
    const options = me.deck.filter((c) => choice.names.includes(name(c)));
    const picked = options.find((c) => c.uid === answer.cardUid);
    if (!picked && options.length && (!choice.optional || answer.cardUid !== undefined)) return 'Choose a card from your deck';
    if (picked) {
      me.deck = me.deck.filter((c) => c !== picked);
      addLog(state, `Evolved ${name(p.card)} into ${name(picked)} with a card from the deck.`, me.id);
      p.evolvedFrom.push(p.card);
      p.card = picked;
      p.playedTurn = state.turn;
      clearOnLeavingActive(p);
      evolvedHook(state, me.id, p);
    } else addLog(state, 'Found nothing in the deck.', me.id);
    [me.deck, state.rngState] = shuffle(me.deck, state.rngState);
    delete state.pendingChoice;
    if (picked) offerChainReaction(state, undefined, choice.afterAttack);
    return null;
  } else if (choice.kind === 'distributeEnergy') {
    const ok = answer.target !== undefined && distributeTargets(state, me, choice).includes(answer.target);
    const p = ok ? atTarget(me, answer.target!) : null;
    if (!p) return choice.toType ? `Choose one of your ${typeName(choice.toType)} Pokémon` : 'Choose one of your benched Pokémon';
    const [card, ...rest] = choice.cards;
    p.energy.push(card!);
    addLog(state, `Attached ${name(card!)} to ${name(p.card)}.`, me.id);
    if (rest.length) {
      state.pendingChoice = { ...choice, cards: rest };
      return null;
    }
  } else if (choice.kind === 'drawCount') {
    const max = Math.min(choice.max, me.deck.length);
    const count = answer.count ?? -1;
    if (!Number.isInteger(count) || count < 0 || count > max) return `Draw between 0 and ${max} cards`;
    if (choice.allOrNone && count !== 0 && count !== max) return `Draw ${max} cards, or none`;
    me.hand.push(...me.deck.splice(0, count));
    addLog(state, `Drew ${count} card${count === 1 ? '' : 's'}.`, me.id);
    // Computer Error: then the opponent of the player who played it may draw too.
    if (choice.alsoOpponent && me.id === state.currentPlayer) {
      const opp = opponentOf(state, me.id);
      state.pendingChoice = { player: opp, source: choice.source, afterAttack: choice.afterAttack, kind: 'drawCount', max: choice.max, alsoOpponent: true };
      return null;
    }
  } else if (choice.kind === 'chainReaction') {
    const eevee = atTarget(me, choice.target)!;
    const picked = answer.cardUid === undefined ? undefined : me.deck.find((c) => c.uid === answer.cardUid && evolvesFromEevee(state.cards, c));
    if (answer.cardUid !== undefined && !picked) return 'Choose a card that evolves from Eevee';
    if (picked) {
      me.deck = me.deck.filter((c) => c !== picked);
      [me.deck, state.rngState] = shuffle(me.deck, state.rngState);
      addLog(state, `Evolved ${name(eevee.card)} into ${name(picked)} with a card from the deck.`, me.id);
      eevee.evolvedFrom.push(eevee.card);
      eevee.card = picked;
      eevee.playedTurn = state.turn;
      clearOnLeavingActive(eevee);
      evolvedHook(state, me.id, eevee);
    } else addLog(state, `${name(eevee.card)} didn't use ${choice.source}.`, me.id);
    // The next Eevee waiting to be asked, if it still can.
    delete state.pendingChoice;
    offerChainReaction(state, choice.next, choice.afterAttack);
    return null;
  } else if (choice.kind === 'pickFromTop' && choice.basicEnergy) {
    // Flipper Stroke: any number of the basic Energy cards looked at, one at a time, then the rest are shuffled back.
    const energy = me.deck.filter((c) => choice.looked.includes(c.uid) && topEnergyFits(state.cards, choice, c));
    const picked = energy.find((c) => c.uid === answer.cardUid);
    if (answer.cardUid !== undefined && !picked) return `Choose one of the ${choice.anyEnergy ? '' : 'basic '}Energy cards`;
    // Peal of Thunder: each to the Pokémon chosen; the others looked at are discarded.
    const to = choice.attachTo === undefined ? null : atTarget(me, choice.attachTo);
    // Serene Grace: the card is attached to the Pokémon clicked next, then the rest are asked again.
    if (picked && choice.anyTarget) {
      me.deck = me.deck.filter((c) => c !== picked);
      if (energy.length > 1) (state.queuedChoices ??= []).unshift({ ...choice });
      else if (choice.discardRest) discardLooked(state, me, choice);
      else [me.deck, state.rngState] = shuffle(me.deck, state.rngState);
      state.pendingChoice = { player: me.id, source: choice.source, kind: 'distributeEnergy', cards: [picked], any: true, ...(choice.afterAttack && { afterAttack: true }) };
      return null;
    }
    if (picked) {
      me.deck = me.deck.filter((c) => c !== picked);
      if (to) to.energy.push(picked);
      else me.hand.push(picked);
      addLog(state, to ? `Attached ${name(picked)} to ${name(to.card)}.` : `Took ${name(picked)} from the deck.`, me.id);
      if (energy.length > 1 && !choice.one) return null;
    }
    if (choice.discardRest) {
      discardLooked(state, me, choice);
      delete state.pendingChoice;
      return null;
    }
    if (choice.attachTo !== undefined && !choice.shuffleOthers) {
      const rest = me.deck.filter((c) => choice.looked.includes(c.uid));
      me.deck = me.deck.filter((c) => !rest.includes(c));
      toDiscard(me, ...rest);
      if (rest.length) addLog(state, `${choice.source}: discarded the other ${rest.length} card${rest.length === 1 ? '' : 's'}.`, me.id);
      delete state.pendingChoice;
      return null;
    }
    [me.deck, state.rngState] = shuffle(me.deck, state.rngState);
    const next = choice.then ? state.players[choice.then] : undefined;
    if (next?.deck.length) {
      state.pendingChoice = { player: next.id, source: choice.source, kind: 'pickFromTop', looked: next.deck.slice(0, choice.take).map((c) => c.uid), take: choice.take, basicEnergy: true, ...(choice.afterAttack && { afterAttack: true }) };
      return null;
    }
  } else if (choice.kind === 'pickFromTop' && choice.toBench) {
    const slot = openBenchSlot(me, state.cards, activeStadium(state)?.card);
    const card = me.deck.find((c) => c.uid === answer.cardUid && choice.looked.includes(c.uid) && isBasicPokemon(lookupCard(state.cards, c.defId)));
    if (answer.cardUid !== undefined && (!card || slot < 0)) return 'Choose one of the Basic Pokémon';
    if (card) {
      me.deck = me.deck.filter((c) => c !== card);
      me.bench[slot] = newInPlay(card, state.turn);
      addLog(state, `${choice.source}: put ${name(card)} onto the Bench.`, me.id);
      const more = me.deck.some((c) => choice.looked.includes(c.uid) && isBasicPokemon(lookupCard(state.cards, c.defId))) && openBenchSlot(me, state.cards, activeStadium(state)?.card) >= 0;
      if (more) {
        state.pendingChoice = choice;
        return null;
      }
    }
    [me.deck, state.rngState] = shuffle(me.deck, state.rngState);
  } else if (choice.kind === 'pickFromTop') {
    const looked = me.deck.filter((c) => choice.looked.includes(c.uid));
    const takeable = choice.pokeNav
      ? looked.filter((c) => pokeNavFits(state.cards, c))
      : choice.supporter
      ? looked.filter((c) => !!trainerEffect(c.defId)?.supporter)
      : choice.trainer
      ? looked.filter((c) => topTrainerFits(state.cards, choice, c))
      : choice.master
        ? looked.filter((c) => masterFits(state.cards, choice, c))
        : looked;
    const picked = takeable.find((c) => c.uid === answer.cardUid);
    if (answer.cardUid !== undefined && !picked) return 'Choose one of the cards';
    if (!picked && takeable.length && !choice.master && !choice.trainer && !choice.supporter && !choice.pokeNav && !choice.elseDraw) return 'Choose one of the cards';
    // PokéNav: the card taken is shown; the others stay on top, in the order the player puts them.
    if (choice.pokeNav) {
      if (picked) {
        me.deck = me.deck.filter((c) => c !== picked);
        me.hand.push(picked);
        addLog(state, `Took ${name(picked)} from the deck.`, me.id);
      }
      const rest = looked.length - (picked ? 1 : 0);
      if (rest > 1) state.pendingChoice = { player: me.id, source: choice.source, kind: 'arrangeTop', count: rest };
      else delete state.pendingChoice;
      return null;
    }
    if (choice.master || choice.trainer || choice.supporter) {
      if (picked) {
        me.deck = me.deck.filter((c) => c !== picked);
        me.hand.push(picked);
        addLog(state, `Took ${name(picked)} from the deck.`, me.id);
        // More than one (Rummage, Poké Radar): asked again while there are more to take.
        if (choice.take > 1 && takeable.some((c) => c !== picked)) {
          state.pendingChoice = { ...choice, take: choice.take - 1 };
          return null;
        }
      }
      // Head Hunt: the cards not taken are discarded.
      if (choice.master && choice.discardRest) {
        const rest = me.deck.filter((c) => choice.looked.includes(c.uid));
        me.deck = me.deck.filter((c) => !rest.includes(c));
        toDiscard(me, ...rest);
        if (rest.length) addLog(state, `Discarded ${rest.map(name).join(', ')}.`, me.id);
        delete state.pendingChoice;
        return null;
      }
      [me.deck, state.rngState] = shuffle(me.deck, state.rngState);
      delete state.pendingChoice;
      return null;
    }
    if (picked) {
      me.deck = me.deck.filter((c) => c !== picked);
      me.hand.push(picked);
      addLog(state, 'Put a card into the hand.', me.id);
    }
    const rest = looked.filter((c) => c !== picked);
    if (picked && choice.take > 1 && rest.length) {
      state.pendingChoice = { ...choice, take: choice.take - 1 };
      return null;
    }
    me.deck = me.deck.filter((c) => !rest.includes(c));
    toDiscard(me, ...rest);
    if (rest.length) addLog(state, `Discarded ${rest.map(name).join(', ')}.`, me.id);
    if (choice.elseDraw && !picked && me.deck.length) {
      me.hand.push(...me.deck.splice(0, 1));
      addLog(state, 'Drew a card.', me.id);
    }
  } else if (choice.kind === 'oppHandBasics') {
    const opp = state.players[opponentOfChoice(state, choice)]!;
    if (answer.cardUid !== undefined) {
      const isBasic = (c: CardInstance) => isBasicPokemon(lookupCard(state.cards, c.defId));
      const card = opp.hand.find((c) => c.uid === answer.cardUid && isBasic(c));
      const slot = openBenchSlot(opp, state.cards, activeStadium(state)?.card);
      if (!card || slot < 0) return "Choose a Basic Pokémon from your opponent's hand";
      opp.hand = opp.hand.filter((c) => c !== card);
      opp.bench[slot] = newInPlay(card, state.turn);
      addLog(state, `${name(card)} was put onto the Bench.`, opp.id);
      // Dark Invitation: only the one, with its damage counters. Otherwise more to put down, while there's room.
      if (choice.counters) {
        // Daunting Pose keeps an Ability's damage counters off the Benched Pokémon, this one too.
        const benched = opp.bench[slot]!;
        if (benchCountersGuarded(opp, [me, opp], state.cards, benched)) addLog(state, `Daunting Pose: no damage counters can be put on ${name(card)} (${choice.source}).`, opp.id);
        else {
          benched.damage += 10 * choice.counters;
          addLog(state, `${choice.source}: put ${choice.counters} damage counters on ${name(card)}.`, opp.id);
        }
      } else if (!choice.one && openBenchSlot(opp, state.cards, activeStadium(state)?.card) >= 0 && opp.hand.some(isBasic)) return null;
    } else if ((choice.counters || choice.one) && openBenchSlot(opp, state.cards, activeStadium(state)?.card) >= 0 && opp.hand.some((c) => isBasicPokemon(lookupCard(state.cards, c.defId)))) {
      return "Choose a Basic Pokémon from your opponent's hand";
    }
  } else if (choice.kind === 'treaty') {
    if (answer.count !== 0 && answer.count !== 1) return 'Choose one of the two';
    const player = state.players[opponentOfChoice(state, choice)]!;
    if (answer.count === 0) {
      addLog(state, `Chose that each player takes 1 of their Prize cards.`, me.id);
      for (const p of [player, me]) {
        const prize = p.prizes.pop();
        if (!prize) continue;
        p.hand.push(prize);
        addLog(state, 'Took a Prize card.', p.id);
      }
    } else {
      addLog(state, 'Chose that their opponent draws a card.', me.id);
      const drawn = player.deck.splice(0, 1);
      player.hand.push(...drawn);
      addLog(state, `Drew ${drawn.length} card${drawn.length === 1 ? '' : 's'}.`, player.id);
    }
  } else if (choice.kind === 'returnOwn') {
    if (answer.target !== undefined) {
      const p = atTarget(me, answer.target);
      if (!p || (choice.evolvedNot && !fanTargets(state.cards, me, choice.evolvedNot).includes(answer.target))) return 'Choose one of your highlighted Pokémon';
      if (answer.target === 'active' && activeLocked(state, me.id)) return activeLocked(state, me.id)!;
      // Scoop-Up Block (the opponent's): not a Pokémon with damage counters.
      const blocked = scoopUpBlocked(state, me, p);
      if (blocked) return blocked;
      // A Buzzap'd Electrode attached as Energy is a Pokémon card again.
      me.hand.push(...cardsOf(p));
      if (answer.target === 'active') me.active = null;
      else me.bench[answer.target] = null;
      addLog(state, `${name(p.card)} and all cards attached to it returned to the hand.`, me.id);
      if (targetsOf(me).length) return null;
    }
  } else if (choice.kind === 'secretMission') {
    state.pendingChoice = { player: me.id, source: choice.source, kind: 'discardDraw', discarded: 0, ...(choice.afterAttack && { afterAttack: true }) };
    return null;
  } else if (choice.kind === 'discardDraw') {
    let discarded = choice.discarded;
    if (answer.cardUid !== undefined) {
      const card = me.hand.find((c) => c.uid === answer.cardUid);
      if (!card) return 'Choose a card from your hand';
      me.hand = me.hand.filter((c) => c !== card);
      toDiscard(me, card);
      addLog(state, `Discarded ${name(card)}.`, me.id);
      discarded++;
      if (me.hand.length && (choice.max === undefined || discarded < choice.max)) {
        state.pendingChoice = { ...choice, discarded };
        return null;
      }
    }
    const drawn = me.deck.splice(0, discarded);
    me.hand.push(...drawn);
    addLog(state, `Drew ${drawn.length} card${drawn.length === 1 ? '' : 's'}.`, me.id);
  } else if (choice.kind === 'benchGuard') {
    if (answer.count !== 0 && answer.count !== 1) return 'Choose one of the two';
    const damaged = me.bench[choice.target];
    const rhydon = me.bench[choice.guard];
    if (answer.count === 0 && damaged && rhydon && damaged.damage >= 10) {
      damaged.damage -= 10;
      countersMoved(state, damaged, 10);
      rhydon.damage += 10;
      addLog(state, `${choice.source}: moved 10 damage from ${name(damaged.card)} to ${name(rhydon.card)}.`, me.id);
    }
  } else if (choice.kind === 'rps') {
    const pick = answer.count;
    if (pick === undefined || pick < 0 || pick > 2) return 'Choose rock, paper or scissors';
    const other = state.players[opponentOfChoice(state, choice)]!;
    // Fortunate Draw's rule and an attack's end of turn go on with the next question.
    const { first, ...rest } = choice;
    if (first === undefined) {
      state.pendingChoice = { ...rest, player: other.id, first: pick };
      return null;
    }
    // `me` answered second; `other` played the card.
    addLog(state, `${choice.source}: ${RPS[first]} against ${RPS[pick]}.`, other.id);
    if (pick === first) {
      addLog(state, `${choice.source}: a tie, so again.`, other.id);
      state.pendingChoice = { ...rest, player: other.id };
      return null;
    }
    const playerWon = (first - pick + 3) % 3 === 1;
    // Surprise Fist: the attack's damage, more if its player won.
    if (choice.surpriseFist) {
      addLog(state, `${choice.source}: ${playerWon ? 'won' : 'lost'}.`, other.id);
      delete state.pendingChoice;
      damageChosenActive(state, choice.surpriseFist.base + (playerWon ? choice.surpriseFist.more : 0));
      return null;
    }
    for (const p of [other, me]) {
      const won = (p === other) === playerWon;
      // Fortunate Draw: the winner draws 3, the loser discards the top 3 cards of their deck.
      if (choice.fortunate) {
        const cards = p.deck.splice(0, 3);
        if (won) p.hand.push(...cards);
        else toDiscard(p, ...cards);
        addLog(state, `${choice.source}: ${won ? `won, drew ${cards.length}` : `lost, discarded the top ${cards.length}`} card${cards.length === 1 ? '' : 's'}.`, p.id);
        continue;
      }
      const drawn = p.deck.splice(0, Math.max(0, (won ? 6 : 3) - p.hand.length));
      p.hand.push(...drawn);
      addLog(state, `${choice.source}: ${won ? 'won' : 'lost'}, drew ${drawn.length} card${drawn.length === 1 ? '' : 's'}.`, p.id);
    }
  } else if (choice.kind === 'iceBind') {
    const card = me.hand.find((c) => c.uid === answer.cardUid);
    if (card) {
      me.hand = me.hand.filter((c) => c !== card);
      toDiscard(me, card);
      addLog(state, `${choice.source}: discarded ${name(card)}.`, me.id);
    } else if (me.active) afflictBetweenTurns(state, me.id, me.active, 'paralyzed');
  } else if (choice.kind === 'flee' || choice.kind === 'ninjaTrick' || choice.kind === 'protector' || choice.kind === 'beforeAttack' || choice.kind === 'powerCancel') {
    // The engine answers it: the attack happens next.
    return 'Answered with the attack';
  } else if (choice.kind === 'borrowedTrainer') {
    // Not played: it goes to its owner's discard pile.
    const borrowed = state.borrowed;
    const card = borrowed && me.hand.find((c) => c.uid === borrowed.uid);
    if (borrowed && card) {
      me.hand = me.hand.filter((c) => c !== card);
      toDiscard(state.players[borrowed.owner]!, card);
      addLog(state, `Didn't play ${name(card)}.`, me.id);
    }
    delete state.borrowed;
  } else if (choice.kind === 'attachFromHand') {
    // Waterlog: nothing attached, so the turn goes on.
    if (answer.cardUid === undefined && choice.endsTurn && !choice.attached) delete state.endTurnNow;
    if (answer.cardUid !== undefined) {
      const card = me.hand.find((c) => c.uid === answer.cardUid && attachableFromHand(state.cards, c, choice.type, choice.basic, choice.types));
      const to = choice.target === undefined ? me.active : atTarget(me, choice.target);
      if (!card || !to) return `Choose ${choice.type ? `a ${typeName(choice.type)}` : 'an'} Energy card from your hand`;
      me.hand = me.hand.filter((c) => c !== card);
      // To any of the player's Pokémon: which one is asked next, then the rest of the cards.
      if (choice.anyTarget) {
        const more = choice.count > 1 && me.hand.some((c) => attachableFromHand(state.cards, c, choice.type, choice.basic, choice.types));
        state.pendingChoice = { player: me.id, source: choice.source, kind: 'attachCard', card, ...(choice.healAfter && { heal: choice.healAfter }), ...(choice.benchOnly && { only: { bench: true } }), ...(more && { next: { ...choice, count: choice.count - 1, attached: (choice.attached ?? 0) + 1 } }), ...(choice.afterAttack && { afterAttack: true }) };
        return null;
      }
      to.energy.push(card);
      addLog(state, `Attached ${name(card)} to ${name(to.card)}.`, me.id);
      if (choice.count > 1 && me.hand.some((c) => attachableFromHand(state.cards, c, choice.type, choice.basic, choice.types))) {
        state.pendingChoice = { ...choice, count: choice.count - 1 };
        return null;
      }
    }
  } else if (choice.kind === 'removeEach' || choice.kind === 'drainEnergy') {
    const opp = state.players[opponentOfChoice(state, choice)]!;
    const [target, ...rest] = choice.kind === 'drainEnergy' ? (['active'] as Target[]) : choice.targets;
    const p = target === undefined ? null : atTarget(opp, target);
    const fits = (e: CardInstance) => !e.provides && (choice.kind !== 'removeEach' || ((!choice.onlySpecial || isSpecialEnergy(state.cards, e)) && (!choice.types || discardFits(state.cards, { types: choice.types }, e))));
    const energy = p?.energy.find((e) => e.uid === answer.cardUid && fits(e));
    if (p && p.energy.some(fits) && !energy) return 'Choose an Energy card to discard';
    if (p && energy) {
      p.energy = p.energy.filter((e) => e !== energy);
      if (choice.kind === 'removeEach' && choice.toHand) {
        const { converted: _c, windless: _w, ...card } = energy;
        opp.hand.push(card);
        addLog(state, `${choice.source}: returned ${name(energy)} from ${name(p.card)} to the hand.`, opp.id);
      } else if (choice.kind === 'removeEach' && choice.toLostZone) {
        const { converted: _c, windless: _w, ...card } = energy;
        (opp.lostZone ??= []).push(card);
        addLog(state, `${choice.source}: put ${name(energy)} from ${name(p.card)} in the Lost Zone.`, opp.id);
      } else if (choice.kind === 'removeEach' && choice.toBottom) {
        const { converted: _c, windless: _w, ...card } = energy;
        opp.deck.push(card);
        addLog(state, `${choice.source}: put ${name(energy)} from ${name(p.card)} on the bottom of the deck.`, opp.id);
      } else if (choice.kind === 'removeEach' && choice.toDeck) {
        const { converted: _c, windless: _w, ...card } = energy;
        [opp.deck, state.rngState] = shuffle([...opp.deck, card], state.rngState);
        addLog(state, `${choice.source}: shuffled ${name(energy)} from ${name(p.card)} into the deck.`, opp.id);
      } else {
        addLog(state, `${choice.source}: discarded ${name(energy)} from ${name(p.card)}.`, opp.id);
        discardTheirEnergy(state, opp, [energy]);
      }
    }
    if (choice.kind === 'removeEach' && rest.length) {
      state.pendingChoice = { ...choice, targets: rest };
      return null;
    }
  } else if (choice.kind === 'lunarPower') {
    if (!choice.card) {
      const picked = me.deck.find((c) => c.uid === answer.cardUid && lunarTargets(state.cards, me, c).length);
      if (!picked && me.deck.some((c) => lunarTargets(state.cards, me, c).length)) return 'Choose a card that evolves from one of your benched Pokémon';
      if (picked) {
        me.deck = me.deck.filter((c) => c !== picked);
        const targets = lunarTargets(state.cards, me, picked);
        if (targets.length > 1) {
          state.pendingChoice = { ...choice, card: picked };
          return null;
        }
        evolveBenched(state, me, targets[0]!, picked);
      } else addLog(state, 'Found nothing in the deck.', me.id);
    } else {
      if (typeof answer.target !== 'number' || !lunarTargets(state.cards, me, choice.card).includes(answer.target)) return 'Choose a benched Pokémon it evolves from';
      evolveBenched(state, me, answer.target, choice.card);
    }
    [me.deck, state.rngState] = shuffle(me.deck, state.rngState);
  } else if (choice.kind === 'soakUp') {
    if (answer.target !== undefined) {
      const from = atTarget(me, answer.target);
      const to = atTarget(me, choice.to);
      const energy = from && answer.target !== choice.to ? from.energy.find((e) => isEnergyCardOfType(state.cards, e, 'grass')) : undefined;
      if (!from || !to || !energy) return 'Choose another of your Pokémon with a Grass Energy card';
      from.energy = from.energy.filter((e) => e !== energy);
      to.energy.push(energy);
      addLog(state, `Moved a Grass Energy card from ${name(from.card)} to ${name(to.card)}.`, me.id);
    }
  } else if (choice.kind === 'mistysWish') {
    if (choice.step === 'prize') {
      const i = answer.count;
      if (i === undefined || !Number.isInteger(i) || i < 0 || i >= me.prizes.length) return 'Choose a Prize card';
      state.peek = { player: me.id, card: me.prizes[i]!, label: `Prize ${i + 1}` };
      addLog(state, `Looked at Prize ${i + 1}.`, me.id);
      state.pendingChoice = { player: opponentOfChoice(state, choice), source: choice.source, kind: 'mistysWish', step: 'ask', prize: i };
      return null;
    }
    const player = state.players[opponentOfChoice(state, choice)]!;
    if (choice.step === 'ask') {
      if (answer.count !== 0 && answer.count !== 1) return 'Choose one of the two';
      if (answer.count === 1) {
        addLog(state, `Declined ${choice.source}.`, me.id);
        const drawn = player.deck.splice(0, 1);
        player.hand.push(...drawn);
        addLog(state, `Drew ${drawn.length} card${drawn.length === 1 ? '' : 's'}.`, player.id);
      } else {
        addLog(state, `Accepted ${choice.source}.`, me.id);
        if (player.hand.length) {
          state.pendingChoice = { player: player.id, source: choice.source, kind: 'mistysWish', step: 'swap', prize: choice.prize };
          return null;
        }
      }
    } else {
      const card = me.hand.find((c) => c.uid === answer.cardUid);
      if (!card) return 'Choose a card from your hand';
      const i = choice.prize!;
      me.hand = me.hand.map((c) => (c === card ? me.prizes[i]! : c));
      me.prizes[i] = card;
      addLog(state, `Switched Prize ${i + 1} with a card from the hand.`, me.id);
    }
  } else if (choice.kind === 'guess') {
    const guess = answer.count;
    if (guess === undefined || !Number.isInteger(guess) || guess < 0 || guess >= choice.labels.length) return 'Choose an answer';
    const player = state.players[opponentOfChoice(state, choice)]!;
    const right = (choice.answers ?? [choice.answer]).includes(guess);
    addLog(state, `Guessed ${choice.labels[guess]}: it's ${(choice.answers ?? [choice.answer]).map((i) => choice.labels[i]).join(' and ')} (${name(choice.card)}). ${right ? 'Right!' : 'Wrong.'}`, me.id);
    const winner = right ? me : player;
    const drawn = right && choice.onlyWrong ? [] : winner.deck.splice(0, choice.draw);
    winner.hand.push(...drawn);
    addLog(state, `Drew ${drawn.length} card${drawn.length === 1 ? '' : 's'}.`, winner.id);
  } else if (choice.kind === 'fuchsia') {
    if (answer.target !== undefined) {
      const p = atTarget(me, answer.target);
      if (!p || !name(p.card).includes('Koga')) return 'Choose a Pokémon with Koga in its name';
      if (answer.target === 'active' && activeLocked(state, me.id)) return activeLocked(state, me.id)!;
      const cards = cardsOf(p);
      [me.deck, state.rngState] = shuffle([...me.deck, ...cards], state.rngState);
      if (answer.target === 'active') me.active = null;
      else me.bench[answer.target] = null;
      addLog(state, `Shuffled ${name(p.card)} and all cards attached to it into the deck.`, me.id);
    }
  } else if (choice.kind === 'saffron') {
    const target = answer.target;
    const targets = saffronTargets(state.cards, me);
    if (!targets.length) {
      addLog(state, `${choice.source}: no Pokémon with Sabrina in its name and a basic Energy card.`, me.id);
      delete state.pendingChoice;
      return null;
    }
    if (target === undefined || !targets.includes(target)) return 'Choose a Pokémon with Sabrina in its name and a basic Energy card';
    const p = atTarget(me, target)!;
    const basic = p.energy.filter((e) => !e.provides && isBasicEnergy(lookupCard(state.cards, e.defId)));
    if (new Set(basic.map((e) => e.defId)).size > 1) {
      state.pendingChoice = { player: me.id, source: choice.source, kind: 'discardAttached', target, toHand: true };
      return null;
    }
    p.energy = p.energy.filter((e) => e !== basic[0]);
    me.hand.push(basic[0]!);
    addLog(state, `Returned ${name(basic[0]!)} from ${name(p.card)} to the hand.`, me.id);
  } else if (choice.kind === 'psychicControl') {
    const opp = state.players[opponentOfChoice(state, choice)]!;
    const options = opp.discard.filter((c) => controllable(state.cards, c));
    const picked = options.find((c) => c.uid === answer.cardUid);
    if (!picked && options.length && answer.cardUid !== undefined) return "Choose a Trainer card from your opponent's discard pile";
    if (picked) {
      // It's in the player's hand until it's played or the turn ends, then it goes back to the opponent's discard pile.
      opp.discard = opp.discard.filter((c) => c !== picked);
      me.hand.push(picked);
      state.borrowed = { uid: picked.uid, owner: opp.id, player: me.id };
      addLog(state, `Took ${name(picked)} from the opponent's discard pile to use this turn.`, me.id);
    }
  } else if (choice.kind === 'lookOppDeck' && choice.prizes && pickingPrizes(choice, state.players[choice.own ? choice.player : opponentOfChoice(state, choice)]!.prizes)) {
    // Investigate: a Prize card to look at, or (after the first) 'Only that one'.
    const pile = state.players[choice.own ? choice.player : opponentOfChoice(state, choice)]!.prizes;
    const unpicked = unpickedPrizes(choice, pile);
    const picked = choice.picked ?? [];
    const i = answer.count;
    if (typeof i !== 'number' || i < 0 || i > unpicked.length || (i === unpicked.length && !picked.length)) return 'Choose a Prize card';
    const more = i === unpicked.length ? picked : [...picked, unpicked[i]!];
    state.pendingChoice = { ...choice, picked: more, ...((i === unpicked.length || more.length >= choice.count) && { looking: true }) };
    return null;
  } else if (choice.kind === 'lookOppDeck' && choice.mayShuffle === 'look') {
    // Mine: the card was shown; then whether the opponent shuffles their deck.
    state.pendingChoice = { ...choice, mayShuffle: 'ask' };
    return null;
  } else if (choice.kind === 'lookOppDeck' && choice.mayShuffle === 'ask') {
    if (answer.count !== 0 && answer.count !== 1) return choice.own ? 'Shuffle your deck, or leave it' : 'Shuffle their deck, or leave it';
    if (answer.count === 0) {
      // Homing Pidove (`own`): the player's own deck.
      const whose = choice.own ? me : state.players[opponentOfChoice(state, choice)]!;
      [whose.deck, state.rngState] = shuffle(whose.deck, state.rngState);
      addLog(state, `${choice.source}: ${choice.own ? 'shuffled the deck' : 'the opponent shuffled their deck'}.`, me.id);
    } else if (choice.thenArrange && me.deck.length) {
      state.pendingChoice = { player: me.id, source: choice.source, kind: 'arrangeTop', count: Math.min(choice.count, me.deck.length) };
      return null;
    }
  } else if (choice.kind === 'lookOppHand' || choice.kind === 'lookOppDeck') {
    // Nothing to do: the cards were shown.
  } else if (choice.kind === 'engage') {
    if (answer.count !== 0 && answer.count !== 1) return 'Shuffle and draw, or keep your hand';
    delete state.pendingChoice;
    if (answer.count === 0) {
      [me.deck, state.rngState] = shuffle([...me.deck, ...me.hand], state.rngState);
      me.hand = me.deck.splice(0, 4);
      addLog(state, `${choice.source}: shuffled the hand into the deck and drew ${me.hand.length} cards.`, me.id);
    } else addLog(state, `${choice.source}: kept the hand.`, me.id);
    if (choice.then) state.pendingChoice = { player: choice.then, source: choice.source, kind: 'engage' };
    return null;
  } else if (choice.kind === 'reflip') {
    // Re-flipping (count 1) is the engine's: it replays the attack.
    if (answer.count !== 0) return 'Choose one of the two';
    addLog(state, `Kept the coin flips (${choice.source}).`, me.id);
  } else if (choice.kind === 'narrowGym') {
    const p = typeof answer.target === 'number' ? me.bench[answer.target] : null;
    // No benched Pokémon: nothing to return, and the question is over.
    if (!me.bench.some(Boolean)) {
      addLog(state, `${choice.source}: no benched Pokémon.`, me.id);
      delete state.pendingChoice;
      return null;
    }
    // Scoop-Up Block (the opponent's): a Pokémon with damage counters can't go into the hand; with none that can, it's over.
    const toHand = !choice.discard && !choice.toDeck;
    if (toHand && me.bench.every((q) => !q || scoopUpBlocked(state, me, q))) {
      addLog(state, `${choice.source}: Scoop-Up Block keeps every Benched Pokémon in play.`, me.id);
      delete state.pendingChoice;
      return null;
    }
    if (!p) return 'Choose one of your benched Pokémon';
    const blocked = toHand ? scoopUpBlocked(state, me, p) : null;
    if (blocked) return blocked;
    if (choice.discard) toDiscard(me, ...cardsOf(p));
    else if (choice.toDeck) [me.deck, state.rngState] = shuffle([...me.deck, ...cardsOf(p)], state.rngState);
    else me.hand.push(...cardsOf(p));
    me.bench[answer.target as number] = null;
    addLog(state, `${name(p.card)} and all cards attached to it ${choice.discard ? 'were discarded' : choice.toDeck ? 'were shuffled into the deck' : 'returned to the hand'} (${choice.source}).`, me.id);
    // Giant Stump: again while there are more than its limit.
    if (choice.limit !== undefined && me.bench.filter(Boolean).length > choice.limit) {
      state.pendingChoice = choice;
      return null;
    }
  } else if (choice.kind === 'quiz') {
    const guess = answer.count;
    if (guess === undefined || !Number.isInteger(guess) || guess < 0 || guess >= choice.lengths.length) return 'Choose a length';
    const player = state.players[opponentOfChoice(state, choice)]!;
    const right = guess === choice.answer;
    addLog(state, `Guessed ${choice.lengths[guess]}: ${name(choice.card)} is ${choice.lengths[choice.answer]}. ${right ? 'Right!' : 'Wrong.'}`, me.id);
    const winner = right ? me : player;
    const drawn = winner.deck.splice(0, choice.draw ?? 2);
    winner.hand.push(...drawn);
    addLog(state, `Drew ${drawn.length} card${drawn.length === 1 ? '' : 's'}.`, winner.id);
  } else if (choice.kind === 'sleightOfHand') {
    let moved = choice.moved;
    if (answer.cardUid !== undefined) {
      const card = me.hand.find((c) => c.uid === answer.cardUid);
      if (!card) return 'Choose a card from your hand';
      me.hand = me.hand.filter((c) => c !== card);
      me.deck.unshift(card);
      addLog(state, 'Put a card from the hand on top of the deck.', me.id);
      moved++;
      if (moved < 3 && me.hand.length) {
        state.pendingChoice = { ...choice, moved };
        return null;
      }
    }
    // Then as many basic Energy cards from the deck, shown to the opponent.
    if (moved && me.deck.some((c) => isBasicEnergy(lookupCard(state.cards, c.defId)))) {
      state.pendingChoice = { player: me.id, source: choice.source, kind: 'pickFromDeck', filter: 'basicEnergy', reveal: true, count: moved, ...(choice.afterAttack && { afterAttack: true }) };
      return null;
    }
  } else if (choice.kind === 'arrangeTop') {
    const owner = state.players[choice.deckOwner ?? choice.player]!;
    const top = owner.deck.slice(0, choice.count);
    const order = answer.order ?? [];
    if (order.length !== top.length || !top.every((c) => order.includes(c.uid))) return 'Put every card back';
    owner.deck.splice(0, top.length, ...order.map((uid) => top.find((c) => c.uid === uid)!));
    addLog(state, `Rearranged the top ${top.length} cards of ${owner === me ? 'the' : "the opponent's"} deck.`, me.id);
  } else if (choice.kind === 'fastStream') {
    // No Energy attached to the Active Pokémon, or no Benched Pokémon to move it to: nothing moves, and the question is over.
    if (!me.active?.energy.length || !me.bench.some(Boolean)) {
      addLog(state, `${choice.source}: ${me.active?.energy.length ? 'no Benched Pokémon to move an Energy card to' : 'no Energy card attached to the Active Pokémon'}.`, me.id);
      delete state.pendingChoice;
      return null;
    }
    if (!choice.energyUid) {
      if (!me.active.energy.some((e) => e.uid === answer.cardUid)) return 'Choose an Energy card attached to your Active Pokémon';
      state.pendingChoice = { ...choice, energyUid: answer.cardUid };
      return null;
    }
    const to = typeof answer.target === 'number' ? me.bench[answer.target] : null;
    if (!to) return 'Choose one of your Benched Pokémon';
    const energy = me.active.energy.find((e) => e.uid === choice.energyUid)!;
    me.active!.energy = me.active!.energy.filter((e) => e !== energy);
    to.energy.push(energy);
    addLog(state, `${choice.source}: moved ${lookupCard(state.cards, energy.defId).name} to ${lookupCard(state.cards, to.card.defId).name}.`, me.id);
  } else if (choice.kind === 'attachCard' && choice.orHand && answer.target === undefined) {
    me.hand.push(choice.card);
    addLog(state, `${choice.source}: put ${lookupCard(state.cards, choice.card.defId).name} into the hand.`, me.id);
  } else if (choice.kind === 'attachCard') {
    const p = answer.target === undefined || !attachTargets(state, choice).includes(answer.target) ? null : atTarget(attachSide(state, choice), answer.target);
    if (!p) return 'Choose one of your highlighted Pokémon';
    if (trainerEffect(choice.card.defId)?.tool) (p.attached ??= []).push({ card: choice.card, until: Number.MAX_SAFE_INTEGER, tool: true });
    // Energy Shift: the Pokémon card attached as a Special Energy card providing every type, 1 at a time.
    else if (choice.asEnergy) p.energy.push({ ...choice.card, provides: { type: 'any', amount: 1 } });
    // Battery: the Pokémon card attached as a Special Energy card providing 2 Lightning Energy.
    else if (choice.provides) p.energy.push({ ...choice.card, provides: choice.provides });
    else p.energy.push(choice.card);
    addLog(state, `Attached ${lookupCard(state.cards, choice.card.defId).name} to ${lookupCard(state.cards, p.card.defId).name}.`, me.id);
    if (choice.heal && p.damage) {
      const healed = Math.min(choice.heal, p.damage);
      p.damage -= healed;
      addLog(state, `Removed ${healed / 10} damage counter${healed === 10 ? '' : 's'} from ${lookupCard(state.cards, p.card.defId).name}.`, me.id);
    }
    if (choice.counters) {
      p.damage += 10 * choice.counters;
      addLog(state, `Put ${choice.counters} damage counters on ${lookupCard(state.cards, p.card.defId).name}.`, me.id);
    }
    if (choice.next) {
      // Bursting Up: the rest go to the Pokémon just picked. Colorful Spores: the rest to others.
      const { next } = choice;
      state.pendingChoice = next.kind === 'pickFromDeck' && next.attachSame ? { ...next, attach: false, attachTo: answer.target } : next.kind === 'pickFromDeck' && next.attachApart ? { ...next, attachedTo: [...(next.attachedTo ?? []), p.card.uid] } : next;
      return null;
    }
  } else if (choice.kind === 'removeDamage') {
    const options = healTargets(state, me, choice);
    if (options.length && (answer.target === undefined || !options.includes(answer.target))) return 'Choose one of your Pokémon with damage counters';
    const p = answer.target === undefined ? null : atTarget(me, answer.target);
    if (p && (choice.amount || choice.all)) {
      const healed = choice.all ? p.damage : Math.min(choice.amount!, p.damage);
      p.damage -= healed;
      addLog(state, `${choice.source}: healed ${healed} damage from ${lookupCard(state.cards, p.card.defId).name}.`, me.id);
      if (choice.conditions && hasSpecialCondition(p)) {
        clearSpecialConditions(p);
        addLog(state, `${choice.source}: ${lookupCard(state.cards, p.card.defId).name} has no Special Conditions.`, me.id);
      }
    } else if (p) {
      p.damage -= 10;
      addLog(state, `Removed a damage counter from ${lookupCard(state.cards, p.card.defId).name}.`, me.id);
      // More to remove (Strange Scent), while any of the player's Pokémon has damage counters.
      if ((choice.count ?? 1) > 1 && damagedTargets(me).length) {
        state.pendingChoice = { ...choice, count: choice.count! - 1 };
        return null;
      }
    }
  } else if (choice.kind === 'evolveMany') {
    if (!choice.card) {
      const picked = answer.cardUid === undefined ? undefined : me.deck.find((c) => c.uid === answer.cardUid && sporeTargets(state, choice, c).length);
      if (answer.cardUid !== undefined && !picked) return `Choose a card that evolves from one of your ${choice.names.join(' or ')}`;
      if (picked) {
        const targets = sporeTargets(state, choice, picked);
        me.deck = me.deck.filter((c) => c !== picked);
        if (targets.length > 1) {
          state.pendingChoice = { ...choice, card: picked };
          return null;
        }
        return evolveBySpore(state, me, choice, targets[0]!, picked);
      }
    } else {
      if (answer.target === undefined || !sporeTargets(state, choice, choice.card).includes(answer.target)) return `Choose one of your Pokémon that ${cardName(state, choice.card)} evolves from`;
      return evolveBySpore(state, me, choice, answer.target, choice.card);
    }
    return finishEvolveMany(state, me, choice);
  } else if (choice.kind === 'mindGames') {
    // Answered in the engine, which then plays the card (or doesn't).
    return 'Flip a coin, or let it be played';
  } else if (choice.kind === 'pickFromDiscard') {
    const options = discardOptions(state.cards, me, choice);
    const picked = options.find((c) => c.uid === answer.cardUid);
    if (!picked && options.length > 0) return 'Choose a card from your discard pile';
    if (picked) {
      me.discard = me.discard.filter((c) => c !== picked);
      me.deck.unshift(picked);
      addLog(state, `Put ${lookupCard(state.cards, picked.defId).name} on top of the deck.`, me.id);
    }
  } else {
    const options = me.deck.filter((c) => deckFilter(state.cards, choice, c, !!state.players[choice.player]?.holonVeil));
    const picked = options.find((c) => c.uid === answer.cardUid);
    // Nothing suitable in the deck: the search finds nothing.
    const benchSlot = openBenchSlot(me, state.cards, activeStadium(state)?.card);
    // (Nor is one asked for with no room on the Bench for it: with every card refused, the search could never end.)
    if (!picked && options.length > 0 && !choice.optional && !(choice.toBench && benchSlot < 0)) return 'Choose a card from your deck';
    if (picked && choice.toBench && benchSlot < 0) return 'Your Bench is full';
    if (picked) {
      me.deck = me.deck.filter((c) => c !== picked);
      // Archie: a Stage 2 Pokémon put onto the Bench gets `stage2Counters` damage counters.
      const stage2 = choice.stage2Counters && (lookupCard(state.cards, picked.defId) as PokemonCardDef).stage === 'stage2' ? 10 * choice.stage2Counters : 0;
      if (choice.toBench) me.bench[benchSlot] = { card: picked, evolvedFrom: [], damage: stage2 + 10 * (choice.benchCounters ?? 0), energy: [], playedTurn: state.turn, ...(choice.asBasic && { asBasic: true }) };
      else if (choice.toolTo !== undefined && atTarget(me, choice.toolTo) && toolRoom(state.cards, atTarget(me, choice.toolTo)!)) (atTarget(me, choice.toolTo)!.attached ??= []).push({ card: picked, until: Number.MAX_SAFE_INTEGER, tool: true });
      else if (choice.replaceLost !== undefined && atTarget(me, choice.replaceLost)) {
        // Floral Path to the Sky: the card found is a new Pokémon in its place; the old one goes to the Lost Zone with its cards.
        const p = atTarget(me, choice.replaceLost)!;
        (me.lostZone ??= []).push(...cardsOf(p));
        const fresh = newInPlay(picked, state.turn);
        if (me.active === p) me.active = fresh;
        else me.bench = me.bench.map((q) => (q === p ? fresh : q));
        addLog(state, `${choice.source}: ${lookupCard(state.cards, p.card.defId).name} and all cards attached to it went to the Lost Zone.`, me.id);
      }
      else if (choice.swapOnto !== undefined && atTarget(me, choice.swapOnto)) {
        // Charon's Choice: the new Rotom takes the old one's place, its cards and damage counters, with no Special Conditions or effects.
        const p = atTarget(me, choice.swapOnto)!;
        me.deck.push(p.card);
        p.card = picked;
        clearOnLeavingActive(p);
        clearSpecialConditions(p);
        delete p.effects;
      }
      else if (choice.attachToActive && me.active) me.active.energy.push(picked);
      else if (choice.attachTo !== undefined && atTarget(me, choice.attachTo)) atTarget(me, choice.attachTo)!.energy.push(picked);
      else if (choice.toDiscard) toDiscard(me, picked);
      else if (choice.toLostZone) (me.lostZone ??= []).push(picked);
      else if (!choice.attach && !choice.toTop && !(choice.toolMayAttach && trainerEffect(picked.defId)?.tool && !trainerEffect(picked.defId)?.hyperGear)) me.hand.push(picked);
    }
    // Rainbow Brush: the Energy card it takes the place of, attached to the Pokémon it goes to.
    const swapped = choice.tradeUid !== undefined && picked && choice.attachTo !== undefined ? atTarget(me, choice.attachTo)?.energy.find((e) => e.uid === choice.tradeUid) : undefined;
    if (swapped) atTarget(me, choice.attachTo!)!.energy = atTarget(me, choice.attachTo!)!.energy.filter((e) => e !== swapped);
    const traded = swapped ? cleanCard(swapped) : choice.tradeUid !== undefined && picked ? me.hand.find((c) => c.uid === choice.tradeUid) : undefined;
    if (traded) me.hand = me.hand.filter((c) => c !== traded);
    [me.deck, state.rngState] = shuffle(traded ? [...me.deck, traded] : me.deck, state.rngState);
    // Smooth Over: the card goes on top of the shuffled deck.
    if (picked && choice.toTop) me.deck.unshift(picked);
    const name = (c: CardInstance) => lookupCard(state.cards, c.defId).name;
    addLog(
      state,
      picked
        ? traded
          ? `Traded ${name(traded)} for ${name(picked)} from the deck.`
          : choice.toBench
            ? `Put ${name(picked)} onto the Bench.`
            : choice.attachToActive && me.active
              ? `Attached ${name(picked)} from the deck to ${lookupCard(state.cards, me.active.card.defId).name}.`
            : choice.attachTo !== undefined
              ? `Attached ${name(picked)} from the deck.`
            : choice.toTop
              ? 'Put a card on top of the deck.'
            : choice.reveal || choice.attach
              ? `${choice.attach ? 'Found' : 'Took'} ${name(picked)} ${choice.attach ? 'in' : 'from'} the deck.`
              : 'Took a card from the deck.'
        : 'Found nothing in the deck.',
      me.id,
    );
    // Messenger: then the Active Pokémon (the one that attacked) is shuffled into the deck.
    if (choice.thenShuffleActive && me.active) {
      const p = me.active;
      me.active = null;
      [me.deck, state.rngState] = shuffle([...me.deck, ...cardsOf(p)], state.rngState);
      addLog(state, `${name(p.card)} and all cards attached to it were shuffled into the deck.`, me.id);
    }
    // Quiver Dance: a card attached to the Active Pokémon, it's then healed.
    if (picked && choice.thenHeal && choice.attachToActive && me.active?.damage) {
      const healed = Math.min(choice.thenHeal, me.active.damage);
      me.active.damage -= healed;
      addLog(state, `${choice.source}: healed ${healed} damage from ${lookupCard(state.cards, me.active.card.defId).name}.`, me.id);
    }
    // Energy Glide: a card attached to the Active Pokémon, it then switches with a Benched Pokémon of the player's pick.
    if (picked && choice.thenSwitchIn && choice.attachToActive && me.bench.some(Boolean)) {
      state.pendingChoice = { player: me.id, source: choice.source, ...(choice.afterAttack && { afterAttack: true }), kind: 'switchIn' };
      return null;
    }
    // Pokémon Contest Hall: a Pokémon Tool from the deck for the Pokémon just benched.
    if (picked && choice.toBench && choice.thenTool && me.deck.some((c) => trainerEffect(c.defId)?.tool)) (state.queuedChoices ??= []).push({ player: me.id, source: choice.source, kind: 'pickFromDeck', filter: 'tool', toolTo: benchSlot, optional: true });
    // Lifting: a basic Energy card from the deck for the Pokémon just benched, once the search is done.
    if (picked && choice.toBench && choice.liftEnergy) (state.queuedChoices ??= []).push({ player: me.id, source: choice.source, kind: 'pickFromDeck', filter: 'basicEnergy', attachTo: benchSlot, optional: true, ...(choice.liftCount && { count: choice.liftCount }), ...(choice.afterAttack && { afterAttack: true }) });
    // Impersonate: the Supporter discarded, its effect is used.
    if (picked && choice.useSupporter) {
      delete state.pendingChoice;
      useSupporterEffect(state, me, state.players[opponentOfChoice(state, choice)]!, { source: choice.source, ownDiscard: true, cardUid: picked.uid, ...(choice.afterAttack && { afterAttack: true }) });
      return null;
    }
    const left = (choice.count ?? 1) - 1;
    // Mining: a Pokémon Tool found may be attached to one of the player's Pokémon, or go into the hand.
    if (picked && choice.toolMayAttach && trainerEffect(picked.defId)?.tool && !trainerEffect(picked.defId)?.hyperGear) {
      state.pendingChoice = { player: me.id, source: choice.source, afterAttack: choice.afterAttack, kind: 'attachCard', card: picked, orHand: true };
      return null;
    }
    // The next step: which Pokémon gets the card found; then the search goes on for more (Attract Current).
    if (picked && choice.attach) {
      // Colorful Spores: each card another type (`distinct`), and to another Pokémon (`attachApart`), while there's one left.
      const kind = choice.distinct === 'type' ? lookupCard(state.cards, picked.defId) : undefined;
      // Strong Charge: the next another name.
      const named = choice.distinct === 'name' ? lookupCard(state.cards, picked.defId).name : undefined;
      const more = { ...choice, count: left, ...(kind?.kind === 'energy' && { taken: [...(choice.taken ?? []), kind.energyType] }), ...(named && { taken: [...(choice.taken ?? []), named] }) };
      const room = !choice.attachApart || targetsOf(me).length - (choice.attachedTo?.length ?? 0) > 1;
      const next = left > 0 && room && me.deck.some((c) => deckFilter(state.cards, more, c, !!state.players[choice.player]?.holonVeil)) ? more : undefined;
      state.pendingChoice = { player: me.id, source: choice.source, afterAttack: choice.afterAttack, kind: 'attachCard', card: picked, ...(choice.attachOnly && { only: choice.attachOnly }), ...(choice.attachApart && { notOn: choice.attachedTo ?? [] }), ...(next && { next }), ...(choice.counters && { counters: choice.counters }) };
      return null;
    }
    // More to take (Summon Minions), while there's room and something to find.
    // Lady Outing: the next must be another type; Signs of Evolution: another name.
    const found = picked && choice.distinct ? lookupCard(state.cards, picked.defId) : undefined;
    const key = found && (choice.distinct === 'type' ? (found.kind === 'energy' ? found.energyType : found.kind === 'pokemon' ? found.type : undefined) : found.name);
    const more = { ...choice, count: left, ...(key && { taken: [...(choice.taken ?? []), key] }), ...(picked && choice.toBench && { benched: true }) };
    if (picked && left > 0 && (!choice.toBench || openBenchSlot(me, state.cards, activeStadium(state)?.card) >= 0) && me.deck.some((c) => deckFilter(state.cards, more, c, !!state.players[choice.player]?.holonVeil))) {
      state.pendingChoice = more;
      return null;
    }
    // Erika's Maids: the cards traded go from the hand into the deck.
    const away = me.hand.filter((c) => choice.tradeAway?.includes(c.uid));
    if (away.length) {
      me.hand = me.hand.filter((c) => !away.includes(c));
      [me.deck, state.rngState] = shuffle([...me.deck, ...away], state.rngState);
      addLog(state, `Shuffled ${away.length} card${away.length === 1 ? '' : 's'} from the hand into the deck.`, me.id);
    }
    // Strike and Run: with any Pokémon put onto the Bench, the player may switch their Active Pokémon with a Benched one.
    if (choice.thenMaySwitch && (choice.benched || (picked && choice.toBench)) && me.bench.some(Boolean)) {
      state.pendingChoice = { player: me.id, source: choice.source, ...(choice.afterAttack && { afterAttack: true }), kind: 'switchIn', optional: true };
      return null;
    }
    // Challenge!: then the other player searches.
    if (choice.then) {
      delete state.pendingChoice;
      challengeSearch(state, state.players[choice.then]!, choice.source);
      return null;
    }
    // Gift: then the other player may make the same search.
    if (choice.thenSame) {
      const { thenSame, count: _, thenCount, ...same } = choice;
      state.pendingChoice = { ...same, player: thenSame, ...(thenCount && { count: thenCount }) };
      return null;
    }
  }
  delete state.pendingChoice;
  return null;
}
