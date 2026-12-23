"use client";

import { createContext, useCallback, useContext, useEffect, useState } from "react";
import { kokSinifi, secimCerezleri, zeminRengi, type Secim, type Tema } from "@/lib/gorunum";

interface PanelBaglam {
  secim: Secim;
  /** Şu an görünen tema; otomatik modda cihazın ayarından gelir. */
  tema: Tema;
  sec: (yeni: Partial<Secim>) => void;
  temaDegistir: () => void;
}

const Baglam = createContext<PanelBaglam | null>(null);

export function usePanel() {
  return useContext(Baglam)!;
}

const BIR_YIL_SN = 365 * 24 * 3600;

export function PanelSaglayici({ baslangic, children }: { baslangic: Secim; children: React.ReactNode }) {
  const [secim, setSecim] = useState(baslangic);
  const [cihazKoyu, setCihazKoyu] = useState(false);
  const tema: Tema = secim.mod === "otomatik" ? (cihazKoyu ? "dark" : "light") : secim.mod;

  useEffect(() => {
    const m = window.matchMedia("(prefers-color-scheme: dark)");
    const oku = () => setCihazKoyu(m.matches);
    oku();
    m.addEventListener("change", oku);
    return () => m.removeEventListener("change", oku);
  }, []);

  useEffect(() => {
    // İlk çizimde otomatik modun koyu sınıfını sayfadaki kısa kod ekler; state okunana kadar ona dokunma.
    if (secim.mod === "otomatik" && cihazKoyu !== window.matchMedia("(prefers-color-scheme: dark)").matches) return;
    document.documentElement.className = kokSinifi(secim, tema);
    document.querySelector('meta[name="theme-color"]')?.setAttribute("content", zeminRengi(secim, tema));
  }, [secim, tema, cihazKoyu]);

  const sec = useCallback((yeni: Partial<Secim>) => setSecim((onceki) => ({ ...onceki, ...yeni })), []);
  const temaDegistir = useCallback(() => sec({ mod: tema === "dark" ? "light" : "dark" }), [sec, tema]);

  useEffect(() => {
    if (secim === baslangic) return;
    for (const [ad, deger] of secimCerezleri(secim)) document.cookie = `${ad}=${deger}; path=/; max-age=${BIR_YIL_SN}; samesite=lax`;
  }, [secim, baslangic]);

  return <Baglam.Provider value={{ secim, tema, sec, temaDegistir }}>{children}</Baglam.Provider>;
}
