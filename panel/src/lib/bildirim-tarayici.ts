/**
 * Tarayıcı tarafı bildirim: kullanıcının seçimi (bu tarayıcıda saklanır), ses ve masaüstü bildirimi.
 * Yalnızca istemci bileşenlerinden çağrılır. Kurallar ve metinler: `./bildirim`.
 */
import { bildirimSesi, type Bildirim, type BildirimTuru } from "./bildirim";

export interface BildirimTercihi {
  /** Bildirimde ses çalınsın. */
  ses: boolean;
  /** İzin verildiyse masaüstü (işletim sistemi) bildirimi de gösterilsin. */
  masaustu: boolean;
  /** Video üretilemezse veya paylaşılamazsa da haber verilsin. */
  hatalar: boolean;
}

export const VARSAYILAN_TERCIH: BildirimTercihi = { ses: true, masaustu: true, hatalar: true };

const TERCIH = "bilim-ajansi-bildirim";
const BILDIRILEN = "bilim-ajansi-bildirilen";
/** Aynı sekmede tercih değişince dinleyenlere haber verilir (başka sekmeler `storage` olayıyla duyar). */
export const TERCIH_OLAYI = "bilim-ajansi-bildirim-tercihi";
/** Ayarlar'daki "Örnek bildirim göster": izleyici ekrandaki kutuyu da gösterir. */
export const ORNEK_OLAYI = "bilim-ajansi-ornek-bildirim";

export function tercihOku(): BildirimTercihi {
  try {
    return { ...VARSAYILAN_TERCIH, ...JSON.parse(localStorage.getItem(TERCIH) ?? "{}") };
  } catch {
    return VARSAYILAN_TERCIH;
  }
}

export function tercihYaz(t: BildirimTercihi) {
  localStorage.setItem(TERCIH, JSON.stringify(t));
  window.dispatchEvent(new Event(TERCIH_OLAYI));
}

export type MasaustuIzni = NotificationPermission | "desteklenmiyor";

export function masaustuIzni(): MasaustuIzni {
  return typeof window !== "undefined" && "Notification" in window ? Notification.permission : "desteklenmiyor";
}

const sesAdresleri = new Map<BildirimTuru, string>();

/**
 * Bildirim sesini çalar. Tarayıcı, sayfaya hiç tıklanmamışsa ses çalmaya izin vermez; o zaman false döner
 * (masaüstü bildirimi bu durumda işletim sisteminin kendi sesiyle çıkar).
 */
export async function sesCal(tur: BildirimTuru): Promise<boolean> {
  try {
    let adres = sesAdresleri.get(tur);
    if (!adres) {
      adres = URL.createObjectURL(new Blob([bildirimSesi(tur) as BlobPart], { type: "audio/wav" }));
      sesAdresleri.set(tur, adres);
    }
    await new Audio(adres).play();
    return true;
  } catch {
    return false;
  }
}

/** Aynı olay, panel birden çok sekmede açıksa da bir kez çalınsın: sekmeler ortak listeyi kilitle okur. */
async function ilkKezMi(anahtar: string): Promise<boolean> {
  const dene = () => {
    let liste: string[] = [];
    try {
      liste = JSON.parse(localStorage.getItem(BILDIRILEN) ?? "[]");
    } catch {}
    if (liste.includes(anahtar)) return false;
    localStorage.setItem(BILDIRILEN, JSON.stringify([...liste, anahtar].slice(-300)));
    return true;
  };
  try {
    if (navigator.locks) return await navigator.locks.request("bilim-ajansi-bildirim", dene);
  } catch {}
  return dene();
}

/**
 * Sesi ve masaüstü bildirimini gönderir (kullanıcının seçimine göre). `ornek` ise tekrar denetimi yapılmaz.
 * `ac`: masaüstü bildirimine tıklanınca panelde açılacak sayfaya gider.
 */
export async function bildir(b: Bildirim, ac?: (yol: string) => void, ornek = false): Promise<{ ses: boolean; masaustu: boolean } | null> {
  const t = tercihOku();
  if (b.tur !== "hazir" && !t.hatalar) return null;
  if (!ornek && !(await ilkKezMi(b.anahtar))) return null;
  const ses = t.ses ? await sesCal(b.tur) : false;
  let masaustu = false;
  if (t.masaustu && masaustuIzni() === "granted") {
    try {
      // Ses çaldıysa işletim sisteminin sesi üstüne binmesin.
      const n = new Notification(b.baslik, { body: `${b.metin}\n${b.eylem} için tıklayın.`, tag: b.anahtar, icon: "/bildirim-simge.png", silent: ses });
      n.onclick = () => {
        window.focus();
        ac?.(b.baglanti);
        n.close();
      };
      masaustu = true;
    } catch {
      // Bazı tarayıcılar (telefon) bildirimi yalnızca hizmet çalışanıyla gösterir; ekrandaki kutu yine görünür.
    }
  }
  return { ses, masaustu };
}
