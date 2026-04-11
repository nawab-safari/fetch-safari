import { useState, useEffect } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { 
  Download, Link as LinkIcon, Youtube, Instagram, Facebook, 
  Music, Video, CheckCircle, AlertCircle, Loader2, PlayCircle,
  ChevronDown
} from 'lucide-react';
import { clsx, type ClassValue } from 'clsx';
import { twMerge } from 'tailwind-merge';

function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

// Types
interface Format {
  id: string;
  type: 'video' | 'audio';
  quality: string;
  size: string;
}

interface VideoMetadata {
  title: string;
  thumbnail: string;
  duration: string;
  platform: string;
  formats: Format[];
}

// Animated Background Component
const AnimatedBackground = () => {
  const [particles, setParticles] = useState<{ id: number; left: string; top: string; size: string; delay: string; duration: string }[]>([]);

  useEffect(() => {
    const newParticles = Array.from({ length: 20 }).map((_, i) => ({
      id: i,
      left: `${Math.random() * 100}vw`,
      top: `${Math.random() * 100 + 100}vh`,
      size: `${Math.random() * 150 + 50}px`,
      delay: `${Math.random() * 5}s`,
      duration: `${Math.random() * 10 + 10}s`,
    }));
    setParticles(newParticles);
  }, []);

  return (
    <div className="animated-bg">
      {particles.map((p) => (
        <div
          key={p.id}
          className="particle"
          style={{
            left: p.left,
            top: p.top,
            width: p.size,
            height: p.size,
            animationDelay: p.delay,
            animationDuration: p.duration,
          }}
        />
      ))}
    </div>
  );
};

export default function App() {
  const [url, setUrl] = useState('');
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [metadata, setMetadata] = useState<VideoMetadata | null>(null);
  const [selectedFormat, setSelectedFormat] = useState<string>('');
  const [isDownloading, setIsDownloading] = useState(false);
  const [downloadProgress, setDownloadProgress] = useState(0);
  const [downloadComplete, setDownloadComplete] = useState(false);

  const handleAnalyze = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!url.trim()) return;

    setIsAnalyzing(true);
    setError(null);
    setMetadata(null);
    setDownloadComplete(false);
    setDownloadProgress(0);

    try {
      const res = await fetch('/api/analyze', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ url }),
      });

      const data = await res.json();

      if (!res.ok) {
        throw new Error(data.error || 'Failed to analyze URL');
      }

      setMetadata(data);
      if (data.formats && data.formats.length > 0) {
        setSelectedFormat(data.formats[0].id);
      }
    } catch (err: any) {
      setError(err.message);
    } finally {
      setIsAnalyzing(false);
    }
  };

  const handleDownload = async () => {
    if (!metadata || !selectedFormat) return;

    setIsDownloading(true);
    setDownloadProgress(0);

    const format = metadata.formats.find(f => f.id === selectedFormat);
    const type = format?.type || 'video';

    // Simulate progress for UI feedback before triggering the actual browser download
    const progressInterval = setInterval(() => {
      setDownloadProgress((prev) => {
        if (prev >= 95) {
          clearInterval(progressInterval);
          return 95;
        }
        return prev + Math.random() * 20;
      });
    }, 200);

    try {
      // Construct the download URL
      const downloadUrl = `/api/download?url=${encodeURIComponent(url)}&formatId=${selectedFormat}&type=${type}`;
      
      // Trigger the browser's native download
      const a = document.createElement('a');
      a.href = downloadUrl;
      a.download = ''; // Let the server's Content-Disposition handle the filename
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);

      clearInterval(progressInterval);
      setDownloadProgress(100);
      
      setTimeout(() => {
        setDownloadComplete(true);
        setIsDownloading(false);
        
        // Reset success state after a few seconds
        setTimeout(() => setDownloadComplete(false), 3000);
      }, 500);

    } catch (err: any) {
      clearInterval(progressInterval);
      setError(err.message);
      setIsDownloading(false);
    }
  };

  const getPlatformIcon = (platform: string) => {
    switch (platform.toLowerCase()) {
      case 'youtube': return <Youtube className="w-5 h-5 text-red-500" />;
      case 'instagram': return <Instagram className="w-5 h-5 text-pink-500" />;
      case 'facebook': return <Facebook className="w-5 h-5 text-blue-500" />;
      case 'tiktok': return <Music className="w-5 h-5 text-cyan-400" />;
      default: return <Video className="w-5 h-5 text-gray-400" />;
    }
  };

  return (
    <div className="min-h-screen flex flex-col relative font-sans">
      <AnimatedBackground />

      {/* Header */}
      <header className="w-full p-6 flex justify-between items-center z-10 glass-panel border-b-0 rounded-none bg-black/20">
        <motion.div 
          initial={{ opacity: 0, x: -20 }}
          animate={{ opacity: 1, x: 0 }}
          className="flex items-center gap-2"
        >
          <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-cyan-400 to-blue-600 flex items-center justify-center neon-glow">
            <Download className="w-6 h-6 text-white" />
          </div>
          <h1 className="text-2xl font-bold tracking-tight">
            Safari<span className="neon-text">Fetch</span>
          </h1>
        </motion.div>
        
        <motion.div 
          initial={{ opacity: 0, x: 20 }}
          animate={{ opacity: 1, x: 0 }}
          className="hidden sm:flex gap-4 text-sm font-medium text-gray-300"
        >
          <div className="flex items-center gap-1 hover:text-white transition-colors"><Youtube className="w-4 h-4" /> YouTube</div>
          <div className="flex items-center gap-1 hover:text-white transition-colors"><Instagram className="w-4 h-4" /> Instagram</div>
          <div className="flex items-center gap-1 hover:text-white transition-colors"><Music className="w-4 h-4" /> TikTok</div>
        </motion.div>
      </header>

      {/* Main Content */}
      <main className="flex-1 flex flex-col items-center justify-center p-4 sm:p-8 z-10 w-full max-w-4xl mx-auto">
        
        <motion.div 
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          className="text-center mb-10 w-full"
        >
          <h2 className="text-4xl sm:text-5xl md:text-6xl font-extrabold mb-4 leading-tight">
            Download Any Video <br className="hidden sm:block" />
            <span className="neon-text">In Seconds.</span>
          </h2>
          <p className="text-gray-400 text-lg max-w-2xl mx-auto">
            Paste a link from YouTube, TikTok, Instagram, or Facebook to fetch high-quality MP4 or MP3 instantly.
          </p>
        </motion.div>

        {/* Input Section */}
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
                onChange={(e) => setUrl(e.target.value)}
                placeholder="Paste video URL here..."
                className="w-full pl-12 pr-4 py-4 bg-black/40 border border-white/10 rounded-xl text-white placeholder-gray-500 focus:outline-none focus:ring-2 focus:ring-cyan-400/50 transition-all"
                required
              />
            </div>
            <button
              type="submit"
              disabled={isAnalyzing || !url.trim()}
              className="px-8 py-4 bg-gradient-to-r from-cyan-500 to-blue-600 hover:from-cyan-400 hover:to-blue-500 text-white font-bold rounded-xl transition-all neon-glow-hover disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center gap-2"
            >
              {isAnalyzing ? (
                <>
                  <Loader2 className="w-5 h-5 animate-spin" />
                  Analyzing
                </>
              ) : (
                <>
                  Fetch
                  <ChevronDown className="w-5 h-5 -rotate-90" />
                </>
              )}
            </button>
          </form>
        </motion.div>

        {/* Error Message */}
        <AnimatePresence>
          {error && (
            <motion.div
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

        {/* Results Section */}
        <AnimatePresence>
          {metadata && (
            <motion.div
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: 20 }}
              className="w-full max-w-2xl glass-panel p-6 rounded-3xl overflow-hidden"
            >
              <div className="flex flex-col md:flex-row gap-6">
                {/* Thumbnail */}
                <div className="w-full md:w-1/2 relative rounded-xl overflow-hidden group aspect-video md:aspect-auto">
                  <img 
                    src={metadata.thumbnail} 
                    alt={metadata.title} 
                    className="w-full h-full object-cover transition-transform duration-500 group-hover:scale-105"
                  />
                  <div className="absolute inset-0 bg-black/40 flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity">
                    <PlayCircle className="w-12 h-12 text-white/80" />
                  </div>
                  <div className="absolute bottom-2 right-2 bg-black/70 px-2 py-1 rounded text-xs font-medium text-white">
                    {metadata.duration}
                  </div>
                  <div className="absolute top-2 left-2 bg-black/70 p-1.5 rounded-lg backdrop-blur-md">
                    {getPlatformIcon(metadata.platform)}
                  </div>
                </div>

                {/* Info & Download */}
                <div className="w-full md:w-1/2 flex flex-col justify-between">
                  <div>
                    <h3 className="text-xl font-bold text-white line-clamp-2 mb-2 leading-snug">
                      {metadata.title}
                    </h3>
                    <p className="text-sm text-gray-400 mb-4 flex items-center gap-1">
                      Source: <span className="text-white font-medium">{metadata.platform}</span>
                      {(metadata as any).isMock && (
                        <span className="ml-2 text-xs bg-yellow-500/20 text-yellow-400 px-2 py-0.5 rounded-full border border-yellow-500/30">
                          Mocked (API Key Required)
                        </span>
                      )}
                    </p>

                    {/* Format Selector */}
                    <div className="space-y-2 mb-6">
                      <label className="text-xs font-semibold text-gray-400 uppercase tracking-wider">
                        Select Quality
                      </label>
                      <div className="relative">
                        <select
                          value={selectedFormat}
                          onChange={(e) => setSelectedFormat(e.target.value)}
                          className="w-full appearance-none bg-white/5 border border-white/10 rounded-xl px-4 py-3 text-white focus:outline-none focus:ring-2 focus:ring-cyan-400/50 cursor-pointer"
                        >
                          {metadata.formats.map((f) => (
                            <option key={f.id} value={f.id} className="bg-gray-900 text-white">
                              {f.quality} • {f.type === 'video' ? 'MP4' : 'MP3'} ({f.size})
                            </option>
                          ))}
                        </select>
                        <ChevronDown className="absolute right-4 top-1/2 -translate-y-1/2 w-5 h-5 text-gray-400 pointer-events-none" />
                      </div>
                    </div>
                  </div>

                  {/* Download Action */}
                  <div className="relative">
                    {downloadComplete ? (
                      <motion.div 
                        initial={{ scale: 0.9, opacity: 0 }}
                        animate={{ scale: 1, opacity: 1 }}
                        className="w-full py-3.5 bg-green-500/20 border border-green-500/30 text-green-400 rounded-xl flex items-center justify-center gap-2 font-bold"
                      >
                        <CheckCircle className="w-5 h-5" />
                        Download Complete
                      </motion.div>
                    ) : (
                      <button
                        onClick={handleDownload}
                        disabled={isDownloading}
                        className="w-full py-3.5 bg-gradient-to-r from-cyan-500 to-blue-600 hover:from-cyan-400 hover:to-blue-500 text-white font-bold rounded-xl transition-all neon-glow-hover disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center gap-2 relative overflow-hidden"
                      >
                        {isDownloading ? (
                          <>
                            <span className="relative z-10 flex items-center gap-2">
                              <Loader2 className="w-5 h-5 animate-spin" />
                              Downloading... {Math.round(downloadProgress)}%
                            </span>
                            <div 
                              className="absolute left-0 top-0 bottom-0 bg-white/20 transition-all duration-300 ease-out"
                              style={{ width: `${downloadProgress}%` }}
                            />
                          </>
                        ) : (
                          <>
                            <Download className="w-5 h-5" />
                            Download / Save to Gallery
                          </>
                        )}
                      </button>
                    )}
                  </div>
                </div>
              </div>
            </motion.div>
          )}
        </AnimatePresence>

      </main>

      {/* Footer */}
      <footer className="w-full p-6 text-center z-10 text-gray-500 text-sm">
        <p>
          Created with <span className="text-red-500">♥</span> by <span className="text-white font-semibold">Safari</span>
        </p>
        <p className="mt-1 text-xs opacity-50">
          Note: This is a UI prototype. Actual downloading requires backend scraping integrations.
        </p>
      </footer>
    </div>
  );
}
