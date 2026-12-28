import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "DeskSign — Walk-Up Front-Desk ASL Kiosk powered by Sign-Speak IRIS 5",
  description:
    "Split-screen front-desk accessibility kiosk for airports, hotels, clinics, and retail counters using the Sign-Speak /v1 API with iris.5.glimpse, Confirm-before-speak, venue hint packs, pre-cached ASL prompts, and 1-tap certified VRI fallback.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className="dark">
      <body className="min-h-screen bg-[#070b14] text-slate-100 antialiased selection:bg-sky-500/30 selection:text-sky-100">
        {children}
      </body>
    </html>
  );
}
