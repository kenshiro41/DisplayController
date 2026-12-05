import { useState } from 'react';
import { parseCode, type Profile } from './inputSources';
const empty = (): Profile => ({ name: '', inputs: {} });
export function useProfile(id: string | null) {
  const key = id ? 'display-controller:profile:v1:' + id : null;
  const [profile, setProfile] = useState<Profile>(() => {
    try {
      const raw = key ? localStorage.getItem(key) : null;
      if (!raw) return empty();
      const parsed: unknown = JSON.parse(raw);
      if (!parsed || typeof parsed !== 'object') return empty();
      const p = parsed as Partial<Profile>;
      return { name: typeof p.name === 'string' ? p.name : '',
        inputs: p.inputs && typeof p.inputs === 'object' ? Object.fromEntries(
          Object.entries(p.inputs).filter(([code, v]) => parseCode(code) !== null && String(parseCode(code)) === code && typeof v === 'string')) : {} };
    } catch { return empty(); }
  });
  const [storageError, setStorageError] = useState<string | null>(null);
  function save(next: Profile) {
    setProfile(next);
    if (!key) return;
    try { localStorage.setItem(key, JSON.stringify(next)); setStorageError(null); }
    catch { setStorageError('Could not save display preferences.'); }
  }
  return { profile, save, storageError };
}
