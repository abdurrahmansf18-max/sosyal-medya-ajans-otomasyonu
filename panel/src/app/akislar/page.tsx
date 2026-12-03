"use client";

import { useCallback, useEffect, useState } from "react";
import { api, Baslik, kart, sure, Uyari, zaman } from "@/bilesenler/ortak";
import { Simge } from "@/bilesenler/simgeler";
import type { AkislarYaniti, CalismaDurumu } from "@/lib/n8n";

const CALISMA: Record<CalismaDurumu, [string, string]> = {
  basarili: ["Başarılı", "bg-emerald-50 text-emerald-800 ring-emerald-200"],
  hatali: ["Hatalı", "bg-rose-50 text-rose-800 ring-rose-200"],
  suruyor: ["Sürüyor", "bg-amber-50 text-amber-800 ring-amber-200"],
  durduruldu: ["Durduruldu", "bg-slate-100 text-slate-600 ring-slate-200"],
};

/** n8n'in başlatma biçimi → Türkçe */
const NASIL: Record<string, string> = { webhook: "webhook", trigger: "zamanlama", integrated: "alt akış", error: "hata akışı", manual: "elle", cli: "komut satırı" };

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

  return (
    <div>
      <Baslik
        alt="Sabit işler (üretim ve kurgu, onaya sunma, yayın, istatistik, zamanlama) n8n akışlarıyla, token harcamadan yürür; düşünme gerektiren işleri şef ve ajanlar yapar. Akışı kutular hâlinde görmek ve değiştirmek için n8n'de açın."
        sag={
          veri && (
            <a className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-700 shadow-sm transition hover:bg-slate-50" href={veri.n8n.editor} target="_blank" rel="noreferrer">
              <Simge ad="disari" className="h-4 w-4" />
              n8n editörü
            </a>
          )
        }
      >
        Akışlar
      </Baslik>

      {yukHata && <Uyari tur="hata">Akışlar okunamadı: {yukHata}</Uyari>}
      {veri && !veri.n8n.erisilebilir && (
        <Uyari tur="uyari">
          <span data-testid="n8n-uyari">
            <strong>n8n'e ulaşılamıyor.</strong> {veri.n8n.hata?.replace(/\.?$/, ".")} Sabit işler n8n olmadan yapılmaz; yeni çalıştırmalar <code>N8N_ULASILAMIYOR</code> ile biter. Diğer ekranlar çalışmaya devam eder.
          </span>
        </Uyari>
      )}
      {!veri && !yukHata && <p className="text-slate-500">Yükleniyor…</p>}

      <div className="grid gap-4 lg:grid-cols-2">
        {veri?.akislar.map((a) => (
          <section key={a.id} className={`${kart} flex flex-col gap-3`} data-testid="akis">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div>
                <h2 className="flex items-center gap-2 text-lg font-semibold text-slate-900">
                  <span className="grid h-7 w-7 place-items-center rounded-md bg-teal-50 text-teal-700">
                    <Simge ad="akis" className="h-4 w-4" />
                  </span>
                  {a.ad}
                </h2>
                <p className="mt-1 text-sm text-slate-600">{a.aciklama || "—"}</p>
              </div>
              <span
                className={`whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-semibold ring-1 ring-inset ${a.etkin ? "bg-emerald-50 text-emerald-800 ring-emerald-200" : "bg-slate-100 text-slate-500 ring-slate-200"}`}
                data-testid="akis-etkin"
              >
                {a.etkin ? "Etkin" : "Kapalı"}
              </span>
            </div>
            <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-sm">
              <dt className="text-slate-500">Başlatan</dt>
              <dd className="text-slate-800">{a.tetikleyici}</dd>
              {a.zamanlama.length > 0 && (
                <>
                  <dt className="text-slate-500">Zamanlama</dt>
                  <dd className="text-slate-800" data-testid="akis-zamanlama">
                    {a.zamanlama.join(" · ")}
                    {!a.etkin && <span className="text-slate-500"> (kapalı; açmak için n8n'de Publish)</span>}
                  </dd>
                </>
              )}
            </dl>
            <div>
              <div className="mb-1 text-xs font-semibold uppercase tracking-wide text-slate-500">Son çalışmalar</div>
              {a.son_calismalar.length === 0 ? (
                <p className="text-sm text-slate-500">Henüz çalışmadı.</p>
              ) : (
                <ul className="divide-y divide-slate-100 text-sm">
                  {a.son_calismalar.map((c) => (
                    <li key={c.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-1.5" data-testid="akis-calismasi">
                      <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ring-1 ring-inset ${CALISMA[c.durum][1]}`}>{CALISMA[c.durum][0]}</span>
                      <span className="tabular-nums text-slate-700">{zaman(c.baslangic)}</span>
                      <span className="tabular-nums text-slate-500">{c.durum === "suruyor" ? "sürüyor…" : sure(c.baslangic, c.bitis)}</span>
                      <span className="text-xs text-slate-500">{NASIL[c.nasil] ?? c.nasil}</span>
                      <a className="ml-auto text-xs font-semibold text-lacivert hover:underline" href={c.baglanti} target="_blank" rel="noreferrer">
                        ayrıntı
                      </a>
                    </li>
                  ))}
                </ul>
              )}
            </div>
            <a className="mt-auto inline-flex w-fit items-center gap-1.5 text-sm font-semibold text-lacivert hover:underline" href={a.baglanti} target="_blank" rel="noreferrer" data-testid="akis-baglanti">
              <Simge ad="disari" className="h-4 w-4" />
              n8n'de aç (kutular)
            </a>
          </section>
        ))}
      </div>
    </div>
  );
}
