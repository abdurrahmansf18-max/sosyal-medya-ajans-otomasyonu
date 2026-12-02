"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { api, Baslik, dugme, DurumRozeti, girdi, Ilerleme, IstatistikKarti, kart, TUR_ADI, TurEtiketi, Uyari, zaman } from "@/bilesenler/ortak";
import { Simge } from "@/bilesenler/simgeler";
import type { CalistirmaDurumu } from "@/lib/tipler";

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
      const y = await api<{ calistirma_id: string }>("/api/calistir", { method: "POST", body: JSON.stringify({ tur, ...(not.trim() ? { not } : {}) }) });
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
  const say = (d: string) => liste.filter((c) => c.durum === d).length;
  const erisilebilir = veri?.calistirici.erisilebilir;

  return (
    <div>
      <Baslik
        alt="Çalıştırmaları başlatın ve durumlarını izleyin. Liste birkaç saniyede bir kendiliğinden yenilenir."
        sag={
          veri && (
            <span
              className={`inline-flex items-center gap-2 rounded-full px-3 py-1 text-xs font-semibold ring-1 ring-inset ${
                erisilebilir ? "bg-emerald-50 text-emerald-800 ring-emerald-200" : "bg-rose-50 text-rose-800 ring-rose-200"
              }`}
              title={veri.calistirici.adres}
            >
              <Simge ad="sunucu" className="h-3.5 w-3.5" />
              Çalıştırıcı {erisilebilir ? "bağlı" : "yok"}
            </span>
          )
        }
      >
        Çalıştırmalar
      </Baslik>

      <div className="mb-6 grid grid-cols-2 gap-4 md:grid-cols-4">
        <IstatistikKarti ad="Toplam" deger={liste.length} simge="gecmis" renk="bg-lacivert/10 text-lacivert" />
        <IstatistikKarti ad="Çalışıyor" deger={say("calisiyor")} simge="calistir" renk="bg-amber-50 text-amber-700" />
        <IstatistikKarti ad="Onay bekliyor" deger={say("onay_bekliyor")} simge="onay" renk="bg-violet-50 text-violet-700" />
        <IstatistikKarti ad="Hata" deger={say("hata")} simge="uyari" renk="bg-rose-50 text-rose-700" />
      </div>

      {veri && !erisilebilir && (
        <Uyari tur="uyari">
          <strong>Çalıştırıcıya ulaşılamıyor</strong> ({veri.calistirici.adres ?? "adres yok"}). Liste veri klasöründen gösteriliyor; yeni
          çalıştırma başlatılamaz.
        </Uyari>
      )}
      {yukHata && <Uyari tur="hata">Liste alınamadı: {yukHata}</Uyari>}

      <form onSubmit={calistir} className={`${kart} mb-6`}>
        <h2 className="mb-3 flex items-center gap-2 font-semibold text-slate-800">
          <Simge ad="calistir" className="h-4 w-4 text-amber" /> Yeni çalıştırma
        </h2>
        <div className="flex flex-wrap items-end gap-4">
          <fieldset>
            <legend className="mb-1 text-xs font-semibold uppercase tracking-wide text-slate-500">Tür</legend>
            <div className="flex rounded-lg border border-slate-300 bg-slate-50 p-1">
              {(["icerik", "analiz"] as const).map((t) => (
                <label
                  key={t}
                  className={`flex cursor-pointer items-center gap-1.5 rounded-md px-3 py-1.5 text-sm font-semibold transition ${
                    tur === t ? "bg-white text-lacivert shadow-sm" : "text-slate-500 hover:text-slate-700"
                  }`}
                >
                  <input type="radio" name="tur" value={t} checked={tur === t} onChange={() => setTur(t)} className="accent-lacivert" />
                  {TUR_ADI[t]}
                </label>
              ))}
            </div>
          </fieldset>
          <label className="flex w-full flex-col sm:min-w-64 sm:flex-1">
            <span className="mb-1 text-xs font-semibold uppercase tracking-wide text-slate-500">Not (isteğe bağlı)</span>
            <input name="not" value={not} onChange={(e) => setNot(e.target.value)} placeholder="ör. Bugün robotik konusu olsun" className={girdi} />
          </label>
          <button type="submit" className={`${dugme} w-full sm:w-auto`} disabled={gonderiliyor}>
            <Simge ad="calistir" className="h-4 w-4" />
            {gonderiliyor ? "Başlatılıyor…" : "Çalıştır"}
          </button>
        </div>
        {sonuc && <Uyari tur={sonuc.tur}>{sonuc.metin}</Uyari>}
      </form>

      {/* Telefon: kart listesi */}
      <div className="flex flex-col gap-3 md:hidden">
        {liste.map((c) => (
          <Link
            key={c.calistirma_id}
            href={`/calistirmalar/${c.calistirma_id}`}
            className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm transition active:bg-amber-50/40"
            data-testid={`kart-${c.calistirma_id}`}
          >
            <div className="flex items-center justify-between gap-2">
              <span className="font-mono font-semibold text-lacivert">{c.calistirma_id}</span>
              <DurumRozeti durum={c.durum} />
            </div>
            <div className="mt-2 flex items-center justify-between gap-2 text-sm">
              <TurEtiketi tur={c.tur} />
              <span className="tabular-nums text-xs text-slate-500">{zaman(c.baslangic)}</span>
            </div>
            <div className="mt-3">
              <Ilerleme adimlar={c.adimlar} genis />
            </div>
            {c.video_id && <div className="mt-2 font-mono text-xs text-slate-500">{c.video_id}</div>}
          </Link>
        ))}
        {veri && liste.length === 0 && <div className={`${kart} text-center text-slate-500`}>Henüz çalıştırma yok.</div>}
      </div>

      {/* Geniş ekran: tablo */}
      <div className="hidden overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm md:block">
        <table className="w-full text-left text-sm">
          <thead className="bg-slate-50 text-xs font-semibold uppercase tracking-wide text-slate-500">
            <tr>
              <th className="px-5 py-3">Kimlik</th>
              <th className="px-3 py-3">Tür</th>
              <th className="px-3 py-3">Durum</th>
              <th className="px-3 py-3">İlerleme</th>
              <th className="px-3 py-3">Başlangıç</th>
              <th className="px-3 py-3">Bitiş</th>
              <th className="px-5 py-3">Video</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {liste.map((c) => (
              <tr key={c.calistirma_id} className="transition hover:bg-amber-50/40" data-testid={`satir-${c.calistirma_id}`}>
                <td className="px-5 py-3 font-mono font-semibold">
                  <Link className="text-lacivert hover:underline" href={`/calistirmalar/${c.calistirma_id}`}>
                    {c.calistirma_id}
                  </Link>
                </td>
                <td className="px-3 py-3">
                  <TurEtiketi tur={c.tur} />
                </td>
                <td className="px-3 py-3">
                  <DurumRozeti durum={c.durum} />
                </td>
                <td className="px-3 py-3">
                  <Ilerleme adimlar={c.adimlar} />
                </td>
                <td className="px-3 py-3 tabular-nums text-slate-600">{zaman(c.baslangic)}</td>
                <td className="px-3 py-3 tabular-nums text-slate-600">{zaman(c.bitis)}</td>
                <td className="px-5 py-3 font-mono text-xs text-slate-500">{c.video_id ?? "—"}</td>
              </tr>
            ))}
            {veri && liste.length === 0 && (
              <tr>
                <td colSpan={7} className="py-10 text-center text-slate-500">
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
