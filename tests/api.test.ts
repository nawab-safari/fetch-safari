import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { writeFile } from 'node:fs/promises';
import path from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createApiApp, type ApiOptions } from '../server/app';
import { YtDlpProcessError, type YtDlpRunner } from '../server/ytdlp';

const validVideoUrl = 'https://www.youtube.com/watch?v=abcdefghijk';
const videoInfo = {
  id: 'abcdefghijk',
  title: 'Authorized video test',
  thumbnail: 'https://i.ytimg.com/vi/abcdefghijk/hqdefault.jpg',
  duration: 3670,
  formats: [
    { format_id: '137', vcodec: 'avc1', acodec: 'none', height: 1080 },
    { format_id: '22', vcodec: 'avc1', acodec: 'mp4a', height: 720 },
    { format_id: '140', vcodec: 'none', acodec: 'mp4a' },
  ],
};

function infoResult(info: unknown = videoInfo) {
  return { stdout: JSON.stringify(info), stderr: '' };
}

async function withApi<T>(
  runYtDlp: YtDlpRunner,
  run: (baseUrl: string) => Promise<T>,
  options: Omit<ApiOptions, 'runYtDlp'> = {},
): Promise<T> {
  const app = createApiApp({ ...options, runYtDlp });
  const server: Server = createServer(app);
  await new Promise<void>((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', resolve);
  });

  const address = server.address() as AddressInfo;
  try {
    return await run(`http://127.0.0.1:${address.port}`);
  } finally {
    server.closeAllConnections();
    await new Promise<void>((resolve, reject) => {
      server.close((error) => error ? reject(error) : resolve());
    });
  }
}

async function postJson(baseUrl: string, endpoint: string, body?: unknown, rawBody?: string) {
  const response = await fetch(`${baseUrl}${endpoint}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    ...(rawBody === undefined ? { body: JSON.stringify(body) } : { body: rawBody }),
  });
  const contentType = response.headers.get('content-type') ?? '';
  const payload = contentType.includes('application/json') ? await response.json() : await response.arrayBuffer();
  return { response, payload };
}

describe('YouTube yt-dlp API', () => {
  afterEach(() => vi.restoreAllMocks());

  it('returns metadata and available quality choices from yt-dlp output', async () => {
    const receivedArgs: string[][] = [];
    const runner: YtDlpRunner = async (args) => {
      receivedArgs.push(args);
      return infoResult();
    };
    await withApi(runner, async (baseUrl) => {
      const { response, payload } = await postJson(baseUrl, '/api/analyze', { url: validVideoUrl });
      const expectedFormats = [
        { id: 'best', type: 'video', quality: 'Best available' },
        { id: '1080p', type: 'video', quality: 'Up to 1080p' },
        { id: '720p', type: 'video', quality: 'Up to 720p' },
        { id: 'mp3', type: 'audio', quality: 'MP3 audio' },
      ];
      expect(response.status).toBe(200);
      expect(payload).toMatchObject({
        id: 'abcdefghijk',
        title: 'Authorized video test',
        duration: '1:01:10',
        platform: 'YouTube',
        formats: expectedFormats,
      });
      expect(payload.formats).toEqual(expectedFormats);
      expect(receivedArgs).toHaveLength(1);
      const args = receivedArgs[0]!;
      expect(args).toContain('--no-playlist');
      expect(args).toContain('--dump-single-json');
      expect(args.some((arg) => arg === '--proxy' || arg === '--cookies' || arg === '--cookies-from-browser')).toBe(false);
      expect(args.at(-1)).toBe(validVideoUrl);
    });
  });

  it.each([
    'https://youtube.com/watch?v=abcdefghijk',
    'https://m.youtube.com/shorts/abcdefghijk',
    'https://youtu.be/abcdefghijk',
  ])('accepts an explicit supported YouTube host and URL form: %s', async (url) => {
    const runner = vi.fn(async () => infoResult());
    await withApi(runner as unknown as YtDlpRunner, async (baseUrl) => {
      const { response } = await postJson(baseUrl, '/api/analyze', { url });
      expect(response.status).toBe(200);
      expect(runner).toHaveBeenCalledTimes(1);
    });
  });

  it.each([
    'https://www.youtube.com.attacker.invalid/watch?v=abcdefghijk',
    'https://evil.youtube.com/watch?v=abcdefghijk',
    'https://www.tiktok.com/@user/video/123',
    'https://www.instagram.com/p/example/',
    'https://www.facebook.com/watch/?v=123',
  ])('rejects unsupported or lookalike host %s without calling yt-dlp', async (url) => {
    const runner = vi.fn(async () => infoResult());
    await withApi(runner as unknown as YtDlpRunner, async (baseUrl) => {
      const { response, payload } = await postJson(baseUrl, '/api/analyze', { url });
      expect(response.status).toBe(400);
      expect(payload.error).toMatch(/YouTube|hostnames/);
      expect(runner).not.toHaveBeenCalled();
    });
  });

  it('rejects missing URL parameters', async () => {
    const runner = vi.fn(async () => infoResult());
    await withApi(runner as unknown as YtDlpRunner, async (baseUrl) => {
      const { response, payload } = await postJson(baseUrl, '/api/analyze', {});
      expect(response.status).toBe(400);
      expect(payload.error).toBe('The url field is required.');
    });
  });

  it('rejects malformed JSON with a safe JSON error', async () => {
    const runner = vi.fn(async () => infoResult());
    await withApi(runner as unknown as YtDlpRunner, async (baseUrl) => {
      const { response, payload } = await postJson(baseUrl, '/api/analyze', undefined, '{');
      expect(response.status).toBe(400);
      expect(payload.error).toBe('Request body must be valid JSON.');
    });
  });

  it('maps yt-dlp failures to a safe upstream error', async () => {
    const runner = vi.fn(async () => {
      throw new YtDlpProcessError('failed', 'Extractor stopped', 'private details');
    });
    await withApi(runner as unknown as YtDlpRunner, async (baseUrl) => {
      const { response, payload } = await postJson(baseUrl, '/api/analyze', { url: validVideoUrl });
      expect(response.status).toBe(502);
      expect(payload.error).toMatch(/yt-dlp could not process/i);
      expect(JSON.stringify(payload)).not.toContain('private details');
    });
  });

  it('returns a useful configuration error when yt-dlp is missing', async () => {
    const runner = vi.fn(async () => {
      throw new YtDlpProcessError('missing', 'binary not found');
    });
    await withApi(runner as unknown as YtDlpRunner, async (baseUrl) => {
      const { response, payload } = await postJson(baseUrl, '/api/analyze', { url: validVideoUrl });
      expect(response.status).toBe(503);
      expect(payload.error).toMatch(/yt-dlp is not installed/i);
    });
  });

  it('returns 504 when yt-dlp exceeds the upstream timeout', async () => {
    const runner = vi.fn(async () => {
      throw new YtDlpProcessError('timeout', 'timed out');
    });
    await withApi(runner as unknown as YtDlpRunner, async (baseUrl) => {
      const { response, payload } = await postJson(baseUrl, '/api/analyze', { url: validVideoUrl });
      expect(response.status).toBe(504);
      expect(payload.error).toMatch(/timed out/i);
    });
  });

  it('explains when FFmpeg must be installed for media processing', async () => {
    const runner = vi.fn(async () => {
      throw new YtDlpProcessError('failed', 'postprocessing failed', 'ERROR: ffmpeg not found');
    });
    await withApi(runner as unknown as YtDlpRunner, async (baseUrl) => {
      const { response, payload } = await postJson(baseUrl, '/api/download', {
        url: validVideoUrl,
        formatId: '720p',
        authorized: true,
      });
      expect(response.status).toBe(503);
      expect(payload.error).toMatch(/FFmpeg is required/i);
      expect(JSON.stringify(payload)).not.toContain('ffmpeg not found');
    });
  });

  it('returns an empty formats list without manufacturing options', async () => {
    const runner = vi.fn(async () => infoResult({ ...videoInfo, formats: [] }));
    await withApi(runner as unknown as YtDlpRunner, async (baseUrl) => {
      const { response, payload } = await postJson(baseUrl, '/api/analyze', { url: validVideoUrl });
      expect(response.status).toBe(200);
      expect(payload.formats).toEqual([]);
    });
  });

  it('offers only quality caps that have a matching source resolution', async () => {
    const runner = vi.fn(async () => infoResult({
      ...videoInfo,
      formats: [
        { format_id: '432p', vcodec: 'vp9', acodec: 'none', height: 432 },
        { format_id: '360p', vcodec: 'vp9', acodec: 'none', height: 360 },
      ],
    }));
    await withApi(runner as unknown as YtDlpRunner, async (baseUrl) => {
      const { response, payload } = await postJson(baseUrl, '/api/analyze', { url: validVideoUrl });
      expect(response.status).toBe(200);
      expect(payload.formats.map((format: { id: string }) => format.id)).toEqual(['best', '480p', '360p']);
    });
  });

  it('requires download URL, supported format, and user authorization', async () => {
    const runner = vi.fn(async () => infoResult());
    await withApi(runner as unknown as YtDlpRunner, async (baseUrl) => {
      const missing = await postJson(baseUrl, '/api/download', {});
      expect(missing.response.status).toBe(400);
      const invalidFormat = await postJson(baseUrl, '/api/download', {
        url: validVideoUrl,
        formatId: '--exec=arbitrary',
        authorized: true,
      });
      expect(invalidFormat.response.status).toBe(400);
      const unapproved = await postJson(baseUrl, '/api/download', {
        url: validVideoUrl,
        formatId: 'best',
        authorized: false,
      });
      expect(unapproved.response.status).toBe(403);
      expect(runner).not.toHaveBeenCalled();
    });
  });

  it('downloads an MP4 using the selected quality and configured FFmpeg path', async () => {
    let receivedArgs: string[] = [];
    const runner: YtDlpRunner = async (args, runOptions) => {
      receivedArgs = args;
      await writeFile(path.join(runOptions.cwd!, 'media.mp4'), Buffer.from('test video bytes'));
      return { stdout: '', stderr: '' };
    };
    await withApi(runner, async (baseUrl) => {
      const { response, payload } = await postJson(baseUrl, '/api/download', {
        url: validVideoUrl,
        formatId: '720p',
        authorized: true,
      });
      expect(response.status).toBe(200);
      expect(response.headers.get('content-type')).toContain('video/mp4');
      expect(response.headers.get('content-disposition')).toContain('safarifetch-abcdefghijk.mp4');
      expect(Buffer.from(payload as ArrayBuffer).toString('utf8')).toBe('test video bytes');
      expect(receivedArgs).toContain('--format');
      expect(receivedArgs[receivedArgs.indexOf('--format') + 1]).toBe('bv*[height<=720]+ba/b[height<=720]');
      expect(receivedArgs).toContain('--recode-video');
      expect(receivedArgs).toContain('mp4');
      expect(receivedArgs).toContain('--ffmpeg-location');
      expect(receivedArgs).toContain('/opt/ffmpeg/bin');
      expect(receivedArgs).not.toContain('--proxy');
      expect(receivedArgs).not.toContain('--cookies');
    }, { ffmpegLocation: '/opt/ffmpeg/bin' });
  });

  it('extracts authorized MP3 audio with FFmpeg', async () => {
    let receivedArgs: string[] = [];
    const runner: YtDlpRunner = async (args, runOptions) => {
      receivedArgs = args;
      await writeFile(path.join(runOptions.cwd!, 'media.mp3'), Buffer.from('test audio bytes'));
      return { stdout: '', stderr: '' };
    };
    await withApi(runner, async (baseUrl) => {
      const { response, payload } = await postJson(baseUrl, '/api/download', {
        url: validVideoUrl,
        formatId: 'mp3',
        authorized: true,
      });
      expect(response.status).toBe(200);
      expect(response.headers.get('content-type')).toContain('audio/mpeg');
      expect(response.headers.get('content-disposition')).toContain('safarifetch-abcdefghijk.mp3');
      expect(Buffer.from(payload as ArrayBuffer).toString('utf8')).toBe('test audio bytes');
      expect(receivedArgs).toContain('--extract-audio');
      expect(receivedArgs).toContain('--audio-format');
      expect(receivedArgs).toContain('mp3');
      expect(receivedArgs).toContain('--audio-quality');
      expect(receivedArgs).toContain('5');
    });
  });

  it('rejects output larger than the configured download cap', async () => {
    const runner: YtDlpRunner = async (_args, runOptions) => {
      await writeFile(path.join(runOptions.cwd!, 'media.mp4'), Buffer.alloc(128));
      return { stdout: '', stderr: '' };
    };
    await withApi(runner, async (baseUrl) => {
      const { response, payload } = await postJson(baseUrl, '/api/download', {
        url: validVideoUrl,
        formatId: 'best',
        authorized: true,
      });
      expect(response.status).toBe(413);
      expect(payload.error).toMatch(/size limit/i);
    }, { maxDownloadBytes: 64 });
  });

  it('returns a JSON 404 for unsupported methods without sample redirects', async () => {
    const runner = vi.fn(async () => infoResult());
    await withApi(runner as unknown as YtDlpRunner, async (baseUrl) => {
      const response = await fetch(`${baseUrl}/api/download?url=${encodeURIComponent(validVideoUrl)}`);
      expect(response.status).toBe(404);
      expect(response.headers.get('location')).toBeNull();
    });
  });
});
