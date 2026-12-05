export type Bounds = { x: number; y: number; width: number; height: number };
export type Identity = {
  id: string;
  profile_id: string | null;
  name: string;
  serial: string | null;
  connection: string | null;
  bounds: Bounds;
  width: number;
  height: number;
  primary: boolean;
  control_error: string | null;
};
export type Feature = { current: number | null; maximum: number | null; error: string | null };
export type Display = Identity & {
  input: Feature;
  brightness: Feature;
  contrast: Feature;
  sharpness: Feature;
  volume: Feature;
  mute: Feature;
  input_codes: number[];
  capabilities: string | null;
  capabilities_error: string | null;
};
export type WriteOutcome = {
  status: 'verified' | 'mismatch' | 'unverified';
  observed: number | null;
  error: string | null;
};
