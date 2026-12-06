"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { api, Baslik, dugme, DurumRozeti, ikincilDugme, Ilerleme, IstatistikKarti, kart, TurEtiketi, Uyari, zaman } from "@/bilesenler/ortak";
import { Simge } from "@/bilesenler/simgeler";
import type { SistemOzeti } from "@/lib/sistem";
import type { CalistirmaDurumu } from "@/lib/tipler";

const AJAN_KADROSU = [
  { ad: "Şef (Orkestratör)", model: "Opus", rol: "Hedef, veri bağımlılıkları, karar & hafıza", katman: "sef" },
  { ad: "Konu Ajanı", model: "Sonnet", rol: "Dengeli, tekrarsız konu seçimi", katman: "ajan" },
  { ad: "Senaryo Ajanı", model: "Sonnet", rol: "5–20 sn Türkçe Reels + ilk 5 sn hook", katman: "ajan" },
  { ad: "Doğrulama Ajanı", model: "Opus", rol: "Bilimsel doğruluk ve kural denetimi (≤3 tur)", katman: "ajan" },
  { ad: "Video Yönetmeni", model: "Sonnet", rol: "Sahne planı ve araç istek dosyaları", katman: "ajan" },
  { ad: "Three.js Ajanı", model: "Sonnet", rol: "Deterministik 3B animasyon kodu (paralel)", katman: "ajan" },
  { ad: "Yayın Ajanı", model: "Sonnet", rol: "Onay öncesi son açıklama ve etiketler", katman: "ajan" },
  { ad: "Analiz Ajanı", model: "Sonnet", rol: "Instagram istatistik yorumu ve öneriler", katman: "ajan" },
];

export default function GenelBakis() {
  const [ozet, setOzet] = useState<SistemOzeti | null>(null);
  const [sonCalistirmalar, setSonCalistirmalar] = useState<CalistirmaDurumu[]>([]);
  const [hata, setHata] = useState<string | null>(null);
  const [yenileniyor, setYenileniyor] = useState(false);

  const yukle = useCallback(async (sessiz = false) => {
    if (!sessiz) setYenileniyor(true);
    try {
      const [s, c] = await Promise.all([
        api<SistemOzeti>("/api/sistem"),
        api<{ liste: CalistirmaDurumu[] }>("/api/calistirmalar"),
      ]);
      setOzet(s);
      setSonCalistirmalar(c.liste.slice(0, 5));
      setHata(null);
    } catch (e: any) {
      setHata(e.message);
    } finally {
      setYenileniyor(false);
    }
  }, []);

  useEffect(() => {
    yukle();
    const t = setInterval(() => yukle(true), 10_000);
    return () => clearInterval(t);
  }, [yukle]);

  const gercekYayin = ozet?.ayarlar_ozeti.instagram_mod === "gercek";
  const aktifHedefler = (ozet?.hafiza.hedefler ?? []).filter((h) => h.durum.includes("aktif"));
  const aktifTercihler = (ozet?.hafiza.tercihler ?? []).filter((t) => t.durum.includes("aktif"));
  const bekleyenTalepler = (ozet?.hafiza.ekip_talepleri ?? []).filter((t) => !t.durum.includes("tamam"));

  return (
    <div className="space-y-6">
      <Baslik
        alt="Ajan orkestrasyonu, Docker servis sağlığı, onay kuyruğu ve yaşayan ajans hafızasına tek ekrandan komuta edin."
        sag={
          <>
            <button type="button" onClick={() => yukle()} disabled={yenileniyor} className={ikincilDugme}>
              <Simge ad="yenile" className={`h-4 w-4 ${yenileniyor ? "animate-spin" : ""}`} />
              Yenile
            </button>
            <Link href="/calistirmalar" className={dugme}>
              <Simge ad="calistir" className="h-4 w-4" />
              Yeni Çalıştırma
            </Link>
          </>
        }
      >
        Kontrol Merkezi
      </Baslik>

      {hata && <Uyari tur="hata">Sistem özeti alınamadı: {hata}</Uyari>}

      {/* Dikkat Kuyruğu (Attention Queue) — İnsan müdahalesi gerektiren öncelikli eylemler */}
      {ozet && (ozet.sayilar.onay_bekleyen > 0 || ozet.sayilar.yayina_hazir > 0 || ozet.sayilar.yayin_hatasi > 0) && (
        <section className="rounded-2xl border border-amber/40 bg-gradient-to-r from-amber/12 via-amber/5 to-transparent p-4 shadow-xs sm:p-5">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-start gap-3">
              <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-amber text-slate-950 shadow-xs">
                <Simge ad="kivilcim" className="h-5 w-5" />
              </span>
              <div>
                <h2 className="text-sm font-bold text-slate-900">Dikkat Kuyruğu — İnsan Onayı veya Yayın Bekleyen İşler</h2>
                <p className="mt-0.5 text-xs text-slate-600">
                  {ozet.sayilar.onay_bekleyen > 0 && `${ozet.sayilar.onay_bekleyen} video onayınızı bekliyor. `}
                  {ozet.sayilar.yayina_hazir > 0 && `${ozet.sayilar.yayina_hazir} onaylı video Instagram'da paylaşılmaya hazır (Claude kotası gerektirmez, n8n yürütür).`}
                </p>
              </div>
            </div>
            <div className="flex flex-wrap gap-2">
              {ozet.sayilar.onay_bekleyen > 0 && (
                <Link href="/onay" className={dugme}>
                  <Simge ad="onay" className="h-4 w-4" />
                  Onay Stüdyosunu Aç ({ozet.sayilar.onay_bekleyen})
                </Link>
              )}
              {ozet.sayilar.yayina_hazir > 0 && (
                <Link href="/gecmis" className={ikincilDugme}>
                  <Simge ad="yayin" className="h-4 w-4" />
                  Yayına Hazır ({ozet.sayilar.yayina_hazir})
                </Link>
              )}
            </div>
          </div>
        </section>
      )}

      {/* Üst KPI şeridi */}
      <div className="grid grid-cols-2 gap-4 xl:grid-cols-4">
        <IstatistikKarti
          ad="Onay Bekleyen"
          deger={ozet?.sayilar.onay_bekleyen ?? "—"}
          alt="İnsan onayı olmadan yayınlanmaz"
          simge="onay"
          renk="bg-violet-50 text-violet-700 dark:bg-violet-500/15 dark:text-violet-300"
        />
        <IstatistikKarti
          ad="Yayına Hazır / Yayında"
          deger={ozet ? `${ozet.sayilar.yayina_hazir} / ${ozet.sayilar.yayinlandi}` : "—"}
          alt={gercekYayin ? "Instagram: Gerçek mod" : "Instagram: Sahte (test) mod"}
          simge="yayin"
          renk="bg-emerald-50 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300"
        />
        <IstatistikKarti
          ad="Aktif Çalıştırma"
          deger={ozet?.sayilar.aktif_calistirma ?? "—"}
          alt={ozet ? `Toplam ${ozet.sayilar.toplam_calistirma} çalıştırma` : undefined}
          simge="calistir"
          renk="bg-amber-50 text-amber-700 dark:bg-amber-500/15 dark:text-amber-300"
        />
        <IstatistikKarti
          ad="Servis Sağlığı"
          deger={ozet ? `${ozet.sayilar.saglikli_servis}/${ozet.sayilar.toplam_servis}` : "—"}
          alt={ozet ? `Wan: ${ozet.ayarlar_ozeti.wan_mod} · Görsel: ${ozet.ayarlar_ozeti.gorsel_mod}` : undefined}
          simge="sunucu"
          renk="bg-sky-50 text-sky-700 dark:bg-sky-500/15 dark:text-sky-300"
        />
      </div>

      {/* Ana 2 sütunlu kontrol ızgarası */}
      <div className="grid gap-6 xl:grid-cols-12">
        {/* Sol kolon: Servis matrisi + Son çalıştırmalar */}
        <div className="space-y-6 xl:col-span-7">
          <section className={kart}>
            <div className="mb-4 flex items-center justify-between gap-2">
              <div>
                <h2 className="flex items-center gap-2 text-base font-bold text-slate-900">
                  <Simge ad="sunucu" className="h-4 w-4 text-lacivert" />
                  Docker Servis Sağlık Matrisi
                </h2>
                <p className="mt-0.5 text-xs text-slate-500">Orkestrasyon, medya üretim araçları ve yayın servislerinin anlık /saglik durumu.</p>
              </div>
              <Link href="/ayarlar" className="text-xs font-semibold text-lacivert hover:underline">
                Modları ayarla →
              </Link>
            </div>
            <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
              {(ozet?.servisler ?? []).map((s) => (
                <div
                  key={s.anahtar}
                  className={`rounded-xl border p-3 transition ${
                    s.durum === "ok"
                      ? "yuzey-alt"
                      : "border-rose-300 bg-rose-50/60 dark:border-rose-500/40 dark:bg-rose-500/10"
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="flex min-w-0 items-center gap-2 text-xs font-bold text-slate-800">
                      <span
                        className={`h-2 w-2 shrink-0 rounded-full ${
                          s.durum === "ok" ? "bg-emerald-500 shadow-[0_0_8px_rgba(16,185,129,0.6)]" : "bg-rose-500"
                        }`}
                      />
                      <span className="truncate">{s.ad}</span>
                    </span>
                    <span className="font-mono text-[10px] text-slate-400">{s.gecikme_ms}ms</span>
                  </div>
                  <div className="mt-2 flex items-center justify-between gap-2">
                    <span className="truncate font-mono text-[10px] text-slate-500">{s.adres.replace(/^https?:\/\//, "")}</span>
                    {s.mod ? (
                      <span className="rounded-md bg-lacivert/10 px-1.5 py-0.5 text-[10px] font-semibold uppercase text-lacivert">
                        {s.mod}
                      </span>
                    ) : s.durum === "hata" ? (
                      <span className="truncate text-[10px] font-semibold text-rose-600 dark:text-rose-400">{s.hata}</span>
                    ) : (
                      <span className="text-[10px] font-semibold text-emerald-600 dark:text-emerald-400">hazır</span>
                    )}
                  </div>
                </div>
              ))}
              {!ozet && <div className="col-span-full py-6 text-center text-sm text-slate-500">Servisler yoklanıyor…</div>}
            </div>
          </section>

          <section className={kart}>
            <div className="mb-4 flex items-center justify-between gap-2">
              <div>
                <h2 className="flex items-center gap-2 text-base font-bold text-slate-900">
                  <Simge ad="calistir" className="h-4 w-4 text-amber" />
                  Son Çalıştırmalar
                </h2>
                <p className="mt-0.5 text-xs text-slate-500">Çalıştırmalar sıralı kuyrukla yürür; ayrıntıda canlı olay akışı ve adım süresi izlenir.</p>
              </div>
              <Link href="/calistirmalar" className="text-xs font-semibold text-lacivert hover:underline">
                Tümünü gör →
              </Link>
            </div>
            {sonCalistirmalar.length === 0 ? (
              <div className="yuzey-alt rounded-xl border border-dashed py-8 text-center text-sm text-slate-500">
                Henüz çalıştırma kaydı yok. Yeni bir içerik veya analiz çalıştırması başlatabilirsiniz.
              </div>
            ) : (
              <div className="divide-y divide-slate-100">
                {sonCalistirmalar.map((c) => (
                  <Link
                    key={c.calistirma_id}
                    href={`/calistirmalar/${c.calistirma_id}`}
                    className="flex flex-wrap items-center gap-3 py-3 transition hover:bg-slate-50/70 sm:flex-nowrap sm:px-2 sm:rounded-xl"
                  >
                    <span className="w-28 shrink-0 font-mono text-xs font-bold text-lacivert">{c.calistirma_id}</span>
                    <span className="w-20 shrink-0 text-xs">
                      <TurEtiketi tur={c.tur} />
                    </span>
                    <DurumRozeti durum={c.durum} />
                    <div className="ml-auto hidden sm:block">
                      <Ilerleme adimlar={c.adimlar} />
                    </div>
                    <span className="text-xs tabular-nums text-slate-500">{zaman(c.baslangic)}</span>
                  </Link>
                ))}
              </div>
            )}
          </section>
        </div>

        {/* Sağ kolon: Yaşayan Ajans Hafızası + Ajan Ekibi */}
        <div className="space-y-6 xl:col-span-5">
          <section className={kart}>
            <div className="mb-4 flex items-center justify-between gap-2">
              <div>
                <h2 className="flex items-center gap-2 text-base font-bold text-slate-900">
                  <Simge ad="beyin" className="h-4 w-4 text-violet-600 dark:text-violet-400" />
                  Yaşayan Ajans Hafızası
                </h2>
                <p className="mt-0.5 text-xs text-slate-500">
                  <code>veri/hafiza/</code> · Şef onaylardan ve sohbetten öğrenir.
                </p>
              </div>
              <Link href="/sohbet" className="text-xs font-semibold text-lacivert hover:underline">
                Şefle güncelle →
              </Link>
            </div>

            {!ozet?.hafiza.mevcut ? (
              <div className="yuzey-alt rounded-xl border border-dashed p-5 text-center text-xs text-slate-500">
                Yaşayan hafıza ilk içerik çalıştırmasında veya şefle sohbette şablondan otomatik oluşturulur.
              </div>
            ) : (
              <div className="space-y-4 text-xs">
                <div>
                  <div className="mb-1.5 flex items-center justify-between font-semibold uppercase tracking-wide text-slate-500">
                    <span>Aktif Hedefler</span>
                    <span className="font-mono">{aktifHedefler.length}</span>
                  </div>
                  {aktifHedefler.length === 0 ? (
                    <p className="text-slate-400">Kayıtlı aktif hedef yok.</p>
                  ) : (
                    <ul className="space-y-1.5">
                      {aktifHedefler.slice(0, 3).map((h, i) => (
                        <li key={i} className="yuzey-alt rounded-lg border px-3 py-2 text-slate-700">
                          {h.metin}
                        </li>
                      ))}
                    </ul>
                  )}
                </div>

                <div>
                  <div className="mb-1.5 flex items-center justify-between font-semibold uppercase tracking-wide text-slate-500">
                    <span>Hoca Tercihleri</span>
                    <span className="font-mono">{aktifTercihler.length}</span>
                  </div>
                  {aktifTercihler.length === 0 ? (
                    <p className="text-slate-400">Henüz aktif tercih kaydı yok.</p>
                  ) : (
                    <ul className="space-y-1.5">
                      {aktifTercihler.slice(0, 3).map((t, i) => (
                        <li key={i} className="yuzey-alt rounded-lg border px-3 py-2 text-slate-700">
                          {t.metin}
                        </li>
                      ))}
                    </ul>
                  )}
                </div>

                <div className="flex items-center justify-between rounded-xl border bg-slate-50/70 px-3 py-2.5">
                  <span className="font-medium text-slate-600">Konu geçmişi: <strong className="text-slate-900">{ozet.hafiza.konu_sayisi}</strong> kayıt</span>
                  <span className="font-medium text-slate-600">Ekip talepleri: <strong className="text-slate-900">{bekleyenTalepler.length}</strong></span>
                </div>
              </div>
            )}
          </section>

          <section className={kart}>
            <div className="mb-3 flex items-center justify-between gap-2">
              <h2 className="flex items-center gap-2 text-base font-bold text-slate-900">
                <Simge ad="katman" className="h-4 w-4 text-teal-600 dark:text-teal-400" />
                Hibrit Ajan Mimarisi
              </h2>
              <Link href="/akislar" className="text-xs font-semibold text-lacivert hover:underline">
                n8n akışları →
              </Link>
            </div>
            <p className="mb-3 text-xs text-slate-500">
              Düşünme işleri Claude Şef &amp; 7 alt ajanda (hub-and-spoke, TALEP protokolü); sabit medya ve yayın işleri sıfır tokenla n8n akışlarında yürür.
            </p>
            <div className="grid gap-1.5">
              {AJAN_KADROSU.map((a) => (
                <div key={a.ad} className="yuzey-alt flex items-center justify-between gap-2 rounded-lg border px-2.5 py-1.5 text-xs">
                  <div className="min-w-0">
                    <span className="font-semibold text-slate-800">{a.ad}</span>
                    <span className="ml-2 hidden text-slate-500 sm:inline">· {a.rol}</span>
                  </div>
                  <span
                    className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-bold ${
                      a.model === "Opus"
                        ? "bg-lacivert/12 text-lacivert"
                        : "bg-violet-50 text-violet-700 dark:bg-violet-500/15 dark:text-violet-300"
                    }`}
                  >
                    {a.model}
                  </span>
                </div>
              ))}
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}
