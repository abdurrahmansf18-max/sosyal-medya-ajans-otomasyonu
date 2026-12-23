"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import type { SistemOzeti } from "@/lib/sistem";
import { BAGLANTILAR, menuSayisi, type Baglanti } from "./menu";
import { MobilMenu } from "./MobilMenu";
import { dugme } from "./ortak";
import { Simge } from "./simgeler";
import { usePanel } from "./TemaSaglayici";

const SAYFA_ADI = Object.fromEntries(BAGLANTILAR.map((b) => [b.yol, b.ad]));

export function Gezinti({ children }: { children: React.ReactNode }) {
  const yol = usePathname();
  const { gorunum, tema, temaDegistir, komutAc } = usePanel();
  const [dar, setDar] = useState(false);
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

  const etkinMi = (b: Baglanti) => (b.tamEslesme ? yol === b.yol : yol === b.yol || yol.startsWith(b.yol + "/"));
  const sayfaBasligi =
    SAYFA_ADI[yol] ?? (yol.startsWith("/calistirmalar/") ? `Çalıştırma · ${yol.split("/")[2]}` : "Bilim Ajansı");

  const rozet = (b: Baglanti) => {
    if (!ozet) return null;
    if (b.yol === "/canli" && ozet.sayilar.aktif_calistirma > 0) {
      return (
        <span className="ml-auto inline-flex items-center gap-1 rounded-full bg-emerald-500/20 px-1.5 py-0.5 text-[10px] font-bold text-emerald-300">
          <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-emerald-400" />
          CANLI
        </span>
      );
    }
    if (b.yol === "/onay" && ozet.sayilar.onay_bekleyen > 0) {
      return (
        <span className="ml-auto inline-flex min-w-5 items-center justify-center rounded-full bg-amber px-1.5 py-0.5 text-[11px] font-bold text-slate-950">
          {ozet.sayilar.onay_bekleyen}
        </span>
      );
    }
    if (b.yol === "/gecmis" && ozet.sayilar.yayina_hazir > 0) {
      return (
        <span className="ml-auto inline-flex min-w-5 items-center justify-center rounded-full bg-emerald-500/20 px-1.5 py-0.5 text-[11px] font-semibold text-emerald-300">
          {ozet.sayilar.yayina_hazir}
        </span>
      );
    }
    return null;
  };

  const gercekYayin = ozet?.ayarlar_ozeti.instagram_mod === "gercek";

  if (gorunum === "gozlemevi") {
    return (
      <UstMenulu ozet={ozet} etkinMi={etkinMi} genis={yol === "/" || yol === "/canli"}>
        {children}
      </UstMenulu>
    );
  }

  return (
    <div className="flex min-h-dvh w-full">
      {/* Sade sol kenar menüsü */}
      <aside
        style={{ backgroundColor: "var(--sidebar-bg)", borderColor: "var(--sidebar-border)" }}
        className={`sticky top-0 hidden h-screen shrink-0 flex-col border-r text-slate-200 transition-all duration-200 lg:flex ${
          dar ? "w-[68px]" : "w-56"
        }`}
      >
        <div className="flex h-14 items-center justify-between gap-2 border-b border-white/10 px-3.5">
          <Link href="/" className="flex min-w-0 items-center gap-2.5">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/logo.svg" alt="" width={32} height={32} className="h-8 w-8 shrink-0 rounded-xl ring-1 ring-amber/70" />
            {!dar && <span className="truncate text-sm font-bold tracking-tight text-white">Bilim Ajansı</span>}
          </Link>
          {!dar && (
            <button
              type="button"
              onClick={() => setDar(true)}
              title="Menüyü daralt"
              className="rounded-lg p-1 text-slate-400 transition hover:bg-white/10 hover:text-white"
            >
              <Simge ad="ok" className="h-4 w-4" />
            </button>
          )}
        </div>

        <nav aria-label="Ana menü" className="flex-1 overflow-y-auto px-2.5 py-3">
          <ul className="space-y-1">
            {BAGLANTILAR.map((b) => {
              const etkin = etkinMi(b);
              return (
                <li key={b.yol}>
                  <Link
                    href={b.yol}
                    aria-current={etkin ? "page" : undefined}
                    title={dar ? b.ad : undefined}
                    className={`group relative flex items-center gap-2.5 rounded-xl px-2.5 py-2 text-sm font-medium transition ${
                      etkin
                        ? "bg-white/12 font-semibold text-white"
                        : "text-slate-300/80 hover:bg-white/6 hover:text-white"
                    } ${dar ? "justify-center" : ""}`}
                  >
                    {etkin && <span className="absolute left-0 top-2 bottom-2 w-0.5 rounded-r bg-amber" aria-hidden />}
                    <Simge ad={b.simge} className={`h-4 w-4 shrink-0 ${etkin ? "text-amber" : "text-slate-400 group-hover:text-slate-200"}`} />
                    {!dar && <span className="truncate">{b.ad}</span>}
                    {!dar && rozet(b)}
                  </Link>
                </li>
              );
            })}
          </ul>
        </nav>

        <div className="space-y-2 border-t border-white/10 p-2.5">
          {!dar && ozet && (
            <div className="flex items-center justify-between rounded-xl bg-white/[0.04] px-2.5 py-2 text-[11px]">
              <span className="flex items-center gap-1.5 text-slate-300">
                <span className={`h-2 w-2 rounded-full ${gercekYayin ? "bg-emerald-400" : "bg-slate-400"}`} />
                {gercekYayin ? "Canlı Yayın" : "Test Modu"}
              </span>
              <span className="font-mono text-slate-400">
                {ozet.sayilar.saglikli_servis}/{ozet.sayilar.toplam_servis}
              </span>
            </div>
          )}
          <div className={`flex items-center gap-1.5 ${dar ? "flex-col" : ""}`}>
            <button
              type="button"
              onClick={temaDegistir}
              title={tema === "dark" ? "Aydınlık moda geç" : "Koyu moda geç"}
              className="flex flex-1 items-center justify-center gap-2 rounded-xl bg-white/5 px-2.5 py-1.5 text-xs font-medium text-slate-300 transition hover:bg-white/10 hover:text-white"
            >
              <Simge ad={tema === "dark" ? "gunes" : "ay"} className="h-3.5 w-3.5 text-amber" />
              {!dar && <span>{tema === "dark" ? "Aydınlık" : "Koyu"}</span>}
            </button>
            {dar && (
              <button
                type="button"
                onClick={() => setDar(false)}
                title="Menüyü genişlet"
                className="flex w-full items-center justify-center rounded-xl bg-white/5 p-1.5 text-slate-300 transition hover:bg-white/10 hover:text-white"
              >
                <Simge ad="sag" className="h-4 w-4" />
              </button>
            )}
          </div>
        </div>
      </aside>

      {/* Sağ içerik */}
      <div className="flex min-w-0 flex-1 flex-col">
        <header
          style={{ backgroundColor: "var(--topbar-bg)", borderColor: "var(--border-subtle)" }}
          className="sticky top-0 z-20 flex min-h-13 kisa:static items-center justify-between gap-3 border-b px-4 pt-[env(safe-area-inset-top)] backdrop-blur-md sm:px-6 lg:px-8"
        >
          <div className="flex min-w-0 items-center gap-2.5">
            <Link href="/" aria-label="Özet" className="grid h-11 w-11 place-items-center lg:hidden">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src="/logo.svg" alt="" width={28} height={28} className="h-7 w-7 rounded-lg ring-1 ring-amber/70" />
            </Link>
            <span className="truncate text-sm font-bold text-slate-800">{sayfaBasligi}</span>
          </div>

          <div className="flex items-center gap-2">
            {ozet && ozet.sayilar.aktif_calistirma > 0 && yol !== "/canli" && (
              <Link
                href="/canli"
                className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-2.5 py-1 max-lg:hidden text-xs font-semibold text-emerald-700 ring-1 ring-inset ring-emerald-200 dark:bg-emerald-500/15 dark:text-emerald-300 dark:ring-emerald-500/30"
              >
                <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-emerald-500" />
                Canlı Akış
              </Link>
            )}
            {ozet && ozet.sayilar.onay_bekleyen > 0 && yol !== "/onay" && (
              <Link
                href="/onay"
                className="inline-flex items-center gap-1.5 rounded-full bg-amber/20 px-2.5 py-1 max-lg:hidden text-xs font-semibold text-amber-800 dark:text-amber"
              >
                {ozet.sayilar.onay_bekleyen} onay bekliyor
              </Link>
            )}
            <button
              type="button"
              onClick={komutAc}
              title="Hızlı gezinme (Ctrl+K)"
              className="grid place-items-center rounded-lg border p-1.5 max-lg:w-11 text-slate-500 transition hover:bg-slate-100"
            >
              <Simge ad="ara" className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={temaDegistir}
              title="Tema değiştir"
              className="grid place-items-center rounded-lg border p-1.5 max-lg:w-11 text-slate-500 transition hover:bg-slate-100 lg:hidden"
            >
              <Simge ad={tema === "dark" ? "gunes" : "ay"} className="h-3.5 w-3.5" />
            </button>
          </div>
        </header>

        <main className="mx-auto w-full max-w-[1280px] flex-1 px-4 py-6 sm:px-6 lg:px-8">{children}</main>

        <footer className="border-t px-4 pb-[calc(5.5rem+env(safe-area-inset-bottom))] pt-3 text-center text-[11px] text-slate-400 lg:pb-3">
          Bilim Ajansı · yalnızca onaylanan videolar paylaşılır
        </footer>
      </div>

      <MobilMenu ozet={ozet} etkinMi={etkinMi} />
    </div>
  );
}

const YUVARLAK_DUGME =
  "grid h-11 w-11 shrink-0 place-items-center rounded-xl text-metin transition hover:bg-yuzey-uzeri focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-one-cikan";

/** Gözlemevi görünümünün çerçevesi: üstte menü, telefonda altta beş düğme. */
function UstMenulu({
  ozet,
  etkinMi,
  genis,
  children,
}: {
  ozet: SistemOzeti | null;
  etkinMi: (b: Baglanti) => boolean;
  genis: boolean;
  children: React.ReactNode;
}) {
  const { tema, temaDegistir, komutAc } = usePanel();
  const temaYazisi = tema === "dark" ? "Aydınlık moda geç" : "Koyu moda geç";
  const enlik = genis ? "max-w-[1560px]" : "max-w-[1280px]";

  return (
    <div className="flex min-h-dvh w-full flex-col">
      <header className="sticky top-0 z-20 bg-zemin kisa:static pt-[env(safe-area-inset-top)]">
        <div className="mx-auto flex w-full max-w-[1560px] flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3 sm:px-6 lg:px-8">
          <Link href="/" className="flex min-h-11 items-center gap-3">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/logo.svg" alt="" width={40} height={40} className="h-10 w-10" />
            <span className="font-baslik text-lg font-bold text-metin">Bilim Ajansı</span>
          </Link>

          <nav aria-label="Ana menü" className="order-last hidden w-full lg:block xl:order-none xl:mx-auto xl:w-auto">
            <ul className="mx-auto flex w-fit gap-0.5 rounded-full bg-[var(--menu-zemin)] p-1">
              {BAGLANTILAR.map((b) => {
                const etkin = etkinMi(b);
                const sayi = menuSayisi(b.yol, ozet);
                return (
                  <li key={b.yol}>
                    <Link
                      href={b.yol}
                      aria-current={etkin ? "page" : undefined}
                      className={`flex h-11 items-center gap-1.5 whitespace-nowrap rounded-full px-3.5 text-sm font-semibold transition focus-visible:outline-3 focus-visible:outline-one-cikan ${
                        etkin ? "bg-[var(--menu-secili)] text-[var(--menu-secili-metin)]" : "text-metin hover:bg-yuzey-uzeri"
                      }`}
                    >
                      {b.ad}
                      {sayi > 0 && (
                        <span className="min-w-5 rounded-full bg-canli px-1.5 text-center text-xs font-bold tabular-nums text-canli-metin">{sayi}</span>
                      )}
                    </Link>
                  </li>
                );
              })}
            </ul>
          </nav>

          <div className="ml-auto flex items-center gap-1 xl:ml-0">
            <button type="button" onClick={komutAc} aria-label="Ekran ara" title="Ekran ara (Ctrl+K)" className={YUVARLAK_DUGME}>
              <Simge ad="ara" className="h-5 w-5" />
            </button>
            <button type="button" onClick={temaDegistir} aria-label={temaYazisi} title={temaYazisi} className={YUVARLAK_DUGME} data-testid="tema">
              <Simge ad={tema === "dark" ? "gunes" : "ay"} className="h-5 w-5" />
            </button>
            <Link href="/calistirmalar" className={`${dugme} ml-1 max-sm:hidden`}>
              Yeni video
            </Link>
          </div>
        </div>
      </header>

      <main className={`mx-auto w-full flex-1 px-4 pb-8 pt-4 sm:px-6 lg:px-8 ${enlik}`}>{children}</main>

      <footer className="px-4 pb-[calc(5.5rem+env(safe-area-inset-bottom))] pt-2 text-center text-xs text-metin-soluk lg:pb-5">Yalnızca onaylanan videolar paylaşılır.</footer>

      <MobilMenu ozet={ozet} etkinMi={etkinMi} />
    </div>
  );
}
