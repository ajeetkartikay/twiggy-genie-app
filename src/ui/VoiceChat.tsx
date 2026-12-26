"use client";
/** Choosing how to talk, and the bar that stands in for the message box during a voice chat. */
import { motion } from "motion/react";
import { useEffect, useRef } from "react";
import { Keyboard, Mic } from "./icons";
import type { VoiceState } from "./useVoice";

export function TalkChoice({ onChat, onDictate, onClose }: { onChat: () => void; onDictate: () => void; onClose: () => void }) {
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    box.current?.querySelector("button")?.focus();
    const away = (event: PointerEvent) => { if (!box.current?.contains(event.target as Node)) onClose(); };
    const key = (event: KeyboardEvent) => { if (event.key === "Escape") onClose(); };
    const timer = setTimeout(() => document.addEventListener("pointerdown", away));
    document.addEventListener("keydown", key);
    return () => { clearTimeout(timer); document.removeEventListener("pointerdown", away); document.removeEventListener("keydown", key); };
  }, [onClose]);
  return (
    <motion.div ref={box} className="talk-choice" role="dialog" aria-label="How do you want to talk?" initial={{ opacity: 0, y: 24, scale: 0.94 }} animate={{ opacity: 1, y: 0, scale: 1 }} transition={{ type: "spring", stiffness: 340, damping: 26 }}>
      <button type="button" onClick={onChat}><Mic /><span><strong>Voice chat</strong>Hands-free. Genie listens, answers out loud, and listens again.</span></button>
      <button type="button" onClick={onDictate}><Keyboard /><span><strong>Type and talk</strong>Say one message at a time, or type it.</span></button>
    </motion.div>
  );
}

const WORDS: Record<VoiceState, string> = { off: "", dictating: "", listening: "Listening", thinking: "One moment", speaking: "Genie is speaking" };

export function VoiceBar({ state, words, hint, onInterrupt, onEnd }: { state: VoiceState; words: string; hint: string; onInterrupt: () => void; onEnd: () => void }) {
  return (
    <motion.div className="ask voice-bar" data-state={state} role="group" aria-label="Voice chat" initial={{ y: 30, opacity: 0 }} animate={{ y: 0, opacity: 1 }}>
      <span className="voice-orb" aria-hidden><i /><i /><i /><i /><i /></span>
      <p><strong role="status">{WORDS[state]}</strong><span>{words || hint}</span></p>
      {state === "speaking" && <button type="button" className="button quiet small" onClick={onInterrupt}>Skip</button>}
      <button type="button" className="button small" onClick={onEnd}>End</button>
    </motion.div>
  );
}
