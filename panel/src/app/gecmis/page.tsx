"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { api, Baslik, dugme, DURUMLAR, DurumRozeti, girdi, ikincilDugme, kart, TurEtiketi, Uyari, zaman } from "@/bilesenler/ortak";
import { Simge } from "@/bilesenler/simgeler";
import type { SistemOzeti } from "@/lib/sistem";
import { YAYINLANABILIR, type CalistirmaDurumu, type OnayKaydi, type VideoDurumu } from "@/lib/tipler";

type Gorunum = OnayKaydi & { video_var: boolean; calistirma_id: string };

const FILTRELER: { deger: VideoDurumu | "hepsi"; ad: string }[] = [
  { deger: "hepsi", ad: "Tümü" },
  { deger: "bekliyor", ad: "Bekliyor" },
  { deger: "onaylandi", ad: "Onaylandı" },
  { deger: "reddedildi", ad: "Reddedildi" },
  { deger: "yayinlandi", ad: "Yayınlandı" },
  { deger: "yayin_hatasi", ad: "Yayın hatası" },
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
          {v.video_id} için yayın çalıştırması başlatıldı:{" "}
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
  const [calistirmalar, setCalistirmalar] = useState<CalistirmaDurumu[]>([]);
  const [ozet, setOzet] = useState<SistemOzeti | null>(null);
  const [filtre, setFiltre] = useState<VideoDurumu | "hepsi">("hepsi");
  const [arama, setArama] = useState("");
  const [onizleme, setOnizleme] = useState<Gorunum | null>(null);
  const [hata, setHata] = useState<string | null>(null);
  const [sonuc, setSonuc] = useState<{ tur: "basari" | "hata"; m: React.ReactNode } | null>(null);
  const [vurgu, setVurgu] = useState<string | null>(null);

  const yukle = useCallback(async () => {
    try {
      const [l, c, s] = await Promise.all([
        api<{ videolar: Gorunum[] }>("/api/onay-listesi"),
        api<{ liste: CalistirmaDurumu[] }>("/api/calistirmalar"),
        api<SistemOzeti>("/api/sistem").catch(() => null),
      ]);
      setVideolar(l.videolar);
      setCalistirmalar(c.liste);
      if (s) setOzet(s);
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
    return (
      v.video_id.toLowerCase().includes(q) ||
      v.baslik.toLowerCase().includes(q) ||
      v.aciklama_metni.toLowerCase().includes(q) ||
      v.etiketler.some((e) => e.toLowerCase().includes(q))
    );
  });
  const sayi = (d: string) => (videolar ?? []).filter((v) => d === "hepsi" || v.durum === d).length;
  const gercekMod = ozet?.ayarlar_ozeti.instagram_mod === "gercek";

  return (
    <div className="space-y-6">
      <Baslik
        alt="Onay listesindeki bütün videoları arayın, önizleyin ve onaylı videoları (Claude kotası gerektirmeden, n8n üzerinden) Instagram'a yayınlayın."
        sag={
          ozet && (
            <span
              className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-semibold ring-1 ring-inset ${
                gercekMod
                  ? "bg-emerald-50 text-emerald-800 ring-emerald-200 dark:bg-emerald-500/15 dark:text-emerald-300 dark:ring-emerald-500/30"
                  : "bg-slate-100 text-slate-600 ring-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:ring-slate-700"
              }`}
            >
              <Simge ad="yayin" className="h-3.5 w-3.5" />
              Yayın modu: {gercekMod ? "Gerçek Instagram" : "Sahte (Test)"}
            </span>
          )
        }
      >
        Geçmiş ve Yayın
      </Baslik>

      {hata && <Uyari tur="hata">{hata}</Uyari>}
      {sonuc && <Uyari tur={sonuc.tur}>{sonuc.m}</Uyari>}

      {/* Filtre & arama */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="-mx-4 flex gap-1.5 overflow-x-auto px-4 pb-1 sm:mx-0 sm:flex-wrap sm:px-0" role="tablist">
          {FILTRELER.map((f) => (
            <button
              key={f.deger}
              role="tab"
              aria-selected={filtre === f.deger}
              onClick={() => setFiltre(f.deger)}
              className={`inline-flex shrink-0 items-center gap-2 rounded-full border px-3 py-1.5 text-xs font-semibold shadow-xs transition ${
                filtre === f.deger
                  ? "border-lacivert bg-lacivert text-white"
                  : "yuzey text-slate-700 hover:bg-slate-50"
              }`}
              data-testid={`filtre-${f.deger}`}
            >
              {f.deger !== "hepsi" && <span className={`h-2 w-2 rounded-full ${DURUMLAR[f.deger][2]}`} aria-hidden />}
              {f.ad}
              <span className={`rounded-full px-1.5 text-[11px] ${filtre === f.deger ? "bg-white/20" : "bg-slate-100 text-slate-500"}`}>
                {sayi(f.deger)}
              </span>
            </button>
          ))}
        </div>

        <div className="relative w-full sm:w-64">
          <Simge ad="ara" className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            value={arama}
            onChange={(e) => setArama(e.target.value)}
            placeholder="Başlık, etiket veya video ID…"
            className={`${girdi} w-full pl-9 text-xs`}
          />
        </div>
      </div>

      {/* Video arşivi */}
      <div className="flex flex-col gap-3.5" data-testid="video-listesi">
        {gorunen.map((v) => (
          <article
            key={v.video_id}
            className={`yuzey rounded-2xl border border-l-4 p-4 shadow-xs transition hover:shadow-sm sm:p-5 ${DURUMLAR[v.durum]?.[3] ?? ""} ${vurgu === v.video_id ? "ring-2 ring-amber" : ""}`}
            data-testid={`gecmis-${v.video_id}`}
          >
            <div className="flex flex-wrap items-start gap-4">
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <DurumRozeti durum={v.durum} />
                  <span className="font-mono text-xs font-semibold text-slate-500">{v.video_id}</span>
                  <Link className="inline-flex items-center gap-1 text-xs font-semibold text-lacivert hover:underline" href={`/calistirmalar/${v.calistirma_id}`}>
                    <Simge ad="calistir" className="h-3 w-3" />
                    çalıştırma {v.calistirma_id}
                  </Link>
                </div>
                <h2 className="mt-2 text-lg font-bold text-slate-900">{v.baslik}</h2>
                <p className="mt-1 text-sm leading-relaxed text-slate-600">{v.aciklama_metni}</p>
                <div className="mt-2.5 flex flex-wrap gap-1.5">
                  {v.etiketler.map((e) => (
                    <span key={e} className="rounded-full bg-lacivert/10 px-2.5 py-0.5 text-xs font-semibold text-lacivert">
                      {e}
                    </span>
                  ))}
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {v.video_var && (
                  <button type="button" onClick={() => setOnizleme(v)} className={ikincilDugme}>
                    <Simge ad="video" className="h-4 w-4 text-lacivert" />
                    Önizle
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

            <dl className="mt-4 grid gap-x-6 gap-y-1.5 border-t pt-3 text-xs sm:grid-cols-2 lg:grid-cols-3">
              <div>
                <dt className="inline text-slate-500">Onaya sunuldu: </dt>
                <dd className="inline font-medium">{zaman(v.olusturma_zamani)}</dd>
              </div>
              {v.karar && (
                <>
                  <div>
                    <dt className="inline text-slate-500">Karar veren: </dt>
                    <dd className="inline font-bold">{v.karar.karar_veren}</dd>
                  </div>
                  <div>
                    <dt className="inline text-slate-500">Karar zamanı: </dt>
                    <dd className="inline">{zaman(v.karar.zaman)}</dd>
                  </div>
                  {v.karar.not && (
                    <div className="sm:col-span-2 lg:col-span-3" data-testid="karar-notu">
                      <dt className="inline text-slate-500">Not: </dt>
                      <dd className="inline italic">“{v.karar.not}”</dd>
                    </div>
                  )}
                </>
              )}
              {v.yayin && (
                <div className="sm:col-span-2 lg:col-span-3">
                  <dt className="inline text-slate-500">Instagram: </dt>
                  <dd className="inline">
                    {v.yayin.permalink ? (
                      <a className="font-semibold text-lacivert underline" href={v.yayin.permalink} target="_blank" rel="noreferrer" data-testid="permalink">
                        {v.yayin.permalink}
                      </a>
                    ) : (
                      <span className="font-mono">{v.yayin.medya_id}</span>
                    )}{" "}
                    · {zaman(v.yayin.zaman)}
                  </dd>
                </div>
              )}
              {v.hata && (
                <div className="rounded-lg bg-rose-50 px-2.5 py-1.5 text-rose-800 dark:bg-rose-500/15 dark:text-rose-200 sm:col-span-2 lg:col-span-3" data-testid="yayin-hatasi">
                  <dt className="inline font-bold">Yayın hatası ({v.hata.kod}): </dt>
                  <dd className="inline">{v.hata.mesaj}</dd>
                </div>
              )}
            </dl>

            {!v.video_var && (
              <div className="mt-3 inline-flex items-center gap-1.5 rounded-lg bg-amber-50 px-2.5 py-1 text-xs text-amber-800 dark:bg-amber-500/15 dark:text-amber-300" data-testid="video-yok">
                <Simge ad="uyari" className="h-3.5 w-3.5" />
                Video bulunamadı ({v.calistirma_klasoru}/{v.video_dosyasi})
              </div>
            )}
          </article>
        ))}
        {videolar && gorunen.length === 0 && <div className={`${kart} py-8 text-center text-slate-500`}>Bu durumda video yok.</div>}
      </div>

      {/* Geçmiş çalıştırmalar */}
      <section className="pt-4">
        <h2 className="mb-3 text-base font-bold text-slate-900">Geçmiş Çalıştırmalar</h2>
        <div className={kart}>
          <ul className="divide-y divide-slate-100 text-sm">
            {calistirmalar.map((c) => (
              <li key={c.calistirma_id} className="flex flex-wrap items-center gap-x-4 gap-y-1 py-2.5">
                <Link className="w-28 font-mono text-xs font-bold text-lacivert hover:underline" href={`/calistirmalar/${c.calistirma_id}`}>
                  {c.calistirma_id}
                </Link>
                <span className="w-24 text-xs">
                  <TurEtiketi tur={c.tur} />
                </span>
                <DurumRozeti durum={c.durum} />
                <span className="tabular-nums text-xs text-slate-500 sm:ml-auto">{zaman(c.baslangic)}</span>
              </li>
            ))}
            {calistirmalar.length === 0 && <li className="py-3 text-center text-slate-500">Çalıştırma yok.</li>}
          </ul>
        </div>
      </section>

      {/* 9:16 Video Önizleme Modalı */}
      {onizleme && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 p-4 backdrop-blur-xs"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) setOnizleme(null);
          }}
          role="dialog"
          aria-modal="true"
          aria-label={onizleme.baslik}
        >
          <div className="yuzey flex w-full max-w-md flex-col gap-3 rounded-2xl border p-4 shadow-2xl">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <span className="font-mono text-xs text-slate-500">{onizleme.video_id}</span>
                <h3 className="truncate text-sm font-bold text-slate-900">{onizleme.baslik}</h3>
              </div>
              <button type="button" onClick={() => setOnizleme(null)} className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700">
                <Simge ad="carpi" className="h-4 w-4" />
              </button>
            </div>
            <video
              controls
              autoPlay
              className="mx-auto aspect-[9/16] max-h-[68vh] rounded-2xl bg-black shadow-lg"
              src={`/api/video/${encodeURIComponent(onizleme.video_id)}`}
            />
          </div>
        </div>
      )}
    </div>
  );
}
