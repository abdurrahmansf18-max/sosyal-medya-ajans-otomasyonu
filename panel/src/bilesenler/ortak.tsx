"use client";

import { Simge, type SimgeAdi } from "./simgeler";

/** Ekranda zaman: İstanbul saati, Türkçe biçim (dosyalarda UTC kalır). */
export function zaman(iso?: string): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString("tr-TR", { timeZone: "Europe/Istanbul", dateStyle: "short", timeStyle: "medium" });
}

export function sureSn(bas?: string, bit?: string): number | null {
  if (!bas || !bit) return null;
  const s = Math.round((new Date(bit).getTime() - new Date(bas).getTime()) / 1000);
  return Number.isFinite(s) && s >= 0 ? s : null;
}

export function sure(bas?: string, bit?: string): string {
  const ham = sureSn(bas, bit);
  if (ham === null) return "—";
  let s = ham;
  const sa = Math.floor(s / 3600);
  s -= sa * 3600;
  const dk = Math.floor(s / 60);
  s -= dk * 60;
  return [sa ? `${sa} sa` : "", dk ? `${dk} dk` : "", `${s} sn`].filter(Boolean).join(" ");
}

/** durum → [etiket, rozet rengi, nokta rengi, kart kenar rengi] */
export const DURUMLAR: Record<string, [string, string, string, string]> = {
  // video durumları
  bekliyor: ["Bekliyor", "bg-violet-50 text-violet-800 ring-violet-200 dark:bg-violet-500/15 dark:text-violet-300 dark:ring-violet-500/30", "bg-violet-500", "border-l-violet-400"],
  onaylandi: ["Onaylandı", "bg-emerald-50 text-emerald-800 ring-emerald-200 dark:bg-emerald-500/15 dark:text-emerald-300 dark:ring-emerald-500/30", "bg-emerald-500", "border-l-emerald-400"],
  reddedildi: ["Reddedildi", "bg-rose-50 text-rose-800 ring-rose-200 dark:bg-rose-500/15 dark:text-rose-300 dark:ring-rose-500/30", "bg-rose-500", "border-l-rose-400"],
  yayinlandi: ["Yayınlandı", "bg-sky-50 text-sky-800 ring-sky-200 dark:bg-sky-500/15 dark:text-sky-300 dark:ring-sky-500/30", "bg-sky-500", "border-l-sky-400"],
  yayin_hatasi: ["Yayın hatası", "bg-orange-50 text-orange-800 ring-orange-200 dark:bg-orange-500/15 dark:text-orange-300 dark:ring-orange-500/30", "bg-orange-500", "border-l-orange-400"],
  // çalıştırma ve adım durumları
  calisiyor: ["Çalışıyor", "bg-amber-50 text-amber-800 ring-amber-200 dark:bg-amber-500/15 dark:text-amber-300 dark:ring-amber-500/30", "bg-amber animate-pulse", "border-l-amber"],
  onay_bekliyor: ["Onay bekliyor", "bg-violet-50 text-violet-800 ring-violet-200 dark:bg-violet-500/15 dark:text-violet-300 dark:ring-violet-500/30", "bg-violet-500", "border-l-violet-400"],
  tamamlandi: ["Tamamlandı", "bg-emerald-50 text-emerald-800 ring-emerald-200 dark:bg-emerald-500/15 dark:text-emerald-300 dark:ring-emerald-500/30", "bg-emerald-500", "border-l-emerald-400"],
  hata: ["Hata", "bg-rose-50 text-rose-800 ring-rose-200 dark:bg-rose-500/15 dark:text-rose-300 dark:ring-rose-500/30", "bg-rose-500", "border-l-rose-400"],
  atlandi: ["Atlandı", "bg-slate-50 text-slate-500 ring-slate-200 dark:bg-slate-800 dark:text-slate-400 dark:ring-slate-700", "bg-slate-400", "border-l-slate-300"],
};

export function DurumRozeti({ durum }: { durum: string }) {
  const [ad, renk, nokta] = DURUMLAR[durum] ?? [durum, "bg-slate-100 text-slate-700 ring-slate-200", "bg-slate-400"];
  return (
    <span className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-semibold ring-1 ring-inset ${renk}`}>
      <span className={`h-1.5 w-1.5 rounded-full ${nokta}`} aria-hidden />
      {ad}
    </span>
  );
}

export const TUR_ADI: Record<string, string> = { icerik: "İçerik", yayin: "Yayın", analiz: "Analiz" };
export const TUR_SIMGE: Record<string, SimgeAdi> = { icerik: "video", yayin: "yayin", analiz: "grafik" };

export function TurEtiketi({ tur }: { tur: string }) {
  return (
    <span className="inline-flex items-center gap-1.5 font-medium text-slate-700">
      <span className="grid h-6 w-6 place-items-center rounded-md bg-lacivert/10 text-lacivert">
        <Simge ad={TUR_SIMGE[tur] ?? "calistir"} className="h-3.5 w-3.5" />
      </span>
      {TUR_ADI[tur] ?? tur}
    </span>
  );
}

export { ADIM_ADI } from "@/lib/tipler";

/** Tamamlanan (veya atlanan) adım oranı. */
export function Ilerleme({ adimlar, genis = false }: { adimlar: { durum: string }[]; genis?: boolean }) {
  const biten = adimlar.filter((a) => a.durum === "tamamlandi" || a.durum === "atlandi").length;
  const hata = adimlar.some((a) => a.durum === "hata");
  const oran = adimlar.length ? Math.round((biten / adimlar.length) * 100) : 0;
  return (
    <div className={`flex items-center gap-2.5 ${genis ? "w-full" : "w-36"}`} title={`${biten}/${adimlar.length} adım`}>
      <div className={`flex flex-1 gap-0.5 ${genis ? "h-2.5" : "h-2"}`}>
        {adimlar.map((a, idx) => (
          <span
            key={idx}
            className={`h-full flex-1 rounded-full transition-all ${
              a.durum === "tamamlandi"
                ? "bg-emerald-500"
                : a.durum === "atlandi"
                  ? "bg-slate-300 dark:bg-slate-600"
                  : a.durum === "calisiyor"
                    ? "animate-pulse bg-amber"
                    : a.durum === "hata"
                      ? "bg-rose-500"
                      : "bg-slate-200 dark:bg-slate-700"
            }`}
          />
        ))}
      </div>
      <span className={`w-10 text-right font-mono text-xs tabular-nums ${hata ? "font-semibold text-rose-600 dark:text-rose-400" : "text-slate-500"}`}>
        {biten}/{adimlar.length}
      </span>
    </div>
  );
}

export function Uyari({ tur = "uyari", children }: { tur?: "uyari" | "hata" | "basari" | "bilgi"; children: React.ReactNode }) {
  const [renk, simge] = {
    uyari: ["border-amber bg-amber-50/90 text-amber-950 dark:bg-amber-500/10 dark:text-amber-200", "uyari"],
    hata: ["border-rose-500 bg-rose-50/90 text-rose-950 dark:bg-rose-500/10 dark:text-rose-200", "uyari"],
    basari: ["border-emerald-500 bg-emerald-50/90 text-emerald-950 dark:bg-emerald-500/10 dark:text-emerald-200", "tamam"],
    bilgi: ["border-sky-400 bg-sky-50/90 text-sky-950 dark:bg-sky-500/10 dark:text-sky-200", "saat"],
  }[tur] as [string, SimgeAdi];
  return (
    <div role={tur === "hata" ? "alert" : "status"} className={`my-3 flex items-start gap-3 rounded-xl border border-l-4 px-4 py-3 text-sm shadow-xs ${renk}`}>
      <Simge ad={simge} className="mt-0.5 h-4 w-4 shrink-0" />
      <div className="min-w-0 flex-1">{children}</div>
    </div>
  );
}

/** Sayfa başlığı. `simge` menüdeki simgeyle aynıdır. */
export function Baslik({ simge, children, alt, sag }: { simge: SimgeAdi; children: React.ReactNode; alt?: React.ReactNode; sag?: React.ReactNode }) {
  return (
    <div className="mb-6 flex flex-wrap items-center justify-between gap-4">
      <div className="flex min-w-0 items-center gap-3.5">
        <span className="parlak grid h-12 w-12 shrink-0 place-items-center rounded-2xl">
          <Simge ad={simge} className="h-6 w-6" />
        </span>
        <div className="min-w-0">
          <h1 className="text-2xl font-bold leading-tight tracking-tight text-metin text-balance sm:text-3xl">{children}</h1>
          {alt && <div className="mt-1 text-sm text-metin-ikincil">{alt}</div>}
        </div>
      </div>
      {sag && <div className="flex flex-wrap items-center gap-2">{sag}</div>}
    </div>
  );
}

/** Kart içi bölüm başlığı: renkli kutuda simge, yanında ad. */
export function KartBasligi({ simge, children, alt, sag, id }: { simge: SimgeAdi; children: React.ReactNode; alt?: React.ReactNode; sag?: React.ReactNode; id?: string }) {
  return (
    <div className="flex items-center gap-3">
      <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-vurgu/15 text-vurgu">
        <Simge ad={simge} className="h-5 w-5" />
      </span>
      <div className="min-w-0 flex-1">
        <h2 id={id} className="text-lg font-bold leading-tight text-metin">
          {children}
        </h2>
        {alt && <p className="mt-0.5 text-sm text-metin-soluk">{alt}</p>}
      </div>
      {sag}
    </div>
  );
}

/** Simgeli kısa bilgi (saat, süre, karar veren…). */
export function Bilgi({ simge, children, className = "" }: { simge: SimgeAdi; children: React.ReactNode; className?: string }) {
  return (
    <span className={`inline-flex min-w-0 items-center gap-1.5 text-sm text-metin-ikincil ${className}`}>
      <Simge ad={simge} className="h-4 w-4 shrink-0 text-vurgu" />
      <span className="min-w-0">{children}</span>
    </span>
  );
}

export function IstatistikKarti({
  ad,
  deger,
  alt,
  simge,
  renk,
}: {
  ad: string;
  deger: number | string;
  alt?: string;
  simge: SimgeAdi;
  renk: string;
}) {
  return (
    <div className="kart flex items-center gap-3.5 p-4 transition hover:shadow-sm">
      <span className={`grid h-11 w-11 shrink-0 place-items-center rounded-xl ${renk}`}>
        <Simge ad={simge} className="h-5 w-5" />
      </span>
      <div className="min-w-0">
        <div className="text-2xl font-bold tabular-nums leading-none text-slate-900">{deger}</div>
        <div className="mt-1 text-xs font-semibold uppercase tracking-wide text-slate-500">{ad}</div>
        {alt && <div className="mt-0.5 truncate text-[11px] text-slate-400">{alt}</div>}
      </div>
    </div>
  );
}

export const kart = "kart p-4 sm:p-5";
const dugmeTemeli =
  "inline-flex items-center justify-center gap-2 rounded-xl text-sm font-semibold transition max-lg:min-h-11 focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-one-cikan disabled:cursor-not-allowed disabled:opacity-50";
export const dugme = `${dugmeTemeli} parlak px-4 py-2.5`;
export const basariDugme = `${dugmeTemeli} parlak px-5 py-2.5`;
export const tehlikeDugme = `${dugmeTemeli} border border-rose-400 px-5 py-2.5 text-rose-700 hover:bg-rose-500/10 dark:text-rose-300`;
export const ikincilDugme = `${dugmeTemeli} border border-cizgi-koyu bg-yuzey px-4 py-2.5 text-metin hover:bg-yuzey-uzeri`;
export const girdi =
  "rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm shadow-xs outline-none transition focus:border-lacivert focus:ring-2 focus:ring-lacivert/20 dark:bg-slate-900/70 dark:text-slate-100";

/** Panel API'sine JSON isteği; hata olursa {kod, mesaj} ile Error fırlatır. */
export async function api<T = any>(yol: string, init?: RequestInit): Promise<T> {
  const y = await fetch(yol, { cache: "no-store", ...init, headers: { "content-type": "application/json", ...(init?.headers ?? {}) } });
  const g = await y.json().catch(() => ({}));
  if (!y.ok) throw Object.assign(new Error(g?.mesaj ?? `HTTP ${y.status}`), { kod: g?.kod });
  return g as T;
}
