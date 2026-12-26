import { describe, expect, it } from 'vitest';
import * as fc from 'fast-check';
import {
  splitOverlaps,
  type Interval,
} from '../../../apps/web/src/lib/calculations/intervals';

const withoutOverlaps = <T extends Interval>(list: T[]) => splitOverlaps(list).unique;
const interval = (startMs: number, endMs: number, id = '') => ({ startMs, endMs, id });

describe('splitOverlaps', () => {
  it('returns nothing for no input, and drops empty and inverted intervals', () => {
    expect(withoutOverlaps([])).toEqual([]);
    expect(withoutOverlaps([interval(50, 50), interval(100, 50)])).toEqual([]);
  });

  it('keeps disjoint and touching intervals as they are, sorted by start', () => {
    expect(
      withoutOverlaps([interval(100, 150), interval(0, 50), interval(50, 60)]),
    ).toEqual([interval(0, 50), interval(50, 60), interval(100, 150)]);
  });

  it('gives shared time to the interval that started first', () => {
    expect(withoutOverlaps([interval(50, 150, 'b'), interval(0, 100, 'a')])).toEqual([
      interval(0, 100, 'a'),
      interval(100, 150, 'b'),
    ]);
  });

  it('drops intervals that are covered completely, whatever the input order', () => {
    const outer = interval(0, 300, 'outer');
    const sameStart = interval(0, 200, 'short');
    expect(withoutOverlaps([sameStart, interval(50, 200), outer])).toEqual([outer]);
  });

  it('returns the shared time as duplicates', () => {
    const list = [interval(0, 100, 'a'), interval(50, 150, 'b'), interval(60, 70, 'c')];
    expect(splitOverlaps(list).duplicate).toEqual([
      interval(50, 100, 'b'),
      interval(60, 70, 'c'),
    ]);
  });

  it('does not modify its input', () => {
    const input = [interval(50, 150), interval(0, 100)];
    withoutOverlaps(input);
    expect(input).toEqual([interval(50, 150), interval(0, 100)]);
  });

  it('covers exactly the same instants, each once, for the earliest interval', () => {
    const intervals = fc.array(
      fc
        .tuple(fc.integer({ min: 0, max: 80 }), fc.integer({ min: 0, max: 40 }))
        .map(([start, length]) => ({ startMs: start, endMs: start + length })),
      { maxLength: 12 },
    );
    fc.assert(
      fc.property(intervals, (list) => {
        const { unique, duplicate } = splitOverlaps(
          list.map((iv) => ({ ...iv, sourceStart: iv.startMs })),
        );
        const at = <T extends Interval>(pieces: T[], t: number) =>
          pieces.filter((iv) => iv.startMs <= t && t < iv.endMs);
        const starts = (pieces: { sourceStart: number }[]) =>
          pieces.map((piece) => piece.sourceStart).sort((a, b) => a - b);
        for (let t = 0; t < 125; t++) {
          const [first, ...others] = at(list, t)
            .map((iv) => iv.startMs)
            .sort((a, b) => a - b);
          expect(starts(at(unique, t))).toEqual(first === undefined ? [] : [first]);
          expect(starts(at(duplicate, t))).toEqual(others);
        }
      }),
      { numRuns: 200 },
    );
  });
});
