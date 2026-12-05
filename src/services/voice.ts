import { Platform } from 'react-native';

interface WebSpeechRecognitionEvent {
  results: {
    [index: number]: {
      isFinal: boolean;
      [altIndex: number]: { transcript: string };
    };
    length: number;
  };
}

interface WebSpeechRecognition {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  onresult: ((ev: WebSpeechRecognitionEvent) => void) | null;
  onerror: ((ev: { error?: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

function getSpeechConstructor(): (new () => WebSpeechRecognition) | null {
  if (Platform.OS !== 'web' || typeof window === 'undefined') return null;
  const win = window as unknown as {
    SpeechRecognition?: new () => WebSpeechRecognition;
    webkitSpeechRecognition?: new () => WebSpeechRecognition;
  };
  return win.SpeechRecognition ?? win.webkitSpeechRecognition ?? null;
}

export function isLiveSpeechDictationAvailable(): boolean {
  return Boolean(getSpeechConstructor());
}

/**
 * Starts live speech-to-text dictation in supported Web browsers and invokes `onUnsupported`
 * on sandboxes without native speech recognition (so callers can guide users to Voice Notes or keyboard mic).
 */
export function startVoiceDictation(callbacks: {
  onTranscript: (text: string, isFinal: boolean) => void;
  onError?: (message: string) => void;
  onEnd?: () => void;
}): (() => void) | null {
  const SpeechRec = getSpeechConstructor();
  if (!SpeechRec) {
    callbacks.onError?.(
      Platform.OS === 'web'
        ? 'Live speech dictation is not supported in this browser. Try Chrome/Edge or use Voice Note recording.'
        : 'Use your Android/iOS keyboard microphone to dictate text, or tap 🎤 Voice Note to record an audio clip.'
    );
    return null;
  }

  const recognition = new SpeechRec();
  recognition.lang = 'en-US';
  recognition.interimResults = true;
  recognition.continuous = false;

  recognition.onresult = (event) => {
    let combined = '';
    let isFinal = false;
    for (let i = 0; i < event.results.length; i += 1) {
      combined += event.results[i][0]?.transcript ?? '';
      if (event.results[i].isFinal) isFinal = true;
    }
    const clean = combined.trim();
    if (clean) {
      callbacks.onTranscript(clean, isFinal);
    }
  };

  recognition.onerror = (ev) => {
    const msg =
      ev.error === 'not-allowed'
        ? 'Microphone access was denied. Enable mic permissions in your browser.'
        : ev.error === 'no-speech'
        ? 'No speech detected. Please try speaking again.'
        : `Voice dictation error (${ev.error || 'unknown'}).`;
    callbacks.onError?.(msg);
  };

  recognition.onend = () => {
    callbacks.onEnd?.();
  };

  try {
    recognition.start();
    return () => {
      try {
        recognition.stop();
      } catch {
        // Ignore already-stopped recognition
      }
    };
  } catch (err) {
    callbacks.onError?.(
      err instanceof Error ? err.message : 'Unable to start speech recognition.'
    );
    return null;
  }
}
