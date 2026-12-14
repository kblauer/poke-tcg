/**
 * Whether WebGL can be had in this browser (a context made and let go at once), asked once and kept. Without it (the
 * user's Firefox: FEATURE_FAILURE_EGL_NO_CONFIG), a run on a live 3D map (a Kalos route's `scene`) shows the icon map
 * instead (the user's, 2026-12-14). Apart from kalosScene.ts so the run screen asks it without loading three.js.
 */
let webgl: boolean | undefined;
export function hasWebGL(): boolean {
  if (webgl !== undefined) return webgl;
  try {
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl2') ?? canvas.getContext('webgl');
    webgl = !!gl;
    gl?.getExtension('WEBGL_lose_context')?.loseContext();
  } catch {
    webgl = false;
  }
  return webgl;
}
