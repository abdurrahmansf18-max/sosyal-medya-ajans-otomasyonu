"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { api, Baslik, dugme, DurumRozeti, ikincilDugme, kart, Uyari, zaman } from "@/bilesenler/ortak";
import { Simge } from "@/bilesenler/simgeler";
import type { SistemOzeti } from "@/lib/sistem";
import { YAYINLANABILIR, type OnayKaydi } from "@/lib/tipler";

type VideoGorunum = OnayKaydi & { video_var: boolean; calistirma_id: string };

export default function OzetSayfasi() {
  const [ozet, setOzet] = useState<SistemOzeti | null>(null);
  const [videolar, setVideolar] = useState<VideoGorunum[]>([]);
  const [onizleme, setOnizleme] = useState<VideoGorunum | null>(null);
  const [hata, setHata] = useState<string | null>(null);

  const yukle = useCallback(async () => {
    try {
      const [s, v] = await Promise.all([
        api<SistemOzeti>("/api/sistem"),
        api<{ videolar: VideoGorunum[] }>("/api/onay-listesi"),
      ]);
      setOzet(s);
      setVideolar(v.videolar.slice(0, 5));
      setHata(null);
    } catch (e: any) {
      setHata(e.message);
    }
  }, []);

  useEffect(() => {
    yukle();
    const t = setInterval(yukle, 10_000);
    return () => clearInterval(t);
  }, [yukle]);

  const gercekYayin = ozet?.ayarlar_ozeti.instagram_mod === "gercek";
  const aktif = ozet?.sayilar.aktif_calistirma ?? 0;
  const bekleyen = ozet?.sayilar.onay_bekleyen ?? 0;
  const hazir = ozet?.sayilar.yayina_hazir ?? 0;
  const yayinHatasi = ozet?.sayilar.yayin_hatasi ?? 0;

  return (
    <div className="space-y-6">
      <Baslik
        sag={
          <>
            <Link href="/canli" className={ikincilDugme}>
              <Simge ad="kivilcim" className="h-4 w-4 text-amber" />
              Canlı Akış
            </Link>
            <Link href="/calistirmalar" className={dugme}>
              <Simge ad="calistir" className="h-4 w-4" />
              Yeni Video
            </Link>
          </>
        }
      >
        Özet
      </Baslik>

      {hata && <Uyari tur="hata">{hata}</Uyari>}

      {/* 3 sade özet kartı */}
      <div className="grid gap-4 sm:grid-cols-3">
        <Link href="/onay" className="yuzey group flex items-center justify-between rounded-2xl border p-5 shadow-xs transition hover:border-amber/60">
          <div>
            <div className="text-xs font-semibold text-slate-500">Onay Bekleyen</div>
            <div className="mt-1 text-3xl font-bold tabular-nums text-slate-900">{ozet ? bekleyen : "—"}</div>
          </div>
          <span className="grid h-11 w-11 place-items-center rounded-xl bg-violet-50 text-violet-600 dark:bg-violet-500/15 dark:text-violet-300">
            <Simge ad="onay" className="h-5 w-5" />
          </span>
        </Link>

        <Link href="/gecmis" className="yuzey group flex items-center justify-between rounded-2xl border p-5 shadow-xs transition hover:border-emerald-400/60">
          <div>
            <div className="text-xs font-semibold text-slate-500">Yayına Hazır · Yayında</div>
            <div className="mt-1 text-3xl font-bold tabular-nums text-slate-900">
              {ozet ? `${hazir} · ${ozet.sayilar.yayinlandi}` : "—"}
            </div>
          </div>
          <span className="grid h-11 w-11 place-items-center rounded-xl bg-emerald-50 text-emerald-600 dark:bg-emerald-500/15 dark:text-emerald-300">
            <Simge ad="yayin" className="h-5 w-5" />
          </span>
        </Link>

        <Link href="/canli" className="yuzey group flex items-center justify-between rounded-2xl border p-5 shadow-xs transition hover:border-sky-400/60">
          <div>
            <div className="text-xs font-semibold text-slate-500">Sistem</div>
            <div className="mt-1 flex items-center gap-2 text-lg font-bold text-slate-900">
              <span className={`h-2.5 w-2.5 rounded-full ${aktif > 0 ? "animate-pulse bg-amber" : "bg-emerald-500"}`} />
              {aktif > 0 ? "Çalışıyor" : "Hazır"}
              <span className="font-mono text-xs font-normal text-slate-400">
                {ozet ? `${ozet.sayilar.saglikli_servis}/${ozet.sayilar.toplam_servis}` : ""}
              </span>
            </div>
          </div>
          <span className="grid h-11 w-11 place-items-center rounded-xl bg-sky-50 text-sky-600 dark:bg-sky-500/15 dark:text-sky-300">
            <Simge ad="kivilcim" className="h-5 w-5" />
          </span>
        </Link>
      </div>

      {/* Öncelikli eylem şeridi */}
      {ozet && (aktif > 0 || bekleyen > 0 || hazir > 0) && (
        <section className="yuzey flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-amber/40 bg-amber/[0.06] px-5 py-4">
          <div className="flex items-center gap-3">
            <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-amber text-slate-950">
              <Simge ad={aktif > 0 ? "kivilcim" : bekleyen > 0 ? "onay" : "yayin"} className="h-4 w-4" />
            </span>
            <p className="text-sm font-semibold text-slate-800">
              {aktif > 0
                ? "Şu an aktif bir üretim sürüyor."
                : bekleyen > 0
                  ? `${bekleyen} video onayınızı bekliyor.`
                  : yayinHatasi > 0 && yayinHatasi === hazir
                    ? `${yayinHatasi} videoda yayın hatası var; yeniden denenebilir.`
                    : `${hazir} onaylı video ${gercekYayin ? "Instagram'da paylaşılmaya" : "test yayınına"} hazır.`}
            </p>
          </div>
          <div className="flex gap-2">
            {aktif > 0 && (
              <Link href="/canli" className={dugme}>
                Canlı İzle
              </Link>
            )}
            {bekleyen > 0 && (
              <Link href="/onay" className={dugme}>
                Onayla
              </Link>
            )}
            {hazir > 0 && (
              <Link href="/gecmis" className={bekleyen > 0 ? ikincilDugme : dugme}>
                {yayinHatasi > 0 && yayinHatasi === hazir ? "Yeniden dene" : "Yayınla"}
              </Link>
            )}
          </div>
        </section>
      )}

      {/* Son videolar — sade ve doğrudan eylemli */}
      <section className={kart}>
        <div className="mb-3 flex items-center justify-between">
          <h2 className="text-sm font-bold text-slate-900">Videolar</h2>
          <Link href="/gecmis" className="text-xs font-semibold text-lacivert hover:underline">
            Tümü →
          </Link>
        </div>

        {videolar.length === 0 ? (
          <div className="py-10 text-center text-sm text-slate-500">
            Henüz video yok.{" "}
            <Link href="/calistirmalar" className="font-semibold text-lacivert underline">
              Yeni video üret
            </Link>
          </div>
        ) : (
          <ul className="divide-y divide-slate-100">
            {videolar.map((v) => (
              <li key={v.video_id} className="flex flex-wrap items-center gap-3 py-3">
                <DurumRozeti durum={v.durum} />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-semibold text-slate-900">{v.baslik}</p>
                  <p className="text-xs text-slate-400">{zaman(v.olusturma_zamani)}</p>
                </div>
                <div className="flex items-center gap-2">
                  {v.video_var && (
                    <button type="button" onClick={() => setOnizleme(v)} className={ikincilDugme}>
                      İzle
                    </button>
                  )}
                  {v.durum === "bekliyor" && (
                    <Link href="/onay" className={dugme}>
                      Onayla
                    </Link>
                  )}
                  {YAYINLANABILIR.includes(v.durum) && (
                    <Link href={`/gecmis?video=${v.video_id}`} className={dugme}>
                      {v.durum === "yayin_hatasi" ? "Yeniden dene" : "Yayınla"}
                    </Link>
                  )}
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

      {/* Teknik detaylar — yalnızca isteyen açar */}
      {ozet && (
        <details className="yuzey rounded-2xl border px-5 py-3.5 text-sm">
          <summary className="flex cursor-pointer list-none items-center justify-between font-semibold text-slate-600">
            <span>Sistem durumu ({ozet.sayilar.saglikli_servis}/{ozet.sayilar.toplam_servis} servis aktif)</span>
            <span className="text-xs text-slate-400">Aç / Kapat</span>
          </summary>
          <div className="mt-4 grid gap-2 sm:grid-cols-3">
            {ozet.servisler.map((s) => (
              <div key={s.anahtar} className="yuzey-alt flex items-center justify-between rounded-xl border px-3 py-2 text-xs">
                <span className="flex items-center gap-2 font-medium text-slate-700">
                  <span className={`h-2 w-2 rounded-full ${s.durum === "ok" ? "bg-emerald-500" : "bg-rose-500"}`} />
                  {s.ad}
                </span>
                <span className="font-mono text-[11px] text-slate-400">{s.durum === "ok" ? `${s.gecikme_ms}ms` : s.hata}</span>
              </div>
            ))}
          </div>
        </details>
      )}

      {/* Video önizleme modalı */}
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
