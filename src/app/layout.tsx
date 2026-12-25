import type { Metadata, Viewport } from "next";
import { Anek_Latin } from "next/font/google";
import "./globals.css";

// Anek is drawn in India and has matching Devanagari. Its width axis gives us a display and a text face in one.
const anek = Anek_Latin({ subsets: ["latin", "latin-ext"], axes: ["wdth"], variable: "--font-anek", display: "swap" });

export const metadata: Metadata = {
  title: "Twiggy Genie: order food by talking",
  description: "Say what you feel like eating. Genie finds it, checks it against your diet and allergies, and orders after you say yes.",
};
export const viewport: Viewport = { width: "device-width", initialScale: 1, themeColor: "#ffc629", interactiveWidget: "resizes-content" };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={anek.variable} suppressHydrationWarning>
      <body>{children}</body>
    </html>
  );
}
