// Fates Collide (xy10) attack effects, by card id and attack name: the ones the shared wordings (ex-templates.ts) and the
// word-for-word reprints (bw-reprints.ts) don't play.
// Coil's 60 more is Crystal Laser's (`nextTurnMore`, before Weakness and Resistance, on the attacking player's next turn);
// Crystal Ray is Time Circle's for Evolved Pokémon, damage only (`evolvedDamageProof`, attacks.ts); Plasmagic moves damage
// counters as Damagriiigus does (countersMoved); Metal Rain is Rock Blast's (the same Pokémon any number of times), Rapid
// Blaster Moonlight Slash's Energy (cards providing Metal, Rainbow Energy too); Cacophony is Doom Desire's (`delayed`, with
// `discard`: the Pokémon and its cards discarded, not Knocked Out); Endgame's 2 more Prize cards are Moon Skip's (`megaPrizes`,
// engine.ts' takePrizes); Toss and Turn is Dream Waltz's (`whileAsleep`); Covet is Push Aside's (`oppHandTrainer` to the bottom).
// From the text, to confirm with the user: Hide a Berry's card goes on the bottom of the deck after the 2 drawn (none with an
// empty hand); Invite Out's Benched Pokémon is picked before the coin; Psystorm counts the Energy provided (Double Colorless 2)
// on every Pokémon in play, both players'; Crystal Ray's Evolution Pokémon are Evolved Pokémon in play (Mega Evolution and BREAK
// too); Burning Icicles' Fire Energy is any Energy providing Fire (Rainbow Energy too), its 2 Benched Pokémon picked before the
// attack (all there are if fewer); Plasmagic moves up to 2 counters from each of the player's Pokémon (1 from one that has
// only 1), all of them to the opponent's Active Pokémon (nothing moves while it's protected from the attack's effects);
// Suppression's "any Energy" counts Energy cards; Balloon Bomb discards from the opponent's deck; the Link attacks look for a
// Pokémon of the name (any variant) on the Bench, each adding up (Link Fusion with all three: 180 more); Diamond Gift's 2 Energy
// cards are any kind (all there are if fewer) and its Fighting Pokémon is picked before the attack; Aura Break reads the
// Defending Pokémon's types as they are; Veil of Darkness discards any number (none too), then draws as many; Endgame's 2 more
// Prize cards are for a Mega Evolution Pokémon (Primal Reversion too) its damage Knocks Out; Dark Mountain counts Supporter cards
// among the 2 discarded (all there are if fewer); Bone Drop's Pokémon has an Ability (a working one or not; not an Ancient
// Trait); Metal Rain and Rapid Blaster count Energy cards providing Metal; Fight Alone counts every Pokémon in play, Active and
// Benched; Mist Purge's Special Energy is any Special Energy card, its healing after the damage; Dragon Trail counts basic
// Lightning Energy cards; Turmoil Strike needs damage counters on the Pokémon as the attack begins; Cacophony's Pokémon is
// discarded only if it's still the opponent's Active Pokémon at the end of their next turn (benching or evolving ends it, as
// Doom Desire); Powerful Gain's 30 is healed after the damage; Magical Symphony's Benched Pokémon is picked before the attack;
// Cleaning Up's Tool is picked by the attacking player (θ Double: either one); Covet's card is any card.
import { type AttackContext, type AttackEffect, type AttackSituation, type ChoiceSpec } from '../attacks.js';
import { hasType, isBasicEnergy, lookupCard, namesMatch, type CardLibrary, type EnergyType } from '../cards.js';
import { afflictBetweenTurns, counts, discardTool, energyPool, heldTools, isSpecialEnergy, type CardInstance, type InPlayPokemon, type Target } from '../engine.js';
import { pokemonPower } from '../powers.js';
import { toDiscard, countersMoved, inPlayDef, pokemonName } from '../status.js';
import { benchedSlots, discardOwn, energyCardOf, inPlay, lure } from './common.js';
import { putCounters } from './ex2.js';
import { trainerEffect } from './index.js';
import { healUpTo } from './si1.js';

/** Energy cards attached providing `type` (Rainbow Energy too): Metal Rain, Rapid Blaster. */
const typedOn = (cards: CardLibrary, p: InPlayPokemon, type: EnergyType) =>
  p.energy.filter((e) => !e.provides && lookupCard(cards, e.defId).kind === 'energy' && (energyCardOf(cards, e, type) || energyPool({ ...p, energy: [e] }, cards).some((x) => counts(x, type))));

/** The opponent's Pokémon picked by an `opponentPokemon` question: damage with Weakness and Resistance to the Active one only. */
function snipeChosen(ctx: AttackContext, amount: number) {
  const t = ctx.choices.oppTarget;
  if (t === undefined) return ctx.log('There was no Pokémon to choose.');
  if (t === 'active') ctx.hit(amount);
  else if (ctx.opp.bench[t]) ctx.damageBenched(ctx.opp, t, amount);
}

/** The opponent's Pokémon that fit, as the targets of an `opponentPokemon` question. */
const oppTargets = (s: Pick<AttackSituation, 'defender' | 'opponentBench'>, fits: (p: InPlayPokemon) => boolean): Target[] => [
  ...(fits(s.defender) ? (['active'] as const) : []),
  ...benchedSlots(s.opponentBench).filter((i) => fits(s.opponentBench[i]!)),
];

/** Link attacks: more for each name of theirs on the player's Bench. */
const linked = (base: number, more: [string, number][]): AttackEffect => ({
  run(ctx) {
    const benched = (name: string) => ctx.me.bench.some((p) => p && namesMatch(inPlayDef(ctx.state.cards, p).name, name));
    ctx.hit(base + more.reduce((n, [name, plus]) => n + (benched(name) ? plus : 0), 0));
  },
});

/** Discard any number of Energy providing `type` from the attacker (`ownEnergyUpTo`), then `then` with the cards discarded. */
const discardTyped = (type: EnergyType, prompt: string, more: (s: AttackSituation, n: number) => ChoiceSpec[], then: (ctx: AttackContext, gone: CardInstance[]) => void): AttackEffect => ({
  choices(s, c): ChoiceSpec[] {
    const options = typedOn(s.cards, s.attacker, type);
    if (!options.length) return [];
    return [{ kind: 'ownEnergyUpTo', options, prompt }, ...more(s, c.energyUids?.length ?? 0)];
  },
  run(ctx) {
    const gone = typedOn(ctx.state.cards, ctx.attacker, type).filter((e) => ctx.choices.energyUids?.includes(e.uid));
    if (gone.length) discardOwn(ctx, gone);
    then(ctx, gone);
  },
});

/** An ability of the Pokémon (not an Ancient Trait): Bone Drop. */
const hasAbility = (p: InPlayPokemon) => !!pokemonPower(p)?.ability;

export const XY10: Record<string, Record<string, AttackEffect>> = {
  // Shuckle – Hide a Berry: 2 cards drawn, then a card from the hand on the bottom of the deck.
  'xy10-1': {
    'Hide a Berry': {
      run(ctx) {
        ctx.draw(2);
        if (ctx.me.hand.length) ctx.pend({ source: 'Hide a Berry', kind: 'handToDeck', bottom: true });
      },
    },
  },
  // Serperior – Coil: its attacks do 60 more to the opponent's Active Pokémon during the player's next turn.
  'xy10-7': {
    Coil: {
      run(ctx) {
        ctx.hit(40);
        (ctx.attacker.effects ??= {}).nextTurnMore = { amount: 60, turn: ctx.turn + 2 };
        ctx.log(`${ctx.attackerDef.name}'s attacks do 60 more damage during your next turn.`);
      },
    },
  },
  // Fennekin – Invite Out: heads, one of the opponent's Benched Pokémon switched in.
  'xy10-11': {
    'Invite Out': {
      choices: lure.choices,
      run(ctx) {
        if (ctx.choices.benchSlot === undefined) return ctx.log('Your opponent has no Benched Pokémon.');
        if (!ctx.flip()) return ctx.log('Invite Out did nothing.');
        ctx.switchDefender(ctx.choices.benchSlot, { protectedToo: true });
      },
    },
  },
  // Delphox – Psystorm: 20 for each Energy attached to every Pokémon in play.
  'xy10-13': {
    Psystorm: { run: (ctx) => void ctx.hit(20 * [...inPlay(ctx.me), ...inPlay(ctx.opp)].reduce((n, p) => n + energyPool(p, ctx.state.cards).length, 0)) },
  },
  // Glaceon-EX – Crystal Ray: no damage to it from the attacks of Evolved Pokémon during the opponent's next turn.
  'xy10-20': {
    'Crystal Ray': {
      run(ctx) {
        ctx.hit(70);
        (ctx.attacker.effects ??= {}).evolvedDamageProof = ctx.turn + 1;
        ctx.log(`Damage done to ${ctx.attackerDef.name} by attacks from Evolution Pokémon is prevented during your opponent's next turn.`);
      },
    },
  },
  // White Kyurem – Burning Icicles: with any Fire Energy attached, 20 to 2 of the opponent's Benched Pokémon.
  'xy10-21': {
    'Burning Icicles': {
      choices(s): ChoiceSpec[] {
        const options = benchedSlots(s.opponentBench);
        return options.length && energyPool(s.attacker, s.cards).some((e) => counts(e, 'fire')) ? [{ kind: 'opponentBenchMany', count: 2, options, prompt: "Burning Icicles: choose 2 of your opponent's Benched Pokémon to do 20 damage to" }] : [];
      },
      run(ctx) {
        ctx.hit(40);
        if (!energyPool(ctx.attacker, ctx.state.cards).some((e) => counts(e, 'fire'))) return;
        for (const slot of new Set(ctx.choices.benchSlots ?? [])) if (slot >= 0 && ctx.opp.bench[slot]) ctx.damageBenched(ctx.opp, slot, 20);
      },
    },
  },
  // Rotom – Energy Extract: a basic Energy card from the deck onto it. Plasmagic: 2 damage counters from each of the player's
  // Pokémon moved to the opponent's Active Pokémon.
  'xy10-24': {
    'Energy Extract': {
      run(ctx) {
        if (ctx.me.deck.length) ctx.pend({ kind: 'pickFromDeck', source: 'Energy Extract', filter: 'basicEnergy', attachToActive: true, optional: true });
      },
    },
    Plasmagic: {
      run(ctx) {
        const from = inPlay(ctx.me).filter((p) => p.damage >= 10);
        if (!from.length) return ctx.log('Plasmagic: none of your Pokémon have damage counters.');
        ctx.affectDefender(() => {
          let moved = 0;
          for (const p of from) {
            const n = 10 * Math.min(2, Math.floor(p.damage / 10));
            p.damage -= n;
            countersMoved(ctx.state, p, n);
            moved += n;
          }
          ctx.opp.active!.damage += moved;
          ctx.log(`Moved ${moved / 10} damage counter${moved === 10 ? '' : 's'} to ${pokemonName(ctx.state, ctx.opp.active!)}.`);
        });
      },
    },
  },
  // Alakazam-EX – Suppression: 3 damage counters on each of the opponent's Pokémon with any Energy attached.
  'xy10-25': {
    Suppression: {
      run(ctx) {
        const hit = inPlay(ctx.opp).filter((p) => p.energy.some((e) => !e.provides));
        if (!hit.length) return ctx.log("Suppression: none of your opponent's Pokémon have Energy attached.");
        for (const p of hit) putCounters(ctx, ctx.opp, p, 3);
      },
    },
  },
  // Weezing – Balloon Bomb: 2 coins, the top 2 cards of the opponent's deck discarded for each heads. Thick Liquid: both Active
  // Pokémon Confused and Poisoned.
  'xy10-28': {
    'Balloon Bomb': {
      run(ctx) {
        const heads = ctx.flips(2);
        if (!heads) return ctx.log('Balloon Bomb did nothing.');
        const top = ctx.opp.deck.splice(0, 2 * heads);
        toDiscard(ctx.opp, ...top);
        ctx.log(top.length ? `Discarded ${top.map((c) => lookupCard(ctx.state.cards, c.defId).name).join(', ')} from the top of the deck.` : 'The deck is empty.', ctx.opp.id);
      },
    },
    'Thick Liquid': {
      run(ctx) {
        ctx.hit(80);
        ctx.inflict('confused');
        ctx.inflict('poisoned');
        afflictBetweenTurns(ctx.state, ctx.me.id, ctx.attacker, 'confused');
        afflictBetweenTurns(ctx.state, ctx.me.id, ctx.attacker, 'poisoned');
      },
    },
  },
  // Solosis – Mini Link, Duosion – Double Link, Reuniclus – Link Fusion: more for each of the names on the player's Bench.
  'xy10-33': { 'Mini Link': linked(10, [['Solosis', 30]]) },
  'xy10-34': { 'Double Link': linked(10, [['Solosis', 30], ['Duosion', 60]]) },
  'xy10-35': { 'Link Fusion': linked(10, [['Solosis', 30], ['Duosion', 60], ['Reuniclus', 90]]) },
  // Carbink BREAK – Diamond Gift: 2 Energy cards from the discard pile onto one of the player's Fighting Pokémon.
  'xy10-51': {
    'Diamond Gift': {
      choices(s): ChoiceSpec[] {
        const energy = s.ownDiscard.filter((c) => lookupCard(s.cards, c.defId).kind === 'energy');
        const fighting = [...(hasType(inPlayDef(s.cards, s.attacker), 'fighting') ? (['active'] as const) : []), ...benchedSlots(s.ownBench).filter((i) => hasType(inPlayDef(s.cards, s.ownBench[i]!), 'fighting'))];
        const n = Math.min(2, energy.length);
        if (!n || !fighting.length) return [];
        return [
          { kind: 'ownDiscard', min: n, max: n, options: energy, prompt: `Diamond Gift: choose ${n} Energy card${n === 1 ? '' : 's'} from your discard pile` },
          { kind: 'ownPokemon', options: fighting, prompt: 'Diamond Gift: choose one of your Fighting Pokémon to attach them to' },
        ];
      },
      run(ctx) {
        ctx.hit(20);
        const t = ctx.choices.ownTarget ?? 'active';
        const to = t === 'active' ? ctx.me.active : ctx.me.bench[t];
        const picked = ctx.me.discard.filter((c) => ctx.choices.discardUids?.includes(c.uid) && lookupCard(ctx.state.cards, c.defId).kind === 'energy').slice(0, 2);
        if (!to || !picked.length || !hasType(inPlayDef(ctx.state.cards, to), 'fighting')) return;
        ctx.me.discard = ctx.me.discard.filter((c) => !picked.includes(c));
        to.energy.push(...picked);
        ctx.log(`Attached ${picked.map((c) => lookupCard(ctx.state.cards, c.defId).name).join(', ')} from the discard pile to ${pokemonName(ctx.state, to)}.`);
      },
    },
  },
  // Zygarde – Aura Break: a Darkness or Fairy Defending Pokémon can't attack during the opponent's next turn.
  'xy10-52': {
    'Aura Break': {
      run(ctx) {
        ctx.hit(70);
        if (!hasType(ctx.defenderDef, 'darkness') && !hasType(ctx.defenderDef, 'fairy')) return;
        ctx.affectDefender((e) => {
          e.noAttack = ctx.turn + 1;
          ctx.log(`${ctx.defenderDef.name} can't attack during your opponent's next turn.`, ctx.opp.id);
        });
      },
    },
  },
  // Umbreon-EX – Veil of Darkness: any number of cards discarded from the hand, then as many drawn. Endgame: 2 more Prize
  // cards for a Mega Evolution Pokémon its damage Knocks Out.
  'xy10-55': {
    'Veil of Darkness': {
      run(ctx) {
        ctx.hit(20);
        if (ctx.me.hand.length) ctx.pend({ source: 'Veil of Darkness', kind: 'discardDraw', discarded: 0 });
      },
    },
    Endgame: {
      run(ctx) {
        (ctx.attacker.effects ??= {}).megaPrizes = ctx.turn;
        ctx.hit(70);
      },
    },
  },
  // Tyranitar – Dark Mountain: the top 2 cards of the player's deck discarded, 50 more for each Supporter card among them.
  'xy10-56': {
    'Dark Mountain': {
      run(ctx) {
        const top = ctx.me.deck.splice(0, 2);
        toDiscard(ctx.me, ...top);
        if (top.length) ctx.log(`Discarded ${top.map((c) => lookupCard(ctx.state.cards, c.defId).name).join(', ')} from the top of the deck.`);
        const supporters = top.filter((c) => lookupCard(ctx.state.cards, c.defId).kind === 'trainer' && !!trainerEffect(c.defId)?.supporter).length;
        ctx.hit(150 + 50 * supporters);
      },
    },
  },
  // Mandibuzz – Bone Drop: 60 to one of the opponent's Pokémon with an Ability.
  'xy10-58': {
    'Bone Drop': {
      choices(s): ChoiceSpec[] {
        const options = oppTargets(s, hasAbility);
        return options.length ? [{ kind: 'opponentPokemon', options, prompt: "Bone Drop: choose one of your opponent's Pokémon that has an Ability to do 60 damage to" }] : [];
      },
      run: (ctx) => snipeChosen(ctx, 60),
    },
  },
  // Bronzong BREAK – Metal Rain: any number of Metal Energy discarded, 30 for each to the opponent's Pokémon picked (the same any number of times), no Weakness or Resistance.
  'xy10-62': {
    'Metal Rain': discardTyped(
      'metal',
      'Metal Rain: choose any Metal Energy attached to Bronzong BREAK to discard',
      (s, n) => (n ? [{ kind: 'opponentBenchMany', count: n, options: [-1, ...benchedSlots(s.opponentBench)], repeat: true, prompt: `Choose ${n} of your opponent's Pokémon (the same one again if you like) to do 30 damage to each time` }] : []),
      (ctx, gone) => {
        if (!gone.length) return ctx.log('Metal Rain did nothing.');
        const picks: Target[] = (ctx.choices.benchSlots ?? []).slice(0, gone.length).map((s) => (s === -1 ? 'active' : s));
        for (const t of new Set(picks)) {
          const damage = 30 * picks.filter((p) => p === t).length;
          if (t === 'active') ctx.hit(damage, { weakness: false, resistance: false });
          else if (ctx.opp.bench[t]) ctx.damageBenched(ctx.opp, t, damage);
        }
      },
    ),
  },
  // Lucario – Fight Alone: 60 more for each Pokémon fewer the player has in play than the opponent.
  'xy10-63': {
    'Fight Alone': { run: (ctx) => void ctx.hit(30 + 60 * Math.max(0, inPlay(ctx.opp).length - inPlay(ctx.me).length)) },
  },
  // Genesect-EX – Rapid Blaster: any number of Metal Energy discarded, 20 more for each.
  'xy10-64': {
    'Rapid Blaster': discardTyped('metal', 'Rapid Blaster: choose any Metal Energy attached to Genesect-EX to discard (20 more damage for each)', () => [], (ctx, gone) => void ctx.hit(100 + 20 * gone.length)),
  },
  // M Altaria-EX – Mist Purge: with any Special Energy attached, 30 more and 30 healed from each of the player's Pokémon.
  'xy10-69': {
    'Mist Purge': {
      run(ctx) {
        const special = ctx.attacker.energy.some((e) => isSpecialEnergy(ctx.state.cards, e));
        ctx.hit(special ? 130 : 100);
        if (special) for (const p of inPlay(ctx.me)) healUpTo(ctx, ctx.me, p, 30);
      },
    },
  },
  // Kingdra-EX – Dragon Trail: 30 more for each basic Lightning Energy attached.
  'xy10-73': {
    'Dragon Trail': {
      run: (ctx) => void ctx.hit(60 + 30 * ctx.attacker.energy.filter((e) => !e.provides && isBasicEnergy(lookupCard(ctx.state.cards, e.defId)) && (lookupCard(ctx.state.cards, e.defId) as { energyType?: string }).energyType === 'lightning').length),
    },
  },
  // Meowth – Turmoil Strike: 50 to one of the opponent's Pokémon with damage counters on it.
  'xy10-74': {
    'Turmoil Strike': {
      choices(s): ChoiceSpec[] {
        const options = oppTargets(s, (p) => p.damage > 0);
        return options.length ? [{ kind: 'opponentPokemon', options, prompt: "Turmoil Strike: choose one of your opponent's Pokémon with damage counters on it to do 50 damage to" }] : [];
      },
      run: (ctx) => snipeChosen(ctx, 50),
    },
  },
  // Snorlax – Toss and Turn: usable while Asleep; 90 more if it is.
  'xy10-77': { 'Toss and Turn': { whileAsleep: true, run: (ctx) => void ctx.hit(ctx.attacker.condition === 'asleep' ? 120 : 30) } },
  // Exploud – Cacophony: at the end of the opponent's next turn, the Defending Pokémon and its cards discarded.
  'xy10-82': {
    Cacophony: {
      run(ctx) {
        ctx.affectDefender((e) => {
          e.delayed = { turn: ctx.turn + 1, discard: true };
          ctx.log(`At the end of your opponent's next turn, ${ctx.defenderDef.name} and all cards attached to it will be discarded.`, ctx.opp.id);
        });
      },
    },
  },
  // Altaria-EX – Powerful Gain: healed this turn, 60 more and 30 healed from it.
  'xy10-83': {
    'Powerful Gain': {
      run(ctx) {
        const healed = ctx.attacker.healedTurn === ctx.turn;
        ctx.hit(healed ? 90 : 30);
        if (healed) healUpTo(ctx, ctx.me, ctx.attacker, 30);
      },
    },
  },
  // Audino-EX – Do the Wave: 10 more for each of the player's Benched Pokémon.
  'xy10-84': { 'Do the Wave': { run: (ctx) => void ctx.hit(60 + 10 * benchedSlots(ctx.me.bench).length) } },
  // M Audino-EX – Magical Symphony: with a Supporter played from the hand this turn, 50 to one of the opponent's Benched Pokémon.
  'xy10-85': {
    'Magical Symphony': {
      choices(s): ChoiceSpec[] {
        const options = benchedSlots(s.opponentBench);
        return options.length ? [{ kind: 'opponentBench', options, prompt: "Magical Symphony: choose one of your opponent's Benched Pokémon to do 50 damage to (if you played a Supporter card this turn)" }] : [];
      },
      run(ctx) {
        ctx.hit(110);
        const slot = ctx.choices.benchSlot;
        if (ctx.me.supporterTurn === ctx.turn && slot !== undefined && ctx.opp.bench[slot]) ctx.damageBenched(ctx.opp, slot, 50);
      },
    },
  },
  // Minccino – Cleaning Up: a Pokémon Tool card on one of the opponent's Pokémon discarded.
  'xy10-86': {
    'Cleaning Up': {
      choices(s, c): ChoiceSpec[] {
        const options = oppTargets(s, (p) => heldTools(s.cards, p).length > 0);
        if (!options.length) return [];
        const specs: ChoiceSpec[] = [{ kind: 'opponentPokemon', options, prompt: "Cleaning Up: choose one of your opponent's Pokémon to discard a Pokémon Tool card from" }];
        const p = c.oppTarget === undefined ? undefined : c.oppTarget === 'active' ? s.defender : s.opponentBench[c.oppTarget];
        const tools = p ? heldTools(s.cards, p) : [];
        if (tools.length > 1) specs.push({ kind: 'amount', options: tools.map((_, i) => i), labels: tools.map((t) => t.name), prompt: 'Cleaning Up: which Pokémon Tool?' });
        return specs;
      },
      run(ctx) {
        const t = ctx.choices.oppTarget;
        const p = t === undefined ? undefined : t === 'active' ? ctx.opp.active : ctx.opp.bench[t];
        const tools = p ? heldTools(ctx.state.cards, p) : [];
        const tool = tools[ctx.choices.amount ?? 0] ?? tools[0];
        if (!p || !tool) return ctx.log('Cleaning Up did nothing.');
        if (!ctx.canAffect(ctx.opp, p)) return;
        discardTool(ctx.state, ctx.opp, p, tool.tool.card.uid);
        ctx.log(`Discarded ${tool.name} from ${pokemonName(ctx.state, p)}.`, ctx.opp.id);
      },
    },
  },
  // Power Memory – All Cells Burn (Zygarde-EX's attack from the Pokémon Tool): 3 Energy discarded, an amount.
  'xy10-108': { 'All Cells Burn': { discard: { count: 3, amount: true }, run: (ctx) => void ctx.hit(200) } },
  // Cinccino – Covet: the opponent's hand shown, and a card of it put on the bottom of their deck.
  'xy10-88': {
    Covet: {
      run(ctx) {
        if (ctx.handGuarded()) return;
        ctx.log(`Your opponent's hand: ${ctx.opp.hand.map((c) => lookupCard(ctx.state.cards, c.defId).name).join(', ') || 'no cards'}.`);
        if (ctx.opp.hand.length) ctx.pend({ source: 'Covet', kind: 'oppHandTrainer', any: true, place: 'bottom' });
      },
    },
  },
};
