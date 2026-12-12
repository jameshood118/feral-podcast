import {useEffect, useMemo, useState} from 'react';
import {ArrowUpRight, Search} from 'lucide-react';
import type {GlobalLexiconItem, ShowRecord} from '../types/podcast';

interface LexiconViewProps {
  lexicon: GlobalLexiconItem[];
  shows: ShowRecord[];
  initialFilterTerm: string;
  onClearInitialTerm: () => void;
  onOpenEpisode: (showSlug: string, episodeId: string) => void;
}

export function LexiconView({
  lexicon,
  shows,
  initialFilterTerm,
  onClearInitialTerm,
  onOpenEpisode,
}: LexiconViewProps) {
  const [query, setQuery] = useState(initialFilterTerm);
  const [showFilter, setShowFilter] = useState('all');
  const [letterFilter, setLetterFilter] = useState<string>('ALL');

  useEffect(() => {
    if (initialFilterTerm) {
      setQuery(initialFilterTerm);
      setLetterFilter('ALL');
      onClearInitialTerm();
    }
  }, [initialFilterTerm, onClearInitialTerm]);

  const letters = useMemo(() => {
    const set = new Set<string>();
    for (const item of lexicon) {
      const ch = item.term.trim().charAt(0).toUpperCase();
      if (/[A-Z]/.test(ch)) set.add(ch);
      else set.add('#');
    }
    return Array.from(set).sort();
  }, [lexicon]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return lexicon.filter((item) => {
      if (letterFilter !== 'ALL') {
        const ch = item.term.trim().charAt(0).toUpperCase();
        const bucket = /[A-Z]/.test(ch) ? ch : '#';
        if (bucket !== letterFilter) return false;
      }
      if (
        showFilter !== 'all' &&
        !item.definitions.some((d) => d.showSlug === showFilter)
      ) {
        return false;
      }
      if (!q) return true;
      return (
        item.term.toLowerCase().includes(q) ||
        item.definitions.some(
          (d) =>
            d.definition.toLowerCase().includes(q) ||
            d.episodeTitle.toLowerCase().includes(q),
        )
      );
    });
  }, [lexicon, query, showFilter, letterFilter]);

  return (
    <div className="space-y-8">
      <header className="space-y-3 max-w-3xl">
        <p className="text-xs font-medium text-ink-muted">
          Cross-Episode Index · Compiled directly from Markdown show notes
        </p>
        <h1 className="font-serif text-3xl sm:text-4xl font-semibold text-ink">
          Broadcast Lexicon
        </h1>
        <p className="text-base text-ink-muted leading-relaxed">
          Every recurring term defined across all episodes, linked back to the
          exact transmission where it was introduced.
        </p>
      </header>

      {/* Filter toolbar */}
      <div className="space-y-4">
        <div className="flex flex-col sm:flex-row gap-3">
          <div className="relative flex-1 max-w-md">
            <Search
              className="w-4 h-4 text-ink-muted absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
              aria-hidden="true"
            />
            <label htmlFor="lexicon-search" className="sr-only">
              Search lexicon terms and definitions
            </label>
            <input
              id="lexicon-search"
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search terms or definitions..."
              className="w-full min-h-[44px] pl-10 pr-3.5 py-2 text-sm brand-input"
            />
          </div>

          <div className="shrink-0">
            <label htmlFor="lexicon-show-select" className="sr-only">
              Filter lexicon by show
            </label>
            <select
              id="lexicon-show-select"
              value={showFilter}
              onChange={(e) => setShowFilter(e.target.value)}
              className="min-h-[44px] px-3.5 py-2 text-sm brand-input"
            >
              <option value="all">All Shows</option>
              {shows.map((s) => (
                <option key={s.slug} value={s.slug}>
                  {s.title}
                </option>
              ))}
            </select>
          </div>

          <div className="flex items-center text-xs font-mono tabular-nums text-ink-muted sm:ml-auto">
            Showing {filtered.length} of {lexicon.length} terms
          </div>
        </div>

        {/* Alphabetical rail */}
        <div
          role="group"
          aria-label="Filter by starting letter"
          className="flex flex-wrap gap-1 border-y border-border-main py-2"
        >
          <button
            type="button"
            onClick={() => setLetterFilter('ALL')}
            className={`min-w-[36px] min-h-[36px] px-2 text-xs font-mono transition-colors ${
              letterFilter === 'ALL'
                ? 'brand-tab-active font-semibold'
                : 'rounded-sm text-ink-muted hover:bg-surface-hover hover:text-ink'
            }`}
          >
            All
          </button>
          {letters.map((ch) => (
            <button
              key={ch}
              type="button"
              onClick={() => setLetterFilter(ch)}
              className={`min-w-[36px] min-h-[36px] px-2 text-xs font-mono transition-colors ${
                letterFilter === ch
                  ? 'brand-tab-active font-semibold'
                  : 'rounded-sm text-ink-muted hover:bg-surface-hover hover:text-ink'
              }`}
            >
              {ch}
            </button>
          ))}
        </div>
      </div>

      {/* Results list */}
      {filtered.length === 0 ? (
        <div className="brand-card p-10 text-center space-y-2">
          <p className="font-serif text-lg text-ink">
            No matching lexicon entries
          </p>
          <p className="text-sm text-ink-muted">
            Adjust the letter filter or search terms to browse the archive glossary.
          </p>
        </div>
      ) : (
        <div className="brand-card divide-y divide-border-subtle">
          {filtered.map((item) => (
            <article
              key={item.normalizedTerm}
              className="p-6 grid grid-cols-1 lg:grid-cols-12 gap-4 lg:gap-8"
            >
              <div className="lg:col-span-4 space-y-1">
                <h2 className="font-serif text-xl font-semibold text-ink">
                  {item.term}
                </h2>
                <p className="text-xs font-mono tabular-nums text-ink-muted">
                  {item.definitions.length} episode citation
                  {item.definitions.length === 1 ? '' : 's'}
                </p>
              </div>

              <div className="lg:col-span-8 space-y-4">
                {item.definitions.map((def, idx) => (
                  <div
                    key={`${def.episodeId}-${idx}`}
                    className="space-y-1.5 pb-4 border-b border-border-subtle last:border-b-0 last:pb-0"
                  >
                    <p className="text-sm text-ink-body leading-relaxed max-w-prose">
                      {def.definition}
                    </p>
                    <button
                      type="button"
                      onClick={() => onOpenEpisode(def.showSlug, def.episodeId)}
                      className="inline-flex items-center gap-1 text-xs font-semibold text-accent-text hover:underline underline-offset-4"
                    >
                      <span>
                        {def.showTitle} · S{String(def.season).padStart(2, '0')}E
                        {String(def.episodeNumber).padStart(2, '0')} —{' '}
                        {def.episodeTitle}
                      </span>
                      <ArrowUpRight className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                    </button>
                  </div>
                ))}
              </div>
            </article>
          ))}
        </div>
      )}
    </div>
  );
}
