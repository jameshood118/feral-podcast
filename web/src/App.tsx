/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import {useCallback, useEffect, useState} from 'react';
import {Palette} from 'lucide-react';
import type {CatalogResponse, EpisodeRecord} from './types/podcast';
import {
  applyBrandTheme,
  BRAND_THEMES,
  getBrandThemeById,
  readStoredBrandThemeId,
  type BrandThemeId,
} from './lib/brandThemes';
import {BrandThemeSwitcher} from './components/BrandThemeSwitcher';
import {BroadcastView} from './components/BroadcastView';
import {LexiconView} from './components/LexiconView';
import {PipelineView} from './components/PipelineView';
import {StudioView} from './components/StudioView';
import {AudioDeck} from './components/AudioDeck';
import {GolemOverlay} from './components/GolemOverlay';

type ActiveSection = 'broadcast' | 'lexicon' | 'pipeline' | 'studio';

const NAV_ITEMS: {id: ActiveSection; label: string}[] = [
  {id: 'broadcast', label: 'Broadcast'},
  {id: 'lexicon', label: 'Lexicon'},
  {id: 'pipeline', label: 'Pipeline'},
  {id: 'studio', label: 'Studio'},
];

export default function App() {
  const [catalog, setCatalog] = useState<CatalogResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [activeSection, setActiveSection] = useState<ActiveSection>('broadcast');
  const [selectedShowSlug, setSelectedShowSlug] = useState<string>('all');
  const [selectedEpisodeId, setSelectedEpisodeId] = useState<string | null>(null);
  const [showArchived, setShowArchived] = useState<boolean>(false);
  const [archivingEpisodeId, setArchivingEpisodeId] = useState<string | null>(
    null,
  );

  const [playingEpisode, setPlayingEpisode] = useState<EpisodeRecord | null>(null);
  const [seekRequest, setSeekRequest] = useState<{
    seconds: number;
    nonce: number;
  } | null>(null);

  const [editingEpisode, setEditingEpisode] = useState<EpisodeRecord | null>(null);
  const [lexiconFilterTerm, setLexiconFilterTerm] = useState('');
  const [announcement, setAnnouncement] = useState('');
  const [brandThemeId, setBrandThemeId] = useState<BrandThemeId>(() =>
    readStoredBrandThemeId(),
  );

  useEffect(() => {
    applyBrandTheme(brandThemeId);
  }, [brandThemeId]);

  const handleSelectBrandTheme = useCallback((id: BrandThemeId) => {
    setBrandThemeId(id);
    const chosen = getBrandThemeById(id);
    setAnnouncement('');
    requestAnimationFrame(() => {
      setAnnouncement(
        `Switched website theme to #${chosen.id}: ${chosen.name} (${chosen.paletteName}).`,
      );
    });
  }, []);

  const fetchCatalog = useCallback(async () => {
    try {
      setLoadError(null);
      const res = await fetch('/api/catalog');
      if (!res.ok) throw new Error(`Catalog request failed (${res.status})`);
      const data = (await res.json()) as CatalogResponse;
      setCatalog(data);
      setSelectedEpisodeId((prev) => {
        if (prev && data.episodes.some((e) => e.id === prev)) return prev;
        return data.episodes[0]?.id ?? null;
      });
      setPlayingEpisode((prev) => {
        if (!prev) return null;
        return data.episodes.find((e) => e.id === prev.id) ?? prev;
      });
    } catch (err) {
      setLoadError(
        err instanceof Error ? err.message : 'Unable to load podcast catalog.',
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchCatalog();
  }, [fetchCatalog]);

  const handleAnnounce = useCallback((message: string) => {
    setAnnouncement('');
    requestAnimationFrame(() => {
      setAnnouncement(message);
    });
  }, []);

  const handlePlayEpisode = useCallback(
    (episode: EpisodeRecord, startSeconds?: number) => {
      setPlayingEpisode(episode);
      if (typeof startSeconds === 'number') {
        setSeekRequest({seconds: startSeconds, nonce: Date.now()});
      }
    },
    [],
  );

  const handleEditEpisode = useCallback((episode: EpisodeRecord) => {
    setEditingEpisode(episode);
    setActiveSection('studio');
    window.scrollTo({top: 0, behavior: 'smooth'});
  }, []);

  const handleOpenEpisodeFromExternal = useCallback(
    (showSlug: string, episodeId: string) => {
      const target = catalog?.episodes.find((e) => e.id === episodeId);
      if (target?.archived) {
        setShowArchived(true);
      }
      setSelectedShowSlug(showSlug);
      setSelectedEpisodeId(episodeId);
      setActiveSection('broadcast');
      window.scrollTo({top: 0, behavior: 'smooth'});
    },
    [catalog],
  );

  const handleToggleEpisodeArchive = useCallback(
    async (episode: EpisodeRecord, archive: boolean) => {
      setArchivingEpisodeId(episode.id);
      try {
        const res = await fetch(
          `/api/shows/${encodeURIComponent(episode.showSlug)}/episodes/${encodeURIComponent(episode.id)}/archive`,
          {
            method: 'POST',
            headers: {'Content-Type': 'application/json'},
            body: JSON.stringify({archived: archive}),
          },
        );
        const data = (await res.json()) as EpisodeRecord & {error?: string};
        if (!res.ok) {
          throw new Error(data.error || 'Unable to update archive status');
        }
        await fetchCatalog();
        if (archive) {
          setShowArchived(true);
        }
        setSelectedEpisodeId(data.id);
        setPlayingEpisode((prev) => (prev?.id === episode.id ? data : prev));
        handleAnnounce(
          archive
            ? `Moved "${data.title}" to archive-rss.xml and removed it from active rss.xml.`
            : `Restored "${data.title}" to active rss.xml.`,
        );
      } catch (err) {
        handleAnnounce(
          err instanceof Error ? err.message : 'Archive operation failed.',
        );
      } finally {
        setArchivingEpisodeId(null);
      }
    },
    [fetchCatalog, handleAnnounce],
  );

  const handleJumpToLexicon = useCallback((term: string) => {
    setLexiconFilterTerm(term);
    setActiveSection('lexicon');
    window.scrollTo({top: 0, behavior: 'smooth'});
  }, []);

  const handleOpenNewEpisode = useCallback((slug?: string) => {
    setEditingEpisode(null);
    if (slug && slug !== 'all') {
      setSelectedShowSlug(slug);
    }
    setActiveSection('studio');
    window.scrollTo({top: 0, behavior: 'smooth'});
  }, []);

  return (
    <div className="min-h-screen flex flex-col text-ink transition-colors">
      {/* Accessibility skip link */}
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-50 focus:px-4 focus:py-2 focus:bg-btn-primary focus:text-btn-primary-fg focus:rounded-md"
      >
        Skip to main content
      </a>

      {/* Screen-reader live region */}
      <div className="sr-only" role="status" aria-live="polite" aria-atomic="true">
        {announcement}
      </div>

      {/* Top Bar Contract: strictly 1 row, 3 zones separated by gap-8 */}
      <header className="sticky top-0 z-30 bg-surface/95 backdrop-blur-sm border-b-2 border-border-main">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-8">
          {/* Zone 1: Single-element Brand Wordmark */}
          <a
            href="#broadcast"
            onClick={(e) => {
              e.preventDefault();
              setActiveSection('broadcast');
            }}
            className="font-serif text-xl font-semibold tracking-tight text-ink whitespace-nowrap shrink-0"
          >
            Feral Podcast
          </a>

          {/* Zone 2: 4 Concise Single-Line Navigation Links */}
          <nav
            aria-label="Primary navigation"
            className="hidden md:flex items-center gap-7"
          >
            {NAV_ITEMS.map((item) => {
              const isActive = activeSection === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  aria-current={isActive ? 'page' : undefined}
                  onClick={() => setActiveSection(item.id)}
                  className={`py-1.5 text-sm font-semibold transition-colors whitespace-nowrap shrink-0 border-b-2 ${
                    isActive
                      ? 'border-accent-text text-ink'
                      : 'border-transparent text-ink-muted hover:text-ink'
                  }`}
                >
                  {item.label}
                </button>
              );
            })}
          </nav>

          {/* Zone 3: Single Primary Action */}
          <div className="flex items-center shrink-0">
            <button
              type="button"
              onClick={() =>
                handleOpenNewEpisode(
                  selectedShowSlug !== 'all' ? selectedShowSlug : undefined,
                )
              }
              className="min-h-[40px] px-4 py-2 text-sm font-semibold brand-btn-primary transition-colors whitespace-nowrap shrink-0"
            >
              New Episode
            </button>
          </div>
        </div>

        {/* Compact mobile navigation row */}
        <nav
          aria-label="Mobile navigation"
          className="md:hidden border-t border-border-subtle px-4 flex items-center justify-between gap-2 overflow-x-auto"
        >
          {NAV_ITEMS.map((item) => {
            const isActive = activeSection === item.id;
            return (
              <button
                key={item.id}
                type="button"
                aria-current={isActive ? 'page' : undefined}
                onClick={() => setActiveSection(item.id)}
                className={`min-h-[44px] px-2 text-sm font-semibold whitespace-nowrap shrink-0 border-b-2 ${
                  isActive
                    ? 'border-accent-text text-ink'
                    : 'border-transparent text-ink-muted'
                }`}
              >
                {item.label}
              </button>
            );
          })}
        </nav>
      </header>

      {/* Main Content */}
      <main
        id="main-content"
        className={`flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-8 ${
          playingEpisode ? 'pb-32' : ''
        }`}
      >
        {/* BrandStyleBible Local-Only Wrapper Theme Switcher */}
        <BrandThemeSwitcher
          activeThemeId={brandThemeId}
          onSelectTheme={handleSelectBrandTheme}
        />

        {loading ? (
          <div
            aria-busy="true"
            aria-label="Loading broadcast archive"
            className="space-y-8 animate-pulse"
          >
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
              <div className="lg:col-span-4 aspect-square bg-surface-muted brand-card" />
              <div className="lg:col-span-8 bg-surface-muted brand-card min-h-[260px]" />
            </div>
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
              <div className="lg:col-span-5 bg-surface-muted brand-card h-96" />
              <div className="lg:col-span-7 bg-surface-muted brand-card h-96" />
            </div>
          </div>
        ) : loadError || !catalog ? (
          <div
            role="alert"
            className="max-w-xl mx-auto my-16 brand-card p-8 text-center space-y-4"
          >
            <h1 className="font-serif text-2xl font-semibold text-ink">
              Unable to load repository catalog
            </h1>
            <p className="text-sm text-ink-muted">
              {loadError || 'No podcast catalog data was returned.'}
            </p>
            <button
              type="button"
              onClick={() => {
                setLoading(true);
                fetchCatalog();
              }}
              className="min-h-[44px] px-4 py-2 text-sm font-semibold brand-btn-accent"
            >
              Retry Load
            </button>
          </div>
        ) : (
          <>
            {activeSection === 'broadcast' && (
              <BroadcastView
                shows={catalog.shows}
                episodes={catalog.episodes}
                selectedShowSlug={selectedShowSlug}
                selectedEpisodeId={selectedEpisodeId}
                activePlayingId={playingEpisode?.id ?? null}
                showArchived={showArchived}
                archivingEpisodeId={archivingEpisodeId}
                onSelectShow={setSelectedShowSlug}
                onSelectEpisode={setSelectedEpisodeId}
                onToggleShowArchived={() => setShowArchived((v) => !v)}
                onToggleEpisodeArchive={handleToggleEpisodeArchive}
                onPlayEpisode={handlePlayEpisode}
                onEditEpisode={handleEditEpisode}
                onJumpToLexicon={handleJumpToLexicon}
                onOpenStudioNewEpisode={handleOpenNewEpisode}
                onAnnounce={handleAnnounce}
              />
            )}

            {activeSection === 'lexicon' && (
              <LexiconView
                lexicon={catalog.lexicon}
                shows={catalog.shows}
                initialFilterTerm={lexiconFilterTerm}
                onClearInitialTerm={() => setLexiconFilterTerm('')}
                onOpenEpisode={handleOpenEpisodeFromExternal}
              />
            )}

            {activeSection === 'pipeline' && (
              <PipelineView
                shows={catalog.shows}
                episodes={catalog.episodes}
                patchNotes={catalog.patchNotes}
                stats={catalog.stats}
                activeThemeId={brandThemeId}
                onCatalogMutated={fetchCatalog}
                onEditEpisode={handleEditEpisode}
                onAnnounce={handleAnnounce}
              />
            )}

            {activeSection === 'studio' && (
              <StudioView
                shows={catalog.shows}
                episodes={catalog.episodes}
                editingEpisode={editingEpisode}
                defaultShowSlug={
                  selectedShowSlug === 'all'
                    ? catalog.shows[0]?.slug ?? 'reports-from-the-node'
                    : selectedShowSlug
                }
                onClearEditingEpisode={() => setEditingEpisode(null)}
                onCatalogMutated={fetchCatalog}
                onOpenEpisodeInBroadcast={handleOpenEpisodeFromExternal}
                onAnnounce={handleAnnounce}
              />
            )}
          </>
        )}
      </main>

      {/* Quiet Editorial Footer with Theme Cycler & Feed Links */}
      <footer
        className={`border-t-2 border-border-main bg-surface ${
          playingEpisode ? 'pb-24' : ''
        }`}
      >
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 flex flex-col sm:flex-row sm:items-center justify-between gap-4 text-xs text-ink-muted">
          <div className="space-y-1">
            <p className="font-semibold text-ink">
              Feral Podcast · Self-Hosted Markdown &amp; RSS 2.0 Network
            </p>
            <p>
              Imported directly from{' '}
              <a
                href="https://github.com/jameshood118/feral-podcast"
                target="_blank"
                rel="noopener noreferrer"
                className="underline underline-offset-2 text-accent-text hover:text-ink"
              >
                github.com/jameshood118/feral-podcast
              </a>
              . MIT Licensed.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-4">
            {catalog?.shows.slice(0, 3).map((s) => (
              <a
                key={s.slug}
                href={s.rssUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="hover:text-ink underline-offset-2 hover:underline whitespace-nowrap"
              >
                {s.title} RSS
              </a>
            ))}

            <button
              type="button"
              onClick={() =>
                handleSelectBrandTheme(
                  ((brandThemeId + 1) % BRAND_THEMES.length) as BrandThemeId,
                )
              }
              aria-label={`Cycle website theme. Currently ${getBrandThemeById(brandThemeId).name}.`}
              className="min-h-[40px] inline-flex items-center gap-1.5 px-3 py-1.5 brand-control bg-surface text-ink hover:bg-surface-hover transition-colors whitespace-nowrap font-medium"
            >
              <Palette className="w-3.5 h-3.5" aria-hidden="true" />
              Next Theme ({brandThemeId + 1}/{BRAND_THEMES.length})
            </button>
          </div>
        </div>
      </footer>

      {/* Persistent Accessible Audio Deck */}
      <AudioDeck
        episode={playingEpisode}
        seekRequest={seekRequest}
        onClose={() => setPlayingEpisode(null)}
        onAnnounce={handleAnnounce}
      />

      {/* Non-blocking z-50 Copper Golem overlay */}
      <GolemOverlay />
    </div>
  );
}
