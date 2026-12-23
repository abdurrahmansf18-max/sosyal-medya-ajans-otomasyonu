"use client";

import { useEffect, useMemo, useState } from "react";
import { api } from "@/bilesenler/ortak";
import { calistirmaAkislari, n8nAni, n8nKaydiVar, simdikiAkis, surenAkis, type N8nCizimYaniti } from "@/lib/n8nCanli";
import { modelAni, modelTanimi, planliSahneSayisi, sahneIsleri, type IsDurumu, type SahneIsi } from "@/lib/modelCanli";
import type { CanliDurum } from "./useCanli";

/** Akış çizimleri sayfa boyunca saklanır; n8n'deki değişiklik bir dakika içinde görünür. */
const cizimler = new Map<string, { zaman: number; yanit: N8nCizimYaniti }>();

function useAkisCizimi(akis: string | null): N8nCizimYaniti | null {
  const [yanit, setYanit] = useState<N8nCizimYaniti | null>(() => (akis ? (cizimler.get(akis)?.yanit ?? null) : null));
  useEffect(() => {
    if (!akis) return setYanit(null);
    const onbellek = cizimler.get(akis);
    setYanit(onbellek?.yanit ?? null);
    if (onbellek && Date.now() - onbellek.zaman < 60_000) return;
    let iptal = false;
    api<N8nCizimYaniti>(`/api/akislar/cizim?akis=${encodeURIComponent(akis)}`)
      .then((y) => {
        cizimler.set(akis, { zaman: Date.now(), yanit: y });
        if (!iptal) setYanit(y);
      })
      .catch(() => {});
    return () => {
      iptal = true;
    };
  }, [akis]);
  return yanit;
}

/** Canlı Akış → n8n: hangi akış gösteriliyor, kutuları ve o andaki hali. `secilen` null ise çalışan akış izlenir. */
export function useN8nGorunumu(c: CanliDurum, secilen: string | null) {
  const tur = c.calistirma?.tur ?? "icerik";
  const akislar = useMemo(() => calistirmaAkislari(c.olaylar, tur), [c.olaylar, tur]);
  const simdiki = useMemo(() => simdikiAkis(c.olaylar, tur), [c.olaylar, tur]);
  const suren = useMemo(() => (c.bitti ? null : surenAkis(c.olaylar)), [c.olaylar, c.bitti]);
  const akis = secilen && akislar.includes(secilen) ? secilen : simdiki;
  const yanit = useAkisCizimi(akis);
  const cizim = yanit?.cizim ?? null;
  const toplam = planliSahneSayisi(c.olaylar) ?? (c.urun?.sahneler.length || undefined);
  const an = useMemo(() => (cizim ? n8nAni(cizim, c.olaylar, !c.bitti, toplam) : null), [cizim, c.olaylar, c.bitti, toplam]);
  // Eski biçim kayıtta (n8n olayları akış adı taşımaz) kutular izlenemez; ekranda söylenir.
  const kayitsiz = useMemo(() => !n8nKaydiVar(c.olaylar, c.calistirma?.adimlar ?? []), [c.olaylar, c.calistirma]);
  return { akis, akislar, suren, yanit, cizim, an, kayitsiz };
}

interface Ilerleme {
  durum?: IsDurumu;
  ilerleme?: number;
  uretici?: string;
  erisilemedi?: boolean;
}

/** Süren sahne işinin ilerlemesini araçtan iki saniyede bir okur (yalnızca canlı izlerken). */
function useIsIlerlemesi(is: SahneIsi | null): Ilerleme | null {
  const [ilerleme, setIlerleme] = useState<Ilerleme | null>(null);
  const arac = is?.arac;
  const isId = is?.is_id;
  useEffect(() => {
    setIlerleme(null);
    if (!arac || !isId) return;
    let iptal = false;
    const oku = () =>
      api<Ilerleme>(`/api/model/ilerleme?arac=${encodeURIComponent(arac)}&is_id=${encodeURIComponent(isId)}`)
        .then((y) => !iptal && setIlerleme(y))
        .catch(() => {});
    oku();
    const t = setInterval(oku, 2000);
    return () => {
      iptal = true;
      clearInterval(t);
    };
  }, [arac, isId]);
  return ilerleme;
}

/** Canlı Akış → Model: o anki (ya da son) sahne işinin modeli ve modelin içindeki ilerleme. */
export function useModelGorunumu(c: CanliDurum, ayarlar: any) {
  const isler = useMemo(() => sahneIsleri(c.olaylar), [c.olaylar]);
  const is = isler.at(-1) ?? null;
  const suren = !c.bitti && is?.durum === "calisiyor" ? is : null;
  const canli = useIsIlerlemesi(c.canli ? suren : null);
  const sahne = is?.sahne_no ? c.urun?.sahneler.find((s) => s.no === is.sahne_no) : undefined;
  const tanim = useMemo(
    () => modelTanimi(is?.arac ?? null, ayarlar, canli?.uretici ?? sahne?.uretici),
    [is?.arac, ayarlar, canli?.uretici, sahne?.uretici],
  );
  let durum: IsDurumu = is?.durum ?? "bekliyor";
  // Çalıştırma bittiği hâlde sonucu yazılmamış iş: çalıştırma hata verdiyse hata, yoksa beklemede gösterilir.
  if (c.bitti && durum === "calisiyor") durum = c.calistirma?.durum === "hata" ? "hata" : "bekliyor";
  if (canli?.durum === "hata") durum = "hata";
  const ilerleme = suren && canli && !canli.erisilemedi && typeof canli.ilerleme === "number" ? canli.ilerleme : null;
  const an = useMemo(() => modelAni(tanim, durum, ilerleme), [tanim, durum, ilerleme]);
  const toplam = planliSahneSayisi(c.olaylar) ?? (c.urun?.sahneler.length || undefined);
  return { tanim, an, is, suren, toplam, sayi: isler.length };
}
