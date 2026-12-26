"use client";
/** Day or night. The food picks the colour of the page, and this picks how bright it is. */
import { useEffect, useState } from "react";

export type SkyName = "day" | "night";

export function useSky(): [SkyName, () => void] {
  const [sky, setSky] = useState<SkyName>("day");
  useEffect(() => { if (localStorage.getItem("sky") === "night") setSky("night"); }, []);
  useEffect(() => { document.documentElement.dataset.sky = sky; }, [sky]);
  return [sky, () => setSky((now) => {
    const next = now === "day" ? "night" : "day";
    localStorage.setItem("sky", next);
    return next;
  })];
}
