import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "PayChaser — Overdue Invoice Recovery Agent (Demo)",
  description:
    "Human-approved overdue invoice collection agent with multilingual reply parsing (English, Hindi, Marathi, Hinglish), promise tracking, and simulated clock. Uses fictional demo data.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body className="min-h-screen font-sans antialiased">{children}</body>
    </html>
  );
}
