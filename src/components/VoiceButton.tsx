"use client";

// Talk to your spotter: at the gym your hands are busy. The browser's own speech recognition (Web Speech
// API) writes what you say into the input as you speak and sends it on the final result, as if typed.
// No service and no dependency; the button is hidden where the browser has no recognition (Firefox).

import { useEffect, useRef, useState } from "react";
import { MicIcon } from "./icons";

type Alternative = { transcript: string };
type Result = ArrayLike<Alternative> & { isFinal: boolean };
interface Recognition {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  start(): void;
  stop(): void;
  abort(): void;
  onresult: ((e: { results: ArrayLike<Result> }) => void) | null;
  onerror: ((e: { error: string }) => void) | null;
  onend: (() => void) | null;
}
type RecognitionCtor = new () => Recognition;

const recognition = (): RecognitionCtor | undefined => {
  if (typeof window === "undefined") return undefined;
  const w = window as unknown as { SpeechRecognition?: RecognitionCtor; webkitSpeechRecognition?: RecognitionCtor };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition;
};

const ERRORS: Record<string, string> = {
  "not-allowed": "Microphone blocked. Allow it for this site, or type instead.",
  "service-not-allowed": "Microphone blocked. Allow it for this site, or type instead.",
  "no-speech": "Didn’t hear anything. Tap the mic and try again.",
  "audio-capture": "No microphone found. Type instead.",
  network: "Voice needs a connection. Type instead.",
};

/** Tap to talk, tap again to stop. onText gets the words while you speak, onFinal the finished sentence. */
export function VoiceButton({ onText, onFinal, disabled }: { onText: (text: string) => void; onFinal: (text: string) => void; disabled?: boolean }) {
  const [supported, setSupported] = useState(false);
  const [listening, setListening] = useState(false);
  const [message, setMessage] = useState("");
  const rec = useRef<Recognition | null>(null);

  useEffect(() => {
    setSupported(!!recognition());
    return () => rec.current?.abort();
  }, []);
  useEffect(() => {
    if (!message) return;
    const t = setTimeout(() => setMessage(""), 5000);
    return () => clearTimeout(t);
  }, [message]);
  if (!supported) return null;

  const toggle = () => {
    if (rec.current) return rec.current.stop();
    const Ctor = recognition();
    if (!Ctor) return;
    const r = new Ctor();
    r.lang = document.documentElement.lang || "en-US";
    r.interimResults = true;
    r.continuous = false;
    let sent = false;
    r.onresult = (e) => {
      const results = Array.from(e.results);
      const text = results.map((x) => x[0]?.transcript ?? "").join("").trim();
      if (!results.at(-1)?.isFinal) onText(text);
      else if (text && !sent) {
        sent = true;
        onFinal(text);
      }
    };
    r.onerror = (e) => setMessage(e.error === "aborted" ? "" : (ERRORS[e.error] ?? "Voice didn’t work this time. Type instead."));
    r.onend = () => {
      rec.current = null;
      setListening(false);
    };
    rec.current = r;
    setMessage("");
    setListening(true);
    try {
      r.start();
    } catch {
      rec.current = null;
      setListening(false);
      setMessage("Voice didn’t start. Type instead.");
    }
  };

  return (
    <span className="voice">
      <button
        type="button"
        className={`voice__btn ${listening ? "is-listening" : ""}`}
        onClick={toggle}
        disabled={disabled}
        aria-pressed={listening}
        aria-label={listening ? "Stop listening" : "Say it instead of typing"}
        title={listening ? "Stop listening" : "Say it instead of typing"}
      >
        <MicIcon size={20} />
      </button>
      {listening ? (
        <span className="voice__msg" role="status">
          Listening…
        </span>
      ) : message ? (
        <span className="voice__msg is-error" role="alert">
          {message}
        </span>
      ) : null}
    </span>
  );
}
