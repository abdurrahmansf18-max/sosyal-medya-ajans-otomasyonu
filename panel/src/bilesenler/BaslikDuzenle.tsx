"use client";

import { useEffect, useRef, useState } from "react";
import { BASLIK_EN_UZUN, baslikTemizle, type OnayKaydi } from "@/lib/tipler";
import { api, dugme, girdi, ikincilDugme } from "./ortak";
import { Simge } from "./simgeler";

const kucuk = "min-h-10 !px-2.5 !py-1.5 sm:!px-3.5";

/**
 * Video kartındaki başlık ve kalem düğmesi. Kaleme basınca başlık yazı alanına dönüşür; Enter kaydeder, Esc vazgeçer.
 * Başlık yalnızca panelde görünür, Instagram'a giden metin değişmez.
 */
export function BaslikDuzenle({ videoId, baslik, kaydedildi }: { videoId: string; baslik: string; kaydedildi: (k: OnayKaydi) => void }) {
  const [acik, setAcik] = useState(false);
  const [metin, setMetin] = useState(baslik);
  const [kaydediliyor, setKaydediliyor] = useState(false);
  const [hata, setHata] = useState<string | null>(null);
  const [duyuru, setDuyuru] = useState("");
  const kalem = useRef<HTMLButtonElement>(null);
  const alan = useRef<HTMLTextAreaElement>(null);
  const odakGeriDonsun = useRef(false);

  useEffect(() => {
    if (acik) alan.current?.select();
    else if (odakGeriDonsun.current) {
      odakGeriDonsun.current = false;
      kalem.current?.focus();
    }
  }, [acik]);

  function ac() {
    setMetin(baslik);
    setHata(null);
    setDuyuru("");
    setAcik(true);
  }

  function kapat() {
    odakGeriDonsun.current = true;
    setAcik(false);
    setHata(null);
  }

  async function kaydet(e: React.FormEvent) {
    e.preventDefault();
    const yeni = baslikTemizle(metin);
    if (!yeni) return setHata("Başlık boş olamaz.");
    if (yeni === baslik) return kapat();
    setKaydediliyor(true);
    setHata(null);
    try {
      const k = await api<OnayKaydi>(`/api/video/${encodeURIComponent(videoId)}/baslik`, { method: "PUT", body: JSON.stringify({ baslik: yeni }) });
      kaydedildi(k);
      setDuyuru("Başlık kaydedildi.");
      kapat();
    } catch (e: any) {
      setHata(`Kaydedilemedi: ${e.message}`);
    } finally {
      setKaydediliyor(false);
    }
  }

  const uzunluk = [...metin].length;

  return (
    <div className="min-w-0">
      {acik ? (
        <form onSubmit={kaydet} className="space-y-2" data-testid={`baslik-formu-${videoId}`}>
          <label className="sr-only" htmlFor={`baslik-${videoId}`}>
            Videonun başlığı
          </label>
          {/* Uzun başlık dar kartta (telefon) tek satıra sıkışmasın diye çok satırlı alan; Enter yine kaydeder. */}
          <textarea
            ref={alan}
            id={`baslik-${videoId}`}
            value={metin}
            rows={2}
            onChange={(e) => setMetin(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Escape") {
                e.preventDefault();
                kapat();
              } else if (e.key === "Enter" && !e.nativeEvent.isComposing) {
                e.preventDefault();
                e.currentTarget.form?.requestSubmit();
              }
            }}
            maxLength={BASLIK_EN_UZUN}
            disabled={kaydediliyor}
            aria-invalid={hata ? true : undefined}
            aria-describedby={`baslik-${videoId}-bilgi`}
            className={`${girdi} block w-full resize-none field-sizing-content !text-base font-semibold leading-snug`}
            autoComplete="off"
            enterKeyHint="done"
          />
          <div id={`baslik-${videoId}-bilgi`} className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-xs text-metin-ikincil">
            {hata ? (
              <span role="alert" className="font-semibold text-rose-700 dark:text-rose-300">
                {hata}
              </span>
            ) : (
              <span>Instagram açıklaması değişmez.</span>
            )}
            <span className={`tabular-nums ${uzunluk >= BASLIK_EN_UZUN ? "font-semibold text-vurgu" : ""}`}>
              {uzunluk}/{BASLIK_EN_UZUN}
            </span>
          </div>
          <div className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap">
            <button type="submit" className={`${dugme} ${kucuk} justify-center`} disabled={kaydediliyor} data-testid={`baslik-kaydet-${videoId}`}>
              <Simge ad="tamam" className="h-4 w-4" />
              {kaydediliyor ? "Kaydediliyor…" : "Kaydet"}
            </button>
            <button type="button" className={`${ikincilDugme} ${kucuk} justify-center`} onClick={kapat} disabled={kaydediliyor}>
              <Simge ad="carpi" className="h-4 w-4" />
              Vazgeç
            </button>
          </div>
        </form>
      ) : (
        <div className="flex items-start gap-1">
          <h2 className="min-w-0 flex-1 break-words text-lg font-bold leading-snug text-balance">{baslik}</h2>
          <button
            ref={kalem}
            type="button"
            onClick={ac}
            aria-label={`Başlığı değiştir: ${baslik}`}
            title="Başlığı değiştir"
            className="-mr-1.5 -mt-1.5 grid h-10 w-10 shrink-0 place-items-center rounded-xl text-metin-ikincil transition hover:bg-yuzey-uzeri hover:text-vurgu focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-one-cikan"
            data-testid={`baslik-degistir-${videoId}`}
          >
            <Simge ad="kalem" className="h-4 w-4" />
          </button>
        </div>
      )}
      {/* "Kaydedildi" duyurusu: canlı bölge iki halde de aynı yerde durur, yoksa yeni eklenen metin okunmayabilir. */}
      <span className="sr-only" role="status">
        {duyuru}
      </span>
    </div>
  );
}
