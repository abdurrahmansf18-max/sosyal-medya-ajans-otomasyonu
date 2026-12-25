"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { SiraEtiketi } from "@/bilesenler/CalismaSirasi";
import { ModelHaritasi } from "@/bilesenler/canli/ModelHaritasi";
import { kutuSimgesi, N8N_SINIRI, N8nHaritasi } from "@/bilesenler/canli/N8nHaritasi";
import { Pencereler } from "@/bilesenler/canli/pencereler";
import { UrunOnizleme } from "@/bilesenler/canli/UrunOnizleme";
import { useCanli, type CanliDurum } from "@/bilesenler/canli/useCanli";
import { useModelGorunumu, useN8nGorunumu } from "@/bilesenler/canli/useGorunumler";
import { Yorunge } from "@/bilesenler/canli/Yorunge";
import { ADIM_ADI, api, dugme, ikincilDugme, KartBasligi, TUR_ADI, Uyari, zaman } from "@/bilesenler/ortak";
import { Simge, type SimgeAdi } from "@/bilesenler/simgeler";
import { usePanel } from "@/bilesenler/TemaSaglayici";
import { ILK_BAKIS, SINIR, yakinlastir, type Bakis, type Sinir } from "@/lib/bakis";
import { adimKaresi, adimSimgesi, DUGUM, type DugumId } from "@/lib/canli";
import type { Hareket } from "@/lib/hareketler";
import { AKIS_ADI } from "@/lib/kaynak";
import { AKIS_ACIKLAMASI, KUTU_TURU, kutuAciklamasi } from "@/lib/n8nCanli";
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
  iptal: "Sıradan çıkarıldı; hiç başlamadı",
  durduruldu: "Çalıştırma durduruldu",
};
const ADIM_RENGI: Record<Adim["durum"], string> = {
  bekliyor: "bg-sirada text-sirada-metin",
  calisiyor: "bg-canli text-canli-metin",
  tamamlandi: "bg-tamam text-tamam-metin",
  hata: "bg-rose-500 text-white",
  atlandi: "bg-sirada text-sirada-metin line-through",
};
const HAREKET_SIMGESI: Record<Hareket["hal"], SimgeAdi> = { suruyor: "saat", tamam: "tamam", karar: "beyin", uyari: "uyari", hata: "uyari", sira: "sira" };
const MODEL_ADI: Record<string, string> = { opus: "Opus", sonnet: "Sonnet", haiku: "Haiku" };
const HIZLAR = [1, 2, 4];
const kareDugme = `${ikincilDugme} h-11 w-11 shrink-0 !p-0`;

/** Telefonda büyütülen gösterim ekrana sığar; orta alanda bunlardan biri görünür ("harita": seçili görünüm). */
const BOLUMLER = [
  { id: "yorunge", ad: "Harita", simge: "beyin" },
  { id: "goruntu", ad: "Görüntü", simge: "video" },
  { id: "bilgi", ad: "Bilgi", simge: "kenar" },
] as const;
type Bolum = (typeof BOLUMLER)[number]["id"];

/** Aynı anın üç gösterimi: ajanlar, n8n akışının kutuları ve sahneyi üreten modelin içi. Kendiliğinden değişmez. */
const GORUNUMLER = [
  { id: "sistem", ad: "Sistem", simge: "beyin", ipucu: "Ajanlar ve araçlar" },
  { id: "n8n", ad: "n8n", simge: "akis", ipucu: "n8n akışının kutuları" },
  { id: "model", ad: "Model", simge: "katman", ipucu: "Sahneyi üreten modelin içi" },
] as const;
type Gorunum = (typeof GORUNUMLER)[number]["id"];

/** Sistem haritasındaki düğümden ilgili görünüme geçiş. */
const GECIS: Partial<Record<DugumId, Gorunum>> = { medya: "model", n8n: "n8n", seslendir: "n8n", kurgu: "n8n", panel: "n8n", instagram: "n8n" };

/** Seçili düğümün ayrıntı kartı (üç görünüm için aynı biçim). */
interface Ayrinti {
  simge: SimgeAdi;
  ad: string;
  alt?: string;
  aciklama: string;
  satir?: { simge: SimgeAdi; metin: string };
  gecis?: { gorunum: Gorunum; metin: string };
  dis?: { href: string; metin: string };
}

/** Bölümlerin geniş ekrandaki yeri. Gözlemevi'nde harita ortada, Sahne'de solda ve geniştir. */
const DUZEN = {
  gozlemevi: {
    izgara: "xl:grid-cols-[17rem_minmax(0,1fr)_19rem]",
    buyukIzgara: "2xl:grid-cols-[21rem_minmax(0,1fr)_22rem]",
    harita: "xl:order-2",
    haritaBoyu: "h-[31rem] sm:col-span-2 sm:h-[34rem] xl:col-span-1 xl:h-[40rem]",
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
    haritaBoyu: "h-[39rem] sm:col-span-2 sm:h-[34rem] xl:col-span-1 xl:h-[37rem]",
    zaman: "xl:col-start-1 xl:row-start-2 xl:col-span-1",
    urun: "xl:col-start-2 xl:row-start-1 xl:row-span-3 [&>:first-child]:xl:h-[39rem] [&>:first-child]:xl:flex-none",
    urunBuyuk: "xl:col-start-2 xl:row-start-1 xl:row-span-2",
    bilgi: "sm:col-span-2 xl:col-span-1 xl:col-start-1 xl:row-start-3",
    bilgiBuyuk: "xl:col-start-3 xl:row-start-1 xl:row-span-2",
  },
};

/** Ajanların modeli ve video/görsel modeli ayarlardan okunur; okunamazsa model adı gösterilmez. */
function useAyarlar(): { modeller: Record<string, { model: string }>; ayarlar: any } {
  const [y, setY] = useState<{ modeller: Record<string, { model: string }>; ayarlar: any }>({ modeller: {}, ayarlar: null });
  useEffect(() => {
    api<{ ajan_modelleri?: Record<string, { model: string }>; ayarlar?: any }>("/api/ayarlar")
      .then((r) => setY({ modeller: r.ajan_modelleri ?? {}, ayarlar: r.ayarlar ?? null }))
      .catch(() => {});
  }, []);
  return y;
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

function YakinlikDugmeleri({
  bakis,
  setBakis,
  sinir = SINIR,
  elle,
  takipEt,
  className,
}: {
  bakis: Bakis;
  setBakis: React.Dispatch<React.SetStateAction<Bakis>>;
  sinir?: Sinir;
  /** Kullanıcı yakınlığı elle değiştirdi (n8n: kamera izlemeyi bırakır). */
  elle?: () => void;
  /** n8n: kamerayı yeniden çalışan kutuya çevirir. */
  takipEt?: () => void;
  className: string;
}) {
  return (
    <div className={`flex items-center gap-2 ${className}`}>
      {takipEt && (
        <button type="button" onClick={takipEt} className={`${ikincilDugme} h-11`} data-testid="takip-et">
          <Simge ad="hedef" className="h-4 w-4" />
          Takip et
        </button>
      )}
      {bakis.z !== 1 && (
        <button
          type="button"
          onClick={() => {
            elle?.();
            setBakis(ILK_BAKIS);
          }}
          className={`${ikincilDugme} h-11`}
        >
          Sığdır
        </button>
      )}
      <button
        type="button"
        aria-label="Uzaklaştır"
        title="Uzaklaştır"
        onClick={() => {
          elle?.();
          setBakis((b) => yakinlastir(b, 1 / 1.25, sinir));
        }}
        className={kareDugme}
      >
        <Simge ad="eksi" className="h-4 w-4" />
      </button>
      <button
        type="button"
        aria-label="Yakınlaştır"
        title="Yakınlaştır"
        onClick={() => {
          elle?.();
          setBakis((b) => yakinlastir(b, 1.25, sinir));
        }}
        className={kareDugme}
      >
        <Simge ad="arti" className="h-4 w-4" />
      </button>
    </div>
  );
}

/** Sistem / n8n / Model seçimi. Çalışan görünümün düğmesinde nabız atan bir nokta vardır; görünüm kendiliğinden değişmez. */
function GorunumSecici({ gorunum, sec, calisan }: { gorunum: Gorunum; sec: (g: Gorunum) => void; calisan: Record<Gorunum, boolean> }) {
  return (
    <div role="tablist" aria-label="Gösterim" className="flex gap-1 rounded-xl bg-yuzey p-1 shadow-sm ring-1 ring-cizgi max-sm:w-full" data-testid="gorunum-secici">
      {GORUNUMLER.map((g) => (
        <button
          key={g.id}
          type="button"
          role="tab"
          aria-selected={gorunum === g.id}
          title={g.ipucu}
          onClick={() => sec(g.id)}
          data-testid={`gorunum-${g.id}`}
          data-calisiyor={calisan[g.id]}
          className={`relative flex h-11 items-center justify-center gap-2 rounded-lg px-3.5 text-sm font-semibold transition max-sm:min-w-0 max-sm:flex-1 max-sm:gap-1.5 max-sm:px-2 ${
            gorunum === g.id ? "bg-one-cikan text-one-cikan-metin shadow-sm" : "text-metin hover:bg-yuzey-uzeri"
          }`}
        >
          <Simge ad={g.simge} className="h-4 w-4 shrink-0" />
          {g.ad}
          {calisan[g.id] && (
            <span className="nabiz h-2.5 w-2.5 shrink-0 rounded-full bg-canli" aria-label="çalışıyor" title="Şu an çalışıyor" />
          )}
        </button>
      ))}
    </div>
  );
}

function AyrintiKarti({ a, gec, ek }: { a: Ayrinti; gec: (g: Gorunum) => void; ek?: React.ReactNode }) {
  return (
    <>
      <KartBasligi simge={a.simge} alt={a.alt}>
        {a.ad}
      </KartBasligi>
      <p className="mt-3 text-sm">{a.aciklama}</p>
      {a.satir && (
        <p className="mt-3 flex items-start gap-2 border-t border-cizgi pt-3 text-sm font-semibold">
          <Simge ad={a.satir.simge} className="mt-0.5 h-4 w-4 shrink-0 text-vurgu" />
          {a.satir.metin}
        </p>
      )}
      {(a.gecis || a.dis || ek) && (
        <div className="mt-3 flex flex-wrap gap-x-5 gap-y-1">
          {a.gecis && (
            <button type="button" onClick={() => gec(a.gecis!.gorunum)} className="dokun inline-flex items-center gap-1.5 text-sm font-semibold text-vurgu hover:underline" data-testid="gorunume-gec">
              <Simge ad={GORUNUMLER.find((g) => g.id === a.gecis!.gorunum)!.simge} className="h-4 w-4" />
              {a.gecis.metin}
            </button>
          )}
          {a.dis && (
            <a href={a.dis.href} target="_blank" rel="noreferrer" className="dokun inline-flex items-center gap-1.5 text-sm font-semibold text-vurgu hover:underline">
              {a.dis.metin}
              <Simge ad="disari" className="h-4 w-4" />
            </a>
          )}
          {ek}
        </div>
      )}
    </>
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
  const [gorunum, setGorunum] = useState<Gorunum>("sistem");
  // n8n Akışları sayfasındaki "Canlı izle" bağlantısı görünümü adresle seçer (?gorunum=n8n).
  useEffect(() => {
    const g = new URLSearchParams(window.location.search).get("gorunum");
    if (GORUNUMLER.some((x) => x.id === g)) setGorunum(g as Gorunum);
  }, []);
  const [bakislar, setBakislar] = useState<Record<Gorunum, Bakis>>({ sistem: ILK_BAKIS, n8n: ILK_BAKIS, model: ILK_BAKIS });
  const bakisAyarla = useMemo(
    () =>
      Object.fromEntries(
        GORUNUMLER.map((g) => [
          g.id,
          (d: React.SetStateAction<Bakis>) => setBakislar((b) => ({ ...b, [g.id]: typeof d === "function" ? d(b[g.id]) : d })),
        ]),
      ) as Record<Gorunum, React.Dispatch<React.SetStateAction<Bakis>>>,
    [],
  );
  const [takip, setTakip] = useState(true);
  const birak = useCallback(() => setTakip(false), []);
  const [secilenAkis, setSecilenAkis] = useState<string | null>(null);
  const [secilen, setSecilen] = useState<DugumId | null>(null);
  const [secilenKutu, setSecilenKutu] = useState<string | null>(null);
  const [secilenParca, setSecilenParca] = useState<string | null>(null);
  const [bolum, setBolum] = useState<Bolum>("yorunge");
  const [mesgul, setMesgul] = useState(false);
  const { modeller, ayarlar } = useAyarlar();
  const akis = usePanel().secim.gorunum === "sahne";
  const n8n = useN8nGorunumu(c, secilenAkis);
  const model = useModelGorunumu(c, ayarlar);

  const simdiki = c.etkin ?? "sef";
  const dugum = DUGUM[secilen ?? simdiki];
  const ajanModeli = modeller[dugum.id]?.model;
  const sonHareket = c.hareketler.find((h) => h.dugum === dugum.id);
  const cumle = !c.calistirma || !c.kare
    ? ""
    : c.bitti
      ? (BITIS_CUMLESI[gorunurCalistirmaDurumu(c.calistirma)] ?? "Çalıştırma tamamlandı")
      : c.kare.hata
        ? "Bir hata oluştu"
        : (c.kare.dugum === simdiki && c.kare.cumle) || DUGUM[simdiki].cumle;
  const baslik = c.urun?.baslik ?? (c.ornek ? "Bir video nasıl hazırlanıyor?" : TUR_ADI[c.calistirma?.tur ?? "icerik"]);

  const calisan: Record<Gorunum, boolean> = {
    sistem: !c.bitti && c.calistirma?.durum === "calisiyor",
    n8n: n8n.suren !== null,
    model: model.suren !== null,
  };
  const gorunumSec = (g: Gorunum) => {
    if (g === "n8n") setTakip(true);
    setGorunum(g);
  };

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

  /* ---- Görünüme göre: durum satırı ve seçili düğümün ayrıntısı ---- */
  const akisAdi = n8n.cizim?.ad ?? AKIS_ADI[n8n.akis ?? ""] ?? n8n.akis ?? "n8n";
  const n8nDis = n8n.yanit?.baglanti ? { href: n8n.yanit.baglanti, metin: "n8n'de aç" } : undefined;
  const sahneAdi = model.is?.sahne_no ? `Sahne ${model.is.sahne_no}${model.toplam ? `/${model.toplam}` : ""}` : "Sahne";
  const modelRozeti = Object.values(model.an.rozet)[0];

  let durumSatiri: { simge: SimgeAdi; metin: string; canli?: boolean; not?: string } | null = null;
  let ayrinti: Ayrinti;
  if (gorunum === "n8n") {
    const an = n8n.an;
    durumSatiri = !n8n.yanit
      ? { simge: "saat", metin: "Akışın kutuları yükleniyor…" }
      : !n8n.cizim
        ? { simge: "uyari", metin: `${akisAdi} akışı bulunamadı` }
        : n8n.kayitsiz
          ? { simge: "uyari", metin: "Bu kayıt eski biçimde; n8n kutuları izlenemiyor. Sistem görünümüne bakın." }
          : an?.durum === "calisiyor" && an.etkin
          ? { simge: "calistir", metin: `${akisAdi} · Şu an: ${an.etkin}${an.rozet[an.etkin] ? ` (${an.rozet[an.etkin]})` : ""}`, canli: true }
          : an?.durum === "hata"
            ? { simge: "uyari", metin: `${akisAdi} akışı hata verdi` }
            : an?.durum === "bitti"
              ? { simge: "tamam", metin: `${akisAdi} akışı tamamlandı` }
              : { simge: "saat", metin: c.bitti ? `${akisAdi} akışı bu çalıştırmada çalışmadı` : `n8n beklemede · sıradaki akış: ${akisAdi}` };
    if (durumSatiri && n8n.yanit?.kaynak === "kopya" && n8n.cizim) durumSatiri.not = "Depodaki kopya";
    const kutuAdi = secilenKutu ?? an?.etkin ?? null;
    const kutu = kutuAdi ? n8n.cizim?.kutular.find((k) => k.ad === kutuAdi) : undefined;
    ayrinti = kutu
      ? {
          simge: kutuSimgesi(kutu.ad, kutu.tur),
          ad: kutu.ad,
          alt: [KUTU_TURU[kutu.tur] ?? kutu.tur, an?.rozet[kutu.ad], akisAdi].filter(Boolean).join(" · "),
          aciklama: kutuAciklamasi(kutu),
          satir: kutu.ad === an?.etkin && an.mesaj ? { simge: "saat", metin: an.mesaj } : undefined,
          gecis: kutu.ad === "Sahneyi üret" ? { gorunum: "model", metin: "Modelin içini izle" } : undefined,
          dis: n8nDis,
        }
      : {
          simge: "akis",
          ad: akisAdi,
          alt: "n8n akışı",
          aciklama: AKIS_ACIKLAMASI[n8n.akis ?? ""] ?? "Şefin devrettiği sabit işleri sırayla yapan n8n akışı.",
          satir:
            n8n.yanit?.kaynak === "kopya" && n8n.cizim
              ? { simge: "uyari", metin: "n8n'e ulaşılamadı; akışın depodaki kopyası gösteriliyor. Kutulara dokununca ne yaptıkları görünür." }
              : { simge: "goz", metin: "Kutulara dokununca ne yaptıkları görünür." },
          dis: n8nDis,
        };
  } else if (gorunum === "model") {
    const an = model.an;
    const durum = model.is?.durum;
    durumSatiri =
      !model.is || an.asama < 0
        ? { simge: "saat", metin: "Model bekliyor · sahne üretimi başlayınca burada canlı izlenir" }
        : durum === "hata" || (an.asama >= 0 && Object.values(an.durumlar).includes("hata"))
          ? { simge: "uyari", metin: `${sahneAdi} üretilirken hata oluştu` }
          : an.asama >= model.tanim.asamalar.length
            ? { simge: "tamam", metin: `${sahneAdi} hazır${model.suren ? "" : c.bitti ? "" : " · model şu an çalışmıyor"}` }
            : { simge: "calistir", metin: `${sahneAdi} · ${an.cumle}${modelRozeti ? ` · ${modelRozeti}` : ""}`, canli: true };
    const parca = model.tanim.kutular.find((k) => k.id === secilenParca) ?? model.tanim.kutular.find((k) => an.durumlar[k.id] === "calisiyor");
    ayrinti = parca
      ? {
          simge: parca.simge,
          ad: parca.ad,
          alt: [parca.alt, an.rozet[parca.id]].filter(Boolean).join(" · "),
          aciklama: parca.aciklama,
          satir: { simge: "katman", metin: `${model.tanim.ad} · ${model.tanim.alt}` },
        }
      : {
          simge: "katman",
          ad: model.tanim.ad,
          alt: model.tanim.alt,
          aciklama:
            model.tanim.tur === "threejs"
              ? "Bu sahne bir yapay zekâ modeliyle değil, Three.js koduyla çizilir. Parçalara dokununca ne yaptıkları görünür."
              : "Sahne üretilirken modelin hangi parçasının çalıştığı burada canlı görünür. Parçalara dokununca ne yaptıkları görünür.",
        };
  } else {
    ayrinti = {
      simge: dugum.simge,
      ad: dugum.ad,
      alt: ajanModeli ? `${dugum.tur} · ${MODEL_ADI[ajanModeli] ?? ajanModeli}` : dugum.tur,
      aciklama: dugum.aciklama,
      satir: sonHareket ? { simge: HAREKET_SIMGESI[sonHareket.hal], metin: sonHareket.baslik } : undefined,
      gecis: GECIS[dugum.id] ? { gorunum: GECIS[dugum.id]!, metin: GECIS[dugum.id] === "model" ? "Modelin içini izle" : "n8n akışını izle" } : undefined,
    };
  }
  const seciliVar = gorunum === "sistem" ? secilen !== null : gorunum === "n8n" ? secilenKutu !== null : secilenParca !== null;

  // Büyütülmüş gösterimde, dar ekranda yalnızca seçilen bölüm görünür (yan çevrilmiş telefonda solda);
  // geniş ekranda hepsi yan yanadır.
  const bolumSinifi = (id: Bolum) =>
    `min-h-0 max-xl:kisa:col-start-1 max-xl:kisa:row-span-2 max-xl:kisa:row-start-1 ${bolum === id ? "" : "max-xl:hidden"}`;

  const d = DUZEN[akis ? "sahne" : "gozlemevi"];
  const bakis = bakislar[gorunum];
  const setBakis = bakisAyarla[gorunum];
  const yakinlik = {
    bakis,
    setBakis,
    ...(gorunum === "n8n"
      ? { sinir: N8N_SINIRI, elle: birak, takipEt: !takip && n8n.an?.etkin ? () => setTakip(true) : undefined }
      : {}),
  };
  const gorunumTanimi = GORUNUMLER.find((g) => g.id === gorunum)!;

  let harita: React.ReactNode;
  if (gorunum === "n8n") {
    harita =
      n8n.cizim && n8n.an ? (
        <N8nHaritasi
          cizim={n8n.cizim}
          an={n8n.an}
          secili={secilenKutu}
          sec={(ad) => setSecilenKutu((s) => (s === ad ? null : ad))}
          bakis={bakis}
          setBakis={setBakis}
          takip={takip}
          birak={birak}
          buyuk={buyuk}
          kare={akis}
        />
      ) : (
        <div className="grid h-full place-items-center rounded-2xl text-sm text-metin-ikincil" data-testid="n8n-haritasi">
          {n8n.yanit ? "Bu akışın çizimi bulunamadı." : "Akış yükleniyor…"}
        </div>
      );
  } else if (gorunum === "model") {
    harita = (
      <ModelHaritasi
        tanim={model.tanim}
        an={model.an}
        secili={secilenParca}
        sec={(id) => setSecilenParca((s) => (s === id ? null : id))}
        bakis={bakis}
        setBakis={setBakis}
        buyuk={buyuk}
        kare={akis}
      />
    );
  } else {
    harita = <Yorunge durumlar={c.dugumler} secili={secilen} sec={(id) => setSecilen((s) => (s === id ? null : id))} bakis={bakis} setBakis={setBakis} buyuk={buyuk} akis={akis} />;
  }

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
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
            <DurumSatiri c={c} />
            <SiraEtiketi kuyruk={c.kuyruk} />
          </div>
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
          <YakinlikDugmeleri {...yakinlik} className="max-xl:hidden" />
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
                <Simge ad={b.id === "yorunge" ? gorunumTanimi.simge : b.simge} className="h-4 w-4" />
                {b.id === "yorunge" ? gorunumTanimi.ad : b.ad}
              </button>
            ))}
          </div>
        )}
        <div className={`flex min-w-0 flex-col gap-2 ${d.harita} ${akis ? "p-2" : ""} ${buyuk ? bolumSinifi("yorunge") : d.haritaBoyu}`}>
          <div className="flex flex-wrap items-center gap-2">
            <GorunumSecici gorunum={gorunum} sec={gorunumSec} calisan={calisan} />
            {gorunum === "n8n" && n8n.akislar.length > 1 && (
              <div className="flex flex-wrap gap-1.5" role="group" aria-label="n8n akışı" data-testid="akis-secici">
                {n8n.akislar.map((a) => (
                  <button
                    key={a}
                    type="button"
                    aria-pressed={n8n.akis === a}
                    onClick={() => {
                      setSecilenAkis(a);
                      setSecilenKutu(null);
                      setTakip(true);
                    }}
                    className={`inline-flex h-9 items-center gap-1.5 rounded-full px-3 text-sm font-semibold ring-1 transition ${
                      n8n.akis === a ? "bg-vurgu/15 text-vurgu ring-vurgu/40" : "text-metin-ikincil ring-cizgi hover:bg-yuzey-uzeri"
                    }`}
                  >
                    {n8n.suren === a && <span className="nabiz h-2 w-2 rounded-full bg-canli" />}
                    {AKIS_ADI[a] ?? a}
                  </button>
                ))}
              </div>
            )}
          </div>
          {durumSatiri && (
            <p className="flex min-w-0 items-center gap-2 px-1 text-sm font-semibold" data-testid="gorunum-durumu" aria-live="polite">
              {durumSatiri.canli ? <span className="nabiz h-2.5 w-2.5 shrink-0 rounded-full bg-canli" /> : <Simge ad={durumSatiri.simge} className="h-4 w-4 shrink-0 text-vurgu" />}
              <span className="min-w-0 line-clamp-2">{durumSatiri.metin}</span>
              {durumSatiri.not && (
                <span className="shrink-0 rounded-full bg-sirada px-2 py-0.5 text-xs font-bold text-metin-ikincil" title="n8n'e ulaşılamadı; akışın depodaki kopyası gösteriliyor.">
                  {durumSatiri.not}
                </span>
              )}
            </p>
          )}
          <div className="relative min-h-0 flex-1">
            {harita}
            <YakinlikDugmeleri {...yakinlik} className="absolute bottom-0 right-0 xl:hidden" />
          </div>
        </div>

        <div className={`flex min-w-0 flex-col gap-3 xl:gap-4 ${d.zaman} ${buyuk ? "order-last max-xl:kisa:col-start-2 max-xl:kisa:self-end" : "sm:col-span-2"}`}>
          {buyuk && seciliVar && (
            <div className="rounded-xl bg-yuzey px-4 py-2.5 text-sm xl:hidden" data-testid="secilen-aciklama">
              <p>
                <b>{ayrinti.ad}:</b> {ayrinti.aciklama}
              </p>
              {ayrinti.gecis && (
                <button type="button" onClick={() => gorunumSec(ayrinti.gecis!.gorunum)} className="dokun mt-1 inline-flex items-center gap-1.5 font-semibold text-vurgu">
                  <Simge ad="sag" className="h-4 w-4" />
                  {ayrinti.gecis.metin}
                </button>
              )}
            </div>
          )}
          {buyuk && cumle && (
            <p
              className={`text-center font-baslik text-[clamp(1.25rem,2.6vw,3.25rem)] font-bold leading-tight text-vurgu kisa:text-xl ${seciliVar ? "max-xl:hidden" : ""}`}
              data-testid="cumle"
              aria-live="polite"
            >
              {cumle}
            </p>
          )}
          <ZamanCubugu c={c} />
        </div>

        {/* Telefonda önce seçilen düğümün bilgisi, sonra görüntü gelir. */}
        <aside aria-label="Üretim" className={`flex min-w-0 flex-col gap-4 ${buyuk ? `${d.urunBuyuk} ${bolumSinifi("goruntu")}` : `max-sm:flex-col-reverse ${d.urun}`}`}>
          <UrunOnizleme c={c} buyuk={buyuk} />
          <section className={`kart p-5 ${buyuk ? "max-xl:hidden" : ""}`} data-testid="dugum-ayrintisi">
            <AyrintiKarti
              a={ayrinti}
              gec={gorunumSec}
              ek={
                gorunum === "sistem" && c.calistirma && !c.ornek && !buyuk ? (
                  <Link href={`/calistirmalar/${c.calistirma.calistirma_id}`} className="dokun inline-flex items-center gap-1.5 text-sm font-semibold text-vurgu hover:underline">
                    Bütün kaydı aç
                    <Simge ad="sag" className="h-4 w-4" />
                  </Link>
                ) : undefined
              }
            />
          </section>
        </aside>

        <div className={`min-w-0 xl:rounded-2xl ${buyuk ? `overflow-y-auto ${d.bilgiBuyuk} ${bolumSinifi("bilgi")}` : d.bilgi}`}>
          <Pencereler c={c} yanYana={akis && !buyuk} />
        </div>
      </div>
    </div>
  );
}
