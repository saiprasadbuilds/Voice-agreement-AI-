# Agreement AI — Live Voice Document Builder

Voice-driven Indian Rental Agreement prototype built with **Next.js (App Router)**, **ElevenLabs Scribe v3 Live** (WebSocket STT with VAD turn detection), **ElevenLabs v4 Turbo** (streaming TTS), and **OpenAI `gpt-5.6-luna`** (multi-turn intake & structured JSON extraction).

## Architecture

1. **`POST /api/stt-token`**: Mints a single-use `realtime_scribe` token via `@elevenlabs/elevenlabs-js` so the browser connects directly to ElevenLabs over WebSocket without exposing your API key.
2. **Browser Live STT (`scribe_v3_live`)**: Streams 16kHz PCM audio with `commit_strategy=vad`, receiving live partial transcripts and automatic turn-end `committed_transcript` events.
3. **`POST /api/chat`**: Sends conversation + current JSON state to `gpt-5.6-luna`, detects sub-category (`residential` vs `commercial`), updates agreement fields, and returns a concise spoken reply.
4. **`POST /api/tts`**: Streams MP3 audio using `eleven_v4_turbo` (`optimizeStreamingLatency: 3`).
5. **`POST /api/generate-doc`**: Normalizes dates, Indian currency formatting, and special clauses into the 2-page Indian stamp-paper Rental Agreement preview (supports Print/PDF & `.doc` export).

## Environment Variables

Copy `.env.example` to `.env.local` (or set in Vercel Project Settings):

```bash
OPENAI_API_KEY=...
OPENAI_MODEL=gpt-5.6-luna
ELEVENLABS_API_KEY=...
ELEVENLABS_VOICE_ID=EXAVITQu4vr4xnSDxMaL
```

## Local Development

```bash
npm install
npm run dev
```
