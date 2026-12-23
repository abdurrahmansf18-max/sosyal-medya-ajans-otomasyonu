"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { api, Baslik, Bilgi, BosKart, dugme, ikincilDugme, kart, KartBasligi, Uyari, zaman } from "@/bilesenler/ortak";
import { Simge, type SimgeAdi } from "@/bilesenler/simgeler";
import type { HafizaGorunumu, HafizaKaydi, KayitTuru } from "@/lib/hafiza";

const TUR: Record<KayitTuru, { ad: string; simge: SimgeAdi }> = {
  hedef: { ad: "Hedef", simge: "hedef" },
  tercih: { ad: "Tercih", simge: "yer_imi" },
  ekip: { ad: "Ekip talebi", simge: "kisi" },
};

const ALAN_ADI: Record<string, string> = { matematik: "Matematik", robotik: "Robotik", bilim: "Bilim" };

const KONU_DURUMU: Record<string, string> = {
  bekliyor: "Onay bekliyor",
  onaylandi: "Onaylandı",
  reddedildi: "Reddedildi",
  yayinlandi: "Paylaşıldı",
  yayin_hatasi: "Paylaşılamadı",
};

/** "2026-12-21" → "21 Aralık". */
function gun(t: string): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(t)) return t;
  const d = new Date(`${t}T12:00:00Z`);
  const buYil = d.getUTCFullYear() === new Date().getFullYear();
  return d.toLocaleDateString("tr-TR", { day: "numeric", month: "long", ...(buYil ? {} : { year: "numeric" }), timeZone: "UTC" });
}

/** Yalnızca tarih olan ayrıntı (ör. "23 Aralık") durum etiketine eklenir; gerisi ayrı satırda. */
const yalnizTarih = (m?: string) => Boolean(m && /^\d{1,2} \S+( \d{4})?$/.test(m));

function ayrintiSatiri(k: HafizaKaydi): string | undefined {
  if (!k.durumAyrinti || yalnizTarih(k.durumAyrinti)) return undefined;
  if (k.durum === "Değiştirildi") {
    const t = /^(\d{1,2} \S+(?: \d{4})?): (.*)$/.exec(k.durumAyrinti);
    return t ? `Yerine geçen (${t[1]}): ${t[2]}` : `Yerine geçen: ${k.durumAyrinti}`;
  }
  return k.durumAyrinti;
}

function DurumEtiketi({ k }: { k: HafizaKaydi }) {
  const renk =
    k.durum === "Geçerli" || k.durum === "Uygulandı"
      ? "bg-tamam/15 text-metin"
      : k.durum.includes("sorulacak")
        ? "bg-amber-500/15 text-amber-900 dark:text-amber-200"
        : k.durum === "Ekibe iletildi" || k.durum === "Ekip ele aldı"
          ? "bg-vurgu/15 text-vurgu"
          : "bg-sirada text-metin-ikincil";
  return (
    <span className={`inline-flex w-fit shrink-0 items-center rounded-full px-2.5 py-0.5 text-xs font-bold ${renk}`}>
      {k.durum}
      {yalnizTarih(k.durumAyrinti) && ` · ${k.durumAyrinti}`}
    </span>
  );
}

/** Tek kayıt: metin, durumu, tarihi ve nereden geldiği. */
function Kayit({ k, turGoster = false, durumGoster = true }: { k: HafizaKaydi; turGoster?: boolean; durumGoster?: boolean }) {
  return (
    <li className="py-3.5 first:pt-0 last:pb-0" data-testid="hafiza-kaydi">
      <div className="flex flex-wrap items-start gap-x-3 gap-y-1.5">
        <p className="min-w-0 flex-1 basis-60 font-semibold leading-snug text-metin">{k.metin}</p>
        {durumGoster && <DurumEtiketi k={k} />}
      </div>
      {ayrintiSatiri(k) && <p className="mt-1 text-sm text-metin-ikincil">{ayrintiSatiri(k)}</p>}
      {k.neden && <p className="mt-1 text-sm text-metin-ikincil">Neden şefte yapılmadı: {k.neden}</p>}
      <div className="mt-1.5 flex flex-wrap gap-x-4 gap-y-1">
        {turGoster && <Bilgi simge={TUR[k.tur].simge}>{TUR[k.tur].ad}</Bilgi>}
        {k.tarih && <Bilgi simge="takvim">{gun(k.tarih)}</Bilgi>}
        {k.gecerlilik && <Bilgi simge="saat">Geçerlilik: {k.gecerlilik}</Bilgi>}
        {k.kaynak && (
          <Bilgi simge={k.kaynak.startsWith("Sohbet") ? "sohbet" : k.kaynak.startsWith("Video") ? "video" : "not"} className="max-w-full">
            {k.sohbet_id ? (
              <Link href={`/sohbet?id=${encodeURIComponent(k.sohbet_id)}`} className="dokun break-words underline decoration-cizgi underline-offset-2 hover:text-vurgu">
                {k.kaynak}
              </Link>
            ) : (
              <span className="break-words">{k.kaynak}</span>
            )}
          </Bilgi>
        )}
        {k.alanlar && <Bilgi simge="etiket">{k.alanlar}</Bilgi>}
        {k.arsivde && <Bilgi simge="katman">Arşivde</Bilgi>}
      </div>
    </li>
  );
}

function Liste({ kayitlar, bos, ...ozellik }: { kayitlar: HafizaKaydi[]; bos: string; turGoster?: boolean; durumGoster?: boolean }) {
  if (!kayitlar.length) return <p className="mt-4 text-sm text-metin-soluk">{bos}</p>;
  return (
    <ul className="mt-4 divide-y divide-cizgi">
      {kayitlar.map((k, i) => (
        <Kayit key={`${k.tur}-${k.tarih}-${k.metin}-${i}`} k={k} {...ozellik} />
      ))}
    </ul>
  );
}

/** Kapalı gelen kart: başlığa dokununca açılır. */
function Acilir({ simge, baslik, alt, testid, children }: { simge: SimgeAdi; baslik: string; alt: string; testid: string; children: React.ReactNode }) {
  return (
    <details className={`${kart} group`} data-testid={testid}>
      <summary className="dokun flex cursor-pointer list-none items-center gap-3 [&::-webkit-details-marker]:hidden">
        <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-vurgu/15 text-vurgu">
          <Simge ad={simge} className="h-5 w-5" />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block text-lg font-bold leading-tight text-metin">{baslik}</span>
          <span className="mt-0.5 block text-sm text-metin-soluk">{alt}</span>
        </span>
        <Simge ad="asagi" className="h-5 w-5 shrink-0 text-metin-ikincil transition group-open:rotate-180" />
      </summary>
      {children}
    </details>
  );
}

export default function HafizaSayfasi() {
  const [veri, setVeri] = useState<HafizaGorunumu | null>(null);
  const [hata, setHata] = useState<string | null>(null);

  const yukle = useCallback(async () => {
    try {
      setVeri(await api<HafizaGorunumu>("/api/hafiza"));
      setHata(null);
    } catch (e: any) {
      setHata(e.message);
    }
  }, []);

  useEffect(() => {
    void yukle();
    // Şefle konuşup dönünce güncel hâli görünsün.
    const odak = () => void yukle();
    window.addEventListener("focus", odak);
    return () => window.removeEventListener("focus", odak);
  }, [yukle]);

  const sefeSoyle = (
    <Link href="/sohbet" className={dugme}>
      <Simge ad="sohbet" className="h-4 w-4" />
      Şefe söyle
    </Link>
  );

  return (
    <div className="space-y-5">
      <Baslik
        simge="beyin"
        alt="Şefin senin isteklerin hakkında bildikleri. Eklemek, değiştirmek veya kaldırmak için şefe söyle: “bunu kaydet”, “artık şöyle olsun”, “bunu kaldır”."
        sag={sefeSoyle}
      >
        Hafıza
      </Baslik>

      {hata && <Uyari tur="hata">{hata}</Uyari>}

      {veri && !veri.mevcut && (
        <BosKart simge="beyin" alt="Şefle konuştukça ve videolara karar verdikçe burası dolar.">
          Hafıza henüz boş
        </BosKart>
      )}

      {veri?.mevcut && (
        <>
          {veri.sorulacaklar.length > 0 && (
            <section className={`${kart} border-l-4 border-l-amber`} aria-labelledby="sorulacak-baslik" data-testid="sorulacaklar">
              <KartBasligi
                simge="uyari"
                id="sorulacak-baslik"
                alt="Şef bunların kalıcı mı tek seferlik mi olduğundan emin değil ya da iki kayıt çelişiyor. Cevaplayana kadar uygulanmaz."
                sag={
                  <Link href="/sohbet" className={`${ikincilDugme} max-sm:hidden`}>
                    Sohbette cevapla
                  </Link>
                }
              >
                Sana sorulacaklar
              </KartBasligi>
              <Liste kayitlar={veri.sorulacaklar} bos="" turGoster />
              <Link href="/sohbet" className={`${ikincilDugme} mt-4 w-full sm:hidden`}>
                Sohbette cevapla
              </Link>
            </section>
          )}

          <div className="grid gap-5 lg:grid-cols-2">
            <section className={kart} aria-labelledby="hedef-baslik" data-testid="gecerli-hedefler">
              <KartBasligi simge="hedef" id="hedef-baslik" alt="Konu seçerken uyulan dönemsel istekler.">
                Geçerli hedefler
              </KartBasligi>
              <Liste kayitlar={veri.hedefler} bos="Şu an geçerli bir hedef yok." durumGoster={false} />
            </section>
            <section className={kart} aria-labelledby="tercih-baslik" data-testid="gecerli-tercihler">
              <KartBasligi simge="yer_imi" id="tercih-baslik" alt="Her videoda uyulan kalıcı istekler.">
                Geçerli tercihler
              </KartBasligi>
              <Liste kayitlar={veri.tercihler} bos="Şu an geçerli bir tercih yok." durumGoster={false} />
            </section>
          </div>

          <div className="grid gap-5 lg:grid-cols-2">
            <section className={kart} aria-labelledby="sohbet-baslik">
              <KartBasligi simge="sohbet" id="sohbet-baslik" alt="Konuşma bir süre sessiz kalınca şefin yazdığı özetler. Yeni konuşmada şef bunları bilir.">
                Son konuşmalar
              </KartBasligi>
              {veri.sohbetler.length === 0 ? (
                <p className="mt-4 text-sm text-metin-soluk">Henüz özetlenmiş bir konuşma yok.</p>
              ) : (
                <ul className="mt-4 divide-y divide-cizgi">
                  {veri.sohbetler.map((s) => (
                    <li key={s.sohbet_id} className="py-3.5 first:pt-0 last:pb-0">
                      <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
                        <Link href={`/sohbet?id=${encodeURIComponent(s.sohbet_id)}`} className="dokun font-semibold text-metin hover:text-vurgu hover:underline">
                          {s.baslik}
                        </Link>
                        <Bilgi simge="saat">{zaman(s.zaman)}</Bilgi>
                      </div>
                      <p className="mt-1 text-sm leading-relaxed text-metin-ikincil">{s.ozet}</p>
                    </li>
                  ))}
                </ul>
              )}
            </section>

            <section className={kart} aria-labelledby="ekip-baslik">
              <KartBasligi simge="kisi" id="ekip-baslik" alt="Şefin yapamadığı, ekibin karar vereceği istekler (yeni özellik, kural değişikliği).">
                Ekibe iletilenler
              </KartBasligi>
              <Liste kayitlar={veri.ekip} bos="Ekibe iletilen bir istek yok." />
            </section>
          </div>

          <section className={kart} aria-labelledby="konu-baslik">
            <KartBasligi simge="klaket" id="konu-baslik" alt="Şef aynı konuyu tekrar seçmemek için buna bakar.">
              İşlenen konular
            </KartBasligi>
            {veri.konular.toplam === 0 && <p className="mt-4 text-sm text-metin-soluk">Henüz işlenen konu yok.</p>}
            <div className={`mt-4 flex flex-wrap gap-2 ${veri.konular.toplam === 0 ? "hidden" : ""}`}>
              <span className="inline-flex items-center gap-1.5 rounded-full bg-ana px-3 py-1 text-sm font-bold text-ana-metin">Toplam {veri.konular.toplam}</span>
              {veri.konular.alanlar.map((a) => (
                <span key={a.alan} className="inline-flex items-center gap-1.5 rounded-full bg-sirada px-3 py-1 text-sm font-semibold text-metin">
                  {ALAN_ADI[a.alan] ?? a.alan} {a.sayi}
                </span>
              ))}
            </div>
            {veri.konular.son.length > 0 && (
              <ul className="mt-4 divide-y divide-cizgi">
                {veri.konular.son.map((k, i) => (
                  <li key={`${k.tarih}-${i}`} className="flex flex-wrap items-baseline gap-x-3 gap-y-1 py-2.5 first:pt-0 last:pb-0">
                    <span className="min-w-0 flex-1 basis-60 font-medium text-metin">{k.baslik}</span>
                    <span className="text-sm text-metin-ikincil">
                      {ALAN_ADI[k.alan] ?? k.alan} · {gun(k.tarih)}
                      {k.durum ? ` · ${KONU_DURUMU[k.durum] ?? k.durum}` : ""}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </section>

          {veri.onaylar.length > 0 && (
            <Acilir
              simge="tamam"
              baslik="Not yazmadan onayladıkların"
              alt={`Şef bunları tercih olarak uygulamaz, yalnızca kararı gördüğünü bilir. ${veri.onaylar.length} kayıt`}
              testid="onaylar"
            >
              <Liste kayitlar={veri.onaylar} bos="" durumGoster={false} />
            </Acilir>
          )}

          <Acilir
            simge="gecmis"
            baslik="Geçmiş"
            alt={`Değiştirilen, kaldırılan ve süresi dolan kayıtlar; artık uygulanmaz. ${veri.gecmis.length} kayıt`}
            testid="gecmis"
          >
            <Liste kayitlar={veri.gecmis} bos="Geçmişte kayıt yok." turGoster />
          </Acilir>
        </>
      )}
    </div>
  );
}
