"use client";

import { useEffect, useState } from "react";
import type { Bakis } from "@/lib/bakis";
import { ODAK } from "@/lib/bakis";
import { AKIS_DIKEY, AKIS_YATAY, DUGUM, DUGUMLER, HALKALAR, type DugumDurumu, type DugumId, type Konum } from "@/lib/canli";
import { Bag, egri, HaritaDugumu, Isin, useSahneHareketi } from "./harita";

/** Düğüm çapı: [şef, çalışan, diğerleri]. */
const CAP = {
  yorunge: ["clamp(58px, 15.5cqmin, 150px)", "clamp(44px, 12cqmin, 112px)", "clamp(36px, 10cqmin, 94px)"],
  akis: ["clamp(52px, 13cqmin, 116px)", "clamp(42px, 10cqmin, 88px)", "clamp(36px, 8.5cqmin, 76px)"],
};
const YAZI = "clamp(12px, 2.35cqmin, 21px)";

/** İşi veren düğümden bu düğüme giden çizgi: yörüngede düz, akışta kıvrımlı. */
function yol(v: Konum, d: Konum, dizilis: "yorunge" | "yatay" | "dikey"): string {
  if (dizilis === "yorunge") return `M${v.x.toFixed(2)} ${v.y.toFixed(2)}L${d.x.toFixed(2)} ${d.y.toFixed(2)}`;
  return egri(v, d, dizilis);
}

/**
 * Ajanların haritası (Canlı Akış → Sistem). Yörünge düzeninde Şef ortadadır; akış düzeninde iş soldan
 * sağa (dar alanda yukarıdan aşağı) ilerler. Çalışan düğüme, işi verenden hareketli bir ışın gider.
 */
export function Yorunge({
  durumlar,
  secili,
  sec,
  bakis,
  setBakis,
  buyuk,
  akis,
}: {
  durumlar: Record<DugumId, DugumDurumu>;
  secili: DugumId | null;
  sec: (id: DugumId) => void;
  bakis: Bakis;
  setBakis: React.Dispatch<React.SetStateAction<Bakis>>;
  buyuk: boolean;
  /** Yörünge yerine akış düzeni (Sahne tasarımı). */
  akis: boolean;
}) {
  const [dar, setDar] = useState(false);
  const dizilis = !akis ? "yorunge" : dar ? "dikey" : "yatay";
  const konum = (id: DugumId): Konum => (dizilis === "yorunge" ? DUGUM[id] : (dizilis === "dikey" ? AKIS_DIKEY : AKIS_YATAY)[id]);
  const { sahne, olaylar, sinif } = useSahneHareketi({ bakis, setBakis, buyuk });

  useEffect(() => {
    if (!sahne.current) return;
    const olcer = new ResizeObserver(([o]) => setDar(o.contentRect.width < o.contentRect.height * 1.15));
    olcer.observe(sahne.current);
    return () => olcer.disconnect();
  }, [sahne]);

  const calisanlar = DUGUMLER.filter((d) => durumlar[d.id] === "calisiyor" && d.veren);

  return (
    <section ref={sahne} aria-label="Ajan haritası" data-testid="yorunge" {...olaylar} className={`${sinif} [container-type:size]`}>
      <div
        className="absolute inset-0"
        style={{ transformOrigin: `${ODAK.x * 100}% ${ODAK.y * 100}%`, transform: `translate(${bakis.x}px, ${bakis.y}px) scale(${bakis.z})` }}
      >
        <svg aria-hidden viewBox="0 0 100 100" preserveAspectRatio="none" className="absolute inset-0 h-full w-full">
          {(akis ? [] : [HALKALAR.dis, HALKALAR.ic]).map((h, n) => (
            <ellipse
              key={n}
              cx={HALKALAR.x}
              cy={HALKALAR.y}
              rx={h.rx}
              ry={h.ry}
              fill={n ? "var(--halka-ic)" : "var(--halka-dis)"}
              stroke="var(--halka-cizgi)"
              strokeWidth={1.5}
              vectorEffect="non-scaling-stroke"
            />
          ))}
          {DUGUMLER.filter((d) => d.veren).map((d) => (
            <Bag key={d.id} d={yol(konum(d.veren!), konum(d.id), dizilis)} durum={durumlar[d.id] === "tamam" ? "tamam" : "bos"} />
          ))}
          {calisanlar.map((d) => (
            <Isin key={d.id} d={yol(konum(d.veren!), konum(d.id), dizilis)} />
          ))}
        </svg>

        {DUGUMLER.map((d) => {
          const durum = durumlar[d.id];
          const sef = d.id === "sef";
          const k = konum(d.id);
          return (
            <HaritaDugumu
              key={d.id}
              ad={d.ad}
              simge={d.simge}
              durum={durum}
              secili={secili === d.id}
              kare={akis}
              cap={CAP[akis ? "akis" : "yorunge"][sef ? 0 : durum === "calisiyor" ? 1 : 2]}
              yazi={YAZI}
              parlak={sef}
              sec={() => sec(d.id)}
              testId={`dugum-${d.id}`}
              style={{ left: `${k.x}%`, top: `${k.y}%` }}
            />
          );
        })}
      </div>
    </section>
  );
}
