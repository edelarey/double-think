# DoubleThink

DoubleThink is a local web app for analyzing reversed speech in audio and video. It is inspired by George Orwell’s “doublethink” and by David Oates’ Reverse Speech workflow: upload a recording, reverse the soundtrack, listen slowly, and document what you hear.

It is a **Vue 3** client with an **Express** backend. FFmpeg (via `ffmpeg-static`) handles conversion, clipping, and muxing.

Reverse Speech is an unproven claim. People often hear primed phrases in reversed noise. The app follows a listening protocol (slow speed, short passes, checkpoints) so findings can be tested instead of suggested first.

## Features

### Video analysis

- Dual players: original picture on the left, reverse-speech player on the right
- **Chunk reverse** (short windows, lip-sync) or **full reverse** (classic backmasking; reverse time maps to `duration − t`)
- Independent forward and reverse waveforms, region select, loop, skip, and jump-to-time
- Sync on/off, playback from **0.25x–2x** including **0.85x** and **0.7x** (the speeds reverse-speech analysts typically use)
- **10s listen protocol**: play ten seconds forward, then the same ten seconds reversed
- **Forward then reverse**: A/B the current selection
- **Voice focus**: band-limit reversed audio to roughly 120 Hz–6 kHz
- Volume boost on the reverse player (up to 200%)
- Markers on the timeline
- Save snippets as audio or video, with a reversal worksheet (forward text, reverse text, category, seven checkpoints, validity factor)

### Audio analysis

- MP3, WAV, and other formats FFmpeg can decode
- Same **chunk** vs **full** reverse modes as video
- Chunk size 0.1s–5.0s when using chunk reverse (aligned forward/reverse timelines)
- Waveforms, spectrogram, MFCC, and re-detectable energy/formant segments
- Real-time microphone analysis tab

### Snippet library

- Audio and video snippets in one place, with speed, chunk size, timestamps, and worksheet fields
- Exports:
  - **Expert package**: forward clip at the chosen speed, then reverse at 1x, 0.75x, and 0.5x
  - **Audio only**: stitched forward + reverse WAV
  - **Video only**: stitched forward + reverse MP4

### Backend

- Uploads up to **1GB**
- Streaming PCM reversal (one chunk at a time; optional edge fades so chunk joins do not click)
- Live job progress over SSE (`/api/jobs/:id/events`)
- Analyses stored as JSON under `outputs/`
- One heavy job at a time (analyze / process-video / stitch)

## Prerequisites

- **Node.js** 22 or newer (required by Vite 8)
- FFmpeg is bundled with `ffmpeg-static`. A system FFmpeg install is optional.

## Installation

```bash
git clone <repository-url>
cd double-think
npm install
```

`package.json` already allows install scripts for `ffmpeg-static` (the bundled FFmpeg binary) and `esbuild` (used by Vite). Newer npm versions block those by default unless they are listed under `allowScripts`.

`uploads/` and `outputs/` (with `snippets/`, `reversed/`, `videos/`, `audio/`) are created automatically when the server starts.

`package-lock.json` is committed, so `npm ci` gives the same dependency versions every time.

## Usage

One command starts the API and the Vite frontend:

```bash
npm run dev
```

That is http://localhost:5173 (UI) with `/api`, `/outputs`, and `/uploads` proxied to http://localhost:3000. Ctrl+C in that terminal sends SIGTERM to both processes, waits for them to exit, and force-kills anything left after 5 seconds. A second Ctrl+C kills immediately.

To run them separately:

```bash
npm run start-server   # API only, port 3000
npm run dev:client     # Vite only, port 5173
```

Stop both with `npm run stop`. Production-style: `npm run build`, then `npm run start-server` (Express also serves `dist/`).

### Video analysis

1. Open **Video Analysis**.
2. Choose a file (client-side size cap is selectable up to 1GB).
3. Pick **Chunk reverse** (lip-sync) or **Full reverse** (classic backmasking).
4. For chunk reverse, set chunk size (for example 2.0s).
5. Process the video. A progress bar reports extract → reverse → mux.
6. Listen at **0.85x** or **0.7x**. Use **10s listen protocol** or drag a region and **Forward then reverse**.
7. Save a snippet with forward transcript, reverse transcript, category, and checkpoints.
8. Export an expert package, audio-only, or video-only clip from the card or from **Video Snippets**.

### Audio analysis

Same reversal modes and chunk size. Forward and reverse waveforms stay time-aligned in chunk mode; full reverse inverts the reverse timeline relative to the original.

## Reversal modes

| Mode | What it does | When to use it |
| --- | --- | --- |
| **Chunk reverse** | Each window of audio is reversed in place. The picture still plays forward. Short fades at window edges reduce clicks. | Watching lips while listening to reversed phonemes. |
| **Full reverse** | The whole soundtrack is reversed. Reverse-player time `t` is original time `duration − t`. | Classic backmasking / Oates-style “play the tape backwards.” |

Chunk windows below ~70 ms tend to stay intelligible as *forward* speech (locally time-reversed speech). Multi-second windows do not. That is a different effect from full-file reverse.

## Listening protocol

1. Do not decide the phrase in advance.
2. Play about ten seconds forward, then the same ten seconds reversed, a few times.
3. Prefer **0.85x** (or **0.7x** if it is still a smear).
4. Document only phrases that still stand up after several unprompted passes.
5. Score with the seven checkpoints (syllable count, distinct phones, word edges, spacing, separation from gibberish, speech-like tone, grammar). Validity 5 means all seven passed.

## Project structure

```
double-think/
├── public/                 # Static assets
├── server/
│   ├── index.js            # Express app, static files, listen
│   ├── processAudio.js     # Streaming chunk / full reverse
│   ├── lib/                # Paths, FFmpeg spawn wrapper, WAV I/O, jobs/SSE, upload
│   └── routes/             # Audio, videos, markers, snippets, job events
├── src/
│   ├── api.js              # Same-origin axios client
│   ├── constants.js        # Speeds, categories, checkpoints
│   ├── components/         # VideoAnalyzer, AudioAnalyzer, libraries, About
│   └── composables/        # Sync, markers, volume/EQ, job progress
├── uploads/                # Incoming files (gitignored)
└── outputs/                # Processed media and JSON (gitignored)
```

## Scripts

| Script | Purpose |
| --- | --- |
| `npm run dev` | API + Vite together (ports 3000 and 5173) |
| `npm run start-server` | API only |
| `npm run dev:client` | Vite only |
| `npm run stop` | Stop API and Vite started from this repo |
| `npm run build` | Production frontend into `dist/` |
| `npm test` | Node test runner (`server/**/*.test.js`) |

## Configuration

- **Ports**: frontend 5173, backend 3000 (override with `PORT`)
- **Upload limit**: `server/lib/upload.js` (default 1GB)
- **API**: Vite proxies `/api`, `/outputs`, and `/uploads` to the backend, so the client uses relative URLs

## License

Double Think v1.3.0 © 2026. MIT License. See `LICENSE`.
