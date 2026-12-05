import express, { type NextFunction, type Request, type Response } from 'express';
import { mkdtemp, rm, stat } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { runYtDlp, YtDlpProcessError, type YtDlpRunner } from './ytdlp.js';

const ALLOWED_YOUTUBE_HOSTS = new Set([
  'youtube.com',
  'www.youtube.com',
  'm.youtube.com',
  'youtu.be',
]);
const YOUTUBE_VIDEO_ID = /^[A-Za-z0-9_-]{11}$/;
const DEFAULT_ANALYZE_TIMEOUT_MS = 30_000;
const DEFAULT_DOWNLOAD_TIMEOUT_MS = 5 * 60_000;
const MAX_OUTPUT_BYTES = 4 * 1024 * 1024;
const MAX_DOWNLOAD_BYTES = 512 * 1024 * 1024;
const MAX_CONCURRENT_DOWNLOADS = 2;

export type DownloadFormatId = 'best' | '1080p' | '720p' | '480p' | '360p' | 'mp3';

export interface DownloadFormat {
  id: DownloadFormatId;
  type: 'video' | 'audio';
  quality: string;
}

export interface VideoMetadata {
  id: string;
  title: string;
  thumbnail: string | null;
  duration: string;
  platform: 'YouTube';
  formats: DownloadFormat[];
}

export interface ApiOptions {
  ytDlpPath?: string;
  ffmpegLocation?: string;
  runYtDlp?: YtDlpRunner;
  analyzeTimeoutMs?: number;
  downloadTimeoutMs?: number;
  tempRoot?: string;
  maxDownloadBytes?: number;
  maxConcurrentDownloads?: number;
}

interface FormatSpec {
  id: DownloadFormatId;
  type: 'video' | 'audio';
  quality: string;
  selector: string;
}

const FORMAT_SPECS: Record<DownloadFormatId, FormatSpec> = {
  best: { id: 'best', type: 'video', quality: 'Best available', selector: 'bv*+ba/b' },
  '1080p': { id: '1080p', type: 'video', quality: 'Up to 1080p', selector: 'bv*[height<=1080]+ba/b[height<=1080]' },
  '720p': { id: '720p', type: 'video', quality: 'Up to 720p', selector: 'bv*[height<=720]+ba/b[height<=720]' },
  '480p': { id: '480p', type: 'video', quality: 'Up to 480p', selector: 'bv*[height<=480]+ba/b[height<=480]' },
  '360p': { id: '360p', type: 'video', quality: 'Up to 360p', selector: 'bv*[height<=360]+ba/b[height<=360]' },
  mp3: { id: 'mp3', type: 'audio', quality: 'MP3 audio', selector: 'bestaudio/best' },
};

const VIDEO_QUALITY_LIMITS_ASCENDING = [
  { id: '360p', height: 360 },
  { id: '480p', height: 480 },
  { id: '720p', height: 720 },
  { id: '1080p', height: 1080 },
] as const;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function invalidUrlResult(): { error: 'invalid' } {
  return { error: 'invalid' };
}

function getYouTubeVideoId(rawUrl: string): string | { error: 'invalid' | 'unsupported' } {
  if (rawUrl.length > 2_048) return invalidUrlResult();

  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    return invalidUrlResult();
  }

  if (
    parsed.protocol !== 'https:' ||
    parsed.username !== '' ||
    parsed.password !== '' ||
    (parsed.port !== '' && parsed.port !== '443')
  ) {
    return invalidUrlResult();
  }

  if (!ALLOWED_YOUTUBE_HOSTS.has(parsed.hostname)) {
    return { error: 'unsupported' };
  }

  const pathParts = parsed.pathname.split('/').filter(Boolean);
  let videoId: string | undefined;

  if (parsed.hostname === 'youtu.be') {
    if (pathParts.length === 1) videoId = pathParts[0];
  } else if (parsed.pathname === '/watch') {
    const ids = parsed.searchParams.getAll('v');
    if (ids.length === 1) videoId = ids[0];
  } else if (
    pathParts.length === 2 &&
    ['embed', 'live', 'shorts'].includes(pathParts[0])
  ) {
    videoId = pathParts[1];
  }

  if (!videoId || !YOUTUBE_VIDEO_ID.test(videoId)) {
    return invalidUrlResult();
  }

  return videoId;
}

function formatDuration(value: unknown): string {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) return 'Unknown';
  const seconds = Math.floor(value);
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  const remainder = seconds % 60;
  if (hours > 0) {
    return `${hours}:${String(minutes).padStart(2, '0')}:${String(remainder).padStart(2, '0')}`;
  }
  return `${minutes}:${String(remainder).padStart(2, '0')}`;
}

function getThumbnail(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  try {
    const thumbnail = new URL(value);
    if (thumbnail.protocol === 'https:' && thumbnail.hostname === 'i.ytimg.com') return thumbnail.href;
  } catch {
    // Ignore malformed thumbnail URLs from the extractor.
  }
  return null;
}

function toDownloadFormat(id: DownloadFormatId): DownloadFormat {
  const { type, quality } = FORMAT_SPECS[id];
  return { id, type, quality };
}

function normalizeFormats(value: unknown): DownloadFormat[] {
  if (!Array.isArray(value)) return [];
  const formats = value.filter(isRecord);
  const videoHeights = formats
    .filter((format) => typeof format.vcodec === 'string' && format.vcodec !== 'none')
    .map((format) => format.height)
    .filter((height): height is number => typeof height === 'number' && Number.isFinite(height) && height > 0);
  const hasVideo = formats.some((format) => typeof format.vcodec === 'string' && format.vcodec !== 'none');
  const hasAudio = formats.some((format) => typeof format.acodec === 'string' && format.acodec !== 'none');
  const available: DownloadFormat[] = [];

  if (hasVideo) {
    available.push(toDownloadFormat('best'));
    const availableQualityIds = new Set(
      videoHeights
        .map((sourceHeight) => VIDEO_QUALITY_LIMITS_ASCENDING.find((limit) => sourceHeight <= limit.height)?.id)
        .filter((id): id is (typeof VIDEO_QUALITY_LIMITS_ASCENDING)[number]['id'] => id !== undefined),
    );
    for (const { id } of [...VIDEO_QUALITY_LIMITS_ASCENDING].reverse()) {
      if (availableQualityIds.has(id)) available.push(toDownloadFormat(id));
    }
  }

  if (hasAudio) available.push(toDownloadFormat('mp3'));
  return available;
}

function getExtractorError(error: unknown): { status: number; message: string } {
  if (!(error instanceof YtDlpProcessError)) {
    return { status: 502, message: 'Could not process this video. Please try again.' };
  }

  switch (error.kind) {
    case 'missing':
      return { status: 503, message: 'yt-dlp is not installed or is not available on the server.' };
    case 'timeout':
      return { status: 504, message: 'The video operation timed out. Please try again later.' };
    case 'failed':
      if (/ffmpeg/i.test(error.stderr)) {
        return { status: 503, message: 'FFmpeg is required to process downloads. Install FFmpeg on the server and try again.' };
      }
      return {
        status: 502,
        message: 'yt-dlp could not process this video. It may be unavailable or unsupported; no retries or restriction bypasses are attempted.',
      };
    case 'output-limit':
      return { status: 502, message: 'The video service returned an unexpectedly large response.' };
    default:
      return { status: 502, message: 'Could not process this video. Please try again.' };
  }
}

function isDownloadFormatId(value: unknown): value is DownloadFormatId {
  return typeof value === 'string' && Object.hasOwn(FORMAT_SPECS, value);
}

export function createApiApp(options: ApiOptions = {}): express.Express {
  const app = express();
  const ytDlpPath = options.ytDlpPath?.trim() || process.env.YTDLP_PATH?.trim() || 'yt-dlp';
  const ffmpegLocation = options.ffmpegLocation?.trim() || process.env.FFMPEG_LOCATION?.trim();
  const run = options.runYtDlp ?? runYtDlp;
  const analyzeTimeoutMs = options.analyzeTimeoutMs ?? DEFAULT_ANALYZE_TIMEOUT_MS;
  const downloadTimeoutMs = options.downloadTimeoutMs ?? DEFAULT_DOWNLOAD_TIMEOUT_MS;
  const tempRoot = options.tempRoot ?? os.tmpdir();
  const maxDownloadBytes = options.maxDownloadBytes ?? MAX_DOWNLOAD_BYTES;
  const maxConcurrentDownloads = options.maxConcurrentDownloads ?? MAX_CONCURRENT_DOWNLOADS;
  let activeDownloads = 0;

  app.disable('x-powered-by');
  app.use(express.json({ limit: '16kb' }));

  app.get('/healthz', (_req, res) => {
    res.status(200).json({ status: 'ok' });
  });

  app.post('/api/analyze', async (req, res) => {
    const body = isRecord(req.body) ? req.body : null;
    if (!body || typeof body.url !== 'string' || body.url.trim() === '') {
      return res.status(400).json({ error: 'The url field is required.' });
    }

    const parsedId = getYouTubeVideoId(body.url.trim());
    if (typeof parsedId !== 'string') {
      if (parsedId.error === 'unsupported') {
        return res.status(400).json({ error: 'Only exact YouTube video hostnames are supported.' });
      }
      return res.status(400).json({ error: 'Provide a valid HTTPS YouTube video URL.' });
    }

    const videoUrl = `https://www.youtube.com/watch?v=${parsedId}`;
    try {
      const result = await run([
        '--dump-single-json',
        '--skip-download',
        '--no-playlist',
        '--no-warnings',
        '--no-progress',
        '--socket-timeout',
        '15',
        videoUrl,
      ], {
        executable: ytDlpPath,
        timeoutMs: analyzeTimeoutMs,
        maxOutputBytes: MAX_OUTPUT_BYTES,
      });

      const info: unknown = JSON.parse(result.stdout);
      if (!isRecord(info) || info.id !== parsedId || typeof info.title !== 'string') {
        return res.status(502).json({ error: 'yt-dlp returned invalid video metadata.' });
      }

      const metadata: VideoMetadata = {
        id: parsedId,
        title: info.title,
        thumbnail: getThumbnail(info.thumbnail),
        duration: formatDuration(info.duration),
        platform: 'YouTube',
        formats: normalizeFormats(info.formats),
      };
      return res.status(200).json(metadata);
    } catch (error) {
      const failure = getExtractorError(error);
      return res.status(failure.status).json({ error: failure.message });
    }
  });

  app.post('/api/download', async (req, res) => {
    const body = isRecord(req.body) ? req.body : null;
    if (!body || typeof body.url !== 'string' || body.url.trim() === '') {
      return res.status(400).json({ error: 'The url field is required.' });
    }
    if (!isDownloadFormatId(body.formatId)) {
      return res.status(400).json({ error: 'Choose a supported download quality.' });
    }
    if (body.authorized !== true) {
      return res.status(403).json({ error: 'Confirm that you have permission to download this video.' });
    }

    const parsedId = getYouTubeVideoId(body.url.trim());
    if (typeof parsedId !== 'string') {
      if (parsedId.error === 'unsupported') {
        return res.status(400).json({ error: 'Only exact YouTube video hostnames are supported.' });
      }
      return res.status(400).json({ error: 'Provide a valid HTTPS YouTube video URL.' });
    }
    if (activeDownloads >= maxConcurrentDownloads) {
      return res.status(503).json({ error: 'The download service is busy. Try again later.' });
    }

    activeDownloads += 1;
    let tempDir: string | undefined;
    let downloadSlotReleased = false;
    const releaseSlot = () => {
      if (downloadSlotReleased) return;
      downloadSlotReleased = true;
      activeDownloads = Math.max(0, activeDownloads - 1);
    };
    const cleanup = async () => {
      if (tempDir) await rm(tempDir, { recursive: true, force: true }).catch(() => undefined);
    };

    try {
      tempDir = await mkdtemp(path.join(tempRoot, 'safarifetch-'));
      const format = FORMAT_SPECS[body.formatId];
      const args = [
        '--no-playlist',
        '--no-warnings',
        '--no-progress',
        '--socket-timeout',
        '15',
        '--max-filesize',
        `${Math.max(1, Math.floor(maxDownloadBytes / (1024 * 1024)))}M`,
        '--format',
        format.selector,
      ];

      if (format.type === 'audio') {
        args.push('--extract-audio', '--audio-format', 'mp3', '--audio-quality', '5');
      } else {
        args.push('--recode-video', 'mp4');
      }
      if (ffmpegLocation) args.push('--ffmpeg-location', ffmpegLocation);
      args.push('--output', 'media.%(ext)s', `https://www.youtube.com/watch?v=${parsedId}`);

      await run(args, {
        executable: ytDlpPath,
        cwd: tempDir,
        timeoutMs: downloadTimeoutMs,
        maxOutputBytes: MAX_OUTPUT_BYTES,
      });

      const extension = format.type === 'audio' ? 'mp3' : 'mp4';
      const filePath = path.join(tempDir, `media.${extension}`);
      const fileInfo = await stat(filePath);
      if (!fileInfo.isFile() || fileInfo.size === 0) {
        await cleanup();
        releaseSlot();
        return res.status(502).json({ error: 'yt-dlp did not produce a downloadable media file.' });
      }
      if (fileInfo.size > maxDownloadBytes) {
        await cleanup();
        releaseSlot();
        return res.status(413).json({ error: 'The video exceeds the server download size limit.' });
      }

      res.setHeader('Content-Type', format.type === 'audio' ? 'audio/mpeg' : 'video/mp4');
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.once('close', () => {
        void cleanup().finally(releaseSlot);
      });
      res.download(filePath, `safarifetch-${parsedId}.${extension}`, (error) => {
        void cleanup().finally(releaseSlot);
        if (error && !res.headersSent) {
          res.status(500).json({ error: 'The server could not send the downloaded file.' });
        } else if (error) {
          res.destroy();
        }
      });
    } catch (error) {
      await cleanup();
      releaseSlot();
      const failure = getExtractorError(error);
      return res.status(failure.status).json({ error: failure.message });
    }
  });

  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'API route not found.' });
  });

  app.use((error: unknown, _req: Request, res: Response, next: NextFunction) => {
    if (res.headersSent) return next(error);

    const details = isRecord(error) ? error : {};
    if (details.type === 'entity.parse.failed') {
      return res.status(400).json({ error: 'Request body must be valid JSON.' });
    }
    if (details.type === 'entity.too.large') {
      return res.status(413).json({ error: 'Request body is too large.' });
    }

    return res.status(500).json({ error: 'An unexpected server error occurred.' });
  });

  return app;
}
