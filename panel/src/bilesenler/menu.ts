import type { SistemOzeti } from "@/lib/sistem";
import type { SimgeAdi } from "./simgeler";

export interface Baglanti {
  yol: string;
  ad: string;
  /** Telefondaki alt çubukta görünen ad. */
  kisaAd: string;
  simge: SimgeAdi;
  tamEslesme?: boolean;
}

/** Bütün ekranlar. İlk dördü telefonda alt çubukta durur, kalanı "Diğer" menüsündedir. */
export const BAGLANTILAR: Baglanti[] = [
  { yol: "/", ad: "Özet", kisaAd: "Özet", simge: "panel", tamEslesme: true },
  { yol: "/canli", ad: "Canlı Akış", kisaAd: "Canlı", simge: "kivilcim" },
  { yol: "/onay", ad: "Onay", kisaAd: "Onay", simge: "onay" },
  { yol: "/gecmis", ad: "Videolar", kisaAd: "Videolar", simge: "video" },
  { yol: "/analiz", ad: "Analiz", kisaAd: "Analiz", simge: "grafik" },
  { yol: "/calistirmalar", ad: "Çalıştırmalar", kisaAd: "Çalıştır", simge: "calistir" },
  { yol: "/akislar", ad: "n8n Akışları", kisaAd: "n8n", simge: "akis" },
  { yol: "/sohbet", ad: "Sohbet", kisaAd: "Sohbet", simge: "sohbet" },
  { yol: "/hafiza", ad: "Hafıza", kisaAd: "Hafıza", simge: "beyin" },
  { yol: "/ayarlar", ad: "Ayarlar", kisaAd: "Ayarlar", simge: "ayar" },
];
export const ALT_CUBUK = BAGLANTILAR.slice(0, 4);
export const DIGER_EKRANLAR = BAGLANTILAR.slice(4);

/** Menüdeki sayı: canlı çalıştırma, sırada bekleyen iş, onay bekleyen video ve karar bekleyen öneri. */
export function menuSayisi(yol: string, ozet: SistemOzeti | null): number {
  if (yol === "/canli") return ozet?.sayilar.aktif_calistirma ?? 0;
  if (yol === "/calistirmalar") return ozet?.sayilar.sirada_calistirma ?? 0;
  if (yol === "/onay") return ozet?.sayilar.onay_bekleyen ?? 0;
  if (yol === "/ayarlar") return ozet?.sayilar.oneri_bekleyen ?? 0;
  return 0;
}
