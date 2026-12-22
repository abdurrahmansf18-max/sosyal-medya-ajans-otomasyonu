"use client";

import { useEffect, useRef } from "react";
import { Simge } from "@/bilesenler/simgeler";
import { DUGUM, DUGUMLER, HALKALAR, type Dugum, type DugumDurumu, type DugumId } from "@/lib/canli";

export interface Bakis {
  z: number;
  x: number;
  y: number;
}

export const ILK_BAKIS: Bakis = { z: 1, x: 0, y: 0 };
export const yakinlastir = (b: Bakis, oran: number): Bakis => {
  const z = Math.max(0.6, Math.min(2.6, +(b.z * oran).toFixed(3)));
  return z <= 1 ? { z, x: 0, y: 0 } : { ...b, z };
};

const RENK: Record<DugumDurumu, string> = {
  sirada: "bg-sirada text-sirada-metin",
  calisiyor: "bg-canli text-canli-metin",
  tamam: "bg-tamam text-tamam-metin",
  hata: "bg-rose-500 text-white",
};
const DURUM_ADI: Record<DugumDurumu, string> = { sirada: "sırada", calisiyor: "çalışıyor", tamam: "bitti", hata: "hata" };

const yol = (d: Dugum) => {
  const v = DUGUM[d.veren!];
  return `M${v.x.toFixed(2)} ${v.y.toFixed(2)}L${d.x.toFixed(2)} ${d.y.toFixed(2)}`;
};

/** Ajanların Şef'in çevresinde döndüğü sahne. Çalışan düğüme, işi verenden hareketli bir ışın gider. */
export function Yorunge({
  durumlar,
  secili,
  sec,
  bakis,
  setBakis,
  buyuk,
}: {
  durumlar: Record<DugumId, DugumDurumu>;
  secili: DugumId | null;
  sec: (id: DugumId) => void;
  bakis: Bakis;
  setBakis: React.Dispatch<React.SetStateAction<Bakis>>;
  buyuk: boolean;
}) {
  const sahne = useRef<HTMLElement>(null);
  const surukleme = useRef<{ x: number; y: number; b: Bakis; basladi: boolean } | null>(null);

  // Tekerlekle yakınlaştırma: büyük ekranda doğrudan, sayfa içinde Ctrl ile (sayfa kaydırması bozulmasın).
  useEffect(() => {
    const el = sahne.current;
    if (!el) return;
    const tekerlek = (e: WheelEvent) => {
      if (!buyuk && !e.ctrlKey) return;
      e.preventDefault();
      setBakis((b) => yakinlastir(b, e.deltaY < 0 ? 1.1 : 1 / 1.1));
    };
    el.addEventListener("wheel", tekerlek, { passive: false });
    return () => el.removeEventListener("wheel", tekerlek);
  }, [buyuk, setBakis]);

  function hareket(e: React.PointerEvent<HTMLElement>) {
    const s = surukleme.current;
    if (!s) return;
    const dx = e.clientX - s.x;
    const dy = e.clientY - s.y;
    if (!s.basladi) {
      if (Math.hypot(dx, dy) < 6) return;
      s.basladi = true;
      e.currentTarget.setPointerCapture(e.pointerId);
    }
    const sinirX = (e.currentTarget.clientWidth * s.b.z) / 2;
    const sinirY = (e.currentTarget.clientHeight * s.b.z) / 2;
    setBakis({
      z: s.b.z,
      x: Math.max(-sinirX, Math.min(sinirX, s.b.x + dx)),
      y: Math.max(-sinirY, Math.min(sinirY, s.b.y + dy)),
    });
  }

  const birak = () => (surukleme.current = null);
  const calisanlar = DUGUMLER.filter((d) => durumlar[d.id] === "calisiyor" && d.veren);

  return (
    <section
      ref={sahne}
      aria-label="Ajan yörüngesi"
      data-testid="yorunge"
      onPointerDown={(e) => {
        if (bakis.z > 1 && e.button === 0) surukleme.current = { x: e.clientX, y: e.clientY, b: bakis, basladi: false };
      }}
      onPointerMove={hareket}
      onPointerUp={birak}
      onPointerCancel={birak}
      className={`relative h-full min-h-[26rem] select-none overflow-hidden rounded-2xl [container-type:size] ${bakis.z > 1 ? "cursor-grab touch-none active:cursor-grabbing" : ""}`}
    >
      <div
        className="absolute inset-0 origin-[50%_48%]"
        style={{ transform: `translate(${bakis.x}px, ${bakis.y}px) scale(${bakis.z})` }}
      >
        <svg aria-hidden viewBox="0 0 100 100" preserveAspectRatio="none" className="absolute inset-0 h-full w-full">
          {[HALKALAR.dis, HALKALAR.ic].map((h, n) => (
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
            <path
              key={d.id}
              d={yol(d)}
              fill="none"
              stroke={durumlar[d.id] === "tamam" ? "var(--tamam)" : "var(--halka-cizgi)"}
              strokeWidth={durumlar[d.id] === "tamam" ? 3 : 1.5}
              strokeLinecap="round"
              vectorEffect="non-scaling-stroke"
            />
          ))}
          {calisanlar.map((d) => (
            <path
              key={d.id}
              className="isin"
              d={yol(d)}
              fill="none"
              stroke="var(--canli)"
              strokeWidth={6}
              strokeLinecap="round"
              strokeDasharray="16 14"
              vectorEffect="non-scaling-stroke"
            />
          ))}
        </svg>

        {DUGUMLER.map((d) => {
          const durum = durumlar[d.id];
          const sef = d.id === "sef";
          const calisiyor = durum === "calisiyor";
          return (
            <button
              key={d.id}
              type="button"
              onClick={() => sec(d.id)}
              aria-pressed={secili === d.id}
              aria-label={`${d.ad}, ${DURUM_ADI[durum]}`}
              data-testid={`dugum-${d.id}`}
              data-durum={durum}
              className="group absolute flex flex-col items-center gap-1 focus-visible:outline-none"
              style={{
                left: `${d.x}%`,
                top: `${d.y}%`,
                ["--cap" as string]: sef ? "clamp(58px, 15.5cqmin, 150px)" : calisiyor ? "clamp(44px, 12cqmin, 112px)" : "clamp(36px, 10cqmin, 94px)",
                transform: "translate(-50%, calc(var(--cap) / -2))",
              }}
            >
              <span
                className={`relative grid h-(--cap) w-(--cap) place-items-center rounded-full border-3 transition-[width,height,background-color] duration-300 motion-reduce:transition-none group-focus-visible:outline-3 group-focus-visible:outline-offset-3 group-focus-visible:outline-one-cikan ${
                  sef && !calisiyor ? "bg-ana text-ana-metin" : RENK[durum]
                } ${secili === d.id ? "border-metin" : "border-transparent group-hover:border-cizgi-koyu"}`}
              >
                <Simge ad={d.simge} className="h-[44%] w-[44%]" />
              </span>
              <span className="whitespace-nowrap rounded-lg bg-zemin px-2 py-px text-[clamp(11px,2.35cqmin,21px)] font-semibold leading-snug text-metin">{d.ad}</span>
            </button>
          );
        })}
      </div>
    </section>
  );
}
