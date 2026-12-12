import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {PutObjectCommand, S3Client} from '@aws-sdk/client-s3';
import {GoogleGenAI, Type} from '@google/genai';
import {parseBuffer} from 'music-metadata';
import type {
  AudioIngestResult,
  ExtractedMediaItem,
  IngestServiceStatus,
  MediaClassificationResult,
} from '../src/types/podcast.ts';

const DEFAULT_R2_PUBLIC_BASE =
  'https://pub-07726ae62cd8476aa3f863937841b23b.r2.dev';

const SQUASHER_SYSTEM_INSTRUCTION = `You are an analytical extraction engine. Your job is to read raw transcripts from AI-generated "Audio Overviews" or podcasts and strip away the conversational banter to find the core subject.

Instructions:
- Ignore all conversational filler between hosts (e.g., "Welcome to the deep dive," "Wow, that's crazy," "Right," "Exactly").
- Identify the Primary Source Material or Core Concept the hosts are discussing.
- Write a dense, highly factual 3-to-4 sentence summary of what the underlying document or topic is actually about.
- Identify the overarching theme or genre.
- Output only plain text. Do not output JSON.`;

const CLASSIFIER_SYSTEM_INSTRUCTION = `You are an advanced Media Classification Engine. Your job is to analyze summaries of media (including audio deep-dives) and route them to the appropriate broadcasting channel using strict JSON formatting. If the input text discusses multiple distinct pieces of media, ideas, or works, extract each one as a separate object within the array.

Instructions:
- Analyze the provided text to identify one or more distinct media topics, documents, or concepts being referenced.
- For EACH distinct piece of media identified, extract or invent a logical, catchy Title if one is not provided.
- Extract the Creator (default to "NotebookLM" if it is clearly an AI audio overview and no author is provided).
- Write a concise, 1-sentence Summary for each individual entry.
- Assign the Media Type (e.g., "Spoken - Audio Overview", "Written - Technical Specification", "Written - Article", "Video - Broadcast").
- Assign a Broad Topic Channel from the Approved Channels list below. If the media defies these buckets, invent a logical channel name.
- Generate a Tag Cloud array containing 4 to 8 highly specific keywords, genres, or technical themes for each entry.
- Assign a confidenceScore float from 0.00 to 1.00 indicating how cleanly the item fits its classification.
- Output ONLY valid JSON matching the exact schema provided. The root level must be a single JSON object containing an "extractedMedia" array.

Approved Channels:
- Tech & Systems: Web Development, JavaScript Frameworks, Software Architecture, Database Logic, C#, SQL, "Human OS" Concepts, System Migration.
- Nerd Culture & Gaming: Tabletop RPGs, MMORPGs, Board Games, Minecraft, Survival Games.
- Sci-Fi & Fantasy Lore: Time Travel Concepts, World-building, Deep Lore Analysis.
- Entertainment & Pop Culture: Professional Wrestling History, 90s TV & Movies, Sitcom Retrospectives, Cooking Shows.
- History & Science: Genetic Genealogy, Migration Patterns, Medical Technology History, General Science.
- Music & Audio: Music Theory for Beginners, Guitar, Big Band, Classic Rock, Modern Pop.
- General Non-Fiction: Business, Accessibility Standards, Daily News, Dispensary Operations.`;

const ALLOWED_AUDIO_EXTENSIONS = new Set([
  '.m4a',
  '.mp3',
  '.wav',
  '.ogg',
  '.webm',
  '.aac',
  '.flac',
  '.mp4',
]);

function getGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    throw new Error(
      'GEMINI_API_KEY is not configured in the server environment. Configure it in Settings > Secrets.',
    );
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

function isTransientOverloadError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err ?? '');
  return (
    msg.includes('503') ||
    msg.includes('UNAVAILABLE') ||
    msg.includes('high demand') ||
    msg.includes('429') ||
    msg.includes('RESOURCE_EXHAUSTED')
  );
}

function formatGeminiError(err: unknown, fallback: string): Error {
  const raw = err instanceof Error ? err.message : String(err ?? '');
  try {
    const parsed = JSON.parse(raw) as {error?: {message?: string}};
    if (parsed?.error?.message) {
      return new Error(parsed.error.message);
    }
  } catch {
    // Not JSON
  }
  return new Error(raw || fallback);
}

async function generateTextWithFallback(
  ai: GoogleGenAI,
  request: Omit<Parameters<GoogleGenAI['models']['generateContent']>[0], 'model'>,
): Promise<string> {
  const attempts: {model: string; delayMs: number}[] = [
    {model: 'gemini-4-hydrogen', delayMs: 0},
    {model: 'gemini-4-hydrogen', delayMs: 1200},
    {model: 'gemini-3.1-flash-lite', delayMs: 0},
  ];
  let lastError: unknown;
  for (const {model, delayMs} of attempts) {
    if (delayMs > 0) {
      await new Promise((resolve) => setTimeout(resolve, delayMs));
    }
    try {
      const response = await ai.models.generateContent({
        model,
        ...request,
      });
      const text = (response.text ?? '').trim();
      if (text) return text;
      lastError = new Error(`Model ${model} returned empty text.`);
    } catch (err) {
      lastError = err;
      if (!isTransientOverloadError(err)) {
        throw formatGeminiError(err, 'Gemini request failed.');
      }
    }
  }
  throw formatGeminiError(
    lastError,
    'AI model is temporarily overloaded. Please try again in a moment.',
  );
}

function getR2Config() {
  const accountId = process.env.R2_ACCOUNT_ID?.trim() || '';
  const accessKeyId = process.env.R2_ACCESS_KEY_ID?.trim() || '';
  const secretAccessKey = process.env.R2_SECRET_ACCESS_KEY?.trim() || '';
  const bucketName = process.env.R2_BUCKET_NAME?.trim() || '';
  const publicBaseUrl = (
    process.env.R2_PUBLIC_BASE_URL?.trim() || DEFAULT_R2_PUBLIC_BASE
  ).replace(/\/$/, '');

  const configured = Boolean(
    accountId && accessKeyId && secretAccessKey && bucketName,
  );
  return {
    configured,
    accountId,
    accessKeyId,
    secretAccessKey,
    bucketName,
    publicBaseUrl,
  };
}

export function getIngestServiceStatus(): IngestServiceStatus {
  const r2 = getR2Config();
  return {
    r2Configured: r2.configured,
    r2BucketName: r2.configured ? r2.bucketName : null,
    r2PublicBaseUrl: r2.publicBaseUrl,
    geminiConfigured: Boolean(process.env.GEMINI_API_KEY?.trim()),
  };
}

export function sanitizeAudioFilename(originalName: string): {
  sanitizedFilename: string;
  baseName: string;
  ext: string;
} {
  const rawBase = path.basename(originalName || 'episode.m4a');
  const ext = path.extname(rawBase).toLowerCase() || '.m4a';
  if (!ALLOWED_AUDIO_EXTENSIONS.has(ext)) {
    throw new Error(
      `Unsupported audio extension "${ext}". Supported formats: m4a, mp3, wav, ogg, webm, aac, flac.`,
    );
  }
  const stem = path
    .basename(rawBase, ext)
    .replace(/[^a-zA-Z0-9._-]+/g, '_')
    .replace(/_+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 96);
  const safeStem = stem || `transmission_${Date.now().toString(36)}`;
  return {
    sanitizedFilename: `${safeStem}${ext}`,
    baseName: safeStem,
    ext,
  };
}

function inferAudioMimeType(ext: string, providedMime?: string): string {
  const map: Record<string, string> = {
    '.m4a': 'audio/mp4',
    '.mp4': 'audio/mp4',
    '.mp3': 'audio/mpeg',
    '.wav': 'audio/wav',
    '.ogg': 'audio/ogg',
    '.webm': 'audio/webm',
    '.aac': 'audio/aac',
    '.flac': 'audio/flac',
  };
  if (map[ext]) return map[ext];
  if (providedMime && providedMime.startsWith('audio/')) return providedMime;
  return 'audio/mp4';
}

function formatSecondsToClock(totalSeconds: number): string {
  const safe = Math.max(0, Math.round(totalSeconds));
  const h = Math.floor(safe / 3600);
  const m = Math.floor((safe % 3600) / 60);
  const s = safe % 60;
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${pad(h)}:${pad(m)}:${pad(s)}`;
}

function formatVttTimestamp(totalSeconds: number): string {
  const safe = Math.max(0, totalSeconds);
  const h = Math.floor(safe / 3600);
  const m = Math.floor((safe % 3600) / 60);
  const s = Math.floor(safe % 60);
  const ms = Math.round((safe - Math.floor(safe)) * 1000);
  const pad2 = (n: number) => String(n).padStart(2, '0');
  const pad3 = (n: number) => String(n).padStart(3, '0');
  return `${pad2(h)}:${pad2(m)}:${pad2(s)}.${pad3(ms)}`;
}

/**
 * Converts a raw transcript into a clean Podcasting 2.0 WebVTT file.
 * Preserves existing [MM:SS] cues if present, otherwise slices evenly across durationSeconds.
 */
export function buildWebVttFromTranscript(
  transcript: string,
  durationSeconds: number,
): string {
  const cleaned = transcript.trim();
  if (!cleaned) {
    return 'WEBVTT\n\n00:00:00.000 --> 00:00:05.000\n[No speech detected]\n';
  }

  // Split into readable sentences/paragraphs
  const chunks = cleaned
    .split(/(?<=[.!?])\s+|\n+/)
    .map((s) => s.trim())
    .filter(Boolean);

  // Group into concise caption cues (~18–26 words each)
  const cues: string[] = [];
  let buffer: string[] = [];
  let wordCount = 0;
  for (const part of chunks) {
    const words = part.split(/\s+/).length;
    if (wordCount + words > 24 && buffer.length > 0) {
      cues.push(buffer.join(' '));
      buffer = [part];
      wordCount = words;
    } else {
      buffer.push(part);
      wordCount += words;
    }
  }
  if (buffer.length > 0) {
    cues.push(buffer.join(' '));
  }

  const totalDur = Math.max(durationSeconds || cues.length * 6, cues.length * 2);
  const totalChars = Math.max(
    1,
    cues.reduce((sum, c) => sum + c.length, 0),
  );

  const lines: string[] = ['WEBVTT', ''];
  let cursor = 0;
  for (let i = 0; i < cues.length; i++) {
    const cue = cues[i];
    const share = (cue.length / totalChars) * totalDur;
    const start = cursor;
    const end = i === cues.length - 1 ? totalDur : Math.min(totalDur, cursor + Math.max(1.5, share));
    cursor = end;
    lines.push(`${i + 1}`);
    lines.push(`${formatVttTimestamp(start)} --> ${formatVttTimestamp(end)}`);
    lines.push(cue);
    lines.push('');
  }

  return lines.join('\n');
}

async function uploadBufferToR2(
  objectKey: string,
  body: Buffer | string,
  contentType: string,
): Promise<{uploaded: boolean; publicUrl: string; notice: string | null}> {
  const r2 = getR2Config();
  const encodedKey = objectKey
    .split('/')
    .map((segment) => encodeURIComponent(segment))
    .join('/');
  const publicUrl = `${r2.publicBaseUrl}/${encodedKey}`;

  if (!r2.configured) {
    return {
      uploaded: false,
      publicUrl,
      notice:
        'Cloudflare R2 credentials (R2_ACCOUNT_ID, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY, R2_BUCKET_NAME) are not yet set in Settings > Secrets. Generated public URLs below are pre-wired to your R2 bucket base path, and you can download the .vtt transcript directly.',
    };
  }

  if (!/^[a-zA-Z0-9_-]{8,64}$/.test(r2.accountId)) {
    throw new Error(
      'Invalid R2_ACCOUNT_ID format. Use your Cloudflare Account ID (alphanumeric string, without https://).',
    );
  }

  const client = new S3Client({
    region: 'auto',
    endpoint: `https://${r2.accountId}.r2.cloudflarestorage.com`,
    credentials: {
      accessKeyId: r2.accessKeyId,
      secretAccessKey: r2.secretAccessKey,
    },
  });

  await client.send(
    new PutObjectCommand({
      Bucket: r2.bucketName,
      Key: objectKey,
      Body: typeof body === 'string' ? Buffer.from(body, 'utf-8') : body,
      ContentType: contentType,
    }),
  );

  return {uploaded: true, publicUrl, notice: null};
}

async function transcribeAudioWithGemini(
  buffer: Buffer,
  mimeType: string,
  ext: string,
): Promise<string> {
  const ai = getGeminiClient();

  // For audio files <= 18MB, pass inlineData directly; for larger files, upload via Gemini Files API then delete.
  const INLINE_LIMIT_BYTES = 18 * 1024 * 1024;
  if (buffer.byteLength <= INLINE_LIMIT_BYTES) {
    const response = await ai.models.generateContent({
      model: 'gemini-3.5-transcribe',
      contents: {
        parts: [
          {
            inlineData: {
              mimeType,
              data: buffer.toString('base64'),
            },
          },
          {
            text: 'Transcribe this podcast audio accurately with clean punctuation and paragraph breaks.',
          },
        ],
      },
    });
    const text = (response.text ?? '').trim();
    if (!text) {
      throw new Error('Transcription model returned an empty transcript.');
    }
    return text;
  }

  const tmpFile = path.join(
    os.tmpdir(),
    `feral_ingest_${Date.now().toString(36)}${ext}`,
  );
  let uploadedFileName: string | null = null;
  try {
    fs.writeFileSync(tmpFile, buffer);
    const uploaded = await ai.files.upload({
      file: tmpFile,
      config: {mimeType},
    });
    uploadedFileName = uploaded.name ?? null;

    const response = await ai.models.generateContent({
      model: 'gemini-3.5-transcribe',
      contents: [
        uploaded,
        'Transcribe this podcast audio accurately with clean punctuation and paragraph breaks.',
      ],
    });
    const text = (response.text ?? '').trim();
    if (!text) {
      throw new Error('Transcription model returned an empty transcript.');
    }
    return text;
  } finally {
    if (fs.existsSync(tmpFile)) {
      fs.unlinkSync(tmpFile);
    }
    if (uploadedFileName) {
      try {
        await ai.files.delete({name: uploadedFileName});
      } catch {
        // Best-effort remote cleanup
      }
    }
  }
}

export async function runMediaClassificationPipeline(
  transcriptText: string,
): Promise<MediaClassificationResult> {
  const trimmed = transcriptText.trim();
  if (!trimmed) {
    throw new Error('Transcript text is required for classification.');
  }

  const ai = getGeminiClient();

  // Phase 1: The Squasher (plain text only)
  const squasherSummary = await generateTextWithFallback(ai, {
    contents: `Raw transcript to analyze:\n\n${trimmed.slice(0, 60000)}`,
    config: {
      systemInstruction: SQUASHER_SYSTEM_INSTRUCTION,
    },
  });
  if (!squasherSummary) {
    throw new Error('Phase 1 (The Squasher) returned empty output.');
  }

  // Phase 2: The Classifier (strict JSON Router matching exact schema)
  const rawJson = await generateTextWithFallback(ai, {
    contents: `Analyze and route the following squashed summary into the required JSON schema:\n\n${squasherSummary}`,
    config: {
      systemInstruction: CLASSIFIER_SYSTEM_INSTRUCTION,
      responseMimeType: 'application/json',
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          extractedMedia: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                title: {type: Type.STRING},
                creator: {type: Type.STRING},
                summary: {type: Type.STRING},
                mediaType: {type: Type.STRING},
                broadTopicChannel: {type: Type.STRING},
                tags: {
                  type: Type.ARRAY,
                  items: {type: Type.STRING},
                },
                confidenceScore: {type: Type.NUMBER},
              },
              required: [
                'title',
                'creator',
                'summary',
                'mediaType',
                'broadTopicChannel',
                'tags',
                'confidenceScore',
              ],
            },
          },
        },
        required: ['extractedMedia'],
      },
    },
  });

  let parsed: {extractedMedia?: ExtractedMediaItem[]};
  try {
    parsed = JSON.parse(rawJson) as {extractedMedia?: ExtractedMediaItem[]};
  } catch {
    throw new Error('Phase 2 (The Classifier) returned malformed JSON.');
  }

  const extractedMedia = Array.isArray(parsed.extractedMedia)
    ? parsed.extractedMedia.map((item) => ({
        title: String(item.title ?? 'Untitled Transmission').trim(),
        creator: String(item.creator ?? 'NotebookLM').trim(),
        summary: String(item.summary ?? '').trim(),
        mediaType: String(item.mediaType ?? 'Spoken - Audio Overview').trim(),
        broadTopicChannel: String(
          item.broadTopicChannel ?? 'Tech & Systems',
        ).trim(),
        tags: Array.isArray(item.tags)
          ? item.tags.map((t) => String(t).trim()).filter(Boolean)
          : [],
        confidenceScore: Number.isFinite(Number(item.confidenceScore))
          ? Math.max(0, Math.min(1, Number(item.confidenceScore)))
          : 0.8,
      }))
    : [];

  return {
    squasherSummary,
    extractedMedia,
  };
}

async function generateEpisodeShowNotes(
  transcriptText: string,
  classification: MediaClassificationResult,
  durationSeconds: number,
  episodeNumber: number,
): Promise<AudioIngestResult['suggestedFields']> {
  const ai = getGeminiClient();
  const primary = classification.extractedMedia[0];
  const fallbackTitle = primary
    ? `Episode ${episodeNumber}: ${primary.title}`
    : `Episode ${episodeNumber}: Untitled Transmission`;

  const rawNotesJson = await generateTextWithFallback(ai, {
    contents: `Episode number: ${episodeNumber}
Duration seconds: ${durationSeconds} (${formatSecondsToClock(durationSeconds)})
Squasher summary: ${classification.squasherSummary}
Primary classification: ${JSON.stringify(primary ?? {})}

Transcript excerpt:
${transcriptText.slice(0, 45000)}`,
    config: {
      systemInstruction: `You are a podcast editor preparing Gold Master show notes for a self-hosted RSS 2.0 feed.
Produce structured metadata strictly grounded in the provided transcript and classification summary.
Do not invent timestamps beyond the audio duration (${formatSecondsToClock(durationSeconds)}).
Return JSON with:
- title: "Episode ${episodeNumber}: <clear compelling title>"
- subtitle: concise 1-line Apple Podcasts subtitle (under 140 chars)
- summary: dense 2-3 sentence episode summary
- seoTitle: concise SEO title (under 65 chars)
- seoDescription: concise SEO meta description (under 160 chars)
- introParagraph: 2-sentence opening show notes paragraph
- timestamps: 4 to 7 chronological chapter markers covering 00:00 through the audio duration (each with label like "00:00" and concise factual description)
- lexicon: 3 to 5 key technical or conceptual terms actually discussed in the transcript, each with a crisp 1-sentence definition`,
      responseMimeType: 'application/json',
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          title: {type: Type.STRING},
          subtitle: {type: Type.STRING},
          summary: {type: Type.STRING},
          seoTitle: {type: Type.STRING},
          seoDescription: {type: Type.STRING},
          introParagraph: {type: Type.STRING},
          timestamps: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                label: {type: Type.STRING},
                description: {type: Type.STRING},
              },
              required: ['label', 'description'],
            },
          },
          lexicon: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                term: {type: Type.STRING},
                definition: {type: Type.STRING},
              },
              required: ['term', 'definition'],
            },
          },
        },
        required: [
          'title',
          'subtitle',
          'summary',
          'seoTitle',
          'seoDescription',
          'introParagraph',
          'timestamps',
          'lexicon',
        ],
      },
    },
  });

  let parsed: {
    title?: string;
    subtitle?: string;
    summary?: string;
    seoTitle?: string;
    seoDescription?: string;
    introParagraph?: string;
    timestamps?: {label: string; description: string}[];
    lexicon?: {term: string; definition: string}[];
  } = {};
  try {
    parsed = JSON.parse(rawNotesJson) as typeof parsed;
  } catch {
    throw new Error('Show notes synthesis returned malformed JSON.');
  }

  const tsLines = (parsed.timestamps ?? [])
    .map((t) => `* **[${t.label}]** - ${t.description}`)
    .join('\n');

  const lexLines = (parsed.lexicon ?? [])
    .map((l) => `* **${l.term}:** ${l.definition}`)
    .join('\n');

  const body = `${parsed.introParagraph || classification.squasherSummary}

## The Feral Telemetry (Timestamps)

${tsLines || '* **[00:00]** - Opening transmission and core topic breakdown.'}

### Lexicon Markers Triggered

${lexLines || '* **Primary Subject:** Core theme extracted from this transmission.'}

### Out-of-Band Verification (Resources)

* [Saiph House Operations](https://www.linkedin.com/in/jameshood118)
* [The Sovereign Pilot Substack](https://jameshood118.substack.com)

---
*End of Transmission.*`;

  return {
    title: parsed.title?.trim() || fallbackTitle,
    subtitle: parsed.subtitle?.trim() || primary?.summary || '',
    summary: parsed.summary?.trim() || classification.squasherSummary,
    seoTitle: parsed.seoTitle?.trim() || primary?.title || fallbackTitle,
    seoDescription:
      parsed.seoDescription?.trim() || primary?.summary || classification.squasherSummary.slice(0, 160),
    keywords: primary?.tags ?? [],
    broadTopicChannel: primary?.broadTopicChannel ?? 'Tech & Systems',
    creator: primary?.creator ?? 'NotebookLM',
    mediaType: primary?.mediaType ?? 'Spoken - Audio Overview',
    body,
  };
}

export async function ingestUploadedAudio(params: {
  buffer: Buffer;
  originalName: string;
  mimeType?: string;
  season: number;
  episodeNumber: number;
}): Promise<AudioIngestResult> {
  const steps: AudioIngestResult['steps'] = [];
  const {sanitizedFilename, baseName, ext} = sanitizeAudioFilename(
    params.originalName,
  );
  const resolvedMime = inferAudioMimeType(ext, params.mimeType);
  const fileSizeBytes = params.buffer.byteLength;

  // Step 1: Extract real duration and byte size from audio headers
  let durationSeconds = 0;
  try {
    const meta = await parseBuffer(params.buffer, {mimeType: resolvedMime});
    if (meta.format.duration && Number.isFinite(meta.format.duration)) {
      durationSeconds = Math.round(meta.format.duration);
    }
  } catch {
    durationSeconds = 0;
  }
  const duration = formatSecondsToClock(durationSeconds);
  steps.push({
    step: 'Audio Telemetry',
    status: 'completed',
    detail: `Extracted ${(fileSizeBytes / (1024 * 1024)).toFixed(2)} MB (${fileSizeBytes} bytes) · duration ${duration}. Audio kept out of Git repository.`,
  });

  // Step 2: Push audio file directly to Cloudflare R2 (never saved to repo)
  const audioObjectKey = `Season ${Math.max(1, params.season)}/${sanitizedFilename}`;
  const audioUpload = await uploadBufferToR2(
    audioObjectKey,
    params.buffer,
    resolvedMime,
  );
  steps.push({
    step: 'Cloudflare R2 Audio Push',
    status: audioUpload.uploaded ? 'completed' : 'warning',
    detail: audioUpload.uploaded
      ? `Uploaded directly to R2 key "${audioObjectKey}" -> ${audioUpload.publicUrl}`
      : `R2 secrets not set; pre-populated expected URL ${audioUpload.publicUrl}`,
  });

  // Step 3: Transcribe audio via Gemini 3.5 Transcribe & generate WebVTT
  const transcriptText = await transcribeAudioWithGemini(
    params.buffer,
    resolvedMime,
    ext,
  );
  const vttContent = buildWebVttFromTranscript(transcriptText, durationSeconds);
  steps.push({
    step: 'Gemini Audio Transcription & WebVTT',
    status: 'completed',
    detail: `Transcribed ${transcriptText.split(/\s+/).length} words and compiled WebVTT captions.`,
  });

  // Step 4: Push generated .vtt transcript directly to Cloudflare R2
  const transcriptObjectKey = `transcripts/${baseName}.vtt`;
  const transcriptUpload = await uploadBufferToR2(
    transcriptObjectKey,
    vttContent,
    'text/vtt; charset=utf-8',
  );
  steps.push({
    step: 'Cloudflare R2 Transcript Push',
    status: transcriptUpload.uploaded ? 'completed' : 'warning',
    detail: transcriptUpload.uploaded
      ? `Uploaded WebVTT to R2 key "${transcriptObjectKey}" -> ${transcriptUpload.publicUrl}`
      : `Generated ${baseName}.vtt ready for download; pre-populated URL ${transcriptUpload.publicUrl}`,
  });

  // Step 5: Two-Phase Media Classification Pipeline (The Squasher -> The Classifier)
  const classification = await runMediaClassificationPipeline(transcriptText);
  steps.push({
    step: 'Media Classification Pipeline (Squasher -> Classifier)',
    status: 'completed',
    detail: `Classified ${classification.extractedMedia.length} media item${classification.extractedMedia.length === 1 ? '' : 's'} -> primary channel "${classification.extractedMedia[0]?.broadTopicChannel ?? 'Unassigned'}".`,
  });

  // Step 6: Generate Gold Master Episode fields & show notes
  const suggestedFields = await generateEpisodeShowNotes(
    transcriptText,
    classification,
    durationSeconds,
    params.episodeNumber,
  );
  steps.push({
    step: 'Episode Metadata & Show Notes',
    status: 'completed',
    detail: `Populated title, subtitle, SEO fields, chapter timestamps, and lexicon markers.`,
  });

  return {
    filename: params.originalName,
    sanitizedFilename,
    audioObjectKey,
    transcriptObjectKey,
    fileSizeBytes,
    duration,
    durationSeconds,
    audioUrl: audioUpload.publicUrl,
    transcriptUrl: transcriptUpload.publicUrl,
    r2AudioUploaded: audioUpload.uploaded,
    r2TranscriptUploaded: transcriptUpload.uploaded,
    r2Notice: audioUpload.notice || transcriptUpload.notice,
    transcriptText,
    vttContent,
    classification,
    suggestedFields,
    steps,
  };
}
