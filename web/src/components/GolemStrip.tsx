import {useEffect, useState} from 'react';
import type {GolemState} from '../types/podcast';

const FALLBACK_STATE: GolemState = {
  status: 'idle',
  queue_count: 0,
  active_show: null,
  updated_at: '',
};

const STATUS_LABEL: Record<GolemState['status'], string> = {
  idle: 'IDLE // LEANING ON THE VAULT DOOR',
  sorting: 'SORTING // HOPPER CLOCK TICKING',
  forging: 'FORGING // AI GEM FORGE LIT',
  uploading_r2: 'HAULING // CLOUDFLARE R2 VAULT',
  synced: 'SYNCED // ALL REELS IN CUSTODY',
};

export function GolemStrip() {
  const [state, setState] = useState<GolemState>(FALLBACK_STATE);

  useEffect(() => {
    let active = true;
    const load = async () => {
      try {
        const res = await fetch('./outputs/golem_state.json', {cache: 'no-store'});
        if (!res.ok) return;
        const data = (await res.json()) as Partial<GolemState>;
        if (!active || !data.status) return;
        setState({
          status: data.status,
          queue_count: typeof data.queue_count === 'number' ? data.queue_count : 0,
          active_show: typeof data.active_show === 'string' ? data.active_show : null,
          updated_at: typeof data.updated_at === 'string' ? data.updated_at : '',
        });
      } catch {
        // Static projection offline: stay cleanly idle
      }
    };
    load();
    const id = window.setInterval(load, 45000);
    return () => {
      active = false;
      window.clearInterval(id);
    };
  }, []);

  return (
    <aside
      aria-label="Copper Golem pipeline status"
      className="border-2 border-dashed border-amber-700/80 bg-[#1a1612] px-4 py-2 font-mono text-xs text-amber-200 shadow-inner"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="font-bold tracking-wider uppercase text-amber-400">
          {STATUS_LABEL[state.status]}
        </span>
        <span className="text-amber-100/80">
          QUEUE: <strong>{state.queue_count}</strong>
          {state.active_show ? ` // SHOW: ${state.active_show}` : ''}
        </span>
      </div>
    </aside>
  );
}
