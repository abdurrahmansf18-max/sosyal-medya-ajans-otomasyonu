"use client";

import { gunEtiketi, istanbulGunAnahtari } from "@/lib/liste";
import type { CalistirmaDurumu } from "@/lib/tipler";
import { Simge, type SimgeAdi } from "./simgeler";

const ISTANBUL = { timeZone: "Europe/Istanbul" } as const;

/** Ekranda zaman (İstanbul saati): "Bugün 10:30", "Dün 09:00", "30 Kas 10:30". */
export function zaman(iso?: string): string {
  if (!iso) return "—";
  const d = new Date(iso);
  const gun = istanbulGunAnahtari(d);
  const bugun = istanbulGunAnahtari(new Date());
  if (!gun || !bugun) return iso;
  const saat = d.toLocaleTimeString("tr-TR", { ...ISTANBUL, hour: "2-digit", minute: "2-digit" });
  const yakin = gunEtiketi(gun, bugun);
  if (yakin === "Bugün" || yakin === "Dün") return `${yakin} ${saat}`;
  const tarih = d.toLocaleDateString("tr-TR", { ...ISTANBUL, day: "numeric", month: "short", ...(gun.slice(0, 4) === bugun.slice(0, 4) ? {} : { year: "numeric" }) });
  return `${tarih} ${saat}`;
}

/** Teknik kayıttaki saniyeli zaman. */
export function zamanTam(iso?: string): string {
  const d = new Date(iso ?? "");
  return Number.isNaN(d.getTime()) ? "—" : d.toLocaleString("tr-TR", { ...ISTANBUL, dateStyle: "short", timeStyle: "medium" });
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
  // Bir dakikayı geçen sürede saniye yazılmaz.
  return sa || dk ? [sa ? `${sa} sa` : "", dk ? `${dk} dk` : ""].filter(Boolean).join(" ") : `${s} sn`;
}

/** Video, çalıştırma ve adım durumları → [ad, simge, renk]. */
export const DURUMLAR: Record<string, [string, SimgeAdi, string]> = {
  bekliyor: ["Bekliyor", "saat", "bg-violet-50 text-violet-800 ring-violet-200 dark:bg-violet-500/15 dark:text-violet-300 dark:ring-violet-500/30"],
  onaylandi: ["Onaylandı", "tamam", "bg-emerald-50 text-emerald-800 ring-emerald-200 dark:bg-emerald-500/15 dark:text-emerald-300 dark:ring-emerald-500/30"],
  reddedildi: ["Reddedildi", "carpi", "bg-rose-50 text-rose-800 ring-rose-200 dark:bg-rose-500/15 dark:text-rose-300 dark:ring-rose-500/30"],
  yayinlandi: ["Yayınlandı", "yayin", "bg-sky-50 text-sky-800 ring-sky-200 dark:bg-sky-500/15 dark:text-sky-300 dark:ring-sky-500/30"],
  yayin_hatasi: ["Yayın hatası", "uyari", "bg-orange-50 text-orange-800 ring-orange-200 dark:bg-orange-500/15 dark:text-orange-300 dark:ring-orange-500/30"],
  sirada: ["Sırada", "sira", "bg-sirada text-sirada-metin ring-cizgi-koyu"],
  calisiyor: ["Çalışıyor", "calistir", "bg-amber-50 text-amber-800 ring-amber-200 dark:bg-amber-500/15 dark:text-amber-300 dark:ring-amber-500/30"],
  onay_bekliyor: ["Onay bekliyor", "saat", "bg-violet-50 text-violet-800 ring-violet-200 dark:bg-violet-500/15 dark:text-violet-300 dark:ring-violet-500/30"],
  tamamlandi: ["Tamamlandı", "tamam", "bg-emerald-50 text-emerald-800 ring-emerald-200 dark:bg-emerald-500/15 dark:text-emerald-300 dark:ring-emerald-500/30"],
  hata: ["Hata", "uyari", "bg-rose-50 text-rose-800 ring-rose-200 dark:bg-rose-500/15 dark:text-rose-300 dark:ring-rose-500/30"],
  atlandi: ["Atlandı", "sag", "bg-slate-50 text-slate-500 ring-slate-200 dark:bg-slate-800 dark:text-slate-400 dark:ring-slate-700"],
  // Kullanıcının kendi kararı; arıza değildir, kırmızı görünmez.
  iptal: ["İptal edildi", "carpi", "bg-yuzey-alt text-metin-ikincil ring-cizgi-koyu"],
  durduruldu: ["Durduruldu", "dur", "bg-yuzey-alt text-metin-ikincil ring-cizgi-koyu"],
};

export function DurumRozeti({ durum }: { durum: string }) {
  const [ad, simge, renk] = DURUMLAR[durum] ?? [durum, "saat", "bg-slate-100 text-slate-700 ring-slate-200"];
  return (
    <span className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-3 py-1 text-xs font-bold ring-1 ring-inset ${renk}`}>
      <Simge ad={simge} className={`h-3.5 w-3.5 ${durum === "calisiyor" ? "animate-pulse" : ""}`} />
      {ad}
    </span>
  );
}

export const TUR_ADI: Record<string, string> = { icerik: "Video üretimi", yayin: "Paylaşım", analiz: "İzlenme analizi" };
export const TUR_SIMGE: Record<string, SimgeAdi> = { icerik: "klaket", yayin: "yayin", analiz: "grafik" };

/** Çalıştırmanın ekrandaki adı: videosu belliyse onun başlığı, değilse yapılan iş. */
export const calistirmaAdi = (c: Pick<CalistirmaDurumu, "tur" | "video_basligi">): string => c.video_basligi ?? TUR_ADI[c.tur] ?? c.tur;

export { ADIM_ADI } from "@/lib/tipler";

/** Tamamlanan (veya atlanan) adım oranı. */
export function Ilerleme({ adimlar, genis = false }: { adimlar: { durum: string; hata?: { kod: string } }[]; genis?: boolean }) {
  const biten = adimlar.filter((a) => a.durum === "tamamlandi" || a.durum === "atlandi").length;
  // Kullanıcının durdurduğu adım arıza değildir: kırmızı değil, gri görünür.
  const ariza = (a: { durum: string; hata?: { kod: string } }) => a.durum === "hata" && a.hata?.kod !== "KULLANICI_IPTAL";
  const hata = adimlar.some(ariza);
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
                    : ariza(a)
                      ? "bg-rose-500"
                      : a.durum === "hata"
                        ? "bg-slate-400 dark:bg-slate-500"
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

export function IstatistikKarti({ ad, deger, alt, simge }: { ad: string; deger: number | string; alt?: string; simge: SimgeAdi }) {
  return (
    // Telefonda üç kart yan yana sığsın diye simge üstte, yazı küçük.
    <div className="kart flex flex-col items-start gap-2 p-3 sm:flex-row sm:items-center sm:gap-4 sm:p-5">
      <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-vurgu/15 text-vurgu sm:h-12 sm:w-12 sm:rounded-2xl">
        <Simge ad={simge} className="h-5 w-5 sm:h-6 sm:w-6" />
      </span>
      <div className="min-w-0">
        <div className="text-xs font-semibold text-metin-ikincil sm:text-sm">{ad}</div>
        <div className="font-baslik text-xl font-bold leading-tight tabular-nums sm:text-3xl">{deger}</div>
        {alt && <div className="text-xs text-metin-soluk sm:text-sm">{alt}</div>}
      </div>
    </div>
  );
}

/**
 * Kapalı gelen kart: başlığa dokununca açılır. Az kullanılan bölümler (hesaplar, disk, dış erişim, hafıza ayrıntısı)
 * sayfayı uzatmasın diye. `acik` verilirse açık başlar (ör. bir hata ya da açık link varken).
 */
export function AcilirKart({
  simge,
  baslik,
  alt,
  testid,
  acik,
  children,
}: {
  simge: SimgeAdi;
  baslik: React.ReactNode;
  alt?: React.ReactNode;
  testid?: string;
  acik?: boolean;
  children: React.ReactNode;
}) {
  return (
    <details className="kart group p-4 sm:p-5" data-testid={testid} open={acik || undefined}>
      <summary className="dokun flex cursor-pointer list-none items-center gap-3 [&::-webkit-details-marker]:hidden">
        <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-vurgu/15 text-vurgu">
          <Simge ad={simge} className="h-5 w-5" />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block font-baslik text-lg font-bold leading-tight text-metin">{baslik}</span>
          {alt && <span className="mt-0.5 block text-sm text-metin-soluk">{alt}</span>}
        </span>
        <Simge ad="asagi" className="h-5 w-5 shrink-0 text-metin-ikincil transition group-open:rotate-180" />
      </summary>
      {children}
    </details>
  );
}

/** Liste boşken veya aranan bulunamayınca görünen kart. */
export function BosKart({ simge, children, alt }: { simge: SimgeAdi; children: React.ReactNode; alt?: React.ReactNode }) {
  return (
    <div className="kart flex flex-col items-center gap-3 px-6 py-14 text-center">
      <span className="grid h-16 w-16 place-items-center rounded-3xl bg-vurgu/15 text-vurgu">
        <Simge ad={simge} className="h-8 w-8" />
      </span>
      <p className="font-baslik text-lg font-bold">{children}</p>
      {alt && <div className="text-sm text-metin-ikincil">{alt}</div>}
    </div>
  );
}

/** Tek seçimli süzgeç düğmesi (durum, tür). */
export function SuzgecDugmesi({ simge, secili, sayi, children, ...ozellik }: { simge?: SimgeAdi; secili: boolean; sayi?: number } & React.ComponentProps<"button">) {
  return (
    <button
      type="button"
      aria-pressed={secili}
      {...ozellik}
      className={`inline-flex min-h-10 items-center gap-2 rounded-full border px-4 text-sm font-semibold transition focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-one-cikan ${
        secili ? "border-transparent bg-one-cikan text-one-cikan-metin" : "border-cizgi-koyu bg-yuzey text-metin hover:bg-yuzey-uzeri"
      }`}
    >
      {simge && <Simge ad={simge} className="h-4 w-4" />}
      {children}
      {sayi !== undefined && <span className="tabular-nums opacity-75">{sayi}</span>}
    </button>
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
