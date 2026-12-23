"use client";

import { useState } from "react";
import { ikincilDugme, sure } from "@/bilesenler/ortak";
import { Simge } from "@/bilesenler/simgeler";
import { DUGUM } from "@/lib/canli";
import type { Hareket } from "@/lib/hareketler";
import type { UrunOzeti } from "@/lib/urun";

const kisaSaat = (iso: string) => new Date(iso).toLocaleTimeString("tr-TR", { timeZone: "Europe/Istanbul", hour: "2-digit", minute: "2-digit" });

export function Bos({ children }: { children: React.ReactNode }) {
  return <p className="text-sm text-metin-soluk">{children}</p>;
}

const HAREKET_RENGI: Record<Hareket["hal"], string> = {
  suruyor: "bg-canli text-canli-metin",
  tamam: "bg-tamam text-tamam-metin",
  karar: "bg-one-cikan text-one-cikan-metin",
  uyari: "bg-ana text-ana-metin",
  hata: "bg-rose-500 text-white",
  sira: "bg-sirada text-sirada-metin ring-1 ring-inset ring-cizgi-koyu",
};
const ILK_HAREKET = 6;

/** Üretimde olan bitenler, en yenisi başta. */
export function HareketListesi({ liste }: { liste: Hareket[] }) {
  const [hepsi, setHepsi] = useState(false);
  if (liste.length === 0) return <Bos>Henüz hareket yok.</Bos>;
  const gorunen = hepsi ? liste : liste.slice(0, ILK_HAREKET);
  return (
    <>
      <ol>
        {gorunen.map((h, i) => {
          const suruyor = h.hal === "suruyor";
          return (
            <li key={h.id} className="relative flex gap-3 pb-3 last:pb-0" data-testid="hareket" data-hal={h.hal}>
              {i < gorunen.length - 1 && <span aria-hidden className="absolute bottom-0 left-5 top-10 w-0.5 -translate-x-1/2 bg-cizgi" />}
              <span className={`grid h-10 w-10 shrink-0 place-items-center rounded-full ${HAREKET_RENGI[h.hal]} ${suruyor ? "nabiz" : ""}`}>
                <Simge ad={h.hal === "sira" ? "sira" : h.hal === "uyari" || h.hal === "hata" ? "uyari" : DUGUM[h.dugum].simge} className="h-5 w-5" />
              </span>
              <div className={`min-w-0 flex-1 ${suruyor ? "rounded-xl bg-yuzey-uzeri px-3 py-2" : "pt-0.5"}`}>
                <p className={`break-words font-semibold leading-snug ${h.hal === "hata" ? "text-rose-700 dark:text-rose-300" : "text-metin"}`}>{h.baslik}</p>
                {h.ayrinti && <p className="mt-0.5 line-clamp-3 break-words text-sm text-metin-ikincil">{h.ayrinti}</p>}
                <p className="mt-0.5 text-xs tabular-nums text-metin-soluk">
                  {suruyor ? `Sürüyor · başlangıç ${kisaSaat(h.zaman)}` : kisaSaat(h.zaman)}
                  {h.baslangic && ` · ${sure(h.baslangic, h.zaman)} sürdü`}
                </p>
              </div>
            </li>
          );
        })}
      </ol>
      {liste.length > ILK_HAREKET && (
        <button type="button" onClick={() => setHepsi(!hepsi)} className={`${ikincilDugme} mt-4 w-full`}>
          {hepsi ? "Daha az göster" : `Öncekileri göster (${liste.length - ILK_HAREKET})`}
        </button>
      )}
    </>
  );
}

/** Videoda söylenen cümleler ve konunun seçilme nedeni. */
export function VideoMetni({ urun }: { urun: UrunOzeti | null }) {
  const cumleler = urun?.sahneler.filter((s) => s.metin) ?? [];
  if (!urun?.neden_secildi && cumleler.length === 0) return <Bos>Metin henüz yazılmadı.</Bos>;
  return (
    <div className="space-y-3 text-sm">
      {cumleler.length > 0 && (
        <ol className="space-y-2">
          {cumleler.map((s) => (
            <li key={s.no} className="flex gap-2.5">
              <b className="grid h-6 w-6 shrink-0 place-items-center rounded-full bg-vurgu/15 text-xs tabular-nums text-vurgu">{s.no}</b>
              <span className="pt-0.5">{s.metin}</span>
            </li>
          ))}
        </ol>
      )}
      {urun?.neden_secildi && (
        <p className="border-t border-cizgi pt-3 text-metin-ikincil">
          <b className="mb-1 flex items-center gap-2 text-metin">
            <Simge ad="ampul" className="h-4 w-4 text-vurgu" />
            Bu konu neden seçildi?
          </b>
          {urun.neden_secildi}
        </p>
      )}
    </div>
  );
}
