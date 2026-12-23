export interface TimestampEntry {
  label: string;
  seconds: number;
  description: string;
}

export interface LexiconEntry {
  term: string;
  definition: string;
}

export interface ResourceLink {
  label: string;
  url: string;
}

export interface AuditIssue {
  code:
    | 'MISSING_GUID'
    | 'NON_3CHUNK_GUID'
    | 'MISSING_AUDIO_URL'
    | 'MISSING_FILE_SIZE'
    | 'MISSING_DURATION'
    | 'MISSING_SUBTITLE'
    | 'MISSING_SEO_DESCRIPTION'
    | 'MISSING_TRANSCRIPT_URL'
    | 'NON_SEASON_PATH'
    | 'IRREGULAR_FILENAME'
    | 'INVALID_DATE'
    | 'PLACEHOLDER_TITLE';
  severity: 'error' | 'warning';
  field: string;
  message: string;
  autoFixable: boolean;
}

export interface EpisodeRecord {
  id: string;
  showSlug: string;
  showTitle: string;
  relativePath: string;
  filename: string;
  archived: boolean;
  archivedAt: string | null;
  title: string;
  date: string;
  guid: string;
  audioUrl: string;
  fileSize: string;
  duration: string;
  durationSeconds: number;
  season: number;
  episodeNumber: number;
  episodeType: string;
  explicit: boolean;
  image: string;
  author: string;
  subtitle: string;
  summary: string;
  seoTitle: string;
  seoDescription: string;
  transcriptUrl: string;
  keywords: string[];
  body: string;
  introText: string;
  timestamps: TimestampEntry[];
  lexicon: LexiconEntry[];
  resources: ResourceLink[];
  issues: AuditIssue[];
}

export interface ShowRecord {
  slug: string;
  title: string;
  description: string;
  author: string;
  email: string;
  image: string;
  link: string;
  category: string;
  subcategory: string;
  explicit: boolean;
  episodeCount: number;
  activeEpisodeCount: number;
  archivedEpisodeCount: number;
  seasonNumbers: number[];
  totalDurationSeconds: number;
  hasRssOutput: boolean;
  rssUpdatedAt: string | null;
  rssByteSize: number;
  rssUrl: string;
  hasArchiveRssOutput: boolean;
  archiveRssUpdatedAt: string | null;
  archiveRssByteSize: number;
  archiveRssUrl: string;
  issueCount: number;
  errorCount: number;
  warningCount: number;
  layoutWarning: string | null;
}

export interface GlobalLexiconItem {
  term: string;
  normalizedTerm: string;
  definitions: {
    definition: string;
    episodeId: string;
    episodeTitle: string;
    showSlug: string;
    showTitle: string;
    season: number;
    episodeNumber: number;
  }[];
}

export interface PatchNoteItem {
  version: string;
  date: string;
  location: string;
  added: string[];
  updated: string[];
  removed: string[];
}

export interface CatalogResponse {
  shows: ShowRecord[];
  episodes: EpisodeRecord[];
  lexicon: GlobalLexiconItem[];
  patchNotes: PatchNoteItem[];
  stats: {
    totalShows: number;
    totalEpisodes: number;
    totalActiveEpisodes: number;
    totalArchivedEpisodes: number;
    totalDurationSeconds: number;
    totalLexiconTerms: number;
    totalErrors: number;
    totalWarnings: number;
    autoFixableCount: number;
  };
}

export interface PipelineRunResult {
  success: boolean;
  timestamp: string;
  summary: string;
  logs: {
    level: 'info' | 'success' | 'warning' | 'error';
    scope: string;
    message: string;
  }[];
  updatedFiles: string[];
  feedsGenerated: {
    slug: string;
    title: string;
    episodeCount: number;
    archivedEpisodeCount: number;
    byteSize: number;
    archiveByteSize: number;
    rssUrl: string;
    archiveRssUrl: string;
  }[];
}

export interface ExtractedMediaItem {
  title: string;
  creator: string;
  summary: string;
  mediaType: string;
  broadTopicChannel: string;
  tags: string[];
  confidenceScore: number;
}

export interface MediaClassificationResult {
  squasherSummary: string;
  extractedMedia: ExtractedMediaItem[];
}

export interface IngestServiceStatus {
  r2Configured: boolean;
  r2BucketName: string | null;
  r2PublicBaseUrl: string;
  geminiConfigured: boolean;
}

export interface AudioIngestResult {
  filename: string;
  sanitizedFilename: string;
  audioObjectKey: string;
  transcriptObjectKey: string;
  fileSizeBytes: number;
  duration: string;
  durationSeconds: number;
  audioUrl: string;
  transcriptUrl: string;
  r2AudioUploaded: boolean;
  r2TranscriptUploaded: boolean;
  r2Notice: string | null;
  transcriptText: string;
  vttContent: string;
  classification: MediaClassificationResult;
  suggestedFields: {
    title: string;
    subtitle: string;
    summary: string;
    seoTitle: string;
    seoDescription: string;
    keywords: string[];
    broadTopicChannel: string;
    creator: string;
    mediaType: string;
    body: string;
  };
  steps: {
    step: string;
    status: 'completed' | 'skipped' | 'warning';
    detail: string;
  }[];
}

export interface GitHubSyncStatus {
  owner: string;
  repo: string;
  branch: string | null;
  repoUrl: string;
  tokenConfigured: boolean;
}

export interface GitHubDiffEntry {
  path: string;
  status: 'added' | 'modified' | 'deleted';
  byteSize: number;
}

export interface GitHubDiffResult {
  owner: string;
  repo: string;
  branch: string;
  repoUrl: string;
  headSha: string;
  added: GitHubDiffEntry[];
  modified: GitHubDiffEntry[];
  deleted: GitHubDiffEntry[];
  unchangedCount: number;
  totalChanges: number;
}

export interface GitHubPushResult {
  success: boolean;
  owner: string;
  repo: string;
  branch: string;
  commitSha: string;
  commitUrl: string;
  message: string;
  addedCount: number;
  modifiedCount: number;
  deletedCount: number;
}


export type GolemStatus =
  | 'idle'
  | 'sorting'
  | 'forging'
  | 'uploading_r2'
  | 'synced';

export interface GolemState {
  status: GolemStatus;
  queue_count: number;
  active_show: string | null;
  updated_at: string;
}
