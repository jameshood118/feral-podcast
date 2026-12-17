import fs from 'node:fs';
import path from 'node:path';
import express from 'express';
import multer from 'multer';
import {createServer as createViteServer} from 'vite';
import {
  buildManagedRepoTarGz,
  computeGitHubDiff,
  getGitHubSyncStatus,
  pushManagedRepoToGitHub,
} from './server/githubSyncEngine.ts';
import {
  getIngestServiceStatus,
  ingestUploadedAudio,
  runMediaClassificationPipeline,
} from './server/ingestEngine.ts';
import {
  archiveAllActiveEpisodes,
  buildRssXmlForShow,
  createEpisodeRecord,
  createShowRecord,
  getRawEpisodeFile,
  loadCatalog,
  runGenerateFeedsPipeline,
  runNormalizePipeline,
  setEpisodeArchiveState,
  updateEpisodeRecord,
  updateShowRecord,
  validateSlug,
} from './server/podcastEngine.ts';

const PORT = Number(process.env.PORT) || 3000;
const IS_PROD = process.env.NODE_ENV === 'production';

// Ephemeral in-memory upload buffer (never stored in Git repository; max 150 MB)
const audioUpload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: 150 * 1024 * 1024,
    files: 1,
  },
});

async function startServer() {
  const app = express();
  app.use(express.json({limit: '2mb'}));

  // Catalog endpoint (shows, episodes, lexicon, audit, patch notes)
  app.get('/api/catalog', (_req, res) => {
    try {
      const catalog = loadCatalog();
      res.json(catalog);
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Failed to load catalog',
      });
    }
  });

  // Live active channel RSS 2.0 + Apple Podcasts + Podcasting 2.0 XML feed endpoint
  app.get('/api/feeds/:slug/rss.xml', (req, res) => {
    try {
      const slug = validateSlug(req.params.slug);
      const protocol = req.headers['x-forwarded-proto'] || req.protocol || 'https';
      const host = req.headers['x-forwarded-host'] || req.get('host');
      const baseUrl = host
        ? `${protocol}://${host}/api/feeds`
        : 'https://jameshood118.github.io/feral-podcast/outputs/show';
      const {xml} = buildRssXmlForShow(slug, baseUrl, 'active');
      res.setHeader('Content-Type', 'application/rss+xml; charset=utf-8');
      res.send(xml);
    } catch (err) {
      res.status(404).json({
        error: err instanceof Error ? err.message : 'Feed not found',
      });
    }
  });

  // Separate archived episodes RSS XML feed endpoint
  app.get('/api/feeds/:slug/archive-rss.xml', (req, res) => {
    try {
      const slug = validateSlug(req.params.slug);
      const protocol = req.headers['x-forwarded-proto'] || req.protocol || 'https';
      const host = req.headers['x-forwarded-host'] || req.get('host');
      const baseUrl = host
        ? `${protocol}://${host}/api/feeds`
        : 'https://jameshood118.github.io/feral-podcast/outputs/show';
      const {xml} = buildRssXmlForShow(slug, baseUrl, 'archive');
      res.setHeader('Content-Type', 'application/rss+xml; charset=utf-8');
      res.send(xml);
    } catch (err) {
      res.status(404).json({
        error: err instanceof Error ? err.message : 'Archive feed not found',
      });
    }
  });

  // Run RSS feed generation pipeline (generate_feed.py TypeScript port)
  app.post('/api/pipeline/generate', (req, res) => {
    try {
      const showSlug =
        typeof req.body?.showSlug === 'string' && req.body.showSlug.trim()
          ? req.body.showSlug.trim()
          : undefined;
      const result = runGenerateFeedsPipeline(showSlug);
      res.json(result);
    } catch (err) {
      res.status(400).json({
        error: err instanceof Error ? err.message : 'Feed generation failed',
      });
    }
  });

  // Run metadata normalizer sweep (fix_episodes.py TypeScript port across all shows)
  app.post('/api/pipeline/normalize', (req, res) => {
    try {
      const showSlug =
        typeof req.body?.showSlug === 'string' && req.body.showSlug.trim()
          ? req.body.showSlug.trim()
          : undefined;
      const result = runNormalizePipeline(showSlug);
      res.json(result);
    } catch (err) {
      res.status(400).json({
        error: err instanceof Error ? err.message : 'Normalization failed',
      });
    }
  });

  // Bulk archive all currently active episodes for one show or all shows
  app.post('/api/pipeline/archive-all', (req, res) => {
    try {
      const showSlug =
        typeof req.body?.showSlug === 'string' && req.body.showSlug.trim()
          ? req.body.showSlug.trim()
          : undefined;
      const result = archiveAllActiveEpisodes(showSlug);
      res.json(result);
    } catch (err) {
      res.status(400).json({
        error: err instanceof Error ? err.message : 'Archive all failed',
      });
    }
  });

  // Create new show (new_show.py TypeScript port)
  app.post('/api/shows', (req, res) => {
    try {
      const created = createShowRecord(req.body ?? {});
      res.status(201).json(created);
    } catch (err) {
      res.status(400).json({
        error: err instanceof Error ? err.message : 'Could not create show',
      });
    }
  });

  // Update show metadata
  app.put('/api/shows/:slug', (req, res) => {
    try {
      const updated = updateShowRecord(req.params.slug, req.body ?? {});
      res.json(updated);
    } catch (err) {
      res.status(400).json({
        error: err instanceof Error ? err.message : 'Could not update show',
      });
    }
  });

  // Create new episode markdown file
  app.post('/api/shows/:slug/episodes', (req, res) => {
    try {
      const created = createEpisodeRecord(req.params.slug, req.body ?? {});
      res.status(201).json(created);
    } catch (err) {
      res.status(400).json({
        error: err instanceof Error ? err.message : 'Could not create episode',
      });
    }
  });

  // Update existing episode markdown file
  app.put('/api/shows/:slug/episodes/:id', (req, res) => {
    try {
      const updated = updateEpisodeRecord(
        req.params.slug,
        req.params.id,
        req.body ?? {},
      );
      res.json(updated);
    } catch (err) {
      res.status(400).json({
        error: err instanceof Error ? err.message : 'Could not update episode',
      });
    }
  });

  // Move episode between Active channel (rss.xml) and Archive (archive-rss.xml)
  app.post('/api/shows/:slug/episodes/:id/archive', (req, res) => {
    try {
      const archived = Boolean(req.body?.archived);
      const updated = setEpisodeArchiveState(
        req.params.slug,
        req.params.id,
        archived,
      );
      res.json(updated);
    } catch (err) {
      res.status(400).json({
        error: err instanceof Error ? err.message : 'Could not update archive status',
      });
    }
  });

  // Get raw markdown file for repo export
  app.get('/api/shows/:slug/episodes/:id/raw', (req, res) => {
    try {
      const file = getRawEpisodeFile(req.params.slug, req.params.id);
      res.json(file);
    } catch (err) {
      res.status(404).json({
        error: err instanceof Error ? err.message : 'File not found',
      });
    }
  });

  // Ingest service readiness status (non-secret boolean flags only)
  app.get('/api/ingest/status', (_req, res) => {
    res.json(getIngestServiceStatus());
  });

  // Upload audio directly to Cloudflare R2 (never written to repo), transcribe to WebVTT,
  // upload .vtt to R2, run Two-Phase Squasher -> Classifier pipeline, and synthesize episode metadata.
  app.post('/api/ingest/audio', (req, res) => {
    audioUpload.single('audio')(req, res, async (uploadErr) => {
      if (uploadErr) {
        if (uploadErr instanceof multer.MulterError) {
          const message =
            uploadErr.code === 'LIMIT_FILE_SIZE'
              ? 'Audio file exceeds the 150 MB upload limit.'
              : `Upload error: ${uploadErr.message}`;
          res.status(400).json({error: message});
          return;
        }
        res.status(400).json({
          error:
            uploadErr instanceof Error
              ? uploadErr.message
              : 'Invalid audio upload payload.',
        });
        return;
      }

      if (!req.file || !req.file.buffer || req.file.buffer.byteLength === 0) {
        res.status(400).json({
          error: 'No audio file uploaded. Please attach an audio file under field "audio".',
        });
        return;
      }

      const rawSeason = Number.parseInt(String(req.body?.season ?? '1'), 10);
      const rawEpisode = Number.parseInt(
        String(req.body?.episodeNumber ?? '1'),
        10,
      );
      const season = Number.isFinite(rawSeason)
        ? Math.min(999, Math.max(1, rawSeason))
        : 1;
      const episodeNumber = Number.isFinite(rawEpisode)
        ? Math.min(9999, Math.max(1, rawEpisode))
        : 1;

      try {
        const result = await ingestUploadedAudio({
          buffer: req.file.buffer,
          originalName: req.file.originalname,
          mimeType: req.file.mimetype,
          season,
          episodeNumber,
        });
        res.json(result);
      } catch (err) {
        const msg =
          err instanceof Error ? err.message : 'Audio ingestion pipeline failed.';
        const statusCode =
          msg.includes('Unsupported audio extension') ? 400 : 500;
        res.status(statusCode).json({error: msg});
      }
    });
  });

  // Standalone Two-Phase Media Classification Pipeline (The Squasher -> The Classifier)
  app.post('/api/ingest/classify', async (req, res) => {
    try {
      const transcript =
        typeof req.body?.transcript === 'string' ? req.body.transcript.trim() : '';
      if (!transcript) {
        res.status(400).json({
          error: 'Transcript text is required to run classification.',
        });
        return;
      }
      if (transcript.length > 200_000) {
        res.status(400).json({
          error: 'Transcript exceeds the 200,000-character limit.',
        });
        return;
      }
      const result = await runMediaClassificationPipeline(transcript);
      res.json(result);
    } catch (err) {
      res.status(500).json({
        error:
          err instanceof Error
            ? err.message
            : 'Media classification pipeline failed.',
      });
    }
  });

  // GitHub Repository Sync status (non-secret flags only)
  app.get('/api/github/status', (_req, res) => {
    try {
      res.json(getGitHubSyncStatus());
    } catch (err) {
      res.status(400).json({
        error:
          err instanceof Error
            ? err.message
            : 'Invalid GitHub sync configuration.',
      });
    }
  });

  // Live diff comparing local managed podcast files against remote jameshood118/feral-podcast HEAD
  app.get('/api/github/diff', async (_req, res) => {
    try {
      const diff = await computeGitHubDiff();
      res.json(diff);
    } catch (err) {
      res.status(502).json({
        error:
          err instanceof Error
            ? err.message
            : 'Could not compare local files with GitHub.',
      });
    }
  });

  // Push managed podcast catalog & RSS feeds as an atomic commit directly to jameshood118/feral-podcast
  app.post('/api/github/push', async (req, res) => {
    try {
      const commitMessage =
        typeof req.body?.commitMessage === 'string'
          ? req.body.commitMessage
          : undefined;
      const result = await pushManagedRepoToGitHub(commitMessage);
      res.json(result);
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : 'GitHub push failed.';
      const statusCode =
        msg.includes('not configured') || msg.includes('already up to date')
          ? 400
          : 502;
      res.status(statusCode).json({error: msg});
    }
  });

  // Export managed podcast repo files (inputs/, outputs/, README.md) as a .tar.gz archive
  app.get('/api/github/export', (_req, res) => {
    try {
      const archive = buildManagedRepoTarGz();
      res.setHeader('Content-Type', 'application/gzip');
      res.setHeader(
        'Content-Disposition',
        'attachment; filename="feral-podcast-sync.tar.gz"',
      );
      res.send(archive);
    } catch (err) {
      res.status(500).json({
        error:
          err instanceof Error ? err.message : 'Failed to build sync archive.',
      });
    }
  });

  if (IS_PROD) {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  } else {
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: process.env.DISABLE_HMR !== 'true',
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);

    app.get('*', async (req, res, next) => {
      try {
        const htmlPath = path.resolve(process.cwd(), 'index.html');
        let html = fs.readFileSync(htmlPath, 'utf-8');
        html = await vite.transformIndexHtml(req.originalUrl, html);
        res.status(200).set({'Content-Type': 'text/html'}).end(html);
      } catch (err) {
        next(err);
      }
    });
  }

  const HOST = process.env.HOST || '127.0.0.1';
  app.listen(PORT, HOST, () => {
    console.log(`Feral Podcast server listening on http://${HOST}:${PORT}`);
  });
}

startServer();
