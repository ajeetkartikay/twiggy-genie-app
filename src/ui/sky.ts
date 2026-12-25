"use client";
/** The page takes its colour from the time of day in India. */
import { useEffect, useState } from "react";

export const SKIES = ["morning", "afternoon", "evening", "night"] as const;
export type SkyName = (typeof SKIES)[number];

export function useSky(): [SkyName, () => void] {
  const [sky, setSky] = useState<SkyName>("afternoon");
  useEffect(() => {
    const hour = Number(new Intl.DateTimeFormat("en-GB", { hour: "2-digit", hourCycle: "h23", timeZone: "Asia/Kolkata" }).format(new Date()));
    setSky(hour >= 5 && hour < 11 ? "morning" : hour >= 11 && hour < 16 ? "afternoon" : hour >= 16 && hour < 20 ? "evening" : "night");
  }, []);
  useEffect(() => { document.documentElement.dataset.sky = sky; }, [sky]);
  return [sky, () => setSky((now) => SKIES[(SKIES.indexOf(now) + 1) % SKIES.length])];
}
