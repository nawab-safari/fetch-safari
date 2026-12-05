# SafariFetch

SafariFetch inspects public YouTube video formats with **yt-dlp** and can download a selected video quality or MP3 audio. Video downloads are processed to MP4 and audio downloads to MP3 with **FFmpeg**. The app only accepts HTTPS links from exact YouTube hostnames, and the user must confirm they own the video or have permission to download it. It does not use proxy rotation, CAPTCHA/bot-check evasion, rate-limit bypasses, or private/restricted-content access.

Use this app only for media you own or are otherwise authorized to download, and follow applicable copyright law and YouTube's terms.

## Requirements

- Node.js 20.6 or newer and npm
- yt-dlp installed on the server and available on `PATH`, or set `YTDLP_PATH`
- FFmpeg installed on the server and available on `PATH`, or set `FFMPEG_LOCATION`

FFmpeg should include both `ffmpeg` and `ffprobe`. yt-dlp and FFmpeg are system tools rather than npm dependencies, so install and update them using the package manager or deployment image for your operating system. The server never downloads these binaries at runtime.

## Install and run locally

```sh
npm ci
cp .env.example .env
# Adjust YTDLP_PATH and FFMPEG_LOCATION in .env if the tools aren't on PATH.
npm run dev
```

The Express server listens on `PORT` when set, or port `3000` by default. It binds to `0.0.0.0` for hosted previews. The browser UI and API use the same origin.

## Verify and build

```sh
npm run typecheck
npm test
npm run build
```

`npm run build` type-checks the project, builds the browser assets into `dist/`, and compiles the Express server into `dist-server/`.

## Production start

Build first, then run:

```sh
npm run build
PORT=8080 npm start
```

Install yt-dlp and FFmpeg in the deployment environment, then configure `YTDLP_PATH`, `FFMPEG_LOCATION` (if needed), and `PORT`. `YTDLP_PATH` defaults to the `yt-dlp` command; `FFMPEG_LOCATION` is passed to yt-dlp's `--ffmpeg-location` option. The production server serves the built front end and API on the deployment-provided `PORT` (default `3000`).

## API

- `POST /api/analyze` with `{"url":"https://www.youtube.com/watch?v=..."}` returns the title, duration, thumbnail, and compatible quality choices.
- `POST /api/download` with `{"url":"...","formatId":"720p","authorized":true}` processes the selected format and responds with the MP4 or MP3 file. Supported `formatId` values are `best`, `1080p`, `720p`, `480p`, `360p`, and `mp3` when compatible with the source.
- `GET /healthz` is a basic liveness check.

The server limits downloads to 512 MiB and allows at most two simultaneous download jobs. yt-dlp operations have time limits; unavailable or unsupported videos return an error instead of being retried or bypassed.
