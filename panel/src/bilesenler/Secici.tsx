"use client";

import { useEffect, useId, useRef, useState } from "react";
import { Simge } from "./simgeler";

export interface Secenek {
  deger: string;
  etiket?: string;
  aciklama?: string;
}

/**
 * Projeye uygun açılır seçim listesi (tarayıcının yerel listesi yerine). Klavye: ↑/↓, Enter, Esc.
 * Aynı değer gizli bir yerel <select name=...> ile de tutulur (form adı, erişilebilirlik ve otomatik testler).
 * Değer seçeneklerde yoksa "Seçim yapın" görünür; kullanıcı seçene kadar değer değişmez.
 */
export function Secici({
  name,
  deger,
  secenekler,
  degistir,
  vurgulu = false,
}: {
  name: string;
  deger: string;
  secenekler: Secenek[];
  degistir: (yeni: string) => void;
  vurgulu?: boolean;
}) {
  const [acik, setAcik] = useState(false);
  const [imlec, setImlec] = useState(0);
  const kok = useRef<HTMLDivElement>(null);
  const liste = useRef<HTMLUListElement>(null);
  const listeId = useId();
  const secili = secenekler.find((s) => s.deger === deger);

  useEffect(() => {
    if (!acik) return;
    const disari = (e: MouseEvent) => {
      if (!kok.current?.contains(e.target as Node)) setAcik(false);
    };
    document.addEventListener("mousedown", disari);
    return () => document.removeEventListener("mousedown", disari);
  }, [acik]);

  // Ekranın altında açılan liste görünür alana gelsin (telefonda alt çubuğun altında kalmasın).
  useEffect(() => {
    if (acik) liste.current?.scrollIntoView({ block: "nearest", behavior: "smooth" });
  }, [acik]);

  function ac() {
    setImlec(Math.max(0, secenekler.findIndex((s) => s.deger === deger)));
    setAcik(true);
  }

  function sec(d: string) {
    degistir(d);
    setAcik(false);
  }

  function tus(e: React.KeyboardEvent) {
    if (!acik && (e.key === "ArrowDown" || e.key === "Enter" || e.key === " ")) {
      e.preventDefault();
      ac();
      return;
    }
    if (!acik) return;
    if (e.key === "Escape") setAcik(false);
    else if (e.key === "ArrowDown") setImlec((i) => Math.min(secenekler.length - 1, i + 1));
    else if (e.key === "ArrowUp") setImlec((i) => Math.max(0, i - 1));
    else if (e.key === "Enter") sec(secenekler[imlec].deger);
    else return;
    e.preventDefault();
  }

  return (
    <div ref={kok} className="relative">
      <select name={name} value={deger} onChange={(e) => degistir(e.target.value)} className="sr-only" tabIndex={-1} aria-hidden>
        {!secili && <option value={deger}>Seçim yapın</option>}
        {secenekler.map((s) => (
          <option key={s.deger} value={s.deger}>
            {s.etiket ?? s.deger}
          </option>
        ))}
      </select>
      <button
        type="button"
        onClick={() => (acik ? setAcik(false) : ac())}
        onKeyDown={tus}
        aria-haspopup="listbox"
        aria-expanded={acik}
        aria-controls={listeId}
        data-testid={`secici-${name}`}
        className={`flex w-full items-center justify-between gap-2 rounded-xl border bg-white px-3 py-2 text-left text-sm shadow-xs transition hover:border-slate-400 focus:outline-none focus:ring-2 focus:ring-lacivert/20 dark:bg-slate-900/70 ${
          vurgulu ? "border-amber ring-2 ring-amber/30" : acik ? "border-lacivert ring-2 ring-lacivert/20" : "border-slate-300"
        }`}
      >
        <span className={`truncate font-medium ${secili ? "text-slate-800" : "text-slate-500"}`}>
          {secili ? (secili.etiket ?? secili.deger) : "Seçim yapın"}
        </span>
        <svg viewBox="0 0 20 20" className={`h-4 w-4 shrink-0 text-slate-400 transition ${acik ? "rotate-180" : ""}`} aria-hidden>
          <path d="M5 7l5 6 5-6" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </button>
      {acik && (
        <ul
          ref={liste}
          id={listeId}
          role="listbox"
          className="absolute z-30 mt-1.5 max-h-72 w-full scroll-mb-24 lg:scroll-mb-4 overflow-auto rounded-xl border border-slate-200 bg-white p-1.5 shadow-xl ring-1 ring-slate-900/5"
        >
          {secenekler.map((s, i) => {
            const seciliMi = s.deger === deger;
            return (
              <li
                key={s.deger}
                role="option"
                aria-selected={seciliMi}
                onMouseEnter={() => setImlec(i)}
                onClick={() => sec(s.deger)}
                className={`flex cursor-pointer items-start gap-2 rounded-lg px-3 py-2 text-sm transition ${
                  i === imlec ? "bg-amber-50 dark:bg-amber/15" : ""
                } ${seciliMi ? "font-semibold text-lacivert" : "text-slate-700"}`}
              >
                <span className={`mt-0.5 grid h-4 w-4 shrink-0 place-items-center ${seciliMi ? "text-amber" : "text-transparent"}`}>
                  <Simge ad="tamam" className="h-4 w-4" />
                </span>
                <span className="min-w-0">
                  <span className="block truncate">{s.etiket ?? s.deger}</span>
                  {s.aciklama && <span className="block text-xs font-normal text-slate-500">{s.aciklama}</span>}
                </span>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
