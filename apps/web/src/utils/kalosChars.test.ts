import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { KALOS_BOSS_MODELS, KALOS_CLASS_MODELS, KALOS_ENCOUNTER_MODELS, KALOS_FALLBACK_MODELS, KALOS_PLAYER_MODELS } from './kalosCharModels';
import { FACING_YAW, kalosFigureModel, kalosPlayerModel, poseInto, turnToward, walkFrameRate } from './kalosChars';

describe('kalosFigureModel', () => {
  it("gives a boss their own model and a trainer their class's, a man's or a woman's", () => {
    expect(kalosFigureModel({ title: 'Viola', boss: 'viola' })).toBe(`/routes/xy/chars/${KALOS_BOSS_MODELS.viola}/`);
    expect(kalosFigureModel({ title: 'Youngster Joey', sprite: 'bw/youngster' })).toBe(`/routes/xy/chars/${KALOS_CLASS_MODELS.Youngster!.m}/`);
    expect(kalosFigureModel({ title: 'Cooltrainer Mary', sprite: 'bw/ace_trainer_f' })).toBe(`/routes/xy/chars/${KALOS_CLASS_MODELS.Cooltrainer!.f}/`);
    expect(kalosFigureModel({ title: 'Cooltrainer Rio', sprite: 'bw/ace_trainer' })).toBe(`/routes/xy/chars/${KALOS_CLASS_MODELS.Cooltrainer!.m}/`);
    expect(kalosFigureModel({ title: 'Jr. Trainer Ami', sprite: 'bw/school_kid_f' })).toBe(`/routes/xy/chars/${KALOS_CLASS_MODELS['Jr. Trainer']!.f}/`);
    // A class with only women's models (a Lass) is one whatever the name.
    expect(kalosFigureModel({ title: 'Lass Haley', sprite: 'bw/lass' })).toBe(`/routes/xy/chars/${KALOS_CLASS_MODELS.Lass!.f}/`);
  });
  it('gives any other class an Ace Trainer, and a non-battle NPC its own by its sprite', () => {
    expect(kalosFigureModel({ title: 'Pokémon Breeder Tess', sprite: 'bw/pokemon_breeder_f' })).toBe(`/routes/xy/chars/${KALOS_FALLBACK_MODELS.f}/`);
    expect(kalosFigureModel({ title: 'Card Shop', sprite: 'bw/clerk', bubble: 'shop' })).toBe(`/routes/xy/chars/${KALOS_ENCOUNTER_MODELS.clerk}/`);
    expect(kalosFigureModel({ title: 'Pokémon Center', sprite: 'bw/nurse', bubble: 'center' })).toBe(`/routes/xy/chars/${KALOS_ENCOUNTER_MODELS.nurse}/`);
  });
  it('keeps the billboard for an item ball and a boss with no model', () => {
    expect(kalosFigureModel({ title: 'Mystery', sprite: 'bw/item_ball', bubble: 'event' })).toBeNull();
    expect(kalosFigureModel({ title: 'Brock', boss: 'brock' })).toBeNull();
  });
  it('is Calem or Serena for the player', () => {
    expect(kalosPlayerModel('male')).toBe(`/routes/xy/chars/${KALOS_PLAYER_MODELS.male}/`);
    expect(kalosPlayerModel('female')).toBe(`/routes/xy/chars/${KALOS_PLAYER_MODELS.female}/`);
  });
  it('has every model it names in public/, with few enough bones for the vertex shader', () => {
    const members = new Set([...Object.values(KALOS_PLAYER_MODELS), ...Object.values(KALOS_BOSS_MODELS), ...Object.values(KALOS_ENCOUNTER_MODELS), ...Object.values(KALOS_FALLBACK_MODELS), ...Object.values(KALOS_CLASS_MODELS).flatMap((c) => Object.values(c))]);
    for (const n of members) {
      const file = JSON.parse(readFileSync(fileURLToPath(new URL(`../../public/routes/xy/chars/${n}/chars.json`, import.meta.url)), 'utf8')) as { bones: number; animations: Record<string, unknown> };
      // 3 vec4 uniforms a bone: 40 bones and three.js' own fit well inside the 256 vertex uniform vectors phones give WebGL.
      expect(file.bones, `member ${n}`).toBeLessThanOrEqual(40);
      expect(Object.keys(file.animations).sort(), `member ${n}`).toEqual(['stand', 'walk']);
    }
  });
});

describe('turnToward', () => {
  it('turns the shorter way round, by at most a step', () => {
    expect(turnToward(0, Math.PI / 2, 0.1)).toBeCloseTo(0.1);
    expect(turnToward(0, -Math.PI / 2, 0.1)).toBeCloseTo(-0.1);
    // From facing left to facing up: through the back, not round the front.
    expect(turnToward(FACING_YAW.left, FACING_YAW.up, 0.1)).toBeCloseTo(FACING_YAW.left - 0.1);
    expect(turnToward(0.05, 0, 0.1)).toBe(0);
  });
});

describe('poseInto', () => {
  // Two bones, 2 frames (3 baked): each value the frame's number.
  const mats = new Float32Array(3 * 2 * 12).map((_, i) => Math.floor(i / 24));
  it('mixes the two frames either side', () => {
    const out = poseInto(mats, 2, 2, 0.5, new Float32Array(24));
    expect([...out].every((v) => v === 0.5)).toBe(true);
    expect(poseInto(mats, 2, 2, 1.25, new Float32Array(24))[23]).toBeCloseTo(1.25);
  });
  it('wraps round the loop, and holds a still pose', () => {
    expect(poseInto(mats, 2, 2, 2.5, new Float32Array(24))[0]).toBeCloseTo(0.5);
    expect(poseInto(mats, 2, 2, -0.5, new Float32Array(24))[0]).toBeCloseTo(1.5);
    expect(poseInto(mats, 2, 0, 7.3, new Float32Array(24))[0]).toBe(0);
  });
});

it('walks a loop in two steps', () => {
  expect(walkFrameRate(14, 267) * 2 * 267).toBeCloseTo(14);
});
