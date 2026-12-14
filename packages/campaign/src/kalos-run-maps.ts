// The Kalos run types' maps (RunMaps, run-type-info.ts): the gym runs' maps from Pokémon X drawn so far (kalos-routes.ts,
// issue #305's step 2: Santalune Forest and Route 7), with no gym interiors yet; every other Kalos run is still on the
// icon map. A file of its own so the site loads it only for a Kalos run (loadRunMaps).
import { KALOS_ROUTE_7, SANTALUNE_FOREST } from './kalos-routes.js';
import type { RunMaps } from './run-type-info.js';

const ICON_MAP: RunMaps = { routes: [] };

export const KALOS_RUN_MAPS = {
  santalune: { routes: [SANTALUNE_FOREST] },
  cyllage: { routes: [KALOS_ROUTE_7] },
  shalour: ICON_MAP,
  coumarine: ICON_MAP,
  lumiose: ICON_MAP,
  laverre: ICON_MAP,
  anistar: ICON_MAP,
  snowbelle: ICON_MAP,
  kalosGyms: ICON_MAP,
  kalosChampion: ICON_MAP,
} satisfies Record<string, RunMaps>;
