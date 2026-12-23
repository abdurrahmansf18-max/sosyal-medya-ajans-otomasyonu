"use client";

import { useRouter } from "next/navigation";
import { createContext, useCallback, useContext, useEffect, useState } from "react";
import { GORUNUM_CEREZI, kokSinifi, TEMA_CEREZI, zeminRengi, type Gorunum, type Tema } from "@/lib/gorunum";
import { Simge, type SimgeAdi } from "./simgeler";

interface PanelBaglam {
  gorunum: Gorunum;
  gorunumSec: (yeni: Gorunum) => void;
  tema: Tema;
  temaDegistir: () => void;
  komutAcik: boolean;
  komutAc: () => void;
}

const Baglam = createContext<PanelBaglam>({
  gorunum: "gozlemevi",
  gorunumSec: () => {},
  tema: "dark",
  temaDegistir: () => {},
  komutAcik: false,
  komutAc: () => {},
});

export function usePanel() {
  return useContext(Baglam);
}

interface KomutOgesi {
  id: string;
  baslik: string;
  alt: string;
  yol: string;
  simge: SimgeAdi;
  grup: string;
}

const KOMUTLAR: KomutOgesi[] = [
  { id: "genel", baslik: "Özet", alt: "Onay bekleyenler, son videolar ve sistem durumu", yol: "/", simge: "panel", grup: "Gezinme" },
  { id: "canli", baslik: "Canlı Akış", alt: "Ajanların şu an ne yaptığı; büyütme ve baştan izleme", yol: "/canli", simge: "kivilcim", grup: "Gezinme" },
  { id: "onay", baslik: "Onay", alt: "Bekleyen videoları izle; onaylanan otomatik yayınlanır", yol: "/onay", simge: "onay", grup: "Gezinme" },
  { id: "gecmis", baslik: "Videolar", alt: "Yayınlanan, onaylı ve reddedilen videoların geçmişi", yol: "/gecmis", simge: "video", grup: "Gezinme" },
  { id: "analiz", baslik: "Analiz", alt: "Instagram performansı, öne çıkan videolar ve ajanın konu önerileri", yol: "/analiz", simge: "grafik", grup: "Gezinme" },
  { id: "calistirmalar", baslik: "Çalıştırmalar", alt: "Yeni video üretimi veya analiz başlat", yol: "/calistirmalar", simge: "calistir", grup: "Gezinme" },
  { id: "akislar", baslik: "n8n Akışları", alt: "Canlı 3B akış haritası ve n8n durumu", yol: "/akislar", simge: "akis", grup: "Gezinme" },
  { id: "sohbet", baslik: "Sohbet", alt: "Şefle konuş ve içerik yönlendirmesi ver", yol: "/sohbet", simge: "sohbet", grup: "Gezinme" },
  { id: "ayarlar", baslik: "Ayarlar", alt: "Görünüm, video türü ve üretim modelleri", yol: "/ayarlar", simge: "ayar", grup: "Gezinme" },
];

const BIR_YIL_SN = 365 * 24 * 3600;

export function PanelSaglayici({
  baslangic,
  children,
}: {
  baslangic: { gorunum: Gorunum; tema: Tema };
  children: React.ReactNode;
}) {
  const [secim, setSecim] = useState(baslangic);
  const { gorunum, tema } = secim;
  const [komutAcik, setKomutAcik] = useState(false);
  const [sorgu, setSorgu] = useState("");
  const [secili, setSecili] = useState(0);
  const router = useRouter();

  useEffect(() => {
    document.documentElement.className = kokSinifi(secim);
    document.querySelector('meta[name="theme-color"]')?.setAttribute("content", zeminRengi(secim));
  }, [secim]);

  const degistir = useCallback((yeni: Partial<typeof baslangic>) => {
    setSecim((onceki) => ({ ...onceki, ...yeni }));
    for (const [ad, deger] of [
      [GORUNUM_CEREZI, yeni.gorunum],
      [TEMA_CEREZI, yeni.tema],
    ]) {
      if (deger) document.cookie = `${ad}=${deger}; path=/; max-age=${BIR_YIL_SN}; samesite=lax`;
    }
  }, []);

  const gorunumSec = useCallback((yeni: Gorunum) => degistir({ gorunum: yeni }), [degistir]);
  const temaDegistir = useCallback(() => degistir({ tema: tema === "dark" ? "light" : "dark" }), [degistir, tema]);

  useEffect(() => {
    const tus = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setKomutAcik((a) => !a);
        setSorgu("");
        setSecili(0);
      } else if (e.key === "Escape") {
        setKomutAcik(false);
      }
    };
    window.addEventListener("keydown", tus);
    return () => window.removeEventListener("keydown", tus);
  }, []);

  const filtreli = KOMUTLAR.filter((k) => {
    const q = sorgu.trim().toLowerCase();
    if (!q) return true;
    return k.baslik.toLowerCase().includes(q) || k.alt.toLowerCase().includes(q) || k.yol.includes(q);
  });

  function git(yol: string) {
    setKomutAcik(false);
    setSorgu("");
    router.push(yol);
  }

  return (
    <Baglam.Provider value={{ gorunum, gorunumSec, tema, temaDegistir, komutAcik, komutAc: () => setKomutAcik(true) }}>
      {children}
      {komutAcik && (
        <div
          className="fixed inset-0 z-50 flex items-start justify-center bg-slate-950/60 px-4 pt-[max(1rem,env(safe-area-inset-top))] backdrop-blur-xs sm:pt-[14vh]"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) setKomutAcik(false);
          }}
          role="dialog"
          aria-modal="true"
          aria-label="Hızlı gezinme"
        >
          <div className="yuzey w-full max-w-lg overflow-hidden rounded-2xl border shadow-2xl">
            <div className="flex items-center gap-3 border-b px-4 py-3">
              <Simge ad="ara" className="h-4 w-4 text-slate-400" />
              <input
                autoFocus
                value={sorgu}
                onChange={(e) => {
                  setSorgu(e.target.value);
                  setSecili(0);
                }}
                onKeyDown={(e) => {
                  if (e.key === "ArrowDown") {
                    e.preventDefault();
                    setSecili((i) => Math.min(Math.max(filtreli.length - 1, 0), i + 1));
                  } else if (e.key === "ArrowUp") {
                    e.preventDefault();
                    setSecili((i) => Math.max(0, i - 1));
                  } else if (e.key === "Enter" && filtreli[secili]) {
                    e.preventDefault();
                    git(filtreli[secili].yol);
                  }
                }}
                placeholder="Ekran veya işlem ara…"
                className="min-w-0 flex-1 bg-transparent text-sm outline-none placeholder:text-slate-400"
              />
              <kbd className="rounded border px-1.5 py-0.5 font-mono text-[10px] text-slate-400 max-lg:hidden">ESC</kbd>
              <button type="button" aria-label="Kapat" onClick={() => setKomutAcik(false)} className="-mr-2 grid w-11 place-items-center text-metin-soluk lg:hidden">
                <Simge ad="carpi" className="h-5 w-5" />
              </button>
            </div>
            <ul className="max-h-[50dvh] overflow-y-auto p-2 lg:max-h-80">
              {filtreli.map((k, i) => (
                <li key={k.id}>
                  <button
                    type="button"
                    onMouseEnter={() => setSecili(i)}
                    onClick={() => git(k.yol)}
                    className={`flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left transition ${
                      i === secili ? "bg-lacivert/10 text-lacivert" : "hover:bg-slate-50"
                    }`}
                  >
                    <span className={`grid h-8 w-8 shrink-0 place-items-center rounded-lg ${i === secili ? "bg-lacivert text-white" : "bg-slate-100 text-slate-600"}`}>
                      <Simge ad={k.simge} className="h-4 w-4" />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block text-sm font-semibold">{k.baslik}</span>
                      <span className="block truncate text-xs text-slate-500">{k.alt}</span>
                    </span>
                    <Simge ad="sag" className="h-4 w-4 text-slate-400" />
                  </button>
                </li>
              ))}
              {filtreli.length === 0 && <li className="py-8 text-center text-sm text-slate-500">Eşleşen ekran bulunamadı.</li>}
            </ul>
            <div className="yuzey-alt flex items-center justify-between border-t px-4 py-2 text-[11px] text-slate-500">
              <span className="max-lg:hidden">↑↓ seç · Enter aç</span>
              <button type="button" onClick={temaDegistir} className="inline-flex items-center gap-1.5 font-semibold hover:underline">
                <Simge ad={tema === "dark" ? "gunes" : "ay"} className="h-3.5 w-3.5" />
                {tema === "dark" ? "Aydınlık moda geç" : "Koyu moda geç"}
              </button>
            </div>
          </div>
        </div>
      )}
    </Baglam.Provider>
  );
}
