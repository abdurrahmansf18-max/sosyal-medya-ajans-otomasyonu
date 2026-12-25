"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { api, Baslik, basariDugme, Bilgi, BosKart, girdi, tehlikeDugme, Uyari, zaman } from "@/bilesenler/ortak";
import { Secici } from "@/bilesenler/Secici";
import { Simge, type SimgeAdi } from "@/bilesenler/simgeler";
import { gunSaat } from "@/bilesenler/YayinTakvimi";
import { KARAR_VERENLER, kararVerenAdi, type OnayKaydi } from "@/lib/tipler";
import type { YayinTakvimiYaniti } from "@/lib/yayin-takvimi";
import type { VideoKaynagi } from "@/lib/kaynaklar";
import type { KaliteOzeti } from "@/lib/kalite";
import { KaliteKontrolu } from "@/bilesenler/KaliteKontrolu";

type Gorunum = OnayKaydi & { video_var: boolean; calistirma_id: string; alan_adi?: string; paylasilabilir?: boolean; kaynaklar?: VideoKaynagi[]; kalite?: KaliteOzeti };

const KAYNAK_TURU: Record<VideoKaynagi["tur"], { simge: SimgeAdi; ad: string }> = {
  kullanici: { simge: "kisi", ad: "Sizin verdiğiniz kaynak" },
  site: { simge: "baglanti", ad: "Site" },
  genel: { simge: "ampul", ad: "Genel bilgi" },
};

function siteAdi(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return url;
  }
}

/** Videodaki bilgilerin nereden geldiği (konu ajanının kaynak notu). */
function Kaynaklar({ liste }: { liste: VideoKaynagi[] }) {
  return (
    <div className="rounded-xl bg-yuzey-alt p-4" data-testid="kaynaklar">
      <Bilgi simge="kalkan" className="font-semibold">
        Bilgilerin kaynağı
      </Bilgi>
      <ul className="mt-2 space-y-1.5 text-sm">
        {liste.map((k, i) => {
          const t = KAYNAK_TURU[k.tur];
          return (
            <li key={i} className="flex min-w-0 items-start gap-2">
              <Simge ad={t.simge} className="mt-0.5 h-4 w-4 shrink-0 text-vurgu" />
              <span className="sr-only">{t.ad}: </span>
              <span className="min-w-0 break-words">
                {k.url ? (
                  <a href={k.url} target="_blank" rel="noopener noreferrer nofollow" className="underline decoration-vurgu/50 underline-offset-2 hover:text-vurgu">
                    {k.baslik}
                  </a>
                ) : (
                  k.baslik
                )}
                {k.url && <span className="text-metin-soluk"> · {siteAdi(k.url)}</span>}
                {k.tur !== "site" && <span className="text-metin-soluk"> · {t.ad.toLocaleLowerCase("tr-TR")}</span>}
              </span>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

const DIGER = "__diger__";
const KARAR_VEREN_ACIKLAMA: Record<string, string> = {
  kullanici: "Asıl hesap onayı",
  "lider-test": "Test hesabı",
};

type OnayYaniti = OnayKaydi & {
  yayin_calistirmasi?: { calistirma_id: string; calistirma_klasoru: string };
  yayin_hatasi?: string;
  takvimde?: { zaman?: string };
  hesap_yok?: true;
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
        bitti("basari", `“${v.baslik}” reddedildi.`);
      } else if (yanit.hesap_yok) {
        bitti("basari", `“${v.baslik}” onaylandı. ${v.alan_adi ?? "Bu içerik alanı"} bir Instagram hesabına bağlı olmadığı için paylaşılmaz; videoyu Geçmiş'ten açıp indirebilirsiniz.`);
      } else if (yanit.takvimde) {
        bitti(
          "basari",
          <>
            “{v.baslik}” onaylandı ve paylaşım sırasına alındı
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
            “{v.baslik}” onaylandı, Instagram&apos;da paylaşılıyor.{" "}
            <Link className="font-semibold underline" href="/canli">
              Canlı izle
            </Link>
          </>,
        );
      } else if (yanit.yayin_hatasi) {
        bitti(
          "uyari",
          <>
            “{v.baslik}” onaylandı ama paylaşım başlatılamadı ({yanit.yayin_hatasi}).{" "}
            <Link className="font-semibold underline" href="/gecmis">
              Videolar
            </Link>{" "}
            ekranından başlatabilirsiniz.
          </>,
        );
      } else {
        bitti("basari", `“${v.baslik}” onaylandı.`);
      }
    } catch (e: any) {
      setHata(e.message);
    } finally {
      setGonderiliyor(false);
    }
  }

  return (
    <article
      className="kart grid gap-6 p-4 sm:p-5 lg:grid-cols-[290px_1fr] lg:gap-8"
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
            aria-pressed={guvenliAlan}
            className="inline-flex items-center gap-2 text-sm font-semibold text-metin-ikincil hover:text-vurgu"
          >
            <Simge ad="telefon" className="h-4 w-4" />
            {guvenliAlan ? "Instagram görünümünü kapat" : "Instagram'da nasıl görünür?"}
          </button>
        )}
      </div>

      <div className="flex min-w-0 flex-col gap-4">
        <div>
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
            <Bilgi simge="takvim">{zaman(v.olusturma_zamani)}</Bilgi>
            {v.icerik_alani && v.icerik_alani !== "bilim" && (
              <Bilgi simge="katman" className="font-semibold">
                {v.alan_adi ?? v.icerik_alani}
              </Bilgi>
            )}
          </div>
          <h2 className="mt-1.5 text-2xl font-bold leading-tight text-balance" data-testid="baslik">
            {v.baslik}
          </h2>
          {v.paylasilabilir === false && (
            <p className="mt-2" data-testid="hesap-yok">
              <Bilgi simge="kalkan">Bu alan bir Instagram hesabına bağlı değil; video onaylanabilir ve indirilebilir.</Bilgi>
            </p>
          )}
        </div>

        <div className="rounded-xl bg-yuzey-alt p-4">
          <Bilgi simge="yayin" className="font-semibold">
            Instagram açıklaması
          </Bilgi>
          <p className="mt-2 whitespace-pre-wrap text-sm leading-relaxed" data-testid="aciklama">
            {v.aciklama_metni}
          </p>
        </div>

        {v.kaynaklar && v.kaynaklar.length > 0 && <Kaynaklar liste={v.kaynaklar} />}

        <KaliteKontrolu kalite={v.kalite} eski={v.durum === "bekliyor"} />

        <div className="flex flex-wrap gap-1.5" data-testid="etiketler">
          {v.etiketler.map((e) => (
            <span key={e} className="inline-flex items-center gap-1 rounded-full bg-vurgu/12 px-3 py-1 text-sm font-semibold text-vurgu">
              <Simge ad="etiket" className="h-3.5 w-3.5" />
              {e.replace(/^#/, "")}
            </span>
          ))}
        </div>

        <div className="mt-auto grid gap-3 pt-2 sm:grid-cols-2">
          <div className="flex flex-col text-sm">
            <Bilgi simge="kisi" className="mb-1.5 font-semibold">
              Karar veren
            </Bilgi>
            <Secici
              name="karar_veren"
              etiket="Karar veren"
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
            <Bilgi simge="not" className="mb-1.5 font-semibold">
              Not (isteğe bağlı)
            </Bilgi>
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
          <span className="max-sm:col-span-2" data-testid="yayin-bilgisi">
            {v.paylasilabilir === false ? (
              <Bilgi simge="kalkan">Onaylanınca paylaşılmaz.</Bilgi>
            ) : (
              <Bilgi simge={takvimAcik ? "takvim" : "yayin"}>{takvimAcik ? "Onaylanınca sırası gelen saatte paylaşılır." : "Onaylanınca hemen paylaşılır."}</Bilgi>
            )}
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
      <Baslik simge="onay">Onay</Baslik>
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
          <BosKart
            simge="onay"
            alt={
              <Link href="/gecmis" className="dokun font-semibold text-vurgu hover:underline">
                Bütün videoları gör
              </Link>
            }
          >
            Onay bekleyen video yok
          </BosKart>
        )}
      </div>
    </div>
  );
}
