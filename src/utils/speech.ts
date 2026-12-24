export interface SpeechRecognitionAlternativeLike {
  transcript: string;
  confidence?: number;
}

export interface SpeechRecognitionResultLike {
  isFinal: boolean;
  length: number;
  [index: number]: SpeechRecognitionAlternativeLike;
}

export interface SpeechRecognitionResultListLike {
  length: number;
  [index: number]: SpeechRecognitionResultLike;
}

export interface SpeechRecognitionEventLike {
  resultIndex: number;
  results: SpeechRecognitionResultListLike;
}

export interface SpeechRecognitionErrorEventLike {
  error: string;
  message?: string;
}

export interface SpeechRecognitionInstanceLike {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  onstart: (() => void) | null;
  onend: (() => void) | null;
  onerror: ((event: SpeechRecognitionErrorEventLike) => void) | null;
  onresult: ((event: SpeechRecognitionEventLike) => void) | null;
  start: () => void;
  stop: () => void;
  abort?: () => void;
}

export type SpeechRecognitionConstructorLike = new () => SpeechRecognitionInstanceLike;

interface WindowWithSpeechRecognition {
  SpeechRecognition?: SpeechRecognitionConstructorLike;
  webkitSpeechRecognition?: SpeechRecognitionConstructorLike;
}

export function getSpeechRecognitionConstructor(): SpeechRecognitionConstructorLike | null {
  if (typeof window === 'undefined') return null;
  const win = window as unknown as WindowWithSpeechRecognition;
  return win.SpeechRecognition || win.webkitSpeechRecognition || null;
}

export function appendDictatedTranscript(baseText: string, dictatedText: string): string {
  const cleanDictated = dictatedText.replace(/\s+/g, ' ').trim();
  if (!cleanDictated) return baseText;

  const trimmedBase = baseText.trimEnd();
  if (!trimmedBase) return cleanDictated;

  const endsWithNewline = /\n$/.test(baseText);
  return endsWithNewline ? `${baseText}${cleanDictated}` : `${trimmedBase} ${cleanDictated}`;
}

export function extractSpeechTranscriptSegments(event: SpeechRecognitionEventLike): {
  finalSegment: string;
  interimSegment: string;
} {
  let finalSegment = '';
  let interimSegment = '';
  for (let i = 0; i < event.results.length; i += 1) {
    const result = event.results[i];
    const transcript = result?.[0]?.transcript || '';
    if (!transcript) continue;
    if (result.isFinal) {
      finalSegment += `${transcript} `;
    } else {
      interimSegment += `${transcript} `;
    }
  }
  return {
    finalSegment: finalSegment.replace(/\s+/g, ' ').trim(),
    interimSegment: interimSegment.replace(/\s+/g, ' ').trim(),
  };
}

export function formatSpeechErrorMessage(errorCode: string): string {
  switch (errorCode) {
    case 'not-allowed':
    case 'service-not-allowed':
      return 'Microphone access was denied. Please allow microphone permission in your browser settings and try again.';
    case 'no-speech':
      return 'No speech was detected. Try speaking closer to your microphone.';
    case 'audio-capture':
      return 'No microphone was found. Connect or enable a microphone and try again.';
    case 'network':
      return 'Speech recognition requires an active internet connection in this browser.';
    case 'aborted':
      return '';
    default:
      return 'Voice dictation encountered an error. Please try again or type your question.';
  }
}
