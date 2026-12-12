import {useState} from 'react';
import {ChevronDown, ChevronUp, Palette} from 'lucide-react';
import {
  BRAND_THEMES,
  getBrandThemeById,
  type BrandThemeId,
} from '../lib/brandThemes';

interface BrandThemeSwitcherProps {
  activeThemeId: BrandThemeId;
  onSelectTheme: (id: BrandThemeId) => void;
}

/**
 * Minimal anthropomorphic face motif (dots for eyes, curved smile) used strictly
 * when Theme 0 (Kawaii Orchestration) is active. Decorative only (aria-hidden).
 */
function KawaiiFaceIcon() {
  return (
    <svg
      width="22"
      height="22"
      viewBox="0 0 24 24"
      fill="none"
      aria-hidden="true"
      className="shrink-0"
    >
      <rect
        x="2"
        y="3"
        width="20"
        height="18"
        rx="7"
        fill="#FCE38A"
        stroke="#4A3B52"
        strokeWidth="2"
      />
      <circle cx="9" cy="11" r="1.4" fill="#4A3B52" />
      <circle cx="15" cy="11" r="1.4" fill="#4A3B52" />
      <path
        d="M9.5 14.5C10.5 15.9 13.5 15.9 14.5 14.5"
        stroke="#4A3B52"
        strokeWidth="2"
        strokeLinecap="round"
      />
    </svg>
  );
}

export function BrandThemeSwitcher({
  activeThemeId,
  onSelectTheme,
}: BrandThemeSwitcherProps) {
  const [showBibleDetails, setShowBibleDetails] = useState(false);
  const current = getBrandThemeById(activeThemeId);

  return (
    <section
      aria-label="Website aesthetic theme switcher"
      className="brand-card px-4 py-3 mb-8 space-y-3"
    >
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 min-w-0">
          {activeThemeId === 0 ? (
            <KawaiiFaceIcon />
          ) : (
            <Palette
              className="w-4 h-4 text-accent-text shrink-0"
              aria-hidden="true"
            />
          )}
          <div className="min-w-0">
            <p className="text-xs font-mono text-ink-muted truncate">
              Wrapper Theme #{current.id} ·{' '}
              <strong className="font-sans text-ink">{current.name}</strong>
              <span aria-hidden="true"> · </span>
              <span>{current.paletteName}</span>
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div
            role="radiogroup"
            aria-label="Select website theme"
            className="flex flex-wrap items-center gap-1.5"
          >
            {BRAND_THEMES.map((theme) => {
              const selected = theme.id === activeThemeId;
              return (
                <button
                  key={theme.id}
                  type="button"
                  role="radio"
                  aria-checked={selected}
                  onClick={() => onSelectTheme(theme.id)}
                  className={`min-h-[40px] inline-flex items-center gap-2 px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                    selected
                      ? 'brand-tab-active'
                      : 'brand-control bg-surface text-ink hover:bg-surface-hover'
                  }`}
                >
                  <span
                    aria-hidden="true"
                    className="inline-flex items-center gap-0.5 shrink-0"
                  >
                    {theme.swatches.slice(0, 3).map((swatch) => (
                      <span
                        key={swatch.hex}
                        className="w-2.5 h-2.5 rounded-full border border-ink/60"
                        style={{backgroundColor: swatch.hex}}
                      />
                    ))}
                  </span>
                  <span className="font-mono tabular-nums opacity-75">
                    {theme.id}
                  </span>
                  <span>{theme.shortLabel}</span>
                </button>
              );
            })}
          </div>

          <button
            type="button"
            onClick={() => setShowBibleDetails((v) => !v)}
            aria-expanded={showBibleDetails}
            className="min-h-[40px] inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-ink-muted hover:text-ink transition-colors whitespace-nowrap shrink-0"
          >
            <span>Specs</span>
            {showBibleDetails ? (
              <ChevronUp className="w-3.5 h-3.5" aria-hidden="true" />
            ) : (
              <ChevronDown className="w-3.5 h-3.5" aria-hidden="true" />
            )}
          </button>
        </div>
      </div>

      {showBibleDetails && (
        <div className="pt-3 border-t border-border-subtle space-y-3 text-xs">
          <div className="flex flex-col md:flex-row md:items-baseline justify-between gap-2">
            <p className="text-ink-body max-w-2xl leading-relaxed">
              {current.description}
            </p>
            <p className="font-mono text-ink-muted shrink-0">
              Local preference only · podcast XML &amp; Markdown untouched
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
            {current.swatches.map((swatch) => (
              <span
                key={swatch.name}
                className="inline-flex items-center gap-1.5 font-mono text-ink"
              >
                <span
                  aria-hidden="true"
                  className="w-3.5 h-3.5 rounded-sm border border-border-main shrink-0"
                  style={{backgroundColor: swatch.hex}}
                />
                <span>{swatch.name}</span>
                <span className="text-ink-muted">{swatch.hex}</span>
              </span>
            ))}
          </div>

          <dl className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 pt-1">
            <div>
              <dt className="font-semibold text-ink">Print</dt>
              <dd className="text-ink-muted mt-0.5 leading-relaxed">
                {current.mediaGuidelines.print}
              </dd>
            </div>
            <div>
              <dt className="font-semibold text-ink">Video</dt>
              <dd className="text-ink-muted mt-0.5 leading-relaxed">
                {current.mediaGuidelines.video}
              </dd>
            </div>
            <div>
              <dt className="font-semibold text-ink">Movie</dt>
              <dd className="text-ink-muted mt-0.5 leading-relaxed">
                {current.mediaGuidelines.movie}
              </dd>
            </div>
            <div>
              <dt className="font-semibold text-ink">Music</dt>
              <dd className="text-ink-muted mt-0.5 leading-relaxed">
                {current.mediaGuidelines.music}
              </dd>
            </div>
          </dl>
        </div>
      )}
    </section>
  );
}
