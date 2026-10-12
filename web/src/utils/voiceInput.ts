import { useCallback, useEffect, useRef, useState } from 'react';

// Voice typing for the Assistant (every role). It only turns speech into typed words, using the browser's own
// speech recognition (Chrome and Edge); the words land in the text box, where the person can read and fix them
// before sending. No sound is sent to the KSF server. The Assistant itself stays rule-based, NOT AI.

/* eslint-disable @typescript-eslint/no-explicit-any */
const Recognition: any = typeof window !== 'undefined' ? (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition : undefined;

const friendly = (code?: string): string => {
  switch (code) {
    case 'not-allowed':
    case 'service-not-allowed':
      return 'Allow the microphone for this website (the lock icon next to the address) to use voice typing.';
    case 'no-speech':
      return 'I did not hear anything. Click the microphone and speak again.';
    case 'network':
      return 'Voice typing needs the internet. Check your connection and try again.';
    case 'audio-capture':
      return 'No microphone was found on this device.';
    default:
      return 'Voice typing stopped. Click the microphone to try again.';
  }
};

export type VoiceInput = {
  supported: boolean;
  listening: boolean;
  error: string | null;
  toggle: () => void;
};

export function useVoiceInput(onText: (text: string, isFinal: boolean) => void): VoiceInput {
  const [listening, setListening] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const rec = useRef<any>(null);
  const cb = useRef(onText);
  cb.current = onText;

  useEffect(() => () => { try { rec.current?.abort(); } catch { /* already stopped */ } }, []);

  const toggle = useCallback(() => {
    if (!Recognition) return;
    if (listening) {
      try { rec.current?.stop(); } catch { setListening(false); }
      return;
    }
    setError(null);
    const r = new Recognition();
    r.lang = 'en-NG';
    r.interimResults = true;
    r.continuous = false;
    r.maxAlternatives = 1;
    r.onstart = () => setListening(true);
    r.onend = () => setListening(false);
    r.onerror = (e: any) => {
      setListening(false);
      if (e?.error === 'language-not-supported') {
        try { r.lang = 'en-US'; r.start(); return; } catch { /* fall through */ }
      }
      if (e?.error !== 'aborted') setError(friendly(e?.error));
    };
    r.onresult = (e: any) => {
      let text = '';
      let final = false;
      for (let i = 0; i < e.results.length; i++) {
        text += e.results[i][0].transcript;
        if (e.results[i].isFinal) final = true;
      }
      cb.current(text.trim(), final);
    };
    rec.current = r;
    try { r.start(); } catch { setError(friendly()); }
  }, [listening]);

  return { supported: !!Recognition, listening, error, toggle };
}
