"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { api } from "@/bilesenler/ortak";
import { akisAc } from "@/lib/akis";
import { adimlarAni, dugumDurumlari, etkinDugum, kareleriKur, kareSuresiMs, ORNEK_CALISTIRMA, ORNEK_KIMLIK, ORNEK_OLAYLAR } from "@/lib/canli";
import { hareketleriKur, hazirSahneSayisi } from "@/lib/hareketler";
import type { CalistirmaDurumu, KuyrukDurumu, Olay } from "@/lib/tipler";
import type { UrunOzeti } from "@/lib/urun";

/** Bir çalıştırmanın olaylarını canlı dinler; bitmiş çalıştırmada bütün geçmiş gelir ve akış kapanır. */
export function useOlaylar(id: string | null): Olay[] {
  const [olaylar, setOlaylar] = useState<Olay[]>([]);
  useEffect(() => {
    setOlaylar([]);
    if (!id) return;
    let tampon: Olay[] = [];
    let bekleyen: ReturnType<typeof setTimeout> | null = null;
    const yaz = () => {
      bekleyen = null;
      setOlaylar(tampon);
    };
    const es = akisAc(`/api/calistirmalar/${encodeURIComponent(id)}/olaylar`);
    // Bağlantı koparsa tarayıcı yeniden bağlanır ve sunucu geçmişi baştan gönderir.
    es.onopen = () => {
      tampon = [];
    };
    es.onmessage = (m) => {
      try {
        const o = JSON.parse(m.data) as Olay;
        tampon = [...tampon, o];
        if (o.tur === "bitis") es.close();
        // Geçmiş yüzlerce olay olabilir; ekran her olayda değil, kısa aralıklarla yenilenir.
        bekleyen ??= setTimeout(yaz, 60);
      } catch {}
    };
    return () => {
      es.close();
      if (bekleyen) clearTimeout(bekleyen);
    };
  }, [id]);
  return olaylar;
}

export function useUrun(id: string | null, calisiyor: boolean): UrunOzeti | null {
  const [urun, setUrun] = useState<UrunOzeti | null>(null);
  useEffect(() => {
    setUrun(null);
    if (!id) return;
    let iptal = false;
    const yukle = () =>
      api<UrunOzeti>(`/api/calistirmalar/${encodeURIComponent(id)}/urun`)
        .then((u) => !iptal && setUrun(u))
        .catch(() => {});
    yukle();
    const t = calisiyor ? setInterval(yukle, 5000) : undefined;
    return () => {
      iptal = true;
      clearInterval(t);
    };
  }, [id, calisiyor]);
  return urun;
}

/**
 * Canlı gösterimin durumu: hangi çalıştırma izleniyor, hangi andayız, oynuyor mu.
 * `konum` null iken son an izlenir; çalışan bir iş varsa bu canlı yayındır.
 */
export function useCanli() {
  const [liste, setListe] = useState<CalistirmaDurumu[] | null>(null);
  const [kuyruk, setKuyruk] = useState<KuyrukDurumu | null>(null);
  const [hata, setHata] = useState<string | null>(null);
  const [secilen, setSecilen] = useState<string | null>(null);
  const [konum, setKonum] = useState<number | null>(null);
  const [oynuyor, setOynuyor] = useState(false);
  const [hiz, setHiz] = useState(1);

  const denetle = useCallback(async () => {
    try {
      const y = await api<{ liste: CalistirmaDurumu[]; kuyruk?: KuyrukDurumu }>("/api/calistirmalar");
      // Sıradaki işler henüz başlamadı; izlenecek kayıtlar arasında değil, sıra etiketinde görünür.
      setListe(y.liste.filter((c) => c.durum !== "sirada"));
      setKuyruk(y.kuyruk ?? null);
      setHata(null);
    } catch (e: any) {
      setListe((l) => l ?? []);
      setHata(e.message);
    }
  }, []);

  useEffect(() => {
    denetle();
    const t = setInterval(denetle, 2000);
    return () => clearInterval(t);
  }, [denetle]);

  const calisan = liste?.find((c) => c.durum === "calisiyor") ?? null;
  const calistirma = useMemo(() => {
    if (!liste) return null;
    if (secilen === ORNEK_KIMLIK) return ORNEK_CALISTIRMA;
    return liste.find((c) => c.calistirma_id === secilen) ?? liste.find((c) => c.durum === "calisiyor") ?? liste[0] ?? ORNEK_CALISTIRMA;
  }, [liste, secilen]);

  const id = calistirma?.calistirma_id ?? null;
  const ornek = id === ORNEK_KIMLIK;
  const calisiyor = calistirma?.durum === "calisiyor";
  const gelen = useOlaylar(ornek ? null : id);
  const olaylar = ornek ? ORNEK_OLAYLAR : gelen;
  const urun = useUrun(ornek ? null : id, calisiyor);

  const kareler = useMemo(() => (calistirma ? kareleriKur(olaylar, calistirma) : []), [olaylar, calistirma]);
  const son = kareler.length - 1;
  const i = konum === null ? son : Math.min(konum, son);
  const kare = kareler[i] ?? null;
  const sonda = i === son;
  const bitti = sonda && !calisiyor;

  // İzlenen çalıştırma değişince (ör. yeni iş başladı) son ana dönülür.
  useEffect(() => {
    setKonum(null);
    setOynuyor(false);
  }, [id]);

  useEffect(() => {
    if (!oynuyor) return;
    if (i >= son) {
      setOynuyor(false);
      setKonum(null);
      return;
    }
    const t = setTimeout(() => setKonum(i + 1), kareSuresiMs(kareler.length, hiz));
    return () => clearTimeout(t);
  }, [oynuyor, i, son, hiz, kareler.length]);

  const adimlar = useMemo(
    () => (!calistirma ? [] : sonda || !kare ? calistirma.adimlar : adimlarAni(calistirma.adimlar, kare.zaman)),
    [calistirma, sonda, kare],
  );
  const dugumler = useMemo(() => dugumDurumlari(kareler, i, adimlar, bitti), [kareler, i, adimlar, bitti]);
  const olaylarSimdiye = useMemo(
    () => (sonda || !kare ? olaylar : olaylar.filter((o) => Date.parse(o.zaman) <= Date.parse(kare.zaman))),
    [olaylar, sonda, kare],
  );
  const hazirSahne = hazirSahneSayisi(urun, adimlar, olaylarSimdiye, sonda);
  const hareketler = useMemo(
    () => (calistirma ? hareketleriKur({ calistirma, adimlar, olaylar: olaylarSimdiye, urun, hazirSahne }) : []),
    [calistirma, adimlar, olaylarSimdiye, urun, hazirSahne],
  );

  return {
    liste: liste ?? [],
    kuyruk,
    yuklendi: liste !== null,
    hata,
    setHata,
    denetle,
    calisan,
    calistirma,
    ornek,
    urun,
    /** O ana kadarki olaylar (geri sarınca o ana kadar). */
    olaylar: olaylarSimdiye,
    kareler,
    i,
    kare,
    etkin: etkinDugum(kareler, i, adimlar),
    adimlar,
    dugumler,
    hareketler,
    hazirSahne,
    canli: calisiyor && konum === null,
    bitti,
    sonda,
    oynuyor,
    hiz,
    setHiz,
    git(yeni: number) {
      setOynuyor(false);
      setKonum(yeni >= son ? null : Math.max(0, yeni));
    },
    oynat() {
      if (!oynuyor && sonda) setKonum(0);
      setOynuyor(!oynuyor);
    },
    izle(yeniId: string | null) {
      setSecilen(yeniId);
      setKonum(null);
      setOynuyor(false);
    },
  };
}

export type CanliDurum = ReturnType<typeof useCanli>;
