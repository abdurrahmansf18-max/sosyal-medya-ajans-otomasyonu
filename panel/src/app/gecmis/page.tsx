"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import { BaslikDuzenle } from "@/bilesenler/BaslikDuzenle";
import { Kapak, type VideoGorunum } from "@/bilesenler/Kapak";
import { api, Baslik, Bilgi, BosKart, dugme, DURUMLAR, DurumRozeti, girdi, ikincilDugme, SuzgecDugmesi, Uyari, zaman } from "@/bilesenler/ortak";
import { Simge } from "@/bilesenler/simgeler";
import { VideoPenceresi } from "@/bilesenler/VideoPenceresi";
import { sayfala } from "@/lib/liste";
import { kararVerenAdi, YAYINLANABILIR, type VideoDurumu } from "@/lib/tipler";

const SAYFA_BOYUTU = 12;
const SUZGECLER: VideoDurumu[] = ["bekliyor", "onaylandi", "yayinlandi", "reddedildi", "yayin_hatasi"];
const kucuk = "min-h-10 !px-3.5 !py-1.5";

function YayinDugmesi({ v, sonuc }: { v: VideoGorunum; sonuc: (tur: "basari" | "hata", m: React.ReactNode) => void }) {
  const [gonderiliyor, setGonderiliyor] = useState(false);
  if (!YAYINLANABILIR.includes(v.durum)) return null;
  if (v.paylasilabilir === false) {
    return (
      <span className="inline-flex items-center gap-1.5 text-sm text-metin-ikincil" data-testid={`hesap-yok-${v.video_id}`}>
        <Simge ad="kalkan" className="h-4 w-4 text-vurgu" />
        {v.alan_adi ?? "Bu alan"}: bağlı hesap yok, paylaşılmaz
      </span>
    );
  }
  const ilk = v.durum === "onaylandi";
  async function gonder() {
    setGonderiliyor(true);
    try {
      await api("/api/yayinla", { method: "POST", body: JSON.stringify({ video_id: v.video_id }) });
      sonuc(
        "basari",
        <>
          “{v.baslik}” paylaşılıyor.{" "}
          <Link className="font-semibold underline" href="/canli">
            Canlı izle
          </Link>
        </>,
      );
    } catch (e: any) {
      sonuc("hata", <>Paylaşım başlatılamadı: {e.message}</>);
    } finally {
      setGonderiliyor(false);
    }
  }
  return (
    <button className={`${dugme} ${kucuk}`} onClick={gonder} disabled={gonderiliyor} data-testid={`yayin-${v.video_id}`}>
      <Simge ad={ilk ? "yayin" : "yenile"} className="h-4 w-4" />
      {gonderiliyor ? "Gönderiliyor…" : ilk ? "Paylaş" : "Yeniden dene"}
    </button>
  );
}

export default function Gecmis() {
  const [videolar, setVideolar] = useState<VideoGorunum[] | null>(null);
  const [filtre, setFiltre] = useState<VideoDurumu | "hepsi">("hepsi");
  const [arama, setArama] = useState("");
  const [sayfa, setSayfa] = useState(1);
  const [onizleme, setOnizleme] = useState<VideoGorunum | null>(null);
  const [hata, setHata] = useState<string | null>(null);
  const [sonuc, setSonuc] = useState<{ tur: "basari" | "hata"; m: React.ReactNode } | null>(null);
  const [vurgu, setVurgu] = useState<string | null>(null);

  const onizlemeKapat = useCallback(() => setOnizleme(null), []);

  const yukle = useCallback(async () => {
    try {
      setVideolar((await api<{ videolar: VideoGorunum[] }>("/api/onay-listesi")).videolar);
      setHata(null);
    } catch (e: any) {
      setHata(e.message);
    }
  }, []);

  useEffect(() => {
    setVurgu(new URLSearchParams(window.location.search).get("video"));
    yukle();
    const t = setInterval(yukle, 15_000);
    return () => clearInterval(t);
  }, [yukle]);

  const gorunen = useMemo(() => {
    const q = arama.trim().toLocaleLowerCase("tr");
    return (videolar ?? []).filter(
      (v) =>
        (filtre === "hepsi" || v.durum === filtre) && (!q || [v.baslik, ...v.etiketler].some((m) => m.toLocaleLowerCase("tr").includes(q))),
    );
  }, [videolar, filtre, arama]);

  // ?video=<id> ile gelindiyse o videonun bulunduğu sayfa açılır.
  const vurguSirasi = vurgu ? (videolar ?? []).findIndex((v) => v.video_id === vurgu) : -1;
  useEffect(() => {
    if (vurguSirasi >= 0) setSayfa(Math.floor(vurguSirasi / SAYFA_BOYUTU) + 1);
  }, [vurguSirasi]);

  const { ogeler, sayfa: simdikiSayfa, toplamSayfa } = sayfala(gorunen, sayfa, SAYFA_BOYUTU);
  const sayi = (d: VideoDurumu) => (videolar ?? []).filter((v) => v.durum === d).length;
  const durumlar = SUZGECLER.filter((d) => sayi(d) > 0 || filtre === d);
  const sec = (d: VideoDurumu | "hepsi") => {
    setFiltre(d);
    setSayfa(1);
  };

  return (
    <div className="space-y-5">
      <Baslik simge="video">Videolar</Baslik>
      {hata && <Uyari tur="hata">{hata}</Uyari>}
      {sonuc && <Uyari tur={sonuc.tur}>{sonuc.m}</Uyari>}

      {videolar && videolar.length > 1 && (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="serit flex flex-wrap gap-2" role="group" aria-label="Duruma göre süz">
            <SuzgecDugmesi secili={filtre === "hepsi"} sayi={videolar.length} onClick={() => sec("hepsi")} data-testid="filtre-hepsi">
              Tümü
            </SuzgecDugmesi>
            {durumlar.map((d) => (
              <SuzgecDugmesi key={d} simge={DURUMLAR[d][1]} secili={filtre === d} sayi={sayi(d)} onClick={() => sec(d)} data-testid={`filtre-${d}`}>
                {DURUMLAR[d][0]}
              </SuzgecDugmesi>
            ))}
          </div>
          {videolar.length > SAYFA_BOYUTU && (
            <input
              type="search"
              value={arama}
              onChange={(e) => {
                setArama(e.target.value);
                setSayfa(1);
              }}
              aria-label="Videolarda ara"
              placeholder="Videolarda ara"
              className={`${girdi} w-full sm:w-60`}
            />
          )}
        </div>
      )}

      {videolar && ogeler.length === 0 && (
        <BosKart simge="video" alt={videolar.length === 0 ? "İlk video hazır olduğunda burada görünür." : undefined}>
          {videolar.length === 0 ? "Henüz video yok" : "Aranan video bulunamadı"}
        </BosKart>
      )}

      <div className="grid gap-4 lg:grid-cols-2" data-testid="video-listesi">
        {ogeler.map((v) => (
          <article key={v.video_id} className={`kart flex gap-4 p-4 ${vurgu === v.video_id ? "ring-2 ring-ana" : ""}`} data-testid={`gecmis-${v.video_id}`}>
            <button
              type="button"
              disabled={!v.video_var}
              onClick={() => setOnizleme(v)}
              aria-label={v.video_var ? `${v.baslik}, izle` : `${v.baslik}, video dosyası bulunamadı`}
              className="group relative aspect-[9/16] w-28 shrink-0 self-start overflow-hidden rounded-2xl focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-one-cikan sm:w-32"
            >
              <Kapak v={v} yazisiz />
              <span className="absolute inset-0 grid place-items-center">
                <span className={`grid h-11 w-11 place-items-center rounded-full transition group-enabled:group-hover:scale-110 ${v.video_var ? "parlak" : "bg-zemin text-metin-ikincil"}`}>
                  <Simge ad={v.video_var ? "calistir" : "uyari"} className="h-5 w-5" />
                </span>
              </span>
            </button>

            <div className="flex min-w-0 flex-1 flex-col gap-2.5">
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
                <DurumRozeti durum={v.durum} />
                <Bilgi simge="takvim">{zaman(v.olusturma_zamani)}</Bilgi>
              </div>
              <BaslikDuzenle
                videoId={v.video_id}
                baslik={v.baslik}
                kaydedildi={(k) => setVideolar((vs) => vs?.map((x) => (x.video_id === k.video_id ? { ...x, baslik: k.baslik } : x)) ?? vs)}
              />
              <p className="line-clamp-2 text-sm text-metin-ikincil">{v.aciklama_metni}</p>
              {v.karar?.not && (
                <Bilgi simge="not">
                  <span data-testid="karar-notu">
                    {kararVerenAdi(v.karar.karar_veren)}: {v.karar.not}
                  </span>
                </Bilgi>
              )}
              {v.hata && (
                <p className="flex items-start gap-2 rounded-xl bg-rose-500/10 px-3 py-2 text-sm text-rose-800 dark:text-rose-200" data-testid="yayin-hatasi">
                  <Simge ad="uyari" className="mt-0.5 h-4 w-4 shrink-0" />
                  <span className="min-w-0 break-words">{v.hata.mesaj.replace(/\s*\([a-z_]+:[^)]*\)/gi, "")}</span>
                </p>
              )}
              <div className="mt-auto flex flex-wrap items-center gap-2 pt-1">
                {v.durum === "bekliyor" && (
                  <Link href="/onay" className={`${dugme} ${kucuk}`}>
                    <Simge ad="onay" className="h-4 w-4" />
                    İncele ve onayla
                  </Link>
                )}
                <YayinDugmesi
                  v={v}
                  sonuc={(tur, m) => {
                    setSonuc({ tur, m });
                    yukle();
                  }}
                />
                {v.yayin?.permalink && (
                  <a className={`${ikincilDugme} ${kucuk}`} href={v.yayin.permalink} target="_blank" rel="noreferrer" data-testid="permalink">
                    <Simge ad="disari" className="h-4 w-4" />
                    Instagram&apos;da aç
                  </a>
                )}
              </div>
            </div>
          </article>
        ))}
      </div>

      {toplamSayfa > 1 && (
        <nav aria-label="Sayfalama" className="flex items-center justify-center gap-3" data-testid="sayfalama">
          <button type="button" disabled={simdikiSayfa <= 1} onClick={() => setSayfa(simdikiSayfa - 1)} className={ikincilDugme}>
            <Simge ad="ok" className="h-4 w-4" />
            Önceki
          </button>
          <span className="text-sm font-semibold tabular-nums">
            {simdikiSayfa} / {toplamSayfa}
          </span>
          <button type="button" disabled={simdikiSayfa >= toplamSayfa} onClick={() => setSayfa(simdikiSayfa + 1)} className={ikincilDugme}>
            Sonraki
            <Simge ad="sag" className="h-4 w-4" />
          </button>
        </nav>
      )}

      {onizleme && <VideoPenceresi v={onizleme} kapat={onizlemeKapat} />}
    </div>
  );
}
