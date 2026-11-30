import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Agreement AI — Live Voice Document Builder",
  description:
    "Live voice-driven Indian Rental Agreement builder powered by ElevenLabs Scribe v3 Live, ElevenLabs v4 Turbo, and OpenAI GPT-5.6 Luna.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body className="bg-slate-950 text-slate-100 antialiased selection:bg-indigo-500/30">
        {children}
      </body>
    </html>
  );
}
