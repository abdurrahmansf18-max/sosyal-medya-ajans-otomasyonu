"use client";

import { Uyari } from "../ortak";
import { Simge } from "../simgeler";
import type { useDikte } from "./useDikte";

type Dikte = ReturnType<typeof useDikte>;

const ETIKET = {
  kapali: "Mikrofonu aç ve konuş",
  aciliyor: "Mikrofon açılıyor",
  dinliyor: "Konuşmayı bitir",
  netlesiyor: "Yazı netleştiriliyor",
};

/** Bir kez basınca açılır, yeniden basınca kapanır. Halkanın genişliği duyulan sesi gösterir. */
export function MikrofonDugmesi({ dikte, onClick }: { dikte: Dikte; onClick: () => void }) {
  const { asama, seviye } = dikte;
  const dinliyor = asama === "dinliyor";
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={asama === "aciliyor" || asama === "netlesiyor"}
      aria-pressed={dinliyor}
      aria-label={ETIKET[asama]}
      title={ETIKET[asama]}
      data-testid="mikrofon"
      // Halka sesin gücüyle büyür; en çok 7 px, yandaki düğmelere (8 px aralık) taşmaz.
      style={dinliyor ? { boxShadow: `0 0 0 ${Math.min(7, 2 + seviye * 50).toFixed(1)}px color-mix(in oklab, var(--canli) 35%, transparent)` } : undefined}
      className={`grid h-11 w-11 shrink-0 place-items-center rounded-full transition focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-one-cikan disabled:cursor-not-allowed ${
        dinliyor ? "bg-canli text-canli-metin" : "border border-cizgi-koyu bg-yuzey text-metin hover:bg-yuzey-uzeri"
      }`}
    >
      {asama === "aciliyor" || asama === "netlesiyor" ? (
        <Simge ad="yenile" className="h-5 w-5 animate-spin" />
      ) : dinliyor ? (
        <span className="h-3.5 w-3.5 rounded-[3px] bg-current" aria-hidden />
      ) : (
        <Simge ad="mikrofon" className="h-5 w-5" />
      )}
    </button>
  );
}

const dakika = (sn: number) => `${Math.floor(sn / 60)}:${String(sn % 60).padStart(2, "0")}`;

/** Mesaj kutusunun üstündeki satır: dinliyor mu, ne kadar oldu, ne yapılmalı. Kapalıyken yalnızca varsa hatayı gösterir. */
export function DikteDurumSatiri({ dikte }: { dikte: Dikte }) {
  const { asama, sureSn, hata, hatayiKapat, vazgec } = dikte;
  if (asama === "kapali") {
    if (!hata) return null;
    return (
      <div data-testid="dikte-hata" className="[&>*]:mt-0">
        <Uyari tur="uyari">
          <span className="flex items-start justify-between gap-3">
            {hata}
            <button type="button" onClick={hatayiKapat} aria-label="Uyarıyı kapat" className="shrink-0">
              <Simge ad="carpi" />
            </button>
          </span>
        </Uyari>
      </div>
    );
  }
  return (
    <div className="mb-2 flex min-h-9 items-center gap-2 text-xs text-metin-ikincil" data-testid="dikte-durum">
      {asama === "dinliyor" ? (
        <>
          <span className="h-2 w-2 shrink-0 animate-pulse rounded-full bg-canli" aria-hidden />
          <span className="font-semibold text-canli-yazi">Dinliyorum</span>
          <span className="tabular-nums">{dakika(sureSn)}</span>
          <span className="truncate max-sm:hidden">Bitince mikrofona yeniden basın; yazı netleşir, göndermeden düzeltebilirsiniz.</span>
          <button type="button" onClick={vazgec} className="ml-auto shrink-0 rounded-lg px-3 py-2 font-semibold text-metin hover:bg-yuzey-uzeri" data-testid="dikte-vazgec">
            Vazgeç
          </button>
        </>
      ) : (
        <span role="status">{asama === "aciliyor" ? "Mikrofon açılıyor…" : "Yazı netleştiriliyor…"}</span>
      )}
    </div>
  );
}
