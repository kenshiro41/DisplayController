import { invoke } from '@tauri-apps/api/core';
import { getCurrentWebviewWindow } from '@tauri-apps/api/webviewWindow';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef, useState } from 'react';
import { DisplayPage } from './components/DisplayPage';
import type { Display, Identity, WriteOutcome } from './types/display';
import './app.css';

function topologyKey(displays: Identity[]) {
  return JSON.stringify(displays.map(d => [d.id, d.bounds, d.primary, d.control_error]));
}
function Layout({ displays }: { displays: Display[] }) {
  if (!displays.length) return null;
  const minX = Math.min(...displays.map(d => d.bounds.x));
  const minY = Math.min(...displays.map(d => d.bounds.y));
  const width = Math.max(...displays.map(d => d.bounds.x + d.bounds.width)) - minX;
  const height = Math.max(...displays.map(d => d.bounds.y + d.bounds.height)) - minY;
  const scale = Math.min(320 / Math.max(width, 1), 170 / Math.max(height, 1));
  return <div className="layout" aria-label="Display arrangement">
    <div style={{ position: 'relative', width: width * scale, height: height * scale }}>
      {displays.map((d, i) => <a key={d.id} href={'#display-' + i} aria-label={'Display ' + (i + 1) + ', ' + d.name}
        className={'monitor ' + (d.primary ? 'primary' : '')}
        style={{ left: (d.bounds.x - minX) * scale, top: (d.bounds.y - minY) * scale,
          width: d.bounds.width * scale, height: d.bounds.height * scale }}>{i+1}</a>)}
    </div>
  </div>;
}
function Controller() {
  const client = useQueryClient();
  const query = useQuery({ queryKey: ['displays'], queryFn: () => invoke<Display[]>('get_displays'),
    retry: false, refetchOnWindowFocus: true, staleTime: 30_000, refetchInterval: 60_000 });
  const topology = useQuery({ queryKey: ['topology'], queryFn: () => invoke<Identity[]>('get_topology'),
    retry: false, refetchInterval: 5000, refetchOnWindowFocus: false });
  const attemptedTopology = useRef<string | null>(null);
  const writing = useRef(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const displays = query.data ?? [];
  const signature = topology.data ? topologyKey(topology.data) : null;
  useEffect(() => {
    if (signature === null || busy || query.isFetching || !query.data) return;
    const observed = topologyKey(query.data);
    if (signature === observed) {
      attemptedTopology.current = null;
      return;
    }
    // Try once per pair of mismatched snapshots; a later topology poll can retry.
    const pair = JSON.stringify([signature, observed, topology.dataUpdatedAt]);
    if (attemptedTopology.current !== pair) {
      attemptedTopology.current = pair;
      void query.refetch();
    }
  }, [signature, busy, query.isFetching, query.data, query.refetch, topology.dataUpdatedAt]);

  async function write(id: string, code: number, value: number) {
    if (writing.current) throw new Error('Another display command is running');
    writing.current = true; setBusy(true);
    try {
      await client.cancelQueries({ queryKey: ['displays'], exact: true });
      const result = await invoke<WriteOutcome>('set_feature', { id, code, value });
      const feature = ({ 16: 'brightness', 18: 'contrast', 135: 'sharpness', 98: 'volume', 141: 'mute', 96: 'input' } as const)[code as 16 | 18 | 135 | 98 | 141 | 96];
      if (feature) client.setQueryData<Display[]>(['displays'], old => old?.map(d => d.id === id ?
        { ...d, [feature]: { ...d[feature], current: result.observed, error: result.error } } : d));
      return result;
    } finally { writing.current = false; setBusy(false); }
  }
  async function identify() {
    setError(null);
    try { await invoke('identify_displays', { ids: displays.map(d => d.id) }); }
    catch (e) { setError(String(e)); }
  }
  return <main>
    <h1>Display Controller</h1>
    <div className="toolbar">
      <button disabled={busy || query.isFetching} onClick={() => void query.refetch()}>Refresh</button>
      <button disabled={!displays.length || busy} onClick={() => void identify()}>Identify displays</button>
    </div>
    {query.isFetching && <p role="status">Reading monitor information…</p>}
    {(query.error || topology.error || error) && <p role="alert">{String(query.error || topology.error || error)}</p>}
    {!query.isFetching && !displays.length && <p>No displays detected. Check connection and DDC/CI settings.</p>}
    <Layout displays={displays} />
    {displays.map((d, i) => <div id={'display-' + i} key={d.id + ':' + (d.profile_id ?? '')}>
      <DisplayPage display={d} number={i + 1} busy={busy || query.isFetching || !topology.data || !!query.error || !!topology.error || signature !== topologyKey(displays)}
        onWrite={write} />
    </div>)}
  </main>;
}
export default function App() {
  const label = getCurrentWebviewWindow().label;
  if (label.startsWith('identify-')) return <div className="identify">{label.split('-')[1]}</div>;
  return <Controller />;
}
