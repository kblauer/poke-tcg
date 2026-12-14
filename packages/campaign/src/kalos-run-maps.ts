// The Kalos run types' maps (RunMaps, run-type-info.ts): every gym run's maps and gym from Pokémon X, live 3D scenes
// (kalos-routes.ts, kalos-gyms.ts; issue #305, the user's, 2026-12-14), and the Gym Challenge's and Champion run's rooms; a
// browser without WebGL shows every Kalos run on the icon map. A file of its own so the site loads it only for a Kalos run
// (loadRunMaps).
import { ANISTAR_GYM, COUMARINE_GYM, CYLLAGE_GYM, KALOS_BOSS_ROOMS, KALOS_POKEMON_CENTER, LAVERRE_GYM, LUMIOSE_GYM, SANTALUNE_GYM, SHALOUR_GYM, SNOWBELLE_GYM } from './kalos-gyms.js';
import { FROST_CAVERN, KALOS_ROUTE_7, KALOS_ROUTE_10, KALOS_ROUTE_11, KALOS_ROUTE_12, KALOS_ROUTE_13, KALOS_ROUTE_14, KALOS_ROUTE_17, KALOS_ROUTE_20, SANTALUNE_FOREST } from './kalos-routes.js';
import { bossMaps, RUN_TYPE_INFO, type RunMaps } from './run-type-info.js';

export const KALOS_RUN_MAPS = {
  santalune: { routes: [SANTALUNE_FOREST], gym: SANTALUNE_GYM },
  cyllage: { routes: [KALOS_ROUTE_7], gym: CYLLAGE_GYM },
  shalour: { routes: [KALOS_ROUTE_10, KALOS_ROUTE_11], gym: SHALOUR_GYM },
  coumarine: { routes: [KALOS_ROUTE_12], gym: COUMARINE_GYM },
  lumiose: { routes: [KALOS_ROUTE_13], gym: LUMIOSE_GYM },
  laverre: { routes: [KALOS_ROUTE_14], gym: LAVERRE_GYM },
  anistar: { routes: [FROST_CAVERN, KALOS_ROUTE_17], gym: ANISTAR_GYM },
  snowbelle: { routes: [KALOS_ROUTE_20], gym: SNOWBELLE_GYM },
  kalosGyms: bossMaps(RUN_TYPE_INFO.kalosGyms.segments, KALOS_BOSS_ROOMS, KALOS_POKEMON_CENTER),
  kalosChampion: bossMaps(RUN_TYPE_INFO.kalosChampion.segments, KALOS_BOSS_ROOMS, KALOS_POKEMON_CENTER),
} satisfies Record<string, RunMaps>;
