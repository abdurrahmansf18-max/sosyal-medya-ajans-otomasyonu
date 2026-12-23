"use client";

import { useEffect, useState } from "react";
import { ODAK, type Bakis } from "@/lib/bakis";
import type { ModelAni, ModelTanimi } from "@/lib/modelCanli";
import { Bag, egri, HaritaDugumu, Isin, useSahneHareketi } from "./harita";

const CAP = ["clamp(50px, 14cqmin, 124px)", "clamp(42px, 11cqmin, 100px)"];
const YAZI = "clamp(12px, 2.6cqmin, 20px)";

/**
 * Sahneyi üreten modelin parçaları (Canlı Akış → Model): istem, metin kodlayıcı, difüzyon modeli,
 * zamanlayıcı, çözücü ve çıktı. Çalışan parça parlar; zamanlayıcının üstünde adım sayısı ilerler.
 */
export function ModelHaritasi({
  tanim,
  an,
  secili,
  sec,
  bakis,
  setBakis,
  buyuk,
  kare,
}: {
  tanim: ModelTanimi;
  an: ModelAni;
  secili: string | null;
  sec: (id: string) => void;
  bakis: Bakis;
  setBakis: React.Dispatch<React.SetStateAction<Bakis>>;
  buyuk: boolean;
  kare: boolean;
}) {
  const [dar, setDar] = useState(false);
  const { sahne, olaylar, sinif } = useSahneHareketi({ bakis, setBakis, buyuk });

  useEffect(() => {
    if (!sahne.current) return;
    const olcer = new ResizeObserver(([o]) => setDar(o.contentRect.width < o.contentRect.height * 0.9));
    olcer.observe(sahne.current);
    return () => olcer.disconnect();
  }, [sahne]);

  const yer = (id: string) => {
    const x = tanim.kutular.find((k) => k.id === id)!;
    return dar ? x.dikey : x.yatay;
  };
  const yol = (a: string, b: string) => egri(yer(a), yer(b), dar ? "dikey" : "yatay");
  const ana = tanim.adimlar?.kutu ?? tanim.yuzde?.kutu;

  return (
    <section ref={sahne} aria-label={`Model: ${tanim.ad}`} data-testid="model-haritasi" {...olaylar} className={`${sinif} [container-type:size]`}>
      <div
        className="absolute inset-0"
        style={{ transformOrigin: `${ODAK.x * 100}% ${ODAK.y * 100}%`, transform: `translate(${bakis.x}px, ${bakis.y}px) scale(${bakis.z})` }}
      >
        <svg aria-hidden viewBox="0 0 100 100" preserveAspectRatio="none" className="absolute inset-0 h-full w-full">
          {tanim.baglar.map(([a, b]) => {
            const durum = an.durumlar[b] === "hata" ? "hata" : an.durumlar[a] === "tamam" && an.durumlar[b] !== "sirada" ? "tamam" : "bos";
            return <Bag key={`${a}-${b}`} d={yol(a, b)} durum={durum} />;
          })}
          {an.isin && <Isin d={yol(...an.isin)} />}
        </svg>
        {tanim.kutular.map((x) => {
          const durum = an.durumlar[x.id] ?? "sirada";
          const k = yer(x.id);
          return (
            <HaritaDugumu
              key={x.id}
              ad={x.ad}
              alt={x.alt}
              simge={x.simge}
              durum={durum}
              secili={secili === x.id}
              kare={kare}
              cap={CAP[x.id === "ana" || x.id === ana ? 0 : 1]}
              yazi={YAZI}
              rozet={an.rozet[x.id]}
              sec={() => sec(x.id)}
              testId={`model-kutu-${x.id}`}
              style={{ left: `${k.x}%`, top: `${k.y}%` }}
              // Yazı komşu kutunun yazısına taşmasın: dar alanda iki satıra kırılır.
              sinif={dar ? "[&>span:last-child]:max-w-[min(13em,44cqw)]" : "[&>span:last-child]:max-w-[min(13em,21cqw)]"}
            />
          );
        })}
      </div>
    </section>
  );
}
