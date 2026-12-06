"use client";

import { useCallback, useEffect, useState } from "react";
import { api, Baslik, ikincilDugme, IstatistikKarti, kart, sure, Uyari, zaman } from "@/bilesenler/ortak";
import { Simge } from "@/bilesenler/simgeler";
import type { AkislarYaniti, CalismaDurumu } from "@/lib/n8n";

const CALISMA: Record<CalismaDurumu, [string, string, string]> = {
  basarili: ["Başarılı", "bg-emerald-50 text-emerald-800 ring-emerald-200 dark:bg-emerald-500/15 dark:text-emerald-300 dark:ring-emerald-500/30", "bg-emerald-500"],
  hatali: ["Hatalı", "bg-rose-50 text-rose-800 ring-rose-200 dark:bg-rose-500/15 dark:text-rose-300 dark:ring-rose-500/30", "bg-rose-500"],
  suruyor: ["Sürüyor", "bg-amber-50 text-amber-800 ring-amber-200 dark:bg-amber-500/15 dark:text-amber-300 dark:ring-amber-500/30", "bg-amber animate-pulse"],
  durduruldu: ["Durduruldu", "bg-slate-100 text-slate-600 ring-slate-200 dark:bg-slate-800 dark:text-slate-400 dark:ring-slate-700", "bg-slate-400"],
};

const NASIL: Record<string, string> = {
  webhook: "webhook",
  trigger: "zamanlama",
  integrated: "alt akış",
  error: "hata akışı",
  manual: "elle",
  cli: "komut satırı",
};

export default function Akislar() {
  const [veri, setVeri] = useState<AkislarYaniti | null>(null);
  const [yukHata, setYukHata] = useState<string | null>(null);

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
    const t = setInterval(yukle, 10_000);
    return () => clearInterval(t);
  }, [yukle]);

  const akislar = veri?.akislar ?? [];
  const etkinSayi = akislar.filter((a) => a.etkin).length;
  const tumCalismalar = akislar.flatMap((a) => a.son_calismalar);
  const basariliSayi = tumCalismalar.filter((c) => c.durum === "basarili").length;
  const basariOrani = tumCalismalar.length ? `%${Math.round((basariliSayi / tumCalismalar.length) * 100)}` : "—";

  return (
    <div className="space-y-6">
      <Baslik
        alt="Sabit işler (üretim ve kurgu, onaya sunma, yayın, istatistik, zamanlama) n8n akışlarıyla, sıfır Claude tokenı harcayarak yürür. Akışı kutular hâlinde görmek ve değiştirmek için n8n editörünü açın."
        sag={
          veri && (
            <a className={ikincilDugme} href={veri.n8n.editor} target="_blank" rel="noreferrer">
              <Simge ad="disari" className="h-4 w-4" />
              n8n editörü
            </a>
          )
        }
      >
        n8n Akışları
      </Baslik>

      {yukHata && <Uyari tur="hata">Akışlar okunamadı: {yukHata}</Uyari>}
      {veri && !veri.n8n.erisilebilir && (
        <Uyari tur="uyari">
          <span data-testid="n8n-uyari">
            <strong>n8n&apos;e ulaşılamıyor.</strong> {veri.n8n.hata?.replace(/\.?$/, ".")} Sabit işler n8n olmadan yapılmaz; yeni çalıştırmalar{" "}
            <code>N8N_ULASILAMIYOR</code> ile biter. Diğer ekranlar çalışmaya devam eder.
          </span>
        </Uyari>
      )}

      {veri?.n8n.erisilebilir && (
        <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
          <IstatistikKarti ad="Toplam Akış" deger={akislar.length} simge="akis" renk="bg-teal-50 text-teal-700 dark:bg-teal-500/15 dark:text-teal-300" />
          <IstatistikKarti ad="Etkin" deger={etkinSayi} alt={`${akislar.length - etkinSayi} kapalı`} simge="tamam" renk="bg-emerald-50 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300" />
          <IstatistikKarti ad="Son Çalışmalar" deger={tumCalismalar.length} simge="calistir" renk="bg-lacivert/10 text-lacivert" />
          <IstatistikKarti ad="Başarı Oranı" deger={basariOrani} simge="kivilcim" renk="bg-amber-50 text-amber-700 dark:bg-amber-500/15 dark:text-amber-300" />
        </div>
      )}

      {!veri && !yukHata && <p className="text-sm text-slate-500">Yükleniyor…</p>}

      <div className="grid gap-4 lg:grid-cols-2">
        {akislar.map((a) => (
          <section key={a.id} className={`${kart} flex flex-col gap-3.5 transition hover:shadow-sm`} data-testid="akis">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div className="min-w-0 flex-1">
                <h2 className="flex items-center gap-2.5 text-base font-bold text-slate-900">
                  <span className="grid h-8 w-8 shrink-0 place-items-center rounded-xl bg-teal-50 text-teal-700 dark:bg-teal-500/15 dark:text-teal-300">
                    <Simge ad="akis" className="h-4 w-4" />
                  </span>
                  <span className="truncate">{a.ad}</span>
                </h2>
                <p className="mt-1.5 text-xs leading-relaxed text-slate-600">{a.aciklama || "—"}</p>
              </div>
              <div className="flex items-center gap-2">
                {/* Mini son çalışmalar kıvılcım noktaları */}
                {a.son_calismalar.length > 0 && (
                  <span className="flex items-center gap-1" title="Son çalışma durumları">
                    {a.son_calismalar.map((c) => (
                      <span key={c.id} className={`h-2 w-2 rounded-full ${CALISMA[c.durum][2]}`} />
                    ))}
                  </span>
                )}
                <span
                  className={`whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-semibold ring-1 ring-inset ${
                    a.etkin
                      ? "bg-emerald-50 text-emerald-800 ring-emerald-200 dark:bg-emerald-500/15 dark:text-emerald-300 dark:ring-emerald-500/30"
                      : "bg-slate-100 text-slate-500 ring-slate-200 dark:bg-slate-800 dark:text-slate-400 dark:ring-slate-700"
                  }`}
                  data-testid="akis-etkin"
                >
                  {a.etkin ? "Etkin" : "Kapalı"}
                </span>
              </div>
            </div>

            <dl className="yuzey-alt grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5 rounded-xl border px-3 py-2.5 text-xs">
              <dt className="font-semibold text-slate-500">Başlatan</dt>
              <dd className="text-slate-800">{a.tetikleyici}</dd>
              {a.zamanlama.length > 0 && (
                <>
                  <dt className="font-semibold text-slate-500">Zamanlama</dt>
                  <dd className="text-slate-800" data-testid="akis-zamanlama">
                    {a.zamanlama.join(" · ")}
                    {!a.etkin && <span className="text-slate-500"> (kapalı; açmak için n8n&apos;de Publish)</span>}
                  </dd>
                </>
              )}
            </dl>

            <div>
              <div className="mb-1.5 text-[11px] font-semibold uppercase tracking-wide text-slate-500">Son çalışmalar</div>
              {a.son_calismalar.length === 0 ? (
                <p className="text-xs text-slate-500">Henüz çalışmadı.</p>
              ) : (
                <ul className="divide-y divide-slate-100 text-xs">
                  {a.son_calismalar.map((c) => (
                    <li key={c.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-1.5" data-testid="akis-calismasi">
                      <span className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ring-1 ring-inset ${CALISMA[c.durum][1]}`}>
                        {CALISMA[c.durum][0]}
                      </span>
                      <span className="tabular-nums text-slate-700">{zaman(c.baslangic)}</span>
                      <span className="font-mono tabular-nums text-slate-500">{c.durum === "suruyor" ? "sürüyor…" : sure(c.baslangic, c.bitis)}</span>
                      <span className="text-slate-500">{NASIL[c.nasil] ?? c.nasil}</span>
                      <a className="ml-auto font-semibold text-lacivert hover:underline" href={c.baglanti} target="_blank" rel="noreferrer">
                        ayrıntı
                      </a>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            <a
              className="mt-auto inline-flex w-fit items-center gap-1.5 text-xs font-semibold text-lacivert hover:underline"
              href={a.baglanti}
              target="_blank"
              rel="noreferrer"
              data-testid="akis-baglanti"
            >
              <Simge ad="disari" className="h-3.5 w-3.5" />
              n8n&apos;de aç (kutular)
            </a>
          </section>
        ))}
      </div>
    </div>
  );
}
