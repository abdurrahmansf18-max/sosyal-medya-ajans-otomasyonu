"use client";

import { Fragment, useCallback, useEffect, useState } from "react";
import { api, Baslik, Bilgi, ikincilDugme, Uyari, zaman } from "@/bilesenler/ortak";
import { Sahne3D, type Bolge3D, type Dugum3D, type Hat3D } from "@/bilesenler/Sahne3D";
import { Simge, type SimgeAdi } from "@/bilesenler/simgeler";
import type { Akis, AkislarYaniti, CalismaDurumu } from "@/lib/n8n";

/** Son çalışmanın simgesi, rengi ve cümlesi. */
const CALISMA: Record<CalismaDurumu, [SimgeAdi, string, string]> = {
  basarili: ["tamam", "text-tamam", "sorunsuz bitti"],
  hatali: ["uyari", "text-rose-600 dark:text-rose-400", "hata verdi"],
  suruyor: ["calistir", "text-canli-yazi", "başladı, sürüyor"],
  durduruldu: ["dur", "text-metin-soluk", "durduruldu"],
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
    { id: "sef", ad: "Şef (Claude)", alt: "Üretimi başlatır", x: 56, y: 92, w: 148, h: 66, renk: "#f59e0b", durum: "etkin" },
    { id: "panel", ad: "Panel", alt: "Onaylananı gönderir", x: 56, y: 244, w: 148, h: 66, renk: "#3b82f6", durum: "etkin" },
    {
      id: "Zamanlama",
      ad: "Zamanlama",
      alt: akisMap.get("Zamanlama")?.etkin ? "Saatinde başlatır" : "Kapalı",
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
    { id: "Yayin", ad: "Yayın", alt: "Instagram'a gönderir", x: 295, y: 268, w: 185, h: 64, renk: "#14b8a6", durum: akisDurumu("Yayin") },
    { id: "Istatistik", ad: "İstatistik", alt: "İzlenmeleri toplar", x: 295, y: 362, w: 185, h: 64, renk: "#14b8a6", durum: akisDurumu("Istatistik") },
    { id: "AracIsi", ad: "Araç İşi", alt: "Araçları çalıştırır", x: 530, y: 196, w: 170, h: 72, renk: "#06b6d4", durum: akisDurumu("AracIsi") },
    { id: "AkisHatasi", ad: "Hata ve Sağlık", alt: "Sorunları bildirir", x: 530, y: 396, w: 170, h: 58, renk: "#0d9488", durum: hataVeSaglikDurumu() },

    // Sağ: Çıktılar & Araçlar
    { id: "medya", ad: "Medya Araçları", alt: "Görüntü · Ses · Kurgu", x: 792, y: 84, w: 192, h: 72, renk: "#10b981", durum: "etkin" },
    { id: "onaykuyruk", ad: "Onay Ekranı", alt: "Kullanıcı kararı", x: 792, y: 186, w: 192, h: 64, renk: "#8b5cf6", durum: "etkin" },
    { id: "instagram", ad: "Instagram Reels", alt: "Video paylaşılır", x: 792, y: 278, w: 192, h: 64, renk: "#ec4899", durum: "etkin" },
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

  return (
    <div className="space-y-5">
      <Baslik simge="akis"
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
          <span data-testid="n8n-uyari">n8n şu an çalışmıyor. Üretim ve paylaşım başlatılamaz.</span>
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
              <span>İş nereden nereye gidiyor?</span>
            </div>
            <div className="flex items-center gap-3 text-[11px] text-slate-400">
              <span className="flex items-center gap-1"><i className="h-2 w-2 rounded-full bg-emerald-400" />Açık</span>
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
                <span className="text-slate-300">{seciliAkis.etkin ? "Açık" : "Kapalı"}</span>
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

      {akislar.length > 0 && (
        <ul className="kart divide-y divide-cizgi overflow-hidden">
          {akislar.map((a) => {
            const son = a.son_calismalar[0];
            const [simge, renk, cumle] = son ? CALISMA[son.durum] : [];
            return (
              <li key={a.id} className={`flex items-center gap-3 px-3 py-3.5 sm:gap-4 sm:px-5 ${secili === a.id ? "bg-vurgu/10" : ""}`} data-testid="akis">
                <span className={`grid h-10 w-10 shrink-0 place-items-center rounded-xl sm:h-11 sm:w-11 ${a.etkin ? "bg-vurgu/15 text-vurgu" : "bg-sirada text-metin-soluk"}`}>
                  <Simge ad={AKIS_SIMGESI[a.id] ?? "akis"} className="h-5 w-5" />
                </span>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
                    <h2 className="font-bold leading-snug">{a.ad}</h2>
                    <span
                      className={`rounded-full px-2.5 py-0.5 text-xs font-bold ${a.etkin ? "bg-tamam text-tamam-metin" : "bg-sirada text-metin-ikincil"}`}
                      data-testid="akis-etkin"
                    >
                      {a.etkin ? "Açık" : "Kapalı"}
                    </span>
                  </div>
                  <div className="mt-1 flex flex-wrap gap-x-4 gap-y-1">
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
                    {son && simge && (
                      <a href={son.baglanti} target="_blank" rel="noreferrer" className="dokun inline-flex items-center gap-1.5 text-sm text-metin-ikincil hover:underline" data-testid="akis-calismasi">
                        <Simge ad={simge} className={`h-4 w-4 shrink-0 ${renk}`} />
                        {zaman(son.baslangic)} {cumle}
                      </a>
                    )}
                  </div>
                </div>
                <a
                  href={a.baglanti}
                  target="_blank"
                  rel="noreferrer"
                  aria-label={`${a.ad} akışını n8n'de aç`}
                  title="n8n'de aç"
                  className="grid h-11 w-11 shrink-0 place-items-center rounded-xl text-vurgu hover:bg-yuzey-uzeri"
                  data-testid="akis-baglanti"
                >
                  <Simge ad="disari" className="h-5 w-5" />
                </a>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
