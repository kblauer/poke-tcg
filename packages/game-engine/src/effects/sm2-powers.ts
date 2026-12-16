// Guardians Rising (sm2) Abilities, by card id. Every Ability is a kind of its own (agreed: ABILITY). Victory Star is Noble
// Victories Victini's; Slush Rush is Plasma Storm Crobat's Night Sight; Shady Move is Expedition Gengar's Chaos Move (as
// Cresselia LV.X's Full Moon Dance, any time during the turn); Armor and Bulletproof are Rock Body's (`damageReduction`, after
// Weakness and Resistance, any attack's); Steelworker is Fight Song's (`allyMore`, each one adding up); Roadblock is
// Dittobolic (`benchLimit` 4: the smaller number with Sky Field); Flower Shield is Sweet Veil (Fairy Energy provided: Rainbow
// Energy too); Bloodthirsty Eyes is Bright Look's question; Daunting Pose is Sand Veil for damage (`dauntingPose`), and (the
// user's, 2026-12-15) no damage counters put on the player's Benched Pokémon by the opponent's attacks, nor put on or moved to
// them by the opponent's Abilities, every way (status.ts' withBenchGuard: questions, direct counters, moved ones; older
// Poké-Powers and Poké-Bodies, and Trainer cards, aren't stopped); Aero Trail is Bust In's question (`moveAttached` with
// `switchAfter`); Comatose is Boo-Hoo's Asleep, from its own Energy attached from the hand. The set's alternate prints play as
// their first prints (bw-reprints.ts), Decidueye-GX's Feather Arrow as Sun & Moon's; Tapu Koko-GX's reprint the promo SM33,
// which plays as sm2-47 (SMP_REPRINTS, smp.ts), and are played here.
// Agreed with the user (2026-12-15), from the text: Hot Poison, Fresh Egg and Rake It In ask as the Pokémon evolves from the hand
// (`mayUse`), Fresh Egg only with damage on the Active Pokémon and Rake It In only with cards in the deck; Aero Trail and the
// Bench Abilities (Vital Dance, Wonder Tag) work only as the Basic Pokémon is put onto the Bench from the hand, Aero Trail
// moving basic Lightning Energy cards one at a time from the player's other Pokémon (none moved: no switch); Vital Dance's
// 2 basic Energy cards and Wonder Tag's Supporter are shown, the player may find none; Schooling swaps the top card for a
// Wishiwashi-GX from the hand, keeping everything on it (as Stance Change), once a turn for each Wishiwashi; Geotech System's
// Psychic or Metal Energy card is basic or Special (energyCardOf), onto the Active Pokémon, once a turn for each Metagross-GX;
// Feather Arrow's 2 counters go on one Pokémon, once a turn for each Decidueye-GX; Comatose works only while the Pokémon is
// the Active one, whatever Energy card is attached from the hand.
import { isBasicEnergy, isPokemonCard, lookupCard, namesMatch } from '../cards.js';
import { afflictBetweenTurns, isEnergyCardOf, type CardInstance } from '../engine.js';
import { attachBlocked, type PowerEffect, type PowerSituation } from '../powers.js';
import { evolvedFromHand, pokemonName } from '../status.js';
import { BW3_POWERS } from './bw3-powers.js';
import { BW8_POWERS } from './bw8-powers.js';
import { ABILITY, energyCardOf, inPlay, onEvolveMay, targetOf } from './common.js';
import { ECARD1_POWERS } from './ecard1-powers.js';

/** The Wishiwashi-GX cards in the hand (Schooling). */
const schoolInHand = (s: Pick<PowerSituation, 'me' | 'cards'>) =>
  s.me.hand.filter((c) => {
    const d = lookupCard(s.cards, c.defId);
    return isPokemonCard(d) && namesMatch(d.name, 'Wishiwashi-GX');
  });

/** The Psychic or Metal Energy cards in the discard pile, basic or Special (Geotech System). */
const geotechCards = (s: Pick<PowerSituation, 'me' | 'cards'>) =>
  s.me.discard.filter((c: CardInstance) => lookupCard(s.cards, c.defId).kind === 'energy' && (energyCardOf(s.cards, c, 'psychic') || energyCardOf(s.cards, c, 'metal')));

/** Played from the hand onto the Bench (not evolving): the Bench Abilities' moment. */
const benchedFromHand = (owner: { bench: unknown[] }, pokemon: { evolvedFrom: unknown[] }) => !pokemon.evolvedFrom.length && owner.bench.includes(pokemon);

const VICTINI = BW3_POWERS['bw3-14']!;

// Shady Move: once a turn, a damage counter moved from any Pokémon in play to another (Chaos Move's questions).
const SHADY_MOVE: PowerEffect = {
  ...ECARD1_POWERS['ecard1-13']!,
  ...ABILITY,
  blocked(s) {
    const all = [...inPlay(s.me), ...inPlay(s.opp)];
    return all.some((p) => p.damage >= 10) && all.length > 1 ? null : 'No Pokémon in play has damage counters to move';
  },
};

// Tapu Koko-GX – Aero Trail: benched from the hand, basic Lightning Energy cards may move to it from the player's other
// Pokémon; if any do, it's switched with the Active Pokémon.
const AERO_TRAIL: PowerEffect = {
  ...ABILITY,
  onPlayFromHand(state, owner, pokemon) {
    if (!benchedFromHand(owner, pokemon)) return;
    const others = inPlay(owner).filter((p) => p !== pokemon);
    if (!others.some((p) => p.energy.some((e) => !e.provides && isBasicEnergy(lookupCard(state.cards, e.defId)) && isEnergyCardOf(e, state.cards, 'lightning')))) return;
    state.pendingChoice = { player: owner.id, source: 'Aero Trail', kind: 'moveAttached', target: targetOf(owner, pokemon), type: 'lightning', switchAfter: true };
  },
};

// Tapu Lele-GX – Wonder Tag: benched from the hand, a Supporter card from the deck may go into the hand, shown.
const WONDER_TAG: PowerEffect = {
  ...ABILITY,
  onPlayFromHand(state, owner, pokemon) {
    if (benchedFromHand(owner, pokemon) && owner.deck.length) state.pendingChoice = { player: owner.id, source: 'Wonder Tag', kind: 'pickFromDeck', filter: 'supporter', reveal: true, optional: true };
  },
};

// Lycanroc-GX – Bloodthirsty Eyes: evolving from the hand, one of the opponent's Benched Pokémon (the player's pick) may be switched in.
const BLOODTHIRSTY_EYES: PowerEffect = {
  ...ABILITY,
  onPlayFromHand(state, owner, pokemon) {
    const opp = state.players[state.playerOrder.find((id) => id !== owner.id)!]!;
    if (evolvedFromHand(pokemon) && opp.bench.some(Boolean)) state.pendingChoice = { player: owner.id, source: 'Bloodthirsty Eyes', kind: 'mayUse', power: 'brightLook', target: targetOf(owner, pokemon) };
  },
};

// Metagross-GX – Geotech System: once a turn, a Psychic or Metal Energy card from the discard pile onto the Active Pokémon.
const GEOTECH_SYSTEM: PowerEffect = {
  ...ABILITY,
  oncePerTurn: true,
  blocked: (s) => (!s.me.active ? 'You have no Active Pokémon' : geotechCards(s).length ? null : 'No Psychic or Metal Energy cards in your discard pile'),
  choices: (s) => [{ kind: 'discardCard', field: 'cardUid', options: geotechCards(s), prompt: 'Choose a Psychic or Metal Energy card from your discard pile' }],
  use(ctx) {
    const card = ctx.me.discard.find((c) => c.uid === ctx.choices.cardUid);
    const active = ctx.me.active;
    if (!card || !active) return;
    const blocked = attachBlocked(ctx.state.cards, [ctx.me, ctx.opp], active, card);
    if (blocked) return ctx.log(blocked);
    ctx.me.discard = ctx.me.discard.filter((c) => c !== card);
    active.energy.push(card);
    ctx.log(`Geotech System: attached ${lookupCard(ctx.state.cards, card.defId).name} to ${pokemonName(ctx.state, active)}.`);
  },
};

export const SM2_POWERS: Record<string, PowerEffect> = {
  // Golisopod – Armor: 30 less damage from attacks.
  'sm2-9': { ...ABILITY, damageReduction: 30 },
  // Victini – Victory Star: as Noble Victories Victini's.
  'sm2-10': VICTINI,
  // Chandelure – Shady Move.
  'sm2-13': SHADY_MOVE,
  // Salazzle – Hot Poison: evolving from the hand, the opponent's Active Pokémon may be left Burned and Poisoned.
  'sm2-16': { ...ABILITY, ...onEvolveMay('hotPoison', 'Hot Poison') },
  // Alolan Sandslash – Slush Rush: as Plasma Storm Crobat's Night Sight (once a turn, a card drawn).
  'sm2-20': BW8_POWERS['bw8-55']!,
  // Wishiwashi – Schooling: once a turn, a Wishiwashi-GX from the hand takes its place, keeping everything on it.
  'sm2-37': {
    ...ABILITY,
    oncePerTurn: true,
    blocked: (s) => (schoolInHand(s).length ? null : 'You have no Wishiwashi-GX in your hand'),
    choices: (s) => [{ kind: 'handCard', field: 'cardUid', options: schoolInHand(s), prompt: 'Choose a Wishiwashi-GX to switch with' }],
    use(ctx) {
      const card = ctx.me.hand.find((c) => c.uid === ctx.choices.cardUid);
      if (!card) return;
      const old = ctx.source.card;
      ctx.me.hand = [...ctx.me.hand.filter((c) => c !== card), old];
      ctx.source.card = card;
      ctx.log(`Schooling: switched ${lookupCard(ctx.state.cards, old.defId).name} with ${lookupCard(ctx.state.cards, card.defId).name} from the hand.`);
    },
  },
  'sm2-47': AERO_TRAIL,
  // Oricorio – Vital Dance: benched from the hand, up to 2 basic Energy cards from the deck may go into the hand, shown.
  'sm2-55': {
    ...ABILITY,
    onPlayFromHand(state, owner, pokemon) {
      if (benchedFromHand(owner, pokemon) && owner.deck.length) state.pendingChoice = { player: owner.id, source: 'Vital Dance', kind: 'pickFromDeck', filter: 'basicEnergy', count: 2, reveal: true, optional: true };
    },
  },
  // Dhelmise – Steelworker: the player's Metal Pokémon's attacks do 10 more to the opponent's Active Pokémon.
  'sm2-59': { ...ABILITY, allyMore: { amount: 10, type: 'metal' } },
  'sm2-60': WONDER_TAG,
  // Machoke – Daunting Pose: no damage or damage counters from the opponent on the player's Benched Pokémon.
  'sm2-64': { ...ABILITY, dauntingPose: true },
  // Sudowoodo – Roadblock: the opponent's Bench holds 4.
  'sm2-66': { ...ABILITY, dittobolic: true },
  'sm2-74': BLOODTHIRSTY_EYES,
  'sm2-85': GEOTECH_SYSTEM,
  // Comfey – Flower Shield: the player's Pokémon with Fairy Energy attached have no Special Conditions (Sweet Veil).
  'sm2-93': { ...ABILITY, sweetVeil: 'fairy' },
  // Jangmo-o – Bulletproof: 10 less damage from attacks.
  'sm2-98': { ...ABILITY, damageReduction: 10 },
  // Blissey – Fresh Egg: evolving from the hand, 80 damage may be healed from the Active Pokémon.
  'sm2-102': {
    ...ABILITY,
    onPlayFromHand(state, owner, pokemon) {
      if (evolvedFromHand(pokemon) && owner.active?.damage) state.pendingChoice = { player: owner.id, source: 'Fresh Egg', kind: 'mayUse', power: 'freshEgg', target: targetOf(owner, pokemon) };
    },
  },
  // Bewear – Rake It In: evolving from the hand, 3 cards may be drawn.
  'sm2-113': {
    ...ABILITY,
    onPlayFromHand(state, owner, pokemon) {
      if (evolvedFromHand(pokemon) && owner.deck.length) state.pendingChoice = { player: owner.id, source: 'Rake It In', kind: 'mayUse', power: 'rakeItIn', target: targetOf(owner, pokemon) };
    },
  },
  // Komala – Comatose: as the Active Pokémon, an Energy attached to it from the hand makes it Asleep.
  'sm2-114': {
    ...ABILITY,
    onEnergyFromHand(state, owner, pokemon) {
      if (owner.active !== pokemon) return;
      afflictBetweenTurns(state, owner.id, pokemon, 'asleep');
    },
  },
  // Tapu Koko-GX's alternate prints reprint the promo SM33 (as sm2-47 does; bw-reprints.ts), which plays as sm2-47: played here.
  'sm2-135': AERO_TRAIL,
  'sm2-153': AERO_TRAIL,
};
