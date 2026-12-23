"use client";

import { useEffect, useRef } from "react";
import { Simge } from "@/bilesenler/simgeler";
import { kaydir, kiskac, ODAK, yakinlastir, type Bakis, type Nokta } from "@/lib/bakis";
import { DUGUM, DUGUMLER, HALKALAR, type Dugum, type DugumDurumu, type DugumId } from "@/lib/canli";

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
  /** Sahneye basılı parmaklar (veya fare), sahnenin sol üstüne göre. */
  const parmaklar = useRef(new Map<number, Nokta>());
  const suruklendi = useRef(false);

  // Tekerlekle yakınlaştırma: büyük ekranda doğrudan, sayfa içinde Ctrl ile (sayfa kaydırması bozulmasın).
  useEffect(() => {
    const el = sahne.current;
    if (!el) return;
    const tekerlek = (e: WheelEvent) => {
      if (!buyuk && !e.ctrlKey) return;
      e.preventDefault();
      setBakis((b) => yakinlastir(b, e.deltaY < 0 ? 1.1 : 1 / 1.1));
    };
    // İki parmak sahneyi yakınlaştırır; tarayıcı aynı anda sayfayı kaydırmasın.
    const ikiParmak = (e: TouchEvent) => {
      if (e.touches.length > 1 && e.cancelable) e.preventDefault();
    };
    el.addEventListener("wheel", tekerlek, { passive: false });
    el.addEventListener("touchmove", ikiParmak, { passive: false });
    return () => {
      el.removeEventListener("wheel", tekerlek);
      el.removeEventListener("touchmove", ikiParmak);
    };
  }, [buyuk, setBakis]);

  const nokta = (e: React.PointerEvent<HTMLElement>): Nokta => {
    const k = e.currentTarget.getBoundingClientRect();
    return { x: e.clientX - k.left, y: e.clientY - k.top };
  };

  function bas(e: React.PointerEvent<HTMLElement>) {
    if (e.button !== 0) return;
    if (e.isPrimary) {
      parmaklar.current.clear();
      suruklendi.current = false;
    }
    parmaklar.current.set(e.pointerId, nokta(e));
  }

  function hareket(e: React.PointerEvent<HTMLElement>) {
    const p = parmaklar.current;
    const onceki = p.get(e.pointerId);
    if (!onceki) return;
    const simdi = nokta(e);
    const boyut = { en: e.currentTarget.clientWidth, boy: e.currentTarget.clientHeight };

    if (p.size === 2) {
      const diger = [...p].find(([id]) => id !== e.pointerId)![1];
      const uzaklik = (n: Nokta) => Math.max(20, Math.hypot(n.x - diger.x, n.y - diger.y));
      const orta = (n: Nokta) => ({ x: (n.x + diger.x) / 2, y: (n.y + diger.y) / 2 });
      p.set(e.pointerId, simdi);
      suruklendi.current = true;
      setBakis((b) => kiskac(b, orta(onceki), orta(simdi), uzaklik(simdi) / uzaklik(onceki), boyut));
      return;
    }
    if (p.size > 2 || bakis.z <= 1) return;
    const dx = simdi.x - onceki.x;
    const dy = simdi.y - onceki.y;
    if (!suruklendi.current) {
      if (Math.hypot(dx, dy) < 6) return; // dokunma, sürükleme sayılmasın
      suruklendi.current = true;
      e.currentTarget.setPointerCapture(e.pointerId);
    }
    p.set(e.pointerId, simdi);
    setBakis((b) => kaydir(b, dx, dy, boyut));
  }

  const birak = (e: React.PointerEvent<HTMLElement>) => parmaklar.current.delete(e.pointerId);
  const calisanlar = DUGUMLER.filter((d) => durumlar[d.id] === "calisiyor" && d.veren);

  return (
    <section
      ref={sahne}
      aria-label="Ajan yörüngesi"
      data-testid="yorunge"
      onPointerDown={bas}
      onPointerMove={hareket}
      onPointerUp={birak}
      onPointerCancel={birak}
      className={`relative h-full select-none overflow-hidden rounded-2xl [container-type:size] ${bakis.z > 1 ? "cursor-grab active:cursor-grabbing" : ""} ${
        buyuk || bakis.z > 1 ? "touch-none" : "touch-pan-y"
      }`}
    >
      <div
        className="absolute inset-0"
        style={{ transformOrigin: `${ODAK.x * 100}% ${ODAK.y * 100}%`, transform: `translate(${bakis.x}px, ${bakis.y}px) scale(${bakis.z})` }}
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
              <span className="whitespace-nowrap rounded-lg bg-zemin px-2 py-px text-[clamp(12px,2.35cqmin,21px)] font-semibold leading-snug text-metin">{d.ad}</span>
            </button>
          );
        })}
      </div>
    </section>
  );
}
