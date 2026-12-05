import { describe, expect, it } from 'vitest';
import { runYtDlp, type YtDlpRunOptions } from '../server/ytdlp';

function options(overrides: Partial<YtDlpRunOptions> = {}): YtDlpRunOptions {
  return {
    executable: process.execPath,
    timeoutMs: 2_000,
    maxOutputBytes: 1_024,
    ...overrides,
  };
}

describe('yt-dlp process runner', () => {
  it('captures bounded stdout and stderr without a shell', async () => {
    const result = await runYtDlp([
      '-e',
      'process.stdout.write("video metadata"); process.stderr.write("diagnostic")',
    ], options());

    expect(result).toEqual({ stdout: 'video metadata', stderr: 'diagnostic' });
  });

  it('classifies a missing executable', async () => {
    await expect(runYtDlp([], options({ executable: '/definitely/missing/yt-dlp' })))
      .rejects.toMatchObject({ kind: 'missing' });
  });

  it('classifies non-zero exits and retains bounded diagnostics', async () => {
    await expect(runYtDlp([
      '-e',
      'process.stderr.write("safe diagnostic"); process.exitCode = 4',
    ], options())).rejects.toMatchObject({
      kind: 'failed',
      stderr: 'safe diagnostic',
    });
  });

  it('kills a process that exceeds its time budget', async () => {
    await expect(runYtDlp(['-e', 'setInterval(() => {}, 1000)'], options({ timeoutMs: 40 })))
      .rejects.toMatchObject({ kind: 'timeout' });
  });

  it('kills a process when stdout exceeds the configured cap', async () => {
    await expect(runYtDlp([
      '-e',
      'process.stdout.write("x".repeat(10_000))',
    ], options({ maxOutputBytes: 32 }))).rejects.toMatchObject({ kind: 'output-limit' });
  });
});
