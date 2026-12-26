"use client";
/**
 * Puts the 3D stage on the page. The canvas sits behind the words and never takes a click.
 * The slot is an ordinary element: wherever the layout puts it, the plate glides there.
 */
import { useReducedMotion } from "motion/react";
import { useEffect, useRef, useState } from "react";
import type { FoodStage, Scene } from "./FoodStage";
import { fileFor } from "./looks";

export function Stage3D({ scene, upNext, label }: { scene: Scene; /** Loaded early, so that the next dish can fall at once. */ upNext?: string; label: string }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const slot = useRef<HTMLButtonElement>(null);
  const stage = useRef<FoodStage | null>(null);
  const [state, setState] = useState<"loading" | "ready" | "flat">("loading");
  const still = Boolean(useReducedMotion());
  const latest = useRef(scene);
  latest.current = scene;

  useEffect(() => {
    let closed = false;
    void import("./FoodStage").then(({ FoodStage }) => {
      if (closed || !canvas.current) return;
      try {
        stage.current = new FoodStage(canvas.current, () => slot.current?.getBoundingClientRect() ?? null, still);
      } catch {
        return setState("flat"); // no WebGL on this device
      }
      setState("ready");
    }, () => setState("flat"));
    return () => { closed = true; stage.current?.dispose(); stage.current = null; };
  }, [still]);

  const wanted = JSON.stringify(scene);
  useEffect(() => { if (state === "ready") void stage.current?.show(latest.current).catch(() => undefined); }, [state, wanted, still]);
  useEffect(() => { if (state === "ready" && upNext) stage.current?.prepare(upNext); }, [state, upNext]);

  const drag = useRef<{ x: number; moved: number } | null>(null);
  return (
    <>
      <canvas key={String(still)} ref={canvas} className="stage-canvas" aria-hidden />
      <button
        ref={slot} type="button" className="slot" aria-label={label} tabIndex={-1}
        onPointerDown={(e) => { drag.current = { x: e.clientX, moved: 0 }; e.currentTarget.setPointerCapture(e.pointerId); }}
        onPointerMove={(e) => {
          if (!drag.current) return;
          const by = e.clientX - drag.current.x;
          drag.current = { x: e.clientX, moved: drag.current.moved + Math.abs(by) };
          stage.current?.spin(by);
        }}
        onPointerUp={() => { if (drag.current && drag.current.moved < 6) stage.current?.toss(); drag.current = null; }}
        onPointerCancel={() => { drag.current = null; }}
      >
        {state === "flat" && scene.dishes[0] && <img src={`/food3d/${fileFor(scene.dishes[0].name)}.webp`} alt="" draggable={false} />}
      </button>
    </>
  );
}
