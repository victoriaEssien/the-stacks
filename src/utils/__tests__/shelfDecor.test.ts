import { describe, expect, it } from 'vitest';
import { lightDirection, sunVector } from '@/utils/sunPath';
import { shelfDecor } from '@/utils/shelfDecor';
import { DEFAULT_SHELF_CONFIG, layOutBooks } from '@/utils/shelfLayout';

const cases = Array.from({ length: 12 }, (_, index) => index);

describe('shelfDecor', () => {
  it('never stands an ornament on a shelf that has a book on it', () => {
    const books = Array.from({ length: 23 }, (_, index) => ({ id: `b${index}`, pageCount: 300 }));
    const layout = layOutBooks(books);
    const occupied = new Set(layout.placements.map((p) => `${p.caseIndex}:${p.shelfIndex}`));
    for (const item of shelfDecor(cases, layout.placements)) {
      expect(occupied.has(`${item.caseIndex}:${item.shelfIndex}`)).toBe(false);
    }
  });

  it('dresses some empty shelves and leaves others bare', () => {
    const items = shelfDecor(cases, []);
    const dressed = new Set(items.map((item) => `${item.caseIndex}:${item.shelfIndex}`));
    const total = cases.length * DEFAULT_SHELF_CONFIG.shelvesPerCase;
    expect(dressed.size).toBeGreaterThan(total * 0.3);
    expect(dressed.size).toBeLessThan(total * 0.8);
  });

  it('is the same on every visit', () => {
    expect(shelfDecor(cases, [])).toEqual(shelfDecor(cases, []));
  });

  it('keeps every ornament on the board', () => {
    const half = DEFAULT_SHELF_CONFIG.shelfWidth / 2;
    for (const item of shelfDecor(cases, [])) {
      expect(Math.abs(item.position[0])).toBeLessThan(half - 0.1);
    }
  });
});

describe('lightDirection', () => {
  const day = { sunElevation: 0.9, sunProgress: 0.5, daylight: 1 };

  it('always comes in through the left-hand windows, from above', () => {
    for (const sky of [
      day,
      { ...day, sunProgress: 0.1 },
      { sunElevation: -0.4, sunProgress: 1, daylight: 0 },
    ]) {
      const [x, y] = lightDirection(sky);
      expect(x).toBeLessThan(0);
      expect(y).toBeGreaterThan(0);
    }
  });

  it('comes from the front in the morning and the back in the evening', () => {
    expect(sunVector({ sunElevation: 0.4, sunProgress: 0.1 })[2]).toBeGreaterThan(0);
    expect(sunVector({ sunElevation: 0.4, sunProgress: 0.9 })[2]).toBeLessThan(0);
  });

  it('is steeper at noon than in the morning', () => {
    expect(sunVector({ sunElevation: 1, sunProgress: 0.5 })[1]).toBeGreaterThan(
      sunVector({ sunElevation: 0.25, sunProgress: 0.15 })[1],
    );
  });

  it('is a unit vector', () => {
    const [x, y, z] = lightDirection({ sunElevation: 0.3, sunProgress: 0.3, daylight: 0.2 });
    expect(Math.hypot(x, y, z)).toBeCloseTo(1, 6);
  });
});
