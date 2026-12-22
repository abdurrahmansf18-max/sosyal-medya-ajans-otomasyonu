import type { Metadata } from "next";
import "@fontsource/noto-sans/400.css";
import "@fontsource/noto-sans/600.css";
import "@fontsource/noto-sans/700.css";
import "./globals.css";
import { Gezinti } from "@/bilesenler/Gezinti";
import { PanelSaglayici } from "@/bilesenler/TemaSaglayici";
import { YayinUyarisi } from "@/bilesenler/YayinUyarisi";

export const metadata: Metadata = {
  title: "Bilim Ajansı — Kontrol Merkezi",
  description: "Ajan orkestrasyonu, 9:16 Reels onay stüdyosu, n8n akışları ve şefle sohbet",
};

export default function KokDuzen({ children }: { children: React.ReactNode }) {
  return (
    <html lang="tr" suppressHydrationWarning>
      <body className="font-sans">
        <PanelSaglayici>
          <Gezinti>
            <YayinUyarisi />
            {children}
          </Gezinti>
        </PanelSaglayici>
      </body>
    </html>
  );
}
