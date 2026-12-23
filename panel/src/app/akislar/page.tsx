"use client";

import { useCallback, useEffect, useState } from "react";
import { api, Baslik, ikincilDugme, sure, Uyari, zaman } from "@/bilesenler/ortak";
import { Sahne3D, type Bolge3D, type Dugum3D, type Hat3D } from "@/bilesenler/Sahne3D";
import { Simge } from "@/bilesenler/simgeler";
import type { Akis, AkislarYaniti, CalismaDurumu } from "@/lib/n8n";

const CALISMA: Record<CalismaDurumu, [string, string, string]> = {
  basarili: ["Başarılı", "bg-emerald-50 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300", "bg-emerald-500"],
  hatali: ["Hatalı", "bg-rose-50 text-rose-700 dark:bg-rose-500/15 dark:text-rose-300", "bg-rose-500"],
  suruyor: ["Çalışıyor", "bg-amber-50 text-amber-700 dark:bg-amber-500/15 dark:text-amber-300", "bg-amber animate-pulse"],
  durduruldu: ["Durdu", "bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-400", "bg-slate-400"],
};

const BOLGELER: Bolge3D[] = [
  { ad: "Tetikleyici", x: 30, y: 18, w: 200, h: 512, renk: "#8b5cf6" },
  { ad: "n8n Akışları", x: 265, y: 18, w: 465, h: 512, renk: "#14b8a6" },
  { ad: "Çıktı ve Araçlar", x: 765, y: 18, w: 245, h: 512, renk: "#10b981" },
];

export default function Akislar() {
  const [veri, setVeri] = useState<AkislarYaniti | null>(null);
  const [yukHata, setYukHata] = useState<string | null>(null);
  const [secili, setSecili] = useState<string | null>(null);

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
  const akisMap = new Map<string, Akis>(akislar.map((a) => [a.id, a]));

  const akisDurumu = (id: string): Dugum3D["durum"] => {
    const a = akisMap.get(id);
    if (!a) return "beklemede";
    if (a.son_calismalar.some((c) => c.durum === "suruyor")) return "canli";
    if (!a.etkin) return "kapali";
    if (a.son_calismalar[0]?.durum === "hatali") return "hata";
    return "etkin";
  };

  const hatDurumu = (id: string): Hat3D["durum"] => {
    const d = akisDurumu(id);
    if (d === "canli") return "canli";
    if (d === "kapali") return "durgun";
    return "akan";
  };

  const hataVeSaglikDurumu = (): Dugum3D["durum"] => {
    const durumlar = [akisDurumu("AkisHatasi"), akisDurumu("SaglikKontrolu")];
    if (durumlar.includes("canli")) return "canli";
    if (durumlar.includes("hata")) return "hata";
    if (durumlar.includes("kapali")) return "kapali";
    if (durumlar.includes("etkin")) return "etkin";
    return "beklemede";
  };

  const dugumler: Dugum3D[] = [
    // Sol: Tetikleyiciler
    { id: "sef", ad: "Şef (Claude)", alt: "Üretim ister", x: 56, y: 92, w: 148, h: 66, renk: "#f59e0b", durum: "etkin" },
    { id: "panel", ad: "Panel / Onay", alt: "Onayda otomatik yayın", x: 56, y: 244, w: 148, h: 66, renk: "#3b82f6", durum: "etkin" },
    {
      id: "Zamanlama",
      ad: "Zamanlama",
      alt: akisMap.get("Zamanlama")?.etkin ? "Otomatik açık" : "Kapalı (elle)",
      x: 56,
      y: 394,
      w: 148,
      h: 66,
      renk: "#14b8a6",
      durum: akisDurumu("Zamanlama"),
    },

    // Orta: Gerçek n8n Akışları
    { id: "UretimVeKurgu", ad: "Üretim ve Kurgu", alt: "Ses · Video · Kurgu", x: 295, y: 76, w: 185, h: 68, renk: "#14b8a6", durum: akisDurumu("UretimVeKurgu") },
    { id: "OnayaSunma", ad: "Onaya Sunma", alt: "Onay listesine ekler", x: 295, y: 174, w: 185, h: 64, renk: "#14b8a6", durum: akisDurumu("OnayaSunma") },
    { id: "Yayin", ad: "Yayın", alt: "Sıfır token Reels", x: 295, y: 268, w: 185, h: 64, renk: "#14b8a6", durum: akisDurumu("Yayin") },
    { id: "Istatistik", ad: "İstatistik", alt: "Veri toplar", x: 295, y: 362, w: 185, h: 64, renk: "#14b8a6", durum: akisDurumu("Istatistik") },
    { id: "AracIsi", ad: "Araç İşi", alt: "Ortak çağrı & takip", x: 530, y: 196, w: 170, h: 72, renk: "#06b6d4", durum: akisDurumu("AracIsi") },
    { id: "AkisHatasi", ad: "Hata & Sağlık", alt: "Kesinti bildirimi", x: 530, y: 396, w: 170, h: 58, renk: "#0d9488", durum: hataVeSaglikDurumu() },

    // Sağ: Çıktılar & Araçlar
    { id: "medya", ad: "Medya Araçları", alt: "Wan · Görsel · 3B · FFmpeg", x: 792, y: 84, w: 192, h: 72, renk: "#10b981", durum: "etkin" },
    { id: "onaykuyruk", ad: "Onay Ekranı", alt: "Kullanıcı kararı", x: 792, y: 186, w: 192, h: 64, renk: "#8b5cf6", durum: "etkin" },
    { id: "instagram", ad: "Instagram Reels", alt: "Reels paylaşımı", x: 792, y: 278, w: 192, h: 64, renk: "#ec4899", durum: "etkin" },
    { id: "rapor", ad: "Analiz Raporu", alt: "Konu önerileri", x: 792, y: 372, w: 192, h: 64, renk: "#38bdf8", durum: "etkin" },
  ];

  const hatlar: Hat3D[] = [
    { kimden: "sef", kime: "UretimVeKurgu", renk: "#f59e0b", durum: hatDurumu("UretimVeKurgu") },
    { kimden: "sef", kime: "OnayaSunma", renk: "#f59e0b", durum: hatDurumu("OnayaSunma") },
    { kimden: "panel", kime: "Yayin", renk: "#3b82f6", durum: hatDurumu("Yayin") },
    { kimden: "Zamanlama", kime: "sef", renk: "#14b8a6", durum: hatDurumu("Zamanlama") },
    { kimden: "Zamanlama", kime: "Istatistik", renk: "#14b8a6", durum: hatDurumu("Zamanlama") },
    { kimden: "UretimVeKurgu", kime: "AracIsi", renk: "#14b8a6", durum: hatDurumu("UretimVeKurgu") },
    { kimden: "Yayin", kime: "AracIsi", renk: "#14b8a6", durum: hatDurumu("Yayin") },
    { kimden: "Istatistik", kime: "AracIsi", renk: "#14b8a6", durum: hatDurumu("Istatistik") },
    { kimden: "AracIsi", kime: "medya", renk: "#10b981", durum: hatDurumu("UretimVeKurgu") },
    { kimden: "OnayaSunma", kime: "onaykuyruk", renk: "#8b5cf6", durum: hatDurumu("OnayaSunma") },
    { kimden: "AracIsi", kime: "instagram", renk: "#ec4899", durum: hatDurumu("Yayin") },
    { kimden: "AracIsi", kime: "rapor", renk: "#38bdf8", durum: hatDurumu("Istatistik") },
  ];

  const seciliAkis = secili ? akisMap.get(secili) : undefined;
  const seciliDugum = secili ? dugumler.find((d) => d.id === secili) : undefined;
  const etkinSayi = akislar.filter((a) => a.etkin).length;

  return (
    <div className="space-y-5">
      <Baslik
        sag={
          veri && (
            <a className={ikincilDugme} href={veri.n8n.editor} target="_blank" rel="noreferrer">
              <Simge ad="disari" className="h-4 w-4" />
              n8n Editörü
            </a>
          )
        }
      >
        n8n Akışları
      </Baslik>

      {yukHata && <Uyari tur="hata">{yukHata}</Uyari>}
      {veri && !veri.n8n.erisilebilir && (
        <Uyari tur="uyari">
          <span data-testid="n8n-uyari">n8n&apos;e ulaşılamıyor: {veri.n8n.hata}</span>
        </Uyari>
      )}

      {/* Gerçek canlı 3B n8n Akış Haritası */}
      <Sahne3D
        dugumler={dugumler}
        hatlar={hatlar}
        bolgeler={BOLGELER}
        seciliId={secili}
        sec={setSecili}
        ustBilgi={
          <>
            <div className="flex items-center gap-2 text-xs font-semibold">
              <span className={`h-2 w-2 rounded-full ${veri?.n8n.erisilebilir ? "bg-emerald-400" : "bg-rose-400"}`} />
              <span>Canlı Akış Haritası</span>
              {veri?.n8n.erisilebilir && (
                <span className="rounded-full bg-white/10 px-2 py-0.5 font-mono text-[11px] text-slate-300">
                  {etkinSayi}/{akislar.length} etkin
                </span>
              )}
            </div>
            <div className="flex items-center gap-3 text-[11px] text-slate-400">
              <span className="flex items-center gap-1"><i className="h-2 w-2 rounded-full bg-emerald-400" />Etkin</span>
              <span className="flex items-center gap-1"><i className="h-2 w-2 rounded-full bg-amber" />Çalışıyor</span>
              <span className="flex items-center gap-1"><i className="h-2 w-2 rounded-full bg-slate-500" />Kapalı</span>
            </div>
          </>
        }
        altBilgi={
          seciliAkis ? (
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <strong className="text-white">{seciliAkis.ad}</strong>
                <span className="mx-2 text-slate-500">·</span>
                <span className="text-slate-300">{seciliAkis.etkin ? "Etkin" : "Kapalı"}</span>
                {seciliAkis.son_calismalar[0] && (
                  <>
                    <span className="mx-2 text-slate-500">·</span>
                    <span className="text-slate-400">Son: {zaman(seciliAkis.son_calismalar[0].baslangic)}</span>
                  </>
                )}
              </div>
              <a className="dokun font-semibold text-amber hover:underline" href={seciliAkis.baglanti} target="_blank" rel="noreferrer">
                n8n&apos;de aç →
              </a>
            </div>
          ) : seciliDugum ? (
            <div className="flex flex-wrap items-center gap-2">
              <strong className="text-white">{seciliDugum.ad}</strong>
              {seciliDugum.alt && (
                <>
                  <span className="text-slate-500">·</span>
                  <span className="text-slate-300">{seciliDugum.alt}</span>
                </>
              )}
            </div>
          ) : (
            <span className="text-slate-400">Bir kutuyu seçince işin nereden gelip nereye gittiği görünür.</span>
          )
        }
      />

      {/* Sade kompakt akış listesi */}
      {akislar.length > 0 && (
        <div className="yuzey divide-y divide-slate-100 overflow-hidden rounded-2xl border shadow-xs">
          {akislar.map((a) => (
            <section
              key={a.id}
              onClick={() => setSecili(a.id)}
              className={`flex cursor-pointer flex-wrap items-center gap-3 px-5 py-3.5 transition hover:bg-slate-50/70 ${
                secili === a.id ? "bg-lacivert/5" : ""
              }`}
              data-testid="akis"
            >
              <span className={`h-2.5 w-2.5 shrink-0 rounded-full ${a.etkin ? "bg-emerald-500" : "bg-slate-300"}`} />
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-sm font-bold text-slate-900">{a.ad}</span>
                  <span
                    className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                      a.etkin
                        ? "bg-emerald-50 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300"
                        : "bg-slate-100 text-slate-500"
                    }`}
                    data-testid="akis-etkin"
                  >
                    {a.etkin ? "Etkin" : "Kapalı"}
                  </span>
                  {a.zamanlama.length > 0 && (
                    <span className="text-xs text-slate-400" data-testid="akis-zamanlama">
                      {a.zamanlama.join(" · ")}
                    </span>
                  )}
                </div>
              </div>

              {/* Son çalışma özet noktaları */}
              <div className="flex flex-wrap items-center gap-2 max-sm:w-full">
                {a.son_calismalar.slice(0, 3).map((c) => (
                  <a
                    key={c.id}
                    href={c.baglanti}
                    target="_blank"
                    rel="noreferrer"
                    onClick={(e) => e.stopPropagation()}
                    title={`${CALISMA[c.durum][0]} · ${zaman(c.baslangic)} · ${sure(c.baslangic, c.bitis)}`}
                    className={`dokun rounded-full px-2 py-0.5 text-[11px] font-semibold max-lg:px-3.5 ${CALISMA[c.durum][1]}`}
                    data-testid="akis-calismasi"
                  >
                    {CALISMA[c.durum][0]}
                  </a>
                ))}
                <a
                  href={a.baglanti}
                  target="_blank"
                  rel="noreferrer"
                  onClick={(e) => e.stopPropagation()}
                  className="dokun ml-2 text-xs font-semibold text-lacivert hover:underline max-lg:min-w-11 max-lg:justify-center max-sm:ml-auto"
                  data-testid="akis-baglanti"
                >
                  Aç →
                </a>
              </div>
            </section>
          ))}
        </div>
      )}
    </div>
  );
}
