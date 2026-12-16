import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import matter from 'gray-matter';
import * as yaml from 'js-yaml';
import {marked} from 'marked';
import type {
  AuditIssue,
  CatalogResponse,
  EpisodeRecord,
  GlobalLexiconItem,
  LexiconEntry,
  PatchNoteItem,
  PipelineRunResult,
  ResourceLink,
  ShowRecord,
  TimestampEntry,
} from '../src/types/podcast.ts';

const REPO_ROOT = process.env.FERAL_REPO_ROOT ? path.resolve(process.env.FERAL_REPO_ROOT) : path.resolve(process.cwd(), '..');
const INPUT_ROOT = path.join(REPO_ROOT, 'inputs', 'show');
const OUTPUT_ROOT = path.join(REPO_ROOT, 'outputs', 'show');
const README_PATH = path.join(REPO_ROOT, 'README.md');
const PATCH_NOTES_PATH = path.join(REPO_ROOT, 'patch_notes.xml');
const DEFAULT_PUBLIC_BASE_URL =
  'https://jameshood118.github.io/feral-podcast/outputs/show';
const R2_TRANSCRIPT_BASE =
  'https://pub-07726ae62cd8476aa3f863937841b23b.r2.dev/transcripts';

export function slugify(input: string): string {
  return input
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9\s-]/g, '')
    .replace(/[\s_]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '');
}

export function validateSlug(slug: string): string {
  const cleaned = slug.trim();
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(cleaned)) {
    throw new Error(`Invalid show slug: "${slug}"`);
  }
  return cleaned;
}

function resolveInside(baseDir: string, ...segments: string[]): string {
  const resolved = path.resolve(baseDir, ...segments);
  const normalizedBase = path.resolve(baseDir);
  if (
    resolved !== normalizedBase &&
    !resolved.startsWith(normalizedBase + path.sep)
  ) {
    throw new Error('Path escapes allowed repository root');
  }
  return resolved;
}

export function generateThreeChunkGuid(): string {
  return crypto.randomUUID().split('-').slice(0, 3).join('-');
}

export function parseDurationToSeconds(raw: string): number {
  const str = String(raw || '').trim();
  if (!str) return 0;
  const parts = str.split(':').map((p) => Number.parseInt(p, 10));
  if (parts.some((n) => Number.isNaN(n) || n < 0)) return 0;
  if (parts.length === 3) {
    return parts[0] * 3600 + parts[1] * 60 + parts[2];
  }
  if (parts.length === 2) {
    return parts[0] * 60 + parts[1];
  }
  if (parts.length === 1) {
    return parts[0];
  }
  return 0;
}

function parseTimestampLabelToSeconds(label: string): number {
  // Handle ranges like "00:00 - 05:00" by taking the start timestamp
  const startPart = label.split(/\s*[-–—]\s*/)[0]?.trim() ?? '';
  return parseDurationToSeconds(startPart);
}

function parseMarkdownSections(body: string): {
  introText: string;
  timestamps: TimestampEntry[];
  lexicon: LexiconEntry[];
  resources: ResourceLink[];
} {
  const lines = body.split(/\r?\n/);
  const introLines: string[] = [];
  const timestamps: TimestampEntry[] = [];
  const lexicon: LexiconEntry[] = [];
  const resources: ResourceLink[] = [];

  let currentSection: 'intro' | 'timestamps' | 'lexicon' | 'resources' | 'other' =
    'intro';

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (/^#{1,4}\s+/.test(line)) {
      const heading = line.replace(/^#{1,4}\s+/, '').toLowerCase();
      if (heading.includes('timestamp') || heading.includes('telemetry')) {
        currentSection = 'timestamps';
      } else if (heading.includes('lexicon') || heading.includes('glossary')) {
        currentSection = 'lexicon';
      } else if (
        heading.includes('resource') ||
        heading.includes('verification') ||
        heading.includes('link')
      ) {
        currentSection = 'resources';
      } else {
        currentSection = 'other';
      }
      continue;
    }

    if (currentSection === 'intro') {
      if (line && line !== '---' && !line.startsWith('*End of Transmission')) {
        introLines.push(line);
      }
      continue;
    }

    if (currentSection === 'timestamps') {
      const match = line.match(
        /^[-*]\s+\*\*\[([^\]]+)\]\*\*\s*[-–—:]?\s*(.+)$/,
      );
      if (match) {
        const label = match[1].trim();
        const description = match[2].trim();
        timestamps.push({
          label,
          seconds: parseTimestampLabelToSeconds(label),
          description,
        });
      }
      continue;
    }

    if (currentSection === 'lexicon') {
      const match = line.match(/^[-*]\s+\*\*([^*]+?)\*\*\s*:?\s*(.+)$/);
      if (match) {
        const term = match[1].replace(/:$/, '').trim();
        const definition = match[2].replace(/^:\s*/, '').trim();
        if (term && definition) {
          lexicon.push({term, definition});
        }
      }
      continue;
    }

    if (currentSection === 'resources') {
      const linkRegex = /\[([^\]]+)\]\((https?:\/\/[^)]+)\)/g;
      let m: RegExpExecArray | null;
      while ((m = linkRegex.exec(line)) !== null) {
        resources.push({label: m[1].trim(), url: m[2].trim()});
      }
    }
  }

  return {
    introText: introLines.join(' ').trim(),
    timestamps,
    lexicon,
    resources,
  };
}

function collectMarkdownFiles(dir: string): string[] {
  if (!fs.existsSync(dir)) return [];
  const results: string[] = [];
  const entries = fs.readdirSync(dir, {withFileTypes: true});
  for (const entry of entries) {
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...collectMarkdownFiles(fullPath));
    } else if (entry.isFile() && entry.name.endsWith('.md')) {
      results.push(fullPath);
    }
  }
  return results;
}

function inferSeasonFromPath(relativePath: string): number | null {
  const match = relativePath.match(/seasons\/(\d+)\//);
  if (!match) return null;
  const parsed = Number.parseInt(match[1], 10);
  return Number.isNaN(parsed) ? null : parsed;
}

function inferEpisodeNumber(title: string, filename: string): number {
  const titleMatch = title.match(/Episode\s*(\d+)/i);
  if (titleMatch) return Number.parseInt(titleMatch[1], 10);
  const fileMatch = filename.match(/(?:ep|episode)[_-]?(\d+)/i);
  if (fileMatch) return Number.parseInt(fileMatch[1], 10);
  return 0;
}

function normalizeExplicitFlag(val: unknown): boolean {
  if (typeof val === 'boolean') return val;
  const s = String(val ?? 'no')
    .trim()
    .toLowerCase();
  return s === 'true' || s === 'yes' || s === 'y' || s === '1';
}

function auditEpisode(
  meta: Record<string, unknown>,
  relativePath: string,
  filename: string,
  title: string,
): AuditIssue[] {
  const issues: AuditIssue[] = [];

  const guid = String(meta.guid ?? '').trim();
  if (!guid || guid === '[INSERT_UUID_HERE]' || guid === 'None') {
    issues.push({
      code: 'MISSING_GUID',
      severity: 'error',
      field: 'guid',
      message: 'Missing episode GUID required for RSS deduplication.',
      autoFixable: true,
    });
  } else if (guid.split('-').length !== 3) {
    issues.push({
      code: 'NON_3CHUNK_GUID',
      severity: 'warning',
      field: 'guid',
      message:
        'GUID uses full UUID format instead of the 3-chunk YouTube-compliant format.',
      autoFixable: false,
    });
  }

  const audioUrl = String(meta.audio_url ?? '').trim();
  if (!audioUrl || audioUrl.includes('[ACTUAL_FILENAME') || audioUrl.includes('[YOUR_FILENAME')) {
    issues.push({
      code: 'MISSING_AUDIO_URL',
      severity: 'error',
      field: 'audio_url',
      message: 'Audio enclosure URL is missing or still uses template placeholder.',
      autoFixable: false,
    });
  }

  const fileSize = String(meta.file_size ?? '').trim();
  if (
    !fileSize ||
    fileSize === '0' ||
    fileSize === 'None' ||
    fileSize.includes('[SIZE')
  ) {
    issues.push({
      code: 'MISSING_FILE_SIZE',
      severity: 'warning',
      field: 'file_size',
      message: 'Audio byte size is missing or zero (needed for Apple Podcasts enclosure length).',
      autoFixable: false,
    });
  }

  const duration = String(meta.duration ?? '').trim();
  if (
    !duration ||
    duration === '00:00:00' ||
    duration === 'None' ||
    duration.includes('[HH:MM:SS]') ||
    duration.includes('[DURATION]')
  ) {
    issues.push({
      code: 'MISSING_DURATION',
      severity: 'warning',
      field: 'duration',
      message: 'Episode duration is missing or zero.',
      autoFixable: false,
    });
  }

  const rawDate = String(meta.date ?? '').trim();
  if (!rawDate || Number.isNaN(Date.parse(rawDate))) {
    issues.push({
      code: 'INVALID_DATE',
      severity: 'error',
      field: 'date',
      message: 'Publication date is missing or not valid ISO-8601.',
      autoFixable: false,
    });
  }

  if (!String(meta.subtitle ?? '').trim()) {
    issues.push({
      code: 'MISSING_SUBTITLE',
      severity: 'warning',
      field: 'subtitle',
      message: 'Apple Podcasts subtitle is blank.',
      autoFixable: true,
    });
  }

  if (!String(meta.seo_description ?? '').trim()) {
    issues.push({
      code: 'MISSING_SEO_DESCRIPTION',
      severity: 'warning',
      field: 'seo_description',
      message: 'SEO description is blank.',
      autoFixable: true,
    });
  }

  const transcriptUrl = String(meta.transcript_url ?? '').trim();
  if (!transcriptUrl || transcriptUrl === 'None') {
    issues.push({
      code: 'MISSING_TRANSCRIPT_URL',
      severity: 'warning',
      field: 'transcript_url',
      message: 'Podcasting 2.0 WebVTT transcript URL is blank.',
      autoFixable: Boolean(audioUrl && !audioUrl.includes('[')),
    });
  }

  if (!relativePath.includes('seasons/')) {
    issues.push({
      code: 'NON_SEASON_PATH',
      severity: 'error',
      field: 'path',
      message:
        'Episode lives outside seasons/<n>/episodes/ — original Python generator skips this show.',
      autoFixable: true,
    });
  }

  if (/\s/.test(filename) || /copy\.md$/i.test(filename)) {
    issues.push({
      code: 'IRREGULAR_FILENAME',
      severity: 'warning',
      field: 'filename',
      message: `Filename "${filename}" contains spaces or duplicate copy suffix.`,
      autoFixable: true,
    });
  }

  if (/the cranky neighbor and the ep \d+/i.test(title)) {
    issues.push({
      code: 'PLACEHOLDER_TITLE',
      severity: 'warning',
      field: 'title',
      message: 'Title contains auto-generated filename slug artifact.',
      autoFixable: false,
    });
  }

  return issues;
}

function makeEpisodeId(showSlug: string, relativePath: string): string {
  return Buffer.from(`${showSlug}::${relativePath}`, 'utf-8').toString(
    'base64url',
  );
}

export function decodeEpisodeId(id: string): {
  showSlug: string;
  relativePath: string;
} {
  const decoded = Buffer.from(id, 'base64url').toString('utf-8');
  const sep = decoded.indexOf('::');
  if (sep === -1) {
    throw new Error('Malformed episode identifier');
  }
  const showSlug = validateSlug(decoded.slice(0, sep));
  const relativePath = decoded.slice(sep + 2);
  if (!relativePath || relativePath.includes('..') || path.isAbsolute(relativePath)) {
    throw new Error('Invalid episode relative path');
  }
  return {showSlug, relativePath};
}

function parsePatchNotes(): PatchNoteItem[] {
  if (!fs.existsSync(PATCH_NOTES_PATH)) return [];
  const raw = fs.readFileSync(PATCH_NOTES_PATH, 'utf-8');
  const notes: PatchNoteItem[] = [];
  const noteRegex =
    /<note\s+version="([^"]+)"\s+date="([^"]+)"\s+location="([^"]+)">([\s\S]*?)<\/note>/g;
  let m: RegExpExecArray | null;
  while ((m = noteRegex.exec(raw)) !== null) {
    const [, version, date, location, inner] = m;
    const extractBlock = (tag: string): string[] => {
      const bm = inner.match(new RegExp(`<${tag}>([\\s\\S]*?)<\\/${tag}>`));
      if (!bm) return [];
      return bm[1]
        .split(/\r?\n/)
        .map((l) => l.trim().replace(/^-\s*/, ''))
        .filter(Boolean);
    };
    notes.push({
      version,
      date,
      location,
      added: extractBlock('added'),
      updated: extractBlock('updated'),
      removed: extractBlock('removed'),
    });
  }
  return notes.reverse();
}

export function loadCatalog(): CatalogResponse {
  if (!fs.existsSync(INPUT_ROOT)) {
    return {
      shows: [],
      episodes: [],
      lexicon: [],
      patchNotes: [],
      stats: {
        totalShows: 0,
        totalEpisodes: 0,
        totalActiveEpisodes: 0,
        totalArchivedEpisodes: 0,
        totalDurationSeconds: 0,
        totalLexiconTerms: 0,
        totalErrors: 0,
        totalWarnings: 0,
        autoFixableCount: 0,
      },
    };
  }

  const showDirs = fs
    .readdirSync(INPUT_ROOT, {withFileTypes: true})
    .filter((d) => d.isDirectory())
    .map((d) => d.name)
    .sort();

  const shows: ShowRecord[] = [];
  const allEpisodes: EpisodeRecord[] = [];
  const lexiconMap = new Map<string, GlobalLexiconItem>();

  for (const slug of showDirs) {
    const showDir = path.join(INPUT_ROOT, slug);
    const yamlPath = path.join(showDir, 'show.yaml');
    let meta: Record<string, unknown> = {};
    if (fs.existsSync(yamlPath)) {
      const loaded = yaml.load(fs.readFileSync(yamlPath, 'utf-8'));
      if (loaded && typeof loaded === 'object') {
        meta = loaded as Record<string, unknown>;
      }
    }

    const showTitle = String(
      meta.title ??
        slug
          .split('-')
          .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
          .join(' '),
    );

    const mdFiles = collectMarkdownFiles(showDir);
    const showEpisodes: EpisodeRecord[] = [];
    const seasonsSet = new Set<number>();
    let hasLegacyFlatEpisodes = false;

    for (const filePath of mdFiles) {
      const relativePath = path
        .relative(showDir, filePath)
        .split(path.sep)
        .join('/');
      if (!relativePath.includes('seasons/')) {
        hasLegacyFlatEpisodes = true;
      }

      const rawContent = fs.readFileSync(filePath, 'utf-8');
      const parsed = matter(rawContent);
      const fm = (parsed.data ?? {}) as Record<string, unknown>;
      const filename = path.basename(filePath);
      const title = String(fm.title ?? filename.replace(/\.md$/, ''));

      const inferredSeason = inferSeasonFromPath(relativePath);
      const season =
        fm.season !== undefined && fm.season !== ''
          ? Number.parseInt(String(fm.season), 10) || inferredSeason || 1
          : inferredSeason || 1;
      const episodeNumber =
        fm.episode_number !== undefined && fm.episode_number !== ''
          ? Number.parseInt(String(fm.episode_number), 10) ||
            inferEpisodeNumber(title, filename)
          : inferEpisodeNumber(title, filename);

      seasonsSet.add(season);

      const duration = String(fm.duration ?? '00:00:00');
      const durationSeconds = parseDurationToSeconds(duration);
      const dateStr =
        fm.date instanceof Date
          ? fm.date.toISOString()
          : String(fm.date ?? '');

      const sections = parseMarkdownSections(parsed.content);
      const issues = auditEpisode(fm, relativePath, filename, title);

      const keywords = Array.isArray(fm.keywords)
        ? fm.keywords.map((k) => String(k).trim()).filter(Boolean)
        : [];

      const archived =
        relativePath.startsWith('archive/') || fm.archived === true;
      const archivedAt =
        fm.archived_at instanceof Date
          ? fm.archived_at.toISOString()
          : fm.archived_at
            ? String(fm.archived_at)
            : null;

      const ep: EpisodeRecord = {
        id: makeEpisodeId(slug, relativePath),
        showSlug: slug,
        showTitle,
        relativePath,
        filename,
        archived,
        archivedAt,
        title,
        date: dateStr,
        guid: String(fm.guid ?? ''),
        audioUrl: String(fm.audio_url ?? ''),
        fileSize: String(fm.file_size ?? '0'),
        duration,
        durationSeconds,
        season,
        episodeNumber,
        episodeType: String(fm.episode_type ?? 'full'),
        explicit: normalizeExplicitFlag(fm.explicit),
        image: String(fm.image ?? ''),
        author: String(fm.author ?? meta.author ?? 'James Hood'),
        subtitle: String(fm.subtitle ?? ''),
        summary: String(fm.summary ?? ''),
        seoTitle: String(fm.seo_title ?? ''),
        seoDescription: String(fm.seo_description ?? ''),
        transcriptUrl: String(fm.transcript_url ?? ''),
        keywords,
        body: parsed.content.trim(),
        introText: sections.introText,
        timestamps: sections.timestamps,
        lexicon: sections.lexicon,
        resources: sections.resources,
        issues,
      };

      showEpisodes.push(ep);
      allEpisodes.push(ep);

      for (const lex of sections.lexicon) {
        const normalizedTerm = lex.term.toLowerCase().replace(/\s+/g, ' ').trim();
        const existing = lexiconMap.get(normalizedTerm);
        const ref = {
          definition: lex.definition,
          episodeId: ep.id,
          episodeTitle: ep.title,
          showSlug: slug,
          showTitle,
          season: ep.season,
          episodeNumber: ep.episodeNumber,
        };
        if (existing) {
          existing.definitions.push(ref);
        } else {
          lexiconMap.set(normalizedTerm, {
            term: lex.term,
            normalizedTerm,
            definitions: [ref],
          });
        }
      }
    }

    // Sort episodes strictly like generate_feed.py: Season DESC, Episode DESC, Date DESC
    showEpisodes.sort((a, b) => {
      if (b.season !== a.season) return b.season - a.season;
      if (b.episodeNumber !== a.episodeNumber)
        return b.episodeNumber - a.episodeNumber;
      return (Date.parse(b.date) || 0) - (Date.parse(a.date) || 0);
    });

    const rssPath = path.join(OUTPUT_ROOT, slug, 'rss.xml');
    let hasRssOutput = false;
    let rssUpdatedAt: string | null = null;
    let rssByteSize = 0;
    if (fs.existsSync(rssPath)) {
      const stat = fs.statSync(rssPath);
      hasRssOutput = true;
      rssUpdatedAt = stat.mtime.toISOString();
      rssByteSize = stat.size;
    }

    const archiveRssPath = path.join(OUTPUT_ROOT, slug, 'archive-rss.xml');
    let hasArchiveRssOutput = false;
    let archiveRssUpdatedAt: string | null = null;
    let archiveRssByteSize = 0;
    if (fs.existsSync(archiveRssPath)) {
      const stat = fs.statSync(archiveRssPath);
      hasArchiveRssOutput = true;
      archiveRssUpdatedAt = stat.mtime.toISOString();
      archiveRssByteSize = stat.size;
    }

    const activeEpisodeCount = showEpisodes.filter((e) => !e.archived).length;
    const archivedEpisodeCount = showEpisodes.filter((e) => e.archived).length;

    let errorCount = 0;
    let warningCount = 0;
    for (const ep of showEpisodes) {
      for (const issue of ep.issues) {
        if (issue.severity === 'error') errorCount++;
        else warningCount++;
      }
    }

    let layoutWarning: string | null = null;
    if (hasLegacyFlatEpisodes) {
      layoutWarning =
        'Episodes live in episodes/ instead of seasons/1/episodes/. Normalize will migrate the folder layout.';
    } else if (showEpisodes.length === 0) {
      layoutWarning = 'No episodes published yet. Add Episode 1 in Studio.';
    }

    shows.push({
      slug,
      title: showTitle,
      description: String(
        meta.description ?? `High-friction truths from ${showTitle}.`,
      ),
      author: String(meta.author ?? 'James Hood'),
      email: String(meta.email ?? 'jameshood118@gmail.com'),
      image: String(meta.image ?? ''),
      link: String(meta.link ?? ''),
      category: String(meta.category ?? 'Technology'),
      subcategory: String(meta.subcategory ?? ''),
      explicit: normalizeExplicitFlag(meta.explicit),
      episodeCount: showEpisodes.length,
      activeEpisodeCount,
      archivedEpisodeCount,
      seasonNumbers: Array.from(seasonsSet).sort((a, b) => b - a),
      totalDurationSeconds: showEpisodes.reduce(
        (acc, ep) => acc + ep.durationSeconds,
        0,
      ),
      hasRssOutput,
      rssUpdatedAt,
      rssByteSize,
      rssUrl: `/api/feeds/${slug}/rss.xml`,
      hasArchiveRssOutput,
      archiveRssUpdatedAt,
      archiveRssByteSize,
      archiveRssUrl: `/api/feeds/${slug}/archive-rss.xml`,
      issueCount: errorCount + warningCount,
      errorCount,
      warningCount,
      layoutWarning,
    });
  }

  // Sort global episode list by date descending, then season/episode
  allEpisodes.sort((a, b) => {
    const da = Date.parse(a.date) || 0;
    const db = Date.parse(b.date) || 0;
    if (db !== da) return db - da;
    if (b.season !== a.season) return b.season - a.season;
    return b.episodeNumber - a.episodeNumber;
  });

  // Order shows so primary broadcast show with most episodes leads
  shows.sort((a, b) => b.episodeCount - a.episodeCount || a.title.localeCompare(b.title));

  const lexicon = Array.from(lexiconMap.values()).sort((a, b) =>
    a.term.localeCompare(b.term),
  );

  let totalErrors = 0;
  let totalWarnings = 0;
  let autoFixableCount = 0;
  for (const ep of allEpisodes) {
    for (const issue of ep.issues) {
      if (issue.severity === 'error') totalErrors++;
      else totalWarnings++;
      if (issue.autoFixable) autoFixableCount++;
    }
  }

  const totalActiveEpisodes = allEpisodes.filter((e) => !e.archived).length;
  const totalArchivedEpisodes = allEpisodes.filter((e) => e.archived).length;

  return {
    shows,
    episodes: allEpisodes,
    lexicon,
    patchNotes: parsePatchNotes(),
    stats: {
      totalShows: shows.length,
      totalEpisodes: allEpisodes.length,
      totalActiveEpisodes,
      totalArchivedEpisodes,
      totalDurationSeconds: allEpisodes.reduce(
        (acc, ep) => acc + ep.durationSeconds,
        0,
      ),
      totalLexiconTerms: lexicon.length,
      totalErrors,
      totalWarnings,
      autoFixableCount,
    },
  };
}

function escapeXml(str: string): string {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function wrapCdata(html: string): string {
  return `<![CDATA[${html.replace(/\]\]>/g, ']]]]><![CDATA[>')}]]>`;
}

function formatRfc822(dateStr: string): string {
  const parsed = Date.parse(dateStr);
  const d = Number.isNaN(parsed) ? new Date() : new Date(parsed);
  return d.toUTCString();
}

export function buildRssXmlForShow(
  slug: string,
  baseUrl = DEFAULT_PUBLIC_BASE_URL,
  feedScope: 'active' | 'archive' = 'active',
): {xml: string; episodeCount: number; showTitle: string} {
  const validSlug = validateSlug(slug);
  const catalog = loadCatalog();
  const show = catalog.shows.find((s) => s.slug === validSlug);
  if (!show) {
    throw new Error(`Show "${validSlug}" not found`);
  }

  const wantArchived = feedScope === 'archive';
  const episodes = catalog.episodes
    .filter((e) => e.showSlug === validSlug && e.archived === wantArchived)
    .sort((a, b) => {
      if (b.season !== a.season) return b.season - a.season;
      if (b.episodeNumber !== a.episodeNumber)
        return b.episodeNumber - a.episodeNumber;
      return (Date.parse(b.date) || 0) - (Date.parse(a.date) || 0);
    });

  const fileSuffix = wantArchived ? 'archive-rss.xml' : 'rss.xml';
  const selfUrl = `${baseUrl.replace(/\/$/, '')}/${validSlug}/${fileSuffix}`;
  const channelTitle = wantArchived ? `${show.title} — Archive` : show.title;
  const channelDescription = wantArchived
    ? `Archived transmissions moved out of the active ${show.title} channel. ${show.description}`
    : show.description;
  const channelLink = show.link || selfUrl;
  const lastBuildDate = new Date().toUTCString();

  const categoryXml = show.subcategory
    ? `    <itunes:category text="${escapeXml(show.category)}">\n      <itunes:category text="${escapeXml(show.subcategory)}" />\n    </itunes:category>`
    : `    <itunes:category text="${escapeXml(show.category)}" />`;

  const itemsXml = episodes
    .map((ep) => {
      const htmlBody = marked.parse(ep.body, {async: false}) as string;
      const cleanSize = /^\d+$/.test(ep.fileSize) ? ep.fileSize : '0';
      const cleanDuration =
        ep.duration && !ep.duration.includes('[') ? ep.duration : '00:00:00';
      const lines: string[] = [
        '    <item>',
        `      <title>${escapeXml(ep.title)}</title>`,
        `      <guid isPermaLink="false">${escapeXml(ep.guid || generateThreeChunkGuid())}</guid>`,
        `      <pubDate>${escapeXml(formatRfc822(ep.date))}</pubDate>`,
        `      <description>${wrapCdata(htmlBody)}</description>`,
        `      <content:encoded>${wrapCdata(htmlBody)}</content:encoded>`,
      ];
      if (ep.audioUrl && !ep.audioUrl.includes('[')) {
        lines.push(
          `      <enclosure url="${escapeXml(ep.audioUrl)}" length="${escapeXml(cleanSize)}" type="audio/x-m4a" />`,
        );
      }
      lines.push(
        `      <itunes:duration>${escapeXml(cleanDuration)}</itunes:duration>`,
      );
      if (ep.season > 0) {
        lines.push(`      <itunes:season>${ep.season}</itunes:season>`);
      }
      if (ep.episodeNumber > 0) {
        lines.push(
          `      <itunes:episode>${ep.episodeNumber}</itunes:episode>`,
        );
      }
      lines.push(
        `      <itunes:episodeType>${escapeXml(ep.episodeType || 'full')}</itunes:episodeType>`,
      );
      lines.push(
        `      <itunes:explicit>${ep.explicit ? 'yes' : 'no'}</itunes:explicit>`,
      );
      if (ep.image) {
        lines.push(`      <itunes:image href="${escapeXml(ep.image)}" />`);
      }
      if (ep.subtitle) {
        lines.push(
          `      <itunes:subtitle>${escapeXml(ep.subtitle)}</itunes:subtitle>`,
        );
      }
      if (ep.summary || ep.seoDescription) {
        lines.push(
          `      <itunes:summary>${escapeXml(ep.summary || ep.seoDescription)}</itunes:summary>`,
        );
      }
      if (ep.transcriptUrl && !ep.transcriptUrl.includes('[')) {
        lines.push(
          `      <podcast:transcript url="${escapeXml(ep.transcriptUrl)}" type="text/vtt" />`,
        );
        lines.push(
          `      <atom:link href="${escapeXml(ep.transcriptUrl)}" rel="alternate" type="text/vtt" title="Transcript" />`,
        );
      }
      lines.push('    </item>');
      return lines.join('\n');
    })
    .join('\n');

  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0"
  xmlns:itunes="http://www.itunes.com/dtds/podcast-1.0.dtd"
  xmlns:content="http://purl.org/rss/1.0/modules/content/"
  xmlns:atom="http://www.w3.org/2005/Atom"
  xmlns:podcast="https://podcastindex.org/namespace/1.0">
  <channel>
    <title>${escapeXml(channelTitle)}</title>
    <link>${escapeXml(channelLink)}</link>
    <description>${escapeXml(channelDescription)}</description>
    <language>en</language>
    <lastBuildDate>${escapeXml(lastBuildDate)}</lastBuildDate>
    <generator>Feral Podcast TypeScript RSS Engine 5.0</generator>
    <atom:link href="${escapeXml(selfUrl)}" rel="self" type="application/rss+xml" />
    <itunes:author>${escapeXml(show.author)}</itunes:author>
    <itunes:type>episodic</itunes:type>
    <itunes:explicit>${show.explicit ? 'yes' : 'no'}</itunes:explicit>
    <itunes:owner>
      <itunes:name>${escapeXml(show.author)}</itunes:name>
      <itunes:email>${escapeXml(show.email)}</itunes:email>
    </itunes:owner>
${show.image ? `    <itunes:image href="${escapeXml(show.image)}" />\n` : ''}${categoryXml}
${itemsXml}
  </channel>
</rss>
`;

  return {xml, episodeCount: episodes.length, showTitle: show.title};
}

function updateReadmeFeedBlock(baseUrl = DEFAULT_PUBLIC_BASE_URL): boolean {
  if (!fs.existsSync(README_PATH) || !fs.existsSync(INPUT_ROOT)) return false;
  const content = fs.readFileSync(README_PATH, 'utf-8');
  const start = '<!-- FEEDS-START -->';
  const end = '<!-- FEEDS-END -->';
  if (!content.includes(start) || !content.includes(end)) return false;

  const catalog = loadCatalog();
  const lines = catalog.shows.map((s) => {
    const base = `${baseUrl.replace(/\/$/, '')}/${s.slug}`;
    return `- **${s.title}**\n  Active: ${base}/rss.xml\n  Archive: ${base}/archive-rss.xml\n`;
  });

  const before = content.split(start)[0];
  const after = content.split(end)[1];
  const next = `${before}${start}\n${lines.join('\n')}\n${end}${after}`;
  fs.writeFileSync(README_PATH, next, 'utf-8');
  return true;
}

export function runGenerateFeedsPipeline(
  targetSlug?: string,
): PipelineRunResult {
  const logs: PipelineRunResult['logs'] = [];
  const updatedFiles: string[] = [];
  const feedsGenerated: PipelineRunResult['feedsGenerated'] = [];

  const catalog = loadCatalog();
  const targetShows = targetSlug
    ? catalog.shows.filter((s) => s.slug === validateSlug(targetSlug))
    : catalog.shows;

  if (targetShows.length === 0) {
    return {
      success: false,
      timestamp: new Date().toISOString(),
      summary: 'No matching shows found to build.',
      logs: [
        {
          level: 'error',
          scope: 'pipeline',
          message: 'No matching show directories found under inputs/show/.',
        },
      ],
      updatedFiles: [],
      feedsGenerated: [],
    };
  }

  for (const show of targetShows) {
    const showDir = resolveInside(INPUT_ROOT, show.slug);
    const mdFiles = collectMarkdownFiles(showDir);

    // Phase 1: Auto-inject missing 3-chunk GUIDs
    for (const filePath of mdFiles) {
      const raw = fs.readFileSync(filePath, 'utf-8');
      const parsed = matter(raw);
      const fm = (parsed.data ?? {}) as Record<string, unknown>;
      const currentGuid = String(fm.guid ?? '').trim();
      if (
        !currentGuid ||
        currentGuid === '[INSERT_UUID_HERE]' ||
        currentGuid === 'None'
      ) {
        const newGuid = generateThreeChunkGuid();
        fm.guid = newGuid;
        fs.writeFileSync(filePath, matter.stringify(parsed.content, fm), 'utf-8');
        const rel = path.relative(REPO_ROOT, filePath);
        updatedFiles.push(rel);
        logs.push({
          level: 'info',
          scope: show.slug,
          message: `Injected 3-chunk GUID (${newGuid}) into ${path.basename(filePath)}`,
        });
      }
    }

    // Phase 2: Build BOTH Active RSS (rss.xml) and Separate Archive RSS (archive-rss.xml)
    const activeFeed = buildRssXmlForShow(show.slug, DEFAULT_PUBLIC_BASE_URL, 'active');
    const archiveFeed = buildRssXmlForShow(show.slug, DEFAULT_PUBLIC_BASE_URL, 'archive');

    const outDir = resolveInside(OUTPUT_ROOT, show.slug);
    fs.mkdirSync(outDir, {recursive: true});

    const activeOutFile = path.join(outDir, 'rss.xml');
    fs.writeFileSync(activeOutFile, activeFeed.xml, 'utf-8');
    const activeByteSize = Buffer.byteLength(activeFeed.xml, 'utf-8');
    updatedFiles.push(path.relative(REPO_ROOT, activeOutFile));

    const archiveOutFile = path.join(outDir, 'archive-rss.xml');
    fs.writeFileSync(archiveOutFile, archiveFeed.xml, 'utf-8');
    const archiveByteSize = Buffer.byteLength(archiveFeed.xml, 'utf-8');
    updatedFiles.push(path.relative(REPO_ROOT, archiveOutFile));

    feedsGenerated.push({
      slug: show.slug,
      title: activeFeed.showTitle,
      episodeCount: activeFeed.episodeCount,
      archivedEpisodeCount: archiveFeed.episodeCount,
      byteSize: activeByteSize,
      archiveByteSize,
      rssUrl: `/api/feeds/${show.slug}/rss.xml`,
      archiveRssUrl: `/api/feeds/${show.slug}/archive-rss.xml`,
    });

    logs.push({
      level: 'success',
      scope: show.slug,
      message: `Built rss.xml (${activeFeed.episodeCount} active, ${(activeByteSize / 1024).toFixed(1)} KB) and archive-rss.xml (${archiveFeed.episodeCount} archived, ${(archiveByteSize / 1024).toFixed(1)} KB).`,
    });
  }

  if (updateReadmeFeedBlock()) {
    updatedFiles.push('README.md');
    logs.push({
      level: 'success',
      scope: 'readme',
      message: 'Synchronized README.md with active and archive feed URLs.',
    });
  }

  const totalActive = feedsGenerated.reduce((a, f) => a + f.episodeCount, 0);
  const totalArchived = feedsGenerated.reduce(
    (a, f) => a + f.archivedEpisodeCount,
    0,
  );

  return {
    success: true,
    timestamp: new Date().toISOString(),
    summary: `Rebuilt ${feedsGenerated.length} active + archive RSS feed pairs (${totalActive} active, ${totalArchived} archived).`,
    logs,
    updatedFiles,
    feedsGenerated,
  };
}

export function setEpisodeArchiveState(
  slug: string,
  episodeId: string,
  archive: boolean,
  skipRebuild = false,
): EpisodeRecord {
  const validSlug = validateSlug(slug);
  const decoded = decodeEpisodeId(episodeId);
  if (decoded.showSlug !== validSlug) {
    throw new Error('Episode does not belong to specified show');
  }

  const showDir = resolveInside(INPUT_ROOT, validSlug);
  const sourcePath = resolveInside(showDir, decoded.relativePath);
  if (!fs.existsSync(sourcePath)) {
    throw new Error('Episode file not found on disk');
  }

  const raw = fs.readFileSync(sourcePath, 'utf-8');
  const parsed = matter(raw);
  const fm = (parsed.data ?? {}) as Record<string, unknown>;
  const filename = path.basename(sourcePath);
  const season =
    Number.parseInt(String(fm.season ?? ''), 10) ||
    inferSeasonFromPath(decoded.relativePath) ||
    1;

  const targetDir = archive
    ? resolveInside(showDir, 'archive', 'seasons', String(season), 'episodes')
    : resolveInside(showDir, 'seasons', String(season), 'episodes');
  fs.mkdirSync(targetDir, {recursive: true});

  let targetPath = resolveInside(targetDir, filename);
  if (targetPath !== sourcePath && fs.existsSync(targetPath)) {
    const ext = path.extname(filename);
    const stem = path.basename(filename, ext);
    targetPath = resolveInside(
      targetDir,
      `${stem}_${Date.now().toString(36)}${ext}`,
    );
  }

  if (archive) {
    fm.archived = true;
    fm.archived_at = new Date().toISOString().replace(/\.\d{3}Z$/, 'Z');
    fm.season = season;
  } else {
    delete fm.archived;
    delete fm.archived_at;
    fm.season = season;
  }

  fs.writeFileSync(targetPath, matter.stringify(parsed.content, fm), 'utf-8');
  if (targetPath !== sourcePath && fs.existsSync(sourcePath)) {
    fs.unlinkSync(sourcePath);
  }

  if (!skipRebuild) {
    runGenerateFeedsPipeline(validSlug);
  }

  const nextRel = path.relative(showDir, targetPath).split(path.sep).join('/');
  const nextId = makeEpisodeId(validSlug, nextRel);
  const catalog = loadCatalog();
  const updated = catalog.episodes.find((e) => e.id === nextId);
  if (!updated) {
    throw new Error('Episode moved but failed to re-index');
  }
  return updated;
}

export function archiveAllActiveEpisodes(
  targetSlug?: string,
): PipelineRunResult {
  const logs: PipelineRunResult['logs'] = [];
  const updatedFiles: string[] = [];

  const catalog = loadCatalog();
  const targetShows = targetSlug
    ? catalog.shows.filter((s) => s.slug === validateSlug(targetSlug))
    : catalog.shows;

  let movedCount = 0;

  for (const show of targetShows) {
    const activeEps = catalog.episodes.filter(
      (e) => e.showSlug === show.slug && !e.archived,
    );
    for (const ep of activeEps) {
      const moved = setEpisodeArchiveState(show.slug, ep.id, true, true);
      movedCount++;
      updatedFiles.push(`inputs/show/${show.slug}/${moved.relativePath}`);
      logs.push({
        level: 'success',
        scope: show.slug,
        message: `Archived "${moved.title}" -> archive/seasons/${moved.season}/episodes/${moved.filename}`,
      });
    }
  }

  const genResult = runGenerateFeedsPipeline(targetSlug);

  return {
    success: true,
    timestamp: new Date().toISOString(),
    summary:
      movedCount > 0
        ? `Moved ${movedCount} episode${movedCount === 1 ? '' : 's'} into archive and rebuilt separate active and archive RSS XML feeds.`
        : 'All episodes in scope are already archived.',
    logs: [...logs, ...genResult.logs],
    updatedFiles: [...updatedFiles, ...genResult.updatedFiles],
    feedsGenerated: genResult.feedsGenerated,
  };
}

export function runNormalizePipeline(targetSlug?: string): PipelineRunResult {
  const logs: PipelineRunResult['logs'] = [];
  const updatedFiles: string[] = [];

  const catalog = loadCatalog();
  const targetShows = targetSlug
    ? catalog.shows.filter((s) => s.slug === validateSlug(targetSlug))
    : catalog.shows;

  for (const show of targetShows) {
    const showDir = resolveInside(INPUT_ROOT, show.slug);
    const legacyEpisodesDir = path.join(showDir, 'episodes');

    // Fix #1: Migrate legacy flat episodes/ into seasons/1/episodes/ (e.g. session-zero)
    if (fs.existsSync(legacyEpisodesDir)) {
      const targetDir = path.join(showDir, 'seasons', '1', 'episodes');
      fs.mkdirSync(targetDir, {recursive: true});
      const files = fs.readdirSync(legacyEpisodesDir);
      for (const f of files) {
        const src = path.join(legacyEpisodesDir, f);
        const dst = path.join(targetDir, f);
        if (fs.statSync(src).isFile()) {
          fs.renameSync(src, dst);
          updatedFiles.push(path.relative(REPO_ROOT, dst));
          logs.push({
            level: 'success',
            scope: show.slug,
            message: `Migrated ${f} from episodes/ to seasons/1/episodes/ for pipeline compatibility.`,
          });
        }
      }
      if (fs.readdirSync(legacyEpisodesDir).length === 0) {
        fs.rmdirSync(legacyEpisodesDir);
      }
    }

    const mdFiles = collectMarkdownFiles(showDir);
    for (const originalPath of mdFiles) {
      let currentPath = originalPath;
      const dir = path.dirname(currentPath);
      const originalName = path.basename(currentPath);

      // Fix #2: Clean irregular filenames (spaces / " copy.md")
      if (/\s/.test(originalName) || /copy\.md$/i.test(originalName)) {
        const cleanedName = originalName
          .replace(/\s+copy\.md$/i, '.md')
          .replace(/\s+/g, '_');
        const cleanedPath = path.join(dir, cleanedName);
        if (cleanedPath !== currentPath && !fs.existsSync(cleanedPath)) {
          fs.renameSync(currentPath, cleanedPath);
          currentPath = cleanedPath;
          updatedFiles.push(path.relative(REPO_ROOT, currentPath));
          logs.push({
            level: 'info',
            scope: show.slug,
            message: `Renamed irregular file "${originalName}" -> "${cleanedName}".`,
          });
        }
      }

      const raw = fs.readFileSync(currentPath, 'utf-8');
      const parsed = matter(raw);
      const fm = (parsed.data ?? {}) as Record<string, unknown>;
      const relFromShow = path
        .relative(showDir, currentPath)
        .split(path.sep)
        .join('/');
      const filename = path.basename(currentPath);
      const title = String(fm.title ?? filename.replace(/\.md$/, ''));

      let changed = false;
      const changes: string[] = [];

      // Season from folder structure
      const folderSeason = inferSeasonFromPath(relFromShow) ?? 1;
      if (Number(fm.season) !== folderSeason) {
        fm.season = folderSeason;
        changed = true;
        changes.push(`season=${folderSeason}`);
      }

      // Episode number
      if (fm.episode_number === undefined || fm.episode_number === '') {
        const epNum = inferEpisodeNumber(title, filename);
        if (epNum > 0) {
          fm.episode_number = epNum;
          changed = true;
          changes.push(`episode_number=${epNum}`);
        }
      }

      if (!fm.episode_type) {
        fm.episode_type = 'full';
        changed = true;
        changes.push('episode_type=full');
      }

      if (fm.explicit === undefined) {
        fm.explicit = 'no';
        changed = true;
        changes.push('explicit=no');
      }

      const currentGuid = String(fm.guid ?? '').trim();
      if (
        !currentGuid ||
        currentGuid === '[INSERT_UUID_HERE]' ||
        currentGuid === 'None'
      ) {
        fm.guid = generateThreeChunkGuid();
        changed = true;
        changes.push('guid');
      }

      const sections = parseMarkdownSections(parsed.content);
      const fallbackSummary =
        String(fm.summary ?? '').trim() ||
        sections.introText.slice(0, 320).trim();

      if (!String(fm.subtitle ?? '').trim() && fallbackSummary) {
        fm.subtitle = fallbackSummary.slice(0, 220);
        changed = true;
        changes.push('subtitle');
      }

      if (!String(fm.seo_description ?? '').trim() && fallbackSummary) {
        fm.seo_description = fallbackSummary.slice(0, 280);
        changed = true;
        changes.push('seo_description');
      }

      const currentTranscript = String(fm.transcript_url ?? '').trim();
      const audioUrl = String(fm.audio_url ?? '').trim();
      if (
        (!currentTranscript || currentTranscript === 'None') &&
        audioUrl &&
        !audioUrl.includes('[')
      ) {
        const baseName = audioUrl.split('/').pop()?.replace(/\.[^.]+$/, '') ?? '';
        if (baseName) {
          fm.transcript_url = `${R2_TRANSCRIPT_BASE}/${baseName}.vtt`;
          changed = true;
          changes.push('transcript_url');
        }
      }

      if (changed) {
        fs.writeFileSync(
          currentPath,
          matter.stringify(parsed.content, fm),
          'utf-8',
        );
        const rel = path.relative(REPO_ROOT, currentPath);
        if (!updatedFiles.includes(rel)) updatedFiles.push(rel);
        logs.push({
          level: 'success',
          scope: show.slug,
          message: `Normalized ${filename} (${changes.join(', ')}).`,
        });
      }
    }
  }

  return {
    success: true,
    timestamp: new Date().toISOString(),
    summary:
      updatedFiles.length > 0
        ? `Normalized ${updatedFiles.length} episode file${updatedFiles.length === 1 ? '' : 's'} across ${targetShows.length} show${targetShows.length === 1 ? '' : 's'}.`
        : 'All checked episodes are already normalized.',
    logs:
      logs.length > 0
        ? logs
        : [
            {
              level: 'info',
              scope: 'normalizer',
              message: 'Zero auto-fixable metadata gaps found.',
            },
          ],
    updatedFiles,
    feedsGenerated: [],
  };
}

export interface CreateShowInput {
  title: string;
  slug?: string;
  description: string;
  author: string;
  email: string;
  image: string;
  link: string;
  category: string;
  subcategory?: string;
  explicit?: boolean;
  startingSeason?: number;
}

export function createShowRecord(input: CreateShowInput): ShowRecord {
  const title = input.title.trim();
  if (!title) throw new Error('Show title is required');
  const slug = validateSlug(input.slug ? slugify(input.slug) : slugify(title));
  const showDir = resolveInside(INPUT_ROOT, slug);
  if (fs.existsSync(showDir)) {
    throw new Error(`A show with slug "${slug}" already exists.`);
  }

  const season = Math.max(1, Number(input.startingSeason) || 1);
  const episodesDir = path.join(showDir, 'seasons', String(season), 'episodes');
  fs.mkdirSync(episodesDir, {recursive: true});

  const yamlData: Record<string, string> = {
    title,
    description:
      input.description.trim() || `High-friction truths from ${title}.`,
    author: input.author.trim() || 'James Hood',
    email: input.email.trim() || 'jameshood118@gmail.com',
    image:
      input.image.trim() ||
      'https://pub-07726ae62cd8476aa3f863937841b23b.r2.dev/reports_from_the_node.png',
    link:
      input.link.trim() ||
      `https://jameshood118.github.io/feral-podcast/show/${slug}`,
    category: input.category.trim() || 'Technology',
    explicit: input.explicit ? 'yes' : 'no',
  };
  if (input.subcategory?.trim()) {
    yamlData.subcategory = input.subcategory.trim();
  }

  fs.writeFileSync(
    path.join(showDir, 'show.yaml'),
    yaml.dump(yamlData, {lineWidth: 100}),
    'utf-8',
  );

  runGenerateFeedsPipeline(slug);
  const catalog = loadCatalog();
  const created = catalog.shows.find((s) => s.slug === slug);
  if (!created) throw new Error('Failed to load newly created show');
  return created;
}

export function updateShowRecord(
  slug: string,
  input: Partial<CreateShowInput>,
): ShowRecord {
  const validSlug = validateSlug(slug);
  const showDir = resolveInside(INPUT_ROOT, validSlug);
  const yamlPath = path.join(showDir, 'show.yaml');
  if (!fs.existsSync(yamlPath)) {
    throw new Error(`Show "${validSlug}" does not exist.`);
  }
  const existing = (yaml.load(fs.readFileSync(yamlPath, 'utf-8')) ??
    {}) as Record<string, unknown>;

  const updated: Record<string, unknown> = {
    ...existing,
    ...(input.title !== undefined ? {title: input.title.trim()} : {}),
    ...(input.description !== undefined
      ? {description: input.description.trim()}
      : {}),
    ...(input.author !== undefined ? {author: input.author.trim()} : {}),
    ...(input.email !== undefined ? {email: input.email.trim()} : {}),
    ...(input.image !== undefined ? {image: input.image.trim()} : {}),
    ...(input.link !== undefined ? {link: input.link.trim()} : {}),
    ...(input.category !== undefined ? {category: input.category.trim()} : {}),
    ...(input.subcategory !== undefined
      ? {subcategory: input.subcategory.trim()}
      : {}),
    ...(input.explicit !== undefined
      ? {explicit: input.explicit ? 'yes' : 'no'}
      : {}),
  };

  if (!updated.subcategory) {
    delete updated.subcategory;
  }

  fs.writeFileSync(yamlPath, yaml.dump(updated, {lineWidth: 100}), 'utf-8');
  runGenerateFeedsPipeline(validSlug);
  const catalog = loadCatalog();
  const found = catalog.shows.find((s) => s.slug === validSlug);
  if (!found) throw new Error('Failed to reload updated show');
  return found;
}

export interface UpsertEpisodeInput {
  title: string;
  season: number;
  episodeNumber: number;
  date: string;
  guid?: string;
  audioUrl: string;
  fileSize?: string;
  duration: string;
  episodeType?: string;
  explicit?: boolean;
  subtitle?: string;
  summary?: string;
  seoTitle?: string;
  seoDescription?: string;
  transcriptUrl?: string;
  keywords?: string[];
  broadTopicChannel?: string;
  creator?: string;
  mediaType?: string;
  body: string;
}

export function createEpisodeRecord(
  slug: string,
  input: UpsertEpisodeInput,
): EpisodeRecord {
  const validSlug = validateSlug(slug);
  const showDir = resolveInside(INPUT_ROOT, validSlug);
  if (!fs.existsSync(showDir)) {
    throw new Error(`Show "${validSlug}" not found`);
  }

  const title = input.title.trim();
  if (!title) throw new Error('Episode title is required');

  const season = Math.max(1, Number(input.season) || 1);
  const episodeNumber = Math.max(1, Number(input.episodeNumber) || 1);
  const epPad = String(episodeNumber).padStart(2, '0');
  const titleSlug = slugify(title.replace(/^episode\s*\d+\s*:\s*/i, ''))
    .replace(/-/g, '_')
    .slice(0, 64);
  const filename = `ep_${epPad}_${titleSlug || 'transmission'}.md`;

  const episodesDir = resolveInside(
    showDir,
    'seasons',
    String(season),
    'episodes',
  );
  fs.mkdirSync(episodesDir, {recursive: true});

  let targetPath = resolveInside(episodesDir, filename);
  if (fs.existsSync(targetPath)) {
    targetPath = resolveInside(
      episodesDir,
      `ep_${epPad}_${titleSlug || 'transmission'}_${Date.now().toString(36)}.md`,
    );
  }

  const guid = input.guid?.trim() || generateThreeChunkGuid();
  const frontmatterObj: Record<string, unknown> = {
    title,
    date: input.date?.trim() || new Date().toISOString().replace(/\.\d{3}Z$/, 'Z'),
    guid,
    audio_url: input.audioUrl.trim(),
    file_size: String(input.fileSize || '0').trim(),
    duration: input.duration?.trim() || '00:00:00',
    season,
    episode_number: episodeNumber,
    episode_type: input.episodeType?.trim() || 'full',
    explicit: input.explicit ? 'yes' : 'no',
    subtitle: input.subtitle?.trim() || '',
    summary: input.summary?.trim() || '',
    seo_title: input.seoTitle?.trim() || title,
    seo_description: input.seoDescription?.trim() || input.summary?.trim() || '',
    transcript_url: input.transcriptUrl?.trim() || '',
    keywords: input.keywords?.filter(Boolean) ?? [],
    ...(input.broadTopicChannel?.trim()
      ? {broad_topic_channel: input.broadTopicChannel.trim()}
      : {}),
    ...(input.creator?.trim() ? {creator: input.creator.trim()} : {}),
    ...(input.mediaType?.trim() ? {media_type: input.mediaType.trim()} : {}),
  };

  const md = matter.stringify(input.body.trim() + '\n', frontmatterObj);
  fs.writeFileSync(targetPath, md, 'utf-8');
  runGenerateFeedsPipeline(validSlug);

  const rel = path.relative(showDir, targetPath).split(path.sep).join('/');
  const id = makeEpisodeId(validSlug, rel);
  const catalog = loadCatalog();
  const created = catalog.episodes.find((e) => e.id === id);
  if (!created) throw new Error('Episode saved but failed to index');
  return created;
}

export function updateEpisodeRecord(
  slug: string,
  episodeId: string,
  input: UpsertEpisodeInput,
): EpisodeRecord {
  const validSlug = validateSlug(slug);
  const decoded = decodeEpisodeId(episodeId);
  if (decoded.showSlug !== validSlug) {
    throw new Error('Episode does not belong to specified show');
  }
  const showDir = resolveInside(INPUT_ROOT, validSlug);
  const filePath = resolveInside(showDir, decoded.relativePath);
  if (!fs.existsSync(filePath)) {
    throw new Error('Episode file not found on disk');
  }

  const existing = matter(fs.readFileSync(filePath, 'utf-8'));
  const fm: Record<string, unknown> = {
    ...(existing.data as Record<string, unknown>),
    title: input.title.trim(),
    date: input.date.trim(),
    guid: input.guid?.trim() || String(existing.data.guid || generateThreeChunkGuid()),
    audio_url: input.audioUrl.trim(),
    file_size: String(input.fileSize ?? '0').trim(),
    duration: input.duration.trim() || '00:00:00',
    season: Math.max(1, Number(input.season) || 1),
    episode_number: Math.max(1, Number(input.episodeNumber) || 1),
    episode_type: input.episodeType?.trim() || 'full',
    explicit: input.explicit ? 'yes' : 'no',
    subtitle: input.subtitle?.trim() || '',
    summary: input.summary?.trim() || '',
    seo_title: input.seoTitle?.trim() || '',
    seo_description: input.seoDescription?.trim() || '',
    transcript_url: input.transcriptUrl?.trim() || '',
    keywords: input.keywords?.filter(Boolean) ?? [],
    ...(input.broadTopicChannel?.trim()
      ? {broad_topic_channel: input.broadTopicChannel.trim()}
      : {}),
    ...(input.creator?.trim() ? {creator: input.creator.trim()} : {}),
    ...(input.mediaType?.trim() ? {media_type: input.mediaType.trim()} : {}),
  };

  fs.writeFileSync(filePath, matter.stringify(input.body.trim() + '\n', fm), 'utf-8');
  runGenerateFeedsPipeline(validSlug);

  const catalog = loadCatalog();
  const updated = catalog.episodes.find((e) => e.id === episodeId);
  if (!updated) throw new Error('Episode updated but failed to reload');
  return updated;
}

export function getRawEpisodeFile(
  slug: string,
  episodeId: string,
): {filename: string; content: string} {
  const validSlug = validateSlug(slug);
  const decoded = decodeEpisodeId(episodeId);
  if (decoded.showSlug !== validSlug) {
    throw new Error('Episode does not belong to specified show');
  }
  const showDir = resolveInside(INPUT_ROOT, validSlug);
  const filePath = resolveInside(showDir, decoded.relativePath);
  if (!fs.existsSync(filePath)) {
    throw new Error('Episode file not found');
  }
  return {
    filename: path.basename(filePath),
    content: fs.readFileSync(filePath, 'utf-8'),
  };
}
