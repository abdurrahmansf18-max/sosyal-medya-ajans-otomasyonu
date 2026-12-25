"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import type { Bildirim } from "@/lib/bildirim";
import {
  bildir,
  masaustuIzni,
  ORNEK_OLAYI,
  sesCal,
  TERCIH_OLAYI,
  tercihOku,
  tercihYaz,
  VARSAYILAN_TERCIH,
  type BildirimTercihi,
  type MasaustuIzni,
} from "@/lib/bildirim-tarayici";
import { AcilirKart, ikincilDugme } from "./ortak";
import { Simge, type SimgeAdi } from "./simgeler";

const ORNEK: Bildirim = {
  anahtar: "ornek",
  tur: "hazir",
  baslik: "Video hazır",
  metin: "Örnek: Prizma beyaz ışığı neden renklere ayırır?",
  baglanti: "/onay",
  eylem: "İncele ve onayla",
};

function AcKapa({ acik, ad, degistir, pasif }: { acik: boolean; ad: string; degistir: () => void; pasif?: boolean }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={acik}
      aria-label={ad}
      disabled={pasif}
      onClick={degistir}
      className="group grid h-11 w-14 shrink-0 place-items-center rounded-full focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-one-cikan disabled:cursor-not-allowed disabled:opacity-50"
    >
      {/* Görünen anahtar küçük; dokunulan alan 44 px. */}
      <span className={`relative h-7 w-12 rounded-full transition ${acik ? "bg-tamam" : "bg-cizgi-koyu"}`}>
        <span className={`absolute left-1 top-1 h-5 w-5 rounded-full bg-[#fff] shadow transition-transform ${acik ? "translate-x-5" : ""}`} />
      </span>
    </button>
  );
}

function Satir({ simge, ad, alt, children }: { simge: SimgeAdi; ad: string; alt: React.ReactNode; children: React.ReactNode }) {
  return (
    <div className="flex items-center gap-3 border-t border-cizgi py-3 first:border-t-0">
      <Simge ad={simge} className="h-5 w-5 shrink-0 text-vurgu" />
      <div className="min-w-0 flex-1">
        <p className="font-semibold text-metin">{ad}</p>
        <div className="mt-0.5 text-sm text-metin-ikincil">{alt}</div>
      </div>
      {children}
    </div>
  );
}

const IZIN_METNI: Record<MasaustuIzni, string> = {
  granted: "Bilgisayarın köşesinde çıkar; tıklayınca panel açılır.",
  default: "Tarayıcı bir kez izin ister.",
  denied: "Tarayıcı bu panelin bildirimlerini engelliyor. Adres çubuğundaki simgeden bildirimlere izin verip sayfayı yenileyin.",
  desteklenmiyor: "Bu tarayıcı masaüstü bildirimi göstermiyor; ses ve paneldeki kutu yine çalışır.",
};

/**
 * Ayarlar → Bildirimler: video hazır olunca ses, masaüstü bildirimi ve hatalarda da haber verme. Seçim bu tarayıcıda
 * saklanır (ayarlar.json'a yazılmaz), çünkü ses ve bildirim panelin açık olduğu bilgisayarda çıkar.
 */
export function BildirimAyarlari() {
  const router = useRouter();
  const [tercih, setTercih] = useState<BildirimTercihi>(VARSAYILAN_TERCIH);
  const [izin, setIzin] = useState<MasaustuIzni>("desteklenmiyor");
  const [sesYok, setSesYok] = useState(false);

  useEffect(() => {
    const oku = () => {
      setTercih(tercihOku());
      setIzin(masaustuIzni());
    };
    oku();
    window.addEventListener(TERCIH_OLAYI, oku);
    window.addEventListener("storage", oku);
    window.addEventListener("focus", oku);
    return () => {
      window.removeEventListener(TERCIH_OLAYI, oku);
      window.removeEventListener("storage", oku);
      window.removeEventListener("focus", oku);
    };
  }, []);

  const degistir = (t: Partial<BildirimTercihi>) => tercihYaz({ ...tercih, ...t });
  const masaustuAcik = tercih.masaustu && izin === "granted";

  async function masaustuDegistir() {
    if (masaustuAcik) return degistir({ masaustu: false });
    if (izin === "default") {
      const yeni = await Notification.requestPermission();
      setIzin(yeni);
      if (yeni !== "granted") return;
    }
    degistir({ masaustu: true });
  }

  async function ornekGoster() {
    window.dispatchEvent(new CustomEvent(ORNEK_OLAYI, { detail: ORNEK }));
    const sonuc = await bildir(ORNEK, (y) => router.push(y), true);
    setSesYok(Boolean(tercih.ses && sonuc && !sonuc.ses));
  }

  const ozet = [
    `Ses: ${tercih.ses ? "Açık" : "Kapalı"}`,
    `Masaüstü: ${masaustuAcik ? "Açık" : izin === "default" && tercih.masaustu ? "İzin bekliyor" : "Kapalı"}`,
    `Hatalar: ${tercih.hatalar ? "Açık" : "Kapalı"}`,
  ].join(" · ");

  return (
    <AcilirKart simge="zil" baslik="Bildirimler" alt={ozet} testid="bildirim-ayarlari">
      <p className="mt-4 text-sm text-metin-soluk">
        Bir video onaya gelince panel ses çalar ve köşede haber verir. Panel bu bilgisayarda bir sekmede açık olmalı; sekme arka planda da olabilir. Seçimler
        yalnızca bu tarayıcıda saklanır.
      </p>
      <div className="mt-3">
        <Satir
          simge="ses"
          ad="Ses çal"
          alt={
            <>
              Video hazır olunca kısa bir çan sesi.
              <span className="mt-1 block">
                <button type="button" className="dokun inline-flex items-center gap-1.5 font-semibold text-vurgu hover:underline" onClick={() => sesCal("hazir")}>
                  <Simge ad="calistir" className="h-3.5 w-3.5" />
                  Sesi dinle
                </button>
              </span>
            </>
          }
        >
          <AcKapa acik={tercih.ses} ad="Ses çal" degistir={() => degistir({ ses: !tercih.ses })} />
        </Satir>
        <Satir simge="panel" ad="Masaüstü bildirimi" alt={IZIN_METNI[izin]}>
          <AcKapa acik={masaustuAcik} ad="Masaüstü bildirimi" degistir={masaustuDegistir} pasif={izin === "denied" || izin === "desteklenmiyor"} />
        </Satir>
        <Satir simge="uyari" ad="Hata olunca da haber ver" alt="Video üretilemezse veya paylaşılamazsa, farklı ve kısa bir sesle.">
          <AcKapa acik={tercih.hatalar} ad="Hata olunca da haber ver" degistir={() => degistir({ hatalar: !tercih.hatalar })} />
        </Satir>
      </div>
      <div className="mt-2 flex flex-wrap items-center gap-3">
        <button type="button" className={ikincilDugme} onClick={ornekGoster} data-testid="ornek-bildirim">
          <Simge ad="zil" className="h-4 w-4" />
          Örnek bildirim göster
        </button>
      </div>
      {sesYok && (
        <p className="mt-3 text-sm text-amber-700 dark:text-amber-300" role="status">
          Ses çalınamadı. Tarayıcı, sayfaya bir kez tıklanmadan ses çalmaya izin vermez; bilgisayarın sesinin açık olduğuna da bakın.
        </p>
      )}
      <p className="mt-4 text-xs text-metin-soluk">
        Sekme uzun süre arka plandaysa bildirim bir dakikaya kadar gecikebilir. Chrome&apos;un Bellek Tasarrufu uzun süre bakılmayan sekmeyi uyutabilir; o zaman
        bildirim gelmez. Bunu önlemek için Chrome Ayarlar → Performans bölümünde panelin adresini her zaman etkin tutulan sitelere ekleyin.
      </p>
    </AcilirKart>
  );
}
