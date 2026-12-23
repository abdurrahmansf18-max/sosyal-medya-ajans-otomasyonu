"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { KaydirmaliAlan } from "@/bilesenler/KaydirmaliAlan";
import { api, Baslik, Bilgi, BosKart, dugme, IstatistikKarti, kart, KartBasligi, Uyari, zaman } from "@/bilesenler/ortak";
import { Simge, type SimgeAdi } from "@/bilesenler/simgeler";
import type { AlanAdi, AnalizGonderi, AnalizVerisi } from "@/lib/analiz";

type AlanGorunumu = { ad: string; simge: SimgeAdi; renk: string; cubuk: string };
const ALANLAR: Record<string, AlanGorunumu> = {
  matematik: { ad: "Matematik", simge: "grafik", renk: "bg-sky-500/15 text-sky-800 dark:text-sky-300", cubuk: "bg-sky-500" },
  robotik: { ad: "Robotik", simge: "ayar", renk: "bg-violet-500/15 text-violet-800 dark:text-violet-300", cubuk: "bg-violet-500" },
  bilim: { ad: "Bilim", simge: "ampul", renk: "bg-emerald-500/15 text-emerald-800 dark:text-emerald-300", cubuk: "bg-emerald-500" },
};

/** Başka içerik alanlarının konu alanları (ör. "ana-yemek" → "Ana yemek"). */
const alanGorunumu = (alan: AlanAdi): AlanGorunumu =>
  ALANLAR[alan] ?? {
    ad: alan.charAt(0).toLocaleUpperCase("tr-TR") + alan.slice(1).replace(/-/g, " "),
    simge: "etiket",
    renk: "bg-vurgu/15 text-vurgu",
    cubuk: "bg-vurgu",
  };

const sayi = (n: number) => n.toLocaleString("tr-TR");
const oran = (n: number) => `%${n.toLocaleString("tr-TR", { maximumFractionDigits: 2 })}`;

function AlanEtiketi({ alan }: { alan?: AlanAdi }) {
  const a = alan ? alanGorunumu(alan) : undefined;
  return (
    <span className={`inline-flex w-fit items-center gap-1.5 rounded-full px-3 py-1 text-xs font-bold ${a?.renk ?? "bg-sirada text-metin"}`}>
      <Simge ad={a?.simge ?? "etiket"} className="h-3.5 w-3.5" />
      {a?.ad ?? "Genel"}
    </span>
  );
}

const OLCUMLER: [SimgeAdi, string, (g: AnalizGonderi) => string][] = [
  ["goz", "İzlenme", (g) => sayi(g.izlenme)],
  ["kisi", "Erişim", (g) => sayi(g.erisim)],
  ["kalp", "Beğeni", (g) => sayi(g.begeni)],
  ["sohbet", "Yorum", (g) => sayi(g.yorum)],
  ["yer_imi", "Kaydetme", (g) => sayi(g.kaydetme)],
  ["yayin", "Paylaşma", (g) => sayi(g.paylasim)],
];

function Gonderi({ g, enCok }: { g: AnalizGonderi; enCok: number }) {
  return (
    <li className="py-5 first:pt-0 last:pb-0">
      <div className="flex flex-wrap items-center gap-2">
        <AlanEtiketi alan={g.alan} />
        {g.one_cikan && (
          <span className="inline-flex items-center gap-1.5 rounded-full bg-ana px-3 py-1 text-xs font-bold text-ana-metin">
            <Simge ad="kivilcim" className="h-3.5 w-3.5" />
            Öne çıkan
          </span>
        )}
        {g.permalink && (
          <a href={g.permalink} target="_blank" rel="noreferrer" className="dokun ml-auto inline-flex items-center gap-1.5 text-sm font-semibold text-vurgu hover:underline">
            <Simge ad="disari" className="h-4 w-4" />
            Instagram
          </a>
        )}
      </div>
      <h3 className="mt-2 font-bold leading-snug">{g.baslik}</h3>
      <div className="mt-3 h-2.5 overflow-hidden rounded-full bg-sirada" aria-hidden>
        <div className={`h-full rounded-full ${g.alan ? alanGorunumu(g.alan).cubuk : "bg-vurgu"}`} style={{ width: `${Math.max(4, Math.round((g.izlenme / enCok) * 100))}%` }} />
      </div>
      <dl className="mt-3 grid grid-cols-3 gap-x-3 gap-y-3 sm:grid-cols-6">
        {OLCUMLER.map(([simge, ad, deger]) => (
          <div key={ad} className="min-w-0">
            <dt className="flex items-center gap-1.5 text-xs text-metin-ikincil">
              <Simge ad={simge} className="h-3.5 w-3.5 shrink-0 text-vurgu" />
              <span className="truncate">{ad}</span>
            </dt>
            <dd className="font-baslik text-lg font-bold tabular-nums">{deger(g)}</dd>
          </div>
        ))}
      </dl>
    </li>
  );
}

export default function AnalizSayfasi() {
  const [veri, setVeri] = useState<AnalizVerisi | null>(null);
  const [hata, setHata] = useState<string | null>(null);
  const [baslatiliyor, setBaslatiliyor] = useState(false);

  const yukle = useCallback(async () => {
    try {
      setVeri(await api<AnalizVerisi>("/api/analiz"));
      setHata(null);
    } catch (e: any) {
      setHata(e.message);
    }
  }, []);

  const suruyor = Boolean(veri?.aktif_analiz);
  const siradaAnaliz = veri?.aktif_analiz?.durum === "sirada";
  useEffect(() => {
    yukle();
    const t = setInterval(yukle, suruyor ? 4000 : 15_000);
    return () => clearInterval(t);
  }, [yukle, suruyor]);

  async function baslat() {
    setBaslatiliyor(true);
    try {
      await api("/api/calistir", { method: "POST", body: JSON.stringify({ tur: "analiz" }) });
      await yukle();
    } catch (e: any) {
      setHata(`Analiz başlatılamadı: ${e.message}`);
    } finally {
      setBaslatiliyor(false);
    }
  }

  const rapor = veri?.son_rapor;
  const alanlar = veri?.alan_ozeti.filter((a) => a.gonderi_sayisi > 0) ?? [];
  const enCok = Math.max(1, ...(veri?.gonderiler.map((g) => g.izlenme) ?? []));

  return (
    <div className="space-y-5">
      <Baslik
        simge="grafik"
        alt={veri?.istatistik_zamani && `İzlenmeler en son ${zaman(veri.istatistik_zamani)} alındı`}
        sag={
          <button type="button" onClick={baslat} disabled={baslatiliyor || suruyor} className={dugme} data-testid="analiz-guncelle">
            <Simge ad="yenile" className="h-4 w-4" />
            {siradaAnaliz ? "Sırada…" : suruyor ? "Güncelleniyor…" : baslatiliyor ? "Başlatılıyor…" : "İzlenmeleri güncelle"}
          </button>
        }
      >
        Analiz
      </Baslik>

      {hata && <Uyari tur="hata">{hata}</Uyari>}
      {siradaAnaliz && (
        <section className="kart flex flex-wrap items-center gap-3 p-4" data-testid="analiz-sirada">
          <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-sirada text-sirada-metin">
            <Simge ad="sira" className="h-4 w-4" />
          </span>
          <p className="min-w-0 flex-1 font-semibold">Güncelleme sırada. Şu an süren video üretimi bitince kendiliğinden başlar.</p>
          <Link href="/calistirmalar#uretim-sirasi" className="dokun font-semibold text-vurgu hover:underline">
            Sırayı gör
          </Link>
        </section>
      )}
      {suruyor && !siradaAnaliz && (
        <section className="kart flex flex-wrap items-center gap-3 p-4">
          <span className="nabiz h-3 w-3 shrink-0 rounded-full bg-canli" />
          <p className="min-w-0 flex-1 font-semibold">İzlenmeler alınıyor ve yorumlanıyor. Bitince bu ekran kendiliğinden yenilenir.</p>
          <Link href="/canli" className="dokun font-semibold text-vurgu hover:underline">
            Canlı izle
          </Link>
        </section>
      )}

      {veri && veri.gonderiler.length === 0 && (
        <BosKart simge="grafik" alt="Bir video paylaşıldıktan sonra izlenme sayıları burada görünür.">
          Henüz izlenme bilgisi yok
        </BosKart>
      )}

      {veri && veri.gonderiler.length > 0 && (
        <div className="grid grid-cols-3 gap-2 sm:gap-4">
          <IstatistikKarti ad="İzlenme" deger={sayi(veri.toplam.izlenme)} alt={`${veri.toplam.gonderi_sayisi} videoda toplam`} simge="goz" />
          <IstatistikKarti ad="Erişilen kişi" deger={sayi(veri.toplam.erisim)} simge="kisi" />
          <IstatistikKarti ad="Etkileşim" deger={sayi(veri.toplam.etkilesim)} alt={`Oranı ${oran(veri.toplam.etkilesim_orani)}`} simge="kalp" />
        </div>
      )}

      {rapor && rapor.konu_onerileri.length > 0 && (
        <section className={kart}>
          <KartBasligi simge="ampul" alt="Sıradaki videoların konusu seçilirken bunlara öncelik verilir.">
            Sıradaki video önerileri
          </KartBasligi>
          <KaydirmaliAlan etiket="Sıradaki video önerileri" boy="max-h-[min(26rem,50svh)]" className="mt-4">
            <div className="grid gap-3 md:grid-cols-3">
              {rapor.konu_onerileri.map((o, i) => (
                <div key={i} className="flex flex-col gap-2 rounded-2xl bg-yuzey-alt p-4">
                  <div className="flex flex-wrap items-center gap-2">
                    <AlanEtiketi alan={o.alan} />
                    {o.icerik_alani && (
                      <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-metin-ikincil">
                        <Simge ad="katman" className="h-3.5 w-3.5" />
                        {alanGorunumu(o.icerik_alani).ad}
                      </span>
                    )}
                  </div>
                  <h3 className="font-bold leading-snug">{o.oneri}</h3>
                  <p className="text-sm text-metin-ikincil">{o.gerekce}</p>
                </div>
              ))}
            </div>
          </KaydirmaliAlan>
        </section>
      )}

      {veri && (veri.gonderiler.length > 0 || rapor) && (
        <div className="grid items-start gap-5 lg:grid-cols-5">
          {veri.gonderiler.length > 0 && (
            <section className={`${kart} lg:col-span-3`}>
              <KartBasligi simge="video" alt={veri.gonderiler.length > 3 ? `${veri.gonderiler.length} video; liste kendi içinde kayar.` : undefined}>
                Paylaşılan videolar
              </KartBasligi>
              <KaydirmaliAlan etiket="Paylaşılan videolar" className="mt-5" testid="paylasilan-liste">
                <ul className="divide-y divide-cizgi">
                  {veri.gonderiler.map((g) => (
                    <Gonderi key={g.medya_id} g={g} enCok={enCok} />
                  ))}
                </ul>
              </KaydirmaliAlan>
            </section>
          )}
          <div className="space-y-5 lg:col-span-2">
            {rapor && (
              <section className={kart}>
                <KartBasligi simge="beyin" alt={zaman(rapor.rapor_zamani)}>
                  Analiz ajanının yorumu
                </KartBasligi>
                <p className="mt-4 text-sm leading-relaxed">{rapor.ozet}</p>
                {rapor.one_cikanlar.map((o) => (
                  <div key={o.medya_id} className="mt-4 rounded-2xl bg-yuzey-alt p-4">
                    <Bilgi simge="kivilcim" className="font-bold !text-metin">
                      {o.baslik ?? "Öne çıkan video"}
                    </Bilgi>
                    <p className="mt-1.5 text-sm text-metin-ikincil">{o.neden}</p>
                  </div>
                ))}
              </section>
            )}
            {alanlar.length > 1 && (
              <section className={kart}>
                <KartBasligi simge="hedef">Alanlara göre ortalama izlenme</KartBasligi>
                <ul className="mt-4 space-y-3">
                  {alanlar.map((a) => (
                    <li key={a.alan} className="flex items-center justify-between gap-3">
                      <AlanEtiketi alan={a.alan} />
                      <span className="text-sm text-metin-ikincil">{a.gonderi_sayisi} video</span>
                      <b className="ml-auto font-baslik text-lg tabular-nums">{sayi(a.ort_izlenme)}</b>
                    </li>
                  ))}
                </ul>
              </section>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
