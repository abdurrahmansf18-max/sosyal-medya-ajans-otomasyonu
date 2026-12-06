"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import type { SistemOzeti } from "@/lib/sistem";
import { Simge, type SimgeAdi } from "./simgeler";
import { usePanel } from "./TemaSaglayici";

interface Baglanti {
  yol: string;
  ad: string;
  kisaAd: string;
  simge: SimgeAdi;
  grup: "komuta" | "yayin" | "yonetim";
  tamEslesme?: boolean;
}

const BAGLANTILAR: Baglanti[] = [
  { yol: "/", ad: "Genel Bakış", kisaAd: "Genel", simge: "panel", grup: "komuta", tamEslesme: true },
  { yol: "/calistirmalar", ad: "Çalıştırmalar", kisaAd: "Çalıştır", simge: "calistir", grup: "komuta" },
  { yol: "/onay", ad: "Onay Stüdyosu", kisaAd: "Onay", simge: "onay", grup: "komuta" },
  { yol: "/gecmis", ad: "Geçmiş ve Yayın", kisaAd: "Geçmiş", simge: "gecmis", grup: "yayin" },
  { yol: "/akislar", ad: "n8n Akışları", kisaAd: "Akışlar", simge: "akis", grup: "yayin" },
  { yol: "/sohbet", ad: "Şefle Sohbet", kisaAd: "Sohbet", simge: "sohbet", grup: "yonetim" },
  { yol: "/ayarlar", ad: "Ayarlar", kisaAd: "Ayarlar", simge: "ayar", grup: "yonetim" },
];

const GRUPLAR: { anahtar: Baglanti["grup"]; baslik: string }[] = [
  { anahtar: "komuta", baslik: "Komuta Merkezi" },
  { anahtar: "yayin", baslik: "Yayın ve Akış" },
  { anahtar: "yonetim", baslik: "Yönetim" },
];

const SAYFA_ADI: Record<string, string> = {
  "/": "Genel Bakış",
  "/calistirmalar": "Çalıştırmalar",
  "/onay": "Onay Stüdyosu",
  "/gecmis": "Geçmiş ve Yayın",
  "/akislar": "n8n Akışları",
  "/sohbet": "Şefle Sohbet",
  "/ayarlar": "Ayarlar",
};

export function Gezinti({ children }: { children: React.ReactNode }) {
  const yol = usePathname();
  const { tema, temaDegistir, komutAc } = usePanel();
  const [dar, setDar] = useState(false);
  const [ozet, setOzet] = useState<SistemOzeti | null>(null);

  const ozetYukle = useCallback(async () => {
    try {
      const r = await fetch("/api/sistem", { cache: "no-store" });
      if (r.ok) setOzet(await r.json());
    } catch {
      // sessizce yok say; kenar çubuğu çalışmayı engellemez
    }
  }, []);

  useEffect(() => {
    ozetYukle();
    const t = setInterval(ozetYukle, 15_000);
    return () => clearInterval(t);
  }, [ozetYukle]);

  const etkinMi = (b: Baglanti) => (b.tamEslesme ? yol === b.yol : yol === b.yol || yol.startsWith(b.yol + "/"));

  const sayfaBasligi =
    SAYFA_ADI[yol] ??
    (yol.startsWith("/calistirmalar/") ? `Çalıştırma · ${yol.split("/")[2]}` : "Kontrol Merkezi");

  const rozet = (b: Baglanti) => {
    if (!ozet) return null;
    if (b.yol === "/onay" && ozet.sayilar.onay_bekleyen > 0) {
      return (
        <span className="ml-auto inline-flex min-w-5 items-center justify-center rounded-full bg-amber px-1.5 py-0.5 text-[11px] font-bold text-slate-950">
          {ozet.sayilar.onay_bekleyen}
        </span>
      );
    }
    if (b.yol === "/calistirmalar" && ozet.sayilar.aktif_calistirma > 0) {
      return (
        <span className="ml-auto inline-flex items-center gap-1 rounded-full bg-amber/20 px-1.5 py-0.5 text-[11px] font-semibold text-amber">
          <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-amber" />
          {ozet.sayilar.aktif_calistirma}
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

  return (
    <div className="flex min-h-screen w-full">
      {/* Geniş ekran: kalıcı sol çalışma alanı menüsü (Linear / Langfuse tarzı) */}
      <aside
        style={{ backgroundColor: "var(--sidebar-bg)", borderColor: "var(--sidebar-border)" }}
        className={`sticky top-0 hidden h-screen shrink-0 flex-col border-r text-slate-200 transition-all duration-200 lg:flex ${
          dar ? "w-[74px]" : "w-64"
        }`}
      >
        {/* Marka başlığı */}
        <div className="flex h-16 items-center justify-between gap-2 border-b border-white/10 px-4">
          <Link href="/" className="flex min-w-0 items-center gap-3">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/logo.svg" alt="" width={36} height={36} className="h-9 w-9 shrink-0 rounded-xl ring-2 ring-amber/70" />
            {!dar && (
              <span className="min-w-0 leading-tight">
                <span className="block truncate text-sm font-bold tracking-tight text-white">Bilim Ajansı</span>
                <span className="block text-[10px] font-semibold uppercase tracking-[0.16em] text-amber">Kontrol Merkezi</span>
              </span>
            )}
          </Link>
          {!dar && (
            <button
              type="button"
              onClick={() => setDar(true)}
              title="Kenar çubuğunu daralt"
              className="rounded-lg p-1.5 text-slate-400 transition hover:bg-white/10 hover:text-white"
            >
              <Simge ad="ok" className="h-4 w-4" />
            </button>
          )}
        </div>

        {/* Hızlı komut arama düğmesi */}
        <div className="px-3 pt-3">
          <button
            type="button"
            onClick={komutAc}
            title="Hızlı gezinme (Ctrl+K)"
            className={`flex w-full items-center gap-2.5 rounded-xl border border-white/10 bg-white/5 px-3 py-2 text-xs text-slate-300 transition hover:border-white/20 hover:bg-white/10 hover:text-white ${
              dar ? "justify-center px-0" : ""
            }`}
          >
            <Simge ad="ara" className="h-3.5 w-3.5 shrink-0 text-slate-400" />
            {!dar && (
              <>
                <span className="flex-1 text-left">Hızlı git…</span>
                <kbd className="rounded bg-white/10 px-1.5 py-0.5 font-mono text-[10px] text-slate-300">Ctrl K</kbd>
              </>
            )}
          </button>
        </div>

        {/* Gruplu gezinme */}
        <nav aria-label="Ana menü" className="flex-1 space-y-5 overflow-y-auto px-3 py-4">
          {GRUPLAR.map((g) => (
            <div key={g.anahtar}>
              {!dar && (
                <div className="mb-1.5 px-2.5 text-[10px] font-semibold uppercase tracking-[0.14em] text-slate-400/80">
                  {g.baslik}
                </div>
              )}
              <ul className="space-y-0.5">
                {BAGLANTILAR.filter((b) => b.grup === g.anahtar).map((b) => {
                  const etkin = etkinMi(b);
                  return (
                    <li key={b.yol}>
                      <Link
                        href={b.yol}
                        aria-current={etkin ? "page" : undefined}
                        title={dar ? b.ad : undefined}
                        className={`group relative flex items-center gap-3 rounded-xl px-2.5 py-2 text-sm font-medium transition ${
                          etkin
                            ? "bg-white/12 font-semibold text-white shadow-xs ring-1 ring-inset ring-white/12"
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
            </div>
          ))}
        </nav>

        {/* Canlı sistem durumu & tema alt çubuğu */}
        <div className="space-y-2 border-t border-white/10 p-3">
          {!dar && ozet && (
            <div className="rounded-xl border border-white/10 bg-white/[0.04] p-2.5 text-xs">
              <div className="flex items-center justify-between gap-2">
                <span className="text-slate-400">Yayın modu</span>
                <span
                  className={`inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider ${
                    gercekYayin
                      ? "bg-emerald-500/20 text-emerald-300 ring-1 ring-emerald-400/30"
                      : "bg-slate-700/80 text-slate-300"
                  }`}
                >
                  <span className={`h-1.5 w-1.5 rounded-full ${gercekYayin ? "animate-pulse bg-emerald-400" : "bg-slate-400"}`} />
                  {gercekYayin ? "Gerçek" : "Sahte"}
                </span>
              </div>
              <div className="mt-2 flex items-center justify-between gap-2 text-[11px]">
                <span className="text-slate-400">Servis sağlığı</span>
                <span className="font-mono font-semibold text-slate-200">
                  {ozet.sayilar.saglikli_servis}/{ozet.sayilar.toplam_servis} aktif
                </span>
              </div>
            </div>
          )}

          <div className={`flex items-center gap-1.5 ${dar ? "flex-col" : ""}`}>
            <button
              type="button"
              onClick={temaDegistir}
              title={tema === "dark" ? "Açık temaya geç" : "Koyu temaya geç"}
              className="flex flex-1 items-center justify-center gap-2 rounded-xl border border-white/10 bg-white/5 px-2.5 py-2 text-xs font-medium text-slate-300 transition hover:bg-white/10 hover:text-white"
            >
              <Simge ad={tema === "dark" ? "gunes" : "ay"} className="h-4 w-4 text-amber" />
              {!dar && <span>{tema === "dark" ? "Açık Tema" : "Koyu Tema"}</span>}
            </button>
            {dar && (
              <button
                type="button"
                onClick={() => setDar(false)}
                title="Kenar çubuğunu genişlet"
                className="flex w-full items-center justify-center rounded-xl border border-white/10 bg-white/5 p-2 text-slate-300 transition hover:bg-white/10 hover:text-white"
              >
                <Simge ad="sag" className="h-4 w-4" />
              </button>
            )}
          </div>
        </div>
      </aside>

      {/* Sağ ana içerik alanı */}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* Üst bağlam çubuğu */}
        <header
          style={{ backgroundColor: "var(--topbar-bg)", borderColor: "var(--border-subtle)" }}
          className="sticky top-0 z-20 flex h-14 items-center justify-between gap-3 border-b px-4 backdrop-blur-md sm:px-6 lg:px-8"
        >
          <div className="flex min-w-0 items-center gap-3">
            <Link href="/" className="flex items-center gap-2.5 lg:hidden">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src="/logo.svg" alt="" width={30} height={30} className="h-7 w-7 rounded-lg ring-1 ring-amber/70" />
              <span className="text-sm font-bold tracking-tight">Bilim Ajansı</span>
            </Link>
            <span className="hidden items-center gap-2 text-xs text-slate-500 lg:flex">
              <span>Bilim Ajansı</span>
              <span className="text-slate-300">/</span>
              <span className="font-semibold text-slate-800">{sayfaBasligi}</span>
            </span>
          </div>

          <div className="flex items-center gap-2">
            {ozet && ozet.sayilar.onay_bekleyen > 0 && yol !== "/onay" && (
              <Link
                href="/onay"
                className="inline-flex items-center gap-1.5 rounded-full bg-amber/20 px-3 py-1 text-xs font-semibold text-amber-800 ring-1 ring-inset ring-amber/40 transition hover:bg-amber/30 dark:text-amber"
              >
                <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-amber-500" />
                {ozet.sayilar.onay_bekleyen} onay bekliyor
              </Link>
            )}
            {ozet && (
              <span
                className={`hidden items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold ring-1 ring-inset sm:inline-flex ${
                  gercekYayin
                    ? "bg-emerald-50 text-emerald-700 ring-emerald-200 dark:bg-emerald-500/15 dark:text-emerald-300 dark:ring-emerald-500/30"
                    : "bg-slate-100 text-slate-600 ring-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:ring-slate-700"
                }`}
                title="Instagram yayın modu (Ayarlar'dan değiştirilir)"
              >
                <Simge ad="kalkan" className="h-3.5 w-3.5" />
                {gercekYayin ? "Gerçek Yayın Modu" : "Test / Sahte Mod"}
              </span>
            )}
            <button
              type="button"
              onClick={temaDegistir}
              title="Tema değiştir"
              className="rounded-lg border p-1.5 text-slate-500 transition hover:bg-slate-100 lg:hidden"
            >
              <Simge ad={tema === "dark" ? "gunes" : "ay"} className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={komutAc}
              className="inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium text-slate-600 transition hover:bg-slate-50 lg:hidden"
            >
              <Simge ad="ara" className="h-3.5 w-3.5" />
            </button>
          </div>
        </header>

        <main className="mx-auto w-full max-w-[1360px] flex-1 px-4 py-6 sm:px-6 lg:px-8">{children}</main>

        <footer className="border-t px-4 pb-24 pt-4 text-center text-xs text-slate-500 sm:px-6 lg:pb-4">
          Bilim Ajansı · yerel kontrol merkezi — yalnızca onaylanan videolar Instagram&apos;da paylaşılır
        </footer>
      </div>

      {/* Telefon ve küçük tablet: alt sekme çubuğu */}
      <nav
        aria-label="Mobil menü"
        style={{ backgroundColor: "var(--sidebar-bg)" }}
        className="fixed inset-x-0 bottom-0 z-30 border-t border-white/10 pb-[env(safe-area-inset-bottom)] shadow-[0_-6px_20px_rgb(2_6_23/0.35)] lg:hidden"
      >
        <div className="grid grid-cols-7">
          {BAGLANTILAR.map((b) => {
            const etkin = etkinMi(b);
            return (
              <Link
                key={b.yol}
                href={b.yol}
                aria-current={etkin ? "page" : undefined}
                className={`relative flex flex-col items-center gap-0.5 py-2 text-[10px] font-semibold transition ${
                  etkin ? "text-amber" : "text-slate-400 active:text-white"
                }`}
              >
                {etkin && <span className="absolute inset-x-3 top-0 h-0.5 rounded-full bg-amber" aria-hidden />}
                <Simge ad={b.simge} className="h-4 w-4" />
                <span className="truncate">{b.kisaAd}</span>
              </Link>
            );
          })}
        </div>
      </nav>
    </div>
  );
}
