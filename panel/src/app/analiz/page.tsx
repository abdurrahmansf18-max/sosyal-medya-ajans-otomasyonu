"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { api, Baslik, dugme, ikincilDugme, IstatistikKarti, kart, Uyari, zaman } from "@/bilesenler/ortak";
import { Simge } from "@/bilesenler/simgeler";
import type { AlanAdi, AnalizVerisi } from "@/lib/analiz";

const ALAN_META: Record<AlanAdi, { ad: string; rozet: string; cubuk: string }> = {
  matematik: {
    ad: "Matematik",
    rozet: "bg-sky-50 text-sky-800 ring-sky-200 dark:bg-sky-500/15 dark:text-sky-300 dark:ring-sky-500/30",
    cubuk: "bg-sky-500",
  },
  robotik: {
    ad: "Robotik",
    rozet: "bg-violet-50 text-violet-800 ring-violet-200 dark:bg-violet-500/15 dark:text-violet-300 dark:ring-violet-500/30",
    cubuk: "bg-violet-500",
  },
  bilim: {
    ad: "Bilim",
    rozet: "bg-emerald-50 text-emerald-800 ring-emerald-200 dark:bg-emerald-500/15 dark:text-emerald-300 dark:ring-emerald-500/30",
    cubuk: "bg-emerald-500",
  },
};

function AlanEtiketi({ alan }: { alan?: AlanAdi }) {
  if (!alan) {
    return (
      <span className="inline-flex items-center rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-semibold text-slate-600 dark:bg-slate-800 dark:text-slate-300">
        Genel
      </span>
    );
  }
  const m = ALAN_META[alan];
  return (
    <span className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-[11px] font-semibold ring-1 ring-inset ${m.rozet}`}>
      {m.ad}
    </span>
  );
}

function sayiBicim(n: number): string {
  return n.toLocaleString("tr-TR");
}

function oranBicim(n: number): string {
  return `%${n.toLocaleString("tr-TR", { maximumFractionDigits: 2 })}`;
}

export default function AnalizSayfasi() {
  const [veri, setVeri] = useState<AnalizVerisi | null>(null);
  const [hata, setHata] = useState<string | null>(null);
  const [baslatiliyor, setBaslatiliyor] = useState(false);
  const [bildirim, setBildirim] = useState<{ tur: "basari" | "hata"; metin: React.ReactNode } | null>(null);

  const yukle = useCallback(async () => {
    try {
      setVeri(await api<AnalizVerisi>("/api/analiz"));
      setHata(null);
    } catch (e: any) {
      setHata(e.message);
    }
  }, []);

  const aktifMi = Boolean(veri?.aktif_analiz);

  useEffect(() => {
    yukle();
    const aralik = aktifMi ? 4000 : 15000;
    const t = setInterval(yukle, aralik);
    return () => clearInterval(t);
  }, [yukle, aktifMi]);

  async function analizBaslat() {
    setBaslatiliyor(true);
    setBildirim(null);
    try {
      const y = await api<{ calistirma_id: string }>("/api/calistir", {
        method: "POST",
        body: JSON.stringify({ tur: "analiz" }),
      });
      setBildirim({
        tur: "basari",
        metin: (
          <>
            Canlı analiz başlatıldı (
            <Link href={`/calistirmalar/${y.calistirma_id}`} className="font-semibold underline">
              {y.calistirma_id}
            </Link>
            ). Tamamlandığında bu ekran ve ajanların okuduğu rapor otomatik güncellenir.
          </>
        ),
      });
      await yukle();
    } catch (e: any) {
      setBildirim({ tur: "hata", metin: <>Analiz başlatılamadı: {e.message}</> });
    } finally {
      setBaslatiliyor(false);
    }
  }

  const maxIzlenme = Math.max(...(veri?.gonderiler.map((g) => g.izlenme) ?? [1]), 1);
  const sonRapor = veri?.son_rapor ?? null;

  return (
    <div className="space-y-6">
      <Baslik
        alt="Paylaşılan Instagram Reels performans verileri ve analiz ajanının sonraki video için ürettiği öneriler. Ajanlar her içerik üretiminde bu raporu otomatik okur."
        sag={
          <>
            <button type="button" onClick={yukle} className={ikincilDugme}>
              <Simge ad="yenile" className="h-4 w-4" />
              Yenile
            </button>
            <button
              type="button"
              onClick={analizBaslat}
              disabled={baslatiliyor || aktifMi}
              className={dugme}
              data-testid="analiz-guncelle"
            >
              <Simge ad="grafik" className="h-4 w-4" />
              {aktifMi ? "Analiz sürüyor…" : baslatiliyor ? "Başlatılıyor…" : "Analizi Güncelle"}
            </button>
          </>
        }
      >
        Analiz
      </Baslik>

      {hata && <Uyari tur="hata">{hata}</Uyari>}
      {bildirim && <Uyari tur={bildirim.tur}>{bildirim.metin}</Uyari>}

      {veri?.aktif_analiz && (
        <div className="yuzey flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-amber/40 bg-amber/[0.06] px-5 py-3.5 text-sm">
          <div className="flex items-center gap-3">
            <span className="h-2.5 w-2.5 animate-pulse rounded-full bg-amber" />
            <span className="font-semibold text-slate-800">
              Canlı analiz çalışıyor — Instagram istatistikleri çekilip yeni rapor hazırlanıyor…
            </span>
          </div>
          <Link href={`/calistirmalar/${veri.aktif_analiz.calistirma_id}`} className="dokun text-xs font-semibold text-lacivert underline">
            Çalıştırmayı izle →
          </Link>
        </div>
      )}

      {/* 4 sade performans kartı */}
      <div className="grid gap-3 sm:grid-cols-2 sm:gap-4 lg:grid-cols-4">
        <IstatistikKarti
          ad="Toplam İzlenme"
          deger={veri ? sayiBicim(veri.toplam.izlenme) : "—"}
          alt={veri ? `${veri.toplam.gonderi_sayisi} paylaşılan Reels` : undefined}
          simge="goz"
          renk="bg-sky-50 text-sky-600 dark:bg-sky-500/15 dark:text-sky-300"
        />
        <IstatistikKarti
          ad="Toplam Erişim"
          deger={veri ? sayiBicim(veri.toplam.erisim) : "—"}
          alt="Instagram benzersiz erişim"
          simge="kisi"
          renk="bg-violet-50 text-violet-600 dark:bg-violet-500/15 dark:text-violet-300"
        />
        <IstatistikKarti
          ad="Etkileşim"
          deger={veri ? sayiBicim(veri.toplam.etkilesim) : "—"}
          alt={
            veri
              ? `${oranBicim(veri.toplam.etkilesim_orani)} · ${veri.toplam.begeni} beğeni · ${veri.toplam.kaydetme} kaydetme`
              : undefined
          }
          simge="kivilcim"
          renk="bg-amber-50 text-amber-700 dark:bg-amber-500/15 dark:text-amber-300"
        />
        <IstatistikKarti
          ad="Ajan Erişimi"
          deger={sonRapor ? "Güncel" : "Bekliyor"}
          alt={sonRapor ? `Dönem: ${sonRapor.donem}` : "İlk analiz raporu bekleniyor"}
          simge="beyin"
          renk="bg-emerald-50 text-emerald-600 dark:bg-emerald-500/15 dark:text-emerald-300"
        />
      </div>

      {/* Ana içerik: Videoların performansı + Analiz ajanı yorumu */}
      <div className="grid gap-6 lg:grid-cols-5">
        {/* Sol: Paylaşılan videolar */}
        <section className={`${kart} lg:col-span-3`}>
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-bold text-slate-900">Paylaşılan Reels Performansı</h2>
              <p className="text-xs text-slate-500">
                {veri?.istatistik_zamani ? `Son çekim: ${zaman(veri.istatistik_zamani)}` : "Instagram Graph API verisi"}
              </p>
            </div>
            <Link href="/gecmis" className="dokun text-xs font-semibold text-lacivert hover:underline">
              Tüm videolar →
            </Link>
          </div>

          {!veri ? (
            <div className="py-10 text-center text-sm text-slate-400">Yükleniyor…</div>
          ) : veri.gonderiler.length === 0 ? (
            <div className="py-10 text-center text-sm text-slate-500">
              Henüz istatistik çekilmiş paylaşılan video yok.{" "}
              <button type="button" onClick={analizBaslat} className="font-semibold text-lacivert underline">
                Analizi şimdi başlat
              </button>
            </div>
          ) : (
            <ul className="divide-y divide-slate-100 dark:divide-slate-800">
              {veri.gonderiler.map((g) => {
                const yuzde = Math.max(6, Math.round((g.izlenme / maxIzlenme) * 100));
                const cubukRenk = g.alan ? ALAN_META[g.alan].cubuk : "bg-lacivert";
                return (
                  <li key={g.medya_id} className="py-4 first:pt-1 last:pb-1">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <AlanEtiketi alan={g.alan} />
                          {g.one_cikan && (
                            <span className="inline-flex items-center gap-1 rounded-full bg-amber/20 px-2 py-0.5 text-[11px] font-semibold text-amber-800 dark:text-amber">
                              <Simge ad="kivilcim" className="h-3 w-3" />
                              Öne çıkan
                            </span>
                          )}
                        </div>
                        <p className="mt-1.5 text-sm font-semibold text-slate-900">{g.baslik}</p>
                      </div>
                      {g.permalink && (
                        <a
                          href={g.permalink}
                          target="_blank"
                          rel="noreferrer"
                          className="dokun inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-xs font-medium text-slate-600 transition hover:border-lacivert hover:text-lacivert"
                        >
                          Instagram
                          <Simge ad="disari" className="h-3 w-3" />
                        </a>
                      )}
                    </div>

                    {/* İzlenme karşılaştırma çubuğu */}
                    <div className="mt-2.5 h-2 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                      <div className={`h-full rounded-full transition-all ${cubukRenk}`} style={{ width: `${yuzde}%` }} />
                    </div>

                    <div className="mt-2.5 grid grid-cols-3 gap-2 text-xs sm:grid-cols-6">
                      <div className="yuzey-alt rounded-lg border px-2.5 py-1.5">
                        <div className="text-[10px] text-slate-400">İzlenme</div>
                        <div className="font-bold tabular-nums text-slate-900">{sayiBicim(g.izlenme)}</div>
                      </div>
                      <div className="yuzey-alt rounded-lg border px-2.5 py-1.5">
                        <div className="text-[10px] text-slate-400">Erişim</div>
                        <div className="font-bold tabular-nums text-slate-900">{sayiBicim(g.erisim)}</div>
                      </div>
                      <div className="yuzey-alt rounded-lg border px-2.5 py-1.5">
                        <div className="text-[10px] text-slate-400">Beğeni</div>
                        <div className="font-bold tabular-nums text-slate-900">{sayiBicim(g.begeni)}</div>
                      </div>
                      <div className="yuzey-alt rounded-lg border px-2.5 py-1.5">
                        <div className="text-[10px] text-slate-400">Yorum</div>
                        <div className="font-bold tabular-nums text-slate-900">{sayiBicim(g.yorum)}</div>
                      </div>
                      <div className="yuzey-alt rounded-lg border px-2.5 py-1.5">
                        <div className="text-[10px] text-slate-400">Kaydet/Payl.</div>
                        <div className="font-bold tabular-nums text-slate-900">{sayiBicim(g.kaydetme + g.paylasim)}</div>
                      </div>
                      <div className="yuzey-alt rounded-lg border px-2.5 py-1.5">
                        <div className="text-[10px] text-slate-400">Oran</div>
                        <div className="font-bold tabular-nums text-slate-900">{oranBicim(g.etkilesim_orani)}</div>
                      </div>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </section>

        {/* Sağ: Analiz ajanı özeti, öne çıkan ve alan dengesi */}
        <section className={`${kart} flex flex-col gap-5 lg:col-span-2`}>
          <div>
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-sm font-bold text-slate-900">Analiz Ajanı Özeti</h2>
              {sonRapor && (
                <span className="font-mono text-[11px] text-slate-400">{zaman(sonRapor.rapor_zamani)}</span>
              )}
            </div>
            {sonRapor ? (
              <p className="mt-2.5 text-sm leading-relaxed text-slate-700">{sonRapor.ozet}</p>
            ) : (
              <p className="mt-2.5 text-sm text-slate-500">
                Analiz ajanı henüz rapor üretmedi. Üstteki <strong>Analizi Güncelle</strong> düğmesiyle ilk raporu oluşturabilirsiniz.
              </p>
            )}
          </div>

          {sonRapor && sonRapor.one_cikanlar.length > 0 && (
            <div className="space-y-2.5">
              <h3 className="text-xs font-bold uppercase tracking-wide text-slate-500">Öne Çıkan Video</h3>
              {sonRapor.one_cikanlar.map((o) => (
                <div
                  key={o.medya_id}
                  className="rounded-xl border border-amber/35 bg-amber/[0.06] p-3.5 text-sm"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-slate-900">{o.baslik ?? `Gönderi ${o.medya_id}`}</span>
                    {typeof o.izlenme === "number" && (
                      <span className="shrink-0 font-mono text-xs font-bold text-amber-800 dark:text-amber">
                        {sayiBicim(o.izlenme)} izlenme
                      </span>
                    )}
                  </div>
                  <p className="mt-1 text-xs leading-relaxed text-slate-600">{o.neden}</p>
                </div>
              ))}
            </div>
          )}

          {/* Alan performansı */}
          {veri && (
            <div className="mt-auto space-y-2 border-t pt-4">
              <h3 className="text-xs font-bold uppercase tracking-wide text-slate-500">Alan Karşılaştırması</h3>
              <div className="space-y-2">
                {veri.alan_ozeti.map((a) => (
                  <div key={a.alan} className="yuzey-alt flex items-center justify-between rounded-xl border px-3 py-2 text-xs">
                    <div className="flex items-center gap-2">
                      <AlanEtiketi alan={a.alan} />
                      <span className="text-slate-500">{a.gonderi_sayisi} video</span>
                    </div>
                    <div className="font-mono font-semibold tabular-nums text-slate-800">
                      {a.gonderi_sayisi > 0 ? `Ort. ${sayiBicim(a.ort_izlenme)} izlenme` : "Henüz yayın yok"}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </section>
      </div>

      {/* Ajanın sonraki konu önerileri (Kapalı döngü geri besleme) */}
      <section className={kart}>
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-bold text-slate-900">Ajanın Sonraki Video Önerileri</h2>
            <p className="text-xs text-slate-500">
              Performans verilerinden çıkarılan öneriler — sistem sonraki video konularını seçerken bunları önceliklendirir.
            </p>
          </div>
          <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-3 py-1 text-xs font-semibold text-emerald-700 ring-1 ring-inset ring-emerald-200 dark:bg-emerald-500/15 dark:text-emerald-300 dark:ring-emerald-500/30">
            <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
            Konu ajanı otomatik okur
          </span>
        </div>

        {!sonRapor || sonRapor.konu_onerileri.length === 0 ? (
          <div className="py-6 text-center text-sm text-slate-500">Henüz konu önerisi üretilmedi.</div>
        ) : (
          <div className="grid gap-4 md:grid-cols-3">
            {sonRapor.konu_onerileri.map((o, idx) => (
              <div key={`${o.alan}-${idx}`} className="yuzey-alt flex flex-col gap-2 rounded-xl border p-4">
                <div>
                  <AlanEtiketi alan={o.alan} />
                </div>
                <h3 className="text-sm font-bold leading-snug text-slate-900">{o.oneri}</h3>
                <p className="text-xs leading-relaxed text-slate-600">{o.gerekce}</p>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Teknik kaynak ve geçmiş raporlar (kapalı) */}
      {veri && (
        <details className="yuzey rounded-2xl border px-5 py-3.5 text-sm">
          <summary className="flex cursor-pointer list-none items-center justify-between font-semibold text-slate-600">
            <span>
              Paylaşımlı ajan verisi ve geçmiş raporlar ({veri.raporlar.length} rapor)
            </span>
            <span className="text-xs text-slate-400">Aç / Kapat</span>
          </summary>
          <div className="mt-4 space-y-4 text-xs text-slate-600">
            <div className="grid gap-2 sm:grid-cols-2">
              <div className="yuzey-alt rounded-xl border px-3 py-2">
                <div className="text-[11px] text-slate-400">Aktif analiz raporu (Şef &amp; Konu ajanı okur)</div>
                <div className="mt-0.5 font-mono font-semibold text-slate-800">{sonRapor?.dosya ?? "—"}</div>
              </div>
              <div className="yuzey-alt rounded-xl border px-3 py-2">
                <div className="text-[11px] text-slate-400">Son Instagram istatistik dosyası</div>
                <div className="mt-0.5 font-mono font-semibold text-slate-800">{veri.istatistik_dosyasi ?? "—"}</div>
              </div>
            </div>

            {veri.raporlar.length > 0 && (
              <ul className="divide-y divide-slate-100 dark:divide-slate-800">
                {veri.raporlar.map((r) => (
                  <li key={r.dosya} className="flex flex-wrap items-center justify-between gap-2 py-2">
                    <div>
                      <span className="font-mono font-semibold text-slate-800">{r.tarih}</span>
                      <span className="mx-2 text-slate-300">·</span>
                      <span>{r.donem}</span>
                    </div>
                    <div className="text-slate-400">
                      {r.oneri_sayisi} öneri · {zaman(r.rapor_zamani)}
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </details>
      )}
    </div>
  );
}
