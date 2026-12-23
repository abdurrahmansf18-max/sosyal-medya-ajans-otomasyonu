"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import { api, Baslik, dugme, DURUMLAR, DurumRozeti, girdi, ikincilDugme, kart, Uyari, zaman } from "@/bilesenler/ortak";
import { Simge } from "@/bilesenler/simgeler";
import { donemIcindeMi, sayfala, type DonemFiltresi } from "@/lib/liste";
import { kararVerenAdi, YAYINLANABILIR, type OnayKaydi, type VideoDurumu } from "@/lib/tipler";

type Gorunum = OnayKaydi & { video_var: boolean; calistirma_id: string };

const SAYFA_BOYUTU = 12;

const FILTRELER: { deger: VideoDurumu | "hepsi"; ad: string }[] = [
  { deger: "hepsi", ad: "Tümü" },
  { deger: "bekliyor", ad: "Bekliyor" },
  { deger: "onaylandi", ad: "Onaylandı" },
  { deger: "yayinlandi", ad: "Yayınlandı" },
  { deger: "reddedildi", ad: "Reddedildi" },
  { deger: "yayin_hatasi", ad: "Hatalı" },
];

const DONEMLER: { deger: DonemFiltresi; ad: string }[] = [
  { deger: "hepsi", ad: "Tüm zamanlar" },
  { deger: "bugun", ad: "Bugün" },
  { deger: "son7gun", ad: "Son 7 gün" },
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
    <button className={`${dugme} px-3 py-1.5 text-xs`} onClick={gonder} disabled={gonderiliyor} data-testid={`yayin-${v.video_id}`}>
      <Simge ad={v.durum === "onaylandi" ? "yayin" : "yenile"} className="h-3.5 w-3.5" />
      {gonderiliyor ? "Gönderiliyor…" : ad}
    </button>
  );
}

export default function Gecmis() {
  const [videolar, setVideolar] = useState<Gorunum[] | null>(null);
  const [filtre, setFiltre] = useState<VideoDurumu | "hepsi">("hepsi");
  const [donem, setDonem] = useState<DonemFiltresi>("hepsi");
  const [arama, setArama] = useState("");
  const [sayfa, setSayfa] = useState(1);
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

  const donemli = useMemo(
    () => (videolar ?? []).filter((v) => donemIcindeMi(v.olusturma_zamani, donem)),
    [videolar, donem],
  );

  const gorunen = useMemo(() => {
    const q = arama.trim().toLowerCase();
    return donemli.filter((v) => {
      if (filtre !== "hepsi" && v.durum !== filtre) return false;
      if (!q) return true;
      return (
        v.baslik.toLowerCase().includes(q) ||
        v.video_id.toLowerCase().includes(q) ||
        v.etiketler.some((e) => e.toLowerCase().includes(q))
      );
    });
  }, [donemli, filtre, arama]);

  // ?video=<id> ile gelindiyse ilgili videonun sayfasına otomatik geç
  useEffect(() => {
    if (!vurgu || gorunen.length === 0) return;
    const idx = gorunen.findIndex((v) => v.video_id === vurgu);
    if (idx >= 0) setSayfa(Math.floor(idx / SAYFA_BOYUTU) + 1);
  }, [vurgu, gorunen]);

  const sayfaVerisi = useMemo(() => sayfala(gorunen, sayfa, SAYFA_BOYUTU), [gorunen, sayfa]);
  const sayi = (d: string) => donemli.filter((v) => d === "hepsi" || v.durum === d).length;

  return (
    <div className="space-y-5">
      <Baslik
        alt="Üretilen tüm videolar; dönem, durum ve sayfalamayla kalabalıklaşmadan takip edilir."
        sag={
          videolar && (
            <span className="text-xs font-semibold tabular-nums text-slate-500">
              {sayfaVerisi.toplam > 0
                ? `${sayfaVerisi.baslangic}–${sayfaVerisi.bitis} / ${sayfaVerisi.toplam} video`
                : "0 video"}
            </span>
          )
        }
      >
        Videolar
      </Baslik>
      {hata && <Uyari tur="hata">{hata}</Uyari>}
      {sonuc && <Uyari tur={sonuc.tur}>{sonuc.m}</Uyari>}

      {/* Durum sekmeleri, dönem ve arama */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-1.5" role="tablist">
          {FILTRELER.map((f) => (
            <button
              key={f.deger}
              role="tab"
              aria-selected={filtre === f.deger}
              onClick={() => {
                setFiltre(f.deger);
                setSayfa(1);
              }}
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

        <div className="flex flex-wrap items-center gap-2">
          <div className="yuzey-alt flex rounded-full border p-0.5 text-xs" role="group" aria-label="Dönem süzgeci">
            {DONEMLER.map((d) => (
              <button
                key={d.deger}
                type="button"
                onClick={() => {
                  setDonem(d.deger);
                  setSayfa(1);
                }}
                className={`rounded-full px-2.5 py-0.5 font-semibold transition ${
                  donem === d.deger ? "bg-white text-slate-900 shadow-xs dark:bg-slate-800 dark:text-white" : "text-slate-500"
                }`}
                data-testid={`donem-${d.deger}`}
              >
                {d.ad}
              </button>
            ))}
          </div>

          <input
            value={arama}
            onChange={(e) => {
              setArama(e.target.value);
              setSayfa(1);
            }}
            placeholder="Video veya etiket ara…"
            className={`${girdi} w-full py-1.5 text-xs sm:w-52`}
          />
        </div>
      </div>

      {/* 2 sütunlu kompakt kart ızgarası */}
      {videolar && sayfaVerisi.ogeler.length === 0 ? (
        <div className={`${kart} py-10 text-center text-sm text-slate-500`}>Video bulunamadı.</div>
      ) : (
        <div className="grid gap-4 md:grid-cols-2" data-testid="video-listesi">
          {sayfaVerisi.ogeler.map((v) => {
            const gorunenEtiketler = v.etiketler.slice(0, 4);
            const fazlaEtiket = v.etiketler.length - gorunenEtiketler.length;
            return (
              <article
                key={v.video_id}
                className={`yuzey flex flex-col gap-3 rounded-2xl border p-4 shadow-xs transition hover:shadow-sm ${
                  vurgu === v.video_id ? "ring-2 ring-amber" : ""
                }`}
                data-testid={`gecmis-${v.video_id}`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-400">
                  <div className="flex flex-wrap items-center gap-2">
                    <DurumRozeti durum={v.durum} />
                    {v.karar && <span>{kararVerenAdi(v.karar.karar_veren)}</span>}
                  </div>
                  <span className="tabular-nums">{zaman(v.olusturma_zamani)}</span>
                </div>

                <div>
                  <h2 className="text-sm font-bold leading-snug text-slate-900">{v.baslik}</h2>
                  <p className="mt-1 line-clamp-2 text-xs leading-relaxed text-slate-600">{v.aciklama_metni}</p>
                </div>

                {gorunenEtiketler.length > 0 && (
                  <div className="flex flex-wrap gap-1">
                    {gorunenEtiketler.map((e) => (
                      <span key={e} className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                        {e}
                      </span>
                    ))}
                    {fazlaEtiket > 0 && (
                      <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] text-slate-400 dark:bg-slate-800">
                        +{fazlaEtiket}
                      </span>
                    )}
                  </div>
                )}

                {v.karar?.not && (
                  <p className="text-xs italic text-slate-500" data-testid="karar-notu">
                    “{v.karar.not}”
                  </p>
                )}
                {v.hata && (
                  <p className="rounded-lg bg-rose-50 px-3 py-1.5 text-xs text-rose-700 dark:bg-rose-500/15 dark:text-rose-300" data-testid="yayin-hatasi">
                    {v.hata.mesaj}
                  </p>
                )}
                {!v.video_var && (
                  <p className="text-xs text-amber-700 dark:text-amber-300" data-testid="video-yok">
                    Video dosyası bulunamadı.
                  </p>
                )}

                <div className="mt-auto flex flex-wrap items-center justify-between gap-2 border-t pt-3">
                  <div className="min-w-0 text-xs text-slate-500">
                    {v.yayin ? (
                      v.yayin.permalink ? (
                        <a
                          className="inline-flex items-center gap-1 font-semibold text-lacivert hover:underline"
                          href={v.yayin.permalink}
                          target="_blank"
                          rel="noreferrer"
                          data-testid="permalink"
                        >
                          Instagram&apos;da aç
                          <Simge ad="disari" className="h-3 w-3" />
                        </a>
                      ) : (
                        <span className="font-mono text-[11px] text-slate-400">{v.yayin.medya_id}</span>
                      )
                    ) : (
                      <span className="font-mono text-[11px] text-slate-400">{v.video_id}</span>
                    )}
                  </div>

                  <div className="flex items-center gap-2">
                    {v.video_var && (
                      <button type="button" onClick={() => setOnizleme(v)} className={`${ikincilDugme} px-3 py-1.5 text-xs`}>
                        <Simge ad="video" className="h-3.5 w-3.5" />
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
              </article>
            );
          })}
        </div>
      )}

      {/* Sayfalama */}
      {sayfaVerisi.toplamSayfa > 1 && (
        <nav aria-label="Sayfalama" className="flex flex-wrap items-center justify-between gap-3 pt-1" data-testid="sayfalama">
          <span className="text-xs text-slate-500">
            Sayfa <strong>{sayfaVerisi.sayfa}</strong> / {sayfaVerisi.toplamSayfa}
          </span>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              disabled={sayfaVerisi.sayfa <= 1}
              onClick={() => setSayfa((s) => Math.max(1, s - 1))}
              className={`${ikincilDugme} px-3 py-1.5 text-xs`}
            >
              Önceki
            </button>
            <button
              type="button"
              disabled={sayfaVerisi.sayfa >= sayfaVerisi.toplamSayfa}
              onClick={() => setSayfa((s) => Math.min(sayfaVerisi.toplamSayfa, s + 1))}
              className={`${ikincilDugme} px-3 py-1.5 text-xs`}
            >
              Sonraki
            </button>
          </div>
        </nav>
      )}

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
