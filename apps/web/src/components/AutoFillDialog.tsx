import { GENERATIONS } from '@poke-tcg/campaign';
import { useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { useEscape } from '../hooks/useEscape';
import { useTRPC } from '../lib/trpc';
import { cardTitle, type CatalogCard } from '../utils/cardList';
import { deckSize, generationsOf, withCards, type DeckEntry } from '../utils/deckBuilder';
import { BUTTON as button, DIALOG, DIALOG_BACKDROP } from '../utils/styles';
import { EnergyIcon } from './EnergyIcon';

type DeckType = 'grass' | 'fire' | 'water' | 'lightning' | 'psychic' | 'fighting' | 'darkness' | 'metal';

/** A generation's number from a card's set, or null (basic Energy, another era). */
const generationOf = (card: CatalogCard) => Number(Object.entries(GENERATIONS).find(([, g]) => g.poolSets.includes(card.setId))?.[0] ?? 0) || null;

/**
 * The deck builder's Auto-fill (the user's, 2026-11-28): the open deck filled up to 60 cards around what it holds (an
 * empty deck built from scratch) by the gym leader's deck generator (decks.autoFill, fillDeck): a generation's cards,
 * the player's own or any card of the sets whose packs they've unlocked, in one to three Energy types (none: the deck's own,
 * or picked), around a card (`around`, picked with Build around in a card's right-click view). Fill keeps the dialog's
 * choices and puts the cards in the deck, unsaved; each Fill rolls again.
 */
export function AutoFillDialog({
  entries,
  byId,
  around,
  onClearAround,
  onFilled,
  onClose,
}: {
  entries: DeckEntry[];
  byId: Map<string, CatalogCard>;
  around: CatalogCard | null;
  onClearAround: () => void;
  onFilled: (entries: DeckEntry[], added: number) => void;
  onClose: () => void;
}) {
  useEscape(onClose);
  const trpc = useTRPC();
  const queryClient = useQueryClient();
  // The generation: the card built around's, else the deck's own, else Kanto's.
  const [generation, setGeneration] = useState(() => (around && generationOf(around)) || generationsOf(withCards(entries, byId))[0] || 1);
  const [source, setSource] = useState<'unlocked' | 'sets'>('unlocked');
  const [types, setTypes] = useState<DeckType[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const deckTypes = Object.keys(GENERATIONS[generation]!.deckRules.basicEnergy) as DeckType[];
  const aroundGen = around && generationOf(around);
  const full = deckSize(entries) >= 60;
  const toggle = (t: DeckType) => setTypes((now) => (now.includes(t) ? now.filter((x) => x !== t) : [...now, t].slice(-3)));

  const fill = async () => {
    setBusy(true);
    setError(null);
    try {
      const cards = await queryClient.fetchQuery(
        trpc.decks.autoFill.queryOptions(
          { cards: entries, generation, source, types: types.filter((t) => deckTypes.includes(t)), ...(around && aroundGen === generation && { around: around.id }) },
          { staleTime: 0, gcTime: 0 },
        ),
      );
      onFilled(cards, deckSize(cards) - deckSize(entries));
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Something went wrong. Please try again.');
    } finally {
      setBusy(false);
    }
  };

  const choice = (on: boolean) => `rounded px-3 py-1 text-xs ring-1 transition ${on ? 'bg-slate-600 text-slate-50 ring-slate-400' : 'bg-slate-900 text-slate-300 ring-slate-600 hover:bg-slate-700'}`;
  return (
    <div className={`${DIALOG_BACKDROP} z-[1050]`} onClick={onClose}>
      <div role="dialog" aria-label="Auto-fill" className={`${DIALOG} w-full max-w-md space-y-4 p-4 text-sm`} onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between">
          <h3 className="font-semibold">Auto-fill</h3>
          <button className="rounded px-2 text-slate-400 hover:bg-slate-700 hover:text-slate-100" onClick={onClose} aria-label="Close">
            ×
          </button>
        </div>
        <p className="text-xs text-slate-400">
          {deckSize(entries) ? 'Fills the deck up to 60 cards around the ones in it' : 'Builds a whole deck'}: Pokémon lines, Trainers and Energy, as the gym leaders' decks are built.
        </p>
        <div className="space-y-1">
          <h4 className="text-xs font-semibold uppercase tracking-wide text-slate-400">Generation</h4>
          <div className="flex flex-wrap gap-1">
            {Object.entries(GENERATIONS).map(([id, g]) => (
              <button key={id} className={choice(generation === Number(id))} onClick={() => (setGeneration(Number(id)), setTypes([]))}>
                {g.region}
              </button>
            ))}
          </div>
        </div>
        <div className="space-y-1">
          <h4 className="text-xs font-semibold uppercase tracking-wide text-slate-400">Cards</h4>
          <div className="flex flex-wrap gap-1">
            <button className={choice(source === 'unlocked')} onClick={() => setSource('unlocked')}>
              My unlocked cards
            </button>
            <button className={choice(source === 'sets')} onClick={() => setSource('sets')}>
              Any card from my unlocked packs
            </button>
          </div>
          {source === 'sets' && <p className="text-xs text-slate-400">Cards you don't have make the deck locked until you win or craft them.</p>}
        </div>
        <div className="space-y-1">
          <h4 className="text-xs font-semibold uppercase tracking-wide text-slate-400">Energy types (up to 3; none: the deck's own)</h4>
          <div className="flex flex-wrap gap-1">
            {deckTypes.map((t) => (
              <button key={t} className={`${choice(types.includes(t))} flex items-center gap-1 capitalize`} aria-pressed={types.includes(t)} onClick={() => toggle(t)}>
                <EnergyIcon type={t} />
                {t}
              </button>
            ))}
          </div>
        </div>
        <div className="space-y-1">
          <h4 className="text-xs font-semibold uppercase tracking-wide text-slate-400">Build around</h4>
          {around ? (
            <div className="flex items-center gap-2">
              <span className="truncate">{cardTitle(around)}</span>
              <button className="rounded px-2 text-slate-400 hover:bg-slate-700 hover:text-slate-100" onClick={onClearAround} aria-label="Don't build around it">
                ×
              </button>
              {aroundGen !== generation && <span className="text-xs text-amber-300">Not one of this generation's cards: left out.</span>}
            </div>
          ) : (
            <p className="text-xs text-slate-400">Right-click a card (long press on a phone) and choose Build around.</p>
          )}
        </div>
        {error && <p className="text-xs text-red-400">{error}</p>}
        <div className="flex justify-end gap-2">
          <button className={`${button} bg-slate-700 hover:bg-slate-600`} onClick={onClose}>
            Cancel
          </button>
          <button className={`${button} bg-emerald-600 font-semibold hover:bg-emerald-500`} disabled={busy || full} title={full ? 'The deck already has 60 cards' : undefined} onClick={() => void fill()}>
            {busy ? 'Filling…' : 'Fill'}
          </button>
        </div>
      </div>
    </div>
  );
}
