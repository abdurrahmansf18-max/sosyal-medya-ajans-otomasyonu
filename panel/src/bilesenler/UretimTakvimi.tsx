"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { ayarOzeti } from "@/lib/ayar-adlari";
import type { UretimSaati, UretimTakvimi as Takvim, UretimTakvimiYaniti } from "@/lib/uretim-takvimi";
import { api, dugme, ikincilDugme, kart, KartBasligi, Uyari } from "./ortak";
import { SaatSecici, Secici, type Secenek } from "./Secici";
import { Simge } from "./simgeler";
import { gunSaat } from "./YayinTakvimi";

const HAFTA: [string, string][] = [
  ["pazartesi", "Pazartesi"], ["sali", "Salı"], ["carsamba", "Çarşamba"], ["persembe", "Perşembe"],
  ["cuma", "Cuma"], ["cumartesi", "Cumartesi"], ["pazar", "Pazar"],
];
const HAFTA_ADI = Object.fromEntries(HAFTA);
const JS_GUNU = ["pazar", "pazartesi", "sali", "carsamba", "persembe", "cuma", "cumartesi"];
const TARIH = /^\d{4}-\d{2}-\d{2}$/;
const EN_FAZLA = 10;
const ANALIZ_SIKLIGI: Secenek[] = Array.from({ length: 14 }, (_, i) => i + 1).map((n) => ({
  deger: String(n),
  etiket: n === 1 ? "Her gün" : n === 7 ? "Haftada bir" : n === 14 ? "2 haftada bir" : `${n} günde bir`,
}));

/** İstanbul saatine göre bugünden `ek` gün sonrası: "YYYY-AA-GG". */
function tarih(ek = 0): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Istanbul" }).format(new Date(Date.now() + ek * 864e5));
}
const tarihNesnesi = (g: string) => new Date(`${g}T12:00:00`);

/** "Bugün · 23 Aralık Çarşamba", "Her pazartesi". */
function gunAdi(g: string): string {
  if (!TARIH.test(g)) return `Her ${HAFTA_ADI[g]?.toLocaleLowerCase("tr-TR") ?? g}`;
  const ad = tarihNesnesi(g).toLocaleDateString("tr-TR", { day: "numeric", month: "long", weekday: "long" });
  return g === tarih() ? `Bugün · ${ad}` : g === tarih(1) ? `Yarın · ${ad}` : ad;
}

/** Bir günün şu an geçerli saatleri (çalıştırıcıdaki öncelik: tarih > haftanın günü > her gün). */
function gecerliSaatler(t: Taslak, g: string): UretimSaati[] {
  if (t.gunler[g]) return t.gunler[g];
  if (TARIH.test(g)) return t.gunler[JS_GUNU[tarihNesnesi(g).getDay()]] ?? t.gunluk;
  return t.gunluk;
}

type Taslak = Pick<Takvim, "etkin" | "gunluk" | "gunler" | "analiz">;
const taslakYap = (t: Takvim): Taslak => structuredClone({ etkin: t.etkin, gunluk: t.gunluk, gunler: t.gunler, ...(t.analiz ? { analiz: t.analiz } : {}) });
const sirala = (l: UretimSaati[]) => [...l].sort((a, b) => a.saat.localeCompare(b.saat));
/** Tarihler önce (yakından uzağa), sonra haftanın günleri. */
const gunSirasi = (a: string, b: string) => {
  const s = (g: string) => (TARIH.test(g) ? g : `~${HAFTA.findIndex(([h]) => h === g)}`);
  return s(a).localeCompare(s(b));
};

/**
 * Otomatik video üretiminin ve analizin saatleri (veri/uretim-takvimi.json). Her saat bir videodur.
 * Kullanıcı şefe söyleyerek de değiştirebilir (ör. "yarın 4 video olsun", "13:00'teki video Ava'nın sesiyle");
 * pencereye dönünce ve `surum` değişince yeniden okunur, kaydedilmemiş seçimin üstüne yazılmaz.
 */
export function UretimTakvimi({ surum = 0 }: { surum?: number }) {
  const [yanit, setYanit] = useState<UretimTakvimiYaniti | null>(null);
  const [taslak, setTaslak] = useState<Taslak | null>(null);
  const [saat, setSaat] = useState("12:00");
  const [gun, setGun] = useState("her_gun");
  const [durum, setDurum] = useState<{ tur: "basari" | "hata"; m: string } | null>(null);
  const [kaydediliyor, setKaydediliyor] = useState(false);
  const kirli = useRef(false);

  const yerlestir = useCallback((y: UretimTakvimiYaniti) => {
    setYanit(y);
    setTaslak(taslakYap(y.takvim));
  }, []);

  useEffect(() => {
    const yukle = () => {
      if (kirli.current) return;
      api<UretimTakvimiYaniti>("/api/uretim-takvimi")
        .then((y) => !kirli.current && yerlestir(y))
        .catch((e: any) => setDurum({ tur: "hata", m: e.message }));
    };
    yukle();
    window.addEventListener("focus", yukle);
    return () => window.removeEventListener("focus", yukle);
  }, [yerlestir, surum]);

  useEffect(() => {
    kirli.current = Boolean(yanit && taslak && JSON.stringify(taslak) !== JSON.stringify(taslakYap(yanit.takvim)));
  }, [yanit, taslak]);

  if (!yanit || !taslak) return durum ? <Uyari tur="hata">{durum.m}</Uyari> : null;

  const degistir = (t: Taslak) => {
    setTaslak(t);
    setDurum(null);
  };
  const listeyiYaz = (g: string, liste: UretimSaati[]) =>
    g === "her_gun" ? degistir({ ...taslak, gunluk: sirala(liste) }) : degistir({ ...taslak, gunler: { ...taslak.gunler, [g]: sirala(liste) } });
  const listesi = (g: string) => (g === "her_gun" ? taslak.gunluk : gecerliSaatler(taslak, g));
  const ekle = () => {
    const l = listesi(gun);
    if (l.some((s) => s.saat === saat)) return;
    listeyiYaz(gun, [...l, { saat }]);
  };
  const cikar = (g: string, s: string) => listeyiYaz(g, listesi(g).filter((x) => x.saat !== s));
  const gunuKaldir = (g: string) => {
    const { [g]: _, ...kalan } = taslak.gunler;
    degistir({ ...taslak, gunler: kalan });
  };
  const kaydet = async () => {
    setKaydediliyor(true);
    setDurum(null);
    try {
      const govde = { takvim: taslak, temel: taslakYap(yanit.takvim) };
      kirli.current = false;
      yerlestir(await api<UretimTakvimiYaniti>("/api/uretim-takvimi", { method: "PUT", body: JSON.stringify(govde) }));
      setDurum({ tur: "basari", m: "Üretim zamanlaması kaydedildi." });
    } catch (e: any) {
      setDurum({ tur: "hata", m: e.message });
    } finally {
      setKaydediliyor(false);
    }
  };

  const { plan } = yanit;
  const degisti = JSON.stringify(taslak) !== JSON.stringify(taslakYap(yanit.takvim));
  const ozelGunler = Object.keys(taslak.gunler).filter((g) => !TARIH.test(g) || g >= tarih()).sort(gunSirasi);
  // Her seçenekte o günün şu anki video sayısı; kendi saat listesi olan gün "özel saatler" diye belirtilir.
  const rozet = (g: string) => (listesi(g).length ? `${listesi(g).length} video` : "yok");
  const ozel = (g: string) => (taslak.gunler[g] ? "özel saatler" : "");
  const uzun = (g: string) => tarihNesnesi(g).toLocaleDateString("tr-TR", { day: "numeric", month: "long", weekday: "long" });
  const birlestir = (...p: string[]) => p.filter(Boolean).join(" · ") || undefined;
  const gunSecenekleri: Secenek[] = [
    { deger: "her_gun", etiket: "Her gün", aciklama: "Kendi saatleri olmayan bütün günler", rozet: rozet("her_gun") },
    ...[0, 1, 2, 3, 4, 5, 6].map((n): Secenek => {
      const g = tarih(n);
      const ad = n === 0 ? "Bugün" : n === 1 ? "Yarın" : "";
      return { deger: g, etiket: ad || uzun(g), aciklama: birlestir(ad && uzun(g), ozel(g)), rozet: rozet(g), grup: "Önümüzdeki günler" };
    }),
    ...HAFTA.map(([g, ad]): Secenek => ({ deger: g, etiket: `Her ${ad.toLocaleLowerCase("tr-TR")}`, aciklama: birlestir(ozel(g)), rozet: rozet(g), grup: "Her hafta" })),
  ];
  const bugunSayisi = plan?.bugun.length ?? gecerliSaatler(taslak, tarih()).length;

  return (
    <section className={kart} aria-labelledby="uretim-baslik" data-testid="uretim-takvimi">
      <div className="flex items-start justify-between gap-4">
        <div className="min-w-0 flex-1">
          <KartBasligi
            id="uretim-baslik"
            simge="video"
            alt={
              taslak.etkin
                ? "Seçtiğiniz her saatte bir video üretilir ve onayınıza gelir. Bir güne özel saatleri ve tek videoya özel sesi veya modeli Sohbet'te şefe de söyleyebilirsiniz."
                : "Kapalı: Video yalnızca elle veya şefe söyleyince üretilir; otomatik analiz de yapılmaz."
            }
          >
            Üretim Zamanlaması
          </KartBasligi>
        </div>
        <button
          type="button"
          role="switch"
          aria-checked={taslak.etkin}
          aria-label="Otomatik üretim"
          onClick={() => degistir({ ...taslak, etkin: !taslak.etkin })}
          className="group grid h-11 w-14 shrink-0 place-items-center rounded-full focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-one-cikan"
        >
          {/* Görünen anahtar küçük; dokunulan alan 44 px. */}
          <span className={`relative h-7 w-12 rounded-full transition ${taslak.etkin ? "bg-tamam" : "bg-cizgi-koyu"}`}>
            <span className={`absolute left-1 top-1 h-5 w-5 rounded-full bg-[#fff] shadow transition-transform ${taslak.etkin ? "translate-x-5" : ""}`} />
          </span>
        </button>
      </div>

      <div className={taslak.etkin ? "" : "opacity-50"}>
        <div className="yuzey-alt mt-4 rounded-xl border p-3">
          <div className="flex flex-wrap items-center gap-2">
            <Secici name="uretim_gun" etiket="Gün" simge="takvim" deger={gun} degistir={setGun} secenekler={gunSecenekleri} className="min-w-0 flex-1 sm:max-w-64" />
            <SaatSecici name="uretim_saat" etiket="Video saati" deger={saat} degistir={setSaat} dolu={listesi(gun).map((s) => s.saat)} />
            <button type="button" className={`${ikincilDugme} max-sm:w-full sm:ml-auto`} disabled={listesi(gun).length >= EN_FAZLA || listesi(gun).some((s) => s.saat === saat)} onClick={ekle}>
              Video saati ekle
            </button>
          </div>
          <p className="mt-2 text-xs text-slate-500">Bir güne özel saat eklenince o gün yalnızca o günün listesi geçerli olur. Günde en çok {EN_FAZLA} video.</p>
        </div>

        <GunSatiri ad="Her gün" liste={taslak.gunluk} cikar={(s) => cikar("her_gun", s)} testId="uretim-her-gun" />
        {ozelGunler.map((g) => (
          <GunSatiri
            key={g}
            ad={gunAdi(g)}
            liste={taslak.gunler[g]}
            cikar={(s) => cikar(g, s)}
            kaldir={() => gunuKaldir(g)}
            testId={`uretim-${g}`}
          />
        ))}

        <div className="mt-3 flex flex-wrap items-center gap-2 rounded-xl border border-slate-200 p-3 text-sm dark:border-slate-700">
          <label className="flex items-center gap-2 font-medium text-slate-800">
            <input
              type="checkbox"
              checked={Boolean(taslak.analiz)}
              onChange={(e) => degistir({ ...taslak, analiz: e.target.checked ? { saat: "09:30", gun_araligi: 2 } : undefined })}
              className="h-4 w-4 accent-lacivert"
            />
            Otomatik analiz
          </label>
          {taslak.analiz && (
            <>
              <Secici
                name="analiz_sikligi"
                etiket="Analiz sıklığı"
                simge="grafik"
                deger={String(taslak.analiz.gun_araligi)}
                degistir={(d) => degistir({ ...taslak, analiz: { ...taslak.analiz!, gun_araligi: Number(d) } })}
                secenekler={ANALIZ_SIKLIGI}
                sutun={2}
                className="w-44"
              />
              <SaatSecici name="analiz_saati" etiket="Analiz saati" deger={taslak.analiz.saat} degistir={(s) => degistir({ ...taslak, analiz: { ...taslak.analiz!, saat: s } })} />
            </>
          )}
        </div>
      </div>

      {durum && <Uyari tur={durum.tur}>{durum.m}</Uyari>}

      {degisti && (
        <div className="mt-4 flex items-center justify-end gap-2 max-sm:*:flex-1">
          <button type="button" className={ikincilDugme} onClick={() => { kirli.current = false; yerlestir(yanit); setDurum(null); }}>
            Vazgeç
          </button>
          <button type="button" className={dugme} disabled={kaydediliyor} onClick={kaydet} data-testid="uretim-kaydet">
            <Simge ad="tamam" className="h-4 w-4" />
            {kaydediliyor ? "Kaydediliyor…" : "Zamanlamayı kaydet"}
          </button>
        </div>
      )}

      {!degisti && (
        <div className="mt-5 border-t border-slate-200 pt-4 dark:border-slate-700" data-testid="uretim-bugun">
          <h3 className="text-sm font-semibold text-slate-800">Bugün {bugunSayisi ? `${bugunSayisi} video` : "üretim yok"}</h3>
          {!plan ? (
            <p className="mt-1 text-sm text-slate-500">Plan şu an okunamıyor: {yanit.plan_hatasi}</p>
          ) : (
            <>
              {yanit.takvim.etkin && !plan.zamanlayici_calisiyor && (
                <Uyari tur="uyari">n8n &quot;Zamanlama&quot; akışı çalışmıyor; saatler gelince video üretilmez. Akışlar ekranından açın.</Uyari>
              )}
              {plan.bugun.length > 0 && (
                <ol className="mt-2 space-y-1.5 text-sm">
                  {plan.bugun.map((s) => (
                    <li key={s.saat} className="flex flex-wrap items-baseline gap-x-3">
                      <span className="w-12 font-semibold tabular-nums text-slate-800">{s.saat}</span>
                      <span className="min-w-0 flex-1 text-slate-600">
                        {s.calistirma_id ? (
                          <Link href={`/calistirmalar/${s.calistirma_id}`} className="font-medium text-lacivert hover:underline">Başlatıldı</Link>
                        ) : s.hata ? (
                          <span className="text-rose-700 dark:text-rose-300">Başlatılamadı: {s.hata}</span>
                        ) : s.gecti ? (
                          <span className="text-slate-500">Geçti</span>
                        ) : (
                          <span>Sırada</span>
                        )}
                        {(s.ayarlar || s.not) && <span className="text-xs text-slate-500"> · {[ayarOzeti(s.ayarlar), s.not].filter(Boolean).join(" · ")}</span>}
                      </span>
                    </li>
                  ))}
                </ol>
              )}
              <p className="mt-2 text-xs text-slate-500">
                {plan.sonraki ? `Sıradaki video: ${gunSaat(plan.sonraki)}.` : yanit.takvim.etkin ? "Önümüzdeki günlerde üretim saati yok." : "Otomatik üretim kapalı."}
                {plan.analiz?.sonraki && ` Sıradaki analiz: ${gunSaat(plan.analiz.sonraki)}.`}
              </p>
            </>
          )}
        </div>
      )}
    </section>
  );
}

function GunSatiri({ ad, liste, cikar, kaldir, testId }: { ad: string; liste: UretimSaati[]; cikar: (s: string) => void; kaldir?: () => void; testId: string }) {
  return (
    <div className="mt-3 flex flex-wrap items-center gap-2 rounded-xl border border-slate-200 p-2.5 dark:border-slate-700" data-testid={testId}>
      <span className="w-full text-xs font-semibold text-slate-500 sm:w-44 sm:shrink-0">
        {ad}
        <span className="font-normal"> · {liste.length ? `${liste.length} video` : "üretim yok"}</span>
      </span>
      <span className="flex min-w-0 flex-1 flex-wrap gap-1.5 max-sm:basis-full">
        {liste.map((s) => {
          const ozel = [ayarOzeti(s.ayarlar), s.not].filter(Boolean).join(" · ");
          return (
            <span key={s.saat} className="flex max-w-full items-center gap-1 rounded-lg bg-lacivert/10 py-1 pl-2.5 pr-0.5 text-sm font-semibold tabular-nums text-lacivert" title={ozel || undefined}>
              {s.saat}
              {ozel && <span className="min-w-0 text-xs font-normal">· {ozel}</span>}
              <button type="button" onClick={() => cikar(s.saat)} aria-label={`${ad} ${s.saat} videosunu kaldır`} className="grid min-h-8 min-w-8 place-items-center rounded hover:bg-lacivert/15 max-lg:min-w-11 pointer-coarse:min-w-11">
                <Simge ad="carpi" className="h-3 w-3" />
              </button>
            </span>
          );
        })}
      </span>
      {kaldir && (
        <button type="button" onClick={kaldir} className="text-xs font-semibold text-lacivert hover:underline max-sm:min-h-11">
          Her zamanki saatlere dön
        </button>
      )}
    </div>
  );
}
