import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import type {
  GitHubDiffEntry,
  GitHubDiffResult,
  GitHubPushResult,
  GitHubSyncStatus,
} from '../src/types/podcast.ts';

const GITHUB_API_BASE = 'https://api.github.com';
const DEFAULT_GITHUB_REPO = 'jameshood118/feral-podcast';
const DATA_REPO_ROOT = process.env.FERAL_REPO_ROOT ? path.resolve(process.env.FERAL_REPO_ROOT) : path.resolve(process.cwd(), '..');

const MANAGED_ROOT_FILES = new Set([
  'README.md',
  'context.xml',
  'patch_notes.xml',
  'ep_00_template.md',
  'show.yml',
]);

const MANAGED_DIR_PREFIXES = ['inputs/', 'outputs/'];

const BLOCKED_EXTENSIONS = new Set([
  '.m4a',
  '.mp3',
  '.wav',
  '.ogg',
  '.webm',
  '.aac',
  '.flac',
  '.mp4',
  '.mov',
  '.zip',
  '.gz',
]);

const ALLOWED_TEXT_EXTENSIONS = new Set([
  '.md',
  '.xml',
  '.yaml',
  '.yml',
  '.txt',
  '.json',
]);

function parseRepoTarget(): {
  owner: string;
  repo: string;
  branchOverride: string | null;
  repoUrl: string;
  token: string;
} {
  const rawSlug = (
    process.env.GITHUB_REPO?.trim() || DEFAULT_GITHUB_REPO
  ).replace(/^https?:\/\/github\.com\//i, '').replace(/\.git$/i, '');

  const parts = rawSlug.split('/').filter(Boolean);
  const owner = parts[0] || 'jameshood118';
  const repo = parts[1] || 'feral-podcast';

  if (!/^[a-zA-Z0-9._-]+$/.test(owner) || !/^[a-zA-Z0-9._-]+$/.test(repo)) {
    throw new Error(
      'Invalid GITHUB_REPO configuration. Expected "owner/repo" format.',
    );
  }

  const branchRaw = process.env.GITHUB_BRANCH?.trim() || '';
  if (branchRaw && !/^[a-zA-Z0-9._/-]+$/.test(branchRaw)) {
    throw new Error('Invalid GITHUB_BRANCH name.');
  }

  return {
    owner,
    repo,
    branchOverride: branchRaw || null,
    repoUrl: `https://github.com/${owner}/${repo}`,
    token: process.env.GITHUB_TOKEN?.trim() || '',
  };
}

export function getGitHubSyncStatus(): GitHubSyncStatus {
  const target = parseRepoTarget();
  return {
    owner: target.owner,
    repo: target.repo,
    branch: target.branchOverride,
    repoUrl: target.repoUrl,
    tokenConfigured: Boolean(target.token),
  };
}

function computeGitBlobSha(buffer: Buffer): string {
  const header = Buffer.from(`blob ${buffer.byteLength}\0`, 'utf-8');
  return crypto.createHash('sha1').update(header).update(buffer).digest('hex');
}

function isManagedPath(relPosix: string): boolean {
  if (MANAGED_ROOT_FILES.has(relPosix)) return true;
  return MANAGED_DIR_PREFIXES.some((prefix) => relPosix.startsWith(prefix));
}

function collectLocalManagedFiles(): Map<
  string,
  {content: Buffer; sha: string; byteSize: number}
> {
  const files = new Map<
    string,
    {content: Buffer; sha: string; byteSize: number}
  >();
  if (!fs.existsSync(DATA_REPO_ROOT)) {
    return files;
  }

  const visit = (currentDir: string) => {
    const entries = fs.readdirSync(currentDir, {withFileTypes: true});
    for (const entry of entries) {
      if (
        entry.name === '.git' ||
        entry.name === 'node_modules' ||
        entry.name.startsWith('.env')
      ) {
        continue;
      }
      const fullPath = path.resolve(currentDir, entry.name);
      if (!fullPath.startsWith(DATA_REPO_ROOT + path.sep)) {
        continue;
      }

      if (entry.isDirectory()) {
        const relDir =
          path.relative(DATA_REPO_ROOT, fullPath).split(path.sep).join('/') +
          '/';
        if (
          relDir === 'inputs/' ||
          relDir === 'outputs/' ||
          relDir.startsWith('inputs/') ||
          relDir.startsWith('outputs/')
        ) {
          visit(fullPath);
        }
        continue;
      }

      if (!entry.isFile()) continue;
      const relPosix = path
        .relative(DATA_REPO_ROOT, fullPath)
        .split(path.sep)
        .join('/');
      if (!isManagedPath(relPosix)) continue;

      const ext = path.extname(entry.name).toLowerCase();
      if (BLOCKED_EXTENSIONS.has(ext) || !ALLOWED_TEXT_EXTENSIONS.has(ext)) {
        continue;
      }

      const content = fs.readFileSync(fullPath);
      files.set(relPosix, {
        content,
        sha: computeGitBlobSha(content),
        byteSize: content.byteLength,
      });
    }
  };

  visit(DATA_REPO_ROOT);
  return files;
}

async function githubRequest<T>(
  apiPath: string,
  options: {
    method?: 'GET' | 'POST' | 'PATCH';
    token?: string;
    body?: unknown;
  } = {},
): Promise<T> {
  const headers: Record<string, string> = {
    Accept: 'application/vnd.github+json',
    'User-Agent': 'feral-podcast-studio',
    'X-GitHub-Api-Version': '2022-11-28',
  };
  if (options.token) {
    headers.Authorization = `Bearer ${options.token}`;
  }
  if (options.body !== undefined) {
    headers['Content-Type'] = 'application/json';
  }

  const res = await fetch(`${GITHUB_API_BASE}${apiPath}`, {
    method: options.method || 'GET',
    headers,
    body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
  });

  const text = await res.text();
  let parsed: unknown = {};
  if (text) {
    try {
      parsed = JSON.parse(text);
    } catch {
      parsed = {message: text};
    }
  }

  if (!res.ok) {
    const errMsg =
      typeof (parsed as {message?: unknown})?.message === 'string'
        ? (parsed as {message: string}).message
        : `GitHub API returned HTTP ${res.status}`;
    if (res.status === 401) {
      throw new Error(
        `GitHub authentication failed (${errMsg}). Verify GITHUB_TOKEN in Settings > Secrets.`,
      );
    }
    if (res.status === 403) {
      throw new Error(
        `GitHub rejected this request (${errMsg}). Ensure GITHUB_TOKEN has Contents: Read & Write permission on this repository.`,
      );
    }
    throw new Error(`GitHub API error (${res.status}): ${errMsg}`);
  }

  return parsed as T;
}

async function resolveRemoteState(target: ReturnType<typeof parseRepoTarget>) {
  const repoMeta = await githubRequest<{default_branch?: string}>(
    `/repos/${encodeURIComponent(target.owner)}/${encodeURIComponent(target.repo)}`,
    {token: target.token},
  );
  const branch = target.branchOverride || repoMeta.default_branch || 'main';

  const refData = await githubRequest<{object: {sha: string}}>(
    `/repos/${encodeURIComponent(target.owner)}/${encodeURIComponent(target.repo)}/git/ref/heads/${encodeURIComponent(branch)}`,
    {token: target.token},
  );
  const headSha = refData.object.sha;

  const commitData = await githubRequest<{tree: {sha: string}}>(
    `/repos/${encodeURIComponent(target.owner)}/${encodeURIComponent(target.repo)}/git/commits/${encodeURIComponent(headSha)}`,
    {token: target.token},
  );
  const baseTreeSha = commitData.tree.sha;

  const treeData = await githubRequest<{
    truncated?: boolean;
    tree: {path: string; type: string; sha: string; size?: number}[];
  }>(
    `/repos/${encodeURIComponent(target.owner)}/${encodeURIComponent(target.repo)}/git/trees/${encodeURIComponent(baseTreeSha)}?recursive=1`,
    {token: target.token},
  );

  const remoteBlobs = new Map<string, {sha: string; size: number}>();
  for (const item of treeData.tree) {
    if (item.type === 'blob') {
      remoteBlobs.set(item.path, {sha: item.sha, size: item.size ?? 0});
    }
  }

  return {branch, headSha, baseTreeSha, remoteBlobs};
}

export async function computeGitHubDiff(): Promise<GitHubDiffResult> {
  const target = parseRepoTarget();
  const {branch, headSha, remoteBlobs} = await resolveRemoteState(target);
  const localFiles = collectLocalManagedFiles();

  const added: GitHubDiffEntry[] = [];
  const modified: GitHubDiffEntry[] = [];
  const deleted: GitHubDiffEntry[] = [];
  let unchangedCount = 0;

  for (const [relPath, local] of localFiles.entries()) {
    const remote = remoteBlobs.get(relPath);
    if (!remote) {
      added.push({path: relPath, status: 'added', byteSize: local.byteSize});
    } else if (remote.sha !== local.sha) {
      modified.push({
        path: relPath,
        status: 'modified',
        byteSize: local.byteSize,
      });
    } else {
      unchangedCount++;
    }
  }

  // Only mark deletions inside inputs/ and outputs/ so untouched repo directories (.github/, scripts/, etc.) are preserved
  for (const [remotePath, remote] of remoteBlobs.entries()) {
    const inManagedDir = MANAGED_DIR_PREFIXES.some((prefix) =>
      remotePath.startsWith(prefix),
    );
    if (inManagedDir && !localFiles.has(remotePath)) {
      deleted.push({
        path: remotePath,
        status: 'deleted',
        byteSize: remote.size,
      });
    }
  }

  added.sort((a, b) => a.path.localeCompare(b.path));
  modified.sort((a, b) => a.path.localeCompare(b.path));
  deleted.sort((a, b) => a.path.localeCompare(b.path));

  return {
    owner: target.owner,
    repo: target.repo,
    branch,
    repoUrl: target.repoUrl,
    headSha,
    added,
    modified,
    deleted,
    unchangedCount,
    totalChanges: added.length + modified.length + deleted.length,
  };
}

export async function pushManagedRepoToGitHub(
  rawCommitMessage?: string,
): Promise<GitHubPushResult> {
  const target = parseRepoTarget();
  if (!target.token) {
    throw new Error(
      'GITHUB_TOKEN is not configured. Add a GitHub Personal Access Token (with Contents: Read & Write permission for jameshood118/feral-podcast) in Settings > Secrets, then retry.',
    );
  }

  const sanitizedMsg = (rawCommitMessage ?? '')
    .replace(/[\r\n\t]+/g, ' ')
    .trim()
    .slice(0, 200);

  const {branch, headSha, baseTreeSha, remoteBlobs} =
    await resolveRemoteState(target);
  const localFiles = collectLocalManagedFiles();

  const addedPaths: string[] = [];
  const modifiedPaths: string[] = [];
  const deletedPaths: string[] = [];

  for (const [relPath, local] of localFiles.entries()) {
    const remote = remoteBlobs.get(relPath);
    if (!remote) {
      addedPaths.push(relPath);
    } else if (remote.sha !== local.sha) {
      modifiedPaths.push(relPath);
    }
  }

  for (const remotePath of remoteBlobs.keys()) {
    const inManagedDir = MANAGED_DIR_PREFIXES.some((prefix) =>
      remotePath.startsWith(prefix),
    );
    if (inManagedDir && !localFiles.has(remotePath)) {
      deletedPaths.push(remotePath);
    }
  }

  const totalChanges =
    addedPaths.length + modifiedPaths.length + deletedPaths.length;
  if (totalChanges === 0) {
    throw new Error(
      `Repository ${target.owner}/${target.repo} (${branch}) is already up to date with your local podcast files.`,
    );
  }

  const treeEntries: Array<{
    path: string;
    mode: '100644';
    type: 'blob';
    sha?: string | null;
    content?: string;
  }> = [];

  // Upload/stage added and modified files (use explicit blobs for large files > 96 KB)
  const upsertPaths = [...addedPaths, ...modifiedPaths];
  for (const relPath of upsertPaths) {
    const local = localFiles.get(relPath);
    if (!local) continue;

    if (local.byteSize > 96 * 1024) {
      const blobRes = await githubRequest<{sha: string}>(
        `/repos/${encodeURIComponent(target.owner)}/${encodeURIComponent(target.repo)}/git/blobs`,
        {
          method: 'POST',
          token: target.token,
          body: {
            content: local.content.toString('base64'),
            encoding: 'base64',
          },
        },
      );
      treeEntries.push({
        path: relPath,
        mode: '100644',
        type: 'blob',
        sha: blobRes.sha,
      });
    } else {
      treeEntries.push({
        path: relPath,
        mode: '100644',
        type: 'blob',
        content: local.content.toString('utf-8'),
      });
    }
  }

  // Remove stale moved/archived paths inside inputs/ and outputs/
  for (const relPath of deletedPaths) {
    treeEntries.push({
      path: relPath,
      mode: '100644',
      type: 'blob',
      sha: null,
    });
  }

  // Build new Git tree anchored to current base_tree so untouched repo files stay intact
  const newTree = await githubRequest<{sha: string}>(
    `/repos/${encodeURIComponent(target.owner)}/${encodeURIComponent(target.repo)}/git/trees`,
    {
      method: 'POST',
      token: target.token,
      body: {
        base_tree: baseTreeSha,
        tree: treeEntries,
      },
    },
  );

  const commitMessage =
    sanitizedMsg ||
    `Sync podcast catalog & RSS feeds (${addedPaths.length} added, ${modifiedPaths.length} updated, ${deletedPaths.length} archived/removed)`;

  const newCommit = await githubRequest<{sha: string}>(
    `/repos/${encodeURIComponent(target.owner)}/${encodeURIComponent(target.repo)}/git/commits`,
    {
      method: 'POST',
      token: target.token,
      body: {
        message: commitMessage,
        tree: newTree.sha,
        parents: [headSha],
      },
    },
  );

  await githubRequest(
    `/repos/${encodeURIComponent(target.owner)}/${encodeURIComponent(target.repo)}/git/refs/heads/${encodeURIComponent(branch)}`,
    {
      method: 'PATCH',
      token: target.token,
      body: {
        sha: newCommit.sha,
        force: false,
      },
    },
  );

  return {
    success: true,
    owner: target.owner,
    repo: target.repo,
    branch,
    commitSha: newCommit.sha,
    commitUrl: `${target.repoUrl}/commit/${newCommit.sha}`,
    message: commitMessage,
    addedCount: addedPaths.length,
    modifiedCount: modifiedPaths.length,
    deletedCount: deletedPaths.length,
  };
}

/**
 * Generates a POSIX ustar .tar.gz archive of the managed podcast repo files
 * (inputs/, outputs/, README.md, XML configs) with zero shell execution.
 */
export function buildManagedRepoTarGz(): Buffer {
  const localFiles = collectLocalManagedFiles();
  const sortedPaths = Array.from(localFiles.keys()).sort((a, b) =>
    a.localeCompare(b),
  );
  const chunks: Buffer[] = [];
  const mtimeOctal = Math.floor(Date.now() / 1000)
    .toString(8)
    .padStart(11, '0');

  for (const relPath of sortedPaths) {
    const file = localFiles.get(relPath);
    if (!file) continue;

    // Split long paths into ustar prefix (<=155) + name (<=100) if needed
    let namePart = relPath;
    let prefixPart = '';
    if (Buffer.byteLength(relPath, 'utf-8') > 100) {
      const slashIdx = relPath.lastIndexOf('/');
      if (slashIdx > 0) {
        prefixPart = relPath.slice(0, slashIdx);
        namePart = relPath.slice(slashIdx + 1);
      }
    }

    const header = Buffer.alloc(512, 0);
    header.write(namePart.slice(0, 100), 0, 100, 'utf-8');
    header.write('0000644\0', 100, 8, 'ascii');
    header.write('0000000\0', 108, 8, 'ascii');
    header.write('0000000\0', 116, 8, 'ascii');
    header.write(
      `${file.byteSize.toString(8).padStart(11, '0')}\0`,
      124,
      12,
      'ascii',
    );
    header.write(`${mtimeOctal}\0`, 136, 12, 'ascii');
    header.fill(0x20, 148, 156); // checksum placeholder spaces
    header.write('0', 156, 1, 'ascii'); // regular file
    header.write('ustar\0', 257, 6, 'ascii');
    header.write('00', 263, 2, 'ascii');
    if (prefixPart) {
      header.write(prefixPart.slice(0, 155), 345, 155, 'utf-8');
    }

    let checksum = 0;
    for (let i = 0; i < 512; i++) {
      checksum += header[i];
    }
    header.write(`${checksum.toString(8).padStart(6, '0')}\0 `, 148, 8, 'ascii');

    chunks.push(header);
    chunks.push(file.content);
    const padLen = (512 - (file.byteSize % 512)) % 512;
    if (padLen > 0) {
      chunks.push(Buffer.alloc(padLen, 0));
    }
  }

  // Two 512-byte zero blocks terminate a POSIX tar archive
  chunks.push(Buffer.alloc(1024, 0));
  return zlib.gzipSync(Buffer.concat(chunks), {level: 6});
}
