"use client";
/** Speech in and out, with the browser's own engines. No audio passes through our server. */
import { useCallback, useEffect, useRef, useState } from "react";

const HINGLISH = /\b(hai|kar|doon|aapka|lagbhag|nahi|chahiye|theek|yeh)\b/i;

export function useVoice(onHeard: (text: string, final: boolean) => void) {
  const [supported, setSupported] = useState(false);
  const [listening, setListening] = useState(false);
  const [speaks, setSpeaks] = useState(false);
  const recognition = useRef<any>(null);
  const heard = useRef(onHeard);
  heard.current = onHeard;

  useEffect(() => {
    const Recognition = (window as any).SpeechRecognition ?? (window as any).webkitSpeechRecognition;
    if (!Recognition) return;
    setSupported(true);
    const engine = new Recognition();
    engine.lang = "en-IN"; // understands Indian English, and writes Hinglish in Latin letters
    engine.interimResults = true;
    engine.onresult = (event: any) => {
      const results = [...event.results];
      heard.current(results.map((r: any) => r[0].transcript).join(""), results[results.length - 1].isFinal);
    };
    engine.onend = () => setListening(false);
    engine.onerror = () => setListening(false);
    recognition.current = engine;
    return () => { engine.onend = null; engine.abort(); window.speechSynthesis?.cancel(); };
  }, []);

  const toggle = useCallback(() => {
    if (listening) return recognition.current?.stop();
    window.speechSynthesis?.cancel(); // don't let Genie hear itself
    try {
      recognition.current?.start();
      setListening(true);
      setSpeaks(true); // someone who talks to Genie wants an answer out loud
    } catch { /* already started */ }
  }, [listening]);

  const speak = useCallback((text: string) => {
    if (!window.speechSynthesis || !text) return;
    const utterance = new SpeechSynthesisUtterance(text.replace(/₹(\d[\d,]*)/g, "$1 rupees").replace(/×/g, ""));
    utterance.lang = HINGLISH.test(text) ? "hi-IN" : "en-IN";
    const voices = speechSynthesis.getVoices();
    utterance.voice = voices.find((v) => v.lang === utterance.lang) ?? voices.find((v) => v.lang === "en-IN") ?? null;
    window.speechSynthesis.cancel();
    window.speechSynthesis.speak(utterance);
  }, []);

  const setSpeaking = useCallback((on: boolean) => {
    if (!on) window.speechSynthesis?.cancel();
    setSpeaks(on);
  }, []);

  return { supported, listening, toggle, speaks, setSpeaking, speak };
}
