"""Makes the Kalos runs' foil card backs (as Truth and Ideals for Unova's, unova_backs.py): the classic back
(apps/web/public/cardbacks/classic.jpg) with a foil over it (issue #305; my picks, to check with the user):

- Life (the Kalos Gym Challenge, after Xerneas's): soft aurora bands in Xerneas's horn colours (blue, violet, gold),
  waving across the card, screened over it so the logo stays clear;
- Destruction (Kalos Champion, after Yveltal's): the back darkened towards black and reddened, with crimson feather
  chevrons, Yveltal's wings, screened over it.

Usage: python kalos_backs.py. Writes apps/web/public/cardbacks/life.jpg and destruction.jpg (the classic back's size).
Needs numpy and Pillow."""
import os
import numpy as np
from PIL import Image
from sinnoh_backs import PUBLIC, screen


def life(w, h):
    y, x = np.mgrid[0:h, 0:w].astype(float)
    # Bands running across the card, waving as they go; each band's colour from a slow cycle through Xerneas's horns.
    wave = y + np.sin(x / 37) * 22 + np.sin(x / 13 + y / 51) * 6
    band = (np.sin(wave / 19) + 1) / 2
    hue = (wave / 140) % 1.0
    # Blue, violet, gold, blue: a smooth cycle.
    stops = np.array([[0.35, 0.65, 1.0], [0.7, 0.45, 1.0], [1.0, 0.85, 0.4], [0.35, 0.65, 1.0]])
    i = hue * 3
    k = np.floor(i).astype(int)
    f = (i - k)[..., None]
    colour = stops[k] * (1 - f) + stops[k + 1] * f
    return colour * (band ** 2.5)[..., None] * 0.75


def destruction(back, w, h):
    y, x = np.mgrid[0:h, 0:w].astype(float)
    tint = np.asarray(back, float) * np.array([0.55, 0.3, 0.3])
    dark = Image.fromarray(tint.clip(0, 255).astype(np.uint8))
    # Chevrons pointing down the card from its middle, like feathers fanning out of a wing.
    cx = w / 2
    v = y - np.abs(x - cx) * 0.6
    feather = (np.sin(v / 14) + 1) / 2
    fade = np.clip(1 - np.abs(x - cx) / (w * 0.75), 0, 1)
    light = feather ** 6 * (0.3 + 0.5 * fade)
    return screen(dark, np.stack([light * 0.95, light * 0.12, light * 0.18], axis=-1))


def main():
    back = Image.open(os.path.join(PUBLIC, 'cardbacks', 'classic.jpg')).convert('RGB')
    w, h = back.size
    screen(back, life(w, h)).save(os.path.join(PUBLIC, 'cardbacks', 'life.jpg'), quality=92)
    destruction(back, w, h).save(os.path.join(PUBLIC, 'cardbacks', 'destruction.jpg'), quality=92)
    print('wrote life.jpg and destruction.jpg')


if __name__ == '__main__':
    main()
