import { idleMusic } from '@poke-tcg/campaign';
import { areas, cuts, dexSpecies, generation, hourOf, inGeneration, mapView, showGeneration, starterSlots, tierOf, activeUpgrades, randomStarters, sampleStarters, toggledLevel, TICK_MS, type IdleAction, type IdleGen, type WalkArea } from '@poke-tcg/idle';
import { useEffect, useMemo, useState } from 'react';
import type { Dialogue } from '../components/DialogueBox';
import { useMusicCue, useMusicSettings } from '../components/MusicPlayer';
import { PageHeader } from '../components/PageHeader';
import { ReturnToPlay } from '../components/ReturnToPlay';
import { Toasts } from '../components/Toasts';
import { SceneTransition } from '../components/BattleTransition';
import { AreaScene, usePreloadMaps } from '../components/idle/AreaScene';
import { TownMap } from '../components/idle/TownMap';
import { BattleScreen } from '../components/idle/BattleScreen';
import { Bag, catchUpPages, IdleSettings } from '../components/idle/IdleSettings';
import { PartyOverlay } from '../components/idle/PartyOverlay';
import { MonIcon } from '../components/idle/MonIcon';
import { Pokedex } from '../components/idle/Pokedex';
import { StarterScene } from '../components/idle/StarterScene';
import { MartScene } from '../components/idle/MartScene';
import { TownMenu } from '../components/idle/TownMenu';
import { UpgradeTree } from '../components/idle/UpgradeTree';
import { useEscape } from '../hooks/useEscape';
import { placeOf, placeTrack, useIdleActions, useIdleOverview, useIdlePlayback, useTownHere, type ClientIdleRun } from '../hooks/useIdle';
import { useRun } from '../hooks/useRun';
import { useToasts } from '../hooks/useToasts';
import { DEBUG_BUILD, useDebugEnabled } from '../utils/debug';
import { idleSpeed, useIdleSpeed } from '../utils/idleSpeed';
import { PAGE_WIDTH } from '../utils/layout';
import { commas } from '../utils/math';
import { BUTTON } from '../utils/styles';

// The party is an overlay over the game screen (PartyOverlay, the user's), not a tab.
type Tab = 'bag' | 'dex' | 'upgrades' | 'settings' | 'log';
const TABS: { id: Tab; label: string }[] = [
  { id: 'bag', label: 'Bag' },
  { id: 'dex', label: 'Pokédex' },
  { id: 'upgrades', label: 'Upgrades' },
  { id: 'settings', label: 'Settings' },
  { id: 'log', label: 'Log' },
];

/** A species' name, any region's (the last run's party may be another region's than the one picked: dexSpecies). */
const name = (id: number) => dexSpecies(id).name;

/** The battle music's kind for a battle (the Champion's, a gym leader's or the Elite Four's, a trainer's, a wild one). */
const battleKind = (trainer: string | undefined) => (!trainer ? 'wild' : trainer.startsWith('champion') ? 'champion' : trainer.startsWith('leader') || trainer.startsWith('elite-four') ? 'leader' : 'trainer');

/**
 * The Idle Adventure (`/idle`, from the Play tab's menu; README: Idle Adventure, issue #133): with no run under way,
 * Professor Oak's lab and the starters (later runs, the Pokédex's caught species too); under way, the run plays itself
 * (useIdlePlayback): the player walking the area's track, its battles a turn every TICK_MS, the towns going on by
 * themselves after a moment; the lab's and the town's questions, the notices and what happened while away in the
 * scene's text box (DialogueBox, the Battle Tower's and the Game Corner's). Under the scene, the party, bag, Pokédex,
 * settings and the run's log. A run never holds the Play tab (it runs on its own). Open to every account (the user's,
 * 2026-10-25; only in local debug before); its debug tools (the warp) only in a debug build with them on.
 */
export function IdlePage() {
  const overview = useIdleOverview();
  const actions = useIdleActions();
  const toasts = useToasts();
  const gender = useRun().overview.data?.playerGender === 'female' ? 'female' : 'male';
  const debugOn = useDebugEnabled();
  const debug = DEBUG_BUILD && debugOn;
  // Debug mode's ×3 speed (the user's, 2026-11-04: idleSpeed), set before the playback below reads it.
  const [speed, setFast] = useIdleSpeed(debug);
  const soundtrack = useMusicSettings()?.soundtrack ?? 'remastered';
  const [tab, setTab] = useState<Tab>('bag');
  // The new-run screen's tabs (the user's: the Pokédex and the upgrades take no more room than one of them).
  const [startTab, setStartTab] = useState<'dex' | 'upgrades'>('dex');
  // A new run's starters picked so far (the Starter slots upgrade, issue #270: up to its slots, then it starts).
  const [picks, setPicks] = useState<{ species: number; shiny: boolean }[]>([]);
  // Every slot filled: the professor asks whether to start the run with them (the user's), Yes or No.
  const [confirming, setConfirming] = useState(false);
  // The party overlay's open (kept as the scene changes: the map, a battle, a town).
  const [partyOpen, setPartyOpen] = useState(false);
  const [confirmQuit, setConfirmQuit] = useState(false);
  const data = overview.data;
  const run = data?.run ?? null;
  const active = run?.status === 'ACTIVE' ? run : null;
  const settings = data?.settings;
  // The region a new run starts in (the user's, issue #170): every region listed, those not open yet (Johto until a Kanto
  // run has beaten the Champion) greyed out with why, but in debug mode (the user's, 2026-11-04: any).
  const [pickGen, setPickGen] = useState<IdleGen>(1);
  const regions = data?.generations ?? [];
  const startable = (g: (typeof regions)[number]) => !g.locked || debug;
  const picked = regions.find((g) => g.gen === pickGen && startable(g)) ?? regions.find(startable);
  // The shown run's region's tables (its maps, species, areas) for everything on the page; Kanto's once it closes.
  const shownGen = active?.view.gen ?? (active ? 1 : (picked?.gen ?? 1));
  showGeneration(shownGen);
  useEffect(() => () => showGeneration(1), []);
  const { play, summary, closeSummary, actOn, acted, interrupt, throwBall, throwing } = useIdlePlayback(active, name, (m) => toasts.push('error', m));
  // A town on screen waits for the player however long (the user's): only time away is played by its wait.
  useTownHere(active);
  // What happened while away, a page at a time in the scene's text box (in place of its own line); Escape closes it.
  const [page, setPage] = useState(0);
  const pages = summary ? catchUpPages(summary) : [];
  const closeCatchUp = () => (setPage(0), closeSummary());
  const catchUp: Dialogue | null = summary ? { text: pages[Math.min(page, pages.length - 1)]!, answer: () => (page < pages.length - 1 ? setPage(page + 1) : closeCatchUp()) } : null;
  useEscape(closeCatchUp, !!summary);

  // The music (auto play), as FireRed plays it where the player is: the battle's theme, the Hall of Fame once won, Oak's
  // lab with no run under way (its starters), otherwise the map's own song; Surfing on any water the player surfs (cave
  // water too), but on Route 23, Victory Road and the Indigo Plateau (Overworld_MusicCanOverrideMapMusic; Emerald's
  // surfing plays it everywhere: Overworld_PlaySpecialMapMusic); the bike's on the Cycling Road (Route 17), where the
  // game puts the player on the bike.
  const place = active ? (play.place ?? placeOf(active.view)) : null;
  const area = place ? areas()[place.area] : null;
  let mapName: string | null = active ? null : inGeneration(picked?.gen, () => generation().lab);
  let surfing = false;
  if (area && 'legs' in area) {
    const leg = area.legs[Math.min(place!.leg, area.legs.length - 1)]!;
    const track = placeTrack(place!);
    const step = track[Math.min(place!.step, track.length - 1)]!;
    mapName = leg.maps[step[0]]!;
    surfing = (step[4][1] === 'w' || step[4][1] === 'p') && (generation().game === 'emerald' || !/^(Route23|VictoryRoad_|IndigoPlateau_)/.test(mapName));
  } else if (area && 'map' in area) mapName = area.map;
  // Diamond's maps have a song of their own by night (its 20:00 to 4:00, on the run's clock).
  const hour = active ? hourOf(active.view) : null;
  const night = hour !== null && (hour >= 20 || hour < 4);
  const mapMusic = mapName ? ((night && mapView(mapName).nightMusic) || mapView(mapName).music) : null;
  const cycling = mapName === 'Route17';
  // A battle's song from its trainer's "!" (or a wild one's flash) on (`cue`, the user's), the same song into the battle.
  // Only while a run is under way: given up, the lab's song at once (the user's).
  const fight = active ? (play.battle ?? play.cue) : null;
  useMusicCue(
    fight
      ? idleMusic(soundtrack, { battle: battleKind(fight.trainer), id: `${run?.id}:${play.segment}` }, shownGen)
      : run?.view.phase === 'won'
        ? idleMusic(soundtrack, { won: true }, run.view.gen ?? 1)
        : mapMusic
          ? idleMusic(soundtrack, { map: mapMusic, surfing, cycling }, shownGen)
          : null,
  );

  // The maps it will show next, fetched ahead (the user's: no map drawing in bit by bit).
  usePreloadMaps(place ? place.area : null);

  // Randomized starters (the user's): three of the region's starters the account can pick, drawn once for the screen (again
  // for another region or a changed list).
  const randomOn = randomStarters(activeUpgrades(data?.upgrades.owned, data?.settings.upgradeLevels));
  const pickable = picked?.starters.join(',') ?? '';
  const offered = useMemo(() => (randomOn && pickable ? sampleStarters(pickable.split(',').map(Number)) : undefined), [randomOn, pickable]);
  if (overview.error && !data) return <p className={`${PAGE_WIDTH} text-red-400`}>{overview.error.message}</p>;
  if (!data || !settings) return <p className={`${PAGE_WIDTH} text-slate-400`}>Loading…</p>;

  const failed = (e: unknown) => toasts.push('error', e instanceof Error ? e.message : 'Something went wrong. Please try again.');
  // Acting on the server's newest version (a segment playing is saved already), and telling the playback the answer.
  const act = (action: IdleAction) =>
    active &&
    actions
      .act(actOn(active), action)
      // Stop, Continue run and the Town Map's moves act at once: the segment on screen dropped (`interrupt`).
      .then((r) => (cuts(action) ? interrupt(r.run) : acted(r.run, action)))
      .catch(failed);
  // A purchase in the store: whether it went through (the buy screen says "Here you are!" only then).
  const trade = (type: 'BUY' | 'SELL') => (item: string, count: number) =>
    active
      ? actions
          .act(actOn(active), { type, item, count })
          .then((r) => (acted(r.run, { type, item, count }), true))
          .catch((e: unknown) => (failed(e), false))
      : Promise.resolve(false);
  const buy = trade('BUY');
  // A sale in the store (the user's, 2026-11-28: half the Mart's price), the same way.
  const sell = trade('SELL');
  // A new run: once every slot is filled the professor asks "Start the run with …?" (the user's), Yes starting it, No taking
  // the last pick back; or at once with Start with these. Each species once, a pick chosen again taken back (the user's).
  const slots = starterSlots(activeUpgrades(data?.upgrades.owned, data?.settings.upgradeLevels));
  const begin = (list: { species: number; shiny: boolean }[]) =>
    picked &&
    list.length > 0 &&
    actions
      .start(list[0]!.species, list[0]!.shiny, picked.gen, !!picked.locked, list.slice(1))
      .then(() => (setPicks([]), setConfirming(false)))
      .catch(failed);
  const start = (id: number, shiny = false) => {
    if (picks.some((p) => p.species === id)) return (setConfirming(false), setPicks(picks.filter((p) => p.species !== id)));
    if (picks.length >= slots) return toasts.push('warning', 'Every slot is filled: click a chosen Pokémon to take it back');
    const next = [...picks, { species: id, shiny }];
    setPicks(next);
    if (next.length >= slots) setConfirming(true);
  };
  /** "A", "A and B", "A, B and C": the picks' names for the question. */
  const listed = (names: string[]) => (names.length < 2 ? (names[0] ?? '') : `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`);
  const confirm =
    confirming && picks.length > 0
      ? {
          text: `Start the run with ${listed(picks.map((p) => `${p.shiny ? 'shiny ' : ''}${name(p.species)}`))}?`,
          onAnswer: (yes: boolean) => (yes ? void begin(picks) : (setConfirming(false), setPicks(picks.slice(0, -1)))),
        }
      : null;
  // The upgrades in effect: the tiers bought, as far as each is switched on (the user's: a bought tier can be switched off).
  const upgradesOn = activeUpgrades(data?.upgrades.owned, data?.settings.upgradeLevels);
  // The upgrade tree (issue #270): in debug mode every tier free and a button taking them all back (the user's).
  const upgradesPanel = data && (
    <div className="space-y-2">
      <UpgradeTree
        account={data.upgrades}
        active={upgradesOn}
        busy={actions.busy}
        free={debug}
        onBuy={(id) => void actions.buyUpgrade(id, debug).catch(failed)}
        onToggle={(id, tier) => void actions.settings({ upgradeLevels: { ...data.settings.upgradeLevels, [id]: toggledLevel(upgradesOn, id, tier) } }).catch(failed)}
      />
      {DEBUG_BUILD && debug && (
        <button className={BUTTON} disabled={actions.busy} onClick={() => void actions.resetUpgrades().catch(failed)}>
          Reset upgrades
        </button>
      )}
    </div>
  );
  const v = run?.view;
  // The party over the game screen (the user's): its button in the screen's top right corner, its slots sliding out; and
  // the Town Map's button in its top left corner, on every scene (the user's, in place of the mode drop-down), and the
  // map, opened, over everything.
  const overlays = () =>
    active && v ? (
      <>
        <PartyOverlay
          party={v.party}
          bag={v.bag}
          busy={actions.busy}
          pending={v.pendingChanges}
          open={partyOpen}
          onToggle={setPartyOpen}
          onAct={act}
          // A catch with the party full (the user's): which party Pokémon it replaces, or Release, in the party itself.
          replacing={v.choosing ?? null}
          onReplace={(uid) => void act({ type: 'CAUGHT_CHOICE', ...(uid && { replace: uid }) })}
        />
        <TownMap view={v} busy={actions.busy} gender={gender} onAct={act} />
      </>
    ) : null;
  const over = run && run.status !== 'ACTIVE';

  return (
    <div className={`${PAGE_WIDTH} space-y-4`}>
      <PageHeader
        title="Idle Adventure"
        info={active && v ? `${v.areaName}${v.phase === 'grinding' ? ` (grinding to Lv. ${v.grindTarget})` : v.loop ? (v.loop.kind === 'fish' ? ' (fishing)' : ' (grinding)') : ''} · ${v.badges.length} badge${v.badges.length === 1 ? '' : 's'} · ₱${commas(v.money)}` : inGeneration(picked?.gen, () => `Walk ${generation().region} from ${generation().home} to ${generation().league.name}`)}
        actions={
          active ? (
            <span className="flex items-center gap-2">
              {/* (Auto-grinding is quit with the Town Map's Stop or Continue run, the user's: no button of its own.) */}
              {
            confirmQuit ? (
              <span className="flex items-center gap-2 text-sm">
                Give up this run? Its ₱ are lost (only beating the Champion banks them).
                <button className="rounded bg-red-700 px-3 py-1 text-sm hover:bg-red-600" onClick={() => (setConfirmQuit(false), void act({ type: 'GIVE_UP' }))}>
                  Give up
                </button>
                <button className={BUTTON} onClick={() => setConfirmQuit(false)}>
                  Keep going
                </button>
              </span>
            ) : (
              <button className={BUTTON} onClick={() => setConfirmQuit(true)}>
                Give up
              </button>
            )}
            </span>
          ) : undefined
        }
      />

      {active && <TickMeter turn={play.battle ? play.turn : null} tickAt={play.tickAt} />}

      {/* The scene: the starter's lab, the area walked, a battle, or the town's choice. */}
      {!active ? (
        <div className="space-y-3">
          {over && v && (
            <section className="rounded-lg bg-slate-800 p-4 ring-1 ring-slate-600">
              <h3 className="text-lg font-semibold">{v.phase === 'won' ? 'You became the Champion!' : 'Your last run is over.'}</h3>
              <p className="text-sm text-slate-300">
                {v.badges.length} badges, {v.totals.battles} battles, {v.totals.caught} Pokémon caught. {v.phase === 'won' ? `Its ₱${commas(v.money)} went to the bank.` : `Its ₱${commas(v.money)} were lost: only beating the Champion banks them.`}
              </p>
              <div className="mt-2 flex gap-2">
                {v.party.map((m) => (
                  <span key={m.uid} className="flex items-center text-xs text-slate-300" title={name(m.species)}>
                    <MonIcon id={m.species} />
                    {m.level}
                  </span>
                ))}
              </div>
            </section>
          )}
          {regions.length > 1 && (
            <label className="flex flex-wrap items-center gap-2 text-sm">
              Region
              <select className="rounded bg-slate-700 px-2 py-1" value={picked?.gen} onChange={(e) => (setPickGen(Number(e.target.value) as IdleGen), setPicks([]), setConfirming(false))}>
                {regions.map((g) => (
                  <option key={g.gen} value={g.gen} disabled={!startable(g)} title={g.locked ?? undefined}>
                    {g.region}
                    {g.locked ? (debug ? ' (debug: locked)' : ' (locked)') : ''}
                  </option>
                ))}
              </select>
              {regions.filter((g) => g.locked && !debug).map((g) => (
                <span key={g.gen} className="text-slate-400">
                  {g.locked}.
                </span>
              ))}
            </label>
          )}
          {slots > 1 && (
            <div className="flex flex-wrap items-center gap-2 text-sm">
              <span>
                Pick up to {slots} starters ({picks.length} of {slots} chosen).
              </span>
              {picks.length > 0 && (
                <>
                  <button className={BUTTON} disabled={actions.busy} onClick={() => void begin(picks)}>
                    Start with {picks.length === 1 ? 'it' : 'these'}
                  </button>
                  <button className={BUTTON} disabled={actions.busy} onClick={() => setPicks([])}>
                    Clear
                  </button>
                </>
              )}
            </div>
          )}
          <StarterScene key={picked?.gen} gender={gender} busy={actions.busy} onPick={(id) => start(id)} dialogue={catchUp} slots={slots} picks={picks} options={offered} confirm={confirm} />
          {(() => {
            // The Pokédex (to start from: any species caught, from the second run) and the upgrades, on tabs (the user's).
            const fromDex = !!picked && (picked.starters.length > 3 || picked.shinyStarters.length > 0);
            const shown = fromDex ? startTab : 'upgrades';
            const tabs: { id: 'dex' | 'upgrades'; label: string }[] = [...(fromDex ? [{ id: 'dex' as const, label: 'Pokédex' }] : []), { id: 'upgrades', label: 'Upgrades' }];
            return (
              <section className="space-y-3">
                <div className="flex flex-wrap gap-1 border-b border-slate-700">
                  {tabs.map((t) => (
                    <button key={t.id} className={`rounded-t px-3 py-1.5 text-sm ${shown === t.id ? 'bg-slate-700 font-semibold text-yellow-300' : 'text-slate-400 hover:text-slate-100'}`} onClick={() => setStartTab(t.id)}>
                      {t.label}
                    </button>
                  ))}
                </div>
                {shown === 'dex' && picked && (
                  <>
                    <p className="text-sm text-slate-400">Any species you've caught, at level 5 with its best IVs and EVs on record.</p>
                    <Pokedex dex={data.dex} gen={picked.gen} starters={picked.starters} shinyStarters={picked.shinyStarters} onPick={(id, shiny) => start(id, shiny)} busy={actions.busy} />
                  </>
                )}
                {shown === 'upgrades' && upgradesPanel}
              </section>
            );
          })()}
          <ReturnToPlay />
        </div>
      ) : v?.phase === 'town' && v.inStore ? (
        // In the town's Poké Mart (the user's): the town waits until the player leaves.
        <MartScene key={v.area} run={active} gender={gender} busy={actions.busy} onBuy={buy} onSell={sell} onLeave={() => void act({ type: 'LEAVE_STORE' })} dialogue={catchUp} buyChildren={overlays()}>
          {overlays()}
        </MartScene>
      ) : v?.phase === 'town' ? (
        <TownMenu
          run={active}
          gender={gender}
          busy={actions.busy}
          onGym={() => void act({ type: 'GYM' })}
          onGrind={() => void act({ type: 'GRIND' })}
          onStore={() => void act({ type: 'VISIT_STORE' })}
          onContinue={() => void act({ type: 'CONTINUE_RUN' })}
          dialogue={catchUp}
        >
          {overlays()}
        </TownMenu>
      ) : play.battle ? (
        <BattleScreen
          battle={play.battle}
          shown={play.shown}
          gender={gender}
          dialogue={catchUp}
          onThrow={() => throwBall()}
          onThrowMaster={(active?.view.bag['master-ball'] ?? 0) > 0 ? () => throwBall(true) : undefined}
          throwing={throwing}
        >
          {overlays()}
        </BattleScreen>
      ) : (
        <AreaScene playback={play} gender={gender} bike={tierOf(active?.view.upgrades, 'shoes') >= 2} dialogue={catchUp ?? (play.notice ? { text: play.notice, choices: [], instant: true, answer: () => {} } : null)}>
          {!play.entering && overlays()}
          {play.entering && <SceneTransition />}
        </AreaScene>
      )}


      {active && v && (
        <section className="space-y-3">
          <div className="flex flex-wrap gap-1 border-b border-slate-700">
            {TABS.map((t) => (
              <button key={t.id} className={`rounded-t px-3 py-1.5 text-sm ${tab === t.id ? 'bg-slate-700 font-semibold text-yellow-300' : 'text-slate-400 hover:text-slate-100'}`} onClick={() => setTab(t.id)}>
                {t.label}
              </button>
            ))}
          </div>
          {tab === 'bag' && <Bag bag={v.bag} />}
          {tab === 'dex' && (
            <Pokedex
              dex={data.dex}
              alwaysCatch={settings.alwaysCatch}
              onAlwaysCatch={(species, on) => void actions.settings({ alwaysCatch: on ? [...settings.alwaysCatch.filter((s) => s !== species), species] : settings.alwaysCatch.filter((s) => s !== species) }).catch(failed)}
            />
          )}
          {tab === 'upgrades' && upgradesPanel}
          {tab === 'settings' && <IdleSettings settings={settings} busy={false} onChange={(s) => void actions.settings(s).catch(failed)} />}
          {tab === 'log' && (
            <ul className="space-y-1 text-sm text-slate-300">
              {[...v.log].reverse().map((line, i) => (
                <li key={i}>{line}</li>
              ))}
            </ul>
          )}
          <Badges badges={v.badges} />
          {debug && <DebugWarp run={active} onWarp={(id) => void actions.warp(active, id).catch(failed)} />}
          {debug && <DebugCheats run={active} onMoney={() => void actions.money(active).catch(failed)} onCatch={(on) => void actions.sureCatch(active, on).catch(failed)} fast={speed > 1} onFast={setFast} />}
        </section>
      )}
      <Toasts toasts={toasts.toasts} />
    </div>
  );
}

/**
 * The game's tick (TICK_MS), only in a battle (the user's): its turn and a narrow bar filling over the turn, from when it
 * began. Out of one (and before the first turn) its row is kept, unseen, so the scene doesn't jump as battles come and go.
 */
function TickMeter({ turn, tickAt }: { turn: number | null; tickAt: number }) {
  return (
    <div className={`mx-auto flex w-full max-w-60 items-center gap-2 text-xs text-slate-400 ${turn === null ? 'invisible' : ''}`} aria-hidden={turn === null || undefined}>
      <span className="shrink-0 tabular-nums">Turn {turn ?? 0}</span>
      <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-slate-700">
        {turn !== null && <div key={`${tickAt}:${turn}`} className="h-full origin-left rounded-full bg-yellow-300" style={{ animation: `idle-tick ${TICK_MS / idleSpeed()}ms linear 1 both` }} />}
      </div>
      <span className="shrink-0 tabular-nums">{Math.round(TICK_MS / idleSpeed() / 100) / 10} s</span>
    </div>
  );
}

/** The run's badges (the run's own: no account badges, those are the Badge Challenge's). */
function Badges({ badges }: { badges: string[] }) {
  if (!badges.length) return null;
  return <p className="text-xs text-slate-400">Badges: {badges.join(', ')}</p>;
}

/** Debug (debug builds only, refused in production): ₱1,000,000 more for the run, every ball thrown catching, and ×3 speed. */
function DebugCheats({ run, onMoney, onCatch, fast, onFast }: { run: ClientIdleRun; onMoney: () => void; onCatch: (on: boolean) => void; fast: boolean; onFast: (on: boolean) => void }) {
  return (
    <div className="flex flex-wrap items-center gap-3 text-xs text-slate-400">
      <label className="flex items-center gap-1.5" title="Every wait, step and animation three times faster (from the next segment)">
        <input type="checkbox" checked={fast} onChange={(e) => onFast(e.target.checked)} />
        Debug: ×3 speed
      </label>
      <button className={BUTTON} onClick={onMoney}>
        Debug: +₱1,000,000
      </button>
      <label className="flex items-center gap-1.5">
        <input type="checkbox" checked={!!run.view.debugCatch} onChange={(e) => onCatch(e.target.checked)} />
        Debug: every ball catches
      </label>
    </div>
  );
}

/** Debug (debug builds only, refused in production): warps the run to an area's start. */
function DebugWarp({ run, onWarp }: { run: ClientIdleRun; onWarp: (area: string) => void }) {
  return (
    <label className="flex items-center gap-2 text-xs text-slate-400">
      Debug: warp to
      <select className="rounded bg-slate-700 px-2 py-1 ring-1 ring-slate-600" value={areas()[run.view.area]!.id} onChange={(e) => onWarp(e.target.value)}>
        {areas().map((a) => (
          <option key={a.id} value={a.id}>
            {a.name}
            {a.kind === 'gym' ? ` (${(a as WalkArea).leader})` : ''}
          </option>
        ))}
      </select>
    </label>
  );
}
