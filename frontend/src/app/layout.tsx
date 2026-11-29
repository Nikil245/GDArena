import type { Metadata } from "next";
import { BackendStatusProvider } from "@/components/BackendStatusProvider";
import "./globals.css";

const SITE_URL = "https://gdarena-4h9r.onrender.com";

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: {
    default: "GDArena — AI-Powered Group Discussion Practice",
    template: "%s — GDArena",
  },
  description:
    "Practise timed, voice-first Group Discussions with up to 10 AI and human participants, live Whisper transcription, per-turn scoring across four criteria, and structured evaluation reports.",
  applicationName: "GDArena",
  authors: [{ name: "Nikil S Suvarna" }],
  creator: "Nikil S Suvarna",
  keywords: [
    "Group Discussion practice",
    "GD practice",
    "campus placement preparation",
    "MBA GD simulator",
    "AI group discussion",
    "voice discussion practice",
  ],
  alternates: {
    canonical: "/",
  },
  openGraph: {
    type: "website",
    locale: "en_US",
    url: SITE_URL,
    siteName: "GDArena",
    title: "GDArena — Practise group discussions with an AI panel, anytime.",
    description:
      "Voice-first Group Discussion simulator with 2 to 10 seats, 10 distinct AI personas, raise-hand queue, live per-turn scoring, and detailed post-session reports.",
  },
  twitter: {
    card: "summary_large_image",
    title: "GDArena — AI-Powered Group Discussion Practice",
    description:
      "Practise timed group discussions with distinct AI voices, Whisper mic transcription, live scoring, and structured feedback reports.",
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body className="min-h-screen bg-page text-ink antialiased">
        <BackendStatusProvider>{children}</BackendStatusProvider>
      </body>
    </html>
  );
}
