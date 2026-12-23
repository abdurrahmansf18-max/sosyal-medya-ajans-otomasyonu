"use client";

import { kart } from "@/bilesenler/ortak";
import { Simge, type SimgeAdi } from "@/bilesenler/simgeler";
import { usePanel } from "@/bilesenler/TemaSaglayici";
import { GORUNUMLER, ISILTILAR, kokSinifi, MODLAR, paletSinifi, tasarim, type Gorunum, type Isilti, type Mod, type Tema } from "@/lib/gorunum";

const MOD_SIMGESI: Record<Mod, SimgeAdi> = { dark: "ay", light: "gunes", otomatik: "telefon" };
const ISILTI_SIMGESI: Record<Isilti, SimgeAdi> = { kapali: "carpi", hafif: "kivilcim", guclu: "gunes" };

/** Tasarımın küçük örneği. Gerçek palet sınıflarıyla çizildiği için seçilince görülecek renklerin aynısıdır. */
function Onizleme({ gorunum, palet, tema, className = "" }: { gorunum: Gorunum; palet: string; tema: Tema; className?: string }) {
  const kapak = "rounded-[4px]";
  return (
    <span aria-hidden className={`${paletSinifi(gorunum, palet, tema)} isik block overflow-hidden bg-zemin p-2 ${className}`}>
      {gorunum === "gozlemevi" ? (
        <span className="flex h-full flex-col items-center justify-between">
          <i className="flex h-2.5 w-4/5 items-center gap-1 rounded-full bg-yuzey px-1">
            <i className="h-1.5 w-1/4 rounded-full bg-metin" />
            <i className="h-1 w-1/5 rounded-full bg-cizgi-koyu" />
            <i className="h-1 w-1/5 rounded-full bg-cizgi-koyu" />
          </i>
          <i className="flex items-center gap-1">
            <i className={`h-7 w-4 bg-one-cikan opacity-60 ${kapak}`} />
            <i className={`hale h-10 w-6 border-2 border-ana bg-one-cikan ${kapak}`} />
            <i className={`h-7 w-4 bg-one-cikan opacity-60 ${kapak}`} />
          </i>
          <i className="flex w-full items-center justify-center gap-1.5">
            <i className="h-1.5 w-1.5 rounded-full bg-canli" />
            <i className="parlak h-2.5 w-2/5 rounded-full" />
            <i className="h-1.5 w-1.5 rounded-full bg-tamam" />
          </i>
        </span>
      ) : (
        <span className="flex h-full gap-1.5">
          <i className="kart flex w-3 flex-col items-center gap-1 !rounded-md py-1">
            <i className="parlak h-1.5 w-1.5 rounded-sm" />
            <i className="h-1 w-1 rounded-sm bg-cizgi-koyu" />
            <i className="h-1 w-1 rounded-sm bg-cizgi-koyu" />
          </i>
          <span className="flex min-w-0 flex-1 flex-col gap-1">
            <i className="kart relative flex min-h-0 flex-1 flex-col justify-end gap-1 !rounded-md p-1.5">
              <i className={`hale absolute right-2 top-1/2 h-9 w-5 -translate-y-1/2 bg-one-cikan ${kapak}`} />
              <i className="h-1.5 w-1/2 rounded-full bg-metin" />
              <i className="parlak h-2 w-1/3 rounded-full" />
            </i>
            <i className="flex h-3 gap-1">
              <i className="h-full flex-1 rounded-sm bg-one-cikan" />
              <i className="h-full flex-1 rounded-sm bg-canli" />
              <i className="h-full flex-1 rounded-sm bg-tamam" />
            </i>
          </span>
        </span>
      )}
    </span>
  );
}

const cerceve = (secili: boolean) =>
  `relative overflow-hidden rounded-xl border-2 text-left text-sm transition focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-one-cikan ${
    secili ? "border-vurgu" : "border-cizgi hover:border-cizgi-koyu"
  }`;

function SeciliIsareti() {
  return (
    <span className="parlak grid h-6 w-6 shrink-0 place-items-center rounded-full">
      <Simge ad="tamam" className="h-3.5 w-3.5" />
    </span>
  );
}

function Secenekler<T extends string>({ ad, simge, secenekler, simgeler, deger, sec, onEk }: {
  ad: string;
  simge: SimgeAdi;
  secenekler: { deger: T; ad: string }[];
  simgeler: Record<T, SimgeAdi>;
  deger: T;
  sec: (d: T) => void;
  onEk: string;
}) {
  return (
    <div className="min-w-0">
      <AltBaslik simge={simge}>{ad}</AltBaslik>
      <div role="radiogroup" aria-label={ad} className="flex rounded-xl bg-yuzey-alt p-1">
        {secenekler.map((s) => (
          <button
            key={s.deger}
            type="button"
            role="radio"
            aria-checked={deger === s.deger}
            onClick={() => sec(s.deger)}
            data-testid={`${onEk}-${s.deger}`}
            className={`flex h-11 min-w-0 flex-1 items-center justify-center gap-1.5 rounded-lg px-2 text-sm font-semibold transition focus-visible:outline-3 focus-visible:outline-one-cikan ${
              deger === s.deger ? "bg-one-cikan text-one-cikan-metin" : "text-metin hover:bg-yuzey-uzeri"
            }`}
          >
            <Simge ad={simgeler[s.deger]} className="h-4 w-4 shrink-0" />
            {s.ad}
          </button>
        ))}
      </div>
    </div>
  );
}

function AltBaslik({ simge, children }: { simge: SimgeAdi; children: React.ReactNode }) {
  return (
    <h3 className="mb-2 mt-5 flex items-center gap-2 text-sm font-semibold text-metin">
      <Simge ad={simge} className="h-4 w-4 text-vurgu" />
      {children}
    </h3>
  );
}

/** Ayarlar ekranının "Görünüm" bölümü. Anında uygulanır, bu tarayıcıda saklanır. */
export function GorunumSecimi() {
  const { secim, tema, sec } = usePanel();
  const { gorunum, paletler, mod, isilti } = secim;
  return (
    <section className={kart} data-testid="gorunum" data-secili={kokSinifi(secim, tema)}>
      <h2 className="flex items-center gap-2 font-semibold text-metin">
        <Simge ad="palet" className="h-5 w-5 text-vurgu" />
        Görünüm
      </h2>
      <p className="mt-0.5 text-sm text-metin-soluk">Seçtiğin an uygulanır. Her cihaz kendi seçimini hatırlar.</p>

      <AltBaslik simge="panel">Tasarım</AltBaslik>
      <div role="radiogroup" aria-label="Tasarım" className="grid gap-3 sm:grid-cols-2">
        {GORUNUMLER.map((g) => (
          <button
            key={g.deger}
            type="button"
            role="radio"
            aria-checked={g.deger === gorunum}
            onClick={() => sec({ gorunum: g.deger })}
            data-testid={`gorunum-${g.deger}`}
            className={cerceve(g.deger === gorunum)}
          >
            <Onizleme gorunum={g.deger} palet={paletler[g.deger]} tema={tema} className="h-28 sm:h-36" />
            <span className="flex items-center gap-3 p-3">
              <span className="min-w-0 flex-1">
                <span className="block font-semibold text-metin">{g.ad}</span>
                <span className="block text-metin-ikincil">{g.aciklama}</span>
              </span>
              {g.deger === gorunum && <SeciliIsareti />}
            </span>
          </button>
        ))}
      </div>

      <AltBaslik simge="palet">Renk paleti</AltBaslik>
      <div role="radiogroup" aria-label="Renk paleti" className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {tasarim(gorunum).paletler.map((p) => {
          const secili = p.deger === paletler[gorunum];
          return (
            <button
              key={p.deger}
              type="button"
              role="radio"
              aria-checked={secili}
              onClick={() => sec({ paletler: { ...paletler, [gorunum]: p.deger } })}
              data-testid={`palet-${p.deger}`}
              className={cerceve(secili)}
            >
              <span className="grid grid-cols-2">
                <Onizleme gorunum={gorunum} palet={p.deger} tema="dark" className="h-24" />
                <Onizleme gorunum={gorunum} palet={p.deger} tema="light" className="h-24" />
              </span>
              <span className="flex min-h-12 items-center justify-between gap-2 px-3 py-2 font-semibold text-metin">
                {p.ad}
                {secili && <SeciliIsareti />}
              </span>
            </button>
          );
        })}
      </div>
      <p className="mt-2 text-sm text-metin-soluk">Her kartın solu koyu, sağı aydınlık halidir.</p>

      <div className="grid gap-x-6 lg:grid-cols-2">
        <Secenekler ad="Mod" simge="ay" secenekler={MODLAR} simgeler={MOD_SIMGESI} deger={mod} sec={(d) => sec({ mod: d })} onEk="mod" />
        <Secenekler ad="Işıltı ve parlaklık" simge="kivilcim" secenekler={ISILTILAR} simgeler={ISILTI_SIMGESI} deger={isilti} sec={(d) => sec({ isilti: d })} onEk="isilti" />
      </div>
      {mod === "otomatik" && <p className="mt-2 text-sm text-metin-soluk">Cihazın koyu moda geçince panel de geçer.</p>}
    </section>
  );
}
