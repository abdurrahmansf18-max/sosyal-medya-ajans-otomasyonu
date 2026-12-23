"use client";

import { useEffect, useRef, useState } from "react";
import { Simge } from "@/bilesenler/simgeler";
import { kaydir, kiskac, ODAK, yakinlastir, type Bakis, type Nokta } from "@/lib/bakis";
import { AKIS_DIKEY, AKIS_YATAY, DUGUM, DUGUMLER, HALKALAR, type DugumDurumu, type DugumId, type Konum } from "@/lib/canli";

const RENK: Record<DugumDurumu, string> = {
  sirada: "bg-sirada text-sirada-metin",
  calisiyor: "bg-canli text-canli-metin",
  tamam: "bg-tamam text-tamam-metin",
  hata: "bg-rose-500 text-white",
};
const DURUM_ADI: Record<DugumDurumu, string> = { sirada: "sırada", calisiyor: "çalışıyor", tamam: "bitti", hata: "hata" };

/** Düğüm çapı: [şef, çalışan, diğerleri]. */
const CAP = {
  yorunge: ["clamp(58px, 15.5cqmin, 150px)", "clamp(44px, 12cqmin, 112px)", "clamp(36px, 10cqmin, 94px)"],
  akis: ["clamp(52px, 13cqmin, 116px)", "clamp(42px, 10cqmin, 88px)", "clamp(36px, 8.5cqmin, 76px)"],
};

/** İşi veren düğümden bu düğüme giden çizgi: yörüngede düz, akışta kıvrımlı. */
function yol(v: Konum, d: Konum, dizilis: "yorunge" | "yatay" | "dikey"): string {
  const n = (...k: number[]) => k.map((x) => x.toFixed(2)).join(" ");
  if (dizilis === "yorunge") return `M${n(v.x, v.y)}L${n(d.x, d.y)}`;
  if (dizilis === "yatay") return `M${n(v.x, v.y)}C${n((v.x + d.x) / 2, v.y, (v.x + d.x) / 2, d.y, d.x, d.y)}`;
  return `M${n(v.x, v.y)}C${n(v.x, (v.y + d.y) / 2, d.x, (v.y + d.y) / 2, d.x, d.y)}`;
}

/**
 * Ajanların haritası. Yörünge düzeninde Şef ortadadır; akış düzeninde iş soldan sağa (dar alanda yukarıdan
 * aşağı) ilerler. Çalışan düğüme, işi verenden hareketli bir ışın gider.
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

  useEffect(() => {
    if (!sahne.current) return;
    const olcer = new ResizeObserver(([o]) => setDar(o.contentRect.width < o.contentRect.height * 1.15));
    olcer.observe(sahne.current);
    return () => olcer.disconnect();
  }, []);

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
      aria-label="Ajan haritası"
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
            <path
              key={d.id}
              d={yol(konum(d.veren!), konum(d.id), dizilis)}
              fill="none"
              stroke={durumlar[d.id] === "tamam" ? "var(--tamam)" : "var(--halka-cizgi)"}
              strokeWidth={durumlar[d.id] === "tamam" ? 3 : 1.5}
              strokeLinecap="round"
              vectorEffect="non-scaling-stroke"
            />
          ))}
          {calisanlar.map((d) => {
            const isin = { d: yol(konum(d.veren!), konum(d.id), dizilis), fill: "none", stroke: "var(--canli)", strokeLinecap: "round", vectorEffect: "non-scaling-stroke" } as const;
            return (
              <g key={d.id}>
                {/* Işının çevresindeki parlama: süzgeç yerine kalın ve saydam aynı çizgi. */}
                <path {...isin} strokeWidth={22} opacity="calc(var(--isilti) * 0.16)" />
                <path {...isin} strokeWidth={12} opacity="calc(var(--isilti) * 0.22)" />
                <path {...isin} strokeWidth={6} className="isin" strokeDasharray="16 14" />
              </g>
            );
          })}
        </svg>

        {DUGUMLER.map((d) => {
          const durum = durumlar[d.id];
          const sef = d.id === "sef";
          const calisiyor = durum === "calisiyor";
          const k = konum(d.id);
          return (
            <button
              key={d.id}
              type="button"
              onClick={() => sec(d.id)}
              aria-pressed={secili === d.id}
              aria-label={`${d.ad}, ${DURUM_ADI[durum]}`}
              data-testid={`dugum-${d.id}`}
              data-durum={durum}
              className="group absolute flex min-w-11 flex-col items-center gap-1 focus-visible:outline-none"
              style={{
                left: `${k.x}%`,
                top: `${k.y}%`,
                ["--cap" as string]: CAP[akis ? "akis" : "yorunge"][sef ? 0 : calisiyor ? 1 : 2],
                transform: "translate(-50%, calc(var(--cap) / -2))",
              }}
            >
              <span
                className={`relative grid h-(--cap) w-(--cap) place-items-center border-3 transition-[width,height,background-color] duration-300 motion-reduce:transition-none group-focus-visible:outline-3 group-focus-visible:outline-offset-3 group-focus-visible:outline-one-cikan ${
                  sef && !calisiyor ? "parlak" : RENK[durum]
                } ${akis ? "rounded-[32%]" : "rounded-full"} ${calisiyor ? "hale [--hale:var(--canli)]" : ""} ${secili === d.id ? "border-metin" : "border-transparent group-hover:border-cizgi-koyu"}`}
              >
                <Simge ad={d.simge} className="h-[44%] w-[44%]" />
              </span>
              <span className="whitespace-nowrap rounded-lg bg-zemin/85 px-2 py-px text-[clamp(12px,2.35cqmin,21px)] font-semibold leading-snug text-metin">{d.ad}</span>
            </button>
          );
        })}
      </div>
    </section>
  );
}
