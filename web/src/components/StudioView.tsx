import {useEffect, useState} from 'react';
import {Download, Plus, RefreshCw, Save, Upload} from 'lucide-react';
import type {
  AudioIngestResult,
  EpisodeRecord,
  ExtractedMediaItem,
  ShowRecord,
} from '../types/podcast';
import {getGoldMasterTemplateBody} from '../lib/artwork';
import {AudioIngestPanel} from './AudioIngestPanel';

interface StudioViewProps {
  shows: ShowRecord[];
  episodes: EpisodeRecord[];
  editingEpisode: EpisodeRecord | null;
  defaultShowSlug: string;
  onClearEditingEpisode: () => void;
  onCatalogMutated: () => Promise<void>;
  onOpenEpisodeInBroadcast: (showSlug: string, episodeId: string) => void;
  onAnnounce: (msg: string) => void;
}

function makeThreeChunkGuidClient(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID().split('-').slice(0, 3).join('-');
  }
  const seg = () => Math.floor(Math.random() * 0xffffffff).toString(16).padStart(8, '0');
  return `${seg()}-${seg().slice(0, 4)}-${seg().slice(0, 4)}`;
}

export function StudioView({
  shows,
  episodes,
  editingEpisode,
  defaultShowSlug,
  onClearEditingEpisode,
  onCatalogMutated,
  onOpenEpisodeInBroadcast,
  onAnnounce,
}: StudioViewProps) {
  const [studioMode, setStudioMode] = useState<'ingest' | 'episode' | 'show'>(
    editingEpisode ? 'episode' : 'ingest',
  );

  // Episode composer state
  const [showSlug, setShowSlug] = useState(
    defaultShowSlug || shows[0]?.slug || 'reports-from-the-node',
  );
  const [title, setTitle] = useState('');
  const [season, setSeason] = useState(1);
  const [episodeNumber, setEpisodeNumber] = useState(1);
  const [date, setDate] = useState(() =>
    new Date().toISOString().replace(/\.\d{3}Z$/, 'Z'),
  );
  const [guid, setGuid] = useState(() => makeThreeChunkGuidClient());
  const [audioUrl, setAudioUrl] = useState(
    'https://pub-07726ae62cd8476aa3f863937841b23b.r2.dev/',
  );
  const [fileSize, setFileSize] = useState('0');
  const [duration, setDuration] = useState('00:30:00');
  const [subtitle, setSubtitle] = useState('');
  const [summary, setSummary] = useState('');
  const [seoTitle, setSeoTitle] = useState('');
  const [seoDescription, setSeoDescription] = useState('');
  const [transcriptUrl, setTranscriptUrl] = useState('');
  const [keywordsText, setKeywordsText] = useState('');
  const [broadTopicChannel, setBroadTopicChannel] = useState('');
  const [creator, setCreator] = useState('');
  const [mediaType, setMediaType] = useState('');
  const [explicit, setExplicit] = useState(false);
  const [body, setBody] = useState(() => getGoldMasterTemplateBody());
  const [savingEpisode, setSavingEpisode] = useState(false);
  const [episodeStatus, setEpisodeStatus] = useState<string | null>(null);

  // Show creator / editor state
  const [editingShowSlug, setEditingShowSlug] = useState<string>('__new__');
  const [showTitle, setShowTitle] = useState('');
  const [showDescription, setShowDescription] = useState('');
  const [showAuthor, setShowAuthor] = useState('James Hood');
  const [showEmail, setShowEmail] = useState('jameshood118@gmail.com');
  const [showImage, setShowImage] = useState(
    'https://pub-07726ae62cd8476aa3f863937841b23b.r2.dev/reports_from_the_node.png',
  );
  const [showLink, setShowLink] = useState('https://jameshood118.substack.com');
  const [showCategory, setShowCategory] = useState('Technology');
  const [showSubcategory, setShowSubcategory] = useState('Podcasting');
  const [showStartingSeason, setShowStartingSeason] = useState(1);
  const [savingShow, setSavingShow] = useState(false);
  const [showStatus, setShowStatus] = useState<string | null>(null);

  useEffect(() => {
    if (editingEpisode) {
      setStudioMode('episode');
      setShowSlug(editingEpisode.showSlug);
      setTitle(editingEpisode.title);
      setSeason(editingEpisode.season || 1);
      setEpisodeNumber(editingEpisode.episodeNumber || 1);
      setDate(editingEpisode.date || new Date().toISOString().replace(/\.\d{3}Z$/, 'Z'));
      setGuid(editingEpisode.guid || makeThreeChunkGuidClient());
      setAudioUrl(editingEpisode.audioUrl || '');
      setFileSize(editingEpisode.fileSize || '0');
      setDuration(editingEpisode.duration || '00:00:00');
      setSubtitle(editingEpisode.subtitle || '');
      setSummary(editingEpisode.summary || '');
      setSeoTitle(editingEpisode.seoTitle || '');
      setSeoDescription(editingEpisode.seoDescription || '');
      setTranscriptUrl(editingEpisode.transcriptUrl || '');
      setKeywordsText(editingEpisode.keywords.join(', '));
      setBroadTopicChannel('');
      setCreator(editingEpisode.author || '');
      setMediaType('');
      setExplicit(editingEpisode.explicit);
      setBody(editingEpisode.body || getGoldMasterTemplateBody());
      setEpisodeStatus(null);
    }
  }, [editingEpisode]);

  useEffect(() => {
    if (!editingEpisode && defaultShowSlug && defaultShowSlug !== 'all') {
      setShowSlug(defaultShowSlug);
      const showEps = episodes.filter((e) => e.showSlug === defaultShowSlug);
      const latestSeason = Math.max(1, ...showEps.map((e) => e.season || 1));
      const epsInSeason = showEps.filter((e) => e.season === latestSeason);
      const nextEp =
        epsInSeason.length > 0
          ? Math.max(...epsInSeason.map((e) => e.episodeNumber || 0)) + 1
          : 1;
      setSeason(latestSeason);
      setEpisodeNumber(nextEp);
    }
  }, [defaultShowSlug, editingEpisode, episodes]);

  const resetForNewEpisode = (targetSlug?: string) => {
    onClearEditingEpisode();
    const s = targetSlug || showSlug || shows[0]?.slug || 'reports-from-the-node';
    setShowSlug(s);
    const showEps = episodes.filter((e) => e.showSlug === s);
    const latestSeason = Math.max(1, ...showEps.map((e) => e.season || 1));
    const epsInSeason = showEps.filter((e) => e.season === latestSeason);
    const nextEp =
      epsInSeason.length > 0
        ? Math.max(...epsInSeason.map((e) => e.episodeNumber || 0)) + 1
        : 1;
    setSeason(latestSeason);
    setEpisodeNumber(nextEp);
    setTitle(`Episode ${nextEp}: `);
    setDate(new Date().toISOString().replace(/\.\d{3}Z$/, 'Z'));
    setGuid(makeThreeChunkGuidClient());
    setAudioUrl('https://pub-07726ae62cd8476aa3f863937841b23b.r2.dev/');
    setFileSize('0');
    setDuration('00:30:00');
    setSubtitle('');
    setSummary('');
    setSeoTitle('');
    setSeoDescription('');
    setTranscriptUrl('');
    setKeywordsText('');
    setBroadTopicChannel('');
    setCreator('');
    setMediaType('');
    setExplicit(false);
    setBody(getGoldMasterTemplateBody());
    setEpisodeStatus(null);
  };

  const handleApplyIngestResult = (
    result: AudioIngestResult,
    itemIndex = 0,
    switchToComposer = true,
  ) => {
    onClearEditingEpisode();
    const chosenItem =
      result.classification.extractedMedia[itemIndex] ??
      result.classification.extractedMedia[0];
    const suggested = result.suggestedFields;

    setTitle(
      itemIndex === 0
        ? suggested.title
        : `Episode ${episodeNumber}: ${chosenItem?.title ?? suggested.title}`,
    );
    setAudioUrl(result.audioUrl);
    setTranscriptUrl(result.transcriptUrl);
    setFileSize(String(result.fileSizeBytes));
    setDuration(result.duration);
    setSubtitle(
      itemIndex === 0
        ? suggested.subtitle
        : chosenItem?.summary || suggested.subtitle,
    );
    setSummary(
      itemIndex === 0
        ? suggested.summary
        : chosenItem?.summary || result.classification.squasherSummary,
    );
    setSeoTitle(chosenItem?.title || suggested.seoTitle);
    setSeoDescription(
      itemIndex === 0
        ? suggested.seoDescription
        : (chosenItem?.summary || suggested.seoDescription).slice(0, 160),
    );
    setKeywordsText(
      (chosenItem?.tags?.length ? chosenItem.tags : suggested.keywords).join(
        ', ',
      ),
    );
    setBroadTopicChannel(
      chosenItem?.broadTopicChannel || suggested.broadTopicChannel,
    );
    setCreator(chosenItem?.creator || suggested.creator);
    setMediaType(chosenItem?.mediaType || suggested.mediaType);
    setBody(suggested.body);
    setDate(new Date().toISOString().replace(/\.\d{3}Z$/, 'Z'));
    setGuid(makeThreeChunkGuidClient());
    setEpisodeStatus(
      `Auto-populated from ${result.sanitizedFilename} (${chosenItem?.broadTopicChannel || suggested.broadTopicChannel}). Review fields and publish when ready.`,
    );

    if (switchToComposer) {
      setStudioMode('episode');
      onAnnounce('Switched to Episode Composer with ingested audio metadata');
    }
  };

  const handleApplyClassificationItem = (
    item: ExtractedMediaItem,
    squasherSummary: string,
    switchToComposer = true,
  ) => {
    setTitle(`Episode ${episodeNumber}: ${item.title}`);
    setSubtitle(item.summary);
    setSummary(squasherSummary || item.summary);
    setSeoTitle(item.title);
    setSeoDescription(item.summary.slice(0, 160));
    setKeywordsText(item.tags.join(', '));
    setBroadTopicChannel(item.broadTopicChannel);
    setCreator(item.creator);
    setMediaType(item.mediaType);
    setEpisodeStatus(
      `Applied "${item.title}" (${item.broadTopicChannel}) from Media Classification Pipeline.`,
    );
    if (switchToComposer) {
      setStudioMode('episode');
      onAnnounce(`Applied ${item.title} to Episode Composer`);
    }
  };

  const deriveTranscriptFromAudio = () => {
    const clean = audioUrl.trim();
    if (!clean) return;
    const baseName = clean.split('/').pop()?.replace(/\.[^.]+$/, '');
    if (baseName) {
      setTranscriptUrl(
        `https://pub-07726ae62cd8476aa3f863937841b23b.r2.dev/transcripts/${baseName}.vtt`,
      );
      onAnnounce('Derived WebVTT transcript URL from audio filename');
    }
  };

  const handleSaveEpisode = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) {
      setEpisodeStatus('Please enter an episode title before saving.');
      return;
    }

    setSavingEpisode(true);
    setEpisodeStatus(null);
    try {
      const payload = {
        title: title.trim(),
        season: Number(season) || 1,
        episodeNumber: Number(episodeNumber) || 1,
        date: date.trim(),
        guid: guid.trim() || makeThreeChunkGuidClient(),
        audioUrl: audioUrl.trim(),
        fileSize: fileSize.trim() || '0',
        duration: duration.trim() || '00:00:00',
        subtitle: subtitle.trim(),
        summary: summary.trim(),
        seoTitle: seoTitle.trim() || title.trim(),
        seoDescription: seoDescription.trim(),
        transcriptUrl: transcriptUrl.trim(),
        keywords: keywordsText
          .split(',')
          .map((k) => k.trim())
          .filter(Boolean),
        broadTopicChannel: broadTopicChannel.trim() || undefined,
        creator: creator.trim() || undefined,
        mediaType: mediaType.trim() || undefined,
        explicit,
        body,
      };

      const url = editingEpisode
        ? `/api/shows/${encodeURIComponent(editingEpisode.showSlug)}/episodes/${encodeURIComponent(editingEpisode.id)}`
        : `/api/shows/${encodeURIComponent(showSlug)}/episodes`;
      const method = editingEpisode ? 'PUT' : 'POST';

      const res = await fetch(url, {
        method,
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify(payload),
      });
      const data = (await res.json()) as EpisodeRecord & {error?: string};
      if (!res.ok) throw new Error(data.error || 'Could not save episode');

      await onCatalogMutated();
      const msg = editingEpisode
        ? `Saved changes to "${data.title}" and rebuilt RSS feed.`
        : `Published "${data.title}" to inputs/show/${data.showSlug}/ and rebuilt RSS feed.`;
      setEpisodeStatus(msg);
      onAnnounce(msg);
      onOpenEpisodeInBroadcast(data.showSlug, data.id);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Save failed';
      setEpisodeStatus(msg);
      onAnnounce(msg);
    } finally {
      setSavingEpisode(false);
    }
  };

  const handleDownloadDraftMarkdown = () => {
    const frontmatterLines = [
      '---',
      `title: "${title.replace(/"/g, '\\"')}"`,
      `date: "${date}"`,
      `guid: "${guid}"`,
      `audio_url: "${audioUrl}"`,
      `file_size: "${fileSize}"`,
      `duration: "${duration}"`,
      `season: ${season}`,
      `episode_number: ${episodeNumber}`,
      `episode_type: "full"`,
      `explicit: "${explicit ? 'yes' : 'no'}"`,
      `subtitle: "${subtitle.replace(/"/g, '\\"')}"`,
      `summary: "${summary.replace(/"/g, '\\"')}"`,
      `seo_title: "${(seoTitle || title).replace(/"/g, '\\"')}"`,
      `seo_description: "${seoDescription.replace(/"/g, '\\"')}"`,
      `transcript_url: "${transcriptUrl}"`,
      ...(broadTopicChannel.trim()
        ? [`broad_topic_channel: "${broadTopicChannel.replace(/"/g, '\\"')}"`]
        : []),
      ...(creator.trim()
        ? [`creator: "${creator.replace(/"/g, '\\"')}"`]
        : []),
      ...(mediaType.trim()
        ? [`media_type: "${mediaType.replace(/"/g, '\\"')}"`]
        : []),
      '---',
      '',
      body,
    ].join('\n');

    const blob = new Blob([frontmatterLines], {
      type: 'text/markdown;charset=utf-8',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `ep_${String(episodeNumber).padStart(2, '0')}.md`;
    a.click();
    URL.revokeObjectURL(url);
    onAnnounce('Downloaded episode Markdown file');
  };

  const handleSelectShowToEdit = (slug: string) => {
    setEditingShowSlug(slug);
    setShowStatus(null);
    if (slug === '__new__') {
      setShowTitle('');
      setShowDescription('');
      setShowAuthor('James Hood');
      setShowEmail('jameshood118@gmail.com');
      setShowImage(
        'https://pub-07726ae62cd8476aa3f863937841b23b.r2.dev/reports_from_the_node.png',
      );
      setShowLink('https://jameshood118.substack.com');
      setShowCategory('Technology');
      setShowSubcategory('Podcasting');
      setShowStartingSeason(1);
      return;
    }
    const found = shows.find((s) => s.slug === slug);
    if (found) {
      setShowTitle(found.title);
      setShowDescription(found.description);
      setShowAuthor(found.author);
      setShowEmail(found.email);
      setShowImage(found.image);
      setShowLink(found.link);
      setShowCategory(found.category);
      setShowSubcategory(found.subcategory);
    }
  };

  const handleSaveShow = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!showTitle.trim()) {
      setShowStatus('Show title is required.');
      return;
    }
    setSavingShow(true);
    setShowStatus(null);
    try {
      const isNew = editingShowSlug === '__new__';
      const url = isNew
        ? '/api/shows'
        : `/api/shows/${encodeURIComponent(editingShowSlug)}`;
      const method = isNew ? 'POST' : 'PUT';
      const res = await fetch(url, {
        method,
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({
          title: showTitle,
          description: showDescription,
          author: showAuthor,
          email: showEmail,
          image: showImage,
          link: showLink,
          category: showCategory,
          subcategory: showSubcategory,
          startingSeason: showStartingSeason,
        }),
      });
      const data = (await res.json()) as ShowRecord & {error?: string};
      if (!res.ok) throw new Error(data.error || 'Could not save show');

      await onCatalogMutated();
      const msg = isNew
        ? `Created show "${data.title}" at inputs/show/${data.slug}/show.yaml.`
        : `Updated show.yaml for "${data.title}" and rebuilt RSS feed.`;
      setShowStatus(msg);
      onAnnounce(msg);
      setEditingShowSlug(data.slug);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Show save failed';
      setShowStatus(msg);
      onAnnounce(msg);
    } finally {
      setSavingShow(false);
    }
  };

  return (
    <div className="space-y-8">
      <header className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div className="space-y-2 max-w-2xl">
          <p className="text-xs font-medium text-ink-muted">
            Gold Master Markdown Composer · Direct Repository Sync
          </p>
          <h1 className="font-serif text-3xl sm:text-4xl font-semibold text-ink">
            Broadcast Studio
          </h1>
          <p className="text-base text-ink-muted">
            Author or update Markdown episodes and show configurations. Saving
            writes valid YAML frontmatter and immediately rebuilds the show RSS
            2.0 XML feed.
          </p>
        </div>

        <div
          role="tablist"
          aria-label="Studio workspace mode"
          className="inline-flex flex-wrap items-center gap-1 p-1 bg-surface-muted brand-control self-start sm:self-auto"
        >
          <button
            type="button"
            role="tab"
            aria-selected={studioMode === 'ingest'}
            onClick={() => setStudioMode('ingest')}
            className={`min-h-[44px] px-4 py-1.5 text-sm font-medium transition-colors whitespace-nowrap ${
              studioMode === 'ingest'
                ? 'brand-tab-active font-semibold'
                : 'rounded-[var(--t-radius-control)] text-ink-muted hover:text-ink'
            }`}
          >
            Audio Ingest &amp; Classify
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={studioMode === 'episode'}
            onClick={() => setStudioMode('episode')}
            className={`min-h-[44px] px-4 py-1.5 text-sm font-medium transition-colors whitespace-nowrap ${
              studioMode === 'episode'
                ? 'brand-tab-active font-semibold'
                : 'rounded-[var(--t-radius-control)] text-ink-muted hover:text-ink'
            }`}
          >
            Episode Composer
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={studioMode === 'show'}
            onClick={() => setStudioMode('show')}
            className={`min-h-[44px] px-4 py-1.5 text-sm font-medium transition-colors whitespace-nowrap ${
              studioMode === 'show'
                ? 'brand-tab-active font-semibold'
                : 'rounded-[var(--t-radius-control)] text-ink-muted hover:text-ink'
            }`}
          >
            Show Directory
          </button>
        </div>
      </header>

      {studioMode === 'ingest' ? (
        <AudioIngestPanel
          shows={shows}
          selectedShowSlug={showSlug}
          season={season}
          episodeNumber={episodeNumber}
          onShowSlugChange={setShowSlug}
          onSeasonChange={setSeason}
          onEpisodeNumberChange={setEpisodeNumber}
          onApplyIngestResult={handleApplyIngestResult}
          onApplyClassificationItem={handleApplyClassificationItem}
          onAnnounce={onAnnounce}
        />
      ) : studioMode === 'episode' ? (
        <form
          onSubmit={handleSaveEpisode}
          className="brand-card p-6 sm:p-8 space-y-6"
        >
          <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-border-subtle">
            <div>
              <h2 className="font-serif text-xl font-semibold text-ink">
                {editingEpisode
                  ? `Editing: ${editingEpisode.title}`
                  : 'New Episode Transmission'}
              </h2>
              {editingEpisode && (
                <p className="font-mono text-xs text-ink-muted mt-0.5">
                  inputs/show/{editingEpisode.showSlug}/
                  {editingEpisode.relativePath}
                </p>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setStudioMode('ingest')}
                className="min-h-[44px] inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium brand-control bg-surface text-ink hover:bg-surface-hover whitespace-nowrap"
              >
                <Upload className="w-3.5 h-3.5" aria-hidden="true" />
                Upload &amp; Transcribe Audio
              </button>

              {editingEpisode && (
                <button
                  type="button"
                  onClick={() => resetForNewEpisode(editingEpisode.showSlug)}
                  className="min-h-[44px] inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium brand-control bg-surface text-ink hover:bg-surface-hover whitespace-nowrap"
                >
                  <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                  Switch to New Episode
                </button>
              )}
            </div>
          </div>

          {episodeStatus && (
            <div
              role="status"
              className="p-3.5 rounded-[var(--t-radius-control)] bg-surface-alt border border-border-subtle text-sm text-ink"
            >
              {episodeStatus}
            </div>
          )}

          {/* Primary Frontmatter Grid */}
          <div className="grid grid-cols-1 md:grid-cols-12 gap-5">
            <div className="md:col-span-4 space-y-1.5">
              <label
                htmlFor="ep-show"
                className="block text-xs font-semibold text-ink-muted"
              >
                Show
              </label>
              <select
                id="ep-show"
                disabled={Boolean(editingEpisode)}
                value={showSlug}
                onChange={(e) => setShowSlug(e.target.value)}
                className="w-full min-h-[44px] px-3 py-2 text-sm brand-input disabled:opacity-60"
              >
                {shows.map((s) => (
                  <option key={s.slug} value={s.slug}>
                    {s.title}
                  </option>
                ))}
              </select>
            </div>

            <div className="md:col-span-2 space-y-1.5">
              <label
                htmlFor="ep-season"
                className="block text-xs font-semibold text-ink-muted"
              >
                Season
              </label>
              <input
                id="ep-season"
                type="number"
                min={1}
                value={season}
                onChange={(e) => setSeason(Number(e.target.value) || 1)}
                className="w-full min-h-[44px] px-3 py-2 text-sm font-mono tabular-nums brand-input"
              />
            </div>

            <div className="md:col-span-2 space-y-1.5">
              <label
                htmlFor="ep-number"
                className="block text-xs font-semibold text-ink-muted"
              >
                Episode #
              </label>
              <input
                id="ep-number"
                type="number"
                min={1}
                value={episodeNumber}
                onChange={(e) => setEpisodeNumber(Number(e.target.value) || 1)}
                className="w-full min-h-[44px] px-3 py-2 text-sm font-mono tabular-nums brand-input"
              />
            </div>

            <div className="md:col-span-4 space-y-1.5">
              <label
                htmlFor="ep-date"
                className="block text-xs font-semibold text-ink-muted"
              >
                Publication Date (ISO-8601 UTC)
              </label>
              <input
                id="ep-date"
                type="text"
                value={date}
                onChange={(e) => setDate(e.target.value)}
                className="w-full min-h-[44px] px-3 py-2 text-sm font-mono tabular-nums brand-input"
              />
            </div>

            <div className="md:col-span-8 space-y-1.5">
              <label
                htmlFor="ep-title"
                className="block text-xs font-semibold text-ink-muted"
              >
                Episode Title
              </label>
              <input
                id="ep-title"
                type="text"
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Episode 21: Bare-Metal Distribution Mechanics"
                className="w-full min-h-[44px] px-3 py-2 text-sm brand-input placeholder:text-ink-muted/75"
              />
            </div>

            <div className="md:col-span-4 space-y-1.5">
              <label
                htmlFor="ep-guid"
                className="block text-xs font-semibold text-ink-muted"
              >
                3-Chunk GUID
              </label>
              <div className="flex gap-2">
                <input
                  id="ep-guid"
                  type="text"
                  value={guid}
                  onChange={(e) => setGuid(e.target.value)}
                  className="w-full min-h-[44px] px-3 py-2 text-sm font-mono brand-input"
                />
                <button
                  type="button"
                  onClick={() => setGuid(makeThreeChunkGuidClient())}
                  aria-label="Generate new 3-chunk GUID"
                  className="min-w-[44px] min-h-[44px] inline-flex items-center justify-center brand-control bg-surface text-ink hover:bg-surface-hover shrink-0"
                >
                  <RefreshCw className="w-4 h-4" aria-hidden="true" />
                </button>
              </div>
            </div>

            <div className="md:col-span-6 space-y-1.5">
              <label
                htmlFor="ep-audio"
                className="block text-xs font-semibold text-ink-muted"
              >
                Audio Enclosure URL (Cloudflare R2 M4A)
              </label>
              <input
                id="ep-audio"
                type="url"
                value={audioUrl}
                onChange={(e) => setAudioUrl(e.target.value)}
                className="w-full min-h-[44px] px-3 py-2 text-sm font-mono brand-input"
              />
            </div>

            <div className="md:col-span-3 space-y-1.5">
              <label
                htmlFor="ep-duration"
                className="block text-xs font-semibold text-ink-muted"
              >
                Duration (HH:MM:SS)
              </label>
              <input
                id="ep-duration"
                type="text"
                value={duration}
                onChange={(e) => setDuration(e.target.value)}
                className="w-full min-h-[44px] px-3 py-2 text-sm font-mono tabular-nums brand-input"
              />
            </div>

            <div className="md:col-span-3 space-y-1.5">
              <label
                htmlFor="ep-filesize"
                className="block text-xs font-semibold text-ink-muted"
              >
                File Size (Bytes)
              </label>
              <input
                id="ep-filesize"
                type="text"
                value={fileSize}
                onChange={(e) => setFileSize(e.target.value)}
                className="w-full min-h-[44px] px-3 py-2 text-sm font-mono tabular-nums brand-input"
              />
            </div>

            <div className="md:col-span-6 space-y-1.5">
              <label
                htmlFor="ep-subtitle"
                className="block text-xs font-semibold text-ink-muted"
              >
                Subtitle (Apple Podcasts)
              </label>
              <input
                id="ep-subtitle"
                type="text"
                value={subtitle}
                onChange={(e) => setSubtitle(e.target.value)}
                className="w-full min-h-[44px] px-3 py-2 text-sm brand-input"
              />
            </div>

            <div className="md:col-span-6 space-y-1.5">
              <div className="flex items-center justify-between">
                <label
                  htmlFor="ep-transcript"
                  className="block text-xs font-semibold text-ink-muted"
                >
                  Podcasting 2.0 WebVTT Transcript URL
                </label>
                <button
                  type="button"
                  onClick={deriveTranscriptFromAudio}
                  className="text-xs font-semibold text-accent-text hover:underline"
                >
                  Derive from audio URL
                </button>
              </div>
              <input
                id="ep-transcript"
                type="text"
                value={transcriptUrl}
                onChange={(e) => setTranscriptUrl(e.target.value)}
                className="w-full min-h-[44px] px-3 py-2 text-sm font-mono brand-input"
              />
            </div>

            <div className="md:col-span-6 space-y-1.5">
              <label
                htmlFor="ep-summary"
                className="block text-xs font-semibold text-ink-muted"
              >
                Episode Summary
              </label>
              <textarea
                id="ep-summary"
                rows={2}
                value={summary}
                onChange={(e) => setSummary(e.target.value)}
                className="w-full px-3 py-2 text-sm brand-input"
              />
            </div>

            <div className="md:col-span-6 space-y-1.5">
              <label
                htmlFor="ep-seo"
                className="block text-xs font-semibold text-ink-muted"
              >
                SEO Description &amp; Keywords (comma-separated below)
              </label>
              <input
                id="ep-seo"
                type="text"
                value={seoDescription}
                onChange={(e) => setSeoDescription(e.target.value)}
                placeholder="Concise search summary"
                className="w-full min-h-[44px] px-3 py-2 text-sm brand-input placeholder:text-ink-muted/75 mb-2"
              />
              <input
                id="ep-keywords"
                aria-label="Episode keywords"
                type="text"
                value={keywordsText}
                onChange={(e) => setKeywordsText(e.target.value)}
                placeholder="Systems Architecture, Podcasting 2.0, Bare Metal Custody"
                className="w-full min-h-[44px] px-3 py-1.5 text-xs font-mono brand-input placeholder:text-ink-muted/75"
              />
            </div>

            <div className="md:col-span-4 space-y-1.5">
              <label
                htmlFor="ep-channel"
                className="block text-xs font-semibold text-ink-muted"
              >
                Broad Topic Channel (Classifier)
              </label>
              <input
                id="ep-channel"
                type="text"
                value={broadTopicChannel}
                onChange={(e) => setBroadTopicChannel(e.target.value)}
                placeholder="Tech & Systems"
                className="w-full min-h-[44px] px-3 py-2 text-sm brand-input placeholder:text-ink-muted/75"
              />
            </div>

            <div className="md:col-span-4 space-y-1.5">
              <label
                htmlFor="ep-creator"
                className="block text-xs font-semibold text-ink-muted"
              >
                Creator
              </label>
              <input
                id="ep-creator"
                type="text"
                value={creator}
                onChange={(e) => setCreator(e.target.value)}
                placeholder="NotebookLM / James Hood"
                className="w-full min-h-[44px] px-3 py-2 text-sm brand-input placeholder:text-ink-muted/75"
              />
            </div>

            <div className="md:col-span-4 space-y-1.5">
              <label
                htmlFor="ep-media-type"
                className="block text-xs font-semibold text-ink-muted"
              >
                Media Type
              </label>
              <input
                id="ep-media-type"
                type="text"
                value={mediaType}
                onChange={(e) => setMediaType(e.target.value)}
                placeholder="Spoken - Audio Overview"
                className="w-full min-h-[44px] px-3 py-2 text-sm brand-input placeholder:text-ink-muted/75"
              />
            </div>
          </div>

          {/* Markdown Body */}
          <div className="space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label
                htmlFor="ep-body"
                className="block text-xs font-semibold text-ink-muted"
              >
                Show Notes Markdown Body (Gold Master Format)
              </label>
              <label className="inline-flex items-center gap-2 text-xs text-ink-muted cursor-pointer">
                <input
                  type="checkbox"
                  checked={explicit}
                  onChange={(e) => setExplicit(e.target.checked)}
                  className="w-4 h-4 accent-[var(--t-accent-text)]"
                />
                Mark explicit content
              </label>
            </div>
            <textarea
              id="ep-body"
              rows={14}
              value={body}
              onChange={(e) => setBody(e.target.value)}
              className="w-full p-4 text-sm font-mono leading-relaxed brand-input"
            />
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-4 border-t border-border-subtle">
            <button
              type="button"
              onClick={handleDownloadDraftMarkdown}
              className="min-h-[44px] inline-flex items-center gap-2 px-4 py-2 text-sm font-medium brand-control bg-surface text-ink hover:bg-surface-hover whitespace-nowrap"
            >
              <Download className="w-4 h-4" aria-hidden="true" />
              Export .md File
            </button>

            <button
              type="submit"
              disabled={savingEpisode}
              className="min-h-[44px] inline-flex items-center gap-2 px-5 py-2 text-sm font-semibold brand-btn-accent disabled:opacity-50 whitespace-nowrap"
            >
              <Save className="w-4 h-4" aria-hidden="true" />
              {savingEpisode
                ? 'Saving & Building RSS...'
                : editingEpisode
                  ? 'Save Episode & Rebuild RSS'
                  : 'Publish Episode & Rebuild RSS'}
            </button>
          </div>
        </form>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
          {/* Show selector sidebar */}
          <div className="lg:col-span-4 brand-card overflow-hidden divide-y divide-border-subtle">
            <button
              type="button"
              onClick={() => handleSelectShowToEdit('__new__')}
              className={`w-full text-left p-4 flex items-center gap-2 text-sm font-semibold transition-colors ${
                editingShowSlug === '__new__'
                  ? 'bg-surface-muted text-accent-text'
                  : 'text-ink hover:bg-surface-hover/60'
              }`}
            >
              <Plus className="w-4 h-4" aria-hidden="true" />
              Create New Show
            </button>
            {shows.map((s) => (
              <button
                key={s.slug}
                type="button"
                onClick={() => handleSelectShowToEdit(s.slug)}
                className={`w-full text-left p-4 transition-colors ${
                  editingShowSlug === s.slug
                    ? 'bg-surface-muted'
                    : 'hover:bg-surface-hover/60'
                }`}
              >
                <p className="text-sm font-semibold text-ink">{s.title}</p>
                <p className="font-mono text-xs text-ink-muted">
                  {s.slug} · {s.episodeCount} episodes
                </p>
              </button>
            ))}
          </div>

          {/* Show YAML Form */}
          <form
            onSubmit={handleSaveShow}
            className="lg:col-span-8 brand-card p-6 sm:p-8 space-y-5"
          >
            <h2 className="font-serif text-xl font-semibold text-ink">
              {editingShowSlug === '__new__'
                ? 'Provision New Show (show.yaml)'
                : `Edit show.yaml — ${editingShowSlug}`}
            </h2>

            {showStatus && (
              <div
                role="status"
                className="p-3.5 rounded-[var(--t-radius-control)] bg-surface-alt border border-border-subtle text-sm text-ink"
              >
                {showStatus}
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="sm:col-span-2 space-y-1.5">
                <label
                  htmlFor="show-title"
                  className="block text-xs font-semibold text-ink-muted"
                >
                  Show Title
                </label>
                <input
                  id="show-title"
                  type="text"
                  required
                  value={showTitle}
                  onChange={(e) => setShowTitle(e.target.value)}
                  placeholder="The Sovereign Pilot"
                  className="w-full min-h-[44px] px-3 py-2 text-sm brand-input placeholder:text-ink-muted/75"
                />
              </div>

              <div className="sm:col-span-2 space-y-1.5">
                <label
                  htmlFor="show-desc"
                  className="block text-xs font-semibold text-ink-muted"
                >
                  Description
                </label>
                <textarea
                  id="show-desc"
                  rows={3}
                  value={showDescription}
                  onChange={(e) => setShowDescription(e.target.value)}
                  className="w-full px-3 py-2 text-sm brand-input"
                />
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="show-author"
                  className="block text-xs font-semibold text-ink-muted"
                >
                  Author / Host
                </label>
                <input
                  id="show-author"
                  type="text"
                  value={showAuthor}
                  onChange={(e) => setShowAuthor(e.target.value)}
                  className="w-full min-h-[44px] px-3 py-2 text-sm brand-input"
                />
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="show-email"
                  className="block text-xs font-semibold text-ink-muted"
                >
                  Owner Email (iTunes RSS)
                </label>
                <input
                  id="show-email"
                  type="email"
                  value={showEmail}
                  onChange={(e) => setShowEmail(e.target.value)}
                  className="w-full min-h-[44px] px-3 py-2 text-sm brand-input"
                />
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="show-category"
                  className="block text-xs font-semibold text-ink-muted"
                >
                  Apple Category
                </label>
                <input
                  id="show-category"
                  type="text"
                  value={showCategory}
                  onChange={(e) => setShowCategory(e.target.value)}
                  className="w-full min-h-[44px] px-3 py-2 text-sm brand-input"
                />
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="show-subcategory"
                  className="block text-xs font-semibold text-ink-muted"
                >
                  Subcategory (Optional)
                </label>
                <input
                  id="show-subcategory"
                  type="text"
                  value={showSubcategory}
                  onChange={(e) => setShowSubcategory(e.target.value)}
                  className="w-full min-h-[44px] px-3 py-2 text-sm brand-input"
                />
              </div>

              <div className="sm:col-span-2 space-y-1.5">
                <label
                  htmlFor="show-link"
                  className="block text-xs font-semibold text-ink-muted"
                >
                  Show Website / Substack Link
                </label>
                <input
                  id="show-link"
                  type="url"
                  value={showLink}
                  onChange={(e) => setShowLink(e.target.value)}
                  className="w-full min-h-[44px] px-3 py-2 text-sm font-mono brand-input"
                />
              </div>

              <div className="sm:col-span-2 space-y-1.5">
                <label
                  htmlFor="show-image"
                  className="block text-xs font-semibold text-ink-muted"
                >
                  RSS Cover Artwork URL (1400–3000px PNG/JPG)
                </label>
                <input
                  id="show-image"
                  type="url"
                  value={showImage}
                  onChange={(e) => setShowImage(e.target.value)}
                  className="w-full min-h-[44px] px-3 py-2 text-sm font-mono brand-input"
                />
              </div>

              {editingShowSlug === '__new__' && (
                <div className="space-y-1.5">
                  <label
                    htmlFor="show-start-season"
                    className="block text-xs font-semibold text-ink-muted"
                  >
                    Starting Season
                  </label>
                  <input
                    id="show-start-season"
                    type="number"
                    min={1}
                    value={showStartingSeason}
                    onChange={(e) =>
                      setShowStartingSeason(Number(e.target.value) || 1)
                    }
                    className="w-full min-h-[44px] px-3 py-2 text-sm font-mono tabular-nums brand-input"
                  />
                </div>
              )}
            </div>

            <div className="pt-4 border-t border-border-subtle flex justify-end">
              <button
                type="submit"
                disabled={savingShow}
                className="min-h-[44px] inline-flex items-center gap-2 px-5 py-2 text-sm font-semibold brand-btn-accent disabled:opacity-50 whitespace-nowrap"
              >
                <Save className="w-4 h-4" aria-hidden="true" />
                {savingShow
                  ? 'Saving show.yaml...'
                  : editingShowSlug === '__new__'
                    ? 'Create Show'
                    : 'Save Show Settings'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
