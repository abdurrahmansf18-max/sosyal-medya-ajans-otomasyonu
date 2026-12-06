"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { api, Baslik, dugme, DurumRozeti, girdi, Ilerleme, IstatistikKarti, kart, sure, TUR_ADI, TurEtiketi, Uyari, zaman } from "@/bilesenler/ortak";
import { Simge } from "@/bilesenler/simgeler";
import type { CalistirmaDurumu } from "@/lib/tipler";

interface ListeYaniti {
  liste: CalistirmaDurumu[];
  calistirici: { erisilebilir: boolean; adres?: string; hata?: string };
}

const DURUM_FILTRELERI = [
  { deger: "hepsi", ad: "Tümü" },
  { deger: "calisiyor", ad: "Çalışıyor" },
  { deger: "onay_bekliyor", ad: "Onay bekliyor" },
  { deger: "tamamlandi", ad: "Tamamlandı" },
  { deger: "hata", ad: "Hata" },
] as const;

const HAZIR_NOTLAR = [
  "Robotik odaklı, tek bakışta anlaşılan kısa video",
  "Matematik kavramını 3B Three.js animasyonuyla göster",
  "İlk 3 saniyede güçlü görsel kanca olsun",
];

export default function Calistirmalar() {
  const [veri, setVeri] = useState<ListeYaniti | null>(null);
  const [yukHata, setYukHata] = useState<string | null>(null);
  const [tur, setTur] = useState<"icerik" | "analiz">("icerik");
  const [not, setNot] = useState("");
  const [durumFiltre, setDurumFiltre] = useState<string>("hepsi");
  const [arama, setArama] = useState("");
  const [gonderiliyor, setGonderiliyor] = useState(false);
  const [sonuc, setSonuc] = useState<{ tur: "basari" | "hata"; metin: React.ReactNode } | null>(null);

  const yukle = useCallback(async () => {
    try {
      setVeri(await api<ListeYaniti>("/api/calistirmalar"));
      setYukHata(null);
    } catch (e: any) {
      setYukHata(e.message);
    }
  }, []);

  useEffect(() => {
    yukle();
    const t = setInterval(yukle, 3000);
    return () => clearInterval(t);
  }, [yukle]);

  async function calistir(e: React.FormEvent) {
    e.preventDefault();
    setGonderiliyor(true);
    setSonuc(null);
    try {
      const y = await api<{ calistirma_id: string }>("/api/calistir", {
        method: "POST",
        body: JSON.stringify({ tur, ...(not.trim() ? { not } : {}) }),
      });
      setSonuc({
        tur: "basari",
        metin: (
          <>
            {TUR_ADI[tur]} çalıştırması başlatıldı:{" "}
            <Link className="font-semibold underline" href={`/calistirmalar/${y.calistirma_id}`} data-testid="yeni-calistirma">
              {y.calistirma_id}
            </Link>
          </>
        ),
      });
      setNot("");
      yukle();
    } catch (e: any) {
      setSonuc({ tur: "hata", metin: <>Çalıştırma başlatılamadı: {e.message}</> });
    } finally {
      setGonderiliyor(false);
    }
  }

  const liste = veri?.liste ?? [];
  const say = (d: string) => (d === "hepsi" ? liste.length : liste.filter((c) => c.durum === d).length);
  const erisilebilir = veri?.calistirici.erisilebilir;
  const gorunen = liste.filter((c) => {
    if (durumFiltre !== "hepsi" && c.durum !== durumFiltre) return false;
    const q = arama.trim().toLowerCase();
    if (!q) return true;
    return (
      c.calistirma_id.toLowerCase().includes(q) ||
      (c.video_id ?? "").toLowerCase().includes(q) ||
      (TUR_ADI[c.tur] ?? c.tur).toLowerCase().includes(q)
    );
  });

  return (
    <div className="space-y-6">
      <Baslik
        alt="İçerik ve analiz çalıştırmalarını sıraya alın, adımları ve canlı olayları izleyin. Liste 3 saniyede bir güncellenir."
        sag={
          veri && (
            <span
              className={`inline-flex items-center gap-2 rounded-full px-3 py-1.5 text-xs font-semibold ring-1 ring-inset ${
                erisilebilir
                  ? "bg-emerald-50 text-emerald-800 ring-emerald-200 dark:bg-emerald-500/15 dark:text-emerald-300 dark:ring-emerald-500/30"
                  : "bg-rose-50 text-rose-800 ring-rose-200 dark:bg-rose-500/15 dark:text-rose-300 dark:ring-rose-500/30"
              }`}
              title={veri.calistirici.adres}
            >
              <span className={`h-2 w-2 rounded-full ${erisilebilir ? "bg-emerald-500" : "bg-rose-500"}`} />
              Çalıştırıcı {erisilebilir ? "bağlı" : "yok"}
            </span>
          )
        }
      >
        Çalıştırmalar
      </Baslik>

      <div className="grid grid-cols-2 gap-4 xl:grid-cols-4">
        <IstatistikKarti ad="Toplam" deger={liste.length} simge="gecmis" renk="bg-lacivert/10 text-lacivert" />
        <IstatistikKarti ad="Çalışıyor" deger={say("calisiyor")} simge="calistir" renk="bg-amber-50 text-amber-700 dark:bg-amber-500/15 dark:text-amber-300" />
        <IstatistikKarti ad="Onay bekliyor" deger={say("onay_bekliyor")} simge="onay" renk="bg-violet-50 text-violet-700 dark:bg-violet-500/15 dark:text-violet-300" />
        <IstatistikKarti ad="Hata" deger={say("hata")} simge="uyari" renk="bg-rose-50 text-rose-700 dark:bg-rose-500/15 dark:text-rose-300" />
      </div>

      {veri && !erisilebilir && (
        <Uyari tur="uyari">
          <strong>Çalıştırıcıya ulaşılamıyor</strong> ({veri.calistirici.adres ?? "adres yok"}). Liste veri klasöründen gösteriliyor; yeni
          çalıştırma başlatılamaz.
        </Uyari>
      )}
      {yukHata && <Uyari tur="hata">Liste alınamadı: {yukHata}</Uyari>}

      {/* Çalıştırma başlatıcı */}
      <form onSubmit={calistir} className={kart}>
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <h2 className="flex items-center gap-2 text-base font-bold text-slate-900">
            <Simge ad="calistir" className="h-4 w-4 text-amber" />
            Yeni Çalıştırma Başlat
          </h2>
          <span className="text-xs text-slate-500">
            {tur === "icerik"
              ? "Claude Şef (Opus) + 6 alt ajan + n8n Üretim ve Kurgu akışı"
              : "n8n İstatistik akışı + yalnızca Analiz ajanı (Sonnet)"}
          </span>
        </div>

        <div className="flex flex-wrap items-end gap-4">
          <fieldset>
            <legend className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-slate-500">Tür</legend>
            <div className="yuzey-alt flex rounded-xl border p-1">
              {(["icerik", "analiz"] as const).map((t) => (
                <label
                  key={t}
                  className={`flex cursor-pointer items-center gap-2 rounded-lg px-3.5 py-2 text-sm font-semibold transition ${
                    tur === t ? "bg-white text-lacivert shadow-xs dark:bg-slate-800" : "text-slate-500 hover:text-slate-700"
                  }`}
                >
                  <input type="radio" name="tur" value={t} checked={tur === t} onChange={() => setTur(t)} className="sr-only" />
                  <Simge ad={t === "icerik" ? "video" : "gecmis"} className="h-4 w-4" />
                  {TUR_ADI[t]}
                </label>
              ))}
            </div>
          </fieldset>

          <label className="flex w-full flex-col sm:min-w-64 sm:flex-1">
            <span className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-slate-500">Yönlendirme notu (isteğe bağlı)</span>
            <input
              name="not"
              value={not}
              onChange={(e) => setNot(e.target.value)}
              placeholder="ör. Bugün robotik konusu olsun, giriş çok dinamik başlasın"
              className={girdi}
            />
          </label>

          <button type="submit" className={`${dugme} h-[42px] w-full sm:w-auto`} disabled={gonderiliyor}>
            <Simge ad="calistir" className="h-4 w-4" />
            {gonderiliyor ? "Başlatılıyor…" : "Çalıştır"}
          </button>
        </div>

        {tur === "icerik" && (
          <div className="mt-3 flex flex-wrap items-center gap-1.5">
            <span className="text-[11px] font-semibold text-slate-400">Hızlı not:</span>
            {HAZIR_NOTLAR.map((h) => (
              <button
                key={h}
                type="button"
                onClick={() => setNot(h)}
                className="rounded-full border px-2.5 py-0.5 text-[11px] text-slate-600 transition hover:border-lacivert/40 hover:bg-lacivert/5 hover:text-lacivert"
              >
                {h}
              </button>
            ))}
          </div>
        )}
        {sonuc && <Uyari tur={sonuc.tur}>{sonuc.metin}</Uyari>}
      </form>

      {/* Filtre & arama çubuğu */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-1.5" role="tablist" aria-label="Durum filtresi">
          {DURUM_FILTRELERI.map((f) => (
            <button
              key={f.deger}
              type="button"
              role="tab"
              aria-selected={durumFiltre === f.deger}
              onClick={() => setDurumFiltre(f.deger)}
              className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-semibold transition ${
                durumFiltre === f.deger
                  ? "border-lacivert bg-lacivert text-white"
                  : "yuzey text-slate-600 hover:bg-slate-50"
              }`}
            >
              {f.ad}
              <span className={`rounded-full px-1.5 text-[11px] ${durumFiltre === f.deger ? "bg-white/20" : "bg-slate-100 text-slate-500"}`}>
                {say(f.deger)}
              </span>
            </button>
          ))}
        </div>

        <div className="relative w-full sm:w-64">
          <Simge ad="ara" className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            value={arama}
            onChange={(e) => setArama(e.target.value)}
            placeholder="Kimlik veya video ara…"
            className={`${girdi} w-full pl-9 text-xs`}
          />
        </div>
      </div>

      {/* Telefon: kart listesi */}
      <div className="flex flex-col gap-3 md:hidden">
        {gorunen.map((c) => (
          <Link
            key={c.calistirma_id}
            href={`/calistirmalar/${c.calistirma_id}`}
            className="yuzey rounded-2xl border p-4 shadow-xs transition active:bg-amber-50/40"
            data-testid={`kart-${c.calistirma_id}`}
          >
            <div className="flex items-center justify-between gap-2">
              <span className="font-mono text-sm font-bold text-lacivert">{c.calistirma_id}</span>
              <DurumRozeti durum={c.durum} />
            </div>
            <div className="mt-2 flex items-center justify-between gap-2 text-xs">
              <TurEtiketi tur={c.tur} />
              <span className="tabular-nums text-slate-500">{zaman(c.baslangic)}</span>
            </div>
            <div className="mt-3">
              <Ilerleme adimlar={c.adimlar} genis />
            </div>
            {c.video_id && <div className="mt-2 font-mono text-xs text-slate-500">{c.video_id}</div>}
          </Link>
        ))}
        {veri && gorunen.length === 0 && (
          <div className={`${kart} py-8 text-center text-sm text-slate-500`}>
            {liste.length === 0 ? "Henüz çalıştırma yok." : "Filtreye uyan çalıştırma bulunamadı."}
          </div>
        )}
      </div>

      {/* Geniş ekran: tablo */}
      <div className="yuzey hidden overflow-hidden rounded-2xl border shadow-xs md:block">
        <table className="w-full text-left text-sm">
          <thead className="yuzey-alt border-b text-xs font-semibold uppercase tracking-wide text-slate-500">
            <tr>
              <th className="px-5 py-3">Kimlik</th>
              <th className="px-3 py-3">Tür</th>
              <th className="px-3 py-3">Durum</th>
              <th className="px-3 py-3">İlerleme</th>
              <th className="px-3 py-3">Süre</th>
              <th className="px-3 py-3">Başlangıç</th>
              <th className="px-5 py-3">Video</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {gorunen.map((c) => (
              <tr key={c.calistirma_id} className="transition hover:bg-amber-50/40" data-testid={`satir-${c.calistirma_id}`}>
                <td className="px-5 py-3.5 font-mono font-bold">
                  <Link className="text-lacivert hover:underline" href={`/calistirmalar/${c.calistirma_id}`}>
                    {c.calistirma_id}
                  </Link>
                </td>
                <td className="px-3 py-3.5">
                  <TurEtiketi tur={c.tur} />
                </td>
                <td className="px-3 py-3.5">
                  <DurumRozeti durum={c.durum} />
                </td>
                <td className="px-3 py-3.5">
                  <Ilerleme adimlar={c.adimlar} />
                </td>
                <td className="px-3 py-3.5 font-mono text-xs tabular-nums text-slate-600">
                  {c.durum === "calisiyor" ? "sürüyor…" : sure(c.baslangic, c.bitis)}
                </td>
                <td className="px-3 py-3.5 text-xs tabular-nums text-slate-600">{zaman(c.baslangic)}</td>
                <td className="px-5 py-3.5 font-mono text-xs text-slate-500">
                  {c.video_id ? (
                    <Link className="text-lacivert hover:underline" href={`/gecmis?video=${c.video_id}`}>
                      {c.video_id}
                    </Link>
                  ) : (
                    "—"
                  )}
                </td>
              </tr>
            ))}
            {veri && gorunen.length === 0 && (
              <tr>
                <td colSpan={7} className="py-10 text-center text-slate-500">
                  {liste.length === 0 ? "Henüz çalıştırma yok." : "Filtreye uyan çalıştırma bulunamadı."}
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
