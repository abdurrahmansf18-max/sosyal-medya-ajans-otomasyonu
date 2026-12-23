"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { HareketListesi, VideoMetni } from "@/bilesenler/canli/listeler";
import { useOlaylar, useUrun } from "@/bilesenler/canli/useCanli";
import { ADIM_ADI, api, Baslik, Bilgi, dugme, DurumRozeti, girdi, ikincilDugme, Ilerleme, kart, KartBasligi, sure, SuzgecDugmesi, tehlikeDugme, TUR_ADI, TUR_SIMGE, Uyari, zaman, zamanTam } from "@/bilesenler/ortak";
import { Simge } from "@/bilesenler/simgeler";
import { hareketleriKur, hazirSahneSayisi, sinirAyrintisi } from "@/lib/hareketler";
import { adimKaynaklari, kaynak, KAYNAK_RENGI, KAYNAK_TURU_ADI, type Kaynak, type KaynakTuru } from "@/lib/kaynak";
import { siraAdi, siraSaati } from "@/bilesenler/CalismaSirasi";
import { saatte } from "@/lib/liste";
import { bitmedi, CLAUDE_SINIRI, gorunurCalistirmaDurumu, KALITE_KONTROLU, type CalistirmaDurumu, type KuyrukDurumu, type Olay } from "@/lib/tipler";
import { KaliteKontrolu } from "@/bilesenler/KaliteKontrolu";

const KAYNAKLAR: KaynakTuru[] = ["sef", "alt_ajan", "n8n", "calistirici"];

function KaynakRozeti({ k }: { k: Kaynak }) {
  return <span className={`h-fit w-fit whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-semibold ring-1 ring-inset ${KAYNAK_RENGI[k.tur]}`}>{k.ad}</span>;
}

export default function CalistirmaAyrintisi() {
  const { id } = useParams<{ id: string }>();
  const [durum, setDurum] = useState<CalistirmaDurumu | null>(null);
  const [hata, setHata] = useState<string | null>(null);
  const [durduruluyor, setDurduruluyor] = useState(false);

  const calisiyor = durum?.durum === "calisiyor";
  const sirada = durum?.durum === "sirada";
  const bitti = durum !== null && !bitmedi(durum);
  const olaylar = useOlaylar(id);
  const urun = useUrun(id, calisiyor);
  const kuyruk = useKuyruk(sirada);
  const siraOgesi = kuyruk?.ogeler.find((o) => o.calistirma_id === id);
  const sinirda = durum?.hata?.kod === CLAUDE_SINIRI;
  const yenidenDeneme = useYenidenDeneme(id, sinirda);

  useEffect(() => {
    let iptal = false;
    const yukle = () =>
      api<CalistirmaDurumu>(`/api/calistirmalar/${encodeURIComponent(id)}`)
        .then((d) => !iptal && setDurum(d))
        .catch((e) => !iptal && setHata(e.message));
    yukle();
    // Biten iş yalnızca videonun onay veya paylaşım durumu değişince güncellenir.
    const t = setInterval(yukle, bitti ? 15_000 : 2000);
    return () => {
      iptal = true;
      clearInterval(t);
    };
  }, [id, bitti]);

  async function durdur() {
    setDurduruluyor(true);
    try {
      setDurum(await api<CalistirmaDurumu>(`/api/calistirmalar/${encodeURIComponent(id)}/iptal`, { method: "POST" }));
    } catch (e: any) {
      setHata(e.message);
    } finally {
      setDurduruluyor(false);
    }
  }

  const hareketler = useMemo(
    () =>
      durum
        ? hareketleriKur({ calistirma: durum, adimlar: durum.adimlar, olaylar, urun, hazirSahne: hazirSahneSayisi(urun, durum.adimlar, olaylar, true) })
        : [],
    [durum, olaylar, urun],
  );

  const gorunur = durum && gorunurCalistirmaDurumu(durum);
  const metinVar = Boolean(urun?.neden_secildi || urun?.sahneler.some((s) => s.metin));

  return (
    <div className="space-y-5">
      <Link className="dokun inline-flex items-center gap-1.5 text-sm font-semibold text-vurgu hover:underline" href="/calistirmalar">
        <Simge ad="ok" className="h-4 w-4" />
        Çalıştırmalar
      </Link>
      <Baslik
        simge={durum ? (TUR_SIMGE[durum.tur] ?? "klaket") : "klaket"}
        alt={durum && urun?.baslik && TUR_ADI[durum.tur]}
        sag={
          <>
            {calisiyor && (
              <>
                <Link className={dugme} href="/canli">
                  <Simge ad="kivilcim" className="h-4 w-4" />
                  Canlı izle
                </Link>
                <button type="button" onClick={durdur} disabled={durduruluyor} className={tehlikeDugme}>
                  <Simge ad="dur" className="h-4 w-4" />
                  {durduruluyor ? "Durduruluyor…" : "Durdur"}
                </button>
              </>
            )}
            {sirada && (
              <>
                <Link className={ikincilDugme} href="/calistirmalar#uretim-sirasi">
                  <Simge ad="sira" className="h-4 w-4" />
                  Sırayı gör
                </Link>
                <button type="button" onClick={durdur} disabled={durduruluyor} className={tehlikeDugme}>
                  <Simge ad="carpi" className="h-4 w-4" />
                  {durduruluyor ? "Çıkarılıyor…" : "Sıradan çıkar"}
                </button>
              </>
            )}
            {durum?.video_id &&
              (gorunur === "onay_bekliyor" ? (
                <Link className={dugme} href="/onay">
                  <Simge ad="onay" className="h-4 w-4" />
                  İncele ve onayla
                </Link>
              ) : (
                <Link className={ikincilDugme} href={`/gecmis?video=${encodeURIComponent(durum.video_id)}`}>
                  <Simge ad="video" className="h-4 w-4" />
                  Videoyu göster
                </Link>
              ))}
          </>
        }
      >
        {urun?.baslik ?? (sirada && siraOgesi ? siraAdi(siraOgesi).ad : durum ? TUR_ADI[durum.tur] : "Çalıştırma")}
      </Baslik>

      {hata && <Uyari tur="hata">{hata}</Uyari>}
      {durum?.hata &&
        (sinirda ? (
          <Uyari tur="uyari">
            <b>Claude kullanım sınırı doldu.</b> {sinirAyrintisi(durum.hata.mesaj)}
            {yenidenDeneme && (
              <Link href={`/calistirmalar/${encodeURIComponent(yenidenDeneme.calistirma_id)}`} className="mt-1.5 flex w-fit items-center gap-1 font-semibold underline-offset-2 hover:underline" data-testid="yeniden-deneme-baglantisi">
                <Simge ad="yenile" className="h-4 w-4" />
                Yeniden denemeyi aç ({YENIDEN_DENEME_HALI[gorunurCalistirmaDurumu(yenidenDeneme)] ?? "durumu gör"})
                <Simge ad="sag" className="h-3.5 w-3.5" />
              </Link>
            )}
          </Uyari>
        ) : gorunur === "iptal" ? (
          <Uyari tur="bilgi">
            <b>İptal edildi.</b> Sıradan çıkarıldı; hiç başlamadı.
          </Uyari>
        ) : durum.hata.kod === KALITE_KONTROLU ? (
          <Uyari tur="hata">
            <b>Kalite kontrolünden geçmedi.</b> Video onaya gönderilmedi. {durum.hata.mesaj}
          </Uyari>
        ) : gorunur === "durduruldu" ? (
          <Uyari tur="uyari">
            <b>Durduruldu.</b> {durum.hata.mesaj}
          </Uyari>
        ) : (
          <Uyari tur="hata">
            <b>İş yarıda kaldı.</b> {durum.hata.mesaj}
          </Uyari>
        ))}
      {durum?.yeniden_deneme && (
        <Uyari tur="bilgi">
          Bu, Claude kullanım sınırına takılan{" "}
          <Link href={`/calistirmalar/${encodeURIComponent(durum.yeniden_deneme.onceki)}`} className="font-semibold underline underline-offset-2">
            önceki denemenin
          </Link>{" "}
          kendiliğinden yeniden denemesidir; yalnızca bir kez denenir.
        </Uyari>
      )}

      {durum && gorunur && (
        <section className={`${kart} flex flex-wrap items-center gap-x-6 gap-y-3`}>
          <span data-testid="calistirma-durumu">
            <DurumRozeti durum={gorunur} />
          </span>
          {sirada ? (
            <>
              <Bilgi simge="takvim">Sıraya alındı: {siraSaati(durum.siraya_alinma ?? durum.baslangic)}</Bilgi>
              {siraOgesi && (
                <Bilgi simge="sira">{siraOgesi.sira === 1 ? "Sıradaki iş" : `Önünde ${siraOgesi.sira - 1} iş daha var`}</Bilgi>
              )}
              {durum.en_erken_baslama && Date.parse(durum.en_erken_baslama) > Date.now() ? (
                <Bilgi simge="saat">Başlama: {siraSaati(durum.en_erken_baslama)} (sınır açılınca)</Bilgi>
              ) : (
                siraOgesi?.tahmini_baslama && <Bilgi simge="saat">Tahmini başlama: {siraSaati(siraOgesi.tahmini_baslama)}</Bilgi>
              )}
            </>
          ) : gorunur === "iptal" ? (
            <>
              <Bilgi simge="takvim">Sıraya alındı: {zaman(durum.siraya_alinma ?? durum.baslangic)}</Bilgi>
              {durum.bitis && <Bilgi simge="carpi">Sıradan çıkarıldı: {zaman(durum.bitis)}</Bilgi>}
            </>
          ) : (
            <>
              <Bilgi simge="takvim">{zaman(durum.baslangic)}</Bilgi>
              {durum.siraya_alinma && (
                <Bilgi simge="sira">{sure(durum.siraya_alinma, durum.baslangic)} sırada bekledi</Bilgi>
              )}
              {durum.bitis && <Bilgi simge="saat">{sure(durum.baslangic, durum.bitis)} sürdü</Bilgi>}
              <div className="min-w-0 flex-[1_1_14rem]">
                <Ilerleme adimlar={durum.adimlar} genis />
              </div>
            </>
          )}
        </section>
      )}

      {sirada && (
        <Uyari tur="bilgi">
          {kuyruk?.bekleme && Date.parse(kuyruk.bekleme.acilis) > Date.now()
            ? `Claude kullanım sınırı doldu. Sınır ${saatte(kuyruk.bekleme.acilis)} açılıyor; bu iş o zaman sırası gelince kendiliğinden başlar. Bir şey yapmanız gerekmez.`
            : kuyruk?.bekletiliyor
            ? "Çalıştırıcı yeni açıldı; n8n hazır olunca sıradaki işler sırayla başlar."
            : "Bu video sırada bekliyor. Önceki iş bitince kendiliğinden başlar; sayfayı açık tutman gerekmez."}
        </Uyari>
      )}

      {durum && (
        <div className={`grid items-start gap-5 ${metinVar || urun?.video_url || urun?.kalite ? "lg:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)]" : ""}`}>
          <section className={kart}>
            <div className="mb-5">
              <KartBasligi simge="kivilcim">{bitti ? "Neler yapıldı?" : "Son hareketler"}</KartBasligi>
            </div>
            <HareketListesi liste={hareketler} />
          </section>
          {(metinVar || urun?.video_url || urun?.kalite) && (
            <div className="space-y-5">
              {urun?.video_url && (
                <section className={kart}>
                  <KartBasligi simge="video">Video</KartBasligi>
                  <video controls playsInline preload="metadata" src={`${urun.video_url}#t=0.001`} className="mx-auto mt-4 aspect-[9/16] max-h-[28rem] rounded-2xl bg-black" />
                </section>
              )}
              {urun?.kalite && (
                <section className={kart}>
                  <div className="mb-4">
                    <KartBasligi simge="kalkan">Kalite kontrolü</KartBasligi>
                  </div>
                  <KaliteKontrolu kalite={urun.kalite} />
                </section>
              )}
              {metinVar && (
                <section className={kart}>
                  <div className="mb-4">
                    <KartBasligi simge="kalem">Videonun metni</KartBasligi>
                  </div>
                  <VideoMetni urun={urun} />
                </section>
              )}
            </div>
          )}
        </div>
      )}

      {durum && <TeknikKayit durum={durum} olaylar={olaylar} />}
    </div>
  );
}

/** Hata ararken gereken ham kayıt: adımların çıktıları ve bütün olaylar. Kapalı gelir. */
function TeknikKayit({ durum, olaylar }: { durum: CalistirmaDurumu; olaylar: Olay[] }) {
  const [acik, setAcik] = useState(false);
  return (
    <details className="kart p-4 sm:p-5" onToggle={(e) => setAcik(e.currentTarget.open)} data-testid="teknik-kayit">
      <summary className="flex cursor-pointer list-none items-center gap-3">
        <KartBasligi simge="dosya" alt={`Sorun ararken kullanılır · ${durum.calistirma_id}`}>
          Teknik kayıt
        </KartBasligi>
        <Simge ad="asagi" className={`ml-auto h-5 w-5 shrink-0 text-metin-soluk transition ${acik ? "rotate-180" : ""}`} />
      </summary>
      {acik && <TeknikIcerik durum={durum} olaylar={olaylar} />}
    </details>
  );
}

function TeknikIcerik({ durum, olaylar }: { durum: CalistirmaDurumu; olaylar: Olay[] }) {
  const [suzgec, setSuzgec] = useState<KaynakTuru | "hepsi">("hepsi");
  const [arama, setArama] = useState("");
  const yurutenler = useMemo(() => adimKaynaklari(olaylar), [olaylar]);
  const gorunen = useMemo(() => {
    const q = arama.trim().toLocaleLowerCase("tr");
    return olaylar.filter((o) => (suzgec === "hepsi" || kaynak(o).tur === suzgec) && (!q || JSON.stringify(o).toLocaleLowerCase("tr").includes(q)));
  }, [olaylar, suzgec, arama]);

  return (
    <div className="mt-5 space-y-6">
      <ul className="divide-y divide-cizgi rounded-2xl bg-yuzey-alt px-4">
        {durum.adimlar.map((a) => (
          <li key={a.ad} className="flex flex-wrap items-center gap-x-4 gap-y-1.5 py-3 text-sm" data-testid={`adim-${a.ad}`}>
            <b className="w-28">{ADIM_ADI[a.ad] ?? a.ad}</b>
            <DurumRozeti durum={a.durum} />
            {yurutenler[a.ad] && <KaynakRozeti k={yurutenler[a.ad]} />}
            {a.baslangic && (
              <Bilgi simge="saat" className="tabular-nums">
                {zamanTam(a.baslangic)}
                {a.bitis && ` · ${sure(a.baslangic, a.bitis)}`}
              </Bilgi>
            )}
            {a.cikti && <code className="break-all text-xs text-metin-ikincil">{a.cikti}</code>}
            {a.hata && (
              <span className="basis-full break-words text-rose-700 dark:text-rose-300">
                {a.hata.kod}: {a.hata.mesaj}
              </span>
            )}
          </li>
        ))}
      </ul>

      <div>
        <div className="flex flex-wrap items-center gap-2">
          <div className="serit flex flex-wrap gap-2" role="group" aria-label="Olay kaynağı">
            {(["hepsi", ...KAYNAKLAR] as const).map((t) => (
              <SuzgecDugmesi key={t} secili={suzgec === t} onClick={() => setSuzgec(t)} data-testid={`suzgec-${t}`} sayi={t === "hepsi" ? olaylar.length : olaylar.filter((o) => kaynak(o).tur === t).length}>
                {t === "hepsi" ? "Hepsi" : KAYNAK_TURU_ADI[t]}
              </SuzgecDugmesi>
            ))}
          </div>
          <input type="search" value={arama} onChange={(e) => setArama(e.target.value)} aria-label="Olaylarda ara" placeholder="Olaylarda ara" className={`${girdi} w-full sm:ml-auto sm:w-56`} />
        </div>
        <ol className="mt-3 max-h-[34rem] divide-y divide-cizgi overflow-y-auto rounded-2xl bg-yuzey-alt px-4">
          {gorunen.map((o, i) => (
            <li key={i} className="py-3 text-sm" data-testid="olay">
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-metin-soluk">
                <span className="tabular-nums">{zamanTam(o.zaman)}</span>
                <KaynakRozeti k={kaynak(o)} />
                <span>
                  {o.tur}
                  {o.adim && ` · ${ADIM_ADI[o.adim] ?? o.adim}`}
                </span>
              </div>
              <p className="mt-1 whitespace-pre-wrap break-words">{o.mesaj}</p>
              {o.veri && Object.keys(o.veri).length > 0 && (
                <details className="mt-1">
                  <summary className="cursor-pointer text-xs font-semibold text-vurgu">Veri</summary>
                  <pre className="max-h-56 overflow-auto rounded-lg bg-zemin p-3 text-xs">{JSON.stringify(o.veri, null, 2)}</pre>
                </details>
              )}
            </li>
          ))}
          {gorunen.length === 0 && <li className="py-6 text-center text-metin-ikincil">Kayıt yok.</li>}
        </ol>
      </div>
    </div>
  );
}

const YENIDEN_DENEME_HALI: Record<string, string> = {
  sirada: "sırada", calisiyor: "şu an çalışıyor", onay_bekliyor: "video onay bekliyor", tamamlandi: "tamamlandı", hata: "o da yarıda kaldı",
};

/** Claude sınırına takılan çalıştırmanın kendiliğinden yeniden denemesi (varsa), durumuyla. */
function useYenidenDeneme(id: string, acik: boolean): CalistirmaDurumu | null {
  const [bulunan, setBulunan] = useState<CalistirmaDurumu | null>(null);
  useEffect(() => {
    if (!acik) return;
    let iptal = false;
    const yukle = () =>
      api<{ liste: CalistirmaDurumu[] }>("/api/calistirmalar")
        .then((r) => !iptal && setBulunan(r.liste.find((c) => c.yeniden_deneme?.onceki === id) ?? null))
        .catch(() => {});
    yukle();
    const t = setInterval(yukle, 10_000);
    return () => {
      iptal = true;
      clearInterval(t);
    };
  }, [id, acik]);
  return bulunan;
}

/** Sıradaki çalıştırmanın sıradaki yeri ve tahmini başlaması (yalnızca iş sıradayken sorulur). */
function useKuyruk(acik: boolean): KuyrukDurumu | null {
  const [kuyruk, setKuyruk] = useState<KuyrukDurumu | null>(null);
  useEffect(() => {
    if (!acik) return;
    let iptal = false;
    const yukle = () =>
      api<KuyrukDurumu>("/api/kuyruk")
        .then((k) => !iptal && setKuyruk(k))
        .catch(() => {});
    yukle();
    const t = setInterval(yukle, 5000);
    return () => {
      iptal = true;
      clearInterval(t);
    };
  }, [acik]);
  return kuyruk;
}
