import {useEffect, useRef, useState} from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Check,
  CheckCircle2,
  Copy,
  Download,
  FileAudio,
  FileText,
  Loader2,
  Sparkles,
  Upload,
} from 'lucide-react';
import type {
  AudioIngestResult,
  ExtractedMediaItem,
  IngestServiceStatus,
  MediaClassificationResult,
  ShowRecord,
} from '../types/podcast';

interface AudioIngestPanelProps {
  shows: ShowRecord[];
  selectedShowSlug: string;
  season: number;
  episodeNumber: number;
  onShowSlugChange: (slug: string) => void;
  onSeasonChange: (season: number) => void;
  onEpisodeNumberChange: (episodeNumber: number) => void;
  onApplyIngestResult: (
    result: AudioIngestResult,
    itemIndex?: number,
    switchToComposer?: boolean,
  ) => void;
  onApplyClassificationItem: (
    item: ExtractedMediaItem,
    squasherSummary: string,
    switchToComposer?: boolean,
  ) => void;
  onAnnounce: (msg: string) => void;
}

function downloadTextFile(filename: string, content: string, mime: string) {
  const blob = new Blob([content], {type: mime});
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

export function AudioIngestPanel({
  shows,
  selectedShowSlug,
  season,
  episodeNumber,
  onShowSlugChange,
  onSeasonChange,
  onEpisodeNumberChange,
  onApplyIngestResult,
  onApplyClassificationItem,
  onAnnounce,
}: AudioIngestPanelProps) {
  const [ingestMode, setIngestMode] = useState<'audio' | 'transcript'>('audio');
  const [serviceStatus, setServiceStatus] =
    useState<IngestServiceStatus | null>(null);

  // Audio upload state
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [ingesting, setIngesting] = useState(false);
  const [ingestError, setIngestError] = useState<string | null>(null);
  const [ingestResult, setIngestResult] = useState<AudioIngestResult | null>(
    null,
  );
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // Standalone transcript classification state
  const [rawTranscript, setRawTranscript] = useState('');
  const [classifying, setClassifying] = useState(false);
  const [classifyError, setClassifyError] = useState<string | null>(null);
  const [standaloneClassification, setStandaloneClassification] =
    useState<MediaClassificationResult | null>(null);

  // UI toggles
  const [showRawJson, setShowRawJson] = useState(false);
  const [showTranscriptPreview, setShowTranscriptPreview] = useState(false);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    fetch('/api/ingest/status')
      .then((res) => (res.ok ? res.json() : null))
      .then((data: IngestServiceStatus | null) => {
        if (active && data) setServiceStatus(data);
      })
      .catch(() => {
        // Non-fatal status check
      });
    return () => {
      active = false;
    };
  }, []);

  const handleCopy = async (text: string, key: string, label: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      onAnnounce(`Copied ${label} to clipboard`);
      setTimeout(() => setCopiedKey(null), 1800);
    } catch {
      onAnnounce(`Could not copy ${label}`);
    }
  };

  const handleFilePicked = (file: File | null) => {
    if (!file) return;
    setSelectedFile(file);
    setIngestError(null);
    onAnnounce(
      `Selected audio file ${file.name} (${(file.size / (1024 * 1024)).toFixed(2)} MB)`,
    );
  };

  const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragging(false);
    const file = e.dataTransfer.files?.[0];
    if (file) {
      handleFilePicked(file);
    }
  };

  const handleRunAudioIngest = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedFile) {
      setIngestError('Select an audio file before running ingestion.');
      return;
    }

    setIngesting(true);
    setIngestError(null);
    onAnnounce(
      'Starting audio ingestion: uploading to Cloudflare R2, transcribing, and running two-phase media classification.',
    );

    try {
      const formData = new FormData();
      formData.append('audio', selectedFile);
      formData.append('season', String(Math.max(1, season)));
      formData.append('episodeNumber', String(Math.max(1, episodeNumber)));

      const res = await fetch('/api/ingest/audio', {
        method: 'POST',
        body: formData,
      });
      const data = (await res.json()) as AudioIngestResult & {error?: string};
      if (!res.ok) {
        throw new Error(data.error || 'Audio ingestion failed.');
      }

      setIngestResult(data);
      // Automatically pre-fill Episode Composer fields so they are ready immediately
      onApplyIngestResult(data, 0, false);
      onAnnounce(
        `Ingestion complete for ${data.sanitizedFilename}. Episode Composer fields have been populated.`,
      );
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : 'Audio ingestion failed.';
      setIngestError(msg);
      onAnnounce(msg);
    } finally {
      setIngesting(false);
    }
  };

  const handleRunStandaloneClassification = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!rawTranscript.trim()) {
      setClassifyError('Paste a raw transcript before running classification.');
      return;
    }
    setClassifying(true);
    setClassifyError(null);
    onAnnounce('Running Phase 1 Squasher and Phase 2 JSON Classifier.');

    try {
      const res = await fetch('/api/ingest/classify', {
        method: 'POST',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({transcript: rawTranscript}),
      });
      const data = (await res.json()) as MediaClassificationResult & {
        error?: string;
      };
      if (!res.ok) {
        throw new Error(data.error || 'Classification failed.');
      }
      setStandaloneClassification(data);
      onAnnounce(
        `Classification complete: ${data.extractedMedia.length} media item${data.extractedMedia.length === 1 ? '' : 's'} routed.`,
      );
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : 'Classification failed.';
      setClassifyError(msg);
      onAnnounce(msg);
    } finally {
      setClassifying(false);
    }
  };

  const activeClassification =
    ingestMode === 'audio'
      ? ingestResult?.classification ?? null
      : standaloneClassification;

  const activeClassifierJson = activeClassification
    ? JSON.stringify(
        {extractedMedia: activeClassification.extractedMedia},
        null,
        2,
      )
    : '';

  return (
    <div className="space-y-6">
      {/* Mode bar & quiet unboxed service readiness */}
      <div className="brand-card p-6 sm:p-8 space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-border-subtle">
          <div className="space-y-1">
            <h2 className="font-serif text-xl font-semibold text-ink">
              Direct Audio Ingest &amp; Media Classification Pipeline
            </h2>
            <p className="text-sm text-ink-muted">
              Audio files push directly to Cloudflare R2 and never enter the Git
              repository. Transcripts compile to WebVTT, route through The
              Squasher and The Classifier, and auto-fill Episode Composer fields.
            </p>
          </div>

          <div
            role="tablist"
            aria-label="Ingest pipeline mode"
            className="inline-flex items-center gap-1 p-1 bg-surface-muted brand-control self-start shrink-0"
          >
            <button
              type="button"
              role="tab"
              aria-selected={ingestMode === 'audio'}
              onClick={() => setIngestMode('audio')}
              className={`min-h-[44px] px-3.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                ingestMode === 'audio'
                  ? 'brand-tab-active font-semibold'
                  : 'rounded-[var(--t-radius-control)] text-ink-muted hover:text-ink'
              }`}
            >
              Upload Audio File
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={ingestMode === 'transcript'}
              onClick={() => setIngestMode('transcript')}
              className={`min-h-[44px] px-3.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                ingestMode === 'transcript'
                  ? 'brand-tab-active font-semibold'
                  : 'rounded-[var(--t-radius-control)] text-ink-muted hover:text-ink'
              }`}
            >
              Classify Raw Transcript
            </button>
          </div>
        </div>

        {/* Unboxed inline service readiness metadata (zero pills) */}
        {serviceStatus && (
          <p className="font-mono text-xs text-ink-muted flex flex-wrap items-center gap-x-2 gap-y-1">
            <span>
              Cloudflare R2:{' '}
              <strong className="text-ink">
                {serviceStatus.r2Configured
                  ? `Direct Push Ready (${serviceStatus.r2BucketName})`
                  : 'Pre-wired Public URLs (add R2_* secrets in Settings > Secrets for direct push)'}
              </strong>
            </span>
            <span aria-hidden="true">·</span>
            <span>
              Transcription &amp; Classifier:{' '}
              <strong className="text-ink">
                {serviceStatus.geminiConfigured
                  ? 'Ready'
                  : 'Missing GEMINI_API_KEY in Settings > Secrets'}
              </strong>
            </span>
          </p>
        )}

        {ingestMode === 'audio' ? (
          <form onSubmit={handleRunAudioIngest} className="space-y-5">
            {/* Target Show, Season, Episode */}
            <div className="grid grid-cols-1 sm:grid-cols-12 gap-4">
              <div className="sm:col-span-6 space-y-1.5">
                <label
                  htmlFor="ingest-show"
                  className="block text-xs font-semibold text-ink-muted"
                >
                  Target Show
                </label>
                <select
                  id="ingest-show"
                  value={selectedShowSlug}
                  onChange={(e) => onShowSlugChange(e.target.value)}
                  className="w-full min-h-[44px] px-3 py-2 text-sm brand-input"
                >
                  {shows.map((s) => (
                    <option key={s.slug} value={s.slug}>
                      {s.title}
                    </option>
                  ))}
                </select>
              </div>

              <div className="sm:col-span-3 space-y-1.5">
                <label
                  htmlFor="ingest-season"
                  className="block text-xs font-semibold text-ink-muted"
                >
                  Season (R2 Folder)
                </label>
                <input
                  id="ingest-season"
                  type="number"
                  min={1}
                  max={999}
                  value={season}
                  onChange={(e) => onSeasonChange(Number(e.target.value) || 1)}
                  className="w-full min-h-[44px] px-3 py-2 text-sm font-mono tabular-nums brand-input"
                />
              </div>

              <div className="sm:col-span-3 space-y-1.5">
                <label
                  htmlFor="ingest-episode"
                  className="block text-xs font-semibold text-ink-muted"
                >
                  Episode #
                </label>
                <input
                  id="ingest-episode"
                  type="number"
                  min={1}
                  max={9999}
                  value={episodeNumber}
                  onChange={(e) =>
                    onEpisodeNumberChange(Number(e.target.value) || 1)
                  }
                  className="w-full min-h-[44px] px-3 py-2 text-sm font-mono tabular-nums brand-input"
                />
              </div>
            </div>

            {/* Accessible Audio Dropzone */}
            <div
              onDragOver={(e) => {
                e.preventDefault();
                setIsDragging(true);
              }}
              onDragLeave={() => setIsDragging(false)}
              onDrop={handleDrop}
              className={`border-2 border-dashed rounded-[var(--t-radius-card)] p-6 sm:p-8 text-center transition-colors ${
                isDragging
                  ? 'border-accent-text bg-surface-hover'
                  : 'border-border-main bg-surface-alt'
              }`}
            >
              <input
                ref={fileInputRef}
                id="audio-upload-input"
                type="file"
                accept=".m4a,.mp3,.wav,.ogg,.webm,.aac,.flac,audio/*"
                onChange={(e) => handleFilePicked(e.target.files?.[0] ?? null)}
                className="sr-only"
              />

              <div className="flex flex-col items-center gap-3 max-w-lg mx-auto">
                <FileAudio
                  className="w-8 h-8 text-accent-text"
                  aria-hidden="true"
                />
                {selectedFile ? (
                  <div className="space-y-1">
                    <p className="text-sm font-semibold text-ink break-all">
                      {selectedFile.name}
                    </p>
                    <p className="font-mono text-xs tabular-nums text-ink-muted">
                      {(selectedFile.size / (1024 * 1024)).toFixed(2)} MB ·{' '}
                      {selectedFile.size.toLocaleString()} bytes · Target key:
                      Season {Math.max(1, season)}/
                    </p>
                  </div>
                ) : (
                  <div className="space-y-1">
                    <p className="text-sm font-semibold text-ink">
                      Drop an audio master here, or browse from disk
                    </p>
                    <p className="text-xs text-ink-muted">
                      Supports M4A, MP3, WAV, OGG, WebM, AAC, FLAC up to 150 MB.
                      Processed in memory and pushed straight to R2.
                    </p>
                  </div>
                )}

                <div className="flex flex-wrap items-center justify-center gap-3 pt-1">
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="min-h-[44px] inline-flex items-center gap-2 px-4 py-2 text-sm font-medium brand-control bg-surface text-ink hover:bg-surface-hover whitespace-nowrap"
                  >
                    <Upload className="w-4 h-4" aria-hidden="true" />
                    {selectedFile ? 'Choose Different Audio' : 'Select Audio File'}
                  </button>

                  <button
                    type="submit"
                    disabled={!selectedFile || ingesting}
                    className="min-h-[44px] inline-flex items-center gap-2 px-5 py-2 text-sm font-semibold brand-btn-accent disabled:opacity-50 whitespace-nowrap"
                  >
                    {ingesting ? (
                      <>
                        <Loader2
                          className="w-4 h-4 animate-spin"
                          aria-hidden="true"
                        />
                        Ingesting, Transcribing &amp; Classifying...
                      </>
                    ) : (
                      <>
                        <Sparkles className="w-4 h-4" aria-hidden="true" />
                        Upload to R2, Transcribe &amp; Classify
                      </>
                    )}
                  </button>
                </div>
              </div>
            </div>

            {ingestError && (
              <div
                role="alert"
                className="p-4 rounded-[var(--t-radius-control)] border-2 border-status-err bg-surface-alt text-sm font-medium text-status-err"
              >
                {ingestError}
              </div>
            )}
          </form>
        ) : (
          <form onSubmit={handleRunStandaloneClassification} className="space-y-4">
            <div className="space-y-1.5">
              <label
                htmlFor="raw-transcript-input"
                className="block text-xs font-semibold text-ink-muted"
              >
                Raw Podcast or Audio Overview Transcript
              </label>
              <textarea
                id="raw-transcript-input"
                rows={8}
                value={rawTranscript}
                onChange={(e) => setRawTranscript(e.target.value)}
                placeholder="Paste raw host dialogue or Audio Overview transcript here. Phase 1 (The Squasher) strips filler banter, and Phase 2 (The Classifier) routes each distinct media topic into strict JSON..."
                className="w-full p-4 text-sm font-mono leading-relaxed brand-input placeholder:text-ink-muted/75"
              />
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3">
              <p className="font-mono text-xs tabular-nums text-ink-muted">
                {rawTranscript.trim()
                  ? `${rawTranscript.trim().split(/\s+/).length.toLocaleString()} words ready`
                  : 'Supports multi-topic extraction into extractedMedia[]'}
              </p>

              <button
                type="submit"
                disabled={classifying || !rawTranscript.trim()}
                className="min-h-[44px] inline-flex items-center gap-2 px-5 py-2 text-sm font-semibold brand-btn-accent disabled:opacity-50 whitespace-nowrap"
              >
                {classifying ? (
                  <>
                    <Loader2
                      className="w-4 h-4 animate-spin"
                      aria-hidden="true"
                    />
                    Running Squasher &amp; Classifier...
                  </>
                ) : (
                  <>
                    <Sparkles className="w-4 h-4" aria-hidden="true" />
                    Run Squasher &amp; Classifier
                  </>
                )}
              </button>
            </div>

            {classifyError && (
              <div
                role="alert"
                className="p-4 rounded-[var(--t-radius-control)] border-2 border-status-err bg-surface-alt text-sm font-medium text-status-err"
              >
                {classifyError}
              </div>
            )}
          </form>
        )}
      </div>

      {/* Audio Ingest Execution Ledger & R2 Asset Outputs */}
      {ingestMode === 'audio' && ingestResult && (
        <div className="brand-card p-6 sm:p-8 space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-border-subtle">
            <div>
              <h3 className="font-serif text-lg font-semibold text-ink">
                Ingestion Telemetry &amp; Cloudflare R2 Asset URLs
              </h3>
              <p className="font-mono text-xs tabular-nums text-ink-muted mt-0.5">
                {ingestResult.sanitizedFilename} · {ingestResult.duration} ·{' '}
                {ingestResult.fileSizeBytes.toLocaleString()} bytes
              </p>
            </div>

            <button
              type="button"
              onClick={() => onApplyIngestResult(ingestResult, 0, true)}
              className="min-h-[44px] inline-flex items-center gap-2 px-4 py-2 text-sm font-semibold brand-btn-accent whitespace-nowrap"
            >
              Review &amp; Publish in Episode Composer
              <ArrowRight className="w-4 h-4" aria-hidden="true" />
            </button>
          </div>

          {ingestResult.r2Notice && (
            <div
              role="status"
              className="p-4 rounded-[var(--t-radius-control)] bg-surface-alt border border-border-subtle text-sm text-ink flex items-start gap-3"
            >
              <AlertTriangle
                className="w-4 h-4 mt-0.5 shrink-0 text-status-warn"
                aria-hidden="true"
              />
              <span>{ingestResult.r2Notice}</span>
            </div>
          )}

          {/* Step-by-step execution ledger */}
          <ol className="space-y-2.5" aria-label="Ingestion pipeline steps">
            {ingestResult.steps.map((s) => (
              <li
                key={s.step}
                className="flex items-start gap-3 text-sm border-b border-border-subtle pb-2.5 last:border-b-0 last:pb-0"
              >
                {s.status === 'completed' ? (
                  <CheckCircle2
                    className="w-4 h-4 mt-0.5 shrink-0 text-status-ok"
                    aria-hidden="true"
                  />
                ) : (
                  <AlertTriangle
                    className="w-4 h-4 mt-0.5 shrink-0 text-status-warn"
                    aria-hidden="true"
                  />
                )}
                <div className="min-w-0">
                  <p className="font-semibold text-ink">{s.step}</p>
                  <p className="text-xs text-ink-muted break-all">{s.detail}</p>
                </div>
              </li>
            ))}
          </ol>

          {/* R2 URLs & Local Transcript Downloads */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-2">
            <div className="p-4 rounded-[var(--t-radius-control)] bg-surface-alt border border-border-subtle space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-ink-muted">
                  Audio Enclosure URL (
                  {ingestResult.r2AudioUploaded
                    ? 'Pushed to R2'
                    : 'Pre-wired R2 Path'}
                  )
                </span>
                <button
                  type="button"
                  onClick={() =>
                    handleCopy(ingestResult.audioUrl, 'audioUrl', 'Audio URL')
                  }
                  className="inline-flex items-center gap-1 text-xs font-semibold text-accent-text hover:underline"
                >
                  {copiedKey === 'audioUrl' ? (
                    <Check className="w-3.5 h-3.5" aria-hidden="true" />
                  ) : (
                    <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                  )}
                  Copy
                </button>
              </div>
              <p className="font-mono text-xs text-ink break-all">
                {ingestResult.audioUrl}
              </p>
            </div>

            <div className="p-4 rounded-[var(--t-radius-control)] bg-surface-alt border border-border-subtle space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-ink-muted">
                  WebVTT Transcript URL (
                  {ingestResult.r2TranscriptUploaded
                    ? 'Pushed to R2'
                    : 'Pre-wired R2 Path'}
                  )
                </span>
                <button
                  type="button"
                  onClick={() =>
                    handleCopy(
                      ingestResult.transcriptUrl,
                      'transcriptUrl',
                      'Transcript URL',
                    )
                  }
                  className="inline-flex items-center gap-1 text-xs font-semibold text-accent-text hover:underline"
                >
                  {copiedKey === 'transcriptUrl' ? (
                    <Check className="w-3.5 h-3.5" aria-hidden="true" />
                  ) : (
                    <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                  )}
                  Copy
                </button>
              </div>
              <p className="font-mono text-xs text-ink break-all">
                {ingestResult.transcriptUrl}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={() => {
                const vttName =
                  ingestResult.transcriptObjectKey.split('/').pop() ||
                  'transcript.vtt';
                downloadTextFile(
                  vttName,
                  ingestResult.vttContent,
                  'text/vtt;charset=utf-8',
                );
                onAnnounce(`Downloaded ${vttName}`);
              }}
              className="min-h-[44px] inline-flex items-center gap-2 px-4 py-2 text-sm font-medium brand-control bg-surface text-ink hover:bg-surface-hover whitespace-nowrap"
            >
              <Download className="w-4 h-4" aria-hidden="true" />
              Download .vtt Transcript
            </button>

            <button
              type="button"
              onClick={() => {
                const txtName = `${ingestResult.sanitizedFilename.replace(/\.[^.]+$/, '')}.txt`;
                downloadTextFile(
                  txtName,
                  ingestResult.transcriptText,
                  'text/plain;charset=utf-8',
                );
                onAnnounce(`Downloaded ${txtName}`);
              }}
              className="min-h-[44px] inline-flex items-center gap-2 px-4 py-2 text-sm font-medium brand-control bg-surface text-ink hover:bg-surface-hover whitespace-nowrap"
            >
              <FileText className="w-4 h-4" aria-hidden="true" />
              Download Plain Text
            </button>

            <button
              type="button"
              onClick={() => setShowTranscriptPreview((prev) => !prev)}
              aria-expanded={showTranscriptPreview}
              className="min-h-[44px] inline-flex items-center gap-2 px-4 py-2 text-sm font-medium rounded-[var(--t-radius-control)] text-ink-muted hover:text-ink hover:bg-surface-hover whitespace-nowrap"
            >
              {showTranscriptPreview
                ? 'Hide Transcript Preview'
                : 'Inspect Transcript & WebVTT'}
            </button>
          </div>

          {showTranscriptPreview && (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 pt-2">
              <div className="space-y-1.5">
                <p className="text-xs font-semibold text-ink-muted">
                  Raw Transcript
                </p>
                <pre className="p-4 rounded-[var(--t-radius-control)] bg-surface-alt border border-border-subtle text-xs font-mono text-ink-body whitespace-pre-wrap max-h-64 overflow-y-auto leading-relaxed">
                  {ingestResult.transcriptText}
                </pre>
              </div>
              <div className="space-y-1.5">
                <p className="text-xs font-semibold text-ink-muted">
                  Compiled WebVTT (.vtt)
                </p>
                <pre className="p-4 rounded-[var(--t-radius-control)] bg-surface-alt border border-border-subtle text-xs font-mono text-ink-body whitespace-pre-wrap max-h-64 overflow-y-auto leading-relaxed">
                  {ingestResult.vttContent}
                </pre>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Two-Phase Media Classification Pipeline Output */}
      {activeClassification && (
        <div className="brand-card p-6 sm:p-8 space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-border-subtle">
            <div>
              <p className="text-xs font-medium text-ink-muted">
                Two-Phase Media Classification Pipeline
              </p>
              <h3 className="font-serif text-xl font-semibold text-ink">
                The Squasher &rarr; The Classifier
              </h3>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setShowRawJson((prev) => !prev)}
                aria-expanded={showRawJson}
                className="min-h-[44px] px-3.5 py-1.5 text-xs font-medium brand-control bg-surface text-ink hover:bg-surface-hover whitespace-nowrap"
              >
                {showRawJson ? 'Hide Strict JSON' : 'View Strict JSON'}
              </button>
              <button
                type="button"
                onClick={() =>
                  handleCopy(
                    activeClassifierJson,
                    'classifierJson',
                    'Classifier JSON payload',
                  )
                }
                className="min-h-[44px] inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium brand-control bg-surface text-ink hover:bg-surface-hover whitespace-nowrap"
              >
                {copiedKey === 'classifierJson' ? (
                  <Check className="w-3.5 h-3.5" aria-hidden="true" />
                ) : (
                  <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                )}
                Copy JSON
              </button>
            </div>
          </div>

          {/* Phase 1: The Squasher */}
          <section
            aria-label="Phase 1: The Squasher factual summary"
            className="p-5 rounded-[var(--t-radius-control)] bg-surface-alt border border-border-subtle space-y-2"
          >
            <p className="font-mono text-xs font-semibold text-accent-text">
              Phase 1 · The Squasher (Plain-Text Pre-processor)
            </p>
            <p className="text-sm leading-relaxed text-ink whitespace-pre-line">
              {activeClassification.squasherSummary}
            </p>
          </section>

          {/* Phase 2: The Classifier */}
          <section
            aria-label="Phase 2: The Classifier extracted media items"
            className="space-y-4"
          >
            <div className="flex items-center justify-between">
              <p className="font-mono text-xs font-semibold text-accent-text">
                Phase 2 · The Classifier ({activeClassification.extractedMedia.length}{' '}
                Extracted Media{' '}
                {activeClassification.extractedMedia.length === 1
                  ? 'Entry'
                  : 'Entries'}
                )
              </p>
            </div>

            <div className="divide-y divide-border-subtle border border-border-subtle rounded-[var(--t-radius-control)] overflow-hidden">
              {activeClassification.extractedMedia.map((item, idx) => (
                <article
                  key={`${item.title}-${idx}`}
                  className="p-5 space-y-3"
                >
                  <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                    <div className="space-y-1">
                      <p className="font-mono text-xs text-ink-muted">
                        {item.broadTopicChannel} · {item.mediaType} · Confidence{' '}
                        <span className="tabular-nums text-ink font-semibold">
                          {item.confidenceScore.toFixed(2)}
                        </span>
                      </p>
                      <h4 className="font-serif text-lg font-semibold text-ink">
                        {item.title}
                      </h4>
                      <p className="text-xs text-ink-muted">
                        Creator: {item.creator}
                      </p>
                    </div>

                    <button
                      type="button"
                      onClick={() => {
                        if (ingestMode === 'audio' && ingestResult) {
                          onApplyIngestResult(ingestResult, idx, true);
                        } else {
                          onApplyClassificationItem(
                            item,
                            activeClassification.squasherSummary,
                            true,
                          );
                        }
                      }}
                      className="min-h-[44px] inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium brand-control bg-surface text-ink hover:bg-surface-hover whitespace-nowrap self-start"
                    >
                      Apply to Episode Composer
                      <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                    </button>
                  </div>

                  <p className="text-sm text-ink-body leading-relaxed">
                    {item.summary}
                  </p>

                  {item.tags.length > 0 && (
                    <p className="font-mono text-xs text-ink-muted">
                      Tags: {item.tags.join(' · ')}
                    </p>
                  )}
                </article>
              ))}
            </div>
          </section>

          {showRawJson && (
            <div className="space-y-1.5">
              <p className="text-xs font-semibold text-ink-muted">
                Strict JSON Router Payload
              </p>
              <pre className="p-4 rounded-[var(--t-radius-control)] bg-surface-alt border border-border-subtle text-xs font-mono text-ink-body whitespace-pre-wrap overflow-x-auto leading-relaxed">
                {activeClassifierJson}
              </pre>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
