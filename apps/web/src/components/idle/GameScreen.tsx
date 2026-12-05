import { generation } from '@poke-tcg/idle';
import { useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';

/** FireRed's screen in game pixels (the GBA's 240x160): the map shows 15 by 10 tiles of it. */
export const GAME_WIDTH = 240;
export const GAME_HEIGHT = 160;
/** HeartGold's top screen (the DS's 256x192): the map shows 16 by 12 tiles of it. */
export const DS_WIDTH = 256;
export const DS_HEIGHT = 192;

/** The shown run's region's screen in game pixels (issue #170, step 5): FireRed's in Kanto, HeartGold's top screen in Johto. */
export const gameSize = () => (generation().look === 'hgss' ? { w: DS_WIDTH, h: DS_HEIGHT } : { w: GAME_WIDTH, h: GAME_HEIGHT });

/** One game pixel of the region's screen (gameSize), in the game screen's width (container query units: the overlays'). */
export const screenPx = (n: number) => `${(n * 100) / gameSize().w}cqw`;
/** The text box's (DialogueBox's) text size in game pixels (the user's: bigger than its usual 16px to match the screen's other text, but less than the battle text box's 10). */
export const DIALOGUE_TEXT = 6;
/** The window's height the game screen leaves for the page around it (the header and tick meter above, the move bars below). */
const RESERVED_HEIGHT = 200;
/** The gap between screens stacked one under the other (useGameScale's `screens`), in CSS pixels: Tailwind's `space-y-1`. */
export const SCREEN_GAP = 4;
/** The least it's given of the window's height, however short the window. */
const MIN_HEIGHT = 320;
/** On a dense screen (2 or more device pixels a CSS pixel), how much of the room a whole number of device pixels must fill before the screen gives that up and fills it all. */
const DENSE_FILL = 0.9;

/**
 * The game screen's scale (the user's, pixel accurate: the map and the battle the same size, as big as fits): CSS pixels
 * per game pixel, the largest whole number of *device* pixels (display scaling counted, `devicePixelRatio`) whose
 * screen (240x160, or HGSS's 256x192: gameSize) fits the width `el` has and the window's height under the page's header, so every game pixel is the same
 * whole number of device pixels and nothing shimmers as the map pans. At least 1 device pixel. But on a dense screen (a
 * phone's) where that leaves more than a tenth of the room empty, it fills the room exactly (the user's, 2026-11-07:
 * a phone's 3.9 device pixels a game pixel shown at 3 left wide margins; a part of a device pixel's difference between
 * game pixels doesn't show there). Measured again as the width, the window or the display scaling changes. `screens`:
 * how many screens are stacked one under the other (HeartGold's buy screen, the DS's two with `SCREEN_GAP` between: the
 * user's, 2026-12-05, the whole of it in the window), all of them fitting the height.
 */
export function useGameScale(screens = 1) {
  const ref = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState(0);
  const { w, h: gameH } = gameSize();
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const fit = () => {
      const dpr = window.devicePixelRatio || 1;
      const h = Math.max(MIN_HEIGHT, window.innerHeight - RESERVED_HEIGHT) - SCREEN_GAP * (screens - 1);
      const exact = Math.min((el.clientWidth * dpr) / w, (h * dpr) / (gameH * screens));
      const device = Math.max(1, Math.floor(exact));
      setScale((dpr >= 2 && device < exact * DENSE_FILL ? exact : device) / dpr);
    };
    const observer = new ResizeObserver(fit);
    observer.observe(el);
    window.addEventListener('resize', fit);
    fit();
    return () => {
      observer.disconnect();
      window.removeEventListener('resize', fit);
    };
  }, [w, gameH, screens]);
  return { ref, scale };
}

/**
 * The game screen (the map scenes and the battle screen, one size: the user's): a box of the region's screen (gameSize) at
 * useGameScale's scale, centred in the page's width; `children` drawn for that scale (nothing until it's measured).
 */
export function GameScreen({ className = '', style, onClick, children }: { className?: string; style?: CSSProperties; onClick?: () => void; children: (scale: number) => ReactNode }) {
  const { ref, scale } = useGameScale();
  const { w, h } = gameSize();
  return (
    <div ref={ref} className="w-full">
      <div className={`relative mx-auto overflow-hidden ${className}`} style={{ width: w * scale || '100%', height: h * scale || undefined, aspectRatio: scale ? undefined : `${w} / ${h}`, ...style }} onClick={onClick}>
        {scale > 0 && children(scale)}
      </div>
    </div>
  );
}
