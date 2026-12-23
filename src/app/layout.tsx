import type { Metadata } from "next";
import { Analytics } from "@vercel/analytics/next";
import "./globals.css";

export const metadata: Metadata = {
  title: "AI Endüstri Mühendisi — Üretim Optimizasyonu & Darboğaz Analizi",
  description:
    "Doğal dil sohbeti, tam sayı optimizasyon modeli, makine doluluk grafiği ve darboğaz analizi sunan yapay zeka endüstri mühendisliği asistanı.",
  verification: {
    google: "xH2b_dv2wTQEx7refD_bBmnlLBraXTyLUEDseKNsDtA",
  },
  openGraph: {
    title: "AI Endüstri Mühendisi",
    description:
      "Üretim planlama, SMED, Kaizen ve darboğaz analizi için canlı optimizasyon platformu.",
    type: "website",
    locale: "tr_TR",
  },
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="tr">
      <body>
        {children}
        <Analytics />
      </body>
    </html>
  );
}
