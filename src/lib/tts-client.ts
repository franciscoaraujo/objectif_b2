"use client";

let currentAudio: HTMLAudioElement | null = null;
let playbackToken = 0;

/** Divide textos longos em trechos de até 180 caracteres sem cortar palavras. */
function splitChunks(text: string, maxLen = 180): string[] {
  const clean = text.replace(/\s+/g, " ").trim();
  if (!clean) return [];
  if (clean.length <= maxLen) return [clean];

  const chunks: string[] = [];
  let rest = clean;
  while (rest.length > maxLen) {
    let cut = rest.lastIndexOf(". ", maxLen);
    if (cut < 40) cut = rest.lastIndexOf(", ", maxLen);
    if (cut < 40) cut = rest.lastIndexOf(" ", maxLen);
    if (cut < 1) cut = maxLen;
    chunks.push(rest.slice(0, cut + 1).trim());
    rest = rest.slice(cut + 1).trim();
  }
  if (rest) chunks.push(rest);
  return chunks;
}

export function stopFrenchAudio() {
  playbackToken += 1;
  if (currentAudio) {
    currentAudio.pause();
    currentAudio.src = "";
    currentAudio = null;
  }
  if (typeof window !== "undefined" && "speechSynthesis" in window) {
    window.speechSynthesis.cancel();
  }
}

function fallbackSpeechSynthesis(text: string, rate: number, onEnd?: () => void) {
  if (typeof window === "undefined" || !("speechSynthesis" in window)) {
    onEnd?.();
    return;
  }
  window.speechSynthesis.cancel();
  setTimeout(() => {
    const utter = new SpeechSynthesisUtterance(text);
    const voices = window.speechSynthesis.getVoices();
    const frVoice = voices.find((v) => v.lang.startsWith("fr"));
    if (frVoice) utter.voice = frVoice;
    utter.lang = frVoice?.lang ?? "fr-FR";
    utter.rate = rate;
    utter.onend = () => onEnd?.();
    utter.onerror = () => onEnd?.();
    window.speechSynthesis.speak(utter);
  }, 40);
}

/**
 * Reproduz texto em francês via áudio MP3 (/api/tts) com fallback para Web Speech API.
 */
export function speakFrench(
  text: string,
  options?: { rate?: number; onEnd?: () => void },
) {
  stopFrenchAudio();
  const token = playbackToken;
  const rate = options?.rate ?? 0.9;
  const chunks = splitChunks(text);
  if (chunks.length === 0) {
    options?.onEnd?.();
    return;
  }

  const playIndex = (idx: number) => {
    if (token !== playbackToken) return;
    if (idx >= chunks.length) {
      options?.onEnd?.();
      return;
    }

    const audio = new Audio(`/api/tts?q=${encodeURIComponent(chunks[idx])}`);
    audio.playbackRate = rate;
    currentAudio = audio;

    audio.onended = () => {
      if (token === playbackToken) playIndex(idx + 1);
    };
    audio.onerror = () => {
      if (token !== playbackToken) return;
      fallbackSpeechSynthesis(chunks.slice(idx).join(" "), rate, options?.onEnd);
    };
    void audio.play().catch(() => {
      if (token !== playbackToken) return;
      fallbackSpeechSynthesis(chunks.slice(idx).join(" "), rate, options?.onEnd);
    });
  };

  playIndex(0);
}
