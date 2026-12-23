"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useState } from "react";
import { ADIM_ADI, api, dugme, DURUMLAR, ikincilDugme, Uyari } from "@/bilesenler/ortak";
import { Simge } from "@/bilesenler/simgeler";
import { VideoPenceresi } from "@/bilesenler/VideoPenceresi";
import { gunSaat } from "@/bilesenler/YayinTakvimi";
import type { AnalizVerisi } from "@/lib/analiz";
import { useYanaKaydirma } from "@/lib/kaydirma";
import { gununPlani, kapakSirasi, type PlanSatiri } from "@/lib/ozet";
import type { UretimTakvimiYaniti } from "@/lib/uretim-takvimi";
import type { SistemOzeti } from "@/lib/sistem";
import type { Adim, CalistirmaDurumu, OnayKaydi, VideoDurumu } from "@/lib/tipler";
import type { UrunOzeti } from "@/lib/urun";

type VideoGorunum = OnayKaydi & { video_var: boolean; calistirma_id: string };

const KAPAK_SAYISI = 12;
const panelKart = "flex flex-col rounded-2xl bg-yuzey p-5 text-metin sm:p-6";

const DURUM_RENGI: Record<VideoDurumu, string> = {
  bekliyor: "bg-canli text-canli-metin",
  onaylandi: "bg-tamam text-tamam-metin",
  yayinlandi: "bg-tamam text-tamam-metin",
  reddedildi: "bg-sirada text-sirada-metin",
  yayin_hatasi: "bg-ana text-ana-metin",
};
const ADIM_NOKTASI: Record<Adim["durum"], [string, string]> = {
  tamamlandi: ["bg-tamam", "Hazır"],
  calisiyor: ["bg-canli nabiz", "Sürüyor"],
  bekliyor: ["bg-sirada", "Sırada"],
  hata: ["bg-rose-500", "Hata"],
  atlandi: ["bg-sirada", "Atlandı"],
};
const PLAN_DURUMU: Record<PlanSatiri["durum"], [string, string]> = {
  bitti: ["bg-tamam", "Bitti"],
  suruyor: ["bg-canli nabiz", "Üretiliyor"],
  hata: ["bg-rose-500", "Hata"],
  sirada: ["bg-sirada", "Sırada"],
};

/** Videonun kendi karesi; dosya yoksa veya açılamazsa başlıktan yapılmış kapak. */
function Kapak({ v }: { v: VideoGorunum }) {
  const [bozuk, setBozuk] = useState(false);
  if (v.video_var && !bozuk) {
    return (
      <video
        src={`/api/video/${encodeURIComponent(v.video_id)}#t=1`}
        preload="metadata"
        muted
        playsInline
        tabIndex={-1}
        onError={() => setBozuk(true)}
        className="pointer-events-none h-full w-full scale-[1.02] object-cover"
      />
    );
  }
  return (
    <span className="flex h-full w-full flex-col justify-between bg-one-cikan p-[13%] text-left text-one-cikan-metin [container-type:inline-size]">
      <Simge ad="video" className="h-7 w-7" />
      <span className="line-clamp-6 break-words font-baslik text-[clamp(0.75rem,15cqw,1.6rem)] font-bold leading-tight">{v.baslik}</span>
    </span>
  );
}

function Uretim({ c, urun, baslat, mesgul }: { c: CalistirmaDurumu | null; urun: UrunOzeti | null; baslat: () => void; mesgul: boolean }) {
  if (!c) {
    return (
      <section className={`${panelKart} justify-between gap-6`} data-testid="uretim">
        <div>
          <h2 className="font-baslik text-xl font-bold">Şu an üretim yok</h2>
          <p className="mt-2 text-metin-ikincil">Başlattığında konu, metin, sahneler ve kurgu sırayla hazırlanır. Video, onayın olmadan paylaşılmaz.</p>
        </div>
        <div className="flex flex-col gap-2">
          <button type="button" onClick={baslat} disabled={mesgul} className={`${dugme} min-h-12`}>
            {mesgul ? "Başlatılıyor…" : "Yeni video üret"}
          </button>
          <Link href="/canli" className={`${ikincilDugme} min-h-12`}>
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
    <section className={`${panelKart} gap-4`} data-testid="uretim">
      <span className="flex items-center gap-2.5 font-semibold text-canli-yazi">
        <span className="nabiz h-2.5 w-2.5 rounded-full bg-canli" />
        Şu an üretiliyor
      </span>
      <div className="flex items-center gap-4 md:flex-col md:items-stretch">
        <div className="relative h-24 w-24 shrink-0 md:mx-auto md:h-44 md:w-44">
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
      <ul className="space-y-2.5 border-t border-cizgi pt-4 text-sm max-md:hidden">
        {c.adimlar.map((a) => (
          <li key={a.ad} className="flex items-center gap-3">
            <span className={`h-3 w-3 rounded-full ${ADIM_NOKTASI[a.durum][0]}`} />
            {ADIM_ADI[a.ad] ?? a.ad}
            <span className="ml-auto text-metin-ikincil">{ADIM_NOKTASI[a.durum][1]}</span>
          </li>
        ))}
      </ul>
      <Link href="/canli" className={`${ikincilDugme} mt-auto min-h-12`}>
        Canlı izle
      </Link>
    </section>
  );
}

function VideoEylemleri({ v, izle }: { v: VideoGorunum; izle: () => void }) {
  const izleDugmesi = (sinif: string) =>
    v.video_var && (
      <button type="button" onClick={izle} className={`${sinif} min-h-12 px-6`}>
        İzle
      </button>
    );
  if (v.durum === "bekliyor") {
    return (
      <>
        <Link href="/onay" className={`${dugme} min-h-12 px-6`}>
          İncele ve onayla
        </Link>
        {izleDugmesi(ikincilDugme)}
      </>
    );
  }
  if (v.durum === "onaylandi" || v.durum === "yayin_hatasi") {
    return (
      <>
        <Link href={`/gecmis?video=${encodeURIComponent(v.video_id)}`} className={`${dugme} min-h-12 px-6`}>
          {v.durum === "onaylandi" ? "Paylaş" : "Yeniden dene"}
        </Link>
        {izleDugmesi(ikincilDugme)}
      </>
    );
  }
  return (
    <>
      {v.yayin?.permalink && (
        <a href={v.yayin.permalink} target="_blank" rel="noreferrer" className={`${dugme} min-h-12 px-6`}>
          Instagram&apos;da aç
        </a>
      )}
      {izleDugmesi(v.yayin?.permalink ? ikincilDugme : dugme)}
      {!v.video_var && !v.yayin?.permalink && (
        <Link href={`/gecmis?video=${encodeURIComponent(v.video_id)}`} className={`${ikincilDugme} min-h-12 px-6`}>
          Ayrıntıya git
        </Link>
      )}
    </>
  );
}

const KAPAK_ENI = ["w-[min(16rem,46%)]", "w-[min(10.5rem,30%)]", "w-[min(7rem,20%)]"];
const KAPAK_SOLUKLUGU = ["", "opacity-75", "opacity-45"];

function Kapaklar({ videolar, izle }: { videolar: VideoGorunum[]; izle: (v: VideoGorunum) => void }) {
  const [seciliId, setSeciliId] = useState<string | null>(null);
  const bulunan = videolar.findIndex((v) => v.video_id === seciliId);
  const s = bulunan >= 0 ? bulunan : 0;
  const v = videolar[s];
  const git = (i: number) => setSeciliId(videolar[(i + videolar.length) % videolar.length].video_id);
  const kaydirma = useYanaKaydirma((yon) => git(s + yon));
  const ok = "grid h-11 w-11 place-items-center rounded-xl bg-sirada text-sirada-metin transition hover:bg-one-cikan hover:text-one-cikan-metin focus-visible:outline-3 focus-visible:outline-one-cikan";

  return (
    <section aria-label="Videolar" className="flex min-w-0 flex-col items-center gap-5 md:col-span-2 md:row-start-1 xl:col-span-1 xl:col-start-2" data-testid="kapaklar">
      <div {...kaydirma} className="relative flex h-[24rem] w-full touch-pan-y items-center justify-center overflow-hidden sm:h-[30rem]">
        <svg aria-hidden viewBox="0 0 760 520" preserveAspectRatio="xMidYMid slice" className="absolute inset-0 h-full w-full">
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
                uzaklik === 0 ? "border-4 border-ana" : ""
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
          <span className={`min-w-36 rounded-lg px-3 py-1 text-sm font-bold ${DURUM_RENGI[v.durum]}`}>{v.durum === "bekliyor" ? "Onayını bekliyor" : DURUMLAR[v.durum][0]}</span>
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

export default function OzetSayfasi() {
  const router = useRouter();
  const [ozet, setOzet] = useState<SistemOzeti | null>(null);
  const [videolar, setVideolar] = useState<VideoGorunum[] | null>(null);
  const [calistirmalar, setCalistirmalar] = useState<CalistirmaDurumu[]>([]);
  const [uretimPlani, setUretimPlani] = useState<UretimTakvimiYaniti | null>(null);
  const [analiz, setAnaliz] = useState<AnalizVerisi | null>(null);
  const [urun, setUrun] = useState<UrunOzeti | null>(null);
  const [onizleme, setOnizleme] = useState<VideoGorunum | null>(null);
  const [mesgul, setMesgul] = useState(false);
  const [hata, setHata] = useState<string | null>(null);

  const onizlemeKapat = useCallback(() => setOnizleme(null), []);

  const yukle = useCallback(async () => {
    // Yardımcı bilgiler (üretim planı, analiz) gelmezse ekranın geri kalanı etkilenmez.
    api<UretimTakvimiYaniti>("/api/uretim-takvimi").then(setUretimPlani).catch(() => {});
    api<AnalizVerisi>("/api/analiz").then(setAnaliz).catch(() => {});
    api<SistemOzeti>("/api/sistem").then(setOzet).catch(() => {});
    try {
      const [v, c] = await Promise.all([
        api<{ videolar: VideoGorunum[] }>("/api/onay-listesi"),
        api<{ liste: CalistirmaDurumu[] }>("/api/calistirmalar"),
      ]);
      // Önce onay bekleyenler, sonra en yeniler.
      const sirali = [...v.videolar].sort(
        (a, b) => Number(b.durum === "bekliyor") - Number(a.durum === "bekliyor") || b.olusturma_zamani.localeCompare(a.olusturma_zamani),
      );
      setVideolar(sirali.slice(0, KAPAK_SAYISI));
      setCalistirmalar(c.liste);
      const calisan = c.liste.find((x) => x.durum === "calisiyor" && x.tur === "icerik");
      setUrun(calisan ? await api<UrunOzeti>(`/api/calistirmalar/${calisan.calistirma_id}/urun`).catch(() => null) : null);
      setHata(null);
    } catch (e: any) {
      setHata(e.message);
    }
  }, []);

  useEffect(() => {
    yukle();
    const t = setInterval(yukle, 10_000);
    return () => clearInterval(t);
  }, [yukle]);

  async function uret(not?: string) {
    setMesgul(true);
    try {
      await api("/api/calistir", { method: "POST", body: JSON.stringify({ tur: "icerik", ...(not ? { not } : {}) }) });
      router.push("/canli");
    } catch (e: any) {
      setHata(e.message);
      setMesgul(false);
    }
  }

  const aktif = calistirmalar.find((c) => c.durum === "calisiyor" && c.tur === "icerik") ?? null;
  const oneri = analiz?.son_rapor?.konu_onerileri[0];
  const plan = useMemo(() => gununPlani(calistirmalar, uretimPlani?.plan), [calistirmalar, uretimPlani]);
  const sonraki = uretimPlani?.plan?.sonraki;

  return (
    <div className="space-y-5 text-metin">
      {hata && <Uyari tur="hata">{hata}</Uyari>}

      <div className="grid gap-5 md:grid-cols-2 xl:grid-cols-[18rem_minmax(0,1fr)_18rem]">
        <Uretim c={aktif} urun={urun} baslat={() => uret()} mesgul={mesgul} />

        {videolar && videolar.length > 0 ? (
          <Kapaklar videolar={videolar} izle={setOnizleme} />
        ) : (
          <section className="grid min-h-80 place-items-center text-center md:col-span-2 md:row-start-1 xl:col-span-1 xl:col-start-2">
            {videolar && (
              <div>
                <h1 className="font-baslik text-3xl font-bold">Henüz video yok</h1>
                <p className="mt-2 text-metin-ikincil">İlk video hazır olduğunda burada görünür.</p>
              </div>
            )}
          </section>
        )}

        <div className="flex min-w-0 flex-col gap-5">
          {oneri && (
            <section className="flex flex-col gap-3 rounded-2xl bg-one-cikan p-5 text-one-cikan-metin sm:p-6" data-testid="oneri">
              <span className="text-sm font-semibold">Analiz ajanının önerisi</span>
              <h2 className="font-baslik text-xl font-bold leading-snug">{oneri.oneri}</h2>
              <p className="line-clamp-4 text-sm">{oneri.gerekce}</p>
              <button
                type="button"
                onClick={() => uret(oneri.oneri)}
                disabled={mesgul || Boolean(aktif)}
                title={aktif ? "Süren üretim bitince başlatabilirsin" : undefined}
                className="min-h-12 rounded-xl bg-one-cikan-metin px-4 text-sm font-semibold text-one-cikan transition hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50"
              >
                Bu konuyla üret
              </button>
            </section>
          )}

          <section className={`${panelKart} flex-1 gap-1`} data-testid="plan">
            <h2 className="mb-1 font-baslik text-xl font-bold">Bugünün üretimleri</h2>
            {plan.satirlar.map((p) => (
              <div key={`${p.saat}-${p.calistirma_id ?? ""}`} className="flex min-h-14 items-center gap-3 border-b border-cizgi last-of-type:border-0">
                <span className={`h-3 w-3 rounded-full ${PLAN_DURUMU[p.durum][0]}`} />
                <b className="font-baslik text-xl tabular-nums">{p.saat}</b>
                <span className="ml-auto text-sm text-metin-ikincil">
                  {p.calistirma_id ? (
                    <Link href={`/calistirmalar/${p.calistirma_id}`} className="hover:underline">
                      {PLAN_DURUMU[p.durum][1]}
                    </Link>
                  ) : (
                    PLAN_DURUMU[p.durum][1]
                  )}
                </span>
              </div>
            ))}
            {plan.satirlar.length === 0 && <p className="text-metin-ikincil">Bugün üretim yapılmadı.</p>}
            <p className="mt-auto pt-3 text-sm text-metin-soluk">
              {!uretimPlani
                ? ""
                : {
                    acik: `Otomatik üretim açık.${sonraki ? ` Sıradaki video: ${gunSaat(sonraki)}.` : ""}`,
                    kapali: "Otomatik üretim kapalı.",
                    durdu: "Otomatik üretim açık, ama n8n \"Zamanlama\" akışı çalışmıyor.",
                    bilinmiyor: `Otomatik saatler okunamadı: ${uretimPlani.plan_hatasi ?? "çalıştırıcıya ulaşılamıyor"}.`,
                  }[plan.zamanlama]}{" "}
              <Link href="/ayarlar#uretim-baslik" className="font-semibold text-metin-ikincil hover:underline">
                Saatleri değiştir
              </Link>
            </p>
          </section>
        </div>
      </div>

      {/* Teknik detaylar — yalnızca isteyen açar */}
      {ozet && (
        <details className="rounded-2xl bg-yuzey px-5 py-3.5 text-sm">
          <summary className="flex cursor-pointer list-none items-center gap-2.5 font-semibold">
            <span className={`h-2.5 w-2.5 rounded-full ${ozet.sayilar.saglikli_servis === ozet.sayilar.toplam_servis ? "bg-tamam" : "bg-rose-500"}`} />
            {ozet.sayilar.toplam_servis} servisin {ozet.sayilar.saglikli_servis} tanesi çalışıyor
            <Simge ad="asagi" className="ml-auto h-4 w-4 text-metin-soluk" />
          </summary>
          <div className="mt-4 grid gap-2 sm:grid-cols-3">
            {ozet.servisler.map((s) => (
              <div key={s.anahtar} className="flex items-center justify-between rounded-xl bg-yuzey-alt px-3 py-2">
                <span className="flex items-center gap-2 font-medium">
                  <span className={`h-2 w-2 rounded-full ${s.durum === "ok" ? "bg-tamam" : "bg-rose-500"}`} />
                  {s.ad}
                </span>
                <span className="text-xs text-metin-soluk">{s.durum === "ok" ? `${s.gecikme_ms} ms` : s.hata}</span>
              </div>
            ))}
          </div>
        </details>
      )}

      {onizleme && <VideoPenceresi v={onizleme} kapat={onizlemeKapat} />}
    </div>
  );
}
