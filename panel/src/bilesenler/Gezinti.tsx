"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Simge, type SimgeAdi } from "./simgeler";

const BAGLANTILAR: { yol: string; ad: string; simge: SimgeAdi }[] = [
  { yol: "/calistirmalar", ad: "Çalıştırmalar", simge: "calistir" },
  { yol: "/onay", ad: "Onay", simge: "onay" },
  { yol: "/gecmis", ad: "Geçmiş", simge: "gecmis" },
  { yol: "/akislar", ad: "Akışlar", simge: "akis" },
  { yol: "/sohbet", ad: "Sohbet", simge: "sohbet" },
  { yol: "/ayarlar", ad: "Ayarlar", simge: "ayar" },
];

/**
 * Geniş ekran: üstte logo + sekmeler. Telefon: üstte yalnızca logo, altta uygulama benzeri sabit sekme çubuğu.
 */
export function Gezinti() {
  const yol = usePathname();
  const etkinMi = (y: string) => yol === y || yol.startsWith(y + "/");
  return (
    <>
      <header className="sticky top-0 z-20 bg-gradient-to-r from-[#081630] via-lacivert to-[#1d4a8a] text-white shadow-lg">
        <nav className="mx-auto flex max-w-6xl items-center justify-between gap-8 px-4 py-2.5 sm:justify-start sm:px-6 sm:py-3">
          <Link href="/calistirmalar" className="flex items-center gap-3">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/logo.svg" alt="" width={40} height={40} className="h-9 w-9 rounded-full ring-2 ring-amber/70 sm:h-10 sm:w-10" />
            <span className="leading-tight">
              <span className="block text-lg font-bold tracking-tight">Bilim Ajansı</span>
              <span className="block text-[11px] font-semibold uppercase tracking-widest text-amber">Yönetim Paneli</span>
            </span>
          </Link>
          <div className="hidden gap-1 sm:flex">
            {BAGLANTILAR.map((b) => {
              const etkin = etkinMi(b.yol);
              return (
                <Link
                  key={b.yol}
                  href={b.yol}
                  aria-current={etkin ? "page" : undefined}
                  className={`relative flex items-center gap-2 rounded-lg px-3.5 py-2 text-sm font-semibold transition ${
                    etkin ? "bg-white/15 text-white" : "text-white/75 hover:bg-white/10 hover:text-white"
                  }`}
                >
                  <Simge ad={b.simge} className="h-4 w-4" />
                  {b.ad}
                  {etkin && <span className="absolute inset-x-3 -bottom-3 h-0.5 rounded-full bg-amber" aria-hidden />}
                </Link>
              );
            })}
          </div>
        </nav>
      </header>

      {/* Telefon: alt sekme çubuğu */}
      <nav
        aria-label="Ana menü"
        className="fixed inset-x-0 bottom-0 z-30 border-t border-white/10 bg-gradient-to-r from-[#081630] via-lacivert to-[#1d4a8a] pb-[env(safe-area-inset-bottom)] shadow-[0_-4px_16px_rgb(8_22_48/0.25)] sm:hidden"
      >
        <div className="grid grid-cols-6">
          {BAGLANTILAR.map((b) => {
            const etkin = etkinMi(b.yol);
            return (
              <Link
                key={b.yol}
                href={b.yol}
                aria-current={etkin ? "page" : undefined}
                className={`relative flex flex-col items-center gap-1 py-2.5 text-[11px] font-semibold transition ${etkin ? "text-amber" : "text-white/70 active:text-white"}`}
              >
                {etkin && <span className="absolute inset-x-6 top-0 h-0.5 rounded-full bg-amber" aria-hidden />}
                <span className={`grid h-8 w-12 place-items-center rounded-full transition ${etkin ? "bg-white/15" : ""}`}>
                  <Simge ad={b.simge} className="h-5 w-5" />
                </span>
                {b.ad}
              </Link>
            );
          })}
        </div>
      </nav>
    </>
  );
}
