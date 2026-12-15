import { generation, catchTextFrame, cooldownTicks, FRAME_MS, introMs, moveData, species, TICK_MS, type BattleEvent, type BattlerView } from '@poke-tcg/idle';
import { useQuery } from '@tanstack/react-query';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { useIsPhone } from '../../hooks/useIsPhone';
import { isReward, type BattleSegment } from '../../hooks/useIdle';
import { useTRPC } from '../../lib/trpc';
import { idleSpeed } from '../../utils/idleSpeed';
import { DialogueBox, dialogueKey, type Dialogue } from '../DialogueBox';
import { BattleScene } from './BattleScene';
import { DsText } from './dsFont';
import { DIALOGUE_TEXT, DS_HEIGHT, DS_WIDTH, GAME_HEIGHT, GAME_WIDTH, gameSize, useGameScale } from './GameScreen';
import { hgssBattleArt, HgssBattleScene, hgssMonSrc } from './HgssBattleScene';
import { MonIcon } from './MonIcon';
import { dsArt, gbaArt, isDs, pokemonPics } from '../../utils/idleLook';

/** One game pixel of the region's screen (FireRed's 240x160, HGSS's 256x192: gameSize), in the battle box's width (container query units). */
const px = (n: number) => `${(n * 100) / gameSize().w}cqw`;
const GEN1 = '/idle/gen1';
/** Whether the battle is drawn on HeartGold's screen (Johto's, and Sinnoh's with Diamond's pictures: HgssBattleScene). */
const isHgss = isDs;
/** Whether the battle is drawn as Emerald's (Hoenn's, issue #226, step 5: FireRed's screen, Emerald's pictures). */
const isRse = () => generation().look === 'rse';
const GEN3 = '/idle/gen3';

/**
 * Emerald's battle backgrounds by the terrain under the player (public/idle/gen3/terrain/, sBattleEnvironmentTable by
 * BattleSetup_GetEnvironmentId's environments; no snow or ice in Hoenn).
 */
const RSE_TERRAIN: Record<string, string> = { grass: 'tall_grass', longgrass: 'long_grass', sand: 'sand', water: 'water', underwater: 'underwater', pond: 'pond_water', mountain: 'rock', cave: 'cave', building: 'building', plain: 'plain' };

/**
 * Emerald's background for a battle (battle_bg.c's DrawMainBattleBackground): a gym leader's (TRAINER_CLASS_LEADER, on
 * any map) or the Champion's (Wallace's stadium) by the trainer's class first, then the map's battle scene (a gym's,
 * each Elite Four room's stadium), else the terrain's.
 */
function rseBackground(b: BattleSegment): string {
  const cls = b.trainer ? generation().trainers[b.trainer]?.class : undefined;
  if (cls === 'Leader') return `${GEN3}/terrain/building_leader.png`;
  if (cls === 'Champion') return `${GEN3}/terrain/stadium_wallace.png`;
  if (b.scene === 'gym') return `${GEN3}/terrain/building_gym.png`;
  if (['sidney', 'phoebe', 'glacia', 'drake'].includes(b.scene)) return `${GEN3}/terrain/stadium_${b.scene}.png`;
  return `${GEN3}/terrain/${RSE_TERRAIN[b.terrain] ?? 'plain'}.png`;
}

/** The battle background for a battle (battle_bg.c): a League room's or a gym's own, else the terrain under the player. */
function background(b: BattleSegment): string {
  if (isRse()) return rseBackground(b);
  if (['lorelei', 'bruno', 'agatha', 'lance', 'champion'].includes(b.scene)) return `${GEN1}/terrain/indoor_${b.scene}.png`;
  if (b.scene === 'leader' || (b.trainer?.startsWith('leader-') ?? false)) return `${GEN1}/terrain/indoor_leader.png`;
  if (b.scene === 'gym') return `${GEN1}/terrain/indoor_gym.png`;
  if (b.terrain === 'plain') return `${GEN1}/terrain/indoor_plain.png`;
  return `${GEN1}/terrain/${b.terrain}.png`;
}

/** The battle pictures fetched ahead (kept, so the browser keeps them decoded), by src, each with its decode. */
const preloaded = new Map<string, { img: HTMLImageElement; decoded: Promise<void> }>();

/**
 * Fetches a battle's pictures (the user's: no battle screen black while they load): its background, the trainer's pic,
 * both players' trainer backs, every Pokémon sent out (the foes' fronts, the party's backs, shiny or not). Resolves when
 * they're all decoded (or failed).
 */
export function preloadBattle(b: BattleSegment): Promise<void> {
  const srcs = isHgss() ? hgssSources(b) : gen1Sources(b);
  return Promise.all(
    [...srcs].map((src) => {
      let p = preloaded.get(src);
      if (!p) {
        const img = Object.assign(new Image(), { src });
        p = { img, decoded: img.decode().catch(() => {}) };
        preloaded.set(src, p);
      }
      return p.decoded;
    }),
  ).then(() => {});
}

/** Johto's battle pictures (HgssBattleScene's): the background and platforms, the back pics, the healthboxes and their pieces, the trainer, every Pokémon sent out. */
function hgssSources(b: BattleSegment): Set<string> {
  const art = hgssBattleArt(b);
  const srcs = new Set<string>([art.bg, art.enemy, art.player, `${dsArt('trainers')}/hero_back_sheet.png`, `${dsArt('trainers')}/heroine_back_sheet.png`, `${dsArt('battle')}/textbox/frame_0.png`, `${dsArt('battle')}/balls/poke-ball.png`, `/idle/gen2/battle/shadow.png`]);
  for (const n of ['healthbox_player', 'healthbox_enemy', 'hp_bar', 'exp_bar', 'digits', 'status', 'font_healthbox', 'font_message', 'lv_male', 'lv_female', 'lv_none']) srcs.add(`${dsArt('battle')}/${n}.png`);
  const pic = b.trainer ? generation().trainers[b.trainer]?.pic : null;
  if (pic) srcs.add(`${dsArt('trainers')}/${pic}.png`);
  if (b.kind === 'trainer') srcs.add(`${dsArt('battle')}/party_balls.png`);
  for (const e of b.events) if (e.t === 'send') srcs.add(hgssMonSrc(e.mon, e.side));
  return srcs;
}

/** Kanto's and Hoenn's (BattleScene's: FireRed's pictures or Emerald's). */
function gen1Sources(b: BattleSegment): Set<string> {
  const rse = isRse();
  const trainers = `${rse ? GEN3 : GEN1}/trainers`;
  const srcs = new Set<string>([
    background(b),
    ...(rse ? [`${trainers}/brendan_back_sheet.png`, `${trainers}/may_back_sheet.png`, `${gbaArt('battle')}/textbox.png`] : [`${trainers}/red_back_sheet.png`, `${trainers}/leaf_back_sheet.png`]),
    // The healthboxes and the balls (BattleScene, Healthbox).
    ...['healthbox_player', 'healthbox_opponent', 'hp_text', 'hp_bar', 'exp_bar', 'font_small', 'particles', 'balls/poke-ball'].map((n) => `${gbaArt('battle')}/${n}.png`),
  ]);
  const pic = b.trainer ? generation().trainers[b.trainer]?.pic : null;
  if (pic) srcs.add(`${trainers}/${pic}.png`);
  if (b.kind === 'trainer') srcs.add(`${gbaArt('battle')}/party_balls.png`);
  for (const e of b.events) if (e.t === 'send') srcs.add(`${pokemonPics()}/${e.mon.shiny ? 'shiny/' : ''}${e.side ? 'front' : 'back'}/${e.mon.species}.png`);
  return srcs;
}

/** A trainer's party ball's look (party_balls.png's order): able to battle, with a status, fainted, an empty slot. */
type BallLook = 'ok' | 'status' | 'fainted' | 'empty';
const BALL_LOOKS: BallLook[] = ['ok', 'status', 'fainted', 'empty'];

/** Each of the trainer's 6 party slots after the events played so far: its Pokémon fainted or with a status (the one out's `status` and `faint` events, by its party index), or empty. */
function foeBalls(events: BattleEvent[], foes: number): BallLook[] {
  const status: boolean[] = Array.from({ length: foes }, () => false);
  const fainted = [...status];
  let out = -1;
  for (const e of events) {
    if (e.t === 'send' && e.side === 1) {
      out = e.mon.index;
      status[out] = !!e.mon.status;
    } else if (e.t === 'status' && e.side === 1 && out >= 0) status[out] = !!e.status;
    else if (e.t === 'faint' && e.side === 1 && out >= 0) fainted[out] = true;
  }
  return Array.from({ length: 6 }, (_, i) => (i >= foes ? 'empty' : fainted[i] ? 'fainted' : status[i] ? 'status' : 'ok'));
}

/**
 * A trainer's party as Poké Balls, as the games show it (the user's, 2026-11-06): FireRed's party summary balls
 * (CreatePartyStatusSummarySprites: 10 px apart) or HeartGold's party gauge's (16 px apart), the lead's rightmost,
 * greyed once fainted and yellowed with a status. The games show them only as the trainer sends a Pokémon out, under
 * where the foe's healthbox comes in; here they stay the whole battle, along the top of the screen right of the Town
 * Map's button, level with it (the user's, 2026-11-06: FireRed's from x 40 to 90 at y 4, HGSS's from x 36 to 116 at y 0).
 */
function PartyBalls({ events, foes, hgss }: { events: BattleEvent[]; foes: number; hgss: boolean }) {
  const size = hgss ? 16 : 8;
  const src = `${hgss ? `${dsArt('battle')}` : gbaArt('battle')}/party_balls.png`;
  return (
    <>
      {foeBalls(events, foes).map((look, i) => (
        <span
          key={i}
          className="absolute"
          style={{ left: hgss ? 116 - 16 * i : 90 - 10 * i, top: hgss ? 0 : 4, width: size, height: size, backgroundImage: `url(${src})`, backgroundPosition: `${-BALL_LOOKS.indexOf(look) * size}px 0` }}
        />
      ))}
    </>
  );
}

interface SideShown {
  mon: BattlerView | null;
  fainted: boolean;
}

/** One Pokémon's rewards in a run of them: the EXP. gained, the level it grew to, the moves it learned. */
interface Reward {
  uid: string;
  gained: number;
  level: number | null;
  learned: string[];
}

/** What the screen shows after the events played so far: each side's Pokémon, the line (or a run of rewards, all at once), a ball thrown, who was just hit. */
function shownState(events: BattleEvent[], party: BattleSegment['party']) {
  const sides: [SideShown, SideShown] = [{ mon: null, fainted: false }, { mon: null, fainted: false }];
  let text: string | null = null;
  let ball: Extract<BattleEvent, { t: 'ball' }> | null = null;
  let ballAt = -1;
  let hit: { side: 0 | 1; at: number } | null = null;
  let attacker: { side: 0 | 1; at: number } | null = null;
  let rewards: Reward[] = [];
  /** The latest line's event (a hit or an attacker since it is the one to animate). */
  let line = -1;
  // When each of the player's moves began its cooldown (the event it went up at, and the ticks it had), for the smooth
  // bars (MoveBars): a move used, Spite, or a Pokémon sent out still cooling down.
  const cooling: Record<string, { at: number; ticks: number }> = {};
  // Each party Pokémon's EXP. (for the EXP. bar): as the battle began, then each gain's new total.
  const exp: Record<string, number> = Object.fromEntries(party.map((m) => [m.uid, m.exp]));
  events.forEach((e, i) => {
    if (e.t === 'exp') exp[e.uid] = e.exp;
    // A run of rewards: each Pokémon's gathered (it starts over after any other line).
    if (isReward(e)) {
      if (i === 0 || !isReward(events[i - 1]!)) rewards = [];
      const uid = (e as { uid: string }).uid;
      let r = rewards.find((x) => x.uid === uid);
      if (!r) rewards.push((r = { uid, gained: 0, level: null, learned: [] }));
      if (e.t === 'exp') r.gained += e.gained;
      if (e.t === 'level') r.level = e.level;
      if (e.t === 'learn') r.learned.push(moveData(e.move).name);
    } else if ('msg' in e && e.msg) rewards = [];
    switch (e.t) {
      case 'send':
        sides[e.side] = { mon: { ...e.mon }, fainted: false };
        if (e.side === 0) {
          for (const k of Object.keys(cooling)) delete cooling[k];
          for (const [k, n] of Object.entries(e.mon.cooldowns)) cooling[k] = { at: i, ticks: n };
        }
        if (e.side === 1) ball = null;
        break;
      case 'hp': {
        const m = sides[e.side].mon;
        if (m) Object.assign(m, { hp: e.hp, maxHp: e.maxHp });
        if (e.delta < 0) hit = { side: e.side, at: i };
        break;
      }
      case 'status': {
        const m = sides[e.side].mon;
        if (m) m.status = e.status;
        break;
      }
      case 'cooldown': {
        const m = sides[e.side].mon;
        if (m && e.side === 0) {
          for (const [k, n] of Object.entries(e.cooldowns)) if (n > (m.cooldowns[k] ?? 0)) cooling[k] = { at: i, ticks: n };
          for (const k of Object.keys(cooling)) if (!e.cooldowns[k]) delete cooling[k];
        }
        if (m) m.cooldowns = e.cooldowns;
        break;
      }
      case 'faint':
        sides[e.side].fainted = true;
        break;
      case 'level': {
        const m = sides[0].mon;
        if (m && m.uid === e.uid) Object.assign(m, { level: e.level, hp: e.hp, maxHp: e.maxHp });
        break;
      }
      case 'move':
        attacker = { side: e.side, at: i };
        break;
      case 'ball':
        ball = e;
        ballAt = i;
        break;
    }
    if ('msg' in e && e.msg) {
      text = e.msg;
      line = i;
    }
  });
  // A ball the Pokémon broke out of shows only until the battle goes on.
  if (ball && !(ball as Extract<BattleEvent, { t: 'ball' }>).caught && ballAt < events.length - 1) ball = null;
  return { sides, text, line, rewards, exp, cooling, ball: ball as Extract<BattleEvent, { t: 'ball' }> | null, hit: hit as { side: 0 | 1; at: number } | null, attacker: attacker as { side: 0 | 1; at: number } | null };
}

/**
 * The player's Pokémon's attacks under the battle (the user's, 2026-10-25: the cooldown rule, a bar on each): its 3 slot
 * moves, each with a bar filling as a smooth timer over its cooldown (the user's: from the moment it went up, `cooling`,
 * over its ticks × TICK_MS, as the playback paces the ticks; full and lit when ready; cooldownTicks). Not the basic
 * move (the user's): it never cools down.
 */
function MoveBars({ mon, cooling }: { mon: BattlerView; cooling: Record<string, { at: number; ticks: number }> }) {
  return (
    <div className="grid grid-cols-3 gap-1.5">
      {mon.slots.map((key, i) => {
        const total = cooldownTicks(key);
        const left = mon.cooldowns[key] ?? 0;
        const ready = left === 0;
        return (
          <div key={`${i}:${key}`} className={`rounded px-2 py-1 text-xs ring-1 ${ready ? 'bg-slate-700 ring-yellow-300/60' : 'bg-slate-800 ring-slate-600'}`} title={ready ? 'Ready' : `Ready in ${left} turn${left === 1 ? '' : 's'}`}>
            <div className="flex justify-between gap-2">
              <span className={`truncate ${ready ? 'text-slate-100' : 'text-slate-400'}`}>{moveData(key).name}</span>
              <span className="shrink-0 text-slate-400">{ready ? 'ready' : `${left}/${total}`}</span>
            </div>
            <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-slate-900">
              {ready || !cooling[key] ? (
                <div className="h-full rounded-full" style={{ width: ready ? '100%' : `${((total - left) / total) * 100}%`, background: ready ? 'var(--color-yellow-300)' : 'var(--color-slate-400)' }} />
              ) : (
                // A timer from where it was when it went up (a Spite past the cooldown starts it empty), full as it's ready.
                <div
                  key={cooling[key].at}
                  className="h-full origin-left rounded-full"
                  style={{ background: 'var(--color-slate-400)', ['--from' as string]: Math.max(0, (total - cooling[key].ticks) / total), animation: `idle-cooldown ${cooling[key].ticks * TICK_MS}ms linear both` }}
                />
              )}
            </div>
          </div>
        );
      })}
    </div>
  );
}

/** The ball button (the user's): a Poké Ball in the battle's top right corner, left of the party's button, its own click (not the text box's). */
function BallButton({ disabled, title, onClick }: { disabled: boolean; title: string; onClick: () => void }) {
  return (
    <button
      type="button"
      title={title}
      aria-label={title}
      disabled={disabled}
      onClick={(e) => {
        e.stopPropagation();
        onClick();
      }}
      className="absolute rounded-full border-[0.5cqw] border-[#202020] shadow-[0_0.4cqw_0_rgba(0,0,0,0.4)] transition hover:scale-110 disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:scale-100"
      style={{ right: px(36), top: px(5), width: px(20), height: px(20), background: 'linear-gradient(#e83030 0 44%, #202020 44% 56%, #f8f8f8 56%)' }}
    >
      <span className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 rounded-full border-[0.4cqw] border-[#202020] bg-[#f8f8f8]" style={{ width: px(7), height: px(7) }} />
    </button>
  );
}

/**
 * The Master Ball's button (the user's, 2026-11-04): the Master Ball next turn, left of the ball button, shown while the
 * bag holds one; drawn as the ball button is (the user's, 2026-11-06: not the item icon, which the nav menu's Poké Ball
 * resembles): purple over white, its two pink bumps and white M.
 */
function MasterBallButton({ disabled, title, onClick }: { disabled: boolean; title: string; onClick: () => void }) {
  return (
    <button
      type="button"
      title={title}
      aria-label={title}
      disabled={disabled}
      onClick={(e) => {
        e.stopPropagation();
        onClick();
      }}
      className="absolute overflow-hidden rounded-full border-[0.5cqw] border-[#202020] shadow-[0_0.4cqw_0_rgba(0,0,0,0.4)] transition hover:scale-110 disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:scale-100"
      style={{ right: px(60), top: px(5), width: px(20), height: px(20), background: 'linear-gradient(#7038c8 0 44%, #202020 44% 56%, #f8f8f8 56%)' }}
    >
      <span className="absolute rounded-full bg-[#f060b8]" style={{ left: px(1), top: px(3), width: px(5), height: px(5) }} />
      <span className="absolute rounded-full bg-[#f060b8]" style={{ right: px(1), top: px(3), width: px(5), height: px(5) }} />
      <span className="absolute left-1/2 -translate-x-1/2 font-bold leading-none text-[#f8f8f8]" style={{ top: px(1.5), fontSize: px(6) }}>
        M
      </span>
      <span className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 rounded-full border-[0.4cqw] border-[#202020] bg-[#f8f8f8]" style={{ width: px(7), height: px(7) }} />
    </button>
  );
}

/**
 * A battle as it plays (README: Idle Adventure): FireRed's layout at its 240x160 scale, sized to its box (the terrain
 * background, the foe's front sprite and the player's Pokémon's back, the healthboxes, the text box), and under it the
 * player's attacks with their cooldown bars (MoveBars); showing the first `shown` of the battle's events; `dialogue` over
 * it in the scenes' text box (the catch-up's pages, if a battle starts before they're read).
 */
export function BattleScreen({
  battle,
  shown,
  gender,
  dialogue,
  onThrow,
  onThrowMaster,
  throwing = false,
  children,
}: {
  battle: BattleSegment;
  shown: number;
  gender: 'male' | 'female';
  dialogue?: Dialogue | null;
  /** The ball button (the user's): the best ball next turn, never the Master Ball. */
  onThrow?: () => void;
  /** The Master Ball's button (the user's, 2026-11-04), given while the bag holds one. */
  onThrowMaster?: () => void;
  throwing?: boolean;
  /** Drawn over the battle (the party overlay, its button in the top right corner). */
  children?: ReactNode;
}) {
  const phone = useIsPhone();
  const pressDialogue = useRef<(() => void) | null>(null);
  // The game screen's size (the user's: the map's, FireRed's 240x160 at a whole number of device pixels a pixel: useGameScale).
  const { ref, scale } = useGameScale();
  const events = battle.events.slice(0, shown);
  const { sides, text, line, rewards, exp, cooling, hit, attacker } = shownState(events, battle.party);
  const speciesOf = (uid: string) => battle.party.find((m) => m.uid === uid)?.species ?? 0;
  const [me] = sides;
  const trainer = battle.trainer ? generation().trainers[battle.trainer] : null;
  // When each event came up (the scene's animations run from it), and when the battle opened (its intro): a battle
  // opened part way through (the page opened mid-battle) skips the intro, the events already shown long played.
  const times = useRef<number[]>([]);
  const counted = useRef(0);
  const introAt = useRef<number | null>(null);
  if (introAt.current === null) {
    introAt.current = shown === 0 ? performance.now() : -1e9;
    for (let i = 0; i < shown; i++) times.current[i] = -1e9;
    counted.current = shown;
  }
  for (let i = counted.current; i < shown; i++) times.current[i] = performance.now();
  counted.current = Math.max(counted.current, shown);
  // The line FireRed prints (its words for the opening): "would like to battle!" once the intro's in, "Wild X appeared!",
  // "<trainer> sent out X!", and "<player> used <ball>!" while a thrown ball's animation plays (its line after it).
  const [, redraw] = useState(0);
  const latest = line >= 0 ? battle.events[line]! : null;
  const ballWait = latest?.t === 'ball' ? (times.current[line] ?? 0) + (catchTextFrame(latest.shakes, latest.caught) * FRAME_MS) / idleSpeed() - performance.now() : 0;
  const introWait = shown === 0 ? introAt.current + introMs(battle.kind) / idleSpeed() - performance.now() : 0;
  useEffect(() => {
    const ms = Math.max(ballWait, introWait);
    if (ms <= 0) return;
    const timer = window.setTimeout(() => redraw((n) => n + 1), ms + 20);
    return () => window.clearTimeout(timer);
  }, [ballWait > 0, introWait > 0, line, shown]);
  const name = (id: number) => species(id).name;
  const hgss = isHgss();
  const trpc = useTRPC();
  const accountName = useQuery(trpc.community.accountName.queryOptions());
  // HGSS's words where they differ (msg_0197: "A wild X appeared!"), and the player's name: the account's (the user's),
  // else the game's hero's.
  const rse = isRse();
  const playerName = accountName.data || (hgss ? (gender === 'female' ? 'Lyra' : 'Ethan') : rse ? (gender === 'female' ? 'May' : 'Brendan') : gender === 'female' ? 'Leaf' : 'Red');
  const said =
    shown === 0
      ? trainer && introWait <= 0
        ? `${trainer.class} ${trainer.name} would like to battle!`
        : null
      : latest?.t === 'send' && latest.side === 1
        ? trainer
          ? `${trainer.class} ${trainer.name} sent out ${name(latest.mon.species)}!`
          : `${hgss ? 'A wild' : 'Wild'} ${name(latest.mon.species)} appeared!`
        : latest?.t === 'ball' && ballWait > 0
          ? `${playerName} used ${generation().items[latest.item]?.name ?? 'a ball'}!`
          : // The player's own items (the engine's "You used a Potion!") by name.
            latest?.t === 'item' && latest.side === 0
            ? latest.msg.replace(/^You used /, `${playerName} used `)
            : text;
  return (
    <div ref={ref} className="w-full">
    <div className="mx-auto space-y-2" style={{ width: scale ? (hgss ? DS_WIDTH : GAME_WIDTH) * scale : '100%' }}>
    <div className={`relative w-full overflow-hidden rounded-lg bg-black [container-type:inline-size] [image-rendering:pixelated] ${hgss ? 'aspect-[4/3]' : 'aspect-[3/2]'}`} onClick={() => pressDialogue.current?.()}>
      {/* The scene in game pixels (FireRed's or HeartGold's sprites, their animations, the healthboxes), scaled to the screen. */}
      {scale > 0 && (
        <div className="pointer-events-none absolute left-0 top-0 origin-top-left [image-rendering:pixelated]" style={{ width: hgss ? DS_WIDTH : GAME_WIDTH, height: hgss ? DS_HEIGHT : GAME_HEIGHT, transform: `scale(${scale})` }}>
          {hgss ? (
            <>
              <HgssBattleScene battle={battle} trainerPic={trainer?.pic ?? null} events={events} current={[sides[0].mon, sides[1].mon]} times={times.current} introAt={introAt.current} gender={gender} exp={exp} hit={hit} attacker={attacker} line={line} />
              {/* HGSS's text box (its frame at 0,144; the line at 16,152 in its message font, 216 wide, 2 lines). */}
              {!rewards.length && (
                <>
                  <img src={`${dsArt('battle')}/textbox/frame_0.png`} alt="" className="absolute left-0" style={{ top: 144 }} draggable={false} />
                  {said && <DsText text={said} x={16} y={152} font={`${dsArt('battle')}/font_message.png`} wrap={216} />}
                </>
              )}
            </>
          ) : (
            <>
              <BattleScene battle={battle} background={background(battle)} trainerPic={trainer?.pic ?? null} events={events} current={[sides[0].mon, sides[1].mon]} times={times.current} introAt={introAt.current} gender={gender} exp={exp} hit={hit} attacker={attacker} line={line} />
              {/* Emerald's text box (gBattleTextboxTilemap: the screen's bottom 48 rows), its line over it below. */}
              {rse && !rewards.length && <img src={`${gbaArt('battle')}/textbox.png`} alt="" className="absolute left-0" style={{ top: GAME_HEIGHT - 48 }} draggable={false} />}
            </>
          )}
          {/* The trainer's party, a Poké Ball each (the user's). */}
          {battle.kind === 'trainer' && <PartyBalls events={events} foes={battle.foes.length} hgss={hgss} />}
        </div>
      )}
      {/* The text box: the latest line, or a run of rewards all at once (the user's), growing upward to hold them (in
          Johto only the rewards, in HGSS's white box with its message text's colours: its lines are in the scene; in
          Hoenn the line over Emerald's box in the scene, in B_WIN_MSG's place (16,120) and colours (white, shadow 6),
          and the rewards in a box of its colours). */}
      {(!hgss || rewards.length > 0) && (
      <div
        className={`absolute inset-x-0 bottom-0 ${hgss ? 'rounded-[1cqw] border-[0.8cqw] border-[#52525a] bg-white text-[#52525a]' : rse ? `text-white ${rewards.length ? 'rounded-[1cqw] border-[0.8cqw] border-[#d54a39] bg-[#6aa4a4]' : ''}` : 'border-t-[0.6cqw] border-[#c87028] bg-[#283848] text-white'}`}
        style={{ minHeight: px(48), padding: rse && !rewards.length ? `${px(8)} ${px(16)}` : `${px(6)} ${px(10)}`, fontSize: px(10), lineHeight: 1.35, textShadow: rse ? `${px(0.6)} ${px(0.6)} 0 #6a5a73` : undefined }}
      >
        {rewards.length ? (
          <ul className="grid grid-cols-2 gap-x-[3cqw]">
            {rewards.map((r) => (
              <li key={r.uid} className="flex items-center gap-[1cqw]">
                <MonIcon id={speciesOf(r.uid)} className="-my-[1cqw]" />
                <span>
                  {species(speciesOf(r.uid)).name} +{r.gained} EXP.
                  {r.level !== null && <span className={hgss ? 'text-[#c88000]' : 'text-[#f8d030]'}> Lv. {r.level}!</span>}
                  {r.learned.length > 0 && <span className={hgss ? 'text-[#1870c0]' : 'text-[#88d8f8]'}> Learned {r.learned.join(', ')}!</span>}
                </span>
              </li>
            ))}
          </ul>
        ) : (
          said
        )}
      </div>
      )}
      {/* The ball button (the user's): the best ball in the bag next turn, a wild battle's; over until the battle's over. */}
      {onThrow && (
        <BallButton
          disabled={battle.kind !== 'wild' || throwing || shown >= battle.events.length}
          title={battle.kind !== 'wild' ? "You can't catch a trainer's Pokémon" : throwing ? 'Throwing a ball next turn…' : 'Throw the best Poké Ball next turn'}
          onClick={onThrow}
        />
      )}
      {onThrowMaster && (
        <MasterBallButton
          disabled={battle.kind !== 'wild' || throwing || shown >= battle.events.length}
          title={battle.kind !== 'wild' ? "You can't catch a trainer's Pokémon" : throwing ? 'Throwing a ball next turn…' : 'Throw the Master Ball next turn'}
          onClick={onThrowMaster}
        />
      )}
      {children}
      {dialogue && <DialogueBox key={dialogueKey(dialogue)} dialogue={dialogue} pressRef={pressDialogue} phone={phone} fontSize={DIALOGUE_TEXT * scale || undefined} />}
    </div>
    {/* The row kept while no Pokémon is out (the trainer's send-out), so the page doesn't jump. */}
    <div className={me.mon && !me.fainted ? '' : 'invisible'}>{me.mon && <MoveBars mon={me.mon} cooling={cooling} />}</div>
    </div>
    </div>
  );
}
