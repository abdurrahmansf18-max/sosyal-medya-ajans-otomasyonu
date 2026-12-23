"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { api, Baslik, basariDugme, girdi, kart, tehlikeDugme, Uyari, zaman } from "@/bilesenler/ortak";
import { Secici } from "@/bilesenler/Secici";
import { Simge } from "@/bilesenler/simgeler";
import { gunSaat } from "@/bilesenler/YayinTakvimi";
import { KARAR_VERENLER, kararVerenAdi, type OnayKaydi } from "@/lib/tipler";
import type { YayinTakvimiYaniti } from "@/lib/yayin-takvimi";

type Gorunum = OnayKaydi & { video_var: boolean; calistirma_id: string };

const DIGER = "__diger__";
const KARAR_VEREN_ACIKLAMA: Record<string, string> = {
  kullanici: "Asıl hesap onayı",
  "lider-test": "Test hesabı",
};

type OnayYaniti = OnayKaydi & {
  yayin_calistirmasi?: { calistirma_id: string; calistirma_klasoru: string };
  yayin_hatasi?: string;
  takvimde?: { zaman?: string };
};

function VideoKarti({
  v,
  takvimAcik,
  bitti,
  yaziyorDegisti,
}: {
  v: Gorunum;
  takvimAcik: boolean;
  bitti: (tur: "basari" | "uyari", mesaj: React.ReactNode) => void;
  yaziyorDegisti: (aktif: boolean) => void;
}) {
  const [secim, setSecim] = useState<string>("kullanici");
  const [digerAd, setDigerAd] = useState("");
  const [not, setNot] = useState("");
  const [guvenliAlan, setGuvenliAlan] = useState(false);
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
      const yanit = await api<OnayYaniti>("/api/onay", {
        method: "POST",
        body: JSON.stringify({ video_id: v.video_id, karar, karar_veren, ...(not.trim() ? { not } : {}) }),
      });
      if (karar === "reddedildi") {
        bitti("basari", `${v.video_id} reddedildi.`);
      } else if (yanit.takvimde) {
        bitti(
          "basari",
          <>
            {v.video_id} onaylandı ve paylaşım sırasına alındı
            {yanit.takvimde.zaman ? `: ${gunSaat(yanit.takvimde.zaman)}` : ""}. Hemen paylaşmak için{" "}
            <Link className="font-semibold underline" href="/gecmis">
              Videolar
            </Link>{" "}
            ekranını kullanın.
          </>,
        );
      } else if (yanit.yayin_calistirmasi) {
        bitti(
          "basari",
          <>
            {v.video_id} onaylandı ve otomatik yayın başlatıldı:{" "}
            <Link className="font-semibold underline" href={`/calistirmalar/${yanit.yayin_calistirmasi.calistirma_id}`}>
              {yanit.yayin_calistirmasi.calistirma_id}
            </Link>
          </>,
        );
      } else if (yanit.yayin_hatasi) {
        bitti(
          "uyari",
          <>
            {v.video_id} onaylandı, ancak otomatik yayın başlatılamadı ({yanit.yayin_hatasi}).{" "}
            <Link className="font-semibold underline" href="/gecmis">
              Videolar
            </Link>{" "}
            ekranından başlatabilirsiniz.
          </>,
        );
      } else {
        bitti("basari", `${v.video_id} onaylandı.`);
      }
    } catch (e: any) {
      setHata(e.message);
    } finally {
      setGonderiliyor(false);
    }
  }

  return (
    <article
      className="yuzey grid gap-6 rounded-2xl border p-4 sm:p-5 shadow-xs lg:grid-cols-[290px_1fr] lg:gap-8"
      data-testid={`onay-${v.video_id}`}
    >
      <div className="flex flex-col items-center gap-2">
        {v.video_var ? (
          <div className="relative w-full max-w-[280px] overflow-hidden rounded-[1.75rem] border-[5px] border-slate-900 bg-black shadow-lg">
            <video
              controls
              playsInline
              preload="metadata"
              className="aspect-[9/16] w-full bg-black object-cover"
              // iPhone ilk kareyi ancak bir başlangıç anı verilince çizer; yoksa kutu siyah kalır.
              src={`/api/video/${encodeURIComponent(v.video_id)}#t=0.001`}
              data-testid="video-oynatici"
            />
            {guvenliAlan && (
              <div className="pointer-events-none absolute inset-0 flex flex-col justify-between p-3 text-white">
                <span className="w-fit rounded bg-black/45 px-1.5 py-0.5 text-[10px] font-semibold">Reels 9:16</span>
                <div className="mb-12 flex items-end justify-between gap-2">
                  <div className="max-w-[76%] rounded-lg bg-black/50 p-2 text-[10px] leading-tight">
                    <div className="font-bold">@bilimajansi</div>
                    <p className="line-clamp-2 text-white/90">{v.aciklama_metni}</p>
                  </div>
                  <div className="flex flex-col items-center gap-2 rounded-full bg-black/40 px-1.5 py-2 text-[9px]">
                    <span>♥</span>
                    <span>💬</span>
                    <span>➤</span>
                  </div>
                </div>
              </div>
            )}
          </div>
        ) : (
          <Uyari tur="uyari">Video bulunamadı.</Uyari>
        )}
        {v.video_var && (
          <button
            type="button"
            onClick={() => setGuvenliAlan((g) => !g)}
            className="text-xs font-medium text-slate-500 hover:text-lacivert"
          >
            {guvenliAlan ? "Reels rehberini gizle" : "Reels güvenli alanı göster"}
          </button>
        )}
      </div>

      <div className="flex min-w-0 flex-col gap-4">
        <div>
          <div className="text-xs text-slate-400">{zaman(v.olusturma_zamani)}</div>
          <h2 className="mt-1 text-xl font-bold text-slate-900" data-testid="baslik">
            {v.baslik}
          </h2>
        </div>

        <p className="yuzey-alt whitespace-pre-wrap rounded-xl border p-3.5 text-sm leading-relaxed text-slate-800" data-testid="aciklama">
          {v.aciklama_metni}
        </p>

        <div className="flex flex-wrap gap-1.5" data-testid="etiketler">
          {v.etiketler.map((e) => (
            <span key={e} className="rounded-full bg-lacivert/10 px-2.5 py-0.5 text-xs font-semibold text-lacivert">
              {e}
            </span>
          ))}
        </div>

        <div className="mt-auto grid gap-3 pt-2 sm:grid-cols-2">
          <div className="flex flex-col text-sm">
            <span className="mb-1 text-xs font-semibold text-slate-500">Karar veren</span>
            <Secici
              name="karar_veren"
              deger={secim}
              degistir={setSecim}
              secenekler={[
                ...KARAR_VERENLER.map((k) => ({ deger: k, etiket: kararVerenAdi(k), aciklama: KARAR_VEREN_ACIKLAMA[k] })),
                { deger: DIGER, etiket: "Diğer", aciklama: "Ad yazın" },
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
            <span className="mb-1 text-xs font-semibold text-slate-500">Not (isteğe bağlı)</span>
            <textarea
              value={not}
              onChange={(e) => setNot(e.target.value)}
              rows={2}
              className={girdi}
              placeholder="Geri bildirim veya ret nedeni"
              name="not"
            />
          </label>
        </div>

        {hata && <Uyari tur="hata">{hata}</Uyari>}

        <div className="flex flex-wrap items-center gap-3 max-sm:grid max-sm:grid-cols-2">
          <button className={basariDugme} disabled={gonderiliyor || !karar_veren} onClick={() => kararVer("onaylandi")} data-testid="onayla">
            <Simge ad="tamam" className="h-4 w-4" />
            Onayla
          </button>
          <button className={tehlikeDugme} disabled={gonderiliyor || !karar_veren} onClick={() => kararVer("reddedildi")} data-testid="reddet">
            <Simge ad="carpi" className="h-4 w-4" />
            Reddet
          </button>
          <span className="text-xs text-slate-400 max-sm:col-span-2" data-testid="yayin-bilgisi">
            {takvimAcik ? "Onaylanan video, paylaşım takvimindeki sırasında paylaşılır." : "Onaylanan video otomatik olarak yayına alınır."}
          </span>
        </div>
      </div>
    </article>
  );
}

export default function Onay() {
  const [videolar, setVideolar] = useState<Gorunum[] | null>(null);
  const [hata, setHata] = useState<string | null>(null);
  const [mesaj, setMesaj] = useState<{ tur: "basari" | "uyari"; icerik: React.ReactNode } | null>(null);
  const yaziyorRef = useRef(false);
  const [takvimAcik, setTakvimAcik] = useState(false);

  useEffect(() => {
    api<YayinTakvimiYaniti>("/api/yayin-takvimi").then((y) => setTakvimAcik(y.takvim.etkin)).catch(() => {});
  }, []);

  const yukle = useCallback(async (zorla = false) => {
    if (!zorla && yaziyorRef.current) return;
    try {
      const y = await api<{ videolar: Gorunum[] }>("/api/onay-listesi");
      setVideolar(y.videolar.filter((v) => v.durum === "bekliyor"));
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

  return (
    <div className="space-y-5">
      <Baslik>Onay</Baslik>
      {hata && <Uyari tur="hata">{hata}</Uyari>}
      {mesaj && <Uyari tur={mesaj.tur}>{mesaj.icerik}</Uyari>}

      <div className="flex flex-col gap-5">
        {videolar?.map((v) => (
          <VideoKarti
            key={v.video_id}
            v={v}
            takvimAcik={takvimAcik}
            yaziyorDegisti={(aktif) => {
              yaziyorRef.current = aktif;
            }}
            bitti={(tur, icerik) => {
              setMesaj({ tur, icerik });
              yaziyorRef.current = false;
              yukle(true);
            }}
          />
        ))}
        {videolar && videolar.length === 0 && (
          <div className={`${kart} flex flex-col items-center gap-3 py-14 text-center`}>
            <Simge ad="onay" className="h-9 w-9 text-emerald-500" />
            <p className="font-semibold text-slate-700">Onay bekleyen video yok.</p>
            <Link href="/gecmis" className="dokun text-xs font-semibold text-lacivert hover:underline">
              Onaylı videolara git →
            </Link>
          </div>
        )}
      </div>
    </div>
  );
}
