import { useCallback, useRef, useState } from 'react'
import { ExpoSpeechRecognitionModule, useSpeechRecognitionEvent } from 'expo-speech-recognition'

// Voice typing for the Assistant (every role). It only turns speech into typed words, using the phone's own
// speech recognition (Nigerian English first); the words land in the text box, where the person can read and fix
// them before sending. Nothing is sent to the KSF server as sound. The Assistant itself stays rule-based, NOT AI.

const FIRST_LANG = 'en-NG'
const FALLBACK_LANG = 'en-US'

export type VoiceInput = {
  supported: boolean
  listening: boolean
  error: string | null
  toggle: () => void
}

const friendly = (code?: string): string => {
  switch (code) {
    case 'not-allowed':
      return 'Allow the microphone for KSF in your phone settings to use voice typing.'
    case 'no-speech':
      return 'I did not hear anything. Tap the microphone and speak again.'
    case 'network':
      return 'Voice typing needs the internet. Check your connection, or use the microphone on your keyboard.'
    case 'service-not-allowed':
    case 'language-not-supported':
      return 'Voice typing is not available on this phone. Use the microphone on your keyboard instead.'
    default:
      return 'Voice typing stopped. Tap the microphone to try again.'
  }
}

export function useVoiceInput(onText: (text: string, isFinal: boolean) => void): VoiceInput {
  const [listening, setListening] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const triedFallback = useRef(false)
  const lang = useRef(FIRST_LANG)

  let supported = false
  try {
    supported = !!ExpoSpeechRecognitionModule?.isRecognitionAvailable?.()
  } catch {
    supported = false
  }

  useSpeechRecognitionEvent('start', () => setListening(true))
  useSpeechRecognitionEvent('end', () => setListening(false))
  useSpeechRecognitionEvent('result', (e) => {
    const t = e.results?.[0]?.transcript
    if (t) onText(t, !!e.isFinal)
  })
  useSpeechRecognitionEvent('error', (e) => {
    setListening(false)
    if (e.error === 'language-not-supported' && !triedFallback.current) {
      triedFallback.current = true
      lang.current = FALLBACK_LANG
      try {
        ExpoSpeechRecognitionModule.start({ lang: lang.current, interimResults: true, continuous: false })
        return
      } catch {
        // fall through to the message
      }
    }
    if (e.error !== 'aborted') setError(friendly(e.error))
  })

  const toggle = useCallback(async () => {
    if (listening) {
      try {
        ExpoSpeechRecognitionModule.stop()
      } catch {
        setListening(false)
      }
      return
    }
    setError(null)
    try {
      const perm = await ExpoSpeechRecognitionModule.requestPermissionsAsync()
      if (!perm.granted) {
        setError(friendly('not-allowed'))
        return
      }
      ExpoSpeechRecognitionModule.start({ lang: lang.current, interimResults: true, continuous: false, maxAlternatives: 1 })
    } catch {
      setError(friendly('service-not-allowed'))
    }
  }, [listening])

  return { supported, listening, error, toggle }
}
