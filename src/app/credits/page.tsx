import type { Metadata } from "next";
import Link from "next/link";
import { CREDITS } from "@/ui/food/photos";

export const metadata: Metadata = { title: "Photo credits: Twiggy Genie" };

export default function Credits() {
  return (
    <main className="credits">
      <Link href="/">Back to Genie</Link>
      <h1>Photo credits</h1>
      <p>
        Every plate is a real photograph, cropped to fit. All of them are free to use under
        the <a href={CREDITS[0].licence_url}>{CREDITS[0].licence}</a>. The restaurants here come from a dataset, so a photo shows the kind
        of dish, or the closest one we found, and not that kitchen&apos;s own cooking.
      </p>
      <ul>
        {CREDITS.map((credit) => (
          <li key={credit.dish}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={`/food/${credit.file}-small.webp`} alt="" width={64} height={64} loading="lazy" />
            <span><strong>{credit.dish}</strong><a href={credit.source}>{credit.author}</a></span>
          </li>
        ))}
      </ul>
    </main>
  );
}
