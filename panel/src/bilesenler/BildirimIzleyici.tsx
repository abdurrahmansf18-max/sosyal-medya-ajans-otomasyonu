"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { yeniOlaylar, type Bildirim } from "@/lib/bildirim";
import { bildir, masaustuIzni, ORNEK_OLAYI, tercihOku, tercihYaz } from "@/lib/bildirim-tarayici";
import type { SistemOzeti } from "@/lib/sistem";
import { dugme } from "./ortak";
import { Simge } from "./simgeler";

/** Ekranda aynı anda en çok bu kadar kutu durur. */
const AZAMI_KUTU = 3;

/**
 * Panel açıkken yeni olayları izler: video onaya gelince (ve seçildiyse üretim durunca) ses çalar, masaüstü
 * bildirimi gönderir ve köşede kutu gösterir. Veri, menünün zaten 12 sn'de bir okuduğu sistem özetidir.
 */
export function BildirimIzleyici({ ozet }: { ozet: SistemOzeti | null }) {
  const yol = usePathname();
  const router = useRouter();
  const bilinen = useRef<Set<string> | null>(null);
  const [kutular, setKutular] = useState<Bildirim[]>([]);
  const [izinSor, setIzinSor] = useState(false);

  useEffect(() => {
    if (!ozet?.bildirim) return;
    const t = tercihOku();
    const { yeni, bilinen: sonraki } = yeniOlaylar(bilinen.current, ozet.bildirim, t.hatalar);
    bilinen.current = sonraki;
    // Onaylanan veya reddedilen videonun kutusu kendiliğinden kalkar.
    const bekleyen = new Set(ozet.bildirim.hazir.map((v) => `hazir:${v.video_id}`));
    setKutular((k) => [...yeni, ...k.filter((b) => b.tur !== "hazir" || bekleyen.has(b.anahtar) || b.anahtar === "ornek")].slice(0, AZAMI_KUTU));
    for (const b of yeni) bildir(b, (y) => router.push(y));
    if (yeni.length && t.masaustu && masaustuIzni() === "default") setIzinSor(true);
  }, [ozet, router]);

  // Kutunun gösterdiği sayfa açılınca kutu kapanır.
  useEffect(() => setKutular((k) => k.filter((b) => b.baglanti !== yol)), [yol]);

  useEffect(() => {
    const ornek = (e: Event) => setKutular((k) => [(e as CustomEvent<Bildirim>).detail, ...k.filter((b) => b.anahtar !== "ornek")].slice(0, AZAMI_KUTU));
    window.addEventListener(ORNEK_OLAYI, ornek);
    return () => window.removeEventListener(ORNEK_OLAYI, ornek);
  }, []);

  if (!kutular.length) return null;
  const kapat = (anahtar: string) => setKutular((k) => k.filter((b) => b.anahtar !== anahtar));

  return (
    <div
      aria-live="polite"
      data-testid="bildirim-kutulari"
      className="fixed inset-x-3 bottom-[calc(5.25rem+env(safe-area-inset-bottom))] z-40 flex flex-col gap-2.5 sm:left-auto sm:w-[23rem] lg:bottom-6 lg:right-6"
    >
      {kutular.map((b) => {
        const hazir = b.tur === "hazir";
        return (
          <div
            key={b.anahtar}
            role="status"
            // Sahne'nin cam kartı yarı saydamdır; altındaki sayfa karışmasın diye kutunun zemini doludur.
            className={`kart hale flex items-start gap-3 bg-yuzey p-4 ${hazir ? "[--hale:var(--tamam)]" : "[--hale:var(--color-rose-500)]"}`}
            data-testid="bildirim-kutusu"
          >
            <span className={`grid h-10 w-10 shrink-0 place-items-center rounded-xl ${hazir ? "bg-emerald-50 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300" : "bg-rose-50 text-rose-700 dark:bg-rose-500/15 dark:text-rose-300"}`}>
              <Simge ad={hazir ? "zil" : "uyari"} className="h-5 w-5" />
            </span>
            <div className="min-w-0 flex-1">
              <p className="font-baslik font-bold leading-tight text-metin">{b.baslik}</p>
              <p className="mt-0.5 break-words text-sm text-metin-ikincil">{b.metin}</p>
              <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-2">
                <Link href={b.baglanti} className={`${dugme} !py-2`} onClick={() => kapat(b.anahtar)}>
                  <Simge ad={hazir ? "onay" : "sag"} className="h-4 w-4" />
                  {b.eylem}
                </Link>
                {izinSor && masaustuIzni() === "default" && (
                  <button
                    type="button"
                    className="text-sm font-semibold text-vurgu underline-offset-2 hover:underline"
                    onClick={async () => {
                      const izin = await Notification.requestPermission();
                      if (izin === "granted") tercihYaz({ ...tercihOku(), masaustu: true });
                      setIzinSor(false);
                    }}
                  >
                    Masaüstüne de bildir
                  </button>
                )}
              </div>
            </div>
            <button
              type="button"
              aria-label="Bildirimi kapat"
              onClick={() => kapat(b.anahtar)}
              className="-m-2 grid h-11 w-11 shrink-0 place-items-center rounded-xl text-metin-ikincil transition hover:bg-yuzey-uzeri hover:text-metin focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-one-cikan"
            >
              <Simge ad="carpi" className="h-4 w-4" />
            </button>
          </div>
        );
      })}
    </div>
  );
}
