"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { Pencereler, saat } from "@/bilesenler/canli/pencereler";
import { UrunOnizleme } from "@/bilesenler/canli/UrunOnizleme";
import { useCanli, type CanliDurum } from "@/bilesenler/canli/useCanli";
import { ILK_BAKIS, yakinlastir, Yorunge } from "@/bilesenler/canli/Yorunge";
import { ADIM_ADI, api, dugme, ikincilDugme, Uyari } from "@/bilesenler/ortak";
import { Simge } from "@/bilesenler/simgeler";
import { adimKaresi, DUGUM, type DugumId } from "@/lib/canli";
import { gorunurCalistirmaDurumu, type Adim } from "@/lib/tipler";

const TUR_BASLIGI: Record<string, string> = { icerik: "Yeni video", yayin: "Video paylaşımı", analiz: "İzlenme analizi" };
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
const MODEL_ADI: Record<string, string> = { opus: "Opus", sonnet: "Sonnet", haiku: "Haiku" };
const HIZLAR = [1, 2, 4];
const kareDugme = `${ikincilDugme} h-11 w-11 !p-0`;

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
    <span className="font-semibold text-metin-ikincil" data-testid="canli-durum">
      {c.ornek ? "Örnek akış" : c.calistirma.durum === "calisiyor" ? `Geri sarıldı · ${saat(c.kare?.zaman)}` : `Kayıt · ${saat(c.calistirma.baslangic, true)}`}
    </span>
  );
}

function ZamanCubugu({ c }: { c: CanliDurum }) {
  const bostaCalisan = c.calisan && !c.canli;
  return (
    <section aria-label="Zaman çubuğu" className="flex flex-wrap items-center gap-3 rounded-2xl bg-yuzey p-3 lg:flex-nowrap">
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

      <div className="flex min-w-0 flex-1 flex-col gap-2">
        <div className="flex gap-1.5 overflow-x-auto">
          {c.calistirma?.adimlar.map((a) => {
            const simdi = c.adimlar.find((x) => x.ad === a.ad)?.durum ?? "bekliyor";
            const kare = adimKaresi(c.kareler, a);
            return (
              <button
                key={a.ad}
                type="button"
                disabled={kare < 0}
                onClick={() => c.git(kare)}
                className={`h-9 flex-1 whitespace-nowrap rounded-lg px-3 text-sm font-semibold transition enabled:hover:brightness-95 disabled:cursor-default ${ADIM_RENGI[simdi]}`}
              >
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
          className="h-4 w-full cursor-pointer accent-(--ana)"
        />
      </div>

      <div className="ml-auto flex items-center gap-2">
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
          <button type="button" onClick={() => c.izle(null)} className={`${ikincilDugme} h-11`} data-testid="canliya-don">
            <span className="nabiz h-2.5 w-2.5 rounded-full bg-canli" />
            Canlıya dön
          </button>
        )}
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
  const [mesgul, setMesgul] = useState(false);
  const modeller = useAjanModelleri();

  const simdiki = c.etkin ?? "sef";
  const dugum = DUGUM[secilen ?? simdiki];
  const model = modeller[dugum.id]?.model;
  const sonMesaj = c.kareler.slice(0, c.i + 1).findLast((k) => k.dugum === dugum.id)?.mesaj;
  const cumle = !c.calistirma || !c.kare
    ? ""
    : c.bitti
      ? (BITIS_CUMLESI[gorunurCalistirmaDurumu(c.calistirma)] ?? "Çalıştırma tamamlandı")
      : c.kare.hata
        ? "Bir hata oluştu"
        : DUGUM[simdiki].cumle;
  const baslik = c.urun?.baslik ?? (c.ornek ? "Bir video nasıl hazırlanıyor?" : TUR_BASLIGI[c.calistirma?.tur ?? "icerik"]);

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

  return (
    <div
      ref={kok}
      data-testid="canli-kok"
      data-buyuk={buyuk}
      className={`flex flex-col gap-4 text-metin ${buyuk ? "fixed inset-0 z-40 overflow-auto bg-zemin p-4 sm:p-6" : ""}`}
    >
      <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
        <div className="min-w-0 flex-[1_1_24rem]">
          <DurumSatiri c={c} />
          <h1 className={`font-baslik font-bold leading-tight tracking-tight text-balance ${buyuk ? "text-[clamp(1.5rem,2.6vw,3rem)]" : "text-2xl sm:text-3xl"}`}>
            {c.yuklendi ? baslik : "Canlı gösterim"}
          </h1>
          {!buyuk && cumle && (
            <p className="mt-1 text-metin-ikincil" data-testid="cumle">
              {cumle}.
            </p>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button type="button" aria-label="Uzaklaştır" title="Uzaklaştır" onClick={() => setBakis((b) => yakinlastir(b, 1 / 1.25))} className={kareDugme}>
            <Simge ad="eksi" className="h-4 w-4" />
          </button>
          <button type="button" aria-label="Yakınlaştır" title="Yakınlaştır" onClick={() => setBakis((b) => yakinlastir(b, 1.25))} className={kareDugme}>
            <Simge ad="arti" className="h-4 w-4" />
          </button>
          {bakis.z !== 1 && (
            <button type="button" onClick={() => setBakis(ILK_BAKIS)} className={`${ikincilDugme} h-11`}>
              Sığdır
            </button>
          )}
          <button type="button" onClick={buyukDegistir} className={`${buyuk ? dugme : ikincilDugme} h-11`} data-testid="buyut">
            <Simge ad={buyuk ? "kucult" : "buyut"} className="h-4 w-4" />
            {buyuk ? "Küçült" : "Büyüt"}
          </button>
          {/* Eski bir kayıt izlenirken süren üretim yanlışlıkla durdurulmasın. */}
          {!buyuk &&
            !(c.calisan && c.calisan !== c.calistirma) &&
            (c.calisan ? (
              <button type="button" onClick={durdur} disabled={mesgul} className={`${ikincilDugme} h-11 text-rose-700 dark:text-rose-300`}>
                {mesgul ? "Durduruluyor…" : "Üretimi durdur"}
              </button>
            ) : (
              <button type="button" onClick={baslat} disabled={mesgul || !c.yuklendi} className={`${dugme} h-11`}>
                {mesgul ? "Başlatılıyor…" : "Üretimi başlat"}
              </button>
            ))}
        </div>
      </div>

      {c.hata && <Uyari tur="hata">{c.hata}</Uyari>}

      <div
        className={`grid min-h-0 gap-4 sm:grid-cols-2 xl:grid-cols-[17rem_minmax(0,1fr)_19rem] ${buyuk ? "flex-1 xl:grid-rows-[minmax(0,1fr)] 2xl:grid-cols-[21rem_minmax(0,1fr)_22rem]" : ""}`}
      >
        <div className={`h-[30rem] sm:col-span-2 xl:order-2 xl:col-span-1 ${buyuk ? "xl:h-auto" : "xl:h-[40rem]"}`}>
          <Yorunge durumlar={c.dugumler} secili={secilen} sec={(id) => setSecilen((s) => (s === id ? null : id))} bakis={bakis} setBakis={setBakis} buyuk={buyuk} />
        </div>

        <aside aria-label="Üretim" className={`flex min-w-0 flex-col gap-4 xl:order-1 ${buyuk ? "xl:min-h-0" : "xl:h-[40rem]"}`}>
          <UrunOnizleme c={c} />
          <section className="rounded-2xl bg-yuzey p-5" data-testid="dugum-ayrintisi">
            <h2 className="font-baslik text-xl font-bold">{dugum.ad}</h2>
            <p className="text-sm text-metin-soluk">
              {dugum.tur}
              {model && ` · ${MODEL_ADI[model] ?? model}`}
            </p>
            <p className="mt-2 text-sm">{dugum.aciklama}</p>
            {sonMesaj && <p className="mt-2 line-clamp-3 break-words border-t border-cizgi pt-2 text-sm text-metin-ikincil">{sonMesaj}</p>}
            {c.calistirma && !c.ornek && !buyuk && (
              <Link href={`/calistirmalar/${c.calistirma.calistirma_id}`} className="mt-3 inline-block text-sm font-semibold text-vurgu hover:underline">
                Bütün kaydı aç
              </Link>
            )}
          </section>
        </aside>

        <div className={`xl:order-3 xl:overflow-y-auto xl:rounded-2xl ${buyuk ? "xl:min-h-0" : "xl:max-h-[40rem]"}`}>
          <Pencereler c={c} />
        </div>
      </div>

      {buyuk && cumle && (
        <p className="text-center font-baslik text-[clamp(1.5rem,2.6vw,3.25rem)] font-bold leading-tight text-vurgu" data-testid="cumle" aria-live="polite">
          {cumle}
        </p>
      )}

      <ZamanCubugu c={c} />
    </div>
  );
}
