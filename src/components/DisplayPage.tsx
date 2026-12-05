import { useEffect, useState } from 'react';
import { isInputAvailable, isMuteAvailable, isRangeAvailable } from '../features';
import { hex, inputOptions, parseCode } from '../inputSources';
import { useProfile } from '../profiles';
import type { Display, WriteOutcome } from '../types/display';
import { SliderBar } from './SliderBar';

type Props = { display: Display; number: number; busy: boolean;
  onWrite: (id: string, code: number, value: number) => Promise<WriteOutcome> };

const ranges = [
  { title: 'Brightness', field: 'brightness', code: 0x10 },
  { title: 'Contrast', field: 'contrast', code: 0x12 },
  { title: 'Sharpness', field: 'sharpness', code: 0x87 },
  { title: 'Volume', field: 'volume', code: 0x62 },
] as const;

export function DisplayPage({ display: d, number, busy, onWrite }: Props) {
  const { profile, save, storageError } = useProfile(d.profile_id);
  const [manual, setManual] = useState('');
  const [alias, setAlias] = useState('');
  const [selected, setSelected] = useState('');
  const [outcome, setOutcome] = useState<string | null>(null);
  const [errorDetail, setErrorDetail] = useState<string | null>(null);
  const [pendingInput, setPendingInput] = useState<number | null>(null);
  useEffect(() => {
    if (pendingInput !== null && d.input.current === pendingInput) {
      setPendingInput(null);
      setOutcome(null);
      setErrorDetail(null);
    }
  }, [d.input.current, pendingInput]);
  const controllable = !d.control_error;
  const disabled = busy || !controllable;
  const options = inputOptions(d.input_codes, d.input.current, profile.inputs);
  const showInput = controllable && isInputAvailable(d.input.current, options.map(o => o.code));
  const activeInput = options.find(o => o.code === d.input.current);
  const proposed = options.find(o => String(o.code) === selected && o.code !== d.input.current)?.code ?? null;
  const addCode = parseCode(manual);
  const availableRanges = controllable ? ranges.filter(r => isRangeAvailable(d[r.field])) : [];
  const showMute = controllable && isMuteAvailable(d.mute);

  function inputLabel(option: (typeof options)[number]) {
    return option.label === 'Unknown input' ? hex(option.code) : option.label;
  }

  async function write(code: number, value: number) {
    setOutcome(null);
    setErrorDetail(null);
    try {
      const result = await onWrite(d.id, code, value);
      if (code === 0x60) {
        setPendingInput(result.status === 'unverified' ? value : null);
        if (result.status === 'verified') setSelected('');
      }
      if (result.status !== 'verified') {
        setOutcome(result.status === 'mismatch' ? 'Change not confirmed.' : 'Sent. Refresh to confirm.');
        setErrorDetail(result.error);
      }
    } catch (error) {
      if (code === 0x60) setPendingInput(null);
      setOutcome('Change failed.');
      setErrorDetail(String(error));
    }
  }
  function addInput() {
    if (addCode === null) return;
    save({ ...profile, inputs: { ...profile.inputs, [String(addCode)]: alias.trim() || hex(addCode) } });
    setSelected(String(addCode)); setManual(''); setAlias('');
  }

  return <section className="display-card">
    <h2>{number} — {profile.name || d.name}{d.primary ? ' (Primary)' : ''}</h2>
    <p className="display-meta">{d.width} × {d.height}</p>
    {showInput && <div className="input-controls">
      <label>Input <select value={proposed === null ? '' : String(proposed)} onChange={e => setSelected(e.target.value)} disabled={disabled}>
        <option value="">{activeInput ? inputLabel(activeInput) + ' (Current)' : 'Select input'}</option>
        {options.filter(o => o.code !== d.input.current).map(o =>
          <option key={o.code} value={o.code}>{inputLabel(o)}</option>)}
      </select></label>
      <button disabled={disabled || proposed === null || proposed === d.input.current}
        onClick={() => { if (proposed !== null) void write(0x60, proposed); }}>Switch</button>
    </div>}
    {availableRanges.map(r => <SliderBar key={r.field} title={r.title} feature={d[r.field]} disabled={disabled}
      onCommit={value => void write(r.code, value)} />)}
    {showMute && <button disabled={disabled} onClick={() => void write(0x8d, d.mute.current === 1 ? 2 : 1)}>
      {d.mute.current === 1 ? 'Unmute' : 'Mute'}
    </button>}
    {outcome && <p role="status">{outcome}</p>}
    {storageError && <p role="alert">{storageError}</p>}
    <details>
      <summary>Settings</summary>
      <label>Name <input value={profile.name} onChange={e => save({ ...profile, name: e.target.value })}
        placeholder={d.name} /></label>
      {!d.profile_id && <p className="notice">Names are session-only.</p>}
      {controllable && <details>
        <summary>Custom inputs</summary>
        <label>Code <input value={manual} onChange={e => setManual(e.target.value)} placeholder="0x11"
          title="Enter a decimal or hexadecimal code confirmed for this monitor." /></label>
        <label>Name <input value={alias} onChange={e => setAlias(e.target.value)} placeholder="Work PC" /></label>
        <button disabled={addCode === null} onClick={addInput}>Save input</button>
        {options.length > 0 && <div className="notice">{options.map(o => <div key={o.code}>{inputLabel(o)} · {hex(o.code)} · {o.origin}</div>)}</div>}
        {Object.entries(profile.inputs).map(([code, name]) => <div key={code} className="input-alias">
          <span>{name} ({hex(Number(code))})</span>
          <button onClick={() => { const inputs = { ...profile.inputs }; delete inputs[code]; save({ ...profile, inputs }); if (selected === code) setSelected(''); }}>Remove</button>
        </div>)}
      </details>}
      <details><summary>Diagnostics</summary>
        <pre>{JSON.stringify({
          name: d.name, serial: d.serial, device: d.connection ?? d.id, bounds: d.bounds,
          control_error: d.control_error, capabilities: d.capabilities, capabilities_error: d.capabilities_error,
          input: d.input, brightness: d.brightness, contrast: d.contrast, sharpness: d.sharpness,
          volume: d.volume, mute: d.mute, pending_input: pendingInput, last_write_error: errorDetail,
        }, null, 2)}</pre>
      </details>
    </details>
  </section>;
}
