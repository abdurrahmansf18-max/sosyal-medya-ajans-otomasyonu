"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { api, Baslik, dugme, DurumRozeti, girdi, Ilerleme, kart, sure, TUR_ADI, TurEtiketi, Uyari, zaman } from "@/bilesenler/ortak";
import { Simge } from "@/bilesenler/simgeler";
import { gorunurCalistirmaDurumu, type CalistirmaDurumu } from "@/lib/tipler";

interface ListeYaniti {
  liste: CalistirmaDurumu[];
  calistirici: { erisilebilir: boolean; adres?: string; hata?: string };
}

export default function Calistirmalar() {
  const [veri, setVeri] = useState<ListeYaniti | null>(null);
  const [yukHata, setYukHata] = useState<string | null>(null);
  const [tur, setTur] = useState<"icerik" | "analiz">("icerik");
  const [not, setNot] = useState("");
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
            Başlatıldı:{" "}
            <Link className="font-semibold underline" href={`/calistirmalar/${y.calistirma_id}`} data-testid="yeni-calistirma">
              {y.calistirma_id}
            </Link>{" "}
            ·{" "}
            <Link className="underline" href="/canli">
              Canlı izle
            </Link>
          </>
        ),
      });
      setNot("");
      yukle();
    } catch (e: any) {
      setSonuc({ tur: "hata", metin: <>Başlatılamadı: {e.message}</> });
    } finally {
      setGonderiliyor(false);
    }
  }

  const liste = veri?.liste ?? [];
  const erisilebilir = veri?.calistirici.erisilebilir;

  return (
    <div className="space-y-5">
      <Baslik
        sag={
          veri && (
            <span
              className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold ${
                erisilebilir
                  ? "bg-emerald-50 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300"
                  : "bg-rose-50 text-rose-700 dark:bg-rose-500/15 dark:text-rose-300"
              }`}
            >
              <span className={`h-2 w-2 rounded-full ${erisilebilir ? "bg-emerald-500" : "bg-rose-500"}`} />
              {erisilebilir ? "Hazır" : "Bağlantı yok"}
            </span>
          )
        }
      >
        Çalıştırmalar
      </Baslik>

      {veri && !erisilebilir && <Uyari tur="uyari">Çalıştırıcıya ulaşılamıyor; yeni çalıştırma başlatılamaz.</Uyari>}
      {yukHata && <Uyari tur="hata">{yukHata}</Uyari>}

      {/* Sade başlatma çubuğu */}
      <form onSubmit={calistir} className={kart}>
        <div className="flex flex-wrap items-center gap-3">
          <div className="yuzey-alt flex rounded-xl border p-1">
            {(["icerik", "analiz"] as const).map((t) => (
              <label
                key={t}
                className={`flex cursor-pointer items-center gap-1.5 rounded-lg px-3 py-1.5 text-sm font-semibold transition ${
                  tur === t ? "bg-white text-lacivert shadow-xs dark:bg-slate-800" : "text-slate-500"
                }`}
              >
                <input type="radio" name="tur" value={t} checked={tur === t} onChange={() => setTur(t)} className="sr-only" />
                {TUR_ADI[t]}
              </label>
            ))}
          </div>

          <input
            name="not"
            value={not}
            onChange={(e) => setNot(e.target.value)}
            placeholder="Konu veya kısa not (isteğe bağlı)"
            className={`${girdi} min-w-52 flex-1`}
          />

          <button type="submit" className={dugme} disabled={gonderiliyor}>
            <Simge ad="calistir" className="h-4 w-4" />
            {gonderiliyor ? "Başlatılıyor…" : "Başlat"}
          </button>
        </div>
        {sonuc && <Uyari tur={sonuc.tur}>{sonuc.metin}</Uyari>}
      </form>

      {/* Mobil kartlar */}
      <div className="flex flex-col gap-3 md:hidden">
        {liste.map((c) => (
          <Link
            key={c.calistirma_id}
            href={`/calistirmalar/${c.calistirma_id}`}
            className="yuzey rounded-2xl border p-4 shadow-xs"
            data-testid={`kart-${c.calistirma_id}`}
          >
            <div className="flex items-center justify-between gap-2">
              <span className="font-mono text-sm font-bold text-lacivert">{c.calistirma_id}</span>
              <DurumRozeti durum={gorunurCalistirmaDurumu(c)} />
            </div>
            <div className="mt-2 flex items-center justify-between text-xs text-slate-500">
              <TurEtiketi tur={c.tur} />
              <span>{zaman(c.baslangic)}</span>
            </div>
            <div className="mt-3">
              <Ilerleme adimlar={c.adimlar} genis />
            </div>
          </Link>
        ))}
        {veri && liste.length === 0 && <div className={`${kart} py-8 text-center text-sm text-slate-500`}>Henüz çalıştırma yok.</div>}
      </div>

      {/* Geniş ekran tablo */}
      <div className="yuzey hidden overflow-hidden rounded-2xl border shadow-xs md:block">
        <table className="w-full text-left text-sm">
          <thead className="yuzey-alt border-b text-xs font-semibold uppercase tracking-wide text-slate-500">
            <tr>
              <th className="px-5 py-3">Kimlik</th>
              <th className="px-3 py-3">Tür</th>
              <th className="px-3 py-3">Durum</th>
              <th className="px-3 py-3">İlerleme</th>
              <th className="px-3 py-3">Süre</th>
              <th className="px-5 py-3">Tarih</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {liste.map((c) => (
              <tr key={c.calistirma_id} className="transition hover:bg-slate-50/70" data-testid={`satir-${c.calistirma_id}`}>
                <td className="px-5 py-3 font-mono font-bold">
                  <Link className="text-lacivert hover:underline" href={`/calistirmalar/${c.calistirma_id}`}>
                    {c.calistirma_id}
                  </Link>
                </td>
                <td className="px-3 py-3">
                  <TurEtiketi tur={c.tur} />
                </td>
                <td className="px-3 py-3">
                  <DurumRozeti durum={gorunurCalistirmaDurumu(c)} />
                </td>
                <td className="px-3 py-3">
                  <Ilerleme adimlar={c.adimlar} />
                </td>
                <td className="px-3 py-3 font-mono text-xs text-slate-500">
                  {c.durum === "calisiyor" ? "sürüyor…" : sure(c.baslangic, c.bitis)}
                </td>
                <td className="px-5 py-3 text-xs tabular-nums text-slate-500">{zaman(c.baslangic)}</td>
              </tr>
            ))}
            {veri && liste.length === 0 && (
              <tr>
                <td colSpan={6} className="py-10 text-center text-slate-500">
                  Henüz çalıştırma yok.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
