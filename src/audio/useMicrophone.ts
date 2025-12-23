import { useCallback, useRef, useState } from 'react'

export type MicrophoneStatus = 'idle' | 'ready' | 'recording' | 'error'

type StartOptions = {
  onChunk: (chunk: ArrayBuffer) => void
}

export const PCM_SAMPLE_RATE = 16000
const processorBufferSize = 4096

const downsampleBuffer = (
  buffer: Float32Array,
  inputSampleRate: number,
  outputSampleRate: number
) => {
  if (outputSampleRate === inputSampleRate) {
    return buffer
  }

  const sampleRateRatio = inputSampleRate / outputSampleRate
  const newLength = Math.round(buffer.length / sampleRateRatio)
  const result = new Float32Array(newLength)
  let offsetResult = 0
  let offsetBuffer = 0

  while (offsetResult < result.length) {
    const nextOffsetBuffer = Math.round((offsetResult + 1) * sampleRateRatio)
    let accum = 0
    let count = 0

    for (let i = offsetBuffer; i < nextOffsetBuffer && i < buffer.length; i += 1) {
      accum += buffer[i]
      count += 1
    }

    result[offsetResult] = count > 0 ? accum / count : 0
    offsetResult += 1
    offsetBuffer = nextOffsetBuffer
  }

  return result
}

const convertToPcm16 = (input: Float32Array) => {
  const output = new Int16Array(input.length)
  for (let i = 0; i < input.length; i += 1) {
    const sample = Math.max(-1, Math.min(1, input[i]))
    output[i] = sample < 0 ? sample * 0x8000 : sample * 0x7fff
  }
  return output
}

export function useMicrophone() {
  const [status, setStatus] = useState<MicrophoneStatus>('idle')
  const [error, setError] = useState<string | null>(null)
  const audioContextRef = useRef<AudioContext | null>(null)
  const sourceRef = useRef<MediaStreamAudioSourceNode | null>(null)
  const processorRef = useRef<ScriptProcessorNode | null>(null)
  const gainRef = useRef<GainNode | null>(null)
  const streamRef = useRef<MediaStream | null>(null)

  const stopTracks = () => {
    streamRef.current?.getTracks().forEach((track) => track.stop())
    streamRef.current = null
  }

  const start = useCallback(async ({ onChunk }: StartOptions) => {
    try {
      setError(null)
      if (typeof AudioContext === 'undefined') {
        setError('Audio capture is not supported in this environment.')
        setStatus('error')
        throw new Error('audio-context-not-supported')
      }

      const stream = await navigator.mediaDevices.getUserMedia({ audio: true })
      streamRef.current = stream

      const audioContext = new AudioContext()
      audioContextRef.current = audioContext

      const source = audioContext.createMediaStreamSource(stream)
      sourceRef.current = source

      const processor = audioContext.createScriptProcessor(processorBufferSize, 1, 1)
      processorRef.current = processor

      const gain = audioContext.createGain()
      gain.gain.value = 0
      gainRef.current = gain

      processor.onaudioprocess = (event) => {
        const input = event.inputBuffer.getChannelData(0)
        const downsampled = downsampleBuffer(input, audioContext.sampleRate, PCM_SAMPLE_RATE)
        const pcm16 = convertToPcm16(downsampled)
        onChunk(pcm16.buffer)
      }

      source.connect(processor)
      processor.connect(gain)
      gain.connect(audioContext.destination)
      setStatus('recording')
    } catch (err) {
      setError('Microphone permission denied or unavailable.')
      setStatus('error')
      stopTracks()
      throw err
    }
  }, [])

  const stop = useCallback(() => {
    processorRef.current?.disconnect()
    processorRef.current = null
    sourceRef.current?.disconnect()
    sourceRef.current = null
    gainRef.current?.disconnect()
    gainRef.current = null
    if (audioContextRef.current) {
      audioContextRef.current.close()
      audioContextRef.current = null
    }
    stopTracks()
    setStatus('ready')
  }, [])

  const reset = useCallback(() => {
    stop()
    setStatus('idle')
    setError(null)
  }, [stop])

  return {
    status,
    error,
    start,
    stop,
    reset,
  }
}
