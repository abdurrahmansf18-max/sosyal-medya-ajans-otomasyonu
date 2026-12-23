"use client";

import { useEffect, useState } from "react";
import { Simge } from "@/bilesenler/simgeler";
import type { CanliDurum } from "./useCanli";

/** İzlenen anda hazır olan sahneler ve video; bir küçük düğmeyle aralarında geçilir. */
export function UrunOnizleme({ c, buyuk }: { c: CanliDurum; buyuk: boolean }) {
  const [secilen, setSecilen] = useState<number | "video" | null>(null);
  const [bozuk, setBozuk] = useState<string | null>(null);
  const id = c.calistirma?.calistirma_id;
  useEffect(() => setSecilen(null), [id]);

  const adim = (ad: string) => c.adimlar.find((a) => a.ad === ad)?.durum;
  const sahneler = c.urun?.sahneler ?? [];
  const cizilmis = sahneler.filter((s) => s.medya);
  const hazirlar = cizilmis.slice(0, c.hazirSahne);
  const videoUrl = c.urun?.video_url && (c.sonda || adim("kurgu") === "tamamlandi") ? c.urun.video_url : undefined;

  const sahne = hazirlar.find((s) => s.no === secilen) ?? (videoUrl ? undefined : hazirlar[hazirlar.length - 1]);
  const videoGoster = videoUrl && (secilen === "video" || !sahne);
  const kaynak = videoGoster ? { url: videoUrl, tur: "video" as const } : sahne?.medya;
  const yazi = videoGoster
    ? "Video hazır"
    : hazirlar.length > 0
      ? `${sahneler.length} sahneden ${hazirlar.length} tanesi hazır`
      : c.ornek
        ? "Örnek akışta görüntü yok"
        : c.calistirma?.tur === "analiz"
          ? "İzlenme analizinde video üretilmez"
          : "Henüz sahne yok";

  // Dar ekranda görüntü kırpılmaz, 9:16 bütün hâliyle görünür.
  const sigdir = `absolute inset-0 h-full w-full object-cover ${buyuk ? "max-xl:object-contain" : "max-sm:object-contain"}`;

  const secenekler: { deger: number | "video"; ad: string; hazir: boolean }[] = [
    ...sahneler.map((s) => ({ deger: s.no, ad: String(s.no), hazir: hazirlar.includes(s) })),
    ...(sahneler.length || videoUrl ? [{ deger: "video" as const, ad: "Video", hazir: Boolean(videoUrl) }] : []),
  ];

  return (
    <section aria-label="Üretilen video" className="flex min-h-0 flex-1 flex-col gap-3">
      {/* Telefonda gösterilecek görüntü yokken kutu ince bir şerit olur; boş büyük alan sayfayı uzatmasın. */}
      <div
        className={`relative flex-1 overflow-hidden rounded-2xl bg-[var(--halka-ic)] ${buyuk ? "min-h-0 xl:min-h-72" : `min-h-72 ${kaynak ? "max-sm:min-h-[60vh]" : "max-sm:min-h-14"}`}`}
      >
        {kaynak && bozuk !== kaynak.url ? (
          kaynak.tur === "gorsel" ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={kaynak.url} alt={`${sahne?.no}. sahne`} onError={() => setBozuk(kaynak.url)} className={sigdir} />
          ) : (
            <video
              key={kaynak.url}
              src={kaynak.url}
              autoPlay
              muted
              loop
              playsInline
              controls={Boolean(videoGoster)}
              onError={() => setBozuk(kaynak.url)}
              className={sigdir}
            />
          )
        ) : (
          <div className="absolute inset-0 grid place-items-center text-metin-soluk max-sm:hidden">
            <Simge ad={c.calistirma?.tur === "analiz" ? "grafik" : "klaket"} className="h-16 w-16" />
          </div>
        )}
        <span className="absolute left-3 top-3 rounded-lg bg-zemin px-3 py-1.5 text-sm font-semibold text-metin">{yazi}</span>
      </div>
      {secenekler.length > 0 && (
        <div className="flex gap-1.5" role="group" aria-label="Görüntü seç">
          {secenekler.map((s) => {
            const secili = s.deger === "video" ? Boolean(videoGoster) : !videoGoster && sahne?.no === s.deger;
            return (
              <button
                key={s.deger}
                type="button"
                disabled={!s.hazir}
                aria-pressed={secili}
                aria-label={s.deger === "video" ? "Bitmiş video" : `${s.deger}. sahne`}
                onClick={() => setSecilen(s.deger)}
                className={`h-10 flex-1 rounded-xl text-sm font-semibold transition disabled:cursor-not-allowed disabled:opacity-45 ${
                  secili ? "bg-one-cikan text-one-cikan-metin" : "bg-yuzey text-metin enabled:hover:bg-yuzey-uzeri"
                }`}
              >
                {s.ad}
              </button>
            );
          })}
        </div>
      )}
    </section>
  );
}
