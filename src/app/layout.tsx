import type { Metadata } from "next";
import {
  Instrument_Serif,
  Inter,
  Noto_Sans_Devanagari,
  Tiro_Devanagari_Hindi,
} from "next/font/google";
import { Suspense } from "react";
import { RouteProgress } from "@/components/route-progress";
import { ThemeSync } from "@/components/theme-sync";
import { DEFAULT_THEME, THEME_SCRIPT } from "@/lib/theme";
import "./globals.css";

// Headings: elegant editorial serif. Body: clean, highly legible sans.
const instrumentSerif = Instrument_Serif({
  variable: "--font-instrument-serif",
  subsets: ["latin"],
  weight: "400",
  style: ["normal", "italic"],
});

const inter = Inter({
  variable: "--font-inter",
  subsets: ["latin"],
});

// Hindi (Devanagari) companions: used automatically for Devanagari glyphs.
const tiroHindi = Tiro_Devanagari_Hindi({
  variable: "--font-tiro-hindi",
  subsets: ["devanagari"],
  weight: "400",
  preload: false,
});

const notoSansDevanagari = Noto_Sans_Devanagari({
  variable: "--font-noto-devanagari",
  subsets: ["devanagari"],
  preload: false,
});

const DESCRIPTION =
  "Run your distribution business from one place: stock, deliveries, billing and payments.";

// Icons (favicon.ico, icon.svg, apple-icon.png) and the share image
// (opengraph-image.tsx) are file conventions in this folder; Next.js adds
// their tags. X/Twitter inherits the Open Graph image.
export const metadata: Metadata = {
  title: "Radius.ai",
  description: DESCRIPTION,
  applicationName: "Radius.ai",
  openGraph: {
    type: "website",
    siteName: "Radius.ai",
    title: "Radius.ai",
    description: DESCRIPTION,
  },
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="en"
      data-theme={DEFAULT_THEME}
      suppressHydrationWarning
      className={`${instrumentSerif.variable} ${inter.variable} ${tiroHindi.variable} ${notoSansDevanagari.variable} h-full antialiased`}
    >
      <head>
        {/* Applies the saved theme before the first paint (no flash). */}
        <script dangerouslySetInnerHTML={{ __html: THEME_SCRIPT }} />
      </head>
      {/* Browser extensions (e.g. ColorZilla's cz-shortcut-listen) add attributes
          to <body> before React loads. Ignore attribute differences on this
          one element; children are still checked. */}
      <body className="min-h-full flex flex-col" suppressHydrationWarning>
        <ThemeSync />
        <Suspense fallback={null}>
          <RouteProgress />
        </Suspense>
        {children}
      </body>
    </html>
  );
}
