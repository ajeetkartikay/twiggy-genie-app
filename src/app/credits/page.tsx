import type { Metadata } from "next";
import Link from "next/link";
import { BIT_CREDITS, CREDITS } from "@/ui/food/photos";

export const metadata: Metadata = { title: "Photo credits: Twiggy Genie" };

export default function Credits() {
  return (
    <main className="credits">
      <Link href="/">Back to Genie</Link>
      <h1>Photo credits</h1>
      <p>
        Every dish and every ingredient that falls is a real photograph, cut out and given depth. All of them are free to use under
        the <a href={CREDITS[0].licence_url}>{CREDITS[0].licence}</a>. The restaurants here come from a dataset, so a photo shows the kind
        of dish, or the closest one we found, and not that kitchen&apos;s own cooking.
      </p>
      <ul>
        {CREDITS.map((credit) => (
          <li key={credit.dish}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={`/food/${credit.file}.webp`} alt="" width={64} height={64} loading="lazy" />
            <span><strong>{credit.dish}</strong><a href={credit.source}>{credit.author}</a></span>
          </li>
        ))}
      </ul>
      <h2>Ingredients</h2>
      <ul>
        {BIT_CREDITS.map((credit) => (
          <li key={credit.bit}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={`/food3d/bits/${credit.bit}.webp`} alt="" width={64} height={64} loading="lazy" className="cut" />
            <span><strong>{credit.name}</strong><a href={credit.source}>{credit.author}</a></span>
          </li>
        ))}
      </ul>
    </main>
  );
}
