import express from 'express';
import { createServer as createViteServer } from 'vite';
import path from 'path';
import ytdl from '@distube/ytdl-core';

async function startServer() {
  const app = express();
  const PORT = 3000;

  app.use(express.json());

  // API Routes
  
  // Endpoint to analyze the URL and fetch metadata/formats
  app.post('/api/analyze', async (req, res) => {
    const { url } = req.body;
    
    if (!url) {
      return res.status(400).json({ error: 'URL is required.' });
    }

    let platform = 'Unknown';
    if (/youtube\.com|youtu\.be/.test(url)) platform = 'YouTube';
    else if (/tiktok\.com/.test(url)) platform = 'TikTok';
    else if (/instagram\.com/.test(url)) platform = 'Instagram';
    else if (/facebook\.com|fb\.watch/.test(url)) platform = 'Facebook';

    if (platform === 'Unknown') {
      return res.status(400).json({ error: 'Unsupported platform or invalid URL. Please use YouTube, TikTok, Instagram, or Facebook.' });
    }

    try {
      if (platform === 'YouTube') {
        // Real YouTube fetching using @distube/ytdl-core
        const info = await ytdl.getInfo(url);
        const title = info.videoDetails.title;
        const thumbnails = info.videoDetails.thumbnails;
        const thumbnail = thumbnails[thumbnails.length - 1].url;
        
        const durationSec = parseInt(info.videoDetails.lengthSeconds, 10);
        const duration = `${Math.floor(durationSec / 60)}:${(durationSec % 60).toString().padStart(2, '0')}`;

        const formats: any[] = [];
        
        // Filter for video+audio formats
        const videoFormats = ytdl.filterFormats(info.formats, 'videoandaudio');
        const seenQualities = new Set();

        videoFormats.forEach(f => {
          if (f.qualityLabel && !seenQualities.has(f.qualityLabel)) {
            seenQualities.add(f.qualityLabel);
            formats.push({
              id: f.itag.toString(),
              type: 'video',
              quality: f.qualityLabel,
              size: f.contentLength ? `${(parseInt(f.contentLength) / 1024 / 1024).toFixed(1)} MB` : 'Unknown',
            });
          }
        });

        // Add audio-only format
        const audioFormats = ytdl.filterFormats(info.formats, 'audioonly');
        if (audioFormats.length > 0) {
          const bestAudio = audioFormats[0];
          formats.push({
            id: bestAudio.itag.toString(),
            type: 'audio',
            quality: 'MP3 (Audio)',
            size: bestAudio.contentLength ? `${(parseInt(bestAudio.contentLength) / 1024 / 1024).toFixed(1)} MB` : 'Unknown',
          });
        }

        // Sort formats (highest quality first, then audio)
        formats.sort((a, b) => {
          if (a.type === 'audio') return 1;
          if (b.type === 'audio') return -1;
          return parseInt(b.quality) - parseInt(a.quality);
        });

        return res.json({
          title,
          thumbnail,
          duration,
          platform,
          formats,
          isMock: false
        });
      } else {
        // Mock for other platforms (requires premium scraping APIs in production)
        await new Promise(r => setTimeout(r, 1500));
        return res.json({
          title: `Sample ${platform} Video (Mocked)`,
          thumbnail: `https://picsum.photos/seed/${platform.toLowerCase()}${Math.random()}/640/360`,
          duration: '00:30',
          platform,
          isMock: true,
          formats: [
            { id: '1080p', type: 'video', quality: '1080p', size: '45.2 MB' },
            { id: '720p', type: 'video', quality: '720p', size: '22.1 MB' },
            { id: 'mp3', type: 'audio', quality: 'MP3', size: '4.8 MB' },
          ]
        });
      }
    } catch (error: any) {
      console.error('Analyze Error:', error);
      return res.status(500).json({ error: 'Failed to fetch media info. ' + error.message });
    }
  });

  // Endpoint to handle the actual download (using GET for browser direct download)
  app.get('/api/download', async (req, res) => {
    const { url, formatId, type } = req.query;
    
    if (!url || !formatId) {
      return res.status(400).json({ error: 'URL and format are required.' });
    }

    try {
      let platform = 'Unknown';
      if (/youtube\.com|youtu\.be/.test(url as string)) platform = 'YouTube';

      if (platform === 'YouTube') {
        const info = await ytdl.getInfo(url as string);
        const title = info.videoDetails.title.replace(/[^\w\s-]/gi, ''); // Sanitize filename
        const ext = type === 'audio' ? 'mp3' : 'mp4';
        
        res.header('Content-Disposition', `attachment; filename="${title}.${ext}"`);
        
        if (type === 'audio') {
          ytdl(url as string, { quality: formatId as string, filter: 'audioonly' }).pipe(res);
        } else {
          ytdl(url as string, { quality: formatId as string }).pipe(res);
        }
      } else {
        // Mock download for other platforms
        res.header('Content-Disposition', `attachment; filename="sample_video.mp4"`);
        res.send('This is a mock file. In production, integrate a premium API for TikTok/IG/FB.');
      }
    } catch (error: any) {
      console.error('Download Error:', error);
      if (!res.headersSent) {
        res.status(500).send('Download failed: ' + error.message);
      }
    }
  });

  // Vite middleware for development
  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('*', (req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Server running on http://localhost:${PORT}`);
  });
}

startServer();
