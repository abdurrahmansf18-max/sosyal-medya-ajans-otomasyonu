"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import { api, Baslik, dugme, DurumRozeti, girdi, ikincilDugme, Ilerleme, kart, sure, TUR_ADI, TurEtiketi, Uyari, zaman } from "@/bilesenler/ortak";
import { Simge } from "@/bilesenler/simgeler";
import { tariheGoreGrupla } from "@/lib/liste";
import { gorunurCalistirmaDurumu, type CalistirmaDurumu } from "@/lib/tipler";

interface ListeYaniti {
  liste: CalistirmaDurumu[];
  calistirici: { erisilebilir: boolean; adres?: string; hata?: string };
}

type TurFiltre = "hepsi" | "icerik" | "yayin" | "analiz";
type DurumFiltre = "hepsi" | "tamamlandi" | "hata";

const GUN_SAYFA_BOYUTU = 7;
const GUN_ICI_LIMIT = 10;

function saatKisalt(iso?: string): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleTimeString("tr-TR", { timeZone: "Europe/Istanbul", hour: "2-digit", minute: "2-digit", second: "2-digit" });
}

export default function Calistirmalar() {
  const [veri, setVeri] = useState<ListeYaniti | null>(null);
  const [yukHata, setYukHata] = useState<string | null>(null);
  const [tur, setTur] = useState<"icerik" | "analiz">("icerik");
  const [not, setNot] = useState("");
  const [gonderiliyor, setGonderiliyor] = useState(false);
  const [sonuc, setSonuc] = useState<{ tur: "basari" | "hata"; metin: React.ReactNode } | null>(null);

  // Süzgeç, katlama ve gün sınırı
  const [turFiltre, setTurFiltre] = useState<TurFiltre>("hepsi");
  const [durumFiltre, setDurumFiltre] = useState<DurumFiltre>("hepsi");
  const [arama, setArama] = useState("");
  const [acikGunler, setAcikGunler] = useState<Record<string, boolean>>({});
  const [tumGunleriGoster, setTumGunleriGoster] = useState<Record<string, boolean>>({});
  const [gorunenGunSayisi, setGorunenGunSayisi] = useState(GUN_SAYFA_BOYUTU);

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
    setSonuc(null);
    try {
      const y = await api<{ calistirma_id: string }>("/api/calistir", {
        method: "POST",
        body: JSON.stringify({ tur, ...(not.trim() ? { not } : {}) }),
      });
      setSonuc({
        tur: "basari",
        metin: (
          <>
            Başlatıldı:{" "}
            <Link className="font-semibold underline" href={`/calistirmalar/${y.calistirma_id}`} data-testid="yeni-calistirma">
              {y.calistirma_id}
            </Link>{" "}
            ·{" "}
            <Link className="underline" href="/canli">
              Canlı izle
            </Link>
          </>
        ),
      });
      setNot("");
      yukle();
    } catch (e: any) {
      setSonuc({ tur: "hata", metin: <>Başlatılamadı: {e.message}</> });
    } finally {
      setGonderiliyor(false);
    }
  }

  const liste = veri?.liste ?? [];
  const erisilebilir = veri?.calistirici.erisilebilir;
  const aktifler = useMemo(() => liste.filter((c) => c.durum === "calisiyor"), [liste]);

  const suzulen = useMemo(() => {
    const q = arama.trim().toLowerCase();
    return liste.filter((c) => {
      if (turFiltre !== "hepsi" && c.tur !== turFiltre) return false;
      const gd = gorunurCalistirmaDurumu(c);
      if (durumFiltre === "hata" && gd !== "hata" && gd !== "yayin_hatasi") return false;
      if (durumFiltre === "tamamlandi" && !["tamamlandi", "yayinlandi", "onaylandi", "onay_bekliyor"].includes(gd)) return false;
      if (!q) return true;
      return (
        c.calistirma_id.toLowerCase().includes(q) ||
        (TUR_ADI[c.tur] ?? c.tur).toLowerCase().includes(q) ||
        gd.toLowerCase().includes(q) ||
        (c.video_id?.toLowerCase().includes(q) ?? false)
      );
    });
  }, [liste, turFiltre, durumFiltre, arama]);

  const gruplar = useMemo(() => tariheGoreGrupla(suzulen, (c) => c.baslangic), [suzulen]);
  const gorunenGruplar = gruplar.slice(0, gorunenGunSayisi);
  const kalanGunSayisi = Math.max(0, gruplar.length - gorunenGruplar.length);
  const filtreAktifMi = turFiltre !== "hepsi" || durumFiltre !== "hepsi" || arama.trim().length > 0;

  function grupAcikMi(gun: string, indeks: number, bugunMu: boolean): boolean {
    if (gun in acikGunler) return acikGunler[gun];
    if (filtreAktifMi) return true; // Süzgeç veya aramada eşleşen günler doğrudan açık gelsin
    return bugunMu || indeks === 0; // Varsayılan: Bugün (yoksa en güncel gün) açık, eski günler kapalı
  }

  function gunDegistir(gun: string, simdiAcik: boolean) {
    setAcikGunler((onceki) => ({ ...onceki, [gun]: !simdiAcik }));
  }

  function hepsiniAyarla(acik: boolean) {
    const yeni: Record<string, boolean> = {};
    for (const g of gorunenGruplar) yeni[g.gun] = acik;
    setAcikGunler(yeni);
  }

  const turSayisi = (t: TurFiltre) => (t === "hepsi" ? liste.length : liste.filter((c) => c.tur === t).length);

  return (
    <div className="space-y-5">
      <Baslik
        alt="Yeni içerik veya analiz başlat; geçmiş çalıştırmalar günlere göre katlanarak düzenli tutulur."
        sag={
          veri && (
            <span
              className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold ${
                erisilebilir
                  ? "bg-emerald-50 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300"
                  : "bg-rose-50 text-rose-700 dark:bg-rose-500/15 dark:text-rose-300"
              }`}
            >
              <span className={`h-2 w-2 rounded-full ${erisilebilir ? "bg-emerald-500" : "bg-rose-500"}`} />
              {erisilebilir ? "Hazır" : "Bağlantı yok"}
            </span>
          )
        }
      >
        Çalıştırmalar
      </Baslik>

      {veri && !erisilebilir && <Uyari tur="uyari">Çalıştırıcıya ulaşılamıyor; yeni çalıştırma başlatılamaz.</Uyari>}
      {yukHata && <Uyari tur="hata">{yukHata}</Uyari>}

      {/* Sade başlatma çubuğu */}
      <form onSubmit={calistir} className={kart}>
        <div className="flex flex-wrap items-center gap-3">
          <div className="yuzey-alt flex rounded-xl border p-1 max-sm:w-full">
            {(["icerik", "analiz"] as const).map((t) => (
              <label
                key={t}
                className={`dokun flex cursor-pointer items-center gap-1.5 rounded-lg px-3 py-1.5 text-sm font-semibold transition max-sm:flex-1 max-sm:justify-center ${
                  tur === t ? "bg-white text-lacivert shadow-xs dark:bg-slate-800" : "text-slate-500"
                }`}
              >
                <input type="radio" name="tur" value={t} checked={tur === t} onChange={() => setTur(t)} className="sr-only" />
                {TUR_ADI[t]}
              </label>
            ))}
          </div>

          <input
            name="not"
            value={not}
            onChange={(e) => setNot(e.target.value)}
            placeholder="Konu veya kısa not (isteğe bağlı)"
            className={`${girdi} min-w-52 flex-1 max-sm:basis-full`}
          />

          <button type="submit" className={`${dugme} max-sm:w-full`} disabled={gonderiliyor}>
            <Simge ad="calistir" className="h-4 w-4" />
            {gonderiliyor ? "Başlatılıyor…" : "Başlat"}
          </button>
        </div>
        {sonuc && <Uyari tur={sonuc.tur}>{sonuc.metin}</Uyari>}
      </form>

      {/* Aktif çalışan işler — her zaman en üstte sabit */}
      {aktifler.length > 0 && (
        <section className="space-y-2" aria-label="Aktif çalıştırmalar">
          {aktifler.map((c) => (
            <div
              key={c.calistirma_id}
              className="yuzey flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-amber/50 bg-amber/[0.06] px-5 py-3.5"
            >
              <div className="flex flex-wrap items-center gap-3">
                <span className="h-2.5 w-2.5 animate-pulse rounded-full bg-amber" />
                <Link href={`/calistirmalar/${c.calistirma_id}`} className="dokun font-mono text-sm font-bold text-lacivert hover:underline">
                  {c.calistirma_id}
                </Link>
                <TurEtiketi tur={c.tur} />
                <DurumRozeti durum="calisiyor" />
              </div>
              <div className="flex flex-wrap items-center gap-4 max-sm:w-full">
                <Ilerleme adimlar={c.adimlar} />
                <div className="flex items-center gap-2 max-sm:w-full max-sm:*:flex-1">
                  <Link href="/canli" className={ikincilDugme}>
                    Canlı Akış
                  </Link>
                  <Link href={`/calistirmalar/${c.calistirma_id}`} className={dugme}>
                    Ayrıntı
                  </Link>
                </div>
              </div>
            </div>
          ))}
        </section>
      )}

      {/* Süzgeç çubuğu */}
      {liste.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2 max-sm:w-full">
            <div className="serit flex flex-wrap gap-1.5" role="tablist" aria-label="Tür süzgeci">
              {(
                [
                  ["hepsi", "Tümü"],
                  ["icerik", "İçerik"],
                  ["yayin", "Yayın"],
                  ["analiz", "Analiz"],
                ] as [TurFiltre, string][]
              ).map(([deger, ad]) => (
                <button
                  key={deger}
                  type="button"
                  role="tab"
                  aria-selected={turFiltre === deger}
                  onClick={() => {
                    setTurFiltre(deger);
                    setGorunenGunSayisi(GUN_SAYFA_BOYUTU);
                  }}
                  className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-semibold transition ${
                    turFiltre === deger ? "border-lacivert bg-lacivert text-white" : "yuzey text-slate-600 hover:bg-slate-50"
                  }`}
                >
                  {ad}
                  <span className="opacity-70">{turSayisi(deger)}</span>
                </button>
              ))}
            </div>

            <div className="yuzey-alt flex rounded-full border p-0.5 text-xs max-sm:w-full max-sm:*:flex-1">
              {(
                [
                  ["hepsi", "Hepsi"],
                  ["tamamlandi", "Başarılı"],
                  ["hata", "Hatalı"],
                ] as [DurumFiltre, string][]
              ).map(([deger, ad]) => (
                <button
                  key={deger}
                  type="button"
                  onClick={() => {
                    setDurumFiltre(deger);
                    setGorunenGunSayisi(GUN_SAYFA_BOYUTU);
                  }}
                  className={`rounded-full px-2.5 py-0.5 font-semibold transition ${
                    durumFiltre === deger ? "bg-white text-slate-900 shadow-xs dark:bg-slate-800 dark:text-white" : "text-slate-500"
                  }`}
                >
                  {ad}
                </button>
              ))}
            </div>
          </div>

          <div className="flex flex-wrap-reverse items-center gap-2 max-sm:w-full">
            {gorunenGruplar.length > 1 && (
              <button
                type="button"
                onClick={() => {
                  const hepsiAcik = gorunenGruplar.every((g, i) => grupAcikMi(g.gun, i, g.bugunMu));
                  hepsiniAyarla(!hepsiAcik);
                }}
                className="text-xs font-semibold text-slate-500 hover:text-lacivert hover:underline"
              >
                {gorunenGruplar.every((g, i) => grupAcikMi(g.gun, i, g.bugunMu)) ? "Eski günleri daralt" : "Tüm günleri aç"}
              </button>
            )}
            <input
              value={arama}
              onChange={(e) => setArama(e.target.value)}
              placeholder="Kimlik veya durum ara…"
              className={`${girdi} w-full py-1.5 text-xs sm:w-52`}
            />
          </div>
        </div>
      )}

      {/* Tarihe göre gruplanmış çalıştırma listesi */}
      {veri && suzulen.length === 0 ? (
        <div className={`${kart} py-10 text-center text-sm text-slate-500`}>
          {liste.length === 0 ? "Henüz çalıştırma yok." : "Bu süzgece uyan çalıştırma bulunamadı."}
        </div>
      ) : (
        <div className="space-y-3" data-testid="calistirma-gruplari">
          {gorunenGruplar.map((grup, indeks) => {
            const acik = grupAcikMi(grup.gun, indeks, grup.bugunMu);
            const hataSayisi = grup.ogeler.filter((c) => {
              const d = gorunurCalistirmaDurumu(c);
              return d === "hata" || d === "yayin_hatasi";
            }).length;
            const aktifSayisi = grup.ogeler.filter((c) => c.durum === "calisiyor").length;
            const tamamSayisi = grup.ogeler.length - hataSayisi - aktifSayisi;
            const gosterilenOgeler = tumGunleriGoster[grup.gun] ? grup.ogeler : grup.ogeler.slice(0, GUN_ICI_LIMIT);
            const gizliOgeSayisi = grup.ogeler.length - gosterilenOgeler.length;

            return (
              <section key={grup.gun} className="yuzey overflow-hidden rounded-2xl border shadow-xs" data-testid={`gun-${grup.gun}`}>
                <button
                  type="button"
                  onClick={() => gunDegistir(grup.gun, acik)}
                  aria-expanded={acik}
                  className="yuzey-alt flex w-full flex-wrap items-center justify-between gap-2 px-5 py-3 text-left transition hover:bg-slate-100/70 dark:hover:bg-slate-800/60"
                >
                  <div className="flex items-center gap-2.5">
                    <Simge ad={acik ? "asagi" : "sag"} className="h-4 w-4 text-slate-400" />
                    <span className="text-sm font-bold text-slate-900">{grup.etiket}</span>
                    {grup.gun !== "tarihsiz" && <span className="font-mono text-xs text-slate-400">{grup.gun}</span>}
                  </div>
                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    <span className="rounded-full bg-slate-200/70 px-2.5 py-0.5 font-semibold text-slate-700 dark:bg-slate-800 dark:text-slate-300">
                      {grup.ogeler.length} çalıştırma
                    </span>
                    {aktifSayisi > 0 && (
                      <span className="rounded-full bg-amber/20 px-2 py-0.5 font-semibold text-amber-800 dark:text-amber">
                        {aktifSayisi} aktif
                      </span>
                    )}
                    {tamamSayisi > 0 && (
                      <span className="rounded-full bg-emerald-50 px-2 py-0.5 font-semibold text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300">
                        {tamamSayisi} tamam
                      </span>
                    )}
                    {hataSayisi > 0 && (
                      <span className="rounded-full bg-rose-50 px-2 py-0.5 font-semibold text-rose-700 dark:bg-rose-500/15 dark:text-rose-300">
                        {hataSayisi} hata
                      </span>
                    )}
                  </div>
                </button>

                {acik && (
                  <div className="border-t">
                    {/* Mobil kartlar */}
                    <div className="divide-y divide-slate-100 md:hidden dark:divide-slate-800">
                      {gosterilenOgeler.map((c) => (
                        <Link
                          key={c.calistirma_id}
                          href={`/calistirmalar/${c.calistirma_id}`}
                          className="block p-4"
                          data-testid={`kart-${c.calistirma_id}`}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-mono text-sm font-bold text-lacivert">{c.calistirma_id}</span>
                            <DurumRozeti durum={gorunurCalistirmaDurumu(c)} />
                          </div>
                          <div className="mt-2 flex items-center justify-between text-xs text-slate-500">
                            <TurEtiketi tur={c.tur} />
                            <span>{zaman(c.baslangic)}</span>
                          </div>
                          <div className="mt-2.5">
                            <Ilerleme adimlar={c.adimlar} genis />
                          </div>
                        </Link>
                      ))}
                    </div>

                    {/* Geniş ekran kompakt tablo */}
                    <table className="hidden w-full text-left text-sm md:table">
                      <thead className="border-b text-[11px] font-semibold uppercase tracking-wide text-slate-400">
                        <tr>
                          <th className="px-5 py-2.5">Kimlik</th>
                          <th className="px-3 py-2.5">Tür</th>
                          <th className="px-3 py-2.5">Durum</th>
                          <th className="px-3 py-2.5">İlerleme</th>
                          <th className="px-3 py-2.5">Süre</th>
                          <th className="px-5 py-2.5 text-right">Saat</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                        {gosterilenOgeler.map((c) => (
                          <tr
                            key={c.calistirma_id}
                            className="transition hover:bg-slate-50/70 dark:hover:bg-slate-800/40"
                            data-testid={`satir-${c.calistirma_id}`}
                          >
                            <td className="px-5 py-2.5 font-mono font-bold">
                              <Link className="text-lacivert hover:underline" href={`/calistirmalar/${c.calistirma_id}`}>
                                {c.calistirma_id}
                              </Link>
                            </td>
                            <td className="px-3 py-2.5">
                              <TurEtiketi tur={c.tur} />
                            </td>
                            <td className="px-3 py-2.5">
                              <DurumRozeti durum={gorunurCalistirmaDurumu(c)} />
                            </td>
                            <td className="px-3 py-2.5">
                              <Ilerleme adimlar={c.adimlar} />
                            </td>
                            <td className="px-3 py-2.5 font-mono text-xs text-slate-500">
                              {c.durum === "calisiyor" ? "sürüyor…" : sure(c.baslangic, c.bitis)}
                            </td>
                            <td className="px-5 py-2.5 text-right font-mono text-xs tabular-nums text-slate-500">
                              {saatKisalt(c.baslangic)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>

                    {gizliOgeSayisi > 0 && (
                      <div className="border-t px-5 py-2.5 text-center">
                        <button
                          type="button"
                          onClick={() => setTumGunleriGoster((o) => ({ ...o, [grup.gun]: true }))}
                          className="text-xs font-semibold text-lacivert hover:underline"
                        >
                          Bu gündeki diğer {gizliOgeSayisi} çalıştırmayı göster
                        </button>
                      </div>
                    )}
                  </div>
                )}
              </section>
            );
          })}

          {kalanGunSayisi > 0 && (
            <div className="pt-1 text-center">
              <button
                type="button"
                onClick={() => setGorunenGunSayisi((n) => n + GUN_SAYFA_BOYUTU)}
                className={ikincilDugme}
              >
                Daha eski günleri göster ({kalanGunSayisi} gün daha)
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
