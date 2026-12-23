import { Bilgi } from "./ortak";
import { Simge } from "./simgeler";
import type { KaliteOzeti } from "@/lib/kalite";

/** Sesin ne kadarının anlaşıldığı, kısa: "anlaşılan kelime oranı %97" ya da neden denetlenemediği. */
function sesSatiri(k: KaliteOzeti): string {
  if (k.ses.dogruluk !== undefined) return `Ses: anlaşılan kelime oranı %${Math.round(k.ses.dogruluk * 100)}`;
  return k.bulgular.some((b) => b.tur === "ses_denetlenemedi") ? "Ses denetlenemedi" : "Ses denetlenmedi (deneme modu)";
}

const GORUNTU = new Set(["beyaz_serit", "bos_kare", "ani_sicrama"]);

function goruntuSatiri(k: KaliteOzeti): string {
  if (k.bulgular.some((b) => b.tur === "goruntu_denetlenemedi")) return "Görüntü denetlenemedi";
  return k.bulgular.some((b) => GORUNTU.has(b.tur)) ? "Görüntüde sorun bulundu" : "Görüntü: şerit, boş kare veya sıçrama yok";
}

/**
 * Bitmiş videonun kalite kontrolü: otomatik denetim (görüntü ve ses) ve şefin sahne sahne incelemesi.
 * Onay kartında "neden geçti", yarıda kalan çalıştırmada "neden geçmedi" sorusunu yanıtlar.
 */
export function KaliteKontrolu({ kalite, eski }: { kalite?: KaliteOzeti; eski?: boolean }) {
  if (!kalite) {
    if (!eski) return null;
    return (
      <p className="text-sm text-metin-soluk" data-testid="kalite-yok">
        <Bilgi simge="kalkan">Bu video kalite kontrolü eklenmeden önce üretildi; otomatik denetimden geçmedi.</Bilgi>
      </p>
    );
  }
  const hatalar = kalite.bulgular.filter((b) => b.seviye === "hata");
  const uyarilar = kalite.bulgular.filter((b) => b.seviye === "uyari");
  const gecti = kalite.sonuc === "gecti" && kalite.sef?.sonuc !== "kaldi";
  const baslik = !gecti ? "Kalite kontrolünden geçmedi" : kalite.sef ? "Kalite kontrolünden geçti" : "Otomatik denetimden geçti";
  return (
    <div
      className={`rounded-xl p-4 ${gecti ? "bg-yuzey-alt" : "bg-rose-50/90 text-rose-950 dark:bg-rose-500/10 dark:text-rose-200"}`}
      data-testid="kalite"
      data-sonuc={gecti ? "gecti" : "kaldi"}
    >
      <p className="flex items-center gap-1.5 text-sm font-semibold">
        <Simge ad={gecti ? "tamam" : "uyari"} className={`h-4 w-4 shrink-0 ${gecti ? "text-emerald-600 dark:text-emerald-400" : ""}`} />
        {baslik}
      </p>
      <ul className="mt-2 space-y-1.5 text-sm">
        <li className="flex items-start gap-2">
          <Simge ad="goz" className="mt-0.5 h-4 w-4 shrink-0 text-vurgu" />
          <span>{goruntuSatiri(kalite)}</span>
        </li>
        <li className="flex items-start gap-2">
          <Simge ad="ses" className="mt-0.5 h-4 w-4 shrink-0 text-vurgu" />
          <span>{sesSatiri(kalite)}</span>
        </li>
        {kalite.sef && (
          <li className="flex items-start gap-2" data-testid="kalite-sef">
            <Simge ad="kisi" className="mt-0.5 h-4 w-4 shrink-0 text-vurgu" />
            <span className="min-w-0 break-words">
              Şef sahneleri inceledi: {kalite.sef.sonuc === "gecti" ? "geçti" : "geçmedi"}
              {kalite.sef.not && <span className="text-metin-soluk"> · {kalite.sef.not}</span>}
            </span>
          </li>
        )}
      </ul>
      {(hatalar.length > 0 || uyarilar.length > 0) && (
        <ul className="mt-3 space-y-1.5 border-t border-cizgi pt-3 text-sm" data-testid="kalite-bulgulari">
          {[...hatalar, ...uyarilar].map((b, i) => (
            <li key={i} className="flex items-start gap-2">
              <Simge ad="uyari" className={`mt-0.5 h-4 w-4 shrink-0 ${b.seviye === "hata" ? "text-rose-600 dark:text-rose-400" : "text-amber-600 dark:text-amber-400"}`} />
              <span className="min-w-0 break-words">
                <span className="sr-only">{b.seviye === "hata" ? "Sorun: " : "Not: "}</span>
                {b.mesaj}
              </span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
