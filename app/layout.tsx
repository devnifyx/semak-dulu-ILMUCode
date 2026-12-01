import type { Metadata, Viewport } from "next";
import { Lexend, Source_Sans_3 } from "next/font/google";
import "./globals.css";

// Self-hosted at build time by next/font: users' phones never contact Google.
const lexend = Lexend({
  subsets: ["latin"],
  weight: ["500", "600", "700"],
  variable: "--font-lexend",
});

const sourceSans = Source_Sans_3({
  subsets: ["latin"],
  weight: ["400", "600", "700"],
  variable: "--font-source-sans",
});

export const metadata: Metadata = {
  title: "SemakDulu",
  description: "Semak mesej WhatsApp yang mencurigakan sebelum percaya.",
  // iPhone "Add to Home Screen": open full-screen with the app's name under the icon.
  appleWebApp: { capable: true, title: "SemakDulu", statusBarStyle: "default" },
};

export const viewport: Viewport = {
  themeColor: "#0369a1",
  viewportFit: "cover",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="ms" className={`${lexend.variable} ${sourceSans.variable}`}>
      <body>{children}</body>
    </html>
  );
}
