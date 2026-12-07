"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { ADIM_ADI, api, Baslik, dugme, ikincilDugme, kart, Uyari, zaman } from "@/bilesenler/ortak";
import { Sahne3D, type Bolge3D, type Dugum3D, type Hat3D } from "@/bilesenler/Sahne3D";
import { Simge } from "@/bilesenler/simgeler";
import { kaynak } from "@/lib/kaynak";
import type { CalistirmaDurumu, Olay } from "@/lib/tipler";

const BOLGELER: Bolge3D[] = [
  { ad: "Kullanıcı & Orkestratör", x: 26, y: 16, w: 205, h: 524, renk: "#8b5cf6" },
  { ad: "Ajans (Şef & Alt Ajanlar)", x: 256, y: 16, w: 356, h: 524, renk: "#f59e0b" },
  { ad: "n8n & Medya Araçları", x: 636, y: 16, w: 378, h: 524, renk: "#14b8a6" },
];

/** Bir olayın 3B sahnedeki hedef düğüm kimliğini çıkarır. */
function olayDugumu(o: Olay): string {
  const k = kaynak(o);
  if (k.tur === "sef") return "sef";
  if (k.tur === "n8n") {
    const akis = String(o.veri?.akis ?? "");
    if (akis === "yayin" || akis === "istatistik") return "instagram";
    if (akis === "onaya-sunma") return "panel";
    if (o.adim === "seslendirme") return "seslendir";
    if (o.adim === "kurgu") return "kurgu";
    if (o.adim === "uretim") return "medya";
    return "n8n";
  }
  if (k.tur === "alt_ajan") {
    const a = o.ajan ?? "";
    if (["konu", "senaryo", "dogrulama", "video-yonetmeni", "threejs", "yayin", "analiz"].includes(a)) return a;
  }
  if (o.adim === "yayin") return "instagram";
  if (o.adim === "uretim") return "medya";
  if (o.adim === "seslendirme") return "seslendir";
  if (o.adim === "kurgu") return "kurgu";
  return "orkestrator";
}

const ORNEK_AKIS: { kimden: string; kime: string; metin: string }[] = [
  { kimden: "panel", kime: "orkestrator", metin: "Yeni içerik çalıştırması başlatıldı" },
  { kimden: "orkestrator", kime: "sef", metin: "Şef (Opus) hafızayı okuyup plan yapıyor" },
  { kimden: "sef", kime: "konu", metin: "Konu ajanı tekrarsız konu seçiyor" },
  { kimden: "sef", kime: "senaryo", metin: "Senaryo ajanı 5–20 sn Reels yazıyor" },
  { kimden: "sef", kime: "dogrulama", metin: "Doğrulama ajanı bilimsel denetim yapıyor" },
  { kimden: "sef", kime: "video-yonetmeni", metin: "Video yönetmeni sahne planı çıkarıyor" },
  { kimden: "sef", kime: "threejs", metin: "Three.js ajanı 3B sahne kodunu yazıyor" },
  { kimden: "sef", kime: "n8n", metin: "Şef sabit işleri n8n Üretim akışına veriyor" },
  { kimden: "n8n", kime: "seslendir", metin: "Türkçe seslendirme ve altyazı zamanları" },
  { kimden: "n8n", kime: "medya", metin: "Wan / Görsel / Three.js sahne üretimi" },
  { kimden: "n8n", kime: "kurgu", metin: "FFmpeg ile 9:16 video ve altyazı birleştirme" },
  { kimden: "sef", kime: "yayin", metin: "Yayın ajanı açıklama ve etiketleri hazırlıyor" },
  { kimden: "n8n", kime: "panel", metin: "Video hocanın onayına sunuldu" },
  { kimden: "panel", kime: "orkestrator", metin: "Hoca onayladı, yayın emri orkestratöre gitti" },
  { kimden: "orkestrator", kime: "n8n", metin: "n8n Yayın akışı başladı (Claude çalışmaz)" },
  { kimden: "n8n", kime: "instagram", metin: "Reels Instagram'da yayınlandı" },
];

export default function CanliAkisSayfasi() {
  const [aktifCalistirma, setAktifCalistirma] = useState<CalistirmaDurumu | null>(null);
  const [sonCalistirma, setSonCalistirma] = useState<CalistirmaDurumu | null>(null);
  const [canliOlaylar, setCanliOlaylar] = useState<Olay[]>([]);
  const [aktifDugum, setAktifDugum] = useState<string | null>(null);
  const [aktifHat, setAktifHat] = useState<{ kimden: string; kime: string } | null>(null);
  const [canliMesaj, setCanliMesaj] = useState<string>("");
  const [onizlemeAktif, setOnizlemeAktif] = useState(false);
  const [secili, setSecili] = useState<string | null>(null);
  const [baslatiliyor, setBaslatiliyor] = useState(false);
  const [durduruluyor, setDurduruluyor] = useState(false);
  const [hata, setHata] = useState<string | null>(null);
  const oncekiDugumRef = useRef<string>("orkestrator");

  // Her 2 saniyede bir aktif çalışan bir iş var mı kontrol et
  const denetle = useCallback(async () => {
    try {
      const { liste } = await api<{ liste: CalistirmaDurumu[] }>("/api/calistirmalar");
      const calisan = liste.find((c) => c.durum === "calisiyor") ?? null;
      setAktifCalistirma(calisan);
      setSonCalistirma(liste[0] ?? null);
      setHata(null);
    } catch (e: any) {
      setHata(e.message);
    }
  }, []);

  useEffect(() => {
    denetle();
    const t = setInterval(denetle, 2000);
    return () => clearInterval(t);
  }, [denetle]);

  const aktifId = aktifCalistirma?.calistirma_id ?? null;

  // Aktif çalıştırma başladığında örnek önizlemeyi kapat
  useEffect(() => {
    if (aktifId) setOnizlemeAktif(false);
  }, [aktifId]);

  // Boşta iken ve önizleme kapalıyken aktif sahne vurgusunu temizle
  useEffect(() => {
    if (!aktifId && !onizlemeAktif) {
      setAktifDugum(null);
      setAktifHat(null);
      setCanliMesaj("");
    }
  }, [aktifId, onizlemeAktif]);

  // Gerçek aktif çalıştırma varsa SSE ile canlı dinle
  useEffect(() => {
    if (!aktifId) return;
    setCanliOlaylar([]);
    oncekiDugumRef.current = "orkestrator";

    const es = new EventSource(`/api/calistirmalar/${encodeURIComponent(aktifId)}/olaylar`);
    es.onmessage = (m) => {
      try {
        const o = JSON.parse(m.data) as Olay;
        setCanliOlaylar((prev) => [...prev.slice(-14), o]);
        const yeni = olayDugumu(o);
        if (yeni !== oncekiDugumRef.current) {
          setAktifHat({ kimden: oncekiDugumRef.current, kime: yeni });
          oncekiDugumRef.current = yeni;
        }
        setAktifDugum(yeni);
        setCanliMesaj(o.mesaj);
      } catch {}
    };
    return () => es.close();
  }, [aktifId]);

  // Boşta iken canlı akışı 3B sahnede önizleme / demo oynatma
  useEffect(() => {
    if (!onizlemeAktif || aktifCalistirma) return;
    let i = 0;
    const uygula = () => {
      const a = ORNEK_AKIS[i];
      setAktifDugum(a.kime);
      setAktifHat({ kimden: a.kimden, kime: a.kime });
      setCanliMesaj(`${i + 1}/${ORNEK_AKIS.length} · ${a.metin}`);
      i = (i + 1) % ORNEK_AKIS.length;
    };
    uygula();
    const t = setInterval(uygula, 1600);
    return () => clearInterval(t);
  }, [onizlemeAktif, aktifCalistirma]);

  async function yeniVideoBaslat() {
    setBaslatiliyor(true);
    setHata(null);
    try {
      await api("/api/calistir", { method: "POST", body: JSON.stringify({ tur: "icerik" }) });
      await denetle();
    } catch (e: any) {
      setHata(e.message);
    } finally {
      setBaslatiliyor(false);
    }
  }

  async function aktifCalistirmayiDurdur() {
    if (!aktifCalistirma) return;
    setDurduruluyor(true);
    setHata(null);
    try {
      await api(`/api/calistirmalar/${encodeURIComponent(aktifCalistirma.calistirma_id)}/iptal`, { method: "POST" });
      await denetle();
    } catch (e: any) {
      setHata(e.message);
    } finally {
      setDurduruluyor(false);
    }
  }

  const dugumDurumu = (id: string): Dugum3D["durum"] => {
    if (aktifDugum === id) return "canli";
    return "etkin";
  };

  const dugumler: Dugum3D[] = [
    // Sol: Kullanıcı & Orkestratör
    { id: "panel", ad: "Panel · Hoca", alt: "Onay ve komut", x: 52, y: 120, w: 152, h: 66, renk: "#3b82f6", durum: dugumDurumu("panel") },
    { id: "orkestrator", ad: "Orkestratör", alt: "Kuyruk · SSE · Defter", x: 52, y: 310, w: 152, h: 72, renk: "#8b5cf6", durum: dugumDurumu("orkestrator") },

    // Orta: Şef ve 7 Alt Ajan
    { id: "sef", ad: "Şef (Opus)", alt: "Karar ve koordinasyon", x: 356, y: 228, w: 156, h: 76, derinlik: 26, renk: "#f59e0b", durum: dugumDurumu("sef") },
    { id: "konu", ad: "Konu", alt: "Sonnet", x: 278, y: 74, w: 112, h: 54, renk: "#d97706", durum: dugumDurumu("konu") },
    { id: "senaryo", ad: "Senaryo", alt: "Sonnet", x: 404, y: 74, w: 112, h: 54, renk: "#d97706", durum: dugumDurumu("senaryo") },
    { id: "dogrulama", ad: "Doğrulama", alt: "Opus", x: 478, y: 146, w: 116, h: 54, renk: "#ea580c", durum: dugumDurumu("dogrulama") },
    { id: "video-yonetmeni", ad: "Video Yön.", alt: "Sonnet", x: 274, y: 344, w: 116, h: 54, renk: "#d97706", durum: dugumDurumu("video-yonetmeni") },
    { id: "threejs", ad: "Three.js", alt: "Sonnet", x: 406, y: 344, w: 112, h: 54, renk: "#d97706", durum: dugumDurumu("threejs") },
    { id: "yayin", ad: "Yayın Ajanı", alt: "Metin & etiket", x: 274, y: 426, w: 118, h: 54, renk: "#d97706", durum: dugumDurumu("yayin") },
    { id: "analiz", ad: "Analiz", alt: "İstatistik yorumu", x: 410, y: 426, w: 116, h: 54, renk: "#b45309", durum: dugumDurumu("analiz") },

    // Sağ: n8n & Medya / Yayın Araçları
    { id: "n8n", ad: "n8n Akışları", alt: "Sabit işler (0 token)", x: 662, y: 228, w: 146, h: 74, derinlik: 24, renk: "#14b8a6", durum: dugumDurumu("n8n") },
    { id: "seslendir", ad: "Seslendir", alt: "Türkçe ses", x: 842, y: 76, w: 146, h: 58, renk: "#10b981", durum: dugumDurumu("seslendir") },
    { id: "medya", ad: "Wan · Görsel · 3B", alt: "GPU & Chromium", x: 842, y: 170, w: 146, h: 64, renk: "#e11d48", durum: dugumDurumu("medya") },
    { id: "kurgu", ad: "Kurgu (FFmpeg)", alt: "9:16 + Altyazı", x: 842, y: 272, w: 146, h: 58, renk: "#10b981", durum: dugumDurumu("kurgu") },
    { id: "instagram", ad: "Instagram", alt: "Reels & İstatistik", x: 842, y: 374, w: 146, h: 62, renk: "#ec4899", durum: dugumDurumu("instagram") },
  ];

  const ciftEslesir = (a: string, b: string) =>
    aktifHat && ((aktifHat.kimden === a && aktifHat.kime === b) || (aktifHat.kimden === b && aktifHat.kime === a));

  const hat = (kimden: string, kime: string, renk: string): Hat3D => ({
    kimden,
    kime,
    renk,
    durum: ciftEslesir(kimden, kime) ? "canli" : aktifCalistirma || onizlemeAktif ? "akan" : "durgun",
  });

  const hatlar: Hat3D[] = [
    hat("panel", "orkestrator", "#3b82f6"),
    hat("orkestrator", "sef", "#8b5cf6"),
    hat("sef", "konu", "#f59e0b"),
    hat("sef", "senaryo", "#f59e0b"),
    hat("sef", "dogrulama", "#f59e0b"),
    hat("sef", "video-yonetmeni", "#f59e0b"),
    hat("sef", "threejs", "#f59e0b"),
    hat("sef", "yayin", "#f59e0b"),
    hat("orkestrator", "analiz", "#b45309"),
    hat("sef", "n8n", "#14b8a6"),
    hat("orkestrator", "n8n", "#14b8a6"),
    hat("n8n", "seslendir", "#10b981"),
    hat("n8n", "medya", "#e11d48"),
    hat("n8n", "kurgu", "#10b981"),
    hat("n8n", "instagram", "#ec4899"),
    hat("n8n", "panel", "#38bdf8"),
  ];

  const canliMi = Boolean(aktifCalistirma);

  return (
    <div className="space-y-5">
      <Baslik
        sag={
          <>
            {canliMi ? (
              <button
                type="button"
                onClick={aktifCalistirmayiDurdur}
                disabled={durduruluyor}
                className="inline-flex items-center gap-2 rounded-xl bg-rose-600 px-4 py-2 text-xs font-semibold text-white shadow-xs transition hover:bg-rose-700 disabled:opacity-50"
              >
                <Simge ad="carpi" className="h-4 w-4" />
                {durduruluyor ? "Durduruluyor…" : "Çalıştırmayı Durdur"}
              </button>
            ) : (
              <button
                type="button"
                onClick={() => setOnizlemeAktif((o) => !o)}
                className={ikincilDugme}
              >
                <Simge ad={onizlemeAktif ? "carpi" : "calistir"} className="h-4 w-4 text-amber" />
                {onizlemeAktif ? "Önizlemeyi Durdur" : "Örnek Akışı Oynat"}
              </button>
            )}
            <button type="button" onClick={yeniVideoBaslat} disabled={baslatiliyor || canliMi} className={dugme}>
              <Simge ad="calistir" className="h-4 w-4" />
              {canliMi ? "Çalışıyor…" : baslatiliyor ? "Başlatılıyor…" : "Yeni Video Başlat"}
            </button>
          </>
        }
      >
        Canlı Akış
      </Baslik>

      {hata && <Uyari tur="hata">{hata}</Uyari>}

      {/* Gerçek Zamanlı 3B Ajan ve Sistem Akışı */}
      <Sahne3D
        dugumler={dugumler}
        hatlar={hatlar}
        bolgeler={BOLGELER}
        seciliId={secili}
        sec={setSecili}
        ustBilgi={
          <>
            <div className="flex items-center gap-2.5 text-xs font-semibold">
              <span
                className={`h-2.5 w-2.5 rounded-full ${
                  canliMi ? "animate-pulse bg-emerald-400" : onizlemeAktif ? "animate-pulse bg-amber" : "bg-slate-500"
                }`}
              />
              {canliMi ? (
                <span>
                  CANLI · Çalıştırma <code className="font-mono text-amber">{aktifCalistirma!.calistirma_id}</code>
                </span>
              ) : onizlemeAktif ? (
                <span className="text-amber">Örnek Akış Simülasyonu</span>
              ) : (
                <span className="text-slate-300">Şu an aktif akış yok — Beklemede</span>
              )}
            </div>
            {aktifCalistirma && (
              <Link
                href={`/calistirmalar/${aktifCalistirma.calistirma_id}`}
                className="text-xs font-semibold text-amber hover:underline"
              >
                Tam kayıt →
              </Link>
            )}
          </>
        }
        altBilgi={
          canliMesaj ? (
            <div className="flex items-center gap-2">
              <span className="h-2 w-2 shrink-0 animate-pulse rounded-full bg-amber" />
              <span className="truncate font-medium text-white">{canliMesaj}</span>
            </div>
          ) : (
            <div className="flex flex-wrap items-center justify-between gap-2 text-slate-400">
              <span>Yeni bir çalıştırma veya yayın başladığında ajanlar arası geçişler burada anlık olarak canlanır.</span>
              {sonCalistirma && (
                <Link href={`/calistirmalar/${sonCalistirma.calistirma_id}`} className="font-semibold text-sky-300 hover:underline">
                  Son çalıştırma: {sonCalistirma.calistirma_id} →
                </Link>
              )}
            </div>
          )
        }
      />

      {/* Canlı çalışırken son gelen sade olay akışı */}
      {canliMi && canliOlaylar.length > 0 && (
        <section className={kart}>
          <h2 className="mb-3 text-sm font-bold text-slate-900">Son Hareketler</h2>
          <ul className="space-y-1.5 text-xs">
            {canliOlaylar
              .slice(-6)
              .reverse()
              .map((o, i) => (
                <li key={i} className="yuzey-alt flex items-center gap-3 rounded-xl border px-3 py-2">
                  <span className="shrink-0 font-mono text-[11px] text-slate-400">{zaman(o.zaman)}</span>
                  <span className="shrink-0 rounded-full bg-lacivert/10 px-2 py-0.5 text-[11px] font-semibold text-lacivert">
                    {kaynak(o).ad}
                  </span>
                  {o.adim && <span className="shrink-0 text-slate-400">{ADIM_ADI[o.adim] ?? o.adim}</span>}
                  <span className="truncate text-slate-700">{o.mesaj}</span>
                </li>
              ))}
          </ul>
        </section>
      )}
    </div>
  );
}
