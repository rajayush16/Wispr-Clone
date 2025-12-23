import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { AlertTriangle, AudioWaveform, Copy, Mic, Square, Trash2 } from 'lucide-react'

import { Badge } from './components/ui/badge'
import { Button } from './components/ui/button'
import { Card, CardContent, CardHeader } from './components/ui/card'
import { Textarea } from './components/ui/textarea'
import { PCM_SAMPLE_RATE, useMicrophone } from './audio/useMicrophone'
import { DeepgramClient } from './services/deepgram'
import { useAppStore } from './store/useAppStore'

const statusCopy = {
  idle: 'Idle',
  ready: 'Ready',
  recording: 'Listening',
  error: 'Error',
} as const

export default function App() {
  const {
    apiKey,
    setApiKey,
    isRecording,
    isConnecting,
    transcript,
    interim,
    error,
    setRecording,
    setConnecting,
    setError,
    appendFinal,
    setInterim,
    clearTranscript,
  } = useAppStore()

  const { status, error: micError, start, stop } = useMicrophone()
  const clientRef = useRef<DeepgramClient | null>(null)
  const [isHolding, setIsHolding] = useState(false)
  const [debugInfo, setDebugInfo] = useState({
    mimeType: `linear16/${PCM_SAMPLE_RATE}`,
    chunks: 0,
    bytes: 0,
    dgState: 'idle',
    lastMessage: 'none',
    lastMessageAt: '',
    closeCode: '',
    closeReason: '',
  })
  const [copyState, setCopyState] = useState<'idle' | 'copied' | 'error'>('idle')

  const combinedError = error ?? micError
  const statusLabel = statusCopy[status]
  const fullTranscript = useMemo(() => {
    if (!interim) {
      return transcript
    }
    return transcript ? `${transcript} ${interim}` : interim
  }, [interim, transcript])

  const stopSession = useCallback(() => {
    stop()
    clientRef.current?.close()
    clientRef.current = null
    setRecording(false)
    setConnecting(false)
  }, [setConnecting, setRecording, stop])

  const startSession = useCallback(async () => {
    if (isRecording || isConnecting) {
      return
    }

    if (!apiKey.trim()) {
      setError('Add your Deepgram API key to start transcription.')
      return
    }

    if (!navigator.mediaDevices?.getUserMedia) {
      setError('Audio capture is not supported in this environment.')
      return
    }

    setError(null)
    setConnecting(true)
    clearTranscript()

    const nowIso = new Date().toLocaleTimeString()
    setDebugInfo({
      mimeType: `linear16/${PCM_SAMPLE_RATE}`,
      chunks: 0,
      bytes: 0,
      dgState: 'connecting',
      lastMessage: 'none',
      lastMessageAt: nowIso,
      closeCode: '',
      closeReason: '',
    })

    const client = new DeepgramClient({
      onTranscript: (event) => {
        if (event.isFinal) {
          appendFinal(event.transcript)
        } else {
          setInterim(event.transcript)
        }
      },
      onError: (message) => setError(message),
      onClose: (event) => {
        setRecording(false)
        setConnecting(false)
        if (event) {
          setDebugInfo((prev) => ({
            ...prev,
            closeCode: String(event.code),
            closeReason: event.reason || 'none',
          }))
        }
      },
      onStateChange: (state) => {
        setDebugInfo((prev) => ({ ...prev, dgState: state }))
      },
      onMessage: (payload) => {
        const label = payload.type
          ? payload.type
          : payload.hasTranscript
          ? payload.isFinal
            ? 'final'
            : 'interim'
          : 'metadata'
        setDebugInfo((prev) => ({
          ...prev,
          lastMessage: label,
          lastMessageAt: new Date().toLocaleTimeString(),
        }))
      },
    })

    try {
      await client.connect(apiKey, {
        encoding: 'linear16',
        sampleRate: PCM_SAMPLE_RATE,
        channels: 1,
      })
      clientRef.current = client
      await start({
        onChunk: (chunk) => {
          const size = chunk.byteLength ?? 0
          setDebugInfo((prev) => ({
            ...prev,
            chunks: prev.chunks + 1,
            bytes: prev.bytes + size,
          }))
          client.sendAudio(chunk)
        },
      })
      setRecording(true)
      setConnecting(false)
    } catch (err) {
      client.close()
      setRecording(false)
      setConnecting(false)
    }
  }, [
    apiKey,
    appendFinal,
    clearTranscript,
    isConnecting,
    isRecording,
    setConnecting,
    setError,
    setInterim,
    setRecording,
    start,
  ])

  const handleCopy = useCallback(async () => {
    if (!fullTranscript) {
      return
    }

    try {
      await navigator.clipboard.writeText(fullTranscript)
      setCopyState('copied')
      setTimeout(() => setCopyState('idle'), 1600)
    } catch (err) {
      setCopyState('error')
      setTimeout(() => setCopyState('idle'), 1600)
    }
  }, [fullTranscript])

  const handlePointerDown = useCallback(async () => {
    setIsHolding(true)
    await startSession()
  }, [startSession])

  const handlePointerUp = useCallback(() => {
    if (!isHolding) {
      return
    }
    setIsHolding(false)
    stopSession()
  }, [isHolding, stopSession])

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.code !== 'Space' || event.repeat) {
        return
      }

      const target = event.target as HTMLElement | null
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable)) {
        return
      }

      setIsHolding(true)
      startSession()
    }

    const handleKeyUp = (event: KeyboardEvent) => {
      if (event.code !== 'Space') {
        return
      }
      setIsHolding(false)
      stopSession()
    }

    window.addEventListener('keydown', handleKeyDown)
    window.addEventListener('keyup', handleKeyUp)
    return () => {
      window.removeEventListener('keydown', handleKeyDown)
      window.removeEventListener('keyup', handleKeyUp)
    }
  }, [startSession, stopSession])

  useEffect(() => {
    return () => stopSession()
  }, [stopSession])

  return (
    <div className="bg-grid min-h-screen px-6 py-10 text-slate-900">
      <div className="mx-auto flex w-full max-w-5xl flex-col gap-8">
        <header className="flex flex-col gap-4">
          <div className="flex items-center justify-between">
            <div>
              <p className="text-sm uppercase tracking-[0.3em] text-emerald-500">Whispr Flow</p>
              <h1 className="font-display text-4xl font-semibold text-slate-900">
                Voice to text, without the friction.
              </h1>
            </div>
            <Badge variant={status === 'error' ? 'danger' : status === 'recording' ? 'default' : 'neutral'}>
              {isConnecting ? 'Connecting' : statusLabel}
            </Badge>
          </div>
          <p className="max-w-2xl text-base text-slate-600">
            Hold the mic button (or press space) to capture audio, stream it to Deepgram, and instantly get clean
            transcripts ready to insert.
          </p>
        </header>

        <Card className="glass-panel">
          <CardHeader className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
            <div>
              <h2 className="font-display text-2xl font-semibold text-slate-900">Session Controls</h2>
              <p className="text-sm text-slate-500">Push-to-talk controls and Deepgram setup.</p>
            </div>
            <div className="flex flex-wrap items-center gap-3">
              <Button
                variant={isRecording ? 'danger' : 'secondary'}
                onClick={isRecording ? stopSession : startSession}
              >
                {isRecording ? <Square size={16} /> : <AudioWaveform size={16} />}
                {isRecording ? 'Stop' : 'Start'}
              </Button>
              <Button variant="outline" onClick={clearTranscript} disabled={!transcript && !interim}>
                <Trash2 size={16} />
                Clear
              </Button>
            </div>
          </CardHeader>
          <CardContent className="grid gap-6 md:grid-cols-[1.1fr_0.9fr]">
            <div className="space-y-4">
              <label className="text-sm font-semibold text-slate-700">Deepgram API Key</label>
              <input
                type="password"
                value={apiKey}
                onChange={(event) => setApiKey(event.target.value)}
                placeholder="dg_..."
                className="h-12 w-full rounded-2xl border border-slate-200 bg-white px-4 text-sm shadow-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400"
              />
              <div className="flex items-center gap-3 text-xs text-slate-500">
                <div className="h-2 w-2 rounded-full bg-emerald-400" />
                Keys are stored locally and never leave your device.
              </div>
            </div>

            <div className="rounded-3xl border border-slate-200/70 bg-white p-5">
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-xs uppercase tracking-widest text-slate-400">Push to talk</p>
                  <p className="font-display text-lg font-semibold text-slate-900">Hold to capture</p>
                </div>
                <div className="flex h-10 w-10 items-center justify-center rounded-full bg-emerald-100 text-emerald-600">
                  <Mic size={18} />
                </div>
              </div>
              <div className="mt-6">
                <button
                  type="button"
                  onPointerDown={handlePointerDown}
                  onPointerUp={handlePointerUp}
                  onPointerLeave={handlePointerUp}
                  className={`flex h-24 w-full items-center justify-center rounded-3xl border border-emerald-200 bg-emerald-50 text-sm font-semibold uppercase tracking-[0.3em] text-emerald-700 transition-all ${
                    isRecording ? 'animate-pulse-ring bg-emerald-500 text-white shadow-lg' : ''
                  }`}
                >
                  {isRecording ? 'Listening...' : 'Hold'}
                </button>
                <p className="mt-3 text-xs text-slate-500">Spacebar works too.</p>
              </div>
            </div>
          </CardContent>
        </Card>

        <Card className="glass-panel animate-fade-up">
          <CardHeader className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
            <div>
              <h2 className="font-display text-2xl font-semibold text-slate-900">Live Transcript</h2>
              <p className="text-sm text-slate-500">
                Final results accumulate here. Interim results appear in soft gray.
              </p>
            </div>
            <div className="flex items-center gap-3">
              <Button variant="outline" onClick={handleCopy} disabled={!fullTranscript}>
                <Copy size={16} />
                {copyState === 'copied' ? 'Copied' : copyState === 'error' ? 'Failed' : 'Copy'}
              </Button>
            </div>
          </CardHeader>
          <CardContent className="space-y-4">
            {combinedError ? (
              <div className="flex items-center gap-3 rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
                <AlertTriangle size={18} />
                {combinedError}
              </div>
            ) : null}

            <Textarea readOnly value={fullTranscript} placeholder="Your transcript will appear here..." />

            {interim ? (
              <p className="text-sm italic text-slate-400">Live: {interim}</p>
            ) : (
              <p className="text-xs text-slate-400">Speak to see interim results in real time.</p>
            )}

            <div className="rounded-2xl border border-slate-200 bg-white/70 px-4 py-3 text-xs text-slate-500">
              <div className="flex flex-wrap gap-3">
                <span>Mic: {statusLabel}</span>
                <span>DG: {debugInfo.dgState}</span>
                <span>Mime: {debugInfo.mimeType}</span>
                <span>Chunks: {debugInfo.chunks}</span>
                <span>KB: {(debugInfo.bytes / 1024).toFixed(1)}</span>
                <span>Last: {debugInfo.lastMessage}</span>
                <span>At: {debugInfo.lastMessageAt}</span>
                <span>Close: {debugInfo.closeCode || 'n/a'}</span>
                <span>Reason: {debugInfo.closeReason || 'n/a'}</span>
              </div>
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  )
}
