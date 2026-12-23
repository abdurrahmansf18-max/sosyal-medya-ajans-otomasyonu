"use client";

import Link from "next/link";
import { Fragment, useCallback, useEffect, useState } from "react";
import { api, Baslik, Bilgi, BosKart, ikincilDugme, sure, Uyari, zaman } from "@/bilesenler/ortak";
import { Simge, type SimgeAdi } from "@/bilesenler/simgeler";
import { AKIS_TANITIMI, akisOzeti, grupDurumu, gruplara, kisaSure, type CalismaAyrintisi, type GrupKimligi } from "@/lib/akisOzeti";
import type { Akis, AkisCalismasi, AkislarYaniti, CalismaDurumu } from "@/lib/n8n";

/** Çalışmanın simgesi, yazı rengi, nokta rengi ve cümlesi. */
const CALISMA: Record<CalismaDurumu, { simge: SimgeAdi; yazi: string; nokta: string; cumle: string }> = {
  basarili: { simge: "tamam", yazi: "text-tamam", nokta: "bg-tamam", cumle: "sorunsuz bitti" },
  hatali: { simge: "uyari", yazi: "text-rose-600 dark:text-rose-400", nokta: "bg-rose-500", cumle: "hata verdi" },
  suruyor: { simge: "calistir", yazi: "text-canli-yazi", nokta: "bg-canli nabiz", cumle: "sürüyor" },
  durduruldu: { simge: "dur", yazi: "text-metin-soluk", nokta: "bg-metin-soluk/50", cumle: "durduruldu" },
};
const AKIS_SIMGESI: Record<string, SimgeAdi> = {
  UretimVeKurgu: "klaket",
  OnayaSunma: "onay",
  Yayin: "yayin",
  Istatistik: "grafik",
  AracIsi: "ayar",
  Zamanlama: "saat",
  AkisHatasi: "uyari",
  SaglikKontrolu: "kalkan",
  YayinTakvimi: "takvim",
};
const GRUP_SIMGESI: Record<GrupKimligi, SimgeAdi> = { uretim: "klaket", paylasim: "yayin", analiz: "grafik", arka: "ayar" };

export default function Akislar() {
  const [veri, setVeri] = useState<AkislarYaniti | null>(null);
  const [yukHata, setYukHata] = useState<string | null>(null);
  const [acik, setAcik] = useState<string | null>(null);

  const yukle = useCallback(async () => {
    try {
      setVeri(await api<AkislarYaniti>("/api/akislar"));
      setYukHata(null);
    } catch (e: any) {
      setYukHata(e.message);
    }
  }, []);

  useEffect(() => {
    yukle();
    const t = setInterval(yukle, 5_000);
    return () => clearInterval(t);
  }, [yukle]);

  const akislar = veri?.akislar ?? [];
  const ozet = akisOzeti(akislar);
  const gruplar = gruplara(akislar);
  const ac = (id: string) => setAcik((s) => (s === id ? null : id));

  return (
    <div className="space-y-6">
      <Baslik
        simge="akis"
        alt="Üretimi, paylaşımı ve analizi yürüten otomasyonlar"
        sag={
          veri && (
            <a className={ikincilDugme} href={veri.n8n.editor} target="_blank" rel="noreferrer">
              <Simge ad="disari" className="h-4 w-4" />
              n8n&apos;i aç
            </a>
          )
        }
      >
        n8n Akışları
      </Baslik>

      {yukHata && <Uyari tur="hata">{yukHata}</Uyari>}
      {veri && !veri.n8n.erisilebilir && (
        <Uyari tur="uyari">
          <span data-testid="n8n-uyari">
            n8n şu an çalışmıyor veya panel ona bağlanamıyor. Üretim ve paylaşım başlatılamaz.
            {veri.n8n.hata && <span className="mt-1 block text-metin-ikincil">{n8nSorunu(veri.n8n.hata)}</span>}
          </span>
        </Uyari>
      )}

      {veri && !veri.n8n.erisilebilir && (
        <BosKart simge="akis" alt="n8n açılınca akışlar, son çalışmaları ve adımları burada görünür.">
          Akışlar şu an okunamıyor
        </BosKart>
      )}

      {veri?.n8n.erisilebilir && (
        <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4" data-testid="akis-ozeti">
          <OzetKarti simge="sunucu" ad="n8n" deger="Çalışıyor" ton="tamam" />
          <OzetKarti simge="akis" ad="Açık akış" deger={`${ozet.acik} / ${ozet.toplam}`} />
          <OzetKarti
            simge="gecmis"
            ad="Son 24 saat"
            deger={`${ozet.gunluk} çalışma`}
            alt={ozet.gunlukHata ? `${ozet.gunlukHata} hata` : ozet.gunluk ? "hepsi sorunsuz" : undefined}
            ton={ozet.gunlukHata ? "hata" : undefined}
          />
          <OzetKarti
            simge="calistir"
            ad="Şu an çalışan"
            deger={ozet.suren.length === 1 ? ozet.suren[0] : ozet.suren.length ? `${ozet.suren.length} akış` : "Yok"}
            alt={ozet.suren.length > 1 ? ozet.suren.join(", ") : undefined}
            ton={ozet.suren.length ? "canli" : undefined}
            baglanti={ozet.suren.length ? { href: "/canli?gorunum=n8n", metin: "Canlı izle" } : undefined}
          />
        </div>
      )}

      {veri?.n8n.erisilebilir && akislar.length === 0 && <BosKart simge="akis">n8n&apos;de akış yok</BosKart>}

      {gruplar.map((g) => {
        const kartlar = (
          <ul className="grid gap-3 sm:gap-4 lg:grid-cols-2">
            {g.akislar.map((a) => (
              <AkisKarti key={a.id} a={a} acik={acik === a.id} ac={() => ac(a.id)} />
            ))}
          </ul>
        );
        if (g.id === "arka") {
          const d = grupDurumu(g.akislar);
          return (
            <details key={g.id} className="group/arka kart" data-testid="akis-grubu-arka" open={d.tur === "hata" || undefined}>
              <summary className="flex min-h-11 cursor-pointer list-none items-center gap-3 p-4 sm:p-5 [&::-webkit-details-marker]:hidden">
                <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-sirada text-metin-ikincil">
                  <Simge ad={GRUP_SIMGESI.arka} className="h-5 w-5" />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-lg font-bold leading-tight">
                    {g.ad} <span className="text-sm font-semibold text-metin-soluk">· {g.akislar.length} akış</span>
                  </span>
                  <span className="mt-0.5 flex items-center gap-1.5 text-sm text-metin-ikincil">
                    <i
                      className={`h-2 w-2 shrink-0 rounded-full ${d.tur === "hata" ? "bg-rose-500" : d.tur === "suruyor" ? "bg-canli nabiz" : d.tur === "tamam" ? "bg-tamam" : "bg-metin-soluk/50"}`}
                    />
                    <span className="min-w-0">{d.metin}</span>
                  </span>
                </span>
                <Simge ad="asagi" className="h-5 w-5 shrink-0 text-metin-soluk transition group-open/arka:rotate-180" />
              </summary>
              <div className="space-y-3 px-3 pb-3 sm:px-5 sm:pb-5">
                <p className="text-sm text-metin-ikincil">{g.aciklama}</p>
                {kartlar}
              </div>
            </details>
          );
        }
        return (
          <section key={g.id} aria-labelledby={`grup-${g.id}`} className="space-y-3" data-testid={`akis-grubu-${g.id}`}>
            <div className="flex items-center gap-3">
              <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-vurgu/15 text-vurgu">
                <Simge ad={GRUP_SIMGESI[g.id]} className="h-5 w-5" />
              </span>
              <div className="min-w-0">
                <h2 id={`grup-${g.id}`} className="text-lg font-bold leading-tight">
                  {g.ad}
                </h2>
                <p className="text-sm text-metin-ikincil">{g.aciklama}</p>
              </div>
            </div>
            {kartlar}
          </section>
        );
      })}
    </div>
  );
}

/** n8n'e ulaşılamama nedeni: düzeltmesi kullanıcıda olan (anahtar) olduğu gibi, gerisi sade cümleyle. */
function n8nSorunu(hata: string): string {
  if (/N8N_API_KEY|anahtar/i.test(hata)) return hata;
  if (/ulaşılamıyor/.test(hata)) return "n8n kapalı veya yeniden başlıyor olabilir.";
  return hata;
}

function OzetKarti({
  simge,
  ad,
  deger,
  alt,
  ton,
  baglanti,
}: {
  simge: SimgeAdi;
  ad: string;
  deger: string;
  alt?: string;
  ton?: "tamam" | "hata" | "canli";
  baglanti?: { href: string; metin: string };
}) {
  const renk = ton === "tamam" ? "bg-tamam/15 text-tamam" : ton === "hata" ? "bg-rose-500/15 text-rose-600 dark:text-rose-400" : ton === "canli" ? "bg-canli/15 text-canli-yazi" : "bg-vurgu/15 text-vurgu";
  return (
    <div className="kart flex min-w-0 items-center gap-3 p-3.5 sm:gap-4 sm:p-5">
      <span className={`relative grid h-10 w-10 shrink-0 place-items-center rounded-xl sm:h-12 sm:w-12 sm:rounded-2xl ${renk}`}>
        <Simge ad={simge} className="h-5 w-5 sm:h-6 sm:w-6" />
        {ton === "canli" && <i className="nabiz absolute -right-0.5 -top-0.5 h-2.5 w-2.5 rounded-full bg-canli" />}
      </span>
      <div className="min-w-0">
        <div className="text-xs font-semibold text-metin-ikincil sm:text-sm">{ad}</div>
        <div className="font-baslik text-base font-bold leading-tight sm:text-xl">{deger}</div>
        {alt && <div className="truncate text-xs text-metin-soluk sm:text-sm">{alt}</div>}
        {baglanti && (
          <Link href={baglanti.href} className="dokun mt-0.5 inline-flex items-center gap-1 text-sm font-semibold text-vurgu hover:underline">
            {baglanti.metin}
            <Simge ad="sag" className="h-3.5 w-3.5" />
          </Link>
        )}
      </div>
    </div>
  );
}

/** Son beş çalışma: soldan sağa eskiden yeniye; boş yerler halka. */
function Noktalar({ calismalar }: { calismalar: AkisCalismasi[] }) {
  const son = calismalar.slice(0, 5).reverse();
  return (
    <span className="flex items-center gap-1.5" aria-label={son.length ? `Son ${son.length} çalışma: ${son.map((c) => CALISMA[c.durum].cumle).join(", ")}` : "Henüz çalışmadı"} role="img" data-testid="akis-noktalari">
      {Array.from({ length: 5 - son.length }, (_, i) => (
        <i key={`b${i}`} className="h-3 w-3 rounded-full ring-1 ring-cizgi-koyu ring-inset" />
      ))}
      {son.map((c) => (
        <i key={c.id} title={`${zaman(c.baslangic)} ${CALISMA[c.durum].cumle}`} className={`h-3 w-3 rounded-full ${CALISMA[c.durum].nokta}`} />
      ))}
    </span>
  );
}

function AkisKarti({ a, acik, ac }: { a: Akis; acik: boolean; ac: () => void }) {
  const son = a.son_calismalar[0];
  const c = son ? CALISMA[son.durum] : undefined;
  const surer = son?.durum === "suruyor";
  const aciklama = AKIS_TANITIMI[a.id]?.aciklama ?? a.aciklama;
  return (
    <li className={`kart overflow-hidden ${acik ? "lg:col-span-2 ring-2 ring-one-cikan" : ""}`} data-testid="akis">
      <button
        type="button"
        onClick={ac}
        aria-expanded={acik}
        className="flex w-full items-start gap-3 p-4 text-left transition hover:bg-yuzey-uzeri/60 focus-visible:outline-3 focus-visible:-outline-offset-3 focus-visible:outline-one-cikan sm:gap-4 sm:p-5"
      >
        <span className={`relative grid h-11 w-11 shrink-0 place-items-center rounded-xl ${a.etkin ? "bg-vurgu/15 text-vurgu" : "bg-sirada text-metin-soluk"} ${surer ? "hale" : ""}`}>
          <Simge ad={AKIS_SIMGESI[a.id] ?? "akis"} className="h-5 w-5" />
        </span>
        <span className="min-w-0 flex-1">
          <span className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
            <span className="font-bold leading-snug">{a.ad}</span>
            <span className={`rounded-full px-2.5 py-0.5 text-xs font-bold ${a.etkin ? "bg-tamam text-tamam-metin" : "bg-sirada text-metin-ikincil"}`} data-testid="akis-etkin">
              {a.etkin ? "Açık" : "Kapalı"}
            </span>
            {surer && <span className="rounded-full bg-canli px-2.5 py-0.5 text-xs font-bold text-canli-metin">Çalışıyor</span>}
          </span>
          {aciklama && <span className={`mt-1 block text-sm text-metin-ikincil ${acik ? "" : "line-clamp-2"}`}>{aciklama}</span>}
          <span className="mt-2.5 flex flex-wrap items-center gap-x-4 gap-y-2">
            <Noktalar calismalar={a.son_calismalar} />
            {son && c ? (
              <span className="inline-flex items-center gap-1.5 text-sm text-metin-ikincil" data-testid="akis-calismasi">
                <Simge ad={c.simge} className={`h-4 w-4 shrink-0 ${c.yazi}`} />
                {zaman(son.baslangic)} {c.cumle}
              </span>
            ) : (
              <span className="text-sm text-metin-soluk">Henüz çalışmadı</span>
            )}
          </span>
        </span>
        <Simge ad="asagi" className={`mt-3 h-5 w-5 shrink-0 text-metin-soluk transition ${acik ? "rotate-180" : ""}`} />
      </button>
      {acik && <AkisAyrintisi a={a} />}
    </li>
  );
}

function AkisAyrintisi({ a }: { a: Akis }) {
  const [secili, setSecili] = useState<string | null>(a.son_calismalar[0]?.id ?? null);
  const calisma = a.son_calismalar.find((c) => c.id === secili) ?? a.son_calismalar[0];

  return (
    <div className="space-y-4 border-t border-cizgi px-4 pb-4 pt-4 sm:px-5 sm:pb-5" data-testid="akis-ayrintisi">
      <div className="flex flex-wrap gap-x-5 gap-y-1.5">
        <Bilgi simge="kisi">{AKIS_TANITIMI[a.id]?.baslatan ?? a.tetikleyici}</Bilgi>
        {a.zamanlama.length > 0 && (
          <Bilgi simge="saat">
            <span data-testid="akis-zamanlama">
              {a.zamanlama.map((z, i) => (
                <Fragment key={i}>
                  {i > 0 && " · "}
                  <span className="whitespace-nowrap">{z}</span>
                </Fragment>
              ))}
            </span>
          </Bilgi>
        )}
      </div>

      {a.son_calismalar.length > 0 ? (
        <div className="grid gap-4 lg:grid-cols-[minmax(0,17rem)_minmax(0,1fr)]">
          <div>
            <h3 className="mb-2 text-sm font-bold text-metin-ikincil">Son çalışmalar</h3>
            <ul className="space-y-1.5" role="list">
              {a.son_calismalar.map((c) => {
                const d = CALISMA[c.durum];
                const sec = calisma?.id === c.id;
                return (
                  <li key={c.id}>
                    <button
                      type="button"
                      aria-pressed={sec}
                      onClick={() => setSecili(c.id)}
                      className={`flex min-h-11 w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-sm transition ${sec ? "bg-one-cikan/15 ring-1 ring-one-cikan" : "bg-yuzey-uzeri/50 hover:bg-yuzey-uzeri"}`}
                      data-testid="calisma-secimi"
                    >
                      <i className={`h-2.5 w-2.5 shrink-0 rounded-full ${d.nokta}`} />
                      <span className="min-w-0 flex-1 font-semibold">{zaman(c.baslangic)}</span>
                      <span className={`shrink-0 tabular-nums ${c.durum === "basarili" ? "text-metin-ikincil" : d.yazi}`}>{c.durum === "suruyor" ? "sürüyor" : sure(c.baslangic, c.bitis)}</span>
                    </button>
                  </li>
                );
              })}
            </ul>
          </div>
          {calisma && <CalismaAdimlari key={calisma.id} c={calisma} />}
        </div>
      ) : (
        <p className="text-sm text-metin-soluk">Bu akış henüz çalışmadı.</p>
      )}

      <div className="flex flex-wrap gap-2">
        {a.son_calismalar.some((c) => c.durum === "suruyor") && (
          <Link href="/canli?gorunum=n8n" className={ikincilDugme}>
            <Simge ad="kivilcim" className="h-4 w-4" />
            Canlı Akış&apos;ta izle
          </Link>
        )}
        <a href={a.baglanti} target="_blank" rel="noreferrer" className={ikincilDugme} data-testid="akis-baglanti">
          <Simge ad="disari" className="h-4 w-4" />
          Akışı n8n&apos;de aç
        </a>
      </div>
    </div>
  );
}

/** Seçilen çalışmanın adımları: hangi kutu ne kadar sürdü, nerede hata verdi. */
function CalismaAdimlari({ c }: { c: AkisCalismasi }) {
  const [ayrinti, setAyrinti] = useState<CalismaAyrintisi | null>(null);
  const [hata, setHata] = useState(false);

  useEffect(() => {
    let iptal = false;
    const getir = () =>
      api<CalismaAyrintisi>(`/api/akislar/calisma?id=${encodeURIComponent(c.id)}`)
        .then((a) => !iptal && (setAyrinti(a), setHata(false)))
        .catch(() => !iptal && setHata(true));
    getir();
    // Süren çalışmanın adımları ilerledikçe yenilenir.
    const t = c.durum === "suruyor" ? setInterval(getir, 3_000) : undefined;
    return () => {
      iptal = true;
      clearInterval(t);
    };
  }, [c.id, c.durum]);

  const enUzun = Math.max(1, ...(ayrinti?.adimlar ?? []).map((a) => a.sure));
  return (
    <div className="min-w-0" data-testid="calisma-adimlari">
      <div className="mb-2 flex flex-wrap items-baseline justify-between gap-2">
        <h3 className="text-sm font-bold text-metin-ikincil">Adımlar</h3>
        <a href={c.baglanti} target="_blank" rel="noreferrer" className="dokun inline-flex items-center gap-1 text-sm font-semibold text-vurgu hover:underline">
          Bu çalışmayı n8n&apos;de aç
          <Simge ad="disari" className="h-3.5 w-3.5" />
        </a>
      </div>
      {ayrinti?.hata && (
        <div className="mb-3">
          <Uyari tur="hata">
            <span data-testid="calisma-hatasi">
              {ayrinti.hata.adim && <strong className="font-bold">{ayrinti.hata.adim}: </strong>}
              {ayrinti.hata.mesaj}
            </span>
            {ayrinti.hata.teknik && ayrinti.hata.teknik !== ayrinti.hata.mesaj && (
              <details className="mt-1.5 text-sm">
                <summary className="dokun cursor-pointer font-semibold">Teknik ayrıntı</summary>
                <p className="mt-1 break-words opacity-80">{ayrinti.hata.teknik}</p>
              </details>
            )}
          </Uyari>
        </div>
      )}
      {!ayrinti && !hata && <p className="text-sm text-metin-soluk">Adımlar yükleniyor…</p>}
      {!ayrinti && hata && <p className="text-sm text-metin-soluk">Adımlar n8n&apos;den alınamadı. Çalışmayı n8n&apos;de açarak bakabilirsiniz.</p>}
      {ayrinti && ayrinti.adimlar.length === 0 && <p className="text-sm text-metin-soluk">Bu çalışmada kayıtlı adım yok.</p>}
      {ayrinti && ayrinti.adimlar.length > 0 && (
        <ol className="space-y-1">
          {ayrinti.adimlar.map((s, i) => (
            <li key={s.ad} className="relative overflow-hidden rounded-lg px-3 py-2" data-testid="calisma-adimi">
              <i aria-hidden className={`absolute inset-y-0 left-0 ${s.durum === "hatali" ? "bg-rose-500/15" : "bg-vurgu/10"}`} style={{ width: `${Math.max(3, (s.sure / enUzun) * 100)}%` }} />
              <span className="relative flex items-center gap-2.5 text-sm">
                <span className="w-5 shrink-0 text-right text-xs font-semibold tabular-nums text-metin-soluk">{i + 1}</span>
                <Simge ad={s.durum === "hatali" ? "uyari" : "tamam"} className={`h-4 w-4 shrink-0 ${s.durum === "hatali" ? "text-rose-600 dark:text-rose-400" : "text-tamam"}`} />
                <span className="min-w-0 flex-1 truncate font-medium">{s.ad}</span>
                {s.kez > 1 && <span className="shrink-0 text-xs text-metin-soluk">{s.kez} kez</span>}
                <span className="shrink-0 tabular-nums text-metin-ikincil">{kisaSure(s.sure)}</span>
              </span>
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}
