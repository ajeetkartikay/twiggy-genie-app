"use client";
/**
 * Speech in and out, with the browser's own engines. No audio passes through our server.
 *
 * Two ways to use it. "Dictate" turns one sentence into a message. "Chat" goes on by itself after one
 * press: it listens, waits for Genie, speaks the answer, and listens again until someone says stop.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { pickVoice, sentences } from "./voice";

export type VoiceState = "off" | "dictating" | "listening" | "thinking" | "speaking";
const QUIET_LIMIT = 4 * 60_000; // after this much silence the chat ends by itself

export function useVoice({ onHeard, onWords }: { onHeard: (text: string) => void; /** While someone is still speaking. */ onWords: (text: string) => void }) {
  const [supported, setSupported] = useState(false);
  const [state, setState] = useState<VoiceState>("off");
  const [problem, setProblem] = useState("");
  const [speaks, setSpeaks] = useState(false);
  const engine = useRef<any>(null);
  const now = useRef<VoiceState>("off"); // the same as `state`, for callbacks that fire later
  const chatting = useRef(false);
  const words = useRef("");
  const lastSound = useRef(0);
  const turn = useRef(0); // goes up whenever speech is cut off, so that an old callback does nothing
  const handlers = useRef({ onHeard, onWords });
  handlers.current = { onHeard, onWords };

  const go = useCallback((next: VoiceState) => { now.current = next; setState(next); }, []);

  const hush = useCallback(() => { turn.current += 1; window.speechSynthesis?.cancel(); }, []);

  const end = useCallback((why = "") => {
    chatting.current = false;
    go("off");
    setProblem(why);
    engine.current?.abort();
  }, [go]);

  const listen = useCallback((as: "listening" | "dictating") => {
    words.current = "";
    handlers.current.onWords("");
    go(as);
    try { engine.current?.start(); } catch { /* it is still running, and will be restarted when it ends */ }
  }, [go]);

  useEffect(() => {
    const Recognition = (window as any).SpeechRecognition ?? (window as any).webkitSpeechRecognition;
    if (!Recognition) return;
    setSupported(true);
    window.speechSynthesis?.getVoices(); // starts loading them
    const mic = new Recognition();
    mic.lang = "en-IN"; // understands Indian English, and writes Hinglish in Latin letters
    mic.interimResults = true;
    const hears = () => now.current === "listening" || now.current === "dictating";
    mic.onresult = (event: any) => {
      if (!hears()) return;
      lastSound.current = Date.now();
      words.current = [...event.results].map((r: any) => r[0].transcript).join("");
      handlers.current.onWords(words.current);
      if (event.results[event.results.length - 1].isFinal) mic.stop();
    };
    mic.onerror = ({ error }: any) => {
      if (error === "not-allowed" || error === "service-not-allowed") end("The microphone is blocked. Allow it in the browser's address bar, then try again.");
      else if (error === "audio-capture") end("No microphone was found.");
      else if (error === "network" || error === "language-not-supported") end("This browser can't turn speech into text right now. Chrome and Edge work best.");
    };
    // The engine stops after every sentence, and also when it hears nothing for a while.
    mic.onend = () => {
      if (!hears()) return;
      const said = words.current.trim();
      words.current = "";
      if (said) { go(chatting.current ? "thinking" : "off"); handlers.current.onHeard(said); return; }
      if (!chatting.current) return go("off");
      if (Date.now() - lastSound.current > QUIET_LIMIT) return end("Voice chat ended, because it was quiet for a while.");
      setTimeout(() => { if (chatting.current && now.current === "listening") listen("listening"); }, 250);
    };
    engine.current = mic;
    return () => { mic.onend = mic.onerror = mic.onresult = null; mic.abort(); window.speechSynthesis?.cancel(); };
  }, [end, go, listen]);

  /** Speaks, and in a voice chat listens again afterwards. */
  const speak = useCallback((text: string, after?: () => void) => {
    const parts = sentences(text);
    hush();
    const mine = turn.current;
    const finish = () => {
      if (mine !== turn.current) return;
      if (after) return after();
      if (chatting.current) { lastSound.current = Date.now(); listen("listening"); }
    };
    if (chatting.current) { go("speaking"); engine.current?.abort(); } // Genie must not hear itself
    const next = (index: number) => {
      if (mine !== turn.current) return;
      if (!window.speechSynthesis || index >= parts.length) { setTimeout(finish, 220); return; }
      const line = new SpeechSynthesisUtterance(parts[index]);
      const voice = pickVoice(speechSynthesis.getVoices(), text);
      line.voice = voice;
      line.lang = voice?.lang ?? "en-IN";
      line.rate = 1.04;
      let done = false;
      const move = () => { if (!done) { done = true; clearTimeout(guard); next(index + 1); } };
      const guard = setTimeout(move, 3500 + parts[index].length * 130); // some browsers never say that they finished
      line.onend = line.onerror = move;
      speechSynthesis.speak(line);
    };
    next(0);
  }, [go, hush, listen]);

  const startChat = useCallback((greeting: string) => {
    setProblem("");
    setSpeaks(true);
    chatting.current = true;
    speak(greeting);
  }, [speak]);

  const dictate = useCallback(() => {
    if (now.current === "dictating") return engine.current?.stop();
    hush();
    setProblem("");
    setSpeaks(true); // someone who talks to Genie wants an answer out loud
    listen("dictating");
  }, [hush, listen]);

  /** Cuts Genie short and listens at once. */
  const interrupt = useCallback(() => { hush(); if (chatting.current) listen("listening"); }, [hush, listen]);
  const stopChat = useCallback((goodbye?: string) => { if (goodbye) speak(goodbye, () => end()); else { hush(); end(); } }, [end, hush, speak]);
  const setSpeaking = useCallback((on: boolean) => { if (!on) hush(); setSpeaks(on); }, [hush]);

  const chat = state !== "off" && state !== "dictating";
  return useMemo(() => ({ supported, state, chat, problem, speaks, speak, startChat, stopChat, dictate, interrupt, setSpeaking, clearProblem: () => setProblem("") }),
    [supported, state, chat, problem, speaks, speak, startChat, stopChat, dictate, interrupt, setSpeaking]);
}
