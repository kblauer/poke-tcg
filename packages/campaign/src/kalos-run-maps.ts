// The Kalos run types' maps (RunMaps, run-type-info.ts): every gym run's maps from Pokémon X, live 3D scenes
// (kalos-routes.ts, issue #305; the user's, 2026-12-14), with no gym interiors yet; the Gym Challenge and Champion run are
// still on the icon map (no League rooms yet), as a browser without WebGL shows every Kalos run. A file of its own so the site loads it only for a Kalos run
// (loadRunMaps).
import { FROST_CAVERN, KALOS_ROUTE_7, KALOS_ROUTE_10, KALOS_ROUTE_11, KALOS_ROUTE_12, KALOS_ROUTE_13, KALOS_ROUTE_14, KALOS_ROUTE_17, KALOS_ROUTE_20, SANTALUNE_FOREST } from './kalos-routes.js';
import type { RunMaps } from './run-type-info.js';

const ICON_MAP: RunMaps = { routes: [] };

export const KALOS_RUN_MAPS = {
  santalune: { routes: [SANTALUNE_FOREST] },
  cyllage: { routes: [KALOS_ROUTE_7] },
  shalour: { routes: [KALOS_ROUTE_10, KALOS_ROUTE_11] },
  coumarine: { routes: [KALOS_ROUTE_12] },
  lumiose: { routes: [KALOS_ROUTE_13] },
  laverre: { routes: [KALOS_ROUTE_14] },
  anistar: { routes: [FROST_CAVERN, KALOS_ROUTE_17] },
  snowbelle: { routes: [KALOS_ROUTE_20] },
  kalosGyms: ICON_MAP,
  kalosChampion: ICON_MAP,
} satisfies Record<string, RunMaps>;
