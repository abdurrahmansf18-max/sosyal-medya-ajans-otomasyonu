"use client";

import { useEffect, useState } from "react";
import { DurumRozeti, ikincilDugme, KartBasligi, sure, TUR_ADI } from "@/bilesenler/ortak";
import { Simge, type SimgeAdi } from "@/bilesenler/simgeler";
import { DUGUM, ORNEK_KIMLIK } from "@/lib/canli";
import type { Hareket } from "@/lib/hareketler";
import { gorunurCalistirmaDurumu } from "@/lib/tipler";
import type { CanliDurum } from "./useCanli";

/** İstanbul saatiyle kısa saat; `gunlu` ise gün de yazılır. */
export function saat(iso?: string, gunlu = false): string {
  const d = new Date(iso ?? "");
  if (Number.isNaN(d.getTime())) return "—";
  return d.toLocaleString("tr-TR", {
    timeZone: "Europe/Istanbul",
    hour: "2-digit",
    minute: "2-digit",
    ...(gunlu ? { day: "numeric", month: "short" } : { second: "2-digit" }),
  });
}

function Bos({ children }: { children: React.ReactNode }) {
  return <p className="text-sm text-metin-soluk">{children}</p>;
}

const HAREKET_RENGI: Record<Hareket["hal"], string> = {
  suruyor: "bg-canli text-canli-metin",
  tamam: "bg-tamam text-tamam-metin",
  karar: "bg-one-cikan text-one-cikan-metin",
  uyari: "bg-ana text-ana-metin",
  hata: "bg-rose-500 text-white",
};
const ILK_HAREKET = 6;
const kisaSaat = (iso: string) => saat(iso).slice(0, 5);

function Hareketler({ c }: { c: CanliDurum }) {
  const [hepsi, setHepsi] = useState(false);
  const liste = c.hareketler;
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
                <Simge ad={h.hal === "uyari" || h.hal === "hata" ? "uyari" : DUGUM[h.dugum].simge} className="h-5 w-5" />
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

function Metin({ c }: { c: CanliDurum }) {
  const cumleler = c.urun?.sahneler.filter((s) => s.metin) ?? [];
  if (!c.urun?.neden_secildi && cumleler.length === 0) return <Bos>Metin henüz yazılmadı.</Bos>;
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
      {c.urun?.neden_secildi && (
        <p className="border-t border-cizgi pt-3 text-metin-ikincil">
          <b className="mb-1 flex items-center gap-2 text-metin">
            <Simge ad="ampul" className="h-4 w-4 text-vurgu" />
            Bu konu neden seçildi?
          </b>
          {c.urun.neden_secildi}
        </p>
      )}
    </div>
  );
}

function Kayitlar({ c }: { c: CanliDurum }) {
  return (
    <ul className="-mx-2 space-y-1">
      {[...c.liste.slice(0, 7), null].map((k) => {
        const id = k?.calistirma_id ?? ORNEK_KIMLIK;
        const secili = c.calistirma?.calistirma_id === id;
        return (
          <li key={id}>
            <button
              type="button"
              aria-pressed={secili}
              onClick={() => c.izle(id)}
              className={`flex w-full items-center justify-between gap-2 rounded-xl px-2 py-2 text-left text-sm transition ${secili ? "bg-one-cikan text-one-cikan-metin" : "hover:bg-yuzey-uzeri"}`}
            >
              {k ? (
                <>
                  <span>
                    <span className="block font-semibold">{TUR_ADI[k.tur] ?? k.tur}</span>
                    <span className={`block text-xs tabular-nums ${secili ? "" : "text-metin-soluk"}`}>{saat(k.baslangic, true)}</span>
                  </span>
                  {!secili && <DurumRozeti durum={gorunurCalistirmaDurumu(k)} />}
                </>
              ) : (
                <span>
                  <span className="block font-semibold">Örnek akış</span>
                  <span className={`block text-xs ${secili ? "" : "text-metin-soluk"}`}>Sergide göstermek için</span>
                </span>
              )}
            </button>
          </li>
        );
      })}
    </ul>
  );
}

/** Canlı gösterime eklenebilen pencereler. Yeni pencere için bu listeye bir satır eklemek yeterlidir. */
export const PENCERELER: { id: string; ad: string; baslik: string; simge: SimgeAdi; Icerik: (p: { c: CanliDurum }) => React.ReactNode }[] = [
  { id: "hareketler", ad: "Hareketler", baslik: "Son hareketler", simge: "kivilcim", Icerik: Hareketler },
  { id: "metin", ad: "Metin", baslik: "Videonun metni", simge: "kalem", Icerik: Metin },
  { id: "kayitlar", ad: "Kayıtlar", baslik: "Önceki üretimler", simge: "gecmis", Icerik: Kayitlar },
];
const VARSAYILAN = ["hareketler", "kayitlar"];
const KAYIT_ADI = "bilim-ajansi-canli-pencereler";

/** `yanYana`: pencereler geniş alanda iki sütuna dizilir. */
export function Pencereler({ c, yanYana }: { c: CanliDurum; yanYana: boolean }) {
  const [acik, setAcik] = useState<string[]>(VARSAYILAN);

  useEffect(() => {
    try {
      const k = JSON.parse(window.localStorage.getItem(KAYIT_ADI) ?? "null");
      if (Array.isArray(k)) setAcik(k.filter((x) => PENCERELER.some((p) => p.id === x)));
    } catch {}
  }, []);

  function degistir(id: string) {
    const yeni = acik.includes(id) ? acik.filter((x) => x !== id) : [...acik, id];
    setAcik(yeni);
    try {
      window.localStorage.setItem(KAYIT_ADI, JSON.stringify(yeni));
    } catch {}
  }

  return (
    <aside aria-label="Pencereler" className="flex min-w-0 flex-col gap-3">
      <div className="serit flex flex-wrap gap-1.5" role="group" aria-label="Pencere ekle veya kaldır">
        {PENCERELER.map((p) => {
          const a = acik.includes(p.id);
          return (
            <button
              key={p.id}
              type="button"
              aria-pressed={a}
              onClick={() => degistir(p.id)}
              data-testid={`pencere-${p.id}`}
              className={`flex h-10 flex-1 items-center justify-center gap-1.5 rounded-xl border px-2.5 text-sm font-semibold transition focus-visible:outline-3 focus-visible:outline-one-cikan ${
                a ? "border-transparent bg-one-cikan text-one-cikan-metin" : "border-cizgi-koyu text-metin hover:bg-yuzey-uzeri"
              }`}
            >
              <Simge ad={p.simge} className="h-4 w-4" />
              {p.ad}
            </button>
          );
        })}
      </div>
      <div className={yanYana ? "grid items-start gap-3 lg:grid-cols-2" : "flex flex-col gap-3"}>
        {PENCERELER.filter((p) => acik.includes(p.id)).map((p) => (
          <section key={p.id} className="kart min-w-0 p-5">
            <div className="mb-4">
              <KartBasligi simge={p.simge}>{p.baslik}</KartBasligi>
            </div>
            <p.Icerik c={c} />
          </section>
        ))}
      </div>
    </aside>
  );
}
