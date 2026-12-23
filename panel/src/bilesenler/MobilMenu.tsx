"use client";

import Link from "next/link";
import { useEffect, useRef } from "react";
import type { SistemOzeti } from "@/lib/sistem";
import { ALT_CUBUK, DIGER_EKRANLAR, menuSayisi, type Baglanti } from "./menu";
import { dugme } from "./ortak";
import { Simge } from "./simgeler";
import { usePanel } from "./TemaSaglayici";

const satir = "flex min-h-14 w-full items-center gap-4 rounded-xl px-3 text-left text-base font-semibold transition active:bg-yuzey-uzeri";

const ALT_CUBUK_SAYISI = "absolute left-1/2 top-1 ml-1.5 min-w-4 rounded-full bg-canli px-1 text-center text-xs font-bold leading-4 text-canli-metin";

/** Telefon ve tabletin alt çubuğu: dört ana ekran ve kalan her şeyi açan "Diğer" menüsü. */
export function MobilMenu({ ozet, etkinMi }: { ozet: SistemOzeti | null; etkinMi: (b: Baglanti) => boolean }) {
  const { tema, temaDegistir } = usePanel();
  const menu = useRef<HTMLDialogElement>(null);
  const kapat = () => menu.current?.close();
  const digerEtkin = DIGER_EKRANLAR.some(etkinMi);
  const digerSayi = DIGER_EKRANLAR.reduce((n, b) => n + menuSayisi(b.yol, ozet), 0);

  // Ekran genişleyip (ör. telefon yan çevrilince) alt çubuk kaybolursa menü de kapanır.
  useEffect(() => {
    const genis = window.matchMedia("(min-width: 1024px)");
    genis.addEventListener("change", kapat);
    return () => genis.removeEventListener("change", kapat);
  }, []);

  const oge = (etkin: boolean) =>
    `relative flex min-h-14 flex-col items-center justify-center gap-1 text-xs font-semibold rounded-2xl ${
      etkin ? "text-vurgu sahne:bg-vurgu/15" : "text-metin-ikincil"
    }`;

  return (
    <>
      <nav
        aria-label="Mobil menü"
        className="fixed inset-x-0 bottom-0 z-30 grid grid-cols-5 bg-yuzey pb-[env(safe-area-inset-bottom)] pl-[env(safe-area-inset-left)] pr-[env(safe-area-inset-right)] shadow-[0_-1px_0_var(--border-subtle)] sahne:inset-x-3 sahne:bottom-[max(0.75rem,env(safe-area-inset-bottom))] sahne:mx-auto sahne:max-w-lg sahne:rounded-3xl sahne:border sahne:border-(--kart-kenar) sahne:p-1 sahne:shadow-[0_18px_40px_-14px_var(--golge)] lg:hidden"
      >
        {ALT_CUBUK.map((b) => {
          const etkin = etkinMi(b);
          const sayi = menuSayisi(b.yol, ozet);
          return (
            <Link key={b.yol} href={b.yol} aria-current={etkin ? "page" : undefined} className={oge(etkin)}>
              <Simge ad={b.simge} className="h-5 w-5" />
              {b.kisaAd}
              {sayi > 0 && <span className={ALT_CUBUK_SAYISI}>{sayi}</span>}
            </Link>
          );
        })}
        <button type="button" aria-haspopup="dialog" onClick={() => menu.current?.showModal()} className={oge(digerEtkin)} data-testid="diger">
          <Simge ad="kenar" className="h-5 w-5" />
          Diğer
          {digerSayi > 0 && <span className={ALT_CUBUK_SAYISI}>{digerSayi}</span>}
        </button>
      </nav>

      <dialog
        ref={menu}
        aria-label="Diğer ekranlar"
        data-testid="diger-menu"
        onClick={(e) => {
          if (e.target === e.currentTarget) kapat();
        }}
        className="mx-auto mb-0 mt-auto max-h-[85dvh] w-full max-w-lg overflow-y-auto rounded-t-3xl bg-yuzey text-metin backdrop:bg-slate-950/60"
      >
        <div className="p-4 pb-[calc(1rem+env(safe-area-inset-bottom))]">
          <div className="mb-2 flex items-center justify-between pl-3">
            <h2 className="font-baslik text-lg font-bold">Diğer ekranlar</h2>
            <button type="button" aria-label="Kapat" onClick={kapat} className="grid h-11 w-11 place-items-center rounded-xl active:bg-yuzey-uzeri">
              <Simge ad="carpi" className="h-5 w-5" />
            </button>
          </div>
          <ul>
            {DIGER_EKRANLAR.map((b) => (
              <li key={b.yol}>
                <Link href={b.yol} onClick={kapat} aria-current={etkinMi(b) ? "page" : undefined} className={`${satir} ${etkinMi(b) ? "bg-yuzey-alt text-vurgu" : ""}`}>
                  <Simge ad={b.simge} className="h-5 w-5" />
                  {b.ad}
                  {menuSayisi(b.yol, ozet) > 0 && (
                    <span className="min-w-6 rounded-full bg-canli px-1.5 text-center text-sm font-bold leading-6 text-canli-metin">{menuSayisi(b.yol, ozet)}</span>
                  )}
                  <Simge ad="sag" className="ml-auto h-4 w-4 text-metin-soluk" />
                </Link>
              </li>
            ))}
          </ul>
          <button type="button" onClick={temaDegistir} className={`${satir} mt-2 border-t border-cizgi pt-1`}>
            <Simge ad={tema === "dark" ? "gunes" : "ay"} className="h-5 w-5" />
            {tema === "dark" ? "Aydınlık moda geç" : "Koyu moda geç"}
          </button>
          <Link href="/calistirmalar" onClick={kapat} className={`${dugme} mt-3 min-h-12 w-full text-base`}>
            <Simge ad="arti" className="h-5 w-5" />
            Yeni video
          </Link>
        </div>
      </dialog>
    </>
  );
}
