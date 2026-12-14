// The Kalos run types' maps (RunMaps, run-type-info.ts): none yet. X and Y's overworld is 3D models with no tile maps
// (issue #305, step 2: pre-rendered maps to come), so every Kalos run is on the icon map, as Unova's were before Black's
// maps were drawn. A file of its own so the site loads it only for a Kalos run (loadRunMaps).
import type { RunMaps } from './run-type-info.js';

const ICON_MAP: RunMaps = { routes: [] };

export const KALOS_RUN_MAPS = {
  santalune: ICON_MAP,
  cyllage: ICON_MAP,
  shalour: ICON_MAP,
  coumarine: ICON_MAP,
  lumiose: ICON_MAP,
  laverre: ICON_MAP,
  anistar: ICON_MAP,
  snowbelle: ICON_MAP,
  kalosGyms: ICON_MAP,
  kalosChampion: ICON_MAP,
} satisfies Record<string, RunMaps>;
