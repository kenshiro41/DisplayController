import { useEffect, useState } from 'react';
import type { Feature } from '../types/display';
type Props = { title: string; feature: Feature; disabled: boolean; onCommit: (value: number) => void };
export function SliderBar({ title, feature, disabled, onCommit }: Props) {
  const [draft, setDraft] = useState(feature.current ?? 0);
  useEffect(() => { setDraft(feature.current ?? 0); }, [feature.current, disabled]);
  const available = feature.current !== null && feature.maximum !== null &&
    feature.maximum > 0 && feature.current <= feature.maximum;
  function commit(value: number) {
    if (!disabled && available && value !== feature.current) onCommit(value);
  }
  return <label className="slider-row">
    <span>{title}: {available ? draft + ' / ' + feature.maximum : 'Unavailable'}</span>
    <input type="range" aria-label={title} min={0} max={feature.maximum || 100}
      value={draft} disabled={disabled || !available}
      title={feature.error ?? undefined}
      onChange={e => setDraft(e.currentTarget.valueAsNumber)}
      onPointerUp={e => commit(e.currentTarget.valueAsNumber)}
      onKeyUp={e => { if (['ArrowLeft','ArrowRight','ArrowUp','ArrowDown','Home','End','PageUp','PageDown'].includes(e.key)) commit(e.currentTarget.valueAsNumber); }} />
  </label>;
}
