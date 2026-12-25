"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { UretimTakvimi } from "@/bilesenler/UretimTakvimi";
import { YayinTakvimi } from "@/bilesenler/YayinTakvimi";
import { AjanModelleri } from "@/bilesenler/AjanModelleri";
import { BildirimAyarlari } from "@/bilesenler/BildirimAyarlari";
import { GorunumSecimi } from "@/bilesenler/GorunumSecimi";
import { HesapBaglantilari } from "@/bilesenler/HesapBaglantilari";
import { IcerikAlanlari } from "@/bilesenler/IcerikAlanlari";
import { SefOnerileri } from "@/bilesenler/SefOnerileri";
import { AcilirKart, api, Baslik, Bilgi, dugme, ikincilDugme, kart, KartBasligi, Uyari } from "@/bilesenler/ortak";
import { Secici } from "@/bilesenler/Secici";
import { Simge, type SimgeAdi } from "@/bilesenler/simgeler";
import type { AjanMimarileri } from "@/lib/ajan-modelleri";

/** Seçeneğin ekrandaki adı ve kısa açıklaması. Anahtar "bölüm.değer", "alan.değer" veya yalnızca değerdir. */
const SECENEK: Record<string, [string, string?]> = {
  "video_turu.otomatik": ["Otomatik", "Ajan seçer: günde 2 insanlı gerçek, 1 animasyon"],
  "video_turu.gercek": ["Gerçek görüntü", "İnsanlı, gerçekçi sahneler"],
  "video_turu.animasyon": ["3B animasyon", "Three.js ile çizilen sahneler"],
  yerel: ["Bu bilgisayar", "Kendi ekran kartıyla, ücretsiz"],
  uzak: ["Bulut yedeği", "Bu bilgisayar yetmezse"],
  higgsfield: ["Higgsfield", "Kendi API hesabınız (Hesap Bağlantıları)"],
  "LTX-2.5-Fast": ["LTX 2.5 Hızlı", "24 GB ekran kartı (RTX 3090) önerilir"],
  "FastWan2.2-TI2V-5B": ["FastWan 5B Hızlı", "8 GB ekran kartında çalışır"],
  "Wan2.2-TI2V-5B": ["Wan 5B", "Tam model, daha yavaş"],
  "edge-tts": ["Ücretsiz Türkçe ses", "Yazgı bu bilgisayarda, diğerleri Microsoft Edge sesleri"],
  elevenlabs: ["ElevenLabs", "Kendi hesabınız (Hesap Bağlantıları)"],
  azure: ["Azure", "Yedek ses servisi"],
  yazgi: ["Yazgı", "Kadın sesi, yalnızca Türkçe konuşur (önerilen)"],
  emma: ["Emma", "Kadın sesi, hafif yabancı aksan"],
  ava: ["Ava", "Kadın sesi, hafif yabancı aksan, daha hızlı"],
  emel: ["Emel", "Kadın sesi"],
  ahmet: ["Ahmet", "Erkek sesi"],
  "fon_muzigi.kapali": ["Kapalı", "Yalnızca anlatım"],
  "fon_muzigi.az": ["Az", "Arka planda, zor duyulur"],
  "fon_muzigi.orta": ["Orta", "Anlatımı bastırmaz (önerilen)"],
  "fon_muzigi.cok": ["Çok", "Belirgin müzik"],
  "ses_efektleri.acik": ["Açık", "Sahne geçişinde ve ekran yazısında"],
  "ses_efektleri.kapali": ["Kapalı", "Efekt yok"],
  "ara_dosyalar.sakla": ["Sakla", "Hiçbir dosya silinmez"],
  "ara_dosyalar.sil": ["30 gün sonra sil", "Paylaşılan veya reddedilen videoların sahne klipleri"],
};
const secenek = (bolum: string, alan: string, d: string) => SECENEK[`${bolum}.${d}`] ?? SECENEK[`${alan}.${d}`] ?? SECENEK[d] ?? [d];

interface Secenekler {
  wan_uret_mod: string[];
  wan_uret_yerel_model: string[];
  gorsel_uret_mod: string[];
  seslendir_saglayici: string[];
  seslendir_varsayilan_ses: string[];
  kurgu_fon_muzigi: string[];
  kurgu_ses_efektleri: string[];
  temizlik_ara_dosyalar: string[];
  video_turu: string[];
}

/** Disk temizliğinin şu an silebileceği (panel/src/lib/temizlik.ts). */
interface TemizlikOzeti {
  gun: number;
  video: number;
  bayt: number;
}

function boyut(bayt: number): string {
  const birimler = ["bayt", "KB", "MB", "GB"];
  let d = bayt;
  let i = 0;
  for (; d >= 1024 && i < birimler.length - 1; i++) d /= 1024;
  return `${i === 0 ? d : d.toLocaleString("tr-TR", { maximumFractionDigits: 1 })} ${birimler[i]}`;
}

/** Ayar dosyasında bölüm yoksa aracın kullandığı değer (şemadaki varsayılan). */
const VARSAYILAN: Record<string, string> = { fon_muzigi: "orta", ses_efektleri: "acik", video_turu: "otomatik", ara_dosyalar: "sakla" };
const secili = (ayarlar: any, bolum: string, alan: string): string =>
  (bolum ? ayarlar[bolum]?.[alan] : ayarlar[alan]) ?? VARSAYILAN[alan] ?? "";

/** [bölüm ("" kök demek), alan, ad, simge, seçenek listesi] */
type Secim = [string, string, string, SimgeAdi, keyof Secenekler];
/** `katli`: az değişir, kapalı gelir. */
const GRUPLAR: { ad: string; simge: SimgeAdi; alt: string; secimler: Secim[]; katli?: boolean }[] = [
  {
    ad: "Görüntü",
    simge: "video",
    alt: "Sahnelerin nasıl ve nerede üretileceği.",
    secimler: [
      ["", "video_turu", "Video türü", "klaket", "video_turu"],
      ["wan_uret", "mod", "Video üretimi", "kup", "wan_uret_mod"],
      ["wan_uret", "yerel_model", "Video modeli", "katman", "wan_uret_yerel_model"],
      ["gorsel_uret", "mod", "Görsel üretimi", "goz", "gorsel_uret_mod"],
    ],
  },
  {
    ad: "Ses",
    simge: "ses",
    alt: "Anlatım, müzik ve efektler.",
    secimler: [
      ["seslendir", "saglayici", "Seslendirme", "ses", "seslendir_saglayici"],
      ["seslendir", "varsayilan_ses", "Anlatıcı", "kisi", "seslendir_varsayilan_ses"],
      ["kurgu", "fon_muzigi", "Fon müziği", "muzik", "kurgu_fon_muzigi"],
      ["kurgu", "ses_efektleri", "Ses efektleri", "kivilcim", "kurgu_ses_efektleri"],
    ],
  },
  {
    ad: "Disk temizliği",
    simge: "dosya",
    alt: "Bitmiş videoların ara dosyaları. Son video, metin, ses ve kayıtlar hiçbir zaman silinmez. Bu seçim yalnızca buradan değişir.",
    secimler: [["temizlik", "ara_dosyalar", "Eski sahne klipleri", "makas", "temizlik_ara_dosyalar"]],
    katli: true,
  },
];

export default function Ayarlar() {
  const [kayitli, setKayitli] = useState<any>(null);
  const [form, setForm] = useState<any>(null);
  const [secenekler, setSecenekler] = useState<Secenekler | null>(null);
  const [mimariler, setMimariler] = useState<AjanMimarileri | null>(null);
  const [temizlik, setTemizlik] = useState<TemizlikOzeti | null>(null);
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
      const y = await api<{ ayarlar: any; secenekler: Secenekler; ajan_mimarileri: AjanMimarileri; temizlik: TemizlikOzeti | null }>("/api/ayarlar");
      setTemizlik(y.temizlik);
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
  const ata = (bolum: string, alan: string, deger: string) => (bolum ? degistir(bolum, alan, deger) : kokDegistir(alan, deger));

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

  const grupIcerigi = (g: (typeof GRUPLAR)[number]) =>
    form &&
    secenekler && (
      <>
        <div className="mt-5 grid gap-5 sm:grid-cols-2">
          {g.secimler.map(([bolum, alan, ad, simge, s]) => {
            const deger = secili(form, bolum, alan);
            return (
              <div key={`${bolum}.${alan}`} className="flex flex-col">
                <Bilgi simge={simge} className="mb-1.5 font-semibold !text-metin">
                  {ad}
                </Bilgi>
                <Secici
                  name={bolum ? `${bolum}.${alan}` : alan}
                  etiket={ad}
                  deger={deger}
                  degistir={(d) => ata(bolum, alan, d)}
                  secenekler={secenekler[s].map((d) => {
                    const [etiket, aciklama] = secenek(bolum, alan, d);
                    return { deger: d, etiket, aciklama };
                  })}
                  vurgulu={deger !== secili(kayitli, bolum, alan)}
                />
                {!secenekler[s].includes(deger) && (
                  <span className="mt-1.5 text-sm text-amber-700 dark:text-amber-300">Gerçek üretim yapılmıyor. Bir seçenek seçip kaydedin.</span>
                )}
              </div>
            );
          })}
        </div>
        {g.ad === "Disk temizliği" && temizlik && (
          <p className="mt-4 text-sm text-metin-ikincil" data-testid="temizlik-ozeti">
            {temizlik.video > 0
              ? `Şu an silinebilecek: ${temizlik.video} video, ${boyut(temizlik.bayt)}. `
              : `Şu an ${temizlik.gun} günü geçmiş, silinecek sahne klibi yok. `}
            {form.temizlik?.ara_dosyalar === "sil"
              ? "Silme her yeni video üretiminin başında yapılır; silinen dosya geri gelmez."
              : "Sakla seçili olduğu sürece hiçbir dosya silinmez."}
          </p>
        )}
      </>
    );

  return (
    <div className="space-y-5">
      <Baslik simge="ayar" alt="Buradaki her seçimi Sohbet ekranında şefe söyleyerek de değiştirebilirsiniz.">
        Ayarlar
      </Baslik>
      <SefOnerileri
        uygulandi={() => {
          yukle();
          setSurum((s) => s + 1);
        }}
      />
      {/* Sıra: en sık değişenler üstte (zamanlama, video, ses); az kullanılanlar (hesaplar, disk) kapalı gelir. */}
      <UretimTakvimi surum={surum} />
      <YayinTakvimi surum={surum} />
      {durum && <Uyari tur={durum.tur}>{durum.m}</Uyari>}

      {form && secenekler && (
        <form onSubmit={kaydet} className="space-y-5">
          {GRUPLAR.filter((g) => !g.katli).map((g) => (
            <section key={g.ad} className={kart}>
              <KartBasligi simge={g.simge} alt={g.alt}>
                {g.ad}
              </KartBasligi>
              {grupIcerigi(g)}
            </section>
          ))}

          {mimariler && (
            <AjanModelleri
              deger={form.ajan_modelleri}
              kayitli={kayitli.ajan_modelleri}
              mimariler={mimariler}
              degistir={(d) => kokDegistir("ajan_modelleri", d)}
            />
          )}

          <HesapBaglantilari form={form} degistir={degistir} />

          {GRUPLAR.filter((g) => g.katli).map((g) => (
            <AcilirKart
              key={g.ad}
              simge={g.simge}
              baslik={g.ad}
              alt={g.secimler.map(([bolum, alan, ad]) => `${ad}: ${secenek(bolum, alan, secili(form, bolum, alan))[0]}`).join(" · ")}
              acik={g.secimler.some(([bolum, alan]) => secili(form, bolum, alan) !== secili(kayitli, bolum, alan)) || undefined}
            >
              <p className="mt-4 text-sm text-metin-soluk">{g.alt}</p>
              {grupIcerigi(g)}
            </AcilirKart>
          ))}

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
                <Simge ad="carpi" className="h-4 w-4" />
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

      {/* Ses ve masaüstü bildirimi bu tarayıcının seçimidir; Kaydet'e bağlı değildir. */}
      <BildirimAyarlari />
      <IcerikAlanlari degisti={yukle} />
      <GorunumSecimi />
    </div>
  );
}
