import type { Metadata, Viewport } from "next";
import { Atkinson_Hyperlegible_Next } from "next/font/google";
import localFont from "next/font/local";
import { PaperDefs } from "@/components/icons";
import "./globals.css";
// Import sheets, plate math, settings, offline (feat/import).
import "./extras.css";
import { PwaSetup } from "@/components/Pwa";

// Numbers and body text: a face built for legibility, with tabular figures.
const body = Atkinson_Hyperlegible_Next({ subsets: ["latin"], variable: "--font-body", display: "swap" });
// Headings, labels, notes: Kalam (SIL OFL, src/app/fonts/OFL-Kalam.txt), self-hosted.
// Kalam covers everything except the digits 0-9, so a number inside a handwritten label or note
// still falls through to Atkinson (see --hand in globals.css): "e1RM" never reads as "eIRM".
const hand = localFont({
  src: [
    { path: "./fonts/kalam-regular.woff2", weight: "400" },
    { path: "./fonts/kalam-bold.woff2", weight: "700" },
  ],
  variable: "--font-hand",
  display: "swap",
  adjustFontFallback: false,
  declarations: [{ prop: "unicode-range", value: "U+0000-002F, U+003A-FFFF" }],
});

export const metadata: Metadata = {
  title: "Spotter · ask your training log",
  description: "A strength-training log where every question opens the right screen.",
  applicationName: "Spotter",
  appleWebApp: { capable: true, title: "Spotter", statusBarStyle: "default" },
  icons: { icon: [{ url: "/icons/favicon-32.png", sizes: "32x32" }, { url: "/icons/icon-192.png", sizes: "192x192" }], apple: "/icons/apple-touch-icon.png" },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: "#f8f9f4",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${body.variable} ${hand.variable}`}>
      <body>
        <PaperDefs />
        <PwaSetup />
        {children}
      </body>
    </html>
  );
}
