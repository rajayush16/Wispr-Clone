export type DeepgramTranscriptEvent = {
  transcript: string
  isFinal: boolean
  confidence?: number
}

type DeepgramClientOptions = {
  model?: string
  language?: string
  interimResults?: boolean
  smartFormat?: boolean
  punctuate?: boolean
  endpointing?: number
  container?: string
  encoding?: string
  sampleRate?: number
  channels?: number
}

type DeepgramClientCallbacks = {
  onTranscript: (event: DeepgramTranscriptEvent) => void
  onError: (message: string) => void
  onClose: (event?: { code: number; reason: string; wasClean: boolean }) => void
  onStateChange?: (state: 'connecting' | 'open' | 'closed' | 'error') => void
  onMessage?: (payload: { type?: string; isFinal?: boolean; hasTranscript?: boolean }) => void
}

export class DeepgramClient {
  private socket: WebSocket | null = null
  private callbacks: DeepgramClientCallbacks

  constructor(callbacks: DeepgramClientCallbacks) {
    this.callbacks = callbacks
  }

  connect(apiKey: string, options: DeepgramClientOptions = {}) {
    const params = new URLSearchParams({
      model: options.model ?? 'nova-2',
      interim_results: String(options.interimResults ?? true),
      punctuate: String(options.punctuate ?? true),
      smart_format: String(options.smartFormat ?? true),
      endpointing: String(options.endpointing ?? 50),
    })

    if (options.container) {
      params.set('container', options.container)
    }

    if (options.encoding) {
      params.set('encoding', options.encoding)
    }

    if (options.sampleRate) {
      params.set('sample_rate', String(options.sampleRate))
    }

    if (options.channels) {
      params.set('channels', String(options.channels))
    }

    if (options.language) {
      params.set('language', options.language)
    }

    return new Promise<void>((resolve, reject) => {
      this.callbacks.onStateChange?.('connecting')
      const socket = new WebSocket(
        `wss://api.deepgram.com/v1/listen?${params.toString()}`,
        ['token', apiKey]
      )
      socket.binaryType = 'arraybuffer'

      socket.onopen = () => {
        this.socket = socket
        this.callbacks.onStateChange?.('open')
        resolve()
      }

      socket.onerror = () => {
        this.callbacks.onStateChange?.('error')
        this.callbacks.onError('Deepgram connection failed. Check your API key or network.')
        reject(new Error('deepgram-connect-error'))
      }

      socket.onclose = (event) => {
        if (!event.wasClean && event.code !== 1000) {
          this.callbacks.onError(
            `Deepgram connection closed unexpectedly (code ${event.code}${event.reason ? `: ${event.reason}` : ''}).`
          )
        }
        this.callbacks.onStateChange?.('closed')
        this.callbacks.onClose({
          code: event.code,
          reason: event.reason ?? '',
          wasClean: event.wasClean,
        })
      }

      socket.onmessage = async (event) => {
        let payload: string

        if (typeof event.data === 'string') {
          payload = event.data
        } else if (event.data instanceof Blob) {
          payload = await event.data.text()
        } else if (event.data instanceof ArrayBuffer) {
          payload = new TextDecoder().decode(event.data)
        } else {
          return
        }

        try {
          const message = JSON.parse(payload)
          if (message.type === 'Error') {
            this.callbacks.onError(message.message ?? 'Deepgram reported an error.')
            return
          }

          if (!message.channel?.alternatives?.length) {
            this.callbacks.onMessage?.({
              type: message.type,
              isFinal: Boolean(message.is_final),
              hasTranscript: false,
            })
            return
          }

          const transcript = message.channel.alternatives[0]?.transcript ?? ''
          const isFinal = Boolean(message.is_final)

          if (!transcript) {
            this.callbacks.onMessage?.({
              type: message.type,
              isFinal,
              hasTranscript: false,
            })
            return
          }

          this.callbacks.onMessage?.({
            type: message.type,
            isFinal,
            hasTranscript: true,
          })
          this.callbacks.onTranscript({
            transcript,
            isFinal,
            confidence: message.channel.alternatives[0]?.confidence,
          })
        } catch (error) {
          this.callbacks.onError('Unable to parse Deepgram response.')
        }
      }
    })
  }

  async sendAudio(chunk: Blob | ArrayBuffer) {
    if (!this.socket || this.socket.readyState !== WebSocket.OPEN) {
      return
    }

    if (chunk instanceof ArrayBuffer) {
      this.socket.send(chunk)
      return
    }

    const buffer = await chunk.arrayBuffer()
    this.socket.send(buffer)
  }

  close() {
    if (this.socket && this.socket.readyState === WebSocket.OPEN) {
      this.socket.close()
    }
    this.socket = null
  }
}
