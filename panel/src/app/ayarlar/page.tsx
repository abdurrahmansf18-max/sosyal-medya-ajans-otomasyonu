"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { UretimTakvimi } from "@/bilesenler/UretimTakvimi";
import { YayinTakvimi } from "@/bilesenler/YayinTakvimi";
import { AjanModelleri } from "@/bilesenler/AjanModelleri";
import { DisErisim } from "@/bilesenler/DisErisim";
import { GorunumSecimi } from "@/bilesenler/GorunumSecimi";
import { HesapBaglantilari } from "@/bilesenler/HesapBaglantilari";
import { SefOnerileri } from "@/bilesenler/SefOnerileri";
import { api, Baslik, dugme, girdi, ikincilDugme, kart, Uyari } from "@/bilesenler/ortak";
import { Secici } from "@/bilesenler/Secici";
import { Simge } from "@/bilesenler/simgeler";
import type { AjanMimarileri } from "@/lib/ajan-modelleri";

const DEGER_ACIKLAMA: Record<string, string> = {
  yerel: "Bu bilgisayar (GPU)",
  uzak: "Bulut yedeği",
  higgsfield: "Kendi API hesabınız (Hesap Bağlantıları)",
  "LTX-2.5-Fast": "LTX-2.5 22B Hızlı (RTX 3090 / 24 GB önerilen)",
  "FastWan2.2-TI2V-5B": "FastWan 5B Hızlı (8 GB GPU)",
  "Wan2.2-TI2V-5B": "Wan 5B Tam model",
  "edge-tts": "Ücretsiz Türkçe ses",
  elevenlabs: "Kendi hesabınız (Hesap Bağlantıları)",
  azure: "Azure yedeği",
  emma: "Kadın sesi (önerilen)",
  ava: "Kadın sesi, daha hızlı konuşur",
  emel: "Kadın sesi",
  ahmet: "Erkek sesi",
  "fon_muzigi.kapali": "Yalnızca anlatım",
  "fon_muzigi.az": "Arka planda, zor duyulur",
  "fon_muzigi.orta": "Anlatımı bastırmaz (önerilen)",
  "fon_muzigi.cok": "Belirgin müzik",
  "ses_efektleri.acik": "Sahne geçişi ve ekran yazısında",
  "ses_efektleri.kapali": "Efekt yok",
  "video_turu.otomatik": "Ajan seçer (günde 2 insanlı gerçek + 1 animasyon)",
  "video_turu.gercek": "İnsanlı gerçekçi sahneler (Wan + Görsel)",
  "video_turu.animasyon": "3B animasyon sahneler (Three.js)",
};

interface Secenekler {
  wan_uret_mod: string[];
  wan_uret_yerel_model: string[];
  gorsel_uret_mod: string[];
  seslendir_saglayici: string[];
  seslendir_varsayilan_ses: string[];
  kurgu_fon_muzigi: string[];
  kurgu_ses_efektleri: string[];
  video_turu: string[];
  servisler: string[];
}

const VIDEO_TURU_ETIKET: Record<string, string> = {
  otomatik: "Otomatik (Ajan seçer)",
  gercek: "Gerçek (İnsanlı)",
  animasyon: "Animasyon (3B)",
};

const ETIKET: Record<string, string> = { kapali: "Kapalı", acik: "Açık", az: "Az", orta: "Orta", cok: "Çok" };

/** Ayar dosyasında bölüm yoksa aracın kullandığı değer (şemadaki varsayılan). */
const VARSAYILAN: Record<string, string> = { fon_muzigi: "orta", ses_efektleri: "acik" };
const secili = (ayarlar: any, bolum: string, alan: string): string => ayarlar[bolum]?.[alan] ?? VARSAYILAN[alan] ?? "";

const SECIMLER: [string, string, string, keyof Secenekler][] = [
  ["wan_uret", "mod", "Video Üretimi (LTX / Wan)", "wan_uret_mod"],
  ["wan_uret", "yerel_model", "Yerel Video Modeli", "wan_uret_yerel_model"],
  ["gorsel_uret", "mod", "Görsel Üretimi", "gorsel_uret_mod"],
  ["seslendir", "saglayici", "Seslendirme", "seslendir_saglayici"],
  ["seslendir", "varsayilan_ses", "Varsayılan Ses", "seslendir_varsayilan_ses"],
  ["kurgu", "fon_muzigi", "Fon Müziği", "kurgu_fon_muzigi"],
  ["kurgu", "ses_efektleri", "Ses Efektleri", "kurgu_ses_efektleri"],
];

export default function Ayarlar() {
  const [kayitli, setKayitli] = useState<any>(null);
  const [form, setForm] = useState<any>(null);
  const [secenekler, setSecenekler] = useState<Secenekler | null>(null);
  const [mimariler, setMimariler] = useState<AjanMimarileri | null>(null);
  const [durum, setDurum] = useState<{ tur: "basari" | "hata"; m: string } | null>(null);
  const [kaydediliyor, setKaydediliyor] = useState(false);
  /** Onaylanan öneri takvimleri de değiştirmiş olabilir: kartlar yeniden okunur. */
  const [surum, setSurum] = useState(0);

  const degisti = form && kayitli && JSON.stringify(form) !== JSON.stringify(kayitli);
  const degistiRef = useRef(false);
  degistiRef.current = Boolean(degisti);

  /** Ayar başka yerden de değişebilir (kullanıcı şefe söyler). Kaydedilmemiş seçimin üstüne yazmaz. */
  const yukle = useCallback(async () => {
    try {
      const y = await api<{ ayarlar: any; secenekler: Secenekler; ajan_mimarileri: AjanMimarileri }>("/api/ayarlar");
      if (degistiRef.current) return;
      setKayitli(y.ayarlar);
      setForm(structuredClone(y.ayarlar));
      setSecenekler(y.secenekler);
      setMimariler(y.ajan_mimarileri);
    } catch (e: any) {
      setDurum({ tur: "hata", m: e.message });
    }
  }, []);

  useEffect(() => {
    yukle();
    window.addEventListener("focus", yukle);
    return () => window.removeEventListener("focus", yukle);
  }, [yukle]);

  function degistir(bolum: string, alan: string, deger: unknown) {
    setForm((f: any) => ({ ...f, [bolum]: { ...f[bolum], [alan]: deger } }));
    setDurum(null);
  }

  function kokDegistir(alan: string, deger: unknown) {
    setForm((f: any) => ({ ...f, [alan]: deger }));
    setDurum(null);
  }

  async function kaydet(e: React.FormEvent) {
    e.preventDefault();
    setKaydediliyor(true);
    setDurum(null);
    try {
      const y = await api<{ ayarlar: any }>("/api/ayarlar", { method: "PUT", body: JSON.stringify({ ayarlar: form, temel: kayitli }) });
      setKayitli(y.ayarlar);
      setForm(structuredClone(y.ayarlar));
      setDurum({ tur: "basari", m: "Ayarlar kaydedildi." });
    } catch (e: any) {
      setDurum({ tur: "hata", m: e.message });
    } finally {
      setKaydediliyor(false);
    }
  }

  return (
    <div className="space-y-5">
      <Baslik alt="Buradaki her seçimi Sohbet ekranında şefe söyleyerek de değiştirebilirsiniz.">Ayarlar</Baslik>
      <SefOnerileri uygulandi={() => { yukle(); setSurum((s) => s + 1); }} />
      <GorunumSecimi />
      <DisErisim />
      {durum && <Uyari tur={durum.tur}>{durum.m}</Uyari>}

      {form && secenekler && (
        <form onSubmit={kaydet} className="space-y-5">
          <section className={kart}>
            <div className="grid gap-5 sm:grid-cols-2">
              <div className="flex flex-col text-sm">
                <span className="mb-1.5 font-semibold text-slate-800">Video Türü</span>
                <Secici
                  name="video_turu"
                  deger={form.video_turu ?? "otomatik"}
                  degistir={(d) => kokDegistir("video_turu", d)}
                  secenekler={secenekler.video_turu.map((d) => ({
                    deger: d,
                    etiket: VIDEO_TURU_ETIKET[d] ?? d,
                    aciklama: DEGER_ACIKLAMA[`video_turu.${d}`],
                  }))}
                  vurgulu={(form.video_turu ?? "otomatik") !== (kayitli.video_turu ?? "otomatik")}
                />
              </div>
              {SECIMLER.map(([bolum, alan, etiket, s]) => (
                <div key={`${bolum}.${alan}`} className="flex flex-col text-sm">
                  <span className="mb-1.5 font-semibold text-slate-800">{etiket}</span>
                  <Secici
                    name={`${bolum}.${alan}`}
                    deger={secili(form, bolum, alan)}
                    degistir={(d) => degistir(bolum, alan, d)}
                    secenekler={secenekler[s].map((d) => ({
                      deger: d,
                      etiket: ETIKET[d],
                      aciklama: DEGER_ACIKLAMA[`${bolum}.${d}`] ?? DEGER_ACIKLAMA[`${alan}.${d}`] ?? DEGER_ACIKLAMA[d],
                    }))}
                    vurgulu={secili(form, bolum, alan) !== secili(kayitli, bolum, alan)}
                  />
                  {!secenekler[s].includes(secili(form, bolum, alan)) && (
                    <span className="mt-1.5 text-xs text-amber-700 dark:text-amber-300">
                      Gerçek üretim yapılmıyor. Bir seçenek seçip kaydedin.
                    </span>
                  )}
                </div>
              ))}
            </div>
          </section>

          <HesapBaglantilari form={form} degistir={degistir} />

          {mimariler && (
            <AjanModelleri
              deger={form.ajan_modelleri}
              kayitli={kayitli.ajan_modelleri}
              mimariler={mimariler}
              degistir={(d) => kokDegistir("ajan_modelleri", d)}
            />
          )}

          {/* Gelişmiş Docker adresleri — yalnızca teknik kullanıcı açar */}
          <details className="yuzey rounded-2xl border px-5 py-3.5 text-sm">
            <summary className="flex cursor-pointer list-none items-center justify-between font-semibold text-slate-600">
              <span>Gelişmiş: Servis Adresleri</span>
              <span className="text-xs text-slate-400">Aç / Kapat</span>
            </summary>
            <div className="mt-4 grid gap-4 sm:grid-cols-2">
              {secenekler.servisler.map((s) => (
                <label key={s} className="flex flex-col text-xs">
                  <span className="mb-1 font-mono font-semibold text-slate-500">{s}</span>
                  <input
                    name={`servisler.${s}`}
                    value={form.servisler?.[s] ?? ""}
                    onChange={(e) => degistir("servisler", s, e.target.value)}
                    className={`${girdi} font-mono text-xs`}
                  />
                </label>
              ))}
            </div>
          </details>

          {/* Telefonda değişiklik varken Kaydet hep görünür: alt çubuğun üstünde durur. */}
          <div
            className={`flex items-center justify-end gap-2 max-sm:*:flex-1 ${
              degisti
                ? "max-lg:sticky max-lg:bottom-[calc(4.25rem+env(safe-area-inset-bottom))] max-lg:z-20 max-lg:rounded-2xl max-lg:bg-yuzey-uzeri max-lg:p-2.5 max-lg:shadow-xl"
                : ""
            }`}
          >
            {degisti && (
              <button
                type="button"
                className={ikincilDugme}
                onClick={() => {
                  setForm(structuredClone(kayitli));
                  setDurum(null);
                }}
              >
                Vazgeç
              </button>
            )}
            <button type="submit" className={dugme} disabled={!degisti || kaydediliyor} data-testid="kaydet">
              <Simge ad="tamam" className="h-4 w-4" />
              {kaydediliyor ? "Kaydediliyor…" : "Kaydet"}
            </button>
          </div>
        </form>
      )}

      <UretimTakvimi surum={surum} />
      <YayinTakvimi surum={surum} />
    </div>
  );
}
