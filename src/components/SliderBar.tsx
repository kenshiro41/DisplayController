import { useEffect, useState } from 'react';
import type { Feature } from '../types/display';
type Props = { title: string; feature: Feature; disabled: boolean; onCommit: (value: number) => void };
export function SliderBar({ title, feature, disabled, onCommit }: Props) {
  const [draft, setDraft] = useState(feature.current ?? 0);
  const [dragging, setDragging] = useState(false);
  useEffect(() => { setDraft(feature.current ?? 0); }, [feature.current, disabled]);
  const available = feature.current !== null && feature.maximum !== null &&
    feature.maximum > 0 && feature.current <= feature.maximum;
  useEffect(() => {
    if (disabled || !available || dragging || draft === feature.current) return;
    const timer = setTimeout(() => onCommit(draft), 250);
    return () => clearTimeout(timer);
  }, [draft, dragging, available, disabled, feature.current, onCommit]);
  return <label className="slider-row">
    <span>{title}: {available ? draft + ' / ' + feature.maximum : 'Unavailable'}</span>
    <input type="range" aria-label={title} min={0} max={feature.maximum || 100}
      value={draft} disabled={disabled || !available}
      title={feature.error ?? undefined}
      onChange={e => setDraft(e.currentTarget.valueAsNumber)}
      onPointerDown={() => setDragging(true)}
      onPointerUp={() => setDragging(false)}
      onPointerCancel={() => { setDragging(false); setDraft(feature.current ?? 0); }}
      onBlur={() => setDragging(false)} />
  </label>;
}
