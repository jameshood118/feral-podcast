import type {ShowRecord} from '../types/podcast';

export const SHOW_ARTWORK_MAP: Record<string, string> = {
  'reports-from-the-node':
    '/src/assets/images/cover_reports_from_node_1795756569363.jpg',
  'james-hood': '/src/assets/images/cover_james_hood_1795756571645.jpg',
  'session-zero': '/src/assets/images/cover_session_zero_1795756571645.jpg',
  'braided-cognition':
    '/src/assets/images/cover_braided_cognition_1795756572267.jpg',
};

export function getShowCoverUrl(show: Pick<ShowRecord, 'slug' | 'image'>): string {
  return SHOW_ARTWORK_MAP[show.slug] || SHOW_ARTWORK_MAP['reports-from-the-node'];
}

export function formatDurationClock(totalSeconds: number): string {
  if (!Number.isFinite(totalSeconds) || totalSeconds <= 0) return '00:00';
  const s = Math.floor(totalSeconds);
  const hours = Math.floor(s / 3600);
  const minutes = Math.floor((s % 3600) / 60);
  const seconds = s % 60;
  const pad = (n: number) => String(n).padStart(2, '0');
  if (hours > 0) {
    return `${pad(hours)}:${pad(minutes)}:${pad(seconds)}`;
  }
  return `${pad(minutes)}:${pad(seconds)}`;
}

export function formatHoursMinutes(totalSeconds: number): string {
  if (!totalSeconds || totalSeconds <= 0) return '0 min';
  const totalMinutes = Math.round(totalSeconds / 60);
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  if (hours === 0) return `${minutes} min`;
  if (minutes === 0) return `${hours} hr`;
  return `${hours} hr ${minutes} min`;
}

export function formatBytes(raw: string | number): string {
  const bytes = typeof raw === 'number' ? raw : Number.parseInt(raw, 10);
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function formatDateShort(iso: string): string {
  const ms = Date.parse(iso);
  if (Number.isNaN(ms)) return 'Undated';
  return new Intl.DateTimeFormat('en-US', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    timeZone: 'UTC',
  }).format(new Date(ms));
}

export function getGoldMasterTemplateBody(): string {
  return `Welcome to The Sovereign Pilot. In this episode, we execute a transformative breakdown of [Core Topic] and dismantle the [Specific] efficiency trap.

## The Feral Telemetry (Timestamps)

* **[00:00]** - Initialization: Establishing the ground truth and scope of the broadcast.
* **[05:30]** - Structural Breakdown: Mapping the underlying mechanics.
* **[12:15]** - Field Verification: Concrete workflows and edge cases.

### Lexicon Markers Triggered

* **Bare Metal Custody:** Retaining full ownership of source files, storage buckets, and RSS distribution without recurring platform tolls.

### Out-of-Band Verification (Resources)

* [Saiph House Operations](https://www.linkedin.com/in/jameshood118)
* [The Sovereign Pilot Substack](https://jameshood118.substack.com)

---
*End of Transmission.*`;
}
