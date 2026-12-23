"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useState } from "react";
import { api, Uyari } from "@/bilesenler/ortak";
import { GozlemeviOzet } from "@/bilesenler/ozet/GozlemeviOzet";
import type { VideoGorunum } from "@/bilesenler/Kapak";
import { SahneOzet } from "@/bilesenler/ozet/SahneOzet";
import { usePanel } from "@/bilesenler/TemaSaglayici";
import { VideoPenceresi } from "@/bilesenler/VideoPenceresi";
import type { AnalizVerisi } from "@/lib/analiz";
import { gununPlani } from "@/lib/ozet";
import type { SistemOzeti } from "@/lib/sistem";
import type { CalistirmaDurumu, KuyrukDurumu } from "@/lib/tipler";
import type { UretimTakvimiYaniti } from "@/lib/uretim-takvimi";
import type { UrunOzeti } from "@/lib/urun";

const KAPAK_SAYISI = 12;

export default function OzetSayfasi() {
  const router = useRouter();
  const { secim } = usePanel();
  const [ozet, setOzet] = useState<SistemOzeti | null>(null);
  const [videolar, setVideolar] = useState<VideoGorunum[] | null>(null);
  const [calistirmalar, setCalistirmalar] = useState<CalistirmaDurumu[]>([]);
  const [kuyruk, setKuyruk] = useState<KuyrukDurumu | null>(null);
  const [uretimPlani, setUretimPlani] = useState<UretimTakvimiYaniti | null>(null);
  const [analiz, setAnaliz] = useState<AnalizVerisi | null>(null);
  const [urun, setUrun] = useState<UrunOzeti | null>(null);
  const [onizleme, setOnizleme] = useState<VideoGorunum | null>(null);
  const [mesgul, setMesgul] = useState(false);
  const [hata, setHata] = useState<string | null>(null);

  const onizlemeKapat = useCallback(() => setOnizleme(null), []);

  const yukle = useCallback(async () => {
    // Yardımcı bilgiler (üretim planı, analiz) gelmezse ekranın geri kalanı etkilenmez.
    api<UretimTakvimiYaniti>("/api/uretim-takvimi").then(setUretimPlani).catch(() => {});
    api<AnalizVerisi>("/api/analiz").then(setAnaliz).catch(() => {});
    api<SistemOzeti>("/api/sistem").then(setOzet).catch(() => {});
    try {
      const [v, c] = await Promise.all([
        api<{ videolar: VideoGorunum[] }>("/api/onay-listesi"),
        api<{ liste: CalistirmaDurumu[]; kuyruk?: KuyrukDurumu }>("/api/calistirmalar"),
      ]);
      // Önce onay bekleyenler, sonra en yeniler.
      const sirali = [...v.videolar].sort(
        (a, b) => Number(b.durum === "bekliyor") - Number(a.durum === "bekliyor") || b.olusturma_zamani.localeCompare(a.olusturma_zamani),
      );
      setVideolar(sirali.slice(0, KAPAK_SAYISI));
      setCalistirmalar(c.liste);
      setKuyruk(c.kuyruk ?? null);
      const calisan = c.liste.find((x) => x.durum === "calisiyor" && x.tur === "icerik");
      setUrun(calisan ? await api<UrunOzeti>(`/api/calistirmalar/${calisan.calistirma_id}/urun`).catch(() => null) : null);
      setHata(null);
    } catch (e: any) {
      setHata(e.message);
    }
  }, []);

  useEffect(() => {
    yukle();
    const t = setInterval(yukle, 10_000);
    return () => clearInterval(t);
  }, [yukle]);

  async function uret(not?: string) {
    setMesgul(true);
    try {
      const y = await api<{ sira?: number; en_erken_baslama?: string }>("/api/calistir", { method: "POST", body: JSON.stringify({ tur: "icerik", ...(not ? { not } : {}) }) });
      // Sıraya girdiyse (veya Claude kullanım sınırı açılınca başlayacaksa) sırası görünsün; hemen başladıysa canlı izlensin.
      router.push(y.sira || y.en_erken_baslama ? "/calistirmalar#uretim-sirasi" : "/canli");
    } catch (e: any) {
      setHata(e.message);
      setMesgul(false);
    }
  }

  const aktif = calistirmalar.find((c) => c.durum === "calisiyor" && c.tur === "icerik") ?? null;
  const oneri = analiz?.son_rapor?.konu_onerileri[0];
  const plan = useMemo(() => gununPlani(calistirmalar, uretimPlani?.plan), [calistirmalar, uretimPlani]);

  const Ozet = secim.gorunum === "sahne" ? SahneOzet : GozlemeviOzet;
  const kapaliServisler = ozet?.servisler.filter((s) => s.durum !== "ok") ?? [];

  return (
    <div className="space-y-5 text-metin">
      {hata && <Uyari tur="hata">{hata}</Uyari>}
      {/* Servisler yalnızca biri çalışmadığında gösterilir. */}
      {kapaliServisler.length > 0 && (
        <Uyari>
          <b>{kapaliServisler.length > 3 ? `${kapaliServisler.length} servis çalışmıyor.` : `${kapaliServisler.map((s) => s.ad).join(", ")} çalışmıyor.`}</b> Yeni üretim hata verebilir.
        </Uyari>
      )}
      <Ozet {...{ videolar, aktif, urun, oneri, plan, uretimPlani, mesgul, uret, kuyruk }} izle={setOnizleme} />
      {onizleme && <VideoPenceresi v={onizleme} kapat={onizlemeKapat} />}
    </div>
  );
}
