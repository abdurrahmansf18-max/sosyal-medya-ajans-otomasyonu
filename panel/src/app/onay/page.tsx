"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { api, Baslik, basariDugme, DurumRozeti, girdi, kart, tehlikeDugme, Uyari, zaman } from "@/bilesenler/ortak";
import { Secici } from "@/bilesenler/Secici";
import { Simge } from "@/bilesenler/simgeler";
import type { SistemOzeti } from "@/lib/sistem";
import { KARAR_VERENLER, type OnayKaydi } from "@/lib/tipler";

type Gorunum = OnayKaydi & { video_var: boolean; calistirma_id: string };

const DIGER = "__diger__";
const KARAR_VEREN_ACIKLAMA: Record<string, string> = {
  hoca: "Asıl hesapta tek geçerli onay",
  "lider-test": "Test hesabında ekip lideri",
};

const HIZLI_GERIBILDIRIM = [
  "İlk 5 saniye giriş yeterince dikkat çekmiyor.",
  "Altyazı / ekran yazısı Instagram güvenli alanına taşıyor.",
  "Bilimsel açıklama daha sade ve net olmalı.",
  "Ses tonu veya tempo hızı ayarlanmalı.",
];

function VideoKarti({
  v,
  bitti,
  yaziyorDegisti,
}: {
  v: Gorunum;
  bitti: (mesaj: string) => void;
  yaziyorDegisti: (aktif: boolean) => void;
}) {
  const [secim, setSecim] = useState<string>("hoca");
  const [digerAd, setDigerAd] = useState("");
  const [not, setNot] = useState("");
  const [guvenliAlan, setGuvenliAlan] = useState(true);
  const [kopyalandi, setKopyalandi] = useState(false);
  const [gonderiliyor, setGonderiliyor] = useState(false);
  const [hata, setHata] = useState<string | null>(null);
  const karar_veren = secim === DIGER ? digerAd.trim() : secim;

  useEffect(() => {
    yaziyorDegisti(Boolean(not.trim() || digerAd.trim()));
  }, [not, digerAd, yaziyorDegisti]);

  async function kararVer(karar: "onaylandi" | "reddedildi") {
    setGonderiliyor(true);
    setHata(null);
    try {
      await api("/api/onay", {
        method: "POST",
        body: JSON.stringify({ video_id: v.video_id, karar, karar_veren, ...(not.trim() ? { not } : {}) }),
      });
      bitti(`${v.video_id} ${karar === "onaylandi" ? "onaylandı" : "reddedildi"} (karar veren: ${karar_veren}).`);
    } catch (e: any) {
      setHata(e.message);
    } finally {
      setGonderiliyor(false);
    }
  }

  function metniKopyala() {
    const tam = `${v.aciklama_metni}\n\n${v.etiketler.join(" ")}`;
    navigator.clipboard?.writeText(tam).then(() => {
      setKopyalandi(true);
      setTimeout(() => setKopyalandi(false), 1800);
    });
  }

  return (
    <article
      className="yuzey grid gap-6 rounded-2xl border border-t-4 border-t-amber p-4 shadow-sm sm:p-6 lg:grid-cols-[320px_1fr] lg:gap-8"
      data-testid={`onay-${v.video_id}`}
    >
      {/* Sol: 9:16 Instagram Reels Simülasyon Çerçevesi */}
      <div className="flex flex-col items-center">
        <div className="mb-2.5 flex w-full max-w-[300px] items-center justify-between text-xs">
          <span className="inline-flex items-center gap-1.5 font-semibold text-slate-600">
            <Simge ad="telefon" className="h-3.5 w-3.5 text-lacivert" />
            Reels 9:16 Önizleme
          </span>
          <button
            type="button"
            onClick={() => setGuvenliAlan((g) => !g)}
            className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-semibold transition ${
              guvenliAlan ? "bg-lacivert/12 text-lacivert" : "bg-slate-100 text-slate-500"
            }`}
          >
            <Simge ad="goz" className="h-3 w-3" />
            {guvenliAlan ? "Güvenli alan açık" : "Güvenli alan kapalı"}
          </button>
        </div>

        {v.video_var ? (
          <div className="relative w-full max-w-[300px] overflow-hidden rounded-[2rem] border-[6px] border-slate-900 bg-black shadow-xl ring-1 ring-slate-900/20">
            <video
              controls
              preload="metadata"
              className="aspect-[9/16] w-full bg-black object-cover"
              src={`/api/video/${encodeURIComponent(v.video_id)}`}
              data-testid="video-oynatici"
            />
            {/* Instagram Reels güvenli alan katmanı (tıklamaları engellemez) */}
            {guvenliAlan && (
              <div className="pointer-events-none absolute inset-0 flex flex-col justify-between p-3 text-white">
                <div className="flex items-center justify-between text-[10px] font-semibold drop-shadow">
                  <span className="rounded bg-black/45 px-1.5 py-0.5 backdrop-blur-xs">Reels</span>
                  <span className="rounded bg-black/45 px-1.5 py-0.5 font-mono backdrop-blur-xs">9:16</span>
                </div>
                <div className="mb-12 flex items-end justify-between gap-2">
                  <div className="max-w-[76%] space-y-1 rounded-lg bg-gradient-to-t from-black/65 to-transparent p-2 text-[10px] leading-tight">
                    <div className="font-bold">@bilimajansi</div>
                    <p className="line-clamp-2 text-white/90">{v.aciklama_metni}</p>
                  </div>
                  <div className="flex flex-col items-center gap-2.5 rounded-full bg-black/35 px-1.5 py-2 text-[9px] backdrop-blur-xs">
                    <span>♥</span>
                    <span>💬</span>
                    <span>➤</span>
                  </div>
                </div>
              </div>
            )}
          </div>
        ) : (
          <div className="w-full max-w-[300px]">
            <Uyari tur="uyari">Video bulunamadı: {v.calistirma_klasoru}/{v.video_dosyasi}</Uyari>
          </div>
        )}
      </div>

      {/* Sağ: İçerik İnceleme & İnsan Onayı (HITL) Masası */}
      <div className="flex min-w-0 flex-col gap-4">
        <div>
          <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
            <DurumRozeti durum={v.durum} />
            <span className="font-mono font-semibold text-slate-700">{v.video_id}</span>
            <span>· onaya sunuldu {zaman(v.olusturma_zamani)}</span>
            <Link
              href={`/calistirmalar/${v.calistirma_id}`}
              className="ml-auto inline-flex items-center gap-1 font-semibold text-lacivert hover:underline"
            >
              <Simge ad="calistir" className="h-3.5 w-3.5" />
              Çalıştırma izi ({v.calistirma_id})
            </Link>
          </div>
          <h2 className="mt-2.5 text-xl font-bold leading-snug text-slate-900 sm:text-2xl" data-testid="baslik">
            {v.baslik}
          </h2>
        </div>

        {/* Açıklama metni (onay sonrası değiştirilemez uyarısıyla) */}
        <div className="yuzey-alt rounded-xl border p-3.5">
          <div className="mb-1.5 flex items-center justify-between gap-2">
            <span className="text-xs font-semibold uppercase tracking-wide text-slate-500">
              Instagram Açıklama Metni ({v.aciklama_metni.length} karakter)
            </span>
            <button
              type="button"
              onClick={metniKopyala}
              className="inline-flex items-center gap-1 text-xs font-semibold text-lacivert hover:underline"
            >
              <Simge ad={kopyalandi ? "tamam" : "kopyala"} className="h-3.5 w-3.5" />
              {kopyalandi ? "Kopyalandı" : "Metni kopyala"}
            </button>
          </div>
          <p className="whitespace-pre-wrap text-sm leading-relaxed text-slate-800" data-testid="aciklama">
            {v.aciklama_metni}
          </p>
        </div>

        <div>
          <div className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-slate-500">
            Etiketler ({v.etiketler.length})
          </div>
          <div className="flex flex-wrap gap-1.5" data-testid="etiketler">
            {v.etiketler.map((e) => (
              <span key={e} className="rounded-full bg-lacivert/10 px-3 py-1 text-xs font-semibold text-lacivert">
                {e}
              </span>
            ))}
          </div>
        </div>

        {/* Karar Masası */}
        <div className="yuzey-alt mt-auto space-y-4 rounded-2xl border p-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="flex flex-col text-sm">
              <span className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-slate-500">Karar veren</span>
              <Secici
                name="karar_veren"
                deger={secim}
                degistir={setSecim}
                secenekler={[
                  ...KARAR_VERENLER.map((k) => ({ deger: k, aciklama: KARAR_VEREN_ACIKLAMA[k] })),
                  { deger: DIGER, etiket: "Diğer", aciklama: "Karar verenin adını yazın" },
                ]}
              />
              {secim === DIGER && (
                <input
                  className={`mt-2 ${girdi}`}
                  placeholder="Ad"
                  value={digerAd}
                  onChange={(e) => setDigerAd(e.target.value)}
                  name="karar_veren_diger"
                />
              )}
            </div>

            <label className="flex flex-col text-sm">
              <span className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-slate-500">
                Not / Ret gerekçesi (şef buradan öğrenir)
              </span>
              <textarea
                value={not}
                onChange={(e) => setNot(e.target.value)}
                rows={2}
                className={girdi}
                placeholder="ör. Giriş çok yavaş, ilk 3 saniyede ana görsel gelsin"
                name="not"
              />
            </label>
          </div>

          {/* Hızlı geri bildirim çipleri */}
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-[11px] font-semibold text-slate-400">Hızlı not ekle:</span>
            {HIZLI_GERIBILDIRIM.map((g) => (
              <button
                key={g}
                type="button"
                onClick={() => setNot((onceki) => (onceki.trim() ? `${onceki.trim()} ${g}` : g))}
                className="rounded-full border bg-white px-2.5 py-0.5 text-[11px] text-slate-600 transition hover:border-amber hover:text-slate-900 dark:bg-slate-800 dark:text-slate-300"
              >
                + {g}
              </button>
            ))}
          </div>

          {hata && <Uyari tur="hata">{hata}</Uyari>}

          <div className="flex flex-wrap items-center gap-3 pt-1">
            <button
              className={`${basariDugme} flex-1 sm:flex-none`}
              disabled={gonderiliyor || !karar_veren}
              onClick={() => kararVer("onaylandi")}
              data-testid="onayla"
            >
              <Simge ad="tamam" className="h-4 w-4" />
              Onayla
            </button>
            <button
              className={`${tehlikeDugme} flex-1 sm:flex-none`}
              disabled={gonderiliyor || !karar_veren}
              onClick={() => kararVer("reddedildi")}
              data-testid="reddet"
            >
              <Simge ad="carpi" className="h-4 w-4" />
              Reddet
            </button>
            <span className="w-full text-[11px] text-slate-500 sm:ml-auto sm:w-auto">
              Karar verildikten sonra değiştirilemez ve açıklama metni kilitlenir.
            </span>
          </div>
        </div>
      </div>
    </article>
  );
}

export default function Onay() {
  const [videolar, setVideolar] = useState<Gorunum[] | null>(null);
  const [ozet, setOzet] = useState<SistemOzeti | null>(null);
  const [hata, setHata] = useState<string | null>(null);
  const [mesaj, setMesaj] = useState<string | null>(null);
  const yaziyorRef = useRef(false);

  const yukle = useCallback(async (zorla = false) => {
    if (!zorla && yaziyorRef.current) return;
    try {
      const [y, s] = await Promise.all([
        api<{ videolar: Gorunum[] }>("/api/onay-listesi"),
        api<SistemOzeti>("/api/sistem").catch(() => null),
      ]);
      setVideolar(y.videolar.filter((v) => v.durum === "bekliyor"));
      if (s) setOzet(s);
      setHata(null);
    } catch (e: any) {
      setHata(e.message);
    }
  }, []);

  useEffect(() => {
    yukle(true);
    const t = setInterval(() => yukle(false), 8000);
    return () => clearInterval(t);
  }, [yukle]);

  const gercekMod = ozet?.ayarlar_ozeti.instagram_mod === "gercek";

  return (
    <div className="space-y-6">
      <Baslik
        alt="Yalnızca onay bekleyen videolar burada görünür. 9:16 Reels güvenli alanını kontrol edip onaylayın; onaylanmayan video paylaşılmaz."
        sag={
          videolar && (
            <span className="inline-flex items-center gap-2 rounded-full border bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 shadow-xs">
              <Simge ad="onay" className="h-4 w-4 text-amber" />
              {videolar.length} video bekliyor
            </span>
          )
        }
      >
        Onay Stüdyosu
      </Baslik>

      {ozet && (
        <Uyari tur={gercekMod ? "bilgi" : "uyari"}>
          <strong>Instagram modu: {gercekMod ? "Gerçek Yayın" : "Test / Sahte Mod"}.</strong> Onaylanan videolar{" "}
          <Link href="/gecmis" className="font-semibold underline">
            Geçmiş ve Yayın
          </Link>{" "}
          ekranından tek tıkla (Claude kotası harcamadan, n8n üzerinden) paylaşılır.
        </Uyari>
      )}

      {hata && <Uyari tur="hata">{hata}</Uyari>}
      {mesaj && <Uyari tur="basari">{mesaj}</Uyari>}

      <div className="flex flex-col gap-6">
        {videolar?.map((v) => (
          <VideoKarti
            key={v.video_id}
            v={v}
            yaziyorDegisti={(aktif) => {
              yaziyorRef.current = aktif;
            }}
            bitti={(m) => {
              setMesaj(m);
              yaziyorRef.current = false;
              yukle(true);
            }}
          />
        ))}
        {videolar && videolar.length === 0 && (
          <div className={`${kart} flex flex-col items-center gap-3 py-14 text-center text-slate-500`}>
            <span className="grid h-14 w-14 place-items-center rounded-2xl bg-emerald-50 text-emerald-600 dark:bg-emerald-500/15 dark:text-emerald-400">
              <Simge ad="onay" className="h-7 w-7" />
            </span>
            <span className="text-base font-bold text-slate-800">Onay bekleyen video yok.</span>
            <span className="max-w-md text-sm">
              Yeni içerik çalıştırmaları tamamlandığında videolar 9:16 Reels önizlemesiyle otomatik olarak burada görünür.
            </span>
            <div className="mt-2 flex gap-2">
              <Link href="/gecmis" className="rounded-xl border px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50">
                Onaylananlara git →
              </Link>
              <Link href="/calistirmalar" className="rounded-xl bg-lacivert px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#1d4a8a]">
                Yeni video üret
              </Link>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
