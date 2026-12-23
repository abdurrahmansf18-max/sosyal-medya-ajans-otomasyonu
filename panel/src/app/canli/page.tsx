"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { Pencereler } from "@/bilesenler/canli/pencereler";
import { UrunOnizleme } from "@/bilesenler/canli/UrunOnizleme";
import { useCanli, type CanliDurum } from "@/bilesenler/canli/useCanli";
import { Yorunge } from "@/bilesenler/canli/Yorunge";
import { ADIM_ADI, api, dugme, ikincilDugme, KartBasligi, TUR_ADI, Uyari, zaman } from "@/bilesenler/ortak";
import { Simge, type SimgeAdi } from "@/bilesenler/simgeler";
import { usePanel } from "@/bilesenler/TemaSaglayici";
import { ILK_BAKIS, yakinlastir, type Bakis } from "@/lib/bakis";
import { adimKaresi, adimSimgesi, DUGUM, type DugumId } from "@/lib/canli";
import type { Hareket } from "@/lib/hareketler";
import { gorunurCalistirmaDurumu, type Adim } from "@/lib/tipler";

const DURDUR: Record<string, string> = { icerik: "Üretimi durdur", analiz: "Analizi durdur", yayin: "Paylaşımı durdur" };
const BITIS_CUMLESI: Record<string, string> = {
  onay_bekliyor: "Video kullanıcı onayını bekliyor",
  onaylandi: "Video onaylandı, paylaşılmaya hazır",
  yayinlandi: "Video Instagram'da paylaşıldı",
  reddedildi: "Video reddedildi",
  yayin_hatasi: "Video paylaşılırken hata oluştu",
  tamamlandi: "Çalıştırma tamamlandı",
  hata: "Çalıştırma hata ile bitti",
};
const ADIM_RENGI: Record<Adim["durum"], string> = {
  bekliyor: "bg-sirada text-sirada-metin",
  calisiyor: "bg-canli text-canli-metin",
  tamamlandi: "bg-tamam text-tamam-metin",
  hata: "bg-rose-500 text-white",
  atlandi: "bg-sirada text-sirada-metin line-through",
};
const HAREKET_SIMGESI: Record<Hareket["hal"], SimgeAdi> = { suruyor: "saat", tamam: "tamam", karar: "beyin", uyari: "uyari", hata: "uyari" };
const MODEL_ADI: Record<string, string> = { opus: "Opus", sonnet: "Sonnet", haiku: "Haiku" };
const HIZLAR = [1, 2, 4];
const kareDugme = `${ikincilDugme} h-11 w-11 shrink-0 !p-0`;

/** Telefonda büyütülen gösterim ekrana sığar; orta alanda bunlardan biri görünür. */
const BOLUMLER = [
  { id: "yorunge", ad: "Ajanlar", simge: "beyin" },
  { id: "goruntu", ad: "Görüntü", simge: "video" },
  { id: "bilgi", ad: "Bilgi", simge: "kenar" },
] as const;
type Bolum = (typeof BOLUMLER)[number]["id"];

/** Bölümlerin geniş ekrandaki yeri. Gözlemevi'nde harita ortada, Sahne'de solda ve geniştir. */
const DUZEN = {
  gozlemevi: {
    izgara: "xl:grid-cols-[17rem_minmax(0,1fr)_19rem]",
    buyukIzgara: "2xl:grid-cols-[21rem_minmax(0,1fr)_22rem]",
    harita: "xl:order-2",
    haritaBoyu: "h-[27rem] sm:col-span-2 sm:h-[30rem] xl:col-span-1 xl:h-[40rem]",
    zaman: "xl:order-4 xl:col-span-3",
    urun: "xl:order-1 xl:h-[40rem]",
    urunBuyuk: "xl:order-1",
    bilgi: "xl:order-3 xl:max-h-[40rem] xl:overflow-y-auto",
    bilgiBuyuk: "xl:order-3",
  },
  sahne: {
    izgara: "xl:grid-cols-[minmax(0,1fr)_20rem]",
    buyukIzgara: "xl:grid-cols-[minmax(0,1fr)_21rem_21rem]",
    harita: "kart xl:col-start-1 xl:row-start-1",
    haritaBoyu: "h-[36rem] sm:col-span-2 sm:h-[30rem] xl:col-span-1 xl:h-[33rem]",
    zaman: "xl:col-start-1 xl:row-start-2 xl:col-span-1",
    urun: "xl:col-start-2 xl:row-start-1 xl:row-span-3 [&>:first-child]:xl:h-[39rem] [&>:first-child]:xl:flex-none",
    urunBuyuk: "xl:col-start-2 xl:row-start-1 xl:row-span-2",
    bilgi: "sm:col-span-2 xl:col-span-1 xl:col-start-1 xl:row-start-3",
    bilgiBuyuk: "xl:col-start-3 xl:row-start-1 xl:row-span-2",
  },
};

/** Ajanların modeli ayarlardan okunur; ayar yoksa model adı gösterilmez. */
function useAjanModelleri(): Record<string, { model: string }> {
  const [modeller, setModeller] = useState({});
  useEffect(() => {
    api<{ ajan_modelleri?: Record<string, { model: string }> }>("/api/ayarlar")
      .then((y) => setModeller(y.ajan_modelleri ?? {}))
      .catch(() => {});
  }, []);
  return modeller;
}

/** Tam ekran: tarayıcı destekliyorsa gerçek tam ekran, desteklemiyorsa sayfayı kaplayan görünüm. */
function useBuyuk(kok: React.RefObject<HTMLDivElement | null>) {
  const [buyuk, setBuyuk] = useState(false);
  const degistir = useCallback(() => {
    if (buyuk) {
      if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
      setBuyuk(false);
    } else {
      setBuyuk(true);
      kok.current?.requestFullscreen?.().catch(() => {});
    }
  }, [buyuk, kok]);

  useEffect(() => {
    if (!buyuk) return;
    const cikis = () => {
      if (!document.fullscreenElement) setBuyuk(false);
    };
    const tus = (e: KeyboardEvent) => {
      if (e.key === "Escape") setBuyuk(false);
    };
    document.addEventListener("fullscreenchange", cikis);
    window.addEventListener("keydown", tus);
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("fullscreenchange", cikis);
      window.removeEventListener("keydown", tus);
      document.body.style.overflow = "";
    };
  }, [buyuk]);

  return [buyuk, degistir] as const;
}

function DurumSatiri({ c }: { c: CanliDurum }) {
  if (!c.calistirma) return null;
  if (c.canli) {
    return (
      <span className="flex items-center gap-2.5 font-semibold text-canli-yazi" data-testid="canli-durum">
        <span className="nabiz h-2.5 w-2.5 rounded-full bg-canli" />
        Canlı
      </span>
    );
  }
  return (
    <span className="flex items-center gap-2 font-semibold text-metin-ikincil" data-testid="canli-durum">
      <Simge ad="gecmis" className="h-4 w-4" />
      {c.ornek ? "Örnek akış" : c.calistirma.durum === "calisiyor" ? `Geri sarıldı · ${zaman(c.kare?.zaman)}` : `Kayıt · ${zaman(c.calistirma.baslangic)}`}
    </span>
  );
}

function YakinlikDugmeleri({ bakis, setBakis, className }: { bakis: Bakis; setBakis: React.Dispatch<React.SetStateAction<Bakis>>; className: string }) {
  return (
    <div className={`flex items-center gap-2 ${className}`}>
      {bakis.z !== 1 && (
        <button type="button" onClick={() => setBakis(ILK_BAKIS)} className={`${ikincilDugme} h-11`}>
          Sığdır
        </button>
      )}
      <button type="button" aria-label="Uzaklaştır" title="Uzaklaştır" onClick={() => setBakis((b) => yakinlastir(b, 1 / 1.25))} className={kareDugme}>
        <Simge ad="eksi" className="h-4 w-4" />
      </button>
      <button type="button" aria-label="Yakınlaştır" title="Yakınlaştır" onClick={() => setBakis((b) => yakinlastir(b, 1.25))} className={kareDugme}>
        <Simge ad="arti" className="h-4 w-4" />
      </button>
    </div>
  );
}

function ZamanCubugu({ c }: { c: CanliDurum }) {
  const bostaCalisan = c.calisan && !c.canli;
  const adimlar = useRef<HTMLDivElement>(null);
  const sonAdim = c.adimlar.findLast((a) => a.durum !== "bekliyor")?.ad;

  // Adımlar dar ekranda yana kayar; sıradaki adım hep görünür kalsın.
  useEffect(() => {
    const kutu = adimlar.current;
    const d = kutu?.querySelector<HTMLElement>(`[data-adim="${sonAdim}"]`);
    if (kutu && d) kutu.scrollTo({ left: d.offsetLeft - (kutu.clientWidth - d.offsetWidth) / 2, behavior: "smooth" });
  }, [sonAdim]);

  return (
    <section aria-label="Zaman çubuğu" className="kart @container p-3">
      <div className="flex flex-wrap items-center gap-3 @5xl:flex-nowrap">
      <button
        type="button"
        onClick={c.oynat}
        disabled={c.kareler.length < 2}
        aria-label={c.oynuyor ? "Duraklat" : c.sonda ? "Baştan oynat" : "Oynat"}
        title={c.oynuyor ? "Duraklat" : c.sonda ? "Baştan oynat" : "Oynat"}
        data-testid="oynat"
        className={`${dugme} h-12 w-12 shrink-0 !p-0`}
      >
        <Simge ad={c.oynuyor ? "duraklat" : "calistir"} className="h-5 w-5" />
      </button>

      <div className="flex min-w-0 flex-1 flex-col gap-2 @max-5xl:contents">
        <div
          ref={adimlar}
          className="relative flex gap-1.5 overflow-x-auto [scrollbar-width:none] @max-5xl:order-first @max-5xl:basis-full"
          data-testid="adimlar"
        >
          {c.calistirma?.adimlar.map((a) => {
            const simdi = c.adimlar.find((x) => x.ad === a.ad)?.durum ?? "bekliyor";
            const kare = adimKaresi(c.kareler, a);
            return (
              <button
                key={a.ad}
                type="button"
                data-adim={a.ad}
                disabled={kare < 0}
                onClick={() => c.git(kare)}
                className={`flex h-9 flex-1 items-center justify-center gap-1.5 whitespace-nowrap rounded-lg px-3 text-sm font-semibold transition enabled:hover:brightness-95 disabled:cursor-default ${ADIM_RENGI[simdi]}`}
              >
                <Simge ad={simdi === "tamamlandi" ? "tamam" : adimSimgesi(a.ad)} className="h-4 w-4 shrink-0" />
                {ADIM_ADI[a.ad] ?? a.ad}
              </button>
            );
          })}
        </div>
        <input
          type="range"
          aria-label="Zaman"
          min={0}
          max={Math.max(0, c.kareler.length - 1)}
          value={Math.max(0, c.i)}
          disabled={c.kareler.length < 2}
          onChange={(e) => c.git(Number(e.target.value))}
          className="h-4 w-full min-w-0 cursor-pointer accent-(--ana) @max-5xl:w-0 @max-5xl:flex-1"
        />
      </div>

      <div className="flex items-center gap-2 @max-2xl:contents">
        <button
          type="button"
          onClick={() => c.setHiz(HIZLAR[(HIZLAR.indexOf(c.hiz) + 1) % HIZLAR.length])}
          aria-label={`Oynatma hızı ${c.hiz} kat`}
          title="Oynatma hızı"
          className={kareDugme}
        >
          {c.hiz}×
        </button>
        {bostaCalisan && (
          <button type="button" onClick={() => c.izle(null)} className={`${ikincilDugme} h-11 max-sm:basis-full`} data-testid="canliya-don">
            <span className="nabiz h-2.5 w-2.5 rounded-full bg-canli" />
            Canlıya dön
          </button>
        )}
      </div>
      </div>
    </section>
  );
}

export default function CanliAkisSayfasi() {
  const c = useCanli();
  const kok = useRef<HTMLDivElement>(null);
  const [buyuk, buyukDegistir] = useBuyuk(kok);
  const [bakis, setBakis] = useState(ILK_BAKIS);
  const [secilen, setSecilen] = useState<DugumId | null>(null);
  const [bolum, setBolum] = useState<Bolum>("yorunge");
  const [mesgul, setMesgul] = useState(false);
  const modeller = useAjanModelleri();
  const akis = usePanel().secim.gorunum === "sahne";

  const simdiki = c.etkin ?? "sef";
  const dugum = DUGUM[secilen ?? simdiki];
  const model = modeller[dugum.id]?.model;
  const sonHareket = c.hareketler.find((h) => h.dugum === dugum.id);
  const cumle = !c.calistirma || !c.kare
    ? ""
    : c.bitti
      ? (BITIS_CUMLESI[gorunurCalistirmaDurumu(c.calistirma)] ?? "Çalıştırma tamamlandı")
      : c.kare.hata
        ? "Bir hata oluştu"
        : (c.kare.dugum === simdiki && c.kare.cumle) || DUGUM[simdiki].cumle;
  const baslik = c.urun?.baslik ?? (c.ornek ? "Bir video nasıl hazırlanıyor?" : TUR_ADI[c.calistirma?.tur ?? "icerik"]);

  async function yap(istek: () => Promise<unknown>) {
    setMesgul(true);
    try {
      await istek();
      await c.denetle();
    } catch (e: any) {
      c.setHata(e.message);
    } finally {
      setMesgul(false);
    }
  }
  const baslat = () =>
    yap(async () => {
      await api("/api/calistir", { method: "POST", body: JSON.stringify({ tur: "icerik" }) });
      c.izle(null);
    });
  const durdur = () => yap(() => api(`/api/calistirmalar/${encodeURIComponent(c.calisan!.calistirma_id)}/iptal`, { method: "POST" }));

  // Büyütülmüş gösterimde, dar ekranda yalnızca seçilen bölüm görünür (yan çevrilmiş telefonda solda);
  // geniş ekranda hepsi yan yanadır.
  const bolumSinifi = (id: Bolum) =>
    `min-h-0 max-xl:kisa:col-start-1 max-xl:kisa:row-span-2 max-xl:kisa:row-start-1 ${bolum === id ? "" : "max-xl:hidden"}`;

  const d = DUZEN[akis ? "sahne" : "gozlemevi"];

  return (
    <div
      ref={kok}
      data-testid="canli-kok"
      data-buyuk={buyuk}
      className={`flex flex-col text-metin ${
        buyuk
          ? "fixed inset-x-0 top-0 z-40 h-dvh gap-3 bg-zemin pb-[max(0.75rem,env(safe-area-inset-bottom))] pl-[max(0.75rem,env(safe-area-inset-left))] pr-[max(0.75rem,env(safe-area-inset-right))] pt-[max(0.75rem,env(safe-area-inset-top))] kisa:gap-2 xl:gap-4 xl:p-6"
          : "gap-4"
      }`}
    >
      <div className={`flex justify-between gap-x-6 gap-y-3 ${buyuk ? "items-start" : "flex-wrap items-end"}`}>
        <div className={buyuk ? "min-w-0 flex-1" : "min-w-0 flex-[1_1_24rem]"}>
          <DurumSatiri c={c} />
          <h1
            className={`font-baslik font-bold leading-tight tracking-tight text-balance ${
              buyuk ? "line-clamp-2 text-[clamp(1.25rem,2.6vw,3rem)] kisa:line-clamp-1 kisa:text-lg" : "text-2xl sm:text-3xl"
            }`}
          >
            {c.yuklendi ? baslik : "Canlı gösterim"}
          </h1>
          {!buyuk && cumle && (
            <p className="mt-1 text-metin-ikincil" data-testid="cumle">
              {cumle}.
            </p>
          )}
        </div>
        <div className={`flex items-center gap-2 ${buyuk ? "" : "flex-wrap max-sm:w-full"}`}>
          <YakinlikDugmeleri bakis={bakis} setBakis={setBakis} className="max-xl:hidden" />
          <button
            type="button"
            onClick={buyukDegistir}
            aria-label={buyuk ? "Küçült" : "Büyüt"}
            className={`${buyuk ? dugme : `${ikincilDugme} max-sm:flex-1`} h-11`}
            data-testid="buyut"
          >
            <Simge ad={buyuk ? "kucult" : "buyut"} className="h-4 w-4" />
            <span className={buyuk ? "max-sm:hidden" : ""}>{buyuk ? "Küçült" : "Büyüt"}</span>
          </button>
          {/* Eski bir kayıt izlenirken süren üretim yanlışlıkla durdurulmasın. */}
          {!buyuk &&
            !(c.calisan && c.calisan !== c.calistirma) &&
            (c.calisan ? (
              <button type="button" onClick={durdur} disabled={mesgul} className={`${ikincilDugme} h-11 text-rose-700 max-sm:flex-1 dark:text-rose-300`}>
                <Simge ad="dur" className="h-4 w-4" />
                {mesgul ? "Durduruluyor…" : DURDUR[c.calisan.tur] ?? "Durdur"}
              </button>
            ) : (
              <button type="button" onClick={baslat} disabled={mesgul || !c.yuklendi} className={`${dugme} h-11 max-sm:flex-1`}>
                <Simge ad="calistir" className="h-4 w-4" />
                {mesgul ? "Başlatılıyor…" : "Üretimi başlat"}
              </button>
            ))}
        </div>
      </div>

      {c.hata && <Uyari tur="hata">{c.hata}</Uyari>}

      <div
        className={`grid min-h-0 gap-4 ${d.izgara} ${
          buyuk
            ? `flex-1 max-xl:grid-rows-[auto_minmax(0,1fr)_auto] max-xl:gap-3 max-xl:kisa:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)] max-xl:kisa:grid-rows-[auto_minmax(0,1fr)] xl:grid-rows-[minmax(0,1fr)_auto] ${d.buyukIzgara}`
            : "sm:grid-cols-2"
        }`}
      >
        {buyuk && (
          <div role="group" aria-label="Gösterilecek bölüm" className="flex gap-1 rounded-xl bg-yuzey p-1 max-xl:order-first max-xl:kisa:col-start-2 max-xl:kisa:row-start-1 xl:hidden">
            {BOLUMLER.map((b) => (
              <button
                key={b.id}
                type="button"
                aria-pressed={bolum === b.id}
                onClick={() => setBolum(b.id)}
                data-testid={`bolum-${b.id}`}
                className={`flex h-11 flex-1 items-center justify-center gap-1.5 rounded-lg text-sm font-semibold transition ${bolum === b.id ? "bg-one-cikan text-one-cikan-metin" : "text-metin"}`}
              >
                <Simge ad={b.simge} className="h-4 w-4" />
                {b.ad}
              </button>
            ))}
          </div>
        )}
        <div className={`relative ${d.harita} ${buyuk ? bolumSinifi("yorunge") : d.haritaBoyu}`}>
          <Yorunge durumlar={c.dugumler} secili={secilen} sec={(id) => setSecilen((s) => (s === id ? null : id))} bakis={bakis} setBakis={setBakis} buyuk={buyuk} akis={akis} />
          <YakinlikDugmeleri bakis={bakis} setBakis={setBakis} className="absolute bottom-0 right-0 xl:hidden" />
        </div>

        <div className={`flex min-w-0 flex-col gap-3 xl:gap-4 ${d.zaman} ${buyuk ? "order-last max-xl:kisa:col-start-2 max-xl:kisa:self-end" : "sm:col-span-2"}`}>
          {buyuk && secilen && (
            <p className="rounded-xl bg-yuzey px-4 py-2.5 text-sm xl:hidden" data-testid="secilen-aciklama">
              <b>{dugum.ad}:</b> {dugum.aciklama}
            </p>
          )}
          {buyuk && cumle && (
            <p
              className={`text-center font-baslik text-[clamp(1.25rem,2.6vw,3.25rem)] font-bold leading-tight text-vurgu kisa:text-xl ${secilen ? "max-xl:hidden" : ""}`}
              data-testid="cumle"
              aria-live="polite"
            >
              {cumle}
            </p>
          )}
          <ZamanCubugu c={c} />
        </div>

        {/* Telefonda önce seçilen ajanın bilgisi, sonra görüntü gelir. */}
        <aside aria-label="Üretim" className={`flex min-w-0 flex-col gap-4 ${buyuk ? `${d.urunBuyuk} ${bolumSinifi("goruntu")}` : `max-sm:flex-col-reverse ${d.urun}`}`}>
          <UrunOnizleme c={c} buyuk={buyuk} />
          <section className={`kart p-5 ${buyuk ? "max-xl:hidden" : ""}`} data-testid="dugum-ayrintisi">
            <KartBasligi simge={dugum.simge} alt={model ? `${dugum.tur} · ${MODEL_ADI[model] ?? model}` : dugum.tur}>
              {dugum.ad}
            </KartBasligi>
            <p className="mt-3 text-sm">{dugum.aciklama}</p>
            {sonHareket && (
              <p className="mt-3 flex items-start gap-2 border-t border-cizgi pt-3 text-sm font-semibold">
                <Simge ad={HAREKET_SIMGESI[sonHareket.hal]} className="mt-0.5 h-4 w-4 shrink-0 text-vurgu" />
                {sonHareket.baslik}
              </p>
            )}
            {c.calistirma && !c.ornek && !buyuk && (
              <Link href={`/calistirmalar/${c.calistirma.calistirma_id}`} className="dokun mt-3 inline-flex items-center gap-1.5 text-sm font-semibold text-vurgu hover:underline">
                Bütün kaydı aç
                <Simge ad="sag" className="h-4 w-4" />
              </Link>
            )}
          </section>
        </aside>

        <div className={`min-w-0 xl:rounded-2xl ${buyuk ? `overflow-y-auto ${d.bilgiBuyuk} ${bolumSinifi("bilgi")}` : d.bilgi}`}>
          <Pencereler c={c} yanYana={akis && !buyuk} />
        </div>
      </div>
    </div>
  );
}
