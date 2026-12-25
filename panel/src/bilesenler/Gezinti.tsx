"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import type { SistemOzeti } from "@/lib/sistem";
import { BildirimIzleyici } from "./BildirimIzleyici";
import { BAGLANTILAR, menuSayisi, type Baglanti } from "./menu";
import { MobilMenu } from "./MobilMenu";
import { dugme } from "./ortak";
import { Simge } from "./simgeler";
import { usePanel } from "./TemaSaglayici";

interface CerceveOzellikleri {
  ozet: SistemOzeti | null;
  etkinMi: (b: Baglanti) => boolean;
  /** Özet ve Canlı ekranları daha geniş yer kaplar. */
  genis: boolean;
  children: React.ReactNode;
}

/** Bütün ekranların çerçevesi. Her tasarımın bilgisayardaki menüsü farklı, telefondaki aynıdır. */
export function Gezinti({ children }: { children: React.ReactNode }) {
  const yol = usePathname();
  const { secim } = usePanel();
  const [ozet, setOzet] = useState<SistemOzeti | null>(null);

  const ozetYukle = useCallback(async () => {
    try {
      const r = await fetch("/api/sistem", { cache: "no-store" });
      if (r.ok) setOzet(await r.json());
    } catch {}
  }, []);

  useEffect(() => {
    ozetYukle();
    const t = setInterval(ozetYukle, 12_000);
    return () => clearInterval(t);
  }, [ozetYukle]);

  const etkinMi = (b: Baglanti) => yol === b.yol || (!b.tamEslesme && yol.startsWith(`${b.yol}/`));
  const Cerceve = secim.gorunum === "sahne" ? YanMenulu : UstMenulu;

  return (
    <>
      <Cerceve ozet={ozet} etkinMi={etkinMi} genis={yol === "/" || yol === "/canli"}>
        {children}
      </Cerceve>
      <MobilMenu ozet={ozet} etkinMi={etkinMi} />
      <BildirimIzleyici ozet={ozet} />
    </>
  );
}

const ODAK = "focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-one-cikan";
const ALT_PAY = "pb-[calc(6.5rem+env(safe-area-inset-bottom))] lg:pb-10";

function Logo({ yazi }: { yazi: string }) {
  return (
    <Link href="/" aria-label="Bilim Ajansı, Özet" className={`flex min-h-11 items-center gap-3 rounded-xl ${ODAK}`}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src="/logo.svg" alt="" width={40} height={40} className="h-10 w-10 rounded-full" />
      <span className={`font-baslik text-lg font-bold text-metin ${yazi}`}>Bilim Ajansı</span>
    </Link>
  );
}

function TemaDugmesi() {
  const { tema, temaDegistir } = usePanel();
  const yazi = tema === "dark" ? "Aydınlık moda geç" : "Koyu moda geç";
  return (
    <button
      type="button"
      onClick={temaDegistir}
      aria-label={yazi}
      title={yazi}
      className={`grid h-11 w-11 shrink-0 place-items-center rounded-xl text-metin transition hover:bg-yuzey-uzeri ${ODAK}`}
      data-testid="tema"
    >
      <Simge ad={tema === "dark" ? "gunes" : "ay"} className="h-5 w-5" />
    </button>
  );
}

function Sayi({ sayi, className = "" }: { sayi: number; className?: string }) {
  if (sayi < 1) return null;
  return <span className={`min-w-5 rounded-full bg-canli px-1.5 text-center text-xs font-bold leading-5 tabular-nums text-canli-metin ${className}`}>{sayi}</span>;
}

/** Gözlemevi: menü üstte, tek satır. */
function UstMenulu({ ozet, etkinMi, genis, children }: CerceveOzellikleri) {
  return (
    <div className="flex min-h-dvh w-full flex-col">
      <header className="sticky top-0 z-20 bg-linear-to-b from-zemin from-55% to-transparent pt-[env(safe-area-inset-top)] kisa:static">
        <div className="mx-auto flex w-full max-w-[1560px] flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3 sm:px-6 lg:px-8">
          {/* 1280-1440 px arasında menü logo yazısıyla birlikte tek satıra sığmaz; yazı gizlenir. */}
          <Logo yazi="xl:max-[90rem]:sr-only" />
          <nav aria-label="Ana menü" className="order-last hidden w-full lg:block xl:order-none xl:mx-auto xl:w-auto">
            <ul className="mx-auto flex w-fit gap-0.5 rounded-full bg-yuzey p-1 shadow-[0_10px_30px_-20px_var(--golge)]">
              {BAGLANTILAR.map((b) => {
                const etkin = etkinMi(b);
                return (
                  <li key={b.yol}>
                    <Link
                      href={b.yol}
                      aria-current={etkin ? "page" : undefined}
                      className={`flex h-11 items-center gap-1.5 whitespace-nowrap rounded-full px-3 text-sm font-semibold transition lg:max-2xl:px-2 ${ODAK} ${
                        etkin ? "bg-metin text-zemin" : "text-metin hover:bg-yuzey-uzeri"
                      }`}
                    >
                      <Simge ad={b.simge} className="h-4 w-4" />
                      {b.kisaAd}
                      <Sayi sayi={menuSayisi(b.yol, ozet)} />
                    </Link>
                  </li>
                );
              })}
            </ul>
          </nav>
          <div className="ml-auto flex items-center gap-1 xl:ml-0">
            <TemaDugmesi />
            <Link href="/calistirmalar" className={`${dugme} ml-1 max-sm:hidden`}>
              <Simge ad="arti" className="h-4 w-4" />
              Yeni video
            </Link>
          </div>
        </div>
      </header>
      <main className={`mx-auto w-full flex-1 px-4 pt-4 sm:px-6 lg:px-8 ${ALT_PAY} ${genis ? "max-w-[1560px]" : "max-w-[1280px]"}`}>{children}</main>
    </div>
  );
}

/** Sahne: menü solda yüzen ince bir sütun, bütün ekran içeriğindir. */
function YanMenulu({ ozet, etkinMi, genis, children }: CerceveOzellikleri) {
  return (
    <div className="min-h-dvh w-full lg:pl-[7.5rem]">
      <aside className="kart fixed bottom-4 left-4 top-4 z-20 hidden w-[5.75rem] flex-col items-center gap-2 rounded-[1.75rem] px-2 py-4 lg:flex">
        <Logo yazi="sr-only" />
        <nav aria-label="Ana menü" className="-mx-2 flex min-h-0 w-[calc(100%+1rem)] flex-1 items-center overflow-y-auto px-2 py-3 [scrollbar-width:none]">
          <ul className="my-auto w-full space-y-1">
            {BAGLANTILAR.map((b) => {
              const etkin = etkinMi(b);
              return (
                <li key={b.yol}>
                  <Link
                    href={b.yol}
                    aria-current={etkin ? "page" : undefined}
                    aria-label={b.ad}
                    className={`relative flex h-[clamp(2.5rem,5.6dvh,3.75rem)] flex-col items-center justify-center gap-1 rounded-2xl text-xs font-semibold leading-none transition ${ODAK} ${
                      etkin ? "parlak" : "text-metin-ikincil hover:bg-yuzey-uzeri hover:text-metin"
                    }`}
                  >
                    <Simge ad={b.simge} className="h-5 w-5" />
                    {b.kisaAd}
                    <Sayi sayi={menuSayisi(b.yol, ozet)} className="absolute right-1.5 top-1 ring-2 ring-yuzey" />
                  </Link>
                </li>
              );
            })}
          </ul>
        </nav>
        <TemaDugmesi />
        <Link href="/calistirmalar" aria-label="Yeni video" title="Yeni video" className={`${dugme} h-12 w-12 !p-0`}>
          <Simge ad="arti" className="h-5 w-5" />
        </Link>
      </aside>

      <header className="flex items-center justify-between px-4 pb-1 pt-[max(0.75rem,env(safe-area-inset-top))] sm:px-6 lg:hidden">
        <Logo yazi="" />
        <TemaDugmesi />
      </header>
      <main className={`mx-auto w-full px-4 pt-3 sm:px-6 lg:pr-8 lg:pt-6 ${ALT_PAY} ${genis ? "max-w-[1640px]" : "max-w-[1240px]"}`}>{children}</main>
    </div>
  );
}
