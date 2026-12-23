"use client";

import { useEffect, useState } from "react";
import { api, KartBasligi } from "@/bilesenler/ortak";
import { Simge } from "@/bilesenler/simgeler";
import { kotaGorunumu, type PencereGorunumu } from "@/lib/kota";
import type { ClaudeKota } from "@/lib/tipler";

const YENILEME_MS = 30_000;

const CUBUK: Record<PencereGorunumu["seviye"], [string, string]> = {
  bol: ["bg-tamam", "bg-sirada"],
  az: ["bg-amber-400", "bg-sirada"],
  bitti: ["", "bg-rose-500/30"],
  soluk: ["", "bg-sirada"],
};

function Pencere({ p }: { p: PencereGorunumu }) {
  const [dolgu, iz] = CUBUK[p.seviye];
  const bilinmiyor = p.kalan === undefined;
  return (
    <li className="min-w-0" data-testid={`kota-${p.ad}`} data-hal={p.hal}>
      <div className="flex flex-wrap items-baseline justify-between gap-x-3">
        <span className="text-sm font-semibold text-metin-ikincil">{p.baslik}</span>
        <b className={`font-baslik text-lg tabular-nums ${bilinmiyor ? "text-metin-soluk" : p.hal === "dolu" ? "text-rose-700 dark:text-rose-300" : "text-metin"}`}>{p.ana}</b>
      </div>
      <div
        role="meter"
        aria-label={`${p.baslik} kalan kullanım`}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={p.kalan}
        aria-valuetext={p.ana}
        className={`mt-2 h-3 overflow-hidden rounded-full ${iz}`}
      >
        {!!p.kalan && <div className={`h-full rounded-full transition-[width] duration-500 ${dolgu} ${p.hal === "eski" ? "opacity-55" : ""}`} style={{ width: `${Math.max(3, p.kalan)}%` }} />}
      </div>
      {p.ayrinti && <p className="mt-1.5 text-xs leading-snug text-metin-ikincil">{p.ayrinti}</p>}
    </li>
  );
}

/**
 * Claude aboneliğinin 5 saatlik ve haftalık kalan kullanımı. Bilgi Claude çalışırken (üretim, analiz, şefle sohbet)
 * gelir; ne zaman okunduğu her zaman yazar, eskiyse değerler "en çok/en az" diye ve soluk gösterilir.
 */
export function ClaudeKullanimi({ className = "" }: { className?: string }) {
  const [kota, setKota] = useState<ClaudeKota | null>(null);
  const [okunamadi, setOkunamadi] = useState(false);
  const [simdi, setSimdi] = useState(() => new Date());

  useEffect(() => {
    let acik = true;
    const yukle = () =>
      api<ClaudeKota>("/api/claude-kota")
        .then((k) => acik && (setKota(k), setOkunamadi(false)))
        .catch(() => acik && setOkunamadi(true))
        .finally(() => acik && setSimdi(new Date()));
    yukle();
    const t = setInterval(yukle, YENILEME_MS);
    return () => {
      acik = false;
      clearInterval(t);
    };
  }, []);

  const g = kotaGorunumu(kota, simdi);
  return (
    <section className={`kart @container p-5 sm:p-6 ${className}`} aria-labelledby="claude-kullanimi-baslik" data-testid="claude-kullanimi">
      <KartBasligi
        simge="grafik"
        id="claude-kullanimi-baslik"
        alt={kota || okunamadi ? (okunamadi && !kota ? "Bilgi alınamadı." : g.okuma) : "Okunuyor…"}
      >
        Claude kullanımı
      </KartBasligi>
      {g.eski && (
        <p className="mt-3 flex items-start gap-1.5 rounded-xl bg-amber-400/20 px-3 py-2 text-xs font-semibold leading-snug text-amber-900 dark:text-amber-200" data-testid="kota-eski">
          <Simge ad="saat" className="mt-px h-3.5 w-3.5 shrink-0" />
          Eski bilgi: o andan beri artmış olabilir. Claude çalışınca güncellenir.
        </p>
      )}
      {/* Hiç okunmadıysa iki boş "Bilinmiyor" çubuğu yerine yalnızca başlık ve açıklama görünür. */}
      {!g.bos && (
        <>
          <ul className="mt-4 grid gap-4 @lg:grid-cols-2 @lg:gap-6">
            {g.pencereler.map((p) => (
              <Pencere key={p.ad} p={p} />
            ))}
          </ul>
          <p className="mt-4 flex items-start gap-1.5 border-t border-cizgi pt-3 text-xs leading-snug text-metin-soluk">
            <Simge ad="kisi" className="mt-px h-3.5 w-3.5 shrink-0" />
            Kota hesabın tümüne aittir: aynı hesaptaki başka Claude kullanımı da düşürür.
          </p>
        </>
      )}
    </section>
  );
}
