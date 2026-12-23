"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { SiradakiIsler } from "@/bilesenler/CalismaSirasi";
import { ClaudeKullanimi } from "@/bilesenler/ClaudeKullanimi";
import { Kapak, type VideoGorunum } from "@/bilesenler/Kapak";
import { ADIM_ADI, dugme, ikincilDugme, KartBasligi } from "@/bilesenler/ortak";
import { Simge } from "@/bilesenler/simgeler";
import { adimSimgesi } from "@/lib/canli";
import { useYanaKaydirma } from "@/lib/kaydirma";
import { ADIM_HALI, GununPlani, Oneri, VideoDurumEtiketi, VideoDurumSimgesi, VideoEylemleri, type OzetVerisi } from "./ortak";

/** Seçili video bütün genişliği kaplar; altındaki film şeridinden başka video seçilir. */
function Gosteri({ videolar, izle }: { videolar: VideoGorunum[]; izle: OzetVerisi["izle"] }) {
  const [seciliId, setSeciliId] = useState<string | null>(null);
  const s = Math.max(0, videolar.findIndex((v) => v.video_id === seciliId));
  const v = videolar[s];
  const kaydirma = useYanaKaydirma((yon) => setSeciliId(videolar[(s + yon + videolar.length) % videolar.length].video_id));
  const serit = useRef<HTMLUListElement>(null);

  // Kaydırarak geçilince şerit de seçili videoyu gösterir.
  useEffect(() => {
    const kutu = serit.current;
    const k = kutu?.children[s] as HTMLElement | undefined;
    if (kutu && k) kutu.scrollTo({ left: k.offsetLeft - (kutu.clientWidth - k.offsetWidth) / 2, behavior: "smooth" });
  }, [s]);

  return (
    <section aria-label="Videolar" data-testid="kapaklar">
      <div {...kaydirma} className="kart relative isolate flex min-h-[min(72dvh,40rem)] touch-pan-y items-end overflow-hidden !rounded-[2rem] kisa:min-h-[24rem] lg:min-h-[min(70dvh,38rem)]">
        {/* Arkada videonun kendisi: telefonda kartı doldurur, bilgisayarda sağdan sola erir. */}
        <div key={v.video_id} aria-hidden className="absolute inset-0 -z-10 lg:left-1/4 lg:opacity-55 lg:[mask-image:linear-gradient(to_left,#000_30%,transparent)]">
          <Kapak v={v} yazisiz />
        </div>
        <div aria-hidden className="absolute inset-0 -z-10 bg-linear-to-t from-zemin from-15% via-zemin/75 via-45% to-transparent lg:via-zemin/30" />

        <div className="flex w-full items-end justify-between gap-10 p-5 sm:p-8 lg:items-center lg:p-12">
          <div className="min-w-0 max-w-3xl">
            <VideoDurumEtiketi durum={v.durum} />
            <h1 className="mt-4 text-[clamp(1.75rem,3.9vw,4rem)] font-bold leading-[1.08] tracking-tight text-balance" data-testid="secili-baslik">
              {v.baslik}
            </h1>
            {(v.hata || v.karar?.not) && <p className="mt-4 max-w-xl text-metin-ikincil">{v.hata?.mesaj ?? v.karar?.not}</p>}
            <div className="mt-6 flex flex-wrap gap-2.5 max-sm:[&>*]:flex-1">
              <VideoEylemleri v={v} izle={() => izle(v)} />
            </div>
          </div>
          <button
            type="button"
            onClick={() => v.video_var && izle(v)}
            disabled={!v.video_var}
            aria-label={`${v.baslik}, izle`}
            className="hale group relative hidden aspect-[9/16] h-[min(56dvh,31rem)] shrink-0 overflow-hidden rounded-3xl border-2 border-white/40 focus-visible:outline-3 focus-visible:outline-offset-4 focus-visible:outline-one-cikan lg:block"
          >
            <Kapak key={v.video_id} v={v} />
            {v.video_var && (
              <span className="parlak absolute left-1/2 top-1/2 grid h-16 w-16 -translate-x-1/2 -translate-y-1/2 place-items-center rounded-full transition group-hover:scale-110 motion-reduce:transition-none">
                <Simge ad="calistir" className="h-7 w-7" />
              </span>
            )}
          </button>
        </div>
      </div>

      {videolar.length > 1 && (
        <ul ref={serit} aria-label="Film şeridi" className="relative -mx-4 mt-1 flex gap-3 overflow-x-auto px-4 py-5 [scrollbar-width:none]">
          {videolar.map((k, i) => (
            <li key={k.video_id} className="shrink-0">
              <button
                type="button"
                aria-label={k.baslik}
                aria-current={i === s}
                onClick={() => setSeciliId(k.video_id)}
                className={`relative block aspect-[9/14] w-24 overflow-hidden rounded-xl border-2 transition focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-one-cikan sm:w-28 ${
                  i === s ? "hale-kisa border-ana" : "border-cizgi hover:-translate-y-1 hover:border-cizgi-koyu"
                }`}
              >
                <Kapak v={k} />
                <span className="absolute right-1.5 top-1.5">
                  <VideoDurumSimgesi durum={k.durum} />
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

/** Süren üretim: soldan sağa ilerleyen adım hattı. */
function UretimHatti({ aktif: c, urun, uret, mesgul, kuyruk }: OzetVerisi) {
  if (!c) {
    return (
      <section className="kart flex flex-wrap items-center gap-x-6 gap-y-4 p-5 sm:p-6" data-testid="uretim">
        <div className="min-w-0 flex-[1_1_18rem]">
          <KartBasligi simge="klaket" alt="Başlattığında konu, metin, sahneler ve kurgu sırayla hazırlanır.">
            Şu an üretim yok
          </KartBasligi>
        </div>
        <SiradakiIsler kuyruk={kuyruk} className="basis-full" />
        <div className="flex flex-wrap gap-2.5 max-sm:w-full max-sm:[&>*]:flex-1">
          <button type="button" onClick={() => uret()} disabled={mesgul} className={`${dugme} min-h-12`}>
            <Simge ad="calistir" className="h-4 w-4" />
            {mesgul ? "Başlatılıyor…" : "Yeni video üret"}
          </button>
          <Link href="/canli" className={`${ikincilDugme} min-h-12`}>
            <Simge ad="gecmis" className="h-4 w-4" />
            Son üretimi izle
          </Link>
        </div>
      </section>
    );
  }
  const biten = c.adimlar.filter((a) => a.durum === "tamamlandi" || a.durum === "atlandi").length;
  const suren = c.adimlar.find((a) => a.durum === "calisiyor");
  const sahne = urun?.sahneler.filter((s) => s.medya).pop()?.medya;
  const kare = "h-20 w-14 shrink-0 rounded-xl object-cover sm:h-24 sm:w-[4.25rem]";
  return (
    <section className="kart p-5 sm:p-6" data-testid="uretim">
      <div className="flex flex-wrap items-center gap-4">
        {sahne?.tur === "gorsel" ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={sahne.url} alt="" className={kare} />
        ) : sahne ? (
          <video src={sahne.url} autoPlay muted loop playsInline className={kare} />
        ) : null}
        <div className="min-w-0 flex-1">
          <span className="flex items-center gap-2 text-sm font-semibold text-canli-yazi">
            <span className="nabiz h-2.5 w-2.5 rounded-full bg-canli" />
            Şu an üretiliyor
          </span>
          <h2 className="mt-1 text-xl font-bold leading-tight text-balance sm:text-2xl">{urun?.baslik ?? "Yeni video hazırlanıyor"}</h2>
          <p className="mt-1 text-sm text-metin-ikincil">
            {biten}/{c.adimlar.length} adım bitti{suren && ` · ${ADIM_ADI[suren.ad] ?? suren.ad} sürüyor`}
          </p>
        </div>
        <div className="flex flex-wrap gap-2.5 max-sm:w-full max-sm:[&>*]:flex-1">
          <Link href="/canli" className={`${ikincilDugme} min-h-12`}>
            <Simge ad="kivilcim" className="h-4 w-4" />
            Canlı izle
          </Link>
          <button type="button" onClick={() => uret()} disabled={mesgul} className={`${ikincilDugme} min-h-12`} data-testid="siraya-ekle">
            <Simge ad="sira" className="h-4 w-4" />
            {mesgul ? "Ekleniyor…" : "Sıraya ekle"}
          </button>
        </div>
      </div>
      <ol className="mt-5 flex" aria-label={`${c.adimlar.length} adımın ${biten} tanesi bitti`}>
        {c.adimlar.map((a, i) => {
          const gecti = a.durum === "tamamlandi" || a.durum === "atlandi";
          return (
            <li key={a.ad} className="relative flex min-w-0 flex-1 flex-col items-center gap-2">
              {i > 0 && <span aria-hidden className={`absolute right-1/2 top-4 h-1 w-full -translate-y-1/2 sm:top-5 ${a.durum === "bekliyor" ? "bg-sirada" : "bg-tamam"}`} />}
              <span
                className={`relative grid h-8 w-8 place-items-center rounded-full sm:h-10 sm:w-10 ${ADIM_HALI[a.durum][0]} ${a.durum === "calisiyor" ? "hale [--hale:var(--canli)]" : ""}`}
              >
                <Simge ad={gecti ? "tamam" : adimSimgesi(a.ad)} className="h-4 w-4 sm:h-5 sm:w-5" />
              </span>
              <span className={`w-full truncate px-0.5 text-center text-xs font-semibold max-md:sr-only ${a.durum === "bekliyor" ? "text-metin-soluk" : "text-metin"}`}>{ADIM_ADI[a.ad] ?? a.ad}</span>
            </li>
          );
        })}
      </ol>
      <SiradakiIsler kuyruk={kuyruk} className="mt-5" />
    </section>
  );
}

/** Sahne'nin Özet ekranı: üstte sinema gibi büyük video, altında üretim hattı, öneri ve günün planı. */
export function SahneOzet(o: OzetVerisi) {
  return (
    <div className="space-y-5">
      {o.videolar && o.videolar.length > 0 ? (
        <Gosteri videolar={o.videolar} izle={o.izle} />
      ) : (
        <section className="kart grid min-h-[50dvh] place-items-center !rounded-[2rem] p-6 text-center">
          {o.videolar && (
            <div>
              <span className="parlak mx-auto grid h-20 w-20 place-items-center rounded-3xl">
                <Simge ad="klaket" className="h-10 w-10" />
              </span>
              <h1 className="mt-6 text-3xl font-bold sm:text-5xl">Henüz video yok</h1>
              <p className="mt-3 text-metin-ikincil">İlk video hazır olduğunda burada görünür.</p>
            </div>
          )}
        </section>
      )}
      <UretimHatti {...o} />
      <div className="grid gap-5 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
        <Oneri {...o} />
        <GununPlani {...o} className={o.oneri ? "" : "lg:col-span-2"} />
        <ClaudeKullanimi className="lg:col-span-2" />
      </div>
    </div>
  );
}
