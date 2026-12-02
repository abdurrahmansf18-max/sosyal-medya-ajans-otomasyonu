"use client";

import { useCallback, useEffect, useState } from "react";
import { api, Baslik, basariDugme, DurumRozeti, girdi, kart, tehlikeDugme, Uyari, zaman } from "@/bilesenler/ortak";
import { Secici } from "@/bilesenler/Secici";
import { Simge } from "@/bilesenler/simgeler";
import { KARAR_VERENLER, type OnayKaydi } from "@/lib/tipler";

type Gorunum = OnayKaydi & { video_var: boolean; calistirma_id: string };

const DIGER = "__diger__";
const KARAR_VEREN_ACIKLAMA: Record<string, string> = { hoca: "Asıl hesapta tek geçerli onay", "lider-test": "Test hesabında ekip lideri" };

function VideoKarti({ v, bitti }: { v: Gorunum; bitti: (mesaj: string) => void }) {
  const [secim, setSecim] = useState<string>("hoca");
  const [digerAd, setDigerAd] = useState("");
  const [not, setNot] = useState("");
  const [gonderiliyor, setGonderiliyor] = useState(false);
  const [hata, setHata] = useState<string | null>(null);
  const karar_veren = secim === DIGER ? digerAd.trim() : secim;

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

  return (
    <article className="grid gap-6 rounded-2xl border border-slate-200 border-t-4 border-t-amber bg-white p-4 shadow-md sm:p-6 md:grid-cols-[minmax(0,300px)_1fr] md:gap-8" data-testid={`onay-${v.video_id}`}>
      <div>
        {v.video_var ? (
          <video
            controls
            preload="metadata"
            className="mx-auto aspect-[9/16] w-full max-w-[280px] rounded-xl bg-black shadow-lg ring-1 ring-slate-900/10 md:max-w-none"
            src={`/api/video/${encodeURIComponent(v.video_id)}`}
            data-testid="video-oynatici"
          />
        ) : (
          <Uyari tur="uyari">Video bulunamadı: {v.calistirma_klasoru}/{v.video_dosyasi}</Uyari>
        )}
      </div>
      <div className="flex flex-col gap-3">
        <div>
          <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
            <DurumRozeti durum={v.durum} />
            <span className="font-mono">{v.video_id}</span>
            <span>· onaya sunuldu {zaman(v.olusturma_zamani)}</span>
          </div>
          <h2 className="mt-2 text-xl font-bold leading-snug text-slate-900 sm:text-2xl" data-testid="baslik">
            {v.baslik}
          </h2>
        </div>
        <div>
          <div className="text-xs font-semibold uppercase tracking-wide text-slate-500">Açıklama metni</div>
          <p className="mt-1 whitespace-pre-wrap rounded-lg bg-slate-50 p-3 leading-relaxed text-slate-800" data-testid="aciklama">
            {v.aciklama_metni}
          </p>
        </div>
        <div>
          <div className="text-xs font-semibold uppercase tracking-wide text-slate-500">Etiketler</div>
          <div className="mt-1 flex flex-wrap gap-1.5" data-testid="etiketler">
            {v.etiketler.map((e) => (
              <span key={e} className="rounded-full bg-lacivert/10 px-3 py-1 text-sm font-semibold text-lacivert">
                {e}
              </span>
            ))}
          </div>
        </div>

        <div className="mt-2 grid gap-4 rounded-xl border border-slate-200 bg-slate-50/60 p-4 sm:grid-cols-2">
          <div className="flex flex-col text-sm">
            <span className="mb-1 text-xs font-semibold uppercase tracking-wide text-slate-500">Karar veren</span>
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
            <span className="mb-1 text-xs font-semibold uppercase tracking-wide text-slate-500">Not (isteğe bağlı; ret nedeni)</span>
            <textarea
              value={not}
              onChange={(e) => setNot(e.target.value)}
              rows={2}
              className={girdi}
              placeholder="ör. Giriş çok yavaş"
              name="not"
            />
          </label>
        </div>
        {hata && <Uyari tur="hata">{hata}</Uyari>}
        <div className="grid grid-cols-2 gap-3 sm:flex">
          <button className={basariDugme} disabled={gonderiliyor || !karar_veren} onClick={() => kararVer("onaylandi")} data-testid="onayla">
            <Simge ad="tamam" className="h-4 w-4" />
            Onayla
          </button>
          <button
            className={tehlikeDugme}
            disabled={gonderiliyor || !karar_veren}
            onClick={() => kararVer("reddedildi")}
            data-testid="reddet"
          >
            <Simge ad="carpi" className="h-4 w-4" />
            Reddet
          </button>
        </div>
        <p className="text-xs text-slate-500">Karar verildikten sonra panelden değiştirilemez. Onaylanan video yalnızca onaydan sonra yayınlanabilir.</p>
      </div>
    </article>
  );
}

export default function Onay() {
  const [videolar, setVideolar] = useState<Gorunum[] | null>(null);
  const [hata, setHata] = useState<string | null>(null);
  const [mesaj, setMesaj] = useState<string | null>(null);

  const yukle = useCallback(async () => {
    try {
      const y = await api<{ videolar: Gorunum[] }>("/api/onay-listesi");
      setVideolar(y.videolar.filter((v) => v.durum === "bekliyor"));
      setHata(null);
    } catch (e: any) {
      setHata(e.message);
    }
  }, []);

  useEffect(() => {
    yukle();
  }, [yukle]);

  return (
    <div>
      <Baslik alt="Yalnızca onay bekleyen videolar burada görünür. Onaylanmayan video paylaşılmaz.">Onay</Baslik>
      {hata && <Uyari tur="hata">{hata}</Uyari>}
      {mesaj && <Uyari tur="basari">{mesaj}</Uyari>}
      <div className="flex flex-col gap-6">
        {videolar?.map((v) => (
          <VideoKarti
            key={v.video_id}
            v={v}
            bitti={(m) => {
              setMesaj(m);
              yukle();
            }}
          />
        ))}
        {videolar && videolar.length === 0 && (
          <div className={`${kart} flex flex-col items-center gap-2 py-12 text-center text-slate-500`}>
            <Simge ad="onay" className="h-10 w-10 text-emerald-500" />
            <span className="font-semibold text-slate-700">Onay bekleyen video yok.</span>
            <span className="text-sm">Yeni videolar onaya sunulduğunda burada görünür.</span>
          </div>
        )}
      </div>
    </div>
  );
}
