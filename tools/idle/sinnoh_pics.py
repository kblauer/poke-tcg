"""Makes the Idle Adventure's Sinnoh pictures (README: Idle Adventure, Sinnoh) from a checkout of the pret/pokediamond
decompilation, as Diamond draws them, in the same files and sizes as Johto's (hgss_pics.py, hgss_battle.py,
hgss_menus.py), so the DS screens draw either game's: apps/web/public/idle/gen4/ and
packages/idle/src/data/gen4/pics.ts

  pokemon/            species 1-493 (files/poketool/pokegra/pokegra: 6 members a species: the female's and the male's
                      back, the female's and the male's front (160x80, two frames, the first used), the normal palette
                      and the shiny one): front, back, shiny/front and shiny/back <id>.png, the female's <id>f.png where
                      she differs; icon/<id>.png the party icon (icongra/poke_icon: member species + 7, its palette
                      pokeplatinum's icon_palette)
  trainers/<pic>.png  each class's front picture (trgra/trfgra, member 2 * class); hero_back_sheet.png and
                      heroine_back_sheet.png Lucas's and Dawn's throw (batt_obj 195 and 196 on cells 203, palettes 47
                      and 48: 5 cells), laid out in the 8 cells of HeartGold's throw (THROW_CELLS) the screen plays
  battle/             the battle screen's (files/battle/graphic): the backgrounds (batt_bg 3-14 on screen 2, palettes 158 on,
                      3 each), the platforms (batt_obj 87-112, palettes 1-33; the League's rooms have none of their own
                      before Platinum), the healthboxes (124 and 127, palette 35) with the bars, status icons and "Lv" of
                      overlay 11's own tiles (healthbox_parts), the balls (221 on, palettes
                      55 on), the party gauge's (276), the font and the message box (graphic/font, graphic/winframe)
  party/              the party menu's (graphic/plist_gra)
  shop/items/         each item a Sinnoh mart sells and every TM and HM (itemtool/itemdata/item_icon); the buy screen's own
                      pictures are HeartGold's: Diamond's lists the items in one window, not ported
  pics.ts             SINNOH_PICS: each species' height offsets (pokegra/height), as JOHTO_PICS

The members' numbers are pokeplatinum's (res/graphics/battle/sprites.order, whose pictures are the same) less Platinum's
additions; each was matched to Platinum's by its tiles or its colours.

Usage: python tools/idle/sinnoh_pics.py <pokediamond checkout> <pokeplatinum checkout>. Needs Pillow; run after
sinnoh_data.py."""
import glob
import json
import os
import re
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
sys.path.insert(0, os.path.join(HERE, '..', 'extras'))
import nitro  # noqa: E402
from hgss_battle import font_glyphs, font_sheet, tile_strip  # noqa: E402
from PIL import Image  # noqa: E402

SRC, PT = (os.path.abspath(p) for p in sys.argv[1:3])
ROOT = os.path.abspath(os.path.join(HERE, '..', '..'))
OUT = os.path.join(ROOT, 'apps', 'web', 'public', 'idle', 'gen4')
DATA = os.path.join(ROOT, 'packages', 'idle', 'src', 'data', 'gen4')
SPECIES = 493
TIMES = ('day', 'evening', 'night')
BACKGROUNDS = ['general', 'ocean', 'city', 'forest', 'mountain', 'snow', 'building_1', 'building_2', 'building_3', 'cave_1', 'cave_2', 'cave_3']
# Each terrain's platform characters (player, enemy) and its first palette (day, evening, night).
PLATFORMS = {'grass': (87, 90, 1), 'water': (93, 94, 4), 'plain': (95, 96, 7), 'ice': (97, 98, 10), 'mountain': (99, 100, 13), 'snow': (101, 102, 16),
             'building': (103, 104, 19), 'sand': (105, 106, 22), 'puddle': (107, 108, 25), 'cave': (109, 110, 28)}
BALLS = ['poke-ball', 'master-ball', 'ultra-ball', 'great-ball', 'safari-ball', 'net-ball', 'dive-ball', 'nest-ball', 'repeat-ball', 'timer-ball', 'luxury-ball', 'premier-ball', 'quick-ball', 'dusk-ball',
         'heal-ball', 'cherish-ball', 'park-ball']
# HeartGold's throw (stands, winds up twice, lets go, then follows through) in Diamond's 5 cells.
THROW_CELLS = [0, 1, 2, 3, 4, 4, 4, 4]


def member(folder, n, kinds=None):
    """A NARC's member n as the checkout keeps it (files/<folder>/narc_<n>.*); None when its file is empty."""
    for path in glob.glob(os.path.join(SRC, 'files', *folder.split('/'), 'narc_%04d.*' % n)):
        if path.endswith('.key') or (kinds and not path.endswith(kinds)):
            continue
        return path if os.path.getsize(path) else None
    sys.exit(f'{folder}: no member {n}')


def read(folder, n):
    return open(member(folder, n), 'rb').read()


def save(im, *path):
    out = os.path.join(OUT, *path)
    os.makedirs(os.path.dirname(out), exist_ok=True)
    im.save(out)


def palette(path):
    """A palette file, NCLR or JASC text, as RGBA."""
    if path.endswith('.pal'):
        return [tuple(int(v) for v in line.split()) + (255,) for line in open(path, encoding='ascii').read().split('\n')[3:] if line.strip()]
    return nitro.nclr(open(path, 'rb').read())


def colour(idx, pal, w, h):
    """Palette indices drawn in `pal`, index 0 see-through."""
    img = Image.new('RGBA', (w, h))
    img.putdata([tuple(pal[i][:3]) + (255,) if i and i < len(pal) else (0, 0, 0, 0) for i in idx])
    return img


def indices(path, w, h):
    """A 4bpp picture's palette indices, row by row: the checkout keeps some as indexed PNGs, the others as the game's tiles."""
    if path.endswith('.png'):
        im = Image.open(path)
        assert im.mode == 'P' and im.size == (w, h), (path, im.mode, im.size)
        return im.tobytes()
    tiles = nitro.ncgr(open(path, 'rb').read()).tiles
    return bytes(tiles[y // 8 * (w // 8) + x // 8][y % 8 * 8 + x % 8] for y in range(h) for x in range(w))


def pokemon():
    folder = 'poketool/pokegra/pokegra'
    lines, gendered = [], 0
    for n in range(1, SPECIES + 1):
        files = [member(folder, 6 * n + k) for k in range(4)]
        px = [Image.open(f).crop((0, 0, 80, 80)).tobytes() if f else None for f in files]
        normal, shiny = (palette(member(folder, 6 * n + k, ('.NCLR', '.pal'))) for k in (4, 5))
        g = 1 if px[1] and px[3] else 0

        def write(sex, name):
            for where, k, pal in (('front', 2, normal), ('back', 0, normal), ('shiny/front', 2, shiny), ('shiny/back', 0, shiny)):
                save(colour(px[k + sex], pal, 80, 80), 'pokemon', *where.split('/'), name + '.png')

        write(g, str(n))
        if g and px[0] and px[2] and (px[0] != px[1] or px[2] != px[3]):
            write(0, f'{n}f')
            gendered += 1

        def offset(facing):
            return next(open(f, 'rb').read()[0] for f in (member('poketool/pokegra/height', 4 * n + facing + s) for s in (1, 0)) if f)

        lines.append(f'  {n}: {{ frontY: {offset(2)}, backY: {offset(0)}, elevation: 0 }},')
    icons = [tuple(int(v) for v in line.split()) + (255,) for line in open(member('poketool/icongra/poke_icon', 0), encoding='ascii').read().split('\n')[3:51]]
    pals = icon_palettes()
    for n in range(1, SPECIES + 1):
        save(colour(indices(member('poketool/icongra/poke_icon', n + 7), 32, 64), icons[16 * pals[n]:16 * pals[n] + 16], 32, 64), 'pokemon', 'icon', f'{n}.png')
    head = [
        "// Generated by tools/idle/sinnoh_pics.py from the pret/pokediamond decompilation (files/poketool/pokegra/height). Don't edit by hand.",
        '',
        "/** A species' battle picture offsets, as Diamond has them (JOHTO_PICS: how far down its slot its front and back pictures are drawn). */",
        'export const SINNOH_PICS: Record<number, { frontY: number; backY: number; elevation: number }> = {',
    ]
    open(os.path.join(DATA, 'pics.ts'), 'w', encoding='utf8', newline='\n').write('\n'.join(head + lines + ['};', '']))
    print(SPECIES, 'species,', gendered, 'with a female picture')


def icon_palettes():
    """Each species' icon palette, from pokeplatinum's data (the same icons: Diamond's table isn't decompiled)."""
    species = [line.strip() for line in open(os.path.join(PT, 'generated', 'species.txt'), encoding='utf8') if line.strip()]
    out = [0]
    for name in species[1:SPECIES + 1]:
        folder = name.removeprefix('SPECIES_').lower()
        pal = json.load(open(os.path.join(PT, 'res', 'pokemon', folder, 'data.json'), encoding='utf8'))['icon_palette']
        out.append(pal[0][1] if isinstance(pal, list) else pal)  # A list: each form's, the base one first.
    return out


def trainers():
    classes = {re.sub('_+', '-', name.lower()): int(n) for name, n in re.findall(r'#define TRAINER_CLASS_(\w+)\s+(\d+)', open(os.path.join(SRC, 'include', 'constants', 'trainer_classes.h'), encoding='utf8').read())}
    wanted = sorted(set(re.findall(r"pic: '([^']*)'", open(os.path.join(DATA, 'trainers.ts'), encoding='utf8').read())))
    for pic in wanted:
        im = Image.open(member('poketool/trgra/trfgra', 2 * classes[pic]))
        flat = im.getpalette()
        save(colour(im.crop((0, 0, 80, 80)).tobytes(), [tuple(flat[3 * i:3 * i + 3]) for i in range(16)], 80, 80), 'trainers', pic + '.png')
    obj = 'battle/graphic/batt_obj'
    for who, name in enumerate(('hero', 'heroine')):
        cells, tiles, pal = nitro.ncer(read(obj, 203 + who)), nitro.ncgr(read(obj, 195 + who)), nitro.nclr(read(obj, 47 + who))
        sheet = Image.new('RGBA', (96, 84 * 8))
        for i, c in enumerate(THROW_CELLS):
            im, (ox, oy) = nitro.draw_cell(cells, c, tiles, pal)
            sheet.alpha_composite(im, (40 - ox, i * 84 + 40 - oy))
        save(sheet, 'trainers', name + '_back_sheet.png')
    print(len(wanted), 'trainer pictures')


def healthbox_parts():
    """The healthbox's small tiles (as colour indexes), the last thing in overlay 11's healthbox code's data: pokeplatinum's
    healthbox_parts.png's order (but the "Lv"s, one tile high), their colours numbered for Diamond's palette."""
    text = open(os.path.join(SRC, 'arm9', 'overlays', '11', 'asm', 'ov11_02256C08.s'), encoding='utf8', errors='replace').read()
    text = text[text.index('ov11_0225E998:'):]
    data = bytes(int(v, 0) for line in re.findall(r'^\s*\.byte\s+([^;@\n]*)', text, re.M) for v in line.split(',') if v.strip())
    tiles = data[-70 * 32:]
    return [[v for b in tiles[o:o + 32] for v in (b & 15, b >> 4)] for o in range(0, len(tiles), 32)]


def battle():
    bg, obj = 'battle/graphic/batt_bg', 'battle/graphic/batt_obj'
    screen = nitro.nscr(read(bg, 2))
    for i, name in enumerate(BACKGROUNDS):
        tiles = nitro.ncgr(read(bg, 3 + i))
        for t, time in enumerate(TIMES if i < 6 else [None]):
            save(nitro.draw_screen(screen, tiles, nitro.nclr(read(bg, 158 + 3 * i + t)), clear0=False), 'battle', 'bg', f'{name}_{time}.png' if time else f'{name}.png')
    for s, (side, cell) in enumerate((('player', 88), ('enemy', 91))):
        cells = nitro.ncer(read(obj, cell))
        for terrain, at in PLATFORMS.items():
            for t, time in enumerate(TIMES):
                save(nitro.draw_cell(cells, 0, nitro.ncgr(read(obj, at[s])), nitro.nclr(read(obj, at[2] + t)))[0], 'battle', 'platform', f'{terrain}_{side}_{time}.png')
    box = nitro.nclr(read(obj, 35))
    for name, char, cell in (('player', 127, 126), ('enemy', 124, 123)):
        save(nitro.draw_cell(nitro.ncer(read(obj, cell)), 0, nitro.ncgr(read(obj, char)), box)[0], 'battle', f'healthbox_{name}.png')
    parts = healthbox_parts()
    bars = Image.new('RGBA', (72, 24))
    for row, first in enumerate((2, 11, 20)):
        bars.paste(tile_strip(parts[first:first + 9], box, False), (0, row * 8))
    save(bars, 'battle', 'hp_bar.png')
    save(tile_strip(parts[29:38], box, False), 'battle', 'exp_bar.png')
    status = Image.new('RGBA', (24, 48))
    for row in range(6):
        status.paste(tile_strip(parts[38 + 3 * row:41 + 3 * row], box, False), (0, row * 8))
    save(status, 'battle', 'status.png')
    save(tile_strip([parts[59]], box, False), 'battle', 'ball_caught.png')
    for k, gender in enumerate(('female', 'male', 'none')):
        # One tile high in Diamond, on HeartGold's line in its 16 pixels.
        lv = Image.new('RGBA', (16, 16), (255, 255, 255, 255))
        lv.paste(tile_strip(parts[60 + 2 * k:62 + 2 * k], box, False), (0, 4))
        save(lv, 'battle', f'lv_{gender}.png')
    # The party gauge's balls, the statused one yellow (the user's, as hgss_battle.py's).
    gauge, tiles, pal = nitro.ncer(read(obj, 277)), nitro.ncgr(read(obj, 276)), nitro.nclr(read(obj, 74))
    yellow = list(pal)
    yellow[11], yellow[12], yellow[2], yellow[3] = (232, 200, 24, 255), (192, 144, 0, 255), (240, 216, 96, 255), (255, 240, 152, 255)
    balls = Image.new('RGBA', (64, 16))
    for k, (cell, p) in enumerate(((0, pal), (0, yellow), (16, pal), (24, pal))):
        im, _ = nitro.draw_cell(gauge, cell, tiles, p)
        balls.paste(im, (k * 16, 0), im)
    save(balls, 'battle', 'party_balls.png')
    for k, item in enumerate(BALLS):
        cells, tiles, pal = nitro.ncer(read(obj, 220 + 3 * k)), nitro.ncgr(read(obj, 221 + 3 * k)), nitro.nclr(read(obj, 55 + k))
        sheet = Image.new('RGBA', (32 * len(cells.cells), 32))
        for i in range(len(cells.cells)):
            im, (ox, oy) = nitro.draw_cell(cells, i, tiles, pal)
            sheet.paste(im, (32 * i + 16 - ox, 16 - oy), im)
        save(sheet, 'battle', 'balls', item + '.png')
    # The fonts, as hgss_battle.py's: the number font, the system font in the message box's and the healthbox's colours.
    digits = nitro.ncgr(read('graphic/font', 4))
    save(tile_strip([[{0: 15, 1: 14, 2: 2}.get(v, v) for v in t] for t in digits.tiles[:10]], box, False), 'battle', 'digits.png')
    widths, glyphs = font_glyphs(read('graphic/font', 0))
    msg = nitro.nclr(read('graphic/font', 7))[:16]
    save(font_sheet(glyphs, msg[1], msg[2]), 'battle', 'font_message.png')
    save(font_sheet(glyphs, box[14], box[2]), 'battle', 'font_healthbox.png')
    print(len(glyphs), 'glyphs; widths of 0-9, A-Z, a-z', widths[0x120:0x12A], widths[0x12A:0x144], widths[0x144:0x15E])
    save(textbox(msg[15]), 'battle', 'textbox', 'frame_0.png')


def textbox(inside):
    """The message box (hgss_battle.py's: DrawFrameAndWindow2's 18 tiles round the window), frame style 1."""
    X, Y, W, H = 2, 1, 27, 4
    places = [(0, X - 2, Y - 1, 1, 1), (1, X - 1, Y - 1, 1, 1), (2, X, Y - 1, W, 1), (3, X + W, Y - 1, 1, 1), (4, X + W + 1, Y - 1, 1, 1), (5, X + W + 2, Y - 1, 1, 1),
              (6, X - 2, Y, 1, H), (7, X - 1, Y, 1, H), (9, X + W, Y, 1, H), (10, X + W + 1, Y, 1, H), (11, X + W + 2, Y, 1, H),
              (12, X - 2, Y + H, 1, 1), (13, X - 1, Y + H, 1, 1), (14, X, Y + H, W, 1), (15, X + W, Y + H, 1, 1), (16, X + W + 1, Y + H, 1, 1), (17, X + W + 2, Y + H, 1, 1)]
    tiles = [[10 if v == 0 else v for v in t] for t in nitro.ncgr(read('graphic/winframe', 2)).tiles[:18]]
    pal = nitro.nclr(read('graphic/winframe', 26))[:16]
    im = Image.new('RGBA', (256, 48), inside)
    for n, x, y, w, h in places:
        for yy in range(h):
            for xx in range(w):
                nitro.draw_tile(im, tiles[n], (x + xx) * 8, (y + yy) * 8, pal, clear0=False)
    return im


def party():
    """hgss_menus.py's party screen: plist_gra has the same members in both games but for HeartGold's top screen overlay."""
    plist = lambda n: read('graphic/plist_gra', n)  # noqa: E731
    cell = lambda cells, tiles, pal, index, explicit=None: nitro.draw_cell(cells, index, tiles, pal, explicit=explicit)[0]  # noqa: E731
    pal, tiles = nitro.nclr(plist(16)), nitro.ncgr(plist(15))
    pal[0] = (0, 0, 0, 255)
    w, h, entries = nitro.nscr(plist(17))
    save(nitro.draw_screen((w, h, entries), tiles, pal, size=(256, 192), clear0=False), 'party', 'bg.png')
    w, _, slots = nitro.nscr(plist(22))

    def panel(rows, pal_no, nohp=False):
        out = [(slots[(rows + y) * w // 8 + x] if w > 64 else slots[(rows + y) * 32 + x])[:3] + (pal_no,) for y in range(6) for x in range(16)]
        if nohp:
            for x in range(6, 15):
                out[3 * 16 + x] = (0x4B, 0, 0, pal_no)
        return nitro.draw_screen((128, 48, out), tiles, pal, clear0=True)

    for state, slot_pal in {'normal': 0, 'selected': 4, 'fainted': 2, 'fainted_selected': 6, 'switch': 7}.items():
        for rows, prefix in ((0, 'slot_lead_'), (6, 'slot_')):
            save(panel(rows, 3 + slot_pal), 'party', prefix + state + '.png')
            save(panel(rows, 3 + slot_pal, True), 'party', prefix + state + '_nohp.png')
    save(panel(12, 1), 'party', 'slot_empty.png')
    obj = nitro.nclr(plist(8))
    tiles7, cells6 = nitro.ncgr(plist(7)), nitro.ncer(plist(6))
    for name, index, p in (('cursor_lead', 1, 0), ('cursor', 0, 0), ('cursor_lead_white', 1, 1), ('cursor_white', 0, 1), ('switch_lead', 3, 0), ('switch', 2, 0)):
        save(cell(cells6, tiles7, obj, index, p), 'party', name + '.png')
    ball = Image.new('RGBA', (32, 64))
    for i in range(2):
        ball.alpha_composite(cell(nitro.ncer(plist(1)), nitro.ncgr(plist(2)), obj, i), (0, i * 32))
    save(ball, 'party', 'pokeball.png')
    for i, name in enumerate(('cancel', 'cancel_selected')):
        save(cell(nitro.ncer(plist(10)), nitro.ncgr(plist(11)), obj, i), 'party', name + '.png')
    for i, name in enumerate(('held_item', 'held_mail', 'held_capsule')):
        save(cell(nitro.ncer(plist(19)), nitro.ncgr(plist(20)), nitro.nclr(plist(21)), i), 'party', name + '.png')
    font = nitro.ncgr(read('graphic/font', 4))
    digits = Image.new('RGBA', (13 * 8, 8))
    for i in range(13):
        nitro.draw_tile(digits, font.tiles[i], i * 8, 0, [(0, 0, 0, 0), pal[15], pal[14]] + [(0, 0, 0, 0)] * 13)
    save(digits, 'party', 'digits.png')
    print('party text %s %s male %s %s female %s %s' % tuple('#%02x%02x%02x' % pal[i][:3] for i in (15, 14, 3, 4, 5, 6)))


def items():
    marts = open(os.path.join(DATA, 'marts.ts'), encoding='utf8').read()
    names = {k: n.replace("\\'", "'") for k, n in re.findall(r"^  '([\w-]+)': \{ name: '((?:[^'\\]|\\.)*)'", open(os.path.join(DATA, 'items.ts'), encoding='utf8').read(), re.M)}
    wanted = {k for k in re.findall(r"'([\w-]+)'", marts.split('= {', 1)[1]) if k in names} | {k for k in names if re.fullmatch(r'(tm|hm)\d\d', k)}
    numbers = {}
    for n, text in re.findall(r'<row id="[^"]*?(\d+)" index="\d+">.*?<language name="English">(.*?)</language>', open(os.path.join(SRC, 'files', 'msgdata', 'msg', 'narc_0344.gmm'), encoding='utf8').read(), re.S):
        numbers.setdefault(text.replace('&apos;', "'"), int(n))
    body = open(os.path.join(SRC, 'arm9', 'src', 'itemtool.c'), encoding='utf8').read().split('sItemIndexMappings[][4] = {')[1].split('};')[0]
    rows = [tuple(int(v) for v in r) for r in re.findall(r'\{\s*(\d+),\s*(\d+),\s*(\d+),\s*\d+\s*\}', body)]
    for k in sorted(wanted):
        if k == 'ice-stone':  # Gen 5's (sinnoh_data.py adds it): Johto's picture of it (hgss_menus.py).
            save(Image.open(os.path.join(OUT, '..', 'gen2', 'shop', 'items', 'ice-stone.png')), 'shop', 'items', 'ice-stone.png')
            continue
        _, gfx, p = rows[numbers[names[k]]]
        path = member('itemtool/itemdata/item_icon', gfx)
        if glob.glob(os.path.join(SRC, 'files', 'itemtool', 'itemdata', 'item_icon', 'narc_%04d.*' % p)):
            pal = palette(member('itemtool/itemdata/item_icon', p))
        else:  # The checkout keeps it in the PNG of the icon before it.
            flat = Image.open(member('itemtool/itemdata/item_icon', p - 1, '.png')).getpalette()
            pal = [tuple(flat[3 * i:3 * i + 3]) for i in range(16)]
        im = colour(indices(path, 32, 32), pal, 32, 32)
        save(im, 'shop', 'items', k + '.png')
    print(len(wanted), 'items')


if __name__ == '__main__':
    pokemon()
    trainers()
    battle()
    party()
    items()
