"use client";

import { useEffect, useRef, useState } from "react";
import { Simge } from "./simgeler";

/**
 * Uzayabilen liste için alan: belli bir boydan sonra sayfayı uzatmaz, kendi içinde kayar.
 * - Devamı olduğu görünür: kenar solar, altta "Devamı" düğmesi çıkar; yukarıda kalan varsa üst kenar da solar.
 * - Klavyeyle kayar: kayan alan sekme (Tab) ile seçilir, ok tuşları ve Page Down çalışır.
 * - Telefonda parmak hapsolmaz: alan ekranın en çok yarısı kadardır; liste bitince kaydırma sayfaya geçer.
 * Liste kısaysa hiçbir şey değişmez (sınır, düğme ve solma yalnızca kayacak kadar uzunsa görünür).
 */
export function KaydirmaliAlan({
  etiket,
  children,
  boy = "max-h-[min(34rem,55svh)]",
  className = "",
  testid,
}: {
  /** Ekran okuyucu için alanın adı ("Paylaşılan videolar" gibi). */
  etiket: string;
  children: React.ReactNode;
  /** En çok boy (Tailwind sınıfı). */
  boy?: string;
  className?: string;
  testid?: string;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [ust, setUst] = useState(false);
  const [alt, setAlt] = useState(false);

  useEffect(() => {
    const e = ref.current;
    if (!e) return;
    const olc = () => {
      setUst(e.scrollTop > 4);
      setAlt(e.scrollTop + e.clientHeight < e.scrollHeight - 4);
    };
    olc();
    const ro = new ResizeObserver(olc);
    ro.observe(e);
    for (const k of e.children) ro.observe(k);
    e.addEventListener("scroll", olc, { passive: true });
    return () => {
      ro.disconnect();
      e.removeEventListener("scroll", olc);
    };
  }, []);

  const kayar = ust || alt;
  const maske = kayar
    ? `linear-gradient(to bottom, ${ust ? "transparent, #000 2.5rem" : "#000, #000"}, ${alt ? "#000 calc(100% - 4rem), transparent" : "#000"})`
    : undefined;

  function devami() {
    const e = ref.current;
    if (!e) return;
    const yavas = !window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    e.scrollBy({ top: e.clientHeight * 0.8, behavior: yavas ? "smooth" : "auto" });
  }

  return (
    <div className={`relative ${className}`} data-testid={testid} data-kayar={kayar || undefined}>
      <div
        ref={ref}
        role={kayar ? "region" : undefined}
        aria-label={kayar ? `${etiket}, kaydırılabilir liste` : undefined}
        tabIndex={kayar ? 0 : undefined}
        className={`${boy} overflow-y-auto rounded-xl [scrollbar-width:thin] focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-one-cikan ${kayar ? "pr-2" : ""}`}
        style={{ maskImage: maske, WebkitMaskImage: maske }}
      >
        {children}
      </div>
      {alt && (
        // Fare ve dokunma için kısayol; klavyede alanın kendisi kayar, o yüzden sekme sırasına girmez.
        <button
          type="button"
          tabIndex={-1}
          aria-hidden
          onClick={devami}
          className="absolute bottom-0 left-1/2 inline-flex -translate-x-1/2 items-center gap-1.5 rounded-full bg-yuzey-uzeri px-3.5 py-1.5 text-xs font-semibold text-metin shadow-lg ring-1 ring-cizgi transition hover:text-vurgu"
          data-testid="devami"
        >
          <Simge ad="asagi" className="h-3.5 w-3.5" />
          Devamı
        </button>
      )}
    </div>
  );
}
