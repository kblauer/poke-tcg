import { energyProvided, lookupCard, type CardDef, type CardLibrary, type InPlayPokemon } from '@poke-tcg/game-engine';
import { useContext, type Ref } from 'react';
import { typeColor } from '../utils/cardColors';
import { conditionTags } from '../utils/conditionTags';
import { LARGE_CARD, SMALL_CARD } from '../utils/layout';

/** Badges for protective and other effects on a Pokémon in play (its Special Conditions are conditionTags). */
function statusBadges(p: InPlayPokemon, cards?: CardLibrary): { label: string; title: string; className: string }[] {
  const badges = [];
  const e = p.effects ?? {};
  if (e.preventAll !== undefined) badges.push({ label: '🛡', title: 'Protected from all effects of attacks, including damage, next turn', className: 'bg-sky-600' });
  else if (e.preventDamage !== undefined) badges.push({ label: '🛡', title: 'Protected from attack damage next turn', className: 'bg-sky-600' });
  else if (e.harden !== undefined) badges.push({ label: '🛡30', title: 'Attack damage of 30 or less is prevented next turn', className: 'bg-sky-600' });
  if (e.destinyBond !== undefined) badges.push({ label: '☠', title: 'Destiny Bond: knocks out the Pokémon that knocks it out next turn', className: 'bg-slate-700' });
  if (e.sandAttack !== undefined) badges.push({ label: 'SND', title: 'Sand-attack: needs heads to attack next turn', className: 'bg-amber-700' });
  // Lt. Surge's Secret Plan: the owner sees the card, marked; the opponent sees a card back.
  if (p.faceDown) badges.push({ label: '?', title: 'Face down (Secret Plan): treated as a Basic Pokémon until turned over. Click it on your turn to turn it over', className: 'bg-yellow-600 text-gray-900' });
  for (const a of p.attached ?? []) {
    const name = cards?.[a.card.defId]?.name;
    if (a.shapeshift) badges.push({ label: '⇄', title: `Shapeshift: treated as ${name ?? 'an Evolution card'}. Click it on your turn to discard that card`, className: 'bg-orange-700' });
    if (name === "Brock's Protection") badges.push({ label: 'PRT', title: "Brock's Protection: the opponent's attacks and Trainers can't remove its Energy cards", className: 'bg-amber-700' });
    if (name === "Koga's Ninja Trick") badges.push({ label: 'NIN', title: "Koga's Ninja Trick: it may switch out when the opponent attacks", className: 'bg-violet-700' });
    if (name === 'Charity') badges.push({ label: 'CHR', title: 'Charity: its attacks may do less damage; it goes back to the hand at the end of the turn', className: 'bg-rose-700' });
    if (name === "Sabrina's ESP") badges.push({ label: 'ESP', title: "Sabrina's ESP: its attack's coins may be re-flipped once this turn", className: 'bg-fuchsia-700' });
    if (name === 'PlusPower') badges.push({ label: '+10', title: 'PlusPower: its attacks do 10 more damage this turn', className: 'bg-red-600' });
    if (name === 'Defender') badges.push({ label: '−20', title: "Defender: 20 less damage from attacks until the end of the opponent's next turn", className: 'bg-sky-700' });
  }
  if (e.amnesia) badges.push({ label: 'AMN', title: `Amnesia: can't use ${e.amnesia.attack} next turn`, className: 'bg-slate-600' });
  return badges;
}
import { useFlair, usePattern } from '../hooks/useFlair';
import { useTextStatus } from '../hooks/useTextStatus';
import { useTouchHold } from '../hooks/useTouchHold';
import { holoAttributes } from '../utils/holo';
import { EnergyIcon } from './EnergyIcon';
import { EnergyPickContext } from './EnergyPick';
import { FlairBorder } from './FlairBorder';
import { HoloCard, type HoloMotion } from './HoloCard';
import { CatalogContext, InspectContext, useInspectOnRightClick } from './InspectContext';
import { PreviewContext } from './PreviewContext';
import { CardImage } from './CardImage';
import { Sideways } from './Sideways';

/**
 * A card attached to a Pokémon in play: a disc the size of its Energy's (`size` px), or for a Pokémon Tool a tile (`tile`: its
 * illustration, framed, filling its cell; the user's, 2026-10-26, after Pokémon TCG Pocket), showing the card's art, its name
 * on hover and the card itself in the hover preview (the Pokémon's again once the pointer leaves it). A click (or tap) opens
 * the card, its text and all, in the CardInspector, closed by a click anywhere else (the user's, 2026-10-26); the click
 * goes no further, so the Pokémon's own (its moves, a slot's drop) doesn't happen.
 */
function AttachedIcon({ def, holder, size, tile }: { def: CardDef; holder: CardDef; size?: number; tile?: { thin: boolean } }) {
  const setPreview = useContext(PreviewContext);
  const catalog = useContext(CatalogContext);
  const openInspector = useContext(InspectContext);
  const entry = catalog?.get(def.id);
  return (
    <span
      title={def.name}
      role={openInspector && entry ? 'button' : undefined}
      onClick={
        openInspector && entry
          ? (e) => {
              e.stopPropagation();
              setPreview(null);
              openInspector(entry);
            }
          : undefined
      }
      className={`${tile ? `block aspect-[4/3] w-full rounded-[10%] ${tile.thin ? 'border' : 'border-2'} shadow-md shadow-black/70` : 'inline-block shrink-0 rounded-full border shadow shadow-black/60'} border-white bg-slate-700 bg-no-repeat ${openInspector && entry ? 'cursor-pointer' : ''}`}
      // A tile shows the card's illustration (its upper part, as the printed cards frame it); an icon a disc of it.
      style={{ ...(!tile && { width: size, height: size }), backgroundImage: def.imageUrl ? `url(${def.imageUrl}/low.webp)` : undefined, backgroundSize: tile ? '122%' : '260%', backgroundPosition: tile ? '50% 21%' : '50% 24%' }}
      onMouseEnter={(e) => setPreview({ def, x: e.clientX, y: e.clientY, from: e.currentTarget, mine: !!e.currentTarget.closest('[data-mine]') })}
      onMouseLeave={(e) => {
        const card = e.currentTarget.closest<HTMLElement>('[data-in-play]');
        setPreview(card ? { def: holder, x: e.clientX, y: e.clientY, from: card, mine: card.hasAttribute('data-mine') } : null);
      }}
    />
  );
}

/**
 * A Pokémon BREAK on the card it evolved from (Card's `under`), as the printed cards are played: that card whole, and the
 * BREAK card, the slot's own size, turned the right way up (Sideways) and laid across its top, sticking out at both sides
 * (the user's, 2026-12-13); on the Bench (`fit`, a small card) only as wide as the card, so Benched cards never overlap (the user's).
 * Card doesn't clip it.
 */
function BreakStack({ def, under, highRes, fit }: { def: CardDef; under: CardDef; highRes?: boolean; fit?: boolean }) {
  const quality = highRes ? 'high' : 'low';
  const image = (d: CardDef) =>
    d.imageUrl ? (
      <CardImage src={`${d.imageUrl}/${quality}.webp`} alt={d.name} loading="lazy" draggable={false} className="aspect-[63/88] w-full rounded-lg object-cover" />
    ) : (
      <div className={`${typeColor(d)} aspect-[63/88] w-full rounded-lg p-2 text-xs font-semibold`}>{d.name}</div>
    );
  return (
    <>
      {image(under)}
      {/* Laid as the printed cards are (the user's photo, 2026-12-14): its bottom edge 57.5% down the card under it, just
          below that card's art, centred across it (Sideways is `relative` itself, so this wrapper places it). */}
      <div className={`absolute bottom-[42.5%] left-1/2 ${fit ? 'w-full' : 'w-[139.68%]'} -translate-x-1/2 drop-shadow-[0_4px_6px_rgba(0,0,0,0.7)]`}>
        <Sideways className="w-full">{image(def)}</Sideways>
      </div>
    </>
  );
}

/** The attached Trainers shown only by their badge (statusBadges), with no icon (the user's, 2026-10-26). */
const BADGED = new Set(['PlusPower', 'Defender', "Sabrina's ESP", 'Charity', "Brock's Protection", "Koga's Ninja Trick"]);

/**
 * A Technical Machine, by its name (the card component can't read the engine's effects): only its attack, in the Active Pokémon's
 * moves with its own, so no icon (the user's, 2026-10-26). The Pokémon Tools with an attack (G Booster, G Scope) are tiles.
 */
const MACHINE = /Technical Machine|Cube 01$|^Miracle Sphere|^Mystery Plate/;

/** An attached card shown as a round icon: not a Pokémon Tool (a tile), a Technical Machine, nor one shown only by its badge (BADGED, Shapeshift). */
const iconed = (cards: CardLibrary, a: NonNullable<InPlayPokemon['attached']>[number]) => {
  const name = lookupCard(cards, a.card.defId).name;
  return !a.tool && !a.shapeshift && !BADGED.has(name) && !MACHINE.test(name);
};

/** An in-play Pokémon's maximum HP (`def`, inPlayDef's) differs from its top card's printed HP. */
const hpChanged = (def: CardDef, inPlay: InPlayPokemon, cards?: CardLibrary) => {
  const printed = cards?.[inPlay.card.defId];
  return def.kind === 'pokemon' && printed?.kind === 'pokemon' && def.hp !== printed.hp;
};

/**
 * Card art from TCGdex (aspect ratio 63:88), with damage, attached energy and attached cards overlaid when in play. Right-clicking it
 * (or a long press, on a touch screen) opens it in the CardInspector. `shine`: a holo card gets its holo effect, still (the Active Pokémon);
 * `holoRef` moves its tilt and shine (the slot's animations). `mine`: the player's own card, shown with the flair they chose for it (its holo pattern or border).
 * `under`: `def` is a Pokémon BREAK in play and this is the card it evolved from: that card is shown whole, the BREAK card laid
 * across its top half sideways, as the printed cards are played (the user's, 2026-12-13).
 */
export function Card({
  def,
  inPlay,
  cards,
  small,
  highRes,
  shine,
  holoRef,
  mine = false,
  under,
}: {
  def: CardDef;
  under?: CardDef | null;
  inPlay?: InPlayPokemon;
  cards?: CardLibrary;
  small?: boolean;
  /** Use the large image, for cards shown zoomed in (the hand). */
  highRes?: boolean;
  shine?: boolean;
  holoRef?: Ref<HoloMotion | null>;
  mine?: boolean;
}) {
  const setPreview = useContext(PreviewContext);
  const energyPick = useContext(EnergyPickContext);
  const catalog = useContext(CatalogContext);
  const inspect = useInspectOnRightClick({ clearsPreview: true })(def.id);
  // On a touch screen, holding a finger on the card does what right-click does.
  const openInspector = useContext(InspectContext);
  const inspectable = catalog?.get(def.id);
  const hold = useTouchHold(
    openInspector && inspectable
      ? () => {
          setPreview(null);
          openInspector(inspectable);
        }
      : undefined,
  );
  // The catalog knows which cards are holo, and which have the galaxy foil.
  const entry = shine ? catalog?.get(def.id) : undefined;
  const holo = entry && (entry.holo || entry.galaxy) ? entry : null;
  const pattern = usePattern(def.id, mine);
  const border = useFlair(def.id, 'border', mine);
  const size = small ? SMALL_CARD : LARGE_CARD;
  // Its Special Conditions as text tags, first among its badges, when the Settings page says so; otherwise its round icons.
  const [textStatus] = useTextStatus();
  const badges = inPlay ? [...(textStatus ? conditionTags(inPlay) : []), ...statusBadges(inPlay, cards)] : [];
  return (
    <div
      {...hold}
      data-in-play={inPlay ? '' : undefined}
      data-mine={mine ? '' : undefined}
      className={`${size} relative aspect-[63/88] shrink-0 rounded-lg ${under ? '' : 'overflow-hidden shadow'}`}
      onMouseEnter={(e) => setPreview({ def, x: e.clientX, y: e.clientY, from: e.currentTarget, mine })}
      onMouseLeave={() => setPreview(null)}
      {...inspect}
    >
      {under ? (
        <BreakStack def={def} under={under} highRes={highRes} fit={small} />
      ) : holo && def.imageUrl ? (
        <HoloCard still motionRef={holoRef} img={`${def.imageUrl}/high.webp`} name={def.name} attrs={holoAttributes(holo, pattern)} />
      ) : def.imageUrl ? (
        <CardImage src={`${def.imageUrl}/${highRes ? 'high' : 'low'}.webp`} alt={def.name} loading="lazy" draggable={false} className="h-full w-full object-cover" />
      ) : (
        <div className={`${typeColor(def)} h-full w-full p-2 text-xs font-semibold`}>{def.name}</div>
      )}
      {border && def.imageUrl && !under && <FlairBorder border={border} cardId={def.id} />}
      {/* Its HP left: once it's damaged, or while its maximum HP isn't its card's (a Stadium, a Tool, a power: inPlayDef), full then. */}
      {inPlay && def.kind === 'pokemon' && (inPlay.damage > 0 || hpChanged(def, inPlay, cards)) && (
        <span className="absolute right-1 top-1 rounded-full bg-red-600 px-1.5 text-xs font-bold text-white shadow">
          {def.hp - inPlay.damage}/{def.hp}
        </span>
      )}
      {inPlay && (
        // The user's (2026-10-26): the cards attached to it but its Pokémon Tools (Trainers that stay on it, Shapeshift; the Tools are
        // tiles, below), round icons like its Energy's, two to a row in the top left corner, left to right then top to bottom; its Special Conditions to their right
        // as the user's round icons, in the same two-wide layout; then its other badges, half as big again, two to a row. PlusPower,
        // Defender, Sabrina's ESP, Charity, Brock's Protection, Koga's Ninja Trick and Shapeshift have no icon, only their badge (iconed).
        <div className="absolute left-1 right-1 top-1 flex items-start gap-0.5">
          {cards && (inPlay.attached ?? []).some((a) => iconed(cards, a)) && (
            <div className="grid grid-cols-[repeat(2,max-content)] gap-0.5">
              {inPlay.attached!
                .filter((a) => iconed(cards, a))
                .map((a) => (
                  <AttachedIcon key={a.card.uid} def={lookupCard(cards, a.card.defId)} holder={def} size={small ? 18 : 22} />
                ))}
            </div>
          )}
          {!textStatus && conditionTags(inPlay).length > 0 && (
            <div className="grid grid-cols-[repeat(2,max-content)] gap-0.5">
              {conditionTags(inPlay).map((t) => (
                <span key={t.image} title={t.title} className="relative inline-block shrink-0">
                  <img src={t.image} alt={t.title.split(':')[0]} draggable={false} className={`${small ? 'h-[22px] w-[22px]' : 'h-7 w-7'} drop-shadow`} />
                  {t.amount && <span className="absolute -right-1 -top-1 rounded-full bg-green-700 px-1 text-[10px] font-bold leading-4 text-white shadow">{t.amount}</span>}
                </span>
              ))}
            </div>
          )}
          {badges.length > 0 && (
            <div className="grid grid-cols-[repeat(2,max-content)] gap-0.5">
              {badges.map((b, i) => (
                <span key={`${b.label}-${i}`} title={b.title} className={`${b.className} rounded px-[3.6px] text-[15px] font-bold leading-[20.4px] text-white shadow`}>
                  {b.label}
                </span>
              ))}
            </div>
          )}
        </div>
      )}
      {inPlay && cards && (inPlay.attached ?? []).some((a) => a.tool) && (
        // Its Pokémon Tools (the user's, 2026-10-26, after Pokémon TCG Pocket): tiles of their art on the card's left edge, over the
        // lower part of its illustration, each a quarter of the card wide; several two to a row (a 2×2 for four: Toolbox), left to
        // right then top to bottom.
        <div className={`absolute left-[3%] top-[31%] grid gap-[3%] ${(inPlay.attached ?? []).filter((a) => a.tool).length > 1 ? 'w-[55%] grid-cols-2' : 'w-[26%] grid-cols-1'}`}>
          {inPlay.attached!
            .filter((a) => a.tool)
            .map((a) => (
              <AttachedIcon key={a.card.uid} def={lookupCard(cards, a.card.defId)} holder={def} tile={{ thin: !!small }} />
            ))}
        </div>
      )}
      {inPlay && cards && inPlay.energy.length > 0 && (
        // Along the bottom edge; a slot's label ("Attach", "Evolve"…) sits in the middle of the card, clear of them.
        <div className="absolute inset-x-1 bottom-1 flex flex-wrap-reverse gap-0.5">
          {inPlay.energy.flatMap((e) => {
            const provided = energyProvided(e, cards);
            // Energy Burn makes all of the Pokémon's Energy Fire for the turn.
            const burned = inPlay.effects?.energyBurn !== undefined;
            const type = burned ? 'fire' : provided.type;
            const name = lookupCard(cards, e.defId).name + (burned ? ' (Fire this turn: Energy Burn)' : '');
            // One dot per energy provided: Double Colorless Energy (and a Buzzap'd Electrode) shows two.
            const icons = Array.from({ length: provided.amount }, (_, i) => <EnergyIcon key={`${e.uid}-${i}`} type={type} size={small ? 'sm' : 'lg'} title={name} />);
            // An attack's question asking for Energy on the player's Pokémon (EnergyPick): its options are buttons, glowing,
            // the picked ones marked red and faded.
            if (!energyPick?.options.has(e.uid)) return icons;
            const on = energyPick.picked.has(e.uid);
            return [
              <button
                key={e.uid}
                type="button"
                data-keep-action
                aria-pressed={on}
                aria-label={`${on ? 'Unpick' : 'Pick'} ${name}`}
                className={`flex gap-0.5 rounded-full ring-2 transition ${on ? 'opacity-50 ring-red-400' : 'animate-pulse ring-emerald-300'}`}
                onClick={(ev) => (ev.stopPropagation(), energyPick.toggle(e.uid))}
              >
                {icons}
              </button>,
            ];
          })}
        </div>
      )}
    </div>
  );
}
