"use client";

import { useState } from "react";
import { kart, KartBasligi } from "@/bilesenler/ortak";
import { Secici } from "@/bilesenler/Secici";
import { Simge } from "@/bilesenler/simgeler";
import { elleDegistir, etkinAyar, gecerliSecim, mimariSec, mirasEffort, type AjanMimarileri, type AjanModelleriAyari } from "@/lib/ajan-modelleri";

const MODEL_ADI: Record<string, string> = { opus: "Opus", sonnet: "Sonnet" };

const EFFORT: [string, string, string][] = [
  ["low", "Düşük", "En hızlı, en az kullanım"],
  ["medium", "Orta", "Günlük işler için dengeli"],
  ["high", "Yüksek", "Denetim ve doğruluk isteyen işler"],
  ["xhigh", "Çok yüksek", "Daha derin düşünme, daha çok kullanım"],
  ["max", "En yüksek", "Kullanım limitini en hızlı tüketir"],
];
const EFFORT_ADI = Object.fromEntries(EFFORT.map(([deger, ad]) => [deger, ad]));
const EFFORT_SECENEKLERI = EFFORT.map(([deger, etiket, aciklama]) => ({ deger, etiket, aciklama }));

const AJANLAR: Record<string, [string, string]> = {
  sef: ["Şef", "Yönetim, karar ve son kalite kontrolü"],
  konu: ["Konu", "Konu seçimi"],
  senaryo: ["Senaryo", "Reels senaryosu"],
  dogrulama: ["Doğrulama", "Bilimsel doğruluk"],
  "video-yonetmeni": ["Video yönetmeni", "Sahne planı"],
  threejs: ["Three.js", "3B sahne kodu"],
  yayin: ["Yayın", "Paylaşım metni"],
  analiz: ["Analiz", "İstatistik yorumu"],
};
const ajanAdi = (a: string) => AJANLAR[a]?.[0] ?? a;

const MIMARILER: Record<string, [string, string]> = {
  karma: ["Karma", "Kritik işlerde Opus, diğer ajanlarda Sonnet"],
  tam_opus: ["Tam Opus", "Bütün ajanlar Opus'u ve effort seviyesini miras alır"],
};

/** Ayarlar ekranının "Ajan Modelleri" bölümü: hazır mimari, effort ve ajan ajan elle ayar. */
export function AjanModelleri({
  deger,
  kayitli,
  mimariler,
  degistir,
}: {
  deger?: AjanModelleriAyari;
  kayitli?: AjanModelleriAyari;
  mimariler: AjanMimarileri;
  degistir: (yeni: AjanModelleriAyari) => void;
}) {
  const ayar = etkinAyar(deger, mimariler);
  const eski = etkinAyar(kayitli, mimariler);
  const ajanlar = Object.keys(mimariler.mimariler[ayar.mimari]);
  const elleSayisi = Object.keys(ayar.elle ?? {}).length;
  const [elleAcik, setElleAcik] = useState(elleSayisi > 0);
  const sonnetVar = ajanlar.some((a) => gecerliSecim(a, ayar, mimariler).model === "sonnet");

  return (
    <section className={kart} data-testid="ajan-modelleri">
      <KartBasligi simge="beyin" alt="Yeni başlayan işlerde ve sohbette geçerli olur; süren işi değiştirmez.">
        Ajan Modelleri
      </KartBasligi>

      <div role="radiogroup" aria-label="Ajan mimarisi" className="mt-4 grid gap-3 sm:grid-cols-2">
        {Object.entries(mimariler.mimariler).map(([id, modeller]) => {
          const secili = id === ayar.mimari;
          const [ad, aciklama] = MIMARILER[id] ?? [id, ""];
          return (
            <button
              key={id}
              type="button"
              role="radio"
              aria-checked={secili}
              data-testid={`mimari-${id}`}
              onClick={() => degistir(mimariSec(ayar, id))}
              className={`flex flex-col rounded-xl border-2 p-4 text-left text-sm transition focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-one-cikan ${
                secili ? "border-vurgu" : "border-cizgi hover:border-cizgi-koyu"
              }`}
            >
              <span className="flex items-center justify-between gap-2">
                <span className="font-semibold text-slate-900">{ad}</span>
                <span className={`grid h-5 w-5 place-items-center rounded-full border ${secili ? "border-ana bg-ana text-ana-metin" : "border-cizgi-koyu text-transparent"}`}>
                  <Simge ad="tamam" className="h-3 w-3" />
                </span>
              </span>
              <span className="mt-1 text-slate-600">{aciklama}</span>
              <span className="mt-2 space-y-0.5 text-xs text-slate-500">
                {["opus", "sonnet"].map((m) => {
                  const adlar = Object.keys(modeller).filter((a) => modeller[a] === m).map(ajanAdi);
                  return adlar.length > 0 && (
                    <span key={m} className="block">
                      <span className="font-semibold text-slate-700">{MODEL_ADI[m]}:</span> {adlar.join(", ")}
                    </span>
                  );
                })}
              </span>
            </button>
          );
        })}
      </div>

      <div className="mt-5 grid gap-5 sm:grid-cols-2">
        {(["opus_effort", "sonnet_effort"] as const).filter((alan) => alan === "opus_effort" || sonnetVar).map((alan) => (
          <div key={alan} className="flex flex-col text-sm">
            <span className="mb-1.5 font-semibold text-slate-800">{alan === "opus_effort" ? "Opus effort" : "Sonnet effort"}</span>
            <Secici
              name={`ajan_modelleri.${alan}`}
              etiket={alan === "opus_effort" ? "Opus effort" : "Sonnet effort"}
              deger={ayar[alan]}
              degistir={(d) => degistir({ ...ayar, [alan]: d })}
              secenekler={EFFORT_SECENEKLERI}
              vurgulu={ayar[alan] !== eski[alan]}
            />
          </div>
        ))}
      </div>

      <details className="mt-5 text-sm" open={elleAcik} onToggle={(e) => setElleAcik(e.currentTarget.open)}>
        <summary className="flex cursor-pointer list-none items-center justify-between gap-3 font-semibold text-slate-600" data-testid="elle-ayar">
          <span>Ajan ajan elle ayarla</span>
          <span className="flex items-center gap-2 text-xs font-normal text-slate-500">
            {elleSayisi > 0 ? `${elleSayisi} ajan elle ayarlı` : "Hepsi miras alıyor"}
            <svg viewBox="0 0 20 20" className={`h-4 w-4 text-slate-400 transition ${elleAcik ? "rotate-180" : ""}`} aria-hidden>
              <path d="M5 7l5 6 5-6" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </span>
        </summary>
        {elleSayisi > 0 && <p className="mt-2 text-xs text-slate-500">Yukarıdan bir mimari seçmek elle ayarları kaldırır.</p>}
        <div className="mt-3 divide-y divide-slate-100">
          {ajanlar.map((a) => {
            const elle = ayar.elle?.[a];
            const eskiElle = eski.elle?.[a];
            const mirasModel = mimariler.mimariler[ayar.mimari][a];
            const effortMirasi = mirasEffort(elle?.model ?? mirasModel, ayar);
            return (
              <div key={a} className="grid items-center gap-2 py-2.5 sm:grid-cols-[minmax(0,1fr)_11rem_11rem] sm:gap-3">
                <div className="min-w-0">
                  <div className="font-semibold text-slate-800">{ajanAdi(a)}</div>
                  <div className="truncate text-xs text-slate-500">{AJANLAR[a]?.[1]}</div>
                </div>
                <Secici
                  name={`ajan_modelleri.elle.${a}.model`}
                  etiket={`${ajanAdi(a)} modeli`}
                  deger={elle?.model ?? ""}
                  degistir={(d) => degistir(elleDegistir(ayar, a, "model", d))}
                  secenekler={[{ deger: "", etiket: `Miras: ${MODEL_ADI[mirasModel]}` }, ...Object.entries(MODEL_ADI).map(([d, etiket]) => ({ deger: d, etiket }))]}
                  vurgulu={elle?.model !== eskiElle?.model}
                />
                <Secici
                  name={`ajan_modelleri.elle.${a}.effort`}
                  etiket={`${ajanAdi(a)} effort`}
                  deger={elle?.effort ?? ""}
                  degistir={(d) => degistir(elleDegistir(ayar, a, "effort", d))}
                  secenekler={[{ deger: "", etiket: `Miras: ${EFFORT_ADI[effortMirasi]}` }, ...EFFORT_SECENEKLERI.map(({ deger: d, etiket }) => ({ deger: d, etiket }))]}
                  vurgulu={elle?.effort !== eskiElle?.effort}
                />
              </div>
            );
          })}
        </div>
      </details>
    </section>
  );
}
