"use client";

import Link from "next/link";
import { dugme, DURUMLAR, ikincilDugme, KartBasligi } from "@/bilesenler/ortak";
import { KaydirmaliAlan } from "@/bilesenler/KaydirmaliAlan";
import { Simge, type SimgeAdi } from "@/bilesenler/simgeler";
import type { VideoGorunum } from "@/bilesenler/Kapak";
import { gunSaat } from "@/bilesenler/YayinTakvimi";
import type { PlanSatiri, ZamanlamaDurumu } from "@/lib/ozet";
import type { Adim, CalistirmaDurumu, KuyrukDurumu, VideoDurumu } from "@/lib/tipler";
import type { UretimTakvimiYaniti } from "@/lib/uretim-takvimi";
import type { UrunOzeti } from "@/lib/urun";

/** Özet ekranının verisi; iki tasarım da aynı veriyi farklı düzende gösterir. */
export interface OzetVerisi {
  videolar: VideoGorunum[] | null;
  aktif: CalistirmaDurumu | null;
  /** Yürüyen ve sıradaki işler (sözleşme → "Çalıştırma kuyruğu"). */
  kuyruk: KuyrukDurumu | null;
  urun: UrunOzeti | null;
  oneri?: { oneri: string; gerekce: string };
  plan: { satirlar: PlanSatiri[]; zamanlama: ZamanlamaDurumu };
  uretimPlani: UretimTakvimiYaniti | null;
  mesgul: boolean;
  uret: (not?: string) => void;
  izle: (v: VideoGorunum) => void;
}

const VIDEO_DURUMU: Record<VideoDurumu, [renk: string, simge: SimgeAdi]> = {
  bekliyor: ["bg-canli text-canli-metin", "saat"],
  onaylandi: ["bg-tamam text-tamam-metin", "tamam"],
  yayinlandi: ["bg-tamam text-tamam-metin", "yayin"],
  reddedildi: ["bg-sirada text-sirada-metin", "carpi"],
  yayin_hatasi: ["bg-rose-500 text-white", "uyari"],
};

export function VideoDurumEtiketi({ durum }: { durum: VideoDurumu }) {
  const [renk, simge] = VIDEO_DURUMU[durum];
  return (
    <span
      className={`inline-flex items-center justify-center gap-2 rounded-full px-3.5 py-1.5 text-sm font-bold ${renk}`}
    >
      <Simge ad={simge} className="h-4 w-4" />
      {durum === "bekliyor" ? "Onayını bekliyor" : DURUMLAR[durum][0]}
    </span>
  );
}

export function VideoDurumSimgesi({ durum }: { durum: VideoDurumu }) {
  const [renk, simge] = VIDEO_DURUMU[durum];
  return (
    <span className={`grid h-7 w-7 place-items-center rounded-full ${renk}`}>
      <Simge ad={simge} className="h-4 w-4" />
    </span>
  );
}

/** Üretim adımının rengi ve yazısı. */
export const ADIM_HALI: Record<Adim["durum"], [renk: string, ad: string]> = {
  tamamlandi: ["bg-tamam text-tamam-metin", "Hazır"],
  calisiyor: ["bg-canli text-canli-metin", "Sürüyor"],
  bekliyor: ["bg-sirada text-metin-ikincil", "Sırada"],
  hata: ["bg-rose-500 text-white", "Hata"],
  atlandi: ["bg-sirada text-metin-ikincil", "Atlandı"],
};
const PLAN_DURUMU: Record<
  PlanSatiri["durum"],
  [renk: string, simge: SimgeAdi, ad: string]
> = {
  bitti: ["bg-tamam text-tamam-metin", "tamam", "Bitti"],
  suruyor: ["bg-canli text-canli-metin nabiz", "calistir", "Üretiliyor"],
  hata: ["bg-rose-500 text-white", "uyari", "Hata"],
  sirada: ["bg-sirada text-sirada-metin", "saat", "Sırada"],
  durduruldu: ["bg-sirada text-metin-ikincil", "dur", "Durduruldu"],
};

export function VideoEylemleri({
  v,
  izle,
}: {
  v: VideoGorunum;
  izle: () => void;
}) {
  const izleDugmesi = (sinif: string) =>
    v.video_var && (
      <button type="button" onClick={izle} className={`${sinif} min-h-12 px-6`}>
        <Simge ad="calistir" className="h-4 w-4" />
        İzle
      </button>
    );
  if (v.durum === "bekliyor") {
    return (
      <>
        <Link href="/onay" className={`${dugme} min-h-12 px-6`}>
          <Simge ad="onay" className="h-5 w-5" />
          İncele ve onayla
        </Link>
        {izleDugmesi(ikincilDugme)}
      </>
    );
  }
  if (v.durum === "onaylandi" || v.durum === "yayin_hatasi") {
    return (
      <>
        <Link
          href={`/gecmis?video=${encodeURIComponent(v.video_id)}`}
          className={`${dugme} min-h-12 px-6`}
        >
          <Simge
            ad={v.durum === "onaylandi" ? "yayin" : "yenile"}
            className="h-4 w-4"
          />
          {v.durum === "onaylandi" ? "Paylaş" : "Yeniden dene"}
        </Link>
        {izleDugmesi(ikincilDugme)}
      </>
    );
  }
  return (
    <>
      {v.yayin?.permalink && (
        <a
          href={v.yayin.permalink}
          target="_blank"
          rel="noreferrer"
          className={`${dugme} min-h-12 px-6`}
        >
          <Simge ad="disari" className="h-4 w-4" />
          Instagram&apos;da aç
        </a>
      )}
      {izleDugmesi(v.yayin?.permalink ? ikincilDugme : dugme)}
      {!v.video_var && !v.yayin?.permalink && (
        <Link
          href={`/gecmis?video=${encodeURIComponent(v.video_id)}`}
          className={`${ikincilDugme} min-h-12 px-6`}
        >
          Ayrıntıya git
        </Link>
      )}
    </>
  );
}

/** Analiz ajanının sıradaki konu önerisi. */
export function Oneri({
  oneri,
  uret,
  mesgul,
  aktif,
  className = "",
}: Pick<OzetVerisi, "oneri" | "uret" | "mesgul" | "aktif"> & {
  className?: string;
}) {
  if (!oneri) return null;
  return (
    <section
      className={`renkli-kart flex flex-col gap-3 p-5 sm:p-6 ${className}`}
      data-testid="oneri"
    >
      <span className="flex items-center gap-2 text-sm font-semibold">
        <Simge ad="ampul" className="h-5 w-5" />
        Sıradaki konu önerisi
      </span>
      <h2 className="text-xl font-bold leading-snug text-balance">
        {oneri.oneri}
      </h2>
      <p className="line-clamp-4 text-sm">{oneri.gerekce}</p>
      <button
        type="button"
        onClick={() => uret(oneri.oneri)}
        disabled={mesgul}
        className="mt-auto inline-flex min-h-12 items-center justify-center gap-2 self-stretch rounded-xl bg-one-cikan-metin px-5 text-sm font-semibold text-one-cikan transition hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-60 sm:self-start"
      >
        <Simge ad={aktif ? "sira" : "calistir"} className="h-4 w-4" />
        {aktif ? "Bu konuyu sıraya ekle" : "Bu konuyla üret"}
      </button>
    </section>
  );
}

/** Bugün başlayan ve sırası gelecek üretimler. */
export function GununPlani({
  plan,
  uretimPlani,
  className = "",
}: Pick<OzetVerisi, "plan" | "uretimPlani"> & { className?: string }) {
  const sonraki = uretimPlani?.plan?.sonraki;
  return (
    <section
      className={`kart flex flex-col gap-2 p-5 sm:p-6 ${className}`}
      data-testid="plan"
    >
      <KartBasligi simge="takvim">Bugünün üretimleri</KartBasligi>
      <KaydirmaliAlan etiket="Bugünün üretimleri" boy="max-h-[min(19rem,45svh)]">
        <ul>
          {plan.satirlar.map((p) => {
            const [renk, simge, ad] = PLAN_DURUMU[p.durum];
            const satir = (
              <>
                <span
                  className={`grid h-8 w-8 shrink-0 place-items-center rounded-full ${renk}`}
                >
                  <Simge ad={simge} className="h-4 w-4" />
                </span>
                <b className="font-baslik text-xl tabular-nums">{p.saat}</b>
                <span className="ml-auto text-sm text-metin-ikincil">{ad}</span>
              </>
            );
            return (
              <li
                key={`${p.saat}-${p.calistirma_id ?? ""}`}
                className="border-b border-cizgi last:border-0"
              >
                {p.calistirma_id ? (
                  <Link
                    href={`/calistirmalar/${p.calistirma_id}`}
                    className="flex min-h-14 items-center gap-3 hover:text-vurgu"
                  >
                    {satir}
                    <Simge ad="sag" className="h-4 w-4 text-metin-soluk" />
                  </Link>
                ) : (
                  <span className="flex min-h-14 items-center gap-3">
                    {satir}
                  </span>
                )}
              </li>
            );
          })}
        </ul>
      </KaydirmaliAlan>
      {plan.satirlar.length === 0 && (
        <p className="py-2 text-metin-ikincil">Bugün üretim yapılmadı.</p>
      )}
      {uretimPlani && (
        <div className="mt-auto flex flex-col items-start gap-1 pt-2 text-sm">
          <p className="flex items-start gap-2 text-metin-soluk">
            <Simge ad="saat" className="mt-0.5 h-4 w-4 shrink-0" />
            <span className="min-w-0">
              {
                {
                  acik: `Otomatik üretim açık.${sonraki ? ` Sıradaki video: ${gunSaat(sonraki)}.` : ""}`,
                  saatsiz: "Üretim saati seçilmedi; otomatik video üretilmez.",
                  kapali: "Otomatik üretim kapalı.",
                  durdu:
                    'Otomatik üretim açık, ama n8n "Zamanlama" akışı çalışmıyor.',
                  bilinmiyor: "Otomatik saatler şu an okunamıyor.",
                }[plan.zamanlama]
              }
            </span>
          </p>
          <Link
            href="/ayarlar#uretim-baslik"
            className="dokun inline-flex items-center gap-1.5 font-semibold text-vurgu hover:underline"
          >
            <Simge ad="takvim" className="h-4 w-4" />
            Saatleri değiştir
          </Link>
        </div>
      )}
    </section>
  );
}
