import {useMemo, useState} from 'react';
import {
  Archive,
  Check,
  Code2,
  Copy,
  Download,
  PenLine,
  RefreshCw,
  Wrench,
} from 'lucide-react';
import type {
  EpisodeRecord,
  PatchNoteItem,
  PipelineRunResult,
  ShowRecord,
} from '../types/podcast';
import {formatBytes, formatDateShort} from '../lib/artwork';
import type {BrandThemeId} from '../lib/brandThemes';
import {GitHubSyncCard} from './GitHubSyncCard';
import {PipelineDashboardCard} from './PipelineDashboardCard';

interface PipelineViewProps {
  shows: ShowRecord[];
  episodes: EpisodeRecord[];
  patchNotes: PatchNoteItem[];
  stats: {
    totalShows: number;
    totalEpisodes: number;
    totalActiveEpisodes: number;
    totalArchivedEpisodes: number;
    totalErrors: number;
    totalWarnings: number;
    autoFixableCount: number;
  };
  activeThemeId: BrandThemeId;
  onCatalogMutated: () => Promise<void>;
  onEditEpisode: (episode: EpisodeRecord) => void;
  onAnnounce: (msg: string) => void;
}

export function PipelineView({
  shows,
  episodes,
  patchNotes,
  stats,
  activeThemeId,
  onCatalogMutated,
  onEditEpisode,
  onAnnounce,
}: PipelineViewProps) {
  const [targetShow, setTargetShow] = useState<string>('all');
  const [busyAction, setBusyAction] = useState<
    'normalize' | 'generate' | 'archive-all' | null
  >(null);
  const [lastRun, setLastRun] = useState<PipelineRunResult | null>(null);
  const [auditSeverityFilter, setAuditSeverityFilter] = useState<
    'all' | 'error' | 'warning'
  >('all');
  const [inspectedTarget, setInspectedTarget] = useState<{
    slug: string;
    scope: 'active' | 'archive';
  } | null>(null);
  const [inspectedXml, setInspectedXml] = useState<string>('');
  const [loadingXml, setLoadingXml] = useState(false);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const flatAuditRows = useMemo(() => {
    const rows: {
      episode: EpisodeRecord;
      severity: 'error' | 'warning';
      field: string;
      message: string;
      autoFixable: boolean;
      key: string;
    }[] = [];

    for (const ep of episodes) {
      if (targetShow !== 'all' && ep.showSlug !== targetShow) continue;
      for (const issue of ep.issues) {
        if (
          auditSeverityFilter !== 'all' &&
          issue.severity !== auditSeverityFilter
        ) {
          continue;
        }
        rows.push({
          episode: ep,
          severity: issue.severity,
          field: issue.field,
          message: issue.message,
          autoFixable: issue.autoFixable,
          key: `${ep.id}-${issue.code}`,
        });
      }
    }

    rows.sort((a, b) => {
      if (a.severity !== b.severity) return a.severity === 'error' ? -1 : 1;
      return a.episode.showTitle.localeCompare(b.episode.showTitle);
    });
    return rows;
  }, [episodes, targetShow, auditSeverityFilter]);

  const executePipeline = async (
    mode: 'normalize' | 'generate' | 'archive-all',
  ) => {
    setBusyAction(mode);
    try {
      const res = await fetch(`/api/pipeline/${mode}`, {
        method: 'POST',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({
          showSlug: targetShow === 'all' ? undefined : targetShow,
        }),
      });
      const data = (await res.json()) as PipelineRunResult & {error?: string};
      if (!res.ok) {
        throw new Error(data.error || 'Pipeline action failed');
      }
      setLastRun(data);
      await onCatalogMutated();
      if (inspectedTarget) {
        await handleInspectXml(inspectedTarget.slug, inspectedTarget.scope);
      }
      onAnnounce(data.summary);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Pipeline error';
      onAnnounce(msg);
      setLastRun({
        success: false,
        timestamp: new Date().toISOString(),
        summary: msg,
        logs: [{level: 'error', scope: 'pipeline', message: msg}],
        updatedFiles: [],
        feedsGenerated: [],
      });
    } finally {
      setBusyAction(null);
    }
  };

  const handleInspectXml = async (
    slug: string,
    scope: 'active' | 'archive' = 'active',
  ) => {
    setInspectedTarget({slug, scope});
    setLoadingXml(true);
    const filename = scope === 'archive' ? 'archive-rss.xml' : 'rss.xml';
    try {
      const res = await fetch(
        `/api/feeds/${encodeURIComponent(slug)}/${filename}`,
      );
      if (!res.ok) throw new Error(`Unable to load ${filename}`);
      const xml = await res.text();
      setInspectedXml(xml);
      onAnnounce(`Loaded ${filename} for ${slug}`);
    } catch (err) {
      setInspectedXml(
        `<!-- Error loading RSS feed: ${err instanceof Error ? err.message : 'Unknown error'} -->`,
      );
    } finally {
      setLoadingXml(false);
    }
  };

  const handleCopy = async (key: string, text: string, label: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      onAnnounce(`Copied ${label}`);
      setTimeout(() => setCopiedKey(null), 2000);
    } catch {
      onAnnounce(`Could not copy ${label}`);
    }
  };

  const handleDownloadXml = (
    slug: string,
    scope: 'active' | 'archive',
    xml: string,
  ) => {
    const suffix = scope === 'archive' ? 'archive-rss.xml' : 'rss.xml';
    const blob = new Blob([xml], {type: 'application/rss+xml;charset=utf-8'});
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${slug}-${suffix}`;
    a.click();
    URL.revokeObjectURL(url);
    onAnnounce(`Downloaded ${slug}-${suffix}`);
  };

  return (
    <div className="space-y-10">
      {/* Header & Controls */}
      <header className="flex flex-col lg:flex-row lg:items-end justify-between gap-6">
        <div className="space-y-2 max-w-2xl">
          <p className="text-xs font-medium text-ink-muted">
            RSS 2.0 · Apple Podcasts · Podcasting 2.0 TypeScript Engine
          </p>
          <h1 className="font-serif text-3xl sm:text-4xl font-semibold text-ink">
            Feed Pipeline &amp; Metadata Audit
          </h1>
          <p className="text-base text-ink-muted leading-relaxed">
            Runs the repository normalizer across every show, repairs folder
            paths and blank SEO fields, injects 3-chunk GUIDs, and compiles
            spec-compliant RSS XML feeds.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <div>
            <label htmlFor="pipeline-scope" className="sr-only">
              Target show scope
            </label>
            <select
              id="pipeline-scope"
              value={targetShow}
              onChange={(e) => setTargetShow(e.target.value)}
              className="min-h-[44px] px-3.5 py-2 text-sm brand-input"
            >
              <option value="all">All Shows ({shows.length})</option>
              {shows.map((s) => (
                <option key={s.slug} value={s.slug}>
                  {s.title}
                </option>
              ))}
            </select>
          </div>

          {stats.totalActiveEpisodes > 0 && (
            <button
              type="button"
              disabled={busyAction !== null}
              onClick={() => executePipeline('archive-all')}
              className="min-h-[44px] inline-flex items-center gap-2 px-4 py-2 text-sm font-medium brand-control bg-surface text-ink hover:bg-surface-hover disabled:opacity-50 transition-colors whitespace-nowrap"
            >
              <Archive className="w-4 h-4" aria-hidden="true" />
              {busyAction === 'archive-all'
                ? 'Archiving...'
                : 'Archive Active'}
            </button>
          )}

          <button
            type="button"
            disabled={busyAction !== null}
            onClick={() => executePipeline('normalize')}
            className="min-h-[44px] inline-flex items-center gap-2 px-4 py-2 text-sm font-medium brand-control bg-surface text-ink hover:bg-surface-hover disabled:opacity-50 transition-colors whitespace-nowrap"
          >
            <Wrench className="w-4 h-4" aria-hidden="true" />
            {busyAction === 'normalize'
              ? 'Normalizing...'
              : 'Normalize Metadata'}
          </button>

          <button
            type="button"
            disabled={busyAction !== null}
            onClick={() => executePipeline('generate')}
            className="min-h-[44px] inline-flex items-center gap-2 px-4 py-2 text-sm font-semibold brand-btn-accent disabled:opacity-50 transition-colors whitespace-nowrap"
          >
            <RefreshCw
              className={`w-4 h-4 ${busyAction === 'generate' ? 'animate-spin' : ''}`}
              aria-hidden="true"
            />
            {busyAction === 'generate' ? 'Building Feeds...' : 'Rebuild RSS Feeds'}
          </button>
        </div>
      </header>

      {/* Summary metrics strip (tabular figures, clean hairline grid) */}
      <section
        aria-label="Repository health summary"
        className="grid grid-cols-2 lg:grid-cols-4 brand-card overflow-hidden divide-y sm:divide-y-0 sm:divide-x divide-border-subtle"
      >
        <div className="p-5">
          <p className="text-xs text-ink-muted">Active Feed Episodes</p>
          <p className="mt-1 font-mono text-2xl font-semibold tabular-nums text-ink">
            {stats.totalActiveEpisodes}
          </p>
        </div>
        <div className="p-5">
          <p className="text-xs text-ink-muted">Archived Feed Episodes</p>
          <p className="mt-1 font-mono text-2xl font-semibold tabular-nums text-status-warn">
            {stats.totalArchivedEpisodes}
          </p>
        </div>
        <div className="p-5">
          <p className="text-xs text-ink-muted">Blocking Errors</p>
          <p
            className={`mt-1 font-mono text-2xl font-semibold tabular-nums ${
              stats.totalErrors > 0 ? 'text-status-err' : 'text-status-ok'
            }`}
          >
            {stats.totalErrors}
          </p>
        </div>
        <div className="p-5">
          <p className="text-xs text-ink-muted">Auto-Fixable Gaps</p>
          <p className="mt-1 font-mono text-2xl font-semibold tabular-nums text-ink">
            {stats.autoFixableCount}
          </p>
        </div>
      </section>

      {/* Direct GitHub Repository Sync (jameshood118/feral-podcast) */}
      <GitHubSyncCard onAnnounce={onAnnounce} />

      {/* Listener Growth Dashboard Card (Recharts + /api/catalog) */}
      <PipelineDashboardCard
        shows={shows}
        episodes={episodes}
        targetShow={targetShow}
        activeThemeId={activeThemeId}
      />

      {/* Last execution result */}
      {lastRun && (
        <section
          aria-live="polite"
          aria-label="Latest pipeline execution output"
          className="brand-card p-6 space-y-4"
        >
          <div className="flex flex-wrap items-baseline justify-between gap-2 pb-3 border-b border-border-subtle">
            <h2 className="font-serif text-lg font-semibold text-ink">
              {lastRun.summary}
            </h2>
            <span className="font-mono text-xs tabular-nums text-ink-muted">
              {formatDateShort(lastRun.timestamp)}
            </span>
          </div>

          <ul className="space-y-1.5 font-mono text-xs max-h-56 overflow-y-auto">
            {lastRun.logs.map((entry, idx) => (
              <li
                key={`${entry.scope}-${idx}`}
                className="flex items-start gap-3 py-1"
              >
                <span
                  className={`shrink-0 w-16 font-semibold uppercase ${
                    entry.level === 'error'
                      ? 'text-status-err'
                      : entry.level === 'warning'
                        ? 'text-status-warn'
                        : entry.level === 'success'
                          ? 'text-status-ok'
                          : 'text-ink-muted'
                  }`}
                >
                  {entry.level}
                </span>
                <span className="text-ink-muted shrink-0">[{entry.scope}]</span>
                <span className="text-ink">{entry.message}</span>
              </li>
            ))}
          </ul>
        </section>
      )}

      {/* Show Feed Distribution Table */}
      <section aria-labelledby="feeds-table-heading" className="space-y-4">
        <h2
          id="feeds-table-heading"
          className="font-serif text-2xl font-semibold text-ink"
        >
          Show RSS Endpoints
        </h2>

        <div className="brand-card overflow-x-auto">
          <table className="w-full text-left border-collapse text-sm">
            <thead>
              <tr className="border-b border-border-subtle text-xs text-ink-muted">
                <th className="py-3 px-4 font-semibold">Show</th>
                <th className="py-3 px-4 font-semibold text-right">
                  Active (rss.xml)
                </th>
                <th className="py-3 px-4 font-semibold text-right">
                  Archive (archive-rss.xml)
                </th>
                <th className="py-3 px-4 font-semibold">Audit State</th>
                <th className="py-3 px-4 font-semibold text-right">
                  Inspect &amp; Copy
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border-subtle">
              {shows.map((show) => (
                <tr
                  key={show.slug}
                  className="hover:bg-surface-hover/50 transition-colors"
                >
                  <td className="py-3.5 px-4">
                    <p className="font-semibold text-ink">{show.title}</p>
                    <p className="font-mono text-xs text-ink-muted">
                      inputs/show/{show.slug}/
                    </p>
                    {show.layoutWarning && (
                      <p className="mt-1 text-xs text-status-warn">
                        Note: {show.layoutWarning}
                      </p>
                    )}
                  </td>
                  <td className="py-3.5 px-4 text-right font-mono tabular-nums">
                    <p className="text-ink">{show.activeEpisodeCount} ep</p>
                    <p className="text-xs text-ink-muted">
                      {show.hasRssOutput
                        ? formatBytes(show.rssByteSize)
                        : 'Not built'}
                    </p>
                  </td>
                  <td className="py-3.5 px-4 text-right font-mono tabular-nums">
                    <p className="text-status-warn font-semibold">
                      {show.archivedEpisodeCount} ep
                    </p>
                    <p className="text-xs text-ink-muted">
                      {show.hasArchiveRssOutput
                        ? formatBytes(show.archiveRssByteSize)
                        : 'Not built'}
                    </p>
                  </td>
                  <td className="py-3.5 px-4 text-xs font-mono tabular-nums">
                    {show.errorCount > 0 ? (
                      <span className="text-status-err font-semibold">
                        {show.errorCount} error{show.errorCount > 1 ? 's' : ''}
                        {show.warningCount > 0
                          ? ` · ${show.warningCount} warn`
                          : ''}
                      </span>
                    ) : show.warningCount > 0 ? (
                      <span className="text-status-warn font-semibold">
                        0 errors · {show.warningCount} warning
                        {show.warningCount > 1 ? 's' : ''}
                      </span>
                    ) : (
                      <span className="text-status-ok font-semibold">Clean</span>
                    )}
                  </td>
                  <td className="py-3.5 px-4 text-right">
                    <div className="inline-flex flex-wrap justify-end items-center gap-2">
                      <button
                        type="button"
                        onClick={() => handleInspectXml(show.slug, 'active')}
                        className="min-h-[44px] inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium brand-control bg-surface text-ink hover:bg-surface-hover whitespace-nowrap"
                      >
                        <Code2 className="w-3.5 h-3.5" aria-hidden="true" />
                        Active XML
                      </button>
                      <button
                        type="button"
                        onClick={() => handleInspectXml(show.slug, 'archive')}
                        className="min-h-[44px] inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium brand-control bg-surface text-ink hover:bg-surface-hover whitespace-nowrap"
                      >
                        <Archive className="w-3.5 h-3.5" aria-hidden="true" />
                        Archive XML
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          handleCopy(
                            `archive-feed-${show.slug}`,
                            `${window.location.origin}${show.archiveRssUrl}`,
                            `${show.title} archive RSS feed URL`,
                          )
                        }
                        className="min-h-[44px] inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium brand-control bg-surface text-ink hover:bg-surface-hover whitespace-nowrap"
                      >
                        {copiedKey === `archive-feed-${show.slug}` ? (
                          <Check className="w-3.5 h-3.5" aria-hidden="true" />
                        ) : (
                          <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                        )}
                        {copiedKey === `archive-feed-${show.slug}`
                          ? 'Copied'
                          : 'Copy Archive URL'}
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {/* Live XML Inspector */}
        {inspectedTarget && (
          <div className="brand-card overflow-hidden">
            <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 border-b border-border-subtle">
              <div className="text-xs font-mono text-ink">
                outputs/show/{inspectedTarget.slug}/
                {inspectedTarget.scope === 'archive'
                  ? 'archive-rss.xml'
                  : 'rss.xml'}
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() =>
                    handleCopy('xml-body', inspectedXml, 'RSS XML source')
                  }
                  className="min-h-[44px] inline-flex items-center gap-1.5 px-3 py-1 text-xs font-medium brand-control bg-surface text-ink hover:bg-surface-hover whitespace-nowrap"
                >
                  {copiedKey === 'xml-body' ? (
                    <Check className="w-3.5 h-3.5" aria-hidden="true" />
                  ) : (
                    <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                  )}
                  {copiedKey === 'xml-body' ? 'Copied XML' : 'Copy XML'}
                </button>
                <button
                  type="button"
                  onClick={() =>
                    handleDownloadXml(
                      inspectedTarget.slug,
                      inspectedTarget.scope,
                      inspectedXml,
                    )
                  }
                  className="min-h-[44px] inline-flex items-center gap-1.5 px-3 py-1 text-xs font-semibold brand-btn-primary whitespace-nowrap"
                >
                  <Download className="w-3.5 h-3.5" aria-hidden="true" />
                  Download{' '}
                  {inspectedTarget.scope === 'archive'
                    ? 'archive-rss.xml'
                    : 'rss.xml'}
                </button>
              </div>
            </div>
            <pre className="p-4 text-xs font-mono leading-relaxed overflow-x-auto max-h-96 text-ink-body bg-surface-alt">
              {loadingXml ? 'Compiling RSS 2.0 XML...' : inspectedXml}
            </pre>
          </div>
        )}
      </section>

      {/* Deterministic Metadata Audit Ledger */}
      <section aria-labelledby="audit-ledger-heading" className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <h2
            id="audit-ledger-heading"
            className="font-serif text-2xl font-semibold text-ink"
          >
            Metadata Audit Ledger
          </h2>

          <div
            role="group"
            aria-label="Filter audit issues by severity"
            className="inline-flex items-center gap-1 p-1 bg-surface-muted brand-control"
          >
            {(['all', 'error', 'warning'] as const).map((sev) => (
              <button
                key={sev}
                type="button"
                onClick={() => setAuditSeverityFilter(sev)}
                className={`min-h-[40px] px-3 py-1 text-xs font-medium capitalize transition-colors whitespace-nowrap ${
                  auditSeverityFilter === sev
                    ? 'brand-tab-active font-semibold'
                    : 'rounded-[var(--t-radius-control)] text-ink-muted hover:text-ink'
                }`}
              >
                {sev === 'all' ? 'All Findings' : `${sev}s`}
              </button>
            ))}
          </div>
        </div>

        <div className="brand-card overflow-x-auto">
          {flatAuditRows.length === 0 ? (
            <div className="p-8 text-center space-y-1">
              <p className="font-serif text-lg text-ink">
                Zero issues in this filter
              </p>
              <p className="text-sm text-ink-muted">
                Every scanned episode passed frontmatter, GUID, and folder structure checks.
              </p>
            </div>
          ) : (
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="border-b border-border-subtle text-xs text-ink-muted">
                  <th className="py-3 px-4 font-semibold">Severity</th>
                  <th className="py-3 px-4 font-semibold">Episode</th>
                  <th className="py-3 px-4 font-semibold">Field</th>
                  <th className="py-3 px-4 font-semibold">Finding</th>
                  <th className="py-3 px-4 font-semibold text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border-subtle">
                {flatAuditRows.slice(0, 60).map((row) => (
                  <tr key={row.key} className="hover:bg-surface-hover/50">
                    <td className="py-3 px-4 font-mono text-xs font-semibold uppercase whitespace-nowrap">
                      <span
                        className={
                          row.severity === 'error'
                            ? 'text-status-err'
                            : 'text-status-warn'
                        }
                      >
                        {row.severity}
                      </span>
                    </td>
                    <td className="py-3 px-4">
                      <p className="font-medium text-ink leading-snug">
                        {row.episode.title}
                      </p>
                      <p className="text-xs font-mono text-ink-muted">
                        {row.episode.showSlug} · S
                        {String(row.episode.season).padStart(2, '0')}E
                        {String(row.episode.episodeNumber).padStart(2, '0')}
                      </p>
                    </td>
                    <td className="py-3 px-4 font-mono text-xs text-ink-muted whitespace-nowrap">
                      {row.field}
                    </td>
                    <td className="py-3 px-4 text-xs text-ink-body">
                      <span>{row.message}</span>
                      {row.autoFixable && (
                        <span className="ml-2 font-mono font-semibold text-status-ok">
                          (Auto-fixable)
                        </span>
                      )}
                    </td>
                    <td className="py-3 px-4 text-right">
                      <button
                        type="button"
                        onClick={() => onEditEpisode(row.episode)}
                        className="min-h-[40px] inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium brand-control bg-surface text-ink hover:bg-surface-hover whitespace-nowrap"
                      >
                        <PenLine className="w-3.5 h-3.5" aria-hidden="true" />
                        Edit
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
        {flatAuditRows.length > 60 && (
          <p className="text-xs font-mono text-ink-muted">
            Showing first 60 of {flatAuditRows.length} findings. Run Normalize Metadata to clear all auto-fixable items in one pass.
          </p>
        )}
      </section>

      {/* Historical Patch Notes from patch_notes.xml */}
      {patchNotes.length > 0 && (
        <section aria-labelledby="changelog-heading" className="space-y-4">
          <h2
            id="changelog-heading"
            className="font-serif text-2xl font-semibold text-ink"
          >
            Repository Changelog
          </h2>
          <div className="brand-card overflow-hidden divide-y divide-border-subtle">
            {patchNotes.map((note) => (
              <article
                key={note.version}
                className="p-5 grid grid-cols-1 md:grid-cols-12 gap-4"
              >
                <div className="md:col-span-3 space-y-1">
                  <p className="font-mono text-sm font-semibold tabular-nums text-ink">
                    Release {note.version}
                  </p>
                  <p className="font-mono text-xs tabular-nums text-ink-muted">
                    {note.date} · {note.location}
                  </p>
                </div>
                <div className="md:col-span-9 space-y-2 text-sm text-ink-body">
                  {note.added.length > 0 && (
                    <ul className="space-y-1 list-disc pl-5">
                      {note.added.map((line, i) => (
                        <li key={`add-${i}`}>{line}</li>
                      ))}
                    </ul>
                  )}
                  {note.updated.length > 0 && (
                    <ul className="space-y-1 list-disc pl-5 text-ink-muted">
                      {note.updated.map((line, i) => (
                        <li key={`upd-${i}`}>Updated: {line}</li>
                      ))}
                    </ul>
                  )}
                </div>
              </article>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
