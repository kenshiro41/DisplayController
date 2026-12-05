import { useEffect, useState } from 'react';
import { invoke } from '@tauri-apps/api/core';
import { hex, inputOptions, parseCode } from '../inputSources';
import { useProfile } from '../profiles';
import type { Display, Feature, WriteOutcome } from '../types/display';
import { SliderBar } from './SliderBar';

type Props = { display: Display; number: number; busy: boolean;
  onWrite: (id: string, code: number, value: number) => Promise<WriteOutcome> };
export function DisplayPage({ display: d, number, busy, onWrite }: Props) {
  const { profile, save, storageError } = useProfile(d.profile_id);
  const [manual, setManual] = useState('');
  const [alias, setAlias] = useState('');
  const [selected, setSelected] = useState('');
  const [outcome, setOutcome] = useState<string | null>(null);
  const [pendingInput, setPendingInput] = useState<number | null>(null);
  useEffect(() => {
    if (pendingInput !== null && d.input.current === pendingInput) {
      setPendingInput(null);
      setOutcome('Input confirmed: ' + hex(pendingInput));
    }
  }, [d.input.current, pendingInput]);
  const disabled = busy || !!d.control_error;
  const options = inputOptions(d.input_codes, d.input.current, profile.inputs);
  const proposed = selected ? Number(selected) : null;
  const addCode = parseCode(manual);
  async function write(code: number, value: number) {
    setOutcome(null);
    try {
      const result = await onWrite(d.id, code, value);
      if (code === 0x60) setPendingInput(result.status === 'unverified' ? value : null);
      setOutcome(result.status === 'verified' ? 'Confirmed: ' + (code === 0x60 ? hex(value) : value) :
        result.status === 'mismatch' ? 'Monitor returned ' + result.observed + ' instead of the requested value.' :
        result.error ?? 'Request sent; not confirmed.');
    } catch (error) { setPendingInput(null); setOutcome(String(error)); }
  }
  function addInput() {
    if (addCode === null) return;
    save({ ...profile, inputs: { ...profile.inputs, [String(addCode)]: alias.trim() || 'Custom input' } });
    setSelected(String(addCode)); setManual(''); setAlias('');
  }
  function slider(title: string, feature: Feature, code: number) {
    return <SliderBar title={title} feature={feature} disabled={disabled}
      onCommit={value => void write(code, value)} />;
  }
  return <section className="display-card">
    <h2>{number} — {profile.name || d.name}{d.primary ? ' (Primary)' : ''}</h2>
    <p>{d.name} · {d.width} × {d.height} · ({d.bounds.x}, {d.bounds.y})</p>
    <p>Serial: {d.serial ?? 'Unknown'}</p>
    <label>Display name <input value={profile.name} onChange={e => save({ ...profile, name: e.target.value })}
      placeholder={d.name} /></label>
    {!d.profile_id && <p className="notice">No unique persistent identity; custom names are session-only.</p>}
    {storageError && <p role="alert">{storageError}</p>}
    {d.control_error && <p role="alert">{d.control_error}</p>}
    <h3>Input source</h3>
    <p>Current: {d.input.current === null || d.input.current === 0 ? 'Unknown / unavailable' :
      (options.find(o => o.code === d.input.current)?.label ?? 'Unknown') + ' (' + hex(d.input.current) + ')'}
      {pendingInput !== null && d.input.current !== pendingInput ? ' · Requested ' + hex(pendingInput) + ' (unverified)' : ''}</p>
    <label>Switch to <select value={selected} onChange={e => setSelected(e.target.value)} disabled={disabled}>
      <option value="">Choose input</option>
      {options.map(o => <option key={o.code} value={o.code}>{o.label} ({hex(o.code)}, {o.origin})</option>)}
    </select></label>
    <button disabled={disabled || proposed === null || proposed === d.input.current || !options.some(o => o.code === proposed)}
      onClick={() => { if (proposed !== null) void write(0x60, proposed); }}>Switch input</button>
    {d.capabilities_error && <p className="notice">{d.capabilities_error}</p>}
    {!d.input_codes.length && <p className="notice">No input values advertised. Add a code confirmed for this monitor; standard labels may vary by manufacturer.</p>}
    <details>
      <summary>Manage inputs / vendor-specific codes</summary>
      <p>Enter a known decimal or hexadecimal VCP value (e.g. 17 or 0x11). Adding an entry does not switch the input.</p>
      <label>Code <input value={manual} onChange={e => setManual(e.target.value)} placeholder="0x11" /></label>
      <label>Name <input value={alias} onChange={e => setAlias(e.target.value)} placeholder="Work PC" /></label>
      <button disabled={addCode === null} onClick={addInput}>Save input</button>
      {Object.entries(profile.inputs).map(([code, name]) => <div key={code} className="input-alias">
        <span>{name} ({hex(Number(code))})</span>
        <button onClick={() => { const inputs = { ...profile.inputs }; delete inputs[code]; save({ ...profile, inputs }); if (selected === code) setSelected(''); }}>Remove</button>
      </div>)}
    </details>
    <h3>Picture and sound</h3>
    {slider('Brightness', d.brightness, 0x10)}
    {slider('Contrast', d.contrast, 0x12)}
    {slider('Sharpness', d.sharpness, 0x87)}
    {slider('Volume', d.volume, 0x62)}
    <button disabled={disabled || ![1, 2].includes(d.mute.current ?? 0)}
      onClick={() => void write(0x8d, d.mute.current === 1 ? 2 : 1)}>
      {d.mute.current === 1 ? 'Unmute' : d.mute.current === 2 ? 'Mute' : 'Mute unavailable'}
    </button>
    {outcome && <p role="status">{outcome}</p>}
    <details><summary>Diagnostics</summary>
      <p>Device: {d.connection ?? d.id}</p>
      <pre>{d.capabilities ?? d.capabilities_error ?? 'No capabilities'}</pre>
      <pre>{JSON.stringify({ input: d.input, brightness: d.brightness, contrast: d.contrast, sharpness: d.sharpness, volume: d.volume, mute: d.mute }, null, 2)}</pre>
      <button onClick={() => void invoke('identify_displays', { ids: [d.id] }).catch(e => setOutcome(String(e)))}>Identify this display (1)</button>
    </details>
  </section>;
}
