import { useEffect, useState, type FormEvent } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { AlertCircle, ChevronDown, Download, Loader2, Link as LinkIcon, Video, Youtube } from 'lucide-react';

interface Format {
  id: string;
  type: 'video' | 'audio';
  quality: string;
}

interface VideoMetadata {
  id: string;
  title: string;
  thumbnail: string | null;
  duration: string;
  platform: 'YouTube';
  formats: Format[];
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isVideoMetadata(value: unknown): value is VideoMetadata {
  return isRecord(value) &&
    typeof value.id === 'string' &&
    typeof value.title === 'string' &&
    (typeof value.thumbnail === 'string' || value.thumbnail === null) &&
    typeof value.duration === 'string' &&
    value.platform === 'YouTube' &&
    Array.isArray(value.formats) &&
    value.formats.every((format) =>
      isRecord(format) &&
      typeof format.id === 'string' &&
      (format.type === 'video' || format.type === 'audio') &&
      typeof format.quality === 'string'
    );
}

function getErrorMessage(value: unknown): string | null {
  return isRecord(value) && typeof value.error === 'string' && value.error.trim() !== ''
    ? value.error
    : null;
}

async function readDownloadBlob(
  response: Response,
  onProgress: (progress: number | null) => void,
): Promise<Blob> {
  const contentLength = Number(response.headers.get('Content-Length'));
  const total = Number.isFinite(contentLength) && contentLength > 0 ? contentLength : null;
  if (!response.body) return response.blob();

  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let received = 0;

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value);
    received += value.byteLength;
    onProgress(total === null ? null : Math.min(99, Math.floor((received / total) * 100)));
  }

  if (total !== null) onProgress(100);
  return new Blob(chunks, {
    type: response.headers.get('Content-Type') ?? 'application/octet-stream',
  });
}

const AnimatedBackground = () => {
  const [particles, setParticles] = useState<Array<{
    id: number;
    left: string;
    top: string;
    size: string;
    delay: string;
    duration: string;
  }>>([]);

  useEffect(() => {
    setParticles(Array.from({ length: 20 }, (_, id) => ({
      id,
      left: `${Math.random() * 100}vw`,
      top: `${Math.random() * 100 + 100}vh`,
      size: `${Math.random() * 150 + 50}px`,
      delay: `${Math.random() * 5}s`,
      duration: `${Math.random() * 10 + 10}s`,
    })));
  }, []);

  return (
    <div className="animated-bg" aria-hidden="true">
      {particles.map((particle) => (
        <div
          key={particle.id}
          className="particle"
          style={{
            left: particle.left,
            top: particle.top,
            width: particle.size,
            height: particle.size,
            animationDelay: particle.delay,
            animationDuration: particle.duration,
          }}
        />
      ))}
    </div>
  );
};

export default function App() {
  const [url, setUrl] = useState('');
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [isDownloading, setIsDownloading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [metadata, setMetadata] = useState<VideoMetadata | null>(null);
  const [selectedFormat, setSelectedFormat] = useState('');
  const [hasPermission, setHasPermission] = useState(false);
  const [downloadProgress, setDownloadProgress] = useState<number | null>(null);
  const [downloadMessage, setDownloadMessage] = useState<string | null>(null);

  const handleAnalyze = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const submittedUrl = url.trim();
    if (!submittedUrl) {
      setError('Enter a YouTube video URL to continue.');
      return;
    }

    setIsAnalyzing(true);
    setError(null);
    setMetadata(null);
    setSelectedFormat('');
    setHasPermission(false);
    setDownloadMessage(null);

    const controller = new AbortController();
    const timeoutId = window.setTimeout(() => controller.abort(), 35_000);

    try {
      const response = await fetch('/api/analyze', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ url: submittedUrl }),
        signal: controller.signal,
      });
      const payload: unknown = await response.json().catch(() => null);
      if (!response.ok) {
        throw new Error(getErrorMessage(payload) ?? `Video lookup failed (${response.status}).`);
      }
      if (!isVideoMetadata(payload)) {
        throw new Error('The video service returned an invalid response. Please try again.');
      }

      setMetadata(payload);
      setSelectedFormat(payload.formats[0]?.id ?? '');
    } catch (requestError) {
      if (requestError instanceof DOMException && requestError.name === 'AbortError') {
        setError('The video lookup timed out. Please try again.');
      } else if (requestError instanceof Error) {
        setError(requestError.message || 'Could not look up this video. Please try again.');
      } else {
        setError('Could not look up this video. Please try again.');
      }
    } finally {
      window.clearTimeout(timeoutId);
      setIsAnalyzing(false);
    }
  };

  const handleDownload = async () => {
    if (!metadata || !selectedFormat || !hasPermission) return;

    setIsDownloading(true);
    setDownloadProgress(null);
    setDownloadMessage(null);
    setError(null);

    const controller = new AbortController();
    const timeoutId = window.setTimeout(() => controller.abort(), 15 * 60_000);

    try {
      const response = await fetch('/api/download', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ url: url.trim(), formatId: selectedFormat, authorized: true }),
        signal: controller.signal,
      });

      if (!response.ok) {
        const payload: unknown = await response.json().catch(() => null);
        throw new Error(getErrorMessage(payload) ?? `Download request failed (${response.status}).`);
      }

      const file = await readDownloadBlob(response, setDownloadProgress);
      const objectUrl = URL.createObjectURL(file);
      const anchor = document.createElement('a');
      anchor.href = objectUrl;
      anchor.download = `safarifetch-${metadata.id}.${selectedFormat === 'mp3' ? 'mp3' : 'mp4'}`;
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      window.setTimeout(() => URL.revokeObjectURL(objectUrl), 60_000);
      setDownloadProgress(null);
      setDownloadMessage('The file was handed to your browser. Check its download status there.');
    } catch (downloadError) {
      if (downloadError instanceof DOMException && downloadError.name === 'AbortError') {
        setError('The download request timed out. Please try again.');
      } else if (downloadError instanceof Error) {
        setError(downloadError.message || 'The download failed. Please try again.');
      } else {
        setError('The download failed. Please try again.');
      }
      setDownloadProgress(null);
    } finally {
      window.clearTimeout(timeoutId);
      setIsDownloading(false);
    }
  };

  return (
    <div className="min-h-screen flex flex-col relative font-sans">
      <AnimatedBackground />

      <header className="w-full p-6 flex justify-between items-center z-10 glass-panel border-b-0 rounded-none bg-black/20">
        <motion.div
          initial={{ opacity: 0, x: -20 }}
          animate={{ opacity: 1, x: 0 }}
          className="flex items-center gap-2"
        >
          <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-cyan-400 to-blue-600 flex items-center justify-center neon-glow">
            <Video className="w-6 h-6 text-white" />
          </div>
          <h1 className="text-2xl font-bold tracking-tight">
            Safari<span className="neon-text">Fetch</span>
          </h1>
        </motion.div>

        <div className="flex items-center gap-2 text-sm font-medium text-gray-300">
          <Youtube className="w-4 h-4 text-red-500" />
          <span>YouTube only</span>
        </div>
      </header>

      <main className="flex-1 flex flex-col items-center justify-center p-4 sm:p-8 z-10 w-full max-w-4xl mx-auto">
        <motion.div
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          className="text-center mb-10 w-full"
        >
          <h2 className="text-4xl sm:text-5xl md:text-6xl font-extrabold mb-4 leading-tight">
            Download Videos <br className="hidden sm:block" />
            <span className="neon-text">With Permission.</span>
          </h2>
          <p className="text-gray-400 text-lg max-w-2xl mx-auto">
            Inspect available YouTube formats, then choose a quality for videos you own or are authorized to download.
          </p>
        </motion.div>

        <motion.div
          initial={{ opacity: 0, scale: 0.95 }}
          animate={{ opacity: 1, scale: 1 }}
          transition={{ delay: 0.1 }}
          className="w-full max-w-2xl glass-panel p-2 rounded-2xl mb-8 relative z-20"
        >
          <form onSubmit={handleAnalyze} className="flex flex-col sm:flex-row gap-2">
            <div className="relative flex-1">
              <div className="absolute inset-y-0 left-0 pl-4 flex items-center pointer-events-none">
                <LinkIcon className="h-5 w-5 text-cyan-400" />
              </div>
              <input
                type="url"
                value={url}
                onChange={(event) => {
                  setUrl(event.target.value);
                  setMetadata(null);
                  setSelectedFormat('');
                  setHasPermission(false);
                  setDownloadMessage(null);
                  setError(null);
                }}
                placeholder="Paste a YouTube video URL..."
                aria-label="YouTube video URL"
                disabled={isAnalyzing || isDownloading}
                className="w-full pl-12 pr-4 py-4 bg-black/40 border border-white/10 rounded-xl text-white placeholder-gray-500 focus:outline-none focus:ring-2 focus:ring-cyan-400/50 transition-all"
                required
              />
            </div>
            <button
              type="submit"
              disabled={isAnalyzing || isDownloading || !url.trim()}
              className="px-8 py-4 bg-gradient-to-r from-cyan-500 to-blue-600 hover:from-cyan-400 hover:to-blue-500 text-white font-bold rounded-xl transition-all neon-glow-hover disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center gap-2"
            >
              {isAnalyzing ? (
                <>
                  <Loader2 className="w-5 h-5 animate-spin" />
                  Checking formats
                </>
              ) : (
                <>
                  Get formats
                  <ChevronDown className="w-5 h-5 -rotate-90" />
                </>
              )}
            </button>
          </form>
        </motion.div>

        <AnimatePresence>
          {error && (
            <motion.div
              role="alert"
              initial={{ opacity: 0, y: -10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -10 }}
              className="w-full max-w-2xl bg-red-500/10 border border-red-500/20 text-red-400 p-4 rounded-xl flex items-center gap-3 mb-8"
            >
              <AlertCircle className="w-5 h-5 flex-shrink-0" />
              <p>{error}</p>
            </motion.div>
          )}
        </AnimatePresence>

        <AnimatePresence>
          {metadata && (
            <motion.section
              aria-label="Video details and download options"
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: 20 }}
              className="w-full max-w-2xl glass-panel p-6 rounded-3xl overflow-hidden"
            >
              <div className="flex flex-col md:flex-row gap-6">
                <div className="w-full md:w-1/2 relative rounded-xl overflow-hidden group aspect-video md:aspect-auto bg-black/30 flex items-center justify-center">
                  {metadata.thumbnail ? (
                    <img src={metadata.thumbnail} alt={metadata.title} className="w-full h-full object-cover" />
                  ) : (
                    <Video className="w-12 h-12 text-gray-500" aria-hidden="true" />
                  )}
                  <div className="absolute bottom-2 right-2 bg-black/70 px-2 py-1 rounded text-xs font-medium text-white">
                    {metadata.duration}
                  </div>
                </div>

                <div className="w-full md:w-1/2 flex flex-col justify-between gap-4">
                  <div>
                    <h3 className="text-xl font-bold text-white line-clamp-2 mb-2 leading-snug">{metadata.title}</h3>
                    <p className="text-sm text-gray-400">Source: <span className="text-white font-medium">{metadata.platform}</span></p>
                  </div>

                  {metadata.formats.length === 0 ? (
                    <p role="status" className="text-sm text-gray-300 bg-white/5 border border-white/10 rounded-xl p-4">
                      No compatible download formats were found for this video.
                    </p>
                  ) : (
                    <div className="space-y-3">
                      <label className="block text-xs font-semibold text-gray-400 uppercase tracking-wider" htmlFor="download-quality">
                        Quality / format
                      </label>
                      <div className="relative">
                        <select
                          id="download-quality"
                          aria-label="Download quality"
                          value={selectedFormat}
                          onChange={(event) => setSelectedFormat(event.target.value)}
                          className="w-full appearance-none bg-white/5 border border-white/10 rounded-xl px-4 py-3 text-white focus:outline-none focus:ring-2 focus:ring-cyan-400/50 cursor-pointer"
                        >
                          {metadata.formats.map((format) => (
                            <option key={format.id} value={format.id} className="bg-gray-900 text-white">
                              {format.quality}
                            </option>
                          ))}
                        </select>
                        <ChevronDown className="absolute right-4 top-1/2 -translate-y-1/2 w-5 h-5 text-gray-400 pointer-events-none" />
                      </div>

                      <label className="flex items-start gap-2 text-xs text-gray-400 leading-relaxed">
                        <input
                          type="checkbox"
                          checked={hasPermission}
                          onChange={(event) => setHasPermission(event.target.checked)}
                          className="mt-0.5 accent-cyan-400"
                        />
                        <span>I own this video or have permission to download it, and I will follow the source’s terms.</span>
                      </label>

                      <button
                        type="button"
                        onClick={handleDownload}
                        disabled={isDownloading || !selectedFormat || !hasPermission}
                        className="w-full py-3.5 bg-gradient-to-r from-cyan-500 to-blue-600 hover:from-cyan-400 hover:to-blue-500 text-white font-bold rounded-xl transition-all neon-glow-hover disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center gap-2"
                      >
                        {isDownloading ? (
                          <>
                            <Loader2 className="w-5 h-5 animate-spin" />
                            {downloadProgress === null ? 'Preparing download…' : `Receiving file ${downloadProgress}%`}
                          </>
                        ) : (
                          <>
                            <Download className="w-5 h-5" />
                            Download selected format
                          </>
                        )}
                      </button>
                      {downloadMessage && <p role="status" className="text-xs text-cyan-200">{downloadMessage}</p>}
                    </div>
                  )}
                </div>
              </div>
            </motion.section>
          )}
        </AnimatePresence>
      </main>

      <footer className="w-full p-6 text-center z-10 text-gray-500 text-sm">
        <p>
          Created with <span className="text-red-500">♥</span> by <span className="text-white font-semibold">Safari</span>
        </p>
        <p className="mt-1 text-xs opacity-70">
          Uses yt-dlp and FFmpeg. Download only media you are authorized to use. No proxy, CAPTCHA, or rate-limit bypass is used.
        </p>
      </footer>
    </div>
  );
}
