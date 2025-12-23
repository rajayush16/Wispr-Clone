# Whispr Flow (Tauri + Deepgram)

Functional clone of Wispr Flow focused on the core push-to-talk voice-to-text workflow.

## Why this architecture
- **Tauri + React** for a lightweight desktop shell with fast UI iteration.
- **Separation of concerns**: `audio/` handles mic capture, `services/` handles Deepgram WebSocket, and `store/` owns app state.
- **Zustand** keeps state predictable without prop drilling.

## Core flow
1. User provides a Deepgram API key.
2. Push-to-talk starts mic capture (`MediaRecorder`).
3. Audio chunks stream to Deepgram over WebSocket.
4. Interim text appears live; final text accumulates in the transcript.
5. Users can copy the transcript for insertion elsewhere.

## Local development
```bash
npm install
npm run dev
```

Run the desktop shell:
```bash
npm run dev:tauri
```

## Deepgram setup
- Create a Deepgram API key and paste it in the app.
- The key is stored locally in `localStorage`.

## Key files
- `src/App.tsx`: UI and orchestration.
- `src/audio/useMicrophone.ts`: mic permission + recording.
- `src/services/deepgram.ts`: WebSocket client for transcription.
- `src/store/useAppStore.ts`: global state.

## Known limitations
- Audio is captured as `audio/webm;codecs=opus`. If a platform does not support this MIME type, the session will fail.
- Browser WebSockets cannot set headers, so the API key is passed via subprotocol. For production, a local proxy or Tauri backend relay is recommended.
- "Insert text" is implemented as copy-to-clipboard to keep cross-platform behavior reliable.

## Assumptions
- A valid Deepgram API key is available.
- Users are fine with a push-to-talk workflow (hold button or spacebar).

## Next ideas
- Use a Tauri backend command to proxy Deepgram requests and avoid exposing API keys.
- Add audio device selection and visual level meters.
