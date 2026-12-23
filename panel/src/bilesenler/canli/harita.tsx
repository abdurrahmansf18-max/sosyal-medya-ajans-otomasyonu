"use client";

import { useEffect, useRef } from "react";
import { Simge, type SimgeAdi } from "@/bilesenler/simgeler";
import { kaydir, kiskac, SINIR, yakinlastir, type Bakis, type Nokta, type Sinir } from "@/lib/bakis";
import type { DugumDurumu } from "@/lib/canli";

/**
 * Canlı Akış'ın üç görünümünün (Sistem, n8n, Model) ortak parçaları: düğüm, bağ çizgisi ve ışın,
 * sürükleme/iki parmakla yakınlaştırma. Böylece üçü aynı görünür ve aynı biçimde kullanılır.
 */

export const DUGUM_RENGI: Record<DugumDurumu, string> = {
  sirada: "bg-sirada text-sirada-metin",
  calisiyor: "bg-canli text-canli-metin",
  tamam: "bg-tamam text-tamam-metin",
  hata: "bg-rose-500 text-white",
};
export const DURUM_ADI: Record<DugumDurumu, string> = { sirada: "sırada", calisiyor: "çalışıyor", tamam: "bitti", hata: "hata" };

/** Sahnede sürükleme, iki parmakla ve tekerlekle yakınlaştırma. `elle` kullanıcı sahneyi oynatınca çağrılır. */
export function useSahneHareketi({
  bakis,
  setBakis,
  buyuk,
  sinir = SINIR,
  elle,
}: {
  bakis: Bakis;
  setBakis: React.Dispatch<React.SetStateAction<Bakis>>;
  buyuk: boolean;
  sinir?: Sinir;
  elle?: () => void;
}) {
  const sahne = useRef<HTMLElement>(null);
  /** Sahneye basılı parmaklar (veya fare), sahnenin sol üstüne göre. */
  const parmaklar = useRef(new Map<number, Nokta>());
  const suruklendi = useRef(false);
  const elleRef = useRef(elle);
  elleRef.current = elle;

  // Tekerlekle yakınlaştırma: büyük ekranda doğrudan, sayfa içinde Ctrl ile (sayfa kaydırması bozulmasın).
  useEffect(() => {
    const el = sahne.current;
    if (!el) return;
    const tekerlek = (e: WheelEvent) => {
      if (!buyuk && !e.ctrlKey) return;
      e.preventDefault();
      elleRef.current?.();
      setBakis((b) => yakinlastir(b, e.deltaY < 0 ? 1.1 : 1 / 1.1, sinir));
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
  }, [buyuk, setBakis, sinir]);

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
      elleRef.current?.();
      setBakis((b) => kiskac(b, orta(onceki), orta(simdi), uzaklik(simdi) / uzaklik(onceki), boyut, sinir));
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
    elleRef.current?.();
    setBakis((b) => kaydir(b, dx, dy, boyut));
  }

  const birak = (e: React.PointerEvent<HTMLElement>) => parmaklar.current.delete(e.pointerId);

  return {
    sahne,
    olaylar: { onPointerDown: bas, onPointerMove: hareket, onPointerUp: birak, onPointerCancel: birak },
    sinif: `relative h-full select-none overflow-hidden rounded-2xl ${bakis.z > 1 ? "cursor-grab active:cursor-grabbing" : ""} ${
      buyuk || bakis.z > 1 ? "touch-none" : "touch-pan-y"
    }`,
  };
}

/** Işın: çalışan düğüme giden, hareketli ve parlayan çizgi. Parlama süzgeç yerine kalın ve saydam aynı çizgidir. */
/**
 * `k`: kalınlık çarpanı. Çizgiler SVG içinde ölçeklenmez, ama sahnenin CSS ile büyütülmesi onları da
 * büyütür; çok yakınlaşılan n8n görünümü 1/yakınlık verir, çizgiler ekranda aynı kalınlıkta kalır.
 */
export function Isin({ d, k = 1 }: { d: string; k?: number }) {
  const ortak = { d, fill: "none", stroke: "var(--canli)", strokeLinecap: "round", vectorEffect: "non-scaling-stroke" } as const;
  return (
    <g>
      <path {...ortak} strokeWidth={22 * k} opacity="calc(var(--isilti) * 0.16)" />
      <path {...ortak} strokeWidth={12 * k} opacity="calc(var(--isilti) * 0.22)" />
      <path {...ortak} strokeWidth={6 * k} className="isin" strokeDasharray={`${16 * k} ${14 * k}`} style={{ ["--isin-boy" as string]: `${-30 * k}` }} />
    </g>
  );
}

/** Bağ çizgisi: geçilmiş bağ kalın ve yeşil, hata kırmızı, henüz geçilmemiş ince. */
export function Bag({ d, durum, kesik, k = 1, soluk }: { d: string; durum: "bos" | "tamam" | "hata"; kesik?: boolean; k?: number; soluk?: boolean }) {
  return (
    <path
      d={d}
      opacity={soluk && durum === "bos" ? 0.5 : undefined}
      fill="none"
      stroke={durum === "tamam" ? "var(--tamam)" : durum === "hata" ? "rgb(244 63 94)" : "var(--halka-cizgi)"}
      strokeWidth={(durum === "bos" ? 1.5 : 3) * k}
      strokeLinecap="round"
      strokeDasharray={kesik ? `${4 * k} ${6 * k}` : undefined}
      vectorEffect="non-scaling-stroke"
    />
  );
}

/** Bezier eğrisi: soldan sağa (yatay) veya yukarıdan aşağı (dikey) akan bağ. */
export function egri(v: Nokta, d: Nokta, yon: "yatay" | "dikey", en = 0): string {
  const n = (...k: number[]) => k.map((x) => x.toFixed(2)).join(" ");
  if (yon === "yatay") {
    const c = Math.max(en, Math.abs(d.x - v.x) / 2);
    return `M${n(v.x, v.y)}C${n(v.x + c, v.y, d.x - c, d.y, d.x, d.y)}`;
  }
  const c = Math.max(en, Math.abs(d.y - v.y) / 2);
  return `M${n(v.x, v.y)}C${n(v.x, v.y + c, d.x, d.y - c, d.x, d.y)}`;
}

/**
 * Haritadaki bir düğüm: yuvarlak (Gözlemevi) veya yumuşak köşeli kare (Sahne), altında adı.
 * Çalışırken parlar (hale); `rozet` düğümün üstünde kısa bilgi gösterir (ör. "Adım 2/4").
 */
export function HaritaDugumu({
  ad,
  alt,
  simge,
  durum,
  secili,
  kare,
  cap,
  yazi,
  rozet,
  parlak,
  sec,
  testId,
  style,
  sinif = "",
  genis = true,
  kenar = "3px",
}: {
  ad: string;
  alt?: string;
  simge: SimgeAdi;
  durum: DugumDurumu;
  secili: boolean;
  /** Sahne tasarımı: yumuşak köşeli kare. */
  kare: boolean;
  /** Daire çapı ve yazı boyu (CSS uzunluğu). */
  cap: string;
  yazi: string;
  rozet?: string;
  /** Beklerken de vurgulu görünsün (ör. Şef). */
  parlak?: boolean;
  sec: () => void;
  testId: string;
  style: React.CSSProperties;
  sinif?: string;
  /** Dokunma alanı en az 44 piksel (yakınlaştırılan n8n görünümünde kapalı: daireler büyür). */
  genis?: boolean;
  /** Dairenin kenar kalınlığı (n8n görünümünde daireyle orantılı). */
  kenar?: string;
}) {
  const calisiyor = durum === "calisiyor";
  return (
    <button
      type="button"
      onClick={sec}
      aria-pressed={secili}
      aria-label={`${ad}, ${DURUM_ADI[durum]}${rozet ? `, ${rozet}` : ""}`}
      data-testid={testId}
      data-durum={durum}
      className={`group absolute flex flex-col items-center focus-visible:outline-none ${genis ? "min-w-11" : ""} ${sinif}`}
      style={{ ...style, ["--cap" as string]: cap, ["--yazi" as string]: yazi, ["--kenar" as string]: kenar, gap: `calc(var(--yazi) * 0.3)`, transform: "translate(-50%, calc(var(--cap) / -2))" }}
    >
      <span
        className={`relative grid h-(--cap) w-(--cap) place-items-center border-(length:--kenar) transition-[width,height,background-color] duration-300 motion-reduce:transition-none group-focus-visible:outline-3 group-focus-visible:outline-offset-3 group-focus-visible:outline-one-cikan ${
          parlak && !calisiyor ? "parlak" : DUGUM_RENGI[durum]
        } ${kare ? "rounded-[32%]" : "rounded-full"} ${calisiyor ? "hale [--hale:var(--canli)]" : ""} ${secili ? "border-metin" : "border-transparent group-hover:border-cizgi-koyu"}`}
      >
        <Simge ad={simge} className="h-[44%] w-[44%]" />
        {rozet && (
          <span className="absolute bottom-[calc(100%+0.3em)] left-1/2 -translate-x-1/2 whitespace-nowrap rounded-full bg-one-cikan px-[0.55em] py-[0.1em] text-(length:--yazi) font-bold leading-snug text-one-cikan-metin shadow-sm">
            {rozet}
          </span>
        )}
      </span>
      <span className="flex max-w-[calc(var(--yazi)*13)] flex-col items-center rounded-lg bg-zemin/85 px-[0.5em] py-px text-center text-(length:--yazi) font-semibold leading-snug text-metin">
        <span className="text-balance">{ad}</span>
        {alt && <span className="text-[0.78em] font-medium text-metin-ikincil @max-md:hidden">{alt}</span>}
      </span>
    </button>
  );
}
