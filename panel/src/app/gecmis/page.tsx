"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { api, Baslik, dugme, DURUMLAR, DurumRozeti, girdi, ikincilDugme, kart, Uyari, zaman } from "@/bilesenler/ortak";
import { Simge } from "@/bilesenler/simgeler";
import { YAYINLANABILIR, type OnayKaydi, type VideoDurumu } from "@/lib/tipler";

type Gorunum = OnayKaydi & { video_var: boolean; calistirma_id: string };

const FILTRELER: { deger: VideoDurumu | "hepsi"; ad: string }[] = [
  { deger: "hepsi", ad: "Tümü" },
  { deger: "bekliyor", ad: "Bekliyor" },
  { deger: "onaylandi", ad: "Onaylandı" },
  { deger: "yayinlandi", ad: "Yayınlandı" },
  { deger: "reddedildi", ad: "Reddedildi" },
  { deger: "yayin_hatasi", ad: "Hatalı" },
];

function YayinDugmesi({ v, sonuc }: { v: Gorunum; sonuc: (tur: "basari" | "hata", m: React.ReactNode) => void }) {
  const [gonderiliyor, setGonderiliyor] = useState(false);
  if (!YAYINLANABILIR.includes(v.durum)) return null;
  const ad = v.durum === "onaylandi" ? "Yayınla" : "Yeniden dene";
  async function gonder() {
    setGonderiliyor(true);
    try {
      const y = await api<{ calistirma_id: string }>("/api/yayinla", { method: "POST", body: JSON.stringify({ video_id: v.video_id }) });
      sonuc(
        "basari",
        <>
          Yayın başlatıldı:{" "}
          <Link className="font-semibold underline" href={`/calistirmalar/${y.calistirma_id}`}>
            {y.calistirma_id}
          </Link>
        </>,
      );
    } catch (e: any) {
      sonuc("hata", <>Yayın başlatılamadı: {e.message}</>);
    } finally {
      setGonderiliyor(false);
    }
  }
  return (
    <button className={dugme} onClick={gonder} disabled={gonderiliyor} data-testid={`yayin-${v.video_id}`}>
      <Simge ad={v.durum === "onaylandi" ? "yayin" : "yenile"} className="h-4 w-4" />
      {gonderiliyor ? "Gönderiliyor…" : ad}
    </button>
  );
}

export default function Gecmis() {
  const [videolar, setVideolar] = useState<Gorunum[] | null>(null);
  const [filtre, setFiltre] = useState<VideoDurumu | "hepsi">("hepsi");
  const [arama, setArama] = useState("");
  const [onizleme, setOnizleme] = useState<Gorunum | null>(null);
  const [hata, setHata] = useState<string | null>(null);
  const [sonuc, setSonuc] = useState<{ tur: "basari" | "hata"; m: React.ReactNode } | null>(null);
  const [vurgu, setVurgu] = useState<string | null>(null);

  const yukle = useCallback(async () => {
    try {
      const l = await api<{ videolar: Gorunum[] }>("/api/onay-listesi");
      setVideolar(l.videolar);
      setHata(null);
    } catch (e: any) {
      setHata(e.message);
    }
  }, []);

  useEffect(() => {
    setVurgu(new URLSearchParams(window.location.search).get("video"));
    yukle();
  }, [yukle]);

  const gorunen = (videolar ?? []).filter((v) => {
    if (filtre !== "hepsi" && v.durum !== filtre) return false;
    const q = arama.trim().toLowerCase();
    if (!q) return true;
    return v.baslik.toLowerCase().includes(q) || v.video_id.toLowerCase().includes(q) || v.etiketler.some((e) => e.toLowerCase().includes(q));
  });
  const sayi = (d: string) => (videolar ?? []).filter((v) => d === "hepsi" || v.durum === d).length;

  return (
    <div className="space-y-5">
      <Baslik>Videolar</Baslik>
      {hata && <Uyari tur="hata">{hata}</Uyari>}
      {sonuc && <Uyari tur={sonuc.tur}>{sonuc.m}</Uyari>}

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-1.5" role="tablist">
          {FILTRELER.map((f) => (
            <button
              key={f.deger}
              role="tab"
              aria-selected={filtre === f.deger}
              onClick={() => setFiltre(f.deger)}
              className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-semibold transition ${
                filtre === f.deger ? "border-lacivert bg-lacivert text-white" : "yuzey text-slate-600 hover:bg-slate-50"
              }`}
              data-testid={`filtre-${f.deger}`}
            >
              {f.deger !== "hepsi" && <span className={`h-1.5 w-1.5 rounded-full ${DURUMLAR[f.deger][2]}`} aria-hidden />}
              {f.ad}
              <span className="opacity-70">{sayi(f.deger)}</span>
            </button>
          ))}
        </div>

        <input
          value={arama}
          onChange={(e) => setArama(e.target.value)}
          placeholder="Video ara…"
          className={`${girdi} w-full py-1.5 text-xs sm:w-56`}
        />
      </div>

      <div className="flex flex-col gap-3" data-testid="video-listesi">
        {gorunen.map((v) => (
          <article
            key={v.video_id}
            className={`yuzey rounded-2xl border p-5 shadow-xs ${vurgu === v.video_id ? "ring-2 ring-amber" : ""}`}
            data-testid={`gecmis-${v.video_id}`}
          >
            <div className="flex flex-wrap items-start gap-4">
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2 text-xs text-slate-400">
                  <DurumRozeti durum={v.durum} />
                  <span>{zaman(v.olusturma_zamani)}</span>
                  {v.karar && <span>· {v.karar.karar_veren}</span>}
                </div>
                <h2 className="mt-2 text-base font-bold text-slate-900">{v.baslik}</h2>
                <p className="mt-1 text-sm text-slate-600">{v.aciklama_metni}</p>
                <div className="mt-2 flex flex-wrap gap-1">
                  {v.etiketler.map((e) => (
                    <span key={e} className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] text-slate-600">
                      {e}
                    </span>
                  ))}
                </div>
              </div>

              <div className="flex items-center gap-2">
                {v.video_var && (
                  <button type="button" onClick={() => setOnizleme(v)} className={ikincilDugme}>
                    <Simge ad="video" className="h-4 w-4" />
                    İzle
                  </button>
                )}
                <YayinDugmesi
                  v={v}
                  sonuc={(tur, m) => {
                    setSonuc({ tur, m });
                    yukle();
                  }}
                />
              </div>
            </div>

            {v.karar?.not && (
              <p className="mt-3 text-xs italic text-slate-500" data-testid="karar-notu">
                “{v.karar.not}”
              </p>
            )}
            {v.yayin && (
              <p className="mt-3 text-xs text-slate-500">
                Instagram:{" "}
                {v.yayin.permalink ? (
                  <a className="font-semibold text-lacivert underline" href={v.yayin.permalink} target="_blank" rel="noreferrer" data-testid="permalink">
                    {v.yayin.permalink}
                  </a>
                ) : (
                  <span className="font-mono">{v.yayin.medya_id}</span>
                )}
              </p>
            )}
            {v.hata && (
              <p className="mt-3 rounded-lg bg-rose-50 px-3 py-1.5 text-xs text-rose-700 dark:bg-rose-500/15 dark:text-rose-300" data-testid="yayin-hatasi">
                {v.hata.mesaj}
              </p>
            )}
            {!v.video_var && (
              <p className="mt-3 text-xs text-amber-700 dark:text-amber-300" data-testid="video-yok">
                Video dosyası bulunamadı.
              </p>
            )}
          </article>
        ))}
        {videolar && gorunen.length === 0 && <div className={`${kart} py-10 text-center text-sm text-slate-500`}>Video bulunamadı.</div>}
      </div>

      {onizleme && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 p-4 backdrop-blur-xs"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) setOnizleme(null);
          }}
        >
          <div className="yuzey flex w-full max-w-sm flex-col gap-3 rounded-2xl border p-4 shadow-2xl">
            <div className="flex items-center justify-between gap-2">
              <h3 className="truncate text-sm font-bold text-slate-900">{onizleme.baslik}</h3>
              <button type="button" onClick={() => setOnizleme(null)} className="rounded-lg p-1 text-slate-400 hover:bg-slate-100">
                <Simge ad="carpi" className="h-4 w-4" />
              </button>
            </div>
            <video
              controls
              autoPlay
              className="mx-auto aspect-[9/16] max-h-[68vh] rounded-2xl bg-black"
              src={`/api/video/${encodeURIComponent(onizleme.video_id)}`}
            />
          </div>
        </div>
      )}
    </div>
  );
}
