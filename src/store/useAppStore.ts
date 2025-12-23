import { create } from 'zustand'
import { persist } from 'zustand/middleware'

type AppState = {
  apiKey: string
  isRecording: boolean
  isConnecting: boolean
  transcript: string
  interim: string
  error: string | null
  setApiKey: (value: string) => void
  setRecording: (value: boolean) => void
  setConnecting: (value: boolean) => void
  setError: (value: string | null) => void
  appendFinal: (value: string) => void
  setInterim: (value: string) => void
  clearTranscript: () => void
}

export const useAppStore = create<AppState>()(
  persist(
    (set) => ({
      apiKey: '',
      isRecording: false,
      isConnecting: false,
      transcript: '',
      interim: '',
      error: null,
      setApiKey: (value) => set({ apiKey: value }),
      setRecording: (value) => set({ isRecording: value }),
      setConnecting: (value) => set({ isConnecting: value }),
      setError: (value) => set({ error: value }),
      appendFinal: (value) =>
        set((state) => ({
          transcript: state.transcript
            ? `${state.transcript} ${value}`.trim()
            : value.trim(),
          interim: '',
        })),
      setInterim: (value) => set({ interim: value }),
      clearTranscript: () => set({ transcript: '', interim: '' }),
    }),
    {
      name: 'whispr-flow-storage',
      partialize: (state) => ({ apiKey: state.apiKey }),
    }
  )
)
