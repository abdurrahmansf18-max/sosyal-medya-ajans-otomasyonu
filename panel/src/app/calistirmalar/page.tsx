"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import { CalismaSirasi, seritOgeleri, siraSaati } from "@/bilesenler/CalismaSirasi";
import { api, Baslik, Bilgi, BosKart, calistirmaAdi, dugme, DurumRozeti, girdi, ikincilDugme, kart, sure, SuzgecDugmesi, TUR_ADI, TUR_SIMGE, Uyari } from "@/bilesenler/ortak";
import { Simge, type SimgeAdi } from "@/bilesenler/simgeler";
import { saatte, tariheGoreGrupla } from "@/lib/liste";
import { bitmedi, gorunurCalistirmaDurumu, iptalEdildi, type CalistirmaDurumu, type KuyrukDurumu } from "@/lib/tipler";

interface ListeYaniti {
  liste: CalistirmaDurumu[];
  calistirici: { erisilebilir: boolean; hata?: string };
  kuyruk?: KuyrukDurumu;
}

type Suzgec = "hepsi" | "hatali" | CalistirmaDurumu["tur"];

const ACIK_GUN = 3;
const YENI_GUN = 7;

const hatali = (c: CalistirmaDurumu) => ["hata", "yayin_hatasi"].includes(gorunurCalistirmaDurumu(c));
const saat = (iso: string) => new Date(iso).toLocaleTimeString("tr-TR", { timeZone: "Europe/Istanbul", hour: "2-digit", minute: "2-digit" });

function Satir({ c }: { c: CalistirmaDurumu }) {
  const ad = calistirmaAdi(c);
  return (
    <li>
      <Link
        href={`/calistirmalar/${c.calistirma_id}`}
        className="flex items-center gap-3 px-4 py-3.5 transition hover:bg-yuzey-uzeri focus-visible:outline-3 focus-visible:-outline-offset-3 focus-visible:outline-one-cikan sm:gap-4 sm:px-5"
        data-testid={`satir-${c.calistirma_id}`}
      >
        <span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-vurgu/15 text-vurgu">
          <Simge ad={TUR_SIMGE[c.tur] ?? "calistir"} className="h-5 w-5" />
        </span>
        <span className="flex min-w-0 flex-1 flex-wrap items-center gap-x-4 gap-y-2">
          <span className="min-w-0 flex-[1_1_16rem]">
            <span className="block font-semibold leading-snug text-balance">{ad}</span>
            <span className="mt-1 flex flex-wrap gap-x-4 gap-y-0.5">
              {ad !== TUR_ADI[c.tur] && <span className="text-sm text-metin-soluk">{TUR_ADI[c.tur]}</span>}
              <Bilgi simge="saat">
                {saat(c.baslangic)}
                {c.bitis && (iptalEdildi(c) ? ", sıradan çıkarıldı" : `, ${sure(c.baslangic, c.bitis)} sürdü`)}
              </Bilgi>
            </span>
          </span>
          <DurumRozeti durum={gorunurCalistirmaDurumu(c)} />
        </span>
        <Simge ad="sag" className="h-5 w-5 shrink-0 text-metin-soluk" />
      </Link>
    </li>
  );
}

export default function Calistirmalar() {
  const [veri, setVeri] = useState<ListeYaniti | null>(null);
  const [yukHata, setYukHata] = useState<string | null>(null);
  const [tur, setTur] = useState<"icerik" | "analiz">("icerik");
  const [not, setNot] = useState("");
  const [gonderiliyor, setGonderiliyor] = useState(false);
  const [hata, setHata] = useState<string | null>(null);
  const [eklendi, setEklendi] = useState<{ sira: number; tahmini?: string; sinir?: string } | null>(null);
  const [suzgec, setSuzgec] = useState<Suzgec>("hepsi");
  const [gunDurumu, setGunDurumu] = useState<Record<string, boolean>>({});
  const [gunSayisi, setGunSayisi] = useState(YENI_GUN);

  const yukle = useCallback(async () => {
    try {
      setVeri(await api<ListeYaniti>("/api/calistirmalar"));
      setYukHata(null);
    } catch (e: any) {
      setYukHata(e.message);
    }
  }, []);

  useEffect(() => {
    yukle();
    const t = setInterval(yukle, 3000);
    return () => clearInterval(t);
  }, [yukle]);

  async function calistir(e: React.FormEvent) {
    e.preventDefault();
    setGonderiliyor(true);
    setHata(null);
    setEklendi(null);
    try {
      const y = await api<{ calistirma_id: string; sira?: number; en_erken_baslama?: string }>("/api/calistir", { method: "POST", body: JSON.stringify({ tur, ...(not.trim() ? { not: not.trim() } : {}) }) });
      setNot("");
      const v = await api<ListeYaniti>("/api/calistirmalar").catch(() => null);
      if (v) setVeri(v);
      setEklendi({ sira: y.sira ?? 0, tahmini: v?.kuyruk?.ogeler.find((o) => o.calistirma_id === y.calistirma_id)?.tahmini_baslama, sinir: y.en_erken_baslama });
    } catch (e: any) {
      setHata(`Başlatılamadı: ${e.message}`);
    } finally {
      setGonderiliyor(false);
    }
  }

  const { bitenler } = useMemo(() => {
    const liste = veri?.liste ?? [];
    return { bitenler: liste.filter((c) => !bitmedi(c)) };
  }, [veri]);
  const uretimSirasi = seritOgeleri(veri?.kuyruk);
  // Yeni içerik/analiz işi, şeritte iş varsa sıraya girer.
  const sinirBeklemesi = veri?.kuyruk?.bekleme?.serit === "uretim" && Date.parse(veri.kuyruk.bekleme.acilis) > Date.now() ? veri.kuyruk.bekleme : undefined;
  const mesgulSerit = uretimSirasi.yuruyen !== null || uretimSirasi.sirada.length > 0 || sinirBeklemesi !== undefined;
  const gruplar = useMemo(
    () => tariheGoreGrupla(bitenler.filter((c) => suzgec === "hepsi" || (suzgec === "hatali" ? hatali(c) : c.tur === suzgec)), (c) => c.baslangic),
    [bitenler, suzgec],
  );

  const turler = (["icerik", "yayin", "analiz"] as const).filter((t) => bitenler.some((c) => c.tur === t));
  const hataSayisi = bitenler.filter(hatali).length;
  const suzgecler: [Suzgec, string, SimgeAdi | undefined, number][] = [
    ["hepsi", "Tümü", undefined, bitenler.length],
    ...(turler.length > 1 ? turler.map((t): [Suzgec, string, SimgeAdi, number] => [t, TUR_ADI[t], TUR_SIMGE[t], bitenler.filter((c) => c.tur === t).length]) : []),
    ...(hataSayisi > 0 ? [["hatali", "Hatalı", "uyari", hataSayisi] as [Suzgec, string, SimgeAdi, number]] : []),
  ];

  return (
    <div className="space-y-5">
      <Baslik simge="calistir">Çalıştırmalar</Baslik>

      {veri && !veri.calistirici.erisilebilir && <Uyari tur="uyari">Üretim servisi çalışmıyor; şu an yeni bir iş başlatılamaz.</Uyari>}
      {yukHata && <Uyari tur="hata">{yukHata}</Uyari>}

      <form onSubmit={calistir} className={`${kart} flex flex-wrap items-center gap-3`}>
        <div className="flex rounded-xl bg-yuzey-alt p-1 max-sm:w-full" role="radiogroup" aria-label="Yapılacak iş">
          {(["icerik", "analiz"] as const).map((t) => (
            <label
              key={t}
              className={`dokun flex min-h-10 cursor-pointer items-center justify-center gap-2 rounded-lg px-4 text-sm font-semibold transition has-focus-visible:outline-3 has-focus-visible:outline-one-cikan max-sm:flex-1 max-sm:px-2 ${
                tur === t ? "bg-one-cikan text-one-cikan-metin" : "text-metin-ikincil hover:text-metin"
              }`}
            >
              <input type="radio" name="tur" value={t} checked={tur === t} onChange={() => setTur(t)} className="sr-only" />
              <Simge ad={TUR_SIMGE[t]} className="h-4 w-4 shrink-0" />
              {TUR_ADI[t]}
            </label>
          ))}
        </div>
        {tur === "icerik" && (
          <input
            name="not"
            value={not}
            onChange={(e) => setNot(e.target.value)}
            aria-label="Konu veya kısa not"
            placeholder="Konu veya kısa not (isteğe bağlı)"
            className={`${girdi} min-h-11 min-w-52 flex-1 max-sm:basis-full`}
          />
        )}
        <button type="submit" className={`${dugme} ml-auto min-h-11 max-sm:w-full`} disabled={gonderiliyor} data-testid="baslat">
          <Simge ad={mesgulSerit ? "sira" : "calistir"} className="h-4 w-4" />
          {gonderiliyor ? (mesgulSerit ? "Ekleniyor…" : "Başlatılıyor…") : mesgulSerit ? "Sıraya ekle" : "Başlat"}
        </button>
        {mesgulSerit && !gonderiliyor && (
          <p className="basis-full text-sm text-metin-soluk">
            {sinirBeklemesi
              ? `Claude kullanım sınırı dolu; yeni iş sıraya girer ve sınır ${saatte(sinirBeklemesi.acilis)} açılınca sırası gelince başlar.`
              : "Şu an bir iş sürüyor; yenisi sıraya girer ve önceki bitince kendiliğinden başlar."}
          </p>
        )}
      </form>
      {hata && <Uyari tur="hata">{hata}</Uyari>}
      {eklendi && (
        <Uyari tur="basari">
          {eklendi.sinir ? (
            <>
              <b>Sıraya alındı.</b> {eklendi.sira > 0 ? `Önünde ${eklendi.sira} iş var. ` : ""}Claude kullanım sınırı dolu; en erken {saatte(eklendi.sinir)} başlar.
            </>
          ) : eklendi.sira > 0 ? (
            <>
              <b>Sıraya alındı.</b> Önünde {eklendi.sira} iş var{eklendi.tahmini ? `; tahmini başlama ${siraSaati(eklendi.tahmini)}` : ""}.
            </>
          ) : (
            <>
              <b>Başladı.</b>{" "}
              <Link href="/canli" className="font-semibold underline">
                Canlı izle
              </Link>
            </>
          )}
        </Uyari>
      )}

      <CalismaSirasi kuyruk={veri?.kuyruk} liste={veri?.liste ?? []} yenile={yukle} />

      {suzgecler.length > 2 && (
        <div className="serit flex flex-wrap gap-2" role="group" aria-label="Çalıştırmaları süz">
          {suzgecler.map(([deger, ad, simge, sayi]) => (
            <SuzgecDugmesi key={deger} simge={simge} secili={suzgec === deger} sayi={sayi} onClick={() => setSuzgec(deger)}>
              {ad}
            </SuzgecDugmesi>
          ))}
        </div>
      )}

      {veri && gruplar.length === 0 && (
        <BosKart simge="gecmis">{bitenler.length === 0 ? "Henüz bitmiş bir iş yok" : "Bu seçime uyan iş yok"}</BosKart>
      )}

      <div className="space-y-4" data-testid="calistirma-gruplari">
        {gruplar.slice(0, gunSayisi).map((g, i) => {
          const acik = gunDurumu[g.gun] ?? i < ACIK_GUN;
          const hatalar = g.ogeler.filter(hatali).length;
          return (
            <section key={g.gun} className="kart overflow-hidden" data-testid={`gun-${g.gun}`}>
              <h2>
                <button
                  type="button"
                  onClick={() => setGunDurumu((o) => ({ ...o, [g.gun]: !acik }))}
                  aria-expanded={acik}
                  className="flex w-full items-center gap-3 px-4 py-3.5 text-left sm:px-5"
                >
                  <Simge ad="takvim" className="h-5 w-5 text-vurgu" />
                  <span className="text-lg font-bold">{g.etiket}</span>
                  <span className="ml-auto flex items-center gap-3 font-sans text-sm font-semibold text-metin-ikincil">
                    {hatalar > 0 && suzgec !== "hatali" && (
                      <span className="flex items-center gap-1.5 text-rose-700 dark:text-rose-300">
                        <Simge ad="uyari" className="h-4 w-4" />
                        {hatalar} hatalı
                      </span>
                    )}
                    {g.ogeler.length} iş
                    <Simge ad="asagi" className={`h-4 w-4 transition ${acik ? "rotate-180" : ""}`} />
                  </span>
                </button>
              </h2>
              {acik && (
                <ul className="divide-y divide-cizgi border-t border-cizgi">
                  {g.ogeler.map((c) => (
                    <Satir key={c.calistirma_id} c={c} />
                  ))}
                </ul>
              )}
            </section>
          );
        })}
        {gruplar.length > gunSayisi && (
          <button type="button" onClick={() => setGunSayisi((n) => n + YENI_GUN)} className={`${ikincilDugme} w-full`}>
            <Simge ad="asagi" className="h-4 w-4" />
            Daha eski günleri göster
          </button>
        )}
      </div>
    </div>
  );
}
