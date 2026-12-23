"use client";

import Link from "next/link";
import { useState } from "react";
import { SiradakiIsler } from "@/bilesenler/CalismaSirasi";
import { ClaudeKullanimi } from "@/bilesenler/ClaudeKullanimi";
import { Kapak, type VideoGorunum } from "@/bilesenler/Kapak";
import { ADIM_ADI, dugme, ikincilDugme, KartBasligi } from "@/bilesenler/ortak";
import { Simge } from "@/bilesenler/simgeler";
import { adimSimgesi } from "@/lib/canli";
import { useYanaKaydirma } from "@/lib/kaydirma";
import { kapakSirasi } from "@/lib/ozet";
import { ADIM_HALI, GununPlani, Oneri, VideoDurumEtiketi, VideoEylemleri, type OzetVerisi } from "./ortak";

function Uretim({ aktif: c, urun, uret, mesgul, kuyruk }: OzetVerisi) {
  if (!c) {
    return (
      <section className={`kart flex flex-col justify-between gap-6 p-5 sm:p-6`} data-testid="uretim">
        <div>
          <KartBasligi simge="klaket">Şu an üretim yok</KartBasligi>
          <p className="mt-3 text-metin-ikincil">Başlattığında konu, metin, sahneler ve kurgu sırayla hazırlanır.</p>
          <SiradakiIsler kuyruk={kuyruk} className="mt-4" />
        </div>
        <div className="flex flex-col gap-2">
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
  const cevre = 2 * Math.PI * 94;
  const sahne = urun?.sahneler.filter((s) => s.medya).pop()?.medya;
  return (
    <section className={`kart flex flex-col gap-4 p-5 sm:p-6`} data-testid="uretim">
      <span className="flex items-center gap-2.5 font-semibold text-canli-yazi">
        <span className="nabiz h-2.5 w-2.5 rounded-full bg-canli" />
        Şu an üretiliyor
      </span>
      <div className="flex items-center gap-4 md:flex-col md:items-stretch">
        <div className="hale relative h-24 w-24 shrink-0 rounded-full [--hale:var(--canli)] md:mx-auto md:h-44 md:w-44">
          <svg role="img" aria-label={`${c.adimlar.length} adımın ${biten} tanesi bitti`} viewBox="0 0 210 210" className="h-full w-full">
            <circle cx="105" cy="105" r="94" fill="none" stroke="var(--sirada)" strokeWidth="14" />
            <circle
              cx="105"
              cy="105"
              r="94"
              fill="none"
              stroke="var(--canli)"
              strokeWidth="14"
              strokeLinecap="round"
              strokeDasharray={`${(cevre * biten) / Math.max(1, c.adimlar.length)} ${cevre}`}
              transform="rotate(-90 105 105)"
            />
          </svg>
          <div className="absolute inset-[13%] grid place-items-center overflow-hidden rounded-full bg-[var(--halka-ic)]">
            {sahne?.tur === "gorsel" ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={sahne.url} alt="" className="h-full w-full object-cover" />
            ) : sahne ? (
              <video src={sahne.url} autoPlay muted loop playsInline className="h-full w-full object-cover" />
            ) : (
              <b className="font-baslik text-lg tabular-nums md:text-3xl">
                {biten}/{c.adimlar.length}
              </b>
            )}
          </div>
        </div>
        <div className="min-w-0 md:text-center">
          <h2 className="font-baslik text-xl font-bold leading-tight text-balance">{urun?.baslik ?? "Yeni video hazırlanıyor"}</h2>
          {/* Telefonda adım listesi yerine tek satır; bütün adımlar Canlı ekranındadır. */}
          <p className="mt-1 text-sm text-metin-ikincil md:hidden">
            {biten}/{c.adimlar.length} adım bitti{suren && ` · ${ADIM_ADI[suren.ad] ?? suren.ad} sürüyor`}
          </p>
        </div>
      </div>
      <ul className="space-y-2 border-t border-cizgi pt-4 text-sm max-md:hidden">
        {c.adimlar.map((a) => (
          <li key={a.ad} className="flex items-center gap-3">
            <span className={`grid h-7 w-7 place-items-center rounded-full ${ADIM_HALI[a.durum][0]} ${a.durum === "calisiyor" ? "nabiz" : ""}`}>
              <Simge ad={a.durum === "tamamlandi" ? "tamam" : adimSimgesi(a.ad)} className="h-3.5 w-3.5" />
            </span>
            <span className={a.durum === "calisiyor" ? "font-semibold" : ""}>{ADIM_ADI[a.ad] ?? a.ad}</span>
            <span className="ml-auto text-metin-ikincil">{ADIM_HALI[a.durum][1]}</span>
          </li>
        ))}
      </ul>
      <SiradakiIsler kuyruk={kuyruk} />
      <div className="mt-auto flex flex-col gap-2">
        <Link href="/canli" className={`${ikincilDugme} min-h-12`}>
          <Simge ad="kivilcim" className="h-4 w-4" />
          Canlı izle
        </Link>
        <button type="button" onClick={() => uret()} disabled={mesgul} className={`${ikincilDugme} min-h-12`} data-testid="siraya-ekle">
          <Simge ad="sira" className="h-4 w-4" />
          {mesgul ? "Ekleniyor…" : "Sıraya video ekle"}
        </button>
      </div>
    </section>
  );
}

/*
 * Kapakların eni sütunun yüzdesidir ve toplamı %100'ü geçmez; yoksa kapaklar yandaki kartların üstüne biner,
 * telefonda da sayfayı yana taşırır. Dar sütunda (32rem altı) üç kapak (%50 + 2 × %25), genişte beş kapak
 * (%38 + 2 × %20 + 2 × %11) görünür. "@lg" sütunun kendi enine bakar, ekranın enine değil.
 */
const KAPAK_ENI = [
  "w-[min(16rem,50%)] @lg:w-[min(16rem,38%)]",
  "w-[min(10.5rem,25%)] @lg:w-[min(10.5rem,20%)]",
  "hidden w-[min(7rem,11%)] @lg:block",
];
const KAPAK_SOLUKLUGU = ["", "opacity-75", "opacity-45"];

function Kapaklar({ videolar, izle }: { videolar: VideoGorunum[]; izle: OzetVerisi["izle"] }) {
  const [seciliId, setSeciliId] = useState<string | null>(null);
  const bulunan = videolar.findIndex((v) => v.video_id === seciliId);
  const s = bulunan >= 0 ? bulunan : 0;
  const v = videolar[s];
  const git = (i: number) => setSeciliId(videolar[(i + videolar.length) % videolar.length].video_id);
  const kaydirma = useYanaKaydirma((yon) => git(s + yon));
  const ok = "grid h-11 w-11 place-items-center rounded-xl bg-sirada text-sirada-metin transition hover:bg-one-cikan hover:text-one-cikan-metin focus-visible:outline-3 focus-visible:outline-one-cikan";

  return (
    <section aria-label="Videolar" className="@container flex min-w-0 flex-col items-center gap-5 md:col-span-2 md:row-start-1 xl:col-span-1 xl:col-start-2" data-testid="kapaklar">
      <div {...kaydirma} className="relative flex h-[24rem] w-full touch-pan-y items-center justify-center overflow-x-clip sm:h-[30rem]">
        <svg aria-hidden viewBox="0 0 760 520" preserveAspectRatio="xMidYMid slice" className="absolute inset-0 h-full w-full overflow-hidden">
          <g fill="none" stroke="var(--halka-cizgi)" strokeWidth="1.5" opacity="0.7">
            <circle cx="380" cy="260" r="250" />
            <ellipse cx="380" cy="260" rx="370" ry="190" transform="rotate(-14 380 260)" />
            <ellipse cx="380" cy="260" rx="440" ry="120" transform="rotate(12 380 260)" />
          </g>
        </svg>
        {kapakSirasi(videolar.length, s).map(({ indeks, uzaklik }) => {
          const k = videolar[indeks];
          const u = Math.abs(uzaklik);
          return (
            <button
              key={k.video_id}
              type="button"
              aria-label={k.baslik}
              aria-current={uzaklik === 0}
              onClick={() => (uzaklik === 0 ? k.video_var && izle(k) : git(indeks))}
              className={`group relative -mx-1.5 aspect-[9/16] max-h-full flex-none overflow-hidden rounded-2xl bg-zemin transition-[width] duration-300 motion-reduce:transition-none focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-one-cikan ${KAPAK_ENI[u]} ${
                uzaklik === 0 ? "hale border-4 border-ana" : ""
              }`}
              style={{ zIndex: 5 - u }}
            >
              <span className={`block h-full w-full transition-opacity group-hover:opacity-100 ${KAPAK_SOLUKLUGU[u]}`}>
                <Kapak v={k} />
              </span>
            </button>
          );
        })}
      </div>
      <div className="flex flex-col items-center gap-3 text-center">
        <div className="flex items-center gap-3">
          {videolar.length > 1 && (
            <button type="button" aria-label="Önceki video" onClick={() => git(s - 1)} className={ok}>
              <Simge ad="ok" className="h-5 w-5" />
            </button>
          )}
          <VideoDurumEtiketi durum={v.durum} />
          {videolar.length > 1 && (
            <button type="button" aria-label="Sonraki video" onClick={() => git(s + 1)} className={ok}>
              <Simge ad="sag" className="h-5 w-5" />
            </button>
          )}
        </div>
        <h1 className="max-w-2xl font-baslik text-2xl font-bold leading-tight tracking-tight text-balance sm:text-3xl" data-testid="secili-baslik">
          {v.baslik}
        </h1>
        {(v.hata || v.karar?.not) && <p className="max-w-xl text-sm text-metin-ikincil">{v.hata?.mesaj ?? v.karar?.not}</p>}
        <div className="flex flex-wrap justify-center gap-2.5">
          <VideoEylemleri v={v} izle={() => izle(v)} />
        </div>
      </div>
    </section>
  );
}

/** Gözlemevi'nin Özet ekranı: solda üretim halkası, ortada videolar, sağda öneri ve günün planı. */
export function GozlemeviOzet(o: OzetVerisi) {
  return (
    <div className="grid gap-5 md:grid-cols-2 xl:grid-cols-[18rem_minmax(0,1fr)_18rem]">
      <Uretim {...o} />
      {o.videolar && o.videolar.length > 0 ? (
        <Kapaklar videolar={o.videolar} izle={o.izle} />
      ) : (
        <section className="grid min-h-80 place-items-center text-center md:col-span-2 md:row-start-1 xl:col-span-1 xl:col-start-2">
          {o.videolar && (
            <div>
              <Simge ad="klaket" className="mx-auto h-14 w-14 text-vurgu" />
              <h1 className="mt-4 text-3xl font-bold">Henüz video yok</h1>
              <p className="mt-2 text-metin-ikincil">İlk video hazır olduğunda burada görünür.</p>
            </div>
          )}
        </section>
      )}
      <div className="flex min-w-0 flex-col gap-5">
        <Oneri {...o} />
        <GununPlani {...o} className="flex-1" />
        <ClaudeKullanimi />
      </div>
    </div>
  );
}
