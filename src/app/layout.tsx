import type { Metadata, Viewport } from "next";
import { Rubik, Noto_Sans_Thai } from "next/font/google";
import "./globals.css";

const rubik = Rubik({ variable: "--font-rubik", subsets: ["latin"], weight: ["400", "600", "800"] });
const thai = Noto_Sans_Thai({ variable: "--font-thai", subsets: ["thai"], weight: ["400", "700"] });

export const metadata: Metadata = { title: "EDC Circle", description: "Group stage planner for EDC Thailand 2026" };
export const viewport: Viewport = { width: "device-width", initialScale: 1, viewportFit: "cover", themeColor: "#07050d" };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${rubik.variable} ${thai.variable} antialiased`}>
      <body className="min-h-dvh">{children}</body>
    </html>
  );
}
