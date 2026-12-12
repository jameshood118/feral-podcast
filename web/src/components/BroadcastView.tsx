import {useEffect, useMemo, useState} from 'react';
import {
  Archive,
  ArchiveRestore,
  Check,
  Copy,
  Download,
  ExternalLink,
  PenLine,
  Play,
  Rss,
  Search,
} from 'lucide-react';
import type {EpisodeRecord, ShowRecord} from '../types/podcast';
import {
  formatBytes,
  formatDateShort,
  formatHoursMinutes,
} from '../lib/artwork';
import {ShowCover} from './ShowCover';

interface BroadcastViewProps {
  shows: ShowRecord[];
  episodes: EpisodeRecord[];
  selectedShowSlug: string;
  selectedEpisodeId: string | null;
  activePlayingId: string | null;
  showArchived: boolean;
  archivingEpisodeId: string | null;
  onSelectShow: (slug: string) => void;
  onSelectEpisode: (episodeId: string) => void;
  onToggleShowArchived: () => void;
  onToggleEpisodeArchive: (episode: EpisodeRecord, archive: boolean) => Promise<void>;
  onPlayEpisode: (episode: EpisodeRecord, startSeconds?: number) => void;
  onEditEpisode: (episode: EpisodeRecord) => void;
  onJumpToLexicon: (term: string) => void;
  onOpenStudioNewEpisode: (showSlug: string) => void;
  onAnnounce: (msg: string) => void;
}

export function BroadcastView({
  shows,
  episodes,
  selectedShowSlug,
  selectedEpisodeId,
  activePlayingId,
  showArchived,
  archivingEpisodeId,
  onSelectShow,
  onSelectEpisode,
  onToggleShowArchived,
  onToggleEpisodeArchive,
  onPlayEpisode,
  onEditEpisode,
  onJumpToLexicon,
  onOpenStudioNewEpisode,
  onAnnounce,
}: BroadcastViewProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedSeason, setSelectedSeason] = useState<string>('all');
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const activeShow = useMemo(
    () => shows.find((s) => s.slug === selectedShowSlug) ?? shows[0] ?? null,
    [shows, selectedShowSlug],
  );

  // Reset season filter when switching shows
  useEffect(() => {
    setSelectedSeason('all');
  }, [selectedShowSlug]);

  const scopeEpisodes = useMemo(
    () =>
      selectedShowSlug === 'all'
        ? episodes
        : episodes.filter((e) => e.showSlug === selectedShowSlug),
    [episodes, selectedShowSlug],
  );

  const scopeActiveCount = useMemo(
    () => scopeEpisodes.filter((e) => !e.archived).length,
    [scopeEpisodes],
  );

  const scopeArchivedCount = useMemo(
    () => scopeEpisodes.filter((e) => e.archived).length,
    [scopeEpisodes],
  );

  const showEpisodes = useMemo(() => {
    return scopeEpisodes.filter((ep) => {
      if (!showArchived && ep.archived) {
        return false;
      }
      if (selectedSeason !== 'all' && String(ep.season) !== selectedSeason) {
        return false;
      }
      if (!searchQuery.trim()) return true;
      const q = searchQuery.toLowerCase();
      return (
        ep.title.toLowerCase().includes(q) ||
        ep.summary.toLowerCase().includes(q) ||
        ep.introText.toLowerCase().includes(q) ||
        ep.lexicon.some((l) => l.term.toLowerCase().includes(q)) ||
        ep.keywords.some((k) => k.toLowerCase().includes(q))
      );
    });
  }, [scopeEpisodes, showArchived, selectedSeason, searchQuery]);

  const activeEpisode = useMemo(() => {
    if (selectedEpisodeId) {
      const exact = showEpisodes.find((e) => e.id === selectedEpisodeId);
      if (exact) return exact;
      const globalExact = episodes.find((e) => e.id === selectedEpisodeId);
      if (
        globalExact &&
        (showArchived || !globalExact.archived) &&
        (selectedShowSlug === 'all' || globalExact.showSlug === selectedShowSlug)
      ) {
        return globalExact;
      }
    }
    return showEpisodes[0] ?? null;
  }, [selectedEpisodeId, showEpisodes, episodes, selectedShowSlug, showArchived]);

  const availableSeasons = useMemo(() => {
    const set = new Set<number>();
    const pool =
      selectedShowSlug === 'all'
        ? episodes
        : episodes.filter((e) => e.showSlug === selectedShowSlug);
    for (const ep of pool) {
      if (ep.season > 0) set.add(ep.season);
    }
    return Array.from(set).sort((a, b) => b - a);
  }, [episodes, selectedShowSlug]);

  const handleCopyText = async (key: string, value: string, label: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedKey(key);
      onAnnounce(`Copied ${label} to clipboard`);
      setTimeout(() => setCopiedKey(null), 2000);
    } catch {
      onAnnounce(`Could not copy ${label}`);
    }
  };

  const handleDownloadMarkdown = async (ep: EpisodeRecord) => {
    try {
      const res = await fetch(
        `/api/shows/${encodeURIComponent(ep.showSlug)}/episodes/${encodeURIComponent(ep.id)}/raw`,
      );
      if (!res.ok) throw new Error('Download failed');
      const data = (await res.json()) as {filename: string; content: string};
      const blob = new Blob([data.content], {type: 'text/markdown;charset=utf-8'});
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = data.filename;
      a.click();
      URL.revokeObjectURL(url);
      onAnnounce(`Downloaded ${data.filename}`);
    } catch {
      onAnnounce('Could not download episode Markdown file');
    }
  };

  const latestEpisodeForHero =
    showEpisodes[0] ??
    scopeEpisodes.find((e) => !e.archived) ??
    scopeEpisodes[0] ??
    null;

  const totalHoursText = formatHoursMinutes(
    selectedShowSlug === 'all'
      ? shows.reduce((a, s) => a + s.totalDurationSeconds, 0)
      : activeShow?.totalDurationSeconds ?? 0,
  );

  const heroShow = activeShow ?? shows[0];

  return (
    <div className="space-y-10">
      {/* Section 1: Show Network Selector & Lead Broadcast Hero */}
      <section aria-labelledby="broadcast-hero-heading" className="space-y-6">
        {/* Clean interactive show switcher */}
        <div
          role="tablist"
          aria-label="Podcast shows"
          className="flex flex-wrap items-center gap-1.5 border-b border-border-subtle pb-3"
        >
          <button
            type="button"
            role="tab"
            aria-selected={selectedShowSlug === 'all'}
            onClick={() => onSelectShow('all')}
            className={`min-h-[44px] px-3.5 py-2 text-sm font-medium transition-colors whitespace-nowrap shrink-0 ${
              selectedShowSlug === 'all'
                ? 'brand-tab-active font-semibold'
                : 'rounded-[var(--t-radius-control)] text-ink-muted hover:text-ink hover:bg-surface-hover'
            }`}
          >
            All Shows
            <span className="ml-1.5 font-mono text-xs tabular-nums opacity-80">
              {episodes.filter((e) => !e.archived).length}
              {episodes.some((e) => e.archived)
                ? ` / ${episodes.filter((e) => e.archived).length} arch`
                : ''}
            </span>
          </button>

          {shows.map((show) => (
            <button
              key={show.slug}
              type="button"
              role="tab"
              aria-selected={selectedShowSlug === show.slug}
              onClick={() => onSelectShow(show.slug)}
              className={`min-h-[44px] px-3.5 py-2 text-sm font-medium transition-colors whitespace-nowrap shrink-0 ${
                selectedShowSlug === show.slug
                  ? 'brand-tab-active font-semibold'
                  : 'rounded-[var(--t-radius-control)] text-ink-muted hover:text-ink hover:bg-surface-hover'
              }`}
            >
              {show.title}
              <span className="ml-1.5 font-mono text-xs tabular-nums opacity-80">
                {show.activeEpisodeCount}
                {show.archivedEpisodeCount > 0
                  ? ` / ${show.archivedEpisodeCount} arch`
                  : ''}
              </span>
            </button>
          ))}
        </div>

        {/* Asymmetric Editorial Hero */}
        {heroShow && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-stretch">
            <div className="lg:col-span-4">
              <div className="aspect-square lg:h-full max-w-sm lg:max-w-none overflow-hidden brand-card">
                <ShowCover
                  slug={
                    selectedShowSlug === 'all'
                      ? shows[0]?.slug ?? 'reports-from-the-node'
                      : heroShow.slug
                  }
                  title={
                    selectedShowSlug === 'all'
                      ? 'Feral Podcast Network'
                      : heroShow.title
                  }
                  className="w-full h-full"
                />
              </div>
            </div>

            <div className="lg:col-span-8 flex flex-col justify-between brand-card p-6 sm:p-8">
              <div className="space-y-4">
                <p className="text-xs font-medium tracking-wide text-ink-muted">
                  {selectedShowSlug === 'all'
                    ? `Independent Broadcast Network · ${shows.length} Shows · ${episodes.length} Episodes`
                    : `${heroShow.category}${heroShow.subcategory ? ` / ${heroShow.subcategory}` : ''} · Hosted by ${heroShow.author}`}
                </p>

                <h1
                  id="broadcast-hero-heading"
                  className="font-serif text-3xl sm:text-4xl lg:text-5xl font-semibold tracking-tight text-ink leading-[1.12]"
                >
                  {selectedShowSlug === 'all'
                    ? 'Feral Podcast Broadcast Archive'
                    : heroShow.title}
                </h1>

                <p className="text-base text-ink-muted leading-relaxed max-w-2xl">
                  {selectedShowSlug === 'all'
                    ? 'Self-hosted Markdown-to-RSS audio network backed by Cloudflare R2 enclosures and Podcasting 2.0 feeds. Stream any transmission, jump directly to timestamped chapters, or inspect the underlying repository.'
                    : heroShow.description}
                </p>
              </div>

              <div className="pt-6 mt-6 border-t border-border-subtle flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
                <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-ink-muted font-mono tabular-nums">
                  <span>{scopeActiveCount} active</span>
                  <span aria-hidden="true">·</span>
                  <span>{scopeArchivedCount} archived</span>
                  <span aria-hidden="true">·</span>
                  <span>{totalHoursText} runtime</span>
                </div>

                <div className="flex flex-wrap items-center gap-3">
                  {scopeActiveCount > 0 && latestEpisodeForHero && !latestEpisodeForHero.archived ? (
                    <button
                      type="button"
                      onClick={() => {
                        onSelectEpisode(latestEpisodeForHero.id);
                        onPlayEpisode(latestEpisodeForHero);
                      }}
                      className="min-h-[44px] inline-flex items-center gap-2 px-4 py-2 text-sm font-semibold brand-btn-accent transition-colors whitespace-nowrap shrink-0"
                    >
                      <Play className="w-4 h-4" aria-hidden="true" />
                      Play Latest
                    </button>
                  ) : scopeArchivedCount > 0 && !showArchived ? (
                    <button
                      type="button"
                      onClick={onToggleShowArchived}
                      className="min-h-[44px] inline-flex items-center gap-2 px-4 py-2 text-sm font-semibold brand-btn-accent transition-colors whitespace-nowrap shrink-0"
                    >
                      <Archive className="w-4 h-4" aria-hidden="true" />
                      Show Archived ({scopeArchivedCount})
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => onOpenStudioNewEpisode(heroShow.slug)}
                      className="min-h-[44px] inline-flex items-center gap-2 px-4 py-2 text-sm font-semibold brand-btn-accent transition-colors whitespace-nowrap shrink-0"
                    >
                      Compose Active Episode
                    </button>
                  )}

                  {selectedShowSlug !== 'all' && (
                    <>
                      <button
                        type="button"
                        onClick={() =>
                          handleCopyText(
                            `rss-${heroShow.slug}`,
                            `${window.location.origin}${heroShow.rssUrl}`,
                            `${heroShow.title} active RSS URL`,
                          )
                        }
                        className="min-h-[44px] inline-flex items-center gap-2 px-3.5 py-2 text-sm font-medium brand-control bg-surface text-ink hover:bg-surface-hover transition-colors whitespace-nowrap shrink-0"
                      >
                        {copiedKey === `rss-${heroShow.slug}` ? (
                          <Check className="w-4 h-4" aria-hidden="true" />
                        ) : (
                          <Rss className="w-4 h-4" aria-hidden="true" />
                        )}
                        {copiedKey === `rss-${heroShow.slug}`
                          ? 'Active RSS Copied'
                          : 'Copy Active RSS'}
                      </button>

                      {heroShow.archivedEpisodeCount > 0 && (
                        <button
                          type="button"
                          onClick={() =>
                            handleCopyText(
                              `archive-rss-${heroShow.slug}`,
                              `${window.location.origin}${heroShow.archiveRssUrl}`,
                              `${heroShow.title} archive RSS URL`,
                            )
                          }
                          className="min-h-[44px] inline-flex items-center gap-2 px-3.5 py-2 text-sm font-medium brand-control bg-surface text-ink hover:bg-surface-hover transition-colors whitespace-nowrap shrink-0"
                        >
                          {copiedKey === `archive-rss-${heroShow.slug}` ? (
                            <Check className="w-4 h-4" aria-hidden="true" />
                          ) : (
                            <Archive className="w-4 h-4" aria-hidden="true" />
                          )}
                          {copiedKey === `archive-rss-${heroShow.slug}`
                            ? 'Archive RSS Copied'
                            : 'Copy Archive RSS'}
                        </button>
                      )}
                    </>
                  )}
                </div>
              </div>
            </div>
          </div>
        )}
      </section>

      {/* Section 2: Episode Catalog + Editorial Reading Pane */}
      <section
        aria-label="Episode index and show notes"
        className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start"
      >
        {/* Left column: Search, season filter, episode ledger */}
        <div className="lg:col-span-5 space-y-4">
          <div className="flex flex-col sm:flex-row gap-3">
            <div className="relative flex-1">
              <Search
                className="w-4 h-4 text-ink-muted absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
                aria-hidden="true"
              />
              <label htmlFor="episode-search" className="sr-only">
                Search episodes by title, topic, or lexicon term
              </label>
              <input
                id="episode-search"
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Filter episodes or lexicon terms..."
                className="w-full min-h-[44px] pl-10 pr-3.5 py-2 text-sm brand-input placeholder:text-ink-muted/75"
              />
            </div>

            {availableSeasons.length > 1 && (
              <div className="shrink-0">
                <label htmlFor="season-select" className="sr-only">
                  Filter by season
                </label>
                <select
                  id="season-select"
                  value={selectedSeason}
                  onChange={(e) => setSelectedSeason(e.target.value)}
                  className="min-h-[44px] px-3.5 py-2 text-sm brand-input"
                >
                  <option value="all">All Seasons</option>
                  {availableSeasons.map((s) => (
                    <option key={s} value={String(s)}>
                      Season {s}
                    </option>
                  ))}
                </select>
              </div>
            )}
          </div>

          {/* Archive visibility toggle right above episode list */}
          <div className="flex items-center justify-between gap-3 px-1">
            <span className="text-xs font-mono tabular-nums text-ink-muted">
              {showArchived
                ? `Showing ${showEpisodes.length} episodes (active + archived)`
                : `Showing ${showEpisodes.length} active · ${scopeArchivedCount} in archive`}
            </span>

            <button
              type="button"
              aria-pressed={showArchived}
              onClick={onToggleShowArchived}
              className={`min-h-[44px] inline-flex items-center gap-2 px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                showArchived
                  ? 'brand-tab-active font-semibold'
                  : 'brand-control bg-surface text-ink hover:bg-surface-hover'
              }`}
            >
              <Archive className="w-3.5 h-3.5" aria-hidden="true" />
              {showArchived
                ? `Hide archived (${scopeArchivedCount})`
                : `Show archived episodes (${scopeArchivedCount})`}
            </button>
          </div>

          <div className="brand-card overflow-hidden divide-y divide-border-subtle max-h-[760px] overflow-y-auto">
            {showEpisodes.length === 0 ? (
              <div className="p-8 text-center space-y-4">
                <p className="font-serif text-lg text-ink">
                  {!showArchived && scopeArchivedCount > 0
                    ? `Active channel is clear (${scopeArchivedCount} archived)`
                    : 'No episodes found'}
                </p>
                <p className="text-sm text-ink-muted">
                  {searchQuery
                    ? 'Try clearing your search query or switching seasons.'
                    : !showArchived && scopeArchivedCount > 0
                      ? 'Archived episodes have been moved out of the active rss.xml channel into a separate archive-rss.xml feed. Toggle archived episodes to inspect, play, or restore them.'
                      : 'This show directory does not contain any episode Markdown files yet.'}
                </p>
                <div className="flex flex-wrap items-center justify-center gap-3 pt-1">
                  {!showArchived && scopeArchivedCount > 0 && (
                    <button
                      type="button"
                      onClick={onToggleShowArchived}
                      className="min-h-[44px] inline-flex items-center gap-2 px-4 py-2 text-sm font-semibold brand-btn-accent whitespace-nowrap"
                    >
                      <Archive className="w-4 h-4" aria-hidden="true" />
                      Show Archived Episodes ({scopeArchivedCount})
                    </button>
                  )}
                  {!searchQuery && (
                    <button
                      type="button"
                      onClick={() =>
                        onOpenStudioNewEpisode(
                          selectedShowSlug === 'all'
                            ? shows[0]?.slug ?? 'reports-from-the-node'
                            : selectedShowSlug,
                        )
                      }
                      className="min-h-[44px] inline-flex items-center px-4 py-2 text-sm font-medium brand-control bg-surface text-ink hover:bg-surface-hover whitespace-nowrap"
                    >
                      Compose Active Episode
                    </button>
                  )}
                </div>
              </div>
            ) : (
              showEpisodes.map((ep) => {
                const isSelected = activeEpisode?.id === ep.id;
                const isPlaying = activePlayingId === ep.id;
                const errorCount = ep.issues.filter(
                  (i) => i.severity === 'error',
                ).length;

                return (
                  <div
                    key={ep.id}
                    className={`transition-colors ${
                      isSelected
                        ? 'bg-surface-muted'
                        : 'hover:bg-surface-hover/60'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => onSelectEpisode(ep.id)}
                      aria-current={isSelected ? 'true' : undefined}
                      className="w-full text-left p-4 flex items-start justify-between gap-3"
                    >
                      <div className="min-w-0 space-y-1.5">
                        <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-ink-muted font-mono tabular-nums">
                          <span>
                            S{String(ep.season).padStart(2, '0')}E
                            {String(ep.episodeNumber).padStart(2, '0')}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span>{formatDateShort(ep.date)}</span>
                          <span aria-hidden="true">·</span>
                          <span>{ep.duration || '00:00:00'}</span>
                          {ep.archived && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span className="font-sans font-semibold text-status-warn">
                                Archived
                              </span>
                            </>
                          )}
                          {selectedShowSlug === 'all' && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span className="font-sans">{ep.showTitle}</span>
                            </>
                          )}
                        </div>

                        <p className="text-sm font-semibold text-ink leading-snug">
                          {ep.title}
                        </p>

                        <div className="flex flex-wrap items-center gap-x-3 text-xs text-ink-muted">
                          {isPlaying && (
                            <span className="font-semibold text-accent-text">
                              Loaded in player
                            </span>
                          )}
                          {ep.timestamps.length > 0 && (
                            <span className="tabular-nums">
                              {ep.timestamps.length} chapters
                            </span>
                          )}
                          {ep.lexicon.length > 0 && (
                            <span className="tabular-nums">
                              {ep.lexicon.length} lexicon terms
                            </span>
                          )}
                          {errorCount > 0 && (
                            <span className="text-status-err font-semibold">
                              {errorCount} audit error{errorCount > 1 ? 's' : ''}
                            </span>
                          )}
                        </div>
                      </div>
                    </button>
                  </div>
                );
              })
            )}
          </div>
        </div>

        {/* Right column: Full Editorial Episode Monograph */}
        <article
          aria-label="Selected episode details"
          className="lg:col-span-7 brand-card p-6 sm:p-8 lg:p-10"
        >
          {!activeEpisode ? (
            <div className="py-16 text-center space-y-2">
              <p className="font-serif text-xl text-ink">
                Select an episode to inspect show notes
              </p>
              <p className="text-sm text-ink-muted">
                Every broadcast includes playable audio, timestamped chapters, and lexicon definitions parsed from Markdown.
              </p>
            </div>
          ) : (
            <div className="space-y-8">
              {/* Header block */}
              <header className="space-y-4 pb-6 border-b border-border-subtle">
                <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-ink-muted">
                  <span className="font-semibold text-ink">
                    {activeEpisode.showTitle}
                  </span>
                  <span aria-hidden="true">/</span>
                  <span className="font-mono tabular-nums">
                    Season {activeEpisode.season} · Episode{' '}
                    {activeEpisode.episodeNumber}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono tabular-nums">
                    {formatDateShort(activeEpisode.date)}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono tabular-nums">
                    {activeEpisode.duration}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span
                    className={`font-semibold ${
                      activeEpisode.archived
                        ? 'text-status-warn'
                        : 'text-status-ok'
                    }`}
                  >
                    {activeEpisode.archived
                      ? 'Archived (archive-rss.xml)'
                      : 'Active (rss.xml)'}
                  </span>
                </div>

                <h2 className="font-serif text-2xl sm:text-3xl font-semibold text-ink leading-tight">
                  {activeEpisode.title}
                </h2>

                {activeEpisode.subtitle && (
                  <p className="text-sm text-ink-muted">
                    {activeEpisode.subtitle}
                  </p>
                )}

                <div className="flex flex-wrap items-center gap-3 pt-2">
                  <button
                    type="button"
                    onClick={() => onPlayEpisode(activeEpisode)}
                    className="min-h-[44px] inline-flex items-center gap-2 px-4 py-2 text-sm font-semibold brand-btn-accent transition-colors whitespace-nowrap"
                  >
                    <Play className="w-4 h-4" aria-hidden="true" />
                    {activePlayingId === activeEpisode.id
                      ? 'Restart Audio'
                      : 'Play Episode'}
                  </button>

                  <button
                    type="button"
                    disabled={archivingEpisodeId === activeEpisode.id}
                    onClick={() =>
                      onToggleEpisodeArchive(
                        activeEpisode,
                        !activeEpisode.archived,
                      )
                    }
                    className="min-h-[44px] inline-flex items-center gap-2 px-3.5 py-2 text-sm font-medium brand-control bg-surface text-ink hover:bg-surface-hover disabled:opacity-50 transition-colors whitespace-nowrap"
                  >
                    {activeEpisode.archived ? (
                      <>
                        <ArchiveRestore className="w-4 h-4" aria-hidden="true" />
                        {archivingEpisodeId === activeEpisode.id
                          ? 'Restoring...'
                          : 'Restore to Active'}
                      </>
                    ) : (
                      <>
                        <Archive className="w-4 h-4" aria-hidden="true" />
                        {archivingEpisodeId === activeEpisode.id
                          ? 'Archiving...'
                          : 'Move to Archive'}
                      </>
                    )}
                  </button>

                  <button
                    type="button"
                    onClick={() => onEditEpisode(activeEpisode)}
                    className="min-h-[44px] inline-flex items-center gap-2 px-3.5 py-2 text-sm font-medium brand-control bg-surface text-ink hover:bg-surface-hover transition-colors whitespace-nowrap"
                  >
                    <PenLine className="w-4 h-4" aria-hidden="true" />
                    Edit in Studio
                  </button>

                  <button
                    type="button"
                    onClick={() => handleDownloadMarkdown(activeEpisode)}
                    className="min-h-[44px] inline-flex items-center gap-2 px-3.5 py-2 text-sm font-medium brand-control bg-surface text-ink hover:bg-surface-hover transition-colors whitespace-nowrap"
                  >
                    <Download className="w-4 h-4" aria-hidden="true" />
                    Download .md
                  </button>
                </div>
              </header>

              {/* Editorial Summary / Intro */}
              {(activeEpisode.summary || activeEpisode.introText) && (
                <section aria-labelledby="ep-overview-heading" className="space-y-2.5">
                  <h3
                    id="ep-overview-heading"
                    className="font-serif text-lg font-semibold text-ink"
                  >
                    Transmission Notes
                  </h3>
                  <p className="text-[15px] leading-[1.75] text-ink-body max-w-prose">
                    {activeEpisode.introText || activeEpisode.summary}
                  </p>
                </section>
              )}

              {/* Interactive Timestamp Chapters */}
              {activeEpisode.timestamps.length > 0 && (
                <section aria-labelledby="ep-chapters-heading" className="space-y-3">
                  <div className="flex items-baseline justify-between gap-2">
                    <h3
                      id="ep-chapters-heading"
                      className="font-serif text-lg font-semibold text-ink"
                    >
                      Chapter Timestamps
                    </h3>
                    <span className="text-xs text-ink-muted">
                      Select any timestamp to jump audio
                    </span>
                  </div>

                  <ol className="divide-y divide-border-subtle border-y border-border-subtle">
                    {activeEpisode.timestamps.map((ts, idx) => (
                      <li key={`${ts.label}-${idx}`}>
                        <button
                          type="button"
                          onClick={() => onPlayEpisode(activeEpisode, ts.seconds)}
                          className="w-full text-left py-3 px-2 -mx-2 rounded-[var(--t-radius-control)] flex items-baseline gap-4 hover:bg-surface-hover/70 transition-colors group"
                        >
                          <span className="font-mono text-xs tabular-nums font-semibold text-accent-text shrink-0 min-w-[6.5rem] group-hover:underline">
                            {ts.label}
                          </span>
                          <span className="text-sm text-ink-body leading-relaxed">
                            {ts.description}
                          </span>
                        </button>
                      </li>
                    ))}
                  </ol>
                </section>
              )}

              {/* Lexicon Markers Triggered */}
              {activeEpisode.lexicon.length > 0 && (
                <section aria-labelledby="ep-lexicon-heading" className="space-y-3">
                  <h3
                    id="ep-lexicon-heading"
                    className="font-serif text-lg font-semibold text-ink"
                  >
                    Lexicon Markers
                  </h3>
                  <dl className="space-y-4">
                    {activeEpisode.lexicon.map((item, idx) => (
                      <div
                        key={`${item.term}-${idx}`}
                        className="pb-4 border-b border-border-subtle last:border-b-0 last:pb-0"
                      >
                        <dt>
                          <button
                            type="button"
                            onClick={() => onJumpToLexicon(item.term)}
                            className="text-sm font-semibold text-ink hover:text-accent-text underline-offset-4 hover:underline text-left"
                          >
                            {item.term}
                          </button>
                        </dt>
                        <dd className="mt-1 text-sm text-ink-muted leading-relaxed max-w-prose">
                          {item.definition}
                        </dd>
                      </div>
                    ))}
                  </dl>
                </section>
              )}

              {/* Out-of-Band Verification (Resources) */}
              {activeEpisode.resources.length > 0 && (
                <section aria-labelledby="ep-resources-heading" className="space-y-2.5">
                  <h3
                    id="ep-resources-heading"
                    className="font-serif text-lg font-semibold text-ink"
                  >
                    Referenced Resources
                  </h3>
                  <ul className="space-y-2">
                    {activeEpisode.resources.map((res, idx) => (
                      <li key={`${res.url}-${idx}`}>
                        <a
                          href={res.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1.5 text-sm font-semibold text-accent-text hover:underline underline-offset-4"
                        >
                          {res.label}
                          <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
                        </a>
                      </li>
                    ))}
                  </ul>
                </section>
              )}

              {/* Accession & Technical Enclosure Metadata */}
              <section
                aria-labelledby="ep-meta-heading"
                className="pt-6 border-t border-border-subtle space-y-3"
              >
                <h3
                  id="ep-meta-heading"
                  className="text-xs font-semibold tracking-wider uppercase text-ink-muted"
                >
                  Enclosure &amp; Repository Record
                </h3>

                <dl className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-3 text-xs">
                  <div>
                    <dt className="text-ink-muted">GUID</dt>
                    <dd className="mt-0.5 flex items-center gap-2 font-mono tabular-nums text-ink">
                      <span className="truncate">
                        {activeEpisode.guid || 'Missing'}
                      </span>
                      {activeEpisode.guid && (
                        <button
                          type="button"
                          onClick={() =>
                            handleCopyText('guid', activeEpisode.guid, 'GUID')
                          }
                          aria-label="Copy episode GUID"
                          className="p-1 text-ink-muted hover:text-ink"
                        >
                          {copiedKey === 'guid' ? (
                            <Check className="w-3.5 h-3.5" aria-hidden="true" />
                          ) : (
                            <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                          )}
                        </button>
                      )}
                    </dd>
                  </div>

                  <div>
                    <dt className="text-ink-muted">Enclosure Size</dt>
                    <dd className="mt-0.5 font-mono tabular-nums text-ink">
                      {formatBytes(activeEpisode.fileSize)} (
                      {activeEpisode.fileSize} bytes)
                    </dd>
                  </div>

                  <div className="sm:col-span-2">
                    <dt className="text-ink-muted">Source Markdown Path</dt>
                    <dd className="mt-0.5 font-mono text-ink break-all">
                      inputs/show/{activeEpisode.showSlug}/
                      {activeEpisode.relativePath}
                    </dd>
                  </div>

                  {activeEpisode.transcriptUrl && (
                    <div className="sm:col-span-2">
                      <dt className="text-ink-muted">WebVTT Transcript</dt>
                      <dd className="mt-0.5 font-mono text-ink break-all">
                        {activeEpisode.transcriptUrl}
                      </dd>
                    </div>
                  )}
                </dl>
              </section>
            </div>
          )}
        </article>
      </section>
    </div>
  );
}
