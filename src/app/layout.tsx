import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "ChessScribe — Chess Notation Analyzer",
  description:
    "Convert handwritten chess scoresheets into validated, Lichess-compatible PGN using Gemini Vision and deterministic beam-search chess validation.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className="dark">
      <body className="min-h-screen antialiased selection:bg-emerald-500/30">
        {children}
      </body>
    </html>
  );
}
