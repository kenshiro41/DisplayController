import { useEffect, useState } from 'react';
import type { Feature } from '../types/display';
import { isRangeAvailable } from '../features';
type Props = { title: string; feature: Feature; disabled: boolean; onCommit: (value: number) => void };
export function SliderBar({ title, feature, disabled, onCommit }: Props) {
  const [draft, setDraft] = useState(feature.current ?? 0);
  const [dragging, setDragging] = useState(false);
  useEffect(() => { setDraft(feature.current ?? 0); }, [feature.current, disabled]);
  const available = isRangeAvailable(feature);
  useEffect(() => {
    if (disabled || !available || dragging || draft === feature.current) return;
    const timer = setTimeout(() => onCommit(draft), 250);
    return () => clearTimeout(timer);
  }, [draft, dragging, available, disabled, feature.current, onCommit]);
  if (!available) return null;
  return <label className="slider-row">
    <span>{title}: {draft}</span>
    <input type="range" aria-label={title} min={0} max={feature.maximum ?? 100}
      value={draft} disabled={disabled}
      title={feature.error ?? undefined}
      onChange={e => setDraft(e.currentTarget.valueAsNumber)}
      onPointerDown={() => setDragging(true)}
      onPointerUp={() => setDragging(false)}
      onPointerCancel={() => { setDragging(false); setDraft(feature.current ?? 0); }}
      onBlur={() => setDragging(false)} />
  </label>;
}
