"use client";

import { kart } from "@/bilesenler/ortak";
import { Simge } from "@/bilesenler/simgeler";
import { usePanel } from "@/bilesenler/TemaSaglayici";
import { GORUNUMLER, kokSinifi, type Gorunum } from "@/lib/gorunum";

/** Görünümün küçük örneği; kendi renkleriyle çizilir (seçili görünümden bağımsız). */
const ORNEK: Record<Gorunum, { zemin: string; yuzey: string; ana: string; yan: string }> = {
  gozlemevi: { zemin: "#1c1124", yuzey: "#46325a", ana: "#ffb48a", yan: "#c8b2ff" },
  klasik: { zemin: "#f4f6fa", yuzey: "#cbd5e1", ana: "#16306e", yan: "#f5b428" },
};

/** Ayarlar ekranının "Görünüm" bölümü. Anında uygulanır, bu tarayıcıda saklanır. */
export function GorunumSecimi() {
  const { gorunum, gorunumSec, tema, temaDegistir } = usePanel();
  return (
    <section className={kart} data-testid="gorunum" data-secili={kokSinifi({ gorunum, tema })}>
      <h2 className="font-semibold text-metin">Görünüm</h2>
      <p className="mt-0.5 text-sm text-metin-soluk">Hemen uygulanır ve yalnızca bu tarayıcıda geçerlidir.</p>

      <div role="radiogroup" aria-label="Görünüm" className="mt-4 grid gap-3 sm:grid-cols-2">
        {GORUNUMLER.map((g) => {
          const secili = g.deger === gorunum;
          const o = ORNEK[g.deger];
          return (
            <button
              key={g.deger}
              type="button"
              role="radio"
              aria-checked={secili}
              onClick={() => gorunumSec(g.deger)}
              data-testid={`gorunum-${g.deger}`}
              className={`flex items-center gap-4 rounded-xl border-2 p-3 text-left text-sm transition focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-one-cikan ${
                secili ? "border-vurgu" : "border-cizgi hover:border-cizgi-koyu"
              }`}
            >
              <span aria-hidden className="grid h-14 w-20 shrink-0 grid-cols-3 content-between rounded-lg p-2" style={{ background: o.zemin }}>
                <i className="col-span-3 h-2 rounded-full" style={{ background: o.yuzey }} />
                <i className="col-span-2 mr-1.5 h-5 rounded" style={{ background: o.yan }} />
                <i className="h-5 rounded" style={{ background: o.ana }} />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block font-semibold text-metin">{g.ad}</span>
                <span className="block text-metin-ikincil">{g.aciklama}</span>
              </span>
              {secili && <Simge ad="tamam" className="h-5 w-5 shrink-0 text-vurgu" />}
            </button>
          );
        })}
      </div>

      <div role="radiogroup" aria-label="Mod" className="mt-4 inline-flex rounded-xl bg-yuzey-alt p-1">
        {(["dark", "light"] as const).map((t) => (
          <button
            key={t}
            type="button"
            role="radio"
            aria-checked={tema === t}
            onClick={() => tema !== t && temaDegistir()}
            data-testid={`mod-${t}`}
            className={`flex h-10 items-center gap-2 rounded-lg px-4 text-sm font-semibold transition ${
              tema === t ? "bg-one-cikan text-one-cikan-metin" : "text-metin hover:bg-yuzey-uzeri"
            }`}
          >
            <Simge ad={t === "dark" ? "ay" : "gunes"} className="h-4 w-4" />
            {t === "dark" ? "Koyu" : "Aydınlık"}
          </button>
        ))}
      </div>
    </section>
  );
}
