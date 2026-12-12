import {useEffect, useState} from 'react';
import {
  CheckCircle2,
  Download,
  ExternalLink,
  GitBranch,
  Loader2,
  RefreshCw,
  UploadCloud,
} from 'lucide-react';
import type {
  GitHubDiffResult,
  GitHubPushResult,
  GitHubSyncStatus,
} from '../types/podcast';

interface GitHubSyncCardProps {
  onAnnounce: (msg: string) => void;
}

export function GitHubSyncCard({onAnnounce}: GitHubSyncCardProps) {
  const [status, setStatus] = useState<GitHubSyncStatus | null>(null);
  const [diff, setDiff] = useState<GitHubDiffResult | null>(null);
  const [loadingDiff, setLoadingDiff] = useState(false);
  const [pushing, setPushing] = useState(false);
  const [commitMessage, setCommitMessage] = useState('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [pushResult, setPushResult] = useState<GitHubPushResult | null>(null);
  const [showFileList, setShowFileList] = useState(false);

  const loadStatusAndDiff = async (announceResult = false) => {
    setLoadingDiff(true);
    setErrorMsg(null);
    try {
      const [statusRes, diffRes] = await Promise.all([
        fetch('/api/github/status'),
        fetch('/api/github/diff'),
      ]);
      if (statusRes.ok) {
        const s = (await statusRes.json()) as GitHubSyncStatus;
        setStatus(s);
      }
      const d = (await diffRes.json()) as GitHubDiffResult & {error?: string};
      if (!diffRes.ok) {
        throw new Error(d.error || 'Could not inspect remote GitHub repository.');
      }
      setDiff(d);
      if (announceResult) {
        onAnnounce(
          `Compared against ${d.owner}/${d.repo} (${d.branch}): ${d.totalChanges} pending file changes.`,
        );
      }
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : 'Unable to check GitHub diff.';
      setErrorMsg(msg);
      if (announceResult) onAnnounce(msg);
    } finally {
      setLoadingDiff(false);
    }
  };

  useEffect(() => {
    void loadStatusAndDiff(false);
  }, []);

  const handlePush = async (e: React.FormEvent) => {
    e.preventDefault();
    setPushing(true);
    setErrorMsg(null);
    setPushResult(null);
    onAnnounce('Pushing updated podcast catalog and RSS feeds to GitHub.');

    try {
      const res = await fetch('/api/github/push', {
        method: 'POST',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({
          commitMessage: commitMessage.trim() || undefined,
        }),
      });
      const data = (await res.json()) as GitHubPushResult & {error?: string};
      if (!res.ok) {
        throw new Error(data.error || 'GitHub push failed.');
      }
      setPushResult(data);
      setCommitMessage('');
      onAnnounce(
        `Pushed commit ${data.commitSha.slice(0, 7)} to ${data.owner}/${data.repo} (${data.branch}).`,
      );
      await loadStatusAndDiff(false);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'GitHub push failed.';
      setErrorMsg(msg);
      onAnnounce(msg);
    } finally {
      setPushing(false);
    }
  };

  const repoDisplay = status
    ? `${status.owner}/${status.repo}`
    : 'jameshood118/feral-podcast';
  const repoHref = status?.repoUrl || 'https://github.com/jameshood118/feral-podcast';

  return (
    <section
      aria-labelledby="github-sync-heading"
      className="brand-card p-6 space-y-5"
    >
      <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-4 pb-4 border-b border-border-subtle">
        <div className="space-y-1.5 max-w-2xl">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1 font-mono text-xs text-ink-muted">
            <GitBranch className="w-3.5 h-3.5" aria-hidden="true" />
            <a
              href={repoHref}
              target="_blank"
              rel="noopener noreferrer"
              className="text-accent-text font-semibold hover:underline inline-flex items-center gap-1"
            >
              {repoDisplay}
              <ExternalLink className="w-3 h-3" aria-hidden="true" />
            </a>
            {diff && (
              <>
                <span aria-hidden="true">·</span>
                <span>Branch: {diff.branch}</span>
                <span aria-hidden="true">·</span>
                <span>HEAD {diff.headSha.slice(0, 7)}</span>
              </>
            )}
          </div>
          <h2
            id="github-sync-heading"
            className="font-serif text-xl font-semibold text-ink"
          >
            GitHub Repository Sync
          </h2>
          <p className="text-sm text-ink-muted">
            Pushes your managed Markdown episodes, archived folders, compiled
            active/archive RSS XML feeds, and README directly to{' '}
            <span className="font-mono text-xs">{repoDisplay}</span> while
            leaving scripts, workflows, and audio binaries untouched.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            disabled={loadingDiff || pushing}
            onClick={() => void loadStatusAndDiff(true)}
            className="min-h-[44px] inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium brand-control bg-surface text-ink hover:bg-surface-hover disabled:opacity-50 whitespace-nowrap"
          >
            <RefreshCw
              className={`w-3.5 h-3.5 ${loadingDiff ? 'animate-spin' : ''}`}
              aria-hidden="true"
            />
            {loadingDiff ? 'Checking Diff...' : 'Refresh Diff'}
          </button>

          <a
            href="/api/github/export"
            download="feral-podcast-sync.tar.gz"
            className="min-h-[44px] inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium brand-control bg-surface text-ink hover:bg-surface-hover whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" aria-hidden="true" />
            Download Sync .tar.gz
          </a>
        </div>
      </div>

      {/* Readiness & Diff Summary */}
      <div className="space-y-3">
        {status && (
          <p className="font-mono text-xs text-ink-muted">
            Push Authorization:{' '}
            <strong className="text-ink">
              {status.tokenConfigured
                ? 'Ready (GITHUB_TOKEN active on server)'
                : 'Read-only diff mode — add GITHUB_TOKEN (Contents: Read & Write) in Settings > Secrets to push directly'}
            </strong>
          </p>
        )}

        {diff && (
          <div className="flex flex-wrap items-center justify-between gap-3 p-4 rounded-[var(--t-radius-control)] bg-surface-alt border border-border-subtle">
            <p className="font-mono text-xs tabular-nums text-ink flex flex-wrap items-center gap-x-2 gap-y-1">
              <span className="font-semibold">
                {diff.totalChanges} pending change
                {diff.totalChanges === 1 ? '' : 's'}
              </span>
              <span aria-hidden="true">·</span>
              <span className="text-status-ok font-semibold">
                +{diff.added.length} added
              </span>
              <span aria-hidden="true">·</span>
              <span className="text-status-warn font-semibold">
                ~{diff.modified.length} modified
              </span>
              <span aria-hidden="true">·</span>
              <span className="text-status-err font-semibold">
                -{diff.deleted.length} moved/removed
              </span>
              <span aria-hidden="true">·</span>
              <span className="text-ink-muted">
                {diff.unchangedCount} unchanged
              </span>
            </p>

            {diff.totalChanges > 0 && (
              <button
                type="button"
                onClick={() => setShowFileList((prev) => !prev)}
                aria-expanded={showFileList}
                className="text-xs font-semibold text-accent-text hover:underline whitespace-nowrap"
              >
                {showFileList ? 'Hide file list' : 'Inspect changed files'}
              </button>
            )}
          </div>
        )}

        {showFileList && diff && diff.totalChanges > 0 && (
          <div className="max-h-64 overflow-y-auto border border-border-subtle rounded-[var(--t-radius-control)] divide-y divide-border-subtle font-mono text-xs bg-surface-alt">
            {[...diff.added, ...diff.modified, ...diff.deleted].map((entry) => (
              <div
                key={`${entry.status}-${entry.path}`}
                className="px-3.5 py-2 flex items-center justify-between gap-3"
              >
                <span className="truncate text-ink">
                  <span
                    className={`inline-block w-16 font-semibold uppercase ${
                      entry.status === 'added'
                        ? 'text-status-ok'
                        : entry.status === 'modified'
                          ? 'text-status-warn'
                          : 'text-status-err'
                    }`}
                  >
                    {entry.status === 'deleted' ? 'moved' : entry.status}
                  </span>
                  {entry.path}
                </span>
                <span className="tabular-nums text-ink-muted shrink-0">
                  {(entry.byteSize / 1024).toFixed(1)} KB
                </span>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Commit & Push Form */}
      <form
        onSubmit={handlePush}
        className="flex flex-col sm:flex-row sm:items-end gap-3 pt-1"
      >
        <div className="flex-1 space-y-1.5">
          <label
            htmlFor="github-commit-msg"
            className="block text-xs font-semibold text-ink-muted"
          >
            Commit Message (Optional)
          </label>
          <input
            id="github-commit-msg"
            type="text"
            maxLength={200}
            value={commitMessage}
            onChange={(e) => setCommitMessage(e.target.value)}
            placeholder="Archive legacy episodes and rebuild active + archive RSS XML feeds"
            className="w-full min-h-[44px] px-3 py-2 text-sm brand-input placeholder:text-ink-muted/75"
          />
        </div>

        <button
          type="submit"
          disabled={
            pushing ||
            loadingDiff ||
            !status?.tokenConfigured ||
            (diff !== null && diff.totalChanges === 0)
          }
          className="min-h-[44px] inline-flex items-center justify-center gap-2 px-5 py-2 text-sm font-semibold brand-btn-accent disabled:opacity-50 whitespace-nowrap"
        >
          {pushing ? (
            <>
              <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
              Pushing to GitHub...
            </>
          ) : (
            <>
              <UploadCloud className="w-4 h-4" aria-hidden="true" />
              Push Changes to GitHub
            </>
          )}
        </button>
      </form>

      {pushResult && (
        <div
          role="status"
          className="p-4 rounded-[var(--t-radius-control)] bg-surface-alt border border-border-subtle text-sm text-ink flex flex-wrap items-center justify-between gap-3"
        >
          <div className="flex items-start gap-2.5">
            <CheckCircle2
              className="w-4 h-4 mt-0.5 shrink-0 text-status-ok"
              aria-hidden="true"
            />
            <div>
              <p className="font-semibold">
                Pushed commit {pushResult.commitSha.slice(0, 7)} to{' '}
                {pushResult.owner}/{pushResult.repo} ({pushResult.branch})
              </p>
              <p className="text-xs font-mono text-ink-muted">
                +{pushResult.addedCount} added · ~{pushResult.modifiedCount}{' '}
                modified · -{pushResult.deletedCount} moved/removed
              </p>
            </div>
          </div>
          <a
            href={pushResult.commitUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="text-xs font-semibold text-accent-text hover:underline inline-flex items-center gap-1 whitespace-nowrap"
          >
            View Commit on GitHub
            <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
          </a>
        </div>
      )}

      {errorMsg && (
        <div
          role="alert"
          className="p-4 rounded-[var(--t-radius-control)] border-2 border-status-err bg-surface-alt text-sm font-medium text-status-err"
        >
          {errorMsg}
        </div>
      )}
    </section>
  );
}
