import {useEffect, useRef, useState} from 'react';
import {
  Copy,
  Check,
  ExternalLink,
  Pause,
  Play,
  RotateCcw,
  RotateCw,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import type {EpisodeRecord} from '../types/podcast';
import {formatDurationClock} from '../lib/artwork';
import {ShowCover} from './ShowCover';

interface AudioDeckProps {
  episode: EpisodeRecord | null;
  seekRequest: {seconds: number; nonce: number} | null;
  onClose: () => void;
  onAnnounce: (message: string) => void;
}

const SPEED_OPTIONS = [1, 1.25, 1.5, 2];

export function AudioDeck({
  episode,
  seekRequest,
  onClose,
  onAnnounce,
}: AudioDeckProps) {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [playbackRate, setPlaybackRate] = useState(1);
  const [muted, setMuted] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [copiedUrl, setCopiedUrl] = useState(false);

  useEffect(() => {
    setErrorMessage(null);
    setCurrentTime(0);
    setDuration(episode?.durationSeconds ?? 0);
    setIsPlaying(false);

    const el = audioRef.current;
    if (!el || !episode) return;
    if (!episode.audioUrl || episode.audioUrl.includes('[')) {
      setErrorMessage('This episode does not have a valid audio enclosure URL yet.');
      return;
    }

    el.load();
    el.playbackRate = playbackRate;
    const playPromise = el.play();
    if (playPromise) {
      playPromise
        .then(() => {
          setIsPlaying(true);
          onAnnounce(`Playing ${episode.title}`);
        })
        .catch(() => {
          setIsPlaying(false);
        });
    }
  }, [episode?.id]);

  useEffect(() => {
    const el = audioRef.current;
    if (!el || !seekRequest || !episode) return;
    const target = Math.max(0, seekRequest.seconds);
    const applySeek = () => {
      try {
        el.currentTime = target;
        setCurrentTime(target);
        const p = el.play();
        if (p) {
          p.then(() => setIsPlaying(true)).catch(() => {});
        }
        onAnnounce(`Jumped to ${formatDurationClock(target)}`);
      } catch {
        // Ignore seek errors before metadata loads
      }
    };

    if (el.readyState >= 1) {
      applySeek();
    } else {
      const onLoaded = () => {
        applySeek();
        el.removeEventListener('loadedmetadata', onLoaded);
      };
      el.addEventListener('loadedmetadata', onLoaded);
      return () => el.removeEventListener('loadedmetadata', onLoaded);
    }
  }, [seekRequest?.nonce]);

  if (!episode) return null;

  const togglePlay = () => {
    const el = audioRef.current;
    if (!el) return;
    if (isPlaying) {
      el.pause();
      setIsPlaying(false);
      onAnnounce(`Paused ${episode.title}`);
    } else {
      setErrorMessage(null);
      el.play()
        .then(() => {
          setIsPlaying(true);
          onAnnounce(`Resumed ${episode.title}`);
        })
        .catch(() => {
          setErrorMessage(
            'Browser could not stream the remote M4A file directly. Copy or open the enclosure URL.',
          );
        });
    }
  };

  const skipBy = (delta: number) => {
    const el = audioRef.current;
    if (!el) return;
    const next = Math.max(0, Math.min(duration || el.duration || 0, el.currentTime + delta));
    el.currentTime = next;
    setCurrentTime(next);
  };

  const cycleSpeed = () => {
    const idx = SPEED_OPTIONS.indexOf(playbackRate);
    const next = SPEED_OPTIONS[(idx + 1) % SPEED_OPTIONS.length];
    setPlaybackRate(next);
    if (audioRef.current) {
      audioRef.current.playbackRate = next;
    }
    onAnnounce(`Playback speed set to ${next}x`);
  };

  const toggleMute = () => {
    const next = !muted;
    setMuted(next);
    if (audioRef.current) {
      audioRef.current.muted = next;
    }
  };

  const handleCopyAudioUrl = async () => {
    if (!episode.audioUrl) return;
    try {
      await navigator.clipboard.writeText(episode.audioUrl);
      setCopiedUrl(true);
      onAnnounce('Copied audio enclosure URL to clipboard');
      setTimeout(() => setCopiedUrl(false), 2000);
    } catch {
      onAnnounce('Unable to copy audio URL');
    }
  };

  const effectiveDuration = duration > 0 ? duration : episode.durationSeconds || 1;

  return (
    <aside
      aria-label="Audio broadcast player"
      className="fixed bottom-0 inset-x-0 z-40 bg-surface/95 backdrop-blur-sm border-t-2 border-border-main text-ink"
    >
      <audio
        ref={audioRef}
        src={episode.audioUrl}
        preload="metadata"
        onTimeUpdate={(e) => setCurrentTime(e.currentTarget.currentTime)}
        onLoadedMetadata={(e) => {
          if (Number.isFinite(e.currentTarget.duration) && e.currentTarget.duration > 0) {
            setDuration(e.currentTarget.duration);
          }
        }}
        onEnded={() => {
          setIsPlaying(false);
          onAnnounce(`Finished ${episode.title}`);
        }}
        onError={() => {
          setIsPlaying(false);
          setErrorMessage(
            'Stream blocked or unreachable in this preview. Copy the Cloudflare R2 enclosure URL below.',
          );
        }}
      />

      <div className="max-w-7xl mx-auto px-4 sm:px-6 py-2.5 flex flex-col gap-2">
        <div className="flex items-center justify-between gap-4">
          {/* Track identity */}
          <div className="flex items-center gap-3 min-w-0 flex-1">
            <ShowCover
              slug={episode.showSlug}
              title={episode.showTitle}
              className="w-10 h-10 brand-control shrink-0 overflow-hidden"
            />
            <div className="min-w-0">
              <p className="text-sm font-semibold truncate">{episode.title}</p>
              <p className="text-xs text-ink-muted truncate">
                {episode.showTitle}
                <span aria-hidden="true"> · </span>
                <span className="font-mono tabular-nums">
                  S{String(episode.season).padStart(2, '0')}E
                  {String(episode.episodeNumber).padStart(2, '0')}
                </span>
              </p>
            </div>
          </div>

          {/* Primary transport controls (44px+ accessible targets) */}
          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              onClick={() => skipBy(-15)}
              aria-label="Rewind 15 seconds"
              className="w-11 h-11 inline-flex items-center justify-center rounded-md text-ink-muted hover:text-ink hover:bg-surface-hover transition-colors"
            >
              <RotateCcw className="w-4 h-4" aria-hidden="true" />
            </button>

            <button
              type="button"
              onClick={togglePlay}
              aria-label={isPlaying ? 'Pause episode' : 'Play episode'}
              className="w-11 h-11 inline-flex items-center justify-center brand-btn-accent transition-colors"
            >
              {isPlaying ? (
                <Pause className="w-4 h-4" aria-hidden="true" />
              ) : (
                <Play className="w-4 h-4 ml-0.5" aria-hidden="true" />
              )}
            </button>

            <button
              type="button"
              onClick={() => skipBy(30)}
              aria-label="Skip forward 30 seconds"
              className="w-11 h-11 inline-flex items-center justify-center rounded-md text-ink-muted hover:text-ink hover:bg-surface-hover transition-colors"
            >
              <RotateCw className="w-4 h-4" aria-hidden="true" />
            </button>
          </div>

          {/* Scrubber on desktop */}
          <div className="hidden md:flex items-center gap-3 flex-1 max-w-md">
            <span className="font-mono text-xs tabular-nums text-ink-muted w-14 text-right shrink-0">
              {formatDurationClock(currentTime)}
            </span>
            <input
              type="range"
              min={0}
              max={effectiveDuration}
              step={1}
              value={Math.min(currentTime, effectiveDuration)}
              aria-label="Audio playback progress"
              aria-valuetext={`${formatDurationClock(currentTime)} of ${formatDurationClock(effectiveDuration)}`}
              onChange={(e) => {
                const next = Number(e.target.value);
                setCurrentTime(next);
                if (audioRef.current) {
                  audioRef.current.currentTime = next;
                }
              }}
              className="w-full h-1.5 accent-accent-text cursor-pointer"
            />
            <span className="font-mono text-xs tabular-nums text-ink-muted w-14 shrink-0">
              {formatDurationClock(effectiveDuration)}
            </span>
          </div>

          {/* Speed, Mute, Close */}
          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              onClick={cycleSpeed}
              aria-label={`Playback speed ${playbackRate}x. Click to change.`}
              className="h-11 px-2.5 font-mono text-xs tabular-nums rounded-md text-ink-muted hover:text-ink hover:bg-surface-hover transition-colors whitespace-nowrap"
            >
              {playbackRate}x
            </button>
            <button
              type="button"
              onClick={toggleMute}
              aria-label={muted ? 'Unmute audio' : 'Mute audio'}
              className="hidden sm:inline-flex w-11 h-11 items-center justify-center rounded-md text-ink-muted hover:text-ink hover:bg-surface-hover transition-colors"
            >
              {muted ? (
                <VolumeX className="w-4 h-4" aria-hidden="true" />
              ) : (
                <Volume2 className="w-4 h-4" aria-hidden="true" />
              )}
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close audio player"
              className="w-11 h-11 inline-flex items-center justify-center rounded-md text-ink-muted hover:text-ink hover:bg-surface-hover transition-colors"
            >
              <X className="w-4 h-4" aria-hidden="true" />
            </button>
          </div>
        </div>

        {errorMessage && (
          <div
            role="alert"
            className="flex flex-wrap items-center justify-between gap-2 text-xs text-status-err pt-1 border-t border-border-subtle"
          >
            <span>{errorMessage}</span>
            {episode.audioUrl && (
              <div className="flex items-center gap-3 shrink-0">
                <button
                  type="button"
                  onClick={handleCopyAudioUrl}
                  className="inline-flex items-center gap-1 font-medium underline underline-offset-2 whitespace-nowrap"
                >
                  {copiedUrl ? (
                    <>
                      <Check className="w-3.5 h-3.5" aria-hidden="true" />
                      Copied URL
                    </>
                  ) : (
                    <>
                      <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                      Copy M4A URL
                    </>
                  )}
                </button>
                <a
                  href={episode.audioUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 font-medium underline underline-offset-2 whitespace-nowrap"
                >
                  Open audio
                  <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
                </a>
              </div>
            )}
          </div>
        )}
      </div>
    </aside>
  );
}
