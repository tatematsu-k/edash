import { describe, it, expect } from 'vitest';
import { median, percentile } from './stats';

describe('median', () => {
  it('returns 0 for an empty array', () => {
    expect(median([])).toBe(0);
  });

  it('returns the single element for a one-element array', () => {
    expect(median([42])).toBe(42);
  });

  it('returns the middle value for an odd count', () => {
    expect(median([3, 1, 2])).toBe(2);
  });

  it('returns the average of the two middle values for an even count', () => {
    expect(median([1, 2, 3, 4])).toBe(2.5);
  });

  it('does not mutate the input array', () => {
    const input = [3, 1, 2];
    median(input);
    expect(input).toEqual([3, 1, 2]);
  });
});

describe('percentile', () => {
  it('returns 0 for an empty array', () => {
    expect(percentile([], 90)).toBe(0);
  });

  it('returns the single element for a one-element array', () => {
    expect(percentile([7], 90)).toBe(7);
  });

  it('returns min at p=0 and max at p=100', () => {
    expect(percentile([10, 20, 30, 40], 0)).toBe(10);
    expect(percentile([10, 20, 30, 40], 100)).toBe(40);
  });

  it('matches the median at p=50 for an odd count', () => {
    expect(percentile([1, 2, 3], 50)).toBe(2);
  });

  it('linearly interpolates the p90 tail', () => {
    // values 1..10, rank = 0.9 * 9 = 8.1 -> between sorted[8]=9 and sorted[9]=10
    expect(percentile([1, 2, 3, 4, 5, 6, 7, 8, 9, 10], 90)).toBeCloseTo(9.1, 10);
  });

  it('clamps p below 0 and above 100', () => {
    expect(percentile([10, 20, 30], -5)).toBe(10);
    expect(percentile([10, 20, 30], 150)).toBe(30);
  });
});
