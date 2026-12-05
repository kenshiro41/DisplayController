import { expect, test } from 'bun:test';
import { isInputAvailable, isMuteAvailable, isRangeAvailable } from '../src/features';
import type { Feature } from '../src/types/display';

const feature = (current: number | null, maximum: number | null): Feature =>
  ({ current, maximum, error: null });

test('range controls hide missing and invalid values, not valid zero', () => {
  expect(isRangeAvailable(feature(0, 100))).toBe(true);
  expect(isRangeAvailable(feature(30, 255))).toBe(true);
  for (const f of [feature(null, 100), feature(10, null), feature(0, 0), feature(101, 100), feature(-1, 100), feature(NaN, 100)]) {
    expect(isRangeAvailable(f)).toBe(false);
  }
});
test('mute is shown only for recognized mute values', () => {
  expect(isMuteAvailable(feature(1, null))).toBe(true);
  expect(isMuteAvailable(feature(2, null))).toBe(true);
  for (const n of [null, 0, 3]) expect(isMuteAvailable(feature(n, null))).toBe(false);
});
test('input control remains accessible for known codes when current input is unreadable', () => {
  expect(isInputAvailable(null, [])).toBe(false);
  expect(isInputAvailable(0, [])).toBe(false);
  expect(isInputAvailable(17, [])).toBe(true);
  expect(isInputAvailable(null, [18])).toBe(true);
  expect(isInputAvailable(null, [0, -1, 65536])).toBe(false);
});
