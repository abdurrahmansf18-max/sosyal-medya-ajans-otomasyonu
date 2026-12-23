"use client";

import { useEffect, useState } from "react";
import { calistirmaAdi, DurumRozeti, KartBasligi, TUR_SIMGE, zaman } from "@/bilesenler/ortak";
import { Simge, type SimgeAdi } from "@/bilesenler/simgeler";
import { ORNEK_KIMLIK } from "@/lib/canli";
import { gorunurCalistirmaDurumu } from "@/lib/tipler";
import { HareketListesi, VideoMetni } from "./listeler";
import type { CanliDurum } from "./useCanli";

function Kayitlar({ c }: { c: CanliDurum }) {
  return (
    <ul className="-mx-2 space-y-1">
      {[...c.liste.slice(0, 6), null].map((k) => {
        const id = k?.calistirma_id ?? ORNEK_KIMLIK;
        const secili = c.calistirma?.calistirma_id === id;
        return (
          <li key={id}>
            <button
              type="button"
              aria-pressed={secili}
              onClick={() => c.izle(id)}
              className={`flex w-full items-center gap-3 rounded-xl px-2 py-2 text-left text-sm transition ${secili ? "bg-one-cikan text-one-cikan-metin" : "hover:bg-yuzey-uzeri"}`}
            >
              <span className={`grid h-9 w-9 shrink-0 place-items-center rounded-lg ${secili ? "bg-black/10" : "bg-vurgu/15 text-vurgu"}`}>
                <Simge ad={k ? (TUR_SIMGE[k.tur] ?? "calistir") : "kivilcim"} className="h-4 w-4" />
              </span>
              <span className="min-w-0 flex-1">
                <span className="line-clamp-2 font-semibold leading-snug">{k ? calistirmaAdi(k) : "Örnek akış"}</span>
                <span className={`block text-xs tabular-nums ${secili ? "" : "text-metin-soluk"}`}>{k ? zaman(k.baslangic) : "Sergide göstermek için"}</span>
              </span>
              {k && !secili && <DurumRozeti durum={gorunurCalistirmaDurumu(k)} />}
            </button>
          </li>
        );
      })}
    </ul>
  );
}

/** Canlı gösterime eklenebilen pencereler. Yeni pencere için bu listeye bir satır eklemek yeterlidir. */
export const PENCERELER: { id: string; ad: string; baslik: string; simge: SimgeAdi; Icerik: (p: { c: CanliDurum }) => React.ReactNode }[] = [
  { id: "hareketler", ad: "Hareketler", baslik: "Son hareketler", simge: "kivilcim", Icerik: ({ c }) => <HareketListesi liste={c.hareketler} /> },
  { id: "metin", ad: "Metin", baslik: "Videonun metni", simge: "kalem", Icerik: ({ c }) => <VideoMetni urun={c.urun} /> },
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
