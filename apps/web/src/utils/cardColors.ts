import type { CardDef, EnergyType } from '@poke-tcg/game-engine';

const TYPE_COLORS: Record<EnergyType, string> = {
  grass: 'bg-green-600',
  fire: 'bg-red-600',
  water: 'bg-sky-600',
  lightning: 'bg-yellow-500',
  psychic: 'bg-purple-600',
  fighting: 'bg-amber-800',
  darkness: 'bg-slate-800',
  metal: 'bg-zinc-400',
  colorless: 'bg-slate-300',
  // The Black & White series' Dragon type: the cards' dark gold (a game colour, not the theme's yellow).
  dragon: 'bg-[#b58f1d]',
  // The XY series' Fairy type: the cards' pink (a game colour).
  fairy: 'bg-[#e0559a]',
};

/** Background class for an energy type. */
export const energyColor = (type: EnergyType) => TYPE_COLORS[type] ?? 'bg-slate-700';

/** Background class for a card's type (a Pokémon's type, or an Energy's; Trainers are grey). */
export const typeColor = (def: CardDef) =>
  def.kind === 'trainer' ? 'bg-slate-500' : (TYPE_COLORS[def.kind === 'pokemon' ? def.type : def.energyType] ?? 'bg-slate-700');
