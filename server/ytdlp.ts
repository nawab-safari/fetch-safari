import { spawn } from 'node:child_process';

export type YtDlpFailureKind = 'missing' | 'timeout' | 'output-limit' | 'failed';

export class YtDlpProcessError extends Error {
  constructor(
    public readonly kind: YtDlpFailureKind,
    message: string,
    public readonly stderr = '',
  ) {
    super(message);
    this.name = 'YtDlpProcessError';
  }
}

export interface YtDlpRunOptions {
  executable: string;
  cwd?: string;
  timeoutMs: number;
  maxOutputBytes: number;
}

export interface YtDlpRunResult {
  stdout: string;
  stderr: string;
}

export type YtDlpRunner = (
  args: string[],
  options: YtDlpRunOptions,
) => Promise<YtDlpRunResult>;

export const runYtDlp: YtDlpRunner = (args, options) => new Promise((resolve, reject) => {
  let child;
  try {
    child = spawn(options.executable, args, {
      cwd: options.cwd,
      shell: false,
      windowsHide: true,
      stdio: ['ignore', 'pipe', 'pipe'],
    });
  } catch (error) {
    reject(new YtDlpProcessError('failed', error instanceof Error ? error.message : 'Could not start yt-dlp.'));
    return;
  }

  let stdout = '';
  let stderr = '';
  let outputBytes = 0;
  let timedOut = false;
  let outputExceeded = false;
  let settled = false;

  const timer = setTimeout(() => {
    timedOut = true;
    child.kill('SIGKILL');
  }, options.timeoutMs);

  const finish = (error?: Error, result?: YtDlpRunResult) => {
    if (settled) return;
    settled = true;
    clearTimeout(timer);
    if (error) reject(error);
    else if (result) resolve(result);
  };

  child.stdout.on('data', (chunk: Buffer) => {
    outputBytes += chunk.length;
    if (outputBytes > options.maxOutputBytes) {
      outputExceeded = true;
      child.kill('SIGKILL');
      return;
    }
    stdout += chunk.toString('utf8');
  });

  child.stderr.on('data', (chunk: Buffer) => {
    // Keep diagnostic output bounded; never pass it directly to API responses.
    if (stderr.length < 16_384) stderr += chunk.toString('utf8').slice(0, 16_384 - stderr.length);
  });

  child.once('error', (error: NodeJS.ErrnoException) => {
    const kind = error.code === 'ENOENT' ? 'missing' : 'failed';
    finish(new YtDlpProcessError(kind, error.message));
  });

  child.once('close', (code) => {
    if (timedOut) {
      finish(new YtDlpProcessError('timeout', 'yt-dlp timed out.', stderr));
    } else if (outputExceeded) {
      finish(new YtDlpProcessError('output-limit', 'yt-dlp output exceeded the configured limit.', stderr));
    } else if (code !== 0) {
      finish(new YtDlpProcessError('failed', `yt-dlp exited with code ${code ?? 'unknown'}.`, stderr));
    } else {
      finish(undefined, { stdout, stderr });
    }
  });
});
