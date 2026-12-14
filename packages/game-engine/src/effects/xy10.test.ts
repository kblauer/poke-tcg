import { describe, expect, it } from 'vitest';
import { usableAttacks } from '../attacks.js';
import { type CardDef, type EnergyType, type PokemonCardDef } from '../cards.js';
import { applyAction, type GameState, type InPlayPokemon, type PlayerState } from '../index.js';
import { powerError } from '../powers.js';
import { baseUid } from '../status.js';
import { act, attack, C, duel, endTurn, FI, flips, G, L, mon, P, settles, W } from './test-kit.js';

// Fates Collide (README: Generation 6): its attacks, Abilities and Trainers. The cards are set up here (not in test-kit's
// BY_NAME): `setup` puts them into a duel's library.
const D: EnergyType = 'darkness';
const M: EnergyType = 'metal';
const ash = (s: GameState) => s.players.ash!;
const misty = (s: GameState) => s.players.misty!;

const LIB: Record<string, CardDef> = {};
const def = <T extends CardDef>(d: T) => ((LIB[d.id] = d), d);
const trainer = (id: string, name: string, extra: object = {}) => def({ id, kind: 'trainer', name, imageUrl: null, text: '', ...extra });
const power = (name: string) => ({ power: { name, text: '' } });

const shuckle = def(mon('xy10-1', 'Shuckle', G, 80, [['Hide a Berry', [C], 0]]));
const serperior = def(mon('xy10-7', 'Serperior', G, 140, [['Coil', [C], 40], ['Slashing Strike', [C], 80]], { stage: 'stage2' }));
const braixen = def(mon('xy10-12', 'Braixen', 'fire', 80, [['Destructive Flame', [C], 20]], { stage: 'stage1' }));
const fennekin = def(mon('xy10-11', 'Fennekin', 'fire', 50, [['Invite Out', [C], 0]]));
const delphox = def(mon('xy10-13', 'Delphox', 'fire', 140, [['Flickering Flames', [C], 40], ['Psystorm', [C], 20]], { stage: 'stage2' }));
const glaceon = def(mon('xy10-20', 'Glaceon-EX', W, 170, [['Second Bite', [C], 20], ['Crystal Ray', [C], 70]], { pokemonEX: true }));
const kyurem = def(mon('xy10-21', 'White Kyurem', W, 130, [['Burning Icicles', [C], 40]]));
const rotom = def(mon('xy10-24', 'Rotom', L, 70, [['Energy Extract', [C], 0], ['Plasmagic', [C], 0]]));
const alakazam = def(mon('xy10-25', 'Alakazam-EX', P, 160, [['Suppression', [C], 0]], { pokemonEX: true, ...power('Kinesis') }));
const mAlakazam = def(mon('xy10-26', 'M Alakazam-EX', P, 210, [['Zen Force', [C], 10]], { stage: 'mega', evolvesFrom: 'Alakazam-EX', pokemonEX: true }));
const weezing = def(mon('xy10-28', 'Weezing', P, 110, [['Balloon Bomb', [C], 0], ['Thick Liquid', [C], 80]], { stage: 'stage1' }));
const mew = def(mon('xy10-29', 'Mew', P, 50, [['Encounter', [C], 0]], power('Memories of Dawn')));
const reuniclus = def(mon('xy10-35', 'Reuniclus', P, 90, [['Link Fusion', [C], 10]], { stage: 'stage2' }));
const solosis = def(mon('xy10-33', 'Solosis', P, 30, [['Mini Link', [C], 10]]));
const regirock = def(mon('xy10-43', 'Regirock-EX', FI, 180, [['Bedrock Press', [C], 100]], { pokemonEX: true, ...power('Regi Power') }));
const carbinkKeeper = def(mon('xy10-49', 'Carbink', FI, 80, [], power('Energy Keeper')));
const carbinkGuard = def(mon('xy10-50', 'Carbink', FI, 90, [['Power Gem', [C], 40]], power('Safeguard')));
const carbinkBreak = def(mon('xy10-51', 'Carbink BREAK', FI, 110, [['Diamond Gift', [C], 20]], { stage: 'break', evolvesFrom: 'Carbink' }));
const zygarde = def(mon('xy10-52', 'Zygarde', FI, 90, [['Lookout', [C], 0], ['Aura Break', [C], 70]]));
const zygardeEX = def(mon('xy10-54a', 'Zygarde-EX', FI, 190, [["Land's Pulse", [C], 20]], { pokemonEX: true }));
const umbreon = def(mon('xy10-55', 'Umbreon-EX', D, 170, [['Veil of Darkness', [C], 20], ['Endgame', [C], 70]], { pokemonEX: true }));
const tyranitar = def(mon('xy10-56', 'Tyranitar', D, 160, [['Dark Mountain', [C], 150]], { stage: 'stage2', evolvesFrom: 'Pupitar', ...power('Raging Roar') }));
const pupitar = def(mon('test-pupitar', 'Pupitar', FI, 80, [], { stage: 'stage1' }));
const mandibuzz = def(mon('xy10-58', 'Mandibuzz', D, 110, [['Bone Drop', [C], 0]], { stage: 'stage1' }));
const bronzong = def(mon('xy10-61', 'Bronzong', M, 100, [], { stage: 'stage1', ...power('Metal Fortress') }));
const bronzongBreak = def(mon('xy10-62', 'Bronzong BREAK', M, 130, [['Metal Rain', [C], 0]], { stage: 'break', evolvesFrom: 'Bronzong' }));
const lucario = def(mon('xy10-63', 'Lucario', M, 110, [['Vacuum Wave', [C], 50], ['Fight Alone', [C], 30]], { stage: 'stage1' }));
const genesect = def(mon('xy10-64', 'Genesect-EX', M, 180, [['Rapid Blaster', [C], 100]], { pokemonEX: true, ...power('Drive Change') }));
const mAltaria = def(mon('xy10-69', 'M Altaria-EX', 'fairy', 220, [['Mist Purge', [C], 100]], { stage: 'mega', evolvesFrom: 'Altaria-EX', pokemonEX: true }));
const diancie = def(mon('xy10-72', 'Diancie-EX', 'fairy', 150, [], { pokemonEX: true, ...power('Sparkle Veil') }));
const kingdra = def(mon('xy10-73', 'Kingdra-EX', 'dragon', 170, [['Big Storm', [C], 20], ['Dragon Trail', [C], 60]], { pokemonEX: true }));
const meowth = def(mon('xy10-74', 'Meowth', C, 70, [['Turmoil Strike', [C], 0]]));
const snorlax = def(mon('xy10-77', 'Snorlax', C, 140, [['Toss and Turn', [C], 30]]));
const lugia = def(mon('xy10-78', 'Lugia', C, 120, [], power('Pressure')));
const exploud = def(mon('xy10-82', 'Exploud', C, 140, [['Ambush', [C], 80], ['Cacophony', [C], 0]], { stage: 'stage2' }));
const altaria = def(mon('xy10-83', 'Altaria-EX', C, 170, [['Powerful Gain', [C], 30]], { pokemonEX: true }));
const mAudino = def(mon('xy10-85', 'M Audino-EX', C, 220, [['Magical Symphony', [C], 110]], { stage: 'mega', evolvesFrom: 'Audino-EX', pokemonEX: true }));
const minccino = def(mon('xy10-86', 'Minccino', C, 60, [['Cleaning Up', [C], 0]]));
const cinccino = def(mon('xy10-88', 'Cinccino', C, 90, [['Covet', [C], 0]], { stage: 'stage1' }));
const mothim = def(mon('xy10-4', 'Mothim', G, 90, [], { stage: 'stage1', ...power('Wormadam First') }));
const wormadam = def(mon('xy10-3', 'Wormadam', G, 120, [], { stage: 'stage1' }));
const omastar = def(mon('xy10-18', 'Omastar', W, 120, [], { stage: 'stage1', ...power('Restoring Beam') }));
const omanyte = def(mon('xy10-17', 'Omanyte', W, 80, [], { restored: true }));
const omastarBreak = def(mon('xy10-19', 'Omastar BREAK', W, 140, [], { stage: 'break', evolvesFrom: 'Omastar', ...power('Dangerous Tentacle') }));
const barbaracle = def(mon('xy10-23', 'Barbaracle', W, 100, [], { stage: 'stage1', ...power('Hand Block') }));
const plain = def(mon('test-plain', 'Plain', C, 300, [['Plain Hit', [C], 50]]));
const fighter = def(mon('test-fighter', 'Fighter', FI, 300, [['Punch', [C], 50]]));
const evolved = def(mon('test-evolved', 'Evolved', C, 300, [['Plain Hit', [C], 50]], { stage: 'stage1', evolvesFrom: 'Plain' }));
const pokeEX = def(mon('test-ex', 'Big-EX', C, 300, [['EX Hit', [C], 50]], { pokemonEX: true }));
const megaMon = def(mon('test-mega', 'M Big-EX', C, 60, [], { stage: 'mega', evolvesFrom: 'Big-EX', pokemonEX: true }));
const darkMon = def(mon('test-dark', 'Darkmon', D, 300, [['Dark Hit', [C], 50]]));
for (const t of [D, M, 'fairy'] as const) def({ id: t, kind: 'energy', name: `${t[0]!.toUpperCase()}${t.slice(1)} Energy`, imageUrl: null, energyType: t });
const special = def({ id: 'test-special', kind: 'energy', name: 'Double Colorless Energy', imageUrl: null, energyType: C, amount: 2, basic: false });
const toolCard = trainer('test-tool', 'Some Tool');
const stadiumCard = trainer('xy7-73', 'Faded Town');
const bentSpoon = trainer('xy10-93', 'Bent Spoon');
const chaosTower = trainer('xy10-94', 'Chaos Tower');
const energyPouch = trainer('xy10-97', 'Energy Pouch');
const energyReset = trainer('xy10-98', 'Energy Reset');
const fairyDrop = trainer('xy10-99', 'Fairy Drop');
const excavation = trainer('xy10-101', 'Fossil Excavation Kit');
const helix = trainer('xy10-102', 'Helix Fossil Omanyte');
const lass = trainer('xy10-103', "Lass's Special");
const megaCatcher = trainer('xy10-104', 'Mega Catcher');
const powerMemory = trainer('xy10-108', 'Power Memory');
const handiwork = trainer('xy10-112', "Team Rocket's Handiwork");
const spiritLink = trainer('xy10-90', 'Alakazam Spirit Link');

let n = 0;
const card = (d: CardDef | { id: string }) => ({ uid: `${d.id}-${n++}`, defId: d.id });
const poke = (d: PokemonCardDef, energy: string[] = []): InPlayPokemon => ({ card: card(d), evolvedFrom: [], damage: 0, energy: energy.map((e) => ({ uid: `${e}-${n++}`, defId: e })), playedTurn: 0 });
function setup(attacker: PokemonCardDef, defender: PokemonCardDef, opts: { energy?: string[]; bench?: PokemonCardDef[]; oppBench?: PokemonCardDef[] } = {}): GameState {
  const s = duel('charmander', 'charmander');
  s.cards = { ...s.cards, ...LIB };
  ash(s).active = poke(attacker, opts.energy);
  misty(s).active = poke(defender);
  (opts.bench ?? []).forEach((d, i) => (ash(s).bench[i] = poke(d)));
  (opts.oppBench ?? []).forEach((d, i) => (misty(s).bench[i] = poke(d)));
  ash(s).turnStartActive = baseUid(ash(s).active!);
  return s;
}
const hand = (p: PlayerState, d: CardDef | { id: string }) => {
  const c = card(d);
  p.hand.push(c);
  return c.uid;
};
const tool = (p: InPlayPokemon, d: CardDef) => (p.attached ??= []).push({ card: card(d), until: Number.MAX_SAFE_INTEGER, tool: true });
const play = (s: GameState, cardUid: string, choices = {}, player = 'ash') => act(s, player, { type: 'PLAY_TRAINER', cardUid, choices });
const use = (s: GameState, source: 'active' | number, choices = {}) => act(s, 'ash', { type: 'USE_POWER', source, choices });
const answer = (s: GameState, a: object, player = 'ash') => act(s, player, { type: 'RESOLVE_CHOICE', ...a });
const error = (res: ReturnType<typeof applyAction>) => (res.ok ? '' : res.error);
const powerSit = (s: GameState, source: 'active' | number) => ({ me: ash(s), opp: misty(s), counts: { deck: ash(s).deck.length, prizes: 6, oppDeck: misty(s).deck.length, oppHand: misty(s).hand.length, oppPrizes: 6 }, source, cards: s.cards, turn: s.turn, stadium: s.stadium?.card ?? null });

describe('attacks', () => {
  it('Hide a Berry: 2 cards drawn, then one from the hand on the bottom of the deck', () => {
    const s = setup(shuckle, plain, { energy: ['grass'] });
    ash(s).hand = [];
    ash(s).deck.unshift(card({ id: 'water' }), card({ id: 'fire' }));
    let after = attack(s, 0);
    expect([ash(after).hand.length, after.pendingChoice?.kind]).toEqual([2, 'handToDeck']);
    const bottom = ash(after).hand[0]!.uid;
    after = answer(after, { cardUid: bottom });
    expect(ash(after).deck.at(-1)!.uid).toBe(bottom);
  });

  it('Coil: 60 more during the attacker\'s next turn', () => {
    let after = attack(setup(serperior, plain, { energy: ['grass'] }), 0);
    after = endTurn(after, 'misty');
    expect(misty(attack(after, 1)).active!.damage).toBe(40 + 80 + 60);
  });

  it('Invite Out: heads switches in the Benched Pokémon picked; tails, nothing', () => {
    const s = setup(fennekin, plain, { energy: ['fire'], oppBench: [evolved] });
    expect(misty(attack(flips(s, true), 0, { benchSlot: 0 })).active!.card.defId).toBe('test-evolved');
    expect(misty(attack(flips(s, false), 0, { benchSlot: 0 })).active!.card.defId).toBe('test-plain');
  });

  it('Psystorm: 20 for each Energy on every Pokémon in play', () => {
    const s = setup(delphox, plain, { energy: ['fire', 'test-special'], bench: [plain] });
    misty(s).active!.energy = [card({ id: 'water' })];
    ash(s).bench[0]!.energy = [card({ id: 'fire' })];
    expect(misty(attack(s, 1)).active!.damage).toBe(20 * 5);
  });

  it('Crystal Ray: no damage from Evolved Pokémon next turn, Basic Pokémon\'s still', () => {
    const after = attack(setup(glaceon, evolved, { energy: ['water'] }), 1);
    misty(after).active!.evolvedFrom = [card(plain)];
    misty(after).active!.energy = [card({ id: 'water' })];
    expect(ash(attack(after, 0, {}, 'misty')).active!.damage).toBe(0);
    const basic = attack(setup(glaceon, plain, { energy: ['water'] }), 1);
    misty(basic).active!.energy = [card({ id: 'water' })];
    expect(ash(attack(basic, 0, {}, 'misty')).active!.damage).toBe(50);
  });

  it('Burning Icicles: 20 to 2 Benched Pokémon only with Fire Energy attached', () => {
    const s = setup(kyurem, plain, { energy: ['water', 'fire'], oppBench: [plain, plain, plain] });
    const after = attack(s, 0, { benchSlots: [0, 2] });
    expect(misty(after).bench.slice(0, 3).map((p) => p!.damage)).toEqual([20, 0, 20]);
    const cold = setup(kyurem, plain, { energy: ['water'], oppBench: [plain, plain] });
    expect(misty(attack(cold, 0, { benchSlots: [0, 1] })).bench.slice(0, 2).map((p) => p!.damage)).toEqual([0, 0]);
  });

  it('Energy Extract and Plasmagic', () => {
    const s = setup(rotom, plain, { energy: ['lightning'], bench: [plain, plain] });
    ash(s).deck.unshift(card({ id: 'water' }));
    let after = attack(s, 0);
    if (after.pendingChoice) after = answer(after, { cardUid: ash(after).deck.find((c) => c.defId === 'water')!.uid });
    expect(ash(after).active!.energy.length).toBe(2);
    ash(s).active!.damage = 30;
    ash(s).bench[0]!.damage = 10;
    const moved = attack(s, 1);
    expect([ash(moved).active!.damage, ash(moved).bench[0]!.damage, misty(moved).active!.damage]).toEqual([10, 0, 30]);
  });

  it('Suppression: 3 damage counters on each of the opponent\'s Pokémon with Energy attached', () => {
    const s = setup(alakazam, plain, { energy: ['psychic'], oppBench: [plain, plain] });
    misty(s).active!.energy = [card({ id: 'water' })];
    misty(s).bench[1]!.energy = [card({ id: 'water' })];
    const after = attack(s, 0);
    expect([misty(after).active!.damage, misty(after).bench[0]!.damage, misty(after).bench[1]!.damage]).toEqual([30, 0, 30]);
  });

  it('Balloon Bomb and Thick Liquid', () => {
    const s = setup(weezing, plain, { energy: ['psychic'] });
    const discard = misty(s).discard.length;
    expect(misty(attack(flips(s, true, true), 0)).discard.length).toBe(discard + 4);
    const after = attack(s, 1);
    expect([misty(after).active!.condition, !!misty(after).active!.poison, ash(after).active!.condition, !!ash(after).active!.poison]).toEqual(['confused', true, 'confused', true]);
  });

  it('Link Fusion: each name on the Bench adds up', () => {
    expect(misty(attack(setup(reuniclus, plain, { energy: ['psychic'], bench: [solosis, reuniclus] }), 0)).active!.damage).toBe(10 + 30 + 90);
  });

  it('Diamond Gift: 2 Energy cards from the discard pile onto a Fighting Pokémon', () => {
    const s = setup(carbinkBreak, plain, { energy: ['fighting'], bench: [fighter] });
    ash(s).discard.push(card({ id: 'fighting' }), card(special));
    const after = attack(s, 0, { discardUids: ash(s).discard.map((c) => c.uid), ownTarget: 0 });
    expect(ash(after).bench[0]!.energy.length).toBe(2);
  });

  it('Aura Break: a Darkness Defending Pokémon can\'t attack next turn', () => {
    const after = attack(setup(zygarde, darkMon, { energy: ['fighting'] }), 1);
    expect(misty(after).active!.effects?.noAttack).toBe(after.turn);
    expect(misty(attack(setup(zygarde, plain, { energy: ['fighting'] }), 1)).active!.effects?.noAttack).toBeUndefined();
  });

  it('Veil of Darkness: cards discarded, then as many drawn', () => {
    const s = setup(umbreon, plain, { energy: ['darkness'] });
    ash(s).hand = [card({ id: 'water' }), card({ id: 'fire' })];
    expect(attack(s, 0).pendingChoice?.kind).toBe('discardDraw');
    expect(settles(attack(s, 0)).length).toBeGreaterThan(0);
  });

  it('Endgame: 2 more Prize cards for a Mega Evolution Pokémon it Knocks Out', () => {
    const s = setup(umbreon, megaMon, { energy: ['darkness'] });
    misty(s).active!.evolvedFrom = [card(pokeEX)];
    misty(s).bench[0] = poke(plain);
    const prizes = ash(s).prizes.length;
    expect(ash(attack(s, 1)).prizes.length).toBe(prizes - 4);
  });

  it('Dark Mountain: 50 more for each Supporter card among the top 2', () => {
    const s = setup(tyranitar, plain, { energy: ['darkness'] });
    const ids = [card({ id: 'xy10-103' }), card({ id: 'water' })];
    ash(s).deck.unshift(...ids);
    expect(misty(attack(s, 0)).active!.damage).toBe(200);
  });

  it('Bone Drop: 60 to a Pokémon with an Ability only', () => {
    const s = setup(mandibuzz, plain, { energy: ['darkness'], oppBench: [plain, lugia] });
    expect(misty(attack(s, 0, { oppTarget: 1 })).bench[1]!.damage).toBe(60);
    expect(error(applyAction(s, 'ash', { type: 'ATTACK', attackIndex: 0, choices: { oppTarget: 0 } }))).toBeTruthy();
  });

  it('Metal Rain: 30 for each Metal Energy discarded, no Weakness or Resistance', () => {
    const s = setup(bronzongBreak, plain, { energy: ['metal', 'metal', 'water'], oppBench: [plain] });
    const metals = ash(s).active!.energy.filter((e) => e.defId === 'metal').map((e) => e.uid);
    const after = attack(s, 0, { energyUids: metals, benchSlots: [-1, 0] });
    expect([misty(after).active!.damage, misty(after).bench[0]!.damage, ash(after).active!.energy.length]).toEqual([30, 30, 1]);
  });

  it('Fight Alone: 60 more for each Pokémon fewer', () => {
    expect(misty(attack(setup(lucario, plain, { energy: ['metal'], oppBench: [plain, plain] }), 1)).active!.damage).toBe(30 + 120);
  });

  it('Rapid Blaster: 20 more for each Metal Energy discarded', () => {
    const s = setup(genesect, plain, { energy: ['metal', 'metal', 'metal'] });
    const two = ash(s).active!.energy.slice(0, 2).map((e) => e.uid);
    expect(misty(attack(s, 0, { energyUids: two })).active!.damage).toBe(140);
  });

  it('Mist Purge: 30 more and 30 healed from each of the player\'s Pokémon with a Special Energy', () => {
    const s = setup(mAltaria, plain, { energy: ['test-special'], bench: [plain] });
    ash(s).bench[0]!.damage = 50;
    const after = attack(s, 0);
    expect([misty(after).active!.damage, ash(after).bench[0]!.damage]).toEqual([130, 20]);
  });

  it('Dragon Trail: 30 more for each basic Lightning Energy', () => {
    expect(misty(attack(setup(kingdra, plain, { energy: ['lightning', 'lightning', 'water'] }), 1)).active!.damage).toBe(120);
  });

  it('Turmoil Strike: 50 to a damaged Pokémon only', () => {
    const s = setup(meowth, plain, { energy: ['water'], oppBench: [plain] });
    misty(s).bench[0]!.damage = 10;
    expect(misty(attack(s, 0, { oppTarget: 0 })).bench[0]!.damage).toBe(60);
    expect(error(applyAction(s, 'ash', { type: 'ATTACK', attackIndex: 0, choices: { oppTarget: 'active' } }))).toBeTruthy();
  });

  it('Toss and Turn: usable while Asleep, 90 more if so', () => {
    const s = setup(snorlax, plain, { energy: ['water'] });
    ash(s).active!.condition = 'asleep';
    expect(misty(attack(s, 0)).active!.damage).toBe(120);
  });

  it('Cacophony: the Defending Pokémon discarded at the end of the opponent\'s next turn', () => {
    const s = setup(exploud, plain, { energy: ['water'], oppBench: [plain] });
    let after = attack(s, 1);
    after = endTurn(after, 'misty');
    expect(misty(after).discard.some((c) => c.defId === 'test-plain')).toBe(true);
    expect(ash(after).prizes.length).toBe(ash(s).prizes.length);
  });

  it('Powerful Gain: 60 more and 30 healed only if healed this turn', () => {
    const s = setup(altaria, plain, { energy: ['water'] });
    ash(s).active!.damage = 50;
    expect(misty(attack(s, 0)).active!.damage).toBe(30);
    ash(s).active!.healedTurn = s.turn;
    const after = attack(s, 0);
    expect([misty(after).active!.damage, ash(after).active!.damage]).toEqual([90, 20]);
  });

  it('Magical Symphony: 50 to a Benched Pokémon only with a Supporter played this turn', () => {
    const s = setup(mAudino, plain, { energy: ['water'], oppBench: [plain] });
    expect(misty(attack(s, 0, { benchSlot: 0 })).bench[0]!.damage).toBe(0);
    ash(s).supporterTurn = s.turn;
    expect(misty(attack(s, 0, { benchSlot: 0 })).bench[0]!.damage).toBe(50);
  });

  it('Cleaning Up: a Pokémon Tool discarded from one of the opponent\'s Pokémon', () => {
    const s = setup(minccino, plain, { energy: ['water'], oppBench: [plain] });
    tool(misty(s).bench[0]!, toolCard);
    const after = attack(s, 0, { oppTarget: 0 });
    expect([misty(after).bench[0]!.attached?.length ?? 0, misty(after).discard.some((c) => c.defId === 'test-tool')]).toEqual([0, true]);
  });

  it('Covet: a card from the opponent\'s hand on the bottom of their deck', () => {
    const s = setup(cinccino, plain, { energy: ['water'] });
    misty(s).hand = [card({ id: 'fire' }), card({ id: 'water' })];
    let after = attack(s, 0);
    after = answer(after, { cardUid: misty(after).hand[0]!.uid });
    expect(misty(after).deck.at(-1)!.defId).toBe('fire');
  });

  it('Power Memory: Zygarde-EX can use All Cells Burn, discarding 3 Energy', () => {
    const s = setup(zygardeEX, plain, { energy: ['fighting', 'fighting', 'fighting'] });
    tool(ash(s).active!, powerMemory);
    expect(usableAttacks(ash(s).active!, s.cards).map((u) => u.attack.name)).toContain('All Cells Burn');
    const after = attack(s, 1, { energyUids: ash(s).active!.energy.map((e) => e.uid) });
    expect([misty(after).active!.damage, ash(after).active!.energy.length]).toEqual([200, 0]);
    const other = setup(plain, plain);
    tool(ash(other).active!, powerMemory);
    expect(usableAttacks(ash(other).active!, other.cards).map((u) => u.attack.name)).not.toContain('All Cells Burn');
  });
});

describe('Abilities', () => {
  it('Wormadam First: damage counters only from Wormadam', () => {
    const s = setup(wormadam, plain, { bench: [mothim, plain] });
    ash(s).active!.damage = 30;
    const after = use(s, 0, { from: 'active', to: 1, counters: 3 });
    expect([ash(after).active!.damage, ash(after).bench[1]!.damage]).toEqual([0, 30]);
    const none = setup(plain, plain, { bench: [mothim] });
    ash(none).active!.damage = 30;
    expect(powerError(powerSit(none, 0))).toBeTruthy();
  });

  it('Flare Witch, Restoring Beam: from the deck', () => {
    const s = setup(plain, plain, { bench: [omastar] });
    ash(s).deck.unshift(card(omanyte));
    let after = use(s, 0);
    if (after.pendingChoice) after = answer(after, { cardUid: ash(after).deck.find((c) => c.defId === 'xy10-17')!.uid });
    expect(ash(after).bench[1]!.card.defId).toBe('xy10-17');
  });

  it('Dangerous Tentacle: a Benched Pokémon-EX switched in', () => {
    const s = setup(plain, plain, { bench: [omastarBreak], oppBench: [plain, pokeEX] });
    expect(misty(use(s, 0, { oppTo: 1 })).active!.card.defId).toBe('test-ex');
    expect(error(applyAction(s, 'ash', { type: 'USE_POWER', source: 0, choices: { oppTo: 0 } }))).toBeTruthy();
  });

  it('Hand Block: no Special Energy from the hand while its player has a Stadium in play', () => {
    const s = setup(plain, plain, { oppBench: [barbaracle] });
    const uid = hand(ash(s), special);
    expect(error(applyAction(s, 'ash', { type: 'ATTACH_ENERGY', cardUid: uid, target: 'active' }))).toBe('');
    s.stadium = { card: card(stadiumCard), owner: 'misty' };
    expect(error(applyAction(s, 'ash', { type: 'ATTACH_ENERGY', cardUid: uid, target: 'active' }))).toBeTruthy();
    s.stadium = { card: card(stadiumCard), owner: 'ash' };
    expect(error(applyAction(s, 'ash', { type: 'ATTACH_ENERGY', cardUid: uid, target: 'active' }))).toBe('');
  });

  it('Kinesis: asked as M Alakazam-EX evolves it; 2 counters on the Active, 3 on a Benched Pokémon', () => {
    const s = setup(alakazam, plain, { oppBench: [plain] });
    ash(s).active!.playedTurn = 0;
    let after = act(s, 'ash', { type: 'EVOLVE', cardUid: hand(ash(s), mAlakazam), target: 'active' });
    expect(after.pendingChoice).toMatchObject({ kind: 'mayUse', power: 'kinesis' });
    expect(settles(after).length).toBeGreaterThan(0);
    after = answer(after, { count: 0 });
    after = answer(after, { target: 0 });
    expect([misty(after).active!.damage, misty(after).bench[0]!.damage]).toEqual([20, 30]);
    expect(after.currentPlayer).toBe('misty');
  });

  it('Kinesis with a Spirit Link: the turn goes on', () => {
    const s = setup(alakazam, plain, { oppBench: [plain] });
    tool(ash(s).active!, spiritLink);
    let after = act(s, 'ash', { type: 'EVOLVE', cardUid: hand(ash(s), mAlakazam), target: 'active' });
    after = answer(after, { count: 1 });
    expect([after.currentPlayer, misty(after).active!.damage]).toEqual(['ash', 0]);
  });

  it('Memories of Dawn: the attacks of the player\'s Benched Basic Pokémon', () => {
    const s = setup(mew, plain, { bench: [plain, evolved] });
    const names = usableAttacks(ash(s).active!, s.cards, { bench: ash(s).bench }).map((u) => u.attack.name);
    expect(names).toEqual(['Encounter', 'Plain Hit']);
  });

  it('Regi Power: 10 more for the player\'s Fighting Pokémon but Regirock-EX', () => {
    expect(misty(attack(setup(fighter, plain, { energy: ['fighting'], bench: [regirock] }), 0)).active!.damage).toBe(60);
    expect(misty(attack(setup(regirock, plain, { energy: ['fighting'] }), 0)).active!.damage).toBe(100);
  });

  it("Energy Keeper: basic Energy on a Basic Pokémon isn't discarded by the opponent's attacks", () => {
    const s = flips(setup(braixen, plain, { energy: ['fire'], oppBench: [carbinkKeeper] }), true);
    misty(s).active!.energy = [card({ id: 'water' }), card(special)];
    const [water, dce] = misty(s).active!.energy.map((e) => e.uid);
    expect(misty(attack(s, 0, { defenderEnergyUid: water })).active!.energy.length).toBe(2);
    expect(misty(attack(s, 0, { defenderEnergyUid: dce })).active!.energy.map((e) => e.defId)).toEqual(['water']);
  });

  it('Safeguard: nothing from the opponent\'s Pokémon-EX', () => {
    expect(misty(attack(setup(pokeEX, carbinkGuard, { energy: ['water'] }), 0)).active!.damage).toBe(0);
  });

  it('Raging Roar: a Darkness Energy from the discard pile for each Prize card the opponent has taken', () => {
    const s = setup(pupitar, plain);
    misty(s).prizes = misty(s).prizes.slice(0, 4);
    ash(s).discard.push(card({ id: 'darkness' }), card({ id: 'darkness' }), card({ id: 'darkness' }));
    let after = act(s, 'ash', { type: 'EVOLVE', cardUid: hand(ash(s), tyranitar), target: 'active' });
    expect(after.pendingChoice).toMatchObject({ kind: 'mayUse', power: 'ragingRoar' });
    expect(settles(after).length).toBeGreaterThan(0);
    after = answer(after, { count: 0 });
    for (let i = 0; i < 2 && after.pendingChoice; i++) after = answer(after, { cardUid: ash(after).discard.find((c) => c.defId === 'darkness')!.uid });
    expect(ash(after).active!.energy.length).toBe(2);
  });

  it('Metal Fortress: nothing from the opponent\'s attacks to the Benched Pokémon', () => {
    const s = setup(kyurem, plain, { energy: ['water', 'fire'] });
    misty(s).bench = [poke(bronzong), poke(plain), null, null, null];
    expect(misty(attack(s, 0, { benchSlots: [0, 1] })).bench.slice(0, 2).map((p) => p!.damage)).toEqual([0, 0]);
  });

  it('Drive Change: its Pokémon Tool into the hand', () => {
    const s = setup(genesect, plain);
    tool(ash(s).active!, toolCard);
    const after = use(s, 'active');
    expect([ash(after).active!.attached?.length ?? 0, ash(after).hand.some((c) => c.defId === 'test-tool')]).toEqual([0, true]);
  });

  it('Sparkle Veil and Pressure: less damage to the player\'s Pokémon while Active', () => {
    expect(misty(attack(setup(plain, diancie, { energy: ['water'] }), 0)).active!.damage).toBe(20);
    expect(misty(attack(setup(plain, lugia, { energy: ['water'] }), 0)).active!.damage).toBe(30);
  });
});

describe('Trainers', () => {
  it('Bent Spoon: nothing but damage from the opponent\'s attacks', () => {
    const s = setup(weezing, plain, { energy: ['psychic'] });
    tool(misty(s).active!, bentSpoon);
    const after = attack(s, 1);
    expect([misty(after).active!.damage, misty(after).active!.condition ?? null]).toEqual([80, null]);
  });

  it('Chaos Tower: the faced player\'s Pokémon can\'t be Asleep or Paralyzed, the other\'s Confused or Poisoned', () => {
    const s = setup(weezing, plain, { energy: ['psychic'] });
    misty(s).active!.condition = 'asleep';
    let after = play(s, hand(ash(s), chaosTower), { pick: 0 });
    expect(misty(after).active!.condition ?? null).toBeNull();
    after = attack(after, 1);
    expect([misty(after).active!.condition, !!misty(after).active!.poison, ash(after).active!.condition ?? null, !!ash(after).active!.poison]).toEqual(['confused', true, null, false]);
  });

  it('Energy Pouch: basic Energy into the hand when Knocked Out by the opponent\'s attack', () => {
    const s = setup(plain, mon('xy10-test-weak', 'Weak', C, 30, []) as PokemonCardDef, { energy: ['water'] });
    s.cards['xy10-test-weak'] = mon('xy10-test-weak', 'Weak', C, 30, []);
    misty(s).active!.energy = [card({ id: 'water' }), card(special)];
    tool(misty(s).active!, energyPouch);
    misty(s).bench[0] = poke(plain);
    const after = attack(s, 0);
    expect([misty(after).hand.some((c) => c.defId === 'water'), misty(after).discard.some((c) => c.defId === 'test-special')]).toEqual([true, true]);
  });

  it('Energy Reset: Energy from the player\'s Pokémon into the hand', () => {
    const s = setup(plain, plain, { energy: ['water', 'fire'], bench: [plain] });
    ash(s).bench[0]!.energy = [card({ id: 'grass' })];
    const picked = [ash(s).active!.energy[0]!.uid, ash(s).bench[0]!.energy[0]!.uid];
    const after = play(s, hand(ash(s), energyReset), { energyUids: picked });
    expect([ash(after).active!.energy.length, ash(after).bench[0]!.energy.length, ash(after).hand.filter((c) => picked.includes(c.uid)).length]).toEqual([1, 0, 2]);
  });

  it('Fairy Drop: 50 healed from a Pokémon with Fairy Energy', () => {
    const s = setup(plain, plain, { energy: ['fairy'] });
    expect(error(applyAction(s, 'ash', { type: 'PLAY_TRAINER', cardUid: hand(ash(s), fairyDrop), choices: { target: 'active' } }))).toBeTruthy();
    ash(s).active!.damage = 70;
    expect(ash(play(s, hand(ash(s), fairyDrop), { target: 'active' })).active!.damage).toBe(20);
  });

  it('Fossil Excavation Kit and Helix Fossil Omanyte', () => {
    const s = setup(plain, plain);
    ash(s).discard.push(card(helix), card({ id: 'water' }), card(helix));
    const fossils = ash(s).discard.filter((c) => c.defId === 'xy10-102').map((c) => c.uid);
    const after = play(s, hand(ash(s), excavation), { discardUids: fossils });
    expect(ash(after).hand.filter((c) => c.defId === 'xy10-102').length).toBe(2);
    ash(s).deck.push(card(omanyte));
    let fossil = play(s, hand(ash(s), helix));
    if (fossil.pendingChoice) fossil = answer(fossil, { cardUid: ash(fossil).deck.at(-1)!.uid });
    expect(ash(fossil).bench[0]!.card.defId).toBe('xy10-17');
  });

  it('Lass\'s Special: a card for each of the opponent\'s Benched Basic Pokémon', () => {
    const s = setup(plain, plain, { oppBench: [plain, evolved, plain] });
    ash(s).hand = [];
    expect(ash(play(s, hand(ash(s), lass))).hand.length).toBe(2);
  });

  it('Mega Catcher: only a Benched Mega Evolution Pokémon', () => {
    const s = setup(plain, plain, { oppBench: [plain, megaMon] });
    expect(misty(play(s, hand(ash(s), megaCatcher), { oppTarget: 1 })).active!.card.defId).toBe('test-mega');
    expect(error(applyAction(s, 'ash', { type: 'PLAY_TRAINER', cardUid: hand(ash(s), megaCatcher), choices: { oppTarget: 0 } }))).toBeTruthy();
  });

  it('Team Rocket\'s Handiwork: 2 cards of the opponent\'s deck for each heads', () => {
    const s = flips(setup(plain, plain), true, false);
    const deck = misty(s).deck.length;
    expect(misty(play(s, hand(ash(s), handiwork))).deck.length).toBe(deck - 2);
  });
});

describe('Bodyguard', () => {
  const marowak = def(mon('xy10-37', 'Marowak', FI, 100, [['Bonemerang', [FI, C], 60]], { stage: 'stage1', ...power('Bodyguard') }));
  const giratina = def(mon('xy7-57', 'Giratina-EX', 'dragon', 170, [['Chaos Wheel', [C], 100]], { pokemonEX: true }));
  const durant = def(mon('xy2-61', 'Durant', M, 80, [['Chip Off', [C], 0]]));
  const glameow = def(mon('xy9-93', 'Glameow', C, 60, [['Act Cute', [C], 0]]));
  const fiveCards = (p: PlayerState) => (p.hand = Array.from({ length: 6 }, () => card({ id: 'water' })));

  it("prevents the opponent's attacks' player locks, not their damage", () => {
    const after = attack(setup(giratina, plain, { energy: ['water'], oppBench: [marowak] }), 0);
    expect([misty(after).active!.damage, misty(after).noSpecialEnergyUntil, misty(after).noToolsStadiumsUntil, misty(after).attackEffects]).toEqual([100, undefined, undefined, undefined]);
    expect(after.log!.some((l) => l.text.startsWith('Bodyguard'))).toBe(true);
  });

  it('removes the locks already there once it works, and Gastro Acid stops it', () => {
    const s = setup(giratina, plain, { energy: ['water'] });
    let after = attack(s, 0);
    expect(misty(after).noSpecialEnergyUntil).toBe(s.turn + 1);
    misty(after).bench[0] = { ...poke(marowak), effects: { noAbilities: after.turn + 9 } };
    misty(after).active!.energy = [card({ id: 'water' })];
    after = act(after, 'misty', { type: 'ATTACK', attackIndex: 0 }); // the lock stays while Gastro Acid works
    expect(misty(after).noSpecialEnergyUntil).toBe(s.turn + 1);
    const later = attack(setup(giratina, plain, { energy: ['water'] }), 0);
    misty(later).bench[0] = poke(marowak);
    const swept = endTurn(later, 'misty');
    expect([misty(swept).noSpecialEnergyUntil, misty(swept).noToolsStadiumsUntil, misty(swept).attackEffects]).toEqual([undefined, undefined, undefined]);
  });

  it("keeps the opponent's attacks out of the hand: questions, random discards and Act Cute", () => {
    const covet = setup(cinccino, plain, { energy: ['water'], oppBench: [marowak] });
    misty(covet).hand = [card({ id: 'fire' })];
    const covered = attack(covet, 0);
    expect([covered.pendingChoice, misty(covered).hand.length]).toEqual([undefined, 2]);
    const chip = setup(durant, plain, { energy: ['water'], oppBench: [marowak] });
    fiveCards(misty(chip));
    expect(misty(attack(chip, 0)).hand.length).toBe(6 + 1); // its own draw at the start of its turn
    const cute = setup(glameow, plain, { energy: ['water'], oppBench: [marowak] });
    misty(cute).hand = [card({ id: 'fire' })];
    const after = attack(cute, 0);
    expect([after.pendingChoice, misty(after).hand.length]).toEqual([undefined, 2]);
    // Without it, Chip Off discards down to 4.
    const bare = setup(durant, plain, { energy: ['water'] });
    fiveCards(misty(bare));
    expect(misty(attack(bare, 0)).hand.length).toBe(4 + 1);
  });

  it("works only for its own player: the attacking player's Marowak doesn't stop their attack", () => {
    const s = setup(giratina, plain, { energy: ['water'], bench: [marowak] });
    expect(misty(attack(s, 0)).noSpecialEnergyUntil).toBe(s.turn + 1);
  });
});
