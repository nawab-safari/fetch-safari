// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import type { HTMLAttributes, ReactNode } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import App from '../src/App';

vi.mock('motion/react', async () => {
  const React = await import('react');
  const MotionElement = (props: HTMLAttributes<HTMLDivElement> & Record<string, unknown>) => {
    const { children, initial, animate, exit, transition, ...domProps } = props;
    void initial;
    void animate;
    void exit;
    void transition;
    return React.createElement('div', domProps as HTMLAttributes<HTMLDivElement>, children as ReactNode);
  };
  const motion = new Proxy({}, { get: () => MotionElement });
  const AnimatePresence = ({ children }: { children: ReactNode }) =>
    React.createElement(React.Fragment, null, children);
  return { motion, AnimatePresence };
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

function jsonResponse(payload: unknown, status = 200): Response {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

function submitYouTubeUrl(): void {
  fireEvent.change(screen.getByRole('textbox', { name: 'YouTube video URL' }), {
    target: { value: 'https://www.youtube.com/watch?v=abcdefghijk' },
  });
  fireEvent.click(screen.getByRole('button', { name: /get formats/i }));
}

const metadata = {
  id: 'abcdefghijk',
  title: 'Metadata test video',
  thumbnail: 'https://i.ytimg.com/vi/abcdefghijk/hqdefault.jpg',
  duration: '3:07',
  platform: 'YouTube',
  formats: [],
};

describe('YouTube download UI', () => {
  it('shows returned video details and the compatible format choices', async () => {
    const fetchMock = vi.fn().mockResolvedValue(jsonResponse(metadata));
    vi.stubGlobal('fetch', fetchMock);
    render(<App />);

    submitYouTubeUrl();

    expect(await screen.findByRole('heading', { name: 'Metadata test video' })).toBeTruthy();
    expect(screen.getByRole('status').textContent).toMatch(/No compatible download formats/i);
    expect(screen.getByText('YouTube only', { exact: true })).toBeTruthy();
    expect(screen.queryByRole('button', { name: /download/i })).toBeNull();
    expect(screen.queryByText(/download complete|\d+%/i)).toBeNull();
    expect(fetchMock).toHaveBeenCalledWith('/api/analyze', expect.objectContaining({ method: 'POST' }));
  });

  it('shows a yt-dlp setup error instead of a result', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(jsonResponse({
      error: 'yt-dlp is not installed or is not available on the server.',
    }, 503)));
    render(<App />);

    submitYouTubeUrl();

    expect(await screen.findByRole('alert')).toHaveProperty(
      'textContent',
      expect.stringContaining('yt-dlp is not installed'),
    );
    expect(screen.queryByRole('heading', { name: 'Metadata test video' })).toBeNull();
  });

  it('shows a clear message when the network request fails', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('Network disconnected')));
    render(<App />);

    submitYouTubeUrl();

    expect(await screen.findByRole('alert')).toHaveProperty(
      'textContent',
      expect.stringContaining('Network disconnected'),
    );
  });

  it('requires confirmation before a format can be downloaded', async () => {
    const withFormats = {
      ...metadata,
      formats: [
        { id: '720p', type: 'video', quality: 'Up to 720p' },
        { id: 'mp3', type: 'audio', quality: 'MP3 audio' },
      ],
    };
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(jsonResponse(withFormats)));
    render(<App />);

    submitYouTubeUrl();
    expect(await screen.findByRole('heading', { name: 'Metadata test video' })).toBeTruthy();
    const downloadButton = screen.getByRole('button', { name: /download selected format/i }) as HTMLButtonElement;
    expect(downloadButton.disabled).toBe(true);
    fireEvent.change(screen.getByRole('combobox', { name: 'Download quality' }), { target: { value: 'mp3' } });
    expect((screen.getByRole('combobox', { name: 'Download quality' }) as HTMLSelectElement).value).toBe('mp3');
    fireEvent.click(screen.getByRole('checkbox'));
    expect(downloadButton.disabled).toBe(false);
  });

  it('shows a failed download response without claiming the file was downloaded', async () => {
    const withFormats = {
      ...metadata,
      formats: [{ id: '720p', type: 'video', quality: 'Up to 720p' }],
    };
    const responses = [
      jsonResponse(withFormats),
      jsonResponse({ error: 'yt-dlp could not process this video.' }, 502),
    ];
    const requestBodies: string[] = [];
    const fetchMock = vi.fn((_input: RequestInfo | URL, init?: RequestInit) => {
      if (typeof init?.body === 'string') requestBodies.push(init.body);
      return Promise.resolve(responses.shift()!);
    });
    vi.stubGlobal('fetch', fetchMock);
    render(<App />);

    submitYouTubeUrl();
    expect(await screen.findByRole('heading', { name: 'Metadata test video' })).toBeTruthy();
    fireEvent.click(screen.getByRole('checkbox'));
    fireEvent.click(screen.getByRole('button', { name: /download selected format/i }));

    expect((await screen.findByRole('alert')).textContent).toContain('yt-dlp could not process this video');
    expect(fetchMock).toHaveBeenNthCalledWith(2, '/api/download', expect.objectContaining({ method: 'POST' }));
    expect(JSON.parse(requestBodies[1]!)).toMatchObject({ formatId: '720p', authorized: true });
    expect(screen.queryByText(/download complete/i)).toBeNull();
  });

  it('rejects malformed successful responses without claiming success', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(jsonResponse({ title: 'Incomplete response' })));
    render(<App />);

    submitYouTubeUrl();

    expect(await screen.findByRole('alert')).toHaveProperty(
      'textContent',
      expect.stringContaining('invalid response'),
    );
    expect(screen.queryByRole('status')).toBeNull();
  });
});
