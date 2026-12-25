"use client";

import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";

// Speech-to-text with the browser's built-in Web Speech API: no key, no cost,
// no server involvement. Chrome and Edge send the audio to their vendor's
// speech service; Safari may transcribe on-device. Firefox has no support, so
// the mic button is hidden there.

/** Appends a transcribed phrase to existing answer text with sensible spacing and capitals. */
export function joinSpeech(existing: string, addition: string): string {
  const add = addition.trim().replace(/\s+/g, " ");
  if (!add) return existing;
  const base = existing.replace(/[ \t]+$/, "");
  const afterNewline = /\n$/.test(base);
  const startsSentence = base.trim() === "" || afterNewline || /[.!?]$/.test(base);
  const phrase = startsSentence ? add.charAt(0).toUpperCase() + add.slice(1) : add;
  if (base.trim() === "") return phrase;
  return `${base}${afterNewline ? "" : " "}${phrase}`;
}

/** Plain-language message for a recognition error, or null to ignore it. */
export function speechErrorMessage(code: string): string | null {
  switch (code) {
    case "no-speech":
    case "aborted":
      return null;
    case "not-allowed":
    case "service-not-allowed":
      return "Microphone access is blocked. Allow it from the icon in the address bar, then try again.";
    case "audio-capture":
      return "No microphone was found.";
    case "network":
      return "Speech recognition needs an internet connection in this browser.";
    case "language-not-supported":
      return "Speech recognition doesn't support your browser's language.";
    default:
      return "Speech recognition stopped unexpectedly. Try again, or type your answer.";
  }
}

// Minimal types: not every TypeScript DOM lib includes the Web Speech API.
type ResultList = ArrayLike<{ isFinal: boolean; 0: { transcript: string } }>;
type RecognitionEvent = { resultIndex: number; results: ResultList };
type Recognition = {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onresult: ((e: RecognitionEvent) => void) | null;
  onerror: ((e: { error: string }) => void) | null;
  onend: (() => void) | null;
  start(): void;
  stop(): void;
  abort(): void;
};
type RecognitionCtor = new () => Recognition;

function getCtor(): RecognitionCtor | null {
  if (typeof window === "undefined") return null;
  const w = window as unknown as { SpeechRecognition?: RecognitionCtor; webkitSpeechRecognition?: RecognitionCtor };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

const noop = () => () => {};

/**
 * Continuous dictation. Final phrases go to onFinal as they're recognised; the
 * in-progress phrase is exposed as `interim`. Recognition restarts itself if
 * the browser ends it (e.g. after a pause) until stop() or cancel() is called.
 */
export function useSpeechInput(onFinal: (text: string) => void) {
  const supported = useSyncExternalStore(noop, () => getCtor() !== null, () => false);
  const [listening, setListening] = useState(false);
  const [interim, setInterim] = useState("");
  const [error, setError] = useState<string | null>(null);
  const rec = useRef<Recognition | null>(null);
  const wanted = useRef(false);
  const onFinalRef = useRef(onFinal);
  useEffect(() => {
    onFinalRef.current = onFinal;
  }, [onFinal]);

  const teardown = useCallback((mode: "stop" | "abort") => {
    wanted.current = false;
    const r = rec.current;
    rec.current = null;
    setListening(false);
    setInterim("");
    if (!r) return;
    if (mode === "abort") {
      // Drop anything still pending so it can't land in the next answer.
      r.onresult = null;
      r.onend = null;
      r.onerror = null;
      r.abort();
    } else {
      r.stop();
    }
  }, []);

  const start = useCallback(() => {
    const Ctor = getCtor();
    if (!Ctor || rec.current) return;
    setError(null);
    wanted.current = true;
    const r = new Ctor();
    r.lang = navigator.language || "en-US";
    r.continuous = true;
    r.interimResults = true;
    r.onresult = (e) => {
      let pending = "";
      for (let i = e.resultIndex; i < e.results.length; i++) {
        const res = e.results[i];
        if (res.isFinal) onFinalRef.current(res[0].transcript);
        else pending += res[0].transcript;
      }
      setInterim(pending);
    };
    r.onerror = (e) => {
      const msg = speechErrorMessage(e.error);
      if (msg) {
        setError(msg);
        wanted.current = false;
      }
    };
    r.onend = () => {
      setInterim("");
      if (wanted.current && rec.current === r) {
        try {
          r.start();
          return;
        } catch {
          // fall through to stopped state
        }
      }
      if (rec.current === r) rec.current = null;
      wanted.current = false;
      setListening(false);
    };
    rec.current = r;
    try {
      r.start();
      setListening(true);
    } catch {
      rec.current = null;
      wanted.current = false;
      setError(speechErrorMessage("unknown"));
    }
  }, []);

  /** Stop listening; the phrase in progress is still delivered to onFinal. */
  const stop = useCallback(() => teardown("stop"), [teardown]);
  /** Stop listening and discard anything not yet delivered. */
  const cancel = useCallback(() => teardown("abort"), [teardown]);

  useEffect(() => () => teardown("abort"), [teardown]);

  return { supported, listening, interim, error, start, stop, cancel };
}
