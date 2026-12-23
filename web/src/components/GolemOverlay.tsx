import {useEffect, useState} from 'react';
import type {GolemState} from '../types/podcast';

const FALLBACK_STATE: GolemState = {
  status: 'idle',
  queue_count: 0,
  active_show: null,
  updated_at: '',
};

const BADGE_TEXT: Record<GolemState['status'], string> = {
  idle: 'GOLEM: IDLE',
  sorting: 'GOLEM: SORTING',
  forging: 'GOLEM: FORGING',
  uploading_r2: 'GOLEM: R2 VAULT',
  synced: 'GOLEM: SYNCED',
};

export function GolemOverlay() {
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

  const isWorking = state.status !== 'idle' || state.queue_count > 0;

  return (
    <div
      aria-hidden="true"
      className="pointer-events-none fixed inset-x-0 bottom-4 z-50 overflow-hidden"
    >
      <div
        className={`inline-flex items-center gap-2 border-2 border-amber-700/90 bg-[#1a1612]/90 px-3 py-1 font-mono text-[11px] font-bold tracking-wider text-amber-300 shadow-lg ${
          isWorking ? 'animate-pulse' : 'opacity-80'
        }`}
      >
        <span>{BADGE_TEXT[state.status]}</span>
        {state.queue_count > 0 && (
          <span className="text-amber-100">[{state.queue_count}]</span>
        )}
        {state.active_show && (
          <span className="text-amber-400/90">//{state.active_show}</span>
        )}
      </div>
    </div>
  );
}
