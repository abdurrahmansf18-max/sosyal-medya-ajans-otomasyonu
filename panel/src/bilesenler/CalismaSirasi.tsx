"use client";

import Link from "next/link";
import { useState } from "react";
import { ADIM_ADI, api, Bilgi, calistirmaAdi, dugme, ikincilDugme, Ilerleme, kart, KartBasligi, tehlikeDugme, TUR_ADI, TUR_SIMGE, zaman } from "@/bilesenler/ortak";
import { Simge } from "@/bilesenler/simgeler";
import { istanbulGunAnahtari, saatte } from "@/lib/liste";
import type { CalistirmaDurumu, KuyrukDurumu, KuyrukOgesi } from "@/lib/tipler";

/** Yerel saat ("15:40"); bugün değilse günüyle ("Yarın" yerine tarih: zaman()). */
export function siraSaati(iso?: string): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (istanbulGunAnahtari(d) !== istanbulGunAnahtari(new Date())) return zaman(iso);
  return d.toLocaleTimeString("tr-TR", { timeZone: "Europe/Istanbul", hour: "2-digit", minute: "2-digit" });
}

const TAKVIM_NOTU = /^Üretim takvimi \((\d{2}:\d{2})\)\.\s*(.*)$/s;

/** Sıradaki işin ekrandaki adı ve alt satırı: kullanıcının notu, takvim saati veya yapılacak iş. */
export function siraAdi(o: Pick<KuyrukOgesi, "tur" | "not">, c?: Pick<CalistirmaDurumu, "tur" | "video_basligi">): { ad: string; alt?: string; takvim?: string } {
  if (c?.video_basligi) return { ad: c.video_basligi };
  const takvim = o.not ? TAKVIM_NOTU.exec(o.not) : null;
  const not = (takvim ? takvim[2] : o.not)?.trim().replace(/\.$/, "");
  if (o.tur !== "icerik") return { ad: TUR_ADI[o.tur] ?? o.tur, ...(not ? { alt: not } : {}), ...(takvim ? { takvim: takvim[1] } : {}) };
  if (not) return { ad: not, ...(takvim ? { takvim: takvim[1] } : {}) };
  return { ad: takvim ? "Otomatik video" : "Yeni video", alt: "Konuyu ajanlar seçecek", ...(takvim ? { takvim: takvim[1] } : {}) };
}

/** Bir şeridin yürüyen ve sıradaki işleri. */
export function seritOgeleri(kuyruk: KuyrukDurumu | null | undefined, serit: KuyrukOgesi["serit"] = "uretim") {
  const ogeler = kuyruk?.ogeler.filter((o) => o.serit === serit) ?? [];
  return { yuruyen: ogeler.find((o) => o.sira === 0) ?? null, sirada: ogeler.filter((o) => o.sira > 0) };
}

/** Sıradaki iş sayısı (yalnızca üretim şeridi; Canlı Akış ve Özet'teki kısa gösterim için). */
export const siradakiSayisi = (kuyruk: KuyrukDurumu | null | undefined) => seritOgeleri(kuyruk).sirada.length;

/** Telefonda düğmeler kendi satırına iner; numaranın sağında, metinle aynı hizada başlar (çizginin üstüne binmez). */
const TELEFONDA_ICERDE = "max-sm:ml-14 max-sm:w-[calc(100%-3.5rem)]";

function Yuruyen({ o, c }: { o: KuyrukOgesi; c?: CalistirmaDurumu }) {
  const adim = c?.adimlar.find((a) => a.durum === "calisiyor");
  const { ad } = siraAdi(o, c);
  return (
    <li className="relative flex flex-wrap items-center gap-3 rounded-2xl bg-canli/10 p-3 sm:gap-4" data-testid={`sira-${o.calistirma_id}`}>
      <span className="hale relative grid h-11 w-11 shrink-0 place-items-center rounded-full bg-canli text-canli-metin [--hale:var(--canli)]">
        <Simge ad={TUR_SIMGE[o.tur] ?? "calistir"} className="h-5 w-5" />
      </span>
      <div className="min-w-0 flex-[1_1_14rem]">
        <span className="flex items-center gap-2 text-sm font-semibold text-canli-yazi">
          <span className="nabiz h-2 w-2 rounded-full bg-canli" />
          {o.tur === "yayin" ? "Şu an paylaşılıyor" : "Şu an üretiliyor"}
        </span>
        <b className="block font-bold leading-snug text-balance">{ad}</b>
        {c && (
          <div className="mt-1.5 flex max-w-md items-center gap-3">
            <Ilerleme adimlar={c.adimlar} genis />
            {adim && <span className="shrink-0 text-sm font-semibold">{ADIM_ADI[adim.ad] ?? adim.ad}</span>}
          </div>
        )}
        {o.tahmini_bitis && (
          <Bilgi simge="saat" className="mt-1.5">
            Tahmini bitiş {siraSaati(o.tahmini_bitis)}
          </Bilgi>
        )}
      </div>
      <Link href="/canli" className={`${ikincilDugme} min-h-11 ${TELEFONDA_ICERDE}`}>
        <Simge ad="kivilcim" className="h-4 w-4" />
        Canlı izle
      </Link>
    </li>
  );
}

/**
 * Claude kullanım sınırı dolu: şerit sınır açılana kadar yeni iş başlatmaz. Yürüyen işin yerinde durur; kullanıcının
 * bir şey yapması gerekmez (sınıra takılan iş bir kez kendiliğinden yeniden denenir).
 */
function SinirBeklemesi({ acilis }: { acilis: string }) {
  return (
    <li className="relative flex flex-wrap items-center gap-3 rounded-2xl bg-amber-500/15 p-3 sm:gap-4" data-testid="sinir-beklemesi">
      <span className="relative grid h-11 w-11 shrink-0 place-items-center rounded-full bg-amber-400 text-amber-950 ring-4 ring-yuzey">
        <Simge ad="saat" className="h-5 w-5" />
      </span>
      <div className="min-w-0 flex-[1_1_14rem]">
        <span className="text-sm font-semibold text-amber-900 dark:text-amber-200">Sıra bekliyor</span>
        <b className="block font-bold leading-snug text-balance">Claude kullanım sınırı doldu</b>
        <span className="block text-sm text-metin-ikincil">
          Sınır {saatte(acilis)} açılıyor; sıra o zaman kendiliğinden sürer. Bir şey yapmanız gerekmez.
        </span>
      </div>
    </li>
  );
}

function Siradaki({ o, cikar, mesgul }: { o: KuyrukOgesi; cikar?: (id: string) => Promise<void>; mesgul: boolean }) {
  const [soruyor, setSoruyor] = useState(false);
  const { ad, alt, takvim } = siraAdi(o);
  return (
    <li className="relative flex flex-wrap items-center gap-3 p-3 sm:gap-4" data-testid={`sira-${o.calistirma_id}`}>
      <span
        className="relative grid h-11 w-11 shrink-0 place-items-center rounded-full bg-sirada font-baslik text-lg font-bold tabular-nums text-sirada-metin ring-4 ring-yuzey"
        aria-label={`${o.sira}. sırada`}
      >
        {o.sira}
      </span>
      <div className="min-w-0 flex-[1_1_14rem]">
        <b className="block font-semibold leading-snug text-balance">{ad}</b>
        {alt && <span className="block text-sm text-metin-soluk">{alt}</span>}
        <span className="mt-1 flex flex-wrap gap-x-4 gap-y-1">
          {o.tur !== "icerik" && ad !== TUR_ADI[o.tur] && <Bilgi simge={TUR_SIMGE[o.tur] ?? "calistir"}>{TUR_ADI[o.tur]}</Bilgi>}
          {o.onceki_calistirma && <Bilgi simge="yenile">Yeniden deneme</Bilgi>}
          {o.onceki_calistirma ? null : takvim ? <Bilgi simge="takvim">Takvimden, {takvim}</Bilgi> : <Bilgi simge="arti">{siraSaati(o.siraya_alinma)} eklendi</Bilgi>}
          {o.en_erken_baslama && (o.sira === 1 || !o.tahmini_baslama) ? (
            <Bilgi simge="saat">
              {o.sira === 1 ? "Başlama" : "En erken"} {siraSaati(o.en_erken_baslama)} (sınır açılınca)
            </Bilgi>
          ) : (
            o.tahmini_baslama && <Bilgi simge="saat">Tahmini başlama {siraSaati(o.tahmini_baslama)}</Bilgi>
          )}
          {o.ozel_ayar && <Bilgi simge="ayar">{o.ozel_ayar}</Bilgi>}
        </span>
      </div>
      {cikar &&
        (soruyor ? (
          <span className={`flex flex-wrap items-center gap-2 ${TELEFONDA_ICERDE}`} role="group" aria-label="Sıradan çıkarma onayı">
            <span className="text-sm font-semibold max-sm:basis-full">Sıradan çıkarılsın mı?</span>
            <button
              type="button"
              disabled={mesgul}
              onClick={() => cikar(o.calistirma_id).finally(() => setSoruyor(false))}
              className={`${tehlikeDugme} min-h-11 whitespace-nowrap max-sm:flex-1`}
            >
              <Simge ad="carpi" className="h-4 w-4" />
              {mesgul ? "Çıkarılıyor…" : "Evet, çıkar"}
            </button>
            <button type="button" onClick={() => setSoruyor(false)} className={`${ikincilDugme} min-h-11 whitespace-nowrap max-sm:flex-1`}>
              Vazgeç
            </button>
          </span>
        ) : (
          <button type="button" onClick={() => setSoruyor(true)} className={`${ikincilDugme} min-h-11 ${TELEFONDA_ICERDE}`} data-testid={`cikar-${o.calistirma_id}`}>
            <Simge ad="carpi" className="h-4 w-4" />
            Sıradan çıkar
          </button>
        ))}
    </li>
  );
}

/** Şu an çalışan iş (sırada kimse yokken eskisi gibi tek kart). */
function SurenIs({ o, c }: { o: KuyrukOgesi; c: CalistirmaDurumu }) {
  const adim = c.adimlar.find((a) => a.durum === "calisiyor");
  return (
    <section className={`${kart} flex flex-wrap items-center gap-4`} data-testid={`suren-${c.calistirma_id}`}>
      <span className="hale grid h-12 w-12 shrink-0 place-items-center rounded-2xl bg-canli text-canli-metin [--hale:var(--canli)]">
        <Simge ad={TUR_SIMGE[c.tur] ?? "calistir"} className="h-6 w-6" />
      </span>
      <div className="min-w-0 flex-[1_1_16rem]">
        <span className="flex items-center gap-2 text-sm font-semibold text-canli-yazi">
          <span className="nabiz h-2.5 w-2.5 rounded-full bg-canli" />
          Şu an çalışıyor
        </span>
        <h2 className="text-lg font-bold leading-snug text-balance">{calistirmaAdi(c)}</h2>
        <div className="mt-2 flex max-w-md items-center gap-3">
          <Ilerleme adimlar={c.adimlar} genis />
          {adim && <span className="shrink-0 text-sm font-semibold">{ADIM_ADI[adim.ad] ?? adim.ad}</span>}
        </div>
        {o.tahmini_bitis && (
          <Bilgi simge="saat" className="mt-1.5">
            Tahmini bitiş {siraSaati(o.tahmini_bitis)}
          </Bilgi>
        )}
      </div>
      <Link href="/canli" className={`${dugme} max-sm:w-full`}>
        <Simge ad="kivilcim" className="h-4 w-4" />
        Canlı izle
      </Link>
    </section>
  );
}

/**
 * Çalışma sırası: her şeritte şu an çalışan iş ve sırada bekleyenler, sırasıyla. Videolar aynı anda değil sırayla
 * üretilir; sıradaki iş önceki bitince kendiliğinden başlar. Sıradaki iş buradan çıkarılabilir.
 */
export function CalismaSirasi({ kuyruk, liste, yenile }: { kuyruk: KuyrukDurumu | null | undefined; liste: CalistirmaDurumu[]; yenile: () => Promise<unknown> | void }) {
  const [mesgul, setMesgul] = useState(false);
  const [hata, setHata] = useState<string | null>(null);
  if (!kuyruk) return null;

  async function cikar(id: string) {
    setMesgul(true);
    setHata(null);
    try {
      await api(`/api/calistirmalar/${encodeURIComponent(id)}/iptal`, { method: "POST" });
      await yenile();
    } catch (e: any) {
      setHata(`Sıradan çıkarılamadı: ${e.message}`);
    } finally {
      setMesgul(false);
    }
  }

  return (
    <>
      {(["uretim", "yayin"] as const).map((serit) => {
        const { yuruyen, sirada } = seritOgeleri(kuyruk, serit);
        const c = yuruyen ? liste.find((x) => x.calistirma_id === yuruyen.calistirma_id) : undefined;
        if (!sirada.length) return yuruyen && c ? <SurenIs key={serit} o={yuruyen} c={c} /> : null;
        const bekleme = kuyruk.bekleme?.serit === serit && Date.parse(kuyruk.bekleme.acilis) > Date.now() ? kuyruk.bekleme : undefined;
        // Yürüyen iş yokken sınır, listenin başındaki satırda anlatılır; burada yinelenmez.
        const alt = bekleme && yuruyen
          ? `Claude kullanım sınırı doldu; sıra ${saatte(bekleme.acilis)} kendiliğinden sürer.`
          : kuyruk.bekletiliyor
          ? "Sistem yeniden açıldı; n8n hazır olunca sıradaki iş kendiliğinden başlar."
          : kuyruk.dosyadan
            ? "Üretim servisine ulaşılamıyor; sıra şu an ilerlemiyor."
            : serit === "uretim"
              ? "Videolar aynı anda değil, sırayla üretilir. Önceki bitince sıradaki kendiliğinden başlar."
              : "Paylaşımlar sırayla yapılır; video üretimini beklemez.";
        const son = sirada.at(-1)?.tahmini_baslama;
        return (
          <section key={serit} id={serit === "uretim" ? "uretim-sirasi" : "paylasim-sirasi"} className="kart scroll-mt-24 overflow-hidden" data-testid={`sira-${serit}`}>
            <div className="p-4 pb-2 sm:p-5 sm:pb-2">
              <KartBasligi simge="sira" alt={alt}>
                <span className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
                  {serit === "uretim" ? "Üretim sırası" : "Paylaşım sırası"}
                  <span className="rounded-full bg-vurgu/15 px-2.5 py-0.5 text-sm font-bold tabular-nums text-vurgu" data-testid="sira-sayisi">
                    {sirada.length} sırada
                  </span>
                </span>
              </KartBasligi>
            </div>
            <ol className="relative px-2 pb-3 sm:px-3 sm:pb-4" aria-label={serit === "uretim" ? "Üretim sırası" : "Paylaşım sırası"}>
              <span aria-hidden className="absolute bottom-10 left-[2.4rem] top-8 w-0.5 rounded-full bg-cizgi-koyu sm:left-[2.65rem]" />
              {yuruyen ? <Yuruyen o={yuruyen} c={c} /> : bekleme && <SinirBeklemesi acilis={bekleme.acilis} />}
              {sirada.map((o) => (
                <Siradaki key={o.calistirma_id} o={o} cikar={kuyruk.dosyadan ? undefined : cikar} mesgul={mesgul} />
              ))}
            </ol>
            {(son || hata) && (
              <div className="flex flex-wrap items-center gap-x-4 gap-y-1 border-t border-cizgi px-4 py-3 sm:px-5">
                {son && (
                  <Bilgi simge="takvim">
                    Sıradaki son işin tahmini başlaması {siraSaati(son)}. Tahmin, son videoların süresinden hesaplanır.
                  </Bilgi>
                )}
                {hata && <span className="text-sm font-semibold text-rose-700 dark:text-rose-300">{hata}</span>}
              </div>
            )}
          </section>
        );
      })}
    </>
  );
}

/** Özet ekranı için kısa liste: sıradaki ilk üç iş ve "Sırayı gör". */
export function SiradakiIsler({ kuyruk, className = "", sinir = 3 }: { kuyruk: KuyrukDurumu | null | undefined; className?: string; sinir?: number }) {
  const { sirada } = seritOgeleri(kuyruk);
  if (!sirada.length) return null;
  const bekleme = kuyruk?.bekleme?.serit === "uretim" && Date.parse(kuyruk.bekleme.acilis) > Date.now() ? kuyruk.bekleme : undefined;
  return (
    <div className={`rounded-2xl bg-yuzey-alt p-3 ${className}`} data-testid="siradakiler">
      <div className="flex items-center gap-2 text-sm font-semibold">
        <Simge ad="sira" className="h-4 w-4 text-vurgu" />
        Sırada {sirada.length} iş
        <Link href="/calistirmalar#uretim-sirasi" className="dokun ml-auto inline-flex items-center gap-1 text-vurgu hover:underline">
          Sırayı gör
          <Simge ad="sag" className="h-3.5 w-3.5" />
        </Link>
      </div>
      {bekleme && (
        <p className="mt-1.5 flex items-center gap-1.5 text-sm font-semibold text-amber-900 dark:text-amber-200" data-testid="siradakiler-sinir">
          <Simge ad="saat" className="h-4 w-4 shrink-0" />
          Claude kullanım sınırı doldu; sıra {saatte(bekleme.acilis)} sürer.
        </p>
      )}
      <ol className="mt-2 space-y-1.5">
        {sirada.slice(0, sinir).map((o) => (
          <li key={o.calistirma_id} className="flex items-center gap-2.5 text-sm">
            <span className="grid h-6 w-6 shrink-0 place-items-center rounded-full bg-sirada text-xs font-bold tabular-nums text-sirada-metin">{o.sira}</span>
            <span className="min-w-0 flex-1 truncate">{siraAdi(o).ad}</span>
            {o.tahmini_baslama && <span className="shrink-0 tabular-nums text-metin-soluk">≈ {siraSaati(o.tahmini_baslama)}</span>}
          </li>
        ))}
        {sirada.length > sinir && <li className="pl-8 text-sm text-metin-soluk">ve {sirada.length - sinir} iş daha</li>}
      </ol>
    </div>
  );
}

/** Canlı Akış başlığının yanındaki küçük etiket: "Sırada 2 video". */
export function SiraEtiketi({ kuyruk }: { kuyruk: KuyrukDurumu | null | undefined }) {
  const n = siradakiSayisi(kuyruk);
  if (!n) return null;
  return (
    <Link
      href="/calistirmalar#uretim-sirasi"
      className="inline-flex min-h-8 items-center gap-1.5 rounded-full bg-sirada px-3 text-sm font-semibold text-sirada-metin transition hover:bg-one-cikan hover:text-one-cikan-metin"
      data-testid="sira-etiketi"
    >
      <Simge ad="sira" className="h-4 w-4" />
      Sırada {n} iş
    </Link>
  );
}
