"use client";

import { useEffect, useMemo, useState } from "react";
import type { SimgeAdi } from "@/bilesenler/simgeler";
import { ILK_BAKIS, ODAK, type Bakis, type Sinir } from "@/lib/bakis";
import { bagKimligi, KUTU_TURU, type N8nAni, type N8nCizimi } from "@/lib/n8nCanli";
import { Bag, egri, HaritaDugumu, Isin, useSahneHareketi } from "./harita";

/** n8n akışı çok uzun olabilir (35 kutu): kutular okunsun diye daha çok yakınlaşılır. */
export const N8N_SINIRI: Sinir = { az: 0.6, cok: 14 };

const TUR_SIMGESI: Record<string, SimgeAdi> = {
  webhook: "baglanti",
  respondToWebhook: "ok",
  set: "kalem",
  httpRequest: "sunucu",
  if: "kalkan",
  splitOut: "katman",
  splitInBatches: "yenile",
  executeWorkflow: "calistir",
  executeWorkflowTrigger: "calistir",
  wait: "saat",
  scheduleTrigger: "takvim",
  errorTrigger: "uyari",
  manualTrigger: "kisi",
  aggregate: "katman",
};
/** Aracı çalıştıran kutular, aracın simgesiyle (Sistem görünümündeki gibi). */
const AD_SIMGESI: Record<string, SimgeAdi> = {
  "Sahneyi üret": "video",
  Seslendir: "ses",
  Kurgula: "makas",
  "Instagram yayını": "telefon",
  "İstatistikleri al": "grafik",
};
export const kutuSimgesi = (ad: string, tur: string): SimgeAdi => AD_SIMGESI[ad] ?? TUR_SIMGESI[tur] ?? "akis";

/** n8n birimiyle (piksel) daire çapı, yazı boyu ve kenar boşluğu. n8n kutuları 220 birim aralıklıdır. */
const CAP = 84;
const YAZI = 21;
const PAY = 130;

export interface N8nYerlesim {
  /** Kutunun sahnedeki yeri (piksel, yakınlaştırmadan önce). */
  yer: Record<string, { x: number; y: number }>;
  /** n8n biriminden piksele oran. */
  olcek: number;
  dikey: boolean;
}

/** Akışı alana sığdırır; dar ve uzun alanda akış yukarıdan aşağı çevrilir (n8n'de soldan sağa). */
export function yerlesim(cizim: N8nCizimi, en: number, boy: number): N8nYerlesim {
  const dikey = en < boy * 0.9;
  const nok = cizim.kutular.map((k) => ({ ad: k.ad, x: dikey ? k.y : k.x, y: dikey ? k.x : k.y }));
  const xs = nok.map((n) => n.x);
  const ys = nok.map((n) => n.y);
  const [x0, x1, y0, y1] = [Math.min(...xs) - PAY, Math.max(...xs) + PAY, Math.min(...ys) - PAY, Math.max(...ys) + PAY];
  const olcek = Math.min(en / (x1 - x0), boy / (y1 - y0)) || 1;
  const ox = (en - (x1 - x0) * olcek) / 2;
  const oy = (boy - (y1 - y0) * olcek) / 2;
  const yer = Object.fromEntries(nok.map((n) => [n.ad, { x: ox + (n.x - x0) * olcek, y: oy + (n.y - y0) * olcek }]));
  return { yer, olcek, dikey };
}

/** Kamerayı kutuya çevirir: kutu ekranın ortasına gelir, daire okunur büyüklükte olur. */
export function kutuyaBak(y: N8nYerlesim, ad: string, en: number, boy: number): Bakis {
  const p = y.yer[ad];
  if (!p) return ILK_BAKIS;
  const hedef = Math.min(62, Math.max(52, Math.min(en, boy) / 8));
  const z = Math.min(N8N_SINIRI.cok, Math.max(1, hedef / (CAP * y.olcek)));
  return { z, x: -(p.x - en * ODAK.x) * z, y: boy * (0.5 - ODAK.y) - (p.y - boy * ODAK.y) * z };
}

/**
 * n8n akışının gerçek kutuları ve bağları (Canlı Akış → n8n). Konumlar n8n'deki gibidir; çalışan kutu
 * parlar, akışın geçtiği yol yeşildir. `takip` açıkken kamera çalışan kutuyu izler.
 */
export function N8nHaritasi({
  cizim,
  an,
  secili,
  sec,
  bakis,
  setBakis,
  takip,
  birak,
  buyuk,
  kare,
}: {
  cizim: N8nCizimi;
  an: N8nAni;
  secili: string | null;
  sec: (ad: string) => void;
  bakis: Bakis;
  setBakis: React.Dispatch<React.SetStateAction<Bakis>>;
  takip: boolean;
  /** Kullanıcı sahneyi elle oynattı: kamera izlemeyi bırakır. */
  birak: () => void;
  buyuk: boolean;
  kare: boolean;
}) {
  const { sahne, olaylar, sinif } = useSahneHareketi({ bakis, setBakis, buyuk, sinir: N8N_SINIRI, elle: birak });
  const [boyut, setBoyut] = useState({ en: 0, boy: 0 });

  useEffect(() => {
    if (!sahne.current) return;
    const olcer = new ResizeObserver(([o]) => setBoyut({ en: o.contentRect.width, boy: o.contentRect.height }));
    olcer.observe(sahne.current);
    return () => olcer.disconnect();
  }, [sahne]);

  const y = useMemo(() => yerlesim(cizim, boyut.en || 1, boyut.boy || 1), [cizim, boyut]);

  useEffect(() => {
    if (!takip || !boyut.en) return;
    setBakis(an.etkin ? kutuyaBak(y, an.etkin, boyut.en, boyut.boy) : ILK_BAKIS);
  }, [takip, an.etkin, y, boyut, setBakis]);

  const yon = y.dikey ? "dikey" : "yatay";
  const r = (CAP / 2) * y.olcek;
  /** Bağ, kutunun çıkış yüzünden girişine gider (n8n'deki gibi). */
  const bagYolu = (kimden: string, kime: string) => {
    const v = y.yer[kimden];
    const d = y.yer[kime];
    if (!v || !d) return "";
    const ileri = y.dikey ? { x: 0, y: r } : { x: r, y: 0 };
    return egri({ x: v.x + ileri.x, y: v.y + ileri.y }, { x: d.x - ileri.x, y: d.y - ileri.y }, yon, 90 * y.olcek);
  };
  const ekranYazi = YAZI * y.olcek * bakis.z;

  return (
    <section ref={sahne} aria-label={`n8n akışı: ${cizim.ad}`} data-testid="n8n-haritasi" {...olaylar} className={sinif}>
      <div
        className={`absolute inset-0 ${takip ? "transition-transform duration-700 ease-[cubic-bezier(.2,.7,.2,1)] motion-reduce:transition-none" : ""}`}
        style={{ transformOrigin: `${ODAK.x * 100}% ${ODAK.y * 100}%`, transform: `translate(${bakis.x}px, ${bakis.y}px) scale(${bakis.z})` }}
      >
        {boyut.en > 0 && (
          <>
            <svg aria-hidden viewBox={`0 0 ${boyut.en} ${boyut.boy}`} className="absolute inset-0 h-full w-full overflow-visible">
              {cizim.baglar.map((b) => {
                const anahtar = bagKimligi(b.kimden, b.kime);
                const hata = an.durumlar[b.kime] === "hata" && an.gecilen.has(anahtar);
                return <Bag key={`${anahtar}-${b.cikis}`} d={bagYolu(b.kimden, b.kime)} durum={hata ? "hata" : an.gecilen.has(anahtar) ? "tamam" : "bos"} k={1 / bakis.z} soluk />;
              })}
              {an.isin && <Isin d={bagYolu(...(an.isin.split("→") as [string, string]))} k={1 / bakis.z} />}
            </svg>
            {cizim.kutular.map((k) => {
              const p = y.yer[k.ad];
              return (
                <HaritaDugumu
                  key={k.ad}
                  ad={k.ad}
                  alt={ekranYazi >= 13 ? KUTU_TURU[k.tur] : undefined}
                  simge={kutuSimgesi(k.ad, k.tur)}
                  durum={an.durumlar[k.ad] ?? "sirada"}
                  secili={secili === k.ad}
                  kare={kare}
                  cap={`${CAP * y.olcek}px`}
                  yazi={`${YAZI * y.olcek}px`}
                  rozet={an.rozet[k.ad]}
                  sec={() => sec(k.ad)}
                  testId={`n8n-kutu-${k.ad}`}
                  style={{ left: p.x, top: p.y, opacity: k.kapali ? 0.45 : undefined }}
                  // Uzaktan bakışta yazılar okunmaz; yalnızca daireler ve yol görünür.
                  sinif={ekranYazi < 8 ? "[&>span:last-child]:hidden" : ""}
                  genis={false}
                  kenar={`${CAP * y.olcek * 0.045}px`}
                />
              );
            })}
          </>
        )}
      </div>
    </section>
  );
}
