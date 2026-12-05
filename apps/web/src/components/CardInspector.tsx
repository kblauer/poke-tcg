import AddIcon from '@mui/icons-material/Add';
import CloseIcon from '@mui/icons-material/Close';
import RemoveIcon from '@mui/icons-material/Remove';
import StarIcon from '@mui/icons-material/Star';
import StarBorderIcon from '@mui/icons-material/StarBorder';
import ExpandMoreIcon from '@mui/icons-material/ExpandMore';
import { EFFECT_MOMENTS, flairFor, FLAIR_SLOTS, holoPattern, isEffectSlot, type EffectMoment, type FlairSlot } from '@poke-tcg/campaign';
import { useContext, useRef, useState } from 'react';
import { useEscape } from '../hooks/useEscape';
import { useIsPhone } from '../hooks/useIsPhone';
import { useScrollLock } from '../hooks/useScrollLock';
import { legendHalves, type CatalogCard } from '../utils/cardList';
import { CardViewer, LegendArtViewer } from './CardViewer';
import { FlairEffect, type Box } from './FlairEffect';
import { FlairPicker } from './FlairPicker';
import { CatalogContext } from './InspectContext';

const small = 'flex rounded bg-slate-600 p-1 hover:bg-slate-500 disabled:opacity-30';

/** What a click or tap in the view leaves alone: the card itself, its controls and their rows. Anywhere else closes it. */
const KEEP_OPEN = 'button, input, a, [data-keep-open]';

/**
 * A card shown large in the middle of the screen, as holding it does, but staying open (right-clicking a card, see
 * CardInspectProvider) until Escape, its × (top right) or a click anywhere but the card and its controls (beside the
 * card too). Opened by a long press, it ignores the finger lifting (the
 * click that ends the press lands on it): only a press that starts on it closes it. With a deck open (`deck`), − and + change its copies in
 * the deck; + is disabled with the reason when the card can't be added. In the deck builder (`craft`), Craft unlocks the
 * card for Stardust. The page behind it doesn't scroll while it's open (useScrollLock), and it fits the window: the card
 * shrinks to leave room for the rest (CardViewer). The ★ button (`favorite`) adds the card to the account's favorites, or takes it out. For a holo,
 * `unlocked` is how many copies the account has (see useUnlocked's `holoCopies`), shown above it. Under it, the card
 * flair the card can be given (FlairPicker: a holo's patterns, a low-rarity card's borders, a Pokémon's effects), previewed on the card:
 * only in the Collection's view (`flair`, the user's, 2026-11-06), and on a phone in one Card flair box, closed until opened, so
 * the card has the room. A Pokémon LEGEND half has View connected art (the user's, 2026-12-05): both halves side by side,
 * completing the art (`LegendArtViewer`), and View single card back.
 */
export function CardInspector({
  card,
  locked,
  deck,
  buildAround,
  craft,
  favorite,
  unlocked,
  onClose,
  flair = false,
}: {
  card: CatalogCard;
  locked: boolean;
  deck?: { name: string; copies: number; blocked: string | null; onChange: (by: 1 | -1) => void };
  /** The deck builder's Auto-fill around this card (AutoFillDialog), and why it can't be now (or null). */
  buildAround?: { blocked: string | null; onClick: () => void };
  /** The deck builder's crafting: the card's Stardust cost, the Stardust held, and why it can't be crafted (or null). */
  craft?: { cost: number; stardust: number; blocked: string | null; pending: boolean; error?: string; onCraft: () => void };
  /** Whether the card is one of the account's favorites, and adding or taking it out. */
  favorite?: { on: boolean; onToggle: () => void };
  /** How many copies of the card the account has unlocked, for a card that counts them. */
  unlocked?: number;
  onClose: () => void;
  /** The flair options (FlairPicker): only the Collection's (the user's, 2026-11-06). */
  flair?: boolean;
}) {
  /** A press has started on it since it opened. */
  const pressed = useRef(false);
  /** The flair previewed on the card in each slot (FlairPicker): a key, null for its own look; a slot not in it shows the one in use. */
  const [preview, setPreview] = useState<Partial<Record<FlairSlot, string | null>>>({});
  /** An effect played on the card shown (an effect chip clicked): a new `id` plays it again. */
  const [played, setPlayed] = useState<{ id: number; effect: string; moment: EffectMoment; box: Box } | null>(null);
  const overlay = useRef<HTMLDivElement>(null);
  const phone = useIsPhone();
  /** On a phone, the flair box opened (closed, it drops every preview). */
  const [flairOpen, setFlairOpen] = useState(false);
  /** A LEGEND's two halves, in order (legendHalves), and whether they're shown together. */
  const halves = legendHalves(card, useContext(CatalogContext));
  const [connected, setConnected] = useState(false);
  const slots = flair ? FLAIR_SLOTS.filter((slot) => flairFor(card, slot).length) : [];
  const play = (slot: FlairSlot, effect: string) => {
    // Over the card itself (the holo card in the viewer), not the room around it.
    const el = overlay.current?.querySelector('.card');
    if (!el || !isEffectSlot(slot)) return;
    const { left, top, width, height } = el.getBoundingClientRect();
    setPlayed((p) => ({ id: (p?.id ?? 0) + 1, effect, moment: EFFECT_MOMENTS[slot], box: { left, top, width, height } }));
  };
  const picker = (slot: FlairSlot) => (
    <FlairPicker
      key={slot}
      card={card}
      slot={slot}
      locked={locked}
      preview={preview[slot]}
      onPreview={(key) => setPreview(({ [slot]: _, ...rest }) => (key === undefined ? rest : { ...rest, [slot]: key }))}
      onPlay={(effect) => play(slot, effect)}
    />
  );
  useScrollLock(true, overlay);
  useEscape(onClose);
  return (
    <div
      // Above everything, the game's dialogs and hover preview included; clicks in it don't cancel a move in progress.
      data-keep-action
      ref={overlay}
      className="fixed inset-0 z-[1200] flex overflow-y-auto overscroll-contain bg-black/80 p-4"
      role="dialog"
      aria-label={card.name}
      onPointerDown={() => (pressed.current = true)}
      onClick={(e) => pressed.current && !(e.target as Element).closest(KEEP_OPEN) && onClose()}
      // Right-clicking another spot closes it, without the browser's menu.
      onContextMenu={(e) => {
        e.preventDefault();
        if (pressed.current && !(e.target as Element).closest(KEEP_OPEN)) onClose();
      }}
    >
      <button className="fixed right-3 top-3 z-10 flex rounded-full bg-slate-800/80 p-2 text-slate-200 ring-1 ring-slate-600 transition hover:bg-slate-700 hover:text-slate-50" onClick={onClose} aria-label="Close" title="Close">
        <CloseIcon />
      </button>
      {/* The window's height: the card shrinks to leave room for its text and controls (CardViewer). */}
      <div className={`mx-auto flex h-full w-full flex-col items-center gap-3 ${halves && connected ? 'max-w-4xl' : 'max-w-lg'}`}>
        {halves && connected ? (
          <LegendArtViewer halves={halves} />
        ) : (
          <CardViewer
            card={card}
            locked={locked}
            pattern={preview.pattern === undefined ? undefined : (holoPattern(preview.pattern) ?? null)}
            border={preview.border}
          />
        )}
        {halves && (
          <button
            data-keep-open
            className="rounded-lg bg-slate-700 px-3 py-1.5 text-sm ring-1 ring-slate-600 transition hover:bg-slate-600"
            aria-pressed={connected}
            onClick={() => setConnected(!connected)}
          >
            {connected ? 'View single card' : 'View connected art'}
          </button>
        )}
        {unlocked !== undefined && (
          <p className="text-sm text-slate-300">
            Unlocked: <span className="font-semibold tabular-nums text-fuchsia-300">{unlocked}</span> {unlocked === 1 ? 'copy' : 'copies'}
          </p>
        )}
        {favorite && (
          <button
            className={`flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-sm ring-1 transition active:scale-95 ${favorite.on ? 'bg-yellow-300/15 text-yellow-300 ring-yellow-300/60 hover:bg-yellow-300/25' : 'bg-slate-800 text-slate-200 ring-slate-600 hover:bg-slate-700'}`}
            aria-pressed={favorite.on}
            onClick={favorite.onToggle}
          >
            {favorite.on ? <StarIcon sx={{ fontSize: 18 }} /> : <StarBorderIcon sx={{ fontSize: 18 }} />}
            {favorite.on ? 'Favorite' : 'Add to favorites'}
          </button>
        )}
        {deck && (
          <div data-keep-open className="flex items-center gap-3 rounded-lg bg-slate-800 px-3 py-2 text-sm ring-1 ring-slate-600">
            <span className="max-w-56 truncate text-slate-400">In {deck.name || 'this deck'}</span>
            <button className={small} disabled={deck.copies === 0} onClick={() => deck.onChange(-1)} aria-label={`Remove a ${card.name}`}>
              <RemoveIcon sx={{ fontSize: 16 }} />
            </button>
            <span className="w-5 text-center font-semibold tabular-nums">{deck.copies}</span>
            <button className={small} disabled={deck.blocked !== null} title={deck.blocked ?? undefined} onClick={() => deck.onChange(1)} aria-label={`Add a ${card.name}`}>
              <AddIcon sx={{ fontSize: 16 }} />
            </button>
          </div>
        )}
        {deck?.blocked && <p className="text-xs text-amber-300">{deck.blocked}.</p>}
        {/* Auto-fill around this card (the user's, 2026-11-28: AutoFillDialog), on its own so it shows with no deck open too. */}
        {buildAround && (
          <button
            data-keep-open
            className="rounded-lg bg-slate-700 px-3 py-1.5 text-sm ring-1 ring-slate-600 transition hover:bg-slate-600 disabled:opacity-40 disabled:hover:bg-slate-700"
            disabled={buildAround.blocked !== null}
            title={buildAround.blocked ?? 'Auto-fill a deck around this card'}
            onClick={buildAround.onClick}
          >
            Build a deck around it
          </button>
        )}
        {craft && (
          <div data-keep-open className="flex items-center gap-3 rounded-lg bg-slate-800 px-3 py-2 text-sm ring-1 ring-slate-600">
            <span className="text-slate-400">
              Stardust <span className="font-semibold text-sky-200">{craft.stardust}</span>
            </span>
            <button
              className="rounded bg-sky-700 px-3 py-1 font-semibold transition hover:bg-sky-600 active:scale-95 disabled:opacity-40 disabled:hover:bg-sky-700"
              disabled={craft.blocked !== null || craft.pending}
              title={craft.blocked ?? `Unlock ${card.name} for ${craft.cost} Stardust`}
              onClick={craft.onCraft}
            >
              {craft.pending ? 'Crafting…' : `Craft for ${craft.cost}`}
            </button>
          </div>
        )}
        {craft && (craft.error ?? craft.blocked) && <p className="text-xs text-amber-300">{craft.error ?? craft.blocked}.</p>}
        {slots.length > 0 &&
          (phone ? (
            <div data-keep-open className="flex w-full flex-col gap-2 rounded-lg bg-slate-800 text-sm ring-1 ring-slate-600">
              <button
                className="flex items-center gap-2 rounded-lg px-3 py-2 text-left transition hover:bg-slate-700/60"
                aria-expanded={flairOpen}
                onClick={() => {
                  if (flairOpen) setPreview({});
                  setFlairOpen(!flairOpen);
                }}
              >
                <span className="flex-1 font-semibold">Card flair</span>
                <ExpandMoreIcon sx={{ fontSize: 20 }} className={`text-slate-400 transition-transform ${flairOpen ? 'rotate-180' : ''}`} />
              </button>
              {flairOpen && <div className="flex flex-col gap-2 px-2 pb-2">{slots.map(picker)}</div>}
            </div>
          ) : (
            slots.map(picker)
          ))}
        {played && <FlairEffect key={played.id} effect={played.effect} moment={played.moment} box={played.box} onDone={() => setPlayed(null)} />}
      </div>
    </div>
  );
}
