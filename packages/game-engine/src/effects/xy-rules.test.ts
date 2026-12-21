import { describe, expect, it } from 'vitest';
import type { CardDef, CardLibrary } from '../cards.js';
import { applyAction, baseUid, getPlayerView, inPlayDef, usableAttacks, type GameState, type InPlayPokemon } from '../index.js';
import { cpuFor, runCpu } from '../cpu/index.js';
import { act, C, CARDS, duel, F, id, mon, W } from './test-kit.js';

// Generation 6's shared rules (README: Generation 6, issue #300 step 2): Mega Evolution, Pokémon BREAK, the Ancient Traits
// and the XY era's first-turn rule.
const ash = (s: GameState) => s.players.ash!;
const misty = (s: GameState) => s.players.misty!;

const CARD_DEFS: CardDef[] = [
  mon('xyt-ex', 'Mawile-EX', C, 120, [['Tackle', [C], 20]], { pokemonEX: true }),
  mon('xyt-mega', 'M Mawile-EX', C, 190, [['Big Bite', [C], 100]], { stage: 'mega', evolvesFrom: 'Mawile-EX', pokemonEX: true }),
  mon('xyt-mawile', 'Mawile', C, 70, [['Bite', [C], 10]]),
  mon('xyt-gren', 'Greninja', W, 130, [['Mist Slash', [W], 50]], { stage: 'stage2', evolvesFrom: 'Frogadier', weakness: { type: 'grass', multiplier: 2 }, retreatCost: 1 }),
  mon('xyt-break', 'Greninja BREAK', W, 170, [['Giant Shuriken', [W], 60]], { stage: 'break', evolvesFrom: 'Greninja', weakness: null, retreatCost: 0 }),
  mon('xyt-barrier', 'Kyogre', W, 100, [['Splash', [W], 10]], { trait: 'omegaBarrier' }),
  mon('xyt-barrage', 'Diancie', C, 100, [['Jab', [C], 20]], { trait: 'omegaBarrage' }),
  mon('xyt-growth', 'Xerneas', C, 100, [['Jab', [C], 20]], { trait: 'alphaGrowth' }),
  mon('xyt-recovery', 'Florges', C, 100, [['Jab', [C], 20]], { trait: 'alphaRecovery' }),
  mon('xyt-plus', 'Groudon', C, 100, [['Quake', [C], 200]], { trait: 'deltaPlus' }),
  mon('xyt-wild', 'Rayquaza', C, 100, [['Jab', [C], 20]], { trait: 'deltaWild' }),
  mon('xyt-fire', 'Ponyta', F, 100, [['Ember', [F], 50]]),
  mon('xyt-delta', 'Charmeleon', F, 90, [['Slash', [F], 30]], { stage: 'stage1', evolvesFrom: 'Charmander', trait: 'deltaEvolution' }),
  mon('xyt-plain1', 'Charmeleon', F, 90, [['Slash', [F], 30]], { stage: 'stage1', evolvesFrom: 'Charmander' }),
];
const LIB: CardLibrary = { ...CARDS, ...Object.fromEntries(CARD_DEFS.map((d) => [d.id, d])) };

let n = 0;
const put = (defId: string, energy: string[] = []): InPlayPokemon => ({ card: { uid: `${defId}#${n++}`, defId }, evolvedFrom: [], damage: 0, energy: energy.map((e) => ({ uid: `${e}#${n++}`, defId: e })), playedTurn: 0 });
const hand = (s: GameState, player: string, defId: string) => {
  const card = { uid: `${defId}#${n++}`, defId };
  s.players[player]!.hand.push(card);
  return card.uid;
};
/** Ash's `attacker` against Misty's `defender` (card ids), on Ash's turn 3, with empty hands. */
function game(attacker: string, defender: string, opts: { energy?: string[]; bench?: string[]; oppBench?: string[] } = {}): GameState {
  const s = duel('charmander', 'charmander');
  s.cards = LIB;
  ash(s).hand = [];
  misty(s).hand = [];
  ash(s).active = put(attacker, opts.energy);
  misty(s).active = put(defender);
  (opts.bench ?? []).forEach((d, i) => (ash(s).bench[i] = put(d)));
  (opts.oppBench ?? []).forEach((d, i) => (misty(s).bench[i] = put(d)));
  return s;
}
const evolve = (s: GameState, defId: string, target: 'active' | number = 'active') => applyAction(s, 'ash', { type: 'EVOLVE', cardUid: hand(s, 'ash', defId), target });

describe('Mega Evolution', () => {
  it('evolves a Pokémon-EX and ends the turn, damage kept; never a Pokémon of another name', () => {
    const s = game('xyt-ex', 'xyt-mawile');
    ash(s).active!.damage = 30;
    const after = evolve(s, 'xyt-mega');
    expect(after.ok).toBe(true);
    if (!after.ok) return;
    expect(after.state.currentPlayer).toBe('misty');
    expect(ash(after.state).active!.damage).toBe(30);
    expect(after.state.log!.map((l) => l.text)).toContain('M Mawile-EX: Mega Evolution ends the turn.');
    expect(evolve(game('xyt-mawile', 'xyt-mawile'), 'xyt-mega').ok).toBe(false);
  });

  it('keeps the usual limits: not the turn its Pokémon-EX was played', () => {
    const s = game('xyt-ex', 'xyt-mawile');
    ash(s).active!.playedTurn = s.turn;
    expect(evolve(s, 'xyt-mega').ok).toBe(false);
  });
});

describe('Pokémon BREAK', () => {
  it("keeps its previous Evolution's attacks, Weakness and Retreat Cost, its own HP and name; the turn goes on", () => {
    const s = game('xyt-gren', 'xyt-mawile');
    const done = evolve(s, 'xyt-break');
    expect(done.ok).toBe(true);
    if (!done.ok) return;
    expect(done.state.currentPlayer).toBe('ash');
    const p = ash(done.state).active!;
    const d = inPlayDef(done.state.cards, p);
    expect([d.name, d.hp, d.weakness, d.retreatCost]).toEqual(['Greninja BREAK', 170, { type: 'grass', multiplier: 2 }, 1]);
    expect(usableAttacks(p, done.state.cards).map((a) => a.attack.name)).toEqual(['Giant Shuriken', 'Mist Slash']);
  });
});

describe('Ancient Traits', () => {
  it('Δ Evolution: evolves a Pokémon the turn it was played; an ordinary card still can\'t', () => {
    const s = game('charmander', 'xyt-mawile');
    ash(s).active!.card.defId = id('charmander');
    ash(s).active!.playedTurn = s.turn;
    expect(evolve(s, 'xyt-delta').ok).toBe(true);
    expect(evolve(s, 'xyt-plain1').ok).toBe(false);
  });

  it("Ω Barrier: the opponent's Trainer card can't choose it (Gust of Wind)", () => {
    const s = game('xyt-mawile', 'xyt-mawile', { oppBench: ['xyt-barrier', 'xyt-mawile'] });
    const gust = () => hand(s, 'ash', id('gustofwind'));
    expect(applyAction(s, 'ash', { type: 'PLAY_TRAINER', cardUid: gust(), choices: { oppTarget: 0 } }).ok).toBe(false);
    expect(applyAction(s, 'ash', { type: 'PLAY_TRAINER', cardUid: gust(), choices: { oppTarget: 1 } }).ok).toBe(true);
  });

  it('Ω Barrage: attacks twice, nothing else between, then the turn ends', () => {
    const s = game('xyt-barrage', 'xyt-ex', { energy: ['water'] });
    hand(s, 'ash', id('potionBW'));
    let after = act(s, 'ash', { type: 'ATTACK', attackIndex: 0 });
    expect(after.currentPlayer).toBe('ash');
    expect(applyAction(after, 'ash', { type: 'PLAY_TRAINER', cardUid: ash(after).hand[0]!.uid, choices: {} }).ok).toBe(false);
    after = act(after, 'ash', { type: 'ATTACK', attackIndex: 0 });
    expect(misty(after).active!.damage).toBe(40);
    expect(after.currentPlayer).toBe('misty');
  });

  it('α Growth: a second Energy card from the hand to it, never to another', () => {
    const s = game('xyt-growth', 'xyt-mawile', { bench: ['xyt-mawile'] });
    const [a, b, c] = [hand(s, 'ash', 'water'), hand(s, 'ash', 'water'), hand(s, 'ash', 'water')];
    const once = act(s, 'ash', { type: 'ATTACH_ENERGY', cardUid: a, target: 'active' });
    expect(applyAction(once, 'ash', { type: 'ATTACH_ENERGY', cardUid: b, target: 0 }).ok).toBe(false);
    const twice = act(once, 'ash', { type: 'ATTACH_ENERGY', cardUid: b, target: 'active' });
    expect(ash(twice).active!.energy).toHaveLength(2);
    expect(applyAction(twice, 'ash', { type: 'ATTACH_ENERGY', cardUid: c, target: 'active' }).ok).toBe(false);
    // The board offers the second (view.secondAttach), only before it's taken.
    expect(getPlayerView(s, 'ash').secondAttach).toBeNull();
    expect(getPlayerView(once, 'ash').secondAttach).toBe(baseUid(ash(once).active!));
    expect(getPlayerView(twice, 'ash').secondAttach).toBeNull();
  });

  it('α Recovery: healed twice as much (Potion: 60)', () => {
    const s = game('xyt-recovery', 'xyt-mawile');
    ash(s).active!.damage = 80;
    const after = act(s, 'ash', { type: 'PLAY_TRAINER', cardUid: hand(s, 'ash', id('potionBW')), choices: { target: 'active' } });
    expect(ash(after).active!.damage).toBe(20);
  });

  it("Δ Plus: 1 more Prize card for a Pokémon its attack Knocks Out", () => {
    const s = game('xyt-plus', 'xyt-mawile', { energy: ['water'], oppBench: ['xyt-mawile'] });
    const prizes = ash(s).prizes.length;
    expect(ash(act(s, 'ash', { type: 'ATTACK', attackIndex: 0 })).prizes.length).toBe(prizes - 2);
  });

  it("Δ Wild: 20 less from the opponent's Fire Pokémon, not from a Colorless one", () => {
    const fire = act(game('xyt-fire', 'xyt-wild', { energy: ['fire'] }), 'ash', { type: 'ATTACK', attackIndex: 0 });
    expect(misty(fire).active!.damage).toBe(30);
    const plain = act(game('xyt-barrage', 'xyt-wild', { energy: ['fire'] }), 'ash', { type: 'ATTACK', attackIndex: 0 });
    expect(misty(plain).active!.damage).toBe(20);
  });
});

describe("the XY era's first turn", () => {
  it('the first player may play a Supporter on turn 1 under Gen 6 rules, not otherwise; attacking still not', () => {
    const turnOne = (rules: GameState['rules']) => {
      const s = game('xyt-mawile', 'xyt-mawile', { energy: ['water'] });
      Object.assign(s, { turn: 1, rules });
      return s;
    };
    const juniper = (s: GameState) => applyAction(s, 'ash', { type: 'PLAY_TRAINER', cardUid: hand(s, 'ash', id('juniper')), choices: {} });
    expect(juniper(turnOne([{ kind: 'xyFirstTurn' }])).ok).toBe(true);
    expect(juniper(turnOne([])).ok).toBe(false);
    expect(applyAction(turnOne([{ kind: 'xyFirstTurn' }]), 'ash', { type: 'ATTACK', attackIndex: 0 }).ok).toBe(false);
  });
});

describe('the CPUs and Mega Evolution', () => {
  it('Mega Evolve whenever they can, in place of attacking or ending the turn, every difficulty', () => {
    for (const difficulty of ['passive', 'trainer', 'gymLeader'] as const) {
      for (const energy of [[], ['water']]) {
        const s = game('xyt-ex', 'xyt-mawile', { energy });
        const mega = hand(s, 'ash', 'xyt-mega');
        const { actions } = runCpu(s, 'ash', cpuFor(difficulty));
        expect(actions.at(-1), difficulty).toEqual({ type: 'EVOLVE', cardUid: mega, target: 'active' });
        expect(actions.some((a) => a.type === 'ATTACK'), difficulty).toBe(false);
      }
    }
  });
});
