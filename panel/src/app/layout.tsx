import type { Metadata } from "next";
import "@fontsource/noto-sans/400.css";
import "@fontsource/noto-sans/600.css";
import "@fontsource/noto-sans/700.css";
import "./globals.css";
import { Gezinti } from "@/bilesenler/Gezinti";

export const metadata: Metadata = {
  title: "Bilim Ajansı — Yönetim Paneli",
  description: "Çalıştırmalar, canlı olaylar, onay, geçmiş ve ayarlar",
};

export default function KokDuzen({ children }: { children: React.ReactNode }) {
  return (
    <html lang="tr">
      <body className="flex min-h-screen flex-col font-sans">
        <Gezinti />
        <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-6 sm:px-6 sm:py-8">{children}</main>
        <footer className="border-t border-slate-200 bg-white/60 px-4 pb-24 pt-4 text-center text-xs text-slate-500 sm:pb-4">
          Bilim Ajansı · yerel yönetim paneli — onaylanmayan video paylaşılmaz
        </footer>
      </body>
    </html>
  );
}
