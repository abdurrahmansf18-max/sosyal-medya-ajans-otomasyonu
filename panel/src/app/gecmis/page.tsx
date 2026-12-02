"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { api, Baslik, dugme, DURUMLAR, DurumRozeti, kart, TurEtiketi, Uyari, zaman } from "@/bilesenler/ortak";
import { Simge } from "@/bilesenler/simgeler";
import { YAYINLANABILIR, type CalistirmaDurumu, type OnayKaydi, type VideoDurumu } from "@/lib/tipler";

type Gorunum = OnayKaydi & { video_var: boolean; calistirma_id: string };

const FILTRELER: { deger: VideoDurumu | "hepsi"; ad: string }[] = [
  { deger: "hepsi", ad: "Tümü" },
  { deger: "bekliyor", ad: "Bekliyor" },
  { deger: "onaylandi", ad: "Onaylandı" },
  { deger: "reddedildi", ad: "Reddedildi" },
  { deger: "yayinlandi", ad: "Yayınlandı" },
  { deger: "yayin_hatasi", ad: "Yayın hatası" },
];

function YayinDugmesi({ v, sonuc }: { v: Gorunum; sonuc: (tur: "basari" | "hata", m: React.ReactNode) => void }) {
  const [gonderiliyor, setGonderiliyor] = useState(false);
  // Yayın isteği yalnızca onaylandi ve yayin_hatasi için; diğer durumlarda düğme hiç gösterilmez.
  if (!YAYINLANABILIR.includes(v.durum)) return null;
  const ad = v.durum === "onaylandi" ? "Yayınla" : "Yeniden dene";
  async function gonder() {
    setGonderiliyor(true);
    try {
      const y = await api<{ calistirma_id: string }>("/api/yayinla", { method: "POST", body: JSON.stringify({ video_id: v.video_id }) });
      sonuc(
        "basari",
        <>
          {v.video_id} için yayın çalıştırması başlatıldı:{" "}
          <Link className="font-semibold underline" href={`/calistirmalar/${y.calistirma_id}`}>
            {y.calistirma_id}
          </Link>
        </>,
      );
    } catch (e: any) {
      sonuc("hata", <>Yayın başlatılamadı: {e.message}</>);
    } finally {
      setGonderiliyor(false);
    }
  }
  return (
    <button className={dugme} onClick={gonder} disabled={gonderiliyor} data-testid={`yayin-${v.video_id}`}>
      <Simge ad={v.durum === "onaylandi" ? "yayin" : "yenile"} className="h-4 w-4" />
      {gonderiliyor ? "Gönderiliyor…" : ad}
    </button>
  );
}

export default function Gecmis() {
  const [videolar, setVideolar] = useState<Gorunum[] | null>(null);
  const [calistirmalar, setCalistirmalar] = useState<CalistirmaDurumu[]>([]);
  const [filtre, setFiltre] = useState<VideoDurumu | "hepsi">("hepsi");
  const [hata, setHata] = useState<string | null>(null);
  const [sonuc, setSonuc] = useState<{ tur: "basari" | "hata"; m: React.ReactNode } | null>(null);
  const [vurgu, setVurgu] = useState<string | null>(null);

  const yukle = useCallback(async () => {
    try {
      const [l, c] = await Promise.all([api<{ videolar: Gorunum[] }>("/api/onay-listesi"), api<{ liste: CalistirmaDurumu[] }>("/api/calistirmalar")]);
      setVideolar(l.videolar);
      setCalistirmalar(c.liste);
      setHata(null);
    } catch (e: any) {
      setHata(e.message);
    }
  }, []);

  useEffect(() => {
    setVurgu(new URLSearchParams(window.location.search).get("video"));
    yukle();
  }, [yukle]);

  const gorunen = (videolar ?? []).filter((v) => filtre === "hepsi" || v.durum === filtre);
  const sayi = (d: string) => (videolar ?? []).filter((v) => d === "hepsi" || v.durum === d).length;

  return (
    <div>
      <Baslik alt="Onay listesindeki bütün videolar ve geçmiş çalıştırmalar.">Geçmiş</Baslik>
      {hata && <Uyari tur="hata">{hata}</Uyari>}
      {sonuc && <Uyari tur={sonuc.tur}>{sonuc.m}</Uyari>}

      <div className="-mx-4 mb-4 flex gap-2 overflow-x-auto px-4 pb-1 sm:mx-0 sm:flex-wrap sm:px-0" role="tablist">
        {FILTRELER.map((f) => (
          <button
            key={f.deger}
            role="tab"
            aria-selected={filtre === f.deger}
            onClick={() => setFiltre(f.deger)}
            className={`inline-flex shrink-0 items-center gap-2 rounded-full border px-3.5 py-1.5 text-sm font-semibold shadow-sm transition ${
              filtre === f.deger ? "border-lacivert bg-lacivert text-white" : "border-slate-200 bg-white text-slate-700 hover:border-slate-300 hover:bg-slate-50"
            }`}
            data-testid={`filtre-${f.deger}`}
          >
            {f.deger !== "hepsi" && <span className={`h-2 w-2 rounded-full ${DURUMLAR[f.deger][2]}`} aria-hidden />}
            {f.ad}
            <span className={`rounded-full px-1.5 text-xs ${filtre === f.deger ? "bg-white/20" : "bg-slate-100 text-slate-500"}`}>{sayi(f.deger)}</span>
          </button>
        ))}
      </div>

      <div className="flex flex-col gap-3" data-testid="video-listesi">
        {gorunen.map((v) => (
          <article
            key={v.video_id}
            className={`rounded-xl border border-l-4 border-slate-200 bg-white p-4 shadow-sm transition hover:shadow-md sm:p-5 ${DURUMLAR[v.durum]?.[3] ?? ""} ${vurgu === v.video_id ? "ring-2 ring-amber" : ""}`}
            data-testid={`gecmis-${v.video_id}`}
          >
            <div className="flex flex-wrap items-start gap-3">
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <DurumRozeti durum={v.durum} />
                  <span className="font-mono text-xs text-slate-500">{v.video_id}</span>
                  <Link className="inline-flex items-center gap-1 text-xs text-lacivert hover:underline" href={`/calistirmalar/${v.calistirma_id}`}>
                    <Simge ad="calistir" className="h-3 w-3" />
                    çalıştırma {v.calistirma_id}
                  </Link>
                </div>
                <h2 className="mt-2 text-lg font-semibold text-slate-900">{v.baslik}</h2>
                <p className="text-sm text-slate-600">{v.aciklama_metni}</p>
                <div className="mt-2 flex flex-wrap gap-1">
                  {v.etiketler.map((e) => (
                    <span key={e} className="rounded-full bg-slate-100 px-2 py-0.5 text-xs text-slate-600">
                      {e}
                    </span>
                  ))}
                </div>
              </div>
              <YayinDugmesi
                v={v}
                sonuc={(tur, m) => {
                  setSonuc({ tur, m });
                  yukle();
                }}
              />
            </div>
            <dl className="mt-4 grid gap-x-6 gap-y-1.5 border-t border-slate-100 pt-3 text-sm sm:grid-cols-2">
              <div>
                <dt className="inline text-slate-500">Onaya sunuldu: </dt>
                <dd className="inline">{zaman(v.olusturma_zamani)}</dd>
              </div>
              {v.karar && (
                <>
                  <div>
                    <dt className="inline text-slate-500">Karar veren: </dt>
                    <dd className="inline font-semibold">{v.karar.karar_veren}</dd>
                  </div>
                  <div>
                    <dt className="inline text-slate-500">Karar zamanı: </dt>
                    <dd className="inline">{zaman(v.karar.zaman)}</dd>
                  </div>
                  {v.karar.not && (
                    <div className="sm:col-span-2" data-testid="karar-notu">
                      <dt className="inline text-slate-500">Not: </dt>
                      <dd className="inline italic">“{v.karar.not}”</dd>
                    </div>
                  )}
                </>
              )}
              {v.yayin && (
                <div className="sm:col-span-2">
                  <dt className="inline text-slate-500">Instagram: </dt>
                  <dd className="inline">
                    {v.yayin.permalink ? (
                      <a className="text-lacivert underline" href={v.yayin.permalink} target="_blank" rel="noreferrer" data-testid="permalink">
                        {v.yayin.permalink}
                      </a>
                    ) : (
                      <span className="font-mono">{v.yayin.medya_id}</span>
                    )}{" "}
                    · {zaman(v.yayin.zaman)}
                  </dd>
                </div>
              )}
              {v.hata && (
                <div className="rounded-md bg-rose-50 px-2 py-1 text-rose-800 sm:col-span-2" data-testid="yayin-hatasi">
                  <dt className="inline font-semibold">Yayın hatası ({v.hata.kod}): </dt>
                  <dd className="inline">{v.hata.mesaj}</dd>
                </div>
              )}
            </dl>
            {!v.video_var && (
              <div className="mt-3 inline-flex items-center gap-1.5 rounded-md bg-amber-50 px-2 py-1 text-xs text-amber-800" data-testid="video-yok">
                <Simge ad="uyari" className="h-3.5 w-3.5" />
                Video bulunamadı ({v.calistirma_klasoru}/{v.video_dosyasi})
              </div>
            )}
          </article>
        ))}
        {videolar && gorunen.length === 0 && <div className={`${kart} text-center text-slate-500`}>Bu durumda video yok.</div>}
      </div>

      <h2 className="mb-3 mt-10 text-lg font-bold text-lacivert">Geçmiş çalıştırmalar</h2>
      <div className={kart}>
        <ul className="divide-y divide-slate-100 text-sm">
          {calistirmalar.map((c) => (
            <li key={c.calistirma_id} className="flex flex-wrap items-center gap-x-4 gap-y-1 py-2.5">
              <Link className="w-28 font-mono font-semibold text-lacivert hover:underline" href={`/calistirmalar/${c.calistirma_id}`}>
                {c.calistirma_id}
              </Link>
              <span className="w-24">
                <TurEtiketi tur={c.tur} />
              </span>
              <DurumRozeti durum={c.durum} />
              <span className="tabular-nums text-xs text-slate-500 sm:ml-auto sm:text-sm">{zaman(c.baslangic)}</span>
            </li>
          ))}
          {calistirmalar.length === 0 && <li className="py-3 text-center text-slate-500">Çalıştırma yok.</li>}
        </ul>
      </div>
    </div>
  );
}
