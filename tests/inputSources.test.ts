import { expect, test } from 'bun:test';
import { inputOptions, parseCode } from '../src/inputSources';

test('only confirmed or reported inputs are listed; unknown codes survive', () => {
  expect(inputOptions([17, 0x1234, 17], 15, { '18': 'Console' })).toEqual([
    { code: 17, label: 'HDMI 1', origin: 'reported' },
    { code: 0x1234, label: 'Unknown input', origin: 'reported' },
    { code: 18, label: 'Console', origin: 'custom' },
    { code: 15, label: 'DisplayPort 1', origin: 'current' },
  ]);
  expect(inputOptions([], null, {})).toEqual([]);
});
test('manual code validation', () => {
  expect(parseCode('0x11')).toBe(17);
  expect(parseCode('65535')).toBe(65535);
  for (const invalid of ['', '0', '0x10000', '1e2', '-1', '12x']) expect(parseCode(invalid)).toBeNull();
});
