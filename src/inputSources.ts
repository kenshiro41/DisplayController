const standard: Record<number, string> = {
  1: 'VGA 1', 2: 'VGA 2', 3: 'DVI 1', 4: 'DVI 2',
  5: 'Composite 1', 6: 'Composite 2', 7: 'S-Video 1', 8: 'S-Video 2',
  9: 'Tuner 1', 10: 'Tuner 2', 11: 'Tuner 3',
  12: 'Component 1', 13: 'Component 2', 14: 'Component 3',
  15: 'DisplayPort 1', 16: 'DisplayPort 2', 17: 'HDMI 1', 18: 'HDMI 2',
  27: 'USB-C (common mapping)',
};
export const hex = (code: number) => '0x' + code.toString(16).toUpperCase().padStart(2, '0');
export function parseCode(text: string): number | null {
  const value = text.trim();
  if (!/^(?:0x[0-9a-f]{1,4}|[0-9]{1,5})$/i.test(value)) return null;
  const code = Number(value);
  return Number.isInteger(code) && code > 0 && code <= 65535 ? code : null;
}
export type Profile = { name: string; inputs: Record<string, string> };
export function inputOptions(advertised: number[], current: number | null, custom: Record<string, string>) {
  const codes = [...new Set([...advertised, ...Object.keys(custom).map(parseCode).filter((n): n is number => n !== null),
    ...(current !== null && current > 0 ? [current] : [])])].filter(code => code > 0 && code <= 65535);
  return codes.map(code => ({
    code, label: custom[String(code)] || standard[code] || 'Unknown input',
    origin: String(code) in custom ? 'custom' : advertised.includes(code) ? 'reported' : 'current',
  }));
}
