"use client";
/** Everything behind the food: the colour of the page, the giant word, and the road of a delivery. */
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import type { PaletteName } from "./looks";

/** Which colours sweep past before the new one settles. */
const BANDS: Record<PaletteName, [PaletteName, PaletteName]> = {
  saffron: ["chilli", "cream"], leaf: ["saffron", "cream"], chilli: ["cream", "saffron"], teal: ["rose", "saffron"], rose: ["teal", "cream"], cream: ["leaf", "chilli"],
};

/** The page changes colour in curved bands that rise from below, one behind the other. */
export function Backdrop({ palette, road }: { palette: PaletteName; road: boolean }) {
  const [layers, setLayers] = useState([{ id: 0, palette }]);
  const top = layers[layers.length - 1];
  if (top.palette !== palette) setLayers([...layers.slice(-1), { id: top.id + 1, palette }]);
  return (
    <div className="backdrop" aria-hidden>
      {layers.map((layer, index) => (
        <div key={layer.id} className={index > 0 ? "wipe" : ""}>
          {index > 0 && BANDS[layer.palette].map((band) => <i key={band} data-palette={band} />)}
          <i data-palette={layer.palette} />
        </div>
      ))}
      {road && <Road />}
    </div>
  );
}

/** The way from the kitchen to the door. It slides past while the box drives. */
function Road() {
  return (
    <motion.svg className="way" viewBox="0 0 1600 420" preserveAspectRatio="xMidYMax slice" initial={{ y: "100%" }} animate={{ y: 0 }} transition={{ type: "spring", stiffness: 60, damping: 16 }}>
      <g className="hills far"><path d="M0 170 Q200 60 400 170 T800 170 T1200 170 T1600 170 T2000 170 T2400 170 V420 H0Z" /></g>
      <g className="hills near"><path d="M0 250 Q200 170 400 250 T800 250 T1200 250 T1600 250 T2000 250 T2400 250 V420 H0Z" /></g>
      <path className="dashes" d="M-60 330 C 260 250, 420 400, 800 330 S 1360 260, 1680 340" />
    </motion.svg>
  );
}

/** One word, as wide as its frame, with letters that drop in one by one. */
export function BigWord({ word }: { word: string }) {
  const frame = useRef<HTMLDivElement>(null);
  const ruler = useRef<HTMLSpanElement>(null);
  const [fit, setFit] = useState({ size: 0, stretch: 1 });
  const still = useReducedMotion();

  useLayoutEffect(() => {
    const measure = () => {
      if (!frame.current || !ruler.current) return;
      const { clientWidth: width, clientHeight: height } = frame.current;
      const size = Math.min((width / ruler.current.offsetWidth) * 100, height * 1.38);
      setFit({ size, stretch: Math.min(1.7, height / (size * 0.72)) }); // capitals are 0.72 of the font size tall
    };
    measure();
    const watcher = new ResizeObserver(measure);
    watcher.observe(frame.current!);
    void document.fonts.ready.then(measure);
    return () => watcher.disconnect();
  }, [word]);

  return (
    <div ref={frame} className="big-word" aria-hidden>
      <span ref={ruler} className="ruler">{word}</span>
      <AnimatePresence>
        <div key={word} className="letters" style={{ fontSize: fit.size, "--stretch": fit.stretch } as React.CSSProperties}>
          {[...word].map((letter, index) => (
            <motion.span
              key={index} initial={still ? { opacity: 0 } : { y: "-190%", rotate: index % 2 ? 9 : -9 }} animate={{ y: 0, rotate: 0, opacity: 1 }}
              exit={still ? { opacity: 0 } : { y: "-190%", transition: { duration: 0.38, delay: index * 0.022, ease: [0.6, 0, 0.9, 0.4] } }}
              transition={{ type: "spring", stiffness: 210, damping: 17, delay: 0.16 + index * 0.05 }}
            >{letter === " " ? "\u00a0" : letter}</motion.span>
          ))}
        </div>
      </AnimatePresence>
    </div>
  );
}

/** A tilted label, stuck next to the food. */
export function Sticker({ id, className, onClick, children }: { id: string; className: string; onClick?: () => void; children: React.ReactNode }) {
  const Tag = onClick ? motion.button : motion.span;
  return (
    <AnimatePresence mode="popLayout">
      <Tag key={id} className={`sticker ${className}`} onClick={onClick} initial={{ scale: 0, rotate: 24 }} animate={{ scale: 1, rotate: 0 }} exit={{ scale: 0, rotate: -18, transition: { duration: 0.18 } }} transition={{ type: "spring", stiffness: 320, damping: 15, delay: 0.55 }}>
        <span>{children}</span>
      </Tag>
    </AnimatePresence>
  );
}

/** Counts up every so often, for things that take turns. */
export function useTurns(every: number, running: boolean): number {
  const [turn, setTurn] = useState(0);
  useEffect(() => {
    if (!running) return;
    const timer = setInterval(() => setTurn((n) => n + 1), every);
    return () => clearInterval(timer);
  }, [every, running]);
  return turn;
}
