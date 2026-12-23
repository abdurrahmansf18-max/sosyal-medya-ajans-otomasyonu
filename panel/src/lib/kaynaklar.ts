import { istek } from "./calistirici";
import { PanelHatasi } from "./hata";

/**
 * Kullanıcının kaynakları (sözleşme → "Kaynaklar ve kaynak notu"): bir içerik alanına verilen metin, PDF veya
 * bağlantı. Kaydı çalıştırıcı yazar (`veri/hafiza/kaynaklar/`); panel PDF'in metnini burada çıkarır (dosyanın kendisi
 * saklanmaz) ve kaynağı çalıştırıcıya iletir. Konu ajanı bilgileri bu kaynaklardan toplar.
 */

export type KaynakTuru = "metin" | "pdf" | "baglanti";

export interface KullaniciKaynagi {
  kaynak_id: string;
  icerik_alani: string;
  tur: KaynakTuru;
  baslik: string;
  not?: string;
  dosya?: string;
  url?: string;
  karakter?: number;
  sayfa?: number;
  dosya_adi?: string;
  kirpildi?: boolean;
  ekleyen: "panel" | "sef";
  eklenme_zamani: string;
  kullanim: { sayi: number; son?: string };
}

/** Çalıştırıcıyla aynı üst sınır: uzun metnin baş kısmı saklanır. */
export const EN_FAZLA_KARAKTER = 100_000;
export const EN_BUYUK_PDF = 20 * 1024 * 1024;

/**
 * Kaynak ekleyip kaldıran istekler yalnızca panelin kendi sayfasından kabul edilir: tarayıcıda açık başka bir site
 * ajanların okuyacağı bir metni ekleyemesin.
 */
function ayniKoken(i: Request): void {
  const site = i.headers.get("sec-fetch-site");
  if (site !== null && site !== "same-origin") {
    throw new PanelHatasi("KOKEN_REDDEDILDI", "Kaynaklar yalnızca panelin kendi sayfasından eklenip kaldırılabilir.", 403);
  }
}

async function calistiriciya<T>(yol: string, init?: RequestInit): Promise<T> {
  const y = await istek(yol, init);
  const g: any = await y.json().catch(() => ({}));
  if (!y.ok) throw new PanelHatasi(g?.kod ?? "CALISTIRICI_HATASI", g?.mesaj ?? `Çalıştırıcı HTTP ${y.status} döndü.`, y.status >= 500 ? 502 : y.status);
  return g as T;
}

export async function kaynakListesi(alan?: string | null): Promise<{ kaynaklar: KullaniciKaynagi[] }> {
  return calistiriciya(`/kaynaklar${alan ? `?alan=${encodeURIComponent(alan)}` : ""}`);
}

/** PDF'in sayfalarındaki metin. Taranmış (yalnızca görüntü) sayfalarda metin yoktur; çalıştırıcı bunu söyler. */
export async function pdfMetni(veri: Uint8Array): Promise<{ metin: string; sayfa: number }> {
  if (veri.length < 5 || Buffer.from(veri.subarray(0, 5)).toString("latin1") !== "%PDF-") {
    throw new PanelHatasi("GECERSIZ_PDF", "Dosya bir PDF değil.", 422);
  }
  try {
    const { extractText, getDocumentProxy } = await import("unpdf");
    const belge = await getDocumentProxy(veri);
    const { totalPages, text } = await extractText(belge, { mergePages: false });
    return { metin: (text as string[]).map((s) => s.trim()).filter(Boolean).join("\n\n"), sayfa: totalPages };
  } catch (e: any) {
    const sifreli = /password/i.test(String(e?.name ?? "") + String(e?.message ?? ""));
    throw new PanelHatasi("GECERSIZ_PDF", sifreli ? "PDF parola korumalı; parolasız bir kopyasını ekleyin." : "PDF okunamadı.", 422);
  }
}

/**
 * Yeni kaynak. JSON (`{alan_id, baslik, not?, metin | url}`) veya PDF için çok parçalı form
 * (`alan_id`, `baslik`, `not?`, `dosya`).
 */
export async function kaynakEkle(i: Request): Promise<KullaniciKaynagi> {
  ayniKoken(i);
  const tur = (i.headers.get("content-type") ?? "").toLowerCase();
  let govde: Record<string, unknown>;
  if (tur.startsWith("multipart/form-data")) {
    if (Number(i.headers.get("content-length") ?? 0) > EN_BUYUK_PDF + 64 * 1024) {
      throw new PanelHatasi("DOSYA_BUYUK", "PDF en çok 20 MB olabilir.", 413);
    }
    const form = await i.formData().catch(() => null);
    const dosya = form?.get("dosya");
    if (!form || !(dosya instanceof Blob)) throw new PanelHatasi("GECERSIZ_ISTEK", "PDF dosyası seçilmedi.", 422);
    if (dosya.size > EN_BUYUK_PDF) throw new PanelHatasi("DOSYA_BUYUK", "PDF en çok 20 MB olabilir.", 413);
    const { metin, sayfa } = await pdfMetni(new Uint8Array(await dosya.arrayBuffer()));
    const dosyaAdi = dosya instanceof File && dosya.name ? dosya.name.slice(0, 200) : "belge.pdf";
    govde = {
      alan_id: form.get("alan_id"),
      baslik: form.get("baslik") || dosyaAdi.replace(/\.pdf$/i, ""),
      not: form.get("not") || undefined,
      metin: metin.slice(0, EN_FAZLA_KARAKTER),
      ...(metin.length > EN_FAZLA_KARAKTER ? { kirpildi: true } : {}),
      pdf: { dosya_adi: dosyaAdi, sayfa },
    };
  } else if (tur.startsWith("application/json")) {
    const g: any = await i.json().catch(() => null);
    if (!g || typeof g !== "object") throw new PanelHatasi("GECERSIZ_ISTEK", "Gövde JSON olmalı.", 422);
    govde = { alan_id: g.alan_id, baslik: g.baslik, not: g.not || undefined, ...(typeof g.url === "string" ? { url: g.url } : { metin: g.metin }) };
  } else {
    throw new PanelHatasi("GECERSIZ_ISTEK", "Kaynak JSON veya PDF formu olarak gönderilmeli.", 415);
  }
  const kayit = await calistiriciya<Omit<KullaniciKaynagi, "kullanim">>("/kaynaklar", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(govde),
  });
  return { ...kayit, kullanim: { sayi: 0 } };
}

export async function kaynakKaldir(i: Request, kaynakId: string): Promise<Omit<KullaniciKaynagi, "kullanim">> {
  ayniKoken(i);
  return calistiriciya(`/kaynaklar/${encodeURIComponent(kaynakId)}`, { method: "DELETE" });
}

/** Onay ekranı için: videonun kaynak notundaki kaynaklar (başlık, tür, varsa adres). */
export interface VideoKaynagi {
  baslik: string;
  tur: "kullanici" | "site" | "genel";
  url?: string;
}

export function kaynakNotuOzeti(not: any): VideoKaynagi[] | undefined {
  if (!not || !Array.isArray(not.kaynaklar)) return undefined;
  const liste = not.kaynaklar
    .filter((k: any) => k && typeof k.baslik === "string" && ["kullanici", "site", "genel"].includes(k.tur))
    .map((k: any) => ({
      baslik: k.baslik.slice(0, 200),
      tur: k.tur,
      ...(typeof k.url === "string" && /^https?:\/\//.test(k.url) ? { url: k.url } : {}),
    }));
  return liste.length ? liste : undefined;
}
