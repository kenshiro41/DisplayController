import type { Feature } from './types/display';

export function isRangeAvailable(feature: Feature): boolean {
  return feature.current !== null && feature.maximum !== null &&
    Number.isFinite(feature.current) && Number.isFinite(feature.maximum) &&
    feature.current >= 0 && feature.maximum > 0 && feature.current <= feature.maximum;
}

export function isMuteAvailable(feature: Feature): boolean {
  return feature.current === 1 || feature.current === 2;
}

export function isInputAvailable(current: number | null, codes: readonly number[]): boolean {
  return (current !== null && current > 0 && current <= 65535) ||
    codes.some(code => Number.isInteger(code) && code > 0 && code <= 65535);
}
